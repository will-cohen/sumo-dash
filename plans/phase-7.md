# Phase 7: Mobile Support

## Status

Steps 1–3 done; awaiting the phone playtest (step 4). Decisions recorded 2026-12-10.

## Decisions

- **D1 Direct touch aim.** Your ball aims at your finger, the same as the mouse: hold to charge, lift to dash.
- **D2 Both orientations.** Portrait fits the arena to the screen width; landscape fits it to the screen height.
- **D3 Checked on your own phone.** Performance targets are judged by a hand playtest with `?perf`.

## Already in place

- The canvas scales with CSS, and input maps screen to world coordinates by canvas size.
- Restart and Sound already have on-screen buttons.
- The heartbeat runs on rendered frames, so a backgrounded tab goes silent and is marked away (Phase 6), then reclaims its seat on return.

## Steps (one atomic commit each, in order)

1. **Pointer input**: `InputHandler` uses pointer events in place of mouse events, ignores non-primary pointers, and captures the pointer so a lift outside the canvas still fires the dash. The canvas gets `touch-action: none` and no text selection or long-press menu. Browser test in a touch context: tap-and-hold charges, lifting the finger dashes toward the touch point, and the page doesn't scroll. The existing mouse tests still pass.
2. **Touch copy**: Coarse-pointer devices show "Touch to aim. Hold to charge, lift to dash. Push the opponent out." and hide the key hints (R, M). Buttons are at least 44px tall.
3. **Landscape layout**: Short viewports place the controls beside the canvas instead of below it, so the arena fills the screen height. Browser test at 390×844 and 844×340 (an iPhone in landscape with the Safari toolbar), with a full room: the whole canvas is visible without scrolling, and the buttons can be reached.
4. **Phone playtest** (manual): a phone against a desktop in one room, with `?perf` on the phone. Check 60 FPS and input feedback under 50ms in a five-player match, and that backgrounding the app marks you away and returning restores your seat. Record the results here.

## Out of scope

Native apps, a full-screen or orientation-lock API, haptics, gamepads.
