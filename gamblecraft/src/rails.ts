// Rail Track: GambleCraft's own rails, which can run along floors, up walls and across ceilings, so you can
// build vertical loops and corkscrews like a roller coaster. Carts ride them (carts.ts).
//
// A rail block's meta is `mount | shape << 3`:
//  - mount (0-5, the mesher's face order +x -x +y -y +z -z) is the direction from the rail to the block it's fixed to:
//    3 (-y) a floor rail, 2 (+y) a ceiling rail, 0/1/4/5 a wall rail.
//  - shape (0-21) says which two of the cell's sides the track joins, measured round the mount (PERP[mount] lists the
//    four directions across the mount face, each a quarter turn from the last):
//      0-1   straight (PERP 0-2 or 1-3)
//      2-5   a flat curve (PERP k and k+1)
//      6-9   a slope going up one block toward PERP k (floor rails only, like ramps)
//      10-13 an inner corner: from PERP k round onto the next face (the wall or ceiling at -PERP k), the piece that
//            turns a floor into a wall going up, a wall into a ceiling, and so on: the corners of a loop
//      14-21 a twist: straight along PERP k, rolling a quarter turn onto the face at PERP k+1 or k+3 (a barrel roll)
// Each end of a piece has a "port": a point on the cell's side (R in from the face it rides on) plus the way the
// track faces there. Two pieces join where their ports meet, so a floor rail runs into an inner corner that runs up
// a wall rail, and so on round a loop. Ports also join across the edge of a block (a track running off a ledge
// and down the wall below), a sharp bend the cart takes at once.

import { B, BLOCKS, block, isSolid } from './blocks';
import type { World } from './world/world';

/** Unit vectors of the six directions (mesher face order). */
export const DV: [number, number, number][] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** The four directions across each mount face, each a quarter turn from the one before. */
export const PERP: number[][] = [[2, 4, 3, 5], [2, 4, 3, 5], [0, 4, 1, 5], [0, 4, 1, 5], [0, 2, 1, 3], [0, 2, 1, 3]];
export const FLOOR = 3, CEILING = 2;
export const SHAPES = 22;
/** How high the rail top (where a cart's wheels run) sits above the face it's fixed to. */
export const RAIL_H = 1 / 16;
const R = 0.5 - RAIL_H;

export const isRail = (id: number) => id === B.rail || id === B.boost_rail || id === B.brake_rail;
export const railMeta = (mount: number, shape: number) => mount | (shape << 3);

/** One end of a piece: which side of the cell it leaves by, the face it rides on there, and 1 if it rises a block. */
export interface End { d: number; m: number; r: number }

/** The two ends of a rail piece (null for a bad meta). */
export function railEnds(meta: number): [End, End] | null {
  const M = meta & 7, s = meta >> 3;
  if (M > 5 || s >= SHAPES) return null;
  const P = PERP[M];
  if (s < 2) return [{ d: P[s], m: M, r: 0 }, { d: P[s + 2], m: M, r: 0 }];
  if (s < 6) { const k = s - 2; return [{ d: P[k], m: M, r: 0 }, { d: P[(k + 1) & 3], m: M, r: 0 }]; }
  if (s < 10) { const k = s - 6; return [{ d: P[(k + 2) & 3], m: M, r: 0 }, { d: P[k], m: M, r: 1 }]; }
  if (s < 14) { const k = s - 10; return [{ d: P[k], m: M, r: 0 }, { d: M ^ 1, m: P[(k + 2) & 3], r: 0 }]; }
  const q = s - 14, k = q >> 1, t = P[(k + (q & 1 ? 3 : 1)) & 3];
  return [{ d: P[k], m: M, r: 0 }, { d: P[(k + 2) & 3], m: t, r: 0 }];
}
/** Blocks a piece needs (directions from its cell): its mount, and the second face of corners and twists. */
export function railSupports(meta: number): number[] {
  const M = meta & 7, s = meta >> 3, P = PERP[M] ?? PERP[3];
  if (s >= 10 && s < 14) return [M, P[(s - 10 + 2) & 3]];
  if (s >= 14 && s < SHAPES) { const q = s - 14, k = q >> 1; return [M, P[(k + (q & 1 ? 3 : 1)) & 3]]; }
  return [M];
}
/** Where an end's port is, relative to its cell's corner. */
export function portOf(e: End): [number, number, number] {
  const d = DV[e.d], m = DV[e.m];
  return [0.5 + 0.5 * d[0] + (R - e.r) * m[0], 0.5 + 0.5 * d[1] + (R - e.r) * m[1], 0.5 + 0.5 * d[2] + (R - e.r) * m[2]];
}

// ---------------------------------------------------------------- the path a cart follows through one cell
export interface RailPath {
  /** Points and the way "up" off the track at each, in world space; cumulative length at each point. */
  p: Float32Array; n: Float32Array; len: Float32Array; total: number; count: number;
  ends: [End, End];
}
const ARC = 7;
export function buildPath(x: number, y: number, z: number, meta: number): RailPath | null {
  const ends = railEnds(meta);
  if (!ends) return null;
  const [e0, e1] = ends;
  const a = portOf(e0), b = portOf(e1);
  const D0 = DV[e0.d], D1 = DV[e1.d];
  const opposite = D0[0] === -D1[0] && D0[1] === -D1[1] && D0[2] === -D1[2];
  const pts: number[] = [], nrm: number[] = [];
  if (opposite && e0.m === e1.m) {
    // straight or a slope: the normal leans with the slope
    pts.push(...a, ...b);
    const tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2], tl = Math.hypot(tx, ty, tz);
    const m = DV[e0.m];
    let nx = -m[0], ny = -m[1], nz = -m[2];
    const k = (nx * tx + ny * ty + nz * tz) / (tl * tl);
    nx -= tx * k; ny -= ty * k; nz -= tz * k;
    const nl = Math.hypot(nx, ny, nz);
    nrm.push(nx / nl, ny / nl, nz / nl, nx / nl, ny / nl, nz / nl);
  } else if (opposite) {
    // a twist: rolls a quarter turn round the cell's middle line
    const M0 = DV[e0.m], M1 = DV[e1.m];
    for (let i = 0; i <= ARC; i++) {
      const t = i / ARC, an = t * Math.PI / 2, c = Math.cos(an), s = Math.sin(an);
      const mx = c * M0[0] + s * M1[0], my = c * M0[1] + s * M1[1], mz = c * M0[2] + s * M1[2];
      pts.push(0.5 + (t - 0.5) * D1[0] + R * mx, 0.5 + (t - 0.5) * D1[1] + R * my, 0.5 + (t - 0.5) * D1[2] + R * mz);
      nrm.push(-mx, -my, -mz);
    }
  } else {
    // a quarter circle: a flat curve, or an inner corner onto the next face
    const flat = e0.m === e1.m, m = DV[e0.m];
    const C = [0.5 + 0.5 * (D0[0] + D1[0]), 0.5 + 0.5 * (D0[1] + D1[1]), 0.5 + 0.5 * (D0[2] + D1[2])];
    if (flat) for (let k = 0; k < 3; k++) C[k] += R * m[k];
    for (let i = 0; i <= ARC; i++) {
      const an = (i / ARC) * Math.PI / 2, c = Math.cos(an), s = Math.sin(an);
      const p = [0, 1, 2].map(k => C[k] + c * (a[k] - C[k]) + s * (b[k] - C[k]));
      pts.push(...p);
      if (flat) nrm.push(-m[0], -m[1], -m[2]);
      else { const v = [C[0] - p[0], C[1] - p[1], C[2] - p[2]], l = Math.hypot(v[0], v[1], v[2]); nrm.push(v[0] / l, v[1] / l, v[2] / l); }
    }
  }
  const count = pts.length / 3;
  for (let i = 0; i < count; i++) { pts[i * 3] += x; pts[i * 3 + 1] += y; pts[i * 3 + 2] += z; }
  const len = new Float32Array(count);
  for (let i = 1; i < count; i++) len[i] = len[i - 1] + Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2], pts[i * 3 + 2] - pts[i * 3 - 1]);
  return { p: Float32Array.from(pts), n: Float32Array.from(nrm), len, total: len[count - 1], count, ends };
}

/** Rail paths by cell, rebuilt when the block there changes. */
const cache = new Map<string, { v: number; path: RailPath | null }>();
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
/** The rail path in a cell (null if there's no rail there). */
export function pathAt(w: World, x: number, y: number, z: number): RailPath | null {
  const id = w.get(x, y, z);
  if (!isRail(id)) return null;
  const v = id | (w.getMeta(x, y, z) << 8), k = key(x, y, z);
  const c = cache.get(k);
  if (c && c.v === v) return c.path;
  if (cache.size > 4000) cache.clear();
  const path = buildPath(x, y, z, v >> 8);
  cache.set(k, { v, path });
  return path;
}

/** Point, normal and unit tangent (toward end 1) at distance s along a path. */
export function sample(path: RailPath, s: number, out: { p: number[]; n: number[]; t: number[] }) {
  const { p, n, len, count } = path;
  s = Math.max(0, Math.min(path.total, s));
  let i = 0;
  while (i < count - 2 && len[i + 1] < s) i++;
  const seg = len[i + 1] - len[i], f = seg > 1e-6 ? (s - len[i]) / seg : 0;
  for (let k = 0; k < 3; k++) {
    out.p[k] = p[i * 3 + k] + (p[i * 3 + 3 + k] - p[i * 3 + k]) * f;
    out.n[k] = n[i * 3 + k] + (n[i * 3 + 3 + k] - n[i * 3 + k]) * f;
    out.t[k] = (p[i * 3 + 3 + k] - p[i * 3 + k]) / (seg || 1);
  }
  const nl = Math.hypot(out.n[0], out.n[1], out.n[2]) || 1, tl = Math.hypot(out.t[0], out.t[1], out.t[2]) || 1;
  for (let k = 0; k < 3; k++) { out.n[k] /= nl; out.t[k] /= tl; }
}

/** World point of an end of the piece in a cell. */
const portWorld = (x: number, y: number, z: number, e: End): [number, number, number] => { const q = portOf(e); return [x + q[0], y + q[1], z + q[2]]; };
const near = (a: number[], b: number[], tol: number) => Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol && Math.abs(a[2] - b[2]) < tol;
/** Port tolerance: exact joins, and the sharp bend over a block's edge (the two ports are RAIL_H * √2 apart). */
const TOL = 0.1;
/** Cells an end might join: straight on, the step a slope makes, and over an edge (or down a slope coming to it). */
function candidates(x: number, y: number, z: number, e: End): [number, number, number][] {
  const d = DV[e.d], m = DV[e.m];
  const out: [number, number, number][] = [[x + d[0] - e.r * m[0], y + d[1] - e.r * m[1], z + d[2] - e.r * m[2]]];
  if (!e.r) out.push([x + d[0] + m[0], y + d[1] + m[1], z + d[2] + m[2]]);
  return out;
}
/** The rail joined to end `which` of the piece at a cell, and which of its ends meets it; null at a track's end. */
export function neighbour(w: World, x: number, y: number, z: number, meta: number, which: 0 | 1): { x: number; y: number; z: number; end: 0 | 1 } | null {
  const ends = railEnds(meta);
  if (!ends) return null;
  const e = ends[which], at = portWorld(x, y, z, e);
  for (const [nx, ny, nz] of candidates(x, y, z, e)) {
    const id = w.get(nx, ny, nz);
    if (!isRail(id)) continue;
    const ne = railEnds(w.getMeta(nx, ny, nz));
    if (!ne) continue;
    for (let j = 0 as 0 | 1; j < 2; j = (j + 1) as 0 | 1) if (near(portWorld(nx, ny, nz, ne[j]), at, TOL)) return { x: nx, y: ny, z: nz, end: j };
  }
  return null;
}

// ---------------------------------------------------------------- placing: picking the shape and joining up
/** Can a rail be fixed to this block? */
const holds = (id: number) => isSolid[id] === 1 && id !== B.fence && block(id).shape !== 'pane';
const supported = (w: World, x: number, y: number, z: number, meta: number) =>
  railSupports(meta).every(s => holds(w.get(x + DV[s][0], y + DV[s][1], z + DV[s][2])));

/** How many of a piece's ends are joined (as a bit mask: 1 end 0, 2 end 1). */
function joins(w: World, x: number, y: number, z: number, meta: number): number {
  return (neighbour(w, x, y, z, meta, 0) ? 1 : 0) | (neighbour(w, x, y, z, meta, 1) ? 2 : 0);
}
/** A shape for the rail at q (same mount) that keeps its joined end and also meets `port`; -1 if none. */
function reshapeToward(w: World, q: [number, number, number], port: number[], skip: string): number {
  const [x, y, z] = q, meta = w.getMeta(x, y, z), M = meta & 7;
  // its joined end (not counting the cell being placed, which isn't there yet)
  const ends = railEnds(meta);
  let keep: number[] | null = null;
  if (ends) for (const j of [0, 1] as const) {
    const nb = neighbour(w, x, y, z, meta, j);
    if (nb && key(nb.x, nb.y, nb.z) !== skip) { if (keep) return -1; keep = portWorld(x, y, z, ends[j]); }
  }
  let best = -1, bestScore = -1;
  for (let s = 0; s < SHAPES; s++) {
    const m2 = railMeta(M, s), e2 = railEnds(m2)!;
    if (!supported(w, x, y, z, m2)) continue;
    const pw = e2.map(e => portWorld(x, y, z, e));
    const hits = pw.findIndex(p => near(p, port, 0.02));
    if (hits < 0) continue;
    if (keep && !near(pw[1 - hits], keep, 0.02)) continue;
    // plain pieces first
    const score = s < 2 ? 3 : s < 6 ? 2 : 1;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best < 0 ? -1 : railMeta(M, best);
}

/**
 * The meta for a rail placed at (x, y, z) fixed to the block in direction `mount`, joined to the rails around it
 * where it can be, and turns those neighbours toward it (their changes are made here). `look` is where the player
 * looks (it settles ties: a lone rail runs the way you look). -1: it can't go here.
 */
export function placeRail(w: World, x: number, y: number, z: number, mount: number, look: [number, number, number]): number {
  if (!holds(w.get(x + DV[mount][0], y + DV[mount][1], z + DV[mount][2]))) return -1;
  const me = key(x, y, z);
  let best = -1, bestScore = -Infinity, bestFix: { q: [number, number, number]; meta: number }[] = [];
  for (let s = 0; s < SHAPES; s++) {
    const meta = railMeta(mount, s);
    if (!supported(w, x, y, z, meta)) continue;
    // slopes only on floors
    if (s >= 6 && s < 10 && mount !== FLOOR) continue;
    const ends = railEnds(meta)!;
    let score = 0;
    const fix: { q: [number, number, number]; meta: number }[] = [];
    let special = false;
    for (let j = 0; j < 2; j++) {
      const e = ends[j], at = portWorld(x, y, z, e);
      let got = 0;
      for (const q of candidates(x, y, z, e)) {
        const id = w.get(q[0], q[1], q[2]);
        if (!isRail(id)) continue;
        const qm = w.getMeta(q[0], q[1], q[2]), qe = railEnds(qm);
        if (qe && qe.some(f => near(portWorld(q[0], q[1], q[2], f), at, TOL))) { got = 2; break; }
        const nm = reshapeToward(w, q, at, me);
        if (nm >= 0) { got = 1; fix.push({ q, meta: nm }); break; }
      }
      score += got;
      // the pieces that leave the face (slopes, corners, twists) only where their odd end actually joins
      if (j === 1 && s >= 6 && !got) special = true;
    }
    if (special) continue;
    // ties: straight on beats curves beats the rest, then the way you look
    const D = DV[ends[0].d], align = Math.abs(D[0] * look[0] + D[1] * look[1] + D[2] * look[2]);
    score += (s < 2 ? 0.3 : s < 6 ? 0.2 : 0) + (s < 2 ? align * 0.1 : 0);
    if (score > bestScore) { bestScore = score; best = s; bestFix = fix; }
  }
  if (best < 0) return -1;
  for (const f of bestFix) w.set(f.q[0], f.q[1], f.q[2], w.get(f.q[0], f.q[1], f.q[2]), f.meta);
  return railMeta(mount, best);
}

/** Which way a rail placed in the empty cell (px, py, pz) is fixed: the block that was tapped if it can hold one,
 *  else the floor, the ceiling, then a wall. -1 if nothing can hold it. */
export function mountFor(w: World, px: number, py: number, pz: number, hx: number, hy: number, hz: number): number {
  const tapped = DV.findIndex(d => d[0] === hx - px && d[1] === hy - py && d[2] === hz - pz);
  if (tapped >= 0 && holds(w.get(hx, hy, hz))) return tapped;
  for (const m of [3, 2, 0, 1, 4, 5]) if (holds(w.get(px + DV[m][0], py + DV[m][1], pz + DV[m][2]))) return m;
  return -1;
}

/** A rail whose block was taken away falls off (called from World edits). */
export function railsLosingSupport(w: World, x: number, y: number, z: number): [number, number, number][] {
  if (holds(w.get(x, y, z))) return [];
  const out: [number, number, number][] = [];
  for (let d = 0; d < 6; d++) {
    const nx = x - DV[d][0], ny = y - DV[d][1], nz = z - DV[d][2];
    if (!isRail(w.get(nx, ny, nz))) continue;
    if (railSupports(w.getMeta(nx, ny, nz)).includes(d)) out.push([nx, ny, nz]);
  }
  return out;
}
void joins;

/** The thin box you can tap (and that the target outline uses) for a rail: a plate on each face it's fixed to. */
export function railPickBoxes(meta: number): number[][] {
  const t = 3 / 16;
  return railSupports(meta).map(s => {
    const d = DV[s];
    return [d[0] > 0 ? 1 - t : 0, d[1] > 0 ? 1 - t : 0, d[2] > 0 ? 1 - t : 0, d[0] < 0 ? t : 1, d[1] < 0 ? t : 1, d[2] < 0 ? t : 1];
  });
}

// ---------------------------------------------------------------- drawing (world/mesher.ts calls this)
/** A quad for the mesher: four corners (world space) with their tile coordinates (0..1) and the face code's direction. */
export type RailQuad = (c: number[][], uv: number[][], face: number, tile: string) => void;
/** Tile for each rail block. */
export const RAIL_TILE: Record<number, string> = { [B.rail]: 'rail', [B.boost_rail]: 'rail_boost', [B.brake_rail]: 'rail_brake' };
const tmpS = { p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0] };
/** Across the track, the metal rails' middles (as fractions of the tile) and their half width, and their height. */
const RAILS_AT = [0.25, 0.75], RAIL_W = 1.5 / 32;
const faceOf = (n: number[]) => {
  const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
  return ax >= ay && ax >= az ? (n[0] > 0 ? 0 : 1) : ay >= az ? (n[1] > 0 ? 2 : 3) : (n[2] > 0 ? 4 : 5);
};
/** The track in a cell: sleepers as a flat cut-out strip on the face, and two raised metal rails along it. */
export function drawRail(id: number, meta: number, x: number, y: number, z: number, quad: RailQuad) {
  const path = buildPath(x, y, z, meta);
  if (!path) return;
  const tile = RAIL_TILE[id] ?? 'rail';
  const steps = path.count - 1;
  const at = (i: number) => {
    const s = path.len[i];
    sample(path, Math.min(path.total - 1e-4, Math.max(1e-4, s)), tmpS);
    // the points themselves (sample's lerp is the same at the knots)
    const p = [path.p[i * 3], path.p[i * 3 + 1], path.p[i * 3 + 2]], n = [path.n[i * 3], path.n[i * 3 + 1], path.n[i * 3 + 2]];
    const t = tmpS.t;
    // across the track: n x t
    const a = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
    const al = Math.hypot(a[0], a[1], a[2]) || 1;
    return { p, n, a: [a[0] / al, a[1] / al, a[2] / al], v: s / path.total };
  };
  const pts = Array.from({ length: path.count }, (_, i) => at(i));
  const off = (q: { p: number[]; n: number[]; a: number[] }, across: number, up: number) =>
    [q.p[0] + q.a[0] * across + q.n[0] * up, q.p[1] + q.a[1] * across + q.n[1] * up, q.p[2] + q.a[2] * across + q.n[2] * up];
  for (let i = 0; i < steps; i++) {
    const A = pts[i], Bq = pts[i + 1], f = faceOf(A.n), fb = f ^ 1;
    // the sleepers: a strip lying just above the face, seen from both sides (corners counter-clockwise from the front)
    const lo = 0.012 - RAIL_H;
    const c = [off(A, -0.5, lo), off(A, 0.5, lo), off(Bq, 0.5, lo), off(Bq, -0.5, lo)];
    const uv = [[0, A.v], [1, A.v], [1, Bq.v], [0, Bq.v]];
    quad([c[0], c[3], c[2], c[1]], [uv[0], uv[3], uv[2], uv[1]], f, tile);
    quad(c, uv, fb, tile);
    // the two rails: a top and two sides each, cut from the rail columns of the tile
    for (const u of RAILS_AT) {
      const ac = u - 0.5, l = ac - RAIL_W, r = ac + RAIL_W, ul = u - RAIL_W, ur = u + RAIL_W;
      const t0 = off(A, l, 0), t1 = off(A, r, 0), t2 = off(Bq, r, 0), t3 = off(Bq, l, 0);
      quad([t0, t3, t2, t1], [[ul, A.v], [ul, Bq.v], [ur, Bq.v], [ur, A.v]], f, tile);
      const bl0 = off(A, l, lo), bl1 = off(Bq, l, lo), br0 = off(A, r, lo), br1 = off(Bq, r, lo);
      const af = faceOf(A.a);
      quad([br0, t1, t2, br1], [[ur, A.v], [ul, A.v], [ul, Bq.v], [ur, Bq.v]], af, tile);
      quad([bl0, bl1, t3, t0], [[ul, A.v], [ul, Bq.v], [ur, Bq.v], [ur, A.v]], af ^ 1, tile);
    }
  }
}

// ---------------------------------------------------------------- tile art (drawn at any size T, cut out)
type Px = (x: number, y: number, c: [number, number, number], a?: number) => void;
/** Paints a rail tile at size T: the rails run up and down the tile (along the track). */
export function paintRailTile(kind: 'rail' | 'boost' | 'brake', T: number, r: () => number, px: Px) {
  const u = T / 16;
  // wooden sleepers: 4 across the tile, with grain, dark ends and nail heads
  const wood: [number, number, number] = kind === 'brake' ? [96, 74, 62] : [124, 88, 56];
  const tie = 3 * u;
  for (let k = 0; k < 4; k++) {
    const y0 = Math.round(k * 4 * u + 0.5 * u);
    for (let y = y0; y < y0 + tie; y++) for (let x = Math.round(1 * u); x < T - Math.round(1 * u); x++) {
      const edge = y === y0 ? 0.18 : y === y0 + tie - 1 ? -0.28 : 0;
      const grain = Math.sin((x * 0.9 + k * 7) / u) * 0.05 + (r() - 0.5) * 0.08;
      const end = x < 2 * u || x >= T - 2 * u ? -0.12 : 0;
      const kk = edge + grain + end;
      px(x, y, [wood[0] * (1 + kk), wood[1] * (1 + kk), wood[2] * (1 + kk)]);
    }
  }
  // gravel ballast showing between the sleepers on the brake track
  // the metal rails: a lit top edge, a darker body; the boost track's are gold with a glowing stripe between
  const metal: [number, number, number] = kind === 'boost' ? [236, 178, 40] : kind === 'brake' ? [92, 96, 110] : [176, 180, 192];
  for (const cx of [0.25, 0.75]) {
    const x0 = Math.round(cx * T - 1.5 * u), x1 = Math.round(cx * T + 1.5 * u);
    for (let y = 0; y < T; y++) for (let x = x0; x < x1; x++) {
      const f = (x - x0) / Math.max(1, x1 - x0 - 1);
      const kk = f < 0.3 ? 0.32 : f > 0.75 ? -0.3 : 0.02 + (r() - 0.5) * 0.05;
      px(x, y, [Math.min(255, metal[0] * (1 + kk)), Math.min(255, metal[1] * (1 + kk)), Math.min(255, metal[2] * (1 + kk))]);
    }
  }
  if (kind === 'boost') {
    // glowing chevrons down the middle: this way, fast!
    for (let k = 0; k < 2; k++) for (let i = 0; i < 4 * u; i++) {
      const y = Math.round(k * 8 * u + 2 * u + i), w = Math.round(3 * u - i * 0.6);
      for (let x = Math.round(T / 2 - w); x < Math.round(T / 2 + w); x++) if (Math.abs(x - T / 2 + 0.5) > w - 1.6 * u) px(x, y, [255, 92, 60]);
    }
  }
  if (kind === 'brake') {
    // red brake pads beside each rail
    for (const cx of [0.25, 0.75]) for (const side of [-1, 1]) {
      const x0 = Math.round(cx * T + side * 2.5 * u - u);
      for (let y = Math.round(2 * u); y < T - 2 * u; y++) for (let x = x0; x < x0 + 2 * u; x++) {
        const kk = y % Math.round(4 * u) === 0 ? -0.35 : (r() - 0.5) * 0.1;
        px(x, y, [214 * (1 + kk), 52 * (1 + kk), 44 * (1 + kk)]);
      }
    }
  }
}

/** Item names, tool tips and recipe-book notes for the rail blocks. */
export const RAIL_LINES: Record<string, string> = {
  rail: 'Track · tap a floor, wall or ceiling to lay it. It joins up by itself: build loops up walls and over ceilings!',
  boost_rail: 'Track · speeds carts up. Tap it with an empty hand to switch it to a Stop Track',
  brake_rail: 'Track · slows carts and stops them. Tap it with an empty hand to switch it to a Zoom Track',
};
void BLOCKS;
