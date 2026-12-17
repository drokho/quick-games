// Dawn Factory: the game rules, with no drawing and no SDK, so they can be simulated in Node (tools/balance.mjs).
// Starlight (S) → Glow (G) → Ember (E) → Sunbeam, and sunbeams fill the dawn.

export const RES = ['S', 'G', 'E'];
export const RES_NAME = {S: 'Starlight', G: 'Glow', E: 'Ember'};

// each machine: what it eats (and how many per one made), what it makes, how fast one level makes it, and what it costs
export const MACHINES = [
  {id: 'well', name: 'Star Well', blurb: 'Pumps starlight out of the snow.', inp: null, ratio: 0, out: 'S', rate: 1, cost: {res: 'S', base: 8, g: 1.16},
    ups: [{name: 'Deeper Well', blurb: 'Twice the starlight', mul: 2, cost: 120},
          {name: 'Shooting Stars', blurb: 'Twice the starlight', mul: 2, cost: 1500},
          {name: 'Wishing Well', blurb: 'Three times the starlight', mul: 3, cost: 2.4e4}]},
  {id: 'lens', name: 'Glow Lens', blurb: 'Focuses starlight into glow.', inp: 'S', ratio: 4, out: 'G', rate: .5, cost: {res: 'S', base: 50, g: 1.2},
    ups: [{name: 'Polish', blurb: 'Twice as fast', mul: 2, cost: 400},
          {name: 'Sharp Focus', blurb: 'Needs 2 starlight, not 4', ratio: 2, cost: 4000},
          {name: 'Twin Lens', blurb: 'Twice as fast', mul: 2, cost: 5e4}]},
  {id: 'forge', name: 'Ember Forge', blurb: 'Bakes glow into warm embers.', inp: 'G', ratio: 4, out: 'E', rate: .25, cost: {res: 'G', base: 8, g: 1.22},
    ups: [{name: 'Bellows', blurb: 'Twice as fast', mul: 2, cost: 150},
          {name: 'Hot Coals', blurb: 'Needs 2 glow, not 4', ratio: 2, cost: 1500},
          {name: 'Dragon Spark', blurb: 'Three times as fast', mul: 3, cost: 2e4}]},
  {id: 'prism', name: 'Sun Prism', blurb: 'Splits embers into sunbeams for the dawn.', inp: 'E', ratio: 4, out: 'B', rate: .12, cost: {res: 'E', base: 3, g: 1.25},
    ups: [{name: 'Facets', blurb: 'Twice as fast', mul: 2, cost: 80},
          {name: 'Rainbow Edge', blurb: 'Needs 2 embers, not 4', ratio: 2, cost: 800},
          {name: 'Sunstone', blurb: 'Three times as fast', mul: 3, cost: 9000}]},
];
export const M = Object.fromEntries(MACHINES.map((m, i) => [m.id, {...m, i}]));

export const HELPERS = [
  {id: 'ff', name: 'Fireflies', blurb: 'Tap the star shard for you.', res: 'S', base: 25, g: 1.6, max: 10, need: 'well'},
  {id: 'owl', name: 'Snow Owl', blurb: 'Sits on one machine and doubles it, plus half more each level.', res: 'G', base: 30, g: 2.2, max: 5, need: 'lens'},
  {id: 'moth', name: 'Moth Crew', blurb: 'Hurry everything along the path: +20% each.', res: 'E', base: 20, g: 1.9, max: 10, need: 'forge'},
];
export const H = Object.fromEntries(HELPERS.map(h => [h.id, h]));

// the nights get longer: night 7 is The Longest Night
export const LONGEST = 7;
export const nightTarget = n => Math.round(150 * Math.pow(4, n - 1));
export const nightName = n => n === LONGEST ? 'The Longest Night' : n > LONGEST ? `Night ${n}` : ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'][n - 1] + ' Night';
// Rooster Feathers for reaching dawn on night n; each feather is +25% to everything, forever
export const feathersFor = n => 2 * n;
export const featherMul = f => 1 + .15 * f;
export const OFFLINE_EFF = .5, OFFLINE_CAP_S = 8 * 3600;

export function fresh(prev) {
  const s = {v: 1, night: 1, feathers: 0, dawns: 0, res: {S: 0, G: 0, E: 0}, dawn: 0, lv: {well: 0, lens: 0, forge: 0, prism: 0},
    up: {well: [0, 0, 0], lens: [0, 0, 0], forge: [0, 0, 0], prism: [0, 0, 0]}, help: {ff: 0, owl: 0, moth: 0}, owlOn: 'well',
    taps: 0, made: 0, nightT: 0, ftue: 0, mute: false, t: 0, seenOwl: false};
  if (prev) { s.night = prev.night; s.feathers = prev.feathers; s.dawns = prev.dawns; s.ftue = prev.ftue; s.mute = prev.mute; s.taps = prev.taps; s.seenOwl = true;
    // after the first night you wake up with a Star Well already pumping
    s.lv.well = 1; }
  return s;
}

export const costOf = (s, id) => { const c = M[id].cost; return Math.ceil(c.base * Math.pow(c.g, s.lv[id])); };
export const upCost = (id, k) => M[id].ups[k].cost;
export const helpCost = (s, id) => { const h = H[id]; return Math.ceil(h.base * Math.pow(h.g, s.help[id])); };
export const globalMul = s => featherMul(s.feathers) * (1 + .2 * s.help.moth);
export const owlMul = (s, id) => s.help.owl && s.owlOn === id ? 1.5 + .5 * s.help.owl : 1;
export const ratioOf = (s, id) => { let r = M[id].ratio; M[id].ups.forEach((u, k) => { if (s.up[id][k] && u.ratio) r = u.ratio; }); return r; };
// how much one machine slot makes per second at full speed
export function capRate(s, id) {
  const m = M[id]; let r = m.rate * s.lv[id];
  m.ups.forEach((u, k) => { if (s.up[id][k] && u.mul) r *= u.mul; });
  return r * owlMul(s, id) * globalMul(s);
}
export const tapValue = s => Math.max(1, Math.floor((1 + capRate(s, 'well') * .2) * 10) / 10);
export const fireflyRate = s => s.help.ff * 1.5; // taps per second
export const unlocked = (s, id) => { const i = M[id].i; return i === 0 || s.lv[MACHINES[i - 1].id] > 0; };
export const target = s => nightTarget(s.night);

// what share of each machine's output is passed down the path to the next machine (the rest is banked to spend).
// Machines only ever run on what flows to them, never on the bank, so saving up for something always works
export const PASS = .6;
// advance the factory by dt seconds; eff scales everything (offline is half speed). Returns what was made, for the flow dots
export function step(s, dt, eff = 1, flow) {
  const made = {S: 0, G: 0, E: 0, B: 0};
  // taps and fireflies go straight to the bank
  s.res.S += fireflyRate(s) * tapValue(s) * dt * eff;
  let pass = capRate(s, 'well') * dt * eff; made.S = pass;
  for (const id of ['lens', 'forge', 'prism']) {
    const m = M[id], prev = MACHINES[m.i - 1].out;
    if (!s.lv[id]) { s.res[prev] += pass; pass = 0; if (flow) flow[id] = 0; continue; }
    const send = pass * PASS; s.res[prev] += pass - send;
    const r = ratioOf(s, id), cap = capRate(s, id) * dt * eff;
    const n = Math.min(cap, send / r);
    s.res[prev] += send - n * r; // what this machine couldn't take is banked too
    made[m.out] = n; pass = n;
    if (flow) flow[id] = cap > 0 ? n / cap : 0;
  }
  // the prism's sunbeams all go to the dawn
  s.dawn += pass;
  s.made += made.B; s.nightT += dt;
  return made;
}

export function tap(s) { const v = tapValue(s); s.res.S += v; s.taps++; return v; }
export function canBuy(s, id) { return unlocked(s, id) && s.res[M[id].cost.res] >= costOf(s, id); }
export function buy(s, id) { if (!canBuy(s, id)) return false; s.res[M[id].cost.res] -= costOf(s, id); s.lv[id]++; return true; }
export function canUp(s, id, k) { return s.lv[id] > 0 && !s.up[id][k] && (k === 0 || s.up[id][k - 1]) && s.res[M[id].cost.res] >= upCost(id, k); }
export function upgrade(s, id, k) { if (!canUp(s, id, k)) return false; s.res[M[id].cost.res] -= upCost(id, k); s.up[id][k] = 1; return true; }
export function helpOpen(s, id) { return s.lv[H[id].need] > 0; }
export function canHelp(s, id) { return helpOpen(s, id) && s.help[id] < H[id].max && s.res[H[id].res] >= helpCost(s, id); }
export function hire(s, id) { if (!canHelp(s, id)) return false; s.res[H[id].res] -= helpCost(s, id); s.help[id]++; return true; }
export const isDawn = s => s.dawn >= target(s);
// reaching dawn: feathers in, everything else back to dark
export function sunrise(s) { const f = feathersFor(s.night); const n = fresh(s); n.feathers += f; n.night++; n.dawns++; return {next: n, feathers: f}; }

// offline: run the factory at half speed in chunks, never quite reaching dawn (the sunrise is the player's moment)
export function offline(s, seconds) {
  const secs = Math.min(OFFLINE_CAP_S, Math.max(0, seconds));
  if (secs < 30) return null;
  const before = {...s.res, dawn: s.dawn};
  const chunk = Math.max(1, secs / 2000);
  for (let t = 0; t < secs; t += chunk) step(s, Math.min(chunk, secs - t), OFFLINE_EFF);
  s.dawn = Math.min(s.dawn, target(s) * .999);
  return {secs, S: s.res.S - before.S, G: s.res.G - before.G, E: s.res.E - before.E, dawn: s.dawn - before.dawn};
}

export function fmt(n) {
  if (!isFinite(n)) return '∞';
  if (n < 10) return (Math.floor(n * 10) / 10).toString();
  if (n < 1000) return Math.floor(n).toString();
  const u = ['K', 'M', 'B', 'T', 'Qa', 'Qi'];
  let i = -1; while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
  return (n < 10 ? Math.floor(n * 100) / 100 : n < 100 ? Math.floor(n * 10) / 10 : Math.floor(n)) + u[i];
}
