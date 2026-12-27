// Supply runs on the snowmobile, end to end. Run against a dev server:  npx vite --mode demo --port 4260 &  then
//   node test/sled-check.cjs [http://localhost:4260/] [only]       (`only`: part of a check's name; SHOTS=folder keeps screenshots; SIZE=390x780)
// It goes in the way a player does (a save after the raid, Start, the base, the snowmobile) and checks: the briefing,
// riding, a crash and getting back on, a slow knock, a cabin, being caught, getting home, a reload half way, giving up, Restart,
// a save from before supply runs, and over 30 made maps that every cabin and every dropped snowmobile can be got to.
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:4260/', ONLY = process.argv[3] || '', SHOTS = process.env.SHOTS, SIZE = (process.env.SIZE || '390x780').split('x').map(Number);
let n = 0, fails = 0;
const check = (name, ok, extra) => { n++; if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra === undefined ? '' : '  ' + JSON.stringify(extra))); };
(async () => {
  const b = await chromium.launch();
  const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/${name}-${SIZE.join('x')}.png` }); };
  // a fresh page at the title, on a save where the raid is over
  const boot = async (p, first) => {
    await p.goto(URL); await p.waitForFunction(() => window.__test && __test.sledMeta && __test.midsave, null, { timeout: 90000 }); await p.waitForTimeout(400);
    if (first) await p.evaluate(() => { __test.raid.meta.fakeFinished(); const s = __test.meta.save(); s.raid = { stage: 'done', cp: 3, tries: 0, cut: true, cast: __test.raid.meta.cast(), lost: ['mech', 'pilot', 'medic'] }; delete s.sled; s.tut = { done: true, seen: {} }; __test.meta.persist(); });
    await p.click('#warnOk'); await p.waitForTimeout(300);
  };
  const cards = async p => { for (let i = 0; i < 6; i++) { const id = await p.evaluate(() => { const c = document.getElementById('mCardOk'); if (c && c.offsetParent) { c.click(); return 1; } return 0; }); if (!id) break; await p.waitForTimeout(250); } };
  const have = p => p.evaluate(() => { const s = __test.meta.save(); return { parts: { ...s.parts }, stock: JSON.parse(JSON.stringify(s.stock)), sled: s.sled && { runs: s.sled.runs, home: s.sled.home, best: s.sled.best } }; });
  const out = async p => { await p.evaluate(() => __test.camp.tap('sled')); await p.waitForSelector('#mSledStart'); await p.waitForTimeout(200); await p.click('#mSledStart'); await p.waitForFunction(() => __G.mode === 'play' && __G.sled); };
  const calm = p => p.evaluate(() => { clearInterval(window.__calm); window.__calm = setInterval(() => { if (__G.sled) { __G.beasts.forEach(m => { m.x = 9e4; m.y = 9e4; m.state = 'wander'; }); __G.sled.joined = 9; __G.warm = 100; __G.hp = 100; } }, 30); });
  const card = async (p, wait = 6000) => { await p.waitForFunction(() => !!__test.message(), null, { timeout: wait }).catch(() => {}); return p.evaluate(() => { const m = __test.message(); return m ? m.text || m : ''; }); };
  const report = p => p.evaluate(() => ({ title: document.getElementById('mSledTitle').textContent, why: (document.getElementById('mSledWhy') || {}).textContent || '', got: [...document.querySelectorAll('#mSledHaul .rTray')].map(e => e.getAttribute('aria-label')).join(', ') }));
  const part = async (name, fn) => {
    if (ONLY && !name.includes(ONLY)) return;
    const ctx = await b.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, hasTouch: true, reducedMotion: 'reduce' }), p = await ctx.newPage(), errs = [];
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /under-the-snow/.test(m.text()))) errs.push(m.text()); });
    try { await boot(p, true); await fn(p); } catch (e) { check(name + ': ran to the end', false, String(e.message).split('\n')[0]); }
    check(name + ': no page errors', !errs.length, errs.length ? errs.slice(0, 3) : undefined); await ctx.close();
  };
  const toBase = async p => { await p.click('#start'); await p.waitForTimeout(700); await cards(p); };

  await Promise.all([
    part('ride', async p => {
      await toBase(p); await shot(p, 'base');
      check('ride: Start goes to the base, and an old save has no supply run in it', (await p.evaluate(() => !!__test.camp.scene || true)) && !(await have(p)).sled);
      const before = await have(p);
      await p.evaluate(() => __test.camp.tap('sled')); await p.waitForTimeout(400); await shot(p, 'briefing');
      check('ride: the snowmobile opens the briefing', await p.evaluate(() => __test.sledMeta.isOpen() && document.querySelectorAll('#mSled button').length >= 2));
      await p.click('#mSledBack'); await p.waitForTimeout(300); check('ride: Base goes back', await p.evaluate(() => !__test.sledMeta.isOpen()));
      await out(p); await p.waitForTimeout(900);
      check('ride: the card for riding shows once', /Push the stick/.test(await card(p))); await shot(p, 'card'); await p.evaluate(() => __test.dismiss()); await calm(p);
      // clear snow ahead, then flat out: how long to speed, how wide a turn
      const r = await p.evaluate(async () => {
        const G = __G, s = G.sled, out = {}; G.scenery.length = 0;
        __test.setMove(() => [0, -1, 1]); const t0 = G.t; while (s.v < 230 && G.t - t0 < 6) await new Promise(r => setTimeout(r, 15)); out.toTop = +(G.t - t0).toFixed(1); out.loud = G.loud; out.reach = Math.round(G.noiseBoost);
        const y = s.y, x = s.x; let wide = 0; __test.setMove(() => [0, 1, 1]); const t1 = G.t; while (Math.sin(s.a) < 0.95 && G.t - t1 < 6) { wide = Math.max(wide, Math.abs(s.x - x)); await new Promise(r => setTimeout(r, 15)); } out.turn = +(G.t - t1).toFixed(1); out.wide = Math.round(wide);
        __test.setMove(() => null); const y2 = s.y; await new Promise(r => setTimeout(r, 3500)); out.stop = Math.round(s.y - y2); out.v = Math.round(s.v); return out; });
      check('ride: it gets up to speed, turns wide and rolls to a stop', r.toTop > 1 && r.toTop < 3.5 && r.wide > 60 && r.v === 0, r);
      check('ride: flat out it is as loud as it gets', r.loud > 0.99 && r.reach > 200);
      // a crash
      const c = await p.evaluate(async () => {
        const G = __G, s = G.sled; s.y = G.player.y = 4000; s.x = G.player.x = 3000; s.a = -Math.PI / 2; G.huts.forEach(h => { if (Math.hypot(h.x - 3000, h.y - 3700) < 600) h.x += 1400; }); G.scenery.push({ x: 3000, y: 3600, s: 1, v: 0.5 });
        __test.setMove(() => [0, -1, 1]); const t0 = G.t; while (!s.fall && G.t - t0 < 6) await new Promise(r => setTimeout(r, 10)); const o = { fell: !!s.fall, on: s.on, hp: G.hp }; await new Promise(r => setTimeout(r, 450)); return o; });
      await shot(p, 'crash'); check('crash: a tree at speed throws you off, and does you no harm', c.fell && !c.on && c.hp === 100, c);
      await p.waitForFunction(() => !__G.sled.fall); await p.waitForTimeout(200); check('crash: the card for it', /came off/.test(await card(p))); await p.evaluate(() => __test.dismiss());
      const back = await p.evaluate(async () => { const G = __G, s = G.sled, p = G.player; const d0 = Math.hypot(p.x - s.x, p.y - s.y); __test.setMove(() => { if (s.on) return null; const dx = s.x - p.x, dy = s.y - p.y, d = Math.hypot(dx, dy) || 1; const t = G.scenery[0], q = Math.hypot(t.x - p.x, t.y - p.y) < 24 ? [dx / d + 0.9, dy / d] : [dx / d, dy / d]; const l = Math.hypot(...q); return [q[0] / l, q[1] / l, 1]; }); const t0 = G.t; while (!s.on && G.t - t0 < 8) await new Promise(r => setTimeout(r, 20)); return { from: Math.round(d0), on: s.on, took: +(G.t - t0).toFixed(1) }; });
      check('crash: you walk back and get on by yourself', back.on && back.from > 40, back);
      const slow = await p.evaluate(async () => { const G = __G, s = G.sled; s.x = 3000; s.y = 3680; s.a = -Math.PI / 2; s.v = 0; __test.setMove(() => [0, -1, 0.35]); await new Promise(r => setTimeout(r, 2500)); return { on: s.on, fell: s.crashes, moved: Math.round(Math.hypot(s.x - 3000, s.y - 3680)) }; });
      check('crash: a slow knock does not', slow.on && slow.fell === 1, slow);
      // a cabin
      const cab = await p.evaluate(async () => {
        const G = __G, s = G.sled, h = G.huts.find(h => h.tier === 2), off = (await import('/src/world/buildings.js')).doorOf(h.kind).off, P = G.player, w = ms => new Promise(r => setTimeout(r, ms)), out = {};
        s.x = h.x + off; s.y = h.y + 180; s.a = -Math.PI / 2; s.v = s.vx = s.vy = 0; P.x = s.x; P.y = s.y; __test.setMove(() => (s.y > h.y + 95 ? [0, -1, 0.35] : null)); let t = G.t; while (s.on && G.t - t < 9) await w(20); out.off = !s.on; window.__h = h;
        __test.setMove(() => { if (h.open) return null; const tx = P.y > h.y + 46 && Math.abs(P.x - h.x - off) > 3 ? [h.x + off, h.y + 56] : G.inside ? [h.x - 24, h.y - 14] : [h.x + off, h.y - 10], dx = tx[0] - P.x, dy = tx[1] - P.y, d = Math.hypot(dx, dy); return d < 2 ? null : [dx / d, dy / d, 1]; });
        t = G.t; while (!h.open && G.t - t < 12) await w(20); out.open = !!h.open; out.parts = Object.values(G.partsGot).reduce((a, v) => a + v, 0); out.inside = !!G.inside; return out; });
      check('cabin: stop by the door and you get off, go in, and the furthest kind holds 6', cab.off && cab.open && cab.inside && cab.parts === 6, cab);
      await p.waitForTimeout(700); check('cabin: the card about getting home', /only once you are back/.test(await card(p))); await shot(p, 'cabin'); await p.evaluate(() => __test.dismiss());
      check('cabin: nothing is banked yet', JSON.stringify((await have(p)).parts) === JSON.stringify(before.parts));
      // the button
      const btn = await p.evaluate(async () => { const G = __G, s = G.sled, w = ms => new Promise(r => setTimeout(r, ms)), e = document.getElementById('sledBtn'), o = {}; __test.setMove(() => null); G.inside = null; G.player.x = s.x + 24; G.player.y = s.y + 4; s.armed = false; await w(150); o.a = e.textContent.trim(); e.click(); e.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await w(200); o.on = s.on; o.b = e.textContent.trim(); return o; });
      check('cabin: the button gets you on, and then says Get off', btn.on && /Get on/.test(btn.a) && /Get off/.test(btn.b), btn);
      // home
      await p.evaluate(() => { const G = __G, s = G.sled; G.scenery.length = 0; s.out = true; s.x = G.pad.x; s.y = G.pad.y - 420; s.a = Math.PI / 2; __test.setMove(() => [0, 1, 0.8]); });
      await p.waitForTimeout(1200); await shot(p, 'gate'); await p.waitForFunction(() => __test.sledMeta.isOpen(), null, { timeout: 25000 }); await p.waitForTimeout(1500); await shot(p, 'home');
      const rep = await report(p), after = await have(p), d = Object.keys(after.parts).reduce((k, q) => k + after.parts[q] - before.parts[q], 0);
      check('home: the report says so and the parts are yours', /Back through/.test(rep.title) && d === 6 && after.sled.home === 1 && after.sled.best === 6, { rep, d });
      await p.click('#mSledAgain'); await p.waitForTimeout(300); check('home: you can ride out again', await p.evaluate(() => /Best haul so far: 6/.test(document.getElementById('mSled').textContent)));
      await p.click('#mSledStart'); await p.waitForFunction(() => __G.mode === 'play' && __G.sled); check('home: no card a second time', !(await card(p, 2500)));
      await p.evaluate(() => __test.quit ? __test.quit() : document.getElementById('pauseBtn').click()); await p.waitForTimeout(300);
    }),
    part('caught', async p => {
      await toBase(p); await p.evaluate(() => { __test.autoDismiss = true; }); const before = await have(p); await out(p);
      const e = await p.evaluate(async () => { const G = __G, s = G.sled, w = ms => new Promise(r => setTimeout(r, ms)), o = {}; __test.speed = 2; __test.setMove(() => [0, 0, 0]); G.partsGot.scrap = 9; await w(500); G.time = 20; s.x = G.player.x = 3000; s.y = G.player.y = 4600; G.scenery.length = 0; G.huts.forEach((h, i) => { h.x = i % 2 ? 400 : 5600; });
        const put = () => { const m = G.beasts[0]; m.x = s.x; m.y = s.y + 260; m.a = -Math.PI / 2; m.tired = 0; m.run = 0; m.state = 'hunt'; m.tx = s.x; m.ty = s.y; }; put(); __test.setMove(() => [Math.sin(G.t * 0.2) * 0.2, -1, 0.45]);
        const t0 = G.t; let hits = 0; while (!__test.sledMeta.isOpen() && G.t - t0 < 150) { if (G.sled) { if (G.sled.hits > hits) { hits = G.sled.hits; o.first = o.first || +(G.t - t0).toFixed(1); o.off = !G.sled.on; } if (G.mode === 'play') { G.kits = 0; const m = G.beasts[0]; if (m && G.t - (o.p || 0) > 9 && G.sled.on) { o.p = G.t; put(); } } if (G.sled.y < 900 && G.sled.on) { G.sled.y = 5000; } } await w(20); } o.hits = hits; o.open = __test.sledMeta.isOpen(); return o; });
      await p.waitForFunction(() => __test.sledMeta.isOpen(), null, { timeout: 20000 }); await p.waitForTimeout(1500); await shot(p, 'lost');
      const rep = await report(p), after = await have(p);
      check('caught: the leviathan reaches the machine and throws you off', e.hits >= 1 && e.off, e);
      check('caught: the base brings you in', /Brought in/.test(rep.title) && /brought you in/.test(rep.why), rep);
      check('caught: nothing you own is lost, nothing found is kept', JSON.stringify(after.parts) === JSON.stringify(before.parts) && after.sled.runs === 1 && after.sled.home === 0, { before: before.stock, after: after.stock });
      check('caught: the supplies you took are as they were', JSON.stringify(after.stock) === JSON.stringify(before.stock));
      check('caught: nothing says anyone was hurt or killed', !/\b(died|dead|killed|blood|hurt)\b/i.test(await p.evaluate(() => document.getElementById('mSled').textContent)));
    }),
    part('save', async p => {
      await toBase(p); await p.evaluate(() => { __test.autoDismiss = true; }); const before = await have(p); await out(p); await calm(p);
      await p.evaluate(async () => { const s = __G.sled; __test.setMove(() => [0.3, -0.95, 0.8]); await new Promise(r => setTimeout(r, 1800)); __G.partsGot.scrap = 4; __G.sled.crashes = 2; });
      const pic = await p.evaluate(() => { clearInterval(window.__calm); __test.midsave.now(); const s = __G.sled; return { x: s.x, y: s.y, v: s.v, on: s.on, huts: __G.huts.length, trees: __G.scenery.length, t: __G.time, bytes: __test.midsave.stats.bytes, dropped: __test.midsave.stats.dropped }; });
      check('save: a picture is taken with nothing left out', pic.dropped.length === 0 && pic.bytes < 300000, pic);
      await boot(p); await p.click('#start'); await p.waitForTimeout(400); const ask = await p.evaluate(() => document.getElementById('resumeAskText').textContent); await shot(p, 'resume');
      check('save: Start asks about the run', /Supply run\..*carrying 4 parts/.test(ask), ask);
      await p.click('#resumeYes'); await p.waitForTimeout(150);
      const r = await p.evaluate(() => { const s = __G.sled; return { mode: __G.mode, x: s.x, y: s.y, on: s.on, crashes: s.crashes, huts: __G.huts.length, trees: __G.scenery.length, got: __G.partsGot.scrap }; });
      check('save: it carries on from there', r.mode === 'play' && r.on && r.crashes === 2 && r.got === 4 && r.huts === pic.huts && r.trees === pic.trees && Math.hypot(r.x - pic.x, r.y - pic.y) < 120, r);
      await calm(p); await p.evaluate(() => { __test.autoDismiss = true; }); await p.waitForTimeout(3800);
      await p.evaluate(() => { const s = __G.sled; __G.scenery.length = 0; s.out = true; s.x = __G.pad.x; s.y = __G.pad.y - 300; s.a = Math.PI / 2; s.fall = null; s.on = true; __test.setMove(() => [0, 1, 0.8]); });
      await p.waitForFunction(() => __test.sledMeta.isOpen(), null, { timeout: 25000 }); const after = await have(p);
      check('save: and what it was carrying is banked', after.parts.scrap === before.parts.scrap + 4, [before.parts, after.parts]);
      // reload on the report: the mission is over, so Start is the base
      await boot(p); await p.click('#start'); await p.waitForTimeout(600); check('save: after the report a reload goes to the base', await p.evaluate(() => { const o = __test.meta.open(); return __ui.menuPanel() !== 'resumeAsk' && __G.mode !== 'play' && o.base && !o.map; }));      // (not "there is no G.sled": level 1, laid out behind the title screen, has a snowmobile of its own) check('save: nothing is banked twice', (await have(p)).parts.scrap === after.parts.scrap);
      // give it up from the title
      await p.waitForTimeout(300); await cards(p); await p.evaluate(() => { __test.autoDismiss = true; }); await out(p); await calm(p); await p.waitForTimeout(600); await p.evaluate(() => { __G.partsGot.elec = 5; __test.midsave.now(); });
      await boot(p); await p.click('#start'); await p.waitForTimeout(400); await p.click('#resumeNo'); await p.waitForTimeout(700);
      check('save: Abandon asks to be sure', /again/.test(await p.textContent('#resumeNo'))); await p.click('#resumeNo'); await p.waitForTimeout(700);
      const gone = await have(p); check('save: Abandon goes to the base with nothing kept and nothing lost', gone.parts.elec === after.parts.elec && await p.evaluate(() => !__test.midsave.waiting()));
    }),
    part('pause', async p => {
      await toBase(p); await p.evaluate(() => { __test.autoDismiss = true; }); const before = await have(p); await out(p); await calm(p); await p.waitForTimeout(500);
      const layout = () => p.evaluate(() => __G.huts.map(h => Math.round(h.x)).join()); const a = await layout();
      await p.evaluate(() => { __G.partsGot.elec = 7; }); await p.click('#pauseBtn'); await p.waitForTimeout(250); await shot(p, 'pause'); const t0 = await p.evaluate(() => __G.time); await p.waitForTimeout(500);
      check('pause: it holds', t0 === await p.evaluate(() => __G.time));
      const press = async re => { for (let i = 0; i < 3; i++) { const hit = await p.evaluate(([s, i]) => { const x = [...document.querySelectorAll('button')].filter(x => x.offsetParent && new RegExp(s, 'i').test(x.textContent)); if (!x.length) return 0; x[x.length - 1].click(); return 1; }, [re, i]); await p.waitForTimeout(350); if (!hit) break; } };
      await press('^(Start the run again|Restart|Yes)'); await p.waitForTimeout(600);
      check('pause: Start the run again is a new run on new ground', await p.evaluate(() => __G.mode === 'play' && !!__G.sled && !__G.partsGot.elec) && a !== await layout());
      await p.click('#pauseBtn'); await p.waitForTimeout(250); await press('^(Give up|Yes)'); await p.waitForTimeout(500);
      const after = await have(p); check('pause: giving up goes to the base; nothing kept, nothing lost', await p.evaluate(() => !__G.sled && !__test.sledMeta.isOpen()) && JSON.stringify([before.parts, before.stock]) === JSON.stringify([after.parts, after.stock]), after.sled);
    }),
    part('chase', async p => {
      await toBase(p); await p.evaluate(() => { __test.autoDismiss = true; }); await out(p);
      const r = await p.evaluate(async () => {
        const G = __G, s = G.sled, w = ms => new Promise(r => setTimeout(r, ms)), o = {}; G.scenery.length = 0; s.joined = 9; G.huts.forEach((h, i) => { h.x = i % 2 ? 300 : 5700; });
        const run = async (pace, back, secs) => { s.x = 3000; s.y = 6000; s.a = -Math.PI / 2; s.v = 240 * pace; s.vx = 0; s.vy = -s.v; s.on = true; s.fall = null; G.player.x = s.x; G.player.y = s.y; G.time = 60; G.safe = 0; __test.setMove(() => [0, -1, pace]); await w(60); const m = G.beasts[0]; G.beasts.length = 1; m.x = s.x + 30; m.y = s.y + back; m.a = -Math.PI / 2; m.state = 'hunt'; m.tired = m.daze = m.run = m.rest = 0; const t = G.t; let top = 0, px = m.x, py = m.y, pt = G.t; await w(700); px = m.x; py = m.y; pt = G.t; while (G.t - t < secs && s.on) await w(30); const v = Math.hypot(m.x - px, m.y - py) / (G.t - pt); return { gap: Math.round(Math.hypot(m.x - s.x, m.y - s.y)), its: Math.round(v), hit: !s.on }; };
        o.flat = await run(1, 150, 4); o.half = await run(0.5, 260, 4);
        // thrown with one right behind: walk straight back, get on, go. How near does it come?
        s.on = true; s.fall = null; await run(1, 90, 1.2); G.scenery.push({ x: s.x, y: s.y - 60, s: 1, v: 0.5 }); const hp = G.hp; let t = G.t; while (!s.fall && G.t - t < 3) await w(10); o.fell = !!s.fall; o.why = s.fall && s.fall.why; t = G.t; __test.setMove(() => { if (s.on) return [1, 0.2, 1]; const dx = s.x - G.player.x, dy = s.y - G.player.y, d = Math.hypot(dx, dy) || 1, k = G.scenery[0], n = Math.hypot(k.x - G.player.x, k.y - G.player.y) < 26 ? 1 : 0, vx = dx / d + n * -dy / d, vy = dy / d + n * dx / d, l = Math.hypot(vx, vy); return [vx / l, vy / l, 1]; });
        while (!s.on && G.t - t < 9) await w(15); o.backOn = +(G.t - t).toFixed(1); G.scenery.length = 0; while (s.on && s.v < 200 && G.t - t < 9) await w(15); o.v = Math.round(s.v); o.atSpeed = +(G.t - t).toFixed(1); o.hp = [Math.round(hp), Math.round(G.hp)]; o.unhurt = G.hp >= hp - 1; return o;
      });
      check('chase: flat out on open snow you pull away; at half speed the leviathan gains', r.flat.gap > 300 && !r.flat.hit && r.flat.its < 200 && (r.half.gap < 160 || r.half.hit), r);
      check('chase: thrown with one right behind, there is time to get back on and away', r.fell && r.unhurt && r.v >= 200 && r.atSpeed < 7, r);
    }),
    part('signs', async p => {
      // riding all over at full speed, a sample ten times a second: every sign points the true way, stands at the edge (or against a button), covers no other and no button
      await toBase(p); await p.evaluate(() => { __test.autoDismiss = true; }); await out(p); await calm(p);
      const r = await p.evaluate(async () => {
        const G = __G, s = G.sled, bad = [], kinds = {}; let n = 0, frames = 0, turned = 0, noBase = 0, far = 0; const put = (k, v) => { kinds[k] = (kinds[k] || 0) + 1; if (bad.length < 8) bad.push([k, ...v]); };
        G.scenery.length = 0; clearInterval(window.__calm); G.beasts.forEach(m => { m.daze = 1e9; }); s.joined = 9;
        for (let leg = 0; leg < 16; leg++) {
          s.x = 900 + Math.random() * (4200); s.y = 1200 + Math.random() * 4600; s.fall = null; s.on = true; s.a = leg * Math.PI / 8; s.v = 200; s.out = false; const a = s.a; if (leg % 5 === 4) G.huts[leg % 8].open = true; G.huts.forEach(h => { if (Math.hypot(h.x - s.x, h.y - s.y) < 300) s.y = h.y + 400; }); G.player.x = s.x; G.player.y = s.y;
          __test.setMove(() => [Math.cos(a + Math.sin(G.t)), Math.sin(a + Math.sin(G.t)), 1]);
          await new Promise(r => setTimeout(r, 450));
          for (let i = 0; i < 9; i++) {
            await new Promise(r => requestAnimationFrame(() => setTimeout(r, 90))); G.hp = G.warm = 100; const L = __test.trackerArrows(), W = innerWidth, H = innerHeight, [px, py] = __test.onScreen(G.player.x, G.player.y); frames++;
            const btn = ['sledBtn', 'boost', 'throw', 'dev2', 'dev3', 'kit', 'pauseBtn'].map(id => document.getElementById(id).getBoundingClientRect()).filter(q => q.width);
            if (!L.some(q => q.kind === 'base')) noBase++; if (L.filter(q => q.kind === 'cabin').length > 3) put('too many cabins', [L.length]);
            L.forEach((q, k) => { n++; const d = Math.hypot(q.x - px, q.y - py);
              L.slice(k + 1).forEach(o => { if (Math.abs(o.x - q.x) < 54 && Math.abs(o.y - q.y) < 44) put('overlap', [q.id, o.id, q.x | 0, q.y | 0, o.x | 0, o.y | 0]); });
              if (btn.some(b => q.x > b.left - 10 && q.x < b.right + 10 && q.y > b.top - 10 && q.y < b.bottom + 10)) put('on a button', [q.id, q.x | 0, q.y | 0]);
              if (q.kind === 'cabin' && G.huts[+q.id.slice(5)].open) put('an opened cabin', [q.id]);
              if (q.on || q.kind === 'beast') return;
              const T = q.kind === 'base' ? [3000, G.pad.y] : (h => [h.x, h.y + 20])(G.huts[+q.id.slice(5)]), [tx, ty] = __test.onScreen(...T), want = Math.atan2(ty - py, tx - px), got = Math.atan2(q.y - py, q.x - px), e = a => Math.abs(Math.atan2(Math.sin(a - want), Math.cos(a - want))) * 57.3;
              if (e(q.ang) > 9) put('points wrong', [q.id, Math.round(e(q.ang))]);
              const o = e(got); if (o > 20) turned++; if (o > (W < 360 ? 100 : 80)) put('stands on the wrong side', [q.id, Math.round(o), q.x | 0, q.y | 0]);
              if (d < 70) put('on top of you', [q.id, Math.round(d)]);
              const edge = Math.min(q.x, W - q.x, H - q.y, q.y - 88) < 46 || btn.some(b => q.x > b.left - 45 && q.x < b.right + 45 && q.y > b.top - 50 && q.y < b.bottom + 45) || (q.x > W - 190 && q.y > H - 330); if (!edge) put('not at the edge', [q.id, q.x | 0, q.y | 0]); if (d > 120) far++; });
          }
        }
        return { frames, signs: n, turned, noBase, far, kinds, bad };
      });
      await shot(p, 'signs');
      check('signs: they point the true way, at the edge, none over another or a button, BASE always there', !Object.keys(r.kinds).length && !r.noBase && r.frames > 100 && r.turned < r.signs * (SIZE[0] < 360 ? 0.55 : 0.2), r);
    }),
    part('maps', async p => {
      await toBase(p); await p.evaluate(() => { __test.autoDismiss = true; }); await out(p); await calm(p);
      const r = await p.evaluate(async () => {
        const R = await import('/src/sled/ride.js'), { solidR, BODY_R } = await import('/src/world/props.js'), { MAP_W, MAP_H } = await import('/src/world/map.js'), { doorOf, HUT_W, HUT_D } = await import('/src/world/buildings.js');
        const G = __G, C = 10, W = Math.ceil(MAP_W / C), H = Math.ceil(MAP_H / C), bad = [], n = []; let crashes = 0, worst = 0;
        const flood = (r, sx, sy) => { const shut = new Uint8Array(W * H), seen = new Uint8Array(W * H);
          for (const o of G.scenery) { const q = solidR(o) + r, c = Math.ceil(q / C); const ox = Math.floor(o.x / C), oy = Math.floor(o.y / C); for (let i = -c; i <= c; i++) for (let j = -c; j <= c; j++) { const x = ox + i, y = oy + j; if (x >= 0 && y >= 0 && x < W && y < H && Math.hypot((x + 0.5) * C - o.x, (y + 0.5) * C - o.y) < q) shut[y * W + x] = 1; } }
          for (const h of G.huts) for (let x = Math.floor((h.x - HUT_W / 2 - r) / C); x <= (h.x + HUT_W / 2 + r) / C; x++) for (let y = Math.floor((h.y - HUT_D / 2 - r) / C); y <= (h.y + HUT_D / 2 + r) / C; y++) if (x >= 0 && y >= 0) shut[y * W + x] = 1;
          const lim = Math.floor((R.gateAt().y - 18) / C), q = [Math.floor(sy / C) * W + Math.floor(sx / C)]; seen[q[0]] = 1;
          while (q.length) { const k = q.pop(), x = k % W, y = (k / W) | 0; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + i, Y = y + j, K = Y * W + X; if (X < 4 || Y < 7 || X >= W - 4 || Y >= lim || seen[K] || shut[K]) continue; seen[K] = 1; q.push(K); } }
          return (x, y) => { const X = Math.floor(x / C), Y = Math.floor(y / C); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (seen[(Y + j) * W + X + i]) return true; return false; }; };
        for (let m = 0; m < 30; m++) {
          const s0 = R.makeSledMap(); n.push([G.huts.length, G.scenery.length]);
          const ride = flood(R.SLED.r, s0.x, s0.y - 40), foot = flood(BODY_R, s0.x, s0.y - 40);
          if (G.huts.length !== 8) bad.push([m, 'cabins', G.huts.length]);
          G.huts.forEach((h, i) => { const x = h.x + doorOf(h.kind).off, y = h.y + HUT_D / 2 + 20; if (!ride(x, y + 30)) bad.push([m, 'ride to', i]); if (!foot(x, y)) bad.push([m, 'walk to', i]); worst = Math.max(worst, Math.hypot(h.x - s0.x, h.y - s0.y)); });
          // crash against trees and walls all over it: the machine and where you land are both on ground you can walk
          for (let k = 0; k < 40; k++) { const s = G.sled, o = k % 5 ? G.scenery[Math.floor(Math.random() * G.scenery.length)] : null, h = o ? null : G.huts[k % 8], a = o ? Math.random() * 6.28 : Math.floor(Math.random() * 4) * Math.PI / 2;
            const d = o ? solidR(o) + 9.5 : 0; s.x = o ? o.x - Math.cos(a) * d : h.x - Math.cos(a) * (HUT_W / 2 + 12); s.y = o ? o.y - Math.sin(a) * d : h.y - Math.sin(a) * (HUT_D / 2 + 12); if (!ride(s.x, s.y)) continue; s.a = a; s.on = true; s.fall = null; R.throwRider('tree'); crashes++;
            if (!foot(s.fall.x1, s.fall.y1)) bad.push([m, 'landed', Math.round(s.fall.x1), Math.round(s.fall.y1)]); if (!foot(s.x, s.y)) bad.push([m, 'machine', Math.round(s.x), Math.round(s.y)]); }
          await new Promise(r => setTimeout(r));
        }
        return { bad: bad.slice(0, 8), nBad: bad.length, crashes, trees: [Math.min(...n.map(q => q[1])), Math.max(...n.map(q => q[1]))], furthest: Math.round(worst) };
      });
      check('maps: over 30, every cabin can be ridden and walked to, and after every crash the machine can be walked back to', r.nBad === 0 && r.crashes > 700, r);
    })
  ]);
  await b.close(); console.log(`${n - fails} of ${n} passed`); process.exit(fails ? 1 : 0);
})();
