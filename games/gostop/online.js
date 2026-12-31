// Playing with no server: the game runs in one browser (yours when you play the computer,
// the host's when family play together) and every screen talks to it as it would to the
// Python server: call(path, body) with the same paths and the same views back.
//
//   GameCore       owns the TableGame: people's seats, CPU seats, pauses, next-hand readiness
//   LocalBackend   a screen in the same browser as the core
//   RemoteBackend  a screen in another browser, through a PeerJS data connection
//   Host / Guest   the room: a code, the lobby, connections and reconnections

import { Rng } from "./engine.js?v=b7ded611ae";
import { loadHard, bestAction } from "./nnagent.js?v=b7ded611ae";
import { readSkin, savedSkin, DEFAULT_SKIN } from "./skins.js?v=b7ded611ae";
import { TableGame, makeAgent, rotateView, actionJson, friendlyText } from "./tablegame.js?v=b7ded611ae";

export const CPU_KINDS = [
  { name: "Easy", kind: "random", about: "plays anything, like a beginner" },
  { name: "Medium", kind: "greedy", about: "takes the best-looking card" },
  { name: "Hard", kind: "hard", about: "a network trained on millions of hands" },
];
export const DEFAULT_CPU = "Medium";
// what players can send each other mid-game (shown by their name)
export const REACTIONS = ["아이고!", "ㅋㅋㅋ", "👏", "😱", "😤", "Nice!", "Go! Go!", "🙏"];

const OLD_CPU = { Greedy: "Medium", Random: "Easy" };      // names saved by earlier versions
export const cpuLevel = (name) => CPU_KINDS.find(k => k.name === (OLD_CPU[name] || name)) || CPU_KINDS[1];
// the CPUs named after their level, numbered when there's more than one of a level
export function nameCpus(seats) {
  const count = {}, idx = {};
  for (const x of seats) if (x.kind !== "person") { const n = cpuLevel(levelOf(x.kind)).name; count[n] = (count[n] || 0) + 1; }
  for (const x of seats) if (x.kind !== "person") {
    const n = levelOf(x.kind); idx[n] = (idx[n] || 0) + 1;
    x.name = count[n] > 1 ? `${n} ${idx[n]}` : n;
  }
  return seats;
}
const levelOf = (kind) => (CPU_KINDS.find(k => k.kind === kind) || CPU_KINDS[1]).name;
const CPU_DELAY = 350;           // ms after every screen has caught up, before a CPU moves
const WAIT_MAX = 20000;          // a waiting step returns after this anyway
const PING = 2000, SILENT = 6000; // heartbeats: a connection quiet this long has dropped
                                  // (PeerJS doesn't always see a closed page)

// ------------------------------------------------------------------ the game itself
export class GameCore {
  // seats: [{name, kind: "person" | "greedy" | "random", token?}]; options.stakes {amount, unit}
  // controller: the seat that may change the CPUs (you, or the host)
  // skin: the table's look, which the dealer picks for everyone (skins.js)
  constructor(seats, { stakes = null, seed = null, mode = "solo", onChange = null, controller = 0, skin = DEFAULT_SKIN } = {}) {
    this.mode = mode;
    this.skin = readSkin(skin);
    this.listeners = new Set();   // fn({kind, seat, ...}): news that can't wait for a move
    this.lastReact = new Map();   // seat -> when it last reacted
    this.controller = controller;
    this.stakes = stakes;
    this.onChange = onChange;
    this.rng = new Rng(seed ?? undefined);
    this.people = new Map();      // seat -> {name, token, connected, ready, since, hand, covered}
    const tg = seats.map((s, i) => {
      if (s.kind === "person") {
        this.people.set(i, { name: s.name, token: s.token || null, connected: true, ready: false, since: 0, hand: 0, covered: false });
        return { name: s.name, kind: "person", agent: null };
      }
      return { name: s.name, kind: s.kind, agent: makeAgent(s.kind, new Rng(this.rng.next())) };
    });
    this.game = new TableGame({ seats: tg, seed: this.rng.next() });
    this.waiters = [];
    this.timer = null;
    this.ended = false;
  }

  get n() { return this.game.n; }
  // the CPU seats and their levels; change one mid-game (it plays its next move at the new level)
  cpus() {
    const g = this.game;
    return g.seats.map((s, seat) => ({ seat, name: g.names[seat], kind: g.kinds[seat] }))
      .filter(x => x.kind !== "person").map(x => ({ seat: x.seat, name: x.name, level: levelOf(x.kind) }));
  }
  setCpu(seat, level) {
    const g = this.game, k = cpuLevel(level);
    if (!g.seats[seat] || g.kinds[seat] === "person") throw new Error("not a computer player");
    g.seats[seat] = { ...g.seats[seat], kind: k.kind, agent: makeAgent(k.kind, new Rng(this.rng.next())) };
    g.kinds[seat] = k.kind;
    const named = nameCpus(g.seats.map((x, i) => ({ kind: g.kinds[i], name: g.names[i] })));
    named.forEach((x, i) => { g.names[i] = x.name; g.seats[i] = { ...g.seats[i], name: x.name }; });
    this.changed();
  }
  paused() {
    for (const [seat, p] of this.people) if (!p.connected && !p.covered) return seat;
    return null;
  }

  changed() {
    const ws = this.waiters; this.waiters = [];
    ws.forEach(w => w());
    this.schedule();
    if (this.onChange) this.onChange();
  }
  waitForChange(ms = WAIT_MAX) {
    return new Promise(res => {
      const t = setTimeout(() => { this.waiters = this.waiters.filter(w => w !== done); res(); }, ms);
      const done = () => { clearTimeout(t); res(); };
      this.waiters.push(done);
    });
  }

  // CPUs move once everyone watching has seen the last move
  schedule() {
    clearTimeout(this.timer);
    const g = this.game, s = g.state;
    if (this.ended || s.done || g.isPerson(s.current) || this.paused() !== null) return;
    for (const [, p] of this.people) {
      if (!p.connected || p.covered) continue;
      if (p.hand !== g.hand_no || p.since < s.events.length) return;
    }
    this.timer = setTimeout(() => {
      if (this.ended || s !== g.state || s.done || g.isPerson(s.current) || this.paused() !== null) return;
      g.step();
      this.changed();
    }, CPU_DELAY);
  }

  view(seat, hand, since) {
    const g = this.game;
    const v = rotateView(g.view(seat, hand, since), seat);
    const R = (x) => (x - seat + g.n) % g.n;
    const pausedSeat = this.paused();
    v.room = {
      mode: this.mode, stakes: this.stakes, ended: this.ended,
      people: [...this.people].map(([x, p]) => ({ seat: R(x), name: x === seat ? "You" : p.name, connected: p.connected, ready: p.ready, covered: p.covered })),
      paused: pausedSeat === null ? null : { seat: R(pausedSeat), name: this.people.get(pausedSeat).name },
    };
    if (this.mode === "solo") v.room.people = [];
    v.skin = this.skin;
    return v;
  }
  // reactions and the table's look go out at once to everyone (seat: absolute)
  notice(msg) { for (const f of this.listeners) { try { f(msg); } catch { /* one bad listener */ } } }

  // the Python server's API, for `seat`
  async request(seat, path, body = {}) {
    const g = this.game;
    const hand = body.hand ?? null, since = body.since ?? 0;
    const me = this.people.get(seat);
    if (path === "/api/state") return this.view(seat, hand, since);
    if (path === "/api/react") {
      const r = REACTIONS.indexOf(body.r);
      if (r < 0) throw new Error("unknown reaction");
      const now = Date.now();
      if (now - (this.lastReact.get(seat) || 0) < 1200) return { ok: false };     // no floods
      this.lastReact.set(seat, now);
      this.notice({ kind: "react", seat, r: REACTIONS[r] });
      return { ok: true };
    }
    if (path === "/api/peek") {          // the card in your hand you're lifting, for the others
      const i = body.i === null ? null : body.i | 0, of = body.of | 0;
      if (i !== null && !(of >= 1 && of <= 12 && i >= 0 && i < of)) throw new Error("bad peek");
      this.notice({ kind: "peek", seat, i, of });
      return { ok: true };
    }
    if (path === "/api/skin") {
      if (g.state.dealer !== seat) throw new Error("only the dealer picks the table");
      const next = readSkin(body.skin, this.skin);     // the parts it names, the rest kept
      if (!body.skin || typeof body.skin !== "object" || !Object.keys(body.skin).every(k => k in next && next[k] === body.skin[k])) throw new Error("unknown table");
      this.skin = next;
      this.notice({ kind: "skin", seat, skin: this.skin });
      return { ok: true, skin: this.skin };
    }
    if (path === "/api/cpus")
      return { levels: CPU_KINDS.map(k => ({ name: k.name, about: k.about })), cpus: this.cpus(), can_set: seat === this.controller };
    if (path === "/api/setcpu") {
      if (seat !== this.controller) throw new Error("only the host can change the computer players");
      this.setCpu(+body.seat, body.level);
      return this.view(seat, hand, since);
    }
    if (path === "/api/act") {
      if (this.paused() !== null) throw new Error(`Waiting for ${this.people.get(this.paused()).name} to come back`);
      g.act(seat, +body.action);
      if (me) { me.hand = g.hand_no; me.since = g.state.events.length; }
      this.changed();
      return this.view(seat, hand, since);
    }
    if (path === "/api/step") {
      if (me) { me.hand = hand ?? 0; me.since = since; }
      this.schedule();
      const fresh = () => hand !== g.hand_no || g.state.events.length > since || this.ended;
      if (!fresh()) await this.waitForChange();
      return this.view(seat, hand, since);
    }
    if (path === "/api/next") {
      if (!g.state.done) return this.view(seat, hand, since);
      if (me) me.ready = true;
      const waiting = [...this.people].filter(([, p]) => p.connected && !p.covered && !p.ready);
      if (!waiting.length) {
        for (const [, p] of this.people) p.ready = false;
        g.nextHand();
        this.changed();
      } else this.changed();
      return this.view(seat, hand, since);
    }
    if (path === "/api/hint") {
      if (g.state.done || g.state.current !== seat) throw new Error("not your turn");
      // the network, once it has loaded (the page shows it thinking); greedy if it can't
      const net = await loadHard(), s = g.state;
      if (s.done || s.current !== seat) throw new Error("not your turn");
      const a = net ? bestAction(net, s, seat) : makeAgent("greedy", new Rng())(s, seat);
      const act = actionJson(a);
      act.label = friendlyText(act.label);
      return { action: act, by: net ? "Hard" : "Medium" };
    }
    throw new Error(`unknown request ${path}`);
  }

  // a person's connection came or went
  setConnected(seat, on) {
    const p = this.people.get(seat);
    if (!p) return;
    p.connected = on;
    if (on && p.covered) {                  // back: take the seat from the CPU
      p.covered = false;
      this.game.seats[seat].agent = null;
    }
    this.changed();
  }
  // the host lets a CPU play for someone who left
  cover(seat) {
    const p = this.people.get(seat);
    if (!p || p.connected) return;
    p.covered = true;
    this.game.seats[seat].agent = makeAgent("greedy", new Rng(this.rng.next()));
    this.changed();
  }
  end() { this.ended = true; clearTimeout(this.timer); this.changed(); }
}

// ------------------------------------------------------------------ screens
// `live`: the game can change while it's your turn (the table watches for that)
// onNotice (set by the table): reactions and the table's look, seats renumbered for you
export class LocalBackend {
  constructor(core, seat) {
    this.core = core; this.seat = seat; this.live = true; this.shared = true;
    this.listen = (m) => this.onNotice?.({ ...m, seat: (m.seat - this.seat + core.n) % core.n });
    core.listeners.add(this.listen);
  }
  async call(path, body) { return this.core.request(this.seat, path, body); }
}

export class SoloBackend {
  // you against CPUs; "/api/new" deals a new game with other CPUs
  constructor(cpus = ["Medium", "Easy", "Medium"], name = "You") { this.name = name; this.newGame(cpus); }
  newGame(cpus) {
    cpus = cpus.map(c => cpuLevel(c).name);
    const seats = nameCpus([{ name: this.name, kind: "person" }, ...cpus.map(c => ({ name: c, kind: cpuLevel(c).kind }))]);
    const skin = this.core ? this.core.skin : savedSkin();
    if (this.core) this.core.end();
    this.core = new GameCore(seats, { mode: "solo", skin });
    this.core.listeners.add((m) => this.onNotice?.(m));      // you're seat 0
    this.shared = true;
    this.cpus = cpus;
  }
  async call(path, body) {
    if (path === "/api/roster")
      return { players: CPU_KINDS.map(k => ({ name: k.name, kind: k.kind, about: k.about })), default: DEFAULT_CPU,
               seats: this.core.cpus().map(c => c.level) };
    if (path === "/api/new") {
      const cpus = body.cpus || [];
      if (cpus.length < 2 || cpus.length > 5) throw new Error("pick 2 to 5 CPU players");
      this.newGame(cpus);
      return this.core.request(0, "/api/state", {});
    }
    return this.core.request(0, path, body);
  }
}

export class RemoteBackend {
  constructor(guest, seat) {
    this.guest = guest; this.seat = seat; this.live = true; this.shared = true;
    guest.onNotice = (m) => this.onNotice?.({ ...m, seat: (m.seat - this.seat + m.n) % m.n });
  }
  call(path, body) { return this.guest.request(path, body); }
}

// ------------------------------------------------------------------ rooms (PeerJS)
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ";          // no I, L, O: easy to read aloud
export const newCode = () => [...Array(4)].map(() => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join("");
export const cleanCode = (s) => (s || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
const peerId = (code) => `gostop-family-${code}`;
const Peer = () => window.Peer;

export function token() {
  let t = localStorage.getItem("gs-token");
  if (!t) { t = Math.random().toString(36).slice(2) + Date.now().toString(36); localStorage.setItem("gs-token", t); }
  return t;
}

// The host: opens the room, keeps the lobby, then runs the game.
export class Host {
  constructor({ name, onLobby, onError, onGameChange }) {
    this.name = name;
    this.onLobby = onLobby; this.onError = onError; this.onGameChange = onGameChange;
    this.seats = [{ name, kind: "person", token: token(), host: true }];
    this.stakes = { amount: 0, unit: "" };
    this.conns = new Map();         // token -> DataConnection
    this.core = null;
    this.seatOf = new Map();        // token -> game seat, once started
  }

  open(code = newCode()) {
    return new Promise((resolve, reject) => {
      this.code = code;
      const peer = this.peer = new (Peer())(peerId(code), { debug: 0 });
      peer.on("open", () => resolve(code));
      peer.on("error", (e) => {
        if (e.type === "unavailable-id") { peer.destroy(); this.open().then(resolve, reject); }
        else if (this.code && peer.open) this.onError?.(e);
        else reject(e);
      });
      peer.on("disconnected", () => { if (!peer.destroyed) setTimeout(() => peer.reconnect(), 1000); });
      peer.on("connection", (conn) => this.accept(conn));
      clearInterval(this.beat);
      this.beat = setInterval(() => {
        const now = Date.now();
        for (const [tok, c] of this.conns) {
          if (now - (c._seen || now) > SILENT) { this.dropped(tok, c); c.close(); }
          else if (c.open) c.send({ t: "ping" });
        }
      }, PING);
    });
  }
  dropped(tok, conn) {
    if (this.conns.get(tok) !== conn) return;
    this.conns.delete(tok);
    if (this.core) { if (this.seatOf.has(tok)) this.core.setConnected(this.seatOf.get(tok), false); }
    else { this.seats = this.seats.filter(s => s.token !== tok); this.lobbyChanged(); }
  }

  accept(conn) {
    let tok = null;
    conn._seen = Date.now();
    conn.on("data", async (msg) => {
      conn._seen = Date.now();
      if (msg.t === "ping") return;
      if (msg.t === "hello") {
        tok = msg.token;
        const name = String(msg.name || "Guest").slice(0, 20);
        if (this.core) {                        // a game is on: only its people may come back
          if (!this.seatOf.has(tok)) { conn.send({ t: "refused", why: "That game has already started." }); setTimeout(() => conn.close(), 500); return; }
          const old = this.conns.get(tok);
          this.conns.set(tok, conn);
          if (old && old !== conn) old.close();
          conn.send({ t: "start", seat: this.seatOf.get(tok) });
          this.core.setConnected(this.seatOf.get(tok), true);
          return;
        }
        const old = this.conns.get(tok);
        this.conns.set(tok, conn);
        if (old && old !== conn) old.close();
        const seat = this.seats.find(s => s.token === tok);
        if (seat) { seat.name = name; seat.connected = true; }
        else if (this.seats.length < 6) this.seats.push({ name, kind: "person", token: tok, connected: true });
        else { conn.send({ t: "refused", why: "The table is full (6 players)." }); return; }
        this.lobbyChanged();
      } else if (msg.t === "call" && !(this.core && this.seatOf.has(tok))) {
        conn.send({ t: "reply", id: msg.id, error: "The game is over" });
      } else if (msg.t === "call") {
        try {
          const view = await this.core.request(this.seatOf.get(tok), msg.path, msg.body);
          conn.send({ t: "reply", id: msg.id, view });
        } catch (e) { conn.send({ t: "reply", id: msg.id, error: String(e.message || e) }); }
      }
    });
    conn.on("close", () => { if (tok) this.dropped(tok, conn); });
  }

  lobby() {
    return { code: this.code, seats: this.seats.map(s => ({ name: s.name, kind: s.kind, host: !!s.host, token: s.token || null })), stakes: this.stakes, started: !!this.core };
  }
  lobbyChanged() {
    const l = this.lobby();
    for (const [, c] of this.conns) c.send({ t: "lobby", lobby: l });
    this.onLobby?.(l);
  }
  // lobby edits (the host's screen calls these)
  addCpu(level = DEFAULT_CPU) {
    if (this.seats.length >= 6) return;
    this.seats.push({ name: "", kind: cpuLevel(level).kind });
    nameCpus(this.seats);
    this.lobbyChanged();
  }
  setCpu(i, level) {
    const s = this.seats[i];
    if (!s || s.kind === "person") return;
    s.kind = cpuLevel(level).kind;
    nameCpus(this.seats);
    this.lobbyChanged();
  }
  remove(i) {
    const s = this.seats[i];
    if (!s || s.host) return;
    if (s.token) { this.conns.get(s.token)?.send({ t: "refused", why: "The host took you off the table." }); this.conns.get(s.token)?.close(); this.conns.delete(s.token); }
    this.seats.splice(i, 1);
    this.lobbyChanged();
  }
  move(i, d) {
    const j = i + d;
    if (j < 0 || j >= this.seats.length) return;
    [this.seats[i], this.seats[j]] = [this.seats[j], this.seats[i]];
    this.lobbyChanged();
  }
  setStakes(amount, unit) { this.stakes = { amount: Math.max(0, +amount || 0), unit: String(unit || "").slice(0, 6) }; this.lobbyChanged(); }

  start() {
    if (this.seats.length < 3 || this.seats.length > 6) throw new Error("3 to 6 players");
    const names = this.seats.map(s => s.name), seen = {};
    const unique = names.map((nm) => { seen[nm] = (seen[nm] || 0) + 1; return names.filter(x => x === nm).length > 1 ? `${nm} ${seen[nm]}` : nm; });
    const seats = this.seats.map((s, i) => ({ ...s, name: unique[i] }));
    this.seatOf = new Map(seats.filter(s => s.token).map(s => [s.token, seats.indexOf(s)]));
    this.core = new GameCore(seats, { mode: "online", stakes: this.stakes.amount ? this.stakes : null,
      onChange: () => this.onGameChange?.(), controller: this.seatOf.get(token()), skin: savedSkin() });
    const n = seats.length;
    this.core.listeners.add((m) => { for (const [tok, c] of this.conns) if (this.seatOf.has(tok) && c.open) c.send({ t: "notice", msg: { ...m, n } }); });
    this.mySeat = 0;
    this.lobbyChanged();
    for (const [tok, c] of this.conns) if (this.seatOf.has(tok)) c.send({ t: "start", seat: this.seatOf.get(tok) });
    return new LocalBackend(this.core, this.seatOf.get(token()));
  }
  // back to the lobby: the game is over for everyone
  endGame() {
    if (!this.core) return;
    this.core.end();
    this.core = null;
    for (const [, c] of this.conns) c.send({ t: "ended" });
    // people who left during the game leave the lobby too
    this.seats = this.seats.filter(s => !s.token || s.host || this.conns.has(s.token));
    this.lobbyChanged();
  }
  close() { clearInterval(this.beat); this.core?.end(); for (const [, c] of this.conns) c.send({ t: "ended", closed: true }); setTimeout(() => this.peer?.destroy(), 300); }
}

// A guest: joins a room by its code; sees the lobby, then plays through RemoteBackend.
export class Guest {
  constructor({ name, code, onLobby, onStart, onEnded, onRefused, onStatus }) {
    Object.assign(this, { name, code, onLobby, onStart, onEnded, onRefused, onStatus });
    this.pending = new Map(); this.nextId = 1; this.closed = false;
  }
  connect() {
    return new Promise((resolve, reject) => {
      const peer = this.peer = this.peer || new (Peer())({ debug: 0 });
      const go = () => {
        const conn = this.conn = peer.connect(peerId(this.code), { reliable: true });
        const timeout = setTimeout(() => reject(new Error("no-host")), 12000);
        conn.on("open", () => {
          clearTimeout(timeout);
          conn.send({ t: "hello", name: this.name, token: token() });
          this.seen = Date.now();
          clearInterval(this.beat);
          this.beat = setInterval(() => {
            if (this.conn !== conn) return;
            if (Date.now() - this.seen > SILENT) { conn.close(); this.lost(); }
            else if (conn.open) conn.send({ t: "ping" });
          }, PING);
          this.onStatus?.("connected");
          resolve();
        });
        conn.on("data", (msg) => { if (this.conn === conn) this.seen = Date.now(); this.receive(msg); });
        conn.on("close", () => { if (this.conn === conn) this.lost(); });
        conn.on("error", () => { if (this.conn === conn) this.lost(); });
      };
      if (peer.open) go(); else peer.once("open", go);
      peer.on("error", (e) => { if (e.type === "peer-unavailable") reject(new Error("no-host")); });
    });
  }
  receive(msg) {
    if (msg.t === "ping") return;
    if (msg.t === "lobby") this.onLobby?.(msg.lobby);
    else if (msg.t === "start") this.onStart?.(new RemoteBackend(this, msg.seat), msg.seat);
    else if (msg.t === "notice") this.onNotice?.(msg.msg);
    else if (msg.t === "ended") {
      for (const [, p] of this.pending) p.reject(new Error("The game is over"));
      this.pending.clear();
      this.onEnded?.(msg.closed);
    }
    else if (msg.t === "refused") { this.closed = true; this.onRefused?.(msg.why); }
    else if (msg.t === "reply") {
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.view);
    }
  }
  request(path, body) {
    return new Promise((resolve, reject) => {
      if (!this.conn || !this.conn.open) { reject(new Error("Lost the connection to the host")); return; }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      this.conn.send({ t: "call", id, path, body });
    });
  }
  // the connection dropped: fail what was asked, then keep trying to come back
  async lost() {
    if (this.closed || this.reconnecting) return;
    this.reconnecting = true;
    for (const [, p] of this.pending) p.reject(new Error("Lost the connection to the host"));
    this.pending.clear();
    this.onStatus?.("lost");
    for (let i = 0; !this.closed && i < 60; i++) {
      await new Promise(r => setTimeout(r, 2000));
      try {
        if (this.peer.disconnected) this.peer.reconnect();
        await this.connect();
        this.reconnecting = false;
        return;
      } catch { /* try again */ }
    }
    this.reconnecting = false;
    this.onStatus?.("gone");
  }
  leave() { this.closed = true; clearInterval(this.beat); this.conn?.close(); setTimeout(() => this.peer?.destroy(), 300); }
}
