// Sliders, buttons, legend and the numeric readout. Everything writes
// into app.params / app.visible and calls back into main.js; the canvases
// redraw from app state.
import { COLORS, fmt } from "./canvas.js";

const K_STEPS = [8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

// A range input mapped onto an arbitrary scale (log, lookup table, ...).
function slider(parent, { label, sub, min, max, step = 1, get, set, toSlider, fromSlider, show }) {
  const row = document.createElement("div");
  row.className = "slider";
  const id = "s" + Math.random().toString(36).slice(2, 8);
  row.innerHTML = `<label for="${id}">${label}</label><output></output><input id="${id}" type="range" />${
    sub ? `<span class="sub">${sub}</span>` : ""
  }`;
  const input = row.querySelector("input");
  const out = row.querySelector("output");
  Object.assign(input, { min, max, step });
  const sync = () => {
    input.value = toSlider(get());
    out.textContent = show(get());
  };
  input.addEventListener("input", () => {
    set(fromSlider(Number(input.value)));
    out.textContent = show(get());
  });
  parent.append(row);
  sync();
  return { sync };
}

const logSlider = (lo, hi) => ({
  min: 0,
  max: 1000,
  toSlider: (v) => (1000 * Math.log(v / lo)) / Math.log(hi / lo),
  fromSlider: (s) => {
    const v = lo * (hi / lo) ** (s / 1000);
    // Two significant figures: keeps the readout tidy and makes it easy
    // to land back on round values.
    return Number(v.toPrecision(2));
  },
});

export function createControls(app, hooks) {
  const $ = (s) => document.querySelector(s);

  // --- setup row -------------------------------------------------------
  const scenarioSelect = $("#scenarioSelect");
  for (const s of app.SCENARIOS) scenarioSelect.add(new Option(s.name, s.id));
  scenarioSelect.value = app.scenarioId;
  scenarioSelect.addEventListener("change", () => hooks.setScenario(scenarioSelect.value));

  const dynSelect = $("#dynSelect");
  for (const d of app.DYNAMICS) dynSelect.add(new Option(d.name, d.id));
  dynSelect.value = app.dyn.id;
  dynSelect.addEventListener("change", () => hooks.setDynamics(dynSelect.value));

  const modeButtons = [...document.querySelectorAll("#modeToggle button")];
  for (const b of modeButtons) b.addEventListener("click", () => hooks.setMode(b.dataset.mode));

  $("#speedSelect").addEventListener("change", (e) => (app.speed = Number(e.target.value)));
  const playBtn = $("#playBtn");
  playBtn.addEventListener("click", () => hooks.setRunning(!app.running));
  $("#stepBtn").addEventListener("click", () => {
    hooks.setRunning(false);
    hooks.step();
  });
  $("#resampleBtn").addEventListener("click", () => hooks.refresh({ resample: true }));
  $("#resetBtn").addEventListener("click", () => hooks.reset());

  // --- legend ----------------------------------------------------------
  const GROUPS = [
    { id: "samples", label: "sampled rollouts (darker = heavier weight)", color: "#2a78d6" },
    { id: "hits", label: "rollouts that collide", color: `rgb(${COLORS.hit.join(",")})` },
    { id: "prev", label: "plan sampled around", color: COLORS.prev, style: "dashed" },
    { id: "plan", label: "weighted-average plan", color: COLORS.plan },
    { id: "trail", label: "path driven", color: COLORS.trail, style: "dotted" },
  ];
  const legend = $("#legend");
  const legendButtons = GROUPS.map((g) => {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = `<i class="swatch ${g.style ?? ""}" style="border-color:${g.color}"></i>${g.label}`;
    b.addEventListener("click", () => {
      if (app.visible.has(g.id)) app.visible.delete(g.id);
      else app.visible.add(g.id);
      hooks.redraw();
    });
    legend.append(b);
    return [g.id, b];
  });

  // --- sampling sliders --------------------------------------------------
  const sampling = $("#samplingSliders");
  let samplingSliders = [];
  function buildSampling() {
    sampling.innerHTML = "";
    const P = app.params;
    samplingSliders = [
      slider(sampling, {
        label: "samples K",
        min: 0,
        max: K_STEPS.length - 1,
        get: () => P.K,
        set: (v) => {
          P.K = v;
          hooks.refresh({ resample: true });
        },
        toSlider: (v) => K_STEPS.indexOf(v),
        fromSlider: (i) => K_STEPS[i],
        show: (v) => String(v),
      }),
      slider(sampling, {
        label: "horizon",
        min: 6,
        max: 80,
        get: () => P.H,
        set: (v) => {
          P.H = v;
          hooks.setHorizon(v);
        },
        toSlider: (v) => v,
        fromSlider: (v) => v,
        show: (v) => `${v} steps · ${(v * 0.05).toFixed(2)} s`,
      }),
      slider(sampling, {
        label: "temperature λ",
        sub: "low: trust only the best few · high: average everything",
        ...logSlider(0.01, 100),
        get: () => P.lambda,
        set: (v) => {
          P.lambda = v;
          hooks.refresh();
        },
        show: (v) => fmt(v, 2),
      }),
      ...app.dyn.controls.map((c, j) => {
        const hi = (c.max - c.min) * 0.75;
        return slider(sampling, {
          label: `noise σ on ${c.name}`,
          ...logSlider(hi / 100, hi),
          get: () => P.sigma[j],
          set: (v) => {
            P.sigma[j] = v;
            hooks.refresh({ resample: true });
          },
          show: (v) => `${fmt(v, 2)} ${c.unit}`,
        });
      }),
      slider(sampling, {
        label: "noise smoothness",
        sub: "correlation between consecutive noise steps",
        min: 0,
        max: 0.98,
        step: 0.01,
        get: () => P.beta,
        set: (v) => {
          P.beta = v;
          hooks.refresh({ resample: true });
        },
        toSlider: (v) => v,
        fromSlider: (v) => v,
        show: (v) => v.toFixed(2),
      }),
      slider(sampling, {
        label: "iterations per step",
        min: 1,
        max: 8,
        get: () => P.iters,
        set: (v) => (P.iters = v),
        toSlider: (v) => v,
        fromSlider: (v) => v,
        show: (v) => String(v),
      }),
    ];
  }
  buildSampling();

  const costBox = $("#costSliders");
  const W = app.params.weights;
  const weightSlider = (key, label, lo, hi, sub) =>
    slider(costBox, {
      label,
      sub,
      ...logSlider(lo, hi),
      get: () => W[key],
      set: (v) => {
        W[key] = v;
        hooks.refresh();
      },
      show: (v) => fmt(v, 2),
    });
  const costSliders = [
    weightSlider("goal", "distance to goal", 0.1, 10, "per second, along the rollout"),
    weightSlider("terminal", "final distance to goal", 0.1, 30, "at the end of the horizon"),
    weightSlider("obstacle", "collision", 1, 1000, "per second inside an obstacle or wall"),
    weightSlider("control", "control effort", 0.01, 10, "(u / u_max)² per second"),
  ];

  // --- readout ---------------------------------------------------------
  const readout = $("#readout");
  function render() {
    playBtn.textContent = app.running ? "Pause" : "Run ▸";
    for (const b of modeButtons) b.classList.toggle("active", b.dataset.mode === app.mode);
    for (const [id, b] of legendButtons) b.classList.toggle("off", !app.visible.has(id));
    const r = app.planner.result;
    if (!r || r.K !== app.planner.K) return;
    const pct = (100 * r.ess) / r.K;
    const status = app.inCollision ? "in collision" : app.atGoal ? "at goal" : app.mode === "plan" ? "planning" : "driving";
    readout.innerHTML = `
      <dt>effective samples</dt><dd>${fmt(r.ess, 1)} / ${r.K}</dd>
      <div class="bar"><i style="width:${Math.max(0.5, pct)}%"></i></div>
      <dt>best sample cost</dt><dd>${fmt(r.rho, 2)}</dd>
      <dt>plan cost</dt><dd>${fmt(r.planCost, 2)}</dd>
      <dt>speed</dt><dd>${fmt(Math.abs(app.dyn.speed(app.state)), 2)} m/s</dd>
      <dt>iteration time</dt><dd>${fmt(app.iterMs, 1)} ms</dd>
      <dt>status</dt><dd style="color:${app.inCollision ? COLORS.danger : "inherit"}">${status}</dd>`;
  }

  return {
    render,
    rebuild() {
      dynSelect.value = app.dyn.id;
      scenarioSelect.value = app.scenarioId;
      buildSampling();
      costSliders.forEach((s) => s.sync());
    },
    syncSliders() {
      samplingSliders.forEach((s) => s.sync());
    },
  };
}
