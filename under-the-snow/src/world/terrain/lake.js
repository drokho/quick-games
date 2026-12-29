// THE FROZEN LAKE (terrain: 'lake'). A wide sheet of ice fills the middle of the map, with snowy
// shore all round it, drifts of snow lying on the ice, fishing huts, and patches of thin ice.
//   - Bare ice takes no footprints (drifts and the shore do). That is how you lose the tracker.
//   - Thin ice (the dark patches) cracks loudly if you WALK on it: you're heard from far off.
//     Creeping across is silent. That is what the leviathan is for.
//   - Out on the ice it is colder: you lose a little warmth all the time.
//   - No dig bumps and almost no trees on the ice.
import { easeWarm } from '../../sled/ease.js';
import { noiseHit, tone } from '../../core/audio.js';
import { note } from '../../core/messages.js';
import { F, G } from '../../core/state.js';
import { clamp, rand } from '../../core/util.js';
import { Y, ctx, vis } from '../../core/view.js';
import { PAD_GUARD } from '../../escapes/helicopter.js';
import { dropping } from '../../party/player.js';
import { HUT_LOOK } from '../buildings.js';
import { MAP_H, MAP_W } from '../map.js';
import { TERRAINS } from './registry.js';

export const CREEP_V = 62;           // a snowmobile slower than this does not crack thin ice, or wake a lurker
export const LAKE = {
  top: 1000, bottom: 1250,   // the ice starts this far below the top of the map and ends this far above the bottom
  side: 330,                 // snowy shore left at each side
  iceSlow: 0.85,             // a leviathan under bare ice moves at this share of its speed (you can out-walk it out there, but not for long: see chill)
  chill: 1.5,                // warmth lost a second out on the ice, on top of everything else
  engine: 0.25,              // ...of which this share gets to you on a running snowmobile
  crackHear: 520,            // thin ice cracking is heard this much farther off than a walk
  crackTime: 0.9,            // ...for this long after the last crack
  drifts: 34,                // drifts of snow lying on the ice (footprints show on those)
  thin: 18,                  // patches of thin ice
  holes: 9,                  // ice-fishing holes (to look at)
  treesKept: 0.04            // share of the trees and rocks that happened to land on the ice and stay
};

// ---- where things are ----
// a blob of the lake: an ellipse with a wobbly edge
const edge = (b, a) => 1 + b.amp * Math.sin(3 * a + b.ph) + b.amp * 0.5 * Math.sin(7 * a + b.ph * 2.3);
const inBlob = (b, x, y) => {
  const dx = (x - b.cx) / b.rx, dy = (y - b.cy) / b.ry, r = Math.hypot(dx, dy);
  return r < 1.2 && r < edge(b, Math.atan2(dy, dx));
};
const inOval = (o, x, y) => { const c = Math.cos(o.rot), s = Math.sin(o.rot), dx = x - o.x, dy = y - o.y; return ((dx * c + dy * s) / o.rx) ** 2 + ((dy * c - dx * s) / o.ry) ** 2 < 1; };
export const onIce = (x, y) => !!G.lake && G.lake.blobs.some(b => inBlob(b, x, y));
export const onDrift = (x, y) => !!G.lake && G.lake.drifts.some(o => inOval(o, x, y));
export const bareIce = (x, y) => onIce(x, y) && !onDrift(x, y);          // no footprints here
export const thinAt = (x, y) => (G.lake && G.lake.thin.find(o => inOval(o, x, y))) || null;

// ---- laying it out (after makeMap has placed the buildings, bumps and trees) ----
function shape() {
  const o = { ...LAKE, ...(G.level.terrainOpts || {}) };
  const top = o.top, bot = MAP_H - o.bottom, cx = MAP_W / 2, cy = (top + bot) / 2, RX = MAP_W / 2 - o.side, RY = (bot - top) / 2;
  const blob = (x, y, rx, ry) => ({ cx: x, cy: y, rx, ry, ph: rand(0, 6.283), amp: 0.05, pts: [] });
  const L = G.lake = { blobs: [blob(cx, cy, RX * 0.9, RY * 0.93), blob(cx - RX * 0.42, cy - RY * 0.4, RX * 0.56, RY * 0.56), blob(cx + RX * 0.4, cy + RY * 0.42, RX * 0.58, RY * 0.54)],
    drifts: [], thin: [], holes: [], cracks: [], reeds: [], crackT: 0, crackSfx: 0, told: false, opts: o, fresh: true };
  for (const b of L.blobs) for (let i = 0; i < 96; i++) { const a = i / 96 * 6.2832, r = edge(b, a); b.pts.push([b.cx + Math.cos(a) * b.rx * r, b.cy + Math.sin(a) * b.ry * r]); }
  return L;
}
function layout(start) {
  const L = G.lake || shape(), o = L.opts, top = o.top, bot = MAP_H - o.bottom; L.fresh = false;
  const awayFrom = (x, y, d) => !G.garage || (Math.hypot(x - G.pad.x, y - G.pad.y) > d && Math.hypot(x - G.garage.x, y - G.garage.y) > d);
  const spot = (ok) => { for (let i = 0; i < 300; i++) { const x = rand(o.side, MAP_W - o.side), y = rand(top, bot); if (onIce(x, y) && ok(x, y)) return { x, y }; } return null; };

  // drifts of snow on the ice: one under every building that's out there, and the rest scattered
  HUT_LOOK.fishing = { wall: '#2f7f86', dark: '#22636a', roof: '#c9463a', trim: '#173f44' };
  // (on the snowmobile the way out stands on snow too: an island, or the drift round a helicopter that came down)
  if (o.island && onIce(G.pad.x, G.pad.y)) L.drifts.push({ x: G.pad.x, y: G.pad.y, rx: o.island[0], ry: o.island[1], rot: rand(-0.2, 0.2) });
  for (const h of G.huts) if (onIce(h.x, h.y)) { L.drifts.push({ x: h.x, y: h.y + 14, rx: rand(120, 150), ry: rand(105, 130), rot: rand(-0.3, 0.3) }); if (h.chest) h.kind = 'fishing'; }
  for (let i = 0; i < o.drifts; i++) { const s = spot(() => true); if (s) L.drifts.push({ ...s, rx: rand(110, 250), ry: rand(90, 200), rot: rand(0, 3.14) }); }
  // thin ice: on bare ice, clear of the buildings
  const clearOfHuts = (x, y, d) => G.huts.every(h => Math.hypot(h.x - x, h.y - y) > d);
  for (let i = 0; i < o.thin; i++) {
    const s = spot((x, y) => !onDrift(x, y) && clearOfHuts(x, y, 170) && awayFrom(x, y, 360) && L.thin.every(q => Math.hypot(q.x - x, q.y - y) > 260));
    if (!s) continue;
    const t = { ...s, rx: rand(70, 125), ry: rand(55, 95), rot: rand(-0.5, 0.5), lines: [], hit: -9 };
    for (let k = 0; k < 7; k++) { const a = rand(0, 6.283), r = rand(0.45, 0.95); t.lines.push([a, r, rand(-0.5, 0.5)]); }
    L.thin.push(t);
  }
  // fishing holes and long cracks: something to look at
  for (let i = 0; i < o.holes; i++) { const s = spot((x, y) => !onDrift(x, y) && !thinAt(x, y) && clearOfHuts(x, y, 80)); if (s) L.holes.push(s); }
  for (let i = 0; i < 70; i++) {
    const s = spot(() => true); if (!s) continue;
    const line = [[s.x, s.y]]; let a = rand(0, 6.283);
    for (let k = 0; k < 5; k++) { a += rand(-0.6, 0.6); const q = line[line.length - 1]; line.push([q[0] + Math.cos(a) * rand(40, 110), q[1] + Math.sin(a) * rand(40, 110)]); }
    L.cracks.push(line);
  }
  // reeds along the shore
  for (const b of L.blobs) for (let i = 0; i < b.pts.length; i += 2) {
    const [x, y] = b.pts[i], ox = b.cx + (x - b.cx) * 1.03, oy = b.cy + (y - b.cy) * 1.03;
    if (!onIce(ox, oy) && Math.random() < 0.7) L.reeds.push({ x: ox + rand(-14, 14), y: oy + rand(-10, 10), s: rand(0.8, 1.3), v: Math.random() });
  }
  // nothing to dig on the ice: those bumps move to the shore
  const want = G.bumps.length;
  G.bumps = G.bumps.filter(b => !onIce(b.x, b.y));
  for (let i = 0; i < 3000 && G.bumps.length < want; i++) {
    const x = rand(90, MAP_W - 90), y = rand(360, MAP_H - 200);
    if (onIce(x, y) || !clearOfHuts(x, y, 125) || Math.hypot(x - G.pad.x, y - G.pad.y) < PAD_GUARD + 60 || Math.hypot(x - start.x, y - start.y) < 150) continue;
    if (G.bumps.every(b => Math.hypot(b.x - x, b.y - y) >= 170)) G.bumps.push({ x, y, v: Math.random() });
  }
  // and next to no trees out there
  G.scenery = G.scenery.filter(s => !onIce(s.x, s.y) || (!thinAt(s.x, s.y) && ((onDrift(s.x, s.y) && Math.random() < o.treesKept * 4) || Math.random() < o.treesKept)));
}

// ---- every frame ----
function update(dt) {
  const L = G.lake, p = G.player;
  if (!L) return;
  const out = !G.inside && onIce(p.x, p.y), bare = out && !onDrift(p.x, p.y);
  L.on = out; L.bare = bare;
  // bare ice takes no footprints: the one just laid goes
  const last = G.prints[G.prints.length - 1];
  if (last && last.t === G.t && bareIce(last.x, last.y)) G.prints.pop();
  L.crackT = Math.max(0, L.crackT - dt); L.crackSfx -= dt;
  if (!F.playing || dropping()) return;
  if (out && G.started) {
    if (!G.cocoon) G.warm = easeWarm(Math.max(0, G.warm - L.opts.chill * (G.sled && G.sled.on ? LAKE.engine : 1) * dt));
    if (!L.told && !G.sled) { L.told = true; note('The frozen lake. Bare ice takes no footprints. The dark patches are thin ice: WALK on one and it cracks loudly. Creep across them.'); }
  }
  // thin ice: walking on it (not creeping) cracks it, and that carries a long way
  // (and riding over it, unless you go very slowly)
  const t = bare && (G.sled && G.sled.on ? G.sled.v > CREEP_V : p.moving && F.moved && G.loud > 0) ? thinAt(p.x, p.y) : null;
  if (t) {
    L.crackT = L.opts.crackTime; t.hit = G.t;
    if (L.crackSfx <= 0) {
      L.crackSfx = 0.32;
      noiseHit(rand(2600, 4200), 5, 0.5, 0.11); tone(rand(150, 220), 70, 0.35, 0.16, 'square'); noiseHit(900, 0.8, 0.3, 0.22, 'lowpass');
      G.rings.push({ x: p.x, y: p.y, t: G.t });
      G.pops.push({ x: p.x + rand(-10, 10), y: p.y - 16, t: G.t, text: 'CRACK!' });
      G.shake = Math.max(G.shake, 3);
    }
  }
  if (L.crackT > 0) { G.loud = 1; G.noiseBoost = Math.max(G.noiseBoost, L.opts.crackHear); }
}

// ---- drawing ----
function drawFlat() {
  const L = G.lake;
  if (!L) return;
  const path = b => { ctx.beginPath(); b.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); };
  // the bank of snow round the edge, then the ice itself
  ctx.lineJoin = 'round';
  for (const b of L.blobs) { path(b); ctx.strokeStyle = 'rgba(120,150,186,.5)'; ctx.lineWidth = 34; ctx.stroke(); }
  for (const b of L.blobs) { path(b); ctx.strokeStyle = '#f7fafd'; ctx.lineWidth = 20; ctx.stroke(); }
  for (const b of L.blobs) { path(b); ctx.fillStyle = '#a9c4da'; ctx.fill(); }
  // a paler sheen across it, and the long cracks
  ctx.save();
  ctx.beginPath(); for (const b of L.blobs) { b.pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); } ctx.clip();
  ctx.lineCap = 'round';
  for (const c of L.cracks) {
    if (!vis(c[0][0], c[0][1], 520)) continue;
    ctx.beginPath(); c.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.strokeStyle = 'rgba(70,104,146,.28)'; ctx.lineWidth = 3.4; ctx.stroke();
    ctx.strokeStyle = 'rgba(240,248,255,.75)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // thin ice: dark water showing through, cracked like a plate
  for (const t of L.thin) {
    if (!vis(t.x, t.y, 150)) continue;
    const fresh = clamp(1 - (G.t - t.hit) / 1.2, 0, 1);
    ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.rot);
    ctx.fillStyle = 'rgba(38,70,112,.62)'; ctx.beginPath(); ctx.ellipse(0, 0, t.rx, t.ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(24,50,88,.55)'; ctx.beginPath(); ctx.ellipse(0, 0, t.rx * 0.6, t.ry * 0.6, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = `rgba(236,246,255,${0.7 + 0.3 * fresh})`; ctx.lineWidth = 1.6 + fresh * 2;
    for (const [a, r, bend] of t.lines) {
      const ex = Math.cos(a) * t.rx * r, ey = Math.sin(a) * t.ry * r;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex * 0.5 - ey * bend * 0.3, ey * 0.5 + ex * bend * 0.3); ctx.lineTo(ex, ey); ctx.stroke();
    }
    ctx.setLineDash([9, 7]); ctx.strokeStyle = 'rgba(236,246,255,.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, t.rx, t.ry, 0, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    ctx.restore();
  }
  // fishing holes
  for (const h of L.holes) {
    if (!vis(h.x, h.y, 30)) continue;
    ctx.fillStyle = '#f4f8fb'; ctx.beginPath(); ctx.arc(h.x, h.y, 13, 0, 7); ctx.fill();
    ctx.fillStyle = '#1c3a5c'; ctx.beginPath(); ctx.arc(h.x, h.y, 8.5, 0, 7); ctx.fill();
  }
  // drifts of snow lying on the ice
  for (const d of L.drifts) {
    if (!vis(d.x, d.y, 270)) continue;
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot);
    ctx.fillStyle = 'rgba(96,126,164,.3)'; ctx.beginPath(); ctx.ellipse(5, 7, d.rx, d.ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#dfe7ef'; ctx.beginPath(); ctx.ellipse(0, 0, d.rx, d.ry, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-d.rx * 0.12, -d.ry * 0.14, d.rx * 0.72, d.ry * 0.7, 0, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}
// reeds standing in the bank
function drawReed(r) {
  const x = r.x, gy = Y(r.y), s = r.s;
  ctx.lineCap = 'round'; ctx.lineWidth = 1.5;
  for (let i = -2; i <= 2; i++) {
    const lean = i * 2.2 + Math.sin(G.t * 1.6 + r.v * 9 + i) * 1.4, h = (15 + ((i + 5) * 7 % 9)) * s;
    ctx.strokeStyle = i % 2 ? '#8a7a4c' : '#a39256';
    ctx.beginPath(); ctx.moveTo(x + i * 1.6, gy); ctx.lineTo(x + i * 1.6 + lean, gy - h); ctx.stroke();
    if (i % 2 === 0) { ctx.fillStyle = '#5d4a2c'; ctx.beginPath(); ctx.ellipse(x + i * 1.6 + lean, gy - h, 1.6, 3.4, 0, 0, 7); ctx.fill(); }
  }
}
function drawUpright(put) {
  const L = G.lake;
  if (!L) return;
  for (const r of L.reeds) if (vis(r.x, r.y, 30)) put(r.y, () => drawReed(r));
}

export const lake = { id: 'lake', name: 'The frozen lake', shape, layout, update, drawFlat, drawUpright };
TERRAINS.lake = lake;
