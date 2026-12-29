// Village folk: friendly blocky people who live in the villages and cities (world/villages.ts, city.ts).
// Each has a job and an outfit to match (Farmer, Smith, Librarian, Shepherd, Fisher, Builder), and
// their own looks (folklooks.ts: about half are women and girls). By day they walk between home, work
// and the well (or the city fountain) and stop to chat; at night (and in the rain) they go home. Their
// jobs show: the farmer harvests and replants wheat, the smith's furnace glows, the builder puts back
// missing blocks. Tap one to swap things with them (ui/menus.ts openTrade).
//
// Cheap on old tablets: a city has 50+ people, but only the ones near the player (44 blocks) are
// brought out as creatures, at most 16 at once on weak devices (20 otherwise), nearest first; the
// rest are just their saved spots. The host's game runs them like other creatures (entities.ts calls
// `brain`), with plain steering along waypoints (door, stairs, porch, streets, a ring round the well)
// and a small grid search only when they get stuck. Guests just see them move.

import * as THREE from 'three';
import { B, isSolid, TORCH_WALL } from './blocks';
import { I } from './items';
import { Mob, MOBS, Target, EXTRA_ANIM } from './entities';
import { Generator, H } from './world/gen';
import { House, Farm, Place, Village, Job, XZ, REGION, regionVillage, villageAt, houseFrame } from './world/villages';
import { solidOf } from './world/vbuild';
import { fellOff, floatEdge, hubLeg } from './world/floatvillage';
import { World, pk } from './world/world';
import { hash3, rng } from './noise';
import { sfx } from './audio';
import { FOLK, isFolk, folkName, decodeLook } from './folklooks';
import type { Game } from './game';

export { FOLK, isFolk };
export const JOB_NAME: Record<Job, string> = { farmer: 'Farmer', smith: 'Smith', librarian: 'Librarian', shepherd: 'Shepherd', fisher: 'Fisher', builder: 'Builder', hairdresser: 'Hairdresser' };
export const JOB_ICON: Record<Job, string> = { farmer: '🌾', smith: '🔨', librarian: '📚', shepherd: '🐑', fisher: '🎣', builder: '🧱', hairdresser: '💇' };

// ---------------------------------------------------------------- moving about (also on guests)
type Pose = 'idle' | 'walk' | 'work' | 'farm' | 'read' | 'fish' | 'chat' | 'sleep';
interface Look { pose: Pose; act: number; sad: number; happy: number; sadPart?: THREE.Object3D | null }
const LOOK = new WeakMap<Mob, Look>();
const lookOf = (m: Mob) => { let l = LOOK.get(m); if (!l) { l = { pose: 'idle', act: 0, sad: 0, happy: 0 }; LOOK.set(m, l); } return l; };
function folkAnim(m: Mob, sp: number, t: number) {
  const P = m.parts!, L = lookOf(m), [armL, armR] = P.arms, head = P.head!;
  if (L.sadPart === undefined || (L.sadPart && L.sadPart.parent?.parent !== P.model)) L.sadPart = P.model.getObjectByName('sad') ?? null; // (new after a dev face-style switch)
  const mv = Math.min(1, sp), ph = t + m.id * 1.3;
  const sw = Math.sin(m.walk) * 0.6 * mv;
  let ax = -sw, bx = sw, az = 0.04, bz = -0.04, hx = 0, hy = 0;
  const pose = mv > 0.3 ? 'walk' : L.pose;
  switch (pose) {
    case 'work': bx = -1.7 + Math.abs(Math.sin(ph * 6)) * 0.9; ax = -0.5; hx = 0.25; break; // hammering
    case 'farm': if (t < L.act) { bx = -1.3 + Math.sin(ph * 14) * 0.5; hx = 0.45; } else { bx = -0.2; } break;
    case 'read': ax = bx = -1.05; az = -0.3; bz = 0.3; hx = 0.3 + Math.sin(ph * 0.4) * 0.05; break;
    case 'fish': bx = -1.25 + Math.sin(ph * 0.8) * 0.06; ax = -0.9; az = -0.3; hx = 0.1; break;
    case 'chat': hx = Math.sin(ph * 3) * 0.12; hy = Math.sin(ph * 0.7) * 0.2; if (Math.sin(ph * 0.9) > 0.4) { bx = -2.6; bz = -0.3 + Math.sin(ph * 9) * 0.3; } break;
    case 'sleep': hx = 0.35 + Math.sin(ph * 0.8) * 0.04; ax = bx = 0; break;
    case 'idle': hy = Math.sin(ph * 0.45) * 0.4; hx = Math.sin(ph * 0.3) * 0.08; break;
  }
  if (m.climbing) {
    // hand over hand up (or down) the ladder, looking up at it
    const c = Math.sin(m.walk);
    ax = -2.5 + c * 0.5; bx = -2.5 - c * 0.5; az = 0.12; bz = -0.12; hx = -0.25; hy = 0;
  }
  if (t < L.happy) { ax = -2.7 + Math.sin(ph * 10) * 0.25; bx = -2.7 - Math.sin(ph * 10) * 0.25; hx = -0.15; }
  const sad = t < L.sad;
  if (sad) { hx = 0.45; ax = bx = 0.1; }
  if (L.sadPart) L.sadPart.visible = sad;
  armL.rotation.set(ax, 0, az); armR.rotation.set(bx, 0, bz);
  head.rotation.set(hx, hy, 0);
  const b = Math.sin(ph * 2.2) * 0.01;
  P.body!.scale.set(1 + b, 1 + b, 1);
}
for (const k of FOLK) EXTRA_ANIM[k] = folkAnim;

// ---------------------------------------------------------------- trades
export interface Trade { give: [number, number][]; get: [number, number] }
const T = (give: [string, number][], get: [string, number]): Trade | null => {
  const g = give.map(([k, n]) => [I[k], n] as [number, number]);
  return g.every(x => x[0] !== undefined) && I[get[0]] !== undefined ? { give: g, get: [I[get[0]], get[1]] } : null;
};
const POOLS: Record<Job, (Trade | null)[]> = {
  farmer: [T([['wheat_item', 6]], ['bread', 2]), T([['wheat_item', 3]], ['cookie', 4]), T([['seeds', 12]], ['apple', 2]), T([['bread', 2]], ['pumpkin', 1]),
    T([['seeds', 8]], ['melon_slice', 4]), T([['wheat_item', 9]], ['hay', 1])],
  smith: [T([['iron_bar', 3], ['coal', 2]], ['iron_pick', 1]), T([['iron_bar', 2], ['coal', 2]], ['iron_sword', 1]), T([['iron_bar', 1], ['coal', 1]], ['iron_shovel', 1]),
    T([['iron_bar', 2], ['coal', 1]], ['iron_axe', 1]), T([['iron_ore', 4], ['coal', 2]], ['iron_bar', 4]), T([['coal', 3]], ['torch', 8]), T([['iron_bar', 4], ['leather', 2]], ['iron_chestplate', 1])],
  librarian: [T([['paper', 3]], ['book', 1]), T([['book', 3]], ['bookshelf', 1]), T([['book', 2]], ['hanging_lamp', 1]), T([['sparkdust', 3]], ['lamp', 1]),
    T([['glass', 3]], ['window_pane', 6]), T([['feather', 2], ['paper', 2]], ['book', 2])],
  shepherd: [T([['wool_white', 1], ['dye_red', 1]], ['wool_red', 2]), T([['wool_white', 1], ['dye_blue', 1]], ['wool_blue', 2]), T([['wool_white', 1], ['dye_yellow', 1]], ['wool_yellow', 2]),
    T([['wheat_item', 4]], ['wool_white', 2]), T([['wool_white', 3], ['oak_planks', 3]], ['bed_item', 1]), T([['wool_white', 2]], ['string', 4]), T([['wool_white', 1], ['dye_black', 1]], ['wool_black', 2])],
  fisher: [T([['string', 2]], ['cooked_meat', 2]), T([['bread', 2]], ['cooked_chicken', 2]), T([['raw_meat', 3], ['coal', 1]], ['cooked_meat', 3]),
    T([['bucket', 1]], ['water_bucket', 1]), T([['seeds', 6]], ['lily', 2]), T([['raw_chicken', 3], ['coal', 1]], ['cooked_chicken', 3]),
    // the sea (fishing.ts): fish to buy and sell, and a rod
    T([['raw_fish', 4]], ['bread', 3]), T([['bread', 2]], ['cooked_fish', 3]), T([['tropical_fish', 2]], ['gold_bar', 1]), T([['string', 3], ['oak_planks', 2]], ['fishing_rod', 1])],
  builder: [T([['cobble', 8]], ['stone_bricks', 8]), T([['oak_log', 2]], ['oak_planks', 12]), T([['sand', 4], ['coal', 1]], ['glass', 4]),
    T([['clay_ball', 8]], ['bricks', 2]), T([['stone_bricks', 4]], ['mossy_stone_bricks', 4]), T([['oak_planks', 6]], ['door_item', 2]), T([['cobble', 6]], ['cobble_steps', 8])],
  hairdresser: [], // haircuts are free (ui/wardrobe.ts openSalon)
};
/** 3-5 of a job's trades, a little different each day (the same for everyone in the world). */
export function tradesFor(job: Job, seed: number, day: number): Trade[] {
  const pool = POOLS[job].filter((t): t is Trade => !!t);
  const r = rng((seed * 31 + day * 7919) >>> 0);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, 3 + Math.floor(r() * 3));
}
export interface FolkInfo { name: string; job: Job; seed: number; trades: Trade[] }


// ---------------------------------------------------------------- the host's side: minds
/** A waypoint: x, z (cell centres) and, on stairs, upper floors and decks, the height to stand at; a 4th
 *  number 1 = on a ladder (climb there to that height). */
type Pt = [number, number, number?, number?];
interface Mind {
  v: Village; i: number; job: Job; home: House; seed: number; rest: [number, number, number];
  route: Pt[]; goal: string; task: string; taskT: number;
  /** Where to look when standing still (a block to face). */
  look: XZ | null;
  stuck: number; lastD: number; checkT: number; clock: number; speed: number;
  chat: Mob | null; chatT: number; scared: number; workT: number;
  crop: XZ | null; lit: [number, number, number] | null;
}
interface VillagerSave { p: [number, number, number] }
/** How near (blocks) folk are brought out, and how far they go before they're put away again. */
const NEAR = 44, AWAY = 54;

export class Villagers {
  /** Settlement key -> its folk who are out (spawned), by their index in the plan. */
  private live = new Map<string, Map<number, Mob>>();
  private minds = new Map<Mob, Mind>();
  private t = 0;
  private cleaned = false;
  /** Cities you've been welcomed to this time you've played. */
  private welcomed = new Set<string>();
  constructor(private game: Game) {}

  private get gen(): Generator | null { const g = this.game.world.gen; return this.game.dim === 0 && g instanceof Generator && !g.flat ? g : null; }
  isVillager(m: Mob) { return isFolk(m.kind); }
  /** How many folk may be out at once. */
  get cap() { const s = this.game.settings; return s.renderDist <= 3 || !s.fancy ? 16 : 20; }
  /** How many are out now. */
  get active() { let n = 0; for (const l of this.live.values()) n += l.size; return n; }

  /** Every frame (host or anyone running creatures): bring folk out near the player, put far ones away. */
  tick(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    const g = this.game, gen = this.gen;
    if (!this.cleaned && !g.net?.isGuest) {
      // the first villages' saved folk ("rx,rz" keys of 384-block regions) belong to villages that moved
      this.cleaned = true;
      const sv = g.save.villagers;
      if (sv) for (const k of Object.keys(sv)) if (!k.startsWith('s')) delete sv[k];
    }
    // keep their places saved; forget the ones that went (too far away, or the world changed)
    for (const [k, list] of this.live) {
      this.remember(k, list);
      for (const [i, m] of list) if (m.dead) { this.leave(m); list.delete(i); }
      if (!list.size) this.live.delete(k);
    }
    if (!gen || g.ents.puppet) return;
    const px = g.body.x, pz = g.body.z, rx = Math.floor(px / REGION), rz = Math.floor(pz / REGION);
    // welcome to the city!
    const here = villageAt(gen, Math.floor(px), Math.floor(pz));
    if (here?.city && here.grid && px > here.grid.x0 && px < here.grid.x1 && pz > here.grid.z0 && pz < here.grid.z1 && !this.welcomed.has(here.key)) {
      this.welcomed.add(here.key);
      g.ui.toast(`Welcome to ${here.name}! 🏙️`);
    }
    // everyone who could be out: their distance (folk already out count a little nearer, so they don't flicker)
    const cand: { v: Village; i: number; d: number; m?: Mob }[] = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const v = regionVillage(gen, rx + dx, rz + dz);
      if (!v || px < v.minX - AWAY || px > v.maxX + AWAY || pz < v.minZ - AWAY || pz > v.maxZ + AWAY) continue;
      const saved = (g.save.villagers?.[v.key] ?? []) as VillagerSave[], list = this.live.get(v.key);
      v.folk.forEach((_, i) => {
        const m = list?.get(i);
        const p = m ? [m.body.x, m.body.y, m.body.z] : this.spot(v, i, saved[i]);
        const d = Math.hypot(p[0] - px, p[2] - pz);
        if (d < (m ? AWAY : NEAR)) cand.push({ v, i, d: m ? d - 8 : d, m });
      });
    }
    cand.sort((a, b) => a.d - b.d);
    const keep = new Set(cand.slice(0, this.cap));
    for (const c of cand) if (c.m && !keep.has(c)) this.putAway(c.v, c.i, c.m);
    for (const [k, list] of this.live) for (const [i, m] of list) if (!cand.some(c => c.m === m)) { const v = this.minds.get(m)?.v; if (v) this.putAway(v, i, m); else { g.ents.removeMob(m); list.delete(i); } void k; }
    for (const c of keep) if (!c.m) this.bringOut(c.v, c.i);
  }
  /** Where one of the folk is (saved) or should be (home). */
  private spot(v: Village, i: number, s?: VillagerSave): [number, number, number] {
    const p = s?.p;
    if (p && p.every(Number.isFinite) && p[1] > 0 && p[1] < H) return p;
    const f = v.folk[i], h = v.houses[f.house];
    return [f.rest[0] + 0.5, (h.floorY[f.rest[1]] ?? h.y) + 1.05, f.rest[2] + 0.5];
  }
  /** Save where each of a settlement's folk is. */
  private remember(key: string, list: Map<number, Mob>) {
    const s = this.game.save;
    if (this.game.net?.isGuest) return;
    const rec = (s.villagers ??= {})[key] ?? [];
    for (const [i, m] of list) if (!m.dead) rec[i] = { p: [Math.round(m.body.x * 10) / 10, Math.round(m.body.y * 10) / 10, Math.round(m.body.z * 10) / 10] };
    s.villagers[key] = rec;
  }
  private leave(m: Mob) {
    const st = this.minds.get(m);
    if (st?.lit) this.furnace(st, false);
    this.minds.delete(m);
  }
  private putAway(v: Village, i: number, m: Mob) {
    const list = this.live.get(v.key);
    if (list) { this.remember(v.key, new Map([[i, m]])); list.delete(i); if (!list.size) this.live.delete(v.key); }
    this.leave(m);
    this.game.ents.removeMob(m);
  }
  private bringOut(v: Village, i: number) {
    const w = this.game.world, f = v.folk[i];
    const [x, y, z] = this.spot(v, i, (this.game.save.villagers?.[v.key] ?? [])[i] as VillagerSave | undefined);
    if (!w.isLoaded(Math.floor(x), Math.floor(z))) return;
    const m = this.game.ents.spawnMob(f.job, x, y, z, undefined, f.look);
    const seed = (v.seed + i * 977) >>> 0;
    this.minds.set(m, {
      v, i, job: f.job, home: v.houses[f.house], seed, rest: f.rest, route: [], goal: '', task: '', taskT: hash3(i, 1, 2, seed) * 6,
      look: null, stuck: 0, lastD: 99, checkT: 0, clock: 0, speed: 0, chat: null, chatT: 0, scared: 0, workT: 0, crop: null, lit: null,
    });
    m.brain = (mm, dt) => this.think(mm, dt);
    m.climbs = true;
    let list = this.live.get(v.key);
    if (!list) { list = new Map(); this.live.set(v.key, list); }
    list.set(i, m);
  }

  /** Night-time Gloomlings and Mudlumps chase folk who are out of doors (they just run home). */
  targets(daylight: number): Target[] {
    if (daylight > 0.4) return [];
    const out: Target[] = [];
    for (const [m, st] of this.minds) if (!m.dead && !placeAt(st.v, m.body.x, m.body.z, 0, m.body.y)) out.push({ id: `vil:${m.id}`, x: m.body.x, y: m.body.y, z: m.body.z, heldId: 0, alive: true });
    return out;
  }
  scare(who: string) {
    for (const [m, st] of this.minds) if (`vil:${m.id}` === who) { st.scared = 10; st.goal = ''; lookOf(m).sad = performance.now() / 1000 + 3; }
  }
  /** Bumped by a player: a sad face and a little push, never any harm. */
  poke(m: Mob, fromX: number, fromZ: number) {
    lookOf(m).sad = performance.now() / 1000 + 2.5;
    sfx.aww();
    if (this.game.ents.puppet) return;
    const dx = m.body.x - fromX, dz = m.body.z - fromZ, l = Math.hypot(dx, dz) || 1;
    m.body.vx = dx / l * 5; m.body.vz = dz / l * 5; m.body.vy = 4;
    m.hp = MOBS[m.kind].hp;
  }
  /** A happy hop and waving arms after a swap. */
  cheer(m: Mob) {
    lookOf(m).happy = performance.now() / 1000 + 1.6;
    if (m.body.onGround && !this.game.ents.puppet) m.body.vy = 5;
  }
  /** Name, job and today's trades of one of the folk (works on guests too, from the plan and their looks). */
  info(m: Mob): FolkInfo | null {
    if (!isFolk(m.kind)) return null;
    const st = this.minds.get(m);
    let seed = st?.seed ?? 0;
    if (!st) {
      const gen = this.gen, v = gen ? villageAt(gen, Math.floor(m.body.x), Math.floor(m.body.z), 40) : null;
      let i = v ? v.folk.findIndex(f => f.job === m.kind && f.look === m.look) : -1;
      if (v && i < 0) i = v.folk.findIndex(f => f.job === m.kind);
      seed = v && i >= 0 ? (v.seed + i * 977) >>> 0 : m.id * 7919;
    }
    const job = m.kind as Job;
    return { name: folkName(m.look, seed, s => hash3(s, 3, 7, 11)), job, seed, trades: tradesFor(job, seed, this.game.day) };
  }
  /** Faces the player while the trade menu is open. */
  faceTo(m: Mob, x: number, z: number) {
    const st = this.minds.get(m);
    if (st) { st.route = []; st.look = [x - 0.5, z - 0.5]; st.chatT = 6; }
    else m.yaw = Math.atan2(x - m.body.x, z - m.body.z);
  }

  // ---------------------------------------------------------------- thinking (host only)
  private think(m: Mob, dt: number): number {
    m.hp = MOBS[m.kind].hp;
    const st = this.minds.get(m);
    if (!st) return 0;
    const g = this.game, b = m.body;
    // far away: think twice a second and keep going the same way between
    const far = Math.hypot(b.x - g.body.x, b.z - g.body.z) > 32;
    st.clock += dt;
    if (far && st.clock < 0.5) return st.speed;
    const step = st.clock; st.clock = 0;
    st.taskT -= step; st.scared -= step; st.chatT -= step; st.workT -= step;
    const L = lookOf(m);
    if (st.v.style === 'abyss' && fellOff(st.v, b, st.rest, st.home)) { st.route = []; st.goal = ''; } // fell from a floating village (floatvillage.ts)

    const day = g.dayLevel(), night = day < 0.3, rainy = g.weather.rain > 0.6;
    if (st.taskT <= 0) { st.task = this.pickTask(st); st.taskT = 18 + hash3(st.seed, g.day, Math.floor(st.taskT * 10), 5) * 25 + Math.random() * 8; }
    const want = st.scared > 0 || night || rainy ? 'home' : st.chatT > 0 ? st.goal : st.task;
    if (want !== st.goal) this.setGoal(m, st, want);

    // walking
    if (st.route.length) {
      if (st.lit) this.furnace(st, false);
      const [tx, tz, ty, lad] = st.route[0];
      const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      if (lad) return st.speed = this.climb(m, st, tx, tz, ty!, d, step);
      m.climbY = undefined;
      if (d < (st.route.length === 1 ? 0.5 : 0.4)) { st.route.shift(); st.stuck = 0; st.lastD = 99; return st.speed = 0.3; }
      this.door(st, tx, tz, d);
      // climb out of water onto the bank; jump a little higher than animals (up a whole block)
      if (b.hitWall && g.world.get(Math.floor(b.x), Math.floor(b.y + 0.3), Math.floor(b.z)) === B.water) b.y += 0.6;
      else if (b.hitWall && b.vy > 6 && b.vy < 8) b.vy = 8.4;
      st.checkT -= step;
      if (st.checkT <= 0) {
        st.checkT = 1.5;
        if (st.lastD - d < 0.3) this.unstick(m, st, tx, tz, st.route[0][2]);
        st.lastD = d;
      }
      if (st.v.style === 'abyss' && floatEdge((x, y, z) => g.world.get(x, y, z), b, dx / (d || 1), dz / (d || 1))) { st.route = []; b.vx = b.vz = 0; return st.speed = 0; } // never off the edge of an island
      m.dir = Math.atan2(dx, dz);
      L.pose = 'walk';
      // up on a deck or a bridge: never step off the edge (the rails are only posts); stop and let unstick find a way
      if (b.onGround && dropAhead(g.world, b.x + dx / (d || 1) * 0.55, b.y, b.z + dz / (d || 1) * 0.55)) return st.speed = 0;
      return st.speed = (st.scared > 0 ? 2.6 : MOBS[m.kind].speed) * Math.min(1, d + 0.3);
    }
    // arrived: do the thing
    st.speed = 0;
    m.climbY = undefined;
    this.atGoal(m, st, night);
    if (st.look) m.dir = Math.atan2(st.look[0] + 0.5 - b.x, st.look[1] + 0.5 - b.z);
    return 0;
  }

  /** A ladder waypoint: walk into the ladder's cell, face its wall and climb (entities.ts moves the body toward
   *  climbY at CLIMB blocks a second) until the feet are at the waypoint's height. */
  private climb(m: Mob, st: Mind, tx: number, tz: number, ty: number, d: number, step: number): number {
    const b = m.body, w = this.game.world, dy = ty - b.y;
    if (d < 0.45 && (Math.abs(dy) < (dy > 0 ? 0.06 : 0.25) || (dy < 0 && b.onGround && -dy < 0.6))) {
      st.route.shift(); st.stuck = 0; st.lastD = 99; m.climbY = undefined; return 0;
    }
    m.climbY = ty;
    lookOf(m).pose = 'walk';
    st.checkT -= step;
    if (st.checkT <= 0) {
      st.checkT = 1.5;
      const left = d + Math.abs(dy);
      if (st.lastD - left < 0.3) this.unstick(m, st, tx, tz, ty);
      st.lastD = left;
    }
    if (d > 0.22) { m.dir = Math.atan2(tx - b.x, tz - b.z); return MOBS[m.kind].speed * Math.min(1, d + 0.3); }
    // on it: face the wall it hangs on
    const x = Math.floor(tx), z = Math.floor(tz);
    for (const yy of [Math.floor(b.y + 0.5), Math.floor(b.y + 0.05), Math.floor(ty) - 1, Math.floor(ty)]) {
      if (w.get(x, yy, z) !== B.ladder) continue;
      const [wx, wz] = TORCH_WALL[w.getMeta(x, yy, z)] ?? [0, 0];
      if (wx || wz) m.dir = Math.atan2(wx, wz);
      break;
    }
    return 0;
  }

  private pickTask(st: Mind): string {
    const r = Math.random();
    const busy = st.job === 'farmer' || st.job === 'builder' ? 0.65 : 0.55;
    return r < busy ? 'work' : r < busy + 0.25 ? 'well' : r < busy + 0.35 ? 'visit' : 'home';
  }

  private setGoal(m: Mob, st: Mind, goal: string) {
    st.goal = goal; st.look = null; st.crop = null; st.chat = null; st.workT = 0;
    const v = st.v, L = lookOf(m);
    L.pose = 'idle';
    let target: XZ = [st.rest[0], st.rest[2]], into: Place | null = st.home, fl = st.rest[1];
    if (goal === 'well') {
      const a = Math.random() * Math.PI * 2, R = v.ringR - 1;
      target = [v.x + Math.cos(a) * R - 0.5, v.z + Math.sin(a) * R - 0.5]; into = null; fl = 0;
    } else if (goal === 'visit') {
      const h = v.city ? nearHouse(v, st.home) : v.houses[Math.floor(Math.random() * v.houses.length)];
      target = h.porch; into = null; fl = 0;
    } else if (goal === 'work') {
      const w = this.workSpot(m, st);
      target = w.at; into = w.into; fl = 0;
    }
    st.route = this.routeTo(m, st, target, into, fl);
    // housemates don't stand in exactly the same spot
    const last = st.route[st.route.length - 1];
    if (last) last[st.i % 2 ? 0 : 1] += (st.i % 4 < 2 ? 0.3 : -0.3);
  }

  /** Where a job is done (and the house or farm it's in, if any). */
  private workSpot(m: Mob, st: Mind): { at: XZ; into: Place | null } {
    const v = st.v;
    const byKind = (...k: House['kind'][]) => (k.includes(st.home.kind) && st.home.work ? st.home : nearest(v.houses.filter(h => k.includes(h.kind) && (h.work || h.kind === 'smithy')), st.home));
    switch (st.job) {
      case 'farmer': {
        const f = nearestFarm(v, st.home);
        if (f) return { at: f.inside, into: f };
        break;
      }
      case 'smith': case 'librarian': {
        const h = st.job === 'smith' ? byKind('smithy') : byKind('library', 'libtower');
        if (h?.work) return { at: h.work, into: h };
        break;
      }
      case 'fisher':
        if (v.water) return { at: [v.water.x, v.water.z], into: null };
        return { at: [v.x + 3, v.z], into: null }; // no water near: by the well
      case 'shepherd': {
        const sheep = this.game.ents.mobs.filter(s => s.kind === 'sheep' && Math.hypot(s.body.x - m.body.x, s.body.z - m.body.z) < 30);
        if (sheep.length && !v.city) { const s = sheep[Math.floor(Math.random() * sheep.length)]; return { at: [Math.floor(s.body.x + 1.5), Math.floor(s.body.z)], into: null }; }
        return { at: st.home.porch, into: null };
      }
      case 'builder': {
        const h = v.city ? nearHouse(v, st.home) : v.houses[Math.floor(Math.random() * v.houses.length)];
        return { at: h.porch, into: null };
      }
      case 'hairdresser':
        // behind the salon chair (world/salon.ts)
        if (st.home.salon && st.home.work) return { at: st.home.work, into: st.home };
        break;
    }
    return { at: st.home.porch, into: null };
  }

  /** Waypoints: down the stairs, out through the door (and down the stoop), along the paths or streets,
   *  in through the next door and up its stairs. Cell coords in, centres out. */
  private routeTo(m: Mob, st: Mind, target: XZ, into: Place | null, fl: number): Pt[] {
    const v = st.v, b = m.body, pts: Pt[] = [];
    const c = (p: XZ, y?: number): Pt => [p[0] + 0.5, p[1] + 0.5, y];
    // up on a tree house's deck or a bridge: the way back to that house's front deck first
    const up = aloft(v, b.x, b.y, b.z);
    let cur = up ? up.house : placeAt(v, b.x, b.z, 0, b.y);
    const curFl = !up && cur && 'floorY' in cur ? floorAt(cur as House, b.y) : 0;
    if (up) pts.push(...up.pts);
    const intoH = into && 'floorY' in into ? (into as House) : null;
    if (cur && cur !== into) {
      const ch = 'floorY' in cur ? (cur as House) : null;
      if (!up) {
        if (ch) pts.push(...stairs(ch, curFl, 0));
        pts.push(c(cur.inside, cur.y + 1), c(cur.door, cur.y + 1));
      }
      // tree house to tree house over a bridge: stay up in the trees
      const br = ch?.tree && intoH?.tree ? bridgeWay(v, ch, intoH) : null;
      if (br) {
        pts.push(...br);
        pts.push(c(intoH!.door, intoH!.y + 1), c(intoH!.inside, intoH!.y + 1), ...stairs(intoH!, 0, fl));
        pts.push(c(target, (intoH!.floorY[fl] ?? intoH!.y) + 1));
        return pts;
      }
      pts.push(...(ch?.tree ? ladderDown(ch) : (cur.stoop ?? []).map(s => c(s))), c(cur.porch));
      cur = null;
    }
    if (!into || cur !== into) {
      const from: [number, number] = pts.length ? [pts[pts.length - 1][0], pts[pts.length - 1][1]] : [b.x, b.z];
      const to = c(into ? into.porch : target);
      pts.push(...outdoorLeg(v, from, [to[0], to[1]]));
      if (into) {
        pts.push(c(into.porch), ...(intoH?.tree ? ladderDown(intoH).reverse() : [...(into.stoop ?? [])].reverse().map(s => c(s))), c(into.door, into.y + 1), c(into.inside, into.y + 1));
        if (intoH) pts.push(...stairs(intoH, 0, fl));
      }
    } else if (up) {
      // back on its own deck: in through the door
      pts.push(c(into.door, into.y + 1), c(into.inside, into.y + 1));
      if (intoH) pts.push(...stairs(intoH, 0, fl));
    } else if (intoH && curFl !== fl) pts.push(...stairs(intoH, curFl, fl));
    pts.push(c(target, intoH ? (intoH.floorY[fl] ?? intoH.y) + 1 : undefined));
    return pts;
  }

  /** Open a closed door that's in the way (doors in settlements are left open for the folk). */
  private door(st: Mind, tx: number, tz: number, d: number) {
    if (d > 2.2) return;
    const w = this.game.world, x = Math.floor(tx), z = Math.floor(tz);
    const p = st.v.houses.find(h => h.door[0] === x && h.door[1] === z);
    if (!p) return;
    const y = p.y + 1;
    if (w.get(x, y, z) !== B.door || w.getMeta(x, y, z) & 4) return;
    w.set(x, y, z, B.door, w.getMeta(x, y, z) | 4);
    if (w.get(x, y + 1, z) === B.door) w.set(x, y + 1, z, B.door, w.getMeta(x, y + 1, z) | 4);
    sfx.door();
  }

  /** Not getting closer: find a way with a small grid search, or (failing that) just hop there. */
  private unstick(m: Mob, st: Mind, tx: number, tz: number, ty?: number) {
    st.stuck++;
    const b = m.body;
    if (st.stuck <= 2 && ty === undefined) {
      const path = gridPath(this.game.world, Math.floor(b.x), Math.floor(b.y + 0.2), Math.floor(b.z), Math.floor(tx), Math.floor(tz));
      if (path && path.length > 1) { st.route.splice(0, 0, ...path.slice(1, -1)); return; }
    }
    if (st.stuck >= 3 || ty !== undefined && st.stuck >= 2) {
      const gen = this.gen, cx = Math.floor(tx), cz = Math.floor(tz);
      const y = gen ? standY(this.game.world, cx, ty !== undefined ? Math.floor(ty) - 1 : st.v.style === 'abyss' ? st.v.y - 4 : gen.height(cx, cz) - 4, cz) : null;
      if (y !== null) { b.x = tx; b.z = tz; b.y = y + 0.02; b.vx = b.vz = b.vy = 0; }
      st.route.shift(); st.stuck = 0; st.lastD = 99;
    }
  }

  private atGoal(m: Mob, st: Mind, night: boolean) {
    const L = lookOf(m), w = this.game.world, v = st.v;
    if (st.chatT > 0 && st.chat && !st.chat.dead) { L.pose = 'chat'; st.look = [st.chat.body.x - 0.5, st.chat.body.z - 0.5]; return; }
    if (st.chatT > 0 && !st.chat) { L.pose = 'idle'; return; } // talking to a player (trade menu)
    st.chat = null;
    switch (st.goal) {
      case 'home': L.pose = night ? 'sleep' : 'idle'; if (!st.look) st.look = st.home.porch; return;
      case 'well': L.pose = 'idle'; st.look = [v.x, v.z]; this.findChat(m, st); return;
      case 'visit': L.pose = 'idle'; st.look ??= [v.x, v.z]; this.findChat(m, st); return;
    }
    // work
    switch (st.job) {
      case 'smith': {
        const h = st.home.kind === 'smithy' ? st.home : nearest(v.houses.filter(x => x.kind === 'smithy'), st.home);
        if (h?.face) { st.look = h.face; L.pose = 'work'; if (h.furnace && !st.lit) { st.lit = h.furnace; this.furnace(st, true); } } else L.pose = 'idle';
        return;
      }
      case 'librarian': {
        const h = nearest(v.houses.filter(x => (x.kind === 'library' || x.kind === 'libtower') && x.face), st.home);
        L.pose = h?.face ? 'read' : 'idle'; st.look = h?.face ?? null;
        return;
      }
      case 'fisher':
        L.pose = 'fish'; st.look = v.water ? [v.water.fx, v.water.fz] : [v.x, v.z];
        if (Math.random() < 0.02 && this.near(m, 14)) sfx.splash();
        return;
      case 'farmer': {
        const f = nearestFarm(v, st.home);
        if (!f) return;
        L.pose = 'farm';
        if (st.workT > 0) return;
        if (st.crop) {
          // tend the crop it walked to: harvest ripe wheat and plant seeds again, help young ones grow
          const [x, z] = st.crop, y = f.y + 1;
          if (w.isLoaded(x, z) && w.get(x, y - 1, z) === B.farmland) {
            const id = w.get(x, y, z), meta = w.getMeta(x, y, z);
            // (farming.ts) carrots and potatoes are harvested and replanted the same way as wheat
            const crop = id === B.wheat || id === B.carrots || id === B.potatoes;
            if (crop && (meta & 3) >= 3) { w.set(x, y, z, id, 0); if (this.near(m, 16)) sfx.pickup(); }
            else if (id === 0) w.set(x, y, z, B.wheat, 0);
            if (crop || id === 0) w.growing.add(pk(x, y, z)); // (replanted ones too: same block, so set() doesn't add it)
          }
          L.act = performance.now() / 1000 + 1.2;
          st.look = st.crop; st.crop = null; st.workT = 1.6 + Math.random() * 1.5;
          return;
        }
        // next: a ripe or empty one if there is one
        const y = f.y + 1, start = Math.floor(Math.random() * f.crops.length);
        let pick = f.crops[start];
        for (let k = 0; k < f.crops.length; k++) {
          const c = f.crops[(start + k) % f.crops.length], id = w.get(c[0], y, c[1]);
          if (id === 0 || ((id === B.wheat || id === B.carrots || id === B.potatoes) && (w.getMeta(c[0], y, c[1]) & 3) >= 3)) { pick = c; break; }
        }
        // stand next to it (on the farmland side), facing it
        st.crop = pick;
        const b = m.body, path = gridPath(w, Math.floor(b.x), Math.floor(b.y + 0.2), Math.floor(b.z), pick[0], pick[1]);
        st.route = path && path.length > 1 ? path.slice(1) : [[pick[0] + 0.5, pick[1] + 0.5]];
        return;
      }
      case 'shepherd':
        L.pose = 'idle';
        if (st.workT <= 0) { st.workT = 8; const s = this.game.ents.mobs.find(x => x.kind === 'sheep' && Math.hypot(x.body.x - m.body.x, x.body.z - m.body.z) < 10); st.look = s ? [s.body.x - 0.5, s.body.z - 0.5] : null; if (Math.random() < 0.3) st.goal = ''; }
        return;
      case 'hairdresser':
        L.pose = st.home.salon && st.home.face ? 'work' : 'idle';
        st.look = st.home.salon ? st.home.face : null;
        return;
      case 'builder': {
        L.pose = 'idle';
        if (st.workT > 0) return;
        st.workT = 4;
        const h = placeAt(v, m.body.x, m.body.z, 2) as House | null;
        if (h && 'floorY' in h && this.repair(m, st, h)) { L.pose = 'farm'; L.act = performance.now() / 1000 + 1; }
        else if (Math.random() < 0.5) st.goal = ''; // on to another house
        return;
      }
    }
  }

  /** Builder: put back a missing wall or roof block of a house (from the plan). */
  private repair(m: Mob, st: Mind, h: House): boolean {
    const gen = this.gen;
    if (!gen) return false;
    const w = this.game.world, s = solidOf(gen, st.v, h), n = s.length / 5, g = this.game;
    if (!n) return false;
    for (let k = 0; k < 6; k++) {
      const i = Math.floor(Math.random() * n) * 5, x = s[i], y = s[i + 1], z = s[i + 2];
      if (!w.isLoaded(x, z) || w.get(x, y, z) !== 0) continue;
      // not where someone is standing
      const pb = g.body;
      if (Math.abs(pb.x - x - 0.5) < 1 && Math.abs(pb.z - z - 0.5) < 1 && pb.y < y + 1 && pb.y + pb.h > y) continue;
      w.set(x, y, z, s[i + 3], s[i + 4]);
      st.look = [x, z];
      if (this.near(m, 16)) sfx.place('wood');
      return true;
    }
    return false;
  }

  /** Two folk standing about near each other have a chat. */
  private findChat(m: Mob, st: Mind) {
    if (Math.random() > 0.15) return;
    for (const [o, os] of this.minds) {
      if (o === m || os.v !== st.v || os.route.length || os.chatT > 0 || (os.goal !== 'well' && os.goal !== 'visit')) continue;
      if (Math.hypot(o.body.x - m.body.x, o.body.z - m.body.z) > 5) continue;
      const t = 5 + Math.random() * 4;
      st.chat = o; os.chat = m; st.chatT = os.chatT = t;
      if (this.near(m, 14)) sfx.mobIdle(m.kind, Math.hypot(m.body.x - this.game.body.x, m.body.z - this.game.body.z));
      return;
    }
  }
  private near(m: Mob, r: number) { return Math.hypot(m.body.x - this.game.body.x, m.body.z - this.game.body.z) < r; }

  /** The smith's furnace glows while they work (unless a player has their own fire going in it). */
  private furnace(st: Mind, on: boolean) {
    const w = this.game.world, f = st.lit;
    if (!f) return;
    if (!on) st.lit = null;
    if (!w.isLoaded(f[0], f[2]) || w.entities.has(pk(f[0], f[1], f[2]))) return;
    const id = w.get(f[0], f[1], f[2]), meta = w.getMeta(f[0], f[1], f[2]);
    if (on && id === B.furnace) w.set(f[0], f[1], f[2], B.furnace_lit, meta);
    if (!on && id === B.furnace_lit) w.set(f[0], f[1], f[2], B.furnace, meta);
  }

  // ---------------------------------------------------------------- dev helpers
  /** Dev builds: the nearest settlement centre (searching regions around you): any, a style ('desert',
   *  'snowy', 'timber'...), 'city', 'village' or 'water' (one with a fisher's hut). */
  nearest(want?: string): { x: number; y: number; z: number; houses: number; folk: number; style: string; bio: string; city: boolean; name: string; key: string } | null {
    const gen = this.gen;
    if (!gen) return null;
    const rx = Math.floor(this.game.body.x / REGION), rz = Math.floor(this.game.body.z / REGION);
    let best: Village | null = null, bd = 1e9;
    for (let r = 0; r <= 12 && !best; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
      const v = regionVillage(gen, rx + dx, rz + dz);
      if (!v) continue;
      if (want === 'city' ? !v.city : want === 'village' ? v.city : want === 'water' ? !v.houses.some(h => h.kind === 'fishery') : want ? v.style !== want || v.city : false) continue;
      const d = Math.hypot(v.x - this.game.body.x, v.z - this.game.body.z);
      if (d < bd) { bd = d; best = v; }
    }
    return best ? { x: best.x, y: best.y, z: best.z, houses: best.houses.length, folk: best.folk.length, style: best.style, bio: best.bio, city: best.city, name: best.name, key: best.key } : null;
  }
  /** Dev builds: fly to the nearest settlement (creative). */
  goVillage(dx = 0, dy = 20, dz = 0, want?: string) {
    if (!import.meta.env.DEV) return null;
    const v = this.nearest(want);
    if (!v) return null;
    this.game.flying = true;
    this.game.teleport(v.x + 0.5 + dx, v.y + dy, v.z + 0.5 + dz);
    return v;
  }
  /** Dev builds: the settlement plan whose area you're in. */
  plan() { const gen = this.gen; return import.meta.env.DEV && gen ? villageAt(gen, Math.floor(this.game.body.x), Math.floor(this.game.body.z), 40) : null; }
  /** Dev/testing: settlements in a square of regions round (x, z): counts of villages, cities, buildings and folk. */
  stats(x: number, z: number, regions = 10) {
    if (!import.meta.env.DEV) return null;
    const gen = this.gen;
    if (!gen) return null;
    const rx0 = Math.floor(x / REGION) - regions, rz0 = Math.floor(z / REGION) - regions, out = { area: (2 * regions + 1) ** 2 * REGION * REGION, villages: 0, cities: 0, styles: {} as Record<string, number>,
      cityBuildings: [] as number[], cityFolk: [] as number[], villageFolk: [] as number[], tall: [] as number[], women: 0, folk: 0, mansions: 0, settlements: 0, regions: (2 * regions + 1) ** 2, cityRegions: 0, ms: 0 };
    const t0 = performance.now();
    for (let rz = rz0; rz <= rz0 + 2 * regions; rz++) for (let rx = rx0; rx <= rx0 + 2 * regions; rx++) {
      const v = regionVillage(gen, rx, rz);
      if (!v) continue;
      out.settlements++;
      out.mansions += v.houses.filter(h => h.kind === 'mansion').length;
      for (const f of v.folk) { out.folk++; if (f.look & 1) out.women++; }
      if (v.city) { out.cities++; out.cityBuildings.push(v.houses.length); out.cityFolk.push(v.folk.length); out.tall.push(v.houses.filter(h => h.floorY.length >= 4).length); }
      else { out.villages++; out.villageFolk.push(v.folk.length); out.styles[v.style] = (out.styles[v.style] ?? 0) + 1; }
    }
    out.ms = Math.round(performance.now() - t0);
    return out;
  }
  /** Dev/testing: the folk out now near you. */
  debug() {
    if (!import.meta.env.DEV) return null;
    return { active: this.active, cap: this.cap, folk: [...this.minds].map(([m, s]) => ({ id: m.id, job: s.job, look: m.look, woman: !!((m.look ?? 0) & 1), goal: s.goal, x: m.body.x, y: m.body.y, z: m.body.z, route: s.route.length, pose: lookOf(m).pose })) };
  }
}

// ---------------------------------------------------------------- helpers
function placeAt(v: Village, x: number, z: number, pad = 0, y?: number): Place | null {
  for (const p of v.houses) if ((y === undefined || !p.tree || y > p.y + 0.5) && x >= p.minX - pad && x < p.maxX + 1 + pad && z >= p.minZ - pad && z < p.maxZ + 1 + pad) return p;
  for (const p of v.farms) if (x >= p.minX - pad && x < p.maxX + 1 + pad && z >= p.minZ - pad && z < p.maxZ + 1 + pad) return p;
  return null;
}
/** Which storey of a house someone at height y is on. */
function floorAt(h: House, y: number): number {
  let f = 0;
  for (let i = 1; i < h.floorY.length; i++) if (y >= h.floorY[i] + 0.5) f = i;
  return f;
}
/** Waypoints up (or down) a house's stairs from storey a to storey b. */
function stairs(h: House, a: number, b: number): Pt[] {
  const out: Pt[] = [], at = (p: XZ, y: number): Pt => [p[0] + 0.5, p[1] + 0.5, y];
  const Y = (f: number) => (h.floorY[f] ?? h.floorY[h.floorY.length - 1] + 4) + 1;
  for (let f = a; f < b && f < h.climb.length; f++) { const [foot, top, land] = h.climb[f]; out.push(at(foot, Y(f)), at(top, Y(f + 1)), at(land, Y(f + 1))); }
  for (let f = a - 1; f >= b && f >= 0; f--) { if (!h.climb[f]) continue; const [foot, top, land] = h.climb[f]; out.push(at(land, Y(f + 1)), at(top, Y(f + 1)), at(foot, Y(f))); }
  return out;
}
/** A tree house's way down from its door: the front deck, the gap in the rail, the ladder's top and foot. */
function ladderDown(h: House): Pt[] {
  return h.tree!.out.map(([x, z, y, l]) => [x + 0.5, z + 0.5, y, l] as Pt);
}
/** Over the bridge from one tree house's front deck to the other's (or null if no bridge joins them). */
function bridgeWay(v: Village, a: House, b: House): Pt[] | null {
  const ia = v.houses.indexOf(a), ib = v.houses.indexOf(b);
  const br = v.bridges?.find(q => (q.a === ia && q.b === ib) || (q.a === ib && q.b === ia));
  if (!br) return null;
  const fwd = br.a === ia, ea = a.tree!.ends[fwd ? br.ea : br.eb], eb = b.tree!.ends[fwd ? br.eb : br.ea];
  const y = br.y + 1, c = (p: XZ): Pt => [p[0] + 0.5, p[1] + 0.5, y];
  const cells = fwd ? br.cells : [...br.cells].reverse();
  return [c(a.tree!.out[0] as unknown as XZ), c(ea.via), ...cells.map(c), c(eb.via), c(b.tree!.out[0] as unknown as XZ)];
}
/** Up on a tree house's deck (or a bridge between two): that house, and the way to its front deck by the door. */
function aloft(v: Village, x: number, y: number, z: number): { house: House; pts: Pt[] } | null {
  if (!v.bridges) return null;
  const cx = Math.floor(x), cz = Math.floor(z);
  for (const h of v.houses) {
    const t = h.tree;
    if (!t || y < h.y + 0.6 || y > h.y + 3) continue;
    const [x0, z0, x1, z1] = t.core;
    if (cx < x0 || cx > x1 || cz < z0 || cz > z1 || (cx >= h.minX && cx <= h.maxX && cz >= h.minZ && cz <= h.maxZ)) continue;
    return { house: h, pts: [[t.out[0][0] + 0.5, t.out[0][1] + 0.5, h.y + 1]] };
  }
  for (const br of v.bridges) {
    if (y < br.y + 0.6 || y > br.y + 3) continue;
    const k = br.cells.findIndex(([bx, bz]) => Math.abs(bx - cx) + Math.abs(bz - cz) <= 1);
    if (k < 0) continue;
    // back to the nearer end
    const toA = k < br.cells.length / 2, h = v.houses[toA ? br.a : br.b], e = h.tree!.ends[toA ? br.ea : br.eb];
    const cells = toA ? br.cells.slice(0, k + 1).reverse() : br.cells.slice(k);
    const pts: Pt[] = cells.map(([bx, bz]) => [bx + 0.5, bz + 0.5, br.y + 1]);
    pts.push([e.via[0] + 0.5, e.via[1] + 0.5, br.y + 1], [h.tree!.out[0][0] + 0.5, h.tree!.out[0][1] + 0.5, br.y + 1]);
    return { house: h, pts };
  }
  return null;
}
function nearest<T extends Place>(list: T[], h: House): T | null {
  let best: T | null = null, bd = 1e9;
  for (const f of list) { const d = Math.hypot(f.door[0] - h.door[0], f.door[1] - h.door[1]); if (d < bd) { bd = d; best = f; } }
  return best;
}
function nearestFarm(v: Village, h: House): Farm | null { return nearest(v.farms, h); }
/** A house not far from this one (cities are big: folk visit their neighbours). */
function nearHouse(v: Village, h: House): House {
  const near = v.houses.filter(o => Math.abs(o.door[0] - h.door[0]) + Math.abs(o.door[1] - h.door[1]) < 50);
  return near[Math.floor(Math.random() * near.length)] ?? h;
}
/** From one outdoor point to another: in a village straight, round the well if it's in the way; in a
 *  city along the streets (to the nearest street, along it, round the fountain). */
function outdoorLeg(v: Village, a: [number, number], b: [number, number]): Pt[] {
  if (!v.grid) return v.style === 'abyss' ? hubLeg(v, a, b) : ringLeg(v, a, b);
  const g = v.grid;
  const snap = (p: [number, number]) => {
    let bx = 1e9, kx = 0, bz = 1e9, kz = 0;
    for (const x of g.xs) { const d = Math.abs(p[0] - (x + 0.5)); if (d < bx) { bx = d; kx = x + 0.5; } }
    for (const z of g.zs) { const d = Math.abs(p[1] - (z + 0.5)); if (d < bz) { bz = d; kz = z + 0.5; } }
    return bx <= bz ? { vert: true, line: kx, p: [kx, p[1]] as [number, number] } : { vert: false, line: kz, p: [p[0], kz] as [number, number] };
  };
  const near = (vals: number[], t: number) => { let best = vals[0] + 0.5; for (const q of vals) if (Math.abs(q + 0.5 - t) < Math.abs(best - t)) best = q + 0.5; return best; };
  const sa = snap(a), sb = snap(b);
  const corners: [number, number][] = [a, sa.p];
  if (sa.vert && sb.vert) { if (sa.line !== sb.line) { const zm = near(g.zs, (sa.p[1] + sb.p[1]) / 2); corners.push([sa.line, zm], [sb.line, zm]); } }
  else if (!sa.vert && !sb.vert) { if (sa.line !== sb.line) { const xm = near(g.xs, (sa.p[0] + sb.p[0]) / 2); corners.push([xm, sa.line], [xm, sb.line]); } }
  else if (sa.vert) corners.push([sa.line, sb.line]);
  else corners.push([sb.line, sa.line]);
  corners.push(sb.p, b);
  const out: Pt[] = [];
  for (let i = 1; i < corners.length; i++) { out.push(...ringLeg(v, corners[i - 1], corners[i])); out.push([corners[i][0], corners[i][1]]); }
  return out;
}
/** Round the centre (well, fountain) if it's in the way. */
function ringLeg(v: Village, a: [number, number], b: [number, number]): Pt[] {
  const cx = v.x + 0.5, cz = v.z + 0.5, R = v.ringR;
  const ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez || 1;
  const t = Math.max(0, Math.min(1, ((cx - a[0]) * ex + (cz - a[1]) * ez) / l2));
  if (Math.hypot(a[0] + ex * t - cx, a[1] + ez * t - cz) > R - 0.4) return [];
  const aa = Math.atan2(a[1] - cz, a[0] - cx), ab = Math.atan2(b[1] - cz, b[0] - cx);
  let d = ab - aa;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 4)));
  const out: Pt[] = [];
  for (let k = 0; k <= n; k++) { const t2 = aa + (d * k) / n; out.push([cx + Math.cos(t2) * R, cz + Math.sin(t2) * R]); }
  return out;
}
/** Would a step to (x, z) drop more than 3 blocks (off a deck or a bridge)? Ladders and water below are fine. */
function dropAhead(w: World, x: number, y: number, z: number): boolean {
  const cx = Math.floor(x), cz = Math.floor(z), fy = Math.floor(y + 0.05);
  if (!w.isLoaded(cx, cz)) return false;
  for (let k = 0; k <= 3; k++) {
    const id = w.get(cx, fy - k, cz);
    if (isSolid[id] || id === B.ladder || id === B.water) return false;
  }
  return true;
}
const passable = (w: World, x: number, y: number, z: number) => { const id = w.get(x, y, z); return !isSolid[id] || (id === B.door && (w.getMeta(x, y, z) & 4) !== 0); };
const standable = (w: World, x: number, y: number, z: number) => passable(w, x, y, z) && passable(w, x, y + 1, z) && isSolid[w.get(x, y - 1, z)] === 1 && w.get(x, y - 1, z) !== B.fence;
/** The lowest place to stand in a column from a little under the given height up (a floor, not a roof), or null. */
function standY(w: World, x: number, y: number, z: number): number | null {
  for (let k = Math.max(2, y); k < Math.min(H - 2, y + 20); k++) if (standable(w, x, k, z)) return k;
  return null;
}
/** A small breadth-first search over standable cells (at most 12 blocks each way). Returns cell centres. */
function gridPath(w: World, sx: number, sy: number, sz: number, tx: number, tz: number): [number, number][] | null {
  const R = 12, N = R * 2 + 1;
  if (Math.abs(tx - sx) > R || Math.abs(tz - sz) > R) return null;
  const prev = new Int32Array(N * N).fill(-1), ys = new Int16Array(N * N);
  const id = (x: number, z: number) => (x - sx + R) * N + (z - sz + R);
  const q: number[] = [sx, sy, sz];
  prev[id(sx, sz)] = id(sx, sz); ys[id(sx, sz)] = sy;
  for (let h = 0; h < q.length; h += 3) {
    const x = q[h], y = q[h + 1], z = q[h + 2];
    if (x === tx && z === tz) {
      const path: [number, number][] = [];
      let k = id(x, z);
      while (true) { const px = Math.floor(k / N) + sx - R, pz = (k % N) + sz - R; path.unshift([px + 0.5, pz + 0.5]); if (prev[k] === k) break; k = prev[k]; }
      return path;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz;
      if (Math.abs(nx - sx) > R || Math.abs(nz - sz) > R || prev[id(nx, nz)] >= 0) continue;
      for (const dy of [0, 1, -1, -2]) {
        const ny = y + dy;
        if (dy === 1 && !passable(w, x, y + 2, z)) continue;
        if (!standable(w, nx, ny, nz)) continue;
        prev[id(nx, nz)] = id(x, z); ys[id(nx, nz)] = ny;
        q.push(nx, ny, nz);
        break;
      }
    }
  }
  return null;
}
void THREE; void I; void rng; void houseFrame; void decodeLook;
