// THE WAIT for the pickup, at the end of the escape (both of them: ridden and on foot). The owner, 27 Dec 2026: "when you call
// for the pickup the leviathans should just circle the spot you call from but not attack you. And the helicopter comes after 10
// seconds." From the call until you are off the ground:
//   - every leviathan breaks off whatever it is doing and comes in to a ring round the spot, evenly spaced, all going the same
//     way, the ring drawing in as the seconds go; the giant, as one great swelling, goes the other way further out;
//   - nothing they do can touch you: no charge, no grab, no throw, no strike (monsters/leviathan.js and monsters/giant.js ask
//     `waiting()` before anything else). Noise, a noisemaker, riding through them: none of it matters;
//   - they slide aside from you, and never pass under you, wherever you go; the ring stays round the spot;
//   - they go on circling as the helicopter lifts.
// Why is never said. (They are not after you: they are waiting round Ansel. Story plan, CLAUDE.md.) One line, and no more.
import { G } from '../core/state.js';
import { crack, puff } from '../core/fx.js';
import { angDiff, clamp, dist } from '../core/util.js';
import { sfx } from '../core/audio.js';
import { spawnMonster } from '../monsters/index.js';
import { MAP_H, MAP_W } from '../world/map.js';

export const WAIT = {
  time: 10,          // seconds from the call to the helicopter being over you
  come: 3.4,         // it is seen and heard coming this long before that
  from: 290, ring: 188,      // the leviathans' ring as they join it, and as the helicopter comes
  turn: 0.62,        // how fast the ring goes round, radians a second
  giant: 385, giantTurn: -0.3,
  clear: 78,         // they keep this far from you
  many: 6,           // leviathans in the ring: more come if there are fewer
  far: 620,          // one further off than this when you call comes up this far out
  cold: 12           // you cannot freeze in these ten seconds
};
export const waiting = () => !!(G.raid && !G.raid.cine && G.radio && (G.mode === 'play' || G.mode === 'ending'));

// the call has been made (or a mission saved half way through the wait, by this build or an older one, is picked up again)
export function vigilStart() {
  const R = G.raid, r = G.radio;
  R.vigil = { t: 0, a0: Math.random() * 6.283 };
  while (G.beasts.filter(b => b.type === 'leviathan').length < WAIT.many) spawnMonster('leviathan', 900);
  sfx.wake(); G.seize = null;
  // the giant half way through coming for you: still under the snow, it turns aside; already in the air, it comes down clear of you (raid/sleds.js strikeStep)
  if (R.strike) { const m = G.beasts.find(b => b.type === 'giant'); if (R.strike.t < R.strike.build) { if (m) { m.x = R.strike.wx; m.y = R.strike.wy; m.under = 1; } R.strike = null; } else R.strike.spare = true; }
  const list = G.beasts.filter(b => b.type === 'leviathan').sort((a, b) => Math.atan2(a.y - r.y, a.x - r.x) - Math.atan2(b.y - r.y, b.x - r.x));
  if (list.length) R.vigil.a0 = Math.atan2(list[0].y - r.y, list[0].x - r.x) + 0.5;
  list.forEach((b, i) => {
    b.slot = i / list.length; b.prey = null; b.preyBy = null; b.preyEdge = b.preyTurn = 1; b.hunting = false; b.camp = false; b.fed = false; b.daze = 0; b.close = false;
    const d = dist(b, r); if (d > WAIT.far) { const a = R.vigil.a0 + b.slot * 6.283; b.x = clamp(r.x + Math.cos(a) * WAIT.far, 60, MAP_W - 60); b.y = clamp(r.y + Math.sin(a) * WAIT.far, 60, MAP_H - 60); b.a = a + Math.PI; b.hist = []; b.trail = []; }
  });
  G.lure = null;
}
export function vigilStep(dt) {
  const R = G.raid; if (!R.vigil) vigilStart();
  R.vigil.t += dt; G.warm = Math.max(G.warm, WAIT.cold);
}
// where something in the ring should be heading: its own place in it, a little ahead, moved aside if you are near it
function place(b, a, ring, clear) {
  const r = G.radio, p = G.player; let x = r.x + Math.cos(a) * ring, y = r.y + Math.sin(a) * ring;
  const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1; if (d < clear * 1.5) { x = p.x + dx / d * clear * 1.5; y = p.y + dy / d * clear * 1.5; }
  // (you are between it and there: round you, on the side it is already on)
  const vx = x - b.x, vy = y - b.y, l = Math.hypot(vx, vy) || 1, u = ((p.x - b.x) * vx + (p.y - b.y) * vy) / l, off = ((p.x - b.x) * vy - (p.y - b.y) * vx) / l;
  if (u > 0 && u < l && Math.abs(off) < clear * 1.2) { const s = off >= 0 ? 1 : -1; x = p.x - vy / l * s * clear * 1.6; y = p.y + vx / l * s * clear * 1.6; }
  return { x, y };
}
// one leviathan, one step: sets its heading and gives back how fast it wants to go
export function vigilSwim(b, dt) {
  const V = G.raid.vigil; if (!V) return 60;
  if (b.slot == null) b.slot = Math.random();
  const ring = WAIT.ring + (WAIT.from - WAIT.ring) * clamp(1 - V.t / 7, 0, 1), a = V.a0 + b.slot * 6.283 + V.t * WAIT.turn + 0.3, q = place(b, a, ring, WAIT.clear), d = dist(q, b);
  b.a += clamp(angDiff(b.a, Math.atan2(q.y - b.y, q.x - b.x)), -3.4 * dt, 3.4 * dt);
  b.state = 'pad'; b.st = 0; b.wp = null; b.rest = 9;          // (up near the surface, its back showing, and not after anything)
  return clamp(d * 2.4, 60, 330);
}
// kept off you, whatever happened (you ride straight at one)
export function keepOff(b, clear) { const p = G.player, d = dist(b, p) || 1; if (d < clear) { b.x = p.x + (b.x - p.x) / d * clear; b.y = p.y + (b.y - p.y) / d * clear; } }
// the giant: under, and up again as one great swelling, the other way round
export function vigilGiant(m, dt) {
  const V = G.raid.vigil, r = G.radio; if (!V) return; if (G.raid.strike) { m.under = 1; return; }
  if (m.va == null) { m.va = Math.PI / 2 + 0.5; m.vk = 0; m.under = Math.max(m.under || 0, 0.01); m.trail = []; }
  if (m.under < 1) { m.under = Math.min(1, m.under + dt * 1.6); return; }
  if (!m.vig) { m.vig = true; m.x = r.x + Math.cos(m.va) * WAIT.giant * 1.35; m.y = r.y + Math.sin(m.va) * WAIT.giant * 1.35; m.a = m.va - Math.PI / 2; crack(m.x, m.y, 14, 180); puff(m.x, m.y, 20, 160, 0.8); }
  m.vk = Math.min(1, m.vk + dt * 0.7); m.va += WAIT.giantTurn * dt;
  const q = place(m, m.va - 0.14, WAIT.giant, 150), d = dist(q, m), v = clamp(d * 1.8, 40, 260);
  m.a += clamp(angDiff(m.a, Math.atan2(q.y - m.y, q.x - m.x)), -2.6 * dt, 2.6 * dt); m.x += Math.cos(m.a) * v * dt; m.y += Math.sin(m.a) * v * dt; keepOff(m, 130);
  const l = m.trail[m.trail.length - 1]; if (!l || Math.hypot(m.x - l.x, m.y - l.y) > 14) m.trail.push({ x: m.x, y: m.y, t: G.t }); while (m.trail.length && G.t - m.trail[0].t > 5) m.trail.shift();
  if (Math.random() < dt * 14) { const x = m.x + (Math.random() - 0.5) * 120; crack(x, m.y, 1, 120); puff(x, m.y - 6, 2, 100, 0.6); }
}
// what can be seen of it in the dark (core/night.js): the flare burns high and lights the snow out past the ring, the helicopter's
// lamp goes round after them as it comes in, and the snow is lifted a little where each of them is. None of them gives any light.
export function vigilLights(pool) {
  const r = G.radio, V = G.raid.vigil, up = V ? clamp(V.t / 0.9, 0, 1) : 1, fl = 0.94 + 0.06 * Math.sin(G.t * 23) * Math.sin(G.t * 9.1);
  pool(r.x, r.y, 400 * (0.5 + 0.5 * up) * fl, 0.74 * up); pool(r.x, r.y, 170, 0.6);
  for (const b of G.beasts) if (b.type === 'giant') { if (b.vig) pool(b.x, b.y - 30, 230, 0.44 * b.vk); } else pool(b.x, b.y, 96, 0.32);
  if (r.heli || G.rend) { const a = G.t * 1.5; pool(r.x + Math.cos(a) * WAIT.ring, r.y + Math.sin(a) * WAIT.ring, 120, 0.62 * (r.heli ? clamp(r.heli.t / 1.5, 0, 1) : 1)); }
}
