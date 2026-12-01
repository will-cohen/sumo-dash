// Peer-to-peer sync over Yjs + y-webrtc (same stack as Planning Poker).
// Each peer owns its ball state (awareness, ephemeral); match round lives in the shared doc.
import * as Y from "yjs";
import { WebrtcProvider } from "y-webrtc";

const query = new URLSearchParams(location.search);
const SIGNALING = query.get("signaling") || __SIGNALING_URL__ || `ws://${location.hostname}:4444`;
const LAG_MS = Number(query.get("lag")) || 0; // debug: delay outgoing ball state

// Room from #room=…; a fresh visit gets a new room (its URL is the invite link)
export function ensureRoom() {
  const room = new URLSearchParams(location.hash.slice(1)).get("room") ?? Math.random().toString(36).slice(2, 10);
  history.replaceState(null, "", `#room=${room}`);
  return room;
}

export class NetworkSync {
  constructor(room, name) {
    this.doc = new Y.Doc();
    this.provider = new WebrtcProvider(`sumo-dash-${room}`, this.doc, { signaling: [SIGNALING] });
    this.awareness = this.provider.awareness;
    this.match = this.doc.getMap("match");
    this.awareness.setLocalState({ name, joinedAt: Date.now() });
    this.provider.on("status", ({ connected }) => console.log("[net] signaling", connected ? "up" : "down", SIGNALING));
    this.awareness.on("change", ({ added, removed }) => {
      if (added.length || removed.length) console.log("[net] players", JSON.stringify(this.players()));
    });
  }

  // First two to join are the players, so latecomers can't take a seat; slot = ball index, -1 if room full
  players() {
    const states = this.awareness.getStates();
    const joined = (id) => states.get(id).joinedAt ?? Infinity;
    return [...states.keys()].sort((a, b) => joined(a) - joined(b) || a - b).slice(0, 2);
  }

  // Everyone in the room, players first: [{ name, slot, me }]
  roster() {
    const players = this.players();
    return [...this.awareness.getStates()]
      .map(([id, s]) => ({ name: s.name ?? "…", slot: players.indexOf(id), me: id === this.doc.clientID }))
      .sort((a, b) => (a.slot < 0) - (b.slot < 0) || a.slot - b.slot);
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
