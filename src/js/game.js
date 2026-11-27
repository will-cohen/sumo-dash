import { Controller } from "stimulus";
import { PhysicsEngine } from "./physics.js";
import { CanvasRenderer } from "./renderer.js";
import { InputHandler } from "./input.js";
import { params, mountTuningPanel } from "./tuning.js";

export default class GameController extends Controller {
  async connect() {
    this.canvas = this.element.querySelector("#gameCanvas");
    this.statusEl = this.element.querySelector(".status");

    // Initialize systems
    this.physics = new PhysicsEngine();
    this.renderer = new CanvasRenderer("gameCanvas");
    this.input = new InputHandler(this.canvas);
    mountTuningPanel(this.element.querySelector("#tuning"), () => this.applyPhysicsParams());

    await this.physics.init();
    this.updateStatus("Initializing game...");

    this.setupGame();
    this.updateStatus("Ready! Move mouse to aim, hold left click to charge, release to dash");
    this.start();
  }

  restart() {
    this.physics.clearBalls();
    this.setupGame();
    this.updateStatus("Ready! Move mouse to aim, hold left click to charge, release to dash");
  }

  setupGame() {
    this.physics.createBall(-80, 0, 15); // player (ball 0)
    this.physics.createBall(80, 0, 15); // opponent (ball 1)
    this.applyPhysicsParams();

    this.gameState = "playing"; // playing, gameOver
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
    const now = performance.now();
    const deltaTime = (now - this.lastTime) / 1000;
    this.lastTime = now;

    // Check game state
    if (this.input.consumeReset()) this.restart();

    if (this.gameState === "playing") {
      this.updatePhysics();
      this.handleInput();
      this.checkWinCondition();
    }

    this.render();

    this.gameLoop = requestAnimationFrame(() => this.update());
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
      const { x, y } = this.physics.getBallState(0);
      this.hit = { x, y, dir }; // cue stays here while fading out
      this.physics.applyVelocity(0, dir.x * speed, dir.y * speed);
      this.strike = null;
      this.charge = 0;
      this.dashCooldown = params.cooldown;
    } else if (this.input.isDashPressed()) {
      this.charge = Math.min(this.charge + 1, params.maxCharge);
    } else if (this.charge > 0) {
      // Release: lock aim and start the forward stroke
      const { x, y } = this.physics.getBallState(0);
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
    // Check if either ball left arena
    if (this.physics.checkBallOutOfBounds(0)) {
      this.gameState = "gameOver";
      this.winner = "opponent";
      this.updateStatus("Opponent wins! You were pushed out! (R to restart)");
      return;
    }

    if (this.physics.checkBallOutOfBounds(1)) {
      this.gameState = "gameOver";
      this.winner = "player";
      this.updateStatus("You win! Opponent was pushed out! (R to restart)");
      return;
    }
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

    this.renderer.drawBall(p1State.x, p1State.y, p1State.radius, "#e94560");
    this.renderer.drawBall(p2State.x, p2State.y, p2State.radius, "#16c784");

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
      const { x, y } = hit || p1State;
      const dir = hit?.dir ?? this.strike?.dir ?? this.input.getAimDirection(x, y);
      const tip = p1State.radius + (hit ? 0 : this.cueOffset());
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
    const hud = `FPS: ${fps} | Cooldown: ${Math.max(0, this.dashCooldown)} | Charge: ${Math.round(this.chargeRatio() * 100)}%`;
    this.renderer.drawHUD(hud);
  }

  updateStatus(message) {
    if (this.statusEl) {
      this.statusEl.textContent = message;
    }
  }

  disconnect() {
    if (this.gameLoop) {
      cancelAnimationFrame(this.gameLoop);
    }
    this.physics.reset();
  }
}
