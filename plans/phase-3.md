# Phase 3: Network Sync & Two-Player

## Status

Complete. Production build and automated multiplayer acceptance checks pass.

## Authority decision

**One authoritative physics peer over Yjs + y-webrtc, with local prediction.**

This replaces independent per-ball authority: two independent owners can resolve a collision differently and disagree about the round outcome. Slot 0/red now runs the canonical Rapier world for both balls and decides the winner. Slot 1/green predicts its own input, then reconciles against that world. Both use a fixed 60Hz timestep.

This keeps local controls responsive without requiring cross-machine lockstep determinism or a centralized game server.

## Protocol

- The shared `match` map stores an immutable session ID and pair of player client IDs, plus the authoritative round number. Pairing waits for initial peer synchronization; latecomers cannot displace players.
- Full snapshots use ephemeral Yjs awareness every 100ms, not accumulating document history. Dashes, input acknowledgements, and phase changes trigger immediate publication.
- Snapshots include round/tick, countdown, phase, winner, both balls' positions/velocities/rotations/angular velocities, aim/charge/cooldown/cue state, and processed input sequence numbers.
- The guest sends aim/charge and sequenced dash commands. Pending commands remain in its payload until acknowledged by the authority, so awareness coalescing cannot lose a release.
- The authority validates commands and enforces charge/cooldown rules. Only it can advance the shared round; guest restarts are requests tagged with the current round.
- Reconciliation discards stale rounds/ticks and replays bounded prediction. Unacknowledged local movement/stroke state is preserved until the authority receives it; older snapshots cannot continually rewind a dash.
- Round changes clear input, pending commands, prediction, cooldowns, and both balls together.

## Rooms and failure handling

- `/game/` is online by default: enter a name, copy the generated `#room=...` invite, and share it. `/game/?local` preserves solo mode and the tuning panel.
- A third peer sees **Room full**; it cannot play or restart. Non-seated peers are ignored for gameplay and protocol compatibility checks. Seats are not reassigned after a disconnect.
- Network heartbeats run independently of rendering. A missing/silent peer or a stopped game loop for two seconds pauses play and shows **Connection lost**; a live timer cannot mask a frozen simulation.
- Signaling/handshake setup has a ten-second deadline. Invalid configuration, incompatible versions, malformed input, and malformed shared state produce explicit errors.
- HTTPS requires `wss://`. Build-time `SIGNALING_URL` and `?signaling=` overrides are retained; HTTP development defaults to `ws://localhost:4444`.
- `?lag=50`, `?lag=100`, or `?lag=200` delays outgoing awareness state by that many milliseconds. Apply it on both clients to exercise both directions. Document/room negotiation is not delayed.
- Teardown releases delayed sends, heartbeat timers, provider/awareness resources, document/input listeners, and the Rapier world.

## Validation

Run `make setup SERVICES=test`, then `make test`.

- Unit regressions cover fixed-step rules, snapshots, angular motion, prediction/acknowledgements, malformed payloads, and secure signaling configuration.
- Browser regressions use isolated contexts and assert live WebRTC connections with no BroadcastChannel peers.
- Coverage includes 0/50/100/200ms latency, independent controls, collision correction, natural wins, shared restarts, stable seats, connection failures, solo play, viewport-scaled aiming, and teardown.
- The real-time five-minute test alternates attackers by round, compares received snapshots exactly against the authority, checks shared outcomes, and verifies final positional convergence.

Results: 8 unit tests and 14 browser cases checked. The timed WebRTC session lasted 310 seconds with 55 dashes and 27 rounds at 200ms outgoing latency on both clients. Authoritative snapshots matched exactly; restored end-of-round physics matched within `0.00001` (float32 rotation rounding), and final positional error was below one canvas unit. Focused follow-up checks verified the 100ms WebRTC cadence, isolation from incompatible extra visitors, and that live heartbeat timers cannot mask a stopped game loop.

The production build was verified with the existing secure signaling endpoint. Low-end hardware FPS, measured physical input latency, hour-long memory profiles, and cross-network NAT/TURN behavior are Phase 4/future checks, not claims of this playtest.

## Deferred

Reconnect, host migration, spectators, TURN relays, parameter synchronization, remote interpolation, and Phase 4 hardware/performance/audio work. Restrictive networks may require TURN; a paused/closed game must use a new room rather than silently migrating authority.
