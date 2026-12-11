import Phaser from 'phaser';
import MinigameBase from './MinigameBase';
import { COLORS, txt } from '../../game/ui';
import { u } from '../../game/view';
import { sfx } from '../../game/audio';
import { haptic } from '../../game/minigames';

// Wire ends as bits: N=1, E=2, S=4, W=8. Rotating a tile clockwise shifts each end one bit left.
const N_ = 1;
const E_ = 2;
const S_ = 4;
const W_ = 8;
const DIRS = [N_, E_, S_, W_];
const DX: Record<number, number> = { [N_]: 0, [E_]: 1, [S_]: 0, [W_]: -1 };
const DY: Record<number, number> = { [N_]: -1, [E_]: 0, [S_]: 1, [W_]: 0 };
const OPP: Record<number, number> = { [N_]: S_, [E_]: W_, [S_]: N_, [W_]: E_ };
const rotMask = (m: number, r: number) => {
  let x = m;
  for (let i = 0; i < ((r % 4) + 4) % 4; i++) x = ((x << 1) | (x >> 3)) & 15;
  return x;
};

const SIZE = [0, 4, 5, 6];
const TIME = [0, 60, 50, 40];

interface Tile {
  base: number; // wire ends in the solved orientation
  rot: number; // current clockwise quarter turns
  path: boolean; // part of the generated solution
  spin: number; // displayed rotation (degrees), animates toward rot*90
}

/** Build a solvable board: carve a power→output path first, fill the rest, then scramble. */
export function makePanel(n: number, seed: number) {
  const rnd = new Phaser.Math.RandomDataGenerator([String(seed)]);
  const inRow = rnd.between(0, n - 1);
  const outRow = rnd.between(0, n - 1);
  const minL = n + 1;
  const maxL = n + 2 + Math.round(n * 0.6);
  let best: [number, number][] | null = null;
  for (let attempt = 0; attempt < 400; attempt++) {
    const seen = new Set<number>();
    const path: [number, number][] = [];
    const dfs = (x: number, y: number): boolean => {
      seen.add(y * n + x);
      path.push([x, y]);
      if (x === n - 1 && y === outRow) return true;
      if (path.length > maxL + 4) {
        path.pop();
        return false;
      }
      // weighted shuffle: lean towards the output
      const opts = DIRS.map((d) => ({ d, k: rnd.frac() * (d === E_ ? 3 : d === W_ ? 0.6 : 1.6) })).sort((a, b) => b.k - a.k);
      for (const { d } of opts) {
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n || seen.has(ny * n + nx)) continue;
        if (dfs(nx, ny)) return true;
      }
      path.pop();
      return false;
    };
    if (!dfs(0, inRow)) continue;
    if (!best || Math.abs(path.length - (minL + maxL) / 2) < Math.abs(best.length - (minL + maxL) / 2)) best = path.slice();
    if (path.length >= minL && path.length <= maxL) break;
  }
  const path = best!;
  const tiles: Tile[] = [];
  for (let i = 0; i < n * n; i++) {
    // filler: straights, corners and tees
    const r = rnd.frac();
    const base = r < 0.34 ? N_ | S_ : r < 0.74 ? N_ | E_ : N_ | E_ | S_;
    tiles.push({ base: rotMask(base, rnd.between(0, 3)), rot: 0, path: false, spin: 0 });
  }
  const dirTo = (a: [number, number], b: [number, number]) => DIRS.find((d) => a[0] + DX[d] === b[0] && a[1] + DY[d] === b[1])!;
  path.forEach((c, i) => {
    const inD = i === 0 ? W_ : OPP[dirTo(path[i - 1], c)];
    const outD = i === path.length - 1 ? E_ : dirTo(c, path[i + 1]);
    let m = inD | outD;
    // now and then a tee with a dead end, so the route isn't obvious at a glance
    if (rnd.frac() < 0.22) {
      const spare = DIRS.filter((d) => !(m & d));
      m |= spare[rnd.between(0, spare.length - 1)];
    }
    tiles[c[1] * n + c[0]] = { base: m, rot: 0, path: true, spin: 0 };
  });
  const board = { n, inRow, outRow, tiles };
  // scramble; path tiles always start wrong
  for (let tries = 0; tries < 50; tries++) {
    for (const t of tiles) {
      if (!t.path) t.rot = rnd.between(0, 3);
      else {
        const straight = t.base === (N_ | S_) || t.base === (E_ | W_);
        t.rot = straight ? (rnd.frac() < 0.5 ? 1 : 3) : rnd.between(1, 3);
      }
      t.spin = t.rot * 90;
    }
    if (!powered(board).won) break;
  }
  return board;
}

type Board = ReturnType<typeof makePanel>;

/** Flood power from the input terminal through matching wire ends. */
export function powered(b: Board) {
  const { n, tiles, inRow, outRow } = b;
  const on = new Set<number>();
  const start = inRow * n;
  const m0 = rotMask(tiles[start].base, tiles[start].rot);
  if (m0 & W_) {
    const q = [start];
    on.add(start);
    while (q.length) {
      const i = q.pop()!;
      const x = i % n;
      const y = Math.floor(i / n);
      const m = rotMask(tiles[i].base, tiles[i].rot);
      for (const d of DIRS) {
        if (!(m & d)) continue;
        const nx = x + DX[d];
        const ny = y + DY[d];
        if (nx < 0 || ny < 0 || nx >= n || ny >= n) continue;
        const j = ny * n + nx;
        if (on.has(j) || !(rotMask(tiles[j].base, tiles[j].rot) & OPP[d])) continue;
        on.add(j);
        q.push(j);
      }
    }
  }
  const end = outRow * n + n - 1;
  return { on, won: on.has(end) && !!(rotMask(tiles[end].base, tiles[end].rot) & E_) };
}

/**
 * Alarm panel: rotate wire tiles (tap) to run power from the terminal on the left to the
 * output on the right before the timer runs out.
 */
export default class PanelScene extends MinigameBase {
  protected readonly heading = 'Kill the Alarm';
  private board!: Board;
  private timeLeft = 60;
  private on = new Set<number>();
  private cursor = { x: 0, y: 0, shown: false };
  private lastWhole = 99;
  private won = false;
  private wires: Phaser.GameObjects.Graphics[] = [];
  private cursorG!: Phaser.GameObjects.Graphics;
  private timerG!: Phaser.GameObjects.Graphics;
  private timerT!: Phaser.GameObjects.Text;
  private termG!: Phaser.GameObjects.Graphics;
  private geo = { gx: 0, gy: 0, ts: 0, tm: { lx: 0, ly: 0, tx: 0, ty: 0, bx: 0, by: 0, bw: 0 } };

  constructor() {
    super('mg-panel');
  }

  protected instruction() {
    return 'Tap tiles to turn them. Run power from POWER to OUT before time runs out.';
  }

  protected resetState(seed: number) {
    const n = SIZE[this.difficulty];
    this.board = makePanel(n, seed);
    this.timeLeft = TIME[this.difficulty];
    this.on = powered(this.board).on;
    this.cursor = { x: 0, y: this.board.inRow, shown: false };
    this.lastWhole = 99;
    this.won = false;
  }

  protected buildGame() {
    const { x, y, w, h } = this.play;
    const n = this.board.n;
    const wide = w > h * 1.45;
    const side = u(50); // terminals + labels either side of the grid
    const barH = wide ? 0 : u(30);
    const colW = wide ? u(130) : 0; // timer column (landscape)
    const ts = Math.floor(Math.min((w - 2 * side - colW) / n, (h - barH - (wide ? u(12) : u(10))) / n, u(84)));
    const gw = ts * n;
    const gx = x + (w - colW - gw) / 2;
    const gy = y + (wide ? u(6) : barH + u(10)) + (h - barH - (wide ? u(12) : u(10)) - gw) / 2;
    // timer: a bar over the grid (portrait) or a column to the right of it (landscape)
    const tm = wide
      ? { lx: gx + gw + side + u(8), ly: gy + gw / 2 - u(30), tx: gx + gw + side + u(8) + u(110), ty: gy + gw / 2 - u(30), bx: gx + gw + side + u(8), by: gy + gw / 2 + u(4), bw: u(110) }
      : { lx: gx, ly: gy - u(19), tx: gx + gw, ty: gy - u(19), bx: gx + u(56), by: gy - u(19) - u(4), bw: gw - u(56) - u(50) };
    this.geo = { gx, gy, ts, tm };
    // backplate
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.5).fillRoundedRect(gx - u(8), gy - u(8) + u(4), gw + u(16), gw + u(16), u(10));
    g.fillStyle(0x121418, 1).fillRoundedRect(gx - u(8), gy - u(8), gw + u(16), gw + u(16), u(10));
    g.lineStyle(Math.max(1, u(1.2)), COLORS.brass, 0.35).strokeRoundedRect(gx - u(8), gy - u(8), gw + u(16), gw + u(16), u(10));
    for (let i = 0; i < n * n; i++) {
      const tx = gx + (i % n) * ts;
      const ty = gy + Math.floor(i / n) * ts;
      g.fillStyle(0x1b1e24, 1).fillRoundedRect(tx + u(2), ty + u(2), ts - u(4), ts - u(4), u(5));
      g.fillStyle(0xffffff, 0.03).fillRect(tx + u(3), ty + u(3), ts - u(6), (ts - u(6)) * 0.35);
      // rivets
      g.fillStyle(0x3a3d45, 1);
      for (const [rx, ry] of [
        [0.14, 0.14],
        [0.86, 0.14],
        [0.14, 0.86],
        [0.86, 0.86],
      ])
        g.fillCircle(tx + rx * ts, ty + ry * ts, Math.max(1, u(1.6)));
    }
    this.termG = this.add.graphics();
    this.wires = this.board.tiles.map((t, i) => {
      const wg = this.add.graphics({ x: gx + (i % n) * ts + ts / 2, y: gy + Math.floor(i / n) * ts + ts / 2 });
      wg.setAngle(t.spin);
      return wg;
    });
    this.cursorG = this.add.graphics();
    this.timerG = this.add.graphics();
    this.timerT = txt(this, tm.tx, tm.ty, '', wide ? 24 : 17, COLORS.text, { bold: true }).setOrigin(1, 0.5);
    txt(this, tm.lx, tm.ly, 'ALARM', 13, COLORS.dim, { bold: true, spacing: 2.5 }).setOrigin(0, 0.5);
    const tw = Math.min(ts * 0.55, u(30));
    txt(this, gx - tw - u(5), gy + this.board.inRow * ts + ts / 2 - u(16), 'POWER', 11, COLORS.goldText, { bold: true, spacing: 1 }).setOrigin(0.5, 1);
    txt(this, gx + gw + tw + u(5), gy + this.board.outRow * ts + ts / 2 - u(28), 'OUT', 11, COLORS.dim, { bold: true, spacing: 1 }).setOrigin(0.5, 1);
    this.redrawWires();
    this.drawTimer();
    this.drawCursor();
    this.setStatus('Connect the circuit', COLORS.text);
  }

  private redrawWires() {
    const { ts } = this.geo;
    const n = this.board.n;
    this.board.tiles.forEach((t, i) => {
      const g = this.wires[i];
      if (!g?.scene) return;
      const lit = this.on.has(i);
      g.clear();
      const half = ts / 2 - u(2);
      const lw = Math.max(3, ts * 0.17);
      const col = lit ? COLORS.light : 0x6d6150;
      if (lit) g.fillStyle(COLORS.gold, 0.1).fillRoundedRect(-half, -half, half * 2, half * 2, u(5));
      g.lineStyle(lw + Math.max(2, u(2)), 0x0a0a0c, 1);
      for (const d of DIRS) if (t.base & d) g.lineBetween(0, 0, DX[d] * half, DY[d] * half);
      g.lineStyle(lw, col, 1);
      for (const d of DIRS) if (t.base & d) g.lineBetween(0, 0, DX[d] * half, DY[d] * half);
      g.fillStyle(col, 1).fillCircle(0, 0, lw * 0.75);
      g.fillStyle(lit ? 0xffffff : 0x000000, lit ? 0.7 : 0.35).fillCircle(0, 0, lw * 0.32);
    });
    // terminals
    const { gx, gy } = this.geo;
    const tg = this.termG;
    tg.clear();
    const inY = gy + this.board.inRow * ts + ts / 2;
    const outY = gy + this.board.outRow * ts + ts / 2;
    const tw = Math.min(ts * 0.55, u(30));
    const lw = Math.max(3, ts * 0.17);
    const won = powered(this.board).won;
    tg.lineStyle(lw, COLORS.light, 1).lineBetween(gx - tw, inY, gx + u(2), inY);
    tg.fillStyle(COLORS.gold, 1).fillRoundedRect(gx - tw - u(12), inY - u(12), u(14), u(24), u(3));
    tg.fillStyle(COLORS.gold, 0.22).fillCircle(gx - tw - u(5), inY, u(15));
    const ex = gx + n * ts;
    tg.lineStyle(lw, won ? COLORS.light : 0x6d6150, 1).lineBetween(ex - u(2), outY, ex + tw, outY);
    tg.fillStyle(won ? COLORS.gold : 0x3b3f48, 1).fillRoundedRect(ex + tw - u(2), outY - u(12), u(14), u(24), u(3));
    tg.lineStyle(Math.max(1, u(1.2)), won ? COLORS.gold : COLORS.danger, 0.9).strokeCircle(ex + tw + u(5), outY - u(22), u(4));
    tg.fillStyle(won ? COLORS.echo : COLORS.danger, 0.9).fillCircle(ex + tw + u(5), outY - u(22), u(2.5));
  }

  private drawTimer() {
    const g = this.timerG;
    if (!g?.scene) return;
    const { bx, bw, by } = this.geo.tm;
    const total = TIME[this.difficulty];
    const f = Math.max(0, this.timeLeft / total);
    const bh = u(8);
    const col = this.timeLeft <= 10 ? COLORS.danger : this.timeLeft <= 20 ? 0xf2a65a : COLORS.gold;
    g.clear();
    g.fillStyle(0x07080b, 1).fillRoundedRect(bx, by, bw, bh, bh / 2);
    if (f > 0) g.fillStyle(col, 1).fillRoundedRect(bx, by, Math.max(bh, bw * f), bh, bh / 2);
    const s = Math.ceil(this.timeLeft);
    this.timerT.setText(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`).setColor(this.timeLeft <= 10 ? COLORS.dangerText : COLORS.text);
  }

  private drawCursor() {
    const g = this.cursorG;
    if (!g?.scene) return;
    g.clear();
    if (!this.cursor.shown) return;
    const { gx, gy, ts } = this.geo;
    g.lineStyle(Math.max(2, u(2.5)), COLORS.echo, 0.9).strokeRoundedRect(gx + this.cursor.x * ts + u(1), gy + this.cursor.y * ts + u(1), ts - u(2), ts - u(2), u(6));
  }

  protected tick(dt: number) {
    if (this.won) return;
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    const whole = Math.ceil(this.timeLeft);
    if (whole !== this.lastWhole) {
      if (whole <= 5 && whole > 0) {
        sfx('tick', { volume: 0.6 });
        haptic('light');
      }
      this.lastWhole = whole;
    }
    this.drawTimer();
    if (this.timeLeft <= 0) {
      sfx('alert');
      this.cameras.main.shake(240, 0.006);
      this.setStatus('Out of time', COLORS.dangerText);
      this.finish(false, 'ALARM TRIPPED');
    }
  }

  protected onTapDown(p: Phaser.Input.Pointer) {
    if (this.won) return;
    const { gx, gy, ts } = this.geo;
    const n = this.board.n;
    const cx = Math.floor((p.x - gx) / ts);
    const cy = Math.floor((p.y - gy) / ts);
    if (cx < 0 || cy < 0 || cx >= n || cy >= n) return;
    this.cursor = { x: cx, y: cy, shown: false };
    this.drawCursor();
    this.rotate(cx, cy, 1);
  }

  protected onKey(e: KeyboardEvent) {
    if (this.won) return;
    const n = this.board.n;
    const c = this.cursor;
    const mv = (dx: number, dy: number) => {
      c.x = Phaser.Math.Clamp(c.x + dx, 0, n - 1);
      c.y = Phaser.Math.Clamp(c.y + dy, 0, n - 1);
      c.shown = true;
      this.drawCursor();
    };
    if (e.key === 'ArrowLeft' || e.key === 'a') mv(-1, 0);
    else if (e.key === 'ArrowRight' || e.key === 'd') mv(1, 0);
    else if (e.key === 'ArrowUp' || e.key === 'w') mv(0, -1);
    else if (e.key === 'ArrowDown' || e.key === 's') mv(0, 1);
    else if (e.key === ' ' || e.key === 'Enter') {
      c.shown = true;
      this.drawCursor();
      this.rotate(c.x, c.y, e.shiftKey ? -1 : 1);
    } else if (e.key === 'q' || e.key === 'z') this.rotate(c.x, c.y, -1);
  }

  private rotate(x: number, y: number, dir: 1 | -1) {
    const i = y * this.board.n + x;
    const t = this.board.tiles[i];
    t.rot = (t.rot + dir + 4) % 4;
    t.spin += dir * 90;
    const g = this.wires[i];
    this.tweens.killTweensOf(g);
    this.tweens.add({ targets: g, angle: t.spin, duration: 110, ease: 'Cubic.easeOut' });
    sfx('click', { vary: 140, volume: 0.8 });
    haptic('light', 30);
    const prev = this.on.size;
    const res = powered(this.board);
    this.on = res.on;
    this.redrawWires();
    if (res.on.size > prev) sfx('plate', { volume: 0.25, vary: 100 });
    if (res.won) {
      sfx('power-on');
      this.setStatus('Circuit closed', COLORS.goldText);
      this.won = true; // no more taps while the banner comes up
      this.time.delayedCall(150, () => this.finish(true, 'ALARM DOWN'));
    }
  }

  /** For automated tests: where to tap and how many clockwise taps each tile needs. */
  testInfo() {
    const { gx, gy, ts } = this.geo;
    const n = this.board.n;
    return {
      n,
      timeLeft: this.timeLeft,
      finished: this.finished,
      taps: this.board.tiles
        .map((t, i) => {
          const straight = t.base === (N_ | S_) || t.base === (E_ | W_);
          const need = !t.path ? 0 : straight ? Math.min((4 - t.rot) % 4, (6 - t.rot) % 4) : (4 - t.rot) % 4;
          return { need, ...this.cssPoint(gx + (i % n) * ts + ts / 2, gy + Math.floor(i / n) * ts + ts / 2) };
        })
        .filter((t) => t.need > 0),
    };
  }

  /** For automated tests: shorten the clock. */
  testSetTime(s: number) {
    this.timeLeft = s;
  }
}
