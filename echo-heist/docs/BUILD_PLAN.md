# Echo Heist: Build Plan (v2 "open city")

Story: see `STORY.md`. This file is the engineering plan and the decisions made for it.

## Decisions (chosen by the dev team; change freely)

| Topic | Decision |
|---|---|
| Structure | Hub = **the Hideout** (storeroom above a laundromat). From it: the **City** (4 districts, each with a job board), the **Case Board**, **Gus's** (shop/fence), **Ruth** (lawyer), **Letters**. Main story jobs unlock in order per district; a district opens when the previous district's story jobs are done. Side jobs are optional and open with the district. |
| Story jobs | The existing 15 levels. Pure puzzle, no gear ("Bring nothing. You didn't."). Leaderboards (fewest moves, per-job times). |
| Side jobs | 2-3 per district (≈10 total), gear allowed, off the leaderboard. Each has 1-3 **bounties** (optional goals). Some give **bonus evidence** and are unlocked by buying a **tip** from Gus. |
| Evidence | Required: slip (market-3), manifest (docks-2), box key (manor-study), gala plan (vault-1). Bonus: harbor log (docks lockpick job), ledger page (manor safe job), alarm log (vault panel job), Ines's statement (market side job). |
| Ruth's fee | **$2,500** cash. Required evidence + fee unlocks Founders' Night. (Story jobs pay ≈$3,000 at 3 stars, side jobs/bounties/daily add more, gear costs some, so the fee asks for a little side work.) |
| Gear (Gus) | Consumable, one use per job, side jobs and finale only. Smoke bomb $120 (a guard in a 3x3 can't see for 3 turns). Noisemaker $80 (thrown to a tile within 3; nearest guard who can path there walks over to check). Lockpick $150 (open one door with no plate held). Soft shoes $200 (one job: guards' sight range -1). Max 3 gear items per job. |
| Minigames | **Lockpick** (set pins at the right moment), **Safe** (turn the dial, stop on the clicks; haptics + audio), **Panel** (rotate wire tiles to connect the circuit before time runs out). Triggered by tiles inside side-job and finale levels. Difficulty 1-3. Failing a minigame = an alarm (caught) only on difficulty 3; otherwise just retry with time lost. |
| Daily | **Daily Contract**: one story job + one modifier (no echoes beyond par-1 / under N moves / never seen / under T time), same for everyone each UTC day (server time), daily leaderboard (moves), reward $150. **Letter from Mom**: one per day (30 written; cycles), $25 tucked in. **Camel coat drop**: once a day the man in the camel coat appears as a mark in the next story job you play; lifting his wallet = $60. **Gus's fence**: sell loot overnight for +50% next day (or now at face value). **Streak**: consecutive days +$10/day up to +$70, one missed day forgiven. |
| Weekly | **Sunday with Theo**: each real Sunday a short scene; money set aside for Theo shows up. (Scenes 1-8 written; cycles.) |
| Notifications | Local only, opt-in on first daily feature use: "A letter from Mom arrived" (next day 6pm local), "Gus has your money" (fence ready). No guilt messages. |
| Hints | "A note from future-you": shows the first echo's path for the current story job (from `scripts/level-solutions.ts`). Get one by watching a rewarded video, or buy a pack of 5 for 50 RUN Bits (consumable entitlement). |
| Cosmetics | Echo colors (cyan default; gold, red, violet, green) and gaiter colors. Some for in-game cash ($300-600), two premium echo colors for 60 RUN Bits each (non-consumable). Cosmetics never affect gameplay. |
| Hideout upgrades | Cash: lamp $150, desk + Case Board frame $300, Theo's bunk $500, record player $400 (plays the soundtrack). Visual only (different hideout painting layers). |
| Prequel | "The Honest Man", job 1 free, jobs 2-7: 100 RUN Bits (non-consumable). Opens after Chapter 4 ("The Clipping"), or if already owned/played. |
| No | No energy/lives, no loot boxes, no forced ads, nothing purchasable that affects leaderboard jobs. |

## Module contracts

- `src/game/economy.ts` (save-backed, appStorage): cash spend/earn, gear inventory, cosmetics owned/equipped, hideout upgrades, evidence pinned, Ruth paid, bounties done, daily state (contract, letters, camel coat, fence, streak, Theo Sundays). Single owner: the hub.
- `src/game/gear.ts`: gear definitions. Gameplay effects in `sim.ts`.
- `src/game/hints.ts`: hint count/use/buy/watch-ad.
- `src/game/minigames.ts`: `startMinigame(scene, kind, difficulty): Promise<{ ok: boolean; ms: number }>` launches an overlay scene (`mg-lockpick`, `mg-safe`, `mg-panel`) on top of the paused caller.
- `src/game/jobs.ts`: job registry. `JobDef { id, district: 0-3, kind: 'story' | 'side' | 'finale', level: LevelDef, bounties?, evidence?, tipPrice? }`.
- `src/game/campaigns.ts`: `levelsFor(campaign)`; GameScene takes `{ index, campaign }`.
