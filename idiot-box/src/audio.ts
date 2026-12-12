// Small synthesized sound effects (Web Audio). No music loop and no noise-burst clicks.
let AC: AudioContext | null = null;
let master: GainNode;
let muted = false;

export function initAudio() {
  if (AC) { if (AC.state === 'suspended') void AC.resume(); return; }
  try { AC = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { return; }
  master = AC.createGain(); master.gain.value = 0.5; master.connect(AC.destination);
}
export const setMuted = (m: boolean) => { muted = m; if (AC) master.gain.value = m ? 0 : 0.5; };
export const isMuted = () => muted;
export function suspendAudio() { if (AC?.state === 'running') void AC.suspend(); }
export function resumeAudio() { if (AC?.state === 'suspended') void AC.resume(); }

function tone(f: number, at: number, dur: number, type: OscillatorType, v: number, f2?: number) {
  const ac = AC!; const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 2600;
  o.type = type; o.frequency.setValueAtTime(f, at); if (f2) o.frequency.exponentialRampToValueAtTime(f2, at + dur * 0.9);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(v, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(lp); lp.connect(g); g.connect(master); o.start(at); o.stop(at + dur + 0.05);
}

export type Sfx = 'tap' | 'nope' | 'open' | 'win' | 'crack' | 'whoosh' | 'punch' | 'creak' | 'pop' | 'hint' | 'click' | 'tv' | 'thud'
  | 'ding' | 'knock' | 'munch' | 'rub' | 'sneeze' | 'boing' | 'drum' | 'bell' | 'zap' | 'giggle' | 'splash' | 'buzz';
export function sfx(k: Sfx) {
  if (!AC || AC.state !== 'running') return;
  const t = AC.currentTime;
  switch (k) {
    case 'tap': tone(320, t, 0.12, 'triangle', 0.2, 220); break;
    case 'thud': tone(160, t, 0.2, 'sine', 0.35, 80); break;
    case 'nope': tone(220, t, 0.14, 'square', 0.08); tone(180, t + 0.13, 0.2, 'square', 0.08); break;
    case 'open': tone(400, t, 0.35, 'triangle', 0.16, 900); break;
    case 'win': [0, 4, 7, 12].forEach((n, i) => tone(523 * Math.pow(2, n / 12), t + i * 0.09, 0.32, 'triangle', 0.14)); break;
    case 'crack': tone(1400, t, 0.08, 'square', 0.06, 500); tone(900, t + 0.05, 0.1, 'square', 0.05, 300); break;
    case 'whoosh': tone(300, t, 0.3, 'sine', 0.12, 1200); break;
    case 'punch': tone(140, t, 0.25, 'sine', 0.4, 60); tone(500, t, 0.06, 'triangle', 0.12, 200); break;
    case 'creak': tone(140, t, 0.6, 'sawtooth', 0.04, 190); break;
    case 'pop': tone(600, t, 0.12, 'sine', 0.18, 1400); break;
    case 'hint': tone(880, t, 0.2, 'sine', 0.1); tone(1320, t + 0.1, 0.25, 'sine', 0.1); break;
    case 'click': tone(1200, t, 0.05, 'square', 0.05); break;
    case 'tv': tone(60, t, 0.5, 'sine', 0.2, 50); tone(2000, t, 0.4, 'sine', 0.04, 4000); break;
    case 'ding': tone(1568, t, 0.6, 'sine', 0.14); tone(2093, t + 0.05, 0.5, 'sine', 0.06); break;
    case 'knock': tone(180, t, 0.1, 'triangle', 0.35, 110); break;
    case 'munch': tone(240, t, 0.08, 'square', 0.06, 160); tone(220, t + 0.12, 0.08, 'square', 0.06, 140); break;
    case 'rub': tone(500 + Math.random() * 200, t, 0.06, 'triangle', 0.05); break;
    case 'sneeze': tone(900, t, 0.15, 'sawtooth', 0.04, 1400); tone(500, t + 0.18, 0.4, 'sawtooth', 0.07, 150); break;
    case 'boing': tone(200, t, 0.4, 'sine', 0.2, 600); break;
    case 'drum': tone(120, t, 0.18, 'sine', 0.35, 70); break;
    case 'bell': tone(1318, t, 0.8, 'sine', 0.12); tone(1976, t, 0.6, 'sine', 0.05); break;
    case 'zap': tone(1800, t, 0.12, 'sawtooth', 0.05, 300); break;
    case 'giggle': [0, 0.09, 0.18, 0.27].forEach((d, i) => tone(700 + i * 90, t + d, 0.08, 'sine', 0.1)); break;
    case 'splash': tone(900, t, 0.25, 'triangle', 0.08, 200); break;
    case 'buzz': tone(220, t, 0.3, 'sawtooth', 0.04, 240); break;
  }
}

/** One note of a rising music-box tune (Jack-in-the-Box crank). */
export function note(i: number) {
  if (!AC || AC.state !== 'running') return;
  const scale = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19];
  tone(659 * Math.pow(2, scale[i % scale.length] / 12), AC.currentTime, 0.35, 'sine', 0.16);
}
