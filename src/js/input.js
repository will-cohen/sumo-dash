// Input handling for pointer (mouse, touch, pen) and keyboard

export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.pressed = new Set();
    this.centerX = canvas.width / 2;
    this.centerY = canvas.height / 2;
    this.events = new AbortController();

    this.setupListeners();
  }

  setupListeners() {
    const options = { signal: this.events.signal };
    // Pointer events cover mouse, touch and pen; touch aims at the finger like the cursor
    this.canvas.addEventListener("pointermove", (e) => {
      if (e.isPrimary) this.aimAt(e);
    }, options);

    // Pressing charges the dash; release anywhere fires it
    this.canvas.addEventListener("pointerdown", (e) => {
      if (!e.isPrimary || e.button !== 0) return;
      this.aimAt(e);
      this.mouseDown = true;
    }, options);

    const release = (e) => {
      if (!e.isPrimary || !this.mouseDown) return;
      this.mouseDown = false;
      this.releasedAt = e.timeStamp;
    };
    document.addEventListener("pointerup", release, options);
    document.addEventListener("pointercancel", release, options);

    document.addEventListener("keydown", (e) => {
      if (["KeyR", "KeyM"].includes(e.code) && !e.repeat && !e.target.closest("input, textarea, select, [contenteditable]")) {
        this.pressed.add(e.code);
      }
    }, options);
  }

  aimAt(e) {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseX = (e.clientX - rect.left) * this.canvas.width / rect.width - this.centerX;
    this.mouseY = (e.clientY - rect.top) * this.canvas.height / rect.height - this.centerY;
  }

  getAimDirection(fromX = 0, fromY = 0) {
    const dx = this.mouseX - fromX;
    const dy = this.mouseY - fromY;
    const len = Math.hypot(dx, dy);
    if (len === 0) return { x: 1, y: 0 };
    return { x: dx / len, y: dy / len };
  }

  getAimDistance() {
    return Math.sqrt(this.mouseX * this.mouseX + this.mouseY * this.mouseY);
  }

  getMousePos() {
    return { x: this.mouseX, y: this.mouseY };
  }

  isDashPressed() {
    return this.mouseDown;
  }

  // True once per key press
  consume(code) {
    return this.pressed.delete(code);
  }

  reset() {
    this.mouseDown = false;
    this.pressed.clear();
  }

  destroy() {
    this.events.abort();
    this.reset();
  }
}
