// THE ESCAPE ON FOOT, as it was released first (`?raidfoot`; still reachable from a mission saved half way down): the raid's edges: being caught and the checkpoints, a reload half way down, Quit, Restart, skipping, an old save, substitutes
const { chromium } = require('playwright');
const URL = (process.env.URL || 'http://localhost:4270/') + '?raidfoot', SIZE = (process.env.SIZE || '390x780').split('x').map(Number);
let n = 0, fails = 0; const errs = [];
const check = (name, ok, extra) => { n++; if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) + ']' : '')); };
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, hasTouch: true });
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const boot = async () => { await p.goto(URL); await p.waitForFunction(() => window.__test && window.__test.meta && window.__test.raid && window.__test.raid.meta); await p.waitForTimeout(600); await p.click('#warnOk'); await p.waitForTimeout(250); };
  const fresh = async () => { await p.goto(URL); await p.evaluate(() => localStorage.clear()); await boot(); };
  const st = () => p.evaluate(() => ({ mode: __G.mode, raid: __test.meta.save().raid && { ...__test.meta.save().raid, cast: undefined }, g: __G.raid && { stage: __G.raid.stage, beat: __G.raid.beat && __G.raid.beat.kind, open: __G.raid.gate.open }, party: __G.party.map(f => f.role.id), roles: __G.roles.map(r => r.id), lost: __G.lost, y: __G.player && Math.round(__G.player.y), open: __test.meta.open(), raidOpen: __test.raid.meta.open(), card: __test.meta.gear.card(), stock: [__G.boosts, __G.lures, __G.kits] }));
  const toDescent = async cp => { await p.evaluate(cp => { __test.autoDismiss = true; __test.raid.meta.preview('descent' + cp); }, cp); await p.waitForTimeout(900); };
  const keepAlive = () => p.evaluate(() => { clearInterval(window.__keep); window.__keep = setInterval(() => { if (__G.mode === 'play') { __G.warm = 100; __G.hp = 100; } }, 80); });
  const lane = () => p.evaluate(() => { __test.setMove(() => { const G = __G, tx = __test.raid.laneX(G.player.y - 80), dx = tx - G.player.x, l = Math.hypot(dx, 80); return [dx / l, -80 / l, 1]; }); __test.speed = 3; });

  // ---- caught before the gate: again from the start, with the same supplies
  await fresh(); await toDescent(0);
  let s = await st();
  check('the descent from the start: all four, the gate shut', s.mode === 'play' && s.party.length === 4 && s.g.stage === 0 && !s.g.open, s.g);
  const stock0 = s.stock;
  await p.evaluate(() => { __G.started = true; __test.throwLure(); __G.hp = 1; __test.grab(); });
  await p.waitForTimeout(2600);
  s = await st();
  check('caught: a card says where you go again from', /got you/.test(s.card || '') && /wreck of the camp/.test(s.card || '') && s.raid.tries === 1 && s.raid.cp === 0, s.card);
    await p.evaluate(() => __test.meta.gear.okCard()); await p.waitForTimeout(900);
  s = await st();
  check('OK starts the descent again from the start with the supplies you had', s.mode === 'play' && s.g.stage === 0 && s.party.length === 4 && s.stock.join() === stock0.join(), s.stock);

  // ---- the giant catches you
  await p.evaluate(() => { const G = __G, g = G.beasts.find(m => m.type === 'giant'); G.started = true; g.t = 99; g.y = G.player.y + 20; });
  await p.waitForTimeout(2800);
  s = await st();
  check('the giant reaching you ends the run, and is named', /giant leviathan got you/i.test(s.card || ''), s.card);
  await p.evaluate(() => __test.meta.gear.okCard()); await p.waitForTimeout(800);

  // ---- through the gate, then caught: again from the far side of the gate, without the mechanic
  await keepAlive(); await p.evaluate(() => { __G.started = true; __test.raid.at(__test.raid.RAID.gateY + 200); }); await lane();
  await p.waitForFunction(() => __G.raid && __G.raid.stage === 1, null, { timeout: 60000 });
  await p.evaluate(() => { clearInterval(window.__keep); __test.setMove(null); __G.safe = 0; __G.hp = 1; __test.grab(); });
  await p.waitForTimeout(2600);
  s = await st();
  check('caught after the gate: the card names that checkpoint', /far side of the gate/.test(s.card || '') && s.raid.cp === 1, s.card);
  await p.evaluate(() => __test.meta.gear.okCard()); await p.waitForTimeout(900);
  s = await st();
  check('the retry starts past the open gate with three, the mechanic not among them', s.g.stage === 1 && s.g.open && s.party.join() === 'sci,pilot,medic' && s.roles.join() === 'sci,pilot,medic' && s.y < 6900, s);

  // ---- a reload half way down: Continue goes straight back into it
  await keepAlive(); await p.evaluate(() => { __G.started = true; }); await lane();
  await p.waitForFunction(() => __G.raid && __G.raid.stage === 2 && !__G.haul, null, { timeout: 60000 });
  await p.evaluate(() => { __test.setMove(null); __test.speed = 1; }); await p.waitForTimeout(700);
  const before = await p.evaluate(() => { __test.midsave.now(); return { can: __test.midsave.can(), keeping: __test.midsave.keeping(), y: Math.round(__G.player.y), party: __G.party.map(f => f.role.id), lost: __G.lost.slice(), scen: __G.scenery.length, giant: Math.round(__G.beasts.find(m => m.type === 'giant').y), bytes: __test.midsave.stats.bytes, map: __test.midsave.stats.mapBytes, dropped: __test.midsave.stats.dropped.slice() }; });
  check('the descent is being kept as it goes', before.keeping && before.can && before.dropped.length === 0, before);
  await boot(); await p.click('#start'); await p.waitForTimeout(900);
  const after = await p.evaluate(() => ({ mode: __G.mode, y: Math.round(__G.player.y), party: __G.party.map(f => f.role.id), lost: __G.lost.slice(), stage: __G.raid && __G.raid.stage, open: __G.raid && __G.raid.gate.open, giant: Math.round((__G.beasts.find(m => m.type === 'giant') || {}).y), panel: __ui.menuPanel(), keeping: __test.midsave.keeping(), radioBtn: document.getElementById('radio').hidden }));
  check('after a reload, Continue is back in the descent where it was', after.mode === 'play' && after.y === before.y && after.party.join() === before.party.join() && after.lost.join() === before.lost.join() && after.stage === 2 && after.open && Math.abs(after.giant - before.giant) < 3 && after.keeping, after);
  await p.waitForTimeout(3500);
  check('and it plays on (the giant moves, the fence is still open)', await p.evaluate(g0 => { const g = __G.beasts.find(m => m.type === 'giant'); return __G.mode === 'play' && g.y < g0 && __G.raid.gate.open; }, after.giant));

  // ---- caught, then the game is closed on the card: Continue starts from the checkpoint
  await p.evaluate(() => { __test.autoDismiss = true; __G.started = true; __G.safe = 0; __G.hp = 1; __test.grab(); });
  await p.waitForTimeout(2600);
  check('caught at the second checkpoint', /leviathans were led away/.test((await st()).card || ''), (await st()).card);
  await boot(); await p.click('#start'); await p.waitForTimeout(900);
  s = await st();
  check('closed on that card: Continue starts from the second checkpoint', s.mode === 'play' && s.g.stage === 2 && s.party.join() === 'sci,medic', s);

  // ---- the pause menu: Quit goes to the main menu and Continue comes back; Restart goes again from the checkpoint
  const press = async id => { await p.evaluate(() => __ui.openPause()); await p.waitForTimeout(300); await p.click('#' + id); await p.waitForTimeout(250); if (await p.evaluate(id => document.getElementById('pause').classList.contains('on') && !!document.getElementById(id), id)) { await p.click('#' + id).catch(() => {}); } };
  await p.evaluate(() => { __test.autoDismiss = true; __G.started = true; }); await press('quit');
  await p.waitForTimeout(600);
  check('Quit from the descent shows the main menu', await p.evaluate(() => __G.mode === 'title' && document.getElementById('title').classList.contains('on')));
  await p.click('#start'); await p.waitForTimeout(900);
  s = await st();
  check('Continue after Quit: the descent from its checkpoint', s.mode === 'play' && s.g && s.g.stage === 2, s.g);
  await press('restart'); await p.waitForTimeout(900);
  s = await st();
  check('Restart mission: the descent again from its checkpoint', s.mode === 'play' && s.g && s.g.stage === 2 && s.raid.stage === 'descent', s.g);

  // ---- the cutscene can be skipped once it has been seen
  await p.evaluate(() => { const r = __test.meta.save().raid; r.stage = 'cutscene'; __test.meta.persist(); });
  await boot(); await p.click('#start'); await p.waitForTimeout(700);
  check('seen before: the cutscene has a Skip button', !!(await p.$('#mRaidSkip')));
  await p.click('#mRaidSkip'); await p.waitForFunction(() => __G.mode === 'play' && !!__G.raid && !__G.raid.cine, null, { timeout: 12000 }).catch(() => {}); await p.waitForTimeout(300);      // (the ride's art is made first: how long that takes is the machine's business)
  check('Skip goes to the descent', (await st()).mode === 'play' && !!(await st()).g);

  // ---- an older save that had already finished the mountain: nothing until the camp is visited
  await fresh();
  await p.evaluate(() => { __test.raid.meta.fakeFinished(); const s = __test.meta.save(); delete s.raid; __test.meta.persist(); });
  await boot(); await p.click('#start'); await p.waitForTimeout(600);
  check('an older finished save opens on the map as before', (await st()).open.map === true && !(await st()).raid);
  await p.evaluate(() => {  document.getElementById('mMapCamp') ? document.getElementById('mMapCamp').click() : __test.meta.openBase(); }); await p.waitForFunction(() => window.__test.raidCut, null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(600);
  check('its next visit to camp is the raid', (await st()).raid && (await st()).raid.stage === 'cutscene' && (await p.evaluate(() => !!__test.raidCut)));

  // ---- Ansel never brought home: no raid, a nudge once
  await fresh();
  await p.evaluate(() => { __test.raid.meta.fakeFinished(); const s = __test.meta.save(); s.levels['level-1'].saved = s.levels['level-1'].saved.filter(id => id !== 'l1-sci'); __test.meta.persist(); __test.meta.openBase(); });
  await p.waitForTimeout(500);
  s = await st();
  check('without Ansel home the raid waits, and the camp says who is missing', !s.raid && s.open.base && /Ansel/.test(s.card || ''), s.card);
  await p.evaluate(() => { __test.meta.gear.okCard(); __test.meta.openMap(); __test.meta.openBase(); }); await p.waitForTimeout(400);
  check('the nudge is shown once', !(await st()).card);

  // ---- a substitute: level 1's medic never came home, another medic goes down the mountain; no child to go back for
  await fresh();
  await p.evaluate(() => { __test.raid.meta.fakeFinished(); const s = __test.meta.save(); s.levels['level-1'].saved = s.levels['level-1'].saved.filter(id => id !== 'l1-medic'); __test.meta.persist(); });
  const cast = await p.evaluate(() => __test.raid.meta.cast());
  check('a missing one of the four is replaced by another of the trade', cast.ids.medic && cast.ids.medic !== 'l1-medic' && cast.names.medic && cast.kid === null && cast.ids.sci === 'l1-sci', cast);
  // ---- and with nobody of a trade at camp, that part is skipped
  await p.evaluate(() => { const s = __test.meta.save(); for (const id in s.levels) s.levels[id].saved = s.levels[id].saved.filter(q => !/medic/.test(q)); __test.meta.persist(); });
  await p.evaluate(() => { __test.autoDismiss = true; const s = __test.meta.save(); s.raid = { stage: 'descent', cp: 2, tries: 0, cut: true, cast: __test.raid.meta.cast() }; __test.meta.persist(); __test.raid.meta.run(); }); await p.waitForTimeout(900);
  await keepAlive(); await p.evaluate(() => { __G.started = true; }); await lane();
  s = await st();
  check('no medic at camp: the descent has no medic', s.roles.join() === 'sci' || !s.roles.includes('medic'), s.roles);
  await p.waitForFunction(() => __G.raid && __G.raid.stage === 3, null, { timeout: 60000 });
  check('and the third stage passes without one', true);

  // ---- Restart on the main menu clears it all
  await p.evaluate(() => __test.meta.wipe());
  check('wiping the save clears the raid and the mission', await p.evaluate(() => !__test.meta.save().raid && !__test.midsave.waiting()));
  check('no page errors', errs.length === 0, errs.slice(0, 5));
  console.log(`${n - fails} of ${n} passed`);
  await b.close();
})();
