// Horses: wild herds on the plains, savanna and cherry groves that you win over with treats, then
// saddle and ride.
//
// GambleCraft's own way: wild horses are shy and trot off if you run at them. Walk up slowly and tap
// one with a treat (apple, wheat, hay, candy; a golden apple counts for four): each one grows its
// trust, shown as a row of hearts over it. When the row is full it trusts you, gets a name, follows
// you about and is saved with the world. A Saddle (3 leather + an iron bar) lets you ride it: it
// heads where you look, speeds up from a walk to a gallop, jumps 2 blocks (hold jump for a bigger
// leap) and steps up 1-block ledges by itself. Horses can't be hurt by players: a hit horse runs off.
//
// Cheap on old tablets: a few wild horses at most, plain steering (entities.ts runs them through
// `brain` like the village folk), and the ridden horse is moved here instead of by entities.ts.
//
// Multiplayer: the host runs horses like other creatures; coat, trust, tame, saddle and armour go in
// the host's mob list (extra numbers at indexes 10-12, after farming's baby and love), owners and guests' taps in small 'horse'
// messages. Whoever rides a horse moves it in their own game and says so in their position message
// (horse id and heading): every other game seats the horse under that player's avatar, so horse and
// rider never drift apart, and the host's mob list follows along for everyone else.

import * as THREE from 'three';
import { B, block, isGrassy } from './blocks';
import { I, ITEMS } from './items';
import { Mob, KITS, EXTRA_ANIM, MOB_SYNC, Kit, Skin, Shape, Paint, Paints, Pen, speckle, both, blobs, tone, skinMaterial } from './entities';
import { move, stuck, hasFloor, Body } from './physics';
import { lightAt } from './world/mesher';
import { Generator } from './world/gen';
import { avatar, restyle } from './avatar';
import { myAppearance } from './ui/wardrobe';
import { sfx, voice, synthNoise, synthTone, IDLE_CALLS } from './audio';
import { addItemArt } from './textures';
import type { Game } from './game';

// ---------------------------------------------------------------- per-horse state
export interface HorseState {
  /** Picks the coat, markings, name and how many treats it takes (kept in saves and sent to guests). */
  seed: number;
  trust: number; tamed: boolean;
  /** Who tamed it: '' = the world's owner (the host), otherwise a friend's owner key (net.ts `keyOf`: their private
   *  player key, or their name for older games and saves from before keys). */
  owner: string;
  saddle: boolean; armor: boolean;
  /** Seconds until a foal is grown up (0 = grown). */
  foal: number;
  /** Wild horses that came together stay together. */
  herd: number;
  // ---- not saved
  /** performance.now() until which it's still munching the last treat. */
  eatT: number; healT: number; joy: number;
  /** Riding: speed along the heading, jump charge, highest point of a fall. */
  speed: number; charge: number; charging: boolean; fallTop: number | null; push: number;
  /** Animation: gait phase and swing size, last frame time. */
  phase: number; amp: number; lastT: number; step: number;
  /** Seated under another player (their position message says so): when that last happened. */
  seatT: number; ryaw: number;
  /** Guests: flags changed here wait this long for the host to agree. */
  lockT: number;
  kit?: string; p?: { neck: THREE.Object3D; saddle: THREE.Object3D; armor: THREE.Object3D; armorHead: THREE.Object3D; armorNeck: THREE.Object3D; model: THREE.Object3D };
  /** Herd centre (wild ones drift back to it). */
  hx?: number; hz?: number;
  wanderT?: number;
}
/** A tamed horse in the world save. */
export interface HorseSave { s: number; p: [number, number, number]; yaw: number; o: string; sd?: 1; ar?: 1; f?: number; hp?: number }

const NAMES = ['Clover', 'Biscuit', 'Maple', 'Pepper', 'Daisy', 'Comet', 'Toffee', 'Sundance', 'Pickles', 'Willow', 'Buttercup', 'Mocha',
  'Starlight', 'Pumpkin', 'Jellybean', 'Nugget', 'Marshmallow', 'Ziggy', 'Honey', 'Domino', 'Sprinkles', 'Thunder', 'Peaches', 'Bluebell',
  'Cocoa', 'Lucky', 'Jackpot', 'Ace', 'Dice', 'Cinnamon', 'Waffles', 'Pebbles', 'Sunny', 'Bramble', 'Twinkle', 'Rosie'];
const mix = (s: number, k: number) => { let h = Math.imul(s ^ (s >>> 16), 0x45d9f3b) ^ k; h = Math.imul(h ^ (h >>> 13), 0x27d4eb2d); return (h ^ (h >>> 15)) >>> 0; };
export const horseName = (seed: number) => NAMES[mix(seed, 7) % NAMES.length];
/** Treats it takes to trust you: 5 to 8. */
const needOf = (seed: number) => 5 + (mix(seed, 3) % 4);
const coatOf = (seed: number) => mix(seed, 1) % COATS.length;
const markOf = (seed: number) => mix(seed, 2) % MARKS;

/** Seconds a foal takes to grow up. */
const GROW = 600;
const HP = 30;
/** Where the rider's feet-centre sits above the horse's feet (the saddle is about 1.5 up). */
const SEAT = 0.78;
const ADULT = { w: 1.1, h: 1.6 }, FOAL = { w: 0.7, h: 1.0 }, RIDDEN_H = 2.4;
/** Riding speeds (blocks a second): a walk, and the gallop it builds up to. Running is 5.8. */
const WALK = 4.4, GALLOP = 11.5, GRAV = 28;

// ---------------------------------------------------------------- treats and items
let candyIds: Set<number> | null = null;
/** How much trust a treat gives (0 = not a treat). Candy counts if the game has any. */
export function treatValue(id: number): number {
  if (!id) return 0;
  if (id === I.golden_apple) return 4;
  if (id === I.hay) return 2;
  if (id === I.apple || id === I.wheat_item) return 1;
  candyIds ??= new Set(ITEMS.filter(d => d && d.id >= 256 && !!d.food && /candy|lollipop|gumdrop|toffee|sweet|taffy/.test(d.key)).map(d => d.id));
  return candyIds.has(id) ? 1 : 0;
}

// ---------------------------------------------------------------- looks
interface Coat { base: number; mane: number; points?: number; pattern?: 'dapple' | 'paint' | 'roan' }
const COATS: Coat[] = [
  { base: 0xa65a2e, mane: 0x6e3518 }, // chestnut
  { base: 0x8c5430, mane: 0x231a17, points: 0x2a201c }, // bay
  { base: 0x37322f, mane: 0x161214 }, // black
  { base: 0xebe6dc, mane: 0xcfc6b8 }, // snowy
  { base: 0xd9a95a, mane: 0xf6ecd2 }, // palomino
  { base: 0xa3a5ac, mane: 0x4c4c54, pattern: 'dapple' }, // dapple grey
  { base: 0x9a5a34, mane: 0x3a2418, pattern: 'paint' }, // paint
  { base: 0xcfa766, mane: 0x2a211d, points: 0x2e2420 }, // buckskin
  { base: 0xb57d74, mane: 0x7c4a3c, pattern: 'roan' }, // strawberry roan
];
/** Markings: none, blaze, lucky star, socks, snip and socks, spotted blanket. */
const MARKS = 6;
const WHITE = 0xf4f1ea, WHITE_D = 0xdcd6cc, HOOF = 0x3a3430;

/** Which part of a body face is the back half (for the spotted blanket). */
function rearHalf(p: Pen, x: number, y: number) {
  if (p.face === 'px') return x >= p.w / 2;
  if (p.face === 'nx') return x < p.w / 2;
  if (p.face === 'py') return y < p.h / 2;
  return p.face === 'nz';
}
/** GambleCraft's lucky star: a little four-pointed star centred at (cx, cy). */
function star(p: Pen, cx: number, cy: number, c: number, glint = c) {
  p.px(cx, cy, glint); p.px(cx - 1, cy, c); p.px(cx + 1, cy, c); p.px(cx, cy - 1, c); p.px(cx, cy + 1, c);
}

function horseKit(coatI: number, mark: number): Kit {
  const C = COATS[coatI], S = new Skin(256, 900 + coatI * 16 + mark);
  const base = C.base, light = tone(base, 1.12), dark = tone(base, 0.86);
  const coat: Paint = p => {
    speckle(base, [[light, 0.06], [dark, 0.07]])(p);
    if (C.pattern === 'dapple') blobs(p, Math.max(1, Math.round(p.w * p.h / 26)), 0.9, 1.7, tone(base, 1.2), tone(base, 1.08));
    if (C.pattern === 'paint') blobs(p, Math.max(1, Math.round(p.w * p.h / 110)), 2.6, 5, WHITE, WHITE_D);
    if (C.pattern === 'roan') for (let i = 0; i < p.w * p.h * 0.22; i++) p.px(p.rnd() * p.w, p.rnd() * p.h, p.rnd() < 0.5 ? 0xeadcd6 : 0xd8c4bc);
  };
  const bodyP: Paint = both(coat, p => {
    if (mark !== 5) return;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (rearHalf(p, x, y) && (p.face !== 'px' && p.face !== 'nx' || y < p.h * 0.7)) p.px(x, y, p.rnd() < 0.12 ? WHITE_D : WHITE);
    for (let i = 0; i < 10; i++) { const x = Math.floor(p.rnd() * p.w), y = Math.floor(p.rnd() * p.h); if (rearHalf(p, x, y)) { p.px(x, y, dark); p.px(x + 1, y, dark); } }
  });
  const belly = speckle(tone(base, 1.06), [[light, 0.1]]);
  const maneC = C.mane, hair: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x * 3 + (y >> 2)) % 4 === 0 ? tone(maneC, 1.18) : (x + y * 2) % 7 === 0 ? tone(maneC, 0.85) : maneC); };

  // ---- body (faces +z): a long barrel with a lighter belly
  const body = new Shape(S).box(0.62, 0.62, 1.45, 0, 1.1, 0, { all: bodyP, ny: belly }).build();
  // ---- legs: hooves at the bottom, socks or dark points above them
  const lower = C.points ?? (mark === 3 || mark === 4 ? WHITE : 0);
  const legP: Paint = p => {
    coat(p);
    const sock = lower ? Math.round(p.h * (C.points ? 0.5 : 0.36)) : 0;
    if (sock) p.rect(0, p.h - 2 - sock, p.w, sock, lower);
    if (sock && lower === WHITE) for (let x = 0; x < p.w; x += 2) p.px(x, p.h - 2 - sock, WHITE_D);
    p.rect(0, p.h - 2, p.w, 2, HOOF);
  };
  const leg = new Shape(S).box(0.17, 0.8, 0.19, 0, -0.4, 0, { all: legP, py: coat, ny: speckle(HOOF) }).build();
  // ---- neck (leans forward from the shoulders) with the mane down its back and falling to one side
  const neck = new Shape(S)
    .box(0.3, 0.8, 0.4, 0, 0.34, 0, { all: coat, pz: both(coat, p => { for (let y = 0; y < p.h; y += 3) p.px(p.w >> 1, y, dark); }) })
    .box(0.12, 0.86, 0.12, 0, 0.38, -0.24, hair)
    .box(0.05, 0.62, 0.22, 0.17, 0.42, -0.12, hair)
    .build();
  // ---- head: skull and a long muzzle, eyes on the sides, ears and a forelock
  const sideEye = (front: 'left' | 'right'): Paint => both(coat, p => {
    const x = front === 'left' ? 1 : p.w - 3;
    p.px(x, 1, tone(maneC, 0.8)); p.px(x + 1, 1, tone(maneC, 0.8)); // lashes
    p.px(x, 2, 0xfff6e8); p.px(x + 1, 2, 0x1a1210); p.px(x, 3, 0x1a1210); p.px(x + 1, 3, 0x2a1e1a);
  });
  const skullFront: Paint = both(coat, p => {
    const m = p.w >> 1;
    if (mark === 1) p.rect(m - 1, 0, 2, p.h, WHITE);
    if (mark === 2) star(p, m, Math.floor(p.h / 2), 0xffe58a, 0xffffff);
  });
  const MZ = tone(base, base > 0x900000 ? 0.88 : 1.08);
  const muzzleTop: Paint = both(speckle(MZ, [[tone(MZ, 1.08), 0.1]]), p => { if (mark === 1) p.rect((p.w >> 1) - 1, 0, 2, p.h, WHITE); });
  const muzzleFront: Paint = p => {
    p.rect(0, 0, p.w, p.h, tone(MZ, 0.92));
    if (mark === 1 || mark === 4) p.rect((p.w >> 1) - 1, 0, 2, 2, WHITE);
    p.px(1, 1, 0x221816); p.px(p.w - 2, 1, 0x221816); // nostrils
    p.rect(1, p.h - 1, p.w - 2, 1, tone(MZ, 0.7)); // mouth
  };
  const ear: Paints = { all: coat, pz: speckle(tone(base, 0.7)) };
  const head = new Shape(S)
    .box(0.32, 0.32, 0.34, 0, 0.02, 0.04, { all: coat, pz: skullFront, px: sideEye('left'), nx: sideEye('right') })
    .box(0.26, 0.24, 0.38, 0, -0.03, 0.39, { all: speckle(MZ), py: muzzleTop, pz: muzzleFront })
    .box(0.08, 0.16, 0.06, -0.1, 0.24, -0.06, ear).box(0.08, 0.16, 0.06, 0.1, 0.24, -0.06, ear)
    .box(0.16, 0.07, 0.07, 0, 0.18, 0.18, hair)
    .build();
  // ---- tail: a short dock and a long brush of hair
  const tail = new Shape(S).box(0.12, 0.14, 0.14, 0, 0, 0, coat).box(0.17, 0.72, 0.15, 0, -0.38, -0.03, hair).build();
  // ---- tack: a saddle on a red blanket with a gold diamond, stirrups; iron armour with gold rivets
  const LE = 0x7a4a26, LEL = 0x9a6236, LED = 0x5a341a, RED = 0xc23a30, GOLD = 0xf0c040;
  const leather: Paint = speckle(LE, [[LEL, 0.12], [LED, 0.1]]);
  const blanket: Paint = p => {
    speckle(RED, [[tone(RED, 1.1), 0.08]])(p);
    p.rect(0, p.h - 1, p.w, 1, GOLD);
    if (p.face === 'px' || p.face === 'nx') { const cx = p.w >> 1, cy = p.h >> 1; for (let d = 0; d <= 2; d++) { p.px(cx - d, cy - 2 + d, GOLD); p.px(cx + d, cy - 2 + d, GOLD); p.px(cx - d, cy + 2 - d, GOLD); p.px(cx + d, cy + 2 - d, GOLD); } p.px(cx, cy, 0xfff0b0); }
  };
  const iron: Paint = speckle(0xb8bcc8, [[0xd8dce6, 0.12], [0x8e94a4, 0.1]]);
  const saddle = new Shape(S)
    .box(0.68, 0.3, 0.72, 0, 1.3, -0.02, { all: blanket, py: speckle(RED) })
    .box(0.5, 0.08, 0.56, 0, 1.47, -0.02, { all: leather, py: both(leather, p => p.rect(1, 1, p.w - 2, 1, LEL)) })
    .box(0.2, 0.12, 0.1, 0, 1.55, 0.24, leather).box(0.4, 0.12, 0.08, 0, 1.55, -0.28, leather)
    .box(0.03, 0.4, 0.06, -0.355, 1.12, 0.2, speckle(LED)).box(0.03, 0.4, 0.06, 0.355, 1.12, 0.2, speckle(LED))
    .box(0.06, 0.05, 0.12, -0.36, 0.9, 0.2, iron).box(0.06, 0.05, 0.12, 0.36, 0.9, 0.2, iron)
    .build();
  const plate: Paint = both(iron, p => { for (let x = 1; x < p.w; x += 4) p.px(x, 1, GOLD); p.rect(0, p.h - 1, p.w, 1, 0x7a8090); });
  const armor = new Shape(S)
    .box(0.66, 0.42, 0.1, 0, 1.06, 0.76, plate)
    .box(0.66, 0.36, 0.5, 0, 1.12, 0.44, { all: plate, py: iron })
    .build();
  const armorNeck = new Shape(S).box(0.34, 0.6, 0.1, 0, 0.32, 0.22, plate).build();
  const armorHead = new Shape(S).box(0.3, 0.06, 0.46, 0, 0.17, 0.24, { all: iron, py: both(iron, p => star(p, p.w >> 1, p.h >> 1, GOLD, 0xfff0b0)) }).build();

  return {
    tex: S.tex,
    parts: [
      { name: 'body', geo: body, at: [0, 0, 0] },
      { name: 'neck', geo: neck, at: [0, 1.27, 0.58], rot: [0.62, 0, 0] },
      { name: 'head', geo: head, at: [0, 0.74, 0.04], rot: [0.18, 0, 0], parent: 'neck' },
      { name: 'tail', geo: tail, at: [0, 1.36, -0.74], rot: [0.32, 0, 0] },
      ...[[-0.2, 0.52], [0.2, 0.52], [-0.2, -0.52], [0.2, -0.52]].map(([x, z], i) => ({ name: 'leg' + i, geo: leg, at: [x, 0.8, z] })),
      { name: 'saddle', geo: saddle, at: [0, 0, 0] },
      { name: 'armor', geo: armor, at: [0, 0, 0] },
      { name: 'armorNeck', geo: armorNeck, at: [0, 0, 0], parent: 'neck' },
      { name: 'armorHead', geo: armorHead, at: [0, 0, 0], parent: 'head' },
    ],
  };
}
const kits = new Map<string, Kit>();
const kitKey = (seed: number) => `${coatOf(seed)}-${markOf(seed)}`;
function kitFor(key: string) {
  let k = kits.get(key);
  if (!k) { const [c, mk] = key.split('-').map(Number); k = horseKit(c, mk); kits.set(key, k); }
  return k;
}
KITS.horse = () => kitFor('0-0');

/** Builds (or rebuilds, for another coat) a horse's model, and shows its tack and size. */
function dress(m: Mob) {
  const hs = m.horse!;
  const key = kitKey(hs.seed);
  if (hs.kit !== key) {
    const g = m.group;
    for (const c of [...g.children]) g.remove(c);
    for (const x of m.mats) x.m.dispose();
    const kit = kitFor(key), model = new THREE.Group(), mat = skinMaterial(kit.tex);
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
    m.mats = [{ m: mat, c: new THREE.Color(1, 1, 1) }];
    m.legs = [0, 1, 2, 3].map(i => by['leg' + i]);
    m.parts = { model, body: by.body, head: by.head, tail: by.tail, arms: [], headZ: 0 };
    hs.p = { neck: by.neck, saddle: by.saddle, armor: by.armor, armorHead: by.armorHead, armorNeck: by.armorNeck, model };
    hs.kit = key;
  }
  const P = hs.p!;
  P.saddle.visible = hs.saddle; P.armor.visible = P.armorHead.visible = P.armorNeck.visible = hs.armor;
  P.model.scale.setScalar(hs.foal > 0 ? 0.62 : 1);
  const size = hs.foal > 0 ? FOAL : ADULT;
  m.body.w = size.w;
  if (!m.ridden) m.body.h = size.h;
}

function newState(seed: number): HorseState {
  return {
    seed, trust: 0, tamed: false, owner: '', saddle: false, armor: false, foal: 0, herd: 0,
    eatT: 0, healT: 0, joy: 0, speed: 0, charge: 0, charging: false, fallTop: null, push: 0,
    phase: Math.random() * 6, amp: 0, lastT: 0, step: 0, seatT: 0, ryaw: 0, lockT: 0,
  };
}

// ---------------------------------------------------------------- animation
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
/** Walk (four beats), trot (diagonal pairs) or gallop (front pair, back pair, rocking), by speed. */
function horseAnim(m: Mob, sp: number, t: number) {
  const hs = m.horse, P = m.parts;
  if (!hs || !P || !hs.p) return;
  const dt = Math.max(0, Math.min(0.1, t - (hs.lastT || t)));
  hs.lastT = t;
  const foal = hs.foal > 0 ? 1.35 : 1;
  const gallop = sp > 7.5, trot = !gallop && sp > 3.2;
  const freq = sp < 0.15 ? 0 : (gallop ? 2.1 : trot ? 1.5 + sp * 0.06 : 0.7 + sp * 0.3) * foal;
  hs.phase += dt * freq * Math.PI * 2;
  const want = sp < 0.15 ? 0 : gallop ? 0.85 : trot ? 0.6 : 0.42;
  hs.amp += (want - hs.amp) * Math.min(1, dt * 6);
  const off = gallop ? [0.45, 0.55, 0, 0.1] : trot ? [0, 0.5, 0.5, 0] : [0.25, 0.75, 0, 0.5];
  const air = m.ridden && !m.body.onGround && Math.abs(m.body.vy) > 1;
  m.legs.forEach((l, i) => {
    l.rotation.x = air ? (i < 2 ? -0.9 : 0.7) : Math.sin(hs.phase + off[i] * Math.PI * 2) * hs.amp;
  });
  const ph = t + m.id * 1.7, still = 1 - Math.min(1, sp);
  // grazing now and then while standing still (not with a rider)
  const graze = m.ridden ? 0 : Math.max(0, Math.sin(ph * 0.3) - 0.5) * 2 * still;
  const nod = Math.sin(hs.phase * 2) * (gallop ? 0.1 : 0.05) * Math.min(1, sp);
  hs.p.neck.rotation.x = 0.62 + graze * 1.1 + nod + (air ? -0.25 : 0) + (m.ridden ? 0.2 : 0);
  P.head!.rotation.x = 0.18 + graze * 0.3;
  hs.p.neck.rotation.y = Math.sin(ph * 0.5) * 0.18 * still * (1 - Math.min(1, graze));
  P.tail!.rotation.x = 0.32 + hs.amp * 0.55 + (air ? 0.4 : 0);
  P.tail!.rotation.z = Math.sin(ph * 1.4) * 0.22 * (1 - hs.amp);
  // the body rocks at a gallop and bobs at a trot; a happy little rear when it's just been tamed
  hs.joy = Math.max(0, hs.joy - dt);
  const rear = hs.joy > 0 ? Math.sin((1 - hs.joy / 1.2) * Math.PI) * 0.45 : 0;
  P.model.rotation.x = (gallop ? Math.sin(hs.phase) * 0.07 : 0) - rear + (air ? Math.max(-0.3, Math.min(0.3, -m.body.vy * 0.03)) : 0);
  P.model.position.y = (gallop ? Math.abs(Math.sin(hs.phase)) * 0.1 : trot ? Math.abs(Math.sin(hs.phase)) * 0.05 : 0) + rear * 0.6;
  P.model.position.z = rear * -0.4;
}
EXTRA_ANIM.horse = horseAnim;

// ---------------------------------------------------------------- mob list sync (entities.ts)
// extra numbers after the 10 every creature has (8 + farming.ts baby, love), so at indexes 10-12: [seed, flags (1 tamed, 2 saddle, 4 armour, 8 foal), trust]
MOB_SYNC.horse = {
  pack(m) { const hs = m.horse; return hs ? [hs.seed, (hs.tamed ? 1 : 0) | (hs.saddle ? 2 : 0) | (hs.armor ? 4 : 0) | (hs.foal > 0 ? 8 : 0), Math.round(hs.trust * 10) / 10] : []; },
  unpack(m, r) {
    if (r.length < 3) return;
    const [seed, flags, trust] = r;
    if (!m.horse || m.horse.seed !== seed) { m.horse = newState(seed); }
    const hs = m.horse;
    if (performance.now() > hs.lockT) {
      hs.tamed = !!(flags & 1); hs.saddle = !!(flags & 2); hs.armor = !!(flags & 4); hs.trust = trust;
    }
    hs.foal = flags & 8 ? 1 : 0;
    dress(m);
  },
};

// ---------------------------------------------------------------- sounds
const horseSfx = {
  /** A neigh: up, then a long wobbly fall, then a snort. Happy is higher and brighter. */
  whinny(vol = 0.16, happy = false) {
    const f = happy ? 1.25 : 1, k = 0.94 + Math.random() * 0.12;
    voice(620 * f * k, 1150 * f * k, 0.14, vol, 'sawtooth', 0, 10, 0, 2600);
    voice(1150 * f * k, 480 * f * k, 0.75, vol, 'sawtooth', 70, 14, 0.12, 2200);
    synthNoise(420, 0.7, 0.22, vol * 1.6, 0.9, 'lowpass');
  },
  snort(vol = 0.25) { synthNoise(380, 0.6, 0.2, vol, 0, 'lowpass'); synthNoise(650, 0.8, 0.12, vol * 0.6, 0.12, 'lowpass'); },
  /** One hoof on the ground; softer on grass and dirt. */
  clop(soft: boolean, vol = 0.3) {
    synthNoise(soft ? 520 : 1300, soft ? 1.4 : 3, 0.045, vol, 0);
    synthTone(soft ? 120 : 190, 0.05, vol * 0.5, 'triangle', -40);
  },
  munch() { for (let i = 0; i < 3; i++) synthNoise(700 + Math.random() * 400, 1, 0.05, 0.22, i * 0.13); },
  leather() { synthNoise(300, 2, 0.12, 0.3, 0); synthNoise(900, 4, 0.06, 0.15, 0.1); },
  clank() { synthTone(900, 0.12, 0.12, 'square', -300); synthNoise(2600, 5, 0.1, 0.2, 0.02); },
  thud() { synthNoise(160, 0.8, 0.2, 0.5, 0, 'lowpass'); },
};
IDLE_CALLS.horse = d => { const v = Math.max(0, 0.13 * (1 - d / 18)); if (v < 0.01) return; if (Math.random() < 0.45) horseSfx.whinny(v); else horseSfx.snort(v * 1.6); };

// ---------------------------------------------------------------- item art (textures.ts)
function saddleRows() {
  return ['', '', '', '....LLL.....LL', '...LllLL...Lll', '...LlllLLLLllL', '...LlllllllllL', '..RRRRRRRRRRRR', '..RrrrrrGrrrrR', '..RrrrrGgGrrrR', '..RrrrrrGrrrrR',
    '..YYYYYYYYYYYY', '......s', '......s', '.....iii'];
}
function armorRows() {
  return ['', '', '..........ii', '.........iIIi', '........iIIIi', '.......iIIIi', '..iiiiiiIIIi', '.iIIIIIIIIIi', '.iIgIIgIIgIi', '.iIIIIIIIIIi', '.iIIIIIIIIIi',
    '.iIiiiiiiiIi', '.iIi.....iIi', '.iii.....iii'];
}
addItemArt({
  saddle: { rows: saddleRows(), pal: { L: '#5a341a', l: '#9a6236', R: '#8a241c', r: '#c23a30', G: '#f0c040', g: '#fff0b0', Y: '#f0c040', s: '#5a341a', i: '#b8bcc8' }, outline: '#2a160a' },
  horse_armor: { rows: armorRows(), pal: { i: '#8e94a4', I: '#d8dce6', g: '#f0c040' }, outline: '#2a2c34' },
});

// ---------------------------------------------------------------- the manager
type Other = Game['others'] extends Map<string, infer O> ? O : never;

export class Horses {
  /** The horse you're riding. */
  mount: Mob | null = null;
  private t = 0; private spawnT = 3; private herds = 1;
  private prevSneak = false;
  private sayT = 0;
  private labels: { el: HTMLDivElement; text: string }[] = [];
  private chip: HTMLDivElement | null = null; private chipText = '';
  /** Your own legs, seen when you look down from the saddle. */
  private legs: THREE.Group | null = null; private legsKey = '';
  private tipShown = false;
  /** Guests: owners of tamed horses, from the host: the name to show, and the owner's player id if they're here. */
  private owners = new Map<number, { n: string; p: string }>();

  constructor(private game: Game) {}

  get riding() { return !!this.mount; }
  isHorse(m: Mob) { return m.kind === 'horse'; }
  private get puppet() { return this.game.ents.puppet; }
  private get guestLink() { return !!this.game.net?.isGuest && this.game.ents.puppet; }
  private myName() { return this.game.net ? this.game.settings.name || 'Friend' : ''; }
  private say(t: string, force = false) { const now = performance.now(); if (force || now - this.sayT > 2200) { this.sayT = now; this.game.ui.toast(t); } }
  private horseMobs() { return this.game.ents.mobs.filter(m => m.kind === 'horse' && !m.dead && m.horse); }
  /** What to call a horse in a message: its name once tamed. */
  nameOf(m: Mob) { return m.horse?.tamed ? horseName(m.horse.seed) : 'This wild horse'; }

  // ---------------------------------------------------------------- every frame (after the creatures moved)
  tick(dt: number) {
    const g = this.game;
    if (g.dim !== 0) { if (this.mount) this.dismount(false); this.hideUI(); return; }
    const now = performance.now();
    const daylight = g.dayLevel();
    // your own horse: drawn where ride() put it
    if (this.mount) this.pose(this.mount, daylight);
    this.t -= dt;
    if (this.t <= 0) {
      this.t = 1;
      // horses whose rider left or got off
      for (const m of this.horseMobs()) if (m.ridden && m !== this.mount && now - m.horse!.seatT > 1200) this.release(m);
      if (!this.puppet) this.second();
    }
    if (!this.puppet && !g.net?.isGuest) {
      this.spawnT -= dt;
      if (this.spawnT <= 0) { this.spawnT = 6; this.trySpawn(); }
    }
    this.drawLabels();
  }

  /** Once a second (whoever runs the creatures): herd centres, foals growing, tamed horses kept and brought back. */
  private second() {
    const g = this.game, live = this.horseMobs();
    const herds = new Map<number, { x: number; z: number; n: number }>();
    for (const m of live) {
      const hs = m.horse!;
      if (!m.brain) m.brain = (mm, dt) => this.think(mm, dt);
      if (hs.tamed || !hs.herd) continue;
      const h = herds.get(hs.herd) ?? { x: 0, z: 0, n: 0 };
      h.x += m.body.x; h.z += m.body.z; h.n++;
      herds.set(hs.herd, h);
    }
    for (const m of live) { const h = herds.get(m.horse!.herd); if (h && !m.horse!.tamed) { m.horse!.hx = h.x / h.n; m.horse!.hz = h.z / h.n; } }
    if (g.net?.isGuest) return; // guests running their own creatures (host elsewhere) don't keep tamed horses
    // keep the tamed horses in the save, and bring back ones that were left behind when you come near
    const recs = (g.save.horses ??= []);
    const bySeed = new Map(live.map(m => [m.horse!.seed, m]));
    for (const r of recs) {
      const m = bySeed.get(r.s);
      if (m) { this.record(m, r); continue; }
      const [x, y, z] = r.p;
      if (Math.hypot(x - g.body.x, z - g.body.z) > 56 || !g.world.isLoaded(Math.floor(x), Math.floor(z))) continue;
      const nm = g.ents.spawnMob('horse', x, y, z);
      const hs = nm.horse = newState(r.s);
      Object.assign(hs, { tamed: true, owner: r.o, saddle: !!r.sd, armor: !!r.ar, foal: r.f ?? 0 });
      nm.yaw = nm.dir = r.yaw; nm.hp = r.hp ?? HP;
      nm.brain = (mm, dt) => this.think(mm, dt);
      dress(nm);
    }
    // guests' screens: who owns which horse
    if (g.net && !g.net.isGuest && g.net.horse) {
      // [horse id, owner's name on screen, owner's player id if here]: never the owner key (it's private)
      const list = live.filter(m => m.horse!.tamed).map(m => [m.id, g.net!.nameForKey?.(m.horse!.owner) ?? (m.horse!.owner || g.settings.name || 'Host'), g.net!.idForKey?.(m.horse!.owner) ?? '']);
      if (list.length) g.net.horse([6, list]);
    }
  }
  private record(m: Mob, r: HorseSave) {
    const hs = m.horse!, b = m.body, q = (v: number) => Math.round(v * 10) / 10;
    r.p = [q(b.x), q(b.y + 0.05), q(b.z)]; r.yaw = q(m.yaw); r.o = hs.owner; r.hp = m.hp;
    if (hs.saddle) r.sd = 1; else delete r.sd;
    if (hs.armor) r.ar = 1; else delete r.ar;
    if (hs.foal > 0) r.f = Math.round(hs.foal); else delete r.f;
  }

  // ---------------------------------------------------------------- wild herds
  private trySpawn() {
    const g = this.game, w = g.world, gen = w.gen;
    if (!(gen instanceof Generator)) return;
    const p = g.body;
    const wild = this.horseMobs().filter(m => !m.horse!.tamed && Math.hypot(m.body.x - p.x, m.body.z - p.z) < 90).length;
    if (wild >= 7) return;
    const a = Math.random() * Math.PI * 2, r = 26 + Math.random() * 20;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    const bio = gen.biome(x, z);
    if (bio !== 'plains' && bio !== 'savanna' && !(bio === 'cherry' && Math.random() < 0.4)) return;
    if (Math.random() < 0.45) return;
    this.herd(x, z, 2 + Math.floor(Math.random() * 4));
  }
  /** A herd of n round (x, z); returns how many came. */
  private herd(x: number, z: number, n: number): number {
    const g = this.game, w = g.world, herd = this.herds++;
    let made = 0, mother = 0;
    for (let i = 0; i < n * 3 && made < n; i++) {
      const hx = Math.floor(x + (Math.random() - 0.5) * 6), hz = Math.floor(z + (Math.random() - 0.5) * 6);
      if (!w.isLoaded(hx, hz)) continue;
      const y = w.surface(hx, hz), ground = w.get(hx, y, hz);
      if (!isGrassy(ground) && ground !== B.dirt && ground !== B.sand) continue;
      if (w.get(hx, y + 1, hz) && !block(w.get(hx, y + 1, hz)).replaceable || w.get(hx, y + 2, hz)) continue;
      const foal = made >= 2 && Math.random() < 0.4;
      let seed = (Math.random() * 0x7fffffff) >>> 0;
      // a foal looks like its mother (same coat; markings of its own)
      if (foal) for (let k = 0; k < 40 && coatOf(seed) !== coatOf(mother); k++) seed = (Math.random() * 0x7fffffff) >>> 0;
      if (!made) mother = seed;
      const m = g.ents.spawnMob('horse', hx + 0.5, y + 1.05, hz + 0.5);
      const hs = m.horse = newState(seed);
      hs.herd = herd; hs.foal = foal ? GROW * (0.4 + Math.random() * 0.6) : 0;
      m.hp = HP;
      m.brain = (mm, dt) => this.think(mm, dt);
      dress(m);
      made++;
    }
    return made;
  }

  /** A horse's mind (host or single player): returns how fast it goes, and sets m.dir. */
  private think(m: Mob, dt: number): number {
    const g = this.game, hs = m.horse!, b = m.body;
    if (hs.foal > 0) { hs.foal -= dt; if (hs.foal <= 0) { hs.foal = 0; dress(m); } }
    hs.healT += dt;
    if (hs.healT > 8) { hs.healT = 0; if (m.hp < HP) m.hp++; }
    // the nearest player (you, or a friend in this world)
    let px = g.body.x, pz = g.body.z, pd = Math.hypot(px - b.x, pz - b.z), running = Math.hypot(g.body.vx, g.body.vz) > 5 && !this.mount, treat = treatValue(g.inv.held?.id ?? 0) > 0;
    for (const o of g.others.values()) {
      if ((o.dim ?? 0) !== 0) continue;
      const d = Math.hypot(o.tx - b.x, o.tz - b.z);
      if (d < pd) { pd = d; px = o.tx; pz = o.tz; running = false; treat = false; }
    }
    const away = Math.atan2(b.x - px, b.z - pz), toward = Math.atan2(px - b.x, pz - b.z);
    const wander = (sp: number) => {
      hs.wanderT = (hs.wanderT ?? 0) - dt;
      if (hs.wanderT <= 0) { hs.wanderT = 3 + Math.random() * 6; m.moving = Math.random() < 0.4; m.dir = Math.random() * Math.PI * 2; }
      return m.moving ? sp : 0;
    };
    if (hs.tamed) {
      // follows its owner about when they're near (but not too close), otherwise grazes
      const o = this.ownerPos(hs.owner);
      if (o) {
        const d = Math.hypot(o[0] - b.x, o[1] - b.z);
        if (d > 3.5 && d < 18) { m.dir = Math.atan2(o[0] - b.x, o[1] - b.z); return d > 9 ? 5.5 : 2.4; }
        if (d <= 3.5) { m.dir = Math.atan2(o[0] - b.x, o[1] - b.z); return 0; }
      }
      return wander(1);
    }
    // wild: hit, or someone running at it: off it goes
    const shy = hs.trust < needOf(hs.seed) * 0.5;
    if (running && pd < 9 && shy) m.flee = Math.max(m.flee, 2.5);
    if (m.flee > 0) { m.dir = away; return 7; }
    // a treat in your hand makes it curious: it looks at you (and comes closer once it knows you)
    if (treat && pd < 9) {
      m.dir = toward;
      return hs.trust > 0 && pd > 2.6 ? 1.3 : 0;
    }
    // too close for a shy horse that has never had a treat from you: steps away
    if (hs.trust <= 0 && pd < 2.5) { m.dir = away; return 1.6; }
    // stay with the herd
    if (hs.hx !== undefined && hs.hz !== undefined && Math.hypot(hs.hx - b.x, hs.hz - b.z) > 7) { m.dir = Math.atan2(hs.hx - b.x, hs.hz - b.z); return 2.2; }
    return wander(1.1);
  }
  /** Where a horse's owner is: you ('' or your name), or a friend in this world. */
  private ownerPos(owner: string): [number, number] | null {
    const g = this.game;
    if (!owner || !g.net || (g.net.isGuest && owner === g.settings.name)) return g.alive ? [g.body.x, g.body.z] : null;
    for (const [id, o] of g.others) if ((o.dim ?? 0) === 0 && g.net.keyOf?.(id) === owner) return [o.tx, o.tz];
    return null;
  }

  // ---------------------------------------------------------------- tapping a horse
  /** You tapped a horse (with what's in your hand). Always handles it (horses are never hit by a tap). */
  use(m: Mob): boolean {
    if (m.kind !== 'horse' || !m.horse) return false;
    const g = this.game, hs = m.horse, id = g.inv.held?.id ?? 0, name = horseName(hs.seed);
    const t = treatValue(id);
    if (t > 0) { this.feed(m, t); return true; }
    if (id === I.saddle || id === I.horse_armor) {
      const armor = id === I.horse_armor;
      if (!hs.tamed) { this.say('It doesn\'t trust you yet! Feed it treats (apples, wheat or hay) first.', true); return true; }
      if (hs.foal > 0) { this.say(`${name} is still a foal. Wait until it's grown up!`, true); return true; }
      if (armor ? hs.armor : hs.saddle) { this.say(`${name} already has ${armor ? 'armour' : 'a saddle'} on.`, true); return true; }
      if (armor) hs.armor = true; else hs.saddle = true;
      this.takeOne();
      if (armor) horseSfx.clank(); else horseSfx.leather();
      this.send(m, [armor ? 3 : 2, m.id, 1]);
      dress(m);
      this.say(armor ? `${name} has armour on: half the bumps hurt it now.` : `${name} is saddled! Tap ${name} to climb on.`, true);
      return true;
    }
    // shears take the saddle and armour off again
    if (id === I.shears && (hs.saddle || hs.armor) && hs.tamed) {
      for (const [on, item] of [[hs.saddle, I.saddle], [hs.armor, I.horse_armor]] as [boolean, number][]) if (on && g.inv.add(item, 1) > 0) g.ents.drop(item, 1, m.body.x, m.body.y + 1, m.body.z);
      if (hs.saddle) this.send(m, [2, m.id, 0]);
      if (hs.armor) this.send(m, [3, m.id, 0]);
      hs.saddle = hs.armor = false;
      horseSfx.leather();
      dress(m);
      return true;
    }
    if (!hs.tamed) { horseSfx.snort(0.2); this.say('This wild horse is shy. Walk up slowly and win its trust with treats: apples, wheat or hay!'); return true; }
    if (hs.foal > 0) { this.say(`${name} is still a foal. It'll be big enough to ride soon!`); return true; }
    if (!hs.saddle) { this.say(`Put a Saddle on ${name} to ride! (Craft one from 3 Leather and an Iron Bar.)`); return true; }
    if (this.mount) return true;
    if (m.ridden) { this.say(`Someone is riding ${name}.`); return true; }
    this.mountOn(m);
    return true;
  }
  private takeOne() {
    const g = this.game, s = g.inv.held;
    if (!s || g.creative) return;
    if (--s.n <= 0) g.inv.slots[g.inv.sel] = null;
    g.inv.changed();
  }
  /** Guests: tell the host (it owns the horses). The change is kept here a moment so the host's list doesn't flicker it back. */
  private send(m: Mob, d: unknown[]) {
    if (!this.guestLink) return;
    m.horse!.lockT = performance.now() + 2000;
    this.game.net?.horse?.(d);
  }

  private feed(m: Mob, v: number) {
    const g = this.game, hs = m.horse!;
    if (performance.now() < hs.eatT) { this.say(`${this.nameOf(m)} is still munching!`); return; }
    if (hs.tamed && m.hp >= HP && hs.foal <= 0 && !g.creative) { this.say(`${horseName(hs.seed)} isn't hungry. Treats make tamed horses feel better when they're hurt.`); return; }
    hs.eatT = performance.now() + 900;
    const item = g.inv.held!.id;
    this.takeOne();
    horseSfx.munch();
    this.hearts(m, hs.tamed ? 2 : 3);
    m.flee = 0;
    if (this.guestLink) {
      // the host decides; meanwhile the hearts row moves on here
      if (!hs.tamed) hs.trust = Math.min(needOf(hs.seed) - 0.01, hs.trust + v);
      this.send(m, [1, m.id, item]);
      return;
    }
    if (this.applyFeed(m, v, g.net?.isGuest ? this.myName() : '')) this.celebrate(m);
  }
  /** A treat (host or single player): trust, healing, a foal growing faster. True when it's just been tamed. */
  private applyFeed(m: Mob, v: number, owner: string): boolean {
    const hs = m.horse!;
    hs.eatT = performance.now() + 900; m.flee = 0;
    m.hp = Math.min(HP, m.hp + v * 4);
    if (hs.foal > 0) { hs.foal = Math.max(1, hs.foal - 60 * v); }
    if (hs.tamed) return false;
    hs.trust += v;
    if (hs.trust < needOf(hs.seed)) return false;
    hs.tamed = true; hs.trust = needOf(hs.seed); hs.owner = owner; hs.herd = 0;
    const g = this.game;
    if (!g.net?.isGuest) (g.save.horses ??= []).push({ s: hs.seed, p: [m.body.x, m.body.y, m.body.z], yaw: m.yaw, o: hs.owner });
    return true;
  }
  /** It trusts you now! */
  private celebrate(m: Mob) {
    const g = this.game, hs = m.horse!, name = horseName(hs.seed);
    hs.joy = 1.2;
    horseSfx.whinny(0.2, true);
    sfx.levelUp();
    this.hearts(m, 12);
    g.input.haptic('medium');
    g.ui.toast(`${name} trusts you now! 🐴`);
    setTimeout(() => {
      if (!g.inv.count([I.saddle])) g.ui.toast(`Craft a Saddle (3 Leather + an Iron Bar) to ride ${name}!`);
      else g.ui.toast(`Tap ${name} with the Saddle to put it on.`);
    }, 3000);
  }

  /** Holding to hit a horse (or an arrow): it's never hurt. A wild one runs off; a tamed one just snorts. */
  hit(m: Mob, fromX: number, fromZ: number) {
    const hs = m.horse;
    m.hp = HP;
    if (!hs) return;
    if (hs.tamed) { horseSfx.snort(0.25); this.say(`${horseName(hs.seed)} doesn't like that!`); return; }
    m.hurt = 0.2;
    horseSfx.whinny(0.15);
    if (this.puppet) return; // the host's game makes it run (net 'hit')
    m.flee = 6;
    const dx = m.body.x - fromX, dz = m.body.z - fromZ, l = Math.hypot(dx, dz) || 1;
    m.body.vx = dx / l * 4; m.body.vz = dz / l * 4; m.body.vy = 3;
  }

  // ---------------------------------------------------------------- riding
  private mountOn(m: Mob) {
    const g = this.game, hs = m.horse!;
    this.mount = m;
    m.ridden = true;
    hs.speed = 0; hs.charge = 0; hs.charging = false; hs.fallTop = null; hs.push = 0;
    m.body.h = RIDDEN_H;
    m.body.vx = m.body.vz = 0;
    m.dir = m.yaw;
    m.skipRay = true;
    g.flying = false;
    this.prevSneak = g.input.sneak;
    horseSfx.whinny(0.16, true);
    this.send(m, [4, m.id, 1]);
    this.seatRider();
    g.ui.hud();
    if (!this.tipShown) {
      this.tipShown = true;
      g.ui.toast(g.input.touch ? 'Ride with the arrows, ⤒ jumps (hold it for a big leap). Tap Get off to climb down.'
        : 'W to ride (hold it to gallop), Space jumps (hold it for a big leap), Shift gets off.');
    }
  }
  /** Climb down (beside the horse, if there's room). place = false: just let go (portals, fainting). */
  dismount(place = true) {
    const m = this.mount, g = this.game;
    if (!m) return;
    this.mount = null;
    this.release(m);
    if (this.legs) this.legs.visible = false;
    this.send(m, [4, m.id, 0]);
    if (place && !m.dead) {
      const b = m.body, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw);
      const spots: [number, number][] = [[fz * 1.25, -fx * 1.25], [-fz * 1.25, fx * 1.25], [-fx * 1.6, -fz * 1.6], [fx * 1.6, fz * 1.6]];
      let done = false;
      for (const dy of [0, 1]) {
        for (const [ox, oz] of spots) {
          const t: Body = { x: b.x + ox, y: Math.floor(b.y + 0.01) + dy + 0.01, z: b.z + oz, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, onGround: false, hitWall: false };
          if (stuck(g.world, t) || !hasFloor(g.world, t, t.x, t.z)) continue;
          g.teleport(t.x, t.y, t.z); done = true; break;
        }
        if (done) break;
      }
      if (!done) g.teleport(b.x, b.y + 1.65, b.z); // nowhere to step down: hop off the top
    }
    g.body.vx = g.body.vz = 0;
    g.ui.hud();
  }
  /** Lets a horse go back to walking about by itself. */
  private release(m: Mob) {
    m.ridden = false; m.skipRay = false;
    if (m.horse) m.body.h = (m.horse.foal > 0 ? FOAL : ADULT).h;
    m.body.vx = m.body.vz = 0;
  }

  /** Riding (from Game.updatePlayer): moves the horse from your controls and keeps you in the saddle. */
  ride(dt: number, menu: boolean) {
    const g = this.game, m = this.mount, inp = g.input;
    if (!m) return;
    if (m.dead || !g.alive || g.dim !== 0) { this.dismount(false); return; }
    // getting off: the sneak key (a new press: a touch sneak left switched on doesn't count), or B on a controller
    if (inp.sneak && !this.prevSneak && !menu) { this.prevSneak = true; this.dismount(); return; }
    this.prevSneak = inp.sneak;
    const hs = m.horse!, b = m.body, w = g.world;
    if (dt > 0) {
      const fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw), rx = Math.cos(g.yaw), rz = -Math.sin(g.yaw);
      const mx = fx * inp.move.z + rx * inp.move.x, mz = fz * inp.move.z + rz * inp.move.x;
      const ml = Math.hypot(mx, mz);
      const inWater = w.get(Math.floor(b.x), Math.floor(b.y + 0.5), Math.floor(b.z)) === B.water;
      let target = 0;
      const back = inp.move.z < -0.3 && Math.abs(inp.move.x) < 0.5;
      if (back) { target = -2.2; hs.push = 0; }
      else if (ml > 0.2) {
        // turn toward where you're steering: quick at a walk, wider at a gallop
        const want = Math.atan2(mx, mz), diff = wrap(want - m.yaw);
        const rate = 5 - 2.4 * Math.min(1, Math.abs(hs.speed) / GALLOP);
        m.yaw = wrap(m.yaw + Math.max(-rate * dt, Math.min(rate * dt, diff)));
        // a walk that builds up into a gallop the longer you keep going (straight away with sprint)
        hs.push = Math.min(2, hs.push + dt);
        const along = Math.max(0, Math.cos(diff));
        target = (inp.sprint ? GALLOP : WALK + (GALLOP - WALK) * Math.min(1, hs.push / 1.8)) * Math.min(1, ml) * (0.35 + 0.65 * along);
      } else hs.push = Math.max(0, hs.push - dt * 3);
      if (inWater) target *= 0.42;
      target *= g.boosts?.speedMul?.() ?? 1; // Speedy Feet / a sugar rush speeds the horse up too (boosts.ts)
      hs.speed += (target - hs.speed) * Math.min(1, dt * (Math.abs(target) > Math.abs(hs.speed) ? 1.8 : 3.5));
      if (Math.abs(hs.speed) < 0.05 && !target) hs.speed = 0;
      const k = b.onGround || inWater ? 1 : 0.15; // not much steering in the air
      b.vx += (Math.sin(m.yaw) * hs.speed - b.vx) * Math.min(1, dt * 10 * k);
      b.vz += (Math.cos(m.yaw) * hs.speed - b.vz) * Math.min(1, dt * 10 * k);
      // jumping: a tap jumps about 2 blocks; holding charges a bigger leap (let go to jump)
      if (inp.jumpPressed && b.onGround && !inWater) { hs.charging = true; hs.charge = 0; }
      if (hs.charging) {
        if (inp.jump) hs.charge = Math.min(0.8, hs.charge + dt);
        else {
          hs.charging = false;
          if (b.onGround) {
            const c = hs.charge / 0.8;
            b.vy = Math.sqrt(2 * GRAV * (2.15 + 1.25 * c));
            hs.speed = Math.max(hs.speed, 3 + 4 * c);
            horseSfx.snort(0.2); sfx.whoosh();
            g.exhaust(0.1);
          }
        }
      }
      if (inWater) {
        // horses swim: they float with their back out of the water and paddle slowly
        const deep = w.get(Math.floor(b.x), Math.floor(b.y + 1.1), Math.floor(b.z)) === B.water;
        const want = deep ? 1.6 : -0.3;
        b.vy += (want - b.vy) * Math.min(1, dt * 3);
        if (b.hitWall && ml > 0.3) b.vy = 6; // climbing out onto the bank
      } else { b.vy -= GRAV * dt; b.vy = Math.max(b.vy, -55); }
      const ox = b.x, oz = b.z;
      // a whole block of step-up: it walks up 1-block ledges by itself
      move(w, b, dt, 1.05);
      // falls hurt the horse a little (half with armour), never the rider
      if (!b.onGround && !inWater) hs.fallTop = Math.max(hs.fallTop ?? b.y, b.y);
      else {
        if (hs.fallTop !== null && b.onGround) {
          const fall = hs.fallTop - b.y;
          if (fall > 4.5) {
            const dmg = Math.max(1, Math.round((fall - 4) * (hs.armor ? 0.3 : 0.6)));
            m.hp = Math.max(1, m.hp - dmg); m.hurt = 0.3;
            horseSfx.whinny(0.15); horseSfx.thud();
          } else if (fall > 1.2) horseSfx.clop(false, 0.4);
        }
        hs.fallTop = null;
      }
      // hooves: two beats a stride at a trot, a three-beat roll at a gallop
      const moved = Math.hypot(b.x - ox, b.z - oz);
      if (b.onGround && moved > 0.001) {
        hs.step += moved;
        const sp = moved / dt, every = sp > 7.5 ? 1.15 : sp > 3.2 ? 0.95 : 0.8;
        if (hs.step > every) {
          hs.step = 0;
          const under = w.get(Math.floor(b.x), Math.floor(b.y - 0.05), Math.floor(b.z));
          const soft = isGrassy(under) || under === B.dirt || under === B.sand || under === B.snow;
          horseSfx.clop(soft, 0.28);
          if (sp > 7.5) { setTimeout(() => horseSfx.clop(soft, 0.22), 70); setTimeout(() => horseSfx.clop(soft, 0.26), 140); }
          else if (sp > 3.2) setTimeout(() => horseSfx.clop(soft, 0.2), 110);
        }
      }
      hs.healT += dt;
      if (hs.healT > 8) { hs.healT = 0; if (m.hp < HP) m.hp++; }
    }
    m.dir = m.yaw;
    // guests: the host's list must not drag it back
    m.tx = b.x; m.ty = b.y; m.tz = b.z; m.tyaw = m.yaw;
    this.seatRider();
  }
  /** Puts you in the saddle (with a little bounce at a trot or gallop). */
  private seatRider() {
    const g = this.game, m = this.mount!, b = m.body, hs = m.horse!;
    const sp = Math.hypot(b.vx, b.vz), bounce = b.onGround ? Math.abs(Math.sin(hs.phase)) * (sp > 7.5 ? 0.09 : sp > 3.2 ? 0.05 : 0) : 0;
    g.body.x = b.x; g.body.y = b.y + SEAT + bounce; g.body.z = b.z;
    g.body.vx = b.vx; g.body.vy = b.vy; g.body.vz = b.vz;
    g.body.onGround = false; // no head-bob from walking: the bounce above is the horse's
  }
  /** Your position message: the horse you're on and its heading (other games seat it under you). */
  posExtra(): number[] {
    const m = this.mount;
    return m ? [m.id, Math.round(m.yaw * 100) / 100] : [];
  }

  /** Draws a horse that's moved here (yours, or one under a friend): legs, its place, its light. */
  private pose(m: Mob, daylight: number) {
    const b = m.body, now = performance.now() / 1000;
    horseAnim(m, Math.hypot(b.vx, b.vz), now);
    m.hurt = Math.max(0, m.hurt - 1 / 60);
    m.group.position.set(b.x, b.y, b.z);
    m.group.rotation.y = m.yaw;
    const [sky, bl] = lightAt(this.game.world, b.x, b.y + 1, b.z);
    const br = Math.max(0.12, Math.max(sky * (0.2 + 0.8 * daylight), bl));
    for (const x of m.mats) { x.m.color.copy(x.c).multiplyScalar(br); if (m.hurt > 0) x.m.color.lerp(HURT_RED, 0.5); }
    if (m === this.mount) this.drawLegs(m, br);
  }
  /** Your legs either side of the saddle, for when you look down. */
  private drawLegs(m: Mob, br: number) {
    const g = this.game, look = myAppearance(g), key = look.join(',');
    if (!this.legs) {
      this.legs = avatar(look);
      for (const c of this.legs.children) c.visible = c.name === 'legL' || c.name === 'legR';
      g.renderer.scene.add(this.legs);
    } else if (this.legsKey !== key) restyle(this.legs, look); // your trousers and shoes (avatar.ts)
    this.legsKey = key;
    const L = this.legs;
    L.visible = g.view === 0; // in the third-person views your whole body sits on the horse instead (seatSelf)
    L.position.set(g.body.x, g.body.y, g.body.z);
    L.rotation.y = m.yaw + Math.PI;
    sitLegs(L);
    (L.userData.mat as THREE.MeshBasicMaterial).color.setScalar(br);
  }

  /** A friend says they're riding a horse (from updateOthers): seat it under their avatar, and them on it. */
  seat(o: Other, dt: number) {
    const m = this.game.ents.mobs.find(x => x.id === o.ride && x.kind === 'horse' && !x.dead);
    if (!m || !m.horse || m === this.mount) return;
    const hs = m.horse;
    if (!m.ridden) { m.ridden = true; m.skipRay = true; m.body.h = RIDDEN_H; hs.ryaw = o.rideYaw ?? m.yaw; }
    hs.seatT = performance.now();
    hs.ryaw += wrap((o.rideYaw ?? hs.ryaw) - hs.ryaw) * Math.min(1, dt * 10);
    const b = m.body, nx = o.x, ny = o.y - SEAT, nz = o.z;
    b.vx = (nx - b.x) / Math.max(dt, 1e-3); b.vz = (nz - b.z) / Math.max(dt, 1e-3); b.vy = (ny - b.y) / Math.max(dt, 1e-3);
    b.onGround = Math.abs(b.vy) < 1;
    b.x = nx; b.y = ny; b.z = nz;
    m.tx = nx; m.ty = ny; m.tz = nz; m.yaw = m.tyaw = m.dir = hs.ryaw;
    this.pose(m, this.game.dayLevel());
    // the friend sits astride, facing where the horse goes; their head still turns where they look
    o.group.rotation.y = hs.ryaw + Math.PI;
    sitLegs(o.group);
    const head = o.group.getObjectByName('head');
    if (head) head.rotation.y = Math.max(-1.3, Math.min(1.3, wrap(o.yaw - hs.ryaw - Math.PI)));
    for (const n of ['armL', 'armR']) { const a = o.group.getObjectByName(n); if (a) { a.rotation.x = -0.5; a.rotation.z = 0; } }
  }
  /** A friend got off (or left): their avatar stands normally again. */
  unseat(o: Other) { standUp(o.group); }
  /** Camera views (game.ts updateSelf): sits your own third-person body astride the horse you ride, facing where it
   *  goes, head turned where you look. False when you're not riding (and a body that was riding stands again). */
  seatSelf(gr: THREE.Object3D): boolean {
    const m = this.mount;
    if (!m) { if (gr.userData.rode) { standUp(gr); gr.userData.rode = false; } return false; }
    gr.userData.rode = true;
    gr.rotation.y = m.yaw + Math.PI;
    sitLegs(gr);
    const head = gr.getObjectByName('head');
    if (head) head.rotation.y = Math.max(-1.3, Math.min(1.3, wrap(this.game.yaw - m.yaw - Math.PI)));
    return true;
  }

  // ---------------------------------------------------------------- multiplayer messages ('horse')
  /** [op, horse id, value]: 1 a treat (value = item), 2 saddle on/off, 3 armour on/off, 4 riding on/off (to the host);
   *  5 it trusts you now, 7 someone else is on it (to a guest); 6 owners [[id, name, owner's player id]...] (to everyone;
   *  older hosts send no player id). */
  recv(from: string, d: unknown) {
    const g = this.game;
    if (!Array.isArray(d)) return;
    const op = d[0];
    if (op === 6) {
      if (!g.net?.isGuest || !Array.isArray(d[1])) return;
      for (const r of d[1] as unknown[]) if (Array.isArray(r) && typeof r[0] === 'number' && typeof r[1] === 'string') this.owners.set(r[0], { n: r[1].slice(0, 24), p: typeof r[2] === 'string' ? r[2].slice(0, 64) : '' });
      return;
    }
    const m = g.ents.mobs.find(x => x.id === d[1] && x.kind === 'horse' && !x.dead);
    if (!m || !m.horse) return;
    const hs = m.horse;
    if (g.net?.isGuest) {
      if (op === 5) { hs.tamed = true; hs.trust = needOf(hs.seed); this.celebrate(m); }
      if (op === 7 && this.mount === m) { this.dismount(); this.say('Someone is already riding that horse!', true); }
      return;
    }
    // the host: a friend's tap
    const on = d[2] === 1;
    if (op === 1) {
      const v = treatValue(typeof d[2] === 'number' ? d[2] : 0);
      if (v > 0 && this.applyFeed(m, v, g.net?.keyOf?.(from) ?? g.net?.nameOf?.(from) ?? 'Friend')) g.net?.horse?.([5, m.id], from);
    } else if (op === 2 && hs.tamed) { hs.saddle = on; dress(m); }
    else if (op === 3 && hs.tamed) { hs.armor = on; dress(m); }
    else if (op === 4 && on && this.mount === m) g.net?.horse?.([7, m.id], from);
  }
  /** Who owns a tamed horse, for its label ('' = you). */
  private ownerLabel(m: Mob): string {
    const g = this.game, hs = m.horse!;
    if (!g.net) return '';
    if (g.net.isGuest) {
      const o = this.owners.get(m.id);
      if (!o || (o.p ? o.p === g.net.myId : o.n === g.settings.name)) return '';
      return o.n;
    }
    if (!hs.owner) return '';
    return g.net.nameForKey?.(hs.owner) ?? hs.owner;
  }
  /** Host: a friend's horses go from one owner key to another (net.ts: their name -> their player key). */
  rekey(from: string, to: string): boolean {
    const g = this.game;
    if (!from || !to || from === to) return false;
    let n = 0;
    for (const m of this.horseMobs()) if (m.horse!.tamed && m.horse!.owner === from) { m.horse!.owner = to; n++; }
    for (const r of g.save.horses ?? []) if (r.o === from) { r.o = to; n++; }
    return n > 0;
  }

  // ---------------------------------------------------------------- hearts, labels, the riding chip
  private hearts(m: Mob, n: number) {
    const g = this.game, ui = document.getElementById('ui');
    if (!ui) return;
    const top = m.body.y + (m.horse!.foal > 0 ? 1.3 : 2.1);
    const p = new THREE.Vector3(m.body.x, top, m.body.z).project(g.renderer.camera);
    if (p.z > 1) return;
    const x = (p.x + 1) / 2 * innerWidth, y = (1 - p.y) / 2 * innerHeight;
    for (let i = 0; i < n; i++) {
      const h = document.createElement('div');
      h.className = 'hheart';
      h.textContent = '♥';
      h.style.setProperty('--x', `${Math.round(x + (Math.random() - 0.5) * (n > 4 ? 90 : 40))}px`);
      h.style.setProperty('--y', `${Math.round(y + (Math.random() - 0.5) * 30)}px`);
      h.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 60)}px`);
      h.style.animationDelay = `${(i * (n > 4 ? 0.05 : 0.12)).toFixed(2)}s`;
      ui.appendChild(h);
      setTimeout(() => h.remove(), 1600 + i * 60);
    }
  }
  /** Small labels over horses near you: wild ones show their trust as hearts, tamed ones their name. */
  private drawLabels() {
    const g = this.game, ui = document.getElementById('ui');
    if (!ui) return;
    const cam = g.renderer.camera, menu = g.ui.menuOpen();
    const treat = treatValue(g.inv.held?.id ?? 0) > 0;
    const want: { m: Mob; d: number }[] = [];
    if (!menu && g.alive) for (const m of g.ents.mobs) {
      if (m.kind !== 'horse' || m.dead || !m.horse || m === this.mount) continue;
      const d = Math.hypot(m.body.x - g.body.x, m.body.y - g.body.y, m.body.z - g.body.z);
      const hs = m.horse;
      if (hs.tamed ? d < 12 : d < 9 && (hs.trust > 0 || treat)) want.push({ m, d });
    }
    want.sort((a, b) => a.d - b.d);
    const v = new THREE.Vector3();
    for (let i = 0; i < 4; i++) {
      let L = this.labels[i];
      const it = want[i];
      if (!it) { if (L) L.el.style.display = 'none'; continue; }
      if (!L) { L = { el: document.createElement('div'), text: '' }; L.el.className = 'hlabel'; ui.appendChild(L.el); this.labels[i] = L; }
      const m = it.m, hs = m.horse!;
      v.set(m.body.x, m.body.y + (hs.foal > 0 ? 1.25 : 2.05) + (m.ridden ? 1.4 : 0), m.body.z).project(cam);
      if (v.z > 1 || Math.abs(v.x) > 1.1 || Math.abs(v.y) > 1.1) { L.el.style.display = 'none'; continue; }
      let text: string;
      if (hs.tamed) { const o = this.ownerLabel(m); text = `🐴 ${horseName(hs.seed)}${o ? ` <small>(${o})</small>` : ''}`; }
      else {
        const need = needOf(hs.seed), have = Math.floor(hs.trust + 1e-3);
        text = '<b>' + '♥'.repeat(Math.min(need, have)) + '</b><i>' + '♥'.repeat(Math.max(0, need - have)) + '</i>';
      }
      if (text !== L.text) { L.text = text; L.el.innerHTML = text; }
      L.el.style.display = 'block';
      L.el.style.transform = `translate(-50%,-100%) translate(${Math.round((v.x + 1) / 2 * innerWidth)}px, ${Math.round((1 - v.y) / 2 * innerHeight)}px)`;
    }
    // riding: your horse's name and how it's feeling, at the top
    const m = this.mount;
    if (m && !menu) {
      if (!this.chip) { this.chip = document.createElement('div'); this.chip.className = 'horsechip'; ui.appendChild(this.chip); }
      const full = Math.ceil(m.hp / (HP / 5));
      const text = `🐴 ${horseName(m.horse!.seed)} <b>${'♥'.repeat(full)}</b><i>${'♥'.repeat(5 - full)}</i>`;
      if (text !== this.chipText) { this.chipText = text; this.chip.innerHTML = text; }
      this.chip.style.display = 'block';
    } else if (this.chip) this.chip.style.display = 'none';
  }
  private hideUI() {
    for (const L of this.labels) L.el.style.display = 'none';
    if (this.chip) this.chip.style.display = 'none';
  }

  // ---------------------------------------------------------------- dev helpers (window.__gc.game.horses)
  /** Dev: a herd in front of you (whatever the biome). */
  debugHerd(n = 4) {
    if (!import.meta.env.DEV) return 0;
    const g = this.game, fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw);
    return this.herd(g.body.x + fx * 9, g.body.z + fz * 9, n);
  }
  /** Dev: the horses near you. */
  debug() {
    if (!import.meta.env.DEV) return [];
    return this.horseMobs().map(m => ({ id: m.id, name: horseName(m.horse!.seed), x: Math.round(m.body.x), y: Math.round(m.body.y), z: Math.round(m.body.z), trust: m.horse!.trust, need: needOf(m.horse!.seed), tamed: m.horse!.tamed, saddle: m.horse!.saddle, foal: m.horse!.foal > 0, coat: kitKey(m.horse!.seed), hp: m.hp }));
  }
}
const HURT_RED = new THREE.Color(0xff3030);

/** Back on its feet after riding: head straight, legs together. */
function standUp(gr: THREE.Object3D) {
  const head = gr.getObjectByName('head');
  if (head) head.rotation.y = 0;
  for (const n of ['legL', 'legR']) { const l = gr.getObjectByName(n); if (l) { l.rotation.z = 0; l.position.x = n === 'legL' ? -0.13 : 0.13; } }
}
/** An avatar sitting astride: legs out to the sides of the horse and a little forward. */
function sitLegs(gr: THREE.Object3D) {
  for (const [n, s] of [['legL', -1], ['legR', 1]] as const) {
    const l = gr.getObjectByName(n);
    if (!l) continue;
    l.position.x = 0.36 * s;
    l.rotation.set(-0.45, 0, 0.32 * s);
  }
}

