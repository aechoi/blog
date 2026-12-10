// Model Predictive Path Integral control.
//
// One iteration, around a nominal control sequence U (H steps x m dims):
//   1. draw K noise sequences eps_k ~ N(0, diag(sigma^2))
//   2. roll the model forward from x0 under v_k = clip(U + eps_k)
//   3. score each rollout:  S_k = sum_t c(x_t, v_t) + phi(x_H)
//   4. weight:  w_k = exp(-(S_k - min S) / lambda) / eta
//   5. update:  U <- sum_k w_k v_k   (= U + sum_k w_k (v_k - U))
//
// Sample 0 always carries zero noise, so the previous plan competes with
// its own perturbations and the update can never be worse than "keep
// what you had" by much.
//
// The iteration is split into sample() and evaluate() so that, while the
// demo is paused, the SAME samples can be re-scored against a moved
// obstacle or a different temperature. That is the cleanest way to see
// what lambda does: identical rollouts, different weights.
import { DT } from "./dynamics.js";

function gaussianFill(arr) {
  for (let i = 0; i < arr.length; i += 2) {
    const u1 = Math.random() || 1e-12;
    const u2 = Math.random();
    const r = Math.sqrt(-2 * Math.log(u1));
    arr[i] = r * Math.cos(2 * Math.PI * u2);
    if (i + 1 < arr.length) arr[i + 1] = r * Math.sin(2 * Math.PI * u2);
  }
}

export class MPPI {
  constructor(dyn, H) {
    this.setDynamics(dyn, H);
  }

  setDynamics(dyn, H) {
    this.dyn = dyn;
    this.m = dyn.controls.length;
    this.H = H;
    this.U = new Float64Array(H * this.m);
    this.K = 0;
    this.result = null;
  }

  setHorizon(H) {
    if (H === this.H) return;
    const m = this.m;
    const U = new Float64Array(H * m);
    for (let t = 0; t < H; t++) {
      const src = Math.min(t, this.H - 1);
      for (let j = 0; j < m; j++) U[t * m + j] = this.U[src * m + j];
    }
    this.H = H;
    this.U = U;
    this.K = 0;
  }

  // Drop the first control (it has just been executed) and repeat the
  // last one, so the next iteration starts from a warm guess.
  shift() {
    const { m, H, U } = this;
    U.copyWithin(0, m);
    for (let j = 0; j < m; j++) U[(H - 1) * m + j] = U[(H - 2) * m + j];
  }

  // Fresh noise around the current plan, which becomes the base the
  // samples are measured from.
  sample(K, sigma, beta = 0) {
    const { m, H } = this;
    if (this.K !== K || !this.eps || this.eps.length !== K * H * m) {
      this.K = K;
      this.eps = new Float64Array(K * H * m);
      this.V = new Float64Array(K * H * m);
      this.pos = new Float32Array(K * (H + 1) * 2);
      this.costs = new Float64Array(K);
      this.weights = new Float64Array(K);
      this.hits = new Uint8Array(K);
    }
    gaussianFill(this.eps);
    // Optional temporal correlation: an AR(1) filter whose stationary
    // variance is still sigma^2, so beta changes the texture of the
    // noise (jittery vs. smooth sweeps) without changing its size.
    const eps = this.eps;
    const keep = Math.sqrt(1 - beta * beta);
    for (let k = 0; k < K; k++) {
      const o = k * H * m;
      for (let j = 0; j < m; j++) {
        if (k === 0) {
          for (let t = 0; t < H; t++) eps[o + t * m + j] = 0;
          continue;
        }
        let prev = eps[o + j];
        eps[o + j] = prev * sigma[j];
        for (let t = 1; t < H; t++) {
          prev = beta * prev + keep * eps[o + t * m + j];
          eps[o + t * m + j] = prev * sigma[j];
        }
      }
    }
    this.base = Float64Array.from(this.U);
  }

  // Rolls out every sample from x0, scores and weights them, and writes
  // the weighted average into this.U. Safe to call repeatedly on the
  // same samples.
  evaluate(x0, cost, lambda) {
    const { dyn, m, H, K, eps, V, pos, costs, weights, hits, base } = this;
    const s = new Float64Array(dyn.stateDim);
    const u = new Float64Array(m);
    const stride = H * m;

    for (let k = 0; k < K; k++) {
      s.set(x0);
      let p = k * (H + 1) * 2;
      pos[p++] = s[0];
      pos[p++] = s[1];
      let S = 0;
      let hit = 0;
      for (let t = 0; t < H; t++) {
        const o = k * stride + t * m;
        for (let j = 0; j < m; j++) u[j] = base[t * m + j] + eps[o + j];
        dyn.step(s, u); // clamps u in place
        for (let j = 0; j < m; j++) V[o + j] = u[j];
        pos[p++] = s[0];
        pos[p++] = s[1];
        const c = cost.running(s, u, dyn);
        S += c.value;
        hit |= c.hit;
      }
      S += cost.terminal(s);
      costs[k] = S;
      hits[k] = hit;
    }

    let rho = Infinity;
    for (let k = 0; k < K; k++) rho = Math.min(rho, costs[k]);
    let eta = 0;
    for (let k = 0; k < K; k++) {
      weights[k] = Math.exp(-(costs[k] - rho) / lambda);
      eta += weights[k];
    }
    let sumSq = 0;
    let best = 0;
    for (let k = 0; k < K; k++) {
      weights[k] /= eta;
      sumSq += weights[k] * weights[k];
      if (costs[k] < costs[best]) best = k;
    }

    const U = new Float64Array(stride);
    for (let k = 0; k < K; k++) {
      const w = weights[k];
      if (w < 1e-12) continue;
      const o = k * stride;
      for (let i = 0; i < stride; i++) U[i] += w * V[o + i];
    }
    this.U = U;

    // The plan the update produced, rolled out from the same start.
    const plan = new Float32Array((H + 1) * 2);
    s.set(x0);
    plan[0] = s[0];
    plan[1] = s[1];
    let planCost = 0;
    for (let t = 0; t < H; t++) {
      for (let j = 0; j < m; j++) u[j] = U[t * m + j];
      dyn.step(s, u);
      plan[2 * t + 2] = s[0];
      plan[2 * t + 3] = s[1];
      planCost += cost.running(s, u, dyn).value;
    }
    planCost += cost.terminal(s);

    this.result = {
      x0: Float64Array.from(x0),
      K,
      H,
      m,
      rho,
      best,
      ess: 1 / sumSq,
      plan,
      planCost,
      base,
    };
    return this.result;
  }
}

// Running and terminal cost for reaching a goal among circular obstacles
// inside a walled box. Distance (not squared distance) to the goal keeps
// the pull roughly uniform across the map, so the temperature that works
// near the start still works near the goal.
export function makeCost(world, weights, robotRadius) {
  const { goal, obstacles, w, h } = world;
  const R = robotRadius;
  // Reused across calls: running() is called K x H times per iteration.
  const out = { value: 0, hit: 0 };
  return {
    running(s, u, dyn) {
      const x = s[0];
      const y = s[1];
      let value = weights.goal * Math.hypot(x - goal.x, y - goal.y) * DT;
      let hit = 0;
      if (x < R || y < R || x > w - R || y > h - R) hit = 1;
      for (let i = 0; i < obstacles.length && !hit; i++) {
        const o = obstacles[i];
        const dx = x - o.x;
        const dy = y - o.y;
        const rr = o.r + R;
        if (dx * dx + dy * dy < rr * rr) hit = 1;
      }
      if (hit) value += weights.obstacle * DT;
      const sp = dyn.speed(s);
      if (sp > 3) value += 10 * (sp - 3) * (sp - 3) * DT;
      let effort = 0;
      for (let j = 0; j < u.length; j++) {
        const c = dyn.controls[j];
        const n = (2 * u[j]) / (c.max - c.min);
        effort += n * n;
      }
      value += weights.control * effort * DT;
      out.value = value;
      out.hit = hit;
      return out;
    },
    terminal(s) {
      return weights.terminal * Math.hypot(s[0] - goal.x, s[1] - goal.y);
    },
  };
}
