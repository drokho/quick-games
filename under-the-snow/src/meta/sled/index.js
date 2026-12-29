// THE SUPPLY RUN, outside the mission: from the base after the raid, as often as you like. The briefing on the
// desk (where, what is out there, your belt), playing it (levels/sled.js, sled/ride.js), and the report.
//   save().sled = null, or { runs, home, best, told: { ride, thrown, knocked, bank } }   (told: cards already shown)
// Rules: what you find is banked only when you get back through the gate. Caught or frozen, the base brings you in: what
// you found on that run stays out there and everything you own is as it was when you left (as on the mountain).
import '../result.css';
import { track } from '../../core/analytics.js';
import { dropMission } from '../../core/midsave.js';
import { G } from '../../core/state.js';
import { sfx } from '../../core/audio.js';
import { iconEl, itemChips } from '../../core/icons.js';
import { setZoom } from '../../core/view.js';
import { SLED_LEVEL } from '../../levels/sled.js';
import { resumeMission, startMission } from '../../level.js';
import { DEVICES } from '../../world/devices.js';
import { SLED } from '../../sled/ride.js';
import { prewarmSled } from '../../sled/art.js';
import { deskButton, panel, paper, section } from '../camp/desk.js';
import { bankGear, belt, kitCap, known, owned, partsText } from '../gear.js';
import { bonusesNow } from '../progress.js';
import { persist, save } from '../save.js';
import { clear, clockText, el, screen } from '../ui.js';
import { beltJump, beltView } from '../workshop.js';
import { RAID_DEV, raidDone } from '../raid/state.js';

let root = null, hooks = {}, runNo = 0, timers = [];
const levels = () => hooks.levels();
const rec = () => { const s = save(); if (!s.sled) s.sled = { runs: 0, home: 0, best: 0, told: {} }; if (!s.sled.told) s.sled.told = {}; return s.sled; };
export const sledOpen = () => !!root && root.classList.contains('on');
export function hideSled() { if (!root) return; for (const t of timers) clearTimeout(t); timers = []; root.classList.remove('on', 'rpt', 'rDone'); clear(root); }
const showScreen = () => { hooks.enter(); hooks.hideAll(); root.classList.add('on'); };
export const isSledSnap = snap => !!snap && snap.levelId === SLED_LEVEL.id;

// ---- before ----
export function openSledBriefing() {
  showScreen(); prewarmSled();
  const start = deskButton('Ride out', () => playSled()), back = deskButton('Base', () => hooks.toBase(), { ghost: true });
  start.id = 'mSledStart'; back.id = 'mSledBack';
  const best = rec().best;
  const jump = beltJump();
  const p = panel('Supply run', [
    jump,
    paper('Outside the wall', [
      'Eight cabins stand empty in the snow round the base. Whoever lived there left in a hurry, and left things behind: parts for the workshop, and supplies.',
      el('p', { text: 'Take the snowmobile. Go as far as you dare, and come back when you like. You keep what you find only if you bring it back through the gate.' }),
      best ? el('p', { class: 'deskMark', text: `Best haul so far: ${best} parts.` }) : null
    ].filter(Boolean), { tilt: true }),
    section('What is out there', paper('', [
      'The two cabins near the base hold a little. The three beyond them hold more. The three furthest out hold the most.',
      el('p', { text: 'The leviathans hear the engine from a long way off, and they come from any side. Flat out on open snow you are faster than they are. They gain on you when you slow down, and trees and rocks slow them. The longer you are out, the more of them come.' })])),
    section('Your belt', beltView(levels(), null, () => jump && jump.refresh()), el('p', { class: 'deskSmall', text: 'If a leviathan catches you, a crew from the base brings you in. You lose what you found on that run, and nothing you already own.' }))
  ].filter(Boolean), null, { foot: [back, start] });
  p.dataset.panel = 'sled-briefing';
  root.append(p); p.querySelector('.deskBody').scrollTop = 0; start.focus({ preventScroll: true });
}

// ---- the run ---- (`snap`: one in progress, picked up again; `free`: no monsters, nothing kept: the test build only)
export async function playSled(snap, free) {
  hideSled(); hooks.hideAll();
  const s = save(), R = rec(), kit = kitCap();
  let def;
  if (snap) def = { ...snap.def };
  else {
    const b = belt(), dev = {};
    for (const id of b) if (id !== 'noise') dev[id] = owned(id);
    def = { ...SLED_LEVEL, attempt: {}, free: !!free, toldCards: { ...R.told },
      loot: { ...SLED_LEVEL.loot, stock: { boosts: s.stock.boosts, lures: s.stock.lures, sticks: s.stock.sticks, kits: s.stock.kits || 0, dev }, belt: b, kitCap: kit, known: known(), page: null },
      bonuses: bonusesNow(levels()).map(q => ({ type: q.type, count: q.count })) };
    if (!free) { R.runs++; persist(); track('sled_run_start', { run: R.runs, belt: b, boosts: s.stock.boosts, health: s.stock.kits || 0 }); }
  }
  const mine = ++runNo;
  hooks.running(true); setZoom(SLED.zoom); document.body.classList.add('sledRun');
  let res;
  try { res = await (snap ? resumeMission(def, snap, { showResult: false, keep: { sled: true } }) : startMission(def, { showResult: false, drop: false, keep: free ? null : { sled: true } })); }
  catch (e) { console.warn('[under-the-snow] supply run', e); res = null; dropMission(); }
  if (mine !== runNo) return;
  hooks.running(false); setZoom(1); document.body.classList.remove('sledRun');
  if (G.sled) { Object.assign(R.told, G.sled.told); G.sled = null; }
  persist();
  if (!res) { hooks.toBase(); return; }
  const parts = res.parts || {}, n = Object.values(parts).reduce((a, v) => a + v, 0), home = res.outcome === 'escaped', q = res.sled || { cabins: 0, of: 8, crashes: 0 };
  if (!free) track('sled_run_end', { outcome: res.outcome, seconds: Math.round(res.time || 0), electronics: parts.elec || 0, engine: parts.engine || 0, scrap: parts.scrap || 0, cabins: q.cabins, crashes: q.crashes, far: q.far || 0 });
  if (res.outcome === 'quit') { if (res.restart) { playSled(null, free); return; } hooks.toBase(); return; }
  let gear = null;
  if (free) { hooks.toBase(); return; }
  if (home) {
    gear = bankGear(levels(), SLED_LEVEL, res, { escaped: true, firstEscape: false, wasComplete: false, fresh: [], page: null, kitCap: kit });
    R.home++; R.best = Math.max(R.best || 0, n); persist();
    track('parts_banked', { level: SLED_LEVEL.id, electronics: parts.elec || 0, engine: parts.engine || 0, scrap: parts.scrap || 0 });
  }
  report(res, gear, n, q, home);
}

// ---- after: the report, in the look of the mission reports (meta/result.css) ----
const row = (label, value, id) => el('p', { class: 'rRow' }, el('span', { text: label }), el('i', { 'aria-hidden': 'true' }), el('b', { id: id || null, text: value }));
const NAME = { elec: 'Electronics', engine: 'Engine parts', scrap: 'Scrap' };
function report(res, gear, n, q, home) {
  showScreen(); root.classList.add('rpt');
  const got = res.parts || {}, R = rec();
  const why = res.outcome === 'froze' ? 'The cold stopped you out there. A crew from the base found you and brought you in to get warm.' : 'The leviathan had you off the snowmobile and into the snow. A crew from the base drew the leviathan away with noisemakers and brought you in.';
  const said = home ? (n ? null : 'You came back with nothing this time. Nothing lost, either.') : why + (n ? ' What you had found is still out there. Everything you already owned is safe at the base.' : ' Everything you own is safe at the base.');
  const sheet = el('article', { class: 'rPaper' }, el('i', { class: 'rBar', 'aria-hidden': 'true' }),
    el('p', { class: 'rHd' }, el('span', { text: 'Military base · Supply run' }), el('span', { text: 'No. ' + String(R.runs).padStart(2, '0') })),
    el('h2', { class: 'rName', text: 'Supply run' }),
    row('Outcome', home ? 'Back through the gate' : 'Brought in by the base', 'mSledTitle'),
    row('Time outside', clockText(res.time)), row('Cabins searched', `${q.cabins} of ${q.of}`),
    q.crashes ? row('Thrown off', `${q.crashes} time${q.crashes === 1 ? '' : 's'}`) : null,
    said ? el('p', { class: 'rTyped', id: 'mSledWhy', text: said }) : null,
    el('div', { class: 'rEnd' }, el('div', { class: 'rStamp ' + (home ? 'ok' : 'bad'), id: 'mSledStamp', style: '--d:.7s', role: 'img', 'aria-label': home ? 'Home' : 'Lost the haul' }, el('b', { text: home ? 'Home' : 'Haul lost' }), el('small', { text: home ? 'On the snowmobile' : 'Rider safe' })),
      home && n && n >= (R.best || 0) && R.home > 1 ? el('p', { class: 'rHand', text: 'Best haul yet.' }) : null));
  const sent = gear ? Object.keys(gear.toCamp.dev).map(id => ({ id, n: gear.toCamp.dev[id], text: DEVICES[id].name.toLowerCase() })).concat(gear.toCamp.kits ? [{ id: 'kit', n: gear.toCamp.kits, text: `health pack${gear.toCamp.kits > 1 ? 's' : ''}` }] : []) : [];
  const haul = el('section', { class: 'rSec', id: 'mSledHaul' }, el('h3', {}, el('span', { text: 'The haul' }), home ? null : el('em', { text: 'left in the snow' })),
    home ? el('div', { class: 'rTrays' }, Object.keys(NAME).map(k => el('div', { class: 'rTray' + (got[k] ? '' : ' none'), 'data-part': k, 'aria-label': `${got[k] || 0} ${NAME[k].toLowerCase()}` }, iconEl(k, 30, ''), el('b', { text: '+' + (got[k] || 0) }), el('span', { text: NAME[k] }))))
      : el('p', { class: 'rFrom', text: n ? `Left behind: ${partsText(got)}.` : 'Nothing found yet.' }),
    sent.length ? el('div', { class: 'rTag' }, el('span', { text: 'Sent to the base' }), itemChips(sent, 20)) : null);
  const P = save().parts, stock = el('section', { class: 'rStock' }, el('em', { text: 'You have now' }),
    itemChips([{ id: 'elec', n: P.elec, text: 'electronics' }, { id: 'engine', n: P.engine, text: 'engine parts' }, { id: 'scrap', n: P.scrap, text: 'scrap' }, { id: 'boost', n: owned('boost'), text: 'speed boosts' }, ...belt().map(id => ({ id, n: owned(id), text: DEVICES[id].name.toLowerCase() + 's' }))], 20));
  const again = el('button', { class: 'rBtn ghost', id: 'mSledAgain', type: 'button', text: 'Ride out again', onclick: () => openSledBriefing() });
  const base = el('button', { class: 'rBtn', id: 'mSledBase', type: 'button', text: 'To the base', onclick: () => hooks.toBase() });
  root.append(el('div', { class: 'mScroll rScroll', tabindex: '0', onpointerdown: () => root.classList.add('rDone') }, el('div', { class: 'rWrap' }, sheet, haul, stock)), el('div', { class: 'rFoot' }, again, base));
  timers.push(setTimeout(() => { if (sledOpen()) { try { sfx.thump(); } catch (e) { /* no sound yet */ } root.classList.add('rDone'); } }, 1100));
}

// Enter / Space / Esc on the briefing and the report
export function sledKey(k) {
  const press = id => { const b = document.getElementById(id); if (b) { b.click(); return true; } return false; };
  if (k === 'Enter' || k === ' ') return press('mSledStart') || press('mSledBase');
  if (k === 'Escape') return press('mSledBack') || press('mSledBase');
  return false;
}
// h: { enter(), hideAll(), toBase(), running(on), levels() } from meta/flow.js
export function initSled(h) {
  hooks = h; root = screen('mSled', 'Supply run');
  if (RAID_DEV && (/[?&]sled\b/.test(location.search) || import.meta.env.VITE_SLED_PREVIEW)) preview = true;
  if (window.__test) window.__test.sledMeta = { open: openSledBriefing, play: playSled, isOpen: sledOpen, rec, ready: raidDone };
}
// A WAY IN FOR TRYING IT (the test build only): `?sled`, or a build made with VITE_SLED_PREVIEW=1. Start shows a card to pick from.
let preview = false;
export const sledPreview = () => preview;
export function pickSledPreview(fresh, onBase) {
  showScreen();
  const b = (text, id, fn) => el('button', { class: 'mBtn', type: 'button', id, text, onclick: () => { hideSled(); fresh(); fn(); } });
  root.append(el('div', { class: 'raidPlate plain' }, el('div', { class: 'raidPlateShade' }), el('div', { class: 'raidPlatePanel' },
    el('p', { class: 'raidKicker', text: 'For trying it' }), el('h2', { text: 'The snowmobile' }),
    el('p', { class: 'raidPlateText', text: 'Supply runs from the military base, on a made-up save after the raid. Pick where to start.' }),
    b('Supply run', 'mTrySled', openSledBriefing), b('Free ride with no monsters', 'mTryFree', () => playSled(null, true)), b('Base', 'mTryBase', onBase),
    el('p', { class: 'raidSmall', style: 'color:#c9d6e6', text: 'Free ride is for getting the feel of it: nothing hunts you and nothing you find is kept. The first two keep the parts you bring home for as long as this page remembers them.' }))));
}
// The same for the mountain on the snowmobile (sled/ferry.js): `?ferry`, or a build made with VITE_FERRY_PREVIEW=1.
export const ferryPreview = () => RAID_DEV && (/[?&]ferry\b/.test(location.search) || !!import.meta.env.VITE_FERRY_PREVIEW);
const TRY = ['the pines', 'the old road', 'the open slopes', 'the frozen lake', 'the far shore'];
// go: { first(), level(n), free() }
export function pickFerryPreview(go) {
  showScreen();
  const b = (text, id, fn) => el('button', { class: 'mBtn', type: 'button', id, text, style: 'min-height:40px;padding:8px 18px;font-size:14px;letter-spacing:.06em;margin:0 0 8px', onclick: () => { hideSled(); fn(); } }), ready = levels().filter(l => l.ferry).slice(0, +(import.meta.env.VITE_FERRY_UPTO || 5));
  root.append(el('div', { class: 'raidPlate plain' }, el('div', { class: 'raidPlateShade' }), el('div', { class: 'raidPlatePanel' },
    el('p', { class: 'raidKicker', text: 'For trying it' }), el('h2', { text: 'The mountain on the snowmobile' }),
    b('Level 1, first time', 'mTryFirst', go.first), ...ready.map((l, i) => b(`Level ${i + 1}: ${TRY[i]}`, 'mTry' + (i + 1), () => go.level(i))), b('No monsters', 'mTryRide', go.free),
    el('p', { class: 'raidSmall', style: 'color:#c9d6e6', text: 'The first one starts a new made-up save, with the guide on. The others have no guide.' }))));
}
