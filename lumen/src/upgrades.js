// The store: embers you gather are the currency; upgrades power up your spark, looks change how it shines.
// Everything is in-game only, never real money.
import { store } from './run.js';

// each upgrade lists its value at every level (index 0 = not bought) and the price of each next level
export const UPGRADES = [
  { id: 'shield', name: 'Shield', about: 'Your shield lasts longer, then recharges faster.',
    values: [{ dur: 2, cd: 25 }, { dur: 2.75, cd: 25 }, { dur: 3.5, cd: 25 }, { dur: 4.25, cd: 25 }, { dur: 5, cd: 25 }, { dur: 5, cd: 18 }],
    prices: [150, 300, 500, 800, 1200],
    show: v => v.cd < 25 ? `${v.dur}s, every ${v.cd}s` : `${v.dur}s` },
  { id: 'magnet', name: 'Magnet', about: 'Nearby embers drift to you. The pull reaches farther each level.',
    values: [60, 90, 120, 150, 180, 210], prices: [120, 250, 450, 750, 1100],
    show: v => `${v} reach` },
  { id: 'trail', name: 'Longer trail', about: 'Your trail holds more beads, so you can draw bigger loops.',
    values: [3.85, 4.4, 5, 5.6, 6.3], prices: [150, 350, 650, 1000],
    show: v => `${Math.round(v / BEAD)} beads` },
  // endless: no top level; each level adds a charge (and, for the first three, reach), and costs more than the last
  { id: 'pulse', name: 'Pulse', about: 'Carry one more pulse charge each level. The first three levels also push shadows farther.', endless: true,
    value: l => ({ max: 3 + l, r: 290 + 30 * Math.min(l, 3) }), price: l => Math.round(200 * Math.pow(1.75, l) / 10) * 10,
    show: v => `${v.max} charges, ${v.r} reach` },
  { id: 'start', name: 'Bright start', about: 'Begin every level with more glow.',
    values: [50, 60, 70], prices: [250, 600], show: v => `${v} glow` },
  { id: 'burn', name: 'Slow burn', about: 'Your glow fades more slowly.',
    values: [1, .9, .82, .75], prices: [200, 450, 800], show: v => v < 1 ? `${Math.round((1 - v) * 100)}% slower` : 'normal' },
  { id: 'close', name: 'Close calls', about: 'Slipping past a shadow gives more light.',
    values: [5, 8, 11, 15], prices: [120, 280, 500], show: v => `+${v} light` }
];
// one bead of trail is this many seconds of movement
export const BEAD = .35;

export const COLORS = [
  { id: 'amber', name: 'Amber', rgb: '255,200,110', price: 0 },
  { id: 'rose', name: 'Rose', rgb: '255,140,175', price: 300 },
  { id: 'mint', name: 'Mint', rgb: '130,255,195', price: 300 },
  { id: 'ice', name: 'Ice', rgb: '160,215,255', price: 300 },
  { id: 'coral', name: 'Coral', rgb: '255,135,95', price: 400 },
  { id: 'rainbow', name: 'Rainbow', rgb: null, price: 1500 }
];
// every trail style has its own power (applied in main.js, see tail())
export const TRAILS = [
  { id: 'smooth', name: 'Smooth', price: 0, about: 'Loops close from a little farther away.' },
  { id: 'sparkle', name: 'Sparkle dust', price: 400, about: 'Your trail picks up the embers it touches.' },
  { id: 'comet', name: 'Comet', price: 500, about: 'You fly 10% faster.' },
  { id: 'ribbon', name: 'Dotted ribbon', price: 400, about: 'Two more beads of trail.' },
  { id: 'frost', name: 'Frost line', price: 700, about: 'Shadows that touch your trail slow to half speed for 2s.' },
  { id: 'blaze', name: 'Blaze', price: 800, about: 'Every shadow you dispel drops 2 more embers.' },
  { id: 'storm', name: 'Storm', price: 1000, about: 'Closing a loop sends out a jolt that stuns the shadows around it.' }
];
export const SNUFFS = [
  { id: 'implode', name: 'Implode and flash', price: 0 },
  { id: 'firework', name: 'Firework burst', price: 600 },
  { id: 'shatter', name: 'Shatter to embers', price: 600 },
  { id: 'smoke', name: 'Smoke and eyes', price: 600 }
];
export const LOOKS = { color: COLORS, trail: TRAILS, snuff: SNUFFS };

// first visit: your lantern so far becomes your starting embers
if (store.get('embers') === undefined) store.set('embers', store.get('lantern', 0));

export const embers = () => store.get('embers', 0);
export const addEmbers = n => { if (n > 0) store.set('embers', embers() + n); };
const levels = () => store.get('up', {});
export const level = id => levels()[id] || 0;
export const upgrade = id => UPGRADES.find(u => u.id === id);
export const stat = id => { const u = upgrade(id); return u.endless ? u.value(level(id)) : u.values[Math.min(level(id), u.values.length - 1)]; };
export const nextPrice = id => { const u = upgrade(id); return u.endless ? u.price(level(id)) : u.prices[level(id)]; };

// shield activations you carry: each one raises your shield even while it's recharging. Picked up or bought, no limit;
// every one you buy costs a little more than the last
export const shields = () => store.get('shields', 0);
export const addShield = (n = 1) => store.set('shields', shields() + n);
export const useShield = () => { if (shields() <= 0) return false; store.set('shields', shields() - 1); return true; };
export const shieldPrice = () => 60 + 25 * store.get('shieldsBought', 0);
export function buyShield() {
  const p = shieldPrice(); if (embers() < p) return false;
  store.set('embers', embers() - p); addShield(); store.set('shieldsBought', store.get('shieldsBought', 0) + 1);
  return true;
}
export function buyUpgrade(id) {
  const p = nextPrice(id);
  if (p === undefined || embers() < p) return false;
  store.set('embers', embers() - p);
  store.set('up', { ...levels(), [id]: level(id) + 1 });
  return true;
}

const owned = () => store.get('owned', []);
export const equipped = slot => store.get('equip', {})[slot] || LOOKS[slot][0].id;
export const owns = (slot, id) => LOOKS[slot].find(x => x.id === id).price === 0 || owned().includes(`${slot}:${id}`);
// buys the look if needed (when affordable), then wears it
export function chooseLook(slot, id) {
  const item = LOOKS[slot].find(x => x.id === id);
  if (!owns(slot, id)) {
    if (embers() < item.price) return false;
    store.set('embers', embers() - item.price);
    store.set('owned', [...owned(), `${slot}:${id}`]);
  }
  store.set('equip', { ...store.get('equip', {}), [slot]: id });
  return true;
}

// your orb's color right now; rainbow races through full, vivid hues (one lap every 2.4s)
export function orbRGB(t) {
  const c = COLORS.find(x => x.id === equipped('color'));
  if (c.rgb) return c.rgb;
  const h = ((t * 150) % 360 + 360) % 360, f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (.12 + .88 * (.5 - .5 * Math.max(-1, Math.min(k - 3, 9 - k, 1))))); };
  return `${f(0)},${f(8)},${f(4)}`;
}
