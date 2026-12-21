// The people you've found: the line that follows you, and what they add.
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { charge, hud } from '../core/hud.js';
import { note } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { Y, ctx } from '../core/view.js';
import { wakeIfDue } from '../monsters/index.js';

export const FOLLOW_GAP = 22;        // space between people in the train (kept tight so the tail stays near you)

export const has = id => G.party.some(f => f.role.id === id);

export const member = id => G.party.find(f => f.role.id === id);
// everyone out there this attempt who hasn't been taken has been found (see party/losses.js)
export const allFound = () => G.party.length === G.roles.length - (G.lost ? G.lost.length : 0);
// what the people with you add up to (see the fields in party/people)
export const partySpeed = () => G.party.reduce((k, f) => k * (f.role.speed || 1), 1);
export const partyEdge = () => G.party.reduce((k, f) => k * (f.role.monsterEdge || 1), 1);
export const partyShows = what => !!G.bonus.shows[what] || G.party.some(f => f.role.shows && f.role.shows[what]);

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
export function joinParty(role, x, y, text, pop) {
  G.party.push({ role, x, y, fx: 0 });
  note(text);
  G.pops.push({ x, y: y - 22, t: G.t, text: pop, gold: true, long: true });
  sfx.join(); buzz('medium');
  if (role.onJoin) role.onJoin(G.party[G.party.length - 1]);
  if (wakeIfDue()) {
    sfx.wake(); G.shake = 8;
    setTimeout(() => { if (G.mode === 'play') note('Something else woke up'); }, 2600);
  }
  if (allFound()) setTimeout(() => { if (G.mode === 'play') note(G.escape.goText || 'Everyone found: get to the helipad'); }, 2700);
  hud();
}

// the train: each person walks to their place along the path you took
export function updateTrain(dt) {
  let place = 0;
  if (G.mode !== 'ending') G.party.forEach(f => {
    // (once the repair has started the mechanic leaves the train and stays at the helicopter)
    if (f.seized || f.decoy) return;   // held by a monster, or out as a decoy (party/losses.js moves them)
    const want = f.atJob ? G.escape.workSpot() : pathBack(++place * FOLLOW_GAP);
    const dx = want.x - f.x, dy = want.y - f.y, d = Math.hypot(dx, dy);
    const step = Math.min(d, 150 * dt);
    f.moving = d > 1.5;
    if (d > 0.01) { f.x += dx / d * step; f.y += dy / d * step; if (Math.abs(dx) > 0.3) f.fx = Math.sign(dx); }
  });
}

// people's skills recharging, and anything else a person does every frame (see party/people)
export function updatePeople(dt) {
  const playing = F.playing;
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
  for (const f of G.party) if (f.role.onMonsterNear) f.role.onMonsterNear(f, b, dp, kind);
}
// what a grab costs, after anyone who softens it (nobody does yet)
export const grabHurt = base => G.party.reduce((h, f) => f.role.onGrabModifier ? f.role.onGrabModifier(h, f) : h, base);

// A small standing figure: coat, scarf, hat. You wear a dark coat and a red hat; the team wear their own colours.
export function drawFigure(x, y, fx, step, coat, hat, sc, frozen, medic) {
  ctx.save(); ctx.translate(x, Y(y)); ctx.scale(sc * 1.15, sc * 1.15);
  ctx.strokeStyle = coat; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-2.6, -6); ctx.lineTo(-2.6 + step * 2.5, 0); ctx.moveTo(2.6, -6); ctx.lineTo(2.6 - step * 2.5, 0); ctx.stroke();
  ctx.fillStyle = coat;
  ctx.beginPath(); ctx.ellipse(0, -12 - Math.abs(step) * 0.8, 6.8, 8.5, 0, 0, 7); ctx.fill();
  if (medic) {
    // the medic: a white coat (outlined so it shows on the snow) with a red cross
    ctx.strokeStyle = '#5d6b7c'; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.fillStyle = '#d2262b'; ctx.fillRect(-1.3 + fx * 1.5, -16.5, 2.6, 7.4); ctx.fillRect(-3.7 + fx * 1.5, -14.1, 7.4, 2.6);
  }
  ctx.strokeStyle = hat; ctx.lineWidth = 3;                                  // scarf, trailing behind
  ctx.beginPath(); ctx.moveTo(-4, -19); ctx.lineTo(4, -19); ctx.moveTo(-fx * 3, -19); ctx.lineTo(-fx * 9, -16 + step); ctx.stroke();
  ctx.fillStyle = frozen ? coat : '#f0d3b8';
  ctx.beginPath(); ctx.arc(fx * 1.2, -24, 5, 0, 7); ctx.fill();
  ctx.fillStyle = hat;
  ctx.beginPath(); ctx.arc(fx * 1.2, -25.5, 5.4, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(fx * 1.2 - 5.8, -26.4, 11.6, 2.2);
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(fx * 1.2, -31.5, 2.1, 0, 7); ctx.fill();
  ctx.restore();
}
// The little bar over the medic and the mechanic: how far their speed burst or noisemaker has recharged.
export function drawCharge(f) {
  const k = charge(f.role.id), w = 26, x = f.x - w / 2, y = Y(f.y) - 50;
  const ready = k >= 1, col = f.role.recharge.color;
  ctx.fillStyle = 'rgba(22,32,44,.7)'; ctx.fillRect(x - 2, y - 2, w + 4, 9);
  ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x, y, w, 5);
  ctx.fillStyle = ready ? col : '#9aa7b5'; ctx.fillRect(x, y, w * k, 5);
  if (ready) {
    ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * Math.sin(G.t * 7)})`; ctx.lineWidth = 1.5; ctx.strokeRect(x - 2, y - 2, w + 4, 9);
  }
}
// one of the team: their own `look` if they have one, otherwise a coat in their colour
export function figureOf(role, x, y, fx, step, sc) {
  if (role.look) role.look(x, y, fx, step, sc);
  else drawFigure(x, y, fx, step, role.color, '#1d2a3a', sc, 0);
}
