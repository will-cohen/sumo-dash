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

    this.setupListeners();
  }

  setupListeners() {
    // Mouse tracking
    this.canvas.addEventListener("mousemove", (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;

      // Convert screen coords to world coords
      this.mouseX = screenX - this.centerX;
      this.mouseY = screenY - this.centerY;
    });

    // Left button charges the dash; release anywhere fires it
    this.canvas.addEventListener("mousedown", (e) => {
      if (e.button === 0) this.mouseDown = true;
    });

    document.addEventListener("mouseup", (e) => {
      if (e.button === 0) this.mouseDown = false;
    });

    document.addEventListener("keydown", (e) => {
      if (e.code === "KeyR" && e.target.tagName !== "INPUT") this.resetRequested = true; // not while typing
    });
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
  }
}
