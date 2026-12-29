// LOSING PEOPLE. The people following you can be taken. A monster that is chasing you goes for
// the LAST person in the line when it reaches them first: it seizes them and drags them off, and
// you have SEIZE_TIME seconds to make it let go (a noisemaker or a stick thrown near it, or a
// speed boost run right into it). If you don't, they're TAKEN: it drags them off along the snow
// and under (a furrow, churned snow and their dropped flashlight; never blood: people are taken, not hurt), their slot shows "taken", their skill is gone,
// and that monster stays away for GONE_TIME seconds before it comes back in from an edge of the map.
// Nobody is eaten: someone taken waits in a cocoon on the next attempt (world/cocoons.js).
// (`G.lost` and `lost(id)` keep their old names: they mean "taken this mission".) This file also has DECOYS: while you are doing the escape's
// job yourself (escapes/minigame.js), tap a follower's slot to send them out to make noise.
//
// For a new monster: call catchWho(m, radius) where the leviathan does (it returns the player, a
// follower, or null) and pass the answer to grab(m, who) in party/player.js; and if you want it to
// fall for decoys and the radio, chase `m.prey` ({x, y}) when it is set (see the leviathan).
import { clean } from '../core/look.js';
import { easeEarly } from '../sled/ease.js';
import { track } from '../core/analytics.js';
import { buzz } from '../run.js';
import { sfx, tone, noiseHit } from '../core/audio.js';
import { crack, puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { note } from '../core/messages.js';
import { toast } from '../core/messages.js';
import { tutName, tutWord } from '../core/tutorial.js';
import { F, G } from '../core/state.js';
import { $, clamp, dist, rand } from '../core/util.js';
import { W, Y, ctx } from '../core/view.js';
import { TOP, drawFigure } from './figure.js';
import { headR, pushOut } from '../monsters/walls.js';
import { lureRange } from '../monsters/noise.js';
import { capName, theName } from '../monsters/names.js';
import { PLAYER_SPEED, SAFE_TIME } from './player.js';
import { MONSTERS } from '../registry.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { syncMini } from '../escapes/minigame.js';

export const SEIZE_TIME = 3;         // seconds you have to make it let go of someone
export const SAVE_R = 48;            // a speed boost run this close to its head makes it let go
export const MARK_R = 135;           // it's this close to the last person, and nearer them than you: they're marked
export const SEIZE_GAP = 70;         // seconds after one of the line is seized before another can be (about one scare a mission, not three)
export const TAIL_R = 13;            // how close its head has to get to the last person to seize them
export const DRAG_SPEED = 26;        // how fast it drags someone it has hold of
export const EAT_REST = 7;           // (no longer used: nobody is eaten)
export const HAUL_TIME = 1.9;        // seconds it drags someone it has taken along the snow before it goes under with them...
export const HAUL_SPEED = 135;       // ...and how fast
export const GONE_TIME = 60;         // seconds the monster that took someone stays away
export const BACK_CUE = 5;           // seconds before it comes back that you're told
export const DECOY_OUT = 320;        // how far from the job a decoy runs their loop...
export const DECOY_R = 120;          // ...how wide the loop is...
export const DECOY_SPEED = 1.22;     // ...how fast they run it (x your walking speed; a hunting monster is a little faster)...
export const DECOY_HEAR = 520;
export const DECOY_MARK = 110;        // a monster this close behind a decoy: they're marked (call them back)       // ...and from how far off a monster hears them

// (called from reset() in level.js) nobody lost, nothing going on
export function resetLosses() {
  G.lost = [];          // ids of the people taken (dragged away) this mission
  G.haul = null;        // someone being dragged off for good right now: { f, b, t, ux, uy, pts }
  G.furrows = [];       // the grooves that leaves on the snow: { pts: [{ x, y }], t }
  G.away = [];          // monsters that have gone under with someone: { m, left, told }
  G.scuffs = [];        // where someone was pulled off their feet: { x, y, t, a, clods }: churned snow, and their flashlight, still lit
  G.seize = null;       // someone it has hold of right now: { f, b, t, told }
  G.mark = null;        // the person it's about to reach: { f, b }
  G.markT = 0;
  G.saves = 0; G.lastSave = null;
  G.seizeAt = -999;     // mission time of the last seizure of someone in the line (see SEIZE_GAP)
  G.seizeTold = false;  // the "how to save them" card has been shown this run
  G.method = null;      // how you got out, when it wasn't the level's own escape ('radio')
}

// the people walking in the line right now (not at the job, not held, not out as a decoy)
export const inLine = () => G.party.filter(f => !f.atJob && !f.seized && !f.decoy && !f.solo && !f.safe && !f.aboard && !f.fall);
export const tail = () => { const l = inLine(); return l.length ? l[l.length - 1] : null; };
export const lost = id => !!G.lost && G.lost.includes(id);
// everyone who hasn't been taken has been found
export const allAliveFound = () => G.party.length === G.roles.length - G.lost.length;

// Who a monster with its head at m catches this frame, if anyone: you first; then a decoy it was
// after; then the last person in the line, but only while it's chasing (not when it's charging at
// the spot it last heard you: only you can be caught there, see STRIKE in monsters/leviathan.js).
export function catchWho(m, R) {
  const p = G.player, kind = MONSTERS[m.type];
  if (!G.inside && dist(m, p) < R) return p;
  if (G.seize) return null;                                  // one at a time
  if (m.prey && m.prey !== p && m.prey.decoy && dist(m, m.prey) < R) return m.prey;
  if (G.inside) return null;                                 // the line is indoors with you
  if (G.raid) return null;                                   // on the descent the line is only ever taken where the story says (raid/descent.js)
  if (easeEarly()) return null;                              // nor the very first person on level 1 (sled/ease.js)
  const t = tail();
  if (t && G.time - G.seizeAt > SEIZE_GAP && kind.isChasing(m) && dist(m, t) < Math.min(R, TAIL_R)) return t;
  return null;
}

// It has hold of one of your people. (party/player.js grab() sends followers here.)
export function seize(b, f) {
  if (G.seize || f.seized) return;
  if (!f.decoy) G.seizeAt = G.time;
  f.seized = true; f.decoy = null; b.fed = true; b.prey = null; b.preyBy = null;
  G.seize = { f, b, t: 0 };
  G.mark = null;
  G.shake = Math.max(G.shake, 9); puff(f.x, f.y, 22, 150, 0.7); crack(f.x, f.y, 10, 130);
  G.pops.push({ x: f.x, y: f.y - 26, t: G.t, text: theName(b).toUpperCase() + ' HAS ' + f.role.the.toUpperCase() + '!', long: true });
  sfx.grab(); tone(880, 440, 0.22, 0.5, 'sawtooth'); buzz('heavy');
  if (!G.seizeTold) { G.seizeTold = true; note(tutWord('held', tutName(f.role)) || `${capName(b)} has ${f.role.the}! You have ${SEIZE_TIME} seconds: throw a noisemaker or a stick near ${theName(b)}, or use a speed boost and run right into it.`); }
  hud();
}
// it lets go: they're shaken, and back in the line
function release(how) {
  const s = G.seize, f = s.f, b = s.b;
  G.seize = null; f.seized = false; f.shaken = 2.5;
  b.fed = false; MONSTERS[b.type].daze(b);
  G.safe = SAFE_TIME;
  G.saves = (G.saves || 0) + 1; G.lastSave = how;
  puff(f.x, f.y, 18, 130, 0.6);
  G.pops.push({ x: f.x, y: f.y - 26, t: G.t, text: 'SAVED!', gold: true, long: true });
  sfx.join(); buzz('medium'); hud();
}
// it ran into a building while it had hold of someone (monsters/walls.js)
export function dropSeized(b) { if (G.seize && G.seize.b === b) release('bonk'); }
// too late: it drags them off along the snow, away from you, and then under. They leave the party
// now (their skill stops); the card comes when it has gone, so the dragging is seen.
function taken() {
  const s = G.seize, f = s.f, b = s.b, p = G.player;
  G.seize = null;
  G.party.splice(G.party.indexOf(f), 1);
  G.lost.push(f.role.id);
  track('person_taken', { level: G.level.id, monster: b.type, decoy: !!f.decoy });
  const d = dist(b, p) || 1, a = Math.atan2(b.y - p.y, b.x - p.x) + rand(-0.35, 0.35);
  if (G.haul && G.raid && G.raid.cine) (G.hauls = G.hauls || []).push(G.haul);      // (the raid's scene: several are dragged off at once, raid/camp.js)
  G.haul = { f, b, t: 0, script: !!s.script, ux: Math.cos(a), uy: Math.sin(a), turn: rand(-0.5, 0.5), pts: [{ x: f.x, y: f.y }] };
  G.furrows.push({ pts: G.haul.pts, t: G.t });
  // the struggle: snow churned up where it happened, and the flashlight they dropped, pointing after them.
  // It stays for the rest of the mission, so you can find the place again.
  const clods = [];
  for (let i = 0; i < 9; i++) { const q = rand(0, 6.283), r = rand(5, 19); clods.push({ dx: Math.cos(q) * r, dy: Math.sin(q) * r, r: rand(6, 11) }); }
  for (let i = 0; i < 12; i++) { const q = rand(0, 6.283), r = rand(24, 46); clods.push({ dx: Math.cos(q) * r, dy: Math.sin(q) * r, r: rand(2, 4.5) }); }
  G.scuffs.push({ x: f.x, y: f.y, t: G.t, a, clods });
  b.fed = true; f.seized = false; f.taken = true;
  G.safe = SAFE_TIME;
  G.shake = 13; puff(f.x, f.y, 30, 170, 0.8); crack(f.x, f.y, 12, 140);
  G.pops.push({ x: f.x, y: f.y - 30, t: G.t, text: theName(b).toUpperCase() + ' IS TAKING ' + f.role.the.toUpperCase() + '!', long: true });
  sfx.caught(); buzz('heavy');
  hud();
}
// one frame of the dragging; at the end it goes under with them and stays away for GONE_TIME
function updateHaul(dt, extra) {
  const h = extra || G.haul, f = h.f, b = h.b;
  if (!F.playing && !extra) { goUnder(true); return; }
  h.t += dt;
  const a = Math.atan2(h.uy, h.ux) + h.turn * dt; h.ux = Math.cos(a); h.uy = Math.sin(a);
  b.a = a;
  b.x = clamp(b.x + h.ux * HAUL_SPEED * dt, 30, MAP_W - 30); b.y = clamp(b.y + h.uy * HAUL_SPEED * dt, 60, MAP_H - 30);
  // they slide along behind its head, on their back, kicking
  const fx = b.x - h.ux * 20, fy = b.y - h.uy * 20;
  f.x += (fx - f.x) * Math.min(1, dt * 14); f.y += (fy - f.y) * Math.min(1, dt * 14);
  const last = h.pts[h.pts.length - 1];
  if (dist(last, f) > 7) h.pts.push({ x: f.x, y: f.y });
  if (Math.random() < dt * 22) puff(f.x, f.y, 2, 80, 0.45);
  if (Math.random() < dt * 5) sfx.scrape();
  if (h.t >= HAUL_TIME) { if (!extra) goUnder(false); else { G.hauls.splice(G.hauls.indexOf(h), 1); const i = G.beasts.indexOf(b); if (i >= 0) G.beasts.splice(i, 1); } }
}
function goUnder(quiet) {
  const h = G.haul, f = h.f, b = h.b;
  G.haul = null;
  b.fed = false;
  const i = G.beasts.indexOf(b);
  if (i >= 0) G.beasts.splice(i, 1);
  G.away.push({ m: b, left: GONE_TIME, told: false });
  if (quiet) return;
  puff(f.x, f.y, 26, 150, 0.8); crack(f.x, f.y, 10, 130); G.shake = Math.max(G.shake, 8);
  G.holes.push({ x: f.x, y: f.y });
  tone(220, 60, 0.3, 0.5, 'sawtooth'); buzz('heavy');
  if (h.script) { hud(); return; }                           // the descent says its own words (raid/descent.js)
  const job = f.role.id === (G.fix && G.fix.performer) && G.escape.id !== 'gone' ? ` You'll have to do ${f.role.id === 'mech' ? 'the repair' : 'the job'} yourself.` : '';
  note(tutWord('taken', tutName(f.role)) || `${capName(b)} dragged ${f.role.the} away under the snow. ${cap(f.role.the)} is alive, and can be rescued if you come back for them. What they did for you has stopped.${job} ${capName(b)} has gone with them: it will be back in about a minute.`);
  hud();
}
// the monsters that have gone under with someone: off the map, silent, until their time is up
function updateAway(dt) {
  if (!F.playing) return;
  for (const q of G.away.slice()) {
    q.left -= dt;
    if (!q.told && q.left <= BACK_CUE) {
      q.told = true;
      toast(`${capName(q.m)} is coming back`); sfx.wake(); buzz('medium');
    }
    if (q.left > 0) continue;
    G.away.splice(G.away.indexOf(q), 1);
    comeBack(q.m);
  }
}
// back in from an edge of the map, a fair way from you
function comeBack(m) {
  const p = G.player;
  let best = null, bd = -1;
  for (let i = 0; i < 24; i++) {
    const side = Math.floor(rand(0, 4)), q = side === 0 ? { x: 40, y: rand(80, MAP_H - 40) } : side === 1 ? { x: MAP_W - 40, y: rand(80, MAP_H - 40) } : side === 2 ? { x: rand(40, MAP_W - 40), y: 80 } : { x: rand(40, MAP_W - 40), y: MAP_H - 40 };
    const d = dist(q, p), score = d > 700 && d < 1500 ? 2000 - d : d > 1500 ? 400 : d - 2000;   // near enough to matter, never on top of you
    if (score > bd) { bd = score; best = q; }
  }
  m.x = best.x; m.y = best.y; m.a = Math.atan2(p.y - m.y, p.x - m.x); m.hist = []; m.trail = []; m.fed = false; m.prey = null; m.preyBy = null; m.rest = 0; m.wp = null; m.camp = false;
  MONSTERS[m.type].daze(m);
  pushOut(m, headR(m) + 2);
  G.beasts.push(m);
  G.pops.push({ x: p.x, y: p.y - 40, t: G.t, text: theName(m).toUpperCase() + ' IS BACK', long: true });
  sfx.growl(); G.shake = Math.max(G.shake, 5);
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- decoys ----------
// Send a follower out to make noise (or call them back). Only while you're doing the job yourself.
export const canDecoy = () => G.mode === 'play' && G.fix && G.fix.self && G.fix.started && !G.fix.ready;
export function toggleDecoy(id) {
  const f = G.party.find(q => q.role.id === id);
  if (!f || f.atJob || f.seized || !canDecoy()) return false;
  if (f.decoy) { recall(f); return true; }
  // out to the side the nearest monster is NOT on, so they pull it away from the job
  const site = G.fix;
  let a = rand(0, 6.283);
  const near = G.beasts.slice().sort((m, n) => dist(m, site) - dist(n, site))[0];
  if (near) a = Math.atan2(site.y - near.y, site.x - near.x) + rand(-0.5, 0.5);
  const cx = clamp(site.x + Math.cos(a) * DECOY_OUT, 80, MAP_W - 80), cy = clamp(site.y + Math.sin(a) * DECOY_OUT, 100, MAP_H - 80);
  f.decoy = { cx, cy, a: rand(0, 6.283), t: 0 };
  G.pops.push({ x: f.x, y: f.y - 24, t: G.t, text: 'DECOY: ' + f.role.name.toUpperCase(), gold: true });
  sfx.throw(); buzz('light');
  return true;
}
function recall(f) {
  f.decoy = null;
  for (const b of G.beasts) if (b.prey === f) { b.prey = null; b.preyBy = null; MONSTERS[b.type].standDown(b); }
  G.pops.push({ x: f.x, y: f.y - 24, t: G.t, text: 'COME BACK!' });
}
function updateDecoys(dt) {
  const playing = F.playing;
  for (const f of G.party) {
    if (!f.decoy) continue;
    if (!playing || !canDecoy()) { recall(f); continue; }
    const d = f.decoy;
    d.t += dt; d.a += dt * PLAYER_SPEED * DECOY_SPEED / DECOY_R;
    const want = { x: d.cx + Math.cos(d.a) * DECOY_R, y: d.cy + Math.sin(d.a) * DECOY_R };
    const dx = want.x - f.x, dy = want.y - f.y, dd = Math.hypot(dx, dy), step = Math.min(dd, PLAYER_SPEED * DECOY_SPEED * 1.15 * dt);
    if (dd > 0.01) { f.x += dx / dd * step; f.y += dy / dd * step; if (Math.abs(dx) > 0.3) f.fx = Math.sign(dx); }
    f.moving = true;
    d.tick = (d.tick || 0) - dt;
    if (d.tick <= 0) { d.tick = 0.3; G.rings.push({ x: f.x, y: f.y, t: G.t }); if (dist(f, G.player) < 500) sfx.step(0.06); }
  }
  // every monster that can hear a decoy (and isn't held by the radio, resting or busy) goes for the nearest one
  const decoys = G.party.filter(f => f.decoy);
  for (const b of G.beasts) {
    if (b.preyBy === 'radio') continue;
    let best = null, bd = DECOY_HEAR;
    if (!b.fed && !(b.rest > 0)) for (const f of decoys) { const d = dist(b, f); if (d < bd) { bd = d; best = f; } }
    if (best) { b.prey = best; b.preyBy = 'decoy'; }
    else if (b.preyBy === 'decoy') { b.prey = null; b.preyBy = null; MONSTERS[b.type].standDown(b); }
  }
}

// ---------- every frame ----------
let inited = false;
function init() {
  inited = true;
  // tapping a follower's slot sends them out as a decoy, when that's on offer
  $('party').addEventListener('pointerdown', e => {
    const el = e.target.closest ? e.target.closest('i[id^="slot-"]') : null;
    if (!el || !canDecoy()) return;
    e.preventDefault(); e.stopPropagation();
    toggleDecoy(el.id.slice(5));
  });
}
// (called from update() in level.js, before the monsters move)
export function updateLosses(dt) {
  if (!inited) init();
  if (!G.lost) resetLosses();
  const playing = F.playing, p = G.player;
  for (const f of G.party) if (f.shaken > 0) f.shaken -= dt;
  updateDecoys(dt);

  // someone is being dragged off
  const s = G.seize;
  if (s) {
    const f = s.f, b = s.b;
    if (!playing) { f.seized = false; b.fed = false; G.seize = null; }
    else {
      s.t += dt;
      // it drags them away from you
      const d = dist(b, p) || 1, ux = (b.x - p.x) / d, uy = (b.y - p.y) / d;
      b.x = clamp(b.x + ux * DRAG_SPEED * dt, 30, MAP_W - 30); b.y = clamp(b.y + uy * DRAG_SPEED * dt, 60, MAP_H - 30);
      f.x = b.x + rand(-1.5, 1.5); f.y = b.y + rand(-1, 1); f.moving = true;
      if (Math.random() < dt * 9) puff(f.x, f.y, 2, 70, 0.4);
      // saved? a noisemaker, a stick or a squirrel within its hearing; or a boost run right into it
      const lure = G.lure && dist(G.lure, b) < (G.lure.r || lureRange());
      const rammed = G.boost > 0 && dist(p, b) < SAVE_R;
      if (!s.script && (lure || rammed)) release(lure ? 'noise' : 'boost');   // (`script`: the descent's three, who cannot be saved)
      else if (s.t >= SEIZE_TIME) taken();
    }
  }

  if (G.haul) updateHaul(dt);
  if (G.hauls) for (const h of [...G.hauls]) updateHaul(dt, h);
  updateAway(dt);

  // the cue: it's closing on the last person in the line
  G.mark = null;
  if (playing && !G.seize && G.safe <= 0) {
    const t = G.raid || G.inside || G.time - G.seizeAt <= SEIZE_GAP ? null : tail();
    if (t) for (const b of G.beasts) {
      const kind = MONSTERS[b.type];
      if (b.fed || !kind.isChasing(b)) continue;
      const dt2 = dist(b, t);
      if (dt2 < MARK_R && dt2 < dist(b, p)) { G.mark = { f: t, b }; break; }
    }
    // (and a decoy with one right behind them: time to call them back)
    if (!G.mark) for (const f of G.party) {
      if (!f.decoy) continue;
      const b = G.beasts.find(m => m.prey === f && !m.fed && dist(m, f) < DECOY_MARK);
      if (b) { G.mark = { f, b }; break; }
    }
    if (G.mark && G.t > G.markT) {
      G.markT = G.t + 4;
      G.pops.push({ x: G.mark.f.x, y: G.mark.f.y - 30, t: G.t, text: theName(G.mark.b).toUpperCase() + ' IS ON ' + G.mark.f.role.the.toUpperCase() + '!', long: true });
      noiseHit(1900, 5, 0.16, 0.12); tone(990, 660, 0.14, 0.2, 'square'); buzz('medium');
    }
  }
  syncSlots(); syncMini();
}

// the party slots: dimmed and dashed for someone taken, ringed for a decoy, tappable when decoys are on offer
function syncSlots() {
  const pick = canDecoy();
  $('party').classList.toggle('pick', pick);
  for (const r of G.roles) {
    const el = $('slot-' + r.id); if (!el) continue;
    const f = G.party.find(q => q.role.id === r.id);
    el.classList.toggle('taken', lost(r.id));
    el.classList.toggle('decoy', !!(f && f.decoy));
    el.classList.toggle('held', !!(f && f.seized));
  }
}

// ---------- drawing ----------
// flat on the snow: the marks a struggle leaves, the mark under the person it's after, a decoy's loop
// (each on the canvas `ctx` it is given: in the raid's scene the ones that have finished changing are kept in one picture, raid/camp.js)
export function drawFurrow(ctx, q) {
  const P = q.pts; if (P.length < 2) return;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(250,253,255,.85)'; ctx.lineWidth = 17; ctx.beginPath(); P.forEach((o, i) => i ? ctx.lineTo(o.x, o.y) : ctx.moveTo(o.x, o.y)); ctx.stroke();
  ctx.strokeStyle = 'rgba(92,120,158,.5)'; ctx.lineWidth = 11; ctx.stroke();
  ctx.strokeStyle = 'rgba(64,88,124,.35)'; ctx.lineWidth = 4; ctx.stroke();
}
export function drawScuff(ctx, q) {
  // a trampled hollow with broken clods of snow thrown up round it
  const k = clamp((G.t - q.t) / 0.5, 0.3, 1);
  ctx.fillStyle = 'rgba(250,253,255,.85)'; ctx.beginPath(); ctx.arc(q.x, q.y, 30 * k, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(92,120,158,.5)'; ctx.beginPath(); ctx.arc(q.x + 1, q.y + 1, 24 * k, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(52,74,108,.45)'; ctx.beginPath(); ctx.arc(q.x + 2, q.y + 2, 15 * k, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(52,74,108,.55)';
  for (const o of q.clods) { ctx.beginPath(); ctx.arc(q.x + o.dx * k + 2, q.y + o.dy * k + 2.5, o.r, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#e9f0f8';
  for (const o of q.clods) { ctx.beginPath(); ctx.arc(q.x + o.dx * k, q.y + o.dy * k, o.r * 0.86, 0, 7); ctx.fill(); }
  ctx.fillStyle = '#ffffff';
  for (const o of q.clods) { ctx.beginPath(); ctx.arc(q.x + o.dx * k - o.r * 0.2, q.y + o.dy * k - o.r * 0.25, o.r * 0.5, 0, 7); ctx.fill(); }
  // their flashlight, lying where it fell (its beam is in core/night.js)
  ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.a);
  ctx.fillStyle = 'rgba(30,44,72,.5)'; ctx.beginPath(); ctx.roundRect(-7, -1, 16, 7, 2); ctx.fill();
  ctx.fillStyle = '#20262f'; ctx.beginPath(); ctx.roundRect(-9, -2.5, 13, 5, 1.5); ctx.fill();
  ctx.fillStyle = '#f2a516'; ctx.fillRect(-2, -2.5, 2, 5);
  ctx.fillStyle = '#3a4350'; ctx.beginPath(); ctx.moveTo(4, -2.5); ctx.lineTo(8, -4); ctx.lineTo(8, 4); ctx.lineTo(4, 2.5); ctx.fill();
  ctx.fillStyle = '#fff6d8'; ctx.fillRect(8, -3.6, 1.6, 7.2);
  ctx.restore();
}
export function drawLossesFlat() {
  // the groove someone dragged away leaves
  for (const q of G.furrows || []) if (!q.kept) drawFurrow(ctx, q);
  for (const q of G.scuffs || []) if (!q.kept) drawScuff(ctx, q);
  if (clean() || G.mode !== 'play' || (G.raid && G.raid.cine)) return;      // (the ! over them and the countdown stay: drawLossesUp)
  const mk = G.seize ? G.seize.f : G.mark ? G.mark.f : null;
  if (mk) {
    ctx.strokeStyle = `rgba(200,40,34,${0.6 + 0.4 * Math.sin(G.t * 14)})`; ctx.lineWidth = 3.5; ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.arc(mk.x, mk.y, 19 + 2 * Math.sin(G.t * 9), 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  for (const f of G.party) if (f.decoy) {
    ctx.strokeStyle = 'rgba(18,130,122,.4)'; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
    ctx.beginPath(); ctx.arc(f.decoy.cx, f.decoy.cy, DECOY_R, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  if (G.seize && G.boost > 0) {
    // where to run to with a boost on
    ctx.strokeStyle = `rgba(242,165,22,${0.55 + 0.4 * Math.sin(G.t * 10)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(G.seize.b.x, G.seize.b.y, SAVE_R, 0, 7); ctx.stroke();
  }
}
// upright: the "!" over whoever it's after, and the countdown over someone it has hold of
export function drawLossesUp(put) {
  // someone being dragged away: on their back behind its head, kicking, sinking at the end
  for (const h of [G.haul, ...(G.hauls || [])]) if (h) put(h.f.y + 1, () => {
    const f = h.f, k = clamp((HAUL_TIME - h.t) / 0.4, 0, 1), side = h.ux >= 0 ? -1 : 1;
    // (the figure's picture is placed in canvas pixels, so the lean is its own `tilt`, not a rotated canvas)
    drawFigure(f.role, { x: f.x, y: f.y, fx: -side, pose: 'seized', key: f.role.id, scale: 0.35 + 0.65 * k, tilt: side * (1.25 + 0.12 * Math.sin(G.t * 21)) });
  });
  if (G.mode !== 'play' || (G.raid && G.raid.cine)) return;
  const s = G.seize;
  if (s) put(s.f.y + 3, () => {
    const x = s.f.x, y = Y(s.f.y) - 58, k = clamp(1 - s.t / SEIZE_TIME, 0, 1);
    ctx.fillStyle = 'rgba(22,32,44,.78)'; ctx.beginPath(); ctx.arc(x, y, 15, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ff4a3d'; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '900 13px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(Math.max(1, Math.ceil(SEIZE_TIME - s.t)), x, y + 0.5); ctx.textBaseline = 'alphabetic';
  });
  else if (G.mark) put(G.mark.f.y + 3, () => {
    const f = G.mark.f, x = f.x, y = Y(f.y) - 54 - Math.abs(Math.sin(G.t * 9)) * 4;
    ctx.fillStyle = '#c8281f'; ctx.beginPath(); ctx.moveTo(x, y + 14); ctx.lineTo(x - 9, y - 4); ctx.lineTo(x + 9, y - 4); ctx.fill();
    ctx.beginPath(); ctx.arc(x, y - 6, 10, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '900 14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('!', x, y - 5.5); ctx.textBaseline = 'alphabetic';
  });
  for (const f of G.party) if (f.decoy) put(f.y + 2, () => {
    ctx.fillStyle = '#12827a'; ctx.font = '900 10px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('DECOY', f.x, Y(f.y) - (TOP + 4));
  });
}

// A small line under the bars while a monster is away with someone: how long until it's back.
// (Screen pixels; called from draw() after the tracker arrows, with their top edge.)
export function drawAwayCue(top) {
  if (G.mode !== 'play' || !G.away || !G.away.length) return;
  const left = Math.max(0, Math.min(...G.away.map(q => q.left))), soon = left <= BACK_CUE;
  const first = G.away.reduce((a, q) => (q.left < a.left ? q : a)), who = capName(first.m);
  const text = soon ? `${who} is coming back: ${Math.ceil(left)}` : `${G.away.length > 1 ? 'Monsters took your people' : who + ' took someone'} · back in 0:${String(Math.ceil(left)).padStart(2, '0')}`;
  ctx.font = '800 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const w = Math.min(W - 16, ctx.measureText(text).width + 22), x = W / 2, y = top + 48;   // (under the row of arrows that sit along the top edge)
  ctx.fillStyle = soon && Math.floor(G.t * 4) % 2 ? 'rgba(179,38,30,.92)' : 'rgba(22,32,44,.78)';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 11, w, 22, 11); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(text, x, y + 0.5, W - 30);
  ctx.textBaseline = 'alphabetic';
}
