// The clean look (core/look.js): what is gone, what stands in its place, and that it warns you as soon as the old one did.
//   npx vite --mode demo --port 4270 &   node test/play/look.cjs [http://localhost:4270/]
const { chromium } = require('playwright'), URL = process.argv[2] || 'http://localhost:4270/';
let n = 0, bad = 0; const check = (name, ok, x) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
(async () => {
  const b = await chromium.launch();
  const open = async (w, h, look = 'new', belt3) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true }), p = await c.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
    await p.goto(URL + '?look=' + look); await p.waitForFunction(() => window.__test && __test.meta && __test.midsave, null, { timeout: 60000 }); await p.waitForTimeout(400); await p.click('#warnOk');
    await p.evaluate(belt3 => { const s = __test.meta.save(); s.tut.done = true; __test.meta.persist(); __test.autoDismiss = true; const L = __test.LEVELS[0]; __test.startMission(belt3 ? { ...L, loot: { ...L.loot, belt: ['noise', 'heat', 'sweep'], stock: { boosts: 5, lures: 5, kits: 3, dev: { heat: 2, sweep: 2 } } } } : L); }, !!belt3);
    await p.waitForFunction(() => __G.mode === 'play' && __G.sled && !__G.drop, null, { timeout: 20000 });
    await p.evaluate(() => { const G = __G, s = G.sled, g = G.garage; g.open = true; g.k = 1; g.t = 2; s.locked = false; s.on = true; s.from = 0; s.x = G.player.x = G.pad.x + 900; s.y = G.player.y = Math.min(G.pad.y + 1500, __test.consts.MAP_H - 300); s.a = -Math.PI / 2; G.started = true; G.time = 20; G.scenery = []; G.huts.forEach(h => { if (Math.hypot(h.x - s.x, h.y - s.y) < 1500) h.x = 100; }); __test.setMove(() => null); G.beasts.length = 1; G.beasts[0].x = 60; G.beasts[0].y = 90; });
    return p;
  };
  const bye = async p => { if (p.errs.length) check('no page errors', false, p.errs.slice(0, 3)); await p.context().close(); };
  await Promise.all([
    (async () => { // the bar covers nothing, whatever the screen
      for (const [w, h] of [[320, 480], [360, 640], [390, 780], [412, 915], [480, 320], [780, 390], [844, 390], [768, 1024], [1440, 900]]) for (const belt3 of [false, true]) {
        const p = await open(w, h, 'new', belt3); await p.evaluate(() => { __G.kits = 3; __G.hp = 60; __test.setMove(() => [0, -1, 1]); }); await p.waitForTimeout(250);
        const r = await p.evaluate(() => { const R = e => e.getBoundingClientRect(), s = R(document.getElementById('spd')), hit = []; for (const e of document.querySelectorAll('button, .hud .bar, #party i')) { if (e.id === 'sledBtn') continue; const q = R(e); if (!q.width || getComputedStyle(e).visibility === 'hidden') continue; if (s.left < q.right && s.right > q.left && s.top < q.bottom && s.bottom > q.top) hit.push(e.id || e.className); } const [x, y] = __test.onScreen(__G.player.x, __G.player.y); return { hit, on: s.width > 40 && s.top > 0 && s.right <= innerWidth + 1, you: x > s.left - 8 && x < s.right + 8 && y > s.top - 8 && y < s.bottom + 8 }; });
        check(`the bar at ${w}x${h}${belt3 ? ', three devices' : ''}: on the screen, over nothing`, !r.hit.length && r.on && !r.you, r); await bye(p);
      }
    })(),
    (async () => { // what the bar says
      const p = await open(390, 780), S = () => p.evaluate(() => { const e = document.getElementById('spd'); return { show: e.style.display !== 'none', cls: e.getAttribute('class'), fill: parseFloat(e.querySelector('.spFill').style.strokeDasharray) || 0, v: Math.round(__G.sled.v), max: Math.round(__G.sled.max || 0) }; });
      await p.waitForTimeout(150); const st = await S(); await p.evaluate(() => __test.setMove(() => [0, -1, 0.5])); await p.waitForTimeout(1800); const half = await S(); await p.evaluate(() => __test.setMove(() => [0, -1, 1])); await p.waitForTimeout(2300); const full = await S();
      check('standing: empty. Half: part way. Flat out: full and yellow', st.show && st.fill < 5 && half.fill > 25 && half.fill < 60 && !/flat/.test(half.cls) && full.fill === 82 && /flat/.test(full.cls), { st, half, full });
      await p.evaluate(() => { __G.boosts = 3; __test.boost(); }); await p.waitForTimeout(1400); const bo = await S(); check('a boost: past the mark', /past/.test(bo.cls) && bo.fill > 88, bo);
      await p.evaluate(() => { __G.boost = 0; __G.sled.tune = 1.07; }); await p.waitForTimeout(1500); const t = await S(); check('tuned by a mechanic: flat out is still flat out', t.max > 250 && t.fill === 82, t);
      await p.evaluate(() => { const s = __G.sled; s.on = false; s.armed = false; s.x += 400; }); await p.waitForTimeout(200); check('off the snowmobile: no bar', !(await S()).show);
      await p.evaluate(() => { const s = __G.sled; s.x = __G.player.x; s.y = __G.player.y; s.on = true; __look('old'); }); await p.waitForTimeout(200); const o = await S(); await p.evaluate(() => __look('new')); await p.waitForTimeout(200); check('the switch, while playing: none in the old look, back in the new', !o.show && (await S()).show); await bye(p);
    })(),
    (async () => { // arrows: only for what is after you
      const p = await open(390, 780), A = () => p.evaluate(() => __test.trackerArrows().filter(a => String(a.id).startsWith('beast')).length);
      const put = (st, d, extra = {}) => p.evaluate(([st, d, extra]) => { const G = __G; __test.setMove(() => { const m = G.beasts[0], s = G.sled; G.safe = 0; m.x = s.x; m.y = s.y - d; m.state = st; m.st = 0; Object.assign(m, extra); G.hp = 100; return extra.go ? [0, -1, 1] : null; }); }, [st, d, extra]);
      await put('wander', 800, { rest: 60 }); await p.waitForTimeout(1200); check('one that wanders has no arrow', (await A()) === 0);
      await put('hunt', 800); await p.waitForTimeout(300); await p.evaluate(() => { __G.beasts[0].hold = 1; }); let hunt = 0; for (let i = 0; i < 6; i++) { hunt = Math.max(hunt, await A()); await p.waitForTimeout(60); } check('one that is after you has', hunt === 1);
      // Ansel: the same approach with and without him, how long before it hunts does the arrow show?
      const lead = sci => p.evaluate(async sci => { const G = __G, m = G.beasts[0], s = G.sled; G.bonus.shows.hearRing = sci; const out = [];
        for (let k = 0; k < 6; k++) { s.y = G.player.y = __test.consts.MAP_H - 500; s.x = G.player.x = G.pad.x + 900; s.v = 200; s.a = -Math.PI / 2; m.x = s.x + 300; m.y = s.y + 260; m.state = 'wander'; m.tired = 0; m.daze = 0; m.rest = 2.4; m.soon = 0; m.hist = []; G.hp = 100;
          __test.setMove(() => { G.safe = 0; G.hp = 100; m.x = s.x + 300; m.y = s.y + 260; return [0, -1, 0.8]; }); let a = 0, h = 0; const t0 = performance.now(); while (performance.now() - t0 < 6000 && !h) { await new Promise(r => requestAnimationFrame(r)); if (!a && __test.trackerArrows().some(q => String(q.id).startsWith('beast'))) a = G.t; if (m.state === 'hunt') h = G.t; } out.push(a && h ? h - a : 0); }
        return +(out.reduce((x, y) => x + y, 0) / out.length).toFixed(2); }, sci);
      const w0 = await lead(false), w1 = await lead(true); check('Ansel hears them coming: the arrow is about a second sooner', w0 < 0.15 && w1 > 0.7 && w1 < 1.6, { without: w0, with: w1 }); await bye(p);
    })(),
    ...['old', 'new'].map(async look => { // the warning before a strike on foot: when it shows, when it lands
      const p = await open(390, 780, look), r = await p.evaluate(async () => {
        const G = __G, m = G.beasts[0], q = G.player, s = G.sled, out = []; s.on = false; s.armed = false; s.x += 700;
        for (let k = 0; k < 12; k++) { G.safe = 0; G.hp = 100; const a = k * 0.52; m.x = q.x + Math.cos(a) * 260; m.y = q.y + Math.sin(a) * 260; m.a = a + Math.PI; m.hist = []; m.state = 'hunt'; m.react = 0; m.rest = 0; m.tired = 0; m.daze = 0; m.hx = q.x; m.hy = q.y; m.hAt = G.t; m.sweeps = 0; m.sp = 100;
          __test.setMove(() => { G.warm = 100; G.hp = 100; return null; }); const t0 = performance.now(); let a0 = 0, hit = 0; while (performance.now() - t0 < 5000 && !hit) { await new Promise(r => requestAnimationFrame(r)); if (!a0 && m.state === 'charge' && !m.sweeps) a0 = G.t; if (a0 && (m.sweeps || m.state !== 'charge' || G.hp < 100)) hit = G.t; } if (a0 && hit) out.push(hit - a0); await new Promise(r => setTimeout(r, 150)); }
        out.sort((a, b) => a - b); return { n: out.length, least: +out[0].toFixed(2), middle: +out[out.length >> 1].toFixed(2) }; });
      check(`${look} look: the spot is marked from the moment it sets off for it`, r.n >= 8 && r.least > 0.5, r); await bye(p);
    })
  ]);
  await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
