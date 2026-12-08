// Render-side effects: detects dash, collision and win events from match state and plays particles.
// Never touches physics or the network, so both peers show the same thing.
import { params } from "./tuning.js";

const MAX = 256;
const TRAIL_SPEED = 150; // px/s
const FRAME_MS = 1000 / 60;

export class Effects {
  // colors: one per player slot; gold and white are appended for sparks.
  constructor(colors) {
    this.colors = [...colors, "#ffd166", "#ffffff"];
    this.gold = colors.length;
    this.white = colors.length + 1;
    for (const key of ["x", "y", "vx", "vy", "life", "ttl", "size"]) this[key] = new Float32Array(MAX);
    this.color = new Uint8Array(MAX);
    this.next = 0;
    this.listeners = [];
    this.reset();
  }

  // seats: colour index for each player slot.
  reset(seats = [0, 1]) {
    this.seats = seats;
    this.life.fill(0);
    this.touching = null; // contacts are only recorded on the first frame of a round
    this.cooldowns = [];
    this.charges = [];
    this.phase = null;
  }

  // listener(event, detail) for "dash", "hit" and "win"
  on(listener) {
    this.listeners.push(listener);
  }

  emit(event, detail) {
    for (const listener of this.listeners) listener(event, detail);
  }

  spawn(x, y, count, color, speed, ttl, size, dir = null, spread = Math.PI) {
    const base = dir ? Math.atan2(dir.y, dir.x) : 0;
    for (let n = 0; n < count; n++) {
      const i = this.next;
      this.next = (i + 1) % MAX; // overwrite the oldest particle when full
      const angle = base + (Math.random() * 2 - 1) * spread;
      const v = speed * (0.3 + Math.random() * 0.7);
      this.x[i] = x;
      this.y[i] = y;
      this.vx[i] = Math.cos(angle) * v;
      this.vy[i] = Math.sin(angle) * v;
      this.life[i] = this.ttl[i] = ttl * (0.6 + Math.random() * 0.4);
      this.size[i] = size;
      this.color[i] = color;
    }
  }

  update(match, balls, dt) {
    const touching = new Set();
    for (let i = 0; i < balls.length; i++) {
      for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i];
        const b = balls[j];
        if (match.players[i].out || match.players[j].out ||
          Math.hypot(a.x - b.x, a.y - b.y) > a.radius + b.radius + 1) continue;
        const key = i * balls.length + j;
        touching.add(key);
        if (!this.touching || this.touching.has(key)) continue;
        const impact = Math.hypot(a.vx - b.vx, a.vy - b.vy);
        this.spawn((a.x + b.x) / 2, (a.y + b.y) / 2, Math.min(8 + impact / 20, 40), this.gold, 2 + impact / 150, 28, 4);
        this.emit("hit", { impact });
      }
    }
    this.touching = touching;

    match.players.forEach((player, slot) => {
      const ball = balls[slot];
      if (player.cooldown > (this.cooldowns[slot] ?? 0) && player.hit) {
        const back = { x: -player.hit.dir.x, y: -player.hit.dir.y };
        this.spawn(ball.x, ball.y, 12, this.white, 3, 22, 3, back, 0.5);
        this.emit("dash", { slot, power: Math.min(this.charges[slot] / params.maxCharge, 1) });
      }
      this.cooldowns[slot] = player.cooldown;
      this.charges[slot] = player.charge;
      if (Math.hypot(ball.vx, ball.vy) > TRAIL_SPEED) this.spawn(ball.x, ball.y, 1, this.seats[slot], 0.3, 24, ball.radius * 0.6);
    });

    if (match.phase === "gameOver" && this.phase !== "gameOver" && match.winner !== null) {
      const ball = balls[match.winner];
      this.spawn(ball.x, ball.y, 60, this.gold, 5, 50, 3);
      this.spawn(ball.x, ball.y, 40, this.seats[match.winner], 4, 50, 4);
      this.emit("win", { slot: match.winner });
    }
    this.phase = match.phase;

    const frames = dt / FRAME_MS;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= frames;
      this.x[i] += this.vx[i] * frames;
      this.y[i] += this.vy[i] * frames;
      this.vx[i] *= 0.94;
      this.vy[i] *= 0.94;
    }
  }

  draw(ctx, cx, cy) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      const s = this.size[i] * (0.5 + 0.5 * this.life[i] / this.ttl[i]);
      ctx.globalAlpha = this.life[i] / this.ttl[i];
      ctx.fillStyle = this.colors[this.color[i]];
      ctx.fillRect(cx + this.x[i] - s / 2, cy + this.y[i] - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }
}
