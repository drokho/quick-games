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
  // night 4 on: not on the path; it reflects moonlight into the prism's beam, so every sunbeam counts for more
  {id: 'mirror', name: 'Moon Mirror', blurb: 'Bounces moonlight into the prism: more dawn from every sunbeam.', inp: null, ratio: 0, out: 'B', rate: 0, side: true, night: 4, cost: {res: 'E', base: 30, g: 1.35},
    ups: [{name: 'Silver Polish', blurb: 'Twice the moonlight', mul: 2, cost: 600},
          {name: 'Full Moon', blurb: 'Twice the moonlight', mul: 2, cost: 6000},
          {name: 'Moonbeam Halo', blurb: 'Three times the moonlight', mul: 3, cost: 6e4}]},
];
// the four machines on the path, in order (the mirror stands to one side)
export const PATH = MACHINES.filter(m => !m.side);
export const M = Object.fromEntries(MACHINES.map((m, i) => [m.id, {...m, i}]));

export const HELPERS = [
  {id: 'ff', name: 'Fireflies', blurb: 'Tap the star shard for you.', res: 'S', base: 25, g: 1.6, max: 10, need: 'well'},
  {id: 'owl', name: 'Snow Owl', blurb: 'Sits on one machine and doubles it, plus half more each level.', res: 'G', base: 30, g: 2.2, max: 5, need: 'lens'},
  {id: 'moth', name: 'Moth Crew', blurb: 'Hurry everything along the path: +20% each.', res: 'E', base: 20, g: 1.9, max: 10, need: 'forge'},
  {id: 'hare', name: 'Snow Hare', blurb: 'Hops in with a bundle of starlight, glow and embers every few seconds.', res: 'G', base: 60, g: 2.1, max: 5, need: 'lens', night: 3},
];
export const HARE_EVERY = 12;

// Rooster Feather perks: feathers you've earned stay as a speed-up forever; spending them on perks doesn't take that away
export const PERKS = [
  {id: 'head', name: 'Head Start', blurb: lv => ['Start each night with a Glow Lens', '…and an Ember Forge', '…and a Sun Prism'][lv] || 'Start with the whole path built', costs: [3, 8, 16], night: 2},
  {id: 'taps', name: 'Bright Taps', blurb: () => 'Each tap on the star shard gives more starlight', costs: [2, 5, 10], night: 2},
  {id: 'nest', name: 'Firefly Nest', blurb: () => 'Start each night with 2 more fireflies', costs: [3, 7, 14], night: 2},
  {id: 'sleep', name: 'Night Owl', blurb: () => 'Your factory works longer and faster while you\'re away', costs: [2, 6, 12], night: 3},
  {id: 'cheap', name: 'Thrifty Builders', blurb: () => 'Machines cost 15% less', costs: [4, 10, 20], night: 4},
  {id: 'golden', name: 'Golden Comb', blurb: () => '1 more Rooster Feather every dawn', costs: [5, 12, 24], night: 6},
  // after the Longest Night: a perk that never runs out
  {id: 'charm', name: 'Sun Charm', blurb: () => 'Everything 15% faster, and you can keep buying it', costs: Array.from({length: 60}, (_, i) => 6 + i * 4), night: 8},
];
export const PK = Object.fromEntries(PERKS.map(p => [p.id, p]));
export const perk = (s, id) => (s.perks && s.perks[id]) || 0;
export const featherLeft = s => s.feathers - (s.fSpent || 0);
export const perkOpen = (s, id) => s.night >= PK[id].night;
export const perkCost = (s, id) => PK[id].costs[perk(s, id)];
export const canPerk = (s, id) => perkOpen(s, id) && perk(s, id) < PK[id].costs.length && featherLeft(s) >= perkCost(s, id);
export function buyPerk(s, id) {
  if (!canPerk(s, id)) return false;
  s.fSpent = (s.fSpent || 0) + perkCost(s, id); s.perks[id] = perk(s, id) + 1;
  // a head start or nest bought mid-night applies right away
  if (id === 'head') for (const m of ['lens', 'forge', 'prism'].slice(0, s.perks.head)) s.lv[m] = Math.max(1, s.lv[m]);
  if (id === 'nest') s.help.ff = Math.max(s.help.ff, 2 * s.perks.nest);
  return true;
}

// what each night brings that's new (announced by the owl when the night starts)
export const NEW_AT = {
  2: [['shoot', 'Shooting stars', 'Tap them as they streak past for a burst of starlight.'], ['perks', 'Feather perks', 'Spend Rooster Feathers on perks. Tap your feathers.']],
  3: [['hare', 'Snow Hare', 'A new helper who hops in with bundles of goodies.'], ['sleep', 'Night Owl perk', 'Make your factory work harder while you\'re away.']],
  4: [['mirror', 'Moon Mirror', 'A new machine: it bounces moonlight into your sunbeams.'], ['cheap', 'Thrifty Builders perk', 'Machines cost less.']],
  5: [['aurora', 'Auroras', 'When the sky ripples green, everything runs twice as fast.'], ['flurry', 'Snow flurries', 'Snow can bury a machine. Tap it to dig it out!']],
  6: [['golden', 'Golden Comb perk', 'Earn more Rooster Feathers every dawn.']],
  7: [['longest', 'The Longest Night', 'The sleepiest sun of all. Wake it for a royal surprise.']],
  8: [['charm', 'Sun Charm perk', 'A perk you can keep buying forever, for the endless nights.']],
};
export const has = (s, key) => Object.entries(NEW_AT).some(([n, l]) => s.night >= +n && l.some(x => x[0] === key));
// the keepsakes left on the hill by each dawn, in order
export const KEEPSAKES = [['k-snowman', 'A snowman'], ['k-lanterns', 'Lanterns'], ['k-sled', 'A sled'], ['k-birdhouse', 'A birdhouse'], ['k-fort', 'A snow fort'], ['k-cocoa', 'A cocoa stand']];
export const H = Object.fromEntries(HELPERS.map(h => [h.id, h]));

// the nights get longer: night 7 is The Longest Night
export const LONGEST = 7;
// after the Longest Night the endless nights still grow, but more gently
export const nightTarget = n => Math.round(150 * Math.pow(5.4, Math.min(n, 7) - 1) * Math.pow(2.4, Math.max(0, n - 7)));
export const nightName = n => n === LONGEST ? 'The Longest Night' : n > LONGEST ? `Endless Night ${n - LONGEST}` : ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'][n - 1] + ' Night';
// Rooster Feathers for reaching dawn on night n; each feather is +25% to everything, forever
export const feathersFor = (n, s) => 2 * n + (s ? perk(s, 'golden') : 0);
export const featherMul = f => 1 + .1 * f;
export const OFFLINE_EFF = .5, OFFLINE_CAP_S = 8 * 3600;
export const offlineEff = s => OFFLINE_EFF + .1 * perk(s, 'sleep');
export const offlineCap = s => OFFLINE_CAP_S + 8 * 3600 * perk(s, 'sleep');

export function fresh(prev) {
  const s = {v: 1, night: 1, feathers: 0, fSpent: 0, perks: {}, dawns: 0, res: {S: 0, G: 0, E: 0}, dawn: 0, lv: {well: 0, lens: 0, forge: 0, prism: 0, mirror: 0},
    up: {well: [0, 0, 0], lens: [0, 0, 0], forge: [0, 0, 0], prism: [0, 0, 0], mirror: [0, 0, 0]}, help: {ff: 0, owl: 0, moth: 0, hare: 0}, owlOn: 'well',
    taps: 0, made: 0, nightT: 0, ftue: 0, mute: false, t: 0, seenOwl: false, seenNew: 1, hareT: 0, auroraT: 0, snowed: null, snowHP: 0, snowT: 0};
  if (prev) { for (const k of ['night', 'feathers', 'fSpent', 'dawns', 'ftue', 'mute', 'taps', 'seenNew', 'caughtStar']) s[k] = prev[k] ?? s[k]; s.perks = {...(prev.perks || {})}; s.seenOwl = true;
    // after the first night you wake up with a Star Well already pumping, plus whatever your perks start you with
    s.lv.well = 1;
    for (const m of ['lens', 'forge', 'prism'].slice(0, perk(s, 'head'))) s.lv[m] = 1;
    s.help.ff = 2 * perk(s, 'nest'); }
  return s;
}

export const costOf = (s, id) => { const c = M[id].cost; return Math.ceil(c.base * Math.pow(c.g, s.lv[id]) * Math.pow(.85, perk(s, 'cheap'))); };
export const upCost = (id, k) => M[id].ups[k].cost;
export const helpCost = (s, id) => { const h = H[id]; return Math.ceil(h.base * Math.pow(h.g, s.help[id])); };
export const globalMul = s => featherMul(s.feathers) * (1 + .15 * perk(s, 'charm')) * (1 + .2 * s.help.moth) * (s.auroraT > 0 ? 2 : 1);
export const owlMul = (s, id) => s.help.owl && s.owlOn === id ? 1.5 + .5 * s.help.owl : 1;
export const ratioOf = (s, id) => { let r = M[id].ratio; M[id].ups.forEach((u, k) => { if (s.up[id][k] && u.ratio) r = u.ratio; }); return r; };
// how much one machine slot makes per second at full speed
export function capRate(s, id) {
  if (s.snowed === id) return 0; // buried in snow until it's dug out
  const m = M[id]; let r = m.rate * s.lv[id];
  m.ups.forEach((u, k) => { if (s.up[id][k] && u.mul) r *= u.mul; });
  return r * owlMul(s, id) * globalMul(s);
}
export const tapValue = s => Math.max(1, Math.floor((1 + capRate(s, 'well') * .2) * (1 + perk(s, 'taps')) * 10) / 10);
export const fireflyRate = s => s.help.ff * 1.5; // taps per second
export const unlocked = (s, id) => { const m = M[id]; if (m.side) return s.night >= m.night && s.lv.prism > 0; return m.i === 0 || s.lv[MACHINES[m.i - 1].id] > 0; };
// the mirror: each level adds 6% more dawn per sunbeam, times its upgrades
export function mirrorMul(s) {
  if (!s.lv.mirror || s.snowed === 'mirror') return 1;
  let r = .06 * s.lv.mirror; M.mirror.ups.forEach((u, k) => { if (s.up.mirror[k]) r *= u.mul; });
  return 1 + r;
}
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
  // the prism's sunbeams all go to the dawn (the mirror makes each one count for more)
  s.dawn += pass * mirrorMul(s);
  // the snow hare brings a bundle every few seconds
  if (s.help.hare) { s.hareT += dt; if (s.hareT >= HARE_EVERY) { s.hareT -= HARE_EVERY; made.gift = hareGift(s, eff); for (const k of RES) s.res[k] += made.gift[k]; } }
  if (s.auroraT > 0) s.auroraT = Math.max(0, s.auroraT - dt);
  if (s.snowed) { s.snowT -= dt; if (s.snowT <= 0) { s.snowed = null; made.melted = true; } }
  s.made += made.B; s.nightT += dt;
  return made;
}

// a bundle: a few seconds' worth of what each machine makes
export const hareGift = (s, eff = 1) => { const n = s.help.hare * 3 * eff; return {S: capRate(s, 'well') * n, G: capRate(s, 'lens') * n * .5, E: capRate(s, 'forge') * n * .5}; };
// a caught shooting star: a burst of starlight, and a little glow and embers too
export const starGift = s => ({S: Math.max(20, capRate(s, 'well') * 20 + tapValue(s) * 15), G: capRate(s, 'lens') * 8, E: capRate(s, 'forge') * 6});
export function gift(s, g) { for (const k of RES) s.res[k] += g[k] || 0; }
// snow flurry: bury one machine (not the well) until it's dug out or melts
export const SNOW_TAPS = 5, SNOW_MELT = 40;
export function bury(s, id) { s.snowed = id; s.snowHP = SNOW_TAPS; s.snowT = SNOW_MELT; }
export function dig(s) { if (!s.snowed) return false; if (--s.snowHP <= 0) { s.snowed = null; return true; } return false; }
export function tap(s) { const v = tapValue(s); s.res.S += v; s.taps++; return v; }
export function canBuy(s, id) { return unlocked(s, id) && s.res[M[id].cost.res] >= costOf(s, id); }
export function buy(s, id) { if (!canBuy(s, id)) return false; s.res[M[id].cost.res] -= costOf(s, id); s.lv[id]++; return true; }
export function canUp(s, id, k) { return s.lv[id] > 0 && !s.up[id][k] && (k === 0 || s.up[id][k - 1]) && s.res[M[id].cost.res] >= upCost(id, k); }
export function upgrade(s, id, k) { if (!canUp(s, id, k)) return false; s.res[M[id].cost.res] -= upCost(id, k); s.up[id][k] = 1; return true; }
export function helpOpen(s, id) { return s.lv[H[id].need] > 0 && s.night >= (H[id].night || 1); }
export function canHelp(s, id) { return helpOpen(s, id) && s.help[id] < H[id].max && s.res[H[id].res] >= helpCost(s, id); }
export function hire(s, id) { if (!canHelp(s, id)) return false; s.res[H[id].res] -= helpCost(s, id); s.help[id]++; return true; }
export const isDawn = s => s.dawn >= target(s);
// reaching dawn: feathers in, everything else back to dark
export function sunrise(s) { const f = feathersFor(s.night, s); const n = fresh({...s, feathers: s.feathers + f, night: s.night + 1, dawns: s.dawns + 1}); return {next: n, feathers: f, keepsake: KEEPSAKES[s.dawns] || null}; }

// offline: run the factory at half speed in chunks, never quite reaching dawn (the sunrise is the player's moment)
export function offline(s, seconds) {
  const secs = Math.min(offlineCap(s), Math.max(0, seconds));
  if (secs < 30) return null;
  s.auroraT = 0; s.snowed = null; // events only happen while you watch
  const before = {...s.res, dawn: s.dawn};
  const chunk = Math.max(1, secs / 2000);
  for (let t = 0; t < secs; t += chunk) step(s, Math.min(chunk, secs - t), offlineEff(s));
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
