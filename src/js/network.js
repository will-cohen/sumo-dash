// CRDT-based network synchronization
// Reuses architecture from Planning Poker
// Stub: will be implemented in Phase 3

export class NetworkSync {
  constructor(peerId) {
    this.peerId = peerId;
    this.peer = null; // WebRTC peer
    this.state = {}; // Local state
    this.remoteState = {}; // Peer's state

    // TODO: Initialize WebRTC connection
  }

  connect(inviteLink) {
    // TODO: Connect to peer via WebRTC
  }

  broadcastState(gameState) {
    // TODO: Send game state to peer (CRDT-serialized)
  }

  mergeRemoteState(remoteState) {
    // TODO: Merge peer's state with local state (CRDT merge)
  }
}
