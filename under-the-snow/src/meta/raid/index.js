// THE RAID: the end of the first mountain, and the way to the base. In order:
//   1  the cutscene at the camp (raid/camp.js, played by the engine): a squadron of leviathans takes everyone, a giant
//      one comes up under the camp. It can be skipped only once it has been watched to the end.
//   2  the descent (levels/raid.js, raid/descent.js): played like a mission, but run from here, not from
//      the map. Being caught starts it again from its last checkpoint. Closing the game half way is picked
//      up again like any mission (core/midsave.js).
//   3  the arrival (scenes.js playArrival): the field report, the flight out, the base, the briefing.
//   4  the base is home (meta/base.js shows the scene's second site; meta/workshop.js marks everyone taken).
// Where it stands is in the save (meta/raid/state.js). meta/flow.js starts it (`raidDue`) and comes back here
// on every launch until it is over (`raidActive`). The owner's story notes are in CLAUDE.md, "Story plan".
import './raid.css';
import { track } from '../../core/analytics.js';
import { dropMission, waitingMission } from '../../core/midsave.js';
import { quitMission, resumeMission, startMission } from '../../level.js';
import { G } from '../../core/state.js';
import { setZoom } from '../../core/view.js';
import { RAID_LEVEL, RAID_RIDE } from '../../levels/raid.js';
import { showCards } from '../cards.js';
import { bankGear, belt, kitCap, known, owned } from '../gear.js';
import { bonusesNow, everyone, freedHome } from '../progress.js';
import { allSaved, persist, save } from '../save.js';
import { el, screen } from '../ui.js';
import { playArrival } from './scenes.js';
import { CINE_LEN, campJump, campReady } from '../../raid/camp.js';
import { askEarly, endCard } from '../nextchapter.js';
import { dressMate, rideReady } from '../../raid/sleds.js';
import { prewarmMission } from '../../party/figure.js';
import { RAID_DEV, fled, onFoot, castFor, fakeFinished, raid, raidActive, raidDone, raidDue } from './state.js';

let root = null, hooks = {}, runNo = 0;
const levels = () => hooks.levels();
export const raidOpen = () => !!root && root.classList.contains('on');
function showScreen() { hooks.enter(); hooks.hideAll(); root.classList.add('on'); }
export function hideRaid() { if (root) { root.classList.remove('on'); root.replaceChildren(); } }

// It begins: called by meta/flow.js the first time you are at camp with the mountain behind you.
export function startRaid() {
  dropMission();                 // (a mission left over from the mountain could never be gone back to)
  const s = save(), cast = castFor(levels());
  s.raid = { stage: 'cutscene', cp: 0, tries: 0, cut: false, cast };
  persist();
  track('raid_started', { people_home: allSaved().size });
  runRaid();
}
// Wherever it had got to (a launch, or coming back from the pause menu's Quit).
export function runRaid(snap) {
  const r = raid(); if (!r) return;
  if (r.stage === 'cutscene') cutscene();
  else if (r.stage === 'descent') descent(snap && snap.levelId === RAID_LEVEL.id ? snap : null);
  else if (r.stage === 'arrival') arrival();
  else hooks.toBase();
}
// THE CUTSCENE, in the game's own view of the camp (raid/camp.js `updateCamp` is its script): the engine plays it with
// no HUD (body.cine), behind letterbox bars. Its words, Skip (once it has been seen) and the Run button at the end are
// put over it here. When it ends the mission is over and nothing of it is left.
const READY_MS = 5000, crewsOf = cast => [['mech', 'mate'], ['pilot', 'medic']].map(q => q.filter(k => cast.ids[k])).filter(q => q.length);
async function playCine(cast, crowd, skippable) {
  const def = { ...RAID_LEVEL, id: 'raid-cine', name: 'The raid', cine: true, camp: { tracks: freedHome() }, mapSize: [2400, 3000], monsters: [], people: [{ type: 'sci' }], attempt: {}, escape: { type: 'helicopter' },
    cineCast: ['mech', 'mate', 'pilot', 'medic', 'sci'].filter(k => cast.ids[k]), cineMate: cast.mate, cineCrowd: crowd, cineNames: cast.names,
    loot: { ...RAID_LEVEL.loot, stock: { boosts: 0, lures: 0, sticks: 0, kits: 0, dev: {} }, belt: [] }, bonuses: [], tuning: {} };
  let skipped = false;
  const cap = el('p', { class: 'cineCap', 'aria-live': 'polite' }), run = el('button', { class: 'mBtn cineRun', id: 'mRaidNext', type: 'button', text: 'Ride', hidden: true, onclick: () => quitMission(false) });
  const skip = skippable ? el('button', { class: 'raidSkip cineSkip', id: 'mRaidSkip', type: 'button', text: 'Skip', onclick: () => { skipped = true; quitMission(false); } }) : null;
  const over = el('div', { class: 'cineOver' }, cap, run, skip);
  def.cineOn = { cap: text => { cap.textContent = text; cap.classList.toggle('on', !!text); }, end: () => { run.hidden = false; if (skip) skip.hidden = true; setTimeout(() => rideReady(crewsOf(cast), 60000), 50); } };
  hideRaid(); hooks.hideAll(); document.body.classList.add('cine'); document.body.append(over);
  const mine = ++runNo; hooks.running(true);
  // (dark for a moment while the big pictures are made: it must not stop to make them once people are running)
  def.cineOn.cap('The camp. Everyone you brought home.');
  dressMate(cast.mate); prewarmMission([...new Set([...def.cineCast, ...crowd])]); const dark = el('div', { class: 'cineDark' }); document.body.append(dark); await campReady(crewsOf(cast), READY_MS); dark.remove(); if (mine !== runNo) { over.remove(); return 'gone'; }
  if (skipped) { hooks.running(false); document.body.classList.remove('cine'); over.remove(); return 'skipped'; }      // (Skip pressed while it was still dark)
  if (window.__test) window.__test.raidCut = { t: () => (G.raid ? G.raid.t : 0), seek: v => { if (v >= CINE_LEN - 2) campJump(); }, speed: () => {}, end: () => quitMission(false), len: CINE_LEN, state: () => (G.raid ? { phase: G.raid.phase, n: G.raid.n, wreck: G.raid.wreck, cap: G.raid.cap } : null) };
  try { await startMission(def, { showResult: false, drop: false }); } catch (e) { console.warn('[under-the-snow] raid scene', e); }
  hooks.running(false);
  document.body.classList.remove('cine'); over.remove(); if (window.__test) delete window.__test.raidCut;
  setZoom(1); G.raid = null; G.beasts = []; G.party = []; G.seize = null; G.haul = null; G.away = []; G.shake = 0;      // nothing of the scene is left behind
  if (mine !== runNo) return 'gone';
  return skipped ? 'skipped' : 'done';
}
function cutscene() {
  const r = raid(), cast = r.cast || castFor(levels()), ids = Object.values(cast.ids), got = allSaved();
  playCine(cast, everyone(levels()).filter(q => got.has(q.id) && !ids.includes(q.id)).map(q => q.type), !!r.cut).then(how => {
    if (how === 'gone') return;
    if (how === 'skipped') track('raid_cutscene_skipped', {});
    r.cut = true; r.stage = 'descent'; persist();
    descent(null);
  });
}
// the checkpoint in words, for the card after you are caught
const CP = () => ['the wreck of the camp', 'the far side of the gate', onFoot() ? 'where the leviathans were led away' : 'where the second snowmobile was lost', 'the last stretch'];
// everyone who is taken on the way down, in that order
const TAKEN = ['mech', 'mate', 'pilot', 'medic'];
async function descent(snap) {
  const r = raid(), cast = r.cast || castFor(levels());
  hideRaid(); hooks.hideAll();
  let def, kit = kitCap();
  if (snap) def = { ...snap.def };
  else {
    const s = save(), b = belt(), dev = {};
    for (const id of b) if (id !== 'noise') dev[id] = owned(id);
    // who is with you from this checkpoint: the scientist always; the others until the stage each is taken at
    const L = onFoot() ? RAID_LEVEL : RAID_RIDE, away = onFoot() ? ['mech', 'pilot', 'medic'].filter((k, i) => !cast.ids[k] || r.cp > i) : ['mech', 'mate', 'pilot', 'medic'].filter((k, i) => !cast.ids[k] || r.cp > Math.min(2, i));
    def = { ...L, attempt: { stage: r.cp, away }, raidInfo: { names: cast.names, kid: cast.kid, mate: cast.mate },
      loot: { ...RAID_LEVEL.loot, stock: { boosts: s.stock.boosts, lures: s.stock.lures, sticks: s.stock.sticks, kits: s.stock.kits || 0, dev }, belt: b, kitCap: kit, known: known(), page: null },
      bonuses: bonusesNow(levels()).map(q => ({ type: q.type, count: q.count })) };
  }
  const mine = ++runNo;
  hooks.running(true);
  if (def.ride) { dressMate(cast.mate); const dark = el('div', { class: 'cineDark' }, el('p', { text: 'Getting ready' })); document.body.append(dark); await rideReady(crewsOf(cast), 2500); dark.remove(); if (mine !== runNo) return; }
  let run;
  try { run = snap ? resumeMission(def, snap, { showResult: false, keep: { raid: true } }) : startMission(def, { showResult: false, drop: false, keep: { raid: true } }); }
  catch (e) { console.warn('[under-the-snow] the descent was not resumed', e); hooks.running(false); dropMission(); descent(null); return; }
  const res = await run;
  hooks.running(false);
  if (mine !== runNo) return;
  const cp = Math.max(r.cp, (res.raid && res.raid.stage) || 0);
  r.cp = cp; persist();
  track('raid_descent_end', { outcome: res.outcome, checkpoint: cp, seconds: Math.round(res.time || 0), tries: r.tries });
  if (res.outcome === 'escaped') {
    bankGear(levels(), RAID_LEVEL, res, { escaped: true, firstEscape: false, wasComplete: false, fresh: [], page: null, kitCap: kit });
    r.rode = !!def.ride; r.lost = TAKEN.filter(k => cast.ids[k] && (r.rode || k !== 'mate'));      // (on foot there were four of you with Ansel, not five)
    r.stage = 'arrival'; persist();
    track('raid_escape_complete', { tries: r.tries, seconds: Math.round(res.time || 0) });
    arrival();
    return;
  }
  if (res.outcome === 'quit') { if (res.restart) { r.tries++; persist(); descent(null); } else hooks.toTitle(); return; }
  // caught, or frozen: again from the last checkpoint
  r.tries++; persist();
  track('raid_retry', { checkpoint: cp, cause: res.outcome, by: res.by || 'none' });
  showScreen();
  showCards([{ kicker: 'The descent', icon: null,
    title: res.outcome === 'froze' ? 'You froze' : res.by === 'giant' ? 'The giant leviathan got you' : 'The leviathan got you',
    text: `You go again from ${CP()[cp]}.` + (cp > 0 ? ' The people taken before it are still taken.' : '') + ' Your supplies are as they were when the raid began. Get down to the marker and call the base.' }], () => descent(null));
}
function arrival() {
  const r = raid(), cast = r.cast || castFor(levels()), got = allSaved(), foot = fled(r), lost = r.lost || TAKEN.filter(k => cast.ids[k] && !(foot && k === 'mate')), ids = ['sci', ...lost].map(k => cast.ids[k]);
  showScreen(); askEarly();
  playArrival(root, {
    cast, lost, foot,
    others: everyone(levels()).filter(q => got.has(q.id) && !ids.includes(q.id)).length,
    onDone() {
      r.stage = 'done'; persist();
      track('base_arrived', { tries: r.tries });
      hideRaid();
      hooks.toBase();
      endCard(CHAPTER_2);
    }
  });
}
export const CHAPTER_2 = { kicker: 'The airstrip', title: 'Chapter 2 is coming', text: 'The mountain is lost: nothing flies up there now. From this airstrip you will fly to the other places the leviathans have reached. That part of the game is still being built. Until then, the snowmobile by the gate is yours: ride out for supplies.' };

// keys while the cutscene or a plate is up: Enter / Space press its button (a card over it is the flow's)
function onKey(e) {
  if (!raidOpen() || root.childElementCount === 0) return;
  if (document.getElementById('mCards') && document.getElementById('mCards').classList.contains('on')) return;
  if (e.key === 'Tab') return;
  e.stopPropagation();
  if (e.repeat) return;
  const b = e.key === 'Escape' ? document.getElementById('mRaidSkip') : (e.key === 'Enter' || e.key === ' ') ? document.getElementById('mRaidNext') : null;
  if (b && !b.hidden && e.target !== b) { e.preventDefault(); b.click(); }
}

// h: { enter(), hideAll(), toBase(), toTitle(), running(on), levels() } from meta/flow.js
export function initRaid(h) {
  hooks = h;
  root = screen('mRaid', 'The raid');
  window.addEventListener('keydown', onKey, true);
  // A WAY IN FOR TRYING IT: `?raid` in the address (or a build made with VITE_RAID_PREVIEW=1) makes Start on
  // the main menu begin the raid on a save that has finished the mountain with everyone home. `?raid=descent`,
  // `?raid=arrival` and `?raid=base` start further on. It overwrites the save of the page it is opened on.
  // Neither is in the builds players get.
  if (RAID_DEV) { const q = /[?&]raid(?:=([a-z0-9]+))?\b/.exec(location.search); if (q || import.meta.env.VITE_RAID_PREVIEW) preview = (q && q[1]) || 'pick'; }
  if (window.__test) window.__test.raid = { ...(window.__test.raid || {}), meta: { start: startRaid, run: runRaid, due: () => raidDue(levels()), cast: () => castFor(levels()), open: raidOpen, ...(RAID_DEV ? { fakeFinished: () => { fakeFinished(levels()); persist(); }, preview: goPreview } : {}) } };
}
let preview = null;
export const raidPreview = () => preview;
// (Start, with the way in above switched on)
export function goPreview(at) {
  // (no place named: a card to choose from, every time Start is pressed)
  if (!at) {
    showScreen();
    const pick = to => () => { hideRaid(); goPreview(to); };
    const b = (text, to, id) => el('button', { class: 'mBtn', type: 'button', id, text, onclick: pick(to) });
    root.replaceChildren(el('div', { class: 'raidPlate plain' }, el('div', { class: 'raidPlateShade' }), el('div', { class: 'raidPlatePanel' },
      el('p', { class: 'raidKicker', text: 'For trying it' }), el('h2', { text: 'The raid' }),
      el('p', { class: 'raidPlateText', text: 'The end of the first mountain, on a made-up save with all five levels beaten and everyone home. Pick where to start.' }),
      b('Camp (new drawn view)', 'camp'), b('Camp (photo)', 'campphoto'), b('Watch the raid', 'start', 'mRaidNext'), b('Play the escape', 'descent'), b('The old escape, on foot', 'foot'), b('Go to the base', 'arrival'),
      raidActive() || raidDone() ? b('Carry on where I was', 'resume') : null,
      el('p', { class: 'raidSmall', text: 'New: the escape is on three snowmobiles, two to a machine. Unfinished: nobody has tuned how hard it is by hand, nothing has been tried on a real phone, and the base has nothing new to do yet (the airstrip says Chapter 2 is coming). Each choice above starts over with a fresh made-up save.' }))));
    return;
  }
  // (the camp itself, before any of it: the drawn view, or the photograph it replaces; the raid does not start from here)
  if (at === 'camp' || at === 'campphoto') { window.__campPhoto = at === 'campphoto'; window.__campOnly = true; fakeFinished(levels()); save().raid = null; persist(); dropMission(); hooks.toBase(); return; }
  window.__campOnly = false;
  if (at !== 'resume') window.__raidFoot = at === 'foot'; if (at === 'foot') at = 'descent';
  if (at !== 'resume') {
    fakeFinished(levels());
    const m = /^descent(\d)?$/.exec(at || '');
    if (at && at !== 'start') save().raid = { stage: m ? 'descent' : at === 'base' ? 'done' : at, cp: m && m[1] ? +m[1] : 0, tries: 0, cut: true, rode: !window.__raidFoot, cast: castFor(levels()) };
    persist(); dropMission();
  }
  if (!raid()) startRaid(); else runRaid(waitingMission());
}
