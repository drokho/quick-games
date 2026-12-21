// Laying out a mission's map: where you start, the way out, the buildings, the bumps, the trees.
import { G } from '../core/state.js';
import { clamp, rand } from '../core/util.js';
import { PAD_GUARD, PAD_R } from '../escapes/helicopter.js';
import { placeCocoons } from './cocoons.js';
import { terrainLayout } from './terrain/index.js';

export let MAP_W = 4400, MAP_H = 5800;   // the snowfield, in world units (a phone screen shows about 470 x 1500 of it)
export function setMapSize(w, h) { MAP_W = w; MAP_H = h; }

export function makeMap() {
  const sx = Math.max(0, Math.min(800, MAP_W / 2 - 300));       // (a narrow map keeps you off its edges)
  const start = { x: MAP_W / 2 + rand(-sx, sx), y: MAP_H - 760 };   // far enough up that the camera can centre on you
  G.pad = G.escape.place(start);
  G.huts = [];
  const far = (x, y, d) => G.huts.every(h => Math.hypot(h.x - x, h.y - y) >= d);
  const place = (ok) => {
    for (let i = 0; i < 400; i++) {
      const x = rand(160, MAP_W - 160), y = rand(420, MAP_H - 260);
      if (ok(x, y, i)) return { x, y };
    }
    return { x: rand(160, MAP_W - 160), y: rand(520, MAP_H - 200) };
  };
  // the four the team is in: far from the start, the pad and each other (the limits ease off if it can't fit)
  for (const role of [...G.roles].sort(() => Math.random() - 0.5)) {
    if (((G.attempt && G.attempt.cocoons) || []).includes(role.id)) continue;   // taken on an earlier attempt: in a cocoon, not a hut (cocoons.js)
    const s = place((x, y, i) => {
      const e = i > 200 ? 0.6 : 1;
      return Math.hypot(x - start.x, y - start.y) > 1300 * e && Math.hypot(x - G.pad.x, y - G.pad.y) > 900 * e && far(x, y, 1250 * e);
    });
    G.huts.push({ ...s, kind: 'lab', role, found: false, see: 0 });
  }
  // supply buildings: one close to where you start, so the first thing you learn is that buildings are safe
  const KINDS = ['cabin', 'shed', 'radio', 'cabin', 'shed', 'radio'];
  const first = { x: clamp(start.x + (Math.random() < 0.5 ? -1 : 1) * rand(110, 170), 160, MAP_W - 160), y: start.y - rand(240, 300) };
  G.huts.push({ ...first, kind: 'cabin', chest: true, open: false, see: 0 });
  for (let i = 1; i < G.level.loot.supplyHuts; i++) {
    const s = place((x, y) => far(x, y, 420) && Math.hypot(x - start.x, y - start.y) > 320 && Math.hypot(x - G.pad.x, y - G.pad.y) > 260);
    G.huts.push({ ...s, kind: KINDS[i % KINDS.length], chest: true, open: false, see: 0 });
  }
  // bumps to dig up: one right by where you land, the rest spread over the map, clear of the
  // buildings and the helipad and of each other
  G.bumps = [{ x: clamp(start.x + (first.x > start.x ? -1 : 1) * rand(50, 80), 60, MAP_W - 60), y: start.y - rand(95, 125), v: Math.random() }];
  const clearOf = (x, y, d) => G.bumps.every(b => Math.hypot(b.x - x, b.y - y) >= d);
  for (let i = 0; i < 4000 && G.bumps.length < G.level.loot.bumps; i++) {
    const x = rand(90, MAP_W - 90), y = rand(360, MAP_H - 200);
    if (far(x, y, 125) && clearOf(x, y, i < 2500 ? 380 : 200) && Math.hypot(x - G.pad.x, y - G.pad.y) > PAD_GUARD + 60 && Math.hypot(x - start.x, y - start.y) > 150) G.bumps.push({ x, y, v: Math.random() });
  }
  // trees and rocks: landmarks, nothing more (you walk straight through them)
  G.scenery = [];
  for (let i = 0; i < 1150; i++) {
    const x = rand(20, MAP_W - 20), y = rand(40, MAP_H - 20);
    if (!far(x, y, 95) || Math.hypot(x - G.pad.x, y - G.pad.y) < PAD_R + 50 || Math.hypot(x - start.x, y - start.y) < 70 || !clearOf(x, y, 30)) continue;
    G.scenery.push(i % 5 === 0 ? { x, y, rock: true, s: rand(0.7, 1.5), v: Math.random() } : { x, y, s: rand(0.8, 1.35), v: Math.random() });
  }
  terrainLayout(start);   // the level's ground, if it's more than plain snow (a frozen lake...)
  placeCocoons(start);    // people taken on an earlier attempt (after the ground: never on bare or thin ice)
  return start;
}
