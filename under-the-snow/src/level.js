// A MISSION: one level, played from the parachute drop to the way out (or not).
//   startMission(levelDef, opts) plays a level and resolves with how it went:
//     { levelId, outcome: 'escaped' | 'died' | 'froze' | 'quit', method, time, saved: [person ids], taken: [person ids] }
//   opts.attempt on the level ({ away, cocoons, noVehicle, forFun }) says who is out there this time: see applyLevel.
//   A level definition is described in levels/index.js.
import { warmGround } from './raid/breach.js';
import { store } from './run.js';
import { audioInit, setRumble, sfx, startEngine, stopEngine } from './core/audio.js';
import { updateBits } from './core/fx.js';
import { clearWaves, updateWaves } from './party/waves.js';
import { buildSlots, hud } from './core/hud.js';
import { msgs, toast } from './core/messages.js';
import { decode, dropMission, keepAgain, keepEnding, keepMission, keepTick, stopKeeping } from './core/midsave.js';
import { F, G } from './core/state.js';
import { $, clock, show } from './core/util.js';
import { aimCamera, setZoom } from './core/view.js';
import { resetTutorial, tutHold, tutResumed, updateTutorial } from './core/tutorial.js';
import { makeJob } from './escapes/job.js';
import { RADIO_WIN, resetRadio, updateRadio, updateRadioEnding } from './escapes/radio.js';
import { resetLosses, updateLosses } from './party/losses.js';
import { spawnMonsters, updateMonsters } from './monsters/index.js';
import { CURVE, FIGHT, LURK, STRIKE, TUNE } from './monsters/leviathan.js';
import { PULL } from './monsters/noise.js';
import { capName } from './monsters/names.js';
import { DROP_TIME, HP_MAX, PACE, dropping, movePlayer, startDrop, updateDeath, updateDrop, updateSteps, updateWarmth } from './party/player.js';
import { prewarmMission } from './party/figure.js';
import { raidSetup, updateRaid } from './raid/descent.js';
import { easeJob } from './sled/ease.js';
import { SLED, sledSetup, sledStep } from './sled/ride.js';
import { updatePeople, updateTrain } from './party/train.js';
import { ESCAPES, MONSTERS, PEOPLE } from './registry.js';
import { updateBuildings } from './world/buildings.js';
import { updateDig, updateSquirrel } from './world/bumps.js';
import { updateCocoons } from './world/cocoons.js';
import { resetDevices, updateDevices } from './world/devices.js';
import { START_BOOSTS, START_LURES, updateThrown } from './world/items.js';
import { makeMap, setMapSize } from './world/map.js';
import { terrainUpdate } from './world/terrain/index.js';

// the tables a level's `tuning` can override, and their values as shipped
const tunables = () => ({ CURVE, TUNE, PACE, LURK, FIGHT, PULL, STRIKE });
let shipped = null;
let current = null, next = null, resolveResult = null, showResult = true, applied = null;
// What Start on the title screen and "go again" do, when something outside a mission (src/meta/) runs the game:
// { start(), again() }. With none set, they play `next` as before.
let flow = null;
export function setFlowHooks(h) { flow = h; }
let lastOpts = {}, quitHandler = null;

function applyLevel(def) {
  // (a level's overrides are laid over the shipped values each time, so one level can't leak into the next;
  // anything a test has changed on the tables since the last level started is kept)
  const T = tunables();
  if (!shipped) shipped = JSON.parse(JSON.stringify(T));
  if (applied) for (const k in applied) for (const f in applied[k]) T[k][f] = JSON.parse(JSON.stringify(shipped[k][f]));
  applied = def.tuning && Object.keys(def.tuning).length ? def.tuning : null;
  if (applied) for (const k in applied) Object.assign(T[k], JSON.parse(JSON.stringify(applied[k])));
  current = def;
  G.level = def;
  // this attempt (from the save, via meta/flow.js): people already saved aren't out there; people taken
  // before are in cocoons (world/cocoons.js); once the level has been escaped its vehicle has gone (escapes/gone.js)
  const at = G.attempt = def.attempt || {};
  G.roles = def.people.filter(q => !(at.away || []).includes(q.type)).map(q => PEOPLE[q.type]);
  G.escape = at.noVehicle ? ESCAPES.gone : ESCAPES[def.escape.type];
  setMapSize(def.mapSize[0], def.mapSize[1]);
  buildSlots();
}

export function reset() {
  if (!current) applyLevel(next);
  G.t = 0; G.time = 0; G.warm = 100; G.hp = HP_MAX; G.started = false; G.shake = 0; G.dieT = 0; G.overT = 0; G.safe = 0;
  clearWaves();
  G.garage = null; G.road = null; G.brew = false; G.radioFast = false;
  const start = makeMap();
  G.player = { x: start.x, y: start.y, fx: 0, fy: -1, moving: false, stepT: 0, printT: 0, foot: 1, walk: 0 };
  G.party = []; G.path = [{ x: start.x, y: start.y }]; G.inside = null; G.medicCd = 0; G.mechCd = 0; G.padNote = 0; G.missTold = null;
  G.atPad = false; G.drop = null; G.boost = 0; G.boostOf = 1;
  // the repair: started = the mechanic has gone to the helicopter; on = he's working right now; paused = one is too close; ready = fixed
  G.fix = makeJob(G.escape.job, G.pad);
  G.grace = 0; G.pace = 0; G.loud = 0; G.noiseBoost = 0; G.trackerTold = false; G.spotTold = false; G.lurkerTold = false; G.end = null; G.coldT = 0; stopEngine();
  G.beasts = []; G.prints = []; G.parts = []; G.rings = []; G.zaps = [];
  G.slabs = []; G.pops = []; G.jaws = null; G.slow = 0; G.closeCalls = 0; G.bonks = 0; G.grabs = 0;
  // what you carry comes from the save (meta/flow.js puts it on the level as loot.stock); a mission started without the map gets the new-game amounts
  const stock = G.level.loot.stock || {};
  G.lures = stock.lures ?? START_LURES; G.boosts = stock.boosts ?? START_BOOSTS; G.lure = null; G.shot = null;
  // what the people already saved give you (a level's `bonuses`: [{ type, count }], set by src/meta/); see G.bonus in core/state.js
  G.bonus = { speed: 1, fixTime: 1, medicEvery: 1, steer: 1, kitHeal: 0, lures: 0, boosts: 0, shows: {} };
  for (const b of current.bonuses || []) { const k = PEOPLE[b.type]; if (k && k.benefit) k.benefit.apply(G.bonus, b.count); }
  G.fix.total = Math.round(G.fix.total * G.bonus.fixTime * 10) / 10; G.lures += G.bonus.lures; G.boosts += G.bonus.boosts; G.fix.total = easeJob(G.fix.total);
  G.freed = [];                   // types broken out of a cocoon this mission (world/cocoons.js)
  resetLosses(); resetRadio();   // nobody taken, no pickup called
  G.holes = []; G.dig = null; G.digging = false; G.dug = 0; G.sticks = stock.sticks || 0; G.sq = null; G.finds = []; G.digLog = [];
  // the belt (which devices you brought), health packs and this level's page; noisemakers and sticks only count with the noisemaker on the belt
  const bonusLures = G.bonus.lures;
  resetDevices(G.level.loot);
  if (!G.belt.includes('noise')) { G.sticks = 0; if (bonusLures) G.toCamp.dev.noise = bonusLures; }
  G.raid = null;
  G.sled = null;
  if (G.level.sled || G.level.ferry || G.level.ride) sledSetup();   // a supply run: you start on the snowmobile (sled/ride.js)
  if (G.level.raid) raidSetup();   // the descent: everyone is with you already, and a retry starts from its checkpoint (raid/descent.js)
  spawnMonsters();
  resetTutorial();               // the first play (a level carrying `tutorial`): holds the monster back, picks the one arrow to show
  aimCamera(1);
  hud();
}

// Lays out another level for a moment and puts back everything that was held: the level, the one Start plays, and
// the whole of G. (The camp screen's picture is drawn this way, raid/camp.js `campStill`: nothing that was set up
// before you came to camp is different when you leave it.)
export function borrowLevel(def, fn) {
  const was = { current, next, G: { ...G } };
  try { applyLevel(def); reset(); fn(); }
  finally { for (const k of Object.keys(G)) delete G[k]; Object.assign(G, was.G); if (was.current) applyLevel(was.current); next = was.next; hud(); }
}
// Gets a level ready without starting it (the title screen shows it behind the briefing).
// (the walk of everyone who is out there this attempt starts being drawn now, so nobody stands on a stand-in: party/figure.js)
export function prepareMission(def) { warmGround(); applyLevel(def); next = def; reset(); prewarmMission(G.roles.map(r => r.id)); }
function launch(opts = {}) {
  if (resolveResult) endMission('quit');
  lastOpts = opts;
  showResult = opts.showResult !== false;
  if (current.ferry || current.ride) setZoom(SLED.zoom);     // (a level on the snowmobile is seen from a little further back, on foot too)
  G.mode = 'play'; show('title', false); show('over', false);
  if (opts.drop !== false) startDrop();
  // a mission started from the map is kept as it goes (core/midsave.js): opts.keep is what the map wants back with it
  kept = !!opts.keep; lastMode = 'play';
  if (!kept) stopKeeping(); else if (opts.resumed) keepAgain(keepSource(opts.keep), opts.resumed); else keepMission(keepSource(opts.keep));
  return new Promise(r => { resolveResult = r; });
}

// ----- a mission in progress, kept and picked up again (core/midsave.js) -----
export const RESUME_GRACE = 2;      // seconds after picking a mission up again before the monsters move
let kept = false, lastMode = 'play';
// What core/midsave.js needs to keep this mission: when a picture may be taken, the picture, what never changes, what matters.
function keepSource(meta) {
  const def = JSON.parse(JSON.stringify(current)); delete def.tutorial;   // the level as it was set up for this attempt (its functions are put back by whoever resumes it)
  return {
    head: { levelId: current.id, def, meta },
    // not under the parachute, not behind a card or a lesson of the first play (the picture from just before is the one kept), not in the jaws
    can: () => G.mode === 'play' && !dropping() && !msgs.open && !msgs.queue.length && !tutHold() && !(G.tut && G.tut.intro) && !G.jaws,
    take: () => ({ state: G }),
    scenery: () => G.scenery,
    sig: () => [G.hp | 0, G.party.length, G.lost.length, G.huts.reduce((n, h) => n + (h.open ? 1 : 0) + (h.found ? 1 : 0), 0), G.seize ? 1 : 0, G.haul ? 1 : 0, G.dug, G.kits, G.boosts, G.lures, G.sticks,
      (G.cocoons || []).filter(c => c.freed).length, G.sled ? (G.sled.on ? 1 : 0) + G.sled.crashes * 2 : 0, G.party.filter(f => f.safe).length, G.garage && G.garage.open ? 1 : 0, G.radio ? 1 : 0, G.fix && G.fix.started ? 1 : 0, G.fix && G.fix.ready ? 1 : 0, G.inside ? 1 : 0, Object.values(G.dev).join('.'), G.page && G.page.found ? 1 : 0].join('|')
  };
}
// Picks up a mission from its picture (`snap`, from waitingMission() in core/midsave.js; `def` is its level as it
// was set up, with anything that can't be kept as data put back). Resolves like startMission().
// A picture taken as the mission was being decided (snap.end) goes straight to that ending.
export function resumeMission(def, snap, opts = {}) {
  const state = decode(snap.state), scenery = decode({ s: snap.scenery }).s;   // (throws if it can't be read: nothing has been touched yet)
  prepareMission(def);
  for (const k in state) G[k] = state[k];
  G.scenery = scenery; G.level = def;
  G.shake = 0; G.slow = 0; G.grace = RESUME_GRACE;
  tutResumed();
  clearWaves(); stopEngine();
  lastRun = launch({ ...opts, drop: false, resumed: snap });
  if ((G.radio && G.radio.heli) || (G.escape.id === 'truck' && G.fix && G.fix.ready)) startEngine();   // an engine that was running
  aimCamera(1); hud();
  if (snap.end) { G.grace = 0; finish(!!snap.end.won); }
  else toast('Mission resumed');
  return lastRun;
}
// (tests) starts the level that's laid out, with no parachute
export function quietStart() { lastRun = launch({ drop: false }); }
// Plays a level. opts: { showResult: false } leaves the result screen to the caller; { drop: false } skips the parachute.
export function startMission(def, opts) { prepareMission(def); return (lastRun = launch(opts)); }
let lastRun = null;
export const missionResult = () => lastRun;      // the promise for the run in progress (or the last one)
// which level Start and "go again" play
export function setNextLevel(def) { next = def; }
function endMission(outcome, extra) {
  // who got out: everyone with you when you escaped. People dragged away this mission are `taken`
  // (`lost` is the same list under its old name). Anyone else (not found, still in a cocoon, or
  // the mission failed) is 'left'.
  const escaped = outcome === 'escaped', withYou = G.party.map(f => f.role.id), lostIds = (G.lost || []).slice();
  const result = {
    levelId: current.id, outcome, method: escaped ? G.method || G.escape.id : null, time: G.time,
    saved: escaped ? withYou : [],
    freed: (G.freed || []).slice(),                   // types broken out of a cocoon this mission (banked as `heard` for the ones who got out)
    taken: lostIds, lost: lostIds,
    stock: { boosts: G.boosts, lures: G.lures, sticks: G.sticks, kits: G.kits, dev: { ...G.dev } },   // what you were carrying at the end (banked by the map only if you got out)
    belt: G.belt.slice(),                             // the device kinds you had with you
    toCamp: { dev: { ...G.toCamp.dev }, kits: G.toCamp.kits },   // found, but not on your belt (or no room): goes to camp if you got out
    parts: { ...G.partsGot },                         // parts picked up (banked only if you got out)
    page: !!(G.page && G.page.found),                 // this level's page was found (kept whatever the outcome)
    used: { ...G.used },
    home: G.party.filter(f => f.safe).length,         // how many were back at the way out (on the snowmobile)
    by: outcome === 'died' && G.jaws ? G.jaws.type : null,   // the kind of monster that caught you (for the result's title)
    people: G.roles.map(r => ({ id: r.id, type: r.id, status: lostIds.includes(r.id) ? 'taken' : escaped && withYou.includes(r.id) ? 'saved' : 'left' })),
    sled: G.sled && !G.sled.ferry && !G.sled.raid ? { cabins: G.huts.filter(h => h.open).length, of: G.huts.length, crashes: G.sled.crashes, far: Math.round(G.sled.far / 10) } : undefined,   // a supply run (meta/sled/index.js)
    raid: G.raid ? { stage: G.raid.stage } : undefined,   // the descent: the checkpoint reached (meta/raid/index.js starts a retry from it)
    ...extra                                          // restart: true when the player chose Restart in the pause menu
  };
  const r = resolveResult; resolveResult = null;
  if (current.ferry || current.ride) setZoom(1);
  if (kept) { kept = false; dropMission(); }         // over: there is nothing to pick up again
  if (r) r(result);
  return result;
}

// The pause menu's Restart mission and Quit to map. The mission resolves as 'quit' (with
// restart: true for Restart). By default Restart plays the same level again and Quit goes back to
// the title screen; whatever runs the missions (an overworld) can take that over with
// setQuitHandler((result, levelDef) => ...), and then decides what happens next itself.
export function setQuitHandler(f) { quitHandler = f; }
export function quitMission(restart) {
  if (G.mode === 'title') return null;
  const def = current, opts = { ...lastOpts, resumed: null };
  stopEngine();
  const result = endMission('quit', restart ? { restart: true } : null);
  if (quitHandler) { quitHandler(result, def); return result; }
  if (restart) startMission(def, opts);
  else { prepareMission(next || def); G.mode = 'title'; show('over', false); show('title', true); hud(); }
  return result;
}

export function begin() {
  audioInit();
  if (G.mode === 'ending') { if ((G.rend || G.end).t > 1) finish(true); return; }   // a tap skips the take-off
  if (G.mode === 'play' && dropping()) { if (G.drop.t > 0.5) G.drop.t = DROP_TIME; return; }   // a tap skips to the landing
  if (G.mode === 'title') { if (flow && flow.start) flow.start(); else lastRun = launch(); }   // the level is already laid out behind the title screen
  else if ((G.mode === 'over' || G.mode === 'won') && G.overT > 0.6) { if (flow && flow.again) flow.again(); else startMission(next); }
}

// who was dragged away, for the result screen
const lostLine = () => G.lost.length ? `  ·  Taken: ${G.lost.map(id => PEOPLE[id].the).join(', ')}` : '';

export function finish(won) {
  stopEngine();
  G.mode = won ? 'won' : 'over'; G.overT = 0;
  for (const b of G.beasts) MONSTERS[b.type].calm(b);
  const n = G.party.length;
  if (won) {
    const best = store.get('bestTime', 0);
    if ((!best || G.time < best) && G.method !== 'radio' && !(G.sled && !G.sled.ferry)) store.set('bestTime', Math.round(G.time));
    $('overTitle').textContent = 'You got out';
    $('overStats').textContent = `${G.method === 'radio' ? RADIO_WIN : G.escape.winText} Time: ${clock(G.time)}` + (best ? `  ·  Best: ${clock(Math.min(best, G.time))}` : '') + lostLine();
    sfx.win();
  } else {
    $('overTitle').textContent = G.cause === 'caught' ? capName(G.jaws && G.jaws.type) + ' got you' : 'You froze';
    $('overStats').textContent = `You found ${n + G.lost.length} of ${G.roles.length}  ·  Time: ${clock(G.time)}` + lostLine();
  }
  if (showResult) show('over', true);
  hud();
  endMission(won ? 'escaped' : G.cause === 'caught' ? 'died' : 'froze');
}

// One step of the game, then the mission in progress is kept if it's time (core/midsave.js). The moment a
// mission is decided (the jaws or the cold, the take-off) is kept as that ending.
export function update(dt) {
  step(dt);
  if (!kept) return;
  if (G.mode !== lastMode) {
    const was = lastMode; lastMode = G.mode;
    if (was === 'play' && (G.mode === 'dying' || G.mode === 'ending')) { keepEnding({ won: G.mode === 'ending' }); return; }
  }
  keepTick();
}
// The order matters: each piece reads what the ones before it set (see F in core/state.js).
function step(dt) {
  if (G.slow > 0) { G.slow -= dt; dt *= 0.4; }
  G.t += dt;
  const playing = G.mode === 'play';
  F.dt = dt; F.playing = playing;
  if (playing && G.started) G.time += dt;
  updateDrop(dt);                 // the parachute, and the speed boost running down
  movePlayer(dt);                 // you
  updateDig(dt);                  // bumps
  updateCocoons(dt);              // someone taken before, to break out
  updateSquirrel(dt);
  updateSteps(dt);                // inside or out, how loud, footprints
  terrainUpdate(dt);              // what the ground does about it (thin ice, no prints on bare ice)
  sledStep(dt);                   // the snowmobile: its noise, getting on, who joins the hunt, and home (sled/ride.js)
  if (G.mode === 'ending' && F.playing) return;
  updateTrain(dt);                // the people following you
  if (G.mode === 'ending') (G.rend ? updateRadioEnding : G.escape.ending.update)(dt);
  aimCamera(Math.min(1, dt * 7));
  updateWarmth(dt);
  updateBuildings(dt);            // who's in there, what's in the chest
  if (G.escape.update(dt) === 'ending') return;     // the way out, and its loud job
  updateThrown(dt);               // noisemakers and sticks
  updateDevices(dt);              // the trail sweeper and the heat pack running down
  updatePeople(dt);               // skills recharging
  updateLosses(dt);               // who it has hold of, decoys, the mark on the last in line
  updateRaid(dt);                 // the descent: the gate, and who is taken where (raid/descent.js)
  updateRadio(dt);                // a pickup called on the radio
  if (G.mode === 'ending' && G.rend && !G.raid) return;      // (the escape: they go on circling under the helicopter, raid/vigil.js)
  if (G.grace > 0) G.grace -= dt;      // a mission just picked up again: a moment before the monsters move
  else updateMonsters(dt);
  updateTutorial(dt);             // the first play: what to explain now
  setRumble();
  if (playing && F.nearHunting && F.near < 70) G.shake = Math.max(G.shake, (1 - F.near / 70) * 3);
  updateDeath(dt);
  updateBits(dt);
  updateWaves(dt);                // the ripples your noise makes on the snow (party/waves.js)
  hud();
}
