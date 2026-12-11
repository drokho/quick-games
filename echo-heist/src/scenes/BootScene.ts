import Phaser from 'phaser';
import { preloadRigJson, preloadRigParts } from '../game/rig';
import { preloadAudio } from '../game/audio';
import { COLORS } from '../game/ui';
import { u } from '../game/view';

export const ACT_KEYS = ['market', 'docks', 'manor', 'vault'];
export const LOOT_KEY = ['loot-bag', 'loot-bag', 'loot-jewels', 'loot-gold'];

/** Loads every image, then hands over to the title screen. */
export default class BootScene extends Phaser.Scene {
  constructor() {
    super('boot');
  }

  preload() {
    const W = this.scale.width;
    const H = this.scale.height;
    const bw = Math.min(W * 0.6, u(260));
    const bar = this.add.graphics();
    this.load.on('progress', (p: number) => {
      bar.clear();
      bar.fillStyle(0x1a1d26, 1).fillRoundedRect(W / 2 - bw / 2, H / 2, bw, u(6), u(3));
      bar.fillStyle(COLORS.echo, 1).fillRoundedRect(W / 2 - bw / 2, H / 2, Math.max(u(6), bw * p), u(6), u(3));
    });
    preloadRigJson(this);
    preloadAudio(this);
    ACT_KEYS.forEach((k, i) => {
      this.load.image(`floor-${i}`, `assets/tiles/floor-${k}.jpg`);
      this.load.image(`wall-${i}`, `assets/tiles/wall-${k}.jpg`);
      this.load.image(`act-${i}`, `assets/art/act-${k}.jpg`);
    });
    this.load.image('door', 'assets/tiles/door.jpg');
    this.load.image('exit', 'assets/tiles/exit.jpg');
    for (const p of ['loot-bag', 'loot-gold', 'loot-jewels', 'loot-wallet', 'plate']) this.load.image(p, `assets/props/${p}.png`);
    this.load.image('title-art', 'assets/art/title.jpg');
    // Story paintings load lazily in StoryScene; the hub's prequel card uses this one.
    this.load.image('story-elliot', 'assets/art/story-elliot.jpg');
    // The hub: the hideout painting + upgrade layers, the Case Board cork, places.
    this.load.image('hideout', 'assets/art/hideout.jpg');
    for (const k of ['lamp', 'desk', 'record', 'bunk']) this.load.image(`hideout-${k}`, `assets/art/hideout-${k}.webp`);
    this.load.image('cork', 'assets/art/cork.jpg');
    for (const k of ['gus', 'ruth', 'theo', 'letter']) this.load.image(`place-${k}`, `assets/art/place-${k}.jpg`);
    this.makeGlowTextures();
  }

  create() {
    preloadRigParts(this);
    this.load.once('complete', () => this.scene.start('menu'));
    this.load.start();
  }

  /** Soft radial textures for lamp light, shadows and vignettes. */
  private makeGlowTextures() {
    const mk = (key: string, size: number, stops: [number, string][]) => {
      if (this.textures.exists(key)) return;
      const c = this.textures.createCanvas(key, size, size)!;
      const ctx = c.getContext();
      const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
      stops.forEach(([o, col]) => g.addColorStop(o, col));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
      c.refresh();
    };
    mk('glow', 128, [
      [0, 'rgba(255,255,255,1)'],
      [0.4, 'rgba(255,255,255,0.45)'],
      [1, 'rgba(255,255,255,0)'],
    ]);
    mk('shadow', 64, [
      [0, 'rgba(0,0,0,0.75)'],
      [0.6, 'rgba(0,0,0,0.35)'],
      [1, 'rgba(0,0,0,0)'],
    ]);
    mk('vignette', 256, [
      [0, 'rgba(0,0,0,0)'],
      [0.55, 'rgba(0,0,0,0.05)'],
      [1, 'rgba(0,0,0,0.8)'],
    ]);
  }
}
