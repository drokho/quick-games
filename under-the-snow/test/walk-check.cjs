// Does everybody's walk actually play? Run against a dev server:  npm run dev -- --port 4218 &  then
//   node test/walk-check.cjs [http://localhost:4218/]
// It starts level 1 cold (no briefing; the slowed run waits 3 seconds on the menu first, as a player must), puts four people behind you and walks
// in all eight directions with the browser's real frame clock, at 60 Hz, at 120 Hz and with the CPU
// slowed 4x. `window.__fig.rec` (party/figure.js) records, for every figure drawn, the picture asked
// for and the one put on the canvas. It fails if someone walking is shown a standing picture, if
// more than STAND_IN of what they are shown after the first two seconds is a stand-in (twice that with the CPU slowed), or if they
// are shown fewer than DISTINCT different walk pictures in a typical second (a walk is 12 pictures,
// about 1.75 cycles a second; "their legs don't move" was 1 or 2).
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:4218/', STAND_IN = 0.1, DISTINCT = 8, SECS = 18, ONLY = process.argv[3] || '', WITH = process.env.WITH ? process.env.WITH.split(',').filter(q => q !== 'none') : null;      // (ONLY: part of a run's name. WITH=mech or WITH=none: who walks behind you; on the snowmobile it is never more than one)
async function run(name, o) {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 3 }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  if (o.hz) await p.addInitScript(hz => { let q = []; window.requestAnimationFrame = f => { q.push(f); return q.length; }; const fire = () => { const c = q; q = []; const t = performance.now(); c.forEach(f => f(t)); setTimeout(fire, 1000 / hz); }; setTimeout(fire, 20); }, o.hz);
  if (o.throttle) await (await ctx.newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: o.throttle });
  await p.goto(URL); await p.waitForFunction(() => window.__test && window.__test.meta, null, { timeout: 120000 });
  if (o.menu) await p.waitForTimeout(o.menu * 1000);      // (nobody gets past the warning and the menu faster than this)
  await p.evaluate(who => {
    __test.autoDismiss = true; __test.startMission({ ...__test.LEVELS[0] }, { drop: false, showResult: false });
    const G = __G; __test.addPeople(who || G.roles.map(r => r.id)); __fig.rec = [];
    const t0 = performance.now();
    __test.setMove(() => { G.beasts.forEach(m => { m.x = 9e4; m.y = 9e4; m.state = 'wander'; }); G.warm = 100; G.hp = 100; const a = Math.floor((performance.now() - t0) / 2200) % 8 * Math.PI / 4; return [Math.cos(a), Math.sin(a), 1]; });
  }, WITH);
  await p.waitForTimeout(SECS * 1000);
  const rec = await p.evaluate(() => __fig.rec); await b.close();
  const by = {}, bad = [];
  for (const [t, key, facing, pose, stq, got] of rec) if (typeof stq === 'number') (by[key] = by[key] || []).push({ t, want: key + '|' + facing + '|' + pose + '|' + stq, got });
  if (Object.keys(by).length < (WITH ? WITH.length + 1 : 5)) bad.push('only ' + Object.keys(by).length + ' people were seen walking');
  for (const k in by) {
    const a = by[k], t0 = a[0].t, late = a.filter(e => e.t > t0 + 2);
    const standing = a.filter(e => e.got.endsWith('|s')).length, standIn = late.filter(e => e.got !== e.want).length / (late.length || 1);
    const win = {}; for (const e of late) (win[Math.floor(e.t)] = win[Math.floor(e.t)] || new Set()).add(e.got);
    const per = Object.values(win).map(s => s.size).sort((x, y) => x - y), med = per[per.length >> 1] || 0;
    if (standing) bad.push(`${k}: a standing picture while walking, ${standing} times`);
    if (standIn > (o.throttle ? STAND_IN * 2 : STAND_IN)) bad.push(`${k}: ${(standIn * 100).toFixed(0)}% stand-ins after 2 s`);
    if (med < DISTINCT) bad.push(`${k}: ${med} different walk pictures in a typical second`);
  }
  if (errs.length) bad.push('page errors: ' + errs.join('; '));
  const fr = Object.values(by)[0] || [], fps = fr.length > 1 ? Math.round(new Set(fr.map(e => e.t)).size / (fr[fr.length - 1].t - fr[0].t)) : 0;
  console.log((bad.length ? 'FAIL ' : 'ok   ') + name + `  (${fps} frames a second here)` + (bad.length ? '\n  ' + bad.join('\n  ') : ''));
  return !bad.length;
}
(async () => {
  let ok = true;
  for (const [name, o] of [['60 Hz', {}], ['120 Hz', { hz: 120 }], ['CPU slowed 4x, 3 s on the menu first', { throttle: 4, menu: 3 }]]) if (name.includes(ONLY)) ok = await run(name, o) && ok;
  process.exit(ok ? 0 : 1);
})();
