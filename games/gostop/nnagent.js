// The "Hard" computer player: the trained Q-network (models/golden_16.pt), run in the
// browser. encode() is a line-for-line port of gostop/encode.py (tests/test_js_nn.py checks
// it against the Python one); the weights come from scripts/export_model.py.
import {
  N_CARDS, MONTH, KIND, BRIGHT, ANIMAL, RIBBON, SAKE_CUP, bestScore, junkCount, saleValue,
  FOLD_PHASE, PLAY_PHASE, CHOOSE_PLAY, CHOOSE_FLIP, GOSTOP, SHODANG, A, shodangChoice,
} from "./engine.js?v=325859181b";

// ------------------------------------------------------------------ the observation
const P_HAND = 0, P_TABLE = 1, P_UNSEEN = 2, P_KNOWN_PILE = 3, P_CAP_ME = 4, P_CAP_O1 = 5, P_CAP_O2 = 6,
  P_REV_O1 = 7, P_REV_O2 = 8, P_PLAYED = 9, P_FLIPPED = 10, P_PPUK = 11, P_STACK = 12;
export const N_PLANES = 13;
const PHASES = [FOLD_PHASE, PLAY_PHASE, CHOOSE_PLAY, CHOOSE_FLIP, GOSTOP];
const PER_PLAYER = 15;
export const N_SCALARS = PHASES.length + 3 + 6 + 7 + 3 * PER_PLAYER + 4;
const N_HISTORY = 5 * N_CARDS + 2 * 12 + 3 * 2;
const N_TURNS = 21;
// then the rules added later (encode.py N_EXTRA), which older networks don't read
const N_EXTRA = 12;
export const OBS_DIM = N_PLANES * N_CARDS + N_SCALARS + N_HISTORY + N_EXTRA;

// (next opponent, the other opponent) in play order, or [null, null] before the fold
function roles(s, seat) {
  if (!s.active.length || !s.active.includes(seat)) return [null, null];
  const i = s.active.indexOf(seat);
  return [s.active[(i + 1) % 3], s.active[(i + 2) % 3]];
}
// seat x's place from the dealer; a 3-player hand is encoded as a 4-player one where the
// player after the dealer folded
function vpos(s, x) {
  const j = s.order.indexOf(x);
  return s.n === 3 && j ? j + 1 : j;
}
function playerFeats(s, x, v, k) {
  const cap = s.captured[x];
  let nb = 0, na = 0, nr = 0;
  for (const c of cap) { const kd = KIND[c]; if (kd === BRIGHT) nb++; else if (kd === ANIMAL) na++; else if (kd === RIBBON) nr++; }
  const f = [bestScore(cap, s.rules) / 10, s.go_count[x] / 3, s.last_go_score[x] / 10,
    s.shakes[x], s.bombs[x], s.ppuks[x] / 3, s.dummy[x] / 2, s.hands[x].length / 7,
    junkCount(cap, false) / 20, cap.includes(SAKE_CUP) ? 1 : 0, nb / 5, na / 9, nr / 10,
    x === s.dealer ? 1 : 0, 1];
  for (let i = 0; i < PER_PLAYER; i++) v[k + i] = f[i];
}

export function encode(s, seat) {
  const v = new Float32Array(OBS_DIM);
  const plane = (p, cards) => { for (const c of cards) v[p * N_CARDS + c] = 1; };
  const [o1, o2] = roles(s, seat);
  const hand = s.hands[seat];
  plane(P_HAND, hand);
  const table = s.visibleTable();
  plane(P_TABLE, table);
  const seen = new Set([...hand, ...table, ...s.known_in_pile]);
  for (let x = 0; x < s.n; x++) {
    for (const c of s.captured[x]) seen.add(c);
    if (x !== seat) for (const c of s.revealed[x]) seen.add(c);
  }
  if (s.phase === CHOOSE_PLAY) {
    plane(P_PLAYED, [s._played]); seen.add(s._played);
  } else if (s.phase === CHOOSE_FLIP) {
    plane(P_FLIPPED, [s._flipped]); seen.add(s._flipped);
    if (s._played !== null) plane(P_PLAYED, [s._played]);
  }
  for (let c = 0; c < N_CARDS; c++) if (!seen.has(c)) v[P_UNSEEN * N_CARDS + c] = 1;
  plane(P_KNOWN_PILE, s.known_in_pile);
  plane(P_CAP_ME, s.captured[seat]);
  if (o1 !== null) {
    plane(P_CAP_O1, s.captured[o1]); plane(P_CAP_O2, s.captured[o2]);
    plane(P_REV_O1, s.revealed[o1]); plane(P_REV_O2, s.revealed[o2]);
  }
  for (const c of table) {
    const m = MONTH[c] - 1;
    if (s.ppuk_owner.has(m)) v[P_PPUK * N_CARDS + c] = 1;
    else if (s.deal_stacks.has(m)) v[P_STACK * N_CARDS + c] = 1;
  }

  let k = N_PLANES * N_CARDS;
  if (PHASES.includes(s.phase)) v[k + PHASES.indexOf(s.phase)] = 1;   // answering a shodang: in the extra part
  k += PHASES.length;
  v[k + Math.max(s.n, 4) - 4] = 1; k += 3;
  v[k + vpos(s, seat)] = 1; k += 6;

  // the fold-phase picture
  const need = Math.max(s.n, 4) - 3, phantom = s.n === 3 ? 1 : 0;
  const decided = s.phase === FOLD_PHASE ? s.order.slice(1, s.order.length - s._undecided.length) : [];
  const folded = decided.filter(x => s.folders.includes(x)).length, stayed = decided.length - folded;
  const afterMe = s.phase === FOLD_PHASE && s._undecided.includes(seat) ? s._undecided.length - 1 : 0;
  let sales = 0; for (const x of s.sales.values()) sales += x;
  const fold = [need / 3, folded / 3, stayed / 3, afterMe / 5,
    s.phase === FOLD_PHASE ? saleValue(hand, s.rules) / 10 : 0, sales / 10, (s.folders.length + phantom) / 3];
  for (let i = 0; i < 7; i++) v[k + i] = fold[i];
  k += 7;

  playerFeats(s, seat, v, k); k += PER_PLAYER;
  if (o1 !== null) { playerFeats(s, o1, v, k); playerFeats(s, o2, v, k + PER_PLAYER); }
  k += 2 * PER_PLAYER;

  const tail = [s.pile.length / 21, s.nagari_bonus / 3, s.phase === GOSTOP ? s._pending_score / 10 : 0,
    (hand.length + s.dummy[seat]) / 7];
  for (let i = 0; i < 4; i++) v[k + i] = tail[i];
  k += 4;

  const none = new Map();
  for (const d of [s.played_at[seat], o1 !== null ? s.played_at[o1] : none, o1 !== null ? s.played_at[o2] : none,
    s.flipped_at, s.captured_at]) {
    for (const [c, t] of d) v[k + c] = t / N_TURNS;
    k += N_CARDS;
  }
  if (o1 !== null) {
    for (const x of [o1, o2]) { for (let m = 0; m < 12; m++) v[k + m] = s.passed_at[x][m] / N_TURNS; k += 12; }
    for (const x of [seat, o1, o2]) { v[k] = s.chose_stay.has(x) ? 1 : 0; v[k + 1] = vpos(s, x) / 5; k += 2; }
  } else k += 30;

  if (o1 !== null) {
    const who = [seat, o1, o2];
    if (s.phase === SHODANG) { v[k] = 1; v[k + 1 + who.indexOf(s._proposer)] = 1; }
    if (s.phase === GOSTOP) { v[k + 4] = s._pending_with / 10; v[k + 5] = s._bonus.length / 4; }
    who.forEach((x, j) => { v[k + 6 + j] = s.free_go[x] ? 1 : 0; v[k + 9 + j] = s.shodangs[x] ? 1 : 0; });
  }
  k += N_EXTRA;
  if (k !== OBS_DIM) throw new Error("encode: wrong length");
  return v;
}

// ------------------------------------------------------------------ the network
// y = layer(x) for one exported layer: a linear layer (8-bit weights, one scale per group),
// or a LayerNorm followed by ReLU
function runLayer(L, x) {
  if (L.type === "linear") {
    const y = new Float64Array(L.out), ip = L.in_padded, g = L.group, ng = ip / g, n = Math.min(x.length, ip);
    for (let o = 0; o < L.out; o++) {
      const row = o * ip, srow = o * ng;
      let acc = 0;
      for (let gi = 0; gi < ng; gi++) {
        const j0 = gi * g, j1 = Math.min(j0 + g, n), w0 = row;
        let part = 0;
        for (let j = j0; j < j1; j++) part += L.W[w0 + j] * x[j];
        acc += part * L.S[srow + gi];
      }
      y[o] = acc + L.B[o];
    }
    return y;
  }
  const n = L.n, y = new Float64Array(n);
  let mean = 0; for (let i = 0; i < n; i++) mean += x[i]; mean /= n;
  let vr = 0; for (let i = 0; i < n; i++) { const d = x[i] - mean; vr += d * d; } vr /= n;
  const inv = 1 / Math.sqrt(vr + L.eps);
  for (let i = 0; i < n; i++) { const t = (x[i] - mean) * inv * L.W[i] + L.B[i]; y[i] = t > 0 ? t : 0; }
  return y;
}
const runAll = (layers, x) => { for (const L of layers) x = runLayer(L, x); return x; };
const addTo = (x, y) => { for (let i = 0; i < x.length; i++) x[i] += y[i]; return x; };

export class QNet {
  // buf: the bytes of a file from scripts/export_model.py: a plain network, or a
  // month-shaped one (nn.SharedNet, "arch": "shared")
  constructor(buf) {
    const dv = new DataView(buf);
    if (String.fromCharCode(...new Uint8Array(buf, 0, 4)) !== "GSNN") throw new Error("not a GSNN file");
    const hlen = dv.getUint32(4, true);
    this.header = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, hlen)));
    const base = 8 + hlen;
    const load = L => L.type === "linear" ? {
      ...L, W: new Int8Array(buf, base + L.w, L.out * L.in_padded),
      S: new Float32Array(buf, base + L.s, L.out * L.in_padded / L.group), B: new Float32Array(buf, base + L.b, L.out),
    } : { ...L, W: new Float32Array(buf, base + L.w, L.n), B: new Float32Array(buf, base + L.b, L.n) };
    this.shared = this.header.arch === "shared";
    if (this.shared) {
      this.parts = {};
      for (const [k, v] of Object.entries(this.header.parts)) this.parts[k] = v.map(load);
    } else this.layers = this.header.layers.map(load);
    this.obsDim = this.header.obs_dim;
    this.actions = this.header.actions;    // A.OLD_N for networks trained before shodang
  }
  forward(obs) {
    const x = Float64Array.from(obs.subarray(0, this.obsDim));
    return this.shared ? this.sharedForward(x) : runAll(this.layers, x);
  }
  // nn.SharedNet.forward (docs/shared-net-in-the-browser.md): each month's cards are read and
  // scored by the same layers; the wide layers in between see all twelve months
  sharedForward(x) {
    const P = this.parts, a = N_PLANES * N_CARDS, b = a + N_SCALARS, c = b + 5 * N_CARDS;
    const other = new Float64Array(b - a + x.length - (c + 24));
    other.set(x.subarray(a, b)); other.set(x.subarray(c + 24), b - a);
    const o = runAll(P.other, other);
    const h = [];
    for (let m = 0; m < 12; m++) {
      const f = new Float64Array(4 * (N_PLANES + 5) + 2);
      let k = 0;
      for (let p = 0; p < N_PLANES; p++) for (let j = 0; j < 4; j++) f[k++] = x[p * N_CARDS + 4 * m + j];
      for (let p = 0; p < 5; p++) for (let j = 0; j < 4; j++) f[k++] = x[b + p * N_CARDS + 4 * m + j];
      f[k++] = x[c + m]; f[k++] = x[c + 12 + m];
      const hm = addTo(runLayer(P.read[m], f), o);
      h.push(addTo(hm, runAll(P.reader, hm)));
    }
    const u = o.length, all = new Float64Array(13 * u);
    h.forEach((hm, m) => all.set(hm, m * u)); all.set(o, 12 * u);
    const g = runAll(P.body, all), ctx = runAll(P.context, g), q = runAll(P.head, g);
    for (let m = 0; m < 12; m++) {
      const t = runLayer(P.month_out[m], runAll(P.scorer, addTo(runAll(P.from_month, h[m]), ctx)));
      for (let j = 0; j < 4; j++) {
        q[m * 4 + j] += t[j]; q[48 + m * 4 + j] += t[4 + j]; q[109 + m * 4 + j] += t[9 + j];
      }
      q[96 + m] += t[8];
    }
    return q;
  }
}

// ------------------------------------------------------------------ the player
let net = null, loading = null;
export const hardReady = () => !!net;
// fetch the weights once (about 5 MB); every Hard player shares them
export function loadHard(url = new URL("./models/hard.bin?v=325859181b", import.meta.url)) {
  if (!loading) loading = fetch(url).then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); })
    .then(b => { net = new QNet(b); return net; })
    .catch(e => { loading = null; console.warn("couldn't load the Hard player:", e); return null; });
  return loading;
}
// the action with the highest Q (ties: the lowest action id, as numpy's argmax). A network
// trained before shodang leaves those decisions to the rule of thumb (nn.py nn_agent).
export function bestAction(model, s, seat) {
  let legal = [...s.legalActions()].sort((a, b) => a - b);
  if (legal.length === 1) return legal[0];
  if (model.actions < A.N) {
    const sh = shodangChoice(s, seat);
    if (sh !== null) return sh;
    legal = legal.filter(a => a < model.actions);
    if (legal.length === 1) return legal[0];
  }
  const q = model.forward(encode(s, seat));
  let best = legal[0];
  for (const a of legal) if (q[a] > q[best]) best = a;
  return best;
}
// plays as the network once it has loaded, and as `fallback` until then
export function hardAgent(fallback) {
  loadHard();
  return (s, seat) => net ? bestAction(net, s, seat) : fallback(s, seat);
}
