// The helicopter: with everyone at the pad, the mechanic fixes it (a loud job), then you all fly out.
import { clean } from '../core/look.js';
import { buzz } from '../run.js';
import { drawGen, genHas, genMeta } from '../world/gen.js';
import { AC, sfx, startEngine } from '../core/audio.js';
import { hud } from '../core/hud.js';
import { inp } from '../core/input.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { clamp, dist, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { exitPlace } from './common.js';
import { runJob } from './job.js';
import { beginJob } from './minigame.js';
import { lost } from '../party/losses.js';
import { finish } from '../level.js';
import { allFound, has, member } from '../party/train.js';
import { ESCAPES, MONSTERS } from '../registry.js';
import { hunters, theName } from '../monsters/names.js';
import { FERRY, ferryOff, ferrying } from '../sled/ferry.js';
import { MAP_W } from '../world/map.js';
import { tutFixText, tutGrounded, tutWord } from '../core/tutorial.js';

// The helicopter, the last fight. When you reach the helipad with all four, the mechanic goes to
// the helicopter and starts fixing it by himself, and he stays there when you walk away. Fixing is
// loud: every leviathan that isn't busy with you comes for the pad. While one is inside the ring
// around the pad he ducks down and the work stops, and it will sit there until something louder
// pulls it away. That's your job: make noise somewhere else, and don't get caught.
export const FIX_TIME = 30;          // seconds of fixing it takes in all (progress is kept while it's paused)
export const FIX_HEAR = 1500;        // how far off a leviathan hears the fixing
export const PAD_GUARD = 130;        // a leviathan this close to the pad stops the work
export const PAD_R = 60;             // the helipad's radius

// Where the mechanic stands to work on the helicopter.
export const heliSpot = () => ({ x: G.pad.x + 22, y: G.pad.y - 2 });

// the helipad: with everyone there, the mechanic goes to the helicopter and gets on with it
function update(dt) {
  const p = G.player, playing = F.playing;
  const all = allFound(), fx = G.fix;
  G.atPad = playing && dist(p, G.pad) < (ferrying() ? FERRY.homeR : PAD_R);
  if (G.atPad && !all && G.t > G.padNote && !ferrying()) {
    const missing = G.roles.filter(r => !has(r.id) && !lost(r.id)).map(r => r.the);
    // a card the first time (and whenever the list has changed); after that just a passing line
    const text = 'Still missing: ' + missing.join(', ');
    if (G.missTold !== text) { G.missTold = text; note(text); } else toast(text);
    G.padNote = G.t + 6;
  }
  // someone the helicopter can't do without has been taken (nobody else can fly it): the radio is the only way out
  const grounded = (helicopter.needsAlive || []).filter(lost);
  if (playing && G.atPad && all && grounded.length && G.missTold !== 'grounded') {
    G.missTold = 'grounded';
    const who = `${grounded.map(id => G.roles.find(r => r.id === id).the).join(' and ')} has been taken, and nobody else can fly the helicopter.`.replace(/^t/, 'T');
    const how = tutGrounded(who.replace(/ has been taken.*$/, ''));     // the first play explains the radio here
    if (how) note(how.text, how.opts); else note(who + ' Call for a pickup on the radio.');
  }
  if (playing && G.atPad && all && !grounded.length && !fx.started) {
    // the mechanic gets on with it; or, if he's been taken, you do it yourself (minigame.js)
    if (beginJob(fx) === 'performer') note(tutFixText() || `The mechanic is fixing the helicopter. Keep ${hunters()} away from it!`);   // (the first play says how the last fight works)
    else note(tutWord('self') || "The mechanic has been taken, so you'll have to fix the helicopter yourself. Stand at it and tap the bar when the marker is in the green. A miss is loud. Tap one of your team at the top to send them out as a decoy, and again to call them back.");
    sfx.wrench(); buzz('medium');
    // boosts are how you pull them off the pad and live: say so, once, to someone who turned up with none
    // (the "repair paused" message waits its turn, so this one can be read)
    if (G.boosts < 1) { setTimeout(() => { if (G.mode === 'play' && G.boosts < 1) note('No speed boosts! Supply buildings and bumps have them'); }, 3600); }
  }
  if (playing && fx.started && !fx.ready) {
    // he works whenever he's at the helicopter and no monster is inside the ring
    const m = member(fx.performer);
    runJob(fx, dt, {
      inPlace: () => !!m && dist(m, heliSpot()) < 6,
      onPause(first, by) {
        sfx.door();
        // a card the first time it happens in a run; after that the red bar and ring say it without stopping the fight
        if (first) note(tutWord('paused') || `Repair paused: ${theName(by)} is too close. Draw it away`);
      },
      onTick() {
      // (it's quieter from far away, so you can tell it's still going without it drowning everything)
      const dPad = dist(p, G.pad); if (dPad < 900) sfx.clank(clamp(1 - dPad / 900, 0.12, 1));
      const s = heliSpot();
      G.rings.push({ x: G.pad.x, y: G.pad.y - 18, t: G.t });
      for (let i = 0; i < 3; i++) G.zaps.push({ x0: s.x - 14 + rand(-8, 8), y0: s.y - 8, x1: s.x - 14 + rand(-22, 22), y1: s.y - 8 + rand(-10, 10), t: G.t, small: true, up: rand(14, 30) });
      },
      onDone() {
      for (const b of G.beasts) b.camp = false;
      note('Helicopter fixed! Get back to it'); sfx.join(); buzz('medium');
      }
    });
  }
  if (playing && fx.ready && G.atPad) { startEnding(); return 'ending'; }
}

// The helicopter is fixed. Everyone runs for it and climbs in, the rotor winds up, it lifts off,
// and a leviathan bursts out of the snow, snaps at it and just misses. Nothing can hurt you now.
export function startEnding() {
  ferryOff();
  G.mode = 'ending'; G.fix.on = false; G.fix.paused = false; G.lure = null; G.shot = null; G.slow = 0; inp.active = false; inp.keys.clear();
  G.end = { t: 0, spin: 0, rot: 0, z: 0, dx: 0, eng: false, bit: false, snap: false };
  for (const b of G.beasts) MONSTERS[b.type].standDown(b);
  toast('Everybody in!'); sfx.join(); hud();
}
export function updateEnding(dt) {
  const e = G.end, pd = G.pad, p = G.player, door = { x: pd.x - 6, y: pd.y - 10 };
  e.t += dt;
  // everyone runs for the door, one after another, and is gone once they reach it
  [p, ...G.party].forEach((f, i) => {
    if (f.gone || e.t < i * 0.16) { f.moving = false; return; }
    const dx = door.x - f.x, dy = door.y - f.y, d = Math.hypot(dx, dy), step = 150 * dt;
    if (d <= step + 5) { f.gone = true; f.moving = false; if (AC) sfx.door(); return; }
    f.x += dx / d * step; f.y += dy / d * step; f.fx = Math.sign(dx) || 1; f.moving = true;
  });
  if (p.moving) p.walk += dt * 14;
  if (e.t > 1 && !e.eng) { e.eng = true; startEngine(); }
  e.spin = clamp((e.t - 1) / 1.6, 0, 1); e.rot += dt * (1 + e.spin * 46);
  const u = Math.max(0, e.t - 2.6);
  e.z = 60 * u * u; e.dx = 26 * u * u;
  if (e.t > 3.2 && !e.bit && G.beasts.length) {
    // the nearest leviathan comes up from under the pad's edge and goes for it
    e.bit = true;
    const b = [...G.beasts].sort((a, c) => dist(a, pd) - dist(c, pd))[0];
    MONSTERS[b.type].snapAt(b, pd.x - 108, pd.y + 58, pd.x, pd.y - 18);
  }
  if (e.t > 3.68 && !e.snap) {
    e.snap = true; sfx.snap(); G.shake = 9; buzz('heavy');
    G.pops.push({ x: pd.x + e.dx, y: pd.y - 60, t: G.t, text: 'MISSED!', long: true });
  }
  if (e.t > 6.3) finish(true);
}

// the helipad: a pad on the snow (flat) and a helicopter waiting on it (upright)
// (`empty`: just the pad, for an attempt after the helicopter has gone: escapes/gone.js)
export function drawPadFlat(pd, empty) {
  ctx.fillStyle = 'rgba(52,74,108,.25)'; ctx.beginPath(); ctx.arc(pd.x + 6, pd.y + 8, PAD_R + 3, 0, 7); ctx.fill();
  // (the photographed pad, a round one seen from straight above, lies flat like everything here)
  const photo = genHas('pad') && drawGen('pad', pd.x, pd.y + PAD_R + 2, PAD_R * 2 + 4);
  if (!photo) {
  ctx.fillStyle = '#8791a0'; ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_R, 0, 7); ctx.fill();
  ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_R - 8, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#f6f9fc'; ctx.lineWidth = 7; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(pd.x - 15, pd.y + 8); ctx.lineTo(pd.x - 15, pd.y + 44); ctx.moveTo(pd.x + 15, pd.y + 8); ctx.lineTo(pd.x + 15, pd.y + 44);
  ctx.moveTo(pd.x - 15, pd.y + 26); ctx.lineTo(pd.x + 15, pd.y + 26); ctx.stroke();
  }
  if (empty) return;
  if (G.mode === 'play' && G.fix.started && !G.fix.ready) {
    // the ring a leviathan has to stay out of for the work to go on
    const bad = G.fix.paused;
    ctx.strokeStyle = bad ? `rgba(200,50,40,${0.55 + 0.3 * Math.sin(G.t * 9)})` : 'rgba(201,138,0,.6)'; ctx.lineWidth = bad ? 4 : 3;
    ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_GUARD, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  const ready = G.fix.ready || (allFound() && !G.fix.started), ring = (G.t * 0.6) % 1;
  const e = G.end, z = e ? e.z : 0;
  ctx.fillStyle = `rgba(30,40,58,${0.3 * Math.max(0, 1 - z / 320)})`;      // the helicopter's shadow
  ctx.beginPath(); ctx.ellipse(pd.x + 8 + (e ? e.dx : 0) + z * 0.25, pd.y - 14 + z * 0.3, 44 * (1 - Math.min(0.5, z / 500)), 16, 0, 0, 7); ctx.fill();
  if (ready && !e && !clean()) { ctx.strokeStyle = `rgba(242,194,48,${0.7 * (1 - ring)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(pd.x, pd.y, PAD_R + ring * 40, 0, 7); ctx.stroke(); }
}
// The helicopter. It sits on the pad switched off, rotor still, until it's fixed; in the ending
// the rotor winds up and it lifts off (G.end: spin 0 to 1, z = how high, dx = how far it has drifted).
export function drawHeli(pd, end) {
  const e = end || G.end, z = e ? e.z : 0, spin = e ? e.spin : 0;
  const x = pd.x + (e ? e.dx : 0), gy = Y(pd.y - 18) - z;
  ctx.save();
  if (z > 0) { ctx.translate(x, gy - 20); ctx.rotate(-Math.min(0.16, z * 0.002)); ctx.translate(-x, -(gy - 20)); }   // nose down as it goes
  const pic = G.raid && (!G.raid.cine || G.raid.base) && genHas('heli-mil') ? 'heli-mil' : 'heli';    // (the descent's pickup is the base's helicopter: the same machine in olive drab)
  if (genHas(pic)) {
    // The photographed helicopter: side on, nose to the left, standing on its skids. It was made
    // with no blades, so the rotor and the tail rotor are still drawn here and still wind up and turn.
    const m = genMeta(pic), w = 104, h = w * m.h / m.w, left = x - 2 - w * m.ax, top = gy + 1 - h;
    const hx = left + w * m.m.mx, hy = top + 1.5, tx = left + w * m.m.tx, ty = top + h * m.m.ty;
    drawGen(pic, x - 2, gy + 1, w);
    if (spin > 0.45) { ctx.fillStyle = `rgba(20,26,36,${0.2 * spin})`; ctx.beginPath(); ctx.ellipse(hx, hy, 54, 6.5, 0, 0, 7); ctx.fill(); }
    const sw = Math.cos(spin > 0 ? e.rot : 0.5) * 52;
    ctx.strokeStyle = '#1c232e'; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(hx - sw, hy); ctx.lineTo(hx + sw, hy); ctx.stroke();
    const tr = spin > 0 ? Math.cos(e.rot * 1.7) * 8 : 5.5;
    ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(tx, ty - tr); ctx.lineTo(tx, ty + tr); ctx.stroke();
    ctx.restore(); return;
  }
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 24, gy); ctx.lineTo(x + 20, gy); ctx.moveTo(x - 14, gy); ctx.lineTo(x - 12, gy - 8); ctx.moveTo(x + 10, gy); ctx.lineTo(x + 8, gy - 8); ctx.stroke();   // skids
  ctx.fillStyle = '#c8402f'; ctx.beginPath(); ctx.ellipse(x - 4, gy - 20, 25, 14, 0, 0, 7); ctx.fill();                   // body
  ctx.beginPath(); ctx.moveTo(x + 14, gy - 26); ctx.lineTo(x + 58, gy - 30); ctx.lineTo(x + 58, gy - 25); ctx.lineTo(x + 14, gy - 15); ctx.fill();   // tail
  ctx.beginPath(); ctx.moveTo(x + 52, gy - 29); ctx.lineTo(x + 62, gy - 44); ctx.lineTo(x + 66, gy - 44); ctx.lineTo(x + 60, gy - 26); ctx.fill();
  ctx.fillStyle = '#f6f9fc'; ctx.fillRect(x - 12, gy - 17, 34, 3);
  ctx.fillStyle = '#a8d4f2'; ctx.beginPath(); ctx.ellipse(x - 15, gy - 22, 11, 9, 0, 0, 7); ctx.fill();                   // windscreen
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 2, gy - 34); ctx.lineTo(x - 2, gy - 41); ctx.stroke();
  if (spin > 0.45) {   // turning fast enough to blur into a disc
    ctx.fillStyle = `rgba(43,52,66,${0.16 * spin})`; ctx.beginPath(); ctx.ellipse(x - 2, gy - 41, 48, 6, 0, 0, 7); ctx.fill();
  }
  // the rotor: one blade, dead still until the engine starts
  const sw = Math.cos(spin > 0 ? e.rot : 0.5) * 46;
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(x - 2 - sw, gy - 41); ctx.lineTo(x - 2 + sw, gy - 41); ctx.stroke();
  if (spin > 0) { const tr = Math.cos(e.rot * 1.7) * 7; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 63, gy - 40 - tr); ctx.lineTo(x + 63, gy - 40 + tr); ctx.stroke(); }
  ctx.restore();
}

export const helicopter = {
  id: 'helicopter', name: 'Helicopter',
  requires: ['mech'],               // who has to be there for the job (today everyone must be found as well)
  tag: 'H', readyText: 'Fixed: get to the helicopter',
  goneText: 'The helicopter has gone.',   // the briefing's line on a later attempt, when it isn't there any more
  needsAlive: ['pilot'],            // who it can't leave without: if they've been taken, only the radio is left
  winText: 'Everyone is on the helicopter.',
  // the loud job (see job.js)
  job: { label: 'Helicopter repair', total: FIX_TIME, hear: FIX_HEAR, guard: PAD_GUARD, performer: 'mech',
    // doing it yourself if the mechanic has been taken (see minigame.js)
    minigame: { kind: 'timing', prompt: 'Tighten the bolts', hits: 10, zone: 0.22, speed: 1.2 }, selfHarder: 1.5 },
  place: start => exitPlace(start),   // where it is on the map (near the far end, on a map of any size)
  workSpot: heliSpot,               // where the performer stands to work
  update,                           // every frame; returns 'ending' when the way out begins
  ending: { start: startEnding, update: updateEnding },
  visible: () => vis(G.pad.x, G.pad.y, 160),
  marker: () => ({ x: G.pad.x, y: G.pad.y, color: allFound() ? (G.fix.paused ? '#b3261e' : '#f2a516') : '#4a5568', letter: 'H', id: 'pad' }),
  drawFlat: () => drawPadFlat(G.pad),
  drawUpright(put) { put(G.pad.y - 18 + (G.end ? G.end.z * 4 : 0), () => drawHeli(G.pad)); }
};
ESCAPES.helicopter = helicopter;
