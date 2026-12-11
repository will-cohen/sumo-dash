import * as Y from "yjs";
import { WebrtcProvider } from "y-webrtc";
import { MAX_PLAYERS } from "./match.js";

export const SYNC_MS = 100;
export const TIMEOUT_MS = 2000;
export const HOST_GRACE_MS = 5000; // how long peers pause for a silent host
const CONNECT_MS = 10000;
const PROTOCOL = 5;
const LABELS = {
  connecting: "Connecting…",
  waiting: "Waiting for opponent…",
  ready: "Connected",
  paused: "Reconnecting to host…",
  disconnected: "Connection lost",
  watching: "Watching",
};

const integer = (value) => Number.isSafeInteger(value) && value >= 0;
// crypto.randomUUID needs a secure context; a phone on the LAN loads the game over plain http.
export const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
const ADJECTIVES = "big bold brave busy calm cool cozy fast fizzy fuzzy giant happy jolly lucky mighty noisy proud quick round silly sleepy snappy sunny tiny wild witty zany zippy".split(" ");
const ANIMALS = "bear bison crab duck eagle fox frog goat hippo koala lion llama moose otter owl panda penguin pug puffin rhino seal shark sloth tiger walrus whale yak".split(" ");
// Short, readable room names (e.g. "jolly-walrus-4k7q") that are easy to say aloud and type on a phone.
// The room name is the only way in, so the suffix keeps it hard to guess (~1.2 billion names).
export const roomName = () => {
  const [a, b, ...rest] = crypto.getRandomValues(new Uint32Array(6));
  const suffix = rest.map((n) => (n % 36).toString(36)).join("");
  return `${ADJECTIVES[a % ADJECTIVES.length]}-${ANIMALS[b % ANIMALS.length]}-${suffix}`;
};
const playerId = (value) => typeof value === "string" && /^[\w-]{1,64}$/.test(value);
const list = (value, check, length = value?.length) => Array.isArray(value) && value.length === length &&
  length >= 2 && length <= MAX_PLAYERS && value.every(check);
const point = (value) => value && Number.isFinite(value.x) && Number.isFinite(value.y);
const direction = (value) => point(value) && Math.abs(Math.hypot(value.x, value.y) - 1) < 0.001;
const validSession = (value) => value && typeof value.id === "string" && integer(value.host) && integer(value.epoch) &&
  Array.isArray(value.players) && value.players.length >= 1 && value.players.length <= MAX_PLAYERS &&
  value.players.every(playerId) && new Set(value.players).size === value.players.length &&
  Array.isArray(value.colors) && value.colors.length === value.players.length &&
  value.colors.every((color) => integer(color) && color < MAX_PLAYERS) && new Set(value.colors).size === value.colors.length &&
  Array.isArray(value.queue) && value.queue.every((id) => playerId(id) && !value.players.includes(id)) &&
  new Set(value.queue).size === value.queue.length;

export function validControl(value) {
  return value && direction(value.aim) && integer(value.charge) && value.charge <= 180;
}

export function validCommand(value) {
  return validControl(value) && value.charge > 0 && integer(value.seq) && value.seq > 0 && integer(value.tick);
}

// At game over every player but the winner is out; a draw (winner null) has everyone out.
export function validSnapshot(value) {
  const count = value?.players?.length;
  return value && integer(value.round) && integer(value.tick) &&
    Number.isInteger(value.countdown) && value.countdown >= -40 && value.countdown <= 180 &&
    ["countdown", "playing", "gameOver"].includes(value.phase) &&
    list(value.acks, integer, count) &&
    list(value.balls, (ball) => point(ball) &&
      ["vx", "vy", "angle", "av", "radius"].every((key) => Number.isFinite(ball[key])) && ball.radius === 15, count) &&
    list(value.players, (player) => validControl(player) && typeof player.out === "boolean" && typeof player.away === "boolean" &&
      integer(player.cooldown) && player.cooldown <= 120 &&
      Number.isFinite(player.cueAlpha) && player.cueAlpha >= 0 && player.cueAlpha <= 1 &&
      (player.hit === null || (point(player.hit) && direction(player.hit.dir))) &&
      (player.strike === null || (direction(player.strike.dir) &&
        ["speed", "t", "total"].every((key) => Number.isFinite(player.strike[key]) && player.strike[key] >= 0))), count) &&
    (value.phase === "gameOver"
      ? (value.winner === null || (integer(value.winner) && value.winner < count)) &&
        value.players.every((player, slot) => player.out === (slot !== value.winner))
      : value.winner === null);
}

// Winner stays: open seats fill from the queue, then each remaining watcher replaces the
// longest-seated loser, who goes to the back of the queue. `players` is in seat-age order and
// holds only connected players; a draw or departed winner (not in `players`) only fills seats.
// `colors` parallels `players`: players keep their colour, newcomers take the lowest free one.
export function nextLineup(players, winner, queue, colors, max = MAX_PLAYERS) {
  const open = Math.max(0, max - players.length);
  let waiting = queue.slice(open);
  let next = [...players, ...queue.slice(0, open)];
  if (players.includes(winner)) {
    const out = players.filter((id) => id !== winner).slice(0, waiting.length);
    next = [...next.filter((id) => !out.includes(id)), ...waiting.slice(0, out.length)];
    waiting = [...waiting.slice(out.length), ...out];
  }
  const kept = new Map(players.map((id, slot) => [id, colors[slot]]).filter(([id]) => next.includes(id)));
  const free = [...Array(max).keys()].filter((color) => ![...kept.values()].includes(color));
  return { players: next, queue: waiting, colors: next.map((id) => kept.get(id) ?? free.shift()) };
}

export function connectionOptions(url, configured = typeof __SIGNALING_URL__ === "undefined" ? "" : __SIGNALING_URL__) {
  const signaling = new URL(url.searchParams.get("signaling") || configured || `ws://${url.hostname}:4444`);
  if (!["ws:", "wss:"].includes(signaling.protocol)) throw new Error("Signaling URL must use ws:// or wss://");
  if (url.protocol === "https:" && signaling.protocol !== "wss:") {
    throw new Error("Online play on HTTPS requires a secure wss:// signaling URL");
  }
  const lag = Number(url.searchParams.get("lag") ?? 0);
  if (!Number.isFinite(lag) || lag < 0 || lag > 2147483647) {
    throw new Error("Network lag must be a non-negative number within the timer range");
  }
  return { signaling: signaling.href, lag };
}

// Same-Wi-Fi peers need the browser's local network permission; a page can't open the setting, so say where it is.
export function peerFailureText(userAgent) {
  const fix = /Android.*Chrome\//.test(userAgent)
    ? "tap the icon left of the address bar and allow Local network access"
    : /iPhone|iPad/.test(userAgent)
      ? "turn on your browser in Settings > Privacy & Security > Local Network"
      : "allow this browser to access devices on your local network";
  return `Unable to establish a peer connection. On the same Wi-Fi, ${fix}, then reload.`;
}

export function ensureRoom() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const room = hash.get("room") ?? roomName();
  if (!/^[\w-]{1,64}$/.test(room)) throw new Error("Invalid room name");
  hash.set("room", room);
  history.replaceState(null, "", `#${hash}`);
  return room;
}

export class NetworkSync {
  constructor(room, name, { signaling, lag }) {
    this.doc = new Y.Doc();
    this.provider = new WebrtcProvider(`sumo-dash-${room}`, this.doc, {
      signaling: [signaling],
      filterBcConns: false,
    });
    this.awareness = this.provider.awareness;
    this.match = this.doc.getMap("match");
    // Seats belong to a player ID that survives a reload of this tab, not to the network client.
    const key = `sumo-dash:player:${room}`;
    this.player = sessionStorage.getItem(key) ?? randomId();
    sessionStorage.setItem(key, this.player);
    this.metadata = { protocol: PROTOCOL, name, player: this.player, joinedAt: Date.now() };
    this.lag = lag;
    this.createdAt = performance.now();
    this.lastSeen = new Map();
    this.listeners = new Set();
    this.delays = new Set();
    this.heartbeat = 0;
    this.state = "connecting";
    this.rtcPeers = [];
    this.names = new Map(); // player ID → name, kept while a seated player is away
    this.handleAwareness = ({ added, updated }) => {
      for (const id of [...added, ...updated]) {
        if (id !== this.doc.clientID) this.lastSeen.set(id, performance.now());
        const { player, name } = this.peer(id) ?? {};
        if (playerId(player) && typeof name === "string") this.names.set(player, name.slice(0, 20));
      }
      this.changed();
    };
    this.handleMatch = () => this.changed();
    this.awareness.on("update", this.handleAwareness);
    this.match.observe(this.handleMatch);
    this.provider.on("synced", ({ synced }) => {
      this.synced = synced;
      this.changed();
    });
    this.provider.on("peers", ({ webrtcPeers }) => {
      this.rtcPeers = webrtcPeers;
      if (webrtcPeers.length && !this.discoveredAt) this.discoveredAt = performance.now();
      this.changed();
    });
    this.awareness.setLocalState(this.metadata);
    this.timer = setInterval(() => this.send(), SYNC_MS);
  }

  session() {
    const session = this.match.get("session");
    return validSession(session) ? session : null;
  }

  // Compatible clients in join order.
  clients() {
    return [...this.awareness.getStates()]
      .filter(([, state]) => state.protocol === PROTOCOL && playerId(state.player) && Number.isFinite(state.joinedAt))
      .sort(([a, first], [b, second]) => first.joinedAt - second.joinedAt || a - b);
  }

  // Player IDs in join order.
  candidates() {
    return [...new Set(this.clients().map(([, state]) => state.player))];
  }

  // The newest client of a player: after a reload the old page's state may linger briefly.
  client(player) {
    return player === this.player ? this.doc.clientID : this.clients().findLast(([, state]) => state.player === player)?.[0];
  }

  players() {
    return this.session()?.players ?? this.candidates().slice(0, 2);
  }

  slot() {
    return this.players().indexOf(this.player);
  }

  // Seated players (including away ones), then connected watchers.
  roster() {
    const players = this.players();
    return [...new Set([...players, ...this.candidates()])].map((player) => ({
      name: player === this.player ? this.metadata.name.slice(0, 20) : this.names.get(player) ?? "Player",
      slot: players.indexOf(player),
      color: this.colors()[players.indexOf(player)] ?? -1,
      me: player === this.player,
      away: this.gone(player),
    })).filter(({ slot, away }) => slot >= 0 || !away)
      .sort((a, b) => (a.slot < 0) - (b.slot < 0) || a.slot - b.slot);
  }

  // Colour index per seat; players keep theirs while seated.
  colors() {
    return this.session()?.colors ?? [0, 1];
  }

  isHost() {
    return this.session()?.host === this.doc.clientID;
  }

  peer(id) {
    return this.awareness.getStates().get(id);
  }

  // A client is silent once its state disappears, reports failure or stops updating.
  silent(client, now = performance.now()) {
    if (client === this.doc.clientID) return false;
    const state = this.peer(client);
    return !state || state.failed || now - (this.lastSeen.get(client) ?? 0) > TIMEOUT_MS;
  }

  // A player is gone when none of their clients is live.
  gone(player, now = performance.now()) {
    return this.silent(this.client(player) ?? -1, now);
  }

  // Host only: seated players' slots whose peers are silent or gone.
  departed() {
    const now = performance.now();
    return this.established ? this.players().flatMap((id, slot) =>
      this.gone(id, now) ? [slot] : []) : [];
  }

  // Host only: the seated guests whose payload belongs to the current session and round.
  guests() {
    const session = this.session()?.id;
    return this.players().flatMap((player, slot) => {
      const state = this.peer(this.client(player));
      return player !== this.player && state?.session === session && state.round === this.round() ? [{ slot, state }] : [];
    });
  }

  // Connected, compatible peers without a seat, in join order.
  waiting() {
    const players = this.players();
    return this.candidates().filter((id) => !players.includes(id) && !this.gone(id));
  }

  // Host only: starts the next round. Departed players leave, newcomers join the back of the
  // queue, and the winner of a finished round stays while waiting players rotate in.
  advance() {
    const session = this.session();
    const seats = session.players.flatMap((id, slot) => (this.gone(id) ? [] : [[id, session.colors[slot]]]));
    const waiting = this.waiting();
    const queue = [
      ...session.queue.filter((id) => waiting.includes(id)),
      ...waiting.filter((id) => !session.queue.includes(id)),
    ];
    const { snapshot } = this.game ?? {};
    const finished = snapshot?.round === this.round() && snapshot.phase === "gameOver" && snapshot.winner !== null;
    const winner = finished ? session.players[snapshot.winner] : null;
    const next = nextLineup(seats.map(([id]) => id), winner, queue, seats.map(([, color]) => color));
    console.log("[net] next round", { round: this.round() + 1, players: next.players.length, queue: next.queue.length });
    this.doc.transact(() => {
      this.match.set("session", { ...session, ...next });
      this.match.set("round", this.round() + 1);
    });
  }

  hostLost() {
    this.fail("Host left", "disconnected");
  }

  // The longest-connected live client in this session, other than the host.
  successor() {
    const { id, host } = this.session();
    return this.clients().find(([client, state]) => client !== host && !this.silent(client) && state.session === id)?.[0];
  }

  // Claims authority for the current round; the new epoch makes peers drop the old host's snapshots.
  takeOver() {
    const session = this.session();
    console.log("[net] taking over as host", { epoch: session.epoch + 1, round: this.round() });
    this.pausedAt = undefined;
    this.match.set("session", { ...session, host: this.doc.clientID, epoch: session.epoch + 1 });
  }

  round() {
    const round = this.match.get("round") ?? 0;
    return integer(round) ? round : 0;
  }

  changed() {
    if (this.destroyed) return;
    const session = this.match.get("session");
    if ((session !== undefined && !validSession(session)) || !integer(this.match.get("round") ?? 0)) {
      return this.fail("Invalid room state received");
    }
    if ([...this.awareness.getStates()].some(([id, state]) => id !== this.doc.clientID &&
      (!session || session.players.includes(state.player)) && state.protocol !== PROTOCOL)) {
      return this.fail("Incompatible game version; reload both players");
    }
    if (!session && this.synced && !this.failure) {
      const players = this.candidates().slice(0, 2);
      if (players.length === 2 && players[0] === this.player) {
        this.doc.transact(() => {
          this.match.set("session", { id: randomId(), host: this.doc.clientID, epoch: 0, players, colors: [0, 1], queue: [] });
          this.match.set("round", 0);
        });
      }
    }
    if (this.session() && !this.sessionAt) this.sessionAt = performance.now();
    this.updateStatus();
    if (this.isHost() && ((this.state === "ready" && this.guests().some(({ state: { restart } }) =>
      restart?.round === this.round() && integer(restart.seq))) ||
      (this.state === "waiting" && this.waiting().length))) {
      this.advance();
    }
    for (const listener of this.listeners) listener();
  }

  updateStatus() {
    let state = this.failure?.state;
    const now = performance.now();
    if (!state && this.session()) {
      const { id, host, players } = this.session();
      // The host starts once every seated peer has joined the session; guests once the host has.
      const joined = this.isHost()
        ? players.every((player) => player === this.player || this.peer(this.client(player))?.session === id)
        : this.peer(host)?.session === id;
      if (players.length < 2) state = "waiting";
      else if (this.established && !this.isHost() && this.silent(host, now)) {
        // Absorb short host drops by freezing play; after the grace period (or at once if the host
        // failed) the successor takes over, and the room ends only if no successor does.
        this.pausedAt ??= now;
        const elapsed = now - this.pausedAt;
        if ((elapsed > HOST_GRACE_MS || this.peer(host)?.failed) && this.successor() === this.doc.clientID) {
          return this.takeOver();
        }
        if (elapsed > 2 * HOST_GRACE_MS) return this.hostLost();
        state = "paused";
      } else if (this.established || (joined && this.synced)) {
        this.pausedAt = undefined;
        // Unseated peers watch the host's world; they wait to be seated at the next round.
        state = this.slot() < 0 && !this.isHost() ? "watching" : "ready";
        this.established = true;
      } else if (now - this.sessionAt > CONNECT_MS) {
        return this.fail("Unable to synchronize with opponent");
      } else state = "connecting";
    }
    if (!state) {
      const signaling = this.provider.signalingConns.some((connection) => connection.connected);
      if (!signaling && now - this.createdAt > CONNECT_MS) return this.fail("Unable to reach signaling server");
      if (this.discoveredAt && now - this.discoveredAt > CONNECT_MS) return this.fail(peerFailureText(navigator.userAgent));
      state = signaling ? "waiting" : "connecting";
    }
    if (state !== this.state) {
      console.log("[net] state", state, { slot: this.slot(), round: this.round() });
      this.state = state;
    }
  }

  get statusText() {
    return this.failure?.message ?? LABELS[this.state];
  }

  publish(game, immediate = false) {
    this.game = game;
    if (immediate) this.send();
  }

  // Called every rendered frame: a live heartbeat timer must not mask a stopped game loop.
  frame() {
    this.frameAt = performance.now();
  }

  send() {
    if (this.destroyed) return;
    this.updateStatus();
    if (this.state === "ready" && this.frameAt !== undefined && performance.now() - this.frameAt > TIMEOUT_MS) {
      this.fail("Connection lost", "disconnected");
    }
    const state = {
      ...this.metadata,
      heartbeat: ++this.heartbeat,
      session: this.session()?.id,
      round: this.round(),
      game: this.game,
      restart: this.restartRequest,
      failed: Boolean(this.failure),
    };
    const send = () => this.awareness.setLocalState(state);
    if (!this.lag) send();
    else {
      const timer = setTimeout(() => {
        this.delays.delete(timer);
        send();
      }, this.lag);
      this.delays.add(timer);
    }
  }

  restart() {
    if (this.state !== "ready" || this.slot() < 0) return false;
    if (this.isHost()) this.advance();
    else {
      this.restartRequest = { round: this.round(), seq: (this.restartRequest?.seq ?? 0) + 1 };
      this.send();
    }
    return true;
  }

  fail(message, state = "error") {
    if (this.failure || this.destroyed) return;
    this.failure = { message, state };
    this.state = state;
    console.error("[net]", message, { round: this.round(), client: this.doc.clientID });
    for (const listener of this.listeners) listener();
  }

  onChange(callback) {
    this.listeners.add(callback);
    callback();
    return () => this.listeners.delete(callback);
  }

  destroy() {
    this.destroyed = true;
    clearInterval(this.timer);
    for (const timer of this.delays) clearTimeout(timer);
    this.delays.clear();
    this.listeners.clear();
    this.awareness.off("update", this.handleAwareness);
    this.match.unobserve(this.handleMatch);
    this.provider.disconnect();
    this.provider.destroy();
    this.awareness.destroy();
    this.doc.destroy();
  }
}
