// How a monster is drawn in the game, from its model (model.js) and its pictures (sprites.js).
// One set of code draws both kinds; what differs is in a `cfg` (leviathan-art.js, tracker-art.js).
//
// Under the snow you see the snow it heaves up (the low caps from leviathan.js, kept as they
// were), cracked along its spine, with real fins cutting through and its head breaking the
// surface as far as its mood says. Out of the snow (a lunge, a catch, dragging someone off) you
// see the animal itself: the head with its jaws on their hinge, the body following in an arc.
//
// Nothing here changes what a monster does. It keeps a little state of its own on the monster
// (m.art: how far the head is out, its pitch, how wide the jaws are), eased every frame so that
// nothing pops from one state to the next.
import { puff } from '../../core/fx.js';
import { G } from '../../core/state.js';
import { clamp } from '../../core/util.js';
import { K, Y, ctx } from '../../core/view.js';
import { HAUL_TIME } from '../../party/losses.js';
import { capTop, dome } from '../leviathan.js';
import { VIEW_Z, face, hash, moved, paint, shifter } from './mesh3d.js';
import { finFaces, headFaces, segFaces, shader, wholeFaces } from './model.js';
import { PX, ask, blit, pump, render, sprite } from './sprites.js';

export const YAWS = 24;            // facings a picture is kept for
export const PITCH_STEP = 0.15;    // radians between kept pitches
export const JAW_STEP = 0.2;       // between kept jaw openings (0 shut, 1 wide)
export const PUMP_EVERY = 4;       // during a mission a picture that is still wanted is made every this many frames (most are made before, see index.js)
let pumpN = 0, pumpAt = 0;
const TAU = Math.PI * 2;
const yawOf = a => ((Math.round(a / TAU * YAWS) % YAWS) + YAWS) % YAWS;
let pumped = -1;                   // the game time pictures were last made at (once a frame, whoever asks)

// Who a monster has in its jaws, if anyone (party/losses.js): someone it has seized and you can
// still save (G.seize), or someone it is dragging away for good (G.haul). `out` falls to 0 as it
// goes under with them; `from` is the point it pulls them away from.
export function held(m) {
  const s = G.seize, h = G.haul;
  if (s && s.b === m) return { f: s.f, t: s.t, out: 1, from: G.player };
  if (h && h.b === m) return { f: h.f, t: 3 + h.t, out: clamp((HAUL_TIME - h.t) / 0.45, 0, 1), from: { x: m.x - h.ux * 200, y: m.y - h.uy * 200 } };
  return null;
}

export function makeArt(cfg, old) {
  const spec = cfg.spec, id = spec.id, shade = shader(spec, cfg.seed || 1);
  const reach = Math.max(-spec.neck.x0, spec.head.x1) + 4;
  const HW = reach * 2, HAX = reach, HAY = reach + 6, HH = HAY + reach * K + spec.head.hl + 6;
  const R0 = cfg.seg0, SL = spec.seg.len * R0 + 2;
  const F = spec.fin, FR = Math.max(Math.abs(F.front(0)), Math.abs(F.back(0)), Math.abs(F.back(1))) + 3, FAY = F.H * VIEW_Z + 3;
  const segModel = () => moved(segFaces(spec), shifter(0, 0, 0, R0));

  // ----- the pictures -----
  const headKey = (yi, pi, ji) => `${id}h${yi}_${pi}_${ji}`;
  const headModels = [];            // the head's faces at each kept jaw opening, made once
  const headModel = ji => headModels[ji] || (headModels[ji] = headFaces(spec, ji * JAW_STEP, 'game'));
  const makeHead = (yi, pi, ji) => () => render(HW, HH, HAX, HAY, (c, cx, cy, sc) =>
    paint(c, headModel(ji), { yaw: yi * TAU / YAWS, pitch: pi * PITCH_STEP, px: spec.head.hinge, pz: 0 }, cx, cy, sc, shade));
  const headIdx = (pitch, jaw) => [Math.round(clamp(pitch, -0.75, 1.65) / PITCH_STEP), Math.round(clamp(jaw, 0, 1) / JAW_STEP)];
  // the head in the air, k = 0 as it leaves the snow to 1 as it goes back in: nose up, tipping over; jaws wide, then snapping shut
  // (in steps: the leap is over in a fifth of a second, and each step is a picture to keep)
  const leapPitch = k => Math.round((0.62 - 1.2 * k) / 0.3) * 0.3, leapJaw = k => k < 0.68 ? 1 : k < 0.86 ? 0.6 : 0.2;
  function headSprite(yaw, pitch, jaw) {
    const yi = yawOf(yaw), [pi, ji] = headIdx(pitch, jaw);
    // (a picture not made yet is stood in for by the plain one only when it is nearly the same pose)
    return sprite(headKey(yi, pi, ji), makeHead(yi, pi, ji), Math.abs(pi - 1) <= 3 ? headKey(yi, 1, 1) : null);
  }
  const segSprite = yaw => { const yi = yawOf(yaw); return sprite(`${id}s${yi}`, () => render(SL * 2, SL * (1 + K) + 4, SL, SL + 2, (c, cx, cy, sc) => paint(c, segModel(), { yaw: yi * TAU / YAWS }, cx, cy, sc, shade))); };
  const finSprite = yaw => { const yi = yawOf(yaw); return sprite(`${id}f${yi}`, () => render(FR * 2, FAY + FR * K + 2, FR, FAY, (c, cx, cy, sc) => paint(c, finFaces(spec), { yaw: yi * TAU / YAWS }, cx, cy, sc, shade))); };
  const catchPitch = jaw => Math.PI / 2 - (spec.jaw.up - spec.jaw.down) / 2 * jaw;      // upright, leaning so the open jaws are even either side
  // Ask for the pictures a mission is sure to need, so they are made a few at a time before they're wanted.
  let warmed = false;
  function prewarm() {
    if (warmed) return; warmed = true;
    for (let yi = 0; yi < YAWS; yi++) {
      ask(headKey(yi, 1, 1), makeHead(yi, 1, 1));
      ask(`${id}f${yi}`, () => render(FR * 2, FAY + FR * K + 2, FR, FAY, (c, cx, cy, sc) => paint(c, finFaces(spec), { yaw: yi * TAU / YAWS }, cx, cy, sc, shade)));
    }
    // the catch: upright, facing left or right, at each jaw opening
    for (const yi of [0, YAWS / 2]) for (let ji = 0; ji <= 5; ji++) { const pi = Math.round(catchPitch(ji * JAW_STEP) / PITCH_STEP); ask(headKey(yi, pi, ji), makeHead(yi, pi, ji)); }
    // the leap, every way it can face (asked for last: it isn't needed for a while)
    for (let yi = 0; yi < YAWS; yi++) { for (let k = 0; k <= 1.001; k += 0.04) { const [pi, ji] = headIdx(leapPitch(k), leapJaw(k)); ask(headKey(yi, pi, ji), makeHead(yi, pi, ji)); } ask(headKey(yi, -4, 1), makeHead(yi, -4, 1)); ask(headKey(yi, 4, 5), makeHead(yi, 4, 5)); }
  }
  // a point of the head model, on the screen, for a head whose origin is at (ox, gy) on the screen
  function headPoint(p, yaw, pitch, ox, gy) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), hx = spec.head.hinge;
    const x = hx + (p[0] - hx) * cp - p[2] * sp, z = (p[0] - hx) * sp + p[2] * cp;
    return [ox + x * Math.cos(yaw) - p[1] * Math.sin(yaw), gy + (x * Math.sin(yaw) + p[1] * Math.cos(yaw)) * K - z * VIEW_Z];
  }

  // ----- its own eased state, and the shape of this frame -----
  function shape(m) {
    prewarm();
    const sh = old.shape(m);
    const A = m.art || (m.art = { t: G.t, e: 0, pitch: 0.15, jaw: 0, face: m.a, steam: [], breath: 0 });
    const dt = clamp(G.t - A.t, 0, 0.1); A.t = G.t; A.dt = dt;
    const leap = cfg.leap(m, sh);
    const want = cfg.pose(m, sh, A);
    // the catch that ends a run is drawn by drawCatch: the one that made it is under the snow meanwhile
    if (G.jaws && Math.hypot(G.jaws.x - m.x, G.jaws.y - m.y) < 70) { want.e = 0; A.e = Math.min(A.e, 0.2); }
    A.e += (want.e - A.e) * Math.min(1, dt * (want.e > A.e ? 8 : 5));
    A.pitch += (want.pitch - A.pitch) * Math.min(1, dt * 8);
    A.jaw += (want.jaw - A.jaw) * Math.min(1, dt * 12);
    // the body swims: a wave runs down it from the head, bigger the faster it goes
    const ps = sh.parts, amp = cfg.wave * clamp((m.sp || 0) / 100, 0, 1.3);
    for (let i = 0; i < ps.length; i++) {
      const s = ps[i], nx = ps[Math.min(i + 1, ps.length - 1)], pv = ps[Math.max(i - 1, 0)];
      s.dir = s.head ? m.a : Math.atan2(nx.y - pv.y, nx.x - pv.x);
    }
    for (const s of ps) if (!s.head) { const w = Math.sin(m.wob * 0.5 - s.i * 0.95) * amp * Math.min(1, s.i / 2); s.x -= Math.sin(s.dir) * w; s.y += Math.cos(s.dir) * w; }
    if (sh.out) {
      // in the air its body is one piece: put a part between every two
      const more = [];
      for (let i = 0; i < ps.length; i++) {
        more.push(ps[i]);
        const n = ps[i + 1];
        if (n) for (const t of [0.5]) more.push({ x: ps[i].x + (n.x - ps[i].x) * t, y: ps[i].y + (n.y - ps[i].y) * t, r: ps[i].r + (n.r - ps[i].r) * t, R: ps[i].R + (n.R - ps[i].R) * t, h: ps[i].h, z: ps[i].z + (n.z - ps[i].z) * t, dir: ps[i].dir, i: ps[i].i - t, between: true });
      }
      sh.parts = more;
    }
    // breaking the surface throws snow up (once each way)
    if (leap && leap.k > 0 && !A.burst) { A.burst = true; puff(m.x, m.y, 9, 120, 0.55); }
    if (leap && leap.k >= 1 && !A.dived) { A.dived = true; puff(m.x, m.y, 12, 130, 0.6); }
    if (!leap) { A.burst = false; A.dived = false; }
    sh.A = A; sh.leap = leap; sh.want = want;
    return sh;
  }

  // ----- flat on the snow -----
  function drawFlat(m, sh) {
    if (pumped !== G.t) { pumped = G.t; const now = performance.now(), slow = now - pumpAt > 24; pumpAt = now; if (++pumpN % (slow ? PUMP_EVERY * 5 : PUMP_EVERY) === 0 && !(G.raid && G.raid.cine)) pump(0);      // (seldom on a device that is short of time: what is wanted on the screen now is made anyway)
    }
    old.drawFlat(m, sh);
    const A = sh.A, head = sh.parts[sh.parts.length - 1];
    // the broken crust it comes up through: a dark hole with cracks running out of it
    const open = sh.out ? 1 : clamp((A.e - 0.3) / 0.3, 0, 1);
    if (open > 0.02) {
      const hx = sh.out && A.hole ? A.hole.x : head.x, hy = sh.out && A.hole ? A.hole.y : head.y, R = cfg.holeR;
      ctx.fillStyle = `rgba(70,96,134,${0.5 * open})`;
      ctx.beginPath(); ctx.arc(hx, hy, R * 0.95, 0, 7); ctx.fill();
      ctx.strokeStyle = `rgba(84,112,150,${0.38 * open})`; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let k = 0; k < 7; k++) {
        const a = k * 0.9 + hash(k, 1, 3) * 0.5, r1 = R * (1.12 + hash(k, 2, 3) * 0.4), bend = (hash(k, 3, 3) - 0.5) * 0.7;
        ctx.moveTo(hx + Math.cos(a) * R * 0.9, hy + Math.sin(a) * R * 0.9);
        ctx.lineTo(hx + Math.cos(a + bend * 0.5) * (R + r1) / 2, hy + Math.sin(a + bend * 0.5) * (R + r1) / 2);
        ctx.lineTo(hx + Math.cos(a + bend) * r1, hy + Math.sin(a + bend) * r1);
      }
      ctx.stroke();
    }
    if (!sh.out) A.hole = { x: head.x, y: head.y };      // where it left the snow, for the hole while it's in the air
  }

  // ----- standing up -----
  // a fin with `v` of its height out of the snow, its foot at (x, base)
  function finUp(spr, x, base, k, v, sway) {
    const show = spr.ay * clamp(v, 0, 1);
    if (show < 1) return;
    ctx.save(); ctx.translate(x, base); ctx.rotate(sway);
    ctx.drawImage(spr.c, 0, 0, spr.c.width, show * PX, -spr.ax * k, -show * k, spr.w * k, show * k);
    // snow heaped round its foot, sliding off
    ctx.fillStyle = '#f4f8fb'; ctx.beginPath(); ctx.ellipse(0, 0.5, 4.5 * k + 1.5, 1.9, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  function fins(m, sh, s, base, air) {
    const list = cfg.fins(s, m);
    if (!list) return;
    const v = air ? 1 : cfg.finUp(m, sh), spr = finSprite(s.dir);
    for (const f of list) {
      const off = (f.side || 0) * s.r * 0.5, x = s.x - Math.sin(s.dir) * off, y = base + Math.cos(s.dir) * off * K;
      const sway = Math.sin(m.wob * 0.5 - s.i * 0.95 + 1.2) * 0.09 * clamp((m.sp || 0) / 80, 0.25, 1.2);
      if (air) { ctx.save(); ctx.translate(x, y); ctx.rotate(sway); blit(ctx, spr, 0, 0, f.k); ctx.restore(); }
      else finUp(spr, x, y, f.k, v, sway);
    }
  }
  // the head, sunk (1 - e) of the way into the hole at the ground point (gx, gy on the screen)
  function headIn(yaw, pitch, jaw, e, hx, hy, k = 1, deep = 0) {
    const spr = headSprite(yaw, pitch, jaw), R = cfg.holeR * k * 1.25, gy = Y(hy);
    const ox = hx - Math.cos(yaw) * cfg.headFwd * k, oy = Y(hy - Math.sin(yaw) * cfg.headFwd * k);
    const sink = (1 - e) * cfg.sink * k * VIEW_Z;
    ctx.save();
    ctx.beginPath(); ctx.rect(hx - 90 * k, gy - 120 * k, 180 * k, 120 * k + deep * R * K); ctx.ellipse(hx, gy, R, R * K, 0, 0, Math.PI); ctx.clip();   // only what is above the snow shows
    blit(ctx, spr, ox, oy + sink, k);
    ctx.restore();
    // broken crust heaped along the near edge of the hole: small angular chunks
    const n = 11;
    for (let pass = 0; pass < 2; pass++) {
      ctx.fillStyle = pass ? '#f7fafd' : 'rgba(96,126,164,.42)';
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const a = Math.PI * (0.04 + 0.92 * (i + hash(i, 5, 2) * 0.7) / n), r = (1.5 + hash(i, 6, 2) * 2.4) * k * (0.6 + 0.4 * e), rot = hash(i, 7, 2) * 3;
        const px = hx + Math.cos(a) * R * (0.94 + hash(i, 8, 2) * 0.14) + (pass ? 0 : 1), py = gy + Math.sin(a) * R * K * (0.94 + hash(i, 8, 2) * 0.14) + (pass ? 0 : 1.5);
        const c = Math.cos(rot), q = Math.sin(rot);
        ctx.moveTo(px + c * r, py + q * r * 0.7); ctx.lineTo(px - q * r * 0.8, py + c * r * 0.55); ctx.lineTo(px - c * r * 0.9, py - q * r * 0.65); ctx.lineTo(px + q * r * 0.6, py - c * r * 0.45); ctx.closePath();
      }
      ctx.fill();
    }
    return { ox, oy: oy + sink };
  }
  // jagged cracks in a cap of snow, along the way the body runs
  function cracks(s, top, H) {
    const dx = Math.cos(s.dir), dy = Math.sin(s.dir) * K, n = 4, i0 = Math.round(s.i * 2);
    ctx.strokeStyle = 'rgba(84,112,150,.5)'; ctx.lineWidth = 1.1; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k <= n; k++) {
      const t = k / n - 0.5, j = (hash(i0, k, 4) - 0.5) * 4.5;
      const x = s.x + dx * t * s.R * 1.5 - dy * j, y = top + H * 0.42 + dy * t * s.R * 1.2 + dx * j * 0.6;
      k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
  }

  function drawPart(m, sh, s) {
    const x = s.x, gy = Y(s.y), A = sh.A, leap = sh.leap;
    if (sh.out && !s.head) {
      // out of the snow: the animal itself. Its body is drawn in one piece (airBody); here only its fins.
      if (s.z > 1.5) { if (!s.between) fins(m, sh, s, gy - s.z * VIEW_Z - s.r * cfg.bodyK * spec.seg.top * 0.9, true); return; }
    }
    if (s.head && sh.out) {
      const k = leap.k;
      if (k < 1) {
        // the head in the air: nose up as it comes out, tipping over, jaws wide then snapping shut
        const spr = headSprite(m.a, leapPitch(k), leapJaw(k));
        blit(ctx, spr, x - Math.cos(m.a) * cfg.headFwd, Y(s.y - Math.sin(m.a) * cfg.headFwd) - s.z * VIEW_Z - cfg.airLift);
      } else {
        // it has gone back in head first: the snow closes over it
        const u = clamp((leap.u * 1.7 - 1) / 0.7, 0, 1);
        headIn(m.a, -0.6, 0.2, 0.8 * (1 - u), s.x, s.y, 1, 0.9);
        dome(x, s.y + cfg.holeR * 0.95, cfg.holeR * 1.15, 4 + 3 * u);      // the snow it throws up in front as it goes under
      }
      return;
    }
    if (s.head && held(m)) return;               // its head is drawn where it holds them (drawDrag)
    ctx.globalAlpha = 0.5 + 0.5 * Math.min(1, sh.rise);
    dome(x, s.y, s.R, s.h);
    ctx.globalAlpha = 1;
    const H = capTop(s.R, s.h), top = gy - H;
    if (sh.rise > 0.7 && !s.between) cracks(s, top, H);
    if (!s.head) { fins(m, sh, s, top + H * 0.3, false); return; }
    // snow shoved ahead of it when it's moving fast
    if (m.sp > 75 && A.e < 0.75) {
      const kk = clamp((m.sp - 75) / 60, 0, 1);
      const d = s.R * (0.72 + 0.1 * Math.sin(m.wob * 0.7));
      dome(x + Math.cos(m.a) * d, s.y + Math.sin(m.a) * d, s.R * 0.62 * cfg.bowK, s.h * 0.75 * kk);
    }
    if (A.e > 0.3) {
      const yaw = m.a, at = headIn(yaw, A.pitch, A.jaw, A.e, s.x, s.y);
      if (cfg.extras) cfg.extras(m, sh, A, yaw, at, headPoint);
    }
    if (cfg.over) cfg.over(m, sh, s, top);
  }
  // Its body in the air, as one solid piece from where it leaves the snow to where it goes back in
  // (or to its head). Drawn fresh each frame of the leap: about a hundred small faces.
  function airBody(sh) {
    const ps = sh.parts.filter(s => !s.head), faces = [], N = 10;
    let rings = [];
    const flush = () => {
      for (let i = 0; i < rings.length - 1; i++) {
        const a = rings[i], b = rings[i + 1], inside = [(a.c[0] + b.c[0]) / 2, (a.c[1] + b.c[1]) / 2, (a.c[2] + b.c[2]) / 2];
        for (let j = 0; j < N; j++) {
          const k = (j + 1) % N, bm = (j + 0.5) / N * TAU;
          const f = face([a.p[j], b.p[j], b.p[k], a.p[k]], inside, 'hide', { i: 0, j });
          f.n0 = [0, Math.cos(bm), Math.sin(bm) * 0.86];      // (less snow sticks to it in the air) f.c0 = [-a.s.i * 5, Math.cos(bm) * a.r, Math.sin(bm) * a.r];
          faces.push(f);
        }
      }
      rings = [];
    };
    ps.forEach((s, n) => {
      const up = s.z > 1.5 || (ps[n - 1] && ps[n - 1].z > 1.5) || (ps[n + 1] && ps[n + 1].z > 1.5);
      if (!up) { flush(); return; }
      const r = s.r * cfg.bodyK * (n === 0 ? 0.45 : 1), lx = -Math.sin(s.dir), ly = Math.cos(s.dir), p = [], cz = s.z + r * 0.35;
      for (let j = 0; j < N; j++) { const b = j / N * TAU, c = Math.cos(b) * r, z = Math.sin(b); p.push([s.x + lx * c, s.y + ly * c, cz + r * (z > 0 ? spec.seg.top : spec.seg.belly) * z]); }
      rings.push({ p, c: [s.x, s.y, cz], r, s });
    });
    // it runs on into the back of its head
    const h = sh.parts[sh.parts.length - 1];
    if (rings.length && h.z > 1.5) {
      const s = rings[rings.length - 1].s, r = s.r * cfg.bodyK, lx = -Math.sin(h.dir), ly = Math.cos(h.dir), p = [];
      const bx = h.x - Math.cos(h.dir) * (cfg.headFwd + 4), by = h.y - Math.sin(h.dir) * (cfg.headFwd + 4), cz = h.z + cfg.airLift / VIEW_Z + 2;
      for (let j = 0; j < N; j++) { const b = j / N * TAU, c = Math.cos(b) * r, z = Math.sin(b); p.push([bx + lx * c, by + ly * c, cz + r * (z > 0 ? spec.seg.top : spec.seg.belly) * z]); }
      rings.push({ p, c: [bx, by, cz], r, s: { i: 0 } });
    }
    flush();
    if (faces.length) paint(ctx, faces, {}, 0, 0, 1, shade);
  }
  function drawUpright(m, sh, put) {
    const d = held(m);
    // (while it drags someone backwards its body is out of sight under the snow: only its head shows)
    if (!d) for (const s of sh.parts) put(s.y + (s.head ? 0.5 : 0), () => drawPart(m, sh, s));
    if (sh.out) { const mid = sh.parts[Math.floor(sh.parts.length / 2)]; put(mid.y - 0.2, () => airBody(sh)); }
    if (d) put(d.f.y - 0.5, () => drawDrag(m, d.f, d.t, d.from, d.out));
  }

  // Dragging someone off: its head is up out of the snow with them in its jaws, facing back the way
  // it came (towards you), pulling them away. Draws at once; call it from an upright piece.
  // victim: { x, y }. t: seconds it has had them (it worries at them). from: the point it pulls
  // them away from (you, if left out). out: 1 normally, falling to 0 as it goes under with them.
  function drawDrag(m, victim, t, from = G.player, out = 1) {
    const A = m.art || (m.art = { t: G.t, e: 0, pitch: 0.15, jaw: 0, face: m.a, steam: [] });
    const want = Math.atan2(from.y - m.y, from.x - m.x);
    if (A.dragT === undefined || G.t - A.dragT > 0.3) { A.face = want; A.dragE = 0; }
    const dt = clamp(G.t - (A.dragT || G.t), 0, 0.1); A.dragT = G.t;
    let da = want - A.face; da = Math.atan2(Math.sin(da), Math.cos(da)); A.face += da * Math.min(1, dt * 6);
    A.dragE += (1 - A.dragE) * Math.min(1, dt * 9);
    const yaw = A.face + Math.sin(t * 17) * 0.1 * A.dragE, bite = cfg.mouthX;
    const hx = victim.x - Math.cos(yaw) * bite, hy = victim.y - Math.sin(yaw) * bite;
    headIn(yaw, 0.22 + Math.sin(t * 9) * 0.05, 0.3 + 0.08 * Math.sin(t * 17), (0.45 + 0.4 * A.dragE) * out, hx + Math.cos(yaw) * cfg.headFwd, hy + Math.sin(yaw) * cfg.headFwd);
  }

  // The catch that ends a run: its head comes straight up out of the snow round you, jaws wide,
  // snaps shut over you and sinks. (j.t runs from 0 to 1; the snap sound is at 0.26.)
  function drawCatch(j) {
    const t = j.t;
    if (t > 1) return;
    const ease = v => v * v * (3 - 2 * v);
    const grow = ease(Math.min(1, t / 0.14)), open = t < 0.19 ? 1 : Math.max(0, 1 - (t - 0.19) / 0.07);
    const sink = t > 0.5 ? ease(Math.min(1, (t - 0.5) / 0.45)) : 0;
    const yaw = Math.cos(j.a || 0) < 0 ? Math.PI : 0, k = cfg.catchK;
    const shake = t > 0.26 && t < 0.5 ? Math.sin(t * 90) * 1.5 : 0;
    // upright with its hinge under your feet, so the two jaws come up either side of you and meet over your head
    const jaw = Math.round((0.12 + 0.88 * open) / JAW_STEP) * JAW_STEP;
    const save = cfg.headFwd; cfg.headFwd = spec.head.hinge;
    headIn(yaw, catchPitch(jaw), jaw, grow * (1 - sink), j.x + shake, j.y + 3, k);
    cfg.headFwd = save;
  }

  // the whole animal, large (for the briefing, a title card, a sample sheet): a canvas
  function master(px = 6, yaw = 0.35, jaw = 0.8) {
    const len = spec.body.len - spec.neck.x0, up = len * Math.abs(Math.sin(yaw)) * K + spec.fin.H + 24;
    return render(len + spec.head.x1 + 30, up + spec.head.hl + 44, len + 14, up, (c, cx, cy, sc) => paint(c, wholeFaces(spec, jaw, 2.6), { yaw }, cx, cy, sc, shade), px, 4).c;
  }
  const headPicture = (px, yaw, pitch, jaw) => render(HW, HH, HAX, HAY, (c, cx, cy, sc) => paint(c, headFaces(spec, jaw, 'master'), { yaw, pitch, px: spec.head.hinge, pz: 0 }, cx, cy, sc, shade), px, 4).c;

  return { shape, drawFlat, drawUpright, drawDrag, drawCatch, master, headPicture, headSprite, finSprite, segSprite, prewarm, cfg };
}
