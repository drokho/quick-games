// THE MAP: the mountain, with a path of levels winding up it from the camp at its foot. A small
// figure stands at the level you last chose and walks to the one you tap (or use the arrow keys;
// Enter opens it). Locked levels show what they need; played ones show how many you've saved.
import { lockOf, needsOf, sorted, statusOf, totalSaved, zoneName, zoneOf } from './progress.js';
import { persist, save } from './save.js';
import { menuButton } from './metamenu.js';
import { clear, el, screen } from './ui.js';
import mapUrl from '../art/gen/map.webp';
import { LOOKS, PHASES, figureCanvasPose } from '../party/figure.js';

export const NODE_GAP = 118;         // px of path between one level and the next
export const WALK_TIME = 0.42;       // seconds the figure takes from one level to the next

let root = null, world = null, cvs = null, panel = null, stat = null, scroller = null;
let levels = [], nodes = [], sel = 0, fig = { i: 0, from: 0, k: 1 }, raf = 0, opts = null, last = 0;

export function initOverworld() {
  root = screen('mMap', 'The mountain');
  stat = el('span', { class: 'mStat', id: 'mMapStat' });
  cvs = el('canvas', { 'aria-hidden': 'true' });
  world = el('div', { class: 'mWorld' }, cvs);
  scroller = el('div', { class: 'mScroll', tabindex: '0' }, world);
  panel = el('div', { class: 'mPanel', id: 'mMapPanel', 'aria-live': 'polite' });
  root.append(el('div', { class: 'mTop' }, el('b', { text: 'The mountain' }), stat, menuButton()), scroller, panel);
  window.addEventListener('resize', () => { if (mapOpen()) layout(); });
}

// where each stop is: the camp at the foot (index 0), then the levels up the mountain
function layout() {
  // (the width of the mountain's own column, which the stylesheet caps and centres: not the whole screen's,
  // or on a wide screen everything is laid out round a centre line far to the right of the column)
  const w = world.clientWidth || Math.min(560, scroller.clientWidth) || 360, vh = scroller.clientHeight || 500;
  const n = levels.length, h = Math.max(vh, 190 + n * NODE_GAP + 120), cx = w / 2;
  world.style.height = h + 'px';
  nodes = [{ camp: true, x: cx, y: h - 78 }];
  levels.forEach((lv, i) => {
    const amp = Math.min(w * 0.27, 120) * (1 - (i / (n + 1)) * 0.55);
    nodes.push({ lv, x: cx + Math.sin(i * 1.9 + 0.7) * amp, y: h - 78 - (i + 1) * NODE_GAP });
  });
  for (const b of world.querySelectorAll('.mNode, .mZoneTag')) b.remove();
  let zone = null;
  nodes.forEach((nd, i) => {
    const st = nd.lv ? statusOf(levels, nd.lv) : null, lock = nd.lv ? lockOf(levels, nd.lv) : null;
    const b = el('button', {
      class: 'mNode' + (nd.camp ? ' camp' : '') + (lock ? ' locked' : '') + (st && st.complete ? ' complete' : '') + (st && st.saved && !st.complete ? ' part' : ''),
      'data-i': i, style: `left:${nd.x}px;top:${nd.y}px`,
      'aria-label': nd.camp ? 'Camp' : `${nd.lv.name}` + (lock ? ', locked' : st.saved ? `, ${st.saved} of ${st.of} saved` : ''),
      onclick: () => choose(i)
    },
      el('b', { text: nd.camp ? '⌂' : lock ? '' : st.complete ? '✓' : String(i) }),
      lock ? el('i', { class: 'mLock', 'aria-hidden': 'true' }) : null,
      el('span', { text: nd.camp ? 'Camp' : lock ? (lock.why === 'needs' ? `needs ${lock.needs}` : 'locked') : st.saved || st.escaped || st.taken ? `${st.saved}/${st.of}` : nd.lv.name }));
    world.append(b);
    if (nd.lv && zoneOf(nd.lv) !== zone) {
      zone = zoneOf(nd.lv);
      // (on the side of the path the level isn't on)
      world.append(el('div', { class: 'mZoneTag', style: `top:${nd.y + NODE_GAP * 0.42}px;${nd.x > cx ? 'left' : 'right'}:8px`, text: zoneName(zone) }));
    }
  });
  drawMountain(w, h);
  mark();
}

// The mountain is a photograph (art/gen/map.webp, 9:16), fitted like `cover` and pinned to the foot,
// so the camp's lights sit by the camp's stop; the path and the stops are drawn over it.
const art = { img: null, ok: false };
function mapArt() {
  if (art.img) return art;
  art.img = new Image(); art.img.decoding = 'async';
  art.img.onload = () => { art.ok = true; if (mapOpen() && world.clientWidth) drawMountain(world.clientWidth, world.clientHeight); };
  art.img.src = mapUrl;
  return art;
}
function drawMountain(w, h) {
  const d = Math.min(2, window.devicePixelRatio || 1);
  cvs.width = w * d; cvs.height = h * d; cvs.style.width = w + 'px'; cvs.style.height = h + 'px';
  const x = cvs.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0);
  x.fillStyle = '#07090d'; x.fillRect(0, 0, w, h);
  const im = mapArt();
  if (im.ok) { const k = Math.max(w / im.img.naturalWidth, h / im.img.naturalHeight), iw = im.img.naturalWidth * k, ih = im.img.naturalHeight * k; x.imageSmoothingQuality = 'high'; const dx = Math.max(w - iw, Math.min(0, w / 2 - 0.56 * iw)), dy = Math.max(h - ih, Math.min(h - ih + 44, h - 78 - 0.875 * ih)); x.drawImage(im.img, dx, dy, iw, ih); }   // (the camp in the picture, at 56% across and 87.5% down, under the camp's stop where the crop allows)
  // darker at the top and the foot so the labels and the stops read
  const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(7,9,13,.55)'); g.addColorStop(0.14, 'rgba(7,9,13,0)'); g.addColorStop(0.9, 'rgba(7,9,13,0)'); g.addColorStop(1, 'rgba(7,9,13,.5)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  // the path
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const [col, wid, dash] of [['rgba(4,6,10,.6)', 7, []], ['rgba(244,227,180,.85)', 3, [2, 9]]]) {
    x.strokeStyle = col; x.lineWidth = wid; x.setLineDash(dash); x.beginPath();
    nodes.forEach((nd, i) => {
      if (!i) { x.moveTo(nd.x, nd.y); return; }
      const p = nodes[i - 1]; x.bezierCurveTo(p.x, p.y - NODE_GAP * 0.5, nd.x, nd.y + NODE_GAP * 0.5, nd.x, nd.y);
    });
    x.stroke();
  }
  x.setLineDash([]);
}

// The figure that shows where you are: the same person you play on the mountain (party/figure.js: the
// large drawing, reduced), standing in the pool of their own flashlight so they read on the dark
// photograph. Standing, they face you; walking between stops they use the walk's twelve pictures,
// seen from behind going up the mountain and from the front coming down.
const FIG_H = 46, FIG_W = 60, FIG_BOX = 78;       // CSS px: how tall the figure stands, and its canvas
let figEl = null, figCv = null, figShown = '', figT = 0;
const figPics = new Map();
function figPic(facing, frame, d) {
  const key = facing + '|' + frame + '|' + d;
  let p = figPics.get(key);
  if (!p) figPics.set(key, p = figureCanvasPose(LOOKS.player, facing, frame, {}, FIG_H / 31 * d));
  return p;
}
function drawFig() {
  const walking = fig.k < 1, d = Math.min(2, window.devicePixelRatio || 1);
  const facing = walking ? (fig.i > fig.from ? 4 : 0) : 0, frame = walking ? Math.floor(figT * 13) % PHASES : 's';
  const key = facing + '|' + frame + '|' + d;
  if (key === figShown) return;
  figShown = key;
  if (figCv.width !== FIG_W * d) { figCv.width = FIG_W * d; figCv.height = FIG_BOX * d; }
  const x = figCv.getContext('2d'); x.clearRect(0, 0, figCv.width, figCv.height);
  let pic; try { pic = figPic(facing, frame, d); } catch (e) { return; }
  x.drawImage(pic.cv, Math.round(FIG_W * d / 2 - pic.ox), Math.round((FIG_BOX - 8) * d - pic.oy));
}
function placeFigure() {
  if (!figEl) { figCv = el('canvas'); figEl = el('div', { class: 'mFig', 'aria-hidden': 'true' }, el('i'), figCv); }
  if (figEl.parentNode !== world) world.append(figEl);
  const a = nodes[fig.from] || nodes[0], b = nodes[fig.i] || nodes[0], k = fig.k, e = k * k * (3 - 2 * k);
  figEl.style.left = a.x + (b.x - a.x) * e + 'px';
  figEl.style.top = a.y + (b.y - a.y) * e + 'px';
  figEl.classList.toggle('walking', k < 1);
  drawFig();
}
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (fig.k < 1) { figT += dt; fig.k = Math.min(1, fig.k + dt / (WALK_TIME * Math.max(1, Math.abs(fig.i - fig.from)))); placeFigure(); }
  raf = mapOpen() ? requestAnimationFrame(tick) : 0;
}

function mark() {
  for (const b of world.querySelectorAll('.mNode')) b.classList.toggle('sel', +b.dataset.i === sel);
  const nd = nodes[sel];
  clear(panel);
  stat.textContent = `Saved ${totalSaved()} · Boosts ${save().stock.boosts} · Parts ${(save().parts.elec || 0) + (save().parts.engine || 0) + (save().parts.scrap || 0)}`;
  if (!nd) return;
  if (nd.camp) {
    panel.append(el('div', {}, el('b', { text: 'Camp' }), el('span', { text: totalSaved() ? `${totalSaved()} people here` : 'Nobody here yet' })),
      el('button', { class: 'mBtn', id: 'mMapGo', text: 'Visit', onclick: () => opts.onCamp() }));
    return;
  }
  const st = statusOf(levels, nd.lv), lock = lockOf(levels, nd.lv);
  const line = lock
    ? (lock.why === 'needs' ? `Locked: needs ${lock.needs} people saved. You have ${lock.have}.` : `Locked: get out of "${lock.prev.name}" first.`)
    : st.complete ? `Everyone saved (${st.of}/${st.of})` : (st.escaped || st.saved || st.taken ? `${st.saved} of ${st.of} saved` : `${st.of} people to find`) + (st.taken ? ` · ${st.taken} taken` : '');
  panel.append(el('div', {}, el('b', { text: nd.lv.name }), el('span', { text: `${zoneName(zoneOf(nd.lv))} · ${line}` })),
    lock ? null : el('button', { class: 'mBtn', id: 'mMapGo', text: 'Briefing', onclick: () => opts.onLevel(nd.lv) }));
}

function choose(i) {
  if (i < 0 || i >= nodes.length) return;
  if (i === sel && fig.k >= 1) { const go = panel.querySelector('#mMapGo'); if (go) go.click(); return; }   // a second tap opens it
  fig.from = fig.k >= 1 ? fig.i : fig.from; fig.i = i; fig.k = fig.from === i ? 1 : 0;
  sel = i;
  save().at = nodes[i].lv ? nodes[i].lv.id : null; persist();
  const b = world.querySelector(`.mNode[data-i="${i}"]`);
  if (b && b.scrollIntoView) b.scrollIntoView({ block: 'center', behavior: 'smooth' });
  mark();
}

// keys: up/right = the next level up, down/left = back down, Enter or Space = open it
export function mapKey(k) {
  if (k === 'ArrowUp' || k === 'ArrowRight' || k === 'w' || k === 'd') choose(Math.min(nodes.length - 1, sel + 1));
  else if (k === 'ArrowDown' || k === 'ArrowLeft' || k === 's' || k === 'a') choose(Math.max(0, sel - 1));
  else if (k === 'Enter' || k === ' ') { const go = panel.querySelector('#mMapGo'); if (go) go.click(); }
  else return false;
  return true;
}

// o: { at: level id to stand at, onLevel(level), onCamp() }
export function showMap(allLevels, o) {
  levels = sorted(allLevels); opts = o;
  root.classList.add('on');
  const at = o.at !== undefined ? o.at : save().at;
  sel = Math.max(0, levels.findIndex(l => l.id === at) + 1);
  if (!at && !totalSaved() && levels.length) sel = 1;      // a new player starts at the first level, not the camp
  fig = { i: sel, from: sel, k: 1 };
  layout(); placeFigure();
  const b = world.querySelector(`.mNode[data-i="${sel}"]`);
  if (b && b.scrollIntoView) b.scrollIntoView({ block: 'center' });
  last = performance.now();
  if (!raf) raf = requestAnimationFrame(tick);
}
export function hideMap() { root.classList.remove('on'); }
export const mapOpen = () => root.classList.contains('on');
// (tests) where things are and what they say
export const mapState = () => ({ sel, nodes: nodes.map((nd, i) => ({ i, camp: !!nd.camp, id: nd.lv ? nd.lv.id : null, x: nd.x, y: nd.y })), walking: fig.k < 1, panel: panel.textContent, stat: stat.textContent, needs: levels.map(needsOf) });
