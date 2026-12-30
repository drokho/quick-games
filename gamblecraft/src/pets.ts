// Pets: GambleCraft's own puppies, kittens and little birds that you make friends with, name and keep.
//
//  - Pupkin (a puppy, kind 'dog'): forests, birch woods and snowy lands. Tame it with Raw Meat or a Bone (Mudlumps drop
//    bones). It guards you: it goes for night monsters that come at you, and they fight back (it never faints: when
//    it's hurt it runs back to you).
//  - Whiskit (a kitten, kind 'cat'): plains and villages. Tame it with `CAT_FOOD` (raw drumsticks until there's fish).
//    It purrs, and some mornings it brings you a little present.
//  - Peeplet (a little bird, kind 'bird'): jungles and cherry groves. Tame it with seeds. It rides on your shoulder,
//    flies after you, and flutters over your head when you fall. Sneak and it hops down (tap it then to make it stay).
//
// Feeding a wild one a few times (2-4, from its seed) makes it yours: hearts, a collar in a random colour (tap it with
// a dye to change it) and a name from a kid-friendly list (a picker pops up; sneak-tap your pet to pick again: no
// free text anywhere). Tamed pets follow their owner, hop to them when they get more than 20 blocks away or go through
// a portal, and an empty-hand tap makes them sit and stay (tap again to follow). Feeding heals them; feeding two tamed
// pets of a kind at full health makes them look for each other, and they have a baby (tamed, same owner) that grows up
// in 10 minutes. Players never hurt pets (no friendly fire), and tamed pets never despawn: they're kept in `save.pets`.
//
// Models are boxes like every creature (entities.ts Shape/Skin), but their fur, faces and eyes are painted on a big
// master canvas and shrunk with smoothing (`master`), so the faces stay soft and cute. Several coats per kind.
//
// Multiplayer: the host runs the pets like the other creatures. A pet's state rides in its mob row's MOB_SYNC numbers
// (indexes 10-12: seed, flags, collar/name/trust), so the row stays 15 numbers. Owners and guests' taps go in small
// 'pet' messages; a guest's pet follows that guest. A bird on a shoulder is drawn on that player's shoulder by every
// game itself, so it never lags behind its owner.

import * as THREE from 'three';
import { B, isSolid } from './blocks';
import { I, itemName } from './items';
import { Mob, MobKind, MOBS, KITS, EXTRA_ANIM, MOB_SYNC, Kit, Skin, Shape, Paint, Face, skinMaterial, tone } from './entities';
import { stuck, hasFloor, Body } from './physics';
import { lightAt } from './world/mesher';
import { Generator } from './world/gen';
import { villageAt } from './world/villages';
import { sfx, voice, synthNoise, synthTone, IDLE_CALLS } from './audio';
import { addItemArt } from './textures';
import type { Game } from './game';

export type PetKind = 'dog' | 'cat' | 'bird';
export const PET_KINDS: PetKind[] = ['dog', 'cat', 'bird'];
export const isPetKind = (k: string): k is PetKind => k === 'dog' || k === 'cat' || k === 'bird';
/** What each kind is called on screen, and its emoji for labels. */
const KIND_NAME: Record<PetKind, string> = { dog: 'Pupkin', cat: 'Whiskit', bird: 'Peeplet' };
const KIND_EMOJI: Record<PetKind, string> = { dog: '🐶', cat: '🐱', bird: '🐦' };

// ---------------------------------------------------------------- foods (one constant per kind: easy to swap)
/** Puppies: raw meat or a bone tames them; cooked meat heals too. */
export const DOG_FOOD = (): number[] => [I.raw_meat, I.bone, I.cooked_meat];
/** Kittens: fish. Until the ocean has fish, raw drumsticks. Swap this one line for raw fish. */
export const CAT_FOOD = (): number[] => [I.raw_fish ?? I.raw_chicken, ...(I.raw_fish ? [I.raw_chicken] : [])];
/** Little birds: any seeds. */
export const BIRD_FOOD = (): number[] => [I.seeds, I.pumpkin_seeds, I.melon_seeds, I.cotton_seeds];
const FOODS: Record<PetKind, () => number[]> = { dog: DOG_FOOD, cat: CAT_FOOD, bird: BIRD_FOOD };
const FOOD_SAY: Record<PetKind, string> = { dog: 'Raw Meat or a Bone', cat: 'fish (or a Raw Drumstick)', bird: 'seeds' };
export const isPetFood = (k: PetKind, id: number) => !!id && FOODS[k]().includes(id);

// ---------------------------------------------------------------- names and collars
/** Kid-friendly names (no free text: a pet's name is an index into this list). Append only: saves keep indexes. */
export const PET_NAMES = ['Biscuit', 'Pickle', 'Sprout', 'Mochi', 'Noodle', 'Pebble', 'Waffles', 'Peanut', 'Button', 'Bean',
  'Tater', 'Zippy', 'Fudge', 'Muffin', 'Coco', 'Sunny', 'Pippin', 'Nugget', 'Bubbles', 'Ziggy', 'Taco', 'Marble', 'Jellybean',
  'Scout', 'Rascal', 'Clover', 'Poppy', 'Pudding', 'Sparky', 'Mittens', 'Whiskers', 'Pepper', 'Kiwi', 'Mango', 'Chirpy',
  'Tumble', 'Dumpling', 'Sprinkles', 'Pumpkin', 'Lucky', 'Domino', 'Maple', 'Hazel', 'Ginger', 'Patches', 'Socks', 'Comet',
  'Rocket', 'Daisy', 'Gizmo', 'Banjo', 'Toffee', 'Cupcake', 'Snowball', 'Acorn', 'Blueberry', 'Pancake', 'Doodle', 'Wiggles',
  'Jackpot', 'Dice', 'Ace', 'Lolly', 'Bingo'];
/** Collar colours: the 12 wool colours (blocks.ts WOOL_COLORS order). */
const COLLAR_HEX = [0xf4f1ea, 0xd0383e, 0xf0902e, 0xf4d440, 0x8ed44a, 0x3e9048, 0x30b4bc, 0x3e60d0, 0x8e46c4, 0xf4a0c4, 0x8a5a36, 0x34343c];
/** Dye item -> collar colour index. */
const DYE_COLLAR = (): Record<number, number> => ({ [I.dye_white]: 0, [I.dye_red]: 1, [I.dye_yellow]: 3, [I.dye_blue]: 7, [I.dye_black]: 11 });

const mix = (s: number, k: number) => { let h = Math.imul(s ^ (s >>> 16), 0x45d9f3b) ^ k; h = Math.imul(h ^ (h >>> 13), 0x27d4eb2d); return (h ^ (h >>> 15)) >>> 0; };
/** Feeds it takes to trust you: 2 to 4. */
const needOf = (seed: number) => 2 + (mix(seed, 3) % 3);
const coatOf = (k: PetKind, seed: number) => mix(seed, 1) % COATS[k].length;
const rndSeed = () => (Math.random() * 0x7fffffff) >>> 0;

const HP: Record<PetKind, number> = { dog: 20, cat: 12, bird: 6 };
/** Seconds a baby takes to grow up, in love, cooldown, side by side before the baby. */
const GROW = 600, LOVE = 30, COOLDOWN = 300, MATE_TIME = 2.5;
/** Hops back to its owner past this far (blocks). */
const FAR = 20;

// ---------------------------------------------------------------- per-pet state
export interface PetState {
  kind: PetKind;
  /** Picks the coat and how many feeds it takes (kept in saves and sent to guests); also the pet's key in the save. */
  seed: number;
  tamed: boolean; trust: number;
  /** '' = the world's owner (the host), otherwise a friend's owner key (net.ts `keyOf`: their private player key, or
   *  their name for older games and saves from before keys). */
  owner: string;
  /** Index into PET_NAMES, collar colour index. */
  name: number; collar: number;
  sit: boolean;
  /** Seconds until a baby grows up (0 = grown). */
  baby: number;
  love: number; cd: number; mate: number;
  /** Last in-game day a kitten brought a present. */
  gift: number;
  // ---- not saved
  joy: number; eatT: number; healT: number; wanderT: number; lockT: number; seenT: number;
  /** Dogs: what they're fighting, bite cooldown, seconds of running back to you hurt. */
  foe: Mob | null; biteT: number; scared: number;
  /** Birds: 0 on the ground (entities.ts moves it), 1 flying to you, 2 on your shoulder. */
  mode: number;
  /** Animation. */
  sitA: number; lastT: number; flap: number;
  kit?: string; collarShown?: number; babyShown?: boolean;
  p?: { model: THREE.Object3D; head: THREE.Object3D; tail: THREE.Object3D; legs: THREE.Object3D[]; wings: THREE.Object3D[]; tongue?: THREE.Object3D; tag: THREE.Object3D; collar: THREE.Mesh };
}
/** A tamed pet in the world save. p null = it's on its way to its owner (went through a portal with them). */
export interface PetSave { k: PetKind; s: number; p: [number, number, number] | null; d: number; o: string; n: number; c: number; st?: 1; b?: number; cd?: number; hp?: number; g?: number }

function newState(kind: PetKind, seed: number): PetState {
  return {
    kind, seed, tamed: false, trust: 0, owner: '', name: mix(seed, 5) % PET_NAMES.length, collar: mix(seed, 6) % COLLAR_HEX.length, sit: false,
    baby: 0, love: 0, cd: 0, mate: 0, gift: -1, joy: 0, eatT: 0, healT: 0, wanderT: 0, lockT: 0, seenT: 0, foe: null, biteT: 0,
    scared: 0, mode: 0, sitA: 0, lastT: 0, flap: 0,
  };
}
export const petName = (ps: PetState) => PET_NAMES[ps.name % PET_NAMES.length];

// ---------------------------------------------------------------- looks
interface Coat {
  base: number; light: number; dark: number;
  /** Lighter muzzle, chest and belly. */
  belly?: number;
  pattern?: 'patches' | 'tabby' | 'spots' | 'calico' | 'tux' | 'socks' | 'mask' | 'saddle';
  patch?: number; patch2?: number;
  ears?: 'flop' | 'up';
  ear?: number; eye?: number; nose?: number;
  /** Birds. */
  wing?: number; cheek?: number; crest?: boolean; beak?: number; face?: number;
}
const COATS: Record<PetKind, Coat[]> = {
  dog: [
    { base: 0xd9a35c, light: 0xeec58a, dark: 0xb8823e, belly: 0xf6e2bc, ear: 0xb27736, ears: 'flop' }, // golden
    { base: 0x7a4a2c, light: 0x99633f, dark: 0x5c341c, belly: 0xb88660, ear: 0x55301a, ears: 'flop' }, // chocolate
    { base: 0xf2ede3, light: 0xffffff, dark: 0xd8d0c2, belly: 0xffffff, pattern: 'spots', patch: 0x2f2a2a, ear: 0x2f2a2a, ears: 'flop' }, // spotty
    { base: 0x8d929c, light: 0xa6abb4, dark: 0x6c717b, belly: 0xf2f2f4, pattern: 'mask', ear: 0x6a6f78, ears: 'up', eye: 0x3a78c8 }, // snowy husky-ish
    { base: 0xf1e3c6, light: 0xfdf6e6, dark: 0xdcc8a2, belly: 0xfffaf0, ear: 0xe0c89a, ears: 'flop' }, // cream fluff
    { base: 0x2f2b29, light: 0x45403c, dark: 0x1f1c1a, belly: 0xc98d52, pattern: 'saddle', ear: 0x2a2624, ears: 'up' }, // black and tan
  ],
  cat: [
    { base: 0xe89a4a, light: 0xf6b86c, dark: 0xc06e28, belly: 0xfbe2c0, pattern: 'tabby', patch: 0xb8601e, eye: 0x58b848 }, // orange tabby
    { base: 0x9aa0aa, light: 0xb6bbc4, dark: 0x787e88, belly: 0xe6e8ec, pattern: 'tabby', patch: 0x666c78, eye: 0xe0b030 }, // grey tabby
    { base: 0x2c2a30, light: 0x403e46, dark: 0x1c1a20, belly: 0xf6f4f0, pattern: 'socks', eye: 0xf0c030 }, // black with white socks
    { base: 0xf6f1e8, light: 0xffffff, dark: 0xe2dacb, belly: 0xffffff, pattern: 'calico', patch: 0xe0883a, patch2: 0x3a3236, eye: 0x58a848 }, // calico
    { base: 0xf8f6f2, light: 0xffffff, dark: 0xe4e0d8, belly: 0xffffff, eye: 0x4aa0e8 }, // snow white
    { base: 0x2a282e, light: 0x3c3a42, dark: 0x1a181e, belly: 0xf8f6f2, pattern: 'tux', eye: 0x70c858 }, // tuxedo
  ],
  bird: [
    { base: 0x58b8f0, light: 0x8ad0f8, dark: 0x3890d0, belly: 0xd8f0ff, wing: 0x2c6cb8, face: 0xf8f8ff, beak: 0xf0c060, cheek: 0x5a6ae0 }, // sky blue
    { base: 0xf8d840, light: 0xffe878, dark: 0xd8b020, belly: 0xfff4b8, wing: 0x6cc048, face: 0xfff2a0, beak: 0xf08a30, cheek: 0xffffff }, // sunny yellow
    { base: 0x6ccc58, light: 0x96e07c, dark: 0x48a838, belly: 0xc8f0a8, wing: 0x3a8a3a, face: 0xffa888, beak: 0xf0d860, cheek: 0xff8870 }, // lovebird green
    { base: 0xa8aab4, light: 0xc4c6ce, dark: 0x868894, belly: 0xd8dae0, wing: 0x7a7c88, face: 0xffe060, beak: 0xc8b8a8, cheek: 0xff8a40, crest: true }, // cockatiel
    { base: 0xf6a0c0, light: 0xffc4d8, dark: 0xd87898, belly: 0xffe8f0, wing: 0xe07098, face: 0xfff0f6, beak: 0xf0c070, cheek: 0xff6a9a }, // cherry pink
    { base: 0xe0403c, light: 0xf06a5c, dark: 0xb02828, belly: 0xf8a090, wing: 0xa82424, face: 0x2a2024, beak: 0xf0a030, cheek: 0xe0403c, crest: true }, // red crest
  ],
};

const css = (c: number, a = 1) => a >= 1 ? `#${c.toString(16).padStart(6, '0')}` : `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;
/** How many master pixels per texture pixel: art is drawn this much bigger, then shrunk with smoothing. */
const MASTER = 8;
type Draw = (c: CanvasRenderingContext2D, W: number, H: number, rnd: () => number, face: Face) => void;
/** Paints a face on a big master canvas, then shrinks it by halves with smoothing into the creature's skin. */
function master(draw: Draw): Paint {
  return p => {
    const W = p.w * MASTER, H = p.h * MASTER;
    let src = document.createElement('canvas');
    src.width = W; src.height = H;
    const c = src.getContext('2d')!;
    c.lineCap = 'round'; c.lineJoin = 'round';
    draw(c, W, H, p.rnd, p.face);
    let w = W, h = H;
    while (w > p.w || h > p.h) {
      const nw = Math.max(p.w, w >> 1), nh = Math.max(p.h, h >> 1);
      const d = document.createElement('canvas');
      d.width = nw; d.height = nh;
      const dc = d.getContext('2d')!;
      dc.imageSmoothingEnabled = true; dc.imageSmoothingQuality = 'high';
      dc.drawImage(src, 0, 0, w, h, 0, 0, nw, nh);
      src = d; w = nw; h = nh;
    }
    const px = src.getContext('2d')!.getImageData(0, 0, p.w, p.h).data;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const i = (y * p.w + x) * 4;
      p.px(x, y, (px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    }
  };
}
const both = (...ds: Draw[]): Draw => (c, W, H, r, f) => { for (const d of ds) d(c, W, H, r, f); };
/** Soft fur: the base colour with short strokes of lighter and darker hair. */
const fur = (base: number, light: number, dark: number, density = 1): Draw => (c, W, H, rnd) => {
  c.fillStyle = css(base); c.fillRect(0, 0, W, H);
  const n = Math.round(W * H / (MASTER * MASTER) * 1.6 * density);
  c.lineWidth = MASTER * 0.55;
  for (let i = 0; i < n; i++) {
    const x = rnd() * W, y = rnd() * H, l = MASTER * (1 + rnd() * 1.6), a = Math.PI / 2 + (rnd() - 0.5) * 0.9;
    c.strokeStyle = css(rnd() < 0.5 ? light : dark, 0.45);
    c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke();
  }
};
const blob = (c: CanvasRenderingContext2D, x: number, y: number, r: number, col: number, rnd: () => number) => {
  c.fillStyle = css(col);
  for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + (rnd() - 0.5) * r, y + (rnd() - 0.5) * r, r * (0.55 + rnd() * 0.4), r * (0.5 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2); c.fill(); }
};
/** Coat markings on a body face. */
const markings = (C: Coat, where: 'body' | 'head' | 'leg' | 'tail'): Draw => (c, W, H, rnd, face) => {
  const u = Math.min(W, H);
  if (C.pattern === 'spots' && where !== 'leg') for (let i = 0; i < Math.max(1, W * H / (u * u) * 2.2); i++) blob(c, rnd() * W, rnd() * H, u * (0.12 + rnd() * 0.12), C.patch!, rnd);
  if (C.pattern === 'tabby' && where !== 'leg') {
    c.strokeStyle = css(C.patch!, 0.85); c.lineWidth = MASTER * 1.3;
    const vertical = face === 'px' || face === 'nx' || face === 'pz' || face === 'nz';
    for (let k = 0; k < 6; k++) {
      c.beginPath();
      if (vertical) { const x = (k + 0.3 + rnd() * 0.4) / 6 * W; c.moveTo(x, 0); c.quadraticCurveTo(x + (rnd() - 0.5) * W * 0.12, H * 0.4, x + (rnd() - 0.5) * W * 0.06, H * 0.62); }
      else { const y = (k + 0.3 + rnd() * 0.4) / 6 * H; c.moveTo(W * 0.12, y); c.quadraticCurveTo(W / 2, y + (rnd() - 0.5) * H * 0.1, W * 0.88, y); }
      c.stroke();
    }
  }
  if (C.pattern === 'calico' && where !== 'leg') {
    for (let i = 0; i < Math.max(1, W * H / (u * u) * 1.2); i++) blob(c, rnd() * W, rnd() * H, u * (0.2 + rnd() * 0.2), rnd() < 0.55 ? C.patch! : C.patch2!, rnd);
  }
  if (C.pattern === 'saddle' && where === 'body' && (face === 'px' || face === 'nx')) {
    c.fillStyle = css(C.belly!); c.fillRect(0, H * 0.62, W, H);
  }
  if ((C.pattern === 'socks' || C.pattern === 'tux' || C.pattern === 'saddle') && where === 'leg') { c.fillStyle = css(C.belly!); c.fillRect(0, H * 0.55, W, H); }
  if (C.pattern === 'tux' && where === 'body' && face === 'pz') { c.fillStyle = css(C.belly!); c.beginPath(); c.ellipse(W / 2, H * 0.75, W * 0.35, H * 0.7, 0, 0, Math.PI * 2); c.fill(); }
  // a lighter belly underneath and on the chest
  if (where === 'body' && C.belly) {
    if (face === 'ny') { c.fillStyle = css(C.belly, 0.9); c.fillRect(W * 0.12, 0, W * 0.76, H); }
    if (face === 'pz' && C.pattern !== 'tux') { c.fillStyle = css(C.belly, 0.85); c.beginPath(); c.ellipse(W / 2, H * 0.85, W * 0.3, H * 0.5, 0, 0, Math.PI * 2); c.fill(); }
  }
  if (where === 'tail' && C.pattern !== 'tabby' && C.belly && C.pattern !== 'mask') { c.fillStyle = css(C.belly); c.fillRect(0, 0, W, H * 0.25); }
};
/** A big shiny cartoon eye: dark oval (or a coloured iris), two white glints. */
function eye(c: CanvasRenderingContext2D, x: number, y: number, r: number, iris?: number) {
  c.fillStyle = '#1c1418'; c.beginPath(); c.ellipse(x, y, r, r * 1.12, 0, 0, Math.PI * 2); c.fill();
  if (iris !== undefined) {
    c.fillStyle = css(iris); c.beginPath(); c.ellipse(x, y, r * 0.82, r * 0.94, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = css(tone(iris, 0.7)); c.beginPath(); c.ellipse(x, y + r * 0.35, r * 0.7, r * 0.45, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#141014'; c.beginPath(); c.ellipse(x, y, r * 0.46, r * 0.7, 0, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = '#ffffff'; c.beginPath(); c.arc(x - r * 0.32, y - r * 0.38, r * 0.36, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(x + r * 0.34, y + r * 0.34, r * 0.15, 0, Math.PI * 2); c.fill();
}
const blush = (c: CanvasRenderingContext2D, x: number, y: number, r: number, col = 0xff8fa8, a = 0.55) => {
  c.fillStyle = css(col, a); c.beginPath(); c.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2); c.fill();
};
/** The little "w" mouth. */
function mouth(c: CanvasRenderingContext2D, x: number, y: number, s: number, col = '#3a2226') {
  c.strokeStyle = col; c.lineWidth = Math.max(MASTER * 0.8, s * 0.16);
  c.beginPath(); c.moveTo(x - s, y - s * 0.3); c.quadraticCurveTo(x - s * 0.5, y + s * 0.55, x, y - s * 0.05); c.quadraticCurveTo(x + s * 0.5, y + s * 0.55, x + s, y - s * 0.3); c.stroke();
}

const PPU = 48, FACE_PPU = 112;
const flat = (col: number): Draw => (c, W, H) => { c.fillStyle = css(col); c.fillRect(0, 0, W, H); };

function dogKit(C: Coat, coatI: number): Kit {
  const S = new Skin(512, 3100 + coatI);
  const coat = both(fur(C.base, C.light, C.dark), markings(C, 'body'));
  const headFur = both(fur(C.base, C.light, C.dark), markings(C, 'head'));
  const face: Draw = both(fur(C.base, C.light, C.dark, 0.6), (c, W, H, rnd) => {
    if (C.pattern === 'spots') blob(c, W * 0.72, H * 0.4, W * 0.16, C.patch!, rnd);
    if (C.pattern === 'mask') { c.fillStyle = css(C.belly!); c.beginPath(); c.moveTo(W * 0.5, H * 0.12); c.quadraticCurveTo(W * 0.1, H * 0.55, W * 0.16, H); c.lineTo(W * 0.84, H); c.quadraticCurveTo(W * 0.9, H * 0.55, W * 0.5, H * 0.12); c.fill(); }
    if (C.pattern === 'saddle') { c.fillStyle = css(C.belly!); c.beginPath(); c.arc(W * 0.3, H * 0.27, W * 0.07, 0, 7); c.arc(W * 0.7, H * 0.27, W * 0.07, 0, 7); c.fill(); }
    c.fillStyle = css(C.belly ?? C.light, 0.75); c.beginPath(); c.ellipse(W / 2, H * 0.98, W * 0.34, H * 0.3, 0, 0, Math.PI * 2); c.fill();
    eye(c, W * 0.29, H * 0.46, W * 0.115, C.eye);
    eye(c, W * 0.71, H * 0.46, W * 0.115, C.eye);
    blush(c, W * 0.17, H * 0.68, W * 0.08); blush(c, W * 0.83, H * 0.68, W * 0.08);
  });
  const muzzleC = C.belly ?? C.light;
  const snoutFront: Draw = both(fur(muzzleC, tone(muzzleC, 1.05), tone(muzzleC, 0.95), 0.4), (c, W, H) => {
    // the nose, round and shiny, and the happy mouth
    c.fillStyle = '#2a1e20'; c.beginPath(); c.ellipse(W / 2, H * 0.28, W * 0.24, H * 0.22, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.7)'; c.beginPath(); c.ellipse(W * 0.44, H * 0.2, W * 0.07, H * 0.06, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#2a1e20'; c.lineWidth = MASTER * 0.9; c.beginPath(); c.moveTo(W / 2, H * 0.48); c.lineTo(W / 2, H * 0.6); c.stroke();
    mouth(c, W / 2, H * 0.66, W * 0.2, '#2a1e20');
  });
  const snoutFur = fur(muzzleC, tone(muzzleC, 1.05), tone(muzzleC, 0.94), 0.5);
  const earP = fur(C.ear ?? C.dark, tone(C.ear ?? C.dark, 1.12), tone(C.ear ?? C.dark, 0.85));
  const inner: Draw = both(earP, (c, W, H) => { c.fillStyle = css(0xf0a8a8, 0.8); c.beginPath(); c.ellipse(W / 2, H * 0.6, W * 0.3, H * 0.32, 0, 0, 7); c.fill(); });
  const paw = both(fur(C.base, C.light, C.dark), markings(C, 'leg'), (c, W, H) => { c.fillStyle = css(tone(C.pattern === 'socks' || C.pattern === 'saddle' ? C.belly! : C.base, 0.8)); c.fillRect(0, H * 0.9, W, H * 0.1); });
  const pawBottom: Draw = (c, W, H) => { c.fillStyle = css(tone(C.base, 0.8)); c.fillRect(0, 0, W, H); c.fillStyle = '#4a3436'; c.beginPath(); c.ellipse(W / 2, H * 0.55, W * 0.3, H * 0.28, 0, 0, 7); c.fill(); };
  const M = (d: Draw) => master(d);
  const body = new Shape(S, PPU).box(0.42, 0.38, 0.74, 0, 0.58, 0, M(coat)).build();
  const headShape = new Shape(S, PPU)
    .box(0.4, 0.36, 0.36, 0, 0.13, 0.13, { all: M(headFur), pz: M(face) }, 0, { pz: FACE_PPU })
    .box(0.22, 0.16, 0.18, 0, 0.03, 0.39, { all: M(snoutFur), pz: M(snoutFront) }, 0, { pz: FACE_PPU });
  for (const sd of [1, -1]) {
    if (C.ears === 'up') headShape.box(0.11, 0.15, 0.06, 0.12 * sd, 0.36, 0.07, { all: M(earP), pz: M(inner) });
    else headShape.box(0.07, 0.2, 0.15, 0.235 * sd, 0.13, 0.1, { all: M(earP), pz: M(inner) });
  }
  const head = headShape.build();
  const tongue = new Shape(S, PPU).box(0.08, 0.02, 0.09, 0, -0.06, 0.42, M(flat(0xf27c94))).build();
  const tag = tagGeo(S, 0, -0.085, 0.3);
  const leg = new Shape(S, PPU).box(0.13, 0.4, 0.13, 0, -0.2, 0, { all: M(paw), ny: M(pawBottom) }).build();
  const tail = new Shape(S, PPU).box(0.08, 0.08, 0.3, 0, 0, -0.14, M(both(fur(C.base, C.light, C.dark), markings(C, 'tail')))).build();
  return {
    tex: S.tex,
    parts: [
      { name: 'body', geo: body, at: [0, 0, 0] },
      { name: 'head', geo: head, at: [0, 0.74, 0.36] },
      { name: 'tongue', geo: tongue, at: [0, 0, 0], parent: 'head' },
      { name: 'tag', geo: tag, at: [0, 0, 0], parent: 'head' },
      { name: 'tail', geo: tail, at: [0, 0.72, -0.36], rot: [0.7, 0, 0] },
      ...[[-0.12, 0.24], [0.12, 0.24], [-0.12, -0.25], [0.12, -0.25]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.42, z] })),
    ],
  };
}

function catKit(C: Coat, coatI: number): Kit {
  const S = new Skin(512, 4200 + coatI);
  const coat = both(fur(C.base, C.light, C.dark), markings(C, 'body'));
  const iris = C.eye ?? 0x60b850;
  const face: Draw = both(fur(C.base, C.light, C.dark, 0.6), (c, W, H, rnd) => {
    if (C.pattern === 'tabby') { c.strokeStyle = css(C.patch!, 0.9); c.lineWidth = MASTER * 1.4; for (const dx of [-0.12, 0, 0.12]) { c.beginPath(); c.moveTo(W * (0.5 + dx), H * 0.04); c.lineTo(W * (0.5 + dx * 0.7), H * 0.24); c.stroke(); } }
    if (C.pattern === 'calico') { blob(c, W * 0.22, H * 0.22, W * 0.2, C.patch!, rnd); blob(c, W * 0.8, H * 0.18, W * 0.16, C.patch2!, rnd); }
    if (C.pattern === 'tux' || C.pattern === 'socks') { c.fillStyle = css(C.belly!); c.beginPath(); c.moveTo(W / 2, H * 0.42); c.quadraticCurveTo(W * 0.2, H * 0.8, W * 0.22, H); c.lineTo(W * 0.78, H); c.quadraticCurveTo(W * 0.8, H * 0.8, W / 2, H * 0.42); c.fill(); }
    eye(c, W * 0.29, H * 0.48, W * 0.13, iris);
    eye(c, W * 0.71, H * 0.48, W * 0.13, iris);
    blush(c, W * 0.14, H * 0.74, W * 0.08);
    blush(c, W * 0.86, H * 0.74, W * 0.08);
    // whiskers
    c.strokeStyle = css(C.base > 0x808080 ? 0x6a5a5a : 0xe8e4e0, 0.9); c.lineWidth = MASTER * 0.55;
    for (const s of [-1, 1]) for (const k of [-1, 0, 1]) { c.beginPath(); c.moveTo(W * (0.5 + s * 0.24), H * (0.82 + k * 0.05)); c.lineTo(W * (0.5 + s * 0.48), H * (0.8 + k * 0.09)); c.stroke(); }
  });
  const muzzleC = C.pattern === 'tux' || C.pattern === 'socks' ? C.belly! : C.belly ?? C.light;
  const muzzleFront: Draw = both(fur(muzzleC, tone(muzzleC, 1.04), tone(muzzleC, 0.95), 0.4), (c, W, H) => {
    c.fillStyle = '#f08aa0'; c.beginPath(); c.moveTo(W * 0.38, H * 0.12); c.lineTo(W * 0.62, H * 0.12); c.lineTo(W / 2, H * 0.4); c.closePath(); c.fill();
    mouth(c, W / 2, H * 0.62, W * 0.16, '#5a3036');
  });
  const earP = fur(C.dark, C.base, tone(C.dark, 0.85));
  const earIn: Draw = both(earP, (c, W, H) => { c.fillStyle = '#f4a6b6'; c.beginPath(); c.moveTo(W * 0.2, H); c.lineTo(W * 0.5, H * 0.1); c.lineTo(W * 0.8, H); c.fill(); });
  const legP = both(fur(C.base, C.light, C.dark), markings(C, 'leg'));
  const M = (d: Draw) => master(d);
  const body = new Shape(S, PPU).box(0.3, 0.28, 0.58, 0, 0.42, 0, M(coat)).build();
  const head = new Shape(S, PPU)
    .box(0.32, 0.28, 0.28, 0, 0.1, 0.1, { all: M(both(fur(C.base, C.light, C.dark), markings(C, 'head'))), pz: M(face) }, 0, { pz: FACE_PPU })
    .box(0.14, 0.08, 0.05, 0, 0.015, 0.265, { all: M(fur(muzzleC, muzzleC, tone(muzzleC, 0.95), 0.3)), pz: M(muzzleFront) }, 0, { pz: FACE_PPU })
    .box(0.1, 0.08, 0.05, -0.1, 0.27, 0.08, { all: M(earP), pz: M(earIn) }).box(0.1, 0.08, 0.05, 0.1, 0.27, 0.08, { all: M(earP), pz: M(earIn) })
    .box(0.05, 0.05, 0.05, -0.1, 0.335, 0.08, M(earP)).box(0.05, 0.05, 0.05, 0.1, 0.335, 0.08, M(earP))
    .build();
  const tag = tagGeo(S, 0, -0.07, 0.245);
  const leg = new Shape(S, PPU).box(0.1, 0.3, 0.1, 0, -0.15, 0, { all: M(legP), ny: M(flat(0xf0a8b0)) }).build();
  const tailP = M(both(fur(C.base, C.light, C.dark), C.pattern === 'tabby' ? (c, W, H) => { c.fillStyle = css(C.patch!); for (let k = 0; k < 4; k++) c.fillRect(0, (k + 0.5) / 4.5 * H, W, H * 0.09); } : markings(C, 'tail')));
  const tail = new Shape(S, PPU).box(0.07, 0.07, 0.42, 0, 0, -0.2, tailP).build();
  return {
    tex: S.tex,
    parts: [
      { name: 'body', geo: body, at: [0, 0, 0] },
      { name: 'head', geo: head, at: [0, 0.54, 0.28] },
      { name: 'tag', geo: tag, at: [0, 0, 0], parent: 'head' },
      { name: 'tail', geo: tail, at: [0, 0.52, -0.28], rot: [1.0, 0, 0] },
      ...[[-0.09, 0.2], [0.09, 0.2], [-0.09, -0.2], [0.09, -0.2]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.3, z] })),
    ],
  };
}

function birdKit(C: Coat, coatI: number): Kit {
  const S = new Skin(256, 5300 + coatI);
  const feathers = (base: number, light: number, dark: number): Draw => (c, W, H, rnd) => {
    c.fillStyle = css(base); c.fillRect(0, 0, W, H);
    // little scalloped feather rows
    const r = MASTER * 2.2;
    for (let y = 0; y < H + r; y += r * 0.9) for (let x = ((y / r) & 1) * r * 0.5; x < W + r; x += r) {
      c.fillStyle = css(rnd() < 0.5 ? light : base, 0.5); c.beginPath(); c.arc(x, y, r * 0.55, 0, Math.PI); c.fill();
      c.strokeStyle = css(dark, 0.35); c.lineWidth = MASTER * 0.5; c.beginPath(); c.arc(x, y, r * 0.55, 0.2, Math.PI - 0.2); c.stroke();
    }
  };
  const bodyP: Draw = (c, W, H, rnd, f) => {
    feathers(C.base, C.light, C.dark)(c, W, H, rnd, f);
    if (C.belly && (f === 'pz' || f === 'ny')) { c.fillStyle = css(C.belly, 0.9); c.beginPath(); c.ellipse(W / 2, f === 'ny' ? H / 2 : H * 0.9, W * 0.38, f === 'ny' ? H * 0.45 : H * 0.6, 0, 0, 7); c.fill(); }
  };
  const faceC = C.face ?? C.base;
  const face: Draw = both(feathers(faceC, tone(faceC, 1.05), tone(faceC, 0.92)), (c, W, H) => {
    eye(c, W * 0.27, H * 0.46, W * 0.12);
    eye(c, W * 0.73, H * 0.46, W * 0.12);
    blush(c, W * 0.15, H * 0.74, W * 0.11, C.cheek ?? 0xff8fa8, 0.85);
    blush(c, W * 0.85, H * 0.74, W * 0.11, C.cheek ?? 0xff8fa8, 0.85);
  });
  const headSide = feathers(C.base, C.light, C.dark);
  const wingP: Draw = (c, W, H, rnd, f) => {
    c.fillStyle = css(C.wing ?? C.dark); c.fillRect(0, 0, W, H);
    c.strokeStyle = css(tone(C.wing ?? C.dark, 0.7), 0.8); c.lineWidth = MASTER * 0.7;
    // long flight feathers
    for (let k = 1; k < 5; k++) { c.beginPath(); c.moveTo(f === 'px' ? W * k / 5 : W * (1 - k / 5), H * 0.15); c.lineTo(f === 'px' ? W * (k / 5 + 0.05) : W * (1 - k / 5 - 0.05), H); c.stroke(); }
    c.fillStyle = css(tone(C.wing ?? C.dark, 1.2), 0.6); c.fillRect(0, 0, W, H * 0.25);
    void rnd;
  };
  const beakC = C.beak ?? 0xf0b040;
  const M = (d: Draw) => master(d);
  const body = new Shape(S, 64).box(0.22, 0.2, 0.28, 0, 0.2, 0, M(bodyP)).build();
  const head = new Shape(S, 64)
    .box(0.2, 0.19, 0.19, 0, 0.08, 0.03, { all: M(headSide), pz: M(face) }, 0, { pz: FACE_PPU })
    .box(0.06, 0.05, 0.06, 0, 0.055, 0.15, M((c, W, H) => { c.fillStyle = css(beakC); c.fillRect(0, 0, W, H); c.fillStyle = css(tone(beakC, 0.8)); c.fillRect(0, H * 0.6, W, H * 0.4); }))
    .build();
  const crest = C.crest ? new Shape(S, 64).box(0.04, 0.11, 0.07, 0, 0.05, 0, M(feathers(C.crest ? (C.face ?? C.light) : C.light, C.light, C.dark))).build() : null;
  const wing = new Shape(S, 64).box(0.03, 0.16, 0.22, 0, -0.08, -0.03, M(wingP)).build();
  const tail = new Shape(S, 64).box(0.12, 0.025, 0.2, 0, 0, -0.09, M((c, W, H, r, f) => wingP(c, W, H, r, f === 'py' ? 'px' : f))).build();
  const leg = new Shape(S, 64).box(0.025, 0.1, 0.025, 0, -0.05, 0, M(flat(0xe8a060))).box(0.05, 0.015, 0.07, 0, -0.095, 0.02, M(flat(0xd88a50))).build();
  const tag = tagGeo(S, 0, -0.01, 0.125, 0.7);
  return {
    tex: S.tex,
    parts: [
      { name: 'body', geo: body, at: [0, 0, 0] },
      { name: 'head', geo: head, at: [0, 0.29, 0.09] },
      ...(crest ? [{ name: 'crest', geo: crest, at: [0, 0.18, -0.02], rot: [-0.5, 0, 0], parent: 'head' }] : []),
      { name: 'tag', geo: tag, at: [0, 0, 0], parent: 'head' },
      { name: 'armL', geo: wing, at: [-0.125, 0.28, 0.02] }, { name: 'armR', geo: wing, at: [0.125, 0.28, 0.02] },
      { name: 'tail', geo: tail, at: [0, 0.17, -0.14], rot: [-0.25, 0, 0] },
      { name: 'leg0', geo: leg, at: [-0.05, 0.1, 0.02] }, { name: 'leg1', geo: leg, at: [0.05, 0.1, 0.02] },
    ],
  };
}
/** The collar's little gold tag (a diamond, GambleCraft's lucky shape), shown once it's tamed. */
function tagGeo(S: Skin, x: number, y: number, z: number, k = 1) {
  return new Shape(S, 64).box(0.06 * k, 0.07 * k, 0.025 * k, x, y, z, master((c, W, H) => {
    c.fillStyle = '#c89018'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#ffd848'; c.beginPath(); c.moveTo(W / 2, H * 0.08); c.lineTo(W * 0.92, H / 2); c.lineTo(W / 2, H * 0.92); c.lineTo(W * 0.08, H / 2); c.fill();
    c.fillStyle = '#fff6c0'; c.beginPath(); c.arc(W * 0.42, H * 0.38, W * 0.12, 0, 7); c.fill();
  })).build();
}
// collars: a white band tinted by its material colour (so one geometry serves every colour)
const collarKits = new Map<PetKind, { tex: THREE.Texture; geo: THREE.BufferGeometry }>();
function collarKit(k: PetKind) {
  let c = collarKits.get(k);
  if (!c) {
    const S = new Skin(64, 77);
    const band = master((cx, W, H) => { cx.fillStyle = '#f2f2f2'; cx.fillRect(0, 0, W, H); cx.fillStyle = '#c8c8c8'; cx.fillRect(0, 0, W, H * 0.18); cx.fillRect(0, H * 0.82, W, H * 0.18); });
    const sh = new Shape(S, 48);
    if (k === 'dog') sh.box(0.42, 0.07, 0.36, 0, -0.045, 0.12, band);
    else if (k === 'cat') sh.box(0.34, 0.06, 0.29, 0, -0.035, 0.1, band);
    else sh.box(0.21, 0.04, 0.2, 0, 0.0, 0.03, band);
    c = { tex: S.tex, geo: sh.build() };
    collarKits.set(k, c);
  }
  return c;
}

const kits = new Map<string, Kit>();
function kitFor(kind: PetKind, coat: number) {
  const key = `${kind}-${coat}`;
  let k = kits.get(key);
  if (!k) { const C = COATS[kind][coat]; k = kind === 'dog' ? dogKit(C, coat) : kind === 'cat' ? catKit(C, coat) : birdKit(C, coat); kits.set(key, k); }
  return k;
}
for (const k of PET_KINDS) KITS[k as MobKind] = () => kitFor(k, 0);

/** Builds (or rebuilds, for another coat) a pet's model, and shows its collar, tag and size. */
function dress(m: Mob) {
  const ps = m.pet!;
  const key = `${ps.kind}-${coatOf(ps.kind, ps.seed)}`;
  if (ps.kit !== key) {
    const g = m.group;
    for (const c of [...g.children]) g.remove(c);
    for (const x of m.mats) x.m.dispose();
    const kit = kitFor(ps.kind, coatOf(ps.kind, ps.seed)), model = new THREE.Group(), mat = skinMaterial(kit.tex);
    g.add(model);
    const by: Record<string, THREE.Object3D> = {};
    for (const p of kit.parts) {
      const mesh = new THREE.Mesh(p.geo, mat);
      mesh.name = p.name;
      mesh.position.fromArray(p.at);
      if (p.rot) mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      (p.parent ? by[p.parent] : model).add(mesh);
      by[p.name] = mesh;
    }
    const ck = collarKit(ps.kind), cm = skinMaterial(ck.tex), collar = new THREE.Mesh(ck.geo, cm);
    by.head.add(collar);
    m.mats = [{ m: mat, c: new THREE.Color(1, 1, 1) }, { m: cm, c: new THREE.Color(COLLAR_HEX[ps.collar] ?? 0xd0383e) }];
    const legs = [0, 1, 2, 3].map(i => by['leg' + i]).filter(Boolean);
    m.legs = legs;
    m.parts = { model, body: by.body, head: by.head, tail: by.tail, arms: [by.armL, by.armR].filter(Boolean), headZ: by.head.position.z };
    ps.p = { model, head: by.head, tail: by.tail, legs, wings: [by.armL, by.armR].filter(Boolean), tongue: by.tongue, tag: by.tag, collar };
    ps.kit = key; ps.collarShown = -1; ps.babyShown = undefined;
  }
  const P = ps.p!;
  P.collar.visible = P.tag.visible = ps.tamed;
  if (ps.collarShown !== ps.collar) { m.mats[1].c.set(COLLAR_HEX[ps.collar] ?? 0xd0383e); ps.collarShown = ps.collar; }
  const baby = ps.baby > 0;
  if (ps.babyShown !== baby) {
    ps.babyShown = baby;
    P.model.scale.setScalar(baby ? 0.6 : ps.kind === 'bird' ? 1.1 : 1);
    P.head.scale.setScalar(baby ? 1.3 : 1);
    const d = MOBS[ps.kind as MobKind];
    m.body.w = d.w * (baby ? 0.65 : 1); m.body.h = d.h * (baby ? 0.65 : 1);
  }
}

// ---------------------------------------------------------------- animation
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
/** Idle, walk, sit and happy (and flying, for birds), from values the update already has. */
function petAnim(m: Mob, sp: number, t: number) {
  const ps = m.pet, P = ps?.p;
  if (!ps || !P) return;
  const dt = Math.max(0, Math.min(0.1, t - (ps.lastT || t)));
  ps.lastT = t;
  ps.joy = Math.max(0, ps.joy - dt);
  const sitting = ps.sit && ps.mode === 0;
  ps.sitA += ((sitting ? 1 : 0) - ps.sitA) * Math.min(1, dt * 8);
  const s = ps.sitA, ph = t + m.id * 1.37, mv = Math.min(1, sp / 2), still = 1 - mv;
  const joy = Math.min(1, ps.joy * 2);
  const hop = joy > 0 ? Math.abs(Math.sin(t * 11)) * 0.12 * joy : 0;
  P.model.rotation.set(0, 0, 0);
  P.model.position.set(0, 0, 0);
  if (ps.kind === 'bird') {
    const flying = ps.mode === 1 || (!m.body.onGround && ps.mode === 0 && !m.ridden) || ps.flap > 0;
    ps.flap = Math.max(0, ps.flap - dt);
    const w = flying ? 0.35 + Math.sin(t * 30) * 0.95 : joy > 0 ? 0.2 + Math.abs(Math.sin(t * 20)) * 0.5 : Math.max(0, Math.sin(ph * 0.9) - 0.94) * 4;
    P.wings[0].rotation.z = -w; P.wings[1].rotation.z = w;
    P.legs.forEach(l => { l.visible = !flying; if (!flying && s > 0.5) l.rotation.x = 0; });
    P.head.rotation.z = Math.sin(ph * 0.8) * 0.28 * still;
    P.head.rotation.y = Math.sin(ph * 0.5) * 0.4 * still;
    P.head.rotation.x = joy > 0 ? Math.sin(t * 14) * 0.2 : 0;
    P.tail.rotation.x = -0.25 + (flying ? 0.3 : Math.sin(ph * 3) * 0.06);
    P.model.position.y = (flying ? Math.sin(t * 30) * 0.02 : Math.abs(Math.sin(m.walk)) * 0.06 * mv) + hop - s * 0.05;
    P.model.rotation.x = flying ? 0.15 : 0;
    return;
  }
  // legs: entities.ts swings them when walking; sitting folds the back ones under and keeps the front ones straight
  const tilt = 0.5 * s;
  if (s > 0.01) {
    P.legs[0].rotation.x = P.legs[0].rotation.x * (1 - s) + tilt;
    P.legs[1].rotation.x = P.legs[1].rotation.x * (1 - s) + tilt;
    P.legs[2].rotation.x = P.legs[2].rotation.x * (1 - s) - 1.05 * s;
    P.legs[3].rotation.x = P.legs[3].rotation.x * (1 - s) - 1.05 * s;
  }
  P.model.rotation.x = -tilt;
  P.model.position.y = -(ps.kind === 'dog' ? 0.12 : 0.09) * s + hop + Math.abs(Math.sin(m.walk)) * 0.025 * mv;
  P.model.position.z = -0.06 * s;
  const look = Math.sin(ph * 0.45) * 0.35 * still * (1 - joy);
  P.head.rotation.x = tilt + Math.sin(m.walk * 2) * 0.05 * mv + (joy > 0 ? Math.sin(t * 9) * 0.08 : 0);
  P.head.rotation.y = look;
  P.head.rotation.z = ps.kind === 'cat' ? Math.sin(ph * 0.6) * 0.12 * still : joy * Math.sin(t * 5) * 0.15;
  if (ps.kind === 'dog') {
    // the tail wags: fast when happy, gently near you, and thumps on the ground when sitting
    const rate = joy > 0 ? 24 : ps.tamed ? 9 : 4, amp = joy > 0 ? 0.75 : ps.tamed ? 0.45 : 0.25;
    P.tail.rotation.set(0.7 - s * 1.5, Math.sin(t * rate) * amp, 0);
    if (P.tongue) P.tongue.visible = joy > 0 || sp > 2.6 || (ps.tamed && Math.sin(ph * 0.3) > 0.4);
  } else {
    // a cat's tail sways slowly, stands up straight (with a happy quiver) when it's pleased, and curls round when sitting
    const up = joy > 0 ? 1.45 : 1.0;
    P.tail.rotation.set(up * (1 - s) - 0.25 * s, Math.sin(ph * 1.3) * 0.45 * (1 - joy) + (joy > 0 ? Math.sin(t * 30) * 0.08 : 0) + s * 0.9, 0);
  }
  const b = Math.sin(ph * 2.4) * 0.015;
  P.model.scale.y = (ps.baby > 0 ? 0.6 : 1) * (1 + b);
}
for (const k of PET_KINDS) EXTRA_ANIM[k as MobKind] = petAnim;

// ---------------------------------------------------------------- mob list sync (entities.ts MOB_SYNC: indexes 10-12)
// [seed, flags, look]: flags 1 tamed, 2 sitting, 4 baby, 8 in love, 16 happy, 32 on a shoulder, 64 flying;
// look = collar (4 bits) | name index << 4 | trust << 11. Older guests don't know these kinds and skip the rows.
const F_TAMED = 1, F_SIT = 2, F_BABY = 4, F_LOVE = 8, F_JOY = 16, F_PERCH = 32, F_FLY = 64;
for (const k of PET_KINDS) MOB_SYNC[k as MobKind] = {
  pack(m) {
    const ps = m.pet;
    if (!ps) return [];
    const f = (ps.tamed ? F_TAMED : 0) | (ps.sit ? F_SIT : 0) | (ps.baby > 0 ? F_BABY : 0) | (ps.love > 0 ? F_LOVE : 0) | (ps.joy > 0 ? F_JOY : 0)
      | (ps.mode === 2 ? F_PERCH : 0) | (ps.mode === 1 ? F_FLY : 0);
    return [ps.seed, f, (ps.collar & 15) | ((ps.name & 127) << 4) | (Math.min(15, Math.floor(ps.trust)) << 11)];
  },
  unpack(m, r) {
    if (r.length < 3) return;
    const [seed, f, look] = r;
    if (!m.pet || m.pet.seed !== seed) m.pet = newState(k, seed);
    const ps = m.pet;
    ps.seenT = performance.now();
    if (performance.now() > ps.lockT) { ps.sit = !!(f & F_SIT); ps.collar = look & 15; ps.name = (look >> 4) & 127; }
    ps.tamed = !!(f & F_TAMED);
    ps.trust = (look >> 11) & 15;
    ps.baby = f & F_BABY ? 1 : 0;
    ps.love = f & F_LOVE ? 1 : 0;
    if (f & F_JOY && ps.joy <= 0) ps.joy = 0.6;
    ps.mode = f & F_PERCH ? 2 : f & F_FLY ? 1 : 0;
    dress(m);
  },
};

// ---------------------------------------------------------------- sounds (made in code, like audio.ts)
export const petSfx = {
  bark(v = 0.2, pup = false) {
    const f = (pup ? 1.45 : 1) * (0.94 + Math.random() * 0.12);
    voice(560 * f, 330 * f, 0.11, v, 'sawtooth', 0, 10, 0, 1700); synthNoise(800 * f, 1.4, 0.07, v * 0.7, 0);
    voice(600 * f, 360 * f, 0.1, v * 0.8, 'sawtooth', 0, 10, 0.17, 1700); synthNoise(850 * f, 1.4, 0.06, v * 0.55, 0.17);
  },
  yip(v = 0.16) { voice(900, 1300, 0.09, v, 'triangle', 0, 10, 0, 2600); voice(1000, 1450, 0.09, v, 'triangle', 0, 10, 0.12, 2600); },
  whimper(v = 0.14) { voice(1100, 760, 0.45, v, 'sine', 40, 7, 0, 2000); },
  pant(v = 0.1) { for (let i = 0; i < 4; i++) synthNoise(1900, 1.2, 0.07, v, i * 0.16); },
  meow(v = 0.16, kit = false) {
    const f = (kit ? 1.35 : 1) * (0.92 + Math.random() * 0.16);
    voice(620 * f, 980 * f, 0.13, v, 'triangle', 0, 10, 0, 2600);
    voice(980 * f, 560 * f, 0.36, v, 'triangle', 22, 6, 0.12, 2300);
  },
  purr(v = 0.2) {
    voice(30, 27, 1.3, v * 0.9, 'sawtooth', 3, 1.5, 0, 260);
    for (let i = 0; i < 11; i++) synthNoise(150, 0.8, 0.08, v * 0.8, i * 0.115, 'lowpass');
  },
  chirp(v = 0.12) { const n = 2 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) synthTone(2500 + Math.random() * 700, 0.06, v, 'sine', 900, i * 0.09); },
  song(v = 0.11) { [1760, 2093, 2349, 2637, 2349, 2793].forEach((f, i) => synthTone(f, 0.08, v, 'sine', 200, i * 0.085)); },
  flap(v = 0.18) { for (let i = 0; i < 4; i++) synthNoise(700, 0.6, 0.05, v, i * 0.07, 'lowpass'); },
  munch() { for (let i = 0; i < 3; i++) synthNoise(800 + Math.random() * 400, 1, 0.05, 0.2, i * 0.12); },
  happy(kind: PetKind, baby = false) { if (kind === 'dog') petSfx.yip(); else if (kind === 'cat') { petSfx.meow(0.15, baby); petSfx.purr(0.16); } else petSfx.song(); },
  call(kind: PetKind, v: number, baby = false) { if (kind === 'dog') petSfx.bark(v, baby); else if (kind === 'cat') petSfx.meow(v, baby); else petSfx.chirp(v * 0.8); },
};
IDLE_CALLS.dog = d => { const v = Math.max(0, 0.15 * (1 - d / 18)); if (v > 0.01) { if (Math.random() < 0.3) petSfx.pant(v * 0.7); else petSfx.bark(v); } };
IDLE_CALLS.cat = d => { const v = Math.max(0, 0.14 * (1 - d / 18)); if (v > 0.01) { if (d < 4 && Math.random() < 0.5) petSfx.purr(v * 1.2); else petSfx.meow(v); } };
IDLE_CALLS.bird = d => { const v = Math.max(0, 0.12 * (1 - d / 22)); if (v > 0.01) { if (Math.random() < 0.35) petSfx.song(v); else petSfx.chirp(v); } };

// ---------------------------------------------------------------- the bone's item picture (textures.ts style)
addItemArt({
  bone: {
    rows: ['', '', '..WW.', '.WLLW.WW', '.WLLLWLLW', '..WLLLLLW', '...WLLLW', '....WLLLW', '.....WLLLW', '......WLLLW',
      '.......WLLLWW', '......WLLLLLLW', '.....WLLWLLLLW', '......WW.WLLW', '..........WW'],
    pal: { L: '#f6f0de', W: '#c8bea4' }, outline: '#5a5040',
  },
});

// ---------------------------------------------------------------- the manager
const HURT_RED = new THREE.Color(0xff3030);
/** Who and where a pet's owner is right now. */
interface OwnerPos { x: number; y: number; z: number; yaw: number; vy: number; ground: boolean; sneak: boolean; me: boolean }

export class Pets {
  private t = 0; private spawnT = 4; private sayT = 0;
  private labels: { el: HTMLDivElement; text: string }[] = [];
  /** Guests: owners of tamed pets, from the host: the name to show, and the owner's player id if they're here. */
  private owners = new Map<number, { n: string; p: string }>();
  /** Fights and births wait for the end of the frame (not in the middle of entities.ts's loop). */
  private kills: Mob[] = []; private births: [Mob, Mob][] = [];
  private picker: HTMLDivElement | null = null;

  constructor(private game: Game) {}

  isPet(m: Mob) { return isPetKind(m.kind); }
  private get puppet() { return this.game.ents.puppet; }
  private get guestLink() { return !!this.game.net?.isGuest && this.game.ents.puppet; }
  private myName() { return this.game.net ? this.game.settings.name || 'Friend' : ''; }
  private say(t: string, force = false) { const now = performance.now(); if (force || now - this.sayT > 2200) { this.sayT = now; this.game.ui.toast(t); } }
  private pets() { return this.game.ents.mobs.filter(m => isPetKind(m.kind) && !m.dead && m.pet); }
  /** The owner's name to show (guests: from the host's list; '' = the host's own, or not known). */
  private ownerOf(m: Mob): string {
    const net = this.game.net, o = m.pet!.owner;
    if (net?.isGuest) return this.owners.get(m.id)?.n ?? '';
    return o ? net?.nameForKey?.(o) ?? o : '';
  }
  /** Guests: is the host's list entry you? (by your player id; older hosts send only a name) */
  private isMe(o: { n: string; p: string }) { const net = this.game.net; return o.p ? o.p === net?.myId : o.n === this.game.settings.name; }
  /** Is this pet yours? */
  mine(m: Mob): boolean {
    const g = this.game;
    if (!m.pet?.tamed) return false;
    if (g.net?.isGuest) { const o = this.owners.get(m.id); return !!o && this.isMe(o); }
    const o = m.pet.owner;
    return !o || !g.net || (g.net.isGuest && o === this.myName());
  }
  private label(m: Mob) { return m.pet!.tamed ? petName(m.pet!) : `This wild ${KIND_NAME[m.pet!.kind]}`; }

  // ---------------------------------------------------------------- every frame (after the creatures moved)
  tick(dt: number) {
    const g = this.game;
    for (const m of this.kills.splice(0)) if (!m.dead) g.mobDamaged(m, null);
    for (const [a, b] of this.births.splice(0)) if (!a.dead && !b.dead) this.born(a, b);
    const now = performance.now();
    for (const m of this.pets()) {
      const ps = m.pet!;
      if (ps.kind === 'bird') this.birdFly(m, dt, now);
      // hearts over pets in love (guests too)
      if (ps.love > 0 && Math.random() < dt * 1.4) g.farming.burst(m, 1);
    }
    this.t -= dt;
    if (this.t <= 0) { this.t = 1; if (!this.puppet && !g.net?.isGuest) this.second(); }
    if (!this.puppet && !g.net?.isGuest && g.dim === 0) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) { this.spawnT = 7; this.trySpawn(); }
    }
    this.drawLabels();
  }

  /** Once a second (host or alone): tamed pets saved, brought back, hopped to their owners; kittens' presents. */
  private second() {
    const g = this.game, live = this.pets();
    for (const m of live) {
      const ps = m.pet!;
      if (!m.brain) m.brain = (mm, dt) => this.think(mm, dt);
      m.keep = ps.tamed && !ps.sit; // a following pet is never dropped for being far from you; sitting ones are put away and come back
    }
    const recs = (g.save.pets ??= []);
    const bySeed = new Map(live.filter(m => m.pet!.tamed).map(m => [m.pet!.seed, m]));
    for (const r of recs) {
      const m = bySeed.get(r.s);
      if (m) { this.record(m, r); continue; }
      if ((r.d ?? 0) !== g.dim) continue;
      let at = r.p;
      if (!at) { const o = this.ownerPos(r.o); if (!o) continue; at = [o.x, o.y, o.z]; }
      const [x, y, z] = at;
      if (Math.hypot(x - g.body.x, z - g.body.z) > 56 || !g.world.isLoaded(Math.floor(x), Math.floor(z))) continue;
      const nm = this.make(r.k, r.s, x, y + 0.05, z);
      Object.assign(nm.pet!, { tamed: true, owner: r.o, name: r.n, collar: r.c, sit: !!r.st, baby: r.b ?? 0, cd: r.cd ?? 0, gift: r.g ?? -1, trust: needOf(r.s) });
      nm.hp = r.hp ?? HP[r.k];
      dress(nm);
      if (!r.p) { this.hopTo(nm, this.ownerPos(r.o)!); r.p = [nm.body.x, nm.body.y, nm.body.z]; }
    }
    // pets far from their owner (you respawned, or walked off while it was stuck) hop over
    for (const m of live) {
      const ps = m.pet!;
      if (!ps.tamed || ps.sit || ps.mode !== 0) continue;
      const o = this.ownerPos(ps.owner);
      if (o && (Math.hypot(o.x - m.body.x, o.z - m.body.z) > FAR + 4 || Math.abs(o.y - m.body.y) > 14)) this.hopTo(m, o);
    }
    // kittens: now and then in the morning, a present for you
    const morning = g.dim === 0 && g.time > 0.01 && g.time < 0.16;
    if (morning) for (const m of live) {
      const ps = m.pet!;
      if (ps.kind !== 'cat' || !ps.tamed || ps.sit || ps.baby > 0 || ps.gift === g.day || !this.mine(m)) continue;
      if (Math.hypot(m.body.x - g.body.x, m.body.z - g.body.z) > 12) continue;
      ps.gift = g.day;
      if (Math.random() < 0.3) continue; // not every day
      const gifts = [I.string, I.feather, I.raw_chicken, B.red_flower, B.yellow_flower, I.berries, I.egg, I.leather];
      const it = gifts[Math.floor(Math.random() * gifts.length)];
      g.ents.drop(it, 1, m.body.x, m.body.y + 0.4, m.body.z, undefined, [0, 1.5, 0]);
      ps.joy = 1.5; petSfx.meow(0.16); petSfx.purr(0.14);
      this.say(`${petName(ps)} brought you a present: ${itemNameOf(it)}! 🎁`, true);
    }
    // guests' screens: who owns which pet
    if (g.net && !g.net.isGuest && g.net.pet) {
      // [pet id, owner's name on screen, owner's player id if here]: never the owner key (it's private)
      const list = live.filter(m => m.pet!.tamed).map(m => [m.id, g.net!.nameForKey?.(m.pet!.owner) ?? (m.pet!.owner || g.settings.name || 'Host'), g.net!.idForKey?.(m.pet!.owner) ?? '']);
      if (list.length) g.net.pet([6, list]);
    }
    if (recs.length > 120) recs.splice(0, recs.length - 120);
  }
  private record(m: Mob, r: PetSave) {
    const ps = m.pet!, b = m.body, q = (v: number) => Math.round(v * 10) / 10;
    r.p = [q(b.x), q(b.y + 0.05), q(b.z)]; r.d = this.game.dim; r.o = ps.owner; r.n = ps.name; r.c = ps.collar; r.hp = Math.round(m.hp);
    if (ps.sit) r.st = 1; else delete r.st;
    if (ps.baby > 0) r.b = Math.round(ps.baby); else delete r.b;
    if (ps.cd > 0) r.cd = Math.round(ps.cd); else delete r.cd;
    if (ps.gift >= 0) r.g = ps.gift;
  }
  /** A pet creature with its state. */
  private make(kind: PetKind, seed: number, x: number, y: number, z: number): Mob {
    const m = this.game.ents.spawnMob(kind as MobKind, x, y, z);
    m.pet = newState(kind, seed);
    m.hp = HP[kind];
    m.brain = (mm, dt) => this.think(mm, dt);
    dress(m);
    return m;
  }
  /** Before a portal trip (portal.ts): pets following you come along (they arrive next to you). */
  travel(to: number) {
    const g = this.game;
    if (this.puppet || g.net?.isGuest) return;
    const recs = (g.save.pets ??= []);
    for (const m of this.pets()) {
      const ps = m.pet!;
      if (!ps.tamed) continue;
      const r = recs.find(x => x.s === ps.seed);
      if (!r) continue;
      this.record(m, r);
      if (!ps.sit && this.mine(m) && Math.hypot(m.body.x - g.body.x, m.body.z - g.body.z) < FAR + 8) { r.d = to; r.p = null; }
    }
  }

  // ---------------------------------------------------------------- wild ones
  private trySpawn() {
    const g = this.game, w = g.world, gen = w.gen;
    if (!(gen instanceof Generator)) return;
    const p = g.body;
    const wild = this.pets().filter(m => !m.pet!.tamed && Math.hypot(m.body.x - p.x, m.body.z - p.z) < 90).length;
    if (wild >= 4 || Math.random() < 0.4) return;
    const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 18;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    const bio = gen.biome(x, z);
    let kind: PetKind | null = null;
    if (bio === 'forest' || bio === 'birch' || bio === 'snowy') kind = 'dog';
    else if (bio === 'jungle' || bio === 'cherry') kind = 'bird';
    else if (bio === 'plains') kind = 'cat';
    if (!kind && villageAt(gen, x, z, 12)) kind = 'cat';
    else if (kind !== 'cat' && kind && villageAt(gen, x, z, 12) && Math.random() < 0.5) kind = 'cat';
    if (!kind) return;
    this.wild(kind, x, z, kind === 'cat' ? 1 : 1 + Math.floor(Math.random() * 2));
  }
  /** Wild pets of a kind around (x, z); returns how many came. */
  private wild(kind: PetKind, x: number, z: number, n: number): Mob[] {
    const w = this.game.world, out: Mob[] = [];
    for (let i = 0; i < n * 4 && out.length < n; i++) {
      const hx = Math.floor(x + (Math.random() - 0.5) * 4), hz = Math.floor(z + (Math.random() - 0.5) * 4);
      if (!w.isLoaded(hx, hz)) continue;
      const y = w.surface(hx, hz), ground = w.get(hx, y, hz);
      if (!isSolid[ground] || ground === B.water || w.get(hx, y + 1, hz) && !isReplaceable(w.get(hx, y + 1, hz)) || w.get(hx, y + 2, hz)) continue;
      out.push(this.make(kind, rndSeed(), hx + 0.5, y + 1.05, hz + 0.5));
    }
    return out;
  }

  // ---------------------------------------------------------------- minds (host or alone)
  /** Where a pet's owner is: you ('' or your name), or a friend in this world. */
  private ownerPos(owner: string): OwnerPos | null {
    const g = this.game;
    if (!owner || !g.net || (g.net.isGuest && owner === this.myName())) {
      if (!g.alive) return null;
      return { x: g.body.x, y: g.body.y, z: g.body.z, yaw: g.yaw, vy: g.body.vy, ground: g.body.onGround || g.flying, sneak: g.input.sneak && !g.flying, me: true };
    }
    for (const [id, o] of g.others) if ((o.dim ?? 0) === g.dim && g.net.keyOf?.(id) === owner) return { x: o.x, y: o.y, z: o.z, yaw: o.yaw, vy: (o.ty - o.y) * 10, ground: Math.abs(o.ty - o.y) < 0.15, sneak: false, me: false };
    return null;
  }
  /** Guests: the pet's owner by the host's list. */
  private ownerPosGuest(m: Mob): OwnerPos | null {
    const g = this.game, o = this.owners.get(m.id);
    if (!o) return null;
    if (this.isMe(o)) return this.ownerPos('');
    for (const [id, p] of g.others) if ((p.dim ?? 0) === g.dim && (o.p ? id === o.p : g.net?.nameOf?.(id) === o.n)) return { x: p.x, y: p.y, z: p.z, yaw: p.yaw, vy: 0, ground: true, sneak: false, me: false };
    return null;
  }

  /** A pet's mind: returns how fast it goes, and sets m.dir. */
  private think(m: Mob, dt: number): number {
    const g = this.game, ps = m.pet!, b = m.body, d = MOBS[m.kind];
    ps.biteT -= dt; ps.scared = Math.max(0, ps.scared - dt);
    if (ps.cd > 0) ps.cd -= dt;
    if (ps.love > 0) { ps.love -= dt; if (ps.love <= 0) { ps.love = 0; ps.mate = 0; } }
    if (ps.baby > 0) { ps.baby -= dt; if (ps.baby <= 0) { ps.baby = 0; dress(m); } }
    ps.healT += dt;
    if (ps.healT > (ps.tamed ? 6 : 12)) { ps.healT = 0; if (m.hp < HP[ps.kind]) m.hp++; }
    m.hp = Math.max(1, m.hp); // pets never faint
    const toward = (x: number, z: number) => { m.dir = Math.atan2(x - b.x, z - b.z); };
    const wander = (sp: number) => {
      ps.wanderT -= dt;
      if (ps.wanderT <= 0) { ps.wanderT = 2 + Math.random() * 5; m.moving = Math.random() < 0.45; m.dir = Math.random() * Math.PI * 2; }
      return m.moving ? sp : 0;
    };
    // birds hop and now and then flutter up
    const flutter = () => { if (ps.kind === 'bird' && b.onGround && Math.random() < dt * 0.25) { b.vy = 5; ps.flap = 0.6; } };
    if (!ps.tamed) {
      // the nearest player
      let px = g.body.x, pz = g.body.z, pd = Math.hypot(px - b.x, pz - b.z), food = isPetFood(ps.kind, g.inv.held?.id ?? 0), fast = Math.hypot(g.body.vx, g.body.vz) > 5;
      for (const o of g.others.values()) {
        if ((o.dim ?? 0) !== g.dim) continue;
        const dd = Math.hypot(o.tx - b.x, o.tz - b.z);
        if (dd < pd) { pd = dd; px = o.tx; pz = o.tz; food = false; fast = false; }
      }
      // shy: running at a wild kitten or bird makes it run off
      if (fast && pd < 6 && ps.trust < 1 && ps.kind !== 'dog') m.flee = Math.max(m.flee, 2);
      if (m.flee > 0) { m.dir = Math.atan2(b.x - px, b.z - pz); if (ps.kind === 'bird' && b.onGround) { b.vy = 6; ps.flap = 1; } return d.speed * 2.2; }
      if (food && pd < 9) { toward(px, pz); return pd > 1.8 ? d.speed * 0.7 : 0; } // curious: comes over and waits
      flutter();
      return wander(d.speed * 0.5);
    }
    if (ps.sit) return 0;
    const o = this.ownerPos(ps.owner);
    // dogs: chase what's going for you (or for them); hurt ones run back to you
    if (ps.kind === 'dog' && ps.scared <= 0) {
      const f = ps.foe;
      if (f && (f.dead || f.fade > 0.5 || Math.hypot(f.body.x - b.x, f.body.z - b.z) > 18 || (o && Math.hypot(o.x - b.x, o.z - b.z) > FAR))) ps.foe = null;
      if (!ps.foe && o) ps.foe = this.nearFoe(o.x, o.y, o.z, b.x, b.z);
      if (ps.foe) {
        const q = ps.foe.body, dd = Math.hypot(q.x - b.x, q.z - b.z);
        toward(q.x, q.z);
        if (dd < q.w / 2 + b.w / 2 + 0.55 && Math.abs(q.y - b.y) < 1.6) {
          if (ps.biteT <= 0) this.bite(m, ps.foe);
          return 0.5;
        }
        return 5.2;
      }
    }
    // in love: off to find the other one
    if (ps.love > 0 && ps.baby <= 0) {
      const q = this.mate(m);
      if (q) {
        const dd = Math.hypot(q.body.x - b.x, q.body.z - b.z);
        toward(q.body.x, q.body.z);
        if (dd < 1.3) { ps.mate += dt; if (ps.mate > MATE_TIME && m.id < q.id) { this.births.push([m, q]); ps.love = q.pet!.love = 0; } return 0; }
        ps.mate = 0;
        return d.speed;
      }
    }
    if (o) {
      const dd = Math.hypot(o.x - b.x, o.z - b.z);
      if (dd > FAR || Math.abs(o.y - b.y) > 12) { this.hopTo(m, o); return 0; }
      if (ps.scared > 0 && dd > 2) { toward(o.x, o.z); return 5; }
      const near = ps.kind === 'bird' ? 1.6 : 2.6;
      if (dd > near + 0.8) { toward(o.x, o.z); return dd > 7 ? Math.max(4.6, d.speed * 2) : d.speed * 1.1; }
      // close by: look up at you now and then, potter about a little
      if (dd > near) return 0;
      if (Math.random() < dt * 0.5) toward(o.x, o.z);
      return 0;
    }
    flutter();
    return wander(d.speed * 0.5);
  }
  /** A night monster near you (or already fighting the dog): what a dog goes for. */
  private nearFoe(ox: number, oy: number, oz: number, x: number, z: number): Mob | null {
    let best: Mob | null = null, bd = 49;
    for (const q of this.game.ents.mobs) {
      if (q.dead || q.fade > 0.3 || !MOBS[q.kind]?.hostile || isPetKind(q.kind)) continue;
      if (Math.abs(q.body.y - oy) > 5) continue;
      const d = Math.min((q.body.x - ox) ** 2 + (q.body.z - oz) ** 2, ((q.body.x - x) ** 2 + (q.body.z - z) ** 2) * 1.5);
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  private bite(m: Mob, f: Mob) {
    const ps = m.pet!;
    ps.biteT = 0.75;
    f.hp -= ps.baby > 0 ? 1 : 4; f.hurt = 0.3;
    const dx = f.body.x - m.body.x, dz = f.body.z - m.body.z, l = Math.hypot(dx, dz) || 1;
    f.body.vx = dx / l * 5; f.body.vz = dz / l * 5; f.body.vy = 4;
    const near = Math.hypot(m.body.x - this.game.body.x, m.body.z - this.game.body.z);
    if (near < 20) { sfx.mobHurt(f.kind); if (Math.random() < 0.6) petSfx.bark(0.18 * (1 - near / 24)); }
    if (f.hp <= 0) { this.kills.push(f); ps.foe = null; ps.joy = 1.2; }
  }
  /** Hostile creatures fight back at dogs that are fighting them (entities.ts targets them through `targets`). */
  targets(): { id: string; x: number; y: number; z: number; heldId: number; alive: boolean }[] {
    if (this.puppet) return [];
    const out = [];
    for (const m of this.pets()) if (m.pet!.foe && !m.pet!.foe.dead) out.push({ id: `pet:${m.id}`, x: m.body.x, y: m.body.y, z: m.body.z, heldId: 0, alive: true });
    return out;
  }
  /** A hostile creature hit someone (game.ts): 'pet:<id>' is a dog that's fighting; a player's dogs come to help. */
  attacked(from: Mob, who: string, dmg: number): boolean {
    const g = this.game;
    if (who.startsWith('pet:')) {
      const m = g.ents.mobs.find(x => x.id === Number(who.slice(4)));
      if (!m || !m.pet) return true;
      m.hp = Math.max(1, m.hp - dmg); m.hurt = 0.3;
      const dx = m.body.x - from.body.x, dz = m.body.z - from.body.z, l = Math.hypot(dx, dz) || 1;
      m.body.vx = dx / l * 5; m.body.vz = dz / l * 5; m.body.vy = 4;
      if (Math.hypot(m.body.x - g.body.x, m.body.z - g.body.z) < 20) petSfx.whimper(0.12);
      if (m.hp <= HP[m.pet.kind] * 0.3) { m.pet.scared = 8; m.pet.foe = null; } // hurt: back to you to get better
      else m.pet.foe = from;
      return true;
    }
    if (!MOBS[from.kind]?.hostile) return false;
    const owner = who === 'me' ? this.myName() : g.net?.keyOf?.(who) ?? g.net?.nameOf?.(who) ?? '';
    for (const m of this.pets()) {
      const ps = m.pet!;
      if (ps.kind !== 'dog' || !ps.tamed || ps.sit || ps.scared > 0) continue;
      const mine = who === 'me' ? !ps.owner || !g.net || (g.net.isGuest && ps.owner === owner) : ps.owner === owner;
      if (mine && Math.hypot(m.body.x - from.body.x, m.body.z - from.body.z) < 20) ps.foe = from;
    }
    return false;
  }
  private mate(m: Mob): Mob | null {
    let best: Mob | null = null, bd = 64 * 64;
    for (const q of this.pets()) {
      if (q === m || q.kind !== m.kind || !q.pet!.tamed || q.pet!.love <= 0 || q.pet!.baby > 0 || q.pet!.sit) continue;
      const d = (q.body.x - m.body.x) ** 2 + (q.body.z - m.body.z) ** 2;
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }
  /** Two pets in love: a baby (tamed, the first one's owner, one parent's coat), hearts all round. */
  private born(a: Mob, b: Mob) {
    const g = this.game, pa = a.pet!, pb = b.pet!;
    pa.love = pb.love = 0; pa.cd = pb.cd = COOLDOWN; pa.mate = pb.mate = 0;
    const like = Math.random() < 0.5 ? pa : pb;
    let seed = rndSeed();
    for (let k = 0; k < 60 && coatOf(pa.kind, seed) !== coatOf(like.kind, like.seed); k++) seed = rndSeed();
    const kid = this.make(pa.kind, seed, (a.body.x + b.body.x) / 2, Math.max(a.body.y, b.body.y) + 0.1, (a.body.z + b.body.z) / 2);
    const ks = kid.pet!;
    Object.assign(ks, { tamed: true, owner: pa.owner, baby: GROW, collar: Math.floor(Math.random() * COLLAR_HEX.length), name: Math.floor(Math.random() * PET_NAMES.length), trust: needOf(seed), joy: 2, gift: g.day });
    dress(kid);
    if (!g.net?.isGuest) (g.save.pets ??= []).push({ k: ks.kind, s: seed, p: [kid.body.x, kid.body.y, kid.body.z], d: g.dim, o: ks.owner, n: ks.name, c: ks.collar, b: GROW });
    g.farming.burst(kid, 8); g.farming.burst(a, 3); g.farming.burst(b, 3);
    if (Math.hypot(kid.body.x - g.body.x, kid.body.z - g.body.z) < 24) {
      sfx.levelUp(); petSfx.happy(ks.kind, true);
      this.say(`A baby ${KIND_NAME[ks.kind]} was born! Say hello to ${petName(ks)}! 💕`, true);
    }
  }
  /** Puts a pet next to its owner (behind or beside them, on the ground). */
  private hopTo(m: Mob, o: OwnerPos) {
    const w = this.game.world, b = m.body;
    for (const r of [1.6, 2.4, 1]) for (let k = 0; k < 8; k++) {
      const a = o.yaw + Math.PI * 0.25 * k;
      const x = o.x + Math.sin(a) * r, z = o.z + Math.cos(a) * r; // (yaw 0 faces -z: this tries behind you first)
      for (const dy of [0, 1, -1, 2, -2]) {
        const t: Body = { x, y: Math.floor(o.y + 0.01) + dy + 0.01, z, vx: 0, vy: 0, vz: 0, w: b.w, h: b.h, onGround: false, hitWall: false };
        if (stuck(w, t) || !hasFloor(w, t, t.x, t.z)) continue;
        if (w.get(Math.floor(x), Math.floor(t.y - 0.5), Math.floor(z)) === B.water) continue;
        Object.assign(b, { x: t.x, y: t.y, z: t.z, vx: 0, vy: 0, vz: 0 });
        m.tx = b.x; m.ty = b.y; m.tz = b.z;
        return;
      }
    }
    Object.assign(b, { x: o.x, y: o.y + 0.05, z: o.z, vx: 0, vy: 0, vz: 0 });
  }

  // ---------------------------------------------------------------- birds: on your shoulder, and flying after you
  /** Where a bird sits on its owner's shoulder (right side, top of the arm), and which way it faces. */
  private shoulder(o: OwnerPos): [number, number, number, number] {
    const rx = Math.cos(o.yaw), rz = -Math.sin(o.yaw), fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
    return [o.x + rx * 0.36 - fx * 0.04, o.y + 1.5 - (o.sneak ? 0.12 : 0), o.z + rz * 0.36 - fz * 0.04, o.yaw + Math.PI];
  }
  private birdFly(m: Mob, dt: number, now: number) {
    const ps = m.pet!, b = m.body;
    if (this.puppet) {
      // guests: the host says it's on a shoulder; draw it on that player's shoulder here, right where they are
      const o = ps.mode === 2 && now - ps.seenT < 2500 ? this.ownerPosGuest(m) : null;
      if (o) {
        m.ridden = true; m.skipRay = true;
        const [x, y, z, yaw] = this.shoulder(o);
        Object.assign(b, { x, y, z }); m.yaw = yaw; m.tx = x; m.ty = y; m.tz = z; m.tyaw = yaw;
        this.pose(m, 0, o.me);
      } else if (m.ridden) { m.ridden = false; m.skipRay = false; }
      return;
    }
    const o = ps.tamed && !ps.sit ? this.ownerPos(ps.owner) : null;
    if (!o) { if (ps.mode) this.land(m); return; }
    const [sx, sy, sz, syaw] = this.shoulder(o);
    const falling = !o.ground && o.vy < -7;
    const dist = Math.hypot(sx - b.x, sy - b.y, sz - b.z);
    if (ps.mode === 0) {
      // on the ground: take off to you (unless you're sneaking: then it waits on the ground by you)
      if (!o.sneak && ps.baby <= 0 && dist < FAR && Math.random() < dt * 3) { ps.mode = 1; m.ridden = true; m.skipRay = false; petSfx.flap(0.12); }
      return;
    }
    if (o.sneak && ps.mode === 2) {
      // you sneak: it hops down beside you
      this.land(m);
      b.x = o.x + Math.cos(o.yaw) * 0.9; b.z = o.z - Math.sin(o.yaw) * 0.9; b.y = o.y + 0.6;
      petSfx.chirp(0.1);
      return;
    }
    if (ps.mode === 2) {
      if (falling) { ps.mode = 1; petSfx.flap(0.14); }
      else {
        Object.assign(b, { x: sx, y: sy, z: sz, vx: 0, vy: 0, vz: 0 });
        m.yaw = m.dir = syaw;
        m.skipRay = true;
        this.pose(m, 0, o.me);
        return;
      }
    }
    // flying: to your shoulder, or flapping just over your head while you fall
    const tx = falling ? o.x : sx, ty = falling ? o.y + 2.4 : sy, tz = falling ? o.z : sz;
    const dx = tx - b.x, dy = ty - b.y, dz = tz - b.z, d = Math.hypot(dx, dy, dz);
    if (d > FAR + 6) { Object.assign(b, { x: tx, y: ty, z: tz }); }
    else {
      const sp = Math.min(d / Math.max(dt, 1e-3), falling ? Math.max(12, -o.vy + 4) : Math.min(11, 2.5 + d * 3));
      b.vx = dx / (d || 1) * sp; b.vy = dy / (d || 1) * sp; b.vz = dz / (d || 1) * sp;
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    }
    if (Math.hypot(dx, dz) > 0.2) m.yaw += wrap(Math.atan2(dx, dz) - m.yaw) * Math.min(1, dt * 8);
    else m.yaw += wrap(syaw - m.yaw) * Math.min(1, dt * 8);
    m.dir = m.yaw;
    m.skipRay = false;
    if (!falling && Math.hypot(sx - b.x, sy - b.y, sz - b.z) < 0.12) { ps.mode = 2; m.yaw = syaw; }
    this.pose(m, 3, false);
  }
  /** Back on the ground (entities.ts moves it again). */
  private land(m: Mob) {
    const ps = m.pet!;
    ps.mode = 0; m.ridden = false; m.skipRay = false;
    m.body.vx = m.body.vz = 0; m.body.vy = 0;
  }
  /** Draws a pet moved here (a bird flying, or on a shoulder): its place, animation, light. Hidden on your own
   *  shoulder in first person (it would fill the corner of the screen). */
  private pose(m: Mob, sp: number, mineOnShoulder: boolean) {
    const g = this.game, b = m.body;
    petAnim(m, sp, performance.now() / 1000);
    m.hurt = Math.max(0, m.hurt - 1 / 60);
    m.group.position.set(b.x, b.y, b.z);
    m.group.rotation.y = m.yaw;
    m.group.visible = !(mineOnShoulder && m.pet!.mode === 2 && g.view === 0);
    const daylight = g.dayLevel();
    const [sky, bl] = lightAt(g.world, b.x, b.y + 0.3, b.z);
    const br = Math.max(0.12, Math.max(sky * (0.2 + 0.8 * daylight), bl));
    for (const x of m.mats) { x.m.color.copy(x.c).multiplyScalar(br); if (m.hurt > 0) x.m.color.lerp(HURT_RED, 0.5); }
  }

  // ---------------------------------------------------------------- tapping a pet
  /** You tapped a pet (with what's in your hand). Always handles it: pets are never hit by a tap. */
  use(m: Mob): boolean {
    if (!this.isPet(m) || !m.pet) return false;
    const g = this.game, ps = m.pet, id = g.inv.held?.id ?? 0;
    if (isPetFood(ps.kind, id)) { this.feed(m); return true; }
    if (!ps.tamed) {
      petSfx.call(ps.kind, 0.14);
      this.say(`This wild ${KIND_NAME[ps.kind]} is a bit shy. Make friends by feeding it ${FOOD_SAY[ps.kind]}!`);
      return true;
    }
    if (!this.mine(m)) { ps.joy = Math.max(ps.joy, 0.5); petSfx.call(ps.kind, 0.12); this.say(`${petName(ps)} is ${this.ownerOf(m) || 'a friend'}'s pet. Hello, ${petName(ps)}!`); return true; }
    const dye = DYE_COLLAR()[id];
    if (dye !== undefined) {
      if (ps.collar === dye) { this.say(`${petName(ps)}'s collar is already that colour.`); return true; }
      ps.collar = dye; dress(m);
      this.takeOne(); sfx.pop(); ps.joy = 1;
      this.send(m, [4, m.id, id]);
      this.say(`${petName(ps)} has a new collar!`);
      return true;
    }
    if (g.input.sneak && !id) { this.openPicker(m); return true; }
    if (id) {
      ps.joy = Math.max(ps.joy, 0.8); petSfx.happy(ps.kind, ps.baby > 0);
      this.say(`Tap ${petName(ps)} with an empty hand to make it sit (or follow you). Sneak and tap to rename.`);
      return true;
    }
    ps.sit = !ps.sit;
    ps.joy = 0.8;
    if (ps.sit && ps.mode) this.land(m);
    if (ps.kind === 'cat') petSfx.purr(0.18); else petSfx.call(ps.kind, 0.14, ps.baby > 0);
    this.send(m, [2, m.id, ps.sit ? 1 : 0]);
    this.say(ps.sit ? `${petName(ps)} will sit and stay here.` : `${petName(ps)} will follow you!`, true);
    return true;
  }
  private takeOne() {
    const g = this.game, s = g.inv.held;
    if (!s || g.creative) return;
    if (--s.n <= 0) g.inv.slots[g.inv.sel] = null;
    g.inv.changed();
  }
  /** Guests: tell the host. The change is kept here a moment so the host's list doesn't flicker it back. */
  private send(m: Mob, d: unknown[]) {
    if (!this.guestLink) return;
    m.pet!.lockT = performance.now() + 2000;
    this.game.net?.pet?.(d);
  }
  private feed(m: Mob) {
    const g = this.game, ps = m.pet!, item = g.inv.held!.id;
    if (performance.now() < ps.eatT) { this.say(`${this.label(m)} is still munching!`); return; }
    if (ps.tamed && !this.mine(m)) { this.say(`${petName(ps)} is ${this.ownerOf(m) || 'a friend'}'s pet. Let them feed it!`); return; }
    if (this.guestLink) {
      // the host decides; meanwhile it munches here
      ps.eatT = performance.now() + 900;
      this.takeOne(); petSfx.munch(); g.farming.burst(m, 1);
      this.send(m, [1, m.id, item]);
      return;
    }
    const r = this.applyFeed(m, item, g.net?.isGuest ? this.myName() : '');
    if (r === 'full') { this.say(`${petName(ps)} isn't hungry right now.`); return; }
    if (r === 'rest') { this.say(`${petName(ps)} needs a rest before another baby (${Math.ceil(ps.cd / 60)} min).`); return; }
    if (r === 'love-already') { this.say(`${petName(ps)} is already looking for a friend!`); return; }
    this.takeOne();
    if (r === 'tamed') this.celebrate(m);
    else if (r === 'trying') this.say(`${KIND_NAME[ps.kind]} ate it! It still isn't sure... try again.`);
    else if (r === 'love') this.say(`${petName(ps)} is in love! Feed another tamed ${KIND_NAME[ps.kind]} too.`);
  }
  /** A pet eats (host or alone). */
  private applyFeed(m: Mob, item: number, by: string): 'tamed' | 'trying' | 'heal' | 'grow' | 'love' | 'full' | 'rest' | 'love-already' {
    const g = this.game, ps = m.pet!;
    if (!isPetFood(ps.kind, item)) return 'full';
    ps.eatT = performance.now() + 900; m.flee = 0;
    if (ps.tamed) {
      if (m.hp < HP[ps.kind]) { m.hp = Math.min(HP[ps.kind], m.hp + 6); ps.scared = 0; petSfx.munch(); g.farming.burst(m, 2); ps.joy = 1; return 'heal'; }
      if (ps.baby > 0) { ps.baby = Math.max(1, ps.baby - 60); petSfx.munch(); g.farming.burst(m, 1); ps.joy = 1; return 'grow'; }
      if (ps.love > 0) return 'love-already';
      if (ps.cd > 0 && !g.creative) return 'rest';
      ps.love = LOVE; ps.mate = 0; ps.sit = false;
      petSfx.munch(); g.farming.burst(m, 4); ps.joy = 1.2;
      return 'love';
    }
    petSfx.munch();
    ps.trust += 1;
    if (ps.trust < needOf(ps.seed)) { g.farming.puff(m); petSfx.call(ps.kind, 0.1); return 'trying'; }
    // yours now!
    ps.tamed = true; ps.trust = needOf(ps.seed);
    ps.owner = by;
    ps.collar = Math.floor(Math.random() * COLLAR_HEX.length);
    ps.name = Math.floor(Math.random() * PET_NAMES.length);
    ps.gift = g.day; ps.sit = false; ps.joy = 2;
    m.keep = true;
    dress(m);
    if (!g.net?.isGuest) (g.save.pets ??= []).push({ k: ps.kind, s: ps.seed, p: [m.body.x, m.body.y, m.body.z], d: g.dim, o: ps.owner, n: ps.name, c: ps.collar });
    return 'tamed';
  }
  /** It's your pet now! Hearts, a happy sound, and a name to pick. */
  private celebrate(m: Mob) {
    const g = this.game, ps = m.pet!;
    ps.joy = 2;
    g.farming.burst(m, 10);
    sfx.levelUp(); petSfx.happy(ps.kind);
    g.input.haptic('medium');
    g.ui.toast(`${KIND_EMOJI[ps.kind]} ${petName(ps)} is your friend now! 💕`);
    setTimeout(() => this.openPicker(m), 900);
  }

  // ---------------------------------------------------------------- the name picker (preset names only)
  private openPicker(m: Mob) {
    const g = this.game, ui = document.getElementById('ui');
    if (!ui || !m.pet || m.dead) return;
    this.closePicker();
    g.input.release(); g.input.exitLock();
    const el = document.createElement('div');
    el.className = 'petnames';
    el.style.cssText = 'position:absolute;left:50%;top:18%;transform:translateX(-50%);background:rgba(16,22,40,0.88);border:2px solid #ffd84a;border-radius:14px;padding:10px 14px;text-align:center;z-index:30;pointer-events:auto;max-width:92vw;';
    const pick = (n: number) => {
      const ps = m.pet!;
      ps.name = n;
      this.send(m, [3, m.id, n]);
      if (!this.guestLink) { const r = g.save.pets?.find(x => x.s === ps.seed); if (r) r.n = n; }
      ps.joy = 1; petSfx.happy(ps.kind, ps.baby > 0);
      g.ui.toast(`Hello, ${PET_NAMES[n]}! ${KIND_EMOJI[ps.kind]}`);
      this.closePicker();
    };
    const fill = () => {
      const ps = m.pet!, choices = new Set<number>([ps.name]);
      while (choices.size < 4) choices.add(Math.floor(Math.random() * PET_NAMES.length));
      el.innerHTML = `<div style="font-size:17px;margin-bottom:8px">${KIND_EMOJI[ps.kind]} Pick a name for your ${KIND_NAME[ps.kind]}!</div>`;
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;';
      for (const n of choices) {
        const bt = document.createElement('button');
        bt.textContent = PET_NAMES[n];
        bt.style.cssText = 'font:inherit;font-size:17px;padding:8px 14px;border-radius:10px;border:0;background:#3a6ae0;color:#fff;cursor:pointer;min-width:84px;';
        bt.onclick = e => { e.stopPropagation(); pick(n); };
        row.appendChild(bt);
      }
      const more = document.createElement('button');
      more.textContent = '🎲 More';
      more.style.cssText = 'font:inherit;font-size:17px;padding:8px 14px;border-radius:10px;border:0;background:#8a5ac8;color:#fff;cursor:pointer;';
      more.onclick = e => { e.stopPropagation(); sfx.click(); fill(); };
      row.appendChild(more);
      el.appendChild(row);
    };
    fill();
    for (const ev of ['pointerdown', 'touchstart', 'mousedown']) el.addEventListener(ev, e => e.stopPropagation());
    ui.appendChild(el);
    this.picker = el;
    const mine = el;
    setTimeout(() => { if (this.picker === mine) this.closePicker(); }, 25000);
  }
  private closePicker() { this.picker?.remove(); this.picker = null; }

  /** Holding to hit a pet (or an arrow): it's never hurt. A wild one runs off; a tamed one just looks at you. */
  hit(m: Mob, fromX: number, fromZ: number) {
    const ps = m.pet;
    m.hp = Math.max(m.hp, 1);
    if (!ps) return;
    if (ps.tamed) { this.say(`${petName(ps)} doesn't like that! Be gentle.`); return; }
    if (this.puppet) return; // the host's game makes it run (net 'hit')
    m.flee = 5;
    const dx = m.body.x - fromX, dz = m.body.z - fromZ, l = Math.hypot(dx, dz) || 1;
    m.body.vx = dx / l * 3; m.body.vz = dz / l * 3; m.body.vy = 3;
  }

  // ---------------------------------------------------------------- multiplayer messages ('pet')
  /** [op, pet id, value]: 1 food (value = item), 2 sit (0/1), 3 name index, 4 dye (item) (guests to the host);
   *  5 it's yours now (host to that guest); 6 owners [[id, name, owner's player id]...] (host to everyone; older hosts
   *  send no player id). */
  recv(from: string, d: unknown) {
    const g = this.game;
    if (!Array.isArray(d)) return;
    const op = d[0];
    if (op === 6) {
      if (!g.net?.isGuest || !Array.isArray(d[1])) return;
      for (const r of d[1] as unknown[]) if (Array.isArray(r) && typeof r[0] === 'number' && typeof r[1] === 'string') this.owners.set(r[0], { n: r[1].slice(0, 24), p: typeof r[2] === 'string' ? r[2].slice(0, 64) : '' });
      return;
    }
    const m = g.ents.mobs.find(x => x.id === d[1] && isPetKind(x.kind) && !x.dead);
    if (!m || !m.pet) return;
    const ps = m.pet;
    if (g.net?.isGuest) {
      if (op === 5) { ps.tamed = true; this.owners.set(m.id, { n: g.net.myName ?? g.settings.name, p: g.net.myId ?? '' }); this.celebrate(m); }
      return;
    }
    // the host: a friend's tap (only the owner may change a tamed pet)
    const name = g.net?.keyOf?.(from) ?? g.net?.nameOf?.(from) ?? 'Friend';
    const theirs = ps.tamed && ps.owner === name;
    const v = typeof d[2] === 'number' ? d[2] : -1;
    if (op === 1) {
      if (ps.tamed && !theirs) return;
      if (this.applyFeed(m, v, name) === 'tamed') g.net?.pet?.([5, m.id], from);
    } else if (op === 2 && theirs) { ps.sit = v === 1; if (ps.sit && ps.mode) this.land(m); ps.joy = 0.8; }
    else if (op === 3 && theirs && v >= 0 && v < PET_NAMES.length) { ps.name = v; const r = g.save.pets?.find(x => x.s === ps.seed); if (r) r.n = v; }
    else if (op === 4 && theirs) { const c = DYE_COLLAR()[v]; if (c !== undefined) { ps.collar = c; dress(m); } }
  }

  /** Host: a friend's pets go from one owner key to another (net.ts: their name -> their player key). */
  rekey(from: string, to: string): boolean {
    const g = this.game;
    if (!from || !to || from === to) return false;
    let n = 0;
    for (const m of this.pets()) if (m.pet!.tamed && m.pet!.owner === from) { m.pet!.owner = to; n++; }
    for (const r of g.save.pets ?? []) if (r.o === from) { r.o = to; n++; }
    return n > 0;
  }

  // ---------------------------------------------------------------- labels over pets near you
  private drawLabels() {
    const g = this.game, ui = document.getElementById('ui');
    if (!ui) return;
    const cam = g.renderer.camera, menu = g.ui.menuOpen();
    const held = g.inv.held?.id ?? 0;
    const want: { m: Mob; d: number }[] = [];
    if (!menu && g.alive) for (const m of this.pets()) {
      const ps = m.pet!;
      if (ps.mode === 2 && this.mine(m)) continue; // your own shoulder bird
      const d = Math.hypot(m.body.x - g.body.x, m.body.y - g.body.y, m.body.z - g.body.z);
      if (ps.tamed ? d < 10 : d < 8 && (ps.trust > 0 || isPetFood(ps.kind, held))) want.push({ m, d });
    }
    want.sort((a, b) => a.d - b.d);
    const v = new THREE.Vector3();
    for (let i = 0; i < 5; i++) {
      let L = this.labels[i];
      const it = want[i];
      if (!it) { if (L) L.el.style.display = 'none'; continue; }
      if (!L) { L = { el: document.createElement('div'), text: '' }; L.el.className = 'hlabel'; ui.appendChild(L.el); this.labels[i] = L; }
      const m = it.m, ps = m.pet!;
      v.set(m.body.x, m.body.y + m.body.h + 0.35, m.body.z).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { L.el.style.display = 'none'; continue; }
      let text: string;
      if (ps.tamed) {
        const o = this.ownerOf(m), other = g.net && o && !this.mine(m) ? ` <small>(${o})</small>` : '';
        text = `${KIND_EMOJI[ps.kind]} ${petName(ps)}${ps.sit ? ' <small>💤 staying</small>' : ''}${other}`;
      } else {
        const need = needOf(ps.seed), have = Math.floor(ps.trust + 1e-3);
        text = '<b>' + '♥'.repeat(Math.min(need, have)) + '</b><i>' + '♥'.repeat(Math.max(0, need - have)) + '</i>';
      }
      if (text !== L.text) { L.text = text; L.el.innerHTML = text; }
      L.el.style.display = 'block';
      L.el.style.transform = `translate(-50%,-100%) translate(${Math.round((v.x + 1) / 2 * innerWidth)}px, ${Math.round((1 - v.y) / 2 * innerHeight)}px)`;
    }
  }

  // ---------------------------------------------------------------- dev helpers (window.__gc.game.pets)
  /** Dev: wild pets of a kind in front of you (whatever the biome). */
  debugSpawn(kind: PetKind = 'dog', n = 1, coat?: number) {
    if (!import.meta.env.DEV) return [];
    const g = this.game, fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw);
    const out = this.wild(kind, g.body.x + fx * 4, g.body.z + fz * 4, n);
    if (coat !== undefined) for (const m of out) { let s = rndSeed(); while (coatOf(kind, s) !== coat) s = rndSeed(); m.pet!.seed = s; m.pet!.kit = undefined; dress(m); }
    return out.map(m => m.id);
  }
  /** Dev: the pets near you. */
  debug() {
    if (!import.meta.env.DEV) return [];
    return this.pets().map(m => {
      const ps = m.pet!;
      return { id: m.id, kind: ps.kind, name: ps.tamed ? petName(ps) : '', x: Math.round(m.body.x * 10) / 10, y: Math.round(m.body.y * 10) / 10, z: Math.round(m.body.z * 10) / 10,
        tamed: ps.tamed, trust: ps.trust, need: needOf(ps.seed), sit: ps.sit, owner: ps.owner, collar: ps.collar, coat: coatOf(ps.kind, ps.seed), baby: ps.baby > 0,
        love: ps.love > 0, mode: ps.mode, hp: m.hp, foe: ps.foe?.kind ?? null };
    });
  }
}
const isReplaceable = (id: number) => id === 0 || !isSolid[id];
const itemNameOf = (id: number) => itemName(id);
