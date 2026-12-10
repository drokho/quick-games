import Phaser from 'phaser';
import { COLORS, makeButton, panel, txt, type Button } from '../../game/ui';
import { u } from '../../game/view';
import { sfx } from '../../game/audio';
import { haptic, type MinigameLaunchData } from '../../game/minigames';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Shared shell for the heist minigames: dims the paused scene below, draws a dark card with a
 * title, a one-line instruction, a QUIT button and a status line, and hands the game a play
 * rectangle. Game state lives in fields set up in `resetState`, so a resize simply rebuilds
 * every game object from that state (nothing is lost mid-play).
 */
export default abstract class MinigameBase extends Phaser.Scene {
  protected difficulty: 1 | 2 | 3 = 1;
  protected finished = false;
  protected card: Rect = { x: 0, y: 0, w: 0, h: 0 };
  protected play: Rect = { x: 0, y: 0, w: 0, h: 0 };
  protected status!: Phaser.GameObjects.Text;
  protected quitBtn!: Button;
  private onDone?: (ok: boolean) => void;
  private blocker!: Phaser.GameObjects.Rectangle;
  private elapsed = 0;
  private lastNow = 0;

  protected abstract readonly heading: string;
  protected abstract instruction(): string;
  /** Fresh puzzle for this launch. */
  protected abstract resetState(seed: number): void;
  /** Create the game's objects inside `this.play` from the current state. */
  protected abstract buildGame(): void;
  /** Per-frame logic (only while not finished). */
  protected abstract tick(dt: number): void;
  protected onKey(_e: KeyboardEvent): void {}
  protected onTapDown(_p: Phaser.Input.Pointer): void {}
  protected onTapMove(_p: Phaser.Input.Pointer): void {}
  protected onTapUp(_p: Phaser.Input.Pointer): void {}

  init(d: MinigameLaunchData) {
    this.difficulty = (d?.difficulty ?? 1) as 1 | 2 | 3;
    this.onDone = d?.onDone;
    this.finished = false;
    this.elapsed = 0;
    this.lastNow = 0;
    this.resetState(d?.seed ?? Math.floor(Math.random() * 1e9));
  }

  create() {
    this.build(true);

    const isUi = (over: Phaser.GameObjects.GameObject[]) => over.some((o) => o !== this.blocker);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (this.finished || isUi(over)) return;
      this.onTapDown(p);
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => !this.finished && this.onTapMove(p));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => !this.finished && this.onTapUp(p));
    this.input.on('gameout', () => this.input.activePointer && !this.finished && this.onTapUp(this.input.activePointer));
    const onKey = (e: KeyboardEvent) => {
      if (this.finished) return;
      if (e.key === 'Escape') this.quit();
      else this.onKey(e);
    };
    this.input.keyboard?.on('keydown', onKey);

    const onResize = () => this.build(false);
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
      this.input.keyboard?.off('keydown', onKey);
    });
  }

  update() {
    // wall-clock time (Phaser smooths its delta, which drifts on a struggling device)
    const now = performance.now();
    const dt = Math.min(0.25, (now - (this.lastNow || now)) / 1000);
    this.lastNow = now;
    if (this.finished) return;
    this.elapsed += dt;
    this.tick(dt);
  }

  /** (Re)create every object from state. Called on start and on every resize. */
  private build(first: boolean) {
    this.tweens.killAll();
    this.children.removeAll(true);
    const W = this.scale.width;
    const H = this.scale.height;
    const pad = u(12);

    this.blocker = this.add.rectangle(0, 0, W, H, 0x000000, 0.72).setOrigin(0).setInteractive();
    if (first) {
      this.blocker.setAlpha(0);
      this.tweens.add({ targets: this.blocker, alpha: 1, duration: 200 });
    }

    const wide = W > H * 1.15;
    const cw = Math.min(W - 2 * pad, wide ? u(760) : u(480));
    const ch = Math.min(H - 2 * pad, wide ? u(460) : u(660));
    const cx = (W - cw) / 2;
    const cy = (H - ch) / 2;
    this.card = { x: cx, y: cy, w: cw, h: ch };
    panel(this, cx, cy, cw, ch, 0.96);
    // faint brass inner rule, like a tool case lining
    this.add
      .graphics()
      .lineStyle(Math.max(1, u(1)), COLORS.brass, 0.14)
      .strokeRoundedRect(cx + u(6), cy + u(6), cw - u(12), ch - u(12), u(10));

    const ip = u(16);
    const qw = u(78);
    const qh = u(36);
    this.quitBtn = makeButton(this, cx + cw - ip - qw / 2, cy + ip + qh / 2, qw, qh, 'QUIT', 'ghost', () => this.quit(), { fontSize: u(15) });
    const title = txt(this, cx + ip, cy + ip - u(2), this.heading, 24, COLORS.goldText, { serif: true, bold: true });
    title.setShadow(0, u(2), '#000', u(6), true, true);
    const ins = txt(this, cx + ip, title.y + title.height + u(2), this.instruction(), 15, COLORS.dim, { wrap: cw - 2 * ip - qw - u(8) });
    const top = Math.max(ins.y + ins.height, cy + ip + qh) + u(10);
    const footH = u(34);
    this.status = txt(this, cx + cw / 2, cy + ch - ip - footH / 2, '', 17, COLORS.text, { bold: true, spacing: 1 }).setOrigin(0.5);
    this.play = { x: cx + ip, y: top, w: cw - 2 * ip, h: cy + ch - ip - footH - u(6) - top };

    this.buildGame();
    if (first) {
      const all = this.children.list.filter((o) => o !== this.blocker) as unknown as Phaser.GameObjects.Components.Alpha[];
      for (const o of all) {
        if (!o.setAlpha) continue;
        const a = o.alpha;
        o.setAlpha(0);
        this.tweens.add({ targets: o, alpha: a, duration: 220, delay: 60 });
      }
    }
  }

  protected setStatus(s: string, color: string = COLORS.text) {
    this.status?.setText(s).setColor(color);
  }

  protected quit() {
    if (this.finished) return;
    sfx('click', { vary: 60 });
    this.end(false, 0);
  }

  /** Win or lose: show a banner on the card, then hand back to the caller. */
  protected finish(ok: boolean, label: string) {
    if (this.finished) return;
    const { x, y, w, h } = this.card;
    const band = this.add.graphics();
    const bh = u(64);
    const by = y + h / 2 - bh / 2;
    band.fillStyle(0x000000, 0.75).fillRect(x, by, w, bh);
    band.lineStyle(Math.max(1, u(1.5)), ok ? COLORS.gold : COLORS.danger, 0.8).lineBetween(x, by, x + w, by).lineBetween(x, by + bh, x + w, by + bh);
    const t = txt(this, x + w / 2, y + h / 2, label, 30, ok ? COLORS.goldText : COLORS.dangerText, { serif: true, bold: true, spacing: 2 }).setOrigin(0.5);
    t.setShadow(0, u(2), '#000', u(8), true, true);
    band.setAlpha(0);
    t.setAlpha(0).setScale(0.9);
    this.tweens.add({ targets: band, alpha: 1, duration: 180 });
    this.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 260, ease: 'Back.easeOut' });
    haptic(ok ? 'success' : 'error');
    this.end(ok, ok ? 1100 : 1500);
  }

  private end(ok: boolean, delay: number) {
    this.finished = true;
    const done = () => this.onDone?.(ok);
    if (!delay) return done();
    this.time.delayedCall(delay, () => {
      this.tweens.add({ targets: this.children.list, alpha: 0, duration: 180 });
      this.time.delayedCall(190, done);
    });
  }

  /** Seconds since the minigame opened. */
  protected get time0() {
    return this.elapsed;
  }

  /** Game-pixel → CSS-pixel position relative to the canvas (for automated tests). */
  protected cssPoint(x: number, y: number) {
    const canvas = this.game.canvas;
    const r = canvas.getBoundingClientRect();
    return { x: r.left + (x / this.scale.width) * r.width, y: r.top + (y / this.scale.height) * r.height };
  }

  /** Where the QUIT button is, in CSS pixels (for automated tests). */
  testQuitPoint() {
    return this.cssPoint(this.quitBtn.x, this.quitBtn.y);
  }
}
