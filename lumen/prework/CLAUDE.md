# Lumen

Glow-themed one-thumb mobile arcade game. You are a spark in the dark: your glow is your health, score and vision, and it drains faster the brighter you are. Brighter light also draws shadows from farther away.

Current state: a single self-contained `lumen.html` (canvas 2D + Web Audio, no dependencies, no build step). Open it in a browser to play.

## Core mechanics
- Floating joystick: touch anywhere, drag from that point to steer. Arrow keys/WASD and Space (pulse) on desktop.
- Embers restore glow; quick pickups chain with rising notes.
- Colored embers: cyan = pulse charge (stuns nearby shadows), violet = magnet (6s), gold = double light (6s).
- Near miss (shadow passes close without touching) = +5 glow.
- Lasso: your recent path (2.8s) is a live line; closing a loop snuffs shadows inside it.
- Shadow kinds, identified by eye color: wisp (lavender, basic), stalker (red, fast, attracted by high glow), brute (amber, needs two loops, 30 damage), leech (green, drains via tether, attracted by low glow), splitter (pink, splits into two wisps).
- Spawn mix depends on current glow; far-off shadows re-form as whatever the current glow attracts.

## Structure
- Levels numbered world-level (1-1 to 1-5). Levels 1–3 of each world need 2 bounties, 4–5 need 3. Each level starts at 50 glow. Difficulty scales with level number (`S.diff`).
- Bounties: "snuff a set over time" or "snuff N of a kind in one loop", with a timer. Missing one spawns 3 stalkers.
- Stars: 3 minus missed bounties, minus 1 if a continue was used.
- Four worlds, each with its own background tint, floor pattern and music: Violet Hollow (stars, A minor synthwave 118 bpm), Tidewater (waves, D minor 100 bpm), Emberfall (lava cracks, E minor 132 bpm), Verdant Deep (vines, 112 bpm). Worlds cycle after 4.
- Music is procedural Web Audio: per-world chords, melody, tempo, drum style and lead timbre. Glow drives a low-pass filter; below 25 glow only kick + bass play; hats double when 4+ shadows chase.
- Saved in localStorage: highest level, lantern total (lifetime embers), best time, mute.

## Ads (placeholders today)
- Interstitial after every 3rd level (`nextLevel()` → `showAd('inter', …)`).
- Rewarded continue on death, once per attempt (`showAd('reward', revive)`): revive at 50 glow, shockwave, 3s invulnerable, +10s on the active bounty.
- These two calls are where AdMob interstitial and rewarded ads go once the game is wrapped as a native app (e.g. Capacitor).

## Likely next steps
- Split `lumen.html` into modules (audio/music, world data, entities, render, UI) with a light build (Vite).
- Wrap with Capacitor for iOS/Android, add AdMob, haptics plugin (iOS has no `navigator.vibrate`).
- Tuning lives in: glow decay in `update()`, spawn weights in `rollKind()`, shadow stats in `KINDS`, bounty sizing in `newBounty()`.
