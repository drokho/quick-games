// The wardrobe: the bag's Wardrobe tab (a turning 3D you, boy or girl, skin, and six clothing slots),
// the Sink (dye a piece of clothing) and the village hairdresser's chair (a new hair style and colour,
// for free). The 3D preview is its own tiny three.js renderer that only lives while a menu shows it.

import * as THREE from 'three';
import { avatar, restyle, appearanceOf, Appearance } from '../avatar';
import { CLOTHES, CLOTH_COLORS, DYE_MIX, HAIR_COLORS, HAIR_STYLES, SKIN_TONES, WEAR_SLOTS, WEAR_NAMES, WEAR_ICONS, defaultLook, hairOf, Look } from '../clothesData';
import { I, itemDef, itemName } from '../items';
import { iconURL } from '../textures';
import { sfx } from '../audio';
import { saveSettings } from '../save';
import { COLORS } from '../net';
import type { Game } from '../game';
import type { Slot } from '../world/world';
import { el, slotHTML } from './hud';
import type { Menus } from './menus';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
/** What you look like right now: your looks, your colour, your clothes and armour. */
export const myAppearance = (g: Game, look?: Look): Appearance =>
  appearanceOf(look ?? g.settings.look, COLORS[g.settings.color] ?? COLORS[0], g.inv.wear, g.inv.armor);
const lookOf = (g: Game): Look => (g.settings.look ??= defaultLook());
const saveLook = (g: Game) => void saveSettings(g.settings);

// ---------------------------------------------------------------- the turning 3D preview
export interface Preview { update(): void; stop(): void; start(): void }
/** A small picture of you that slowly turns (drag it to turn it yourself). Draws only while started. */
export function preview(box: HTMLElement, get: () => Appearance): Preview {
  const wrap = el('div', 'wprev', box);
  const canvas = el('canvas', 'wcanvas', wrap) as unknown as HTMLCanvasElement;
  el('div', 'wspin', wrap, '↻ drag to turn');
  let r: THREE.WebGLRenderer | null = null, raf = 0, last = 0, drag = false, lastX = 0, spin = Math.PI + 0.5, idle = 0;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(26, 0.72, 0.1, 30);
  const model = avatar(get());
  scene.add(model);
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    if (!r) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * r.getPixelRatio())) { r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }
    idle += dt;
    if (!drag && idle > 1.2) spin += dt * 0.6;
    model.rotation.y = spin;
    const sw = Math.sin(t / 700) * 0.08;
    model.getObjectByName('armL')!.rotation.z = -0.06 - sw * 0.3; model.getObjectByName('armR')!.rotation.z = 0.06 + sw * 0.3;
    model.getObjectByName('head')!.rotation.y = Math.sin(t / 1300) * 0.15;
    cam.position.set(0, 1.05, 6.2); cam.lookAt(0, 0.98, 0);
    r.render(scene, cam);
  };
  canvas.addEventListener('pointerdown', e => { drag = true; lastX = e.clientX; idle = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!drag) return; spin += (e.clientX - lastX) * 0.02; lastX = e.clientX; idle = 0; });
  const up = () => { drag = false; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const p: Preview = {
    update() { restyle(model, get()); },
    start() {
      if (r) return;
      try { r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'low-power' }); }
      catch { wrap.classList.add('nogl'); return; }
      r.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      r.setClearColor(0x000000, 0);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    },
    stop() {
      cancelAnimationFrame(raf);
      if (r) { r.dispose(); r.forceContextLoss(); r = null; canvas.width = 1; }
    },
  };
  return p;
}

// ---------------------------------------------------------------- the Wardrobe tab
/** Fills the bag's Wardrobe tab. Returns the preview so the bag can start and stop it with the tab. */
export function wardrobeTab(m: Menus, box: HTMLElement): Preview {
  const g = m.game, inv = g.inv;
  const top = el('div', 'wtop', box);
  const pv = preview(top, () => myAppearance(g));
  const side = el('div', 'wside', top);
  // boy or girl
  const seg = el('div', 'seg wgender', side);
  const drawSeg = () => {
    seg.innerHTML = '';
    for (const [girl, name] of [[false, '👦 Boy'], [true, '👧 Girl']] as [boolean, string][]) {
      const b = el('button', 'segb' + (lookOf(g).girl === girl ? ' on' : ''), seg, name);
      b.onclick = () => { sfx.click(); lookOf(g).girl = girl; saveLook(g); drawSeg(); pv.update(); drawHair(); };
    }
  };
  drawSeg();
  // skin
  const skins = el('div', 'swatches wskin', side);
  const drawSkins = () => {
    skins.innerHTML = '';
    SKIN_TONES.forEach((c, i) => {
      const b = el('button', 'swatch' + (lookOf(g).skin === i ? ' on' : ''), skins);
      b.style.background = hex(c);
      b.onclick = () => { sfx.click(); lookOf(g).skin = i; saveLook(g); drawSkins(); pv.update(); };
    });
  };
  drawSkins();
  // the six slots
  const grid = el('div', 'wslots', side);
  WEAR_SLOTS.forEach((slot, i) => {
    const s = m.slotEl(grid, () => inv.wear[i], () => takeOff(i), 'armorslot wslot');
    s.dataset.label = WEAR_NAMES[slot];
    s.dataset.icon = WEAR_ICONS[slot];
  });
  const hairName = el('div', 'baghelp center', side);
  const drawHair = () => { const l = lookOf(g); hairName.innerHTML = `Hair: <b>${HAIR_STYLES[hairOf(l)].name}</b>, ${HAIR_COLORS[l.hc]?.name ?? ''}. <small>A village hairdresser can change it for free!</small>`; };
  drawHair();
  el('div', 'baghelp', box, '<b>Tap</b> clothes in your bag to put them on. <b>Tap</b> something you\'re wearing to take it off. Armour goes on top of clothes.');
  const list = el('div', 'grid9 wbag', box);
  const empty = el('div', 'empty', box, 'No clothes yet! Look in village chests, or weave some at a <b>Loom</b> from cotton (wild cotton grows in the grass).');
  const takeOff = (i: number) => {
    const s = inv.wear[i];
    if (!s) return;
    const at = inv.slots.findIndex(x => !x);
    if (at < 0) { m.toast('Your bag is full!'); return; }
    inv.slots[at] = s; inv.wear[i] = null; sfx.click(); inv.changed(); draw();
  };
  const putOn = (k: number) => {
    const s = inv.slots[k], cl = s ? itemDef(s.id).cloth : undefined;
    if (!s || !cl) return;
    const w = WEAR_SLOTS.indexOf(cl.slot);
    inv.slots[k] = inv.wear[w]; inv.wear[w] = s;
    sfx.pop(); inv.changed(); draw();
  };
  const draw = () => {
    list.innerHTML = '';
    let n = 0;
    inv.slots.forEach((s, k) => {
      if (!s || !itemDef(s.id).cloth) return;
      n++;
      const t = el('div', 'slot', list, slotHTML(s, true));
      t.title = itemName(s.id);
      t.onclick = () => { m.info(s); putOn(k); };
    });
    empty.style.display = n ? 'none' : '';
    list.style.display = n ? '' : 'none';
    grid.querySelectorAll('.slot').forEach(x => (x as HTMLDivElement & { draw?: () => void }).draw?.());
    pv.update(); drawHair();
  };
  draw();
  return { update: draw, start: pv.start, stop: pv.stop };
}

// ---------------------------------------------------------------- the Sink
export function openSink(m: Menus) {
  const g = m.game, inv = g.inv;
  const body = m.panel('🫧 Sink', 'sink');
  el('div', 'baghelp', body, '<b>1.</b> Pick something to dye. <b>2.</b> Pick a colour. <b>3.</b> Tap <b>Dye it!</b> Colours are made from dyes (flowers, clay and coal make dyes).');
  const pick = el('div', 'grid9 wbag', body);
  const mid = el('div', 'sinkmid', body);
  const big = el('div', 'slot big', mid);
  const info = el('div', 'sinkinfo', mid);
  const sw = el('div', 'swatches sinkcols', body);
  const needs = el('div', 'needs', body);
  const go = el('button', 'btn green big', body, '🫧 Dye it!') as HTMLButtonElement;
  // what you can dye: clothes in your bag, and what you're wearing
  type Pick = { arr: Slot[]; i: number };
  let sel: Pick | null = null, col = -1;
  const all = (): Pick[] => [...inv.wear.map((_, i) => ({ arr: inv.wear, i })), ...inv.slots.map((_, i) => ({ arr: inv.slots, i }))].filter(p => p.arr[p.i] && itemDef(p.arr[p.i]!.id).cloth);
  const have = (k: string) => inv.count([I[k]]);
  const dyes = (c: number) => { const n: Record<string, number> = {}; for (const k of DYE_MIX[c]) n[k] = (n[k] ?? 0) + 1; return n; };
  const can = (c: number) => Object.entries(dyes(c)).every(([k, n]) => have(k) >= n);
  const draw = () => {
    const list = all();
    if (sel && !list.some(p => p.arr === sel!.arr && p.i === sel!.i)) sel = null;
    if (!sel && list.length) sel = list[0];
    pick.innerHTML = '';
    if (!list.length) el('div', 'empty', pick, 'You have no clothes to dye. Find some in village chests or make them at a Loom!');
    for (const p of list) {
      const s = p.arr[p.i]!;
      const t = el('div', 'slot' + (sel && sel.arr === p.arr && sel.i === p.i ? ' sel' : '') + (p.arr === inv.wear ? ' worn' : ''), pick, slotHTML(s, true));
      t.title = itemName(s.id) + (p.arr === inv.wear ? ' (wearing)' : '');
      t.onclick = () => { sfx.click(); sel = p; col = -1; draw(); m.info(s); };
    }
    const s = sel ? sel.arr[sel.i] : null;
    const now = s ? (s.d ?? CLOTHES[itemDef(s.id).cloth!.i].color) : -1;
    big.innerHTML = s ? `<img src="${iconURL(s.id, col >= 0 ? col : s.d)}" draggable="false">` : '';
    info.innerHTML = s ? `<b>${itemName(s.id)}</b><small>${CLOTH_COLORS[now].name}${col >= 0 && col !== now ? ` ➜ ${CLOTH_COLORS[col].name}` : ''}</small>` : '';
    sw.innerHTML = '';
    CLOTH_COLORS.forEach((c, i) => {
      const b = el('button', 'swatch' + (col === i ? ' on' : '') + (can(i) ? '' : ' cant'), sw);
      b.style.background = hex(c.hex); b.title = c.name;
      b.onclick = () => { sfx.click(); col = i; draw(); };
    });
    needs.innerHTML = '';
    if (col >= 0) for (const [k, n] of Object.entries(dyes(col))) {
      const h = have(k);
      el('div', 'need' + (h >= n ? ' ok' : ''), needs, `<img src="${iconURL(I[k])}"> ${n} ${itemName(I[k])} <small>(you have ${h})</small>`);
    }
    go.disabled = !s || col < 0 || col === now || !can(col);
    go.textContent = col >= 0 && col === now ? 'It\'s already that colour!' : '🫧 Dye it!';
  };
  go.onclick = () => {
    const s = sel ? sel.arr[sel.i] : null;
    if (!s || col < 0 || !can(col)) return;
    for (const [k, n] of Object.entries(dyes(col))) inv.remove([I[k]], n);
    s.d = col;
    sfx.splash(); sfx.craft();
    m.toast(`Your ${itemName(s.id)} is ${CLOTH_COLORS[col].name.toLowerCase()} now!`);
    col = -1; inv.changed(); draw();
  };
  draw();
}

// ---------------------------------------------------------------- the hairdresser
export function openSalon(m: Menus, name: string) {
  const g = m.game;
  const body = m.panel(`💇 ${name} the Hairdresser`, 'salon', true);
  el('div', 'baghelp', body, 'Hello! Sit down, sit down! Pick any style and colour you like. <b>It\'s free!</b> ✂️');
  const top = el('div', 'wtop', body);
  const pv = preview(top, () => myAppearance(g));
  const side = el('div', 'wside salon', top);
  el('div', 'sub', side, 'Colour');
  const cols = el('div', 'swatches', side);
  el('div', 'sub', body, 'Style');
  const styles = el('div', 'hairstyles', body);
  const draw = () => {
    const l = lookOf(g), cur = hairOf(l);
    styles.innerHTML = '';
    HAIR_STYLES.forEach((h, i) => {
      const b = el('button', 'btn hairbtn' + (cur === i ? ' on' : ''), styles, `<span>${h.icon}</span>${h.name}`);
      b.onclick = () => { sfx.snip(); l.hair = i; saveLook(g); draw(); pv.update(); };
    });
    cols.innerHTML = '';
    HAIR_COLORS.forEach((c, i) => {
      const b = el('button', 'swatch' + (l.hc === i ? ' on' : ''), cols);
      b.style.background = hex(c.hex); b.title = c.name;
      b.onclick = () => { sfx.snip(); l.hc = i; saveLook(g); draw(); pv.update(); };
    });
  };
  draw();
  pv.start();
  m.onClose = () => pv.stop();
  const done = el('button', 'btn green big', body, 'Looks great! ✨ Thank you!');
  done.onclick = () => { sfx.thanks(); m.closeMenu(); };
}
