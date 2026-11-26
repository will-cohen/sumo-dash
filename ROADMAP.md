# Sumo Dash Roadmap

## Current State

🚀 **Starting from scratch.** The blog post is our north star—it describes the approach and principles we'll follow, but nothing is built yet.

**Prerequisites:**
- Planning Poker architecture (WebRTC + CRDT) exists and is proven. Sumo Dash reuses this for networking.
- Monorepo structure is in place (Docker-based toolchain, Makefile interface).
- Core decision: Physics-based competitive arena game, two players, mouse + keyboard input.

**What needs building:**
- Physics engine integration (Rapier 2D)
- Rendering pipeline (canvas or WebGL)
- Input handling (mouse aiming, dash mechanic)
- Network layer adapter (repurpose Planning Poker CRDT for game state)
- UI/UX (lobby, game over, in-game HUD)

---

## Phase 1: Core Physics & Solo Gameplay (Day 1)

**Goal**: Get a single-player physics simulation working. Prove the core loop is fun before adding complexity.

### 1.1 Physics Engine
- **Integrate Rapier 2D**: Ball dynamics, friction, restitution, mass.
- **Arena**: Circular boundary, walls that stop the ball.
- **Initial tuning**: Set baseline friction and restitution. These will be tweaked in Phase 2.

**Acceptance criteria:**
- Two balls roll, collide, and bounce realistically.
- Balls don't escape the arena.
- Smooth 60 FPS on target hardware.

### 1.2 Rendering
- **Canvas setup**: Render loop, ball positions, arena boundary.
- **Camera**: Centered on arena, viewport sized for two-player visibility.

**Acceptance criteria:**
- Balls render and move smoothly.
- No visual jitter or dropped frames.

### 1.3 Input Handling (Basic)
- **Mouse tracking**: Position updates drive an aiming reticle.
- **Space bar trigger**: Register dash input (don't apply force yet).
- **Keyboard listener**: Basic event handling.

**Acceptance criteria:**
- Aiming reticle follows mouse.
- Space bar registers without lag.

### 1.4 Solo Play Loop
- **One ball controlled by player**: Mouse for aim, space for dash.
- **Other ball stationary or AI-driven**: Minimal behavior (can be just physics-driven).
- **Game state**: Track if a ball left the arena, declare winner.

**Acceptance criteria:**
- Player can aim and dash. Physics responds.
- Clear win condition (opponent ball exits arena).
- Playable for 2–3 minutes without crashing.

---

## Phase 2: Input Refinement & Feel Tuning (Days 2–3)

**Goal**: Make the game *feel* right. Physics is deterministic, but feel is subjective—this phase is validation through play.

### 2.1 Dash Mechanics
- **Dash force**: Experiment with acceleration, duration, cooldown.
- **Reticle feedback**: Visual indication of dash power or direction.
- **Input responsiveness**: Ensure sub-50ms latency from click to visual feedback.

**Acceptance criteria:**
- Dash force is predictable and controllable.
- Input lag is imperceptible.
- Aiming feels intuitive (no need to overthink).

### 2.2 Physics Tuning
- **Friction coefficients**: Different for ball-to-arena vs ball-to-ball.
- **Restitution**: Bounciness of collisions.
- **Ball mass/momentum**: How much one ball can push another.
- **Dash force calibration**: Enough to push opponent meaningfully, not too OP.

**Acceptance criteria:**
- Each dash attempt feels intentional (not random).
- Collisions feel like weight meeting weight (not ghosting through).
- Matches 60 FPS on target hardware.

### 2.3 UI/UX Basics
- **On-screen instructions**: "Mouse to aim. Space to dash. Push opponent out."
- **Game state labels**: "Playing" / "Winner: Player 1" (simple text).
- **Reset button**: Restart game.

**Acceptance criteria:**
- A new player understands the goal in <30 seconds.
- Game is restartable.

---

## Phase 3: Network Sync & Two-Player (Days 4–5)

**Goal**: Adapt Planning Poker's CRDT sync layer for game state. Two players should see the same physics and control their own balls.

### 3.1 Network Layer
- **Adapt Planning Poker's CRDT**: Use for authoritative game state.
- **Sync interval**: Send state every 100ms (from blog post tuning).
- **State payload**: Ball positions, velocities, aiming state, dash cooldown, game phase.
- **Peer discovery**: Copy Planning Poker's invite-link mechanism.

**Acceptance criteria:**
- Two clients can connect via shared link.
- State syncs deterministically (same input → same output on both clients).
- Works with intentional network lag (simulate 50–200ms latency).

### 3.2 Input Handling (Networked)
- **Local input**: Player's mouse/keyboard applies local physics immediately (optimistic update).
- **Remote input**: Opponent's ball position corrects via CRDT sync.
- **Collision handling**: Physics runs deterministically on both sides (same seed/frame counter).

**Acceptance criteria:**
- Each player controls their own ball.
- Collisions resolve the same way on both clients.
- No divergence after 5+ minutes of play.

### 3.3 Connection Handling
- **Fallback message**: "Connection lost" if peer drops.
- **Reconnect**: Optional for now (can skip for MVP).

**Acceptance criteria:**
- Clear indication if connection fails.
- Game doesn't crash or hang.

---

## Phase 4: Performance Audit & Polish (Days 6+)

**Goal**: Validate performance targets. Add visual/audio feedback. Ship something.

### 4.1 Performance Validation
- **Profiling**: CPU time per frame (physics, rendering, networking).
- **Low-end hardware test**: Run on a 2-year-old device. Measure FPS, frame variance.
- **Memory**: Profile for leaks over 1+ hour of play.
- **Latency**: Measure input-to-visual feedback. Measure network sync interval.

**Acceptance criteria:**
- 60 FPS sustained on target hardware.
- Input lag < 50ms (perceived + actual).
- No memory creep.

### 4.2 Visual & Audio Polish
- **Particle effects**: Dash trails, collision spark, win explosion (simple, performant).
- **Sound design**: Dash sound (short beep), collision thud, win fanfare. All optional/toggleable.
- **Visual feedback**: Aiming reticle glow, ball outline on selection, smooth animations.

**Acceptance criteria:**
- Feels responsive and satisfying to play.
- No performance hit from effects.
- Sounds can be toggled off.

### 4.3 Hosting & Launch
- **Static hosting**: Deploy to Vercel or Netlify.
- **Landing page**: Explainer, how to play, link to game.
- **Invite link**: Copy-paste to share with opponent.

**Acceptance criteria:**
- Game is live at a public URL.
- Sharable link works for strangers.
- No console errors on happy path.

---

## Deferred (Out of Scope for MVP)

- ❌ Leaderboards / stats tracking
- ❌ Accounts & authentication (peer-to-peer doesn't require it)
- ❌ AI opponent (fun to have, expensive to implement well)
- ❌ 3+ player modes (adds sync complexity; validate 2-player first)
- ❌ Mobile app (web is sufficient)
- ❌ Skill-based matchmaking (requires player pool; reevaluate at scale)
- ❌ Replays & spectate (nice-to-have for Phase 5)

---

## Principles (Tie to ADR 000)

**Roadmaps guide priority:** Phases are ordered by dependency and value. UI/UX comes before cosmetics. Network resilience before leaderboards.

**Performance constraints are features:** 60 FPS and sub-50ms input lag aren't aspirational. They're the gates that determine what ships each phase.

**Incremental delivery:** End of Phase 1 is a playable, shareable game. Phase 2 makes it feel polished. Phase 3 gives it depth. Each is releasable independently.

**Human-AI collaboration:** Humans decide phase priorities and what "feels right." AI handles the scaffolding, parameter tuning, and "did you try this?" for physics/network constants.

---

## Success Metrics

- **Phase 1 (Solo)**: Core physics work. Physics-driven gameplay is fun. 60 FPS target met.
- **Phase 2 (Feel)**: Input tuning complete. Dash feels intentional and predictable. Sub-50ms input lag achieved.
- **Phase 3 (Networked)**: Two players can connect and play deterministically. No divergence, clean synchronization.
- **Phase 4 (Launch)**: Game is live and playable by a stranger with no explanation. Zero blocking bugs. Performance targets sustained.
