import { Controller } from "stimulus";
import { PhysicsEngine } from "./physics.js";
import { CanvasRenderer } from "./renderer.js";
import { InputHandler } from "./input.js";
import { params, mountTuningPanel } from "./tuning.js";
import { NetworkSync, ensureRoom } from "./network.js";

const STEP_MS = 1000 / 60;
const query = new URLSearchParams(location.search);
const PUBLISH_TICKS = 6; // 100 ms sync interval
const TIMEOUT_MS = 2000; // opponent silent this long = connection lost
const COLORS = ["#e94560", "#16c784"]; // by slot
const STATUS = { waiting: "Waiting for opponent…", disconnected: "Connection lost", full: "Room full" };

export default class GameController extends Controller {
  async connect() {
    this.canvas = this.element.querySelector("#gameCanvas");

    // Initialize systems
    this.physics = new PhysicsEngine();
    this.renderer = new CanvasRenderer("gameCanvas");
    this.input = new InputHandler(this.canvas);
    this.me = 0; // local player's ball index
    this.ticks = 0;

    await this.physics.init();
    this.setupGame();
    // Online by default; ?local is the hidden solo mode with the tuning panel
    if (query.has("local")) this.showTuning();
    else this.goOnline(ensureRoom(), await this.askName());
    this.start();
  }

  // Local only: params tuned on one peer would desync the other
  showTuning() {
    const el = this.element.querySelector("#tuning");
    el.classList.remove("hidden");
    mountTuningPanel(el, () => this.applyPhysicsParams());
  }

  // Modal name prompt; remembered for next visit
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
      }, { once: true }),
    );
  }

  goOnline(room, name) {
    this.net = new NetworkSync(room, name);
    this.net.onChange(() => this.onNetChange());
    const invite = this.element.querySelector("#invite");
    invite.querySelector("input").value = location.href;
    invite.classList.remove("hidden");
    this.element.querySelector("#roster").classList.remove("hidden");
    this.reset(); // waiting for opponent
  }

  async copyInvite() {
    const input = this.element.querySelector("#invite input");
    const button = this.element.querySelector("#invite button");
    input.select();
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      document.execCommand("copy"); // Clipboard API needs a secure context (fails on http LAN IPs)
    }
    button.textContent = "Copied!";
    setTimeout(() => (button.textContent = "Copy link"), 1500);
  }

  // Any presence, ball or round change from the shared doc
  onNetChange() {
    this.renderRoster();
    const slot = this.net.slot();
    if (slot < 0) return void (this.gameState = "full");
    const opp = this.net.opponent();
    if (!opp) {
      if (STATUS[this.gameState]) return;
      console.log("[net] opponent left");
      return void (this.gameState = "disconnected");
    }
    if (opp === this.lastRemote && this.round === this.net.round()) return; // nothing new from the opponent
    if (this.gameState === "disconnected") {
      this.gameState = "waiting";
      return this.net.restart(); // resync both peers; the round change lands back here
    }
    if (slot !== this.me || this.round !== this.net.round() || STATUS[this.gameState]) {
      console.log("[net] new round", JSON.stringify({ slot, round: this.net.round() }));
      this.me = slot;
      this.reset();
    }
    // Opponent owns its ball: take its state as authoritative
    if (opp.round === this.round && "x" in opp) {
      this.physics.setBallState(this.them, opp);
      this.remoteLost = opp.lost;
      this.lastRemoteAt = performance.now();
    }
    this.lastRemote = opp;
  }

  renderRoster() {
    const roster = this.net.roster();
    const key = JSON.stringify(roster);
    if (key === this.rosterKey) return; // ball updates fire this 10x/s
    this.rosterKey = key;
    // textContent only: names come from peers
    this.element.querySelector("#roster ul").replaceChildren(
      ...roster.map(({ name, slot, me }) => {
        const li = document.createElement("li");
        li.className = "flex items-center gap-2";
        const dot = document.createElement("span");
        dot.className = "w-3 h-3 rounded-full shrink-0";
        dot.style.background = COLORS[slot] ?? "#64748b";
        const label = document.createElement("span");
        label.className = "truncate";
        label.textContent = name;
        const tag = document.createElement("span");
        tag.className = "ml-auto text-xs text-slate-400 shrink-0";
        tag.textContent = [me && "you", slot < 0 && "watching"].filter(Boolean).join(", ");
        li.append(dot, label, tag);
        return li;
      }),
    );
  }

  publish() {
    const { x, y, vx, vy } = this.physics.getBallState(this.me);
    this.net?.publish({ t: this.ticks, round: this.round, x, y, vx, vy, lost: this.physics.checkBallOutOfBounds(this.me) });
  }

  restart() {
    if (this.net) this.net.restart();
    else this.reset();
  }

  reset() {
    this.physics.clearBalls();
    this.setupGame();
  }

  setupGame() {
    this.physics.createBall(-80, 0, 15); // slot 0
    this.physics.createBall(80, 0, 15); // slot 1
    this.them = 1 - this.me;
    this.applyPhysicsParams();

    // countdown, playing, gameOver; online also waiting, disconnected, full
    this.gameState = this.net && !this.net.opponent() ? "waiting" : "countdown";
    this.round = this.net?.round();
    this.remoteLost = false;
    this.lastRemoteAt = performance.now();
    this.countdown = 180; // frames: 3, 2, 1, then "Play" while it runs negative
    this.winner = null;
    this.dashCooldown = 0;
    this.charge = 0; // frames the dash button has been held
    this.strike = null; // active forward stroke after release
    this.cueAlpha = 1;
  }

  applyPhysicsParams() {
    const { friction, restitution, damping, playerMass, opponentMass, arenaRadius } = params;
    [playerMass, opponentMass].forEach((mass, i) =>
      this.physics.setBallProps(i, { mass, friction, restitution, damping }),
    );
    this.physics.arenaRadius = arenaRadius;
  }

  chargeRatio() {
    return Math.min(this.charge / params.maxCharge, 1);
  }

  start() {
    this.lastTime = performance.now();
    this.gameLoop = requestAnimationFrame(() => this.update());
  }

  update() {
    // Fixed 60 Hz simulation (matches Rapier's dt) regardless of display refresh rate
    const now = performance.now();
    this.acc = Math.min((this.acc ?? 0) + now - this.lastTime, 250);
    this.lastTime = now;

    if (this.input.consumeReset()) this.restart();
    for (; this.acc >= STEP_MS; this.acc -= STEP_MS) this.tick();

    this.render();

    this.gameLoop = requestAnimationFrame(() => this.update());
  }

  tick() {
    this.countdown--;
    if (this.gameState === "countdown" && this.countdown <= 0) this.gameState = "playing";

    if (this.gameState === "playing") {
      this.updatePhysics();
      this.handleInput();
      this.checkWinCondition();
    }
    if (!this.net) return;
    if (++this.ticks % PUBLISH_TICKS === 0) this.publish();
    // A crashed peer never says goodbye; awareness would take 30s to notice
    if (!STATUS[this.gameState] && performance.now() - this.lastRemoteAt > TIMEOUT_MS) {
      console.log("[net] opponent silent, connection lost");
      this.gameState = "disconnected";
    }
  }

  updatePhysics() {
    this.physics.step();

    // Dash cooldown
    if (this.dashCooldown > 0) {
      this.dashCooldown--;
    }
  }

  handleInput() {
    if (this.dashCooldown > 0) return;

    if (this.strike) {
      // Cue accelerates from rest; impart its final speed on contact
      if (++this.strike.t < this.strike.total) return;
      const { dir, speed } = this.strike;
      const { x, y } = this.physics.getBallState(this.me);
      this.hit = { x, y, dir }; // cue stays here while fading out
      this.physics.applyVelocity(this.me, dir.x * speed, dir.y * speed);
      this.strike = null;
      this.charge = 0;
      this.dashCooldown = params.cooldown;
      this.publish(); // don't wait for the next sync tick
    } else if (this.input.isDashPressed()) {
      this.charge = Math.min(this.charge + 1, params.maxCharge);
    } else if (this.charge > 0) {
      // Release: lock aim and start the forward stroke
      const { x, y } = this.physics.getBallState(this.me);
      const { minDashSpeed: lo, maxDashSpeed: hi } = params;
      const speed = lo + (hi - lo) * this.chargeRatio();
      // Constant acceleration over the pull distance ends at `speed`: t = 2d/v (in 60 Hz frames)
      const total = speed && (120 * this.pull()) / speed;
      this.strike = { dir: this.input.getAimDirection(x, y), speed, t: 0, total };
    }
  }

  // Gap between cue tip and ball: grows with charge
  pull() {
    return 4 + params.maxPull * this.chargeRatio();
  }

  // Closes quadratically during the strike (constant acceleration)
  cueOffset() {
    const s = this.strike;
    return s ? this.pull() * (1 - (s.t / s.total) ** 2) : this.pull();
  }

  checkWinCondition() {
    // Online, only the owner decides whether its ball is out
    const out = (i) => (this.net && i === this.them ? this.remoteLost : this.physics.checkBallOutOfBounds(i));
    const loser = [0, 1].find(out);
    if (loser === undefined) return;
    this.gameState = "gameOver";
    this.winner = loser === this.me ? "opponent" : "player";
    this.publish();
  }

  // Large centered message, if any
  bannerText() {
    if (STATUS[this.gameState]) return STATUS[this.gameState];
    if (this.gameState === "gameOver") return this.winner === "player" ? "You win!" : "Opponent wins!";
    if (this.countdown > 0) return String(Math.ceil(this.countdown / 60));
    if (this.countdown > -40) return "Play";
  }

  render() {
    // Clear canvas
    this.renderer.clear();

    // Draw game elements
    const arenaRadius = this.physics.getArenaRadius();
    this.renderer.drawArena(arenaRadius);

    // Draw balls
    const p1State = this.physics.getBallState(0);
    const p2State = this.physics.getBallState(1);

    this.renderer.drawBall(p1State.x, p1State.y, p1State.radius, COLORS[0]);
    this.renderer.drawBall(p2State.x, p2State.y, p2State.radius, COLORS[1]);

    // Draw aiming reticle (from player ball toward mouse)
    const mousePos = this.input.getMousePos();
    if (this.gameState === "playing") {
      this.renderer.drawReticle(mousePos.x, mousePos.y);
    }

    // Pool cue behind the player, opposite the aim; fades out during cooldown
    const step = 1 / params.cueFade;
    this.cueAlpha += this.dashCooldown === 0 ? step : -step;
    this.cueAlpha = Math.min(Math.max(this.cueAlpha, 0), 1);
    if (this.gameState === "playing" && this.cueAlpha > 0) {
      const hit = this.dashCooldown > 0 && this.hit;
      const myState = this.me ? p2State : p1State;
      const { x, y } = hit || myState;
      const dir = hit?.dir ?? this.strike?.dir ?? this.input.getAimDirection(x, y);
      const tip = myState.radius + (hit ? 0 : this.cueOffset());
      const len = 20;
      this.renderer.drawLine(
        x - dir.x * tip,
        y - dir.y * tip,
        x - dir.x * (tip + len),
        y - dir.y * (tip + len),
        this.chargeRatio() >= 1 ? "#ffd166" : "#00d4ff",
        20,
        this.cueAlpha,
      );
    }

    // Draw HUD
    const fps = this.renderer.frame();
    const you = this.net && this.gameState !== "full" ? `You: ${this.me ? "green" : "red"} | ` : "";
    const hud = `${you}FPS: ${fps} | Cooldown: ${Math.max(0, this.dashCooldown)} | Charge: ${Math.round(this.chargeRatio() * 100)}%`;
    this.renderer.drawHUD(hud);

    const banner = this.bannerText();
    if (banner) this.renderer.drawStatus(banner);
  }

  disconnect() {
    if (this.gameLoop) {
      cancelAnimationFrame(this.gameLoop);
    }
    this.physics.reset();
    this.net?.destroy();
  }
}
