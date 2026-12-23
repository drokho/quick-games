---
name: gamedev-wisdom
creator: Melodyver aka TinySpaceGames from Faktorkombinat (faktorkombinat@googlemail.com)
description: Game design principles and case studies distilled from Wyatt Cheng's (ex-Blizzard, Diablo 3 / WoW raid design director,  on Instagram) short-form game-dev videos. Use when discussing game difficulty/balance, loot and RNG systems, boss/encounter design, playtesting, game feel/"juice", design-team collaboration, or career advice for game designers. Not a how-to for any specific engine — this is design judgment, not code.
---


# Game-Dev Wisdom (from Wyatt Cheng / candlesan)


Source: ~34 short Instagram Reels by Wyatt Cheng, a veteran game design director (StarCraft II, World of Warcraft raid encounters, Diablo 3 lead). Distilled here as reusable design heuristics, not trivia — apply them when helping design, balance, or critique a game.


## 1. Difficulty and balance are about *feeling*, not numbers


- **"How hard should your game be?" has nothing to do with difficulty — it's about what the player came to feel.** Decide the target feeling first, then pick numbers to match it:
  - Souls-like → the player wants to prove themselves against something brutal. Any smoothing of that wall isn't tension anymore, it's just friction they'll resent. Keep it hard.
  - Diablo-like (power-fantasy ARPG) → let smart gear/build choices carry the player through. Difficulty is a puzzle to out-build, not a wall to grind against.
  - Doom / God of War (power fantasy, action) → let the player feel unstoppable, but quietly rig near-loss moments (a clutch save at a sliver of health) so it still *feels* earned.
  - **Heuristic:** before tuning a single number, ask "what emotion is this encounter/system supposed to produce?" Design the number to serve that emotion, not an abstract curve.


- **RNG that's "fair" on average can still feel broken.** A 25% crit chance has a ~32% chance of missing 4 times in a row — mathematically correct, but it reads to the player as "the game is rigged." Fix: give randomness *state* instead of leaving every roll independent (a "marble bag" — like a deck of cards you draw from without replacement, refilled when empty: 2 red + 6 blue marbles for a 25% rate). This preserves the same long-run probability while eliminating long unlucky/lucky streaks. Nest marble bags within marble bags for compound distributions (e.g. pick a category, then an item within it).


- **Damage mitigation / armor formulas:** nearly every big RPG/MOBA (League, WoW, Diablo, Warframe, Dota) uses `%mitigation = Armor / (Armor + K)` instead of flat subtraction, because it scales survivability *linearly in number-of-hits-survived* even though the percentage curve looks like it has diminishing returns. Every +100 armor buys the same +10 extra hits survived, regardless of how much armor you already have — flat subtraction, by contrast, breaks down against fast/weak attacks (reduces to near-zero loss) vs. slow/strong ones (reduces to zero damage), creating balance chaos across different enemy archetypes.
  - **`K` is a free design knob, not a universal constant.** To pick it: choose nice round target armor values the player should have at reference levels/items, choose the mitigation % you want at that point, then solve for K algebraically. There's no "correct" K — it's reverse-engineered from the numbers you want players to see.


- **Loot drop tables should be built in iterations, each fixing the last's hidden flaw:**
  1. Naive: one flat weighted table (common items get many entries, legendaries get few). Breaks the moment you add new items — diluting the pool silently nerfs existing drop rates.
  2. Better: explicit rarity tables, roll rarity tier first (e.g. 2% legendary → only if missed, roll next tier down), *then* roll an item within that tier. This isolates rarity-rate tuning from the item count within each tier, so adding new epics doesn't silently change legendary odds.
  - Lesson generalizes: **separate the "how often" knob from the "which one" knob** whenever a table's contents are expected to grow over time (patches, DLC, live-service content).


## 2. Describe "fun" precisely — the 8 Kinds of Fun / MDA framework


"It's fun" tells your team nothing actionable. Use a vocabulary everyone can design against. From the MDA framework (Hunicke/LeBlanc/Zubek) and Riot's "8 Kinds of Fun":


| Kind of Fun | What it feels like | Example |
|---|---|---|
| **Sensation** | Pure physical/sensory pleasure, no story needed | Beat Saber — rhythm, kinesthetic movement, immediate audio/visual feedback |
| **Fantasy** | Being someone/somewhere else | Cyberpunk 2077 — you don't play V, you *become* V |
| **Narrative** | A story unfolding, with you as an active participant | Dispatch — you make the calls that shape the story, it's not just watched |
| **Challenge** | Mastery over an obstacle course | Cuphead — the game is gorgeous but what keeps you coming back is beating the wall. Note its progress-bar-on-death UI: shows how far you got, converting a "loss" into a visible micro-victory that spurs another attempt |
| **Fellowship** | Fun that exists only *between* people | It Takes Two — built entirely around 2-person cooperation; the mechanics don't work solo |
| **Submission** | Relaxing, low-mental-effort, almost hypnotic task completion | Vampire Survivors — filling bars, watching numbers go up, minimal decisions |
| **Discovery** | Exploration, uncovering the unknown | (not covered directly, but same taxonomy) |
| **Expression** | Self-expression through the game's systems | (not covered directly, but same taxonomy) |


**Use this at design-doc time:** instead of "make it fun," write "this system should produce Challenge" or "this moment should be Fellowship" — it tells collaborators what to actually build and what to cut.


## 3. Game feel ("juice") is an accumulation of small, deliberate details


- **Analyze game feel by stepping through reference footage frame-by-frame.** A single 3-second "satisfying" moment (e.g. harpooning a fish in *Dave the Diver*) typically stacks 8-10 small effects: the tool visually tracking aim, a wind-up/lean-back animation that sells force, knockback on impact, particle bursts, a reactive sub-animation (legs kicking = "struggle"), camera shake, and an easing-out camera move for closure. No single effect does the work — the *stack* does.
- **Responsiveness sometimes requires breaking classical animation rules on purpose.** Traditional animation (anticipation → action → follow-through) adds weight and believability, but anticipation delays the moment input registers on screen, which can make a game *feel* unresponsive even if the input itself was instant. Diablo 3's fix: skip anticipation on click — the character instantly snaps to the start of the action pose the frame input is received, and backfills the "wind-up" visually within the action itself. Speeding up an existing wind-up animation doesn't fix perceived responsiveness; it makes the whole animation look weightless *and* still doesn't solve the input-lag feeling. The fix is structural (what plays on input), not just faster timing.


## 4. Boss/encounter design case studies (WoW raid bosses, Diablo)


Recurring pattern: **pick the emotion first, then invent mechanics that produce it** — not the reverse.


- **Gruul the Dragonkiller** (WoW): designed to recreate the feeling of musical-chairs — an AoE ability that punishes clustering, forcing a scramble. The naive version is solvable by pre-assigning spread positions, so the designer deliberately exploited **client-server latency** (positions you see are slightly stale) to make spreading out unpredictable and tense, even for coordinated raids. A soft enrage timer (+15% boss damage every 30s) ensured a raid that lost players to the mechanic still faced rising pressure instead of becoming trivial.
- **Buru the Gorger**: a simple "walks toward a random player, explodes if not evaded" test of raid attentiveness. Lesson: optional/non-critical-path content can ship with known unfixed bugs (a pathing bug that let it get stuck) because players will simply skip encounters that don't gate rewards — not every bug is worth the engineering cost to fix.
- **Prophet Skeram**: players found an *unintended* tell (checking a hunter pet's mana) to distinguish the real boss from illusions, defeating the intended "identical copies" puzzle entirely. Lesson: **when players outsmart a mechanic through emergent, non-buggy means, that's not a bug to patch — it's the game working as a system**, even if it undercuts the original intent.
- **Instructor Razuvious**: forced raids to use Mind Control (a spell most players never put on their hotbar) by making it the only way to get a tank. Lesson: a mechanic that forces players to rediscover a rarely-used tool/ability can create a uniquely memorable moment — but weigh it against fairness if the tool is class-restricted.
- **Loatheb**: wanted healers to occasionally DPS instead of pure-healing. First attempt (stacking debuff that reduces heal effectiveness per cast) felt punishing and unfun — healing to save someone felt like "digging your own hole." Final shipped version (hard cap: one heal per healer per minute) was simpler and fairer. Lesson: **a punishing/stacking-penalty mechanic and a hard-cap mechanic can target the same design goal — the hard cap is often the more fun version** because it reframes scarcity as a resource to spend well, not a spiral to avoid.
- **Patchwerk**: needed to stress tanks, healers, *and* DPS simultaneously (most boss designs only stress 1-2 of the 3). Required building actual internal DPS benchmarks (pre-dates public parsing tools) by having top players beat on a target dummy, because the team had no empirical ceiling for "how much damage can a raid realistically output" otherwise. Lesson: **when a design assumption needs a specific numeric ceiling/floor, go get the real data — don't guess and patch later.**
- **"Set Monster" idea**: a mechanic (monsters lose a buff for the group when one dies) was prototyped for Diablo 3, didn't fit there, got shelved — then resurfaced successfully as a WoW raid mechanic (Anubisath Sentinels: each picks from a pool of abilities, forcing the raid to read and react live). **Lesson: a shelved idea isn't a bad idea — it may just be missing the right context.** Keep a backlog of "doesn't fit here" ideas instead of discarding them.
- **Magic Find (loot-chasing stat) is deceptively hard to design.** Three recurring failure modes: (1) invisible effect — if the player can't *perceive* the bonus working, it might as well not exist (humans detect *changes*, not constant states — fix with visible feedback: distinct color/audio/popup on an affected drop); (2) normalization — once a buffed rate becomes the baseline, it stops feeling special; (3) constant trade-off fatigue — forcing players to choose between power and loot *every time* is exhausting. Diablo 3's "Death's Breath" fixed all three by being a single, visually distinct, occasional decision point rather than an always-on stat you juggle.


## 5. Team collaboration & design leadership


- **Build trust by giving rope, not just vetoes.** On Diablo 3's follower system, Cheng's boss let an over-ambitious pitch go forward instead of killing it on day one, even suspecting it was overbuilt. Months later, cutting it back was accepted gracefully *because* trust had been banked. **The trust you build by being generous with other people's ideas is what lets you say "no, ship as-is" later, close to a deadline, without it becoming a fight.**
- **The Thomas-Kilmann model** is a useful mental map for creative disagreements: one axis is how much you assert your own position vs. accommodate the other person's. Near a deadline, high-assertiveness ("ship as is") is sometimes correct — but it only lands well if you've previously shown you *can* accommodate.
- **Don't dismiss pushback — find the problem underneath it.** When a teammate pitches something you instinctively dislike (e.g. "add more fast-travel points"), look for the *real* problem they're reacting to (e.g. "dying far from anything is tedious") and solve that problem with a better-fitting mechanic (e.g. extra respawn points that aren't fast-travel exploits). The teammate still feels heard, and the system stays cleaner.
- **Chicken and Pig:** in "ham and eggs," the chicken contributes eggs (cheap, repeatable) and the pig contributes itself (total commitment). When a decision is about *implementation specifics* (not whether the feature should exist at all), the person who will actually build it and live with the consequences — the pig — should get final say. Other opinions (chickens) are valuable input, but don't carry the same stake.
- **A designer's job is synthesis, not just idea generation.** Everyone on a team has good ideas; design leadership means merging them into one coherent vision and evaluating any new idea (e.g. "add an autoplay button") against *what experience this specific game is trying to deliver*, not against whether the idea is good in the abstract. An autoplay button is great for a strategy game about drafting/positioning (e.g. Teamfight Tactics) and actively harmful for a game whose core selling point is moment-to-moment combat feel.
- **Saying no early protects the project's focus.** Early in development, defer polish-tier feature requests (weapon mods, cosmetic variety) until core mechanics (movement feel, time-to-kill, core loop) are actually proven and locked. Every "not yet" is a statement about sequencing, not a rejection of the idea's merit.


## 6. Playtesting


- **A playtest is a "tissue test" — every player gives you one unrepeatable first impression.** Once someone has seen your UI/tutorial/first five minutes, they can never give you that same raw reaction again. Protect and prioritize first-impression data; don't waste it on half-finished builds if you can avoid it, but when you must, capture it carefully.
- **During the test, don't answer gameplay questions ("what does this button do?").** You won't be there to answer for the millions of real players later — if confusion happens in the test, that confusion *is* the result, not an obstacle to it.
- **Frame it for the tester up front:** "we are testing the game, not you. There's no wrong way to play." Removes self-consciousness that otherwise suppresses honest behavior.
- **Have someone other than the designer run the session.** Testers soften harsh feedback when the creator is sitting right there; a neutral facilitator gets more honest reactions. If you can't avoid being there, resist helping and limit yourself to "I'm noting this to review with the team later."


## 7. Career / getting into game design (useful when advising someone, not just building)


- **College major matters far less than making games on your own time.** Successful designers come from creative writing, architecture, law, psychology, economics, and more. The common thread is making games as a habit, not the credential.
- **It's always a good time to start — as a hobby.** Treat it like learning to cook at home before opening a restaurant: low stakes, high learning, and it's fine if it never becomes a career.
- **Your first game doesn't need to be good.** The value is in what you learn finishing something, not the output's quality. Pick one narrow angle (a new engine, a tiny match-3, a potato-shaped character) and ship *that*, rather than waiting for a worthy idea.
- **4 traits of a strong entry-level design candidate:** (1) genuine passion evidenced by self-directed work (mods, jams, a personal project) rather than only coursework; (2) ability to analyze *why* a game is fun with specific vocabulary (see the 8 Kinds of Fun above), not just "it's fun"; (3) ability to take critical feedback and iterate without folding immediately *or* refusing to budge; (4) empathy to design for audiences unlike yourself (e.g. "design a boss fight for a kids' game" or "a fitness app for seniors").


## 8. Problem-solving technique


**When stuck on a gnarly design problem, stop working and write (don't just think) three answers in a notebook:**
1. How would you explain the problem to a friend, in plain language?
2. What emotional response/experience are you actually trying to produce?
3. What similar problem have other games faced, and how did they solve it? (This is the argument for playing broadly and keeping a mental index of other games' solutions.)


Then close the notebook and do something else (walk, sleep, talk to people). Let the subconscious work on it instead of grinding. Caveat: other games' solutions are a *reference point*, not a template to copy — your context may differ enough that their fix won't transfer directly.


## 9. Solo-dev / self-management


- **Run your own project like you'd play a game: maintain a quest-log-style task list.** Every stray idea goes on the list immediately so it stops occupying working memory. Break large tasks down until each one fits in roughly 4 hours or less (an afternoon's work) — a vague giant task ("make the combat good") can't be picked up and finished, a concrete small one ("make the jump have 2 frames of hang-time") can.
- Pick the single most important next item from the list and do only that. The checklist structure is one every gamer already has intuition for — it's the same loop as any game's quest system, just pointed at yourself.

Source: shared on r/aigamedev; a fan-made summary, not written or endorsed by Wyatt Cheng or Blizzard.
