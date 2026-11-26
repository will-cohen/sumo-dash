import { Controller } from "stimulus";

export default class extends Controller {
  connect() {
    console.log("Game controller connected");
    this.canvas = this.element.querySelector("#gameCanvas");
    this.ctx = this.canvas.getContext("2d");
    this.updateStatus("Ready for Phase 1 implementation");
  }

  updateStatus(message) {
    const statusEl = document.querySelector(".status");
    if (statusEl) statusEl.textContent = message;
  }
}
