// Village folk: friendly blocky people who live in the villages (world/villages.ts). Each has a job
// and an outfit to match (Farmer, Smith, Librarian, Shepherd, Fisher, Builder). By day they walk
// between home, work and the well and stop to chat; at night (and in the rain) they go home. Their
// jobs show: the farmer harvests and replants wheat, the smith's furnace glows, the builder puts back
// missing blocks of the village. Tap one to swap things with them (ui/menus.ts openTrade).
//
// Cheap on old tablets: the host's game runs them like other creatures (entities.ts calls `brain`),
// with plain steering toward a few waypoints (door, porch, a ring round the well) and a small grid
// search only when they get stuck. Far away ones think twice a second. Guests just see them move.

import * as THREE from 'three';
import { B, isSolid } from './blocks';
import { I } from './items';
import { Mob, MobKind, MOBS, VillagerKind, KITS, EXTRA_ANIM, Kit, Skin, Shape, Paint, Paints, Pen, speckle, both, tone, Target } from './entities';
import { Generator, H } from './world/gen';
import { House, Farm, Place, Village, Job, XZ, REGION, regionVillage, villageAt, houseFrame } from './world/villages';
import { World, pk } from './world/world';
import { hash3, rng } from './noise';
import { sfx } from './audio';
import type { Game } from './game';

export const FOLK: VillagerKind[] = ['farmer', 'smith', 'librarian', 'shepherd', 'fisher', 'builder', 'hairdresser'];
export const isFolk = (k: MobKind): k is VillagerKind => (FOLK as string[]).includes(k);
export const JOB_NAME: Record<Job, string> = { farmer: 'Farmer', smith: 'Smith', librarian: 'Librarian', shepherd: 'Shepherd', fisher: 'Fisher', builder: 'Builder', hairdresser: 'Hairdresser' };
export const JOB_ICON: Record<Job, string> = { farmer: '🌾', smith: '🔨', librarian: '📚', shepherd: '🐑', fisher: '🎣', builder: '🧱', hairdresser: '💇' };
const NAMES = ['Poppy', 'Bramble', 'Pip', 'Hazel', 'Clover', 'Juniper', 'Basil', 'Maple', 'Rowan', 'Tilly', 'Otto', 'Mabel', 'Wren', 'Fig', 'Barley', 'Nutmeg',
  'Pebble', 'Sorrel', 'Thistle', 'Willow', 'Cobble', 'Dot', 'Acorn', 'Marigold'];

// ---------------------------------------------------------------- looks
interface Outfit { skin: number; hair: number; brow: number; glasses?: boolean; beard?: number; shirt: Paint; sleeve: number; body: Paints; legs: Paints; hat: (s: Shape) => void; extra?: (s: Shape) => void }

function cloth(c: number): Paint { return speckle(c, [[tone(c, 1.08), 0.1], [tone(c, 0.9), 0.1]]); }
/** A smiling (or sad) face, 12 x 12 pixels. */
function face(o: Outfit, sad: boolean): Paint {
  return p => {
    speckle(o.skin, [[tone(o.skin, 0.95), 0.08]])(p);
    p.rect(0, 0, p.w, 2, o.hair); p.px(0, 2, o.hair); p.px(1, 2, o.hair); p.px(p.w - 1, 2, o.hair); p.px(p.w - 2, 2, o.hair);
    if (sad) { p.px(2, 4, o.brow); p.px(3, 4, o.brow); p.px(4, 3, o.brow); p.px(7, 3, o.brow); p.px(8, 4, o.brow); p.px(9, 4, o.brow); }
    else for (const x of [2, 3, 4, 7, 8, 9]) p.px(x, 3, o.brow);
    if (o.glasses) {
      const G = 0xd8b040;
      for (const x0 of [2, 6]) { p.rect(x0, 4, 4, 1, G); p.rect(x0, 7, 4, 1, G); p.px(x0, 5, G); p.px(x0, 6, G); p.px(x0 + 3, 5, G); p.px(x0 + 3, 6, G); }
    }
    for (const x0 of [3, 7]) { p.rect(x0, 5, 2, 2, 0x221a1e); p.px(x0, 5, 0xffffff); }
    p.px(5, 7, tone(o.skin, 0.85)); p.px(6, 7, tone(o.skin, 0.85));
    if (o.beard !== undefined) { p.rect(1, 9, 10, 3, o.beard); p.rect(2, 8, 8, 1, o.beard); }
    p.px(2, 8, 0xf0a090); p.px(9, 8, 0xf0a090);
    const M = 0x9a3a3a;
    if (sad) { p.px(3, 10, M); p.px(8, 10, M); for (let x = 4; x <= 7; x++) p.px(x, 9, M); p.px(9, 7, 0x8ad0ff); p.px(9, 8, 0x8ad0ff); }
    else { p.px(3, 8, M); p.px(8, 8, M); for (let x = 4; x <= 7; x++) p.px(x, 9, M); p.px(5, 9, 0xe07070); p.px(6, 9, 0xe07070); }
  };
}
function headSide(o: Outfit, front: 'left' | 'right'): Paint {
  return p => {
    speckle(o.skin, [[tone(o.skin, 0.95), 0.08]])(p);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const back = front === 'right' ? x < p.w - 4 : x > 3;
      if (y < 2 || (back && y < 7)) p.px(x, y, (x + y) % 4 ? o.hair : tone(o.hair, 1.15));
    }
    p.px(front === 'right' ? p.w - 5 : 4, 6, tone(o.skin, 0.85));
    if (o.beard !== undefined) p.rect(front === 'right' ? p.w - 3 : 0, 8, 3, 4, o.beard);
  };
}

function outfitKit(o: Outfit, seed: number): () => Kit {
  return () => {
    const S = new Skin(256, seed);
    const skin = speckle(o.skin, [[tone(o.skin, 0.95), 0.08]]), hair = speckle(o.hair, [[tone(o.hair, 1.15), 0.2]]);
    const head = new Shape(S, 24).box(0.5, 0.5, 0.48, 0, 0.25, 0, { all: skin, pz: face(o, false), px: headSide(o, 'left'), nx: headSide(o, 'right'), nz: hair, py: hair, ny: skin });
    o.hat(head);
    const sad = new Shape(S, 24).box(0.5, 0.5, 0.012, 0, 0.25, 0.246, { all: skin, pz: face(o, true) }).build();
    const body = new Shape(S, 24).box(0.52, 0.72, 0.3, 0, 1.08, 0, o.body);
    o.extra?.(body);
    const sl = o.sleeve;
    const arm = new Shape(S, 24).box(0.22, 0.68, 0.22, 0, -0.34, 0, { all: (p: Pen) => { cloth(sl)(p); p.rect(0, p.h - 4, p.w, 4, o.skin); p.rect(0, p.h - 5, p.w, 1, tone(sl, 0.8)); }, py: cloth(sl), ny: skin }).build();
    const leg = new Shape(S, 24).box(0.24, 0.72, 0.26, 0, -0.36, 0, o.legs).build();
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body.build(), at: [0, 0, 0] },
        { name: 'head', geo: head.build(), at: [0, 1.44, 0] },
        { name: 'sad', geo: sad, at: [0, 0, 0], parent: 'head' },
        { name: 'armL', geo: arm, at: [-0.37, 1.4, 0] }, { name: 'armR', geo: arm, at: [0.37, 1.4, 0] },
        { name: 'leg0', geo: leg, at: [-0.13, 0.72, 0] }, { name: 'leg1', geo: leg, at: [0.13, 0.72, 0] },
      ],
    };
  };
}
/** Trousers with shoes at the bottom. */
const trousers = (c: number, shoe = 0x3a2a22): Paints => ({ all: (p: Pen) => { cloth(c)(p); p.rect(0, p.h - 2, p.w, 2, shoe); }, py: cloth(c), ny: speckle(shoe) });
/** A shirt with something drawn on the front. */
const top = (c: number, front: Paint, back?: Paint): Paints => ({ all: cloth(c), pz: both(cloth(c), front), ...(back ? { nz: both(cloth(c), back) } : {}) });

const OUTFITS: Record<VillagerKind, Outfit> = {
  // straw hat, checked shirt and dungarees
  farmer: (() => {
    const SH = 0xc8504a, OV = 0x4a6ab0, STRAW = 0xe8c860;
    const plaid: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x % 4 === 0 || y % 4 === 0) ? 0xf0e0c8 : (x + y) % 2 ? SH : tone(SH, 0.9)); };
    const overalls: Paint = p => { plaid(p); p.rect(0, 9, p.w, p.h - 9, OV); p.rect(2, 0, 2, 9, OV); p.rect(p.w - 4, 0, 2, 9, OV); p.rect(2, 9, p.w - 4, 1, tone(OV, 1.2)); p.px(2, 8, 0xe0c060); p.px(p.w - 3, 8, 0xe0c060); p.rect(4, 11, 4, 3, tone(OV, 0.85)); };
    const straw = speckle(STRAW, [[0xd8b040, 0.25], [0xf6e08a, 0.15]]);
    return {
      skin: 0xe8b48a, hair: 0x8a5a30, brow: 0x5a3a20, shirt: plaid, sleeve: SH,
      body: { all: overalls, py: plaid, ny: cloth(OV) }, legs: trousers(OV, 0x5a3a22),
      hat: s => { s.box(0.86, 0.05, 0.86, 0, 0.52, 0, straw).box(0.52, 0.16, 0.52, 0, 0.62, 0, { all: both(straw, p => p.rect(0, p.h - 2, p.w, 2, 0xb04030)), py: straw }); },
    };
  })(),
  // leather apron over a grey shirt, a red headband
  smith: (() => {
    const SH = 0x7a7f88, AP = 0x6a4428;
    const apron: Paint = p => { p.rect(2, 3, p.w - 4, p.h - 3, AP); p.rect(2, 3, p.w - 4, 1, tone(AP, 1.25)); p.px(3, 1, AP); p.px(p.w - 4, 1, AP); p.px(3, 2, AP); p.px(p.w - 4, 2, AP); p.rect(4, 9, 4, 3, tone(AP, 0.8)); p.px(5, 10, 0xb0b0b8); p.px(6, 10, 0xb0b0b8); };
    return {
      skin: 0x8d5a3b, hair: 0x2a1a14, brow: 0x1a100c, shirt: cloth(SH), sleeve: SH,
      body: top(SH, apron), legs: { all: (p: Pen) => { cloth(0x4a3a30)(p); p.rect(0, p.h - 2, p.w, 2, 0x22201e); }, pz: (p: Pen) => { cloth(0x4a3a30)(p); p.rect(0, 0, p.w, 6, AP); p.rect(0, p.h - 2, p.w, 2, 0x22201e); } },
      hat: s => { s.box(0.53, 0.08, 0.51, 0, 0.4, 0, speckle(0xc03a30, [[0xd84a40, 0.2]])); },
    };
  })(),
  // a long purple robe with gold trim, round glasses and a little cap
  librarian: (() => {
    const RB = 0x6a4aa8, GOLD = 0xe0c060;
    const robe: Paint = p => { cloth(RB)(p); p.rect(0, p.h - 4, p.w, 1, GOLD); p.rect((p.w >> 1) - 1, 0, 2, p.h - 4, tone(RB, 0.85)); p.px(p.w >> 1, 2, GOLD); p.px(p.w >> 1, 5, GOLD); };
    return {
      skin: 0xf0c8a8, hair: 0xd8d8d8, brow: 0xb0b0b0, glasses: true, shirt: robe, sleeve: RB,
      body: { all: robe, py: cloth(RB), ny: cloth(RB) }, legs: { all: (p: Pen) => { cloth(RB)(p); p.rect(0, p.h - 4, p.w, 1, GOLD); p.rect(0, p.h - 2, p.w, 2, 0x3a2a40); }, ny: speckle(0x3a2a40) },
      hat: s => { s.box(0.52, 0.1, 0.5, 0, 0.55, 0, { all: both(cloth(RB), p => p.rect(0, p.h - 1, p.w, 1, GOLD)), py: both(cloth(RB), p => p.px(p.w >> 1, p.h >> 1, GOLD)) }); },
    };
  })(),
  // a woolly vest over a brown tunic and a green hood
  shepherd: (() => {
    const TU = 0x8a6a40, W = 0xeee8dc, HOOD = 0x4a8a3a;
    const wool: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, ((x + (y >> 1) * 2) & 3) === 1 ? 0xd5ccbc : p.rnd() < 0.08 ? 0xfcf9f2 : W); };
    const vest: Paint = p => { wool(p); p.rect((p.w >> 1) - 1, 0, 2, p.h, TU); p.rect(0, p.h - 3, p.w, 1, 0x5a4026); };
    return {
      skin: 0xd8a07a, hair: 0xc87a3a, brow: 0x9a5a28, shirt: vest, sleeve: TU,
      body: { all: wool, pz: vest, py: wool }, legs: trousers(0x6a5a40, 0x4a3220),
      hat: s => { s.box(0.54, 0.14, 0.52, 0, 0.53, 0, { all: cloth(HOOD), py: cloth(HOOD) }).box(0.54, 0.34, 0.08, 0, 0.32, -0.27, cloth(HOOD)); },
    };
  })(),
  // a yellow raincoat and rain hat, blue trousers, a big white beard
  fisher: (() => {
    const RC = 0xf0c030;
    const coat: Paint = p => { cloth(RC)(p); for (let y = 2; y < p.h - 1; y += 3) p.px(p.w >> 1, y, 0x8a6a10); p.rect(0, 0, p.w, 1, tone(RC, 0.85)); };
    return {
      skin: 0xf0c090, hair: 0xe8e8e8, brow: 0xd0d0d0, beard: 0xf4f4f4, shirt: coat, sleeve: RC,
      body: { all: cloth(RC), pz: coat }, legs: trousers(0x3a5a8a, 0x2a2a30),
      hat: s => { s.box(0.52, 0.14, 0.52, 0, 0.56, 0, cloth(RC)).box(0.66, 0.04, 0.72, 0, 0.5, -0.05, cloth(tone(RC, 0.9))); },
    };
  })(),
  // a hard hat, an orange vest with a yellow stripe and a tool belt
  builder: (() => {
    const SH = 0x4a7ac0, VE = 0xf07a20, ST = 0xf8e040, HAT = 0xf8d030;
    const vest: Paint = p => { p.rect(0, 0, 3, p.h, VE); p.rect(p.w - 3, 0, 3, p.h, VE); p.rect(0, 6, p.w, 2, ST); p.rect(0, p.h - 3, p.w, 2, 0x3a2a20); p.px(3, p.h - 3, 0xd0d0d8); p.px(p.w - 4, p.h - 3, 0xf0c030); };
    return {
      skin: 0x6a4028, hair: 0x1a1410, brow: 0x0e0a08, shirt: vest, sleeve: SH,
      body: top(SH, vest, p => { p.rect(0, 0, p.w, p.h - 3, VE); p.rect(0, 6, p.w, 2, ST); p.rect(0, p.h - 3, p.w, 2, 0x3a2a20); }), legs: trousers(0x6a5038, 0x2a2020),
      hat: s => { s.box(0.54, 0.16, 0.54, 0, 0.57, 0, speckle(HAT, [[tone(HAT, 1.1), 0.2]])).box(0.54, 0.04, 0.14, 0, 0.5, 0.31, speckle(tone(HAT, 0.92))); },
    };
  })(),
  // the hairdresser (world/salon.ts, ui/wardrobe.ts): a pink smock with scissors and a comb in the pocket, hair up in a big bun
  hairdresser: (() => {
    const SM = 0xf08ab8, TEAL = 0x3ab8b0, HAIR = 0x8a3a6a;
    const smock: Paint = p => { cloth(SM)(p); p.rect(0, 0, p.w, 2, TEAL); p.rect(3, 9, 6, 4, tone(SM, 0.85)); p.px(4, 8, 0xd8d8e0); p.px(5, 8, 0xd8d8e0); p.px(4, 7, 0xd8d8e0); p.px(7, 7, 0x3a3a44); p.px(7, 8, 0x3a3a44); p.rect(0, p.h - 3, p.w, 1, TEAL); };
    return {
      skin: 0xf0c8a8, hair: HAIR, brow: 0x5a2040, shirt: smock, sleeve: TEAL,
      body: top(SM, smock), legs: trousers(0x2a2a3a, 0xd03a6a),
      hat: s => { s.box(0.52, 0.1, 0.5, 0, 0.53, 0, speckle(HAIR, [[tone(HAIR, 1.15), 0.2]])).box(0.24, 0.2, 0.24, 0, 0.66, -0.06, speckle(HAIR, [[tone(HAIR, 1.15), 0.25]])).box(0.26, 0.04, 0.04, 0, 0.6, -0.18, speckle(0xffd23d)); },
    };
  })(),
};
FOLK.forEach((k, i) => { KITS[k] = outfitKit(OUTFITS[k], 300 + i); });

// ---------------------------------------------------------------- moving about (also on guests)
type Pose = 'idle' | 'walk' | 'work' | 'farm' | 'read' | 'fish' | 'chat' | 'sleep';
interface Look { pose: Pose; act: number; sad: number; happy: number; sadPart?: THREE.Object3D | null }
const LOOK = new WeakMap<Mob, Look>();
const lookOf = (m: Mob) => { let l = LOOK.get(m); if (!l) { l = { pose: 'idle', act: 0, sad: 0, happy: 0 }; LOOK.set(m, l); } return l; };
function folkAnim(m: Mob, sp: number, t: number) {
  const P = m.parts!, L = lookOf(m), [armL, armR] = P.arms, head = P.head!;
  if (L.sadPart === undefined) L.sadPart = P.model.getObjectByName('sad') ?? null;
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
  smith: [T([['iron_bar', 3], ['coal', 2]], ['iron_pickaxe', 1]), T([['iron_bar', 2], ['coal', 2]], ['iron_sword', 1]), T([['iron_bar', 1], ['coal', 1]], ['iron_shovel', 1]),
    T([['iron_bar', 2], ['coal', 1]], ['iron_axe', 1]), T([['iron_ore', 4], ['coal', 2]], ['iron_bar', 4]), T([['coal', 3]], ['torch', 8]), T([['iron_bar', 4], ['leather', 2]], ['iron_chestplate', 1])],
  librarian: [T([['paper', 3]], ['book', 1]), T([['book', 3]], ['bookshelf', 1]), T([['book', 2]], ['hanging_lamp', 1]), T([['sparkdust', 3]], ['lamp', 1]),
    T([['glass', 3]], ['window_pane', 6]), T([['feather', 2], ['paper', 2]], ['book', 2])],
  shepherd: [T([['wool_white', 1], ['dye_red', 1]], ['wool_red', 2]), T([['wool_white', 1], ['dye_blue', 1]], ['wool_blue', 2]), T([['wool_white', 1], ['dye_yellow', 1]], ['wool_yellow', 2]),
    T([['wheat_item', 4]], ['wool_white', 2]), T([['wool_white', 3], ['oak_planks', 3]], ['bed_item', 1]), T([['wool_white', 2]], ['string', 4]), T([['wool_white', 1], ['dye_black', 1]], ['wool_black', 2])],
  fisher: [T([['string', 2]], ['cooked_meat', 2]), T([['bread', 2]], ['cooked_chicken', 2]), T([['raw_meat', 3], ['coal', 1]], ['cooked_meat', 3]),
    T([['bucket', 1]], ['water_bucket', 1]), T([['seeds', 6]], ['lily', 2]), T([['raw_chicken', 3], ['coal', 1]], ['cooked_chicken', 3])],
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
interface Mind {
  v: Village; i: number; job: Job; home: House; seed: number;
  route: [number, number][]; goal: string; task: string; taskT: number;
  /** Where to look when standing still (a block to face). */
  look: XZ | null;
  stuck: number; lastD: number; checkT: number; clock: number; speed: number;
  chat: Mob | null; chatT: number; scared: number; workT: number;
  crop: XZ | null; lit: [number, number, number] | null;
}
interface VillagerSave { p: [number, number, number] }

export class Villagers {
  /** Village key -> its folk while they're out (spawned). */
  private live = new Map<string, Mob[]>();
  private minds = new Map<Mob, Mind>();
  private t = 0;
  constructor(private game: Game) {}

  private get gen(): Generator | null { const g = this.game.world.gen; return this.game.dim === 0 && g instanceof Generator && !g.flat ? g : null; }
  isVillager(m: Mob) { return isFolk(m.kind); }

  /** Every frame (host or anyone running creatures): bring folk out near villages, keep their places saved. */
  tick(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1;
    const g = this.game, gen = this.gen;
    // forget folk that went (too far away, or the world changed)
    for (const [k, list] of this.live) {
      this.remember(k, list);
      if (list.every(m => m.dead)) { for (const m of list) this.leave(m); this.live.delete(k); }
    }
    if (!gen || g.ents.puppet) return;
    const px = g.body.x, pz = g.body.z, rx = Math.floor(px / REGION), rz = Math.floor(pz / REGION);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const v = regionVillage(gen, rx + dx, rz + dz);
      if (!v || this.live.has(v.key) || Math.hypot(v.x - px, v.z - pz) > 60) continue;
      this.spawn(v);
    }
  }
  /** Save where each of a village's folk is. */
  private remember(key: string, list: Mob[]) {
    const s = this.game.save;
    if (this.game.net?.isGuest) return;
    const rec = (s.villagers ??= {})[key] ?? [];
    list.forEach((m, i) => { if (!m.dead) rec[i] = { p: [Math.round(m.body.x * 10) / 10, Math.round(m.body.y * 10) / 10, Math.round(m.body.z * 10) / 10] }; });
    s.villagers[key] = rec;
  }
  private leave(m: Mob) {
    const st = this.minds.get(m);
    if (st?.lit) this.furnace(st, false);
    this.minds.delete(m);
  }
  private spawn(v: Village) {
    const w = this.game.world;
    if (!w.isLoaded(v.x, v.z)) return;
    const saved = (this.game.save.villagers?.[v.key] ?? []) as VillagerSave[];
    // every spot they'll appear on must be loaded
    const spots = v.folk.map((f, i) => {
      const p = saved[i]?.p;
      if (p && p.every(Number.isFinite) && p[1] > 0 && p[1] < H) return p;
      const h = v.houses[f.house], r = restOf(h);
      return [r[0] + 0.5, h.y + 1.05, r[1] + 0.5] as [number, number, number];
    });
    if (!spots.every(p => w.isLoaded(Math.floor(p[0]), Math.floor(p[2])))) return;
    const list = v.folk.map((f, i) => {
      const [x, y, z] = spots[i];
      const m = this.game.ents.spawnMob(f.job, x, y, z);
      const seed = (v.seed + i * 977) >>> 0;
      this.minds.set(m, {
        v, i, job: f.job, home: v.houses[f.house], seed, route: [], goal: '', task: '', taskT: hash3(i, 1, 2, seed) * 6,
        look: null, stuck: 0, lastD: 99, checkT: 0, clock: 0, speed: 0, chat: null, chatT: 0, scared: 0, workT: 0, crop: null, lit: null,
      });
      m.brain = (mm, dt) => this.think(mm, dt);
      return m;
    });
    this.live.set(v.key, list);
  }

  /** Night-time Gloomlings and Mudlumps chase folk who are out of doors (they just run home). */
  targets(daylight: number): Target[] {
    if (daylight > 0.4) return [];
    const out: Target[] = [];
    for (const [m, st] of this.minds) if (!m.dead && !placeAt(st.v, m.body.x, m.body.z)) out.push({ id: `vil:${m.id}`, x: m.body.x, y: m.body.y, z: m.body.z, heldId: 0, alive: true });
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
  /** Name, job and today's trades of one of the folk (works on guests too, from the village plan). */
  info(m: Mob): FolkInfo | null {
    if (!isFolk(m.kind)) return null;
    const st = this.minds.get(m);
    let seed = st?.seed ?? 0;
    if (!st) {
      const gen = this.gen, v = gen ? villageAt(gen, Math.floor(m.body.x), Math.floor(m.body.z), 40) : null;
      const i = v ? v.folk.findIndex(f => f.job === m.kind) : -1;
      seed = v && i >= 0 ? (v.seed + i * 977) >>> 0 : m.id * 7919;
    }
    const job = m.kind as Job;
    return { name: NAMES[Math.floor(hash3(seed, 3, 7, 11) * NAMES.length)], job, seed, trades: tradesFor(job, seed, this.game.day) };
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
    const far = Math.hypot(b.x - g.body.x, b.z - g.body.z) > 40;
    st.clock += dt;
    if (far && st.clock < 0.5) return st.speed;
    const step = st.clock; st.clock = 0;
    st.taskT -= step; st.scared -= step; st.chatT -= step; st.workT -= step;
    const L = lookOf(m);

    const day = g.dayLevel(), night = day < 0.3, rainy = g.weather.rain > 0.6;
    if (st.taskT <= 0) { st.task = this.pickTask(st); st.taskT = 18 + hash3(st.seed, g.day, Math.floor(st.taskT * 10), 5) * 25 + Math.random() * 8; }
    const want = st.scared > 0 || night || rainy ? 'home' : st.chatT > 0 ? st.goal : st.task;
    if (want !== st.goal) this.setGoal(m, st, want);

    // walking
    if (st.route.length) {
      if (st.lit) this.furnace(st, false);
      const [tx, tz] = st.route[0];
      const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      if (d < (st.route.length === 1 ? 0.5 : 0.4)) { st.route.shift(); st.stuck = 0; st.lastD = 99; return st.speed = 0.3; }
      this.door(st, tx, tz, d);
      // climb out of water onto the bank; jump a little higher than animals (up a whole block)
      if (b.hitWall && g.world.get(Math.floor(b.x), Math.floor(b.y + 0.3), Math.floor(b.z)) === B.water) b.y += 0.6;
      else if (b.hitWall && b.vy > 6 && b.vy < 8) b.vy = 8.4;
      st.checkT -= step;
      if (st.checkT <= 0) {
        st.checkT = 1.5;
        if (st.lastD - d < 0.3) this.unstick(m, st, tx, tz);
        st.lastD = d;
      }
      m.dir = Math.atan2(dx, dz);
      L.pose = 'walk';
      return st.speed = (st.scared > 0 ? 2.6 : MOBS[m.kind].speed) * Math.min(1, d + 0.3);
    }
    // arrived: do the thing
    st.speed = 0;
    this.atGoal(m, st, night);
    if (st.look) m.dir = Math.atan2(st.look[0] + 0.5 - b.x, st.look[1] + 0.5 - b.z);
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
    let target: XZ = restOf(st.home), into: Place | null = st.home;
    if (goal === 'well') {
      const a = Math.random() * Math.PI * 2;
      target = [v.x + Math.cos(a) * 2.6 - 0.5, v.z + Math.sin(a) * 2.6 - 0.5]; into = null;
    } else if (goal === 'visit') {
      const h = v.houses[Math.floor(Math.random() * v.houses.length)];
      target = h.porch; into = null;
    } else if (goal === 'work') {
      const w = this.workSpot(m, st);
      target = w.at; into = w.into;
    }
    st.route = this.routeTo(m, st, target, into);
    // housemates don't stand in exactly the same spot
    const last = st.route[st.route.length - 1];
    if (last) last[st.i % 2 ? 0 : 1] += (st.i % 4 < 2 ? 0.35 : -0.35);
  }

  /** Where a job is done (and the house or farm it's in, if any). */
  private workSpot(m: Mob, st: Mind): { at: XZ; into: Place | null } {
    const v = st.v;
    const byKind = (k: House['kind']) => (st.home.kind === k ? st.home : v.houses.find(h => h.kind === k));
    switch (st.job) {
      case 'farmer': {
        const f = nearestFarm(v, st.home);
        if (f) return { at: f.inside, into: f };
        break;
      }
      case 'smith': case 'librarian': {
        const h = byKind(st.job === 'smith' ? 'smithy' : 'library');
        if (h?.work) return { at: h.work, into: h };
        break;
      }
      case 'fisher':
        if (v.water) return { at: [v.water.x, v.water.z], into: null };
        return { at: [v.x + 3, v.z], into: null }; // no water near: by the well
      case 'shepherd': {
        const sheep = this.game.ents.mobs.filter(s => s.kind === 'sheep' && Math.hypot(s.body.x - v.x, s.body.z - v.z) < 40);
        if (sheep.length) { const s = sheep[Math.floor(Math.random() * sheep.length)]; return { at: [Math.floor(s.body.x + 1.5), Math.floor(s.body.z)], into: null }; }
        return { at: [st.home.porch[0] + Math.round((Math.random() - 0.5) * 6), st.home.porch[1] + Math.round((Math.random() - 0.5) * 6)], into: null };
      }
      case 'builder': {
        const h = v.houses[Math.floor(Math.random() * v.houses.length)];
        return { at: h.porch, into: null };
      }
    }
    void m;
    return { at: st.home.porch, into: null };
  }

  /** Waypoints: out through the door, round the well, in through the next door. Cell coords in, centres out. */
  private routeTo(m: Mob, st: Mind, target: XZ, into: Place | null): [number, number][] {
    const v = st.v, b = m.body, pts: [number, number][] = [];
    const c = (p: XZ): [number, number] => [p[0] + 0.5, p[1] + 0.5];
    const cur = placeAt(v, b.x, b.z);
    if (cur && cur !== into) pts.push(c(cur.inside), c(cur.door), c(cur.porch));
    if (!into || cur !== into) {
      const from: [number, number] = pts.length ? pts[pts.length - 1] : [b.x, b.z];
      const to = c(into ? into.porch : target);
      pts.push(...ringLeg(v, from, to));
      if (into) pts.push(c(into.porch), c(into.door), c(into.inside));
    }
    pts.push(c(target));
    return pts;
  }

  /** Open a closed door that's in the way (doors in villages are left open for the folk). */
  private door(st: Mind, tx: number, tz: number, d: number) {
    if (d > 2.2) return;
    const w = this.game.world, x = Math.floor(tx), z = Math.floor(tz);
    const p = [...st.v.houses].find(h => h.door[0] === x && h.door[1] === z);
    if (!p) return;
    const y = p.y + 1;
    if (w.get(x, y, z) !== B.door || w.getMeta(x, y, z) & 4) return;
    w.set(x, y, z, B.door, w.getMeta(x, y, z) | 4);
    if (w.get(x, y + 1, z) === B.door) w.set(x, y + 1, z, B.door, w.getMeta(x, y + 1, z) | 4);
    sfx.door();
  }

  /** Not getting closer: find a way with a small grid search, or (failing that) just hop there. */
  private unstick(m: Mob, st: Mind, tx: number, tz: number) {
    st.stuck++;
    const b = m.body;
    if (st.stuck <= 2) {
      const path = gridPath(this.game.world, Math.floor(b.x), Math.floor(b.y + 0.2), Math.floor(b.z), Math.floor(tx), Math.floor(tz));
      if (path && path.length > 1) { st.route.splice(0, 0, ...path.slice(1, -1)); return; }
    }
    if (st.stuck >= 3) {
      const gen = this.gen, cx = Math.floor(tx), cz = Math.floor(tz);
      const y = gen ? standY(this.game.world, cx, gen.height(cx, cz) - 4, cz) : null;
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
        const h = st.home.kind === 'smithy' ? st.home : v.houses.find(x => x.kind === 'smithy');
        if (h?.face) { st.look = h.face; L.pose = 'work'; if (h.furnace && !st.lit) { st.lit = h.furnace; this.furnace(st, true); } } else L.pose = 'idle';
        return;
      }
      case 'librarian': {
        const h = v.houses.find(x => x.kind === 'library');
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
      case 'builder': {
        L.pose = 'idle';
        if (st.workT > 0) return;
        st.workT = 4;
        const h = placeAt(v, m.body.x, m.body.z, 2) as House | null;
        if (h?.solid?.length && this.repair(m, st, h)) { L.pose = 'farm'; L.act = performance.now() / 1000 + 1; }
        else if (Math.random() < 0.5) st.goal = ''; // on to another house
        return;
      }
    }
  }

  /** Builder: put back a missing wall or roof block of a house (from the village plan). */
  private repair(m: Mob, st: Mind, h: House): boolean {
    const w = this.game.world, s = h.solid, n = s.length / 5, g = this.game;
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
  /** Dev builds: the nearest village centre (searching regions around you). */
  nearest(want?: 'desert' | 'plains' | 'savanna' | 'water'): { x: number; y: number; z: number; houses: number; desert: boolean; bio: string } | null {
    const gen = this.gen;
    if (!gen) return null;
    const rx = Math.floor(this.game.body.x / REGION), rz = Math.floor(this.game.body.z / REGION);
    let best: Village | null = null, bd = 1e9;
    for (let r = 0; r <= 8 && !best; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const v = regionVillage(gen, rx + dx, rz + dz);
      if (!v || (want === 'desert' && !v.desert) || (want === 'plains' && v.bio !== 'plains') || (want === 'savanna' && v.bio !== 'savanna') || (want === 'water' && !v.houses.some(h => h.kind === 'fishery'))) continue;
      const d = Math.hypot(v.x - this.game.body.x, v.z - this.game.body.z);
      if (d < bd) { bd = d; best = v; }
    }
    return best ? { x: best.x, y: best.y, z: best.z, houses: best.houses.length, desert: best.desert, bio: best.bio } : null;
  }
  /** Dev builds: fly to the nearest village (creative). */
  goVillage(dx = 0, dy = 20, dz = 0, want?: 'desert' | 'plains' | 'savanna' | 'water') {
    if (!import.meta.env.DEV) return null;
    const v = this.nearest(want);
    if (!v) return null;
    this.game.flying = true;
    this.game.teleport(v.x + 0.5 + dx, v.y + dy, v.z + 0.5 + dz);
    return v;
  }
  /** Dev/testing: the village plan near you and its folk. */
  debug() {
    if (!import.meta.env.DEV) return null;
    const gen = this.gen;
    const v = gen ? villageAt(gen, Math.floor(this.game.body.x), Math.floor(this.game.body.z), 40) : null;
    return { v, folk: [...this.minds].map(([m, s]) => ({ id: m.id, job: s.job, goal: s.goal, x: m.body.x, y: m.body.y, z: m.body.z, route: s.route.length, pose: lookOf(m).pose })) };
  }
}

// ---------------------------------------------------------------- helpers
/** Where folk stand at home: by the bed, out of the way. */
function restOf(h: House): XZ {
  const at = houseFrame(h);
  return at(Math.floor(h.w / 2), h.kind === 'library' ? h.d - 3 : h.d - 2);
}
function placeAt(v: Village, x: number, z: number, pad = 0): Place | null {
  for (const p of [...v.houses, ...v.farms]) if (x >= p.minX - pad && x < p.maxX + 1 + pad && z >= p.minZ - pad && z < p.maxZ + 1 + pad) return p;
  return null;
}
function nearestFarm(v: Village, h: House): Farm | null {
  let best: Farm | null = null, bd = 1e9;
  for (const f of v.farms) { const d = Math.hypot(f.door[0] - h.door[0], f.door[1] - h.door[1]); if (d < bd) { bd = d; best = f; } }
  return best;
}
/** From one outdoor point to another: straight, unless the well is in the way; then round it (the paths meet there). */
function ringLeg(v: Village, a: [number, number], b: [number, number]): [number, number][] {
  const cx = v.x + 0.5, cz = v.z + 0.5, R = 3.6;
  const ex = b[0] - a[0], ez = b[1] - a[1], l2 = ex * ex + ez * ez || 1;
  const t = Math.max(0, Math.min(1, ((cx - a[0]) * ex + (cz - a[1]) * ez) / l2));
  if (Math.hypot(a[0] + ex * t - cx, a[1] + ez * t - cz) > 3.2) return [];
  const aa = Math.atan2(a[1] - cz, a[0] - cx), ab = Math.atan2(b[1] - cz, b[0] - cx);
  let d = ab - aa;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 4)));
  const out: [number, number][] = [];
  for (let k = 0; k <= n; k++) { const t = aa + (d * k) / n; out.push([cx + Math.cos(t) * R, cz + Math.sin(t) * R]); }
  return out;
}
const passable = (w: World, x: number, y: number, z: number) => { const id = w.get(x, y, z); return !isSolid[id] || (id === B.door && (w.getMeta(x, y, z) & 4) !== 0); };
const standable = (w: World, x: number, y: number, z: number) => passable(w, x, y, z) && passable(w, x, y + 1, z) && isSolid[w.get(x, y - 1, z)] === 1 && w.get(x, y - 1, z) !== B.fence;
/** The lowest place to stand in a column from a little under the ground up (a house floor, not its roof), or null. */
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
