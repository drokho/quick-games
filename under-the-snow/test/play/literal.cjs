// WHAT HAPPENS IF YOU DO EXACTLY WHAT THE GAME SAYS, and nothing else, with no leviathan near: a beginner does. Not drawn, not in real time.
//   npx vite --mode demo --port 4290 &   node test/play/literal.cjs [http://localhost:4290/]      (start the server fresh: it plays the game's modules)
const { chromium } = require('playwright'); const URL = process.argv[2] || 'http://localhost:4290/';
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
      if (what === 'leave') { step(4); const k = c.t; const out = [[200, 0], [-200, 0], [0, 200], [0, -200], [150, 150], [-150, 150]].map(([a, b]) => [c.x + a, c.y + b]).find(([x, y]) => !G.huts.some(h => Math.abs(h.x - x) < 80 && Math.abs(h.y - y) < 80)); to(...out); step(3); const cold = 100 - G.warm; to(c.x, c.y); return res({ kept: c.t === k && k > 3, cold: Math.round(cold) }); }
      while (!c.freed && G.mode === 'play' && G.time - t0 < 40) step(0.2); return res({ freed: c.freed, secs: +(G.time - t0).toFixed(1) });
    }
    if (what === 'still') { const t0 = G.time; step(120); return res({ secs: +(G.time - t0).toFixed(1) }); }
    T.addPeople(); G.party.forEach(f => { f.safe = true; f.home = { x: G.pad.x + 60, y: G.pad.y + 60 }; f.x = f.home.x; f.y = f.home.y; });
    const sled = what.endsWith('sled'); s.on = sled; s.armed = false; s.x = G.pad.x + 40; s.y = G.pad.y + 160; if (sled) to(s.x, s.y); else to(G.pad.x + 60, G.pad.y + 90);
    if (what.startsWith('radio')) { T.startRadio(); if (sled) { s.x = G.radio.x; s.y = G.radio.y; } to(G.radio.x, G.radio.y); } else { s.x = G.pad.x + 40; s.y = G.pad.y + 90; if (sled) to(s.x, s.y); }
    let low = 100; const t0 = G.time, far = Math.round(Math.hypot(G.player.x - (what.startsWith('radio') ? G.radio.x : G.pad.x), G.player.y - (what.startsWith('radio') ? G.radio.y : G.pad.y))); for (let i = 0; i < 110 * 30 && G.mode === 'play'; i++) { G.beasts.length = 0; update(1 / 30); low = Math.min(low, G.warm); }
    return res({ secs: +(G.time - t0).toFixed(1), low: Math.round(low), job: G.fix.started, ready: G.fix.ready, far });
  }, [level, what]);
  for (let i = 1; i <= 5; i++) { const r = await run('level-' + i, 'cocoon'); check(`level ${i}: standing still on the cocoon until it breaks does not freeze you`, r.freed && r.mode === 'play' && r.warm > 90, r); }
  const l = await run('level-2', 'leave'); check('step away and what is done is kept, and away from it the cold is as it was', l.kept && l.cold >= 24, l);
  for (let i = 1; i <= 5; i++) for (const w of ['radio on foot', 'radio on the sled', 'repair on foot', 'repair on the sled']) {
    const r = await run('level-' + i, w); check(`level ${i}, ${w}: waiting beside it, standing still, does not freeze you`, (r.mode === 'play' || r.mode === 'ending') && r.low >= 9 && (w.startsWith('radio') || r.job), r);
  }
  for (const i of [2, 4]) { const r = await run('level-' + i, 'still'); check(`level ${i}: standing still anywhere else still does`, r.cause === 'froze' && r.secs < 12, r); }
  // a brand-new player, told to BE QUIET, stands there
  const q = await p.evaluate(async () => {
    const { update } = await import('/src/level.js'), T = __test, M = T.meta; M.save().tut = { done: false, seen: {}, practice: false }; for (const k of Object.keys(M.save().levels)) delete M.save().levels[k]; M.play('level-1'); const G = __G; let told = 0, low = 100;
    T.setMove(() => (told ? null : [0, -1, 1])); for (let i = 0; i < 30 * 60 && !told; i++) { update(1 / 30); if (G.tut.seen.monster) told = G.time; }
    const said = T.messages().some(m => /BE QUIET/.test(m)); for (let i = 0; i < 30 * 90 && G.mode === 'play'; i++) { if (G.tut.hold) { T.throwLure(); (await import('/src/core/tutorial.js')).tutTick(); } update(1 / 30); low = Math.min(low, G.warm); }
    return { said, told: +told.toFixed(1), mode: G.mode, low: Math.round(low), hp: G.hp, secs: Math.round(G.time - told) };
  });
  check('BE QUIET!: a new player who stands still from then on, a leviathan about, neither freezes nor is caught for good', q.said && q.mode === 'play' && q.secs >= 85, q);
  check('no page errors', !errs.length, errs.slice(0, 2)); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
