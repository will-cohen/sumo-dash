// Canvas 2D renderer for game state

export class CanvasRenderer {
  constructor(canvasId, width = 800, height = 600) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext("2d");
    this.width = width;
    this.height = height;
    this.centerX = width / 2;
    this.centerY = height / 2;
  }

  clear() {
    this.ctx.fillStyle = "#1a1a2e";
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  drawArena(radius) {
    this.ctx.strokeStyle = "#0f3460";
    this.ctx.lineWidth = 3;
    this.ctx.beginPath();
    this.ctx.arc(this.centerX, this.centerY, radius, 0, Math.PI * 2);
    this.ctx.stroke();
  }

  drawBall(x, y, radius, color = "#e94560") {
    // Convert world coords to canvas coords
    const screenX = this.centerX + x;
    const screenY = this.centerY + y;

    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(screenX, screenY, radius, 0, Math.PI * 2);
    this.ctx.fill();

    // Ball outline for visibility
    this.ctx.strokeStyle = "rgba(233, 69, 96, 0.5)";
    this.ctx.lineWidth = 1;
    this.ctx.stroke();
  }

  drawReticle(x, y, length = 30, color = "#00d4ff") {
    const screenX = this.centerX + x;
    const screenY = this.centerY + y;

    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 2;

    // Crosshair
    this.ctx.beginPath();
    this.ctx.moveTo(screenX - length, screenY);
    this.ctx.lineTo(screenX + length, screenY);
    this.ctx.stroke();

    this.ctx.beginPath();
    this.ctx.moveTo(screenX, screenY - length);
    this.ctx.lineTo(screenX, screenY + length);
    this.ctx.stroke();

    // Center dot
    this.ctx.fillStyle = color;
    this.ctx.beginPath();
    this.ctx.arc(screenX, screenY, 3, 0, Math.PI * 2);
    this.ctx.fill();
  }

  drawLine(x1, y1, x2, y2, color = "#00d4ff", width = 3, alpha = 1) {
    this.ctx.globalAlpha = alpha;
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = width;
    this.ctx.beginPath();
    this.ctx.moveTo(this.centerX + x1, this.centerY + y1);
    this.ctx.lineTo(this.centerX + x2, this.centerY + y2);
    this.ctx.stroke();
    this.ctx.globalAlpha = 1;
  }

  drawHUD(text, y = 30) {
    this.ctx.fillStyle = "#00d4ff";
    this.ctx.font = "14px monospace";
    this.ctx.fillText(text, 20, y);
  }

  drawStatus(text, color = "#ffffff", size = 48) {
    this.ctx.save();
    this.ctx.fillStyle = color;
    this.ctx.font = `bold ${size}px monospace`;
    this.ctx.textAlign = "center";
    this.ctx.textBaseline = "middle";
    this.ctx.fillText(text, this.centerX, this.centerY);
    this.ctx.restore();
  }

  frame() {
    // Frame counter for performance monitoring
    if (!this.frameCount) this.frameCount = 0;
    if (!this.lastTime) this.lastTime = performance.now();

    this.frameCount++;
    const now = performance.now();
    if (now - this.lastTime >= 1000) {
      this.fps = this.frameCount;
      this.frameCount = 0;
      this.lastTime = now;
    }

    return this.fps || 0;
  }
}
