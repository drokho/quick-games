// Levels 2 to 5 on the snowmobile (sled/ferry.js): that every map can be ridden, that a whole mission can be played, and what is
// different on each. Against a dev server:  node test/ferry-levels.cjs [http://localhost:4270/] [level]      SIZE=390x780
//   WALK=http://localhost:4311/ (a server started with VITE_WALK=1): also that a mission left on the old, walking level is picked up
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const URL = process.argv[2] || 'http://localhost:4270/', ONE = +process.argv[3] || 0, [WW, HH] = (process.env.SIZE || '390x780').split('x').map(Number), WALK = process.env.WALK;
const BOT = fs.readFileSync(path.join(__dirname, 'ferry-bot.js'), 'utf8');
const L = { 2: { start: 'drift', way: 'truck', job: 'driver', ids: ['driver', 'sci', 'medic', 'neighbor'], coc: 'neighbor' }, 3: { start: 'chute', way: 'garage', job: 'lock', ids: ['lock', 'pilot', 'mech', 'medic'], coc: 'medic' },
  4: { start: 'tarp', way: 'helicopter', job: 'mech', ids: ['mech', 'pilot', 'child', 'panicker'], coc: 'panicker' }, 5: { start: 'left', way: 'helicopter', job: 'mech', ids: ['sci', 'mech', 'pilot', 'medic', 'injured'], coc: 'injured' } };
let n = 0, fails = 0; const check = (name, ok, x) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
(async () => {
  const b = await chromium.launch();
  const page = async (lv, name, fn) => {
    const c = await b.newContext({ viewport: { width: WW, height: HH }, hasTouch: true }), p = await c.newPage(), errs = [], t = `${lv} ${name}: `; p.setDefaultTimeout(30000);
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || /\[under-the-snow\]/.test(m.text())) errs.push(m.text()); });
    p.boot = async u => { await p.goto(u || URL); await p.waitForFunction(() => window.__test && __test.meta && __test.midsave, null, { timeout: 60000 }); await p.waitForTimeout(400); await p.click('#warnOk'); await p.waitForTimeout(250); await p.evaluate(BOT); };
    p.on_ = (f, ms = 8000, a) => p.waitForFunction(f, a, { timeout: ms }).then(() => true, () => false);
    // the level with the machine out and you on it, nothing hunting: `ids` of the people who are back
    p.go = async (safe = [], rec) => {
      await p.evaluate(([lv, rec]) => { const s = __test.meta.save(); s.tut.done = true; if (rec) s.levels['level-' + lv] = rec; __test.autoDismiss = true; __test.meta.play('level-' + lv); }, [lv, rec]); await p.on_(() => __G.mode === 'play' && __G.sled && !__G.drop, 15000);
      await p.evaluate(safe => { const G = __G, s = G.sled; clearInterval(window.__q); window.__q = setInterval(() => { if (G.mode === 'play' && !window.__let) G.beasts.length = 0; }, 20); G.away = []; G.woken = G.woken.map(() => true); G.garage.open = true; G.garage.k = 1; s.locked = false; s.on = true; s.rides = 1; s.from = 0; s.told.pick = 1; s.x = G.player.x = G.pad.x + 30; s.y = G.player.y = G.pad.y + 230; s.a = -Math.PI / 2; G.started = true; __test.setMove(() => null); window.__find(safe, true); }, safe);
    };
    await p.addInitScript(() => { window.__find = (ids, safe) => { const G = __G; for (const id of ids) { const role = G.roles.find(r => r.id === id); G.huts.forEach(h => { if (h.role === role) h.found = true; }); G.cocoons.forEach(c => { if (c.role === role) c.freed = true; }); const f = { role, x: G.pad.x + (safe ? 60 : 30), y: G.pad.y + (safe ? 50 : 240), fx: 1 }; if (safe) { f.safe = true; f.home = { x: f.x, y: f.y }; } else f.aboard = true; G.party.push(f); } }; });
    p.bring = async id => { await p.evaluate(id => { const G = __G, s = G.sled; s.on = true; s.fall = null; s.x = G.player.x = G.pad.x + 30; s.y = G.player.y = G.pad.y + 230; s.v = 0; s.a = -Math.PI / 2; window.__find([id]); __test.setMove(() => (G.party.some(f => f.role.id === id && f.safe) ? null : [0, -1, 0.8])); }, id); const ok = await p.on_(id => __G.party.some(f => f.role.id === id && f.safe), 9000, id); await p.waitForTimeout(150); const said = await p.evaluate(() => __test.messages().slice(-2).map(q => String(q && q.text || q)).join(' // ')); return ok ? said : 'NOT BROUGHT'; };
    try { await p.boot(); await fn(p, (s, ok, x) => check(t + s, ok, x)); } catch (e) { check(t + 'ran', false, e.message.slice(0, 200)); }
    check(t + 'no page errors', !errs.length, errs.length ? errs.slice(0, 3) : undefined); await c.close();
  };
  const run = async lv => { const D = L[lv]; await Promise.all([
    page(lv, 'whole', async (p, ck) => {
      await p.evaluate(lv => { __test.meta.save().tut.done = true; __test.autoDismiss = true; __test.speed = 4; __test.meta.play('level-' + lv); }, lv); await p.on_(() => __G.sled && !__G.drop && __G.mode === 'play', 15000);
      const a = await p.evaluate(() => ({ kind: __G.garage.kind, d: Math.round(Math.hypot(__G.player.x - __G.garage.x, __G.player.y - __G.garage.y)), locked: __G.sled.locked })); ck('you land a short walk from the snowmobile, found its own way', a.kind === D.start && a.d < 320 && a.locked, a);
      await p.evaluate(() => ferryBot({})); const done = await p.on_(() => __G.mode === 'meta', 150000), r = await p.evaluate(() => { const c = __test.meta.lastChange(); return { out: c && c.outcome, how: c && c.method, saved: c && c.saved.length, t: Math.round(__G.time) }; }); ck('played from the parachute to the report', done && !!r.out, r);
    }),
    page(lv, 'job', async (p, ck) => {
      await p.go(); const said = {}; for (const id of D.ids) said[id] = await p.bring(id); ck('everybody can be brought in, one at a time', !Object.values(said).includes('NOT BROUGHT'), said);
      ck('the work on the way out starts, by the right person', await p.on_(() => __G.fix.started, 6000) && await p.evaluate(j => __G.fix.performer === j && !__G.fix.self, D.job));
      if (lv === 2) ck('Hank says he will not go without his mother, and she finds him', /not going anywhere without my mother/.test(said.driver) && /No hat/.test(said.neighbor)); if (lv === 5) ck("Kaya finds Walt", /for you, Dad/.test(said.injured));
      await p.evaluate(() => { __G.fix.done = __G.fix.total - 0.2; __G.player.x = __G.sled.x = __G.pad.x; __G.player.y = __G.sled.y = __G.pad.y + 70; }); const ok = await p.on_(() => __G.mode === 'meta', 30000), r = await p.evaluate(() => { const c = __test.meta.lastChange(); return { out: c && c.outcome, how: c && c.method, saved: c && c.saved.length }; }); ck('and you all leave by it', ok && r.out === 'escaped' && r.how === D.way && r.saved === D.ids.length, r);
    }),
    page(lv, 'alone', async (p, ck) => {
      const rest = D.ids.filter(i => i !== D.job), last = rest.pop(); await p.go(rest); await p.evaluate(j => { const G = __G; G.lost.push(j); G.huts.forEach(h => { if (h.role && h.role.id === j) h.found = true; }); G.cocoons.forEach(c => { if (c.role.id === j) c.freed = true; }); }, D.job); await p.bring(last);
      ck('with the one who does the job taken, you do it yourself', await p.on_(() => __G.fix.started && __G.fix.self, 6000));
    }),
    page(lv, 'again', async (p, ck) => {
      const P = await p.evaluate(lv => __test.meta.attempt('level-' + lv) && (window.__ids = null, 1), lv); await p.go([D.ids[0]]); await p.evaluate(() => { __test.startRadio(); __G.radio.t = __G.radio.total - 1; const s = __G.sled; s.on = true; s.x = __G.player.x = __G.radio.x + 10; s.y = __G.player.y = __G.radio.y + 10; }); await p.on_(() => __G.mode === 'meta', 25000);
      await p.go(); const g = await p.evaluate(() => { const G = __G; __test.startRadio(); return { esc: G.escape.id, out: G.roles.length, at: Math.round(Math.hypot(G.radio.x - G.pad.x, G.radio.y - G.pad.y)) }; }); ck('a later try: only the others are out there, the way out has gone, the pickup comes to the same place', g.esc === 'gone' && g.out === D.ids.length - 1 && g.at < 200, g);
    }),
    page(lv, 'reload', async (p, ck) => {
      await p.go([D.ids[0]]); await p.evaluate(id => window.__find([id]), D.ids[1]); await p.waitForTimeout(200); const a = await p.evaluate(() => { __test.midsave.now(); return [__G.sled.x | 0, __G.garage.kind, __G.scenery.length, !!__G.lake, !!__G.road].join(); }); await p.boot(); await p.click('#start'); await p.waitForTimeout(400); await p.click('#resumeYes'); await p.on_(() => __G.mode === 'play' && __G.sled);
      const r = await p.evaluate(() => [__G.sled.x | 0, __G.garage.kind, __G.scenery.length, !!__G.lake, !!__G.road].join()), w = await p.evaluate(() => __G.party.map(f => f.role.id + (f.safe ? '+' : f.aboard ? '^' : '')).join()); ck('closed and picked up again, all as it was', Math.abs(parseInt(r) - parseInt(a)) < 60 && r.split(',').slice(1).join() === a.split(',').slice(1).join() && w === D.ids[0] + '+,' + D.ids[1] + '^', { a, r, w });
    }),
    page(lv, 'maps', async (p, ck) => {
      const r = await p.evaluate(async lv => { __test.autoDismiss = true; __test.meta.save().tut.done = true; const def = __test.LEVELS.find(l => l.id === 'level-' + lv), out = { bad: [], home: [], first: [], land: [], trees: [], bumps: [] };
        for (let m = 0; m < 20; m++) {
          __test.startMission({ ...def, attempt: { cocoons: [def.cocooned], found: [def.cocooned] } }, { showResult: false, drop: false }); const G = __G, C = 25, W = def.mapSize[0], H = def.mapSize[1], nx = Math.ceil(W / C), ny = Math.ceil(H / C), shut = new Uint8Array(nx * ny);
          const R = 13; for (const o of G.scenery) { const q = (o.rock ? 10.5 : 5.5) * o.s + R; for (let i = Math.max(0, (o.x - q) / C | 0); i <= Math.min(nx - 1, (o.x + q) / C | 0); i++) for (let j = Math.max(0, (o.y - q) / C | 0); j <= Math.min(ny - 1, (o.y + q) / C | 0); j++) if (Math.hypot((i + 0.5) * C - o.x, (j + 0.5) * C - o.y) < q) shut[j * nx + i] = 1; }
          const box = (x0, x1, y0, y1) => { for (let i = Math.max(0, x0 / C | 0); i <= x1 / C && i < nx; i++) for (let j = Math.max(0, y0 / C | 0); j <= y1 / C && j < ny; j++) shut[j * nx + i] = 1; }; for (const h of G.huts) box(h.x - 58, h.x + 58, h.y - 48, h.y + 46); if (def.escape.type === 'garage') box(G.pad.x - 105, G.pad.x + 105, G.pad.y - 56, G.pad.y - 12);
          const at = (x, y) => (y / C | 0) * nx + (x / C | 0), seen = new Uint8Array(nx * ny), q = [at(G.garage.x, G.garage.y + 40)]; seen[q[0]] = 1; while (q.length) { const k = q.pop(), i = k % nx, j = k / nx | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b; if (u < 2 || v < 3 || u >= nx - 2 || v >= ny - 2) continue; const z = v * nx + u; if (!seen[z] && !shut[z]) { seen[z] = 1; q.push(z); } } }
          const near = (x, y) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (seen[at(x + a * C, y + b * C)]) return true; return false; };
          for (const h of G.huts) if (!near(h.x, h.y + 70)) out.bad.push([m, h.kind]); for (const c of G.cocoons) if (!near(c.x, c.y)) out.bad.push([m, 'cocoon']); if (!near(G.pad.x, G.pad.y + 60)) out.bad.push([m, 'pad']); if (!near(G.player.x, G.player.y)) out.bad.push([m, 'start']);
          const labs = [...G.huts.filter(h => h.role), ...G.cocoons]; for (const h of labs) out.home.push(Math.round(Math.hypot(h.x - G.pad.x, h.y - G.pad.y))); out.first.push(Math.round(Math.min(...labs.map(h => Math.hypot(h.x - G.garage.x, h.y - G.garage.y))))); out.land.push(Math.round(Math.hypot(G.player.x - G.garage.x, G.player.y - G.garage.y))); out.trees.push(G.scenery.length); out.bumps.push(G.bumps.length); if (labs.length !== def.people.length) out.bad.push([m, 'people', labs.length]);
          for (let i = 0; i < labs.length; i++) for (let j = i + 1; j < labs.length; j++) if (Math.hypot(labs[i].x - labs[j].x, labs[i].y - labs[j].y) < 450) out.bad.push([m, 'two people side by side']);
          if (G.lake) { const t = (x, y) => G.lake.thin.some(o => Math.hypot(o.x - x, o.y - y) < 130); if (t(G.pad.x, G.pad.y) || t(G.garage.x, G.garage.y)) out.bad.push([m, 'thin ice at the way out or the snowmobile']); }
          if (m % 5 === 4) await new Promise(r => setTimeout(r, 5));
        } const mm = a => [Math.min(...a), Math.max(...a)]; return { bad: out.bad, toHome: mm(out.home), toFirst: mm(out.first), landing: mm(out.land), trees: mm(out.trees), bumps: mm(out.bumps) }; }, lv);
      ck('on 20 made maps everybody, every building and the way out can be ridden to', !r.bad.length, r);
    }),
    WALK && page(lv, 'old', async (p, ck) => {
      await p.boot(WALK); await p.evaluate(lv => { __test.meta.save().tut.done = true; __test.autoDismiss = true; __test.meta.persist(); __test.meta.play('level-' + lv); }, lv); await p.on_(() => __G.mode === 'play' && !__G.drop && !__G.sled, 15000); await p.evaluate(() => { __test.setMove(() => [0, -1, 1]); }); await p.waitForTimeout(700); await p.evaluate(() => __test.midsave.now()); const kept = await p.evaluate(() => JSON.stringify(localStorage));
      await p.goto(URL); await p.evaluate(s => { const o = JSON.parse(s); localStorage.clear(); for (const k in o) localStorage.setItem(k, o[k]); }, kept); await p.boot(); await p.click('#start'); await p.waitForTimeout(400); await p.click('#resumeYes'); ck('a mission left on the walking level carries on, on foot', await p.on_(() => __G.mode === 'play' && !__G.sled && __G.huts.length > 4, 8000));
    })
  ]); };
  for (const lv of ONE ? [ONE] : [2, 3, 4, 5]) await run(lv);
  await b.close(); console.log(`${n - fails} of ${n}`); process.exit(fails ? 1 : 0);
})();
