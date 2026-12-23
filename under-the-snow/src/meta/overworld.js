// THE MAP: the mountain, with a path of levels winding up it from the camp at its foot. A small
// figure stands at the level you last chose and walks to the one you tap (or use the arrow keys;
// Enter opens it). Locked levels show what they need; played ones show how many you've saved.
import { lockOf, needsOf, sorted, statusOf, totalSaved, zoneName, zoneOf } from './progress.js';
import { persist, save } from './save.js';
import { menuButton } from './metamenu.js';
import { clear, el, screen } from './ui.js';

export const NODE_GAP = 118;         // px of path between one level and the next
export const WALK_TIME = 0.42;       // seconds the figure takes from one level to the next
const ZONE_TINT = { pines: '#3f6b57', lake: '#5b8fb5', station: '#8a7fa8', glacier: '#6fa3b8', summit: '#b9c6d6', mountain: '#6d8198' };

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

function drawMountain(w, h) {
  const d = Math.min(2, window.devicePixelRatio || 1);
  cvs.width = w * d; cvs.height = h * d; cvs.style.width = w + 'px'; cvs.style.height = h + 'px';
  const x = cvs.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0);
  const sky = x.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, '#1f2d44'); sky.addColorStop(0.55, '#5d7696'); sky.addColorStop(1, '#b9c9da');
  x.fillStyle = sky; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(255,255,255,${0.25 + (i % 5) * 0.12})`; x.fillRect((i * 97) % w, (i * 53) % (h * 0.45), 1.4, 1.4); }
  const cx = w / 2, top = 34, foot = h - 20;
  // far ridges
  x.fillStyle = '#44597a'; x.beginPath(); x.moveTo(0, h * 0.5); x.lineTo(w * 0.22, h * 0.3); x.lineTo(w * 0.4, h * 0.46); x.lineTo(0, h); x.fill();
  x.beginPath(); x.moveTo(w, h * 0.42); x.lineTo(w * 0.8, h * 0.24); x.lineTo(w * 0.6, h * 0.44); x.lineTo(w, h); x.fill();
  // the mountain, in bands of its zones from the foot up
  const edge = (y, side) => cx + side * ((y - top) / (foot - top)) * w * 0.72;
  const body = () => { x.beginPath(); x.moveTo(cx, top); x.lineTo(edge(foot, 1), foot); x.lineTo(w + 40, h); x.lineTo(-40, h); x.lineTo(edge(foot, -1), foot); x.closePath(); };
  body(); x.fillStyle = '#dfe7ef'; x.fill();
  x.save(); body(); x.clip();
  let lastY = h, prevZone = null;
  nodes.forEach((nd, i) => {
    if (!nd.lv) return;
    const z = zoneOf(nd.lv);
    if (z !== prevZone) {
      const y0 = nd.y + NODE_GAP * 0.5;
      if (prevZone !== null) { x.fillStyle = ZONE_TINT[prevZone] || ZONE_TINT.mountain; x.globalAlpha = 0.34; x.fillRect(0, y0, w, lastY - y0); x.globalAlpha = 1; }
      lastY = y0; prevZone = z;
    }
  });
  if (prevZone !== null) { x.fillStyle = ZONE_TINT[prevZone] || ZONE_TINT.mountain; x.globalAlpha = 0.34; x.fillRect(0, 0, w, lastY); x.globalAlpha = 1; }
  // shaded side and snow cap
  x.fillStyle = 'rgba(60,84,120,.26)'; x.beginPath(); x.moveTo(cx, top); x.lineTo(cx + w * 0.1, h * 0.5); x.lineTo(cx - w * 0.04, h); x.lineTo(w + 40, h); x.lineTo(edge(foot, 1), foot); x.fill();
  x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(cx, top);
  const capY = top + Math.min(150, (foot - top) * 0.2);
  x.lineTo(edge(capY, 1), capY); x.lineTo(cx + 26, capY - 16); x.lineTo(cx + 8, capY + 12); x.lineTo(cx - 14, capY - 12); x.lineTo(cx - 34, capY + 8); x.lineTo(edge(capY, -1), capY); x.fill();
  // pines on the lower slopes
  for (let i = 0; i < 46; i++) {
    const py = foot - ((i * 71) % Math.max(60, (foot - top) * 0.55)), half = ((py - top) / (foot - top)) * w * 0.66;
    const px = cx + (((i * 137) % 200) / 100 - 1) * half, s = 7 + (i % 4) * 2;
    x.fillStyle = 'rgba(30,74,60,.75)'; x.beginPath(); x.moveTo(px, py - s * 2); x.lineTo(px + s * 0.7, py); x.lineTo(px - s * 0.7, py); x.fill();
  }
  x.restore();
  // the path
  x.lineCap = 'round'; x.lineJoin = 'round';
  for (const [col, wid, dash] of [['rgba(22,32,44,.55)', 7, []], ['#f4e3b4', 3.5, [2, 9]]]) {
    x.strokeStyle = col; x.lineWidth = wid; x.setLineDash(dash); x.beginPath();
    nodes.forEach((nd, i) => {
      if (!i) { x.moveTo(nd.x, nd.y); return; }
      const p = nodes[i - 1]; x.bezierCurveTo(p.x, p.y - NODE_GAP * 0.5, nd.x, nd.y + NODE_GAP * 0.5, nd.x, nd.y);
    });
    x.stroke();
  }
  x.setLineDash([]);
}

// the small figure, drawn over the map at its place on the path
let figEl = null;
function placeFigure() {
  if (!figEl) { figEl = el('div', { class: 'mFig', 'aria-hidden': 'true' }, el('i'), el('b')); }
  if (figEl.parentNode !== world) world.append(figEl);
  const a = nodes[fig.from] || nodes[0], b = nodes[fig.i] || nodes[0], k = fig.k, e = k * k * (3 - 2 * k);
  figEl.style.left = a.x + (b.x - a.x) * e + 'px';
  figEl.style.top = a.y + (b.y - a.y) * e - Math.sin(k * Math.PI * (Math.abs(fig.i - fig.from) * 2 || 1)) * 4 + 'px';
  figEl.classList.toggle('walking', k < 1);
}
function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (fig.k < 1) { fig.k = Math.min(1, fig.k + dt / (WALK_TIME * Math.max(1, Math.abs(fig.i - fig.from)))); placeFigure(); }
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
