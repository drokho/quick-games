// Shared building blocks for the boxes: helpers, props and small trick mechanics.
import * as THREE from 'three';
import type { Game } from './types';
import { makeBox, part, shadows, easeInOut, easeOutBack, type BoxParts } from './box';
import { mat, labelPlane, labelTexture } from './stage';

export { makeBox, frontLabel, lidLabel, tape, part, shadows, easeInOut, easeOutBack, type BoxParts } from './box';
export { mat, labelPlane, labelTexture } from './stage';

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const mesh = (g: THREE.BufferGeometry, m: THREE.Material) => new THREE.Mesh(g, m);
export const worldPos = (o: THREE.Object3D, local = V()) => o.localToWorld(local.clone());
export const group = (...kids: THREE.Object3D[]) => { const g = new THREE.Group(); if (kids.length) g.add(...kids); return g; };
export const at = <T extends THREE.Object3D>(o: T, x: number, y: number, z: number) => { o.position.set(x, y, z); return o; };

/** An invisible, bigger touch target for a small part. */
export const hitbox = (name: string, w: number, h: number, d: number) =>
  part(mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ visible: false })), name);
/** Tag a group as a part and give it an invisible touch target of the given size. */
export function touchable<T extends THREE.Object3D>(o: T, name: string, w: number, h: number, d: number, cx = 0, cy = 0, cz = 0) {
  const hb = hitbox(name, w, h, d); hb.position.set(cx, cy, cz); o.add(hb); return part(o, name);
}
export function cycle(lines: string[]) { let i = 0; return () => lines[i++ % lines.length]; }

/** Stand a box on the table, inside a `spin` group that pivots around the box's centre. */
export function stand(b: BoxParts) {
  const root = new THREE.Group(), spin = new THREE.Group();
  spin.position.y = b.h / 2;
  b.group.position.y = -b.h / 2;
  spin.add(b.group);
  root.add(spin);
  return { root, spin };
}
/** How much the box's front faces the camera: 1 = straight at you, -1 = its back is to you.
 *  Counts both ways of looking round: turning the box and walking round the table. */
export function facing(g: Game, spin: THREE.Object3D) {
  const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(spin.getWorldQuaternion(new THREE.Quaternion())).setY(0).normalize();
  const toCam = g.stage.camera.position.clone().sub(spin.getWorldPosition(new THREE.Vector3())).setY(0).normalize();
  return fwd.dot(toCam);
}
/** A standard box, stood on the table. */
export function boxOn(o: Parameters<typeof makeBox>[0] = {}) { const b = makeBox(o); return { b, ...stand(b) }; }

/** Pop the lid off upwards with a spin. */
export function popLid(g: Game, b: BoxParts, dur = 0.6) {
  const y0 = b.lidPivot.position.y;
  g.sfx('open');
  g.tween(dur, t => { const e = easeOutBack(t); b.lidPivot.rotation.x = -1.9 * e; b.lidPivot.position.y = y0 + Math.sin(t * Math.PI) * 0.5; });
}
/** Open the lid on its hinge, then win from the top of the box. */
export function openAndWin(g: Game, b: BoxParts, dur = 0.7, pop = false) {
  if (pop) { popLid(g, b, dur); setTimeout(() => winTop(g, b), dur * 700); return; }
  g.sfx('open');
  g.tween(dur, t => { b.lidPivot.rotation.x = -1.85 * easeInOut(t); }, () => winTop(g, b));
}
export const winTop = (g: Game, b: BoxParts) => g.win(worldPos(b.group, V(0, b.h, 0)));

// ------------------------------------------------------------------ props
export function sign(lines: string[], w: number, h: number, o: { bg?: string; fg?: string; border?: string } = {}) {
  return labelPlane(lines, w, h, { bg: o.bg ?? '#ffffff', fg: o.fg, border: o.border });
}
/** A round push button (base + cap). press() animates it. */
export function button(color = 0xff3d3d, r = 0.17) {
  const base = at(mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.7, 0.08, 24), mat(0x3a3a48)), 0, 0.04, 0);
  const cap = at(mesh(new THREE.CylinderGeometry(r, r * 1.1, 0.1, 24), mat(color)), 0, 0.12, 0);
  const g = shadows(group(base, cap));
  return { g, cap, press(game: Game) { game.sfx('click'); game.tween(0.2, t => { cap.position.y = 0.12 - 0.05 * Math.sin(t * Math.PI); }); } };
}
/** A button for the front of a box: faces the camera. */
export function frontButton(color: number, r = 0.14) {
  const b = button(color, r);
  b.g.rotation.x = Math.PI / 2;
  return b;
}
export function key(color = 0xffd23d) {
  const m = mat(color);
  const ring = mesh(new THREE.TorusGeometry(0.11, 0.035, 10, 20), m);
  const stem = at(mesh(new THREE.BoxGeometry(0.28, 0.05, 0.05), m), 0.24, 0, 0);
  const t1 = at(mesh(new THREE.BoxGeometry(0.04, 0.09, 0.05), m), 0.32, -0.06, 0);
  const t2 = at(mesh(new THREE.BoxGeometry(0.04, 0.07, 0.05), m), 0.24, -0.05, 0);
  return shadows(group(ring, stem, t1, t2));
}
export function coin() {
  const c = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.04, 24), mat(0xffd23d));
  return shadows(group(c));
}
export function ball(color: number, r = 0.18) { return shadows(group(mesh(new THREE.SphereGeometry(r, 24, 16), mat(color)))); }
/** A face drawn on a front: two eyes and a mouth that can change mood. */
export function face(onto: THREE.Object3D, z: number, y: number, s = 1) {
  const eyes = [-1, 1].map(k => at(mesh(new THREE.CircleGeometry(0.08 * s, 20), mat(0x241a3a)), k * 0.22 * s, y + 0.12 * s, z));
  const mouthCanvas = (mood: 'happy' | 'sad' | 'o' | 'flat') => {
    const t = labelTexture([({ happy: '‿', sad: '︵', o: 'o', flat: '—' } as const)[mood]], { w: 128, h: 64, fg: '#241a3a', size: 90 });
    return t;
  };
  const mouthMat = new THREE.MeshBasicMaterial({ map: mouthCanvas('flat'), transparent: true });
  const mouth = at(mesh(new THREE.PlaneGeometry(0.5 * s, 0.25 * s), mouthMat), 0, y - 0.12 * s, z);
  onto.add(...eyes, mouth);
  return { eyes, mouth, mood(m: 'happy' | 'sad' | 'o' | 'flat') { mouthMat.map = mouthCanvas(m); mouthMat.needsUpdate = true; } };
}
/** A flat panel whose text can change (displays, screens, counters). */
export function display(w: number, h: number, text: string, o: { bg?: string; fg?: string } = {}) {
  const make = (t: string, bg = o.bg ?? '#1a2330', fg = o.fg ?? '#7dff9a') => labelTexture([t], { w: 256, h: Math.round(256 * h / w), bg, fg });
  const m = new THREE.MeshBasicMaterial({ map: make(text), toneMapped: false });
  const p = mesh(new THREE.PlaneGeometry(w, h), m);
  return { mesh: p, set(t: string, bg?: string, fg?: string) { m.map = make(t, bg, fg); m.needsUpdate = true; } };
}
/** A plain coloured block (for little props). */
export const block = (w: number, h: number, d: number, color: number) => shadows(group(mesh(new THREE.BoxGeometry(w, h, d), mat(color))));
export const cyl = (rt: number, rb: number, h: number, color: number, seg = 20) => shadows(group(mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color))));
export const sphere = (r: number, color: number) => shadows(group(mesh(new THREE.SphereGeometry(r, 20, 14), mat(color))));

// ------------------------------------------------------------------ mechanics
/**
 * Drag a prop across the table onto a target. Call move() from onDrag and end() from onDragEnd.
 * The prop follows the finger on the plane at height `planeY`. Let go within `radiusPx` (on screen)
 * of `target` and it calls onDrop (return false to refuse, e.g. the wrong tool); otherwise it slides home.
 */
export function dragTo(g: Game, prop: THREE.Object3D, planeY: number, target: () => THREE.Vector3, radiusPx: number, onDrop: () => boolean | void, onMiss?: () => void) {
  const home = prop.position.clone();
  let done = false, lx = 0, ly = 0;
  return {
    move(x: number, y: number) {
      if (done) return;
      lx = x; ly = y;
      const p = g.toPlane(x, y, planeY);
      if (p) prop.position.set(p.x, planeY, p.z);
    },
    end() {
      if (done) return;
      const t = g.toScreen(target());
      const near = Math.hypot(lx - t.x, ly - t.y) < radiusPx;
      if (near && onDrop() !== false) { done = true; return; }
      const from = prop.position.clone();
      g.tween(0.3, k => prop.position.lerpVectors(from, home, easeInOut(k)));
      if (!near) onMiss?.();
    },
    get done() { return done; },
  };
}
/** Rubbing: call rub(dx, dy) from onDrag; progress 0..1 reaches 1 after `amount` px of rubbing. */
export function rubber(g: Game, amount: number, onProgress: (k: number) => void, onDone: () => void) {
  let total = 0, done = false, lastSfx = 0;
  return {
    rub(dx: number, dy: number) {
      if (done) return;
      total += Math.hypot(dx, dy);
      if (total - lastSfx > 60) { lastSfx = total; g.sfx('rub'); }
      onProgress(Math.min(1, total / amount));
      if (total >= amount) { done = true; onDone(); }
    },
  };
}
/** Twisting around a point: call twist(x, y) from onDrag; returns signed turns (+ = clockwise on screen). */
export function twister(g: Game, center: () => THREE.Vector3) {
  let last: number | null = null, turns = 0;
  return {
    twist(x: number, y: number) {
      const c = g.toScreen(center());
      const a = Math.atan2(y - c.y, x - c.x);
      if (last !== null) { let d = a - last; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; turns += d / (Math.PI * 2); }
      last = a;
      return turns;
    },
    lift() { last = null; },
    get turns() { return turns; },
    reset() { turns = 0; last = null; },
  };
}
/** Tapping fast: tap() returns true once `n` taps land with no gap longer than `gap` seconds. */
export function masher(n: number, gap = 0.6) {
  let count = 0, lastT = 0;
  return {
    tap() { const now = performance.now() / 1000; if (now - lastT > gap) count = 0; lastT = now; count++; return count >= n; },
    get count() { return count; },
  };
}
/** An ordered sequence of taps. press(x) returns 'ok' (step right), 'done' or 'wrong' (resets). */
export function sequence<T>(order: T[]) {
  let i = 0;
  return {
    press(x: T): 'ok' | 'done' | 'wrong' { if (x === order[i]) { i++; if (i === order.length) { i = 0; return 'done'; } return 'ok'; } i = x === order[0] ? 1 : 0; return 'wrong'; },
    get step() { return i; },
    reset() { i = 0; },
  };
}
