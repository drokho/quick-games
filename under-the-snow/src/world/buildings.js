// Buildings: walls and doors, who's waiting inside, and the chest.
import { raidBlocks } from '../raid/descent.js';
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { hud } from '../core/hud.js';
import { F, G } from '../core/state.js';
import { Y, ctx } from '../core/view.js';
import { HP_MAX } from '../party/player.js';
import { figureOf, join } from '../party/train.js';
import { DEVICES, chestPage, gainDevice, gainKit, gainParts, gained, hutParts, onBelt, takeGains } from './devices.js';
import { drawGenBand, genHas, genMeta } from './gen.js';
import { MAX_BOOSTS, SHORT_OF } from './items.js';

export const KIT_HEAL = 40;          // (old: chests used to heal on the spot. A health pack is carried now: PACK_HEAL in devices.js)
export const HUT_W = 96, HUT_D = 76, HUT_H = 37.4, DOOR = 17;   // a building's footprint, wall height and half the door's width
// Walls and door are 10% taller than first drawn (34 and 27), so people fit the door. The height was added, not
// stretched: one more plank line at the same spacing, a taller door, and the windows, roof and details at their sizes.
export const DOOR_H = 29.7, PLANK = 8.5;

export const insideHut = (h, x, y) => Math.abs(x - h.x) < HUT_W / 2 && Math.abs(y - h.y) < HUT_D / 2;
export const hutAt = (x, y) => G.huts.find(h => insideHut(h, x, y)) || null;
// You can only cross a building's walls at the door, in the middle of its front (the side facing down the screen).
export function canStep(ox, oy, nx, ny) {
  if (G.raid && raidBlocks(ox, oy, nx, ny)) return false;       // the descent's snow fence: only through its gate, once it is open
  for (const h of G.huts) {
    if (Math.abs(nx - h.x) > HUT_W && Math.abs(ox - h.x) > HUT_W) continue;
    const was = insideHut(h, ox, oy), now = insideHut(h, nx, ny);
    if (was === now) continue;
    const outY = was ? ny : oy;
    if (Math.abs(ox - h.x) < DOOR && Math.abs(nx - h.x) < DOOR && outY >= h.y + HUT_D / 2 - 1) continue;   // through the door
    return false;
  }
  return true;
}
// Supplies, from a chest or from under a bump: whatever you're shortest of is likeliest.
export function pickLoot(boostOdds) {
  const pool = [];
  const add = (kind, n) => { for (let i = 0; i < n; i++) pool.push(kind); };
  // (nothing you carry has a limit: with plenty of something it's half as likely, never ruled out)
  add('kit', G.kits < G.kitCap ? (G.hp < 50 ? 8 : G.hp < HP_MAX ? 5 : 3) : 1);
  add('lure', onBelt('noise') && G.lures < SHORT_OF ? 4 : 2);
  // the other kinds of device the camp knows how to make turn up too (onto the belt, or set aside for camp)
  for (const id of (G.level.loot.known || [])) if (id !== 'noise' && DEVICES[id]) add(id, onBelt(id) && (G.dev[id] || 0) < 2 ? 2 : 1);
  add('boost', G.boosts < SHORT_OF ? boostOdds * 2 : boostOdds);
  add('drink', G.warm < 50 ? 6 : 2);
  return pool[Math.floor(Math.random() * pool.length)];
}
export function giveLoot(kind) {
  if (kind === 'kit') return gainKit();              // a health pack: carried, used with its own button
  if (kind === 'lure') return gainDevice('noise');
  if (DEVICES[kind]) return gainDevice(kind);
  if (kind === 'boost') { G.boosts = Math.min(MAX_BOOSTS, G.boosts + 1); gained('boost', '+1 SPEED BOOST'); return '+ SPEED BOOST'; }
  G.warm = 100; gained('drink', 'HOT DRINK'); return '+ HOT DRINK';
}
export function openChest(h) {
  h.open = true;
  takeGains();
  const kind = pickLoot(2), text = giveLoot(kind);
  h.loot = kind;
  G.pops.push({ x: h.x - 24, y: h.y - 14, t: G.t, text, gold: true, long: true, items: takeGains() });
  // parts, by the kind of building: electronics in radio shacks and cabins, engine parts in sheds
  h.parts = hutParts(h.kind);
  G.pops.push({ x: h.x - 24, y: h.y + 22, t: G.t, text: gainParts(h.parts), gold: true, long: true, items: takeGains() });
  sfx.pickup(); buzz('light');
  chestPage();                 // this level's page of field notes: likelier with every chest
  hud();
}

// buildings: who's in there, what's in the chest
export function updateBuildings(dt) {
  const p = G.player, playing = F.playing;
  for (const h of G.huts) h.see += ((h === G.inside ? 1 : 0) - h.see) * Math.min(1, dt * 8);
  if (playing && G.inside) {
    const h = G.inside;
    if (h.role && !h.found) join(h);
    if (h.chest && !h.open && Math.hypot(h.x - 24 - p.x, h.y - 14 - p.y) < 26) openChest(h);
  }
}

export const HUT_LOOK = {
  cabin: { wall: '#7a563c', dark: '#5d4030', roof: '#5a4638', trim: '#3f2d22' },
  shed: { wall: '#7f8fa3', dark: '#66758a', roof: '#566579', trim: '#3d4a5c' },
  radio: { wall: '#b9502e', dark: '#96401f', roof: '#7b3519', trim: '#4f2412' },
  lab: { wall: '#d9dee6', dark: '#b3bcc9', roof: '#8a96a8', trim: '#4a5568' }
};
// the floor and the far wall: what you see once the roof goes see-through
export function drawHutFloor(h) {
  const L = HUT_LOOK[h.kind];
  ctx.fillStyle = 'rgba(52,74,108,.3)';
  ctx.fillRect(h.x - HUT_W / 2 + 8, h.y - HUT_D / 2 + 10, HUT_W + 6, HUT_D + 4);     // its shadow on the snow
  ctx.fillStyle = '#b89a78'; ctx.fillRect(h.x - HUT_W / 2, h.y - HUT_D / 2, HUT_W, HUT_D);
  ctx.strokeStyle = 'rgba(90,64,44,.35)'; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) { const x = h.x - HUT_W / 2 + i * HUT_W / 6; ctx.beginPath(); ctx.moveTo(x, h.y - HUT_D / 2); ctx.lineTo(x, h.y + HUT_D / 2); ctx.stroke(); }
  ctx.strokeStyle = L.trim; ctx.lineWidth = 3; ctx.strokeRect(h.x - HUT_W / 2, h.y - HUT_D / 2, HUT_W, HUT_D);
  ctx.fillStyle = '#d9c7ae'; ctx.fillRect(h.x - DOOR, h.y + HUT_D / 2 - 2, DOOR * 2, 12);   // the doorstep
}
export function drawHutBack(h) {
  const L = HUT_LOOK[h.kind], x0 = h.x - HUT_W / 2, yb = Y(h.y - HUT_D / 2);
  ctx.fillStyle = L.dark; ctx.fillRect(x0, yb - HUT_H, HUT_W, HUT_H);
  ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.fillRect(x0, yb - HUT_H, HUT_W, 4);
  ctx.fillStyle = '#9fc3e6'; ctx.fillRect(h.x - 9, yb - HUT_H + 9, 18, 12);            // a window in the far wall
  ctx.strokeStyle = L.trim; ctx.lineWidth = 1.5; ctx.strokeRect(h.x - 9, yb - HUT_H + 9, 18, 12);
}
// The photographed building (world/gen.js): its front wall, seen straight on with the door in the
// middle, and the roof above it. The picture is fitted to the real building in two bands, so the
// wall is exactly the footprint's width and height (the door stands on the real doorway) and the
// roof reaches back over the whole footprint (it hides the far wall, as the drawn roof does).
// It fades like the drawn one when you walk in; the floor and the far wall inside stay drawn.
function drawHutGen(h, x0, yf, rt) {
  const n = 'hut-' + h.kind;
  if (!genHas(n)) return false;
  const s = genMeta(n), m = s.m, k = HUT_W / (m.x1 - m.x0), dx = x0 - m.x0 * k, dw = s.w * k;
  const wt = yf - HUT_H, ky = (wt - rt) / (m.eave - m.top);
  drawGenBand(n, 0, m.eave + 1, dx, wt - m.eave * ky, dw, (m.eave + 1) * ky);
  drawGenBand(n, m.eave, s.h, dx, wt, dw, HUT_H + 1.5);
  return true;
}
// the front wall and the roof, which hide what's inside until you walk in
export function drawHutFront(h) {
  const L = HUT_LOOK[h.kind], a = 1 - h.see * 0.88;
  const x0 = h.x - HUT_W / 2, yf = Y(h.y + HUT_D / 2), yb = Y(h.y - HUT_D / 2);
  ctx.globalAlpha = a;
  // roof: the footprint, lifted to the top of the walls, with snow lying on it
  const rt = yb - HUT_H - 6, rb = yf - HUT_H + 3, ridge = (rt + rb) / 2 - (h.kind === 'shed' ? 0 : 5);
  const photo = drawHutGen(h, x0, yf, rt);
  if (!photo) {
  ctx.fillStyle = L.roof; ctx.fillRect(x0 - 5, rt, HUT_W + 10, rb - rt);
  ctx.fillStyle = '#f3f7fa'; ctx.fillRect(x0 - 5, rt, HUT_W + 10, ridge - rt + 6);
  ctx.fillStyle = '#e1e9f1'; ctx.fillRect(x0 - 5, ridge + 4, HUT_W + 10, 3);
  ctx.fillStyle = '#f3f7fa';
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(x0 + 6 + i * (HUT_W - 2) / 4, rb - 3, 6, 0, Math.PI); ctx.fill(); }   // snow curling over the eave
  // front wall, with the door in the middle
  ctx.fillStyle = L.wall; ctx.fillRect(x0, yf - HUT_H, HUT_W, HUT_H);
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  for (let y = PLANK; y < HUT_H - 2; y += PLANK) ctx.fillRect(x0, yf - HUT_H + y, HUT_W, 1.2);
  ctx.fillStyle = L.trim; ctx.fillRect(h.x - DOOR, yf - DOOR_H, DOOR * 2, DOOR_H);
  ctx.fillStyle = '#1d2a3a'; ctx.fillRect(h.x - DOOR + 3, yf - DOOR_H + 3, DOOR * 2 - 6, DOOR_H - 3);
  ctx.fillStyle = '#ffd98a'; ctx.fillRect(x0 + 10, yf - 27, 15, 12); ctx.fillRect(x0 + HUT_W - 25, yf - 27, 15, 12);   // lit windows
  ctx.strokeStyle = L.trim; ctx.lineWidth = 1.5; ctx.strokeRect(x0 + 10, yf - 27, 15, 12); ctx.strokeRect(x0 + HUT_W - 25, yf - 27, 15, 12);
  }
  // what marks each kind out from a distance (a photographed building keeps the radio's mast and
  // lamp and the lab's beacon, which tell you things; its own chimney and walls are in the picture)
  if (h.kind === 'cabin' && !photo) { ctx.fillStyle = '#4a3a30'; ctx.fillRect(x0 + HUT_W - 24, rt - 13, 11, 17); ctx.fillStyle = '#f3f7fa'; ctx.fillRect(x0 + HUT_W - 26, rt - 15, 15, 4); }
  if (h.kind === 'radio') {
    ctx.strokeStyle = '#3d4a5c'; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x0 + 16, rt + 6); ctx.lineTo(x0 + 16, rt - 46); ctx.stroke();
    ctx.lineWidth = 1.2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(x0 + 9, rt - 14 - i * 11); ctx.lineTo(x0 + 23, rt - 14 - i * 11); ctx.stroke(); }
    ctx.fillStyle = Math.floor(G.t * 1.5) % 2 ? '#ff5a4a' : '#7b1e16'; ctx.beginPath(); ctx.arc(x0 + 16, rt - 48, 2.6, 0, 7); ctx.fill();
  }
  if (h.kind === 'lab') {
    // a research hut: a dish, and a beacon in the colour of whoever is waiting inside
    if (!photo) {
      ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + HUT_W - 18, rt + 4); ctx.lineTo(x0 + HUT_W - 18, rt - 10); ctx.stroke();
      ctx.fillStyle = '#c9d2de'; ctx.beginPath(); ctx.ellipse(x0 + HUT_W - 18, rt - 12, 10, 5, -0.5, 0, 7); ctx.fill();
      ctx.fillStyle = h.role.color; ctx.fillRect(x0, yf - HUT_H, HUT_W, 5);
    }
    const on = !h.found && Math.floor(G.t * 2) % 2;
    ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + 14, rt + 4); ctx.lineTo(x0 + 14, rt - 16); ctx.stroke();
    ctx.fillStyle = h.found ? '#8a96a8' : h.role.color; ctx.beginPath(); ctx.arc(x0 + 14, rt - 19, on ? 6 : 4.5, 0, 7); ctx.fill();
    if (on) { ctx.globalAlpha = a * 0.3; ctx.beginPath(); ctx.arc(x0 + 14, rt - 19, 12, 0, 7); ctx.fill(); ctx.globalAlpha = a; }
  }
  ctx.globalAlpha = 1;
}
export function drawChest(h) {
  const x = h.x - 24, gy = Y(h.y - 14);
  ctx.fillStyle = '#6b4526'; ctx.fillRect(x - 10, gy - 11, 20, 11);
  ctx.fillStyle = '#e0a82e'; ctx.fillRect(x - 10, gy - 7, 20, 2.4); ctx.fillRect(x - 1.5, gy - 9, 3, 5);
  if (h.open) {
    ctx.fillStyle = '#4f321b'; ctx.fillRect(x - 10, gy - 20, 20, 5);       // lid up
    ctx.fillStyle = '#1d2a3a'; ctx.fillRect(x - 8, gy - 14, 16, 3);
  } else {
    ctx.fillStyle = '#84582f'; ctx.beginPath(); ctx.ellipse(x, gy - 11, 10, 5.5, 0, Math.PI, Math.PI * 2); ctx.fill();
    const tw = 0.5 + 0.5 * Math.sin(G.t * 5);
    ctx.fillStyle = `rgba(255,222,120,${0.5 + 0.5 * tw})`; ctx.beginPath(); ctx.arc(x + 7, gy - 17 - tw * 2, 1.8, 0, 7); ctx.fill();
  }
}

export function drawHuts(huts, put) {
  for (const h of huts) {
    put(h.y - HUT_D / 2 - 1, () => drawHutBack(h));
    if (h.chest) put(h.y - 14, () => drawChest(h));
    if (h.role && !h.found) put(h.y - 8, () => figureOf(h.role, h.x + 22, h.y - 8, -1, 0, 1));
    put(h.y + HUT_D / 2, () => drawHutFront(h));
  }
}
