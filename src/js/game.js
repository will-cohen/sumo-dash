import { Controller } from "stimulus";
import { PhysicsEngine } from "./physics.js";
import { CanvasRenderer } from "./renderer.js";
import { InputHandler } from "./input.js";
import { params, mountTuningPanel } from "./tuning.js";
import { Perf } from "./perf.js";
import { Effects } from "./effects.js";
import { Sound } from "./audio.js";
import { Match, STEP_MS } from "./match.js";
import { NetworkSync, connectionOptions, ensureRoom, validCommand, validControl, validSnapshot } from "./network.js";

const COLORS = ["#e94560", "#16c784", "#3b82f6", "#f59e0b", "#a855f7"];
const NAMES = ["Red", "Green", "Blue", "Orange", "Purple"];
const AWAY = "#64748b";

export default class GameController extends Controller {
  async connect() {
    this.active = true;
    this.net = null;
    this.roundKey = null;
    this.connectionError = null;
    this.events = new AbortController();
    this.canvas = this.element.querySelector("#gameCanvas");
    this.physics = new PhysicsEngine();
    this.renderer = new CanvasRenderer("gameCanvas");
    this.input = new InputHandler(this.canvas);
    this.effects = new Effects(COLORS);
    this.sound = new Sound();
    this.effects.on((event, detail) => this.sound.play(event, detail));
    document.addEventListener("pointerdown", () => this.sound.unlock(), { signal: this.events.signal });
    this.renderSound();
    this.me = 0;
    this.host = true;
    this.gameState = "loading";
    this.perf = new URL(location.href).searchParams.has("perf") ? new Perf() : null;
    const physics = this.physics;
    try {
      await physics.init();
      if (!this.active || this.physics !== physics) return physics.reset();
      this.match = new Match(this.physics);
      this.reset(0);
      const url = new URL(location.href);
      if (url.searchParams.has("local")) {
        const tuning = this.element.querySelector("#tuning");
        tuning.classList.remove("hidden");
        mountTuningPanel(tuning, () => this.match.applyParams());
      } else {
        const options = connectionOptions(url);
        const room = ensureRoom();
        const name = await this.askName();
        if (!this.active || this.physics !== physics) return;
        if (typeof RTCPeerConnection !== "function") throw new Error("This browser does not support WebRTC");
        this.goOnline(room, name, options);
      }
      this.start();
    } catch (error) {
      console.error("[game] initialization failed", error);
      this.connectionError = error.message;
      this.gameState = "error";
      this.renderStatus();
      if (this.match && this.active) this.start();
    }
  }

  askName() {
    const dialog = this.element.querySelector("#nameDialog");
    const input = dialog.querySelector("input");
    input.value = localStorage.getItem("name") ?? "";
    dialog.showModal();
    return new Promise((resolve) =>
      dialog.addEventListener("close", () => {
        const name = input.value.trim() || "Player";
        localStorage.setItem("name", name);
        resolve(name);
      }, { once: true, signal: this.events.signal }),
    );
  }

  goOnline(room, name, options) {
    this.net = new NetworkSync(room, name, options);
    const invite = this.element.querySelector("#invite");
    invite.querySelector("input").value = location.href;
    invite.classList.remove("hidden");
    this.element.querySelector("#roster").classList.remove("hidden");
    this.net.onChange(() => this.onNetChange());
  }

  async copyInvite() {
    const input = this.element.querySelector("#invite input");
    const button = this.element.querySelector("#invite button");
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
      button.textContent = "Copied!";
    } catch (error) {
      console.warn("[game] clipboard unavailable; copy the selected link manually", error);
      button.textContent = "Copy manually";
      this.element.querySelector("#connectionStatus").textContent = "Select the invite link and copy it manually.";
    }
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => (button.textContent = "Copy link"), 1500);
  }

  onNetChange() {
    const t0 = performance.now();
    this.handleNetChange();
    this.perf?.add("net", t0);
  }

  handleNetChange() {
    this.renderRoster();
    const slot = this.net.slot();
    const session = this.net.session();
    if (session && session.players.length > 1) {
      const key = `${session.id}:${this.net.round()}`;
      if (key !== this.roundKey) {
        this.roundKey = key;
        this.me = slot;
        this.host = this.net.isHost();
        this.epoch = session.epoch;
        console.log("[game] round", { round: this.net.round(), slot, host: this.host, players: session.players.length });
        this.reset(this.net.round(), session.players.length);
      } else if (session.epoch !== this.epoch) this.handover(session.epoch);
    }
    this.gameState = this.live() ? this.match.phase : this.net.state;
    if (this.live() && this.roundKey) {
      if (this.host) {
        for (const { slot: guest, state: { game } } of this.net.guests()) {
          // A demoted host may still be sending its last snapshot until it sees the handover.
          if (!game || game.kind === "snapshot" || this.rejected.has(guest)) continue;
          const { kind, control, commands } = game;
          // Bad input sidelines only its sender: away, with input ignored until the next round.
          if (kind !== "input" || !validControl(control) || !Array.isArray(commands) ||
            commands.length > 32 || !commands.every(validCommand)) {
            console.warn("[game] invalid input; marking player away", { slot: guest, round: this.match.round });
            this.rejected.add(guest);
            this.remoteInputs.delete(guest);
            continue;
          }
          this.remoteInputs.set(guest, game);
        }
      } else {
        const remote = this.net.peer(session.host);
        const { kind, snapshot } = remote?.session === session.id && remote.round === this.match.round &&
          remote.game?.epoch === this.epoch && remote.game || {};
        if (kind && (kind !== "snapshot" || !validSnapshot(snapshot) ||
          snapshot.players.length !== session.players.length)) return this.net.fail("Invalid game state received");
        if (kind && snapshot.round === this.match.round && snapshot.tick > (this.lastSnapshot?.tick ?? -1)) {
          this.pending = this.pending.filter((command) => command.seq > snapshot.acks[this.me]);
          // After a reload, continue numbering from what the host has already acknowledged.
          if (this.me >= 0) this.sequence = Math.max(this.sequence, snapshot.acks[this.me]);
          this.match.reconcile(snapshot, this.me, this.pending);
          this.lastSnapshot = snapshot;
          if (this.me >= 0) this.match.setControl(this.me, this.localControl);
          this.gameState = this.match.phase;
        }
      }
    }
    this.renderStatus();
  }

  renderRoster() {
    const roster = this.net.roster();
    const key = JSON.stringify(roster);
    if (key === this.rosterKey) return;
    this.rosterKey = key;
    this.element.querySelector("#roster ul").replaceChildren(
      ...roster.map(({ name, slot, color, me, away }) => {
        const li = document.createElement("li");
        li.className = "flex items-center gap-2";
        const dot = document.createElement("span");
        dot.className = "w-3 h-3 rounded-full shrink-0";
        dot.style.background = away ? AWAY : COLORS[color] ?? AWAY;
        const label = document.createElement("span");
        label.className = "truncate";
        label.textContent = name;
        const tag = document.createElement("span");
        tag.className = "ml-auto text-xs text-slate-400 shrink-0";
        tag.textContent = [me && "you", away && "away", slot < 0 && "watching"].filter(Boolean).join(", ");
        li.append(dot, label, tag);
        return li;
      }),
    );
  }

  // Mid-round host change: the new host continues from its own world, acks included, and
  // everyone else waits for the new host's first snapshot.
  handover(epoch) {
    this.epoch = epoch;
    this.host = this.net.isHost();
    console.log("[game] handover", { epoch, host: this.host, tick: this.match.tick });
    this.lastSnapshot = null;
    this.remoteInputs = new Map();
    if (this.host) this.pending = [];
    this.publish(true);
  }

  // Unseated guests send nothing, so no stale snapshot outlives a change of host.
  publish(immediate = false) {
    if (!this.net || !this.roundKey) return;
    this.net.publish(this.host
      ? { kind: "snapshot", epoch: this.epoch, snapshot: this.match.snapshot() }
      : this.me >= 0 ? { kind: "input", control: this.localControl, commands: [...this.pending] } : null, immediate);
  }

  toggleSound() {
    this.sound.toggle();
    this.renderSound();
  }

  renderSound() {
    const button = this.element.querySelector("#sound");
    button.firstElementChild.textContent = this.sound.muted ? "off" : "on";
    button.setAttribute("aria-pressed", String(!this.sound.muted));
  }

  restart() {
    if (this.net) this.net.restart();
    else if (this.match && !this.connectionError) this.reset(this.match.round + 1);
  }

  reset(round, count) {
    this.match.reset(round, count);
    this.colors = this.net?.colors() ?? [0, 1];
    this.effects.reset(this.colors);
    this.charge = 0;
    this.sequence = 0;
    this.pending = [];
    this.remoteInputs = new Map();
    this.rejected = new Set();
    this.lastSnapshot = null;
    this.localControl = { aim: { ...(this.match.players[this.me]?.aim ?? { x: 1, y: 0 }) }, charge: 0 };
    this.input.reset();
    this.gameState = this.live() ? this.match.phase : this.net.state;
    this.publish(true);
    this.renderStatus();
  }

  start() {
    this.lastTime = performance.now();
    this.acc = 0;
    this.gameLoop = requestAnimationFrame(() => this.update());
  }

  update() {
    const now = performance.now();
    this.perf?.frame(now);
    this.net?.frame();
    this.frameMs = now - this.lastTime;
    this.acc = Math.min(this.acc + this.frameMs, 250);
    this.lastTime = now;
    if (this.input.consume("KeyR")) this.restart();
    if (this.input.consume("KeyM")) this.toggleSound();
    for (; this.acc >= STEP_MS; this.acc -= STEP_MS) this.tick();
    const t0 = performance.now();
    this.render();
    this.perf?.add("render", t0);
    this.perf?.rendered();
    this.gameLoop = requestAnimationFrame(() => this.update());
  }

  captureInput() {
    const player = this.match.players[this.me];
    const { x, y } = this.physics.getBallState(this.me);
    const aim = this.input.getAimDirection(x, y);
    let command;
    if (this.match.phase !== "playing" || player.cooldown || player.strike) this.charge = 0;
    else if (this.input.isDashPressed()) this.charge = Math.min(this.charge + 1, params.maxCharge);
    else if (this.charge > 0) {
      command = { seq: ++this.sequence, tick: this.match.tick, aim, charge: this.charge };
      if (!this.host) this.pending.push(command);
      this.match.dash(this.me, command);
      this.perf?.input(this.input.releasedAt);
      this.charge = 0;
    }
    this.localControl = { aim, charge: this.charge };
    this.match.setControl(this.me, this.localControl);
    return Boolean(command);
  }

  tick() {
    if (this.connectionError || !this.live() || (!this.host && !this.lastSnapshot)) return;
    const phase = this.match.phase;
    const acks = String(this.match.acks);
    const command = this.me >= 0 && this.captureInput();
    let away = false;
    if (this.host) {
      const departed = this.net?.departed() ?? [];
      this.match.players.forEach((_, slot) => {
        away = this.match.setAway(slot, departed.includes(slot) || this.rejected.has(slot)) || away;
      });
      for (const [slot, { control, commands }] of this.remoteInputs) {
        if (this.match.players[slot].away) continue;
        this.match.setControl(slot, control);
        for (const dash of commands) this.match.dash(slot, dash);
      }
    }
    let t0 = performance.now();
    this.match.step(this.host);
    this.perf?.add("physics", t0);
    this.gameState = this.match.phase;
    t0 = performance.now();
    this.publish(command || away || phase !== this.match.phase || acks !== String(this.match.acks));
    this.perf?.add("net", t0);
    if (phase !== this.match.phase) this.renderStatus();
  }

  // Players and watchers both run the shared world once connected.
  live() {
    return !this.net || ["ready", "watching"].includes(this.net.state);
  }

  bannerText() {
    if (this.connectionError || this.net?.state === "error") return "Connection error";
    if (!this.live()) return this.net.statusText;
    if (this.match.phase === "gameOver") {
      if (this.match.winner === null) return "Draw!";
      return this.match.winner === this.me ? "You win!" : `${NAMES[this.colors[this.match.winner]]} wins!`;
    }
    if (this.match.players[this.me]?.out) return "Eliminated";
    if (this.match.countdown > 0) return String(Math.ceil(this.match.countdown / 60));
    if (this.match.countdown > -40) return "Play";
  }

  renderStatus() {
    const status = this.element.querySelector("#connectionStatus");
    const text = this.connectionError ?? (this.net && !this.live()
      ? this.net.statusText
      : this.match?.phase === "gameOver" ? this.bannerText()
        : this.me < 0 ? "Watching"
        : this.match?.phase === "playing" ? "Playing" : "Round starting…");
    if (status.textContent !== text) status.textContent = text;
    status.dataset.state = this.connectionError ? "error" : this.net?.state ?? this.gameState;
    this.element.querySelector("#restart").disabled = Boolean(this.connectionError ||
      (this.net && (!this.live() || this.me < 0)));
    const newRoom = this.element.querySelector("#newRoom");
    newRoom.classList.toggle("hidden", !this.connectionError && !["error", "disconnected"].includes(this.net?.state));
    newRoom.href = `${location.pathname}${location.search}`;
  }

  drawCue(slot, ball) {
    const player = this.match.players[slot];
    if (!player.cueAlpha) return;
    const hit = player.cooldown && player.hit;
    const { x, y } = hit || ball;
    const dir = hit?.dir ?? player.strike?.dir ?? player.aim;
    const ratio = Math.min(player.charge / params.maxCharge, 1);
    const pull = 4 + params.maxPull * ratio;
    const stroke = player.strike;
    const offset = stroke ? pull * (1 - (stroke.t / (stroke.total || 1)) ** 2) : pull;
    const tip = ball.radius + (hit ? 0 : offset);
    this.renderer.drawLine(
      x - dir.x * tip, y - dir.y * tip,
      x - dir.x * (tip + 20), y - dir.y * (tip + 20),
      ratio >= 1 ? "#ffd166" : slot === this.me ? "#00d4ff" : COLORS[this.colors[slot]],
      20, player.cueAlpha,
    );
  }

  render() {
    const balls = this.match.players.map((_, slot) => this.physics.getBallState(slot));
    this.effects.update(this.match, balls, this.frameMs);
    this.renderer.clear();
    this.renderer.drawArena(this.physics.getArenaRadius());
    this.effects.draw(this.renderer.ctx, this.renderer.centerX, this.renderer.centerY);
    balls.forEach((ball, slot) => {
      const { out, away } = this.match.players[slot];
      if (!out) this.renderer.drawBall(ball.x, ball.y, ball.radius, away ? AWAY : COLORS[this.colors[slot]], slot === this.me);
    });
    const player = this.match.players[this.me];
    if (this.gameState === "playing") {
      if (player) {
        const mouse = this.input.getMousePos();
        this.renderer.drawReticle(mouse.x, mouse.y);
      }
      balls.forEach((ball, slot) => {
        const { out, away } = this.match.players[slot];
        if ((this.net || slot === this.me) && !out && !away) this.drawCue(slot, ball);
      });
    }
    const you = !this.net ? "" : player ? `You: ${NAMES[this.colors[this.me]].toLowerCase()} | ` : "Watching | ";
    const stats = player ? ` | Cooldown: ${player.cooldown} | Charge: ${Math.round(player.charge / params.maxCharge * 100)}%` : "";
    this.renderer.drawHUD(`${you}FPS: ${this.renderer.frame()}${stats}`);
    if (this.perf) this.renderer.drawHUD(this.perf.text || "perf: measuring…", 50);
    const banner = this.bannerText();
    if (banner) this.renderer.drawStatus(banner);
  }

  disconnect() {
    this.active = false;
    this.events.abort();
    clearTimeout(this.copyTimer);
    cancelAnimationFrame(this.gameLoop);
    this.input.destroy();
    this.net?.destroy();
    this.physics.reset();
  }
}
