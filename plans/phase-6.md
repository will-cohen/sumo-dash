# Phase 6: Connection Resilience

## Status

Steps 1–5 done; awaiting a real-network playtest. Decisions recorded 2026-12-09.

Known limit: an invalid write to the shared room state (`session`, `round`) still fails every peer, because Yjs replicates it to all of them. Containing it would need the host to restore the last valid state.

## Decisions

- **D1 Away balls stay solid.** Greyed out, no input, still collide and can be rung out.
- **D2 Seats are held until the next round starts.** An away player who returns before then keeps their seat and colour; otherwise the host drops them at the round boundary and they rejoin at the back of the queue.
- **D3 Host loss: pause 5s, then continue.** Peers freeze on host silence. If the host doesn't return within 5s, the successor continues the round from its own latest state.

## Model

- **Player ID**: a random ID per room stored in `sessionStorage`, so it survives a reload but differs between tabs. Seats, queue and colours use player IDs; awareness maps each player ID to its current network client. `PROTOCOL` bumps to 4.
- **Authority stays per client.** A reloaded host has lost its world, so it returns as an ordinary player (keeping its seat) and the successor takes over.
- **Successor**: the connected compatible client that has been in the room longest, excluding the old host. Every peer computes the same one; only it writes `session.host` and increments `session.epoch`. Yjs last-writer-wins resolves a split room once it heals.

## Steps (one atomic commit each, in order)

### 6.1 Stable identity & away players

1. **Player IDs** — session, queue, colours and roster switch from client IDs to player IDs. A reload rejoins with the same ID. Unit tests for validation; browser test: a guest reloads mid-round and returns to their seat and colour.
2. **Away state** — the host marks silent seated players `away` in the snapshot instead of forfeiting them, and clears it when they return. Their ball is drawn grey, takes no input, and stays solid. The host drops away players at the next round (existing `advance()` filter). Browser test: away ball is greyed, pushable, cleared on return; a player still away at the round boundary loses their seat.

### 6.2 Host recovery

3. **Pause on host silence** — after 2s of host silence peers show "Reconnecting to host…" and stop simulating; play resumes if the host returns within 5s. Browser test with a stalled host heartbeat.
4. **Handover** — after 5s the successor sets `session.host` to itself, bumps `epoch`, and switches from prediction to authority with its current world, including acks. Peers accept snapshots only from the current host and epoch. Browser tests: the host closes mid-round and the round finishes with every peer agreeing on the winner; the host reloads and returns as a player.

### 6.3 Containment

5. **Bad input** — malformed input from a guest marks that guest away and ignores their input instead of failing the room. A malformed snapshot only fails the receiving peer. Update the malformed-payload tests.

## Out of scope

TURN relays, migrating authority during a network split without the epoch rule, saving state across a whole room closing.
