# Phase 4: Performance Audit & Polish

## Status

Complete. Automated budgets verified in headless Chromium; live at https://sumo-dash.netlify.app/ and signed off after a playtest on 2026-12-08. Measured numbers from target hardware and an hour-long session were not recorded here.

## Already done

- Landing page (`src/index.html`) with explainer, how to play, and links to the game.
- Invite link with copy button.
- Netlify hosting and the signaling service.

## Steps (one atomic commit each, in order)

### 4.1 Performance validation

1. **Perf probe** — `src/js/perf.js`, enabled by `?perf`. Measures per-frame CPU time for physics, render and network publish, frame-time p95/max, JS heap where the browser exposes it, and input-to-visual latency (pointer release → next painted frame). Shows it in the HUD, logs a summary every 10s, and exposes `window.__perf` for tests. Costs nothing when disabled.
2. **Automated perf check** — Playwright case: `?local&perf`, scripted dashes for 60s. Assert frame-time p95 < 16.7ms, input-to-visual < 50ms, heap growth under a fixed bound. Same harness for a 2-player WebRTC session.
3. **Fix findings** — only if the probe shows a problem (known candidate: `getBallState` allocates per call each frame).

**Results (headless Chromium in Docker, 60s per case, steady state):**

| Case | FPS | CPU/frame (phys + draw + net) | Input→render | Heap growth after GC |
|---|---|---|---|---|
| Solo | 60 | 0.07 + 0.16 + 0 ms | 10–11 ms | 1.3 MB |
| WebRTC host | 60 | 0.03 + 0.05 + 0.06 ms | 4–20 ms | 1.2 MB |
| WebRTC guest | 60 | 0.03 + 0.04 + 0.04 ms | 14–19 ms | 0.8 MB |

A 4-minute solo heap trace (GC'd every 30s, KB): 4457, 4603, 4654, 4656, 4664, 4666, 4668, 4665, 4668. Growth is warm-up that plateaus after ~1 minute; no leak. Step 3 needed no fixes. Input→render is measured to the end of the drawing frame; display scan-out adds up to one more frame (~17ms), still under 50ms.

Manual (you): run `?perf` on the 2-year-old target laptop and leave a match open 1+ hour; record the numbers here.

### 4.2 Visual & audio polish

4. **Renderer fixes** — ball outline uses the ball's own color (currently hard-coded red); the player's own ball gets a highlight ring; the reticle gets a cheap glow (layered alpha strokes, no `shadowBlur`).
5. **Particles** — `src/js/effects.js`: a fixed-size preallocated pool (no per-frame allocation). Dash trail, collision spark, win burst. Driven from render-side state changes (dash start, ball contact, phase → gameOver), so it never touches physics or the network protocol and works the same on both peers.
6. **Audio** — `src/js/audio.js`: Web Audio oscillators, no asset files. Dash beep (pitch rises with charge), collision thud (volume scales with impact speed), win fanfare. Same triggers as particles. Created on first click to satisfy autoplay rules.
7. **Sound toggle** — a mute button by Restart, plus `M`, persisted in `localStorage`.
8. **Effects cost check** — rerun step 2 with effects on; must stay within budget. Result: render cost rose ~0.02 ms/frame (0.16 → 0.18 solo); all budgets held.

`tests/browser/polish.spec.js` checks that dash/hit sounds fire, audio unlocks, and the toggle works by button and `M` and persists across reloads.

### 4.3 Hosting & launch

Netlify and the `wss://` signaling endpoint are already configured; pushing `main` deploys to https://sumo-dash.netlify.app/.

9. **Launch check** — two strangers on separate networks play using the public link, with no console errors on the happy path. Update the roadmap.

## Out of scope

TURN relays, reconnect, analytics, more than two players (Phase 5).
