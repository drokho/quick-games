// Exhaustive level solver used by verify-levels.ts.
//
// "Joint" search: every self (each echo and you) picks a move every turn, and we
// breadth-first search over the whole world state. This is a relaxation of the real
// game (where each echo was recorded earlier, without the later selves around), so:
//   - if the joint search with k echoes finds nothing, k echoes are truly not enough;
//   - if it finds something, we check that the echo runs could really be recorded in
//     some order (the UI can't walk into walls and a captured run stops).
import { advance, cloneState, moveDir, newState, simulate, DV } from '../src/game/sim.ts';
import type { Dir, GuardMode, Move, ParsedLevel, SimState } from '../src/game/sim.ts';

const ALL: Move[] = ['W', 'U', 'D', 'L', 'R'];

function movesFor(lv: ParsedLevel, x: number, y: number): Move[] {
  return ALL.filter((m) => m === 'W' || lv.tiles[y + DV[m][1]]?.[x + DV[m][0]] !== '#');
}

const DIRS: Dir[] = ['U', 'R', 'D', 'L'];
const MODES: GuardMode[] = ['patrol', 'chase', 'search', 'return'];

/**
 * Compact codec for everything that matters for the future (not the turn number:
 * reaching a state earlier is always at least as good). Echoes are interchangeable,
 * so they are stored sorted.
 */
function makeCodec(lv: ParsedLevel, nEchoes: number) {
  const lootIdx = new Map(lv.lootStarts.map((p, i) => [`${p.x},${p.y}`, i]));
  const dropIdx = new Map(lv.drops.map((p, i) => [`${p.x},${p.y}`, i]));
  const safeIdx = new Map(lv.safes.map((p, i) => [`${p.x},${p.y}`, i]));
  const doors = Object.keys(newState(lv, 0).doorsOpen).sort();
  const gl = (lv.def.guards ?? []).map((g) => g.route.length);
  const ml = (lv.def.marks ?? []).map((m) => m.route.length);
  const proto = newState(lv, nEchoes);
  const encode = (s: SimState): string => {
    const a: number[] = [s.live.x, s.live.y];
    let lm = 0;
    for (const k of s.loot) lm |= 1 << lootIdx.get(k)!;
    a.push(lm);
    let pm = 0;
    for (const k of s.delivered) pm |= 1 << dropIdx.get(k)!;
    a.push(pm);
    let cm = 0;
    for (const k of s.cracked) cm |= 1 << safeIdx.get(k)!;
    a.push(cm);
    let dm = 0;
    doors.forEach((d, i) => {
      if (s.doorsOpen[d]) dm |= 1 << i;
    });
    a.push(dm);
    for (const m of s.marks) a.push(m.x, m.y, DIRS.indexOf(m.facing), m.routeIdx % ml[m.id], m.hasPurse ? 1 : 0);
    for (const g of s.guards) {
      const mi = MODES.indexOf(g.mode);
      a.push(g.x, g.y, DIRS.indexOf(g.facing), g.routeIdx % gl[g.id], mi);
      if (mi === 0) a.push(0, 0, 0, 0, 0, 0);
      else a.push(mi === 1 ? g.target!.x : 0, mi === 1 ? g.target!.y : 0, mi === 2 ? g.searchLeft : 0, g.home.x, g.home.y, DIRS.indexOf(g.homeFacing));
    }
    const e = s.echoes.map((e) => (e.alive ? e.x * 64 + e.y : 4095)).sort((p, q) => p - q);
    a.push(...e);
    return String.fromCharCode(...a);
  };
  const decode = (k: string): SimState => {
    const s = cloneState(proto);
    let i = 0;
    const n = () => k.charCodeAt(i++);
    s.live.x = n();
    s.live.y = n();
    const lm = n();
    s.loot = lv.lootStarts.filter((_, j) => lm & (1 << j)).map((p) => `${p.x},${p.y}`);
    const pm = n();
    s.delivered = lv.drops.filter((_, j) => pm & (1 << j)).map((p) => `${p.x},${p.y}`);
    const cm = n();
    s.cracked = lv.safes.filter((_, j) => cm & (1 << j)).map((p) => `${p.x},${p.y}`);
    const dm = n();
    doors.forEach((d, j) => (s.doorsOpen[d] = !!(dm & (1 << j))));
    let taken = lv.lootStarts.length - s.loot.length + s.cracked.length;
    s.bonus = 0;
    for (const m of s.marks) {
      m.x = n();
      m.y = n();
      m.facing = DIRS[n()];
      m.routeIdx = n();
      m.hasPurse = n() === 1;
      if (!m.hasPurse && !lv.def.marks![m.id].honest) {
        if (lv.def.marks![m.id].optional) s.bonus++;
        else taken++;
      }
    }
    s.carried = taken;
    for (const g of s.guards) {
      g.x = n();
      g.y = n();
      g.facing = DIRS[n()];
      g.routeIdx = n();
      g.mode = MODES[n()];
      const tx = n(), ty = n(), sl = n(), hx = n(), hy = n(), hf = n();
      g.target = g.mode === 'chase' ? { x: tx, y: ty } : null;
      g.searchLeft = sl;
      g.home = g.mode === 'patrol' ? { x: g.x, y: g.y } : { x: hx, y: hy };
      g.homeFacing = g.mode === 'patrol' ? g.facing : DIRS[hf];
    }
    for (const e of s.echoes) {
      const v = n();
      if (v === 4095) {
        e.alive = false;
      } else {
        e.alive = true;
        e.x = v >> 6;
        e.y = v & 63;
      }
    }
    return s;
  };
  return { encode, decode };
}

/** A Set that can hold more than V8's ~16M entry limit. */
class BigSet {
  private shards: Set<string>[] = Array.from({ length: 64 }, () => new Set());
  size = 0;
  private shard(k: string) {
    let h = 0;
    for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0;
    return this.shards[h & 63];
  }
  add(k: string): boolean {
    const sh = this.shard(k);
    if (sh.has(k)) return false;
    sh.add(k);
    this.size++;
    return true;
  }
}

export interface JointResult {
  solved: boolean;
  /** Per-turn moves: [echo0, echo1, ..., live] */
  turns?: Move[][];
  states: number;
  aborted?: boolean;
}

export function jointSearch(lv: ParsedLevel, nEchoes: number, opts: { wantPath?: boolean; maxStates?: number; log?: boolean; accept?: (turns: Move[][]) => boolean } = {}): JointResult {
  const maxStates = opts.maxStates ?? 60_000_000;
  const { encode, decode } = makeCodec(lv, nEchoes);
  const start = newState(lv, nEchoes);
  const parent = new Map<string, [string, string]>();
  const seen = new BigSet();
  const k0 = encode(start);
  seen.add(k0);
  let frontier: string[] = [k0];
  let rejected = 0;
  for (let t = 0; t < lv.def.loopTurns && frontier.length; t++) {
    const next: string[] = [];
    for (const pk of frontier) {
      const s = decode(pk);
      const opts2: Move[][] = s.echoes.map((e) => (e.alive ? movesFor(lv, e.x, e.y) : ['W']));
      opts2.push(movesFor(lv, s.live.x, s.live.y));
      const idx = new Array(opts2.length).fill(0);
      const mv: Move[] = new Array(opts2.length);
      for (;;) {
        for (let i = 0; i < idx.length; i++) mv[i] = opts2[i][idx[i]];
        const ns = cloneState(s);
        advance(lv, ns, mv.slice(0, nEchoes), mv[nEchoes]);
        if (!ns.caught) {
          const k = encode(ns);
          if (ns.escaped) {
            if (!opts.wantPath) return { solved: true, states: seen.size };
            const turns: Move[][] = [mv.join('').split('') as Move[]];
            let cur = pk;
            while (cur !== k0) {
              const [p, m] = parent.get(cur)!;
              turns.unshift(m.split('') as Move[]);
              cur = p;
            }
            if (!opts.accept || opts.accept(turns)) return { solved: true, turns, states: seen.size };
            rejected++;
          } else if (seen.add(k)) {
            if (opts.wantPath) parent.set(k, [pk, mv.join('')]);
            next.push(k);
            if (seen.size > maxStates) return { solved: false, states: seen.size, aborted: true };
          }
        }
        let i = 0;
        while (i < idx.length && ++idx[i] >= opts2[i].length) idx[i++] = 0;
        if (i === idx.length) break;
      }
    }
    frontier = next;
    if (opts.log) console.error(`  t=${t + 1} frontier=${frontier.length} seen=${seen.size} rejected=${rejected}`);
  }
  return { solved: false, states: seen.size };
}

/**
 * Could a player actually record this run, with the earlier echoes already replaying?
 * The UI refuses moves into walls, and a captured run can't keep moving.
 */
export function recordable(lv: ParsedLevel, earlier: Move[][], run: Move[]): boolean {
  if (run.length > lv.def.loopTurns) return false;
  for (let t = 0; t < run.length; t++) {
    const s = simulate(lv, earlier, run.slice(0, t));
    if (!s.live.alive || s.escaped) return false;
    const mv = run[t];
    const d = moveDir(mv);
    if (d && lv.tiles[s.live.y + DV[d][1]]?.[s.live.x + DV[d][0]] === '#') return false;
  }
  return true;
}

/** Shortest live run that wins with these echo runs fixed (exhaustive BFS), or null. */
export function solveLive(lv: ParsedLevel, echoes: Move[][]): Move[] | null {
  const start = newState(lv, echoes.length);
  let frontier: [SimState, Move[]][] = [[start, []]];
  const seen = new Set<string>();
  const maxLen = Math.max(0, ...echoes.map((e) => e.length));
  for (let t = 0; t < lv.def.loopTurns && frontier.length; t++) {
    const next: [SimState, Move[]][] = [];
    const em = echoes.map((e) => (t < e.length ? e[t] : 'W'));
    for (const [s, path] of frontier) {
      for (const mv of movesFor(lv, s.live.x, s.live.y)) {
        const ns = cloneState(s);
        advance(lv, ns, em, mv);
        ns.turn = t + 1;
        if (ns.caught) continue;
        const p = [...path, mv];
        if (ns.escaped) return p;
        // Until every echo has finished its run, the turn number matters too.
        const h = (t + 1 < maxLen ? `${t + 1}#` : '') + stateKey(ns);
        if (seen.has(h)) continue;
        seen.add(h);
        next.push([ns, p]);
      }
    }
    frontier = next;
  }
  return null;
}

function stateKey(s: SimState): string {
  const g = s.guards.map((g) => `${g.x},${g.y},${g.facing},${g.routeIdx},${g.mode},${g.target?.x},${g.target?.y},${g.searchLeft},${g.home.x},${g.home.y},${g.homeFacing}`).join('|');
  const m = s.marks.map((m) => `${m.x},${m.y},${m.facing},${m.routeIdx},${m.hasPurse ? 1 : 0}`).join('|');
  const e = s.echoes.map((e) => `${e.x},${e.y},${e.alive ? 1 : 0}`).join('|');
  const d = Object.values(s.doorsOpen).map((o) => (o ? 1 : 0)).join('');
  return `${s.live.x},${s.live.y};${s.loot.join(' ')};${s.delivered.join(' ')};${s.cracked.join(' ')};${g};${m};${e};${d}`;
}

function fullKey(lv: ParsedLevel, s: SimState): string {
  const g = s.guards
    .map((g) => {
      const base = `${g.x},${g.y},${g.facing},${g.routeIdx % lv.def.guards![g.id].route.length},${g.mode}`;
      return g.mode === 'patrol' ? base : `${base},${g.target?.x},${g.target?.y},${g.searchLeft},${g.home.x},${g.home.y},${g.homeFacing}`;
    })
    .join('|');
  const m = s.marks.map((m) => `${m.x},${m.y},${m.facing},${m.routeIdx % lv.def.marks![m.id].route.length},${m.hasPurse ? 1 : 0}`).join('|');
  const e = s.echoes.map((e) => (e.alive ? `${e.x},${e.y}` : 'x')).join('|');
  const d = Object.values(s.doorsOpen).map((o) => (o ? 1 : 0)).join('');
  return `${s.live.x},${s.live.y},${s.live.alive ? 1 : 0},${s.caught ? 1 : 0};${s.loot.join(' ')};${s.carried};${s.delivered.join(' ')};${s.cracked.join(' ')};${g};${m};${e};${d}`;
}

/**
 * Exact search with n echoes: besides the final run, it simulates the world each echo was
 * recorded in (only the earlier echoes replaying, the echo itself as "you"). An echo that
 * is captured while being recorded can't move after that. Slower than jointSearch, but it
 * only allows what a player could really do.
 */
export function exactSearch(lv: ParsedLevel, n: number, opts: { maxStates?: number; wantPath?: boolean } = {}): JointResult {
  const maxStates = opts.maxStates ?? 40_000_000;
  // worlds[i] for i < n: recording of echo i; worlds[n]: the final run.
  const start = Array.from({ length: n + 1 }, (_, i) => newState(lv, i));
  const keyOf = (ws: SimState[]) => ws.map((w) => fullKey(lv, w)).join('#');
  const seen = new BigSet();
  const k0 = keyOf(start);
  seen.add(k0);
  const parent = new Map<string, [string, string]>();
  const keys = new Map<SimState[], string>([[start, k0]]);
  let frontier: SimState[][] = [start];
  for (let t = 0; t < lv.def.loopTurns && frontier.length; t++) {
    const next: SimState[][] = [];
    for (const ws of frontier) {
      const fin = ws[n];
      // An echo can keep moving only while its own recording is still going.
      const opts2: Move[][] = ws.slice(0, n).map((w) => (w.live.alive && !w.escaped ? movesFor(lv, w.live.x, w.live.y) : ['W']));
      opts2.push(movesFor(lv, fin.live.x, fin.live.y));
      const idx = new Array(opts2.length).fill(0);
      const mv: Move[] = new Array(opts2.length);
      for (;;) {
        for (let i = 0; i < idx.length; i++) mv[i] = opts2[i][idx[i]];
        const nws = ws.map((w, i) => {
          const c = cloneState(w);
          if (i < n) {
            if (c.live.alive && !c.escaped) advance(lv, c, mv.slice(0, i), mv[i]);
            else advance(lv, c, mv.slice(0, i), 'W');
          } else advance(lv, c, mv.slice(0, n), mv[n]);
          return c;
        });
        const f = nws[n];
        if (!f.caught) {
          if (f.escaped) {
            if (!opts.wantPath) return { solved: true, states: seen.size };
            const turns: Move[][] = [mv.slice()];
            let cur = keys.get(ws)!;
            while (cur !== k0) {
              const [p, m] = parent.get(cur)!;
              turns.unshift(m.split('') as Move[]);
              cur = p;
            }
            return { solved: true, turns, states: seen.size };
          }
          const nk = keyOf(nws);
          if (seen.add(nk)) {
            if (opts.wantPath) {
              parent.set(nk, [keys.get(ws)!, mv.join('')]);
              keys.set(nws, nk);
            }
            next.push(nws);
            if (seen.size > maxStates) return { solved: false, states: seen.size, aborted: true };
          }
        }
        let i = 0;
        while (i < idx.length && ++idx[i] >= opts2[i].length) idx[i++] = 0;
        if (i === idx.length) break;
      }
    }
    frontier = next;
  }
  return { solved: false, states: seen.size };
}
