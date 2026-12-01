# Sumo Dash

A real-time multiplayer physics-based competitive game. Two players battle in an arena, using mouse aiming and dash mechanics to push their opponent out of bounds.

**Status**: 🧪 Phase 3 implemented, pending playtest. Two players can play online via an invite link.

## Quick Start

```bash
git clone --recurse-submodules <repo-url>   # or, in an existing clone: git submodule update --init
make setup
make dev
```

Then open http://localhost:8080 for the landing page, or http://localhost:8080/game/ to play.

For multiplayer, also start the signaling server at `ws://localhost:4444`. It lives in a separate private repo; clone it into `signaling-service/` (gitignored) first:

```bash
git clone git@github.com:will-cohen/signaling-service.git
docker compose up -d signaling
```

Opening `/game/` creates a room; click **Copy link** below the field and send it to your opponent. Add `?local` (e.g. `/game/?local`) for solo mode with the tuning panel. Test in two separate windows (not tabs: a hidden tab pauses its game loop and reads as a dropped connection).

Debug query params: `?lag=200` delays outgoing state by 200ms; `?signaling=ws://host:port` overrides the signaling server.

## Project Structure

```
src/              # Source files (HTML, CSS, JS)
  index.html      # Marketing landing page
  game/index.html # Game shell
  styles/main.css # Layout and canvas styling
  js/
    main.js       # App bootstrap
    game.js       # Stimulus controller for game state
    physics.js    # Rapier 2D integration
    input.js      # Mouse/keyboard handlers
    network.js    # CRDT sync layer
    ui.js         # UI state management

signaling-service/ # WebRTC signaling server (separate repo, cloned locally; gitignored)
dist/             # Build output (11ty generated, not in git)
Dockerfile        # Node.js dev environment
docker-compose.yml # Services (signaling, dev, build)
Makefile          # Task interface
.eleventy.js      # 11ty config
package.json      # Dependencies
```

## Development Workflow

1. **Edit source files** in `src/` (HTML, CSS, JS)
2. **Tailwind CLI watches** src/styles/main.css and generates dist/styles/main.css
3. **11ty watches** src/*.html and generates dist/*.html
4. **Browser reloads** automatically (port 8080)

No manual build step needed. Changes are live in <2 seconds.

## Deployment

Build production assets:

```bash
make build
```

Deploy `dist/` to Vercel, Netlify, or any static host. The signaling service is a long-running WebSocket server and is deployed separately; set `SIGNALING_URL` at build time to point the bundle at it.

## Architecture

- **Physics**: Rapier 2D (deterministic, WASM-compiled)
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
4. **Phase 3** (Days 4–5): Network sync & two-player ← You are here
5. **Phase 4** (Day 6+): Performance audit & launch

See [ROADMAP.md](./ROADMAP.md) for detailed milestones.

## Make Targets

| Command | Purpose |
| --- | --- |
| `make setup` | Build Docker image (run once) |
| `make dev` | Start dev server with hot-reload |
| `make build` | Production build |
| `make test` | Run tests (placeholder) |
| `make clean` | Remove build artifacts |

## Questions?

- **How do I add a dependency?** Edit `package.json`, then `make setup`.
- **How do I debug?** Use Chrome DevTools (F12). Canvas inspector shows rendered frame; console shows logs.
- **How do I test?** Phase 4 adds testing infrastructure. For now, manual play-testing.
- **Can I run without Docker?** Not recommended (defeats the purpose of ADR 001). But you can try `npx eleventy --serve --input=src --output=dist` if you have Node.js 20+.

---

Made with 🎮 and AI.
