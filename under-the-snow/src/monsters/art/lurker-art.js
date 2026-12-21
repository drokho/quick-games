// The lurker's look: a short, broad, flat animal, ash-pale with a charcoal back, nearly all
// mouth. Lying in wait it is drawn as a bump (monsters/lurker.js: the same picture a real bump
// uses, breathing); this is what shows once it moves: the snow splitting over a gaping mouth
// that opens straight upward, rows of short thorns down its back, the strike, and the low wide
// mound it makes tunnelling off to lie down somewhere else.
import { G } from '../../core/state.js';
import { Y, ctx } from '../../core/view.js';
import { LK, windOf, drawHiddenFlat, drawHiddenUp, drawSeenFlat, drawSeenUp, hiddenK } from '../lurker.js';
import { LURKER } from './species.js';

export function lurkerCfg() {
  return {
    spec: LURKER, seed: 7,
    sink: 15, headFwd: 4, holeR: 17, seg0: 11, bodyK: 1.1, wave: 1.5, airLift: 4, bowK: 0.85, catchK: 1.5, mouthX: 13,
    leap(m, sh) {
      if (m.state !== 'strike') return null;
      const u = (m.st - windOf(m)) / LK.dash;
      return { u, k: sh.out ? Math.min(1, u * 1.7) : 0, rearing: sh.rearing };
    },
    pose(m, sh) {
      if (m.bonkT > 0) return { e: 0.6, pitch: 0.2 + Math.sin(G.t * 7) * 0.08, jaw: 0.5 };
      if (m.fed) return { e: 0, pitch: 0.3, jaw: 0.1 };
      // the trap opening: its mouth comes up through the bump, pointing at the sky, gaping wider and wider
      if (m.state === 'strike') return sh.rearing ? { e: 0.5 + 0.5 * Math.min(1, m.st / (windOf(m) * 0.6)), pitch: 1.05 - 0.45 * m.st / windOf(m), jaw: 0.3 + 0.7 * m.st / windOf(m) } : { e: 0.95, pitch: 0.6, jaw: 1 };
      if (m.state === 'dazed') return { e: 0.62, pitch: 0.16 + Math.sin(G.t * 6) * 0.1, jaw: 0.45 };          // lying with its mouth hanging open
      return { e: 0, pitch: 0.4, jaw: 0 };                                                                     // tunnelling, settling: nothing shows but the mound
    },
    finUp: m => m.state === 'strike' ? 1 : m.state === 'dazed' ? 0.7 : m.state === 'move' ? 0.45 : Math.max(0, 0.4 * (1 - hiddenK(m) * 1.6)),
    fins(s) { return s.i >= 1 && s.i <= 4 && s.i === Math.round(s.i) ? [{ k: 1 - s.i * 0.1, side: -1 }, { k: 1 - s.i * 0.1, side: 1 }, { k: 0.8 - s.i * 0.1, side: 0 }] : null; },
    over(m, sh, s, top) {
      if (m.state !== 'dazed') return;
      ctx.fillStyle = '#f2c230';
      for (let i = 0; i < 3; i++) { const a = G.t * 4 + i * 2.1; ctx.beginPath(); ctx.arc(s.x + Math.cos(a) * 14, top - 14 + Math.sin(a) * 4, 1.9, 0, 7); ctx.fill(); }
    }
  };
}
// Lying in wait it is a bump, not an animal: swap the art's drawing for the bump while it is
// hidden, and blend from one to the other as it settles. (Called once, after makeArt.)
export function lurkerHide(kind) {
  const flat = kind.drawFlat, up = kind.drawUpright;
  kind.drawFlat = (m, sh) => {
    const k = hiddenK(m);
    if (k >= 1) { drawHiddenFlat(m, 1); return; }
    flat(m, sh);
    if (k > 0) drawHiddenFlat(m, k); else drawSeenFlat(m);
  };
  kind.drawUpright = (m, sh, put) => {
    const k = hiddenK(m);
    if (k >= 1) { put(m.y, () => drawHiddenUp(m, 1)); return; }
    up(m, sh, put);
    if (k > 0.35) put(m.y + 0.6, () => drawHiddenUp(m, (k - 0.35) / 0.65));
    else if (m.seen > 0 && G.mode === 'play') put(m.y + 0.7, () => drawSeenUp(m, Y(m.y) - 26));
  };
}
