import { test, expect } from "@playwright/test";
import { closeContexts, player, join, inspect, pair, group, playing, dash } from "./helpers.js";

test.afterEach(closeContexts);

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

// Pushes a ball past the edge in the host's authoritative world.
function ringOut(page, slot) {
  return page.evaluate(async (slot) => {
    const { app } = await import("/js/bundle.js");
    app.getControllerForElementAndIdentifier(document.getElementById("app"), "game")
      .physics.setBallState(slot, { x: 0, y: 300, vx: 0, vy: 0 });
  }, slot);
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
    await expect(host.page.getByRole("status")).toHaveText("Green wins!");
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

for (const [count, lag] of [[3, 0], [3, 200], [5, 0], [5, 200]]) {
  test(`${count} players at ${lag}ms control only their own balls and agree on eliminations and the winner`, async ({ browser, baseURL }) => {
    test.setTimeout(120000);
    const { peers } = await group(browser, baseURL, count, lag);
    const [host] = peers;
    await playing(...peers);
    for (const [slot, peer] of peers.entries()) {
      // A short sideways dash keeps every ball in the ring.
      const ball = (await inspect(peer.page)).match.balls[slot];
      const r = Math.hypot(ball.x, ball.y);
      expect(await dash(peer, { x: ball.x - (ball.y / r) * 60, y: ball.y + (ball.x / r) * 60 }, 1)).toBe(true);
      await expect.poll(async () => (await inspect(host.page)).match.acks)
        .toEqual(Array.from({ length: count }, (_, other) => Number(other <= slot)));
      await expect.poll(async () => (await inspect(host.page)).match.players[slot].cooldown).toBeGreaterThan(0);
    }
    const winner = count - 1;
    for (const slot of [...Array(winner).keys()].reverse()) {
      await ringOut(host.page, slot);
      for (const { page } of peers) {
        await expect.poll(async () => (await inspect(page)).match.players[slot].out).toBe(true);
      }
    }
    const name = ["Red", "Green", "Blue", "Orange", "Purple"][winner];
    for (const [slot, peer] of peers.entries()) {
      await expect(peer.page.getByRole("status")).toHaveText(slot === winner ? "You win!" : `${name} wins!`);
      expect((await inspect(peer.page)).match.winner).toBe(winner);
      expect(peer.errors).toEqual([]);
    }
  });
}

test("a watcher joining a full room mid-round sees the live lineup and outcome but cannot play", async ({ browser, baseURL }) => {
  test.setTimeout(120000);
  const { peers, invite } = await group(browser, baseURL, 5);
  const [host] = peers;
  await playing(...peers);
  await ringOut(host.page, 4);
  await expect.poll(async () => (await inspect(host.page)).match.players[4].out).toBe(true);
  const watcher = await player(browser, invite, "Watcher");
  await expect(watcher.page.getByRole("status")).toHaveText("Watching", { timeout: 15000 });
  await expect(watcher.page.getByRole("button", { name: "Restart (R)" })).toBeDisabled();
  await expect(host.page.locator("#roster")).toContainText("watching");
  const { match: authority } = await inspect(host.page);
  await expect.poll(async () => {
    const { slot, match } = await inspect(watcher.page);
    return [slot, match.round, match.phase, match.players.map((player) => player.out)];
  }).toEqual([-1, authority.round, "playing", [false, false, false, false, true]]);

  await watcher.page.evaluate(async (round) => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    game.net.publish({ kind: "input", control: { aim: { x: 1, y: 0 }, charge: 0 },
      commands: [{ seq: 99, tick: 0, aim: { x: 1, y: 0 }, charge: 60 }] }, true);
    game.net.restartRequest = { round, seq: 1 };
    game.net.send();
  }, authority.round);
  await watcher.page.keyboard.press("r");
  await host.page.waitForTimeout(500);
  const after = await inspect(host.page);
  expect(after.state).toBe("ready");
  expect(after.match.round).toBe(authority.round);
  expect(after.match.acks.every((ack) => ack < 99)).toBe(true);

  for (const slot of [3, 2, 1]) await ringOut(host.page, slot);
  await expect(watcher.page.getByRole("status")).toHaveText("Red wins!");
  expect((await inspect(watcher.page)).match.winner).toBe(0);
  await sameWorld(host, watcher);
  for (const peer of [...peers, watcher]) expect(peer.errors).toEqual([]);
});

test("the winner keeps their seat and colour while watchers rotate in over consecutive rounds", async ({ browser, baseURL }) => {
  test.setTimeout(150000);
  const { peers: seated, invite } = await group(browser, baseURL, 5);
  const [host, guest, third, fourth, fifth] = seated;
  const watcher = await player(browser, invite, "Watcher");
  await expect(watcher.page.getByRole("status")).toHaveText("Watching", { timeout: 15000 });
  const everyone = [...seated, watcher];
  const view = (page) => page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    const { players, colors, queue } = game.net.session();
    return { round: game.match.round, slot: game.me, colors: game.colors, session: { players, colors, queue } };
  });
  // Plays a round that `winner` (a slot) wins, restarts it from two seats at once and
  // checks every peer agrees on one new lineup.
  const round = async (winner, restarters, expected) => {
    const peers = everyone.filter((peer) => expected.slots.has(peer));
    await playing(...everyone);
    const { round: before } = await view(host.page);
    for (let slot = 0; slot < 5; slot++) if (slot !== winner) await ringOut(host.page, slot);
    for (const { page } of everyone) await expect.poll(async () => (await inspect(page)).match.winner).toBe(winner);
    await Promise.all(restarters.map(({ page }) => page.getByRole("button", { name: "Restart (R)" }).click()));
    for (const peer of everyone) {
      await expect.poll(async () => (await view(peer.page)).round, { timeout: 10000 }).toBe(before + 1);
      const state = await view(peer.page);
      expect(state.session).toEqual(await view(host.page).then(({ session }) => session));
      expect(state.slot).toBe(expected.slots.get(peer) ?? -1);
      expect(state.colors).toEqual(expected.colors);
      if (!peers.includes(peer)) await expect(peer.page.getByRole("status")).toHaveText("Watching");
    }
    await host.page.waitForTimeout(500);
    expect((await view(host.page)).round).toBe(before + 1);
  };
  // Blue (third) wins; the longest-seated loser, the host, makes way and the watcher takes red.
  await round(2, [third, fourth], {
    slots: new Map([[guest, 0], [third, 1], [fourth, 2], [fifth, 3], [watcher, 4]]),
    colors: [1, 2, 3, 4, 0],
  });
  await expect(third.page.getByRole("status")).not.toHaveText("Watching");
  expect((await inspect(host.page)).state).toBe("ready");
  // The former watcher (red, slot 4) wins; green leaves and the host returns with the freed colour.
  await round(4, [watcher, third], {
    slots: new Map([[third, 0], [fourth, 1], [fifth, 2], [watcher, 3], [host, 4]]),
    colors: [2, 3, 4, 0, 1],
  });
  expect((await view(host.page)).session.queue).toHaveLength(1);
  for (const peer of everyone) expect(peer.errors).toEqual([]);
});

test("a player who reloads between rounds keeps their seat and colour", async ({ browser, baseURL }) => {
  const { peers } = await group(browser, baseURL, 3);
  const [host, guest, third] = peers;
  await playing(...peers);
  for (const slot of [0, 1]) await ringOut(host.page, slot);
  await expect(third.page.getByRole("status")).toHaveText("You win!");
  const { round } = (await inspect(host.page)).match;
  await guest.page.reload();
  await join(guest.page, "Green");
  await expect.poll(async () => (await inspect(guest.page)).state, { timeout: 15000 }).toBe("ready");
  expect((await inspect(guest.page)).slot).toBe(1);
  await third.page.getByRole("button", { name: "Restart (R)" }).click();
  for (const [slot, { page }] of peers.entries()) {
    await expect.poll(async () => (await inspect(page)).match.round).toBe(round + 1);
    expect((await inspect(page)).slot).toBe(slot);
    expect(await page.evaluate(async () => {
      const { app } = await import("/js/bundle.js");
      return app.getControllerForElementAndIdentifier(document.getElementById("app"), "game").colors;
    })).toEqual([0, 1, 2]);
  }
  await playing(...peers);
  await dash(guest, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(host.page)).match.acks[1]).toBe(1);
  for (const peer of peers) expect(peer.errors).toEqual([]);
});

test("a player who drops mid-round shows as away, stays solid and reclaims their seat until the next round", async ({ browser, baseURL }) => {
  test.setTimeout(90000);
  const { peers } = await group(browser, baseURL, 3);
  const [host, guest, third] = peers;
  const freeze = () => guest.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    clearInterval(game.net.timer);
    cancelAnimationFrame(game.gameLoop);
  });
  const away = async (value) => {
    for (const { page } of [host, third]) {
      await expect.poll(async () => (await inspect(page)).match.players[1].away, { timeout: 4000 }).toBe(value);
    }
  };
  await playing(...peers);
  await dash(guest, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(host.page)).match.acks[1]).toBe(1);
  await freeze();
  await away(true);
  await expect(third.page.locator("#roster")).toContainText("away");
  expect((await inspect(host.page)).match.phase).toBe("playing");
  expect(await host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    return app.getControllerForElementAndIdentifier(document.getElementById("app"), "game")
      .physics.bodies[1].rigidBody.isEnabled();
  })).toBe(true);

  await guest.page.reload();
  await join(guest.page, "Green");
  await expect.poll(async () => (await inspect(guest.page)).state, { timeout: 15000 }).toBe("ready");
  expect((await inspect(guest.page)).slot).toBe(1);
  await away(false);
  await dash(guest, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(host.page)).match.acks[1]).toBe(2);

  await freeze();
  await away(true);
  const { round } = (await inspect(host.page)).match;
  for (const slot of [1, 0]) await ringOut(host.page, slot);
  await expect(third.page.getByRole("status")).toHaveText("You win!");
  await third.page.getByRole("button", { name: "Restart (R)" }).click();
  for (const [slot, { page }] of [[0, host], [1, third]]) {
    await expect.poll(async () => (await inspect(page)).match.round).toBe(round + 1);
    expect((await inspect(page)).slot).toBe(slot);
    expect((await inspect(page)).match.players).toHaveLength(2);
  }
  for (const peer of [host, third]) expect(peer.errors).toEqual([]);
});

test("an incompatible waiting peer is never seated or able to restart, and a departed guest goes away", async ({ browser, baseURL }) => {
  const { host, guest, invite } = await pair(browser, baseURL);
  const extra = await player(browser, invite, "Extra");
  await expect(extra.page.getByRole("status")).toHaveText("Watching");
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
  await guest.page.getByRole("button", { name: "Restart (R)" }).click();
  await expect.poll(async () => (await inspect(host.page)).match.round).toBe(round + 1);
  expect((await inspect(host.page)).match.players).toHaveLength(2);
  await guest.context.close();
  await expect.poll(async () => (await inspect(host.page)).match.players[1].away, { timeout: 4000 }).toBe(true);
  await expect(host.page.locator("#roster")).toContainText("away");
  const state = await inspect(host.page);
  expect(state.state).toBe("ready");
  expect(state.match.players[1].out).toBe(false);
  expect((await inspect(extra.page)).slot).toBe(-1);
  expect(host.errors).toEqual([]);
});

test("waiting peers are seated at the next round and departed players are dropped", async ({ browser, baseURL }) => {
  const { host, guest, invite } = await pair(browser, baseURL);
  const extra = await player(browser, invite, "Blue");
  await expect(extra.page.getByRole("status")).toHaveText("Watching");
  await expect(host.page.locator("#roster")).toContainText("watching");
  expect((await inspect(host.page)).match.players).toHaveLength(2);
  await guest.page.getByRole("button", { name: "Restart (R)" }).click();
  for (const [peer, slot] of [[host, 0], [guest, 1], [extra, 2]]) {
    await expect.poll(async () => (await inspect(peer.page)).slot).toBe(slot);
    await expect.poll(async () => (await inspect(peer.page)).state).toBe("ready");
    await expect.poll(async () => (await inspect(peer.page)).match.players.length).toBe(3);
  }
  await playing(host, guest, extra);
  await dash(extra, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(host.page)).match.acks[2]).toBe(1);
  await host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    app.getControllerForElementAndIdentifier(document.getElementById("app"), "game")
      .physics.setBallState(0, { x: 280, y: 0, vx: 0, vy: 0 });
  });
  const banner = (page) => page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    return app.getControllerForElementAndIdentifier(document.getElementById("app"), "game").bannerText();
  });
  await expect.poll(() => banner(host.page)).toBe("Eliminated");
  await expect.poll(() => banner(extra.page)).toBeUndefined();
  await guest.context.close();
  await expect.poll(async () => (await inspect(host.page)).match.players[1].away, { timeout: 4000 }).toBe(true);
  await ringOut(host.page, 1);
  await expect(host.page.getByRole("status")).toHaveText("Blue wins!");
  await expect(extra.page.getByRole("status")).toHaveText("You win!");
  await host.page.getByRole("button", { name: "Restart (R)" }).click();
  for (const [peer, slot] of [[host, 0], [extra, 1]]) {
    await expect.poll(async () => (await inspect(peer.page)).slot).toBe(slot);
    await expect.poll(async () => (await inspect(peer.page)).match.players.length).toBe(2);
  }
  await extra.context.close();
  await expect.poll(async () => (await inspect(host.page)).match.players[1].away, { timeout: 4000 }).toBe(true);
  await host.page.getByRole("button", { name: "Restart (R)" }).click();
  await expect(host.page.getByRole("status")).toHaveText("Waiting for opponent…");
  const late = await player(browser, invite, "Late");
  for (const [peer, slot] of [[host, 0], [late, 1]]) {
    await expect.poll(async () => (await inspect(peer.page)).slot, { timeout: 15000 }).toBe(slot);
    await expect.poll(async () => (await inspect(peer.page)).state).toBe("ready");
  }
  await playing(host, late);
  expect(host.errors).toEqual([]);
  expect(late.errors).toEqual([]);
});

test("play pauses while the host is briefly silent and resumes when it returns", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL);
  await playing(host, guest);
  const heartbeat = (on) => host.page.evaluate(async (on) => {
    const { app } = await import("/js/bundle.js");
    const { net } = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    clearInterval(net.timer);
    if (on) net.timer = setInterval(() => net.send(), 100);
  }, on);
  await heartbeat(false);
  await expect(guest.page.getByRole("status")).toHaveText("Reconnecting to host…", { timeout: 4000 });
  const { tick } = (await inspect(guest.page)).match;
  await guest.page.waitForTimeout(500);
  expect((await inspect(guest.page)).match.tick).toBe(tick);
  await heartbeat(true);
  await expect.poll(async () => (await inspect(guest.page)).state).toBe("ready");
  await expect.poll(async () => (await inspect(guest.page)).match.tick).toBeGreaterThan(tick + 60);
  await dash(guest, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(host.page)).match.acks[1]).toBe(1);
  for (const peer of [host, guest]) expect(peer.errors).toEqual([]);
});

test("when the host closes mid-round the next peer takes over and every peer agrees on the winner", async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const { peers } = await group(browser, baseURL, 3);
  const [host, guest, third] = peers;
  await playing(...peers);
  await dash(guest, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(host.page)).match.acks[1]).toBe(1);
  const { tick } = (await inspect(guest.page)).match;
  await host.context.close();
  await expect(third.page.getByRole("status")).toHaveText("Reconnecting to host…", { timeout: 4000 });
  await expect.poll(async () => (await inspect(guest.page)).host, { timeout: 10000 }).toBe(true);
  for (const { page } of [guest, third]) {
    await expect.poll(async () => (await inspect(page)).state).toBe("ready");
    await expect.poll(async () => (await inspect(page)).match.players[0].away).toBe(true);
    expect((await inspect(page)).match.tick).toBeGreaterThan(tick);
  }
  expect((await inspect(guest.page)).match.acks[1]).toBe(1);
  await dash(third, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(guest.page)).match.acks[2]).toBe(1);
  for (const slot of [0, 1]) await ringOut(guest.page, slot);
  await expect(third.page.getByRole("status")).toHaveText("You win!");
  await expect(guest.page.getByRole("status")).toHaveText("Blue wins!");
  for (const peer of [guest, third]) expect(peer.errors).toEqual([]);
});

test("a host who reloads mid-round returns as a player under the new host", async ({ browser, baseURL }) => {
  test.setTimeout(60000);
  const { host, guest } = await pair(browser, baseURL);
  await playing(host, guest);
  await dash(host, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(guest.page)).match.acks[0]).toBe(1);
  await host.page.reload();
  await join(host.page, "Red");
  await expect.poll(async () => (await inspect(guest.page)).host, { timeout: 10000 }).toBe(true);
  await expect.poll(async () => (await inspect(host.page)).state, { timeout: 15000 }).toBe("ready");
  expect(await inspect(host.page)).toMatchObject({ slot: 0, host: false });
  await expect.poll(async () => (await inspect(guest.page)).match.players[0].away).toBe(false);
  await dash(host, { x: 0, y: 0 });
  await expect.poll(async () => (await inspect(guest.page)).match.acks[0]).toBe(2);
  await ringOut(guest.page, 1);
  await expect(host.page.getByRole("status")).toHaveText("You win!");
  await expect(guest.page.getByRole("status")).toHaveText("Red wins!");
  await sameWorld(guest, host);
  for (const peer of [host, guest]) expect(peer.errors).toEqual([]);
});

test("a silent host and signaling failures produce explicit connection states", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL);
  await host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    clearInterval(game.net.timer);
    cancelAnimationFrame(game.gameLoop);
  });
  await expect(guest.page.getByRole("status")).toHaveText("Reconnecting to host…", { timeout: 4000 });
  await expect(guest.page.getByRole("button", { name: "Restart (R)" })).toBeDisabled();
  await expect.poll(async () => (await inspect(guest.page)).host, { timeout: 8000 }).toBe(true);
  expect((await inspect(guest.page)).state).toBe("ready");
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
    const id = game.net.session().host;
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
  // A failed host hands over at once, without the grace period.
  await expect(host.page.getByRole("status")).toHaveText("Connection lost", { timeout: 4000 });
  await expect(host.page.getByRole("link", { name: "New room" })).toBeVisible();
  await expect.poll(async () => (await inspect(guest.page)).host, { timeout: 2000 }).toBe(true);
  for (const peer of [host, guest]) expect(peer.errors).toEqual([]);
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

test("malformed room state fails explicitly without crashing the physics engine", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL);
  await guest.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    game.net.match.set("session", { id: "broken", players: [] });
  });
  await expect(host.page.getByRole("status")).toHaveText("Invalid room state received");
  await expect(host.page.getByRole("button", { name: "Restart (R)" })).toBeDisabled();
  expect(host.errors).toEqual([]);
});

test("malformed player input sidelines only that guest until the next round", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL);
  await playing(host, guest);
  await guest.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    game.net.publish({ kind: "input", control: { aim: { x: 100, y: 0 }, charge: 1 }, commands: [] }, true);
  });
  for (const { page } of [host, guest]) {
    await expect.poll(async () => (await inspect(page)).match.players[1].away).toBe(true);
  }
  await dash(guest, { x: 0, y: 0 });
  await host.page.waitForTimeout(500);
  expect(await inspect(host.page)).toMatchObject({ state: "ready", match: { acks: [0, 0] } });
  const { round } = (await inspect(host.page)).match;
  await ringOut(host.page, 1);
  await expect(host.page.getByRole("status")).toHaveText("You win!");
  await guest.page.getByRole("button", { name: "Restart (R)" }).click();
  await expect.poll(async () => (await inspect(host.page)).match.round).toBe(round + 1);
  expect((await inspect(host.page)).match.players[1].away).toBe(false);
  for (const peer of [host, guest]) expect(peer.errors).toEqual([]);
});

test("a malformed game state fails only the peer that receives it", async ({ browser, baseURL }) => {
  const { host, guest } = await pair(browser, baseURL);
  await playing(host, guest);
  await host.page.evaluate(async () => {
    const { app } = await import("/js/bundle.js");
    const game = app.getControllerForElementAndIdentifier(document.getElementById("app"), "game");
    game.net.publish({ kind: "snapshot", epoch: game.epoch, snapshot: { ...game.match.snapshot(), tick: -1 } }, true);
  });
  await expect(guest.page.getByRole("status")).toHaveText("Invalid game state received");
  await expect.poll(async () => (await inspect(host.page)).match.players[1].away, { timeout: 4000 }).toBe(true);
  expect((await inspect(host.page)).state).toBe("ready");
  for (const peer of [host, guest]) expect(peer.errors).toEqual([]);
});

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
  await expect.poll(async () => (await inspect(host.page)).match.players[1].away, { timeout: 4000 }).toBe(true);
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
  await expect(host.page.getByRole("status")).toHaveText("Green wins!");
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
