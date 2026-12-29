// Confetti on a canvas over the page, and camera shake.

const canvas = document.createElement("canvas");
canvas.id = "confetti";
document.body.append(canvas);
const g = canvas.getContext("2d");
let parts = [], running = false;
export const motion = {
  reduced: localStorage.getItem("gs-motion") === "reduced" ||
           (localStorage.getItem("gs-motion") === null && matchMedia("(prefers-reduced-motion: reduce)").matches),
};
export function setReduced(r) { motion.reduced = r; localStorage.setItem("gs-motion", r ? "reduced" : "full"); }

function resize() { canvas.width = innerWidth * devicePixelRatio; canvas.height = innerHeight * devicePixelRatio; }
addEventListener("resize", resize); resize();

const COLORS = ["#ffd447", "#ff5d73", "#4cc9f0", "#7bf1a8", "#f9844a", "#c77dff", "#ffffff"];

export function confetti(x, y, n = 140, power = 1) {
  if (motion.reduced) n = Math.min(n, 30);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
    const v = (5 + Math.random() * 9) * power;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, r: Math.random() * Math.PI,
                 vr: (Math.random() - 0.5) * 0.4, w: 5 + Math.random() * 6, h: 3 + Math.random() * 5,
                 c: COLORS[i % COLORS.length], life: 1, decay: 0.006 + Math.random() * 0.01 });
  }
  if (!running) { running = true; requestAnimationFrame(tick); }
}

// a burst of sparks without paper: for smaller hits
export function sparks(x, y, n = 40) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = 2 + Math.random() * 6;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: 0, vr: 0, w: 3, h: 3,
                 c: "#ffe9a8", life: 1, decay: 0.03 + Math.random() * 0.03, spark: true });
  }
  if (!running) { running = true; requestAnimationFrame(tick); }
}

function tick() {
  const d = devicePixelRatio;
  g.clearRect(0, 0, canvas.width, canvas.height);
  parts = parts.filter(p => p.life > 0 && p.y < innerHeight + 40);
  for (const p of parts) {
    p.x += p.vx; p.y += p.vy; p.vy += p.spark ? 0.05 : 0.28; p.vx *= 0.985; p.r += p.vr; p.life -= p.decay;
    g.save();
    g.globalAlpha = Math.max(0, Math.min(1, p.life * 1.5));
    g.translate(p.x * d, p.y * d); g.rotate(p.r);
    g.fillStyle = p.c;
    if (p.spark) { g.beginPath(); g.arc(0, 0, 2 * d, 0, 7); g.fill(); }
    else g.fillRect(-p.w * d / 2, -p.h * d / 2, p.w * d, p.h * d * Math.abs(Math.cos(p.r * 3)));
    g.restore();
  }
  if (parts.length) requestAnimationFrame(tick); else { running = false; g.clearRect(0, 0, canvas.width, canvas.height); }
}

export function shake(el, strength = 10, ms = 380) {
  if (motion.reduced) strength = Math.min(strength, 2);
  const frames = [];
  for (let i = 0; i <= 8; i++) {
    const k = strength * (1 - i / 8);
    frames.push({ transform: `translate(${(Math.random() - 0.5) * 2 * k}px, ${(Math.random() - 0.5) * 2 * k}px) rotate(${(Math.random() - 0.5) * k * 0.08}deg)` });
  }
  frames[frames.length - 1] = { transform: "none" };
  return el.animate(frames, { duration: ms, easing: "ease-out" }).finished;
}
