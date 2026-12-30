// The Grimwood Raiders and conquering castles (the castles themselves are built in world/castles.ts).
//
// Every castle on the plains is held by the Grimwood Raiders: footmen with swords and round shields who
// guard the gate and patrol the streets, archers on the walls and towers, and their Captain in the keep's
// great hall, holding the castle's banner. Beat the Captain, then tap the great banner behind the throne:
// the castle is yours. The raiders left poof away for good, a fanfare plays, every banner turns your
// colour, the gate swings open, the treasure room's chests unlock and village folk move into the town.
// On Peaceful the castle stands empty and the banner can be claimed straight away.
//
// Cheap on old tablets: only raiders within 48 blocks of a player are out (at most 16 at once); the
// rest are just "not beaten yet" in the save. Each one thinks a few times a second (straight-line
// steering, a jump when it bumps into something). The host runs them like other creatures (entities.ts
// calls `brain`); guests' hits come in through `net.hitMob` and archers' arrows hurt guests through
// `net.hurtOther`. Conquering is shared with a `castle` message and kept in the world head.

import * as THREE from 'three';
import { B, isOpaque } from './blocks';
import { I } from './items';
import { Mob, MOBS, MobKind, RaiderKind, KITS, EXTRA_ANIM, Kit, Skin, Shape, Paint, Paints, Pen, speckle, both, tone, Target } from './entities';
import { arrowKit } from './arrows';
import { rayBox } from './physics';
import { lightAt } from './world/mesher';
import { Generator } from './world/gen';
import { CastlePlan, CastleSite, Post, castlePlan, castlesNear, findCastle } from './world/castles';
import { FOLK } from './villagers';
import { ChestState } from './world/world';
import { rng } from './noise';
import { sfx } from './audio';
import type { Game } from './game';

/** What the save keeps about a castle (by its key): who's beaten, and who won it. */
export interface CastleSave { name: string; dead: number[]; by?: string; color?: number }

const ROLE_KIND: Record<Post['role'], RaiderKind> = { footman: 'raider_footman', archer: 'raider_archer', captain: 'raider_captain' };
const isRaider = (k: MobKind): k is RaiderKind => k === 'raider_footman' || k === 'raider_archer' || k === 'raider_captain';
/** Player colours (net.ts COLORS) as wool. */
const COLOR_WOOL = [B.wool_red, B.wool_blue, B.wool_lime, B.wool_yellow, B.wool_purple, B.wool_pink, B.wool_cyan, B.wool_orange, B.wool_white, B.wool_brown, B.wool_black, B.wool_green];
const ACTIVE_CAP = 16, NEAR = 48, FAR = 64;

// ---------------------------------------------------------------- looks
function cloth(c: number): Paint { return speckle(c, [[tone(c, 1.08), 0.1], [tone(c, 0.9), 0.1]]); }
const GREEN = 0x3f6a3a, BLACK = 0x2c2a30, RED = 0xc8383a, STEEL = 0xa8aeb8, LEATHER = 0x7a5030, GOLD = 0xe8c050;
/** A raider's face, 12 x 12: bushy brows in a grumpy V, round cheeks, a frown (or a moustache). */
function rface(skin: number, brow: number, tash: number | null): Paint {
  return p => {
    speckle(skin, [[tone(skin, 0.94), 0.1]])(p);
    // grumpy brows
    p.rect(2, 3, 3, 1, brow); p.px(4, 4, brow); p.rect(7, 3, 3, 1, brow); p.px(7, 4, brow);
    for (const x0 of [3, 7]) { p.rect(x0, 5, 2, 2, 0x1a1416); p.px(x0 + (x0 === 3 ? 1 : 0), 5, 0xffffff); }
    p.rect(5, 6, 2, 2, tone(skin, 0.8)); // a big nose
    p.px(2, 8, 0xe08878); p.px(9, 8, 0xe08878);
    if (tash !== null) { p.rect(3, 8, 6, 1, tash); p.px(2, 9, tash); p.px(9, 9, tash); p.rect(5, 10, 2, 1, 0x7a3030); }
    else { p.rect(4, 10, 4, 1, 0x7a3030); p.px(3, 9, 0x7a3030); p.px(8, 9, 0x7a3030); }
  };
}
/** The Grimwood badge: a little crooked red tree on the chest. */
const badge: Paint = p => {
  const m = p.w >> 1;
  p.rect(m - 1, 3, 2, 6, RED); p.rect(m - 3, 3, 6, 1, RED); p.px(m - 3, 2, RED); p.px(m + 2, 2, RED); p.px(m - 2, 9, RED); p.px(m + 1, 9, RED);
};
interface RaiderLook { skin: number; brow: number; tash: number | null; helm: (s: Shape) => void; body: Paints; sleeve: number; legs: Paints; scale: number; seed: number;
  right?: (s: Shape) => void; left?: (s: Shape) => void; back?: (s: Shape) => void }

function raiderKit(o: RaiderLook): () => Kit {
  return () => {
    const S = new Skin(256, o.seed);
    const skin = speckle(o.skin, [[tone(o.skin, 0.95), 0.08]]);
    const head = new Shape(S, 24).box(0.5, 0.5, 0.48, 0, 0.25, 0, { all: skin, pz: rface(o.skin, o.brow, o.tash), nz: speckle(0x4a3424), py: speckle(0x4a3424) });
    o.helm(head);
    const body = new Shape(S, 24).box(0.54, 0.72, 0.32, 0, 1.08, 0, o.body);
    o.back?.(body);
    const sl = o.sleeve;
    const armP: Paints = { all: (p: Pen) => { cloth(sl)(p); p.rect(0, p.h - 4, p.w, 4, 0x5a3a24); }, py: cloth(sl), ny: speckle(0x5a3a24) };
    const armR = new Shape(S, 24).box(0.22, 0.68, 0.22, 0, -0.34, 0, armP);
    o.right?.(armR);
    const armL = new Shape(S, 24).box(0.22, 0.68, 0.22, 0, -0.34, 0, armP);
    o.left?.(armL);
    const leg = new Shape(S, 24).box(0.24, 0.72, 0.26, 0, -0.36, 0, o.legs).build();
    const k = o.scale;
    return {
      tex: S.tex,
      parts: [
        { name: 'body', geo: body.build(), at: [0, 0, 0] },
        { name: 'head', geo: head.build(), at: [0, 1.44, 0] },
        { name: 'armL', geo: armL.build(), at: [-0.38, 1.4, 0] }, { name: 'armR', geo: armR.build(), at: [0.38, 1.4, 0] },
        { name: 'leg0', geo: leg, at: [-0.13, 0.72, 0] }, { name: 'leg1', geo: leg, at: [0.13, 0.72, 0] },
      ].map(p => k === 1 ? p : { ...p, geo: p.geo.clone().scale(k, k, k), at: p.at.map(v => v * k) }),
    };
  };
}
const boots = (c: number): Paints => ({ all: (p: Pen) => { cloth(c)(p); p.rect(0, p.h - 5, p.w, 5, 0x3a2618); p.rect(0, p.h - 5, p.w, 1, 0x5a3a24); }, py: cloth(c), ny: speckle(0x2a1a10) });
const tabard = (c: number, under: number): Paints => ({
  all: cloth(under),
  pz: both(cloth(under), (p: Pen) => { p.rect(2, 0, p.w - 4, p.h - 2, c); p.rect(2, p.h - 2, p.w - 4, 1, tone(c, 0.75)); p.rect(0, p.h - 6, p.w, 2, 0x4a3020); p.px(p.w >> 1, p.h - 6, GOLD); }, badge),
  nz: both(cloth(under), (p: Pen) => { p.rect(2, 0, p.w - 4, p.h - 2, c); p.rect(0, p.h - 6, p.w, 2, 0x4a3020); }),
  py: cloth(c), ny: cloth(under),
});
const steel = speckle(STEEL, [[tone(STEEL, 1.12), 0.15], [tone(STEEL, 0.85), 0.15]]);
const sword = (s: Shape) => {
  s.box(0.07, 0.62, 0.13, 0, -1.0, 0.1, { all: speckle(0xdfe4ea, [[0xffffff, 0.1]]), ny: speckle(0xffffff) })
    .box(0.26, 0.06, 0.1, 0, -0.66, 0.1, speckle(GOLD)).box(0.08, 0.14, 0.08, 0, -0.58, 0.1, speckle(LEATHER));
};
const roundShield = (s: Shape) => {
  const face: Paint = p => {
    const cx = p.w / 2, cy = p.h / 2, r = p.w / 2;
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      p.px(x, y, d > r - 1.5 ? RED : d < 2 ? STEEL : (x + 2) % 4 === 0 ? tone(0x9a6a3a, 0.85) : 0x9a6a3a);
    }
  };
  s.box(0.06, 0.56, 0.56, -0.15, -0.42, 0.05, { all: speckle(0x7a5030), nx: face, px: speckle(0x6a4428) });
};

const LOOKS: Record<RaiderKind, RaiderLook> = {
  // a dented kettle helmet with a red plume, a green tabard over chain mail, sword and round shield
  raider_footman: {
    skin: 0xe2ac86, brow: 0x3a2618, tash: null, sleeve: STEEL, scale: 1, seed: 811,
    body: tabard(GREEN, STEEL), legs: boots(0x4a4038),
    helm: s => { s.box(0.56, 0.2, 0.54, 0, 0.56, 0, { all: steel, pz: both(steel, p => { p.px(3, 2, tone(STEEL, 0.7)); p.px(9, 3, tone(STEEL, 0.7)); }) })
      .box(0.74, 0.05, 0.72, 0, 0.46, 0, steel).box(0.08, 0.16, 0.3, 0, 0.74, -0.04, speckle(RED, [[0xe04848, 0.3]])); },
    right: sword, left: roundShield,
  },
  // a green hood with a tall feather, a leather jerkin, a quiver and a bow
  raider_archer: {
    skin: 0xc98a62, brow: 0x2a1a10, tash: null, sleeve: GREEN, scale: 1, seed: 822,
    body: { all: cloth(LEATHER), pz: both(cloth(LEATHER), (p: Pen) => { p.rect(0, p.h - 6, p.w, 2, 0x3a2414); for (let y = 1; y < p.h - 6; y += 3) p.px(p.w >> 1, y, GOLD); }, badge), py: cloth(GREEN) },
    legs: boots(0x3a4a30),
    helm: s => { s.box(0.56, 0.16, 0.54, 0, 0.56, 0, cloth(GREEN)).box(0.56, 0.4, 0.1, 0, 0.34, -0.27, cloth(GREEN))
      .box(0.04, 0.34, 0.12, 0.2, 0.78, -0.08, { all: speckle(RED), py: speckle(0xffffff) }); },
    back: s => { s.box(0.18, 0.56, 0.14, 0.12, 1.16, -0.24, { all: speckle(0x6a4428), py: (p: Pen) => { for (let x = 0; x < p.w; x++) p.px(x, 0, x % 2 ? 0xf4f4f0 : RED); } })
      .box(0.14, 0.12, 0.1, 0.12, 1.5, -0.24, speckle(0xf4f4f0, [[RED, 0.4]])); },
    left: s => { s.box(0.05, 0.96, 0.07, 0, -0.62, 0.2, speckle(0x8a5a2a, [[0x6a4420, 0.3]])).box(0.012, 0.9, 0.012, 0, -0.62, 0.12, speckle(0xf0f0e8)); },
  },
  // big and bold: black armour with gold trim, a red crest, a red cape, a moustache, and the castle's banner
  raider_captain: {
    skin: 0xe8b490, brow: 0x5a3018, tash: 0x6a3a18, sleeve: BLACK, scale: 1.12, seed: 833,
    body: { all: (p: Pen) => { speckle(BLACK, [[tone(BLACK, 1.3), 0.1]])(p); p.rect(0, 0, p.w, 1, GOLD); p.rect(0, p.h - 5, p.w, 1, GOLD); },
      pz: both(speckle(BLACK, [[tone(BLACK, 1.3), 0.1]]), (p: Pen) => { p.rect(0, 0, p.w, 1, GOLD); p.rect(0, p.h - 5, p.w, 1, GOLD); p.rect((p.w >> 1) - 1, 1, 2, p.h - 6, GOLD); }, badge),
      nz: speckle(RED, [[tone(RED, 0.85), 0.2]]) },
    legs: boots(BLACK),
    helm: s => { s.box(0.56, 0.22, 0.54, 0, 0.56, 0, { all: speckle(BLACK, [[GOLD, 0.06]]), pz: both(speckle(BLACK), (p: Pen) => p.rect(0, p.h - 1, p.w, 1, GOLD)) })
      .box(0.1, 0.2, 0.58, 0, 0.76, 0, speckle(RED, [[0xe85050, 0.3]])).box(0.1, 0.12, 0.2, 0, 0.6, -0.36, speckle(RED)); },
    back: s => { s.box(0.6, 1.0, 0.04, 0, 0.98, -0.19, { all: speckle(RED, [[tone(RED, 0.85), 0.2]]), py: speckle(GOLD) }); },
    right: s => {
      s.box(0.07, 2.0, 0.07, 0, -0.55, 0.1, speckle(0x6a4428));
      s.box(0.04, 0.6, 0.5, 0, 0.12, -0.18, { all: (p: Pen) => { p.rect(0, 0, p.w, p.h, BLACK); p.rect(0, 0, p.w, 2, RED); p.rect(0, p.h - 2, p.w, 2, RED); badge(p); } });
    },
    left: s => { s.box(0.24, 0.1, 0.24, 0, -0.04, 0, speckle(GOLD)); },
  },
};
for (const k of Object.keys(LOOKS) as RaiderKind[]) KITS[k] = raiderKit(LOOKS[k]);

/** Little motions: marching arms, a sword chop, an archer drawing. */
interface Pose { swing: number; aim: number }
const POSE = new WeakMap<Mob, Pose>();
const poseOf = (m: Mob) => { let p = POSE.get(m); if (!p) { p = { swing: 0, aim: 0 }; POSE.set(m, p); } return p; };
function raiderAnim(m: Mob, sp: number, t: number) {
  const P = m.parts!, [armL, armR] = P.arms, L = poseOf(m), mv = Math.min(1, sp), ph = t + m.id * 1.1;
  const sw = Math.sin(m.walk) * 0.55 * mv;
  let ax = -sw, bx = sw;
  if (m.kind === 'raider_footman') { ax = -0.7; bx = sw * 0.6 - 0.25; } // shield up in front
  if (m.kind === 'raider_captain') { bx = -0.35 + Math.sin(ph * 0.8) * 0.05; } // the banner held high
  const chop = t < L.swing ? 1 - (L.swing - t) / 0.35 : 0;
  if (chop > 0) bx = -2.2 + Math.sin(chop * Math.PI) * 1.6;
  if (m.kind === 'raider_archer' && t < L.aim) { ax = -1.5; bx = -1.4 + Math.sin(ph * 30) * 0.02; armR.rotation.y = -0.5; } else armR.rotation.y = 0;
  armL.rotation.x = ax; armR.rotation.x = bx;
  P.head!.rotation.y = Math.sin(ph * 0.5) * 0.25 * (1 - mv);
  const b = Math.sin(ph * 2.2) * 0.01;
  P.body!.scale.set(1 + b, 1 + b, 1);
}
for (const k of Object.keys(LOOKS) as RaiderKind[]) EXTRA_ANIM[k] = raiderAnim;

// ---------------------------------------------------------------- loot for the keep's chests
type Roll = [key: string, min: number, max: number, chance?: number];
const TABLES: Record<'treasure' | 'armory', Roll[]> = {
  treasure: [['glimmer', 3, 6], ['gold_bar', 5, 10], ['golden_apple', 1, 3], ['glimmer_sword', 1, 1, 0.6], ['glimmer_helmet', 1, 1, 0.4], ['glimmer_chestplate', 1, 1, 0.35],
    ['glimmer_leggings', 1, 1, 0.3], ['glimmer_boots', 1, 1, 0.4], ['gold_block', 1, 2, 0.5], ['glimmer_block', 1, 1, 0.15], ['bread', 2, 5]],
  armory: [['arrow', 6, 16], ['iron_bar', 2, 5], ['iron_sword', 1, 1, 0.5], ['shield', 1, 1, 0.5], ['bow', 1, 1, 0.4], ['iron_helmet', 1, 1, 0.3], ['iron_chestplate', 1, 1, 0.2], ['bread', 2, 4]],
};

// ---------------------------------------------------------------- arrows the archers shoot
interface Bolt { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; stuck: boolean; dmg: number; fx: number; fz: number; real: boolean; mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }
interface Puff { mesh: THREE.Points; age: number; vel: Float32Array }

// ---------------------------------------------------------------- minds
interface RMind { live: Live; post: Post; wp: number; wait: number; cd: number; shot: number; think: number; tgt: string | null; speed: number; lost: number; lastD: number; stuck: number }
interface FMind { live: Live; goal: [number, number] | null; wait: number; stuck: number; lastD: number; check: number }
interface Live { site: CastleSite; plan: CastlePlan; raiders: Map<number, Mob>; folk: Mob[]; visiting: boolean; spotted: boolean; hall: boolean }

export class Castles {
  private live = new Map<string, Live>();
  private minds = new Map<Mob, RMind>();
  private folkMinds = new Map<Mob, FMind>();
  private bolts: Bolt[] = [];
  private puffs: Puff[] = [];
  private t = 0;
  constructor(private game: Game) {}

  private get gen(): Generator | null { const g = this.game.world.gen; return this.game.dim === 0 && g instanceof Generator && !g.flat ? g : null; }
  private state(site: CastleSite): CastleSave {
    const s = (this.game.save.castles ??= {});
    return s[site.key] ??= { name: site.name, dead: [] };
  }
  private won(site: CastleSite) { return this.game.save.castles?.[site.key]?.by !== undefined; }
  private captainDown(site: CastleSite) { return this.game.peaceful || this.state(site).dead.includes(0); }
  /** Your name on screen (net.ts tells two players with the same name apart; a castle's `by` is only shown). */
  private myName() { return this.game.net?.myName || this.game.settings.name || 'You'; }
  isRaider(m: Mob) { return isRaider(m.kind); }

  /** Dev builds only (window.__gc.game.castles.find()): the nearest castle. */
  find() { const g = this.gen; return g ? findCastle(g, this.game.body.x, this.game.body.z) : null; }
  /** Dev: jump to the nearest castle; where: 'gate' (on the drawbridge), 'moat', 'town', 'hall', 'roof' or 'sky'. */
  go(where: 'gate' | 'moat' | 'town' | 'hall' | 'roof' | 'sky' = 'gate') {
    const c = this.find(), g = this.gen;
    if (!c || !g) return null;
    const p = castlePlan(g, c);
    const rot = c.rot, T = (dx: number, dz: number) => rot === 0 ? [dx, dz] : rot === 1 ? [-dz, dx] : rot === 2 ? [-dx, -dz] : [dz, -dx];
    const at = { gate: [0, p.y0 + 1, -45], moat: [14, p.y0 + 3, -50], town: [0, p.y0 + 1, -24], hall: [0, p.y0 + 1, 13], roof: [2, p.y0 + 26, 14], sky: [0, p.y0 + 38, -78] }[where];
    const [dx, dz] = T(at[0], at[2]);
    // face the keep
    const [fx, fz] = T(0, 1);
    this.game.teleport(c.x + dx + 0.5, at[1], c.z + dz + 0.5, Math.atan2(-fx, -fz));
    return { ...c, plan: { posts: p.posts.length, y0: p.y0 } };
  }

  // ---------------------------------------------------------------- every frame
  tick(dt: number) {
    this.updateBolts(dt);
    this.updatePuffs(dt);
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    const g = this.game, gen = this.gen;
    const players = this.players();
    const near = new Set<string>();
    if (gen) for (const site of castlesNear(gen, g.body.x - 100, g.body.z - 100, g.body.x + 100, g.body.z + 100)) {
      near.add(site.key);
      let L = this.live.get(site.key);
      if (!L) { L = { site, plan: castlePlan(gen, site), raiders: new Map(), folk: [], visiting: false, spotted: false, hall: false }; this.live.set(site.key, L); }
      this.visit(L);
      if (!g.net?.isGuest) this.manage(L, players);
    }
    for (const [k, L] of this.live) if (!near.has(k)) { this.clearLive(L); this.live.delete(k); }
  }
  /** Players in this world (you first) that raiders can see: [id, x, y, z]. */
  private players(): Target[] {
    const g = this.game, out: Target[] = [{ id: 'me', x: g.body.x, y: g.body.y, z: g.body.z, heldId: 0, alive: g.alive }];
    for (const [id, o] of g.others) if ((o.dim ?? 0) === g.dim) out.push({ id, x: o.tx, y: o.ty, z: o.tz, heldId: 0, alive: true });
    return out;
  }
  private clearLive(L: Live) {
    for (const m of L.raiders.values()) this.drop(m);
    for (const m of L.folk) this.drop(m);
    L.raiders.clear(); L.folk = [];
  }
  private drop(m: Mob) {
    if (!m.dead) { this.game.ents.removeMob(m); this.game.ents.mobs = this.game.ents.mobs.filter(x => x !== m); }
    this.minds.delete(m); this.folkMinds.delete(m);
  }

  /** Toasts when you arrive, when you reach the hall, and the alarm. */
  private visit(L: Live) {
    const g = this.game, s = L.site;
    const d = Math.max(Math.abs(g.body.x - s.x), Math.abs(g.body.z - s.z));
    if (d > 56) { L.visiting = false; L.spotted = false; L.hall = false; return; }
    if (d > 44 || L.visiting) {
      if (L.visiting && !L.hall && !this.won(s)) {
        const [tx, ty, tz] = L.plan.throne;
        if (Math.hypot(g.body.x - tx, g.body.z - tz) < 13 && Math.abs(g.body.y - ty) < 4) {
          L.hall = true;
          g.ui.toast(this.captainDown(s) ? `🚩 Tap the great banner behind the throne to claim ${s.name}!` : '⚔️ The Raider Captain guards the great banner! Beat the Captain, then tap the banner.');
        }
      }
      return;
    }
    L.visiting = true;
    const st = this.game.save.castles?.[s.key];
    if (st?.by !== undefined) g.ui.toast(st.by === this.myName() || !g.net ? `🏰 Welcome to your castle, ${s.name}!` : `🏰 Welcome to ${s.name}, ${st.by}'s castle!`);
    else if (g.peaceful) g.ui.toast(`🏰 ${s.name} stands empty! Find the great banner in the keep and tap it to make the castle yours.`);
    else g.ui.toast(`🏰 ${s.name}! The Grimwood Raiders hold it. Beat their Captain in the keep, then tap the great banner to win it!`);
  }

  /** Host: bring raiders (or, once won, town folk) out near players, and take them away when nobody is near. */
  private manage(L: Live, players: Target[]) {
    const g = this.game, st = this.state(L.site), won = st.by !== undefined;
    const nearest = (x: number, z: number) => { let d = Infinity; for (const p of players) d = Math.min(d, Math.hypot(p.x - x, p.z - z)); return d; };
    // raiders
    for (const [i, m] of L.raiders) {
      const r = this.minds.get(m);
      if (m.dead || won || g.peaceful || (nearest(m.body.x, m.body.z) > FAR && !r?.tgt)) { this.drop(m); L.raiders.delete(i); }
    }
    if (!won && !g.peaceful) {
      let active = 0;
      for (const x of this.live.values()) active += x.raiders.size;
      const easy = g.save.info.difficulty === 'easy';
      const want = L.plan.posts
        .filter(p => !st.dead.includes(p.i) && !L.raiders.has(p.i) && !(easy && p.i % 3 === 2 && p.role !== 'captain'))
        .map(p => ({ p, d: nearest(p.x, p.z) })).filter(o => o.d < NEAR).sort((a, b) => a.d - b.d);
      for (const { p } of want) {
        if (active >= ACTIVE_CAP) break;
        if (!g.world.isLoaded(Math.floor(p.x), Math.floor(p.z))) continue;
        const m = g.ents.spawnMob(ROLE_KIND[p.role], p.x, p.y + 0.02, p.z);
        m.keep = true;
        m.yaw = m.dir = L.site.rot * Math.PI / 2;
        if (easy && p.role === 'captain') m.hp = 45;
        this.minds.set(m, { live: L, post: p, wp: 0, wait: Math.random() * 2, cd: 0, shot: 1 + Math.random() * 2, think: 0, tgt: null, speed: 0, lost: 0, lastD: 99, stuck: 0 });
        m.brain = (mm, dt, t) => this.think(mm, dt, t);
        L.raiders.set(p.i, m);
        active++;
      }
    }
    // town folk once the castle is yours
    L.folk = L.folk.filter(m => { if (m.dead || nearest(m.body.x, m.body.z) > FAR) { this.drop(m); return false; } return true; });
    if (won && !L.folk.length && nearest(L.site.x, L.site.z) < NEAR) {
      const spots = L.plan.spots;
      for (let k = 0; k < 10; k++) {
        const [x, z] = spots[(k * 3) % spots.length];
        if (!g.world.isLoaded(Math.floor(x), Math.floor(z))) continue;
        // each with their own looks (folklooks.ts: women and men, hair, skin)
        const m = g.ents.spawnMob(FOLK[k % FOLK.length], x, L.plan.y0 + 1.05, z, undefined, Math.floor(Math.random() * 0x10000));
        m.keep = true;
        this.folkMinds.set(m, { live: L, goal: null, wait: Math.random() * 4, stuck: 0, lastD: 99, check: 0 });
        m.brain = (mm, dt) => this.wander(mm, dt);
        L.folk.push(m);
      }
    }
  }

  // ---------------------------------------------------------------- raider minds (host)
  private think(m: Mob, dt: number, targets: Target[]): number {
    const r = this.minds.get(m);
    if (!r) return 0;
    const g = this.game, b = m.body, P = r.post, role = P.role;
    r.think -= dt; r.cd -= dt; r.shot -= dt; r.wait -= dt;
    const sight = role === 'archer' ? 24 : role === 'captain' ? 12 : 18;
    const leash = role === 'captain' ? 13 : role === 'archer' ? 30 : 30;
    if (r.think <= 0) {
      r.think = 0.3 + Math.random() * 0.1;
      let best: Target | null = null, bd = Infinity;
      for (const t of targets) {
        if (!t.alive || t.id.startsWith('vil:')) continue; // raiders never go after village folk
        const d = Math.hypot(t.x - b.x, t.z - b.z);
        const keep = t.id === r.tgt ? 6 : 0; // keep chasing a little further than they first see
        if (d < sight + keep + (m.hurt > 0 ? 12 : 0) && Math.abs(t.y - b.y) < 12 && Math.hypot(t.x - P.x, t.z - P.z) < leash && d < bd) { best = t; bd = d; }
      }
      const was = r.tgt;
      r.tgt = best?.id ?? null;
      if (r.tgt && !was) this.alarm(r, best!);
    }
    const t = r.tgt ? targets.find(x => x.id === r.tgt) : undefined;
    if (t) {
      const dx = t.x - b.x, dz = t.z - b.z, d = Math.hypot(dx, dz);
      m.dir = Math.atan2(dx, dz);
      if (role === 'archer') {
        if (r.shot <= 0 && d > 2.5) {
          if (this.clearShot(b.x, b.y + 1.5, b.z, t.x, t.y + 1.1, t.z)) { this.shoot(m, t); r.shot = (g.save.info.difficulty === 'easy' ? 3.2 : 2.2) + Math.random() * 0.8; }
          else r.shot = 0.4;
        }
        // too close on the ground: step back (on the walls they hold their place)
        if (d < 4 && b.y < r.live.plan.y0 + 3) { m.dir += Math.PI; return 1.6; }
        return 0;
      }
      if (d < 1.3 + b.w / 2 && Math.abs(t.y - b.y) < 1.7) {
        if (r.cd <= 0) {
          r.cd = role === 'captain' ? 1.2 : 1.0;
          poseOf(m).swing = performance.now() / 1000 + 0.35;
          this.hurt(t.id, role === 'captain' ? 5 : 3, b.x, b.z, m);
        }
        return 0.3;
      }
      return this.steer(m, r, t.x, t.z, MOBS[m.kind].speed);
    }
    // patrolling, or back to the post
    if (P.route.length) {
      const [wx, wz] = P.route[r.wp % P.route.length];
      if (Math.hypot(wx - b.x, wz - b.z) < 0.7) { if (r.wait <= 0) { r.wp++; r.wait = 1 + Math.random() * 2.5; } return 0; }
      if (r.wait > 0) return 0;
      return this.steer(m, r, wx, wz, role === 'archer' ? 1.1 : 1.3);
    }
    if (Math.hypot(P.x - b.x, P.z - b.z) > 0.8) return this.steer(m, r, P.x, P.z, 1.4);
    // standing guard: face out from the castle's middle now and then
    if (r.wait <= 0) {
      r.wait = 3 + Math.random() * 4;
      // the Captain watches the hall's door; the others look out from the castle's middle
      const [tx, , tz] = r.live.plan.throne;
      m.dir = (role === 'captain' ? Math.atan2(b.x - tx, b.z - tz) : Math.atan2(b.x - r.live.site.x, b.z - r.live.site.z)) + (Math.random() - 0.5) * (role === 'captain' ? 0.5 : 1.2);
    }
    return 0;
  }
  /** Walk toward a spot: jump when bumping, and if really stuck (nobody near to see) pop back to the post. */
  private steer(m: Mob, r: RMind, x: number, z: number, speed: number) {
    const b = m.body, d = Math.hypot(x - b.x, z - b.z);
    m.dir = Math.atan2(x - b.x, z - b.z);
    if (b.hitWall && b.onGround) b.vy = 7.4;
    const now = performance.now() / 1000;
    if (now - r.lost > 1.5) {
      r.lost = now;
      if (r.lastD - d < 0.4) r.stuck++; else r.stuck = 0;
      r.lastD = d;
      if (r.stuck >= 4) {
        r.stuck = 0; r.lastD = 99;
        if (r.tgt) r.tgt = null; // can't get there: give up the chase
        else if (!this.players().some(p => Math.hypot(p.x - b.x, p.z - b.z) < 20)) { b.x = r.post.x; b.y = r.post.y + 0.02; b.z = r.post.z; b.vx = b.vz = b.vy = 0; r.wp = 0; }
        else r.wp++;
      }
    }
    return speed * Math.min(1, d + 0.3);
  }
  /** One raider sees you: the ones nearby join in (and the first time, a horn and a warning). */
  private alarm(r: RMind, t: Target) {
    for (const [m2, r2] of this.minds) {
      if (r2.live !== r.live || r2.tgt || r2.post.role === 'captain') continue;
      if (Math.hypot(m2.body.x - t.x, m2.body.z - t.z) < 16) r2.tgt = t.id;
    }
    if (!r.live.spotted) {
      r.live.spotted = true;
      sfx.horn();
      if (t.id === 'me') this.game.ui.toast('⚠️ The Grimwood Raiders spotted you! Shield up! 🛡️');
    }
  }
  /** Hurt a player: you, or a friend (their game takes the blow, shield and all). */
  private hurt(id: string, dmg: number, fromX: number, fromZ: number, m?: Mob) {
    const g = this.game;
    const from = m ?? ({ body: { x: fromX, z: fromZ } } as unknown as Mob);
    if (id === 'me') g.hurtFrom(dmg, from);
    else g.net?.hurtOther(id, dmg, from);
  }
  /** Can an archer at (x, y, z) see the spot? Only whole blocks stop arrows (they fly past rails, glass and doors). */
  private clearShot(x: number, y: number, z: number, tx: number, ty: number, tz: number) {
    const w = this.game.world, dx = tx - x, dy = ty - y, dz = tz - z, d = Math.hypot(dx, dy, dz);
    for (let s = 1.3; s < d - 0.6; s += 0.5) if (isOpaque[w.get(Math.floor(x + dx * s / d), Math.floor(y + dy * s / d), Math.floor(z + dz * s / d))]) return false;
    return true;
  }
  private shoot(m: Mob, t: Target) {
    const b = m.body, easy = this.game.save.info.difficulty === 'easy';
    const x = b.x, y = b.y + 1.5, z = b.z, tx = t.x, ty = t.y + 1.1, tz = t.z;
    const hd = Math.hypot(tx - x, tz - z), speed = 24, time = hd / speed;
    const spread = easy ? 0.07 : 0.035;
    let vx = (tx - x) / time, vz = (tz - z) / time, vy = (ty - y) / time + 9 * time;
    const l = Math.hypot(vx, vy, vz);
    vx += (Math.random() - 0.5) * spread * l; vy += (Math.random() - 0.5) * spread * l; vz += (Math.random() - 0.5) * spread * l;
    poseOf(m).aim = performance.now() / 1000 + 0.6;
    const k = 0.9 / l;
    this.addBolt(x + vx * k, y + vy * k, z + vz * k, vx, vy, vz, 3, true, x, z);
    sfx.bow(0.6);
    // friends see the arrow too (only the host's game decides what it hits)
    if (this.game.net) this.send({ t: 'a', a: [x + vx * k, y + vy * k, z + vz * k, vx, vy, vz].map(v => Math.round(v * 100) / 100) });
  }

  // ---------------------------------------------------------------- town folk (host)
  private wander(m: Mob, dt: number): number {
    m.hp = MOBS[m.kind].hp;
    const f = this.folkMinds.get(m);
    if (!f) return 0;
    const b = m.body;
    f.wait -= dt;
    if (!f.goal) {
      if (f.wait > 0) return 0;
      const s = f.live.plan.spots;
      const [x, z] = s[Math.floor(Math.random() * s.length)];
      f.goal = [x + (Math.random() - 0.5) * 3, z + (Math.random() - 0.5) * 3]; f.lastD = 99; f.stuck = 0;
    }
    const [gx, gz] = f.goal, d = Math.hypot(gx - b.x, gz - b.z);
    if (d < 0.8) { f.goal = null; f.wait = 4 + Math.random() * 8; return 0; }
    f.check -= dt;
    if (f.check <= 0) { f.check = 2; if (f.lastD - d < 0.5) { f.stuck++; if (f.stuck > 2) { f.goal = null; f.wait = 1; } } f.lastD = d; }
    if (b.hitWall && b.onGround) b.vy = 7.4;
    m.dir = Math.atan2(gx - b.x, gz - b.z);
    return 1.2 * Math.min(1, d + 0.3);
  }

  // ---------------------------------------------------------------- beaten
  /** A creature was beaten (game.mobDamaged): a raider poofs, and is remembered as beaten for good. */
  defeated(m: Mob) {
    const r = this.minds.get(m);
    this.puff(m.body.x, m.body.y + 1, m.body.z);
    if (!r) return;
    const st = this.state(r.live.site);
    if (!st.dead.includes(r.post.i)) st.dead.push(r.post.i);
    r.live.raiders.delete(r.post.i);
    this.minds.delete(m);
    if (r.post.role === 'captain') {
      sfx.horn(true);
      this.game.ui.toast(`🚩 The Raider Captain is beaten! Tap the great banner behind the throne to claim ${r.live.site.name}!`);
      if (this.game.net) this.send({ t: 'cap', k: r.live.site.key });
    }
  }

  // ---------------------------------------------------------------- tapping blocks (game.use)
  private castleAt(x: number, z: number): CastlePlan | null {
    const gen = this.gen;
    if (!gen) return null;
    const s = castlesNear(gen, x, z, x, z)[0];
    return s ? castlePlan(gen, s) : null;
  }
  /** Tapped a block: the great banner (claim) or a locked treasure chest. True when handled. */
  tap(x: number, y: number, z: number): boolean {
    const p = this.castleAt(x, z);
    if (!p) return false;
    const g = this.game, s = p.site, st = this.state(s);
    if (p.claim.some(c => c[0] === x && c[1] === y && c[2] === z)) {
      if (st.by !== undefined) { g.ui.toast(st.by === this.myName() || !g.net ? `🏰 ${s.name} is yours!` : `🏰 ${s.name} belongs to ${st.by}.`); return true; }
      if (!this.captainDown(s)) { g.ui.toast('⚔️ Defeat the Raider Captain first! Then tap the banner.'); return true; }
      if (g.net?.isGuest) this.send({ t: 'claim', k: s.key });
      else this.conquer(s, this.myName(), g.settings.color);
      return true;
    }
    if (this.locked(x, y, z, p)) { g.ui.toast('🔒 Defeat the Raider Captain first!'); return true; }
    return false;
  }
  /** A treasure-room chest of a castle that isn't won yet (can't be opened or broken). */
  locked(x: number, y: number, z: number, plan?: CastlePlan | null): boolean {
    const p = plan ?? this.castleAt(x, z);
    if (!p || this.won(p.site)) return false;
    return p.chests.some(c => c.kind === 'treasure' && c.x === x && c.y === y && c.z === z);
  }
  /** A keep chest nobody has opened yet: roll its things (the same for everyone, from the seed). */
  fillChest(x: number, y: number, z: number): ChestState | undefined {
    const w = this.game.world, key = `${x},${y},${z}`;
    if (w.entities.has(key) || w.get(x, y, z) !== B.chest) return undefined;
    const p = this.castleAt(x, z), c = p?.chests.find(c => c.x === x && c.y === y && c.z === z);
    if (!c || (c.kind === 'treasure' && !this.won(p!.site))) return undefined;
    const items: ChestState['items'] = new Array(27).fill(null);
    const rand = rng((Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ w.seed ^ 0x5ca7) >>> 0);
    for (const [k, min, max, chance] of TABLES[c.kind]) {
      const id = I[k];
      if (id === undefined || (chance !== undefined && rand() > chance)) continue;
      let slot = Math.floor(rand() * 27);
      for (let j = 0; j < 27 && items[slot]; j++) slot = (slot + 1) % 27;
      items[slot] = { id, n: min + Math.floor(rand() * (max - min + 1)) };
    }
    const e: ChestState = { kind: 'chest', items };
    w.entities.set(key, e);
    return e;
  }

  // ---------------------------------------------------------------- conquering
  /** The castle is won (host or single player; guests hear about it in a message). */
  conquer(site: CastleSite, by: string, color: number) {
    const st = this.state(site);
    if (st.by !== undefined) return;
    st.by = by; st.color = color;
    this.won2(site, by, color);
    if (this.game.net && !this.game.net.isGuest) this.send({ t: 'won', k: site.key, by, color });
    void this.game.persist();
  }
  /** Everything that happens when a castle is won (on every player's game). */
  private won2(site: CastleSite, by: string, color: number) {
    const g = this.game, gen = this.gen;
    const L = this.live.get(site.key);
    if (L) for (const [i, m] of L.raiders) { this.puff(m.body.x, m.body.y + 1, m.body.z); this.drop(m); L.raiders.delete(i); }
    // guests: the host's raiders here go too
    if (g.ents.puppet) for (const m of g.ents.mobs) if (isRaider(m.kind) && Math.hypot(m.body.x - site.x, m.body.z - site.z) < 60) this.puff(m.body.x, m.body.y + 1, m.body.z);
    if (gen) {
      const p = castlePlan(gen, site), w = g.world;
      const field = COLOR_WOOL[color] ?? B.wool_blue, mark = field === B.wool_yellow ? B.wool_red : B.wool_yellow;
      for (const [x, y, z, role] of p.banners) w.applyEdit(x, y, z, role === 0 ? field : role === 1 ? B.wool_white : mark, 0);
      for (const q of p.gate) w.applyEdit(q.x, q.y, q.z, q.open, q.openMeta);
    }
    sfx.fanfare();
    g.ui.flash('rgba(255,220,80,0.35)');
    g.ui.toast(by === this.myName() || !g.net ? `⚔️ You conquered ${site.name}! It's yours now!` : `⚔️ ${by} conquered ${site.name}! The castle is yours to share!`);
  }

  // ---------------------------------------------------------------- multiplayer (net.ts 'castle' messages)
  private send(d: unknown) { (this.game.net as unknown as { castle?: (d: unknown) => void } | null)?.castle?.(d); }
  /** A castle message: an archer's arrow (to draw), a guest claiming a banner (host), a castle won, the captain beaten. */
  onNet(d: unknown, fromName: string, fromColor: number, host: boolean) {
    const o = d as { t?: string; k?: string; by?: string; color?: number; a?: unknown[] };
    if (!o || typeof o !== 'object') return;
    const gen = this.gen;
    const site = typeof o.k === 'string' && gen ? this.siteByKey(gen, o.k) : null;
    if (o.t === 'a' && !host && Array.isArray(o.a) && o.a.length === 6 && o.a.every(v => typeof v === 'number' && Number.isFinite(v))) {
      const [x, y, z, vx, vy, vz] = o.a as number[];
      if (Math.hypot(x - this.game.body.x, z - this.game.body.z) < 80) this.addBolt(x, y, z, vx, vy, vz, 0, false, x, z);
    } else if (o.t === 'claim' && host && site) {
      if (this.captainDown(site)) this.conquer(site, fromName, fromColor);
    } else if (o.t === 'won' && !host && site && typeof o.by === 'string') {
      const st = this.state(site);
      if (st.by !== undefined) return;
      st.by = o.by.slice(0, 40); st.color = Math.max(0, Math.min(COLOR_WOOL.length - 1, Math.floor(Number(o.color) || 0)));
      this.won2(site, st.by, st.color);
    } else if (o.t === 'cap' && !host && site) {
      const st = this.state(site);
      if (!st.dead.includes(0)) { st.dead.push(0); this.game.ui.toast(`🚩 The Raider Captain is beaten! Tap the great banner behind the throne to claim ${site.name}!`); }
    }
  }
  private siteByKey(gen: Generator, key: string): CastleSite | null {
    for (const L of this.live.values()) if (L.site.key === key) return L.site;
    const g = this.game;
    return castlesNear(gen, g.body.x - 400, g.body.z - 400, g.body.x + 400, g.body.z + 400).find(s => s.key === key) ?? null;
  }

  // ---------------------------------------------------------------- arrows and poofs
  private addBolt(x: number, y: number, z: number, vx: number, vy: number, vz: number, dmg: number, real: boolean, fx: number, fz: number) {
    const k = arrowKit();
    const mat = new THREE.MeshBasicMaterial({ map: k.tex, vertexColors: true });
    const mesh = new THREE.Mesh(k.geo, mat);
    mesh.position.set(x, y, z);
    mesh.lookAt(x + vx, y + vy, z + vz);
    this.game.renderer.scene.add(mesh);
    this.bolts.push({ x, y, z, vx, vy, vz, age: 0, stuck: false, dmg, fx, fz, real, mesh, mat });
    if (this.bolts.length > 30) this.removeBolt(this.bolts.find(b => b.stuck) ?? this.bolts[0]);
  }
  private removeBolt(a: Bolt) {
    this.game.renderer.scene.remove(a.mesh); a.mat.dispose();
    const i = this.bolts.indexOf(a); if (i >= 0) this.bolts.splice(i, 1);
  }
  private updateBolts(dt: number) {
    if (!this.bolts.length) return;
    const g = this.game, w = g.world, day = g.dayLevel();
    const bodies = this.players();
    for (const a of [...this.bolts]) {
      a.age += dt;
      if (a.age > (a.stuck ? 5 : 6) || a.y < -5) { this.removeBolt(a); continue; }
      if (a.stuck) continue;
      a.vy -= 18 * dt;
      const len = Math.hypot(a.vx, a.vy, a.vz) * dt, dx = a.vx * dt / len, dy = a.vy * dt / len, dz = a.vz * dt / len;
      let tb = Infinity;
      for (let t = 0.1; t <= len + 1e-6; t += 0.2) if (isOpaque[w.get(Math.floor(a.x + dx * t), Math.floor(a.y + dy * t), Math.floor(a.z + dz * t))]) { tb = t; break; }
      // players in the way (the host's game decides; a guest's arrows are only for show)
      if (a.real) {
        let hit: string | null = null;
        for (const p of bodies) {
          if (!p.alive || (p.id === 'me' && g.creative)) continue;
          const t = rayBox(a.x, a.y, a.z, dx, dy, dz, p.x - 0.35, p.y, p.z - 0.35, p.x + 0.35, p.y + 1.85, p.z + 0.35);
          if (t !== null && t <= Math.min(len, tb)) { hit = p.id; break; }
        }
        if (hit) { this.hurt(hit, a.dmg, a.fx, a.fz); this.removeBolt(a); continue; }
      }
      if (tb !== Infinity) {
        const t = Math.max(0, tb - 0.2);
        a.x += dx * t; a.y += dy * t; a.z += dz * t; a.stuck = true; a.age = 0;
        a.mesh.position.set(a.x, a.y, a.z);
        if (Math.hypot(a.x - g.body.x, a.z - g.body.z) < 16) sfx.thunk();
        continue;
      }
      a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
      a.mesh.position.set(a.x, a.y, a.z);
      a.mesh.lookAt(a.x + a.vx, a.y + a.vy, a.z + a.vz);
      const [sky, bl] = lightAt(w, a.x, a.y, a.z);
      a.mat.color.setScalar(Math.max(0.15, Math.max(sky * (0.2 + 0.8 * day), bl)));
    }
  }
  /** A friendly cloud of white puffs where a raider was beaten (no gore). */
  puff(x: number, y: number, z: number) {
    const n = 14, pos = new Float32Array(n * 3), vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 2;
      vel[i * 3] = Math.cos(a) * s; vel[i * 3 + 1] = 0.5 + Math.random() * 2; vel[i * 3 + 2] = Math.sin(a) * s;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.45, transparent: true, opacity: 0.9, depthWrite: false });
    const mesh = new THREE.Points(geo, mat);
    this.game.renderer.scene.add(mesh);
    this.puffs.push({ mesh, age: 0, vel });
    sfx.fade();
  }
  private updatePuffs(dt: number) {
    for (const p of [...this.puffs]) {
      p.age += dt;
      const mat = p.mesh.material as THREE.PointsMaterial;
      if (p.age > 0.8) { this.game.renderer.scene.remove(p.mesh); p.mesh.geometry.dispose(); mat.dispose(); this.puffs.splice(this.puffs.indexOf(p), 1); continue; }
      const a = p.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, arr = a.array as Float32Array;
      for (let i = 0; i < arr.length; i++) arr[i] += p.vel[i] * dt;
      a.needsUpdate = true;
      mat.opacity = 0.9 * (1 - p.age / 0.8); mat.size = 0.45 + p.age * 0.6;
    }
  }
}
