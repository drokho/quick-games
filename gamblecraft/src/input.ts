// Controls for every device:
//  - Computer: mouse look (pointer lock), WASD, left click mine/hit, right click place/use.
//  - Touch: left thumb joystick, drag anywhere else to look, tap to place/use/hit, hold to mine.
//  - Game controller: sticks, triggers, bumpers.

export interface Tap { sx: number | null; sy: number | null }

export const prefs = { sensitivity: 1, invertY: false, autoJump: true, controlSize: 1 };

export class Input {
  move = { x: 0, z: 0 };
  look = { dx: 0, dy: 0 };
  jump = false;
  jumpPressed = false;
  sneak = false;
  sprint = false;
  /** Mining/hitting: held, at a screen point (null = crosshair). */
  mine: Tap | null = null;
  /** Taps to place/use (screen point or crosshair). */
  uses: Tap[] = [];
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
  stickEl!: HTMLDivElement; knobEl!: HTMLDivElement;

  constructor(public canvas: HTMLCanvasElement, public layer: HTMLElement) {
    this.touch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    addEventListener('keydown', e => this.key(e, true), { signal: this.ac.signal });
    addEventListener('keyup', e => this.key(e, false), { signal: this.ac.signal });
    addEventListener('blur', () => { this.keys.clear(); this.mine = null; this.useHeld = false; this.syncKeys(); }, { signal: this.ac.signal });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    layer.addEventListener('contextmenu', e => e.preventDefault());

    // mouse
    layer.addEventListener('mousedown', e => {
      if (!this.enabled || this.isTouchEvent) return;
      if (!this.locked) { this.requestLock(); return; }
      if (e.button === 0) this.mine = { sx: null, sy: null };
      else if (e.button === 2) { this.uses.push({ sx: null, sy: null }); this.useHeld = true; }
      else if (e.button === 1) { this.actions.push('pick'); e.preventDefault(); }
    });
    addEventListener('mouseup', e => {
      if (e.button === 0) this.mine = null;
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
    this.makeStick();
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
  private makeStick() {
    this.stickEl = document.createElement('div');
    this.stickEl.className = 'stick';
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'knob';
    this.stickEl.appendChild(this.knobEl);
    this.layer.appendChild(this.stickEl);
  }
  private pdown(e: PointerEvent) {
    if (e.pointerType === 'mouse') { this.isTouchEvent = false; return; }
    this.isTouchEvent = true;
    this.touch = true;
    if (!this.enabled) return;
    e.preventDefault();
    const w = innerWidth, h = innerHeight;
    if (!this.stick && e.clientX < w * 0.42 && e.clientY > h * 0.3) {
      this.stick = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      this.stickEl.style.display = 'block';
      this.stickEl.style.left = e.clientX + 'px';
      this.stickEl.style.top = e.clientY + 'px';
      this.knobEl.style.transform = 'translate(-50%,-50%)';
      try { this.layer.setPointerCapture(e.pointerId); } catch { /* fine */ }
      return;
    }
    if (this.lookPtr) return;
    const lp = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), mode: 'pending' as 'pending' | 'look' | 'mine', timer: 0 };
    lp.timer = window.setTimeout(() => {
      if (this.lookPtr === lp && lp.mode === 'pending') { lp.mode = 'mine'; this.mine = { sx: lp.x, sy: lp.y }; }
    }, 260);
    this.lookPtr = lp;
    try { this.layer.setPointerCapture(e.pointerId); } catch { /* fine */ }
  }
  private pmove(e: PointerEvent) {
    if (e.pointerType === 'mouse') return;
    if (this.stick && e.pointerId === this.stick.id) {
      const r = 52 * prefs.controlSize;
      let dx = e.clientX - this.stick.ox, dy = e.clientY - this.stick.oy;
      const d = Math.hypot(dx, dy);
      if (d > r) { dx *= r / d; dy *= r / d; }
      this.knobEl.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      this.move.x = dx / r; this.move.z = -dy / r;
      this.sprint = d > r * 1.25;
      return;
    }
    const lp = this.lookPtr;
    if (!lp || e.pointerId !== lp.id) return;
    const dx = e.clientX - lp.x, dy = e.clientY - lp.y;
    lp.x = e.clientX; lp.y = e.clientY;
    if (lp.mode === 'pending' && Math.hypot(lp.x - lp.sx, lp.y - lp.sy) > 10) { lp.mode = 'look'; clearTimeout(lp.timer); }
    if (lp.mode === 'look') {
      const s = 0.0065 * prefs.sensitivity;
      this.look.dx += dx * s;
      this.look.dy += dy * s * (prefs.invertY ? -1 : 1);
    } else if (lp.mode === 'mine' && this.mine) { this.mine.sx = lp.x; this.mine.sy = lp.y; }
  }
  private pup(e: PointerEvent) {
    if (e.pointerType === 'mouse') return;
    if (this.stick && e.pointerId === this.stick.id) {
      this.stick = null;
      this.stickEl.style.display = 'none';
      this.move.x = 0; this.move.z = 0; this.sprint = false;
      return;
    }
    const lp = this.lookPtr;
    if (!lp || e.pointerId !== lp.id) return;
    clearTimeout(lp.timer);
    if (lp.mode === 'pending' && e.type === 'pointerup') this.uses.push({ sx: lp.sx, sy: lp.sy });
    if (lp.mode === 'mine') this.mine = null;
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
    if (b(7)) { if (!this.mine) this.mine = { sx: null, sy: null }; } else if (this.padPrev[7]) this.mine = null;
    if (pressed(6)) { this.uses.push({ sx: null, sy: null }); }
    this.useHeld = b(6);
    if (pressed(4)) this.hotbarDelta -= 1;
    if (pressed(5)) this.hotbarDelta += 1;
    if (pressed(3)) this.actions.push('inventory');
    if (pressed(9)) this.actions.push('escape');
    if (pressed(2)) this.actions.push('drop');
    this.flyUp = b(0); this.flyDown = b(1);
    this.padPrev = p.buttons.map(x => x.pressed);
  }
  private padMoving = false;

  destroy() { this.ac.abort(); this.exitLock(); }
  /** Forget everything held (when a menu opens). */
  release() {
    this.mine = null; this.uses = []; this.useHeld = false; this.jump = false; this.sneak = false; this.sprint = false;
    this.move.x = 0; this.move.z = 0; this.flyUp = false; this.flyDown = false;
    this.keys.clear();
    if (this.lookPtr) clearTimeout(this.lookPtr.timer);
    this.lookPtr = null; this.stick = null;
    if (this.stickEl) this.stickEl.style.display = 'none';
  }
  endFrame() {
    this.look.dx = 0; this.look.dy = 0; this.jumpPressed = false; this.hotbarDelta = 0; this.hotbarPick = -1;
  }
}
