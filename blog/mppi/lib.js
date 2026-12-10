// Shared pieces for the MPPI post's widgets: a tiny world, a constant-
// speed unicycle steered by turn rate, its cost, the sampling routine,
// and the drawing/slider helpers. Every widget runs the same rollout
// and cost so numbers are comparable from one figure to the next.

export const DT = 0.05;
export const H = 40; // 2 s horizon
export const SPEED = 2.6; // m/s, constant: the only control is turn rate
export const W_MAX = 4; // rad/s turn-rate limit
export const COST = { dist: 1, hit: 60, terminal: 2 };

export const COLORS = {
  ink: "#212529",
  grid: "#ededed",
  axis: "#c4c4c4",
  label: "#666",
  obstacle: "#dee2e6",
  obstacleEdge: "#868e96",
  goal: "#099268",
  plan: "#c2255c",
  prev: "#7048e8",
  best: "#e8590c",
  hit: "240,140,0",
  lo: [206, 212, 218],
  hi: [42, 120, 214],
};

export function makeWorld() {
  return {
    w: 6,
    h: 3.2,
    start: [0.45, 1.6, 0],
    goal: { x: 5.55, y: 1.6 },
    obstacles: [{ x: 3, y: 1.6, r: 0.55 }],
  };
}

const clampW = (w) => (w < -W_MAX ? -W_MAX : w > W_MAX ? W_MAX : w);

// Simulates one turn-rate sequence. Writes positions into `pos`
// (length 2(H+1)) if given and returns the total cost.
// Clamps `omega` in place, so the caller is left holding the controls
// that were actually applied.
export function rollout(world, omega, pos) {
  let [x, y, th] = world.start;
  const { goal, obstacles } = world;
  if (pos) {
    pos[0] = x;
    pos[1] = y;
  }
  let S = 0;
  let hit = 0;
  for (let t = 0; t < H; t++) {
    const w = (omega[t] = clampW(omega[t]));
    th += w * DT;
    x += SPEED * Math.cos(th) * DT;
    y += SPEED * Math.sin(th) * DT;
    if (pos) {
      pos[2 * t + 2] = x;
      pos[2 * t + 3] = y;
    }
    S += COST.dist * Math.hypot(x - goal.x, y - goal.y) * DT;
    // The frame is just a view, not a wall: only obstacles count.
    let inside = false;
    for (const o of obstacles) {
      if ((x - o.x) ** 2 + (y - o.y) ** 2 < o.r * o.r) inside = true;
    }
    if (inside) {
      S += COST.hit * DT;
      hit = 1;
    }
  }
  S += COST.terminal * Math.hypot(x - goal.x, y - goal.y);
  rollout.hit = hit;
  return S;
}

export function gaussian() {
  let u = 0;
  while (u === 0) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}

// K perturbed copies of `base`. beta > 0 makes the noise an AR(1)
// process with the same per-step variance but correlated in time.
export function sampleAround(base, K, sigma, beta = 0) {
  const keep = Math.sqrt(1 - beta * beta);
  const out = [];
  for (let k = 0; k < K; k++) {
    const v = new Float64Array(H);
    let e = gaussian();
    for (let t = 0; t < H; t++) {
      if (t > 0) e = beta * e + keep * gaussian();
      v[t] = base[t] + sigma * e;
    }
    out.push(v);
  }
  return out;
}

// Rolls out every sample; returns {costs, hits, pos[]}.
export function evaluate(world, samples) {
  const costs = new Float64Array(samples.length);
  const hits = new Uint8Array(samples.length);
  const pos = samples.map((v, k) => {
    const p = new Float32Array(2 * (H + 1));
    costs[k] = rollout(world, v, p);
    hits[k] = rollout.hit;
    return p;
  });
  return { costs, hits, pos };
}

export function softmaxWeights(costs, lambda) {
  let rho = Infinity;
  for (const c of costs) rho = Math.min(rho, c);
  const w = Array.from(costs, (c) => Math.exp(-(c - rho) / lambda));
  const eta = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / eta);
}

export const ess = (w) => 1 / w.reduce((a, b) => a + b * b, 0);

export function weightedMean(samples, w) {
  const U = new Float64Array(H);
  samples.forEach((v, k) => {
    if (w[k] < 1e-12) return;
    for (let t = 0; t < H; t++) U[t] += w[k] * v[t];
  });
  return U;
}

// ---------------------------------------------------------------- canvas

export function fitCanvas(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const r = canvas.getBoundingClientRect();
  const W = Math.max(1, Math.round(r.width * dpr));
  const Hh = Math.max(1, Math.round(r.height * dpr));
  if (canvas.width !== W || canvas.height !== Hh) {
    canvas.width = W;
    canvas.height = Hh;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width: W / dpr, height: Hh / dpr };
}

// Weight -> stroke style. sqrt spreads out the low end, where most
// samples live.
export function weightStyle(rel) {
  const t = Math.min(1, Math.sqrt(Math.max(0, rel)));
  const [r0, g0, b0] = COLORS.lo;
  const [r1, g1, b1] = COLORS.hi;
  const m = (a, b) => Math.round(a + (b - a) * t);
  return { color: `rgba(${m(r0, r1)},${m(g0, g1)},${m(b0, b1)},${0.3 + 0.65 * t})`, width: 0.8 + 1.4 * t };
}

// A map of the world with draggable obstacles and goal. `draw(layers)`
// takes a callback that receives (ctx, tf) to paint rollouts on top of
// the grid but beneath the obstacles' outlines.
export function createWorldView(canvas, world, { onEdit, editable = true } = {}) {
  let tf;
  let drag = null;
  let hover = null;
  let paint = () => {};

  function layout(width, height) {
    const pad = 6;
    const s = Math.min((width - 2 * pad) / world.w, (height - 2 * pad) / world.h);
    const ox = (width - world.w * s) / 2;
    const oy = (height - world.h * s) / 2;
    tf = {
      s,
      x: (x) => ox + x * s,
      y: (y) => oy + (world.h - y) * s,
      inv: (px, py) => [(px - ox) / s, world.h - (py - oy) / s],
    };
  }

  function pick(px, py) {
    const g = world.goal;
    if (Math.hypot(px - tf.x(g.x), py - tf.y(g.y)) < 13) return { kind: "goal" };
    for (let i = world.obstacles.length - 1; i >= 0; i--) {
      const o = world.obstacles[i];
      const d = Math.hypot(px - tf.x(o.x), py - tf.y(o.y));
      if (Math.abs(d - o.r * tf.s) < 7) return { kind: "rim", i };
      if (d < o.r * tf.s) return { kind: "obs", i };
    }
    return null;
  }

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };

  if (editable) {
    canvas.addEventListener("pointerdown", (e) => {
      const [px, py] = local(e);
      const t = pick(px, py);
      if (!t) return;
      const [wx, wy] = tf.inv(px, py);
      drag = { ...t };
      if (t.kind === "obs") drag.off = [world.obstacles[t.i].x - wx, world.obstacles[t.i].y - wy];
      canvas.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    canvas.addEventListener("pointermove", (e) => {
      const [px, py] = local(e);
      if (!drag) {
        const t = pick(px, py);
        canvas.style.cursor = !t ? "default" : t.kind === "rim" ? "ew-resize" : "grab";
        if (JSON.stringify(t) !== JSON.stringify(hover)) {
          hover = t;
          draw();
        }
        return;
      }
      let [wx, wy] = tf.inv(px, py);
      wx = Math.min(world.w, Math.max(0, wx));
      wy = Math.min(world.h, Math.max(0, wy));
      if (drag.kind === "goal") Object.assign(world.goal, { x: wx, y: wy });
      else if (drag.kind === "obs") Object.assign(world.obstacles[drag.i], { x: wx + drag.off[0], y: wy + drag.off[1] });
      else {
        const o = world.obstacles[drag.i];
        o.r = Math.min(1.4, Math.max(0.15, Math.hypot(wx - o.x, wy - o.y)));
      }
      onEdit?.();
    });
    const end = () => {
      drag = null;
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("pointerleave", () => {
      if (hover && !drag) {
        hover = null;
        draw();
      }
    });
  }

  function draw(fn) {
    if (fn) paint = fn;
    const { ctx, width, height } = fitCanvas(canvas);
    layout(width, height);
    ctx.clearRect(0, 0, width, height);
    // grid
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0.5; x < world.w; x += 0.5) {
      ctx.moveTo(Math.round(tf.x(x)) + 0.5, tf.y(0));
      ctx.lineTo(Math.round(tf.x(x)) + 0.5, tf.y(world.h));
    }
    for (let y = 0.5; y < world.h; y += 0.5) {
      ctx.moveTo(tf.x(0), Math.round(tf.y(y)) + 0.5);
      ctx.lineTo(tf.x(world.w), Math.round(tf.y(y)) + 0.5);
    }
    ctx.stroke();
    // obstacles under the rollouts so the rollouts' fate is visible
    for (const [i, o] of world.obstacles.entries()) {
      ctx.beginPath();
      ctx.arc(tf.x(o.x), tf.y(o.y), o.r * tf.s, 0, 2 * Math.PI);
      ctx.fillStyle = hover?.i === i || drag?.i === i ? "#ced4da" : COLORS.obstacle;
      ctx.fill();
    }
    ctx.save();
    ctx.beginPath();
    ctx.rect(tf.x(0), tf.y(world.h), world.w * tf.s, world.h * tf.s);
    ctx.clip();
    paint(ctx, tf);
    ctx.restore();
    for (const o of world.obstacles) {
      ctx.beginPath();
      ctx.arc(tf.x(o.x), tf.y(o.y), o.r * tf.s, 0, 2 * Math.PI);
      ctx.strokeStyle = COLORS.obstacleEdge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.strokeStyle = COLORS.obstacleEdge;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tf.x(0), tf.y(world.h), world.w * tf.s, world.h * tf.s);
    // goal
    const gx = tf.x(world.goal.x);
    const gy = tf.y(world.goal.y);
    ctx.fillStyle = COLORS.goal + "22";
    ctx.beginPath();
    ctx.arc(gx, gy, hover?.kind === "goal" ? 14 : 11, 0, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = COLORS.goal;
    ctx.lineWidth = 2;
    for (const r of [8, 3.5]) {
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, 2 * Math.PI);
      ctx.stroke();
    }
    // robot at the start
    const [sx, sy, sth] = world.start;
    ctx.save();
    ctx.translate(tf.x(sx), tf.y(sy));
    ctx.rotate(-sth);
    ctx.fillStyle = COLORS.ink;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(1, -4);
    ctx.lineTo(6, 0);
    ctx.lineTo(1, 4);
    ctx.fill();
    ctx.restore();
  }

  new ResizeObserver(() => draw()).observe(canvas);
  return { draw, tf: () => tf };
}

export function tracePath(ctx, tf, pos) {
  ctx.moveTo(tf.x(pos[0]), tf.y(pos[1]));
  for (let i = 2; i < pos.length; i += 2) ctx.lineTo(tf.x(pos[i]), tf.y(pos[i + 1]));
}

// Draws rollouts lightest first so heavy ones end up on top.
export function drawRollouts(ctx, tf, pos, weights, hits) {
  const wmax = Math.max(...weights, 1e-300);
  const order = weights.map((w, k) => k).sort((a, b) => weights[a] - weights[b]);
  ctx.lineJoin = "round";
  for (const k of order) {
    const rel = weights[k] / wmax;
    const st = hits && hits[k] && rel < 0.02 ? { color: `rgba(${COLORS.hit},0.25)`, width: 0.8 } : weightStyle(rel);
    ctx.beginPath();
    tracePath(ctx, tf, pos[k]);
    ctx.strokeStyle = st.color;
    ctx.lineWidth = st.width;
    ctx.stroke();
  }
}

export function drawPlan(ctx, tf, pos, color, { width = 3, dash } = {}) {
  ctx.save();
  ctx.beginPath();
  tracePath(ctx, tf, pos);
  ctx.setLineDash(dash ?? []);
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = width + 3;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------- controls

export function el(tag, attrs = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  e.append(...children);
  return e;
}

// Slider on a linear or log scale. Returns the row element.
export function slider({ label, min, max, value, log = false, step, format = (v) => v, oninput }) {
  const out = el("output");
  const toS = (v) => (log ? (1000 * Math.log(v / min)) / Math.log(max / min) : v);
  const fromS = (s) => (log ? Number((min * (max / min) ** (s / 1000)).toPrecision(2)) : s);
  const input = el("input", {
    type: "range",
    min: log ? 0 : min,
    max: log ? 1000 : max,
    step: log ? 1 : step ?? (max - min) / 100,
  });
  input.value = toS(value);
  out.textContent = format(value);
  input.addEventListener("input", () => {
    const v = fromS(Number(input.value));
    out.textContent = format(v);
    oninput(v);
  });
  const row = el("label", { class: "w-slider" }, el("span", {}, label), out, input);
  row.set = (v) => {
    input.value = toS(v);
    out.textContent = format(v);
  };
  return row;
}

export function button(text, onclick, cls = "") {
  return el("button", { type: "button", class: cls, onclick }, text);
}

export function fmt(x, d = 2) {
  if (!Number.isFinite(x)) return "–";
  return Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) >= 10 ? x.toFixed(Math.max(0, d - 1)) : x.toFixed(d);
}
