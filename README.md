# Sumo Dash

A real-time multiplayer physics-based competitive game. Two players battle in an arena, using mouse aiming and dash mechanics to push their opponent out of bounds.

**Status**: ✅ Phase 3 complete: authoritative two-player play with automated WebRTC regressions. Live site: https://sumo-dash.netlify.app/.

## Quick Start

```bash
git clone <repo-url>
cd sumo-dash
make setup SERVICES='dev build'
make dev
```

Then open http://localhost:8080 for the landing page, or http://localhost:8080/game/?local for solo play with the tuning panel.

For multiplayer, start the signaling server at `ws://localhost:4444` in another terminal. It lives in a separate private repo; clone it into `signaling-service/` (gitignored) first:

```bash
git clone git@github.com:will-cohen/signaling-service.git
docker compose up -d signaling
```

Alternatively, start development with `SIGNALING_URL=wss://your-signaling-host make dev` to use an existing compatible server.

Opening `/game/` asks for your name and creates a room. Click **Copy link** and send it to your opponent. Red and green control their own balls; a third player sees **Room full** and cannot restart the match. Seats remain fixed for that room.

Keep both game windows visible: suspended game loops are treated as dropped connections. After **Connection lost**, use **New room** and share the new invite; reconnect and host migration are not implemented.

Debug query params: `?lag=200` delays outgoing state by 200ms; `?signaling=ws://host:port` overrides the signaling server.

## Multiplayer Sync

The red peer runs the authoritative 60Hz physics world and decides collision results, winners, and round changes. Both players get immediate local input feedback; the green peer predicts its own dash and reconciles against complete snapshots every 100ms. Dash requests remain queued until acknowledged, so delayed snapshots do not undo an in-flight local dash.

Snapshots include both balls' positions, linear/angular velocities and rotations, both players' aim/charge/cooldown, countdown, game phase, winner, and input acknowledgements. High-frequency state uses ephemeral Yjs awareness; fixed seats and the round live in a shared Yjs map. No cross-machine lockstep determinism is assumed.

See [the phase 3 plan](./plans/phase-3.md) for protocol and failure handling.

## Project Structure

```
src/              # Source files (HTML, CSS, JS)
  index.html      # Marketing landing page
  game/index.html # Game shell
  styles/main.css # Layout and canvas styling
  js/
    main.js       # App bootstrap
    game.js       # Stimulus controller for game state
    match.js      # Shared fixed-step rules, snapshots and prediction
    physics.js    # Rapier 2D integration
    input.js      # Mouse/keyboard handlers
    network.js    # CRDT sync layer
    ui.js         # UI state management

signaling-service/ # WebRTC signaling server (separate repo, cloned locally; gitignored)
dist/             # Build output (11ty generated, not in git)
Dockerfile        # Node.js dev environment
docker-compose.yml # Services (signaling, dev, build)
Makefile          # Task interface
tests/            # Unit and real WebRTC browser regressions
.eleventy.js      # 11ty config
package.json      # Dependencies
```

## Development Workflow

1. **Edit source files** in `src/` (HTML, CSS, JS)
2. **Tailwind CLI watches** src/styles/main.css and generates dist/styles/main.css
3. **11ty watches** src/*.html and generates dist/*.html
4. **Browser reloads** automatically (port 8080)

No manual build step needed. Changes are live in <2 seconds.

## Testing

```bash
make setup SERVICES=test
make test
```

Tests run entirely in Docker, with their own local signaling server. The suite includes a five-minute real-time session, so allow several minutes. Independent browser contexts ensure the tests exercise WebRTC rather than same-origin BroadcastChannel shortcuts.

Validation covers 8 unit tests and 14 browser cases. The 200ms-latency session ran for over five minutes, completing 55 dashes and 27 rounds with matching authoritative snapshots and shared outcomes. Target-hardware performance profiling remains Phase 4 work.

For targeted checks:

```bash
make test TEST_ARGS='pnpm test:unit'
make test TEST_ARGS='pnpm test:browser --grep-invert "five minutes"'
```

## Deployment

Build production assets:

```bash
SIGNALING_URL=wss://your-signaling-host make build
```

Deploy `dist/` to Netlify or another static host. Keep the existing deployment's `SIGNALING_URL` environment variable; HTTPS pages require a secure `wss://` server. A query-string override must also use `wss://` on HTTPS. Missing or invalid configuration is shown explicitly instead of leaving a stalled lobby.

The signaling service is deployed separately and only handles peer discovery. Netlify can continue using the existing native `make build-prod` target; local development and tests use Docker.

## Architecture

- **Physics**: Rapier 2D (fixed-step, WASM-compiled, peer-authoritative online)
- **Framework**: Stimulus.js (lightweight interactivity)
- **Rendering**: Canvas 2D (direct, fast, no DOM overhead)
- **Networking**: WebRTC + CRDT (peer-to-peer, from Planning Poker). Peers find each other through [signaling-service](./signaling-service/), a y-webrtc-compatible WebSocket server; game state never passes through it.
- **Build**: 11ty (static site generation, no server required)

See [adr/002-technology-choices.md](./adr/002-technology-choices.md) for rationale.

## Philosophy

- **Roadmaps first**: Plan phases upfront. Avoid rework.
- **Performance constraints as features**: 60 FPS, sub-50ms input lag. These are design decisions, not polish passes.
- **Incremental delivery**: Each phase ends with a playable, shippable milestone.
- **Human-AI collaboration**: Humans decide what matters. AI handles scaffolding and mechanical tweaks.

See [adr/000-project-ethos.md](./adr/000-project-ethos.md) for details.

## Phases

1. **Phase 0** (Hours 1–2): Repo setup, tooling, stubs ✅
2. **Phase 1** (Day 1): Core physics & solo gameplay ✅
3. **Phase 2** (Days 2–3): Input tuning & feel calibration ✅
4. **Phase 3** (Days 4–5): Network sync & two-player ✅
5. **Phase 4** (Day 6+): Performance audit & polish ← Next

See [ROADMAP.md](./ROADMAP.md) for detailed milestones.

## Make Targets

| Command | Purpose |
| --- | --- |
| `make setup SERVICES='dev build'` | Build development and production images |
| `make dev` | Start dev server with hot-reload |
| `make build` | Production build |
| `make test` | Run unit and WebRTC browser tests |
| `make lock` | Update the npm lockfile inside Docker |
| `make clean` | Remove build artifacts |

## Questions?

- **How do I add a dependency?** Edit `package.json`, run `make lock`, then `make setup SERVICES='dev build test'`.
- **How do I debug?** Use Chrome DevTools (F12). Canvas inspector shows rendered frame; console shows logs.
- **How do I test?** Run `make test`; also play with another person to judge feel. Phase 4 covers hardware performance and long-running memory profiling.
- **Can I run without Docker?** Use Docker for development and tests (ADR 001). The native production target exists for static hosting providers.

---

Made with 🎮 and AI.
