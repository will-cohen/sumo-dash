import { test, expect } from "@playwright/test";

const contexts = new Set();
test.afterEach(async () => {
  await Promise.all([...contexts].map((context) => context.close()));
  contexts.clear();
});

async function player(browser, url, name) {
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
  await page.getByPlaceholder("Your name").fill(name);
  await page.getByRole("button", { name: "Join game" }).click();
  await expect(page.getByRole("textbox", { name: "Invite link" })).toBeVisible();
  return { page, context, errors };
}

async function inspect(page) {
  return page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    return {
      state: game.net?.state,
      slot: game.net?.slot(),
      match: game.match?.snapshot(),
      received: game.lastSnapshot,
      pending: game.pending,
      rtc: [...(game.net?.provider.room?.webrtcConns.values() ?? [])].filter((peer) => peer.connected).length,
      bc: game.net?.provider.room?.bcConns.size,
    };
  });
}

async function pair(browser, baseURL, lag = 0) {
  const host = await player(browser, `${baseURL}/game/?lag=${lag}`, "Red");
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

async function playing(...peers) {
  for (const { page } of peers) {
    await expect.poll(async () => (await inspect(page)).match.phase, { timeout: 10000 }).toBe("playing");
  }
}

async function dash(peer, target, charge = 18) {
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

async function identicalSnapshot(host, guest) {
  const received = (await inspect(guest.page)).received;
  expect(received).toBeDefined();
  const sent = await host.page.evaluate(async (key) => {
    const { app } = await import("/js/bundle.js");
    return app.getControllerForElementAndIdentifier(document.getElementById("app"), "game").sentSnapshots.get(key);
  }, `${received.round}:${received.tick}`);
  expect(received).toEqual(sent);
}

async function sameWorld(host, guest) {
  const expected = (await inspect(host.page)).match.balls;
  // Rapier rotations round through float32 when restored.
  await expect.poll(async () => {
    const actual = (await inspect(guest.page)).match.balls;
    return Math.max(...actual.flatMap((ball, slot) =>
      ["x", "y", "vx", "vy", "av", "angle"].map((key) => {
        const difference = ball[key] - expected[slot][key];
        return Math.abs(key === "angle" ? Math.atan2(Math.sin(difference), Math.cos(difference)) : difference);
      }),
    ));
  }).toBeLessThan(0.00001);
}

for (const lag of [0, 50, 100, 200]) {
  test(`shared WebRTC match, controls, collision outcome and restart with ${lag}ms latency`, async ({ browser, baseURL }) => {
    const { host, guest } = await pair(browser, baseURL, lag);
    await playing(host, guest);
    await dash(guest, { x: -80, y: 0 });
    await expect.poll(async () => (await inspect(host.page)).match.acks[1]).toBe(1);
    await expect.poll(async () => (await inspect(guest.page)).pending.length).toBe(0);
    await expect.poll(async () => (await inspect(host.page)).match.players[1].cooldown).toBeGreaterThan(0);
    await expect.poll(async () => (await inspect(host.page)).match.balls[0].x).toBeLessThan(-80);
    await identicalSnapshot(host, guest);
    const state = await inspect(host.page);
    expect(state.match.players[1].aim.x).toBeLessThan(0);
    await host.page.evaluate(async () => {
      const { app } = await import("/js/bundle.js");
      const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
      game.physics.setBallState(0, { x: 280, y: 0, vx: 0, vy: 0 });
    });
    await expect(host.page.getByRole("status")).toHaveText("Opponent wins!");
    await expect(guest.page.getByRole("status")).toHaveText("You win!");
    await sameWorld(host, guest);
    await identicalSnapshot(host, guest);
    const round = (await inspect(host.page)).match.round;
    await guest.page.getByRole("button", { name: "Restart (R)" }).click();
    for (const peer of [host, guest]) {
      await expect.poll(async () => (await inspect(peer.page)).match.round).toBe(round + 1);
      await expect.poll(async () => (await inspect(peer.page)).match.phase).toBe("countdown");
      expect(peer.errors).toEqual([]);
    }
  });
}

test("a third player cannot take a seat or restart, and peer loss pauses the match", async ({ browser, baseURL }) => {
  const { host, guest, invite } = await pair(browser, baseURL);
  const extra = await player(browser, invite, "Extra");
  await expect(extra.page.getByRole("status")).toHaveText("Room full");
  await expect(extra.page.getByRole("button", { name: "Restart (R)" })).toBeDisabled();
  await extra.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    game.net.metadata.protocol = 1;
    game.net.send();
  });
  await expect.poll(() => host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    return [...game.net.awareness.getStates().values()].find((state) => state.name === "Extra")?.protocol;
  })).toBe(1);
  expect((await inspect(host.page)).state).toBe("ready");
  const round = (await inspect(host.page)).match.round;
  await extra.page.keyboard.press("r");
  expect((await inspect(host.page)).match.round).toBe(round);
  expect((await inspect(host.page)).slot).toBe(0);
  expect((await inspect(guest.page)).slot).toBe(1);
  await guest.context.close();
  await expect(host.page.getByRole("status")).toHaveText("Connection lost", { timeout: 4000 });
  await expect(host.page.getByRole("button", { name: "Restart (R)" })).toBeDisabled();
  await expect(host.page.getByRole("link", { name: "New room" })).toBeVisible();
  const tick = (await inspect(host.page)).match.tick;
  await host.page.waitForTimeout(150);
  expect((await inspect(host.page)).match.tick).toBe(tick);
  expect((await inspect(extra.page)).slot).toBe(-1);
  expect(host.errors).toEqual([]);
});

test("silent peers and signaling failures produce explicit connection states", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL);
  await guest.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    clearInterval(game.net.timer);
    cancelAnimationFrame(game.gameLoop);
  });
  await expect(host.page.getByRole("status")).toHaveText("Connection lost", { timeout: 4000 });
  const failed = await player(browser, `${baseURL}/game/?signaling=ws://127.0.0.1:1`, "Offline");
  await expect(failed.page.getByRole("status")).toHaveText("Unable to reach signaling server", { timeout: 15000 });
  expect(failed.errors).toEqual([]);
});

test("live heartbeats cannot mask a stopped game loop", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL);
  await playing(host, guest);
  const interval = await guest.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    const id = game.net.session().players[0];
    return new Promise((resolve, reject) => {
      const times = [];
      let heartbeat;
      const cleanup = () => {
        clearTimeout(timeout);
        game.net.awareness.off("update", update);
      };
      const update = ({ updated }) => {
        const state = game.net.awareness.getStates().get(id);
        if (!updated.includes(id) || state.heartbeat === heartbeat) return;
        heartbeat = state.heartbeat;
        times.push(performance.now());
        if (times.length === 12) {
          cleanup();
          resolve((times.at(-1) - times[0]) / (times.length - 1));
        }
      };
      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error("Did not receive periodic WebRTC state"));
      }, 3000);
      game.net.awareness.on("update", update);
    });
  });
  expect(interval).toBeGreaterThan(80);
  expect(interval).toBeLessThan(120);
  const before = await host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    cancelAnimationFrame(game.gameLoop);
    return game.net.heartbeat;
  });
  for (const peer of [host, guest]) {
    await expect(peer.page.getByRole("status")).toHaveText("Connection lost", { timeout: 4000 });
    expect(peer.errors).toEqual([]);
  }
  const after = await host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    return app.getControllerForElementAndIdentifier(document.getElementById("app"), "game").net.heartbeat;
  });
  expect(after - before).toBeGreaterThan(10);
});

test("solo mode retains tuning, responsive charging and restart", async ({ page }) => {
  await page.goto("/game/?local");
  await expect(page.locator("#tuning")).toBeVisible();
  await expect(page.locator("#connectionStatus")).toHaveText("Playing", { timeout: 6000 });
  await expect(page.locator("#nameDialog")).toHaveJSProperty("open", false);
  await page.locator("#gameCanvas").hover();
  await page.mouse.down();
  await expect.poll(async () => (await inspect(page)).match.players[0].charge).toBeGreaterThan(0);
  await page.mouse.up();
  await page.keyboard.press("r");
  await expect(page.locator("#connectionStatus")).toHaveText("Round starting…");
  expect((await inspect(page)).match.round).toBe(1);
});

test("invite controls fit a narrow window and aiming uses canvas coordinates", async ({ browser, baseURL }) => {
  const peer = await player(browser, `${baseURL}/game/`, "Window");
  for (const viewport of [{ width: 900, height: 700 }, { width: 600, height: 843 }]) {
    await peer.page.setViewportSize(viewport);
    for (const selector of ["#gameCanvas", "#roster", "#connectionStatus", "#invite button"]) {
      const box = await peer.page.locator(selector).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    }
    const box = await peer.page.locator("#gameCanvas").boundingBox();
    await peer.page.mouse.move(box.x + box.width * 0.75, box.y + box.height * 0.5);
    const mouse = await peer.page.evaluate(async () => {
      const { app } = await import("/js/bundle.js");
      return app.getControllerForElementAndIdentifier(document.getElementById("app"), "game").input.getMousePos();
    });
    expect(Math.abs(mouse.x - 200)).toBeLessThanOrEqual(800 / box.width);
    expect(Math.abs(mouse.y)).toBeLessThanOrEqual(600 / box.height);
  }
});

for (const kind of ["player input", "room state"]) {
  test(`malformed ${kind} fails explicitly without crashing the physics engine`, async ({ browser, baseURL }) => {
    const { host, guest } = await pair(browser, baseURL);
    await guest.page.evaluate(async (kind) => {
      const { app } = await import("/js/bundle.js");
      const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
      if (kind === "room state") game.net.match.set("session", { id: "broken", players: [] });
      else game.net.publish({ kind: "input", control: { aim: { x: 100, y: 0 }, charge: 1 }, commands: [] }, true);
    }, kind);
    await expect(host.page.getByRole("status")).toHaveText(`Invalid ${kind} received`);
    await expect(host.page.getByRole("button", { name: "Restart (R)" })).toBeDisabled();
    expect(host.errors).toEqual([]);
  });
}

test("controller teardown releases timers, delayed sends, input listeners and the physics world", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL, 200);
  const cleanup = await guest.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const element = document.getElementById("app");
    const game = app.getControllerForElementAndIdentifier(element, "game");
    element.removeAttribute("data-controller");
    await new Promise(requestAnimationFrame);
    return {
      active: game.active,
      destroyed: game.net.destroyed,
      delays: game.net.delays.size,
      aborted: game.input.events.signal.aborted,
      world: game.physics.world,
    };
  });
  expect(cleanup).toEqual({ active: false, destroyed: true, delays: 0, aborted: true, world: null });
  await expect(host.page.getByRole("status")).toHaveText("Connection lost", { timeout: 4000 });
  expect(guest.errors).toEqual([]);
});

test("charged dashes produce a natural shared win at 200ms latency", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL, 200);
  await playing(host, guest);
  for (let attempt = 0; attempt < 5 && (await inspect(host.page)).match.phase === "playing"; attempt++) {
    const target = (await inspect(guest.page)).match.balls[0];
    await dash(guest, target, 60);
    await expect.poll(async () => {
      const { match } = await inspect(host.page);
      return match.phase === "gameOver" || match.players[1].cooldown > 0;
    }).toBe(true);
    await expect.poll(async () => {
      const { match } = await inspect(host.page);
      return match.phase === "gameOver" || match.players[1].cooldown === 0;
    }).toBe(true);
  }
  await expect(guest.page.getByRole("status")).toHaveText("You win!");
  await expect(host.page.getByRole("status")).toHaveText("Opponent wins!");
  await sameWorld(host, guest);
  await identicalSnapshot(host, guest);
});

test("five minutes of two-player play at 200ms latency stays authoritative", async ({ browser, baseURL }) => {
  test.setTimeout(360000);
  const { host, guest } = await pair(browser, baseURL, 200);
  const started = Date.now();
  const end = started + 305000;
  let dashes = 0;
  let rounds = 0;
  while (Date.now() < end) {
    const round = (await inspect(host.page)).match;
    if (round.phase === "gameOver") {
      await expect.poll(async () => (await inspect(guest.page)).match.winner).toBe(round.winner);
      await sameWorld(host, guest);
      await guest.page.getByRole("button", { name: "Restart (R)" }).click();
      rounds++;
      await playing(host, guest);
    } else if (round.phase === "countdown") await playing(host, guest);
    const peer = rounds % 2 ? host : guest;
    const current = await inspect(peer.page);
    const target = current.match.balls[1 - current.slot];
    if (await dash(peer, target, 60)) dashes++;
    await guest.page.waitForTimeout(1400);
    await identicalSnapshot(host, guest);
    const authoritative = await inspect(host.page);
    expect(authoritative.state).toBe("ready");
    expect((await inspect(guest.page)).state).toBe("ready");
  }
  await expect.poll(async () => {
    const first = (await inspect(host.page)).match.balls;
    const second = (await inspect(guest.page)).match.balls;
    return Math.max(...first.map((ball, slot) => Math.hypot(ball.x - second[slot].x, ball.y - second[slot].y)));
  }, { timeout: 10000 }).toBeLessThan(1);
  console.log("Five-minute WebRTC session:", { elapsedMs: Date.now() - started, dashes, rounds, lag: 200 });
  expect(dashes).toBeGreaterThan(20);
  expect(rounds).toBeGreaterThan(0);
  expect(host.errors).toEqual([]);
  expect(guest.errors).toEqual([]);
});
