// The two side views of one MPPI iteration:
//   - cost histogram with the weighting curve exp(-(S - min S)/lambda)
//     laid over it, which is the entire role of the temperature;
//   - each control channel over the horizon: the noisy samples, the
//     sequence they were drawn around, and the weighted average.
import { COLORS, syncCanvasSize, bucketOf, bucketStyle, hitStyle, BUCKETS, niceStep, fmt } from "./canvas.js";
import { DT } from "../dynamics.js";

const FONT = "11px system-ui, sans-serif";

function frame(ctx, width, height, pad) {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  return {
    x0: pad.l,
    x1: width - pad.r,
    y0: height - pad.b,
    y1: pad.t,
  };
}

export function createCostPlot(canvas, app) {
  function draw() {
    const { ctx, width, height } = syncCanvasSize(canvas);
    const box = frame(ctx, width, height, { l: 10, r: 10, t: 22, b: 30 });
    const p = app.planner;
    const r = p.result;
    if (!r || r.K !== p.K) return;
    const lambda = app.params.lambda;

    const rel = Array.from(p.costs, (c) => c - r.rho).sort((a, b) => a - b);
    // Focus on the region the weight curve actually covers, but never
    // narrower than the bulk of the near-best samples.
    const q = (f) => rel[Math.min(rel.length - 1, Math.floor(rel.length * f))];
    const nearBest = rel[Math.min(rel.length - 1, 40)];
    let xmax = Math.min(q(0.9), Math.max(8 * lambda, nearBest));
    xmax = Math.max(xmax, Math.min(4 * lambda, rel[rel.length - 1]), 1e-6);
    const bins = 36;
    const counts = new Array(bins).fill(0);
    let overflow = 0;
    for (const v of rel) {
      if (v > xmax) overflow++;
      else counts[Math.min(bins - 1, Math.floor((v / xmax) * bins))]++;
    }
    const cmax = Math.max(...counts, 1);
    const sx = (v) => box.x0 + (v / xmax) * (box.x1 - box.x0);
    const sy = (f) => box.y0 - f * (box.y0 - box.y1);

    // Bars, each tinted with the weight a sample at its centre would get.
    const bw = (box.x1 - box.x0) / bins;
    counts.forEach((c, i) => {
      if (!c) return;
      const mid = ((i + 0.5) / bins) * xmax;
      const style = bucketStyle(bucketOf(Math.exp(-mid / lambda)));
      ctx.fillStyle = style.color;
      const h = (c / cmax) * (box.y0 - box.y1) * 0.92;
      ctx.fillRect(box.x0 + i * bw + 0.5, box.y0 - h, bw - 1, h);
    });

    // Weight curve, normalised so the best sample sits at 1.
    ctx.beginPath();
    for (let i = 0; i <= 120; i++) {
      const v = (i / 120) * xmax;
      const y = sy(Math.exp(-v / lambda));
      if (i === 0) ctx.moveTo(sx(v), y);
      else ctx.lineTo(sx(v), y);
    }
    ctx.strokeStyle = COLORS.plan;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Axis + ticks.
    ctx.strokeStyle = COLORS.axis;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(box.x0, box.y0 + 0.5);
    ctx.lineTo(box.x1, box.y0 + 0.5);
    ctx.stroke();
    ctx.font = FONT;
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const step = niceStep(xmax, 4);
    for (let v = 0; v <= xmax + 1e-9; v += step) {
      ctx.fillText(fmt(v, 1), sx(v), box.y0 + 4);
    }
    ctx.textAlign = "right";
    ctx.fillText("S − min S", box.x1, box.y0 + 16);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = COLORS.plan;
    ctx.fillText("weight  e^(−(S − min S)/λ)", box.x0, 4);
    if (overflow) {
      ctx.textAlign = "right";
      ctx.fillStyle = COLORS.label;
      ctx.fillText(`+${overflow} beyond →`, box.x1, 4);
    }
  }
  new ResizeObserver(draw).observe(canvas);
  return { draw };
}

export function createControlPlot(canvas, app, j) {
  function draw() {
    const { ctx, width, height } = syncCanvasSize(canvas);
    const box = frame(ctx, width, height, { l: 34, r: 8, t: 20, b: 22 });
    const p = app.planner;
    const r = p.result;
    const c = app.dyn.controls[j];
    if (!c) return;
    const H = p.H;
    const span = c.max - c.min;
    const lo = c.min - span * 0.08;
    const hi = c.max + span * 0.08;
    const sx = (t) => box.x0 + (t / H) * (box.x1 - box.x0);
    const sy = (v) => box.y0 - ((v - lo) / (hi - lo)) * (box.y0 - box.y1);

    // Grid: zero line, limits, time ticks.
    ctx.lineWidth = 1;
    ctx.strokeStyle = COLORS.grid;
    ctx.beginPath();
    const tstep = niceStep(H * DT, 4);
    ctx.font = FONT;
    ctx.fillStyle = COLORS.label;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    for (let t = 0; t <= H * DT + 1e-9; t += tstep) {
      const x = Math.round(sx(t / DT)) + 0.5;
      ctx.moveTo(x, box.y1);
      ctx.lineTo(x, box.y0);
      ctx.fillText(`${fmt(t, 1)} s`, x, box.y0 + 4);
    }
    ctx.stroke();
    ctx.strokeStyle = COLORS.axis;
    ctx.beginPath();
    ctx.moveTo(box.x0, Math.round(sy(0)) + 0.5);
    ctx.lineTo(box.x1, Math.round(sy(0)) + 0.5);
    ctx.stroke();
    ctx.setLineDash([2, 3]);
    ctx.beginPath();
    for (const v of [c.min, c.max]) {
      ctx.moveTo(box.x0, Math.round(sy(v)) + 0.5);
      ctx.lineTo(box.x1, Math.round(sy(v)) + 0.5);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (const v of [c.min, 0, c.max]) ctx.fillText(fmt(v, 1), box.x0 - 5, sy(v));
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(`${c.label} [${c.unit}]`, box.x0, 3);

    if (!r || r.K !== p.K || r.H !== H) return;
    const m = r.m;
    const stride = H * m;

    // Each control is held for one period; drawn as a line through the
    // middle of each period, since dozens of overlapping step functions
    // turn into a lattice of vertical edges that hides the shape.
    const trace = (arr, off) => {
      for (let t = 0; t < H; t++) {
        const x = sx(t + 0.5);
        const y = sy(arr[off + t * m + j]);
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    };

    if (app.visible.has("samples")) {
      let wmax = 0;
      for (let k = 0; k < r.K; k++) wmax = Math.max(wmax, p.weights[k]);
      // A handful of sequences, not all K: every sample is a full-range
      // step function, and a few hundred of them is just a solid band.
      // The heaviest few are always included (they are what the average
      // is made of), padded out with arbitrary ones for contrast. Sample
      // order is random already, so "the first n" is a fair draw.
      const heavy = Array.from({ length: r.K - 1 }, (_, i) => i + 1)
        .sort((a, b) => p.weights[b] - p.weights[a])
        .slice(0, 8);
      const chosen = new Set(heavy);
      for (let k = 1; k < r.K && chosen.size < 28; k++) chosen.add(k);
      const buckets = Array.from({ length: BUCKETS }, () => []);
      const hits = [];
      const showHits = app.visible.has("hits");
      for (const k of chosen) {
        const b = bucketOf(p.weights[k] / wmax);
        if (b === 0 && showHits && p.hits[k]) hits.push(k);
        else buckets[b].push(k);
      }
      const stroke = (list, style) => {
        if (!list.length) return;
        ctx.beginPath();
        for (const k of list) trace(p.V, k * stride);
        ctx.strokeStyle = style.color;
        ctx.lineWidth = style.width;
        ctx.stroke();
      };
      stroke(hits, hitStyle);
      buckets.forEach((list, b) => stroke(list, bucketStyle(b)));
    }
    const line = (arr, color, width, dash) => {
      ctx.save();
      ctx.beginPath();
      trace(arr, 0);
      ctx.setLineDash(dash ?? []);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
      ctx.restore();
    };
    if (app.visible.has("prev")) line(r.base, COLORS.prev, 1.8, [5, 3]);
    if (app.visible.has("plan")) line(p.U, COLORS.plan, 2.4);
  }
  new ResizeObserver(draw).observe(canvas);
  return { draw };
}
