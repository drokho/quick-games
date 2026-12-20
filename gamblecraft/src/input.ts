// Controls for every device:
//  - Computer: mouse look (pointer lock), WASD, left click mine/hit, right click place/use.
//  - Touch: a D-pad on the left (slide between arrows; double-tap up to run), drag anywhere else to look, tap to place/use/hit and hold to mine, both at the crosshair (screen centre), like right/left click.
//  - Game controller: sticks, triggers, bumpers.
//  - Camera view (first person / over the shoulder / front): V or F5, the right stick click, the 📷 touch button.

import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

export const prefs = { sensitivity: 1, invertY: false, autoJump: true, controlSize: 1 };

export class Input {
  move = { x: 0, z: 0 };
  look = { dx: 0, dy: 0 };
  jump = false;
  jumpPressed = false;
  sneak = false;
  sprint = false;
  /** Mining/hitting held, at the crosshair. */
  mine = false;
  /** Taps / right clicks to place/use at the crosshair, not yet handled. */
  uses = 0;
  /** Held right mouse: keeps placing. */
  useHeld = false;
  hotbarDelta = 0;
  hotbarPick = -1;
  actions: string[] = [];
  touch = false;
  locked = false;
  enabled = false;
  /** Fly up/down buttons (touch, creative). */
  flyUp = false; flyDown = false;
  private ac = new AbortController();
  private keys = new Set<string>();
  private stick: { id: number; ox: number; oy: number; x: number; y: number } | null = null;
  private lookPtr: { id: number; x: number; y: number; sx: number; sy: number; t: number; mode: 'pending' | 'look' | 'mine'; timer: number } | null = null;
  private padPrev: boolean[] = [];
  private lastJumpTap = 0;

  constructor(public canvas: HTMLCanvasElement, public layer: HTMLElement) {
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    addEventListener('keydown', e => this.key(e, true), { signal: this.ac.signal });
    addEventListener('keyup', e => this.key(e, false), { signal: this.ac.signal });
    addEventListener('blur', () => { this.keys.clear(); this.mine = false; this.useHeld = false; this.syncKeys(); }, { signal: this.ac.signal });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    layer.addEventListener('contextmenu', e => e.preventDefault());

    // mouse
    layer.addEventListener('mousedown', e => {
      if (!this.enabled || this.isTouchEvent) return;
      if (!this.locked) { this.requestLock(); return; }
      if (e.button === 0) this.mine = true;
      else if (e.button === 2) { this.uses++; this.useHeld = true; }
      else if (e.button === 1) { this.actions.push('pick'); e.preventDefault(); }
    });
    addEventListener('mouseup', e => {
      if (e.button === 0) this.mine = false;
      if (e.button === 2) this.useHeld = false;
    }, { signal: this.ac.signal });
    addEventListener('mousemove', e => {
      if (!this.locked || !this.enabled) return;
      const s = 0.0024 * prefs.sensitivity;
      this.look.dx += e.movementX * s;
      this.look.dy += e.movementY * s * (prefs.invertY ? -1 : 1);
    }, { signal: this.ac.signal });
    addEventListener('wheel', e => { if (this.enabled && this.locked) this.hotbarDelta += Math.sign(e.deltaY); }, { passive: true, signal: this.ac.signal });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === this.layer || document.pointerLockElement === this.canvas;
      if (was && !this.locked && this.enabled) this.actions.push('pause');
    }, { signal: this.ac.signal });

    // touch (pointer events)
    layer.addEventListener('pointerdown', e => this.pdown(e));
    layer.addEventListener('pointermove', e => this.pmove(e));
    layer.addEventListener('pointerup', e => this.pup(e));
    layer.addEventListener('pointercancel', e => this.pup(e));
  }
  private isTouchEvent = false;

  requestLock() {
    if (this.touch) return;
    try { const p = this.layer.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => undefined); } catch { /* not allowed */ }
  }
  exitLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  private key(e: KeyboardEvent, down: boolean) {
    const t = e.target as HTMLElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    const k = e.code;
    if (down) {
      if (k === 'KeyE' || k === 'KeyI') this.actions.push('inventory');
      else if (k === 'Escape') this.actions.push('escape');
      else if (k === 'KeyQ') this.actions.push('drop');
      else if (k === 'KeyT' || k === 'Enter') this.actions.push('talk');
      else if (k === 'F3' || k === 'F1') { this.actions.push('stats'); e.preventDefault(); }
      else if (k === 'KeyV' || k === 'F5') { if (!e.repeat) this.actions.push('view'); e.preventDefault(); }
      else if (k.startsWith('Digit') && k !== 'Digit0') this.hotbarPick = Number(k.slice(5)) - 1;
      else if (k === 'Space') {
        if (!this.keys.has('Space')) {
          this.jumpPressed = true;
          const now = performance.now();
          if (now - this.lastJumpTap < 300) this.actions.push('fly');
          this.lastJumpTap = now;
        }
        e.preventDefault();
      }
      this.keys.add(k);
    } else this.keys.delete(k);
    this.syncKeys();
  }
  private syncKeys() {
    const k = this.keys;
    if (this.stick) return;
    this.move.z = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    this.move.x = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    this.jump = k.has('Space');
    this.sneak = k.has('ShiftLeft') || k.has('ShiftRight');
    this.sprint = k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyR');
  }

  // ---------------------------------------------------------------- touch
  /** The touch D-pad: one pointer drives it, and sliding the thumb between arrows changes direction. */
  bindDpad(pad: HTMLElement) {
    let id = -1;
    let lastUp = 0, upWas = false;
    const arms = ['u', 'd', 'l', 'r'].map(k => pad.querySelector('.' + k) as HTMLElement);
    const set = (x: number, z: number) => {
      this.move.x = x; this.move.z = z;
      this.stick = x || z ? { id, ox: 0, oy: 0, x, y: z } : null;
      arms[0]?.classList.toggle('down', z > 0); arms[1]?.classList.toggle('down', z < 0);
      arms[2]?.classList.toggle('down', x < 0); arms[3]?.classList.toggle('down', x > 0);
      const up = z > 0 && x === 0;
      if (up && !upWas) { const now = performance.now(); if (now - lastUp < 330) this.sprint = true; lastUp = now; }
      if (z <= 0) this.sprint = false;
      upWas = up;
    };
    const at = (e: PointerEvent) => {
      const r = pad.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2), dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      if (Math.hypot(dx, dy) < 0.22) return set(0, 0);
      // 8 directions: diagonals when the thumb sits between two arrows
      const a = Math.round(Math.atan2(-dy, dx) / (Math.PI / 4));
      const dirs: [number, number][] = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
      const [x, z] = dirs[((a % 8) + 8) % 8];
      set(x, z);
    };
    pad.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (!this.enabled || id !== -1) return;
      id = e.pointerId;
      try { pad.setPointerCapture(id); } catch { /* fine */ }
      at(e);
    });
    pad.addEventListener('pointermove', e => { if (e.pointerId === id) { e.preventDefault(); at(e); } });
    const end = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; set(0, 0); this.sprint = false; upWas = false; };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    this.dpadReset = () => { id = -1; set(0, 0); };
  }
  private dpadReset: () => void = () => undefined;
  /** A short vibration on touch devices (a no-op where there's no motor). Called once per event, e.g. per broken block. */
  haptic(style: 'light' | 'medium' | 'heavy' = 'light') {
    if (!this.touch) return;
    try { void (RundotGameAPI as unknown as { triggerHapticAsync(s: string): Promise<void> }).triggerHapticAsync(style)?.catch(() => undefined); } catch { /* not on this platform */ }
  }
  private pdown(e: PointerEvent) {
    if (e.pointerType === 'mouse') { this.isTouchEvent = false; return; }
    this.isTouchEvent = true;
    this.touch = true;
    if (!this.enabled) return;
    e.preventDefault();
    if (this.lookPtr) return;
    const lp = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), mode: 'pending' as 'pending' | 'look' | 'mine', timer: 0 };
    lp.timer = window.setTimeout(() => {
      // a hold mines whatever is under the crosshair (screen centre), like holding the mouse button
      if (this.lookPtr === lp && lp.mode === 'pending') { lp.mode = 'mine'; this.mine = true; }
    }, 260);
    this.lookPtr = lp;
    try { this.layer.setPointerCapture(e.pointerId); } catch { /* fine */ }
  }
  private pmove(e: PointerEvent) {
    if (e.pointerType === 'mouse') return;
    const lp = this.lookPtr;
    if (!lp || e.pointerId !== lp.id) return;
    const dx = e.clientX - lp.x, dy = e.clientY - lp.y;
    lp.x = e.clientX; lp.y = e.clientY;
    if (lp.mode === 'pending' && Math.hypot(lp.x - lp.sx, lp.y - lp.sy) > 10) { lp.mode = 'look'; clearTimeout(lp.timer); }
    // dragging turns the camera, also while a hold is mining (the crosshair sweeps across blocks)
    if (lp.mode === 'look' || lp.mode === 'mine') {
      const s = 0.0065 * prefs.sensitivity;
      this.look.dx += dx * s;
      this.look.dy += dy * s * (prefs.invertY ? -1 : 1);
    }
  }
  private pup(e: PointerEvent) {
    if (e.pointerType === 'mouse') return;
    const lp = this.lookPtr;
    if (!lp || e.pointerId !== lp.id) return;
    clearTimeout(lp.timer);
    // a quick tap places/uses at the crosshair (screen centre), like a right click, wherever the finger was
    if (lp.mode === 'pending' && e.type === 'pointerup') this.uses++;
    if (lp.mode === 'mine') this.mine = false;
    this.lookPtr = null;
  }
  /** A touch button that's held (jump, sneak, fly). */
  bindHold(el: HTMLElement, on: (down: boolean) => void) {
    const down = (e: PointerEvent) => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); on(true); try { el.setPointerCapture(e.pointerId); } catch { /* */ } };
    const up = (e: PointerEvent) => { e.preventDefault(); el.classList.remove('down'); on(false); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  touchJump(down: boolean) {
    if (down) {
      this.jumpPressed = true;
      const now = performance.now();
      if (now - this.lastJumpTap < 320) this.actions.push('fly');
      this.lastJumpTap = now;
    }
    this.jump = down;
  }

  // ---------------------------------------------------------------- controller
  pollPad(dt: number) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = Array.from(pads).find(g => g && g.connected);
    if (!p) return;
    const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
    const b = (i: number) => !!p.buttons[i]?.pressed;
    const pressed = (i: number) => b(i) && !this.padPrev[i];
    const lx = dz(p.axes[0] ?? 0), ly = dz(p.axes[1] ?? 0), rx = dz(p.axes[2] ?? 0), ry = dz(p.axes[3] ?? 0);
    if (lx || ly || this.padMoving) { this.move.x = lx; this.move.z = -ly; this.padMoving = !!(lx || ly); }
    this.look.dx += rx * dt * 2.6 * prefs.sensitivity;
    this.look.dy += ry * dt * 2.0 * prefs.sensitivity * (prefs.invertY ? -1 : 1);
    if (pressed(0)) { this.jumpPressed = true; const now = performance.now(); if (now - this.lastJumpTap < 300) this.actions.push('fly'); this.lastJumpTap = now; }
    if (b(0) || this.padPrev[0]) this.jump = b(0);
    if (b(1) !== !!this.padPrev[1]) this.sneak = b(1);
    if (b(10) !== !!this.padPrev[10]) this.sprint = b(10);
    if (b(7)) { if (!this.mine) this.mine = true; } else if (this.padPrev[7]) this.mine = false;
    if (pressed(6)) { this.uses++; }
    this.useHeld = b(6);
    if (pressed(4)) this.hotbarDelta -= 1;
    if (pressed(5)) this.hotbarDelta += 1;
    if (pressed(3)) this.actions.push('inventory');
    if (pressed(9)) this.actions.push('escape');
    if (pressed(2)) this.actions.push('drop');
    if (pressed(11)) this.actions.push('view'); // right stick click: change the camera view
    this.flyUp = b(0); this.flyDown = b(1);
    this.padPrev = p.buttons.map(x => x.pressed);
  }
  private padMoving = false;

  destroy() { this.ac.abort(); this.exitLock(); }
  /** Forget everything held (when a menu opens). */
  release() {
    this.mine = false; this.uses = 0; this.useHeld = false; this.jump = false; this.sneak = false; this.sprint = false;
    this.move.x = 0; this.move.z = 0; this.flyUp = false; this.flyDown = false;
    this.keys.clear();
    if (this.lookPtr) clearTimeout(this.lookPtr.timer);
    this.lookPtr = null; this.stick = null;
    this.dpadReset();
  }
  endFrame() {
    this.look.dx = 0; this.look.dy = 0; this.jumpPressed = false; this.hotbarDelta = 0; this.hotbarPick = -1;
  }
}
