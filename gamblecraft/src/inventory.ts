// The player's bag: 36 slots (the first 9 are the hotbar) and 4 armour slots, plus crafting.

import { itemDef, maxStack } from './items';
import { needs, Recipe } from './recipes';
import { Slot, Stack } from './world/world';

export class Inventory {
  slots: Slot[] = new Array(36).fill(null);
  armor: Slot[] = [null, null, null, null]; // head, chest, legs, feet
  /** Clothes worn (clothesData.ts WEAR_SLOTS: hat, shirt, jacket, pants, gloves, shoes); only for looks. */
  wear: Slot[] = [null, null, null, null, null, null];
  sel = 0;
  onChange: (() => void)[] = [];

  changed() { for (const f of this.onChange) f(); }
  get held(): Slot { return this.slots[this.sel]; }

  /** Put items in (filling matching stacks first, hotbar first). Returns how many didn't fit. */
  add(id: number, n: number, d?: number): number {
    const max = maxStack(id);
    if (max > 1) for (let i = 0; i < 36 && n > 0; i++) {
      const s = this.slots[i];
      if (s && s.id === id && s.n < max) { const k = Math.min(n, max - s.n); s.n += k; n -= k; }
    }
    for (let i = 0; i < 36 && n > 0; i++) {
      if (this.slots[i]) continue;
      const k = Math.min(n, max);
      this.slots[i] = { id, n: k, d };
      n -= k;
    }
    this.changed();
    return n;
  }
  count(ids: number[]): number {
    let c = 0;
    for (const s of this.slots) if (s && ids.includes(s.id)) c += s.n;
    return c;
  }
  remove(ids: number[], n: number): boolean {
    if (this.count(ids) < n) return false;
    for (let i = 35; i >= 0 && n > 0; i--) {
      const s = this.slots[i];
      if (!s || !ids.includes(s.id)) continue;
      const k = Math.min(n, s.n);
      s.n -= k; n -= k;
      if (s.n <= 0) this.slots[i] = null;
    }
    this.changed();
    return true;
  }
  /** How many times a recipe can be made right now (ignores the workbench rule). */
  canMake(rc: Recipe): number {
    let best = 999;
    for (const nd of needs(rc)) best = Math.min(best, Math.floor(this.count(nd.ids) / nd.n));
    return best;
  }
  craft(rc: Recipe, times = 1): number {
    let made = 0;
    for (let t = 0; t < times; t++) {
      if (this.canMake(rc) < 1) break;
      // don't use up the ingredients if the result won't fit anywhere
      if (!this.fits(rc.out, rc.count)) break;
      for (const nd of needs(rc)) this.removeSpread(nd.ids, nd.n);
      this.add(rc.out, rc.count, itemDef(rc.out).tool || itemDef(rc.out).armor ? 0 : undefined);
      made++;
    }
    this.changed();
    return made;
  }
  /** Take from whichever accepted ingredient you have most of (so mixed planks work). */
  private removeSpread(ids: number[], n: number) {
    while (n > 0) {
      let best = -1, bestN = 0;
      for (const id of ids) { const c = this.count([id]); if (c > bestN) { bestN = c; best = id; } }
      if (best < 0) return;
      const k = Math.min(n, bestN);
      this.remove([best], k);
      n -= k;
    }
  }
  fits(id: number, n: number): boolean {
    const max = maxStack(id);
    let room = 0;
    for (const s of this.slots) {
      if (!s) room += max;
      else if (s.id === id) room += max - s.n;
      if (room >= n) return true;
    }
    return false;
  }
  /** Wear down the held tool. */
  useHeld(amount = 1) {
    const s = this.held;
    const t = s ? itemDef(s.id).tool : undefined;
    if (!s || !t) return;
    s.d = (s.d ?? 0) + amount;
    if (s.d >= t.uses) { this.slots[this.sel] = null; this.onBreakTool?.(); }
    this.changed();
  }
  onBreakTool?: () => void;
  armorPoints(): number {
    let p = 0;
    for (const a of this.armor) if (a) p += itemDef(a.id).armor?.points ?? 0;
    return p;
  }
  damageArmor() {
    for (let i = 0; i < 4; i++) {
      const a = this.armor[i];
      const def = a ? itemDef(a.id).armor : undefined;
      if (!a || !def) continue;
      a.d = (a.d ?? 0) + 1;
      if (a.d >= def.uses) this.armor[i] = null;
    }
  }
  toJSON() { return { slots: this.slots, armor: this.armor, sel: this.sel, wear: this.wear }; }
  load(o: { slots?: Slot[]; armor?: Slot[]; sel?: number; wear?: Slot[] } | undefined) {
    if (!o) return;
    if (o.slots) this.slots = o.slots.slice(0, 36).concat(new Array(Math.max(0, 36 - o.slots.length)).fill(null));
    if (o.armor) this.armor = o.armor.slice(0, 4);
    this.wear = [0, 1, 2, 3, 4, 5].map(i => o.wear?.[i] ?? null);
    this.sel = o.sel ?? 0;
    this.changed();
  }
}

export const clone = (s: Slot): Slot => (s ? { ...s } : null);
export const same = (a: Stack, b: Stack) => a.id === b.id && !itemDef(a.id).tool && !itemDef(a.id).armor;
