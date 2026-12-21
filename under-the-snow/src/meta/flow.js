// EVERYTHING OUTSIDE A MISSION, tied together: title -> map -> briefing -> mission -> result -> map
// (a first-time player goes title -> the first level's briefing, to be playing fast).
// It talks to the game only through startMission() and the result it resolves with, plus two
// hooks in level.js (what Start and "go again" do). While one of these screens is up, G.mode is 'meta'.
import './meta.css';
import { msgs } from '../core/messages.js';
import { G } from '../core/state.js';
import { show } from '../core/util.js';
import { setFlowHooks, setQuitHandler, startMission } from '../level.js';
import { LEVELS } from '../levels/index.js';
import { baseOpen, basePanelOpen, hideBase, initBase, showBase } from './base.js';
import { briefingOpen, hideBriefing, initBriefing, showBriefing } from './briefing.js';
import { cardText, cardsOpen, initCards, showCards } from './cards.js';
import { belt, build, buyUpgrade, inventAfter, inventBefore, journal, kitCap, loadoutFor, markMet, owned, pageFor, parts, slots, syncOldSave, toggleBelt } from './gear.js';
import { initMenu } from './menu.js';
import { hideMap, initOverworld, mapKey, mapOpen, mapState, showMap } from './overworld.js';
import { attemptFor, bank, bonusesNow, isOpen, sorted, statusOf } from './progress.js';
import { hideResult, initResult, resultOpen, reunionOpen, showResult, showReunions } from './result.js';
import { initSave, persist, save, wipeSave } from './save.js';

let levels = [], fake = null, runNo = 0, lastChange = null, inRun = false;

function enterMeta() { G.mode = 'meta'; msgs.queue.length = 0; show('title', false); show('over', false); }
function hideAll() { hideMap(); hideBriefing(); hideBase(); hideResult(); }

export function openMap(at) {
  enterMeta(); hideAll();
  showMap(levels, { at, onLevel: lv => openBriefing(lv), onCamp: () => openBase() });
  // a device a scientist owes you (you have met its monster: a mission left from the pause menu, or an older save)
  const built = inventAfter(levels);
  showCards(built);
}
export function openBase() {
  enterMeta(); hideAll();
  showBase(levels, { onBack: () => openMap(null) });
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
export async function play(lv) {
  hideAll();
  const s = save(); s.played = true; s.at = lv.id; persist();
  // what you take: everything you own of the kinds on your belt, your boosts, as many health packs as you can carry;
  // and the page this level's chests can hold (meta/gear.js)
  const gear = loadoutFor(levels, lv);
  const def = { ...lv, attempt: attemptFor(levels, lv), loot: { ...lv.loot, radio: true, ...gear }, bonuses: bonusesNow(levels).map(b => ({ type: b.type, count: b.count })) };
  markMet(lv); persist();
  const mine = ++runNo;
  inRun = true;
  const res = await (fake ? fake(def) : startMission(def, { showResult: false }));
  inRun = false;
  if (mine !== runNo) return;                      // another run was started over this one
  enterMeta();
  if (res.outcome === 'quit') { if (res.restart) play(lv); else openMap(lv.id); return; }   // left from the pause menu
  const ch = lastChange = bank(levels, lv, res, { page: gear.page, kitCap: gear.kitCap });
  hideAll();
  showResult(levels, lv, ch, {
    onAgain: () => play(lv),
    // (a family brought back together gets its card over the map)
    onMap: () => { openMap(lv.id); if (ch.reunions.length) showReunions(ch.reunions, () => {}); }
  });
  showCards(ch.built);     // a device a scientist built because of this mission
}

// Start on the title screen: a first-time player goes straight to the first level's briefing.
function titleStart() {
  if (!save().played && levels.length) openBriefing(sorted(levels)[0]); else openMap();
}

const anyOpen = () => mapOpen() || briefingOpen() || baseOpen() || resultOpen() || reunionOpen() || cardsOpen();
function onKey(e) {
  if (!anyOpen()) return;
  if (e.key === 'Tab') return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, click = id => { const b = document.getElementById(id); if (b) b.click(); };
  const inButton = e.target && e.target.tagName === 'BUTTON' && (k === 'Enter' || k === ' ');
  e.stopPropagation();                             // the game underneath takes no keys while one of these is up
  if (inButton || e.repeat) return;
  if (cardsOpen()) { if (k === 'Enter' || k === ' ') { e.preventDefault(); click('mCardOk'); } return; }
  if (reunionOpen()) { if (k === 'Enter' || k === ' ') { e.preventDefault(); click('mReunionOk'); } return; }
  if (mapOpen()) { if (mapKey(k)) e.preventDefault(); return; }
  if (briefingOpen()) { if (k === 'Enter') { e.preventDefault(); click('mBriefStart'); } else if (k === 'Escape') click('mBriefBack'); return; }
  if (baseOpen()) { if (basePanelOpen()) return; if (k === 'Escape' || k === 'Enter') { e.preventDefault(); click('mBaseBack'); } return; }
  if (resultOpen()) { if (k === 'Enter') { e.preventDefault(); click('mResultMap'); } }
}

export function initMeta() {
  levels = LEVELS;
  initSave(); initOverworld(); initBriefing(); initBase(); initResult(); initCards();
  syncOldSave(levels);     // a save from before devices: which monsters it has met
  setFlowHooks({ start: titleStart, again() {} });
  initMenu({ startFresh: titleStart });   // the main menu: Start, or Continue / Restart (Restart wipes the save, then starts like a first launch)
  // Restart mission / Quit to map in the pause menu: a mission started from the map resolves 'quit' and
  // play() above deals with it; one started some other way (a test) just goes back to the map
  setQuitHandler(() => { if (!inRun) openMap(); });
  window.addEventListener('keydown', onKey, true);
  if (window.__test) window.__test.meta = {
    save, wipe: () => { wipeSave(); }, persist,
    setLevels: list => { levels = list; },         // tests play the screens with levels of their own
    fake: fn => { fake = fn; },                    // fn(levelDef) -> a mission result, instead of playing it
    openMap, openBase, openBriefing: id => openBriefing(levels.find(l => l.id === id)), play: id => play(levels.find(l => l.id === id)),
    titleStart, mapState, lastChange: () => lastChange,
    attempt: id => attemptFor(levels, levels.find(l => l.id === id)),
    status: () => sorted(levels).map(l => ({ id: l.id, ...statusOf(levels, l), open: isOpen(levels, l) })),
    gear: { belt, toggleBelt, owned, parts, slots, kitCap, build, buyUpgrade, journal: () => journal(levels), pageFor: id => pageFor(levels, levels.find(l => l.id === id)), loadout: id => loadoutFor(levels, levels.find(l => l.id === id)), card: cardText, okCard: () => { const b = document.getElementById('mCardOk'); if (b) b.click(); } },
    bonuses: () => bonusesNow(levels), open: () => ({ map: mapOpen(), briefing: briefingOpen(), base: baseOpen(), result: resultOpen(), reunion: reunionOpen(), card: cardsOpen() })
  };
}
