// The leviathan's look: the animal on the game card. What it shows in each state (nothing here
// decides what it does: that is monsters/leviathan.js).
import { G } from '../../core/state.js';
import { waiting } from '../../raid/vigil.js';
import { K, ctx } from '../../core/view.js';
import { LUNGE_TIME, LUNGE_WIND } from '../leviathan.js';
import { LEVIATHAN } from './species.js';

// how big each back fin is, by place down the body (1 = just behind the head ... 5 = the tail)
export const LEVI_FINS = { 1: 0.95, 2: 0.86, 3: 0.7, 4: 0.52, 5: 0.4 };

export function leviathanCfg() {
  return {
    spec: LEVIATHAN, seed: 1,
    sink: 24,            // how deep its head lies under the snow when none of it shows
    headFwd: 5,          // its head's picture is centred this far ahead of the point it catches with
    holeR: 21,           // the hole it comes up through
    seg0: 13,            // the size its body picture is made at
    bodyK: 1.12,         // its body's radius, as a share of the old cap's
    wave: 2.6,           // how far its body swings from side to side as it swims
    airLift: 7, bowK: 1, catchK: 1.3, mouthX: 17,
    leap(m, sh) {
      if (m.state !== 'lunge') return null;
      const u = (m.st - LUNGE_WIND) / LUNGE_TIME;
      return { u, k: sh.out ? Math.min(1, u * 1.7) : 0, rearing: sh.rearing };
    },
    // how far out its head is (e), its pitch and its jaws, for what it is doing
    pose(m, sh) {
      if (m.bonkT > 0) return { e: 0.55, pitch: 0.1 + Math.sin(G.t * 7) * 0.08, jaw: 0.35 };              // it ran into a building: slack-jawed, lolling
      if (m.fed) return { e: 0, pitch: 0.15, jaw: 0.2 };
      if (waiting()) { const k = Math.max(0, Math.sin(G.t * 0.95 + (m.slot || 0) * 12.566)); return { e: 0.25 + 0.55 * k, pitch: 0.2 + 0.34 * k, jaw: 0.08 + 0.1 * k }; }      // circling you at the pickup: one after another lifts its head to look
      if (m.state === 'lunge') return sh.rearing ? { e: 0.9, pitch: 0.6, jaw: 0.25 + 0.75 * m.st / LUNGE_WIND } : { e: 0.9, pitch: 0.6, jaw: 1 };   // rears up, jaws opening: your cue
      if (m.state === 'charge') return { e: 0.58, pitch: 0.3, jaw: 0.2 };                                  // snout breaking through
      if (m.state === 'listen') return { e: 0.7, pitch: 0.5 + Math.sin(G.t * 1.7) * 0.06, jaw: 0 };       // head raised, still, listening
      return { e: m.state === 'wander' ? 0 : 0.25, pitch: 0.15, jaw: 0.2 };                               // hunting: only its back and fins
    },
    finUp: m => m.spine * (0.4 + 0.6 * m.spine) + (m.spine > 0.05 ? 0.12 : 0),
    fins(s, m) { const k = LEVI_FINS[s.i]; return k && m.spine > 0.05 ? [{ k }] : null; },
    // on top of the raised head: the ear frills it listens with, and its breath
    extras(m, sh, A, yaw, at, headPoint) {
      if (m.ear > 0.05) {
        // a fan of spines with skin between them on each side of its head, opening as it listens and turning as it turns
        const swing = Math.sin(m.st * 3.2) * m.ear, len = 19 * m.ear;
        const [cx] = headPoint([-3, 0, 7], yaw, A.pitch, at.ox, at.oy);
        for (const sd of [-1, 1]) {
          const [bx, by] = headPoint([-3, sd * 12, 8], yaw, A.pitch, at.ox, at.oy);
          const out = Math.abs(bx - cx) > 2 ? Math.sign(bx - cx) : sd;            // which side of its head, as you see it
          const tips = [0.15, 0.45, 0.8, 1.15].map((th, n) => { const t = th + swing * 0.2 * out, l = len * (n === 1 || n === 2 ? 1 : 0.75); return [bx + Math.sin(t) * out * l, by - Math.cos(t) * l]; });
          ctx.fillStyle = 'rgba(112,150,192,.92)';
          ctx.beginPath(); ctx.moveTo(bx, by); for (const [tx, ty] of tips) ctx.lineTo(tx, ty); ctx.fill();
          ctx.strokeStyle = '#18233a'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
          ctx.beginPath(); for (const [tx, ty] of tips) { ctx.moveTo(bx, by); ctx.lineTo(tx, ty); } ctx.stroke();
          ctx.strokeStyle = 'rgba(206,226,244,.9)'; ctx.lineWidth = 0.9;
          ctx.beginPath(); tips.forEach(([tx, ty], n) => n ? ctx.lineTo(tx, ty) : ctx.moveTo(tx, ty)); ctx.stroke();
        }
      }
      // breath: steam from its nose while it holds still
      if (m.state === 'listen' && A.e > 0.55) {
        A.breath -= A.dt;
        if (A.breath <= 0) { A.breath = 1.15; const [nx, ny] = headPoint([25, 0, 6], yaw, A.pitch, at.ox, at.oy); A.steam.push({ x: nx, y: ny, t: G.t, dx: Math.cos(yaw) * 9 }); }
      }
      for (const q of A.steam) {
        const k = (G.t - q.t) / 0.9;
        if (k >= 1) continue;
        ctx.fillStyle = `rgba(214,228,242,${0.55 * (1 - k)})`;
        ctx.beginPath(); ctx.arc(q.x + q.dx * k, q.y - 9 * k, 2 + 5 * k, 0, 7); ctx.arc(q.x + q.dx * k * 0.6 + 3, q.y - 5 * k, 1.5 + 3.5 * k, 0, 7); ctx.fill();
      }
      if (A.steam.length && G.t - A.steam[0].t > 1) A.steam.shift();
    }
  };
}
