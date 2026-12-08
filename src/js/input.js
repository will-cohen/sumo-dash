// Input handling for mouse and keyboard

export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.resetRequested = false;
    this.centerX = canvas.width / 2;
    this.centerY = canvas.height / 2;
    this.events = new AbortController();

    this.setupListeners();
  }

  setupListeners() {
    const options = { signal: this.events.signal };
    // Mouse tracking
    this.canvas.addEventListener("mousemove", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const screenX = (e.clientX - rect.left) * this.canvas.width / rect.width;
      const screenY = (e.clientY - rect.top) * this.canvas.height / rect.height;

      // Convert screen coords to world coords
      this.mouseX = screenX - this.centerX;
      this.mouseY = screenY - this.centerY;
    }, options);

    // Left button charges the dash; release anywhere fires it
    this.canvas.addEventListener("mousedown", (e) => {
      if (e.button === 0) this.mouseDown = true;
    }, options);

    document.addEventListener("mouseup", (e) => {
      if (e.button !== 0) return;
      this.mouseDown = false;
      this.releasedAt = e.timeStamp;
    }, options);

    document.addEventListener("keydown", (e) => {
      if (e.code === "KeyR" && !e.repeat && !e.target.closest("input, textarea, select, [contenteditable]")) {
        this.resetRequested = true;
      }
    }, options);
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

  consumeReset() {
    const r = this.resetRequested;
    this.resetRequested = false;
    return r;
  }

  reset() {
    this.mouseDown = false;
    this.resetRequested = false;
  }

  destroy() {
    this.events.abort();
    this.reset();
  }
}
