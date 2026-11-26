// Stimulus controllers for input handling
// Stub: will be implemented in Phase 2

export class InputHandler {
  constructor(canvas) {
    this.canvas = canvas;
    this.mouseX = 0;
    this.mouseY = 0;
    this.dashActive = false;

    this.setupListeners();
  }

  setupListeners() {
    // TODO: Set up mouse move, click, and keyboard listeners
  }

  getAimDirection() {
    // TODO: Return normalized vector from ball to mouse
  }

  isDashPressed() {
    // TODO: Return true if space bar is pressed
  }
}
