# Phase 5: More Players, Observers & Winner-Stays Rotation

## Status

In progress. Decisions recorded 2026-12-08. Steps 1–11 done (step 5 render landed early with step 4). Playtest and roadmap update pending.

## Model

- **Seats** (`session.players`, ≤5 client IDs) are separate from **authority** (`session.host`, the client running the canonical world). Today slot 0 is both; Phase 5 splits them so the host can be eliminated, lose a seat, or watch.
- Everyone in the room who isn't seated is an **observer**: renders host snapshots, sends no input, cannot restart.
- Lineup changes only happen when the host starts a new round; `session` and `round` change in one Yjs transaction, so all peers see the same lineup for a round.
- `PROTOCOL` bumps to 3.

## Steps (one atomic commit each, in order)

### 5.1 Two-to-five players

1. **N-ball match** — `Match` takes a player count: spawns evenly on a circle (2 players = today's ±80 layout), per-ball `out` flag, arrays sized N. Eliminated balls are removed from the world (no collisions) and skipped in input/render. Winner = last ball in; simultaneous last ring-outs → draw (`winner: null`). Unit tests for 3–5 balls, elimination order, snapshot/restore.
2. **Validation for N** — `validSnapshot`/`validSession` accept 2–5 balls/players and `out`/winner by index. Unit tests.
3. **Split host from seat** — `session = { id, host, players }`; host forwards all seated guests' input and publishes snapshots; every guest predicts its own slot. Non-host departures eliminate that ball instead of failing the room. Host departure ends the room (D2).
4. **Open-seat filling** — at each new round the host seats waiting peers in join order up to 5; until then they are observers ("Next round"). Initial session starts at 2 players as today.
5. **Render & roster for N** — 5 colors, labels, "You: <color>", banners ("Blue wins!", "Eliminated"). HUD unchanged.
6. **Tests** — browser cases for 3 and 5 players at 0/200ms lag: independent controls, agreed eliminations and winner. Rerun perf spec with 5 players (60 FPS, <50ms input).

**5.1 results (headless Chromium in Docker, all peers on one machine):** 3- and 5-player matches at 0 and 200ms lag pass: each player's dash is acknowledged only for their own slot, and every peer agrees on each elimination and the winner. Five-player 60s session: 60 FPS on all five peers, CPU 0.03 + 0.06 + 0.05 ms/frame (physics + render + network), input→render 3–17 ms, heap growth after GC 0.05–0.8 MB. The 5-minute two-player test still passes (27 rounds, 55 dashes, 200ms lag). Target-hardware numbers are still a manual check.

### 5.2 Live observers

7. **Observer view** — a 6th+ peer (or waiting peer) renders host snapshots read-only; input, cue and Restart disabled; roster shows "watching". Mid-round join shows current lineup and eliminations.
8. **Tests** — observer joins mid-round with 5 seated; sees the same winner; its input and restart requests are ignored.

### 5.3 Winner-stays rotation

9. **Rotation rule** — pure function `nextLineup(players, winner, queue, colors)` per decisions D1/D3/D4/D5, unit-tested (ties, full table, no observers, winner gone, colour reuse).
10. **Apply at round start** — host computes the lineup when starting the next round; replaced players become observers. `session` stores the queue and per-seat colours; rendering, roster and banners use the seat's colour. Single writer (host) → no duplicate/overfilled seats.
11. **Tests** — consecutive rounds with observers waiting: winner keeps seat, observers rotate in, nobody rejoins the room.

## Decisions

- **D1 Rotation: automatic FIFO.** Observers queue in join order. The host fills open seats first, then swaps out the longest-seated losers, one per waiting observer. Replaced players join the back of the queue. No picker UI.
- **D2 Host leaves: room ends.** Everyone sees "Host left" and New Room. The host keeps authority while observing after rotation; no migration.
- **D3 Simultaneous final ring-out: draw, no rotation.** Lineup unchanged; only open seats fill.
- **D4 Winner gone before next round: no winner.** Their seat opens; otherwise as D3.
- **D5 Players keep their colour while seated.** Colour is stored per seat, not derived from seat order; a newcomer takes the lowest free colour.

## Out of scope

Reconnect, host recovery and contained bad input (Phase 6), TURN relays, choosing your own color, seats >5, local multi-ball solo mode.
