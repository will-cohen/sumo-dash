# ADR 002: Technology Choices

## Context

Sumo Dash is a real-time multiplayer physics game that must keep two peers consistent with low latency. Technology choices must balance shipping speed, performance, and simplicity. We reuse proven architecture from Planning Poker (WebRTC + CRDT) and add a physics-based game layer.

## Decision

### 1. Rapier 2D for Physics
- **Why Rapier**: Mature, well-tested, deterministic physics engine written in Rust (compiled to WASM).
- **Why not custom physics**: Custom simulation is error-prone and slow. Rapier is battle-tested and faster than hand-rolled code.
- **Trade-off**: WASM adds ~100KB to bundle. Worth it for correctness and speed.

**Configuration:**
- Rapier 2D (not 3D—simpler, faster, sufficient for a top-down arena game).
- Fixed timestep: Decouple the 60Hz simulation from render frame rate.
- Online consistency: One peer owns the complete physics world and round outcome. The guest predicts local input and reconciles from authoritative snapshots; cross-machine lockstep is not assumed.

### 2. Stimulus for Interactivity
- **Why Stimulus**: Minimal JavaScript framework. Lightweight (10KB). No build step, no vDOM overhead, no magic.
- **What Stimulus does**: Binds HTML to controllers. Mouse listeners, input state, event dispatch. Perfect for a client-side game.
- **Why not React/Vue**: Overkill for a single-page game. Adds complexity and bundle size without benefit.

**Usage:**
- Controllers for input handling (mouse tracking, keyboard listeners).
- Simple state management for game phase (lobby → playing → game over).
- Event dispatch to trigger physics updates.

### 3. 11ty (Eleventy) for Static Site Generation
- **Why 11ty**: Build landing page and game shell as static HTML/CSS. Fast, minimal overhead.
- **What 11ty does**: Template language (Nunjucks), layouts, asset pipeline. Generates index.html and other static assets.
- **Why not Next.js/full framework**: No server-side rendering needed. Pure static site with embedded client-side game.

**Usage:**
- Landing page: Explainer, how to play, link to game.
- Game shell: HTML container, CSS layout, Stimulus controllers mounted.
- Build output: Static assets ready to deploy to Vercel/Netlify.

### 4. WebRTC + CRDT (from Planning Poker)
- **Reuse**: Planning Poker already proved peer-to-peer networking with CRDTs.
- **Why**: No centralized game backend. A lightweight signaling server handles discovery; game state travels directly peer-to-peer.
- **Game state**: Complete authoritative snapshots and acknowledged input use ephemeral Yjs awareness every 100ms, plus immediate dash/phase updates. Stable player seats and the authoritative round use a shared Yjs map.
- **Authority**: Slot 0/red resolves both balls' collisions and winners. Slot 1/green predicts its own dash immediately, then accepts corrections. Per-ball authority was replaced because independent owners can disagree about a collision.

See [the phase 3 protocol](../plans/phase-3.md) for details.

### 5. Canvas for Rendering
- **Why Canvas**: Direct, low-level control. Fast. No DOM overhead (unlike DOM rendering).
- **Why not Three.js/Babylon**: Overkill for 2D top-down view. Canvas is simpler and faster.
- **Trade-off**: Manual animation loops and drawing. Offset by simplicity and performance.

### 6. Tailwind CSS + daisyUI for Styling
- **Why Tailwind**: Utility-first CSS. Keeps styles co-located with HTML. No CSS-in-JS overhead.
- **Why daisyUI**: Pre-built components (buttons, modals, cards) on top of Tailwind. Accelerates UI development.
- **Trade-off**: Tailwind build adds a processing step (JIT compilation to CSS). Offset by rapid component dev and no context-switching to separate CSS files.

**Usage:**
- Apply Tailwind classes to HTML elements (e.g., `class="flex items-center justify-center"`).
- Use daisyUI components for modals, buttons, inputs (e.g., `<button class="btn btn-primary">`).
- 11ty pipeline runs PostCSS with Tailwind, outputs optimized CSS to dist/.

### 7. No Build Step (Dev Workflow)
- **Goal**: Import modules from CDN or bundled WASM files. Avoid npm/webpack for fast iteration.
- **Reality**: Rapier WASM and Tailwind CSS need bundling. Use 11ty + PostCSS to handle build output.
- **Dev loop**: Edit HTML/JS in src/, 11ty rebuilds CSS and templates, outputs to dist/, browser hot-reloads.

## Consequences

**Positive:**
- **Fast shipping**: Minimal dependencies. Clear tech choices. Each tool does one thing well.
- **Performance**: Canvas + Rapier + Stimulus = fast rendering, deterministic physics, lightweight interactivity.
- **Maintainability**: No complex build tooling. 11ty config is readable. Stimulus controllers are testable.
- **Reusability**: Rapier physics config, CRDT sync layer, and input handlers are modular and reusable.

**Negative:**
- **Steep learning curve on Rapier**: WASM integration and physics tuning require familiarity with Rapier's API.
- **Canvas debugging**: Canvas rendering is harder to debug than DOM (no dev tools inspection).
- **Limited ecosystem**: Smaller communities than React/Vue. Fewer libraries and third-party integrations.

**Neutral:**
- **Bundle size**: WASM increases initial load, but deterministic benefits justify it.
- **Testing**: JavaScript can be tested; Canvas rendering is harder to test (requires snapshot/visual comparison).
