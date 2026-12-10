// The map: obstacles, goal, robot, every sampled rollout coloured by its
// weight, and the plan the weighted average produced. Also owns the
// pointer interaction for editing the map.
import { COLORS, syncCanvasSize, bucketOf, bucketStyle, hitStyle, BUCKETS } from "./canvas.js";

const ROBOT_R = 0.2;
const HANDLE = 5; // half-size of the square resize handle, px
const GRAB = 12; // px

export function createWorldView(canvas, app) {
  let tf = null;
  let hover = null; // {kind, index?}
  let drag = null;

  function layout(width, height) {
    const pad = 8;
    const { w, h } = app.world;
    const scale = Math.min((width - 2 * pad) / w, (height - 2 * pad) / h);
    const ox = (width - w * scale) / 2;
    const oy = (height - h * scale) / 2;
    tf = {
      scale,
      x: (wx) => ox + wx * scale,
      y: (wy) => oy + (h - wy) * scale,
      toWorld: (px, py) => [(px - ox) / scale, h - (py - oy) / scale],
    };
  }

  // Resize handle sits on the rim, up and to the right.
  const handleAt = (o) => [tf.x(o.x + o.r * Math.SQRT1_2), tf.y(o.y + o.r * Math.SQRT1_2)];

  function pick(px, py) {
    const { world, state } = app;
    const near = (x, y, r) => Math.hypot(px - x, py - y) <= r;
    // Most specific first: the goal and robot sit on top of everything.
    if (near(tf.x(world.goal.x), tf.y(world.goal.y), GRAB + 2)) return { kind: "goal" };
    if (near(tf.x(state[0]), tf.y(state[1]), Math.max(GRAB, ROBOT_R * tf.scale + 4))) return { kind: "robot" };
    for (let i = world.obstacles.length - 1; i >= 0; i--) {
      const [hx, hy] = handleAt(world.obstacles[i]);
      if (Math.abs(px - hx) <= HANDLE + 4 && Math.abs(py - hy) <= HANDLE + 4) return { kind: "resize", index: i };
    }
    for (let i = world.obstacles.length - 1; i >= 0; i--) {
      const o = world.obstacles[i];
      if (near(tf.x(o.x), tf.y(o.y), o.r * tf.scale)) return { kind: "obstacle", index: i };
    }
    return null;
  }

  const local = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const clampToWorld = ([x, y], m = 0.05) => [
    Math.min(app.world.w - m, Math.max(m, x)),
    Math.min(app.world.h - m, Math.max(m, y)),
  ];

  function cursorFor(target) {
    if (!target) return "default";
    if (drag) return "grabbing";
    return target.kind === "resize" ? "nesw-resize" : "grab";
  }

  canvas.addEventListener("pointerdown", (e) => {
    const [px, py] = local(e);
    const target = pick(px, py);
    if (!target) return;
    const [wx, wy] = tf.toWorld(px, py);
    let offset = [0, 0];
    if (target.kind === "obstacle") {
      const o = app.world.obstacles[target.index];
      offset = [o.x - wx, o.y - wy];
    }
    drag = { ...target, offset };
    canvas.setPointerCapture(e.pointerId);
    canvas.style.cursor = "grabbing";
    e.preventDefault();
  });

  canvas.addEventListener("pointermove", (e) => {
    const [px, py] = local(e);
    if (!drag) {
      const target = pick(px, py);
      const changed = JSON.stringify(target) !== JSON.stringify(hover);
      hover = target;
      canvas.style.cursor = cursorFor(target);
      if (changed) draw();
      return;
    }
    const [wx, wy] = clampToWorld(tf.toWorld(px, py));
    const { world } = app;
    if (drag.kind === "goal") {
      world.goal.x = wx;
      world.goal.y = wy;
    } else if (drag.kind === "robot") {
      app.dyn.setPosition(app.state, wx, wy);
      app.trail.length = 0;
    } else if (drag.kind === "obstacle") {
      const o = world.obstacles[drag.index];
      o.x = wx + drag.offset[0];
      o.y = wy + drag.offset[1];
    } else if (drag.kind === "resize") {
      const o = world.obstacles[drag.index];
      o.r = Math.min(2.5, Math.max(0.15, Math.hypot(wx - o.x, wy - o.y)));
    }
    app.onWorldEdit();
  });

  const endDrag = (e) => {
    if (!drag) return;
    drag = null;
    canvas.releasePointerCapture?.(e.pointerId);
    const [px, py] = local(e);
    hover = pick(px, py);
    canvas.style.cursor = cursorFor(hover);
    draw();
  };
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", () => {
    if (!drag && hover) {
      hover = null;
      draw();
    }
  });

  // Double-click toggles an obstacle: remove the one under the cursor,
  // or drop a new one on empty ground.
  canvas.addEventListener("dblclick", (e) => {
    const [px, py] = local(e);
    const target = pick(px, py);
    if (target?.kind === "obstacle" || target?.kind === "resize") {
      app.world.obstacles.splice(target.index, 1);
    } else if (!target) {
      const [wx, wy] = clampToWorld(tf.toWorld(px, py), 0.3);
      app.world.obstacles.push({ x: wx, y: wy, r: 0.5 });
    } else return;
    hover = null;
    app.onWorldEdit();
  });

  function drawGrid(ctx) {
    const { w, h } = app.world;
    ctx.lineWidth = 1;
    ctx.strokeStyle = COLORS.grid;
    ctx.beginPath();
    for (let x = 1; x < w; x++) {
      const sx = Math.round(tf.x(x)) + 0.5;
      ctx.moveTo(sx, tf.y(0));
      ctx.lineTo(sx, tf.y(h));
    }
    for (let y = 1; y < h; y++) {
      const sy = Math.round(tf.y(y)) + 0.5;
      ctx.moveTo(tf.x(0), sy);
      ctx.lineTo(tf.x(w), sy);
    }
    ctx.stroke();
    ctx.strokeStyle = COLORS.obstacleEdge;
    ctx.lineWidth = 2;
    ctx.strokeRect(tf.x(0), tf.y(h), w * tf.scale, h * tf.scale);
  }

  function tracePath(ctx, pos, offset, n) {
    ctx.moveTo(tf.x(pos[offset]), tf.y(pos[offset + 1]));
    for (let i = 1; i < n; i++) ctx.lineTo(tf.x(pos[offset + 2 * i]), tf.y(pos[offset + 2 * i + 1]));
  }

  function drawSamples(ctx) {
    const p = app.planner;
    const r = p.result;
    if (!r || r.K !== p.K) return;
    const n = r.H + 1;
    let wmax = 0;
    for (let k = 0; k < r.K; k++) wmax = Math.max(wmax, p.weights[k]);
    const buckets = Array.from({ length: BUCKETS }, () => []);
    const hits = [];
    for (let k = 1; k < r.K; k++) {
      const b = bucketOf(p.weights[k] / wmax);
      if (b === 0 && p.hits[k]) hits.push(k);
      else buckets[b].push(k);
    }
    ctx.lineJoin = "round";
    const showHits = app.visible.has("hits");
    const stroke = (list, style) => {
      if (!list.length) return;
      ctx.beginPath();
      for (const k of list) tracePath(ctx, p.pos, k * n * 2, n);
      ctx.strokeStyle = style.color;
      ctx.lineWidth = style.width;
      ctx.stroke();
    };
    if (showHits) stroke(hits, hitStyle);
    else buckets[0].push(...hits);
    buckets.forEach((list, b) => stroke(list, bucketStyle(b)));
  }

  function drawPlan(ctx, pos, n, { color, width, dash }) {
    ctx.save();
    ctx.beginPath();
    tracePath(ctx, pos, 0, n);
    ctx.setLineDash(dash ?? []);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = width + 3;
    ctx.globalAlpha = 0.8;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.restore();
  }

  function drawRobot(ctx) {
    const { state, dyn, inCollision } = app;
    const x = tf.x(state[0]);
    const y = tf.y(state[1]);
    const R = ROBOT_R * tf.scale;
    const th = -dyn.heading(state); // screen y is flipped
    const fill = inCollision ? COLORS.danger : COLORS.ink;
    const active = hover?.kind === "robot" || drag?.kind === "robot";
    ctx.save();
    ctx.translate(x, y);
    if (active) {
      ctx.beginPath();
      ctx.arc(0, 0, R + 7, 0, Math.PI * 2);
      ctx.fillStyle = "#21252922";
      ctx.fill();
    }
    ctx.rotate(th);
    ctx.fillStyle = fill;
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.5;
    if (dyn.id === "bicycle") {
      // Body plus two front wheels turned to the current steering angle.
      const L = R * 2.2;
      const W = R * 1.3;
      const delta = -(app.planner.U[1] ?? 0);
      ctx.beginPath();
      ctx.roundRect(-L * 0.35, -W / 2, L, W, 3);
      ctx.fill();
      ctx.stroke();
      for (const side of [-1, 1]) {
        ctx.save();
        ctx.translate(L * 0.5, side * W * 0.5);
        ctx.rotate(delta);
        ctx.fillStyle = COLORS.ink;
        ctx.fillRect(-R * 0.35, -R * 0.12, R * 0.7, R * 0.24);
        ctx.restore();
      }
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, R, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (dyn.id === "unicycle" || dyn.speed(state) > 0.05) {
        ctx.beginPath();
        ctx.moveTo(R * 0.15, -R * 0.45);
        ctx.lineTo(R * 0.85, 0);
        ctx.lineTo(R * 0.15, R * 0.45);
        ctx.closePath();
        ctx.fillStyle = "#fff";
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawGoal(ctx) {
    const g = app.world.goal;
    const x = tf.x(g.x);
    const y = tf.y(g.y);
    const active = hover?.kind === "goal" || drag?.kind === "goal";
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, active ? 15 : 12, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.goal + "22";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.goal;
    for (const r of [9, 4]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.goal;
    ctx.fill();
    ctx.restore();
  }

  function drawObstacles(ctx) {
    app.world.obstacles.forEach((o, i) => {
      const active = (hover && hover.index === i) || (drag && drag.index === i);
      ctx.beginPath();
      ctx.arc(tf.x(o.x), tf.y(o.y), o.r * tf.scale, 0, Math.PI * 2);
      ctx.fillStyle = active ? "#ced4da" : COLORS.obstacle;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = COLORS.obstacleEdge;
      ctx.stroke();
      if (active) {
        const [hx, hy] = handleAt(o);
        ctx.fillStyle = drag?.kind === "resize" ? COLORS.obstacleEdge : "#fff";
        ctx.fillRect(hx - HANDLE, hy - HANDLE, HANDLE * 2, HANDLE * 2);
        ctx.strokeRect(hx - HANDLE, hy - HANDLE, HANDLE * 2, HANDLE * 2);
      }
    });
  }

  function drawTrail(ctx) {
    const t = app.trail;
    if (t.length < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tf.x(t[0][0]), tf.y(t[0][1]));
    for (const [x, y] of t) ctx.lineTo(tf.x(x), tf.y(y));
    ctx.strokeStyle = COLORS.trail;
    ctx.lineWidth = 2;
    ctx.setLineDash([2, 4]);
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();
  }

  function draw() {
    const { ctx, width, height } = syncCanvasSize(canvas);
    layout(width, height);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, width, height);
    drawGrid(ctx);
    const v = app.visible;
    if (v.has("trail")) drawTrail(ctx);
    if (v.has("samples")) drawSamples(ctx);
    drawObstacles(ctx);
    const r = app.planner.result;
    if (r) {
      if (v.has("prev")) drawPlan(ctx, app.planner.pos, r.H + 1, { color: COLORS.prev, width: 2, dash: [6, 4] });
      if (v.has("plan")) drawPlan(ctx, r.plan, r.H + 1, { color: COLORS.plan, width: 3 });
    }
    drawGoal(ctx);
    drawRobot(ctx);
  }

  new ResizeObserver(draw).observe(canvas);
  return { draw, robotRadius: ROBOT_R };
}
