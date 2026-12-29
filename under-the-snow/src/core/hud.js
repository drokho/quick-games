// The bars and buttons over the game, and the tracker arrows at the edge of the screen.
import { iconURL } from './icons.js';
import { paintControls } from './settings.js';
import { G } from './state.js';
import { $, clamp } from './util.js';
import { H, W, ctx, onScreen } from './view.js';
import { FREEZE_AT, HP_MAX, grabCost } from '../party/player.js';
import { has } from '../party/train.js';
import { radioMarker } from '../escapes/radio.js';
import { MONSTERS, PEOPLE } from '../registry.js';
import { DEVICES, devCount, devGoing, devSecs } from '../world/devices.js';
import { tutHides, tutTrack } from './tutorial.js';
import { raidGateMarker } from '../raid/descent.js';
import { drawSigns } from '../sled/arrows.js';
import { waitingThere } from '../sled/ease.js';
import { sledButtonText } from '../sled/ride.js';
import { arrowKind } from '../monsters/alert.js';
import { gauge } from './gauge.js';

// the belt's buttons: [button id, count id, label id] for each place
const BELT_BTN = [['throw', 'lures', 'throwLbl'], ['dev2', 'dev2N', 'dev2Lbl'], ['dev3', 'dev3N', 'dev3Lbl']];

// the party slots at the top: one for each person this mission has to find
export function buildSlots() {
  $('party').innerHTML = G.roles.map(r => `<i id="slot-${r.id}" style="--c:${r.color}" title="${r.name}">${r.letter}${r.recharge && !(G.level && (G.level.ferry || G.level.ride)) ? `<u><b id="charge-${r.id}"></b></u>` : ''}</i>`).join('');
}

// how far a person's skill has recharged, 0 to 1 (1 = ready); see `recharge` in party/people
export const charge = id => { const r = PEOPLE[id].recharge; return 1 - clamp(G[r.cd] / r.every, 0, 1); };

// The HUD is written every frame, but the page is only touched when a value changes: writing
// the same text or width again still makes the browser restyle (and lay out) the page.
const txt = (id, v) => { const e = $(id); v = String(v); if (e.textContent !== v) e.textContent = v; };
const hide = (id, v) => { const e = $(id); if (e.hidden !== v) e.hidden = v; };
// bar widths move in half-percent steps so a slowly changing bar isn't a new layout every frame
const wide = (id, pct) => { const e = $(id), v = Math.round(pct * 2) / 2 + '%'; if (e.style.width !== v) e.style.width = v; };

// a button's picture: the item's icon (core/icons.js), set only when it changes
function btnIcon(btn, id) {
  const e = $(btn); if (e.dataset.ico === id) return;
  e.dataset.ico = id; const i = e.querySelector('i'); if (!i) return;
  i.classList.add('ico'); i.style.backgroundImage = `url(${iconURL(id, 26)})`;
}

export function hud() {
  wide('hpBar', clamp(G.hp / HP_MAX * 100, 0, 100));
  $('hp').classList.toggle('low', G.hp <= grabCost());
  wide('warmBar', clamp(G.warm, 0, 100));
  $('warm').classList.toggle('low', G.warm < 35);
  const fer = !!(G.sled && G.sled.ferry), me = id => G.party.find(f => f.role.id === id);
  for (const r of G.roles) { const f = me(r.id), e = $('slot-' + r.id); e.classList.toggle('on', !!f && (!fer || !!f.safe)); if (fer) e.classList.toggle('along', !!f && !f.safe); }     // (on the snowmobile: lit once they are back, ringed while they are with you)
  for (const r of G.roles) {
    if (!r.recharge || fer || G.level.ride) continue;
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
  txt('fixTxt', fx.ready ? (G.escape.readyText || 'Done: get to the way out') : fx.paused ? `${Math.floor(fx.done)} of ${fx.total}s · paused` : `${Math.floor(fx.done)} of ${fx.total}s`);
  const play = G.mode === 'play';
  hide('boost', !play); hide('kit', !play || tutHides('kit'));   // (the first play keeps Heal back until you are hurt)
  paintControls();            // the fixed joystick, if that's the one in use
  btnIcon('boost', 'boost'); btnIcon('kit', 'kit');
  $('boost').classList.toggle('none', G.boosts < 1 && G.boost <= 0);
  // the belt: one button for each kind of device you brought (#throw is the first place, then #dev2, #dev3)
  let sticksShown = false;
  BELT_BTN.forEach(([btn, n, lbl], i) => {
    const id = G.belt[i], e = $(btn), d = id && DEVICES[id];
    hide(btn, !play || !d);
    if (d) { if (e.dataset.off) delete e.dataset.off; } else if (!e.dataset.off) e.dataset.off = '1';       // (an empty place is not a piece the layout editor shows)
    if (e.dataset.dev !== (id || '')) { e.dataset.dev = id || ''; e.style.setProperty('--dc', d ? d.color : ''); e.setAttribute('aria-label', d ? `Use: ${d.name}` : `Belt device ${i + 1}`); }
    if (!d) return;
    // a stick is thrown before a noisemaker: the button shows the stick, with the noisemakers you still have in the corner
    const twig = id === 'noise' && G.sticks > 0, have = twig ? G.sticks : devCount(id), left = devGoing(id);
    if (twig) sticksShown = true;
    e.classList.toggle('none', (id === 'noise' ? G.lures + G.sticks : have) < 1 && left <= 0);
    e.classList.toggle('twig', twig); e.classList.toggle('going', left > 0);
    btnIcon(btn, twig ? 'stick' : id);
    txt(lbl, twig ? 'Stick' : left > 0 ? Math.ceil(devSecs(id)) + 's' : d.short); txt(n, have);
  });
  txt('lureBadge', G.lures); hide('lureBadge', !sticksShown || G.belt[0] !== 'noise');
  const sb = sledButtonText(); hide('sledBtn', !sb); if (sb) { txt('sledTxt', sb); $('sledBtn').classList.toggle('on', !!(G.sled && G.sled.on)); }      // a supply run: get on or off
  gauge();
  $('boost').classList.toggle('going', G.boost > 0);
  txt('boosts', G.boosts);
  document.body.classList.toggle('belt3', play && G.belt.length > 2);
  txt('kits', G.kits); $('kit').classList.toggle('none', G.kits < 1);
  // freezing: big blue words and the sides of the screen pulsing
  const cold = play && G.started && G.warm <= FREEZE_AT && !waitingThere();      // (waiting beside the way out the cold cannot end it, and the words would send you away from it: sled/ease.js)
  $('freeze').classList.toggle('on', cold); $('chill').classList.toggle('on', cold);
  if (cold) txt('freezeTxt', "Move, or you'll freeze to death");
}

export let lastArrows = [];
export let trackerTop = 116;       // where the arrows' area starts under the bars (screen pixels), as of the last frame
export function drawTracker() {
  lastArrows = [];
  if (G.mode !== 'play') return;
  if (G.sled) { trackerTop = 116 + (G.sled.ferry || G.sled.raid ? ($('fixbar').classList.contains('on') ? 60 : 0) + ($('radiobar').classList.contains('on') ? 60 : 0) : 0); lastArrows = drawSigns(); return; }      // a supply run has signs of its own
  const p = G.player, targets = [];
  for (const h of G.huts) if (h.role && !h.found) targets.push({ x: h.x, y: h.y, color: h.role.color, letter: h.role.letter, id: h.role.id });
  // someone taken on an earlier attempt, in their cocoon: their own colour and letter, with a cocoon badge
  for (const c of G.cocoons || []) if (!c.freed) targets.push({ x: c.x, y: c.y, color: c.role.color, letter: c.role.letter, id: c.role.id, cocoon: true });
  const way = G.escape.marker();          // (none on a replay: the vehicle has gone)
  if (way) targets.push(way);
  const gate = raidGateMarker(); if (gate) targets.push(gate);   // the descent: the way through the fence (raid/descent.js)
  const pick = radioMarker();             // the extraction point of a radio call (escapes/radio.js)
  if (pick) targets.push(pick);
  // every leviathan that's off the screen, always. With the scientist you can also tell whether
  // it has heard you: red and flashing when it's after something, grey and steady when it isn't.
  for (const b of G.beasts) {
    const kind = arrowKind(b), mk = kind && MONSTERS[b.type].marker(b);     // (none: a lurker lying hidden, or one that is not after you: monsters/alert.js)
    if (mk) targets.push(kind === 'soon' ? { ...mk, color: '#b3261e', danger: false } : mk);
  }
  const left = 30, right = W - 30, top = trackerTop = ($('fixbar').classList.contains('on') ? 176 : 116) + ($('radiobar').classList.contains('on') ? 60 : 0) + ($('note').classList.contains('on') && $('fixbar').classList.contains('on') ? 64 : 0), bottom = H - ($('mini').hidden ? 186 : 262);   // clear of the two rows of thumb buttons (and the minigame bar above them)
  const [px, py] = onScreen(p.x, p.y);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const t of targets) {
    const [sx, sy] = onScreen(t.x, t.y);
    // the first play (core/tutorial.js) hides arrows it hasn't explained yet and makes the one it is talking about pulse
    const tv = tutTrack(t), beat = 0.5 + 0.5 * Math.sin(performance.now() / 150);
    if (tv === 'hide') continue;
    if (sx > left && sx < right && sy > top && sy < bottom) {              // it's on the screen: no arrow needed
      if (tv === 'pulse') { ctx.strokeStyle = t.color; ctx.globalAlpha = 0.85 - 0.5 * beat; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(sx, sy - 14, 44 + 16 * beat, 30 + 11 * beat, 0, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      continue;
    }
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
    lastArrows.push({ id: t.id, x: ax2, y: ay2, ang, metres, color: t.color, alert: t.alert, pad: t.pad, cocoon: !!t.cocoon, pickup: !!t.pickup, pulse: tv === 'pulse' });
    ctx.save(); ctx.translate(ax2, ay2);
    if (tv === 'pulse') {
      // a glow that beats, and the arrow swelling with it
      ctx.globalAlpha = 0.5 - 0.35 * beat; ctx.fillStyle = t.color; ctx.beginPath(); ctx.arc(0, 0, 24 + 14 * beat, 0, 7); ctx.fill();
      ctx.globalAlpha = 0.9; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 21 + 9 * beat, 0, 7); ctx.stroke();
      ctx.scale(1.12 + 0.22 * beat, 1.12 + 0.22 * beat);
    }
    ctx.globalAlpha = t.danger ? 0.65 + 0.35 * Math.sin(G.t * 8) : 0.95;
    ctx.save(); ctx.rotate(ang);
    ctx.fillStyle = t.color; ctx.beginPath(); ctx.moveTo(24, 0); ctx.lineTo(11, -9); ctx.lineTo(11, 9); ctx.fill();
    ctx.restore();
    ctx.fillStyle = t.color; ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.font = '900 14px system-ui, sans-serif'; ctx.fillText(t.letter, 0, 1);
    if (t.pickup) {
      // the pickup's own icon: a small helicopter, seen from the side
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-9, -6); ctx.lineTo(7, -6); ctx.moveTo(-1, -6); ctx.lineTo(-1, -3); ctx.moveTo(3, 1); ctx.lineTo(10, -1); ctx.moveTo(-6, 7); ctx.lineTo(4, 7); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(-2, 1, 6.5, 4.2, 0, 0, 7); ctx.fill();
    }
    if (t.cocoon) {
      // the cocoon badge: a small pale egg with a crack, on the corner of the circle
      ctx.fillStyle = '#eef4fa'; ctx.strokeStyle = '#5d7595'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(11, -11, 6, 7.5, 0.35, 0, 7); ctx.fill(); ctx.stroke();
      ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(9, -16); ctx.lineTo(12, -12); ctx.lineTo(10, -10); ctx.lineTo(13, -6); ctx.stroke();
    }
    // how far, written on the side that's on the screen
    const lx = Math.abs(Math.cos(ang)) > 0.5 ? -Math.sign(Math.cos(ang)) * 32 : 0, ly = Math.abs(Math.cos(ang)) > 0.5 ? 0 : -Math.sign(Math.sin(ang)) * 24;
    ctx.font = '800 11px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(223,231,239,.9)'; ctx.lineWidth = 3; ctx.strokeText(metres + 'm', lx, ly);
    ctx.fillStyle = '#16202c'; ctx.fillText(metres + 'm', lx, ly);
    ctx.restore();
  }
  ctx.textBaseline = 'alphabetic';
}
