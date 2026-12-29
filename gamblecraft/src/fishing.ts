// The fishing rod (3 sticks + 2 string): tap water to cast a red-and-white float out on a line, wait, and when the
// float dips with a splash (a fish has bitten), tap quickly to reel it in. Mostly fish (Raw Fish; Reef Darters in the
// Coral Sea), now and then junk, and once in a while treasure: a saddle, a book, gold, even a diamond. Missed it? Wait
// for the next bite. Tapping before a bite just reels the float back in. Every catch wears the rod a little.
// All local: the catch flies to you as a dropped item (so friends each fish for themselves, no messages needed).

import * as THREE from 'three';
import { isSolid, isWaterish } from './blocks';
import { I, itemName } from './items';
import { Generator } from './world/gen';
import { sfx, synthTone, synthNoise } from './audio';
import type { Game } from './game';

type Roll = [key: string, weight: number];
const FISH: Roll[] = [['raw_fish', 70], ['tropical_fish', 12]];
const WARM_FISH: Roll[] = [['raw_fish', 40], ['tropical_fish', 45]];
const JUNK: Roll[] = [['stick', 3], ['string', 3], ['bowl', 2], ['leather', 2], ['kelp', 3], ['sea_grass', 2], ['lily', 2], ['bucket', 1]];
const TREASURE: Roll[] = [['saddle', 3], ['book', 4], ['gold_bar', 4], ['glimmer', 1], ['bow', 2], ['golden_apple', 2]];
const pick = (rs: Roll[]) => {
  let t = rs.reduce((a, r) => a + r[1], 0) * Math.random();
  for (const r of rs) if ((t -= r[1]) <= 0) return r[0];
  return rs[0][0];
};

export class Fishing {
  /** idle, flying (cast, in the air), waiting (floating), bite (tap now!), landed (on the ground: tap to reel in). */
  private state: 'idle' | 'flying' | 'waiting' | 'bite' | 'landed' = 'idle';
  private bob: THREE.Group | null = null;
  private line: THREE.Line | null = null;
  private p = new THREE.Vector3(); private v = new THREE.Vector3();
  private t = 0; private biteT = 0; private surface = 0;
  private tipShown = false; private biteTip = false;
  private splashes: { m: THREE.Mesh; t: number; v: THREE.Vector3 }[] = [];
  constructor(private game: Game) {}

  get active() { return this.state !== 'idle'; }

  /** Tapped with the rod in hand (game.ts use): cast, reel in, or catch. */
  use() {
    const g = this.game;
    if (this.state === 'bite') { this.catch(); return; }
    if (this.state !== 'idle') { this.reel(); return; }
    // cast along where you look, a little up
    const cam = g.renderer.camera, d = new THREE.Vector3();
    cam.getWorldDirection(d);
    this.p.copy(cam.position).addScaledVector(d, 0.8);
    this.p.y -= 0.2;
    this.v.copy(d).multiplyScalar(11);
    this.v.y += 3.5;
    this.state = 'flying';
    this.make();
    sfx.whoosh();
    g.input.haptic('light');
  }
  /** Every frame (game.ts): the float, the line, bites. */
  tick(dt: number) {
    const g = this.game;
    this.tickSplashes(dt);
    if (this.state === 'idle') return;
    if (g.inv.held?.id !== I.fishing_rod || !g.alive) { this.reel(true); return; }
    const w = g.world, wet = (x: number, y: number, z: number) => isWaterish(w.get(Math.floor(x), Math.floor(y), Math.floor(z)));
    if (this.state === 'flying') {
      this.v.y -= 18 * dt;
      const steps = 4;
      for (let i = 0; i < steps && this.state === 'flying'; i++) {
        this.p.addScaledVector(this.v, dt / steps);
        if (wet(this.p.x, this.p.y, this.p.z)) {
          // landed in water: float on the top of it
          let top = Math.floor(this.p.y);
          while (wet(this.p.x, top + 1, this.p.z) && top < 90) top++;
          this.surface = top + 0.88;
          this.state = 'waiting'; this.wait();
          sfx.splash(); this.splash(5);
          if (!this.tipShown) { this.tipShown = true; g.ui.toast('Wait for the float to dip and splash, then tap fast!'); }
        } else if (isSolid[w.get(Math.floor(this.p.x), Math.floor(this.p.y), Math.floor(this.p.z))]) {
          this.p.addScaledVector(this.v, -dt / steps);
          this.state = 'landed';
        }
      }
    } else if (this.state === 'waiting' || this.state === 'bite') {
      this.t -= dt;
      const now = performance.now() / 1000;
      let y = this.surface + Math.sin(now * 2.2) * 0.03;
      if (this.state === 'waiting') {
        // a nibble or two before the real bite
        if (this.t < 1.2 && this.t > 0.9) y -= 0.06;
        if (this.t <= 0) {
          this.state = 'bite'; this.biteT = 1.4;
          sfx.splash(); this.splash(10); synthTone(880, 0.08, 0.1, 'triangle', 300);
          g.input.haptic('medium');
          if (!this.biteTip) { this.biteTip = true; g.ui.toast('A bite! Tap now! 🎣'); }
        }
      } else {
        y -= 0.3; // pulled under
        this.biteT -= dt;
        if (Math.random() < dt * 8) this.splash(1);
        if (this.biteT <= 0) { this.state = 'waiting'; this.wait(); g.ui.toast('It got away! Wait for the next bite.'); }
      }
      this.p.y = y;
      // too far (you walked or rowed away): the line snaps back
      if (this.p.distanceTo(g.renderer.camera.position) > 28) this.reel(true);
    }
    this.draw();
  }
  /** Seconds until the next bite: quicker in the rain, and quicker out at sea than in a pond. */
  private wait() {
    const g = this.game, gen = g.world.gen;
    let t = 5 + Math.random() * 12;
    if (g.weather.kind !== 0) t *= 0.7; // rain or storm
    if (gen instanceof Generator && /ocean/.test(gen.biome(Math.floor(this.p.x), Math.floor(this.p.z)))) t *= 0.8;
    this.t = t;
  }
  private catch() {
    const g = this.game, gen = g.world.gen;
    const warm = gen instanceof Generator && gen.biome(Math.floor(this.p.x), Math.floor(this.p.z)) === 'warm_ocean';
    const r = Math.random();
    const key = r < 0.05 ? pick(TREASURE) : r < 0.17 ? pick(JUNK) : pick(warm ? WARM_FISH : FISH);
    const id = I[key] ?? I.raw_fish;
    // the catch flies out of the water to you
    const me = g.body, T = 0.9;
    const dx = me.x - this.p.x, dy = me.y + 1.2 - this.p.y, dz = me.z - this.p.z;
    g.ents.drop(id, 1, this.p.x, this.p.y + 0.2, this.p.z, undefined, [dx / T, dy / T + 0.5 * 18 * T, dz / T], 0);
    sfx.splash(); this.splash(12);
    const treasure = TREASURE.some(t => t[0] === key);
    if (treasure) { sfx.levelUp(); g.ui.toast(`Treasure! You fished up a ${itemName(id)}! ✨`); }
    else g.ui.toast(`You caught: ${itemName(id)}!`);
    g.input.haptic('heavy');
    if (!g.creative) g.inv.useHeld(1);
    this.clear();
  }
  /** Reel the float back in with nothing on it. */
  private reel(quiet = false) {
    if (!quiet) synthNoise(2400, 3, 0.15, 0.08);
    this.clear();
  }
  private clear() {
    this.state = 'idle';
    if (this.bob) { this.game.renderer.scene.remove(this.bob); this.bob.visible = false; }
    if (this.line) this.line.visible = false;
  }

  // ---------------------------------------------------------------- the float and the line
  private make() {
    const scene = this.game.renderer.scene;
    if (!this.bob) {
      const g = new THREE.Group();
      const red = new THREE.MeshBasicMaterial({ color: 0xe0303a }), white = new THREE.MeshBasicMaterial({ color: 0xf4f4f0 });
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), red); top.position.y = 0.1;
      const bot = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.16), white); bot.position.y = 0;
      const stick = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.1, 0.03), red); stick.position.y = 0.19;
      g.add(top, bot, stick);
      this.bob = g;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 9), 3));
      this.line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xdedede, transparent: true, opacity: 0.8 }));
      this.line.frustumCulled = false;
      scene.add(this.line);
    }
    scene.add(this.bob);
    this.bob.visible = true; this.line!.visible = true;
  }
  private draw() {
    const g = this.game;
    if (!this.bob || !this.line) return;
    this.bob.position.copy(this.p);
    // the rod tip: up and to the right of your view in first person; from your hand otherwise
    const cam = g.renderer.camera, f = new THREE.Vector3(), r = new THREE.Vector3();
    cam.getWorldDirection(f);
    r.crossVectors(f, cam.up).normalize();
    const tip = g.view === 0 ? cam.position.clone().addScaledVector(f, 1.1).addScaledVector(r, 0.42).add(new THREE.Vector3(0, 0.25, 0))
      : new THREE.Vector3(g.body.x, g.body.y + 2.2, g.body.z).addScaledVector(new THREE.Vector3(f.x, 0, f.z).normalize(), 0.9);
    // a line that sags a little in the middle
    const a = this.line.geometry.getAttribute('position') as THREE.BufferAttribute, end = this.p.clone().add(new THREE.Vector3(0, 0.2, 0));
    const sag = this.state === 'bite' ? 0 : Math.min(1.2, tip.distanceTo(end) * 0.08);
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      a.setXYZ(i, tip.x + (end.x - tip.x) * t, tip.y + (end.y - tip.y) * t - Math.sin(t * Math.PI) * sag, tip.z + (end.z - tip.z) * t);
    }
    a.needsUpdate = true;
  }
  /** Little white drops jumping out of the water round the float. */
  private splash(n: number) {
    const scene = this.game.renderer.scene;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(SPLASH_GEO, SPLASH_MAT);
      m.position.set(this.p.x + (Math.random() - 0.5) * 0.3, this.surface || this.p.y, this.p.z + (Math.random() - 0.5) * 0.3);
      scene.add(m);
      this.splashes.push({ m, t: 0, v: new THREE.Vector3((Math.random() - 0.5) * 2, 2 + Math.random() * 2.5, (Math.random() - 0.5) * 2) });
    }
  }
  private tickSplashes(dt: number) {
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const s = this.splashes[i];
      s.t += dt; s.v.y -= 14 * dt;
      s.m.position.addScaledVector(s.v, dt);
      if (s.t > 0.6) { this.game.renderer.scene.remove(s.m); this.splashes.splice(i, 1); }
    }
  }
}
const SPLASH_GEO = new THREE.BoxGeometry(0.06, 0.06, 0.06);
const SPLASH_MAT = new THREE.MeshBasicMaterial({ color: 0xe8f4ff });
