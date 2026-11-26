# ADR 000: Project Ethos

## Context

Sumo Dash is a multiplayer physics-based competitive game built on proven architecture (Planning Poker's WebRTC + CRDT infrastructure). The project was conceived with the goal of shipping something playable, fun, and performant in minimal time. This requires deliberate choices about how we prioritize work, measure success, and collaborate with AI tooling.

## Decision

The project is guided by four core principles:

### 1. Roadmaps are non-negotiable
- Plan the work upfront before writing code. Identify the logical sequence of features and dependencies.
- Order work by what blocks other work, not by what's exciting.
- Get the core loop working first (physics/feel → input handling → solo play). Polish and networking are built on top.
- This prevents sinking time into the wrong problems and keeps iterations focused.

### 2. Performance constraints are features
- Decide performance requirements upfront: 60 FPS on a 2-year-old laptop, sub-50ms input lag, deterministic physics, 100ms sync interval.
- Constraints prevent bloat. Limitations force architectural clarity.
- When you know the ceiling, you optimize toward it rather than optimizing away regrets.
- Performance is part of the game feel. It's not a polish pass—it's a design decision.

### 3. Incremental delivery with playable milestones
- Each milestone must result in something you can actually play, not just code that compiles.
- Validation happens through play, not tests alone. Feel and fun are real requirements.
- Early milestones (day 1–2) validate the core loop. Later work (day 3+) adds complexity on top of something proven.
- This catches broken fundamentals early when they're cheap to fix.

### 4. Human-AI division of labor
- Humans decide: what matters, what should feel like, priorities, design tradeoffs, whether something is "fun."
- AI handles: scaffolding, boilerplate, mechanical tweaks, parameter exploration, "did you try this?" conversations.
- The AI is a force multiplier on execution, not a replacement for taste and judgment.
- Vagueness kills this partnership. Clear intent and feedback make the AI useful.

## Consequences

**Positive:**
- Shipping velocity increases. Upfront planning eliminates rework and false starts.
- Quality of execution improves. Performance isn't an afterthought; feel is baked in.
- Team focus is preserved. Clear priorities prevent scope creep.
- AI partnership is productive. The AI has a clear mandate (mechanics) and humans own (decisions).

**Negative:**
- Initial setup takes longer. Planning feels slower than jumping to code.
- Requirements discipline is mandatory. If planning is skipped, everything falls apart.
- Requires active collaboration. The AI-human loop only works if feedback is constant and honest.

**Neutral:**
- Some work won't fit cleanly into early milestones. Edge cases and polish are deferred by design.
