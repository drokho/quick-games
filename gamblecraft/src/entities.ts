// Creatures and dropped items. Farm animals wander and give food and materials; at night (and deep
// in dark caves) Gloomlings and Mudlumps come out, and they fade away in the morning sun.

import * as THREE from 'three';
import { B, block, isGrassy, isWaterish } from './blocks';
import { I, isBlockItem, itemDef } from './items';
import { Body, move, rayBox } from './physics';
import { atlasListeners, faceTiles, itemCanvas, tileUV } from './textures';
import { isGlass, lightAt } from './world/mesher';
import { World } from './world/world';
import { H } from './world/gen';
import { sfx } from './audio';
import { applyFarmBits, farmBits } from './farming';
import type { FarmState } from './farming';
import type { HorseState } from './horses';
import type { PetState } from './pets';

export type MobKind = 'sheep' | 'pig' | 'cow' | 'chicken' | 'gloomling' | 'mudlump' | 'twinkit' | 'lanternbug' | VillagerKind | RaiderKind | 'horse' | 'dog' | 'cat' | 'bird' | SeaMobKind;
/** The sea's creatures and boats (sea.ts, boats.ts: their MOBS entries are added there). */
export type SeaMobKind = 'fish' | 'salmon' | 'reef_fish' | 'puffer' | 'dolphin' | 'turtle' | 'squid' | 'boat';
/** The Grimwood Raiders who hold the castles (castle.ts runs them through `brain`). */
export type RaiderKind = 'raider_footman' | 'raider_archer' | 'raider_captain';
/** Village folk (villagers.ts): one kind per job, so each has its own outfit. */
export type VillagerKind = 'farmer' | 'smith' | 'librarian' | 'shepherd' | 'fisher' | 'builder' | 'hairdresser';
interface MobDef { name: string; hp: number; w: number; h: number; speed: number; hostile: boolean; drops: [string, number, number][] }
export const MOBS = {
  sheep: { name: 'Sheep', hp: 8, w: 0.85, h: 1.25, speed: 1.1, hostile: false, drops: [['wool_white', 1, 2], ['raw_meat', 1, 1]] },
  pig: { name: 'Pig', hp: 10, w: 0.85, h: 0.9, speed: 1.1, hostile: false, drops: [['raw_meat', 1, 3]] },
  cow: { name: 'Cow', hp: 10, w: 0.9, h: 1.35, speed: 1, hostile: false, drops: [['raw_meat', 1, 2], ['leather', 0, 2]] },
  chicken: { name: 'Chicken', hp: 4, w: 0.45, h: 0.7, speed: 1.2, hostile: false, drops: [['raw_chicken', 1, 1], ['feather', 0, 2]] },
  gloomling: { name: 'Gloomling', hp: 10, w: 0.8, h: 0.8, speed: 2.6, hostile: true, drops: [['goo', 1, 2]] },
  mudlump: { name: 'Mudlump', hp: 16, w: 0.75, h: 1.7, speed: 1.7, hostile: true, drops: [['string', 0, 2], ['clay_ball', 0, 2], ['bone', 0, 2]] },
  // the other worlds' own creatures (both friendly)
  twinkit: { name: 'Twinkit', hp: 6, w: 0.55, h: 0.85, speed: 1.4, hostile: false, drops: [['sparkdust', 1, 2]] },
  lanternbug: { name: 'Lanternbug', hp: 8, w: 0.75, h: 0.6, speed: 0.9, hostile: false, drops: [['glowshroom', 1, 1]] },
  // village folk: never hurt, never drop anything (villagers.ts runs them)
  farmer: { name: 'Farmer', hp: 20, w: 0.6, h: 1.85, speed: 1.3, hostile: false, drops: [] },
  smith: { name: 'Smith', hp: 20, w: 0.6, h: 1.85, speed: 1.3, hostile: false, drops: [] },
  librarian: { name: 'Librarian', hp: 20, w: 0.6, h: 1.85, speed: 1.3, hostile: false, drops: [] },
  shepherd: { name: 'Shepherd', hp: 20, w: 0.6, h: 1.85, speed: 1.3, hostile: false, drops: [] },
  fisher: { name: 'Fisher', hp: 20, w: 0.6, h: 1.85, speed: 1.3, hostile: false, drops: [] },
  builder: { name: 'Builder', hp: 20, w: 0.6, h: 1.85, speed: 1.3, hostile: false, drops: [] },
  // the Grimwood Raiders (castle.ts): they stay at their castle, don't mind the sun, and poof when beaten
  raider_footman: { name: 'Grimwood Footman', hp: 20, w: 0.62, h: 1.85, speed: 2.4, hostile: true, drops: [['iron_bar', 0, 1], ['bread', 0, 2], ['gold_bar', 0, 1]] },
  raider_archer: { name: 'Grimwood Archer', hp: 14, w: 0.6, h: 1.85, speed: 2.2, hostile: true, drops: [['arrow', 2, 5], ['bread', 0, 1], ['gold_bar', 0, 1]] },
  raider_captain: { name: 'Grimwood Captain', hp: 60, w: 0.7, h: 2.05, speed: 2.3, hostile: true, drops: [['gold_bar', 3, 5], ['iron_bar', 2, 4], ['glimmer', 1, 2], ['golden_apple', 1, 1]] },
  // horses (horses.ts): never hurt by players, never drop anything
  horse: { name: 'Horse', hp: 30, w: 1.1, h: 1.6, speed: 1.6, hostile: false, drops: [] },
  hairdresser: { name: 'Hairdresser', hp: 20, w: 0.6, h: 1.85, speed: 1.3, hostile: false, drops: [] },
  // pets (pets.ts): never hurt by players, never drop anything
  dog: { name: 'Pupkin', hp: 20, w: 0.55, h: 0.95, speed: 2.4, hostile: false, drops: [] },
  cat: { name: 'Whiskit', hp: 12, w: 0.42, h: 0.7, speed: 2.2, hostile: false, drops: [] },
  bird: { name: 'Peeplet', hp: 6, w: 0.3, h: 0.42, speed: 1.6, hostile: false, drops: [] },
} as Partial<Record<MobKind, MobDef>> as Record<MobKind, MobDef>; // (the sea kinds are added by sea.ts and boats.ts)

export interface Mob {
  kind: MobKind; body: Body; yaw: number; hp: number; group: THREE.Group; mats: { m: THREE.MeshBasicMaterial; c: THREE.Color }[];
  legs: THREE.Object3D[]; walk: number; timer: number; dir: number; moving: boolean; flee: number; hurt: number;
  attackCd: number; fade: number; dead: boolean; id: number;
  /** The moving parts, for the little animations. */
  parts?: MobParts;
  /** Seconds until this creature makes its noise. */
  call?: number;
  /** Where the host says it is (guests only draw creatures; the host moves them). */
  tx?: number; ty?: number; tz?: number; tyaw?: number;
  /** Sheep: sheared (a thin pale body) until the wool grows back; regrow counts down the seconds. */
  shorn?: boolean; regrow?: number;
  /** Village folk and castle raiders: their own mind (villagers.ts, castle.ts) picks where to go; returns the speed. */
  brain?: (m: Mob, dt: number, targets: Target[]) => number;
  /** Not dropped when far from the host: its owner (castle.ts) takes it away itself. */
  keep?: boolean;
  /** Farm animals (farming.ts): baby, in love, breeding cooldown, eggs. */
  farm?: FarmState;
  /** Horses (horses.ts): coat, trust, tack. */
  horse?: HorseState;
  /** Pets (pets.ts): kind, coat, owner, name, collar, sitting. */
  pet?: PetState;
  /** Being ridden: horses.ts moves and draws it (skipped here, never removed for being far or missing from the host's list). */
  ridden?: boolean;
  /** Taps and hits at the crosshair go past it (the horse you're sitting on). */
  skipRay?: boolean;
  /** Village folk: which looks (villagers.ts LOOK_KITS: woman or man, hair, skin, clothes), from the seed. */
  look?: number;
  /** Can use ladders (village folk): inside a ladder block it hangs on instead of falling, and climbs toward climbY. */
  climbs?: boolean;
  /** The feet height its mind wants on the ladder it's on (villagers.ts sets it on ladder waypoints). */
  climbY?: number;
  /** On a ladder right now (drawn climbing; sent to guests as the 15th number of its row). */
  climbing?: boolean;
  /** Moves and draws itself (sea.ts swimmers, boats.ts boats): called instead of the walking update, on the host / single player. */
  own?: (m: Mob, dt: number, daylight: number) => void;
}
/** Is a body inside a ladder block (feet or chest), like the player's `onLadder`? */
export function inLadder(w: World, b: Body) {
  const x = Math.floor(b.x), z = Math.floor(b.z);
  return w.get(x, Math.floor(b.y + 0.05), z) === B.ladder || w.get(x, Math.floor(b.y + 0.9), z) === B.ladder;
}
/** Climbing speed on ladders (blocks a second). */
export const CLIMB = 2;
export interface Target { id: string; x: number; y: number; z: number; heldId: number; alive: boolean }
// (new kinds go at the end: guests get creatures by their index here)
export const MOB_KINDS: MobKind[] = ['sheep', 'pig', 'cow', 'chicken', 'gloomling', 'mudlump', 'twinkit', 'lanternbug', 'farmer', 'smith', 'librarian', 'shepherd', 'fisher', 'builder', 'witch' as MobKind, 'raider_footman', 'raider_archer', 'raider_captain', 'horse', 'hairdresser', 'dog', 'cat', 'bird',
  // the sea (sea.ts, boats.ts)
  ...(['fish', 'salmon', 'reef_fish', 'puffer', 'dolphin', 'turtle', 'squid', 'boat'] as MobKind[])];
export interface Drop { id: number; n: number; d?: number; body: Body; mesh: THREE.Object3D; age: number; delay: number; mats: THREE.Material[] }

let nextMobId = 1;

// ---------------------------------------------------------------- creature looks
// A creature is a few boxes merged into as few meshes as possible: one for the body and one per
// moving part (head, legs, tail, arms). Every creature of a kind shares the geometry and one small
// pixel-art texture; each creature has one material (its brightness, hurt flash and fade). Faces
// are shaded like the blocks around them (tops brightest, one side darker than the other, bottoms
// darkest), baked into vertex colours. A vertex alpha below 1 marks glowing bits (eyes): they
// ignore the dark, and on faster devices the glow pass picks them up from the alpha.

export type Face = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
/** Draws one face of a box in that face's own pixels (x to the right, y down, seen from outside). */
export interface Pen { w: number; h: number; face: Face; px(x: number, y: number, c: number): void; rect(x: number, y: number, w: number, h: number, c: number): void; rnd(): number }
export type Paint = (p: Pen) => void;
export type Paints = Paint | Partial<Record<Face | 'all', Paint>>;

// each face: normal, right, up (seen from outside)
const FACE_AXES: Record<Face, [number[], number[], number[]]> = {
  pz: [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
  nz: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  px: [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
  nx: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  py: [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
  ny: [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
};
const FACE_LIST: Face[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];
/** How much light each face gets, like the blocks around it. */
const FACE_SHADE: Record<Face, number> = { py: 1, nx: 0.9, pz: 0.84, nz: 0.76, px: 0.7, ny: 0.5 };
const axisOf = (v: number[]) => (v[0] ? 0 : v[1] ? 1 : 2);

/** sRGB byte to linear byte: three.js reads these textures as linear and converts for the screen. */
const TO_LIN = (() => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; t[i] = Math.round(255 * (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))); }
  return t;
})();
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Scales a colour's brightness (k > 1 lighter). */
export const tone = (c: number, k: number) => {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return (f((c >> 16) & 255) << 16) | (f((c >> 8) & 255) << 8) | f(c & 255);
};

/** A small texture with the pixels of every face of a model packed into it. */
export class Skin {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private img: ImageData;
  private cx = 0; private cy = 0; private row = 0;
  private texture: THREE.CanvasTexture | null = null;
  rnd: () => number;
  constructor(readonly size = 128, seed = 1) {
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d')!;
    this.img = this.ctx.createImageData(size, size);
    this.rnd = rng(seed);
  }
  /** Room for a w x h face, with a 1 px gap around it. */
  alloc(w: number, h: number): [number, number] {
    if (this.cx + w > this.size) { this.cx = 0; this.cy += this.row; this.row = 0; }
    const at: [number, number] = [this.cx, this.cy];
    this.cx += w + 1; this.row = Math.max(this.row, h + 1);
    if (this.cy + h > this.size) console.warn('creature skin is full');
    return at;
  }
  pen(x0: number, y0: number, w: number, h: number, face: Face): Pen {
    const d = this.img.data, S = this.size;
    const px = (x: number, y: number, c: number) => {
      x = Math.floor(x); y = Math.floor(y);
      if (x < 0 || y < 0 || x >= w || y >= h) return;
      const i = ((y0 + y) * S + x0 + x) * 4;
      d[i] = TO_LIN[(c >> 16) & 255]; d[i + 1] = TO_LIN[(c >> 8) & 255]; d[i + 2] = TO_LIN[c & 255]; d[i + 3] = 255;
    };
    const rect = (x: number, y: number, rw: number, rh: number, c: number) => { for (let j = 0; j < rh; j++) for (let i = 0; i < rw; i++) px(x + i, y + j, c); };
    return { w, h, face, px, rect, rnd: this.rnd };
  }
  /** The finished texture (paint everything first). */
  get tex() {
    if (!this.texture) {
      this.ctx.putImageData(this.img, 0, 0);
      const t = new THREE.CanvasTexture(this.canvas);
      t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
      this.texture = t;
    }
    return this.texture;
  }
}

/** Boxes merged into one geometry, painted into a Skin. */
export class Shape {
  private pos: number[] = []; private uv: number[] = []; private col: number[] = []; private idx: number[] = [];
  /** ppu: texture pixels per block. */
  constructor(private skin: Skin, private ppu = 16) {}
  /** A w x h x d box centred on x, y, z. glow (0..1) makes it shine in the dark; ppuFor gives some faces
   *  more (or fewer) pixels than the rest (the village folk's faces). */
  box(w: number, h: number, d: number, x: number, y: number, z: number, paint: Paints, glow = 0, ppuFor?: Partial<Record<Face, number>>): this {
    const size = [w, h, d], c = [x, y, z], S = this.skin.size, e = 0.02;
    for (const f of FACE_LIST) {
      const [n, r, u] = FACE_AXES[f];
      const fw = size[axisOf(r)], fh = size[axisOf(u)], hn = size[axisOf(n)] / 2;
      const ppu = ppuFor?.[f] ?? this.ppu;
      const pw = Math.max(1, Math.round(fw * ppu)), ph = Math.max(1, Math.round(fh * ppu));
      const [sx, sy] = this.skin.alloc(pw, ph);
      const fn = typeof paint === 'function' ? paint : paint[f] ?? paint.all;
      if (fn) fn(this.skin.pen(sx, sy, pw, ph, f));
      const u0 = (sx + e) / S, u1 = (sx + pw - e) / S, v0 = 1 - (sy + e) / S, v1 = 1 - (sy + ph - e) / S;
      const base = this.pos.length / 3, sh = FACE_SHADE[f];
      // corners: top left, top right, bottom left, bottom right
      for (const [cr, cu] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
        for (let k = 0; k < 3; k++) this.pos.push(c[k] + n[k] * hn + r[k] * cr * fw / 2 + u[k] * cu * fh / 2);
        this.uv.push(cr < 0 ? u0 : u1, cu > 0 ? v0 : v1);
        // sides get a little darker toward the bottom: a soft contact shadow
        const k = sh * (u[1] && cu < 0 ? 0.86 : 1);
        this.col.push(k, k, k, 1 - glow);
      }
      this.idx.push(base, base + 2, base + 3, base, base + 3, base + 1);
    }
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

// glowing bits (vertex alpha < 1) keep their own colour however dark it is
const GLOW_PATCH = (sh: { fragmentShader: string }) => {
  sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#if defined( USE_COLOR_ALPHA ) && defined( USE_MAP )
  outgoingLight = mix(outgoingLight, sampledDiffuseColor.rgb * vColor.rgb, 1.0 - vColor.a);
#endif
#include <opaque_fragment>`);
};
/** A creature's material: lit by its colour (set each frame), glow marked in the alpha. */
export function skinMaterial(tex: THREE.Texture) {
  const m = new THREE.MeshBasicMaterial({ map: tex, vertexColors: true });
  // opaque with blending off, which also keeps the alpha as it is (the glow pass reads it; the screen ignores it)
  m.blending = THREE.NoBlending;
  m.onBeforeCompile = GLOW_PATCH;
  m.customProgramCacheKey = () => 'gc-glow';
  return m;
}

// ---- painting helpers
/** Base colour with random pixels of other colours: [colour, chance] pairs. */
export const speckle = (base: number, spots: [number, number][] = []): Paint => p => {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const r = p.rnd(); let c = base, acc = 0;
    for (const [col, pr] of spots) { acc += pr; if (r < acc) { c = col; break; } }
    p.px(x, y, c);
  }
};
/** Soft round blobs (patches, spots, moss). */
export function blobs(p: Pen, n: number, rMin: number, rMax: number, inner: number, edge?: number) {
  for (let i = 0; i < n; i++) {
    const bx = p.rnd() * p.w, by = p.rnd() * p.h, r = rMin + p.rnd() * (rMax - rMin);
    for (let y = Math.floor(by - r); y <= by + r; y++) for (let x = Math.floor(bx - r); x <= bx + r; x++) {
      const d = Math.hypot(x + 0.5 - bx, (y + 0.5 - by) * 1.15) + (p.rnd() - 0.5) * 0.8;
      if (d < r) p.px(x, y, edge !== undefined && d > r - 0.9 ? edge : inner);
    }
  }
}
export const both = (...ps: Paint[]): Paint => p => { for (const f of ps) f(p); };
/** Rows top to bottom: [colour or paint, rows] (the last one fills the rest). */
export const bands = (...bs: [number | Paint, number][]): Paint => p => {
  let y = 0;
  bs.forEach(([c, n], i) => {
    const rows = i === bs.length - 1 ? p.h - y : n;
    if (typeof c === 'number') p.rect(0, y, p.w, rows, c);
    else { const sub: Pen = { ...p, h: rows, px: (x, yy, col) => { if (yy >= 0 && yy < rows) p.px(x, y + yy, col); }, rect: (x, yy, w, h, col) => { for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) sub.px(x + k, yy + j, col); } }; c(sub); }
    y += rows;
  });
};
/** Two little eyes on a face: a white glint over a dark pupil. */
export const eyesAt = (x0: number, x1: number, y: number, pupil = 0x1a1416, glint = 0xf6f1e8): Paint => p => {
  for (const x of [x0, x1 < 0 ? p.w + x1 : x1]) { p.px(x, y, glint); p.px(x, y + 1, pupil); }
};

export interface KitPart { name: string; geo: THREE.BufferGeometry; at: number[]; rot?: number[]; parent?: string }
export interface Kit { tex: THREE.Texture; parts: KitPart[] }
/** The parts that move, for the little animations. */
export interface MobParts { model: THREE.Object3D; body?: THREE.Object3D; head?: THREE.Object3D; tail?: THREE.Object3D; arms: THREE.Object3D[]; headZ: number; shorn?: THREE.Object3D }

/** Each kind's looks, made the first time one is seen (villagers.ts adds the village folk's). */
export const KITS: Partial<Record<MobKind, () => Kit>> = {
  sheep() {
    const S = new Skin(128, 11);
    const W = 0xeee8dc, WL = 0xfcf9f2, WD = 0xd5ccbc, WDD = 0xbdb2a0;
    const wool: Paint = p => {
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const cell = (x + (y >> 1) * 2) & 3, r = p.rnd();
        let c = W;
        if (y & 1 ? cell === 1 : cell === 3) c = WD; // little curls
        else if (!(y & 1) && cell === 0) c = WL;
        if (r < 0.05) c = WL; else if (r < 0.08) c = WDD;
        p.px(x, y, c);
      }
    };
    const FACE = 0x58483e, FL = 0x6a584b, FD = 0x413429, HOOF = 0x2b231f;
    const skin = speckle(FACE, [[FL, 0.15], [FD, 0.1]]);
    const face = both(skin, eyesAt(1, -2, 2), p => {
      p.px(1, 4, 0x8a5e58); p.px(p.w - 2, 4, 0x8a5e58); // rosy cheeks
      const m = p.w >> 1; p.px(m, 4, 0x2a201c); p.px(m - 1, 5, 0x2a201c); p.px(m + 1, 5, 0x2a201c);
    });
    const body = new Shape(S).box(0.85, 0.7, 1.1, 0, 0.8, 0, wool).build();
    // sheared: a thinner, pale pink-beige body with a short fuzz (shown instead of the woolly one)
    const SH = 0xe6cfc2, SHL = 0xf2e0d6, SHD = 0xcdb2a4;
    const fuzz: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const r = p.rnd(); p.px(x, y, r < 0.14 ? SHL : r < 0.26 ? SHD : (x + y) % 5 === 0 ? tone(SH, 0.95) : SH); } };
    const shorn = new Shape(S).box(0.6, 0.5, 0.95, 0, 0.78, 0, { all: fuzz, ny: speckle(SHD) }).build();
    const head = new Shape(S)
      .box(0.42, 0.42, 0.4, 0, 0.02, 0.2, { all: skin, pz: face })
      .box(0.48, 0.16, 0.32, 0, 0.24, 0.12, { all: wool, pz: both(wool, p => { for (let x = 0; x < p.w; x += 2) p.px(x, p.h - 1, WD); }) })
      .box(0.14, 0.07, 0.1, -0.27, 0.1, 0.16, { all: skin, py: speckle(0x9a6c64, [[FACE, 0.3]]) })
      .box(0.14, 0.07, 0.1, 0.27, 0.1, 0.16, { all: skin, py: speckle(0x9a6c64, [[FACE, 0.3]]) })
      .build();
    const tail = new Shape(S).box(0.2, 0.2, 0.14, 0, -0.08, -0.05, wool).build();
    const legP: Paints = { all: bands([wool, 3], [skin, 3], [HOOF, 1]), py: wool, ny: speckle(HOOF) };
    const leg = new Shape(S).box(0.17, 0.45, 0.17, 0, -0.225, 0, legP).build();
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body, at: [0, 0, 0] }, { name: 'shorn', geo: shorn, at: [0, 0, 0] }, { name: 'head', geo: head, at: [0, 1.0, 0.5] }, { name: 'tail', geo: tail, at: [0, 1.06, -0.55] },
        ...[[-0.25, 0.35], [0.25, 0.35], [-0.25, -0.35], [0.25, -0.35]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.45, z] })),
      ],
    };
  },
  pig() {
    const S = new Skin(128, 22);
    const SK = 0xe8b79c, SKL = 0xf4cbb2, SKD = 0xd09a80, SP = 0x7c5242, SPD = 0x5f3d2e, HOOF = 0x5a3a30;
    const base = speckle(SK, [[SKL, 0.04], [SKD, 0.04]]);
    const spotted: Paint = p => { base(p); blobs(p, Math.round(p.w * p.h / 150), 1.8, 3.4, SP, SPD); };
    const face = both(base, eyesAt(2, -3, 1, 0x221816), p => {
      p.rect(1, 0, p.w - 2, 1, SKD); // brow
      p.px(1, 4, 0xf09c8a); p.px(p.w - 2, 4, 0xf09c8a);
    });
    const SN = 0xda917d;
    const snout: Paints = { all: speckle(tone(SN, 0.93)), pz: p => { p.rect(0, 0, p.w, p.h, SN); p.rect(0, 0, p.w, 1, 0xe8a892); p.px(1, 1, 0x5c2e26); p.px(p.w - 2, 1, 0x5c2e26); } };
    const ear: Paints = { all: speckle(SKD, [[SP, 0.15]]), ny: speckle(0xc07c6c) };
    const body = new Shape(S).box(0.8, 0.55, 1.05, 0, 0.55, 0, { all: spotted, ny: base }).build();
    const head = new Shape(S)
      .box(0.5, 0.44, 0.4, 0, 0.06, 0.2, { all: spotted, pz: face })
      .box(0.3, 0.2, 0.1, 0, -0.02, 0.44, snout)
      .box(0.16, 0.05, 0.18, -0.17, 0.3, 0.33, ear).box(0.16, 0.05, 0.18, 0.17, 0.3, 0.33, ear)
      .box(0.16, 0.07, 0.04, -0.17, 0.25, 0.44, ear).box(0.16, 0.07, 0.04, 0.17, 0.25, 0.44, ear)
      .build();
    const tc = speckle(SKD);
    const tail = new Shape(S).box(0.06, 0.06, 0.1, 0, 0, -0.05, tc).box(0.06, 0.1, 0.06, 0, 0.06, -0.1, tc).box(0.08, 0.06, 0.06, 0.04, 0.1, -0.07, tc).build();
    const leg = new Shape(S).box(0.2, 0.3, 0.2, 0, -0.15, 0, { all: bands([base, 4], [HOOF, 1]), ny: speckle(HOOF) }).build();
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body, at: [0, 0, 0] }, { name: 'head', geo: head, at: [0, 0.62, 0.5] }, { name: 'tail', geo: tail, at: [0, 0.7, -0.53] },
        ...[[-0.22, 0.32], [0.22, 0.32], [-0.22, -0.32], [0.22, -0.32]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.3, z] })),
      ],
    };
  },
  cow() {
    const S = new Skin(128, 33);
    const F = 0xc8965c, FL = 0xd8aa70, FD = 0xa97a46, FDD = 0x7e5530, CR = 0xf3e9d4, CRD = 0xdfd0b4, HOOF = 0x3a2a20;
    const fawn = speckle(F, [[FL, 0.05], [FD, 0.05]]);
    const patchy: Paint = p => { fawn(p); blobs(p, Math.max(1, Math.round(p.w * p.h / 160)), 3, 5.5, CR, CRD); };
    const face: Paint = both(fawn, p => {
      p.rect(0, 0, p.w, 2, FD);
      p.rect((p.w >> 1) - 1, 1, 2, 4, CR); p.px((p.w >> 1) - 1, 5, CRD); // white blaze
      p.px(1, 2, FDD); p.px(p.w - 2, 2, FDD);
    }, eyesAt(1, -2, 3, 0x1c1410, 0x3a2a1e));
    const MZ = 0xe6c3ad;
    const muzzle: Paints = { all: speckle(tone(MZ, 0.94)), pz: p => {
      p.rect(0, 0, p.w, p.h, MZ); p.rect(0, 0, p.w, 1, 0xefd4c2);
      p.px(1, 1, 0x6b4438); p.px(p.w - 2, 1, 0x6b4438); p.rect(2, p.h - 1, p.w - 4, 1, 0xb88a78);
    } };
    const horn: Paints = { all: speckle(CR, [[CRD, 0.3]]) };
    const tip: Paints = { all: bands([0xb8a888, 1], [CRD, 1]) };
    const ear: Paints = { all: speckle(FD), pz: speckle(0xe8b0a0) };
    const body = new Shape(S)
      .box(0.9, 0.75, 1.25, 0, 0.95, 0, { all: patchy, ny: speckle(CR, [[CRD, 0.2]]) })
      .box(0.26, 0.12, 0.24, 0, 0.52, -0.28, speckle(0xe8aea0, [[0xd89a8c, 0.2]]))
      .build();
    const head = new Shape(S)
      .box(0.5, 0.5, 0.42, 0, 0, 0.2, { all: fawn, pz: face, py: both(fawn, p => p.rect((p.w >> 1) - 1, p.h - 2, 2, 2, CR)) })
      .box(0.42, 0.22, 0.12, 0, -0.15, 0.46, muzzle)
      .box(0.1, 0.08, 0.08, -0.24, 0.28, 0.16, horn).box(0.1, 0.08, 0.08, 0.24, 0.28, 0.16, horn)
      .box(0.07, 0.1, 0.07, -0.3, 0.34, 0.16, tip).box(0.07, 0.1, 0.07, 0.3, 0.34, 0.16, tip)
      .box(0.16, 0.07, 0.08, -0.33, 0.14, 0.14, ear).box(0.16, 0.07, 0.08, 0.33, 0.14, 0.14, ear)
      .build();
    const tail = new Shape(S).box(0.07, 0.48, 0.07, 0, -0.24, 0, fawn).box(0.12, 0.13, 0.12, 0, -0.52, 0, speckle(0x5a3e28, [[0x6e4c30, 0.3]])).build();
    const leg = new Shape(S).box(0.22, 0.58, 0.22, 0, -0.29, 0, { all: bands([fawn, 5], [speckle(CR, [[CRD, 0.2]]), 3], [HOOF, 1]), ny: speckle(HOOF) }).build();
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body, at: [0, 0, 0] }, { name: 'head', geo: head, at: [0, 1.22, 0.62] }, { name: 'tail', geo: tail, at: [0, 1.28, -0.63], rot: [0.12, 0, 0] },
        ...[[-0.27, 0.4], [0.27, 0.4], [-0.27, -0.4], [0.27, -0.4]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.58, z] })),
      ],
    };
  },
  chicken() {
    const S = new Skin(128, 44);
    const R = 0xb9642f, RL = 0xd4853f, RD = 0x8c4823, RDD = 0x6c3518, BR = 0xe2a65c, BRL = 0xf0c07a;
    const feathers = (c: number, l: number, d: number): Paint => p => {
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        let k = c; const r = p.rnd();
        if ((y & 1) && (x + (y >> 1)) % 3 === 0) k = d; // scalloped feather edges
        if (r < 0.1) k = l;
        p.px(x, y, k);
      }
    };
    const back = feathers(R, RL, RD), breast = feathers(BR, BRL, tone(BR, 0.86)), headF = feathers(RL, tone(RL, 1.1), R);
    const wing: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y % 3 === 2 ? RDD : x > p.w * 0.7 ? tone(RD, 0.85) : RD); };
    const tailP: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y === 0 ? 0x4c3b30 : x % 2 ? 0x2c5a56 : 0x352a24); };
    // eyes on the sides of the head, near the front
    const sideEye = (front: 'left' | 'right'): Paint => both(headF, p => { const x = front === 'left' ? 1 : p.w - 3; p.px(x, 2, 0xfff4d8); p.px(x + 1, 2, 0x161012); p.px(x, 3, 0x161012); p.px(x + 1, 3, 0x161012); });
    const RED = 0xd8343c;
    const body = new Shape(S, 24)
      .box(0.4, 0.38, 0.5, 0, 0.42, 0, { all: back, pz: breast, ny: speckle(tone(BR, 0.8)) })
      .box(0.05, 0.24, 0.34, -0.225, 0.44, -0.03, wing).box(0.05, 0.24, 0.34, 0.225, 0.44, -0.03, wing)
      .box(0.22, 0.28, 0.08, 0, 0.64, -0.26, tailP).box(0.12, 0.12, 0.07, 0, 0.82, -0.29, tailP)
      .build();
    const head = new Shape(S, 24)
      .box(0.26, 0.28, 0.24, 0, 0.14, 0.04, { all: headF, px: sideEye('left'), nx: sideEye('right') })
      .box(0.1, 0.08, 0.12, 0, 0.13, 0.2, { all: speckle(0xf1b531, [[0xf8cc58, 0.2]]), ny: speckle(0xc88a1c) })
      .box(0.05, 0.12, 0.18, 0, 0.33, 0.05, bands([0xec5a5a, 1], [speckle(RED, [[0xb82a32, 0.2]]), 1]))
      .box(0.06, 0.1, 0.05, 0, 0.03, 0.18, speckle(0xc82a34, [[0xe04a4a, 0.2]]))
      .build();
    const Y = 0xe5a42a;
    const leg = new Shape(S, 24).box(0.05, 0.22, 0.05, 0, -0.11, 0, speckle(Y)).box(0.1, 0.03, 0.14, 0, -0.225, 0.03, speckle(tone(Y, 0.88))).build();
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body, at: [0, 0, 0] }, { name: 'head', geo: head, at: [0, 0.58, 0.18] },
        { name: 'leg0', geo: leg, at: [-0.09, 0.24, 0] }, { name: 'leg1', geo: leg, at: [0.09, 0.24, 0] },
      ],
    };
  },
  gloomling() {
    const S = new Skin(128, 55);
    const P = 0x5b2e92, PL = 0x7a4ab8, PD = 0x3f1d6a, PDD = 0x2b1150, BUB = 0x9468d0, SHINE = 0xe6d6ff;
    const goo: Paint = p => {
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const t = y / Math.max(1, p.h - 1), r = p.rnd();
        let c = t < 0.22 ? PL : t < 0.72 ? P : PD;
        if (r < 0.04) c = BUB; else if (r < 0.06) c = PDD;
        p.px(x, y, c);
      }
      // goo gathering at the bottom edge
      for (let x = 0; x < p.w; x++) { p.px(x, p.h - 1, PDD); if (p.rnd() < 0.35) p.px(x, p.h - 2, PDD); }
    };
    const top: Paint = both(speckle(PL, [[BUB, 0.12]]), p => { p.rect(2, p.h - 4, 2, 1, SHINE); p.px(2, p.h - 3, SHINE); p.px(5, p.h - 4, 0xc0a4f0); });
    const front: Paint = both(goo, p => {
      const m = p.w >> 1, y = p.h - 4;
      p.rect(m - 1, y, 3, 1, PDD); p.px(m - 2, y - 1, PDD); p.px(m + 2, y - 1, PDD); // a little grin
      p.px(m + 1, y + 1, 0xf4eeff); // and one tiny tooth
      p.px(2, 2, SHINE); p.px(3, 2, 0xb898ee); // a glossy glint
    });
    const eye: Paints = { all: speckle(PDD), pz: p => {
      p.rect(0, 0, p.w, p.h, 0xffe25a); p.rect(0, p.h - 1, p.w, 1, 0xf0b830);
      for (const [x, y] of [[0, 0], [p.w - 1, 0], [0, p.h - 1], [p.w - 1, p.h - 1]]) p.px(x, y, P);
      p.rect(p.w >> 1, 1, 1, 2, 0x28123a); p.px((p.w >> 1) - 1, 1, 0xffffff);
    } };
    const geo = new Shape(S)
      .box(0.8, 0.7, 0.8, 0, 0.35, 0, { all: goo, pz: front, py: top, ny: speckle(PDD, [[PD, 0.3]]) })
      .box(0.6, 0.16, 0.6, 0, 0.76, 0, { all: speckle(PL, [[BUB, 0.15], [SHINE, 0.04]]), py: top })
      .box(0.22, 0.24, 0.03, -0.18, 0.43, 0.41, eye, 0.8).box(0.22, 0.24, 0.03, 0.18, 0.43, 0.41, eye, 0.8)
      .build();
    return { tex: S.tex, parts: [{ name: 'body', geo, at: [0, 0, 0] }] };
  },
  mudlump() {
    const S = new Skin(128, 66);
    const M = 0x6b4a2e, ML = 0x85603b, MD = 0x51361f, MDD = 0x3b2614, MOSS = 0x5f7d35, MOSSL = 0x7c9b45, WET = 0xa07e56;
    const mud: Paint = p => {
      speckle(M, [[ML, 0.07], [MD, 0.07], [WET, 0.02]])(p);
      blobs(p, Math.max(1, Math.round(p.w * p.h / 140)), 1.2, 2.6, MD); // darker lumps
      // wet streaks running down from the top
      for (let i = 0; i < p.w / 4; i++) { const x = Math.floor(p.rnd() * p.w), n = 2 + Math.floor(p.rnd() * 4); for (let y = 0; y < n; y++) p.px(x, y, y === n - 1 ? MDD : ML); }
      for (let x = 0; x < p.w; x++) if (p.rnd() < 0.45) p.px(x, 0, MOSS); // moss creeping over the top edge
    };
    const mossy: Paint = p => { speckle(M, [[ML, 0.08], [MD, 0.08]])(p); blobs(p, Math.max(1, Math.round(p.w * p.h / 40)), 1.2, 3, MOSS, MOSSL); };
    const dark = speckle(MD, [[MDD, 0.15], [M, 0.1]]);
    const face: Paint = both(mud, p => {
      for (let x = 1; x < p.w - 1; x++) if (x !== p.w >> 1) p.px(x, 2, MDD); // heavy brow
      const y = p.h - 2; // a crooked grin
      p.rect(2, y, p.w - 4, 1, MDD); p.px(2, y - 1, MDD); p.px(p.w - 3, y - 1, MDD); p.px(4, y, ML); p.px(p.w - 5, y, ML);
    });
    const eye = (w: number, h: number): Paints => ({ all: speckle(MDD), pz: p => { p.rect(0, 0, p.w, p.h, 0xa8f060); p.px(0, 0, 0xeaffc0); if (w + h > 0.25) p.px(p.w - 1, p.h - 1, 0x78d040); } });
    const drip = speckle(MDD, [[MD, 0.3]]);
    const body = new Shape(S)
      .box(0.74, 0.84, 0.5, 0, 0.42, 0, { all: mud, py: mossy, ny: dark })
      .box(0.24, 0.16, 0.34, -0.27, 0.86, 0, { all: mud, py: mossy }).box(0.24, 0.16, 0.34, 0.27, 0.86, 0, { all: mud, py: mossy })
      .box(0.5, 0.36, 0.08, 0.04, 0.3, 0.28, { all: dark, py: mud })
      .box(0.36, 0.3, 0.12, -0.1, 0.56, -0.3, { all: mud, py: mossy })
      .box(0.06, 0.14, 0.06, -0.22, -0.05, 0.2, drip).box(0.05, 0.1, 0.05, 0.18, -0.03, 0.22, drip).box(0.06, 0.12, 0.06, 0.3, 0.02, -0.2, drip)
      .build();
    const head = new Shape(S)
      .box(0.58, 0.5, 0.5, 0, 0.25, 0.04, { all: mud, pz: face, py: mossy })
      .box(0.28, 0.2, 0.28, 0.14, 0.56, 0, { all: mud, py: mossy })
      .box(0.3, 0.05, 0.3, -0.1, 0.52, -0.05, speckle(MOSS, [[MOSSL, 0.3]]))
      .box(0.12, 0.12, 0.03, -0.13, 0.3, 0.3, eye(0.12, 0.12), 0.8).box(0.14, 0.1, 0.03, 0.14, 0.28, 0.3, eye(0.14, 0.1), 0.8)
      .box(0.06, 0.12, 0.06, 0.1, -0.03, 0.25, drip)
      .build();
    const arm = new Shape(S)
      .box(0.2, 0.66, 0.2, 0, -0.33, 0, { all: mud, py: mossy })
      .box(0.25, 0.18, 0.25, 0, -0.7, 0, dark)
      .box(0.05, 0.1, 0.05, 0.05, -0.84, 0.03, drip)
      .build();
    const leg = new Shape(S).box(0.25, 0.62, 0.27, 0, -0.31, 0, { all: both(mud, p => p.rect(0, p.h - 2, p.w, 2, MD)), ny: dark }).box(0.29, 0.1, 0.34, 0, -0.57, 0.04, dark).build();
    return {
      tex: S.tex,
      parts: [
        // hunched forward from the hips; head and arms ride on the body
        { name: 'body', geo: body, at: [0, 0.6, 0], rot: [0.22, 0, 0] },
        { name: 'head', geo: head, at: [0, 0.84, 0.06], parent: 'body' },
        { name: 'armL', geo: arm, at: [-0.47, 0.74, 0.04], rot: [-1.15, 0, 0], parent: 'body' },
        { name: 'armR', geo: arm, at: [0.47, 0.74, 0.04], rot: [-1.15, 0, 0], parent: 'body' },
        { name: 'leg0', geo: leg, at: [-0.2, 0.62, 0] }, { name: 'leg1', geo: leg, at: [0.2, 0.62, 0] },
      ],
    };
  },
  /** The Glimmer Realm's creature: a little floating crystal fox with big starry eyes. */
  twinkit() {
    const S = new Skin(128, 88);
    const F = 0xd8ccf4, FL = 0xf0eaff, FD = 0xb4a6e0, FDD = 0x8c7cc4, CR = 0x7ae4f0, CRL = 0xc8f8ff, CRD = 0x3ab0cc;
    const fur: Paint = p => {
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const r = p.rnd(); let c = F;
        if (r < 0.12) c = FL; else if (r < 0.2) c = FD;
        if ((x + y * 3) % 7 === 0) c = FDD; // faint facets
        p.px(x, y, c);
      }
    };
    const crystal: Paint = p => {
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, x === 0 || y === 0 ? CRL : (x + y) % 3 === 0 ? CRD : CR);
    };
    const belly = speckle(FL, [[F, 0.15]]);
    const face: Paint = both(fur, p => {
      // big starry eyes and a tiny smile
      for (const ex of [1, p.w - 3]) { p.rect(ex, 2, 2, 2, 0x26205a); p.px(ex, 2, 0xffffff); p.px(ex + 1, 3, 0x7ae4f0); }
      const m = p.w >> 1; p.px(m - 1, p.h - 2, FDD); p.px(m, p.h - 1, FDD); p.px(m + 1, p.h - 2, FDD);
      p.px(1, p.h - 2, 0xf0a8d8); p.px(p.w - 2, p.h - 2, 0xf0a8d8);
    });
    const body = new Shape(S, 24)
      .box(0.42, 0.34, 0.6, 0, 0.42, 0, { all: fur, ny: belly })
      .box(0.08, 0.16, 0.08, 0, 0.66, 0.1, crystal, 0.6).box(0.06, 0.12, 0.06, 0, 0.64, -0.08, crystal, 0.6)
      .build();
    const head = new Shape(S, 24)
      .box(0.4, 0.34, 0.34, 0, 0.12, 0.12, { all: fur, pz: face })
      .box(0.16, 0.1, 0.1, 0, 0.04, 0.33, { all: belly, pz: both(belly, p => p.rect((p.w >> 1) - 1, 0, 2, 1, 0x4a3a7a)) })
      .box(0.1, 0.18, 0.06, -0.13, 0.37, 0.08, crystal, 0.6).box(0.1, 0.18, 0.06, 0.13, 0.37, 0.08, crystal, 0.6)
      .build();
    const tail = new Shape(S, 24).box(0.14, 0.14, 0.3, 0, 0.05, -0.15, fur).box(0.12, 0.12, 0.16, 0, 0.1, -0.36, crystal, 0.7).build();
    const leg = new Shape(S, 24).box(0.1, 0.22, 0.1, 0, -0.11, 0, { all: fur, ny: speckle(FDD) }).build();
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body, at: [0, 0, 0] }, { name: 'head', geo: head, at: [0, 0.58, 0.3] }, { name: 'tail', geo: tail, at: [0, 0.5, -0.3] },
        ...[[-0.13, 0.2], [0.13, 0.2], [-0.13, -0.2], [0.13, -0.2]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.27, z] })),
      ],
    };
  },
  /** The Underglow's creature: a round, slow beetle with a glowing lantern belly and glowing feelers. */
  lanternbug() {
    const S = new Skin(128, 99);
    const SH = 0x3a5a8a, SHL = 0x5a7cb0, SHD = 0x26406a, SPOT = 0x9ad8ff, BODY = 0x3a2e3e, BODYL = 0x54465a, GLOW = 0xffd060, GLOWL = 0xfff2b0;
    const shell: Paint = p => {
      speckle(SH, [[SHL, 0.08], [SHD, 0.08]])(p);
      blobs(p, Math.max(1, Math.round(p.w * p.h / 90)), 1, 1.8, SPOT);
      for (let y = 0; y < p.h; y++) p.px(p.w >> 1, y, SHD); // the line between the wing cases
    };
    const dark = speckle(BODY, [[BODYL, 0.15]]);
    const lantern: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x + y) % 4 === 0 ? GLOWL : GLOW); };
    const face: Paint = both(dark, p => {
      for (const ex of [1, p.w - 3]) { p.rect(ex, 1, 2, 2, 0xeef6ff); p.px(ex + (ex > 2 ? 0 : 1), 2, 0x141020); }
      const m = p.w >> 1; p.px(m - 1, p.h - 2, 0xf0b0c0); p.px(m, p.h - 2, 0xf0b0c0);
    });
    const body = new Shape(S, 20)
      .box(0.7, 0.36, 0.8, 0, 0.42, 0, { all: shell, ny: dark })
      .box(0.5, 0.18, 0.6, 0, 0.2, 0, lantern, 0.9) // the glowing belly
      .box(0.56, 0.1, 0.66, 0, 0.64, -0.02, { all: shell })
      .build();
    const head = new Shape(S, 20)
      .box(0.4, 0.3, 0.24, 0, 0.0, 0.12, { all: dark, pz: face })
      .box(0.04, 0.26, 0.04, -0.1, 0.26, 0.16, dark).box(0.04, 0.26, 0.04, 0.1, 0.26, 0.16, dark)
      .box(0.1, 0.1, 0.1, -0.12, 0.42, 0.18, lantern, 0.9).box(0.1, 0.1, 0.1, 0.12, 0.42, 0.18, lantern, 0.9)
      .build();
    const leg = new Shape(S, 20).box(0.08, 0.22, 0.08, 0, -0.11, 0, dark).build();
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body, at: [0, 0, 0] }, { name: 'head', geo: head, at: [0, 0.42, 0.42] },
        ...[[-0.3, 0.22], [0.3, 0.22], [-0.3, -0.22], [0.3, -0.22]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.22, z] })),
      ],
    };
  },
};
const kits = new Map<MobKind, Kit>();

/** Kinds whose every creature can look different (village folk): a kit per look, shared by everyone with
 *  that look and dropped (texture and all) once nobody uses it and there are many. */
export const LOOK_KITS: Partial<Record<MobKind, (look: number) => Kit>> = {};
const lookKits = new Map<string, { kit: Kit; users: number }>();
function lookKit(kind: MobKind, look: number, add: number): Kit | null {
  const make = LOOK_KITS[kind];
  if (!make) return null;
  const key = `${kind}:${look}`;
  let e = lookKits.get(key);
  if (!e) {
    if (add <= 0) return null;
    // forget unused looks once there are plenty
    if (lookKits.size >= 24) for (const [k, o] of lookKits) if (o.users <= 0) { o.kit.tex.dispose(); for (const p of o.kit.parts) p.geo.dispose(); lookKits.delete(k); if (lookKits.size < 16) break; }
    e = { kit: make(look), users: 0 };
    lookKits.set(key, e);
  }
  e.users += add;
  return e.kit;
}
/** Forget the built kits of these kinds (and every look of them), so they're painted afresh: the dev
 *  face-style switch (folklooks.ts setFaceStyle). Creatures already out keep theirs until `Entities.refreshLooks`. */
export function forgetKits(kinds: MobKind[]) {
  for (const k of kinds) kits.delete(k);
  for (const [key, e] of lookKits) if (kinds.includes(key.split(':')[0] as MobKind)) { e.kit.tex.dispose(); for (const p of e.kit.parts) p.geo.dispose(); lookKits.delete(key); }
}
function build(kind: MobKind, look?: number): { group: THREE.Group; mats: Mob['mats']; legs: THREE.Object3D[]; parts: MobParts } {
  let kit = look !== undefined ? lookKit(kind, look, 1) : null;
  if (!kit) kit = kits.get(kind) ?? null;
  if (!kit) { kit = KITS[kind]!(); kits.set(kind, kit); }
  const group = new THREE.Group(), g = new THREE.Group(); // g faces +z
  group.add(g);
  const m = skinMaterial(kit.tex);
  const by: Record<string, THREE.Object3D> = {};
  for (const p of kit.parts) {
    const mesh = new THREE.Mesh(p.geo, m);
    mesh.name = p.name;
    mesh.position.fromArray(p.at);
    if (p.rot) mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
    (p.parent ? by[p.parent] : g).add(mesh);
    by[p.name] = mesh;
  }
  if (by.shorn) by.shorn.visible = false;
  const legs = [0, 1, 2, 3].map(i => by['leg' + i]).filter(Boolean);
  const arms = [by.armL, by.armR].filter(Boolean);
  return {
    group, legs, mats: [{ m, c: new THREE.Color(1, 1, 1) }],
    parts: { model: g, body: by.body, head: by.head, tail: by.tail, arms, headZ: by.head ? by.head.position.z : 0, shorn: by.shorn },
  };
}

/** Animations for kinds made elsewhere (villagers.ts). */
export const EXTRA_ANIM: Partial<Record<MobKind, (m: Mob, sp: number, t: number) => void>> = {};
/** Extra numbers a kind adds after the 10 in the host's mob list (horses.ts: indexes 10-12), and reading them on guests. */
export const MOB_SYNC: Partial<Record<MobKind, { pack(m: Mob): number[]; unpack(m: Mob, extra: number[]): void }>> = {};
/** One creature's row in the host's mob list (see `Entities.mobList`): always 15 numbers, so the look stays at 13
 *  (older guests read only the first 14) and 14 is 1 while it's climbing a ladder. */
export function mobRow(m: Mob, r: (v: number) => number = v => Math.round(v * 100) / 100): number[] {
  const extra = (MOB_SYNC[m.kind]?.pack(m) ?? []).slice(0, 3);
  while (extra.length < 3) extra.push(0);
  return [m.id, MOB_KINDS.indexOf(m.kind), r(m.body.x), r(m.body.y), r(m.body.z), r(m.yaw), r(m.fade), m.shorn ? 1 : 0, ...farmBits(m), ...extra, m.look ?? 0, m.climbing ? 1 : 0];
}
/** Small motions that make them feel alive: a few sines each, from values the update already has. */
function animate(m: Mob, sp: number, t: number) {
  const P = m.parts;
  if (!P) return;
  const extra = EXTRA_ANIM[m.kind];
  if (extra) { extra(m, sp, t); return; }
  const mv = Math.min(1, sp), still = 1 - mv, ph = t + m.id * 1.7;
  const head = P.head, tail = P.tail;
  switch (m.kind) {
    case 'sheep': case 'cow': {
      // graze now and then while standing, nod while walking
      const graze = Math.max(0, Math.sin(ph * 0.35) - 0.55) * 2.2 * still;
      head!.rotation.x = graze * 0.8 + Math.sin(m.walk * 2) * 0.06 * mv;
      head!.rotation.y = Math.sin(ph * 0.6) * 0.2 * still * (1 - Math.min(1, graze));
      tail!.rotation.z = m.kind === 'cow' ? Math.sin(ph * 2) * 0.3 : Math.sin(ph * 7) * 0.25;
      break;
    }
    case 'pig':
      head!.rotation.y = Math.sin(ph * 0.7) * 0.3 * still;
      head!.rotation.x = Math.sin(m.walk * 2) * 0.05 * mv + Math.max(0, Math.sin(ph * 0.5) - 0.7) * 1.4 * still; // a sniff at the ground
      tail!.rotation.z = Math.sin(ph * 9) * 0.5;
      break;
    case 'chicken':
      // quick pecks while standing, the head bobbing back and forth while walking
      head!.rotation.x = Math.pow(Math.max(0, Math.sin(ph * 1.3)), 8) * 1.2 * still;
      head!.position.z = P.headZ + Math.sin(m.walk * 2) * 0.035 * mv;
      break;
    case 'gloomling': {
      const w = Math.sin(ph * 5) * 0.045;
      P.model.scale.set(1 + w, 1 - w, 1 + w);
      return;
    }
    case 'twinkit':
      // floats a little off the ground, bobbing, with a happy wag
      P.model.position.y = 0.22 + Math.sin(ph * 2.4) * 0.07;
      tail!.rotation.y = Math.sin(ph * 6) * 0.45;
      head!.rotation.z = Math.sin(ph * 1.1) * 0.12 * still;
      return;
    case 'lanternbug':
      // feelers wave, the shell rocks from step to step
      head!.rotation.x = Math.sin(ph * 1.3) * 0.12;
      head!.rotation.y = Math.sin(ph * 0.7) * 0.25 * still;
      P.body!.rotation.z = Math.sin(m.walk * 2) * 0.05 * mv;
      return;
    case 'mudlump': {
      // a slow shamble: arms sway out of step, the body rocks, the head lolls
      const sw = Math.sin(m.walk) * 0.22 * mv, idle = Math.sin(ph * 1.6) * 0.07;
      P.arms[0].rotation.x = -1.15 + sw + idle; P.arms[1].rotation.x = -1.15 - sw - idle * 0.6;
      P.arms[0].rotation.z = -0.06 - idle; P.arms[1].rotation.z = 0.06 - idle;
      P.body!.rotation.z = Math.sin(m.walk) * 0.07 * mv + Math.sin(ph * 0.8) * 0.03;
      head!.rotation.z = Math.sin(ph * 0.9) * 0.12;
      head!.rotation.x = Math.sin(m.walk * 2) * 0.06 * mv;
      return;
    }
  }
  // breathing, and a little bounce in each step
  const b = Math.sin(ph * 2.2) * 0.012;
  P.body!.scale.set(1 + b, 1 + b, 1);
  P.model.position.y = Math.abs(Math.sin(m.walk)) * 0.03 * mv;
}

/** Sheep: show the sheared body (or the woolly one again). */
export function setShorn(m: Mob, on: boolean) {
  m.shorn = on;
  const P = m.parts;
  if (P?.shorn && P.body) { P.shorn.visible = on; P.body.visible = !on; }
}
/** Seconds a sheared sheep takes to grow its wool back (much faster while it grazes on grass). */
export const REGROW = 240;

const HURT = new THREE.Color(0xff3030);
/** Light a creature like the world around it (and flash red when hurt, fade in the sun). */
export function shadeMob(m: Mob, br: number) {
  for (const x of m.mats) {
    x.m.color.copy(x.c).multiplyScalar(br);
    if (m.hurt > 0) x.m.color.lerp(HURT, 0.55);
    if (m.fade > 0) {
      if (!x.m.transparent) { x.m.transparent = true; x.m.blending = THREE.NormalBlending; x.m.needsUpdate = true; }
      x.m.opacity = 1 - m.fade;
    }
  }
}

// ---------------------------------------------------------------- your own arm (first person)
const armKits = new Map<number, { tex: THREE.Texture; geo: THREE.BufferGeometry }>();
/** The arm you see when your hand is empty: a shirt sleeve and a hand, shaded like everything else. */
/** Your own arm, with a sleeve in your colour. */
export function firstPersonArm(shirt = 0x3a7ae0): THREE.Mesh {
  let armKit = armKits.get(shirt);
  if (!armKit) {
    const S = new Skin(64, 77);
    const SK = 0xe8b08a, SKL = 0xf2c29e, SKD = 0xd09670, SH = shirt, SHD = tone(SH, 0.78), SHL = tone(SH, 1.15);
    const skin = speckle(SK, [[SKL, 0.03], [SKD, 0.03]]);
    // the hand runs along -z: on the top face the knuckles are the first rows, on the sides the last columns
    const handTop: Paint = both(skin, p => { for (let x = 1; x < p.w; x += 2) p.px(x, 1, SKD); p.rect(0, 0, p.w, 1, SKL); });
    const handSide = (fistAt: 'left' | 'right'): Paint => both(skin, p => {
      for (let y = 2; y < p.h; y += 2) for (let i = 0; i < 3; i++) p.px(fistAt === 'left' ? i : p.w - 1 - i, y, SKD);
    });
    const fist: Paint = both(skin, p => { for (let x = 2; x < p.w; x += 2) p.rect(x, 1, 1, p.h - 2, SKD); });
    const cloth = speckle(SH, [[tone(SH, 1.06), 0.12], [tone(SH, 0.93), 0.12]]);
    const sleeve: Paint = p => { cloth(p); };
    const sleeveTop: Paint = both(cloth, p => p.rect(0, 2, p.w, 1, SHL));
    const geo = new Shape(S, 64)
        .box(0.12, 0.12, 0.26, 0, 0, -0.08, { all: skin, py: handTop, px: handSide('right'), nx: handSide('left'), nz: fist, ny: handSide('left') })
        .box(0.145, 0.145, 0.04, 0, 0, 0.065, speckle(SHD, [[tone(SHD, 0.92), 0.2]]))
        .box(0.135, 0.135, 0.18, 0, 0, 0.165, { all: sleeve, py: sleeveTop })
        .build();
    armKit = { tex: S.tex, geo };
    armKits.set(shirt, armKit);
  }
  const mat = new THREE.MeshBasicMaterial({ map: armKit.tex, vertexColors: true, fog: false });
  return new THREE.Mesh(armKit.geo, mat);
}

// ---------------------------------------------------------------- dropped item looks
const itemTexCache = new Map<number, THREE.CanvasTexture>();
atlasListeners.push(() => itemTexCache.clear()); // new block detail: block items' pictures are remade
function itemTex(id: number) {
  let t = itemTexCache.get(id);
  if (!t) {
    t = new THREE.CanvasTexture(itemCanvas(id));
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false;
    itemTexCache.set(id, t);
  }
  return t;
}
export function itemMesh(id: number, atlasTex: THREE.Texture): { mesh: THREE.Object3D; mats: THREE.Material[] } {
  if (isBlockItem(id) && ['cube', 'slab', 'cactus', 'bed', 'fence'].includes(block(id).shape)) {
    const g = new THREE.BoxGeometry(1, block(id).shape === 'slab' ? 0.5 : 1, 1);
    const f = faceTiles(id);
    // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 verts each)
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let face = 0; face < 6; face++) {
      const [u0, v0, u1, v1] = tileUV(face === 4 ? f[4] : f[face]);
      for (let k = 0; k < 4; k++) {
        const i = face * 4 + k;
        uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
      }
    }
    // glass is see-through and tinted in the world, so its dropped block is too
    const m = isGlass[id] ? new THREE.MeshBasicMaterial({ map: atlasTex, transparent: true, alphaTest: 0.02, depthWrite: false })
      : new THREE.MeshBasicMaterial({ map: atlasTex, alphaTest: 0.5 });
    const mesh = new THREE.Mesh(g, m);
    mesh.scale.setScalar(0.28);
    return { mesh, mats: [m] };
  }
  const m = new THREE.MeshBasicMaterial({ map: itemTex(id), alphaTest: 0.5, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), m);
  return { mesh, mats: [m] };
}

// ---------------------------------------------------------------- the manager
export class Entities {
  mobs: Mob[] = [];
  drops: Drop[] = [];
  spawnTimer = 0;
  /** Which world this is (realms.ts): the realms have their own creatures and no night ones. */
  realm = 0;
  /** Guests: creatures are puppets moved by the host. */
  puppet = false;
  /** farming.ts: where a passive creature wants to go (food, a mate, a parent); sets m.dir and returns a speed factor, or -1. */
  steer?: (m: Mob, p: Target) => number;
  constructor(public world: World, public scene: THREE.Scene, public atlasTex: THREE.Texture) {}

  spawnMob(kind: MobKind, x: number, y: number, z: number, id?: number, look?: number): Mob {
    const d = MOBS[kind];
    if (!LOOK_KITS[kind]) look = undefined;
    const { group, mats, legs, parts } = build(kind, look);
    const mob: Mob = {
      kind, yaw: Math.random() * Math.PI * 2, hp: d.hp, group, mats, legs, parts, walk: 0, timer: 0, dir: 0, moving: false, flee: 0, hurt: 0, attackCd: 0, fade: 0, dead: false, id: id ?? nextMobId++,
      body: { x, y, z, vx: 0, vy: 0, vz: 0, w: d.w, h: d.h, onGround: false, hitWall: false }, look,
    };
    this.scene.add(group);
    this.mobs.push(mob);
    return mob;
  }
  /** Dev: give these kinds' creatures freshly built models (after `forgetKits`), keeping everything else about them. */
  refreshLooks(kinds: MobKind[]) {
    for (const m of this.mobs) {
      if (m.dead || !kinds.includes(m.kind)) continue;
      const fresh = build(m.kind, m.look);
      for (const c of [...m.group.children]) m.group.remove(c);
      for (const c of [...fresh.group.children]) m.group.add(c);
      m.mats = fresh.mats; m.legs = fresh.legs; m.parts = fresh.parts;
    }
  }
  removeMob(m: Mob) {
    if (!m.dead && m.look !== undefined) lookKit(m.kind, m.look, -1);
    m.dead = true;
    this.scene.remove(m.group);
    for (const x of m.mats) x.m.dispose();
  }

  drop(id: number, n: number, x: number, y: number, z: number, d?: number, vel?: [number, number, number], delay = 0.4) {
    if (!id || n <= 0) return;
    // join a nearby pile of the same thing
    for (const o of this.drops) {
      if (o.id === id && !itemDef(id).tool && !itemDef(id).armor && !itemDef(id).cloth && Math.abs(o.body.x - x) < 0.8 && Math.abs(o.body.y - y) < 0.8 && Math.abs(o.body.z - z) < 0.8 && o.n + n <= 64) { o.n += n; return; }
    }
    const { mesh, mats } = itemMesh(id, this.atlasTex);
    const r = () => (Math.random() - 0.5) * 2;
    const body: Body = { x, y, z, vx: vel ? vel[0] : r() * 1.2, vy: vel ? vel[1] : 3, vz: vel ? vel[2] : r() * 1.2, w: 0.25, h: 0.25, onGround: false, hitWall: false };
    this.scene.add(mesh);
    this.drops.push({ id, n, d, body, mesh, age: 0, delay, mats });
  }
  removeDrop(o: Drop) {
    this.scene.remove(o.mesh);
    for (const m of o.mats) m.dispose();
    this.drops.splice(this.drops.indexOf(o), 1);
  }
  dropLoot(kind: MobKind, x: number, y: number, z: number, shorn = false) {
    for (const [key, lo, hi] of MOBS[kind].drops) {
      if (shorn && key.startsWith('wool')) continue;
      const n = lo + Math.floor(Math.random() * (hi - lo + 1));
      if (n > 0) this.drop(I[key], n, x, y + 0.5, z);
    }
  }

  /** The creature a ray hits first (and how far away). */
  rayMob(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): { mob: Mob; dist: number } | null {
    let best: { mob: Mob; dist: number } | null = null;
    for (const m of this.mobs) {
      if (m.skipRay) continue;
      const b = m.body, r = b.w / 2;
      const t = rayBox(ox, oy, oz, dx, dy, dz, b.x - r, b.y, b.z - r, b.x + r, b.y + b.h, b.z + r);
      if (t !== null && t <= max && (!best || t < best.dist)) best = { mob: m, dist: t };
    }
    return best;
  }

  update(dt: number, targets: Target[], daylight: number, hostileCap: number,
    onAttack: (dmg: number, from: Mob, target: string) => void, onPickup: (o: Drop) => boolean) {
    const w = this.world, player = targets[0], now = performance.now() / 1000;
    if (this.puppet) this.puppets(dt, daylight, now);
    // creatures call out now and then when you're near
    if (player) for (const m of this.mobs) {
      m.call = (m.call ?? 3 + Math.random() * 15) - dt;
      if (m.call > 0) continue;
      m.call = 8 + Math.random() * 14;
      const dd = Math.hypot(player.x - m.body.x, player.y - m.body.y, player.z - m.body.z);
      if (dd < 18 && !m.dead && m.fade < 0.5) sfx.mobIdle(m.kind, dd);
    }
    // ---- spawning
    this.spawnTimer -= dt;
    if (!this.puppet && this.spawnTimer <= 0) {
      this.spawnTimer = 2.5;
      const passive = this.mobs.filter(m => !MOBS[m.kind].hostile && !m.brain).length;
      const hostile = this.mobs.filter(m => MOBS[m.kind].hostile && !m.brain).length; // (castle raiders don't count)
      if (this.realm) { if (passive < 6) this.trySpawnRealm(player); } else if (passive < 10) this.trySpawnPassive(player);
      if (hostile < hostileCap) this.trySpawnHostile(player, daylight);
    }
    // ---- creatures
    if (!this.puppet) for (const m of this.mobs) {
      if (m.ridden) continue; // horses.ts moves a ridden horse
      if (m.own) { m.own(m, dt, daylight); continue; } // swimmers and boats (sea.ts, boats.ts) move themselves
      const d = MOBS[m.kind], b = m.body;
      const dist0 = Math.hypot(player.x - b.x, player.z - b.z);
      // castle raiders (keep) and fed or born farm animals (farm.keep, put away by farming.ts) aren't dropped here
      if ((dist0 > 72 && !m.keep && !m.farm?.keep) || b.y < -10) { this.removeMob(m); continue; }
      // hostile creatures go after whoever is nearest
      let tgt = player;
      if (d.hostile) for (const t of targets) if (t.alive && Math.hypot(t.x - b.x, t.z - b.z) < Math.hypot(tgt.x - b.x, tgt.z - b.z) || !tgt.alive) tgt = t;
      const dx = tgt.x - b.x, dz = tgt.z - b.z, dist = Math.hypot(dx, dz);
      if (!w.isLoaded(Math.floor(b.x), Math.floor(b.z))) continue;
      m.timer -= dt; m.hurt = Math.max(0, m.hurt - dt); m.attackCd -= dt; m.flee -= dt;
      let speed = 0;
      if (d.hostile && !m.brain) { // (raiders have their own mind: castle.ts)
        // morning sun makes them fade away
        if (daylight > 0.75 && w.skyAt(Math.floor(b.x), Math.floor(b.y + b.h), Math.floor(b.z))) m.fade += dt * 0.5;
        if (m.fade >= 1) { this.removeMob(m); continue; }
        if (tgt.alive && dist < 18 && Math.abs(tgt.y - b.y) < 8) {
          m.dir = Math.atan2(dx, dz); m.moving = true;
          speed = d.speed;
          if (m.kind === 'gloomling') {
            // hops toward you
            if (b.onGround && m.timer <= 0) { b.vy = 6.5; m.timer = 0.9; }
            if (b.onGround) speed = 0;
          }
          if (dist < d.w / 2 + 0.75 && Math.abs(tgt.y - b.y) < 1.6 && m.attackCd <= 0) {
            m.attackCd = 1.1;
            onAttack(m.kind === 'mudlump' ? 3 : 2, m, tgt.id);
          }
        } else if (m.timer <= 0) { m.timer = 2 + Math.random() * 4; m.moving = Math.random() < 0.5; m.dir = Math.random() * Math.PI * 2; }
        if (!m.moving && dist >= 18) speed = 0;
        else if (speed === 0 && m.moving && m.kind !== 'gloomling') speed = d.speed * 0.5;
      } else if (m.brain) {
        speed = m.brain(m, dt, targets);
        m.moving = speed > 0;
      } else {
        // farming.ts: follow you while you hold their food, find a mate, babies keep near a parent
        const pull = this.steer && !m.horse && m.kind !== 'horse' ? this.steer(m, player) : -1; // horses have their own mind (horses.ts)
        if (m.flee > 0) { speed = d.speed * 2; m.moving = true; }
        else if (pull >= 0) { m.moving = pull > 0; speed = d.speed * pull; }
        else {
          if (m.timer <= 0) { m.timer = 2 + Math.random() * 5; m.moving = Math.random() < 0.45; m.dir = Math.random() * Math.PI * 2; }
          speed = m.moving ? d.speed * 0.6 : 0;
        }
      }
      // turn smoothly toward where it's going
      let dy = m.dir - m.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      m.yaw += dy * Math.min(1, dt * 6);
      const inWater = isWaterish(w.get(Math.floor(b.x), Math.floor(b.y + 0.3), Math.floor(b.z)));
      const k = b.onGround ? 1 : 0.3;
      const tx = Math.sin(m.dir) * speed, tz = Math.cos(m.dir) * speed;
      b.vx += (tx - b.vx) * Math.min(1, dt * 8 * k);
      b.vz += (tz - b.vz) * Math.min(1, dt * 8 * k);
      // ladders (folk): hang on, and climb toward where the mind wants to be (never past it)
      // (going up, the ladder under its feet still counts, so it climbs right up level with the top)
      const lad = !!m.climbs && !inWater && (inLadder(w, b) || (m.climbY !== undefined && m.climbY > b.y && w.get(Math.floor(b.x), Math.floor(b.y - 0.2), Math.floor(b.z)) === B.ladder));
      if (lad) {
        if (m.climbY !== undefined) { const dh = m.climbY - b.y, v = Math.min(CLIMB, Math.max(Math.abs(dh) * 6, 0.8)); b.vy = Math.abs(dh) < 0.02 ? 0 : Math.sign(dh) * Math.min(v, Math.abs(dh) / dt); }
        else if (b.onGround) b.vy -= 26 * dt;
        else b.vy = Math.max(b.vy, 0);
      } else if (inWater) { b.vy = Math.min(b.vy + 20 * dt, 2.2); b.vx *= 0.8; b.vz *= 0.8; }
      else b.vy -= 26 * dt;
      b.vy = Math.max(b.vy, -40);
      move(w, b, dt, 0.55);
      m.climbing = lad && !b.onGround;
      if (b.hitWall && b.onGround && speed > 0 && !lad) b.vy = 7.2;
      else if (lad && b.hitWall && speed > 0 && !b.onGround) b.vy = 3; // off the top of a ladder onto the ledge
      // ledges: passive animals don't walk off cliffs on purpose (simple: just let them)
      const sp = m.climbing ? Math.max(Math.hypot(b.vx, b.vz), Math.abs(b.vy)) : Math.hypot(b.vx, b.vz);
      m.walk += sp * dt * 3.2;
      const swing = Math.sin(m.walk) * Math.min(1, sp) * 0.7;
      m.legs.forEach((l, i) => { l.rotation.x = i % 2 === (i < 2 ? 0 : 1) ? swing : -swing; });
      if (m.kind === 'mudlump') { m.legs[0].rotation.x = swing; m.legs[1].rotation.x = -swing; }
      animate(m, sp, now);
      if (m.shorn) this.regrow(m, dt);
      m.group.position.set(b.x, b.y, b.z);
      m.group.rotation.y = m.yaw;
      if (m.kind === 'gloomling') m.group.scale.set(1 + (b.onGround ? 0.1 : -0.05), b.onGround ? 0.85 : 1.1, 1 + (b.onGround ? 0.1 : -0.05));
      // light it like the world around it
      const [sky, bl] = lightAt(w, b.x, b.y + b.h * 0.6, b.z);
      shadeMob(m, Math.max(0.12, Math.max(sky * (0.2 + 0.8 * daylight), bl)));
    }
    this.mobs = this.mobs.filter(m => !m.dead);

    // ---- dropped items
    for (const o of [...this.drops]) {
      o.age += dt; o.delay -= dt;
      const b = o.body;
      if (o.age > 300 || b.y < -10) { this.removeDrop(o); continue; }
      const inWater = isWaterish(w.get(Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)));
      b.vy = inWater ? Math.min(b.vy + 12 * dt, 1) : b.vy - 18 * dt;
      if (b.onGround) { b.vx *= 0.85; b.vz *= 0.85; }
      move(w, b, dt);
      // pull toward the player when close, then pick up
      const px = player.x - b.x, py = player.y + 0.8 - b.y, pz = player.z - b.z;
      const pd = Math.hypot(px, py, pz);
      if (player.alive && o.delay <= 0 && pd < 2.2) {
        if (pd < 0.9) { if (onPickup(o)) { this.removeDrop(o); continue; } }
        else { b.vx = px / pd * 5; b.vz = pz / pd * 5; b.vy = py / pd * 5; }
      }
      o.mesh.position.set(b.x, b.y + 0.18 + Math.sin(o.age * 2.5) * 0.06, b.z);
      o.mesh.rotation.y = o.age * 1.6;
      const [sky, bl] = lightAt(w, b.x, b.y + 0.3, b.z);
      const br = Math.max(0.15, Math.max(sky * (0.2 + 0.8 * daylight), bl));
      for (const m of o.mats) (m as THREE.MeshBasicMaterial).color.setScalar(br);
    }
  }

  /** A sheared sheep grows its wool back: slowly anywhere, three times as fast standing on grass, where
   *  it now and then eats the grass under it (that block turns to dirt). Host / single player only. */
  private regrow(m: Mob, dt: number) {
    const b = m.body, w = this.world;
    const x = Math.floor(b.x), y = Math.floor(b.y - 0.05), z = Math.floor(b.z);
    const grass = b.onGround && w.get(x, y, z) === B.grass;
    m.regrow = (m.regrow ?? REGROW) - dt * (grass ? 3 : 1);
    if (grass && Math.hypot(b.vx, b.vz) < 0.3 && Math.random() < dt / 25) {
      w.set(x, y, z, B.dirt);
      m.regrow -= 30;
    }
    if (m.regrow <= 0) { setShorn(m, false); m.regrow = undefined; }
  }

  /** Guests: glide each creature to where the host says it is. */
  private puppets(dt: number, daylight: number, now: number) {
    const k = Math.min(1, dt * 8);
    for (const m of this.mobs) {
      const b = m.body;
      if (m.tx === undefined || m.ridden) continue;
      const ox = b.x, oy = b.y, oz = b.z;
      b.x += (m.tx - b.x) * k; b.y += (m.ty! - b.y) * k; b.z += (m.tz! - b.z) * k;
      let dy = m.tyaw! - m.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      m.yaw += dy * k;
      // (climbing: the host's 15th number; older hosts send none, so guests just see them glide up)
      const sp = Math.max(Math.hypot(b.x - ox, b.z - oz), m.climbing ? Math.abs(b.y - oy) : 0) / Math.max(dt, 1e-3);
      m.walk += sp * dt * 3.2;
      const swing = Math.sin(m.walk) * Math.min(1, sp) * 0.7;
      m.legs.forEach((l, i) => { l.rotation.x = i % 2 === (i < 2 ? 0 : 1) ? swing : -swing; });
      if (m.kind === 'mudlump') { m.legs[0].rotation.x = swing; m.legs[1].rotation.x = -swing; }
      animate(m, sp, now);
      m.hurt = Math.max(0, m.hurt - dt);
      m.group.position.set(b.x, b.y, b.z);
      m.group.rotation.y = m.yaw;
      const [sky, bl] = lightAt(this.world, b.x, b.y + b.h * 0.6, b.z);
      shadeMob(m, Math.max(0.12, Math.max(sky * (0.2 + 0.8 * daylight), bl)));
    }
  }
  /** Guests: the host's list of creatures (rows as in `mobList`). */
  applyMobs(list: number[][]) {
    const seen = new Set<number>();
    for (const r of list) {
      if (!Array.isArray(r) || r.length < 7 || !r.every(Number.isFinite)) continue;
      const [id, k, x, y, z, yaw, fade, shorn] = r, look = r[13];
      const kind = MOB_KINDS[k];
      if (!kind) continue;
      seen.add(id);
      let m = this.mobs.find(q => q.id === id);
      // a 14th number (newer hosts): village folk's looks
      const lk = LOOK_KITS[kind] && look !== undefined ? look & 0xffff : undefined;
      if (m && m.look !== lk) { this.removeMob(m); this.mobs = this.mobs.filter(q => q !== m); m = undefined; }
      if (!m) { m = this.spawnMob(kind, x, y, z, id, lk); m.yaw = yaw; }
      m.tx = x; m.ty = y; m.tz = z; m.tyaw = yaw; m.fade = fade;
      // an 8th number (newer hosts): 1 = a sheared sheep
      if (!!shorn !== !!m.shorn) setShorn(m, !!shorn);
      applyFarmBits(m, r[8], r[9]); // 9th and 10th (farming.ts): a baby, in love
      MOB_SYNC[kind]?.unpack(m, r.slice(10, 13)); // 11th-13th (horses.ts: seed, flags, trust); older hosts send none
      m.climbing = r[14] === 1; // 15th (newer hosts): on a ladder
    }
    for (const m of [...this.mobs]) if (!seen.has(m.id) && !m.ridden) this.removeMob(m);
    this.mobs = this.mobs.filter(m => !m.dead);
  }
  /** Host: what to send guests. Every row is [id, kind, x, y, z, yaw, fade, shorn, baby, love, x10, x11, x12, look, climbing]:
   *  10-12 are a kind's MOB_SYNC extras (horses: seed, flags, trust), zeros for every other kind so the
   *  village folk's look (LOOK_KITS) is always at 13. Older guests read the first 7, 8 or 10, and only
   *  unpack 10+ for horses. Only creatures within 64 blocks of some player (near: the players' x, z pairs). */
  mobList(near?: number[]): number[][] {
    const r = (v: number) => Math.round(v * 100) / 100;
    const close = (m: Mob) => { if (!near) return true; for (let i = 0; i < near.length; i += 2) if (Math.abs(near[i] - m.body.x) < 64 && Math.abs(near[i + 1] - m.body.z) < 64) return true; return false; };
    return this.mobs.filter(close).map(m => mobRow(m, r));
  }

  private trySpawnPassive(p: { x: number; z: number }) {
    const w = this.world;
    const a = Math.random() * Math.PI * 2, r = 20 + Math.random() * 24;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    const y = w.surface(x, z);
    const g = w.get(x, y, z);
    if (!isGrassy(g)) return;
    if (w.get(x, y + 1, z) !== 0 && !block(w.get(x, y + 1, z)).replaceable) return;
    const kinds: MobKind[] = ['sheep', 'pig', 'cow', 'chicken'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const n = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) this.spawnMob(kind, x + 0.5 + (Math.random() - 0.5), y + 1.05, z + 0.5 + (Math.random() - 0.5));
  }
  /** A Twinkit on a Glimmer island, or a Lanternbug on the Underglow's mossy floor. */
  private trySpawnRealm(p: { x: number; y: number; z: number }) {
    const w = this.world;
    const a = Math.random() * Math.PI * 2, r = 16 + Math.random() * 22;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    const ground = this.realm === 1 ? B.starmoss : B.glowmoss;
    for (let y = Math.min(H - 3, Math.floor(p.y) + 12); y > Math.max(1, Math.floor(p.y) - 16); y--) {
      if (w.get(x, y, z) !== ground) continue;
      if (w.get(x, y + 1, z) !== 0 && !block(w.get(x, y + 1, z)).replaceable) return;
      if (w.get(x, y + 2, z) !== 0) return;
      const n = 1 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) this.spawnMob(this.realm === 1 ? 'twinkit' : 'lanternbug', x + 0.5 + (Math.random() - 0.5) * 0.6, y + 1.05, z + 0.5 + (Math.random() - 0.5) * 0.6);
      return;
    }
  }
  private trySpawnHostile(p: { x: number; y: number; z: number }, daylight: number) {
    const w = this.world;
    const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 18;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    const top = w.surface(x, z);
    // at night on the surface; any time deep in dark caves
    const night = daylight < 0.4;
    const tryY = night && Math.random() < 0.6 ? top + 1 : Math.floor(4 + Math.random() * Math.max(1, top - 8));
    if (tryY <= 1 || tryY >= H - 2) return;
    if (w.get(x, tryY, z) !== 0 || w.get(x, tryY + 1, z) !== 0 || !block(w.get(x, tryY - 1, z)).solid) return;
    if (w.get(x, tryY - 1, z) === B.water) return;
    const [sky, bl] = lightAt(w, x + 0.5, tryY + 0.5, z + 0.5);
    if (bl > 0.25) return;
    if (sky > 0.5 && !night) return;
    if (Math.hypot(x - p.x, z - p.z) < 12) return;
    this.spawnMob(Math.random() < 0.55 ? 'gloomling' : 'mudlump', x + 0.5, tryY + 0.02, z + 0.5);
  }

  clear() {
    for (const m of this.mobs) this.removeMob(m);
    this.mobs = [];
    for (const o of [...this.drops]) this.removeDrop(o);
  }
}
