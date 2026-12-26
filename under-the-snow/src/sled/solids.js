// Round solid shapes for the snowmobile (art.js) and the person who rides it (body.js), built with the monsters'
// little 3D kit (monsters/art/mesh3d.js).
import { loft } from '../monsters/art/mesh3d.js';

export const unit = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// a limb: a round tube through a row of points [x, y, z, radius]
export function tube(pts, m, n = 8) {
  const rings = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const u = unit(cross(d, Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), v = cross(d, u);
    return Array.from({ length: n }, (_, k) => { const t = k / n * Math.PI * 2, c = Math.cos(t) * p[3], s = Math.sin(t) * p[3]; return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]; });
  });
  return loft(rings, () => m, { capStart: m, capEnd: m });
}
// a body made of slices along x: [x, half width, bottom, top], each a rounded box; `mat(i, j)` names the material
export function hull(sl, mat, n = 14, sq = 0.55) {
  const p = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e);
  const rings = sl.map(([x, w, z0, z1]) => Array.from({ length: n }, (_, k) => { const t = (k + 0.5) / n * Math.PI * 2; return [x, w * p(Math.cos(t), sq), (z0 + z1) / 2 + (z1 - z0) / 2 * p(Math.sin(t), sq)]; }));
  return loft(rings, mat, { capStart: mat(0, 0), capEnd: mat(sl.length - 2, 0) });
}
export function ball(c, r, m, z0 = -1, n = 10, h = 7) {
  const rings = [];
  for (let i = 0; i <= h; i++) { const s = z0 + (0.995 - z0) * i / h, rr = Math.sqrt(Math.max(0.01, 1 - s * s)) * r; rings.push(Array.from({ length: n }, (_, k) => { const t = k / n * Math.PI * 2; return [c[0] + Math.cos(t) * rr, c[1] + Math.sin(t) * rr, c[2] + s * r]; })); }
  return loft(rings, () => m, { capStart: m, capEnd: m });
}
