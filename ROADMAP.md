# Sumo Dash Roadmap

## Current State

🚀 **Phases 0–3 are complete.** The existing app is live at https://sumo-dash.netlify.app/. Next: performance validation and polish, followed by up to five players, live observers, and winner-stays round rotation.

**Prerequisites:**
- Planning Poker architecture (WebRTC + CRDT) exists and is proven. Sumo Dash reuses this for networking.
- Signaling is y-webrtc-compatible. For local hosting, clone the separate service into the gitignored `signaling-service/` directory and run `docker compose up signaling` on port 4444. Production uses a separately deployed secure WebSocket service.
- Monorepo structure is in place (Docker-based toolchain, Makefile interface).
- Core decision: Physics-based competitive arena game, initially two players, mouse + keyboard input. Phase 5 expands online matches to up to five active players.

**Remaining after Phase 3:**
- Target-hardware performance and input-latency profiling
- Long-running memory checks
- Optional visual/audio polish
- Two-to-five-player online matches
- Live observers who can join or replace players between rounds, with the winner staying

---

## Phase 0: Repository Setup ✅ COMPLETE (Hours 1–2)

**Goal**: Establish the monorepo structure, tooling, and documentation. Create the foundation for rapid development.

### 0.1 Directory Structure
```
sumo-dash/
├── src/
│   ├── index.html          # Game shell & landing page
│   ├── styles/
│   │   └── main.css        # Layout, arena, UI styles
│   ├── js/
│   │   ├── game.js         # Main game controller
│   │   ├── physics.js      # Rapier integration
│   │   ├── input.js        # Stimulus controllers for input
│   │   ├── network.js      # CRDT sync layer (from Planning Poker)
│   │   └── ui.js           # UI state management
│   └── assets/
│       └── (particle effects, sounds—added in Phase 4)
├── signaling-service/      # WebRTC signaling server (git submodule)
├── dist/                   # 11ty build output (generated)
├── Dockerfile              # Node.js + build tools
├── docker-compose.yml      # Services (signaling, dev, build)
├── Makefile                # Task interface (make dev, make build, etc.)
├── .eleventy.js            # 11ty config
├── package.json            # Dependencies (Rapier, 11ty, Stimulus)
├── README.md               # Explainer, setup, dev workflow
├── ROADMAP.md              # This file
├── CLAUDE.md               # Project instructions
└── adr/
    ├── 000-project-ethos.md
    ├── 001-developer-experience.md
    └── 002-technology-choices.md
```

**Acceptance criteria:**
- Directories exist and are properly named.
- No IDE/build artifacts in source control.

### 0.2 Docker & Makefile
- **Dockerfile**: Node.js image, pnpm for workspace management, build tools for 11ty and WASM bundling.
- **docker-compose.yml**: Two services:
  - `dev`: Mounts src/, runs 11ty in watch mode, serves dist/ on http://localhost:8080
  - `build`: One-off build for CI/deployment
- **Makefile**:
  - `make setup`: Build Docker image
  - `make dev`: Start dev server (hot-reload)
  - `make build`: Production build
  - `make test`: Run any tests (initially empty, placeholder)
  - `make clean`: Remove dist/ and build artifacts

**Acceptance criteria:**
- `make setup` succeeds without errors.
- `make dev` starts a server and serves content on localhost:8080.
- `make build` generates static output in dist/.

### 0.3 11ty Configuration
- **Input**: src/index.html, src/styles/, src/js/
- **Output**: dist/ with same structure
- **Passthrough copy**: JS files and assets copied as-is (no transformation).
- **CSS**: Minified in production build.
- **Dev server**: Hot-reload on file changes.

**Acceptance criteria:**
- 11ty builds without errors.
- Dist contains index.html and assets.
- Changes to src/ trigger rebuild within 2 seconds.

### 0.4 README
- **What is Sumo Dash**: One-paragraph explainer.
- **Quick start**: `make setup && make dev`
- **Project structure**: Brief overview of src/, dist/, Docker setup.
- **Development workflow**: Edit src/, 11ty rebuilds, browser reloads.
- **Deployment**: Steps to deploy dist/ to Vercel/Netlify.

**Acceptance criteria:**
- README is complete and accurate.
- A new developer can follow quick start and have a working dev server.

### 0.5 Stub Files
- **src/index.html**: Basic HTML structure, game canvas, Stimulus data attributes.
- **src/js/game.js**: Empty Game controller, placeholder methods.
- **src/js/physics.js**: Empty Rapier integration, placeholder.
- **src/js/input.js**: Empty Stimulus controllers, placeholders.
- **src/js/network.js**: Empty CRDT sync stub (reference Planning Poker layer).
- **src/styles/main.css**: Basic layout, canvas styling, placeholder for game UI.
- **package.json**: Dependencies (rapier, stimulus, 11ty).

**Acceptance criteria:**
- Stub files are in place and properly imported.
- No console errors when loading index.html in dev server.
- Game canvas is visible and renders a placeholder (e.g., "Game loading…").

---

## Phase 1: Core Physics & Solo Gameplay ✅ COMPLETE (Day 1)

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
- **Left-click trigger**: Register dash input (don't apply force yet).
- **Keyboard listener**: Basic event handling.

**Acceptance criteria:**
- Aiming reticle follows mouse.
- Left click registers without lag.

### 1.4 Solo Play Loop
- **One ball controlled by player**: Mouse for aim, left click to charge and dash.
- **Other ball stationary or AI-driven**: Minimal behavior (can be just physics-driven).
- **Game state**: Track if a ball left the arena, declare winner.

**Acceptance criteria:**
- Player can aim and dash. Physics responds.
- Clear win condition (opponent ball exits arena).
- Playable for 2–3 minutes without crashing.

---

## Phase 2: Input Refinement & Feel Tuning ✅ COMPLETE (Days 2–3)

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
- **On-screen instructions**: "Mouse to aim. Hold left click to charge, release to dash. Push opponent out."
- **Game state labels**: "Playing" / "Winner: Player 1" (simple text).
- **Reset button**: Restart game.

**Acceptance criteria:**
- A new player understands the goal in <30 seconds.
- Game is restartable.

---

## Phase 3: Network Sync & Two-Player ✅ COMPLETE (Days 4–5)

**Goal**: Adapt Planning Poker's CRDT sync layer for game state. Two players should see the same physics and control their own balls.

### 3.1 Network Layer
- **Adapt Planning Poker's CRDT**: Yjs + y-webrtc, with one authoritative physics peer. Shared seats/round use a Yjs map; high-frequency state uses ephemeral awareness.
- **Sync interval**: Send state every 100ms, plus immediate dash, acknowledgement, and phase updates.
- **State payload**: Both balls' positions, linear/angular velocities and rotations, aiming/charge state, dash cooldowns, countdown, game phase, winner, round/tick, and input acknowledgements.
- **Peer discovery**: Connect through `signaling-service` (`ws://localhost:4444` in dev). The invite link carries the room name; both peers join that room and negotiate a direct WebRTC connection. Game state flows peer-to-peer, not through the server.

**Acceptance criteria:**
- Two clients can connect via shared link.
- Both clients receive identical authoritative state for a given round/tick; fixed-step input replay is repeatable without assuming cross-machine lockstep.
- Works with intentional network lag (simulate 50–200ms latency).

### 3.2 Input Handling (Networked)
- **Local input**: Player's mouse/keyboard applies local physics immediately (optimistic update).
- **Remote input**: The authoritative peer processes sequenced dash requests. The guest reconciles both balls from complete snapshots, preserving local prediction until its input is acknowledged.
- **Collision handling**: The red peer runs the canonical 60Hz simulation and decides both balls' collisions and the winner. The guest never declares an independent outcome.

**Acceptance criteria:**
- Each player controls their own ball.
- Both clients converge to the same authoritative collision results and winner.
- No persistent divergence after 5+ minutes of play, including simulated 200ms outgoing state latency on both clients.

### 3.3 Connection Handling
- **Fallback message**: "Connection lost" if peer drops.
- **Room handling**: Seats are fixed after pairing. Additional peers cannot take a seat or restart the match.
- **Failure handling**: Explicit signaling/configuration/protocol errors, a two-second peer/stalled-loop timeout, paused physics after failure, and a **New room** action.
- **Reconnect**: Optional for now (can skip for MVP).

**Acceptance criteria:**
- Clear indication if connection fails.
- Game doesn't crash or hang.

**Verified:** 8 unit regressions and 14 browser cases, including real WebRTC in separate contexts at 0/50/100/200ms outgoing state latency. The timed session lasted 310 seconds with 55 dashes and 27 rounds: authoritative packets matched exactly, round outcomes agreed, restored worlds agreed within float32 precision, and final positional error was below one canvas unit. Solo controls, natural wins, shared restarts, room-full behavior, disconnects, stopped loops, malformed state, teardown, viewport-scaled aiming, and the production build were also checked.

See [the phase 3 protocol and validation](./plans/phase-3.md). Cross-device performance profiling and restrictive-network/TURN testing remain outside this phase.

---

## Phase 4: Performance Audit & Polish ✅ COMPLETE (Days 6+)

**Verified:** 60 FPS, under 0.3ms CPU per frame, 10–20ms release-to-render, and a flat heap over 4 minutes in automated headless runs (solo and two-player WebRTC), with effects on. Particles, synthesized sounds and a persisted mute toggle shipped. Live at https://sumo-dash.netlify.app/. See [the phase 4 plan and results](./plans/phase-4.md).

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
- **Signaling service**: Deploy `signaling-service` to a host that supports long-running WebSockets, with TLS at a reverse proxy (`wss://`). Point the game's signaling URL at it.
- **Landing page**: Explainer, how to play, link to game.
- **Invite link**: Copy-paste to share with opponent.

**Acceptance criteria:**
- Game is live at a public URL.
- Sharable link works for strangers.
- No console errors on happy path.

---

## Phase 5: More Players, Observers & Winner-Stays Rotation

**Goal**: Let groups play and watch in one room, with up to five active players and a changing lineup between rounds.

### 5.1 Two-to-Five-Player Matches
- **Player capacity**: Expand seats, input routing, physics, snapshots, rendering, and player labels from two to up to five active players.
- **Elimination**: Track ring-outs per player; the last remaining player wins.
- **Authority**: Preserve one authoritative physics world and round outcome for every participant.

**Acceptance criteria:**
- Rooms support two, three, four, and five active players, each controlling only their own ball.
- All clients agree on eliminations and the round winner, including under simulated 50–200ms network latency.
- Five-player matches sustain the 60 FPS and sub-50ms local input-feedback targets on target hardware.

### 5.2 Live Observers
- **Watch in progress**: Allow peers to join as observers, including when all five player seats are occupied.
- **Read-only participation**: Send observers the current authoritative state and subsequent updates without granting player controls or letting them restart the round.
- **Room UI**: Clearly distinguish active players from observers.

**Acceptance criteria:**
- An observer joining mid-round sees the current lineup, arena, eliminations, and eventual winner without interrupting play.
- Observer input cannot move balls, change the lineup, or restart the active round.
- Players and observers see the same authoritative round outcome.

### 5.3 Between-Round Lineup Changes
- **Join or replace**: Observers can take an open seat or replace a non-winning player after a round ends.
- **Winner stays**: Keep the round winner in the next lineup; replaced players remain in the room as observers.
- **Round boundary**: Apply lineup changes before the next countdown, never during an active round, with no more than five active players.
- **Authority continuity**: Keep simulation authority separate from who won or retained a seat; define safe authority handoff or explicit recovery when the authoritative peer leaves or becomes an observer.
- **Before implementation**: Decide how competing seat requests are ordered, who selects replacements, and how ties or winner disconnects affect retention.

**Acceptance criteria:**
- With observers waiting, a round ends and the winner keeps their seat while observers can fill vacancies or replace other players.
- All participants agree on the next lineup before play resumes; simultaneous requests cannot duplicate or overfill seats.
- Two-to-five-player matches, observing, and rotation work across consecutive rounds without rejoining the room.

---

## Phase 6: Connection Resilience

**Goal**: A brief network drop or a page reload should not cost a player their seat, or end the room when it happens to the host.

Today a seat belongs to the browser tab's network ID (Yjs client ID), which changes on every reload. Two seconds of silence counts as leaving: a guest forfeits, and losing the host ends the room.

### 6.1 Stable identity & away players
- **Stable player ID**: Each player gets an ID per room that survives a reload. Seats, queue and colours use it instead of the network ID.
- **Away, not gone**: A silent player is marked away. Their ball is greyed out, takes no input, and stays solid, so others can still push it out. They reclaim their seat if they return before the next round starts; otherwise they are dropped then.

### 6.2 Host recovery
- **Absorb blips**: When the host goes silent, play pauses for up to 5 seconds instead of the room ending.
- **Hand over authority**: If the host doesn't return, a successor that every peer computes the same way continues the round from its latest snapshot. An epoch number stops snapshots from a stale host from overriding the new one.

### 6.3 Containment
- **Bad input**: A malformed message from one peer removes that peer, not the whole room.

Decisions (2026-12-09): away balls stay solid; seats are held until the next round starts; host loss pauses 5s, then the successor continues the round. See [the phase 6 plan](./plans/phase-6.md).

**Acceptance criteria:**
- A seated player who reloads or drops and returns before the next round gets their seat and colour back, and others see their ball greyed while they are away.
- A host drop shorter than the pause resumes play; a longer one hands authority to a successor, and every peer agrees on the outcome.
- No single peer's disconnect or malformed message ends the room for everyone else.

---

## Phase 7: Mobile Support

**Goal**: Someone on a phone browser can join a room and play on equal terms with mouse players.

Today input is mouse and keyboard only, the canvas is a fixed 800×600, and restart and mute exist only as the R and M keys.

### 7.1 Touch input
- **One input path**: Pointer events replace mouse listeners, so touch, pen and mouse share one code path. The page must not scroll or zoom during play.
- **Touch aiming**: A finger hides what it points at, so touch needs its own way to aim and charge.

### 7.2 Responsive layout
- **Fit the screen**: The arena scales to fill the viewport; world coordinates and physics are unchanged.
- **On-screen controls**: Thumb-sized buttons for every keyboard action (restart, mute).
- **Instructions**: Touch devices show touch instructions.

### 7.3 Mobile performance
- **Targets**: 60 FPS and sub-50ms input feedback hold on a 2-year-old mid-range phone in a five-player match.
- **Backgrounding**: Switching apps or locking the screen marks the player away (Phase 6), not gone.

**Before implementation**: Decide the touch aiming scheme (drag back like a slingshot, or press anywhere and drag toward the target), whether portrait is supported or landscape is required, and which phone is the target.

**Acceptance criteria:**
- A first-time phone player understands the controls in under 30 seconds and can aim, charge and dash without the page scrolling or zooming.
- Phone and desktop players share a room and see the same outcomes.
- The whole arena is visible on a phone screen, and every keyboard action is reachable by touch.
- Performance targets are met on the target phone.

---

## Deferred (Beyond Planned Phases)

- ❌ Leaderboards / stats tracking
- ❌ Accounts & authentication (peer-to-peer doesn't require it)
- ❌ AI opponent (fun to have, expensive to implement well)
- ❌ More than five active players
- ❌ Native mobile app (mobile web is Phase 7)
- ❌ Skill-based matchmaking (requires player pool; reevaluate at scale)
- ❌ Replays (live observing is planned in Phase 5)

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
- **Phase 3 (Networked)**: Two players connect, control their own balls, and share authoritative collision/round outcomes. Prediction reconciles without persistent divergence.
- **Phase 4 (Launch)**: Game is live and playable by a stranger with no explanation. Zero blocking bugs. Performance targets sustained.
- **Phase 5 (Group Play)**: Two to five players share authoritative matches, observers can watch in progress, and between-round lineup changes preserve the winner's seat.
- **Phase 6 (Resilience)**: Reloads and short drops keep seats, and losing the host no longer ends the room.
- **Phase 7 (Mobile)**: A phone player can join, learn and play a match against desktop players with no loss of control or performance.
