// The camp's picture borrows the engine: does anything differ afterwards? Path by path.
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:4270/';
(async () => {
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true })).newPage(); const errs = []; let pass = 0, n = 0;
  p.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1]));
  const check = (name, ok, extra) => { n++; if (ok) pass++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  ' + JSON.stringify(extra))); };
  const boot = async () => { await p.goto(URL); await p.waitForFunction(() => window.__test && window.__test.meta && window.__test.raid && window.__test.raid.meta); await p.waitForTimeout(600); if (await p.$('#warnOk')) await p.click('#warnOk').catch(() => {}); await p.waitForTimeout(250); };
  const st = () => p.evaluate(() => ({ mode: __G.mode, level: __G.level && __G.level.id, huts: __G.huts.length, trees: __G.scenery.length, party: __G.party.length, raid: !!__G.raid, time: Math.round(__G.time * 10) / 10, px: Math.round(__G.player.x), gone: !!__G.player.gone, hp: __G.hp, roles: __G.roles.map(r => r.id).join(), escape: __G.escape && __G.escape.id, open: __test.meta.open(), saveRaid: __test.meta.save().raid || null }));
  const press = async id => { await p.evaluate(() => __ui.openPause()); await p.waitForTimeout(300); await p.click('#' + id); await p.waitForTimeout(250); if (await p.evaluate(id => document.getElementById('pause').classList.contains('on') && !!document.getElementById(id), id)) { await p.click('#' + id).catch(() => {}); } };
  await p.goto(URL); await p.evaluate(() => localStorage.clear()); await boot();
  const t0 = await st();
  // a returning save, everything finished; the raid's way in is NOT switched on
  await p.evaluate(() => { __test.raid.meta.fakeFinished(); window.__campOnly = true; });
  await p.evaluate(() => __test.meta.openBase()); await p.waitForTimeout(1500);
  let s = await st();
  check('finished mountain, switch off: camp opens, no raid, no raid flag in the save', s.open.base && !s.saveRaid && !(await p.evaluate(() => !!__test.raidCut)), s);
  check('at camp the engine holds what it held at the title (level, map, state)', s.level === t0.level && s.huts === t0.huts && s.trees === t0.trees && s.px === t0.px && !s.raid && !s.gone && s.roles === t0.roles && s.escape === t0.escape, { t0, s });
  await p.setViewportSize({ width: 500, height: 800 }); await p.waitForTimeout(900); await p.setViewportSize({ width: 390, height: 780 }); await p.waitForTimeout(900);
  s = await st(); check('after the camp redraws on a resize, still the same', s.level === t0.level && s.huts === t0.huts && s.px === t0.px && !s.raid, s);
  const ids = await p.evaluate(() => __test.meta.status().map(q => q.id));
  // camp -> map -> a mission
  await p.evaluate(() => __test.meta.openMap()); await p.waitForTimeout(500);
  s = await st(); check('camp -> map', s.open.map, s.open);
  await p.evaluate(id => { __test.meta.play(id); }, ids[1]); await p.waitForTimeout(2500);
  for (let i = 0; i < 6; i++) { const ok = await p.$('#msgOk'); if (ok && await ok.isVisible()) { await ok.click().catch(() => {}); await p.waitForTimeout(300); } }
  s = await st(); check('camp -> map -> mission: the right level, laid out, playing', s.level === ids[1] && s.mode === 'play' && s.huts > 0 && s.trees > 20 && !s.raid && !s.gone, s);
  await p.evaluate(() => { __G.started = true; }); await p.waitForTimeout(5000); const before = await st();
  await press('restart'); await p.waitForTimeout(1500);
  for (let i = 0; i < 4; i++) { const ok = await p.$('#msgOk'); if (ok && await ok.isVisible()) { await ok.click().catch(() => {}); await p.waitForTimeout(300); } }
  s = await st(); check('Restart mission: the same level again from the start', s.level === ids[1] && s.mode === 'play' && s.huts === before.huts && s.time < 2, { before, s });
  await p.evaluate(() => { __G.started = true; }); await p.keyboard.down('ArrowDown'); await p.waitForTimeout(9000); await p.keyboard.up('ArrowDown'); await p.waitForTimeout(600); const mid = await st();
  // close the game mid-mission, come back: Continue resumes it
  await boot(); s = await st(); check('reopened mid-mission: at the title', s.mode === 'title' || s.mode === 'meta', s.mode);
  await p.click('#start'); await p.waitForTimeout(500); if (await p.$('#resumeYes')) await p.click('#resumeYes').catch(() => {}); await p.waitForTimeout(1800);
  s = await st(); check('Continue picks the mission up again (same level, time kept)', s.level === ids[1] && s.mode === 'play' && s.time >= mid.time - 4 && s.time > 3, { mid, s });
  // quit to the menu, to camp, back to the title and look at it
  await p.evaluate(() => __ui.openPause()); await p.waitForTimeout(400); await p.click('#quit'); await p.waitForTimeout(400); for (const id of ['quitYes', 'quit']) { const q = await p.$('#' + id); if (q && await q.isVisible()) await q.click().catch(() => {}); } await p.waitForTimeout(1200);
  s = await st(); const afterQuit = s;
  await p.evaluate(() => { window.__campOnly = true; __test.meta.openBase(); }); await p.waitForTimeout(1500);
    s = await st(); check('quit -> camp: camp open, engine state as it was left', s.open.base && s.level === afterQuit.level && s.huts === afterQuit.huts && !s.raid, { afterQuit, s });
  await p.evaluate(() => __ui.openMenu ? __ui.openMenu() : null).catch(() => {});
  await boot();   await p.click('#start'); await p.waitForTimeout(1500); s = await st();
  check('title -> Start after all that: a screen of the game, no errors', (s.open.map || s.open.base || s.open.briefing || s.mode === 'play'), s);
  check('no page errors', !errs.length, errs.slice(0, 4));
  console.log(pass + ' of ' + n + ' passed');
  await b.close();
})();
