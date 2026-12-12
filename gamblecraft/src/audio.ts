// Little synthesized sounds (no sound files): digging, placing, steps, pops, ouches.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
export const audio = { volume: 0.7 };

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return; }
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = audio.volume;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function setVolume(v: number) {
  audio.volume = v;
  if (master) master.gain.value = v;
}

/** Material of a block, for its sounds. */
export type Mat = 'stone' | 'wood' | 'dirt' | 'sand' | 'grass' | 'glass' | 'wool' | 'snow' | 'plant';

const MAT: Record<Mat, { f: number; q: number; len: number; g: number }> = {
  stone: { f: 900, q: 1.2, len: 0.09, g: 0.5 },
  wood: { f: 420, q: 3, len: 0.1, g: 0.55 },
  dirt: { f: 300, q: 0.8, len: 0.1, g: 0.5 },
  sand: { f: 1800, q: 0.6, len: 0.12, g: 0.35 },
  grass: { f: 1200, q: 0.7, len: 0.11, g: 0.35 },
  glass: { f: 3000, q: 6, len: 0.08, g: 0.35 },
  wool: { f: 500, q: 0.5, len: 0.12, g: 0.3 },
  snow: { f: 2200, q: 0.5, len: 0.12, g: 0.3 },
  plant: { f: 2000, q: 0.8, len: 0.07, g: 0.25 },
};

function noise(f: number, q: number, len: number, g: number, when = 0, type: BiquadFilterType = 'bandpass') {
  if (!ctx || !master || !noiseBuf || audio.volume <= 0) return;
  const t = ctx.currentTime + when;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const fl = ctx.createBiquadFilter();
  fl.type = type; fl.frequency.value = f * (0.9 + Math.random() * 0.2); fl.Q.value = q;
  const gn = ctx.createGain();
  gn.gain.setValueAtTime(g, t);
  gn.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(fl); fl.connect(gn); gn.connect(master);
  src.start(t, Math.random() * 0.5, len + 0.05);
}
function tone(f: number, len: number, g: number, type: OscillatorType = 'sine', slide = 0, when = 0) {
  if (!ctx || !master || audio.volume <= 0) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + len);
  const gn = ctx.createGain();
  gn.gain.setValueAtTime(g, t);
  gn.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(gn); gn.connect(master);
  o.start(t); o.stop(t + len + 0.02);
}

export const sfx = {
  dig(m: Mat) { const p = MAT[m]; noise(p.f, p.q, p.len, p.g * 0.6); },
  brk(m: Mat) { const p = MAT[m]; noise(p.f, p.q, p.len * 2.2, p.g); noise(p.f * 0.6, p.q, p.len * 1.5, p.g * 0.6, 0.03); },
  place(m: Mat) { const p = MAT[m]; noise(p.f * 0.8, p.q, p.len * 1.4, p.g); },
  step(m: Mat) { const p = MAT[m]; noise(p.f, p.q, p.len * 0.8, p.g * 0.35); },
  pop() { tone(520, 0.08, 0.18, 'sine', 500); },
  hurt() { tone(330, 0.16, 0.25, 'square', -160); },
  mobHurt(hi: boolean) { tone(hi ? 700 : 260, 0.14, 0.2, 'triangle', hi ? -300 : -100); },
  crunch() { noise(650 + Math.random() * 300, 1, 0.05, 0.22, 0); },
  eat() { for (let i = 0; i < 3; i++) noise(700, 1, 0.06, 0.3, i * 0.11); },
  click() { tone(880, 0.04, 0.12, 'triangle'); },
  craft() { tone(660, 0.07, 0.15, 'triangle'); tone(990, 0.1, 0.15, 'triangle', 0, 0.07); },
  splash() { noise(900, 0.5, 0.35, 0.35, 0, 'lowpass'); },
  door() { noise(380, 4, 0.12, 0.5); tone(140, 0.08, 0.15, 'triangle'); },
  fade() { tone(500, 0.5, 0.12, 'sine', -380); },
  levelUp() { [523, 659, 784].forEach((f, i) => tone(f, 0.16, 0.14, 'triangle', 0, i * 0.08)); },
};

import { B, block } from './blocks';
export function matOf(id: number): Mat {
  const k = block(id).key;
  if (id === B.glass || id === B.ice || id === B.lamp) return 'glass';
  if (k.startsWith('wool')) return 'wool';
  if (id === B.sand || id === B.gravel) return 'sand';
  if (id === B.snow || id === B.snowy_grass) return 'snow';
  if (id === B.grass || id === B.hay || id === B.farmland) return 'grass';
  if (id === B.dirt || id === B.clay) return 'dirt';
  const d = block(id);
  if (d.shape === 'cross' || d.shape === 'crop' || d.key.includes('leaves')) return 'plant';
  if (d.tool === 'axe') return 'wood';
  return 'stone';
}
