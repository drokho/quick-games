// Proves every level is beatable with exactly parEchoes echoes, and not with fewer.
//   node scripts/verify-levels.ts [id,id,...] [--quick] [--main | --prequel | --side | --finale]
// Checks every campaign (main story, "The Honest Man" prequel, side jobs, finale) unless told one.
// Side jobs and finale stages are checked without gear, with a `&` cracking on a plain bump. Side
// jobs' "fewer echoes can't win" proof is capped (gear can beat par there anyway), so a search that
// runs out of room is reported, not failed; the finale's par is proven in full, like the story's.
// For each level:
//  1. the known echo runs in level-solutions.ts can be recorded in order (the UI can't walk
//     into walls, and a captured run stops), and an exhaustive search finds a live run that
//     wins with them -> parEchoes is enough;
//  2. an exhaustive search over every move of every self at once finds no win with
//     0 .. parEchoes-1 echoes -> parEchoes is the minimum. It first tries a relaxed search
//     (echoes not bound by how they were recorded); if that finds a "win", an exact search
//     that also simulates each echo's recording settles it.
//     (--quick skips this part.)
import { levelsFor } from '../src/game/campaigns.ts';
import type { CampaignId } from '../src/game/campaigns.ts';
import { moveGear, parseLevel, simulate } from '../src/game/sim.ts';
import type { Move } from '../src/game/sim.ts';
import { exactSearch, jointSearch, recordable, solveLive } from './solver.ts';
import { ALL_SOLUTIONS as SOLUTIONS, GEAR_SOLUTIONS } from '../src/game/solutions.ts';

const args = process.argv.slice(2);
const quick = args.includes('--quick');
const only = args.find((a) => !a.startsWith('--'));
const ALL: CampaignId[] = ['main', 'prequel', 'side', 'finale'];
const picked = ALL.filter((c) => args.includes(`--${c}`));
const campaigns: CampaignId[] = picked.length ? picked : ALL;
// `proven`: par must be proven minimal in full (story jobs and the finale; side jobs are capped).
const LEVELS = campaigns.flatMap((c) => levelsFor(c).map((def) => ({ ...def, proven: c !== 'side' })));
const ids = new Set<string>();
for (const l of LEVELS) {
  if (ids.has(l.id)) {
    console.log(`✗ duplicate level id ${l.id}`);
    process.exit(1);
  }
  ids.add(l.id);
}
let failed = false;
const fail = (msg: string) => {
  failed = true;
  console.log(`✗ ${msg}`);
};

for (const def of LEVELS.filter((l) => !only || only.split(',').includes(l.id))) {
  const lv = parseLevel(def, { autoCrack: true });
  const t0 = Date.now();
  const sol = SOLUTIONS[def.id];
  if (!sol) {
    fail(`${def.id}: no known solution in src/game/solutions.ts`);
    continue;
  }
  if (def.parEchoes > def.maxEchoes) fail(`${def.id}: parEchoes > maxEchoes`);
  const echoes = sol.map((e) => e.split('') as Move[]);
  if (echoes.length !== def.parEchoes) fail(`${def.id}: known solution uses ${echoes.length} echoes, par is ${def.parEchoes}`);
  const bad = echoes.findIndex((e, i) => !recordable(lv, echoes.slice(0, i), e));
  if (bad >= 0) {
    fail(`${def.id}: echo ${bad + 1} can't be recorded`);
    continue;
  }
  const live = solveLive(lv, echoes);
  if (!live) {
    fail(`${def.id}: no live run wins with the known echoes`);
    continue;
  }
  const lower: string[] = [];
  if (!quick) {
    for (let n = 0; n < def.parEchoes; n++) {
      // The fast relaxed search first; if it finds a "win", check exactly (it may be one no
      // player could record).
      const cap = def.proven ? {} : { maxStates: 1_500_000 };
      let r = jointSearch(lv, n, cap);
      let how = 'relaxed';
      if (r.solved) {
        r = exactSearch(lv, n, cap);
        how = 'exact';
      }
      if (r.solved) fail(`${def.id}: beatable with only ${n} echo(es)`);
      else if (r.aborted && !def.proven) lower.push(`${n}: unproven (${how} search capped at ${r.states} states)`);
      else if (r.aborted) fail(`${def.id}: search with ${n} echo(es) gave up after ${r.states} states`);
      else lower.push(`${n}: no (${how}, ${r.states} states)`);
    }
  }
  console.log(`✓ ${def.id}: ${def.parEchoes} echo(es), live ${live.length}/${def.loopTurns} turns [${Date.now() - t0}ms]${lower.length ? `  fewer echoes -> ${lower.join(', ')}` : ''}`);
  echoes.forEach((e, i) => console.log(`    echo ${i + 1}: ${e.join('')}`));
  console.log(`    live:   ${live.join('')}`);
}
// Gear runs for side-job bounties (replayed exactly, gear moves included).
for (const g of GEAR_SOLUTIONS.filter((g) => LEVELS.some((l) => l.id === g.id) && (!only || only.split(',').includes(g.id)))) {
  const def = LEVELS.find((l) => l.id === g.id)!;
  const lv = parseLevel(def, { autoCrack: true });
  const log: string[] = [];
  // Echo strings may hold gear moves too (an echo that picked a lock replays the pick).
  const toMoves = (e: string) => (e.match(/[PX!][UDLR]|[SN]@\d+,\d+|[UDLRW]/g) ?? []) as Move[];
  const s = simulate(lv, g.echoes.map(toMoves), g.live as Move[], log);
  const gear = [...g.echoes.flatMap(toMoves), ...g.live].map((m) => moveGear(m as Move)).filter(Boolean);
  const seen = log.some((e) => e.startsWith('alert') || e.startsWith('caught'));
  if (!s.escaped || s.caught) fail(`${g.id} gear run (${g.note}) doesn't win`);
  else if (g.ghost && seen) fail(`${g.id} gear run (${g.note}) is seen`);
  else console.log(`✓ ${g.id} gear run: ${g.note} [${gear.join(', ') || 'no gear'}; ${g.echoes.length} echo(es), ${g.live.length} live moves]`);
}
process.exit(failed ? 1 : 0);
