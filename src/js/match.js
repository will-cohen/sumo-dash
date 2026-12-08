import { params } from "./tuning.js";

export const STEP_MS = 1000 / 60;

export class Match {
  constructor(physics) {
    this.physics = physics;
    this.reset(0);
  }

  reset(round) {
    this.physics.clearBalls();
    this.physics.createBall(-80, 0);
    this.physics.createBall(80, 0);
    this.applyParams();
    this.round = round;
    this.tick = 0;
    this.countdown = 180;
    this.phase = "countdown";
    this.winner = null;
    this.acks = [0, 0];
    this.players = [0, 1].map((slot) => ({
      aim: { x: slot ? -1 : 1, y: 0 },
      charge: 0,
      cooldown: 0,
      strike: null,
      hit: null,
      cueAlpha: 1,
    }));
  }

  applyParams() {
    const { friction, restitution, damping, playerMass, opponentMass, arenaRadius } = params;
    [playerMass, opponentMass].forEach((mass, slot) =>
      this.physics.setBallProps(slot, { mass, friction, restitution, damping }),
    );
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
    if (this.phase !== "playing" || player.cooldown || player.strike) return false;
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
      if (authoritative) {
        const loser = [0, 1].find((slot) => this.physics.checkBallOutOfBounds(slot));
        if (loser !== undefined) {
          this.phase = "gameOver";
          this.winner = 1 - loser;
        }
      }
    }
    for (const player of this.players) {
      player.cueAlpha = Math.max(0, Math.min(1,
        player.cueAlpha + (player.cooldown ? -1 : 1) / params.cueFade,
      ));
    }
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
      balls: [0, 1].map((slot) => this.physics.getBallState(slot)),
    };
  }

  restore(snapshot) {
    if (snapshot.round !== this.round) this.reset(snapshot.round);
    const { round, tick, countdown, phase, winner } = snapshot;
    Object.assign(this, { round, tick, countdown, phase, winner });
    this.acks = [...snapshot.acks];
    this.players = structuredClone(snapshot.players);
    snapshot.balls.forEach((ball, slot) => this.physics.setBallState(slot, ball));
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
    if (predicted) {
      this.physics.setBallState(slot, predicted.ball);
      this.players[slot] = predicted.player;
      this.acks[slot] = predicted.ack;
    }
  }
}
