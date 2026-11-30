// Peer-to-peer sync over Yjs + y-webrtc (same stack as Planning Poker).
// Each peer owns its ball state (awareness, ephemeral); match round lives in the shared doc.
import * as Y from "yjs";
import { WebrtcProvider } from "y-webrtc";

const query = new URLSearchParams(location.search);
const SIGNALING = query.get("signaling") || `ws://${location.hostname}:4444`;
const LAG_MS = Number(query.get("lag")) || 0; // debug: delay outgoing ball state

export const roomFromUrl = () => new URLSearchParams(location.hash.slice(1)).get("room");

export class NetworkSync {
  constructor(room) {
    this.doc = new Y.Doc();
    this.provider = new WebrtcProvider(`sumo-dash-${room}`, this.doc, { signaling: [SIGNALING] });
    this.awareness = this.provider.awareness;
    this.match = this.doc.getMap("match");
    this.provider.on("status", ({ connected }) => console.log("[net] signaling", connected ? "up" : "down", SIGNALING));
    this.awareness.on("change", ({ added, removed }) => {
      if (added.length || removed.length) console.log("[net] players", JSON.stringify(this.players()));
    });
  }

  // First two clientIDs (sorted) are the players; slot = ball index, -1 if room full
  players() {
    return [...this.awareness.getStates().keys()].sort((a, b) => a - b).slice(0, 2);
  }

  slot() {
    return this.players().indexOf(this.doc.clientID);
  }

  opponent() {
    const id = this.players().find((id) => id !== this.doc.clientID);
    return id === undefined ? null : (this.awareness.getStates().get(id)?.ball ?? {});
  }

  publish(ball) {
    const send = () => this.awareness.setLocalStateField("ball", ball);
    if (LAG_MS) setTimeout(send, LAG_MS);
    else send();
  }

  round() {
    return this.match.get("round") ?? 0;
  }

  restart() {
    this.match.set("round", this.round() + 1);
  }

  onChange(cb) {
    this.awareness.on("change", cb);
    this.match.observe(cb);
  }

  destroy() {
    this.provider.destroy();
    this.doc.destroy();
  }
}
