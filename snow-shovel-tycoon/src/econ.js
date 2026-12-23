// Snow Shovel Tycoon: all the numbers in one place (no DOM, so tools/sim.mjs can run it in Node).

export const COLS = 6, ROWS = 8, TILES = COLS * ROWS;

// The places you can clear. `lots` driveways/sidewalks each, `pay` per cleared lot (lot i pays a bit more),
// snow depth dmin..dmax layers per tile, `cost` to unlock, `regrow` seconds before it snows again,
// `hire` = the price of the first friend there.
export const PLACES = [
  { id: 'maple', name: 'Maple Street', short: 'Maple St', kind: 'house', lots: 4, pay: 14, dmin: 1, dmax: 2, cost: 0, regrow: 5, hire: 12, lotWord: 'driveway' },
  { id: 'cul', name: 'Pine Cul-de-sac', short: 'Cul-de-sac', kind: 'house2', lots: 6, pay: 50, dmin: 1, dmax: 3, cost: 250, regrow: 5, hire: 60, lotWord: 'driveway' },
  { id: 'downtown', name: 'Downtown Shops', short: 'Downtown', kind: 'shop', lots: 6, pay: 220, dmin: 2, dmax: 3, cost: 2000, regrow: 5, hire: 350, lotWord: 'sidewalk' },
  { id: 'park', name: 'Willow Park', short: 'Park', kind: 'park', lots: 1, pay: 500, dmin: 3, dmax: 3, cost: 0, regrow: 0, hire: 0, lotWord: 'drift', special: true },
  { id: 'mall', name: 'Mega Mall Parking', short: 'Mall', kind: 'mall', lots: 6, pay: 1400, dmin: 2, dmax: 3, cost: 30000, regrow: 5, hire: 3000, lotWord: 'parking row', needYeti: true },
  { id: 'airport', name: 'Airport Runway', short: 'Airport', kind: 'runway', lots: 6, pay: 11000, dmin: 3, dmax: 3, cost: 300000, regrow: 5, hire: 25000, lotWord: 'runway strip', needYeti: true }
];
export const PLACE = Object.fromEntries(PLACES.map(p => [p.id, p]));

export const lotPay = (p, i) => Math.round(p.pay * (1 + 0.12 * i));

// Player gear: shovel = how wide you scoop, boots = how fast you dig, cocoa = stamina.
export const GEAR = {
  shovel: { name: 'Shovel', levels: [
    { label: 'Little shovel', r: 0.55, cost: 0 },
    { label: 'Big shovel', r: 0.95, cost: 25 },
    { label: 'Pusher shovel', r: 1.35, cost: 140 },
    { label: 'Mega scoop', r: 1.75, cost: 900 },
    { label: 'Golden scoop', r: 2.2, cost: 6000 }
  ] },
  boots: { name: 'Boots', levels: [
    { label: 'Rain boots', cool: 0.2, cost: 0 },
    { label: 'Snow boots', cool: 0.14, cost: 35 },
    { label: 'Grippy boots', cool: 0.09, cost: 200 },
    { label: 'Rocket boots', cool: 0.05, cost: 1500 }
  ] },
  cocoa: { name: 'Hot cocoa', levels: [
    { label: 'No cocoa', max: 60, regen: 12, cost: 0 },
    { label: 'Cup of cocoa', max: 100, regen: 18, cost: 20 },
    { label: 'Cocoa thermos', max: 120, regen: 22, cost: 160 },
    { label: 'Cocoa + marshmallows', max: 200, regen: 36, cost: 1100 },
    { label: 'Endless cocoa', max: 400, regen: 80, cost: 8000 }
  ] }
};

// Friends: rate = snow layers dug per second.
export const MAX_LVL = 10;
export const hireCost = (p, n) => Math.round(p.hire * Math.pow(1.4, n));
export const levelCost = (p, lvl) => Math.round(p.hire * 0.6 * Math.pow(1.75, lvl - 1));
export const friendRate = lvl => 5 * Math.pow(1.3, lvl - 1);

// Empire: equipment per place multiplies how fast the crew there digs.
export const EQUIP = [
  { name: 'Shovels', mult: 1, cost: () => 0 },
  { name: 'Snowblowers', mult: 2, cost: p => p.hire * 10 },
  { name: 'Plow trucks', mult: 5, cost: p => p.hire * 50 }
];
export const HQ = [
  { name: 'No HQ yet', mult: 1, cost: 0 },
  { name: 'Garage HQ', mult: 1.5, cost: 6000 },
  { name: 'Office HQ', mult: 2.25, cost: 60000 },
  { name: 'Snow Tower', mult: 3.4, cost: 600000 },
  { name: 'Snow Palace', mult: 5, cost: 4000000 }
];

// Things buried in the snow. `w` = how often it turns up, `cash` = coins in lot-pays.
export const ITEMS = [
  { id: 'mitten', name: 'Lost mitten', w: 30, cash: 0.3, text: 'Someone lost a mitten!' },
  { id: 'car', name: 'Toy car', w: 22, cash: 0.5, text: 'A little toy car!' },
  { id: 'coins', name: 'Pile of coins', w: 22, cash: 1, text: 'Coins under the snow!' },
  { id: 'ball', name: 'Snowy soccer ball', w: 12, cash: 0.6, text: 'A soccer ball from last summer!' },
  { id: 'chest', name: 'Frozen treasure chest', w: 7, cash: 6, text: 'A treasure chest, frozen in ice! Tap it to crack it!' },
  { id: 'penguin', name: 'Sleepy penguin', w: 4, cash: 0, text: 'A sleepy penguin! It joins your team: +10% pay!' },
  { id: 'flake', name: 'Golden snowflake', w: 2, cash: 0, text: 'A GOLDEN SNOWFLAKE! +25% pay forever!' }
];
export const ITEM = Object.fromEntries(ITEMS.map(i => [i.id, i]));
export const ITEM_CHANCE = 0.4;

export function pickItem(rand = Math.random) {
  const total = ITEMS.reduce((s, i) => s + i.w, 0);
  let r = rand() * total;
  for (const it of ITEMS) { if ((r -= it.w) < 0) return it.id; }
  return 'mitten';
}

// Pay multiplier from finds, the Yeti and the HQ.
export function payMult(s) {
  const pen = Math.min(10, s.found.penguin || 0), gold = s.found.flake || 0;
  return (1 + 0.1 * pen) * (1 + 0.25 * gold) * (s.yeti >= 2 ? 2 : 1) * HQ[s.hq].mult * (s.family ? 2 : 1);
}

export const YETI_STOMP_CD = 12;
export const DRIFT_REVEAL = 0.8; // share of the drift dug when Yuki wakes up

export function fmt(n) {
  n = Math.floor(n);
  if (n < 10000) return n.toLocaleString('en-US');
  const u = ['K', 'M', 'B', 'T'];
  let i = -1;
  while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
  return (n >= 100 ? n.toFixed(0) : n.toFixed(1)).replace(/\.0$/, '') + u[i];
}
