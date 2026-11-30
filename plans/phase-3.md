# Phase 3 Plan: Network Sync & Two-Player

## Sync model (decision)

**Owner-authoritative balls over Yjs + y-webrtc** (same stack as Planning Poker).

- Both peers simulate both balls locally every frame (Rapier, fixed step).
- Each peer **owns its own ball**: applies its dash immediately (optimistic), and writes its ball state `{x, y, vx, vy, cooldown, charge, aim, strike}` to its own key in a shared `Y.Map` every 100ms, plus immediately on dash release.
- On receiving the opponent's state, the local copy of the opponent ball is corrected (snap if far, blend if close).
- Each peer only writes its own key → no CRDT conflicts.
- Loss is decided by the owner (my ball out → I publish `lost`), so both sides agree on the winner.
- Round control (`round`, `startAt`) lives in a shared `match` map; Restart bumps `round`, both peers reset.

Why not lockstep determinism: Rapier's compat build isn't guaranteed cross-machine deterministic, and lockstep adds input delay (breaks sub-50ms). Owner-authority matches roadmap 3.2 ("local applies immediately, remote corrects via sync").

## Roles & rooms

- No `#room` in URL → solo mode (current behavior, unchanged).
- "Play online" button → generates room id, sets `#room=<id>`, shows copyable invite link.
- Slot assignment: lower Yjs `clientID` = ball 0 (left/red), other = ball 1. Third peer = ignored ("room full").
- Game controller refactor: replace hardcoded ball `0` with `this.me` / `this.them`.

## Steps (one atomic commit each)

1. **refactor**: parameterize local ball index (`this.me`) in `game.js`. No behavior change.
2. **chore**: add `yjs`, `y-webrtc`; confirm esbuild bundle works (may need `--define:global=globalThis`).
3. **feat**: `network.js` — `NetworkSync` wraps Y.Doc + WebrtcProvider (signaling `ws://localhost:4444`, overridable via `?signaling=`). API: `join(room)`, `publish(state)`, `onRemote(cb)`, `onPeers(cb)`, `slot`. Logs connection/peer events.
4. **feat**: lobby UI — "Play online" button, invite link + copy, "Waiting for opponent…". Countdown starts when both peers present.
5. **feat**: wire sync into game loop — 100ms publish, remote correction, owner-decided loss, synced restart.
6. **feat**: "Connection lost" banner when peer count drops; game pauses, no crash.
7. **feat**: `?lag=<ms>` debug param delaying inbound remote updates, to test 50–200ms.
8. **docs**: update README/ROADMAP, mark Phase 3 complete after playtest.

## Open questions

- Tuning panel in online mode: local params would desync masses/friction. Proposal: hide it online (sync params deferred).

## Deferred

- Reconnect, spectators, TURN server, param sync, rollback/prediction for the remote ball.
