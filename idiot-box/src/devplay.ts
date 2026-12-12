// Dev-only test robot: plays a level's `test` recipe with real (synthetic) pointer events, so every
// box can be checked as solvable without a person. Loaded only by the Vite dev server.
import * as THREE from 'three';
import type { Game, LevelDef, LevelRun, Step } from './types';
import type { Stage } from './stage';

interface Ctx { game: Game; LEVELS: LevelDef[]; loadLevel(i: number): void; stage: Stage; getRun(): LevelRun | null; isSolved(): boolean }

export function installDevPlay(ctx: Ctx) {
  const { stage, game } = ctx;
  const canvas = stage.renderer.domElement;
  let pid = 100;
  const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
  const ev = (type: string, x: number, y: number, id: number) =>
    canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, isPrimary: true, pointerType: 'touch' }));

  const visibleChain = (o: THREE.Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  const ray = new THREE.Raycaster();
  /** The part a screen point would touch (same rules as the game's own picking). */
  function pickAt(x: number, y: number): string | null {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), stage.camera);
    for (const h of ray.intersectObject(stage.world, true)) {
      if ((h.object as THREE.LineSegments).isLineSegments || !visibleChain(h.object)) continue;
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.part === undefined && o !== stage.world) o = o.parent;
      return (o && o.userData.part) ?? 'box';
    }
    return null;
  }
  /** A screen point that really touches the part: tries its centre, then points across its bounds. */
  function partPos(name: string): { x: number; y: number } {
    const objs: THREE.Object3D[] = [];
    stage.world.traverse(o => { if (o.userData.part === name && visibleChain(o)) objs.push(o); });
    if (!objs.length) throw new Error(`no visible part "${name}"`);
    for (const o of objs) {
      const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
      const tries = [c];
      for (const f of [0.3, 0.42]) for (const [a, b2, d] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1]]) tries.push(c.clone().add(new THREE.Vector3(a * s.x * f, b2 * s.y * f, d * s.z * f)));
      for (const p of tries) { const sp = game.toScreen(p); if (pickAt(sp.x, sp.y) === name) return sp; }
    }
    throw new Error(`part "${name}" can't be touched from here`);
  }
  const bg = () => ({ x: 12, y: innerHeight * 0.2 });

  async function stroke(pts: { x: number; y: number }[], ms: number) {
    const id = ++pid;
    ev('pointerdown', pts[0].x, pts[0].y, id);
    for (let i = 1; i < pts.length; i++) { await sleep(ms / pts.length); ev('pointermove', pts[i].x, pts[i].y, id); }
    const l = pts[pts.length - 1];
    ev('pointerup', l.x, l.y, id);
  }
  const line = (a: { x: number; y: number }, dx: number, dy: number, n = 14) =>
    Array.from({ length: n + 1 }, (_, i) => ({ x: a.x + (dx * i) / n, y: a.y + (dy * i) / n }));

  async function tapAt(p: { x: number; y: number }) { const id = ++pid; ev('pointerdown', p.x, p.y, id); await sleep(40); ev('pointerup', p.x, p.y, id); }
  const click = (sel: string) => (document.querySelector(sel) as HTMLElement).click();

  async function step(s: Step) {
    if ('tap' in s) await tapAt(s.tap ? partPos(s.tap) : s.at ? { x: s.at[0] * innerWidth, y: s.at[1] * innerHeight } : bg());
    else if ('taps' in s) for (let i = 0; i < s.n; i++) { await tapAt(partPos(s.taps)); await sleep(s.gap ?? 110); }
    else if ('drag' in s) await stroke(line(partPos(s.drag), s.dx, s.dy), s.ms ?? 320);
    else if ('dragTo' in s) { const a = partPos(s.dragTo), b = partPos(s.to); await stroke(line(a, b.x - a.x, b.y - a.y, 20), 500); }
    else if ('circle' in s) {
      const p = partPos(s.circle), r = 45, d = s.dir ?? 1, n = Math.round(24 * s.turns);
      const pts = Array.from({ length: n + 1 }, (_, i) => { const a = (i / 24) * Math.PI * 2 * d; return s.around ? { x: p.x + Math.cos(a) * 70, y: p.y + Math.sin(a) * 70 } : { x: p.x - r + Math.cos(a) * r, y: p.y + Math.sin(a) * r }; });
      await stroke(s.around ? [p, ...pts] : pts, n * 14); // "around" starts on the part, then circles its centre
    } else if ('hold' in s) { const p = partPos(s.hold), id = ++pid; ev('pointerdown', p.x, p.y, id); await sleep(s.ms); ev('pointerup', p.x, p.y, id); }
    else if ('spin' in s) await stroke(line(partPos('box'), s.spin[0], s.spin[1], 30), s.ms ?? 600);
    else if ('orbit' in s) await stroke(line(bg(), s.orbit, 0, 30), 500);
    else if ('wait' in s) await sleep(s.wait);
    else if ('swipe' in s) await stroke(line(s.from ? partPos(s.from) : partPos('box'), s.swipe[0], s.swipe[1], 6), 0); // one burst: headless timers are too coarse for a timed swipe
    else if ('hud' in s) click({ hint: '#hintBtn', telly: '#tellyBtn', title: '#titleBtn', mute: '#muteBtn' }[s.hud]);
    else if ('remote' in s) for (const k of s.remote) { click(k === 'POWER' ? '#powerBtn' : `#remoteKeys [data-k="${k}"]`); await sleep(120); }
    else if ('rub' in s) { const p = partPos(s.rub); for (let i = 0; i < (s.n ?? 8); i++) { await stroke(line({ x: p.x - 40, y: p.y }, 80, 0, 8), 120); await stroke(line({ x: p.x + 40, y: p.y }, -80, 0, 8), 120); } }
    else if ('shake' in s) { const p = partPos('box'); const id = ++pid; ev('pointerdown', p.x, p.y, id); for (let i = 0; i < s.shake; i++) { for (const dx of [70, -70]) { await sleep(25); ev('pointermove', p.x + dx, p.y, id); } } ev('pointerup', p.x, p.y, id); }
    await sleep(150);
  }

  async function playLevel(i: number) {
    const errors: string[] = [];
    const onErr = (e: ErrorEvent) => errors.push(e.message);
    window.addEventListener('error', onErr);
    ctx.loadLevel(i);
    await sleep(400);
    try { for (const s of ctx.LEVELS[i].test) await step(s); } catch (e) { errors.push(String(e)); }
    for (let t = 0; t < 60 && !ctx.isSolved(); t++) await sleep(100);
    window.removeEventListener('error', onErr);
    return { i: i + 1, id: ctx.LEVELS[i].id, solved: ctx.isSolved(), host: document.getElementById('hostText')!.textContent, errors };
  }

  (window as unknown as { __ib: unknown }).__ib = {
    game, LEVELS: ctx.LEVELS, loadLevel: ctx.loadLevel, stage, step, playLevel,
    get run() { return ctx.getRun(); }, get solved() { return ctx.isSolved(); },
  };
}
