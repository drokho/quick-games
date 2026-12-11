import Phaser from 'phaser';
import MinigameBase from './MinigameBase';
import { COLORS, makeButton, txt, FONT } from '../../game/ui';
import { u } from '../../game/view';
import { sfx } from '../../game/audio';
import { haptic } from '../../game/minigames';

const N = 100; // numbers on the dial
const STEP = (Math.PI * 2) / N;
const RANGE = [0, 12, 9, 6]; // how far from the number you can start to "hear" it
const LOCK_TOL = [0, 1, 0, 0];
const HOLD = 0.6; // seconds to hold still on a number

const circ = (a: number, b: number) => {
  const d = Math.abs((((a - b) % N) + N) % N);
  return Math.min(d, N - d);
};
const wrapPi = (a: number) => Phaser.Math.Angle.Wrap(a);

/**
 * Combination safe. Drag the dial round (or arrow keys); near the right number the clicks get
 * louder, the phone ticks and the stethoscope glows. Hold still on it to lock it in. Like a
 * real safe, the direction alternates: right (clockwise) for the first number, then left...
 */
export default class SafeScene extends MinigameBase {
  protected readonly heading = 'Crack the Safe';
  private combo: number[] = [];
  private found: number[] = [];
  private angle = 0; // dial rotation, radians (clockwise +)
  private value = 0; // number under the marker
  private lastDir = 0; // +1 clockwise (right), -1 counter-clockwise (left)
  private lastMove = 0;
  private t = 0;
  private meter = 0;
  private lastTick = 0;
  private dragging = false;
  private lastPA = 0;
  private dial!: Phaser.GameObjects.Container;
  private readout!: Phaser.GameObjects.Text;
  private meterG!: Phaser.GameObjects.Graphics;
  private meterGlow!: Phaser.GameObjects.Image;
  private hintG!: Phaser.GameObjects.Graphics;
  private hintT!: Phaser.GameObjects.Text;
  private slots: Phaser.GameObjects.Text[] = [];
  private slotG!: Phaser.GameObjects.Graphics;
  private geo = { cx: 0, cy: 0, r: 0, mx: 0, my: 0, mr: 0, slotX: 0, slotY: 0, slotW: 0, slotH: 0, slotGap: 0 };

  constructor() {
    super('mg-safe');
  }

  protected instruction() {
    return 'Drag the dial round. When the clicks get loud, stop and hold still.';
  }

  protected resetState(seed: number) {
    const rnd = new Phaser.Math.RandomDataGenerator([String(seed)]);
    const n = this.difficulty + 1;
    this.combo = [];
    let prev = 0;
    while (this.combo.length < n) {
      const v = rnd.between(0, N - 1);
      if (circ(v, prev) < 20) continue;
      this.combo.push(v);
      prev = v;
    }
    this.found = [];
    this.angle = 0;
    this.value = 0;
    this.lastDir = 0;
    this.lastMove = 0;
    this.t = 0;
    this.meter = 0;
    this.dragging = false;
  }

  /** Direction the next number must be approached from. */
  private get reqDir() {
    return this.found.length % 2 === 0 ? 1 : -1;
  }
  private get targetNum() {
    return this.combo[this.found.length];
  }

  private strength(v: number, dir: number) {
    if (this.found.length >= this.combo.length) return 0;
    const s = Math.max(0, 1 - circ(v, this.targetNum) / RANGE[this.difficulty]);
    return dir === this.reqDir ? s : s * 0.2;
  }

  protected buildGame() {
    const { x, y, w, h } = this.play;
    const wide = w > h * 1.25;
    const n = this.combo.length;
    let cx: number, cy: number, r: number, ix: number, iw: number, iy: number;
    // room above the dial for the direction arrow, below it for the nudge buttons
    if (wide) {
      r = Math.min((h - u(40)) / 2.2, w * 0.27);
      cx = x + r + u(34);
      cy = y + 1.1 * r + u(36);
      ix = cx + r + u(40);
      iw = x + w - ix;
      iy = y + h / 2 - u(70);
    } else {
      const infoH = u(132);
      r = Math.min(w * 0.4, (h - infoH - u(40)) / 2.2);
      cx = x + w / 2;
      cy = y + 1.1 * r + u(36);
      ix = x;
      iw = w;
      iy = y + h - infoH + u(8);
    }
    const slotW = Math.min(u(62), (iw - u(10) * (n - 1)) / n);
    const slotH = u(46);
    const slotGap = u(10);
    const slotsW = n * slotW + (n - 1) * slotGap;
    this.geo = {
      cx,
      cy,
      r,
      mx: ix + iw / 2 - slotsW / 2 + u(22),
      my: iy + slotH + u(58),
      mr: u(16),
      slotX: ix + (iw - slotsW) / 2,
      slotY: iy,
      slotW,
      slotH,
      slotGap,
    };

    // lamp pool + dial body
    this.add.image(cx, cy, 'glow').setTint(COLORS.light).setAlpha(0.18).setDisplaySize(r * 3.2, r * 3.2);
    const body = this.add.graphics();
    body.fillStyle(0x000000, 0.5).fillCircle(cx, cy + u(5), r * 1.1);
    body.fillStyle(0x15171c, 1).fillCircle(cx, cy, r * 1.1);
    body.lineStyle(Math.max(1, u(2)), COLORS.brass, 0.4).strokeCircle(cx, cy, r * 1.1);
    body.lineStyle(Math.max(1, u(1)), 0xffffff, 0.06).strokeCircle(cx, cy, r * 1.05);

    // the rotating dial
    this.dial = this.add.container(cx, cy);
    const face = this.add.graphics();
    face.fillStyle(0x23252b, 1).fillCircle(0, 0, r);
    face.fillStyle(0xffffff, 0.035).fillCircle(-r * 0.12, -r * 0.14, r * 0.88);
    face.lineStyle(Math.max(1, u(1.5)), 0x8c7a52, 0.8).strokeCircle(0, 0, r);
    for (let i = 0; i < N; i++) {
      const a = i * STEP - Math.PI / 2;
      const long = i % 10 === 0;
      const mid = i % 5 === 0;
      const r0 = r * (long ? 0.8 : mid ? 0.86 : 0.9);
      face.lineStyle(Math.max(1, u(long ? 2 : 1.2)), long ? 0xe8e2d4 : 0x9a937f, long ? 0.95 : 0.7);
      face.lineBetween(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r * 0.97, Math.sin(a) * r * 0.97);
    }
    // knob
    face.fillStyle(0x000000, 0.4).fillCircle(0, u(3), r * 0.36);
    face.fillStyle(0x2f3138, 1).fillCircle(0, 0, r * 0.35);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      face.lineStyle(Math.max(1, u(1.4)), 0x0d0e11, 0.8).lineBetween(Math.cos(a) * r * 0.29, Math.sin(a) * r * 0.29, Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35);
    }
    face.fillStyle(0x191b20, 1).fillCircle(0, 0, r * 0.27);
    this.dial.add(face);
    const fs = Math.max(u(10), r * 0.13);
    for (let i = 0; i < N; i += 10) {
      const a = i * STEP - Math.PI / 2;
      const t = this.add
        .text(Math.cos(a) * r * 0.67, Math.sin(a) * r * 0.67, String(i), { fontFamily: FONT, fontSize: `${Math.round(fs)}px`, color: '#e8e2d4', fontStyle: '600' })
        .setOrigin(0.5)
        .setRotation(a + Math.PI / 2);
      this.dial.add(t);
    }
    this.dial.setRotation(this.angle);

    // fixed marker + live readout on the knob
    const mk = this.add.graphics();
    const my = cy - r * 1.1 - u(2);
    mk.fillStyle(COLORS.gold, 1).fillTriangle(cx - u(9), my - u(12), cx + u(9), my - u(12), cx, my + u(4));
    mk.lineStyle(Math.max(1, u(1)), 0x000000, 0.6).strokeTriangle(cx - u(9), my - u(12), cx + u(9), my - u(12), cx, my + u(4));
    this.readout = this.add
      .text(cx, cy, '', { fontFamily: FONT, fontSize: `${Math.round(Math.max(u(16), r * 0.2))}px`, color: COLORS.goldText, fontStyle: '700' })
      .setOrigin(0.5);

    // direction hint arc above the marker
    this.hintG = this.add.graphics();
    this.hintT = txt(this, 0, 0, '', 14, COLORS.goldText, { bold: true, spacing: 2 }).setOrigin(0.5);

    // fine-tune buttons (precise steps on a small phone)
    const bs = u(42);
    const by = cy + r * 0.98;
    const bx = Math.min(r * 1.08, (wide ? r + u(26) : w / 2 - bs / 2 - u(2)));
    makeButton(this, cx - bx, by, bs, bs, '', 'plain', () => this.nudge(-1), { icon: 'left', iconOnly: true, silent: true });
    makeButton(this, cx + bx, by, bs, bs, '', 'plain', () => this.nudge(1), { icon: 'right', iconOnly: true, silent: true });

    // combination slots
    this.slotG = this.add.graphics();
    this.slots = this.combo.map((_, i) =>
      txt(this, this.geo.slotX + i * (slotW + slotGap) + slotW / 2, this.geo.slotY + slotH / 2, '', 24, COLORS.goldText, { serif: true, bold: true }).setOrigin(0.5),
    );

    // stethoscope meter
    this.meterGlow = this.add.image(this.geo.mx, this.geo.my, 'glow').setTint(COLORS.gold).setDisplaySize(u(90), u(90)).setAlpha(0);
    this.meterG = this.add.graphics();
    txt(this, this.geo.mx + u(26), this.geo.my - u(22), 'LISTEN', 12, COLORS.dim, { bold: true, spacing: 2.5 });

    this.refresh();
    this.drawMeter(0);
  }

  protected tick(dt: number) {
    this.t += dt;
    if (this.found.length >= this.combo.length) return;
    const s = this.strength(this.value, this.lastDir);
    this.meter += (s - this.meter) * Math.min(1, dt * 12);
    const still = this.t - this.lastMove;
    const onIt = this.lastDir === this.reqDir && circ(this.value, this.targetNum) <= LOCK_TOL[this.difficulty];
    const hold = onIt ? Math.min(1, still / HOLD) : 0;
    if (onIt && still >= HOLD) this.lockIn();
    else this.drawMeter(hold);
  }

  private lockIn() {
    const v = this.targetNum;
    this.found.push(v);
    this.value = v;
    this.angle = -v * STEP;
    this.dial.setRotation(this.angle);
    this.lastDir = 0;
    this.meter = 0;
    sfx('pin-set', { volume: 1 });
    sfx('dial-tick', { volume: 1, delay: 0.05 });
    haptic('heavy');
    const slot = this.slots[this.found.length - 1];
    slot.setScale(1.5);
    this.tweens.add({ targets: slot, scale: 1, duration: 260, ease: 'Back.easeOut' });
    this.refresh();
    this.drawMeter(0);
    if (this.found.length === this.combo.length) {
      sfx('safe-open', { delay: 0.25 });
      this.tweens.add({ targets: this.dial, rotation: this.angle + Math.PI * 0.6, duration: 700, ease: 'Cubic.easeInOut' });
      this.time.delayedCall(250, () => this.finish(true, 'SAFE OPEN'));
    }
  }

  /** Turn the dial by `da` radians (clockwise +). */
  private turn(da: number) {
    if (!da || this.finished) return;
    const prev = this.value;
    this.angle += da;
    this.dial.setRotation(this.angle);
    const dir = da > 0 ? 1 : -1;
    // hysteresis so a trembling finger resting on a number doesn't flicker it
    const pos = -this.angle / STEP;
    const nearest = ((Math.round(pos) % N) + N) % N;
    const dist = Math.abs(wrapPi((pos - prev) * STEP)) / STEP;
    if (dist < 0.62) return;
    this.value = nearest;
    this.lastDir = dir;
    this.lastMove = this.t;
    // the loudest number crossed this frame decides the click
    let best = 0;
    const steps = Math.min(N / 2, Math.round(dist));
    for (let k = 1; k <= steps; k++) best = Math.max(best, this.strength(prev - dir * k, dir));
    this.click(best, circ(this.value, this.targetNum) === 0 && dir === this.reqDir);
    this.refresh();
  }

  private nudge(dir: number) {
    // snap onto the next number in that direction
    const v = (((this.value - dir) % N) + N) % N;
    const target = -v * STEP;
    this.turn(wrapPi(target - this.angle) || dir * STEP);
  }

  private click(s: number, exact: boolean) {
    const now = this.t;
    if (now - this.lastTick < 0.03 && !exact) return;
    this.lastTick = now;
    sfx('dial-tick', { volume: 0.18 + 0.82 * s * s, vary: 30 });
    if (exact) {
      sfx('tick', { volume: 0.35 });
      haptic('medium', 40);
    } else if (s > 0.3) haptic('light', 70);
  }

  protected onTapDown(p: Phaser.Input.Pointer) {
    this.dragging = true;
    this.lastPA = Math.atan2(p.y - this.geo.cy, p.x - this.geo.cx);
  }
  protected onTapMove(p: Phaser.Input.Pointer) {
    if (!this.dragging || !p.isDown) return;
    const a = Math.atan2(p.y - this.geo.cy, p.x - this.geo.cx);
    const d = Math.hypot(p.x - this.geo.cx, p.y - this.geo.cy);
    const da = wrapPi(a - this.lastPA);
    this.lastPA = a;
    if (d < this.geo.r * 0.15) return; // too close to the spindle to read an angle
    this.turn(da);
  }
  protected onTapUp() {
    this.dragging = false;
  }
  protected onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'd' || e.key === 'D') this.nudge(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'a' || e.key === 'A') this.nudge(-1);
  }

  private refresh() {
    const { slotX, slotY, slotW, slotH, slotGap, cx, cy, r } = this.geo;
    this.readout.setText(String(this.value).padStart(2, '0'));
    const g = this.slotG;
    g.clear();
    this.combo.forEach((_, i) => {
      const sx = slotX + i * (slotW + slotGap);
      const isCur = i === this.found.length;
      g.fillStyle(0x07080b, 0.9).fillRoundedRect(sx, slotY, slotW, slotH, u(8));
      g.lineStyle(Math.max(1, u(isCur ? 2 : 1.2)), isCur ? COLORS.gold : COLORS.panelEdge, isCur ? 0.9 : 0.4).strokeRoundedRect(sx, slotY, slotW, slotH, u(8));
      const f = this.found[i];
      this.slots[i].setText(f === undefined ? (isCur ? '?' : '–') : String(f).padStart(2, '0')).setColor(f === undefined ? COLORS.dim : COLORS.goldText);
    });
    // direction hint: a curved arrow over the marker
    const h = this.hintG;
    h.clear();
    const done = this.found.length >= this.combo.length;
    this.hintT.setVisible(!done);
    this.setStatus(done ? 'Open' : `Number ${this.found.length + 1} of ${this.combo.length}: turn ${this.reqDir > 0 ? 'RIGHT' : 'LEFT'}`, done ? COLORS.goldText : COLORS.text);
    if (done) return;
    const dir = this.reqDir;
    const ar = r * 1.1 + u(24);
    const a0 = -Math.PI / 2 - 0.32;
    const a1 = -Math.PI / 2 + 0.32;
    h.lineStyle(Math.max(2, u(3)), COLORS.gold, 0.85);
    h.beginPath();
    h.arc(cx, cy, ar, a0, a1, false);
    h.strokePath();
    const tipA = dir > 0 ? a1 : a0;
    const tx = cx + Math.cos(tipA) * ar;
    const ty = cy + Math.sin(tipA) * ar;
    const tang = tipA + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
    const s = u(9);
    h.fillStyle(COLORS.gold, 1).fillTriangle(
      tx + Math.cos(tang) * s,
      ty + Math.sin(tang) * s,
      tx + Math.cos(tang + 2.4) * s,
      ty + Math.sin(tang + 2.4) * s,
      tx + Math.cos(tang - 2.4) * s,
      ty + Math.sin(tang - 2.4) * s,
    );
    this.hintT.setText(dir > 0 ? 'RIGHT' : 'LEFT').setPosition(tx + (dir > 0 ? 1 : -1) * u(34), ty + u(4));
  }

  private drawMeter(hold: number) {
    const g = this.meterG;
    if (!g?.scene) return;
    const { mx, my, mr } = this.geo;
    const m = this.meter;
    g.clear();
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(
      Phaser.Display.Color.ValueToColor(0x6b6455),
      Phaser.Display.Color.ValueToColor(COLORS.light),
      100,
      Math.round(m * 100),
    );
    const c = Phaser.Display.Color.GetColor(col.r, col.g, col.b);
    // tubing up to the ear pieces
    g.lineStyle(Math.max(2, u(2.5)), 0x4a4538, 1);
    g.beginPath();
    g.moveTo(mx, my - mr);
    g.lineTo(mx, my - mr - u(10));
    g.strokePath();
    g.beginPath();
    g.arc(mx, my - mr - u(22), u(12), Math.PI * 0.5, Math.PI * 1.15, false);
    g.strokePath();
    g.beginPath();
    g.arc(mx, my - mr - u(22), u(12), Math.PI * 0.5, -Math.PI * 0.15, true);
    g.strokePath();
    g.fillStyle(0x4a4538, 1).fillCircle(mx - u(11), my - mr - u(27), u(2.5)).fillCircle(mx + u(11), my - mr - u(27), u(2.5));
    // chest piece
    g.fillStyle(0x2a2c32, 1).fillCircle(mx, my, mr);
    g.fillStyle(c, 0.35 + 0.65 * m).fillCircle(mx, my, mr * 0.68);
    g.lineStyle(Math.max(1, u(1.5)), COLORS.brass, 0.8).strokeCircle(mx, my, mr);
    if (hold > 0) {
      g.lineStyle(Math.max(2, u(3)), COLORS.gold, 1);
      g.beginPath();
      g.arc(mx, my, mr + u(5), -Math.PI / 2, -Math.PI / 2 + hold * Math.PI * 2, false);
      g.strokePath();
    }
    // signal bars
    const bars = 8;
    for (let i = 0; i < bars; i++) {
      const on = m * bars > i + 0.15;
      const bh = u(6) + i * u(2.2);
      const bx = mx + mr + u(12) + i * u(9);
      g.fillStyle(on ? c : 0x2b2a26, on ? 1 : 0.9).fillRect(bx, my + mr * 0.6 - bh, u(5.5), bh);
    }
    this.meterGlow.setAlpha(m * 0.9);
  }

  /** For automated tests. */
  testInfo() {
    return {
      value: this.value,
      target: this.found.length < this.combo.length ? this.targetNum : -1,
      dir: this.reqDir,
      found: this.found.length,
      n: this.combo.length,
      finished: this.finished,
      center: this.cssPoint(this.geo.cx, this.geo.cy),
      radius: this.cssPoint(this.geo.cx + this.geo.r, this.geo.cy).x - this.cssPoint(this.geo.cx, this.geo.cy).x,
    };
  }
}
