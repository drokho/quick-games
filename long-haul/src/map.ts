// Real US map: state shapes from us-atlas, projected with an Albers conic (the usual US map look).
// Everything is projected once into "world" units (about 1000 x 620 for the lower 48),
// then drawn with a pan/zoom camera onto the canvas.
import { geoAlbers, geoPath, geoContains } from 'd3-geo';
import { feature, mesh } from 'topojson-client';
import states from 'us-atlas/states-10m.json';
import { HUBS, ROADS, FIPS, type LL } from './places';

export interface Pt { x: number; y: number }
export interface Town { name: string; st: string; ll: LL; p: Pt; hub?: string; jn?: string }
export interface Road { id: number; hw: string; slow: boolean; cost: number; a: string; b: string; pts: Town[]; miles: number; segMiles: number[]; mid: Pt; midAng: number }

const SKIP = new Set(['02', '15', '60', '66', '69', '72', '78']); // AK, HI, territories
const topo: any = states;
const allStates: any = feature(topo, topo.objects.states);
export const STATES = allStates.features.filter((f: any) => !SKIP.has(f.id));
const lower48 = { type: 'FeatureCollection', features: STATES } as any;

export const WORLD = { w: 1000, h: 620 };
const proj = geoAlbers().fitExtent([[10, 10], [WORLD.w - 10, WORLD.h - 10]], lower48);
const path = geoPath(proj);

export function project(ll: LL): Pt { const p = proj([ll[1], ll[0]])!; return { x: p[0], y: p[1] }; }

// state shapes as Path2D, plus the outer border
export const STATE_PATHS = STATES.map((f: any) => ({ id: f.id as string, st: FIPS[f.id] || '', p: new Path2D(path(f) || ''), c: path.centroid(f) }));
const borders = mesh(topo, topo.objects.states, (a: any, b: any) => a !== b && !SKIP.has(a.id) && !SKIP.has(b.id));
export const BORDER_PATH = new Path2D(path(borders as any) || '');
const nation = mesh(topo, topo.objects.states, (a: any, b: any) => a === b && !SKIP.has(a.id));
export const COAST_PATH = new Path2D(path(nation as any) || '');

export function stateAt(ll: LL): string {
  for (const f of STATES) if (geoContains(f, [ll[1], ll[0]])) return FIPS[f.id] || '';
  return '';
}

// miles along the earth's surface, times a small factor for road curves
export function haversine(a: LL, b: LL): number {
  const R = 3958.8, toR = Math.PI / 180;
  const dLat = (b[0] - a[0]) * toR, dLon = (b[1] - a[1]) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toR) * Math.cos(b[0] * toR) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const ROAD_FACTOR = 1.12;
// US routes are two-lane highways: top speed 55, so routes count their miles as slower when choosing the fastest way
export const SLOW_MPH = 55, SLOW_F = 65 / 55;
export const isSlow = (hw: string) => hw.startsWith('US-');

export const HUB = Object.fromEntries(HUBS.map(h => [h.id, h]));
export const HUB_TOWN: Record<string, Town> = Object.fromEntries(HUBS.map(h => [h.id, { name: h.name, st: h.st, ll: h.ll, p: project(h.ll), hub: h.id }]));

const stCache = new Map<string, string>();
function town(name: string, lat: number, lon: number): Town {
  const k = name + lat + lon;
  let st = stCache.get(k);
  if (st == null) { st = stateAt([lat, lon]); stCache.set(k, st); }
  return { name, st, ll: [lat, lon], p: project([lat, lon]) };
}

// ---- junctions: wherever two roads cross (or pass through the same town) you can turn there.
// Roads are split at every crossing; a crossing near a city joins that city, otherwise it becomes a junction node.
export interface Junction { id: string; town: Town }
export const JUNCTIONS: Junction[] = [];
const SNAP = 2.2, MERGE = 3; // world units (~2.7 mi each)
const RAW = ROADS.map(r => [HUB_TOWN[r.a], ...r.via.map(v => town(v[0], v[1], v[2])), HUB_TOWN[r.b]]);
const d2 = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
function nodeFor(p: Pt, ll: LL, name: string, st: string): Town {
  for (const h of HUBS) if (d2(HUB_TOWN[h.id].p, p) < MERGE) return HUB_TOWN[h.id];
  for (const j of JUNCTIONS) if (d2(j.town.p, p) < MERGE) return j.town;
  const id = 'J' + (JUNCTIONS.length + 1);
  const t: Town = { name, st: st || stateAt(ll), ll, p, jn: id };
  JUNCTIONS.push({ id, town: t });
  return t;
}
const SPLITS: { s: number; node: Town }[][] = RAW.map(() => []);
{
  const box = RAW.map(pts => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const t of pts) { x0 = Math.min(x0, t.p.x); y0 = Math.min(y0, t.p.y); x1 = Math.max(x1, t.p.x); y1 = Math.max(y1, t.p.y); } return [x0 - 4, y0 - 4, x1 + 4, y1 + 4]; });
  const add = (ri: number, s: number, node: Town) => {
    const n = RAW[ri].length - 1;
    if (s < 1e-6 || s > n - 1e-6 || RAW[ri][0] === node || RAW[ri][n] === node) return;
    if (SPLITS[ri].some(x => x.node === node)) return;
    SPLITS[ri].push({ s, node });
  };
  for (let i = 0; i < RAW.length; i++) for (let j = i + 1; j < RAW.length; j++) {
    const A = RAW[i], B = RAW[j], ba = box[i], bb = box[j];
    if (ba[0] > bb[2] || bb[0] > ba[2] || ba[1] > bb[3] || bb[1] > ba[3]) continue;
    const ROAD_I = ROADS[i], ROAD_J = ROADS[j];
    // the same town (or nearly) on both roads
    for (let k = 0; k < A.length; k++) for (let m = 0; m < B.length; m++) {
      const endA = k === 0 || k === A.length - 1, endB = m === 0 || m === B.length - 1;
      if (endA && endB) continue;
      if (d2(A[k].p, B[m].p) > SNAP) continue;
      const v = endA ? A[k] : endB ? B[m] : A[k];
      const node = v.hub ? v : nodeFor(v.p, v.ll, v.name, v.st);
      add(i, k, node); add(j, m, node);
    }
    // segments that cross
    for (let k = 0; k < A.length - 1; k++) for (let m = 0; m < B.length - 1; m++) {
      const p = A[k].p, r = { x: A[k + 1].p.x - p.x, y: A[k + 1].p.y - p.y };
      const q = B[m].p, s = { x: B[m + 1].p.x - q.x, y: B[m + 1].p.y - q.y };
      const den = r.x * s.y - r.y * s.x;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((q.x - p.x) * s.y - (q.y - p.y) * s.x) / den, u = ((q.x - p.x) * r.y - (q.y - p.y) * r.x) / den;
      if (t <= 0 || t >= 1 || u <= 0 || u >= 1) continue;
      const X = { x: p.x + r.x * t, y: p.y + r.y * t };
      // snap to a town right there if there is one
      const cands = [{ v: A[k], a: k, b: m + u }, { v: A[k + 1], a: k + 1, b: m + u }, { v: B[m], a: k + t, b: m }, { v: B[m + 1], a: k + t, b: m + 1 }];
      cands.sort((x, y) => d2(x.v.p, X) - d2(y.v.p, X));
      const c = cands[0];
      if (d2(c.v.p, X) < SNAP) {
        const node = c.v.hub ? c.v : nodeFor(c.v.p, c.v.ll, c.v.name, c.v.st);
        add(i, c.a, node); add(j, c.b, node);
      } else {
        const ll: LL = [A[k].ll[0] + (A[k + 1].ll[0] - A[k].ll[0]) * t, A[k].ll[1] + (A[k + 1].ll[1] - A[k].ll[1]) * t];
        const node = nodeFor(X, ll, `${ROAD_I.hw}/${ROAD_J.hw} Jct`, '');
        add(i, k + t, node); add(j, m + u, node);
      }
    }
  }
}
for (const j of JUNCTIONS) HUB_TOWN[j.id] = j.town;
export const isJunction = (id: string) => id[0] === 'J' && !HUB[id];
export const nodeId = (t: Town) => (t.hub || t.jn)!;
export const nodeName = (id: string) => HUB_TOWN[id]?.name || id;

// cut one road's towns into pieces at its split points
function cut(pts: Town[], splits: { s: number; node: Town }[]): Town[][] {
  const sp = [...splits].sort((a, b) => a.s - b.s), out: Town[][] = [];
  let cur: Town[] = [pts[0]], si = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    while (si < sp.length && sp[si].s < k + 1 - 1e-6) {
      const x = sp[si++];
      if (x.s - k < 1e-6) cur.pop();
      if (cur[cur.length - 1] === x.node) continue;
      cur.push(x.node); out.push(cur); cur = [x.node];
    }
    cur.push(pts[k + 1]); // (if a split sits exactly on this town, the next round swaps it for the node)
  }
  out.push(cur);
  return out.filter(p => p.length > 1 && p[0] !== p[p.length - 1]);
}

// one sign per original road, at its middle
export const ROAD_SIGNS = RAW.map((pts, i) => { const mi = Math.floor(pts.length / 2), A = pts[mi - 1].p, B = pts[mi].p; return { hw: ROADS[i].hw, slow: isSlow(ROADS[i].hw), mid: { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 } }; });

// Two roads sharing a stretch (like I-15 and I-70 in Utah) make junctions at every shared town. Where nothing
// branches off, merge the pieces back so only real decision points stay junctions.
let PIECES: { hw: string; pts: Town[] }[] = [];
RAW.forEach((all, ri) => { for (const pts of cut(all, SPLITS[ri])) PIECES.push({ hw: ROADS[ri].hw, pts }); });
for (let changed = true; changed;) {
  changed = false;
  for (const j of [...JUNCTIONS]) {
    const t = j.town, inc = PIECES.filter(p => p.pts[0] === t || p.pts[p.pts.length - 1] === t);
    const far = (p: { pts: Town[] }) => (p.pts[0] === t ? p.pts[p.pts.length - 1] : p.pts[0]);
    const nb = [...new Set(inc.map(far))];
    if (nb.length !== 2) continue;
    const byHw: Record<string, typeof inc> = {};
    for (const p of inc) (byHw[p.hw] ||= []).push(p);
    if (!Object.values(byHw).every(ps => ps.length === 2 && far(ps[0]) !== far(ps[1]))) continue;
    const plain: Town = { name: t.name, st: t.st, ll: t.ll, p: t.p };
    for (const [hw, [p1, p2]] of Object.entries(byHw)) {
      const a = p1.pts[0] === t ? [...p1.pts].reverse() : p1.pts, b = p2.pts[0] === t ? p2.pts : [...p2.pts].reverse();
      PIECES = PIECES.filter(p => p !== p1 && p !== p2);
      PIECES.push({ hw, pts: [...a.slice(0, -1), plain, ...b.slice(1)] });
    }
    JUNCTIONS.splice(JUNCTIONS.indexOf(j), 1); delete HUB_TOWN[j.id];
    changed = true;
  }
}

export const ROAD_LIST: Road[] = [];
for (const { hw, pts } of PIECES) {
  const slow = isSlow(hw);
  {
    const segMiles: number[] = [];
    let miles = 0;
    for (let i = 1; i < pts.length; i++) { const m = haversine(pts[i - 1].ll, pts[i].ll) * ROAD_FACTOR; segMiles.push(m); miles += m; }
    const mi = Math.floor(pts.length / 2), A = pts[mi - 1].p, B = pts[mi].p;
    ROAD_LIST.push({ id: ROAD_LIST.length, hw, slow, cost: miles * (slow ? SLOW_F : 1), a: nodeId(pts[0]), b: nodeId(pts[pts.length - 1]), pts, miles, segMiles, mid: { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, midAng: Math.atan2(B.y - A.y, B.x - A.x) });
  }
}

// road graph over cities and junctions: neighbors through one road
export const NODES: string[] = [...HUBS.map(h => h.id), ...JUNCTIONS.map(j => j.id)];
export const ADJ: Record<string, { to: string; road: Road }[]> = {};
for (const id of NODES) ADJ[id] = [];
for (const r of ROAD_LIST) { ADJ[r.a].push({ to: r.b, road: r }); ADJ[r.b].push({ to: r.a, road: r }); }

export function roadBetween(a: string, b: string): Road | undefined {
  let best: Road | undefined;
  for (const n of ADJ[a] || []) if (n.to === b && (!best || n.road.cost < best.cost)) best = n.road;
  return best;
}

// Dijkstra from one node to all others (cached, the graph never changes)
const TREE = new Map<string, Record<string, string>>();
function treeFrom(from: string, avoid?: Set<number>): Record<string, string> {
  if (!avoid) { const c = TREE.get(from); if (c) return c; }
  const dist: Record<string, number> = {}, prev: Record<string, string> = {}, done = new Set<string>();
  for (const id of NODES) dist[id] = Infinity;
  dist[from] = 0;
  while (true) {
    let u = '', best = Infinity;
    for (const id of NODES) if (!done.has(id) && dist[id] < best) { best = dist[id]; u = id; }
    if (!u) break;
    done.add(u);
    for (const n of ADJ[u]) {
      if (avoid?.has(n.road.id)) continue;
      const d = dist[u] + n.road.cost;
      if (d < dist[n.to]) { dist[n.to] = d; prev[n.to] = u; }
    }
  }
  if (!avoid) TREE.set(from, prev);
  return prev;
}
// fastest route (miles, with slow roads counted extra) between two nodes, as a list of node ids
export function shortest(from: string, to: string, avoid?: Set<number>): string[] {
  if (from === to) return [from];
  const prev = treeFrom(from, avoid);
  if (!prev[to]) return [];
  const out = [to];
  while (out[0] !== from) out.unshift(prev[out[0]]);
  return out;
}
// an old saved chain may skip junctions added later: fill the gaps with the fastest way
export function repairChain(chain: string[]): string[] {
  const out = [chain[0]];
  for (let i = 1; i < chain.length; i++) {
    if (roadBetween(out[out.length - 1], chain[i])) out.push(chain[i]);
    else out.push(...shortest(out[out.length - 1], chain[i]).slice(1));
  }
  return out;
}

// the towns along a chain of hubs, in driving order, with the mile marker of each
export interface PathPt extends Town { mile: number; hw: string; slow: boolean; emile: number }
export function buildPath(chain: string[]): PathPt[] {
  const out: PathPt[] = [];
  let mile = 0, emile = 0;
  for (let i = 1; i < chain.length; i++) {
    const r = roadBetween(chain[i - 1], chain[i])!;
    const fwd = r.a === chain[i - 1];
    const pts = fwd ? r.pts : [...r.pts].reverse();
    const seg = fwd ? r.segMiles : [...r.segMiles].reverse();
    if (i === 1) out.push({ ...pts[0], mile: 0, emile: 0, hw: r.hw, slow: r.slow });
    for (let k = 1; k < pts.length; k++) { mile += seg[k - 1]; emile += seg[k - 1] * (r.slow ? SLOW_F : 1); out.push({ ...pts[k], mile, emile, hw: r.hw, slow: r.slow }); }
  }
  return out;
}
export function chainCost(chain: string[]): number {
  let m = 0;
  for (let i = 1; i < chain.length; i++) m += roadBetween(chain[i - 1], chain[i])!.cost;
  return m;
}
export function chainMiles(chain: string[]): number {
  let m = 0;
  for (let i = 1; i < chain.length; i++) m += roadBetween(chain[i - 1], chain[i])!.miles;
  return m;
}

// position + heading at a mile marker along a path
export function posAt(path: PathPt[], mile: number): { p: Pt; ang: number; i: number } {
  let i = 1;
  while (i < path.length - 1 && path[i].mile < mile) i++;
  const A = path[i - 1], B = path[i];
  const t = Math.max(0, Math.min(1, (mile - A.mile) / Math.max(0.001, B.mile - A.mile)));
  return { p: { x: A.p.x + (B.p.x - A.p.x) * t, y: A.p.y + (B.p.y - A.p.y) * t }, ang: Math.atan2(B.p.y - A.p.y, B.p.x - A.p.x), i };
}

// shortest-road miles between any two hubs (cached)
const DIST_CACHE = new Map<string, number>();
export function hubMiles(a: string, b: string): number {
  if (a === b) return 0;
  const k = a < b ? a + b : b + a;
  let d = DIST_CACHE.get(k);
  if (d == null) { d = chainMiles(shortest(a, b)); DIST_CACHE.set(k, d); }
  return d;
}

// driving effort between two hubs in 'interstate miles' (slow roads count extra), for time estimates
const COST_CACHE = new Map<string, number>();
export function hubCost(a: string, b: string): number {
  if (a === b) return 0;
  const k = a < b ? a + b : b + a;
  let d = COST_CACHE.get(k);
  if (d == null) { d = chainCost(shortest(a, b)); COST_CACHE.set(k, d); }
  return d;
}

// best order to visit a set of hubs starting from `from` (optionally ending at `end`), as a hub chain
export function bestChain(from: string, stops: string[], end?: string): string[] {
  const set = [...new Set(stops.filter(s => s !== from && s !== end))];
  let order: string[];
  if (set.length <= 7) {
    let best = Infinity; order = set;
    const perm = (rest: string[], cur: string[], cost: number, at: string) => {
      if (cost >= best) return;
      if (!rest.length) { const c = cost + (end ? hubCost(at, end) : 0); if (c < best) { best = c; order = cur.slice(); } return; }
      for (let i = 0; i < rest.length; i++) { const n = rest[i]; cur.push(n); perm(rest.filter((_, j) => j !== i), cur, cost + hubCost(at, n), n); cur.pop(); }
    };
    perm(set, [], 0, from);
  } else {
    order = []; let at = from; const left = set.slice();
    while (left.length) { left.sort((x, y) => hubCost(at, x) - hubCost(at, y)); at = left.shift()!; order.push(at); }
  }
  if (end && end !== from) order.push(end);
  const chain = [from];
  for (const h of order) { const seg = shortest(chain[chain.length - 1], h); chain.push(...seg.slice(1)); }
  return chain;
}

// ---- the souvenir magnet board: all 50 states (Alaska and Hawaii as insets) in a 1000 x 620 box
import { geoAlbersUsa } from 'd3-geo';
const MAG_FIPS: Record<string, string> = { ...FIPS, '02': 'AK', '15': 'HI' };
const magFeatures = allStates.features.filter((f: any) => MAG_FIPS[f.id] && MAG_FIPS[f.id] !== 'DC');
const magProj = geoAlbersUsa().fitExtent([[20, 20], [980, 600]], { type: 'FeatureCollection', features: magFeatures } as any);
const magPath = geoPath(magProj);
export const MAG_STATES = magFeatures.map((f: any) => ({ st: MAG_FIPS[f.id], p: new Path2D(magPath(f) || ''), c: magPath.centroid(f), area: magPath.area(f) }));
