// Box-vs-blocks movement shared by the player and the creatures, plus the block-picking ray.

import { B, block, boxesOf, isPortal, isSolid, paneArms } from './blocks';
import { World } from './world/world';
import { railPickBoxes } from './rails';

export interface Body {
  x: number; y: number; z: number; // feet centre
  vx: number; vy: number; vz: number;
  w: number; h: number; // width (x and z) and height
  onGround: boolean;
  hitWall: boolean;
}

function overlaps(world: World, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): boolean {
  for (let y = Math.floor(y0); y <= Math.floor(y1 - 1e-6); y++)
    for (let z = Math.floor(z0); z <= Math.floor(z1 - 1e-6); z++)
      for (let x = Math.floor(x0); x <= Math.floor(x1 - 1e-6); x++) {
        if (!world.isLoaded(x, z)) return true;
        const id = world.get(x, y, z);
        if (!isSolid[id]) continue;
        for (const b of blockBoxes(world, x, y, z, id))
          if (x + b[0] < x1 && x + b[3] > x0 && y + b[1] < y1 && y + b[4] > y0 && z + b[2] < z1 && z + b[5] > z0) return true;
      }
  return false;
}

/** Is the body's box inside something solid right now? */
export function stuck(world: World, b: Body) {
  const r = b.w / 2;
  return overlaps(world, b.x - r, b.y, b.z - r, b.x + r, b.y + b.h, b.z + r);
}

/** Move a body by its velocity, one axis at a time, stopping at blocks. Steps up low ledges (slabs) if `step` > 0. */
export function move(world: World, b: Body, dt: number, step = 0) {
  const r = b.w / 2;
  const tryAxis = (axis: 0 | 1 | 2, d: number): boolean => {
    if (d === 0) return true;
    // move in small pieces so fast falls don't pass through floors
    const n = Math.ceil(Math.abs(d) / 0.45);
    const s = d / n;
    for (let k = 0; k < n; k++) {
      const nx = b.x + (axis === 0 ? s : 0), ny = b.y + (axis === 1 ? s : 0), nz = b.z + (axis === 2 ? s : 0);
      if (overlaps(world, nx - r, ny, nz - r, nx + r, ny + b.h, nz + r)) {
        // slide up to the obstacle precisely
        let lo = 0, hi = 1;
        for (let it = 0; it < 6; it++) {
          const m = (lo + hi) / 2;
          const mx = b.x + (axis === 0 ? s * m : 0), my = b.y + (axis === 1 ? s * m : 0), mz = b.z + (axis === 2 ? s * m : 0);
          if (overlaps(world, mx - r, my, mz - r, mx + r, my + b.h, mz + r)) hi = m; else lo = m;
        }
        if (axis === 0) b.x += s * lo; else if (axis === 1) b.y += s * lo; else b.z += s * lo;
        return false;
      }
      b.x = nx; b.y = ny; b.z = nz;
    }
    return true;
  };
  b.hitWall = false;
  const wasGround = b.onGround;
  b.onGround = false;
  if (!tryAxis(1, b.vy * dt)) { if (b.vy < 0) b.onGround = true; b.vy = 0; }
  for (const axis of [0, 2] as const) {
    const d = (axis === 0 ? b.vx : b.vz) * dt;
    const ox = b.x, oy = b.y, oz = b.z;
    if (!tryAxis(axis, d)) {
      // step up onto a slab-height ledge
      if (step > 0 && (wasGround || b.onGround) && !overlaps(world, b.x - r, b.y + step, b.z - r, b.x + r, b.y + step + b.h, b.z + r)) {
        b.x = ox; b.y = oy; b.z = oz;
        b.y += step;
        if (tryAxis(axis, d)) {
          // settle back down onto the ledge
          const save = b.vy; b.vy = -step / dt; tryAxis(1, -step); b.vy = save;
          continue;
        }
        b.y -= step;
      }
      b.hitWall = true;
      if (axis === 0) b.vx = 0; else b.vz = 0;
    }
  }
  if (!b.onGround && b.vy <= 0 && overlaps(world, b.x - r, b.y - 0.02, b.z - r, b.x + r, b.y, b.z + r)) b.onGround = true;
}

export interface Hit { x: number; y: number; z: number; id: number; /** the empty cell in front of the face that was hit */ px: number; py: number; pz: number; face: number; dist: number; /** how far along the ray it hit the block's real shape (dist is where the ray entered its cell) */ bd?: number; /** how high up the block the ray hit it (0..1) */ hy?: number }

/** A block's boxes; window panes also reach out to what they join. */
function blockBoxes(world: World, x: number, y: number, z: number, id: number): number[][] {
  if (id === B.fence) {
    // a fence joins the fences and walls beside it (as drawn), so a rail of them can't be slipped through
    const out = [[0.375, 0, 0.375, 0.625, 1.5, 0.625]];
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = world.get(x + dx, y, z + dz);
      if (n !== B.fence && !(isSolid[n] && block(n).shape === 'cube')) continue;
      out.push([dx > 0 ? 0.625 : dx < 0 ? 0 : 0.4375, 0, dz > 0 ? 0.625 : dz < 0 ? 0 : 0.4375, dx > 0 ? 1 : dx < 0 ? 0.375 : 0.5625, 1.5, dz > 0 ? 1 : dz < 0 ? 0.375 : 0.5625]);
    }
    return out;
  }
  // rails: thin plates on the faces they're fixed to (only picking asks: rails aren't solid)
  if (block(id).shape === 'rail') return railPickBoxes(world.getMeta(x, y, z));
  if (id !== B.window_pane) return boxesOf(id, world.getMeta(x, y, z));
  const m = paneArms((a, b, c) => world.get(a, b, c), x, y, z), lo = 7 / 16, hi = 9 / 16, out: number[][] = [];
  if (m & 3) out.push([m & 2 ? 0 : lo, 0, lo, m & 1 ? 1 : hi, 1, hi]);
  if (m & 12) out.push([lo, 0, m & 8 ? 0 : lo, hi, 1, m & 4 ? 1 : hi]);
  return out;
}

/** Walk a ray through the grid (DDA) and return the first block it touches. */
export function raycast(world: World, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, hitWater = false): Hit | null {
  let x = Math.floor(ox), y = Math.floor(oy), z = Math.floor(oz);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
  const tdx = Math.abs(1 / dx), tdy = Math.abs(1 / dy), tdz = Math.abs(1 / dz);
  let tx = (dx > 0 ? x + 1 - ox : ox - x) * tdx, ty = (dy > 0 ? y + 1 - oy : oy - y) * tdy, tz = (dz > 0 ? z + 1 - oz : oz - z) * tdz;
  let face = -1, px = x, py = y, pz = z, t = 0;
  for (let i = 0; i < 64 && t <= max; i++) {
    const id = world.get(x, y, z);
    if (id && (id !== 10 || hitWater) && !isPortal[id]) {
      // small shapes: test the real boxes so you can't click "air" around a torch
      const boxes = blockBoxes(world, x, y, z, id);
      const sel = boxes.length ? boxes : [[0, 0, 0, 1, 1, 1]];
      for (const b of sel) {
        const tb = rayBox(ox, oy, oz, dx, dy, dz, x + b[0], y + b[1], z + b[2], x + b[3], y + b[4], z + b[5]);
        if (tb !== null) return { x, y, z, id, px, py, pz, face, dist: t, bd: tb, hy: oy + dy * tb - y };
      }
    }
    px = x; py = y; pz = z;
    if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; face = sx > 0 ? 1 : 0; }
    else if (ty < tz) { y += sy; t = ty; ty += tdy; face = sy > 0 ? 3 : 2; }
    else { z += sz; t = tz; tz += tdz; face = sz > 0 ? 5 : 4; }
  }
  return null;
}

/** Distance along a ray to a box, or null if it misses. */
export function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): number | null {
  let tmin = -Infinity, tmax = Infinity;
  const ax = [[ox, dx, x0, x1], [oy, dy, y0, y1], [oz, dz, z0, z1]];
  for (const [o, d, a, b] of ax) {
    if (Math.abs(d) < 1e-9) { if (o < a || o > b) return null; continue; }
    let t1 = (a - o) / d, t2 = (b - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmax < 0 ? null : Math.max(0, tmin);
}

export { isSolid };

/** Is there something to stand on under the body if it moved to (nx, nz)? (Sneaking stops at edges.) */
export function hasFloor(world: World, b: Body, nx: number, nz: number) {
  const r = b.w / 2 - 0.05;
  return overlaps(world, nx - r, b.y - 0.6, nz - r, nx + r, b.y - 0.01, nz + r);
}
