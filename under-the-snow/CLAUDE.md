# Something Under the Snow

Top-down one-thumb survival game, made for the "Snow Surprise" winter jam. You cross a snowfield grabbing flags while something tunnels under the snow and hunts you by your footsteps.

Built with Vite (`index.html`, `src/main.js` game, `src/run.js` RUN SDK wrapper, `src/style.css`). All art is drawn in code on one canvas; all sound is made with WebAudio.

## How it plays
- Drag anywhere to walk (floating stick), or arrow keys / WASD. Letting go stops you.
- While you walk, every bulge knows exactly where you are (`state: 'hunt'`), turns toward you at a limited rate and is faster than you.
- When you stop, it charges (`'charge'`) at where it thinks you are: a point off to one side of you, farther off the farther away it was when you stopped (`TUNE.deaf`, `TUNE.hear`). A dark ring (`G.rings`) shows the spot. Stop too late and the spot is you.
- At that spot it stops and listens (`'listen'`, `TUNE.listen` seconds), then wanders off (`'wander'`).
- When you start walking again it takes a beat to react (`TUNE.react`) and speeds up slowly (`TUNE.grip`), which is your head start.
- Warmth: standing still loses `WARM_LOSS` a second, walking gains `WARM_GAIN`. At zero you freeze. Frost closes in from the screen edges as it drops.
- Flags are the score. Each one makes the bulges faster, sharper-turning and better at guessing (`huntSpeed`, `huntTurn`, `hearing`). A second bulge wakes at `SECOND_BEAST_AT` flags and a third at `THIRD_BEAST_AT`.
- Touching a bulge (`CATCH_R`) ends the run; so does freezing.

## Tuning
Everything is at the top of `src/main.js` (`TUNE` and the constants above it). It was tuned with bots: one that runs straight for flags dies in about 7 seconds; one that stops when hunted nearby lasts 25-60 seconds and gets 1-5 flags.

`window.__G` (state), `window.__T` (`TUNE`) and `window.__test` (`reset()`, `setMove(fn)` to drive the player from a script) are there for testing.

## Save and leaderboard
- `src/run.js` keeps one save blob in RUN `appStorage` (`best`, `muted`).
- One all-time board, mode `flags` (`rundot/leaderboard.config.json`), keep-best, sent from the game-over screen; the top 5 show there. On F12 it uses the shared board (generated nicknames).
- The game pauses on RUN's `onPause` and when the tab is hidden.

## Art
`f12/icon-*.png` and `public/thumbnail.jpg` (512×512, required by `rundot deploy`) are screenshots of a staged scene from the game itself, with the title added on the thumbnail.

## RUN.world
- Game id `E2TGoSgdT2flE9FFfxw4` (`game.config.prod.json`). Version 1.0.0 was deployed public on 2026-12-18 and is in RUN's review.
- Update it with `npm run build`, then `rundot deploy --public --bump patch --changelog "<notes>"` from this folder.
- Signing in from a cloud session: start `rundot login`, open the link it prints in a browser, and pass the `http://localhost:20000/callback?...` address the browser ends on to the waiting login with `curl`. The login only waits 5 minutes. The sign-in is gone when the session ends.

## F12 Games

This game is also on F12 Games (https://games.f12crowd.com/games/under-the-snow/), built with `npm run build:pwa`
(the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`).
- Release to F12 with `npm run release -- --pwa`; a `rundot deploy` that Claude runs also updates F12 (hook).
- After adding a new RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
