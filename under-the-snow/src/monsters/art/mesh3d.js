// A very small 3D drawing kit for the monsters' sprites. A monster is modelled once as solid
// shapes (a head with hinged jaws, body pieces, fins), and this turns a model into a picture from
// the game's tilted camera, for any facing, pitch and jaw angle. Nothing here runs every frame:
// the pictures are drawn large once, shrunk and kept (see sprites.js).
// It imports nothing from the game, so the models can be drawn on any canvas.
//
// Model space: x forward (towards the snout), y sideways, z up. World units are the game's.

export const VIEW_K = 0.62;      // the game's tilt (core/view.js K): how much a step away from the camera moves up the screen
export const VIEW_Z = 0.9;       // how far up the screen one unit of height is drawn
const DY = 0.823, DZ = 0.567;    // the direction to the camera: (0, VIEW_Z, VIEW_K), made length 1

// a steady random number from 0 to 1 for a pair of whole numbers (the same every time)
export function hash(i, j, s) {
  let h = (i * 374761393 + j * 668265263 + (s || 0) * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
// smooth noise from 0 to 1 over space: the same hash, blended between whole-number corners
export function noise(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let fx = x - xi, fy = y - yi, fz = z - zi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const h = (a, b, c) => hash(xi + a + (zi + c) * 57, yi + b, s);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(h(0, 0, 0), h(1, 0, 0), fx), l(h(0, 1, 0), h(1, 1, 0), fx), fy), l(l(h(0, 0, 1), h(1, 0, 1), fx), l(h(0, 1, 1), h(1, 1, 1), fx), fy), fz);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mid = v => { const c = [0, 0, 0]; for (const p of v) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } return [c[0] / v.length, c[1] / v.length, c[2] / v.length]; };
export function normalOf(v) { return unit(v.length > 3 ? cross(sub(v[2], v[0]), sub(v[3], v[1])) : cross(sub(v[1], v[0]), sub(v[2], v[0]))); }

// one face, wound so that its normal points away from `inside`
export function face(v, inside, m, extra) {
  let n = normalOf(v);
  if (dot(n, sub(mid(v), inside)) < 0) { v = v.slice().reverse(); n = [-n[0], -n[1], -n[2]]; }
  return { v, n0: n, c0: mid(v), m, ...extra };
}
// A skin stretched over a row of rings (each a closed loop of points, all with the same count).
// mat(i, j) names the material of the piece between ring i and i + 1 at place j round the ring.
export function loft(rings, mat, opts = {}) {
  const out = [], n = rings[0].length, cs = rings.map(mid);
  for (let i = 0; i < rings.length - 1; i++) {
    const inside = [(cs[i][0] + cs[i + 1][0]) / 2, (cs[i][1] + cs[i + 1][1]) / 2, (cs[i][2] + cs[i + 1][2]) / 2];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n, v = [rings[i][j], rings[i + 1][j], rings[i + 1][k], rings[i][k]];
      const m = mat(i, j);
      if (m) out.push(face(v, inside, m, { u: (i + 0.5) / (rings.length - 1), w: (j + 0.5) / n, i, j }));
    }
  }
  if (opts.capStart) out.push(face(rings[0], cs[1], opts.capStart, { u: 0, w: 0, i: -1, j: 0 }));
  if (opts.capEnd) out.push(face(rings[rings.length - 1], cs[rings.length - 2], opts.capEnd, { u: 1, w: 0, i: rings.length, j: 0 }));
  return out;
}
// a little pyramid (a tooth, a spike): base centre, tip, half-width of the base
export function spike(base, tip, r, m, sides = 3) {
  const ax = unit(sub(tip, base)), a = unit(cross(ax, Math.abs(ax[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])), b = cross(ax, a);
  const ring = [];
  for (let k = 0; k < sides; k++) { const t = k / sides * Math.PI * 2, c = Math.cos(t) * r, s = Math.sin(t) * r; ring.push([base[0] + a[0] * c + b[0] * s, base[1] + a[1] * c + b[1] * s, base[2] + a[2] * c + b[2] * s]); }
  const out = [];
  for (let k = 0; k < sides; k++) out.push(face([ring[k], ring[(k + 1) % sides], tip], base, m, { u: 0, w: k / sides, i: 0, j: k }));
  return out;
}
// move every point of some faces (a jaw swinging on its hinge, a fin put in its place)
export function moved(faces, fn) {
  return faces.map(f => { const v = f.v.map(fn); return { ...f, v, n: null }; });
}
// turn about the sideways axis through (px, pz): a positive angle lifts the front
export const pitcher = (ang, px, pz) => { const c = Math.cos(ang), s = Math.sin(ang); return p => [px + (p[0] - px) * c - (p[2] - pz) * s, p[1], pz + (p[0] - px) * s + (p[2] - pz) * c]; };
export const shifter = (dx, dy, dz, k = 1) => p => [p[0] * k + dx, p[1] * k + dy, p[2] * k + dz];

const LIGHT = unit([-0.5, -0.3, 0.82]);     // the moon: high, from the left and a little behind
// Draw faces from the game's camera. T = { yaw, pitch, px, pz } turns the whole model (pitch about
// the sideways axis through (px, pz), then yaw about the upright one). (cx, cy) is where the
// model's origin lands on the canvas and `scale` is canvas pixels to a world unit.
// It returns the box it drew inside. shade(face, light, up, toCamera) returns [r, g, b]: light is how lit the face is (0 to 1),
// up how much it faces the sky, toCamera how squarely it faces the viewer.
export function paint(ctx, faces, T, cx, cy, scale, shade) {
  const cp = Math.cos(T.pitch || 0), sp = Math.sin(T.pitch || 0), ca = Math.cos(T.yaw || 0), sa = Math.sin(T.yaw || 0);
  const px = T.px || 0, pz = T.pz || 0;
  const tf = p => {
    const x = px + (p[0] - px) * cp - (p[2] - pz) * sp, z = pz + (p[0] - px) * sp + (p[2] - pz) * cp;
    return [x * ca - p[1] * sa, x * sa + p[1] * ca, z];
  };
  const list = [];
  for (const f of faces) {
    const w = f.v.map(tf), n = normalOf(w);
    const facing = n[1] * DY + n[2] * DZ;
    if (facing <= 0.02) continue;                                    // faces away from the camera
    const c = mid(w);
    list.push({ f, w, d: c[1] * DY + c[2] * DZ, lit: Math.max(0, dot(n, LIGHT)), up: n[2], facing });
  }
  list.sort((a, b) => a.d - b.d);
  // each piece is drawn a touch larger than it is (grown from its middle), which hides the seams between pieces
  const grow = 0.55, box = [1e9, 1e9, -1e9, -1e9];
  for (const q of list) {
    const c = shade(q.f, q.lit, q.up, q.facing);
    if (!c) continue;
    ctx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
    const w = q.w, n = w.length;
    let mx = 0, my = 0;
    for (let k = 0; k < n; k++) {
      const p = w[k]; p.sx = cx + p[0] * scale; p.sy = cy + (p[1] * VIEW_K - p[2] * VIEW_Z) * scale; mx += p.sx; my += p.sy;
      if (p.sx < box[0]) box[0] = p.sx; if (p.sy < box[1]) box[1] = p.sy; if (p.sx > box[2]) box[2] = p.sx; if (p.sy > box[3]) box[3] = p.sy;
    }
    mx /= n; my /= n;
    ctx.beginPath();
    for (let k = 0; k < n; k++) {
      const p = w[k], dx = p.sx - mx, dy = p.sy - my, l = Math.hypot(dx, dy) || 1, x = p.sx + dx / l * grow, y = p.sy + dy / l * grow;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.fill();
  }
  return box;       // the part of the canvas that was drawn on: [left, top, right, bottom]
}
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const lit = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
