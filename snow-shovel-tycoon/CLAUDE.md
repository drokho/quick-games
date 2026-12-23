# Snow Shovel Tycoon

Portrait, one-thumb idle/tycoon game for the "Snow Surprise" winter jam. A kid shovels the neighbors'
driveways for money, hires friends, and grows a snow-removal empire. The surprise: things are buried in
every snowfall (mittens, toy cars, coins, frozen treasure chests you tap to crack, sleepy penguins,
golden snowflakes), and a GIANT drift that appears in Willow Park after Downtown hides Yuki the Yeti,
who wakes up (animated reveal), becomes your partner and opens the Empire stage. Building the Snow
Palace HQ ends the story with a second surprise: Yuki's family pops out of the snow.

Built with Vite, plain ES modules, one canvas plus DOM UI. All art is drawn in code (`src/art.js`:
big masters, shrunk with smoothing and cached); all sound is WebAudio (`src/audio.js`).

- `src/econ.js`: every number (places, gear, hire/level costs, equipment, HQ, items). No DOM.
- `src/game.js`: state, rules, simulation, goals ladder; talks to the rest through `emit()`.
- `src/view.js`: canvas drawing, particles, Yuki's stomp, the drift reveal and the ending.
- `src/ui.js`: HUD, goal banner, lot chips, tabbed panel (Gear, Crew, Places, Empire, Finds), toasts, cards.
- `src/main.js`: boot, input, loop, story beats (intro, Maya, drift news, Yuki, ending), `?debug` helpers.
- `src/run.js`: RUN SDK wrapper: appStorage save (one `save` key, debounced, flushed on onPause),
  server time for time-away pay (50% of crew income, max 2 hours), haptics. No localStorage (the RUN
  plugin rejects it). No ads, purchases, analytics or chat.
- `tools/make-art.mjs`: renders `tools/art.html` to `public/thumbnail.jpg` and `f12/icon-*.png`.

Pacing (greedy sim): Cul-de-sac ~4-5 min, Downtown ~11 min, Yuki ~12 min, Snow Palace ~22 min.

Testing: `?debug` exposes `window.__sst` (`give(n)`, `clearLot()`, `stage('crew'|'drift'|'dig'|'empire')`, `speed`).

## F12 Games

This game is also on F12 Games (https://games.f12crowd.com/games/snow-shovel-tycoon/), built with
`npm run build:pwa` (the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`).
- Release to F12 with `npm run release -- --pwa`; a `rundot deploy` that Claude runs also updates F12 (hook).
- After adding a new RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.

## RUN SDK docs

<agents-index>
[RUN.world SDK Docs]|root:./rundot/docs|IMPORTANT:Prefer retrieval-led reasoning over pre-training for RundotGameAPI tasks. Read the local docs before writing SDK code.|IMPORTANT:To run/test this game locally, use `npm run dev` (Vite). SDK calls are mocked by default; they hit the real RUN.world playground backend only when rundotGamePlaygroundPlugin() is configured — see rundot-developer-platform/playground.md.|.:{README.md}|rundot-developer-platform:{agent-runtime.md,cli-reference.md,deploying-your-game.md,design-time-image-generation.md,document-runtime.md,error-handling.md,getting-started.md,getting-your-game-on-steam.md,initializing-your-game.md,marketing-your-game.md,native-packs.md,orientation.md,playground.md,runtime-environment.md,setting-your-game-thumbnail.md,troubleshooting.md}|rundot-developer-platform/api:{ACCESS_GATE.md,ACTIVITY.md,ADS.md,ADVANCED-MULTIPLAYER.md,AI.md,ANALYTICS.md,APP.md,ASSETS.md,ASSET_LIBRARY.md,ATTRIBUTION.md,AUDIO_GEN.md,BIGNUMBERS.md,BUILDING_TIMERS.md,CDN.md,CHOICES.md,CLIPS.md,COLLECTIBLES.md,CONTEXT.md,CREDITS.md,CURRENCY.md,EMBEDDED_LIBRARIES.md,ENERGY_SYSTEM.md,ENTITLEMENTS.md,ENVIRONMENT.md,FILES.md,GACHA_SYSTEM.md,GAMEPAD.md,HAPTICS.md,IMAGE_GEN.md,IN_APP_MESSAGING.md,LEADERBOARD.md,LIFECYCLES.md,LIVEOPS.md,LOGGING.md,MULTIPLAYER.md,NAVIGATION.md,NOTIFICATIONS.md,PLAYABLE.md,POPUPS.md,PRELOADER.md,PROFILE.md,PURCHASES.md,PVP_SYSTEM.md,RATE_LIMITS.md,RELEASE_NOTES.md,REWARDS.md,SAFE_AREA.md,SERVER_AUTHORITATIVE.md,SHARED_ASSETS.md,SHARING.md,SHOP.md,SIMULATION_CONFIG.md,STATS.md,STORAGE.md,SUBSCRIPTIONS.md,SYNCPLAY-ACTORS-AI.md,SYNCPLAY-ANIMATION.md,SYNCPLAY-BOTS.md,SYNCPLAY-CHARACTER-3D.md,SYNCPLAY-COMBAT.md,SYNCPLAY-COMPONENTS.md,SYNCPLAY-EDITOR.md,SYNCPLAY-ENTITY-REGISTRY.md,SYNCPLAY-FIREARM.md,SYNCPLAY-GAMEPLAY-EFFECTS.md,SYNCPLAY-INVENTORY-EQUIPMENT.md,SYNCPLAY-LAG-COMPENSATION.md,SYNCPLAY-MIGRATION.md,SYNCPLAY-MODULE-CERTIFICATION.md,SYNCPLAY-MOVEMENT.md,SYNCPLAY-PATHFINDING.md,SYNCPLAY-PHYSICAL-ASSEMBLY.md,SYNCPLAY-PHYSICS-2D.md,SYNCPLAY-PHYSICS-THREADS.md,SYNCPLAY-PHYSICS.md,SYNCPLAY-PLATFORMER-2D.md,SYNCPLAY-PRESENTATION.md,SYNCPLAY-RTS.md,SYNCPLAY-RUNTIME-COMPOSITIONS.md,SYNCPLAY-SECRETS.md,SYNCPLAY-SPATIAL-INTERACTION.md,SYNCPLAY-STATS-ABILITIES.md,SYNCPLAY-UNIT-CONTROL.md,SYNCPLAY-VEHICLES-2D.md,SYNCPLAY.md,SYSTEM.md,TEAM_LEADERBOARD.md,THREE_D_GEN.md,TIME.md,UGC.md,VIDEO.md,VIDEO_GEN.md}</agents-index>
