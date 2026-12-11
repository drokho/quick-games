import Phaser from 'phaser';
import MinigameBase from './MinigameBase';
import { COLORS, makeButton, txt, FONT, type Button } from '../../game/ui';
import { u } from '../../game/view';
import { sfx } from '../../game/audio';
import { haptic } from '../../game/minigames';

const N = 40; // numbers on each dial
const STEP = (Math.PI * 2) / N;
const DIALS = [0, 2, 2, 3]; // difficulty 3: echo of an echo
const RANGE = [0, 10, 8, 6]; // how far from the number you can start to "hear" it
const TOL = [0, 1, 0, 0]; // how close counts as "on" the number
const HOLD = [0, 0.6, 0.8, 1.0]; // seconds every dial must sit on its number together
const LOOP = [0, 12, 11, 10]; // seconds the watch holds (one attempt)
const TRIES = [0, 5, 4, 3]; // final attempts before the bolts jam
const GRIP = [false, true, false, false]; // difficulty 1: an echo keeps its last grip until the watch runs out
const RW = 0.8; // rewind animation, seconds
const WORDS = ['one', 'two', 'three'];

const circ = (a: number, b: number) => {
  const d = Math.abs((((a - b) % N) + N) % N);
  return Math.min(d, N - d);
};
const wrapPi = (a: number) => Phaser.Math.Angle.Wrap(a);

/** One recorded sample of a hand on a dial: loop time, dial angle, number under the marker. */
interface Rec {
  t: number;
  a: number;
  v: number;
}

interface DialView {
  c: Phaser.GameObjects.Container;
  face: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  rim: Phaser.GameObjects.Graphics;
  finger: Phaser.GameObjects.Graphics;
  readout: Phaser.GameObjects.Text;
  lamp: Phaser.GameObjects.Graphics;
  tag: Phaser.GameObjects.Text;
}

/**
 * Dual-custody safe: two (or three) spring-loaded dials must all sit on their numbers at the same
 * moment, so one pair of hands can't open it. Work dial one, then wind the watch back: your echo
 * replays exactly what your hand did on dial one while you work dial two. Time it so you land on
 * dial two's number while the echo is resting on dial one's. Difficulty 3 adds a third dial and a
 * second rewind (an echo of an echo). Run out of time on the last dial and the watch winds back
 * for another try; run out of tries and the bolts jam.
 */
export default class EchoSafeScene extends MinigameBase {
  protected readonly heading = 'Dual Custody';
  private n = 2;
  private targets: number[] = [];
  private attempt = 0; // which dial your own hand is on (earlier dials belong to echoes)
  private recs: Rec[][] = []; // one recording per echo
  private recEnd: number[] = [];
  private cur: Rec[] = [];
  private clock = 0; // seconds into the current loop
  private running = false;
  private angle = 0; // live dial angle (clockwise +)
  private value = 0;
  private t = 0;
  private meter = 0;
  private lastTick = 0;
  private lastEchoV: number[] = [];
  private holdT = 0;
  private tries = 0;
  private rewindT = 0; // >0 while the watch winds back
  private rewindFrom: number[] = [];
  private flash = ''; // short message after a timeout
  private letGo = false; // an echo has let go of its dial this loop
  private dragging = false;
  private lastPA = 0;
  private views: DialView[] = [];
  private lay: { x: number; y: number; s: number }[] = [];
  private R = 100; // radius dials are drawn at (containers scale it)
  private dialY = 0;
  private dialBox = { x: 0, w: 0 };
  private phase!: Phaser.GameObjects.Text;
  private tl!: Phaser.GameObjects.Graphics;
  private tlLabels: Phaser.GameObjects.Text[] = [];
  private meterG!: Phaser.GameObjects.Graphics;
  private veil!: Phaser.GameObjects.Rectangle;
  private rewindBtn!: Button;
  private resetBtn!: Button;
  private leftBtn!: Button;
  private rightBtn!: Button;
  private geo = { tlX: 0, tlY: 0, tlW: 0, rowH: 0, mX: 0, mY: 0, fs: 0 };

  constructor() {
    super('mg-echosafe');
  }

  protected instruction() {
    return 'Every dial on its number at once. One hand per dial: borrow your echo.';
  }

  protected resetState(seed: number) {
    const rnd = new Phaser.Math.RandomDataGenerator([String(seed)]);
    this.n = DIALS[this.difficulty];
    this.targets = [];
    while (this.targets.length < this.n) {
      const v = rnd.between(0, N - 1);
      if (circ(v, 0) < 7 || this.targets.some((o) => circ(o, v) < 6)) continue;
      this.targets.push(v);
    }
    this.tries = TRIES[this.difficulty];
    this.attempt = 0;
    this.recs = [];
    this.recEnd = [];
    this.rewindT = 0;
    this.flash = '';
    this.t = 0;
    this.startAttempt(false);
  }

  private startAttempt(run: boolean) {
    this.cur = [];
    this.clock = 0;
    this.running = run;
    this.angle = 0;
    this.value = 0;
    this.meter = 0;
    this.holdT = 0;
    this.dragging = false;
    this.lastEchoV = this.recs.map(() => 0);
    this.letGo = false;
  }

  private get final() {
    return this.attempt === this.n - 1;
  }

  // ------------------------------------------------------------------ dial state

  /** Where echo `k`'s hand has dial k at loop time `t` (after its recording ends it lets go). */
  private echoAt(k: number, t: number): { a: number; v: number; held: boolean } {
    const r = this.recs[k];
    const end = this.recEnd[k];
    if (t > end && !GRIP[this.difficulty]) {
      // let go: the spring pulls the dial home
      const last = r.length ? r[r.length - 1].a : 0;
      const f = Math.max(0, 1 - (t - end) / 0.35);
      return { a: last * f * f, v: 0, held: false };
    }
    let lo = 0;
    let hi = r.length - 1;
    let idx = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (r[m].t <= t) {
        idx = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    return idx < 0 ? { a: 0, v: 0, held: true } : { a: r[idx].a, v: r[idx].v, held: true };
  }

  /** Displayed angle + number of every dial right now. */
  private dialStates() {
    const out: { a: number; v: number; who: 'echo' | 'you' | 'idle'; held: boolean }[] = [];
    for (let i = 0; i < this.n; i++) {
      if (this.rewindT > 0) {
        const f = this.rewindT / RW;
        out.push({ a: (this.rewindFrom[i] ?? 0) * f * f, v: 0, who: i < this.attempt ? 'echo' : i === this.attempt ? 'you' : 'idle', held: false });
      } else if (i < this.attempt) {
        const e = this.echoAt(i, this.clock);
        out.push({ a: e.a, v: e.v, who: 'echo', held: e.held });
      } else if (i === this.attempt) out.push({ a: this.angle, v: this.value, who: 'you', held: true });
      else out.push({ a: 0, v: 0, who: 'idle', held: false });
    }
    return out;
  }

  private onNum(i: number, v: number) {
    return circ(v, this.targets[i]) <= TOL[this.difficulty];
  }

  private strength(v: number) {
    return Math.max(0, 1 - circ(v, this.targets[this.attempt]) / RANGE[this.difficulty]);
  }

  // ------------------------------------------------------------------ layout

  protected buildGame() {
    const { x, y, w, h } = this.play;
    const n = this.n;
    this.views = [];
    this.tlLabels = [];
    // landscape: dials on the left, words + watch + controls on the right; portrait: stacked
    const wide = w > h * 1.3;
    const rowH = u(n === 3 ? 13 : 15);
    const tlH = n * rowH + u(8);
    const meterH = u(26);
    const btnH = u(50);
    const sideW = wide ? Math.min(u(330), w * 0.46) : w;
    const sx = wide ? x + w - sideW : x; // side column (or full width)
    const phaseH = u(wide ? 64 : 42);
    const dialX = x;
    const dialW = wide ? w - sideW - u(16) : w;
    const dialTop = wide ? y : y + phaseH + u(8);
    const ctrlTop = y + h - btnH - u(12) - tlH - u(10) - meterH - u(8);
    const dialBot = wide ? y + h : ctrlTop;
    const dialH = Math.max(u(80), dialBot - dialTop);
    // active dial at full size, the others a little smaller
    const k = n === 3 ? 0.62 : 0.78;
    const sumR = 1 + (n - 1) * k;
    const gap = u(12);
    const extraV = u(48); // marker above + tag/lamp below
    this.R = Math.max(u(34), Math.min((dialW - gap * (n - 1)) / (2.24 * sumR), (dialH - extraV) / 2.24, u(150)));
    this.dialY = dialTop + u(16) + (dialH - extraV) / 2 + u(2);
    this.dialBox = { x: dialX, w: dialW };

    const phaseY = wide ? Math.max(y, ctrlTop - phaseH - u(6)) : y;
    this.phase = txt(this, sx + sideW / 2, phaseY + phaseH / 2, '', 16, COLORS.goldText, { bold: true, align: 'center', wrap: sideW }).setOrigin(0.5);

    for (let i = 0; i < n; i++) this.views.push(this.makeDial());
    this.layoutDials(false);

    // listen meter + timeline
    const mY = ctrlTop + u(4);
    const tlY = ctrlTop + meterH + u(8) + u(10);
    this.geo = { tlX: sx + u(22), tlY, tlW: sideW - u(26), rowH, mX: sx + sideW / 2, mY, fs: 12 };
    this.meterG = this.add.graphics();
    txt(this, sx, mY + meterH / 2, 'LISTEN', 12, COLORS.dim, { bold: true, spacing: 2.5 }).setOrigin(0, 0.5);
    txt(this, sx + sideW, mY + meterH / 2, 'THE WATCH', 12, COLORS.echoText, { bold: true, spacing: 2.5 }).setOrigin(1, 0.5);
    this.tl = this.add.graphics();
    for (let i = 0; i < n; i++) this.tlLabels.push(txt(this, sx + u(8), tlY + i * rowH + rowH / 2, String(i + 1), 12, COLORS.dim, { bold: true }).setOrigin(0.5));

    // controls: nudge ◀  RESET  REWIND  ▶
    const by = y + h - btnH / 2;
    const bs = u(50);
    const inner = sideW - 2 * bs - 2 * u(10);
    const resetW = Math.min(u(110), inner * 0.4);
    const rewW = inner - resetW - u(10);
    this.leftBtn = makeButton(this, sx + bs / 2, by, bs, btnH, '', 'plain', () => this.nudge(-1), { icon: 'left', iconOnly: true, silent: true });
    this.rightBtn = makeButton(this, sx + sideW - bs / 2, by, bs, btnH, '', 'plain', () => this.nudge(1), { icon: 'right', iconOnly: true, silent: true });
    const rx = sx + bs + u(10);
    this.resetBtn = makeButton(this, rx + resetW / 2, by, resetW, btnH, 'RESET', 'ghost', () => this.reset(), { icon: 'undo', fontSize: u(16) });
    this.rewindBtn = makeButton(this, rx + resetW + u(10) + rewW / 2, by, rewW, btnH, 'REWIND', 'echo', () => this.rewind(), { icon: 'rewind', silent: true });

    // cyan wash while the watch winds back
    const c = this.card;
    this.veil = this.add.rectangle(c.x, c.y, c.w, c.h, COLORS.echo, 0).setOrigin(0).setBlendMode(Phaser.BlendModes.ADD);

    this.refresh();
    this.draw();
  }

  private makeDial(): DialView {
    const R = this.R;
    const c = this.add.container(0, 0);
    const glow = this.add.image(0, 0, 'glow').setTint(COLORS.light).setAlpha(0.16).setDisplaySize(R * 3, R * 3);
    const body = this.add.graphics();
    body.fillStyle(0x000000, 0.5).fillCircle(0, u(5), R * 1.1);
    body.fillStyle(0x15171c, 1).fillCircle(0, 0, R * 1.1);
    body.lineStyle(Math.max(1, u(2)), COLORS.brass, 0.4).strokeCircle(0, 0, R * 1.1);
    const rim = this.add.graphics();

    const face = this.add.container(0, 0);
    const g = this.add.graphics();
    g.fillStyle(0x23252b, 1).fillCircle(0, 0, R);
    g.fillStyle(0xffffff, 0.035).fillCircle(-R * 0.12, -R * 0.14, R * 0.88);
    g.lineStyle(Math.max(1, u(1.5)), 0x8c7a52, 0.8).strokeCircle(0, 0, R);
    for (let k = 0; k < N; k++) {
      const a = k * STEP - Math.PI / 2;
      const long = k % 10 === 0;
      const mid = k % 5 === 0;
      const r0 = R * (long ? 0.8 : mid ? 0.85 : 0.9);
      g.lineStyle(Math.max(1, u(long ? 2 : 1.2)), long ? 0xe8e2d4 : 0x9a937f, long ? 0.95 : 0.7);
      g.lineBetween(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * R * 0.97, Math.sin(a) * R * 0.97);
    }
    g.fillStyle(0x000000, 0.4).fillCircle(0, u(3), R * 0.38);
    g.fillStyle(0x2f3138, 1).fillCircle(0, 0, R * 0.37);
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      g.lineStyle(Math.max(1, u(1.4)), 0x0d0e11, 0.8).lineBetween(Math.cos(a) * R * 0.31, Math.sin(a) * R * 0.31, Math.cos(a) * R * 0.37, Math.sin(a) * R * 0.37);
    }
    g.fillStyle(0x191b20, 1).fillCircle(0, 0, R * 0.29);
    face.add(g);
    const fs = Math.max(u(11), R * 0.15);
    for (let k = 0; k < N; k += 5) {
      const a = k * STEP - Math.PI / 2;
      const long = k % 10 === 0;
      face.add(
        this.add
          .text(Math.cos(a) * R * 0.66, Math.sin(a) * R * 0.66, String(k), { fontFamily: FONT, fontSize: `${Math.round(long ? fs : fs * 0.78)}px`, color: long ? '#e8e2d4' : '#9a937f', fontStyle: '600' })
          .setOrigin(0.5)
          .setRotation(a + Math.PI / 2),
      );
    }
    // the echo's fingertip on the knob's grip (rotates with the dial)
    const finger = this.add.graphics();
    finger.fillStyle(COLORS.echo, 0.25).fillCircle(R * 0.33, -R * 0.33, R * 0.2);
    finger.fillStyle(COLORS.echo, 0.9).fillCircle(R * 0.33, -R * 0.33, R * 0.1);
    finger.lineStyle(Math.max(1, u(1.5)), 0xffffff, 0.7).strokeCircle(R * 0.33, -R * 0.33, R * 0.1);
    face.add(finger);

    const mk = this.add.graphics();
    const my = -R * 1.1 - u(2);
    mk.fillStyle(COLORS.gold, 1).fillTriangle(-u(9), my - u(12), u(9), my - u(12), 0, my + u(4));
    mk.lineStyle(Math.max(1, u(1)), 0x000000, 0.6).strokeTriangle(-u(9), my - u(12), u(9), my - u(12), 0, my + u(4));
    const readout = this.add
      .text(0, 0, '00', { fontFamily: FONT, fontSize: `${Math.round(Math.max(u(16), R * 0.24))}px`, color: COLORS.goldText, fontStyle: '700' })
      .setOrigin(0.5);
    const lamp = this.add.graphics();
    const tag = this.add
      .text(u(12), R * 1.1 + u(18), '', { fontFamily: FONT, fontSize: `${Math.round(Math.max(u(14), R * 0.17))}px`, color: COLORS.dim, fontStyle: '700' })
      .setOrigin(0.5)
      .setLetterSpacing(2);
    c.add([glow, body, rim, face, mk, readout, lamp, tag]);
    return { c, face, glow, rim, finger, readout, lamp, tag };
  }

  /** Place dials in a row, the one your hand is on at full size. */
  private layoutDials(animate: boolean) {
    const { x, w } = this.dialBox;
    const n = this.n;
    const k = n === 3 ? 0.62 : 0.78;
    const gap = u(12);
    const sizes = Array.from({ length: n }, (_, i) => (i === Math.min(this.attempt, n - 1) ? 1 : k));
    const total = sizes.reduce((s, v) => s + v * 2.24 * this.R, 0) + gap * (n - 1);
    let cx = x + (w - total) / 2;
    this.lay = sizes.map((s) => {
      const half = s * 1.12 * this.R;
      const p = { x: cx + half, y: this.dialY, s };
      cx += 2 * half + gap;
      return p;
    });
    this.views.forEach((v, i) => {
      const p = this.lay[i];
      if (animate) this.tweens.add({ targets: v.c, x: p.x, y: p.y, scale: p.s, duration: 380, ease: 'Cubic.easeInOut' });
      else v.c.setPosition(p.x, p.y).setScale(p.s);
    });
  }

  // ------------------------------------------------------------------ loop

  protected tick(dt: number) {
    this.t += dt;
    if (this.rewindT > 0) {
      this.rewindT = Math.max(0, this.rewindT - dt);
      if (this.rewindT === 0) {
        this.startAttempt(this.attempt > 0);
        this.refresh();
      }
      this.draw();
      return;
    }
    if (this.running) {
      this.clock += dt;
      // echoes: a faint click as their hand turns, a tick when they land on the number
      for (let k = 0; k < this.recs.length; k++) {
        const e = this.echoAt(k, this.clock);
        if (e.v !== this.lastEchoV[k]) {
          if (this.onNum(k, e.v) && e.held) sfx('tick', { volume: 0.25 });
          else if (this.t - this.lastTick > 0.05) sfx('dial-tick', { volume: 0.12, vary: 40 });
          this.lastEchoV[k] = e.v;
        }
      }
      const letGo = this.recs.some((_, k) => !this.echoAt(k, this.clock).held);
      if (letGo !== this.letGo) {
        this.letGo = letGo;
        if (letGo) sfx('dial-tick', { volume: 0.5, vary: 80 });
        this.refresh();
      }
      if (this.clock >= LOOP[this.difficulty]) {
        this.clock = LOOP[this.difficulty];
        this.timeUp();
        this.draw();
        return;
      }
      // the safe opens when every dial sits on its number together
      const st = this.dialStates();
      const all = st.every((d, i) => this.onNum(i, d.v));
      this.holdT = all ? this.holdT + dt : 0;
      if (all && this.holdT >= HOLD[this.difficulty]) {
        this.open();
        return;
      }
    }
    const s = this.strength(this.value);
    this.meter += (s - this.meter) * Math.min(1, dt * 12);
    this.draw();
  }

  private timeUp() {
    if (!this.final) {
      // the watch winds back on its own
      this.rewind();
      return;
    }
    this.tries--;
    if (this.tries <= 0) {
      this.running = false;
      sfx('alert', { volume: 0.6 });
      this.finish(false, 'BOLTS JAMMED');
      return;
    }
    haptic('warning');
    this.flash = 'Too late. Again — the echo plays the same.';
    this.beginRewind();
  }

  private open() {
    this.running = false;
    const st = this.dialStates();
    sfx('pin-set', { volume: 1 });
    sfx('safe-open', { delay: 0.25 });
    haptic('heavy');
    this.views.forEach((v, i) => {
      const r = st[i].a;
      this.tweens.add({ targets: v.face, rotation: r + Math.PI * 0.6, duration: 700, ease: 'Cubic.easeInOut' });
    });
    this.setStatus('Open', COLORS.goldText);
    this.time.delayedCall(250, () => this.finish(true, 'SAFE OPEN'));
  }

  /** REWIND: keep this attempt as an echo and take the next dial (or replay the last one). */
  private rewind() {
    if (this.finished || this.rewindT > 0) return;
    if (!this.final) {
      if (!this.running && !this.cur.length) {
        this.setPhase('Turn dial one first — the watch keeps what your hand does.', COLORS.dim);
        return;
      }
      const from = this.dialStates().map((d) => d.a);
      this.recs.push(this.cur);
      this.recEnd.push(this.clock);
      this.attempt++;
      this.angle = 0;
      this.value = 0;
      this.flash = '';
      this.beginRewind(from);
      this.layoutDials(true);
      return;
    }
    // last dial: wind back and try it again with the same echoes (costs a try)
    if (!this.running) return;
    this.tries--;
    if (this.tries <= 0) {
      this.running = false;
      this.finish(false, 'BOLTS JAMMED');
      return;
    }
    this.flash = '';
    this.beginRewind();
  }

  /** RESET: forget the echoes and start again from dial one. */
  private reset() {
    if (this.finished || this.rewindT > 0) return;
    if (this.attempt === 0 && !this.cur.length) return;
    if (this.final && this.running) {
      this.tries--;
      if (this.tries <= 0) {
        this.running = false;
        this.finish(false, 'BOLTS JAMMED');
        return;
      }
    }
    const from = this.dialStates().map((d) => d.a);
    this.recs = [];
    this.recEnd = [];
    this.attempt = 0;
    this.angle = 0;
    this.value = 0;
    this.cur = [];
    this.flash = '';
    sfx('undo', { vary: 60 });
    this.beginRewind(from);
    this.layoutDials(true);
  }

  /** Wind the watch back: every dial spins home from `from` (its angle when the loop ended). */
  private beginRewind(from = this.dialStates().map((d) => d.a)) {
    this.rewindFrom = from;
    this.running = false;
    this.rewindT = RW;
    this.holdT = 0;
    this.dragging = false;
    sfx('rewind');
    haptic('medium');
    const ec = Phaser.Display.Color.IntegerToRGB(COLORS.echo);
    this.cameras.main.flash(300, ec.r * 0.6, ec.g * 0.6, ec.b * 0.6);
    this.refresh();
  }

  // ------------------------------------------------------------------ input

  /** Turn the live dial by `da` radians (clockwise +). */
  private turn(da: number) {
    if (!da || this.finished || this.rewindT > 0) return;
    if (!this.running) {
      if (this.attempt > 0) return;
      this.running = true; // the first attempt's clock starts with your first touch
      this.clock = 0;
    }
    const prev = this.value;
    this.angle += da;
    const dir = da > 0 ? 1 : -1;
    const pos = -this.angle / STEP;
    const nearest = ((Math.round(pos) % N) + N) % N;
    const dist = Math.abs(wrapPi((pos - prev) * STEP)) / STEP;
    if (dist >= 0.62) {
      this.value = nearest;
      let best = 0;
      const steps = Math.min(N / 2, Math.round(dist));
      for (let k = 1; k <= steps; k++) best = Math.max(best, this.strength(prev - dir * k));
      const was = this.onNum(this.attempt, prev);
      const now = this.onNum(this.attempt, this.value);
      this.click(best, now && !was);
    }
    this.cur.push({ t: this.clock, a: this.angle, v: this.value });
    this.refresh();
  }

  private nudge(dir: number) {
    const v = (((this.value - dir) % N) + N) % N;
    const target = -v * STEP;
    this.turn(wrapPi(target - this.angle) || dir * STEP);
  }

  private click(s: number, landed: boolean) {
    if (this.t - this.lastTick < 0.03 && !landed) return;
    this.lastTick = this.t;
    sfx('dial-tick', { volume: 0.18 + 0.82 * s * s, vary: 30 });
    if (landed) {
      sfx('tick', { volume: 0.45 });
      haptic('medium', 40);
    } else if (s > 0.3) haptic('light', 70);
  }

  private get live() {
    return this.lay[Math.min(this.attempt, this.n - 1)];
  }

  protected onTapDown(p: Phaser.Input.Pointer) {
    this.dragging = true;
    this.lastPA = Math.atan2(p.y - this.live.y, p.x - this.live.x);
  }
  protected onTapMove(p: Phaser.Input.Pointer) {
    if (!this.dragging || !p.isDown) return;
    const { x, y } = this.live;
    const a = Math.atan2(p.y - y, p.x - x);
    const d = Math.hypot(p.x - x, p.y - y);
    const da = wrapPi(a - this.lastPA);
    this.lastPA = a;
    if (d < this.R * 0.15) return;
    this.turn(da);
  }
  protected onTapUp() {
    this.dragging = false;
  }
  protected onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'd' || e.key === 'D') this.nudge(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'a' || e.key === 'A') this.nudge(-1);
    else if (e.key === 'r' || e.key === 'R' || e.key === ' ' || e.key === 'Enter') this.rewind();
    else if (e.key === 'Backspace') this.reset();
  }

  // ------------------------------------------------------------------ drawing

  private setPhase(s: string, color: string) {
    this.phase?.setText(s).setColor(color);
  }

  /** Text and buttons for the current phase. */
  private refresh() {
    if (!this.phase?.scene) return;
    const n = this.n;
    const a = this.attempt;
    const onIt = this.onNum(a, this.value);
    const W = (i: number) => WORDS[i];
    if (this.rewindT > 0) this.setPhase('Winding back…', COLORS.echoText);
    else if (this.flash) this.setPhase(this.flash, COLORS.warnText);
    else if (this.letGo && this.final) this.setPhase('Your echo let go. RESET and hold dial one longer.', COLORS.warnText);
    else if (a === 0)
      this.setPhase(onIt ? (GRIP[this.difficulty] ? "That's it. Now REWIND." : 'Hold it there as long as you can, then REWIND.') : 'Find the first number, then wind back.', COLORS.goldText);
    else if (!this.final) this.setPhase(`Your echo works dial one. Find dial ${W(a)}, then wind back.`, COLORS.echoText);
    else if (n === 2) this.setPhase('Your echo holds dial one — open dial two while it does.', COLORS.echoText);
    else this.setPhase('Echoes hold one and two — open dial three while they do.', COLORS.echoText);

    const canRewind = this.rewindT <= 0 && (this.final ? this.running : this.running || this.cur.length > 0);
    this.rewindBtn.setLabel(this.final ? 'AGAIN' : 'REWIND').setEnabled(canRewind);
    this.resetBtn.setEnabled(this.rewindT <= 0 && (a > 0 || this.cur.length > 0));
    this.setStatus(this.final ? `Tries left: ${this.tries}` : `Dial ${a + 1} of ${n}${this.running ? '' : ' — turn it to start the watch'}`, this.final && this.tries <= 1 ? COLORS.warnText : COLORS.text);
  }

  /** Per-frame: dials, echo hands, lamps, meter and the watch timeline. */
  private draw() {
    if (!this.tl?.scene) return;
    const st = this.dialStates();
    const all = !this.finished && this.running && st.every((d, i) => this.onNum(i, d.v));
    const holdF = Math.min(1, this.holdT / HOLD[this.difficulty]);
    const R = this.R;
    this.views.forEach((v, i) => {
      const d = st[i];
      v.face.setRotation(d.a);
      v.readout.setText(String(d.v).padStart(2, '0'));
      const echo = d.who === 'echo';
      const on = this.onNum(i, d.v) && (this.running || this.finished);
      v.finger.setVisible(echo && (d.held || this.rewindT > 0));
      v.glow.setTint(echo ? COLORS.echo : COLORS.light).setAlpha(echo ? (d.held ? 0.3 : 0.12) : d.who === 'you' ? 0.18 : 0.06);
      v.readout.setColor(echo ? COLORS.echoText : d.who === 'idle' ? COLORS.dim : COLORS.goldText);
      v.rim.clear();
      if (echo) v.rim.lineStyle(Math.max(2, u(3)), COLORS.echo, d.held ? 0.85 : 0.3).strokeCircle(0, 0, R * 1.1 + u(3));
      else if (d.who === 'you') v.rim.lineStyle(Math.max(2, u(2.5)), COLORS.gold, 0.7).strokeCircle(0, 0, R * 1.1 + u(3));
      v.tag.setText(echo ? 'ECHO' : d.who === 'you' ? 'YOU' : '—').setColor(echo ? COLORS.echoText : d.who === 'you' ? COLORS.goldText : COLORS.dim);
      // lamp: lit when the dial sits on its number
      const lx = -u(30);
      const ly = R * 1.1 + u(18);
      const lr = u(7);
      const col = echo ? COLORS.echo : COLORS.gold;
      v.lamp.clear();
      if (on) v.lamp.fillStyle(col, 0.25).fillCircle(lx, ly, lr * 2);
      v.lamp.fillStyle(on ? col : 0x2a2c32, 1).fillCircle(lx, ly, lr);
      v.lamp.lineStyle(Math.max(1, u(1.2)), COLORS.brass, 0.8).strokeCircle(lx, ly, lr);
      if (all && holdF > 0) {
        v.lamp.lineStyle(Math.max(2, u(2.5)), COLORS.gold, 1);
        v.lamp.beginPath();
        v.lamp.arc(lx, ly, lr + u(4), -Math.PI / 2, -Math.PI / 2 + holdF * Math.PI * 2, false);
        v.lamp.strokePath();
      }
    });
    this.veil.setAlpha(this.rewindT > 0 ? 0.18 * Math.sin((this.rewindT / RW) * Math.PI) : 0);
    this.drawMeter();
    this.drawTimeline();
  }

  private drawMeter() {
    const g = this.meterG;
    g.clear();
    const { mX, mY } = this.geo;
    const m = this.rewindT > 0 ? 0 : this.meter;
    const col = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.ValueToColor(0x6b6455), Phaser.Display.Color.ValueToColor(COLORS.light), 100, Math.round(m * 100));
    const c = Phaser.Display.Color.GetColor(col.r, col.g, col.b);
    const bars = 10;
    const bw = u(7);
    const bgap = u(4);
    const x0 = mX - (bars * bw + (bars - 1) * bgap) / 2;
    const base = mY + u(22);
    for (let i = 0; i < bars; i++) {
      const on = m * bars > i + 0.15;
      const bh = u(5) + i * u(1.6);
      g.fillStyle(on ? c : 0x2b2a26, on ? 1 : 0.9).fillRect(x0 + i * (bw + bgap), base - bh, bw, bh);
    }
  }

  /** One track per dial: cyan where an echo sits on its number, gold where you do; the playhead is the watch. */
  private drawTimeline() {
    const g = this.tl;
    g.clear();
    const { tlX, tlY, tlW, rowH } = this.geo;
    const L = LOOP[this.difficulty];
    const X = (t: number) => tlX + (Math.max(0, Math.min(L, t)) / L) * tlW;
    g.fillStyle(0x07080b, 0.9).fillRoundedRect(tlX - u(4), tlY - u(4), tlW + u(8), this.n * rowH + u(8), u(6));
    g.lineStyle(Math.max(1, u(1)), COLORS.echo, 0.35).strokeRoundedRect(tlX - u(4), tlY - u(4), tlW + u(8), this.n * rowH + u(8), u(6));
    for (let i = 0; i < this.n; i++) {
      const ry = tlY + i * rowH;
      const bh = rowH * 0.56;
      const by = ry + (rowH - bh) / 2;
      g.fillStyle(0xffffff, 0.05).fillRect(tlX, by, tlW, bh);
      const recs = i < this.attempt ? this.recs[i] : i === this.attempt ? this.cur : null;
      const end = i < this.attempt ? this.recEnd[i] : this.clock;
      const col = i < this.attempt ? COLORS.echo : COLORS.gold;
      this.tlLabels[i]?.setColor(i < this.attempt ? COLORS.echoText : i === this.attempt ? COLORS.goldText : COLORS.dim);
      if (!recs || this.rewindT > 0 && i >= this.attempt) continue;
      // how long the hand stayed on the dial, then where it sat on the number
      g.fillStyle(col, 0.18).fillRect(tlX, by, X(end) - tlX, bh);
      let from = -1;
      for (const r of recs) {
        const on = this.onNum(i, r.v);
        if (on && from < 0) from = r.t;
        else if (!on && from >= 0) {
          g.fillStyle(col, 0.95).fillRect(X(from), by, Math.max(u(2), X(r.t) - X(from)), bh);
          from = -1;
        }
      }
      if (from >= 0) g.fillStyle(col, 0.95).fillRect(X(from), by, Math.max(u(2), X(end) - X(from)), bh);
    }
    // playhead (sweeps back during the rewind)
    const ph = this.rewindT > 0 ? X(this.clock * (this.rewindT / RW)) : X(this.clock);
    g.lineStyle(Math.max(2, u(2.5)), this.rewindT > 0 ? COLORS.echo : 0xffffff, 0.95).lineBetween(ph, tlY - u(6), ph, tlY + this.n * rowH + u(6));
  }

  /** For automated tests. */
  testInfo() {
    const st = this.dialStates();
    const live = this.live;
    const css = (x: number, y: number) => this.cssPoint(x, y);
    const btn = (b: Button) => css(b.x, b.y);
    return {
      n: this.n,
      attempt: this.attempt,
      targets: [...this.targets],
      values: st.map((d) => d.v),
      value: this.value,
      clock: this.clock,
      loop: LOOP[this.difficulty],
      running: this.running,
      rewinding: this.rewindT > 0,
      tries: this.tries,
      finished: this.finished,
      center: css(live.x, live.y),
      radius: (css(live.x + this.R * live.s, live.y).x - css(live.x, live.y).x),
      rewindBtn: btn(this.rewindBtn),
      resetBtn: btn(this.resetBtn),
      left: btn(this.leftBtn),
      right: btn(this.rightBtn),
    };
  }
}
