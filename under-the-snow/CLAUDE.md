# Something Under the Snow

One-thumb survival game, made for the "Snow Surprise" winter jam: something tunnels under the snow and hunts you by your footsteps. The live game (`main`) is top-down and about grabbing flags; this branch is a test of a different game built on it (see "Rescue test").

Built with Vite (`index.html`, `src/main.js` game, `src/run.js` RUN SDK wrapper, `src/style.css`). All art is drawn in code on one canvas; all sound is made with WebAudio.

## Rescue test (branch `claude/under-the-snow-rescue`)
This branch turns the game into a rescue mission on a big scrolling map, in the tilted view. It is a test: it is not on `main`, RUN or F12, and the icon, thumbnail and F12 text still describe the flag game. **On this branch, the sections below about flags, floor pickups, money, run upgrades, the store and the leaderboard describe code that has been removed here** (it lives on `main` and `claude/under-the-snow-tilt`); the monster, the tilted drawing and the sound are the same code.

The mission: you're dropped at the bottom of the map. Find the scientist, the mechanic, the pilot and the military escort, each waiting in a building of their own, and lead all four to the helipad at the top. `G.mode` is `title | play | dying | over | won`.

- **Map and camera:** the snowfield is `MAP_W` x `MAP_H` world units (4400 x 5800; a phone shows about 470 x 1500). `cam` is the world point at the screen's top-left and follows you (`aimCamera`); both draw passes translate by it, and things off screen are skipped (`vis` in `draw`). `makeMap()` builds a new map every run: the start, the helipad (`G.pad`), the buildings (`G.huts`) and the trees and rocks (`G.scenery`, landmarks only, no collision).
- **Buildings (`G.huts`):** four `lab` huts hold the team (`role`, `found`), placed at random with minimum distances from the start, the pad and each other; `SUPPLY_HUTS` more (`cabin`, `shed`, `radio`) hold a chest, one of them always near the start. A footprint is `HUT_W` x `HUT_D`; you can only cross the walls at the door in the middle of the front (`canStep`, `DOOR`). While you're inside (`G.inside`): the roof and front wall fade (`h.see`), the leviathan can't hear you and can't grab you, and warmth drops at `INSIDE_LOSS` (half) of the standing rate whether you move or not. The cold is the only clock on staying inside; there is no siege.
- **Chests (`openChest`):** open once when you walk up to them and give one of: health kit (+`KIT_HEAL`), noisemaker, stun charge, hot drink (full warmth), weighted toward what you're short of.
- **The team (`ROLES`, `G.party`, `join`):** walking into a person's hut adds them to the train. They follow the path you walked (`G.path`, `pathBack`), `FOLLOW_GAP` apart (22, kept tight), and only move when you do. Skills work by themselves: scientist = a red arrow shows where each leviathan is; mechanic = noisemakers last 50% longer; pilot = everyone walks 10% faster; escort = fires a stun when a leviathan that's after you comes within `ESCORT_RANGE`, once every `ESCORT_EVERY` seconds.
- **Health (`G.hp`, `grab`):** no more one-hit deaths or extra lives. A grab costs `GRAB_HURT` (34 of 100), tosses the victim clear, dazes the leviathans and makes everyone ungrabbable for `SAFE_TIME`. It can only grab you, never the people following you (you can't steer them out of the way, and in testing about 3 in 4 grabs were of followers), and only while it is hunting, charging or lunging (one that is wandering or listening can pass right under you). At 0 health the jaws ending plays. Freezing still ends the run.
- **Stun gun (`fireStun`, `stun`, state `'stun'`):** the Stun button or F. It picks the nearest leviathan within `STUN_RANGE` and stops it for `STUN_TIME` seconds (sparks, circling stars, a countdown ring), after which it listens. Out of range it says TOO FAR and keeps the charge. You start with `START_STUNS`, carry up to `MAX_STUNS`.
- **Noisemakers:** as before; you start with `START_LURES` (2), carry up to `MAX_LURES`.
- **The leviathan on a big map:** it hears footsteps within `HEAR_R` (+`HEAR_PER` per follower). When it's wandering more than `DRIFT_R` (300, inside earshot) from you it heads your way, fast when very far, so it always turns up; it doesn't start doing that until `DRIFT_AFTER` seconds into a run. A faint dashed red ring on the snow shows its grab radius when it's close and after you.
- **Difficulty curve (`CURVE`, indexed by people found, 0 to 4):** it is always a little faster than you in a straight line, so you can't walk away from it: `speed` is 1.10x your normal walking speed with nobody found, rising to 1.25x with all four (`huntSpeed`). The pilot makes you 10% faster (`PILOT_SPEED`) and it only matches 6% of that (`PILOT_EDGE`), so with everyone it is about 1.2x your speed. Early on it is fair because it turns wide (`turn`), reacts slowly (`react`) and guesses badly (`guess`); those tighten a little per person. After it gives up listening it hears nothing for `rest` seconds (10 down to 6) and doesn't head your way: that is your window to get clear, and what makes a good hide pay off. The second leviathan wakes when the third person joins (`SECOND_BEAST_AT`) and hunts at `SECOND_SPEED` (0.94) of the first; lunges start only with all four (`LUNGE_FROM`).
- **How the curve was tuned:** `__test.startWith([role ids])` starts a run with part of the team, `__test.speed` runs several steps a frame, `G.grabs` counts grabs. A bot playing like an average person (0.3s reactions, stops when hunted nearby, stuns when it's nearly on them) took about 0.3, 0.0, 0.3, 0.4 and 0.8 grabs a minute at 0 to 4 people (before the retune: 0.0, 0.5, 2.1, 3.6, 3.0), and won 9 of 10 full missions in 2:00 to 3:46, usually losing some health. A bot that only walks and never stops is grabbed about twice a minute from the start (before: almost never at 0 people).
- **Tracker (`drawTracker`):** arrows at the screen edge, drawn in screen pixels after the world: one per person not yet found (their colour and letter), one for the helipad (H, gold once everyone is found), and with the scientist one per leviathan (red "!"). Each shows the distance (world units / 10, as metres). Arrows that would overlap slide along the edge. `__test.trackerArrows()` returns what was drawn.
- **Helipad:** reaching it with all four wins (`finish(true)`, time shown, best time saved as `bestTime`); without everyone it says who is missing.
- **HUD and title:** health and warmth bars, four party slots, an "Inside" tag, Stun and Throw buttons with counts. The title screen carries the mission briefing.
- **Testing hooks:** `__test.setMove(fn)`, `__test.stun()`, `__test.throwLure()`, `__test.grab()`, `__test.trackerArrows()`, `__test.startWith(ids)`, `__test.speed`, `__test.consts`, `__G`, `__C` (`CURVE`).
- **Demo build:** `npm run build:demo` makes `dist-demo/` (no RUN or F12 code); that is what the test artifact is made from.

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
