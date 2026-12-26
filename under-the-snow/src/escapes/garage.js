// The snowmobile garage: a locked garage. With everyone there, the locksmith forces the door
// (a loud job), and you all ride out on the snowmobiles inside.
import { buzz } from '../run.js';
import { hutShadow, snowBank } from '../world/buildings.js';
import { drawGenRect, genHas, genMeta } from '../world/gen.js';
import { noiseHit, sfx, startEngine, tone } from '../core/audio.js';
import { crack } from '../core/fx.js';
import { G } from '../core/state.js';
import { clamp, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { finish } from '../level.js';
import { ESCAPES } from '../registry.js';
import { EXIT_R, beginEnding, boardAll, drawExitRings, exitMarker, exitPlace, exitUpdate, snapNearest } from './common.js';

export const GARAGE_TIME = 26;       // seconds of forcing the door it takes in all (progress is kept while it's stopped)
export const GARAGE_HEAR = 1500;     // how far off a monster hears the banging
export const GARAGE_GUARD = 140;     // a monster this close to the door stops the work
export const SLED_SPEED = 300;       // how fast the snowmobiles leave
const GW = 190, GH = 74, DW = 96, DH = 50;   // the garage and its door, as drawn

const forced = () => clamp(G.fix.done / GARAGE_TIME, 0, 1);       // how far the door has been forced, 0 to 1
// where the locksmith works: at the left-hand corner of the door, with a crowbar
const doorSpot = () => ({ x: G.pad.x - DW / 2 - 4, y: G.pad.y + 8 });
// how many snowmobiles it takes: two people on each
const sledCount = () => Math.ceil((G.party.length + 1) / 2);

function update(dt) {
  return exitUpdate(dt, {
    startText: 'The locksmith is forcing the garage door. Keep {hunters} away from it!',
    selfText: "The locksmith has been taken, so you'll have to force the door yourself. Stand at the door and tap the bar when the marker is in the green. A miss is loud. Tap one of your team at the top to send them out as a decoy, and again to call them back.",
    pauseText: 'Work on the door stopped: {monster} is too close. Draw it away',
    doneText: 'The door is open! Get back to the garage',
    onTick(job) {
      const dPad = Math.hypot(G.player.x - G.pad.x, G.player.y - G.pad.y), vol = clamp(1 - dPad / 900, 0.12, 1);
      // a bang on sheet steel, and the door shudders
      if (dPad < 900) { tone(rand(150, 190), 70, 0.3 * vol, 0.16, 'square'); noiseHit(rand(900, 1500), 3, 0.3 * vol, 0.12); noiseHit(260, 0.8, 0.2 * vol, 0.2, 'lowpass'); }
      job.jolt = 1;
      G.rings.push({ x: G.pad.x, y: G.pad.y, t: G.t });
      for (let i = 0; i < 2; i++) G.zaps.push({ x0: G.pad.x - DW / 2 + rand(-4, 6), y0: G.pad.y + 2, x1: G.pad.x - DW / 2 + rand(-16, 18), y1: G.pad.y + 2 + rand(-8, 8), t: G.t, small: true, up: rand(4, 22) });
    },
    step(job, dtt) { job.jolt = Math.max(0, (job.jolt || 0) - dtt * 6); },
    onDone() { G.fix.label = 'Garage door'; }
  });
}

// The door is open. Everyone runs in, engines start, and the snowmobiles burst out in a line and
// ride off down the slope, two to a machine, with a leviathan coming up behind and falling short.
function startEnding() {
  beginEnding({ sleds: [...Array(sledCount())].map((_, i) => ({ go: 1.75 + i * 0.3, d: 0, out: false })) });
}
// where a snowmobile is: straight out of the door, then curving away down the slope to the right
function sledAt(s) {
  const d = s.d, turn = Math.max(0, d - 70);
  return { x: G.pad.x + turn * 0.62 + Math.sin(d * 0.012) * 10, y: G.pad.y - 22 + Math.min(d, 70) + turn * 0.78 };
}
function updateEnding(dt) {
  const e = G.end, pd = G.pad;
  e.t += dt;
  boardAll(dt, { x: pd.x, y: pd.y - 14 });
  if (e.t > 1 && !e.eng) { e.eng = true; startEngine(); }
  for (const s of e.sleds) {
    if (e.t < s.go) continue;
    if (!s.out) { s.out = true; sfx.boost(); crack(pd.x, pd.y + 6, 5, 110); G.shake = Math.max(G.shake, 3); }
    s.d += Math.min(SLED_SPEED, 90 + (e.t - s.go) * 420) * dt;
    const q = sledAt(s);
    if (s.d < 1500) for (let i = 0; i < 2; i++) G.parts.push({ x: q.x - 12 + rand(-6, 6), y: q.y - 10 + rand(-6, 6), vx: rand(-90, -20), vy: rand(-90, -20), life: 0.6, max: 0.6, r: rand(2, 4) });
  }
  const lastGo = e.sleds[e.sleds.length - 1].go;
  if (e.t > lastGo + 0.75 && !e.bit) { e.bit = true; snapNearest(pd.x - 86, pd.y + 150, pd.x + 60, pd.y + 150); }
  if (e.t > lastGo + 1.22 && !e.snap) {
    e.snap = true; sfx.snap(); G.shake = 9; buzz('heavy');
    G.pops.push({ x: pd.x + 50, y: pd.y + 110, t: G.t, text: 'MISSED!', long: true });
  }
  if (e.t > lastGo + 3.9) finish(true);
}

// the building's shadow and the packed snow in front of the door
export function garageShadow(pd) {
  hutShadow(pd.x - GW / 2, pd.y - 62, GW, 62);        // to the right and at the wall's foot only (world/buildings.js)
  ctx.fillStyle = 'rgba(160,178,200,.4)'; ctx.beginPath(); ctx.ellipse(pd.x, pd.y + 26, DW * 0.62, 26, 0, 0, 7); ctx.fill();
}
function drawFlat() {
  const pd = G.pad, e = G.end;
  drawExitRings(pd, EXIT_R + 20);
  garageShadow(pd);
  if (e) for (const s of e.sleds) {
    if (!s.out) continue;
    // the track each one leaves, and its shadow
    ctx.strokeStyle = 'rgba(92,120,158,.5)'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath();
    for (let d = 0; d <= s.d; d += 24) { const q = sledAt({ d }); d ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }
    ctx.stroke();
    const q = sledAt(s);
    ctx.fillStyle = 'rgba(30,40,58,.3)'; ctx.beginPath(); ctx.ellipse(q.x + 6, q.y + 6, 20, 8, 0.5, 0, 7); ctx.fill();
  }
}

// one snowmobile and the two on it, heading down and to the right
function drawSled(q, riders) {
  const x = q.x, y = Y(q.y);
  ctx.save(); ctx.translate(x, y); ctx.rotate(0.42);
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-18, 2); ctx.lineTo(20, 2); ctx.lineTo(25, -2); ctx.stroke();                 // ski and track
  ctx.fillStyle = '#1f6fd0'; ctx.beginPath(); ctx.moveTo(-16, 0); ctx.lineTo(-16, -9); ctx.lineTo(4, -11); ctx.lineTo(18, -6); ctx.lineTo(20, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8d4f2'; ctx.beginPath(); ctx.moveTo(6, -11); ctx.lineTo(10, -19); ctx.lineTo(13, -18); ctx.lineTo(13, -8); ctx.closePath(); ctx.fill();   // windscreen
  ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(20, -4, 2.4, 0, 7); ctx.fill();                       // headlight
  ctx.fillStyle = 'rgba(255,236,150,.22)'; ctx.beginPath(); ctx.moveTo(21, -4); ctx.lineTo(74, -20); ctx.lineTo(74, 12); ctx.closePath(); ctx.fill();
  // the riders: coats, heads and hats
  riders.forEach((r, i) => {
    const rx = 2 - i * 11;
    // (sized to the people as they are drawn now: see PERSON_SCALE in party/figure.js)
    ctx.fillStyle = r.coat; ctx.beginPath(); ctx.ellipse(rx, -12.5, 4, 5.2, 0.25, 0, 7); ctx.fill();
    ctx.fillStyle = '#f0d3b8'; ctx.beginPath(); ctx.arc(rx + 1.5, -19.6, 3.1, 0, 7); ctx.fill();
    ctx.fillStyle = r.hat; ctx.beginPath(); ctx.arc(rx + 1.5, -20.6, 3.4, Math.PI, Math.PI * 2); ctx.fill();
  });
  ctx.restore();
}

// The garage, seen from the front. (pad.x, pad.y) is the middle of the door's sill.
// (`empty`: the door up and nothing inside, for an attempt after the snowmobiles have gone: escapes/gone.js)
// (`at`: another garage somewhere else, { x, y, k (how far its door is up), jolt }: the one with your snowmobile, sled/ferry.js)
export function drawGarage(empty, at) {
  const pd = at || G.pad, e = at ? null : G.end, x = pd.x, gy = Y(pd.y);
  const k = at ? at.k : e || empty === true ? 1 : forced(), jolt = at ? at.jolt : empty === true ? 0 : (G.fix.jolt || 0) * (G.fix.on ? 1 : 0);
  ctx.save(); ctx.translate(x, gy);
  // The photographed garage: its front wall in three pieces (left of the door, the door's own
  // width, right of it), so the wall is the real width and the doorway is exactly the real one.
  // The roller door itself is still drawn below, since it bends, rattles and rolls up.
  const photo = genHas('garage');
  if (photo) {
    const s = genMeta('garage'), m = s.m, side = (GW - DW) / 2, top = -GH - 16;
    // across: [picture from, picture to, drawn from, drawn width]; down: the same, split at the top of the door
    const cols = [[0, m.dx0, -GW / 2 - m.x0 * side / (m.dx0 - m.x0), m.dx0 * side / (m.dx0 - m.x0)], [m.dx0, m.dx1, -DW / 2, DW], [m.dx1, s.w, DW / 2, (s.w - m.dx1) * side / (m.x1 - m.dx1)]];
    const rows = [[0, m.dy0, top, -DH - top], [m.dy0, s.h, -DH, DH + 1.5]];
    for (const [sx0, sx1, dx, dw] of cols) for (const [sy0, sy1, dy, dh] of rows) drawGenRect('garage', sx0, sy0, sx1, sy1, dx - 0.2, dy - 0.2, dw + 0.4, dh + 0.4);
  } else {
  ctx.fillStyle = '#7b6a58'; ctx.fillRect(-GW / 2, -GH, GW, GH);
  ctx.fillStyle = '#6a5a4a'; for (let i = 0; i < 6; i++) ctx.fillRect(-GW / 2, -GH + 12 + i * 11, GW, 1.4);
  ctx.fillStyle = '#4d4338'; ctx.fillRect(-GW / 2 - 6, -GH - 6, GW + 12, 9);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(-GW / 2 - 8, -GH - 5);
  for (let px = -GW / 2 - 8; px <= GW / 2 + 8; px += 12) ctx.lineTo(px, -GH - 13 - 3 * Math.sin(px * 0.07 + 1));
  ctx.lineTo(GW / 2 + 8, -GH - 5); ctx.closePath(); ctx.fill();
  }
  // the sign over the door: a snowmobile
  ctx.fillStyle = '#f2c230'; ctx.fillRect(-26, -GH + 3, 52, 14);
  ctx.fillStyle = '#2b3442'; ctx.beginPath(); ctx.moveTo(-12, -GH + 13); ctx.lineTo(-12, -GH + 9); ctx.lineTo(0, -GH + 7); ctx.lineTo(9, -GH + 10); ctx.lineTo(11, -GH + 13); ctx.closePath(); ctx.fill();
  ctx.fillRect(-15, -GH + 14, 28, 1.6);
  // a small window with a light on once it's open
  if (!photo) { ctx.fillStyle = k >= 1 ? '#ffe08a' : '#3a4658'; ctx.fillRect(GW / 2 - 30, -GH + 26, 16, 14); }
  // the doorway: dark inside, snowmobiles waiting in it
  ctx.fillStyle = '#161c26'; ctx.fillRect(-DW / 2, -DH, DW, DH);
  const lift = k * DH * 0.9;                                    // how far the bottom of the door has come up
  if (lift > 6 && !(e && e.t > 1.6) && empty !== true) {
    ctx.save(); ctx.beginPath(); ctx.rect(-DW / 2, -lift, DW, lift); ctx.clip();
    for (const sx of [-26, 6]) {
      ctx.fillStyle = '#1f6fd0'; ctx.beginPath(); ctx.moveTo(sx - 12, -3); ctx.lineTo(sx - 12, -11); ctx.lineTo(sx + 4, -13); ctx.lineTo(sx + 16, -8); ctx.lineTo(sx + 18, -3); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(sx + 17, -6, 2, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
  // the roller door: it bends up from the corner he's working on, then rattles up out of the way
  const left = -lift - jolt * 2.5, right = -lift * (k < 1 ? 0.55 + 0.45 * k : 1) + jolt * 1.5;
  ctx.fillStyle = photo ? '#66757c' : '#9aa7b5';
  ctx.beginPath(); ctx.moveTo(-DW / 2, -DH); ctx.lineTo(DW / 2, -DH); ctx.lineTo(DW / 2, right); ctx.lineTo(-DW / 2, left); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = photo ? '#4c595f' : '#7b8898'; ctx.lineWidth = 1.2;
  for (let i = 1, n = photo ? 13 : 7; i < n; i++) {
    const f = i / n; ctx.beginPath(); ctx.moveTo(-DW / 2, -DH + (left + DH) * f); ctx.lineTo(DW / 2, -DH + (right + DH) * f); ctx.stroke();
  }
  ctx.strokeStyle = photo ? '#23262a' : '#4d4338'; ctx.lineWidth = photo ? 2 : 3; ctx.strokeRect(-DW / 2 - 1.5, -DH - 1.5, DW + 3, DH + 1.5);
  if (k < 1) {
    // the padlock, until it gives
    ctx.fillStyle = '#f2c230'; ctx.fillRect(-4, Math.min(-4, (left + right) / 2 - 9), 8, 7);
    ctx.strokeStyle = '#8a6410'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, Math.min(-4, (left + right) / 2 - 9), 3, Math.PI, Math.PI * 2); ctx.stroke();
  }
  snowBank(-GW / 2, GW / 2, 0, [-DW / 2 - 2, DW / 2 + 2], 1); ctx.globalAlpha = 1;   // snow against the wall either side of the door
  ctx.restore();
}

export const garage = {
  id: 'garage', name: 'Snowmobile garage',
  requires: ['lock'],
  winText: 'Everyone rode out on the snowmobiles.',
  goText: 'Everyone found: get to the snowmobile garage',
  tag: 'G', readyText: 'Open: get to the garage',
  goneText: 'The snowmobiles have gone.',
  // the loud job (see job.js). minigame: for when you have to do it yourself.
  job: {
    label: 'Forcing the garage door', total: GARAGE_TIME, hear: GARAGE_HEAR, guard: GARAGE_GUARD, performer: 'lock',
    minigame: { kind: 'timing', prompt: 'Heave when the crowbar bites', hits: 10, zone: 0.2, speed: 1.2 }
  },
  place: start => exitPlace(start),
  // the building is solid to monsters (monsters/walls.js); its front wall stands just behind the door spot
  solid: () => ({ x: G.pad.x, y: G.pad.y - 34, hw: GW / 2, hd: 14, top: GH }),
  workSpot: doorSpot,
  update,
  ending: { start: startEnding, update: updateEnding },
  visible: () => vis(G.pad.x, G.pad.y, 320) || !!G.end,
  marker: () => exitMarker('G'),
  drawFlat,
  drawUpright(put) {
    put(G.pad.y - 1, () => drawGarage());
    const e = G.end;
    if (!e) return;
    // who's on which machine: you and the team, two by two, in the order they ran in
    const riders = [{ coat: '#1d2a3a', hat: '#d83a2e' }, ...G.party.map(f => ({ coat: f.role.id === 'medic' ? '#f4f6f8' : f.role.color, hat: '#1d2a3a' }))];
    e.sleds.forEach((s, i) => { if (s.out) { const q = sledAt(s); put(Math.max(q.y, G.pad.y + 1), () => drawSled(q, riders.slice(i * 2, i * 2 + 2))); } });
  }
};
ESCAPES.garage = garage;
