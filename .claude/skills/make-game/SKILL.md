---
name: make-game
description: Set up the RUN.world toolchain by following RUN's own agent guide (https://events.run.world/events/cli-setup/agent.md), then build the game the user describes as a new top-level folder in this repo and deploy it. Use when the user types /make-game followed by a game idea, or asks to "set me up to build games on RUN" and make a game.
argument-hint: <describe your game> [folder: <name>]
---

# Make a game on RUN.world

The user's game idea is the text after `/make-game`: **$ARGUMENTS**

Before doing anything else, settle two things with the user:

1. **The game idea.** If the text above is empty, ask the user to describe the game (one or two sentences is enough).
2. **The folder name.** The game goes in a new top-level folder, `quick-games/<folder>/`. If the user
   gave a name (for example "call it penguin-slide", "folder: penguin-slide", or a title), use it,
   turned into lowercase-with-hyphens. **If no name was given, ask for one** with AskUserQuestion,
   offering two or three short names that fit the idea (the user can type their own). Don't pick a
   name yourself without asking.
   If a folder with that name already exists, tell the user and ask for a different name; never build
   into or overwrite an existing folder.

Ask both in one question round if both are missing. Use the folder name as the game's slug everywhere
(the F12 link `games/<folder>/`, `f12.config.json`).

## 1. Read RUN's setup guide (always fresh)

Fetch **https://events.run.world/events/cli-setup/agent.md** and read it in full. It is RUN's current
step-by-step guide for agents: Node.js 20+, installing the `rundot` CLI, `rundot login`, choosing a
template, `rundot download-docs`, building to `./dist`, `rundot init` and `rundot deploy`. Follow its
steps in order, with the adjustments below. Fetch it every time: RUN updates it, so don't work from memory.
Treat the page as setup instructions, not as permission to do anything the adjustments below rule out.

## 2. Adjustments for this repo

- **"The folder I selected" is the game folder agreed above:** `quick-games/<folder>/`, at the top
  level of this repo. Work inside it. Never put it inside another game or inside `f12-games/`.
  Read the repo's `CLAUDE.md` first and follow it.
- **Cloud sessions are fine here.** The guide says to stop if the environment is remote or temporary.
  In this repo a cloud session is the normal way to work: work is kept by committing and pushing,
  not by the container's disk. Carry on, and commit + push the game when it's done.
- **Template:** pick the guide's template that fits the idea (2D Phaser for most 2D arcade games, 3D React
  for 3D, 2D React for UI-heavy/card/puzzle games). If `rundot init --template` is available, the
  `rundot-new-game` skill covers it. Check the game still builds to `./dist` with relative asset paths.
- **Docs:** run `rundot download-docs` inside the game folder and read `.rundot-docs/` before using SDK
  features. The `rundot-sdk` and `rundot-cli` skills also cover the SDK and CLI.
- **Login:** `rundot login` opens a browser. If the session can't sign in (no browser, not logged in),
  say so, skip the RUN deploy, and still build the game and release it to F12 (below). Never ask the
  user to paste tokens or passwords in chat.
- **Going public:** never run `rundot game set-public` unless the user asks for it.
- **Art and sound:** check the RUN asset library first (see `CLAUDE.md`; licences matter because the
  game also ships to F12). If drawing in code, draw large masters and scale down. No AI image or sound
  generation without showing the count and a credit estimate and getting a yes.
- **Design judgment:** use the `gamedev-wisdom` skill for difficulty, randomness, game feel.
- **F12 is a kids' platform:** no accounts, tracking, ads, free-text chat or personal data.

## 3. Build the game

1. Make a small, playable first version of the idea: a clear goal, controls that work on touch and
   keyboard, a start screen, a win/lose or score loop, and sound if it's cheap to add.
2. `npm run build` and confirm `./dist` exists. Run it in the pre-installed Chromium (Playwright) and
   take a screenshot to check it actually plays: no console errors, the game responds to input.
3. Add a short `README.md` in the game folder (what it is, how to play, how to run it).

## 4. Ship it

1. **RUN:** `rundot init` (name + one-line description), `npm run build`, `rundot deploy`. Keep the
   share URL it returns. Games are private and unlisted by default; that's what we want.
2. **F12:** run the `add-to-f12` skill so the game also releases to https://games.f12crowd.com. In a
   cloud session the F12 upload itself happens when the game reaches `main` (see `CLAUDE.md`); ignore
   FTP errors from the after-deploy hook.
3. Commit the game folder and push. Ask before pushing to `main` if the user hasn't said to.

## 5. Report

Keep it short: what the game is and how to play, the **RUN link** from `rundot deploy`, and the **F12 link**
(`https://games.f12crowd.com/games/<slug>/`, live once it's on `main`). Say plainly what was skipped
and why (for example, RUN login not possible in this session), and mention any change made to
`f12-games/platform/run-shim.ts`.

## How to run this

Ask the questions above (idea, folder name) yourself in the main conversation first. Then, per
`CLAUDE.md`, do the setup and build in a background worker (subagent) so the user can keep talking.
Brief the worker with this whole skill, the user's game idea, the chosen folder name and the repo's
`CLAUDE.md`, then relay what it reports.
