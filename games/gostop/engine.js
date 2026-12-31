// The Go-Stop rules in JavaScript, for playing in the browser with no server.
// A line-for-line port of gostop/cards.py, rules.py, scoring.py, actions.py, game.py,
// session.py and bots.py; tests/test_js_engine.py replays Python hands through it and
// checks that every legal move, event, log line, payout and view comes out the same.

// ------------------------------------------------------------------ cards (cards.py)
export const BRIGHT = 0, ANIMAL = 1, RIBBON = 2, JUNK = 3, DOUBLE = 4;
export const NO_SET = 0, RED = 1, BLUE = 2, PLAIN = 3;
const KIND_LETTER = ["B", "A", "R", "j", "J"];
export const MONTH_NAMES = [
  "Jan pine", "Feb plum", "Mar cherry", "Apr wisteria", "May iris", "Jun peony",
  "Jul bush clover", "Aug pampas", "Sep chrysanthemum", "Oct maple",
  "Nov paulownia", "Dec rain",
];
const LAYOUT = [
  [[BRIGHT, 0, "crane"], [RIBBON, RED, "red poem ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[ANIMAL, 0, "warbler"], [RIBBON, RED, "red poem ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[BRIGHT, 0, "curtain"], [RIBBON, RED, "red poem ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[ANIMAL, 0, "cuckoo"], [RIBBON, PLAIN, "plain ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[ANIMAL, 0, "bridge"], [RIBBON, PLAIN, "plain ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[ANIMAL, 0, "butterflies"], [RIBBON, BLUE, "blue ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[ANIMAL, 0, "boar"], [RIBBON, PLAIN, "plain ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[BRIGHT, 0, "moon"], [ANIMAL, 0, "geese"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[ANIMAL, 0, "sake cup"], [RIBBON, BLUE, "blue ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[ANIMAL, 0, "deer"], [RIBBON, BLUE, "blue ribbon"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[BRIGHT, 0, "paulownia"], [DOUBLE, 0, "double junk"], [JUNK, 0, ""], [JUNK, 0, ""]],
  [[BRIGHT, 0, "rain man"], [ANIMAL, 0, "swallow"], [RIBBON, NO_SET, "rain ribbon"], [DOUBLE, 0, "double junk"]],
];
export const N_CARDS = 48;
export const MONTH = [], KIND = [], RIBBON_SET = [], NAME = [], SHORT = [];
LAYOUT.forEach((cards, i) => {
  const m = i + 1;
  let junkN = 0;
  for (const [kind, set, label] of cards) {
    MONTH.push(m); KIND.push(kind); RIBBON_SET.push(set);
    if (kind === JUNK) {
      junkN++;
      NAME.push(`${MONTH_NAMES[m - 1]} junk ${junkN}`);
      SHORT.push(`${m}j${junkN}`);
    } else {
      NAME.push(`${MONTH_NAMES[m - 1]} ${label}`);
      SHORT.push(`${m}${KIND_LETTER[kind]}`);
    }
  }
});
export function cardOf(month, kind, n = 1) {
  let found = 0;
  for (let c = 4 * (month - 1); c < 4 * month; c++) if (KIND[c] === kind && ++found === n) return c;
  throw new Error(`no card month=${month} kind=${kind} n=${n}`);
}
export const RAIN_BRIGHT = cardOf(12, BRIGHT);
export const SAKE_CUP = cardOf(9, ANIMAL);
export const BIRDS = new Set([cardOf(2, ANIMAL), cardOf(4, ANIMAL), cardOf(8, ANIMAL)]);
const range48 = [...Array(N_CARDS).keys()];
export const RED_SET = new Set(range48.filter(c => RIBBON_SET[c] === RED));
export const BLUE_SET = new Set(range48.filter(c => RIBBON_SET[c] === BLUE));
export const PLAIN_SET = new Set(range48.filter(c => RIBBON_SET[c] === PLAIN));
const equivalentCapture = (a, b) => KIND[a] === JUNK && KIND[b] === JUNK;
const subset = (s, cs) => [...s].every(x => cs.has(x));

// ------------------------------------------------------------------ rules (rules.py)
export const FAMILY = Object.freeze({
  threshold: 3, go_double_from: 3, force_stop_without_turns: true, go_unbeaten_wins: false,
  shake_multiplier: 2, pibak_min: 1, pibak_max: 5, go_bak: true,
  last_round_bonus: false, allow_shodang: true, free_declare_after_auto_go: true, self_ppuk_steal: 1, ppuk_steal: 1, deal_stack_steal: 1,
  bomb_dummy_turns: 2, allow_bomb: true, allow_shake: true,
  chongtong_points: 3, three_ppuk_points: 3, instant_win_ppuks: 3,
  sell_on_forced_fold: true,
  junk_for_points: 10, animals_for_points: 5, ribbons_for_points: 5,
});

// ------------------------------------------------------------------ actions (actions.py)
export const A = { PLAY: 0, SHAKE: 48, BOMB: 96, FLIP_ONLY: 108, CAPTURE: 109, GO: 157, STOP: 158, FOLD: 159, STAY: 160,
  SHODANG: 161, ACCEPT: 162, DECLINE: 163, N: 164, OLD_N: 161 };
export function describe(a) {
  if (a < A.SHAKE) return `play ${SHORT[a]}`;
  if (a < A.BOMB) return `play ${SHORT[a - A.SHAKE]} and shake`;
  if (a < A.FLIP_ONLY) return `bomb ${MONTH_NAMES[a - A.BOMB]}`;
  if (a === A.FLIP_ONLY) return "flip only";
  if (a < A.GO) return `capture ${SHORT[a - A.CAPTURE]}`;
  return { [A.GO]: "Go", [A.STOP]: "Stop", [A.FOLD]: "fold", [A.STAY]: "stay in", [A.SHODANG]: "propose shodang",
    [A.ACCEPT]: "accept the shodang", [A.DECLINE]: "decline the shodang" }[a];
}

// ------------------------------------------------------------------ scoring (scoring.py)
export function junkCount(cards, sakeAsJunk) {
  let n = 0;
  for (const c of cards) {
    const k = KIND[c];
    if (k === JUNK) n += 1;
    else if (k === DOUBLE) n += 2;
    else if (c === SAKE_CUP && sakeAsJunk) n += 2;
  }
  return n;
}
export function breakdown(cards, sakeAsJunk = false, rules = FAMILY, brightsPerCard = false) {
  cards = [...cards];
  const cs = new Set(cards);
  const nb = cards.filter(c => KIND[c] === BRIGHT).length;
  const animals = cards.filter(c => KIND[c] === ANIMAL && !(c === SAKE_CUP && sakeAsJunk)).length;
  const ribbons = cards.filter(c => KIND[c] === RIBBON).length;
  const junk = junkCount(cards, sakeAsJunk);
  const out = {};
  if (brightsPerCard) { if (nb) out.brights = nb; }
  else if (nb >= 3) out.brights = nb === 3 ? (cs.has(RAIN_BRIGHT) ? 2 : 3) : nb === 4 ? 4 : 15;
  if (subset(BIRDS, cs)) out.godori = 5;
  if (animals >= rules.animals_for_points) out.animals = animals - rules.animals_for_points + 1;
  if (subset(RED_SET, cs)) out["red ribbons"] = 3;
  if (subset(BLUE_SET, cs)) out["blue ribbons"] = 3;
  if (subset(PLAIN_SET, cs)) out["plain ribbons"] = 3;
  if (ribbons >= rules.ribbons_for_points) out.ribbons = ribbons - rules.ribbons_for_points + 1;
  if (junk >= rules.junk_for_points) out.junk = junk - rules.junk_for_points + 1;
  return out;
}
const sumv = (o) => Object.values(o).reduce((a, b) => a + b, 0);
export function explained(cards, sakeAsJunk = false, rules = FAMILY) {
  cards = [...cards];
  const sake = cards.includes(SAKE_CUP);
  const out = {};
  for (const [cat, pts] of Object.entries(breakdown(cards, sakeAsJunk, rules))) {
    let label = cat;
    if (cat === "brights") {
      const nb = cards.filter(c => KIND[c] === BRIGHT).length;
      label = `brights (${nb}${nb === 3 && cards.includes(RAIN_BRIGHT) ? ", with rain man" : ""})`;
    } else if (cat === "animals") {
      const n = cards.filter(c => KIND[c] === ANIMAL && !(c === SAKE_CUP && sakeAsJunk)).length;
      label = `animals (${n}${sake && !sakeAsJunk ? ", with sake cup" : ""})`;
    } else if (cat === "ribbons") {
      label = `ribbons (${cards.filter(c => KIND[c] === RIBBON).length})`;
    } else if (cat === "junk") {
      const n = junkCount(cards, sakeAsJunk);
      const doubles = cards.filter(c => KIND[c] === DOUBLE).length;
      const notes = (doubles ? [`${doubles} double${doubles > 1 ? "s" : ""}`] : []).concat(sakeAsJunk ? ["sake cup as 2"] : []);
      label = `junk (${n}${notes.length ? ": " + notes.join(", ") : ""})`;
    }
    out[label] = pts;
  }
  return out;
}
export const baseScore = (cards, sakeAsJunk = false, rules = FAMILY) => sumv(breakdown(cards, sakeAsJunk, rules));
export function bestScore(cards, rules = FAMILY) {
  let s = baseScore(cards, false, rules);
  if (cards.includes(SAKE_CUP)) s = Math.max(s, baseScore(cards, true, rules));
  return s;
}
export function saleValue(hand, rules = FAMILY) {
  let v = sumv(breakdown(hand, false, rules, true));
  if (hand.includes(SAKE_CUP)) v = Math.max(v, sumv(breakdown(hand, true, rules, true)));
  return v;
}
export function saleCards(hand, rules = FAMILY) {
  let bestV = -1, bestFlag = false;
  for (const flag of hand.includes(SAKE_CUP) ? [false, true] : [false]) {
    const v = sumv(breakdown(hand, flag, rules, true));
    if (v > bestV) { bestV = v; bestFlag = flag; }
  }
  const bd = breakdown(hand, bestFlag, rules, true);
  const cs = new Set(hand);
  const shown = new Set();
  const add = (it) => { for (const x of it) shown.add(x); };
  for (const cat of Object.keys(bd)) {
    if (cat === "brights") add([...cs].filter(c => KIND[c] === BRIGHT));
    else if (cat === "godori") add(BIRDS);
    else if (cat === "red ribbons") add(RED_SET);
    else if (cat === "blue ribbons") add(BLUE_SET);
    else if (cat === "plain ribbons") add(PLAIN_SET);
    else if (cat === "animals") add([...cs].filter(c => KIND[c] === ANIMAL && !(c === SAKE_CUP && bestFlag)));
    else if (cat === "ribbons") add([...cs].filter(c => KIND[c] === RIBBON));
    else if (cat === "junk") add([...cs].filter(c => KIND[c] === JUNK || KIND[c] === DOUBLE || (c === SAKE_CUP && bestFlag)));
  }
  return [...shown].sort((a, b) => a - b);
}
export function goPointsAndMultiplier(goCount, rules = FAMILY) {
  let mult = 1;
  if (goCount >= rules.go_double_from) mult = 2 ** (goCount - rules.go_double_from + 1);
  return [goCount, mult];
}

// ------------------------------------------------------------------ random numbers
// A small seedable generator (sfc32). It doesn't match Python's: the tests feed the
// engine the shuffles Python made instead.
export class Rng {
  constructor(seed = (Math.random() * 2 ** 32) >>> 0) {
    this.a = 0x9e3779b9; this.b = 0x243f6a88; this.c = 0xb7e15162; this.d = seed >>> 0;
    for (let i = 0; i < 15; i++) this.next();
  }
  next() {                         // a uint32
    let { a, b, c, d } = this;
    const t = (((a + b) >>> 0) + d) >>> 0;
    d = (d + 1) >>> 0; a = b ^ (b >>> 9); b = (c + (c << 3)) >>> 0;
    c = ((c << 21) | (c >>> 11)) >>> 0; c = (c + t) >>> 0;
    Object.assign(this, { a, b, c, d });
    return t;
  }
  random() { return this.next() / 2 ** 32; }
  randrange(n) { return Math.floor(this.random() * n); }
  choice(xs) { return xs[this.randrange(xs.length)]; }
  shuffle(xs) {
    for (let i = xs.length - 1; i > 0; i--) { const j = this.randrange(i + 1); [xs[i], xs[j]] = [xs[j], xs[i]]; }
  }
}

// ------------------------------------------------------------------ one hand (game.py)
export const FOLD_PHASE = 0, PLAY_PHASE = 1, CHOOSE_PLAY = 2, CHOOSE_FLIP = 3, GOSTOP = 4, DONE = 5, SHODANG = 6;
export const PHASE_NAMES = ["fold", "play", "choose capture (played card)", "choose capture (flipped card)", "go/stop", "done", "answer a shodang"];
export const NAGARI = "nagari", STOP_WIN = "stop", GO_WIN = "go, unbeaten", CHONGTONG = "chongtong", THREE_PPUK = "three ppuk";
export const SHODANG_NAGARI = "shodang";
const _m = (c) => MONTH[c] - 1;
const removeOne = (xs, x) => { const i = xs.indexOf(x); if (i < 0) throw new Error(`${x} not in list`); xs.splice(i, 1); };
const sorted = (xs) => [...xs].sort((a, b) => a - b);
const fmt = (cards) => "[" + [...cards].map(c => SHORT[c]).join(" ") + "]";

export class HandState {
  constructor({ rules = FAMILY, rng = null, dealer = 0, nagariBonus = 0, record = false, n = 4 } = {}) {
    if (!(n >= 3 && n <= 6)) throw new Error("3 to 6 players");
    this.n = n; this.rules = rules; this.rng = rng || new Rng(); this.dealer = dealer;
    this.nagari_bonus = nagariBonus; this.record = record;
    this.log = []; this.events = [];
    this.order = [...Array(n).keys()].map(i => (dealer + i) % n);
    const per = (f) => [...Array(n)].map(f);
    this.hands = per(() => []); this.table = []; this.pile = [];
    this.captured = per(() => []);
    this.dummy = per(() => 0); this.shakes = per(() => 0); this.bombs = per(() => 0); this.ppuks = per(() => 0);
    this.go_count = per(() => 0); this.last_go_score = per(() => 0); this.go_order = [];
    this.free_go = per(() => false); this.shodangs = per(() => false);
    this.turns_taken = per(() => 0);
    this.revealed = per(() => new Set());
    this.known_in_pile = new Set();
    this.ppuk_owner = new Map();       // month -> seat
    this.deal_stacks = new Set();
    this.folders = []; this.forced_folders = []; this.sales = new Map();
    this._undecided = this.order.slice(1);
    this.active = []; this.phase = FOLD_PHASE; this.current = this.order[1];
    this.turn = 0;
    this.played_at = per(() => new Map()); this.flipped_at = new Map(); this.captured_at = new Map();
    this.passed_at = per(() => Array(12).fill(0));
    this.chose_stay = new Set();
    this.payouts = per(() => 0); this.winner = null; this.winners = []; this.outcome = null; this.final_points = null;
    this._played = null; this._t_count = 0; this._target = null; this._flipped = null; this._steals = 0; this._pending_score = 0;
    this._pending_with = 0; this._bonus = []; this._answer = []; this._proposer = null;
  }

  // ---------------------------------------------------------------- setup
  deal() {
    let deck, table, months;
    const k = 7 * this.n;
    for (;;) {
      deck = range48.slice();
      this.rng.shuffle(deck);
      table = deck.slice(k, k + 6);
      months = Array(12).fill(0);
      for (const c of table) months[_m(c)]++;
      if (Math.max(...months) < 4) break;
      this._log("redeal: all four cards of a month on the table");
    }
    for (let i = 0; i < this.n; i++) this.hands[this.order[i]] = sorted(deck.slice(7 * i, 7 * i + 7));
    this.table = table;
    this.pile = deck.slice(k + 6);
    this.deal_stacks = new Set([...Array(12).keys()].filter(m => months[m] === 3));
    this._log(`deal: dealer is seat ${this.dealer}; table ${fmt(this.table)}`);
    this._checkChongtong();
    if (!this.done) this._advanceFold();
    return this;
  }

  _checkChongtong() {
    const winners = [];
    for (const seat of this.order) {
      const months = Array(12).fill(0);
      for (const c of this.hands[seat]) months[_m(c)]++;
      const m4 = months.indexOf(4);
      if (m4 >= 0) {
        this._log(`seat ${seat} holds all four of month ${m4 + 1}: chongtong`);
        this._ev("chongtong", { seat, cards: this.hands[seat].filter(c => _m(c) === m4) });
        winners.push(seat);
      }
    }
    if (!winners.length) return;
    for (const w of winners) for (let o = 0; o < this.n; o++) if (!winners.includes(o)) this._pay(o, w, this.rules.chongtong_points);
    this._end(winners[0], CHONGTONG);
    this.winners = winners;
  }

  _advanceFold() {
    const need = this.n - 3, und = this._undecided;
    if (und.length && this.folders.length === need) und.length = 0;
    if (und.length && und.length === need - this.folders.length) {
      for (const x of und) { this.folders.push(x); this.forced_folders.push(x); }
      und.length = 0;
    }
    if (und.length) { this.current = und[0]; return; }
    this._finishFolds();
  }

  _finishFolds() {
    this.active = this.order.filter(x => !this.folders.includes(x));
    for (const f of this.folders) {
      const hand = this.hands[f];
      if (this.forced_folders.includes(f) && this.rules.sell_on_forced_fold) {
        const v = saleValue(hand, this.rules);
        if (v) {
          const shown = saleCards(hand, this.rules);
          for (const c of shown) this.known_in_pile.add(c);
          this.sales.set(f, v);
          for (const p of this.active) this._pay(p, f, v);
          this._log(`seat ${f} is forced to fold and sells ${fmt(shown)} for ${v} from each player`);
          this._ev("sale", { seat: f, cards: [...shown], value: v });
        } else this._log(`seat ${f} is forced to fold (nothing to sell)`);
      }
      this.pile.push(...hand);
      this.hands[f] = [];
    }
    this.rng.shuffle(this.pile);
    this.phase = PLAY_PHASE;
    this.current = this.order[0];
    this._ev("reveal", { table: [...this.table], active: [...this.active] });
  }

  get sale() { let s = 0; for (const v of this.sales.values()) s += v; return s; }
  get done() { return this.phase === DONE; }

  legalActions() {
    const ph = this.phase;
    if (ph === FOLD_PHASE) return [A.FOLD, A.STAY];
    if (ph === GOSTOP) return [A.GO, A.STOP];
    if (ph === SHODANG) return [A.ACCEPT, A.DECLINE];
    if (ph === CHOOSE_PLAY) return this._candidates(_m(this._played)).map(c => A.CAPTURE + c);
    if (ph === CHOOSE_FLIP) return this._candidates(_m(this._flipped)).map(c => A.CAPTURE + c);
    if (ph === PLAY_PHASE) {
      const p = this.current, hand = this.hands[p];
      const acts = hand.map(c => A.PLAY + c);
      const months = Array(12).fill(0);
      for (const c of hand) months[_m(c)]++;
      const tm = this._tableMonths();
      for (let m = 0; m < 12; m++) {
        if (months[m] === 3) {
          if (tm[m] === 0 && this.rules.allow_shake) acts.push(...hand.filter(c => _m(c) === m).map(c => A.SHAKE + c));
          else if (tm[m] === 1 && this.rules.allow_bomb) acts.push(A.BOMB + m);
        }
      }
      if (this.dummy[p]) acts.push(A.FLIP_ONLY);
      if (hand.length === 2 && !this.shodangs[p] && this.rules.allow_shodang) acts.push(A.SHODANG);
      return acts;
    }
    return [];
  }

  apply(a) {
    if (!this.legalActions().includes(a)) throw new Error(`illegal action ${describe(a)} in phase ${PHASE_NAMES[this.phase]}`);
    const p = this.current, ph = this.phase;
    if (ph === FOLD_PHASE) {
      this._undecided.shift();
      if (a === A.FOLD) { this.folders.push(p); this._log(`seat ${p} folds`); this._ev("fold", { seat: p }); }
      else { this.chose_stay.add(p); this._log(`seat ${p} stays in`); this._ev("stay", { seat: p }); }
      this._advanceFold();
    } else if (ph === PLAY_PHASE && a === A.SHODANG) {
      this._propose(p);
    } else if (ph === SHODANG) {
      this._answerShodang(p, a === A.ACCEPT);
    } else if (ph === PLAY_PHASE) {
      this._startTurn();
      this._notePassed(p, a);
      if (a === A.FLIP_ONLY) {
        this.dummy[p]--;
        this._log(`seat ${p} uses a dummy turn`);
        this._ev("flip_only", { seat: p });
        this._flip();
      } else if (a >= A.BOMB) this._bomb(p, a - A.BOMB);
      else {
        const shake = a >= A.SHAKE;
        this._play(p, a - (shake ? A.SHAKE : A.PLAY), shake);
      }
    } else if (ph === CHOOSE_PLAY) {
      this._target = a - A.CAPTURE;
      this._ev("choose", { seat: p, card: this._played, target: this._target });
      this._flip();
    } else if (ph === CHOOSE_FLIP) {
      const t = a - A.CAPTURE;
      this._ev("choose", { seat: p, card: this._flipped, target: t });
      this._capture(p, [this._flipped, t]);
      this._finishTurn();
    } else if (ph === GOSTOP) {
      if (a === A.GO) {
        this._declareGo(p, this._pending_with);
        this._takeBonus(p);
        this._advance();
      } else {
        this._log(`seat ${p} declares Stop at ${this._pending_score} points` + (this._bonus.length ? " and leaves the bonus junk" : ""));
        this._ev("stop", { seat: p, score: this._pending_score, forgo: this._bonus.length });
        this._bonus = [];
        this._settleWin(p, STOP_WIN);
      }
    }
  }

  _declareGo(p, score, auto = false) {
    this.go_count[p]++;
    this.last_go_score[p] = score;
    this.go_order.push(p);
    this._log(`seat ${p} declares Go #${this.go_count[p]} at ${score} points` + (auto ? " (automatic: only the bonus junk reaches it)" : ""));
    this._ev("go", { seat: p, count: this.go_count[p], score, auto });
  }

  // ---------------------------------------------------------------- shodang (§4.4)
  _propose(p) {
    this.shodangs[p] = true;
    for (const c of this.hands[p]) this.revealed[p].add(c);
    const i = this.active.indexOf(p);
    this._proposer = p;
    this._answer = [this.active[(i + 1) % 3], this.active[(i + 2) % 3]];
    this._log(`seat ${p} proposes a shodang, showing ${fmt(this.hands[p])}`);
    this._ev("shodang", { seat: p, cards: [...this.hands[p]] });
    this.phase = SHODANG;
    this.current = this._answer[0];
  }

  _answerShodang(x, accept) {
    this._answer.shift();
    this._log(`seat ${x} ${accept ? "accepts" : "declines"} the shodang`);
    this._ev(accept ? "accept" : "decline", { seat: x });
    if (accept && this._answer.length) { this.current = this._answer[0]; return; }
    const p = this._proposer;
    this._proposer = null; this._answer = [];
    if (accept) {
      this._log("nagari: both accepted the shodang");
      this._ev("nagari", { why: "shodang" });
      this._end(null, SHODANG_NAGARI);
      return;
    }
    this.phase = PLAY_PHASE;
    this.current = p;
  }

  // ---------------------------------------------------------------- the turn
  _startTurn() { this._played = null; this._t_count = 0; this._target = null; this._flipped = null; this._steals = 0; }

  _notePassed(p, a) {
    this.turn++;
    let mine = null;
    if (a !== A.FLIP_ONLY) mine = a >= A.BOMB ? a - A.BOMB : _m(a % A.SHAKE);
    this._tableMonths().forEach((k, m) => { if (k && m !== mine) this.passed_at[p][m] = this.turn; });
  }

  _play(p, c, shake) {
    removeOne(this.hands[p], c);
    this.played_at[p].set(c, this.turn);
    this.revealed[p].delete(c);
    const m = _m(c);
    if (shake) {
      this.shakes[p]++;
      for (const x of this.hands[p]) if (_m(x) === m) this.revealed[p].add(x);
      this._log(`seat ${p} shakes month ${m + 1}`);
      const cs = new Set([c, ...[...this.revealed[p]].filter(x => x >= 4 * m && x < 4 * m + 4)]);
      this._ev("shake", { seat: p, cards: sorted(cs) });
    }
    const T = this.table.filter(x => _m(x) === m);
    this._played = c;
    this._t_count = T.length;
    this._log(`seat ${p} plays ${SHORT[c]}`);
    this._ev("play", { seat: p, card: c, matches: [...T] });
    if (T.length === 2) {
      if (equivalentCapture(T[0], T[1])) this._target = T[0];
      else { this.phase = CHOOSE_PLAY; return; }
    } else if (T.length === 1) this._target = T[0];
    this._flip();
  }

  _bomb(p, m) {
    const mine = this.hands[p].filter(x => _m(x) === m);
    for (const x of mine) { removeOne(this.hands[p], x); this.played_at[p].set(x, this.turn); this.revealed[p].delete(x); }
    const t = this.table.filter(x => _m(x) === m);
    this.bombs[p]++;
    this.dummy[p] += this.rules.bomb_dummy_turns;
    this._log(`seat ${p} bombs month ${m + 1} with ${fmt(mine)}`);
    this._ev("bomb", { seat: p, cards: [...mine], target: t.length ? t[0] : null });
    this._capture(p, mine.concat(t));
    this._steals++;
    this._flip();
  }

  _flip() {
    const p = this.current;
    const f = this.pile.pop();
    this.known_in_pile.delete(f);
    this._flipped = f;
    this.flipped_at.set(f, this.turn);
    const mf = _m(f);
    this._log(`seat ${p} flips ${SHORT[f]}`);
    this._ev("flip", { seat: p, card: f, matches: this.table.filter(x => _m(x) === mf) });
    const c = this._played;
    if (c !== null && mf === _m(c)) {
      const m = mf;
      const T = this.table.filter(x => _m(x) === m);
      if (this._t_count === 0) {
        this._log("jjok (kiss)");
        this._ev("jjok", { seat: p });
        this._capture(p, [c, f]);
        this._steals++;
      } else if (this._t_count === 1) {
        this._log(`ppuk: month ${m + 1} stays on the table`);
        this._ev("ppuk", { seat: p, month: m + 1 });
        this.table.push(c, f);
        this.ppuk_owner.set(m, p);
        this.deal_stacks.delete(m);
        this.ppuks[p]++;
        if (this.ppuks[p] >= this.rules.instant_win_ppuks) {
          this._log(`seat ${p} has ${this.ppuks[p]} ppuks: instant win`);
          this._ev("three_ppuk", { seat: p });
          for (const o of this.active) if (o !== p) this._pay(o, p, this.rules.three_ppuk_points);
          this._end(p, THREE_PPUK);
          return;
        }
      } else {
        this._log("ttadak");
        this._ev("ttadak", { seat: p });
        this._capture(p, [c, f, ...T]);
        this._steals++;
      }
      this._finishTurn();
      return;
    }
    if (c !== null) {
      const m = _m(c);
      if (this._t_count === 0) this.table.push(c);
      else if (this._t_count === 1 || this._t_count === 2) this._capture(p, [c, this._target]);
      else this._captureStack(p, c, m);
    }
    const F = this.table.filter(x => _m(x) === mf);
    if (!F.length) this.table.push(f);
    else if (F.length === 1) this._capture(p, [f, F[0]]);
    else if (F.length === 2) {
      if (equivalentCapture(F[0], F[1])) this._capture(p, [f, F[0]]);
      else { this.phase = CHOOSE_FLIP; return; }
    } else this._captureStack(p, f, mf);
    this._finishTurn();
  }

  _captureStack(p, c, m) {
    const stack = this.table.filter(x => _m(x) === m);
    this._capture(p, [c, ...stack]);
    if (this.ppuk_owner.has(m)) {
      const owner = this.ppuk_owner.get(m);
      this.ppuk_owner.delete(m);
      this._log(`seat ${p} captures the ppuk pile of month ${m + 1}`);
      this._ev("steal_pile", { seat: p, month: m + 1, why: "ppuk" });
      this._steals += owner === p ? this.rules.self_ppuk_steal : this.rules.ppuk_steal;
    } else if (this.deal_stacks.has(m)) {
      this.deal_stacks.delete(m);
      this._ev("steal_pile", { seat: p, month: m + 1, why: "dealt stack" });
      this._steals += this.rules.deal_stack_steal;
    }
  }

  _capture(p, cards) {
    for (const x of cards) {
      this.captured_at.set(x, this.turn);
      const i = this.table.indexOf(x);
      if (i >= 0) this.table.splice(i, 1);
    }
    this.captured[p].push(...cards);
    this._log(`seat ${p} captures ${fmt(cards)}`);
    this._ev("capture", { seat: p, cards: [...cards] });
  }

  // each player's 7th turn: the last 3 turns, from when the pile is down to 3 cards (asked after the flip)
  get last_round() { return this.pile.length < 3; }

  _finishTurn() {
    const p = this.current, r = this.rules;
    this.turns_taken[p]++;
    const final = !this.pile.length;
    if (!this.table.length) { this._log("sweep"); this._ev("sweep", { seat: p }); this._steals++; }
    let steals = this._steals;
    this._steals = 0;
    if (steals && this.last_round && !r.last_round_bonus) {
      this._log("last round: no bonus junk"); this._ev("no_bonus", { seat: p }); steals = 0;
    }
    this._bonus = this._planBonus(p, steals);
    this.phase = PLAY_PHASE;
    // §5.2: the score without the bonus junk, and with it
    const free = this.free_go[p];
    this.free_go[p] = false;
    const enough = (s) => s >= r.threshold && (this.go_count[p] === 0 || s > this.last_go_score[p] || free);
    const own = bestScore(this.captured[p], r);
    const withBonus = this._bonus.length ? bestScore(this.captured[p].concat(this._bonus.map(([, c]) => c)), r) : own;
    if (enough(own)) {
      this._pending_score = own; this._pending_with = withBonus;
      const outOfTurns = final || (!this.hands[p].length && !this.dummy[p]);
      if (outOfTurns && r.force_stop_without_turns) {
        this._log(`seat ${p} reaches ${own} points with no turns left: Stop`);
        this._ev("auto_stop", { seat: p, score: own });
        this._bonus = [];
        this._settleWin(p, STOP_WIN);
        return;
      }
      this.phase = GOSTOP;
      return;
    }
    this._takeBonus(p);
    if (enough(withBonus)) {           // only the bonus junk reaches it: automatic Go
      this._declareGo(p, withBonus, true);
      this.free_go[p] = r.free_declare_after_auto_go;
    }
    this._advance();
  }

  // the junk each opponent would give for `steals` bonuses: a single junk if they have one, else a double
  _planBonus(p, steals) {
    const out = [], gone = new Set();
    for (let i = 0; i < steals; i++) {
      for (const o of this.active) {
        if (o === p) continue;
        for (const kind of [JUNK, DOUBLE]) {
          const x = this.captured[o].find(x => KIND[x] === kind && !gone.has(x));
          if (x !== undefined) { gone.add(x); out.push([o, x]); break; }
        }
      }
    }
    return out;
  }

  _takeBonus(p) {
    for (const [o, x] of this._bonus) {
      removeOne(this.captured[o], x);
      this.captured[p].push(x);
      this._log(`seat ${o} gives ${SHORT[x]} to seat ${p}`);
      this._ev("give", { seat: o, to: p, card: x });
    }
    this._bonus = [];
  }

  _advance() {
    this.phase = PLAY_PHASE;
    if (!this.pile.length) {
      if (this.go_order.length && this.rules.go_unbeaten_wins) this._settleWin(this.go_order[this.go_order.length - 1], GO_WIN);
      else { this._log("nagari: the pile ran out without a Stop"); this._ev("nagari", {}); this._end(null, NAGARI); }
      return;
    }
    const i = this.active.indexOf(this.current);
    this.current = this.active[(i + 1) % 3];
  }

  _candidates(m) { return this.table.filter(x => _m(x) === m); }
  _tableMonths() { const ms = Array(12).fill(0); for (const c of this.table) ms[_m(c)]++; return ms; }

  // ---------------------------------------------------------------- settlement
  _settleWin(w, outcome) {
    const r = this.rules;
    const losers = this.active.filter(x => x !== w);
    let best = null;
    for (const flag of this.captured[w].includes(SAKE_CUP) ? [false, true] : [false]) {
      const bd = breakdown(this.captured[w], flag, r);
      const base = sumv(bd);
      const scoredJunk = "junk" in bd;
      const [goPts, goMult] = goPointsAndMultiplier(this.go_count[w], r);
      const points = base + goPts + this.nagari_bonus;
      const mult = goMult * r.shake_multiplier ** (this.shakes[w] + this.bombs[w]);
      const owed = new Map(), pibak = new Map();
      for (const L of losers) {
        const opts = [junkCount(this.captured[L], false)];
        if (this.captured[L].includes(SAKE_CUP)) opts.push(junkCount(this.captured[L], true));
        const pb = scoredJunk && opts.every(j => r.pibak_min <= j && j <= r.pibak_max);
        pibak.set(L, pb);
        owed.set(L, points * mult * (pb ? 2 : 1));
      }
      let total = 0; for (const v of owed.values()) total += v;
      if (best === null || total > best.total) best = { total, flag, bd, points, mult, owed, pibak };
    }
    const { total, flag, bd, points, mult, owed, pibak } = best;
    let payers = new Map(losers.map(L => [L, owed.get(L)]));
    const goLosers = losers.filter(L => this.go_count[L] > 0);
    let gobak = null;
    if (r.go_bak && goLosers.length === 1) {
      gobak = goLosers[0];
      payers = new Map(losers.map(L => [L, L === gobak ? total : 0]));
    }
    for (const [L, amt] of payers) if (amt) this._pay(L, w, amt);
    this.final_points = { breakdown: bd, sake_as_junk: flag, points, mult, owed, pibak, go_bak: gobak };
    const cats = Object.entries(bd).map(([k, v]) => `${k} ${v}`).join(", ");
    const pb = losers.filter(L => pibak.get(L)).map(L => `seat ${L}`);
    this._log(`seat ${w} wins (${outcome}): ${cats}; ${points} points x${mult}`
      + (pb.length ? `; pi-bak on ${pb.join(", ")}` : "")
      + (gobak !== null ? `; go-bak: seat ${gobak} pays for both` : "")
      + "; " + [...payers].filter(([, amt]) => amt).map(([L, amt]) => `seat ${L} pays ${amt}`).join(", "));
    this._ev("win", { seat: w, outcome, breakdown: bd, points, mult, pibak: losers.filter(L => pibak.get(L)), go_bak: gobak, payouts: [...this.payouts] });
    this._end(w, outcome);
  }

  _pay(frm, to, amt) { this.payouts[frm] -= amt; this.payouts[to] += amt; }
  _end(winner, outcome) { this.winner = winner; this.outcome = outcome; this.phase = DONE; }

  // ---------------------------------------------------------------- observing
  get table_shown() { return this.phase !== FOLD_PHASE; }
  visibleTable() { return this.table_shown ? [...this.table] : []; }

  observe(seat) {
    const unseen = new Set(range48);
    for (const c of this.hands[seat]) unseen.delete(c);
    for (const c of this.visibleTable()) unseen.delete(c);
    for (let x = 0; x < this.n; x++) {
      for (const c of this.captured[x]) unseen.delete(c);
      if (x !== seat) for (const c of this.revealed[x]) unseen.delete(c);
    }
    for (const c of this.known_in_pile) unseen.delete(c);
    if (this.phase === CHOOSE_PLAY) unseen.delete(this._played);
    else if (this.phase === CHOOSE_FLIP) unseen.delete(this._flipped);
    return {
      seat, dealer: this.dealer, order: [...this.order], phase: this.phase, current: this.current,
      nagari_bonus: this.nagari_bonus, hand: [...this.hands[seat]], dummy: [...this.dummy],
      table: this.visibleTable(), captured: this.captured.map(c => [...c]),
      revealed: this.revealed.map(r => sorted(r)), known_in_pile: sorted(this.known_in_pile),
      unseen: sorted(unseen), hand_sizes: this.hands.map(h => h.length), pile_size: this.pile.length,
      folders: [...this.folders], forced_folders: [...this.forced_folders], active: [...this.active],
      go_count: [...this.go_count], last_go_score: [...this.last_go_score],
      free_go: [...this.free_go], shodangs: [...this.shodangs],
      proposer: this.phase === SHODANG ? this._proposer : null,
      pending_with: this.phase === GOSTOP ? this._pending_with : null,
      shakes: [...this.shakes], bombs: [...this.bombs], ppuks: [...this.ppuks],
      ppuk_owner: new Map(this.ppuk_owner),
      deal_stacks: this.table_shown ? sorted(this.deal_stacks) : [],
      scores: this.captured.map(c => bestScore(c, this.rules)),
      played: [CHOOSE_PLAY, CHOOSE_FLIP].includes(this.phase) ? this._played : null,
      flipped: this.phase === CHOOSE_FLIP ? this._flipped : null,
      legal: this.current === seat ? this.legalActions() : [],
    };
  }

  allCards() {
    const out = [...this.table, ...this.pile];
    for (let x = 0; x < this.n; x++) out.push(...this.hands[x], ...this.captured[x]);
    if (this.phase === CHOOSE_PLAY) out.push(this._played);
    else if (this.phase === CHOOSE_FLIP) out.push(this._flipped);
    return out;
  }

  _log(msg) { if (this.record) this.log.push(msg); }
  _ev(kind, data) { if (this.record) this.events.push({ kind, ...data }); }
}

// ------------------------------------------------------------------ a session (session.py)
export class Session {
  constructor({ n, rules = FAMILY, seed = null, dealer = 0, record = false }) {
    this.n = n; this.rules = rules; this.rng = new Rng(seed ?? undefined);
    this.dealer = dealer; this.nagari_bonus = 0; this.totals = Array(n).fill(0);
    this.hands_played = 0; this.record = record;
  }
  newHand(rng = null) {
    return new HandState({ rules: this.rules, rng: rng || new Rng(this.rng.next()), dealer: this.dealer,
      nagariBonus: this.nagari_bonus, record: this.record, n: this.n }).deal();
  }
  finish(s) {
    for (let i = 0; i < this.n; i++) this.totals[i] += s.payouts[i];
    if (s.winner === null) this.nagari_bonus++;
    else {
      if (s.winners.length <= 1) this.dealer = s.winner;
      this.nagari_bonus = 0;
    }
    this.hands_played++;
  }
}

// ------------------------------------------------------------------ CPU players (bots.py)
export function cardValue(c) {
  const k = KIND[c];
  if (k === BRIGHT) return c === RAIN_BRIGHT ? 4.0 : 6.0;
  if (BIRDS.has(c)) return 4.0;
  if (c === SAKE_CUP) return 3.0;
  if (k === ANIMAL) return 2.0;
  if (k === RIBBON) return RIBBON_SET[c] === NO_SET ? 1.5 : 3.0;
  if (k === DOUBLE) return 2.0;
  return 1.0;
}
export const STAY_THRESHOLD = 15.5;
export const handStrength = (s, seat) => s.hands[seat].reduce((t, c) => t + cardValue(c), 0);

// how many more points seat x needs before it may declare Go or Stop
export function pointsNeeded(s, x) {
  const at = s.go_count[x] === 0 || s.free_go[x] ? s.rules.threshold : s.last_go_score[x] + 1;
  return Math.max(at, s.rules.threshold) - bestScore(s.captured[x], s.rules);
}
// bots.shodang_choice: propose when both opponents are a point away from declaring and you
// are further off; accept unless you are a point away and the other opponent isn't.
// null: no shodang decision.
export function shodangChoice(s, seat) {
  if (s.phase === SHODANG) {
    const other = s.active.find(x => x !== seat && x !== s._proposer);
    return pointsNeeded(s, seat) <= 1 && pointsNeeded(s, other) >= 2 ? A.DECLINE : A.ACCEPT;
  }
  if (s.legalActions().includes(A.SHODANG)) {
    if (s.active.filter(x => x !== seat).every(x => pointsNeeded(s, x) <= 1) && pointsNeeded(s, seat) >= 2) return A.SHODANG;
  }
  return null;
}

export function randomAgent(rng = new Rng()) {
  return (s) => rng.choice(s.legalActions());
}

export function greedyAgent(rng = new Rng(), stayThreshold = STAY_THRESHOLD) {
  return (s, seat) => {
    const legal = s.legalActions();
    if (legal.length === 1) return legal[0];
    const ph = s.phase;
    if (ph === FOLD_PHASE) return handStrength(s, seat) >= stayThreshold ? A.STAY : A.FOLD;
    if (ph === GOSTOP) return A.STOP;
    const sh = shodangChoice(s, seat);
    if (sh !== null) return sh;
    if (ph === CHOOSE_PLAY || ph === CHOOSE_FLIP) {
      let best = legal[0];
      for (const a of legal) if (cardValue(a - A.CAPTURE) > cardValue(best - A.CAPTURE)) best = a;
      return best;
    }
    const bombs = legal.filter(a => a >= A.BOMB && a < A.FLIP_ONLY);
    if (bombs.length) return bombs[0];
    let best = null, bestV = null;
    for (const a of legal) {
      if (a >= A.SHAKE) continue;
      const c = a - A.PLAY;
      const matches = s.table.filter(t => _m(t) === _m(c));
      let v;
      if (matches.length === 3) v = cardValue(c) + matches.reduce((t, x) => t + cardValue(x), 0) + 2;
      else if (matches.length) v = cardValue(c) + Math.max(...matches.map(cardValue));
      else v = -cardValue(c);
      v += rng.random() * 0.01;
      if (bestV === null || v > bestV) { best = a; bestV = v; }
    }
    if (legal.includes(A.FLIP_ONLY) && bestV !== null && bestV < 0) return A.FLIP_ONLY;
    if (best !== null && legal.includes(A.SHAKE + (best - A.PLAY))) return A.SHAKE + (best - A.PLAY);
    return best !== null ? best : rng.choice(legal);
  };
}
