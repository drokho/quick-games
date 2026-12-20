// A player's blocky body, dressed: boy or girl, skin, hair style and colour, the six wardrobe slots
// (clothesData.ts) and any armour worn over them. Still six meshes (head, body, arms, legs): hair,
// hats, skirts, capes and shoes are extra boxes merged into those meshes, and every look is painted
// into one small texture. Each different look is made once and kept (by its key), so friends who
// dress the same share it, and old tablets never rebuild it twice.
//
// A look travels as a short list of numbers (an "appearance", see `appearanceOf`), so friends in
// multiplayer see your outfit without any free text. `avatar(colour)` (the old way) still works: the
// default outfit with a shirt in that colour.

import * as THREE from 'three';
import { Skin, Shape, Paint, Pen, tone } from './entities';
import { CLOTHES, HAIR_STYLES, HAIR_COLORS, SKIN_TONES, CLOTH_COLORS, ARMOR_LOOKS, Look, defaultLook, hairOf, WEAR_SLOTS } from './clothesData';
import { itemDef } from './items';
import type { Slot } from './world/world';

/** [1, girl, skin, hair style, hair colour, shirt colour (hex), (clothing index + 1, colour) x 6, armour (0 none, 1-4) x 4] */
export type Appearance = number[];
const LEN = 22;

/** The appearance of a player: looks, their own colour (the plain shirt), worn clothes and armour. */
export function appearanceOf(look: Look | undefined, color: string | number, wear: Slot[] = [], armor: Slot[] = []): Appearance {
  const l = look ?? defaultLook();
  const hex = typeof color === 'number' ? color : new THREE.Color(color).getHex();
  const a: Appearance = [1, l.girl ? 1 : 0, l.skin, hairOf(l), l.hc, hex];
  for (let i = 0; i < 6; i++) {
    const s = wear[i], cl = s ? itemDef(s.id).cloth : undefined;
    if (s && cl && cl.slot === WEAR_SLOTS[i]) a.push(cl.i + 1, s.d ?? CLOTHES[cl.i].color);
    else a.push(0, 0);
  }
  for (let i = 0; i < 4; i++) {
    const s = armor[i], key = s ? itemDef(s.id).key : '';
    a.push(ARMOR_LOOKS.findIndex(x => key.startsWith(x.key + '_')) + 1);
  }
  return a;
}
/** A look from the network: only small whole numbers in range, or null. */
export function cleanAppearance(v: unknown): Appearance | null {
  if (!Array.isArray(v) || v.length < LEN || v[0] !== 1) return null;
  const n = (i: number, hi: number) => { const x = v[i]; return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= hi ? x : 0; };
  const a: Appearance = [1, n(1, 1), n(2, SKIN_TONES.length - 1), n(3, HAIR_STYLES.length - 1), n(4, HAIR_COLORS.length - 1), n(5, 0xffffff)];
  for (let i = 0; i < 6; i++) {
    const ci = n(6 + i * 2, CLOTHES.length);
    a.push(ci && CLOTHES[ci - 1].slot === WEAR_SLOTS[i] ? ci : 0, n(7 + i * 2, CLOTH_COLORS.length - 1));
  }
  for (let i = 0; i < 4; i++) a.push(n(18 + i, ARMOR_LOOKS.length));
  return a;
}

// ---------------------------------------------------------------- painting
const GOLD = 0xffd23d, GOLDD = 0xc89820, WHITE = 0xf8f6f2, INK = 0x24202c;
const mixc = (a: number, b: number, t: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
  return (f(16) << 16) | (f(8) << 8) | f(0);
};
const lt = (c: number) => mixc(c, 0xffffff, 0.28);
const dk = (c: number) => tone(c, 0.74);
/** Fabric: a colour with a few lighter and darker threads. */
const fabric = (c: number): Paint => p => {
  const L = mixc(c, 0xffffff, 0.1), D = tone(c, 0.9);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const r = p.rnd(); p.px(x, y, r < 0.06 ? L : r < 0.14 ? D : c); }
};
const sparkle = (rate = 0.035): Paint => p => {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const r = p.rnd(); if (r < rate) p.px(x, y, r < rate * 0.35 ? 0xfff6c0 : 0xffffff); }
};
/** Only some rows of a face (y0 inclusive to y1 exclusive). */
const rows = (y0: number, y1: number, paint: Paint): Paint => p => {
  const sub: Pen = { ...p, px: (x, y, c) => { if (y >= y0 && y < y1) p.px(x, y, c); }, rect: (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) sub.px(x + i, y + j, c); } };
  paint(sub);
};
const all = (...ps: (Paint | null | undefined | false)[]): Paint => p => { for (const f of ps) if (f) f(p); };

interface Wear { look: string; col: number; fancy: boolean }
interface Dressed {
  girl: boolean; skin: number; hairKey: string; hair: number; base: number;
  hat?: Wear; shirt?: Wear; jacket?: Wear; pants?: Wear; gloves?: Wear; shoes?: Wear;
  armor: ({ hex: number; trim: number } | null)[];
}
function dress(a: Appearance): Dressed {
  const d: Dressed = {
    girl: a[1] === 1, skin: SKIN_TONES[a[2]] ?? SKIN_TONES[1], hairKey: HAIR_STYLES[a[3]]?.key ?? 'short', hair: HAIR_COLORS[a[4]]?.hex ?? 0x5a3a22,
    base: a[5], armor: [0, 1, 2, 3].map(i => (a[18 + i] ? ARMOR_LOOKS[a[18 + i] - 1] : null)),
  };
  WEAR_SLOTS.forEach((slot, i) => {
    const ci = a[6 + i * 2];
    if (!ci) return;
    const c = CLOTHES[ci - 1];
    d[slot] = { look: c.look, col: CLOTH_COLORS[a[7 + i * 2]]?.hex ?? CLOTH_COLORS[c.color].hex, fancy: c.fancy };
  });
  return d;
}

const kits = new Map<string, { mat: THREE.MeshBasicMaterial; head: THREE.BufferGeometry; body: THREE.BufferGeometry; arm: THREE.BufferGeometry; leg: THREE.BufferGeometry }>();
function kitFor(a: Appearance) {
  const key = a.join(',');
  let kit = kits.get(key);
  if (kit) return kit;
  const D = dress(a), S = new Skin(256, 7);
  const head = headGeo(D, S), body = bodyGeo(D, S), arm = armGeo(D, S), leg = legGeo(D, S);
  // (the texture is made after all four are painted)
  kit = { mat: new THREE.MeshBasicMaterial({ map: S.tex, vertexColors: true }), head, body, arm, leg };
  kits.set(key, kit);
  return kit;
}

// ---------------------------------------------------------------- head, hair and hats
const LONG = ['long', 'curly'], CURLY = ['curly', 'afro'];
function hairPaint(D: Dressed): Paint {
  const h = D.hair, L = lt(h), Dd = dk(h);
  if (CURLY.includes(D.hairKey)) return p => {
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const cell = (x + (y >> 1) * 2) & 3; p.px(x, y, y & 1 ? (cell === 1 ? Dd : h) : cell === 3 ? L : h); }
  };
  if (D.hairKey === 'braids') return p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, ((x + y) & 3) === 0 ? Dd : ((x - y) & 3) === 0 ? L : h); };
  return p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const r = p.rnd(); p.px(x, y, r < 0.07 ? L : r < 0.12 ? Dd : (x + y * 3) % 7 === 0 ? tone(h, 0.9) : (x * 2 + y) % 11 === 0 ? mixc(h, 0xffffff, 0.12) : h); } };
}
function headGeo(D: Dressed, S: Skin): THREE.BufferGeometry {
  const sk = D.skin, SKD = tone(sk, 0.86), hp = hairPaint(D), hk = D.hairKey, H = D.hair;
  const skin: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, p.rnd() < 0.05 ? tone(sk, 0.97) : sk); };
  const stubble: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x + y) & 1 ? mixc(H, sk, 0.35) : mixc(H, sk, 0.15)); };
  const longish = LONG.includes(hk) || hk === 'bob' || hk === 'afro';
  const thin = hk === 'buzz' || hk === 'mohawk';
  const face: Paint = p => {
    skin(p);
    // hair over the forehead
    if (thin) { if (hk === 'buzz') for (let x = 1; x < 15; x++) p.px(x, 0, mixc(H, sk, 0.3)); else for (let x = 6; x < 10; x++) p.px(x, 0, H); }
    else {
      for (let y = 0; y < 3; y++) for (let x = 0; x < 16; x++) {
        if (y < 2 || longish || x < 2 || x > 13 || (x >= 2 && x <= 6)) p.px(x, y, (x + y) % 5 === 0 ? lt(H) : H);
      }
      if (longish) for (let y = 3; y < (hk === 'bob' ? 11 : hk === 'afro' ? 9 : 15); y++) { p.px(0, y, H); p.px(1, y, y % 3 ? H : lt(H)); p.px(14, y, y % 3 ? H : lt(H)); p.px(15, y, H); }
    }
    const lash = INK;
    if (D.girl) {
      // thin arched brows, eyelashes that flick out, rosy cheeks and pink lips
      for (const x of [4, 5, 10, 11]) p.px(x, 4, dk(H));
      p.px(3, 5, dk(H)); p.px(12, 5, dk(H));
      for (const x of [3, 4, 5]) p.px(x, 6, lash);
      for (const x of [10, 11, 12]) p.px(x, 6, lash);
      p.px(2, 5, lash); p.px(13, 5, lash);
    } else {
      for (const x of [3, 4, 5, 10, 11, 12]) p.px(x, 5, dk(H));
    }
    // eyes: a glint over a dark pupil (girls' are a touch bigger and blue-green)
    const iris = D.girl ? 0x2a6a8a : 0x3a2a24;
    for (const x0 of [4, 10]) { p.px(x0, 7, 0xffffff); p.px(x0 + 1, 7, iris); p.px(x0, 8, iris); p.px(x0 + 1, 8, INK); if (D.girl) { p.px(x0 - 1, 7, 0xffffff); p.px(x0 - 1, 8, 0xffffff); } }
    p.px(7, 10, SKD); p.px(8, 10, SKD); // nose
    if (D.girl) {
      const ROSY = mixc(sk, 0xf05a78, 0.5);
      for (const x of [2, 3, 12, 13]) p.px(x, 10, ROSY);
      p.px(3, 11, mixc(sk, 0xf05a78, 0.3)); p.px(12, 11, mixc(sk, 0xf05a78, 0.3));
      p.px(7, 12, 0xf07898); p.px(8, 12, 0xf07898);
      for (const x of [6, 7, 8, 9]) p.px(x, 13, 0xe0506e);
    } else {
      p.px(3, 10, mixc(sk, 0xf08a80, 0.3)); p.px(12, 10, mixc(sk, 0xf08a80, 0.3));
      p.px(5, 12, 0x9a3a3a); p.px(10, 12, 0x9a3a3a);
      for (const x of [6, 7, 8, 9]) p.px(x, 13, 0x9a3a3a);
    }
  };
  // sides: the face is toward -z (on +x the front is on the right, on -x on the left)
  const side = (frontRight: boolean): Paint => p => {
    skin(p);
    const fx = (x: number) => (frontRight ? x : p.w - 1 - x); // 0 = back edge, w-1 = front edge
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const b = fx(x); // distance from the back edge
      let on = false;
      if (thin) on = hk === 'buzz' ? (y < 9 && b < 12) && ((x + y) & 1) === 0 : false;
      else if (longish) on = y < 3 || b < 11 || (y < 13 && b > 13);
      else on = y < 3 || (b < 10 && y < 10) || (b < 6 && y < 12);
      if (on) p.px(x, y, thin ? mixc(H, sk, 0.3) : (x + y) % 5 ? H : lt(H));
    }
    const ex = frontRight ? p.w - 7 : 6;
    if (!longish) { p.px(ex, 8, SKD); p.px(ex, 9, SKD); }
  };
  const back: Paint = p => {
    if (thin) { skin(p); if (hk === 'buzz') rows(0, 10, stubble)(p); else for (let y = 0; y < 8; y++) { p.px(7, y, H); p.px(8, y, H); } return; }
    hp(p);
    if (!longish) for (let y = 12; y < 16; y++) for (let x = 0; x < 16; x++) p.px(x, y, sk);
  };
  const topP: Paint = thin ? (hk === 'buzz' ? stubble : all(skin, p => { for (let y = 0; y < p.h; y++) for (let x = 6; x < 10; x++) p.px(x, y, H); })) : hp;

  const s = new Shape(S, 32).box(0.5, 0.5, 0.5, 0, 0.25, 0, { all: skin, nz: face, px: side(true), nx: side(false), pz: back, py: topP, ny: skin });
  // ---- what's on the head: armour helmet, else a hat
  const helm = D.armor[0], hat = helm ? undefined : D.hat;
  const covers = !!helm || (hat && ['cap', 'beanie', 'tophat', 'sunhat', 'crown'].includes(hat.look));
  // ---- hair
  if (!thin) s.box(0.54, 0.1, 0.54, 0, 0.5, 0, hp); // the hair's own thickness on top
  const HP = hp;
  switch (hk) {
    case 'spiky': if (!covers) for (const [x, z, h] of [[-0.14, -0.12, 0.14], [0.02, -0.14, 0.18], [0.16, -0.08, 0.14], [-0.08, 0.1, 0.16], [0.12, 0.12, 0.12]]) s.box(0.1, h, 0.1, x, 0.55 + h / 2, z, HP); break;
    case 'bob': s.box(0.56, 0.36, 0.06, 0, 0.3, 0.28, HP).box(0.06, 0.36, 0.52, -0.28, 0.3, 0.01, HP).box(0.06, 0.36, 0.52, 0.28, 0.3, 0.01, HP); break;
    case 'ponytail': s.box(0.12, 0.08, 0.06, 0, 0.38, 0.28, fabric(0xf06a9a)).box(0.14, 0.42, 0.1, 0, 0.14, 0.33, HP); break;
    case 'pigtails':
      for (const sx of [-1, 1]) s.box(0.06, 0.08, 0.1, sx * 0.28, 0.33, 0.1, fabric(0xf06a9a)).box(0.12, 0.3, 0.12, sx * 0.36, 0.22, 0.1, HP);
      break;
    case 'braids':
      for (const sx of [-1, 1]) s.box(0.1, 0.56, 0.1, sx * 0.15, 0.04, 0.3, all(HP, rows(15, 18, fabric(0xf06a9a))));
      break;
    case 'bun': if (!covers) s.box(0.22, 0.18, 0.22, 0, 0.6, 0.12, HP); else s.box(0.2, 0.18, 0.12, 0, 0.36, 0.31, HP); break;
    case 'long': s.box(0.56, 0.78, 0.06, 0, 0.1, 0.28, HP).box(0.06, 0.56, 0.5, -0.28, 0.2, 0.02, HP).box(0.06, 0.56, 0.5, 0.28, 0.2, 0.02, HP); break;
    case 'curly': s.box(0.62, 0.8, 0.1, 0, 0.1, 0.3, HP).box(0.1, 0.58, 0.5, -0.3, 0.2, 0.02, HP).box(0.1, 0.58, 0.5, 0.3, 0.2, 0.02, HP); break;
    case 'afro':
      if (!covers) s.box(0.72, 0.28, 0.7, 0, 0.62, 0.03, HP);
      s.box(0.72, 0.5, 0.14, 0, 0.28, 0.32, HP).box(0.12, 0.44, 0.56, -0.32, 0.3, 0, HP).box(0.12, 0.44, 0.56, 0.32, 0.3, 0, HP);
      break;
    case 'mohawk': if (!covers) s.box(0.1, 0.2, 0.5, 0, 0.6, 0.02, HP); break;
  }
  // ---- helmet or hat
  if (helm) {
    const metal: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y === p.h - 1 ? helm.trim : (x + y) % 9 === 0 ? lt(helm.hex) : helm.hex); };
    s.box(0.58, 0.26, 0.58, 0, 0.47, 0, { all: metal, py: p => { metal(p); p.rect(7, 0, 3, p.h, helm.trim); } })
      .box(0.06, 0.18, 0.36, -0.3, 0.27, 0.1, metal).box(0.06, 0.18, 0.36, 0.3, 0.27, 0.1, metal);
  } else if (hat) hatBoxes(s, hat);
  return s.build();
}
function hatBoxes(s: Shape, w: Wear) {
  const c = w.col, F = fabric(c), sp = w.fancy ? sparkle(0.012) : null;
  const gold: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x + y) % 6 === 0 ? 0xfff0a0 : y === p.h - 1 ? GOLDD : GOLD); };
  switch (w.look) {
    case 'cap':
      s.box(0.56, 0.14, 0.56, 0, 0.53, 0, { all: F, nz: all(F, p => { p.rect(6, 1, 4, 2, WHITE); }), py: all(F, p => p.rect(7, 7, 3, 3, lt(c))) })
        .box(0.5, 0.04, 0.2, 0, 0.47, -0.37, fabric(dk(c)));
      break;
    case 'sunhat': {
      const rib = c === CLOTH_COLORS[1].hex ? WHITE : 0xe05a6a;
      s.box(0.5, 0.18, 0.5, 0, 0.6, 0, { all: all(F, rows(3, 6, fabric(rib))), py: F }).box(0.92, 0.04, 0.92, 0, 0.52, 0, F);
      break;
    }
    case 'beanie':
      s.box(0.58, 0.2, 0.58, 0, 0.5, 0, { all: all(p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, x % 3 === 1 ? dk(c) : c); }, rows(4, 9, fabric(lt(c)))), py: F })
        .box(0.14, 0.12, 0.14, 0, 0.65, 0, fabric(WHITE));
      break;
    case 'flowercrown': {
      const vine: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const k = (x + y * 2) % 5; p.px(x, y, k === 1 || k === 2 ? (k === 1 && y === 0 ? 0xffe060 : c) : (x + y) & 1 ? 0x4a9a3a : 0x3a7a2e); } };
      s.box(0.56, 0.07, 0.04, 0, 0.52, -0.28, vine).box(0.56, 0.07, 0.04, 0, 0.52, 0.28, vine).box(0.04, 0.07, 0.56, -0.28, 0.52, 0, vine).box(0.04, 0.07, 0.56, 0.28, 0.52, 0, vine);
      break;
    }
    case 'tophat':
      s.box(0.7, 0.04, 0.7, 0, 0.52, 0, F).box(0.44, 0.42, 0.44, 0, 0.75, 0, { all: all(F, rows(9, 12, gold), sp), py: F });
      break;
    case 'tiara':
      s.box(0.52, 0.04, 0.04, 0, 0.5, -0.27, gold).box(0.04, 0.04, 0.5, -0.27, 0.5, 0, gold).box(0.04, 0.04, 0.5, 0.27, 0.5, 0, gold)
        .box(0.16, 0.13, 0.04, 0, 0.58, -0.27, all(gold, p => { p.rect(2, 1, 2, 2, c); p.px(2, 1, lt(c)); }))
        .box(0.08, 0.07, 0.04, -0.15, 0.55, -0.27, all(gold, sparkle(0.2))).box(0.08, 0.07, 0.04, 0.15, 0.55, -0.27, all(gold, sparkle(0.2)));
      break;
    case 'crown': {
      const band: Paint = all(gold, p => { for (let x = 2; x < p.w; x += 6) { p.px(x, 2, c); p.px(x + 1, 2, lt(c)); p.px(x, 3, dk(c)); p.px(x + 1, 3, c); } });
      s.box(0.52, 0.1, 0.52, 0, 0.56, 0, F)
        .box(0.58, 0.18, 0.04, 0, 0.6, -0.29, band).box(0.58, 0.18, 0.04, 0, 0.6, 0.29, band)
        .box(0.04, 0.18, 0.54, -0.29, 0.6, 0, band).box(0.04, 0.18, 0.54, 0.29, 0.6, 0, band);
      for (const [x, z] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27], [0, -0.29], [0, 0.29]]) s.box(0.08, 0.1, 0.06, x, 0.74, z, gold);
      break;
    }
  }
}

// ---------------------------------------------------------------- body
function bodyGeo(D: Dressed, S: Skin): THREE.BufferGeometry {
  const sh = D.shirt, pa = D.pants, ja = D.jacket, arm = D.armor[1];
  const shirtC = sh ? sh.col : D.base;
  // 1. the top
  const top: Paint = p => {
    const f = p.face, front = f === 'nz', c = shirtC, F = fabric(c);
    F(p);
    if (!sh) { p.rect(0, 8, p.w, 1, lt(c)); if (front) { p.px(7, 0, D.skin); p.px(8, 0, D.skin); } return; }
    switch (sh.look) {
      case 'tshirt': if (front) { p.rect(6, 0, 4, 1, D.skin); p.rect(7, 1, 2, 1, D.skin); p.rect(5, 0, 1, 1, dk(c)); p.rect(10, 0, 1, 1, dk(c)); } break;
      case 'striped': { const st = c === CLOTH_COLORS[0].hex ? 0x2a3a7a : WHITE; for (let y = 0; y < p.h; y++) if (y % 6 >= 4) p.rect(0, y, p.w, 1, st); if (front) p.rect(6, 0, 4, 1, D.skin); break; }
      case 'blouse':
        if (front) { for (let y = 1; y < p.h - 2; y++) { p.px(7, y, y & 1 ? WHITE : 0xe8e4e0); p.px(8, y, y & 1 ? 0xe8e4e0 : WHITE); } p.rect(5, 0, 6, 1, WHITE); p.px(6, 1, D.skin); p.px(9, 1, D.skin); p.rect(7, 0, 2, 1, D.skin); }
        break;
      case 'sweater':
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (x % 4 === 1 || (x % 4 === 2 && y % 2 === 0)) p.px(x, y, dk(c));
        if (front) p.rect(6, 0, 4, 1, dk(c));
        break;
      case 'sundress':
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if ((x + (y >> 2) * 2) % 5 === 0 && y % 4 === 1) p.px(x, y, WHITE);
        if (f === 'nz' || f === 'pz') for (let y = 0; y < 4; y++) for (let x = 0; x < p.w; x++) if (x !== 3 && x !== 12) p.px(x, y, D.skin);
        if (f === 'px' || f === 'nx') p.rect(0, 0, p.w, 4, D.skin);
        if (f === 'py') { p.rect(0, 0, p.w, p.h, D.skin); p.rect(3, 0, 1, p.h, c); p.rect(12, 0, 1, p.h, c); }
        break;
      case 'silkshirt':
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if ((x + y) % 7 === 0) p.px(x, y, lt(c));
        if (front) { p.px(5, 0, WHITE); p.px(6, 1, WHITE); p.px(10, 0, WHITE); p.px(9, 1, WHITE); p.px(6, 2, INK); p.px(6, 3, INK); p.px(9, 2, INK); p.px(9, 3, INK); p.rect(7, 2, 2, 2, GOLD); for (const y of [7, 12, 17]) p.px(7, y, GOLD); }
        sparkle(0.006)(p);
        break;
      case 'gown':
        if (f === 'nz' || f === 'pz') { p.rect(3, 0, 10, 2, D.skin); p.rect(3, 2, 10, 1, GOLD); }
        if (f === 'py') { p.rect(2, 0, 12, p.h, D.skin); }
        p.rect(0, p.h - 4, p.w, 2, GOLD);
        sparkle(0.03)(p);
        break;
    }
  };
  // 2. the waist (and overalls' bib)
  const waist: Paint = p => {
    const f = p.face;
    if (f === 'py') { if (pa?.look === 'overalls') { p.rect(3, 0, 2, p.h, pa.col); p.rect(11, 0, 2, p.h, pa.col); } return; }
    if (f === 'ny') { (pa ? fabric(pa.col) : fabric(0x3a4a8a))(p); return; }
    if (!pa) { p.rect(0, p.h - 2, p.w, 2, 0x3a2a20); if (f === 'nz') { p.px(7, p.h - 2, 0xe0c060); p.px(8, p.h - 2, 0xe0c060); } return; }
    const c = pa.col, F = fabric(c);
    switch (pa.look) {
      case 'overalls':
        if (f === 'nz') { rows(10, 24, q => { F({ ...q, px: (x, y, cc) => { if (x >= 3 && x <= 12) q.px(x, y, cc); } }); })(p); p.rect(3, 0, 2, 10, c); p.rect(11, 0, 2, 10, c); p.px(3, 10, GOLD); p.px(12, 10, GOLD); p.rect(6, 13, 4, 3, dk(c)); }
        else if (f === 'pz') { p.rect(3, 0, 2, p.h, c); p.rect(11, 0, 2, p.h, c); rows(19, 24, F)(p); }
        else rows(19, 24, F)(p);
        break;
      case 'skirt': case 'tutu': rows(21, 24, F)(p); p.rect(0, 21, p.w, 1, lt(c)); break;
      case 'tuxpants': rows(21, 24, F)(p); p.rect(0, 21, p.w, 1, INK); break;
      default: rows(21, 24, F)(p); if (pa.look === 'jeans') { p.rect(0, 21, p.w, 1, 0x5a3a22); if (f === 'nz') p.rect(7, 21, 2, 1, 0xd8d8e0); }
    }
  };
  // 3. a jacket over it
  const jacket: Paint = p => {
    if (!ja) return;
    const f = p.face, front = f === 'nz', c = ja.col, F = fabric(c);
    const keep = (open: (x: number, y: number) => boolean): Paint => q => F({ ...q, px: (x, y, cc) => { if (!(front && open(x, y))) q.px(x, y, cc); } });
    switch (ja.look) {
      case 'hoodie':
        F(p);
        if (front) { for (let y = 2; y < p.h; y++) p.px(y & 1 ? 7 : 8, y, 0x9a9aa6); p.rect(4, 15, 8, 5, dk(c)); for (let y = 1; y < 5; y++) { p.px(6, y, WHITE); p.px(9, y, WHITE); } }
        p.rect(0, p.h - 2, p.w, 2, dk(c));
        break;
      case 'denim':
        keep((x) => x >= 6 && x <= 9)(p);
        for (let y = 0; y < p.h; y += 4) for (let x = 0; x < p.w; x++) if (!(front && x >= 6 && x <= 9)) p.px(x, y, lt(c));
        if (front) { p.rect(3, 0, 3, 2, lt(c)); p.rect(10, 0, 3, 2, lt(c)); p.rect(3, 6, 2, 2, dk(c)); p.rect(11, 6, 2, 2, dk(c)); }
        p.rect(0, p.h - 2, p.w, 2, dk(c));
        break;
      case 'raincoat':
        F(p);
        if (front) { for (const y of [4, 9, 14, 19]) { p.px(7, y, 0x5a4a20); p.px(8, y, 0x5a4a20); } p.rect(7, 0, 2, p.h, dk(c)); }
        break;
      case 'cardigan':
        keep(x => x >= 6 && x <= 9)(p);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (!(front && x >= 6 && x <= 9) && x % 3 === 0 && y % 2) p.px(x, y, dk(c));
        if (front) for (const y of [4, 10, 16]) p.px(5, y, WHITE);
        break;
      case 'tuxedo': {
        const vee = (x: number, y: number) => y < 14 && Math.abs(x - 7.5) < (14 - y) * 0.4;
        keep(vee)(p);
        if (front) {
          for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) if (!vee(x, y) && (vee(x - 1, y) || vee(x + 1, y))) p.px(x, y, lt(c));
          p.px(7, 16, GOLD); p.px(8, 16, GOLD); p.px(7, 19, GOLD); p.px(8, 19, GOLD); p.rect(11, 8, 2, 1, GOLD);
        }
        sparkle(0.003)(p);
        break;
      }
      case 'cape':
        if (front) { p.rect(2, 0, 2, 2, GOLD); p.rect(12, 0, 2, 2, GOLD); for (let x = 4; x < 12; x++) if (x % 2) p.px(x, 1, GOLD); }
        else if (f === 'pz' || f === 'py') F(p);
        else if (f === 'px') rows(0, 24, q => { for (let y = 0; y < q.h; y++) q.px(0, y, c); })(p);
        else if (f === 'nx') rows(0, 24, q => { for (let y = 0; y < q.h; y++) q.px(q.w - 1, y, c); })(p);
        break;
    }
  };
  // 4. a chestplate over everything
  const plate: Paint = p => {
    if (!arm) return;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y === 0 || y === p.h - 1 ? arm.trim : (x + y) % 11 === 0 ? lt(arm.hex) : arm.hex);
    if (p.face === 'nz') { p.rect(7, 2, 2, p.h - 4, lt(arm.hex)); for (const [x, y] of [[2, 2], [13, 2], [2, 20], [13, 20]]) p.px(x, y, arm.trim); }
  };
  const s = new Shape(S, 32).box(0.5, 0.75, 0.28, 0, 1.12, 0, all(top, waist, jacket, plate));
  // ---- extra boxes: hood, cape, skirts
  if (ja?.look === 'hoodie' && !arm) s.box(0.42, 0.14, 0.1, 0, 1.44, 0.18, fabric(ja.col));
  if (ja?.look === 'cape') {
    const c = ja.col, edge: Paint = p => { fabric(c)(p); p.rect(0, 0, 1, p.h, GOLD); p.rect(p.w - 1, 0, 1, p.h, GOLD); p.rect(0, p.h - 2, p.w, 2, GOLD); sparkle(0.03)(p); };
    s.box(0.56, 0.94, 0.04, 0, 1.0, 0.17, { all: fabric(c), pz: edge, nz: fabric(dk(c)) });
  }
  const dressLook = sh?.look === 'gown' || sh?.look === 'sundress' ? sh : null;
  if (dressLook?.look === 'gown') {
    const c = dressLook.col, sk: Paint = all(fabric(c), p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if ((x * 3 + y) % 8 === 0) p.px(x, y, dk(c)); }, sparkle(0.03));
    s.box(0.6, 0.3, 0.4, 0, 0.62, 0, sk).box(0.76, 0.48, 0.54, 0, 0.24, 0, { all: all(sk, p => { if (p.face !== 'py' && p.face !== 'ny') p.rect(0, p.h - 2, p.w, 2, GOLD); }) });
  } else if (dressLook) {
    const c = dressLook.col;
    s.box(0.58, 0.34, 0.36, 0, 0.6, 0, all(fabric(c), p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if ((x + (y >> 2) * 2) % 5 === 0 && y % 4 === 1) p.px(x, y, WHITE); }, p => { if (p.face !== 'py' && p.face !== 'ny') p.rect(0, p.h - 1, p.w, 1, lt(c)); }));
  } else if (pa?.look === 'skirt') {
    const c = pa.col;
    s.box(0.56, 0.3, 0.34, 0, 0.63, 0, all(fabric(c), p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (x % 4 === 0) p.px(x, y, dk(c)); }, p => p.rect(0, p.h - 1, p.w, 1, lt(c))));
  } else if (pa?.look === 'tutu') {
    const c = pa.col, frill: Paint = all(p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x + y) % 3 ? c : lt(c)); }, sparkle(0.08));
    s.box(0.78, 0.08, 0.54, 0, 0.73, 0, frill).box(0.66, 0.07, 0.46, 0, 0.66, 0, frill);
  }
  return s.build();
}

// ---------------------------------------------------------------- arms
function armGeo(D: Dressed, S: Skin): THREE.BufferGeometry {
  const sh = D.shirt, ja = D.jacket?.look === 'cape' ? undefined : D.jacket, gl = D.gloves, arm = D.armor[1];
  const sk = D.skin;
  // sleeve length in rows (of 22) and its colour
  let len = 6, sc = D.base, cuff = lt(D.base), patt: Paint | null = null;
  if (sh) {
    sc = sh.col; cuff = dk(sh.col);
    len = ({ tshirt: 7, striped: 7, blouse: 20, sweater: 20, sundress: 0, silkshirt: 20, gown: 5 } as Record<string, number>)[sh.look] ?? 7;
    if (sh.look === 'striped') { const st = sh.col === CLOTH_COLORS[0].hex ? 0x2a3a7a : WHITE; patt = p => { for (let y = 0; y < len; y++) if (y % 6 >= 4) p.rect(0, y, p.w, 1, st); }; }
    if (sh.look === 'blouse') cuff = WHITE;
    if (sh.look === 'gown') cuff = GOLD;
    if (sh.look === 'silkshirt') cuff = WHITE;
  }
  if (ja) { len = 20; sc = ja.col; cuff = ja.look === 'tuxedo' ? WHITE : dk(ja.col); patt = null; }
  const side: Paint = p => {
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, p.rnd() < 0.05 ? tone(sk, 0.97) : sk);
    if (len) { rows(0, len, fabric(sc))(p); p.rect(0, len - 1, p.w, 1, cuff); patt?.(p); }
    if (ja?.look === 'tuxedo' || (ja && ja.fancy)) p.rect(0, len - 2, p.w, 1, GOLD);
    p.rect(0, p.h - 1, p.w, 1, tone(sk, 0.88));
    if (gl) {
      const g = gl.col;
      if (gl.look === 'mittens') { rows(16, 22, fabric(g))(p); p.rect(0, 16, p.w, 2, WHITE); }
      else if (gl.look === 'workgloves') { rows(17, 22, fabric(g))(p); p.rect(0, 17, p.w, 1, dk(g)); }
      else { rows(9, 22, fabric(g))(p); p.rect(0, 9, p.w, 1, GOLD); sparkle(0.04)(p); }
    }
    if (arm) for (let y = 0; y < 7; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y === 6 ? arm.trim : (x + y) % 5 === 0 ? lt(arm.hex) : arm.hex);
  };
  const topP: Paint = p => { (arm ? fabric(arm.hex) : len ? fabric(sc) : fabric(sk))(p); };
  const handP: Paint = p => fabric(gl ? gl.col : sk)(p);
  return new Shape(S, 32).box(0.24, 0.7, 0.24, 0, -0.35, 0, { all: side, py: topP, ny: handP }).build();
}

// ---------------------------------------------------------------- legs and shoes
function legGeo(D: Dressed, S: Skin): THREE.BufferGeometry {
  const pa = D.pants, so = D.shoes, arm = D.armor[2], boot = D.armor[3], sk = D.skin;
  const dressed = D.shirt?.look === 'gown' || D.shirt?.look === 'sundress';
  const skinP: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, p.rnd() < 0.05 ? tone(sk, 0.97) : sk); };
  const leg: Paint = p => {
    const f = p.face, outer = f === 'px' || f === 'nx';
    if (!pa) (dressed ? skinP : fabric(0x3a4a8a))(p);
    else {
      const c = pa.col, F = fabric(c);
      switch (pa.look) {
        case 'shorts': skinP(p); rows(0, 10, F)(p); p.rect(0, 9, p.w, 1, dk(c)); break;
        case 'skirt': case 'tutu': skinP(p); break;
        case 'overalls': F(p); p.rect(0, 19, p.w, 2, lt(c)); break;
        case 'leggings': F(p); break;
        case 'tuxpants': F(p); if (outer) p.rect(3, 0, 2, p.h, mixc(c, 0x000000, 0.4)); break;
        default: F(p); if (outer) for (let y = 0; y < p.h; y += 2) p.px(1, y, lt(c)); p.rect(0, 20, p.w, 1, lt(c));
      }
    }
    if (arm) for (let y = 0; y < 17; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y === 0 || y === 16 ? arm.trim : (x + y) % 7 === 0 ? lt(arm.hex) : arm.hex);
    // shoes from the ankle down
    if (boot) { for (let y = 17; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, y === 17 ? boot.trim : boot.hex); return; }
    if (!so) { p.rect(0, p.h - 3, p.w, 3, 0x2a2a30); return; }
    const c = so.col;
    switch (so.look) {
      case 'boots': rows(13, 24, fabric(c))(p); p.rect(0, 13, p.w, 1, lt(c)); break;
      case 'ballet': for (let y = 13; y < 21; y++) for (let x = 0; x < p.w; x++) if ((x + y) % 4 === 0 || (x - y + 40) % 4 === 0) p.px(x, y, c); rows(21, 24, fabric(c))(p); break;
      case 'sandals': p.rect(0, 21, p.w, 1, c); p.rect(0, 23, p.w, 1, c); break;
      case 'sneakers': rows(20, 24, fabric(c))(p); p.rect(0, 23, p.w, 1, WHITE); break;
      default: rows(20, 24, fabric(c))(p);
    }
  };
  // the foot: a little box that pokes out in front
  const footP: Paint = p => {
    const f = p.face;
    if (boot) { fabric(boot.hex)(p); if (f !== 'py') p.rect(0, p.h - 1, p.w, 1, boot.trim); return; }
    if (!so) { fabric(0x2a2a30)(p); if (f !== 'py' && f !== 'ny') p.rect(0, p.h - 1, p.w, 1, 0x18181c); return; }
    const c = so.col;
    switch (so.look) {
      case 'sneakers': {
        const accent = c === CLOTH_COLORS[0].hex ? 0x3a5ad8 : WHITE;
        fabric(c)(p);
        if (f === 'py') { for (let y = 1; y < p.h - 2; y += 2) { p.px(3, y, WHITE); p.px(4, y, WHITE); } }
        else if (f !== 'ny') { p.rect(0, p.h - 1, p.w, 1, WHITE); p.rect(2, 1, 4, 1, accent); }
        else fabric(WHITE)(p);
        break;
      }
      case 'sandals':
        if (f === 'py') { skinP(p); p.rect(0, 2, p.w, 1, c); p.rect(3, 0, 2, p.h, c); }
        else if (f === 'ny') fabric(dk(c))(p);
        else { skinP(p); p.rect(0, p.h - 1, p.w, 1, dk(c)); p.rect(0, 0, p.w, 1, c); }
        break;
      case 'ballet': fabric(c)(p); if (f === 'py') { p.px(3, 1, lt(c)); p.px(4, 1, lt(c)); } sparkle(0.04)(p); break;
      case 'dressshoes':
        fabric(c)(p);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if ((x + y) % 5 === 0) p.px(x, y, lt(c));
        if (f === 'nz') { p.px(3, 1, GOLD); p.px(4, 1, GOLD); }
        if (f !== 'py' && f !== 'ny') p.rect(0, p.h - 1, p.w, 1, INK);
        break;
      default: fabric(c)(p); if (f !== 'py' && f !== 'ny') p.rect(0, p.h - 1, p.w, 1, dk(dk(c)));
    }
  };
  const top: Paint = p => { (pa && !['skirt', 'tutu'].includes(pa.look) ? fabric(pa.col) : dressed || pa ? skinP : fabric(0x3a4a8a))(p); };
  return new Shape(S, 32)
    .box(0.24, 0.75, 0.24, 0, -0.375, 0, { all: leg, py: top, ny: fabric(0x2a2a30) })
    .box(0.26, 0.11, 0.32, 0, -0.695, -0.04, footP)
    .build();
}

// ---------------------------------------------------------------- the model
/** A player's model: an appearance (number list), or just a shirt colour for the old plain look. */
export function avatar(look?: string | number | Appearance): THREE.Group {
  const a = Array.isArray(look) ? look : appearanceOf(undefined, look ?? '#e04848');
  // each player gets their own copy of the material, so they can be lit by where they stand
  const k = kitFor(a), g = new THREE.Group(), mat = k.mat.clone();
  g.userData.mat = mat;
  g.userData.look = a.join(',');
  const part = (geo: THREE.BufferGeometry, name: string, x: number, y: number) => {
    const m = new THREE.Mesh(geo, mat); m.name = name; m.position.set(x, y, 0); g.add(m);
  };
  part(k.head, 'head', 0, 1.5);
  part(k.body, 'body', 0, 0);
  part(k.arm, 'armL', -0.37, 1.48); part(k.arm, 'armR', 0.37, 1.48);
  part(k.leg, 'legL', -0.13, 0.75); part(k.leg, 'legR', 0.13, 0.75);
  return g;
}
/** Dress an existing model in a new look (same meshes, so anything held or attached stays put). */
export function restyle(g: THREE.Group, a: Appearance) {
  const key = a.join(',');
  if (g.userData.look === key) return;
  const k = kitFor(a), mat = g.userData.mat as THREE.MeshBasicMaterial;
  mat.map = k.mat.map; mat.needsUpdate = true;
  const geos: Record<string, THREE.BufferGeometry> = { head: k.head, body: k.body, armL: k.arm, armR: k.arm, legL: k.leg, legR: k.leg };
  for (const c of g.children) if (geos[c.name]) (c as THREE.Mesh).geometry = geos[c.name];
  g.userData.look = key;
}
