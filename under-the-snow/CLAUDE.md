# Something Under the Snow

One-thumb survival game, made for the "Snow Surprise" winter jam: something tunnels under the snow and hunts you by your footsteps. You are a rescuer: drop onto a part of the mountain, find the people sheltering in its buildings, and get them to the way out. Everyone you save goes back to camp and makes the next rescue a little easier.

Built with Vite (`index.html`, the game in ES modules under `src/`, `src/run.js` RUN SDK wrapper, `src/style.css`). All art is drawn in code on one canvas; all sound is made with WebAudio. The F12 listing is for older players (`"audience": "older"` in `f12.config.json`): people can be dragged away under the snow, with blood left behind (nobody is eaten: they can be rescued from a cocoon on a later attempt).

**Where things stand.** `main` and F12 are the full game described here (five levels in two zones, a map, a camp, people who can be taken and rescued from cocoons, three ways out, a radio that always works, a pause menu, a layout editor, the warning screen and the main menu); it is developed on branch `claude/under-the-snow-saga` and merged to `main` to release. RUN is still on 1.1.1, the single rescue mission: the full game has not been deployed there.

## The game in one page
- **Flow:** warning → main menu → map → briefing → mission → result → map. A first-time player goes from the menu's Start straight to level 1's briefing. Everything outside a mission is in `src/meta/`.
- **A mission:** you parachute in at the bottom of the map. People wait in buildings; walking into one adds its person to the line behind you. Get everyone to the way out at the top, where one of them does a loud job (repair, dig, force a door) while you keep the monsters off it. Then everybody leaves.
- **Noise:** the stick is pressure-sensitive. Creeping is silent and slow, walking is loud and keeps you warm, standing still is silent and cold. The leviathan hunts by sound; the tracker (lake levels) follows footprints.
- **Getting hurt:** a grab costs health (`grabHurt` on the level; 34 if not set). At zero the run ends. Freezing ends it too.
- **Losing people:** a chasing monster can seize the last person in the line. You have 3 seconds to make it let go (a noisemaker or stick near it, or a speed boost into it), or they are TAKEN: dragged away under the snow, alive. That monster stays away for 60 seconds. If the person the way out needs has been taken you do their job yourself as a timing minigame, badly, and can send followers out as decoys.
- **Radio:** always there, no batteries. A flare marks an extraction point 250 to 350 m away, the helicopter is there 60 seconds after the call, every monster comes for you the whole time (indoors too), and it takes whoever is with you.
- **Going back:** a replay only has the people you don't have yet. Saved people stay at camp; people taken earlier are in cocoons (camp on one for 15 seconds in all); once a level has been got out of, its vehicle has gone and you leave by radio. See "Taken, cocoons, replays and the radio".
- **Camp:** useful people give a permanent benefit on every later mission; rescued relatives get a reunion card.

| # | Level (`src/levels/`) | Zone | Map | People | Way out | Opens at | Monsters | `grabHurt` |
|---|---|---|---|---|---|---|---|---|
| 1 | The research team (`level-1.js`) | pines | 4400 x 5800 | scientist, mechanic, pilot, medic | helicopter | start | leviathan; a second at 3 people | 24 |
| 2 | The buried truck (`level2.js`) | pines | 3600 x 5000 | driver, scientist, medic, neighbour (the driver's mother) | truck | level 1 escaped, 3 saved | leviathan; a second at 3 people | 25 |
| 3 | The snowmobile garage (`level3.js`) | pines | 5000 x 5200 | locksmith, pilot, mechanic, medic | garage | level 2 escaped, 6 saved | leviathan; a second at 2 people | 28 |
| 4 | Thin ice (`level4.js`) | lake | 4400 x 5600 | mechanic, pilot, child (son of level 1's medic), panicker | helicopter | level 3 escaped, 9 saved | leviathan; tracker from the start | 24 |
| 5 | The far shore (`level5.js`) | lake | 4800 x 6600 | scientist, mechanic, pilot, medic, injured (the pilot's father) | helicopter | level 4 escaped, 13 saved | leviathan; tracker at 1; second leviathan at 4 | 32 |

### How the features were joined (decisions made when the branches were merged)
- **Who is who.** A mission knows people by their TYPE (`sci`, `mech`...), the save knows them by their level-wide id (`l1-sci`). A result's `saved` / `lost` are type ids; `meta/progress.js` `idsFrom` maps them to the level's people. So **a level can hold only one person of each type.**
- **Banking.** Only an escape banks people (by the level's own way out or by radio). Dying, freezing and quitting bank nobody; who was dragged away is recorded whatever the outcome.
- **The radio is always on.** There are no batteries (removed 2026-12-21, the owner's call). `meta/flow.js` `play()` hands the game `loot.radio = true`.
- **There is always a way out.** The truck and the garage can be done by you if their expert has been taken (`beginJob` in `escapes/common.js`). The helicopter can be repaired by you but not flown: with the pilot taken (`needsAlive: ['pilot']`) the card says to use the radio.
- **The tracker and your people.** The tracker never takes the line behind you by itself (its burst is aimed at you, and followers can't sidestep). It does go for a decoy it hears and for you during a radio call (`m.prey`), and a held person can be freed from it like from a leviathan.
- **One scare at a time.** After someone in the line is seized, nobody else in the line can be for `SEIZE_GAP` (70) seconds, and the red "it's on them" mark stays off for that time. Decoys are exempt.
- **Camp benefits use one object.** Every benefit writes to `G.bonus` (`speed`, `fixTime`, `medicEvery`, `lures`, `boosts`, `shows`); the driver's (job 10% quicker each, two at most) and the locksmith's (an extra noisemaker each, two at most) were moved onto it.
- **Pause menu and the map.** `meta/flow.js` sets `setQuitHandler`; "Restart mission" replays the level through the flow (fresh bonuses and attempt) and "Quit to map" opens the map. Neither banks anything.
- **Wording follows the way out.** An escape has `tag` (the letter on a monster going for it: H, T, G) and `readyText` (the HUD line when the job is done); `selfText` is the card when you start its job yourself.
- **Screen room.** The Radio button sits after the party slots and is a piece in the layout editor (`radio`). The minigame bar sits above the fixed joystick (beside it on phones narrower than 340px). The radio countdown bar sits under the job bar when both show.
- **Wipe save** is in Settings (two taps within 4 seconds). It forgets people and levels; joystick mode, layout and sound are kept.

## Architecture
The game is ES modules under `src/`. Tuning constants sit at the top of the module that owns them, with a comment each. To find a name used in these notes, search `src/`.

### Module map
| File | What's in it |
|---|---|
| `main.js` | Entry: loads the registries, calls the `init…()`s (including `initMeta()` and `initSettings()`), `prepareMission(LEVEL_1)`, starts the loop |
| `registry.js` | `PEOPLE`, `MONSTERS`, `ESCAPES` (empty objects; imports nothing; each kind's file adds itself) |
| `meta/*` | everything outside a mission: see "Outside a mission" |
| `level.js` | A mission: `startMission`, `prepareMission`, `setNextLevel`, `missionResult`, `reset`, `begin`, `finish`, and `update(dt)`, the fixed order of a game step |
| `levels/index.js` | `LEVELS`, importing one file per level (`level-1.js`, `level2.js` ... `level5.js`; plain data) |
| `core/state.js` | `G` (all mission state) and `F` (this frame: `dt, playing, dir, pace, moved, near, nearHunting`); imports nothing |
| `core/util.js` | `clamp, rand, angDiff, dist, lerp, $, show, clock` |
| `core/view.js` | canvas, `W H S VW VH dpr`, `K`, `Y()`, `cam`, `resize`, `aimCamera`, `onScreen`, `vis` |
| `core/input.js` | stick, keys, `moveDir()`, `setBotMove`, `initInput()` |
| `core/audio.js` | WebAudio, `sfx`, `setRumble`, `initAudio()` |
| `core/messages.js` | `note()` (card that stops the game), `ask()` (a card with two buttons), `toast()`, `msgs`, `pumpMsgs`, `dismissMsg` |
| `core/hud.js` | `buildSlots()`, `hud()`, `charge(id)`, `drawTracker()` |
| `core/fx.js` | snow puffs, crust slabs, rings, pops, snowflakes, dusk |
| `core/loop.js` | `frame`, pause, `startLoop()` |
| `core/render.js` | `draw()`: the flat pass, then the upright pass sorted by `y` |
| `core/settings.js` | pause menu, settings screen, joystick mode (`opts.stick`), the fixed stick, `uiOpen()`, `escKey()`, `window.__ui` |
| `core/layout.js` | the layout editor: `PIECES`, `openEdit`, `closeEdit`, `placeLayout`, `resetLayout` |
| `core/test.js` | `window.__G`, `__T`, `__C`, `__P`, `__L`, `__F`, `__PULL`, `__test` |
| `world/map.js` | `MAP_W`, `MAP_H`, `setMapSize`, `makeMap()` |
| `world/buildings.js` | huts, doors, `canStep`, chests, `pickLoot` / `giveLoot` |
| `world/bumps.js` | bumps, digging, sticks, the squirrel |
| `world/props.js` | trees and rocks |
| `world/terrain/` | `registry.js` (`TERRAINS`), `index.js` (calls the level's terrain from `makeMap`, `update` and both draw passes), `lake.js` |
| `world/items.js` | noisemakers, sticks in the air, speed boost |
| `party/player.js` | you: pace, noise, warmth, health, `grab`, `die`, parachute, drawing the party |
| `party/train.js` | followers: `join`, `updateTrain`, `updatePeople`, `has`, `member`, `allFound`, `partySpeed`, `partyEdge`, `partyShows`, `monsterNear`, `grabHurt`, `drawFigure` |
| `party/losses.js` | followers being seized, saved, or taken (dragged away); the monster that took someone going away and coming back; decoys; the mark; `catchWho`, `lost`, `tail` |
| `world/cocoons.js` | people taken on an earlier attempt: placing, breaking out, drawing (`COCOON_TIME`, `placeCocoons`, `updateCocoons`) |
| `escapes/gone.js` | the stand-in way out on an attempt after the vehicle has left (`ESCAPES.gone`): no job, no arrow, draws what's left |
| `party/people/*.js` | one file per kind of person (`scientist`, `mechanic`, `pilot`, `medic`, `driver`, `locksmith`, `neighbor`, `child`, `panicker`, `injured`); `index.js` imports them all |
| `monsters/index.js` | `spawnMonster`, `spawnMonsters`, `wakeIfDue`, `updateMonsters`, `kindOf` |
| `monsters/walls.js` | buildings are solid to monsters: `solids()`, `keepOut`, `pushOut`, `BONK`, the stars (`drawBonks`) |
| `monsters/noise.js` | what can be heard: `hearRange`, `playerNoise`, `lureNoise`, `lureRange`, `jobNoise`, `prefersPlayer`, `PULL` |
| `monsters/leviathan.js` | the leviathan: `CURVE`, `TUNE`, `LURK`, `FIGHT`, its states (its drawing here is the old one; see "How the monsters are drawn") |
| `monsters/art/*` | how both monsters look: models, pictures, drawing |
| `monsters/tracker.js` | the tracker (`TR`): follows footprints |
| `escapes/index.js` | imports every escape |
| `escapes/job.js` | `makeJob(spec, site)`, `runJob(job, dt, hooks)`: the loud timed job an escape needs |
| `escapes/common.js` | what the ways out share: `exitPlace`, `exitUpdate`, `beginEnding`, `boardAll`, `snapNearest`, `drawExitRings`, `exitMarker` |
| `escapes/minigame.js` | `beginJob(job)` and the do-it-yourself timing game |
| `escapes/radio.js` | the radio: the extraction point, the 60-second count, the pickup |
| `escapes/helicopter.js`, `truck.js`, `garage.js` | the three ways out |

### Import rule (read this before adding a file)
Modules import each other in circles (a person imports `train.js`, which the monsters import, and so on). That works **only if no module reads an imported value while it is loading**. So: at the top level of a file, only declare things. Do not write `const X = OTHER.something` or call an imported function at the top level; do it inside a function, or in an `initX()` that `main.js` calls. The one top-level side effect allowed is a kind adding itself to its registry (`PEOPLE.vet = vet;`), which is safe because `registry.js` imports nothing. `core/state.js`, `registry.js` and `levels/index.js` must keep importing nothing.

### A person (`party/people/<id>.js`, add an import to `party/people/index.js`)
Fields: `id`, `name`, `the` ("the medic"), `letter` (HUD slot and tracker arrow), `color`, `joinText`. Optional: `look(x, y, fx, step, sc)` (draw them; default is a coat in `color`), `speed` (multiplies the party's walking speed), `monsterEdge` (how much of that the monster matches), `shows: { noiseRing, monsterMood }`, `recharge: { cd, every, readyText, color }` (`cd` is the name of a countdown field on `G`; gives the bar over their head and under their slot), `onJoin(f)`, `onUpdate(f, dt)`, `onMonsterNear(f, monster, dist, kind)` (every frame for each monster; `kind` is its `MONSTERS` entry), `onGrabModifier(hurt, f)` (returns the health a grab costs). `f` is the follower: `{ role, x, y, fx, atJob }`.
```js
import { G } from '../../core/state.js';
import { PEOPLE } from '../../registry.js';
export const GUARD_SAVES = 0.5;    // a grab costs half with the guard along
export const guard = {
  id: 'guard', name: 'Guard', the: 'the guard', letter: 'G', color: '#556b2f',
  joinText: 'a grab hurts half as much',
  onGrabModifier: (hurt, f) => hurt * GUARD_SAVES
};
PEOPLE.guard = guard;
// then: import './guard.js' in party/people/index.js, and { type: 'guard' } in a level's people
```

### A monster (`monsters/<id>.js`, add an import to `monsters/index.js`)
Each one in `G.beasts` is whatever `spawn` returns plus `type` (set by `spawnMonster`); it needs `x`, `y` and `fed`. Fields of the kind: `id`, `name`, `spawn(far)`, `update(m, dt, heard)` (`heard = { hearR, lureR }`; use `monsters/noise.js` for what it can hear, `F.near` / `F.nearHunting` to report how close it is, `monsterNear(m, distToPlayer, kind)` so people's skills fire, and `grab` / `die` / `closeCall` from `party/player.js`), `isAttacking(m)`, `isChasing(m)`, `isAfterYou(m)`, `daze(m)` (after a grab that didn't kill), `calm(m)` (run over), `standDown(m)` (the escape's ending began), `snapAt(m, x, y, tx, ty)` (come up and miss, for an ending), `marker(m)` (the tracker arrow: `{ x, y, color, letter, id: 'beast', danger, alert, pad }`), `shape(m)`, `drawTrail(m)`, `drawFlat(m, shape)`, `drawUpright(m, shape, put)` (`put(y, fn)` queues an upright piece), `drawTag(m)`, `drawCatch(jaws)`.
```js
import { F, G } from '../core/state.js';
import { dist } from '../core/util.js';
import { hearRange } from './noise.js';
import { MONSTERS } from '../registry.js';
export const WORM_SPEED = 60;
function update(m, dt) {
  const d = dist(m, G.player);
  if (d < F.near) { F.near = d; F.nearHunting = m.state === 'hunt'; }
  m.state = d < hearRange(G.loud) ? 'hunt' : 'wander';
  // ...move, and call grab(m, G.player) from party/player.js when it reaches you
}
export const worm = { id: 'worm', name: 'Worm', spawn: far => ({ x: G.player.x, y: G.player.y - far, state: 'wander', fed: false }),
  update, isAttacking: m => m.state === 'hunt', isChasing: m => m.state === 'hunt', isAfterYou: m => m.state === 'hunt',
  daze(m) { m.state = 'wander'; }, calm(m) { m.state = 'wander'; }, standDown(m) { m.state = 'wander'; }, snapAt() {},
  marker: m => ({ x: m.x, y: m.y, color: '#b3261e', letter: '!', id: 'beast', danger: true, alert: m.state === 'hunt' }), shape: m => null, drawTrail() {}, drawFlat() {}, drawUpright() {}, drawTag() {}, drawCatch() {} };
MONSTERS.worm = worm;
```

### An escape (`escapes/<id>.js`, add an import to `escapes/index.js`)
Fields: `id`, `name`, `winText`, `requires` (person ids), `job: { label, total, hear, guard, performer }`, `place(start)` (returns the site `{ x, y }`, kept as `G.pad`), `workSpot()` (where the performer stands), `update(dt)` (every frame; return `'ending'` on the frame the ending starts), `ending: { start(), update(dt) }` (sets `G.mode = 'ending'` and `G.end`, and calls `finish(true)` from `level.js` when over), `visible()`, `marker()` (`{ x, y, color, letter, id }` for the tracker), `drawFlat()`, `drawUpright(put)`.
The job state is `G.fix`, made by `makeJob(escape.job, G.pad)` at reset: `{ label, total, hear, guard, performer, x, y, started, on, paused, ready, done, tick, pauses, pauseTold }`. Step it with `runJob(G.fix, dt, { inPlace(), onPause(first), onTick(), onDone() })`; monsters read `G.fix.hear` and `G.fix.guard`, the HUD bar reads `label`, `done`, `total`, `paused`.
```js
import { G, F } from '../core/state.js';
import { dist } from '../core/util.js';
import { note } from '../core/messages.js';
import { runJob } from './job.js';
import { member, allFound } from '../party/train.js';
import { ESCAPES } from '../registry.js';
export const RADIO_TIME = 20;
function update(dt) {
  const fx = G.fix, near = dist(G.player, G.pad) < 70;
  if (F.playing && near && allFound() && !fx.started) { fx.started = true; member('sci').atJob = true; note('Calling for a pickup. Keep them away!'); }
  if (F.playing && fx.started && !fx.ready) runJob(fx, dt, { inPlace: () => true, onDone: () => note('They are coming. Get back!') });
  if (F.playing && fx.ready && near) { radio.ending.start(); return 'ending'; }
}
export const radio = { id: 'radio', name: 'Radio', winText: 'The plane got you out.', requires: ['sci'],
  job: { label: 'Radio call', total: RADIO_TIME, hear: 600, guard: 120, performer: 'sci' },
  place: start => ({ x: start.x, y: 500 }), workSpot: () => G.pad, update, ending: { start() { /* G.mode = 'ending'; G.end = {...} */ }, update(dt) { /* ...then finish(true) */ } },
  visible: () => true, marker: () => ({ x: G.pad.x, y: G.pad.y, color: '#f2a516', letter: 'R', id: 'pad' }), drawFlat() {}, drawUpright(put) {} };
ESCAPES.radio = radio;
```

### A level (`levels/index.js`)
Plain data, one file per level in `levels/`, listed in `LEVELS`. For the game: `id`, `name`, `zone`, `mapSize: [w, h]`, `terrain`, `monsters: [{ type, count, wakeAtPeople, far, props }]` (`wakeAtPeople: 0` = there from the start; `props` are copied onto each one), `people: [{ type }]`, `escape: { type }`, `loot: { supplyHuts, bumps, radio, stock }` (`radio: false` removes the Radio button; the flow sets it from the batteries, and sets `stock`, what you carry in, from the save), `grabHurt` (health a grab costs; 34 if left out: the knob used to set how forgiving a level is), `terrainOpts`, `tuning: { CURVE | TUNE | PACE | LURK | FIGHT | PULL: { field: value } }` (laid over the shipped values for that level only and put back for the next).
```js
export const LEVEL_2 = {
  id: 'level-2', name: 'The weather station', zone: 'glacier', mapSize: [3600, 4800], terrain: 'pines',
  monsters: [{ type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1200 }],
  people: [{ type: 'sci' }, { type: 'medic' }],
  escape: { type: 'helicopter' },
  loot: { supplyHuts: 10, bumps: 30 },
  tuning: { LURK: { near: 260 } }
};
```
For the map and camp it also carries `overworld`, `briefing` and names on its people (see "Outside a mission"). `CURVE` tables have five entries and are read at `found / total x 4` (`curveAt`), so a level with 3 to 6 people uses the whole curve. Every way out is placed with `exitPlace`, which works on a map of any size.

### `startMission(levelDef, opts)` (`level.js`, also `__test.startMission`)
Lays the level out and plays it; returns a promise of the result when the mission ends:
`{ levelId, outcome: 'escaped' | 'died' | 'froze' | 'quit', method, time, saved, taken, lost, people, stock, restart? }` (`stock`: the boosts, noisemakers and sticks held at the end). `method` is the escape's id or `'radio'` when `outcome` is `'escaped'`; `time` is seconds of mission time; `saved` is the type ids of everyone with you when you got out, `taken` the type ids dragged away this mission (for every outcome; `lost` is the same list under its old name), `people` is `[{ id, type, status: 'saved' | 'taken' | 'left' }]` for the people out there this attempt. A level may carry `attempt: { away, cocoons, noVehicle, forFun }` (who is out there this time; `meta/progress.js` `attemptFor` makes it from the save). `'quit'` is what a mission resolves with when it is left from the pause menu (`restart: true` for Restart) or another is started over it.
`opts`: `{ showResult: false }` leaves the built-in result screen (`#over`) hidden so the caller shows its own; `{ drop: false }` skips the parachute. `prepareMission(def)` lays a level out without starting it (behind the title screen); `setNextLevel(def)` picks what Start and "go again" play; `missionResult()` is the promise of the mission in progress.

### Rules for adding things
- New people: `party/people/`. New monsters: `monsters/<id>.js`. New escapes: `escapes/<id>.js` (build on `escapes/common.js`). New terrain: `world/terrain/<id>.js`. New levels: `levels/`, then add to `LEVELS`. Anything outside a mission goes in `src/meta/` and talks to the game only through `startMission`, `prepareMission`, `setNextLevel`, `setFlowHooks`, `setQuitHandler` and the result.
- A new field on `G` goes in `core/state.js` with a comment, and is reset in `level.js` `reset()` (or in a `resetX()` it calls, like `resetLosses()` and `resetRadio()`).
- Don't rename or change the meaning of an existing export, a field on `G`, or a registry field; add a new one.
- A new monster should use `catchWho(m, r)` and `grab(m, who)` and chase `m.prey` when it is set, or decoys and the radio won't work on it.
- Known loose ends: the leviathan still reads `G.lure` and `G.fix` directly in places rather than through `monsters/noise.js`; `G.medicCd` / `G.mechCd` are fixed fields on `G` (a new person with a `recharge` needs its own field there); `G.pad` and `G.fix` keep their helicopter-era names for every escape; noisemakers do nothing to the tracker (except that one frees a person it holds).
- All three builds must pass: `npm run build`, `npm run build:pwa`, `npm run build:demo` (the demo build swaps `src/run.js` for `src/run-demo.js` and is what test artifacts are made from; `dist-demo/` is never committed). `node ../f12-games/tools/check-sdk.mjs .` must report nothing missing.

### Test hooks
`window.__G` (state), `__T` (`TUNE`), `__C` (`CURVE`), `__P` (`PACE`), `__L` (`LURK`), `__F` (`FIGHT`), `__PULL`, `__ui` (controls) and `__test`:
- Running: `autoDismiss = true` (cards don't stop the game), `speed` (steps a frame), `setMove(fn)` (drive the player: return `[x, y, pace]` or null), `startMission(level, opts)`, `LEVELS`, `result()`.
- In the mission that is running (these don't restart it, so they are safe in a mission started from the map): `addPeople(ids?)` puts people in the party as if found (everyone alive if no ids), `atExit(hp, far)` stands everyone at the way out with the monsters `far` away, `win()` plays the ending.
- These restart the mission (so the map sees a quit): `startWith(ids)`, `toPad(hp, far)` (level 1 only), `toExit(hp, far)`.
- Things: `boost()`, `throwLure()`, `grab()`, `digNext(kind)`, `seize(id, i)`, `tail()`, `catchWho(i, r)`, `decoy(id)`, `hitMini()`, `askRadio()`, `startRadio()`, `away()`, `cocoons()`, `freeCocoon(id)`, `cocoonPicture(id, stage)`, `pickPoint(from)`, `pickOk(x, y, ice)`, `radioConsts`, `wakeAt()`, `message()`, `messages()`, `dismiss()`, `trackerArrows()`, `curve()`, `consts`, `lossConsts`.
- `__test.meta`: `save()`, `wipe()`, `persist()`, `setLevels(list)`, `fake(fn)` (`fn(levelDef)` returns a result instead of playing; `fake(null)` goes back to real missions), `play(id)`, `openMap()`, `openBase()`, `openBriefing(id)`, `status()`, `attempt(id)`, `bonuses()`, `open()`, `mapState()`, `lastChange()`.

## Outside a mission: map, briefing, camp, saving (`src/meta/`)
The flow is warning → main menu → map → briefing → mission → result → map. A first-time player goes menu → the first level's briefing. While one of these screens is up `G.mode` is `'meta'`; the screens build their own DOM (nothing of theirs is in `index.html`) and their styles are `src/meta/meta.css`.

| File | What's in it |
|---|---|
| `meta/flow.js` | `initMeta()` (called from `main.js`), `openMap`, `openBase`, `openBriefing`, `play(level)`; keys while a screen is up; `__test.meta` |
| `meta/save.js` | the save: one versioned blob under the `saga` key of `run.js`'s `store` (`SAVE_VERSION` 2, `migrate`, `savedIn`, `takenIn`) |
| `meta/progress.js` | the rules: `lockOf` / `isOpen`, `statusOf`, `stateOf`, `attemptFor`, `bank(levels, level, result)`, `bonusesNow`, `peopleOf`, `relativeOf`, `idsFrom`, `ZONE_NAMES` |
| `meta/overworld.js` | the mountain map (`NODE_GAP`, `WALK_TIME`) |
| `meta/briefing.js` | the card before a level |
| `meta/base.js` | the camp |
| `meta/result.js` | the result screen and the reunion cards |
| `meta/sprites.js` | `sprite(type)` / `portrait(type, px)`: a person drawn by the game's own `look`, copied off the game canvas |

**What it reads from a level** (`levels/<id>.js`, listed in `LEVELS` in `levels/index.js`): `id`, `name`, `overworld: { order, zone, needs }` (place on the path, zone it's drawn in, people you must have saved in all before it opens; `zone` falls back to the level's `zone`), `briefing: { text }`, `escape.type` (its `ESCAPES` entry's `name` and `requires`), and `people: [{ id, type, name, kind: 'useful' | 'rescue', family, relation, harder }]`. `id` is unique in the whole game; `family` is the id of a relative on any level (either one may name the other); `relation` ("daughter") and `harder` (one line) are optional. A zone id not in `ZONE_NAMES` shows capitalised.
**What it reads from a kind of person** (`PEOPLE`): `name`, `the`, `look`, `benefit: { text, apply(run, count) }`, and optionally `harder` (one line shown on the briefing; a kind with `speed < 1` gets "slows the whole group down").
**Benefits.** `play()` hands the game a copy of the level with `bonuses: [{ type, count }]` (one per kind with a `benefit` that has someone saved), `attempt` (who is out there this time) and `loot.radio` (always true). `reset()` in `level.js` builds `G.bonus = { speed, fixTime, medicEvery, lures, boosts, shows }` and calls each `benefit.apply(G.bonus, count)`. Where they bite: `speed` in `walkSpeed` (`party/player.js`), `fixTime` on `G.fix.total` and `lures` / `boosts` in `reset()`, `medicEvery` in `medicBurst`, `shows` in `partyShows` (`party/train.js`). A new benefit that needs another lever: add a field to `G.bonus` (in `core/state.js` and `reset()`) and read it where it applies.
**Rules** (`progress.js`): a level is open when you've got out of the one before it at least once and have saved `needs` people in all. A result is banked only when `outcome` is `'escaped'`: its `saved` ids (person ids, or kinds, which stand for everyone of that kind on the level) are added to the level's record, and a replay can only add people. Everyone on a level saved = complete. A result's `taken` ids are added to the level's `taken` list whatever the outcome and leave it only when that person is saved. `'quit'` goes back to the map (or straight into the level again with `restart: true`); `'died'` and `'froze'` bank nothing. A family whose two members are both saved gets a reunion card once.
**Wiping the save:** Settings > Saved game > Wipe save (`wipeSave()` in `meta/save.js`; the button is in `core/settings.js`). Saving in the middle of a mission is not built: leave and that run is gone.
**Hooks in shared files:** `setFlowHooks({ start, again })` in `level.js` (what Start on the title and "go again" do), `setQuitHandler` (what the pause menu's Restart and Quit do), `G.bonus`, the `benefit` on the four kinds of people, and `LEVELS` now imports one file per level.
**Family wording:** `relation` describes the person who carries it ("Tomas has their son Milo back"); the reunion card puts that person second whichever of the two names the other.

### The main menu (`src/meta/menu.js`, `menu.css`, `menu-art.jpg`, markup in `index.html` `#title`)
What you see after the warning, and it looks like the game card: the key art fills the top of the screen (the left side in landscape), fading into a dark panel with "SOMETHING / UNDER THE SNOW" as real text and the buttons.
- **Buttons:** with no game started (`save().played` false) one button, **Start**, which goes to level 1's briefing. Once a mission has been started it reads **Continue** (to the map) and a second button, **Restart**, appears. Restart asks first on its own card (`#startOver`: "No, keep my game" is the default and has the focus; Esc is No); Yes calls `wipeSave()` (people and levels go; joystick, layout and sound stay) and goes to level 1's briefing. `ask()` can't be used here because message cards only open during a mission.
- **Links:** How to play (`#how`, the old title-screen briefing and tips, updated for the full game; it scrolls and has a Close button) and Settings.
- **Keys:** Enter / Space press the focused button (Start / Continue when nothing has the focus), arrows move between buttons, Esc closes a card.
- **The picture** is `src/meta/menu-art.jpg`: `art/card-key-art.png` saved as a 1024x1024 JPEG (quality 84, 163 KB; no generation). `menu.js` imports it, so every build gets a fingerprinted copy in `assets/` with a relative address (the F12 build precaches it for offline; the demo build carries it as its own file). It is requested at load, while the warning is up, and fades in; the panel behind is dark until then. Framing is `object-position` in `menu.css` (checked at 390x780, 390x640, 360x560, 320x480 and 780x390, and under the F12 bar).
- **Nothing runs behind it:** `core/loop.js` treats `G.mode === 'title'` as stopped, so the game neither steps nor redraws under the menu (about 16.7 ms a frame at 4x CPU slowdown, which is idle).
- `paintMenu()` sets the buttons from the save; it runs whenever the menu comes up and when Settings closes (its Wipe save changes them). `#start` and `#settingsLink` kept their ids, so `core/input.js` and `core/settings.js` are unchanged. Tests: `__ui.menuPanel()` (`'how'`, `'startOver'` or null), `__ui.paintMenu()`. `core/settings.js` now adds to `window.__ui` instead of replacing it.

### The warning screen (`src/meta/warning.js`, `warning.css`, markup in `index.html`)
The first thing on every load, before the main menu: a yellow panel on black-and-yellow diagonal hazard stripes with a warning triangle, "WARNING", three lines (the game is hard and takes patience; you're not alone if you don't beat the first level all the way the first time; any level can be replayed) and an "I'm ready" button (Enter and Space also dismiss it). Its markup is in `index.html` so it shows from the first paint. While it is up `core/loop.js` stops the game (`warningOpen()`), every key and press is swallowed so the dismissing press can't also press Start, and presses in the first `GUARD_MS` (350 ms) are ignored. Tests: anything started through `__test` closes it first; `__ui.warningOpen()` and `__ui.skipWarning()` are for testing the screen itself.

## Controls standard (fixed joystick, layout editing, pause menu)
The user wants this to be standard across the F12 games. It was built here first; copy `src/core/layout.js`, `src/core/settings.js` and `src/controls.css` to bring it to another game.

**Where the standard came from.** Only Lumen had any of it (`lumen/src/main.js`, "screen layout": `HUD_EL`, `placeHud`, `openEdit`; its notes say it follows Stillness of Giants). The layout editor here is the same in every way that shows: Settings has a "Screen layout" block with an **Edit layout** button and a **Reset to default** link; in the editor every control gets a dashed outline, a tap selects one (its name shows in the panel), a drag moves it, a pinch or the **Size** slider resizes it (60% to 180%, steps of 5), the **Opacity** slider fades it (25% to 100%), and the panel has **Reset**, **Cancel**, **Done** and a ⇅ button that moves the panel out of the way. No game had a fixed joystick, a pause menu of this shape or a left-handed switch, so the first two are new here and the third was left out (the editor does that job).

**What's saved** (through `store` in `run.js`, so RUN, F12 and the demo all keep it):
- `hud`: `{ tall: {...}, wide: {...} }`, one layout for portrait and one for landscape, as in Lumen. Each piece keeps `x`, `y` (its centre as a fraction of the screen), `s` (size) and `a` (opacity), all optional; a piece nobody has touched has no entry and stays where the stylesheet puts it.
- `stick`: `'fixed'` (default) or `'float'`, and `stickChosen`: true once the player has picked a mode in Settings. **Fixed is the default** (the owner's call, 2026-12-21). `initSettings()` only honours a saved `'float'` when `stickChosen` is set, so saves from before the change (which could only hold `'float'` as the old default or an unflagged pick) move to Fixed once; a Floating choice made since then sticks.
- `muted`: unchanged, owned by `core/audio.js`; the Sound tabs in Settings press the mute button.

**Joystick (`opts.stick`, Settings > Joystick: Fixed / Floating; Fixed is the default).** Floating is the old behaviour: wherever you touch becomes the stick (drawn on the canvas by `drawStickUI`). Fixed is a control that stays put (`#stick`, bottom left by default; above the buttons on phones narrower than 340px): an outer ring for a full walk and the dashed inner ring for the quiet zone, drawn by the page so the layout editor can move it. Only a touch within `STICK_REACH` (1.3) stick-radii of its centre takes hold of it; touches elsewhere do nothing (they still skip the parachute or the ending). Pace works the same in both: the push is measured in stick units (`inp.k` undoes the layout's scaling), so a bigger stick has a bigger quiet ring.

**Layout editor (`core/layout.js`).** `PIECES` maps a piece id to `[element id, name]`: `stick`, `boost`, `throw`, `radio` (the Radio button), `bars` (`#hudBars`), `icons` (`#hudBtns`: sound and pause), `party`, `fix` (`#fixbar`). Positions are clamped so the whole piece stays on the screen and clear of the safe-area insets (`keepOn`, read from `#safeProbe`), and the thumb controls can't go into the top `TOP_KEEP` (96) pixels where the bars live. Opacity is applied with `filter: opacity()` so it stacks with a button's own dimmed state. The game stands still while the editor is open.

**Pause menu (`#pause`, `openPause`).** The ❚❚ button beside the sound button, or Esc / P: Resume, Restart mission, Settings, Quit to map. It stops the game the way a message card does (`uiOpen()` is checked in `core/loop.js`; sound is suspended). The pause button is disabled while a message card is open, and a card that arrives while the menu is open sits on top of it; dismissing it leaves the game paused. Restart and Quit go through `quitMission(restart)` in `level.js`: the mission resolves `{ outcome: 'quit', restart: true }` for Restart and `{ outcome: 'quit' }` for Quit. The map takes these over with `setQuitHandler` (`meta/flow.js`): Restart plays the level again through the flow and Quit opens the map.

**Settings (`#settings`, `openSettings('title' | 'pause')`).** Joystick, Screen layout, Sound, Saved game (Wipe save). Reached from the Settings link on the main menu and from the pause menu; Done goes back to wherever it was opened from.

**Tests.** `window.__ui`: `opts`, `uiOpen()`, `openPause()`, `closePause()`, `openSettings(from)`, `setStick(mode)`, `stickGeom()`, `state()`. Bots (`__test.setMove`) bypass the stick in either mode.

## Supplies are kept from level to level (2026-12-21, the owner's call)
- **The stock:** `save().stock = { boosts, lures, sticks }` (`meta/save.js`, `START_STOCK`). A new game (first launch, the menu's Restart, Wipe save) has 10 speed boosts and 10 noisemakers. A save from before this has no `stock` and gets 10 and 10 once (`migrate` lays the save over `blank()`).
- **In:** `meta/flow.js` `play()` hands the game `loot.stock`; `reset()` in `level.js` starts the mission with it (a mission started without the map, as tests and bots do, gets `START_BOOSTS` / `START_LURES`, 10 each). Levels no longer have `loot.startLures` / `startBoosts`. Camp benefits that add items (`G.bonus.lures`, `G.bonus.boosts`: the locksmith's noisemaker) are added on top at the start of every mission, so they are a small gift each mission that you keep if you get out.
- **Out:** a mission's result carries `stock` (what you held at the end). `bank()` in `meta/progress.js` saves it only when `outcome` is `'escaped'` (the level's way out or the radio). Dying, freezing, quitting and Restart leave the stock as it was when you went in, so a failed try never costs supplies. Health and warmth are fresh every mission.
- **No limit** on boosts, noisemakers or sticks. `MAX_LURES`, `MAX_BOOSTS`, `MAX_STICKS` and `LOCK_CARRY` are still exported (other files import them) but are `Infinity`. `pickLoot` no longer rules anything out: with fewer than `SHORT_OF` (4) of something it is twice as likely to come up. The locksmith always adds one of whichever you have fewer of.
- **Shown:** the map's top line ("Boosts 7 · Noisemakers 9"), the briefing ("Carrying: ..."), and the result ("You came out carrying: ..." or "Your supplies are back to what you went in with: ..."). `carrying(stock)` in `meta/ui.js` writes it. The Boost and Throw buttons were checked with three-digit counts.
- **Fixed on the way:** holding a stick gave the Throw button the class `stick`, which is also the fixed joystick's class, so the button jumped onto the joystick. The button's class is now `twig`.

## Buildings are solid to monsters (`monsters/walls.js`, 2026-12-21)
The owner asked for this: a monster can't go under a house, and one that runs into a house gets dizzy.
- **What is solid:** every hut footprint (`HUT_W` x `HUT_D`: people's huts, supply huts, fishing huts on the lake) and whatever the way out returns from its optional `solid()` (`{ x, y, hw, hd, top }`; only the garage has one, a strip just behind its door so a monster going for the job can still sit at the door). The helipad and the buried truck are open ground. The footprint is grown by the monster's `headR` (leviathan 18, tracker 12), so its body, which follows its head's path, stays out too.
- **How:** `updateMonsters()` calls `keepOut(m, ox, oy, dt)` after each monster's own update, so a new kind of monster needs no code for it. A monster that is put or spawned inside is pushed out, and the spots it prowls to (`m.wp`, `m.lost`) are moved out. Only in `G.mode === 'play'` (endings move monsters by script).
- **Bonk:** if it hits a wall squarely (`BONK.square`) at `BONK.fast` or more while its kind's `rams(m)` is true (leviathan: hunting, charging at a guess, lunging, or after a decoy / radio call; tracker: bursting, after a decoy, or on a trail while you are outdoors), it stops, is knocked back, and sees stars for `BONK.daze` (2.5) seconds: "BONK!", a thud, snow off the roof, three stars circling its head. Its own update doesn't run during that (`seeingStars`); `daze(m)` is called at the bonk, so afterwards it listens (leviathan) or seeks (tracker) as after any daze, facing away from the building. Anyone it was dragging is let go (`dropSeized` in `party/losses.js`, a save with `G.lastSave = 'bonk'`); a monster dragging someone bonks at any speed. `G.bonks` counts them.
- **Going round:** for `BONK.cd` (5) seconds after a bonk, and whenever it is slow or not after anything (wandering, listening, going for the job or a noisemaker), it slides along the wall to a corner instead: it picks a way round (`m.dodge`) and keeps to it.
- **The tracker at a door** still loses the trail there and circles (its `rams` is false while you're indoors); the circle stays outside the footprint.
- **For the player this is a tool:** put a building between you and a hunter and it knocks itself out. Nothing was retuned for it.
- **Bot check (2026-12-21, the usual average-player bot, started with 10 and 10 as a new game is, nothing retuned):** level 1 won 8 of 8 and then 7 of 8 (the eighth was the bot stuck in a hut, an old bot fault), level 3 7 of 8, level 4 7 of 8, against 6 of 12, 5 of 12 and 7 of 12 before. 2 to 16 bonks a mission. Over those 24 missions (about 330,000 steps, checked every step) no monster head or body point was under a building. The game is clearly easier with this and the bigger supplies; the owner asked for both and for no retune.
- Tests: `__test.solids()`, `__test.under()` (monster heads or body points under a footprint; should always be empty), `__test.bonkConsts`.

## How the monsters are drawn (`src/monsters/art/`, 2026-12-21)
The owner asked for the creature in the game to be the creature on the game card, and well animated. No image was generated: each monster is a small **solid model written in code**, turned into pictures from the game's tilted camera.

| File | What's in it |
|---|---|
| `art/mesh3d.js` | a tiny 3D kit: faces, `loft` (a skin over rings), `spike` (teeth), `paint(ctx, faces, { yaw, pitch }, cx, cy, scale, shade)` which sorts and fills the faces as the game's camera sees them, smooth `noise`. Imports nothing from the game |
| `art/model.js` | a monster from its measurements: `headFaces(spec, jaw)` (upper and lower jaw on a hinge, teeth, neck), `finFaces`, `segFaces`, `wholeFaces` (the whole animal laid out: the master) and `shader(spec)` (skin dark on the back and pale underneath, snow and frost where it faces the sky, thin scars) |
| `art/species.js` | the two specs, `LEVIATHAN` and `TRACKER`: sizes and colours only |
| `art/sprites.js` | the picture store: `render` draws large (twice the kept size), softens, shrinks with smoothing and crops; `sprite(key, make, standIn)`, `ask`, `pump` |
| `art/creature-art.js` | `makeArt(cfg, old)`: everything drawn in a mission, for either kind. `held(m)` says who a monster has in its jaws |
| `art/leviathan-art.js`, `art/tracker-art.js` | what each kind shows in each state (`pose`), its fins, its extras (the leviathan's ear frills and breath, the tracker's feelers) |
| `art/index.js` | `initMonsterArt()` (called from `main.js`), `drawDrag(m, victim, t, from, out)`, `monsterPicture(id, px, yaw, jaw)` |

- **It replaces drawing only.** `initMonsterArt()` swaps each kind's `shape`, `drawFlat`, `drawUpright` and `drawCatch` in `MONSTERS` for the new ones and adds `drawDrag`; the old ones are kept on `kind.oldArt` (and still do the flat heave of snow, the grab ring and the shadows in the air). Nothing in `leviathan.js` or `tracker.js` was changed, and no speed, radius or timing. A new kind of monster needs a spec in `species.js`, a `cfg` like the two there, and one line in `initMonsterArt()`.
- **Pictures.** A head is kept for each of `YAWS` (24) facings, pitch in steps of `PITCH_STEP` and jaw opening in steps of `JAW_STEP`; a fin for each facing. They are drawn at 6 pixels to a world unit and kept at `PX` (3). About 410 are asked for when the page loads and made one every `WARM_EVERY` (30) ms while the warning, menu, map and briefing are up; in a mission anything still missing is made one every `PUMP_EVERY` (4) frames. A head not ready yet is stood in for by the plain one for that facing when the pose is close; otherwise it is made on the spot. One picture costs about 3 ms (16 ms with the processor slowed 4x); all of them about 1.3 s, none of it during play if the menus were up for 12 seconds or more.
- **Under the snow** it is still the low caps of snow (`dome` in `leviathan.js`, no shadow), now with cracks along the spine, real fins from the model coming up through the caps (taller the more it is roused, swaying, snow at the foot), a heap of snow pushed ahead when it is fast, and its head breaking the surface through a hole with broken crust round it. How far the head is out (`e`), its pitch and its jaws are eased every frame toward what `pose(m)` asks, so states blend. Leviathan: lurking = nothing shows; hunting = back and fins; charging = head half out; listening = head raised, ear frills open and swinging, breath; rearing for a lunge = head up, jaws opening; bonked = head out, slack, lolling under the stars. Tracker: its long snout is always out, feelers sweeping; twin rows of low fins.
- **Out of the snow.** The lunge / burst: the head in the air (nose up, tipping over, jaws wide then snapping) and the body behind it as one solid tube built fresh each frame from the body's points (`airBody`, about a hundred faces, only during the leap), fins on top, a hole where it left the snow, snow thrown up as it leaves and lands, then the head going back in. The catch that ends a run (`drawCatch`): the head comes straight up with its hinge under your feet, jaws either side of you, snaps shut and sinks. Someone held or dragged away (`drawDrag`, from `held(m)`: `G.seize` and `G.haul` in `party/losses.js`): only the head, up out of the snow with them in its jaws, facing back the way it pulls, sinking as it goes under.
- **Cost.** Drawing a frame costs the same as before with one leviathan hunting and with two leviathans and the tracker hunting (within the noise of the measurement, at 4x slowdown); about 6 ms more at 4x during the third of a second of a leap.
- **Tests.** `kind.art.sprites` (`stats`, `waiting()`, `pump`), `kind.art.master(px, yaw, jaw)` and `headPicture` (big pictures as canvases), `kind.oldArt` (put the old drawing back to compare).
- **Weak spots.** The airborne body is faceted (flat-shaded pieces); close up the pictures show small flat patches; the victim in a drag is drawn in front of the jaws, not between them; the big master picture is not used on any screen yet (`monsterPicture` is there for the briefing).

## Losing people, doing the job yourself, and the radio
Three things that sit on top of the mission. The code is in `party/losses.js`, `escapes/minigame.js` and `escapes/radio.js`; the tuning constants are at the top of each.

### Followers can be taken (`party/losses.js`)
- **Who:** `catchWho(m, radius)` answers who a monster's head catches this frame: you first (as before); then a decoy it was after; then the LAST person in the line (`tail()`), but only while the monster `isChasing` (hunting, or rearing for a lunge), never while it's charging at a guess after you've gone quiet. So stopping still protects everyone. After one seizure the line is left alone for `SEIZE_GAP` (70) seconds. The leviathan calls it where it used to test only you, and `grab(b, who)` in `party/player.js` sends a follower to `seize(b, f)`.
- **The cue:** when a chasing monster is within `MARK_R` of the last person and nearer them than you, they're marked (`G.mark`): a red ring on the snow, a "!" over their head, an "IT'S ON THE MEDIC!" pop and a beep. A decoy is marked when one is `DECOY_MARK` behind them.
- **Seized:** it holds them (`G.seize = { f, b, t }`, `f.seized`, `b.fed`) and drags them away from you for `SEIZE_TIME` (3) seconds, with a countdown over their head and their slot flashing. A card explains how to save them the first time in a run.
- **Saving them:** a noisemaker, stick or squirrel within its hearing, or a speed boost (yours or the medic's burst) with you within `SAVE_R` of its head. It lets go, is dazed, nobody can be grabbed for `SAFE_TIME`, and they rejoin the line. The mechanic's own noisemaker counts, so he can save someone by himself.
- **Taken:** at the end of the window (`taken()`): a pool of blood that stays for the mission (`G.blood`), they leave `G.party` (their skill stops), their id goes in `G.lost` (the old name: it means taken this mission), their slot turns hollow with a dashed red edge (`.party i.taken`). Then the monster drags them along the snow for `HAUL_TIME` (1.9) seconds at `HAUL_SPEED` (135), away from you (`G.haul`, `updateHaul`): they slide on their back behind its head, drawn with their own `look`, leaving a groove with a blood smear (`G.furrows`). It goes under with them (`goUnder`): a modal card says they were dragged away, are alive and can be rescued, and that the monster has gone. No jaws: those are only for your own death at 0 health. A decoy that is seized and not saved goes the same way.
- **The monster that took them is gone for `GONE_TIME` (60) seconds:** it is taken out of `G.beasts` into `G.away` (so it has no marker, makes no noise, hears nothing and can't stop a job), a small line under the bars counts down (`drawAwayCue`), `BACK_CUE` (5) seconds before the end a passing line and a growl say it's coming back, and it comes in from an edge of the map 700 to 1500 from you (`comeBack`), dazed for a moment. Other monsters carry on.
- `allFound()` (`party/train.js`) means everyone out there this attempt who hasn't been taken has been found. You still take health damage yourself exactly as before.

### The mission result
`startMission` resolves with `saved` (ids of everyone with you when you escaped), `taken` (ids dragged away, for every outcome; also as `lost`) and `people: [{ id, type, status: 'saved' | 'taken' | 'left' }]` ('left' = never found, still in a cocoon, or the mission failed). `method` is the escape's id, or `'radio'`.

### Doing the job yourself (`escapes/minigame.js`)
- When an escape's job should start, call `beginJob(job)`: the performer goes to it (`'performer'`), or, if they've been taken, you do it (`'self'`, `job.self`). Keep stepping the job with `runJob()`; it hands over to `runSelfJob()` by itself.
- It's data on the job: `job: { ..., minigame: { kind: 'timing', prompt, hits, zone, speed }, selfHarder }`. `hits` and `zone` describe an expert; you need `hits x selfHarder` clean hits on a target `zone / selfHarder` wide (`selfHarder` defaults to 1.5). With no `minigame` on a job, `DEFAULT_GAME` is used.
- A marker sweeps the bar at the bottom of the screen (`#mini`); tap it, or press Space, with the marker in the green. A clean hit adds `total / need` to the job and is heard from `HIT_HEAR` of the job's range for `HIT_LOUD` seconds; a miss is heard from the full range for `MISS_LOUD` seconds. You must stand within `SELF_REACH` of the job; a monster inside the job's `guard` ring pauses it; working keeps you warm; walking away keeps your progress.
- **Decoys:** while you're on the job the party slots are buttons (`#party.pick`). Tap one to send that person out (`toggleDecoy(id)`): they run a loop `DECOY_OUT` from the job, every monster within `DECOY_HEAR` goes for them (`b.prey`), and one that catches them seizes them like anyone else. Tap again to call them back.
- The helicopter also has `needsAlive: ['pilot']`: with the pilot taken nobody can fly it, a card says so, and the radio is the only way out. The truck and the garage have no `needsAlive`: you can dig, drive and force a door yourself.

### The radio (`escapes/radio.js`; rebuilt 2026-12-21 to the owner's rules)
- The Radio button (`#radio`, after the party slots, a piece in the layout editor) is there on every mission: there are no batteries. It asks first (`ask()`); once called it can't be called off and the button goes away.
- **The extraction point:** `pickPoint(player)` picks a spot `PICK_MIN` to `PICK_MAX` (2500 to 3500 world units: 250 to 350 m on the tracker) away in a random direction, on ground `pickOk` accepts: `PICK_EDGE` (220) inside the map, not in or just behind a building, not within 260 of the way out, not on a cocoon, never thin ice, and on a lake the shore or a drift before bare ice. Directions are retried; only if nothing fits does it shrink to just over 250 m, and below that only on a map with no such place.
- **Marked** by a dashed orange landing ring (`PICK_R` 62) with an H, a burning flare and a column of smoke (drawn in code), and a tracker arrow of its own (orange, a small helicopter, the distance). The `#radiobar` reads "Pickup in 0:42 · 210m".
- **The count** is always `RADIO_TIME` (60) seconds from the call, for any party, and runs wherever you are. Going indoors stops neither the count nor the signal. Every monster has `b.prey = G.player` (`preyBy: 'radio'`, `RADIO_EDGE` faster, `RADIO_TURN` sharper) the whole time; with you indoors they don't ram the building (their `rams` is false for that) but slide round its walls. A noisemaker still pulls a leviathan off you.
- **Pickup** needs the count at zero AND you in the ring. Early: the bar says "hold out here" and you wait. Late: the helicopter comes in and hovers over the point with its ladder down (`G.radio.heli`), the bar turns green and reads "Helicopter waiting", and it waits for ever (no fail timer: being late just means more time hunted). Then `startRadioEnding` at the point: everyone with you climbs the ladder, the mission ends `outcome: 'escaped'`, `method: 'radio'`. Followers taken during the call are taken as usual; dying or freezing first fails the mission.

### For other monsters and escapes
- A new monster: use `catchWho(m, r)` and `grab(m, who)` to be able to take followers, and chase `m.prey` (`{ x, y }`, with `m.preyEdge` / `m.preyTurn` multipliers) when it's set to fall for decoys and the radio.
- A new escape: put `minigame` data on its job, call `beginJob(job)` to start it, and add `needsAlive` if someone can't be done without.
- Test hooks: `__test.seize(id, i)`, `tail()`, `catchWho(i, r)`, `decoy(id)`, `hitMini()`, `askRadio()`, `startRadio()`, `lossConsts`.

## The truck, the garage and their people
- `escapes/common.js`: what the ways out share. `exitPlace(start, spread, edge)` puts one near the far end of a map of any size (the helicopter uses it too); `exitUpdate(dt, {startText, pauseText, doneText, onStart, onTick, onDone, step, inPlace})` is the arrive / start the job / run it / leave loop; `beginEnding`, `boardAll(dt, door)`, `snapNearest(x, y, tx, ty)`, `drawExitRings`, `exitMarker(letter)`. A new escape should use these and only write what's its own.
- `escapes/truck.js` (`truck`, needs the driver): one job in two parts on one bar, `TRUCK_DIG` seconds of digging then `TRUCK_START` of starting. The label changes when the part does. While starting, the engine coughs and dies at `TRUCK_COUGHS` seconds in: each cough is heard `TRUCK_COUGH_HEAR` times farther for `COUGH_TIME` seconds (`job.hear` is raised and put back). The drift over the truck sinks as it's dug (`dug()`). Ending: everyone in at the cab, lights, it drives off left and down the slope, the nearest monster snaps at the tailgate.
- `escapes/garage.js` (`garage`, needs the locksmith): `GARAGE_TIME` seconds forcing the roller door, which bends up from the corner he's working on (`forced()`). Ending: everyone runs in, then one snowmobile per two people comes out (`sledCount`, `sledAt`) and rides off; the nearest monster comes up behind and misses. The ride-out isn't steered.
- Each escape's `job.minigame` (`{ kind: 'timing', prompt, hits, zone, speed }`) is what you play when its expert has been taken; `exitUpdate` starts the job with `beginJob`, so that works for any escape built on it. Optional `selfText` is the card shown then.
- An escape also sets `tag` (the letter a monster going for it wears) and `readyText` (the HUD line once the job is done).
- An escape may set `goText`, the card shown once everyone is found (`party/train.js` falls back to the helipad wording).
- People: `driver` (a grab costs `DRIVER_BRACE` of its usual health while you're moving), `lock` (one extra noisemaker or boost with every chest opened, whichever you have fewer of, up to `LOCK_CARRY`), `neighbor` (no skill; for a `kind: 'rescue'` person). The driver and locksmith have a `benefit` for the camp (on `G.bonus`: `fixTime` and `lures`).

## Taken, cocoons, replays and the radio (2026-12-21, the owner's rules)
**What the save keeps per level** (`meta/save.js`, version 2): `saved` (banked at camp), `taken` (dragged away on any attempt, whatever its outcome, until that person is got out), `tries`, `escapes`, `bestTime`. Everyone else is waiting. `stateOf(lv, q)` is `'saved' | 'taken' | 'waiting'`. A version 1 save loses its `batteries`, and any level record's `lost` list becomes `taken` (version 1 never stored who was lost, so in practice old saves just gain empty `taken` lists).

**What an attempt looks like** (`attemptFor(levels, lv)` in `meta/progress.js`, handed to the game as the level's `attempt`, read by `applyLevel` in `level.js`):
- `away`: types already saved. They are not out there: not in `G.roles`, no slot, no hut, no camp skill in the line (their camp benefit still applies).
- `cocoons`: types taken before. In `G.roles`, but in a cocoon, not a hut (`world/map.js` skips their hut, `placeCocoons` runs after the terrain).
- `noVehicle`: the level has been got out of at least once (its way out or the radio), so `G.escape` is `ESCAPES.gone` (`escapes/gone.js`): the empty helipad, the pit and ruts where the truck was, or the open empty garage; no job, no last fight, no way-out arrow. When everyone out there is with you a card says to radio for pickup. A level never got out of keeps its vehicle, with taken people in cocoons, and plays as a first attempt (its job needs its expert as before; you can also radio out at any time with whoever you have).
- `forFun`: everyone here is saved. Decision: it then plays exactly like a first visit (everyone in huts, the vehicle back) and banks nobody; the briefing says so.
- **Because `G.roles` is only the people out there,** the party slots, `allFound()`, "Still missing", the difficulty curve (`curvePos` = found / out there x 4) and lunges (`lungeFrom`) all follow by themselves. Wake-ups scale: `wakeAt(entry)` in `monsters/index.js` is `wakeAtPeople x out there / the level's people`, rounded, at least 1 (level 1's second leviathan wakes at 1 of 1, 2 of 2, 2 of 3, 3 of 4).
- **Banking:** an escape banks whoever is with you; the level is complete when everyone has been saved across attempts (that still triggers reunions). Someone freed from a cocoon and taken again before you get out is still taken. Someone freed and then left behind by a failed mission is still taken.

**Cocoons (`world/cocoons.js`, `G.cocoons`, `G.cocoon`).**
- **Where:** at least 1100 from where you land and 800 from the way out, clear of every building, 700 from a person's hut, never on bare or thin ice (shore or a drift on lake levels); trees, rocks and bumps are cleared from the hollow and from in front of it.
- **Look:** drawn in code large on a master canvas (`MASTER` 8x), shrunk with smoothing to `SHARP` 3x and cached per person and stage: a pale egg of packed snow wound with ice strands, frost grains, a few old blood flecks, standing in a churned hollow with two drag furrows leading in; the person (their own `look`, through `meta/sprites.js`) shows faintly through it and more clearly at each of `COCOON_STAGES` (5) crack stages; it breathes slowly. Unsettling, not gory.
- **Tracker:** an arrow in the person's colour and letter with a small cracked-egg badge (`cocoon: true` in `trackerArrows()`).
- **Freeing:** stand within `COCOON_R` (24) with the stick let go, like a dig bump. `COCOON_TIME` (15) seconds IN ALL: `c.t` is kept when you step off, for the rest of that mission (not between missions: a new attempt starts a fresh cocoon). A ring of 15 segments fills, each second cracks (sound, chips, a shake). It is heard like digging (`G.digging`, `DIG_HEAR` 70) and standing costs warmth as usual (9 a second: about 8 seconds of work from full warmth before the freezing warning). A card explains it the first time you come within `COCOON_HINT`. At 15 they break out (`joinParty` in `party/train.js`, shared with huts): a card with their skill, they join the line, monsters that wake on a head count wake.
- Tests: `__test.cocoons()`, `freeCocoon(id)`, `cocoonPicture(id, stage)`.

**Screens:** the briefing tags each person "Saved: at camp", "Taken: in a cocoon" or "Waiting to be found", says who you are going back for, and for a `noVehicle` attempt reads "The helicopter has gone. Radio for pickup when you have them." (`goneText` on each escape). The map shows saved/total and "1 taken"; the result lists "Dragged away this time"; the camp says where a taken person is. Nothing mentions batteries.

**Bot check (2026-12-21, level 1, batches of 8 to 10, so good to about ±15 points).** The usual average-player bot plus: it camps on a cocoon, steps off when a monster is within 110 (170 if it is hunting) or its warmth is under 30 and walks itself warm, radios when it has everyone, then runs for the flare throwing a noisemaker whenever a monster is within 230 and boosting at 110, and circles the point if it is early. Nothing was retuned.
| What | Supplies | Result |
|---|---|---|
| First play, helicopter | 10 boosts, 10 noisemakers | won 7 of 8 (the eighth was the bot stuck in a hut, an old bot fault); 0.9 seizures a mission, nobody taken |
| Replay, one person in a cocoon, radio out with that one follower | 10 and 10 | won 10 of 10, follower out in all 10; 80 to 160 seconds at the cocoon for the 15 seconds of work (it stops often for monsters and the cold); the radio run used about 7 noisemakers |
| Same | 2 and 2 | you got out 8 of 8, but the follower was dragged away on the way to the flare in 5 of them (so only 3 of 8 rescued anyone), ending on 4 to 52 health |
| First play, all four found, radio instead of the helicopter fight | 10 and 10 | won 8 of 8, all four out, in 2:44 to 3:44 |
| Same | 2 and 2 | won 3 of 8 |
- **What that says:** with a stock of noisemakers the radio run is safe, and quicker and easier than the helicopter fight (a noisemaker pulls a leviathan off a radio call like any other time). With few supplies it is hard and usually costs the follower. If the radio should be harder for a well-stocked player, the lever is to make noisemakers weaker during a call (a shorter pull, or `prey` beating `G.lure` in `monsters/leviathan.js`), not the 60 seconds.
- The extraction point was checked over 60 calls on each of the five maps (from random places, a third against an edge or in a corner, a third from bare ice on the lake levels): always 250 to 350 m, always on ground `pickOk` accepts, never on ice when shore was to be had.

## Zone 2: the Frozen Lake
- **Terrain (`world/terrain/`):** `TERRAINS` (`registry.js`, imports nothing) holds one entry per `terrain` id with optional `layout(start, opts)`, `update(dt)`, `drawFlat()`, `drawUpright(put)`; `index.js` calls them from `makeMap()`, `update` (right after `updateSteps`) and both draw passes. A level's `terrainOpts` overrides the terrain's numbers. A level with an unknown or missing terrain plays as before.
- **`lake` (`world/terrain/lake.js`, `LAKE`, state in `G.lake`):** a band of ice across the middle of the map with snowy shores. On bare ice: no footprints, warmth drops `chill` (1.5) a second faster, no dig bumps, almost no trees, and a leviathan under it moves at `iceSlow` (0.85) of its speed, so you can out-walk it out there until the cold drives you off. Snow drifts on the ice (one under every building there) count as snow. Supply huts on the ice are fishing huts. Thin-ice patches crack when walked on, not when crept over: `crackTime` (0.9s) at full loudness plus `crackHear` (520) of extra hearing distance. Helpers: `onIce`, `onDrift`, `bareIce`, `thinAt`.
- **`G.noiseBoost`:** extra hearing distance for this frame, added in `hearRange` and set back to 0 by `terrainUpdate` each step. Thin ice and the Panicker use it.
- **Tracker (`monsters/tracker.js`, `TR`):** follows `G.prints`, not sound. `seek` (prowls, smells prints within `sense`) → `trail` (1.3x your walk on prints under `fresh` seconds old, 0.85x on older ones) → `burst` when within `reach` (rears for `wind`, stops turning `lock` before the leap, so a sidestep dodges it) → `dazed`. It never takes the line behind you by itself; it goes for a decoy or a radio call like the leviathan does (`m.prey`). It loses the trail when the next print is more than `gap` away (bare ice, a building's door) or older than `cold`, then circles the spot for `circle` seconds. The prints it is following are drawn red (`drawTrackedPrints`). Its marker is an orange T.
- **People (kind `rescue`):** `child` (party at 0.72 speed unless they're right behind you or the person ahead of them in line is `useful`), `panicker` (bolts and screams for 1.5s when an attacking monster is within 140 of them, at most every 9s), `injured` (party at 0.75 speed until a medic is in the party). The child's and injured's `speed` are getters.
- **Curve:** `CURVE` tables are still five entries; `curveAt` reads them at `found / total x 4`, so a level with 3 to 6 people uses the whole curve and a four-person level gets exactly the old numbers. Lunges start when everyone is found (`lungeFrom()`).

## The mission rules (pines, level 1's numbers)
Written when the game was one mission; still how every mission works, except where a later section says otherwise (people can now be taken, ways out other than the helicopter, the lake).

The mission: you're dropped at the bottom of the map. Find the scientist, the mechanic, the pilot and the medic, each waiting in a building of their own, and lead all four to the helipad at the top. `G.mode` is `title | play | dying | ending | over | won`. A run starts with a parachute drop (see below).

- **Map and camera:** the snowfield is `MAP_W` x `MAP_H` world units (4400 x 5800; a phone shows about 470 x 1500). `cam` is the world point at the screen's top-left and follows you (`aimCamera`); both draw passes translate by it, and things off screen are skipped (`vis` in `draw`). `makeMap()` builds a new map every run: the start, the helipad (`G.pad`), the buildings (`G.huts`) and the trees and rocks (`G.scenery`, landmarks only, no collision).
- **Buildings (`G.huts`):** four `lab` huts hold the team (`role`, `found`), placed at random with minimum distances from the start, the pad and each other; `SUPPLY_HUTS` more (`cabin`, `shed`, `radio`) hold a chest, one of them always near the start. A footprint is `HUT_W` x `HUT_D`; you can only cross the walls at the door in the middle of the front (`canStep`, `DOOR`). While you're inside (`G.inside`): the roof and front wall fade (`h.see`), the leviathan can't hear you and can't grab you, and warmth drops at `INSIDE_LOSS` (half) of the standing rate whether you move or not. The cold is the only clock on staying inside; there is no siege.
- **Chests (`openChest`):** open once when you walk up to them and give one of: health kit (+`KIT_HEAL`), noisemaker, speed boost, hot drink (full warmth), weighted toward what you're short of.
- **The team (`ROLES`, `G.party`, `join`):** walking into a person's hut adds them to the train. They follow the path you walked (`G.path`, `pathBack`), `FOLLOW_GAP` apart (22, kept tight), and only move when you do. Skills work by themselves: scientist = you see a dashed ring on the snow showing how far your noise carries right now, and each leviathan's marker goes grey when it isn't after anything and red when it is; mechanic = throws a noisemaker of his own when one that's after you comes within `MECH_RANGE`, once every `MECH_EVERY` (34) seconds (`mechThrow`; not once he has gone to the helicopter), and fixes the helicopter; pilot = everyone walks 10% faster; medic (white coat, red cross, `figureOf`; he was the military escort until the stun gun was removed) = gives the whole party a speed burst (`medicBurst`: a boost lasting `MEDIC_BURST`, 4 seconds) when a leviathan that is chasing you comes within `MEDIC_RANGE`, once every `MEDIC_EVERY` (25) seconds; he does not heal. The medic and the mechanic each have a recharge bar, over their head (`drawCharge`) and under their party slot in the HUD (`charge(id)`, 1 = ready, which lights up; a "READY" pop shows when it fills).
- **Health (`G.hp`, `grab`):** no more one-hit deaths or extra lives. A grab costs the level's `grabHurt` (`GRAB_HURT`, 34 of 100, if it sets none), tosses the victim clear, dazes the leviathans (`TUNE.grabDaze`) and makes everyone ungrabbable for `SAFE_TIME`. Its health damage is only ever to you (the people behind you are seized instead: see "Losing people"), and only while it is hunting, charging or lunging (one that is wandering or listening can pass right under you). At 0 health the jaws ending plays. Freezing still ends the run.
- **Speed boost (`useBoost`, `G.boosts`, `G.boost`):** the Boost button (where Stun used to be) or F. The whole party moves `BOOST_SPEED` (1.5x) for `BOOST_TIME` (6) seconds, with a yellow ring under everyone counting down and quicker footsteps. It is the only way to outrun a leviathan (with the medic's burst), and it is loud: while it's on you are heard at full loudness plus `HEAR_BOOST`, even if you only nudge the stick. How many you have is carried from level to level with no limit (see "Supplies are kept"); chests give more. There is no stun gun and no stunned state any more.
- **Noisemakers:** as before; how many you have is carried from level to level with no limit (see "Supplies are kept"). Sticks are still thrown first. The bot numbers in the tuning sections below were all measured starting every mission with 2 and 2 and caps of 4; nothing was retuned.
- **Pace, noise and warmth (`PACE`, `G.pace`, `G.loud`, exposed as `__P`):** the stick is pressure-sensitive. `moveDir()` returns `[x, y, pace]`: inside the stick's inner ring (`PACE.stickQuiet` pixels) you creep at up to the quiet pace, and pushing out to `PACE.stickFull` takes you up to a normal walk (`PACE.walk`, 1x `PLAYER_SPEED`; there is no run and no stamina). On a keyboard the arrows walk and Shift creeps. The pace drives noise (`loudness`, none at or below `PACE.quiet`, 0.32), how far you're heard (`hearRange`: `HEAR_MIN` 90 just above quiet, `HEAR_MAX` 340 at a full walk, +`HEAR_PER` per follower, +`HEAR_BOOST` while boosted) and warmth (`warmRate`: standing loses `WARM_LOSS`, the quiet pace holds steady, a walk gains `WARM_GAIN`; `WARM_MAX_GAIN` while boosted). The leviathan is always a little faster than a full walk. **Creeping is always safe from being heard, by design (the user asked for that): it's just very slow.** There is no close-range sense; a lurking leviathan passing under a silent party does nothing. The only loudness cues are the stick's quiet ring and the scientist's noise ring on the snow (the HUD sound meter was removed).
- **The leviathan lurks (`LURK`, exposed as `__L`):** it hears you within `hearRange(G.loud)`. When it loses you it does not leave: it prowls from spot to spot in a ring `LURK.near` to `LURK.far` from you (on the screen or just off it), cutting in close `LURK.close` of the time, and comes straight back if it's ever farther than `LURK.comeBack`. After giving up listening it is deaf for `CURVE.rest` seconds (about 2). It still only grabs while hunting, charging or lunging. It doesn't come looking until `DRIFT_AFTER` seconds into a run. A faint dashed red ring on the snow shows its grab radius when it's close and after you.
- **Freezing warning (`FREEZE_AT`, `#freeze`, `#chill`):** with warmth at 15 or less, big blue words ("You're freezing!" and what to do) show across the screen, the left and right edges pulse blue and a shiver sound plays. Creeping holds your warmth; standing still loses it.
- **Difficulty curve (`CURVE`, indexed by people found, 0 to 4):** it is always a little faster than you in a straight line, so you can't walk away from it: `speed` is 1.10x your normal walking speed with nobody found, rising to 1.25x with all four (`huntSpeed`). The pilot makes you 10% faster (`PILOT_SPEED`) and it only matches 6% of that (`PILOT_EDGE`), so with everyone it is about 1.2x your speed. Early on it is fair because it turns wide (`turn`), reacts slowly (`react`) and guesses badly (`guess`); those tighten a little per person. After it gives up listening it is deaf for `rest` seconds (2.2 down to 1.4), then goes back to lurking near you. The second leviathan wakes when the third person joins (`SECOND_BEAST_AT`) and hunts at the same speed (`SECOND_SPEED`); lunges start only with all four (`LUNGE_FROM`).
- **How the curve was tuned:** `__test.startWith([role ids])` starts a run with part of the team, `__test.speed` runs several steps a frame, `G.grabs` counts grabs. A bot playing like an average person (0.3s reactions, stops when hunted nearby, stuns when it's nearly on them) took about 0.3, 0.0, 0.3, 0.4 and 0.8 grabs a minute at 0 to 4 people (before the retune: 0.0, 0.5, 2.1, 3.6, 3.0), and won 9 of 10 full missions in 2:00 to 3:46, usually losing some health. A bot that only walks and never stops is grabbed about twice a minute from the start (before: almost never at 0 people).
- **Tracker (`drawTracker`):** arrows at the screen edge, drawn in screen pixels after the world: one per person not yet found (their colour and letter), one for the helipad (H, gold once everyone is found), and one per leviathan whenever it's off screen (red "!"; with the scientist it is grey while calm and red while it's after something). Each shows the distance (world units / 10, as metres). Arrows that would overlap slide along the edge. `__test.trackerArrows()` returns what was drawn.
- **Parachute drop (`G.drop`, `startDrop`, `land`, `dropAt`, `drawChute`, `DROP_TIME`):** a run started from Start or Go again opens with you coming down under a red and white parachute for `DROP_TIME` (2.6) seconds, swaying, with your shadow sharpening as you descend; on landing there's a puff of snow and a thump, the canopy collapses and control begins. Until then you can't move, throw or boost, nothing hears you and warmth doesn't drain (`G.started` is still false). A tap or key after half a second skips to the landing. `__test.startWith()` skips the drop.
- **Helipad: the last fight (`G.fix`, `FIGHT` exposed as `__F`, `PULL`, `PAD_GUARD`, `heliSpot`):** reaching the pad without everyone says who is missing. With all four, the mechanic leaves the train, goes to the helicopter and starts fixing by himself (`G.fix.started`, a short on-screen message; there is no Fix button or R key any more). He stays there when you walk away; the other three keep following you. The repair needs `FIX_TIME` (30) seconds in all, shown in the "Helicopter repair" bar, which stays up wherever you are; the tracker's H arrow points back to the pad. Fixing is loud (clanking that fades with distance, sparks): every leviathan within `FIX_HEAR` that isn't deaf or on a noisemaker goes for the pad at `FIGHT.speed` (state `'pad'`, `b.camp`). If it can hear you as well, it goes for you instead when you are nearer to it than the pad is times `PULL.base + PULL.loud x loudness` (0.55 + 0.65), so a walk pulls it from farther than a slow walk and creeping never does. One that has chased you for `FIGHT.chase` (6) seconds of repair time without a catch breaks off and goes back for the fixing, so you have to keep pulling. While any leviathan is inside the dashed ring around the pad (`PAD_GUARD`, 130), the mechanic ducks and the work pauses (`G.fix.paused`, the ring and bar go red, "Repair paused" message); one that has gone for the pad sits on it, fixing or not, until your noise or a noisemaker pulls it off, so standing silently by the pad never finishes the repair. One that then loses you is deaf for `FIGHT.rest` seconds before the fixing draws it back; that trip back is your repair time. Fixing no longer warms you (you aren't the one standing there). At 30 seconds a message says to get back; the take-off ending plays when you step onto the pad (at once if you're already there). On screen, a leviathan going for the pad wears a gold H tag and one after you a red !; off screen its marker is gold when it's going for the pad. `G.fix.pauses` counts pauses. The ending (`startEnding`, `updateEnding`, `G.end`, mode `'ending'`, about 6 seconds, a tap skips it after 1) is unchanged: everyone gets in, the rotor winds up, it lifts off and the nearest leviathan snaps at it and misses.
- **How the pad fight was tuned (bots in the test scratchpad; `__test.toPad(hp, far)` starts at the pad with everyone):** a decoy bot (walks in to be heard, runs out, goes quiet and creeps aside, comes back; stuns when one is nearly on it) won 10 of 10 fights from full health in 62 to 98 seconds and 5 of 8 from 66 health, with 10 to 15 pauses a fight; a bot that stays silent by the pad stalls at about 5 seconds of repair for good; a bot that only runs around the pad dies in under 30 seconds. Full missions with the average-player bot: 13 won of 17 finished, 3:28 to 5:22, mostly ending on 32 to 66 health, every loss in the pad fight.
- **Start screen:** replaced by the main menu (see "The main menu"); the briefing and tips that were here are its How to play card. Touches on the menu never start a run, only a button or a key does.
- **Noisemakers buy seconds, not a free walk:** after a noisemaker, the rest that follows its listening is only `TUNE.dazed` (0.7) of the usual `rest`.
- **HUD and title:** health and warmth bars, four party slots (the medic's and the mechanic's with recharge bars), the repair bar once the repair has started, Boost and Throw buttons with counts. The title screen carries the mission briefing.
- **How the pace build was tuned (bots, `__test.speed`):** see the bot results in the commit message / report for this build: an average-player bot (0.3s reactions, misjudges the leviathan's distance by up to 25%, picks its pace to stay just out of earshot, runs when it's busy, goes quiet when hunted close, does the fix/stop dance) won 8 of 10 full missions in about 3:30 to 5:20, 9 of 10 finishing hurt or dead; a bot that reads the distance perfectly won 4 of 4; a bot that runs everywhere and never goes quiet lost 4 of 4; a creep-only bot is never heard while roaming.
- **How the boost build was tuned (sixth build; the numbers in the tuning notes above are from earlier builds with the stun gun and stamina):** bots with 0.3s reactions. An average-player bot (goes quiet when hunted within about 170, boosts away when one is nearly on it, looks in supply buildings within 420 when short of something, kites at the pad) won 5 of 10 full missions in 2:37 to 5:58, mostly finishing hurt, with the losses in the pad fight; without looting supply buildings it won 1 of 10 and 3 of 8. A bot that walks everywhere and never goes quiet lost 4 of 4 in under 1:31. A creep-only bot was never grabbed but had not reached the pad after 26 minutes. At the pad: a kiting bot (stays loud on a circle about 300 out, boosts away, sidesteps quietly with no boost) won 9 of 10 from full health and 3 to 7 of 10 from 66 health in 37 to 60 seconds; a bot that only walks circles won about half the time from full health, always down to 32; a silent bot stalls at about 5 seconds of repair.
- **Bumps (seventh build; `G.bumps`, `BUMPS`, `drawBump`):** 40 small half-round mounds of snow a map, one right by where you land, the rest at least 125 from any building, clear of the pad's ring and spread out. Stand on one (within `DIG_R`) with the stick let go, and a ring fills over `DIG_TIME` seconds (`G.dig`); creeping or walking cancels it. Digging scrapes: a leviathan within `DIG_HEAR` hears it. `digUp` rolls `DIG_ODDS`: supplies 40% (`pickLoot`/`giveLoot`, shared with chests; a boost is half as likely as from a chest), a stick 20%, a squirrel 15%, nothing 25%. `__test.digNext(kind)` forces the next result and `G.digLog` lists what a run dug up. A dug bump leaves a hole and doesn't come back.
- **Stick (`G.sticks`, up to `MAX_STICKS`):** the Throw button throws a stick before a noisemaker (the button turns brown and reads "Stick", with the noisemaker count in a badge). It's a weak noisemaker: `STICK_RANGE` throw, `STICK_TIME` of clatter, and only leviathans within `STICK_HEAR` go for it (`G.lure.stick`, `G.lure.r`).
- **Squirrel (`G.sq`):** bolts from the nearest leviathan at `SQ_SPEED` (faster than any of them), zigzagging and chattering for `SQ_TIME` seconds, then goes down a hole (`G.holes`). While it runs it is the lure (`G.lure.sq`, range `SQ_HEAR`): leviathans chase it and can't hear you. It is never caught.
- **Warmth indoors (fixed in the seventh build):** the sixth build took warmth at half rate inside a building whatever you did, so walking about in a hut froze you. Now the pace rules are the same inside as out (creep holds steady, walking gains) and only losses are halved (`INSIDE_LOSS`): standing still inside costs 4.5 a second against 9 outside.
- **Boost hints:** the start screen says chests and bumps hold boosts and that you'll want them for the helicopter, and arriving at the pad with none shows "No speed boosts!" once (the "repair paused" message waits 8 seconds for it).
- **How the seventh build was tested:** every dig result forced in the browser; placement checked over 20 maps (no bump in a building or the pad's ring); the same average-player bot as the sixth build won 5 of 8 full missions without digging and, digging bumps within 220 when nothing was after it, 4 of 10 (3:57 to 5:49, all four on 4 or 32 health), digging 1 to 6 bumps a mission. Win rates swing between batches of this size.


### Messages stop the game
- `note(text)` puts a message card in the middle of the screen (`#msg`) and the game stops completely until the player presses OK (or Enter / Space): `frame` (`core/loop.js`) doesn't call `update` while `msgs.open` is set, and the sound is suspended. Cards queue one at a time (`msgs.queue`, `pumpMsgs`). A new card ignores presses for `MSG_GUARD` ms so a thumb already on the screen can't dismiss it unread, and the press that closes it never counts as a step, a throw or a boost.
- A card waits while you're under the parachute and is dropped if the run ends; the take-off is never interrupted.
- `toast(text)` is the old passing line at the top, which stops nothing. It is used for "Everybody in!" and for a message the player has already had as a card this run: "Still missing: …" is a card the first time and whenever the list changes, then a toast; "Repair paused" is a card the first time in a run (`G.fix.pauseTold`), after that only the red bar and ring say it.
- Not cards: the small floating pops ("CLOSE!", "BURST READY", "NOTHING HERE"), HUD labels and the freezing warning.
- Tests: `__test.autoDismiss = true` lets cards through without stopping; `__test.message()` is the open card's text, `__test.messages()` everything sent, `__test.dismiss()` closes one.

## Tuning of the full game (bots, 2026-12-20)
The bot is the "careful average player" used since the boost build (0.3s reactions, misjudges distance by up to 25%, picks its pace to stay just out of earshot, looks in supply buildings within 420 when short of something, kites at the way out, creeps thin ice, sidesteps the tracker), plus: it tries to save a seized follower (a noisemaker at the monster, else a boost into it, 0.4s after the seizure), radios out when nobody can fly, and plays the minigame when it must. Each level was played with the camp it would have on arrival (everyone on the earlier levels saved). Batches are 10 to 12 missions, so a win rate here is good to about ±15 points.

| Level | Before tuning | After | What changed |
|---|---|---|---|
| 1 | 3 of 8, 2 of 12 | 6 of 12 (10 of 12 with a grab at 22) | `grabHurt` 34 → 24 (five grabs to die instead of three) |
| 2 | 0 of 8, 1 of 12 | 7 of 12 | `grabHurt` 25 (four grabs); its raised `CURVE` removed (with it: 4 of 10 and 3 of 12) |
| 3 | 2 of 8 | 5 of 10, 5 of 12 | `grabHurt` 28 (four grabs); keeps its raised `CURVE` |
| 4 | 1 of 6 (worker D), 3 of 10 | 7 of 12 | leviathan slowed under bare ice (`LAKE.iceSlow` 0.85), tracker awake from the start, `grabHurt` 24 (five grabs). With four grabs and the tracker from the start it was 3 of 12; with four grabs and the tracker waking at one person, 6 and 7 of 12 |
| 5 | 1 of 4 (worker D), 5 of 10 | 3 of 12 | `grabHurt` 32 (four grabs), ice slow-down |

- **The knob is `grabHurt`.** It only matters in steps: 34 or more is three grabs to die, 25 to 33 is four, 20 to 24 is five (health kits give 40 back). Use it for coarse difficulty and `tuning.CURVE` for fine.
- **Seizures:** about 2 to 3 a mission before, 0.6 to 1.5 after (`SEIZE_GAP` 70). In about 170 tuned missions a follower was taken (eaten, as it was then) in 6: the bot nearly always gets them back.
- **Lake:** before the ice slow-down, 36 of 81 leviathan grabs on the lake levels were on open ice and the tracker made 5 of 86. With `iceSlow`, `TR.catchR` 15 → 17 and `TR.lock` 0.18 → 0.15, and the tracker awake from the start on level 4, the tracker made 7 of level 4's grabs in 12 missions.
- **Whole game:** one bot from a fresh save through the real screens finished all five levels in 7 missions (levels 1 and 2 took two tries each), with a reload of the page after level 2 (save identical, back on the map), 20 of 21 people saved, three reunions, 6 batteries at the end, no errors.
- **Weak spots:** level 4 is probably easier than level 3 now (58% against 45%, inside the noise); level 5 sits near the 1-in-3 floor; nothing here says what a person finds fun. The bot rarely loses the expert, so the minigame, decoys and the radio were tested by script (each escape finished by hand with its expert dead, a decoy out and back, radio escapes on levels 1 and 4, the no-battery Restart), not in bot missions.

## Performance
Measured on 2026-12-20 after the owner said the full game ran slowly (Playwright Chromium, 390x780 at pixel ratio 3, CPU slowed 4x; headless Chromium fills the canvas in software, so the numbers compare builds, they aren't a phone's). The script was never the cost (4 to 8 ms a frame at 4x); filling the canvas was, and it was just as slow in the single-mission build before it. What was done, biggest first:
- **The snow** was a pattern scaled and filled over the whole screen every frame (about half the frame), on top of a solid fill. Now the tile is scaled once (`buildSnowTile` in `core/view.js`, again on resize) and copied pixel for pixel by `drawSnow()`.
- **Dusk and frost** were one or two full-screen radial gradients a frame. `drawDusk` (`core/fx.js`) paints them small (1/`DUSK_DOWN`) only when the cold changes and stretches that picture.
- **Trails** were stroked a piece at a time (about 400 strokes and 140 fills a frame for one leviathan). `strokeTrail` and `slabPath` (`core/fx.js`) draw pieces of about the same fade together (`TRAIL_BANDS`). Snowflakes and scenery shadows are one fill each.
- **Slow motion.** A step was capped at 0.05s, so under 20 frames a second the game itself slowed down. `core/loop.js` now plays a slow frame as up to `MAX_STEPS` steps of `STEP`, keeping real time down to about 7 frames a second.
- **Sharpness follows the device** (`adapt` in `core/loop.js`, `setQuality` in `core/view.js`): if frames average over `SLOW_MS` for `ADAPT_MS` of play the canvas drops to the next entry of `QUALITY` (1, 0.75, 0.6, 0.5 of the screen's pixels, never under 1x); a drop that doesn't help is undone and it stops trying. A fast device stays at 1. `__test.quality()` reads it.
- **The page.** `hud()` and the radio / minigame bars write to the page only when a value changes (it was a restyle every frame and a layout every frame while standing). The canvas isn't redrawn behind the map, camp and briefing, or while a card or menu has the game stopped (`still` in `core/loop.js`; a resize redraws).
- Results at 4x slowdown, median frame: walking with a party about 65 ms before and 19 to 22 after; the job at the way out about 100 before and 21 to 28 after; inside a building 85 to 97 before and 17 to 20 after; map, camp and briefing 52 to 60 before and 10 to 17 after. The target of 17 ms was not quite met while walking or at the way out.
- If more is needed: trees and rocks are still drawn as paths every frame (a sprite for each would be the next step), (The title screen used to draw the game behind it; the main menu stops it.)

## Not built yet
- Saving in the middle of a mission (leave and that run is gone).
- Skill upgrades for people, or anything to spend at camp: benefits are fixed and always on.
- More zones, monsters and ways out: two zones (pines, lake), two monsters (leviathan, tracker), three ways out (helicopter, truck, garage) and the radio.
- Story notes in the houses.
- A second person of the same type on one level (see "Who is who").
- The briefing's story text is not rewritten for a replay (level 1's still says the helicopter is on its pad; the line under "The way out" says it has gone).
- The snowmobile ride-out is not steered; noisemakers do nothing to the tracker.
- Cocoon progress is not kept between missions.

## History
The original game (versions 1.0.0 to 1.0.4) was top-down and about grabbing flags, with money, run upgrades and a store. It was replaced on `main` by the rescue mission on 2026-12-20 and is in git history only (last flag-game commit on `main`: `5b8a967`; the tilted-view test of it is on `claude/under-the-snow-tilt`). None of that code is in `src/`.

## Art
`f12/icon-*.png` and `public/thumbnail.jpg` (512×512, required by `rundot deploy`) come from RUN-generated key art: candidate 3 of 4 made with `rundot generate image` on 2026-12-20 (120 credits), kept untouched at `art/card-key-art.png` (1024×1024, no text; outside `public/`, so it isn't in any build). The thumbnail is that art scaled to 520, shifted up 30px, with a dark band at the bottom and the title added in code (Inter Display Black). The icons are a 900px crop from (84, 30) with no title, scaled to 512 and 192.

## RUN.world
- Game id `E2TGoSgdT2flE9FFfxw4` (`game.config.prod.json`). Deployed public on 2026-12-18 (1.0.0, then 1.0.1 with the easier start and pickups); 1.0.2 on 2026-12-19 added the long-bodied monster, jaws, lunge and close calls, 1.0.3 added money, run upgrades, lives and the store, and 1.0.4 capped the flag doubling and the run upgrades. 1.1.0 on 2026-12-20 replaced the flag game with the rescue mission, and 1.1.1 the same day changed only the game card art. Public versions go through RUN's review.
- Update it with `npm run build`, then `rundot deploy --public --bump patch --changelog "<notes>"` from this folder.
- Signing in from a cloud session: start `rundot login`, open the link it prints in a browser, and pass the `http://localhost:20000/callback?...` address the browser ends on to the waiting login with `curl`. The login only waits 5 minutes. The sign-in is gone when the session ends.

## F12 Games

Listed on F12 as an older-people-only game (`"audience": "older"` in `f12.config.json`, the owner's choice on 2026-12-20): hidden from the portal list until the older-games password is entered; the direct link still opens it.

This game is also on F12 Games (https://games.f12crowd.com/games/under-the-snow/), built with `npm run build:pwa`
(the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`).
- Release to F12 with `npm run release -- --pwa`; a `rundot deploy` that Claude runs also updates F12 (hook).
- After adding a new RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
