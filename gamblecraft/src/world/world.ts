// The live world: loaded chunks, the player's edits, chests and furnaces, and things that change
// over time (falling sand, flowing water, growing crops and saplings).

import { B, block, isOpaque, isSolid, isWet, SAPLING_KIND, STORAGE, TORCH_WALL } from '../blocks';
import { CS, H, idx, treeShape } from './gen';
import { ChunkGen, makeGen } from './realms';
import { hash3 } from '../noise';
import { I, fuelOf, maxStack } from '../items';
import { cookOf, cookTime } from '../recipes';
import { farmScan, farmTick, floorOk, growsAlone } from '../farming';

export interface Stack { id: number; n: number; /** uses worn off a tool or armour */ d?: number }
export type Slot = Stack | null;

export interface ChestState { kind: 'chest'; items: Slot[] }
/** `stove`: a Stove (blocks.ts): it only cooks food, twice as fast. */
export interface FurnaceState { kind: 'furnace'; input: Slot; fuel: Slot; out: Slot; burn: number; burnMax: number; cook: number; stove?: boolean }
export type BlockEntity = ChestState | FurnaceState;

export class Chunk {
  blocks = new Uint8Array(CS * CS * H);
  meta = new Uint8Array(CS * CS * H);
  /** Highest non-air block + 1 (for quick sky checks). */
  top = 0;
  dirty = true;
  meshed = false;
  constructor(public cx: number, public cz: number) {}
}

export const ck = (cx: number, cz: number) => `${cx},${cz}`;
export const pk = (x: number, y: number, z: number) => `${x},${y},${z}`;

export interface EditListener { (x: number, y: number, z: number, id: number, meta: number): void }

// ---------------------------------------------------------------- paint and wallpaper on one side of a block
/** Per-face decorations (paint buckets, wallpaper rolls) live in `World.edits` next to the block edits, under the
 *  chunk key with `DECO` in front (`d:<cx>,<cz>`), as cell index * 8 + face (0-5, mesher order +x -x +y -y +z -z)
 *  -> `decoValue`. So saving, sending the world to friends and the host's side worlds carry them with no extra
 *  plumbing; `packChunk`/`unpackChunk` pick the format by the key. Older games load such a key as a chunk that
 *  never exists, so they just ignore it. */
export const DECO = 'd:';
export const DECO_PAINT = 1, DECO_PAPER = 2;
/** kind (DECO_PAINT / DECO_PAPER) << 8 | pattern << 4 | colour (WOOL_COLORS index). */
export const decoValue = (kind: number, colour: number, pattern = 0) => (kind << 8) | ((pattern & 15) << 4) | (colour & 15);

export class World {
  chunks = new Map<string, Chunk>();
  /** Every change from the generated world, per chunk: cell index -> id | meta << 8. */
  edits = new Map<string, Map<number, number>>();
  /** Chunks whose edits changed since the last save. */
  dirtyEdits = new Set<string>();
  entities = new Map<string, BlockEntity>();
  /** Plants grow a little faster in the rain (set by weather.ts). */
  growth = 1;
  /** Dev: multiplies how often plants get a growth step (`__gc.game.world.boost = 50`). */
  boost = 1;
  /** Crops and saplings that grow over time. */
  growing = new Set<string>();
  /** Called after every block change (the renderer remeshes, multiplayer shares it). */
  onEdit: EditListener[] = [];
  /** Chunks that need a new mesh, nearest first is sorted by the renderer. */
  remesh = new Set<string>();
  private pending: { t: number; x: number; y: number; z: number; kind: 'fall' | 'flow' }[] = [];
  private time = 0;
  gen: ChunkGen;
  /** Playing in someone else's world: their game grows the plants. */
  isGuest = false;

  /** dim: which world this is (0 the overworld, 1 the Glimmer Realm, 2 the Underglow; see realms.ts). */
  constructor(public seed: number, private flat = false, public dim = 0) {
    this.gen = makeGen(dim, seed, flat);
  }

  /** A change from someone else: made now if its chunk is here, otherwise kept for when it loads. */
  applyEdit(x: number, y: number, z: number, id: number, meta: number) {
    if (y < 0 || y >= H || this.set(x, y, z, id, meta, true)) return;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), key = ck(cx, cz);
    let ed = this.edits.get(key);
    if (!ed) { ed = new Map(); this.edits.set(key, ed); }
    const i = idx(x - cx * CS, y, z - cz * CS), was = ed.get(i);
    if (was === undefined || (was & 255) !== id) this.clearDeco(key, i);
    ed.set(i, id | (meta << 8));
    this.dirtyEdits.add(key);
  }

  /** The paint and wallpaper on one side of a block (0 = none); see `DECO`. */
  getDeco(x: number, y: number, z: number, face: number): number {
    if (y < 0 || y >= H) return 0;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    return this.edits.get(DECO + ck(cx, cz))?.get(idx(x - cx * CS, y, z - cz * CS) * 8 + face) ?? 0;
  }
  /** Paint or paper one side of a block (v 0 takes it off). Works on unloaded chunks too (a friend's change). */
  setDeco(x: number, y: number, z: number, face: number, v: number) {
    if (y < 0 || y >= H || face < 0 || face > 5) return;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS), key = ck(cx, cz), dk = DECO + key;
    const k = idx(x - cx * CS, y, z - cz * CS) * 8 + face;
    let m = this.edits.get(dk);
    if ((m?.get(k) ?? 0) === v) return;
    if (v) { if (!m) { m = new Map(); this.edits.set(dk, m); } m.set(k, v); }
    else { m?.delete(k); if (m && !m.size) this.edits.delete(dk); }
    this.dirtyEdits.add(dk);
    if (this.chunks.has(key)) this.remesh.add(key);
  }
  /** A block that's gone or changed loses the paint and wallpaper on all its sides. */
  private clearDeco(key: string, i: number) {
    const m = this.edits.get(DECO + key);
    if (!m) return;
    let n = 0;
    for (let f = 0; f < 6; f++) if (m.delete(i * 8 + f)) n++;
    if (!n) return;
    if (!m.size) this.edits.delete(DECO + key);
    this.dirtyEdits.add(DECO + key);
  }

  /** Empties everything and becomes another dimension (going through a portal; its edits are loaded after). */
  reset(dim: number) {
    this.dim = dim;
    this.gen = makeGen(dim, this.seed, this.flat);
    this.chunks.clear(); this.edits.clear(); this.dirtyEdits.clear(); this.entities.clear();
    this.growing.clear(); this.remesh.clear(); this.pending = [];
  }

  chunkAt(x: number, z: number) {
    return this.chunks.get(ck(Math.floor(x / CS), Math.floor(z / CS)));
  }
  isLoaded(x: number, z: number) {
    return !!this.chunkAt(x, z);
  }

  /** Make (or reuse) a chunk, with the player's edits put back. */
  load(cx: number, cz: number): Chunk {
    const key = ck(cx, cz);
    let c = this.chunks.get(key);
    if (c) return c;
    c = new Chunk(cx, cz);
    this.gen.chunk(cx, cz, c.blocks, c.meta);
    const ed = this.edits.get(key);
    if (ed) for (const [i, v] of ed) {
      c.blocks[i] = v & 255; c.meta[i] = v >> 8;
      const id = v & 255;
      if (growsAlone(id) || SAPLING_KIND[id]) {
        const x = i % CS, z = Math.floor(i / CS) % CS, y = Math.floor(i / (CS * CS));
        this.growing.add(pk(cx * CS + x, y, cz * CS + z));
      }
    }
    let top = 0;
    for (let i = c.blocks.length - 1; i >= 0; i--) if (c.blocks[i]) { top = Math.floor(i / (CS * CS)) + 1; break; }
    c.top = top;
    farmScan(this, c.blocks, c.meta, cx, cz, top); // wild sugar cane and berry bushes keep growing (farming.ts)
    this.chunks.set(key, c);
    // neighbours need new edges now that this chunk exists
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = this.chunks.get(ck(cx + dx, cz + dz));
      if (n && n.meshed) this.remesh.add(ck(cx + dx, cz + dz));
    }
    return c;
  }
  unload(key: string) {
    this.chunks.delete(key);
    // its growing plants leave the crop tick (edited ones come back from the edits when it loads again)
    const [cx, cz] = key.split(',').map(Number);
    for (const p of this.growing) {
      const a = p.indexOf(','), b = p.lastIndexOf(',');
      if (Math.floor(Number(p.slice(0, a)) / CS) === cx && Math.floor(Number(p.slice(b + 1)) / CS) === cz) this.growing.delete(p);
    }
  }

  get(x: number, y: number, z: number): number {
    if (y < 0) return B.deepstone;
    if (y >= H) return 0;
    const c = this.chunks.get(ck(Math.floor(x / CS), Math.floor(z / CS)));
    if (!c) return 0;
    return c.blocks[idx(x - c.cx * CS, y, z - c.cz * CS)];
  }
  getMeta(x: number, y: number, z: number): number {
    if (y < 0 || y >= H) return 0;
    const c = this.chunks.get(ck(Math.floor(x / CS), Math.floor(z / CS)));
    if (!c) return 0;
    return c.meta[idx(x - c.cx * CS, y, z - c.cz * CS)];
  }
  /** Solid for walking (unloaded chunks count as solid so nobody falls out of the world). */
  solidAt(x: number, y: number, z: number) {
    if (y < 0) return true;
    if (y >= H) return false;
    const c = this.chunks.get(ck(Math.floor(x / CS), Math.floor(z / CS)));
    if (!c) return true;
    return isSolid[c.blocks[idx(x - c.cx * CS, y, z - c.cz * CS)]] === 1;
  }

  /** Change a block. Returns false if the chunk isn't loaded. */
  set(x: number, y: number, z: number, id: number, meta = 0, quiet = false): boolean {
    if (y < 0 || y >= H) return false;
    const cx = Math.floor(x / CS), cz = Math.floor(z / CS);
    const key = ck(cx, cz);
    const c = this.chunks.get(key);
    if (!c) return false;
    const lx = x - cx * CS, lz = z - cz * CS, i = idx(lx, y, lz);
    const old = c.blocks[i];
    if (!id && isWet[old]) { id = B.water; meta = 0; } // an underwater plant leaves water behind (blocks.ts isWet)
    if (old === id && c.meta[i] === meta) return true;
    c.blocks[i] = id; c.meta[i] = meta;
    if (id && y + 1 > c.top) c.top = y + 1;
    let ed = this.edits.get(key);
    if (!ed) { ed = new Map(); this.edits.set(key, ed); }
    ed.set(i, id | (meta << 8));
    this.dirtyEdits.add(key);

    const p = pk(x, y, z);
    if (old !== id) {
      // a chest or furnace that's gone spills nothing here; the game drops its items first
      if ((old === B.chest || old === B.furnace || old === B.furnace_lit) && id !== B.furnace && id !== B.furnace_lit) this.entities.delete(p);
      // furniture storage and stoves too (a stove lighting up keeps its things)
      if ((STORAGE[old] || old === B.stove || old === B.stove_lit) && !((old === B.stove || old === B.stove_lit) && (id === B.stove || id === B.stove_lit))) this.entities.delete(p);
      this.growing.delete(p);
      if (growsAlone(id) || SAPLING_KIND[id]) this.growing.add(p);
      this.clearDeco(key, i);
    }
    this.markAround(x, y, z, block(old).light !== block(id).light || isOpaque[old] !== isOpaque[id]);
    if (quiet) return true; // changes from other players: their game already did the falling and flowing
    for (const f of this.onEdit) f(x, y, z, id, meta);

    // things that react to a change nearby
    const up = this.get(x, y + 1, z);
    if (block(up).gravity && !isSolid[id]) this.later(x, y + 1, z, 'fall', 0.05);
    if (block(id).gravity) this.later(x, y, z, 'fall', 0.05);
    if (!isSolid[id] && id !== B.water) {
      for (const [dx, dy, dz] of [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]) {
        if (this.get(x + dx, y + dy, z + dz) === B.water) { this.later(x, y, z, 'flow', 0.35); break; }
      }
    }
    if (id === B.water) this.later(x, y, z, 'flow', 0.35);
    // plants need something under them
    if (!isSolid[id] && up && block(up).needsFloor && up !== B.lily) this.later(x, y + 1, z, 'fall', 0.01);
    // wall torches need their wall
    if (!isSolid[id]) for (let k = 1; k <= 4; k++) {
      const [dx, dz] = TORCH_WALL[k];
      if (this.get(x - dx, y, z - dz) === B.torch && this.getMeta(x - dx, y, z - dz) === k) this.later(x - dx, y, z - dz, 'fall', 0.01);
    }
    // ladders need their wall, hanging lamps the block they hang from or stand on
    if (!isSolid[id]) {
      for (let k = 1; k <= 4; k++) {
        const [dx, dz] = TORCH_WALL[k];
        if (this.get(x - dx, y, z - dz) === B.ladder && this.getMeta(x - dx, y, z - dz) === k) this.later(x - dx, y, z - dz, 'fall', 0.01);
      }
      if (this.get(x, y - 1, z) === B.hanging_lamp && this.getMeta(x, y - 1, z) === 1) this.later(x, y - 1, z, 'fall', 0.01);
      if (up === B.hanging_lamp && this.getMeta(x, y + 1, z) === 0) this.later(x, y + 1, z, 'fall', 0.01);
    }
    return true;
  }

  /** Remesh the chunk and any neighbour the change could be seen or lit from. */
  private markAround(x: number, y: number, z: number, light: boolean) {
    const r = light ? 14 : 1;
    const cx0 = Math.floor((x - r) / CS), cx1 = Math.floor((x + r) / CS);
    const cz0 = Math.floor((z - r) / CS), cz1 = Math.floor((z + r) / CS);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const k = ck(cx, cz);
      if (this.chunks.has(k)) this.remesh.add(k);
    }
    void y;
  }

  private later(x: number, y: number, z: number, kind: 'fall' | 'flow', dt: number) {
    if (this.pending.length > 4000) return;
    this.pending.push({ t: this.time + dt, x, y, z, kind });
  }

  /** Falling sand, flowing water, growing plants and furnaces. */
  tick(dt: number, rand: () => number) {
    this.time += dt;
    if (this.pending.length) {
      const now = this.pending.filter(p => p.t <= this.time);
      this.pending = this.pending.filter(p => p.t > this.time);
      for (const p of now.slice(0, 200)) {
        if (p.kind === 'fall') this.doFall(p.x, p.y, p.z);
        else this.doFlow(p.x, p.y, p.z);
      }
    }
    // growing things: each gets a small chance every tick (the host's game grows them for everyone)
    if (!this.isGuest) for (const p of this.growing) {
      if (rand() > dt * 0.02 * this.growth * this.boost) continue;
      const [x, y, z] = p.split(',').map(Number);
      if (!this.isLoaded(x, z)) continue;
      const id = this.get(x, y, z);
      if (SAPLING_KIND[id]) this.growTree(x, y, z, id);
      else if (!farmTick(this, x, y, z, id)) this.growing.delete(p); // crops, farmland, cane, bushes (farming.ts)
    }
    for (const e of this.entities.values()) if (e.kind === 'furnace') this.tickFurnace(e, dt);
  }

  tickFurnace(f: FurnaceState, dt: number) {
    const recipe = f.input ? cookOf(f.input.id, f.stove) : undefined;
    const canOut = recipe && (!f.out || (f.out.id === recipe.out && f.out.n < maxStack(recipe.out)));
    if (f.burn <= 0 && canOut && f.fuel) {
      const fuel = fuelOf(f.fuel.id);
      if (fuel > 0) {
        f.burn = f.burnMax = fuel / 5; // fuel numbers are "items smelted x 20"; 80 -> 16s (4 items)
        if (f.fuel.id === I.water_bucket) f.fuel = { id: I.bucket, n: 1 };
        else if (--f.fuel.n <= 0) f.fuel = null;
      }
    }
    if (f.burn > 0) {
      f.burn -= dt;
      if (canOut) {
        f.cook += dt;
        if (f.cook >= cookTime(f.stove) && recipe) {
          f.cook = 0;
          if (f.out) f.out.n++;
          else f.out = { id: recipe.out, n: 1 };
          if (--f.input!.n <= 0) f.input = null;
        }
      } else f.cook = 0;
    } else f.cook = Math.max(0, f.cook - dt * 2);
  }

  private doFall(x: number, y: number, z: number) {
    const id = this.get(x, y, z);
    const d = block(id);
    if (id === B.torch && this.getMeta(x, y, z) > 0) {
      const [dx, dz] = TORCH_WALL[this.getMeta(x, y, z)] ?? [0, 0];
      if (!isSolid[this.get(x + dx, y, z + dz)]) { this.set(x, y, z, 0); this.onBreak?.(x, y, z, id); }
      return;
    }
    if (id === B.ladder || id === B.hanging_lamp) {
      const m = this.getMeta(x, y, z);
      const [wx, wz] = id === B.ladder ? TORCH_WALL[m] ?? [0, 0] : [0, 0];
      const [dx, dy, dz] = id === B.ladder ? [wx, 0, wz] : [0, m ? 1 : -1, 0];
      if (!isSolid[this.get(x + dx, y + dy, z + dz)]) { this.set(x, y, z, 0); this.onBreak?.(x, y, z, id); }
      return;
    }
    if (d.needsFloor && id !== B.lily) {
      const below = this.get(x, y - 1, z);
      const ok = id === B.cactus ? below === B.cactus || below === B.sand || below === B.red_sand : isSolid[below] || below === B.farmland || floorOk(id, below) || (isWet[id] === 1 && below === id);
      if (!ok) { this.set(x, y, z, 0); this.onBreak?.(x, y, z, id); }
      return;
    }
    if (!d.gravity) return;
    let ny = y;
    while (ny > 0 && block(this.get(x, ny - 1, z)).replaceable) ny--;
    if (ny === y) return;
    this.set(x, y, z, 0);
    this.set(x, ny, z, id);
  }

  /** Water fills holes next to it: straight down any distance, sideways up to 5 from a source. */
  private doFlow(x: number, y: number, z: number) {
    const here = this.get(x, y, z);
    if (here === B.water) {
      const level = this.getMeta(x, y, z);
      const below = this.get(x, y - 1, z);
      if (y > 0 && block(below).replaceable && below !== B.water) { this.set(x, y - 1, z, B.water, 1); return; }
      if (below === B.water || level >= 5) return;
      if (!isSolid[below] && below !== B.water) return;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = this.get(x + dx, y, z + dz);
        if (block(n).replaceable && n !== B.water && this.isLoaded(x + dx, z + dz)) this.set(x + dx, y, z + dz, B.water, level + 1);
      }
      return;
    }
    if (!block(here).replaceable && here !== 0) return;
    // an empty cell: does water reach it?
    if (this.get(x, y + 1, z) === B.water) { this.set(x, y, z, B.water, 1); return; }
    let best = 99;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (this.get(x + dx, y, z + dz) !== B.water) continue;
      const below = this.get(x + dx, y - 1, z + dz);
      if (below === B.water || !isSolid[below]) continue;
      best = Math.min(best, this.getMeta(x + dx, y, z + dz));
    }
    if (best < 5) this.set(x, y, z, B.water, best + 1);
  }

  growTree(x: number, y: number, z: number, sapling: number) {
    const kind = SAPLING_KIND[sapling] ?? 'oak';
    if (kind === 'jungle' || kind === 'sunwood' || kind === 'blossom') {
      // the new woods grow the same shapes as the ones in the wild (gen.ts treeShape)
      const tall = kind === 'jungle' ? 10 : 7;
      for (let k = 1; k <= tall; k++) if (this.get(x, y + k, z) !== 0 && !block(this.get(x, y + k, z)).replaceable) return;
      if (y + tall + 3 >= H) return;
      this.set(x, y, z, 0);
      treeShape((a, b, c, id, force) => {
        if (b < 0 || b >= H) return;
        const o = this.get(a, b, c);
        if (o === 0 || block(o).replaceable || (force && (o === B[`${kind}_leaves`] || SAPLING_KIND[o]))) this.set(a, b, c, id);
      }, x, y, z, kind, hash3(x, y, z, 1));
      return;
    }
    const log = kind === 'birch' ? B.birch_log : kind === 'pine' ? B.pine_log : B.oak_log;
    const leaf = kind === 'birch' ? B.birch_leaves : kind === 'pine' ? B.pine_leaves : B.oak_leaves;
    const th = kind === 'pine' ? 6 : 4 + Math.floor(hash3(x, y, z, 1) * 3);
    for (let k = 1; k <= th + 1; k++) if (this.get(x, y + k, z) !== 0 && !block(this.get(x, y + k, z)).replaceable) return; // no room
    if (y + th + 2 >= H) return;
    const put = (a: number, b: number, c: number, id: number) => { const o = this.get(a, b, c); if (o === 0 || block(o).replaceable) this.set(a, b, c, id); };
    if (kind === 'pine') {
      for (let k = 2; k <= th; k++) {
        const rr = k === th ? 0 : (th - k) % 2 === 0 ? 1 : 2;
        for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++) if (Math.abs(dx) + Math.abs(dz) <= rr) put(x + dx, y + k, z + dz, leaf);
      }
      put(x, y + th, z, leaf);
    } else {
      for (let dy = th - 3; dy <= th; dy++) {
        const rad = dy >= th - 1 ? 1 : 2;
        for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) {
          if (rad === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
          if (dy === th && Math.abs(dx) + Math.abs(dz) > 1) continue;
          put(x + dx, y + dy, z + dz, leaf);
        }
      }
    }
    for (let k = 0; k < th; k++) this.set(x, y + k, z, log);
  }

  /** Called when a plant pops off on its own (no support); the game drops its item. */
  onBreak?: (x: number, y: number, z: number, id: number) => void;

  /** Height of the highest solid block in a column (for spawning). */
  surface(x: number, z: number) {
    for (let y = H - 1; y > 0; y--) { const id = this.get(x, y, z); if (isSolid[id] || id === B.water) return y; }
    return 0;
  }

  /** Is this spot open to the sky (for mobs and sleeping)? */
  skyAt(x: number, y: number, z: number) {
    for (let k = y; k < H; k++) if (isOpaque[this.get(x, k, z)]) return false;
    return true;
  }
}

// ---------------------------------------------------------------- compact edits for saving
export function packEdits(m: Map<number, number>): string {
  const bytes = new Uint8Array(m.size * 4);
  let o = 0;
  for (const [i, v] of m) { bytes[o++] = i & 255; bytes[o++] = i >> 8; bytes[o++] = v & 255; bytes[o++] = (v >> 8) & 255; }
  let s = '';
  for (let k = 0; k < bytes.length; k += 0x8000) s += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return btoa(s);
}
export function unpackEdits(b64: string): Map<number, number> {
  const s = atob(b64), m = new Map<number, number>();
  for (let o = 0; o + 3 < s.length; o += 4) m.set(s.charCodeAt(o) | (s.charCodeAt(o + 1) << 8), s.charCodeAt(o + 2) | (s.charCodeAt(o + 3) << 8));
  return m;
}
/** Decorations (`DECO` keys): 3 bytes of cell * 8 + face, 2 bytes of value. */
function packDeco(m: Map<number, number>): string {
  let s = '';
  for (const [k, v] of m) s += String.fromCharCode(k & 255, (k >> 8) & 255, k >> 16, v & 255, (v >> 8) & 255);
  return btoa(s);
}
function unpackDeco(b64: string): Map<number, number> {
  const s = atob(b64), m = new Map<number, number>();
  for (let o = 0; o + 4 < s.length; o += 5) {
    const v = s.charCodeAt(o + 3) | (s.charCodeAt(o + 4) << 8);
    if (v) m.set(s.charCodeAt(o) | (s.charCodeAt(o + 1) << 8) | (s.charCodeAt(o + 2) << 16), v);
  }
  return m;
}
/** One entry of `World.edits` for saving or sending: block edits, or a chunk's decorations (`DECO` key). */
export const packChunk = (key: string, m: Map<number, number>) => (key.startsWith(DECO) ? packDeco(m) : packEdits(m));
export const unpackChunk = (key: string, b64: string) => (key.startsWith(DECO) ? unpackDeco(b64) : unpackEdits(b64));
