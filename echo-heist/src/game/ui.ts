import Phaser from 'phaser';
import { u, px } from './view';
import { sfx } from './audio';

export const FONT = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';
export const SERIF = '"Playfair Display", Georgia, "Times New Roman", serif';

/** Night-time painterly palette: ink blacks, brass/lamp light, cyan echo glow. */
export const COLORS = {
  bg: 0x07080c,
  panel: 0x0d0f15,
  panelEdge: 0x8c7a52,
  brass: 0xc9a45c,
  gold: 0xe9c46a,
  echo: 0x7fe3ee,
  danger: 0xe0563f,
  light: 0xffd98a,
  text: '#e8e2d4',
  dim: '#9a937f',
  goldText: '#e9c46a',
  echoText: '#8fe6f0',
  dangerText: '#f0745e',
  warnText: '#f2a65a',
};

export type Variant = 'plain' | 'primary' | 'echo' | 'danger' | 'ghost';
const V: Record<Variant, { fill: number; fillA: number; edge: number; edgeA: number; text: string }> = {
  plain: { fill: 0x141821, fillA: 0.92, edge: 0xc9a45c, edgeA: 0.45, text: '#e8e2d4' },
  primary: { fill: 0x7a5a20, fillA: 0.96, edge: 0xf0cf7a, edgeA: 0.9, text: '#fff6df' },
  echo: { fill: 0x0c2a30, fillA: 0.94, edge: 0x7fe3ee, edgeA: 0.85, text: '#c8f6fb' },
  danger: { fill: 0x2a1512, fillA: 0.92, edge: 0xe0563f, edgeA: 0.6, text: '#f3d2c8' },
  ghost: { fill: 0x000000, fillA: 0.25, edge: 0xc9a45c, edgeA: 0.3, text: '#e8e2d4' },
};

export interface Button extends Phaser.GameObjects.Container {
  setEnabled(on: boolean): Button;
  setLabel(s: string): Button;
  enabled: boolean;
}

export type Icon = 'up' | 'down' | 'left' | 'right' | 'wait' | 'menu' | 'rewind' | 'undo' | 'reset' | 'sound' | 'sound-off' | 'music' | 'music-off';

function drawIcon(g: Phaser.GameObjects.Graphics, icon: Icon, s: number, color: number) {
  g.clear();
  g.fillStyle(color, 1);
  g.lineStyle(Math.max(2, s * 0.13), color, 1);
  const tri = (ang: number) => {
    const p = (a: number, r: number) => new Phaser.Math.Vector2(Math.cos(a) * r, Math.sin(a) * r);
    const a = p(ang, s * 0.55);
    const b = p(ang + 2.3, s * 0.5);
    const c = p(ang - 2.3, s * 0.5);
    g.fillTriangle(a.x, a.y, b.x, b.y, c.x, c.y);
  };
  switch (icon) {
    case 'up':
      return tri(-Math.PI / 2);
    case 'down':
      return tri(Math.PI / 2);
    case 'left':
      return tri(Math.PI);
    case 'right':
      return tri(0);
    case 'wait':
      g.fillCircle(-s * 0.32, 0, s * 0.1).fillCircle(0, 0, s * 0.1).fillCircle(s * 0.32, 0, s * 0.1);
      return;
    case 'menu':
      for (const y of [-0.3, 0, 0.3]) g.fillRect(-s * 0.4, y * s - s * 0.06, s * 0.8, s * 0.12);
      return;
    case 'rewind': {
      // a watch face with a counter-clockwise arrow
      g.strokeCircle(0, 0, s * 0.42);
      g.lineBetween(0, 0, 0, -s * 0.26);
      g.lineBetween(0, 0, -s * 0.18, 0);
      g.fillRect(-s * 0.08, -s * 0.62, s * 0.16, s * 0.12);
      return;
    }
    case 'undo':
      g.beginPath();
      g.arc(s * 0.05, s * 0.05, s * 0.32, Math.PI * 1.1, Math.PI * 0.35, false);
      g.strokePath();
      g.fillTriangle(-s * 0.45, -s * 0.1, -s * 0.1, -s * 0.12, -s * 0.33, s * 0.22);
      return;
    case 'reset':
      g.lineBetween(-s * 0.3, -s * 0.3, s * 0.3, s * 0.3);
      g.lineBetween(-s * 0.3, s * 0.3, s * 0.3, -s * 0.3);
      return;
    case 'sound':
    case 'sound-off': {
      // speaker cone
      g.fillRect(-s * 0.48, -s * 0.14, s * 0.2, s * 0.28);
      g.fillTriangle(-s * 0.3, -s * 0.14, -s * 0.3, s * 0.14, -s * 0.02, -s * 0.4);
      g.fillTriangle(-s * 0.3, s * 0.14, -s * 0.02, s * 0.4, -s * 0.02, -s * 0.4);
      g.lineStyle(Math.max(2, s * 0.09), color, 1);
      if (icon === 'sound') {
        for (const r of [0.22, 0.4]) {
          g.beginPath();
          g.arc(0, 0, s * r, -0.8, 0.8, false);
          g.strokePath();
        }
      } else {
        g.lineBetween(s * 0.1, -s * 0.18, s * 0.46, s * 0.18);
        g.lineBetween(s * 0.1, s * 0.18, s * 0.46, -s * 0.18);
      }
      return;
    }
    case 'music':
    case 'music-off': {
      // beamed pair of notes
      g.fillEllipse(-s * 0.25, s * 0.28, s * 0.26, s * 0.2);
      g.fillEllipse(s * 0.25, s * 0.2, s * 0.26, s * 0.2);
      g.lineStyle(Math.max(2, s * 0.08), color, 1);
      g.lineBetween(-s * 0.13, s * 0.28, -s * 0.13, -s * 0.36);
      g.lineBetween(s * 0.37, s * 0.2, s * 0.37, -s * 0.44);
      g.fillRect(-s * 0.13, -s * 0.44, s * 0.5, s * 0.12);
      if (icon === 'music-off') {
        g.lineStyle(Math.max(2, s * 0.1), color, 1);
        g.lineBetween(-s * 0.5, -s * 0.5, s * 0.5, s * 0.5);
      }
      return;
    }
  }
}


/**
 * One touch = one press. Some hosts (in-app webviews) deliver a touch twice: the touch itself and
 * an emulated mouse press a moment later, or the same press twice within a frame. Quick repeated
 * taps (the arrow pad) still all count.
 */
let lastTouchAt = -1e9;
let lastPressAt = -1e9;
let lastPressXY = { x: -1e9, y: -1e9 };
export function isDuplicatePress(p: Phaser.Input.Pointer): boolean {
  const now = performance.now();
  if (p.wasTouch) lastTouchAt = now;
  else if (now - lastTouchAt < 800) return true; // emulated mouse after a real touch
  const same = Math.abs(p.x - lastPressXY.x) < 12 && Math.abs(p.y - lastPressXY.y) < 12;
  if (same && now - lastPressAt < 45) return true; // the same press delivered twice
  lastPressAt = now;
  lastPressXY = { x: p.x, y: p.y };
  return false;
}

export function makeButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  label: string,
  variant: Variant,
  onClick: () => void,
  opts: { fontSize?: number; icon?: Icon; iconOnly?: boolean; silent?: boolean } = {},
): Button {
  const c = scene.add.container(x, y) as Button;
  const st = V[variant];
  const r = Math.min(h * 0.22, u(12));
  const g = scene.add.graphics();
  const draw = (hover: boolean, on: boolean) => {
    g.clear();
    g.fillStyle(0x000000, 0.45).fillRoundedRect(-w / 2, -h / 2 + u(3), w, h, r);
    g.fillStyle(on ? st.fill : 0x101218, on ? st.fillA : 0.7).fillRoundedRect(-w / 2, -h / 2, w, h, r);
    // soft top sheen, like lamp light catching an edge
    g.fillStyle(0xffffff, on ? (hover ? 0.09 : 0.05) : 0.02).fillRoundedRect(-w / 2 + 2, -h / 2 + 2, w - 4, h * 0.42, r * 0.8);
    g.lineStyle(Math.max(1, u(1.4)), on ? st.edge : 0x3a3a3a, on ? (hover ? 1 : st.edgeA) : 0.5);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
  };
  const fs0 = opts.fontSize ?? Math.min(h * 0.38, u(19));
  // shrink the label until it fits the button (condensed font ≈ 0.52em per glyph)
  const fitFs = (s: string) => (s ? Math.min(fs0, (w * 0.82) / (s.length * 0.6 + (opts.icon ? 1.8 : 0))) : fs0);
  const fs = fitFs(label);
  const t = scene.add
    .text(0, 0, label, { fontFamily: FONT, fontSize: `${Math.round(fs)}px`, color: st.text, fontStyle: '600', align: 'center' })
    .setOrigin(0.5)
    .setLetterSpacing(Math.round(fs * 0.08));
  const ig = scene.add.graphics();
  const iconColor = Phaser.Display.Color.HexStringToColor(st.text).color;
  const layout = (f: number) => {
    if (!opts.icon) return;
    const iconSize = opts.iconOnly ? Math.min(w, h) * 0.42 : f * 1.05;
    ig.clear();
    drawIcon(ig, opts.icon, iconSize, iconColor);
    if (opts.iconOnly) t.setVisible(false);
    else {
      const total = iconSize * 1.1 + t.width;
      ig.x = -total / 2 + iconSize * 0.5;
      t.x = ig.x + iconSize * 0.6 + t.width / 2 + iconSize * 0.15;
    }
  };
  layout(fs);
  c.add([g, ig, t]);
  c.setSize(w, h);
  c.setInteractive({ useHandCursor: true });
  c.enabled = true;
  draw(false, true);
  c.on('pointerdown', (p: Phaser.Input.Pointer, _x: number, _y: number, ev: Phaser.Types.Input.EventData) => {
    ev?.stopPropagation?.();
    if (!c.enabled) return;
    if (isDuplicatePress(p)) return;
    scene.tweens.add({ targets: c, scale: 0.94, duration: 60, yoyo: true });
    if (!opts.silent) sfx('click', { vary: 80 });
    onClick();
    void p;
  });
  c.on('pointerover', () => c.enabled && draw(true, true));
  c.on('pointerout', () => draw(false, c.enabled));
  c.setEnabled = (on: boolean) => {
    c.enabled = on;
    draw(false, on);
    t.setAlpha(on ? 1 : 0.35);
    ig.setAlpha(on ? 1 : 0.3);
    return c;
  };
  c.setLabel = (s: string) => {
    const f = fitFs(s);
    t.setText(s).setFontSize(Math.round(f)).setLetterSpacing(Math.round(f * 0.08));
    layout(f);
    return c;
  };
  return c;
}

export function panel(scene: Phaser.Scene, x: number, y: number, w: number, h: number, alpha = 0.92) {
  const g = scene.add.graphics();
  const r = u(14);
  g.fillStyle(0x000000, 0.5).fillRoundedRect(x, y + u(4), w, h, r);
  g.fillStyle(COLORS.panel, alpha).fillRoundedRect(x, y, w, h, r);
  g.fillStyle(0xffffff, 0.03).fillRoundedRect(x + 2, y + 2, w - 4, Math.min(h * 0.3, u(60)), r);
  g.lineStyle(Math.max(1, u(1.2)), COLORS.panelEdge, 0.55).strokeRoundedRect(x, y, w, h, r);
  return g;
}

export function txt(
  scene: Phaser.Scene,
  x: number,
  y: number,
  s: string,
  size: number,
  color: string = COLORS.text,
  o: { serif?: boolean; bold?: boolean; italic?: boolean; wrap?: number; align?: string; spacing?: number } = {},
) {
  const t = scene.add.text(x, y, s, {
    fontFamily: o.serif ? SERIF : FONT,
    fontSize: px(size),
    color,
    fontStyle: [o.italic ? 'italic' : '', o.bold ? (o.serif ? 'bold' : '700') : o.serif ? '' : '500'].join(' ').trim() || 'normal',
    align: o.align ?? 'left',
    wordWrap: o.wrap ? { width: o.wrap, useAdvancedWrap: true } : undefined,
    lineSpacing: u(size * 0.18),
  });
  if (o.spacing) t.setLetterSpacing(u(o.spacing));
  return t;
}

/** Cover-fit an image into a w×h box (like CSS background-size: cover). */
export function coverImage(scene: Phaser.Scene, key: string, cx: number, cy: number, w: number, h: number) {
  const im = scene.add.image(cx, cy, key);
  const s = Math.max(w / im.width, h / im.height);
  im.setScale(s);
  return im;
}

/** Small cyan pips showing how many echoes the watch holds. */
export function echoPips(scene: Phaser.Scene, x: number, y: number, n: number, used: number, r: number) {
  const g = scene.add.graphics();
  for (let i = 0; i < n; i++) {
    const cx = x + i * r * 2.6;
    g.fillStyle(COLORS.echo, i < used ? 0.25 : 0.95).fillCircle(cx, y, r);
    g.lineStyle(Math.max(1, r * 0.3), COLORS.echo, 0.8).strokeCircle(cx, y, r);
  }
  return g;
}

export function starString(n: number, max = 3) {
  return '★'.repeat(n) + '☆'.repeat(max - n);
}
