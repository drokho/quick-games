// The tracker's look: a slim rust-coloured animal with a long thin snout it keeps out of the snow
// to sniff along your footprints, feelers sweeping at its tip, and two rows of low fins.
import { G } from '../../core/state.js';
import { K, Y, ctx } from '../../core/view.js';
import { TR } from '../tracker.js';
import { TRACKER } from './species.js';

export function trackerCfg() {
  const seized = m => G.seize && G.seize.b === m ? G.seize : null;
  return {
    spec: TRACKER, seed: 4,
    sink: 13, headFwd: 9, holeR: 11, seg0: 8, bodyK: 1.05, wave: 2.2, airLift: 4, bowK: 0.6, catchK: 1.7, mouthX: 19,
    dragging: seized,
    leap(m, sh) {
      if (m.state !== 'burst') return null;
      const u = (m.st - TR.wind) / TR.dash;
      return { u, k: sh.out ? Math.min(1, u * 1.7) : 0, rearing: sh.rearing };
    },
    pose(m, sh) {
      if (m.bonkT > 0) return { e: 0.6, pitch: 0.1 + Math.sin(G.t * 7) * 0.08, jaw: 0.35 };
      if (m.fed) return { e: 0, pitch: 0.3, jaw: 0.1 };
      if (m.state === 'burst') return sh.rearing ? { e: 0.95, pitch: 0.6, jaw: 0.2 + 0.8 * m.st / TR.wind } : { e: 0.95, pitch: 0.6, jaw: 1 };
      if (m.state === 'dazed') return { e: 0.6, pitch: 0.12 + Math.sin(G.t * 6) * 0.1, jaw: 0.3 };
      if (m.state === 'trail') return { e: 0.72, pitch: 0.3 + Math.sin(m.wob * 0.8) * 0.06, jaw: 0.12 };      // nose down along your prints
      if (m.state === 'circle') return { e: 0.72, pitch: 0.42, jaw: 0 };                                       // lost it: nose up, casting about
      return { e: 0.55, pitch: 0.34, jaw: 0 };                                                                 // prowling: its snout is always out
    },
    finUp: m => m.state === 'trail' || m.state === 'burst' ? 1 : m.state === 'circle' ? 0.6 : 0.3,
    fins(s) { return s.i >= 1 && s.i <= 6 && s.i === Math.round(s.i) ? [{ k: 1 - s.i * 0.07, side: -1 }, { k: 1 - s.i * 0.07, side: 1 }] : null; },
    // its feelers, sweeping over the snow at the end of its snout
    extras(m, sh, A, yaw, at, headPoint) {
      const sweep = Math.sin(m.wob) * (m.state === 'trail' || m.state === 'circle' ? 0.6 : 0.25);
      ctx.strokeStyle = '#4a2413'; ctx.lineWidth = 0.9; ctx.lineCap = 'round';
      ctx.beginPath();
      for (const sd of [-1, 1]) for (const [len, out] of [[11, 0.9], [8, 0.45]]) {
        const [bx, by] = headPoint([29, sd * 1.6, 0.5], yaw, A.pitch, at.ox, at.oy);
        const a = yaw + sd * out + sweep, ex = bx + Math.cos(a) * len, ey = by + Math.sin(a) * len * K + 3;
        ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx + Math.cos(a) * len * 0.5, by + Math.sin(a) * len * 0.5 * K - 3, ex, ey);
      }
      ctx.stroke();
    },
    over(m, sh, s, top) {
      if (m.state !== 'dazed') return;
      // seeing stars
      ctx.fillStyle = '#f2c230';
      for (let i = 0; i < 3; i++) { const a = G.t * 4 + i * 2.1; ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * 13, top - 14 + Math.sin(a) * 4, 1.9, 0, 7); ctx.fill(); }
    }
  };
}
