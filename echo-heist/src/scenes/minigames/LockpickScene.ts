import Phaser from 'phaser';
import MinigameBase from './MinigameBase';
import { COLORS } from '../../game/ui';
import { u } from '../../game/view';
import { sfx } from '../../game/audio';
import { haptic } from '../../game/minigames';

interface Pin {
  key: number; // key pin length, in plug heights
  drv: number; // driver pin length, in plug heights
  period: number; // seconds per bob
  phase: number;
  set: boolean;
  off: number; // displayed gap offset from the shear line, in amplitudes (+ = below)
  flash: number;
}

const TOL = [0, 0.22, 0.17, 0.13]; // |offset| (in amplitudes) that counts as "on the line"
const PERIOD: [number, number][] = [
  [0, 0],
  [1.7, 2.3],
  [1.35, 1.85],
  [1.0, 1.45],
];
const GRACE = 0.09; // seconds of forgiveness for touch latency

/**
 * Pin-tumbler lock, side-on. Each pin stack bobs on its own rhythm; tap when the gap between
 * the key pin and the driver pin crosses the gold shear line to set it.
 */
export default class LockpickScene extends MinigameBase {
  protected readonly heading = 'Pick the Lock';
  private pins: Pin[] = [];
  private t = 0;
  private frameAt = 0; // performance.now() of the last frame, to time taps between frames
  private misses = 0;
  private slip = 0; // seconds of pick-slip shake left
  private open = 0; // 0..1 plug turn after the last pin
  private dyn!: Phaser.GameObjects.Graphics;
  private geo = { x0: 0, x1: 0, shear: 0, plugH: 0, housH: 0, s: 0, pinW: 0, firstX: 0, amp: 0, keyway: 0 };

  constructor() {
    super('mg-lockpick');
  }

  protected instruction() {
    return 'Tap (or Space) as the gap between the pins crosses the gold line.';
  }

  protected resetState(seed: number) {
    const rnd = new Phaser.Math.RandomDataGenerator([String(seed)]);
    const n = this.difficulty + 2;
    const [p0, p1] = PERIOD[this.difficulty];
    this.pins = [];
    for (let i = 0; i < n; i++) {
      this.pins.push({
        key: rnd.realInRange(0.22, 0.38),
        drv: rnd.realInRange(0.4, 0.5),
        period: rnd.realInRange(p0, p1),
        phase: rnd.realInRange(0, Math.PI * 2),
        set: false,
        off: 0,
        flash: 0,
      });
    }
    // start each pin where its own rhythm puts it
    this.pins.forEach((p) => (p.off = this.target(p, 0)));
    this.t = 0;
    this.frameAt = performance.now();
    this.misses = 0;
    this.slip = 0;
    this.open = 0;
  }

  private get cur() {
    return this.pins.findIndex((p) => !p.set);
  }

  /** Bob curve: sin with a soft dwell around the line so it's readable, not twitchy. */
  private target(p: Pin, t: number) {
    const s = Math.sin((Math.PI * 2 * t) / p.period + p.phase);
    return s * Math.abs(s);
  }

  protected buildGame() {
    const { x, y, w, h } = this.play;
    const n = this.pins.length;
    const tools = u(30); // room on the left for the tension wrench and pick handle
    const s = Math.min((w - tools - u(6)) / (n + 1.1), u(80));
    const plugH = Math.min(h / 2.5, s * 2.5, u(150));
    const housH = plugH * 1.32;
    const bodyW = s * (n + 1.1);
    const x0 = x + tools + (w - tools - bodyW) / 2;
    const total = housH + plugH;
    const top = y + (h - total) / 2;
    const shear = top + housH;
    const pinW = Math.min(s * 0.42, u(26));
    this.geo = { x0, x1: x0 + bodyW, shear, plugH, housH, s, pinW, firstX: x0 + s * 1.1, amp: plugH * 0.3, keyway: shear + plugH * 0.7 };

    // soft lamp pool behind the lock
    this.add.image(x + w / 2, shear, 'glow').setTint(COLORS.light).setAlpha(0.16).setDisplaySize(bodyW * 1.5, total * 1.6);
    const g = this.add.graphics();
    const r = u(8);
    // housing (steel) and plug (brass)
    g.fillStyle(0x000000, 0.45).fillRoundedRect(x0 - u(2), top + u(5), bodyW + u(4), total, r);
    g.fillStyle(0x1c1f26, 1).fillRoundedRect(x0, top, bodyW, housH, { tl: r, tr: r, bl: 0, br: 0 });
    g.fillStyle(0xffffff, 0.04).fillRect(x0 + u(3), top + u(3), bodyW - u(6), housH * 0.25);
    g.fillStyle(0x3a2e1b, 1).fillRoundedRect(x0, shear, bodyW, plugH, { tl: 0, tr: 0, bl: r, br: r });
    g.fillStyle(0xe9c46a, 0.06).fillRect(x0, shear + u(2), bodyW, plugH * 0.3);
    // keyway slot
    g.fillStyle(0x0a0a0d, 1).fillRect(x0, this.geo.keyway, bodyW - s * 0.35, plugH * 0.2);
    g.lineStyle(Math.max(1, u(1.2)), COLORS.brass, 0.35).strokeRoundedRect(x0, top, bodyW, total, r);
    // chambers
    for (let i = 0; i < n; i++) {
      const cx = this.pinX(i);
      const cw = pinW * 1.3;
      g.fillStyle(0x07080b, 1).fillRect(cx - cw / 2, top + plugH * 0.08, cw, this.geo.keyway - (top + plugH * 0.08));
    }
    this.dyn = this.add.graphics();
    this.drawDynamic();
    this.refreshStatus();
  }

  private pinX(i: number) {
    return this.geo.firstX + i * this.geo.s;
  }

  protected tick(dt: number) {
    this.t += dt;
    this.frameAt = performance.now();
    this.slip = Math.max(0, this.slip - dt);
    this.pins.forEach((p) => {
      const goal = p.set ? 0 : this.target(p, this.t);
      // pins snap to their rhythm quickly (a dropped pin visibly falls back into it)
      p.off += (goal - p.off) * Math.min(1, dt * 22);
      p.flash = Math.max(0, p.flash - dt * 2.5);
    });
    this.drawDynamic();
  }

  protected onTapDown() {
    this.attempt();
  }

  protected onKey(e: KeyboardEvent) {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') this.attempt();
  }

  private attempt() {
    const ci = this.cur;
    if (ci < 0 || this.finished) return;
    const p = this.pins[ci];
    if (this.onLine(p)) {
      p.set = true;
      p.off = 0;
      p.flash = 1;
      sfx('pin-set', { vary: 90 });
      haptic('light');
      if (this.cur < 0) this.win();
    } else {
      this.misses++;
      this.slip = 0.25;
      sfx('bump', { vary: 120, volume: 0.8 });
      haptic('warning');
      // penalty: none on 1, drop the last set pin on 2, drop them all on 3
      if (this.difficulty === 2) {
        const last = this.pins.map((q) => q.set).lastIndexOf(true);
        if (last >= 0) this.pins[last].set = false;
      } else if (this.difficulty === 3) this.pins.forEach((q) => (q.set = false));
    }
    this.refreshStatus(p.set ? undefined : 'Slipped');
  }

  /**
   * Was the gap on the line at the moment of the tap (or a hair before it)? Checked against
   * the pin's rhythm itself rather than the last drawn frame, so a slow phone is just as fair.
   */
  private onLine(p: Pin) {
    const now = this.t + Math.min(0.1, (performance.now() - this.frameAt) / 1000);
    const tol = TOL[this.difficulty];
    for (let k = 0; k <= 6; k++) if (Math.abs(this.target(p, now - (GRACE * k) / 6)) < tol) return true;
    return Math.abs(p.off) < tol; // what the player saw
  }

  private win() {
    this.refreshStatus();
    sfx('door-open', { delay: 0.12 });
    this.tweens.addCounter({ from: 0, to: 1, duration: 420, ease: 'Cubic.easeOut', onUpdate: (tw) => ((this.open = tw.getValue() ?? 1), this.drawDynamic()) });
    this.finish(true, 'UNLOCKED');
  }

  private refreshStatus(note?: string) {
    const n = this.pins.length;
    const done = this.pins.filter((p) => p.set).length;
    if (note) this.setStatus(`${note}  ·  ${done}/${n} pins set`, COLORS.dangerText);
    else this.setStatus(`${done}/${n} pins set`, done === n ? COLORS.goldText : COLORS.text);
  }

  private drawDynamic() {
    const g = this.dyn;
    if (!g || !g.scene) return;
    const { x0, x1, shear, plugH, housH, pinW, amp, keyway } = this.geo;
    const ci = this.cur;
    g.clear();
    const lw = Math.max(1, u(1.2));
    const pulse = 0.5 + 0.5 * Math.sin(this.t * 6);
    const curAligned = ci >= 0 && Math.abs(this.pins[ci].off) < TOL[this.difficulty];

    // the shear line (glows when the current gap is on it)
    g.fillStyle(COLORS.gold, curAligned ? 0.35 : 0.1).fillRect(x0, shear - u(3), x1 - x0, u(6));
    g.lineStyle(Math.max(1.5, u(2)), COLORS.gold, curAligned ? 1 : 0.55).lineBetween(x0 - u(10), shear, x1 + u(10), shear);
    if (this.open > 0) g.fillStyle(COLORS.light, 0.25 * this.open).fillRect(x0, shear, x1 - x0, plugH);

    this.pins.forEach((p, i) => {
      const cx = this.pinX(i) + (i === ci && this.slip > 0 ? Math.sin(this.slip * 90) * u(2) : 0);
      const gap = shear + p.off * amp;
      const kTop = gap + u(1.5);
      const kLen = p.key * plugH;
      const dLen = p.drv * plugH;
      const dTop = gap - u(1.5) - dLen;
      const chamberTop = shear - housH + plugH * 0.08;
      // current chamber outline
      if (i === ci) {
        g.lineStyle(Math.max(1, u(1.5)), COLORS.gold, 0.35 + 0.35 * pulse).strokeRect(cx - pinW * 0.68, chamberTop, pinW * 1.36, keyway - chamberTop);
      }
      // spring
      const springBot = dTop;
      const coils = 6;
      g.lineStyle(Math.max(1, u(1.6)), 0x7d828c, 0.9);
      g.beginPath();
      g.moveTo(cx, chamberTop);
      for (let k = 1; k <= coils * 2; k++) {
        const yy = chamberTop + ((springBot - chamberTop) * k) / (coils * 2);
        g.lineTo(cx + (k % 2 ? 1 : -1) * pinW * 0.38, yy);
      }
      g.lineTo(cx, springBot);
      g.strokePath();
      // driver pin (steel)
      g.fillStyle(0x9aa1ab, 1).fillRoundedRect(cx - pinW / 2, dTop, pinW, dLen, u(2));
      g.fillStyle(0xffffff, 0.22).fillRect(cx - pinW / 2 + u(2), dTop + u(2), pinW * 0.22, dLen - u(4));
      g.lineStyle(lw, 0x2b2f36, 1).strokeRoundedRect(cx - pinW / 2, dTop, pinW, dLen, u(2));
      // key pin (brass, pointed tip)
      const tip = pinW * 0.45;
      g.fillStyle(p.set ? 0xd9a84a : 0xb8893c, 1).fillRect(cx - pinW / 2, kTop, pinW, kLen - tip);
      g.fillTriangle(cx - pinW / 2, kTop + kLen - tip, cx + pinW / 2, kTop + kLen - tip, cx, kTop + kLen);
      g.fillStyle(0xffffff, 0.2).fillRect(cx - pinW / 2 + u(2), kTop + u(2), pinW * 0.22, kLen - tip - u(3));
      g.lineStyle(lw, 0x3b2a10, 1).strokeRect(cx - pinW / 2, kTop, pinW, kLen - tip);
      // gap spark when on the line / just set
      if ((i === ci && curAligned) || p.flash > 0) {
        const a = p.flash > 0 ? p.flash : 0.9;
        g.fillStyle(COLORS.light, 0.35 * a).fillCircle(cx, gap, pinW * 0.9);
        g.fillStyle(0xffffff, 0.9 * a).fillRect(cx - pinW * 0.75, gap - u(1), pinW * 1.5, u(2));
      }
      if (p.set) g.fillStyle(COLORS.gold, 0.9).fillCircle(cx, shear - housH - u(8), u(3.5));
      else g.lineStyle(Math.max(1, u(1.2)), COLORS.gold, 0.45).strokeCircle(cx, shear - housH - u(8), u(3.5));
    });

    // tension wrench at the keyway mouth, pick lifting the current pin
    const ky = keyway + plugH * 0.1;
    g.lineStyle(Math.max(2, u(4)), 0x6c717a, 1);
    g.lineBetween(x0 - u(20), ky + plugH * 0.06, x0 + u(10), ky + plugH * 0.06);
    g.lineBetween(x0 - u(20), ky + plugH * 0.06, x0 - u(20), ky + plugH * 0.26 + this.open * u(8));
    if (ci >= 0) {
      const p = this.pins[ci];
      const cx = this.pinX(ci);
      const tipY = shear + p.off * amp + p.key * plugH + u(1);
      const shaftY = Math.max(tipY + u(4), ky);
      g.lineStyle(Math.max(2, u(3)), 0xc7ccd4, 1);
      g.beginPath();
      g.moveTo(x0 - u(30), ky - u(2));
      g.lineTo(cx - pinW * 0.9, shaftY);
      g.lineTo(cx, tipY);
      g.strokePath();
    }
  }

  /** For automated tests. */
  testInfo() {
    const ci = this.cur;
    return {
      n: this.pins.length,
      set: this.pins.filter((p) => p.set).length,
      cur: ci,
      aligned: ci >= 0 && Math.abs(this.pins[ci].off) < TOL[this.difficulty] * 0.8,
      // seconds until the current gap next crosses the line
      nextIn: ci < 0 ? -1 : (() => {
        const p = this.pins[ci];
        const now = this.t + (performance.now() - this.frameAt) / 1000;
        const arg = (Math.PI * 2 * now) / p.period + p.phase;
        return ((Math.PI - (((arg % Math.PI) + Math.PI) % Math.PI)) * p.period) / (Math.PI * 2);
      })(),
      finished: this.finished,
      tap: this.cssPoint(this.play.x + this.play.w / 2, this.play.y + this.play.h * 0.9),
    };
  }
}
