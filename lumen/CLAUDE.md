# Lumen

Glow-themed one-thumb mobile arcade game. You are a spark in the dark: your glow is your health, score and vision, and it drains faster the brighter you are. Brighter light also draws shadows from farther away.

Built with Vite (`index.html`, `src/main.js` game, `src/run.js` RUN SDK wrapper, `src/style.css`). The original single-file prototype is in `prework/`.

## Core mechanics
- Floating joystick: touch anywhere, drag from that point to steer. Arrow keys/WASD and Space (pulse) on desktop.
- Embers restore glow; quick pickups chain with rising notes.
- Base magnet: embers within 60 drift to you from the start; the Magnet upgrade raises it to 210 (`magnet` in `src/upgrades.js`).
- Colored embers: cyan = pulse charge (stuns nearby shadows), violet = magnet (6s), gold = double light (6s), blue = +1 carried shield (`shields` in the save; raises the shield even while it recharges, count shown on the shield button), green = unbreakable tail (10s, `S.guard`: hits and thorns don't break your trail; you and your tail glow green, flickering back to your own color in the last second, in `tintRGB`).
- Near miss (shadow passes close without touching) = +5 glow.
- Lasso: your recent path (3.85s = 11 beads to start, up to 6.3s / 18 beads with the Longer trail upgrade; `trail` in `src/upgrades.js`) is a live line; closing a loop snuffs shadows inside it.
- Shadow kinds, identified by eye color: wisp (lavender, basic), stalker (red, fast, attracted by high glow), brute (amber, needs two loops, 30 damage), leech (green, drains via tether, attracted by low glow), splitter (pink, splits into two wisps).
- Tough kinds (`TOUGH_ORDER`, `extraLoops`, `loopsFor`): nothing hardens until every shadow has been met (level 50). From level 51 each new world hardens one more kind, in the order they're met (wisp first), so it takes one extra loop from then on; after all 15 the round repeats (+2). Dots above a shadow show loops left; the Shadows list shows its loop dots above each portrait, and the new-shadow card and list text mention it (`loopNote`); a hardening world's first level says it (`newTough`).
- A hit (`S.recover`, 3s red) shatters your live trail into spinning shards (`shatterTrail`, `S.shards`) and your magnet is off until you mend: only embers you touch are picked up.
- Spawn mix depends on current glow; far-off shadows re-form as whatever the current glow attracts.

## Structure
- Levels numbered world-level (1-1 to 10-5); 10 worlds, cycling after level 50. Each level starts at the "Bright start" glow (50 by default). Difficulty scales with level number (`S.diff`).
- Levels clear on embers (v1.39): gather the level's ember target (`levelTarget`: 60 at 1-1, +8 a level, max 250; goal pay counts, `S.prog`). No time limit. A hit knocks a twentieth of the target, rounded up (at least 3), off your progress, and costs half the shadow's `dmg` in glow, rounded up (boss 13, shockwave 8) (`loseProgress`); your banked embers are untouched. Light out fails the level; embers are kept.
- The door (`checkTarget`, `drawDoor`): at the target a door opens in the edge nearest you (never within 108° of where you came in, `S.entryA`), with an arrow when off screen (`drawPointer`). Until you leave nothing can hurt you (`S.clearT` stays 1). Going through it (`startZip`) clears the level (`levelClear`: banks embers, star bonus, posts bests) and zips 1.4s across a 760 gap (`GAP`, `zipUpdate`) into the next circle, entering on the far side (`startLevel(n, entry)`). No results screen between levels; the results screen is only for a light-out.
- Boss levels: the door stays shut until the boss is dispelled (`S.boss.down`), even with the embers in.
- Boss powers (`bossPower`, `bossWaves`, `drawBossPowers`): every 2.4-6s (faster as it cracks and in later worlds) the boss winds up for 0.9s (pulsing ring, a dashed line for a charge) and then, in turn: charges at you for 1.1s at 235 speed (the one shadow allowed near your top speed), sends a shockwave ring out 430 past its edge (8 damage, knockback, costs ember progress; the shield blocks it), or calls in 3 shadows.
- Start over (menu, `#confirm`): warns first, then wipes level, tutorial, embers, lantern, best, upgrades, looks, the shadows met and the move ladder; settings, layout and analytics marks stay. `tutorial_complete` is sent once per player even after a reset (mark `tc` in `fmarks`).
- Pause screen: Resume, the map, then tiles for Shadows, Settings, Restart level and Store (`openShop('pause')`).
- Pause map (`drawTrip`, `#trip`): zooms 1-10x with pinch or scroll, drag pans, double-tap resets (`tv`, reset on each pause). the levels cleared since you left the menu (`journey`, last 12) as a chain of circles joined where you zipped, each with your route (`S.route`, a point every 45px), plus the current level and where you are.
- Shadows grow 8% every 3 levels, up to 1.8x (`shadowScale`, applied in `makeShadow`; bosses keep their own size).
- Goals (`makeGoals`, `nextGoal`): one at a time, never the same kind twice in a row; each done goal pays embers into the level count (`goalPay`: 8 + a quarter of `goalSecs` + 2 per level pair, max 40; boss 30 + 5 per hit point), then the next shows after 1.5s (`S.gWait`). A "without a hit" goal counts from when it appears (`g.base`).
- Goal types: dispel a set, dispel N in one loop, go Xs without a hit (counts up live; a hit keeps you fully red with a red halo for 3s (`S.recover`) and pauses the count without lowering it, then a ring (`S.mends`) goes out and it resumes), absorb X embers, chain X, X close calls, draw a move. Boss levels (x-5) start with "dispel the boss".
- Stars are goals done (max 3), shown as you leave the level; 2 stars pay +50 embers, 3 stars +100 (`STAR_BONUS`).
- Moves (`logLoop`, guides in `guideLoop`: after any petal-sized loop, dashed ghost loops show what to draw next: the goal's move, else the next rung of the ladder figure 8 → three-leaf → four-leaf, saved as `moveNext`): figure 8 (two loops back to back, opposite ways round), three- and four-leaf clovers (petals the same way round, evenly spaced around the point they cross). Each pays embers (figure 8: 25, three-leaf: 100, four-leaf: 250, dropped as 25 pickups worth 1/4/10 each) and light. The tutorial ends with a practice step for each move, with no shadows; tutorial embers are banked.
- Bosses (`spawnBoss`): a giant version of the world's signature shadow (a giant wisp in world 1) with 4-8 hit points; each loop around it adds a glowing crack (`drawBossCracks`), says how many loops are left and calls in minions. Bosses never fade; an arrow at the screen edge points to an off-screen boss (`drawBossPointer`).

## Store extras (v1.44)
- Extra shield: bought one at a time, no limit, 60 + 25 per one bought before (`shieldPrice`, `shieldsBought`); start over wipes them.
- Pulse upgrade is endless (`endless`, `value(l)`, `price(l)` in `src/upgrades.js`): 3 + level charges, reach 290 +30 for the first 3 levels, price 200 x 1.75^level.
- Each trail style has a power (`tail()`): Smooth closes loops from farther (34 vs 24), Sparkle dust picks up embers the trail touches (not while red), Comet flies 10% faster, Dotted ribbon +2 beads (`trailTime`), Frost line slows shadows touching the trail to half for 2s (`s.frost`), Blaze +2 embers per dispelled shadow, Storm stuns shadows around each closed loop.

## Leaderboards
- Two all-time RUN boards (`rundot/leaderboard.config.json`): mode `level` (highest level reached, shown as world-level) and mode `embers` (lantern total). Sent from the results screen and when the board opens (`postBests`); `src/run.js` holds repeats to one per minute per mode. On F12 it uses the shared board (`"leaderboard": "shared"`, generated nicknames).
- Mimics hide as red embers (`SPR.mimic`); real embers are never red.

## Analytics (v1.38)
- `src/analytics.js` wraps the RUN SDK (`track`, once-ever funnel steps, error capture). F12's shim drops every analytics call, so the kids' version sends nothing.
- Boot triad: `load_started` (top of `src/run.js`, `bootAt`), `load_finished`, `first_tap`. Then `session_start`, and `session_end` (`screen`, `trigger`, `duration_seconds`) when the page is hidden or RUN quits; coming back sends a new `session_start` with `resumed`.
- RUN standard names: `tutorial_complete` (first finish or skip) and `session_end`. Others: level_start / level_complete / level_failed / level_abandoned, boss_defeated, move_drawn, shop_opened, upgrade_bought, look_bought, ad_requested / ad_shown / ad_failed / ad_offer_shown / ad_reward_granted, setting_changed, slow_device, tutorial_skipped / tutorial_abandoned, error_occurred.
- Funnels (once per player, marks in the save as `fmarks`; only players who started on v1.38+, flag `ftue`): `ftue` (order 1, 11 steps from load to clearing 1-3, list `FTUE`) and `tutorial` (order 2, one step per tutorial step plus `tut_finished`, list `TUTORIAL`). Never rename or renumber shipped steps; add new ones at the end or start a new funnel name.
- Read data: `RUNDOT_BETA_FEATURES=1 rundot analytics export funnel_steps_30d --game-id mtWSpsW2s1G0EBHb9ZmT` (also retention_by_platform_30d, platform_mix_30d, custom_event_metrics_30d).
- Coach profile: `rundot/creator-profile.md`. RUN's AI skills are in the repo's `.claude/skills/`.

## Ads
- Interstitial after every 3rd level, at the end of the zip before the next circle starts (`zipUpdate` → `showAd(interstitialAd, …)`).
- Rewarded continue on death, once per attempt (`tryRevive()` → `showAd(rewardedAd)`): revive at 50 glow, shockwave, 3s invulnerable.

## Likely next steps
- Tuning lives in: glow decay in `update()`, spawn weights in `rollKind()`, shadow stats in `KINDS`, bounty sizing in `newBounty()`.

## RUN.world

- Game id `mtWSpsW2s1G0EBHb9ZmT` (`game.config.prod.json`), private for now.
- Deploy: `npm run build` then `rundot deploy` (CLI at `%LOCALAPPDATA%/Programs/Rundot`; in Git Bash `export PATH="$PATH:$LOCALAPPDATA/Programs/Rundot"`).
- SDK docs: `node_modules/@series-inc/rundot-game-sdk/docs`. Browser storage is blocked in RUN, so saves go through `appStorage` (`src/run.js`, one `save` key).
- Ads are real RUN ads (rewarded continue, interstitial every 3rd level). Where `capabilities.ads` is false (web, F12) the continue is free, once per level.
- `public/thumbnail.jpg` (512x512) is required for deploy.

## F12 Games

This game is also on F12 Games (https://games.f12crowd.com/games/lumen/), built from the same code
with `npm run build:pwa` (the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`).
- When Claude runs `rundot deploy` (private or `--public`), a hook uploads the F12 version too.
- From a terminal, use `npm run release` to deploy RUN and F12 together (`-- --pwa` or `-- --run` for one side).
- After adding a new RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.

## Worlds and shadows (v1.16)
- 10 worlds of 5 levels each (`WORLDS`, cycling after level 50). Each world has a floor pattern (`decor`) and a music theme (`THEMES`); every level plays its own song (`SONGS[world][level-in-world]`, composed in `src/compose.js`; the first four worlds keep their hand-written song for level x-1).
- World 1 introduces the original five shadows one level at a time. Each later world brings one signature shadow (`WORLDS[i].sig`): drifter, cinder, thorn, frostbite, mimic, flicker, shroud, twin, hollow. Shapes are in `src/silhouettes.js`; behaviors are in the shadow loop in `update()`.
- `levelRoster(n)`: after world 1, each level sends exactly 5 kinds: the wisp, the world's signature, and 3 earlier kinds picked per level. Spawns and bounties only draw from the roster.

## Menus and settings (v1.29)
- Pause menu: Resume, then tiles for Shadows (`openShadows`: every kind you've met with its animated portrait from `drawPortrait`, unmet ones locked), Settings and Restart.
- Settings → Edit layout (`openEdit`, like Stillness of Giants): drag the light bar, sound/pause buttons, goals, pulse, shield and boss bar to move them; pinch or the Size slider resizes (60-180%), Opacity fades (25-100%). Saved as `hud` per orientation (`tall`/`wide`), positions as screen fractions (`HUD_EL`, `placeHud`).
- Shadows never outrun you: in the shadow loop their own speed is capped at 80% of the spark's top speed (knockback while stunned is exempt).
- Settings → Move hints Show/Hide (`hints`, default on) turns off the dashed move guides in `guideLoop`; the tutorial always shows them. Finishing the tutorial the first time switches hints off and says so (`notice`).
- Goal bar (`#gline`, `paintGoals`): full width under the light bar, no tap and no fading. The current goal and its count (`goalCount`) on the left, embers toward the target on the right, and a fill line along the bottom (`--fill`). The tutorial has a step that shows a demo goal and the ember count (demo goals never complete: `goalDone` returns in the tutorial).
- Settings → Graphics High/Low (`gfx`, default high; `LOWG` in `src/main.js`). Low is for slow tablets: canvas at 1x pixel density (`resize`), dispel glows and cinder embers drawn from ready-made sprites (`glowSprite`, `SPR.hazard`) instead of new gradients, no text blur (`blur()`), a third of the floor dust, and the light gradient filled only around the light. High is unchanged. On High, a one-time notice suggests Low if play runs under about 40 fps for 8s (`watchSpeed`, saved as `gfxTip`).
- Store and leaderboard: the heading, tabs and Done stay on screen; only the list (`#shopList`, `#boardList`) scrolls.
- Big floating words (`say(..., true)`) are used for a boss's loops-left count.
