// YOU, as a jointed solid body: for sitting on the snowmobile and for coming off it. A pose is a handful of angles; the
// joints follow from them, so one body does every pose at one size (the size of the figure that walks, party/figure.js).
// fallPose() is the whole fall as key poses: over the handlebars, through the air with your arms out, down on a shoulder,
// rolling and sliding, face down, up on hands and knees, a shake of the head, one knee, standing.
// Model space: x forward, y to the side, z up; the ground under the hips is the origin.
import { moved } from '../monsters/art/mesh3d.js';
import { ball, tube, unit } from './solids.js';

const THIGH = 6.5, SHIN = 6, UPPER = 4.5, FORE = 4.4, SPINE = 8.4, HIP = 1.9, SHO = 3.5;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// a frame { f, l, u }: which way forward, sideways and up along the back point, after tipping forward by `pitch` and rolling about the back by `twist`
function frame(pitch, twist, side = 0) {
  const u = [Math.sin(pitch), 0, Math.cos(pitch)], f0 = [Math.cos(pitch), 0, -Math.sin(pitch)], c = Math.cos(twist), s = Math.sin(twist);
  const f = [f0[0] * c, s, f0[2] * c], l = [-f0[0] * s, c, -f0[2] * s], cs = Math.cos(side), sn = Math.sin(side);
  return { f: add([f[0] * cs, f[1] * cs, f[2] * cs], l, sn), l: add([l[0] * cs, l[1] * cs, l[2] * cs], f, -sn), u };
}
const out = (F, o, v) => [0, 1, 2].map(i => o[i] + F.f[i] * v[0] + F.l[i] * v[1] + F.u[i] * v[2]);
const way = (swing, spread, side) => [Math.sin(swing) * Math.cos(spread), side * Math.sin(spread), -Math.cos(swing) * Math.cos(spread)];
// where the joint between two bones goes, given both ends and the way it bends
function bent(a, b, l1, l2, pole) {
  const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], d = Math.min(Math.hypot(...v), l1 + l2 - 0.01), n = unit(v), k = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - k * k));
  const dot = pole[0] * n[0] + pole[1] * n[1] + pole[2] * n[2], q = unit(add(pole, n, -dot));
  return add(add(a, n, k), q, h);
}
// joints -> solid shapes. J: hip, F (hips' frame), C (chest's frame), H (head's frame), arms and legs as [root, joint, end]
function skin(J) {
  const f = [], chest = add(J.hip, J.F.u, SPINE * 0.5), neck = add(chest, J.C.u, SPINE * 0.5), P = (p, r) => [...p, r];
  const legs = J.legs.map(([a, k, b]) => [...tube([P(a, 2.05), P(mid(a, k), 1.95), P(k, 1.7), P(add(k, unit(add(k, a, -1)), 0.8), 1.2)], 'legs', 8), ...tube([P(add(k, unit(add(k, b, -1)), 0.8), 1.2), P(k, 1.7), P(mid(k, b, 0.6), 1.5)], 'legs', 8)]);
  for (const q of legs) f.push(...q);
  J.legs.forEach(([, k, b], i) => { const toe = add(b, J.toes[i], 2.5), up = mid(k, b, 0.52); f.push(...tube([P(up, 1.75), P(b, 1.75)], 'boots', 7), ...tube([P(add(b, J.toes[i], -0.7), 1.5), P(toe, 1.35)], 'boots', 7)); });
  // the coat: a hem that flares over the hips, the chest, the shoulders
  f.push(...tube([P(add(J.hip, J.F.u, -2.3), 3.9), P(add(J.hip, J.F.u, 0.6), 3.75), P(chest, 3.6), P(add(chest, J.C.u, SPINE * 0.3), 3.55), P(add(neck, J.C.u, 0.2), 2.1)], 'coat', 12));
  for (const [a, e, h] of J.arms) f.push(...tube([P(add(a, J.C.u, 0.1), 1.75), P(mid(a, e), 1.65), P(e, 1.5)], 'coat', 8), ...tube([P(add(e, unit(add(e, h, -1)), 0.7), 1), P(e, 1.5), P(mid(e, h, 0.85), 1.25)], 'coat', 8), ...moved(ball([0, 0, 0], 1.5, 'gloves', -0.98, 7, 4), p => add(h, p)));
  const back = add(chest, J.C.f, -3.7);
  f.push(...tube([P(add(back, J.C.u, -2.8), 1.9), P(back, 2.5), P(add(back, J.C.u, 3.3), 1.8)], 'pack', 9));
  f.push(...tube([P(add(neck, J.C.u, -0.7), 2.5), P(add(neck, J.C.u, 1), 2.3)], 'scarf', 9));
  if (J.tail) { const r = add(add(neck, J.C.f, -2), J.C.l, 1); f.push(...tube([P(r, 0.9), P(add(r, J.tail, 0.5), 0.95), P(add(add(r, J.tail), [0, 0, 1], J.flap || 0), 0.8)], 'scarf', 5)); }
  const head = add(neck, J.H.u, 3.7), at = v => out(J.H, head, v);
  f.push(...moved(ball([0, 0, 0], 2.95, 'skin', -0.95, 11, 7), at), ...moved(ball([-0.25, 0, 0.5], 3.3, 'hat', 0, 11, 5), at), ...moved(ball([-0.3, 0, 4.1], 1.1, 'bob', -0.9, 7, 4), at));
  return f;
}
// sitting on the machine: hands on the bars, feet on the boards
// `behind`: someone sitting behind you, holding on round your middle, knees either side
export function riderFaces(behind) {
  if (behind) {
    const hip = [-18.2, 0, 14.6], F = frame(0.24, 0), C = frame(0.4, 0), H = frame(0.1, 0, 0.5), top = add(add(hip, F.u, SPINE * 0.5), C.u, SPINE * 0.4), arms = [], legs = [], toes = [];
    for (const s of [-1, 1]) {
      const a = add(top, C.l, s * SHO), h = [-10.2, s * 3.6, 17.6]; arms.push([a, bent(a, h, UPPER, FORE, [-0.2, s, -0.5]), h]);
      const r = add(hip, F.l, s * HIP), b = [-11.5, s * 7.2, 7.4]; legs.push([r, bent(r, b, THIGH, SHIN, [1, s * 0.6, 0.8]), b]); toes.push([1, 0, 0]);
    }
    return skin({ hip, F, C, H, arms, legs, toes });
  }
  const hip = [-9.2, 0, 14.4], F = frame(0.3, 0), C = frame(0.52, 0), H = frame(0.16, 0), top = add(add(hip, F.u, SPINE * 0.5), C.u, SPINE * 0.4), arms = [], legs = [], toes = [];
  for (const s of [-1, 1]) {
    const a = add(top, C.l, s * SHO), h = [-0.9, s * 5.9, 17.4]; arms.push([a, bent(a, h, UPPER, FORE, [-0.4, s, -0.8]), h]);
    const r = add(hip, F.l, s * HIP), b = [-2.4, s * 6.9, 7.4]; legs.push([r, bent(r, b, THIGH, SHIN, [1, s * 0.5, 0.8]), b]); toes.push([1, 0, 0]);
  }
  return skin({ hip, F, C, H, arms, legs, toes, tail: [-4.5, 0, -1.6] });
}
// a pose in the open: { pitch, twist, bend, nod, turn, arms: [[swing, spread, elbow] x2], legs: [[swing, spread, knee] x2] }, set down so its lowest point is on the ground
export function bodyFaces(q) {
  const hip = [0, 0, 0], F = frame(q.pitch, q.twist), C = frame(q.pitch + q.bend, q.twist), H = frame(q.pitch + q.bend + q.nod, q.twist, q.turn), top = add(add(hip, F.u, SPINE * 0.5), C.u, SPINE * 0.4), arms = [], legs = [], toes = [];
  [-1, 1].forEach((s, i) => {
    const [w, o, e] = q.arms[i], a = add(top, C.l, s * SHO), j = out(C, a, way(w, o, s).map(v => v * UPPER)), h = out(C, j, way(w + e, o * 0.5, s).map(v => v * FORE)); arms.push([a, j, h]);
    const [lw, lo, lk] = q.legs[i], r = add(hip, F.l, s * HIP), k = out(F, r, way(lw, lo, s).map(v => v * THIGH)), b = out(F, k, way(lw - lk, lo * 0.7, s).map(v => v * SHIN)); legs.push([r, k, b]);
    const t = way(lw - lk + 1.45, 0, s); toes.push([0, 1, 2].map(i2 => F.f[i2] * t[0] + F.l[i2] * t[1] + F.u[i2] * t[2]));
  });
  const f = skin({ hip, F, C, H, arms, legs, toes, tail: q.tail, flap: q.flap });
  let low = 1e9; for (const g of f) for (const v of g.v) if (v[2] < low) low = v[2];
  return moved(f, p => [p[0], p[1], p[2] - low]);
}
// ---- the fall ---- each key: [seconds, pitch, twist, height, bend, nod, turn, arm, arm, leg, leg] (an arm or a leg: swing, spread, joint)
const R = 6.283;
const START = [
  [0, 0.35, 0, 6, 0.2, -0.3, 0, [1.1, 0.4, 0.3], [1.1, 0.4, 0.3], [1.1, 0.5, 1.2], [1.1, 0.5, 1.2]],
  [0.08, 0.8, 0.03, 11, 0.15, -0.5, 0, [1.9, 0.4, 0.1], [1.8, 0.5, 0.3], [0.6, 0.4, 1.1], [0.35, 0.35, 0.9]],
  [0.2, 1.36, 0.1, 21, -0.18, -0.55, 0.1, [2.75, 0.6, 0.1], [2.35, 0.95, 0.35], [-0.25, 0.25, 0.45], [0.3, 0.4, 1.05]],
  [0.33, 1.72, 0.35, 15, -0.1, -0.35, 0.15, [2.2, 0.55, 0.5], [2.65, 0.8, 0.2], [0.15, 0.4, 0.95], [-0.35, 0.3, 0.3]]
];
const RISE = [
  [0.95, 1.57, 0, 0, 0, 0, 0.5, [2.5, 0.75, 0.5], [1.9, 0.9, 0.9], [0.08, 0.3, 0.2], [0.35, 0.45, 0.7]],
  [1.04, 1.5, 0, 0, -0.18, -0.35, 0.2, [1.35, 0.7, 1.2], [1.3, 0.7, 1.3], [0.4, 0.3, 0.7], [0.6, 0.4, 1]],
  [1.15, 1.42, 0, 0, 0.05, 0.05, 0, [1.35, 0.3, 0.7], [1.2, 0.35, 0.85], [1.5, 0.15, 1.55], [1.35, 0.15, 1.5]],
  [1.21, 1.4, 0.05, 0, 0.1, 0.1, 0.6, [1.35, 0.3, 0.7], [1.2, 0.35, 0.85], [1.5, 0.15, 1.55], [1.35, 0.15, 1.5]],
  [1.27, 1.36, -0.05, 0, 0.05, 0, -0.6, [1.35, 0.3, 0.7], [1.2, 0.35, 0.8], [1.55, 0.15, 1.55], [1.3, 0.15, 1.5]],
  [1.37, 0.55, 0, 0, 0.25, -0.1, 0, [0.6, 0.25, 0.8], [0.9, 0.2, 0.4], [1.75, 0.15, 1.35], [0.5, 0.12, 1.75]],
  [1.5, 0, 0, 0, 0, 0, 0, [0.05, 0.16, 0.15], [0.05, 0.16, 0.15], [0.02, 0.06, 0.02], [-0.02, 0.06, 0.02]]
];
const FALLS = [
  // down on a shoulder, over sideways like a log, sliding
  [[0.46, 1.95, 0.95, 0, 0.15, 0.45, 0, [2.3, 0.7, 1.2], [1.1, 1.0, 0.6], [-0.55, 0.3, 0.5], [-0.1, 0.5, 1.2]],
    [0.57, 1.68, 2.3, 0.5, 0.2, 0.3, 0.2, [1.5, 1.1, 0.5], [2.2, 0.6, 1.1], [0.5, 0.5, 1.0], [0.1, 0.3, 0.5]],
    [0.7, 1.55, 4.1, 0.8, -0.08, -0.1, -0.2, [2.4, 1.0, 0.2], [0.6, 1.1, 0.5], [0.05, 0.5, 0.4], [0.65, 0.4, 1.2]],
    [0.84, 1.57, 5.75, 0, 0, 0.1, 0.2, [2.7, 0.7, 0.3], [1.5, 1.0, 0.8], [0.2, 0.35, 0.6], [0.1, 0.5, 0.5]]],
  // down on a shoulder and right over it, on to the back, up with what is left of the speed and flat on the front
  [[0.46, 2.2, 0.55, 0, 0.35, 0.6, 0, [2.2, 0.6, 1.2], [1.2, 0.9, 0.8], [0.1, 0.3, 0.6], [0.5, 0.45, 1.2]],
    [0.57, 3.35, 0.75, 0, 0.7, 0.5, 0, [1.4, 0.7, 1.2], [0.9, 0.9, 0.9], [1.2, 0.35, 1.2], [0.8, 0.5, 1.5]],
    [0.69, 4.75, 0.4, 0, 0.45, 0.3, 0.2, [1.1, 1.1, 0.4], [1.9, 1.1, 0.4], [1.3, 0.4, 0.8], [1.0, 0.5, 1.4]],
    [0.8, 6.25, 0.1, 0.6, 0.45, 0.2, 0, [1.7, 0.7, 0.4], [1.3, 0.9, 0.5], [1.5, 0.4, 1.9], [1.2, 0.4, 1.8]],
    [0.88, 7.3, 0, 0.8, 0.05, -0.3, 0, [2.3, 0.7, 0.3], [2.0, 0.9, 0.5], [0.5, 0.35, 0.9], [0.3, 0.4, 0.7]]]
];
const KEYS = FALLS.map((m, i) => { const whole = i ? [1.0, 0] : [0, 1]; return [...START, ...m, ...RISE.map(k => { const q = k.slice(); q[1] += whole[0] * R; q[2] += whole[1] * R; return q; })].map(k => k.flat()); });
// the pose `t` seconds into fall number `kind`; `side` 1 or -1 picks the shoulder
export function fallPose(kind, side, t) {
  const K = KEYS[kind % KEYS.length], n = K.length; let i = 0; while (i < n - 2 && t > K[i + 1][0]) i++;
  const a = K[i], b = K[i + 1], h = b[0] - a[0], x = Math.min(1, Math.max(0, (t - a[0]) / h)), v = [];
  for (let j = 1; j < a.length; j++) {
    const p = K[i - 1], q = K[i + 2], ma = p ? (b[j] - p[j]) / (b[0] - p[0]) : (b[j] - a[j]) / h, mb = q ? (q[j] - a[j]) / (q[0] - a[0]) : 0, x2 = x * x, x3 = x2 * x;
    v.push((2 * x3 - 3 * x2 + 1) * a[j] + (x3 - 2 * x2 + x) * h * ma + (3 * x2 - 2 * x3) * b[j] + (x3 - x2) * h * mb);
  }
  let arms = [v.slice(6, 9), v.slice(9, 12)], legs = [v.slice(12, 15), v.slice(15, 18)]; if (side < 0) { arms.reverse(); legs.reverse(); }
  const loose = Math.max(0, 1 - t / 1.0);
  return { pitch: v[0], twist: v[1] * side, h: Math.max(0, v[2]), bend: v[3], nod: v[4], turn: v[5] * side, arms, legs, tail: [-2.6 - 3 * loose, Math.sin(t * 21) * 1.2 * loose, -1.6 + loose], flap: Math.sin(t * 25) * loose };
}
