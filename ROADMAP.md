# Sumo Dash Roadmap

## Current State (MVP)

✅ **Core gameplay is playable:**
- Physics engine (Rapier 2D)
- Player input (mouse aiming, space-bar dash)
- Real-time network sync (CRDT via Planning Poker architecture)
- Two-player arena with circular boundaries
- Collision detection and ball forces

✅ **Performance targets met:**
- 60 FPS on 2-year-old MacBook
- Input-to-visual feedback under 50ms
- Deterministic physics (syncs at 100ms intervals)

✅ **Solo and networked play working**

---

## Phase 1: Playable Release (Weeks 1–2)

**Goal**: Ship something people can link to, play, and understand without documentation.

### 1.1 UI/UX Shell
- **Landing page**: Sumo Dash explainer, how to play, link to game.
- **Game lobby**: Enter name, copy invite link, wait for opponent.
- **Game over screen**: Winner announcement, replay option, return to lobby.
- **In-game HUD**: Player names, (optional) timer, disconnect warning.

**Acceptance criteria:**
- Invite link is copyable and works without backend.
- Clear indication of game state (waiting → playing → over).
- No console errors or hangs on happy path.

### 1.2 Onboarding
- **On-screen instructions**: "Mouse to aim. Space to dash. Push opponent out of arena."
- **1-player practice mode**: vs AI or single-player physics sandbox (optional for MVP, consider deferring).
- **Input feedback polish**: Aiming reticle responsiveness, dash force indication.

**Acceptance criteria:**
- A new player can understand the game in <30 seconds.
- Input feels snappy and predictable.

### 1.3 Hosting & Deployment
- **Static hosting**: Game lives at a simple URL (Vercel, Netlify, or similar).
- **Connection fallback**: Graceful message if peer connection fails.
- **Analytics**: Basic "game started," "player won," "disconnect" events (no PII).

**Acceptance criteria:**
- Sharable link that works from any device.
- Connection recovery or clear error message.

---

## Phase 2: Polish & Performance (Weeks 3–4)

**Goal**: Make the game feel complete and perform consistently.

### 2.1 Visual Polish
- **Particle effects**: Dash trails, collision impacts, score/win explosions.
- **Sound design**: Dash sound, collision thud, win fanfare, background ambience (or silence + toggle).
- **Visual feedback**: Ball glow on selection, aiming indicator smoothness, smooth camera.

**Acceptance criteria:**
- Feels responsive and satisfying to play.
- No visual hitches or frame drops under load.
- Sounds can be toggled off (accessibility).

### 2.2 Network Resilience
- **Lag compensation**: Smooth interpolation of opponent ball position.
- **Disconnect handling**: Rejoin an in-progress game or graceful exit.
- **Latency display**: Optional debug overlay showing current lag.

**Acceptance criteria:**
- Playable with up to 200ms latency.
- Clear feedback if connection drops.

### 2.3 Performance Validation
- **Profiling**: Verify physics calcs, rendering, and network overhead.
- **Low-end device testing**: Confirm 60 FPS on 2-year-old devices (not just dev machine).
- **Memory leaks**: No uncontrolled growth over 1+ hour of play.

**Acceptance criteria:**
- 60 FPS sustained. No memory creep.
- Consistent frame times (variance <5ms).

---

## Phase 3: Community & Competitive (Weeks 5+)

**Goal**: Give players reasons to come back and compete.

### 3.1 Leaderboards & Stats
- **Global leaderboard**: Win count, win rate (or Elo rating).
- **Session stats**: Wins in this session, longest play streak, etc.
- **Persist data**: Local storage for session stats; optional cloud backend for global (future).

**Acceptance criteria:**
- Leaderboard updates in real-time (or pseudo real-time via peer announcements).
- Stats are readable and motivating.

### 3.2 Replay & Spectate (Optional for MVP)
- **Replay system**: Record and playback deterministic game state.
- **Spectate**: Watch an in-progress game without joining.

**Acceptance criteria:**
- Replays are deterministic and skippable.
- No measurable performance hit to live gameplay.

### 3.3 Customization (Future)
- **Ball colors/skins**: Cosmetic only, persisted locally or via URL.
- **Arena themes**: Different visual sets (keep physics the same).

**Acceptance criteria:**
- Cosmetics don't affect gameplay fairness or performance.

---

## Deferred (Out of Scope for Now)

- ❌ Mobile app (web is sufficient)
- ❌ Accounts & authentication (peer-to-peer doesn't require it)
- ❌ 3+ player modes (adds sync complexity; validate 2-player first)
- ❌ AI opponent (fun to have, expensive to implement well)
- ❌ Skill-based matchmaking (requires player pool; reevaluate at scale)

---

## Principles (Tie to ADR 000)

**Roadmaps guide priority:** Phases are ordered by dependency and value. UI/UX comes before cosmetics. Network resilience before leaderboards.

**Performance constraints are features:** 60 FPS and sub-50ms input lag aren't aspirational. They're the gates that determine what ships each phase.

**Incremental delivery:** End of Phase 1 is a playable, shareable game. Phase 2 makes it feel polished. Phase 3 gives it depth. Each is releasable independently.

**Human-AI collaboration:** Humans decide phase priorities and what "feels right." AI handles the scaffolding, parameter tuning, and "did you try this?" for physics/network constants.

---

## Success Metrics

- **Phase 1**: Game is playable by a stranger with no explanation. Zero blocking bugs.
- **Phase 2**: Sustained 60 FPS. Players say "that felt smooth."
- **Phase 3**: Players come back, compete, and share scores.
