/**
 * Shared UI bits for the hub scenes: modals (scaled to fit like MenuScene's), the top bar with
 * cash, toasts, badges, and a pager for lists (buttons fire on pointerdown, so no drag-scrolling).
 */
import Phaser from 'phaser';
import { COLORS, makeButton, panel, txt, type Button } from './ui';
import { u } from './view';
import { cash } from './economy';
import { fmtCash } from './hub';
import { audioSettings, playMusic, setMusicOn, setSfxOn, sfx } from './audio';

export type Ctr = Phaser.GameObjects.Container;

const modals = new WeakMap<Phaser.Scene, { c: Ctr; onClose?: () => void }>();

export function modalOpen(scene: Phaser.Scene) {
  return modals.has(scene);
}

function dropModal(scene: Phaser.Scene) {
  const m = modals.get(scene);
  if (!m) return;
  modals.delete(scene);
  m.c.destroy();
  m.onClose?.();
}

/** Something a modal did changed what the scene shows: it restarts when the modal closes. */
export function markDirty(scene: Phaser.Scene) {
  scene.data.set('hub-dirty', true);
  scene.events.emit('hub-cash');
}

export function closeModal(scene: Phaser.Scene) {
  dropModal(scene);
  if (scene.data.get('hub-dirty')) {
    scene.data.set('hub-dirty', false);
    scene.scene.restart();
  }
}

/**
 * A centred card. `build` lays out inside an inner container from (left, 0) with width w and
 * returns the content height; the card is drawn behind it. Too tall for the screen: the whole
 * card scales down around the centre (like MenuScene's modals).
 */
export function openModal(
  scene: Phaser.Scene,
  build: (c: Ctr, left: number, top: number, w: number) => number,
  opts: { w?: number; onClose?: () => void; dismiss?: boolean } = {},
) {
  dropModal(scene);
  const W = scene.scale.width;
  const H = scene.scale.height;
  const c = scene.add.container(0, 0).setDepth(100);
  const shade = scene.add.rectangle(W / 2, H / 2, W * 4, H * 4, 0x000000, 0.75).setInteractive();
  let armed = false;
  shade.on('pointerdown', () => (armed = true));
  shade.on('pointerup', () => armed && opts.dismiss !== false && closeModal(scene));
  const w = Math.min(W - u(24), opts.w ?? u(400));
  const left = (W - w) / 2;
  const inner = scene.add.container(0, 0);
  modals.set(scene, { c, onClose: opts.onClose });
  scene.events.once('shutdown', () => modals.get(scene)?.c === c && modals.delete(scene));
  const h = build(inner, left, 0, w);
  const fits = h <= H - 2 * u(12);
  const top = fits ? Math.max(u(12), (H - h) / 2) : (H - h) / 2;
  const bg = panel(scene, left, top, w, h, 0.97);
  const blocker = scene.add.rectangle(left + w / 2, top + h / 2, w, h, 0, 0).setInteractive();
  inner.y = top;
  c.add([shade, bg, blocker, inner]);
  if (!fits) {
    const s = (H - 2 * u(12)) / h;
    c.setScale(s).setPosition(((1 - s) * W) / 2, ((1 - s) * H) / 2);
  }
  c.setAlpha(0);
  scene.tweens.add({ targets: c, alpha: 1, duration: 160 });
  return c;
}

/** A short message that floats up and fades. */
export function toast(scene: Phaser.Scene, text: string, color: string = COLORS.goldText) {
  const W = scene.scale.width;
  // over the top bar (the same spot on every hub screen), so it never covers a card or a row
  const t = txt(scene, W / 2, 0, text, 20, color, { bold: true, align: 'center', wrap: W - u(40) }).setOrigin(0.5).setDepth(300);
  const y = Math.max(u(33), (t.height + u(18)) / 2 + u(4));
  t.y = y;
  const bg = scene.add
    .rectangle(W / 2, y, t.width + u(32), t.height + u(18), 0x07080c, 0.95)
    .setStrokeStyle(Math.max(1, u(1.2)), COLORS.brass, 0.7)
    .setDepth(299);
  scene.tweens.add({ targets: [t, bg], y: `-=${u(16)}`, alpha: { from: 1, to: 0 }, delay: 1300, duration: 600, onComplete: () => (t.destroy(), bg.destroy()) });
  return t;
}

/** Red dot with a number (or "NEW"). */
export function badge(scene: Phaser.Scene, x: number, y: number, label: string) {
  const t = txt(scene, 0, 0, label, 11, '#fff6df', { bold: true, spacing: 1 }).setOrigin(0.5);
  const w = Math.max(u(20), t.width + u(12));
  const g = scene.add.graphics();
  g.fillStyle(COLORS.danger, 1).fillRoundedRect(-w / 2, -u(10), w, u(20), u(10));
  g.lineStyle(Math.max(1, u(1.2)), 0x000000, 0.6).strokeRoundedRect(-w / 2, -u(10), w, u(20), u(10));
  const c = scene.add.container(x, y, [g, t]);
  scene.tweens.add({ targets: c, scale: 1.12, duration: 700, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  return c;
}

/** Rounded pill with text. */
export function chip(scene: Phaser.Scene, x: number, y: number, label: string, color: string = COLORS.text, edge = COLORS.brass, size = 13) {
  const t = txt(scene, 0, 0, label, size, color, { bold: true, spacing: 1 }).setOrigin(0.5);
  const w = t.width + u(18);
  const h = t.height + u(8);
  const g = scene.add.graphics();
  g.fillStyle(0x07080c, 0.82).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  g.lineStyle(Math.max(1, u(1.1)), edge, 0.7).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
  const c = scene.add.container(x, y, [g, t]);
  c.setSize(w, h);
  return c;
}

/**
 * Top bar: back button (left), title, cash (right). Returns the y below it and a refresh() for the cash.
 */
export function topBar(scene: Phaser.Scene, title: string, onBack: () => void, opts: { sound?: boolean; help?: () => void } = {}) {
  const W = scene.scale.width;
  const pad = u(12);
  const bh = u(42);
  const y = pad + bh / 2;
  // Measure first: on a narrow screen with a big balance, tighten the gaps and the side buttons
  // instead of shrinking the title.
  const t = txt(scene, 0, y, title, 24, COLORS.goldText, { serif: true, bold: true }).setOrigin(0, 0.5);
  t.setShadow(0, u(2), '#000', u(6), true, true);
  const cashChip = chip(scene, 0, y, fmtCash(cash()), COLORS.goldText, COLORS.gold, 18);
  const need = (backW: number, tb: number, gap: number) =>
    pad + backW + u(8) + t.width + gap + (opts.help ? u(42) + gap : 0) + cashChip.width + (opts.sound ? gap + 2 * tb + u(6) : 0) + pad;
  const compact = need(u(52), bh, u(8)) > W;
  const gap = compact ? u(4) : u(8);
  const backW = compact ? u(44) : u(52);
  const tb = compact ? u(38) : bh;
  const back = makeButton(scene, pad + backW / 2, y, backW, bh, '', 'ghost', onBack, { icon: 'left', iconOnly: true });
  let right = W - pad;
  let sound: Phaser.Geom.Rectangle | null = null;
  if (opts.sound) {
    const l = soundToggles(scene, right, y, tb, compact ? u(4) : u(6), bh);
    sound = new Phaser.Geom.Rectangle(l, y - bh / 2, right - l, bh);
    right = l - gap;
  }
  cashChip.x = right - cashChip.width / 2;
  let edge = cashChip.x - cashChip.width / 2;
  let help: Button | null = null;
  if (opts.help) {
    const hw = compact ? u(38) : u(42);
    help = makeButton(scene, edge - gap - hw / 2, y, hw, bh, '?', 'ghost', () => !modalOpen(scene) && opts.help!(), { fontSize: u(22) });
    edge -= hw + gap;
  }
  const tx = pad + backW + u(8);
  const room = edge - tx - gap;
  t.x = tx;
  if (t.width > room) t.setScale(Math.max(0.5, room / t.width));
  const refresh = () => {
    if (!cashChip.active) return;
    const tt = cashChip.list[1] as Phaser.GameObjects.Text;
    tt.setText(fmtCash(cash()));
  };
  scene.events.on('hub-cash', refresh);
  scene.events.once('shutdown', () => scene.events.off('hub-cash', refresh));
  return { bottom: pad + bh + u(8), refresh, cashChip, back, help, sound };
}

/** Music + sfx toggles ending at `right`; returns their left edge. */
export function soundToggles(scene: Phaser.Scene, right: number, y: number, tb: number, gap = u(6), th = tb) {
  const st = audioSettings();
  const music = makeButton(scene, right - tb / 2, y, tb, th, '', 'ghost', () => {
    const on = !audioSettings().music;
    setMusicOn(on);
    if (on) playMusic('theme', scene);
    scene.scene.restart();
  }, { icon: st.music ? 'music' : 'music-off', iconOnly: true });
  makeButton(scene, music.x - tb - gap, y, tb, th, '', 'ghost', () => {
    const on = !audioSettings().sfx;
    setSfxOn(on);
    if (on) sfx('click');
    scene.scene.restart();
  }, { icon: st.sfx ? 'sound' : 'sound-off', iconOnly: true, silent: true });
  return music.x - tb * 1.5 - gap;
}

/** A button with a title on the left and a note under it, plus optional right-side text. */
export function rowButton(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  note: string,
  variant: 'plain' | 'primary' | 'ghost' | 'echo' | 'danger',
  onClick: () => void,
  right?: { text: string; color?: string },
): Button {
  const b = makeButton(scene, x + w / 2, y + h / 2, w, h, '', variant, onClick);
  const ip = u(12);
  const big = Math.min(18, h / u(2.6));
  const rt = right ? txt(scene, w / 2 - ip, 0, right.text, Math.min(16, big), right.color ?? COLORS.goldText, { bold: true }).setOrigin(1, 0.5) : null;
  const maxW = w - 2 * ip - (rt ? rt.width + u(10) : 0);
  const t1 = txt(scene, -w / 2 + ip, note ? -h * 0.17 : 0, title, big, variant === 'ghost' ? '#77725f' : COLORS.text, { bold: true }).setOrigin(0, 0.5);
  if (t1.width > maxW) t1.setScale(maxW / t1.width);
  b.add(t1);
  if (note) {
    const t2 = txt(scene, -w / 2 + ip, h * 0.22, note, Math.min(13, big * 0.75), COLORS.dim, { bold: true }).setOrigin(0, 0.5);
    if (t2.width > maxW) t2.setScale(maxW / t2.width);
    b.add(t2);
  }
  if (rt) b.add(rt);
  return b;
}

/** Simple pager: shows `perPage` items at a time with ◀ n/m ▶ controls. */
export function pager<T>(
  scene: Phaser.Scene,
  parent: Ctr | null,
  items: T[],
  perPage: number,
  x: number,
  y: number,
  w: number,
  rowH: number,
  gap: number,
  drawRow: (item: T, x: number, y: number, w: number, h: number) => Phaser.GameObjects.GameObject[],
  page0 = 0,
) {
  const holder = scene.add.container(0, 0);
  parent?.add(holder);
  const pages = Math.max(1, Math.ceil(items.length / perPage));
  let page = Math.min(page0, pages - 1);
  const ctrlY = y + perPage * (rowH + gap) + u(4);
  const draw = () => {
    holder.removeAll(true);
    items.slice(page * perPage, page * perPage + perPage).forEach((it, i) => holder.add(drawRow(it, x, y + i * (rowH + gap), w, rowH)));
    if (pages > 1) {
      const cy = ctrlY + u(18);
      const prev = makeButton(scene, x + w / 2 - u(70), cy, u(56), u(36), '', 'ghost', () => ((page = (page + pages - 1) % pages), draw()), { icon: 'left', iconOnly: true });
      const next = makeButton(scene, x + w / 2 + u(70), cy, u(56), u(36), '', 'ghost', () => ((page = (page + 1) % pages), draw()), { icon: 'right', iconOnly: true });
      const t = txt(scene, x + w / 2, cy, `${page + 1} / ${pages}`, 15, COLORS.dim, { bold: true }).setOrigin(0.5);
      holder.add([prev, next, t]);
    }
  };
  draw();
  return { height: perPage * (rowH + gap) + (pages > 1 ? u(44) : 0), redraw: draw, page: () => page };
}

/** Restart the scene on resize (every hub scene lays out from the current size). */
export function restartOnResize(scene: Phaser.Scene) {
  const onResize = () => scene.scene.restart();
  scene.scale.on('resize', onResize);
  scene.events.once('shutdown', () => scene.scale.off('resize', onResize));
}

/** Cover an image into a rect and crop it to the rect (for banners). */
export function bannerImage(scene: Phaser.Scene, key: string, x: number, y: number, w: number, h: number, focusY = 0.5) {
  const im = scene.add.image(x + w / 2, y + h / 2, key);
  const s = Math.max(w / im.width, h / im.height);
  im.setScale(s);
  const cw = w / s;
  const chh = h / s;
  im.setCrop((im.width - cw) / 2, (im.height - chh) * focusY, cw, chh);
  im.y = y + h / 2 - ((im.height - chh) * focusY - (im.height - chh) / 2) * s;
  return im;
}
