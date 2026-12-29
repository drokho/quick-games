// COCOONS. Someone a monster dragged away on an earlier attempt at this level isn't in a hut any
// more: they're in a cocoon of packed snow and ice, half-buried in a churned hollow somewhere on
// the map. The tracker points to it in their colour with a cocoon badge. To get them out you camp
// on it the way you dig a bump: stand on it and keep still. It takes COCOON_TIME seconds IN ALL:
// step off (to get warm, or because something is coming) and the progress is kept for the rest
// of the mission. Breaking it scrapes and cracks: a monster close by hears it, like digging.
//   G.cocoons: [{ role, x, y, t (seconds of work done), freed, a (the way the drag marks lead in), v }]
//   G.cocoon:  the one being worked on this frame, or null
// Which people are in one comes from the level's `attempt.cocoons` (set from the save by meta/flow.js).
// Every level also has one person who was in a cocoon before you ever got there (the level's `cocooned`,
// the owner's rule of 2026-12-24): they are in `attempt.found` too, and their cocoon has `start: true`.
// Nothing else about that cocoon is different. Anyone broken out says one short line (HEARD) on their card.
import { buzz } from '../run.js';
import { noiseHit, sfx, tone } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { clamp, dist, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { SPRITE_H, SPRITE_W, sprite } from '../meta/sprites.js';
import { dropping } from '../party/player.js';
import { joinParty } from '../party/train.js';
import { tutCocoon } from '../core/tutorial.js';
import { mustWait, plan, roadAt } from '../sled/ferry.js';
import { easeCocoon } from '../sled/ease.js';
import { riding } from '../sled/ride.js';
import { heardLine } from '../monsters/lore.js';
import { PEOPLE } from '../registry.js';
import { HUT_D, HUT_W } from './buildings.js';
import { MAP_H, MAP_W } from './map.js';
import { bareIce, thinAt } from './terrain/lake.js';

export const COCOON_TIME = 15;       // seconds of standing still on it, in all, to break someone out
export const cocoonTime = () => easeCocoon(COCOON_TIME);       // (shorter on level 1: sled/ease.js)
export const COCOON_R = 24;          // how close to its middle you have to stand
export const COCOON_HINT = 110;      // this close to one for the first time, a card says what it is
export const START_NEAR = 240;       // a cocoon someone starts the level in is no farther than this from a supply building's door
export const COCOON_STAGES = 5;      // pictures of it from whole (0) to nearly open (4)

// (called from makeMap() once the level's ground is laid out) a place for each person taken before
export function placeCocoons(start) {
  G.cocoons = []; G.cocoon = null; G.cocoonTold = false;
  const pd = G.pad;
  const found = (G.attempt && G.attempt.found) || [], ferry = !!G.level.ferry && G.level.id !== 'level-1';
  for (const id of (G.attempt && G.attempt.cocoons) || []) {
    const role = PEOPLE[id];
    if (!role || !G.roles.includes(role)) continue;
    let spot = null;
    for (let i = 0; i < 900 && !spot; i++) {
      const e = i > 600 ? 0.4 : i > 300 ? 0.7 : 1;
      const x = rand(200, MAP_W - 200), y = rand(460, MAP_H - 320);
      if (Math.hypot(x - start.x, y - start.y) < 1100 * e || Math.hypot(x - pd.x, y - pd.y) < (ferry ? 1300 : 800) * e) continue;       // away from where you land and the way out
      if (G.huts.some(h => Math.abs(h.x - x) < HUT_W / 2 + 90 && Math.abs(h.y - y) < HUT_D / 2 + 90)) continue;      // clear of every building
      if (G.huts.some(h => h.role && Math.hypot(h.x - x, h.y - y) < Math.max(700 * e, ferry ? 500 : 0))) continue;                                // not beside someone's hut
      if (G.cocoons.some(c => Math.hypot(c.x - x, c.y - y) < 900 * e)) continue;
      if (ferry && (Math.hypot(x - pd.x, y - pd.y) > plan().ring[1] || (G.road && Math.abs(x - roadAt(y)) < 200))) continue;        // (on the snowmobile: no further out than anyone else, and not on the road)
      // someone who was in one before you came lies within reach of a supply building: somewhere to get out of the
      // cold and out of hearing between spells of work (the limit goes if nowhere fits)
      if (found.includes(id) && i <= 600 && !G.huts.some(h => !h.role && Math.hypot(h.x - x, h.y + HUT_D / 2 - y) < START_NEAR)) continue;
      // on a lake: on the shore or a drift, never bare or thin ice
      if ([[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40]].some(([dx, dy]) => bareIce(x + dx, y + dy) || thinAt(x + dx, y + dy))) continue;
      spot = { x, y };
    }
    if (!spot) spot = { x: clamp(start.x + rand(-400, 400), 200, MAP_W - 200), y: MAP_H / 2 };
    G.cocoons.push({ role, x: spot.x, y: spot.y, t: 0, freed: false, a: rand(0, 6.283), v: Math.random(), tick: 0, start: found.includes(id) });
  }
  // nothing else stands in the hollow
  for (const c of G.cocoons) {
    G.bumps = G.bumps.filter((b, i) => i === 0 || Math.hypot(b.x - c.x, b.y - c.y) > 80);
    // (a tree just down the screen from it would stand in front of it: the view is tilted)
    G.scenery = G.scenery.filter(s => Math.hypot(s.x - c.x, s.y - c.y) > 56 && !(Math.abs(s.x - c.x) < 46 && s.y > c.y && s.y < c.y + 130));
  }
}

// (every frame, right after updateDig) working on one: stand on it and keep still. While you are at it you do not get
// colder (updateWarmth in party/player.js reads G.cocoon): the card says to stand still until it breaks, and at the usual cold that
// killed you 4 seconds before it did
export function updateCocoons(dt) {
  G.cocoon = null;
  if (!G.cocoons || !G.cocoons.length) return;
  const p = G.player;
  if (!F.playing || dropping() || !G.started) return;
  for (const c of G.cocoons) {
    if (c.freed || riding()) continue;
    const d = dist(c, p);
    if (d < COCOON_HINT && mustWait(c, c.role)) continue;                     // (on the snowmobile: one passenger at a time)
    if (!G.cocoonTold && d < COCOON_HINT) {
      G.cocoonTold = true;
      const first = tutCocoon(c);            // the first play explains what a cocoon is (core/tutorial.js)
      if (first) note(first.text, first.opts);
      else note(`That is ${c.role.the}, in a cocoon${c.start ? ', alive' : ''}. Stand on the cocoon and keep still to break them out: ${cocoonTime()} seconds in all. You can step away and come back, the cracks stay. Breaking a cocoon is cold work, and any monster close by will hear it.`);
    }
    if (d >= COCOON_R || F.dir) continue;
    G.cocoon = c; G.digging = true;              // (heard like digging: monsters/noise.js, DIG_HEAR)
    const was = Math.floor(c.t);
    c.t += dt; c.tick -= dt;
    if (c.tick <= 0) {
      c.tick = 0.21; sfx.scrape();
      for (let i = 0; i < 2; i++) { const a = rand(-2.7, -0.4); G.parts.push({ x: c.x + rand(-9, 9), y: c.y, vx: Math.cos(a) * rand(30, 80), vy: rand(-14, 14), life: 0.45, max: 0.45, r: rand(1.1, 2.4), z: rand(8, 26) }); }
    }
    if (Math.floor(c.t) > was && c.t < cocoonTime()) {
      // another second done: a crack, and chips of ice
      noiseHit(rand(2200, 3200), 6, 0.2, 0.07); tone(rand(520, 700), 180, 0.1, 0.09, 'square'); buzz('light');
      crack(c.x, c.y, 2, 70); G.shake = Math.max(G.shake, 1.5);
    }
    if (c.t >= cocoonTime()) breakOut(c);
  }
}
function breakOut(c) {
  c.t = cocoonTime(); c.freed = true; c.openT = G.t; G.cocoon = null;
  puff(c.x, c.y, 26, 150, 0.8); crack(c.x, c.y, 14, 150); G.shake = Math.max(G.shake, 7);
  noiseHit(1800, 3, 0.4, 0.3); tone(300, 90, 0.25, 0.3, 'sawtooth');
  (G.freed || (G.freed = [])).push(c.role.id);
  const said = heardLine(c.role.id);
  joinParty(c.role, c.x + 16, c.y + 8, `${c.role.name} is out of the cocoon${c.start ? '' : ' and with you again'}.\n\n"${said}"\n\n${c.role.joinText.charAt(0).toUpperCase() + c.role.joinText.slice(1)}`, c.role.name.toUpperCase() + ' IS FREE', 'cocoon', { start: c.start, said });
  hud();
}
// (tests) break one open now
export function freeCocoon(id) { const c = (G.cocoons || []).find(q => q.role.id === id && !q.freed); if (c) breakOut(c); return !!c; }

// ---------- drawing ----------
// The cocoon is drawn large on a master canvas (MASTER times the size it's shown), shrunk with
// smoothing to SHARP times that size, and kept: one picture for each person and each stage.
const MASTER = 8, SHARP = 3, CW = 64, CH = 72, BASE = 60;   // the picture's size in world units, and how far down its ground line is
const cache = {};
function picture(role, stage) {
  const key = role.id + ':' + stage;
  if (cache[key]) return cache[key];
  const who = sprite(role.id, 4);               // the person, as the game draws them (their own `look`)
  const m = document.createElement('canvas'); m.width = CW * MASTER; m.height = CH * MASTER;
  const x = m.getContext('2d');
  x.scale(MASTER, MASTER);
  const open = stage >= COCOON_STAGES;          // broken open: only the lower shell is left
  const k = clamp(stage / (COCOON_STAGES - 1), 0, 1), cx = CW / 2, cy = BASE - 24;
  let seed = 7 + role.id.charCodeAt(0) * 13 + stage * 0;   // (the same strands and frost at every stage, so only the cracks change)
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const egg = () => { x.beginPath(); x.ellipse(cx, cy, 16.5, 24, 0.16, 0, 7); };
  x.save();
  if (open) { x.beginPath(); x.rect(0, cy + 6, CW, CH); x.clip(); }
  // the shell: packed snow, blue in its shadows
  egg();
  const g = x.createRadialGradient(cx - 6, cy - 10, 2, cx, cy, 28);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#e3ecf5'); g.addColorStop(1, '#9db3cd');
  x.fillStyle = g; x.fill();
  if (!open) {
    // who is inside: faint through the ice at first, clearer as it cracks
    x.save(); egg(); x.clip();
    x.globalAlpha = 0.2 + 0.5 * k;
    const sw = SPRITE_W * 0.86, sh = SPRITE_H * 0.86;
    x.translate(cx + 1, cy + 1); x.rotate(0.16); x.drawImage(who, -sw / 2, -sh / 2 - 1, sw, sh);
    x.restore();
    // a milky skin of ice over them, thinner as it cracks
    egg(); x.fillStyle = `rgba(232,241,250,${0.42 - 0.3 * k})`; x.fill();
  }
  // frost crust: a scatter of pale grains, and darker pits
  x.save(); egg(); x.clip();
  for (let i = 0; i < 150; i++) {
    const a = rnd() * 6.283, r = Math.sqrt(rnd()), px = cx + Math.cos(a) * r * 17, py = cy + Math.sin(a) * r * 25;
    x.fillStyle = rnd() < 0.7 ? `rgba(255,255,255,${0.25 + rnd() * 0.5})` : `rgba(110,138,172,${0.12 + rnd() * 0.2})`;
    x.beginPath(); x.arc(px, py, 0.35 + rnd() * 0.9, 0, 7); x.fill();
  }
  // strands of ice wound round it
  x.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const y0 = cy - 22 + i * 5.4 + rnd() * 2, bend = 3 + rnd() * 5, tilt = (rnd() - 0.5) * 7;
    x.strokeStyle = `rgba(255,255,255,${0.55 + rnd() * 0.35})`; x.lineWidth = 0.7 + rnd() * 0.9;
    x.beginPath(); x.moveTo(cx - 20, y0 - tilt); x.quadraticCurveTo(cx, y0 + bend, cx + 20, y0 + tilt); x.stroke();
    x.strokeStyle = 'rgba(96,124,160,.28)'; x.lineWidth = 0.5;
    x.beginPath(); x.moveTo(cx - 20, y0 - tilt + 1.1); x.quadraticCurveTo(cx, y0 + bend + 1.1, cx + 20, y0 + tilt + 1.1); x.stroke();
  }
  // the cracks: more of them, longer and wider, at each stage
  let cs = 99 + role.id.charCodeAt(0);
  const crnd = () => { cs = (cs * 16807) % 2147483647; return cs / 2147483647; };
  const lines = open ? 9 : Math.round(k * 8);
  for (let i = 0; i < 9; i++) {
    let px = cx - 9 + crnd() * 18, py = cy - 20 + crnd() * 14, a = 1.2 + crnd() * 0.9, steps = 5 + Math.floor(crnd() * 5);
    const pts = [[px, py]];
    for (let n = 0; n < steps; n++) { a += (crnd() - 0.5) * 1.6; px += Math.cos(a) * (2.4 + crnd() * 2.6); py += Math.sin(a) * (2.4 + crnd() * 2.6) + 1.2; pts.push([px, py]); }
    if (i >= lines) continue;
    const upTo = Math.max(2, Math.round(pts.length * clamp(0.45 + k * 0.7, 0, 1)));
    x.strokeStyle = 'rgba(38,58,92,.85)'; x.lineWidth = 0.7 + k * 0.7; x.lineJoin = 'round';
    x.beginPath(); pts.slice(0, upTo).forEach((q, n) => n ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.stroke();
    x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 0.35;
    x.beginPath(); pts.slice(0, upTo).forEach((q, n) => n ? x.lineTo(q[0] + 0.7, q[1] + 0.2) : x.moveTo(q[0] + 0.7, q[1] + 0.2)); x.stroke();
  }
  x.restore();
  // its edge
  x.strokeStyle = 'rgba(70,98,138,.75)'; x.lineWidth = 1;
  if (open) {
    // the broken rim: a jagged line of shards across the top of what's left
    x.fillStyle = '#eef4fa'; x.beginPath(); x.moveTo(cx - 16, cy + 7);
    for (let i = 0; i <= 8; i++) x.lineTo(cx - 16 + i * 4, cy + 7 - (i % 2 ? 6 + (i * 37 % 5) : 0));
    x.lineTo(cx + 16, cy + 7); x.closePath(); x.fill(); x.stroke();
    x.fillStyle = 'rgba(30,44,70,.55)'; x.beginPath(); x.ellipse(cx, cy + 9, 12, 3.2, 0, 0, 7); x.fill();
  } else { egg(); x.stroke(); }
  // the hollow's near rim: churned clumps of snow in front, so it sits IN the ground
  for (let i = 0; i < 11; i++) {
    const px = cx - 24 + i * 4.8 + (i * 53 % 3), r = 4.5 + (i * 29 % 4), py = BASE - 1 + (i % 2) * 1.6 - Math.sin(i / 10 * Math.PI) * -2;
    const cg = x.createLinearGradient(px, py - r, px, py + r * 0.4);
    cg.addColorStop(0, '#ffffff'); cg.addColorStop(1, '#b9cade');
    x.fillStyle = cg; x.beginPath(); x.ellipse(px, py, r, r * 0.72, 0, 0, 7); x.fill();
    x.strokeStyle = 'rgba(90,116,152,.4)'; x.lineWidth = 0.5; x.beginPath(); x.ellipse(px, py, r, r * 0.72, 0, Math.PI * 1.05, Math.PI * 1.95); x.stroke();
  }
  // shrink it, with smoothing, to what the game draws
  const out = document.createElement('canvas'); out.width = CW * SHARP; out.height = CH * SHARP;
  const o = out.getContext('2d'); o.imageSmoothingEnabled = true; o.imageSmoothingQuality = 'high';
  // (in two steps: a single big reduction skips pixels in some browsers)
  const half = document.createElement('canvas'); half.width = m.width / 2; half.height = m.height / 2;
  const hx = half.getContext('2d'); hx.imageSmoothingEnabled = true; hx.imageSmoothingQuality = 'high'; hx.drawImage(m, 0, 0, half.width, half.height);
  o.drawImage(half, 0, 0, out.width, out.height);
  return (cache[key] = out);
}
export const cocoonStage = c => c.freed ? COCOON_STAGES : Math.min(COCOON_STAGES - 1, Math.floor(c.t / cocoonTime() * COCOON_STAGES));
// (tests, and anything that wants a bigger view) the picture of a cocoon at a stage
export const cocoonPicture = (id, stage) => picture(PEOPLE[id], stage);

// flat on the snow: the churned hollow, the drag marks that lead into it, the ring that fills
export function drawCocoonsFlat() {
  for (const c of G.cocoons || []) {
    if (!vis(c.x, c.y, 160)) continue;
    const ux = Math.cos(c.a), uy = Math.sin(c.a);
    // two furrows, where it was dragged in
    ctx.lineCap = 'round';
    for (const off of [-6, 7]) {
      const ox = -uy * off, oy = ux * off;
      ctx.strokeStyle = 'rgba(250,253,255,.8)'; ctx.lineWidth = 9;
      ctx.beginPath(); ctx.moveTo(c.x + ux * 118 + ox * 2.2, c.y + uy * 118 + oy * 2.2); ctx.quadraticCurveTo(c.x + ux * 60 - uy * 14 + ox, c.y + uy * 60 + ux * 14 + oy, c.x + ux * 14, c.y + uy * 14); ctx.stroke();
      ctx.strokeStyle = 'rgba(92,120,158,.42)'; ctx.lineWidth = 5; ctx.stroke();
    }
    for (let i = 0; i < 6; i++) {
      const d = 26 + i * 15 + (c.v * 97 * (i + 1) % 9), s = ((c.v * 31 * (i + 2)) % 1 - 0.5) * 20;
      const px = c.x + ux * d - uy * s, py = c.y + uy * d + ux * s, r = 2.6 + (i % 3) * 1.1;     // clods of snow kicked up beside them
      ctx.fillStyle = 'rgba(92,120,158,.45)'; ctx.beginPath(); ctx.arc(px + 1.2, py + 1.4, r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(250,253,255,.95)'; ctx.beginPath(); ctx.arc(px, py, r * 0.85, 0, 7); ctx.fill();
    }
    // the hollow: scuffed snow round a dark pit
    ctx.fillStyle = 'rgba(250,253,255,.85)'; ctx.beginPath(); ctx.arc(c.x, c.y, 40, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(120,146,182,.4)'; ctx.beginPath(); ctx.arc(c.x, c.y, 33, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(52,74,108,.5)'; ctx.beginPath(); ctx.arc(c.x + 2, c.y + 1, 25, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(30,44,72,.45)'; ctx.beginPath(); ctx.arc(c.x + 3, c.y + 3, 17, 0, 7); ctx.fill();
    if (c.freed || G.mode !== 'play') continue;
    // how far along it is: a ring in segments, one a second
    if (c.t > 0 || G.cocoon === c || dist(c, G.player) < 70) {
      const n = cocoonTime(), gap = 0.05, step = Math.PI * 2 / n;
      ctx.lineCap = 'butt'; ctx.lineWidth = 5;
      for (let i = 0; i < n; i++) {
        const a0 = -Math.PI / 2 + i * step + gap, full = c.t >= i + 1, part = clamp(c.t - i, 0, 1);
        ctx.strokeStyle = 'rgba(22,32,44,.25)'; ctx.beginPath(); ctx.arc(c.x, c.y, 47, a0, a0 + step - gap * 2); ctx.stroke();
        if (part > 0) { ctx.strokeStyle = full ? c.role.color : '#12827a'; ctx.beginPath(); ctx.arc(c.x, c.y, 47, a0, a0 + (step - gap * 2) * part); ctx.stroke(); }
      }
    }
  }
}
// upright: the cocoon itself, breathing slowly
export function drawCocoons(put) {
  for (const c of G.cocoons || []) {
    if (!vis(c.x, c.y, 120)) continue;
    put(c.y + 6, () => {
      const img = picture(c.role, cocoonStage(c)), work = G.cocoon === c;
      const breath = c.freed ? 1 : 1 + 0.022 * Math.sin(G.t * 1.7 + c.v * 6), jx = work ? rand(-0.7, 0.7) : 0;
      const gx = c.x + jx, gy = Y(c.y) + 8;
      ctx.save(); ctx.translate(gx, gy); ctx.scale(breath, 2 - breath);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, -CW / 2, -BASE, CW, CH);
      ctx.restore();
    });
  }
}
