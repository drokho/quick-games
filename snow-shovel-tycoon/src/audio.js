// Every sound is synthesized with WebAudio: no audio files.
let ctx = null, master = null, noiseBuf = null, muted = false;
const last = {};

export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.6; }
export function unlock() {
  if (!ctx) {
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = muted ? 0 : 0.6; master.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { ctx = null; return; }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
}
export function suspend() { if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {}); }

function ok(name, gap) {
  if (!ctx || muted) return false;
  const t = ctx.currentTime;
  if (gap && last[name] && t - last[name] < gap) return false;
  last[name] = t; return true;
}
function tone(freq, dur, type = 'sine', vol = 0.3, when = 0, slideTo = 0) {
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, freq, vol = 0.3, when = 0, q = 1, type = 'bandpass', slideTo = 0) {
  const t = ctx.currentTime + when;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}

export const sfx = {
  scoop() { if (ok('scoop', 0.06)) noise(0.12, 900 + Math.random() * 700, 0.22, 0, 1.2, 'bandpass', 400); },
  coin() { if (ok('coin', 0.05)) { tone(1320, 0.08, 'square', 0.07); tone(1760, 0.14, 'square', 0.07, 0.06); } },
  paid() { if (ok('paid', 0.2)) [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.18, 'triangle', 0.18, i * 0.07)); },
  buy() { if (ok('buy', 0.1)) [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.15, 'square', 0.08, i * 0.05)); },
  nope() { if (ok('nope', 0.2)) tone(220, 0.18, 'sawtooth', 0.08, 0, 160); },
  pop() { if (ok('pop', 0.08)) { tone(500, 0.12, 'sine', 0.3, 0, 1400); noise(0.08, 3000, 0.1); } },
  sparkle() { if (ok('sparkle', 0.2)) [1568, 2093, 2637, 3136, 2637, 3136].forEach((f, i) => tone(f, 0.25, 'sine', 0.1, i * 0.06)); },
  crack() { if (ok('crack', 0.05)) { noise(0.15, 2500, 0.35, 0, 3); tone(180, 0.1, 'square', 0.08); } },
  tired() { if (ok('tired', 1.2)) tone(400, 0.3, 'sine', 0.12, 0, 250); },
  rumble(v = 0.3) { if (ok('rumble', 0.25)) noise(0.5, 90, v, 0, 0.7, 'lowpass'); },
  roar() {
    if (!ok('roar', 1)) return;
    tone(160, 1.1, 'sawtooth', 0.22, 0, 70); tone(240, 1.0, 'sawtooth', 0.12, 0.05, 110);
    noise(1.1, 500, 0.25, 0, 0.8, 'lowpass', 150);
  },
  chirp() { if (ok('chirp', 0.3)) { tone(700, 0.15, 'sine', 0.25, 0, 1200); tone(900, 0.2, 'sine', 0.25, 0.18, 1500); } },
  stomp() { if (ok('stomp', 0.3)) { tone(90, 0.4, 'sine', 0.5, 0, 40); noise(0.5, 300, 0.4, 0, 0.7, 'lowpass', 80); } },
  fanfare() { if (ok('fanfare', 1)) [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i === 6 ? 0.6 : 0.2, 'triangle', 0.2, i * 0.13)); },
  snowfall() { if (ok('snowfall', 1)) noise(0.9, 4000, 0.05, 0, 0.5, 'highpass'); },
  tap() { if (ok('tap', 0.04)) tone(880, 0.05, 'sine', 0.12); }
};
