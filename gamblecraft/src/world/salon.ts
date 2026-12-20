// The village hairdresser (wardrobe.ts openSalon does the haircuts): every village gets one, living in a
// cottage made into a little salon with a chair facing a mirror. Two small hooks in villages.ts call these.

import { B, DIR4 } from '../blocks';
import { LOOT, chestMeta } from './structures';
import type { House, Village, XZ } from './villages';

/** Planning: one hairdresser per village, in a cottage if there is one (that cottage becomes the salon). */
export function addHairdresser(v: Village) {
  if (v.folk.some(f => f.job === 'hairdresser')) return;
  const by = (ok: (h: House) => boolean) => v.houses.findIndex(ok);
  let k = by(h => h.kind === 'cottage' && h.jobs.length < 2);
  if (k < 0) k = by(h => h.kind === 'cottage');
  if (k < 0) k = by(h => h.jobs.length < 2);
  if (k < 0) k = 0;
  const h = v.houses[k];
  h.jobs.push('hairdresser');
  v.folk.push({ job: 'hairdresser', house: k });
  if (h.kind === 'cottage') h.salon = true;
}

/** Building: the salon's inside (the bed is already in). A chair facing a mirror on the side wall,
 *  a chest (village clothes and odds and ends) and flowers. */
export function furnishSalon(h: House, at: (u: number, v: number) => XZ, set: (x: number, y: number, z: number, id: number, meta?: number) => void) {
  const y = h.y + 1, w = h.w;
  const [ax, az] = at(0, 0), [bx, bz] = at(1, 0);
  const side = DIR4.findIndex(([dx, dz]) => dx === bx - ax && dz === bz - az); // the +u direction
  // the mirror: two panes of pale glass in the wall, with an iron frame above
  const [mx, mz] = at(w - 1, 2);
  set(mx, y, mz, B.tinted_glass_cyan); set(mx, y + 1, mz, B.tinted_glass_white);
  // the chair, its low seat toward the mirror
  const [cx, cz] = at(w - 2, 2);
  set(cx, y, cz, B.oak_steps, Math.max(0, side));
  // a chest and a planter
  const [kx, kz] = at(1, 1);
  set(kx, y, kz, B.chest, chestMeta(h.dir, LOOT.v_cottage));
  const [px, pz] = at(w - 2, 1);
  set(px, y, pz, B.planter, 4);
}
