// The table: cards in a tilted 3D scene, moved by the engine's events. The game itself is
// behind a backend: the Python server (gostop/table.py), or the engine in this browser or
// the host's (online.js). startTable() opens the table on one.
import { sfx, unlock, sound, setSound } from "./audio.js?v=325859181b";
import { confetti, sparks, shake, motion, setReduced } from "./fx.js?v=325859181b";
import { SKIN_PARTS, DEFAULT_SKIN, readSkin, savedSkin, saveSkin } from "./skins.js?v=325859181b";
import { cardJson } from "./tablegame.js?v=325859181b";
import { MONTH_NAMES } from "./engine.js?v=325859181b";

// ------------------------------------------------------------------ geometry (world units)
// Two tables: a wide one, and a deep one for phones held upright.
const CW = 70, CH = 114;
const GEOS = {
  wide: {
    W: 1600, H: 1000, CX: 800, CY: 455, RING: { rx: 335, ry: 200 }, ring: [760, 470],
    content: { l: 50, r: 1550, t: 25 },             // what must show; the felt may run off
    hand: { y: 975, spread: 82, width: 560 },
    mine: { plate: { x: 335, y: 975 }, w: 150, s: 0.72,
            piles: [{ x: 255, y: 860 }, { x: 420, y: 860 }, { x: 1180, y: 860 }, { x: 1345, y: 860 }] },
    top: { plateY: 70, pilesY: 150, step: 114, w: 106, s: 0.5 },
    side: { dx: 62, dy: [-20, 70], plateDy: -100, w: 112, s: 0.5,
            // turned to face the player (turnedSide); the window is relative to the zone
            rot: { margin: 24, top: -60, bot: 250, gap: 22, cgap: 12, maxCards: 3.4, junkRows: 3, plateDy: -100, plateDx: 40 } },
    zones: {
      1: [["top", 800]],
      2: [["side", 1420, 430], ["side", 180, 430]],
      3: [["side", 1420, 470], ["top", 800], ["side", 180, 470]],
      4: [["side", 1420, 480], ["top", 1040], ["top", 560], ["side", 180, 480]],
      5: [["side", 1420, 610], ["side", 1320, 280], ["top", 800], ["side", 280, 280], ["side", 180, 610]],
    },
  },
  deep: {
    W: 1000, H: 1500, CX: 500, CY: 660, RING: { rx: 235, ry: 285 }, ring: [540, 650],
    content: { l: 15, r: 985, t: 25 },
    hand: { y: 1440, spread: 84, width: 600 },
    mine: { plate: { x: 150, y: 1320 }, w: 200, s: 0.66,
            piles: [{ x: 140, y: 1180 }, { x: 380, y: 1180 }, { x: 620, y: 1180 }, { x: 860, y: 1180 }] },
    top: { plateY: 70, pilesY: 160, step: 106, w: 98, s: 0.46 },
    side: { dx: 50, dy: [-20, 74], plateDy: -104, w: 92, s: 0.44 },
    zones: {
      1: [["top", 500]],
      2: [["side", 880, 620], ["side", 120, 620]],
      3: [["side", 880, 660], ["top", 500], ["side", 120, 660]],
      4: [["side", 880, 680], ["top", 735], ["top", 265], ["side", 120, 680]],
      5: [["side", 880, 880], ["side", 880, 470], ["top", 500], ["side", 120, 470], ["side", 120, 880]],
    },
  },
};
// Card sizes ("look"): table cards, your hand, the piles (yours and the others'), how far
// apart the table cards sit, and the camera angle it suggests. Each look can move things
// in each geometry to make room.
const LOOKS = {
  small: { table: 1, hand: 1.16, opp: 1, mine: 1, ring: 1, tilt: 46 },
  medium: { table: 1.3, hand: 1.42, opp: 1.4, mine: 1.2, ring: 1.12, tilt: 40,
    wide: { top: { plateY: 50, pilesY: 150 },
            side: { dy: [-30, 95], plateDy: -125, rot: { top: -110, bot: 230, plateDy: -150, plateDx: 50 } },
            mine: { piles: [{ x: 205, y: 845 }, { x: 420, y: 845 }, { x: 1180, y: 845 }, { x: 1395, y: 845 }] },
            zones: { 2: [["side", 1430, 430], ["side", 170, 430]], 3: [["side", 1430, 480], ["top", 800], ["side", 170, 480]],
                     4: [["side", 1440, 500], ["top", 1080], ["top", 520], ["side", 160, 500]],
                     5: [["side", 1445, 640], ["side", 1300, 270], ["top", 800], ["side", 300, 270], ["side", 155, 640]] } },
    deep: { top: { pilesY: 175 }, side: { col: [-60, 75, 210, 345], plateDy: -170, plateDx: 40, w: 120 },
            zones: { 2: [["side", 900, 470], ["side", 100, 470]], 3: [["side", 900, 470], ["top", 500], ["side", 100, 470]],
                     4: [["side", 900, 520], ["top", 735], ["top", 265], ["side", 100, 520]],
                     5: [["side", 900, 720], ["side", 900, 330], ["top", 500], ["side", 100, 330], ["side", 100, 720]] },
            mine: { piles: [{ x: 130, y: 1160 }, { x: 375, y: 1160 }, { x: 625, y: 1160 }, { x: 870, y: 1160 }] } } },
  large: { table: 1.4, hand: 1.8, opp: 2.4, mine: 1.45, ring: 0.88, ringY: 0.95, tilt: 32,
    wide: { top: { plateY: 20, pilesY: 128, step: 95 },
            side: { dx: 60, dy: [-60, 145], plateDy: -180,
                    rot: { margin: 24, top: -270, bot: 195, gap: 24, cgap: 14, maxCards: 3.4, junkRows: 3, plateDy: -315, plateDx: 70 } },
            mine: { plate: { x: 170, y: 990 }, piles: [{ x: 175, y: 830 }, { x: 430, y: 830 }, { x: 1170, y: 830 }, { x: 1425, y: 830 }] },
            zones: { 2: [["side", 1400, 430], ["side", 200, 430]], 3: [["side", 1400, 480], ["top", 800], ["side", 200, 480]],
                     4: [["side", 1410, 510], ["top", 1060], ["top", 540], ["side", 190, 510]],
                     5: [["side", 1450, 610], ["side", 1400, 180], ["top", 800], ["side", 200, 180], ["side", 150, 610]] } },
    deep: { opp: 3.3, uniform: 1.45, packMine: { l: 15, r: 985, y: 1190, maxCards: 2.05, plate: { x: 500, y: 1760 } }, ringK: 0.82, top: { pilesY: 140, step: 60 }, side: { col: [-170, 20, 210, 395], plateDy: -300, plateDx: 15, w: 80,
                    rot: { cols: 1, margin: 20, top: -268, bot: 492, gap: 32, cgap: 0, maxCards: 2.3, junkRows: 3, plateY: 70, plateDx: 15 } },
            zones: { 2: [["side", 905, 520], ["side", 95, 520]], 3: [["side", 895, 562], ["top", 500], ["side", 105, 562]],
                     4: [["side", 895, 600], ["top", 725], ["top", 275], ["side", 105, 600]],
                     5: [["side", 905, 780], ["side", 905, 290], ["top", 500], ["side", 95, 290], ["side", 95, 780]] },
            mine: { plate: { x: 118, y: 1402 }, piles: [{ x: 125, y: 1220 }, { x: 375, y: 1220 }, { x: 625, y: 1220 }, { x: 875, y: 1220 }] } },
    // phones held sideways: on top of "wide". Your hand runs off the bottom (a lifted card
    // rises into full view), so the rest can be drawn bigger.
    short: { opp: 3.3, uniform: 1.85, packSides: true, packMine: { l: 268, r: 1580, y: 875, maxCards: 2.1, plate: { x: 72, y: 900 } }, ringK: 0.8, handCrop: 0.5, fitTop: 2, fitPad: 27, feltX: 190,
             top: { plateY: 15, pilesY: 120, step: 82 },
             side: { dx: 70, dy: [-95, 120], plateDy: -215,
                     rot: { margin: 24, top: -300, bot: 195, gap: 24, cgap: 16, maxCards: 3.2, junkRows: 3, plateDy: -350, plateDx: 110 } },
             mine: { piles: [{ x: 175, y: 880 }, { x: 430, y: 880 }, { x: 1170, y: 880 }, { x: 1425, y: 880 }] },
             zones: { 2: [["side", 1530, 470], ["side", 70, 470]], 3: [["side", 1530, 500], ["top", 800], ["side", 70, 500]],
                      4: [["side", 1535, 520], ["top", 1045], ["top", 555], ["side", 65, 520]] } } },
};
const OLD_LOOK = { normal: "small", larger: "large" };     // names saved by earlier versions
let lookName = new URLSearchParams(location.search).get("look") || localStorage.getItem("gs-look") || "large";
lookName = OLD_LOOK[lookName] || lookName;
if (!LOOKS[lookName]) lookName = "large";
let LOOK = LOOKS[lookName];
let TS = LOOK.table;                            // the table cards' scale
const deckScale = () => Math.min(TS, 1.15);      // the deck stays smaller, out of the cards' way
const merge = (a, b) => {
  if (!b) return a;
  const out = Array.isArray(a) ? [...a] : { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" && !Array.isArray(a[k]) ? merge(a[k], v) : v;
  return out;
};
let G = GEOS.wide, W = G.W, H = G.H, CX = G.CX, CY = G.CY, RING = G.RING;
function setGeometry(deep, short = false) {
  G = merge(deep ? GEOS.deep : GEOS.wide, LOOK[deep ? "deep" : "wide"]);
  if (short && !deep) G = merge(G, LOOK.short);
  TS = G.uniform || LOOK.table;                   // a screen shape may draw every table card one size
  const rk = G.ringK || 1;                        // a look may shrink the ring per screen shape
  G.RING = { rx: G.RING.rx * LOOK.ring * rk, ry: G.RING.ry * (LOOK.ringY || LOOK.ring) * rk };
  G.ring = [G.ring[0] * LOOK.ring, G.ring[1] * LOOK.ring];
  ({ W, H, CX, CY, RING } = G);
  const world = document.querySelector("#world");
  world.style.width = `${W}px`; world.style.height = `${H}px`;
  const r = document.documentElement.style;
  r.setProperty("--ring-w", `${G.ring[0]}px`); r.setProperty("--ring-h", `${G.ring[1]}px`);
  r.setProperty("--ring-y", `${(CY / H) * 100}%`);
  r.setProperty("--felt-x", `${G.feltX || 0}px`);         // a wider felt, past the world's sides
  r.setProperty("--persp", deep ? "2600px" : "1700px");   // a farther eye widens the near edge less
}
const PILES = ["bright", "animal", "ribbon", "junk"];
const PILE_NAME = { bright: "Brights", animal: "Animals", ribbon: "Ribbons", junk: "Junk" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const $ = (s) => document.querySelector(s);
const world = $("#world"), labels = $("#labels"), camera = $("#camera");
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms / pace()));
// fast-forward: once you're out of the hand and only CPUs are playing, everything runs this much faster
const RUSH = 25;
const pace = () => rush ? speed * RUSH : speed;
const month = (id) => (id >> 2) + 1;

let S = null;                 // the last state shown
let speed = 1;
let rush = false, rushSound = null;
let tilt = new URLSearchParams(location.search).get("look") ? LOOK.tilt : +(localStorage.getItem("gs-tilt") || LOOK.tilt);
let busy = false;
let hovering = null;          // {id, options}: a card waiting above two table cards
const cards = new Map();      // card id -> element
const CARD = {};              // card id -> card json

// ------------------------------------------------------------------ poses
// x, y: world position of the card's center; z: height above the felt; rx: stand up;
// rz: turn on the table; ry: 180 = face down; s: scale
const T = (p) => `translate3d(${p.x - CW / 2}px, ${p.y - CH / 2}px, ${p.z || 0}px) rotateX(${p.rx || 0}deg) ` +
  `rotateZ(${p.rz || 0}deg) rotateY(${p.ry || 0}deg) scale(${p.s || 1})`;

// A card off the felt casts a shadow on it, from a light straight above: under the card,
// softer and fainter the higher it is. Not your hand's cards, which stand up in front.
const shadowLayer = el("div", "", ""); shadowLayer.id = "shadows";
world.insertBefore(shadowLayer, world.querySelector("#felt").nextSibling);
const shadowT = (p) => { const z = p.z || 0;
  return `translate3d(${p.x - CW / 2 + z * 0.03}px, ${p.y - CH / 2 + z * 0.05}px, 14px) rotateZ(${p.rz || 0}deg) scale(${(p.s || 1) * (1 + z / 1400)})`; };
// (drawn just over the table's cards, which lie up to ~12 high, so it falls on them too)
const shadowOp = (p) => p.rx ? 0 : Math.max(0, Math.min(0.36, ((p.z || 0) - 24) / 160));
function shadowOf(e, make) {
  if (!e._sh && make) { e._sh = el("div", "shadow3d"); shadowLayer.append(e._sh); }
  return e._sh;
}
const dropCard = (e) => { if (e._sh) e._sh.remove(); e.remove(); };
function setPose(e, p, instant = false) {
  const op = shadowOp(p), sh = shadowOf(e, op > 0);
  if (instant) {
    e.style.transition = "none"; e.style.transform = T(p);
    if (sh) { sh.style.transition = "none"; sh.style.transform = shadowT(p); sh.style.opacity = op; }
    e.offsetWidth; e.style.transition = ""; if (sh) sh.style.transition = "";
  } else { e.style.transform = T(p); if (sh) { sh.style.transform = shadowT(p); sh.style.opacity = op; } }
  e._pose = { ...p };
}
async function animate(e, poses, ms, easing = "cubic-bezier(.2,.8,.25,1)") {
  const frames = poses.map(p => ({ transform: T(p), offset: p.offset }));
  e.style.transition = "none";
  const a = e.animate(frames, { duration: ms / pace(), easing, fill: "forwards" });
  const sh = shadowOf(e, poses.some(p => shadowOp(p) > 0));
  const sa = sh && sh.animate(poses.map(p => ({ transform: shadowT(p), opacity: shadowOp(p), offset: p.offset })),
    { duration: ms / pace(), easing, fill: "forwards" });
  if (sa) a.finished.then(() => sa.cancel(), () => sa.cancel());
  await a.finished;
  setPose(e, poses[poses.length - 1], true);
  a.cancel();
}

function cardEl(c, pose) {
  const d = typeof c === "object" ? c : CARD[c];
  if (d) CARD[d.id] = d;
  const e = el("div", "card3d");
  e.dataset.id = d ? d.id : "";
  const face = el("div", "face");
  if (d) {
    face.innerHTML = `<img src="${d.img}" alt="" draggable="false"><span class="mn">${d.month}</span>` +
      (d.double ? `<span class="x2">×2</span>` : d.sake ? `<span class="x2">×2?</span>` : "");
  }
  e.append(face, el("div", "back"));
  world.append(e);
  setPose(e, pose, true);
  return e;
}
function getCard(id, pose) {
  let e = cards.get(id);
  if (!e) { e = cardEl(CARD[id] || id, pose); cards.set(id, e); }
  return e;
}
function screenOf(e) { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }

// ------------------------------------------------------------------ seats
function seats(n, full = false) {
  // yours: piles beside or behind your hand, which stands in front of the table
  const m = G.mine;
  let o = G.opp || LOOK.opp;                    // a look may size opponents per screen shape
  const U = G.uniform;                          // or every pile, yours too, at the table cards' size
  const out = [G.packMine ? packedMine(U || G.side.s * o, full)
                          : { plate: m.plate, piles: m.piles.map(p => ({ ...p, w: m.w * LOOK.mine, s: m.s * LOOK.mine })) }];
  // opponent zones, from your right, over the top, to your left
  for (const [kind, zx, zy] of G.zones[n - 1]) {
    if (kind === "top") {
      const g = G.top;
      const k = U ? U / g.s : o;
      // turned to face them: from their left (your right), junk's extra rows nearer them
      out.push({ plate: { x: zx, y: g.plateY }, piles: PILES.map((_, i) => ({ x: zx - (i - 1.5) * g.step * k, y: g.pilesY, w: g.w * k, s: g.s * k, rz: 180,
                 label: { y: g.pilesY + CH * g.s * k / 2 + 2, above: false } })) });
    } else {
      const g = G.side;
      const k = U ? U / g.s : o;
      if (g.rot && n <= 5) { out.push(turnedSide(out.length, zx, zy, g, k, full)); continue; }
      if (g.col) {                                  // the four piles in one column (phones held upright)
        const inward = zx < CX ? 1 : -1;
        out.push({ plate: { x: zx + inward * (g.plateDx || 0), y: zy + g.plateDy },
                   piles: PILES.map((_, i) => ({ x: zx, y: zy + g.col[i], w: g.w * k, s: g.s * k })) });
        continue;
      }
      if (G.packSides) { out.push(packedSide(out.length, zx, zy, g, k, full)); continue; }
      out.push({ plate: { x: zx, y: zy + g.plateDy },
                 piles: PILES.map((_, i) => ({ x: zx + (i % 2 ? g.dx : -g.dx) * o, y: zy + g.dy[i < 2 ? 0 : 1], w: g.w * o, s: g.s * o })) });
    }
  }
  return out;
}
// Junk goes in rows of five, as at a real table: each new row overlaps the one before,
// a little lower, so its corner numbers still show. The other piles stay one row.
const JUNK_ROW = 5;                              // points of junk in a row
// rows of junk worth 5 points each: a double (or the sake cup counted as junk) is 2, so a
// row with one holds four cards. Returns each card's [row, column] and the longest row.
function junkRows(cards) {
  const at = [];
  let row = 0, col = 0, pts = 0, longest = 0;
  for (const c of cards) {
    const d = CARD[c.id] || c, v = d.double || d.sake ? 2 : 1;
    if (pts + v > JUNK_ROW && col) { row++; col = 0; pts = 0; }
    at.push([row, col]); col++; pts += v; longest = Math.max(longest, col);
  }
  return { at, longest };
}
// A side player's piles packed from the screen's edge inward, two to a row: each takes
// only the width its cards need, so the groups sit close and spread as they grow.
// full: every pile at its widest (what the screen must make room for).
function packedSide(seat, zx, zy, g, o, full) {
  const s = g.s * o, cw = CW * s, maxw = g.w * o, gap = 16;
  const p = !full && S && S.players[seat];
  const width = (kind) => {
    let k = full ? 99 : p ? p.piles[kind].cards.length : 1;
    if (kind === "junk") k = full ? JUNK_ROW : p ? junkRows(p.piles.junk.cards).longest : 1;
    return Math.min(maxw, cw + Math.max(0, k - 1) * cw * 0.42);
  };
  const left = zx < CX;
  const edge = left ? zx - g.dx * o - maxw / 2 : zx + g.dx * o + maxw / 2;   // the outer edge
  const piles = [];
  for (const row of [[0, 1], [2, 3]]) {
    // outer pile first: on the left that's the left column, on the right the right one
    const order = left ? row : [row[1], row[0]];
    let x = edge;
    for (const i of order) {
      const w = width(PILES[i]);
      piles[i] = { x: left ? x + w / 2 : x - w / 2, y: zy + g.dy[i < 2 ? 0 : 1], w, s };
      x += (left ? 1 : -1) * (w + gap);
    }
  }
  return { plate: { x: zx, y: zy + g.plateDy }, piles };
}
// A side player's piles turned to face them, as at a real table: each fans along the table's
// edge from the player's left (down the screen on the left, up it on the right), two piles
// to a column, the columns packed from the edge inward. Junk's extra rows lie nearer the
// player. A column's piles squeeze to fit its height.
function turnedSide(seat, zx, zy, g, o, full) {
  const R = g.rot, s = g.s * o, cw = CW * s, ch = CH * s, left = zx < CX;
  const p = !full && S && S.players[seat];
  const fan = (kind) => {
    let k = full ? 99 : p ? p.piles[kind].cards.length : 1;
    if (kind === "junk") k = full ? JUNK_ROW : p ? junkRows(p.piles.junk.cards).longest : 1;
    return k ? Math.min(cw * R.maxCards, cw + Math.max(0, k - 1) * cw * 0.42) : 0;     // an empty pile takes no room
  };
  const jr = p ? junkRows(p.piles.junk.cards).at : [];
  const rows = full ? R.junkRows : Math.max(1, ...jr.map(([r]) => r + 1));
  // one column of all four (phones held upright) or two of two
  const one = R.cols === 1, cols = one ? [[0, 1, 2, 3]] : [[0, 1], [2, 3]];
  const top = zy + R.top, bot = zy + R.bot;
  const rz = left ? 90 : -90, piles = [];
  // the outer edge: far enough out that the widest columns stop short of the table cards
  const junkW = ch * (1 + 0.3 * (R.junkRows - 1));
  const fullW = one ? junkW : ch + R.cgap + junkW, reach = RING.rx + CW * TS * 0.6 + R.margin + fullW;
  let x = left ? CX - reach : CX + reach;
  for (const col of cols) {
    const w = col.includes(3) ? ch * (1 + 0.3 * (rows - 1)) : ch;
    let L = col.map(i => fan(PILES[i]));
    // squeeze the column's piles to its height (each keeps at least one card's length)
    const used = L.filter(l => l), avail = bot - top - R.gap * Math.max(0, used.length - 1);
    const sum = used.reduce((a, l) => a + l, 0);
    if (sum > avail) { const f = Math.max(0, avail - used.length * cw) / (sum - used.length * cw); L = L.map(l => l && cw + (l - cw) * f); }
    const inner = left ? x + w : x - w, cx = left ? inner - ch / 2 : inner + ch / 2;
    let y = left ? top : bot;
    col.forEach((i, j) => {
      const len = L[j] || cw, y0 = left ? y : y - len, y1 = y0 + len;      // (an empty one's spot, for its first card)
      piles[i] = { x: cx, y: (y0 + y1) / 2, w: len, s, rz,
                   box: { l: Math.min(x, inner), r: Math.max(x, inner), t: y0, b: y1 },
                   // its label: in one column, above each pile; in two, at the column's ends
                   label: one || (j === 0) === left ? { y: y0 - 2, above: true } : { y: y1 + 2, above: false } };
      if (L[j]) y += (left ? 1 : -1) * (len + R.gap);
    });
    x = left ? inner + R.cgap : inner - R.cgap;
  }
  // plateY: at a fixed height (in a row with the top player's), else above the column
  return { plate: { x: zx + (left ? 1 : -1) * (R.plateDx || 0), y: R.plateY ?? zy + R.plateDy, side: true }, piles };
}
const pileBox = (pl) => pl.box || { l: pl.x - pl.w / 2, r: pl.x + pl.w / 2, t: pl.y - CH * pl.s / 2, b: pl.y + CH * pl.s / 2 };
// Your piles at the opponents' size: two packed in from each side of the screen, beside
// your hand.
function packedMine(s, full) {
  const pm = G.packMine, cw = CW * s, maxw = cw * pm.maxCards, gap = 16;
  const p = !full && S && S.players[0];
  const width = (kind) => {
    let k = full ? 99 : p ? p.piles[kind].cards.length : 1;
    if (kind === "junk") k = full ? JUNK_ROW : p ? junkRows(p.piles.junk.cards).longest : 1;
    return Math.min(maxw, cw + Math.max(0, k - 1) * cw * 0.42);
  };
  const piles = [];
  let x = pm.l;
  for (const i of [0, 1]) { const w = width(PILES[i]); piles[i] = { x: x + w / 2, y: pm.y, w, s }; x += w + gap; }
  x = pm.r;
  for (const i of [3, 2]) { const w = width(PILES[i]); piles[i] = { x: x - w / 2, y: pm.y, w, s }; x -= w + gap; }
  return { plate: pm.plate || G.mine.plate, piles };
}
function pilePose(seat, kind, i, count) {
  const g = seats(S.n)[seat].piles[PILES.indexOf(kind)];
  let row = 0;
  const junk = kind === "junk" && S && S.players[seat] && S.players[seat].piles.junk.cards;
  if (junk && junk.length === count) { const L = junkRows(junk); [row, i] = L.at[i]; count = L.longest; }
  else if (kind === "junk" && count > JUNK_ROW) { row = Math.floor(i / JUNK_ROW); i %= JUNK_ROW; count = JUNK_ROW; }   // mid-move: close enough
  const cw = CW * g.s, step = count > 1 ? Math.min(cw * 0.42, (g.w - cw) / (count - 1)) : 0;
  // in the pile's own frame: fanned along x, rows down y; then turned to face its player
  const lx = -g.w / 2 + cw / 2 + i * step, ly = row * CH * g.s * 0.3;
  const r = (g.rz || 0) * Math.PI / 180, cos = Math.cos(r), sin = Math.sin(r);
  const dx = Math.abs(cos) < 1e-9 ? 0 : cos, dy = Math.abs(sin) < 1e-9 ? 0 : sin;
  return { x: g.x + lx * dx - ly * dy, y: g.y + lx * dy + ly * dx, z: 1 + row * 4 + i * 0.6, s: g.s, rz: g.rz || 0 };
}
function seatPose(seat) {
  const p = seats(S.n)[seat].plate;
  return { x: p.x, y: p.y, z: 90, ry: 180, s: 0.7 };
}
// ------------------------------------------------------------------ the others' hands
// Each opponent's plate holds a fan of backs. The card they're lifting rises (a person's
// real hover or tap, sent from their screen; a CPU "considers" one just before it plays),
// and a played card leaves from its place in the fan.
const peeks = new Map();                         // seat -> {i, of}: their lifted card, i of `of`
const fanOf = (seat) => { const pl = S && S.players[seat] && S.players[seat]._plate; return pl ? [...pl.querySelectorAll(".held i")] : []; };
function fanIndex(seat) {
  const f = fanOf(seat), pk = peeks.get(seat);
  if (!f.length || seat !== S.current) return -1;      // (a late one, after their turn)
  // their hand as you see it from across the table: their leftmost card is on your right
  if (pk) return Math.max(0, Math.min(f.length - 1, Math.round((pk.of > 1 ? (pk.of - 1 - pk.i) / (pk.of - 1) : 0.5) * (f.length - 1))));
  return -1;
}
function showPeek(seat) {
  const f = fanOf(seat), k = fanIndex(seat);
  f.forEach((x, j) => x.classList.toggle("up", j === k));
}
function setPeek(seat, i, of) {
  if (i === null || i === undefined) peeks.delete(seat); else peeks.set(seat, { i, of });
  showPeek(seat);
}
// a card leaving seat's hand: from the lifted one (else one of the middle ones), which goes
async function fromFan(seat, think = false) {
  const f = fanOf(seat);
  if (!f.length) return seatPose(seat);
  let k = fanIndex(seat);
  if (k < 0) {
    k = Math.floor(f.length / 2 + (Math.random() - 0.5) * Math.min(f.length, 4));
    k = Math.max(0, Math.min(f.length - 1, k));
    if (think) { f[k].classList.add("up"); await sleep(300); }
  }
  const mini = f[k], plate = S.players[seat]._plate;
  const mr = mini.getBoundingClientRect(), pr = plate.getBoundingClientRect();
  peeks.delete(seat);
  mini.classList.remove("up"); mini.classList.add("gone");
  if (!pr.width || !mr.width) return seatPose(seat);
  // the mini card's place on the plate, then in the world: the plate hangs from its anchor
  // (its bottom centre), PLATE_K times its size, turned to face you
  // (brought forward and shrunk back by nudgePlates: L; a point (x, y, z) in the frame
  // facing you is (x, y cos t + z sin t, z cos t - y sin t) in the world)
  const g = seats(S.n)[seat].plate, w = plate.offsetWidth, h = plate.offsetHeight;
  const L = lifts.get(seat) || { lx: 0, ly: 0, lz: 0, ls: 1, nudge: 0 }, K = PLATE_K * L.ls;
  const bx = L.lx + ((mr.left + mr.width / 2 - pr.left) / pr.width - 0.5) * w * K;
  const by = L.ly + (L.nudge + ((mr.top + mr.height / 2 - pr.top) / pr.height - 1) * h) * K, bz = L.lz + 2;
  const t = tilt * Math.PI / 180;
  return { x: g.x + bx, y: g.y + by * Math.cos(t) + bz * Math.sin(t), z: 60 + bz * Math.cos(t) - by * Math.sin(t), rx: -tilt, ry: 180,
           s: (mini.offsetHeight * K) / CH };
}
// yours, sent to the others while it's your turn (a few a second at most)
let peekSent = null, peekTimer = null;
function sendPeek(e) {
  const v = e && e._hand && S && S.your_turn ? { i: e._hand.i, of: e._hand.n } : null;
  if (!backend || !backend.shared || !S || S.n < 2) return;
  clearTimeout(peekTimer);
  peekTimer = setTimeout(() => {
    const key = JSON.stringify(v);
    if (key === peekSent) return;
    peekSent = key;
    backend.call("/api/peek", v || { i: null }).catch(() => {});
  }, 90);
}

// ------------------------------------------------------------------ table layout
// One card per spot, same months side by side. Cards stack only when one rests on
// another: a played card on its match (STK: card -> the card under it), and the
// piles of three left by a ppuk or dealt three of a month.
let STK = new Map();
let LAST = [];                                   // the cards of the last turn (no longer marked)
function anchors(ids) {
  const inT = new Set(ids), out = new Map();
  const loose = new Map();                       // month -> unstacked cards
  for (const id of ids) if (!(STK.has(id) && inT.has(STK.get(id)))) {
    const m = month(id); if (!loose.has(m)) loose.set(m, []); loose.get(m).push(id);
  }
  // down to the card at the bottom, then to its pile's first card when it's one of a pile
  // of three (a card played onto a ppuk rests on the pile, not on the card it landed on)
  for (const id of ids) {
    let a = id, guard = 0;
    while (STK.has(a) && inT.has(STK.get(a)) && guard++ < 4) a = STK.get(a);
    const l = loose.get(month(a));
    if (l && l.length >= 3 && l.includes(a)) a = l[0];
    out.set(id, a);
  }
  return out;
}
// how many cards a card rests on by STK (0: it lies on the felt, or in a pile of three)
function restsOn(id, inT) {
  let n = 0, a = id;
  while (STK.has(a) && inT.has(STK.get(a)) && n < 4) { a = STK.get(a); n++; }
  return n;
}
function tableSlots(ids) {
  const anc = anchors(ids);
  const heads = ids.filter(id => anc.get(id) === id).sort((a, b) => month(a) - month(b) || ids.indexOf(a) - ids.indexOf(b));
  const k = Math.max(heads.length, 8);
  const out = new Map();
  const spots = ringSpots(k);
  heads.forEach((h, i) => {
    const p = spots(i + 0.5 - heads.length / 2);
    out.set(h, { x: p.x, y: p.y, z: 2, s: TS, month: month(h), head: h });
  });
  const depth = new Map(), inT = new Set(ids);
  // in each pile, the cards lying in it first, then each card above the one it rests on
  const order = ids.map((id, i) => [id, restsOn(id, inT), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
  for (const id of order) {
    const h = anc.get(id);
    if (h === id) continue;
    const j = (depth.get(h) || 0) + 1; depth.set(h, j);
    const p = out.get(h);
    out.set(id, { x: p.x + j * 16 * TS, y: p.y + j * 8 * TS, z: 2 + j * 2, s: TS, month: month(id), head: h });
  }
  return out;
}
// k spots around the deck, evenly spaced in card sizes (a step across counts a card's
// width, a step down its height), so big cards don't overlap at the sides of the ring. The
// ring grows when k cards don't fit. spots(j): the spot j steps from the bottom, toward
// your right.
const spotCache = new Map();
function ringSpots(k) {
  const key = `${k}|${RING.rx}|${RING.ry}|${TS}|${CX}|${CY}`;
  if (spotCache.has(key)) return spotCache.get(key);
  const w = CW * TS * 1.1, h = CH * TS * 1.06, N = 720;
  const trace = (g) => {
    const pts = [], cum = [0];
    for (let i = 0; i <= N; i++) {
      const a = Math.PI / 2 + (i / N) * 2 * Math.PI;
      pts.push({ x: CX - RING.rx * g * Math.cos(a), y: CY + RING.ry * g * Math.sin(a) });
      if (i) cum.push(cum[i - 1] + Math.max(Math.abs(pts[i].x - pts[i - 1].x) / w, Math.abs(pts[i].y - pts[i - 1].y) / h));
    }
    return { pts, cum, L: cum[N] };
  };
  let t = trace(1);
  if (t.L < k * 1.02) t = trace(k * 1.02 / t.L);
  const f = (j) => {
    let target = ((j * t.L / k) % t.L + t.L) % t.L;
    let lo = 0, hi = N;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t.cum[mid] <= target) lo = mid; else hi = mid; }
    return t.pts[lo];
  };
  spotCache.set(key, f);
  return f;
}
function topOfMonth(ids, m) {
  // the id on top of the month's tallest pile
  const slots = tableSlots(ids);
  let best = null;
  for (const [id, p] of slots) if (p.month === m && (!best || p.z > slots.get(best).z)) best = id;
  return best;
}
function topOfGroup(ids, head) {
  const slots = tableSlots(ids);
  let best = head;
  for (const [id, p] of slots) if (p.head === head && p.z > slots.get(best).z) best = id;
  return best;
}
const stacksOf = (st) => new Map(Object.entries(st.stacks || {}).map(([k, v]) => [+k, v]));
function stackTop(ids, m) {
  const slots = tableSlots(ids);
  let best = null;
  for (const [, p] of slots) if (p.month === m && (!best || p.z > best.z)) best = p;
  return best;
}
function layoutTable(ids, except = null) {
  for (const [id, p] of tableSlots(ids)) {
    if (id === except) continue;
    const e = getCard(id, { ...p, z: 0 });
    setPose(e, { ...p, ry: 0 });
  }
}

// ------------------------------------------------------------------ hand
function handPose(i, n, lifted = false) {
  const mid = (n - 1) / 2, d = i - mid;
  const k = LOOK.hand / 1.16;
  const spread = Math.min(G.hand.spread * k, G.hand.width * k / Math.max(n, 1));
  // lifted: up into full view (more when the hand runs off the bottom of the screen)
  const lift = G.handCrop ? 34 + CH * LOOK.hand * (1 - G.handCrop) * 1.1 : 34;
  return { x: CX + d * spread, y: G.hand.y + d * d * 2 - (lifted ? lift : 0), z: 95 + (lifted ? 40 : 0),
           rx: -(tilt - 10), rz: d * 3.2, s: lifted ? LOOK.hand + 0.14 : LOOK.hand };
}

// ------------------------------------------------------------------ the deck
const deck = el("div", "deck");
world.append(deck);
function drawDeck(n) {
  deck.innerHTML = "";
  const layers = Math.ceil(n / 2);
  for (let i = 0; i < layers; i++) { const b = el("i"); b.style.transform = `translateZ(${i * 1.2}px)`; deck.append(b); }
  if (n) { const t = el("b", "", String(n)); t.style.transform = `translate(-50%,-50%) translateZ(${layers * 1.2 + 1}px)`; deck.append(t); }
  deck.style.transform = `translate3d(${CX - CW / 2}px, ${CY - CH / 2}px, 0) scale(${deckScale()})`;
  deck._top = layers * 1.2;
}

// ------------------------------------------------------------------ labels: plates and pile captions
function billboard(x, y, z, node) {
  const b = el("div", "billboard");
  b.style.transform = `translate3d(${x}px, ${y}px, ${z}px) rotateX(${-tilt}deg)`;
  b.append(node);
  labels.append(b);
  return b;
}
// a CPU's level on its plate, unless its name already says it ("Hard 2")
const KIND_LABEL = { random: "easy", greedy: "medium", hard: "hard" };
function cpuTag(p, seat) {
  if (seat === 0 || p.kind === "person") return "";
  const t = KIND_LABEL[p.kind] || p.kind;
  return p.name.toLowerCase().startsWith(t) ? "" : t;
}
function renderLabels() {
  labels.innerHTML = "";
  const geo = seats(S.n);
  S.players.forEach((p, seat) => {
    const g = geo[seat];
    const plate = el("div", "plate" + (seat === S.current && !S.result && S.phase !== "done" ? " turn" : "") +
      (p.status === "folded" ? " folded" : ""));
    const chips = [];
    if (p.dealer) chips.push(`<span class="chip dealer">dealer</span>`);
    if (p.go_count) chips.push(`<span class="chip go">Go ×${p.go_count}</span>`);
    if (p.shakes) chips.push(`<span class="chip x2">shook ×${2 ** p.shakes}</span>`);
    if (p.bombs) chips.push(`<span class="chip x2">bomb ×${2 ** p.bombs}</span>`);
    if (p.ppuks) chips.push(`<span class="chip" title="three ppuks win the hand">뻑 ${p.ppuks}/3</span>`);
    if (p.go_count && !S.result) chips.push(p.free_go
      ? `<span class="chip go" title="after an automatic Go: may Stop or Go again next turn without more points">may declare</span>`
      : `<span class="chip" title="can declare again from this score">next at ${p.declare_at}</span>`);
    if (p.shodang && !S.result) chips.push(`<span class="chip" title="proposed a shodang: both cards are shown">쇼당</span>`);
    if (p.pibak_danger && !S.result) chips.push(`<span class="chip warn" title="1 to 5 junk while someone scores junk: you'd pay double">피박 danger</span>`);
    if (p.status === "folded") chips.push(`<span class="chip">${p.forced ? (p.sale ? `sold +${p.sale * 3}` : "sat out") : "folded"}</span>`);
    // the others' hands: a fan of backs, the card they're lifting raised
    const backs = seat === 0 || !p.hand_size ? "" : `<span class="held">${Array.from({ length: p.hand_size }, (_, j) =>
      `<i style="--k:${(j - (p.hand_size - 1) / 2).toFixed(1)}"></i>`).join("")}</span>`;
    const rev = seat === 0 || !p.revealed.length ? "" :
      `<div class="rev" title="shown by a shake or a shodang">${p.revealed.map(c => `<img src="${c.img}" alt="">`).join("")}</div>`;
    const tot = p.total;
    const person = S.room && S.room.people.find(x => x.seat === seat);
    if (person && !person.connected) chips.push(`<span class="chip warn">${person.covered ? "CPU playing" : "offline"}</span>`);
    plate.innerHTML = `<div class="top"><span class="nm">${p.name}</span><span class="kind">${cpuTag(p, seat)}</span>
      <span class="score">${p.score}<small style="font-size:11px"> pt</small></span></div>
      <div class="row2">${backs}${p.dummy ? `<span class="chip">+${p.dummy} flips</span>` : ""}${chips.join("")}
      <span class="spacer"></span><span class="total ${tot > 0 ? "pos" : tot < 0 ? "neg" : ""}">${money(tot)}</span></div>${rev}`;
    billboard(g.plate.x, g.plate.y, seat === 0 ? 30 : 60, plate);
    p._plate = plate;
    if (seat) showPeek(seat);
    plate.classList.add("open");
    plate.title = `See ${seat === 0 ? "your" : p.name + "'s"} captured cards`;
    plate.onclick = (e) => { e.stopPropagation(); showCaptures(seat); };
    if (p.status === "folded") return;
    for (const kind of PILES) {
      const pl = p.piles[kind];
      if (!pl.count) continue;
      const pos = g.piles[PILES.indexOf(kind)];
      const goal = kind === "bright" ? 3 : pl.goal;
      const cap = el("div", "cap" + (pl.points ? " scored" : ""),
        `${PILE_NAME[kind]} <b>${pl.count}</b><span style="opacity:.6">/${goal}</span>` +
        (pl.points ? ` · <span class="pts">${pl.points} pt</span>` : "") +
        (pl.notes.length ? `<span class="note">${pl.notes.join(", ")}</span>` : ""));
      if (seat !== 0) cap.style.fontSize = "11px";
      if (pos.label) {                         // a turned pile: at its column's end
        if (!pos.label.above) cap.classList.add("below");
        billboard(pos.x, pos.label.y, 4, cap);
      } else billboard(pos.x, pos.y - CH * pos.s / 2 - 2, 4, cap);
    }
  });
  nudgePlates();
}
function topInfo() {
  const bits = [`Hand ${S.hand_no}`];
  if (OPTS.code) bits.unshift(`<span class="chip">room ${OPTS.code}</span>`);
  if (S.room && S.room.stakes) bits.push(`${money(1, true)} a point`);
  if (S.nagari_bonus) bits.push(`<span class="chip go">nagari bonus +${S.nagari_bonus}</span>`);
  $("#info").innerHTML = bits.join(" · ");
  nudgePlates();
}
function speech(seat, text, ms = 900) {
  const g = seats(S.n)[seat].plate;
  const b = billboard(g.x, g.y - 60, 120, liftLike(seat, el("div", "speech", text)));
  b.animate([{ opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: ms / pace() })
    .finished.then(() => b.remove());
}
// A big moment's banner: it pops in and out as quickly as ever but stays up long enough
// to read (longer when there's a line under it)
async function banner(text, sub = "", ms = 1100) {
  const b = $("#banner");
  b.innerHTML = text + (sub ? `<small>${sub}</small>` : "");
  const pop = 0.3 * 1100, out = 0.2 * 1100, hold = ms - 0.5 * 1100 + (sub ? 450 : 250), T = pop + hold + out;
  await b.animate([
    { opacity: 0, transform: "translate(-50%,-50%) scale(.4) rotate(-6deg)" },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1.15) rotate(2deg)", offset: 0.18 * 1100 / T },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1)", offset: pop / T },
    { opacity: 1, transform: "translate(-50%,-50%) scale(1)", offset: (pop + hold) / T },
    { opacity: 0, transform: "translate(-50%,-60%) scale(.95)" },
  ], { duration: T / pace(), easing: "ease-out" }).finished;
}

// ------------------------------------------------------------------ placing everything from a state
function placedIds(st) {
  const ids = new Set(st.hand.map(c => c.id));
  st.table.forEach(c => ids.add(c.id));
  st.players.forEach(p => PILES.forEach(k => p.piles[k].cards.forEach(c => ids.add(c.id))));
  if (st.pending.card) ids.add(st.pending.card.id);
  return ids;
}
function remember(st) {
  st.hand.forEach(c => CARD[c.id] = c);
  st.table.forEach(c => CARD[c.id] = c);
  st.players.forEach(p => PILES.forEach(k => p.piles[k].cards.forEach(c => CARD[c.id] = c)));
  st.players.forEach(p => (p.revealed || []).forEach(c => CARD[c.id] = c));   // shown in a shake
  if (st.pending.card) CARD[st.pending.card.id] = st.pending.card;
}

function layoutAll(dealing = false) {
  const keep = placedIds(S);
  for (const [id, e] of cards) if (!keep.has(id)) { dropCard(e); cards.delete(id); }
  document.querySelectorAll(".card3d.facedown").forEach(dropCard);
  const deckPose = { x: CX, y: CY, z: deck._top || 10, ry: 180 };
  // the table
  STK = stacksOf(S);
  if (S.table_face_down) {
    const fake = Array.from({ length: S.table_face_down }, (_, i) => i * 4 + 1);   // spread into 6 slots
    const slots = tableSlots(fake);
    fake.forEach((f, i) => {
      const e = cardEl(null, deckPose); e.classList.add("facedown");
      const p = slots.get(f);
      setTimeout(() => setPose(e, { ...p, ry: 180 }), dealing ? (300 + i * 70) / pace() : 0);
    });
  } else {
    const ids = S.table.map(c => c.id).filter(id => !(S.pending.card && S.pending.card.id === id));
    const slots = tableSlots(ids);
    ids.forEach((id, i) => {
      const e = getCard(id, deckPose);
      e.classList.remove("mine", "dim");
      const go = () => setPose(e, { ...slots.get(id), ry: 0 });
      dealing ? setTimeout(go, (300 + i * 70) / pace()) : go();
    });
  }
  // piles
  S.players.forEach((p, seat) => PILES.forEach(kind => {
    const cs = p.piles[kind].cards;
    cs.forEach((c, i) => { const e = getCard(c.id, pilePose(seat, kind, i, cs.length)); e.classList.remove("mine", "dim");
      setPose(e, pilePose(seat, kind, i, cs.length)); });
  }));
  // my hand
  layoutHand(dealing);
  // a card waiting for a choice
  if (S.pending.card) hoverOver(S.pending.card.id, S.pending.choices);
  drawDeck(S.pile_size);
  renderLabels();
  renderLog();
  topInfo();
  markHand();
  document.querySelectorAll(".card3d.last").forEach(e => e.classList.remove("last"));
}
function markHand() {
  // your cards shown in a shake
  const me = S.players[0];
  const shown = new Set((me.revealed || []).map(c => c.id));
  for (const c of S.hand) { const e = cards.get(c.id); if (e) e.classList.toggle("shown", shown.has(c.id)); }
}
function layoutHand(dealing = false) {
  const n = S.hand.length;
  const legal = new Set(S.legal.filter(a => a.type === "play" || a.type === "shake").map(a => a.card));
  const bombMonths = new Set(S.legal.filter(a => a.type === "bomb").map(a => a.month));
  S.hand.forEach((c, i) => {
    const e = getCard(c.id, { x: CX, y: CY, z: 20, ry: 180 });
    e.classList.add("mine");
    const playable = S.your_turn && S.phase === "play" && (legal.has(c.id) || bombMonths.has(c.month));
    e.classList.toggle("dim", S.your_turn && S.phase === "play" && !playable);
    e._hand = { i, n, playable };
    const go = () => setPose(e, handPose(i, n));
    dealing ? setTimeout(go, (i * 90) / pace()) : go();
  });
}

// ------------------------------------------------------------------ the hover-and-tremble choice
function hoverPose(ps) {
  const x = ps.reduce((a, p) => a + p.x, 0) / ps.length, y = ps.reduce((a, p) => a + p.y, 0) / ps.length;
  // high over the cards it could take, its shadow on them, so they show beneath it
  const z = 270, top = Math.min(...ps.map(p => p.y));       // over the farther one, clear of both
  return { x, y: top - 12 * TS, z, s: 1.05 * TS, rz: 4 };
}
function hoverOver(id, options) {
  const ids = S.table.map(c => c.id).filter(x => x !== id);
  const slots = tableSlots(ids);
  const ps = options.map(o => slots.get(o)).filter(Boolean);
  if (!ps.length) return;
  const base = hoverPose(ps);
  const e = getCard(id, base);
  e.classList.remove("mine", "dim");
  setPose(e, base);
  hovering = { id, options, e };
  if (e._tremble) e._tremble.cancel();
  const fr = [];
  for (let i = 0; i < 9; i++) fr.push({ transform: T({ ...base, x: base.x + (Math.random() - .5) * 6, z: base.z + Math.sin(i) * 5, rz: (Math.random() - .5) * 4 }) });
  fr.push({ transform: T(base) });
  setTimeout(() => { if (hovering && hovering.e === e) e._tremble = e.animate(fr, { duration: 700, iterations: Infinity }); }, 450 / pace());
  const mine = S.your_turn;
  for (const o of options) {
    const oe = cards.get(o);
    if (!oe) continue;
    oe.classList.add("option");
    setPose(oe, { ...oe._pose, z: (oe._pose.z || 0) + 8, s: 1.06 * TS });
    if (mine) oe.onclick = () => { clearOptions(); act(109 + o); };
  }
}
function clearOptions() {
  document.querySelectorAll(".card3d.option").forEach(e => { e.classList.remove("option"); e.onclick = null;
    if (e._pose) setPose(e, { ...e._pose, z: Math.max(2, (e._pose.z || 0) - 8), s: TS }); });
}
function stopHover() {
  if (hovering && hovering.e._tremble) hovering.e._tremble.cancel();
  clearOptions();
  hovering = null;
}

// ------------------------------------------------------------------ playing the events
function blindTarget(tableIds, played) {
  // Where the family slams the flipped card: the spot they'd most like it to hit,
  // judged by what a match there would take. Matching your own pair is a ppuk, so
  // it's the worst; a card you just played alone makes a jjok, which steals.
  const val = (id) => (CARD[id] && CARD[id].value) || 1;
  const slots = tableSlots(tableIds), groups = new Map();
  for (const id of tableIds) { const h = slots.get(id).head; if (!groups.has(h)) groups.set(h, []); groups.get(h).push(id); }
  const byMonth = new Map();
  for (const [h, g] of groups) { const m = month(h); if (!byMonth.has(m)) byMonth.set(m, []); byMonth.get(m).push(g); }
  // only a month the flip could still match: one with a card nobody has seen. Not a
  // finished ppuk (all four on the table, taken after the flip) or a month already gone.
  const seen = new Set(tableIds);
  for (const p of S.players) { for (const k of PILES) for (const c of p.piles[k].cards) seen.add(c.id); for (const c of p.revealed || []) seen.add(c.id); }
  if (S.current === 0) for (const c of S.hand) seen.add(c.id);
  const open = (m) => [0, 1, 2, 3].some(k => !seen.has((m - 1) * 4 + k));
  let best = null, bv = -Infinity;
  for (const [m, gs] of byMonth) {
    if (!open(m)) continue;
    const cs = gs.flat();
    let v;
    if (played !== null && month(played) === m && cs.length === 2) v = -10;            // ppuk
    else if (cs.length >= 3) v = cs.reduce((s, id) => s + val(id), 0) + 4;            // the whole pile, plus a steal
    else if (played !== null && month(played) === m) v = val(played) + 4;             // jjok
    else v = Math.max(...cs.map(val));                                                 // the better of the two
    if (v > bv) { bv = v; best = gs.find(g => g.includes(played)) || gs.reduce((a, g) => g.length > a.length ? g : a, gs[0]); }
  }
  return best ? { month: month(best[0]), head: slots.get(best[0]).head } : null;
}
// a move that takes junk from everyone, in the hand's last 3 turns: it takes none (RULES.md §3.5)
const NO_PI = "No 피 collected in the last round";
const noPi = (rest) => laterKinds(rest).some(x => x.kind === "no_bonus");
function laterKinds(rest) {
  const out = [];
  for (const e of rest) { if (e.kind === "play" || e.kind === "flip_only" || e.kind === "bomb") break; out.push(e); }
  return out;
}

async function slamDown(e, target, { lift = 150, big = false } = {}) {
  const from = e._pose;
  const over = { ...target, z: target.z + lift, ry: 0, rx: 0, rz: (Math.random() - .5) * 10, s: 1.1 * TS };
  await animate(e, [from, { ...from, z: (from.z || 0) + 80, offset: 0.25 }, over], 380, "cubic-bezier(.3,.7,.4,1)");
  sfx.whoosh();
  await sleep(big ? 140 : 60);
  await animate(e, [over, { ...target, z: target.z + 1, rz: 0, s: 0.96 * TS }], 110, "cubic-bezier(.7,0,1,.6)");
  await animate(e, [{ ...target, s: 0.96 * TS }, { ...target, s: 1.03 * TS, offset: 0.5 }, { ...target, s: TS }], 120);
}

async function runEvents(events, next) {
  // what the page knows as the events play: the table and each pile
  let table = S.table.map(c => c.id).filter(id => !(S.pending.card && S.pending.card.id === id));
  STK = stacksOf(S);
  if (events.some(e => e.kind === "play" || e.kind === "flip" || e.kind === "bomb")) LAST = [];
  let played = S.stacks && Object.keys(S.stacks).length ? +Object.keys(S.stacks)[0] : null;
  const pileCount = S.players.map(p => Object.fromEntries(PILES.map(k => [k, p.piles[k].cards.length])));
  const kindOf = (id) => { const d = CARD[id]; return d ? d.kind : "junk"; };
  let grabs = 0;
  const juicy = () => { sfx.jackpot(); confetti(innerWidth / 2, innerHeight * 0.45, 220, 1.25); shake(camera, 12, 400); };
  let i = 0;
  for (; i < events.length; i++) {
    const ev = events[i], rest = events.slice(i + 1), seat = ev.seat;
    switch (ev.kind) {
      case "fold": speech(seat, "Fold"); sfx.tick(); await sleep(450); break;
      case "stay": speech(seat, "Stay!"); sfx.tick(); await sleep(450); break;
      case "sale": speech(seat, `Sold +${ev.value}`, 1300); sfx.coins(); await sleep(700); break;
      case "reveal": {
        document.querySelectorAll(".card3d.facedown").forEach(dropCard);
        next.table.forEach(c => CARD[c.id] = c);
        table = ev.table.slice();
        const slots = tableSlots(table);
        for (const id of table) {
          const e = getCard(id, { ...slots.get(id), ry: 180 });
          setPose(e, { ...slots.get(id), ry: 180 }, true);
          await sleep(60); setPose(e, { ...slots.get(id), ry: 0 }); sfx.place();
        }
        await sleep(400);
        break;
      }
      case "shake": {
        // everyone sees the three cards
        const temp = ev.cards.map((id, k) => {
          const e = cardEl(CARD[id] || id, { ...seatPose(seat), ry: 180 }); e.classList.add("temp");
          setTimeout(() => setPose(e, { x: CX + (k - 1) * 110, y: CY + 40, z: 260, ry: 0, s: 1.45 }), k * 90);
          return e;
        });
        sfx.go();
        await sleep(500);
        await banner("흔들기!", `${who(seat, "shows", "show")} three of month ${month(ev.cards[0])}: ×2`, 1400);
        temp.forEach(dropCard);
        break;
      }
      case "bomb": {
        stopHover();
        const top = topOfMonth(table, month(ev.cards[0]));
        for (const id of ev.cards) {
          const e = cards.get(id) || getCard(id, await fromFan(seat));
          e.classList.remove("mine", "dim");
          if (top !== null) STK.set(id, top);
          table.push(id);
        }
        played = null;
        const slots = tableSlots(table);
        await Promise.all(ev.cards.map((id, k) => (async () => { await sleep(k * 60); await slamDown(cards.get(id), slots.get(id), { big: true }); })()));
        sfx.boom(); shake(camera, 16); const [sx, sy] = screenOf(cards.get(ev.cards[0])); confetti(sx, sy, 160);
        await banner("폭탄!", `${who(seat, "bombs", "bomb")}` + (noPi(rest) ? `. ${NO_PI}` : ""));
        break;
      }
      case "play": {
        LAST.push(ev.card);
        stopHover();
        const e = cards.get(ev.card) || getCard(ev.card, await fromFan(seat, true));
        e.classList.remove("mine", "dim");
        e.onclick = null;
        played = ev.card;
        const choose = rest.find(x => x.kind === "choose" && x.card === ev.card);
        if (ev.matches.length === 2) {
          // two cards it could take: hover over both, then slam onto the one chosen
          const slots = tableSlots(table), ps = ev.matches.map(x => slots.get(x));
          const over = hoverPose(ps);
          await animate(e, [e._pose, { ...e._pose, z: (e._pose.z || 0) + 80, offset: .3 }, over], 380);
          if (!choose) { i = events.length; break; }      // waiting: the next state shows it hovering
          await trembleFor(e, over, 500);
          STK.set(ev.card, choose.target);
        } else if (ev.matches.length) {
          STK.set(ev.card, topOfMonth(table, month(ev.card)));
        }
        table.push(ev.card);
        await slamDown(e, tableSlots(table).get(ev.card), { lift: ev.matches.length ? 160 : 90 });
        if (ev.matches.length) { sfx.smack(); shake(camera, 4, 200); const [sx, sy] = screenOf(e); sparks(sx, sy, 18); }
        else sfx.place();
        layoutTable(table, ev.card);
        await sleep(160);
        break;
      }
      case "choose": {
        // a choice made after the last state: slam the hovering card onto the chosen one
        if (hovering && hovering.id === ev.card) {
          const e = hovering.e; stopHover();
          STK.set(ev.card, ev.target);
          if (laterKinds(rest).some(x => x.kind === "flip")) played = ev.card;   // a played card: the flip comes next
          if (!table.includes(ev.card)) table.push(ev.card);
          await slamDown(e, tableSlots(table).get(ev.card), { lift: 60 });
          sfx.smack(); shake(camera, 4, 200);
          layoutTable(table);
          await sleep(150);
        }
        break;
      }
      case "flip_only": speech(seat, "Flip only"); await sleep(300); break;
      case "flip": {
        LAST.push(ev.card);
        stopHover();
        const later = laterKinds(rest);
        const isPpuk = later.some(x => x.kind === "ppuk"), special = later.find(x => x.kind === "jjok" || x.kind === "ttadak");
        const choose = later.find(x => x.kind === "choose" && x.card === ev.card);
        const tgt = blindTarget(table, played);
        const e = getCard(ev.card, { x: CX, y: CY, z: (deck._top || 10) + 2, ry: 180, s: deckScale() });
        e.classList.remove("mine", "dim");
        S.pile_size = Math.max(0, S.pile_size - 1);
        drawDeck(S.pile_size);
        const slots0 = tableSlots(table);
        const blind = tgt ? slots0.get(topOfGroup(table, tgt.head)) : { x: CX + 140, y: CY + 60, z: 0 };
        const over = { ...blind, z: blind.z + 190, ry: 180, s: 1.12 * TS, rz: (Math.random() - .5) * 14 };
        await animate(e, [e._pose, { ...e._pose, z: 120, ry: 180, offset: .35 }, over], 420, "cubic-bezier(.3,.7,.4,1)");
        sfx.whoosh();
        await sleep(120);
        const hit = !!tgt && tgt.month === month(ev.card);
        // slam blind: it turns face up as it lands
        const land = { ...blind, x: blind.x + 14, y: blind.y + 7, z: blind.z + 3, ry: 0, rz: (Math.random() - .5) * 8 };
        await animate(e, [over, { ...land, z: land.z + 4 }], 120, "cubic-bezier(.7,0,1,.6)");
        const [sx, sy] = screenOf(e);
        if (hit && !isPpuk) {
          sfx.boom(); confetti(sx, sy, 170, 1.1); shake(camera, 15, 450);
          if (special) await banner(special.kind === "jjok" ? "쪽!" : "따닥!", (special.kind === "jjok" ? "Kiss!" : "Ttadak!") + (noPi(rest) ? ` ${NO_PI}` : ""));
          else await sleep(350);
        } else if (isPpuk) {
          sfx.groan(); shake(camera, 6, 300);
          await banner("뻑!", "Ppuk: it stays on the table");
        } else {
          sfx.thud(); shake(camera, 3, 160);
          if (special) await banner(special.kind === "jjok" ? "쪽!" : "따닥!", noPi(rest) ? NO_PI : "");
          else await sleep(320);
        }
        // where it really goes
        const anc = anchors(table);
        const heads = new Set(ev.matches.map(x => anc.get(x)));
        if (ev.matches.length === 2 && heads.size === 2) {
          // two separate cards it could take
          if (!choose) { i = events.length; break; }       // waiting: the next state shows it hovering
          const ps = ev.matches.map(x => slots0.get(x));
          const hov = hoverPose(ps);
          await animate(e, [e._pose, hov], 300);
          await trembleFor(e, hov, 500);
          STK.set(ev.card, choose.target);
        } else if (ev.matches.length) {
          STK.set(ev.card, topOfMonth(table, month(ev.card)));
        }
        table.push(ev.card);
        const p = tableSlots(table).get(ev.card);
        if (Math.hypot(p.x - e._pose.x, p.y - e._pose.y) > 20) {
          await animate(e, [e._pose, { ...p, z: p.z + 40, offset: .5 }, { ...p, ry: 0 }], 320);
          if (ev.matches.length) { sfx.smack(); sparks(...screenOf(e), 26); } else sfx.place();
        } else setPose(e, { ...p, ry: 0 });
        played = null;
        layoutTable(table);
        await sleep(200);
        break;
      }
      case "ppuk": break;
      case "jjok": case "ttadak": break;            // celebrated with the flip
      case "capture": {
        for (const id of ev.cards) { table = table.filter(x => x !== id); STK.delete(id); }
        sfx.whoosh();
        await Promise.all(ev.cards.map((id, k) => (async () => {
          await sleep(90 + k * 70);
          const e = getCard(id, { x: CX, y: CY, z: 0 });
          const kind = kindOf(id);
          const idx = pileCount[seat][kind]++;
          const p = pilePose(seat, kind, idx, Math.max(idx + 1, (next.players[seat].piles[kind] || { count: 0 }).cards.length));
          await animate(e, [e._pose, { ...e._pose, z: 120, offset: .4 }, p], 480);
        })()));
        layoutTable(table);
        await sleep(120);
        break;
      }
      case "steal_pile": juicy(); await banner(ev.why === "ppuk" ? "뻑 먹기!" : "Stack taken!", noPi(rest) ? NO_PI : "Bonus: a junk from everyone"); break;
      case "sweep": { juicy(); await banner("쓸!", noPi(rest) ? `Sweep. ${NO_PI}` : "Sweep: a junk from everyone"); break; }
      case "no_bonus": break;                       // said on the move's own banner
      case "shodang": {
        sfx.go(); speech(seat, "쇼당!", 1600);
        renderLabels();
        await banner("쇼당!", `${who(seat, "shows", "show")} both cards and ${seat ? "asks" : "ask"} for a nagari`, 1800);
        break;
      }
      case "accept": speech(seat, "Accept", 1300); sfx.tick(); await sleep(600); break;
      case "decline": speech(seat, "No! Play on", 1400); sfx.tick(); await sleep(700); break;
      case "give": {
        const e = cards.get(ev.card);
        if (e) {
          sfx.steal();
          const idx = pileCount[ev.to].junk++;
          pileCount[seat][kindOf(ev.card)]--;
          await animate(e, [e._pose, { ...e._pose, z: 160, offset: .5 }, pilePose(ev.to, "junk", idx, idx + 1)], 520);
          sfx.grab(grabs++);
          const [gx, gy] = screenOf(e);
          sparks(gx, gy, ev.to === 0 ? 40 : 22);
          if (ev.to === 0) { confetti(gx, gy, 60, 0.7); shake(camera, 5, 180); }
        }
        break;
      }
      case "go": sfx.go(); speech(seat, `Go ×${ev.count}!`, 1400);
        await banner(`GO ${"!".repeat(Math.min(ev.count, 3))}`, ev.auto
          ? `자동고: the bonus junk takes ${seat ? nameOf(seat) : "you"} to ${ev.score} points, so it's a Go`
          : `${nameOf(seat)}: ${ev.count} Go at ${ev.score} points`, ev.auto ? 2000 : 1100); break;
      case "stop": sfx.cheer(); await banner("STOP", `${who(seat, "stops", "stop")} at ${ev.score} points` +
        (ev.forgo ? `, leaving the bonus junk` : "")); break;
      case "auto_stop": sfx.cheer(); await banner("STOP", `${who(seat, "has", "have")} ${ev.score} points and no turns left`); break;
      case "chongtong": {
        const temp = ev.cards.map((id, k) => {
          const e = cardEl(CARD[id] || id, { ...seatPose(seat), ry: 180 }); e.classList.add("temp");
          setTimeout(() => setPose(e, { x: CX + (k - 1.5) * 90, y: CY, z: 160, ry: 0, s: 1.25 }), k * 90);
          return e;
        });
        await sleep(700);
        sfx.boom(); confetti(innerWidth / 2, innerHeight / 2, 250, 1.3);
        await banner("총통!", `${who(seat, "was", "were")} dealt all four of a month`, 1800);
        temp.forEach(dropCard);
        break;
      }
      case "three_ppuk": sfx.boom(); await banner("삼뻑!", `${nameOf(seat)}: three ppuks`); break;
      case "nagari": sfx.groan(); await banner("나가리", ev.why === "shodang" ? "Shodang accepted: next hand is worth +1" : "Nobody won: next hand is worth +1"); break;
      case "win": sfx.coins(); if (seat === 0) confetti(innerWidth / 2, innerHeight * 0.4, 260, 1.3); break;
    }
  }
}
async function trembleFor(e, base, ms) {
  const fr = [];
  for (let i = 0; i < 8; i++) fr.push({ transform: T({ ...base, x: base.x + (Math.random() - .5) * 7, rz: (Math.random() - .5) * 5, z: base.z + (i % 2) * 6 }) });
  fr.push({ transform: T(base) });
  await e.animate(fr, { duration: ms / pace() }).finished;
}
const nameOf = (seat) => (S && S.players[seat] ? S.players[seat].name : `Seat ${seat}`);
const who = (seat, verb, you) => (seat === 0 ? `You ${you}` : `${nameOf(seat)} ${verb}`);

// ------------------------------------------------------------------ talking to the server
let backend = null, OPTS = {};
async function api(path, body = {}) {
  try {
    return await backend.call(path, { ...body, hand: S ? S.hand_no : null, since: S ? S.event_count : 0 });
  } catch (err) {
    toast(String(err.message || err));
    return null;
  }
}
// the Python server (python -m gostop.table)
export class ServerBackend {
  constructor() { this.pace = 500; }
  async call(path, body) {
    const get = ["/api/state", "/api/roster", "/api/hint"].includes(path);
    let r, j;
    try {
      r = await fetch(path, get ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      j = await r.json();
    } catch (err) { throw new Error("Can't reach the game server. Is it still running?"); }
    if (!r.ok || j.error) throw new Error(j.error || "error");
    return j;
  }
}
function toast(msg, kind = "") {
  const t = $("#toast"); t.textContent = msg; t.className = kind; t.style.display = "block";
  clearTimeout(t._h); t._h = setTimeout(() => t.style.display = "none", kind ? 5000 : 2500);
}

async function show(next) {
  if (!next) return;
  if (next.room && next.room.ended) { stopLoop = true; OPTS.onEnded?.(); return; }
  if (next.fresh || !S) {
    endRush();
    stopHover();
    for (const [, e] of cards) dropCard(e);
    cards.clear();
    document.querySelectorAll(".card3d:not(.probe)").forEach(dropCard);
    shadowLayer.innerHTML = "";
    const nBefore = S && S.n;
    S = next; remember(S); LAST = []; peeks.clear();
    if (S.n !== nBefore) fit();
    $("#resultDialog").classList.add("hidden");
    drawDeck(48);
    layoutAll(true);
    sfx.whoosh();
    await sleep(900);
    if (backend.shared && S.skin) applySkin(S.skin);
    if (iDeal() && OPTS.skinNudge !== false) {           // your deal: your pick of the table
      const b = $("#skinBtn"); b.classList.remove("hidden"); b.classList.add("pulse"); setTimeout(() => b.classList.remove("pulse"), 5000);
    }
    if ((next.log || []).some(l => l.startsWith("redeal"))) await banner("Redeal", "All four of a month were on the table", 1500);
    const special = next.events.find(e => ["chongtong", "nagari", "win"].includes(e.kind));
    if (special) await runEvents([special], next);
  } else {
    remember(next);
    const prev = S;
    S = { ...prev, pile_size: prev.pile_size };
    await runEvents(next.events, next);
    S = next;
    stopHover();
    layoutAll();
  }
  if (backend.shared && S.skin && !sameSkin(S.skin, skin)) applySkin(S.skin);
  drawSkinBtn();
  renderPrompt();
  if (S.result) { setTimeout(showResult, 700 / pace()); endRush(); }
}

// skipping to the end of a hand you're out of, among CPUs only: quick and quiet
const canRush = () => S && !S.result && !rush && S.players[0].status === "folded" &&
  S.players.every((p, i) => i === 0 || p.kind !== "person");
function startRush() {
  if (!canRush()) return;
  rush = true; rushSound = sound.on; sound.on = false;
  if (backend.core) backend.core.cpuDelay = 0;
  document.documentElement.style.setProperty("--move", "40ms");
  renderPrompt();
  backend.core?.schedule?.();
}
function endRush() {
  if (!rush) return;
  rush = false; sound.on = rushSound;
  if (backend.core) delete backend.core.cpuDelay;
  document.documentElement.style.removeProperty("--move");
}

async function act(action) {
  if (busy) return;
  busy = true;
  closeMenu();
  $("#prompt").innerHTML = "";
  document.querySelectorAll(".card3d.mine").forEach(e => e.classList.add("dim"));
  try {
    const r = await api("/api/act", { action });
    if (r) await show(r);
    else { layoutAll(); renderPrompt(); }      // refused or unreachable: put the turn back
  } finally { busy = false; }
  // the table card you tapped answers "which one do you take?" for the card you played
  const t = wantTarget;
  if (action < 109 || action > 156) wantTarget = null;
  if (t !== null && S && S.your_turn && S.phase === "choose_play" && S.pending.choices.includes(t)) {
    wantTarget = null;
    await sleep(350);
    if (!busy && S.your_turn && S.phase === "choose_play") { stopHover(); return act(109 + t); }
  }
  loop();
}

let stopLoop = false;          // set by a new game: the CPUs stop after the turn being shown
async function loop() {
  if (busy) return;
  busy = true;
  try {
    while (S && !S.result && !S.your_turn && !stopLoop) {
      if (backend.pace) await sleep(S.phase === "fold" ? backend.pace * 0.7 : backend.pace);
      const r = await api("/api/step", {});
      if (!r) break;
      await show(r);
    }
  } finally { busy = false; }
  renderPrompt();
  watch();
}

// While it's your turn nothing moves, but the room can change (someone drops or comes
// back): wait on the game for that, and redraw the plates and the prompt.
let watching = false;
async function watch() {
  if (watching || !backend || !backend.live) return;
  watching = true;
  try {
    while (S && S.your_turn && !S.result && !stopLoop) {
      const hand = S.hand_no, ev = S.event_count;
      let r;
      try { r = await backend.call("/api/step", { hand, since: ev }); } catch { break; }
      if (!r || busy || !S || S.hand_no !== hand || S.event_count !== ev) break;   // a move is being shown
      await new Promise(res => setTimeout(res, 250));      // never spin
      if (busy || !S || S.hand_no !== hand || S.event_count !== ev) break;
      if (r.hand_no === hand && r.event_count === ev && JSON.stringify(r.room) !== JSON.stringify(S.room)) {
        S.room = r.room;
        renderLabels(); renderPrompt();
      }
    }
  } finally { watching = false; }
}

// ------------------------------------------------------------------ your decisions
function renderPrompt() {
  const p = $("#prompt");
  p.innerHTML = "";
  if (!S || S.result) return;
  const btn = (label, a, cls = "big") => { const b = el("button", cls, label); b._action = a; b.onclick = () => act(a); p.append(b); return b; };
  if (hintsOn && S.your_turn && S.legal.length > 1) {
    const h = el("button", "ghost", "Hint"); h.id = "hintBtn"; h.onclick = hint; p.append(h);
  }
  const me = S.players[0];
  if (me.status === "folded") {
    p.append(el("span", "msg", me.forced
      ? (me.sale ? `You had to fold, and sold your hand for ${me.sale} from each player.` : "You had to fold: nothing in your hand to sell.")
      : "You folded this hand."));
    if (canRush()) { const b = el("button", "big ghost", "Skip to the end ⏩"); b.id = "rushBtn"; b.onclick = startRush; p.append(b); }
    else if (rush) p.append(el("span", "msg", "Skipping ahead…"));
  }
  const paused = S.room && S.room.paused;
  if (paused) {
    p.append(el("span", "msg", `Waiting for ${paused.name} to come back…`));
    if (OPTS.cover) { const b = el("button", "big ghost", `Let a CPU play for ${paused.name}`); b.onclick = () => OPTS.cover(paused.seat); p.append(b); }
    return;
  }
  if (!S.your_turn) {
    p.append(el("span", "msg", S.phase === "shodang" ? `${nameOf(S.proposer)} proposed a shodang: ${nameOf(S.current)} is answering…`
      : `${nameOf(S.current)} is ${S.phase === "fold" ? "deciding" : "playing"}…`));
    return;
  }
  if (S.phase === "fold") {
    p.append(el("span", "msg", "Fold or stay? (the table is face down)"));
    btn("Stay", 160, "big primary"); btn("Fold", 159, "big ghost");
  } else if (S.phase === "gostop") {
    const me = S.players[0];
    const mult = 2 ** (me.shakes + me.bombs);
    const bonus = S.bonus_cards;
    p.append(el("span", "msg", `You have ${S.pending_score} points${me.go_count ? ` and ${me.go_count} Go` : ""}` +
      (mult > 1 ? `, ×${mult} from shakes and bombs` : "") + "." +
      (bonus ? ` Stop leaves the ${bonus} bonus junk; Go takes ${bonus === 1 ? "it" : "them"} (${S.pending_with} points).` : "")));
    const goB = btn("GO", 157, "big primary"); const stB = btn("STOP", 158, "big");
    goB.title = `Go ${me.go_count + 1}: +1 point${me.go_count + 1 >= 3 ? " and doubled" : ""}. ` +
      `You can declare again once you pass ${S.pending_with || S.pending_score} points. If someone else then wins, you pay for both losers (go-bak).`;
    stB.title = bonus ? "End the hand now and collect, without the bonus junk: the others keep it." : "End the hand now and collect.";
    p.append(el("span", "msg small", `Go: +1${me.go_count + 1 >= 3 ? ", then ×2" : ""}, but if someone else wins you pay for both (go-bak).`));
  } else if (S.phase === "shodang") {
    const shown = S.players[S.proposer].revealed.map(c => c.name).join(" and ");
    p.append(el("span", "msg", `${nameOf(S.proposer)} proposes a shodang, showing ${shown}.`));
    const acc = btn("Accept", 162, "big"), dec = btn("Decline", 163, "big primary");
    acc.title = "End the hand as a nagari: nobody pays, the same dealer deals, and the next winner gets +1.";
    dec.title = "Play on: they play one of the two cards everyone has now seen.";
    p.append(el("span", "msg small", "Accept: nagari, next hand +1. Decline: play on."));
  } else if (S.phase === "choose_play" || S.phase === "choose_flip") {
    p.append(el("span", "msg", "Which card do you take? Click it."));
  } else if (S.phase === "play") {
    const flip = S.legal.find(a => a.type === "flip");
    const shodang = S.legal.find(a => a.type === "shodang");
    const plays = S.legal.some(a => a.type !== "flip" && a.type !== "shodang");
    p.append(el("span", "msg", plays ? "Your turn: play a card" : "Your turn: flip from the pile"));
    if (flip) btn(plays ? "Flip-only turn" : "Flip", flip.id, plays ? "big ghost" : "big primary");
    if (shodang) {
      const b = btn("쇼당", shodang.id, "big ghost");
      b.title = "Shodang: show your two cards and ask both opponents to call the hand a nagari. If either declines, you play on.";
    }
  }
}

// hover and click on your hand
world.addEventListener("mouseover", (ev) => {
  const e = ev.target.closest(".card3d.mine");
  if (!e || !e._hand || !S || busy) return;
  setPose(e, handPose(e._hand.i, e._hand.n, true));
  if (pointer === "mouse") sendPeek(e);
  const m = month(+e.dataset.id);
  for (const [id, c] of cards) if (!c.classList.contains("mine") && S.table.some(t => t.id === id) && month(id) === m) c.classList.add("match");
});
world.addEventListener("mouseout", (ev) => {
  const e = ev.target.closest(".card3d.mine");
  if (!e || !e._hand) return;
  if (cards.get(+e.dataset.id) === e && S.hand.some(c => c.id === +e.dataset.id)) setPose(e, handPose(e._hand.i, e._hand.n));
  document.querySelectorAll(".card3d.match").forEach(x => x.classList.remove("match"));
  if (pointer === "mouse" && picked === null) sendPeek(null);
});
let pointer = "mouse", picked = null;
world.addEventListener("pointerdown", (ev) => { pointer = ev.pointerType; });
function pick(e) {
  // on touch there is no hover: the first tap lifts the card and shows its matches
  document.querySelectorAll(".card3d.match").forEach(x => x.classList.remove("match"));
  for (const x of document.querySelectorAll(".card3d.mine")) if (x._hand && x !== e) setPose(x, handPose(x._hand.i, x._hand.n));
  picked = e ? +e.dataset.id : null;
  sendPeek(e);
  if (!e) return;
  setPose(e, handPose(e._hand.i, e._hand.n, true));
  const m = month(picked);
  for (const [id, c] of cards) if (!c.classList.contains("mine") && S.table.some(t => t.id === id) && month(id) === m) c.classList.add("match");
}
// On touch: tap a card in your hand to lift it, then tap the table card it should take
// (that also answers "which one?" when it matches two), or tap the felt to play a card
// that matches nothing. Tapping the lifted card again plays it too.
let wantTarget = null;
function tableTap(ev) {
  if (pointer !== "touch" || picked === null || !S || busy || !S.your_turn || S.phase !== "play") return false;
  if (ev.target.closest(".plate, .menu, button")) return false;
  const t = ev.target.closest(".card3d");
  const m = month(picked);
  const matches = S.table.filter(c => month(c.id) === m).map(c => c.id);
  if (t && matches.includes(+t.dataset.id)) wantTarget = +t.dataset.id;
  else if (matches.length || (t && t.classList.contains("mine"))) return false;   // not a place this card goes
  const e = cards.get(picked);
  return e ? e : false;
}
world.addEventListener("click", (ev) => {
  unlock();
  let e = ev.target.closest(".card3d.mine");
  if (!e) { const t = tableTap(ev); if (t) e = t; }
  if (!e || !S || busy || !S.your_turn || S.phase !== "play") { if (picked !== null && !e) pick(null); return; }
  const id = +e.dataset.id, c = CARD[id];
  const opts = S.legal.filter(a => (a.card === id && (a.type === "play" || a.type === "shake")) || (a.type === "bomb" && a.month === c.month));
  if (pointer === "touch" && picked !== id && e._hand) {
    wantTarget = null; pick(e);
    if (opts.length < 2) return;           // a shake or bomb asks right away, on the first tap
  }
  picked = null;
  if (!opts.length) return;
  document.querySelectorAll(".card3d.match").forEach(x => x.classList.remove("match"));
  if (opts.length === 1) return act(opts[0].id);
  closeMenu();
  const menu = el("div", "menu"); menu.id = "menu";
  for (const a of opts) {
    const b = el("button", "", a.type === "play" ? "Just play it" : a.type === "shake" ? "Shake it (×2), then play" : `Bomb month ${a.month} (×2)`);
    b.onclick = (x) => { x.stopPropagation(); act(a.id); };
    menu.append(b);
  }
  const r = e.getBoundingClientRect();
  menu.style.left = `${r.left}px`; menu.style.top = `${Math.max(10, r.top - 120)}px`;
  document.body.append(menu);
  setTimeout(() => document.addEventListener("click", closeMenu, { once: true }), 0);
});
function closeMenu() { const m = $("#menu"); if (m) m.remove(); }

// ------------------------------------------------------------------ the log and the hint
function renderLog() {
  const box = $("#log");
  if (!S || box.classList.contains("hidden")) return;
  box.querySelector(".lines").innerHTML = (S.log || []).map(l => `<div>${l}</div>`).join("");
  const ln = box.querySelector(".lines"); ln.scrollTop = ln.scrollHeight;
}
$("#logBtn").onclick = () => { $("#log").classList.toggle("hidden"); renderLog(); };
async function hint() {
  const b = $("#hintBtn");
  if (b) { if (b.classList.contains("thinking")) return; b.disabled = true; b.classList.add("thinking"); b.innerHTML = `<span class="spin"></span>Thinking`; }
  const r = await api("/api/hint");
  if (b) { b.disabled = false; b.classList.remove("thinking"); b.textContent = "Hint"; }
  if (!r || r.error) { toast(r && r.error || "no hint"); return; }
  const a = r.action;
  document.querySelectorAll(".suggest").forEach(x => x.classList.remove("suggest"));
  const mark = (e) => { if (e) { e.classList.add("suggest"); setTimeout(() => e.classList.remove("suggest"), 6000); } };
  if (a.type === "play" || a.type === "shake") mark(cards.get(a.card));
  else if (a.type === "bomb") mark(cards.get(S.hand.find(c => c.month === a.month).id));
  else if (a.type === "capture") mark(cards.get(a.card));
  else for (const btn of document.querySelectorAll("#prompt button")) if (btn._action === a.id) mark(btn);
  toast(`${r.by} would ${a.label}`, "hint");
}

// ------------------------------------------------------------------ end of the hand
function showResult() {
  const r = S.result;
  if (!r) return;
  const body = $("#resultBody");
  const names = S.players.map(p => p.name);
  const instant = { chongtong: "총통: all four of a month in the hand", three_ppuk: "삼뻑: three ppuks" }[r.outcome];
  const title = r.outcome === "nagari" ? "Nagari: nobody won" : r.outcome === "shodang" ? "Shodang: nagari"
    : `${r.winners.map(w => names[w]).join(" & ")} won` + (instant ? ` (${instant})` : r.outcome === "auto_stop" ? " (out of turns)" : "");
  let calc = "";
  if (r.lines && r.lines.length) {
    const rows = r.lines.map(([k, v]) => `<tr><td>${k}</td><td class="num">${v}</td></tr>`).join("");
    const mults = (r.mults || []).map(([k, v]) => `<tr><td>× ${k}</td><td class="num">×${v}</td></tr>`).join("");
    calc = `<table class="calc">${rows}<tr class="sum"><td>points</td><td class="num">${r.points}</td></tr>${mults}
      <tr class="sum"><td>each loser pays</td><td class="num">${r.points} × ${r.mult} = ${r.points * r.mult}</td></tr></table>`;
  } else if (instant) {
    calc = `<p>A flat 3 points from everyone.</p>`;
  } else if (r.outcome === "nagari" || r.outcome === "shodang") {
    calc = `<p>The next hand's winner gets +${S.nagari_bonus + 1} point${S.nagari_bonus ? "s" : ""}.</p>`;
  }
  const notes = [];
  for (const x of r.pibak) notes.push(`${names[x]}: 피박 (1–5 junk), pays double`);
  for (const [x, v] of Object.entries(r.sales || {})) notes.push(`${names[x]} sold their hand: ${v} from each player, paid at the start`);
  if (r.go_bak !== null && r.go_bak !== undefined) notes.push(`${names[r.go_bak]}: 고박 (said Go and lost), pays for both losers`);
  const rows = S.players.map((p, i) => `<tr><td>${p.name}</td><td class="num ${r.payouts[i] > 0 ? "pos" : r.payouts[i] < 0 ? "neg" : ""}">${money(r.payouts[i])}</td>
    <td class="num ${p.total > 0 ? "pos" : p.total < 0 ? "neg" : ""}">${money(p.total)}</td></tr>`).join("");
  body.innerHTML = `<div class="result"><h2>${title}</h2>${calc}
    ${notes.length ? `<div class="pills">${notes.map(x => `<span class="pill">${x}</span>`).join("")}</div>` : ""}
    <table><tr><td></td><td class="num">this hand</td><td class="num">session</td></tr>${rows}</table></div>
    <div class="actions"><button class="ghost" id="peek">Look at the table</button><button class="primary" id="nextHand">Next hand</button></div>`;
  $("#resultDialog").classList.remove("hidden");
  $("#peek").onclick = () => { $("#resultDialog").classList.add("hidden"); const p = $("#prompt"); p.innerHTML = "";
    const b = el("button", "big primary", "Next hand"); b.onclick = nextHand; p.append(b);
    const s = el("button", "big ghost", "Result"); s.onclick = showResult; p.append(s); };
  $("#nextHand").onclick = nextHand;
}
async function nextHand() {
  $("#resultDialog").classList.add("hidden");
  if (busy) return;
  busy = true;
  try {
    let r = await api("/api/next", {});
    while (r && r.hand_no === S.hand_no && !(r.room && r.room.ended)) {
      const waiting = (r.room ? r.room.people : []).filter(x => x.connected && !x.covered && !x.ready && x.seat !== 0).map(x => x.name);
      const p = $("#prompt"); p.innerHTML = "";
      p.append(el("span", "msg", waiting.length ? `Waiting for ${waiting.join(", ")} to press Next hand…` : "Dealing…"));
      r = await api("/api/step", {});
    }
    if (r) await show(r);
    else showResult();
  } finally { busy = false; }
  loop();
}

// ------------------------------------------------------------------ settings and new games
const PLATE_K = 1.95;                    // the name plates' scale (table.css .billboard > .plate)
function fit() {
  // Scale the tilted table to the window, measured on screen: the hand stands up at the
  // front and perspective widens the near edge, so the flat size isn't what shows. Only
  // the content must fit (seats, piles, your hand); the felt may run off the sides.
  const root = document.documentElement.style;
  root.setProperty("--tilt", `${tilt}deg`);
  world.style.transition = "none";
  const probe = (id, pose) => {
    let p = $("#" + id);
    if (!p) { p = cardEl(null, pose); p.id = id; p.style.visibility = "hidden"; p.classList.add("probe"); }
    setPose(p, pose, true);
    return p;
  };
  // what must show: the content box, grown to every plate and pile at this card size
  const c = { l: CX - RING.rx - CW * TS * 0.6, r: CX + RING.rx + CW * TS * 0.6, t: G.content.t }, yb = G.mine.piles[0].y + 40;
  for (const st of seats(S ? S.n : 4, true)) {
    for (const pl of st.piles) { const b = pileBox(pl); c.l = Math.min(c.l, b.l - 6); c.r = Math.max(c.r, b.r + 6); }
    c.l = Math.min(c.l, st.plate.x - 105 * PLATE_K); c.r = Math.max(c.r, st.plate.x + 105 * PLATE_K);
    if (st !== seats(S ? S.n : 4, true)[0] && !st.plate.side) c.t = Math.min(c.t, st.plate.y - 70 * PLATE_K);
  }
  // a side player's plate stays below the bar (only the top player's may rise into its middle)
  const sides = seats(S ? S.n : 4, true).filter(st => st.plate.side)
    .map((st, i) => probe(`fitSide${i}`, { x: st.plate.x, y: st.plate.y - 70 * PLATE_K + CH * 0.2, s: 0.4 }));
  const myPlate = seats(S ? S.n : 4, true)[0].plate;
  const ps = [probe("fitHandL", handPose(0, 8)), probe("fitHandR", handPose(7, 8)),
              probe("fitTL", { x: c.l + CW * 0.2, y: c.t + CH / 2, s: 0.4 }), probe("fitTR", { x: c.r - CW * 0.2, y: c.t + CH / 2, s: 0.4 }),
              probe("fitBL", { x: c.l + CW * 0.2, y: yb, s: 0.4 }), probe("fitBR", { x: c.r - CW * 0.2, y: yb, s: 0.4 }),
              probe("fitPlate", { x: myPlate.x - 115 * PLATE_K + CW * 0.2, y: myPlate.y, z: 30, rx: -tilt, s: 0.4 })];
  const narrow = innerWidth < 600;
  // room kept at the top: the bar's height, and headroom over the highest plate. Sideways
  // phones let the top plate rise into the bar's empty middle.
  const top = G.fitTop ?? (innerHeight < 500 || narrow ? 34 : 46), bottom = innerHeight - (narrow ? 110 : 8);
  const pad = G.fitPad ?? 34;
  const crop = G.handCrop || 1;          // how much of the hand must show
  const bar = innerHeight < 500 || narrow ? 34 : 46;
  const measure = () => {
    const rs = ps.map((p, i) => { const r = p.getBoundingClientRect();
      return i < 2 ? { left: r.left, right: r.right, top: r.top, bottom: r.top + r.height * crop } : r; });
    const st = sides.map(p => p.getBoundingClientRect().top - Math.max(0, bar - top));
    return { l: Math.min(...rs.map(r => r.left)), r: Math.max(...rs.map(r => r.right)),
             t: Math.min(...rs.map(r => r.top), ...st) - pad, b: Math.max(...rs.map(r => r.bottom)) };
  };
  let f = 1, dy = 0;
  for (let i = 0; i < 3; i++) {
    root.setProperty("--fit", f); root.setProperty("--dy", `${dy}px`);
    const u = measure();
    f *= Math.min(innerWidth * 0.99 / (u.r - u.l), (bottom - top) / (u.b - u.t));
    root.setProperty("--fit", f);
    const v = measure();
    dy += (top + bottom) / 2 - (v.t + v.b) / 2;
  }
  root.setProperty("--fit", f); root.setProperty("--dy", `${dy}px`);
  world.offsetWidth;
  world.style.transition = "";
  nudgePlates();
}
// The opponents' plates, after they're drawn or the view changes:
// - brought forward toward you (PLATE_LIFT, in their own facing-you frame), then shrunk
//   and slid back to the very place and size they had, so no card on the table is ever
//   nearer and drawn over one;
// - a plate grows upward from its foot as it gains chips or shown cards: one that would
//   run off the top of the screen, or under the bar's buttons, comes down just enough.
const PLATE_LIFT = 220;
const lifts = new Map();                         // seat -> {lx, ly, lz, ls}: the plate's
function nudgePlates() {
  if (!S) return;
  const bar = [...document.querySelectorAll("#topbar button, #topbar #info")].map(e => e.getBoundingClientRect()).filter(r => r.width);
  const mid = (r) => [r.left + r.width / 2, r.top + r.height];
  S.players.forEach((p, seat) => {
    const pl = p._plate;
    if (!seat || !pl || !pl.isConnected) return;
    const set = (v) => { for (const [k, x] of Object.entries(v)) pl.style.setProperty(`--${k}`, k === "ls" ? x.toFixed(4) : `${x.toFixed(1)}px`); };
    const L = { lx: 0, ly: 0, lz: 0, ls: 1, nudge: 0 };
    set(L);
    const r0 = pl.getBoundingClientRect();
    if (!r0.height) return;
    L.lz = PLATE_LIFT; set(L);
    for (let i = 0; i < 2; i++) {                // back to its size and place (its foot)
      const r = pl.getBoundingClientRect();
      L.ls *= r0.height / r.height; set(L);
      const r2 = pl.getBoundingClientRect(), k = pl.offsetHeight * PLATE_K * L.ls / r2.height;
      const [x0, y0] = mid(r0), [x2, y2] = mid(r2);
      L.lx += (x0 - x2) * k; L.ly += (y0 - y2) * k; set(L);
    }
    const r = pl.getBoundingClientRect();
    let lim = 4;
    for (const b of bar) if (b.left < r.right && b.right > r.left) lim = Math.max(lim, b.bottom + 4);
    if (r.top < lim) { L.nudge = (lim - r.top) * pl.offsetHeight / r.height; set(L); }
    lifts.set(seat, L);
  });
}
// a label by an opponent's plate (what they say): brought forward with it
function liftLike(seat, node) {
  const L = lifts.get(seat);
  if (!seat || !L) return node;
  node.classList.add("lifted");
  for (const k of ["lx", "ly", "lz"]) node.style.setProperty(`--${k}`, `${L[k]}px`);
  node.style.setProperty("--ls", L.ls);
  return node;
}
let deepNow = null;
function relayout() {
  const deep = innerHeight > innerWidth * 1.15, short = !deep && innerHeight < 500;
  const shape = deep ? "deep" : short ? "short" : "wide";
  if (shape !== deepNow) {
    deepNow = shape;
    setGeometry(deep, short);
    fit();
    drawDirection();
    if (S) layoutAll();
  } else fit();
}
addEventListener("resize", relayout);
// Full screen, where the browser allows it (not on iPhones: there, Add to Home Screen
// opens the game without the browser's bars)
{
  const d = document, root = d.documentElement;
  const can = d.fullscreenEnabled || d.webkitFullscreenEnabled;
  const isFull = () => !!(d.fullscreenElement || d.webkitFullscreenElement);
  const fsBtn = $("#fsBtn");
  const standalone = matchMedia("(display-mode: fullscreen), (display-mode: standalone)").matches || navigator.standalone;
  if (can && !standalone) {
    fsBtn.classList.remove("hidden");
    fsBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
    fsBtn.onclick = async () => {
      try {
        if (isFull()) await (d.exitFullscreen || d.webkitExitFullscreen).call(d);
        else await (root.requestFullscreen || root.webkitRequestFullscreen).call(root, { navigationUI: "hide" });
      } catch { toast("This browser won't go full screen"); }
    };
    const mark = () => { fsBtn.innerHTML = isFull() ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>' : '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'; fsBtn.title = isFull() ? "Leave full screen" : "Full screen"; };
    d.addEventListener("fullscreenchange", mark); d.addEventListener("webkitfullscreenchange", mark);
  }
}
$("#settingsBtn").onclick = () => { $("#settings").classList.toggle("hidden"); if (!$("#settings").classList.contains("hidden")) renderCpuLevels(); };
// the computer players' levels, which you (or the host) can change mid-game: each plays its
// next move at the new level
async function renderCpuLevels() {
  const box = $("#cpuLevels");
  box.innerHTML = "";
  const r = await api("/api/cpus");
  if (!r || !r.can_set || !r.cpus.length) return;
  box.append(el("div", "sub", "Computer players"));
  for (const c of r.cpus) {
    const lab = el("label", "", `<span class="cpuname">${c.name}</span>`);
    const sel = el("select");
    for (const l of r.levels) { const o = el("option", "", l.name); o.value = l.name; if (l.name === c.level) o.selected = true; sel.append(o); }
    sel.onchange = async () => {
      sel.disabled = true;
      const v = await api("/api/setcpu", { seat: c.seat, level: sel.value });
      if (v && S && v.players) {             // new names on the plates; the next move is at the new level
        S.players.forEach((p, i) => { if (v.players[i]) { p.name = v.players[i].name; p.kind = v.players[i].kind; } });
        renderLabels();
        roster = null;                       // the new-game dialog starts from these
      }
      renderCpuLevels();
    };
    lab.append(sel); box.append(lab);
  }
}
$("#settingsClose").onclick = () => $("#settings").classList.add("hidden");
$("#speed").onchange = (e) => { speed = +e.target.value; localStorage.setItem("gs-speed", speed); };
$("#tilt").oninput = (e) => { tilt = +e.target.value; localStorage.setItem("gs-tilt", tilt); fit(); if (S) layoutAll(); };
$("#soundOn").onchange = (e) => { setSound(e.target.checked); if (e.target.checked) { unlock(); sfx.tick(); } };
$("#motionOn").onchange = (e) => setReduced(!e.target.checked);
let hintsOn = localStorage.getItem("gs-hints") === "on";
$("#hintsOn").onchange = (e) => { hintsOn = e.target.checked; localStorage.setItem("gs-hints", hintsOn ? "on" : "off"); renderPrompt(); };

let roster = null;
async function openNew() {
  roster = roster || await api("/api/roster");
  if (!roster) return;
  const picks = $("#seatPicks");
  const current = S ? S.players.slice(1).map(p => p.name.replace(/ \d+$/, "")) : roster.seats;
  const draw = (names) => {
    picks.innerHTML = "";
    names.forEach((nm, i) => {
      const lab = el("label", "", `<span style="width:70px">Player ${i + 1}</span>`);
      const sel = el("select");
      for (const p of roster.players) { const o = el("option", "", p.name); o.value = p.name; if (p.name === nm) o.selected = true; sel.append(o); }
      lab.append(sel); picks.append(lab);
    });
  };
  draw(current.filter(n => roster.players.some(p => p.name === n)).length === current.length ? current : roster.seats);
  $("#addSeat").onclick = () => { const v = [...picks.querySelectorAll("select")].map(s => s.value); if (v.length < 5) draw([...v, roster.default]); };
  $("#removeSeat").onclick = () => { const v = [...picks.querySelectorAll("select")].map(s => s.value); if (v.length > 2) draw(v.slice(0, -1)); };
  $("#newDialog").classList.remove("hidden");
}
$("#newgame").onclick = () => (OPTS.newGame ? OPTS.newGame() : openNew());
$("#newCancel").onclick = () => $("#newDialog").classList.add("hidden");
$("#newStart").onclick = async () => {
  unlock();
  const names = [...$("#seatPicks").querySelectorAll("select")].map(s => s.value);
  $("#newDialog").classList.add("hidden");
  stopLoop = true;
  for (let i = 0; busy && i < 300; i++) await new Promise(r => setTimeout(r, 50));
  stopLoop = false;
  if (busy) return;
  busy = true;
  S = null;
  try {
    const r = await api("/api/new", { cpus: names });
    if (r) await show(r);
  } finally { busy = false; }
  loop();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") { closeMenu(); $("#refDialog").classList.add("hidden"); return; }
  if (!S || busy || e.ctrlKey || e.metaKey || e.altKey || e.target.closest("input, select")) return;
  const k = e.key.toLowerCase();
  const has = (id) => S.legal.some(a => a.id === id);
  const keyAct = { g: 157, s: 158, f: 159, y: 160 }[k];
  if (S.your_turn && keyAct && has(keyAct)) return act(keyAct);
  if (k === "h" && $("#hintBtn")) return hint();
  if (k === "l") return $("#logBtn").click();
  if (k === "n" && S.result) return nextHand();
  if (/^[1-9]$/.test(k) && S.your_turn) {
    const i = +k - 1;
    if (S.phase === "play") {
      const c = S.hand[i], el2 = c && cards.get(c.id);
      if (el2) { pointer = "keys"; el2.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
    } else if (hovering) {
      const o = hovering.options[i];
      if (o !== undefined) { clearOptions(); act(109 + o); }
    }
  }
});
document.addEventListener("pointerdown", unlock, { once: true });

// ------------------------------------------------------------------ a closer look at captured cards
function showCaptures(seat) {
  if (!S) return;
  const p = S.players[seat];
  const groups = PILES.map(k => {
    const pl = p.piles[k];
    const goal = k === "bright" ? 3 : pl.goal;
    const imgs = pl.cards.map(c => `<img src="${c.img}" alt="${c.name}" title="${c.name}">`).join("") || `<span class="none">none yet</span>`;
    return `<div class="capgroup"><div class="caphead"><b>${PILE_NAME[k]}</b> ${pl.count}/${goal}` +
      (pl.points ? ` · <span class="pts">${pl.points} pt</span>` : "") + (pl.notes.length ? ` · ${pl.notes.join(", ")}` : "") +
      `</div><div class="capcards">${imgs}</div></div>`;
  }).join("");
  const rev = seat !== 0 && p.revealed.length ? `<div class="capgroup"><div class="caphead"><b>Shown from the hand</b> (shaken)</div><div class="capcards">${p.revealed.map(c => `<img src="${c.img}" alt="">`).join("")}</div></div>` : "";
  $("#capBody").innerHTML = `<h2>${seat === 0 ? "Your" : p.name + "'s"} cards <small>${p.score} pt</small></h2>${groups}${rev}
    <div class="actions"><button class="primary" id="capClose">Close</button></div>`;
  $("#capDialog").classList.remove("hidden");
  $("#capClose").onclick = () => $("#capDialog").classList.add("hidden");
}
$("#capDialog").onclick = (e) => { if (e.target.id === "capDialog") $("#capDialog").classList.add("hidden"); };

// ------------------------------------------------------------------ the cards, month by month (for learning)
const CARD_KIND = { bright: "Bright", animal: "Animal", ribbon: "Ribbon", junk: "Junk" };
function cardLabel(c) {
  if (c.sake) return "Animal or ×2 junk";
  if (c.double) return "Double junk";
  if (c.kind === "bright") return c.rain ? "Bright (rain)" : "Bright";
  if (c.kind === "animal") return c.bird ? "Animal · bird" : "Animal";
  if (c.kind === "ribbon") return c.set ? `${c.set[0].toUpperCase() + c.set.slice(1)} ribbon` : "Ribbon";
  return CARD_KIND[c.kind];
}
function showReference() {
  const months = MONTH_NAMES.map((name, m) => {
    const cs = [0, 1, 2, 3].map(j => cardJson(4 * m + j));
    return `<div class="refmonth"><div class="caphead"><b>${m + 1}</b> ${name.replace(/^\w+ /, "")}</div>
      <div class="capcards">${cs.map(c => `<figure class="k-${c.double || c.sake ? "double" : c.kind}${c.set ? " s-" + c.set : ""}">
        <img src="${c.img}" alt="${c.name}" title="${c.name}"><figcaption>${cardLabel(c)}</figcaption></figure>`).join("")}</div></div>`;
  }).join("");
  $("#refBody").innerHTML = `<h2>The cards <small>4 to a month</small></h2>
    <p class="refnote">Match a card with one of the same month. Sets that score: 3+ brights (광), 5 animals (열끗),
    the 3 birds (고도리), 5 ribbons (띠), 3 red, 3 blue or 3 plain ribbons (홍단, 청단, 초단), 10 junk (피).</p>
    <div class="refgrid">${months}</div>
    <div class="actions"><button class="primary" id="refClose">Close</button></div>`;
  $("#refDialog").classList.remove("hidden");
  $("#refClose").onclick = () => $("#refDialog").classList.add("hidden");
}
$("#refBtn").onclick = showReference;
$("#refDialog").onclick = (e) => { if (e.target.id === "refDialog") $("#refDialog").classList.add("hidden"); };

function setLook(name) {
  if (!LOOKS[name]) return;
  lookName = name; LOOK = LOOKS[name]; TS = LOOK.table;
  localStorage.setItem("gs-look", name);
  tilt = LOOK.tilt; localStorage.setItem("gs-tilt", tilt); $("#tilt").value = String(tilt);
  deepNow = null;
  relayout();
  drawDirection();
  if (S) { layoutAll(); drawDeck(S.pile_size); }
}
$("#look").onchange = (e) => setLook(e.target.value);

// ------------------------------------------------------------------ start
// opts: code (room), cover(seat) for the host, onEnded(), newGame() and newLabel for the
// New game button (solo and the Python server open the CPU picker)
let started = false;
// ------------------------------------------------------------------ the table's look
// The dealer picks it for everyone (a winner's bonus: the winner deals next): a table, a
// blanket over it, and the cards (skins.js; drawn by table.css).
let skin = { ...DEFAULT_SKIN };
function applySkin(v) {
  skin = readSkin(v);
  const d = document.documentElement.dataset;
  d.table = skin.table; d.cloth = skin.cloth; d.cards = skin.cards;
}
const sameSkin = (a, b) => JSON.stringify(readSkin(a)) === JSON.stringify(readSkin(b));
const iDeal = () => !!(S && S.players[0] && S.players[0].dealer);
function drawSkinBtn() {
  const b = $("#skinBtn");
  b.classList.toggle("hidden", !S);
  b.title = iDeal() ? "Pick the table (you're dealing)" : "The dealer picks the table";
  b.classList.toggle("mine", iDeal());
  nudgePlates();                                 // the bar's buttons may have moved
}
// each preview shows its own choice only: it names all three parts, so none carry over
const preview = (part, name) => {
  const look = { ...skin, cloth: "none", [part]: name };
  const at = `data-table="${look.table}" data-cloth="${look.cloth}" data-cards="${look.cards}"`;
  if (part === "cards") return `<span class="tile cards" ${at}><i></i><b></b></span>`;
  if (part === "cloth") return `<span class="tile cloth${name === "none" ? " bare" : ""}" ${at}></span>`;
  return `<span class="tile table" ${at}></span>`;
};
function openSkins() {
  closeMenu();
  const m = el("div", "menu skins" + (iDeal() ? "" : " locked")); m.id = "menu";
  m.onclick = (e) => e.stopPropagation();          // stays open for the next choice
  m.append(el("div", "sub", iDeal() ? "You're dealing: pick the table" : `${dealerName()} is dealing and picks the table`));
  const heads = { table: "Table", cloth: "Blanket", cards: "Cards" };
  for (const [part, list] of Object.entries(SKIN_PARTS)) {
    m.append(el("h4", "", heads[part]));
    const grid = el("div", "swatches");
    for (const k of list) {
      const b = el("button", "swatch" + (k.name === skin[part] ? " on" : ""), `${preview(part, k.name)}<span>${k.label}${k.ko ? `<small>${k.ko}</small>` : ""}</span>`);
      b.disabled = !iDeal();
      b.onclick = () => {
        pickSkin({ [part]: k.name });
        grid.querySelectorAll(".swatch").forEach(x => x.classList.toggle("on", x === b));
      };
      grid.append(b);
    }
    m.append(grid);
  }
  const r = $("#skinBtn").getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(innerWidth - 328, r.right - 320))}px`; m.style.top = `${r.bottom + 6}px`;
  document.body.append(m);
  setTimeout(() => document.addEventListener("click", closeMenu, { once: true }), 0);
}
const dealerName = () => { const d = S && S.players.find(p => p.dealer); return d ? d.name : "The dealer"; };
async function pickSkin(part) {
  if (!iDeal()) return;
  const before = skin;
  applySkin({ ...skin, ...part });
  saveSkin(skin);
  if (!backend.shared) return;                    // the Python server: just this screen
  try { await backend.call("/api/skin", { skin: part }); }
  catch (e) { applySkin(before); toast(String(e.message || e)); }
}
// Reactions: shown by the sender's name on everyone's screen
const REACTS = ["아이고!", "ㅋㅋㅋ", "👏", "😱", "😤", "Nice!", "Go! Go!", "🙏"];
let lastReact = 0;
function openReacts() {
  closeMenu();
  const m = el("div", "menu reacts"); m.id = "menu";
  for (const r of REACTS) { const b = el("button", "react", r); b.onclick = () => { closeMenu(); sendReact(r); }; m.append(b); }
  const r = $("#reactBtn").getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(innerWidth - 250, r.left - 100))}px`; m.style.top = `${r.bottom + 6}px`;
  document.body.append(m);
  setTimeout(() => document.addEventListener("click", closeMenu, { once: true }), 0);
}
async function sendReact(r) {
  if (Date.now() - lastReact < 1200 || !S) return;
  lastReact = Date.now();
  showReact(0, r);
  if (backend.shared) { try { await backend.call("/api/react", { r }); } catch { /* it showed here */ } }
}
function showReact(seat, r) {
  if (!S || !S.players[seat]) return;
  const g = seats(S.n)[seat].plate;
  // over your plate; under the others' (theirs sit near the top of the screen)
  const node = el("div", "speech react" + (/^\p{Extended_Pictographic}/u.test(r) ? " emoji" : "") + (seat ? " below" : ""), r);
  const b = billboard(g.x, seat ? g.y + 12 : g.y - 70 * PLATE_K, 130, liftLike(seat, node));
  b.animate([{ opacity: 0, transform: b.style.transform + " scale(.6)" }, { opacity: 1, transform: b.style.transform + " scale(1.08)", offset: 0.08 },
             { opacity: 1, transform: b.style.transform, offset: 0.16 }, { opacity: 1, transform: b.style.transform, offset: 0.85 }, { opacity: 0, transform: b.style.transform }],
            { duration: 2600 }).finished.then(() => b.remove());
}
function onNotice(m) {
  if (m.kind === "peek" && m.seat !== 0) setPeek(m.seat, m.i, m.of);
  else if (m.kind === "react" && m.seat !== 0) showReact(m.seat, m.r);
  else if (m.kind === "skin") applySkin(m.skin);
}
$("#skinBtn").onclick = (e) => { e.stopPropagation(); $("#menu.skins") ? closeMenu() : openSkins(); };
$("#reactBtn").onclick = (e) => { e.stopPropagation(); $("#menu.reacts") ? closeMenu() : openReacts(); };

export async function startTable(be, opts = {}) {
  backend = be; OPTS = opts;
  be.onNotice = onNotice;
  applySkin(be.shared ? skin : savedSkin());
  $("#newgame").textContent = opts.newLabel || "New game";
  $("#newgame").classList.toggle("hidden", opts.newGame === false);
  $("#table-ui").classList.remove("hidden");
  stopLoop = true;
  for (let i = 0; busy && i < 300; i++) await new Promise(r => setTimeout(r, 50));
  stopLoop = false;
  S = null;
  if (!started) {
    started = true;
    speed = +(localStorage.getItem("gs-speed") || 1);
    $("#speed").value = String(speed);
    $("#tilt").value = String(tilt);
    $("#soundOn").checked = sound.on;
    $("#motionOn").checked = !motion.reduced;
    $("#hintsOn").checked = hintsOn;
    $("#look").value = lookName;
  }
  relayout();
  drawDirection();
  busy = true;
  try { const r = await api("/api/state"); if (r) await show(r); } finally { busy = false; }
  loop();
}
export function stopTable() { stopLoop = true; $("#resultDialog").classList.add("hidden"); }

// money when the room plays for stakes, else points
function money(points, unitOnly = false) {
  const st = S && S.room && S.room.stakes;
  const sign = points > 0 && !unitOnly ? "+" : points < 0 ? "−" : "";
  if (!st) return `${sign}${Math.abs(points)}`;
  const v = Math.abs(points) * st.amount;
  const u = st.unit || "";
  const num = v.toLocaleString();
  return /^[A-Za-z]/.test(u) ? `${sign}${num} ${u}` : `${sign}${u}${num}`;
}

// arrows around the table's ring: play goes counterclockwise (to your right, then away)
function drawDirection() {
  let svg = $("#direction");
  if (!svg) { svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"); svg.id = "direction"; $("#felt").append(svg); }
  const w = G.ring[0] + 70, h = G.ring[1] + 70, rx = w / 2 - 4, ry = h / 2 - 4;
  svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
  svg.style.width = `${w}px`; svg.style.height = `${h}px`;
  let out = "";
  for (const deg of [60, -30, -120, 150]) {
    const t = deg * Math.PI / 180;
    const x = w / 2 + rx * Math.cos(t), y = h / 2 + ry * Math.sin(t);
    const ang = Math.atan2(-ry * Math.cos(t), rx * Math.sin(t)) * 180 / Math.PI;   // the way θ decreases
    out += `<path d="M -11 -9 L 9 0 L -11 9 L -6 0 Z" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${ang.toFixed(1)})"/>`;
  }
  svg.innerHTML = `<title>Play goes counterclockwise</title>${out}`;
}
window.gsDebug = () => ({ S, cards: [...cards.keys()], hovering: hovering && { id: hovering.id, options: hovering.options },
  tableSlots, blindTarget, setStacks: (pairs) => { STK = new Map(pairs); }, fromFan, cardEl, setPeek, relabel: () => renderLabels(),
  backend });
