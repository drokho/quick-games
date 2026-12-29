// Farming: crops on farmland (wheat, carrots, potatoes, pumpkin and melon stems), wet and dry farmland,
// sugar cane by the water, berry bushes, cake, and farm animals (feeding, babies, eggs).
//
// Plants change only when world.ts's crop tick picks them (a small chance each frame for each block in
// `world.growing`), so nothing here scans the world every frame: water near farmland is looked for when
// a crop on it ticks. Animals: the host's game (or a single player's) runs them; guests send 'feed'.

import * as THREE from 'three';
import { B, block, DIR4, isGrassy, isSolid } from './blocks';
import { I } from './items';
import { hash3 } from './noise';
import { CS, H, SEA, idx } from './world/gen';
import type { Biome } from './world/gen';
import type { World } from './world/world';
import type { Game } from './game';
import type { Mob, Target } from './entities';
import { sfx } from './audio';

// ---------------------------------------------------------------- blocks that grow
/** Blocks world.ts keeps in its `growing` set (the crop tick calls farmTick for them). */
const GROWS = new Uint8Array(256);
for (const id of [B.wheat, B.cotton_plant, B.carrots, B.potatoes, B.pumpkin_stem, B.melon_stem, B.sugar_cane, B.berry_bush, B.farmland]) GROWS[id] = 1;
export const growsAlone = (id: number) => GROWS[id] === 1;
export const isStem = (id: number) => id === B.pumpkin_stem || id === B.melon_stem;
const fruitOf = (stem: number) => (stem === B.pumpkin_stem ? B.pumpkin : B.melon);

/** Tile of a crop at its stage (mesher.ts). */
export function cropTile(id: number, m: number): string {
  if (id === B.carrots) return `carrots_${m & 3}`;
  if (id === B.potatoes) return `potatoes_${m & 3}`;
  if (isStem(id)) return `stem_${m & 3}`;
  if (id === B.cotton_plant) return `cotton_${Math.min(3, m & 3)}`; // the wardrobe's cotton (avatar.ts, clothesData.ts)
  return `wheat_${Math.min(3, m & 3)}`;
}
/** Tile of a cross-shaped farm plant that changes with meta (mesher.ts), or null for the block's own tile. */
export function plantTile(id: number, m: number): string | null {
  return id === B.berry_bush ? `berry_bush_${m & 3}` : null;
}
/** Wet farmland's faces (mesher.ts): darker soil on top. */
export const WET_FARMLAND = ['dirt', 'dirt', 'farmland_wet', 'farmland_wet', 'dirt', 'dirt'];
/** A plant that may stand on this (besides solid ground and farmland): sugar cane on sugar cane. */
export const floorOk = (id: number, below: number) => id === B.sugar_cane && below === B.sugar_cane;
/** Berry bushes are prickly: walking through one slows you down (game.ts). */
export const slowsYou = (id: number) => id === B.berry_bush;

/** Water within 4 blocks across (level with the farmland or one up) makes farmland wet. */
function waterNear(w: World, x: number, y: number, z: number) {
  for (let dy = 0; dy <= 1; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (w.get(x + dx, y + dy, z + dz) === B.water) return true;
  return false;
}
/** Is this farmland wet (water close, or rain falling on it)? */
export function farmlandWetAt(w: World, x: number, y: number, z: number) {
  return (w.growth > 1 && w.skyAt(x, y + 1, z)) || waterNear(w, x, y, z);
}
/** Checks a farmland block and shows it wet (meta 1) or dry; returns whether it's wet. */
function updateFarmland(w: World, x: number, y: number, z: number) {
  const wet = farmlandWetAt(w, x, y, z);
  if ((w.getMeta(x, y, z) & 1) !== (wet ? 1 : 0)) w.set(x, y, z, B.farmland, wet ? 1 : 0);
  return wet;
}

/** One growth step for a farm block the crop tick picked. Returns false when it no longer needs ticks. */
export function farmTick(w: World, x: number, y: number, z: number, id: number): boolean {
  if (id === B.farmland) {
    const up = w.get(x, y + 1, z);
    if (isSolid[up]) { w.set(x, y, z, B.dirt); return false; } // squashed under a block
    const wet = updateFarmland(w, x, y, z);
    // dry and bare: it slowly turns back into dirt
    if (!wet && up === 0 && Math.random() < 0.35) { w.set(x, y, z, B.dirt); return false; }
    return true;
  }
  if (id === B.sugar_cane) {
    if (w.get(x, y + 1, z) !== 0 || y + 1 >= H) return false;
    let n = 1;
    while (n < 3 && w.get(x, y - n, z) === B.sugar_cane) n++;
    if (n >= 3) return false;
    if (Math.random() < 0.5) return true;
    w.set(x, y + 1, z, B.sugar_cane); // the new top keeps growing (world.set adds it)
    return false;
  }
  if (id === B.berry_bush) {
    const m = w.getMeta(x, y, z) & 3;
    if (m >= 3) return false;
    if (Math.random() < 0.5) return true;
    w.set(x, y, z, B.berry_bush, m + 1);
    return m + 1 < 3;
  }
  if (id !== B.wheat && id !== B.cotton_plant && id !== B.carrots && id !== B.potatoes && !isStem(id)) return false;
  // crops: twice as fast on wet farmland (dry farmland skips half the steps)
  const wet = w.get(x, y - 1, z) === B.farmland && updateFarmland(w, x, y - 1, z);
  if (!wet && Math.random() < 0.5) return true;
  const m = w.getMeta(x, y, z);
  if (isStem(id)) return stemTick(w, x, y, z, id, m);
  if ((m & 3) < 3) { w.set(x, y, z, id, (m & 3) + 1); return (m & 3) + 1 < 3; }
  return false;
}

/** A grown stem puts a pumpkin or melon on an empty grass, dirt or farmland spot next to it. */
function stemTick(w: World, x: number, y: number, z: number, id: number, m: number): boolean {
  const fruit = fruitOf(id);
  if (m & 8) {
    const [dx, dz] = DIR4[(m >> 4) & 3];
    if (w.get(x + dx, y, z + dz) !== fruit) w.set(x, y, z, id, 3); // its fruit was picked: grow another
    return true;
  }
  if ((m & 7) < 3) { w.set(x, y, z, id, (m & 7) + 1); return true; }
  const k = Math.floor(Math.random() * 4), [dx, dz] = DIR4[k], nx = x + dx, nz = z + dz;
  if (!w.isLoaded(nx, nz)) return true;
  const there = w.get(nx, y, nz), under = w.get(nx, y - 1, nz);
  if (there !== 0 && !(block(there).replaceable && there !== B.water)) return true;
  if (!isGrassy(under) && under !== B.dirt && under !== B.farmland) return true;
  w.set(nx, y, nz, fruit, fruit === B.pumpkin ? Math.floor(Math.random() * 4) : 0);
  w.set(x, y, z, id, 3 | 8 | (k << 4));
  return true;
}

/** Wild sugar cane and berry bushes in a chunk that just loaded join the crop tick (world.ts load). */
export function farmScan(w: World, blocks: Uint8Array, meta: Uint8Array, cx: number, cz: number, top: number) {
  const n = Math.min(H, top) * CS * CS;
  for (let i = SEA * CS * CS; i < n; i++) {
    const id = blocks[i];
    if (id !== B.sugar_cane && id !== B.berry_bush) continue;
    if (id === B.berry_bush ? (meta[i] & 3) >= 3 : i + CS * CS < blocks.length && blocks[i + CS * CS] !== 0) continue;
    const x = i % CS, z = Math.floor(i / CS) % CS, y = Math.floor(i / (CS * CS));
    w.growing.add(`${cx * CS + x},${y},${cz * CS + z}`);
  }
}

/** What breaking a farm block gives (its drop is 'farm' in blocks.ts): [item, count] pairs. */
export function farmDrops(id: number, meta: number): [number, number][] {
  const ripe = (meta & 7) >= 3, n = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
  switch (id) {
    case B.carrots: return [[I.carrot, ripe ? n(2, 4) : 1]];
    case B.potatoes: return ripe ? [[I.potato, n(2, 4)]] : [[I.potato, 1]];
    case B.pumpkin_stem: return [[I.pumpkin_seeds, 1]];
    case B.melon_stem: return [[I.melon_seeds, 1]];
    case B.berry_bush: return [[I.berries, ripe ? n(2, 3) : 1]];
    case B.cake: return meta === 0 ? [[B.cake, 1]] : []; // a cut cake crumbles
  }
  return [];
}

/** Tapping a block with something you can plant. null: not a farming thing here (the game carries on);
 *  ok: it's planted (the game takes one from your hand); otherwise msg says why not. */
export function plantWhat(w: World, hit: { x: number; y: number; z: number; id: number }, held: number): { ok: boolean; msg?: string } | null {
  const { x, y, z, id } = hit;
  const air = w.get(x, y + 1, z) === 0 && y + 1 < H;
  const crop = held === I.carrot ? B.carrots : held === I.potato ? B.potatoes : held === I.pumpkin_seeds ? B.pumpkin_stem : held === I.melon_seeds ? B.melon_stem : 0;
  if (crop) {
    if (id === B.farmland && air) { w.set(x, y + 1, z, crop, 0); return { ok: true }; }
    // vegetables are food too: away from farmland a tap is just a tap (hold to eat)
    return crop === B.carrots || crop === B.potatoes ? null : { ok: false, msg: 'Seeds grow on farmland. Make some with a hoe!' };
  }
  if (held === I.berries) {
    if ((isGrassy(id) || id === B.dirt || id === B.farmland) && air) { w.set(x, y + 1, z, B.berry_bush, 0); return { ok: true }; }
    return null;
  }
  if (held === B.sugar_cane) {
    if (id === B.sugar_cane) {
      // tapping cane stacks one more on top (up to 3 tall)
      let ty = y; while (w.get(x, ty + 1, z) === B.sugar_cane) ty++;
      let tall = 1; while (w.get(x, ty - tall, z) === B.sugar_cane) tall++;
      if (tall >= 3 || ty + 1 >= H || w.get(x, ty + 1, z) !== 0) return { ok: false, msg: 'Sugar cane grows 3 blocks tall at most.' };
      w.set(x, ty + 1, z, B.sugar_cane); return { ok: true };
    }
    const ground = id === B.sand || id === B.red_sand || id === B.dirt || id === B.mud || isGrassy(id);
    const wet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => w.get(x + dx, y, z + dz) === B.water);
    if (ground && wet && air) { w.set(x, y + 1, z, B.sugar_cane); return { ok: true }; }
    return { ok: false, msg: 'Sugar cane grows on sand, grass or dirt right next to water.' };
  }
  return null;
}

// ---------------------------------------------------------------- wild plants (gen.ts)
/** After the other surface plants: small carrot and potato patches (plains, forests), sugar cane on the banks
 *  of lakes and rivers, and berry bushes (forests, snowy places, cherry groves). Pure function of the seed. */
export function farmGen(s: number, x0: number, z0: number, blocks: Uint8Array, meta: Uint8Array, heights: Int16Array, biomes: Biome[]) {
  for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) {
    const wx = x0 + x, wz = z0 + z, h = heights[z * CS + x], bio = biomes[z * CS + x];
    if (h + 3 >= H) continue;
    const top = blocks[idx(x, h, z)], above = idx(x, h + 1, z);
    if (blocks[above] !== 0) continue;
    // sugar cane where the bank meets the water
    if (h === SEA && bio !== 'snowy' && (top === B.sand || top === B.dirt || isGrassy(top)) && hash3(wx >> 2, 41, wz >> 2, s) < 0.35 && hash3(wx, 42, wz, s) < 0.45) {
      const water = (dx: number, dz: number) => { const ax = x + dx, az = z + dz; return ax >= 0 && ax < CS && az >= 0 && az < CS && blocks[idx(ax, SEA, az)] === B.water; };
      if (water(1, 0) || water(-1, 0) || water(0, 1) || water(0, -1)) {
        const n = 1 + Math.floor(hash3(wx, 43, wz, s) * 3);
        for (let k = 1; k <= n && blocks[idx(x, h + k, z)] === 0; k++) blocks[idx(x, h + k, z)] = B.sugar_cane;
        continue;
      }
    }
    if (!isGrassy(top)) continue;
    // carrot and potato patches: a few plants in the middle of the odd 8x8 cell
    if ((bio === 'plains' || bio === 'forest' || bio === 'birch') && top === B.grass) {
      const lx = wx & 7, lz = wz & 7;
      if (lx >= 2 && lx <= 5 && lz >= 2 && lz <= 5 && hash3(wx >> 3, 31, wz >> 3, s) < 0.035 && hash3(wx, 32, wz, s) < 0.4) {
        blocks[above] = hash3(wx >> 3, 33, wz >> 3, s) < 0.5 ? B.carrots : B.potatoes;
        meta[above] = 3;
        continue;
      }
    }
    // berry bushes, in loose clumps
    if (bio === 'forest' || bio === 'birch' || bio === 'snowy' || bio === 'cherry') {
      if (hash3(wx >> 3, 34, wz >> 3, s) < 0.12 && hash3(wx, 35, wz, s) < 0.07) {
        blocks[above] = B.berry_bush;
        meta[above] = 1 + Math.floor(hash3(wx, 36, wz, s) * 3);
      }
    }
  }
}

// ---------------------------------------------------------------- farm animals
/** Per-creature farm state (Mob.farm). Only the host's game changes it; guests get baby / love flags. */
export interface FarmState {
  /** Seconds until a baby grows up (0: grown up). */
  baby: number;
  /** Seconds left looking for a mate after being fed. */
  love: number;
  /** Seconds before it can have another baby. */
  cd: number;
  /** Seconds the two in love have been side by side (a baby comes after MATE_TIME). */
  mate: number;
  partner: Mob | null;
  /** Babies follow a parent around. */
  parent: Mob | null;
  /** Chickens: seconds to the next egg. */
  egg: number;
  /** Fed or born here: it stays (and is saved) instead of wandering off for good when you leave. */
  keep: boolean;
  /** Seconds to the next heart while in love. */
  heart: number;
  /** Drawn small (baby look applied). */
  small: boolean;
}
const GROW_UP = 600, COOLDOWN = 300, LOVE = 30, MATE_TIME = 3;
/** Breeding stops (a "too crowded" puff) with this many animals within CROWD_R blocks, or this many about overall. */
const CROWD = 30, CROWD_R = 16, CROWD_ALL = 60;
/** Saved farm animals kept at most (oldest go first). */
const KEEP_MAX = 200;
/** What each farm animal eats (and follows you for). */
const FOOD: Record<string, number[]> = {
  cow: [I.wheat_item], sheep: [I.wheat_item], pig: [I.carrot, I.potato, I.baked_potato], chicken: [I.seeds, I.pumpkin_seeds, I.melon_seeds],
};
const NAMES: Record<string, string> = { cow: 'cow', sheep: 'sheep', pig: 'pig', chicken: 'chicken' };
const newState = (keep: boolean): FarmState => ({ baby: 0, love: 0, cd: 0, mate: 0, partner: null, parent: null, egg: 300 + Math.random() * 300, keep, heart: 0, small: false });

/** Babies: small, with a big head (cute). Grown ups get their normal size back. */
export function setBabyLook(m: Mob, on: boolean) {
  const f = m.farm ?? (m.farm = newState(false));
  if (f.small === on) return;
  f.small = on;
  m.group.scale.setScalar(on ? 0.55 : 1);
  m.parts?.head?.scale.setScalar(on ? 1.45 : 1);
  const k = on ? 0.6 : 1 / 0.6;
  m.body.w *= k; m.body.h *= k;
}
/** Host: the extra numbers for a creature in the mobs message (after shorn): baby, in love. */
export const farmBits = (m: Mob): number[] => [m.farm && m.farm.baby > 0 ? 1 : 0, m.farm && m.farm.love > 0 ? 1 : 0];
/** Guest: apply them (older hosts send neither: nothing changes). */
export function applyFarmBits(m: Mob, baby: number | undefined, love: number | undefined) {
  if (baby === undefined) return;
  setBabyLook(m, baby === 1);
  m.farm!.love = love === 1 ? 1 : 0;
}

type Saved = [string, number, number, number, number, number, number];

/** One heart or puff floating up from a creature. */
interface Bit { s: THREE.Sprite; t: number; life: number; vy: number }
let heartMat: THREE.SpriteMaterial | null = null, puffMat: THREE.SpriteMaterial | null = null;
function spriteMat(draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas'); c.width = c.height = 16;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: true });
}

export class Farming {
  /** Farm animals that are away (out of range, or in another world), by [kind, x, y, z, baby, cooldown, dim]. */
  private away: Saved[] = [];
  private bits: Bit[] = [];
  private t = 0;
  private sayT = 0;

  constructor(private g: Game) {
    const a = (g.save as { farm?: { a?: unknown } }).farm?.a;
    if (Array.isArray(a)) for (const r of a) if (Array.isArray(r) && typeof r[0] === 'string' && FOOD[r[0]] && r.slice(1).every(Number.isFinite)) this.away.push(r as Saved);
    g.ents.steer = (m, p) => this.steer(m, p);
  }

  private say(t: string) { const now = performance.now(); if (now - this.sayT > 2500) { this.sayT = now; this.g.ui.toast(t); } }
  private takeOne() {
    const inv = this.g.inv, s = inv.held;
    if (!s || this.g.creative) return;
    if (--s.n <= 0) inv.slots[inv.sel] = null;
    inv.changed();
  }
  private give(id: number, n: number, x: number, y: number, z: number) {
    const left = this.g.inv.add(id, n);
    if (left > 0) this.g.ents.drop(id, left, x, y, z);
    sfx.pickup();
  }

  /** Tapping a farm block: pick a ripe berry bush, eat a slice of cake. True when handled. */
  tap(hit: { x: number; y: number; z: number; id: number }): boolean {
    const g = this.g, w = g.world, { x, y, z, id } = hit;
    if (id === B.berry_bush) {
      if ((w.getMeta(x, y, z) & 3) < 3) return false;
      w.set(x, y, z, B.berry_bush, 1);
      w.growing.add(`${x},${y},${z}`); // same block, new meta: set() doesn't add it again
      this.give(I.berries, 2 + Math.floor(Math.random() * 2), x + 0.5, y + 0.6, z + 0.5);
      sfx.place('plant');
      return true;
    }
    if (id === B.cake) {
      if (!g.creative && g.hunger >= 20 && !g.peaceful) { this.say('You\'re full! Save the cake for later.'); return true; }
      const m = w.getMeta(x, y, z) & 7;
      if (m >= 5) w.set(x, y, z, 0); else w.set(x, y, z, B.cake, m + 1);
      if (!g.creative) { g.hunger = Math.min(20, g.hunger + 2); g.ui.hud(); }
      sfx.eat();
      return true;
    }
    return false;
  }

  // ---- feeding and breeding
  private isFarmAnimal = (m: Mob) => !!FOOD[m.kind] && !m.brain;
  /** Tapping a creature: feed it if you're holding its food. True when handled (no hit). */
  feed(m: Mob): boolean {
    const g = this.g, held = g.inv.held;
    if (!held || !this.isFarmAnimal(m) || !FOOD[m.kind].includes(held.id)) return false;
    if (g.net?.isGuest && g.ents.puppet) {
      // the host's game owns its animals: tell it, and show a heart here straight away
      g.net.feed?.(m, held.id);
      this.takeOne(); sfx.eat(); this.burst(m, 1);
      return true;
    }
    if (this.fed(m, true)) this.takeOne();
    return true;
  }
  /** Host: a friend fed one of its animals. */
  fedBy(m: Mob, item: number) {
    if (this.isFarmAnimal(m) && FOOD[m.kind].includes(item)) this.fed(m, false);
  }
  /** Returns whether the food was eaten. */
  private fed(m: Mob, mine: boolean): boolean {
    const f = m.farm ?? (m.farm = newState(true));
    f.keep = true;
    const say = (t: string) => { if (mine) this.say(t); };
    if (f.baby > 0) {
      f.baby -= f.baby * 0.1 + 20; // treats help babies grow
      sfx.eat(); this.burst(m, 1);
      return true;
    }
    if (f.love > 0) { say(`This ${NAMES[m.kind]} is already looking for a friend!`); return false; }
    if (f.cd > 0) { say(`This ${NAMES[m.kind]} needs a rest before another baby (${Math.ceil(f.cd / 60)} min).`); return false; }
    if (this.crowded(m)) { this.puff(m); say('Too crowded here for more animals! Give them more room.'); return false; }
    f.love = LOVE; f.heart = 0; f.mate = 0;
    sfx.eat(); this.burst(m, 3);
    return true;
  }
  private crowded(m: Mob) {
    let near = 0, all = 0;
    for (const o of this.g.ents.mobs) {
      if (o.dead || o.brain || !FOOD[o.kind]) continue;
      all++;
      if (Math.abs(o.body.x - m.body.x) < CROWD_R && Math.abs(o.body.z - m.body.z) < CROWD_R) near++;
    }
    return near >= CROWD || all >= CROWD_ALL;
  }
  private findMate(m: Mob): Mob | null {
    let best: Mob | null = null, bd = 64;
    for (const o of this.g.ents.mobs) {
      if (o === m || o.kind !== m.kind || o.dead || !o.farm || o.farm.love <= 0 || o.farm.baby > 0) continue;
      if (o.farm.partner && o.farm.partner !== m && !o.farm.partner.dead) continue;
      const d = (o.body.x - m.body.x) ** 2 + (o.body.z - m.body.z) ** 2;
      if (d < bd && Math.abs(o.body.y - m.body.y) < 3) { bd = d; best = o; }
    }
    return best;
  }
  private born(a: Mob, b: Mob) {
    const fa = a.farm!, fb = b.farm!;
    fa.love = fb.love = 0; fa.cd = fb.cd = COOLDOWN; fa.partner = fb.partner = null; fa.mate = fb.mate = 0;
    if (this.crowded(a)) { this.puff(a); return; }
    const kid = this.g.ents.spawnMob(a.kind, (a.body.x + b.body.x) / 2, Math.max(a.body.y, b.body.y) + 0.1, (a.body.z + b.body.z) / 2);
    kid.farm = newState(true);
    kid.farm.baby = GROW_UP; kid.farm.parent = Math.random() < 0.5 ? a : b;
    setBabyLook(kid, true);
    this.burst(kid, 6);
    if (this.near(a, 20)) sfx.levelUp();
  }
  private near(m: Mob, r: number) { const b = this.g.body; return Math.abs(m.body.x - b.x) < r && Math.abs(m.body.z - b.z) < r; }

  /** Entities' passive creatures ask where to go: a mate, you holding their food, a parent. Returns a speed
   *  factor (and sets m.dir), or -1 to just wander. */
  steer(m: Mob, p: Target): number {
    const f = m.farm, b = m.body;
    const toward = (x: number, z: number) => { m.dir = Math.atan2(x - b.x, z - b.z); };
    if (f && f.love > 0 && f.partner && !f.partner.dead) {
      const q = f.partner.body;
      toward(q.x, q.z);
      return Math.hypot(q.x - b.x, q.z - b.z) > 1.1 ? 1 : 0;
    }
    const food = FOOD[m.kind];
    const wants = food ? food.includes(p.heldId) : p.heldId === I.wheat_item;
    if (p.alive && wants && !(f && f.love > 0)) {
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      if (d < 9) { toward(p.x, p.z); return d > 1.8 ? 1 : 0; }
    }
    if (f && f.baby > 0 && f.parent && !f.parent.dead) {
      const q = f.parent.body, d = Math.hypot(q.x - b.x, q.z - b.z);
      if (d > 3.5 && d < 24) { toward(q.x, q.z); return 1.15; }
    }
    return -1;
  }

  /** Every frame after the creatures move: hearts and puffs float up; the host also grows babies, pairs
   *  animals in love, lays eggs and puts farm animals away when you go far (and back when you return). */
  tick(dt: number) {
    const g = this.g;
    this.bits = this.bits.filter(p => {
      p.t += dt;
      p.s.position.y += p.vy * dt;
      p.s.scale.setScalar(0.35 * Math.min(1, (p.life - p.t) * 3));
      if (p.t < p.life) return true;
      g.renderer.scene.remove(p.s);
      return false;
    });
    if (g.ents.puppet) {
      // guests: hearts over the host's animals in love
      for (const m of g.ents.mobs) if (m.farm && m.farm.love > 0 && (m.farm.heart -= dt) <= 0) { m.farm.heart = 0.7; this.burst(m, 1); }
      return;
    }
    for (const m of g.ents.mobs) {
      if (m.dead) continue;
      if (m.kind === 'chicken' && !m.farm) m.farm = newState(false);
      const f = m.farm;
      if (!f) continue;
      if (f.cd > 0) f.cd -= dt;
      if (f.baby > 0) {
        f.baby -= dt;
        if (f.baby <= 0) { f.baby = 0; f.parent = null; setBabyLook(m, false); }
      }
      if (f.love > 0) {
        f.love -= dt;
        if ((f.heart -= dt) <= 0) { f.heart = 0.7; this.burst(m, 1); }
        if (!f.partner || f.partner.dead || !f.partner.farm || f.partner.farm.love <= 0) { f.partner = this.findMate(m); f.mate = 0; }
        const q = f.partner;
        if (q && q.farm) {
          q.farm.partner = m;
          if (Math.hypot(q.body.x - m.body.x, q.body.z - m.body.z) < 1.6) {
            f.mate += dt;
            if (f.mate >= MATE_TIME && m.id < q.id) this.born(m, q);
          } else f.mate = 0;
        }
        if (f.love <= 0) { f.love = 0; f.partner = null; }
      }
      // chickens lay an egg now and then
      if (m.kind === 'chicken' && f.baby <= 0 && (f.egg -= dt) <= 0) {
        f.egg = 300 + Math.random() * 300;
        g.ents.drop(I.egg, 1, m.body.x, m.body.y + 0.3, m.body.z, undefined, [0, 1.5, 0]);
        if (this.near(m, 16)) sfx.pop();
      }
    }
    this.t += dt;
    if (this.t >= 1) { this.t = 0; this.keepTrack(); }
  }

  private record(m: Mob): Saved {
    const r = (v: number) => Math.round(v * 100) / 100, f = m.farm!;
    return [m.kind, r(m.body.x), r(m.body.y), r(m.body.z), Math.round(f.baby), Math.round(Math.max(0, f.cd)), this.g.world.dim];
  }
  /** Once a second: farm animals far away are put away, and come back when you're near again. */
  private keepTrack() {
    const g = this.g, w = g.world, px = g.body.x, pz = g.body.z;
    let gone = false;
    for (const m of g.ents.mobs) {
      if (m.dead || !m.farm?.keep) continue;
      const fx = Math.floor(m.body.x), fz = Math.floor(m.body.z);
      if (Math.hypot(m.body.x - px, m.body.z - pz) > 60 || !w.isLoaded(fx, fz)) { this.away.push(this.record(m)); g.ents.removeMob(m); gone = true; }
    }
    if (gone) g.ents.mobs = g.ents.mobs.filter(m => !m.dead);
    if (!this.away.length) return;
    this.away = this.away.filter(r => {
      const [kind, x, y, z, baby, cd, dim] = r;
      if (dim !== w.dim || Math.hypot(x - px, z - pz) > 48) return true;
      if (!w.isLoaded(Math.floor(x), Math.floor(z)) || isSolid[w.get(Math.floor(x), Math.floor(y + 0.1), Math.floor(z))]) return true;
      const m = g.ents.spawnMob(kind as Mob['kind'], x, y + 0.05, z);
      m.farm = newState(true);
      m.farm.cd = cd;
      if (baby > 0) { m.farm.baby = baby; setBabyLook(m, true); }
      return false;
    });
    if (this.away.length > KEEP_MAX) this.away.splice(0, this.away.length - KEEP_MAX);
  }
  /** Before going through a portal: the farm animals here are put away (they're back when you return). */
  putAllAway() {
    const g = this.g;
    if (g.ents.puppet) return;
    for (const m of g.ents.mobs) if (!m.dead && m.farm?.keep) { this.away.push(this.record(m)); g.ents.removeMob(m); }
    g.ents.mobs = g.ents.mobs.filter(m => !m.dead);
  }
  /** For the world save: every farm animal, here or away. */
  toJSON(): { a: Saved[] } {
    const here = this.g.ents.puppet ? [] : this.g.ents.mobs.filter(m => !m.dead && m.farm?.keep).map(m => this.record(m));
    return { a: [...this.away, ...here].slice(-KEEP_MAX) };
  }

  // ---- hearts and puffs
  /** Hearts floating up from a creature (pets.ts uses them too). */
  burst(m: Mob, n: number) { this.emit(m, n, false); }
  puff(m: Mob) { this.emit(m, 5, true); sfx.fade(); }
  private emit(m: Mob, n: number, puff: boolean) {
    if (this.bits.length > 40) return;
    if (!heartMat) heartMat = spriteMat(c => {
      c.fillStyle = '#7a0e22';
      for (const [x, y, w] of [[3, 3, 4], [9, 3, 4], [2, 4, 12], [2, 5, 12], [2, 6, 12], [3, 7, 10], [4, 8, 8], [5, 9, 6], [6, 10, 4], [7, 11, 2]]) c.fillRect(x, y, w, 1);
      c.fillStyle = '#f0405a';
      for (const [x, y, w] of [[3, 4, 3], [10, 4, 3], [3, 5, 10], [3, 6, 10], [4, 7, 8], [5, 8, 6], [6, 9, 4], [7, 10, 2]]) c.fillRect(x, y, w, 1);
      c.fillStyle = '#ffb0c0'; c.fillRect(4, 5, 2, 1);
    });
    if (!puffMat) puffMat = spriteMat(c => {
      c.fillStyle = 'rgba(200,200,210,0.9)'; c.beginPath(); c.arc(8, 8, 6, 0, Math.PI * 2); c.fill();
      c.fillStyle = 'rgba(245,245,250,0.9)'; c.beginPath(); c.arc(6.5, 6.5, 3, 0, Math.PI * 2); c.fill();
    });
    const b = m.body;
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(puff ? puffMat : heartMat);
      s.position.set(b.x + (Math.random() - 0.5) * 0.8, b.y + b.h + 0.1 + Math.random() * 0.3, b.z + (Math.random() - 0.5) * 0.8);
      s.scale.setScalar(0.35);
      s.renderOrder = 5;
      this.g.renderer.scene.add(s);
      this.bits.push({ s, t: 0, life: puff ? 0.9 : 1.1 + Math.random() * 0.4, vy: puff ? 0.6 : 0.9 });
    }
  }
  clear() {
    for (const p of this.bits) this.g.renderer.scene.remove(p.s);
    this.bits = [];
  }
}
