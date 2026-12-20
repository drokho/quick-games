// The Good Witch: a kind old witch who lives in each candy house (world/candyhouse.ts). A tall starry hat,
// a lilac robe with a rainbow hem, silver curls, rosy cheeks and a big smile, and a little star wand. By day
// she potters between her Bubbling Pot, her jar shelves and the lollipop garden; at night she stays in.
// She can't be hurt (like village folk) and isn't scary. Tap her to swap for candy and her boost potions
// (boosts.ts), which she brews fresh each day: a couple of each, one Starshine.
//
// Like village folk, the host's game runs her (entities.ts calls `brain`) and sends her to guests in the
// creature list (the 'witch' kind is added to the end of MOB_KINDS here). Guests trade from their own bag.
// Cheap: she only thinks about a few waypoints, and only while someone is near her house.

import { B } from './blocks';
import { I, itemDef, itemName } from './items';
import { Mob, MobKind, MOBS, MOB_KINDS, KITS, EXTRA_ANIM, Kit, Skin, Shape, Paint, Pen, speckle, both, tone } from './entities';
import { Generator } from './world/gen';
import { CandyHome, candyHomesNear, findCandy } from './world/candyhouse';
import { hash3 } from './noise';
import { sfx } from './audio';
import { el, slotHTML } from './ui/hud';
import type { Game } from './game';

export const WITCH = 'witch' as MobKind;
// a new creature kind, added at the end (guests get creatures by their index in MOB_KINDS)
(MOBS as Record<string, (typeof MOBS)[MobKind]>)[WITCH] = { name: 'Good Witch', hp: 20, w: 0.6, h: 1.95, speed: 1.2, hostile: false, drops: [] };
if (!MOB_KINDS.includes(WITCH)) MOB_KINDS.push(WITCH);
export const isWitch = (m: Mob) => m.kind === WITCH;

const NAMES = ['Willow', 'Clementine', 'Bramblewick', 'Honeysuckle', 'Marigold', 'Periwinkle'];

// ---------------------------------------------------------------- looks
const SKIN = 0xf2c6a8, HAIR = 0xe8e8f4, ROBE = 0x9a7ad8, HAT = 0x5a3ab0, STAR = 0xffd84a, PINK = 0xf27aa8, CHEEK = 0xf29aa6;
const RAINBOW = [0xf05a5a, 0xf0a040, 0xf0d850, 0x70c860, 0x50a8f0];
const cloth = (c: number): Paint => speckle(c, [[tone(c, 1.08), 0.1], [tone(c, 0.92), 0.1]]);
/** Little gold stars dotted over a face. */
const stars = (base: number, n = 3): Paint => p => {
  cloth(base)(p);
  for (let i = 0; i < n; i++) {
    const x = 1 + Math.floor(p.rnd() * (p.w - 2)), y = 1 + Math.floor(p.rnd() * (p.h - 2));
    p.px(x, y, STAR); p.px(x - 1, y, tone(STAR, 0.8)); p.px(x + 1, y, tone(STAR, 0.8)); p.px(x, y - 1, tone(STAR, 0.8)); p.px(x, y + 1, tone(STAR, 0.8));
  }
};
/** A kind face, 12 x 12: silver fringe, smiling eyes, rosy cheeks and a big smile. */
const face: Paint = p => {
  speckle(SKIN, [[tone(SKIN, 0.96), 0.08]])(p);
  p.rect(0, 0, p.w, 2, HAIR); p.px(0, 2, HAIR); p.px(p.w - 1, 2, HAIR); p.px(0, 3, HAIR); p.px(p.w - 1, 3, HAIR);
  // happy, crinkly eyes (little upside-down u's) with a glint
  for (const x0 of [2, 7]) { p.px(x0, 5, 0x3a2420); p.px(x0 + 1, 4, 0x3a2420); p.px(x0 + 2, 5, 0x3a2420); p.px(x0 + 1, 5, 0x6a4a40); }
  p.px(5, 7, tone(SKIN, 0.86)); p.px(6, 7, tone(SKIN, 0.86));
  for (const x0 of [1, 9]) { p.px(x0, 7, CHEEK); p.px(x0 + 1, 7, CHEEK); p.px(x0, 8, tone(CHEEK, 1.05)); p.px(x0 + 1, 8, CHEEK); }
  const M = 0xa83a4a;
  p.px(3, 8, M); p.px(8, 8, M); for (let x = 4; x <= 7; x++) p.px(x, 9, M); p.px(5, 10, 0xf07a8a); p.px(6, 10, 0xf07a8a);
};
const headSide = (front: 'left' | 'right'): Paint => p => {
  speckle(SKIN, [[tone(SKIN, 0.96), 0.08]])(p);
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const back = front === 'right' ? x < p.w - 4 : x > 3;
    if (y < 2 || (back && y < 11)) p.px(x, y, (x * 3 + y) % 5 ? HAIR : 0xc8c8dc); // silver curls down the back
  }
  p.px(front === 'right' ? p.w - 3 : 2, 7, CHEEK);
};
const hairBack: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) p.px(x, y, (x * 3 + y) % 5 ? HAIR : 0xc8c8dc); };
/** The robe: lilac with a gold star brooch, a pink sash and a rainbow hem. */
const robeFront: Paint = p => {
  cloth(ROBE)(p);
  p.rect(0, 7, p.w, 2, PINK);
  p.px(p.w >> 1, 3, STAR); p.px((p.w >> 1) - 1, 3, tone(STAR, 0.8)); p.px((p.w >> 1) + 1, 3, tone(STAR, 0.8)); p.px(p.w >> 1, 2, tone(STAR, 0.8)); p.px(p.w >> 1, 4, tone(STAR, 0.8));
};
const hem: Paint = p => { cloth(ROBE)(p); RAINBOW.forEach((c, i) => p.rect(0, p.h - 6 + i, p.w, 1, c)); p.rect(0, p.h - 1, p.w, 1, 0x6a3a4a); };

KITS[WITCH] = (): Kit => {
  const S = new Skin(256, 909);
  const skin = speckle(SKIN, [[tone(SKIN, 0.96), 0.08]]);
  const hatC = stars(HAT, 2);
  const head = new Shape(S, 24)
    .box(0.5, 0.5, 0.48, 0, 0.25, 0, { all: skin, pz: face, px: headSide('left'), nx: headSide('right'), nz: hairBack, py: speckle(HAIR), ny: skin })
    .box(0.54, 0.3, 0.1, 0, 0.12, -0.26, hairBack) // curls down the back
    // the hat: a wide brim with a pink band, then a tall cone of shrinking boxes bending back a little
    .box(0.9, 0.05, 0.9, 0, 0.52, 0, { all: cloth(HAT), py: stars(HAT, 4) })
    .box(0.54, 0.08, 0.54, 0, 0.58, 0, cloth(PINK))
    .box(0.5, 0.2, 0.5, 0, 0.72, 0, hatC)
    .box(0.38, 0.2, 0.38, 0, 0.9, -0.03, hatC)
    .box(0.26, 0.2, 0.26, 0, 1.07, -0.08, hatC)
    .box(0.15, 0.17, 0.15, 0, 1.22, -0.14, cloth(HAT))
    .box(0.12, 0.12, 0.12, 0, 1.34, -0.2, speckle(STAR, [[0xfff6c0, 0.3]]), 0.9); // a glowing star on the tip
  const body = new Shape(S, 24).box(0.56, 0.74, 0.34, 0, 1.08, 0, { all: cloth(ROBE), pz: robeFront, nz: both(cloth(ROBE), p => p.rect(0, 7, p.w, 2, PINK)), py: cloth(ROBE) });
  const sleeve = (p: Pen) => { cloth(ROBE)(p); p.rect(0, p.h - 5, p.w, 1, PINK); p.rect(0, p.h - 4, p.w, 4, SKIN); };
  const arm = () => new Shape(S, 24).box(0.22, 0.68, 0.22, 0, -0.34, 0, { all: sleeve, py: cloth(ROBE), ny: skin });
  const armL = arm().build();
  // the right hand holds a little wand with a star on the end
  const armR = arm().box(0.05, 0.05, 0.4, 0, -0.62, 0.18, speckle(0x7a4a2a)).box(0.12, 0.12, 0.06, 0, -0.62, 0.42, speckle(STAR, [[0xfff6c0, 0.3]]), 0.9).build();
  // a long robe instead of legs (the two halves still swing a little as she walks)
  const leg = new Shape(S, 24).box(0.27, 0.72, 0.32, 0, -0.36, 0, { all: hem, py: cloth(ROBE), ny: speckle(0x6a3a4a) }).build();
  return {
    tex: S.tex,
    parts: [
      { name: 'body', geo: body.build(), at: [0, 0, 0] },
      { name: 'head', geo: head.build(), at: [0, 1.44, 0] },
      { name: 'armL', geo: armL, at: [-0.39, 1.4, 0] }, { name: 'armR', geo: armR, at: [0.39, 1.4, 0] },
      { name: 'leg0', geo: leg, at: [-0.14, 0.72, 0] }, { name: 'leg1', geo: leg, at: [0.14, 0.72, 0] },
    ],
  };
};

// ---------------------------------------------------------------- moving about (also on guests)
type Pose = 'idle' | 'walk' | 'stir' | 'reach' | 'tend' | 'sleep';
const POSE = new WeakMap<Mob, { pose: Pose; happy: number }>();
const poseOf = (m: Mob) => { let p = POSE.get(m); if (!p) { p = { pose: 'idle', happy: 0 }; POSE.set(m, p); } return p; };
EXTRA_ANIM[WITCH] = (m, sp, t) => {
  const P = m.parts!, L = poseOf(m), [armL, armR] = P.arms, head = P.head!;
  const mv = Math.min(1, sp), ph = t + m.id * 1.3, sw = Math.sin(m.walk) * 0.5 * mv;
  let ax = -sw, bx = sw, az = 0.05, bz = -0.05, hx = 0, hy = 0, hz = 0;
  switch (mv > 0.3 ? 'walk' : L.pose) {
    case 'stir': bx = -1.1 + Math.sin(ph * 3) * 0.25; bz = -0.2 + Math.cos(ph * 3) * 0.25; ax = -0.4; hx = 0.35; break; // stirring the pot with her wand
    case 'reach': ax = -2.4 + Math.sin(ph * 1.5) * 0.15; hx = -0.25; hy = Math.sin(ph * 0.5) * 0.2; break; // reaching for a jar
    case 'tend': bx = -1.4 + Math.sin(ph * 8) * 0.3; ax = -0.6; hx = 0.5; break; // a sprinkle of sparkles on the lollipops
    case 'sleep': hx = 0.3 + Math.sin(ph * 0.8) * 0.04; hz = 0.15; ax = bx = 0; break; // a nap by her bed
    case 'idle': hy = Math.sin(ph * 0.45) * 0.4; hz = Math.sin(ph * 0.7) * 0.06; break; // humming, a little sway
  }
  if (t < L.happy) { ax = -2.6 + Math.sin(ph * 10) * 0.25; bx = -2.6 - Math.sin(ph * 10) * 0.25; hx = -0.15; }
  armL.rotation.set(ax, 0, az); armR.rotation.set(bx, 0, bz);
  head.rotation.set(hx, hy, hz);
  const b = Math.sin(ph * 2) * 0.012;
  P.body!.scale.set(1 + b, 1 + b, 1);
};

// ---------------------------------------------------------------- trades
export interface WitchTrade { give: [number, number][]; get: [number, number]; stock: number; key: string }
const T = (key: string, give: [string, number][], get: [string, number], stock: number): WitchTrade | null => {
  const g = give.map(([k, n]) => [I[k], n] as [number, number]);
  return g.every(x => x[0] !== undefined) && I[get[0]] !== undefined ? { key, give: g, get: [I[get[0]], get[1]], stock } : null;
};
/** Her potions (a couple a day each, Starshine the dearest and only one), then candy to start you off. */
const TRADES: WitchTrade[] = [
  T('speed', [['candy_cane', 3], ['yellow_flower', 2]], ['potion_speed', 1], 2),
  T('gills', [['lollipop', 2], ['blue_flower', 2], ['lily', 1]], ['potion_gills', 1], 2),
  T('jump', [['gumdrop', 4], ['gold_bar', 1]], ['potion_jump', 1], 2),
  T('feather', [['feather', 4], ['chocolate_bar', 1]], ['potion_feather', 1], 2),
  T('hearty', [['apple', 2], ['red_flower', 2], ['gold_bar', 1]], ['potion_hearty', 1], 2),
  T('tough', [['iron_bar', 4], ['chocolate_bar', 2]], ['potion_tough', 1], 2),
  T('star', [['glimmer', 2], ['sparkdust', 6], ['gold_bar', 2], ['glowshroom', 1]], ['potion_star', 1], 1),
  T('canes', [['bread', 2]], ['candy_cane', 3], 4),
  T('lollies', [['pink_tulip', 2]], ['lollipop', 2], 4),
  T('gums', [['apple', 2]], ['gumdrop', 4], 4),
  T('choc', [['wheat_item', 3]], ['chocolate_bar', 2], 4),
  T('cakes', [['glass_bottle', 3]], ['cupcake', 2], 4),
].filter((t): t is WitchTrade => !!t);

// ---------------------------------------------------------------- the host's side: her mind
interface Mind {
  home: CandyHome; route: [number, number][]; task: string; taskT: number; look: [number, number] | null;
  garden: number; stuck: number; lastD: number; checkT: number; clock: number; speed: number; talkT: number;
}
/** Dusk: she goes in (and stays in till morning). */
const isNight = (g: Game) => g.dayLevel() < 0.35;

export class Witches {
  private live = new Map<string, Mob>();
  private minds = new Map<Mob, Mind>();
  private t = 0;
  constructor(private game: Game) {}
  private get gen(): Generator | null { const g = this.game.world.gen; return this.game.dim === 0 && g instanceof Generator && !g.flat ? g : null; }

  /** Once a second: bring her out when someone comes near her house, forget her when she's gone. */
  tick(dt: number) {
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 1;
    for (const [k, m] of this.live) if (m.dead || this.game.dim !== 0) { this.minds.delete(m); this.live.delete(k); }
    const g = this.game, gen = this.gen;
    if (!gen || g.ents.puppet) return;
    for (const h of candyHomesNear(gen, g.world.seed, g.body.x, g.body.z, 60)) {
      if (this.live.has(h.key) || !g.world.isLoaded(h.x, h.z) || !g.world.isLoaded(h.pot[0], h.pot[1])) continue;
      const m = g.ents.spawnMob(WITCH, h.pot[0] + 0.5, h.y + 1.05, h.pot[1] + 0.5);
      this.minds.set(m, { home: h, route: [], task: '', taskT: 0, look: null, garden: -1, stuck: 0, lastD: 99, checkT: 0, clock: 0, speed: 0, talkT: 0 });
      m.brain = (mm, d) => this.think(mm, d);
      this.live.set(h.key, m);
    }
  }

  /** Which house she belongs to (on guests too: worked out from where she is). */
  homeOf(m: Mob): CandyHome | null {
    const st = this.minds.get(m);
    if (st) return st.home;
    const gen = this.gen;
    return gen ? candyHomesNear(gen, this.game.world.seed, m.body.x, m.body.z, 24)[0] ?? null : null;
  }
  nameOf(m: Mob) {
    const h = this.homeOf(m);
    return NAMES[Math.floor(hash3(h?.x ?? m.id, 5, h?.z ?? 0, 77) * NAMES.length)];
  }
  /** Stands still and looks at you while you swap. */
  faceTo(m: Mob, x: number, z: number) {
    const st = this.minds.get(m);
    if (st) { st.route = []; st.look = [x - 0.5, z - 0.5]; st.talkT = 8; st.task = ''; poseOf(m).pose = 'idle'; }
    else m.yaw = Math.atan2(x - m.body.x, z - m.body.z);
  }
  /** A happy wave after a swap. */
  cheer(m: Mob) { poseOf(m).happy = performance.now() / 1000 + 1.6; if (m.body.onGround && !this.game.ents.puppet) m.body.vy = 4.5; }
  /** Bumped by a player: she just giggles and hops back (she can't be hurt). */
  poke(m: Mob, fromX: number, fromZ: number) {
    sfx.witchGiggle();
    m.hp = MOBS[m.kind].hp;
    if (this.game.ents.puppet) return;
    const dx = m.body.x - fromX, dz = m.body.z - fromZ, l = Math.hypot(dx, dz) || 1;
    m.body.vx = dx / l * 3; m.body.vz = dz / l * 3; m.body.vy = 3.5;
  }

  /** Today's stock left of a trade (kept in the save for the host; guests count their own). */
  left(m: Mob, t: WitchTrade) {
    const rec = this.stockRec(m);
    return Math.max(0, t.stock - (rec.sold[t.key] ?? 0));
  }
  private stockRec(m: Mob) {
    const g = this.game, key = this.homeOf(m)?.key ?? 'none';
    const all = (g.save.witch ??= {});
    let rec = all[key];
    if (!rec || rec.day !== g.day) rec = all[key] = { day: g.day, sold: {} };
    return rec;
  }
  sold(m: Mob, t: WitchTrade) { const rec = this.stockRec(m); rec.sold[t.key] = (rec.sold[t.key] ?? 0) + 1; }

  // ---------------------------------------------------------------- thinking (host only)
  private think(m: Mob, dt: number): number {
    m.hp = MOBS[m.kind].hp;
    const st = this.minds.get(m);
    if (!st) return 0;
    const g = this.game, b = m.body, h = st.home;
    st.clock += dt;
    const far = Math.hypot(b.x - g.body.x, b.z - g.body.z) > 40;
    if (far && st.clock < 0.5) return st.speed;
    const step = st.clock; st.clock = 0;
    st.taskT -= step; st.talkT -= step;
    const L = poseOf(m);
    if (st.talkT > 0) { L.pose = 'idle'; if (st.look) m.dir = Math.atan2(st.look[0] + 0.5 - b.x, st.look[1] + 0.5 - b.z); return st.speed = 0; }
    const night = isNight(g) || g.weather.rain > 0.6;
    // a new thing to do now and then (and straight in at dusk)
    if (st.taskT <= 0 || (night && st.garden >= 0 && st.task !== 'in')) this.pick(st, night);
    if (st.route.length) {
      const [tx, tz] = st.route[0];
      const dx = tx - b.x, dz = tz - b.z, d = Math.hypot(dx, dz);
      if (d < (st.route.length === 1 ? 0.45 : 0.4)) { st.route.shift(); st.stuck = 0; st.lastD = 99; return st.speed = 0.3; }
      this.door(h, tx, tz, d);
      if (b.hitWall && b.onGround) b.vy = 7.6;
      st.checkT -= step;
      if (st.checkT <= 0) {
        st.checkT = 1.5;
        // not getting closer: after a few tries she just pops over there (with a sparkle, she is a witch)
        if (st.lastD - d < 0.25 && ++st.stuck >= 3) { b.x = tx; b.z = tz; b.y = h.y + 1.05; b.vx = b.vz = b.vy = 0; st.route.shift(); st.stuck = 0; }
        st.lastD = d;
      }
      m.dir = Math.atan2(dx, dz);
      L.pose = 'walk';
      return st.speed = MOBS[m.kind].speed * Math.min(1, d + 0.3);
    }
    // there: do the thing
    L.pose = st.task === 'pot' ? 'stir' : st.task === 'shelf' ? 'reach' : st.task === 'garden' ? 'tend' : st.task === 'bed' ? 'sleep' : 'idle';
    if (st.task === 'pot' && Math.random() < 0.01 && this.near(m, 12)) sfx.bubble();
    if (st.look) m.dir = Math.atan2(st.look[0] + 0.5 - b.x, st.look[1] + 0.5 - b.z);
    return st.speed = 0;
  }
  private near(m: Mob, r: number) { return Math.hypot(m.body.x - this.game.body.x, m.body.z - this.game.body.z) < r; }

  private pick(st: Mind, night: boolean) {
    const h = st.home, r = Math.random();
    st.taskT = 12 + Math.random() * 14;
    const task = night ? (this.game.dayLevel() < 0.15 && r < 0.6 ? 'bed' : r < 0.8 ? 'pot' : 'shelf') : r < 0.35 ? 'pot' : r < 0.55 ? 'shelf' : 'garden';
    const c = (p: [number, number]): [number, number] => [p[0] + 0.5, p[1] + 0.5];
    const route: [number, number][] = [];
    // coming in from the garden: back the way she went, then in through the door
    const goingOut = task === 'garden';
    if (st.garden >= 0) {
      const back = h.garden[st.garden].route.slice(0, -1).reverse();
      route.push(...back.map(c), c(h.doorOut));
      st.garden = -1;
      if (!goingOut) route.push(c(h.door), c(h.doorIn));
    } else if (goingOut) route.push(c(h.doorIn), c(h.door), c(h.doorOut));
    if (goingOut) {
      st.garden = Math.floor(Math.random() * h.garden.length);
      const gd = h.garden[st.garden];
      route.push(...gd.route.map(c));
      st.look = gd.look;
    } else {
      const at = task === 'pot' ? h.pot : task === 'shelf' ? h.shelf : h.bed;
      st.look = task === 'pot' ? h.potLook : task === 'shelf' ? h.shelfLook : null;
      route.push(c(at));
    }
    st.task = task; st.route = route; st.stuck = 0; st.lastD = 99; st.checkT = 1.5;
  }

  /** Opens her door if someone closed it and she wants to go through. */
  private door(h: CandyHome, tx: number, tz: number, d: number) {
    if (d > 2.2 || Math.floor(tx) !== h.door[0] || Math.floor(tz) !== h.door[1]) return;
    const w = this.game.world, [x, z] = h.door, y = h.y + 1;
    if (w.get(x, y, z) !== B.door || w.getMeta(x, y, z) & 4) return;
    w.set(x, y, z, B.door, w.getMeta(x, y, z) | 4);
    if (w.get(x, y + 1, z) === B.door) w.set(x, y + 1, z, B.door, w.getMeta(x, y + 1, z) | 4);
    sfx.door();
  }

  // ---------------------------------------------------------------- dev helpers
  /** Dev builds: fly to the nearest candy house (creative): `__gc.game.witches.goCandy()`. */
  goCandy(dx = 0, dy = 3, dz = -12) {
    if (!import.meta.env.DEV) return null;
    const gen = this.gen;
    const s = gen ? findCandy(gen, this.game.world.seed, Math.floor(this.game.body.x), Math.floor(this.game.body.z)) : null;
    if (!s) return null;
    this.game.flying = true;
    this.game.teleport(s.x + 0.5 + dx, s.y + dy, s.z + 0.5 + dz);
    return s;
  }
  /** Dev: how many candy houses in a square 2A across round (0, 0), and the cherry grove's share of the land. */
  survey(A = 3000) {
    const gen = this.gen;
    if (!import.meta.env.DEV || !gen) return null;
    let cherry = 0, n = 0;
    for (let z = -A; z < A; z += 24) for (let x = -A; x < A; x += 24) { n++; if (gen.biome(x, z) === 'cherry') cherry++; }
    const houses = candyHomesNear(gen, this.game.world.seed, 0, 0, A).length;
    return { houses, cherryShare: cherry / n, blocksOfGrovePerHouse: Math.round(Math.sqrt((cherry / n) * 4 * A * A / Math.max(1, houses))) };
  }
  debug() {
    if (!import.meta.env.DEV) return null;
    return [...this.minds].map(([m, s]) => ({ id: m.id, x: m.body.x, y: m.body.y, z: m.body.z, task: s.task, route: s.route.length, pose: poseOf(m).pose, home: s.home.key }));
  }
}

// ---------------------------------------------------------------- the swap menu (ui/menus.ts openWitch makes the panel)
export function witchTrade(game: Game, m: Mob, body: HTMLDivElement, layer: HTMLElement, close: () => void) {
  const W = game.witches;
  W.faceTo(m, game.body.x, game.body.z);
  sfx.witchHello();
  el('div', 'baghelp', body, `Hello, dearie! I brew boost potions every day. Hold a potion to drink it. <small>(My pot makes more tomorrow.)</small>`);
  const list = el('div', 'trades', body);
  const draw = () => {
    list.innerHTML = '';
    for (const t of TRADES) {
      const row = el('div', 'trow', list), left = W.left(m, t);
      const can = left > 0 && t.give.every(([id, n]) => game.inv.count([id]) >= n);
      for (const [id, n] of t.give) {
        const s = el('div', 'slot' + (game.inv.count([id]) >= n ? '' : ' short'), row, slotHTML({ id, n }, true));
        s.title = `${n} ${itemName(id)}`;
      }
      el('div', 'tarrow', row, '➜');
      const out = el('div', 'slot big', row, slotHTML({ id: t.get[0], n: t.get[1] }, true));
      out.title = `${t.get[1]} ${itemName(t.get[0])}`;
      el('div', 'tname', row, `${itemName(t.get[0])}<small>${left ? `${left} left today` : 'All gone! More tomorrow'}</small>`);
      const b = el('button', 'btn ' + (can ? 'green' : ''), row, left <= 0 ? 'Sold out' : can ? 'Swap!' : 'Need more') as HTMLButtonElement;
      b.disabled = !can;
      b.onclick = () => {
        if (W.left(m, t) <= 0 || !t.give.every(([id, n]) => game.inv.count([id]) >= n)) return;
        for (const [id, n] of t.give) game.inv.remove([id], n);
        const d = itemDef(t.get[0]).tool || itemDef(t.get[0]).armor ? 0 : undefined;
        let over = 0;
        for (let k = 0; k < t.get[1]; k++) over += game.inv.add(t.get[0], 1, d);
        if (over) game.ents.drop(t.get[0], over, game.body.x, game.body.y + 1.2, game.body.z, d);
        W.sold(m, t);
        sfx.sparkle();
        W.cheer(m);
        const r = b.getBoundingClientRect();
        for (let k = 0; k < 6; k++) {
          const s = el('div', 'heartpop starpop', layer, '✦');
          s.style.left = `${r.left + r.width / 2 + (Math.random() - 0.5) * 70}px`; s.style.top = `${r.top}px`;
          s.style.animationDelay = `${k * 0.07}s`;
          setTimeout(() => s.remove(), 1400);
        }
        const thx = el('div', 'thanks', row, 'Enjoy, dearie! ✨');
        setTimeout(() => { thx.remove(); draw(); }, 900);
        game.inv.changed();
      };
    }
  };
  draw();
  const bye = el('button', 'btn big', body, 'Bye! 👋');
  bye.onclick = () => { sfx.click(); close(); };
}
