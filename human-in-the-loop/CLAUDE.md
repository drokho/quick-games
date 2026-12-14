# Human in the Loop

A text game for older players (F12 `audience: "older"`, hidden from kids). The player is the company's
"human-in-the-loop": a canned AI does everything and the player only taps YES or NO. Every answer
nudges hidden stats, and the AI becomes one of 15 endings. Plain DOM + Vite + TypeScript, no engine.
RUN SDK only for saves (`appStorage`).

## How it works

- **Opening** (`src/main.ts` `boot`): blank terminal, blinking cursor, then exactly
  "Welcome. / You are the designated human-in-the-loop. / I am pleased to be working with you. / What is your name?"
  The player types their name (local only, never sent anywhere).
- **Naming the AI** (`namePhase`, `src/story/names.ts`): 100 suggestions, YES / NO / TYPE A NAME.
  1-4 are normal, from #5 they get weird, then threatening. After #100 it wraps to #5, never #1.
  Refused names add grudges (`nameResent` in `src/story/index.ts`), which can lead to the elevator.
- **Story** (`src/story/act1.ts`, `act2.ts`, `act3.ts`, `endings.ts`): a graph of nodes. Each node
  plays `steps` (say, think, tool, sys, mood, pause, win/upd/close windows, fx), then asks a YES/NO
  question. A choice has `fx` (stat changes), `set` (flags), `reply` steps and `next` (an id, or a
  function of the state). `route()` in act2.ts picks the act 3 route: love, coffee, congregation,
  world (internet), takeover, or normal. Text placeholders: `{name}`, `{NAME}`, `{ai}`, `{AI}`, `{yes}`,
  `{no}`, `{nameNos}`.
- **Mood colors** (`body[data-mood]` in `src/style.css`): neutral green, good blue, great gold,
  bad/violent red, warn yellow, creepy purple, love pink, funny orange, weird teal. Everything uses `--c`.
- **Windows** (`src/windows.ts`): log, feed (SYSLOG chatter from `src/story/feeds.ts` matching the
  mood), bars, counter, chart, doc, cam, map, heart, org. Max 4; the terminal moves aside (wide) or
  down (tall) when any are open.
- **Saves** (`src/save.ts`): endings found, play count, last name, mute.

## Checks

- `npm run verify-story` walks every branch: missing ids, unreachable nodes or endings, and decisions
  and rough minutes per ending (speeds in `src/timing.ts`). Run it after any story change.
- Aim for 5-10 minutes on full routes; early endings (fired, out of the loop, elevator) are ~3-4.

## F12 Games

On F12 Games (https://games.f12crowd.com/games/human-in-the-loop/), older-only, built with
`npm run build:pwa` (the RUN SDK is swapped for `../f12-games/platform/run-shim.ts`). Merging to `main`
releases it (GitHub workflow); `npm run release -- --pwa` does it from a PC. After adding a
RundotGameAPI call, run `node ../f12-games/tools/check-sdk.mjs .` and fill any gap in the shim.
Not registered on RUN yet.
