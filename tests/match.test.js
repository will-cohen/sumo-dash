import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { Match } from "../src/js/match.js";
import { PhysicsEngine } from "../src/js/physics.js";
import { params } from "../src/js/tuning.js";

const engines = [];
afterEach(() => {
  for (const engine of engines.splice(0)) engine.reset();
});

async function createMatch() {
  const physics = new PhysicsEngine();
  await physics.init();
  engines.push(physics);
  return new Match(physics);
}

function play(match) {
  for (let tick = 0; tick < 180; tick++) match.step();
}

test("countdown, charge, stroke, cooldown and restart preserve solo rules", async () => {
  const match = await createMatch();
  play(match);
  assert.equal(match.phase, "playing");
  assert.equal(match.dash(0, { seq: 1, charge: params.maxCharge, aim: { x: 1, y: 0 } }), true);
  assert.equal(match.physics.getBallState(0).vx, 0);
  for (let tick = 0; tick < 11; tick++) match.step();
  assert.equal(match.players[0].cooldown, params.cooldown);
  assert.equal(match.physics.getBallState(0).vx, params.maxDashSpeed);
  assert.equal(match.dash(0, { seq: 2, charge: 60, aim: { x: 1, y: 0 } }), false);
  match.reset(1);
  assert.equal(match.phase, "countdown");
  assert.equal(match.round, 1);
  assert.deepEqual(match.acks, [0, 0]);
  assert.equal(match.physics.getBallState(0).x, -80);
});

test("snapshots restore both balls, angular motion, controls and round outcome", async () => {
  const host = await createMatch();
  const guest = await createMatch();
  play(host);
  host.setControl(1, { aim: { x: 0, y: -1 }, charge: 30 });
  host.physics.setBallState(0, { x: 280, y: 0, vx: 10, vy: 5, angle: 1, av: 2 });
  host.step();
  guest.restore(host.snapshot());
  assert.deepEqual(guest.snapshot(), host.snapshot());
  assert.equal(guest.winner, 1);
  assert.equal(guest.phase, "gameOver");
});

test("prediction does not decide the winner and replays only unacknowledged dashes", async () => {
  const host = await createMatch();
  const guest = await createMatch();
  play(host);
  guest.restore(host.snapshot());
  const command = { seq: 1, charge: 60, aim: { x: -1, y: 0 }, tick: guest.tick };
  guest.dash(1, command);
  for (let tick = 0; tick < 12; tick++) guest.step(false);
  guest.reconcile(host.snapshot(), 1, [command]);
  assert.ok(guest.physics.getBallState(1).vx < 0);
  host.dash(1, command);
  for (let tick = 0; tick < 12; tick++) host.step();
  guest.reconcile(host.snapshot(), 1, [command]);
  assert.deepEqual(guest.snapshot(), host.snapshot());
  guest.physics.setBallState(1, { x: 300, y: 0, vx: 0, vy: 0 });
  guest.step(false);
  assert.equal(guest.phase, "playing");
});

test("identical inputs produce identical collisions over five minutes at 60Hz", async () => {
  const first = await createMatch();
  const second = await createMatch();
  for (let tick = 0; tick < 18000; tick++) {
    if (first.phase === "gameOver") {
      first.reset(first.round + 1);
      second.reset(second.round + 1);
    }
    if (first.phase === "playing" && tick % 150 === 0) {
      const slot = (tick / 150) % 2;
      const command = {
        seq: tick + 1,
        charge: 20 + (tick % 41),
        aim: { x: slot ? -1 : 1, y: 0 },
      };
      first.dash(slot, command);
      second.dash(slot, command);
    }
    first.step();
    second.step();
    if (tick % 60 === 0) assert.deepEqual(first.snapshot(), second.snapshot());
  }
});

test("in-flight snapshots do not rewind a locally predicted stroke or cooldown", async () => {
  const host = await createMatch();
  const guest = await createMatch();
  play(host);
  guest.restore(host.snapshot());
  const command = { seq: 1, charge: 60, aim: { x: 1, y: 0 }, tick: guest.tick };
  guest.dash(1, command);
  for (let tick = 0; tick < 24; tick++) {
    host.step();
    guest.step(false);
    if (tick % 6 === 5) guest.reconcile(host.snapshot(), 1, [command]);
  }
  assert.equal(guest.players[1].cooldown, params.cooldown - 13);
  assert.ok(guest.physics.getBallState(1).x > 80);
  assert.ok(guest.physics.getBallState(1).vx > 0);
});

async function createGroup(count) {
  const match = await createMatch();
  match.reset(0, count);
  return match;
}

function ringOut(match, ...slots) {
  for (const slot of slots) match.physics.setBallState(slot, { x: 0, y: 400, vx: 0, vy: 0 });
  match.step();
}

test("two to five balls spawn evenly around the centre, facing inward", async () => {
  for (let count = 2; count <= 5; count++) {
    const match = await createGroup(count);
    const balls = match.snapshot().balls;
    assert.equal(balls.length, count);
    assert.deepEqual(match.acks, Array(count).fill(0));
    for (const [slot, ball] of balls.entries()) {
      assert.ok(Math.abs(Math.hypot(ball.x, ball.y) - 80) < 1);
      const { aim } = match.players[slot];
      assert.ok(Math.abs(aim.x * ball.x + aim.y * ball.y + Math.hypot(ball.x, ball.y)) < 1e-9);
    }
  }
});

test("eliminated balls leave play and the last ball in wins", async () => {
  const match = await createGroup(4);
  play(match);
  ringOut(match, 1);
  assert.equal(match.players[1].out, true);
  assert.equal(match.phase, "playing");
  assert.equal(match.dash(1, { seq: 1, charge: 30, aim: { x: 1, y: 0 } }), false);
  const { x, y } = match.physics.getBallState(1);
  for (let tick = 0; tick < 10; tick++) match.step();
  assert.deepEqual([match.physics.getBallState(1).x, match.physics.getBallState(1).y], [x, y]);
  ringOut(match, 3);
  assert.equal(match.phase, "playing");
  ringOut(match, 0);
  assert.equal(match.phase, "gameOver");
  assert.equal(match.winner, 2);
});

test("simultaneous final ring-outs are a draw", async () => {
  const match = await createGroup(3);
  play(match);
  ringOut(match, 0);
  assert.equal(match.phase, "playing");
  ringOut(match, 1, 2);
  assert.equal(match.phase, "gameOver");
  assert.equal(match.winner, null);
});

test("five-ball snapshots restore count and eliminations", async () => {
  const host = await createGroup(5);
  const guest = await createMatch();
  play(host);
  ringOut(host, 3);
  guest.restore(host.snapshot());
  assert.equal(guest.count, 5);
  assert.deepEqual(guest.snapshot(), host.snapshot());
  assert.equal(guest.physics.bodies[3].rigidBody.isEnabled(), false);
  host.reset(1);
  guest.restore(host.snapshot());
  assert.equal(guest.physics.bodies[3].rigidBody.isEnabled(), true);
});

test("away players keep a solid ball that takes no input and can still be rung out", async () => {
  const match = await createGroup(3);
  play(match);
  assert.equal(match.setAway(1, true), true);
  assert.equal(match.setAway(1, true), false);
  assert.equal(match.dash(1, { seq: 1, charge: 30, aim: { x: 1, y: 0 } }), false);
  assert.equal(match.physics.bodies[1].rigidBody.isEnabled(), true);
  match.physics.setBallState(1, { x: 0, y: 0, vx: 50, vy: 0 });
  match.step();
  assert.ok(match.physics.getBallState(1).x > 0);
  ringOut(match, 1);
  assert.deepEqual([match.players[1].out, match.players[1].away], [true, true]);
  assert.equal(match.phase, "playing");
  assert.equal(match.setAway(2, true), true);
  assert.equal(match.setAway(2, false), true);
  assert.equal(match.dash(2, { seq: 1, charge: 30, aim: { x: 1, y: 0 } }), true);
});
