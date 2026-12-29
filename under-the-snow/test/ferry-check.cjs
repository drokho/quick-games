// A mountain level on the snowmobile (sled/ferry.js), end to end, and the ways it can go wrong. Against a dev server:
//   npx vite --mode demo --port 4270 &   node test/ferry-check.cjs [http://localhost:4270/] [part of a name]      SIZE=390x780
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const URL = process.argv[2] || 'http://localhost:4270/', ONLY = process.argv[3] || '', SIZE = (process.env.SIZE || '390x780').split('x').map(Number);
const BOT = fs.readFileSync(path.join(__dirname, 'ferry-bot.js'), 'utf8');
let n = 0, fails = 0; const check = (name, ok, x) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
(async () => {
  const b = await chromium.launch();
  const part = async (name, fn, save) => {
    if (ONLY && !name.includes(ONLY)) return;
    const c = await b.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, hasTouch: true }), p = await c.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || /\[under-the-snow\]/.test(m.text())) errs.push(m.text()); });
    p.boot = async () => { await p.goto(URL); await p.waitForFunction(() => window.__test && __test.meta && __test.midsave, null, { timeout: 60000 }); await p.waitForTimeout(400); await p.click('#warnOk'); await p.waitForTimeout(250); await p.evaluate(BOT); };
    // level 1 with the guide off, the machine out and you on it, nothing near; `ids`: who is with you (one, aboard); `safe`: who is back
    p.go = async (o = {}) => {
      await p.evaluate(o => { const s = __test.meta.save(); s.tut.done = true; if (o.rec) s.levels['level-1'] = o.rec; __test.meta.persist(); __test.autoDismiss = true; window.__hold = true; __test.meta.play('level-1'); }, o);
      await p.waitForFunction(() => __G.mode === 'play' && __G.sled && !__G.drop, null, { timeout: 15000 });
      await p.evaluate(o => {
        const G = __G, s = G.sled, g = G.garage; g.open = true; g.k = 1; g.t = 2; s.locked = false; s.on = true; s.from = 0; s.x = G.player.x = G.pad.x + 900; s.y = G.player.y = G.pad.y + 700; G.started = true; G.time = 20;
        G.scenery = G.scenery.filter(q => Math.hypot(q.x - s.x, q.y - s.y) > 420); G.huts.forEach(h => { if (Math.hypot(h.x - s.x, h.y - s.y) < 420) h.y += 900; });
        const all = [...(o.safe || []), ...(o.with ? [o.with] : [])]; if (all.length) __test.addPeople(all);
        G.party.forEach(f => { if ((o.safe || []).includes(f.role.id)) { f.safe = true; f.home = { x: G.pad.x + 60, y: G.pad.y + 60 }; f.x = f.home.x; f.y = f.home.y; } else { f.aboard = true; } });
        __test.setMove(() => null); G.beasts.forEach(m => { m.x = 60; m.y = 90; m.rest = 60; });
      }, o); await p.waitForTimeout(120);
    };
    p.on_ = async (fn, ms = 15000) => p.waitForFunction(fn, null, { timeout: ms, polling: 40 }).then(() => true, () => false);
    try { await p.boot(); await fn(p); } catch (e) { check(name + ': ran to the end', false, String(e.message).split('\n')[0]); }
    check(name + ': no page errors', !errs.length, errs.length ? errs.slice(0, 3) : undefined); await c.close();
  };
  const back = p => p.evaluate(() => { __test.setMove(() => { const s = __G.sled, q = __G.player; if (s.on || s.fall) return null; const dx = s.x - q.x, dy = s.y - q.y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d, 1]; }); });
  await Promise.all([
    part('whole', async p => {
      await p.evaluate(() => { __test.meta.save().tut.done = true; __test.autoDismiss = true; __test.speed = 5; __test.meta.play('level-1'); ferryBot({}); });
      const done = await p.on_(() => __G.mode === 'meta', 100000), r = await p.evaluate(() => { const c = __test.meta.lastChange(), s = __test.meta.save().levels['level-1']; return { out: c && c.outcome, how: c && c.method, saved: s && s.saved.length, heard: s && s.heard }; });
      check('whole: played from the parachute to the report', done && !!r.out, r); if (r.out === 'escaped') check('whole: everyone saved, Ansel out of a cocoon', r.saved === 4 && r.heard.join() === 'l1-sci', r);
    }),
    part('garage', async p => {
      await p.evaluate(() => { __test.meta.save().tut.done = true; __test.autoDismiss = true; __test.meta.play('level-1'); }); await p.on_(() => __G.sled && !__G.drop && __G.mode === 'play');
      const a = await p.evaluate(() => ({ d: Math.round(Math.hypot(__G.player.x - __G.garage.x, __G.player.y - __G.garage.y)), locked: __G.sled.locked, arrows: __test.trackerArrows().map(q => q.id) }));
      check('garage: you land a short walk away, and only its sign shows', a.d < 520 && a.locked && a.arrows.filter(q => !q.startsWith('beast')).join() === 'garage', a);
      await p.evaluate(() => { const g = __G.garage, q = __G.player; __test.setMove(() => { const dx = g.x - 40 - q.x, dy = g.y + 5 - q.y, d = Math.hypot(dx, dy); return d < 3 ? [0, -1, 1] : [dx / d, dy / d, 1]; }); });
      check('garage: the door opens as you come up', await p.on_(() => __G.garage.open, 12000)); await p.waitForTimeout(900);
      check('garage: its walls are solid', await p.evaluate(() => __G.player.y > __G.garage.y - 6)); await back(p); check('garage: you walk up and get on', await p.on_(() => __G.sled.on, 6000));
    }),
    part('crash', async p => {
      await p.go({ with: 'pilot' }); await p.evaluate(() => { const G = __G, s = G.sled; G.scenery.push({ x: s.x, y: s.y - 240, s: 1, v: 0.4 }); s.a = -Math.PI / 2; __test.setMove(() => [0, -1, 1]); });
      const slow = await p.evaluate(async () => { let top = 0; const G = __G; while (!G.sled.fall && G.time < 40) { top = Math.max(top, G.sled.v); await new Promise(r => setTimeout(r, 15)); } return { top: Math.round(top), both: !!G.party[0].fall, hp: G.hp }; });
      check('crash: both of you are thrown, unhurt', slow.both && slow.hp === 100, slow); await p.evaluate(() => __test.setMove(() => null)); await p.on_(() => !__G.sled.fall && !__G.party[0].fall);
      const near = await p.evaluate(() => Math.round(Math.hypot(__G.party[0].x - __G.player.x, __G.party[0].y - __G.player.y))); check('crash: the passenger gets up near you', near < 190, near); await back(p);
      const t0 = await p.evaluate(() => __G.time), on = await p.on_(() => __G.sled.on && __G.party[0].aboard, 9000); check('crash: you both get back on', on, await p.evaluate(t => +(__G.time - t).toFixed(1), t0));
    }),
    part('taken', async p => {
      await p.go({ with: 'medic', safe: ['pilot'] }); const hit = () => p.evaluate(() => { const G = __G, m = G.beasts[0]; G.seizeAt = -999; m.x = G.player.x; m.y = G.player.y; m.hist = []; __test.grab(); return { seize: !!G.seize, on: G.sled.on, hp: G.hp, fall: !!G.sled.fall }; });
      const a = await hit(); check('taken: a leviathan goes for the passenger, and you are thrown clear', a.seize && !a.on && a.hp === 100 && a.fall, a);
      await p.on_(() => !__G.sled.fall); const left = await p.evaluate(() => +(3 - __G.seize.t).toFixed(1)); check('taken: once you are up there are close to 4 seconds left (3 on the other levels)', left > 3.6 && left < 4.6, left);
      await p.evaluate(() => __test.throwLure()); check('taken: a noisemaker makes it let go', await p.on_(() => !__G.seize && __G.saves === 1 && __G.lost.length === 0, 4000)); await back(p); check('taken: and the medic gets back on with you', await p.on_(() => __G.sled.on && __G.party.find(f => f.role.id === 'medic').aboard, 12000));
      await p.evaluate(() => { __G.lure = __G.shot = null; }); await hit(); await p.evaluate(() => __test.setMove(() => null)); check('taken: too late, and the medic is dragged away', await p.on_(() => __G.lost.includes('medic') && !__G.haul, 12000));
      const c = await p.evaluate(() => ({ party: __G.party.filter(f => !f.safe).length, away: __G.away.length })); check('taken: the leviathan is gone with them for a while', c.party === 0 && c.away === 1, c);
    }),
    part('alone', async p => {
      await p.go({ safe: ['pilot'] }); const a = await p.evaluate(() => { const G = __G, m = G.beasts[0]; m.x = G.player.x; m.y = G.player.y; __test.grab(); return { hp: G.hp, on: G.sled.on }; }); check('alone: a catch costs health and throws you, as on a supply run', a.hp === 86 && !a.on, a);
      await p.on_(() => !__G.sled.fall); await p.evaluate(() => { __G.safe = 0; __G.hp = 5; __test.grab(); }); check('alone: the last one ends the mission', await p.on_(() => __G.mode === 'meta', 9000) && await p.evaluate(() => __test.meta.lastChange().outcome === 'died'));
    }),
    part('gentle', async p => {
      await p.go({ with: 'medic' }); const a = await p.evaluate(async () => { const G = __G, m = G.beasts[0], out = []; for (let i = 0; i < 12; i++) { G.safe = 0; G.seizeAt = -999; G.sled.on = true; G.sled.fall = null; G.party[0].aboard = true; G.party[0].fall = null; m.x = G.player.x; m.y = G.player.y; m.fed = false; __test.grab(); out.push(G.hp); } G.warm = 1; await new Promise(r => setTimeout(r, 500)); return { out, warm: Math.round(G.warm), seize: !!G.seize, mode: G.mode }; });
      check('gentle: until the first person is back a leviathan knocks you off, but cannot end it or take your passenger, and nor can the cold', a.mode === 'play' && !a.seize && a.out[0] === 90 && a.out[11] === 30 && a.warm >= 9, a);
      const b = await p.evaluate(() => { const G = __G, lv = __test.LEVELS; return { one: G.fix.total, eased: lv.map(l => !!l.ease) }; }); check('gentle: only on level 1, and the repair there is shorter', b.one === 18 && b.eased.join() === 'true,false,false,false,false', b);
      const c = await p.evaluate(() => { const M = __test.meta, r = []; for (const t of [0, 1, 2, 5]) { const s = M.save(); s.levels['level-1'] = { saved: [], taken: [], tries: t, escapes: 0, bestTime: 0 }; M.play('level-1'); r.push(__G.level.easeN + ':' + __G.fix.total); } const s = M.save(); s.levels['level-1'].escapes = 1; M.play('level-1'); r.push('' + __G.level.easeN); return r; });
      check('gentle: each time it is lost it is a little easier, up to three times, and not once it has been beaten', c.join() === '0:18,1:17,2:15,3:14,0', c);
    }),
    part('frozen', async p => { await p.go({ with: 'mech', safe: ['pilot'] }); await p.evaluate(() => { __G.warm = 1; __G.sled.on = false; __G.party.forEach(f => { f.aboard = false; }); __G.player.x += 30; }); check('frozen: the cold ends it, and nobody is saved', await p.on_(() => __G.mode === 'meta', 9000) && await p.evaluate(() => __test.meta.lastChange().outcome === 'froze' && __test.meta.save().levels['level-1'].saved.length === 0)); }),
    part('one', async p => {
      await p.go({ with: 'mech' }); const w = await p.evaluate(async () => { const G = __G, h = G.huts.find(h => h.role && !h.found), s = G.sled, zz = ms => new Promise(r => setTimeout(r, ms)); s.x = h.x + 60; s.y = h.y + 95; G.player.x = s.x; G.player.y = s.y; await zz(700); const stay = s.on; s.on = false; G.party[0].aboard = false; G.player.x = h.x; G.player.y = h.y + 5; await zz(300); return { stay, inside: !!G.inside, found: !!h.found, party: G.party.length, met: !!h.met, said: String(__test.messages().slice(-1)[0]) }; });
      check('one: with someone behind you, a second person waits where they are', w.stay && w.inside && !w.found && w.party === 1 && w.met && /one passenger/.test(w.said), w);
      const c = await p.evaluate(async () => { const G = __G, c = G.cocoons[0]; G.player.x = c.x; G.player.y = c.y; await new Promise(r => setTimeout(r, 1200)); return c.t; }); check('one: and so does someone in a cocoon', c === 0, c);
    }),
    part('home', async p => {
      await p.go({ with: 'mech', safe: ['medic', 'pilot'] }); const total = await p.evaluate(() => { const G = __G, s = G.sled; G.hp = 40; s.x = G.player.x = G.pad.x; s.y = G.player.y = G.pad.y + 520; s.a = -Math.PI / 2; __test.setMove(() => [0, -1, 1]); return G.fix.total; });
      const ok = await p.on_(() => __G.party.every(f => f.safe), 8000); const r = await p.evaluate(() => ({ hp: __G.hp, tune: __G.sled.tune, on: __G.sled.on, far: Math.round(Math.hypot(__G.player.x - __G.pad.x, __G.player.y - __G.pad.y)), slots: document.querySelectorAll('#party i.on').length })); check('home: riding in pulls up by itself and drops them', ok && r.on && r.far < 130 && r.slots === 3, r); check('home: the medic heals you, the mechanic tunes the machine', r.hp === 80 && r.tune > 1);
      await p.evaluate(() => { const G = __G; __test.setMove(() => null); __test.addPeople(['sci']); const f = G.party.find(f => !f.safe); f.x = G.player.x + 20; f.y = G.player.y; f.aboard = true; }); check('home: the last one in starts the repair', await p.on_(() => __G.fix.started, 6000), total);
      await p.evaluate(() => { __G.beasts.length = 0; __G.fix.done = __G.fix.total - 0.5; }); check('home: and when it is done you all leave', await p.on_(() => __G.mode === 'ending', 9000) && await p.on_(() => __G.mode === 'meta', 15000) && await p.evaluate(() => __test.meta.lastChange().saved.length === 4 && __test.meta.lastChange().method === 'helicopter'));
    }),
    part('early', async p => {
      await p.go({ with: 'mech', safe: ['pilot'] }); await p.evaluate(() => { __test.startRadio(); __G.beasts.forEach(m => { m.x = 60; m.y = 90; }); __G.radio.t = 58; __test.speed = 1; window.__c = setInterval(() => { if (__G.mode === 'play') { __G.beasts.length = 0; } }, 20); });
      const at = await p.evaluate(() => Math.round(Math.hypot(__G.radio.x - __G.pad.x, __G.radio.y - __G.pad.y))); check('early: the pickup comes to the way out', at < 200, at); await p.evaluate(() => { const s = __G.sled; s.x = __G.player.x = __G.radio.x + 10; s.y = __G.player.y = __G.radio.y + 10; });
      const ok = await p.on_(() => __G.mode === 'meta', 20000), r = await p.evaluate(() => { const c = __test.meta.lastChange(); return { out: c.outcome, how: c.method, saved: c.saved.map(q => q.id) }; }); check('early: it takes who is back and who is with you', ok && r.out === 'escaped' && r.how === 'radio' && r.saved.length === 2, r);
      await p.evaluate(() => { clearInterval(window.__c); }); await p.go({}); const g = await p.evaluate(() => ({ esc: __G.escape.id, roles: __G.roles.map(q => q.id), at: (() => { __test.startRadio(); return Math.round(Math.hypot(__G.radio.x - __G.pad.x, __G.radio.y - __G.pad.y)); })() })); check('early: next time only the others are out there, the pad is empty and the pickup lands on it', g.esc === 'gone' && g.roles.length === 2 && g.at === 0, g);
    }),
    part('reload', async p => {
      await p.go({ with: 'medic', safe: ['pilot'] }); const a = await p.evaluate(() => { __test.midsave.now(); const s = __G.sled; return { x: s.x | 0, y: s.y | 0, n: __G.scenery.length, g: [__G.garage.x | 0, __G.garage.open] }; }); await p.waitForTimeout(300); await p.boot(); await p.click('#start'); await p.waitForTimeout(400); const ask = await p.textContent('#resumeAskText'); await p.click('#resumeYes'); await p.waitForTimeout(500);
      const r = await p.evaluate(() => { const G = __G, s = G.sled; return { x: s.x | 0, y: s.y | 0, n: G.scenery.length, g: [G.garage.x | 0, G.garage.open], on: s.on, who: G.party.map(f => f.role.id + (f.safe ? '+' : f.aboard ? '^' : '')).sort(), mode: G.mode }; });
      check('reload: Continue is back on the machine with the medic behind you and the pilot safe', r.mode === 'play' && r.on && r.who.join() === 'medic^,pilot+' && r.n > 400 && r.g.join() === a.g.join() && Math.hypot(r.x - a.x, r.y - a.y) < 60, { ask, a, r });
    }),
    part('maps', async p => {
      const r = await p.evaluate(async () => { __test.autoDismiss = true; const out = { bad: [], home: [], near: [], first: [], coc: [], trees: [] }; const s = __test.meta.save(); s.tut.done = true;
        for (let m = 0; m < 30; m++) {
          __test.startMission({ ...__test.LEVEL_1, attempt: { cocoons: ['sci'], found: ['sci'] } }, { showResult: false, drop: false }); const G = __G, C = 25, W = __test.consts.MAP_W, H = __test.consts.MAP_H, nx = Math.ceil(W / C), ny = Math.ceil(H / C), shut = new Uint8Array(nx * ny);
          const R = 13; for (const o of G.scenery) { const q = (o.rock ? 10.5 : 5.5) * o.s + R; for (let i = Math.max(0, (o.x - q) / C | 0); i <= Math.min(nx - 1, (o.x + q) / C | 0); i++) for (let j = Math.max(0, (o.y - q) / C | 0); j <= Math.min(ny - 1, (o.y + q) / C | 0); j++) if (Math.hypot((i + 0.5) * C - o.x, (j + 0.5) * C - o.y) < q) shut[j * nx + i] = 1; }
          const box = (x0, x1, y0, y1) => { for (let i = Math.max(0, x0 / C | 0); i <= x1 / C && i < nx; i++) for (let j = Math.max(0, y0 / C | 0); j <= y1 / C && j < ny; j++) shut[j * nx + i] = 1; }; for (const h of G.huts) box(h.x - 58, h.x + 58, h.y - 48, h.y + 46); box(G.garage.x - 105, G.garage.x + 105, G.garage.y - 56, G.garage.y - 12);
          const at = (x, y) => (y / C | 0) * nx + (x / C | 0), seen = new Uint8Array(nx * ny), q = [at(G.garage.x, G.garage.y + 40)]; seen[q[0]] = 1; while (q.length) { const k = q.pop(), i = k % nx, j = k / nx | 0; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = i + a, v = j + b; if (u < 2 || v < 3 || u >= nx - 2 || v >= ny - 2) continue; const z = v * nx + u; if (!seen[z] && !shut[z]) { seen[z] = 1; q.push(z); } } }
          const near = (x, y) => { for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (seen[at(x + a * C, y + b * C)]) return true; return false; };
          for (const h of G.huts) if (!near(h.x, h.y + 70)) out.bad.push([m, h.kind]); for (const c of G.cocoons) if (!near(c.x, c.y)) out.bad.push([m, 'cocoon']); if (!near(G.pad.x, G.pad.y + 60)) out.bad.push([m, 'pad']); if (!near(G.player.x, G.player.y)) out.bad.push([m, 'start']);
          const labs = [...G.huts.filter(h => h.role), ...G.cocoons]; for (const h of labs) out.home.push(Math.round(Math.hypot(h.x - G.pad.x, h.y - G.pad.y))); out.first.push(Math.round(Math.min(...labs.map(h => Math.hypot(h.x - G.garage.x, h.y - G.garage.y))))); out.near.push(Math.round(Math.hypot(G.player.x - G.garage.x, G.player.y - G.garage.y))); out.trees.push(G.scenery.length); if (labs.length !== 4) out.bad.push([m, labs.length]);
          if (m % 6 === 5) await new Promise(r => setTimeout(r, 5));
        } const mm = a => [Math.min(...a), Math.max(...a)]; return { bad: out.bad, toHome: mm(out.home), garageToFirst: mm(out.first), landing: mm(out.near), trees: mm(out.trees) }; });
      check('maps: on 30 made maps everybody, every building and the way out can be ridden to', !r.bad.length, r);
    })
  ]);
  await b.close(); console.log(`${n - fails} of ${n}`); process.exit(fails ? 1 : 0);
})();
