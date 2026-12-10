// Level design helper: node scripts/design-level.ts <file.json | module#id> [maxEchoes]
// Finds the fewest echoes that win (exact search) and prints a solution.
import { readFileSync } from 'node:fs';
import { parseLevel } from '../src/game/sim.ts';
import type { LevelDef, Move } from '../src/game/sim.ts';
import { exactSearch, jointSearch, solveLive } from './solver.ts';

const [file, maxArg] = process.argv.slice(2);
let defs: LevelDef[];
if (file.endsWith('.json')) defs = [JSON.parse(readFileSync(file, 'utf8'))];
else {
  const [mod, id] = file.split('#');
  const m = await import(mod);
  defs = (Object.values(m).find((v) => Array.isArray(v)) as LevelDef[]).filter((l) => !id || id.split(',').includes(l.id));
}
for (const def of defs) {
  const lv = parseLevel(def, { autoCrack: true });
  for (let n = 0; n <= Number(maxArg ?? def.maxEchoes); n++) {
    const t0 = Date.now();
    const j = jointSearch(lv, n);
    if (!j.solved) {
      console.log(`${def.id}: ${n} echoes: no (relaxed ${j.states}) ${Date.now() - t0}ms`);
      continue;
    }
    const r = exactSearch(lv, n, { wantPath: true });
    if (!r.solved) {
      console.log(`${def.id}: ${n} echoes: no (exact ${r.states}${r.aborted ? ' ABORTED' : ''}) ${Date.now() - t0}ms`);
      continue;
    }
    const echoes = Array.from({ length: n }, (_, i) => r.turns!.map((t) => t[i]).join('').replace(/W+$/, ''));
    const live = solveLive(lv, echoes.map((e) => e.split('') as Move[]));
    console.log(`${def.id}: ${n} echoes: YES ${Date.now() - t0}ms  echoes=${JSON.stringify(echoes)} live=${live?.join('')} (${live?.length}/${def.loopTurns})`);
    break;
  }
}
