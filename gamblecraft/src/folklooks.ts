// How the village folk look. Every one of them has a look number (from the seed and their home, see
// world/villages.ts folkFor) that picks woman or man (about half and half, in every job), a hair style
// and colour, a skin tone, and for some women a dress or skirt version of their job's outfit. Each look
// is a kit like any creature's (entities.ts LOOK_KITS): the same few boxes, so it costs no more to draw;
// hair buns, ponytails and braids are extra boxes in the head's own mesh.

import { MobKind, VillagerKind, KITS, LOOK_KITS, Kit, Skin, Shape, Paint, Paints, Pen, speckle, both, tone, forgetKits } from './entities';
import type { Job } from './world/villages';

// (castle.ts uses FOLK for a conquered castle's town; the hairdresser is last, and ui/menus.ts sends a tap on one to openSalon)
export const FOLK: VillagerKind[] = ['farmer', 'smith', 'librarian', 'shepherd', 'fisher', 'builder', 'hairdresser'];
export const isFolk = (k: MobKind): k is VillagerKind => (FOLK as string[]).includes(k);
const MEN = ['Bramble', 'Pip', 'Basil', 'Rowan', 'Otto', 'Fig', 'Barley', 'Nutmeg', 'Pebble', 'Sorrel', 'Thistle', 'Cobble', 'Acorn', 'Juniper', 'Wren',
  'Theo', 'Arlo', 'Milo', 'Kofi', 'Ravi', 'Jun', 'Leo', 'Hugo', 'Finn', 'Omar', 'Tomas', 'Ezra', 'Sami'];
const WOMEN = ['Rosa', 'Mae', 'Poppy', 'Hazel', 'Tilly', 'Mabel', 'Willow', 'Dot', 'Marigold', 'Clover', 'Maple', 'Lily', 'Daisy', 'Ivy', 'Ruby', 'Clara',
  'Nell', 'Bea', 'Elsie', 'Iris', 'Flora', 'Greta', 'Olive', 'Pearl', 'Tess', 'Amara', 'Priya', 'Mei', 'Ana', 'Sofia', 'Nia', 'Leila', 'Kiko', 'Zara'];

// ---------------------------------------------------------------- the look number
// bit 0 woman, bits 1-3 hair style, 4-6 hair colour, 7-9 skin tone, 10 dress (women) or beard (men), 11-15 spare (shades)
const SKINS = [0xf6d6bc, 0xf0c090, 0xe8b48a, 0xd8a07a, 0xc08060, 0x9a6444, 0x7a4a30, 0x5a3422];
const HAIRS = [0x1c1612, 0x3a2416, 0x6a4024, 0x9a4224, 0xe0b850, 0xf0d890, 0xc0602a, 0xcfcfd4];
export type HairStyle = 'short' | 'buzz' | 'curlyM' | 'swoop' | 'ponytail' | 'braids' | 'bun' | 'long' | 'curly' | 'bob';
const W_STYLES: HairStyle[] = ['ponytail', 'braids', 'bun', 'long', 'curly', 'bob', 'ponytail', 'long'];
const M_STYLES: HairStyle[] = ['short', 'buzz', 'curlyM', 'swoop', 'short', 'curlyM', 'swoop', 'short'];
export interface Looks { woman: boolean; style: HairStyle; hair: number; skin: number; dress: boolean; beard: boolean; old: boolean; /** bits 11-15: little extras for the new face styles (eye colour, freckles, stubble, a hair clip) */ spare?: number }
export function decodeLook(look: number): Looks {
  const woman = (look & 1) === 1, hc = (look >> 4) & 7;
  return {
    woman, style: (woman ? W_STYLES : M_STYLES)[(look >> 1) & 7], hair: HAIRS[hc], skin: SKINS[(look >> 7) & 7],
    dress: woman && ((look >> 10) & 1) === 1, beard: !woman && ((look >> 10) & 1) === 1, old: hc === 7, spare: (look >> 11) & 31,
  };
}
/** A name that fits (women's names for women), from the folk's seed. */
export function folkName(look: number | undefined, seed: number, h: (a: number) => number): string {
  const list = look !== undefined && (look & 1) ? WOMEN : look !== undefined ? MEN : [...MEN, ...WOMEN];
  return list[Math.floor(h(seed) * list.length)];
}

// ---------------------------------------------------------------- painting
interface Outfit { skin: number; hair: number; brow: number; glasses?: boolean; beard?: number; shirt: Paint; sleeve: number; body: Paints; legs: Paints; hat: (s: Shape) => void; extra?: (s: Shape) => void }

function cloth(c: number): Paint { return speckle(c, [[tone(c, 1.08), 0.1], [tone(c, 0.9), 0.1]]); }
/** A smiling (or sad) face, 12 x 12 pixels; women get lashes, softer brows, rosy cheeks and pink lips. */
function face(o: Outfit, sad: boolean, L?: Looks): Paint {
  return p => {
    speckle(o.skin, [[tone(o.skin, 0.95), 0.08]])(p);
    const hair = o.hair, fem = !!L?.woman;
    p.rect(0, 0, p.w, 2, hair); p.px(0, 2, hair); p.px(1, 2, hair); p.px(p.w - 1, 2, hair); p.px(p.w - 2, 2, hair);
    if (L && (L.style === 'long' || L.style === 'curly' || L.style === 'bob' || L.style === 'braids')) {
      // hair framing the face
      for (let y = 2; y < (L.style === 'bob' ? 8 : 10); y++) { p.px(0, y, hair); if (L.style !== 'braids') p.px(p.w - 1, y, hair); else p.px(p.w - 1, y, hair); }
      if (L.style === 'bob') { for (let x = 2; x < p.w - 2; x++) if (x % 3 !== 1) p.px(x, 2, hair); }
      if (L.style === 'curly') { p.px(1, 3, hair); p.px(p.w - 2, 3, hair); p.px(1, 6, hair); p.px(p.w - 2, 6, hair); }
    }
    if (L?.style === 'swoop') { p.rect(2, 2, 5, 1, hair); }
    if (L?.style === 'curlyM') { p.px(3, 2, hair); p.px(6, 2, hair); p.px(9, 2, hair); }
    if (L?.style === 'buzz') { p.rect(0, 1, p.w, 1, tone(hair, 1.15)); }
    const brow = o.brow;
    if (sad) { p.px(2, 4, brow); p.px(3, 4, brow); p.px(4, 3, brow); p.px(7, 3, brow); p.px(8, 4, brow); p.px(9, 4, brow); }
    else if (fem) for (const x of [3, 4, 7, 8]) p.px(x, 3, tone(brow, 1.15));
    else for (const x of [2, 3, 4, 7, 8, 9]) p.px(x, 3, brow);
    if (o.glasses) {
      const G = 0xd8b040;
      for (const x0 of [2, 6]) { p.rect(x0, 4, 4, 1, G); p.rect(x0, 7, 4, 1, G); p.px(x0, 5, G); p.px(x0, 6, G); p.px(x0 + 3, 5, G); p.px(x0 + 3, 6, G); }
    }
    for (const x0 of [3, 7]) { p.rect(x0, 5, 2, 2, 0x221a1e); p.px(x0, 5, 0xffffff); }
    if (fem && !o.glasses) { p.px(2, 4, 0x221a1e); p.px(9, 4, 0x221a1e); p.px(2, 5, 0x221a1e); p.px(9, 5, 0x221a1e); } // eyelashes
    p.px(5, 7, tone(o.skin, 0.85)); p.px(6, 7, tone(o.skin, 0.85));
    if (o.beard !== undefined) { p.rect(1, 9, 10, 3, o.beard); p.rect(2, 8, 8, 1, o.beard); }
    const blush = fem ? 0xf08c8c : 0xf0a090;
    p.px(2, 8, blush); p.px(9, 8, blush);
    if (fem) { p.px(1, 8, tone(blush, 1.05)); p.px(10, 8, tone(blush, 1.05)); }
    const M = fem ? 0xd0506a : 0x9a3a3a;
    if (sad) { p.px(3, 10, M); p.px(8, 10, M); for (let x = 4; x <= 7; x++) p.px(x, 9, M); p.px(9, 7, 0x8ad0ff); p.px(9, 8, 0x8ad0ff); }
    else if (o.beard === undefined || fem) { p.px(3, 8, M); p.px(8, 8, M); for (let x = 4; x <= 7; x++) p.px(x, 9, M); p.px(5, 9, 0xe07070); p.px(6, 9, 0xe07070); }
    else { for (let x = 4; x <= 7; x++) p.px(x, 9, M); }
  };
}
function headSide(o: Outfit, front: 'left' | 'right', L?: Looks): Paint {
  const long = !!L && (L.style === 'long' || L.style === 'curly' || L.style === 'bob' || L.style === 'braids');
  return p => {
    speckle(o.skin, [[tone(o.skin, 0.95), 0.08]])(p);
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const back = front === 'right' ? x < p.w - 4 : x > 3;
      if (y < 2 || (back && y < (long ? p.h : 7)) || (long && y < (L!.style === 'bob' ? 8 : 10) && (front === 'right' ? x < p.w - 2 : x > 1))) p.px(x, y, (x + y) % 4 ? o.hair : tone(o.hair, 1.15));
    }
    p.px(front === 'right' ? p.w - 5 : 4, 6, tone(o.skin, 0.85));
    if (o.beard !== undefined) p.rect(front === 'right' ? p.w - 3 : 0, 8, 3, 4, o.beard);
  };
}

// ---------------------------------------------------------------- face styles
// Style 0 is the first face (12 x 12, `face` above). Styles 1-5 are the new choices, painted 16 x 16 on the
// head's front (32 px per block, the same as the player's face): eyes set lower and wider apart, a small
// mouth well clear of the cheeks, colours mixed from the skin so nothing is stark. `faceStyle` is the default.
export const FACE_STYLES = ['Original', "Soft & Cute (kids' favourite)", 'Classic friendly', 'Cartoon big-eyes', 'Storybook', 'Realistic-lite',
  "Kids' look A (chunky)", "Kids' look B (fine)", "Kids' look C (chunky, anime eyes)"];
let faceStyle = 0;
export const getFaceStyle = () => faceStyle;

/** a + (b - a) t, per channel. */
const mix = (a: number, b: number, t: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (f(16) << 16) | (f(8) << 8) | f(0);
};
const INK = 0x2a2026, WHITE = 0xf6f2ea;
interface FaceKit {
  p: Pen; skin: number; hair: number; brow: number; fem: boolean; old: boolean; glasses: boolean; beard?: number;
  iris: number; freckles: boolean; stubble: boolean; clip: number; style: HairStyle; sad: boolean;
}
const LONG_HAIR: HairStyle[] = ['long', 'curly', 'bob', 'braids'];
/** A hair pixel, with a few lighter and darker strands. */
const hairPx = (F: FaceKit, x: number, y: number) => {
  const lt = tone(F.hair, 1.15), dk = tone(F.hair, 0.86);
  F.p.px(x, y, (x * 3 + y * 5) % 7 === 0 ? lt : (x + y * 2) % 9 === 0 ? dk : F.hair);
};
/** Skin with a soft shadow under the hairline and the hair over the forehead (16 x 16). */
function faceBase(F: FaceKit) {
  const { p, skin, hair, style } = F;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, p.rnd() < 0.05 ? tone(skin, 0.97) : skin);
  for (let x = 0; x < p.w; x++) { p.px(x, 2, tone(skin, 0.92)); p.px(x, 3, tone(skin, 0.96)); } // the hair's shadow
  const H = (x: number, y: number) => hairPx(F, x, y);
  if (style === 'buzz') { for (let x = 0; x < 16; x++) { H(x, 0); p.px(x, 1, mix(hair, skin, 0.35)); } return; }
  for (let y = 0; y < 2; y++) for (let x = 0; x < 16; x++) H(x, y);
  H(0, 2); H(1, 2); H(14, 2); H(15, 2);
  if (LONG_HAIR.includes(style)) {
    const end = style === 'bob' ? 11 : style === 'braids' ? 12 : 14;
    for (let y = 2; y < end; y++) { H(0, y); H(15, y); }
    for (let y = 2; y < 5; y++) { H(1, y); H(14, y); }
    if (style === 'curly') for (const y of [6, 7, 10, 11]) { H(1, y); H(14, y); }
    if (style === 'bob') { for (let x = 2; x < 14; x++) H(x, 2); for (let x = 2; x < 14; x++) if (x % 3 !== 1) H(x, 3); }
  }
  if (style === 'swoop') { for (let x = 2; x < 10; x++) H(x, 2); for (let x = 2; x < 6; x++) H(x, 3); H(2, 4); }
  if (style === 'curlyM') for (const x of [4, 5, 10, 11]) H(x, 2);
  if (style === 'short') { H(2, 2); H(13, 2); }
}
/** Round glasses around two eye boxes (left eye at x0, right at x1, both w x h from row y0). */
function glassesOn(F: FaceKit, x0: number, y0: number, w: number, h: number, x1: number) {
  const G = 0xc8a040, p = F.p;
  for (const ex of [x0, x1]) {
    for (let x = ex; x < ex + w; x++) { p.px(x, y0 - 1, G); p.px(x, y0 + h, G); }
    for (let y = y0; y < y0 + h; y++) { p.px(ex - 1, y, G); p.px(ex + w, y, G); }
  }
  for (let x = x0 + w + 1; x < x1 - 1; x++) p.px(x, y0, G);
}
/** A full beard from the cheeks down, a moustache over the mouth, and the mouth showing through on row mouthY. */
function beardOn(F: FaceKit, mouthY: number) {
  const p = F.p, B = F.beard!, lt = tone(B, 1.12), dk = tone(B, 0.88);
  const px = (x: number, y: number) => p.px(x, y, (x * 5 + y * 3) % 7 === 0 ? lt : (x + y) % 5 === 0 ? dk : B);
  for (let y = mouthY - 3; y < 16; y++) for (let x = 0; x < 16; x++) {
    const side = x < 2 || x > 13;
    if (y >= mouthY - 1 || side || (y === mouthY - 2 && (x < 4 || x > 11))) px(x, y);
  }
  for (let x = 6; x < 10; x++) p.px(x, mouthY, mix(B, 0x8a3a3a, 0.55));
  if (!F.sad) { p.px(5, mouthY - 1, mix(B, 0x8a3a3a, 0.35)); p.px(10, mouthY - 1, mix(B, 0x8a3a3a, 0.35)); }
}
/** Light stubble round the jaw and over the lip. */
function stubbleOn(F: FaceKit, lipY: number) {
  const p = F.p, c = mix(F.skin, F.hair, 0.28);
  for (let y = lipY; y < 16; y++) for (let x = 1; x < 15; x++) {
    const lip = y === lipY && x > 4 && x < 11, jaw = y >= lipY + 2 && (x < 5 || x > 10 || y >= lipY + 3);
    if ((lip || jaw) && (x + y) % 2 === 0) p.px(x, y, c);
  }
}
const lipColour = (F: FaceKit, k = 1) => mix(F.skin, F.fem ? 0xc8405e : 0x8a3438, (F.fem ? 0.55 : 0.45) * k);
const blushColour = (F: FaceKit, k = 1) => mix(F.skin, 0xf0607a, (F.fem ? 0.3 : 0.16) * k);
/** Brows for the sad face: the inner ends lifted. */
function sadBrows(F: FaceKit, y: number, xs: number[], c: number) {
  for (const x of xs) {
    const inner = x < 8 ? x === xs.filter(v => v < 8).slice(-1)[0] : x === xs.filter(v => v > 8)[0];
    F.p.px(x, inner ? y - 1 : y, c);
  }
}
const tear = (F: FaceKit, x: number, y: number) => { F.p.px(x, y, 0x8ad0ff); F.p.px(x, y + 1, 0x6ab8f0); };
/** A smile (corners up) or a frown (corners down): from x0 to x1, corners on row y. */
function mouthLine(F: FaceKit, x0: number, x1: number, y: number, c: number, sad: boolean) {
  const p = F.p;
  if (sad) { for (let x = x0 + 1; x < x1; x++) p.px(x, y, c); p.px(x0, y + 1, c); p.px(x1, y + 1, c); }
  else { for (let x = x0 + 1; x < x1; x++) p.px(x, y + 1, c); p.px(x0, y, c); p.px(x1, y, c); }
}
/** A little flower clip in the hair (some women), on the right of the fringe. */
function clipOn(F: FaceKit, x: number, y: number) {
  if (!F.fem || !F.clip) return;
  const p = F.p, c = F.clip;
  p.px(x, y - 1, c); p.px(x - 1, y, c); p.px(x + 1, y, c); p.px(x, y + 1, c); p.px(x, y, 0xffe070);
}

const STYLE_PAINT: ((F: FaceKit) => void)[] = [
  () => {},
  // 1. Soft & Cute (kids' favourite): uneven bangs over the top half, side locks down the cheeks, eyes low
  //    on the face with a dark lash line over a coloured iris, blush just under the eyes, a tiny soft mouth
  F => {
    const { p, sad, skin } = F, H = (x: number, y: number) => hairPx(F, x, y);
    const bald = F.style === 'buzz';
    if (!bald) {
      // bangs: down to row 5-7, a bit uneven, a shadow under them
      const fem = F.fem;
      const depth = fem ? [6, 6, 7, 6, 5, 6, 7, 7, 6, 5, 6, 7, 6, 6] : [4, 5, 5, 4, 5, 5, 4, 4, 5, 5, 4, 5, 5, 4];
      for (let x = 1; x < 15; x++) {
        for (let y = 2; y < depth[x - 1]; y++) H(x, y);
        p.px(x, depth[x - 1], tone(skin, 0.9));
        if (depth[x - 1] + 1 < 16) p.px(x, depth[x - 1] + 1, tone(skin, 0.96));
      }
      // side locks beside the cheeks (long past the jaw for long hair)
      const longish = LONG_HAIR.includes(F.style) || (fem && F.style !== 'bun' && F.style !== 'ponytail');
      const lock = longish ? 16 : fem ? 12 : 8;
      for (let y = 2; y < lock; y++) { H(0, y); H(15, y); }
      if (fem) for (let y = 2; y < lock - 3; y++) { H(1, y); H(14, y); }
      clipOn(F, 12, 3);
    } else for (let x = 0; x < 16; x++) p.px(x, 2, tone(skin, 0.9));
    // brows peeking under the bangs only when sad
    if (sad) sadBrows(F, F.fem ? 8 : 7, [3, 4, 11, 12], mix(skin, F.brow, 0.7));
    const ey = 9, lash = F.fem ? INK : mix(skin, INK, 0.7);
    const deep = mix(F.iris, INK, 0.3), soft = mix(F.iris, WHITE, 0.4);
    for (const x0 of [3, 10]) {
      for (let x = x0; x < x0 + 3; x++) p.px(x, ey - 1, lash); // the lash line
      if (F.fem && !F.glasses) p.px(x0 === 3 ? 2 : 13, ey - 2, lash); // a flick at the outer corner
      p.px(x0, ey, deep); p.px(x0 + 1, ey, F.iris); p.px(x0 + 2, ey, deep);
      p.px(x0, ey + 1, F.iris); p.px(x0 + 1, ey + 1, soft); p.px(x0 + 2, ey + 1, F.iris);
      p.px(x0 + 1, ey, WHITE); // a tiny highlight
    }
    if (F.glasses) glassesOn(F, 3, ey, 3, 2, 10);
    const bl = blushColour(F, 1.3);
    p.rect(2, ey + 3, 2, 1, bl); p.rect(12, ey + 3, 2, 1, bl);
    if (F.beard !== undefined) beardOn(F, 14);
    else if (sad) { p.px(7, 14, mix(skin, 0x7a3038, 0.45)); p.px(8, 14, mix(skin, 0x7a3038, 0.45)); p.px(6, 15, mix(skin, 0x7a3038, 0.3)); p.px(9, 15, mix(skin, 0x7a3038, 0.3)); }
    else { p.px(7, 14, mix(skin, F.fem ? 0xc0405a : 0x7a3038, 0.4)); p.px(8, 14, mix(skin, F.fem ? 0xc0405a : 0x7a3038, 0.4)); }
    if (sad) tear(F, 12, 11);
  },
  // 2. Classic friendly: eye whites and a coloured iris under a lid line, soft brows, a small nose shadow, a smile
  F => {
    const { p, sad } = F;
    const bc = mix(F.skin, F.brow, F.fem ? 0.6 : 0.8);
    if (sad) sadBrows(F, 6, [3, 4, 5, 10, 11, 12], bc);
    else for (const x of [3, 4, 5, 10, 11, 12]) p.px(x, 6, bc);
    const lid = F.fem ? INK : mix(F.skin, INK, 0.6);
    for (const x0 of [3, 10]) {
      for (let x = x0; x < x0 + 3; x++) p.px(x, 8, lid);
      p.px(x0, 9, WHITE); p.px(x0 + 1, 9, F.iris); p.px(x0 + 2, 9, WHITE);
      p.px(x0 + 1, 10, mix(F.iris, WHITE, 0.3));
      if (F.fem && !F.glasses) p.px(x0 === 3 ? 2 : 13, 7, INK);
    }
    if (F.glasses) glassesOn(F, 3, 8, 3, 3, 10);
    p.px(8, 11, tone(F.skin, 0.88)); // the nose
    const bl = blushColour(F); p.rect(2, 11, 2, 1, bl); p.rect(12, 11, 2, 1, bl);
    if (F.beard !== undefined) beardOn(F, 13);
    else { if (F.stubble) stubbleOn(F, 12); mouthLine(F, 6, 9, 12, lipColour(F), sad); }
    clipOn(F, 12, 3);
    if (sad) tear(F, 12, 11);
  },
  // 3. Cartoon big-eyes: tall rounded eyes with a sparkle, a tiny smile, rosy cheeks
  F => {
    const { p, sad } = F;
    const bc = mix(F.skin, F.brow, 0.7);
    if (sad) sadBrows(F, 5, [4, 5, 10, 11], bc); else for (const x of [4, 5, 10, 11]) p.px(x, 5, bc);
    const dark = mix(F.iris, INK, 0.6), lightI = mix(F.iris, WHITE, 0.3);
    for (const x0 of [3, 10]) {
      // a 3 x 4 eye with its corners rounded off: lid, iris, sparkle
      p.px(x0 + 1, 7, INK); p.px(x0, 7, mix(F.skin, INK, 0.5)); p.px(x0 + 2, 7, mix(F.skin, INK, 0.5));
      p.px(x0, 8, WHITE); p.px(x0 + 1, 8, dark); p.px(x0 + 2, 8, dark);
      p.px(x0, 9, F.iris); p.px(x0 + 1, 9, dark); p.px(x0 + 2, 9, F.iris);
      p.px(x0, 10, mix(F.skin, lightI, 0.6)); p.px(x0 + 1, 10, lightI); p.px(x0 + 2, 10, mix(F.skin, lightI, 0.6));
      if (F.fem && !F.glasses) { p.px(x0 === 3 ? 2 : 13, 7, INK); p.px(x0 === 3 ? 2 : 13, 6, mix(F.skin, INK, 0.4)); }
    }
    if (F.glasses) glassesOn(F, 3, 7, 3, 4, 10);
    const bl = blushColour(F, 1.4);
    p.rect(1, 11, 2, 1, bl); p.rect(13, 11, 2, 1, bl);
    if (F.beard !== undefined) beardOn(F, 13);
    else mouthLine(F, 7, 8, 12, lipColour(F, 0.9), sad);
    clipOn(F, 12, 3);
    if (sad) tear(F, 12, 11);
  },
  // 4. Storybook: dot eyes, round rosy cheeks, freckles on some, a gentle curved mouth
  F => {
    const { p, sad } = F;
    const bc = mix(F.skin, F.brow, 0.6);
    if (sad) sadBrows(F, 6, [4, 5, 10, 11], bc); else for (const x of [4, 5, 6, 9, 10, 11]) p.px(x, 6, bc);
    const eye = mix(INK, F.iris, 0.2);
    for (const x of [5, 10]) {
      p.px(x, 8, eye); p.px(x, 9, eye);
    }
    if (F.glasses) glassesOn(F, 4, 8, 3, 2, 9);
    const rosy = mix(F.skin, 0xe8506a, F.fem ? 0.4 : 0.28), soft = mix(F.skin, 0xe8506a, F.fem ? 0.2 : 0.14);
    for (const cx of [2, 12]) { p.rect(cx, 11, 2, 2, rosy); p.px(cx - 1, 11, soft); p.px(cx + 2, 12, soft); p.px(cx, 13, soft); p.px(cx + 1, 10, soft); }
    if (F.freckles) { const fr = mix(F.skin, 0x8a4a28, 0.38); for (const [x, y] of [[4, 11], [6, 11], [9, 11], [11, 11], [5, 12], [10, 12]]) p.px(x, y, fr); }
    if (F.beard !== undefined) beardOn(F, 14);
    else mouthLine(F, 6, 9, 13, mix(F.skin, 0x6a2028, F.fem ? 0.55 : 0.5), sad);
    clipOn(F, 12, 3);
    if (sad) tear(F, 11, 11);
  },
  // 5. Realistic-lite: lids and lashes, a coloured iris, a soft shaded nose, two-tone lips, subtle shading
  F => {
    const { p, sad, skin } = F;
    for (let y = 4; y < 16; y++) for (const x of [0, 15]) if (!(LONG_HAIR.includes(F.style) && y < 14)) p.px(x, y, tone(skin, 0.94));
    for (let x = 1; x < 15; x++) p.px(x, 15, tone(skin, 0.95));
    // brows: thicker in the middle, tapering out
    const b1 = mix(skin, F.brow, F.fem ? 0.75 : 0.9), b2 = mix(skin, F.brow, 0.45);
    if (sad) sadBrows(F, 6, [3, 4, 5, 10, 11, 12], b1);
    else { p.px(3, 6, b1); p.px(4, 6, b1); p.px(5, 6, b2); p.px(2, 7, b2); p.px(10, 6, b2); p.px(11, 6, b1); p.px(12, 6, b1); p.px(13, 7, b2); }
    // eyes: lid line, white, iris with a darker centre, a soft crease above and shadow below
    const lid = F.fem ? INK : mix(skin, INK, 0.6);
    for (const x0 of [3, 10]) {
      for (let x = x0; x < x0 + 3; x++) { p.px(x, 7, tone(skin, 0.93)); p.px(x, 8, lid); p.px(x, 10, tone(skin, 0.95)); }
      p.px(x0, 9, WHITE); p.px(x0 + 1, 9, mix(F.iris, INK, 0.3)); p.px(x0 + 2, 9, mix(WHITE, skin, 0.25));
      if (F.fem && !F.glasses) { p.px(x0 === 3 ? 2 : 13, 8, INK); p.px(x0 === 3 ? 2 : 13, 7, mix(skin, INK, 0.45)); }
    }
    if (F.glasses) glassesOn(F, 3, 8, 3, 2, 10);
    // the nose: a soft shadow down one side and underneath
    p.px(8, 10, tone(skin, 0.94)); p.px(8, 11, tone(skin, 0.9)); p.px(7, 12, tone(skin, 0.88)); p.px(8, 12, tone(skin, 0.88));
    if (F.fem) { const bl = blushColour(F, 0.8); p.rect(2, 11, 2, 1, bl); p.rect(12, 11, 2, 1, bl); }
    clipOn(F, 12, 3);
    if (F.beard !== undefined) { beardOn(F, 14); if (sad) tear(F, 12, 10); return; }
    if (F.stubble && !F.fem) stubbleOn(F, 13);
    const up = lipColour(F, F.fem ? 1.05 : 0.9), low = mix(lipColour(F), skin, 0.45);
    if (sad) { for (let x = 7; x < 9; x++) p.px(x, 13, up); p.px(6, 14, up); p.px(9, 14, up); tear(F, 12, 10); }
    else { p.px(5, 13, mix(skin, up, 0.5)); for (let x = 6; x < 10; x++) p.px(x, 14, up); p.px(10, 13, mix(skin, up, 0.5)); p.px(7, 15, low); p.px(8, 15, low); }
  },
];
const IRISES = [0x5a3a22, 0x7a5030, 0xb07a28, 0x3a6aa8, 0x4a8a5a, 0x5a7aa0];
const CLIPS = [0, 0xf07aa8, 0, 0xffffff, 0, 0x8ab8f0, 0, 0xf0a040];
/** A face in one of the new styles (1-5): 16 x 16 on the head's front. */
function styledFace(st: number, o: Outfit, sad: boolean, L?: Looks): Paint {
  return p => {
    const spare = L?.spare ?? 0, skinIx = L ? SKINS.indexOf(L.skin) : 3;
    // darker skins get brown or amber eyes; lighter ones any colour (from the spare bits)
    const iris = skinIx >= 4 || skinIx < 0 ? IRISES[spare % 3] : IRISES[spare % IRISES.length];
    const F: FaceKit = {
      p, skin: o.skin, hair: o.hair, brow: o.brow, fem: !!L?.woman, old: !!L?.old, glasses: !!o.glasses, beard: o.beard,
      iris, freckles: (skinIx >= 0 && skinIx <= 2 && (spare & 14) === 0) || ((L?.hair === 0xc0602a || L?.hair === 0x9a4224) && (spare & 2) === 0),
      stubble: !L?.woman && (spare & 24) === 24, clip: CLIPS[(spare >> 2) & 7], style: L?.style ?? 'short', sad,
    };
    faceBase(F);
    STYLE_PAINT[st](F);
  };
}

// ---------------------------------------------------------------- the kids' look (styles 6-8)
// Modelled on the skins the owner's kids like: hair is most of the head (a hair shell over the top, bangs
// down to the eyes, locks beside the cheeks, long hair over the shoulders on girls), eyes sit low just under
// the bangs with a dark lash line over a coloured iris, a gap of skin between them, soft blush, no mouth or
// nose, smooth skin. A paints the face in chunky 8 x 8 cells, B in 16 x 16 pixels with finer strands and
// eyes, C is A's chunky hair and face with B's anime eyes.
const isKid = (st: number) => st >= 6;
/** Fun hair colours for some folk in the kids' look: blue, pink, teal, green, lavender, mint, coral, navy. */
const FUN_HAIR = [0x3a6ad0, 0xf07ab0, 0x2aa8a8, 0x4aa84a, 0xa080e0, 0x8ad8c0, 0xf08a6a, 0x2a3a7a];
/** The shade of the hair strand in column x (any grid): base, lighter and darker strands. */
const strand = (hair: number, x: number) => {
  const k = [0, 1, 0, -1, 0, 1, 1, -1, 0, 1, 0, -1, 1, 0, -1, 0][((x % 16) + 16) % 16];
  return k > 0 ? tone(hair, 1.16) : k < 0 ? tone(hair, 0.84) : hair;
};
const longKid = (L?: Looks) => !!L?.woman && (L.style === 'long' || L.style === 'curly');
/** Where the bangs end (first row that isn't hair) in each column: 8 cells for A and C, 16 pixels for B. */
const BANGS8 = { girl: [8, 4, 3, 5, 5, 4, 4, 8], boy: [6, 4, 4, 4, 5, 3, 4, 6] };
const BANGS16 = {
  girl: [16, 16, 8, 7, 8, 8, 9, 10, 10, 9, 8, 7, 8, 8, 16, 16],
  boy: [11, 11, 8, 8, 7, 8, 9, 8, 9, 8, 7, 8, 8, 8, 11, 11],
};
function kidFace(st: number, o: Outfit, sad: boolean, L?: Looks): Paint {
  return p => {
    const fem = !!L?.woman, spare = L?.spare ?? 0, skin = o.skin, hair = o.hair;
    const skinIx = L ? SKINS.indexOf(L.skin) : 3;
    // darker skins get warm amber and hazel eyes, bright enough to show
    const iris = skinIx >= 4 || skinIx < 0 ? [0xb07428, 0xc89038, 0x9a6a3a][spare % 3] : IRISES[spare % IRISES.length];
    const u = st === 7 ? 1 : 2, cells = 16 / u;
    const cell = (x: number, y: number, c: number) => p.rect(x * u, y * u, u, u, c);
    p.rect(0, 0, 16, 16, skin);
    for (let y = 0; y < 16; y++) { p.px(0, y, tone(skin, 0.95)); p.px(15, y, tone(skin, 0.95)); } // a touch of depth at the sides
    // hair: bangs, a lock between the eyes, side locks (long on girls, past the cheeks)
    const bald = L?.style === 'buzz';
    const short = !fem && (L?.style === 'buzz' || L?.style === 'short');
    const ends = u === 2 ? (fem ? BANGS8.girl : BANGS8.boy) : (fem ? BANGS16.girl : BANGS16.boy);
    for (let x = 0; x < cells; x++) {
      let end = ends[x];
      if (bald) end = Math.min(end, u === 2 ? 3 : 6);
      if (fem && !longKid(L) && (x === 0 || x === cells - 1)) end = u === 2 ? 6 : 13; // tied-up hair: shorter side locks
      if (short && (x === 0 || x === cells - 1)) end = u === 2 ? 5 : 10;
      for (let y = 0; y < end; y++) {
        let c = strand(hair, x * u);
        if (y === end - 1 && x > 0 && x < cells - 1) c = tone(c, 0.88); // the bang tips a shade darker
        if (u === 1 && y === end - 3 && (x === 4 || x === 11)) c = tone(hair, 1.28); // a highlight
        cell(x, y, c);
      }
      if (end < cells) cell(x, end, tone(skin, 0.9)); // the shadow under the bangs
    }
    // eyes: just under the bangs, a gap of skin between them
    const lash = fem ? INK : mix(skin, INK, 0.8);
    if (sad) {
      for (const [a, b] of [[2, 5], [10, 13]]) { p.px(a, 10, lash); p.px(a + 1, 9, lash); p.px(b - 1, 9, lash); p.px(b, 10, lash); }
      p.px(5, 11, 0x8ad0ff); p.px(5, 12, 0x6ab8f0);
    } else if (st === 6) {
      for (const x0 of [1, 5]) { cell(x0, 4, lash); cell(x0 + 1, 4, lash); }
      cell(1, 5, mix(iris, WHITE, 0.28)); cell(2, 5, iris); cell(5, 5, iris); cell(6, 5, mix(iris, WHITE, 0.28));
    } else {
      // anime eyes, 4 wide: lash on top (a flick at the outer corner on girls), pupil inside, iris dark above and
      // bright below, a light pixel at the outer bottom, a highlight
      const dark = mix(iris, INK, 0.38), bright = mix(iris, WHITE, 0.18), light = mix(WHITE, skin, 0.22);
      for (const [outer, dir] of [[2, 1], [13, -1]]) {
        for (let i = 0; i < 4; i++) p.px(outer + dir * i, 8, lash);
        if (fem) { p.px(outer - dir, 8, lash); p.px(outer - dir, 9, lash); }
        p.px(outer, 9, dark); p.px(outer, 10, light);
        p.px(outer + dir, 9, dark); p.px(outer + dir, 10, bright);
        p.px(outer + dir * 2, 9, dark); p.px(outer + dir * 2, 10, bright);
        p.px(outer + dir * 3, 9, INK); p.px(outer + dir * 3, 10, INK);
        p.px(outer + dir * 2, 9, WHITE); // the highlight, toward the middle
        if (fem) p.px(outer, 11, mix(skin, INK, 0.25)); // a soft lower lash
      }
    }
    if (o.glasses) {
      const G = 0xc8a040;
      for (const x0 of [2, 10]) { for (let x = x0 - 1; x <= x0 + 4; x++) { p.px(x, 7, G); p.px(x, 12, G); } for (let y = 8; y < 12; y++) { p.px(x0 - 1, y, G); p.px(x0 + 4, y, G); } }
      p.px(7, 9, G); p.px(8, 9, G);
    }
    // soft blush beside and under the eyes, the barest hint of a mouth
    const bl = mix(skin, 0xf0607a, fem ? 0.3 : 0.16);
    if (u === 2) { cell(1, 6, bl); cell(6, 6, bl); } else { p.rect(2, 12, 2, 1, bl); p.rect(12, 12, 2, 1, bl); p.px(1, 12, mix(skin, bl, 0.5)); p.px(14, 12, mix(skin, bl, 0.5)); }
    p.px(sad ? 7 : 8, 14, tone(skin, 0.92));
    if (o.beard !== undefined) for (let y = 13; y < 16; y++) for (let x = 2; x < 14; x++) if (y > 13 || (x < 6 || x > 9)) p.px(x, y, (x + y) % 3 ? o.beard : tone(o.beard, 0.9));
  };
}
/** Hair over the head: a shell over the top half (its front is the top of the bangs, with a clip or goggles),
 *  side panels, a back panel and (long hair) locks over the shoulders. */
function kidHair(s: Shape, st: number, o: Outfit, L?: Looks) {
  const hair = o.hair, fem = !!L?.woman, spare = L?.spare ?? 0, u = st === 7 ? 1 : 2;
  const strands: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, strand(hair, Math.floor(x / u) * u)); };
  const clip = fem ? CLIPS[(spare >> 2) & 7] : 0;
  const goggles = !fem && (spare & 12) === 12;
  const front: Paint = p => {
    strands(p);
    if (clip) { const x = p.w - 4, y = 2; p.px(x, y - 1, clip); p.px(x - 1, y, clip); p.px(x + 1, y, clip); p.px(x, y + 1, clip); p.px(x, y, 0xffe070); }
    if (goggles) {
      p.rect(0, 3, p.w, 1, 0x3a3030);
      for (const x0 of [3, p.w - 7]) { p.rect(x0, 1, 4, 4, 0x6a5a48); p.rect(x0 + 1, 2, 2, 2, 0x8ad0e8); p.px(x0 + 1, 2, 0xe8f8ff); }
    }
  };
  const FP = { pz: 32 };
  if (L?.style !== 'buzz') s.box(0.52, 0.17, 0.5, 0, 0.425, 0, { all: strands, pz: front }, 0, FP);
  // side panels down beside the face (longer on girls with their hair down)
  const low = longKid(L) ? -0.16 : fem ? (L?.style === 'bob' ? 0.08 : 0.12) : L?.style === 'buzz' ? 0.36 : 0.2;
  const h = 0.51 - low;
  for (const sx of [-1, 1]) s.box(0.03, h, 0.5, sx * 0.262, low + h / 2, 0, strands);
  if (fem) s.box(0.52, 0.51 - Math.min(low, 0.1), 0.03, 0, (0.51 + Math.min(low, 0.1)) / 2, -0.258, strands);
  // long hair: locks over the shoulders and onto the chest
  if (longKid(L)) for (const sx of [-1, 1]) s.box(0.08, 0.4, 0.09, sx * 0.225, -0.02, 0.2, strands);
  // a bow on some girls
  if (fem && !clip && (spare & 16)) { const B = [0xf05a8a, 0x5aa8f0, 0xf0d040, 0xa070e0][spare & 3]; s.box(0.14, 0.09, 0.06, 0.16, 0.52, 0.12, speckle(B)).box(0.05, 0.06, 0.07, 0.16, 0.52, 0.12, speckle(tone(B, 0.8))); }
}

function outfitKit(o: Outfit, seed: number, L?: Looks): () => Kit {
  return () => {
    // the new face styles paint the front 16 x 16 (32 px per block, like the player's face); the kids' look has smooth skin
    const st = faceStyle, FP = st ? { pz: 32 } : undefined, kid = isKid(st);
    const S = new Skin(L && !kid ? 128 : 256, seed); // (the kids' look's hair boxes need the bigger texture)
    const skin = kid ? speckle(o.skin) : speckle(o.skin, [[tone(o.skin, 0.95), 0.08]]), hair = speckle(o.hair, [[tone(o.hair, 1.15), 0.2]]);
    const front = (sad: boolean) => kid ? kidFace(st, o, sad, L) : st ? styledFace(st, o, sad, L) : face(o, sad, L);
    const head = new Shape(S, 24).box(0.5, 0.5, 0.48, 0, 0.25, 0, { all: skin, pz: front(false), px: headSide(o, 'left', L), nx: headSide(o, 'right', L), nz: hair, py: hair, ny: skin }, 0, FP);
    if (kid) kidHair(head, st, o, L);
    if (L) hairBoxes(head, L, o.hair);
    o.hat(head);
    const sad = new Shape(S, 24).box(0.5, 0.5, 0.012, 0, 0.25, 0.246, { all: skin, pz: front(true) }, 0, FP).build();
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
/** Buns, ponytails, braids, long and curly hair: boxes in the head's own mesh (head origin at the neck). */
function hairBoxes(s: Shape, L: Looks, c: number) {
  const hp = speckle(c, [[tone(c, 1.15), 0.2], [tone(c, 0.88), 0.15]]);
  const tie = speckle(0xe05a7a);
  switch (L.style) {
    case 'ponytail': s.box(0.14, 0.08, 0.1, 0, 0.36, -0.28, tie).box(0.16, 0.36, 0.12, 0, 0.16, -0.31, hp); break;
    case 'braids':
      for (const x of [-0.2, 0.2]) s.box(0.11, 0.34, 0.11, x, -0.1, -0.14, { all: (p: Pen) => { hp(p); for (let y = 1; y < p.h; y += 3) p.rect(0, y, p.w, 1, tone(c, 0.8)); p.rect(0, p.h - 2, p.w, 1, 0x6ab0e0); } });
      break;
    case 'bun': s.box(0.24, 0.2, 0.2, 0, 0.5, -0.2, hp); break;
    case 'long': s.box(0.5, 0.42, 0.06, 0, 0.06, -0.27, hp); break;
    case 'curly': s.box(0.58, 0.36, 0.1, 0, 0.12, -0.26, hp).box(0.06, 0.3, 0.4, -0.28, 0.22, -0.02, hp).box(0.06, 0.3, 0.4, 0.28, 0.22, -0.02, hp); break;
    case 'bob': s.box(0.54, 0.26, 0.06, 0, 0.16, -0.26, hp).box(0.04, 0.26, 0.46, -0.268, 0.16, 0, hp).box(0.04, 0.26, 0.46, 0.268, 0.16, 0, hp); break;
    case 'curlyM': s.box(0.52, 0.06, 0.5, 0, 0.53, 0, hp); break;
  }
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
/** With their own looks (hair from the look), the hairdresser wears just a gold hair clip. */
const HAIR_CLIP = (s: Shape) => { s.box(0.2, 0.05, 0.05, 0.12, 0.5, 0.2, speckle(0xffd23d)); };

// ---------------------------------------------------------------- looks: the job's outfit on each person
/** Dress versions of each job's outfit: [dress colour, a pattern on it, an apron or vest over it (or none)]. */
const DRESS: Record<VillagerKind, { c: number; dots?: number; over?: Paint; hat?: (s: Shape) => void }> = {
  // a buttercup sundress with little white flowers, and the straw hat
  farmer: { c: 0xf2c84a, dots: 0xffffff },
  // a brown dress, a leather apron and a red headscarf
  smith: { c: 0x8a5a3a, over: p => { const AP = 0x6a4428; p.rect(2, 3, p.w - 4, p.h - 3, AP); p.rect(2, 3, p.w - 4, 1, tone(AP, 1.25)); p.px(3, 1, AP); p.px(p.w - 4, 1, AP); p.px(3, 2, AP); p.px(p.w - 4, 2, AP); },
    hat: s => { s.box(0.53, 0.14, 0.51, 0, 0.45, 0, speckle(0xc83a3a, [[0xf0f0f0, 0.08]])).box(0.12, 0.12, 0.08, 0, 0.36, -0.27, speckle(0xc83a3a)); } },
  // the purple robe as a long dress with gold trim
  librarian: { c: 0x6a4aa8, over: p => { p.rect(0, p.h - 4, p.w, 1, 0xe0c060); p.px(p.w >> 1, 2, 0xe0c060); } },
  // a green dress under a woolly vest
  shepherd: { c: 0x4a9a5a, over: p => { for (let y = 0; y < p.h - 4; y++) for (let x = 0; x < p.w; x++) if (x < 3 || x >= p.w - 3) p.px(x, y, ((x + (y >> 1) * 2) & 3) === 1 ? 0xd5ccbc : 0xeee8dc); } },
  // a blue dress under the yellow raincoat
  fisher: { c: 0x3a6ab0, over: p => { p.rect(0, 0, 3, p.h - 3, 0xf0c030); p.rect(p.w - 3, 0, 3, p.h - 3, 0xf0c030); } },
  // a denim pinafore with the orange vest stripe
  builder: { c: 0x4a6ab0, over: p => { p.rect(0, 0, 3, p.h - 2, 0xf07a20); p.rect(p.w - 3, 0, 3, p.h - 2, 0xf07a20); p.rect(0, 6, p.w, 2, 0xf8e040); } },
  // a pink dress with a teal collar and hem, scissors in the pocket
  hairdresser: { c: 0xf08ab8, over: p => { p.rect(0, 0, p.w, 2, 0x3ab8b0); p.rect(0, p.h - 3, p.w, 1, 0x3ab8b0); p.px(4, 8, 0xd8d8e0); p.px(5, 8, 0xd8d8e0); p.px(4, 7, 0xd8d8e0); } },
};
function lookOutfit(job: VillagerKind, L: Looks): Outfit {
  const o: Outfit = { ...OUTFITS[job] };
  o.skin = L.skin; o.hair = L.hair;
  o.brow = L.old ? 0xb0b0b0 : tone(L.hair, L.hair > 0xb00000 ? 0.7 : 0.75);
  o.beard = L.beard ? (L.old ? 0xf2f2f2 : L.hair) : job === 'fisher' && !L.woman && L.old ? 0xf4f4f4 : undefined;
  if (L.woman) o.beard = undefined;
  if (job === 'librarian') o.glasses = !L.woman || L.style === 'bun' || L.old;
  if (job === 'hairdresser') o.hat = HAIR_CLIP;
  if (isKid(faceStyle)) {
    // the kids' look: fun hair colours on some (never the grey-haired), beards only on the old
    if (!L.old && (L.spare ?? 0) % 4 === 3) { o.hair = FUN_HAIR[((L.spare ?? 0) >> 2) & 7]; o.brow = tone(o.hair, 0.75); }
    if (!L.old) o.beard = undefined;
  }
  if (L.woman && L.dress) {
    const D = DRESS[job];
    const dress: Paint = p => { cloth(D.c)(p); if (D.dots !== undefined) for (let y = 1; y < p.h; y += 3) for (let x = (y % 2) * 2; x < p.w; x += 4) p.px(x, y, D.dots); D.over?.(p); };
    const skirtTex: Paint = p => { cloth(D.c)(p); if (D.dots !== undefined) for (let y = 1; y < p.h; y += 3) for (let x = (y % 2) * 2 + 1; x < p.w; x += 4) p.px(x, y, D.dots); p.rect(0, p.h - 1, p.w, 1, tone(D.c, 0.8)); };
    o.body = { all: dress, py: cloth(D.c), ny: cloth(D.c) };
    o.extra = s => { s.box(0.6, 0.36, 0.38, 0, 0.6, 0, { all: skirtTex, ny: cloth(tone(D.c, 0.7)), py: cloth(D.c) }); };
    o.legs = { all: (p: Pen) => { speckle(L.skin, [[tone(L.skin, 0.95), 0.08]])(p); p.rect(0, 0, p.w, 4, tone(D.c, 0.8)); p.rect(0, p.h - 3, p.w, 3, 0x7a3a4a); }, ny: speckle(0x5a2a3a) };
    o.sleeve = D.c;
    if (D.hat) o.hat = D.hat;
  }
  return o;
}
const lookKit = (job: VillagerKind) => (look: number): Kit => outfitKit(lookOutfit(job, decodeLook(look)), 1000 + look, decodeLook(look))();
FOLK.forEach((k, i) => { KITS[k] = outfitKit(OUTFITS[k], 300 + i); LOOK_KITS[k] = lookKit(k); });
/** Switches every villager's face style (0-8, see FACE_STYLES). Folk already out need `Entities.refreshLooks(FOLK)`;
 *  dev builds: `__gc.setFaceStyle(n)` does both. */
export function setFaceStyle(n: number) {
  faceStyle = Math.max(0, Math.min(FACE_STYLES.length - 1, Math.floor(n)));
  forgetKits(FOLK);
}
export type { Job };
