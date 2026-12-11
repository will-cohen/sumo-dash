import { test } from "node:test";
import assert from "node:assert/strict";
import { connectionOptions, peerFailureText, randomId, roomName, nextLineup, validCommand, validControl, validSnapshot } from "../src/js/network.js";
import { PhysicsEngine } from "../src/js/physics.js";
import { Match } from "../src/js/match.js";

test("signaling configuration preserves deployment overrides and rejects mixed content", () => {
  assert.equal(connectionOptions(new URL("http://localhost:8080/game/")).signaling, "ws://localhost:4444/");
  assert.equal(connectionOptions(new URL("https://sumo-dash.netlify.app/game/"),
    "wss://signaling.example.com").signaling, "wss://signaling.example.com/");
  const options = connectionOptions(new URL("https://example.com/game/?signaling=wss://peer.example.com&lag=200"));
  assert.deepEqual(options, { signaling: "wss://peer.example.com/", lag: 200 });
  assert.throws(() => connectionOptions(new URL("https://example.com/game/")), /requires a secure/);
  assert.throws(() => connectionOptions(new URL("http://localhost/?signaling=https://example.com")), /must use/);
  assert.throws(() => connectionOptions(new URL("http://localhost/?lag=-1")), /non-negative/);
  assert.throws(() => connectionOptions(new URL("http://localhost/?lag=nope")), /non-negative/);
});

test("network inputs reject non-finite motion, invalid directions and malformed commands", () => {
  assert.equal(Boolean(validControl({ aim: { x: 1, y: 0 }, charge: 30 })), true);
  for (const aim of [null, { x: NaN, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }]) {
    assert.equal(Boolean(validControl({ aim, charge: 30 })), false);
  }
  assert.equal(Boolean(validCommand({ seq: 1, tick: 200, aim: { x: 0, y: -1 }, charge: 60 })), true);
  assert.equal(Boolean(validCommand({ seq: -1, tick: 200, aim: { x: 1, y: 0 }, charge: 60 })), false);
});

test("snapshots require complete, equally sized ball and player states", async () => {
  const physics = new PhysicsEngine();
  await physics.init();
  try {
    const match = new Match(physics);
    const snapshot = match.snapshot();
    assert.equal(Boolean(validSnapshot(snapshot)), true);
    snapshot.balls[0].vx = Infinity;
    assert.equal(Boolean(validSnapshot(snapshot)), false);
    snapshot.balls[0].vx = 0;
    snapshot.players[1].strike = { dir: { x: 1, y: 0 }, t: 0, total: NaN, speed: 500 };
    assert.equal(Boolean(validSnapshot(snapshot)), false);
    snapshot.players[1].strike = null;
    snapshot.phase = "gameOver";
    assert.equal(Boolean(validSnapshot(snapshot)), false);
    snapshot.winner = 0;
    assert.equal(Boolean(validSnapshot(snapshot)), false);
    snapshot.players[1].out = true;
    assert.equal(Boolean(validSnapshot(snapshot)), true);
    snapshot.winner = null;
    assert.equal(Boolean(validSnapshot(snapshot)), false);
    snapshot.players[0].out = true;
    assert.equal(Boolean(validSnapshot(snapshot)), true);
    snapshot.winner = 2;
    assert.equal(Boolean(validSnapshot(snapshot)), false);
    for (const count of [1, 6]) {
      match.reset(0, count);
      assert.equal(Boolean(validSnapshot(match.snapshot())), false);
    }
    for (const count of [3, 5]) {
      match.reset(0, count);
      const group = match.snapshot();
      assert.equal(Boolean(validSnapshot(group)), true);
      group.acks.pop();
      assert.equal(Boolean(validSnapshot(group)), false);
    }
    match.reset(0, 4);
    const group = match.snapshot();
    group.players[2].out = "no";
    assert.equal(Boolean(validSnapshot(group)), false);
  } finally {
    physics.reset();
  }
});

test("winner stays: open seats fill first, then the longest-seated losers rotate out", () => {
  const lineup = (players, winner, queue, colors = players.map((_, slot) => slot)) =>
    nextLineup(players, winner, queue, colors);
  // Open seats fill in queue order.
  assert.deepEqual(lineup([1, 2], 1, [3, 4]), { players: [1, 2, 3, 4], queue: [], colors: [0, 1, 2, 3] });
  // Full table: one watcher per longest-seated loser, taking the freed colours; replaced players queue at the back.
  assert.deepEqual(lineup([1, 2, 3, 4, 5], 1, [6, 7]), { players: [1, 4, 5, 6, 7], queue: [2, 3], colors: [0, 3, 4, 1, 2] });
  // Open seats first; newly seated players are not losers.
  assert.deepEqual(lineup([1, 2, 3, 4], 3, [5, 6, 7]), { players: [3, 4, 5, 6, 7], queue: [1, 2], colors: [2, 3, 0, 1, 4] });
  // More watchers than losers.
  assert.deepEqual(lineup([1, 2], 2, [3, 4, 5, 6, 7, 8]), { players: [2, 3, 4, 5, 6], queue: [7, 8, 1], colors: [1, 0, 2, 3, 4] });
  // No one waiting: the lineup is unchanged.
  assert.deepEqual(lineup([1, 2, 3], 2, []), { players: [1, 2, 3], queue: [], colors: [0, 1, 2] });
  // A draw only fills open seats.
  assert.deepEqual(lineup([1, 2, 3, 4, 5], null, [6]), { players: [1, 2, 3, 4, 5], queue: [6], colors: [0, 1, 2, 3, 4] });
  assert.deepEqual(lineup([1, 2, 3], null, [4, 5, 6]), { players: [1, 2, 3, 4, 5], queue: [6], colors: [0, 1, 2, 3, 4] });
  // A departed winner counts as no winner; departed players' colours are reused.
  assert.deepEqual(lineup([1, 3, 4], 2, [6, 7], [0, 2, 3]), { players: [1, 3, 4, 6, 7], queue: [], colors: [0, 2, 3, 1, 4] });
  // Players keep their colours however seats shift.
  assert.deepEqual(lineup([2, 3], 3, [8], [4, 1]), { players: [2, 3, 8], queue: [], colors: [4, 1, 0] });
});

test("randomId works without crypto.randomUUID, as on plain-http LAN pages", (t) => {
  Object.defineProperty(crypto, "randomUUID", { value: undefined, configurable: true });
  t.after(() => delete crypto.randomUUID);
  const id = randomId();
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.notEqual(id, randomId());
});

test("roomName gives short adjective-animal-suffix names that pass the room check", () => {
  const name = roomName();
  assert.match(name, /^[a-z]+-[a-z]+-[a-z0-9]{4}$/);
  assert.ok(name.length <= 20);
});

test("peer failures say where to allow local network access", () => {
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  const iphone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
  assert.match(peerFailureText(android), /address bar and allow Local network access/);
  assert.match(peerFailureText(iphone), /Privacy & Security > Local Network/);
  assert.match(peerFailureText("Mozilla/5.0 (Windows NT 10.0) Firefox/133.0"), /access devices on your local network/);
});
