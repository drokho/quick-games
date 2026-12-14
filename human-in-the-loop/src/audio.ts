// Small synthesized sounds: typing ticks, window pops, the question chime, glitches, the alarm.
import type { Mood } from './story/types';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let lastTick = 0;

export function unlockAudio() {
  if (ctx) {
    void ctx.resume();
    return;
  }
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

export function setMuted(m: boolean) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.5;
}
export const isMuted = () => muted;

function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.05, at = 0, slideTo?: number) {
  if (!ctx || !master) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, vol = 0.08) {
  if (!ctx || !master) return;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(g).connect(master);
  src.start();
}

const CHORDS: Record<Mood, number[]> = {
  neutral: [220, 277, 330],
  good: [262, 330, 392, 523],
  great: [262, 330, 392, 494, 659],
  bad: [110, 117, 165],
  warn: [196, 233, 294],
  creepy: [185, 196, 262],
  love: [294, 370, 440, 554],
  funny: [262, 330, 392, 466],
  weird: [233, 311, 349, 466],
};

export type Sfx = 'tick' | 'window' | 'ask' | 'tap' | 'glitch' | 'alarm' | 'thud';

export function sfx(kind: Sfx) {
  if (!ctx || muted) return;
  switch (kind) {
    case 'tick': {
      const now = performance.now();
      if (now - lastTick < 45) return;
      lastTick = now;
      tone(1800 + Math.random() * 600, 0.012, 'square', 0.012);
      break;
    }
    case 'window':
      tone(660, 0.06, 'square', 0.03);
      tone(990, 0.08, 'square', 0.03, 0.06);
      break;
    case 'ask':
      tone(880, 0.12, 'sine', 0.06);
      tone(1320, 0.2, 'sine', 0.04, 0.08);
      break;
    case 'tap':
      tone(440, 0.05, 'square', 0.04);
      break;
    case 'glitch':
      noise(0.35, 0.12);
      tone(90, 0.3, 'sawtooth', 0.05, 0, 40);
      break;
    case 'thud':
      tone(80, 0.5, 'sine', 0.2, 0, 30);
      noise(0.2, 0.08);
      break;
    case 'alarm':
      for (let i = 0; i < 6; i++) {
        tone(660, 0.3, 'sawtooth', 0.04, i * 0.6, 880);
        tone(880, 0.3, 'sawtooth', 0.04, i * 0.6 + 0.3, 660);
      }
      break;
  }
}

export function chord(m: Mood) {
  if (!ctx || muted) return;
  CHORDS[m].forEach((f, i) => tone(f, 2.4, 'triangle', 0.05, i * 0.09));
}
