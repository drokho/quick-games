// Carts on the Rail Track (rails.ts): plain carts to ride, chest carts, and the Puffer Engine that drives
// itself on coal and pulls a train. Track can run up walls and over ceilings, so carts go round loops.
//
// How it moves: carts that touch join into a train. A train is a list of cars along the track with one speed;
// the first car is moved along the track and every other one is placed a fixed gap behind the one before it,
// following the track (round loops too). Gravity pulls along the track (averaged over the cars), so a train speeds
// down hills and slows going up; Zoom Track speeds it up, Stop Track stops it, a fuelled engine drives it. A cart
// upside down (on a ceiling) needs speed to hold on: too slow there and it falls off, safely, and lands. Too slow
// going up a wall, it just rolls back down. All of it runs in fixed 1/120 s steps, so slow tablets give the same ride.
//
// Riding: tap a cart (or the engine) to get in; the Get off button (Shift, B) gets out, like a horse. On the engine,
// forward/back is the throttle (back past stop is reverse) and jump stops it. The camera turns upside down with the
// cart, smoothed (Settings > Coaster camera: Level keeps the picture upright instead).
//
// Multiplayer: the host runs every cart and sends their places in 'cart' messages ten times a second; guests draw
// them smoothly and send their taps and the throttle to the host. Each cart says who rides it (a player id), so
// every game seats that player's avatar in it. Saved in `save.carts` (trains, couplings, fuel, who rides).

import * as THREE from 'three';
import { B, BLOCKS, STORAGE, block, isSolid, torchMetaFor } from './blocks';
import { H } from './world/gen';
import { I } from './items';
import { pathAt, sample, neighbour, isRail, mountFor, placeRail, railsLosingSupport, railEnds, railMeta, DV, SHAPES, RAIL_LINES } from './rails';
import { Skin, Shape, Paint, Paints, speckle, both, tone, skinMaterial } from './entities';
import { move, rayBox, stuck, hasFloor, Body, Hit } from './physics';
import { lightAt } from './world/mesher';
import { synthNoise, synthTone, sfx } from './audio';
import { addItemArt } from './textures';
import type { Game } from './game';
import type { Slot } from './world/world';
import { ITEM_LINES } from './ui/iteminfo';

// ---------------------------------------------------------------- tuning
/** Distance between the middles of coupled cars, along the track. */
const GAP = 1.3;
/** Gravity along the track (blocks/s²): a bit gentler than falling, so loops are easy to get round. */
const G = 20;
/** Upside down, a cart slower than this lets go. */
const GRIP = 4;
const VMAX = 24, STEP = 1 / 120;
const BOOST_V = 16, BOOST_A = 30, BRAKE_A = 24;
/** The engine: top speed at full throttle and its pull. */
const ENGINE_V = 13, ENGINE_A = 12;
/** Hits to break a cart (healing one a second after the last hit). */
const HP = 4;
/** Seconds of driving per fuel item. */
const FUEL: Record<number, number> = {};
const KINDS = ['cart', 'chest_cart', 'engine_cart'] as const;
export type CartKind = 0 | 1 | 2;
const kindItem = (k: number) => I[KINDS[k]];
const KIND_OF: Record<number, CartKind> = {};

interface TrackPos { x: number; y: number; z: number; s: number; dir: 1 | -1 }
export interface Car {
  id: number; kind: CartKind;
  /** Where it is on the track (null while it's off the track, falling or sitting on the ground). */
  tp: TrackPos | null;
  body: Body | null;
  /** Faces against its train's direction (an engine pushing from the back). */
  flip: boolean;
  fuel: number; throttle: number;
  hp: number; hitT: number;
  items?: Slot[];
  /** '' nobody, 'me' you, or a friend's player id. */
  rider: string;
  /** A rider's push on a plain cart (-1..1), toward the cart's front. */
  push: number;
  group: THREE.Group; mat: THREE.MeshBasicMaterial; wheels: THREE.Object3D[];
  /** Now (from the track or the body): the wheel point, up and forward (the car's own front). */
  pos: THREE.Vector3; up: THREE.Vector3; fwd: THREE.Vector3;
  /** Drawn: smoothed turn. */
  rq: THREE.Quaternion; rp: THREE.Vector3;
  /** Guests: where the host last said it was, its velocity and when. */
  tp2?: THREE.Vector3; tq?: THREE.Quaternion; tv?: THREE.Vector3; tAt?: number; tspeed?: number;
  puffT: number; spin: number; seen: boolean;
  /** Speed toward its own front (blocks/s), for the wheels, the riders' arms and the chip. */
  speed: number;
}
interface Train { cars: Car[]; v: number }

interface CarSave { k: number; c?: [number, number, number]; s?: number; dir?: 1 | -1; f?: 1; fu?: number; th?: number; it?: Slot[]; r?: 1; free?: [number, number, number] }
/** Saved carts: trains (cars front to back) with their speed and world. */
export interface CartSave { t: { v: number; d?: number; c: CarSave[] }[] }

const tmp = { p: [0, 0, 0], n: [0, 0, 0], t: [0, 0, 0] };
/** The test coaster: the four ways it can face (x, z), and steps' meta by the way they climb (blocks.ts boxesOf). */
const FWD4: [number, number][] = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const STEP_CLIMB: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** Trunks and leaves (ignored when finding the ground: the coaster clears them away). */
const TREE = new Set(BLOCKS.filter(b => b && /_(log|leaves|wood)$/.test(b.key)).map(b => b.id));
/** Blocks the coaster won't clear away (it gives up instead): chests, furnaces, stoves, beds; also anything unbreakable. */
const KEEP = new Set([B.chest, B.furnace, B.furnace_lit, B.stove, B.stove_lit, B.bed]);
/** Natural blocks (terrain, ores, trees, plants, snow, water): clearing them needs no asking. Everything else
 *  counts as built by someone, and the button asks first (ui/menus.ts coasterConfirm). */
const NATURAL = new Set(BLOCKS.filter(b => b && (b.shape === 'cross' || b.wet || /^(grass|dirt|stone|sand|gravel|clay|snow|ice|water|lava|deepstone|slate|sandstone|red_sand|terracotta|mud|reed|cactus|pumpkin|melon|dead_bush|lily|sugar_cane|berry_bush|rosestone|ashstone|chalkstone|palestone|duskstone|crystal_cluster|glimmer_crystal|shroom_stem|sparkstone|vines|glow_vine)$|_ore$|_log$|leaves|grass|_cap$|moss/.test(b.key))).map(b => b.id));
/** What a coaster would knock down: blocks someone built, and natural ones (trees, hills). */
export interface CoasterCount { built: number; nature: number }
export interface CoasterSpots {
  start: [number, number, number]; runway: [number, number, number]; loop: [number, number, number]; loopTop: [number, number, number];
  cork: [number, number, number]; end: [number, number, number]; siding: [number, number, number];
  x: number; y: number; z: number; rot: number; cart: number; engine: number; edits: number;
}
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3(), M4 = new THREE.Matrix4(), Q1 = new THREE.Quaternion();
const Q_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
const EUL = new THREE.Euler(0, 0, 0, 'YXZ');
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const num = (v: unknown, lo = -1e7, hi = 1e7) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
/** The quaternion turning a model (front +z, up +y) to face `f` with `u` up. */
function basis(f: THREE.Vector3, u: THREE.Vector3, out: THREE.Quaternion) {
  V3.crossVectors(u, f).normalize();
  V2.crossVectors(f, V3).normalize();
  M4.makeBasis(V3, V2, f);
  return out.setFromRotationMatrix(M4);
}

// ---------------------------------------------------------------- models (drawn at 32 px a block, front toward +z)
const IRON = 0x6e7480, IRON_L = 0x9aa0ac, IRON_D = 0x40444e;
const iron: Paint = speckle(IRON, [[IRON_L, 0.08], [IRON_D, 0.1]]);
/** Painted metal with a lighter top edge, a darker bottom, a white stripe and rivets along it. */
const painted = (c: number, stripe = true): Paint => p => {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    let k = 1 + (p.rnd() - 0.5) * 0.06;
    if (y < 2) k = 1.25; else if (y >= p.h - 2) k = 0.7;
    p.px(x, y, tone(c, k));
  }
  if (stripe && p.h > 8) {
    const y0 = Math.round(p.h * 0.42);
    p.rect(0, y0, p.w, 2, 0xf2ead8); p.rect(0, y0 + 2, p.w, 1, 0xc8bfa8);
    for (let x = 3; x < p.w - 2; x += 6) { p.px(x, y0 - 3, tone(c, 1.5)); p.px(x + 1, y0 - 2, tone(c, 0.55)); }
  }
};
const wheel: Paints = {
  all: p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x + y) % 5 === 0 ? IRON_L : IRON_D); },
  px: p => wheelFace(p), nx: p => wheelFace(p),
};
function wheelFace(p: Parameters<Paint>[0]) {
  const cx = (p.w - 1) / 2, cy = (p.h - 1) / 2, r = Math.min(p.w, p.h) / 2;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const d = Math.hypot(x - cx, y - cy) / r;
    const spoke = Math.abs(x - cx) < 0.8 || Math.abs(y - cy) < 0.8;
    p.px(x, y, d > 0.82 ? 0x2a2c32 : d > 0.7 ? IRON_L : d < 0.25 ? 0xd8c070 : spoke ? IRON : 0x30333a);
  }
}
const planks: Paint = p => {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const board = Math.floor(y / 6), seam = y % 6 === 0;
    p.px(x, y, seam ? 0x5a3c22 : tone(0xa8743e, 0.92 + ((board * 37) % 5) * 0.04 + Math.sin(x * 0.7 + board) * 0.04));
  }
};
const TUB = [0xd23c34, 0x2f8a9a, 0x3a6a44];
interface Kit { tex: THREE.Texture; geo: THREE.BufferGeometry; wheel: THREE.BufferGeometry }
function cartKit(kind: CartKind): Kit {
  const S = new Skin(512, 77 + kind);
  const sh = new Shape(S, 32);
  const body = TUB[kind];
  // chassis, bumpers and the tub (a floor and four walls)
  sh.box(0.78, 0.08, 1.0, 0, 0.2, 0, iron);
  sh.box(0.5, 0.1, 0.08, 0, 0.28, 0.58, iron).box(0.5, 0.1, 0.08, 0, 0.28, -0.58, iron);
  if (kind !== 2) {
    sh.box(0.84, 0.06, 1.06, 0, 0.27, 0, { all: painted(body, false), py: planks });
    sh.box(0.07, 0.44, 1.06, 0.42, 0.5, 0, painted(body)).box(0.07, 0.44, 1.06, -0.42, 0.5, 0, painted(body));
    sh.box(0.78, 0.44, 0.07, 0, 0.5, 0.5, painted(body)).box(0.78, 0.44, 0.07, 0, 0.5, -0.5, painted(body));
    // iron rim round the top
    sh.box(0.9, 0.05, 0.07, 0, 0.73, 0.52, iron).box(0.9, 0.05, 0.07, 0, 0.73, -0.52, iron);
    sh.box(0.07, 0.05, 1.1, 0.44, 0.73, 0, iron).box(0.07, 0.05, 1.1, -0.44, 0.73, 0, iron);
  }
  if (kind === 1) {
    // a chest sitting in the tub
    const wood: Paint = both(planks, p => { p.rect(0, 0, p.w, 2, 0x4a3018); p.rect(0, p.h - 2, p.w, 2, 0x4a3018); });
    sh.box(0.66, 0.5, 0.8, 0, 0.56, 0, { all: wood, pz: both(wood, p => { const m = p.w >> 1; p.rect(m - 2, 6, 4, 6, 0xe8d070); p.px(m, 9, 0x2a2018); }) });
  }
  if (kind === 2) {
    // the Puffer Engine: a green boiler with gold bands, a tall chimney, a cab at the back, a red cow-catcher
    const GREEN = 0x2f7a4a;
    const boiler: Paint = p => { painted(GREEN, false)(p); for (const f of [0.2, 0.55, 0.9]) p.rect(Math.round(p.w * f) - 1, 0, 2, p.h, 0xe8b830); };
    const boilerTop: Paint = p => { painted(GREEN, false)(p); for (const f of [0.2, 0.55, 0.9]) p.rect(0, Math.round(p.h * f) - 1, p.w, 2, 0xe8b830); };
    sh.box(0.84, 0.08, 1.06, 0, 0.27, 0, iron);
    sh.box(0.56, 0.48, 0.74, 0, 0.55, 0.12, { all: boiler, py: boilerTop, nx: boiler, px: boiler, pz: p => { painted(0x24603a, false)(p); const c = p.w >> 1; for (let y = 4; y < p.h - 4; y++) for (let x = 4; x < p.w - 4; x++) if (Math.hypot(x - c, y - p.h / 2) < p.w * 0.28) p.px(x, y, Math.hypot(x - c, y - p.h / 2) < p.w * 0.14 ? 0xf0c040 : 0x1c2a22); } });
    sh.box(0.16, 0.42, 0.16, 0, 0.98, 0.32, { all: speckle(0x24242a, [[0x3a3a44, 0.2]]), py: p => p.rect(0, 0, p.w, p.h, 0x0c0c10) });
    sh.box(0.24, 0.06, 0.24, 0, 1.2, 0.32, speckle(0x2e2e36, [[0xe8b830, 0.15]]));
    const cab: Paint = both(painted(0xc23a30), p => { if (p.face === 'px' || p.face === 'nx') p.rect(Math.round(p.w * 0.25), 3, Math.round(p.w * 0.5), Math.round(p.h * 0.35), 0x9ad8f0); });
    sh.box(0.8, 0.62, 0.36, 0, 0.62, -0.34, { all: cab, nz: both(painted(0xc23a30), p => p.rect(Math.round(p.w * 0.2), 3, Math.round(p.w * 0.6), Math.round(p.h * 0.32), 0x9ad8f0)), pz: painted(0xc23a30, false) });
    sh.box(0.9, 0.06, 0.46, 0, 0.96, -0.34, speckle(0x2a2a30, [[0x45454f, 0.1]]));
    sh.box(0.7, 0.14, 0.12, 0, 0.26, 0.6, speckle(0xc23a30, [[0x8a2420, 0.3]]));
    // a brass bell and lamp on the front
    sh.box(0.12, 0.12, 0.06, 0, 0.66, 0.5, speckle(0xffe890, [[0xfff8d0, 0.3]]), 0.9);
  }
  const wheelGeo = new Shape(S, 32).box(0.1, 0.24, 0.24, 0, 0, 0, wheel).build();
  return { tex: S.tex, geo: sh.build(), wheel: wheelGeo };
}
const kits: Kit[] = [];
const kitOf = (k: CartKind) => (kits[k] ??= cartKit(k));

// ---------------------------------------------------------------- item pictures (16 px, outlined like the saddle)
addItemArt({
  cart: { rows: ['', '', '', '', '.RRRRRRRRRRRRRR', '.RrrrrrrrrrrrrR', '.RrWWWWWWWWWWrR', '.RrrrrrrrrrrrrR', '.RrrrrrrrrrrrrR', '..RRRRRRRRRRRR', '..dddddddddddd', '..KkK......KkK', '..kKk......kKk', '...k........k'],
    pal: { R: '#8a2420', r: '#d23c34', W: '#f2ead8', d: '#6e7480', K: '#30333a', k: '#9aa0ac' }, outline: '#24101a' },
  chest_cart: { rows: ['', '', '...ccccccccc', '...cbbbbbbbc', '...cbbbYbbbc', '.RRRRRRRRRRRRRR', '.RrrrrrrrrrrrrR', '.RrWWWWWWWWWWrR', '.RrrrrrrrrrrrrR', '..RRRRRRRRRRRR', '..dddddddddddd', '..KkK......KkK', '..kKk......kKk', '...k........k'],
    pal: { R: '#1e5a64', r: '#2f8a9a', W: '#f2ead8', d: '#6e7480', K: '#30333a', k: '#9aa0ac', c: '#5a3c22', b: '#a8743e', Y: '#e8d070' }, outline: '#10202a' },
  engine_cart: { rows: ['', '..........kk', '.........kkkk', '..........kk', '.CCCCC....kk', '.CwwC.GGGGGGGG', '.CwwC.GgYggYgGl', '.CCCCGGGGYGGYGGl', '.CCCCGGGGGGGGGG', 'dddddddddddddddR', '.KK..KK....KK.RR', '.KK..KK....KK'],
    pal: { C: '#c23a30', w: '#9ad8f0', G: '#2f7a4a', g: '#3f9a5e', Y: '#e8b830', k: '#24242a', d: '#6e7480', K: '#30333a', R: '#c23a30', l: '#ffe890' }, outline: '#101410' },
});

Object.assign(ITEM_LINES, RAIL_LINES, {
  cart: 'Tap a Rail Track to put it on. Tap it to ride; hold on it to give it a push',
  chest_cart: 'A cart with a chest in it: tap it to open. Carts that touch hook together into a train',
  engine_cart: 'Put it on a track, tap it with coal to fill it up, then tap it to drive. It pulls the carts hooked behind it!',
});

// ---------------------------------------------------------------- smoke puffs
let puffTex: THREE.Texture | null = null;
function puffTexture() {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  // a soft cloud from a few overlapping blobs
  for (const [x, y, r] of [[32, 34, 22], [22, 28, 14], [42, 26, 15], [30, 20, 13]]) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(240,240,244,0.9)'); gr.addColorStop(0.6, 'rgba(215,215,222,0.55)'); gr.addColorStop(1, 'rgba(200,200,210,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}
interface Puff { s: THREE.Sprite; life: number; v: THREE.Vector3 }

// ---------------------------------------------------------------- the manager
type Other = Game['others'] extends Map<string, infer O> ? O : never;

export class Carts {
  trains: Train[] = [];
  /** The car you're riding. */
  mount: Car | null = null;
  private nextId = 1;
  private dim = 0;
  /** Trains in the other worlds (kept as saved until you go back). */
  private parked: CartSave['t'] = [];
  private puffs: Puff[] = [];
  private lost: [number, number, number][] = [];
  private prevSneak = false;
  private sayT = 0;
  private chip: HTMLDivElement | null = null; private chipText = '';
  private netT = 0; private sendT = 0; private sentThr = NaN;
  /** Guests: left a cart just now (the host's list may still say we're in it). */
  private leftAt = 0; private leftId = 0;
  /** The camera's turn while riding (smoothed more than the cart's), and the look relative to the cart. */
  private camQ = new THREE.Quaternion();
  private relMode = false;
  private clackD = 0;
  private wantRide: Car | null = null;
  private tipShown = false;
  /** Riding: the way you last looked along the car (+1 its front), and the push-but-stuck hint. */
  private lookDir = 1; private pushT = 0; private pushHinted = false; private pushFrom = new THREE.Vector3();
  /** Dev: stops the carts moving (for pictures). */
  frozen = false;

  constructor(private game: Game) {
    FUEL[I.coal] = 90; FUEL[I.charcoal] = 90; FUEL[B.coal_block] = 810;
    KINDS.forEach((k, i) => { KIND_OF[I[k]] = i as CartKind; });
    this.dim = game.dim;
    const all = game.save.carts?.t ?? [];
    for (const t of all) { if ((t.d ?? 0) === this.dim) this.loadTrain(t); else this.parked.push(t); }
    // rails fall off when the block they're fixed to goes
    game.world.onEdit.push((x, y, z) => { if (!isSolid[game.world.get(x, y, z)]) this.lost.push([x, y, z]); });
  }
  get riding() { return !!this.mount; }
  private get puppet() { return !!this.game.net?.isGuest; }
  private get myId() { return this.game.net?.myId ?? 'me'; }
  private say(t: string, force = false) { const now = performance.now(); if (force || now - this.sayT > 2200) { this.sayT = now; this.game.ui.toast(t); } }

  // ---------------------------------------------------------------- track helpers
  /** Moves a track position `dist` along its facing (negative: backward). Returns what couldn't be moved (a track end). */
  private advance(tp: TrackPos, dist: number): number {
    const w = this.game.world;
    for (let guard = 0; guard < 24; guard++) {
      const path = pathAt(w, tp.x, tp.y, tp.z);
      if (!path) return dist;
      const ns = tp.s + dist * tp.dir;
      if (ns >= 0 && ns <= path.total) { tp.s = ns; return 0; }
      const out: 0 | 1 = ns > path.total ? 1 : 0, over = out ? ns - path.total : -ns, sd = Math.sign(dist);
      const nb = neighbour(w, tp.x, tp.y, tp.z, w.getMeta(tp.x, tp.y, tp.z), out);
      const np = nb && pathAt(w, nb.x, nb.y, nb.z);
      if (!nb || !np) { tp.s = out ? path.total : 0; return sd * over; }
      tp.x = nb.x; tp.y = nb.y; tp.z = nb.z;
      tp.s = nb.end === 0 ? 0 : np.total;
      tp.dir = ((nb.end === 0 ? 1 : -1) * sd) as 1 | -1;
      dist = sd * over;
    }
    return 0;
  }
  /** Point, normal and forward (the track position's facing) into `tmp`; false if the rail is gone. */
  private at(tp: TrackPos): boolean {
    const path = pathAt(this.game.world, tp.x, tp.y, tp.z);
    if (!path) return false;
    sample(path, tp.s, tmp);
    if (tp.dir < 0) { tmp.t[0] = -tmp.t[0]; tmp.t[1] = -tmp.t[1]; tmp.t[2] = -tmp.t[2]; }
    return true;
  }
  private loaded(tp: TrackPos) { return this.game.world.isLoaded(tp.x, tp.z); }

  // ---------------------------------------------------------------- cars
  private makeCar(kind: CartKind, id?: number): Car {
    const kit = kitOf(kind), mat = skinMaterial(kit.tex), group = new THREE.Group();
    const mesh = new THREE.Mesh(kit.geo, mat);
    group.add(mesh);
    const wheels: THREE.Object3D[] = [];
    for (const [x, z] of [[0.36, 0.32], [-0.36, 0.32], [0.36, -0.32], [-0.36, -0.32]]) {
      const wm = new THREE.Mesh(kit.wheel, mat); wm.position.set(x, 0.12, z); group.add(wm); wheels.push(wm);
    }
    this.game.renderer.scene.add(group);
    const car: Car = {
      id: id ?? this.nextId++, kind, tp: null, body: null, flip: false, fuel: 0, throttle: 0, hp: HP, hitT: 0, rider: '', push: 0,
      group, mat, wheels, pos: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0), fwd: new THREE.Vector3(0, 0, 1),
      rq: new THREE.Quaternion(), rp: new THREE.Vector3(), puffT: 0, spin: 0, seen: false, speed: 0,
    };
    if (id !== undefined) this.nextId = Math.max(this.nextId, id + 1);
    if (kind === 1) car.items = new Array(27).fill(null);
    return car;
  }
  private dropCar(c: Car) {
    this.game.renderer.scene.remove(c.group);
    c.mat.dispose();
    if (this.mount === c) this.dismount();
  }
  private trainOf(c: Car) { return this.trains.find(t => t.cars.includes(c)); }
  allCars() { return this.trains.flatMap(t => t.cars); }
  /** A car's middle (for picking and pushing). */
  private center(c: Car, out: THREE.Vector3) { return out.copy(c.pos).addScaledVector(c.up, 0.4); }

  /** Puts cars after the first a gap behind each other along the track. Returns what couldn't fit at the back. */
  private lineUp(tr: Train): number {
    for (let i = 1; i < tr.cars.length; i++) {
      const prev = tr.cars[i - 1].tp!, tp = { ...prev };
      const left = this.advance(tp, -GAP);
      tr.cars[i].tp = tp;
      if (left) return left;
    }
    return 0;
  }

  // ---------------------------------------------------------------- every frame
  tick(dt: number) {
    const g = this.game;
    if (g.dim !== this.dim) this.switchDim(g.dim);
    // rails that lost their block
    if (this.lost.length) this.dropLooseRails();
    if (this.puppet) this.puppetTick(dt);
    else {
      // physics in fixed steps (the same ride at any frame rate)
      const n = Math.min(12, Math.max(1, Math.ceil(dt / STEP))), h = dt / n;
      if (!this.frozen) for (let k = 0; k < n; k++) for (const tr of [...this.trains]) this.step(tr, h);
      this.couple();
      for (const c of this.allCars()) {
        if (c.hitT > 0) { c.hitT -= dt; if (c.hitT <= 0) c.hp = HP; }
        if (c.rider && c.rider !== 'me' && !g.others.has(c.rider)) c.rider = '';
        if (c.rider === 'me' && this.mount !== c) c.rider = '';
      }
      this.pushedByPlayers(dt);
      if (g.net && !g.net.isGuest) this.broadcast(dt);
    }
    if (this.wantRide && g.loadedOnce && this.wantRide.tp && this.loaded(this.wantRide.tp)) { const c = this.wantRide; this.wantRide = null; if (!c.rider) this.getIn(c, true); }
    this.draw(dt);
    this.drawPuffs(dt);
    this.drawChip();
  }

  /** One fixed step of a train. */
  private step(tr: Train, dt: number) {
    const w = this.game.world;
    if (tr.cars[0].body) { this.fly(tr, dt); return; }
    for (const c of tr.cars) if (!c.tp || !this.loaded(c.tp)) return; // its track isn't loaded: wait
    const n = tr.cars.length;
    let a = 0, boosts = 0, brakes = 0;
    for (const c of tr.cars) {
      if (!this.at(c.tp!)) { this.derail(tr); return; }
      a -= G * tmp.t[1];
      const id = w.get(c.tp!.x, c.tp!.y, c.tp!.z);
      if (id === B.boost_rail) boosts++; else if (id === B.brake_rail) brakes++;
    }
    a /= n;
    let v = tr.v, pushing = 0;
    const sv = Math.sign(v);
    // engines (fuelled): drive toward their front at the throttle's speed; throttle 0 brakes
    for (const c of tr.cars) {
      if (c.kind === 2 && c.fuel > 0) {
        const dir = c.flip ? -1 : 1, want = c.throttle * ENGINE_V * dir, pull = ENGINE_A * 2 / (n + 1);
        if (c.throttle === 0) { if (Math.abs(v) > 0.05) a -= sv * pull; }
        else if (v * Math.sign(want) < Math.abs(want)) a += Math.sign(want) * pull * Math.min(1, (Math.abs(want) - v * Math.sign(want)) * 0.8 + 0.2);
        if (c.throttle !== 0) c.fuel = Math.max(0, c.fuel - dt);
      }
      // a rider leaning on a plain cart gets it rolling slowly
      if (c.push && c.kind !== 2) { const d = c.push * (c.flip ? -1 : 1); pushing = d; if (v * d < 4) a += d * 3 / n; }
    }
    if (boosts) { const d = Math.abs(v) > 0.2 ? sv : 1; if (Math.abs(v) < BOOST_V) a += d * BOOST_A * boosts / n; }
    v += a * dt;
    // rolling and air: always toward stopping, never past it
    // (Stop Track holds a train, but a rider's push gets it off at a walking pace)
    const pushOff = pushing !== 0 && v * pushing >= 0 && Math.abs(v) < 2.5;
    const drag = (0.25 + 0.005 * v * v) * dt + (brakes && !pushOff ? BRAKE_A * brakes / n * dt : 0);
    v = Math.abs(v) <= drag ? 0 : v - Math.sign(v) * drag;
    if (brakes && !pushing && Math.abs(v) < 0.4) v = 0;
    v = Math.max(-VMAX, Math.min(VMAX, v));
    tr.v = v;
    if (!v) return;
    const lead = tr.cars[0];
    const left = this.advance(lead.tp!, v * dt);
    if (left) this.bump(tr, left > 0);
    const back = this.lineUp(tr);
    if (back) { this.advance(lead.tp!, -back); this.lineUp(tr); this.bump(tr, false); }
    // upside down and too slow: let go
    if (Math.abs(tr.v) < GRIP) for (const c of tr.cars) { if (this.at(c.tp!) && tmp.n[1] < -0.25) { this.derail(tr); return; } }
    // clickety-clack for the train you're on
    if (this.mount && tr.cars.includes(this.mount)) {
      this.clackD += Math.abs(v * dt);
      if (this.clackD > 1) { this.clackD = 0; const vol = Math.min(0.25, 0.04 + Math.abs(v) * 0.012); synthNoise(1900, 4, 0.025, vol); synthTone(120, 0.04, vol * 0.6, 'triangle', -30); }
    }
  }
  /** Hit a track end: a clunk and a little bounce back. */
  private bump(tr: Train, front: boolean) {
    const sp = Math.abs(tr.v);
    if ((tr.v > 0) === front) tr.v = -tr.v * 0.2;
    if (sp > 2) { synthNoise(300, 2, 0.12, Math.min(0.5, sp * 0.05)); synthTone(90, 0.1, 0.2, 'square', -20); }
  }
  /** The whole train lets go of the track: every car flies on by itself (and lands). */
  private derail(tr: Train) {
    const v = tr.v;
    this.trains = this.trains.filter(t => t !== tr);
    for (const c of tr.cars) {
      const ok = c.tp && this.at(c.tp);
      const vel = ok ? [tmp.t[0] * v, tmp.t[1] * v, tmp.t[2] * v] : [0, 0, 0];
      this.center(c, V1);
      c.body = { x: V1.x, y: V1.y - 0.35, z: V1.z, vx: vel[0], vy: vel[1], vz: vel[2], w: 0.86, h: 0.7, onGround: false, hitWall: false };
      if (stuck(this.game.world, c.body)) c.body.y += 0.3;
      c.tp = null;
      this.trains.push({ cars: [c], v: 0 });
    }
    if (this.mount && tr.cars.includes(this.mount)) { sfx.whoosh(); this.say('Whoa! Too slow to hold on upside down!', true); }
  }
  /** A car off the track: falls, slides to a stop, and gets back on a rail it lands on. */
  private fly(tr: Train, dt: number) {
    const c = tr.cars[0], b = c.body!, w = this.game.world;
    if (!w.isLoaded(Math.floor(b.x), Math.floor(b.z))) return;
    b.vy = Math.max(-40, b.vy - 28 * dt);
    if (b.onGround) { const k = Math.max(0, 1 - dt * 5); b.vx *= k; b.vz *= k; }
    move(w, b, dt, 0.3);
    // upright again, facing where it was going
    const hv = Math.hypot(b.vx, b.vz);
    V1.set(c.fwd.x, 0, c.fwd.z);
    if (hv > 0.5) V1.set(b.vx, 0, b.vz);
    if (V1.lengthSq() < 1e-4) V1.set(0, 0, 1);
    V1.normalize();
    c.up.lerp(V2.set(0, 1, 0), Math.min(1, dt * 4)).normalize();
    c.fwd.lerp(V1, Math.min(1, dt * 4)).normalize();
    c.pos.set(b.x, b.y + 0.35, b.z).addScaledVector(c.up, -0.35);
    // landed on a rail: back on the track
    for (const dy of [0, -1]) {
      const x = Math.floor(b.x), y = Math.floor(b.y + 0.2) + dy, z = Math.floor(b.z);
      const path = pathAt(w, x, y, z);
      if (!path) continue;
      let best = -1, bd = 0.7;
      for (let s = 0; s <= path.total; s += 0.05) {
        sample(path, s, tmp);
        if (tmp.n[1] < 0.3) continue;
        const d = Math.hypot(tmp.p[0] - b.x, tmp.p[1] - b.y, tmp.p[2] - b.z);
        if (d < bd) { bd = d; best = s; }
      }
      if (best < 0) continue;
      sample(path, best, tmp);
      const along = b.vx * tmp.t[0] + b.vy * tmp.t[1] + b.vz * tmp.t[2];
      const fwdDot = c.fwd.x * tmp.t[0] + c.fwd.z * tmp.t[2];
      const dir: 1 | -1 = (Math.abs(along) > 0.5 ? along : fwdDot) >= 0 ? 1 : -1;
      c.tp = { x, y, z, s: best, dir };
      c.body = null;
      tr.v = Math.abs(along);
      c.flip = false;
      synthNoise(260, 2, 0.1, 0.3);
      return;
    }
    if (b.y < -20) this.breakCar(c, false);
  }

  // ---------------------------------------------------------------- trains joining up
  /** Trains whose end cars touch along the track become one train. */
  private couple() {
    const ts = this.trains.filter(t => !t.cars[0].body && t.cars.every(c => c.tp && this.loaded(c.tp)));
    for (let i = 0; i < ts.length; i++) for (let j = i + 1; j < ts.length; j++) {
      const A = ts[i], Bt = ts[j];
      if (!this.trains.includes(A) || !this.trains.includes(Bt)) continue;
      const aEnds: [Car, boolean][] = [[A.cars[0], true], [A.cars[A.cars.length - 1], false]];
      const bEnds = [Bt.cars[0], Bt.cars[Bt.cars.length - 1]];
      let done = false;
      for (const [a, front] of aEnds) {
        for (const b of bEnds) {
          if (a.pos.distanceToSquared(b.pos) > (GAP + 0.4) ** 2) continue;
          if (!this.touching(a, front, b)) continue;
          this.merge(A, front, Bt, b);
          done = true; break;
        }
        if (done) break;
      }
    }
  }
  /** Is b within a coupling gap of a, along the track, past a's front (or back)? */
  private touching(a: Car, front: boolean, b: Car): boolean {
    const tp = { ...a.tp! };
    for (let d = 0.1; d <= GAP + 0.05; d += 0.1) {
      if (this.advance(tp, front ? 0.1 : -0.1)) return false;
      this.at(tp);
      if (Math.hypot(tmp.p[0] - b.pos.x, tmp.p[1] - b.pos.y, tmp.p[2] - b.pos.z) < 0.15) return true;
    }
    return false;
  }
  private merge(A: Train, front: boolean, Bt: Train, b: Car) {
    // B's cars in order away from A
    const bl = front ? (b === Bt.cars[Bt.cars.length - 1] ? [...Bt.cars].reverse() : [...Bt.cars]) : (b === Bt.cars[0] ? [...Bt.cars] : [...Bt.cars].reverse());
    const old = bl.map(c => ({ c, f: c.fwd.clone().multiplyScalar(c.flip ? -1 : 1), vel: 0 }));
    // B's speed as a velocity along each of its cars (its train's forward)
    for (const o of old) o.vel = Bt.v;
    const cars = front ? [...bl.reverse(), ...A.cars] : [...A.cars, ...bl];
    const lead = front ? { ...A.cars[0].tp! } : A.cars[0].tp!;
    if (front) this.advance(lead, GAP * bl.length);
    cars[0].tp = lead;
    const tr: Train = { cars, v: 0 };
    this.lineUp(tr);
    let mom = A.v * A.cars.length;
    for (const o of old) {
      this.at(o.c.tp!);
      const same = o.f.x * tmp.t[0] + o.f.y * tmp.t[1] + o.f.z * tmp.t[2] >= 0;
      mom += same ? o.vel : -o.vel;
      if (!same) o.c.flip = !o.c.flip;
    }
    tr.v = mom / cars.length;
    this.trains = this.trains.filter(t => t !== A && t !== Bt);
    this.trains.push(tr);
    for (const c of cars) this.place(c);
    synthTone(520, 0.06, 0.2, 'square', -200); synthNoise(1400, 3, 0.08, 0.35);
  }
  /** Splits a train behind car index i. */
  private split(tr: Train, i: number) {
    if (i >= tr.cars.length - 1) return;
    const back = tr.cars.splice(i + 1);
    this.trains.push({ cars: back, v: tr.v });
  }

  // ---------------------------------------------------------------- drawing
  /** Updates a car's pose from its track position. */
  private place(c: Car) {
    if (!c.tp || !this.at(c.tp)) return;
    c.pos.fromArray(tmp.p); c.up.fromArray(tmp.n); c.fwd.fromArray(tmp.t);
    if (c.flip) c.fwd.negate();
  }
  private draw(dt: number) {
    const g = this.game, daylight = g.dayLevel(), k = 1 - Math.exp(-dt * 22);
    for (const tr of this.trains) for (const c of tr.cars) {
      if (this.puppet) {
        // guests: ease toward where the host says (ahead by its speed since then)
        if (c.tp2 && c.tq) {
          const ahead = Math.min(0.25, (performance.now() - (c.tAt ?? 0)) / 1000);
          V1.copy(c.tp2).addScaledVector(c.tv!, ahead);
          if (c.pos.distanceToSquared(V1) > 9) c.pos.copy(V1); else c.pos.lerp(V1, Math.min(1, dt * 14));
          c.rq.slerp(c.tq, Math.min(1, dt * 14));
          c.up.set(0, 1, 0).applyQuaternion(c.rq); c.fwd.set(0, 0, 1).applyQuaternion(c.rq);
        }
      } else {
        if (c.tp) this.place(c);
        basis(c.fwd, c.up, Q1);
        if (!c.seen) { c.rq.copy(Q1); c.seen = true; } else c.rq.slerp(Q1, k);
      }
      const show = c.seen || this.puppet;
      c.group.visible = show && (c.tp ? this.loaded(c.tp) : true);
      c.group.position.copy(c.pos);
      c.group.quaternion.copy(c.rq);
      // wheels turn with the speed
      const sp = c.speed = this.puppet ? (c.tspeed ?? 0) : c.body ? Math.hypot(c.body.vx, c.body.vz) : tr.v * (c.flip ? -1 : 1);
      c.spin += sp * dt / 0.12;
      for (const wm of c.wheels) wm.rotation.x = c.spin;
      // lit like the creatures
      if ((g.fps > 0 && Math.random() < 0.25) || !c.mat.userData.lit) {
        const [sky, bl] = lightAt(g.world, c.pos.x, c.pos.y + 0.5, c.pos.z);
        const br = Math.max(g.dim === 2 ? 0.4 : 0.15, Math.max(sky * (0.2 + 0.8 * daylight), bl));
        c.mat.color.setScalar(br); c.mat.userData.lit = 1;
      }
      // puffs from a burning engine's chimney
      if (c.kind === 2 && (this.puppet ? (c.fuel > 0 && (c.throttle !== 0 || Math.abs(c.tspeed ?? 0) > 0.5)) : c.fuel > 0 && (c.throttle !== 0 || Math.abs(tr.v) > 0.5))) {
        c.puffT -= dt;
        if (c.puffT <= 0) {
          c.puffT = Math.max(0.12, 0.45 - Math.abs(sp) * 0.025);
          V1.set(0, 1.25, 0.32).applyQuaternion(c.rq).add(c.pos);
          this.puff(V1, c.up);
          if (c.pos.distanceToSquared(V2.set(g.body.x, g.body.y, g.body.z)) < 400) synthNoise(500, 1.2, 0.09, this.mount === c ? 0.16 : 0.07, 0, 'lowpass');
        }
      }
    }
    if (this.mount) this.seatRider();
  }
  private puff(at: THREE.Vector3, up: THREE.Vector3) {
    let p = this.puffs.find(x => x.life <= 0);
    if (!p) {
      if (this.puffs.length >= 40) return;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), transparent: true, depthWrite: false }));
      p = { s, life: 0, v: new THREE.Vector3() };
      this.game.renderer.scene.add(s);
      this.puffs.push(p);
    }
    p.life = 1.6;
    p.s.position.copy(at);
    p.v.copy(up).multiplyScalar(1.2).add(V3.set((Math.random() - 0.5) * 0.4, 0.6, (Math.random() - 0.5) * 0.4));
    p.s.visible = true;
  }
  private drawPuffs(dt: number) {
    const br = Math.max(0.25, this.game.dayLevel());
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      p.s.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(1 - dt * 0.6);
      const t = 1 - p.life / 1.6;
      p.s.scale.setScalar(0.35 + t * 1.3);
      const m = p.s.material as THREE.SpriteMaterial;
      m.opacity = Math.min(1, p.life * 1.2) * 0.85;
      m.color.setScalar(br);
    }
  }

  // ---------------------------------------------------------------- tapping, hitting, placing
  /** The nearest car along a ray (not the one you're in), within `max`. */
  ray(o: THREE.Vector3, d: THREE.Vector3, max: number): { car: Car; dist: number } | null {
    let best: { car: Car; dist: number } | null = null;
    for (const c of this.allCars()) {
      if (c === this.mount || !c.group.visible) continue;
      this.center(c, V1);
      const t = rayBox(o.x, o.y, o.z, d.x, d.y, d.z, V1.x - 0.55, V1.y - 0.45, V1.z - 0.55, V1.x + 0.55, V1.y + 0.45, V1.z + 0.55);
      if (t !== null && t <= max && (!best || t < best.dist)) best = { car: c, dist: t };
    }
    return best;
  }
  /** Tapped a car: fuel an engine, unhook with shears, open a chest cart, or climb in. */
  use(c: Car) {
    const g = this.game, held = g.inv.held?.id ?? 0;
    if (FUEL[held] && c.kind === 2) {
      if (this.puppet) this.send(['fuel', c.id, held]);
      else this.addFuel(c, held);
      this.takeOne();
      synthNoise(700, 1, 0.15, 0.3); synthTone(180, 0.2, 0.15, 'sawtooth', -60);
      this.say(`Puff puff! The engine has ${this.fuelText(c.fuel + (this.puppet ? FUEL[held] : 0))} of fuel.`, true);
      return;
    }
    if (held === I.shears) {
      const tr = this.trainOf(c);
      if (!tr || tr.cars.length < 2) { this.say('Nothing is hooked on to this cart.'); return; }
      if (this.puppet) this.send(['cut', c.id]);
      else { const i = tr.cars.indexOf(c); this.split(tr, i < tr.cars.length - 1 ? i : i - 1); }
      sfx.snip(); this.say('Unhooked!');
      return;
    }
    if (c.kind === 1) {
      if (this.puppet) { this.say('Only the world\'s owner can open chest carts.'); return; }
      g.input.release(); g.input.exitLock();
      sfx.chest();
      g.ui.openChest(`cart:${c.id}`, { kind: 'chest', items: c.items! });
      return;
    }
    if (this.mount || g.horses.riding) return;
    if (c.rider && !(this.puppet && c.rider === this.myId)) { this.say('Someone is already riding in that!'); return; }
    if (c.body && !c.body.onGround) return;
    this.getIn(c);
  }
  /** Holding to hit a car: it gets a shove, and a few quick hits break it back into its item. */
  hit(c: Car) {
    const g = this.game;
    g.input.haptic('light');
    synthNoise(900, 2, 0.07, 0.35); synthTone(260, 0.06, 0.12, 'square', -80);
    if (this.puppet) { this.send(['hit', c.id, g.body.x, g.body.z]); return; }
    this.hitCar(c, g.body.x, g.body.z, '');
  }
  private hitCar(c: Car, fx: number, fz: number, by: string) {
    const tr = this.trainOf(c);
    if (tr && c.tp) {
      this.center(c, V1);
      const along = (V1.x - fx) * c.fwd.x + (V1.z - fz) * c.fwd.z;
      const d = (along >= 0 ? 1 : -1) * (c.flip ? -1 : 1);
      tr.v = Math.max(-9, Math.min(9, tr.v + d * 4));
    } else if (c.body) { const dx = c.body.x - fx, dz = c.body.z - fz, l = Math.hypot(dx, dz) || 1; c.body.vx += dx / l * 3; c.body.vz += dz / l * 3; }
    c.hp--; c.hitT = 1.5;
    if (c.hp <= 0) this.breakCar(c, true, by);
  }
  /** Breaks a car back into its item (and spills a chest cart). by: a friend who broke it (their game drops it). */
  private breakCar(c: Car, drop: boolean, by = '') {
    const g = this.game, tr = this.trainOf(c);
    if (tr) {
      const i = tr.cars.indexOf(c);
      const back = tr.cars.slice(i + 1);
      tr.cars = tr.cars.slice(0, i);
      if (back.length) this.trains.push({ cars: back, v: tr.v });
      if (!tr.cars.length) this.trains = this.trains.filter(t => t !== tr);
    }
    if (c.rider === 'me') this.dismount();
    this.center(c, V1);
    if (drop) {
      const items: [number, number][] = [[kindItem(c.kind), 1]];
      for (const s of c.items ?? []) if (s) items.push([s.id, s.n]);
      if (by) g.net?.cart?.(['drop', items, V1.x, V1.y, V1.z], by);
      else for (const [id, n] of items) g.ents.drop(id, n, V1.x, V1.y, V1.z);
    }
    sfx.brk('wood');
    this.dropCar(c);
  }
  /** Tapping track with a cart item puts the cart on it. True if handled. */
  placeFrom(hit: Hit, held: number): boolean {
    const kind = KIND_OF[held];
    if (kind === undefined) return false;
    const g = this.game, w = g.world;
    if (!isRail(hit.id)) { this.say('Put it on a Rail Track!'); return true; }
    const path = pathAt(w, hit.x, hit.y, hit.z);
    if (!path) return true;
    sample(path, path.total / 2, tmp);
    for (const c of this.allCars()) if (c.pos.distanceTo(V1.fromArray(tmp.p)) < 0.95) { this.say('There\'s a cart in the way.'); return true; }
    const look = g.renderer.camera.getWorldDirection(V2);
    const dir: 1 | -1 = look.x * tmp.t[0] + look.y * tmp.t[1] + look.z * tmp.t[2] >= 0 ? 1 : -1;
    if (this.puppet) this.send(['place', kind, hit.x, hit.y, hit.z, dir]);
    else this.spawn(kind, hit.x, hit.y, hit.z, dir);
    this.takeOne();
    sfx.place('stone');
    if (!this.tipShown) { this.tipShown = true; setTimeout(() => this.say(kind === 2 ? 'Tap the engine with coal to fill it up, then tap it with an empty hand to drive!' : 'Tap the cart to climb in. Hold on it to give it a push!', true), 600); }
    return true;
  }
  /** A new car on the track (host or single player). */
  spawn(kind: CartKind, x: number, y: number, z: number, dir: 1 | -1, s?: number): Car | null {
    const path = pathAt(this.game.world, x, y, z);
    if (!path) return null;
    const c = this.makeCar(kind);
    c.tp = { x, y, z, s: s ?? path.total / 2, dir };
    this.place(c);
    this.trains.push({ cars: [c], v: 0 });
    return c;
  }
  private addFuel(c: Car, item: number) {
    c.fuel = Math.min(3600, c.fuel + (FUEL[item] ?? 0));
    if (!c.throttle && c.rider === '') c.throttle = 0.6; // nobody driving: it sets off at a steady pace
  }
  private fuelText(s: number) { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; }
  private takeOne() {
    const g = this.game, s = g.inv.held;
    if (!s || g.creative) return;
    if (--s.n <= 0) g.inv.slots[g.inv.sel] = null;
    g.inv.changed();
  }
  /** Tapping Zoom or Stop Track with an empty hand swaps one for the other. True if handled. */
  tapBlock(hit: Hit, held: number): boolean {
    if (held || (hit.id !== B.boost_rail && hit.id !== B.brake_rail)) return false;
    const w = this.game.world, to = hit.id === B.boost_rail ? B.brake_rail : B.boost_rail;
    w.set(hit.x, hit.y, hit.z, to, w.getMeta(hit.x, hit.y, hit.z));
    synthTone(to === B.boost_rail ? 660 : 330, 0.08, 0.18, 'triangle');
    this.say(to === B.boost_rail ? 'Zoom Track: speeds carts up!' : 'Stop Track: carts stop here.');
    return true;
  }
  /** Rail meta for a rail placed at (px, py, pz) from a tap on (hit): -1 if it can't go there (game.ts placeMeta). */
  placeMeta(hit: Hit, px: number, py: number, pz: number): number {
    const g = this.game, w = g.world;
    const m = mountFor(w, px, py, pz, hit.x, hit.y, hit.z);
    if (m < 0) { this.say('Tracks go on a block: a floor, a wall or a ceiling.'); return -1; }
    const d = g.renderer.camera.getWorldDirection(V1);
    const meta = placeRail(w, px, py, pz, m, [d.x, d.y, d.z]);
    if (meta < 0) this.say('That track can\'t go there.');
    return meta;
  }
  /** Rails that lost the block they were fixed to come off. */
  private dropLooseRails() {
    const g = this.game, w = g.world, list = this.lost.splice(0);
    for (const [x, y, z] of list) for (const [rx, ry, rz] of railsLosingSupport(w, x, y, z)) {
      const id = w.get(rx, ry, rz);
      w.set(rx, ry, rz, 0);
      if (!g.creative) g.ents.drop(id, 1, rx + 0.5, ry + 0.5, rz + 0.5);
    }
  }
  /** You (or a friend) walking into a cart pushes it along. */
  private pushedByPlayers(dt: number) {
    const g = this.game;
    const pushers: { x: number; y: number; z: number; vx: number; vz: number }[] = [];
    if (!this.mount && g.alive) pushers.push({ x: g.body.x, y: g.body.y, z: g.body.z, vx: g.body.vx, vz: g.body.vz });
    if (!pushers.length) return;
    for (const tr of this.trains) for (const c of tr.cars) {
      if (!c.tp || c.rider) continue;
      this.center(c, V1);
      for (const p of pushers) {
        if (Math.abs(p.x - V1.x) > 0.75 || Math.abs(p.z - V1.z) > 0.75 || p.y > V1.y + 0.5 || p.y + 1.8 < V1.y - 0.4) continue;
        const sgn = c.flip ? -1 : 1, along = (p.vx * c.fwd.x + p.vz * c.fwd.z) * sgn;
        if (Math.abs(along) < 0.5) continue;
        const want = along * 1.15;
        if (Math.abs(tr.v) < Math.abs(want) || Math.sign(tr.v) !== Math.sign(want)) tr.v += (want - tr.v) * Math.min(1, dt * 6);
      }
    }
  }

  // ---------------------------------------------------------------- riding
  private getIn(c: Car, quiet = false) {
    const g = this.game;
    if (this.puppet) { this.send(['in', c.id]); this.leftAt = 0; }
    this.mount = c;
    c.rider = 'me';
    g.flying = false;
    if (g.seat) g.standUp();
    this.prevSneak = g.input.sneak;
    // the look: relative to the cart when the camera rolls with it
    this.relMode = false;
    this.camQ.copy(c.rq);
    this.syncLookMode();
    this.lookDir = 1; this.pushT = 0; this.pushHinted = false;
    if (!quiet) {
      synthTone(440, 0.06, 0.15, 'triangle'); synthTone(660, 0.08, 0.12, 'triangle', 0, 0.06);
      const tip = c.kind === 2
        ? (g.input.touch ? 'Driving! ▲ drives the way you look, ▼ slows down and backs up, ⤒ stops. Tap Get off to climb out.' : 'Driving! W drives the way you look, S slows down and backs up, Space stops. Shift gets off.')
        : (g.input.touch ? 'All aboard! ▲ pushes the cart the way you look. Tap Get off to climb out.' : 'All aboard! W pushes the cart the way you look. Shift gets off.');
      g.ui.toast(tip);
    }
    g.ui.hud();
  }
  /** Climb out beside the cart (place = false: just let go, for portals and fainting). */
  dismount(place = true) {
    const c = this.mount, g = this.game;
    if (!c) return;
    // the look back to the world's
    if (this.relMode) {
      const d = g.renderer.camera.getWorldDirection(V1);
      g.yaw = Math.atan2(-d.x, -d.z); g.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
      this.relMode = false;
    }
    this.mount = null;
    if (c.rider === 'me') c.rider = '';
    c.push = 0;
    if (this.puppet) { this.send(['out', c.id]); this.leftAt = performance.now(); this.leftId = c.id; }
    if (place) {
      const p = c.pos, side = V1.crossVectors(c.up, c.fwd).normalize();
      const spots: [number, number][] = [[side.x * 1.1, side.z * 1.1], [-side.x * 1.1, -side.z * 1.1], [c.fwd.x * 1.4, c.fwd.z * 1.4], [-c.fwd.x * 1.4, -c.fwd.z * 1.4]];
      let done = false;
      const base = c.up.y < -0.3 ? Math.floor(p.y - 2) : Math.floor(p.y + 0.01);
      for (const dy of [0, 1, -1, 2]) {
        for (const [ox, oz] of spots) {
          const t: Body = { x: p.x + ox, y: base + dy + 0.01, z: p.z + oz, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, onGround: false, hitWall: false };
          if (stuck(g.world, t) || !hasFloor(g.world, t, t.x, t.z)) continue;
          g.teleport(t.x, t.y, t.z); done = true; break;
        }
        if (done) break;
      }
      if (!done) g.teleport(p.x, Math.max(p.y, p.y + c.up.y * 0.5) + 0.8, p.z);
    }
    g.body.vx = g.body.vy = g.body.vz = 0;
    g.ui.hud();
  }
  /** Camera look mode: relative to the cart (Roll) or the world's (Level); switches the yaw over when it changes. */
  private syncLookMode() {
    const g = this.game, c = this.mount;
    const want = !!c && g.settings.coasterCam !== 'level';
    if (want === this.relMode || !c) return;
    if (want) {
      // world yaw -> relative to the cart's heading
      const h = Math.atan2(-c.fwd.x, -c.fwd.z);
      g.yaw = wrap(g.yaw - h);
      this.camQ.copy(c.rq);
    } else {
      const d = g.renderer.camera.getWorldDirection(V1);
      g.yaw = Math.atan2(-d.x, -d.z); g.pitch = Math.asin(Math.max(-1, Math.min(1, d.y)));
    }
    this.relMode = want;
  }
  /** Riding (from Game.updatePlayer): the controls. The cart carries you (seatRider, after the carts move). */
  ride(dt: number, menu: boolean) {
    const g = this.game, c = this.mount, inp = g.input;
    if (!c) return;
    if (!g.alive || (!this.puppet && !this.allCars().includes(c))) { this.dismount(false); return; }
    if (inp.sneak && !this.prevSneak && !menu) { this.prevSneak = true; this.dismount(); return; }
    this.prevSneak = inp.sneak;
    this.syncLookMode();
    if (menu || dt <= 0) return;
    // forward/back are the way you look along the track, not the car's own front: a cart facing a track end (or the
    // buffer) still goes when you look the open way and push
    const f = inp.move.z * this.lookSign(c);
    if (c.kind === 2) {
      if (f > 0.3) c.throttle = Math.min(1, c.throttle + dt * 0.7);
      else if (f < -0.3) c.throttle = Math.max(-0.4, c.throttle - dt * 0.9);
      if (inp.jumpPressed) c.throttle = 0;
      if (Math.abs(c.throttle) < 0.02 && Math.abs(f) < 0.3) c.throttle = 0;
      if (c.fuel <= 0 && Math.abs(f) > 0.3) this.say('Out of fuel! Tap the engine with coal or charcoal.');
    } else c.push = f > 0.3 ? 1 : f < -0.3 ? -1 : 0;
    // pushing (or driving) and not getting anywhere (a track end or a buffer that way): say how, once a ride
    if (c.kind === 2 ? c.fuel > 0 && Math.abs(f) > 0.3 && c.throttle !== 0 : c.push) {
      if (this.pushT === 0) this.pushFrom.copy(c.pos);
      this.pushT += dt;
      if (this.pushT > 1.2) {
        if (c.pos.distanceTo(this.pushFrom) < 0.3 && !this.pushHinted) { this.pushHinted = true; this.say(c.kind === 2 ? 'Look the other way along the track and drive!' : 'Look the other way along the track and push!', true); }
        this.pushT = 0;
      }
    } else this.pushT = 0;
    if (this.puppet) {
      this.sendT += dt;
      const v = c.kind === 2 ? Math.round(c.throttle * 20) / 20 : c.push;
      if (v !== this.sentThr || this.sendT > 0.6) { this.sentThr = v; this.sendT = 0; this.send(['thr', c.id, v]); }
    }
  }
  /** +1 when you look toward the car's front (along the track), -1 toward its back; looking across it keeps the last. */
  private lookSign(c: Car): number {
    const g = this.game;
    EUL.set(g.pitch, g.yaw, 0, 'YXZ');
    Q1.setFromEuler(EUL);
    if (this.relMode) Q1.premultiply(Q_TURN).premultiply(this.camQ);
    const d = V2.set(0, 0, -1).applyQuaternion(Q1).dot(c.fwd);
    if (Math.abs(d) > 0.15) this.lookDir = d > 0 ? 1 : -1;
    return this.lookDir;
  }
  /** Keeps you in your seat (and in the right place for loading chunks and for friends). */
  private seatRider() {
    const g = this.game, c = this.mount!;
    const b = g.body;
    seatPoint(c, 0.25, V1);
    b.x = V1.x; b.y = V1.y; b.z = V1.z;
    b.vx = b.vy = b.vz = 0; b.onGround = false;
  }
  /** Where your eyes are while riding (drawn turn, so it's smooth). */
  private eye(out: THREE.Vector3) {
    return seatPoint(this.mount!, 1.08, out);
  }
  /** The camera while riding (game.ts updateCamera). False when you're not riding. */
  camera(dt: number, view: number): boolean {
    const c = this.mount, g = this.game;
    if (!c || !g.alive) return false;
    const cam = g.renderer.camera;
    this.syncLookMode();
    const eye = this.eye(g.eyeP);
    // the camera turns more gently than the cart (sharp corners of a loop become a smooth swing)
    this.camQ.slerp(c.rq, 1 - Math.exp(-dt * 9));
    EUL.set(g.pitch, g.yaw, 0, 'YXZ');
    if (this.relMode) cam.quaternion.copy(this.camQ).multiply(Q_TURN).multiply(Q1.setFromEuler(EUL));
    else cam.quaternion.setFromEuler(EUL);
    if (view === 0) cam.position.copy(eye);
    else {
      const off = view === 1 ? V3.set(0.7, 0.3, 3.5) : V3.set(0, 0, -3);
      off.applyQuaternion(cam.quaternion);
      const len = off.length();
      off.divideScalar(len);
      const free = g.camRoom(off.x, off.y, off.z, len);
      g.camDist = Math.min(free, g.camDist + dt * 8);
      cam.position.copy(eye).addScaledVector(off, g.camDist);
      if (view === 2) { cam.up.set(0, 1, 0).applyQuaternion(this.relMode ? this.camQ : Q1.identity()); cam.lookAt(eye); cam.up.set(0, 1, 0); }
    }
    return true;
  }
  /** Your own third-person body, sat in the cart (game.ts updateSelf). False when you're not riding. */
  seatSelf(gr: THREE.Object3D): boolean {
    const c = this.mount;
    if (!c) { if (gr.userData.cartRode) { unsit(gr); gr.userData.cartRode = false; } return false; }
    gr.userData.cartRode = true;
    sitIn(gr, c);
    return true;
  }
  /** A friend riding a cart: sit their avatar in it (game.ts updateOthers). */
  seatOther(id: string, o: Other) {
    const c = (o.dim ?? 0) === this.game.dim ? this.allCars().find(x => x.rider === id) : undefined;
    if (!c) { if (o.group.userData.cartRode) { unsit(o.group); o.group.userData.cartRode = false; } return; }
    o.group.userData.cartRode = true;
    sitIn(o.group, c);
    o.x = o.group.position.x; o.y = o.group.position.y; o.z = o.group.position.z;
  }

  // ---------------------------------------------------------------- the riding chip
  private drawChip() {
    const g = this.game, ui = document.getElementById('ui'), c = this.mount;
    if (!ui) return;
    if (c && !g.ui.menuOpen()) {
      if (!this.chip) { this.chip = document.createElement('div'); this.chip.className = 'horsechip cartchip'; ui.appendChild(this.chip); }
      const tr = this.trainOf(c), sp = Math.abs(c.speed);
      let text: string;
      if (c.kind === 2) {
        const th = c.throttle, bars = Math.round(Math.abs(th) * 5);
        const gauge = th < 0 ? `◀ <b>${'▮'.repeat(Math.max(1, bars))}</b>` : th === 0 ? '<i>■ stopped</i>' : `<b>${'▮'.repeat(bars)}</b><i>${'▯'.repeat(5 - bars)}</i> ▶`;
        text = `🚂 ${gauge} · ${c.fuel > 0 ? `⛽ ${this.fuelText(c.fuel)}` : '<b>out of fuel!</b>'} · ${Math.round(sp)} b/s`;
      } else text = `${c.kind === 1 ? '🧰' : '🛒'} ${Math.round(sp)} blocks/s${tr && tr.cars.length > 1 ? ` · 🔗 ${tr.cars.length} cars` : ''}`;
      if (text !== this.chipText) { this.chipText = text; this.chip.innerHTML = text; }
      this.chip.style.display = 'block';
    } else if (this.chip) this.chip.style.display = 'none';
  }

  // ---------------------------------------------------------------- worlds, saving
  private switchDim(dim: number) {
    if (this.mount) this.dismount(false);
    for (const t of this.trains) { if (!this.puppet) this.parked.push(this.saveTrain(t, this.dim)); for (const c of t.cars) this.dropCar(c); }
    this.trains = [];
    this.dim = dim;
    if (this.puppet) return;
    const keep: CartSave['t'] = [];
    for (const t of this.parked) { if ((t.d ?? 0) === dim) this.loadTrain(t); else keep.push(t); }
    this.parked = keep;
  }
  private saveTrain(t: Train, dim: number): CartSave['t'][number] {
    const q = (v: number) => Math.round(v * 1000) / 1000;
    return {
      v: q(t.v), ...(dim ? { d: dim } : {}),
      c: t.cars.map(c => {
        const s: CarSave = { k: c.kind };
        if (c.tp) { s.c = [c.tp.x, c.tp.y, c.tp.z]; s.s = q(c.tp.s); s.dir = c.tp.dir; }
        else if (c.body) s.free = [q(c.body.x), q(c.body.y), q(c.body.z)];
        if (c.flip) s.f = 1;
        if (c.fuel > 0) s.fu = Math.round(c.fuel);
        if (c.throttle) s.th = q(c.throttle);
        if (c.items?.some(x => x)) s.it = c.items;
        if (c.rider === 'me') s.r = 1;
        return s;
      }),
    };
  }
  private loadTrain(t: CartSave['t'][number]) {
    const cars: Car[] = [];
    for (const s of t.c ?? []) {
      const k = (s.k === 1 || s.k === 2 ? s.k : 0) as CartKind;
      const c = this.makeCar(k);
      if (s.c) c.tp = { x: s.c[0], y: s.c[1], z: s.c[2], s: s.s ?? 0, dir: s.dir === -1 ? -1 : 1 };
      else if (s.free) { c.body = { x: s.free[0], y: s.free[1], z: s.free[2], vx: 0, vy: 0, vz: 0, w: 0.86, h: 0.7, onGround: false, hitWall: false }; c.pos.set(s.free[0], s.free[1], s.free[2]); c.seen = true; }
      else { this.dropCar(c); continue; }
      c.flip = !!s.f; c.fuel = s.fu ?? 0; c.throttle = s.th ?? 0;
      if (k === 1 && Array.isArray(s.it)) c.items = s.it.slice(0, 27).concat(new Array(Math.max(0, 27 - s.it.length)).fill(null));
      if (s.r) this.wantRide = c;
      cars.push(c);
    }
    // free cars fly on their own; track cars stay a train
    const onTrack = cars.filter(c => c.tp), free = cars.filter(c => c.body);
    if (onTrack.length) this.trains.push({ cars: onTrack, v: t.v ?? 0 });
    for (const c of free) this.trains.push({ cars: [c], v: 0 });
  }
  toJSON(): CartSave | undefined {
    if (this.puppet) return this.game.save.carts;
    const t = [...this.parked, ...this.trains.map(tr => this.saveTrain(tr, this.dim))];
    return t.length ? { t } : undefined;
  }

  // ---------------------------------------------------------------- multiplayer ('cart' messages)
  private send(d: unknown[]) { this.game.net?.cart?.(d); }
  /** Host: every car near a player, ten times a second. */
  private broadcast(dt: number) {
    const g = this.game, net = g.net;
    this.netT += dt;
    if (this.netT < 0.1 || !net?.cart || (net.count ?? 2) < 2) return;
    this.netT = 0;
    const spots = g.playerSpots(), r = (v: number) => Math.round(v * 1000) / 1000;
    const rows: unknown[] = [];
    for (const tr of this.trains) for (const c of tr.cars) {
      let near = false;
      for (let i = 0; i < spots.length; i += 2) if (Math.abs(spots[i] - c.pos.x) < 96 && Math.abs(spots[i + 1] - c.pos.z) < 96) { near = true; break; }
      if (!near) continue;
      basis(c.fwd, c.up, Q1);
      const sp = tr.v * (c.flip ? -1 : 1);
      const vel = c.body ? [c.body.vx, c.body.vy, c.body.vz] : [c.fwd.x * sp, c.fwd.y * sp, c.fwd.z * sp];
      const rider = c.rider === 'me' ? (net.myId ?? '') : c.rider;
      rows.push([c.id, c.kind, r(c.pos.x), r(c.pos.y), r(c.pos.z), r(Q1.x), r(Q1.y), r(Q1.z), r(Q1.w), r(vel[0]), r(vel[1]), r(vel[2]), rider, Math.round(c.fuel), r(c.throttle), r(sp)]);
    }
    // no carts near anyone: say so once (and every 2 s for late joiners), not ten times a second
    if (!rows.length && this.emptyDim === g.dim && (this.emptyT += 0.1) < 2) return;
    this.emptyDim = rows.length ? -1 : g.dim; this.emptyT = 0;
    net.cart(['s', g.dim, rows]);
  }
  private emptyDim = -1; private emptyT = 0;
  /** Messages: the host's list (to guests), and guests' taps (to the host). */
  recv(from: string, d: unknown) {
    const g = this.game;
    if (!Array.isArray(d)) return;
    const op = d[0];
    if (op === 's') { if (this.puppet && d[1] === g.dim && Array.isArray(d[2])) this.gotList(d[2] as unknown[]); return; }
    if (op === 'drop') {
      // the host says a cart you broke gave these
      const list = d[1], x = num(d[2]), y = num(d[3]), z = num(d[4]);
      if (!Array.isArray(list) || x === null || y === null || z === null) return;
      for (const it of list.slice(0, 30)) if (Array.isArray(it) && num(it[0], 1, 4000) !== null && num(it[1], 1, 64) !== null) g.ents.drop(it[0], it[1], x, y, z);
      return;
    }
    if (this.puppet) return;
    // the host: a friend's tap
    const car = this.allCars().find(c => c.id === d[1]);
    if (op === 'place') {
      const k = num(d[1], 0, 2), x = num(d[2]), y = num(d[3], 0, 80), z = num(d[4]);
      if (k === null || x === null || y === null || z === null || !isRail(g.world.get(x, y, z))) return;
      this.spawn(k as CartKind, x, y, z, d[5] === -1 ? -1 : 1);
      return;
    }
    if (!car) return;
    if (op === 'in' && !car.rider) car.rider = from;
    else if (op === 'out' && car.rider === from) { car.rider = ''; car.push = 0; }
    else if (op === 'thr' && car.rider === from) {
      const v = num(d[2], -1, 1) ?? 0;
      if (car.kind === 2) car.throttle = Math.max(-0.4, Math.min(1, v)); else car.push = Math.sign(v);
    } else if (op === 'hit') { const x = num(d[2]), z = num(d[3]); if (x !== null && z !== null) this.hitCar(car, x, z, from); }
    else if (op === 'fuel' && car.kind === 2) { const it = num(d[2]); if (it !== null && FUEL[it]) this.addFuel(car, it); }
    else if (op === 'cut') { const tr = this.trainOf(car); if (tr) { const i = tr.cars.indexOf(car); this.split(tr, i < tr.cars.length - 1 ? i : i - 1); } }
  }
  /** Guests: the host's carts. */
  private gotList(rows: unknown[]) {
    const g = this.game, me = this.myId, seen = new Set<number>();
    const byId = new Map(this.allCars().map(c => [c.id, c]));
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 16) continue;
      const id = num(row[0], 0), k = num(row[1], 0, 2);
      const v = row.slice(2, 12).map(x => num(x));
      if (id === null || k === null || v.some(x => x === null)) continue;
      seen.add(id);
      let c = byId.get(id);
      if (c && c.kind !== k) { this.trains = this.trains.filter(t => !t.cars.includes(c!)); this.dropCar(c); c = undefined; }
      if (!c) { c = this.makeCar(k as CartKind, id); this.trains.push({ cars: [c], v: 0 }); c.pos.set(v[0]!, v[1]!, v[2]!); c.rq.set(v[3]!, v[4]!, v[5]!, v[6]!); }
      c.tp2 = (c.tp2 ?? new THREE.Vector3()).set(v[0]!, v[1]!, v[2]!);
      c.tq = (c.tq ?? new THREE.Quaternion()).set(v[3]!, v[4]!, v[5]!, v[6]!).normalize();
      c.tv = (c.tv ?? new THREE.Vector3()).set(v[7]!, v[8]!, v[9]!);
      c.tAt = performance.now();
      c.seen = true;
      const rider = typeof row[12] === 'string' ? row[12].slice(0, 64) : '';
      c.fuel = num(row[13], 0, 1e5) ?? 0;
      if (this.mount !== c) c.throttle = num(row[14], -1, 1) ?? 0;
      c.tspeed = num(row[15], -100, 100) ?? 0;
      // am I in it? (just after getting out, the host may not know yet)
      const mine = rider === me && !(performance.now() - this.leftAt < 1500 && this.leftId === id);
      c.rider = mine ? 'me' : rider === me ? '' : rider;
      if (mine && this.mount !== c && !this.mount) this.getIn(c, true);
      if (!mine && this.mount === c && performance.now() - this.leftAt > 1500 && rider && rider !== me) { this.dismount(); this.say('Someone else got in first!', true); }
    }
    for (const tr of [...this.trains]) for (const c of tr.cars) if (!seen.has(c.id)) { this.trains = this.trains.filter(t => t !== tr); this.dropCar(c); }
    void g;
  }
  /** Guests: nothing to simulate (the host moves the carts). */
  private puppetTick(dt: number) { void dt; }

  // ---------------------------------------------------------------- the test coaster (creative Rides tab; dev: demo())
  /** Where a coaster built from where you stand goes: its start 6 blocks ahead, turned to the nearest of the four
   *  directions you look, with the station's ladder right in front of you. */
  coasterSpot(): { x: number; z: number; rot: number } {
    const g = this.game, d = g.renderer.camera.getWorldDirection(V1);
    const rot = Math.abs(d.x) >= Math.abs(d.z) ? (d.x >= 0 ? 0 : 2) : (d.z >= 0 ? 1 : 3);
    const [fx, fz] = FWD4[rot];
    return { x: Math.floor(g.body.x) + fx * 6 - fz, z: Math.floor(g.body.z) + fz * 6 + fx, rot };
  }
  /** The button's first step: what building here would knock down, or why it can't go here (nothing changes). */
  checkHere(): CoasterCount | string {
    if (this.puppet) return 'Only the host can build a coaster.';
    const s = this.coasterSpot(), r = this.buildCoaster(s.x, s.z, s.rot, undefined, true);
    return typeof r === 'string' || 'built' in r ? r : { built: 0, nature: 0 };
  }
  /** The creative Rides tab's "Build a coaster here" button (host or single player), once it's been checked. */
  buildHere(): boolean {
    const g = this.game;
    if (this.puppet) { this.say('Only the host can build a coaster.', true); return false; }
    const s = this.coasterSpot(), r = this.buildCoaster(s.x, s.z, s.rot);
    if (typeof r !== 'string' && 'built' in r) return false;
    if (typeof r === 'string') { this.say(r, true); return false; }
    sfx.place('stone'); synthTone(523, 0.08, 0.15, 'triangle'); synthTone(784, 0.12, 0.15, 'triangle', 0, 0.09);
    this.say('Built a coaster! Hop in the cart 🎢', true);
    g.ui.hud();
    return true;
  }
  /**
   * Builds the test coaster: a station on a hilltop (a ladder up its back, steps down beside the drop) with a Cart
   * waiting, the drop, a runway with Zoom Track, a vertical loop, a corkscrew loop (it shifts sideways as it goes
   * round), then Stop Track at the end; a short siding beside the runway holds a Puffer Engine with two Carts.
   * (X, Z) is the first track cell, `rot` the way the ride runs (0 +x, 1 +z, 2 -x, 3 -z); the rest of it lies to the
   * right. It clears a box (about 70 x 9 x 14) for the track, stands on stone supports filled down to the ground, and
   * every block goes through World.set, so it saves and reaches friends like any edit. Host or single player.
   * Returns its key spots, or why it couldn't be built (a chest, a portal, a friend or a cart in the way, deep water).
   * `dry`: changes nothing, just counts what it would knock down (built blocks and natural ones).
   */
  buildCoaster(X: number, Z: number, rot: number, atY?: number, dry = false): CoasterSpots | CoasterCount | string {
    const g = this.game, w = g.world;
    const [fx, fz] = FWD4[rot & 3], rx = -fz, rz = fx;
    const WX = (x: number, z: number) => X + x * fx + z * rx, WZ = (x: number, z: number) => Z + x * fz + z * rz;
    /** A local direction (DV index) turned into the world's. */
    const turn = (d: number) => {
      const v = DV[d], a = v[0] * fx + v[2] * rx, b = v[0] * fz + v[2] * rz;
      return DV.findIndex(u => u[0] === a && u[1] === v[1] && u[2] === b);
    };
    // the box it takes, local: x -3..66 (ladder, station .. buffer), z -2..6, 14 high
    const X0 = -3, X1 = 66, Z0 = -2, Z1 = 6, TALL = 14;
    const ax = [WX(X0, Z0), WX(X1, Z1)], az = [WZ(X0, Z0), WZ(X1, Z1)];
    const minX = Math.min(...ax), maxX = Math.max(...ax), minZ = Math.min(...az), maxZ = Math.max(...az);
    for (let cx = Math.floor(minX / 16); cx <= Math.floor(maxX / 16); cx++) for (let cz = Math.floor(minZ / 16); cz <= Math.floor(maxZ / 16); cz++) w.load(cx, cz);
    // its height: the ground at the station (tree trunks and leaves don't count; they're cleared away)
    const ground = (x: number, z: number) => {
      for (let y = H - 1; y > 0; y--) { const id = w.get(x, y, z); if (isSolid[id] && !TREE.has(id)) return y; }
      return 0;
    };
    let Y = atY ?? 0;
    if (atY === undefined) {
      let top = 0;
      for (let x = X0; x <= 12; x++) for (let z = Z0; z <= 1; z++) top = Math.max(top, ground(WX(x, z), WZ(x, z)));
      Y = Math.max(4, Math.min(H - TALL - 2, top + 1));
    }
    // things it mustn't wreck
    let wet = 0;
    for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) for (let y = Y - 1; y < Y + TALL; y++) {
      const id = w.get(x, y, z);
      if (!id) continue;
      if (KEEP.has(id) || STORAGE[id] || block(id).hardness < 0) return 'There\'s a chest or something special in the way. Try another spot!';
      if (id === B.water || block(id).wet) wet++;
    }
    if (wet > 40) return 'Too much water here. Try it on dry land!';
    const inBox = (x: number, y: number, z: number) => x >= minX - 0.3 && x <= maxX + 1.3 && z >= minZ - 0.3 && z <= maxZ + 1.3 && y >= Y - 2 && y <= Y + TALL;
    for (const o of g.others.values()) if ((o.dim ?? 0) === g.dim && inBox(o.x, o.y, o.z)) return 'A friend is standing there. Try another spot!';
    if (this.allCars().some(c => inBox(c.pos.x, c.pos.y, c.pos.z))) return 'There\'s a cart in the way. Try another spot!';
    if (inBox(g.body.x, g.body.y, g.body.z)) return 'Step back a little first!';
    if (dry) {
      const count: CoasterCount = { built: 0, nature: 0 };
      const tally = (id: number) => { if (id && id !== B.water) { if (NATURAL.has(id)) count.nature++; else count.built++; } };
      for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
        for (let y = 0; y < TALL; y++) tally(w.get(WX(x, z), Y + y, WZ(x, z)));
        for (let y = TALL; Y + y < H && block(w.get(WX(x, z), Y + y, WZ(x, z))).gravity; y++) tally(w.get(WX(x, z), Y + y, WZ(x, z)));
      }
      return count;
    }

    // every change goes through World.set (saved, and sent to friends); send them in batches
    let n = 0;
    const put = (x: number, y: number, z: number, id: number, meta = 0) => { if (w.set(x, y, z, id, meta) && ++n % 800 === 0) g.net?.flush(); };
    const L = (x: number, y: number, z: number, id: number, meta = 0) => put(WX(x, z), Y + y, WZ(x, z), id, meta);
    const solidAt = (x: number, y: number, z: number) => isSolid[w.get(WX(x, z), Y + y, WZ(x, z))] === 1;
    /** Stone from under (x, y, z) down to the ground, so it stands on any land (and over water). */
    const fillDown = (x: number, y: number, z: number) => { for (let k = y - 1, i = 0; Y + k > 0 && i < 40 && !solidAt(x, k, z); k--, i++) L(x, k, z, B.stone_bricks); };
    // clear the box, and anything that would fall into it
    for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
      for (let y = 0; y < TALL; y++) if (w.get(WX(x, z), Y + y, WZ(x, z))) L(x, y, z, 0);
      for (let y = TALL; Y + y < H && block(w.get(WX(x, z), Y + y, WZ(x, z))).gravity; y++) L(x, y, z, 0);
    }

    // a way in: trunks and leaves between you and the ladder go too
    for (let x = -6; x < X0; x++) for (let z = -2; z <= 0; z++) for (let y = 0; y < 4; y++) if (TREE.has(w.get(WX(x, z), Y + y, WZ(x, z)))) L(x, y, z, 0);

    const cells: { x: number; y: number; z: number; m: number; ends: [number, number, number][] }[] = [];
    // ends as [dir, mount, rise], all local
    const add = (x: number, y: number, z: number, m: number, ends: [number, number, number][]) => cells.push({ x, y, z, m, ends });
    const PX = 0, NX = 1, PY = 2, NY = 3, PZ = 4, NZ = 5, F = NY, C = PY;
    const flat = (x0: number, x1: number, y: number, z: number) => { for (let x = x0; x <= x1; x++) add(x, y, z, F, [[NX, F, 0], [PX, F, 0]]); };
    // 1. hilltop start and the drop
    flat(0, 3, 8, 0);
    for (let i = 0; i < 8; i++) add(4 + i, 7 - i, 0, F, [[PX, F, 0], [NX, F, 1]]);
    // 2. the runway (Zoom Track at 13-14 and 26-27)
    flat(12, 33, 0, 0);
    // 3. the loop (right wall at x 39, z 0; ceiling at y 5; left wall at x 33, z 1)
    flat(34, 37, 0, 0);
    add(38, 0, 0, F, [[NX, F, 0], [PY, PX, 0]]);
    for (let y = 1; y <= 3; y++) add(38, y, 0, PX, [[NY, PX, 0], [PY, PX, 0]]);
    add(38, 4, 0, PX, [[NY, PX, 0], [NX, C, 0]]);
    add(37, 4, 0, C, [[PX, C, 0], [NX, C, 0]]); add(36, 4, 0, C, [[PX, C, 0], [NX, C, 0]]);
    add(35, 4, 0, C, [[PX, C, 0], [PZ, C, 0]]); add(35, 4, 1, C, [[NZ, C, 0], [NX, C, 0]]);
    add(34, 4, 1, C, [[PX, C, 0], [NY, NX, 0]]);
    for (let y = 3; y >= 1; y--) add(34, y, 1, NX, [[PY, NX, 0], [NY, NX, 0]]);
    add(34, 0, 1, F, [[PY, NX, 0], [PX, F, 0]]);
    // 4. between: Zoom Track at 40-41, then the corkscrew loop from x 45, shifting one block sideways on each side
    flat(35, 47, 0, 1);
    add(48, 0, 1, F, [[NX, F, 0], [PY, PX, 0]]);
    add(48, 1, 1, PX, [[NY, PX, 0], [PY, PX, 0]]);
    add(48, 2, 1, PX, [[NY, PX, 0], [PZ, PX, 0]]); add(48, 2, 2, PX, [[NZ, PX, 0], [PY, PX, 0]]);
    add(48, 3, 2, PX, [[NY, PX, 0], [PY, PX, 0]]);
    add(48, 4, 2, PX, [[NY, PX, 0], [NX, C, 0]]);
    add(47, 4, 2, C, [[PX, C, 0], [NX, C, 0]]);
    add(46, 4, 2, C, [[PX, C, 0], [PZ, C, 0]]); add(46, 4, 3, C, [[NZ, C, 0], [NX, C, 0]]);
    add(45, 4, 3, C, [[PX, C, 0], [NY, NX, 0]]);
    add(45, 3, 3, NX, [[PY, NX, 0], [NY, NX, 0]]);
    add(45, 2, 3, NX, [[PY, NX, 0], [PZ, NX, 0]]); add(45, 2, 4, NX, [[NZ, NX, 0], [NY, NX, 0]]);
    add(45, 1, 4, NX, [[PY, NX, 0], [NY, NX, 0]]);
    add(45, 0, 4, F, [[PY, NX, 0], [PX, F, 0]]);
    // 5. home straight with Stop Track at the end, and a buffer
    flat(46, 64, 0, 4);
    // 6. the siding beside the runway (not joined to the ride), for the engine and its carts
    flat(12, 24, 0, 3);
    const boostAt = new Set([`13,0`, `14,0`, `26,0`, `27,0`, `40,1`, `41,1`, `50,4`]), brakeAt = new Set([59, 60, 61, 62, 63, 64].map(x => `${x},4`));
    for (const c of cells) {
      // the shape with these ends, turned to face the way the ride runs
      const want = c.ends.map(([d, m, r]) => [turn(d), turn(m), r] as [number, number, number]), mount = turn(c.m);
      let meta = -1;
      for (let s = 0; s < SHAPES && meta < 0; s++) {
        const m = railMeta(mount, s), e = railEnds(m)!;
        const match = (a: { d: number; m: number; r: number }, b: [number, number, number]) => a.d === b[0] && a.m === b[1] && a.r === b[2];
        if ((match(e[0], want[0]) && match(e[1], want[1])) || (match(e[0], want[1]) && match(e[1], want[0]))) meta = m;
      }
      if (meta < 0) { console.warn('coaster: no shape for', c, rot); continue; }
      const key = `${c.x},${c.z}`, x = WX(c.x, c.z), y = Y + c.y, z = WZ(c.x, c.z);
      const id = c.y === 0 && boostAt.has(key) ? B.boost_rail : c.y === 0 && brakeAt.has(key) ? B.brake_rail : B.rail;
      // its supports: stone bricks under the track (down to the ground), polished slate for the loops' walls and ceilings
      const ends = railEnds(meta)!;
      const sup = [meta & 7, ...(ends[1].m !== (meta & 7) ? [ends[1].m] : []), ...(ends[0].m !== (meta & 7) ? [ends[0].m] : [])];
      for (const s of sup) {
        const sx = x + DV[s][0], sy = y + DV[s][1], sz = z + DV[s][2];
        if (!isSolid[w.get(sx, sy, sz)]) put(sx, sy, sz, c.y === 0 && s === NY ? B.stone_bricks : B.polished_slate);
        if (c.y === 0 && s === NY) fillDown(c.x, -1, c.z);
      }
      put(x, y, z, id, meta);
    }
    // the hill's tower under the slopes, with steps beside it down to the runway (they climb toward the station)
    const stepMeta = STEP_CLIMB.findIndex(([a, b]) => a === -fx && b === -fz);
    for (let x = 0; x <= 11; x++) {
      const ty = x <= 3 ? 8 : 7 - (x - 4);
      for (let y = 0; y < ty; y++) if (!solidAt(x, y, 0)) L(x, y, 0, B.stone_bricks);
      fillDown(x, 0, 0);
      if (x >= 4) { for (let y = 0; y < ty; y++) L(x, y, -1, B.stone_bricks); L(x, ty, -1, B.oak_steps, stepMeta); fillDown(x, 0, -1); }
    }
    for (const x of [12, 13]) { if (!solidAt(x, -1, -1)) L(x, -1, -1, B.stone_bricks); fillDown(x, -1, -1); }
    // the station: a plank deck beside the start, a fence along its edge and behind the track's end, a ladder up its back
    for (let x = -1; x <= 3; x++) {
      for (let y = 0; y < 7; y++) L(x, y, -1, B.stone_bricks);
      L(x, 7, -1, B.oak_planks); fillDown(x, 0, -1);
      L(x, 8, -2, B.fence);
    }
    for (let y = 0; y < 8; y++) L(-1, y, 0, B.stone_bricks);
    fillDown(-1, 0, 0);
    L(-1, 8, 0, B.fence);
    const ladder = torchMetaFor(fx, fz);
    for (let y = 7; Y + y > 0 && !(y < 0 && solidAt(-2, y, -1)); y--) L(-2, y, -1, B.ladder, ladder);
    L(65, 0, 4, B.iron_block);
    g.net?.flush();
    // a Cart waiting at the station, and a Puffer Engine with two Carts on the siding
    const spot = (x: number, y: number, z: number): [number, number, number] => [WX(x, z), Y + y, WZ(x, z)];
    const ahead: [number, number, number] = [fx, 0, fz];
    const cart = this.spawnTrain([0], ...spot(1, 8, 0), ahead);
    const engine = this.spawnTrain([2, 0, 0], ...spot(22, 0, 3), ahead);
    return {
      start: spot(1, 8, 0), runway: spot(16, 0, 0), loop: spot(34, 0, 0), loopTop: spot(36, 4, 0), cork: spot(45, 0, 1), end: spot(60, 0, 4),
      siding: spot(22, 0, 3), y: Y, x: X, z: Z, rot: rot & 3, cart: cart?.id ?? -1, engine: engine?.id ?? -1, edits: n,
    };
  }
  /** New cars on the track at a cell, the first facing along `ahead`, the rest lined up behind it (one train). */
  private spawnTrain(kinds: CartKind[], x: number, y: number, z: number, ahead: [number, number, number]): Car | null {
    const path = pathAt(this.game.world, x, y, z);
    if (!path) return null;
    sample(path, path.total / 2, tmp);
    const dir: 1 | -1 = tmp.t[0] * ahead[0] + tmp.t[1] * ahead[1] + tmp.t[2] * ahead[2] >= 0 ? 1 : -1;
    const cars = kinds.map(k => this.makeCar(k));
    cars[0].tp = { x, y, z, s: path.total / 2, dir };
    const tr: Train = { cars, v: 0 };
    this.lineUp(tr);
    for (const c of cars) this.place(c);
    this.trains.push(tr);
    return cars[0];
  }
  /** Dev: builds the test coaster beside you (at: its start; rot: 0 +x .. 3 -z). Returns its key spots. */
  demo(at?: [number, number, number], rot = 0) {
    if (!import.meta.env.DEV) return null;
    const g = this.game, [fx, fz] = FWD4[rot & 3];
    const X = at?.[0] ?? Math.floor(g.body.x) + fx * 6 - fz * 3, Z = at?.[2] ?? Math.floor(g.body.z) + fz * 6 + fx * 3;
    return this.buildCoaster(X, Z, rot, at?.[1]);
  }
  /** Dev: follows the track both ways from a cell; how many cells it joins and the ends that join nothing. */
  walkTrack(x: number, y: number, z: number) {
    if (!import.meta.env.DEV) return null;
    const w = this.game.world, seen = new Set<string>(), loose: number[][] = [], todo = [[x, y, z]];
    while (todo.length) {
      const [cx, cy, cz] = todo.pop()!, k = `${cx},${cy},${cz}`;
      if (seen.has(k) || !isRail(w.get(cx, cy, cz))) continue;
      seen.add(k);
      for (const e of [0, 1] as const) {
        const nb = neighbour(w, cx, cy, cz, w.getMeta(cx, cy, cz), e);
        if (nb) todo.push([nb.x, nb.y, nb.z]); else loose.push([cx, cy, cz, e]);
      }
    }
    return { cells: seen.size, loose };
  }
  /** Dev: every car's state. */
  debug() {
    if (!import.meta.env.DEV) return [];
    return this.trains.map(t => ({ v: Math.round(t.v * 100) / 100, cars: t.cars.map(c => ({ id: c.id, kind: c.kind, at: c.tp ? [c.tp.x, c.tp.y, c.tp.z, Math.round(c.tp.s * 100) / 100, c.tp.dir] : null, free: !!c.body, p: c.pos.toArray().map(v => Math.round(v * 100) / 100), up: c.up.toArray().map(v => Math.round(v * 100) / 100), fuel: Math.round(c.fuel), th: c.throttle, rider: c.rider, flip: c.flip })) }));
  }
  /** Dev: set a train's speed. */
  setSpeed(carId: number, v: number) { if (!import.meta.env.DEV) return; const c = this.allCars().find(x => x.id === carId); const tr = c && this.trainOf(c); if (tr) tr.v = v * (c!.flip ? -1 : 1); }
  /** Dev: get into a car. */
  board(carId: number) { if (!import.meta.env.DEV) return; const c = this.allCars().find(x => x.id === carId); if (c) this.getIn(c); }
}

/** An avatar sitting in a cart: legs out in front, facing the cart's front, arms up when it's going fast. */
function sitIn(gr: THREE.Object3D, c: Car) {
  seatPoint(c, 0.25 - 0.72, gr.position);
  gr.quaternion.copy(c.rq).multiply(Q_TURN);
  for (const n of ['legL', 'legR']) { const l = gr.getObjectByName(n); if (l) { l.rotation.set(1.45, 0, 0); } }
  const fast = Math.abs(c.speed) > 7;
  for (const n of ['armL', 'armR']) { const a = gr.getObjectByName(n); if (a) a.rotation.set(fast ? 2.9 : 0.5, 0, n === 'armL' ? -0.25 : 0.25); }
}
/** A point `up` above a car's seat (in a cart's tub; in the engine's cab, at the back), turned with the drawn car. */
function seatPoint(c: Car, up: number, out: THREE.Vector3) {
  return out.set(0, up + (c.kind === 2 ? 0.28 : 0), c.kind === 2 ? -0.36 : 0).applyQuaternion(c.rq).add(c.pos);
}
/** Back up straight after riding. */
function unsit(gr: THREE.Object3D) {
  gr.rotation.x = 0; gr.rotation.z = 0;
  for (const n of ['legL', 'legR', 'armL', 'armR']) { const l = gr.getObjectByName(n); if (l) l.rotation.set(0, 0, 0); }
}

void [Q1, M4];
