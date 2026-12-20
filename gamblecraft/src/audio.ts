// Sound effects: recorded clips in public/sfx (made with RUN's sound generator), loaded after the
// first tap. Until a clip has loaded, or if it can't, the little synthesized version plays instead.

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
  void loadClips();
}

// ---------------------------------------------------------------- recorded clips
const MATS = ['stone', 'wood', 'dirt', 'sand', 'grass', 'glass', 'wool', 'snow', 'plant'];
const MOBS = ['sheep', 'pig', 'cow', 'chicken', 'gloomling', 'mudlump'];
const CLIPS = [
  ...MATS.flatMap(m => [`break_${m}`, `dig_${m}`, `step_${m}`]),
  ...MOBS.flatMap(m => [`${m}_hurt`, `${m}_idle`]),
  'hurt', 'crunch', 'gulp', 'splash', 'whoosh', 'door', 'chest', 'pickup', 'poof', 'craft', 'chime',
];
const clips = new Map<string, AudioBuffer>();
async function loadClips() {
  const base = import.meta.env.BASE_URL;
  // a few at a time, so an old tablet isn't swamped while the world loads
  const queue = [...CLIPS];
  const worker = async () => {
    for (let name = queue.shift(); name; name = queue.shift()) {
      try {
        const r = await fetch(`${base}sfx/${name}.mp3`);
        if (!r.ok || (r.headers.get('content-type') ?? '').includes('html')) continue;
        const data = await r.arrayBuffer();
        // old tablets only know the callback form; newer ones also return a promise we must catch
        const buf = await new Promise<AudioBuffer>((ok, bad) => { const pr = ctx!.decodeAudioData(data, ok, bad) as Promise<AudioBuffer> | undefined; pr?.catch?.(bad); });
        clips.set(name, buf);
      } catch { /* keep the synthesized sound */ }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
/** Plays a clip; false if it isn't loaded (so the caller can synthesize instead). */
function clip(name: string, vol = 1, pitch = 1, vary = 0.08): boolean {
  const buf = clips.get(name);
  if (!buf || !ctx || !master) return false;
  if (audio.volume <= 0) return true;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = pitch * (1 - vary + Math.random() * vary * 2);
  const gn = ctx.createGain();
  gn.gain.value = vol;
  src.connect(gn); gn.connect(master);
  src.start();
  return true;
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

/** A voice for creature calls (horses.ts): a tone sliding from f0 to f1 with a wobble, softened by a low-pass. */
export function voice(f0: number, f1: number, len: number, g: number, type: OscillatorType = 'sawtooth', wob = 0, wobHz = 10, when = 0, cut = 2400) {
  if (!ctx || !master || audio.volume <= 0) return;
  const t = ctx.currentTime + when;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + len);
  if (wob) {
    const l = ctx.createOscillator(), lg = ctx.createGain();
    l.frequency.value = wobHz; lg.gain.value = wob;
    l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + len + 0.05);
  }
  const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut;
  const gn = ctx.createGain();
  gn.gain.setValueAtTime(0.001, t);
  gn.gain.exponentialRampToValueAtTime(g, t + 0.04);
  gn.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(fl); fl.connect(gn); gn.connect(master);
  o.start(t); o.stop(t + len + 0.05);
}
export { tone as synthTone, noise as synthNoise };
/** Calls of creatures with no recorded clip, by kind (horses.ts adds the horse's). */
export const IDLE_CALLS: Record<string, (dist: number) => void> = {};

const FOLK_HUM: Record<string, number> = { farmer: 300, smith: 220, librarian: 340, shepherd: 280, fisher: 200, builder: 250, witch: 420, hairdresser: 360 };
export const sfx = {
  dig(m: Mat) { if (!clip(`dig_${m}`, 0.55)) { const p = MAT[m]; noise(p.f, p.q, p.len, p.g * 0.6); } },
  brk(m: Mat) { if (!clip(`break_${m}`, 0.8)) { const p = MAT[m]; noise(p.f, p.q, p.len * 2.2, p.g); noise(p.f * 0.6, p.q, p.len * 1.5, p.g * 0.6, 0.03); } },
  place(m: Mat) { if (!clip(`dig_${m}`, 0.75, 0.85)) { const p = MAT[m]; noise(p.f * 0.8, p.q, p.len * 1.4, p.g); } },
  step(m: Mat) { if (!clip(`step_${m}`, 0.3, 1, 0.12)) { const p = MAT[m]; noise(p.f, p.q, p.len * 0.8, p.g * 0.35); } },
  pop() { tone(520, 0.08, 0.18, 'sine', 500); },
  pickup() { if (!clip('pickup', 0.5, 1, 0.1)) tone(520, 0.08, 0.18, 'sine', 500); },
  hurt() { if (!clip('hurt', 0.8)) tone(330, 0.16, 0.25, 'square', -160); },
  mobHurt(kind: string) { if (!clip(`${kind}_hurt`, 0.55)) { const hi = kind === 'chicken' || kind === 'sheep'; tone(hi ? 700 : 260, 0.14, 0.2, 'triangle', hi ? -300 : -100); } },
  /** A creature's call, quieter the further away it is. */
  mobIdle(kind: string, dist: number) {
    if (IDLE_CALLS[kind]) { IDLE_CALLS[kind](dist); return; }
    // village folk hum a friendly "hm-hmm" (no recorded clips for them)
    if (FOLK_HUM[kind]) { const g = Math.max(0, 0.12 * (1 - dist / 18)), f = FOLK_HUM[kind] * (0.95 + Math.random() * 0.1); if (g > 0.01) { tone(f, 0.14, g, 'sine', f * 0.15); tone(f * 1.25, 0.18, g, 'sine', -f * 0.1, 0.16); } return; }
    clip(`${kind}_idle`, Math.max(0, 0.45 * (1 - dist / 18)), 1, 0.1);
  },
  /** A swap with village folk: a happy little "thank you" tune. */
  thanks() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.14, 0.13, 'triangle', 0, i * 0.075)); tone(1568, 0.3, 0.05, 'sine', 0, 0.3); },
  /** Village folk bumped: a sad little "aww". */
  aww() { tone(392, 0.32, 0.12, 'triangle', -120); },
  crunch() { if (!clip('crunch', 0.6, 1, 0.12)) noise(650 + Math.random() * 300, 1, 0.05, 0.22, 0); },
  eat() { if (!clip('gulp', 0.7)) for (let i = 0; i < 3; i++) noise(700, 1, 0.06, 0.3, i * 0.11); },
  whoosh() { clip('whoosh', 0.35, 1, 0.15); },
  /** The bow: a twang, deeper the harder it was drawn. */
  bow(power: number) { tone(260 - power * 90, 0.16, 0.22, 'triangle', -120); noise(2600, 2, 0.06, 0.12 + power * 0.1, 0, 'highpass'); },
  /** An arrow thunking into a block. */
  thunk() { noise(420, 3, 0.06, 0.35); tone(150, 0.05, 0.12, 'triangle', -40); },
  /** A blow caught on the shield. */
  block() { noise(1500, 3, 0.09, 0.45); tone(210, 0.12, 0.2, 'square', -60); },
  /** Shears: two quick snips. */
  snip() { noise(4200, 4, 0.035, 0.3); noise(3800, 4, 0.035, 0.3, 0.09); },
  click() { tone(880, 0.04, 0.12, 'triangle'); },
  craft() { if (!clip('craft', 0.6, 1, 0.03)) { tone(660, 0.07, 0.15, 'triangle'); tone(990, 0.1, 0.15, 'triangle', 0, 0.07); } },
  splash() { if (!clip('splash', 0.6)) noise(900, 0.5, 0.35, 0.35, 0, 'lowpass'); },
  door() { if (!clip('door', 0.7)) { noise(380, 4, 0.12, 0.5); tone(140, 0.08, 0.15, 'triangle'); } },
  /** A fridge door: the soft pop of the seal, then a cool low hum. */
  fridge() { noise(900, 1.5, 0.08, 0.35); tone(118, 0.9, 0.07, 'sine', 4, 0.05); tone(236, 0.7, 0.025, 'sine', -6, 0.08); tone(59, 0.9, 0.06, 'triangle', 0, 0.05); },
  chest() { if (!clip('chest', 0.7)) { noise(380, 4, 0.12, 0.5); tone(140, 0.08, 0.15, 'triangle'); } },
  fade() { if (!clip('poof', 0.6)) tone(500, 0.5, 0.12, 'sine', -380); },
  /** A portal opening, and the shimmer of stepping through one (portal.ts). */
  portal() { [392, 523, 659, 880].forEach((f, i) => tone(f, 0.5, 0.08, 'sine', f * 0.5, i * 0.09)); noise(2400, 2, 0.9, 0.05, 0.05, 'highpass'); },
  // ---- the Good Witch and her potions (witch.ts, boosts.ts)
  /** Drinking a boost potion: a magical rising sparkle with a shimmer of bells. */
  sparkle() {
    [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, 0.22, 0.09, 'sine', f * 0.08, i * 0.05));
    [2637, 3136, 2349].forEach((f, i) => tone(f, 0.12, 0.035, 'triangle', 0, 0.12 + i * 0.07));
    noise(6000, 2, 0.4, 0.05, 0.05, 'highpass');
  },
  /** A sip while drinking. */
  sip() { noise(500, 2, 0.07, 0.22); tone(340 + Math.random() * 60, 0.06, 0.06, 'sine', 120); },
  /** The witch says "hel-lo!": two bright rising notes and a twinkle. */
  witchHello() {
    tone(587, 0.16, 0.13, 'triangle', 60); tone(784, 0.26, 0.13, 'triangle', 90, 0.16);
    tone(1568, 0.3, 0.04, 'sine', 0, 0.3); tone(2093, 0.3, 0.03, 'sine', 0, 0.38);
  },
  /** Bumped: a little giggle. */
  witchGiggle() { [700, 820, 760, 880].forEach((f, i) => tone(f, 0.07, 0.07, 'triangle', -40, i * 0.08)); },
  /** Her pot going blub. */
  bubble() { tone(180 + Math.random() * 80, 0.12, 0.08, 'sine', 160); },
  /** Starshine: a blow that just bounces off you. */
  ting() { tone(1760, 0.25, 0.08, 'sine', 0); tone(2637, 0.2, 0.04, 'sine', 0, 0.03); },
  /** Castles (castle.ts): a raider horn when they spot you (`low` for the Captain's fall), and the fanfare when you win one. */
  horn(low = false) { const f = low ? 110 : 147; tone(f, 0.9, 0.12, 'sawtooth', f * 0.06); tone(f * 1.5, 0.7, 0.06, 'sawtooth', -f * 0.1, 0.1); },
  fanfare() {
    const n: [number, number, number][] = [[392, 0, 0.14], [523, 0.15, 0.14], [659, 0.3, 0.14], [784, 0.45, 0.32], [659, 0.8, 0.14], [784, 0.95, 0.6]];
    for (const [f, t, l] of n) { tone(f, l, 0.1, 'square', 0, t); tone(f * 2, l, 0.04, 'triangle', 0, t); tone(f / 2, l, 0.06, 'sawtooth', 0, t); }
    tone(1568, 0.8, 0.05, 'sine', 0, 1.0); noise(3000, 1, 0.6, 0.06, 0.95, 'highpass');
  },
  levelUp() { if (!clip('chime', 0.6, 1, 0)) [523, 659, 784].forEach((f, i) => tone(f, 0.16, 0.14, 'triangle', 0, i * 0.08)); },
};

import { B, block } from './blocks';
export function matOf(id: number): Mat {
  const k = block(id).key;
  if (id === B.glass || id === B.ice || id === B.lamp) return 'glass';
  if (k.startsWith('wool')) return 'wool';
  if (k.startsWith('tinted_glass') || k === 'window_pane' || k === 'hanging_lamp') return 'glass';
  if (id === B.sand || id === B.gravel || id === B.red_sand) return 'sand';
  if (id === B.snow || id === B.snowy_grass) return 'snow';
  if (id === B.grass || id === B.hay || id === B.farmland || id === B.swamp_grass || id === B.golden_grass) return 'grass';
  if (id === B.dirt || id === B.clay || id === B.mud) return 'dirt';
  const d = block(id);
  if (d.shape === 'cross' || d.shape === 'crop' || d.key.includes('leaves')) return 'plant';
  if (d.tool === 'axe') return 'wood';
  return 'stone';
}

// ---------------------------------------------------------------- weather (weather.ts)
// Rain is a looping, filtered hiss made here (no recorded clip); thunder is a long low rumble.
let rainNodes: { gain: GainNode; hi: BiquadFilterNode } | null = null;
let rainBuf: AudioBuffer | null = null;
/** 3 seconds of soft noise with little random patters in it, looped for the rain. */
function makeRainBuf(c: AudioContext) {
  const n = c.sampleRate * 3, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    // a little smoothed (softer than plain hiss) plus the odd louder drop
    last = last * 0.55 + (Math.random() * 2 - 1) * 0.45;
    d[i] = last * (Math.random() < 0.0008 ? 3 : 1);
  }
  // fade the ends together so the loop has no click
  const f = Math.floor(c.sampleRate * 0.05);
  for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[n - f + i] * (1 - k); }
  return b;
}
/** How loud the rain is (0 = silent); `muffled` when there's a roof over you. Cheap to call every frame. */
export function rainLevel(v: number, muffled = false) {
  if (!ctx || !master) return;
  if (!rainNodes) {
    if (v <= 0.001) return;
    rainBuf ??= makeRainBuf(ctx);
    const src = ctx.createBufferSource();
    src.buffer = rainBuf; src.loop = true;
    const hi = ctx.createBiquadFilter(); hi.type = 'lowpass'; hi.frequency.value = 5000;
    const lo = ctx.createBiquadFilter(); lo.type = 'highpass'; lo.frequency.value = 400;
    const gain = ctx.createGain(); gain.gain.value = 0;
    src.connect(lo); lo.connect(hi); hi.connect(gain); gain.connect(master);
    src.start();
    rainNodes = { gain, hi };
  }
  const t = ctx.currentTime;
  rainNodes.gain.gain.setTargetAtTime(Math.max(0, v) * (muffled ? 0.3 : 0.5), t, 0.4);
  rainNodes.hi.frequency.setTargetAtTime(muffled ? 900 : 5000, t, 0.4);
}
/** A thunder rumble; `near` (0..1) makes it louder and sharper. */
export function thunder(near: number) {
  if (!ctx || !master || !noiseBuf || audio.volume <= 0) return;
  const t = ctx.currentTime, len = 2.5 + (1 - near) * 2;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  src.playbackRate.value = 0.5;
  const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.Q.value = 0.7;
  fl.frequency.setValueAtTime(260 + near * 500, t);
  fl.frequency.exponentialRampToValueAtTime(70, t + len);
  const gn = ctx.createGain();
  const peak = 0.35 + near * 0.45;
  gn.gain.setValueAtTime(0.001, t);
  gn.gain.exponentialRampToValueAtTime(peak, t + 0.08 + (1 - near) * 0.4);
  gn.gain.setTargetAtTime(peak * 0.5, t + 0.5, 0.3);
  gn.gain.exponentialRampToValueAtTime(0.001, t + len);
  src.connect(fl); fl.connect(gn); gn.connect(master);
  src.start(t, Math.random() * 0.5); src.stop(t + len + 0.1);
  // a second roll a moment later
  noise(90, 0.7, len * 0.7, peak * 0.5, 0.4 + Math.random() * 0.5, 'lowpass');
}
