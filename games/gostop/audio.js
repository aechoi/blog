// Sounds made on the fly with WebAudio: no audio files, so nothing to license.

let ctx = null, master = null, noiseBuf = null;
export const sound = { on: localStorage.getItem("gs-sound") !== "off" };

function ac() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
export function unlock() { if (sound.on) ac(); }
export function setSound(on) { sound.on = on; localStorage.setItem("gs-sound", on ? "on" : "off"); }

function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function noise(t, dur, { type = "bandpass", freq = 1200, q = 1, peak = 0.6, attack = 0.002, to = null } = {}) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain(); env(g, t, attack, peak, dur);
  src.connect(f).connect(g).connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + attack + dur + 0.05);
}
function tone(t, dur, { freq = 440, to = null, type = "sine", peak = 0.4, attack = 0.003 } = {}) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain(); env(g, t, attack, peak, dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + attack + dur + 0.05);
}

const play = (fn) => { if (!sound.on) return; ac(); fn(ctx.currentTime + 0.005); };

export const sfx = {
  whoosh: () => play(t => noise(t, 0.22, { freq: 500, to: 2500, q: 0.8, peak: 0.12, attack: 0.05 })),
  place: () => play(t => { noise(t, 0.05, { type: "highpass", freq: 2500, peak: 0.25 }); tone(t, 0.06, { freq: 220, to: 140, peak: 0.15 }); }),
  smack: () => play(t => {
    noise(t, 0.07, { type: "highpass", freq: 1800, peak: 0.9 });
    noise(t, 0.12, { type: "lowpass", freq: 900, peak: 0.5 });
    tone(t, 0.14, { freq: 160, to: 70, peak: 0.6 });
  }),
  thud: () => play(t => {                  // a miss: dull and short
    noise(t, 0.09, { type: "lowpass", freq: 500, peak: 0.55 });
    tone(t, 0.12, { freq: 110, to: 60, peak: 0.45 });
  }),
  boom: () => play(t => {                  // a hit
    noise(t, 0.05, { type: "highpass", freq: 3000, peak: 1.0 });
    noise(t, 0.35, { type: "lowpass", freq: 1500, to: 120, peak: 0.8 });
    tone(t, 0.55, { freq: 120, to: 38, peak: 0.9 });
    tone(t, 0.2, { freq: 70, to: 45, type: "triangle", peak: 0.5 });
    for (let i = 0; i < 6; i++) tone(t + 0.08 + i * 0.045, 0.18, { freq: 1800 + Math.random() * 2400, peak: 0.07 });
  }),
  groan: () => play(t => {                 // ppuk
    tone(t, 0.55, { freq: 300, to: 110, type: "sawtooth", peak: 0.12 });
    tone(t + 0.05, 0.5, { freq: 240, to: 90, type: "sawtooth", peak: 0.08 });
  }),
  cheer: () => play(t => [0, 4, 7, 12].forEach((s, i) =>
    tone(t + i * 0.07, 0.3, { freq: 523.25 * 2 ** (s / 12), type: "triangle", peak: 0.18 }))),
  go: () => play(t => [0, 5, 9, 12, 17].forEach((s, i) =>
    tone(t + i * 0.06, 0.25, { freq: 392 * 2 ** (s / 12), type: "square", peak: 0.06 }))),
  coins: () => play(t => { for (let i = 0; i < 8; i++) tone(t + i * 0.06, 0.12, { freq: 2200 + (i % 3) * 400, peak: 0.08 }); }),
  jackpot: () => play(t => {              // a ppuk cleared, a sweep, a stack taken
    noise(t, 0.05, { type: "highpass", freq: 3000, peak: 1.0 });
    noise(t, 0.5, { type: "lowpass", freq: 2000, to: 100, peak: 0.9 });
    tone(t, 0.7, { freq: 140, to: 35, peak: 1.0 });
    tone(t, 0.25, { freq: 80, to: 50, type: "triangle", peak: 0.6 });
    [0, 4, 7, 12, 16, 19, 24].forEach((s, i) =>
      tone(t + 0.12 + i * 0.055, 0.35, { freq: 523.25 * 2 ** (s / 12), type: "square", peak: 0.07 }));
    [0, 4, 7, 12].forEach(s => tone(t + 0.55, 0.9, { freq: 1046.5 * 2 ** (s / 12), type: "triangle", peak: 0.12 }));
    for (let i = 0; i < 14; i++) tone(t + 0.5 + i * 0.05, 0.25, { freq: 2500 + Math.random() * 3000, peak: 0.05 });
  }),
  grab: (n = 0) => play(t => {             // a junk taken from another player: ka-ching, higher each time
    const k = 2 ** (Math.min(n, 6) / 12);
    noise(t, 0.08, { type: "highpass", freq: 3500, peak: 0.35 });
    tone(t, 0.08, { freq: 1568 * k, type: "square", peak: 0.08 });
    tone(t + 0.07, 0.4, { freq: 2093 * k, type: "triangle", peak: 0.2 });
    tone(t + 0.07, 0.4, { freq: 3136 * k, peak: 0.08 });
  }),
  tick: () => play(t => tone(t, 0.03, { freq: 1500, peak: 0.08 })),
  steal: () => play(t => { noise(t, 0.15, { freq: 3000, to: 800, peak: 0.15 }); tone(t, 0.1, { freq: 900, to: 1400, peak: 0.06 }); }),
};
