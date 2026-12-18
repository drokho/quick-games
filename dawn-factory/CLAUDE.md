<agents-index>
[RUN.world SDK Docs]|root:./rundot/docs|IMPORTANT:Prefer retrieval-led reasoning over pre-training for RundotGameAPI tasks. Read the local docs before writing SDK code.|IMPORTANT:To run/test this game locally, use `npm run dev` (Vite). SDK calls are mocked by default; they hit the real RUN.world playground backend only when rundotGamePlaygroundPlugin() is configured — see rundot-developer-platform/playground.md.|.:{README.md}|rundot-developer-platform:{agent-runtime.md,cli-reference.md,deploying-your-game.md,design-time-image-generation.md,document-runtime.md,error-handling.md,getting-started.md,getting-your-game-on-steam.md,initializing-your-game.md,marketing-your-game.md,native-packs.md,orientation.md,playground.md,runtime-environment.md,setting-your-game-thumbnail.md,troubleshooting.md}|rundot-developer-platform/api:{ACCESS_GATE.md,ACTIVITY.md,ADS.md,ADVANCED-MULTIPLAYER.md,AI.md,ANALYTICS.md,APP.md,ASSETS.md,ASSET_LIBRARY.md,ATTRIBUTION.md,AUDIO_GEN.md,BIGNUMBERS.md,BUILDING_TIMERS.md,CDN.md,CHOICES.md,CLIPS.md,COLLECTIBLES.md,CONTEXT.md,CREDITS.md,CURRENCY.md,EMBEDDED_LIBRARIES.md,ENERGY_SYSTEM.md,ENTITLEMENTS.md,ENVIRONMENT.md,FILES.md,GACHA_SYSTEM.md,GAMEPAD.md,HAPTICS.md,IMAGE_GEN.md,IN_APP_MESSAGING.md,LEADERBOARD.md,LIFECYCLES.md,LIVEOPS.md,LOGGING.md,MULTIPLAYER.md,NAVIGATION.md,NOTIFICATIONS.md,PLAYABLE.md,POPUPS.md,PRELOADER.md,PROFILE.md,PURCHASES.md,PVP_SYSTEM.md,RATE_LIMITS.md,RELEASE_NOTES.md,REWARDS.md,SAFE_AREA.md,SERVER_AUTHORITATIVE.md,SHARED_ASSETS.md,SHARING.md,SHOP.md,SIMULATION_CONFIG.md,STATS.md,STORAGE.md,SUBSCRIPTIONS.md,SYNCPLAY-ACTORS-AI.md,SYNCPLAY-ANIMATION.md,SYNCPLAY-BOTS.md,SYNCPLAY-CHARACTER-3D.md,SYNCPLAY-COMBAT.md,SYNCPLAY-COMPONENTS.md,SYNCPLAY-EDITOR.md,SYNCPLAY-ENTITY-REGISTRY.md,SYNCPLAY-FIREARM.md,SYNCPLAY-GAMEPLAY-EFFECTS.md,SYNCPLAY-INVENTORY-EQUIPMENT.md,SYNCPLAY-LAG-COMPENSATION.md,SYNCPLAY-MIGRATION.md,SYNCPLAY-MODULE-CERTIFICATION.md,SYNCPLAY-MOVEMENT.md,SYNCPLAY-PATHFINDING.md,SYNCPLAY-PHYSICAL-ASSEMBLY.md,SYNCPLAY-PHYSICS-2D.md,SYNCPLAY-PHYSICS-THREADS.md,SYNCPLAY-PHYSICS.md,SYNCPLAY-PLATFORMER-2D.md,SYNCPLAY-PRESENTATION.md,SYNCPLAY-RTS.md,SYNCPLAY-RUNTIME-COMPOSITIONS.md,SYNCPLAY-SECRETS.md,SYNCPLAY-SPATIAL-INTERACTION.md,SYNCPLAY-STATS-ABILITIES.md,SYNCPLAY-UNIT-CONTROL.md,SYNCPLAY-VEHICLES-2D.md,SYNCPLAY.md,SYSTEM.md,TEAM_LEADERBOARD.md,THREE_D_GEN.md,TIME.md,UGC.md,VIDEO.md,VIDEO_GEN.md}</agents-index>


# Dawn Factory: working notes

An idle factory game for the "Longest Night" theme. Rules live in `src/sim.js` (no SDK, no DOM); drawing, UI, saves
and sound in `src/main.js`. `node tools/balance.mjs [nights] [taps/s]` plays the game with a bot and prints how long
each night takes; re-run it after changing any number in `sim.js` (aim: first night ~6 min for the bot, a little longer
each night, The Longest Night ~15 min, endless nights after it growing gently). The bot doesn't play events (shooting
stars, auroras, flurries), so real players run a bit faster and a bit slower in places.

What changes from night to night lives in `sim.js`: `NEW_AT` (what each night unlocks, shown as a "New tonight" card),
`PERKS` (Rooster Feather perks; spending feathers never lowers the speed-up from feathers earned), `KEEPSAKES` (one per
dawn, drawn on the hill), the Moon Mirror (`side` machine from night 4) and the Snow Hare (helper from night 3). Night
skies (`skyKind` in `main.js`), shooting stars, auroras and snow flurries are drawn in code and only happen while the
game is open. Painted art is in `public/sprites/` (generated with `rundot generate image`, 3D animated-film style).

- After every `rundot deploy`, give the user the RUN.world share link the deploy prints and the version number.

## F12 Games

This game is also on F12 Games (https://games.f12crowd.com/games/dawn-factory/), built with `npm run build:pwa`
(the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`).
- Release to F12 with `npm run release -- --pwa`; a `rundot deploy` that Claude runs also updates F12 (hook).
- After adding a new RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
