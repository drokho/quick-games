import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import './style.css';
import * as THREE from 'three';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { createStage } from './stage';
import { makePrize } from './box';
import { LEVELS } from './levels';
import { initAudio, resumeAudio, sfx, suspendAudio } from './audio';
import { loadProgress, progress, saveProgress } from './save';
import type { Game, LevelRun } from './types';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = createStage($('app'));
window.addEventListener('resize', () => stage.resize());

// ---------------------------------------------------------------- level state
let levelIndex = 0;
let run: LevelRun | null = null;
let solved = false;
let hintsUsed = 0;
let levelTime = 0;
let spinYaw = 0, spinPitch = 0, spinLocked = false;
const tweens: { t: number; dur: number; fn: (t: number) => void; done?: () => void }[] = [];

// ---------------------------------------------------------------- host (Telly)
let talkTimer: ReturnType<typeof setTimeout> | undefined;
function say(text: string) {
  $('hostText').textContent = text;
  const telly = document.querySelector('.telly')!;
  telly.classList.add('talk');
  clearTimeout(talkTimer);
  talkTimer = setTimeout(() => telly.classList.remove('talk'), 300 + text.length * 35);
}
const generic = ['Nope.', 'Not like that.', 'Good try!', 'Hmm, no.', 'Nice try, but no.'];

// ---------------------------------------------------------------- the game API levels use
const game: Game = {
  stage,
  say,
  nope(text) {
    sfx('nope');
    say(text ?? generic[Math.floor(Math.random() * generic.length)]);
    const s = run?.spin;
    if (s) tween(0.35, t => { s.rotation.z = Math.sin(t * Math.PI * 4) * 0.06 * (1 - t); });
  },
  sfx,
  tween,
  win(from) {
    if (solved) return;
    solved = true;
    sfx('win');
    const star = makePrize();
    star.position.copy(from);
    star.visible = true;
    stage.world.add(star);
    const y0 = from.y;
    tween(1.2, t => { star.position.y = y0 + 1.3 * (1 - Math.pow(1 - t, 3)); star.rotation.y = t * Math.PI * 4; star.scale.setScalar(0.4 + t * 0.9); },
      () => { setTimeout(() => { star.removeFromParent(); showWin(); }, 350); });
  },
  holdSpin(lock) { spinLocked = lock; },
  showRemote(onPower) {
    $('remote').hidden = false;
    $('powerBtn').onclick = () => { sfx('click'); $('remote').hidden = true; onPower(); };
  },
  get solved() { return solved; },
};

function tween(dur: number, fn: (t: number) => void, done?: () => void) {
  tweens.push({ t: 0, dur, fn, done });
}

// ---------------------------------------------------------------- loading a level
function loadLevel(i: number) {
  levelIndex = i;
  const def = LEVELS[i];
  stage.world.clear();
  tweens.length = 0;
  solved = false; hintsUsed = 0; levelTime = 0;
  spinYaw = 0; spinPitch = 0; spinLocked = false;
  stage.orbit.yaw = 0;
  stage.setBackground(def.sky[0], def.sky[1]);
  run = def.build(game);
  stage.world.add(run.root);
  $('lvNum').textContent = `Box ${i + 1} of ${LEVELS.length}`;
  $('lvName').textContent = def.name;
  $('hintLeft').textContent = '3';
  $('hintBtn').classList.remove('glow');
  $('hud').hidden = false; $('host').hidden = false;
  $('menu').hidden = true; $('win').hidden = true; $('remote').hidden = true;
  say(def.intro);
}

function applySpin() {
  const s = run?.spin;
  if (!s) return;
  const right = new THREE.Vector3(Math.cos(stage.orbit.yaw), 0, -Math.sin(stage.orbit.yaw));
  const q = new THREE.Quaternion().setFromAxisAngle(right, spinPitch).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spinYaw));
  s.quaternion.copy(q);
}

// ---------------------------------------------------------------- input
const ray = new THREE.Raycaster();
function pick(x: number, y: number): { part: string | null } {
  const r = stage.renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), stage.camera);
  for (const h of ray.intersectObject(stage.world, true)) {
    if ((h.object as THREE.LineSegments).isLineSegments) continue;
    let o: THREE.Object3D | null = h.object;
    while (o && o.userData.part === undefined && o !== stage.world) o = o.parent;
    return { part: (o && o.userData.part) ?? 'box' };
  }
  return { part: null };
}

type Mode = 'pending' | 'part' | 'spin' | 'orbit' | 'hold';
let ptr: null | { id: number; x0: number; y0: number; x: number; y: number; t0: number; part: string | null; mode: Mode; overBox: boolean; trail: { x: number; y: number; t: number }[] } = null;
const canvas = stage.renderer.domElement;

canvas.addEventListener('pointerdown', e => {
  initAudio();
  if (!run || ptr) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or already-ended pointer */ }
  const { part } = pick(e.clientX, e.clientY);
  ptr = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), part, mode: 'pending', overBox: part !== null, trail: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
  if (!solved) run.onTouch?.();
});

canvas.addEventListener('pointermove', e => {
  if (!ptr || e.pointerId !== ptr.id || !run) return;
  const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
  ptr.x = e.clientX; ptr.y = e.clientY;
  const now = performance.now();
  ptr.trail.push({ x: ptr.x, y: ptr.y, t: now });
  while (ptr.trail.length > 2 && now - ptr.trail[0].t > 160) ptr.trail.shift();
  const tx = ptr.x - ptr.x0, ty = ptr.y - ptr.y0;
  if (!ptr.overBox && pick(ptr.x, ptr.y).part !== null) ptr.overBox = true;
  if (ptr.mode === 'pending' && Math.hypot(tx, ty) > 10) {
    if (ptr.part && run.dragParts?.includes(ptr.part)) ptr.mode = 'part';
    else if (ptr.part && run.spin && !spinLocked) ptr.mode = 'spin';
    else ptr.mode = 'orbit';
    hideHold();
  }
  if (solved) return;
  if (ptr.mode === 'part' && ptr.part) run.onDrag?.(ptr.part, dx, dy, tx, ty);
  else if (ptr.mode === 'spin' && !spinLocked) {
    spinYaw += dx * 0.012; spinPitch += dy * 0.012;
    applySpin();
    run.onSpin?.(new THREE.Vector3(0, 1, 0).applyQuaternion(run.spin!.quaternion));
  } else if (ptr.mode === 'orbit') {
    stage.orbit.yaw -= dx * 0.008;
    applySpin();
  }
});

const endPointer = (e: PointerEvent) => {
  if (!ptr || e.pointerId !== ptr.id || !run) return;
  const p = ptr; ptr = null;
  hideHold();
  const tx = p.x - p.x0, ty = p.y - p.y0, dist = Math.hypot(tx, ty), dt = performance.now() - p.t0;
  if (solved) return;
  if (p.mode === 'pending' && dt < 450) {
    if (run.onTap?.(p.part) !== true && p.part !== null) game.nope();
    else if (p.part === null) sfx('tap');
  } else if (p.mode === 'hold' && p.part) run.onHoldEnd?.(p.part, dt / 1000);
  else if (p.mode === 'part' && p.part) run.onDragEnd?.(p.part, tx, ty);
  if ((p.mode === 'spin' || p.mode === 'orbit') && dist > 60) {
    // speed over the last ~160 ms of the gesture (px per ms), so a pause before the swing doesn't count
    const a = p.trail[0], z = p.trail[p.trail.length - 1];
    const speed = Math.hypot(z.x - a.x, z.y - a.y) / Math.max(16, z.t - a.t);
    run.onSwipe?.(speed, p.overBox, tx, ty);
  }
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// press-and-hold ring
const holdEl = $('hold'), holdFill = $('holdFill');
function showHold(x: number, y: number, k: number) {
  holdEl.hidden = false; holdEl.style.left = `${x}px`; holdEl.style.top = `${y}px`;
  holdFill.style.strokeDashoffset = String(113.1 * (1 - k));
}
function hideHold() { holdEl.hidden = true; }

// ---------------------------------------------------------------- hints, menu, win screen
$('hintBtn').addEventListener('click', () => {
  if (!run || solved) return;
  const hints = LEVELS[levelIndex].hints;
  hintsUsed = Math.min(3, hintsUsed + 1);
  sfx('hint');
  say(`Hint ${hintsUsed}: ${hints[hintsUsed - 1]}`);
  $('hintLeft').textContent = String(3 - hintsUsed);
  $('hintBtn').classList.remove('glow');
});

function starsFor(h: number) { return Math.max(1, 3 - h); }

function showWin() {
  const def = LEVELS[levelIndex];
  const stars = starsFor(hintsUsed);
  progress.stars[def.id] = Math.max(progress.stars[def.id] ?? 0, stars);
  void saveProgress();
  const last = levelIndex === LEVELS.length - 1;
  $('winEmoji').textContent = last ? '📺' : def.icon;
  $('winTitle').textContent = last ? 'Channel 1 complete!' : 'Opened!';
  $('winText').textContent = def.winText;
  $('winStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('nextBtn').textContent = last ? 'Back to the channel list' : 'Next box';
  $('toMenuBtn').hidden = last;
  $('win').hidden = false;
}
$('nextBtn').addEventListener('click', () => { sfx('tap'); if (levelIndex < LEVELS.length - 1) loadLevel(levelIndex + 1); else showMenu(); });
$('toMenuBtn').addEventListener('click', () => { sfx('tap'); showMenu(); });
$('menuBtn').addEventListener('click', () => { sfx('tap'); showMenu(); });
$('remoteClose').addEventListener('click', () => { $('remote').hidden = true; });

function showMenu() {
  run = null;
  stage.world.clear();
  $('hud').hidden = true; $('host').hidden = true; $('win').hidden = true; $('remote').hidden = true;
  const grid = $('grid'); grid.innerHTML = '';
  let total = 0;
  LEVELS.forEach((def, i) => {
    const s = progress.stars[def.id] ?? 0; total += s;
    const unlocked = i === 0 || (progress.stars[LEVELS[i - 1].id] ?? 0) > 0;
    const b = document.createElement('button');
    b.className = 'tile' + (s ? ' done' : '') + (unlocked ? '' : ' locked');
    b.innerHTML = `<span class="ico">${unlocked ? def.icon : '🔒'}</span><span>${i + 1}</span><span class="st">${s ? '★'.repeat(s) : ''}</span>`;
    b.setAttribute('aria-label', unlocked ? `Box ${i + 1}: ${def.name}` : `Box ${i + 1}, locked`);
    b.disabled = !unlocked;
    b.onclick = () => { initAudio(); sfx('tap'); loadLevel(i); };
    grid.appendChild(b);
  });
  $('starsTotal').textContent = `★ ${total} / ${LEVELS.length * 3}`;
  $('menu').hidden = false;
}

// ---------------------------------------------------------------- loop
let last = performance.now(), clock = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  for (let i = tweens.length - 1; i >= 0; i--) {
    const tw = tweens[i]; tw.t += dt;
    const k = Math.min(1, tw.t / tw.dur);
    tw.fn(k);
    if (k >= 1) { tweens.splice(i, 1); tw.done?.(); }
  }
  if (run) {
    levelTime += dt;
    // the box eases back upright when you let go
    if (!ptr && !spinLocked && Math.abs(spinPitch) > 0.001) { spinPitch *= Math.exp(-dt * 6); applySpin(); }
    // press-and-hold on a hold part
    if (ptr && !solved && ptr.part && run.holdParts?.includes(ptr.part) && (ptr.mode === 'pending' || ptr.mode === 'hold')) {
      const secs = (now - ptr.t0) / 1000;
      if (secs > 0.25) { ptr.mode = 'hold'; showHold(ptr.x, ptr.y, Math.min(1, (secs - 0.25) / 1.25)); run.onHold?.(ptr.part, secs); }
    }
    if (levelTime > 25 && hintsUsed === 0 && !solved) $('hintBtn').classList.add('glow');
    run.update?.(dt, clock);
  }
  stage.render();
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- boot
function safe(fn: () => void) { try { fn(); } catch { /* no host */ } }
safe(() => RundotGameAPI.lifecycles.onPause(() => { suspendAudio(); void saveProgress(); }));
safe(() => RundotGameAPI.lifecycles.onResume(() => resumeAudio()));
document.addEventListener('visibilitychange', () => { if (document.hidden) suspendAudio(); else resumeAudio(); });

(async () => {
  await Promise.all([loadProgress(), document.fonts?.load('700 40px Fredoka').catch(() => undefined)]);
  showMenu();
  requestAnimationFrame(frame);
  if (import.meta.env.DEV) (window as unknown as { __ib: unknown }).__ib = { game, LEVELS, loadLevel, stage, get run() { return run; }, get solved() { return solved; } };
})();
