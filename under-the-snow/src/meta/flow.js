// EVERYTHING OUTSIDE A MISSION, tied together: title -> map -> briefing -> mission -> result -> camp (got out) or map
// (a first-time player goes title -> the first level's briefing, to be playing fast).
// It talks to the game only through startMission() and the result it resolves with, plus two
// hooks in level.js (what Start and "go again" do). While one of these screens is up, G.mode is 'meta'.
import { introReset, introStep, track } from '../core/analytics.js';
import './meta.css';
import { msgs } from '../core/messages.js';
import { setTutorialHooks } from '../core/tutorial.js';
import { G } from '../core/state.js';
import { show } from '../core/util.js';
import { initNext, nextEntry } from './nextchapter.js';
import { resumeMission, setFlowHooks, setQuitHandler, startMission } from '../level.js';
import { dropMission, initMidsave, waitingMission } from '../core/midsave.js';
import { clock } from '../core/util.js';
import { LEVELS } from '../levels/index.js';
import { uiOpen } from '../core/settings.js';
import { baseOpen, basePanelOpen, hideBase, initBase, pauseBase, showBase } from './base.js';
import { closeMetaMenu, initMetaMenu, metaMenuKey, metaMenuOpen } from './metamenu.js';
import { briefingOpen, hideBriefing, initBriefing, showBriefing } from './briefing.js';
import { sayNow, saidNow, syncSaid } from './campsay.js';
import { cardText, cardsOpen, initCards, showCards } from './cards.js';
import { belt, build, buyUpgrade, inventAfter, inventBefore, journal, kitCap, loadoutFor, markMet, owned, pageFor, parts, slots, syncOldSave, toggleBelt } from './gear.js';
import { askResume, initMenu } from './menu.js';
import { hideMap, initOverworld, mapKey, mapOpen, mapState, showMap } from './overworld.js';
import { attemptFor, bank, bonusesNow, isOpen, sorted, statusOf } from './progress.js';
import { hideResult, initResult, resultOpen, reunionOpen, showResult, showReunions } from './result.js';
import { initSave, levelRec, persist, save, wipeSave } from './save.js';
import { CHAPTER_2, goPreview, hideRaid, initRaid, raidOpen, raidPreview, runRaid, startRaid } from './raid/index.js';
import { hideSled, initSled, isSledSnap, openSledBriefing, ferryPreview, pickFerryPreview, pickSledPreview, playSled, sledKey, sledOpen, sledPreview } from './sled/index.js';
import { RAID_DEV, castFor, fakeFinished, mountainClosed, raidActive, raidDone, raidDue, raidWaitsForAnsel } from './raid/state.js';

let levels = [], fake = null, runNo = 0, lastChange = null, inRun = false;

function enterMeta() { G.mode = 'meta'; msgs.queue.length = 0; show('title', false); show('over', false); }
function hideAll() { closeMetaMenu(); hideMap(); hideBriefing(); hideBase(); hideResult(); hideRaid(); hideSled(); }
// Quit to main menu (the camp's and the map's menu)
function toTitle() { hideAll(); G.mode = 'title'; show('title', true); }

export function openMap(at, more) {
  // the raid has begun and is not over: it goes on from where it was. After it, with the mountain lost, home is the base.
  if (raidActive()) { runRaid(waitingMission()); return; }
  if (mountainClosed()) { openBase(); showCards(more); return; }
  enterMeta(); hideAll();
  showMap(levels, { at, onLevel: lv => openBriefing(lv), onCamp: () => openBase() });
  // a device a scientist owes you (you have met its monster: a mission left from the pause menu, or an older save)
  const built = inventAfter(levels);
  showCards([...built, ...(more || [])]);
}
export function openBase() {
  // THE RAID (meta/raid/): the first time you are back at camp with the mountain behind you and Ansel home
  // (its last day has a line too: the camp comes up as it always does, someone says it, and then the raid begins)
  const due = !fake && !(RAID_DEV && window.__campOnly) && raidDue(levels), say = sayNow(levels);
  if (due && !say) { startRaid(); return; }      // (__campOnly: the preview's look at the camp by itself)
  if (raidActive()) { runRaid(waitingMission()); return; }
  enterMeta(); hideAll();
  // (after the raid the airstrip is where the map was; with the mountain lost it has nowhere to fly yet)
  const heard = () => { if (say) saidNow(levels, say); };
  showBase(levels, { say: say && { ...say, last: due }, busy: () => cardsOpen() || reunionOpen() || metaMenuOpen() || uiOpen(), onSaid: () => { heard(); if (due) openBase(); },
    onBack: () => { if (due) { heard(); openBase(); } else if (mountainClosed()) showCards([CHAPTER_2]); else openMap(null); },
    onSled: () => openSledBriefing() });
  nextEntry();
  if (raidWaitsForAnsel(levels) && !save().seen.anselNudge) { save().seen.anselNudge = 1; persist(); showCards([{ kicker: 'At camp', title: 'One of the first four is missing', text: 'Ansel, the scientist from the research team, is still in a cocoon on the pine slopes. The camp is not whole without him. Go back to "The research team" and cut him out.' }]); }
}
export function openBriefing(lv) {
  enterMeta(); hideAll();
  // a monster on this level that you found a page about: a scientist has its device ready before you go
  const built = inventBefore(levels, lv);
  showBriefing(levels, lv, { onStart: () => play(lv), onBack: () => openMap(lv.id), backLabel: 'Map' });
  showCards(built);
}

// Plays a level and deals with how it went. The level handed to the game is a copy carrying
// what the save adds: who is out there this attempt (`attempt`), what you carry, and the camp's bonuses.
// The radio is always on: there are no batteries.
// THE FIRST PLAY (core/tutorial.js). Until the save says the intro is over, level 1 is played as the guided
// run: no briefing, the noisemaker alone on the belt, its second monster held until everyone is found, and
// `tutorial` on the level so the game explains itself. `practice` is the intro replayed from Settings by
// someone with a game in progress: everyone is out there again, and nothing it does is saved.
const firstLevel = () => sorted(levels)[0];
const introFor = lv => { const t = save().tut; return lv && lv === firstLevel() && t && !t.done ? t : null; };
const escapedAny = () => Object.values(save().levels).some(r => r.escapes > 0);
function introDef(def, lv, tut) {
  const st = def.loot.stock || {};
  return { ...def,
    tutorial: { seen: { ...tut.seen }, practice: !!tut.practice, mark(k) { tut.seen[k] = 1; persist(); } },
    monsters: lv.monsters.map(m => (m.wakeAtPeople ? { ...m, wakeAtPeople: lv.people.length } : m)),
    attempt: tut.practice ? (lv.cocooned ? { cocoons: [lv.cocooned], found: [lv.cocooned] } : {}) : def.attempt,
    loot: { ...def.loot, belt: ['noise'], page: tut.practice ? null : def.loot.page, stock: { ...st, dev: {}, lures: Math.max(3, st.lures | 0), boosts: Math.max(3, st.boosts | 0) } } };
}
function endIntro() { const t = save().tut; t.done = true; t.practice = false; persist(); }
// Settings / How to play > Replay the intro
function replayIntro() {
  const s = save();
  const progress = Object.values(s.levels).some(r => (r.saved || []).length || (r.taken || []).length || r.escapes > 0);
  s.tut = { done: false, seen: {}, practice: progress };
  persist();
  introReset(); track('intro_replayed', { practice: progress });
  show('title', false);
  play(firstLevel());
}

// `resume` is a mission in progress picked up again (waitingMission() in core/midsave.js): the level is played as
// it was set up then, from where its picture was taken.
export async function play(lv, resume) {
  hideAll();
  const s = save(); s.played = true; s.at = lv.id; persist();
  const tut = resume && !(resume.meta && resume.meta.intro) ? null : introFor(lv);
  // what you take: everything you own of the kinds on your belt, your boosts, as many health packs as you can carry;
  // and the page this level's chests can hold (meta/gear.js)
  let def, gear;
  if (resume) {
    gear = (resume.meta && resume.meta.gear) || {};
    def = { ...resume.def }; delete def.tutorial;
    if (tut) def.tutorial = introDef(def, lv, tut).tutorial;
  } else {
    gear = loadoutFor(levels, lv);
    def = { ...lv, attempt: attemptFor(levels, lv), loot: { ...lv.loot, radio: true, ...gear }, bonuses: bonusesNow(levels).map(b => ({ type: b.type, count: b.count })) };
    if (lv.ease) { const r = levelRec(lv.id); def.easeN = r.escapes > 0 ? 0 : Math.min(3, r.tries || 0); }      // (lost before: a little easier each time, sled/ease.js)
    if (lv.ferry) def.toldCards = { ...(s.seen.ferry || {}) };      // (the snowmobile's own cards already shown: sled/ride.js)
    if (tut) def = introDef(def, lv, tut);
    markMet(lv); persist();
  }
  const before = levelRec(lv.id), replay = before.tries > 0, firstClear = !(before.escapes > 0), at0 = def.attempt || {};
  if (resume) track('mission_resumed', { level: lv.id, seconds: Math.round((resume.state && resume.state.time) || 0), intro: !!tut, decided: !!resume.end });
  else track('mission_start', { level: lv.id, replay, intro: !!tut, people_out: lv.people.length - (at0.away || []).length, belt: def.loot.belt || [], boosts: (def.loot.stock || {}).boosts || 0, health: (def.loot.stock || {}).kits || 0 });
  const mine = ++runNo;
  inRun = true;
  // a mission from the map is kept as it goes, so it can be picked up again (not the intro replayed for practice: nothing of that is saved)
  const keep = tut && tut.practice ? null : { intro: !!tut, gear: { page: gear.page || null, kitCap: gear.kitCap || 0 } };
  let run;
  try { run = fake ? fake(def) : resume ? resumeMission(def, resume, { showResult: false, keep }) : startMission(def, { showResult: false, keep }); }
  catch (e) {
    // a picture that can't be read (it should not happen: an older shape is thrown away on launch): the mission is gone, the game is not
    console.warn('[under-the-snow] mission not resumed', e);
    inRun = false; dropMission(); openMap(lv.id); return;
  }
  const res = await run;
  inRun = false;
  if (lv.ferry && G.sled && !(tut && tut.practice)) s.seen.ferry = { ...(s.seen.ferry || {}), ...G.sled.told };      // (not the intro replayed for practice: that changes nothing in the save)
  if (mine !== runNo) return;                      // another run was started over this one
  enterMeta();
  const used = res.used || {}, devUsed = {}; for (const k in used) if (k !== 'boost' && k !== 'kit') devUsed[k] = used[k];
  track('mission_end', { level: lv.id, outcome: res.outcome, method: res.outcome === 'escaped' ? res.method || 'none' : 'none', seconds: Math.round(res.time || 0), saved: (res.saved || []).length, taken: (res.taken || res.lost || []).length,
    died: +(res.outcome === 'died'), froze: +(res.outcome === 'froze'), quit: +(res.outcome === 'quit'), home: res.home || 0,      // (as numbers: RUN's reports only add those up)
    replay, intro: !!tut, first_clear: res.outcome === 'escaped' && firstClear, page_found: !!res.page, boosts_used: used.boost || 0, heals_used: used.kit || 0, devices_used: devUsed });
  if (tut && tut.practice) {
    // the intro replayed for practice: nothing is banked, whatever happened
    if (res.outcome === 'quit' && res.restart && !save().tut.done) { play(lv); return; }
    endIntro();
    openMap(lv.id, [{ kicker: 'Intro', title: 'Practice over', text: 'That was the intro, replayed. Nothing in your saved game was changed.' }]);
    return;
  }
  if (res.outcome === 'quit') { if (res.restart) play(lv); else openMap(lv.id); return; }   // left from the pause menu
  // getting out of a level takes you from the result to camp (the map is a tap away from there, with the next
  // level lit); anything else goes back to the map at this level. The first play ends when you get out of level 1.
  const toCamp = res.outcome === 'escaped';
  if (toCamp && tut) { endIntro(); introStep('intro_level1_escaped'); }
  const doneBefore = levels.every(l => statusOf(levels, l).complete);
  const ch = lastChange = bank(levels, lv, res, { page: gear.page, kitCap: gear.kitCap });
  if (ch.gear && ch.gear.page) track('page_found', { level: lv.id, about: ch.gear.page.about });
  if (ch.gear && res.outcome === 'escaped') { const t = ch.gear.parts.total; track('parts_banked', { level: lv.id, electronics: t.elec || 0, engine: t.engine || 0, scrap: t.scrap || 0 }); }
  for (const l of ch.opened) track('level_unlocked', { level: l.id });
  if (!doneBefore && levels.every(l => statusOf(levels, l).complete)) track('campaign_complete', {});
  hideAll();
  showResult(levels, lv, ch, {
    onAgain: () => play(lv),
    mapLabel: toCamp ? 'To camp' : null,
    // (a family brought back together gets its card over the map; when the raid is about to begin it is shown first,
    // over the result, so it is read before the camp goes and never lies on top of the cutscene)
    onMap: () => {
      const due = !fake && raidDue(levels), go = () => { if (toCamp || due) openBase(); else openMap(lv.id); };
      if (due && ch.reunions.length) { showReunions(ch.reunions, go); return; }
      go(); if (ch.reunions.length) showReunions(ch.reunions, () => {});
    }
  });
  showCards(ch.built);     // a device a scientist built because of this mission
}

// (the test build: the snowmobile level with nothing hunting you and nothing kept)
async function freeRide(lv) {
  hideAll(); inRun = true;
  await startMission({ ...lv, free: true, monsters: [], attempt: { cocoons: [lv.cocooned], found: [lv.cocooned] }, loot: { ...lv.loot, belt: ['noise'], stock: { boosts: 5, lures: 5, kits: 3, sticks: 0, dev: {} } } }, { showResult: false });
  inRun = false; toTitle();
}

// Start on the title screen: a first-time player goes straight to the first level's briefing.
// A new player is dropped straight onto level 1 (the guided first play); so is one who left before getting out of it.
// A mission in progress from last time comes first: Continue goes back into it, Abandon is the pause menu's
// Quit (nothing found on it is kept). One that had already been decided when the game was closed goes straight to its result.
function titleStart() {
  const t = save().tut;
  track(save().played ? 'menu_continue' : 'menu_start', {});
  if (RAID_DEV && raidPreview()) { goPreview(raidPreview() === 'pick' ? null : raidPreview()); return; }                      // (a way in for trying the raid: meta/raid/index.js)
  if (RAID_DEV && sledPreview() && !isSledSnap(waitingMission())) { pickSledPreview(() => { if (!save().raid || save().raid.stage !== 'done') { fakeFinished(levels); save().raid = { stage: 'done', cp: 3, tries: 0, cut: true, cast: castFor(levels), lost: ['mech', 'pilot', 'medic'] }; } persist(); dropMission(); }, () => openBase()); return; }
  if (raidActive()) { runRaid(fake ? null : waitingMission()); return; }   // the raid, from wherever it had got to (the descent half way included)
  if (RAID_DEV && ferryPreview()) { pickFerryPreview({ first: () => { wipeSave(); dropMission(); play(firstLevel()); }, level: n => { endIntro(); dropMission(); play(levels[n]); }, free: () => { endIntro(); dropMission(); freeRide(firstLevel()); } }); return; }
  // a supply run in progress: carry on, or give it up (nothing found on it is kept)
  const out = fake ? null : waitingMission();
  if (raidDone() && isSledSnap(out)) {
    if (out.end) { playSled(out); return; }
    const st = out.state || {}, got = Object.values(st.partsGot || {}).reduce((n, v) => n + (v | 0), 0);
    askResume(`Supply run. ${clock(st.time || 0)} out, carrying ${got} part${got === 1 ? '' : 's'}.`, () => { show('title', false); playSled(out); }, () => { track('mission_abandoned', { level: 'supply-run', seconds: Math.round(st.time || 0), intro: false }); dropMission(); openBase(); });
    return;
  }
  if (mountainClosed()) { dropMission(); openBase(); return; }              // the mountain is lost: home is the base, and there is no mission on it to go back to
  const snap = fake ? null : waitingMission(), lv = snap && levels.find(l => l.id === snap.levelId);
  if (snap && !lv) dropMission();
  if (snap && lv) {
    if (snap.end) { play(lv, snap); return; }
    const st = snap.state || {}, found = (st.party || []).length + (st.lost || []).length, out = (st.roles || []).length;
    askResume(`${lv.name}. ${clock(st.time || 0)} in` + (out ? `, ${found} of ${out} found.` : '.'), () => play(lv, snap), () => {
      track('mission_abandoned', { level: lv.id, seconds: Math.round(st.time || 0), intro: !!(snap.meta && snap.meta.intro) });
      dropMission();
      if (levels.length && t && !t.done && !escapedAny()) play(firstLevel()); else openMap(lv.id);
    });
    return;
  }
  if (levels.length && t && !t.done && !escapedAny()) play(firstLevel());
  else openMap();
}

const anyOpen = () => mapOpen() || briefingOpen() || baseOpen() || resultOpen() || reunionOpen() || cardsOpen() || sledOpen();
function onKey(e) {
  if (raidOpen() && !cardsOpen()) return;          // the raid's own screen has the keys (meta/raid/index.js)
  if (!anyOpen()) return;
  if (uiOpen()) return;                            // Settings or the layout editor, opened from the camp's or the map's menu, has the keys
  if (metaMenuOpen()) { e.stopPropagation(); if (!e.repeat && metaMenuKey(e.key)) e.preventDefault(); return; }
  if (e.key === 'Tab') return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, click = id => { const b = document.getElementById(id); if (b) b.click(); };
  const inButton = e.target && e.target.tagName === 'BUTTON' && (k === 'Enter' || k === ' ');
  e.stopPropagation();                             // the game underneath takes no keys while one of these is up
  if (inButton || e.repeat) return;
  if (cardsOpen()) { if (k === 'Enter' || k === ' ') { e.preventDefault(); click('mCardOk'); } else if (k === 'Escape') click('mNextNo'); return; }
  if (reunionOpen()) { if (k === 'Enter' || k === ' ') { e.preventDefault(); click('mReunionOk'); } return; }
  if (sledOpen()) { if (sledKey(k)) e.preventDefault(); return; }
  if (mapOpen()) { if (mapKey(k)) e.preventDefault(); return; }
  if (briefingOpen()) { if (k === 'Enter') { e.preventDefault(); click('mBriefStart'); } else if (k === 'Escape') click('mBriefBack'); return; }
  if (baseOpen()) { if (basePanelOpen()) return; if (k === 'Escape' || k === 'Enter') { e.preventDefault(); click('mBaseBack'); } return; }
  if (resultOpen()) { if (k === 'Enter') { e.preventDefault(); click('mResultMap'); } }
}

export function initMeta() {
  levels = LEVELS;
  initSave(); initMidsave(); initOverworld(); initBriefing(); initBase(); initResult(); initCards(); initNext();
  track('game_open', { has_save: !!save().played });
  syncSaid(levels);
  syncOldSave(levels);     // a save from before devices: which monsters it has met
  if (save().tut && save().tut.practice) endIntro();   // (a practice run of the intro that was closed half way)
  setTutorialHooks({ skip: endIntro, replay: replayIntro });
  initMetaMenu({ pause: on => pauseBase(on), toTitle });
  initRaid({ enter: enterMeta, hideAll, toBase: () => openBase(), toTitle, running: on => { inRun = on; }, levels: () => levels });
  initSled({ enter: enterMeta, hideAll, toBase: () => openBase(), running: on => { inRun = on; }, levels: () => levels });
  setFlowHooks({ start: titleStart, again() {} });
  initMenu({ startFresh: titleStart, skipIntro: endIntro });   // the main menu: Start, or Continue / Restart (Restart wipes the save, then starts like a first launch)
  // Restart mission / Quit to map in the pause menu: a mission started from the map resolves 'quit' and
  // play() above deals with it; one started some other way (a test) just goes back to the map
  setQuitHandler(() => { if (!inRun) openMap(); });
  window.addEventListener('keydown', onKey, true);
  if (window.__test) window.__test.meta = {
    save, wipe: () => { wipeSave(); }, persist,
    setLevels: list => { levels = list; },         // tests play the screens with levels of their own
    fake: fn => { fake = fn; },                    // fn(levelDef) -> a mission result, instead of playing it
    openMap, openBase, openBriefing: id => openBriefing(levels.find(l => l.id === id)), play: id => play(levels.find(l => l.id === id)),
    titleStart, replayIntro, mapState, lastChange: () => lastChange,
    attempt: id => attemptFor(levels, levels.find(l => l.id === id)),
    status: () => sorted(levels).map(l => ({ id: l.id, ...statusOf(levels, l), open: isOpen(levels, l) })),
    gear: { belt, toggleBelt, owned, parts, slots, kitCap, build, buyUpgrade, journal: () => journal(levels), pageFor: id => pageFor(levels, levels.find(l => l.id === id)), loadout: id => loadoutFor(levels, levels.find(l => l.id === id)), card: cardText, okCard: () => { const b = document.getElementById('mCardOk'); if (b) b.click(); } },
    bonuses: () => bonusesNow(levels), open: () => ({ map: mapOpen(), briefing: briefingOpen(), base: baseOpen(), result: resultOpen(), reunion: reunionOpen(), card: cardsOpen() })
  };
}
