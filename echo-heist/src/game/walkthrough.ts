/**
 * Coach-mark walkthroughs ("tours"): each step dims the screen, cuts a hole around the thing it
 * talks about (outlined in gold) and shows a short card with NEXT / SKIP TOUR. The card sits
 * above, below or beside the target so it never covers it. Input is blocked except for the
 * card's buttons (and, on a `tapThrough` step, the highlighted thing itself).
 *
 * Hub scenes restart on resize: the step reached is remembered per tour, so calling runTour()
 * again from create() picks up where the player was. Finished or skipped tours are saved as
 * `tour:<name>` in progress.seen (NEW GAME clears them, so a new game gets the tours again).
 */
import Phaser from 'phaser';
import { COLORS, makeButton, panel, txt } from './ui';
import { u } from './view';
import { hasSeen, markSeen, unmarkSeen } from './save';

type Obj = Phaser.GameObjects.GameObject;
export type Target = Obj | Phaser.Geom.Rectangle | null | undefined | (Obj | Phaser.Geom.Rectangle | null | undefined)[];

export interface TourStep {
  title: string;
  body: string;
  /** What to highlight (objects or rects; several are joined). None: a centred card. */
  target?: () => Target;
  /** Several targets: outline each one (the cut-out still spans them all). */
  each?: boolean;
  /** Things inside the cut-out that are not the point (dimmed like the rest). */
  dim?: () => Target;
  /** Let the player tap the highlighted thing (ends the tour). */
  tapThrough?: boolean;
}

export interface TourOpts {
  depth?: number;
  onDone?: () => void;
}

const stepAt = new Map<string, number>();
const live = new WeakMap<Phaser.Scene, { name: string; c: Phaser.GameObjects.Container }>();

export const tourSeen = (name: string) => hasSeen(`tour:${name}`);
export const tourActive = (scene: Phaser.Scene) => live.has(scene);

/** Forget that a tour was seen (REPLAY TOUR). */
export function replayTour(name: string) {
  stepAt.delete(name);
  unmarkSeen(`tour:${name}`);
}

/** World-space rectangle of a game object (containers made by makeButton/chip use their size). */
export function boundsOf(o: Obj | Phaser.Geom.Rectangle): Phaser.Geom.Rectangle | null {
  if (o instanceof Phaser.Geom.Rectangle) return o;
  if (!o.active) return null;
  if (o instanceof Phaser.GameObjects.Container) {
    const w = o.width || 0;
    const h = o.height || 0;
    if (!w || !h) return o.getBounds();
    const m = o.getWorldTransformMatrix();
    const a = m.transformPoint(-w / 2, -h / 2);
    const b = m.transformPoint(w / 2, h / 2);
    return new Phaser.Geom.Rectangle(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  }
  const g = o as unknown as { getBounds?: () => Phaser.Geom.Rectangle };
  return g.getBounds ? g.getBounds() : null;
}

function resolveEach(t: Target): Phaser.Geom.Rectangle[] {
  const list = Array.isArray(t) ? t : [t];
  return list.map((o) => (o ? boundsOf(o) : null)).filter((b): b is Phaser.Geom.Rectangle => !!b && b.width > 0 && b.height > 0);
}

function resolve(t: Target): Phaser.Geom.Rectangle | null {
  const list = Array.isArray(t) ? t : [t];
  let r: Phaser.Geom.Rectangle | null = null;
  for (const o of list) {
    if (!o) continue;
    const b = boundsOf(o);
    if (!b || !b.width || !b.height) continue;
    r = r ? Phaser.Geom.Rectangle.Union(r, b, new Phaser.Geom.Rectangle()) : Phaser.Geom.Rectangle.Clone(b);
  }
  return r;
}

/** Run a tour once (no-op when it was seen). Returns true if it is showing. */
export function runTour(scene: Phaser.Scene, name: string, steps: TourStep[], opts: TourOpts = {}) {
  if (tourSeen(name) || !steps.length) return false;
  const i = Math.min(stepAt.get(name) ?? 0, steps.length - 1);
  show(scene, name, steps, i, opts);
  return true;
}

function finish(scene: Phaser.Scene, name: string, opts: TourOpts) {
  markSeen(`tour:${name}`);
  if (import.meta.env.DEV || /[?&]dev\b/.test(location.search)) (window as unknown as { __tour?: unknown }).__tour = null;
  stepAt.delete(name);
  const l = live.get(scene);
  if (l?.name === name) {
    l.c.destroy();
    live.delete(scene);
  }
  opts.onDone?.();
}

function show(scene: Phaser.Scene, name: string, steps: TourStep[], i: number, opts: TourOpts) {
  live.get(scene)?.c.destroy();
  stepAt.set(name, i);
  const step = steps[i];
  const last = i === steps.length - 1;
  // The last step may hand control back (tap the button): count the tour as done already.
  if (last && step.tapThrough) markSeen(`tour:${name}`);
  const W = scene.scale.width;
  const H = scene.scale.height;
  const depth = opts.depth ?? 1000;
  const c = scene.add.container(0, 0).setDepth(depth);
  live.set(scene, { name, c });
  scene.events.once('shutdown', () => live.get(scene)?.c === c && live.delete(scene));

  const raw = step.target ? resolve(step.target()) : null;
  const m = u(6);
  const hole = raw ? new Phaser.Geom.Rectangle(Math.max(0, raw.x - m), Math.max(0, raw.y - m), Math.min(W, raw.right + m) - Math.max(0, raw.x - m), Math.min(H, raw.bottom + m) - Math.max(0, raw.y - m)) : null;

  // dim everything but the hole; each dim strip also eats taps
  const dimA = 0.72;
  const strips: [number, number, number, number][] = hole
    ? [
        [0, 0, W, hole.y],
        [0, hole.bottom, W, H - hole.bottom],
        [0, hole.y, hole.x, hole.height],
        [hole.right, hole.y, W - hole.right, hole.height],
      ]
    : [[0, 0, W, H]];
  for (const [x, y, w, h] of strips) {
    if (w <= 0 || h <= 0) continue;
    c.add(scene.add.rectangle(x + w / 2, y + h / 2, w, h, 0x000000, dimA).setInteractive());
  }
  if (hole) {
    // the hole itself: blocked unless this step lets the player tap through
    if (!step.tapThrough) c.add(scene.add.rectangle(hole.centerX, hole.centerY, hole.width, hole.height, 0, 0).setInteractive());
    else {
      // the tap goes through to the real button; the tour ends with it
      // (a DOM listener: buttons stop Phaser's own event propagation)
      const canvas = scene.game.canvas;
      const onDown = (e: PointerEvent) => {
        const r = canvas.getBoundingClientRect();
        const x = ((e.clientX - r.left) * scene.scale.width) / r.width;
        const y = ((e.clientY - r.top) * scene.scale.height) / r.height;
        if (hole.contains(x, y)) finish(scene, name, opts);
      };
      canvas.addEventListener('pointerdown', onDown, true);
      c.once('destroy', () => canvas.removeEventListener('pointerdown', onDown, true));
    }
    if (step.dim) for (const r of resolveEach(step.dim())) c.add(scene.add.rectangle(r.centerX, r.centerY, r.width + u(4), r.height + u(4), 0x000000, dimA));
    const ring = scene.add.graphics();
    ring.lineStyle(Math.max(2, u(2.5)), COLORS.gold, 1);
    if (step.each && step.target) for (const r of resolveEach(step.target())) ring.strokeRoundedRect(r.x - u(4), r.y - u(4), r.width + u(8), r.height + u(8), u(8));
    else ring.strokeRoundedRect(hole.x, hole.y, hole.width, hole.height, u(10));
    c.add(ring);
    scene.tweens.add({ targets: ring, alpha: 0.35, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  // ---- the card
  const ip = u(16);
  const cw = Math.min(W - u(24), u(360));
  const card = scene.add.container(0, 0);
  const counter = txt(scene, cw - ip, ip, `${i + 1} / ${steps.length}`, 12, COLORS.dim, { bold: true, spacing: 1 }).setOrigin(1, 0);
  const title = txt(scene, ip, ip, step.title, 21, COLORS.goldText, { serif: true, bold: true, wrap: cw - 2 * ip - counter.width - u(8) });
  let y = ip + title.height + u(6);
  const body = txt(scene, ip, y, step.body, 15, COLORS.text, { wrap: cw - 2 * ip });
  y += body.height + u(12);
  const bh = u(42);
  const bw = (cw - 2 * ip - u(10)) / 2;
  const next = makeButton(scene, cw - ip - bw / 2, y + bh / 2, bw, bh, last ? (step.tapThrough ? 'GOT IT' : 'DONE') : 'NEXT', 'primary', () => {
    if (last) finish(scene, name, opts);
    else show(scene, name, steps, i + 1, opts);
  }, { fontSize: u(17) });
  const items: Obj[] = [counter, title, body, next];
  if (!last) items.push(makeButton(scene, ip + bw / 2, y + bh / 2, bw, bh, 'SKIP TOUR', 'ghost', () => finish(scene, name, opts), { fontSize: u(15) }));
  else if (i > 0) items.push(makeButton(scene, ip + bw / 2, y + bh / 2, bw, bh, 'BACK', 'ghost', () => show(scene, name, steps, i - 1, opts), { fontSize: u(15) }));
  if (!last && i > 0) {
    // a small "back" arrow next to the counter
    items.push(makeButton(scene, cw - ip - counter.width - u(22), ip + counter.height / 2, u(32), u(26), '', 'ghost', () => show(scene, name, steps, i - 1, opts), { icon: 'left', iconOnly: true }));
  }
  const ch = y + bh + ip;
  const bg = panel(scene, 0, 0, cw, ch, 0.98);
  const edge = scene.add.graphics();
  edge.lineStyle(Math.max(1, u(1.4)), COLORS.gold, 0.8).strokeRoundedRect(0, 0, cw, ch, u(14));
  const blocker = scene.add.rectangle(cw / 2, ch / 2, cw, ch, 0, 0).setInteractive();
  card.add([bg, edge, blocker, ...items]);
  c.add(card);
  place(card, cw, ch, hole, W, H);
  // dev/test hook: where the last step put its hole and card (checked by the walkthrough test)
  if (import.meta.env.DEV || /[?&]dev\b/.test(location.search))
    (window as unknown as { __tour?: unknown }).__tour = {
      name,
      step: i,
      of: steps.length,
      hole: hole && { x: hole.x, y: hole.y, w: hole.width, h: hole.height },
      card: { x: card.x, y: card.y, w: cw * card.scaleX, h: ch * card.scaleY, scale: card.scaleX },
      textH: body.height + title.height,
    };
  card.setAlpha(0);
  scene.tweens.add({ targets: card, alpha: 1, duration: 160 });
}

/** Put the card below/above/beside the hole, never over it; scale it down if nothing fits. */
function place(card: Phaser.GameObjects.Container, cw: number, ch: number, hole: Phaser.Geom.Rectangle | null, W: number, H: number) {
  const m = u(12);
  const clampX = (x: number, w: number) => Math.max(m, Math.min(W - m - w, x));
  const clampY = (y: number, h: number) => Math.max(m, Math.min(H - m - h, y));
  if (!hole) {
    card.setPosition((W - cw) / 2, (H - ch) / 2);
    return;
  }
  const room = {
    below: H - hole.bottom - 2 * m,
    above: hole.y - 2 * m,
    right: W - hole.right - 2 * m,
    left: hole.x - 2 * m,
  };
  const at = (side: keyof typeof room, s: number) => {
    const w = cw * s;
    const h = ch * s;
    card.setScale(s);
    if (side === 'below') card.setPosition(clampX(hole.centerX - w / 2, w), hole.bottom + m);
    else if (side === 'above') card.setPosition(clampX(hole.centerX - w / 2, w), hole.y - m - h);
    else if (side === 'right') card.setPosition(hole.right + m, clampY(hole.centerY - h / 2, h));
    else card.setPosition(hole.x - m - w, clampY(hole.centerY - h / 2, h));
  };
  const fitV = (r: number) => Math.min(1, r / ch, (W - 2 * m) / cw);
  const fitH = (r: number) => Math.min(1, r / cw, (H - 2 * m) / ch);
  // prefer a full-size fit; otherwise the side where the card stays biggest
  const opts: [keyof typeof room, number][] = [
    ['below', fitV(room.below)],
    ['above', fitV(room.above)],
    ['right', fitH(room.right)],
    ['left', fitH(room.left)],
  ];
  const full = opts.find(([, s]) => s >= 1);
  const best = full ?? opts.reduce((a, b) => (b[1] > a[1] ? b : a));
  if (best[1] >= 0.55) return at(best[0], best[1]);
  // nothing fits beside a huge target: sit over the edge of it, at the bottom of the screen
  card.setScale(Math.min(1, (W - 2 * m) / cw));
  card.setPosition((W - cw * card.scaleX) / 2, H - m - ch * card.scaleY);
}
