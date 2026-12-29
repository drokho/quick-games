// Sound: everything is made with WebAudio, nothing is loaded.
import { store } from '../run.js';
import { paused } from './loop.js';
import { F, G } from './state.js';
import { $, clamp, rand } from './util.js';

export let AC = null, master = null, rumbleGain = null, noiseBuf = null, muted = store.get('muted', false);
export function audioInit() {
  if (AC) { if (AC.state === 'suspended' && !paused) AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = muted ? 0 : 1; master.connect(AC.destination);

    noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // wind
    const wind = AC.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
    const wf = AC.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.value = 420; wf.Q.value = 0.5;
    const wg = AC.createGain(); wg.gain.value = 0.05;
    const lfo = AC.createOscillator(); lfo.frequency.value = 0.13;
    const lg = AC.createGain(); lg.gain.value = 180;
    lfo.connect(lg); lg.connect(wf.frequency); lfo.start();
    wind.connect(wf); wf.connect(wg); wg.connect(master); wind.start();

    // the thing: a low grinding rumble that gets louder as it gets closer
    rumbleGain = AC.createGain(); rumbleGain.gain.value = 0;
    const rf = AC.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 240;
    for (const f of [55, 83.5]) {
      const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(rf); o.start();
    }
    const trem = AC.createGain(); trem.gain.value = 0.7;
    const tl = AC.createOscillator(); tl.frequency.value = 11; const tg = AC.createGain(); tg.gain.value = 0.3;
    tl.connect(tg); tg.connect(trem.gain); tl.start();
    rf.connect(trem); trem.connect(rumbleGain); rumbleGain.connect(master);
  } catch (e) { AC = null; }
}
// The helicopter's engine: a low drone chopped by the rotor, winding up over a few seconds.
export let engine = null;
export function startEngine() {
  if (!AC || engine) return;
  try {
    const t = AC.currentTime, g = AC.createGain(), f = AC.createBiquadFilter(), chop = AC.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.3, t + 2.4);
    f.type = 'lowpass'; f.frequency.setValueAtTime(260, t); f.frequency.linearRampToValueAtTime(900, t + 3);
    const nodes = [];
    for (const [type, f0, f1] of [['sawtooth', 44, 98], ['square', 22, 49]]) {
      const o = AC.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + 3);
      o.connect(f); o.start(); nodes.push(o);
    }
    const n = AC.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const ng = AC.createGain(); ng.gain.value = 0.5; n.connect(ng); ng.connect(f); n.start(); nodes.push(n);
    const lfo = AC.createOscillator(), lg = AC.createGain();
    lfo.type = 'square'; lfo.frequency.setValueAtTime(5, t); lfo.frequency.linearRampToValueAtTime(21, t + 3);
    lg.gain.value = 0.45; chop.gain.value = 0.55; lfo.connect(lg); lg.connect(chop.gain); lfo.start(); nodes.push(lfo);
    f.connect(chop); chop.connect(g); g.connect(master);
    engine = { g, nodes };
  } catch (e) { engine = null; }
}
export function stopEngine() {
  stopSled();
  if (!engine) return;
  const e = engine; engine = null;
  try { e.g.gain.setTargetAtTime(0, AC.currentTime, 0.35); for (const n of e.nodes) n.stop(AC.currentTime + 1.5); } catch (err) {}
}
// The snowmobile's engine: a rough two-stroke buzz whose pitch and loudness follow `k` (0 ticking over .. 1 flat out,
// a little more on a boost). Called every frame of a supply run (sled/ride.js); `on` false lets it die away.
let sled = null;
// (`flat`: as fast as it goes. The putter smooths into one steady top note, a little higher, so you can hear it without looking)
export function sledEngine(k, on, flat) {
  if (!AC) return;
  if (!on) { stopSled(); return; }
  try {
    const t = AC.currentTime;
    if (!sled) {
      const g = AC.createGain(), f = AC.createBiquadFilter(), trem = AC.createGain(), nodes = [], osc = [];
      g.gain.value = 0; f.type = 'lowpass'; f.Q.value = 1.4; trem.gain.value = 0.75;
      for (const [type, mul, vol] of [['sawtooth', 1, 0.5], ['square', 0.5, 0.42], ['sawtooth', 1.51, 0.16]]) { const o = AC.createOscillator(), og = AC.createGain(); o.type = type; o.frequency.value = 46 * mul; og.gain.value = vol; o.connect(og); og.connect(f); o.start(); osc.push([o, mul]); nodes.push(o); }
      const n = AC.createBufferSource(), ng = AC.createGain(); n.buffer = noiseBuf; n.loop = true; ng.gain.value = 0.12; n.connect(ng); ng.connect(f); n.start(); nodes.push(n);
      const lfo = AC.createOscillator(), lg = AC.createGain(); lfo.type = 'square'; lfo.frequency.value = 13; lg.gain.value = 0.25; lfo.connect(lg); lg.connect(trem.gain); lfo.start(); nodes.push(lfo);
      f.connect(trem); trem.connect(g); g.connect(master);
      sled = { g, f, lfo, lg, osc, nodes };
    }
    for (const [o, mul] of sled.osc) o.frequency.setTargetAtTime((44 + 92 * k) * (flat ? 1.07 : 1) * mul, t, flat ? 0.16 : 0.09);
    sled.lfo.frequency.setTargetAtTime(11 + 30 * k, t, 0.09);
    sled.lg.gain.setTargetAtTime(flat ? 0.06 : 0.25, t, 0.2);
    sled.f.frequency.setTargetAtTime(320 + 1500 * k, t, 0.1);
    sled.g.gain.setTargetAtTime(0.045 + 0.085 * k, t, 0.12);
  } catch (e) { sled = null; }
}
function stopSled() {
  if (!sled) return;
  const e = sled; sled = null;
  try { e.g.gain.setTargetAtTime(0, AC.currentTime, 0.16); for (const n of e.nodes) n.stop(AC.currentTime + 1); } catch (err) { /* already stopped */ }
}
export function noiseHit(freq, q, vol, dur, type) {
  if (!AC) return;
  const s = AC.createBufferSource(); s.buffer = noiseBuf;
  const f = AC.createBiquadFilter(); f.type = type || 'bandpass'; f.frequency.value = freq; f.Q.value = q;
  const g = AC.createGain(), t = AC.currentTime;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 1.5, dur + 0.05);
}
export function tone(freq, to, vol, dur, type, delay) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + (delay || 0);
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
}
export const sfx = {
  step: v => noiseHit(rand(1200, 2100), 1.2, v || 0.11, 0.09),
  caught: () => { tone(120, 28, 0.6, 0.7); noiseHit(500, 0.6, 0.5, 0.6, 'lowpass'); },
  grab: () => { tone(160, 50, 0.5, 0.35); noiseHit(700, 0.8, 0.4, 0.3, 'lowpass'); },
  froze: () => { tone(1400, 500, 0.12, 0.9, 'triangle'); noiseHit(5000, 2, 0.12, 0.8); },
  pickup: () => { tone(520, 0, 0.14, 0.12, 'triangle'); tone(780, 0, 0.14, 0.2, 'triangle', 0.07); },
  join: () => { tone(523, 0, 0.16, 0.16, 'triangle'); tone(659, 0, 0.16, 0.16, 'triangle', 0.1); tone(784, 0, 0.16, 0.3, 'triangle', 0.2); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0, 0.18, 0.4, 'triangle', i * 0.13)); },
  throw: () => noiseHit(900, 0.8, 0.12, 0.25),
  boost: () => { tone(330, 990, 0.16, 0.28, 'triangle'); noiseHit(2400, 1.2, 0.12, 0.3); },
  whoosh: () => { noiseHit(520, 0.5, 0.14, 2.4); noiseHit(1400, 0.7, 0.05, 2.2); },
  thump: () => { tone(120, 48, 0.4, 0.2); noiseHit(380, 0.8, 0.3, 0.16, 'lowpass'); },
  shiver: () => { tone(392, 262, 0.13, 0.32, 'triangle'); tone(294, 196, 0.1, 0.4, 'triangle', 0.16); noiseHit(6200, 3, 0.05, 0.3); },
  door: () => noiseHit(500, 1.5, 0.2, 0.12, 'lowpass'),
  wrench: () => { tone(740, 520, 0.2, 0.1, 'square'); noiseHit(3200, 7, 0.25, 0.08); },
  clank: v => { v = v === undefined ? 1 : v; tone(rand(820, 1150), rand(500, 700), 0.2 * v, 0.07, 'square'); noiseHit(rand(2400, 4200), 8, 0.3 * v, 0.09); },
  ready: () => tone(1320, 0, 0.1, 0.12, 'triangle'),
  scrape: () => noiseHit(rand(700, 1300), 1.4, 0.07, 0.13),
  thud: () => { tone(70, 34, 0.5, 0.32); noiseHit(160, 0.7, 0.34, 0.26, 'lowpass'); noiseHit(900, 1.5, 0.08, 0.12, 'bandpass'); },   // a monster's head into a wall: dull, heavy, a crack of timber
  clack: () => { tone(rand(380, 460), 0, 0.12, 0.05, 'square'); noiseHit(rand(1500, 2100), 4, 0.1, 0.05); },
  squeak: () => { tone(rand(2300, 2900), rand(3200, 3800), 0.07, 0.06, 'square'); tone(rand(2600, 3100), 0, 0.05, 0.05, 'square', 0.08); },
  rattle: () => { noiseHit(rand(2600, 3400), 6, 0.2, 0.06); tone(rand(1500, 1900), 0, 0.05, 0.05, 'square'); },
  growl: () => tone(95, 55, 0.4, 0.4, 'sawtooth'),
  lunge: () => { tone(70, 240, 0.4, 0.3, 'sawtooth'); noiseHit(700, 0.6, 0.4, 0.35, 'lowpass'); },
  close: () => { noiseHit(2600, 1, 0.16, 0.22); tone(880, 1320, 0.14, 0.22, 'triangle'); },
  snap: () => { noiseHit(1800, 3, 0.5, 0.07); tone(200, 60, 0.5, 0.12, 'square'); },
  lamp: () => { noiseHit(3800, 9, 0.16, 0.03); tone(2100, 1500, 0.05, 0.03, 'square'); },   // a flashlight's switch
  wake: () => { tone(70, 40, 0.5, 0.9, 'sawtooth'); noiseHit(300, 0.7, 0.3, 0.8, 'lowpass'); }
};

export function initAudio() {
$('mute').addEventListener('click', e => {
  muted = !muted; e.currentTarget.classList.toggle('off', muted);
  e.currentTarget.setAttribute('aria-label', muted ? 'Turn sound on' : 'Mute sound');
  audioInit(); if (master) master.gain.value = muted ? 0 : 1;
  store.set('muted', muted);
});
$('mute').classList.toggle('off', muted);
}

// the low rumble: louder the nearer a monster is, and louder still when it's after something
export function setRumble() {
  const near = F.near, nearHunting = F.nearHunting;
  if (rumbleGain) {
    const prox = clamp(1 - near / 300, 0, 1);
    const vol = G.mode !== 'play' && G.mode !== 'dying' ? prox * 0.05 : Math.pow(prox, 1.4) * (nearHunting ? 0.42 : 0.2) * (G.inside ? 0.5 : 1);
    rumbleGain.gain.setTargetAtTime(vol, AC.currentTime, 0.08);
  }
}
