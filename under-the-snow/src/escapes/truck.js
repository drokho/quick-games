// The buried truck: a big truck under a snow drift. With everyone there, the driver digs it out
// and then gets it started (one loud job in two parts), and you all drive off down the slope.
import { buzz } from '../run.js';
import { drawGen, genHas } from '../world/gen.js';
import { noiseHit, sfx, startEngine, tone } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { G } from '../core/state.js';
import { clamp, rand } from '../core/util.js';
import { Y, ctx, vis } from '../core/view.js';
import { finish } from '../level.js';
import { ESCAPES } from '../registry.js';
import { EXIT_R, beginEnding, boardAll, drawExitRings, exitMarker, exitPlace, exitUpdate, snapNearest } from './common.js';

export const TRUCK_DIG = 24;         // seconds of digging to free it...
export const TRUCK_START = 9;        // ...then seconds of trying to start it (progress is kept while it's stopped)
export const TRUCK_COUGHS = [2.2, 5.4];   // how far into the starting the engine coughs and dies (each one is a loud burst)
export const TRUCK_COUGH_HEAR = 1.5; // a cough is heard this many times farther off than the digging, for COUGH_TIME seconds
export const COUGH_TIME = 1.6;
export const TRUCK_HEAR = 1500;      // how far off a monster hears the digging
export const TRUCK_GUARD = 140;      // a monster this close to the truck stops the work
const SC = 1.4;                      // how big it's drawn (a big truck: half as tall again as you)

const dug = () => clamp(G.fix.done / TRUCK_DIG, 0, 1);          // how much of it is out of the snow, 0 to 1
const starting = () => G.fix.done >= TRUCK_DIG;
// Where the driver works: beside the cab with a shovel, then in at the cab door to turn the key.
const truckSpot = () => starting() ? { x: G.pad.x - 44, y: G.pad.y + 8 } : { x: G.pad.x - 2, y: G.pad.y + 20 };

function cough(job) {
  job.coughs++; job.loudT = COUGH_TIME; job.hear = TRUCK_HEAR * TRUCK_COUGH_HEAR;
  tone(92, 38, 0.5, 0.5, 'sawtooth'); tone(60, 30, 0.4, 0.7, 'square', 0.12); noiseHit(260, 0.7, 0.45, 0.6, 'lowpass');
  G.shake = Math.max(G.shake, 5); buzz('medium');
  for (let i = 0; i < 3; i++) G.rings.push({ x: G.pad.x - 60 + i * 30, y: G.pad.y, t: G.t + i * 0.08 });
  puff(G.pad.x + 96, G.pad.y + 4, 10, 70, 0.9);                 // a belch of exhaust
  G.pops.push({ x: G.pad.x - 30, y: G.pad.y - 70, t: G.t, text: job.coughs < TRUCK_COUGHS.length ? "THE TRUCK WON'T START!" : 'NEARLY...', long: true });
}

function update(dt) {
  return exitUpdate(dt, {
    startText: 'The driver is digging out the truck. Keep {hunters} away from it!',
    selfText: "The driver has been taken, so you'll have to dig the truck out and start it yourself. Stand at the truck and tap the bar when the marker is in the green. A miss is loud. Tap one of your team at the top to send them out as a decoy, and again to call them back.",
    pauseText: 'Digging stopped: {monster} is too close. Draw it away',
    doneText: "The truck's running! Get back to it",
    step(job, dtt) {
      if (job.coughs === undefined) { job.coughs = 0; job.loudT = 0; }
      job.label = starting() ? 'Starting the truck' : 'Digging out the truck';
      if (!job.self && job.loudT > 0) { job.loudT -= dtt; if (job.loudT <= 0) job.hear = TRUCK_HEAR; }
      // the engine turns over, coughs and dies a couple of times before it catches
      if (job.coughs < TRUCK_COUGHS.length && job.done >= TRUCK_DIG + TRUCK_COUGHS[job.coughs]) cough(job);
    },
    onTick(job, m) {
      const dPad = Math.hypot(G.player.x - G.pad.x, G.player.y - G.pad.y), vol = clamp(1 - dPad / 900, 0.12, 1);
      if (starting()) {
        // the starter grinding
        if (dPad < 900) { tone(rand(70, 84), rand(58, 66), 0.16 * vol, 0.2, 'sawtooth'); noiseHit(420, 1.2, 0.1 * vol, 0.16, 'lowpass'); }
        G.rings.push({ x: G.pad.x - 50, y: G.pad.y, t: G.t });
      } else {
        // shovelling: a scrape, and snow thrown over his shoulder
        if (dPad < 900) { noiseHit(rand(700, 1300), 1.4, 0.2 * vol, 0.16); noiseHit(rand(300, 500), 0.9, 0.12 * vol, 0.12, 'lowpass'); }
        G.rings.push({ x: G.pad.x, y: G.pad.y, t: G.t });
        for (let i = 0; i < 3; i++) G.parts.push({ x: m.x + rand(-4, 4), y: m.y - 6, vx: rand(30, 90), vy: rand(10, 50), life: 0.55, max: 0.55, r: rand(1.5, 3.5) });
      }
    },
    onDone() { G.fix.label = 'Truck running'; startEngine(); }
  });
}

// It's running. Everyone climbs in, the headlights come on, and it pulls away down the slope
// throwing snow, while a leviathan lunges at the tailgate and misses.
function startEnding() { beginEnding({ dx: 0, dy: 0, lights: 0, roll: 0 }); }
function updateEnding(dt) {
  const e = G.end, pd = G.pad;
  e.t += dt;
  boardAll(dt, { x: pd.x - 44, y: pd.y + 6 });
  if (e.t > 0.9 && !e.eng) { e.eng = true; startEngine(); sfx.thump(); }
  e.lights = clamp((e.t - 1) / 0.25, 0, 1);
  const u = Math.max(0, e.t - 2.3);
  e.dx = -64 * u * u; e.dy = 22 * u * u; e.roll += dt * u * 22;
  if (u > 0 && e.dx > -900) {
    // snow off the back wheels
    for (let i = 0; i < 3; i++) G.parts.push({ x: pd.x + e.dx + rand(50, 92), y: pd.y + e.dy + rand(-4, 10), vx: rand(40, 150), vy: rand(-50, 20), life: 0.7, max: 0.7, r: rand(2, 4.5) });
  }
  if (e.t > 3.05 && !e.bit) { e.bit = true; snapNearest(pd.x + 196, pd.y + 64, pd.x + 60, pd.y + 14); }
  if (e.t > 3.52 && !e.snap) {
    e.snap = true; sfx.snap(); G.shake = 9; buzz('heavy'); crack(pd.x + 70, pd.y + 12, 8, 120);
    G.pops.push({ x: pd.x + 40, y: pd.y - 50, t: G.t, text: 'MISSED!', long: true });
  }
  if (e.t > 6.2) finish(true);
}

function drawFlat() {
  const pd = G.pad, e = G.end, dx = e ? e.dx : 0, dy = e ? e.dy : 0;
  drawExitRings(pd, EXIT_R + 20);
  // its shadow, and the ruts it leaves
  ctx.fillStyle = 'rgba(30,40,58,.26)';
  ctx.beginPath(); ctx.ellipse(pd.x + dx + 10, pd.y + dy + 12, 82, 22, 0, 0, 7); ctx.fill();
  if (e && dx < -4) {
    ctx.strokeStyle = 'rgba(92,120,158,.5)'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (const off of [-10, 16]) { ctx.beginPath(); ctx.moveTo(pd.x + 50, pd.y + off); ctx.quadraticCurveTo(pd.x + dx / 2 + 40, pd.y + off + dy * 0.2, pd.x + dx + 50, pd.y + dy + off); ctx.stroke(); }
  }
  if (!e && dug() < 1) {
    // the drift it's under spreads out round it
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.beginPath(); ctx.ellipse(pd.x, pd.y + 6, 118 - dug() * 30, 34 - dug() * 10, 0, 0, 7); ctx.fill();
  }
}

// The truck, seen from the side, nose to the left. (x, gy) is the middle of it on the ground.
function drawTruck() {
  const pd = G.pad, e = G.end, k = dug();
  const x = pd.x + (e ? e.dx : 0), gy = Y(pd.y + (e ? e.dy : 0));
  const run = G.fix.ready, shake = (G.fix.on && starting()) || run ? Math.sin(G.t * 60) * 0.5 : 0;
  ctx.save(); ctx.translate(x, gy + shake); ctx.scale(SC, SC);
  // headlights
  const lights = e ? e.lights : 0;
  if (lights > 0) {
    ctx.fillStyle = `rgba(255,236,150,${0.3 * lights})`;
    ctx.beginPath(); ctx.moveTo(-56, -17); ctx.lineTo(-170, -44); ctx.lineTo(-170, 8); ctx.closePath(); ctx.fill();
  }
  const photo = genHas('truck');
  if (photo) {
    // the photographed truck, side on with its nose to the left (its wheels do not turn: it is gone in a moment)
    drawGen('truck', -1, 1.5, 121);
    if (lights) { ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(-55, -19.5, 2.6, 0, 7); ctx.fill(); }
    if (run || lights) { ctx.fillStyle = '#ff5a45'; ctx.fillRect(56, -17, 3, 4); }
  } else {
  // wheels
  const roll = e ? e.roll : 0;
  for (const wx of [-36, 28, 44]) {
    ctx.fillStyle = '#1b2230'; ctx.beginPath(); ctx.arc(wx, -8, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#8a94a3'; ctx.beginPath(); ctx.arc(wx, -8, 3.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#8a94a3'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(wx + Math.cos(roll) * 7, -8 + Math.sin(roll) * 7); ctx.lineTo(wx - Math.cos(roll) * 7, -8 - Math.sin(roll) * 7); ctx.stroke();
  }
  // chassis and bumper
  ctx.fillStyle = '#2b3442'; ctx.fillRect(-56, -16, 114, 6); ctx.fillRect(-60, -20, 6, 9);
  // the load box, with its canvas cover and tailgate
  ctx.fillStyle = '#586779'; ctx.fillRect(-12, -46, 70, 31);
  ctx.fillStyle = '#6d7d90'; ctx.fillRect(-12, -46, 70, 6);
  ctx.strokeStyle = '#46535f'; ctx.lineWidth = 1.2;
  for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-12 + i * 14, -40); ctx.lineTo(-12 + i * 14, -15); ctx.stroke(); }
  ctx.fillStyle = '#3d4955'; ctx.fillRect(54, -34, 4, 19);
  ctx.fillStyle = run || lights ? '#ff5a45' : '#8c2f26'; ctx.fillRect(55, -22, 3, 5);                // tail light
  // the cab
  ctx.fillStyle = '#d9a11e';
  ctx.beginPath(); ctx.moveTo(-56, -16); ctx.lineTo(-56, -30); ctx.lineTo(-46, -34); ctx.lineTo(-40, -48); ctx.lineTo(-14, -48); ctx.lineTo(-14, -16); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#b98512'; ctx.fillRect(-56, -22, 42, 6);
  ctx.fillStyle = '#a8d4f2'; ctx.beginPath(); ctx.moveTo(-44, -34); ctx.lineTo(-39, -45); ctx.lineTo(-30, -45); ctx.lineTo(-30, -34); ctx.closePath(); ctx.fill();   // windscreen
  ctx.fillRect(-27, -45, 10, 11);                                                                     // door window
  ctx.strokeStyle = '#8a6410'; ctx.lineWidth = 1; ctx.strokeRect(-28, -46, 12, 28);                   // door
  ctx.fillStyle = lights ? '#fff3b0' : '#e9eef3'; ctx.fillRect(-58, -20, 3, 5);                       // headlight
  // the wing mirror, on its stalk: the one thing that sticks out of the drift to begin with
  ctx.strokeStyle = '#2b3442'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(-44, -36); ctx.lineTo(-54, -42); ctx.stroke();
  ctx.fillStyle = '#2b3442'; ctx.fillRect(-58, -47, 5, 9);
  ctx.fillStyle = '#a8d4f2'; ctx.fillRect(-57, -46, 3, 7);
  }
  // exhaust: a puff when it's turning over
  if (!e && G.fix.on && starting() && Math.sin(G.t * 14) > 0.6) { ctx.fillStyle = 'rgba(90,100,115,.35)'; ctx.beginPath(); ctx.arc(64, -12, 5, 0, 7); ctx.fill(); }

  // the drift over it: up to the cab roof at first, sinking as it's dug out
  if (!e && k < 1) {
    const h = 43 * (1 - k) + 3, top = x => -h * Math.min(1, Math.max(0, (x + 92) / 46), Math.max(0, (96 - x) / 40)) * (0.94 + 0.06 * Math.sin(x * 0.11 + 2));
    const g = ctx.createLinearGradient(0, -h, 0, 4);
    g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#cfdcea');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(-96, 4);
    for (let px = -96; px <= 98; px += 6) ctx.lineTo(px, top(px));
    ctx.lineTo(98, 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(120,145,175,.55)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (let px = -96; px <= 98; px += 6) px === -96 ? ctx.moveTo(px, top(px)) : ctx.lineTo(px, top(px));
    ctx.stroke();
  } else {
    // dug out: snow still on the roof and the load cover
    if (!photo) { ctx.fillStyle = '#ffffff'; ctx.fillRect(-40, -51, 26, 3.5); ctx.fillRect(-12, -49, 70, 3.5); }
  }
  ctx.restore();
  // the heap of snow he's thrown aside
  if (!e && k > 0.04) {
    const hx = pd.x + 62, hy = Y(pd.y + 30), r = 10 + k * 24;
    ctx.fillStyle = '#f4f8fb'; ctx.beginPath(); ctx.ellipse(hx, hy - r * 0.2, r, r * 0.45, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(120,145,175,.5)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.ellipse(hx, hy - r * 0.2, r, r * 0.45, 0, Math.PI, Math.PI * 2); ctx.stroke();
  }
}

export const truck = {
  id: 'truck', name: 'Buried truck',
  requires: ['driver'],
  winText: 'Everyone is in the truck.',
  goText: 'Everyone found: get to the buried truck',
  tag: 'T', readyText: 'Running: get to the truck',
  goneText: 'The truck has gone.',
  // the loud job (see job.js): digging, then starting, on one bar. minigame: for when you have to do it yourself.
  job: {
    label: 'Digging out the truck', total: TRUCK_DIG + TRUCK_START, hear: TRUCK_HEAR, guard: TRUCK_GUARD, performer: 'driver',
    minigame: { kind: 'timing', prompt: 'Dig on the beat, then turn the key as the engine catches', hits: 14, zone: 0.26, speed: 0.9 }
  },
  place: start => exitPlace(start),
  workSpot: truckSpot,
  update,
  ending: { start: startEnding, update: updateEnding },
  visible: () => vis(G.pad.x + (G.end ? G.end.dx : 0), G.pad.y, 260),
  marker: () => exitMarker('T'),
  drawFlat,
  drawUpright(put) { put(G.pad.y + (G.end ? G.end.dy : 0) + 2, drawTruck); }
};
ESCAPES.truck = truck;
