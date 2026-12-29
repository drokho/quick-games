// DEVICES, THE BELT, HEALTH PACKS, PARTS AND THE PAGE, as they work inside a mission.
//   - A device is something a scientist at camp can build. You carry up to BELT_SLOTS KINDS of
//     device on your belt (chosen on the briefing); each kind on the belt has its own button.
//     A device you find whose kind is not on your belt goes back to camp (G.toCamp) if you get out.
//   - Speed boosts and health packs are always with you and have buttons of their own.
//   - Parts (electronics, engine parts, scrap) come out of chests and bumps and are spent at camp.
//   - One page of field notes can turn up in a level's chests: likelier with every chest opened.
// What you own, what things cost and what a finished mission banks is in meta/gear.js.
// To add a device: add an entry to DEVICES (and a `use` here); to tie it to a monster, name it in
// monsters/lore.js. Nothing else needs to change: the belt, the buttons, the workshop and the
// loot tables all read DEVICES.
import { buzz } from '../run.js';
import { sfx } from '../core/audio.js';
import { puff } from '../core/fx.js';
import { hud } from '../core/hud.js';
import { msgs, note } from '../core/messages.js';
import { F, G } from '../core/state.js';
import { HP_MAX, dropping } from '../party/player.js';
import { MONSTERS } from '../registry.js';
import { throwLure } from './items.js';

export const BELT_SLOTS = 2;         // kinds of device you can carry (a camp upgrade adds a third)
export const KIT_CARRY = 3;          // health packs you can carry (camp upgrades add to it)
export const PACK_HEAL = 40;         // health a health pack gives back...
export const PACK_WARM = 30;         // ...and warmth
export const PACK_CD = 1.2;          // seconds before another can be used
export const SWEEP_TIME = 20;        // a trail sweeper: seconds you leave no footprints...
export const SWEEP_R = 420;          // ...and the prints this close to you that it wipes at once
export const SWEEP_REACH = 700;      // how far off a leviathan can be and still be slowed
export const SWEEP_BLIND = 6;        // seconds a tracker can smell nothing after its trail is wiped
export const SWEEP_SLOW = 4;         // ...and seconds a leviathan that is chasing you is slowed by the snow it throws back...
export const SWEEP_SLOWED = 0.6;     // ...to this share of its speed
export const PING_TIME = 40;         // a ground pinger: seconds the lurkers it finds stay shown...
export const PING_R = 650;           // ...and how far from you it reaches
export const PING_HARK = 3;          // seconds the leviathans it reaches stop dead and listen
export const HEAT_TIME = 30;         // a heat pack: seconds you lose no warmth (and it fills your warmth at once)
export const PAGE_BY = 6;            // the page is certain by this many chests (fewer on a level with fewer chests)
export const PART_NAMES = { elec: 'electronics', engine: 'engine parts', scrap: 'scrap' };
// what a supply building's chest holds besides its supplies, by the kind of building
export const HUT_PARTS = { radio: { elec: 2 }, cabin: { elec: 1, scrap: 1 }, shed: { engine: 2 } };
export const BUMP_PARTS = { scrap: 1 };   // under a bump that had something in it

// `cost` is in parts, two kinds each. `counters` is the monster it was invented for (monsters/lore.js names it too).
export const DEVICES = {
  noise: { id: 'noise', name: 'Noisemaker', short: 'Throw', color: '#12827a', counters: 'leviathan', cost: { elec: 1, scrap: 1 },
    text: 'Throw it. The leviathan, and anything else that hunts by sound, goes for the rattle and cannot hear you for a few seconds.' },
  sweep: { id: 'sweep', name: 'Trail sweeper', short: 'Sweep', color: '#4f63b0', counters: 'tracker', cost: { elec: 1, engine: 1 },
    text: `Wipes your tracks, and you leave none for ${SWEEP_TIME} seconds: the tracker loses your trail. It also throws snow behind you: a leviathan chasing you slows down for ${SWEEP_SLOW} seconds.` },
  ping: { id: 'ping', name: 'Ground pinger', short: 'Ping', color: '#a3284f', counters: 'lurker', cost: { elec: 2, scrap: 1 },
    text: `A thump through the snow. Leviathans near you stop to listen for ${PING_HARK} seconds. Lurkers near you show themselves for ${PING_TIME} seconds, and are slow to strike.` },
  heat: { id: 'heat', name: 'Heat pack', short: 'Heat', color: '#d9661f', counters: null, cost: { engine: 1, scrap: 2 },
    text: `Full warmth at once, and you lose none for ${HEAT_TIME} seconds: for cocoons, hiding and long waits.` }
};
// (`more`: what a medic at camp adds)
export const kitText = more => `Gives back ${PACK_HEAL + more} health and some warmth. Always with you, up to what you can carry.`;
// things the workshop builds that are not belt devices
export const SUPPLIES = {
  boost: { id: 'boost', name: 'Speed boost', cost: { engine: 1, scrap: 1 }, text: 'Go much faster for 6 seconds. Boosts are loud. Always with you.' },
  kit: { id: 'kit', name: 'Health pack', cost: { elec: 1, scrap: 2 }, text: kitText(0) }
};

// how many of a device you are carrying (noisemakers keep their old home, G.lures)
export const devCount = id => id === 'noise' ? G.lures : (G.dev[id] || 0);
export const onBelt = id => G.belt.includes(id);
// what the last gain*/giveLoot calls handed over, as [{ id, text }] for a pop with icons (core/fx.js drawPops):
// a caller empties it with takeGains() before giving, and again after to get this find's items
const got = [];
export const gained = (id, text) => { got.push({ id, text }); return text; };
export const takeGains = () => got.splice(0);
const pop = (text, x, y, icon) => G.pops.push({ x: x ?? G.player.x, y: (y ?? G.player.y) - 20, t: G.t, text, gold: true, long: true, items: icon ? [{ id: icon, text }] : null });

// (on the snowmobile the words go up a little ahead, or they are behind you before they are read)
const ahead = () => { const p = G.player, v = G.sled && G.sled.on ? G.sled.v * 0.55 : 0; return [p.x + p.fx * v, p.y + p.fy * v]; };

// Set up at the start of a mission (level.js reset()): the belt and what is on it, the packs, and the page.
// A mission started without the map (tests, bots) carries noisemakers only, as before.
export function resetDevices(loot) {
  const stock = loot.stock || {};
  G.belt = (loot.belt || ['noise']).filter(id => DEVICES[id]);
  G.dev = {};
  for (const id of G.belt) if (id !== 'noise') G.dev[id] = Math.max(0, (stock.dev || {})[id] | 0);
  if (!onBelt('noise')) G.lures = 0;                 // (reset() has just set it from the stock)
  G.kitCap = loot.kitCap || KIT_CARRY;
  G.kits = Math.min(G.kitCap, stock.kits ?? KIT_CARRY);
  G.kitCd = 0; G.sweep = 0; G.heat = 0; G.ping = 0; G.used = {};
  G.toCamp = { dev: {}, kits: 0 };
  G.partsGot = { elec: 0, engine: 0, scrap: 0 };
  // the page: { title, text, about } from meta/gear.js, or none (already found here, or a mission without the map)
  G.page = loot.page ? { def: loot.page, chests: 0, found: false, by: Math.max(1, Math.min(PAGE_BY, (loot.supplyHuts | 0) || PAGE_BY)) } : null;
}

// You found a device: onto the belt if its kind is there, otherwise it is set aside for camp.
export function gainDevice(id, n = 1) {
  const d = DEVICES[id];
  if (onBelt(id)) { if (id === 'noise') G.lures += n; else G.dev[id] = (G.dev[id] || 0) + n; return gained(id, `+${n} ${d.name.toUpperCase()}`); }
  G.toCamp.dev[id] = (G.toCamp.dev[id] || 0) + n;
  return gained(id, `+${n} ${d.name.toUpperCase()} (TO CAMP)`);
}
// A health pack: carried if there is room, otherwise set aside for camp.
export function gainKit() {
  if (G.kits < G.kitCap) { G.kits++; return gained('kit', '+1 HEALTH PACK'); }
  G.toCamp.kits++; return gained('kit', '+1 HEALTH PACK (TO CAMP)');
}
// Parts: { elec, engine, scrap }. Returns the line to show ("+2 ELECTRONICS").
export function gainParts(parts) {
  const out = [];
  for (const k in parts) { if (!parts[k]) continue; G.partsGot[k] = (G.partsGot[k] || 0) + parts[k]; out.push(gained(k, `+${parts[k]} ${(k === 'engine' && parts[k] === 1 ? 'engine part' : PART_NAMES[k]).toUpperCase()}`)); }
  return out.join(' · ');
}
export const hutParts = kind => HUT_PARTS[kind] || { scrap: 1 };

// The page. Called for every chest opened: the odds are chests opened / `by`, so the `by`th chest is certain.
export function chestPage(roll = Math.random()) {
  const pg = G.page;
  if (!pg || pg.found) return false;
  pg.chests++;
  if (roll >= pg.chests / pg.by) return false;
  pg.found = true; pg.at = pg.chests;
  sfx.pickup(); buzz('medium');
  note(`${pg.def.title}\n\n${pg.def.text}`, { icon: 'page' });
  return true;
}

const canUse = () => !msgs.open && G.mode === 'play' && !dropping();
// A health pack: health and some warmth back, at once.
export function useKit() {
  if (!canUse() || G.kits < 1 || G.kitCd > 0) return false;
  if (G.hp >= HP_MAX && G.warm >= 60) { pop('NOT HURT'); return false; }
  G.kits--; G.kitCd = PACK_CD; G.used.kit = (G.used.kit || 0) + 1;
  G.hp = Math.min(HP_MAX, G.hp + PACK_HEAL + (G.bonus.kitHeal || 0)); G.warm = Math.min(100, G.warm + PACK_WARM);
  pop('HEALTH PACK', null, null, 'kit'); sfx.pickup(); buzz('medium'); hud();
  return true;
}
// what each device does when its button is pressed; returns true if one was used up
const USE = {
  noise() { throwLure(); return false; },            // (throwLure counts it down itself, and throws a stick first if you hold one)
  sweep() {
    if (G.sweep > SWEEP_TIME - 1) return false;
    const p = G.player;
    G.prints = G.prints.filter(q => Math.hypot(q.x - p.x, q.y - p.y) > SWEEP_R);
    G.sweep = SWEEP_TIME;
    for (const m of G.beasts) { const k = MONSTERS[m.type]; if (k.loseScent) k.loseScent(m, SWEEP_BLIND); }
    // the snow it throws back: whatever is chasing you has to push through it (monsters/leviathan.js slows; the giant takes no notice)
    let n = 0; for (const m of G.beasts) if (m.type === 'leviathan' && (m.state === 'hunt' || m.state === 'charge') && Math.hypot(m.x - p.x, m.y - p.y) < SWEEP_REACH) { m.slowed = SWEEP_SLOW; n++; }
    for (let i = 0; i < 34; i++) { const a = Math.atan2(-p.fy, -p.fx) + (Math.random() - 0.5) * 1.1, v = 90 + Math.random() * 190; G.parts.push({ x: p.x - p.fx * 14, y: p.y - p.fy * 14, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.9, max: 0.9, r: 1.8 + Math.random() * 3.4, z: Math.random() * 12 }); }
    G.rings.push({ x: p.x, y: p.y, t: G.t }); puff(p.x, p.y, 14, 120, 0.6);
    pop(n ? 'TRAIL WIPED, LEVIATHAN SLOWED' : 'TRAIL WIPED', ...ahead(), 'sweep'); sfx.whoosh(); buzz('medium');
    return true;
  },
  ping() {
    if (G.ping > PING_TIME - 1) return false;
    const p = G.player;
    let n = 0, still = 0;
    for (const m of G.beasts) if (m.type === 'leviathan' && !m.fed && !(m.state === 'lunge' && m.leapt) && Math.hypot(m.x - p.x, m.y - p.y) < PING_R) { m.hark = PING_HARK; still++; puff(m.x, m.y, 8, 70, 0.5); }
    for (const m of G.beasts) { const k = MONSTERS[m.type]; if (k.reveal && Math.hypot(m.x - p.x, m.y - p.y) < PING_R) { k.reveal(m, PING_TIME); n++; } }
    G.ping = PING_TIME;
    G.rings.push({ x: p.x, y: p.y, t: G.t }); puff(p.x, p.y, 10, 90, 0.5);
    pop(n ? `PING: ${n} LYING IN WAIT` : still ? 'PING: STOPPED TO LISTEN' : 'PING: NOTHING NEAR', ...ahead(), 'ping'); sfx.thump(); buzz('medium');
    return true;
  },
  heat() {
    if (G.heat > HEAT_TIME - 1) return false;
    G.heat = HEAT_TIME; G.warm = 100;
    pop('HEAT PACK', null, null, 'heat'); sfx.pickup(); buzz('medium');
    return true;
  }
};
// The belt button in place `slot` (0, 1, 2), or a device by id.
export function useDevice(slot) {
  const id = typeof slot === 'string' ? slot : G.belt[slot];
  if (!id || !canUse()) return false;
  if (id !== 'noise' && devCount(id) < 1) return false;
  const used = USE[id]();
  if (used) { G.dev[id]--; G.used[id] = (G.used[id] || 0) + 1; hud(); }
  return used;
}
// seconds of a device's effect left (for its button's label)
export const devSecs = id => id === 'sweep' ? G.sweep : id === 'heat' ? G.heat : id === 'ping' ? G.ping : 0;
// how much of a device's effect is left, 0 to 1 (for its button)
export const devGoing = id => id === 'sweep' ? G.sweep / SWEEP_TIME : id === 'heat' ? G.heat / HEAT_TIME : id === 'ping' ? G.ping / PING_TIME : 0;

let sweepT = 0;
export function updateDevices(dt) {
  if (!F.playing) return;
  G.kitCd = Math.max(0, G.kitCd - dt);
  G.heat = Math.max(0, G.heat - dt);
  G.ping = Math.max(0, G.ping - dt);
  if (G.sweep > 0) {
    G.sweep = Math.max(0, G.sweep - dt);
    // the sweeper drags behind the last of the line: a little snow thrown up where prints would be
    sweepT -= dt;
    if (sweepT <= 0 && (G.player.moving || (G.sled && G.sled.on && G.sled.v > 30)) && !G.inside) { sweepT = 0.22; const last = G.party[G.party.length - 1] || G.player; puff(last.x, last.y + 4, 2, 26, 0.35); }
    if (G.sweep <= 0) pop('SWEEPER DONE');
  }
}
