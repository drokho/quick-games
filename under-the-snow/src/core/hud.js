// The bars and buttons over the game, and the tracker arrows at the edge of the screen.
import { paintControls } from './settings.js';
import { G } from './state.js';
import { $, clamp } from './util.js';
import { H, W, ctx, onScreen } from './view.js';
import { FREEZE_AT, HP_MAX, grabCost } from '../party/player.js';
import { has } from '../party/train.js';
import { MONSTERS, PEOPLE } from '../registry.js';

// the party slots at the top: one for each person this mission has to find
export function buildSlots() {
  $('party').innerHTML = G.roles.map(r => `<i id="slot-${r.id}" style="--c:${r.color}" title="${r.name}">${r.letter}${r.recharge ? `<u><b id="charge-${r.id}"></b></u>` : ''}</i>`).join('');
}

// how far a person's skill has recharged, 0 to 1 (1 = ready); see `recharge` in party/people
export const charge = id => { const r = PEOPLE[id].recharge; return 1 - clamp(G[r.cd] / r.every, 0, 1); };

// The HUD is written every frame, but the page is only touched when a value changes: writing
// the same text or width again still makes the browser restyle (and lay out) the page.
const txt = (id, v) => { const e = $(id); v = String(v); if (e.textContent !== v) e.textContent = v; };
const hide = (id, v) => { const e = $(id); if (e.hidden !== v) e.hidden = v; };
// bar widths move in half-percent steps so a slowly changing bar isn't a new layout every frame
const wide = (id, pct) => { const e = $(id), v = Math.round(pct * 2) / 2 + '%'; if (e.style.width !== v) e.style.width = v; };

export function hud() {
  wide('hpBar', clamp(G.hp / HP_MAX * 100, 0, 100));
  $('hp').classList.toggle('low', G.hp <= grabCost());
  wide('warmBar', clamp(G.warm, 0, 100));
  $('warm').classList.toggle('low', G.warm < 35);
  for (const r of G.roles) $('slot-' + r.id).classList.toggle('on', has(r.id));
  for (const r of G.roles) {
    if (!r.recharge) continue;
    const id = r.id, k = charge(id);
    wide('charge-' + id, k * 100);
    $('slot-' + id).classList.toggle('ready', has(id) && k >= 1);
  }
  const fx = G.fix;
  txt('fixLbl', fx.label);
  $('fixbar').classList.toggle('on', G.mode === 'play' && fx.started);
  $('fixbar').classList.toggle('going', fx.on);
  $('fixbar').classList.toggle('stopped', fx.paused && !fx.ready);
  $('fixbar').classList.toggle('ready', fx.ready);
  wide('fixFill', clamp(fx.done / fx.total * 100, 0, 100));
  txt('fixTxt', fx.ready ? (G.escape.readyText || 'Done: get back to it') : fx.paused ? `${Math.floor(fx.done)} of ${fx.total}s · paused` : `${Math.floor(fx.done)} of ${fx.total}s`);
  const play = G.mode === 'play';
  hide('throw', !play); hide('boost', !play);
  paintControls();            // the fixed joystick, if that's the one in use
  $('throw').classList.toggle('none', G.lures + G.sticks < 1); $('boost').classList.toggle('none', G.boosts < 1 && G.boost <= 0);
  // a stick is thrown before a noisemaker: the button shows the stick, with the noisemakers you still have in the corner
  $('throw').classList.toggle('stick', G.sticks > 0);
  txt('throwLbl', G.sticks > 0 ? 'Stick' : 'Throw');
  txt('lureBadge', G.lures); hide('lureBadge', G.sticks < 1);
  $('boost').classList.toggle('going', G.boost > 0);
  txt('lures', G.sticks > 0 ? G.sticks : G.lures); txt('boosts', G.boosts);
  // freezing: big blue words and the sides of the screen pulsing
  const cold = play && G.started && G.warm <= FREEZE_AT;
  $('freeze').classList.toggle('on', cold); $('chill').classList.toggle('on', cold);
  if (cold) txt('freezeTxt', "Move, or you'll freeze to death");
}

export let lastArrows = [];
export function drawTracker() {
  lastArrows = [];
  if (G.mode !== 'play') return;
  const p = G.player, targets = [];
  for (const h of G.huts) if (h.role && !h.found) targets.push({ x: h.x, y: h.y, color: h.role.color, letter: h.role.letter, id: h.role.id });
  targets.push(G.escape.marker());
  // every leviathan that's off the screen, always. With the scientist you can also tell whether
  // it has heard you: red and flashing when it's after something, grey and steady when it isn't.
  for (const b of G.beasts) {
    targets.push(MONSTERS[b.type].marker(b));
  }
  const left = 30, right = W - 30, top = ($('fixbar').classList.contains('on') ? 176 : 116) + ($('radiobar').classList.contains('on') ? 60 : 0) + ($('note').classList.contains('on') && $('fixbar').classList.contains('on') ? 64 : 0), bottom = H - ($('mini').hidden ? 128 : 208);
  const [px, py] = onScreen(p.x, p.y);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of targets) {
    const [sx, sy] = onScreen(t.x, t.y);
    if (sx > left && sx < right && sy > top && sy < bottom) continue;      // it's on the screen: no arrow needed
    // from you towards it, stopped at the edge of the safe area
    const dx = sx - px, dy = sy - py;
    let k = 1e9;
    if (dx > 0) k = Math.min(k, (right - px) / dx); else if (dx < 0) k = Math.min(k, (left - px) / dx);
    if (dy > 0) k = Math.min(k, (bottom - py) / dy); else if (dy < 0) k = Math.min(k, (top - py) / dy);
    const ax = px + dx * k, ay = py + dy * k, ang = Math.atan2(dy, dx);
    const metres = Math.round(Math.hypot(t.x - p.x, t.y - p.y) / 10);
    let ax2 = ax, ay2 = ay;
    // two arrows landing on the same spot: slide the later one along the edge
    for (let n = 0; n < 6 && lastArrows.some(o => Math.hypot(o.x - ax2, o.y - ay2) < 40); n++) {
      if (Math.abs(ay2 - top) < 2 || Math.abs(ay2 - bottom) < 2) ax2 = clamp(ax2 + (ax2 < W / 2 ? 42 : -42), left, right);
      else ay2 = clamp(ay2 + (ay2 < H / 2 ? 42 : -42), top, bottom);
    }
    lastArrows.push({ id: t.id, x: ax2, y: ay2, ang, metres, color: t.color, alert: t.alert, pad: t.pad });
    ctx.save(); ctx.translate(ax2, ay2);
    ctx.globalAlpha = t.danger ? 0.65 + 0.35 * Math.sin(G.t * 8) : 0.95;
    ctx.save(); ctx.rotate(ang);
    ctx.fillStyle = t.color; ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(11, -9); ctx.lineTo(11, 9); ctx.fill();
    ctx.restore();
    ctx.fillStyle = t.color; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 14px system-ui, sans-serif'; ctx.fillText(t.letter, 0, 1);
    // how far, written on the side that's on the screen
    const lx = Math.abs(Math.cos(ang)) > 0.5 ? -Math.sign(Math.cos(ang)) * 32 : 0, ly = Math.abs(Math.cos(ang)) > 0.5 ? 0 : -Math.sign(Math.sin(ang)) * 24;
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(223,231,239,.9)'; ctx.lineWidth = 3; ctx.strokeText(metres + 'm', lx, ly);
    ctx.fillStyle = '#16202c'; ctx.fillText(metres + 'm', lx, ly);
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
}
