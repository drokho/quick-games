# Creator Profile

## Goals & ambition
- Ambition level: side income (2026-11-11: "Something I'd like to earn money from")
- What they want out of this: earn money from Lumen on RUN; F12 stays a free kids' version
- Budget bucket: (not asked yet)
- Business nudge: wants it; coach toward the business directly and hold to the numbers

## The game
- Genre / core loop: one-thumb arcade. You're a spark whose glow is health, score and vision; draw loops with your trail to dispel shadows, grab embers, finish 3 goals per level. 50 levels in 10 worlds, bosses at x-5, figure-8 / clover moves, store with upgrades and looks.
- Target audience / persona: plays on phones; the creator's kids play it on tablets. Also on F12 Games (a kids' portal, no tracking or ads there).
- Current lifecycle stage: 1 — Telemetry, instrumented in 1.38.0 (2026-11-11) but not yet verified on a public build.
- Already in place: cloud save (appStorage), store with upgrades and cosmetics, two leaderboards, rewarded continue and an interstitial every 3rd level (RUN only), a tutorial with move practice, Graphics Low setting for slow tablets.
- Public status: submitted for review several times (latest 1.37.0 on 2026-11-06), but on 2026-11-11 `rundot game info` listed only a private release. 30-day traffic: 3 players, 5 sessions (web and mobile web).

## Key decisions
- 2026-11-06 — starting trail raised from 8 to 11 beads; the first boss (Umbra) was too hard to loop with the old tail.

## Check-in log
- 2026-11-09 — first coach session. Stage 1 (no telemetry). Suggested: instrument boot triad, tutorial_complete, session_end and a level funnel, then read the first numbers. Waiting on the creator's goals.
- 2026-11-11 — goal set: earn money. Added analytics (boot triad, session_end, tutorial_complete, level/ad/store events, ftue and tutorial funnels, error capture) in 1.38.0, deployed privately. Next: get a build public, play one live session, re-export funnel_steps_30d to confirm events land. Then FTUE and retention once ~50 sessions are in.
