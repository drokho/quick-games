// In-game menus, built for fingers first: big slots, tap-to-pick-up and tap-to-put-down (no dragging),
// a recipe book that crafts with one tap, and simple chest and furnace screens.

import { B, BLOCKS, block, WOOL_COLORS } from '../blocks';
import { I, ITEMS, itemDef, itemName, isBlockItem, maxStack, fuelOf } from '../items';
import { RECIPES, Recipe, needs, accepts, cookOf, cookTime } from '../recipes';
import { iconURL } from '../textures';
import { ChestState, FurnaceState, Slot } from '../world/world';
import { sfx, setVolume } from '../audio';
import { saveSettings } from '../save';
import type { Game, GameUI } from '../game';
import { el, Hud, slotHTML } from './hud';
import { settingsPanel } from './settingsPanel';
import { Net, PHRASES, COLORS, MAX_PLAYERS, randomPlayerName } from '../net';
import type { Mob } from '../entities';
import { JOB_ICON, JOB_NAME } from '../villagers';
import { witchTrade } from '../witch';
import { wardrobeTab, openSink, openSalon } from './wardrobe';
import { itemInfo } from './iteminfo';

type Group = Recipe['group'];
const GROUPS: (Group | 'All')[] = ['All', 'Basics', 'Tools', 'Armor', 'Building', 'Food', 'Colors', 'Useful', 'Home', 'Clothes'];

// ---------------------------------------------------------------- creative tabs
const CREATIVE: Record<string, number[]> = (() => {
  const by = (keys: string[]) => keys.map(k => I[k]).filter(x => x !== undefined);
  const building = by(['stone', 'cobble', 'mossy_cobble', 'slate', 'polished_slate', 'sandstone', 'bricks', 'stone_bricks', 'oak_planks', 'birch_planks', 'pine_planks',
    'oak_log', 'birch_log', 'pine_log', 'peeled_oak_log', 'peeled_birch_log', 'peeled_pine_log', 'glass', 'bookshelf', 'cobble_slab', 'plank_slab', 'brick_slab', 'fence', 'door_item', 'iron_block', 'gold_block', 'glimmer_block', 'coal_block',
    'sparkstone', 'lamp', 'bounce', 'hay', 'ice', 'snow']);
  const nature = by(['grass', 'dirt', 'snowy_grass', 'sand', 'gravel', 'clay', 'farmland', 'oak_leaves', 'birch_leaves', 'pine_leaves', 'oak_sapling', 'birch_sapling', 'pine_sapling',
    'tall_grass', 'red_flower', 'yellow_flower', 'blue_flower', 'red_mushroom', 'brown_mushroom', 'glowshroom', 'cactus', 'dead_bush', 'lily', 'pumpkin', 'melon',
    'coal_ore', 'iron_ore', 'gold_ore', 'glimmer_ore', 'spark_ore', 'water_bucket']);
  const colors = BLOCKS.filter(b => b && b.key.startsWith('wool_')).map(b => b.id).concat(by(['dye_red', 'dye_yellow', 'dye_blue', 'dye_white', 'dye_black']));
  const useful = by(['workbench', 'furnace', 'chest', 'torch', 'bed_item', 'door_item', 'bucket', 'water_bucket', 'seeds', 'wheat_item', 'stick', 'book', 'paper']);
  // the other worlds' blocks (portal.ts, world/realms.ts) and how to get there
  const realms = by(['glimmer_block', 'sparkdust', 'glowcap_bricks', 'glowshroom', 'palestone', 'starmoss', 'crystal_cluster', 'glimmer_crystal', 'crystalwood_log', 'crystalwood_planks',
    'crystal_leaves', 'starlite_ore', 'starlite', 'starlite_block', 'duskstone', 'duskstone_bricks', 'glowmoss', 'shroom_stem', 'teal_cap', 'amber_cap', 'glow_vine', 'emberite_ore', 'emberite', 'emberite_block']);
  const tools = ITEMS.filter(d => d && (d.tool || d.armor)).map(d => d.id);
  const food = ITEMS.filter(d => d && d.food).map(d => d.id);
  // newer blocks
  building.push(...by(['cobble_steps', 'oak_steps', 'birch_steps', 'pine_steps', 'stone_brick_steps', 'brick_steps', 'sandstone_steps',
    'window_pane', 'hatch', 'ladder', 'hanging_lamp', 'planter', 'rosestone', 'polished_rosestone', 'ashstone', 'polished_ashstone',
    'chalkstone', 'polished_chalkstone', 'cracked_stone_bricks', 'mossy_stone_bricks']));
  nature.push(...by(['pink_tulip', 'orange_tulip', 'daisy', 'sunflower', 'rosestone', 'ashstone', 'chalkstone']));
  colors.push(...BLOCKS.filter(b => b && b.key.startsWith('tinted_glass_')).map(b => b.id));
  useful.push(...by(['ladder', 'hanging_lamp', 'planter']));
  // the new biomes' blocks (mesa, swamp, jungle, savanna, cherry grove)
  const woods = ['jungle', 'sunwood', 'blossom'];
  building.push(...by(woods.flatMap(k => [`${k}_planks`, `${k}_log`, `peeled_${k}_log`, `${k}_steps`])), ...by(['terracotta', 'mud']));
  nature.push(...by(['red_sand', 'mud', 'swamp_grass', 'golden_grass', ...woods.flatMap(k => [`${k}_log`, `${k}_leaves`, `${k}_sapling`]),
    'reed', 'vines', 'fern', 'pink_petals', 'terracotta']));
  colors.push(...BLOCKS.filter(b => b && (b.key.startsWith('terracotta') || b.key.startsWith('glazed_terracotta'))).map(b => b.id));
  // the candy house's blocks (world/candyhouse.ts) get a tab of their own; potions and candy go under Food
  const candy = BLOCKS.filter(b => b && b.key.startsWith('candy_')).map(b => b.id).concat(by(['tinted_glass_pink']));
  food.push(...ITEMS.filter(d => d && d.key.startsWith('potion_')).map(d => d.id));
  // farming (farming.ts): carrots, potatoes and berries are food already; cake, sugar and eggs join them, cane and seeds go to Nature
  food.push(...by(['cake', 'sugar', 'egg']));
  nature.push(...by(['sugar_cane', 'pumpkin_seeds', 'melon_seeds']));
  // home: furniture, then the coloured couches, curtains, painted walls, paint and wallpaper
  const home = by(['table', 'chair', 'desk', 'night_stand', 'cupboard', 'fridge', 'stove',
    ...['couch', 'curtain', 'painted_wall', 'paint', 'wallpaper'].flatMap(k => WOOL_COLORS.map(c => `${k}_${c}`))]);
  // rails and carts (rails.ts, carts.ts), with coal for the engine
  const rides = by(['rail', 'boost_rail', 'brake_rail', 'cart', 'chest_cart', 'engine_cart', 'coal', 'charcoal', 'coal_block']);
  const used = new Set([...building, ...nature, ...colors, ...useful, ...tools, ...food, ...realms, ...candy, ...home, ...rides.slice(0, 6)]);
  const items = ITEMS.filter(d => d && d.id >= 256 && !used.has(d.id)).map(d => d.id);
  const clothes = ITEMS.filter(d => d && d.cloth).map(d => d.id).concat(by(['cotton', 'cotton_seeds', 'wild_cotton', 'loom', 'sink']));
  return { Building: building, Nature: nature, Colors: colors, Useful: useful, Tools: tools, Food: food, Clothes: clothes, Materials: items.filter(id => !clothes.includes(id)), Worlds: realms, Candy: candy, Home: home, Rides: rides };
})();

export class Menus implements GameUI {
  h: Hud;
  layer: HTMLDivElement;
  open: HTMLDivElement | null = null;
  cursor: Slot = null;
  private cursorEl: HTMLDivElement | null = null;
  private tipEl: HTMLDivElement | null = null;
  private tipTimer = 0;
  onClose: (() => void) | null = null;
  private refresh: (() => void) | null = null;
  private tick = 0;
  private group: Group | 'All' = 'All';
  private onlyCan = true;
  private ctab = 'Building';
  private tab: 'craft' | 'bag' | 'wardrobe' = 'craft';
  quit: () => void = () => undefined;

  constructor(public game: Game, parent: HTMLElement) {
    this.h = new Hud(game, parent);
    this.layer = el('div', 'menus', parent);
    addEventListener('keydown', this.onKey);
    addEventListener('resize', this.onResize);
  }
  // a folding phone opening or closing, or turning: fit the slots to the new screen
  private onResize = () => { if (this.open) this.sizeSlots(); };
  private onKey = (e: KeyboardEvent) => {
    {
      if (!this.open) return;
      const t = e.target as HTMLElement;
      if (t && t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text') return;
      if (e.code === 'Escape' || (e.code === 'KeyE' && this.open.dataset.kind !== 'death')) { e.preventDefault(); this.closeMenu(); }
    }
  };
  destroy() { document.querySelector('.asks')?.remove(); removeEventListener('keydown', this.onKey); removeEventListener('resize', this.onResize); this.closeMenu(true); this.layer.remove(); this.h.root.remove(); }

  // ---------------------------------------------------------------- GameUI
  hud(): void { this.h.update(); }
  setAim(on: boolean): void { this.h.setAim(on); }
  charge(p: number): void { this.h.setCharge(p); }
  shake(): void { this.h.shake(); }
  toast(t: string) { this.h.toast(t); }
  flash(c: string) { this.h.flash(c); }
  menuOpen() { return !!this.open; }

  panel(title: string, kind: string, wide = false): HTMLDivElement {
    this.closeMenu(true);
    this.game.input.release();
    this.game.input.exitLock();
    const back = el('div', 'menu' + (wide ? ' wide' : ''), this.layer);
    back.dataset.kind = kind;
    const box = el('div', 'panel', back);
    const head = el('div', 'phead', box);
    el('div', 'ptitle', head, title);
    if (kind !== 'death') {
      const x = el('button', 'pclose', head, '✕');
      x.onclick = () => { sfx.click(); this.closeMenu(); };
    }
    const body = el('div', 'pbody', box);
    this.open = back;
    this.sizeSlots();
    return body;
  }
  private sizeSlots() {
    // slots as big as the panel allows: 9 across (with their gaps) inside the panel body, so a narrow
    // phone screen (like a folding phone's cover screen) never cuts off the last column. The room is
    // measured from the panel body itself (its padding and the screen's edges change with the size).
    if (!this.open) return;
    const body = this.open.querySelector('.pbody') as HTMLElement | null;
    const gap = innerWidth <= 480 ? 2 : 3;
    let room = Math.min(innerWidth, 1180) - 70;
    if (body) { const cs = getComputedStyle(body); room = body.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); }
    // a mouse screen may show a scroll bar down the side once the panel is full
    if (!matchMedia('(pointer: coarse)').matches) room -= 16;
    // wide screens put the recipe book beside the bag (see .cols in style.css): the bag gets about
    // 55% of the row, so the recipe chips, tiles and recipe card keep a readable column of their own
    const wide = this.open.classList.contains('wide') && innerWidth >= 820;
    const fit = Math.floor(((wide ? (room - 16) * 0.55 : room) - gap * 8) / 9);
    const s = Math.max(32, Math.min(66, fit, Math.floor(innerHeight / 8.2)));
    this.layer.style.setProperty('--slot', `${s}px`);
    this.layer.style.setProperty('--sg', `${gap}px`);
  }
  closeMenu(quiet = false) {
    if (!this.open) return;
    if (this.cursor) {
      const left = this.game.inv.add(this.cursor.id, this.cursor.n, this.cursor.d);
      if (left) this.game.ents.drop(this.cursor.id, left, this.game.body.x, this.game.body.y + 1.2, this.game.body.z, this.cursor.d);
      this.cursor = null;
    }
    this.cursorEl?.remove(); this.cursorEl = null;
    this.hideInfo();
    this.open.remove();
    this.open = null;
    clearInterval(this.tick);
    this.refresh = null;
    const cb = this.onClose; this.onClose = null;
    cb?.();
    this.game.input.actions = [];
    this.h.restoreSneak();
    this.h.update();
    if (!quiet && this.game.alive && !this.game.input.touch) this.game.input.requestLock();
  }

  // ---------------------------------------------------------------- slot helpers
  slotEl(parent: HTMLElement, get: () => Slot, onTap: () => void, cls = '', onHold?: () => void) {
    const s = el('div', 'slot ' + cls, parent);
    let timer = 0, held = false;
    s.addEventListener('pointerdown', e => {
      e.preventDefault();
      held = false;
      if (onHold) timer = window.setTimeout(() => { held = true; onHold(); this.redraw(); }, 420);
    });
    s.addEventListener('pointerup', e => {
      e.preventDefault();
      clearTimeout(timer);
      if (!held) { const was = get(); const info = was && { ...was }; onTap(); this.redraw(); this.info(info); }
    });
    s.addEventListener('pointerleave', () => clearTimeout(timer));
    s.addEventListener('contextmenu', e => e.preventDefault());
    (s as HTMLDivElement & { draw?: () => void }).draw = () => { s.innerHTML = slotHTML(get(), true); };
    (s as HTMLDivElement & { draw?: () => void }).draw!();
    return s;
  }
  /** A little "what is this?" popup for a tapped slot's item: above the menu panel when there's room, else over
   * its title bar, so it never covers a slot. It ignores taps, fades after 2 s and the next tap replaces it. */
  info(s: Slot) {
    const t = itemInfo(s);
    if (!t || !this.open) return;
    if (!this.tipEl) this.tipEl = el('div', 'itip', this.layer);
    const tip = this.tipEl;
    tip.innerHTML = `<img src="${iconURL(s!.id, s!.d)}" alt=""><div><b>${t.name}</b><small>${t.line}</small></div>`;
    const panel = (this.open.querySelector('.panel') as HTMLElement).getBoundingClientRect();
    const head = (this.open.querySelector('.phead') as HTMLElement).getBoundingClientRect();
    const box = this.layer.getBoundingClientRect();
    tip.style.maxWidth = `${Math.round(Math.max(200, Math.min(560, panel.width - 120)))}px`;
    tip.style.top = '0px';
    // above the panel if it fits; otherwise (a bit smaller) across its title bar, clear of the ✕ button
    const room = panel.top - box.top;
    tip.classList.remove('over');
    let h = tip.offsetHeight;
    if (room < h + 8) { tip.classList.add('over'); h = tip.offsetHeight; }
    tip.style.top = `${Math.round(room >= h + 8 ? room - h - 4 : head.top - box.top + Math.max(2, (head.height - h) / 2))}px`;
    tip.classList.remove('show'); void tip.offsetWidth; tip.classList.add('show');
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => tip.classList.remove('show'), 2000);
  }
  private hideInfo() { clearTimeout(this.tipTimer); this.tipEl?.remove(); this.tipEl = null; }
  private redraw() {
    this.open?.querySelectorAll('.slot').forEach(x => (x as HTMLDivElement & { draw?: () => void }).draw?.());
    this.refresh?.();
    this.drawCursor();
    this.h.update();
  }
  private drawCursor() {
    if (!this.open) return;
    if (!this.cursorEl) {
      this.cursorEl = el('div', 'cursorbar', this.open.querySelector('.panel') as HTMLElement);
    }
    const c = this.cursor;
    this.cursorEl.style.display = c ? 'flex' : 'none';
    if (c) {
      this.cursorEl.innerHTML = `<div class="slot">${slotHTML(c, true)}</div><span>Holding <b>${itemName(c.id)}</b>. Tap a slot to put it there.</span>`;
      const drop = el('button', 'btn small red', this.cursorEl, this.game.creative ? 'Delete' : 'Throw out');
      drop.onclick = () => {
        if (!this.cursor) return;
        if (!this.game.creative) this.game.ents.drop(this.cursor.id, this.cursor.n, this.game.body.x - Math.sin(this.game.yaw), this.game.body.y + 1.3, this.game.body.z - Math.cos(this.game.yaw), this.cursor.d, undefined, 1.5);
        this.cursor = null; sfx.click(); this.redraw();
      };
    }
  }
  /** Tap on a slot with the pick-up / put-down rules. accept: what may go in it. */
  private tapSlot(arr: Slot[], i: number, accept: (s: Slot) => boolean = () => true) {
    const s = arr[i], c = this.cursor;
    sfx.click();
    if (!c) { if (s) { this.cursor = s; arr[i] = null; } }
    else if (!s) { if (accept(c)) { arr[i] = c; this.cursor = null; } }
    else if (s.id === c.id && maxStack(s.id) > 1) {
      const k = Math.min(c.n, maxStack(s.id) - s.n);
      s.n += k; c.n -= k;
      if (c.n <= 0) this.cursor = null;
    } else if (accept(c)) { arr[i] = c; this.cursor = s; }
    this.game.inv.changed();
  }
  private holdSlot(arr: Slot[], i: number) {
    const s = arr[i];
    if (this.cursor || !s) return;
    const half = Math.ceil(s.n / 2);
    this.cursor = { id: s.id, n: half, d: s.d };
    s.n -= half;
    if (s.n <= 0) arr[i] = null;
    sfx.click();
    this.game.inv.changed();
  }
  /** The player's 36 slots: 27 above, hotbar below. tap overrides the normal pick-up rule. */
  private invGrid(parent: HTMLElement, tap?: (i: number) => void) {
    const inv = this.game.inv;
    const wrap = el('div', 'invwrap', parent);
    const main = el('div', 'grid9', wrap);
    for (let i = 9; i < 36; i++) this.slotEl(main, () => inv.slots[i], () => (tap ? tap(i) : this.tapSlot(inv.slots, i)), '', tap ? undefined : () => this.holdSlot(inv.slots, i));
    const hb = el('div', 'grid9 hb', wrap);
    for (let i = 0; i < 9; i++) this.slotEl(hb, () => inv.slots[i], () => (tap ? tap(i) : this.tapSlot(inv.slots, i)), '', tap ? undefined : () => this.holdSlot(inv.slots, i));
    return wrap;
  }

  // ---------------------------------------------------------------- the bag (survival) / everything (creative)
  openInventory(kind: 'bag' | 'bench' | 'loom') {
    const g = this.game;
    if (g.creative && kind === 'bag') return this.openCreative();
    const bench = kind === 'bench' || this.nearBench();
    const loom = kind === 'loom' || this.nearBench(B.loom);
    if (kind === 'loom') { this.group = 'Clothes'; this.tab = 'craft'; this.onlyCan = false; }
    const body = this.panel(kind === 'loom' ? 'Loom' : bench ? 'Workbench' : 'Your Bag', 'inv', true);
    const tabs = el('div', 'tabs', body);
    const cols = el('div', 'cols', body);
    const craft = el('div', 'col craft', cols);
    const bag = el('div', 'col bag', cols);
    const ward = el('div', 'col ward', cols);
    let wpv: ReturnType<typeof wardrobeTab> | null = null;
    const setTab = (t: 'craft' | 'bag' | 'wardrobe') => {
      this.tab = t;
      tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t || (b.dataset.t === 'both' && t !== 'wardrobe')));
      craft.classList.toggle('hide', t !== 'craft'); bag.classList.toggle('hide', t !== 'bag');
      cols.classList.toggle('wd', t === 'wardrobe');
      if (t === 'wardrobe') { wpv ??= wardrobeTab(this, ward); wpv.update(); wpv.start(); } else wpv?.stop();
    };
    // narrow screens: three tabs; wide ones show crafting and the bag side by side, and the wardrobe on its own
    for (const [t, name, cls] of [['craft', '🔨 Craft', 'only-narrow'], ['bag', '🎒 Bag', 'only-narrow'], ['both', '🔨 Craft & 🎒 Bag', 'only-wide'], ['wardrobe', '👗 Wardrobe', '']] as const) {
      const b = el('button', 'tab ' + cls, tabs, name); b.dataset.t = t;
      b.onclick = () => { sfx.click(); setTab(t === 'both' ? 'craft' : t); };
    }
    this.onClose = () => wpv?.stop();
    // bag side: armour + slots
    const top = el('div', 'bagtop', bag);
    const arm = el('div', 'armor', top);
    const names = ['Head', 'Body', 'Legs', 'Feet'], slots = ['head', 'chest', 'legs', 'feet'];
    for (let i = 0; i < 4; i++) {
      const s = this.slotEl(arm, () => g.inv.armor[i], () => this.tapSlot(g.inv.armor, i, c => itemDef(c!.id).armor?.slot === slots[i]), 'armorslot');
      s.dataset.label = names[i];
    }
    el('div', 'baghelp', top, '<b>Tap</b> an item to pick it up, then <b>tap</b> where it should go.<br><b>Hold</b> to pick up half a stack.<br>Put armour in the Head, Body, Legs and Feet slots. Clothes go on in the <b>👗 Wardrobe</b>.');
    this.invGrid(bag);
    this.recipeBook(craft, bench, loom);
    setTab(this.tab);
  }
  private nearBench(id = B.workbench) {
    const b = this.game.body, w = this.game.world;
    for (let dy = -2; dy <= 3; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++)
      if (w.get(Math.floor(b.x) + dx, Math.floor(b.y) + dy, Math.floor(b.z) + dz) === id) return true;
    return false;
  }

  private recipeBook(box: HTMLElement, bench: boolean, loom = false) {
    const g = this.game;
    const chips = el('div', 'chips', box);
    const can = el('button', 'chip toggle', chips);
    const grid = el('div', 'recipes', box);
    const detail = el('div', 'rdetail', box);
    let selected: Recipe | null = null;
    const draw = () => {
      chips.querySelectorAll('.chip.g').forEach(c => c.classList.toggle('on', (c as HTMLElement).dataset.g === this.group));
      can.innerHTML = this.onlyCan ? '✔ What I can make' : '○ Show everything';
      can.classList.toggle('on', this.onlyCan);
      grid.innerHTML = '';
      const list = RECIPES.filter(r => this.group === 'All' || r.group === this.group)
        .map(r => ({ r, n: g.inv.canMake(r), ok: r.loom ? loom : !r.bench || bench }))
        .filter(x => !this.onlyCan || (x.n > 0 && x.ok));
      // one tile per output (the first recipe you can make wins)
      const seen = new Map<number, { r: Recipe; n: number; ok: boolean }>();
      for (const x of list) { const o = seen.get(x.r.out); if (!o || (x.n > 0 && x.ok && !(o.n > 0 && o.ok))) seen.set(x.r.out, x); }
      const items = [...seen.values()].sort((a, b) => Number(b.n > 0 && b.ok) - Number(a.n > 0 && a.ok));
      if (!items.length) el('div', 'empty', grid, this.onlyCan ? 'Nothing to make yet. Gather some wood: hold on a tree trunk to chop it!' : 'No recipes here.');
      for (const x of items) {
        const t = el('div', 'rtile' + (x.n > 0 && x.ok ? ' can' : '') + (selected === x.r ? ' sel' : ''), grid);
        t.innerHTML = `<img src="${iconURL(x.r.out)}" draggable="false">${x.r.count > 1 ? `<span class="n">${x.r.count}</span>` : ''}${x.r.loom ? (loom ? '' : '<span class="needloom"></span>') : x.r.bench && !bench ? '<span class="needbench"></span>' : ''}`;
        t.onclick = () => { sfx.click(); selected = x.r; draw(); };
      }
      if (selected && !items.some(x => x.r === selected)) selected = null;
      if (!selected && items.length) selected = items[0].r;
      showDetail();
    };
    const showDetail = () => {
      detail.innerHTML = '';
      const r = selected;
      if (!r) return;
      const n = g.inv.canMake(r), ok = r.loom ? loom : !r.bench || bench;
      const head = el('div', 'rhead', detail, `<img src="${iconURL(r.out)}"><div><b>${itemName(r.out)}</b>${r.count > 1 ? ` ×${r.count}` : ''}<small>${r.loom ? 'Loom recipe' : r.bench ? 'Workbench recipe' : 'Can be made anywhere'}</small></div>`);
      void head;
      const pat = el('div', 'pattern' + (r.bench || r.loom ? ' p3' : ' p2'), detail);
      const size = r.bench || r.loom ? 3 : 2;
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const ch = r.grid[y]?.[x];
        const c = el('div', 'pcell', pat);
        if (ch && ch !== ' ') {
          const ids = accepts(r.key[ch]);
          const have = ids.find(id => g.inv.count([id]) > 0) ?? ids[0];
          c.innerHTML = `<img src="${iconURL(have)}" draggable="false">`;
        }
      }
      const list = el('div', 'needs', detail);
      for (const nd of needs(r)) {
        const have = g.inv.count(nd.ids);
        const name = nd.label.startsWith('#') ? { '#planks': 'Any Planks', '#log': 'Any Log', '#wool': 'Any Wool', '#cobbles': 'Any Cobblestone', '#meat_raw': 'Any Raw Meat', '#flower': 'Any Flower' }[nd.label] ?? nd.label : itemName(nd.ids[0]);
        el('div', 'need' + (have >= nd.n ? ' ok' : ''), list, `<img src="${iconURL(nd.ids[0])}"> ${nd.n} ${name} <small>(you have ${have})</small>`);
      }
      const btns = el('div', 'rbtns', detail);
      if (!ok) el('div', 'warn', btns, r.loom ? 'Make clothes at a <b>Loom</b>. Tap a loom to open it, or stand next to one. (A loom is made at a workbench from sticks, string and planks.)' : 'Make this at a <b>Workbench</b>. Tap a workbench to open it, or stand next to one.');
      else {
        const one = el('button', 'btn green big', btns, `Craft`);
        const all = el('button', 'btn', btns, `Craft all (${n})`);
        one.disabled = n < 1; all.disabled = n < 2;
        one.onclick = () => this.doCraft(r, 1, draw);
        all.onclick = () => this.doCraft(r, n, draw);
      }
    };
    for (const grp of GROUPS) {
      const c = el('button', 'chip g', chips, grp);
      c.dataset.g = grp;
      c.onclick = () => { sfx.click(); this.group = grp; selected = null; draw(); };
    }
    chips.appendChild(can);
    can.onclick = () => { sfx.click(); this.onlyCan = !this.onlyCan; draw(); };
    this.refresh = () => { draw(); };
    draw();
  }
  private doCraft(r: Recipe, times: number, after: () => void) {
    const made = this.game.inv.craft(r, times);
    if (made) { sfx.craft(); this.toast(`Made ${made * r.count} ${itemName(r.out)}`); }
    else if (!this.game.inv.fits(r.out, r.count)) this.toast('Your bag is full!');
    this.redraw(); after();
  }

  /** The Rides tab's coaster button: builds straight away, unless it would knock down blocks someone built;
   *  then a panel asks first (there's no undo). Trees and hills in the way are cleared without asking. */
  private coasterConfirm() {
    const g = this.game, r = g.carts.checkHere();
    if (typeof r === 'string') { this.toast(r); return; }
    if (!r.built) { g.carts.buildHere(); return; }
    const body = this.panel('🎢 The coaster needs room!', 'coaster');
    el('p', 'coasterask', body, `It will knock down <b>${r.built} block${r.built === 1 ? '' : 's'}</b> you built in front of you.${r.nature ? '<br>Trees and hills in the way get cleared too.' : ''}<br>Build it anyway?`);
    const row = el('div', 'rowbtns', body);
    const no = el('button', 'btn big', row, 'Cancel');
    no.onclick = () => { sfx.click(); this.closeMenu(); };
    const yes = el('button', 'btn green big', row, 'Build it');
    yes.onclick = () => { sfx.click(); this.closeMenu(true); g.carts.buildHere(); };
  }

  private openCreative() {
    const g = this.game;
    const body = this.panel('Every Block', 'creative', true);
    const tabs = el('div', 'chips', body);
    const grid = el('div', 'cgrid', body);
    // Rides: a button that builds the test coaster in front of you (carts.ts buildHere; host or single player only)
    const coaster = el('button', 'btn green coasterbtn', body, '🎢 Build a coaster here');
    coaster.onclick = () => { sfx.click(); this.closeMenu(true); this.coasterConfirm(); };
    // the 👗 Wardrobe tab (ui/wardrobe.ts, every outfit free in creative) replaces the blocks and the hotbar while shown
    const ward = el('div', 'cward ward', body);
    let wpv: ReturnType<typeof wardrobeTab> | null = null;
    this.onClose = () => wpv?.stop();
    const draw = () => {
      tabs.querySelectorAll('.chip').forEach(c => c.classList.toggle('on', (c as HTMLElement).dataset.g === this.ctab));
      const wd = this.ctab === 'Wardrobe';
      this.open?.classList.toggle('cwd', wd);
      if (wd) { wpv ??= wardrobeTab(this, ward); wpv.update(); wpv.start(); } else wpv?.stop();
      coaster.style.display = this.ctab === 'Rides' && g.creative && !g.net?.isGuest ? '' : 'none';
      grid.innerHTML = '';
      if (wd) return;
      for (const id of CREATIVE[this.ctab]) {
        const t = el('div', 'slot ctile', grid);
        t.innerHTML = `<img src="${iconURL(id)}" draggable="false">`;
        t.title = itemName(id);
        t.onclick = () => {
          sfx.click();
          const n = itemDef(id).stack;
          if (this.cursor) { this.cursor = null; }
          g.inv.slots[g.inv.sel] = { id, n, d: itemDef(id).tool || itemDef(id).armor ? 0 : undefined };
          g.inv.changed();
          this.redraw();
          this.info({ id, n: 1, d: g.inv.slots[g.inv.sel]?.d });
        };
      }
    };
    for (const name of [...Object.keys(CREATIVE), 'Wardrobe']) {
      const c = el('button', 'chip' + (name === 'Wardrobe' ? ' cwchip' : ''), tabs, name === 'Wardrobe' ? '👗 Wardrobe' : name); c.dataset.g = name;
      c.onclick = () => { sfx.click(); this.ctab = name; draw(); };
    }
    el('div', 'baghelp chb', body, 'Tap a block to put it in your <b>selected</b> hotbar slot (the one with the white border). Tap a hotbar slot below to pick a different one.');
    const hb = el('div', 'grid9 hb chb', body);
    for (let i = 0; i < 9; i++) {
      const s = this.slotEl(hb, () => g.inv.slots[i], () => {
        if (this.cursor) this.tapSlot(g.inv.slots, i);
        else { g.inv.sel = i; g.inv.changed(); sfx.click(); }
      }, '', () => this.holdSlot(g.inv.slots, i));
      this.refreshSel(s, i);
    }
    this.refresh = () => hb.querySelectorAll('.slot').forEach((s, i) => this.refreshSel(s as HTMLElement, i));
    const row = el('div', 'rbtns chb', body);
    const clear = el('button', 'btn red', row, 'Empty this slot');
    clear.onclick = () => { g.inv.slots[g.inv.sel] = null; g.inv.changed(); sfx.click(); this.redraw(); };
    const clearAll = el('button', 'btn', row, 'Empty the hotbar');
    clearAll.onclick = () => { for (let i = 0; i < 9; i++) g.inv.slots[i] = null; g.inv.changed(); sfx.click(); this.redraw(); };
    draw();
  }
  private refreshSel(s: HTMLElement, i: number) { s.classList.toggle('sel', i === this.game.inv.sel); }

  // ---------------------------------------------------------------- chest
  openChest(key: string, c: ChestState, id = B.chest) {
    const g = this.game;
    // furniture with storage uses the same screen, with its own name (and a cold blue inside for the fridge)
    const name = id === B.fridge ? 'Refrigerator' : block(id).name;
    const body = this.panel(name, id === B.fridge ? 'fridge' : 'chest');
    el('div', 'baghelp', body, id === B.fridge ? '<b>Tap</b> an item to put it in or take it out. Brrr, it\'s cold in here!' : `<b>Tap</b> an item to move it into or out of the ${name.toLowerCase()}.`);
    const cg = el('div', 'grid9 chest', body);
    const move = (from: Slot[], i: number, to: Slot[]) => {
      const s = from[i];
      if (!s) return;
      sfx.click();
      // fill matching stacks, then empty slots
      const max = maxStack(s.id);
      for (let k = 0; k < to.length && s.n > 0; k++) { const t = to[k]; if (t && t.id === s.id && t.n < max && max > 1) { const m = Math.min(s.n, max - t.n); t.n += m; s.n -= m; } }
      for (let k = 0; k < to.length && s.n > 0; k++) if (!to[k]) { to[k] = { ...s }; s.n = 0; }
      if (s.n <= 0) from[i] = null;
      g.inv.changed();
    };
    for (let i = 0; i < c.items.length; i++) this.slotEl(cg, () => c.items[i], () => move(c.items, i, g.inv.slots));
    el('div', 'sub', body, 'Your bag');
    this.invGrid(body, i => move(g.inv.slots, i, c.items));
    this.onClose = () => g.net?.entity(key);
  }

  // ---------------------------------------------------------------- furnace
  openFurnace(key: string, f: FurnaceState) {
    const g = this.game;
    const stove = !!f.stove;
    const body = this.panel(stove ? 'Stove' : 'Furnace', 'furnace');
    el('div', 'baghelp', body, stove ? 'The stove cooks food twice as fast as a furnace. Tap raw food to cook it, and coal, wood or planks to burn.'
      : 'Tap ore, sand or raw food to cook it. Tap coal, wood or planks to burn as fuel.');
    const fx = el('div', 'furn', body);
    const left = el('div', 'fleft', fx);
    const back = (slot: 'input' | 'fuel' | 'out') => {
      const s = f[slot];
      if (!s) return;
      sfx.click();
      const left2 = g.inv.add(s.id, s.n, s.d);
      f[slot] = left2 ? { ...s, n: left2 } : null;
    };
    const lab = (t: string, p: HTMLElement) => el('div', 'flabel', p, t);
    lab('Cook', left);
    this.slotEl(left, () => f.input, () => back('input'));
    const flame = el('div', 'flame', left);
    this.slotEl(left, () => f.fuel, () => back('fuel'));
    lab('Fuel', left);
    const arrow = el('div', 'farrow', fx, '<b></b>');
    const right = el('div', 'fright', fx);
    lab('Result', right);
    this.slotEl(right, () => f.out, () => back('out'), 'big');
    el('div', 'sub', body, 'Your bag');
    this.invGrid(body, i => {
      const s = g.inv.slots[i];
      if (!s) return;
      sfx.click();
      const put = (slot: 'input' | 'fuel') => {
        const t = f[slot];
        if (!t) { f[slot] = s; g.inv.slots[i] = null; }
        else if (t.id === s.id) { const m = Math.min(s.n, maxStack(s.id) - t.n); t.n += m; s.n -= m; if (s.n <= 0) g.inv.slots[i] = null; }
        else { f[slot] = s; g.inv.slots[i] = t; }
      };
      if (cookOf(s.id, stove)) put('input');
      else if (fuelOf(s.id) > 0) put('fuel');
      else this.toast(stove ? `The stove only cooks food.` : `${itemName(s.id)} can't go in a furnace.`);
      g.inv.changed();
    });
    let last = '';
    const update = () => {
      (arrow.firstChild as HTMLElement).style.width = `${Math.round((f.cook / cookTime(f.stove)) * 100)}%`;
      flame.style.opacity = f.burn > 0 ? String(0.35 + 0.65 * (f.burn / (f.burnMax || 1))) : '0.12';
      const sig = JSON.stringify([f.input, f.fuel, f.out]);
      if (sig !== last) { last = sig; this.open?.querySelectorAll('.furn .slot').forEach(x => (x as HTMLDivElement & { draw?: () => void }).draw?.()); }
      g.furnaceLook(key, f);
    };
    update();
    this.tick = window.setInterval(update, 150);
    this.onClose = () => g.net?.entity(key);
  }

  // ---------------------------------------------------------------- pause, settings, death, sleep
  openPause() {
    const g = this.game;
    const body = this.panel('Paused', 'pause');
    const col = el('div', 'bigbtns', body);
    const b = (label: string, cls: string, fn: () => void) => { const x = el('button', 'btn ' + cls, col, label); x.onclick = () => { sfx.click(); fn(); }; return x; };
    b('Back to the game', 'green big', () => this.closeMenu());
    const net = g.net as Net | null;
    if (net?.isGuest) b(`🎮 Playing with friends (${net.count})`, 'big', () => this.openFriends());
    else b(net ? `🎮 Friends (${net.count}) · code ${net.code}` : '🎮 Play with friends', 'big', () => this.openFriends());
    b(g.creative ? 'Switch to Survival' : 'Switch to Creative', '', () => { g.setMode(g.creative ? 'survival' : 'creative'); this.openPause(); this.toast(g.creative ? 'Creative mode: fly with a double jump!' : 'Survival mode'); });
    if (g.creative) {
      const r = el('div', 'rowbtns', col);
      const d = el('button', 'btn', r, '☀ Day'); d.onclick = () => { g.time = 0.1; sfx.click(); };
      const n = el('button', 'btn', r, '☾ Night'); n.onclick = () => { g.time = 0.62; sfx.click(); };
    } else {
      const r = el('div', 'rowbtns', col);
      for (const [v, name] of [['peaceful', 'Peaceful'], ['easy', 'Easy'], ['normal', 'Normal']] as const) {
        const x = el('button', 'btn' + (g.save.info.difficulty === v ? ' on' : ''), r, name);
        x.onclick = () => { g.save.info.difficulty = v; sfx.click(); if (v === 'peaceful') for (const m of [...g.ents.mobs]) if (m.kind === 'gloomling' || m.kind === 'mudlump') g.ents.removeMob(m); g.ents.mobs = g.ents.mobs.filter(m => !m.dead); this.openPause(); };
      }
    }
    b('Settings', '', () => this.openSettings());
    b('How to play', '', () => this.openHelp());
    b(net?.isGuest ? 'Leave this world' : 'Save and quit', 'red', () => { this.closeMenu(true); this.quit(); });
  }
  // ---------------------------------------------------------------- friends
  openFriends() {
    const g = this.game;
    const body = this.panel('Play with friends', 'friends');
    const net = g.net as Net | null;
    if (!net) {
      el('p', 'center', body, `Open this world so up to ${MAX_PLAYERS - 1} friends can join. They tap <b>Join a friend</b> on the GambleCraft title screen and type your code.`);
      identityPicker(body, g.settings, () => void saveSettings(g.settings));
      const go = el('button', 'btn green big', body, 'Open my world');
      go.onclick = async () => {
        sfx.click();
        go.disabled = true; go.textContent = 'Opening…';
        try {
          const n = await Net.host(g, { name: g.settings.name, color: g.settings.color });
          this.wireNet(n);
          this.openFriends();
        } catch (e) {
          go.disabled = false; go.textContent = 'Open my world';
          el('p', 'warn', body, `Couldn't open the world: ${(e as Error).message}. Are you online?`);
        }
      };
      return;
    }
    if (net.isGuest) el('p', 'center', body, `You're playing in <b>${net.nameOf(net.hostId)}</b>'s world.`);
    else {
      el('div', 'sub center', body, 'Your friends type this code:');
      el('div', 'bigcode', body, net.code.split('').map(c => `<span>${c}</span>`).join(''));
    }
    const list = el('div', 'plist', body);
    const draw = () => {
      list.innerHTML = '';
      // up to 10 players: two columns from 6 on, so the list still fits a phone
      list.classList.toggle('many', net.room.players.length > 5);
      el('div', 'pl', list, `<i style="background:${COLORS[g.settings.color] ?? COLORS[0]}"></i><span>${net.myName} <small>(you)</small></span>`);
      for (const p of net.room.players) {
        if (p.id === net.room.playerId) continue;
        const info = net.names.get(p.id);
        el('div', 'pl', list, `<i style="background:${COLORS[info?.color ?? 0]}"></i><span>${info ? net.nameOf(p.id) : 'Joining…'}</span>`);
      }
      if (net.room.players.length <= 1 && !net.isGuest) el('div', 'pl wait', list, 'Waiting for friends to join…');
    };
    draw();
    net.onStatus = () => { if (this.open?.dataset.kind === 'friends') draw(); this.hud(); };
    this.tick = window.setInterval(draw, 2000);
    if (!net.isGuest && net.canShow) {
      const row = el('div', 'setrow', body);
      el('div', 'setlabel', row, 'Show my world on this Wi-Fi<small>Friends on the same Wi-Fi see it on their title screen. You say yes before anyone gets in.</small>');
      const seg = el('div', 'seg', row);
      const drawSeg = () => {
        seg.innerHTML = '';
        for (const [v, n] of [[true, 'Show'], [false, 'Hide']] as [boolean, string][]) {
          const b = el('button', 'segb' + (net.shown === v ? ' on' : ''), seg, n);
          b.onclick = async () => { sfx.click(); await net.show(v); drawSeg(); };
        }
      };
      drawSeg();
    }
    if (!net.isGuest) {
      const stop = el('button', 'btn red', body, 'Close my world to friends');
      stop.onclick = () => { sfx.click(); net.leave(); this.hud(); this.openPause(); };
    }
    const back = el('button', 'btn green big', body, 'Back to the game');
    back.onclick = () => { sfx.click(); this.closeMenu(); };
  }
  /** Things to do when a world opens to friends. */
  wireNet(n: Net) {
    n.onStatus = () => this.hud();
    n.onAsk = (id, name) => this.ask(n, id, name);
    n.onEnd = why => {
      if (n.isGuest) { this.endGuest(why === 'host' ? 'Your friend closed their world.' : 'Lost the connection to your friend\'s world.'); return; }
      this.toast('Friends were disconnected.');
      n.leave();
      this.hud();
    };
    this.hud();
  }
  endGuest: (why: string) => void = () => undefined;
  /** Someone from the Wi-Fi list wants in: a small card with ✓ / ✗ that doesn't stop the game. */
  private ask(n: Net, id: string, name: string) {
    let stack = document.querySelector<HTMLDivElement>('.asks');
    if (!stack) stack = el('div', 'asks', document.body);
    stack.querySelector(`[data-id="${CSS.escape(id)}"]`)?.remove();
    if (!name || n.ended) return; // they left, or the world closed
    const card = el('div', 'askcard', stack);
    card.dataset.id = id;
    el('div', 'asktext', card, `<b>${name}</b> wants to join!`);
    const keys = !this.game.input.touch;
    const yes = el('button', 'btn green', card, keys ? '✓ <small>Y</small>' : '✓');
    const no = el('button', 'btn red', card, keys ? '✗ <small>N</small>' : '✗');
    const done = () => { card.remove(); removeEventListener('keydown', onKey, true); };
    yes.onclick = () => { sfx.click(); done(); n.letIn(id); };
    no.onclick = () => { sfx.click(); done(); n.refuse(id); };
    // with the mouse locked to the game, Y / N answer the oldest card
    const onKey = (e: KeyboardEvent) => {
      if (!card.isConnected) { removeEventListener('keydown', onKey, true); return; }
      if (stack!.firstElementChild !== card || e.repeat) return;
      if (e.code === 'KeyY') { e.stopImmediatePropagation(); yes.click(); }
      else if (e.code === 'KeyN') { e.stopImmediatePropagation(); no.click(); }
    };
    addEventListener('keydown', onKey, true);
    // no answer in a minute: the joiner gives up, so does the card
    setTimeout(() => { if (card.isConnected) { done(); n.asking.delete(id); } }, 58000);
  }
  // ---------------------------------------------------------------- swapping with village folk
  openTrade(m: Mob) {
    const g = this.game, info = g.villagers.info(m);
    if (!info) return;
    g.villagers.faceTo(m, g.body.x, g.body.z);
    if (info.job === 'hairdresser') { openSalon(this, info.name); return; }
    const body = this.panel(`${JOB_ICON[info.job]} ${info.name} the ${JOB_NAME[info.job]}`, 'trade');
    const HELLO: Record<string, string> = {
      farmer: 'Hello! Got any wheat? I bake lovely bread.', smith: 'Hi there! Bring me iron and coal and I\'ll make you something.',
      librarian: 'Welcome! Paper in, books out.', shepherd: 'Hello! My sheep have the softest wool.',
      fisher: 'Ahoy! Hungry? I\'ve got tasty things.', builder: 'Hiya! Need building blocks?', hairdresser: 'Time for a new look?',
    };
    el('div', 'baghelp', body, `${HELLO[info.job]} <small>(My swaps change every day.)</small>`);
    const list = el('div', 'trades', body);
    const draw = () => {
      list.innerHTML = '';
      for (const t of info.trades) {
        const row = el('div', 'trow', list);
        const can = t.give.every(([id, n]) => g.inv.count([id]) >= n);
        for (const [id, n] of t.give) {
          const s = el('div', 'slot' + (g.inv.count([id]) >= n ? '' : ' short'), row, slotHTML({ id, n }, true));
          s.title = `${n} ${itemName(id)}`;
        }
        el('div', 'tarrow', row, '➜');
        const out = el('div', 'slot big', row, slotHTML({ id: t.get[0], n: t.get[1] }, true));
        out.title = `${t.get[1]} ${itemName(t.get[0])}`;
        const b = el('button', 'btn ' + (can ? 'green' : ''), row, can ? 'Swap!' : 'Need more') as HTMLButtonElement;
        b.disabled = !can;
        b.onclick = () => {
          if (!t.give.every(([id, n]) => g.inv.count([id]) >= n)) return;
          for (const [id, n] of t.give) g.inv.remove([id], n);
          const d = itemDef(t.get[0]).tool || itemDef(t.get[0]).armor ? 0 : undefined;
          let left = 0;
          for (let k = 0; k < t.get[1]; k++) left += g.inv.add(t.get[0], 1, d);
          if (left) g.ents.drop(t.get[0], left, g.body.x, g.body.y + 1.2, g.body.z, d);
          sfx.thanks();
          g.villagers.cheer(m);
          const r = b.getBoundingClientRect();
          for (let k = 0; k < 5; k++) {
            const h = el('div', 'heartpop', this.layer, '❤');
            h.style.left = `${r.left + r.width / 2 + (Math.random() - 0.5) * 60}px`; h.style.top = `${r.top}px`;
            h.style.animationDelay = `${k * 0.08}s`;
            setTimeout(() => h.remove(), 1400);
          }
          const thx = el('div', 'thanks', row, 'Thank you! 😊');
          setTimeout(() => { thx.remove(); draw(); }, 900);
          g.inv.changed();
        };
      }
    };
    draw();
    const bye = el('button', 'btn big', body, 'Bye! 👋');
    bye.onclick = () => { sfx.click(); this.closeMenu(); };
  }

  // ---------------------------------------------------------------- swapping with the Good Witch (witch.ts)
  openWitch(m: Mob) {
    const g = this.game;
    witchTrade(g, m, this.panel(`🧙‍♀️ ${g.witches.nameOf(m)} the Good Witch`, 'trade'), this.layer, () => this.closeMenu());
  }
  /** The Sink: dye clothes (ui/wardrobe.ts). */
  openSink() { openSink(this); }

  openEmotes() {
    const net = this.game.net as Net | null;
    if (!net) return;
    const body = this.panel('Say something', 'emotes');
    const grid = el('div', 'phrases', body);
    PHRASES.forEach((p, i) => {
      const b = el('button', 'btn big', grid, p);
      b.onclick = () => { net.emote(i); this.closeMenu(); };
    });
  }

  openSettings() {
    const g = this.game;
    const body = this.panel('Settings', 'settings');
    settingsPanel(body, g.settings, () => {
      g.applySettings(); setVolume(g.settings.volume); void saveSettings(g.settings); this.h.update();
    });
    const back = el('button', 'btn green big', body, 'Done');
    back.onclick = () => { sfx.click(); this.openPause(); };
  }
  openHelp() {
    const body = this.panel('How to play', 'help');
    body.appendChild(helpContent());
    const back = el('button', 'btn green big', body, 'Got it!');
    back.onclick = () => { sfx.click(); this.openPause(); };
  }
  death() {
    const g = this.game;
    const body = this.panel('You fainted!', 'death');
    el('p', 'center', body, g.save.info.keepInventory ? 'Don\'t worry: everything in your bag is safe.' : 'Your things were dropped where you fell. Go back and pick them up!');
    const b = el('button', 'btn green big', body, 'Try again');
    b.onclick = () => { sfx.click(); g.respawn(); this.closeMenu(); };
  }
  sleep() {
    const f = el('div', 'sleepfade', this.layer);
    requestAnimationFrame(() => f.classList.add('on'));
    setTimeout(() => { this.game.sleepThrough(); this.toast('Good morning! ☀'); f.classList.remove('on'); }, 1300);
    setTimeout(() => f.remove(), 2400);
  }
}

// ---------------------------------------------------------------- your name and colour for playing with friends
export function identityPicker(box: HTMLElement, s: { name: string; color: number }, changed: () => void) {
  if (!s.name) { s.name = randomPlayerName(); s.color = Math.floor(Math.random() * COLORS.length); changed(); }
  const row = el('div', 'idrow', box);
  const tag = el('div', 'idname', row);
  const dice = el('button', 'btn icon', row, '🎲');
  const sw = el('div', 'swatches', box);
  const draw = () => {
    tag.innerHTML = `<i style="background:${COLORS[s.color] ?? COLORS[0]}"></i><span>${s.name}</span>`;
    sw.innerHTML = '';
    COLORS.forEach((c, i) => {
      const b = el('button', 'swatch' + (s.color === i ? ' on' : ''), sw);
      b.style.background = c;
      b.onclick = () => { sfx.click(); s.color = i; changed(); draw(); };
    });
  };
  dice.onclick = () => { sfx.click(); s.name = randomPlayerName(); changed(); draw(); };
  el('div', 'baghelp', box, 'Tap 🎲 for a new name. Names are picked for you so everyone stays safe.');
  draw();
}

// ---------------------------------------------------------------- help text
export function helpContent(): HTMLElement {
  const box = document.createElement('div');
  box.className = 'help';
  box.innerHTML = `
  <h3>Touch</h3>
  <ul>
    <li><b>Arrows</b> (bottom left) walk. Slide your thumb between them to go sideways. Tap ▲ twice and hold to run.</li>
    <li><b>In water</b> you float up. Swim into the shore to climb out; ⬇ dives.</li>
    <li><b>Drag</b> anywhere else to look around.</li>
    <li><b>Tap</b> anywhere to place a block or use something (doors, chests, beds) where the <b>+</b> in the middle points. Tap with a creature under the + to hit it.</li>
    <li><b>Hold</b> anywhere to dig or chop the block under the <b>+</b>.</li>
    <li><b>To eat</b>, pick the food in your hotbar, then tap and hold.</li>
    <li><b>▲</b> jumps. In Creative, tap it twice to fly; then use <b>⇧ ⇩</b> to go up and down.</li>
    <li><b>⬇</b> sneaks: you won't fall off edges.</li>
    <li><b>•••</b> opens your bag and crafting.</li>
  </ul>
  <h3>Computer</h3>
  <ul>
    <li><b>Click</b> the game to control it. <b>W A S D</b> walk, mouse looks, <b>Space</b> jumps (twice to fly in Creative), <b>Shift</b> sneaks, <b>Ctrl</b> runs.</li>
    <li><b>Left click</b> (hold) digs and hits. <b>Right click</b> places and uses. <b>Middle click</b> picks a block.</li>
    <li><b>To eat</b>, pick the food and hold the right mouse button.</li>
    <li><b>1–9</b> or the mouse wheel choose a hotbar slot. <b>E</b> opens your bag, <b>Q</b> drops an item, <b>Esc</b> pauses.</li>
  </ul>
  <h3>Your first day (Survival)</h3>
  <ol>
    <li>Hold on a tree trunk to get <b>logs</b>.</li>
    <li>Open your bag and craft <b>planks</b>, then a <b>workbench</b>. Place it.</li>
    <li>Tap the workbench and make <b>sticks</b> and a <b>wooden pickaxe</b>.</li>
    <li>Dig stone for <b>cobblestone</b>, then make stone tools and a <b>furnace</b>.</li>
    <li>Coal (black spots in stone) and sticks make <b>torches</b>. Build a shelter before night!</li>
    <li>Wool from sheep and planks make a <b>bed</b>: sleep in it to skip the night.</li>
  </ol>
  <h3>Creatures</h3>
  <p>Sheep, pigs, cows and chickens are friendly. Hold wheat (or seeds for chickens) and they follow you.
  At night <b>Gloomlings</b> hop around and <b>Mudlumps</b> shuffle about. They fade away in the morning sun.
  Choose <b>Peaceful</b> in the pause menu if you'd rather not meet them.</p>
  <h3>Other worlds</h3>
  <p>Build a ring of <b>Blocks of Diamond</b> around an empty space (at least 1 wide and 2 tall), then tap the ring
  with <b>Spark Dust</b> to open a portal to the <b>Glimmer Realm</b>. A ring of <b>Glowcap Bricks</b> opens to the
  <b>Underglow</b> when you plant a <b>glowshroom</b> on its inside bottom.</p>`;
  return box;
}

export { block, isBlockItem };
