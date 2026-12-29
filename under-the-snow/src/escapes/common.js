// What the ways out share: where one goes on a map, the arrive-work-leave steps around its loud
// job, the ring on the snow, and everyone running for the door at the end. (The helicopter came
// first and keeps its own copy of the steps; the truck and the garage use these.)
import { clean } from '../core/look.js';
import { buzz } from '../run.js';
import { AC, sfx } from '../core/audio.js';
import { hud } from '../core/hud.js';
import { inp } from '../core/input.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { dist, rand } from '../core/util.js';
import { ctx } from '../core/view.js';
import { runJob } from './job.js';
import { beginJob } from './minigame.js';
import { lost } from '../party/losses.js';
import { allFound, has, member } from '../party/train.js';
import { MONSTERS } from '../registry.js';
import { hunters, theName } from '../monsters/names.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { FERRY, ferryOff, ferrying } from '../sled/ferry.js';

export const EXIT_R = 60;            // how close you have to come for it to count as being there

// Where a way out goes: near the far end of the map from where you land, off to one side or the
// other by up to `spread`, and never nearer the edge than `edge`. Works on a map of any size.
export function exitPlace(start, spread = 1500, edge = 300) {
  const half = Math.max(0, Math.min(spread, MAP_W / 2 - edge));
  const y = Math.min(560, Math.max(edge, MAP_H * 0.2));
  return { x: MAP_W / 2 + rand(-half, half), y: start && start.y < MAP_H / 2 ? MAP_H - y : y };
}

// One frame of a way out. o:
//   startText, pauseText, doneText   the cards for: the job starting, the first time it stops, it being done
//   selfText          the card when the performer has been taken and you have to do the job yourself (minigame.js)
//   inPlace(m)        the performer (m) is where they work (default: within 6 of workSpot())
//   onStart(), onTick(job, m), onDone(), step(job, dt, m)   optional extras
// Returns 'ending' once the job is done and you're back at it.
export function exitUpdate(dt, o) {
  const p = G.player, playing = F.playing, fx = G.fix, pd = G.pad;
  const all = allFound();
  G.atPad = playing && dist(p, pd) < (ferrying() ? FERRY.homeR : EXIT_R);
  if (G.atPad && !all && G.t > G.padNote && !ferrying()) {
    const missing = G.roles.filter(r => !has(r.id) && !lost(r.id)).map(r => r.the);
    // a card the first time (and whenever the list has changed); after that just a passing line
    const text = 'Still missing: ' + missing.join(', ');
    if (G.missTold !== text) { G.missTold = text; note(text); } else toast(text);
    G.padNote = G.t + 6;
  }
  if (playing && G.atPad && all && !fx.started) {
    // the performer gets on with it; or, if they've been taken, you do it yourself (minigame.js)
    if (beginJob(fx) === 'performer') note(o.startText.replace('{hunters}', hunters()));
    else note(o.selfText || "There's nobody left to do the job, so you'll have to. Stand at the way out and tap the bar when the marker is in the green. A miss is loud. Tap one of your team at the top to send them out as a decoy, and again to call them back.");
    sfx.wrench(); buzz('medium');
    if (o.onStart) o.onStart();
    // boosts are how you pull them off it and live: say so, once, to someone who turned up with none
    if (G.boosts < 1) { setTimeout(() => { if (G.mode === 'play' && G.boosts < 1) note('No speed boosts! Supply buildings and bumps have them'); }, 3600); }
  }
  const m = member(fx.performer);                 // (null when you're doing it yourself)
  if (playing && fx.started && !fx.ready) {
    if (o.step) o.step(fx, dt, m);
    runJob(fx, dt, {
      inPlace: () => !!m && (o.inPlace ? o.inPlace(m) : dist(m, G.escape.workSpot()) < 6),
      onPause(first, by) { sfx.door(); if (first) note(o.pauseText.replace('{monster}', theName(by))); },
      onTick() { if (o.onTick) o.onTick(fx, m || G.player); },
      onDone() {
        for (const b of G.beasts) b.camp = false;
        note(o.doneText); sfx.join(); buzz('medium');
        if (o.onDone) o.onDone();
      }
    });
  }
  if (playing && fx.ready && G.atPad) { G.escape.ending.start(); return 'ending'; }
}

// The start of any ending: nothing can hurt you from here on.
export function beginEnding(fields, words) {
  ferryOff();
  G.mode = 'ending'; G.fix.on = false; G.fix.paused = false; G.lure = null; G.shot = null; G.slow = 0; inp.active = false; inp.keys.clear();
  G.end = { t: 0, bit: false, snap: false, eng: false, ...fields };
  for (const b of G.beasts) MONSTERS[b.type].standDown(b);
  toast(words || 'Everybody in!'); sfx.join(); hud();
}
// Everyone runs for the door, one after another, and is gone once they reach it. True when all are in.
export function boardAll(dt, door) {
  const e = G.end, p = G.player;
  let left = 0;
  [p, ...G.party].forEach((f, i) => {
    if (f.gone) { f.moving = false; return; }
    left++;
    if (e.t < i * 0.16) { f.moving = false; return; }
    const dx = door.x - f.x, dy = door.y - f.y, d = Math.hypot(dx, dy), step = 150 * dt;
    if (d <= step + 5) { f.gone = true; f.moving = false; if (AC) sfx.door(); return; }
    f.x += dx / d * step; f.y += dy / d * step; f.fx = Math.sign(dx) || 1; f.moving = true;
  });
  if (p.moving) p.walk += dt * 14;
  return left === 0;
}
// The nearest monster comes up at (x, y) and lunges at (tx, ty). It misses.
export function snapNearest(x, y, tx, ty) {
  if (!G.beasts.length) return;
  const b = [...G.beasts].sort((a, c) => dist(a, G.pad) - dist(c, G.pad))[0];
  MONSTERS[b.type].snapAt(b, x, y, tx, ty);
}

// The ring on the snow a monster has to stay out of for the work to go on, and the pulse that
// says "come here" when it's ready for you. (Flat: call from drawFlat.)
export function drawExitRings(pd, r) {
  if (G.mode === 'play' && G.fix.started && !G.fix.ready) {
    const bad = G.fix.paused;
    ctx.strokeStyle = bad ? `rgba(200,50,40,${0.55 + 0.3 * Math.sin(G.t * 9)})` : 'rgba(201,138,0,.6)'; ctx.lineWidth = bad ? 4 : 3;
    ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.arc(pd.x, pd.y, G.fix.guard, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  const ready = G.fix.ready || (allFound() && !G.fix.started), ring = (G.t * 0.6) % 1;
  if (ready && !G.end && !clean()) { ctx.strokeStyle = `rgba(242,194,48,${0.7 * (1 - ring)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(pd.x, pd.y, r + ring * 40, 0, 7); ctx.stroke(); }
}
// what its tracker arrow looks like: grey until everyone's found, gold after, red while the work is stopped
export const exitMarker = letter => ({ x: G.pad.x, y: G.pad.y, color: allFound() ? (G.fix.paused ? '#b3261e' : '#f2a516') : '#4a5568', letter, id: 'pad' });
