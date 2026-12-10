// Vehicle models the planner can drive. Each one advances its state in
// place by one control period, so the rollout loop can reuse a single
// scratch array per sample instead of allocating thousands per frame.
//
// Controls are clamped inside step(): MPPI perturbs the nominal sequence
// with unbounded Gaussian noise, and the clamp is what keeps those
// perturbations physically meaningful. The optimizer averages the
// clamped controls (see mppi.js), so the plan stays inside the limits too.

export const DT = 0.05;

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const DYNAMICS = [
  {
    id: "unicycle",
    name: "unicycle (a, ω)",
    stateDim: 4, // x, y, heading, speed
    controls: [
      { name: "a", label: "acceleration a", unit: "m/s²", min: -3, max: 3, sigma: 1.5 },
      { name: "ω", label: "turn rate ω", unit: "rad/s", min: -3, max: 3, sigma: 1.5 },
    ],
    init: (x, y, heading) => [x, y, heading, 0],
    step(s, u) {
      const a = clamp(u[0], -3, 3);
      const w = clamp(u[1], -3, 3);
      u[0] = a;
      u[1] = w;
      s[0] += s[3] * Math.cos(s[2]) * DT;
      s[1] += s[3] * Math.sin(s[2]) * DT;
      s[2] += w * DT;
      s[3] = clamp(s[3] + a * DT, -1, 2.5);
    },
    heading: (s) => s[2],
    speed: (s) => s[3],
    setPosition(s, x, y) {
      s[0] = x;
      s[1] = y;
      s[3] = 0;
    },
  },
  {
    id: "bicycle",
    name: "car (a, steering δ)",
    stateDim: 4,
    wheelbase: 0.4,
    controls: [
      { name: "a", label: "acceleration a", unit: "m/s²", min: -3, max: 3, sigma: 1.5 },
      { name: "δ", label: "steering δ", unit: "rad", min: -0.6, max: 0.6, sigma: 0.3 },
    ],
    init: (x, y, heading) => [x, y, heading, 0],
    step(s, u) {
      const a = clamp(u[0], -3, 3);
      const d = clamp(u[1], -0.6, 0.6);
      u[0] = a;
      u[1] = d;
      s[0] += s[3] * Math.cos(s[2]) * DT;
      s[1] += s[3] * Math.sin(s[2]) * DT;
      s[2] += (s[3] / 0.4) * Math.tan(d) * DT;
      s[3] = clamp(s[3] + a * DT, -1, 3);
    },
    heading: (s) => s[2],
    speed: (s) => s[3],
    setPosition(s, x, y) {
      s[0] = x;
      s[1] = y;
      s[3] = 0;
    },
  },
  {
    id: "pointmass",
    name: "point mass (aₓ, a_y)",
    stateDim: 4, // x, y, vx, vy
    controls: [
      { name: "aₓ", label: "acceleration aₓ", unit: "m/s²", min: -4, max: 4, sigma: 2 },
      { name: "a_y", label: "acceleration a_y", unit: "m/s²", min: -4, max: 4, sigma: 2 },
    ],
    init: (x, y) => [x, y, 0, 0],
    step(s, u) {
      const ax = clamp(u[0], -4, 4);
      const ay = clamp(u[1], -4, 4);
      u[0] = ax;
      u[1] = ay;
      s[0] += s[2] * DT + 0.5 * ax * DT * DT;
      s[1] += s[3] * DT + 0.5 * ay * DT * DT;
      s[2] += ax * DT;
      s[3] += ay * DT;
    },
    heading: (s) => Math.atan2(s[3], s[2]),
    speed: (s) => Math.hypot(s[2], s[3]),
    setPosition(s, x, y) {
      s[0] = x;
      s[1] = y;
      s[2] = 0;
      s[3] = 0;
    },
  },
];

export const dynamicsById = (id) => DYNAMICS.find((d) => d.id === id);
