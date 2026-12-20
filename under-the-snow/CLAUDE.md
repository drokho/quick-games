# Something Under the Snow

One-thumb survival game, made for the "Snow Surprise" winter jam: something tunnels under the snow and hunts you by your footsteps. The live game (`main`) is top-down and about grabbing flags; this branch is a test of a different game built on it (see "Rescue test").

Built with Vite (`index.html`, the game in modules under `src/` (see "Architecture"), `src/run.js` RUN SDK wrapper, `src/style.css`). All art is drawn in code on one canvas; all sound is made with WebAudio.

## Architecture (branch `claude/under-the-snow-saga`)
The rescue game is split into ES modules under `src/`. Nothing about how it plays changed in the split. **Below this section, `src/main.js` in older notes means "the game code": find a name with a search.** Tuning constants sit at the top of the module that owns them, with a comment each.

### Module map
| File | What's in it |
|---|---|
| `main.js` | Entry: loads the registries, calls the `init…()`s, `prepareMission(LEVEL_1)`, starts the loop |
| `registry.js` | `PEOPLE`, `MONSTERS`, `ESCAPES` (empty objects; imports nothing; each kind's file adds itself) |
| `level.js` | A mission: `startMission`, `prepareMission`, `setNextLevel`, `missionResult`, `reset`, `begin`, `finish`, and `update(dt)`, the fixed order of a game step |
| `levels/index.js` | `LEVELS`, importing one file per level (`levels/level-1.js` is `LEVEL_1`; plain data) |
| `core/state.js` | `G` (all mission state) and `F` (this frame: `dt, playing, dir, pace, moved, near, nearHunting`); imports nothing |
| `core/util.js` | `clamp, rand, angDiff, dist, lerp, $, show, clock` |
| `core/view.js` | canvas, `W H S VW VH dpr`, `K`, `Y()`, `cam`, `resize`, `aimCamera`, `onScreen`, `vis` |
| `core/input.js` | stick, keys, `moveDir()`, `setBotMove`, `initInput()` |
| `core/audio.js` | WebAudio, `sfx`, `setRumble`, `initAudio()` |
| `core/messages.js` | `note()` (card that stops the game), `toast()`, `msgs`, `pumpMsgs`, `dismissMsg` |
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
| `world/items.js` | noisemakers, sticks in the air, speed boost |
| `party/player.js` | you: pace, noise, warmth, health, `grab`, `die`, parachute, drawing the party |
| `party/train.js` | followers: `join`, `updateTrain`, `updatePeople`, `has`, `member`, `allFound`, `partySpeed`, `partyEdge`, `partyShows`, `monsterNear`, `grabHurt`, `drawFigure` |
| `party/people/*.js` | one file per kind of person; `index.js` imports them all |
| `monsters/index.js` | `spawnMonster`, `spawnMonsters`, `wakeIfDue`, `updateMonsters`, `kindOf` |
| `monsters/noise.js` | what can be heard: `hearRange`, `playerNoise`, `lureNoise`, `lureRange`, `jobNoise`, `prefersPlayer`, `PULL` |
| `monsters/leviathan.js` | the leviathan: `CURVE`, `TUNE`, `LURK`, `FIGHT`, its states and drawing |
| `escapes/index.js` | imports every escape |
| `escapes/job.js` | `makeJob(spec, site)`, `runJob(job, dt, hooks)`: the loud timed job an escape needs |
| `escapes/helicopter.js` | the helipad, the repair, the take-off ending |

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
Plain data: `id`, `name`, `zone`, `mapSize: [w, h]`, `terrain`, `monsters: [{ type, count, wakeAtPeople, far, props }]` (`wakeAtPeople: 0` = there from the start; `props` are copied onto each one), `people: [{ type }]`, `escape: { type }`, `loot: { supplyHuts, bumps, startLures, startBoosts }`, `tuning: { CURVE | TUNE | PACE | LURK | FIGHT | PULL: { field: value } }` (laid over the shipped values for that level only and put back for the next).
```js
export const LEVEL_2 = {
  id: 'level-2', name: 'The weather station', zone: 'glacier', mapSize: [3600, 4800], terrain: 'pines',
  monsters: [{ type: 'leviathan', count: 1, wakeAtPeople: 0, far: 1200 }],
  people: [{ type: 'sci' }, { type: 'medic' }],
  escape: { type: 'helicopter' },
  loot: { supplyHuts: 10, bumps: 30, startLures: 1, startBoosts: 2 },
  tuning: { LURK: { near: 260 } }
};
```
`CURVE` tables are indexed by people found (0 to 4), so a level with more than four people needs longer tables. The helicopter's `place()` assumes a map at least 3,600 wide.

### `startMission(levelDef, opts)` (`level.js`, also `__test.startMission`)
Lays the level out and plays it; returns a promise of the result when the mission ends:
`{ levelId, outcome: 'escaped' | 'died' | 'froze' | 'quit', method, time, saved, lost }`. `method` is the escape's id when `outcome` is `'escaped'`, else `null`; `time` is seconds of mission time; `saved` and `lost` are person ids (today `saved` is everyone on an escape and `lost` is always empty: fill them in when followers can die). `'quit'` is what a mission resolves with when another is started over it.
`opts`: `{ showResult: false }` leaves the built-in result screen (`#over`) hidden so the caller shows its own; `{ drop: false }` skips the parachute. `prepareMission(def)` lays a level out without starting it (behind the title screen); `setNextLevel(def)` picks what Start and "go again" play; `missionResult()` is the promise of the mission in progress.

### Parallel work rules
- **Own your directory.** New people: `party/people/`. New monsters: `monsters/<id>.js`. New escapes: `escapes/<id>.js`. New levels and zones: `levels/`. Anything outside a mission (overworld, home base, briefings, saving) goes in **new** top-level folders under `src/` (for example `src/meta/`) and talks to the game only through `startMission`, `prepareMission`, `setNextLevel` and the result.
- **Shared files get small additive edits only**, and say so in your report: `core/state.js` (a new field on `G`, with a comment, and its reset in `level.js` `reset()`), `level.js` (one new call in `update`, a new field on the result), `core/render.js` (one new call in the right pass), `core/hud.js`, `core/messages.js`, `core/test.js` (new hooks), the three `index.js` import lists, `registry.js` (never needs editing), `index.html` and `style.css` (add, don't restyle).
- Don't rename or change the meaning of an existing export, a field on `G`, or a registry field; add a new one.
- Followers that can be eaten: the natural places are `party/train.js` (who is in the train), `party/player.js` `grab` (who gets hurt), `level.js` `endMission` (`saved` / `lost`).
- Known loose ends: the leviathan still reads `G.lure` and `G.fix` directly in places rather than through `monsters/noise.js`; `G.medicCd` / `G.mechCd` are fixed fields on `G` (a new person with a `recharge` needs its own field there); `G.pad` and `G.fix` keep their helicopter-era names for every escape; the `START_LURES` / `START_BOOSTS` constants are unused (the level's `loot` decides).
- Test with the bot hooks: `__test.autoDismiss = true`, `__test.startWith(ids)`, `__test.toPad(hp, far)`, `__test.startMission(level, opts)`, `__test.speed`. All three builds must pass: `npm run build`, `npm run build:pwa`, `npm run build:demo` (the demo build swaps `src/run.js` for `src/run-demo.js` wherever it is imported from).

## Outside a mission: map, briefing, camp, saving (`src/meta/`, branch `claude/saga-overworld`)
The flow is title → map → briefing → mission → result → map. A first-time player goes title → the first level's briefing. While one of these screens is up `G.mode` is `'meta'`; the screens build their own DOM (nothing of theirs is in `index.html`) and their styles are `src/meta/meta.css`.

| File | What's in it |
|---|---|
| `meta/flow.js` | `initMeta()` (called from `main.js`), `openMap`, `openBase`, `openBriefing`, `play(level)`; keys while a screen is up; `__test.meta` |
| `meta/save.js` | the save: one versioned blob under the `saga` key of `run.js`'s `store` (`SAVE_VERSION`, `migrate`, `START_BATTERIES`) |
| `meta/progress.js` | the rules: `lockOf` / `isOpen`, `statusOf`, `bank(levels, level, result)`, `bonusesNow`, `peopleOf`, `relativeOf`, `idsFrom`, `ZONE_NAMES` |
| `meta/overworld.js` | the mountain map (`NODE_GAP`, `WALK_TIME`) |
| `meta/briefing.js` | the card before a level |
| `meta/base.js` | the camp |
| `meta/result.js` | the result screen and the reunion cards |
| `meta/sprites.js` | `sprite(type)` / `portrait(type, px)`: a person drawn by the game's own `look`, copied off the game canvas |

**What it reads from a level** (`levels/<id>.js`, listed in `LEVELS` in `levels/index.js`): `id`, `name`, `overworld: { order, zone, needs }` (place on the path, zone it's drawn in, people you must have saved in all before it opens; `zone` falls back to the level's `zone`), `briefing: { text }`, `escape.type` (its `ESCAPES` entry's `name` and `requires`), and `people: [{ id, type, name, kind: 'useful' | 'rescue', family, relation, harder }]`. `id` is unique in the whole game; `family` is the id of a relative on any level (either one may name the other); `relation` ("daughter") and `harder` (one line) are optional. A zone id not in `ZONE_NAMES` shows capitalised.
**What it reads from a kind of person** (`PEOPLE`): `name`, `the`, `look`, `benefit: { text, apply(run, count) }`, and optionally `harder` (one line shown on the briefing; a kind with `speed < 1` gets "slows the whole group down").
**Benefits.** `play()` hands the game a copy of the level with `bonuses: [{ type, count }]` (one per kind with a `benefit` that has someone saved) and `loot.radio` (true while you hold a battery). `reset()` in `level.js` builds `G.bonus = { speed, fixTime, medicEvery, lures, boosts, shows }` and calls each `benefit.apply(G.bonus, count)`. Where they bite: `speed` in `walkSpeed` (`party/player.js`), `fixTime` on `G.fix.total` and `lures` / `boosts` in `reset()`, `medicEvery` in `medicBurst`, `shows` in `partyShows` (`party/train.js`). A new benefit that needs another lever: add a field to `G.bonus` (in `core/state.js` and `reset()`) and read it where it applies.
**Rules** (`progress.js`): a level is open when you've got out of the one before it at least once and have saved `needs` people in all. A result is banked only when `outcome` is `'escaped'`: its `saved` ids (person ids, or kinds, which stand for everyone of that kind on the level) are added to the level's record, and a replay can only add people. Everyone on a level saved = complete, which earns a radio battery once; `method: 'radio'` uses one. `'quit'` goes back to the map (or straight into the level again with `restart: true`); `'died'` and `'froze'` bank nothing. A family whose two members are both saved gets a reunion card once.
**Not in this build:** saving in the middle of a mission (leave and that run is gone); a way to wipe the save from the game (`__test.meta.wipe()` does it).
**Hooks in shared files:** `setFlowHooks({ start, again })` in `level.js` (what Start on the title and "go again" do), `G.bonus`, the `benefit` on the four kinds of people, and `LEVELS` now imports one file per level.
**Tests:** `__test.meta`: `setLevels(list)`, `fake(fn)` (`fn(levelDef)` returns a result instead of playing), `play(id)`, `openMap()`, `openBase()`, `openBriefing(id)`, `status()`, `bonuses()`, `save()`, `wipe()`, `open()`, `mapState()`, `lastChange()`.
## Controls standard (fixed joystick, layout editing, pause menu)
The user wants this to be standard across the F12 games. It was built here on branch `claude/saga-controls`; copy `src/core/layout.js`, `src/core/settings.js` and `src/controls.css` to bring it to another game.

**Where the standard came from.** Only Lumen had any of it (`lumen/src/main.js`, "screen layout": `HUD_EL`, `placeHud`, `openEdit`; its notes say it follows Stillness of Giants). The layout editor here is the same in every way that shows: Settings has a "Screen layout" block with an **Edit layout** button and a **Reset to default** link; in the editor every control gets a dashed outline, a tap selects one (its name shows in the panel), a drag moves it, a pinch or the **Size** slider resizes it (60% to 180%, steps of 5), the **Opacity** slider fades it (25% to 100%), and the panel has **Reset**, **Cancel**, **Done** and a ⇅ button that moves the panel out of the way. No game had a fixed joystick, a pause menu of this shape or a left-handed switch, so the first two are new here and the third was left out (the editor does that job).

**What's saved** (through `store` in `run.js`, so RUN, F12 and the demo all keep it):
- `hud`: `{ tall: {...}, wide: {...} }`, one layout for portrait and one for landscape, as in Lumen. Each piece keeps `x`, `y` (its centre as a fraction of the screen), `s` (size) and `a` (opacity), all optional; a piece nobody has touched has no entry and stays where the stylesheet puts it.
- `stick`: `'float'` (default) or `'fixed'`.
- `muted`: unchanged, owned by `core/audio.js`; the Sound tabs in Settings press the mute button.

**Joystick (`opts.stick`, Settings > Joystick: Floating / Fixed).** Floating is the old behaviour: wherever you touch becomes the stick (drawn on the canvas by `drawStickUI`). Fixed is a control that stays put (`#stick`, bottom left by default; above the buttons on phones narrower than 340px): an outer ring for a full walk and the dashed inner ring for the quiet zone, drawn by the page so the layout editor can move it. Only a touch within `STICK_REACH` (1.3) stick-radii of its centre takes hold of it; touches elsewhere do nothing (they still skip the parachute or the ending). Pace works the same in both: the push is measured in stick units (`inp.k` undoes the layout's scaling), so a bigger stick has a bigger quiet ring.

**Layout editor (`core/layout.js`).** `PIECES` maps a piece id to `[element id, name]`: `stick`, `boost`, `throw`, `radio` (skipped until a `#radio` element exists; give the Radio button that id and it becomes editable), `bars` (`#hudBars`), `icons` (`#hudBtns`: sound and pause), `party`, `fix` (`#fixbar`). Positions are clamped so the whole piece stays on the screen and clear of the safe-area insets (`keepOn`, read from `#safeProbe`), and the thumb controls can't go into the top `TOP_KEEP` (96) pixels where the bars live. Opacity is applied with `filter: opacity()` so it stacks with a button's own dimmed state. The game stands still while the editor is open.

**Pause menu (`#pause`, `openPause`).** The ❚❚ button beside the sound button, or Esc / P: Resume, Restart mission, Settings, Quit to map. It stops the game the way a message card does (`uiOpen()` is checked in `core/loop.js`; sound is suspended). The pause button is disabled while a message card is open, and a card that arrives while the menu is open sits on top of it; dismissing it leaves the game paused. Restart and Quit go through `quitMission(restart)` in `level.js`: the mission resolves `{ outcome: 'quit', restart: true }` for Restart and `{ outcome: 'quit' }` for Quit. By default Restart plays the same level again and Quit returns to the title screen; an overworld takes that over with `setQuitHandler((result, levelDef) => ...)`.

**Settings (`#settings`, `openSettings('title' | 'pause')`).** Joystick, Screen layout, Sound. Reached from the Settings link beside Start and from the pause menu; Done goes back to wherever it was opened from.

**Tests.** `window.__ui`: `opts`, `uiOpen()`, `openPause()`, `closePause()`, `openSettings(from)`, `setStick(mode)`, `stickGeom()`, `state()`. Bots (`__test.setMove`) bypass the stick in either mode.
## Losing people, doing the job yourself, and the radio (branch `claude/saga-losses`)
Three things that sit on top of the mission. The code is in `party/losses.js`, `escapes/minigame.js` and `escapes/radio.js`; the tuning constants are at the top of each.

### Followers can be taken (`party/losses.js`)
- **Who:** `catchWho(m, radius)` answers who a monster's head catches this frame: you first (as before); then a decoy it was after; then the LAST person in the line (`tail()`), but only while the monster `isChasing` (hunting, or rearing for a lunge), never while it's charging at a guess after you've gone quiet. So stopping still protects everyone. The leviathan calls it where it used to test only you, and `grab(b, who)` in `party/player.js` sends a follower to `seize(b, f)`.
- **The cue:** when a chasing monster is within `MARK_R` of the last person and nearer them than you, they're marked (`G.mark`): a red ring on the snow, a "!" over their head, an "IT'S ON THE MEDIC!" pop and a beep. A decoy is marked when one is `DECOY_MARK` behind them.
- **Seized:** it holds them (`G.seize = { f, b, t }`, `f.seized`, `b.fed`) and drags them away from you for `SEIZE_TIME` (3) seconds, with a countdown over their head and their slot flashing. A card explains how to save them the first time in a run.
- **Saving them:** a noisemaker, stick or squirrel within its hearing, or a speed boost (yours or the medic's burst) with you within `SAVE_R` of its head. It lets go, is dazed, nobody can be grabbed for `SAFE_TIME`, and they rejoin the line. The mechanic's own noisemaker counts, so he can save someone by himself.
- **Eaten:** at the end of the window: the jaws, a pool of blood that stays for the mission (`G.blood`), they leave `G.party`, their id goes in `G.lost`, their slot goes dark with a red line through it, their skill stops, and a card says who was taken. The monster is busy for `EAT_REST` seconds.
- `allFound()` (`party/train.js`) now means everyone still alive has been found. You still take health damage yourself exactly as before.

### The mission result
`startMission` resolves with `saved` (ids of everyone alive and with you when you escaped), `lost` (ids eaten, for every outcome) and `people: [{ id, type, status: 'saved' | 'lost' | 'left' }]` ('left' = never found, or the mission failed). `method` is the escape's id, or `'radio'`.

### Doing the job yourself (`escapes/minigame.js`)
- When an escape's job should start, call `beginJob(job)`: the performer goes to it (`'performer'`), or, if they've been eaten, you do it (`'self'`, `job.self`). Keep stepping the job with `runJob()`; it hands over to `runSelfJob()` by itself.
- It's data on the job: `job: { ..., minigame: { kind: 'timing', prompt, hits, zone, speed }, selfHarder }`. `hits` and `zone` describe an expert; you need `hits x selfHarder` clean hits on a target `zone / selfHarder` wide (`selfHarder` defaults to 1.5). With no `minigame` on a job, `DEFAULT_GAME` is used.
- A marker sweeps the bar at the bottom of the screen (`#mini`); tap it, or press Space, with the marker in the green. A clean hit adds `total / need` to the job and is heard from `HIT_HEAR` of the job's range for `HIT_LOUD` seconds; a miss is heard from the full range for `MISS_LOUD` seconds. You must stand within `SELF_REACH` of the job; a monster inside the job's `guard` ring pauses it; working keeps you warm; walking away keeps your progress.
- **Decoys:** while you're on the job the party slots are buttons (`#party.pick`). Tap one to send that person out (`toggleDecoy(id)`): they run a loop `DECOY_OUT` from the job, every monster within `DECOY_HEAR` goes for them (`b.prey`), and one that catches them seizes them like anyone else. Tap again to call them back.
- The helicopter also has `needsAlive: ['pilot']`: with the pilot eaten nobody can fly it, a card says so, and the radio is the only way out.

### The radio (`escapes/radio.js`)
- A small Radio button after the party slots (`#radio`), shown in play unless the level has `loot: { radio: false }`. It asks first (`ask()` in `core/messages.js`: a card with two buttons; Enter and Space answer no).
- Once called it can't be called off. The pickup takes `RADIO_TIME` (60) seconds, counted only while you're outdoors, shown on `#radiobar`. All that time every monster knows where you are however quietly you move (`b.prey = G.player`, `b.preyBy = 'radio'`), `RADIO_EDGE` faster and `RADIO_TURN` sharper than usual. Indoors the signal and the count both stop.
- At the end a helicopter drops a ladder to you, everyone alive and with you climbs it (`G.rend`, `updateRadioEnding`), and the mission ends `outcome: 'escaped'`, `method: 'radio'`.

### For other monsters and escapes
- A new monster: use `catchWho(m, r)` and `grab(m, who)` to be able to take followers, and chase `m.prey` (`{ x, y }`, with `m.preyEdge` / `m.preyTurn` multipliers) when it's set to fall for decoys and the radio.
- A new escape: put `minigame` data on its job, call `beginJob(job)` to start it, and add `needsAlive` if someone can't be done without.
- Test hooks: `__test.seize(id, i)`, `tail()`, `catchWho(i, r)`, `decoy(id)`, `hitMini()`, `askRadio()`, `startRadio()`, `lossConsts`.
### Escapes, people and levels added on `claude/saga-escapes`
- `escapes/common.js`: what the ways out share. `exitPlace(start, spread, edge)` puts one near the far end of a map of any size (the helicopter uses it too); `exitUpdate(dt, {startText, pauseText, doneText, onStart, onTick, onDone, step, inPlace})` is the arrive / start the job / run it / leave loop; `beginEnding`, `boardAll(dt, door)`, `snapNearest(x, y, tx, ty)`, `drawExitRings`, `exitMarker(letter)`. A new escape should use these and only write what's its own.
- `escapes/truck.js` (`truck`, needs the driver): one job in two parts on one bar, `TRUCK_DIG` seconds of digging then `TRUCK_START` of starting. The label changes when the part does. While starting, the engine coughs and dies at `TRUCK_COUGHS` seconds in: each cough is heard `TRUCK_COUGH_HEAR` times farther for `COUGH_TIME` seconds (`job.hear` is raised and put back). The drift over the truck sinks as it's dug (`dug()`). Ending: everyone in at the cab, lights, it drives off left and down the slope, the nearest monster snaps at the tailgate.
- `escapes/garage.js` (`garage`, needs the locksmith): `GARAGE_TIME` seconds forcing the roller door, which bends up from the corner he's working on (`forced()`). Ending: everyone runs in, then one snowmobile per two people comes out (`sledCount`, `sledAt`) and rides off; the nearest monster comes up behind and misses. The ride-out isn't steered.
- Each escape's `job.minigame` is data only (`{ kind: 'timing', prompt, hits, zone, speed }`) for the do-it-yourself minigame; nothing here reads it.
- An escape may set `goText`, the card shown once everyone is found (`party/train.js` falls back to the helipad wording).
- People: `driver` (a grab costs `DRIVER_BRACE` of its usual health while you're moving), `lock` (one extra noisemaker or boost with every chest opened, whichever you have fewer of, up to `LOCK_CARRY`), `neighbor` (no skill; for a `kind: 'rescue'` person). The driver and locksmith have a `benefit` for the base.
- Levels: `levels/level2.js` (truck; 3600 x 5000; driver, scientist, medic, neighbour) and `levels/level3.js` (garage; 5000 x 5200; locksmith, pilot, mechanic, medic; the second leviathan wakes at two people). Both raise `CURVE` a little through `tuning`. They carry `overworld`, `briefing` and named people.
- Tests: `__test.toExit(hp, far)` starts the laid-out level with everyone found at the way out; `__test.result()` is the run's result promise; `__test.LEVELS`.
## Zone 2: the Frozen Lake (branch `claude/saga-zone2`)
- **Terrain (`world/terrain/`):** `TERRAINS` (`registry.js`, imports nothing) holds one entry per `terrain` id with optional `layout(start, opts)`, `update(dt)`, `drawFlat()`, `drawUpright(put)`; `index.js` calls them from `makeMap()`, `update` (right after `updateSteps`) and both draw passes. A level's `terrainOpts` overrides the terrain's numbers. A level with an unknown or missing terrain plays as before.
- **`lake` (`world/terrain/lake.js`, `LAKE`, state in `G.lake`):** a band of ice across the middle of the map with snowy shores. On bare ice: no footprints, warmth drops `chill` (1.5) a second faster, no dig bumps, almost no trees. Snow drifts on the ice (one under every building there) count as snow. Supply huts on the ice are fishing huts. Thin-ice patches crack when walked on, not when crept over: `crackTime` (0.9s) at full loudness plus `crackHear` (520) of extra hearing distance. Helpers: `onIce`, `onDrift`, `bareIce`, `thinAt`.
- **`G.noiseBoost`:** extra hearing distance for this frame, added in `hearRange` and set back to 0 by `terrainUpdate` each step. Thin ice and the Panicker use it.
- **Tracker (`monsters/tracker.js`, `TR`):** follows `G.prints`, not sound. `seek` (prowls, smells prints within `sense`) → `trail` (1.3x your walk on prints under `fresh` seconds old, 0.85x on older ones) → `burst` when within `reach` (rears for `wind`, stops turning `lock` before the leap, so a sidestep dodges it) → `dazed`. It loses the trail when the next print is more than `gap` away (bare ice, a building's door) or older than `cold`, then circles the spot for `circle` seconds. The prints it is following are drawn red (`drawTrackedPrints`). Its marker is an orange T.
- **People (kind `rescue`):** `child` (party at 0.72 speed unless they're right behind you or the person ahead of them in line is `useful`), `panicker` (bolts and screams for 1.5s when an attacking monster is within 140 of them, at most every 9s), `injured` (party at 0.75 speed until a medic is in the party). The child's and injured's `speed` are getters.
- **Curve:** `CURVE` tables are still five entries; `curveAt` reads them at `found / total x 4`, so a level with 3 to 6 people uses the whole curve and a four-person level gets exactly the old numbers. Lunges start when everyone is found (`lungeFrom()`).
- **Levels:** `levels/level4.js` (Thin ice: leviathan + tracker waking with the first person, mechanic, pilot, child, panicker) and `levels/level5.js` (The far shore: bigger lake, more thin ice, five people with an injured one, a second leviathan at four people). Both use the helicopter.
- **Bots (careful average-player bot, creeps thin ice, sidesteps the tracker):** level 4 won 1 of 6, level 5 1 of 4, a three-person level 2 of 3; the same bot wins level 1 about 2 of 6. Nearly every grab was the leviathan's, most of them on the ice.
- Loose ends: one person type per level is assumed (people are looked up by type); noisemakers do nothing to the tracker; the leviathan still reads `G.lure` and `G.fix` directly.

## Rescue test (branch `claude/under-the-snow-rescue`)
This branch turns the game into a rescue mission on a big scrolling map, in the tilted view. It is a test: it is not on `main`, RUN or F12, and the icon, thumbnail and F12 text still describe the flag game. **On this branch, the sections below about flags, floor pickups, money, run upgrades, the store and the leaderboard describe code that has been removed here** (it lives on `main` and `claude/under-the-snow-tilt`); the monster, the tilted drawing and the sound are the same code.

The mission: you're dropped at the bottom of the map. Find the scientist, the mechanic, the pilot and the medic, each waiting in a building of their own, and lead all four to the helipad at the top. `G.mode` is `title | play | dying | ending | over | won`. A run starts with a parachute drop (see below).

- **Map and camera:** the snowfield is `MAP_W` x `MAP_H` world units (4400 x 5800; a phone shows about 470 x 1500). `cam` is the world point at the screen's top-left and follows you (`aimCamera`); both draw passes translate by it, and things off screen are skipped (`vis` in `draw`). `makeMap()` builds a new map every run: the start, the helipad (`G.pad`), the buildings (`G.huts`) and the trees and rocks (`G.scenery`, landmarks only, no collision).
- **Buildings (`G.huts`):** four `lab` huts hold the team (`role`, `found`), placed at random with minimum distances from the start, the pad and each other; `SUPPLY_HUTS` more (`cabin`, `shed`, `radio`) hold a chest, one of them always near the start. A footprint is `HUT_W` x `HUT_D`; you can only cross the walls at the door in the middle of the front (`canStep`, `DOOR`). While you're inside (`G.inside`): the roof and front wall fade (`h.see`), the leviathan can't hear you and can't grab you, and warmth drops at `INSIDE_LOSS` (half) of the standing rate whether you move or not. The cold is the only clock on staying inside; there is no siege.
- **Chests (`openChest`):** open once when you walk up to them and give one of: health kit (+`KIT_HEAL`), noisemaker, speed boost, hot drink (full warmth), weighted toward what you're short of.
- **The team (`ROLES`, `G.party`, `join`):** walking into a person's hut adds them to the train. They follow the path you walked (`G.path`, `pathBack`), `FOLLOW_GAP` apart (22, kept tight), and only move when you do. Skills work by themselves: scientist = you see a dashed ring on the snow showing how far your noise carries right now, and each leviathan's marker goes grey when it isn't after anything and red when it is; mechanic = throws a noisemaker of his own when one that's after you comes within `MECH_RANGE`, once every `MECH_EVERY` (34) seconds (`mechThrow`; not once he has gone to the helicopter), and fixes the helicopter; pilot = everyone walks 10% faster; medic (white coat, red cross, `figureOf`; he was the military escort until the stun gun was removed) = gives the whole party a speed burst (`medicBurst`: a boost lasting `MEDIC_BURST`, 4 seconds) when a leviathan that is chasing you comes within `MEDIC_RANGE`, once every `MEDIC_EVERY` (25) seconds; he does not heal. The medic and the mechanic each have a recharge bar, over their head (`drawCharge`) and under their party slot in the HUD (`charge(id)`, 1 = ready, which lights up; a "READY" pop shows when it fills).
- **Health (`G.hp`, `grab`):** no more one-hit deaths or extra lives. A grab costs `GRAB_HURT` (34 of 100), tosses the victim clear, dazes the leviathans (`TUNE.grabDaze`) and makes everyone ungrabbable for `SAFE_TIME`. It can only grab you, never the people following you (you can't steer them out of the way, and in testing about 3 in 4 grabs were of followers), and only while it is hunting, charging or lunging (one that is wandering or listening can pass right under you). At 0 health the jaws ending plays. Freezing still ends the run.
- **Speed boost (`useBoost`, `G.boosts`, `G.boost`):** the Boost button (where Stun used to be) or F. The whole party moves `BOOST_SPEED` (1.5x) for `BOOST_TIME` (6) seconds, with a yellow ring under everyone counting down and quicker footsteps. It is the only way to outrun a leviathan (with the medic's burst), and it is loud: while it's on you are heard at full loudness plus `HEAR_BOOST`, even if you only nudge the stick. You start with `START_BOOSTS` (2) and carry up to `MAX_BOOSTS` (4); chests give more. There is no stun gun and no stunned state any more.
- **Noisemakers:** as before; you start with `START_LURES` (2), carry up to `MAX_LURES`.
- **Pace, noise and warmth (`PACE`, `G.pace`, `G.loud`, exposed as `__P`):** the stick is pressure-sensitive. `moveDir()` returns `[x, y, pace]`: inside the stick's inner ring (`PACE.stickQuiet` pixels) you creep at up to the quiet pace, and pushing out to `PACE.stickFull` takes you up to a normal walk (`PACE.walk`, 1x `PLAYER_SPEED`; there is no run and no stamina). On a keyboard the arrows walk and Shift creeps. The pace drives noise (`loudness`, none at or below `PACE.quiet`, 0.32), how far you're heard (`hearRange`: `HEAR_MIN` 90 just above quiet, `HEAR_MAX` 340 at a full walk, +`HEAR_PER` per follower, +`HEAR_BOOST` while boosted) and warmth (`warmRate`: standing loses `WARM_LOSS`, the quiet pace holds steady, a walk gains `WARM_GAIN`; `WARM_MAX_GAIN` while boosted). The leviathan is always a little faster than a full walk. **Creeping is always safe from being heard, by design (the user asked for that): it's just very slow.** There is no close-range sense; a lurking leviathan passing under a silent party does nothing. The only loudness cues are the stick's quiet ring and the scientist's noise ring on the snow (the HUD sound meter was removed).
- **The leviathan lurks (`LURK`, exposed as `__L`):** it hears you within `hearRange(G.loud)`. When it loses you it does not leave: it prowls from spot to spot in a ring `LURK.near` to `LURK.far` from you (on the screen or just off it), cutting in close `LURK.close` of the time, and comes straight back if it's ever farther than `LURK.comeBack`. After giving up listening it is deaf for `CURVE.rest` seconds (about 2). It still only grabs while hunting, charging or lunging. It doesn't come looking until `DRIFT_AFTER` seconds into a run. A faint dashed red ring on the snow shows its grab radius when it's close and after you.
- **Freezing warning (`FREEZE_AT`, `#freeze`, `#chill`):** with warmth at 15 or less, big blue words ("You're freezing!" and what to do) show across the screen, the left and right edges pulse blue and a shiver sound plays. Creeping holds your warmth; standing still loses it.
- **Difficulty curve (`CURVE`, indexed by people found, 0 to 4):** it is always a little faster than you in a straight line, so you can't walk away from it: `speed` is 1.10x your normal walking speed with nobody found, rising to 1.25x with all four (`huntSpeed`). The pilot makes you 10% faster (`PILOT_SPEED`) and it only matches 6% of that (`PILOT_EDGE`), so with everyone it is about 1.2x your speed. Early on it is fair because it turns wide (`turn`), reacts slowly (`react`) and guesses badly (`guess`); those tighten a little per person. After it gives up listening it is deaf for `rest` seconds (2.2 down to 1.4), then goes back to lurking near you. The second leviathan wakes when the third person joins (`SECOND_BEAST_AT`) and hunts at the same speed (`SECOND_SPEED`); lunges start only with all four (`LUNGE_FROM`).
- **How the curve was tuned:** `__test.startWith([role ids])` starts a run with part of the team, `__test.speed` runs several steps a frame, `G.grabs` counts grabs. A bot playing like an average person (0.3s reactions, stops when hunted nearby, stuns when it's nearly on them) took about 0.3, 0.0, 0.3, 0.4 and 0.8 grabs a minute at 0 to 4 people (before the retune: 0.0, 0.5, 2.1, 3.6, 3.0), and won 9 of 10 full missions in 2:00 to 3:46, usually losing some health. A bot that only walks and never stops is grabbed about twice a minute from the start (before: almost never at 0 people).
- **Tracker (`drawTracker`):** arrows at the screen edge, drawn in screen pixels after the world: one per person not yet found (their colour and letter), one for the helipad (H, gold once everyone is found), and one per leviathan whenever it's off screen (red "!"; with the scientist it is grey while calm and red while it's after something). Each shows the distance (world units / 10, as metres). Arrows that would overlap slide along the edge. `__test.trackerArrows()` returns what was drawn.
- **Parachute drop (`G.drop`, `startDrop`, `land`, `dropAt`, `drawChute`, `DROP_TIME`):** a run started from Start or Go again opens with you coming down under a red and white parachute for `DROP_TIME` (2.6) seconds, swaying, with your shadow sharpening as you descend; on landing there's a puff of snow and a thump, the canopy collapses and control begins. Until then you can't move, throw or boost, nothing hears you and warmth doesn't drain (`G.started` is still false). A tap or key after half a second skips to the landing. `__test.startWith()` skips the drop.
- **Helipad: the last fight (`G.fix`, `FIGHT` exposed as `__F`, `PULL`, `PAD_GUARD`, `heliSpot`):** reaching the pad without everyone says who is missing. With all four, the mechanic leaves the train, goes to the helicopter and starts fixing by himself (`G.fix.started`, a short on-screen message; there is no Fix button or R key any more). He stays there when you walk away; the other three keep following you. The repair needs `FIX_TIME` (30) seconds in all, shown in the "Helicopter repair" bar, which stays up wherever you are; the tracker's H arrow points back to the pad. Fixing is loud (clanking that fades with distance, sparks): every leviathan within `FIX_HEAR` that isn't deaf or on a noisemaker goes for the pad at `FIGHT.speed` (state `'pad'`, `b.camp`). If it can hear you as well, it goes for you instead when you are nearer to it than the pad is times `PULL.base + PULL.loud x loudness` (0.55 + 0.65), so a walk pulls it from farther than a slow walk and creeping never does. One that has chased you for `FIGHT.chase` (6) seconds of repair time without a catch breaks off and goes back for the fixing, so you have to keep pulling. While any leviathan is inside the dashed ring around the pad (`PAD_GUARD`, 130), the mechanic ducks and the work pauses (`G.fix.paused`, the ring and bar go red, "Repair paused" message); one that has gone for the pad sits on it, fixing or not, until your noise or a noisemaker pulls it off, so standing silently by the pad never finishes the repair. One that then loses you is deaf for `FIGHT.rest` seconds before the fixing draws it back; that trip back is your repair time. Fixing no longer warms you (you aren't the one standing there). At 30 seconds a message says to get back; the take-off ending plays when you step onto the pad (at once if you're already there). On screen, a leviathan going for the pad wears a gold H tag and one after you a red !; off screen its marker is gold when it's going for the pad. Nobody but you can be grabbed, as before. `G.fix.pauses` counts pauses. The ending (`startEnding`, `updateEnding`, `G.end`, mode `'ending'`, about 6 seconds, a tap skips it after 1) is unchanged: everyone gets in, the rotor winds up, it lifts off and the nearest leviathan snaps at it and misses.
- **How the pad fight was tuned (bots in the test scratchpad; `__test.toPad(hp, far)` starts at the pad with everyone):** a decoy bot (walks in to be heard, runs out, goes quiet and creeps aside, comes back; stuns when one is nearly on it) won 10 of 10 fights from full health in 62 to 98 seconds and 5 of 8 from 66 health, with 10 to 15 pauses a fight; a bot that stays silent by the pad stalls at about 5 seconds of repair for good; a bot that only runs around the pad dies in under 30 seconds. Full missions with the average-player bot: 13 won of 17 finished, 3:28 to 5:22, mostly ending on 32 to 66 health, every loss in the pad fight.
- **Start screen:** the briefing (`#intro`) scrolls by touch when it doesn't fit, and a Start button sits in a bar at the bottom (`.startbar`, safe-area padded); touches on the title screen never start a run, only the button or a key does. Type shrinks on short screens. Checked at 390x780, 390x640, 360x560, 320x480 and inside a 430-high frame.
- **Noisemakers buy seconds, not a free walk:** after a noisemaker, the rest that follows its listening is only `TUNE.dazed` (0.7) of the usual `rest`.
- **HUD and title:** health and warmth bars, four party slots (the medic's and the mechanic's with recharge bars), the repair bar once the repair has started, Boost and Throw buttons with counts. The title screen carries the mission briefing.
- **How the pace build was tuned (bots, `__test.speed`):** see the bot results in the commit message / report for this build: an average-player bot (0.3s reactions, misjudges the leviathan's distance by up to 25%, picks its pace to stay just out of earshot, runs when it's busy, goes quiet when hunted close, does the fix/stop dance) won 8 of 10 full missions in about 3:30 to 5:20, 9 of 10 finishing hurt or dead; a bot that reads the distance perfectly won 4 of 4; a bot that runs everywhere and never goes quiet lost 4 of 4; a creep-only bot is never heard while roaming.
- **Testing hooks:** `__test.win()` (play the ending), `__P` (`PACE`), `__L` (`LURK`), `__PULL`, `__test.hearRange(loud)`, `__test.loudness(pace)`, `__test.warmRate(pace)`, `__test.walkSpeed(pace)`, `__test.toPad(hp, far)`, `__F` (`FIGHT`), `__test.setMove(fn)`, `__test.boost()`, `__test.throwLure()`, `__test.grab()`, `__test.trackerArrows()`, `__test.startWith(ids)`, `__test.speed`, `__test.consts`, `__G`, `__C` (`CURVE`).
- **How the boost build was tuned (sixth build; the numbers in the tuning notes above are from earlier builds with the stun gun and stamina):** bots with 0.3s reactions. An average-player bot (goes quiet when hunted within about 170, boosts away when one is nearly on it, looks in supply buildings within 420 when short of something, kites at the pad) won 5 of 10 full missions in 2:37 to 5:58, mostly finishing hurt, with the losses in the pad fight; without looting supply buildings it won 1 of 10 and 3 of 8. A bot that walks everywhere and never goes quiet lost 4 of 4 in under 1:31. A creep-only bot was never grabbed but had not reached the pad after 26 minutes. At the pad: a kiting bot (stays loud on a circle about 300 out, boosts away, sidesteps quietly with no boost) won 9 of 10 from full health and 3 to 7 of 10 from 66 health in 37 to 60 seconds; a bot that only walks circles won about half the time from full health, always down to 32; a silent bot stalls at about 5 seconds of repair.
- **Bumps (seventh build; `G.bumps`, `BUMPS`, `drawBump`):** 40 small half-round mounds of snow a map, one right by where you land, the rest at least 125 from any building, clear of the pad's ring and spread out. Stand on one (within `DIG_R`) with the stick let go, and a ring fills over `DIG_TIME` seconds (`G.dig`); creeping or walking cancels it. Digging scrapes: a leviathan within `DIG_HEAR` hears it. `digUp` rolls `DIG_ODDS`: supplies 40% (`pickLoot`/`giveLoot`, shared with chests; a boost is half as likely as from a chest), a stick 20%, a squirrel 15%, nothing 25%. `__test.digNext(kind)` forces the next result and `G.digLog` lists what a run dug up. A dug bump leaves a hole and doesn't come back.
- **Stick (`G.sticks`, up to `MAX_STICKS`):** the Throw button throws a stick before a noisemaker (the button turns brown and reads "Stick", with the noisemaker count in a badge). It's a weak noisemaker: `STICK_RANGE` throw, `STICK_TIME` of clatter, and only leviathans within `STICK_HEAR` go for it (`G.lure.stick`, `G.lure.r`).
- **Squirrel (`G.sq`):** bolts from the nearest leviathan at `SQ_SPEED` (faster than any of them), zigzagging and chattering for `SQ_TIME` seconds, then goes down a hole (`G.holes`). While it runs it is the lure (`G.lure.sq`, range `SQ_HEAR`): leviathans chase it and can't hear you. It is never caught.
- **Warmth indoors (fixed in the seventh build):** the sixth build took warmth at half rate inside a building whatever you did, so walking about in a hut froze you. Now the pace rules are the same inside as out (creep holds steady, walking gains) and only losses are halved (`INSIDE_LOSS`): standing still inside costs 4.5 a second against 9 outside.
- **Boost hints:** the start screen says chests and bumps hold boosts and that you'll want them for the helicopter, and arriving at the pad with none shows "No speed boosts!" once (the "repair paused" message waits 8 seconds for it).
- **How the seventh build was tested:** every dig result forced in the browser; placement checked over 20 maps (no bump in a building or the pad's ring); the same average-player bot as the sixth build won 5 of 8 full missions without digging and, digging bumps within 220 when nothing was after it, 4 of 10 (3:57 to 5:49, all four on 4 or 32 health), digging 1 to 6 bumps a mission. Win rates swing between batches of this size.
- **Demo build:** `npm run build:demo` makes `dist-demo/` (no RUN or F12 code); that is what the test artifact is made from.


### Messages stop the game
- `note(text)` puts a message card in the middle of the screen (`#msg`) and the game stops completely until the player presses OK (or Enter / Space): `frame` (`core/loop.js`) doesn't call `update` while `msgs.open` is set, and the sound is suspended. Cards queue one at a time (`msgs.queue`, `pumpMsgs`). A new card ignores presses for `MSG_GUARD` ms so a thumb already on the screen can't dismiss it unread, and the press that closes it never counts as a step, a throw or a boost.
- A card waits while you're under the parachute and is dropped if the run ends; the take-off is never interrupted.
- `toast(text)` is the old passing line at the top, which stops nothing. It is used for "Everybody in!" and for a message the player has already had as a card this run: "Still missing: …" is a card the first time and whenever the list changes, then a toast; "Repair paused" is a card the first time in a run (`G.fix.pauseTold`), after that only the red bar and ring say it.
- Not cards: the small floating pops ("CLOSE!", "BURST READY", "NOTHING HERE"), HUD labels and the freezing warning.
- Tests: `__test.autoDismiss = true` lets cards through without stopping; `__test.message()` is the open card's text, `__test.messages()` everything sent, `__test.dismiss()` closes one.

## How it plays
- Drag anywhere to walk (floating stick), or arrow keys / WASD. Letting go stops you.
- While you walk, every bulge knows exactly where you are (`state: 'hunt'`), turns toward you at a limited rate and, after the first couple of flags, is faster than you.
- When you stop, it charges (`'charge'`) at where it thinks you are: a point off to one side of you, farther off the farther away it was when you stopped (`TUNE.deaf`, `TUNE.hear`). A dark ring (`G.rings`) shows the spot. Stop too late and the spot is you.
- At that spot it stops and listens (`'listen'`, `TUNE.listen` seconds), then wanders off (`'wander'`).
- When you start walking again it takes a beat to react (`TUNE.react`) and speeds up slowly (`TUNE.grip`), which is your head start.
- Warmth: standing still loses `WARM_LOSS` a second, walking gains `WARM_GAIN`. At zero you freeze. Frost closes in from the screen edges as it drops.
- Flags are the score. Each one makes the bulges faster, sharper-turning and better at guessing (`huntSpeed`, `huntTurn`, `hearing`). A second bulge wakes at `SECOND_BEAST_AT` flags and a third at `THIRD_BEAST_AT`.
- Touching a bulge (`CATCH_R`) ends the run; so does freezing.

## The monster
- It's a long body, not a ball: a head plus `BODY` segments that follow the path the head took (`b.hist`, `bodyPoints`, `drawBeast`). Mostly you see the snow it pushes up (`mound`).
- How much shows depends on its state (`b.rise`, `b.spine`, `b.ear`, set in `update`): wandering it sinks and nearly vanishes; hunting it pushes up; charging its dark back plates and snout break through; listening its head swings side to side with its ear fins open.
- It breaks the crust as it goes: chunks fly up (`slab`, `crack`, `G.slabs`, `drawSlab`) and the trench it leaves is split down the middle with broken crust along the edges (`drawTrail`).
- The catch (`die('caught', beast)`, `G.jaws`, `drawJaws`): two jaws come up around you, snap shut and sink. No gore.
- Lunge (`'lunge'` state, from `LUNGE_FROM` flags, every `LUNGE_EVERY` seconds): when it's hunting, 50-100 away and pointed at you, it rears up for `LUNGE_WIND` seconds (shaking, growl), then bursts out of the snow in a straight line at `LUNGE_SPEED` for `LUNGE_TIME` seconds and lands stunned (it listens). Step sideways during the rear-up.
- Close call (`closeCall`): a moving monster passes within `NEAR_R` without catching you and gets clear again. You get a beat of slow motion (`G.slow`), `NEAR_WARM` warmth back and a "CLOSE!" pop; the count shows on the game-over screen.

## Tilted view (test branch `claude/under-the-snow-tilt`)
This branch draws the game at an angle instead of straight down. The rules, store and sounds are unchanged; only where things are and how they're drawn differ. It is not on `main`, RUN or F12.
- `K` (0.62) is how much the ground is squashed; `Y(y)` is where a ground point lands on screen. The world is deeper than the screen is tall (`VH = H / S / K`). `TOP` is the strip under the HUD that flags and pickups stay out of, and `underButton` keeps them out from under the Throw button.
- A drag is turned into a ground direction by dividing its up/down part by `K` (`moveDir`), so you walk the way your thumb points.
- `draw()` has two passes. First, everything flat on the snow, drawn with the squash applied: snow, footprints, trails, rings, shadows, the boost ring. Then everything that stands up, drawn upright and sorted back to front by ground `y`: flag, pickup, noisemaker, each piece of each monster, crust chunks, you, the jaws.
- The monster (`beastParts`, `beastShadows`, `drawBeastPart`, `dome`, `capTop`): each body part pushes up a low cap of snow, the top third of a ball: a flat footprint `s.R` wide on the ground with a shallow arch `s.h` high over it (`dome`), not a ball. `beastShadows` draws one flat strip of heaved snow under all the caps, so the body reads as a single ridge. The monster casts no shadow while it's under the snow (the caps' own shading and contact line show the height); it gets a small soft ground shadow only while it's in the air on a lunge. Fins and ear fins stand on the cap's top edge (`capTop`). `s.z` lifts a part off the snow during a lunge, when the dark body itself is drawn.
- The jaws (`drawJaws`) swing up from the snow on both sides and meet over your head; only what's above the snow line is drawn.
- Catches still use flat ground distance (`CATCH_R`), so up-and-down distances look shorter than they are: a monster coming from below can look like it's touching you before it counts.
- Demo build: `npm run build:demo` (`vite build --mode demo`) makes `dist-demo/`, a plain page with no RUN or F12 code. `src/run-demo.js` stands in for `src/run.js` (save kept in the browser, no leaderboard) and the page gets a search description. It's what the test artifact is made from.
- The top-down icon and thumbnail were not redone for this view.

## Pickups
One lies on the snow at a time (`G.pickup`); the next appears `PICKUP_WAIT` seconds after the next flag (`placePickup`, `takePickup`). The first time you take each kind, a hint shows (`seen` in the save).
- Speed boost (yellow bolt): walk `BOOST_SPEED` times faster for `BOOST_TIME` seconds; a ring around you counts it down.
- Noisemaker (teal can): you start each run with one and carry up to `MAX_LURES`. The Throw button (bottom right), Space or E throws it `THROW_RANGE` the way you're facing (`throwLure`, `G.shot`). It rattles for `LURE_TIME` seconds (`G.lure`); while it does, every bulge goes for it and can't hear you. When it stops they listen, then wander.

## Money, run upgrades and the store
- Money (`bank`, saved as `money`): each flag pays `flagValue()`. The first flag of a run pays `FLAG_MONEY` (100, plus the store's Flag bounty) and each flag after it pays double (`G.streak`) up to `FLAG_DOUBLES` doublings (64x, so 6,400 with no bounty), where it stays for the rest of the run; the HUD then says "(max)". The bank stops growing at `MONEY_MAX` (999,999,999); a saved balance already above that is left as it is. It's banked the moment you grab the flag. Numbers are shortened with `fmt` (12.8K, 1.6M).
- Run upgrades (`PERKS`, `offerPerks`, `takePerk`): every `PERK_EVERY` flags the game holds still (`G.mode = 'pick'`) and offers three at random; tap one or press 1-3. Each has a `max` number of times it can be taken in a run and stops being offered when full (Quick feet 5, Noisemakers 3, Warm layers 4, Soft steps 3, Hold your breath 3, Long reach 2, Payday 4); Extra life is offered only while you hold fewer than `LIVES_MAX` (3). If fewer than three are left it offers those; if none, the pick screen is skipped. They change `G.run` and last until the run ends: extra life, +10% speed, noisemakers, +25 max warmth, Soft steps (it guesses worse), Hold your breath (it listens longer), Long reach, Payday (+50% flag money).
- Extra lives (`G.run.lives`, hearts in the HUD, `useLife`): a catch or freeze uses one instead of ending the run. You're thrown clear, every monster is stunned, nothing can catch you for `SAFE_TIME` seconds, and the flag money goes back to the start.
- Store (`SHOP`, `paintStore`, saved as `shop`): permanent upgrades bought with money from the title or game-over screen. Fast boots (+4% speed, 5 levels), Thick coat (+15 max warmth, 5), Extra life (start with +1, 2), Noisemaker pouch (start with and carry +1, 3), Flag bounty (first flag +50, 4), Long boost (+1.5s, 3). A level costs `base x mult^(levels owned)`, so prices climb about as fast as flag money does.
- `G.run` holds the run's numbers (speed, max warmth, lives, and so on): `reset()` builds it from the store levels and perks change it.
- Money is game money only: nothing is bought with real money, on RUN or F12.

## Tuning
Everything is at the top of `src/main.js` (`TUNE` and the constants above it). The first flags are gentle: it starts slower than you (86 against your 95), guesses badly, listens longer and reacts slower, and each flag takes some of that away (it passes your speed at flag 2 and reaches the old launch difficulty around flag 6). Tuned with bots: one that runs straight for flags and never stops gets 2-3 flags in about 11 seconds; one that stops when hunted nearby (and sidesteps lunges) lasts 20-100 seconds and gets 3-9 flags.

`window.__G` (state), `window.__T` (`TUNE`) and `window.__test` (`reset()`, `setMove(fn)` to drive the player from a script) are there for testing.

## Save and leaderboard
- `src/run.js` keeps one save blob in RUN `appStorage` (`best`, `muted`, `seen`, `money`, `shop`).
- One all-time board, mode `flags` (`rundot/leaderboard.config.json`), keep-best, sent from the game-over screen; the top 5 show there. On F12 it uses the shared board (generated nicknames).
- The game pauses on RUN's `onPause` and when the tab is hidden.

## Art
`f12/icon-*.png` and `public/thumbnail.jpg` (512×512, required by `rundot deploy`) are screenshots of a staged scene from the game itself, with the title added on the thumbnail.

## RUN.world
- Game id `E2TGoSgdT2flE9FFfxw4` (`game.config.prod.json`). Deployed public on 2026-12-18 (1.0.0, then 1.0.1 with the easier start and pickups); 1.0.2 on 2026-12-19 added the long-bodied monster, jaws, lunge and close calls, 1.0.3 added money, run upgrades, lives and the store, and 1.0.4 capped the flag doubling and the run upgrades; public versions go through RUN's review.
- Update it with `npm run build`, then `rundot deploy --public --bump patch --changelog "<notes>"` from this folder.
- Signing in from a cloud session: start `rundot login`, open the link it prints in a browser, and pass the `http://localhost:20000/callback?...` address the browser ends on to the waiting login with `curl`. The login only waits 5 minutes. The sign-in is gone when the session ends.

## F12 Games

This game is also on F12 Games (https://games.f12crowd.com/games/under-the-snow/), built with `npm run build:pwa`
(the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`).
- Release to F12 with `npm run release -- --pwa`; a `rundot deploy` that Claude runs also updates F12 (hook).
- After adding a new RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
