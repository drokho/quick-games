import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import './style.css';
import * as THREE from 'three';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { createStage } from './stage';
import { makePrize } from './box';
import { CHANNELS, LEVELS } from './levels';
import { initAudio, isMuted, resumeAudio, setMuted, sfx, suspendAudio } from './audio';
import { loadProgress, progress, saveProgress } from './save';
import type { Game, LevelRun } from './types';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = createStage($('app'));
window.addEventListener('resize', () => stage.resize());

// ---------------------------------------------------------------- level state
let levelIndex = 0;
let loadId = 0; // bumps on every level load, so a late win screen from the last box never shows
let run: LevelRun | null = null;
let solved = false;
let hintsUsed = 0;
let levelTime = 0;
let spinYaw = 0, spinPitch = 0, spinLocked = false;
const tweens: { t: number; dur: number; fn: (t: number) => void; done?: () => void }[] = [];
const channelOf = (i: number) => Math.floor(i / 10);

// ---------------------------------------------------------------- host (Telly)
let talkTimer: ReturnType<typeof setTimeout> | undefined;
function say(text: string) {
  $('hostText').textContent = text;
  const telly = $('tellyBtn');
  telly.classList.add('talk');
  clearTimeout(talkTimer);
  talkTimer = setTimeout(() => telly.classList.remove('talk'), 300 + text.length * 35);
}
const generic = ['Nope.', 'Not like that.', 'Good try!', 'Hmm, no.', 'Nice try, but no.'];

// ---------------------------------------------------------------- the game API levels use
const ray = new THREE.Raycaster();
const ndc = (x: number, y: number) => {
  const r = stage.renderer.domElement.getBoundingClientRect();
  return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
};
let remoteKey: ((k: string) => void) | undefined;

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
    const y0 = from.y, myLoad = loadId;
    tween(1.2, t => { star.position.y = y0 + 1.3 * (1 - Math.pow(1 - t, 3)); star.rotation.y = t * Math.PI * 4; star.scale.setScalar(0.4 + t * 0.9); },
      () => { setTimeout(() => { star.removeFromParent(); if (myLoad === loadId && run) showWin(); }, 350); });
  },
  holdSpin(lock) { spinLocked = lock; },
  showRemote(onPower, onKey) {
    remoteKey = onKey;
    $('remote').hidden = false;
    $('powerBtn').onclick = () => { sfx('click'); onPower(); };
  },
  hideRemote() { $('remote').hidden = true; remoteKey = undefined; },
  toScreen(p) {
    const v = p.clone().project(stage.camera);
    const r = stage.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  },
  toPlane(x, y, planeY) {
    ray.setFromCamera(ndc(x, y), stage.camera);
    const hit = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY), hit) ? hit : null;
  },
  get solved() { return solved; },
  get muted() { return isMuted(); },
};

function tween(dur: number, fn: (t: number) => void, done?: () => void) {
  tweens.push({ t: 0, dur, fn, done });
}

// ---------------------------------------------------------------- loading a level
function loadLevel(i: number) {
  levelIndex = i;
  loadId++;
  const def = LEVELS[i];
  stage.world.clear();
  tweens.length = 0;
  solved = false; hintsUsed = 0; levelTime = 0; freeHint = false;
  spinYaw = 0; spinPitch = 0; spinLocked = false;
  stage.orbit.yaw = 0;
  stage.setBackground(def.sky[0], def.sky[1]);
  $('hud').hidden = false; $('host').hidden = false;
  $('menu').hidden = true; $('win').hidden = true; game.hideRemote();
  $('lvNum').textContent = `Channel ${channelOf(i) + 1} · Box ${i + 1}`;
  $('lvName').textContent = def.name;
  $('hintLeft').textContent = '3';
  $('hintBtn').classList.remove('glow');
  run = def.build(game);
  stage.world.add(run.root);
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
function pick(x: number, y: number): string | null {
  ray.setFromCamera(ndc(x, y), stage.camera);
  for (const h of ray.intersectObject(stage.world, true)) {
    if ((h.object as THREE.LineSegments).isLineSegments || !h.object.visible) continue;
    let o: THREE.Object3D | null = h.object;
    let hidden = false;
    while (o && o.userData.part === undefined && o !== stage.world) { if (!o.visible) hidden = true; o = o.parent; }
    if (hidden || (o && !o.visible)) continue;
    return (o && o.userData.part) ?? 'box';
  }
  return null;
}

type Mode = 'pending' | 'part' | 'spin' | 'orbit' | 'hold';
let ptr: null | { id: number; x0: number; y0: number; x: number; y: number; t0: number; part: string | null; mode: Mode; overBox: boolean; trail: { x: number; y: number; t: number }[] } = null;
const canvas = stage.renderer.domElement;

canvas.addEventListener('pointerdown', e => {
  initAudio();
  if (!run || ptr) return;
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or already-ended pointer */ }
  const part = pick(e.clientX, e.clientY);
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
  if (!ptr.overBox && pick(ptr.x, ptr.y) !== null) ptr.overBox = true;
  if (ptr.mode === 'pending' && Math.hypot(tx, ty) > 10) {
    if (ptr.part && run.dragParts?.includes(ptr.part)) ptr.mode = 'part';
    else if (ptr.part && run.spin && !spinLocked) ptr.mode = 'spin';
    else ptr.mode = 'orbit';
    hideHold();
  }
  if (solved) return;
  if (ptr.mode === 'part' && ptr.part) run.onDrag?.(ptr.part, dx, dy, tx, ty, ptr.x, ptr.y);
  else if (ptr.mode === 'spin' && !spinLocked) {
    spinYaw += dx * 0.012; spinPitch += dy * 0.012;
    applySpin();
    run.onSpinDrag?.(dx, dy);
    run.onSpin?.(new THREE.Vector3(0, 1, 0).applyQuaternion(run.spin!.quaternion));
  } else if (ptr.mode === 'orbit') {
    stage.orbit.yaw -= dx * 0.008;
    applySpin();
    const y = ((stage.orbit.yaw % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2) - Math.PI;
    run.onOrbit?.(y);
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
  else if (p.mode === 'part' && p.part) run.onDragEnd?.(p.part, tx, ty, dt);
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

// ---------------------------------------------------------------- HUD: hints, Telly, title, mute
let freeHint = false;
$('hintBtn').addEventListener('click', () => {
  if (!run || solved) return;
  initAudio();
  if (run.onHint?.(hintsUsed + 1) === true) { freeHint = true; return; }
  const hints = LEVELS[levelIndex].hints;
  hintsUsed = Math.min(3, hintsUsed + 1);
  sfx('hint');
  say(`Hint ${hintsUsed}: ${hints[hintsUsed - 1]}`);
  $('hintLeft').textContent = String(3 - hintsUsed);
  $('hintBtn').classList.remove('glow');
});
$('tellyBtn').addEventListener('click', () => {
  initAudio();
  if (run && !solved && run.onTelly?.() === true) return;
  if (run && !solved) { sfx('tap'); say(['Hey, that tickles!', "I'm just the host!", "Don't look at me, look at the box!"][Math.floor(Math.random() * 3)]); }
});
$('titleBtn').addEventListener('click', () => {
  initAudio();
  if (run && !solved && run.onTitle?.() === true) return;
  sfx('tap');
});
const paintMute = () => { $('muteBtn').textContent = isMuted() ? '🔇' : '🔊'; $('muteBtn').setAttribute('aria-label', isMuted() ? 'Unmute sound' : 'Mute sound'); };
$('muteBtn').addEventListener('click', () => {
  initAudio();
  setMuted(!isMuted()); paintMute();
  run?.onMute?.(isMuted());
});
$('remoteKeys').addEventListener('click', e => {
  const k = (e.target as HTMLElement).closest('button')?.dataset.k;
  if (k) { sfx('click'); remoteKey?.(k); }
});
$('remoteClose').addEventListener('click', () => game.hideRemote());

// ---------------------------------------------------------------- win screen and menu
function starsFor(h: number) { return Math.max(1, 3 - h); }

function showWin() {
  const def = LEVELS[levelIndex];
  const stars = starsFor(hintsUsed);
  progress.stars[def.id] = Math.max(progress.stars[def.id] ?? 0, stars);
  void saveProgress();
  const lastOfAll = levelIndex === LEVELS.length - 1;
  const lastOfChannel = levelIndex % 10 === 9;
  $('winEmoji').textContent = def.icon;
  $('winTitle').textContent = lastOfAll ? 'ALL 100 BOXES OPENED!' : lastOfChannel ? `Channel ${channelOf(levelIndex) + 1} complete!` : 'Opened!';
  $('winText').textContent = def.winText;
  $('winStars').textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
  $('nextBtn').textContent = lastOfAll ? 'Back to the channel list' : lastOfChannel ? 'Next channel' : 'Next box';
  $('toMenuBtn').hidden = lastOfAll;
  $('win').hidden = false;
}
$('nextBtn').addEventListener('click', () => { sfx('tap'); if (levelIndex < LEVELS.length - 1) loadLevel(levelIndex + 1); else showMenu(); });
$('toMenuBtn').addEventListener('click', () => { sfx('tap'); showMenu(channelOf(levelIndex)); });
$('menuBtn').addEventListener('click', () => { sfx('tap'); showMenu(channelOf(levelIndex)); });

const unlocked = (i: number) => i === 0 || (progress.stars[LEVELS[i - 1].id] ?? 0) > 0;
let menuChannel = 0;
function showMenu(ch?: number) {
  run = null;
  stage.world.clear();
  $('hud').hidden = true; $('host').hidden = true; $('win').hidden = true; game.hideRemote();
  if (ch === undefined) {
    // open on the channel with the first unopened box
    const next = LEVELS.findIndex((l, i) => unlocked(i) && !progress.stars[l.id]);
    ch = channelOf(next < 0 ? LEVELS.length - 1 : next);
  }
  menuChannel = ch;
  const c = CHANNELS[ch];
  $('chanName').textContent = `Channel ${ch + 1}: ${c.name}`;
  ($('chanPrev') as HTMLButtonElement).disabled = ch === 0;
  ($('chanNext') as HTMLButtonElement).disabled = ch === CHANNELS.length - 1;
  const grid = $('grid'); grid.innerHTML = ''; grid.classList.add('ten');
  c.levels.forEach((def, j) => {
    const i = ch! * 10 + j;
    const s = progress.stars[def.id] ?? 0;
    const open = unlocked(i);
    const b = document.createElement('button');
    b.className = 'tile' + (s ? ' done' : '') + (open ? '' : ' locked');
    b.innerHTML = `<span class="ico">${open ? def.icon : '🔒'}</span><span>${i + 1}</span><span class="st">${s ? '★'.repeat(s) : ''}</span>`;
    b.setAttribute('aria-label', open ? `Box ${i + 1}: ${def.name}` : `Box ${i + 1}, locked`);
    b.disabled = !open;
    b.onclick = () => { initAudio(); sfx('tap'); loadLevel(i); };
    grid.appendChild(b);
  });
  const total = LEVELS.reduce((n, l) => n + (progress.stars[l.id] ?? 0), 0);
  $('starsTotal').textContent = `★ ${total} / ${LEVELS.length * 3}`;
  $('menu').hidden = false;
}
$('chanPrev').addEventListener('click', () => { sfx('tap'); showMenu(Math.max(0, menuChannel - 1)); });
$('chanNext').addEventListener('click', () => { sfx('tap'); showMenu(Math.min(CHANNELS.length - 1, menuChannel + 1)); });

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
    if (levelTime > 25 && hintsUsed === 0 && !solved && !freeHint) $('hintBtn').classList.add('glow');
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
  paintMute();
  showMenu();
  requestAnimationFrame(frame);
  if (import.meta.env.DEV) {
    const { installDevPlay } = await import('./devplay');
    installDevPlay({ game, LEVELS, loadLevel, stage, getRun: () => run, isSolved: () => solved });
  }
})();
