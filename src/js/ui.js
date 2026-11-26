// UI state management
// Stub: will be implemented in Phase 2

export class UIManager {
  constructor() {
    this.gamePhase = "lobby"; // lobby, playing, gameOver
  }

  setGamePhase(phase) {
    this.gamePhase = phase;
    this.updateHUD();
  }

  updateHUD() {
    // TODO: Update HUD based on game phase
  }

  showGameOver(winner) {
    // TODO: Display game over screen
  }

  updatePlayerNames(p1, p2) {
    // TODO: Display player names in HUD
  }
}
