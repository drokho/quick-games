// The in-game overlay: hotbar, hearts and food, air bubbles, crosshair, messages and the touch buttons.

import { iconURL } from '../textures';
import { itemDef, itemName } from '../items';
import type { Game } from '../game';
import { Slot } from '../world/world';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: HTMLElement, html?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  parent?.appendChild(e);
  return e;
};

// little pixel icons for hearts, food and air
function pix(rows: string[], pal: Record<string, string>) {
  const c = document.createElement('canvas');
  c.width = 9; c.height = 9;
  const g = c.getContext('2d')!;
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }));
  return c.toDataURL();
}
const HEART = ['.kk...kk.', 'krrk.krrk', 'krwrkrrrk', 'krrrrrrrk', 'krrrrrrrk', '.krrrrrk.', '..krrrk..', '...krk...', '....k....'];
const HALF = ['.kk...kk.', 'krrk.keek', 'krwrkeeek', 'krrrreeek', 'krrrreeek', '.krrreek.', '..krrek..', '...kek...', '....k....'];
const FOOD = ['......kk.', '.....kbbk', '....kbbk.', '..kkkbk..', '.kmmmmk..', 'kmwmmmk..', 'kmmmmmk..', 'kmmmmk...', '.kkkk....'];
const FOODH = ['......kk.', '.....kbbk', '....kbbk.', '..kkkbk..', '.keemmk..', 'keeemmk..', 'keeemmk..', 'keeemk...', '.kkkk....'];
const BUB = ['..kkkk...', '.kbbbbk..', 'kbwbbbbk.', 'kbwbbbbk.', 'kbbbbbbk.', 'kbbbbbbk.', '.kbbbbk..', '..kkkk...', '.........'];
const ICONS = {
  heart: pix(HEART, { k: '#2a0a0a', r: '#ff3040', w: '#ffb0b0' }),
  half: pix(HALF, { k: '#2a0a0a', r: '#ff3040', w: '#ffb0b0', e: '#4a1a1a' }),
  heart0: pix(HEART, { k: '#2a0a0a', r: '#4a1a1a', w: '#4a1a1a' }),
  // Hearty potion's extra hearts (boosts.ts)
  gold: pix(HEART, { k: '#3a2400', r: '#ffc828', w: '#fff4b0' }),
  goldh: pix(HALF, { k: '#3a2400', r: '#ffc828', w: '#fff4b0', e: '#4a3410' }),
  food: pix(FOOD, { k: '#2a140a', b: '#f0e8d8', m: '#c8783a', w: '#f0b070' }),
  foodh: pix(FOODH, { k: '#2a140a', b: '#f0e8d8', m: '#c8783a', e: '#3a2414' }),
  food0: pix(FOOD, { k: '#2a140a', b: '#5a4a3a', m: '#3a2414', w: '#3a2414' }),
  bubble: pix(BUB, { k: '#0a2a5a', b: '#5ab0ff', w: '#e0f4ff' }),
  armor: pix(['.kkk.kkk.', 'kaaakaaak', 'kaaaaaaak', 'kawaaaaak', '.kaaaaak.', '.kaaaaak.', '.kaaaaak.', '.kaaaaak.', '..kkkkk..'], { k: '#202028', a: '#c8c8d8', w: '#ffffff' }),
};

export function slotHTML(s: Slot, big = false) {
  if (!s) return '';
  const def = itemDef(s.id);
  const wear = def.tool ? def.tool.uses : def.armor ? def.armor.uses : def.uses ?? 0;
  const bar = wear && s.d ? `<i class="wear"><b style="width:${Math.max(0, 100 - (s.d / wear) * 100)}%;background:hsl(${Math.max(0, 120 - (s.d / wear) * 120)},80%,50%)"></b></i>` : '';
  return `<img src="${iconURL(s.id, s.d)}" draggable="false" alt="">${s.n > 1 ? `<span class="n${big ? ' big' : ''}">${s.n}</span>` : ''}${bar}`;
}

export class Hud {
  root: HTMLDivElement;
  hotbar: HTMLDivElement;
  slots: HTMLDivElement[] = [];
  bars: HTMLDivElement;
  hearts: HTMLDivElement; food: HTMLDivElement; air: HTMLDivElement; armor: HTMLDivElement;
  /** Golden hearts (Hearty) and the potion boosts with their timers (boosts.ts). */
  gold: HTMLDivElement; boosts: HTMLDivElement; private boostKey = '';
  cross: HTMLDivElement;
  msg: HTMLDivElement;
  flashEl: HTMLDivElement;
  stats: HTMLDivElement;
  nameTip: HTMLDivElement;
  touchBtns: HTMLDivElement;
  jumpBtn: HTMLDivElement; sneakBtn: HTMLDivElement; upBtn: HTMLDivElement; downBtn: HTMLDivElement;
  loading: HTMLDivElement;
  talk: HTMLDivElement;
  /** The camera view button (touch) and the front view's "how to go back" hint. */
  viewBtn: HTMLDivElement; viewHint: HTMLDivElement;
  private viewKey = '';
  private msgTimer = 0;
  private tipTimer = 0;
  private lastSel = -1;
  private lastHeld = -1;
  private sneakOn = false;
  private liftKey = '';
  /** Button size cap so the lifted D-pad stays under the pause button on short screens. */
  private fitB = 999;
  private pauseBtn!: HTMLDivElement;
  private crossOn = false;
  private bottomEl!: HTMLElement;

  /** Brighten the crosshair while it's over a block or creature in reach (only touches the DOM on change). */
  setAim(on: boolean) {
    if (on === this.crossOn) return;
    this.crossOn = on;
    this.cross.classList.toggle('on', on);
  }

  private chargeEl!: HTMLDivElement;
  private chargeV = -1;
  /** The bow's draw, 0..1, as a ring filling round the crosshair (0 hides it). */
  setCharge(p: number) {
    const v = Math.round(p * 20) / 20;
    if (v === this.chargeV) return;
    this.chargeV = v;
    this.chargeEl.style.display = v > 0 ? 'block' : 'none';
    this.chargeEl.style.setProperty('--p', String(v * 360) + 'deg');
    this.chargeEl.classList.toggle('full', v >= 1);
  }

  constructor(public game: Game, parent: HTMLElement) {
    this.root = el('div', 'hud', parent);
    this.cross = el('div', 'cross', this.root);
    this.chargeEl = el('div', 'charge', this.root);
    this.chargeEl.style.display = 'none';
    this.flashEl = el('div', 'flash', this.root);
    this.msg = el('div', 'msg', this.root);
    this.stats = el('div', 'stats', this.root);
    this.nameTip = el('div', 'nametip', this.root);
    const bottom = el('div', 'bottom', this.root);
    this.bottomEl = bottom;
    this.bars = el('div', 'bars', bottom);
    const left = el('div', 'barl', this.bars);
    this.armor = el('div', 'row', left);
    this.gold = el('div', 'row', left);
    this.hearts = el('div', 'row', left);
    this.boosts = el('div', 'row boosts', left);
    const right = el('div', 'barr', this.bars);
    this.air = el('div', 'row', right);
    this.food = el('div', 'row', right);
    const hbRow = el('div', 'hbrow', bottom);
    this.hotbar = el('div', 'hotbar', hbRow);
    for (let i = 0; i < 9; i++) {
      const s = el('div', 'slot', this.hotbar);
      s.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); game.inv.sel = i; game.inv.changed(); });
      this.slots.push(s);
    }
    this.talk = el('div', 'hbtn talk', hbRow, '<span>💬</span>');
    this.talk.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); game.input.actions.push('talk'); });
    const bag = el('div', 'hbtn bag', hbRow, '<span>•••</span>');
    bag.title = 'Bag (E)';
    bag.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); game.input.actions.push('inventory'); });

    // touch buttons
    this.touchBtns = el('div', 'touch', this.root);
    const pause = this.pauseBtn = el('div', 'tbtn pause', this.touchBtns, '<span>❚❚</span>');
    pause.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); game.input.actions.push('pause'); });
    // camera view: first person, over the shoulder, front view (V / F5 on a keyboard)
    this.viewBtn = el('div', 'tbtn view', this.touchBtns, '<span>📷</span>');
    this.viewBtn.title = 'Camera view (V)';
    this.viewBtn.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); game.input.actions.push('view'); });
    this.viewHint = el('div', 'viewhint', this.root);
    const pad = el('div', 'dpad', this.touchBtns, '<b class="u">▲</b><b class="l">◀</b><b class="r">▶</b><b class="d">▼</b><i></i>');
    game.input.bindDpad(pad);
    this.jumpBtn = el('div', 'tbtn jump', this.touchBtns, '<span>⤒</span>');
    this.sneakBtn = el('div', 'tbtn sneak', this.touchBtns, '<span>⬇</span>');
    this.upBtn = el('div', 'tbtn up', this.touchBtns, '<span>⇧</span>');
    // 'fdown', not 'down': bindHold adds and removes 'down' as the pressed look
    this.downBtn = el('div', 'tbtn fdown', this.touchBtns, '<span>⇩</span>');
    game.input.bindHold(this.jumpBtn, d => game.input.touchJump(d));
    game.input.bindHold(this.upBtn, d => { game.input.flyUp = d; });
    game.input.bindHold(this.downBtn, d => { game.input.flyDown = d; });
    // sneak is a toggle on touch (much easier than holding)
    this.sneakBtn.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      this.sneakOn = !this.sneakOn; game.input.sneak = this.sneakOn;
      this.sneakBtn.classList.toggle('on', this.sneakOn);
    });
    // on horseback (horses.ts): a Get off button where the sneak button is (hidden while riding)
    const off = el('div', 'tbtn getoff', this.touchBtns, '<span>Get off</span>');
    off.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); game.input.actions.push('dismount'); });
    this.loading = el('div', 'loading', this.root, '<div class="lt">Building the world…</div><div class="lbar"><b></b></div>');
    this.update();
  }

  /** Keep sneak on after a menu closes (touch toggle). */
  restoreSneak() { if (this.sneakOn) this.game.input.sneak = true; }

  toast(text: string, ms = 2600) {
    this.msg.textContent = text;
    this.msg.classList.add('show');
    clearTimeout(this.msgTimer);
    this.msgTimer = window.setTimeout(() => this.msg.classList.remove('show'), ms);
  }
  /** A little screen shake (a blow caught on the shield). */
  shake() {
    const c = this.game.renderer.canvas;
    c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
  }
  flash(color: string) {
    this.flashEl.style.transition = 'none';
    this.flashEl.style.background = color;
    this.flashEl.style.opacity = '1';
    requestAnimationFrame(() => { this.flashEl.style.transition = 'opacity 0.5s'; this.flashEl.style.opacity = '0'; });
  }

  update() {
    const g = this.game, inv = g.inv;
    this.root.classList.toggle('is-touch', g.input.touch);
    this.root.classList.toggle('creative', g.creative);
    this.root.classList.toggle('riding', !!g.horses?.riding || !!g.boats?.riding || !!g.carts?.riding);
    if (this.root.classList.contains('flying') !== g.flying) {
      this.root.classList.toggle('flying', g.flying);
      this.jumpBtn.innerHTML = g.flying ? '<span>⇧</span>' : '<span>⤒</span>';
      this.downBtn.classList.remove('down'); g.input.flyDown = false;
    }
    for (let i = 0; i < 9; i++) {
      const s = this.slots[i];
      s.innerHTML = slotHTML(inv.slots[i]);
      s.classList.toggle('sel', i === inv.sel);
    }
    const held = inv.held?.id ?? 0;
    if (inv.sel !== this.lastSel || held !== this.lastHeld) {
      this.lastSel = inv.sel; this.lastHeld = held;
      if (held) {
        this.nameTip.textContent = itemName(held);
        this.nameTip.classList.add('show');
        clearTimeout(this.tipTimer);
        this.tipTimer = window.setTimeout(() => this.nameTip.classList.remove('show'), 1500);
      }
    }
    if (!g.creative) {
      this.hearts.innerHTML = row(g.health, ICONS.heart, ICONS.half, ICONS.heart0);
      this.food.innerHTML = row(g.hunger, ICONS.food, ICONS.foodh, ICONS.food0, true);
      const ap = inv.armorPoints();
      this.armor.innerHTML = ap ? row(ap, ICONS.armor, ICONS.armor, '', false, true) : '';
      const gold = g.boosts.gold;
      this.gold.innerHTML = gold > 0 ? row(gold, ICONS.gold, ICONS.goldh, '', false, true) : '';
      const air = Math.ceil(g.air);
      this.air.innerHTML = g.air < 10 ? new Array(Math.max(0, air)).fill(`<img src="${ICONS.bubble}">`).join('') : '';
    }
    this.bars.style.display = g.creative ? 'none' : '';
    // boosts: rebuilt only when a second ticks over
    const bh = g.boosts.html();
    if (bh !== this.boostKey) { this.boostKey = bh; this.boosts.innerHTML = bh; }
    this.root.classList.toggle('starshine', g.boosts.has('star'));
    this.talk.style.display = g.net ? '' : 'none';
    this.stats.style.display = g.settings.showFps || g.stats.show ? 'block' : 'none';
    if (g.settings.showFps || g.stats.show) {
      const b = g.body;
      this.stats.textContent = `${g.fps} fps · ${Math.round(g.renderer.scale * 100)}% · x ${Math.floor(b.x)} y ${Math.floor(b.y)} z ${Math.floor(b.z)} · day ${g.day}`;
    }
    const s = Math.max(0.7, Math.min(1.4, g.settings.controlSize));
    const narrow = Math.max(0.8, Math.min(1, innerWidth / 560));
    const bpx = Math.round(64 * s * narrow);
    // keep the D-pad and buttons above the hotbar and hearts
    // (measured against the touch layer, which isn't always innerHeight tall, and again when the
    // hearts/air rows change the hotbar block's height)
    const key = `${innerWidth}x${innerHeight}:${g.creative}:${this.bottomEl.offsetHeight}:${bpx}`;
    if (key !== this.liftKey && this.bottomEl.offsetHeight && this.touchBtns.offsetHeight) {
      this.liftKey = key;
      const r = this.bottomEl.getBoundingClientRect(), t = this.touchBtns.getBoundingClientRect();
      const lift = Math.max(0, Math.round(t.bottom - r.top + 8));
      // only lift a side if the hotbar actually reaches under it
      const liftL = r.left - t.left < 18 + bpx * 2.9 + 8 ? lift : 0;
      this.touchBtns.style.setProperty('--liftL', `${liftL}px`);
      this.touchBtns.style.setProperty('--liftR', r.right > t.right - (bpx * 2.75 + 34) ? `${lift}px` : '0px');
      // short screens (phone landscape): shrink the buttons until the lifted D-pad (3.45 b tall with
      // its gap) fits under the pause button (0.8 b) with 8 px to spare
      this.fitB = Math.max(40, Math.floor((t.height - liftL - this.pauseBtn.offsetTop - 8) / 4.25));
    }
    this.touchBtns.style.setProperty('--b', `${Math.min(bpx, this.fitB)}px`);
    // the front view hides the crosshair and says how to go back (beside the 📷 button on touch)
    const v = g.view, vk = `${v}:${g.input.touch}:${innerWidth}x${innerHeight}:${Math.min(bpx, this.fitB)}`;
    if (vk !== this.viewKey) {
      this.viewKey = vk;
      this.root.classList.toggle('view-front', v === 2);
      this.viewBtn.classList.toggle('on', v !== 0);
      this.viewHint.textContent = g.input.touch ? 'Front view: tap 📷 to go back' : 'Front view: press V to go back';
      if (v === 2 && g.input.touch) {
        const r = this.viewBtn.getBoundingClientRect(), o = this.root.getBoundingClientRect();
        this.viewHint.style.left = `${Math.round(r.right - o.left + 10)}px`; this.viewHint.style.top = `${Math.round(r.top - o.top + r.height / 2)}px`;
        this.viewHint.classList.add('side');
      } else { this.viewHint.style.left = ''; this.viewHint.style.top = ''; this.viewHint.classList.remove('side'); }
    }
    this.loading.style.display = g.loadedOnce ? 'none' : 'flex';
    if (!g.loadedOnce) (this.loading.querySelector('b') as HTMLElement).style.width = `${Math.round(g.loadProgress() * 100)}%`;
  }
}

function row(v: number, full: string, half: string, empty: string, rtl = false, onlyFull = false) {
  const out: string[] = [];
  for (let i = 0; i < 10; i++) {
    const x = v - i * 2;
    const src = x >= 2 ? full : x === 1 ? half : empty;
    if (onlyFull && x <= 0) continue;
    out.push(src ? `<img src="${src}">` : '');
  }
  if (rtl) out.reverse();
  return out.join('');
}
