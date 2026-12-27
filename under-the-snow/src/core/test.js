// Hooks for tests and for poking at the game from the console: window.__G, __T, __test and friends.
import { hud, lastArrows } from './hud.js';
import { setBotMove } from './input.js';
import { dismissMsg, msgs, note } from './messages.js';
import { G } from './state.js';
import { clamp, rand } from './util.js';
import { K, aimCamera, cam, onScreen } from './view.js';
import { quality } from './loop.js';
import { FIX_TIME, PAD_GUARD, PAD_R, startEnding } from '../escapes/helicopter.js';
import { missionResult, quietStart, reset, startMission } from '../level.js';
import { LEVELS, LEVEL_1 } from '../levels/index.js';
import { wakeIfDue } from '../monsters/index.js';
import { CURVE, DRIFT_AFTER, FIGHT, LURK, STRIKE, TUNE, curvePos, hearing, huntSpeed, huntTurn, listenTime, lungeFrom, reactTime, restTime } from '../monsters/leviathan.js';
import { PULL, hearRange } from '../monsters/noise.js';
import { MECH_EVERY } from '../party/people/mechanic.js';
import { MEDIC_BURST, MEDIC_EVERY, MEDIC_RANGE } from '../party/people/medic.js';
import { DROP_TIME, FREEZE_AT, INSIDE_GAIN, INSIDE_LOSS, PACE, PLAYER_SPEED, WARM_LOSS, grab, loudness, walkSpeed, warmRate } from '../party/player.js';
import { FOLLOW_GAP } from '../party/train.js';
import { ESCAPES, MONSTERS, PEOPLE } from '../registry.js';
import { hitMini } from '../escapes/minigame.js';
import { PICK_MAX, PICK_MIN, PICK_R, RADIO_TIME, askRadio, pickOk, pickPoint, radioTime, startRadio } from '../escapes/radio.js';
import { COCOON_R, COCOON_TIME, cocoonPicture, cocoonStage, freeCocoon } from '../world/cocoons.js';
import { wakeAt } from '../monsters/index.js';
import { BACK_CUE, DECOY_HEAR, GONE_TIME, HAUL_TIME, MARK_R, SAVE_R, SEIZE_TIME, TAIL_R, catchWho, tail, toggleDecoy } from '../party/losses.js';
import { DOOR, HUT_D, HUT_W } from '../world/buildings.js';
import { BONK, solids, underBuilding } from '../monsters/walls.js';
import { DIG_HEAR, DIG_R, DIG_TIME, SQ_TIME, STICK_HEAR, STICK_RANGE, STICK_TIME, digUp, setForceDig } from '../world/bumps.js';
import { openChest } from '../world/buildings.js';
import { DEVICES, HEAT_TIME, KIT_CARRY, PACK_HEAL, PAGE_BY, SWEEP_BLIND, SWEEP_R, SWEEP_TIME, chestPage, devCount, gainDevice, gainKit, useDevice, useKit } from '../world/devices.js';
import { BOOST_SPEED, BOOST_TIME, throwLure, useBoost } from '../world/items.js';
import { MAP_H, MAP_W } from '../world/map.js';
import { RAID, laneX } from '../raid/descent.js';
import { slopeTest } from '../raid/sleds.js';
import { RAID_LEVEL } from '../levels/raid.js';

export function initTest() {
  window.__G = G; window.__T = TUNE; window.__C = CURVE; window.__P = PACE; window.__PULL = PULL; window.__L = LURK; window.__F = FIGHT; window.__S = STRIKE;   // handy for poking at the game from the console
  window.__test = {
    reset: () => reset(), setMove: f => setBotMove(f), boost: () => useBoost(), throwLure: () => throwLure(),
    grab: () => grab(G.beasts[0], G.player), cam, onScreen, trackerArrows: () => lastArrows,
    // buildings are solid to monsters (monsters/walls.js): every footprint, and each monster head or body point under one (should be none)
    solids: () => solids(), bonkConsts: BONK,
    under: () => G.mode !== 'play' ? [] : G.beasts.flatMap((m, i) => [{ x: m.x, y: m.y }, ...(m.hist || [])].filter(q => underBuilding(q.x, q.y)).map(q => ({ i, type: m.type, x: q.x, y: q.y }))),
    // the descent after the raid (raid/descent.js): its numbers, and jumping to a stage of it in the mission that is running
    raid: { slope: slopeTest, RAID, laneX, level: RAID_LEVEL, state: () => G.raid, at: y => { G.player.y = y; G.player.x = laneX(y); G.path = [{ x: G.player.x, y: y + 60 }, { x: G.player.x, y }]; G.party.forEach((f, i) => { if (!f.solo && !f.atJob && !f.seized) { f.x = G.player.x; f.y = y + 16 * (i + 1); } }); aimCamera(1); } },
    speed: 1,   // tests can run the game several steps a frame
    quality: () => quality(),   // how sharp the canvas is being drawn (core/loop.js)
    autoDismiss: false,   // tests: true lets message cards through without stopping (they still go in messages())
    messages: () => msgs.log.slice(), message: () => msgs.open, dismiss: () => dismissMsg(true), say: text => note(text),
    // start a run with some of the team already found (role ids, in order)
    startWith: ids => {
      reset(); quietStart(); G.started = true; G.time = DRIFT_AFTER + 1;
      for (const id of ids) {
        if (freeCocoon(id)) continue;
        const h = G.huts.find(q => q.role && q.role.id === id); if (!h) continue; h.found = true;
        G.party.push({ role: h.role, x: G.player.x, y: G.player.y + 12 * (G.party.length + 1), fx: 0 });
        wakeIfDue();
      }
      hud();
    },
    // in the mission that's running (no restart, so a mission started from the map stays the map's):
    // put people in the party as if found (role ids; default everyone alive), and stand everyone at the way out
    addPeople: ids => {
      for (const id of ids || G.roles.map(r => r.id)) {
        if (G.party.some(f => f.role.id === id) || (G.lost || []).includes(id)) continue;
        if (freeCocoon(id)) continue;                      // (someone in a cocoon this attempt is broken out)
        const h = G.huts.find(q => q.role && q.role.id === id); if (!h) continue;
        h.found = true; G.party.push({ role: h.role, x: G.player.x, y: G.player.y + 12 * (G.party.length + 1), fx: 0 });
        wakeIfDue();
      }
      G.started = true; hud();
    },
    atExit: (hp, far) => {
      const pd = G.pad, p = G.player;
      p.x = pd.x; p.y = pd.y + 24; G.path = [{ x: p.x, y: p.y + 120 }, { x: p.x, y: p.y }];
      G.party.forEach((f, i) => { f.x = p.x; f.y = p.y + (i + 1) * FOLLOW_GAP; });
      if (hp) G.hp = hp;
      G.beasts.forEach(b => {
        const a = rand(0, 6.283), r = far || 650;
        b.x = clamp(pd.x + Math.cos(a) * r, 60, MAP_W - 60); b.y = clamp(pd.y + Math.sin(a) * r, 60, MAP_H - 60);
        b.hist = []; b.trail = []; b.state = MONSTERS[b.type].id === 'tracker' ? 'seek' : 'wander'; b.rest = 0; b.wp = null;
      });
      aimCamera(1); hud();
    },
    hearRange: l => hearRange(l), loudness: p => loudness(p), warmRate: p => warmRate(p), walkSpeed: p => walkSpeed(p),
    win: () => G.escape.ending.start(),
    result: () => missionResult(),   // the promise for the run in progress
    // losing people (party/losses.js): have a monster seize someone; send out / recall a decoy; the minigame; the radio
    seize: (id, i) => { const f = G.party.find(q => q.role.id === id), b = G.beasts[i || 0]; b.x = f.x; b.y = f.y; b.hist = []; grab(b, f); return !!f.seized; },
    tail: () => { const t = tail(); return t ? t.role.id : null; }, catchWho: (i, r) => { const w = catchWho(G.beasts[i || 0], r || 14); return w ? (w === G.player ? 'you' : w.role.id) : null; },
    decoy: id => toggleDecoy(id), hitMini: () => hitMini(), askRadio: () => askRadio(), startRadio: () => startRadio(),
    lossConsts: { SEIZE_TIME, SAVE_R, MARK_R, TAIL_R, DECOY_HEAR, RADIO_TIME, HAUL_TIME, GONE_TIME, BACK_CUE, COCOON_TIME, COCOON_R },
    // taken people and cocoons: who is away with a monster, the cocoons on this map, break one open, its picture, the radio's length now
    away: () => (G.away || []).map(q => ({ type: q.m.type, left: q.left })),
    cocoons: () => (G.cocoons || []).map(c => ({ id: c.role.id, x: c.x, y: c.y, t: c.t, freed: c.freed, stage: cocoonStage(c) })),
    freeCocoon: id => freeCocoon(id), cocoonPicture: (id, stage) => cocoonPicture(id, stage), radioTime: () => radioTime(),
    pickPoint: from => pickPoint(from || G.player), pickOk: (x, y, ice) => pickOk(x, y, ice), radioConsts: { PICK_MIN, PICK_MAX, PICK_R, RADIO_TIME },
    wakeAt: () => G.level.monsters.map(wakeAt),
    digNext: kind => setForceDig(kind),   // 'boost' | 'lure' | 'kit' | 'drink' | 'stick' | 'squirrel' | 'none'
    digUp: b => digUp(b),
    // devices, the belt, health packs, parts, the page (world/devices.js)
    useDevice: slot => useDevice(slot), useKit: () => useKit(), gainDevice: (id, n) => gainDevice(id, n), gainKit: () => gainKit(), devCount: id => devCount(id),
    openChest: i => { const list = G.huts.filter(h => h.chest && !h.open); const h = list[i || 0]; if (h) openChest(h); return h ? { loot: h.loot, parts: h.parts, kind: h.kind } : null; },
    chestPage: roll => chestPage(roll), page: () => G.page && { ...G.page, def: { ...G.page.def } },
    gear: () => ({ belt: G.belt.slice(), dev: { ...G.dev }, lures: G.lures, boosts: G.boosts, sticks: G.sticks, kits: G.kits, kitCap: G.kitCap, toCamp: JSON.parse(JSON.stringify(G.toCamp)), parts: { ...G.partsGot }, sweep: G.sweep, heat: G.heat }),
    DEVICES, deviceConsts: { SWEEP_TIME, SWEEP_R, SWEEP_BLIND, HEAT_TIME, PACK_HEAL, KIT_CARRY, PAGE_BY },
    // start a run at the helipad with the whole team, the leviathans `far` away (the last fight)
    toPad: (hp, far) => {
      window.__test.startWith(['sci', 'mech', 'pilot', 'medic']);
      const pd = G.pad, p = G.player;
      p.x = pd.x; p.y = pd.y + 24; G.path = [{ x: p.x, y: p.y + 120 }, { x: p.x, y: p.y }];
      G.party.forEach((f, i) => { f.x = p.x; f.y = p.y + (i + 1) * FOLLOW_GAP; });
      if (hp) G.hp = hp;
      G.beasts.forEach((b, i) => {
        const a = rand(0, 6.283), r = far || 650;
        b.x = clamp(pd.x + Math.cos(a) * r, 60, MAP_W - 60); b.y = clamp(pd.y + Math.sin(a) * r, 60, MAP_H - 60);
        b.hist = []; b.trail = []; b.state = 'wander'; b.rest = 0; b.wp = null;
      });
      aimCamera(1); hud();
    },
    get consts() { return { MAP_W, MAP_H, HUT_W, HUT_D, DOOR, PAD_R, PAD_GUARD, K, FIX_TIME, MEDIC_EVERY, MEDIC_BURST, MEDIC_RANGE, BOOST_TIME, BOOST_SPEED, MECH_EVERY, PLAYER_SPEED, FREEZE_AT, DROP_TIME, DIG_TIME, DIG_R, DIG_HEAR, STICK_TIME, STICK_RANGE, STICK_HEAR, SQ_TIME, BUMPS: G.level.loot.bumps, WARM_LOSS, INSIDE_LOSS, INSIDE_GAIN }; },
    // play a level: resolves with its result (see level.js)
    startMission: (def, opts) => startMission(def || LEVEL_1, opts), LEVEL_1, LEVELS, PEOPLE, MONSTERS, ESCAPES,
    // start the level that's laid out with everyone found, standing at the way out, the monsters `far` away
    toExit: (hp, far) => {
      window.__test.startWith(G.roles.map(r => r.id));
      const pd = G.pad, p = G.player;
      p.x = pd.x; p.y = pd.y + 24; G.path = [{ x: p.x, y: p.y + 120 }, { x: p.x, y: p.y }];
      G.party.forEach((f, i) => { f.x = p.x; f.y = p.y + (i + 1) * FOLLOW_GAP; });
      if (hp) G.hp = hp;
      G.beasts.forEach(b => {
        const a = rand(0, 6.283), r = far || 650;
        b.x = clamp(pd.x + Math.cos(a) * r, 60, MAP_W - 60); b.y = clamp(pd.y + Math.sin(a) * r, 60, MAP_H - 60);
        b.hist = []; b.trail = []; b.state = 'wander'; b.rest = 0; b.wp = null;
      });
      aimCamera(1); hud();},
    curve: () => ({ pos: curvePos(), speed: huntSpeed(), turn: huntTurn(), react: reactTime(), guess: hearing(), listen: listenTime(), rest: restTime(), lungeFrom: lungeFrom() })
  };
}
