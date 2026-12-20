// Boosts: the Good Witch's potions (witch.ts) and a little sugar rush from chocolate. Each boost is a timer
// on the player; game.ts asks this file how fast you walk, how high you jump, whether you need air, how you
// fall and how much a hurt really hurts. Saved with the player (PlayerSave.boosts), cleared when you faint.
//
// Cheap on old tablets: a handful of numbers ticked once a frame, and the HUD row (round icons with a
// countdown ring, under the hearts) is only rebuilt when a whole second ticks over.

import { I } from './items';

export type BoostKind = 'speed' | 'gills' | 'jump' | 'feather' | 'hearty' | 'tough' | 'star' | 'sugar';
export interface BoostDef { kind: BoostKind; name: string; secs: number; color: string; dark: string; icon: string[] }

// 11 x 11 pixel symbols for the HUD: w = white, s = the boost's colour, d = its dark colour
const DEFS: BoostDef[] = [
  { kind: 'speed', name: 'Speedy Feet', secs: 180, color: '#ffb020', dark: '#8a4a00',
    icon: ['...........', '.....wwww..', '....wwwww..', '....wwww...', 'ss..wwww...', '....wwwww..', '.ss.wwwwww.', '....wwwwwww', 'sss.wwwwwww', '....ddddddd', '...........'] },
  { kind: 'gills', name: 'Fishgills', secs: 180, color: '#30a8f0', dark: '#0a4a80',
    icon: ['.......ww..', '......w..w.', '.......ww..', '...ww......', '..w..w.....', '...ww......', '.....wwwww.', '..wwwwwwwsw', '.wwwwwwwww.', '..wwwwwwwsw', '.....wwwww.'] },
  { kind: 'jump', name: 'Springy Jump', secs: 180, color: '#60e050', dark: '#1a6a10',
    icon: ['.....w.....', '....www....', '...wwwww...', '..wwwwwww..', '....www....', '....www....', '...........', '..ddddddd..', '...d...d...', '..ddddddd..', '...d...d...'] },
  { kind: 'feather', name: 'Feather Fall', secs: 180, color: '#b8a8ff', dark: '#4a3a9a',
    icon: ['........ww.', '.......www.', '......wwww.', '.....wwwdw.', '....wwwdww.', '...wwwdww..', '..wwwdww...', '..wwdww....', '..wdw......', '.dd........', 'd..........'] },
  { kind: 'hearty', name: 'Hearty', secs: 180, color: '#ff4a6a', dark: '#8a1020',
    icon: ['...........', '.ww...ww...', 'wwww.wwww..', 'wwwwwwwww..', 'wwwwwwwww..', '.wwwwwww.s.', '..wwwww.sss', '...www...s.', '....w......', '...........', '...........'] },
  { kind: 'tough', name: 'Toughskin', secs: 180, color: '#c08440', dark: '#5a3410',
    icon: ['...........', '.wwwwwwwww.', '.wwwwwwwww.', '.wwwwdwwww.', '.wwwdddwww.', '.wwwwdwwww.', '..wwwwwww..', '..wwwwwww..', '...wwwww...', '....www....', '.....w.....'] },
  { kind: 'star', name: 'Starshine', secs: 30, color: '#ffd020', dark: '#9a6a00',
    icon: ['.....w.....', '.....w.....', '....www....', 'wwwwwwwwwww', '.wwwwwwwww.', '..wwwwwww..', '..wwwwwww..', '.wwww.wwww.', '.www...www.', '.ww.....ww.', '...........'] },
  { kind: 'sugar', name: 'Sugar Rush', secs: 10, color: '#c07040', dark: '#4a2410',
    icon: ['...........', '...........', '.w.......w.', 'ww.wwwww.ww', '.wwwdwdwww.', '..wwwwwww..', '.wwwdwdwww.', 'ww.wwwww.ww', '.w.......w.', '...........', '...........'] },
];
export const BOOSTS = Object.fromEntries(DEFS.map(d => [d.kind, d])) as Record<BoostKind, BoostDef>;
/** Which boost each potion gives (item id -> kind). */
export const POTION: Record<number, BoostKind> = {
  [I.potion_speed]: 'speed', [I.potion_gills]: 'gills', [I.potion_jump]: 'jump', [I.potion_feather]: 'feather',
  [I.potion_hearty]: 'hearty', [I.potion_tough]: 'tough', [I.potion_star]: 'star',
};
export const isPotion = (id: number | undefined) => id !== undefined && POTION[id] !== undefined;
/** Extra (golden) health points the Hearty potion gives: 4 hearts, lost before your own. */
export const HEARTY_GOLD = 8;
/** Jump speed with Springy Jump: about 2.5 blocks high (the normal 8.6 is about 1.3). */
export const SPRING_JUMP = 12.1;
/** The fastest you fall with Feather Fall (blocks a second). */
export const FEATHER_FALL = 4;

/** What's saved with the player: [kind, seconds left] and the golden hearts left. */
export interface BoostSave { t: [string, number][]; gold?: number }

const iconCache = new Map<BoostKind, string>();
/** A round badge in the boost's colour with its symbol (a data URL, made once). */
export function boostIcon(k: BoostKind): string {
  const hit = iconCache.get(k);
  if (hit) return hit;
  const d = BOOSTS[k], c = document.createElement('canvas');
  c.width = c.height = 15;
  const g = c.getContext('2d')!;
  // a disc with a lit top-left and a darker rim
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
    const r = Math.hypot(x - 7, y - 7);
    if (r > 7.2) continue;
    g.fillStyle = r > 6.2 ? d.dark : d.color;
    g.fillRect(x, y, 1, 1);
    if (r <= 6.2 && x + y < 9) { g.fillStyle = 'rgba(255,255,255,0.3)'; g.fillRect(x, y, 1, 1); }
  }
  d.icon.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    g.fillStyle = ch === 'w' ? '#ffffff' : ch === 's' ? '#fff6c0' : d.dark;
    g.fillRect(x + 2, y + 2, 1, 1);
  }));
  const url = c.toDataURL();
  iconCache.set(k, url);
  return url;
}

export class Boosts {
  /** Seconds left of each active boost. */
  t: Partial<Record<BoostKind, number>> = {};
  /** Golden health points from Hearty (lost first when hurt). */
  gold = 0;
  has(k: BoostKind) { return (this.t[k] ?? 0) > 0; }
  get any() { for (const k in this.t) if ((this.t[k as BoostKind] ?? 0) > 0) return true; return false; }
  /** Start (or top up) a boost. */
  give(k: BoostKind, secs = BOOSTS[k].secs) {
    this.t[k] = Math.max(this.t[k] ?? 0, secs);
    if (k === 'hearty') this.gold = HEARTY_GOLD;
  }
  /** Count down; true when a boost ran out or a whole second ticked over (time to redraw the HUD). */
  tick(dt: number): boolean {
    let redraw = false;
    for (const key in this.t) {
      const k = key as BoostKind, was = this.t[k]!;
      const now = was - dt;
      if (Math.ceil(now) !== Math.ceil(was)) redraw = true;
      if (now <= 0) { delete this.t[k]; if (k === 'hearty') this.gold = 0; redraw = true; } else this.t[k] = now;
    }
    return redraw;
  }
  clear() { this.t = {}; this.gold = 0; }
  /** Walking speed multiplier (Speedy Feet 40%, a chocolate sugar rush 15%). */
  speedMul() { return this.has('speed') ? 1.4 : this.has('sugar') ? 1.15 : 1; }
  /**
   * How much of a hurt gets through: none with Starshine, half with Toughskin (the half point rounds up or
   * down at random, so it averages out), and golden hearts soak up what's left before your own hearts.
   */
  soften(n: number): number {
    if (this.has('star')) return 0;
    if (this.has('tough')) { const q = n / 2; n = Math.floor(q) + (Math.random() < q - Math.floor(q) ? 1 : 0); }
    if (this.gold > 0 && n > 0) { const g = Math.min(this.gold, n); this.gold -= g; n -= g; }
    return n;
  }
  toJSON(): BoostSave | undefined {
    const t = Object.entries(this.t).filter(([, s]) => (s ?? 0) > 0).map(([k, s]) => [k, Math.round(s! * 10) / 10] as [string, number]);
    return t.length ? { t, ...(this.gold ? { gold: this.gold } : {}) } : undefined;
  }
  load(s: BoostSave | undefined) {
    this.clear();
    if (!s || !Array.isArray(s.t)) return;
    for (const [k, secs] of s.t) if (BOOSTS[k as BoostKind] && Number.isFinite(secs) && secs > 0) this.t[k as BoostKind] = Math.min(secs, BOOSTS[k as BoostKind].secs);
    if (this.has('hearty')) this.gold = Math.max(0, Math.min(HEARTY_GOLD, Number(s.gold) || 0));
  }
  /** The HUD row: a badge per boost with a ring that empties as the time runs out, and the seconds left. */
  html(): string {
    let out = '';
    for (const d of DEFS) {
      const s = this.t[d.kind];
      if (!s || s <= 0) continue;
      const p = Math.max(0, Math.min(1, s / d.secs)), left = Math.ceil(s);
      const label = left >= 60 ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : `${left}`;
      out += `<div class="boost${d.kind === 'star' ? ' star' : ''}" style="--p:${Math.round(p * 360)}deg;--c:${d.color}" title="${d.name}"><img src="${boostIcon(d.kind)}"><b>${label}</b></div>`;
    }
    return out;
  }
}
