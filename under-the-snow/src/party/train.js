// The people you've found: the line that follows you, and what they add.
import { track } from '../core/analytics.js';
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { charge, hud } from '../core/hud.js';
import { note, toast } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { Y, ctx } from '../core/view.js';
import { TOP, drawPlain, drawRole } from './figure.js';
import { wakeIfDue } from '../monsters/index.js';
import { bareName, capName } from '../monsters/names.js';
import { tutEveryone, tutHides, tutJoin } from '../core/tutorial.js';
import { hutAt } from '../world/buildings.js';
import { FERRY, backCount, boarding, ferrying, joinWords, seatAt } from '../sled/ferry.js';
import { BODY_R, clearOfScenery } from '../world/props.js';

export const FOLLOW_GAP = 16;        // space between people in the train (kept tight so the tail stays near you; 22 before people were drawn 30% smaller)

export const MOVE_SPEED = 8;         // world units a second: slower than this a follower is standing
export const MOVE_HOLD = 0.14;       // seconds they keep walking after the last frame they moved (no flicker between frames)
const PLAYER_PACE = 95;              // PLAYER_SPEED (not imported: player.js imports this file)
// The follower's walk as the sine the figures want: their own phase, advanced by how fast they go
// (the same rate as yours, `p.walk`). Endings and the panicker move people themselves: those keep the clock.
export const walkOf = (f, i) => f.walkAt != null && Math.abs(G.t - f.walkAt) < 0.1 ? Math.sin(f.walk) : Math.sin(G.t * 12 * (G.boost > 0 ? 1.4 : 1) + i * 1.7);

export const has = id => G.party.some(f => f.role.id === id);

export const member = id => G.party.find(f => f.role.id === id);
// everyone out there this attempt who hasn't been taken has been found (see party/losses.js)
export const allFound = () => (ferrying() ? backCount() : G.party.length) === G.roles.length - (G.lost ? G.lost.length : 0);   // (on the snowmobile: everyone is BACK)
// what the people with you add up to (see the fields in party/people)
// (on a level on the snowmobile what a person does starts once they are back, and is sled/ferry.js HELP; only the scientist's ring is this one)
export const partySpeed = () => ferrying() ? 1 : G.party.reduce((k, f) => k * (f.role.speed || 1), 1);
export const partyEdge = () => ferrying() ? 1 : G.party.reduce((k, f) => k * (f.role.monsterEdge || 1), 1);
export const partyShows = what => !!G.bonus.shows[what] || G.party.some(f => f.role.shows && f.role.shows[what] && (f.safe || !ferrying()));

// The point `back` units behind you along the way you came.
export function pathBack(back) {
  const P = G.path;
  let run = 0;
  for (let i = P.length - 1; i > 0; i--) {
    const step = Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y);
    if (run + step >= back) { const f = (back - run) / (step || 1); return { x: P[i].x + (P[i - 1].x - P[i].x) * f, y: P[i].y + (P[i - 1].y - P[i].y) * f }; }
    run += step;
  }
  return P[0];
}

// Someone joins the train: found in their hut, or broken out of a cocoon (world/cocoons.js).
export function join(h) {
  h.found = true;
  joinParty(h.role, h.x + 22, h.y - 8, `${h.role.name} found: ${h.role.joinText}`, h.role.name.toUpperCase() + ' FOUND');
}
export function joinParty(role, x, y, text, pop, from, more) {
  G.party.push({ role, x, y, fx: 0 });
  if (G.level && G.level.id) track('person_rescued', { level: G.level.id, from: from || 'hut', ...(more && more.start ? { start: true } : {}) });
  const first = tutJoin(role, from);          // the first play explains the first rescue (core/tutorial.js)
  if (first) { if (!first.said) note(first.text, first.opts); } else if (ferrying()) joinWords(role, more && more.said); else note(text);
  G.pops.push({ x, y: y - 22, t: G.t, text: pop, gold: true, long: true });
  sfx.join(); buzz('medium');
  if (role.onJoin) role.onJoin(G.party[G.party.length - 1]);
  const woke = wakeIfDue();
  if (woke) {
    sfx.wake(); G.shake = 8;
    // name what woke: "A second leviathan woke up", "The tracker woke up"
    const said = woke.map(type => (G.beasts.filter(m => m.type === type).length + (G.away || []).filter(q => q.m.type === type).length > 1 ? 'A second ' + bareName(type) : capName(type))).join(' and ') + ' woke up';
    const hid = tutHides('woke');
    if (hid !== true) setTimeout(() => { if (G.mode === 'play') (hid === 'toast' ? toast : note)(said); }, 2600);   // (the first play says so on its own card)
  }
  if (allFound()) setTimeout(() => {
    if (G.mode !== 'play') return;
    const all = tutEveryone();          // the first play explains the helicopter and shows its arrow
    if (all) note(all.text, all.opts); else note(G.escape.goText || 'Everyone found: get to the helipad');
  }, 2700);
  hud();
}

// the train: each person walks to their place along the path you took
export function updateTrain(dt) {
  let place = 0;
  if (G.mode !== 'ending') G.party.forEach(f => {
    // (once the repair has started the mechanic leaves the train and stays at the helicopter)
    if (f.aboard || f.fall) return;                // on the snowmobile, or thrown off it (sled/ferry.js)
    if (f.seized || f.decoy || f.solo) return;   // held by a monster, out as a decoy, or running on their own on the descent (raid/descent.js)
    const want = f.atJob ? G.escape.workSpot() : f.safe ? f.home : boarding() ? seatAt() : pathBack(++place * FOLLOW_GAP);
    const dx = want.x - f.x, dy = want.y - f.y, d = Math.hypot(dx, dy);
    const step = Math.min(d, (ferrying() && f.role.id === 'injured' && !f.safe ? FERRY.limp : 150) * dt);
    // Walking or not is judged by speed, held for a moment, never by how far this one frame went: at a
    // walk a frame covers about 1.5 units, so the old test (`d > 1.5`) flipped every frame (see walkOf).
    const v = dt > 0 ? step / dt : 0;
    if (v > MOVE_SPEED) f.moveT = MOVE_HOLD; else f.moveT = Math.max(0, (f.moveT || 0) - dt);
    f.moving = f.moveT > 0;
    if (f.moving) { f.walk = (f.walk == null ? place * 1.7 : f.walk) + dt * 11 * Math.max(0.5, Math.min(1.4, v / PLAYER_PACE)); f.walkAt = G.t; }
    if (d > 0.01) {
      f.x += dx / d * step; f.y += dy / d * step; if (Math.abs(dx) > 0.3) f.fx = Math.sign(dx);
      // which way they are heading (their flashlight points there: core/night.js)
      if (step > 0.2) { f.hx = dx / d; f.hy = dy / d; }
      // trees and rocks are solid for them too: they slide round, like you
      if (!f.atJob && !hutAt(f.x, f.y)) clearOfScenery(f, BODY_R - 1, dx / d, dy / d, step);
    }
  });
}

// people's skills recharging, and anything else a person does every frame (see party/people)
export function updatePeople(dt) {
  const playing = F.playing;
  if (ferrying() || (G.sled && G.sled.raid)) return;
  for (const r of G.roles) {
    if (r.recharge) {
      const key = r.recharge.cd, before = G[key]; G[key] = Math.max(0, before - dt);
      if (before > 0 && G[key] <= 0 && has(r.id) && playing) {   // just finished recharging
        const f = member(r.id);
        G.pops.push({ x: f.x, y: f.y - 22, t: G.t, text: r.recharge.readyText, gold: true }); sfx.ready();
      }
    }
    if (r.onUpdate && has(r.id)) r.onUpdate(member(r.id), dt);
  }
}
// a monster is at distance dp from you this frame: the people with a skill for that get their turn
export function monsterNear(b, dp, kind) {
  if (ferrying() || (G.sled && G.sled.raid)) return;
  for (const f of G.party) if (f.role.onMonsterNear) f.role.onMonsterNear(f, b, dp, kind);
}
// what a grab costs, after anyone who softens it (nobody does yet)
export const grabHurt = base => ferrying() ? base : G.party.reduce((h, f) => f.role.onGrabModifier ? f.role.onGrabModifier(h, f) : h, base);

// A small standing figure: coat, scarf, hat. You wear a dark coat and a red hat; the team wear their own colours.
// People are drawn by party/figure.js. `drawFigure` is the old call (a coat and a hat colour).
export function drawFigure(x, y, fx, step, coat, hat, sc) { drawPlain(x, y, fx, step, coat, hat, sc); }
// The little bar over the medic and the mechanic: how far their speed burst or noisemaker has recharged.
export function drawCharge(f) {
  if (G.raid && G.raid.cine) return;
  const k = charge(f.role.id), w = 20, x = f.x - w / 2, y = Y(f.y) - (TOP + 9);
  const ready = k >= 1, col = f.role.recharge.color;
  ctx.fillStyle = 'rgba(22,32,44,.7)'; ctx.fillRect(x - 2, y - 2, w + 4, 9);
  ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, y, w, 5);
  ctx.fillStyle = ready ? col : '#9aa7b5'; ctx.fillRect(x, y, w * k, 5);
  if (ready) {
    ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * Math.sin(G.t * 7)})`; ctx.lineWidth = 1.5; ctx.strokeRect(x - 2, y - 2, w + 4, 9);
  }
}
// one of the team: their own `look` if they have one, otherwise the figure for their kind
export function figureOf(role, x, y, fx, step, sc) {
  if (role.look) role.look(x, y, fx, step, sc);
  else drawRole(role, x, y, fx, step, sc);
}
