// THE CAMP: the night camp you come home to (meta/camp/scene.js), fed from the save. Everyone you
// have saved stands round the fire; the ones still out there are outlines, and a lantern is kept lit
// for anyone dragged away. The buildings are the camp's menus, each a field-desk panel
// (meta/camp/desk.js, filled by meta/workshop.js):
//   the lab       the pages you have found, and what the lab has built from them
//   the workshop  parts, builds and camp upgrades (the parts chips open it too)
//   the board     a photo of everyone: saved, TAKEN, or still out there (tapping a person opens it on them)
//   the belt      the two kinds of device you carry (any slot in the bar opens it)
//   the helipad   and the big button in the bar: back to the map, in one tap
// No timers, and nothing here blocks leaving. The scene only animates while the camp is the screen
// you are looking at: it stops when the camp is hidden, behind a panel, or when the tab is.
import { BASE_DRAWN, BASE_SITE, CAMP_DRAWN, CAMP_SITE, createCamp } from './camp/scene.js';
import { RAID_DEV, raidDone } from './raid/state.js';
import { deskButton, panel, section } from './camp/desk.js';
import { beltTipDue, known } from './gear.js';
import { menuButton } from './metamenu.js';
import { photoImg } from './photos.js';
import { el, screen } from './ui.js';
import { persist, save } from './save.js';
import { beltView, boardView, campData, journalView, labView, peopleMark, peopleNow, workshopView } from './workshop.js';

let root = null, camp = null, campA = null, campB = null, campP = null, open = null, levels = [], opts = {};
// after the raid the camp is gone: the same screen shows the military base (the scene's second site), with the same panels
function pickScene() {
  // the camp is the game's own drawn view; the photograph is kept behind `?campphoto` (or window.__campPhoto) to compare
  const atBase = raidDone(), photo = RAID_DEV && (/[?&]campphoto\b/.test(location.search) || !!window.__campPhoto), next = atBase ? campB : photo ? campP : campA;
  for (const q of [campA, campB, campP]) if (q && q !== next) { q.stop(); q.el.hidden = true; const was = q.el.querySelector('.campFly'); if (was) was.removeAttribute('id'); }
  next.el.hidden = false;
  const fly = next.el.querySelector('.campFly'); if (fly) fly.id = 'mBaseBack';
  camp = next; root.setAttribute('aria-label', atBase ? 'The base' : 'Camp');
  if (window.__test && window.__test.camp) window.__test.camp.scene = camp;
}
// what each building held when you last opened it, so a "!" shows only for something new
function seenNow() {
  const s = save();
  if (!s.camp) s.camp = { pages: 0, known: [], people: '0/0' };
  return s.camp;
}
const refresh = () => { if (camp && baseOpen()) camp.set(campData(levels, seenNow())); };

function closePanel() {
  if (!open) return;
  open.remove(); open = null;
  refresh();
  if (baseOpen()) { camp.start(); const f = root.querySelector('.campFly'); if (f) f.focus({ preventScroll: true }); }
}
function show(id, p) {
  if (open) { open.remove(); open = null; }
  open = p; p.dataset.panel = id;
  root.append(p);
  camp.stop();                                   // nothing moves behind a panel
  const f = p.querySelector('.deskClose'); if (f) f.focus({ preventScroll: true });
}
function onTap(id, detail) {
  const seen = seenNow();
  if (id === 'sled') { if (opts.onSled) opts.onSled(); return; }          // the base: out on the snowmobile (meta/sled/index.js)
  if (id === 'fly' || id === 'helipad') { if (opts.onBack) opts.onBack(); return; }
  if (id === 'lab') {
    const newFrom = seen.pages, newDevices = known().filter(d => !seen.known.includes(d));
    show('lab', panel(raidDone() ? 'The field lab' : 'The lab', [section('Pages found', journalView(levels, { newFrom })), section('What the lab has made', labView(levels, { newDevices }))], closePanel,
      { lead: raidDone() ? 'The pages you brought down from the mountain, and what the lab made of them.' : 'Every page you bring back tells the lab what is out there. The lab builds something to match.' }));
    seen.pages = save().pages.length; seen.known = [...known()]; persist();
  } else if (id === 'workshop' || id === 'parts') {
    show('workshop', panel('The workshop', workshopView(null, levels), closePanel));
  } else if (id === 'board' || id === 'person') {
    show('board', panel(raidDone() ? 'The missing' : 'Everyone', boardView(levels, { pick: detail && detail.id }), closePanel, { lead: raidDone() ? 'Everyone who is not here. Tap a photo to see who they are.' : 'Tap a photo to see who they are.' }));
    seen.people = peopleMark(peopleNow(levels)); persist();
  } else if (id === 'belt') {
    tipRead();
    show('belt', panel('Your belt', beltView(levels, null), closePanel, { lead: 'These go with you on every level until you change them.', foot: [deskButton('Done', closePanel)] }));
  }
}

// the camp's menu is up (or has closed): nothing moves behind it
export function pauseBase(on) { if (!camp || !baseOpen()) return; if (on) camp.stop(); else if (!open) camp.start(); }

export function initBase() {
  root = screen('mBase', 'Camp');
  campA = createCamp({ onTap, site: CAMP_DRAWN }); campB = createCamp({ onTap, site: RAID_DEV && /[?&]basephoto\b/.test(location.search) ? BASE_SITE : BASE_DRAWN });      // (the photographs, to compare, are in the test build only: ?basephoto, ?campphoto)
  if (RAID_DEV) campP = createCamp({ onTap, site: CAMP_SITE });
  root.append(campA.el, campB.el); if (campP) { root.append(campP.el); campP.el.hidden = true; }
  camp = campA; campB.el.hidden = true;
  const fly = camp.el.querySelector('.campFly'); if (fly) fly.id = 'mBaseBack';
  root.append(menuButton());                     // top corner: Settings, How to play, Quit to main menu (meta/metamenu.js)
  // tests: the scene, the panel that is open, and a tap by name
  if (window.__test) window.__test.camp = { scene: camp, panel: () => (open ? open.dataset.panel : null), tap: onTap, close: closePanel, data: () => campData(levels, seenNow()) };
}

// SOMEONE SAYS SOMETHING (meta/campsay.js): a strip over the foot of the camp with their photo, the day, and the line. It
// is not a card: everything behind it still works. It goes by itself, or with a tap. Time only passes while nothing lies
// over it, and it counts as heard once it could have been read (a moment, or a tap).
let sayEl = null, sayTimer = 0;
function hush() { if (sayEl) sayEl.remove(); sayEl = null; clearInterval(sayTimer); sayTimer = 0; }
function speak() {
  hush(); const s = opts.say; if (!s) return;
  let t = 0, told = false; const hold = s.last ? 4.5 : Math.max(8, s.text.length * 0.075), tell = () => { if (!told) { told = true; if (opts.onSaid) opts.onSaid(); } };
  const over = () => { hush(); tell(); };
  sayEl = el('button', { class: 'campSay', id: 'mCampSay', type: 'button', onclick: over }, photoImg(s.who.id, false, 'campSayFace') || el('i', { class: 'campSayFace' }),
    el('span', { class: 'campSayWords', role: 'status' }, el('b', { text: `Day ${s.day} \u00b7 ${s.who.name}` }), el('span', { text: `\u201c${s.text}\u201d` })));
  camp.el.querySelector('.campView').append(sayEl);
  sayTimer = setInterval(() => {
    if (!baseOpen()) { hush(); return; }
    if (open || document.hidden || (opts.busy && opts.busy())) return;
    t += 0.25; if (t >= 2.5 && !s.last) tell(); if (t >= hold) over();
  }, 250);
}

// THE BELT CAN BE CHANGED: said once, the first time you own something you are not carrying (beltTipDue in meta/gear.js). The belt's
// places in the bar light up and one line points down at them. It waits its turn behind whoever is speaking and any card, stops
// nothing, and stays until the belt is tapped (the line opens it too) or you leave. Left before it could be read: it comes again.
let tipEl = null, tipTimer = 0, tipFor = 0;
const beltBar = () => camp.el.querySelector('.campBelt');
function tipGone() { clearInterval(tipTimer); tipTimer = 0; if (tipEl) { tipEl.remove(); tipEl = null; } for (const c of [campA, campB, campP]) if (c) c.el.querySelector('.campBelt').classList.remove('tip'); }
function tipRead() { if (tipEl || beltTipDue()) { save().seen.beltTip = 1; persist(); } tipGone(); }
function tipBelt() {
  tipGone(); if (!beltTipDue() || (opts.say && opts.say.last)) return;       // (not on the last evening: the raid is next)
  let quiet = 0; tipFor = 0;
  tipTimer = setInterval(() => {
    if (!baseOpen()) { tipGone(); return; }
    if (!beltTipDue() && !tipEl) { tipGone(); return; }
    if (open || sayEl || document.hidden || (opts.busy && opts.busy())) { quiet = 0; return; }
    if (tipEl) { tipFor += 0.25; if (tipFor >= 2.5 && !save().seen.beltTip) { save().seen.beltTip = 1; persist(); } return; }
    if ((quiet += 0.25) < 0.75) return;
    tipEl = el('button', { class: 'campTip', id: 'mBeltTip', type: 'button', onclick: () => onTap('belt') }, el('span', { role: 'status', text: 'You have a device you\u2019re not carrying. Tap your belt to swap.' }));
    camp.el.querySelector('.campView').append(tipEl); beltBar().classList.add('tip');
  }, 250);
}

// o: { onBack(), say: { day, who, text, last (the raid follows it) } or null, onSaid(), busy(): something lies over the camp }
export function showBase(lv, o) {
  levels = lv; opts = o || {};
  if (open) { open.remove(); open = null; }
  root.classList.add('on');
  pickScene();
  camp.set(campData(levels, seenNow()));
  camp.start();
  speak(); tipBelt();
}
export function hideBase() { hush(); tipGone(); if (open) { open.remove(); open = null; } campA.stop(); campB.stop(); if (campP) campP.stop(); root.classList.remove('on'); }
export const baseOpen = () => root.classList.contains('on');
export const basePanelOpen = () => !!open;
