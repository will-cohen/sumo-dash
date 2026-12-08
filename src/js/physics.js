// Rapier 2D physics engine integration
import RAPIER from "@dimforge/rapier2d-compat";

let initialization;

export class PhysicsEngine {
  constructor() {
    this.world = null;
    this.bodies = [];
    this.initialized = false;
  }

  async init() {
    await (initialization ??= RAPIER.init());

    // Initialize world (no gravity initially)
    this.world = new RAPIER.World(new RAPIER.Vector2(0, 0));
    this.world.timestep = 1 / 60;

    this.arenaRadius = 250;
    this.initialized = true;
  }

  createBall(x, y, radius = 15, mass = 1, options = {}) {
    if (!this.initialized) throw new Error("PhysicsEngine not initialized. Call init() first.");

    const { friction = 0.3, restitution = 0.6, damping = 1.5 } = options; // damping = floor friction

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y)
      .setLinearDamping(damping)
      .setAngularDamping(0.1);

    const rigidBody = this.world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.ball(radius)
      .setDensity(mass)
      .setFriction(friction)
      .setRestitution(restitution);

    const collider = this.world.createCollider(colliderDesc, rigidBody);

    const ball = { rigidBody, collider, radius, x, y };
    this.bodies.push(ball);
    return ball;
  }

  setBallProps(ballIndex, { mass, friction, restitution, damping }) {
    const { rigidBody, collider } = this.bodies[ballIndex];
    collider.setDensity(mass);
    collider.setFriction(friction);
    collider.setRestitution(restitution);
    rigidBody.setLinearDamping(damping);
  }

  // Adds velocity (px/s) regardless of mass
  applyVelocity(ballIndex, vx, vy) {
    if (ballIndex < 0 || ballIndex >= this.bodies.length) return;
    const body = this.bodies[ballIndex].rigidBody;
    const m = body.mass();
    body.applyImpulse(new RAPIER.Vector2(vx * m, vy * m), true);
  }

  // Overwrite a ball's motion with its owner's authoritative state
  setBallState(ballIndex, { x, y, vx, vy, angle = 0, av = 0 }) {
    const ball = this.bodies[ballIndex];
    ball.rigidBody.setTranslation({ x, y }, true);
    ball.rigidBody.setLinvel({ x: vx, y: vy }, true);
    ball.rigidBody.setRotation(angle, true);
    ball.rigidBody.setAngvel(av, true);
    Object.assign(ball, { x, y });
  }

  // A disabled ball is out of the simulation: no motion, no collisions.
  setEnabled(ballIndex, enabled) {
    this.bodies[ballIndex].rigidBody.setEnabled(enabled);
  }

  step() {
    if (!this.initialized) return;
    this.world.step();

    // Update ball positions from physics engine
    this.bodies.forEach((ball) => {
      const pos = ball.rigidBody.translation();
      ball.x = pos.x;
      ball.y = pos.y;
    });
  }

  getBallState(ballIndex) {
    if (ballIndex < 0 || ballIndex >= this.bodies.length) return null;
    const ball = this.bodies[ballIndex];
    const vel = ball.rigidBody.linvel();
    return {
      x: ball.x,
      y: ball.y,
      vx: vel.x,
      vy: vel.y,
      angle: ball.rigidBody.rotation(),
      av: ball.rigidBody.angvel(),
      radius: ball.radius,
    };
  }

  checkBallOutOfBounds(ballIndex) {
    if (ballIndex < 0 || ballIndex >= this.bodies.length) return false;
    const ball = this.bodies[ballIndex];
    const distance = Math.sqrt(ball.x * ball.x + ball.y * ball.y);
    return distance > this.arenaRadius + 20; // 20px buffer
  }

  getArenaRadius() {
    return this.arenaRadius;
  }

  clearBalls() {
    this.bodies.forEach((b) => this.world.removeRigidBody(b.rigidBody));
    this.bodies = [];
  }

  reset() {
    this.world?.free();
    this.bodies = [];
    this.world = null;
    this.initialized = false;
  }
}

