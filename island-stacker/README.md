# Island Stacker (RUN.world build)

A 3D stacking game on a tiny island, made for the RUN.world "Tiny Worlds" theme.
Built with Vite, three.js, cannon-es and the RUN SDK.

## How it plays

- Pick a piece from the machine, drag to aim, let go to drop. Pieces stick where they land, but tall towers bend and can break.
- Each level has a yellow **par ring**, halfway between the heights of its first and second stars. Grab at least one star (a new one or one you already have), then build past it and hold to beat the level and unlock the next. Tap **Finish level** to bank it, or keep building.
- The lilac **exceptional ring** is the top goal. Any exceptional level puts you on the leaderboard.
- Worlds cycle by level: Sea, BBQ, Moon, Hedgehog, Sky, Lemonade, then Sea again. Each level's stars and rings sit a little higher than the last.
- Score on the board: exceptional levels × 1000 + total best height in metres (up to 999).

## Run it locally

    npm install
    npm run dev

Outside the RUN app, SDK calls (save, leaderboard, haptics, analytics) use local mocks.

## Put it on RUN.world (run these on your own computer)

1. Install Node.js 20+ and the RUN CLI:

       curl -fsSL https://github.com/series-ai/rundot-cli-releases/releases/latest/download/install.sh | bash

2. Sign in (opens your browser):

       rundot login

3. From this folder, register the game, build and deploy:

       npm install
       rundot init --name "Island Stacker" --description "Stack a tower on a tiny island without tipping it over." --build-path ./dist
       npm run build
       rundot deploy

   Keep the `game.config.prod.json` that `rundot init` writes. `rundot deploy` prints a private share link and QR code.

4. Optional, later: `rundot game set-public` submits it for review so it can appear publicly and count for jam leaderboards.

To refresh the SDK docs in `rundot/docs/` run `npx rundot-sdk-setup -y`, and to reinstall the agent skills run `rundot skills install --agent claude`.

## F12 Games

The same game also builds as an installable web app for games.f12crowd.com, using the
platform in the `drokho/f12-games` repo. That repo must sit next to this folder as `../f12-games`.

    npm run build:pwa                     # F12 web app in dist-pwa/
    node ../f12-games/tools/serve.mjs .   # local copy of the site (needs PHP)
    npm run release                       # deploy to RUN and upload to F12 Games
    npm run release -- --pwa              # F12 Games only

Uploads need `../f12-games/.env.deploy` with the FTP login. Settings are in `f12.config.json`;
the leaderboard is the shared F12 board.
