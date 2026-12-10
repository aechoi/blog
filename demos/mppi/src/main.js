import { DYNAMICS, dynamicsById, DT } from "./dynamics.js";
import { SCENARIOS, scenarioById, WORLD } from "./scenarios.js";
import { MPPI, makeCost } from "./mppi.js";
import { createWorldView } from "./ui/worldView.js";
import { createCostPlot, createControlPlot } from "./ui/plots.js";
import { createControls } from "./ui/controls.js";

const DEFAULT_WEIGHTS = { goal: 1, terminal: 3, obstacle: 200, control: 0.1 };

const app = {
  DYNAMICS,
  SCENARIOS,
  scenarioId: "slalom",
  dyn: dynamicsById("unicycle"),
  mode: "drive",
  running: true,
  speed: 1,
  params: {
    K: 512,
    H: 40,
    lambda: 1,
    iters: 1,
    beta: 0.5,
    sigma: [],
    weights: { ...DEFAULT_WEIGHTS },
  },
  visible: new Set(["samples", "hits", "prev", "plan", "trail"]),
  world: null,
  state: null,
  trail: [],
  inCollision: false,
  atGoal: false,
  iterMs: 0,
  onWorldEdit: () => {},
};
app.params.sigma = app.dyn.controls.map((c) => c.sigma);
app.planner = new MPPI(app.dyn, app.params.H);

let cost = null;
let views = [];
let controls = null;

function loadScenario(id) {
  const sc = scenarioById(id);
  app.scenarioId = id;
  app.world = {
    w: WORLD.w,
    h: WORLD.h,
    goal: { x: sc.goal[0], y: sc.goal[1] },
    obstacles: sc.obstacles(),
  };
  app.start = sc.start;
  resetRobot();
}

function resetRobot() {
  const [x, y, th] = app.start;
  app.state = Float64Array.from(app.dyn.init(x, y, th));
  app.trail = [[x, y]];
  app.planner.setDynamics(app.dyn, app.params.H);
  cost = makeCost(app.world, app.params.weights, worldView.robotRadius);
  iterate();
  updateFlags();
}

// One MPPI iteration from the robot's current state.
function iterate() {
  const t0 = performance.now();
  const P = app.params;
  for (let i = 0; i < P.iters; i++) {
    app.planner.sample(P.K, P.sigma, P.beta);
    app.planner.evaluate(app.state, cost, P.lambda);
  }
  app.iterMs = (performance.now() - t0) / P.iters;
}

// Execute the first planned control, then re-plan from where it lands.
// Executing at the START of a tick means that whatever is on screen
// between ticks is one consistent iteration: every rollout begins
// exactly where the robot is drawn.
function tick() {
  if (app.mode === "drive" && app.planner.result) {
    const m = app.dyn.controls.length;
    const u = app.planner.U.slice(0, m);
    app.dyn.step(app.state, u);
    app.planner.shift();
    app.trail.push([app.state[0], app.state[1]]);
    if (app.trail.length > 4000) app.trail.shift();
  }
  iterate();
  updateFlags();
}

function updateFlags() {
  const s = app.state;
  const out = cost.running(s, new Float64Array(app.dyn.controls.length), app.dyn);
  app.inCollision = Boolean(out.hit);
  const g = app.world.goal;
  app.atGoal = Math.hypot(s[0] - g.x, s[1] - g.y) < 0.3;
}

// Re-score the iteration on screen. With resample the noise is redrawn
// around the same base plan; without it the very same rollouts are
// re-weighted, which is what makes dragging lambda instructive.
function refresh({ resample = false } = {}) {
  const p = app.planner;
  if (p.base && p.base.length === p.U.length) p.U = Float64Array.from(p.base);
  if (resample || !p.base || p.K !== app.params.K || p.base.length !== p.H * p.m) {
    p.sample(app.params.K, app.params.sigma, app.params.beta);
  }
  p.evaluate(app.state, cost, app.params.lambda);
  updateFlags();
  redraw();
}

function redraw() {
  for (const v of views) v.draw();
  controls?.render();
}

const worldView = createWorldView(document.querySelector("#worldCanvas"), app);
loadScenario(app.scenarioId);

// Map edits: while running, the next tick picks them up; while paused,
// re-score the frozen samples so the picture stays honest.
app.onWorldEdit = () => {
  if (app.running) worldView.draw();
  else refresh();
};

views = [
  worldView,
  createCostPlot(document.querySelector("#costCanvas"), app),
  createControlPlot(document.querySelector("#u0Canvas"), app, 0),
  createControlPlot(document.querySelector("#u1Canvas"), app, 1),
];

controls = createControls(app, {
  redraw,
  refresh,
  step() {
    tick();
    redraw();
  },
  setRunning(on) {
    app.running = on;
    redraw();
  },
  setMode(mode) {
    app.mode = mode;
    redraw();
  },
  setHorizon(H) {
    app.planner.setHorizon(H);
    refresh({ resample: true });
  },
  setScenario(id) {
    loadScenario(id);
    redraw();
  },
  setDynamics(id) {
    app.dyn = dynamicsById(id);
    app.params.sigma = app.dyn.controls.map((c) => c.sigma);
    resetRobot();
    controls.rebuild();
    redraw();
  },
  reset() {
    Object.assign(app.params.weights, DEFAULT_WEIGHTS);
    loadScenario(app.scenarioId);
    controls.rebuild();
    redraw();
  },
});
redraw();

// Fixed control period, run in (scaled) real time. If a frame takes too
// long we drop time rather than spiral trying to catch up.
let last = performance.now();
let acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (app.running) {
    acc += dt * app.speed;
    let n = 0;
    while (acc >= DT && n < 2) {
      tick();
      acc -= DT;
      n++;
    }
    if (n) redraw();
    if (acc > DT) acc = 0;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Fullscreen, same affordance as the other demos.
const fsBtn = document.querySelector("#fullscreenBtn");
const fsEnterIcon = fsBtn.innerHTML;
const fsExitIcon =
  '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v5H3M17 8h-5V3M12 17v-5h5M3 12h5v5"/></svg>';
fsBtn.addEventListener("click", () => {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
});
document.addEventListener("fullscreenchange", () => {
  const on = Boolean(document.fullscreenElement);
  fsBtn.innerHTML = on ? fsExitIcon : fsEnterIcon;
  fsBtn.title = on ? "Exit fullscreen" : "Fullscreen";
});

window.mppi = app;
