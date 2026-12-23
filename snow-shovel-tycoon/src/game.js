// Game state and rules: lots, snow, shoveling, friends, the drift, the empire. No drawing here;
// anything the player should see or hear goes out through emit() and is picked up by fx.js / ui.js.
import * as E from './econ.js';

const { COLS, ROWS, TILES, PLACES, PLACE, GEAR } = E;

// ------------------------------------------------------------------ events
const listeners = {};
export function on(name, fn) { (listeners[name] ||= []).push(fn); }
export function emit(name, data) { (listeners[name] || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }

// ------------------------------------------------------------------ friends
export const FRIEND_NAMES = ['Maya', 'Leo', 'Sam', 'Priya', 'Jojo', 'Ben', 'Zoe', 'Omar', 'Lily', 'Kai', 'Ava', 'Finn', 'Nia', 'Max', 'Rosa', 'Theo', 'Ivy', 'Raj', 'Mila', 'Eli', 'Hana', 'Gus', 'Luna', 'Ozzy', 'Pia', 'Dev', 'Tess', 'Bo'];

// ------------------------------------------------------------------ state
export const S = { s: null };

function rnd(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }

export function newLot(p) {
  const lot = { s: new Array(TILES).fill(0), item: null, regrow: 0, w: -1, dig: 0, wi: 0, fall: 0 };
  snowfall(lot, p);
  return lot;
}
export function snowfall(lot, p) {
  for (let i = 0; i < TILES; i++) lot.s[i] = p.special ? 3 : rnd(p.dmin, p.dmax);
  lot.item = null;
  if (!p.special && Math.random() < E.ITEM_CHANCE) lot.item = { t: rnd(0, TILES - 1), id: E.pickItem() };
  lot.regrow = 0; lot.wi = 0; lot.dig = 0; lot.fall = performance.now();
}
export function newPlace(id) {
  const p = PLACE[id];
  return { equip: 0, lots: Array.from({ length: p.lots }, () => newLot(p)) };
}

export function freshState() {
  return {
    v: 1, coins: 0, earned: 0, clears: 0, clearsAt: {},
    gear: { shovel: 0, boots: 0, cocoa: 0 },
    places: { maple: newPlace('maple') },
    friends: [], found: {},
    yeti: 0, driftMsg: 0, hq: 0, family: false, ended: false,
    contract: null, contractsDone: 0,
    goal: 0, intro: false, friendIntro: false,
    muted: false, lastSeen: 0, cur: { p: 'maple', l: 0 }, stamina: 60
  };
}

// fill in anything a save from an older version is missing
export function adopt(saved) {
  const s = Object.assign(freshState(), saved || {});
  s.gear = Object.assign({ shovel: 0, boots: 0, cocoa: 0 }, s.gear);
  for (const id of Object.keys(s.places)) {
    if (!PLACE[id]) { delete s.places[id]; continue; }
    const p = PLACE[id], pl = s.places[id];
    if (!Array.isArray(pl.lots) || pl.lots.length !== p.lots) s.places[id] = newPlace(id);
    for (const lot of s.places[id].lots) { if (!Array.isArray(lot.s) || lot.s.length !== TILES) snowfall(lot, p); lot.fall = 0; lot.dig = 0; }
  }
  if (!s.places.maple) s.places.maple = newPlace('maple');
  if (!s.places[s.cur.p] || !s.places[s.cur.p].lots[s.cur.l]) s.cur = { p: 'maple', l: 0 };
  if (s.yeti >= 2 && s.places.park) delete s.places.park;
  return s;
}

// ------------------------------------------------------------------ queries
export const st = () => S.s;
export const left = lot => { let n = 0; for (const d of lot.s) n += d; return n; };
export const curPlace = () => PLACE[S.s.cur.p];
export const curLot = () => S.s.places[S.s.cur.p].lots[S.s.cur.l];
export const shovelR = () => GEAR.shovel.levels[S.s.gear.shovel].r;
export const bootsCool = () => GEAR.boots.levels[S.s.gear.boots].cool;
export const cocoa = () => GEAR.cocoa.levels[S.s.gear.cocoa];
export const mult = () => E.payMult(S.s);
export const friendAt = (pid, l) => S.s.friends.find(f => f.p === pid && f.l === l) || null;
export const crewIn = pid => S.s.friends.filter(f => f.p === pid).length;
export const equipMult = pid => E.EQUIP[(S.s.places[pid] && S.s.places[pid].equip) || 0].mult;
export const friendDig = f => E.friendRate(f.lvl) * equipMult(f.p);

// coins per second the crew makes (for the HUD and for time away)
export function crewIncome() {
  const s = S.s; let inc = 0;
  for (const f of s.friends) {
    const p = PLACE[f.p], layers = (p.dmin + p.dmax) / 2 * TILES;
    inc += E.lotPay(p, f.l) * mult() / (layers / friendDig(f) + p.regrow);
  }
  return inc;
}

// ------------------------------------------------------------------ money
export function earn(n) { S.s.coins += n; S.s.earned += n; emit('coins'); }
export function spend(n) { if (S.s.coins < n) { emit('nope'); return false; } S.s.coins -= n; emit('coins'); return true; }

function paid(pid, l, who, bonus = 1) {
  const s = S.s, p = PLACE[pid], lot = s.places[pid].lots[l];
  const amount = Math.round(E.lotPay(p, l) * mult() * bonus);
  earn(amount);
  s.clears++; s.clearsAt[pid] = (s.clearsAt[pid] || 0) + 1;
  lot.regrow = p.regrow; lot.dig = 0;
  if (s.contract && s.contract.p === pid && s.contract.have < s.contract.need) s.contract.have++;
  emit('paid', { pid, l, who, amount, view: pid === s.cur.p && l === s.cur.l });
}

// ------------------------------------------------------------------ finding things in the snow
function found(pid, l, who) {
  const s = S.s, lot = s.places[pid].lots[l], it = lot.item;
  if (!it) return;
  lot.item = null;
  const def = E.ITEM[it.id], view = pid === s.cur.p && l === s.cur.l;
  const value = Math.max(1, Math.round(def.cash * E.lotPay(PLACE[pid], l) * mult()));
  if (it.id === 'chest' && who === 'you' && view) { emit('chest', { t: it.t, value }); return; }
  s.found[it.id] = (s.found[it.id] || 0) + 1;
  if (value && def.cash) earn(value);
  emit('found', { id: it.id, t: it.t, value: def.cash ? value : 0, who, view, pid });
}
export function openChest(value) {
  S.s.found.chest = (S.s.found.chest || 0) + 1;
  earn(value);
}

// ------------------------------------------------------------------ the player shoveling
let cool = new Float32Array(TILES);
export function resetCool() { cool = new Float32Array(TILES); }

// dig at grid coordinates (fx, fy) in tile units; returns layers removed
export function digAt(fx, fy) {
  const s = S.s, p = curPlace(), lot = curLot();
  if (lot.regrow > 0 && left(lot) === 0) return 0;
  const r = shovelR() + 0.2, cd = bootsCool();
  let n = 0;
  const x0 = Math.max(0, Math.floor(fx - r - 0.5)), x1 = Math.min(COLS - 1, Math.floor(fx + r + 0.5));
  const y0 = Math.max(0, Math.floor(fy - r - 0.5)), y1 = Math.min(ROWS - 1, Math.floor(fy + r + 0.5));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * COLS + x;
    if (!lot.s[i] || cool[i] > 0) continue;
    if (Math.hypot(x + 0.5 - fx, y + 0.5 - fy) > r) continue;
    if (s.stamina < 1) { emit('tired'); return n; }
    lot.s[i]--; s.stamina--; cool[i] = cd; n++;
    emit('scoop', { i, depth: lot.s[i] });
    if (!lot.s[i] && lot.item && lot.item.t === i) found(s.cur.p, s.cur.l, 'you');
  }
  if (n) afterDig(s.cur.p, s.cur.l, 'you');
  return n;
}
function afterDig(pid, l, who) {
  const lot = S.s.places[pid].lots[l];
  if (PLACE[pid].special) { emit('drift', { done: 1 - left(lot) / (TILES * 3) }); return; }
  if (left(lot) === 0) paid(pid, l, who);
}

// Yuki's stomp: clears the lot you're looking at in one go, for double pay
export function stomp() {
  const s = S.s, p = curPlace(), lot = curLot();
  if (p.special || left(lot) === 0) return false;
  for (let i = 0; i < TILES; i++) { if (lot.s[i] && lot.item && lot.item.t === i) { lot.s[i] = 0; found(s.cur.p, s.cur.l, 'yuki'); } lot.s[i] = 0; }
  paid(s.cur.p, s.cur.l, 'yuki', 2);
  return true;
}

// ------------------------------------------------------------------ the world ticking
export function update(dt) {
  const s = S.s;
  const c = cocoa();
  s.stamina = Math.min(c.max, s.stamina + c.regen * dt);
  for (let i = 0; i < TILES; i++) if (cool[i] > 0) cool[i] -= dt;
  for (const pid of Object.keys(s.places)) {
    const p = PLACE[pid];
    s.places[pid].lots.forEach((lot, l) => {
      if (p.special) return;
      if (lot.regrow > 0) {
        lot.regrow -= dt;
        if (lot.regrow <= 0) { snowfall(lot, p); emit('snowfall', { pid, l, view: pid === s.cur.p && l === s.cur.l }); }
        return;
      }
      const f = friendAt(pid, l);
      if (!f || left(lot) === 0) return;
      lot.dig += friendDig(f) * dt;
      while (lot.dig >= 1) {
        while (lot.wi < TILES && !lot.s[lot.wi]) lot.wi++;
        if (lot.wi >= TILES) break;
        lot.s[lot.wi]--; lot.dig--;
        if (!lot.s[lot.wi] && lot.item && lot.item.t === lot.wi) found(pid, l, f.name);
        if (pid === s.cur.p && l === s.cur.l) emit('crewScoop', { i: lot.wi, f });
      }
      if (left(lot) === 0) paid(pid, l, f.name);
    });
  }
  // the giant drift shows up once Downtown is going
  if (s.yeti === 0 && (s.clearsAt.downtown || 0) >= 1) {
    s.yeti = 1; s.places.park = newPlace('park');
    emit('driftAppears');
  }
  // city contracts in the empire stage
  if (s.yeti >= 2 && !s.contract) newContract();
}

export function newContract() {
  const s = S.s;
  const ids = Object.keys(s.places).filter(id => !PLACE[id].special);
  const pid = ids[Math.min(ids.length - 1, Math.max(0, ids.length - 1 - (s.contractsDone % 2)))];
  const need = 8 + 4 * Math.min(s.contractsDone, 5);
  const reward = Math.round(E.lotPay(PLACE[pid], 0) * need * 2.5 * mult());
  s.contract = { p: pid, need, have: 0, reward };
}
export function collectContract() {
  const s = S.s, c = s.contract;
  if (!c || c.have < c.need) return;
  earn(c.reward); s.contractsDone++; s.contract = null; newContract();
  emit('contract', c);
}

// ------------------------------------------------------------------ buying
export function gearNext(k) { return GEAR[k].levels[S.s.gear[k] + 1] || null; }
export function buyGear(k) {
  const n = gearNext(k); if (!n || !spend(n.cost)) return false;
  S.s.gear[k]++; if (k === 'cocoa') S.s.stamina = cocoa().max;
  emit('bought', { what: 'gear', k }); return true;
}
export function hireCostAt(pid) { return E.hireCost(PLACE[pid], crewIn(pid)); }
export function hire(pid, l) {
  const s = S.s;
  if (friendAt(pid, l) || !spend(hireCostAt(pid))) return false;
  const n = s.friends.length;
  const f = { name: FRIEND_NAMES[n % FRIEND_NAMES.length], look: n, p: pid, l, lvl: 1 };
  s.friends.push(f);
  emit('bought', { what: 'hire', f }); return true;
}
export function levelCostOf(f) { return E.levelCost(PLACE[f.p], f.lvl); }
export function levelUp(f) {
  if (f.lvl >= E.MAX_LVL || !spend(levelCostOf(f))) return false;
  f.lvl++; emit('bought', { what: 'level', f }); return true;
}
export function canUnlock(pid) { const p = PLACE[pid]; return !S.s.places[pid] && !p.special && (!p.needYeti || S.s.yeti >= 2); }
export function unlock(pid) {
  if (!canUnlock(pid) || !spend(PLACE[pid].cost)) return false;
  S.s.places[pid] = newPlace(pid);
  emit('bought', { what: 'place', pid }); return true;
}
export function equipNext(pid) { const lv = S.s.places[pid].equip; return E.EQUIP[lv + 1] || null; }
export function buyEquip(pid) {
  const n = equipNext(pid); if (!n || !spend(n.cost(PLACE[pid]))) return false;
  S.s.places[pid].equip++; emit('bought', { what: 'equip', pid }); return true;
}
export function hqNext() { return E.HQ[S.s.hq + 1] || null; }
export function buyHQ() {
  const n = hqNext(); if (!n || !spend(n.cost)) return false;
  S.s.hq++; emit('bought', { what: 'hq', lv: S.s.hq }); return true;
}

export function goTo(pid, l = 0) {
  const s = S.s; if (!s.places[pid]) return;
  s.cur = { p: pid, l: Math.min(l, s.places[pid].lots.length - 1) }; resetCool();
  emit('moved');
}
// the next lot here that's snowy and has nobody on it
export function nextOpenLot() {
  const s = S.s, pl = s.places[s.cur.p];
  for (let k = 1; k <= pl.lots.length; k++) {
    const l = (s.cur.l + k) % pl.lots.length, lot = pl.lots[l];
    if (left(lot) > 0 && !friendAt(s.cur.p, l)) return l;
  }
  return -1;
}

// ------------------------------------------------------------------ goals (the "what do I do next" ladder)
const anyEquip = lv => Object.values(S.s.places).some(p => p.equip >= lv);
export const GOALS = [
  { text: 'Drag your finger over the snow to shovel!', done: s => s.clears >= 1, reward: 5 },
  { text: 'Clear 3 driveways for your neighbors', done: s => s.clears >= 3, reward: 10 },
  { text: 'Buy a Big Shovel (Gear tab)', done: s => s.gear.shovel >= 1, reward: 10 },
  { text: 'Clear 6 driveways', done: s => s.clears >= 6, reward: 15 },
  { text: 'Hire your friend Maya (Crew tab)', done: s => s.friends.length >= 1, reward: 15 },
  { text: 'Get a cup of hot cocoa (Gear tab)', done: s => s.gear.cocoa >= 1, reward: 15 },
  { text: 'Hire a friend for every Maple Street driveway', done: () => crewIn('maple') >= 4, reward: 40 },
  { text: 'Unlock Pine Cul-de-sac (Places tab)', done: s => !!s.places.cul, reward: 60 },
  { text: 'Level up a friend to Lv 3', done: s => s.friends.some(f => f.lvl >= 3), reward: 80 },
  { text: 'Hire 4 friends on the Cul-de-sac', done: () => crewIn('cul') >= 4, reward: 150 },
  { text: 'Unlock Downtown Shops (Places tab)', done: s => !!s.places.downtown, reward: 300 },
  { text: 'Clear a sidewalk Downtown', done: s => (s.clearsAt.downtown || 0) >= 1, reward: 200 },
  { text: 'Dig out the GIANT drift in Willow Park!', done: s => s.yeti >= 2, reward: 1000 },
  { text: 'Build your Garage HQ (Empire tab)', done: s => s.hq >= 1, reward: 1500 },
  { text: 'Buy Snowblowers for a crew (Empire tab)', done: () => anyEquip(1), reward: 2000 },
  { text: 'Unlock the Mega Mall Parking lot', done: s => !!s.places.mall, reward: 6000 },
  { text: 'Finish a city contract (Empire tab)', done: s => s.contractsDone >= 1, reward: 8000 },
  { text: 'Buy Plow Trucks for a crew', done: () => anyEquip(2), reward: 15000 },
  { text: 'Unlock the Airport Runway', done: s => !!s.places.airport, reward: 50000 },
  { text: 'Build the Snow Tower HQ', done: s => s.hq >= 3, reward: 150000 },
  { text: 'Build the SNOW PALACE!', done: s => s.hq >= 4, reward: 0 }
];
export function goal() { return GOALS[S.s.goal] || null; }
export function checkGoals() {
  const s = S.s;
  for (let k = 0; k < 5; k++) {
    const g = goal();
    if (!g || !g.done(s)) return;
    s.goal++;
    if (g.reward) earn(g.reward);
    emit('goal', { g, next: goal() });
  }
}
