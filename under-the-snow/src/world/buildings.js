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
import { drawGenBand, genHas, genMeta, genNumbers } from './gen.js';
import { MAX_BOOSTS, SHORT_OF } from './items.js';
import { mustWait } from '../sled/ferry.js';
import { sledBlocks } from '../sled/ride.js';

export const KIT_HEAL = 40;          // (old: chests used to heal on the spot. A health pack is carried now: PACK_HEAL in devices.js)
export const HUT_W = 96, HUT_D = 76, HUT_H = 37.4, DOOR = 8;   // a building's footprint, wall height and half the door's width (a kind without a picture)
// THE DOOR of each kind of building is the one painted in its picture (art/gen/world/meta.json, "door":
// its left and right edges in the picture, frame included), so the door you see, the doorstep, the
// drawn door (?drawn) and the gap you can walk through are all the same place:
//   off: how far its middle is from the building's middle;  hw: half its width as drawn;
//   walk: half the width your middle can cross at (a little inside the frame, so your shoulders are too).
// The doorway used to be 34 wide for every kind; the painted doors are 12 to 18.
const DOORS = {};
export function doorOf(kind) {
  if (DOORS[kind]) return DOORS[kind];
  const m = genNumbers('hut-' + kind);
  let off = 0, hw = DOOR;
  if (m && m.door) { const k = HUT_W / (m.x1 - m.x0); off = ((m.door[0] + m.door[1]) / 2 - m.x0) * k - HUT_W / 2; hw = (m.door[1] - m.door[0]) / 2 * k; }
  return DOORS[kind] = { off, hw, walk: Math.max(4.5, hw - 2) };
}
export const DOOR_PULL = 22;        // pushing at the front wall this close to the door, you are slid along to it
// Walls and door are 10% taller than first drawn (34 and 27), so people fit the door. The height was added, not
// stretched: one more plank line at the same spacing, a taller door, and the windows, roof and details at their sizes.
export const DOOR_H = 29.7, PLANK = 8.5;

export const insideHut = (h, x, y) => Math.abs(x - h.x) < HUT_W / 2 && Math.abs(y - h.y) < HUT_D / 2;
export const hutAt = (x, y) => G.huts.find(h => insideHut(h, x, y)) || null;
// You can only cross a building's walls at the door, in the middle of its front (the side facing down the screen).
export function canStep(ox, oy, nx, ny) {
  if (G.raid && raidBlocks(ox, oy, nx, ny)) return false;       // the descent's snow fence: only through its gate, once it is open
  if (G.sled && sledBlocks(ox, oy, nx, ny)) return false;       // a supply run: the base's wall
  for (const h of G.huts) {
    if (Math.abs(nx - h.x) > HUT_W && Math.abs(ox - h.x) > HUT_W) continue;
    const was = insideHut(h, ox, oy), now = insideHut(h, nx, ny);
    if (was === now) continue;
    const outY = was ? ny : oy;
    const d = doorOf(h.kind), cx = h.x + d.off;
    if (Math.abs(ox - cx) < d.walk && Math.abs(nx - cx) < d.walk && outY >= h.y + HUT_D / 2 - 1) continue;   // through the door
    return false;
  }
  return true;
}
// The door is narrow, so walking at the front wall near it finds it for you: pushing at the wall (from
// outside or from inside) within DOOR_PULL of the door, this gives the x to slide toward. Null otherwise.
export function doorPull(x, y, fy) {
  for (const h of G.huts) {
    const front = h.y + HUT_D / 2, d = doorOf(h.kind), cx = h.x + d.off;
    if (Math.abs(x - cx) > DOOR_PULL || Math.abs(y - front) > 7) continue;
    if (y >= front ? fy < -0.35 : fy > 0.35) return cx;
  }
  return null;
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
  h.parts = h.haul || hutParts(h.kind);        // (a supply run says what each cabin holds, by how far out it is: sled/ride.js)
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
    if (h.role && !h.found && !mustWait(h, h.role)) join(h);
    if (h.chest && !h.open && Math.hypot(h.x - 24 - p.x, h.y - 14 - p.y) < 26) openChest(h);
  }
}

// A building's shadow, flat on the snow (x0, y0: the footprint's back left corner; w, d: its size).
// It used to be the whole footprint shifted right and DOWN, which left a dark band on the snow below
// the front wall with a strip of lit snow between: the building read as hovering. Now the cast
// shadow falls to the right only (the way the trees' do) and starts at the wall's own foot, and the
// front wall has a tight dark line where it meets the snow. The garage uses it too.
export function hutShadow(x0, y0, w, d) {
  const xr = x0 + w, yf = y0 + d;
  ctx.fillStyle = 'rgba(52,74,108,.24)';
  ctx.beginPath(); ctx.moveTo(xr, y0); ctx.lineTo(xr + 11, y0 + 8); ctx.lineTo(xr + 11, yf + 4); ctx.lineTo(xr, yf); ctx.closePath(); ctx.fill();
  const g = ctx.createLinearGradient(0, yf - 0.5, 0, yf + 5);
  g.addColorStop(0, 'rgba(24,34,54,.5)'); g.addColorStop(0.35, 'rgba(36,52,80,.22)'); g.addColorStop(1, 'rgba(52,74,108,0)');
  ctx.fillStyle = g; ctx.fillRect(x0 - 1, yf - 0.5, w + 2, 5.5);
}
// Snow banked against the foot of a wall (upright space; gy: where the wall meets the ground). It
// covers the hard bottom edge of the picture, so the wall goes INTO the snow. `gap`: [from, to] left
// clear, where people have trodden it down at the door. The lumps are fixed by where the wall stands.
export function snowBank(x0, x1, gy, gap, alpha) {
  // a low, uneven drift: long shallow swells of different heights, not a row of lumps
  const draw = (a, b) => {
    if (b - a < 2) return;
    const hgt = x => { const r = Math.sin((x * 0.37 + gy) * 12.9898) * 43758.5453; return 0.9 + (r - Math.floor(r)) * 1.7; };
    ctx.beginPath(); ctx.moveTo(a - 3, gy + 1.8); ctx.lineTo(a - 3, gy + 0.2);
    let x = a, y = gy - hgt(a);
    ctx.quadraticCurveTo(a - 2.5, y, a, y);
    while (x < b) {
      const r = Math.sin((x * 0.71 + gy) * 78.233) * 43758.5453, step = 11 + (r - Math.floor(r)) * 12;
      const nx = Math.min(b, x + step), ny = gy - hgt(nx);
      ctx.bezierCurveTo(x + (nx - x) * 0.4, y - 0.5, x + (nx - x) * 0.6, ny - 0.5, nx, ny);
      x = nx; y = ny;
    }
    ctx.quadraticCurveTo(b + 2.5, y, b + 3, gy + 0.2); ctx.lineTo(b + 3, gy + 1.8); ctx.closePath(); ctx.fill();
  };
  ctx.globalAlpha = alpha;
  for (const [col, lift] of [['#b9c8da', 0], ['#eef3f8', 0.7]]) {     // a blue under-edge, then the lit snow
    ctx.fillStyle = col; ctx.save(); ctx.translate(0, lift);
    if (gap) { draw(x0, gap[0]); draw(gap[1], x1); } else draw(x0, x1);
    ctx.restore();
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
  hutShadow(h.x - HUT_W / 2, h.y - HUT_D / 2, HUT_W, HUT_D);
  ctx.fillStyle = '#b89a78'; ctx.fillRect(h.x - HUT_W / 2, h.y - HUT_D / 2, HUT_W, HUT_D);
  ctx.strokeStyle = 'rgba(90,64,44,.35)'; ctx.lineWidth = 1;
  for (let i = 1; i < 6; i++) { const x = h.x - HUT_W / 2 + i * HUT_W / 6; ctx.beginPath(); ctx.moveTo(x, h.y - HUT_D / 2); ctx.lineTo(x, h.y + HUT_D / 2); ctx.stroke(); }
  ctx.strokeStyle = L.trim; ctx.lineWidth = 3; ctx.strokeRect(h.x - HUT_W / 2, h.y - HUT_D / 2, HUT_W, HUT_D);
  const d = doorOf(h.kind);
  ctx.fillStyle = '#d9c7ae'; ctx.fillRect(h.x + d.off - d.hw, h.y + HUT_D / 2 - 2, d.hw * 2, 9);   // the doorstep, as wide as the door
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
  const dr = doorOf(h.kind), dx = h.x + dr.off;
  ctx.fillStyle = L.trim; ctx.fillRect(dx - dr.hw, yf - DOOR_H, dr.hw * 2, DOOR_H);
  ctx.fillStyle = '#1d2a3a'; ctx.fillRect(dx - dr.hw + 2, yf - DOOR_H + 2, dr.hw * 2 - 4, DOOR_H - 2);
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
  // snow banked against the foot of the front wall, trodden clear at the door
  const dd = doorOf(h.kind);
  snowBank(x0, x0 + HUT_W, yf, [h.x + dd.off - dd.hw - 1.5, h.x + dd.off + dd.hw + 1.5], a);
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
