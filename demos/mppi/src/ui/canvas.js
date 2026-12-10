// Canvas plumbing and the colour roles shared by every panel. Palette
// follows the Kalman filter demo: achromatic for the physical world,
// one hue per role in the algorithm.
export const COLORS = {
  ink: "#212529",
  inkSoft: "#5c636a",
  grid: "#ececec",
  axis: "#c4c4c4",
  label: "#555",
  obstacle: "#dee2e6",
  obstacleEdge: "#868e96",
  goal: "#099268",
  plan: "#c2255c", // the weighted-average plan the update produced
  prev: "#7048e8", // the plan the samples were drawn around
  sampleLo: [206, 212, 218], // zero-weight rollout
  sampleHi: [42, 120, 214], // the heaviest rollout (#2a78d6)
  hit: [240, 140, 0], // rollout that touched an obstacle (#f08c00)
  trail: "#adb5bd",
  danger: "#e03131",
};

export function syncCanvasSize(canvas) {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width: width / dpr, height: height / dpr };
}

// Samples are drawn in a handful of weight buckets, one stroke per
// bucket, lightest first. Thousands of individual strokes would be far
// slower and the eye cannot separate that many shades anyway.
export const BUCKETS = 10;

export function bucketOf(relWeight) {
  // sqrt spreads the low end out: most samples sit at a tiny fraction
  // of the maximum and would otherwise all land in the first bucket.
  return Math.min(BUCKETS - 1, Math.floor(Math.sqrt(relWeight) * BUCKETS));
}

export function bucketStyle(b) {
  const t = b / (BUCKETS - 1);
  const [r0, g0, b0] = COLORS.sampleLo;
  const [r1, g1, b1] = COLORS.sampleHi;
  const mix = (a, c) => Math.round(a + (c - a) * t);
  return {
    color: `rgba(${mix(r0, r1)},${mix(g0, g1)},${mix(b0, b1)},${0.35 + 0.6 * t})`,
    width: 0.8 + 1.4 * t,
  };
}

export const hitStyle = { color: `rgba(${COLORS.hit.join(",")},0.16)`, width: 0.8 };

export function niceStep(span, target) {
  const raw = span / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return mag * (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10);
}

export function fmt(x, digits = 2) {
  if (!Number.isFinite(x)) return "–";
  const a = Math.abs(x);
  if (a >= 1000) return x.toFixed(0);
  if (a >= 100) return x.toFixed(Math.max(0, digits - 2));
  if (a >= 10) return x.toFixed(Math.max(0, digits - 1));
  return x.toFixed(digits);
}
