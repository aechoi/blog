// Starting layouts. The world is a 12 x 8 m box; everything is a circle,
// which keeps both the collision check and the drag/resize handles simple.
export const WORLD = { w: 12, h: 8 };

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function arc(cx, cy, radius, from, to, n, r) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const t = from + ((to - from) * i) / (n - 1);
    out.push({ x: cx + radius * Math.cos(t), y: cy + radius * Math.sin(t), r });
  }
  return out;
}

export const SCENARIOS = [
  {
    id: "slalom",
    name: "slalom",
    start: [1.2, 4, 0],
    goal: [10.8, 4],
    obstacles: () => [
      { x: 3.4, y: 3.0, r: 1.0 },
      { x: 5.4, y: 5.2, r: 1.0 },
      { x: 7.4, y: 2.8, r: 1.0 },
      { x: 9.2, y: 5.0, r: 0.8 },
    ],
  },
  {
    id: "trap",
    name: "U-trap (local minimum)",
    start: [1.4, 4, 0],
    goal: [10.5, 4],
    // A cup opening toward the robot: the straight line to the goal
    // leads into it, so a planner with too little exploration gets stuck.
    obstacles: () => arc(5.6, 4, 1.7, -Math.PI / 2 - 0.35, Math.PI / 2 + 0.35, 9, 0.42),
  },
  {
    id: "gap",
    name: "narrow gap",
    start: [1.4, 2, 0],
    goal: [10.5, 6],
    obstacles: () => [
      ...[0.4, 1.2, 2.0, 2.8].map((y) => ({ x: 6, y, r: 0.45 })),
      ...[4.9, 5.7, 6.5, 7.3].map((y) => ({ x: 6, y, r: 0.45 })),
    ],
  },
  {
    id: "forest",
    name: "forest",
    start: [1, 4, 0],
    goal: [11, 4],
    obstacles: () => {
      const rand = mulberry32(7);
      const out = [];
      let tries = 0;
      while (out.length < 22 && tries++ < 2000) {
        const o = { x: 2.2 + rand() * 7.8, y: 0.5 + rand() * 7, r: 0.25 + rand() * 0.35 };
        if (out.every((p) => Math.hypot(p.x - o.x, p.y - o.y) > p.r + o.r + 0.45)) out.push(o);
      }
      return out;
    },
  },
  {
    id: "empty",
    name: "empty",
    start: [1.5, 1.5, 0],
    goal: [10.5, 6.5],
    obstacles: () => [],
  },
];

export const scenarioById = (id) => SCENARIOS.find((s) => s.id === id);
