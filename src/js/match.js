import { params } from "./tuning.js";

export const STEP_MS = 1000 / 60;
export const MAX_PLAYERS = 5;
const SPAWN = 80; // spawn circle radius (px)

export class Match {
  constructor(physics, count = 2) {
    this.physics = physics;
    this.reset(0, count);
  }

  // Spawns `count` balls evenly on a circle, facing the centre; slot 0 starts on the left.
  reset(round, count = this.count) {
    this.count = count;
    this.physics.clearBalls();
    this.players = Array.from({ length: count }, (_, slot) => {
      const angle = Math.PI + (2 * Math.PI * slot) / count;
      const x = Math.round(SPAWN * Math.cos(angle));
      const y = Math.round(SPAWN * Math.sin(angle));
      this.physics.createBall(x, y);
      const r = Math.hypot(x, y);
      return { aim: { x: -x / r, y: -y / r }, charge: 0, cooldown: 0, strike: null, hit: null, cueAlpha: 1, out: false, away: false };
    });
    this.applyParams();
    this.round = round;
    this.tick = 0;
    this.countdown = 180;
    this.phase = "countdown";
    this.winner = null;
    this.acks = Array(count).fill(0);
  }

  applyParams() {
    const { friction, restitution, damping, playerMass, opponentMass, arenaRadius } = params;
    this.players.forEach((_, slot) => this.physics.setBallProps(slot, {
      mass: slot ? opponentMass : playerMass, friction, restitution, damping,
    }));
    this.physics.arenaRadius = arenaRadius;
  }

  setControl(slot, { aim, charge }) {
    const player = this.players[slot];
    player.aim = { ...aim };
    if (!player.strike) player.charge = player.cooldown ? 0 : charge;
  }

  dash(slot, { seq, aim, charge }) {
    if (seq <= this.acks[slot]) return false;
    this.acks[slot] = seq;
    const player = this.players[slot];
    if (this.phase !== "playing" || player.out || player.away || player.cooldown || player.strike) return false;
    player.charge = Math.min(charge, params.maxCharge);
    const ratio = player.charge / params.maxCharge;
    const speed = params.minDashSpeed + (params.maxDashSpeed - params.minDashSpeed) * ratio;
    const pull = 4 + params.maxPull * ratio;
    player.strike = { dir: { ...aim }, speed, t: 0, total: speed ? (120 * pull) / speed : 0 };
    player.hit = null;
    return true;
  }

  step(authoritative = true) {
    this.tick++;
    this.countdown = Math.max(-40, this.countdown - 1);
    if (this.phase === "countdown" && this.countdown <= 0) this.phase = "playing";
    if (this.phase === "playing") {
      this.physics.step();
      this.players.forEach((player, slot) => {
        if (player.cooldown > 0) player.cooldown--;
        if (!player.strike || ++player.strike.t < player.strike.total) return;
        const { dir, speed } = player.strike;
        const { x, y } = this.physics.getBallState(slot);
        player.hit = { x, y, dir };
        this.physics.applyVelocity(slot, dir.x * speed, dir.y * speed);
        player.strike = null;
        player.charge = 0;
        player.cooldown = params.cooldown;
      });
      if (authoritative) this.eliminate();
    }
    for (const player of this.players) {
      player.cueAlpha = Math.max(0, Math.min(1,
        player.cueAlpha + (player.cooldown ? -1 : 1) / params.cueFade,
      ));
    }
  }

  // Rings out every ball past the edge this tick.
  eliminate() {
    this.players.forEach((player, slot) => {
      if (!player.out && this.physics.checkBallOutOfBounds(slot)) this.setOut(slot, true);
    });
    this.settle();
  }

  // An away player's ball stays solid but takes no input; returns whether anything changed.
  setAway(slot, away) {
    const player = this.players[slot];
    if (player.away === away) return false;
    player.away = away;
    return true;
  }

  // The last ball in wins; none left is a draw.
  settle() {
    const alive = this.players.flatMap((player, slot) => (player.out ? [] : [slot]));
    if (alive.length > 1) return;
    this.phase = "gameOver";
    this.winner = alive[0] ?? null;
  }

  setOut(slot, out) {
    this.players[slot].out = out;
    this.physics.setEnabled(slot, !out);
  }

  snapshot() {
    return {
      round: this.round,
      tick: this.tick,
      countdown: this.countdown,
      phase: this.phase,
      winner: this.winner,
      acks: [...this.acks],
      players: structuredClone(this.players),
      balls: this.players.map((_, slot) => this.physics.getBallState(slot)),
    };
  }

  restore(snapshot) {
    if (snapshot.round !== this.round || snapshot.players.length !== this.count) {
      this.reset(snapshot.round, snapshot.players.length);
    }
    const { round, tick, countdown, phase, winner } = snapshot;
    Object.assign(this, { round, tick, countdown, phase, winner });
    this.acks = [...snapshot.acks];
    this.players = structuredClone(snapshot.players);
    snapshot.balls.forEach((ball, slot) => this.physics.setBallState(slot, ball));
    this.players.forEach((player, slot) => this.setOut(slot, player.out));
  }

  reconcile(snapshot, slot, pending) {
    const predicted = pending.some((command) => command.seq > snapshot.acks[slot] &&
      command.seq <= this.acks[slot]) && snapshot.round === this.round && snapshot.phase === "playing"
      ? { ball: this.physics.getBallState(slot), player: structuredClone(this.players[slot]), ack: this.acks[slot] }
      : null;
    const target = Math.min(Math.max(this.tick, snapshot.tick), snapshot.tick + 30);
    this.restore(snapshot);
    // Replay unacknowledged local dashes, including ones still travelling to the host.
    for (;;) {
      for (const command of pending) {
        if (command.tick <= this.tick) this.dash(slot, command);
      }
      if (this.tick >= target) break;
      this.step(false);
    }
    // An older snapshot must not undo a dash that the host has not received yet.
    if (predicted && !this.players[slot].out) {
      this.physics.setBallState(slot, predicted.ball);
      this.players[slot] = predicted.player;
      this.acks[slot] = predicted.ack;
    }
  }
}
