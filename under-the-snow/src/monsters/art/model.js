// The monsters as solid models: a head with two hinged jaws and teeth, body pieces, fins, and the
// whole animal laid out straight (the "master" that portraits are taken from). A kind of monster
// is a `spec` (its measurements and colours: leviathan-art.js, tracker-art.js); this file turns a
// spec into faces for mesh3d.js to draw. All sizes are in the game's world units.
import { hash, lit, noise, loft, mix, moved, pitcher, shifter, spike } from './mesh3d.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

// how wide and tall the head is, t = 0 at the back of the jaws to 1 at the tip of the snout
function headAt(spec, t) {
  const h = spec.head;
  const round = t > 0.84 ? Math.sqrt(Math.max(0, 1 - ((t - 0.84) / 0.165) ** 2)) : 1;      // the blunt end of the snout
  const rk = 0.2 + 0.8 * round;
  return {
    x: lerp(h.x0, h.x1, t),
    w: h.w * (1 - (1 - h.wTip) * t ** h.wPow) * rk,
    hu: h.hu * (1 - (1 - h.huTip) * t ** h.huPow) * rk,
    hl: h.hl * (1 - (1 - h.hlTip) * t) * rk
  };
}
// how finely a head is cut up: [slices along it, pieces round a jaw]. Fine for the big pictures, coarser for the game's small ones.
const DETAIL = { master: [84, 40], fine: [38, 20], game: [24, 12] };      // pieces round the outside of a jaw

// The head. jaw: 0 shut to 1 wide open. The upper jaw swings up and the lower one down on the hinge.
export function headFaces(spec, jaw, detail = 'fine') {
  const h = spec.head, faces = [], [NS, ARC] = DETAIL[detail], STATIONS = [];
  for (let i = 0; i <= NS; i++) STATIONS.push(Math.min(0.995, 1 - (1 - i / NS) ** 1.25));
  const upper = [], lower = [];
  for (const t of STATIONS) {
    const s = headAt(spec, t), u = [], l = [];
    for (let k = 0; k <= ARC; k++) {
      const th = Math.PI * k / ARC, y = -s.w * Math.cos(th), z = Math.sin(th) ** h.box;
      u.push([s.x, y, s.hu * z]);
      l.push([lerp(h.x0, s.x, h.lowerLen), y * h.lowerW, -s.hl * z]);
    }
    for (const fy of [0.62, 0, -0.62]) {                                   // the roof and the floor of the mouth
      u.push([s.x, s.w * fy, s.hu * 0.3 * (1 - fy * fy)]);
      l.push([lerp(h.x0, s.x, h.lowerLen), s.w * h.lowerW * fy, -s.hl * 0.25 * (1 - fy * fy)]);
    }
    upper.push(u); lower.push(l);
  }
  const eyeI = STATIONS.findIndex(t => t >= h.eye);
  const matU = (i, j) => j < ARC ? ((i === eyeI) && (j === Math.round(ARC * 0.16) || j === ARC - 1 - Math.round(ARC * 0.16)) ? 'eye' : 'skin') : j === ARC || j === ARC + 3 ? 'gum' : 'mouth';
  const matL = (i, j) => j < ARC ? 'pale' : j === ARC || j === ARC + 3 ? 'gum' : (j === ARC + 1 || j === ARC + 2) && i < NS * 0.62 ? 'tongue' : 'mouth';
  let up = loft(upper, matU, { capStart: 'mouth' }), lo = loft(lower, matL, { capStart: 'mouth' });
  // teeth along both rims and across the front
  const T = spec.teeth;
  for (let n = 0; n < T.n; n++) {
    const t = lerp(T.from, 0.9, n / (T.n - 1)), s = headAt(spec, t), big = 0.65 + 0.35 * Math.sin(n / (T.n - 1) * Math.PI);
    for (const sd of [-1, 1]) {
      const y = sd * s.w * 0.84;
      up.push(...spike([s.x, y, s.hu * 0.06], [s.x + T.rake, y * 0.97, -T.len * big], T.r, 'tooth'));
      const tl = lerp(T.from, 0.9, (n + 0.5) / (T.n - 1)), sl = headAt(spec, Math.min(0.9, tl)), xl = lerp(h.x0, sl.x, h.lowerLen);
      lo.push(...spike([xl, sd * sl.w * h.lowerW * 0.8, -sl.hl * 0.05], [xl + T.rake * 0.5, sd * sl.w * h.lowerW * 0.78, T.lowerLen * big], T.r * 0.8, 'tooth'));
    }
  }
  const tip = headAt(spec, 0.93);
  for (const fy of [-0.5, 0, 0.5]) up.push(...spike([tip.x + 0.3, tip.w * fy, 0.4], [tip.x + T.rake + 0.6, tip.w * fy, -T.len * 0.8], T.r, 'tooth'));
  const open = clamp(jaw, 0, 1);
  up = moved(up, pitcher(open * spec.jaw.up, h.hinge, 0));
  lo = moved(lo, pitcher(-open * spec.jaw.down, h.hinge, 0));
  // the neck the jaws hang on
  const nk = [], N = spec.neck;
  const NN = detail === 'master' ? 20 : 8, NKR = detail === 'master' ? 48 : 22;
  for (let i = 0; i <= NN; i++) {
    const t = i / NN, x = lerp(N.x0, N.x1, t), w = lerp(N.w0, N.w1, t) * (i === 0 ? 0.7 : 1), ring = [];
    const top = lerp(N.top0, N.top1, t) * (i === 0 ? 0.7 : 1), bot = lerp(N.bot0, N.bot1, t) * (i === 0 ? 0.7 : 1);
    const zc = (top + bot) / 2, zh = (top - bot) / 2;
    for (let k = 0; k < NKR; k++) { const a = k / NKR * Math.PI * 2; ring.push([x, w * Math.cos(a), zc + zh * Math.sin(a)]); }
    nk.push(ring);
  }
  faces.push(...loft(nk, () => 'hide', { capStart: 'hide', capEnd: 'mouth' }), ...lo, ...up);
  return faces;
}

// one piece of the body: a rounded lump, a little flat underneath, lying along x
export function segFaces(spec) {
  const rings = [], S = spec.seg, n = 20;
  for (let i = 0; i <= n; i++) {
    const a = lerp(0.12, Math.PI - 0.12, i / n), r = Math.sin(a), ring = [];
    for (let k = 0; k < 20; k++) { const b = k / 20 * Math.PI * 2, z = Math.sin(b); ring.push([-Math.cos(a) * S.len, r * Math.cos(b), r * (z > 0 ? S.top : S.belly) * z]); }
    rings.push(ring);
  }
  return loft(rings, () => 'hide', { capStart: 'hide', capEnd: 'hide' });
}

// A back fin, standing on z = 0, swept back. Its outline comes from the spec (front and back edge
// at each height); it is a thin blade, thickest low down in the middle.
export function finFaces(spec, fin = spec.fin) {
  const rings = [], n = 16;
  for (let i = 0; i <= n; i++) {
    const s = Math.min(0.985, i / n), xf = fin.front(s), xb = fin.back(s), xc = (xf + xb) / 2, hl = (xf - xb) / 2;
    const th = fin.thick * (1 - s) ** 0.6 + 0.12, ring = [];
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; ring.push([xc + hl * Math.cos(a), th * Math.sin(a), s * fin.H]); }
    rings.push(ring);
  }
  return loft(rings, (i, j) => (i >= n - 2 || j === 0 || j === 9) ? 'finEdge' : 'fin', { capEnd: 'finEdge' });
}

// The whole animal laid out straight, for the big picture: head, a long tapering body, the row of
// back fins, a tail.
export function wholeFaces(spec, jaw, fine = 1) {
  const B = spec.body, faces = [], rings = [];
  const n = Math.round(110 * fine), x0 = spec.neck.x0 + 3, NR = Math.round(24 * fine), len = B.len;
  const rAt = t => { let r = B.r[0]; for (let i = 1; i < B.r.length; i++) { const a = (i - 1) / (B.r.length - 1), b = i / (B.r.length - 1); if (t >= a) r = lerp(B.r[i - 1], B.r[i], clamp((t - a) / (b - a), 0, 1)); } return r; };
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = x0 - t * len, r = rAt(t) * (i === n ? 0.4 : 1), ring = [];
    for (let k = 0; k < NR; k++) { const b = k / NR * Math.PI * 2, z = Math.sin(b); ring.push([x, r * Math.cos(b) + B.sway * Math.sin(t * 4.2), 2 + r * (z > 0 ? spec.seg.top : spec.seg.belly) * z]); }
    rings.push(ring);
  }
  faces.push(...loft(rings, () => 'hide', { capEnd: 'hide' }));
  for (const [t, k, side] of B.fins) {
    const x = x0 - t * len, r = rAt(t);
    faces.push(...moved(finFaces(spec), shifter(x, (side || 0) * r * 0.5 + B.sway * Math.sin(t * 4.2), 2 + r * spec.seg.top * 0.9, k)));
  }
  // the tail: one tall fin and a small one under it
  const tx = x0 - len + 4;
  const ty = B.sway * Math.sin(4.2);
  faces.push(...moved(finFaces(spec), shifter(tx, ty, 2, 0.75)));
  faces.push(...moved(finFaces(spec), p => [p[0] * 0.55 + tx, p[1] * 0.55 + ty, 2 - p[2] * 0.45]));
  faces.push(...headFaces(spec, jaw, fine > 1 ? 'master' : 'fine'));
  return faces;
}

// The colours. One function for every model of a kind, so the head, the body and the fins match.
// Markings come from smooth noise over the model's own space, so they have soft, natural edges:
// snow lying where the skin faces the sky, frost lower down, and thin pale scars.
export function shader(spec, seed = 1) {
  const P = spec.pal, D = P.detail || 1;
  return (f, light, up, facing) => {
    const n0 = f.n0, top = n0[2], c0 = f.c0, x = c0[0] * D, y = c0[1] * D, z = c0[2] * D;
    // (the noise at a face never changes, so it is worked out once and kept on the face)
    const nz = f.nz || (f.nz = [noise(x * 0.11, y * 0.11, z * 0.11, seed), noise(x * 0.5, y * 0.5, z * 0.5, seed + 3), Math.abs(noise(x * 0.16 + 9, y * 0.5, z * 0.5, seed + 5) - 0.5)]);
    const big = nz[0], fine = nz[1];
    const grain = 0.9 + 0.2 * (0.6 * big + 0.4 * fine);
    let c, amb = P.amb, dif = P.dif, sheen = P.sheen;
    switch (f.m) {
      case 'hide': case 'skin': {
        // dark along the back, lighter down the flanks, pale underneath
        c = top > 0.15 ? mix(P.flank, P.back, clamp((top - 0.15) / 0.55, 0, 1)) : top > -0.5 ? P.flank : P.belly;
        if (f.m === 'hide' && top < -0.15 && top > -0.5) c = mix(P.flank, P.belly, (-top - 0.15) / 0.35);
        // old scars: thin lines where a band of noise crosses its middle
        const sc = nz[2];
        if (sc < P.scar && top > -0.4) c = mix(c, P.scarCol, 0.6 * (1 - sc / P.scar));
        // snow that has stuck to its back, frost at its edges
        const sn = top + (big - 0.5) * P.snowPatch + (fine - 0.5) * 0.1 - P.snowFrom;
        if (sn > 0) { const k = clamp(sn * 3.2, 0, 1); c = mix(mix(c, P.snowShade, Math.min(1, k * 2.5)), P.snowCol, k); sheen *= 1 - 0.8 * k; amb += (0.74 - amb) * k; dif += (0.3 - dif) * k; }
        else if (sn > -P.frost) c = mix(c, P.frostCol, 0.4 * (1 + sn / P.frost) ** 2);
        break;
      }
      case 'pale': c = mix(P.belly, P.bellyDark, clamp(0.25 + (big - 0.5) * 1.1 + Math.abs(y) * 0.02, 0, 1)); break;
      case 'gum': c = P.gum; break;
      case 'mouth': c = P.mouth; amb = 0.75; dif = 0.3; sheen = 0; break;
      case 'tongue': c = P.tongue; amb = 0.7; dif = 0.35; sheen = 0; break;
      case 'tooth': c = P.tooth; amb = 0.78; dif = 0.3; sheen = 0; break;
      case 'eye': c = P.eye; amb = 1; dif = 0; sheen = 0; break;
      case 'fin': c = mix(P.back, P.flank, clamp(0.15 + f.u * 0.5 + (fine - 0.5) * 0.5, 0, 1)); break;
      case 'finEdge': c = mix(P.flank, P.frostCol, 0.65); break;
      default: c = P.flank;
    }
    const k = (amb + dif * light) * (f.m === 'tooth' || f.m === 'eye' ? 1 : grain);
    const out = lit(c, k), s = sheen * Math.max(0, up) ** 2 * (0.4 + 0.6 * light);
    return [out[0] + P.moon[0] * s, out[1] + P.moon[1] * s, out[2] + P.moon[2] * s];
  };
}
