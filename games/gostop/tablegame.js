// A game of several hands and the view the table page draws: a port of TableGame in
// gostop/table.py (with Game from gostop/server.py), so the page can run with no server.
// Views can be made for any seat; rotateView then renumbers the seats so the viewer is 0.

import { hardAgent } from "./nnagent.js?v=b7ded611ae";
import {
  A, ANIMAL, BIRDS, BLUE, BRIGHT, CHOOSE_FLIP, CHOOSE_PLAY, DONE, DOUBLE, FOLD_PHASE, GOSTOP, JUNK, KIND,
  MONTH, NAME, PLAIN, PLAY_PHASE, RAIN_BRIGHT, RED, RIBBON, RIBBON_SET, Rng, SAKE_CUP, SHODANG, SHORT, Session,
  bestScore, breakdown, cardValue, describe, explained, goPointsAndMultiplier, greedyAgent, junkCount, randomAgent,
} from "./engine.js?v=b7ded611ae";

// the picture for each card (server.py card_image: some exist only as PNG)
const IMG = ["Hwatu_January_Hikari.svg", "Hwatu_January_Tanzaku.svg", "Hwatu_January_Kasu_1.svg", "Hwatu_January_Kasu_2.svg", "Hwatu_February_Tane.svg", "Hwatu_February_Tanzaku.svg", "Hwatu_February_Kasu_1.svg", "Hwatu_February_Kasu_2.svg", "Hwatu_March_Hikari.svg", "Hwatu_March_Tanzaku.svg", "Hwatu_March_Kasu_1.svg", "Hwatu_March_Kasu_2.svg", "Hwatu_April_Tane.svg", "Hwatu_April_Tanzaku.svg", "Hwatu_April_Kasu_1.svg", "Hwatu_April_Kasu_2.svg", "Hwatu_May_Tane.svg", "Hwatu_May_Tanzaku.svg", "Hwatu_May_Kasu_1.svg", "Hwatu_May_Kasu_2.svg", "Hwatu_June_Tane.svg", "Hwatu_June_Tanzaku.svg", "Hwatu_June_Kasu_1.svg", "Hwatu_June_Kasu_2.svg", "Hwatu_July_Tane.svg", "Hwatu_July_Tanzaku.png", "Hwatu_July_Kasu_1.svg", "Hwatu_July_Kasu_2.svg", "Hwatu_August_Hikari.png", "Hwatu_August_Tane.png", "Hwatu_August_Kasu_1.svg", "Hwatu_August_Kasu_2.svg", "Hwatu_September_Tane.svg", "Hwatu_September_Tanzaku.png", "Hwatu_September_Kasu_1.svg", "Hwatu_September_Kasu_2.svg", "Hwatu_October_Tane.svg", "Hwatu_October_Tanzaku.png", "Hwatu_October_Kasu_1.svg", "Hwatu_October_Kasu_2.svg", "Hwatu_November_Hikari.png", "Hwatu_November_Kasu_2.svg", "Hwatu_November_Kasu_1.svg", "Hwatu_November_Kasu_3.svg", "Hwatu_December_Hikari.png", "Hwatu_December_Tane.svg", "Hwatu_December_Tanzaku.svg", "Hwatu_December_Kasu.svg"];

const PHASES = { [FOLD_PHASE]: "fold", [PLAY_PHASE]: "play", [CHOOSE_PLAY]: "choose_play", [CHOOSE_FLIP]: "choose_flip", [GOSTOP]: "gostop", [DONE]: "done", [SHODANG]: "shodang" };
const KIND_KEY = { [BRIGHT]: "bright", [ANIMAL]: "animal", [RIBBON]: "ribbon", [JUNK]: "junk", [DOUBLE]: "junk" };
const SET_KEY = { [RED]: "red", [BLUE]: "blue", [PLAIN]: "plain" };
const sorted = (xs) => [...xs].sort((a, b) => a - b);

function friendly(c) {
  const w = NAME[c].split(" ");
  const month = w[0];
  let rest = w.length > 2 ? w.slice(2).join(" ") : "";
  if (KIND[c] === JUNK) rest = "junk";
  return `${month} ${rest}`;
}
export const FRIENDLY = Object.fromEntries(SHORT.map((s, c) => [s, friendly(c)]));
const SHORT_RE = new RegExp("\\b(" + [...SHORT].sort((a, b) => b.length - a.length).join("|") + ")\\b", "g");
export const friendlyText = (s) => s.replace(SHORT_RE, (_, k) => FRIENDLY[k]);

export function cardJson(c) {
  return {
    id: c, month: MONTH[c], kind: KIND_KEY[KIND[c]], short: SHORT[c], name: NAME[c], img: "cards/" + IMG[c],
    double: KIND[c] === DOUBLE, set: KIND[c] === RIBBON ? (SET_KEY[RIBBON_SET[c]] ?? null) : null,
    bird: BIRDS.has(c), rain: c === RAIN_BRIGHT, sake: c === SAKE_CUP,
  };
}
const card = (c) => ({ ...cardJson(c), value: cardValue(c) });

export function actionJson(a) {
  const d = { id: a, label: describe(a) };
  if (a < A.SHAKE) Object.assign(d, { type: "play", card: a - A.PLAY });
  else if (a < A.BOMB) Object.assign(d, { type: "shake", card: a - A.SHAKE });
  else if (a < A.FLIP_ONLY) Object.assign(d, { type: "bomb", month: a - A.BOMB + 1 });
  else if (a === A.FLIP_ONLY) Object.assign(d, { type: "flip" });
  else if (a < A.GO) Object.assign(d, { type: "capture", card: a - A.CAPTURE });
  else Object.assign(d, { type: { [A.GO]: "go", [A.STOP]: "stop", [A.FOLD]: "fold", [A.STAY]: "stay",
    [A.SHODANG]: "shodang", [A.ACCEPT]: "accept", [A.DECLINE]: "decline" }[a] });
  return d;
}

export function piles(cards, rules) {
  const a = breakdown(cards, false, rules), b = breakdown(cards, true, rules);
  const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);
  const asJunk = cards.includes(SAKE_CUP) && sum(b) > sum(a);
  const bd = asJunk ? b : a;
  const out = {};
  for (const [key, kinds] of [["bright", [BRIGHT]], ["animal", [ANIMAL]], ["ribbon", [RIBBON]], ["junk", [JUNK, DOUBLE]]]) {
    const cs = cards.filter(c => kinds.includes(KIND[c]) && !(c === SAKE_CUP && asJunk));
    if (key === "junk" && asJunk) cs.push(SAKE_CUP);
    out[key] = { cards: sorted(cs).map(card), count: cs.length, points: 0, notes: [] };
  }
  out.bright.points = bd.brights || 0;
  out.animal.points = (bd.animals || 0) + (bd.godori || 0);
  out.ribbon.points = ["ribbons", "red ribbons", "blue ribbons", "plain ribbons"].reduce((t, k) => t + (bd[k] || 0), 0);
  out.junk.points = bd.junk || 0;
  out.junk.count = junkCount(cards, asJunk);
  out.animal.goal = 5; out.ribbon.goal = 5; out.junk.goal = 10; out.bright.goal = 3;
  if ("godori" in bd) out.animal.notes.push("godori");
  for (const k of ["red", "blue", "plain"]) if (`${k} ribbons` in bd) out.ribbon.notes.push(`${k} set`);
  if (asJunk) out.junk.notes.push("sake cup as 2");
  return out;
}

// "You plays" -> "You play" (server.py Game._you)
function you(line) {
  line = line.replace(/\bYou is\b/g, "You are").replace(/\bYou has\b/g, "You have").replace(/\bYou holds\b/g, "You hold");
  return line.replace(/\bYou (\w+?)(es|s)\b/g, (_, w, e) =>
    "You " + w + (e === "es" && !/(ch|sh|ss|x)$/.test(w) ? "e" : ""));
}

export function makeAgent(kind, rng) {
  if (kind === "hard") return hardAgent(greedyAgent(rng));      // greedy until the network has loaded
  if (kind === "greedy") return greedyAgent(rng);
  return randomAgent(rng);
}

// seats: [{name, kind, agent}] in seat order; agent null for a person
export class TableGame {
  // dealer: who deals first (random when not given); handRng: an rng for the first hand (tests)
  constructor({ seats, seed = null, rules = undefined, dealer = null, handRng = null }) {
    this.n = seats.length;
    this.seats = seats;
    this.names = seats.map(s => s.name);
    this.kinds = seats.map(s => s.kind);
    this.rng = new Rng(seed ?? undefined);
    const first = this.rng.randrange(this.n);
    this.session = new Session({ n: this.n, rules, seed: this.rng.next(), dealer: dealer ?? first, record: true });
    this.hand_no = 0;
    this.history = [];
    this.deal(handRng);
  }

  deal(rng = null) {
    this.state = this.session.newHand(rng);
    this.hand_no++;
    this.finished = false;
    this.afterChange();
  }

  afterChange() {
    if (this.state.done && !this.finished) {
      this.finished = true;
      this.session.finish(this.state);
      this.history.push({ hand: this.hand_no, outcome: this.state.outcome, payouts: [...this.state.payouts] });
    }
  }

  isPerson(seat) { return !this.seats[seat].agent; }
  waitingFor() { return this.state.done ? null : this.state.current; }

  act(seat, a) {
    if (this.state.done || this.state.current !== seat) throw new Error("not your turn");
    this.state.apply(a);
    this.afterChange();
  }

  // one CPU decision; false when it's a person's turn
  step() {
    const s = this.state;
    if (s.done || this.isPerson(s.current)) return false;
    s.apply(this.seats[s.current].agent(s, s.current));
    this.afterChange();
    return true;
  }

  nextHand(rng = null) { if (this.state.done) this.deal(rng); }

  // what `me` sees, seats as in the game (gostop/table.py table_view)
  view(me, handNo, since) {
    const s = this.state, o = s.observe(me), r = s.rules;
    const fresh = handNo !== this.hand_no;
    const events = fresh ? [...s.events] : s.events.slice(since);
    const players = [];
    for (let seat = 0; seat < this.n; seat++) {
      const status = s.folders.includes(seat) ? "folded" : s.active.includes(seat) ? "active" : "deciding";
      players.push({
        seat, name: seat === me ? "You" : this.names[seat], kind: seat === me ? "you" : this.kinds[seat],
        dealer: seat === s.dealer, status, forced: s.forced_folders.includes(seat), sale: s.sales.get(seat) || 0,
        hand_size: o.hand_sizes[seat], dummy: s.dummy[seat],
        revealed: sorted(o.revealed[seat]).map(card),
        piles: piles(s.captured[seat], r), score: bestScore(s.captured[seat], r),
        go_count: s.go_count[seat], shakes: s.shakes[seat], bombs: s.bombs[seat], ppuks: s.ppuks[seat],
        total: this.session.totals[seat], hand_payout: s.payouts[seat],
        free_go: s.free_go[seat], shodang: s.shodangs[seat],
      });
    }
    let pending = {};
    if (s.phase === CHOOSE_PLAY || s.phase === CHOOSE_FLIP)
      pending = { card: card(s.phase === CHOOSE_PLAY ? s._played : s._flipped), choices: s.legalActions().map(a => a - 109) };
    const stacks = {};
    if (s.phase === CHOOSE_FLIP && s._played !== null && s._target !== null) stacks[String(s._played)] = s._target;
    const result = s.done ? this.result() : null;
    const junkPts = Object.fromEntries(players.map(p => [p.seat, p.piles.junk.points]));
    for (const p of players) {
      const x = p.seat, j = p.piles.junk.count;
      p.pibak_danger = s.active.includes(x) && r.pibak_min <= j && j <= r.pibak_max && s.active.some(y => y !== x && junkPts[y]);
      p.declare_at = s.go_count[x] === 0 || s.free_go[x] ? r.threshold : s.last_go_score[x] + 1;
    }
    const names = players.map(p => p.name);
    const log = s.log.filter(line => s.table_shown || !line.startsWith("deal:"))
      .map(line => you(friendlyText(line).replace(/seat (\d)/g, (_, d) => names[+d])));
    const yourTurn = !s.done && s.current === me;
    const ppukOwner = {};
    for (const [m, x] of s.ppuk_owner) ppukOwner[String(m + 1)] = x;
    return {
      hand_no: this.hand_no, fresh, n: this.n, events, event_count: s.events.length,
      phase: PHASES[s.phase], current: s.current, dealer: s.dealer, nagari_bonus: s.nagari_bonus,
      order: [...s.order], active: [...s.active],
      hand: sorted(o.hand).map(card), table: o.table.map(card),
      table_face_down: s.table_shown ? 0 : s.table.length, pile_size: o.pile_size,
      ppuk_months: sorted([...s.ppuk_owner.keys()].map(m => m + 1)), stacks, ppuk_owner: ppukOwner,
      log: log.slice(-60), players, pending, pending_score: s.phase === GOSTOP ? s._pending_score : 0,
      pending_with: s.phase === GOSTOP ? s._pending_with : 0, bonus_cards: s.phase === GOSTOP ? s._bonus.length : 0,
      proposer: s.phase === SHODANG ? s._proposer : null, last_round: s.table_shown && o.pile_size <= 3,
      legal: yourTurn ? s.legalActions().map(actionJson) : [], your_turn: yourTurn, result,
      history: this.history.slice(-30), threshold: r.threshold,
    };
  }

  result() {
    const s = this.state;
    const winners = s.winners.length ? s.winners : (s.winner !== null ? [s.winner] : []);
    const fp = s.final_points || {};
    const out = {
      outcome: s.outcome, winners, payouts: [...s.payouts], points: fp.points ?? null, mult: fp.mult ?? null,
      pibak: fp.pibak ? [...fp.pibak].filter(([, v]) => v).map(([x]) => x) : [],
      go_bak: fp.go_bak ?? null, lines: [], owed: {},
      sales: Object.fromEntries([...s.sales].filter(([, v]) => v).map(([x, v]) => [String(x), v])),
    };
    if (fp.breakdown && winners.length) {
      const w = winners[0], r = s.rules;
      const lines = Object.entries(explained(s.captured[w], fp.sake_as_junk || false, r));
      const [goPts, goMult] = goPointsAndMultiplier(s.go_count[w], r);
      if (goPts) lines.push([`Go ×${s.go_count[w]}`, goPts]);
      if (s.nagari_bonus) lines.push(["nagari bonus", s.nagari_bonus]);
      const mults = [];
      if (goMult > 1) mults.push([`${s.go_count[w]} Go`, goMult]);
      if (s.shakes[w]) mults.push([s.shakes[w] === 1 ? "shake" : `${s.shakes[w]} shakes`, r.shake_multiplier ** s.shakes[w]]);
      if (s.bombs[w]) mults.push([s.bombs[w] === 1 ? "bomb" : `${s.bombs[w]} bombs`, r.shake_multiplier ** s.bombs[w]]);
      Object.assign(out, { lines, mults, owed: Object.fromEntries([...fp.owed].map(([k, v]) => [String(k), v])) });
    }
    return out;
  }
}

// Renumber the seats in a view so `me` is seat 0 (the page always draws itself at seat 0).
// Seat numbers appear as fields named seat/to/current/dealer/winner(s)/go_bak, in seat lists
// (order, active, pibak), as per-seat arrays (players, payouts) and as keys (owed, sales,
// ppuk_owner values).
export function rotateView(v, me) {
  if (!me) return v;
  const n = v.n, R = (x) => (x === null || x === undefined ? x : (x - me + n) % n);
  const rot = (arr) => arr.map((_, i) => arr[(i + me) % n]);       // per-seat array
  const ev = (e) => {
    const o = { ...e };
    for (const k of ["seat", "to"]) if (k in o) o[k] = R(o[k]);
    if (o.active) o.active = o.active.map(R);
    if (o.pibak) o.pibak = o.pibak.map(R);
    if ("go_bak" in o) o.go_bak = R(o.go_bak);
    if (o.payouts) o.payouts = rot(o.payouts);
    return o;
  };
  const keys = (obj) => Object.fromEntries(Object.entries(obj).map(([k, x]) => [String(R(+k)), x]));
  const out = {
    ...v, events: v.events.map(ev), current: R(v.current), dealer: R(v.dealer), proposer: R(v.proposer),
    order: v.order.map(R), active: v.active.map(R),
    players: rot(v.players).map(p => ({ ...p, seat: R(p.seat) })),
    ppuk_owner: Object.fromEntries(Object.entries(v.ppuk_owner).map(([m, x]) => [m, R(x)])),
    history: v.history.map(h => ({ ...h, payouts: rot(h.payouts) })),
  };
  if (v.result) {
    const r = v.result;
    out.result = { ...r, winners: r.winners.map(R), payouts: rot(r.payouts), pibak: r.pibak.map(R),
      go_bak: R(r.go_bak), owed: keys(r.owed), sales: keys(r.sales) };
  }
  return out;
}
