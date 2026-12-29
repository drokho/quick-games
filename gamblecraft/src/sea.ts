// Sea creatures (all GambleCraft's own): Silverfins (the common fish, in schools), Rosefins (long rosy fish of the cold
// seas), Reef Darters (small bright reef fish in many patterns), Puffballs (they puff up into a prickly ball when you
// come close), the friendly Bubblefin (swims along with you and makes you swim much faster), the Sandshell Turtle (on
// beaches and in the warm sea) and the Inkpuff (puffs a cloud of ink and darts off).
//
// They are ordinary creatures in entities.ts (MOB_KINDS, the host's mob list), but they swim: each one has `Mob.own`,
// so entities.ts hands it to `swim` here instead of walking it. Fish keep together in schools, wander, flee from
// players, and flop about on land (and slip back into water when they can). The host spawns them by biome and depth,
// a few at a time (caps below), and drops them far from every player; none of it is saved.
// Guests see them through the mob list; MOB_SYNC adds one number of flags (puffed, flopping, inking).

import * as THREE from 'three';
import { B, isWaterish } from './blocks';
import { Mob, MobKind, MOBS, KITS, LOOK_KITS, EXTRA_ANIM, MOB_SYNC, Kit, Skin, Shape, Paint, speckle, both, tone, shadeMob } from './entities';
import { move } from './physics';
import { lightAt } from './world/mesher';
import { Generator, SEA } from './world/gen';
import { IDLE_CALLS, synthTone, synthNoise, sfx } from './audio';
import './oceanArt'; // the sea's block tiles and item sprites
import type { Game } from './game';

export type SeaKind = 'fish' | 'salmon' | 'reef_fish' | 'puffer' | 'dolphin' | 'turtle' | 'squid';
const SEA_KINDS: SeaKind[] = ['fish', 'salmon', 'reef_fish', 'puffer', 'dolphin', 'turtle', 'squid'];
const MOBS_ANY = MOBS as Record<string, (typeof MOBS)[MobKind]>;
MOBS_ANY.fish = { name: 'Silverfin', hp: 3, w: 0.45, h: 0.35, speed: 2.4, hostile: false, drops: [['raw_fish', 1, 1]] };
MOBS_ANY.salmon = { name: 'Rosefin', hp: 4, w: 0.5, h: 0.4, speed: 2.6, hostile: false, drops: [['raw_fish', 1, 2]] };
MOBS_ANY.reef_fish = { name: 'Reef Darter', hp: 2, w: 0.35, h: 0.35, speed: 2.2, hostile: false, drops: [['tropical_fish', 1, 1]] };
MOBS_ANY.puffer = { name: 'Puffball', hp: 3, w: 0.45, h: 0.45, speed: 1.3, hostile: false, drops: [['raw_fish', 1, 1]] };
MOBS_ANY.dolphin = { name: 'Bubblefin', hp: 20, w: 0.9, h: 0.65, speed: 5, hostile: false, drops: [] };
MOBS_ANY.turtle = { name: 'Sandshell Turtle', hp: 20, w: 0.95, h: 0.5, speed: 1.4, hostile: false, drops: [] };
MOBS_ANY.squid = { name: 'Inkpuff', hp: 8, w: 0.7, h: 0.9, speed: 1.6, hostile: false, drops: [['dye_black', 1, 2]] };
const KITS_ANY = KITS as Record<string, () => Kit>, LOOKS_ANY = LOOK_KITS as Record<string, (look: number) => Kit>;
export const isSeaKind = (k: string): k is SeaKind => (SEA_KINDS as string[]).includes(k);
/** Never hurt by players (they just swim off): the Bubblefin and the turtle. */
const GENTLE = new Set<string>(['dolphin', 'turtle']);
/** The fishy ones: they school, flee and flop. */
const FISHY = new Set<string>(['fish', 'salmon', 'reef_fish', 'puffer']);

// ---------------------------------------------------------------- looks
// Reef Darters come in many patterns: look = colour * 4 + pattern.
const REEF_COLORS: [number, number, number][] = [ // body, second colour, fins
  [0xff8a2a, 0xffffff, 0x1a1a24], [0xffd23a, 0x2a5ae0, 0x2a5ae0], [0x3ac8f0, 0xffe040, 0xffe040], [0xf05a9a, 0xffd0e0, 0x8a2a6a],
  [0x7ad04a, 0xfff6a0, 0x2a7a3a], [0x8a5af0, 0xffb040, 0xffb040], [0xf04a3a, 0xffe0a0, 0x5a1a1a], [0x40e0c0, 0x1a3a8a, 0x1a3a8a],
];
const REEF_LOOKS = REEF_COLORS.length * 4;

/** A fish side: the eye near the front; `front` says which end of this face is the nose. */
const fishSide = (body: Paint, front: 'left' | 'right', eyeY: number, eye = 0x101418, white = 0xf4f4f0): Paint => both(body, p => {
  const x = front === 'left' ? 1 : p.w - 3;
  p.px(x, eyeY, white); p.px(x + 1, eyeY, white); p.px(x, eyeY + 1, eye); p.px(x + 1, eyeY + 1, eye);
});
/** Back dark, belly light, with a soft line between (rows top to bottom). */
const counter = (back: number, mid: number, belly: number, speck = 0): Paint => p => {
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const t = y / Math.max(1, p.h - 1), r = p.rnd();
    let c = t < 0.35 ? back : t < 0.7 ? mid : belly;
    if (speck && t < 0.55 && r < 0.12) c = speck;
    else if (r < 0.06) c = tone(c, 1.12);
    p.px(x, y, c);
  }
};
function fishKit(seed: number, len: number, tall: number, wide: number, body: Paint, fin: number, ppu = 32, finTall = 0.5): Kit {
  const S = new Skin(128, seed);
  const sideL = fishSide(body, 'right', Math.max(1, Math.round(tall * ppu * 0.3))), sideR = fishSide(body, 'left', Math.max(1, Math.round(tall * ppu * 0.3)));
  const finP = speckle(fin, [[tone(fin, 1.2), 0.2]]);
  const geo = new Shape(S, ppu)
    .box(wide, tall, len, 0, tall / 2 + 0.05, 0, { all: body, px: sideL, nx: sideR })
    .box(0.02, tall * finTall, len * 0.4, 0, tall + 0.05 + tall * finTall * 0.4, -len * 0.05, finP) // back fin
    .box(wide * 1.2, 0.02, len * 0.18, 0, tall * 0.35, len * 0.1, finP) // side fins
    .build();
  const tail = new Shape(S, ppu).box(0.02, tall * 1.1, len * 0.35, 0, 0, -len * 0.17, finP).build();
  return { tex: S.tex, parts: [{ name: 'body', geo, at: [0, 0, 0] }, { name: 'tail', geo: tail, at: [0, tall / 2 + 0.05, -len / 2] }] };
}
KITS_ANY.fish = () => fishKit(301, 0.5, 0.2, 0.13, counter(0x4a6a86, 0xa8bccc, 0xeef2f4, 0x2a4058), 0x7a96a8);
KITS_ANY.salmon = () => fishKit(302, 0.62, 0.22, 0.15, counter(0x7a4a5a, 0xf08a6a, 0xffd6c0, 0x3a2a34), 0xc0605a);
const reefKit = (look: number): Kit => {
  const [a, b, f] = REEF_COLORS[Math.floor(look / 4) % REEF_COLORS.length], pat = look % 4;
  const body: Paint = p => {
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      let c = a;
      if (pat === 1 && x % 4 === 1) c = b; // stripes
      else if (pat === 2 && ((x * 7 + y * 5 + 3) % 6 === 0)) c = b; // spots
      else if (pat === 3 && y > p.h * 0.55) c = b; // two-tone
      else if (pat === 0 && y === Math.floor(p.h / 2)) c = b; // a bright line
      p.px(x, y, p.rnd() < 0.06 ? tone(c, 1.15) : c);
    }
  };
  return fishKit(400 + look, 0.32, 0.26, 0.09, body, f, 40, 0.6);
};
KITS_ANY.reef_fish = () => reefKit(0);
LOOKS_ANY.reef_fish = reefKit;
KITS_ANY.puffer = () => {
  const S = new Skin(128, 303), Y = 0xe8c050, D = 0x9a7a2a, W = 0xfff4d0;
  const skin: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const r = p.rnd(); p.px(x, y, y > p.h * 0.6 ? W : r < 0.14 ? D : r < 0.2 ? tone(Y, 1.15) : Y); } };
  const face: Paint = both(skin, p => { p.rect(1, 2, 2, 2, 0x101418); p.rect(p.w - 3, 2, 2, 2, 0x101418); p.px(1, 2, 0xffffff); p.px(p.w - 3, 2, 0xffffff); p.rect((p.w >> 1) - 1, p.h - 3, 2, 1, 0x8a3a2a); });
  const spike = speckle(0xf8f0d8);
  const sh = new Shape(S, 32).box(0.3, 0.26, 0.3, 0, 0.18, 0, { all: skin, pz: face });
  // little spikes all over (they only show once it puffs up)
  for (const [x, y, z] of [[0.16, 0.2, 0], [-0.16, 0.2, 0], [0, 0.32, 0], [0, 0.2, 0.16], [0, 0.2, -0.16], [0.11, 0.3, 0.11], [-0.11, 0.3, -0.11], [0.11, 0.08, -0.11], [-0.11, 0.08, 0.11]])
    sh.box(0.04, 0.04, 0.04, x, y, z, spike);
  const geo = sh.build();
  const tail = new Shape(S, 32).box(0.02, 0.14, 0.1, 0, 0, -0.05, speckle(D)).build();
  return { tex: S.tex, parts: [{ name: 'body', geo, at: [0, 0, 0] }, { name: 'tail', geo: tail, at: [0, 0.18, -0.15] }] };
};
KITS_ANY.dolphin = () => {
  const S = new Skin(256, 304), G = 0x6a8aa8, GL = 0x8eaac4, GD = 0x4a6a88, BEL = 0xdce8f0;
  const skin: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const t = y / Math.max(1, p.h - 1), r = p.rnd(); p.px(x, y, t > 0.66 ? BEL : t < 0.25 ? (r < 0.1 ? GL : GD) : (r < 0.08 ? GL : G)); } };
  const happy = (front: 'left' | 'right'): Paint => both(skin, p => {
    const x = front === 'left' ? 3 : p.w - 6, y = Math.round(p.h * 0.36);
    p.rect(x, y, 3, 2, 0x14202c); p.px(x + (front === 'left' ? 0 : 2), y, 0xffffff); // a bright eye
    p.rect(x - (front === 'left' ? 2 : -1), y + 4, 4, 1, tone(BEL, 0.8)); // a smile
  });
  const geo = new Shape(S, 20)
    .box(0.5, 0.5, 1.2, 0, 0.32, 0, { all: skin, px: happy('right'), nx: happy('left'), py: speckle(GD, [[G, 0.2]]) })
    .box(0.32, 0.26, 0.36, 0, 0.24, 0.76, { all: skin, py: speckle(G, [[GL, 0.2]]) }) // the snout
    .box(0.06, 0.32, 0.3, 0, 0.72, -0.08, speckle(GD)) // back fin
    .box(0.3, 0.05, 0.2, 0.36, 0.2, 0.26, speckle(GD)).box(0.3, 0.05, 0.2, -0.36, 0.2, 0.26, speckle(GD)) // flippers
    .build();
  const tail = new Shape(S, 20).box(0.26, 0.24, 0.5, 0, 0, -0.25, skin).box(0.7, 0.05, 0.26, 0, 0, -0.56, speckle(GD, [[G, 0.3]])).build();
  return { tex: S.tex, parts: [{ name: 'body', geo, at: [0, 0, 0] }, { name: 'tail', geo: tail, at: [0, 0.32, -0.6] }] };
};
KITS_ANY.turtle = () => {
  const S = new Skin(256, 305), SH = 0x3a7a3a, SHD = 0x24502a, SHL = 0x7ab05a, SK = 0x8ab06a, SKD = 0x5a8040, BEL = 0xe0d090;
  const shell: Paint = p => {
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
      const cx = x % 6, cy = (y + (Math.floor(x / 6) % 2) * 3) % 6;
      const edge = cx === 0 || cy === 0;
      p.px(x, y, edge ? SHD : (cx === 2 && cy === 2) ? SHL : p.rnd() < 0.15 ? tone(SH, 1.1) : SH);
    }
  };
  const skin = speckle(SK, [[SKD, 0.2]]);
  const face: Paint = both(skin, p => { p.px(1, 1, 0x101418); p.px(p.w - 2, 1, 0x101418); p.rect(2, p.h - 2, p.w - 4, 1, SKD); });
  const body = new Shape(S, 20)
    .box(0.9, 0.22, 1.0, 0, 0.2, 0, { all: shell, ny: speckle(BEL, [[0xc8b878, 0.2]]) })
    .box(0.64, 0.14, 0.74, 0, 0.38, 0, shell)
    .build();
  const head = new Shape(S, 24).box(0.28, 0.24, 0.3, 0, 0, 0.12, { all: skin, pz: face }).build();
  const flip = new Shape(S, 20).box(0.36, 0.06, 0.2, 0, 0, 0, skin).build();
  return {
    tex: S.tex,
    parts: [
      { name: 'body', geo: body, at: [0, 0, 0] }, { name: 'head', geo: head, at: [0, 0.24, 0.55] },
      ...[[-0.5, 0.3], [0.5, 0.3], [-0.42, -0.36], [0.42, -0.36]].map(([x, z], i) => ({ name: 'leg' + i, geo: flip, at: [x, 0.14, z] })),
    ],
  };
};
KITS_ANY.squid = () => {
  const S = new Skin(256, 306), P = 0x5a4aa8, PL = 0x8a7ad8, PD = 0x3a2a78;
  const skin: Paint = p => { for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) { const r = p.rnd(); p.px(x, y, r < 0.1 ? PL : r < 0.18 ? PD : P); } };
  const face: Paint = both(skin, p => {
    for (const ex of [1, p.w - 4]) { p.rect(ex, p.h - 6, 3, 3, 0xf8f4ff); p.rect(ex + 1, p.h - 5, 2, 2, 0x101418); p.px(ex + 1, p.h - 5, 0xffffff); }
  });
  const body = new Shape(S, 16).box(0.6, 0.8, 0.6, 0, 0.6, 0, { all: skin, pz: face, px: face, nx: face, nz: face }).build();
  const arm = new Shape(S, 16).box(0.1, 0.55, 0.1, 0.08, -0.27, 0, speckle(PD, [[P, 0.3]])).box(0.1, 0.45, 0.1, -0.08, -0.22, 0, speckle(PD, [[P, 0.3]])).build();
  return {
    tex: S.tex,
    parts: [
      { name: 'body', geo: body, at: [0, 0, 0] },
      ...[[0, 0.2], [0.2, 0], [0, -0.2], [-0.2, 0]].map(([x, z], i) => ({ name: 'leg' + i, geo: arm, at: [x, 0.22, z], rot: [0, i * Math.PI / 2, 0] })),
    ],
  };
};

// ---------------------------------------------------------------- state and animation
interface SeaState { school: number; turnT: number; pitch: number; want: number; wantP: number; out: number; hop: number; puff: number; ink: number; inkCd: number; flags: number; age: number; poked: number }
const states = new WeakMap<Mob, SeaState>();
const stateOf = (m: Mob): SeaState => {
  let s = states.get(m);
  if (!s) { s = { school: 0, turnT: 0, pitch: 0, want: m.yaw, wantP: 0, out: 0, hop: 0, puff: 0, ink: 0, inkCd: 0, flags: 0, age: 0, poked: 0 }; states.set(m, s); }
  return s;
};
const FLOP = 1, PUFF = 2, INK = 4;
for (const k of SEA_KINDS) {
  MOB_SYNC[k as MobKind] = {
    pack: m => [stateOf(m).flags],
    unpack: (m, r) => { const s = stateOf(m), f = r[0] | 0; if (f & INK && !(s.flags & INK)) inkCloud(m); s.flags = f; },
  };
  EXTRA_ANIM[k as MobKind] = (m, sp, t) => seaAnim(m, sp, t);
  IDLE_CALLS[k] = k === 'dolphin' ? d => { const g = Math.max(0, 0.08 * (1 - d / 18)); if (g > 0.01) for (let i = 0; i < 4; i++) synthTone(1400 + Math.random() * 900, 0.05, g, 'sine', 600, i * 0.07); } : () => {};
}
function seaAnim(m: Mob, sp: number, t: number) {
  const P = m.parts, s = stateOf(m);
  if (!P) return;
  const ph = t * (3 + sp * 2) + m.id;
  const flop = (s.flags & FLOP) !== 0;
  if (P.tail) P.tail.rotation.y = Math.sin(ph * (flop ? 2.5 : 1.6)) * (m.kind === 'dolphin' ? 0.15 : 0.5);
  if (m.kind === 'dolphin' && P.tail) P.tail.rotation.x = Math.sin(ph * 1.2) * 0.3;
  if (m.kind === 'squid') {
    const pulse = Math.sin(t * 2.2 + m.id);
    P.body!.scale.set(1 + pulse * 0.06, 1 - pulse * 0.05, 1 + pulse * 0.06);
    m.legs.forEach((l, i) => { l.rotation.x = 0.25 + pulse * 0.35 * (i % 2 ? 1 : -1); l.rotation.z = pulse * 0.2; });
  }
  if (m.kind === 'turtle') {
    const sw = Math.sin(t * 3 + m.id) * 0.5 * Math.min(1, sp + 0.2);
    m.legs.forEach((l, i) => { l.rotation.y = (i % 2 ? sw : -sw); l.rotation.z = (i % 2 ? 1 : -1) * 0.2; });
    if (P.head) P.head.rotation.y = Math.sin(t * 0.7 + m.id) * 0.3;
  }
  if (m.kind === 'puffer') { const k = 1 + s.puff * 0.9; P.body!.scale.setScalar(k); }
  // nose up or down where it swims; lying on its side when flopping on land
  P.model.rotation.x = flop ? 0 : -s.pitch;
  P.model.rotation.z = flop && FISHY.has(m.kind) ? Math.PI / 2 * 0.9 : 0;
  P.model.position.y = flop && FISHY.has(m.kind) ? 0.1 : 0;
}

// ---------------------------------------------------------------- ink
const inks: { s: THREE.Sprite; t: number; mat: THREE.SpriteMaterial }[] = [];
let inkTex: THREE.Texture | null = null;
let scene: THREE.Scene | null = null;
function inkCloud(m: Mob) {
  if (!scene) return;
  if (!inkTex) {
    // a soft dark puff, drawn big and shrunk (canvas smoothing)
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 14; i++) {
      const x = 64 + (Math.random() - 0.5) * 50, y = 64 + (Math.random() - 0.5) * 50, r = 22 + Math.random() * 26;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(14,10,30,0.8)'); gr.addColorStop(1, 'rgba(14,10,30,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
    inkTex = new THREE.CanvasTexture(c);
  }
  for (let i = 0; i < 5; i++) {
    const mat = new THREE.SpriteMaterial({ map: inkTex, transparent: true, depthWrite: false, opacity: 0.9 });
    const s = new THREE.Sprite(mat);
    s.position.set(m.body.x + (Math.random() - 0.5) * 0.8, m.body.y + 0.5 + (Math.random() - 0.5) * 0.8, m.body.z + (Math.random() - 0.5) * 0.8);
    s.scale.setScalar(0.6);
    scene.add(s);
    inks.push({ s, t: 0, mat });
  }
  synthNoise(500, 1, 0.25, 0.2, 0, 'lowpass');
}
function tickInk(dt: number) {
  for (let i = inks.length - 1; i >= 0; i--) {
    const k = inks[i];
    k.t += dt;
    k.s.scale.setScalar(0.6 + k.t * 1.6);
    k.mat.opacity = Math.max(0, 0.9 * (1 - k.t / 3));
    if (k.t > 3) { scene?.remove(k.s); k.mat.dispose(); inks.splice(i, 1); }
  }
}

// ---------------------------------------------------------------- the manager (game.sea)
let schools = 1;
export class Sea {
  private spawnT = 2;
  private tipT = 0;
  private boostTip = false;
  constructor(private game: Game) { scene = game.renderer.scene; }

  private water(x: number, y: number, z: number) { return isWaterish(this.game.world.get(Math.floor(x), Math.floor(y), Math.floor(z))); }
  private mine() { return this.game.ents.mobs.filter(m => !m.dead && isSeaKind(m.kind)); }

  /** Every frame (game.ts, after the creatures): spawning (host or single player) and ink clouds. */
  tick(dt: number) {
    const g = this.game;
    tickInk(dt);
    this.tipT -= dt;
    if (g.dim !== 0 || g.ents.puppet) return;
    // creatures from an older visit (or a guest's switch to running them) get their swim mind back
    for (const m of g.ents.mobs) if (!m.own && !m.dead && isSeaKind(m.kind)) this.adopt(m);
    this.spawnT -= dt;
    if (this.spawnT <= 0) { this.spawnT = 1.5; this.trySpawn(); }
  }
  private adopt(m: Mob) {
    m.own = (mm, dt, dl) => this.swim(mm, dt, dl);
    m.brain = () => 0; // (so the farm animals' count doesn't include them)
  }

  // ---------------------------------------------------------------- spawning
  private trySpawn() {
    const g = this.game, w = g.world, gen = w.gen, p = g.body;
    if (!(gen instanceof Generator)) return;
    const near = this.mine().filter(m => Math.hypot(m.body.x - p.x, m.body.z - p.z) < 72);
    const n = (k: string) => near.filter(m => m.kind === k).length;
    const fishy = near.filter(m => FISHY.has(m.kind)).length;
    const weak = g.settings.renderDist <= 3;
    const a = Math.random() * Math.PI * 2, r = 14 + Math.random() * 28;
    const x = Math.floor(p.x + Math.cos(a) * r), z = Math.floor(p.z + Math.sin(a) * r);
    if (!w.isLoaded(x, z)) return;
    // how deep is the water here?
    let top = -1, floor = -1;
    for (let y = SEA + 1; y > 0; y--) {
      const wet = isWaterish(w.get(x, y, z));
      if (wet && top < 0) top = y;
      if (!wet && top >= 0) { floor = y; break; }
      if (!wet && top < 0 && w.get(x, y, z) !== 0) break;
    }
    const depth = top >= 0 ? top - floor : 0;
    const bio = gen.biome(x, z);
    const roll = Math.random();
    const at = (lo: number) => floor + 1 + lo + Math.random() * Math.max(0.2, depth - lo - 1.5);
    if (depth < 3) {
      // turtles come up on the beaches by the warm sea
      if (depth === 0 && (bio === 'beach' || bio === 'warm_ocean') && n('turtle') < 2 && roll < 0.25) {
        const y = w.surface(x, z);
        if (w.get(x, y, z) === B.sand && y >= SEA - 1 && y <= SEA + 3 && !w.get(x, y + 1, z)) this.spawn('turtle', x + 0.5, y + 1.02, z + 0.5);
      }
      return;
    }
    const fishCap = weak ? 9 : 15;
    const school = (kind: SeaKind, lo: number, hi: number) => {
      if (fishy >= fishCap) return;
      const id = schools++, cy = at(0), cnt = lo + Math.floor(Math.random() * (hi - lo + 1));
      const look = Math.floor(Math.random() * REEF_LOOKS); // a school of darters shares a pattern
      for (let i = 0; i < cnt; i++) {
        const fx = x + 0.5 + (Math.random() - 0.5) * 2, fz = z + 0.5 + (Math.random() - 0.5) * 2, fy = Math.min(top - 0.6, Math.max(floor + 1.1, cy + (Math.random() - 0.5) * 1.5));
        if (!this.water(fx, fy + 0.2, fz)) continue;
        const m = this.spawn(kind, fx, fy, fz, kind === 'reef_fish' ? (Math.random() < 0.75 ? look : Math.floor(Math.random() * REEF_LOOKS)) : undefined);
        stateOf(m).school = id;
      }
    };
    const one = (kind: SeaKind, cap: number, minDepth = 3) => { if (n(kind) < cap && depth >= minDepth) this.spawn(kind, x + 0.5, at(1), z + 0.5); };
    if (bio === 'warm_ocean') {
      if (roll < 0.5) school('reef_fish', 4, 7);
      else if (roll < 0.62) one('puffer', 3);
      else if (roll < 0.72) one('turtle', 2, 4);
      else if (roll < 0.84) one('dolphin', 2, 8);
      else school('fish', 3, 5);
    } else if (bio === 'ocean') {
      if (roll < 0.45) school('fish', 4, 7);
      else if (roll < 0.62) one('squid', 3, 6);
      else if (roll < 0.76) one('dolphin', 2, 8);
      else school('salmon', 3, 5);
    } else if (bio === 'cold_ocean') {
      if (roll < 0.55) school('salmon', 3, 6);
      else if (roll < 0.78) one('squid', 3, 6);
      else school('fish', 3, 5);
    } else if (roll < 0.35) school('fish', 2, 4); // lakes, rivers and swamp pools: a few Silverfins
  }
  spawn(kind: SeaKind, x: number, y: number, z: number, look?: number): Mob {
    const m = this.game.ents.spawnMob(kind as MobKind, x, y, z, undefined, look);
    m.yaw = Math.random() * Math.PI * 2;
    stateOf(m).want = m.yaw;
    this.adopt(m);
    return m;
  }

  // ---------------------------------------------------------------- swimming (host / single player)
  private swim(m: Mob, dt: number, daylight: number) {
    const g = this.game, b = m.body, s = stateOf(m), d = MOBS[m.kind];
    s.age += dt;
    // too far from everyone: gone (they're never saved)
    const spots = g.playerSpots();
    let far = true, px = spots[0], pz = spots[1], pd = 1e9;
    for (let i = 0; i < spots.length; i += 2) { const dd = Math.hypot(spots[i] - b.x, spots[i + 1] - b.z); if (dd < 80) far = false; if (dd < pd) { pd = dd; px = spots[i]; pz = spots[i + 1]; } }
    if (far || b.y < -5 || !g.world.isLoaded(Math.floor(b.x), Math.floor(b.z))) { g.ents.removeMob(m); return; }
    const py = g.body.y;
    const inW = this.water(b.x, b.y + b.h * 0.5, b.z);
    m.hurt = Math.max(0, m.hurt - dt); m.flee -= dt; m.timer -= dt;
    s.inkCd -= dt; s.ink = Math.max(0, s.ink - dt); s.poked -= dt;
    let speed = 0;
    if (inW || (m.kind === 'turtle' && b.onGround)) s.out = 0; else s.out += dt;
    if (inW) {
      // ---- wander, school, flee
      s.turnT -= dt;
      if (s.turnT <= 0) { s.turnT = 1.5 + Math.random() * 3; s.want = m.yaw + (Math.random() - 0.5) * 2.2; s.wantP = (Math.random() - 0.5) * 0.5; }
      speed = d.speed * (FISHY.has(m.kind) ? 0.45 : 0.5);
      const pdy = py + 0.9 - b.y, pdist = Math.hypot(px - b.x, pz - b.z, pdy);
      if (FISHY.has(m.kind)) {
        // stay with the school: head the way the others go, and not too far from them
        if (s.school) {
          let cx = 0, cy = 0, cz = 0, hx = 0, hz = 0, n = 0;
          for (const o of g.ents.mobs) {
            if (o === m || o.dead || o.kind !== m.kind) continue;
            const os = states.get(o);
            if (!os || os.school !== s.school) continue;
            cx += o.body.x; cy += o.body.y; cz += o.body.z; hx += Math.sin(o.yaw); hz += Math.cos(o.yaw); n++;
          }
          if (n) {
            cx /= n; cy /= n; cz /= n;
            const dc = Math.hypot(cx - b.x, cz - b.z);
            s.want = dc > 3 ? Math.atan2(cx - b.x, cz - b.z) : Math.atan2(hx + Math.sin(s.want) * 0.6, hz + Math.cos(s.want) * 0.6);
            if (Math.abs(cy - b.y) > 1.2) s.wantP = Math.sign(cy - b.y) * 0.35;
          }
        }
        // a player close by: the whole school darts away
        if (pdist < 5 && m.kind !== 'puffer') m.flee = Math.max(m.flee, 1.2);
        if (m.flee > 0) { s.want = Math.atan2(b.x - px, b.z - pz); s.wantP = pdy > 0 ? -0.3 : 0.3; speed = d.speed * 1.6; }
        if (m.kind === 'puffer') {
          // puffs up into a prickly ball when someone comes close, and pricks whoever bumps it
          const close = pdist < 3.2;
          s.puff += ((close ? 1 : 0) - s.puff) * Math.min(1, dt * (close ? 6 : 0.8));
          if (close) speed *= 0.3;
          if (s.puff > 0.7 && s.poked <= 0 && Math.hypot(g.body.x - b.x, g.body.z - b.z, g.body.y + 0.6 - b.y) < 1.1 && g.alive) {
            s.poked = 1.2;
            g.hurtFrom(1, m);
            g.ui.toast('Ouch! Puffballs are prickly when they puff up.');
          }
        }
      } else if (m.kind === 'dolphin') {
        // swims beside a swimming player (or any player near the water), now and then leaping out of the sea
        if (pdist < 26 && this.water(px, py + 0.5, pz)) {
          const side = Math.sin(s.age * 0.3) * 3;
          const tx = px + Math.cos(Math.atan2(pz - b.z, px - b.x) + Math.PI / 2) * side, tz = pz;
          const dd = Math.hypot(tx - b.x, tz - b.z);
          s.want = Math.atan2(tx - b.x, tz - b.z);
          s.wantP = Math.max(-0.4, Math.min(0.4, (py - b.y) * 0.3));
          speed = dd > 4 ? Math.min(9, 3 + dd * 0.6) : 1.5;
        }
        if (!this.water(b.x, b.y + b.h + 0.4, b.z) && m.timer <= 0 && Math.random() < dt * 0.25) { m.timer = 6; b.vy = 7; sfx.splash(); }
      } else if (m.kind === 'squid') {
        // pulses along slowly; squirts ink and darts away when someone comes close (or hits it)
        speed = d.speed * (0.3 + Math.max(0, Math.sin(s.age * 2.2)) * 0.8);
        if (pdist < 3.5 && s.inkCd <= 0) this.squirt(m);
        if (m.flee > 0 || s.ink > 0) { s.want = Math.atan2(b.x - px, b.z - pz); speed = d.speed * 3; }
      } else if (m.kind === 'turtle') {
        speed = d.speed * 0.8;
        if (m.flee > 0) { s.want = Math.atan2(b.x - px, b.z - pz); speed = d.speed * 2; }
      }
      // ---- keep in the water: look ahead, turn from walls, the floor and the surface
      const fx = Math.sin(s.want), fz = Math.cos(s.want);
      const ahead = (k: number, dy = 0) => this.water(b.x + fx * k, b.y + b.h * 0.5 + dy, b.z + fz * k);
      if (!ahead(0.9) || !ahead(1.6)) { s.want += (m.id % 2 ? 1 : -1) * (1.2 + Math.random()); s.turnT = 0.8; }
      if (!this.water(b.x, b.y + b.h + 0.35, b.z) && s.wantP > 0 && !(m.kind === 'dolphin' && b.vy > 2)) s.wantP = -0.25;
      if (!this.water(b.x, b.y - 0.4, b.z) && s.wantP < 0) s.wantP = 0.25;
      // turn smoothly
      let dy = s.want - m.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      m.yaw += dy * Math.min(1, dt * (m.flee > 0 ? 7 : 3));
      s.pitch += (s.wantP - s.pitch) * Math.min(1, dt * 2);
      const cp = Math.cos(s.pitch), tvx = Math.sin(m.yaw) * cp * speed, tvz = Math.cos(m.yaw) * cp * speed, tvy = Math.sin(s.pitch) * speed;
      const k = Math.min(1, dt * 3);
      b.vx += (tvx - b.vx) * k; b.vz += (tvz - b.vz) * k;
      if (b.vy > 2.5) b.vy -= 18 * dt; else b.vy += (tvy - b.vy) * k; // a leap falls back down
      s.flags &= ~FLOP;
    } else if (m.kind === 'turtle' || (m.kind === 'dolphin' && b.vy > 0 && s.out < 1.5)) {
      // a turtle walks on the beach and heads back to the sea now and then; a leaping Bubblefin just falls back in
      if (m.kind === 'turtle') {
        if (m.timer <= 0) { m.timer = 3 + Math.random() * 5; m.moving = Math.random() < 0.6; m.dir = Math.random() * Math.PI * 2; }
        if (m.flee > 0) { m.dir = Math.atan2(b.x - px, b.z - pz); m.moving = true; }
        speed = m.moving ? d.speed * (m.flee > 0 ? 1.4 : 0.5) : 0;
        let dy = m.dir - m.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        m.yaw += dy * Math.min(1, dt * 3);
        b.vx += (Math.sin(m.yaw) * speed - b.vx) * Math.min(1, dt * 8); b.vz += (Math.cos(m.yaw) * speed - b.vz) * Math.min(1, dt * 8);
        if (b.hitWall && b.onGround && speed > 0) b.vy = 6;
      }
      b.vy -= 22 * dt;
      s.pitch *= 0.9;
    } else {
      // ---- out of water: flop about, hopping toward water if any is close, and give up after a while
      s.flags |= FLOP;
      b.vy -= 22 * dt; b.vx *= 0.92; b.vz *= 0.92;
      s.hop -= dt;
      if (b.onGround && s.hop <= 0) {
        s.hop = 0.5 + Math.random() * 0.7;
        let best: [number, number] | null = null;
        for (let k = 0; k < 8 && !best; k++) {
          const a = (k / 8) * Math.PI * 2, wx = b.x + Math.cos(a) * 2, wz = b.z + Math.sin(a) * 2;
          for (const dy of [0, -1, -2]) if (this.water(wx, b.y + dy, wz)) { best = [Math.cos(a), Math.sin(a)]; break; }
        }
        const [hx, hz] = best ?? [Math.random() - 0.5, Math.random() - 0.5];
        b.vx = hx * 2.2; b.vz = hz * 2.2; b.vy = 4.5;
        if (Math.random() < 0.5) synthNoise(1200, 2, 0.05, 0.06);
      }
      if (s.out > 45) { g.ents.removeMob(m); return; }
    }
    b.vy = Math.max(b.vy, -30);
    move(g.world, b, dt, m.kind === 'turtle' ? 0.55 : 0);
    s.flags = (s.flags & ~(PUFF | INK)) | (s.puff > 0.5 ? PUFF : 0) | (s.ink > 0 ? INK : 0);
    const sp = Math.hypot(b.vx, b.vy, b.vz);
    seaAnim(m, sp, performance.now() / 1000);
    m.group.position.set(b.x, b.y, b.z);
    m.group.rotation.y = m.yaw;
    const [sky, bl] = lightAt(g.world, b.x, b.y + b.h * 0.6, b.z);
    shadeMob(m, Math.max(0.15, Math.max(sky * (0.2 + 0.8 * daylight), bl)));
  }
  private squirt(m: Mob) {
    const s = stateOf(m);
    s.inkCd = 6; s.ink = 1.5; m.flee = 3;
    inkCloud(m);
  }

  // ---------------------------------------------------------------- hooks from game.ts
  /** A hit (or an arrow) on a sea creature: true when it's never hurt (the Bubblefin and the turtle swim off instead). */
  hit(m: Mob, fromX: number, fromZ: number): boolean {
    if (!isSeaKind(m.kind)) return false;
    if (m.kind === 'squid' && !this.game.ents.puppet) this.squirt(m);
    if (!GENTLE.has(m.kind)) return false;
    m.hp = MOBS[m.kind].hp;
    if (this.tipT <= 0) { this.tipT = 3; this.game.ui.toast(m.kind === 'dolphin' ? 'Bubblefins are friends! Swim with one to go super fast.' : 'Sandshell Turtles are friends! It tucks in and swims off.'); }
    if (this.game.ents.puppet) return true;
    m.flee = 4;
    const dx = m.body.x - fromX, dz = m.body.z - fromZ, l = Math.hypot(dx, dz) || 1;
    m.body.vx = dx / l * 4; m.body.vz = dz / l * 4;
    return true;
  }
  /** Never hurt (the Bubblefin and the turtle). */
  gentle(m: Mob) { return GENTLE.has(m.kind); }
  /** Swimming next to a Bubblefin makes you much faster in the water (game.ts swim speed). */
  swimBoost(): number {
    const g = this.game, p = g.body;
    for (const m of g.ents.mobs) {
      if (m.kind !== 'dolphin' || m.dead) continue;
      if (Math.hypot(m.body.x - p.x, m.body.y - p.y, m.body.z - p.z) < 6) {
        if (!this.boostTip) { this.boostTip = true; g.ui.toast('A Bubblefin is swimming with you! Zoom! 🐬'); }
        return 2.1;
      }
    }
    return 1;
  }

  // ---------------------------------------------------------------- dev (window.__gc.game.sea)
  /** Dev: what's swimming near you. */
  debug() {
    if (!import.meta.env.DEV) return [];
    return this.mine().map(m => ({ id: m.id, kind: m.kind, x: Math.round(m.body.x), y: Math.round(m.body.y * 10) / 10, z: Math.round(m.body.z), school: stateOf(m).school, flags: stateOf(m).flags, look: m.look }));
  }
  /** Dev: a creature (or a school) in front of you. */
  debugSpawn(kind: SeaKind, n = 1) {
    if (!import.meta.env.DEV) return;
    const g = this.game, fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw), id = schools++;
    for (let i = 0; i < n; i++) { const m = this.spawn(kind, g.body.x + fx * 4 + (Math.random() - 0.5), g.body.y + 0.5, g.body.z + fz * 4 + (Math.random() - 0.5), kind === 'reef_fish' ? i % REEF_LOOKS : undefined); stateOf(m).school = id; }
  }
}
