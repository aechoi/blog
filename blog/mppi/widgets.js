// The interactive figures in the MPPI post. Each one mounts itself into
// an element with a matching data-widget attribute.
import {
  DT, H, W_MAX, COLORS, makeWorld, rollout, gaussian, sampleAround, evaluate, softmaxWeights, ess,
  weightedMean, fitCanvas, createWorldView, drawRollouts, drawPlan, tracePath, weightStyle, el, slider,
  button, fmt,
} from "./lib.js";

const K_LIST = [4, 8, 16, 32, 64, 128, 256, 512, 1024];
const kSlider = (value, oninput) =>
  slider({ label: "samples K", min: 0, max: K_LIST.length - 1, step: 1, value: K_LIST.indexOf(value),
    format: (i) => K_LIST[i], oninput: (i) => oninput(K_LIST[i]) });

function readout(pairs) {
  return pairs.map(([k, v]) => `<span><em>${k}</em> ${v}</span>`).join("");
}

// ------------------------------------------------------------------
// 1. The cost landscape over a two-number control: turn at rate a for
// the first second, then at rate b for the second.
function landscape(root) {
  const world = makeWorld();
  const N = 121;
  const heat = new Float64Array(N * N);
  const hitMap = new Uint8Array(N * N);
  const omega = new Float64Array(H);
  const val = (i) => -W_MAX + (2 * W_MAX * i) / (N - 1);
  const fill = (a, b) => {
    for (let t = 0; t < H; t++) omega[t] = t < H / 2 ? a : b;
  };
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      fill(val(i), val(j));
      heat[j * N + i] = rollout(world, omega);
      hitMap[j * N + i] = rollout.hit;
    }
  }
  // Colour scale from the cheapest plan to the 90th percentile, so the
  // valleys get most of the colour range rather than the far-off turns.
  const sorted = Float64Array.from(heat).sort();
  const lo = sorted[0];
  const hi = sorted[Math.floor(sorted.length * 0.9)];
  // viridis, sampled
  const STOPS = [[68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]];
  const cmap = (t) => {
    const x = Math.min(0.9999, Math.max(0, t)) * (STOPS.length - 1);
    const i = Math.floor(x);
    const f = x - i;
    return STOPS[i].map((c, k) => Math.round(c + (STOPS[i + 1][k] - c) * f));
  };
  const img = new ImageData(N, N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const t = Math.log(heat[j * N + i] / lo) / Math.log(hi / lo);
      let [r, g, b] = cmap(t);
      // Plans that hit the obstacle are washed out, so the cliff edges
      // read as edges.
      if (hitMap[j * N + i]) [r, g, b] = [r, g, b].map((c) => Math.round(c * 0.55 + 255 * 0.45));
      const o = ((N - 1 - j) * N + i) * 4; // b increases upward
      img.data.set([r, g, b, 255], o);
    }
  }
  const off = document.createElement("canvas");
  off.width = off.height = N;
  off.getContext("2d").putImageData(img, 0, 0);

  let a = 0;
  let b = 0;
  const heatCanvas = el("canvas", { class: "w-square" });
  const worldCanvas = el("canvas", { class: "w-world" });
  const info = el("div", { class: "w-readout" });
  root.append(
    el("div", { class: "w-grid2" },
      el("div", {}, heatCanvas, el("div", { class: "w-caption" }, "cost S(a, b): dark is cheap, bright is expensive, washed out means the plan hits the obstacle")),
      el("div", {}, worldCanvas, info)),
  );
  const view = createWorldView(worldCanvas, world, { editable: false });
  const pos = new Float32Array(2 * (H + 1));
  let box;

  function drawHeat() {
    const { ctx, width, height } = fitCanvas(heatCanvas);
    const pl = 34, pb = 30, pr = 6, pt = 6;
    const s = Math.min(width - pl - pr, height - pb - pt);
    box = { x: pl, y: pt, s };
    ctx.clearRect(0, 0, width, height);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, box.x, box.y, s, s);
    const sx = (v) => box.x + ((v + W_MAX) / (2 * W_MAX)) * s;
    const sy = (v) => box.y + s - ((v + W_MAX) / (2 * W_MAX)) * s;
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (const v of [-4, -2, 0, 2, 4]) ctx.fillText(v, sx(v), box.y + s + 4);
    ctx.fillText("a: turn rate, first second [rad/s]", box.x + s / 2, box.y + s + 16);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const v of [-4, -2, 0, 2, 4]) ctx.fillText(v, box.x - 5, sy(v));
    ctx.save();
    ctx.translate(10, box.y + s / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText("b: second second", 0, 0);
    ctx.restore();
    // marker
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(sx(a), sy(b), 6, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx(a), sy(b), 7.5, 0, 2 * Math.PI);
    ctx.stroke();
  }

  function update() {
    fill(a, b);
    const S = rollout(world, omega, pos);
    const hit = rollout.hit;
    view.draw((ctx, tf) => drawPlan(ctx, tf, pos, hit ? COLORS.best : COLORS.plan));
    drawHeat();
    info.innerHTML = readout([["a", fmt(a)], ["b", fmt(b)], ["S", fmt(S)], ["", hit ? "collides" : ""]]);
  }

  const pick = (e) => {
    if (!box) return;
    const r = heatCanvas.getBoundingClientRect();
    const fx = (e.clientX - r.left - box.x) / box.s;
    const fy = (e.clientY - r.top - box.y) / box.s;
    if (fx < 0 || fx > 1 || fy < 0 || fy > 1) return;
    a = -W_MAX + 2 * W_MAX * fx;
    b = W_MAX - 2 * W_MAX * fy;
    update();
  };
  heatCanvas.addEventListener("pointermove", pick);
  heatCanvas.addEventListener("pointerdown", pick);
  new ResizeObserver(update).observe(heatCanvas);
  update();
}

// ------------------------------------------------------------------
// 2. Random shooting: sample, simulate, keep the best.
function shooting(root) {
  const world = makeWorld();
  let K = 64;
  let sigma = 2;
  let samples, res, best;
  const history = [];
  let timer = null;

  const canvas = el("canvas", { class: "w-world" });
  const info = el("div", { class: "w-readout" });
  const autoBtn = button("Keep resampling", () => toggle());
  root.append(
    canvas,
    el("div", { class: "w-controls" },
      kSlider(K, (v) => { K = v; history.length = 0; resample(); }),
      slider({ label: "noise σ", min: 0.1, max: 8, log: true, value: sigma, format: (v) => `${fmt(v)} rad/s`,
        oninput: (v) => { sigma = v; history.length = 0; resample(); } }),
      el("div", { class: "w-buttons" }, button("Resample", () => resample(), "primary"), autoBtn)),
    info,
  );
  const view = createWorldView(canvas, world, { onEdit: () => { history.length = 0; rescore(); } });

  function rescore() {
    res = evaluate(world, samples);
    best = 0;
    res.costs.forEach((c, k) => { if (c < res.costs[best]) best = k; });
    draw();
  }
  function resample() {
    samples = sampleAround(new Float64Array(H), K, sigma);
    rescore();
    history.push(res.pos[best]);
    if (history.length > 15) history.shift();
    draw();
  }
  function toggle() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    } else timer = setInterval(resample, 220);
    autoBtn.textContent = timer ? "Stop" : "Keep resampling";
  }
  function draw() {
    const hits = res.hits.reduce((s, h) => s + h, 0);
    view.draw((ctx, tf) => {
      ctx.lineWidth = 1;
      for (let k = 0; k < K; k++) {
        ctx.beginPath();
        tracePath(ctx, tf, res.pos[k]);
        ctx.strokeStyle = res.hits[k] ? `rgba(${COLORS.hit},0.3)` : "rgba(134,142,150,0.35)";
        ctx.stroke();
      }
      for (const p of history.slice(0, -1)) drawPlan(ctx, tf, p, "rgba(42,120,214,0.35)", { width: 1.5 });
      drawPlan(ctx, tf, res.pos[best], "#2a78d6", { width: 3 });
    });
    info.innerHTML = readout([["best cost", fmt(res.costs[best])], ["samples that collide", `${hits} / ${K}`],
      ["", history.length > 1 ? "faint blue: winners of earlier draws" : ""]]);
  }
  resample();
}

// ------------------------------------------------------------------
// 3. Don't throw away the runners-up: how should they be combined?
function averaging(root) {
  const world = makeWorld();
  const K = 256;
  let sigma = 2;
  let mode = "softmax";
  let topk = 16;
  let lambda = 0.3;
  let samples, res;

  const canvas = el("canvas", { class: "w-world" });
  const info = el("div", { class: "w-readout" });
  const modes = [
    ["uniform", "plain average"],
    ["best", "best only"],
    ["elite", "top-k average"],
    ["softmax", "exponential"],
  ];
  const seg = el("div", { class: "w-seg" }, ...modes.map(([id, label]) =>
    button(label, () => { mode = id; sync(); draw(); })));
  const kRow = slider({ label: "k", min: 1, max: 128, step: 1, value: topk, oninput: (v) => { topk = v; draw(); } });
  const lRow = slider({ label: "temperature λ", min: 0.01, max: 100, log: true, value: lambda, format: (v) => fmt(v),
    oninput: (v) => { lambda = v; draw(); } });
  root.append(
    canvas,
    el("div", { class: "w-controls" },
      seg, kRow, lRow,
      el("div", { class: "w-buttons" }, button("Resample", () => resample(), "primary"))),
    info,
  );
  const view = createWorldView(canvas, world, { onEdit: () => { res = evaluate(world, samples); draw(); } });

  function sync() {
    [...seg.children].forEach((b, i) => b.classList.toggle("active", modes[i][0] === mode));
    kRow.style.display = mode === "elite" ? "" : "none";
    lRow.style.display = mode === "softmax" ? "" : "none";
  }
  function weights() {
    const c = res.costs;
    const order = [...c.keys()].sort((i, j) => c[i] - c[j]);
    const w = new Array(K).fill(0);
    if (mode === "uniform") w.fill(1 / K);
    else if (mode === "best") w[order[0]] = 1;
    else if (mode === "elite") order.slice(0, topk).forEach((k) => (w[k] = 1 / topk));
    else return softmaxWeights(c, lambda);
    return w;
  }
  function resample() {
    samples = sampleAround(new Float64Array(H), K, sigma);
    res = evaluate(world, samples);
    draw();
  }
  function draw() {
    const w = weights();
    const U = weightedMean(samples, w);
    const pos = new Float32Array(2 * (H + 1));
    const S = rollout(world, U, pos);
    const hit = rollout.hit;
    const bestCost = Math.min(...res.costs);
    view.draw((ctx, tf) => {
      drawRollouts(ctx, tf, res.pos, w, res.hits);
      drawPlan(ctx, tf, pos, COLORS.plan);
    });
    info.innerHTML = readout([
      ["cost of the averaged plan", `<b style="color:${COLORS.plan}">${fmt(S)}</b>${hit ? " (collides)" : ""}`],
      ["best single sample", fmt(bestCost)],
      ["effective samples", `${fmt(ess(w), 1)} / ${K}`],
    ]);
  }
  sync();
  resample();
}

// ------------------------------------------------------------------
// 4. One dimension, where every distribution can be drawn exactly.
function oneD(root) {
  const X0 = -5, X1 = 5;
  const S = (u) =>
    2.1 - 1.1 * Math.exp(-((u + 2) ** 2) / 1.6) - 1.7 * Math.exp(-((u - 2.4) ** 2) / 0.3) + 0.02 * u * u +
    (u > 0.3 && u < 1.1 ? 1.6 : 0);
  let mu = -3.5;
  let sigma = 1.5;
  let lambda = 0.3;
  let K = 32;
  let us = [];
  let timer = null;

  const canvas = el("canvas", { class: "w-oned" });
  const info = el("div", { class: "w-readout" });
  const runBtn = button("Iterate ▸▸", () => run());
  const sigmaRow = slider({ label: "proposal σ", min: 0.1, max: 4, log: true, value: sigma, format: fmt,
    oninput: (v) => { sigma = v; resample(); } });
  root.append(
    canvas,
    el("div", { class: "w-controls" },
      kSlider(K, (v) => { K = v; resample(); }),
      sigmaRow,
      slider({ label: "temperature λ", min: 0.01, max: 10, log: true, value: lambda, format: fmt,
        oninput: (v) => { lambda = v; draw(); } }),
      el("div", { class: "w-buttons" },
        button("Resample", () => resample()),
        button("Update μ ▸", () => step(), "primary"),
        runBtn)),
    info,
  );

  const grid = Array.from({ length: 501 }, (_, i) => X0 + ((X1 - X0) * i) / 500);
  const pdf = (u) => Math.exp(-((u - mu) ** 2) / (2 * sigma * sigma)) / (sigma * Math.sqrt(2 * Math.PI));
  const weights = () => softmaxWeights(us.map(S), lambda);
  const estimate = (w) => us.reduce((s, u, k) => s + w[k] * u, 0);

  function resample() {
    us = Array.from({ length: K }, () => mu + sigma * gaussian());
    draw();
  }
  function step() {
    mu = Math.min(X1, Math.max(X0, estimate(weights())));
    resample();
  }
  function run() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    } else {
      let n = 0;
      timer = setInterval(() => {
        step();
        if (++n >= 12) run();
      }, 350);
    }
    runBtn.textContent = timer ? "Stop" : "Iterate ▸▸";
  }

  let geom;
  function draw() {
    const { ctx, width, height } = fitCanvas(canvas);
    ctx.clearRect(0, 0, width, height);
    const pl = 10, pr = 10;
    const top = { y0: 8, y1: height * 0.42 };
    const bot = { y0: height * 0.5, y1: height - 24 };
    const sx = (u) => pl + ((u - X0) / (X1 - X0)) * (width - pl - pr);
    geom = { sx, inv: (px) => X0 + ((px - pl) / (width - pl - pr)) * (X1 - X0), bot };

    // --- top: the cost
    const smax = 4;
    const syT = (s) => top.y1 - (s / smax) * (top.y1 - top.y0);
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    grid.forEach((u, i) => (i ? ctx.lineTo(sx(u), syT(S(u))) : ctx.moveTo(sx(u), syT(S(u)))));
    ctx.stroke();
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = COLORS.label;
    ctx.textBaseline = "top";
    ctx.fillText("cost S(u)", pl + 2, top.y0);

    // --- bottom: proposal p, target q*, samples
    const w = weights();
    const qs = grid.map((u) => pdf(u) * Math.exp(-(S(u) - 0) / lambda));
    const dx = (X1 - X0) / 500;
    const Z = qs.reduce((a, b) => a + b, 0) * dx;
    const q = qs.map((v) => (Z > 0 ? v / Z : 0));
    const qMean = Z > 0 ? grid.reduce((s, u, i) => s + u * q[i], 0) * dx : NaN;
    const p = grid.map(pdf);
    const dmax = Math.max(...p, ...q.filter(Number.isFinite)) * 1.08;
    const syB = (d) => bot.y1 - (d / dmax) * (bot.y1 - bot.y0);
    const area = (arr, fillC, strokeC, dash) => {
      ctx.beginPath();
      ctx.moveTo(sx(X0), syB(0));
      grid.forEach((u, i) => ctx.lineTo(sx(u), syB(arr[i])));
      ctx.lineTo(sx(X1), syB(0));
      ctx.fillStyle = fillC;
      ctx.fill();
      ctx.setLineDash(dash ?? []);
      ctx.strokeStyle = strokeC;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
    };
    area(p, "rgba(112,72,232,0.08)", COLORS.prev, [5, 3]);
    if (Z > 0) area(q, "rgba(194,37,92,0.12)", COLORS.plan);

    // samples: ticks on the cost curve and stems below, height = weight
    const wmax = Math.max(...w);
    us.forEach((u, k) => {
      const st = weightStyle(w[k] / wmax);
      ctx.strokeStyle = st.color;
      ctx.lineWidth = Math.max(1.2, st.width);
      ctx.beginPath();
      ctx.moveTo(sx(u), bot.y1);
      ctx.lineTo(sx(u), bot.y1 - (w[k] / wmax) * (bot.y1 - bot.y0) * 0.9 - 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx(u), syT(S(u)), 2.5, 0, 2 * Math.PI);
      ctx.fillStyle = st.color;
      ctx.fill();
    });

    // axis
    ctx.strokeStyle = COLORS.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(sx(X0), bot.y1 + 0.5);
    ctx.lineTo(sx(X1), bot.y1 + 0.5);
    ctx.stroke();
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "center";
    for (let u = -4; u <= 4; u += 2) ctx.fillText(u, sx(u), bot.y1 + 5);
    ctx.textAlign = "left";

    // means
    const est = estimate(w);
    const marker = (u, color, label, y, dash) => {
      ctx.strokeStyle = color;
      ctx.setLineDash(dash ?? []);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx(u), bot.y0 - 4);
      ctx.lineTo(sx(u), bot.y1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      const leftSide = u > 3 || label.startsWith("Σ");
      ctx.textAlign = leftSide ? "right" : "left";
      ctx.fillText(label, sx(u) + (leftSide ? -4 : 4), y);
      ctx.textAlign = "left";
    };
    marker(mu, COLORS.prev, "μ (drag me)", bot.y0 - 4, [5, 3]);
    if (Number.isFinite(qMean)) marker(qMean, COLORS.plan, "true mean of q*", bot.y0 + 10, [2, 3]);
    marker(est, "#2a78d6", "Σ wₖuₖ", bot.y0 + 24);

    info.innerHTML = readout([
      ["<span style='color:#7048e8'>- - proposal p = N(μ, σ²)</span>", ""],
      ["<span style='color:#c2255c'>▬ target q* ∝ p·e<sup>−S/λ</sup></span>", ""],
      ["effective samples", `${fmt(ess(w), 1)} / ${K}`],
    ]);
  }

  let dragging = false;
  const move = (e) => {
    const r = canvas.getBoundingClientRect();
    mu = Math.min(X1, Math.max(X0, geom.inv(e.clientX - r.left)));
    resample();
  };
  canvas.addEventListener("pointerdown", (e) => {
    const r = canvas.getBoundingClientRect();
    if (e.clientY - r.top < geom.bot.y0 - 20) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    move(e);
  });
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    canvas.style.cursor = e.clientY - r.top >= geom.bot.y0 - 20 ? "ew-resize" : "default";
    if (dragging) move(e);
  });
  canvas.addEventListener("pointerup", () => (dragging = false));
  new ResizeObserver(draw).observe(canvas);
  resample();
}

// ------------------------------------------------------------------
// 5. Correlated noise: same σ, very different exploration.
function noise(root) {
  const world = makeWorld();
  world.obstacles = [];
  let beta = 0;
  let sigma = 2;
  const N = 60;
  let samples, res;
  const left = el("canvas", { class: "w-series" });
  const right = el("canvas", { class: "w-world" });
  const info = el("div", { class: "w-readout" });
  root.append(
    el("div", { class: "w-grid2 wide-right" }, left, right),
    el("div", { class: "w-controls" },
      slider({ label: "correlation β", min: 0, max: 0.99, step: 0.01, value: beta, format: (v) => v.toFixed(2),
        oninput: (v) => { beta = v; resample(); } }),
      slider({ label: "noise σ", min: 0.1, max: 8, log: true, value: sigma, format: (v) => `${fmt(v)} rad/s`,
        oninput: (v) => { sigma = v; resample(); } }),
      el("div", { class: "w-buttons" }, button("Resample", () => resample(), "primary"))),
    info,
  );
  const view = createWorldView(right, world, { editable: false });
  const HL = 3; // highlighted samples
  const hl = (k) => ["#2a78d6", "#c2255c", "#099268"][k];

  function resample() {
    samples = sampleAround(new Float64Array(H), N, sigma, beta);
    res = evaluate(world, samples);
    draw();
  }
  function draw() {
    view.draw((ctx, tf) => {
      ctx.lineWidth = 1;
      for (let k = HL; k < N; k++) {
        ctx.beginPath();
        tracePath(ctx, tf, res.pos[k]);
        ctx.strokeStyle = "rgba(134,142,150,0.35)";
        ctx.stroke();
      }
      for (let k = 0; k < HL; k++) drawPlan(ctx, tf, res.pos[k], hl(k), { width: 2 });
    });
    const { ctx, width, height } = fitCanvas(left);
    ctx.clearRect(0, 0, width, height);
    const pl = 30, pb = 20, pt = 8;
    const sx = (t) => pl + (t / (H - 1)) * (width - pl - 6);
    const sy = (v) => pt + ((W_MAX - v) / (2 * W_MAX)) * (height - pt - pb);
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const v of [-4, 0, 4]) ctx.fillText(v, pl - 5, sy(v));
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("ω(t) over the 2 s horizon", (pl + width) / 2, height - 14);
    ctx.strokeStyle = COLORS.axis;
    ctx.beginPath();
    ctx.moveTo(pl, sy(0) + 0.5);
    ctx.lineTo(width - 6, sy(0) + 0.5);
    ctx.stroke();
    for (let k = HL - 1; k >= 0; k--) {
      ctx.beginPath();
      for (let t = 0; t < H; t++) (t ? ctx.lineTo : ctx.moveTo).call(ctx, sx(t), sy(samples[k][t]));
      ctx.strokeStyle = hl(k);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    // heading spread at the end of the horizon
    const th = samples.map((v) => v.reduce((s, w) => s + w * DT, 0));
    const m = th.reduce((a, b) => a + b, 0) / N;
    const sd = Math.sqrt(th.reduce((a, b) => a + (b - m) ** 2, 0) / N);
    info.innerHTML = readout([["spread of final heading", `${fmt((sd * 180) / Math.PI, 0)}°`]]);
  }
  new ResizeObserver(draw).observe(left);
  resample();
}

// ------------------------------------------------------------------
// 6. The full update, iterated: sample around U, weight, average, repeat.
function iterate(root) {
  const world = makeWorld();
  let K = 128;
  let sigma = 2;
  let lambda = 1;
  let beta = 0.3;
  let U = new Float64Array(H);
  let base, samples, res, w;
  let history = [];
  let timer = null;

  const canvas = el("canvas", { class: "w-world" });
  const chart = el("canvas", { class: "w-chart" });
  const info = el("div", { class: "w-readout" });
  const runBtn = button("Run", () => run());
  root.append(
    canvas,
    el("div", { class: "w-controls" },
      kSlider(K, (v) => { K = v; }),
      slider({ label: "noise σ", min: 0.1, max: 8, log: true, value: sigma, format: (v) => `${fmt(v)} rad/s`, oninput: (v) => (sigma = v) }),
      slider({ label: "correlation β", min: 0, max: 0.99, step: 0.01, value: beta, format: (v) => v.toFixed(2), oninput: (v) => (beta = v) }),
      slider({ label: "temperature λ", min: 0.01, max: 100, log: true, value: lambda, format: fmt,
        oninput: (v) => { lambda = v; if (res) { update(); draw(); } } }),
      el("div", { class: "w-buttons" },
        button("Iterate once", () => step(), "primary"), runBtn, button("Reset plan", () => reset()))),
    el("div", { class: "w-grid2 chart-row" }, chart, info),
  );
  const view = createWorldView(canvas, world, {
    onEdit: () => {
      if (!res) return draw();
      res = evaluate(world, samples);
      update();
      draw();
    },
  });

  const planCost = (u) => rollout(world, Float64Array.from(u));
  function update() {
    w = softmaxWeights(res.costs, lambda);
    U = weightedMean(samples, w);
    history[history.length - 1] = planCost(U);
  }
  function step() {
    base = Float64Array.from(U);
    samples = sampleAround(base, K, sigma, beta);
    samples[0] = Float64Array.from(base); // the current plan competes too
    res = evaluate(world, samples);
    history.push(0);
    update();
    draw();
  }
  function reset() {
    U = new Float64Array(H);
    base = samples = res = null;
    history = [planCost(U)];
    draw();
  }
  function run() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    } else timer = setInterval(step, 160);
    runBtn.textContent = timer ? "Pause" : "Run";
  }
  function draw() {
    const pos = new Float32Array(2 * (H + 1));
    const S = rollout(world, Float64Array.from(U), pos);
    const basePos = base ? new Float32Array(2 * (H + 1)) : null;
    if (base) rollout(world, Float64Array.from(base), basePos);
    view.draw((ctx, tf) => {
      if (res) drawRollouts(ctx, tf, res.pos, w, res.hits);
      if (basePos) drawPlan(ctx, tf, basePos, COLORS.prev, { width: 2, dash: [6, 4] });
      drawPlan(ctx, tf, pos, COLORS.plan);
    });
    // cost history
    const { ctx, width, height } = fitCanvas(chart);
    ctx.clearRect(0, 0, width, height);
    const pl = 34, pb = 18, pt = 8;
    const n = Math.max(history.length, 10);
    const hmax = Math.max(...history) * 1.05;
    const sx = (i) => pl + (i / (n - 1)) * (width - pl - 8);
    const sy = (v) => pt + (1 - v / hmax) * (height - pt - pb);
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(fmt(hmax, 0), pl - 4, sy(hmax));
    ctx.fillText("0", pl - 4, sy(0));
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText("iteration", (pl + width) / 2, height - 14);
    ctx.strokeStyle = COLORS.axis;
    ctx.beginPath();
    ctx.moveTo(pl, sy(0) + 0.5);
    ctx.lineTo(width - 8, sy(0) + 0.5);
    ctx.stroke();
    ctx.strokeStyle = COLORS.plan;
    ctx.lineWidth = 2;
    ctx.beginPath();
    history.forEach((v, i) => (i ? ctx.lineTo(sx(i), sy(v)) : ctx.moveTo(sx(i), sy(v))));
    ctx.stroke();
    info.innerHTML = readout([
      ["iteration", history.length - 1],
      ["plan cost", `<b style="color:${COLORS.plan}">${fmt(S)}</b>`],
      ["effective samples", w ? `${fmt(ess(w), 1)} / ${samples.length}` : "–"],
    ]);
  }
  new ResizeObserver(draw).observe(chart);
  reset();
}

const WIDGETS = { landscape, shooting, averaging, oneD, noise, iterate };
for (const node of document.querySelectorAll("[data-widget]")) {
  const make = WIDGETS[node.dataset.widget];
  if (!make) continue;
  node.classList.add("mppi-widget");
  try {
    make(node);
  } catch (err) {
    node.textContent = `This figure failed to load: ${err.message}`;
    console.error(err);
  }
}
