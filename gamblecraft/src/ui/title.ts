// Title screen, your worlds, and making a new world. Big friendly buttons; nothing hidden in tiny menus.

import { atlasReady, tileCanvas } from '../textures';
import { Difficulty, Mode, Settings, WorldInfo, deleteWorld, listWorlds, newWorldId, saveSettings } from '../save';
import { seedFrom } from '../noise';
import { sfx, setVolume, unlockAudio } from '../audio';
import { el } from './hud';
import { settingsPanel } from './settingsPanel';
import { helpContent, identityPicker } from './menus';
import { CODE_CHARS, NearbyRoom, nearbyWorlds, randomPlayerName } from '../net';

const ADJ = ['Sunny', 'Wobbly', 'Sparkly', 'Snowy', 'Giggly', 'Mossy', 'Golden', 'Sleepy', 'Windy', 'Jolly', 'Misty', 'Bouncy', 'Cozy', 'Mighty', 'Secret', 'Rainbow'];
const NOUN = ['Meadow', 'Mountain', 'Island', 'Valley', 'Forest', 'Kingdom', 'Hills', 'Canyon', 'Village', 'Lagoon', 'Castle', 'Prairie', 'Jungle', 'Cove', 'Peaks', 'Hollow'];
export const randomName = () => `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${NOUN[Math.floor(Math.random() * NOUN.length)]}`;

export interface TitleActions {
  play(info: WorldInfo, isNew: boolean): void;
  /** Join a friend's world by its code; rejects with a message to show. */
  join?(code: string, nearby?: boolean): Promise<void>;
}

/** A blocky landscape painted behind the title. */
function backdrop(parent: HTMLElement) {
  const c = el('canvas', 'tbg', parent) as HTMLCanvasElement;
  const draw = () => {
    const s = 4, T = 16 * s;
    c.width = Math.ceil(innerWidth / 2) * 2; c.height = Math.ceil(innerHeight / 2) * 2;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    sky.addColorStop(0, '#5aa8f0'); sky.addColorStop(1, '#bfe4ff');
    g.fillStyle = sky; g.fillRect(0, 0, c.width, c.height);
    // clouds
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (let i = 0; i < 6; i++) { const x = (i * 263) % c.width, y = 40 + (i * 97) % (c.height * 0.3); g.fillRect(x, y, T * 2, T / 2); g.fillRect(x + T / 2, y - T / 4, T, T / 2); }
    const cols = Math.ceil(c.width / T) + 1;
    const base = Math.floor(c.height / T) - 3;
    for (let i = 0; i < cols; i++) {
      const h = base - Math.round(1.6 + Math.sin(i * 0.55) * 1.2 + Math.sin(i * 0.21 + 1) * 1.4);
      for (let y = h; y * T < c.height; y++) {
        const name = y === h ? 'grass_side' : y < h + 3 ? 'dirt' : (i * 7 + y * 3) % 11 === 0 ? 'coal_ore' : (i * 5 + y) % 17 === 0 ? 'iron_ore' : 'stone';
        g.drawImage(tileCanvas(name), i * T, y * T, T, T);
      }
      if (i % 7 === 3) {
        for (let k = 1; k <= 4; k++) g.drawImage(tileCanvas('oak_log'), i * T, (h - k) * T, T, T);
        for (let dx = -2; dx <= 2; dx++) for (let dy = 4; dy <= 6; dy++) if (Math.abs(dx) + (dy - 4) < 4) g.drawImage(tileCanvas('oak_leaves_fast'), (i + dx) * T, (h - dy) * T, T, T);
      } else if (i % 5 === 1) g.drawImage(tileCanvas(i % 2 ? 'red_flower' : 'yellow_flower'), i * T, (h - 1) * T, T, T);
    }
  };
  void atlasReady().then(draw); // the block textures may still be being made
  addEventListener('resize', draw);
  return () => removeEventListener('resize', draw);
}

export class Title {
  root: HTMLDivElement;
  box: HTMLDivElement;
  private unbg: () => void;
  constructor(parent: HTMLElement, public settings: Settings, public actions: TitleActions) {
    this.root = el('div', 'title', parent);
    this.unbg = backdrop(this.root);
    this.box = el('div', 'tbox', this.root);
    this.home();
  }
  destroy() { this.unbg(); this.root.remove(); }

  private screen(title?: string, back?: () => void) {
    this.box.innerHTML = '';
    if (title) {
      const head = el('div', 'thead', this.box);
      if (back) { const b = el('button', 'btn back', head, '‹ Back'); b.onclick = () => { sfx.click(); back(); }; }
      el('h2', '', head, title);
    }
    return el('div', 'tcontent', this.box);
  }
  private button(parent: HTMLElement, label: string, cls: string, fn: () => void) {
    const b = el('button', 'btn ' + cls, parent, label);
    b.onclick = () => { unlockAudio(); sfx.click(); fn(); };
    return b;
  }

  home() {
    const c = this.screen();
    el('div', 'logo', c, '<span class="g">Gamble</span><span class="c">Craft</span>');
    el('div', 'tag', c, 'Dig. Build. Explore. Together.');
    const col = el('div', 'bigbtns', c);
    this.button(col, '▶ Play', 'green big', () => void this.worlds());
    if (this.actions.join) this.button(col, '🎮 Join a friend', 'big', () => this.joinScreen());
    this.button(col, 'Settings', '', () => this.settingsScreen());
    this.button(col, 'How to play', '', () => this.help());
    if (this.actions.join) this.nearbyList(c, col);
  }

  /** "Worlds on your Wi-Fi": friends' open worlds on the same internet connection, one tap to join. Checks every few seconds. */
  private nearbyList(parent: HTMLElement, before?: Element | null) {
    const box = el('div', 'nearby', parent);
    if (before) parent.insertBefore(box, before);
    box.style.display = 'none';
    let last = '';
    const check = async () => {
      if (!this.box.contains(box)) return;
      const rooms = await nearbyWorlds();
      if (!this.box.contains(box)) return;
      if (rooms === null) return; // this platform or server can't look; stop checking
      const key = JSON.stringify(rooms);
      if (key !== last) { last = key; this.drawNearby(box, rooms); }
      setTimeout(() => void check(), 3500);
    };
    void check();
  }
  private drawNearby(box: HTMLElement, rooms: NearbyRoom[]) {
    box.innerHTML = '';
    box.style.display = rooms.length ? '' : 'none';
    if (!rooms.length) return;
    el('div', 'nhead', box, '📡 Worlds on your Wi-Fi');
    for (const r of rooms) {
      const full = r.players >= r.maxPlayers;
      const row = el('div', 'nrow', box);
      el('div', 'nname', row, `<b>${escapeHTML(r.host)}</b>'s world <small>${r.players}/${r.maxPlayers}</small>`);
      const b = this.button(row, full ? 'Full' : 'Join', full ? '' : 'green', () => void this.joinNearby(r));
      b.disabled = full;
    }
  }
  private async joinNearby(r: NearbyRoom) {
    if (!this.settings.name) { this.settings.name = randomPlayerName(); void saveSettings(this.settings); }
    const c = this.screen('Joining…', () => this.home());
    el('p', 'center', c, `Asking <b>${escapeHTML(r.host)}</b> to let you in…<br><small>They need to tap ✓ on their screen.</small>`);
    try { await this.actions.join!(r.code, true); }
    catch (e) { if (this.box.contains(c)) this.message('Couldn\'t join', (e as Error).message || 'Couldn\'t join.', () => this.home()); }
  }

  async worlds() {
    const list = await listWorlds();
    if (!list.length) return this.newWorld();
    const c = this.screen('Your worlds', () => this.home());
    this.button(c, '+ Make a new world', 'green big', () => this.newWorld());
    const grid = el('div', 'worlds', c);
    for (const w of list) {
      const card = el('div', 'wcard', grid);
      const when = new Date(w.played);
      el('div', 'wname', card, escapeHTML(w.name));
      el('div', 'wmeta', card, `${w.mode === 'creative' ? '✨ Creative' : '⛏ Survival'}${w.flat ? ' · Flat' : ''} · ${when.toLocaleDateString()}`);
      const row = el('div', 'wbtns', card);
      this.button(row, 'Play', 'green', () => this.actions.play(w, false));
      this.button(row, '🗑', 'red icon', () => this.confirmDelete(w));
    }
  }
  private confirmDelete(w: WorldInfo) {
    const c = this.screen('Delete world?', () => void this.worlds());
    el('p', 'center', c, `Delete <b>${escapeHTML(w.name)}</b> forever? Everything built there will be gone.`);
    const row = el('div', 'rowbtns', c);
    this.button(row, 'Keep it', 'green big', () => void this.worlds());
    this.button(row, 'Delete', 'red big', async () => { await deleteWorld(w.id); void this.worlds(); });
  }

  newWorld() {
    const c = this.screen('New world', () => this.home());
    const info: WorldInfo = { id: newWorldId(), name: randomName(), seed: Math.floor(Math.random() * 2 ** 31), mode: 'survival', difficulty: 'easy', flat: false, created: Date.now(), played: Date.now(), keepInventory: true };
    const nameRow = el('div', 'namerow', c);
    const name = el('input', 'tinput', nameRow) as HTMLInputElement;
    name.type = 'text'; name.maxLength = 28; name.value = info.name; name.setAttribute('aria-label', 'World name');
    this.button(nameRow, '🎲', 'icon', () => { name.value = randomName(); });
    const modes = el('div', 'modes', c);
    const mk = (m: Mode, icon: string, title: string, text: string) => {
      const card = el('button', 'mode', modes, `<div class="mi">${icon}</div><b>${title}</b><small>${text}</small>`);
      card.onclick = () => { sfx.click(); info.mode = m; draw(); };
      return card;
    };
    const surv = mk('survival', '⛏', 'Survival', 'Gather, craft tools, and stay safe at night.');
    const crea = mk('creative', '✨', 'Creative', 'Every block, fly around, no danger.');
    const opts = el('div', 'opts', c);
    const diff = el('div', 'setrow', opts);
    el('div', 'setlabel', diff, 'Creatures at night');
    const dseg = el('div', 'seg', diff);
    const type = el('div', 'setrow', opts);
    el('div', 'setlabel', type, 'World');
    const tseg = el('div', 'seg', type);
    const keep = el('div', 'setrow', opts);
    el('div', 'setlabel', keep, 'When you faint<small>Keep your things, or drop them where you fell</small>');
    const kseg = el('div', 'seg', keep);
    const more = el('details', 'more', opts);
    el('summary', '', more, 'More options');
    const seedRow = el('div', 'setrow', more);
    el('div', 'setlabel', seedRow, 'World seed<small>The same seed makes the same world</small>');
    const seed = el('input', 'tinput small', seedRow) as HTMLInputElement;
    seed.type = 'text'; seed.placeholder = 'random'; seed.maxLength = 24;
    const draw = () => {
      surv.classList.toggle('on', info.mode === 'survival'); crea.classList.toggle('on', info.mode === 'creative');
      diff.style.display = info.mode === 'survival' ? '' : 'none';
      keep.style.display = info.mode === 'survival' ? '' : 'none';
      dseg.innerHTML = ''; tseg.innerHTML = ''; kseg.innerHTML = '';
      for (const [v, n] of [['peaceful', 'None'], ['easy', 'Easy'], ['normal', 'Normal']] as [Difficulty, string][]) {
        const b = el('button', 'segb' + (info.difficulty === v ? ' on' : ''), dseg, n); b.onclick = () => { sfx.click(); info.difficulty = v; draw(); };
      }
      for (const [v, n] of [[false, 'Hills & caves'], [true, 'Flat']] as [boolean, string][]) {
        const b = el('button', 'segb' + (info.flat === v ? ' on' : ''), tseg, n); b.onclick = () => { sfx.click(); info.flat = v; draw(); };
      }
      for (const [v, n] of [[true, 'Keep them'], [false, 'Drop them']] as [boolean, string][]) {
        const b = el('button', 'segb' + (info.keepInventory === v ? ' on' : ''), kseg, n); b.onclick = () => { sfx.click(); info.keepInventory = v; draw(); };
      }
    };
    draw();
    this.button(c, 'Make this world!', 'green big', () => {
      info.name = name.value.trim().slice(0, 28) || randomName();
      const s = seed.value.trim();
      if (s) info.seed = /^-?\d+$/.test(s) ? Number(s) | 0 : seedFrom(s);
      this.actions.play(info, true);
    });
  }

  joinScreen(err?: string) {
    const tc = this.screen('Join a friend', () => this.home());
    tc.classList.add('twide');
    const wrap = el('div', 'joinwrap', tc);
    const c = el('div', 'joinleft', wrap);
    identityPicker(c, this.settings, () => void saveSettings(this.settings));
    el('div', 'sub center', c, 'Type the code from your friend\'s screen:');
    let code = '';
    const boxes = el('div', 'bigcode entry', c);
    const go = this.button(c, 'Join!', 'green big', () => void send());
    const msg = el('p', 'center warn', c, err ? escapeHTML(err) : '');
    const keys = el('div', 'keypad', wrap);
    this.nearbyList(c, c.firstElementChild);
    const draw = () => {
      boxes.innerHTML = Array.from({ length: 6 }, (_, i) => `<span class="${i === code.length ? 'cur' : ''}">${code[i] ?? ''}</span>`).join('');
      go.disabled = code.length < 6;
    };
    const type = (ch: string) => { if (code.length < 6) { code += ch; draw(); if (code.length === 6) void send(); } };
    for (const ch of CODE_CHARS) { const k = el('button', 'key', keys, ch); k.onclick = () => { sfx.click(); type(ch); }; }
    const del = el('button', 'key wide', keys, '⌫'); del.onclick = () => { sfx.click(); code = code.slice(0, -1); draw(); };
    const onKey = (e: KeyboardEvent) => {
      if (!this.box.contains(boxes)) { removeEventListener('keydown', onKey); return; }
      const ch = e.key.toUpperCase();
      if (e.key === 'Backspace') { code = code.slice(0, -1); draw(); }
      else if (e.key === 'Enter' && code.length === 6) void send();
      else if (ch.length === 1 && CODE_CHARS.includes(ch)) type(ch);
    };
    addEventListener('keydown', onKey);
    const send = async () => {
      if (code.length < 6) return;
      go.disabled = true; go.textContent = 'Joining…'; msg.textContent = '';
      keys.style.pointerEvents = 'none';
      try { await this.actions.join!(code); removeEventListener('keydown', onKey); }
      catch (e) {
        keys.style.pointerEvents = '';
        go.textContent = 'Join!'; draw();
        msg.textContent = (e as Error).message || 'Couldn\'t join. Check the code.';
      }
    };
    draw();
  }

  settingsScreen() {
    const c = this.screen('Settings', () => this.home());
    settingsPanel(c, this.settings, () => { setVolume(this.settings.volume); void saveSettings(this.settings); });
  }
  help() {
    const c = this.screen('How to play', () => this.home());
    c.appendChild(helpContent());
  }
  message(title: string, text: string, back: () => void) {
    const c = this.screen(title, back);
    el('p', 'center', c, text);
    return c;
  }
}

export function escapeHTML(s: string) {
  return s.replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}
