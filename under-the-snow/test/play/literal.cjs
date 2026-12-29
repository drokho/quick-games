// WHAT HAPPENS IF YOU DO EXACTLY WHAT THE GAME SAYS, and nothing else, with no leviathan near: a beginner does. Not drawn, not in real time.
//   npx vite --mode demo --port 4290 &   node test/play/literal.cjs [http://localhost:4290/]      (start the server fresh: it plays the game's modules)
const { chromium } = require('playwright'); const URL = process.argv[2] || 'http://localhost:4290/', AUDIT = !!process.env.AUDIT;
let n = 0, bad = 0; const check = (name, ok, x) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (x === undefined ? '' : '  ' + JSON.stringify(x))); };
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true })).newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(URL); await p.waitForFunction(() => window.__test && __test.meta, null, { timeout: 60000 }); await p.waitForTimeout(500); await p.click('#warnOk');
  const run = (level, what) => p.evaluate(async ([level, what]) => {
    const { update } = await import('/src/level.js'), { setPaused } = await import('/src/core/loop.js'); setPaused(true);
    const T = __test; T.autoDismiss = true; T.meta.save().tut.done = true; T.meta.play(level); const G = __G; T.setMove(() => null);
    const step = s => { for (let i = 0; i < s * 30 && G.mode === 'play'; i++) { G.beasts.length = 0; update(1 / 30); } };
    step(4); G.started = true; G.warm = 100; const s = G.sled, g = G.garage; g.open = true; g.k = 1; g.t = 2; s.locked = false;
    const to = (x, y) => { G.player.x = x; G.player.y = y; }, res = extra => ({ mode: G.mode, cause: G.cause, warm: Math.round(G.warm), ...extra });
    if (what === 'cocoon' || what === 'leave') {
      const c = G.cocoons[0]; to(c.x, c.y); const t0 = G.time;
      if (what === 'leave') { step(4); const k = c.t; to(c.x + 200, c.y); step(3); const cold = 100 - G.warm; to(c.x, c.y); return res({ kept: c.t === k && k > 3, cold: Math.round(cold) }); }
      while (!c.freed && G.mode === 'play' && G.time - t0 < 40) step(0.2); return res({ freed: c.freed, secs: +(G.time - t0).toFixed(1) });
    }
    if (what === 'still') { const t0 = G.time; step(120); return res({ secs: +(G.time - t0).toFixed(1) }); }
    T.addPeople(); G.party.forEach(f => { f.safe = true; f.home = { x: G.pad.x + 60, y: G.pad.y + 60 }; f.x = f.home.x; f.y = f.home.y; });
    const sled = what.endsWith('sled'); s.on = sled; s.armed = false; s.x = G.pad.x + 40; s.y = G.pad.y + 160; if (sled) to(s.x, s.y); else to(G.pad.x + 10, G.pad.y + 190);
    if (what.startsWith('radio')) { T.startRadio(); if (sled) { s.x = G.radio.x; s.y = G.radio.y; } to(G.radio.x, G.radio.y); } else { s.x = G.pad.x + 40; s.y = G.pad.y + 90; if (sled) to(s.x, s.y); }
    const t0 = G.time; for (let i = 0; i < 110 * 30 && G.mode === 'play'; i++) { G.beasts.length = 0; update(1 / 30); } return res({ secs: +(G.time - t0).toFixed(1) });
  }, [level, what]);
  for (let i = 1; i <= 5; i++) { const r = await run('level-' + i, 'cocoon'); check(`level ${i}: standing still on the cocoon until it breaks does not freeze you`, r.freed && r.mode === 'play' && r.warm > 90, r); }
  const l = await run('level-2', 'leave'); check('step away and what is done is kept, and away from it the cold is as it was', l.kept && l.cold >= 24, l);
  if (AUDIT) for (const lv of ['level-1', 'level-2']) for (const w of ['still', 'radio on foot', 'radio on the sled', 'repair on foot', 'repair on the sled']) console.log('     ' + lv + ', ' + w + '  ' + JSON.stringify(await run(lv, w)));
  check('no page errors', !errs.length, errs.slice(0, 2)); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
