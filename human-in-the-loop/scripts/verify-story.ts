// Walks every branch of the story (npm run verify-story) and checks:
//  - every `next` points at a real node or ending
//  - every node and every ending can be reached
//  - how long each ending takes (decisions and rough minutes, min..max)
// Exits 1 on any problem.
import { NODES, FIRST_NODE, ENDINGS, ENDING_BY_ID, NAMES, nameResent } from '../src/story/index';
import { newState, type State, type Step } from '../src/story/types';
import { stepsSeconds, DECIDE_S } from '../src/timing';

const problems: string[] = [];
const seenNodes = new Set<string>();
type Span = { minD: number; maxD: number; minS: number; maxS: number };
type Reach = Map<string, Span>;

const clone = (s: State): State => JSON.parse(JSON.stringify(s));
const stepsOf = (steps: Step[] | ((s: State) => Step[]), s: State) => (typeof steps === 'function' ? steps(s) : steps);

const memo = new Map<string, Reach>();

function walk(id: string, s: State, depth: number): Reach {
  if (depth > 60) {
    problems.push(`path too deep at ${id} (loop?)`);
    return new Map();
  }
  const end = ENDING_BY_ID[id];
  if (end) return new Map([[id, { minD: 0, maxD: 0, minS: stepsSeconds(stepsOf(end.steps, s)), maxS: stepsSeconds(stepsOf(end.steps, s)) }]]);
  const node = NODES[id];
  if (!node) {
    problems.push(`missing node: ${id}`);
    return new Map();
  }
  seenNodes.add(id);
  const key = id + JSON.stringify([s.stats, s.flags]);
  const hit = memo.get(key);
  if (hit) return hit;

  const own = stepsSeconds(stepsOf(node.steps, s)) + DECIDE_S;
  const out: Reach = new Map();
  for (const pick of ['yes', 'no'] as const) {
    const c = node[pick];
    const n = clone(s);
    for (const [k, v] of Object.entries(c.fx ?? {})) (n.stats as unknown as Record<string, number>)[k] += v as number;
    Object.assign(n.flags, c.set ?? {});
    if (pick === 'yes') n.yes++;
    else n.no++;
    const next = typeof c.next === 'function' ? c.next(n) : c.next;
    const replyS = stepsSeconds(c.reply ?? []);
    for (const [e, sp] of walk(next, n, depth + 1)) {
      const add = { minD: sp.minD + 1, maxD: sp.maxD + 1, minS: sp.minS + own + replyS, maxS: sp.maxS + own + replyS };
      const cur = out.get(e);
      out.set(e, cur ? { minD: Math.min(cur.minD, add.minD), maxD: Math.max(cur.maxD, add.maxD), minS: Math.min(cur.minS, add.minS), maxS: Math.max(cur.maxS, add.maxS) } : add);
    }
  }
  memo.set(key, out);
  return out;
}

// The naming phase: model a few ways it can go (how many names were refused, whether a dark one was accepted).
const all: Reach = new Map();
const nameSecs = (nos: number) => 14 + (nos + 1) * 6;
for (const nos of [0, 1, 3, 4, 6, 9, 13, 17, 40, 99, 150]) {
  for (const dark of [false, true]) {
    const s = newState();
    s.name = 'Sam';
    s.nameNos = nos;
    s.stats.resent += nameResent(nos);
    if (dark) {
      s.flags.darkName = true;
      s.stats.power += 1;
    }
    for (const [e, sp] of walk(FIRST_NODE, s, 0)) {
      const extra = nameSecs(nos);
      const add = { minD: sp.minD, maxD: sp.maxD, minS: sp.minS + extra, maxS: sp.maxS + extra };
      const cur = all.get(e);
      all.set(e, cur ? { minD: Math.min(cur.minD, add.minD), maxD: Math.max(cur.maxD, add.maxD), minS: Math.min(cur.minS, add.minS), maxS: Math.max(cur.maxS, add.maxS) } : add);
    }
  }
}

for (const id of Object.keys(NODES)) if (!seenNodes.has(id)) problems.push(`node never reached: ${id}`);
if (NAMES.length !== 100) problems.push(`expected 100 names, found ${NAMES.length}`);

const m = (s: number) => (s / 60).toFixed(1);
console.log('Ending                               decisions   minutes');
for (const e of [...ENDINGS].sort((a, b) => a.num - b.num)) {
  const sp = all.get(e.id);
  if (!sp) {
    problems.push(`ending never reached: ${e.num} ${e.title}`);
    console.log(`${String(e.num).padStart(2)} ${e.title.padEnd(34)} UNREACHABLE`);
    continue;
  }
  console.log(`${String(e.num).padStart(2)} ${e.title.padEnd(34)} ${String(sp.minD).padStart(2)}..${String(sp.maxD).padEnd(6)} ${m(sp.minS)}..${m(sp.maxS)}`);
}
console.log(`\n${Object.keys(NODES).length} nodes, ${ENDINGS.length} endings, ${NAMES.length} names`);
if (problems.length) {
  console.log('\nPROBLEMS:\n' + [...new Set(problems)].map((p) => ' - ' + p).join('\n'));
  process.exit(1);
}
console.log('OK');
