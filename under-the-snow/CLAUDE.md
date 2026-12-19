# Something Under the Snow

Top-down one-thumb survival game, made for the "Snow Surprise" winter jam. You cross a snowfield grabbing flags while something tunnels under the snow and hunts you by your footsteps.

Built with Vite (`index.html`, `src/main.js` game, `src/run.js` RUN SDK wrapper, `src/style.css`). All art is drawn in code on one canvas; all sound is made with WebAudio.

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

## Pickups
One lies on the snow at a time (`G.pickup`); the next appears `PICKUP_WAIT` seconds after the next flag (`placePickup`, `takePickup`). The first time you take each kind, a hint shows (`seen` in the save).
- Speed boost (yellow bolt): walk `BOOST_SPEED` times faster for `BOOST_TIME` seconds; a ring around you counts it down.
- Noisemaker (teal can): you start each run with one and carry up to `MAX_LURES`. The Throw button (bottom right), Space or E throws it `THROW_RANGE` the way you're facing (`throwLure`, `G.shot`). It rattles for `LURE_TIME` seconds (`G.lure`); while it does, every bulge goes for it and can't hear you. When it stops they listen, then wander.

## Tuning
Everything is at the top of `src/main.js` (`TUNE` and the constants above it). The first flags are gentle: it starts slower than you (86 against your 95), guesses badly, listens longer and reacts slower, and each flag takes some of that away (it passes your speed at flag 2 and reaches the old launch difficulty around flag 6). Tuned with bots: one that runs straight for flags and never stops gets 2-3 flags in about 11 seconds; one that stops when hunted nearby (and sidesteps lunges) lasts 20-100 seconds and gets 3-9 flags.

`window.__G` (state), `window.__T` (`TUNE`) and `window.__test` (`reset()`, `setMove(fn)` to drive the player from a script) are there for testing.

## Save and leaderboard
- `src/run.js` keeps one save blob in RUN `appStorage` (`best`, `muted`).
- One all-time board, mode `flags` (`rundot/leaderboard.config.json`), keep-best, sent from the game-over screen; the top 5 show there. On F12 it uses the shared board (generated nicknames).
- The game pauses on RUN's `onPause` and when the tab is hidden.

## Art
`f12/icon-*.png` and `public/thumbnail.jpg` (512×512, required by `rundot deploy`) are screenshots of a staged scene from the game itself, with the title added on the thumbnail.

## RUN.world
- Game id `E2TGoSgdT2flE9FFfxw4` (`game.config.prod.json`). Deployed public on 2026-12-18 (1.0.0, then 1.0.1 with the easier start and pickups); 1.0.2 on 2026-12-19 added the long-bodied monster, jaws, lunge and close calls; public versions go through RUN's review.
- Update it with `npm run build`, then `rundot deploy --public --bump patch --changelog "<notes>"` from this folder.
- Signing in from a cloud session: start `rundot login`, open the link it prints in a browser, and pass the `http://localhost:20000/callback?...` address the browser ends on to the waiting login with `curl`. The login only waits 5 minutes. The sign-in is gone when the session ends.

## F12 Games

This game is also on F12 Games (https://games.f12crowd.com/games/under-the-snow/), built with `npm run build:pwa`
(the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`).
- Release to F12 with `npm run release -- --pwa`; a `rundot deploy` that Claude runs also updates F12 (hook).
- After adding a new RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
