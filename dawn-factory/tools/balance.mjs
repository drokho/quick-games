// Plays Dawn Factory with a bottleneck-chasing bot and prints how long each night takes. node tools/balance.mjs [nights] [taps/s]
import * as G from '../src/sim.js';
const nights = +process.argv[2] || 8, tps = +(process.argv[3] ?? 2);
let s = G.fresh();
const ids = ['well', 'lens', 'forge', 'prism'];
const perksBought = [];
// each machine's capacity in sunbeams per second
function caps(s) {
  const r = {lens: G.ratioOf(s, 'lens'), forge: G.ratioOf(s, 'forge'), prism: G.ratioOf(s, 'prism')};
  const P = G.PASS; return {well: G.capRate(s, 'well') * P ** 3 / (r.lens * r.forge * r.prism), lens: G.capRate(s, 'lens') * P ** 2 / (r.forge * r.prism), forge: G.capRate(s, 'forge') * P / r.prism, prism: G.capRate(s, 'prism')};
}
for (let n = 0; n < nights; n++) {
  let t = 0; const firsts = {};
  while (!G.isDawn(s) && t < 6 * 3600) {
    const dt = .25; t += dt;
    if (Math.random() < tps * dt) G.tap(s);
    G.step(s, dt, 1);
    const c = caps(s);
    const open = ids.filter(id => G.unlocked(s, id));
    // the bottleneck: the open machine with the least capacity (an unbuilt one first)
    const b = open.find(id => !s.lv[id]) || open.reduce((a, id) => c[id] < c[a] ? id : a, open[0]);
    for (let k = 0; k < 3; k++) G.upgrade(s, b, k);
    if (G.buy(s, b)) firsts[b] ??= Math.round(t);
    for (const id of ids) for (let k = 0; k < 3; k++) if (G.upCost(id, k) < s.res[G.M[id].cost.res] * .5) G.upgrade(s, id, k);
    for (const h of ['moth', 'owl', 'ff', 'hare']) if (G.helpOpen(s, h) && G.helpCost(s, h) < s.res[G.H[h].res] * .5) G.hire(s, h);
    s.owlOn = b;
    if (G.unlocked(s, 'mirror')) { G.buy(s, 'mirror'); for (let k = 0; k < 3; k++) if (G.upCost('mirror', k) < s.res.E * .5) G.upgrade(s, 'mirror', k); }
  }
  console.log(`${G.nightName(s.night)}: ${(t / 60).toFixed(1)} min  target ${G.target(s)}  lv ${JSON.stringify(s.lv)} help ${JSON.stringify(s.help)} firsts ${JSON.stringify(firsts)}`);
  s = G.sunrise(s).next;
  // spend feathers: cheapest open perk first
  for (;;) { const ok = G.PERKS.filter(p => G.canPerk(s, p.id)).sort((a, b) => G.perkCost(s, a.id) - G.perkCost(s, b.id)); if (!ok.length) break; G.buyPerk(s, ok[0].id); perksBought.push(ok[0].id); }
  console.log('   perks', JSON.stringify(s.perks), 'feathers left', G.featherLeft(s));
}
