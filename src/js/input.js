// Input handling for mouse and keyboard

export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.spacePressed = false;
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

    this.canvas.addEventListener("mousedown", () => {
      this.mouseDown = true;
    });

    this.canvas.addEventListener("mouseup", () => {
      this.mouseDown = false;
    });

    // Keyboard
    document.addEventListener("keydown", (e) => {
      if (e.code === "Space") {
        this.spacePressed = true;
        e.preventDefault();
      } else if (e.code === "KeyR") {
        this.resetRequested = true;
      }
    });

    document.addEventListener("keyup", (e) => {
      if (e.code === "Space") {
        this.spacePressed = false;
        e.preventDefault();
      }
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
    return this.spacePressed;
  }

  consumeReset() {
    const r = this.resetRequested;
    this.resetRequested = false;
    return r;
  }

  isMousePressed() {
    return this.mouseDown;
  }

  reset() {
    this.spacePressed = false;
    this.mouseDown = false;
  }
}
