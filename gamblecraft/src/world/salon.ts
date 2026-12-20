// The hairdresser (wardrobe.ts openSalon does the haircuts): every village and every city gets one. In a
// village they live in a cottage made into a little salon (a chair facing a mirror); in a city they run
// a shop whose ground floor is a salon with two chairs and two mirrors. Hooks: villages.ts / city.ts call
// addHairdresser when planning, vbuild.ts calls furnishSalon / furnishCitySalon when building.

import { B, DIR4 } from '../blocks';
import { LOOT, chestMeta } from './structures';
import { folkFor } from './villages';
import type { House, Village, XZ } from './villages';

/** Planning: one hairdresser per settlement. A village's lives in a cottage if there is one (that cottage
 *  becomes the salon); a city's in a shop (its ground floor becomes the salon). */
export function addHairdresser(v: Village) {
  if (v.folk.some(f => f.job === 'hairdresser')) return;
  const by = (ok: (h: House) => boolean) => v.houses.findIndex(ok);
  let k = v.city ? by(h => h.kind === 'shop') : by(h => h.kind === 'cottage' && h.jobs.length < 2);
  if (k < 0 && !v.city) k = by(h => h.kind === 'cottage');
  if (k < 0) k = by(h => h.jobs.length < Math.max(2, h.rests.length));
  if (k < 0) k = 0;
  const h = v.houses[k];
  h.jobs.push('hairdresser');
  v.folk.push(folkFor(v, 'hairdresser', k, h.jobs.length - 1));
  if (h.kind === 'cottage' || h.kind === 'shop') {
    h.salon = true;
    // where the hairdresser works: behind the (first) chair, facing it
    const at = frameOf(h);
    h.work = at(h.w - 3, 2); h.face = at(h.w - 2, 2);
  }
}

/** The house's local (u, v) to world (the same as vcommon.ts houseFrame; kept here so salon.ts stays small). */
function frameOf(h: { dir: number; w: number; door: XZ }) {
  const [nx, nz] = DIR4[h.dir];
  const ix = -nx, iz = -nz, tx = nz !== 0 ? 1 : 0, tz = nx !== 0 ? 1 : 0;
  const mid = Math.floor(h.w / 2), ox = h.door[0] - tx * mid, oz = h.door[1] - tz * mid;
  return (u: number, v: number): XZ => [ox + tx * u + ix * v, oz + tz * u + iz * v];
}
/** The DIR4 index of local +u (dir = 1) or -u (dir = -1). */
function sideDir(at: (u: number, v: number) => XZ, dir: 1 | -1) {
  const [ax, az] = at(0, 0), [bx, bz] = at(dir, 0);
  return Math.max(0, DIR4.findIndex(([dx, dz]) => dx === bx - ax && dz === bz - az));
}

type Set = (x: number, y: number, z: number, id: number, meta?: number) => void;

/** Building a village salon (the bed is already in): a chair facing a mirror on the side wall,
 *  a chest (village clothes and odds and ends) and flowers. */
export function furnishSalon(h: House, at: (u: number, v: number) => XZ, set: Set) {
  const y = h.y + 1, w = h.w;
  // the mirror: two panes of pale glass in the wall
  const [mx, mz] = at(w - 1, 2);
  set(mx, y, mz, B.tinted_glass_cyan); set(mx, y + 1, mz, B.tinted_glass_white);
  // the chair, its low seat toward the mirror
  const [cx, cz] = at(w - 2, 2);
  set(cx, y, cz, B.oak_steps, sideDir(at, 1));
  // a chest and a planter
  const [kx, kz] = at(1, 1);
  set(kx, y, kz, B.chest, chestMeta(h.dir, LOOT.v_cottage));
  const [px, pz] = at(w - 2, 1);
  set(px, y, pz, B.planter, 4);
}

/** Building a city salon: the ground floor of a shop (y = its first floor's block above the floor).
 *  Two chairs facing mirrors on the side walls, a chest of clothes and flowers by the door. */
export function furnishCitySalon(h: House, at: (u: number, v: number) => XZ, set: Set, y: number) {
  const w = h.w;
  for (const [mu, cu, s] of [[w - 1, w - 2, 1], [0, 1, -1]] as [number, number, 1 | -1][]) {
    for (const vv of [2, 3]) {
      const [mx, mz] = at(mu, vv);
      set(mx, y, mz, B.tinted_glass_cyan); set(mx, y + 1, mz, B.tinted_glass_white);
    }
    const [cx, cz] = at(cu, 2);
    set(cx, y, cz, B.oak_steps, sideDir(at, s));
  }
  const [kx, kz] = at(1, 4);
  set(kx, y, kz, B.chest, chestMeta(sideDir(at, 1), LOOT.v_cottage));
  const [bx, bz] = at(w - 2, 4);
  set(bx, y, bz, B.bookshelf);
  for (const u of [1, w - 2]) { const [px, pz] = at(u, 1); set(px, y, pz, B.planter, 4); }
}
