// Deterministic, turn-based simulation for Echo Heist.
// The whole game state at any turn is a pure function of
// (level, recorded echo move lists, live move list). That is what lets
// echoes replay exactly, and makes undo trivial: re-simulate with one fewer move.
import type { MinigameKind } from './minigames';

export type Dir = 'U' | 'D' | 'L' | 'R';
/**
 * Special moves, recorded like any other so echoes replay them (side jobs and the finale only;
 * story jobs never produce them):
 *  - `S@x,y` smoke bomb thrown at (x,y)          - `N@x,y` noisemaker thrown at (x,y)
 *  - `P<dir>` lockpick the closed door next to you - `X<dir>` bump a `&` and crack it (minigame won)
 *  - `!<dir>` bump a `&` and trip its alarm (caught)
 * Echoes replay smoke, noise and lockpicks (they cost no gear again); they can't crack or trip a `&`.
 */
export type GearMove = `S@${number},${number}` | `N@${number},${number}` | `P${Dir}` | `X${Dir}` | `!${Dir}`;
export type Move = Dir | 'W' | GearMove;

/** True for a plain step / wait (the only moves story jobs use). */
export const isPlainMove = (m: Move): m is Dir | 'W' => m.length === 1;
/** The direction a move steps or bumps in (null for waits and thrown gear). */
export function moveDir(m: Move): Dir | null {
  if (m.length === 1) return m === 'W' ? null : (m as Dir);
  if (m[0] === 'P' || m[0] === 'X' || m[0] === '!') return m[1] as Dir;
  return null;
}
/** Which gear a move uses (null for none). */
export function moveGear(m: Move): 'smoke' | 'noise' | 'pick' | null {
  if (m.length === 1) return null;
  return m[0] === 'S' ? 'smoke' : m[0] === 'N' ? 'noise' : m[0] === 'P' ? 'pick' : null;
}
function moveTarget(m: Move): Pos {
  const [x, y] = m.slice(2).split(',').map(Number);
  return { x, y };
}

export const DV: Record<Dir, [number, number]> = {
  U: [0, -1],
  D: [0, 1],
  L: [-1, 0],
  R: [1, 0],
};

const CLOCKWISE: Dir[] = ['U', 'R', 'D', 'L'];

export interface NpcDef {
  /** Route characters: U/D/L/R move, W wait, u/d/l/r turn to face. Loops forever. */
  route: string;
  facing: Dir;
  /** Guards only: how many tiles they can see ahead (default 4). */
  range?: number;
  /** Marks only: honest folk (map 'H') instead of a mark with stolen goods (map 'M'). */
  honest?: boolean;
  /** Marks only: a bonus purse. Liftable, but not needed to finish the job (counted in `bonus`). */
  optional?: boolean;
}

export interface LevelDef {
  id: string;
  act: number;
  title: string;
  blurb: string;
  /**
   * Map legend:
   *  # wall   . floor   S start   E exit   $ loot
   *  a-d pressure plate   A-D door (opened while matching plate is held by you or an echo)
   *  G guard  M mark (carries a purse; lift it by bumping into them from the side or behind)
   *  % someone else's valuables: you only take what was stolen. Stepping on them blows your run
   *    ("That's not yours."). Echoes, blown runs and guards walk over them.
   *  * drop (mailbox, drawer): solid. Bump into it to deliver one of the items you start the
   *    job carrying (one per drop). Echoes and blown runs can't deliver.
   *  H honest folk (a `marks` entry with honest: true): walks a route, waits for you, and blocks
   *    a guard's view like a wall. Bumping them from the front is harmless; from the side or
   *    behind your hand finds their wallet: "That's not yours." (the run is blown).
   *  & a locked cabinet / safe / alarm panel (story jobs via `minigame`, side jobs, finale): solid. The live run bumps it to
   *    start a minigame; cracking it takes what's inside (counts as loot). See GearMove.
   *  A door letter with no matching plate is simply locked: only a lockpick opens it.
   */
  map: string[];
  /** Replaces the "ACT n · NAME" heading (used by the prequel). */
  heading?: string;
  /** HUD label for the items you deliver to drops, e.g. "ENVELOPES" (default "DELIVERED"). */
  dropLabel?: string;
  /** Intro legend line for the drops (default: a generic "bump into it to deliver"). */
  dropHint?: string;
  /** Pop-up text when a drop is done (default "DELIVERED"). */
  dropDone?: string;
  /** Texture key for this level's loot (default: the act's loot art). */
  lootArt?: string;
  guards?: NpcDef[];
  marks?: NpcDef[];
  /** Which minigame this level's `&` tiles run, and how hard (story jobs; side jobs and the finale have their own tables). */
  minigame?: { kind: MinigameKind; difficulty: 1 | 2 | 3 };
  maxEchoes: number;
  loopTurns: number;
  parEchoes: number;
  reward: number;
}

export interface Pos {
  x: number;
  y: number;
}

export interface SelfState extends Pos {
  facing: Dir;
  alive: boolean;
}

export type GuardMode = 'patrol' | 'chase' | 'search' | 'return';

export interface GuardState extends Pos {
  id: number;
  facing: Dir;
  routeIdx: number;
  mode: GuardMode;
  target: Pos | null;
  searchLeft: number;
  home: Pos;
  homeFacing: Dir;
  range: number;
}

export interface MarkState extends Pos {
  id: number;
  facing: Dir;
  routeIdx: number;
  hasPurse: boolean;
}

export interface Caught {
  x: number;
  y: number;
  reason: string;
}

/** A smoke cloud covers the 3x3 around (x,y) while state.turn < until. */
export interface Smoke extends Pos {
  until: number;
}

export interface SimState {
  turn: number;
  live: SelfState;
  echoes: SelfState[];
  guards: GuardState[];
  marks: MarkState[];
  loot: string[]; // "x,y" keys of floor loot remaining
  carried: number;
  totalLoot: number;
  /** "x,y" keys of drops already delivered to. */
  delivered: string[];
  totalDrops: number;
  doorsOpen: Record<string, boolean>;
  /** "x,y" keys of `&` tiles cracked (their contents count as loot). */
  cracked: string[];
  /** Bonus purses lifted (optional marks). */
  bonus: number;
  /** Door letters opened with a lockpick (open for the rest of the run). */
  picked: string[];
  smoke: Smoke[];
  caught: Caught | null;
  escaped: boolean;
  events: string[]; // events produced during the most recent turn
}

/** Per-run modifiers (side jobs / finale only; story jobs never set any). */
export interface RunMods {
  /** Soft shoes: every guard sees one tile less (min 1). */
  softShoes?: boolean;
  /** Level checks only: a plain live bump into `&` cracks it (stands in for winning the minigame). */
  autoCrack?: boolean;
}

export interface ParsedLevel {
  def: LevelDef;
  mods: RunMods;
  w: number;
  h: number;
  tiles: string[][]; // static tiles: '#', '.', 'E', 'a'..'d', 'A'..'D' ($/S/G/M become '.')
  start: Pos;
  guardStarts: Pos[];
  markStarts: Pos[];
  lootStarts: Pos[];
  drops: Pos[];
  /** `&` tiles (minigames). */
  safes: Pos[];
}

const key = (x: number, y: number) => `${x},${y}`;

export function parseLevel(def: LevelDef, mods: RunMods = {}): ParsedLevel {
  const h = def.map.length;
  const w = Math.max(...def.map.map((r) => r.length));
  const tiles: string[][] = [];
  let start: Pos = { x: 1, y: 1 };
  const guardStarts: Pos[] = [];
  const markStarts: Pos[] = [];
  const lootStarts: Pos[] = [];
  const drops: Pos[] = [];
  const safes: Pos[] = [];
  const markKinds: boolean[] = [];
  for (let y = 0; y < h; y++) {
    const row: string[] = [];
    for (let x = 0; x < w; x++) {
      const c = def.map[y][x] ?? '#';
      switch (c) {
        case 'S':
          start = { x, y };
          row.push('.');
          break;
        case 'G':
          guardStarts.push({ x, y });
          row.push('.');
          break;
        case 'M':
        case 'H':
          markStarts.push({ x, y });
          markKinds.push(c === 'H');
          row.push('.');
          break;
        case '*':
          drops.push({ x, y });
          row.push('*');
          break;
        case '&':
          safes.push({ x, y });
          row.push('&');
          break;
        case '$':
          lootStarts.push({ x, y });
          row.push('.');
          break;
        default:
          row.push(c);
      }
    }
    tiles.push(row);
  }
  if (guardStarts.length !== (def.guards?.length ?? 0)) {
    throw new Error(`Level ${def.id}: ${guardStarts.length} G tiles but ${def.guards?.length ?? 0} guard defs`);
  }
  if (markStarts.length !== (def.marks?.length ?? 0)) {
    throw new Error(`Level ${def.id}: ${markStarts.length} M/H tiles but ${def.marks?.length ?? 0} mark defs`);
  }
  markKinds.forEach((h, i) => {
    if (!!def.marks![i].honest !== h) throw new Error(`Level ${def.id}: mark ${i} is ${h ? 'H' : 'M'} on the map but honest=${!!def.marks![i].honest}`);
  });
  return { def, mods, w, h, tiles, start, guardStarts, markStarts, lootStarts, drops, safes };
}

export const isDoor = (c: string) => c >= 'A' && c <= 'D';
export const isPlate = (c: string) => c >= 'a' && c <= 'd';

function initialState(lv: ParsedLevel, echoCount: number): SimState {
  const doors: Record<string, boolean> = {};
  for (const row of lv.tiles) for (const c of row) if (isDoor(c)) doors[c] = false;
  return {
    turn: 0,
    live: { ...lv.start, facing: 'D', alive: true },
    echoes: Array.from({ length: echoCount }, () => ({ ...lv.start, facing: 'D' as Dir, alive: true })),
    guards: lv.guardStarts.map((p, i) => {
      const d = lv.def.guards![i];
      return {
        id: i,
        x: p.x,
        y: p.y,
        facing: d.facing,
        routeIdx: 0,
        mode: 'patrol' as GuardMode,
        target: null,
        searchLeft: 0,
        home: { ...p },
        homeFacing: d.facing,
        range: Math.max(1, (d.range ?? 4) - (lv.mods.softShoes ? 1 : 0)),
      };
    }),
    marks: lv.markStarts.map((p, i) => ({
      id: i,
      x: p.x,
      y: p.y,
      facing: lv.def.marks![i].facing,
      routeIdx: 0,
      hasPurse: true,
    })),
    loot: lv.lootStarts.map((p) => key(p.x, p.y)),
    carried: 0,
    totalLoot: lv.lootStarts.length + (lv.def.marks ?? []).filter((m) => !m.honest && !m.optional).length + lv.safes.length,
    delivered: [],
    totalDrops: lv.drops.length,
    doorsOpen: doors,
    cracked: [],
    bonus: 0,
    picked: [],
    smoke: [],
    caught: null,
    escaped: false,
    events: [],
  };
}

function tileAt(lv: ParsedLevel, x: number, y: number): string {
  if (x < 0 || y < 0 || x >= lv.w || y >= lv.h) return '#';
  return lv.tiles[y][x];
}

/** Static + door check (no actors). */
export function isOpenTile(lv: ParsedLevel, s: SimState, x: number, y: number): boolean {
  const t = tileAt(lv, x, y);
  if (t === '#' || t === '*' || t === '&') return false;
  if (isDoor(t)) return !!s.doorsOpen[t];
  return true;
}

function guardAt(s: SimState, x: number, y: number) {
  return s.guards.find((g) => g.x === x && g.y === y);
}
function markAt(s: SimState, x: number, y: number) {
  return s.marks.find((m) => m.x === x && m.y === y);
}
const isHonest = (lv: ParsedLevel, m: MarkState) => !!lv.def.marks![m.id].honest;

/** Have you met every goal (loot lifted, deliveries made)? Then the exit lets you out. */
export function jobDone(s: SimState) {
  return s.carried >= s.totalLoot && s.delivered.length >= s.totalDrops;
}

function updateDoors(lv: ParsedLevel, s: SimState) {
  const held = new Set<string>(s.picked);
  const selves = [s.live, ...s.echoes].filter((e) => e.alive);
  for (const p of selves) {
    const t = tileAt(lv, p.x, p.y);
    if (isPlate(t)) held.add(t.toUpperCase());
  }
  for (const door of Object.keys(s.doorsOpen)) {
    if (held.has(door)) {
      if (!s.doorsOpen[door]) s.events.push(`door_open:${door}`);
      s.doorsOpen[door] = true;
    } else if (s.doorsOpen[door]) {
      // A door can't close on someone standing in it.
      let occupied = false;
      for (let y = 0; y < lv.h && !occupied; y++)
        for (let x = 0; x < lv.w && !occupied; x++)
          if (lv.tiles[y][x] === door) {
            occupied =
              selves.some((p) => p.x === x && p.y === y) || !!guardAt(s, x, y) || !!markAt(s, x, y);
          }
      if (!occupied) {
        s.doorsOpen[door] = false;
        s.events.push(`door_close:${door}`);
      }
    }
  }
}

/** Is (x,y) inside a smoke cloud right now? */
export function inSmoke(s: SimState, x: number, y: number) {
  return s.smoke.some((c) => s.turn < c.until && Math.abs(c.x - x) <= 1 && Math.abs(c.y - y) <= 1);
}

/** Tiles a guard can currently see (straight line in facing direction). */
export function guardSight(lv: ParsedLevel, s: SimState, g: GuardState): Pos[] {
  const out: Pos[] = [];
  // Smoke: a guard in the cloud sees nothing, and nobody sees into it.
  if (s.smoke.length && inSmoke(s, g.x, g.y)) return out;
  const [dx, dy] = DV[g.facing];
  let x = g.x;
  let y = g.y;
  for (let i = 0; i < g.range; i++) {
    x += dx;
    y += dy;
    if (!isOpenTile(lv, s, x, y)) break;
    // Honest folk block the view (only they exist in levels that use this).
    if (s.marks.some((m) => m.x === x && m.y === y && isHonest(lv, m))) break;
    if (s.smoke.length && inSmoke(s, x, y)) break;
    out.push({ x, y });
  }
  return out;
}

function visionCheck(lv: ParsedLevel, s: SimState) {
  if (s.escaped) return;
  for (const g of s.guards) {
    const sight = guardSight(lv, s, g);
    if (!s.caught && s.live.alive && sight.some((p) => p.x === s.live.x && p.y === s.live.y)) {
      s.caught = { x: s.live.x, y: s.live.y, reason: 'Spotted!' };
      s.events.push(`caught:guard:${g.id}`);
    }
    // Guards chase the nearest visible echo — or your blown run, which is an echo-to-be.
    const lures = [...(s.caught ? [s.live] : []), ...s.echoes].filter((e) => e.alive);
    for (const p of sight) {
      const e = lures.find((e) => e.x === p.x && e.y === p.y);
      if (e) {
        if (g.mode === 'patrol') {
          g.home = { x: g.x, y: g.y };
          g.homeFacing = g.facing;
        }
        if (g.mode !== 'chase') s.events.push(`alert:${g.id}`);
        g.mode = 'chase';
        g.target = { x: e.x, y: e.y };
        break;
      }
    }
  }
}

/** BFS first step from (sx,sy) toward target over guard-walkable tiles. */
function stepToward(lv: ParsedLevel, s: SimState, sx: number, sy: number, tx: number, ty: number): Dir | null {
  if (sx === tx && sy === ty) return null;
  const w = lv.w;
  // first[i] = index+1 into CLOCKWISE of the first step taken to reach tile i (0 = unseen)
  const first = new Uint8Array(w * lv.h);
  const q: number[] = [sx + sy * w];
  first[sx + sy * w] = 255;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    const cx = c % w;
    const cy = (c - cx) / w;
    for (let di = 0; di < 4; di++) {
      const d = CLOCKWISE[di];
      const nx = cx + DV[d][0];
      const ny = cy + DV[d][1];
      const k = nx + ny * w;
      if (nx < 0 || ny < 0 || nx >= w || ny >= lv.h || first[k] || !isOpenTile(lv, s, nx, ny)) continue;
      first[k] = first[c] === 255 ? di + 1 : first[c];
      if (nx === tx && ny === ty) return CLOCKWISE[first[k] - 1];
      q.push(k);
    }
  }
  return null;
}

/** Walking distance for a guard from (sx,sy) to (tx,ty), or -1 if he can't get there. */
function pathDist(lv: ParsedLevel, s: SimState, sx: number, sy: number, tx: number, ty: number): number {
  if (sx === tx && sy === ty) return 0;
  const w = lv.w;
  const dist = new Int32Array(w * lv.h).fill(-1);
  const q: number[] = [sx + sy * w];
  dist[sx + sy * w] = 0;
  for (let qi = 0; qi < q.length; qi++) {
    const c = q[qi];
    const cx = c % w;
    const cy = (c - cx) / w;
    for (const d of CLOCKWISE) {
      const nx = cx + DV[d][0];
      const ny = cy + DV[d][1];
      const k = nx + ny * w;
      if (nx < 0 || ny < 0 || nx >= w || ny >= lv.h || dist[k] >= 0 || !isOpenTile(lv, s, nx, ny)) continue;
      dist[k] = dist[c] + 1;
      if (nx === tx && ny === ty) return dist[k];
      q.push(k);
    }
  }
  return -1;
}

/** A noisemaker lands on (x,y): the nearest guard who can walk there goes to check. */
function throwNoise(lv: ParsedLevel, s: SimState, x: number, y: number) {
  let best: GuardState | null = null;
  let bd = Infinity;
  for (const g of s.guards) {
    const d = pathDist(lv, s, g.x, g.y, x, y);
    if (d >= 0 && d < bd) {
      bd = d;
      best = g;
    }
  }
  s.events.push(`noise:${x},${y}`);
  if (!best) return;
  if (best.mode === 'patrol') {
    best.home = { x: best.x, y: best.y };
    best.homeFacing = best.facing;
  }
  best.mode = 'chase';
  best.target = { x, y };
  s.events.push(`noise_guard:${best.id}`);
}

function guardEnter(s: SimState, g: GuardState, x: number, y: number) {
  g.x = x;
  g.y = y;
  if (s.live.alive && s.live.x === x && s.live.y === y) {
    if (!s.caught) s.caught = { x, y, reason: 'Grabbed by a guard!' };
    s.live.alive = false;
    s.events.push(`captured:${g.id}`);
  }
  for (const e of s.echoes) {
    if (e.alive && e.x === x && e.y === y) {
      e.alive = false;
      s.events.push(`echo_dissolved`);
    }
  }
}

function moveGuard(lv: ParsedLevel, s: SimState, g: GuardState) {
  const tryStep = (d: Dir): boolean => {
    const nx = g.x + DV[d][0];
    const ny = g.y + DV[d][1];
    g.facing = d;
    // Guards and marks never block each other: they squeeze past (two guards walking
    // toward each other in a corridor used to freeze there forever).
    if (!isOpenTile(lv, s, nx, ny)) return false;
    guardEnter(s, g, nx, ny);
    return true;
  };

  if (g.mode === 'patrol') {
    const route = lv.def.guards![g.id].route;
    const c = route[g.routeIdx % route.length];
    if (c === 'W') g.routeIdx++;
    else if ('udlr'.includes(c)) {
      g.facing = c.toUpperCase() as Dir;
      g.routeIdx++;
    } else if (tryStep(c as Dir)) g.routeIdx++;
    return;
  }
  if (g.mode === 'chase') {
    const t = g.target!;
    const d = stepToward(lv, s, g.x, g.y, t.x, t.y);
    if (d) tryStep(d);
    if (!d || (g.x === t.x && g.y === t.y)) {
      g.mode = 'search';
      g.searchLeft = 3;
    }
    return;
  }
  if (g.mode === 'search') {
    g.facing = CLOCKWISE[(CLOCKWISE.indexOf(g.facing) + 1) % 4];
    g.searchLeft--;
    if (g.searchLeft <= 0) g.mode = 'return';
    return;
  }
  // return
  const d = stepToward(lv, s, g.x, g.y, g.home.x, g.home.y);
  if (d) tryStep(d);
  if (g.x === g.home.x && g.y === g.home.y) {
    g.mode = 'patrol';
    g.facing = g.homeFacing;
    g.target = null;
  }
}

function moveMark(lv: ParsedLevel, s: SimState, m: MarkState) {
  const route = lv.def.marks![m.id].route;
  const c = route[m.routeIdx % route.length];
  if (c === 'W') {
    m.routeIdx++;
    return;
  }
  if ('udlr'.includes(c)) {
    m.facing = c.toUpperCase() as Dir;
    m.routeIdx++;
    return;
  }
  const d = c as Dir;
  m.facing = d;
  const nx = m.x + DV[d][0];
  const ny = m.y + DV[d][1];
  const selfThere = (s.live.x === nx && s.live.y === ny) || s.echoes.some((e) => e.alive && e.x === nx && e.y === ny);
  // Marks squeeze past guards and other marks, but politely wait for you (or an echo) to get out of the way.
  if (!isOpenTile(lv, s, nx, ny) || selfThere) return;
  m.x = nx;
  m.y = ny;
  m.routeIdx++;
}

function moveSelf(lv: ParsedLevel, s: SimState, p: SelfState, mv: Move, isLive: boolean): void {
  if (!p.alive || mv === 'W') return;
  if (mv.length > 1) return specialMove(lv, s, p, mv as GearMove, isLive);
  p.facing = mv as Dir;
  const nx = p.x + DV[mv as Dir][0];
  const ny = p.y + DV[mv as Dir][1];
  if (tileAt(lv, nx, ny) === '&') {
    if (isLive && lv.mods.autoCrack) crack(s, nx, ny);
    else if (isLive) s.events.push('bump');
    return;
  }
  if (tileAt(lv, nx, ny) === '*') {
    // A drop: bump into it to deliver (only a live, unblown run can).
    const k = key(nx, ny);
    if (isLive && !s.delivered.includes(k)) {
      s.delivered.push(k);
      s.delivered.sort();
      s.events.push(`deliver:${k}`);
    } else if (isLive) s.events.push('bump');
    return;
  }
  if (!isOpenTile(lv, s, nx, ny)) {
    if (isLive) s.events.push('bump');
    return;
  }
  const g = guardAt(s, nx, ny);
  if (g) {
    if (p === s.live) {
      p.x = nx;
      p.y = ny;
      if (!s.caught) s.caught = { x: nx, y: ny, reason: 'You walked right into a guard!' };
      p.alive = false;
      s.events.push(`captured:${g.id}`);
    } else {
      p.alive = false;
      s.events.push('echo_dissolved');
    }
    return;
  }
  const m = markAt(s, nx, ny);
  if (m) {
    if (!isLive) return; // echoes can't touch anything solid
    const fx = m.x + DV[m.facing][0];
    const fy = m.y + DV[m.facing][1];
    if (isHonest(lv, m)) {
      if (fx === p.x && fy === p.y) s.events.push('bump', `greet:${m.id}`);
      else {
        s.caught = { x: p.x, y: p.y, reason: "That's not yours. Your hand found an honest man's wallet." };
        s.events.push(`caught:honest:${m.id}`);
      }
      return;
    }
    if (!m.hasPurse) {
      s.events.push('bump');
      return;
    }
    if (fx === p.x && fy === p.y) {
      s.caught = { x: p.x, y: p.y, reason: '"Hey! Thief!" — they saw you coming.' };
      s.events.push(`caught:mark:${m.id}`);
    } else {
      m.hasPurse = false;
      if (lv.def.marks![m.id].optional) {
        s.bonus++;
        s.events.push(`bonus:${m.id}`);
      } else {
        s.carried++;
        s.events.push(`pickpocket:${m.id}`);
      }
    }
    return;
  }
  p.x = nx;
  p.y = ny;
  if (isLive && tileAt(lv, nx, ny) === '%') {
    s.caught = { x: nx, y: ny, reason: "That's not yours. You only take back what was stolen." };
    s.events.push('caught:honest');
    return;
  }
  if (isLive) {
    const k = key(nx, ny);
    const i = s.loot.indexOf(k);
    if (i >= 0) {
      s.loot.splice(i, 1);
      s.carried++;
      s.events.push(`loot:${k}`);
    }
  }
}

function crack(s: SimState, x: number, y: number) {
  const k = key(x, y);
  if (s.cracked.includes(k)) {
    s.events.push('bump');
    return;
  }
  s.cracked.push(k);
  s.cracked.sort();
  s.carried++;
  s.events.push(`crack:${k}`);
}

/** Gear and minigame moves (see GearMove). Each takes the whole turn. */
function specialMove(lv: ParsedLevel, s: SimState, p: SelfState, mv: GearMove, isLive: boolean): void {
  const c = mv[0];
  if (c === 'S') {
    const t = moveTarget(mv);
    s.smoke.push({ ...t, until: s.turn + 4 });
    s.events.push(`smoke:${t.x},${t.y}`);
    return;
  }
  if (c === 'N') {
    const t = moveTarget(mv);
    throwNoise(lv, s, t.x, t.y);
    return;
  }
  const d = mv[1] as Dir;
  const nx = p.x + DV[d][0];
  const ny = p.y + DV[d][1];
  const t = tileAt(lv, nx, ny);
  if (c === 'P') {
    if (isDoor(t) && !s.doorsOpen[t] && !s.picked.includes(t)) {
      p.facing = d;
      s.picked.push(t);
      s.picked.sort();
      s.events.push(`pick:${t}`);
      return;
    }
    return moveSelf(lv, s, p, d, isLive);
  }
  if (t === '&' && isLive) {
    p.facing = d;
    if (c === 'X') crack(s, nx, ny);
    else {
      s.caught = { x: p.x, y: p.y, reason: 'The alarm tripped. Every light in the building came on.' };
      s.events.push('caught:alarm');
    }
    return;
  }
  return moveSelf(lv, s, p, d, isLive);
}

function step(lv: ParsedLevel, s: SimState, echoMoves: Move[][], liveMove: Move) {
  const t = s.turn;
  advance(lv, s, echoMoves.map((moves) => (t < moves.length ? moves[t] : 'W')), liveMove);
}

/** One turn, given this turn's move for each echo (oldest first) and for you. Mutates `s`. */
export function advance(lv: ParsedLevel, s: SimState, echoMovesNow: Move[], liveMove: Move) {
  s.events = [];
  // 1. Echoes replay (oldest first).
  echoMovesNow.forEach((mv, i) => moveSelf(lv, s, s.echoes[i], mv, false));
  updateDoors(lv, s);
  // 2. You.
  // Once spotted, your run is "blown": it keeps going, but plays by echo rules
  // (no loot, no lifting purses) — exactly how it will behave when replayed as an echo.
  moveSelf(lv, s, s.live, liveMove, !s.caught);
  if (!s.caught && tileAt(lv, s.live.x, s.live.y) === 'E' && jobDone(s)) {
    s.escaped = true;
    s.events.push('escaped');
  } else if (!s.caught && tileAt(lv, s.live.x, s.live.y) === 'E' && liveMove !== 'W') {
    s.events.push('need_loot');
  }
  updateDoors(lv, s);
  visionCheck(lv, s);
  // 3. The world moves.
  if (!s.escaped) {
    for (const g of s.guards) moveGuard(lv, s, g);
    for (const m of s.marks) moveMark(lv, s, m);
    updateDoors(lv, s);
    visionCheck(lv, s);
  }
  s.turn++;
}

export function newState(lv: ParsedLevel, echoCount: number): SimState {
  return initialState(lv, echoCount);
}

export function cloneState(s: SimState): SimState {
  return {
    turn: s.turn,
    live: { ...s.live },
    echoes: s.echoes.map((e) => ({ ...e })),
    guards: s.guards.map((g) => ({ ...g, target: g.target && { ...g.target }, home: { ...g.home } })),
    marks: s.marks.map((m) => ({ ...m })),
    loot: s.loot.slice(),
    carried: s.carried,
    totalLoot: s.totalLoot,
    delivered: s.delivered.slice(),
    totalDrops: s.totalDrops,
    doorsOpen: { ...s.doorsOpen },
    cracked: s.cracked.slice(),
    bonus: s.bonus,
    picked: s.picked.slice(),
    smoke: s.smoke.map((c) => ({ ...c })),
    caught: s.caught && { ...s.caught },
    escaped: s.escaped,
    events: [],
  };
}

export function simulate(lv: ParsedLevel, echoMoves: Move[][], liveMoves: Move[], log?: string[]): SimState {
  const s = initialState(lv, echoMoves.length);
  for (const mv of liveMoves) {
    if (s.escaped || !s.live.alive) break;
    step(lv, s, echoMoves, mv);
    if (log) log.push(...s.events);
  }
  return s;
}

/** Compact hash of everything that matters, used by the level-verification solver. */
export function stateHash(s: SimState): string {
  const g = s.guards.map((g) => `${g.x},${g.y},${g.facing},${g.routeIdx},${g.mode},${g.target?.x},${g.target?.y},${g.searchLeft}`).join('|');
  const m = s.marks.map((m) => `${m.x},${m.y},${m.facing},${m.routeIdx},${m.hasPurse ? 1 : 0}`).join('|');
  const e = s.echoes.map((e) => `${e.x},${e.y},${e.alive ? 1 : 0}`).join('|');
  const x = s.cracked.length || s.picked.length || s.smoke.length ? `;${s.cracked.join(' ')};${s.picked.join('')};${s.smoke.map((c) => `${c.x},${c.y},${c.until}`).join(' ')}` : '';
  return `${s.live.x},${s.live.y},${s.caught ? 1 : 0},${s.live.alive ? 1 : 0};${s.carried};${s.loot.join(' ')};${s.delivered.join(' ')};${g};${m};${e};${s.turn}${x}`;
}
