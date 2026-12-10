import Phaser from 'phaser';

/**
 * Cut-out character rig. Each character is a set of painted parts (head, torso, arm and
 * leg segments, shoe) that get posed by code every frame, so the painting never changes
 * and motion stays smooth. Feet are placed with 2-bone IK so a planted foot doesn't slide.
 *
 * Rig units are the exported part-image pixels; the container is scaled to fit a tile.
 */

export type CharKey = 'thief' | 'guard' | 'mark' | 'elliot';
export const CHARS: CharKey[] = ['thief', 'guard', 'mark', 'elliot'];
/** Player characters: they leave echoes, so their parts also ship as `-echo` ghost textures. */
export const ECHO_CHARS: CharKey[] = ['thief', 'elliot'];
export const hasEcho = (ch: CharKey) => ECHO_CHARS.includes(ch);

interface PartDef {
  w: number;
  h: number;
  piv: Record<string, [number, number]>;
}
interface RigStyle {
  hip: number; // hip height as a fraction of leg length (lower = deeper crouch)
  lean: number; // torso lean forward, degrees
  leanAmp: number;
  bob: number; // vertical bob (source px, scaled by E)
  beta: number; // fraction of the cycle a foot is planted
  lift: number; // swing foot lift, fraction of shin length
  toe: number; // shoe pitch during swing
  armBase: number;
  armSwing: number;
  elbow: number;
  elbowSwing: number;
  headTilt: number; // how much the head counter-rotates the lean
  footX: number;
}
export interface RigDef {
  E: number;
  parts: Record<string, PartDef>;
  style: RigStyle;
  headOffset?: [number, number];
}

export const PART_NAMES = ['head', 'torso', 'uarm', 'farm', 'thigh', 'shin', 'shoe', 'bag'];

export function rigTextureKey(ch: CharKey, part: string, echo = false) {
  return `${ch}-${part}${echo ? '-echo' : ''}`;
}

/** Queue every part image for a character (call in preload, after the rig json is loaded). */
export function preloadRigJson(scene: Phaser.Scene) {
  for (const ch of CHARS) scene.load.json(`rig-${ch}`, `assets/chars/${ch}/rig.json`);
}
export function preloadRigParts(scene: Phaser.Scene) {
  for (const ch of CHARS) {
    const def = scene.cache.json.get(`rig-${ch}`) as RigDef;
    for (const p of Object.keys(def.parts)) {
      scene.load.image(rigTextureKey(ch, p), `assets/chars/${ch}/${p}.png`);
      if (hasEcho(ch)) scene.load.image(rigTextureKey(ch, p, true), `assets/chars/${ch}/${p}-echo.png`);
    }
  }
}

const rad = Phaser.Math.DegToRad;
type V = [number, number];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]];
function rot(v: V, deg: number): V {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c];
}

export class Rig extends Phaser.GameObjects.Container {
  readonly def: RigDef;
  readonly height: number;
  private img: Record<string, Phaser.GameObjects.Image> = {};
  private L1: number;
  private L2: number;
  private ankleH: number;
  private facing = 1;
  phase = 0;
  moving = false;
  vertical = false;
  private idleT = Math.random() * 10;
  bagVisible = true;

  constructor(scene: Phaser.Scene, readonly ch: CharKey, echo = false) {
    super(scene, 0, 0);
    this.def = scene.cache.json.get(`rig-${ch}`) as RigDef;
    const P = this.def.parts;
    const order: [string, string, boolean][] = [
      ['farArmU', 'uarm', true],
      ['farArmF', 'farm', true],
      ['farThigh', 'thigh', true],
      ['farShin', 'shin', true],
      ['farShoe', 'shoe', true],
      ['nearThigh', 'thigh', false],
      ['nearShin', 'shin', false],
      ['nearShoe', 'shoe', false],
      ['torso', 'torso', false],
      ['bag', 'bag', false],
      ['head', 'head', false],
      ['nearArmU', 'uarm', false],
      ['nearArmF', 'farm', false],
    ];
    for (const [slot, part, far] of order) {
      if (!P[part]) continue;
      const pd = P[part];
      const pivName = Object.keys(pd.piv)[0];
      const pivot =
        part === 'torso' ? pd.piv.hip : part === 'head' ? pd.piv.neck : part === 'shoe' ? pd.piv.ank : pd.piv.top ?? pd.piv[pivName];
      const im = scene.add.image(0, 0, rigTextureKey(ch, part, echo));
      im.setOrigin(pivot[0] / pd.w, pivot[1] / pd.h);
      if (far) im.setTint(echo ? 0xaaaaaa : 0x8a8a8a);
      this.img[slot] = im;
      this.add(im);
    }
    if (echo) this.each((c: Phaser.GameObjects.Image) => c.setBlendMode(Phaser.BlendModes.ADD));
    const d = (part: string, a: string, b: string) => {
      const p = P[part].piv;
      return Math.hypot(p[a][0] - p[b][0], p[a][1] - p[b][1]);
    };
    this.L1 = d('thigh', 'top', 'bot');
    this.L2 = d('shin', 'top', 'bot');
    this.ankleH = (P.shoe.h - P.shoe.piv.ank[1]) * 0.88;
    const st = this.def.style;
    const t = P.torso.piv;
    const head = P.head;
    this.height = this.ankleH + (this.L1 + this.L2) * st.hip + (t.hip[1] - t.neck[1]) + head.piv.neck[1] * 0.95;
    this.pose(0);
  }

  setFacing(dir: 'L' | 'R') {
    this.facing = dir === 'L' ? -1 : 1;
    this.scaleX = Math.abs(this.scaleX) * this.facing;
  }
  /** Scale so the character stands `px` pixels tall; one step cycle covers `tile` pixels. */
  fitHeight(px: number, tile: number) {
    const k = px / this.height;
    this.setScale(k * this.facing, k);
    this.stride = tile / k;
    this.pose(0);
  }

  idle(dt: number) {
    if (this.moving) return;
    this.idleT += dt / 1000;
    this.pose(0, Math.sin(this.idleT * 2.1));
  }

  /** How far the body travels per full step cycle (one tile), in rig units. */
  stride = 0;

  pose(phi: number, breathe = 0, moving = false) {
    const st = this.def.style;
    const E = this.def.E;
    const P = this.def.parts;
    const stride = Math.min(this.stride || this.L1, (this.L1 + this.L2) * 1.1);
    const R = ((stride * st.beta) / 2) * (moving && this.vertical ? 0.3 + 0.7 * Math.abs(Math.cos(Math.PI * phi)) : 1);
    const hipH = (this.L1 + this.L2) * st.hip;
    const bob = moving ? st.bob * E * Math.cos(4 * Math.PI * phi) : breathe * 1.2;
    const H: V = [0, -this.ankleH - hipH + bob];
    const tl = st.lean + st.leanAmp * Math.sin(4 * Math.PI * phi) + (moving ? 0 : breathe * 0.6);

    const foot = (p: number): [number, number, number] => {
      p = ((p % 1) + 1) % 1;
      if (!moving) return [p < 0.5 ? R : -R * 0.7, 0, 0];
      if (p < st.beta) return [R - (2 * R * p) / st.beta, 0, 0];
      const u = (p - st.beta) / (1 - st.beta);
      const s = u * u * (3 - 2 * u);
      return [-R + 2 * R * s, -st.lift * this.L2 * Math.sin(Math.PI * u), st.toe * Math.sin(Math.PI * u)];
    };
    const ik = (F: V): [number, number] => {
      const dx = F[0] - H[0];
      const dy = F[1] - H[1];
      const d = Math.min(Math.hypot(dx, dy), (this.L1 + this.L2) * 0.999);
      const base = Math.atan2(dx, dy);
      const al = Math.acos(Phaser.Math.Clamp((this.L1 * this.L1 + d * d - this.L2 * this.L2) / (2 * this.L1 * d), -1, 1));
      const a1 = base + al;
      const K: V = [H[0] + this.L1 * Math.sin(a1), H[1] + this.L1 * Math.cos(a1)];
      const a2 = Math.atan2(F[0] - K[0], F[1] - K[1]);
      return [Phaser.Math.RadToDeg(a1), Phaser.Math.RadToDeg(a2)];
    };
    const place = (slot: string, at: V, deg: number) => {
      const im = this.img[slot];
      if (im) im.setPosition(at[0], at[1]).setRotation(rad(deg));
    };
    const leg = (pre: string, ph: number) => {
      const [fx, fy, pitch] = foot(ph);
      const F: V = [fx + st.footX * E, -this.ankleH + fy];
      const [a1, a2] = ik(F);
      place(pre + 'Thigh', H, -a1);
      const K = add(H, rot(sub(P.thigh.piv.bot, P.thigh.piv.top), -a1));
      place(pre + 'Shin', K, -a2);
      place(pre + 'Shoe', F, pitch);
    };
    leg('far', phi + 0.5);
    leg('near', phi);

    const tp = P.torso.piv;
    place('torso', H, tl);
    const N = add(H, rot(sub(tp.neck, tp.hip), tl));
    const SH = add(H, rot(sub(tp.sh, tp.hip), tl));
    const ho = this.def.headOffset ?? [0, 0];
    place('head', add(N, ho), -tl * st.headTilt + (moving ? 1.5 * Math.sin(4 * Math.PI * phi) : breathe * 0.8));

    const arm = (pre: string, ph: number) => {
      const sw = moving ? Math.sin(2 * Math.PI * ph) : breathe * 0.15;
      const au = st.armBase + st.armSwing * sw;
      const af = au + st.elbow + st.elbowSwing * sw;
      place(pre + 'ArmU', SH, -au);
      const El = add(SH, rot(sub(P.uarm.piv.bot, P.uarm.piv.top), -au));
      place(pre + 'ArmF', El, -af);
    };
    arm('far', phi);
    arm('near', phi + 0.5);
    if (this.img.bag) {
      place('bag', add(SH, [6 * E, 10 * E]), (moving ? 4 * Math.sin(2 * Math.PI * phi) : 0) + tl * 0.3);
      this.img.bag.setVisible(this.bagVisible);
    }
  }
}
