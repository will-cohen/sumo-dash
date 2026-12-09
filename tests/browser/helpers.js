import { expect } from "@playwright/test";

const contexts = new Set();
export async function closeContexts() {
  await Promise.all([...contexts].map((context) => context.close()));
  contexts.clear();
}

export async function player(browser, url, name) {
  const context = await browser.newContext();
  contexts.add(context);
  context.on("close", () => contexts.delete(context));
  // These peers share a machine, so no external STUN service is needed.
  await context.addInitScript(() => {
    const Native = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Native {
      constructor(config) { super({ ...config, iceServers: [] }); }
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(url);
  await join(page, name);
  return { page, context, errors };
}

export async function join(page, name) {
  await page.getByPlaceholder("Your name").fill(name);
  await page.getByRole("button", { name: "Join game" }).click();
  await expect(page.getByRole("textbox", { name: "Invite link" })).toBeVisible();
}

export async function inspect(page) {
  return page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    return {
      state: game.net?.state,
      slot: game.net?.slot(),
      host: game.net?.isHost(),
      match: game.match?.snapshot(),
      received: game.lastSnapshot,
      pending: game.pending,
      rtc: [...(game.net?.provider.room?.webrtcConns.values() ?? [])].filter((peer) => peer.connected).length,
      bc: game.net?.provider.room?.bcConns.size,
    };
  });
}

export async function pair(browser, baseURL, lag = 0, query = "") {
  const host = await player(browser, `${baseURL}/game/?lag=${lag}${query}`, "Red");
  const invite = await host.page.getByRole("textbox", { name: "Invite link" }).inputValue();
  const guest = await player(browser, invite, "Green");
  for (const peer of [host, guest]) {
    await expect.poll(async () => (await inspect(peer.page)).state, { timeout: 15000 }).toBe("ready");
    await expect.poll(async () => (await inspect(peer.page)).rtc).toBeGreaterThan(0);
    expect((await inspect(peer.page)).bc).toBe(0);
  }
  expect((await inspect(host.page)).slot).toBe(0);
  expect((await inspect(guest.page)).slot).toBe(1);
  await host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    const snapshot = game.match.snapshot.bind(game.match);
    game.sentSnapshots = new Map();
    game.match.snapshot = () => {
      const state = snapshot();
      game.sentSnapshots.set(`${state.round}:${state.tick}`, state);
      if (game.sentSnapshots.size > 600) game.sentSnapshots.delete(game.sentSnapshots.keys().next().value);
      return state;
    };
  });
  return { host, guest, invite };
}

export async function playing(...peers) {
  for (const { page } of peers) {
    await expect.poll(async () => (await inspect(page)).match.phase, { timeout: 10000 }).toBe("playing");
  }
}

export async function dash(peer, target, charge = 18) {
  const { page } = peer;
  const state = await inspect(page);
  await expect.poll(async () => {
    const current = await inspect(page);
    return current.match.phase !== "playing" || current.match.players[state.slot].cooldown === 0;
  }).toBe(true);
  if ((await inspect(page)).match.phase !== "playing") return false;
  const box = await page.locator("#gameCanvas").boundingBox();
  await page.mouse.move(box.x + box.width * (0.5 + target.x / 800), box.y + box.height * (0.5 + target.y / 600));
  await page.mouse.down();
  await expect.poll(async () => {
    const current = await inspect(page);
    return current.match.phase !== "playing" || current.match.players[state.slot].charge >= charge;
  }).toBe(true);
  const charged = (await inspect(page)).match.phase === "playing";
  await page.mouse.up();
  return charged;
}


// Host and guest pair up, extra peers queue, and one restart seats everyone in join order.
export async function group(browser, baseURL, count, lag = 0, query = "") {
  const { host, guest, invite } = await pair(browser, baseURL, lag, query);
  const peers = [host, guest];
  for (let n = 2; n < count; n++) {
    const peer = await player(browser, invite, `Player ${n + 1}`);
    await expect(peer.page.getByRole("status")).toHaveText("Watching", { timeout: 15000 });
    peers.push(peer);
  }
  if (count > 2) await guest.page.getByRole("button", { name: "Restart (R)" }).click();
  for (const [slot, { page }] of peers.entries()) {
    await expect.poll(async () => (await inspect(page)).slot, { timeout: 15000 }).toBe(slot);
    await expect.poll(async () => (await inspect(page)).state, { timeout: 15000 }).toBe("ready");
    await expect.poll(async () => (await inspect(page)).match.players.length).toBe(count);
  }
  return { peers, invite };
}
