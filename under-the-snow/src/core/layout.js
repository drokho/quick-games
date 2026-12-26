// Screen layout: drag the on-screen controls around, pinch or slide to resize, fade them.
// This follows Lumen's "Edit layout" (lumen/src/main.js), the standard for the F12 games:
// saved as `hud`: { tall: {...}, wide: {...} } (portrait and landscape keep their own layouts);
// each piece keeps its centre as a fraction of the screen (x, y), a size (s) and an opacity (a),
// all optional, so a piece nobody has touched stays where the stylesheet puts it.
import { track } from './analytics.js';
import { store } from '../run.js';
import { $, clamp } from './util.js';

// piece id -> [element id, the name shown in the editor]. A piece whose element isn't on the page
// (the Radio button, until that feature is in) is skipped. Add a control here to make it editable.
export const PIECES = {
  stick: ['stick', 'Joystick'], boost: ['boost', 'Boost'], throw: ['throw', 'Belt device 1'], dev2: ['dev2', 'Belt device 2'], dev3: ['dev3', 'Belt device 3'], kit: ['kit', 'Health pack'], radio: ['radio', 'Radio'], sled: ['sledBtn', 'Snowmobile'],
  bars: ['hudBars', 'Health and warmth'], icons: ['hudBtns', 'Sound and pause'], party: ['party', 'Team'], fix: ['fixbar', 'Repair bar']
};
export const SIZE_MIN = 0.6, SIZE_MAX = 1.8;   // how small and how large a piece can be made
export const ALPHA_MIN = 0.25;                 // how far a piece can be faded
export const TOP_KEEP = 96;                    // the thumb controls can't be put in the strip the top bars use (px)
const THUMB = ['stick', 'boost', 'throw', 'dev2', 'dev3', 'kit', 'radio', 'sled'];
const EDGE = 4;                                // px a piece keeps from the edge of the screen

export const hudKey = () => innerWidth > innerHeight ? 'wide' : 'tall';
let lay = {}, keyNow = '', edit = null, whenClosed = null;
export const layout = () => lay;
export const editing = () => !!edit;
const elOf = id => $(PIECES[id][0]);
// the pieces that are on this page and switched on (the stick is off while the joystick is floating)
// (a belt place with no device in it is off too: core/hud.js sets data-off)
const live = () => Object.keys(PIECES).filter(id => elOf(id) && !elOf(id).dataset.off);

// the notch and home-bar insets, read from a hidden probe the stylesheet pads with env(safe-area-inset-*)
function safe() {
  const p = $('safeProbe'); if (!p) return { t: 0, r: 0, b: 0, l: 0 };
  const c = getComputedStyle(p), n = v => parseFloat(v) || 0;
  return { t: n(c.paddingTop), r: n(c.paddingRight), b: n(c.paddingBottom), l: n(c.paddingLeft) };
}
// keeps a piece's centre where all of it is on the screen, clear of the insets (and, for the thumb
// controls, below the bars at the top)
function keepOn(id, x, y, s) {
  const e = elOf(id), sf = safe();
  // (a hidden piece has no size: the fixed joystick's comes from its --full, set from the pace settings)
  const full = parseFloat(e.style.getPropertyValue('--full')) || 84;
  const w = (e.offsetWidth || full) * s / 2, h = (e.offsetHeight || full) * s / 2;
  const x0 = sf.l + EDGE + w, x1 = innerWidth - sf.r - EDGE - w;
  const y0 = sf.t + (THUMB.includes(id) ? TOP_KEEP : EDGE) + h, y1 = innerHeight - sf.b - EDGE - h;
  return [x0 > x1 ? innerWidth / 2 : clamp(x, x0, x1), y0 > y1 ? (y0 + y1) / 2 : clamp(y, y0, y1)];
}

export function placeLayout() {
  for (const id of Object.keys(PIECES)) {
    const e = elOf(id); if (!e) continue;
    const o = lay[id] || {}, st = e.style, free = o.x !== undefined, s = o.s || 1;
    e.classList.add('ed'); e.classList.toggle('free', free);
    if (free) {
      const [x, y] = keepOn(id, o.x * innerWidth, o.y * innerHeight, s);
      st.left = `${x}px`; st.top = `${y}px`; st.right = st.bottom = 'auto'; st.translate = '-50% -50%';
    } else st.left = st.top = st.right = st.bottom = st.translate = '';
    st.scale = s !== 1 ? String(s) : '';
    st.filter = o.a !== undefined && o.a < 1 ? `opacity(${o.a})` : '';
  }
}
export function loadLayout() {
  keyNow = hudKey();
  lay = JSON.parse(JSON.stringify(store.get('hud', {})[keyNow] || {}));
  placeLayout();
}
// Settings > Reset to default: forget this orientation's layout
export function resetLayout() {
  const all = store.get('hud', {}); delete all[hudKey()]; store.set('hud', all); loadLayout();
}

function paintEdit() {
  const id = edit.sel, o = (id && lay[id]) || {};
  $('heSel').textContent = id ? PIECES[id][1] : 'Tap a control';
  $('heSize').disabled = $('heAlpha').disabled = !id;
  $('heSize').value = Math.round((o.s || 1) * 100); $('heSizeN').textContent = `${$('heSize').value}%`;
  $('heAlpha').value = Math.round((o.a ?? 1) * 100); $('heAlphaN').textContent = `${$('heAlpha').value}%`;
  for (const k of Object.keys(PIECES)) if (elOf(k)) elOf(k).classList.toggle('sel', k === id);
}
// sets one piece's edits, dropping the ones back at their default
function setPiece(id, ch) {
  const o = { ...lay[id], ...ch };
  if (o.s === 1) delete o.s; if (o.a === 1) delete o.a;
  if (Object.keys(o).length) lay[id] = o; else delete lay[id];
  placeLayout();
}
const pieceAt = t => { for (const id of live()) if (elOf(id).contains(t)) return id; return null; };

// Opens the editor. `done` is called when it closes (saved or not), to put the screens back.
export function openEdit(done) {
  whenClosed = done || null;
  edit = { sel: null, backup: JSON.stringify(lay), drag: null, pinch: null, pts: new Map(), shown: [] };
  document.body.classList.add('editing');
  // every control is put on the screen so it can be placed, whatever the game is doing
  for (const id of live()) {
    const e = elOf(id);
    if (e.hidden) { e.hidden = false; edit.shown.push([e, 'hidden']); }
    if (id === 'fix' && !e.classList.contains('on')) { e.classList.add('on'); edit.shown.push([e, 'on']); }
  }
  $('hudEdit').classList.remove('low'); $('hudEdit').classList.add('on'); placeLayout(); paintEdit();
}
export function closeEdit(save) {
  if (!edit) return;
  if (save) { const all = store.get('hud', {}); all[hudKey()] = lay; store.set('hud', all); track('controls_changed', { stick: store.get('stick', 'float') === 'float' ? 'floating' : 'fixed', layout_edited: true }); } else lay = JSON.parse(edit.backup);
  for (const [e, what] of edit.shown) { if (what === 'hidden') e.hidden = true; else e.classList.remove('on'); }
  edit = null; placeLayout();
  document.body.classList.remove('editing'); $('hudEdit').classList.remove('on');
  for (const k of Object.keys(PIECES)) if (elOf(k)) elOf(k).classList.remove('sel');
  const f = whenClosed; whenClosed = null; if (f) f(save);
}

export function initLayout() {
  loadLayout();
  addEventListener('resize', () => { if (edit) placeLayout(); else if (hudKey() !== keyNow) loadLayout(); else placeLayout(); });
  // while editing, the controls take your touches instead of the game (capture phase, before their own handlers)
  document.addEventListener('pointerdown', e => {
    if (!edit || $('hudEdit').contains(e.target)) return;
    e.stopPropagation(); e.preventDefault();
    edit.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = edit.drag;
    // a second finger while dragging: pinch to resize
    if (d && !edit.pinch) {
      const a = edit.pts.get(d.pid);
      edit.pinch = { pid: e.pointerId, d0: Math.max(20, Math.hypot(e.clientX - a.x, e.clientY - a.y)), s0: (lay[d.id] || {}).s || 1 };
      return;
    }
    const id = pieceAt(e.target);
    edit.sel = id; paintEdit();
    if (!id) return;
    const r = elOf(id).getBoundingClientRect();
    edit.drag = { id, pid: e.pointerId, x0: e.clientX, y0: e.clientY, cx: r.left + r.width / 2, cy: r.top + r.height / 2, moved: false };
  }, true);
  addEventListener('pointermove', e => {
    if (!edit || !edit.pts.has(e.pointerId)) return;
    edit.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = edit.drag; if (!d) return;
    if (edit.pinch) {
      const a = edit.pts.get(d.pid), b = edit.pts.get(edit.pinch.pid);
      const s = clamp(edit.pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y) / edit.pinch.d0, SIZE_MIN, SIZE_MAX);
      setPiece(d.id, { s: Math.round(s * 20) / 20 }); paintEdit();
      return;
    }
    if (e.pointerId !== d.pid) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.moved && Math.hypot(dx, dy) < 4) return;
    d.moved = true;
    const [x, y] = keepOn(d.id, d.cx + dx, d.cy + dy, (lay[d.id] || {}).s || 1);
    setPiece(d.id, { x: x / innerWidth, y: y / innerHeight });
  }, true);
  const editUp = e => {
    if (!edit || !edit.pts.has(e.pointerId)) return;
    edit.pts.delete(e.pointerId);
    if (edit.pinch && (e.pointerId === edit.pinch.pid || e.pointerId === edit.drag?.pid)) edit.pinch = null;
    if (edit.drag && e.pointerId === edit.drag.pid) edit.drag = null;
  };
  addEventListener('pointerup', editUp, true); addEventListener('pointercancel', editUp, true);
  // a tap on a button while editing just selects it
  document.addEventListener('click', e => { if (edit && !$('hudEdit').contains(e.target)) { e.stopPropagation(); e.preventDefault(); } }, true);
  $('heSize').addEventListener('input', () => { if (edit && edit.sel) { setPiece(edit.sel, { s: Number($('heSize').value) / 100 }); paintEdit(); } });
  $('heAlpha').addEventListener('input', () => { if (edit && edit.sel) { setPiece(edit.sel, { a: Math.max(ALPHA_MIN, Number($('heAlpha').value) / 100) }); paintEdit(); } });
  $('heReset').addEventListener('click', () => { if (!edit) return; lay = {}; edit.sel = null; placeLayout(); paintEdit(); });
  $('heCancel').addEventListener('click', () => closeEdit(false));
  $('heDone').addEventListener('click', () => closeEdit(true));
  $('heFlip').addEventListener('click', () => $('hudEdit').classList.toggle('low'));
}
