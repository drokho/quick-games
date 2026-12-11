import Phaser from 'phaser';
import { chapterById } from '../game/story';
import { afterWin, playJob, type CityData, type JobRef } from '../game/flow';
import { markSeen } from '../game/save';
import { COLORS, makeButton, panel, txt, isDuplicatePress } from '../game/ui';
import { u } from '../game/view';
import { playMusic, sfx } from '../game/audio';
import type { CampaignId } from '../game/campaigns';

export interface StoryData {
  id: string;
  page?: number;
  /** Where to go afterwards. */
  next:
    | { scene: 'game'; index: number; campaign?: CampaignId }
    | { scene: 'menu'; open?: 'prequel' }
    | { scene: 'title' }
    | { scene: 'hideout' }
    | { scene: 'city'; data?: CityData }
    /** Start this job (no further chapter checks). */
    | { scene: 'job'; job: JobRef }
    /** Hand over to flow.afterWin for this job (the hub decides where to go). */
    | { scene: 'after'; job: JobRef };
}

/** A chapter of the mystery: painted art, a few short pages, a clue at the end. */
export default class StoryScene extends Phaser.Scene {
  private data0!: StoryData;
  private page = 0;
  private body!: Phaser.GameObjects.Container;
  private dots!: Phaser.GameObjects.Graphics;
  private nextBtn!: ReturnType<typeof makeButton>;
  private backBtn!: ReturnType<typeof makeButton>;
  private card = { x: 0, y: 0, w: 0, h: 0 };
  private busy = false;
  private wide = false;
  private artW = 0;
  private artLayer!: Phaser.GameObjects.Container;
  private shownArt?: string;

  constructor() {
    super('story');
  }

  init(d: StoryData) {
    this.data0 = d;
    this.page = d.page ?? 0;
    this.busy = false;
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;
    const ch = chapterById(this.data0.id);
    const pad = u(16);
    const wide = W > H * 1.05;
    this.cameras.main.setBackgroundColor(COLORS.bg);
    playMusic('theme', this);

    // Art: covers the screen (portrait) or the left side (wide). Each page has its own painting,
    // loaded lazily when the chapter opens; pages crossfade and drift slowly.
    this.wide = wide;
    this.artW = wide ? W * 0.55 : W;
    this.artLayer = this.add.container(0, 0);
    this.shownArt = undefined;
    const artW = this.artW;
    const fade = this.add.graphics();
    if (wide) {
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 1, 0, 1).fillRect(artW * 0.55, 0, artW * 0.45 + 1, H);
      fade.fillStyle(COLORS.bg, 1).fillRect(artW, 0, W - artW, H);
    } else {
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 0, 0.95, 0.95).fillRect(0, H * 0.38, W, H * 0.62);
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0.7, 0.7, 0, 0).fillRect(0, 0, W, u(110));
    }

    // Header
    const hx = wide ? artW + pad : pad;
    txt(this, hx, pad, ch.label, 13, COLORS.dim, { bold: true, spacing: 2.5 });
    txt(this, hx, pad + u(18), ch.title, 28, COLORS.goldText, { serif: true, bold: true, wrap: (wide ? W - artW : W) - 2 * pad - u(80) }).setShadow(
      0,
      u(2),
      '#000',
      u(8),
      true,
      true,
    );
    makeButton(this, W - pad - u(34), pad + u(18), u(68), u(34), 'SKIP', 'ghost', () => this.finish(), { fontSize: u(14) });

    // Text card
    const cw = wide ? W - artW - 2 * pad : Math.min(W - 2 * pad, u(520));
    const cx = wide ? artW + pad : (W - cw) / 2;
    const chh = wide ? Math.min(H - u(140), u(380)) : Math.min(H * 0.4, u(300));
    const cy = wide ? (H - chh) / 2 + u(30) : H - pad - chh;
    this.card = { x: cx, y: cy, w: cw, h: chh };
    panel(this, cx, cy, cw, chh, 0.78);
    this.body = this.add.container(0, 0);
    this.dots = this.add.graphics();
    const by = cy + chh - u(16) - u(21);
    this.nextBtn = makeButton(this, cx + cw - u(16) - u(70), by, u(140), u(42), 'NEXT', 'primary', () => this.advance(), {
      icon: 'right',
      silent: true,
      fontSize: u(16),
    });
    this.backBtn = makeButton(this, cx + u(16) + u(55), by, u(110), u(42), 'BACK', 'plain', () => this.back(), {
      icon: 'left',
      silent: true,
      fontSize: u(16),
    });

    // Tap anywhere (outside buttons) to continue; keys too. Only a tap that started on this
    // screen counts, so the release of the tap that opened the chapter doesn't skip page 1.
    let armed = false;
    let lastTurn = 0;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => (armed = !isDuplicatePress(p)));
    this.input.on('gameobjectdown', () => (armed = false));
    this.input.on('pointerup', (_p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      const now = performance.now();
      if (armed && !over.length && now - lastTurn > 250) {
        lastTurn = now;
        this.advance();
      }
      armed = false;
    });
    // Ignore keys for a moment, so the key that closed the win card doesn't page through.
    const keysFrom = performance.now() + 400;
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      // (the event's own timestamp: a key pressed early but handled after a slow frame still counts as early)
      if ((e.timeStamp || performance.now()) < keysFrom || e.repeat) return;
      if (e.key === 'Escape') this.finish();
      else if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowRight') this.advance();
      else if (e.key === 'ArrowLeft' || e.key === 'Backspace') this.back();
    });

    this.showPage(false);
    this.loadArt();

    const onResize = () => this.scene.restart({ ...this.data0, page: this.page });
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));
  }

  private showPage(animate = true) {
    const ch = chapterById(this.data0.id);
    const pg = ch.pages[this.page];
    const { x, y, w, h } = this.card;
    const ip = u(20);
    this.body.removeAll(true);
    let ty = y + ip;
    if (pg.clue) {
      const g = this.add.graphics();
      g.fillStyle(COLORS.echo, 1).fillCircle(x + ip + u(5), ty + u(9), u(5));
      g.lineStyle(u(1.5), COLORS.echo, 0.5).strokeCircle(x + ip + u(5), ty + u(9), u(9));
      const lbl = txt(this, x + ip + u(20), ty, this.data0.id === 'prologue' ? 'THE MYSTERY' : 'CLUE', 14, COLORS.echoText, { bold: true, spacing: 3 });
      this.body.add([g, lbl]);
      ty += u(30);
    }
    // closing lines ("Next: Founders' Night.") read like a clue card, without the CLUE badge
    const big = !!pg.clue || !!pg.end;
    const t = txt(this, x + ip, ty, pg.text, big ? 21 : 19, pg.clue ? '#d6f5f8' : pg.end ? COLORS.goldText : COLORS.text, {
      serif: true,
      italic: big,
      wrap: w - 2 * ip,
    });
    // keep long pages inside the card
    const maxH = h - (ty - y) - u(84);
    if (t.height > maxH) t.setFontSize(Math.floor(parseFloat(String(t.style.fontSize)) * Math.max(0.6, maxH / t.height)));
    this.body.add(t);
    if (animate) {
      this.body.setAlpha(0);
      this.tweens.add({ targets: this.body, alpha: 1, duration: 350 });
    }
    // page dots
    const n = ch.pages.length;
    this.dots.clear();
    for (let i = 0; i < n; i++) {
      // centred row above the BACK / NEXT buttons
      this.dots.fillStyle(i === this.page ? COLORS.gold : 0x4a463c, 1).fillCircle(x + w / 2 + (i - (n - 1) / 2) * u(14), y + h - u(16) - u(42) - u(12), u(4));
    }
    this.updateArt(animate);
    this.nextBtn.setLabel(this.page === n - 1 ? 'CONTINUE' : 'NEXT');
    this.backBtn.setVisible(this.page > 0);
    this.backBtn.setEnabled(this.page > 0);
  }

  /** Texture keys this chapter needs: the chapter painting, then each page's, in reading order. */
  private artKeys() {
    const ch = chapterById(this.data0.id);
    return [...new Set([...ch.pages.map((p) => p.art ?? ch.art), ch.art])];
  }

  /**
   * Queue every painting of this chapter that isn't loaded yet (current page first) and hold the
   * fade-in until the current page's painting is ready, or a short timeout passes.
   */
  private loadArt() {
    const cam = this.cameras.main;
    const want = () => chapterById(this.data0.id).pages[this.page].art;
    let shown = false;
    const reveal = () => {
      if (shown || !this.scene.isActive()) return;
      shown = true;
      cam.setAlpha(1).fadeIn(400, 0, 0, 0);
    };
    const keys = this.artKeys().filter((k) => !this.textures.exists(k));
    const first = want();
    keys.sort((a, b) => Number(b === first) - Number(a === first));
    if (!keys.length) return reveal();
    if (!first || this.textures.exists(first)) reveal();
    else {
      cam.setAlpha(0);
      this.time.delayedCall(900, reveal);
    }
    this.load.on('filecomplete', (key: string) => {
      if (key === want() || (key === chapterById(this.data0.id).art && !this.shownArt)) this.updateArt(shown);
      if (key === first) reveal();
    });
    this.load.on('loaderror', (f: Phaser.Loader.File) => {
      if (f.key === first) reveal();
    });
    keys.forEach((k) => this.load.image(k, `assets/art/${k}.jpg`));
    this.load.start();
  }

  /** Show the current page's painting (falling back to the chapter's), crossfading from the last one. */
  private updateArt(animate: boolean) {
    const ch = chapterById(this.data0.id);
    const pg = ch.pages[this.page];
    const key = [pg.art, ch.art].find((k) => k && this.textures.exists(k));
    if (!key || key === this.shownArt) return;
    this.shownArt = key;
    const W = this.artW;
    const H = this.scale.height;
    const img = this.add.image(W / 2, H / 2, key);
    const s = Math.max(W / img.width, H / img.height);
    img.setScale(s);
    // In the wide layout only a horizontal band of the portrait painting fits; centre it a little
    // above the middle, where the subject sits (heads would otherwise be cut off).
    const y0 = this.wide ? Math.min(H / 2 + img.height * s * 0.07, (img.height * s) / 2) : H / 2;
    img.y = y0;
    if (this.wide) img.setCrop((img.width - W / s) / 2, 0, W / s, img.height);
    // gentle push-in, drifting up on even pages and down on odd ones
    const dir = this.page % 2 ? 1 : -1;
    this.tweens.add({ targets: img, scale: s * 1.06, y: y0 + dir * u(12), duration: 16000, ease: 'Sine.easeOut' });
    const old = [...this.artLayer.list] as Phaser.GameObjects.Image[];
    const drop = () =>
      old.forEach((o) => {
        this.tweens.killTweensOf(o);
        o.destroy();
      });
    this.artLayer.add(img);
    if (!animate) return drop();
    img.setAlpha(0);
    this.tweens.add({ targets: img, alpha: 1, duration: 600, ease: 'Sine.easeInOut', onComplete: drop });
  }

  private advance() {
    if (this.busy) return;
    const ch = chapterById(this.data0.id);
    if (this.page < ch.pages.length - 1) {
      this.page++;
      sfx('page', { vary: 120 });
      this.showPage();
    } else this.finish();
  }

  private back() {
    if (this.busy || this.page === 0) return;
    this.page--;
    sfx('page', { vary: 120 });
    this.showPage();
  }

  private finish() {
    if (this.busy) return;
    this.busy = true;
    markSeen(this.data0.id);
    this.cameras.main.fadeOut(350, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      const n = this.data0.next;
      if (n.scene === 'game') this.scene.start('game', { index: n.index, campaign: n.campaign ?? 'main' });
      else if (n.scene === 'after') afterWin(this, n.job);
      else if (n.scene === 'job') playJob(this, n.job);
      else if (n.scene === 'city') this.scene.start('city', n.data ?? {});
      else if (n.scene === 'menu') this.scene.start('menu', n.open ? { open: n.open } : undefined);
      else this.scene.start(n.scene);
    });
  }
}
