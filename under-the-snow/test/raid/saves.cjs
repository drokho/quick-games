// The raid as a player meets it: older saves, closing the game anywhere, no dead ends once the mountain is lost, nothing lost from the save
const { chromium } = require('playwright'); const URL = process.env.URL || 'http://localhost:4270/';
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true })).newPage(), errs = []; let pass = 0, n = 0;
  p.on('pageerror', e => errs.push(e.message));
  const ok = (t, v, x) => { n++; if (v) pass++; console.log((v ? 'PASS ' : 'FAIL ') + t + (v ? '' : '  ' + JSON.stringify(x))); };
  const boot = async () => { await p.goto(URL); await p.waitForFunction(() => window.__test && window.__test.meta); await p.waitForTimeout(700); if (await p.$('#warnOk')) await p.click('#warnOk').catch(() => {}); await p.waitForTimeout(300); };
  const st = () => p.evaluate(() => ({ mode: __G.mode, lv: __G.level && __G.level.id, cine: !!(__G.raid && __G.raid.cine), raid: __test.meta.save().raid && { stage: __test.meta.save().raid.stage, cp: __test.meta.save().raid.cp }, open: __test.meta.open(), title: document.getElementById('title').classList.contains('on'), ask: document.getElementById('resumeAsk').classList.contains('on'), raidUp: document.getElementById('mRaid').classList.contains('on') }));
  const bag = () => p.evaluate(() => { const s = __test.meta.save(); return JSON.stringify({ stock: s.stock, devices: s.devices, parts: s.parts, up: s.upgrades || s.ups, belt: s.belt, pages: s.pages.length, saved: Object.entries(s.levels).map(([k, v]) => [k, v.saved.length, v.escapes]) }); });
  // a save as the released game writes it, with no `raid` field at all
  const older = async (o = {}) => { await p.goto(URL); await p.evaluate(() => localStorage.clear()); await boot(); await p.evaluate(o => { const M = __test.meta, s = M.save(), all = __test.LEVELS; s.played = true; s.tut = { done: true, seen: {} };
      for (const l of all) { s.levels[l.id] = { ...(s.levels[l.id] || {}), saved: l.people.map(q => q.id).filter(id => !(o.missing || []).includes(id)), taken: (o.missing || []).filter(id => l.people.some(q => q.id === id)), tries: 2, escapes: 1 }; }
      s.stock = { ...s.stock, boosts: 7, lures: 9, sticks: 3, kits: 4 }; for (const k of Object.keys(s.devices)) s.devices[k] = 5; for (const k of Object.keys(s.parts)) s.parts[k] = 33; s.camp = { pages: 0, known: [], people: '21/0' }; delete s.raid; M.persist(); }, o); await p.waitForTimeout(500); };
  const scene = async () => { await p.waitForFunction(() => __G.raid && __G.raid.cine && __G.mode === 'play', null, { timeout: 9000 }).catch(() => {}); };      // (dark for a moment first, while its pictures are made)
  const cards = async () => { for (let i = 0; i < 5; i++) { const o = await p.evaluate(() => __test.meta.open()); if (!o.card) return; await p.click('#mCardOk'); await p.waitForTimeout(250); } };

  // 1. an older save, everyone home: the map as before, then camp -> the raid
  await older(); const b0 = await bag(); await boot(); await p.click('#start'); await p.waitForTimeout(600); await cards(); let s = await st();
  ok('older save, level 5 done: Continue opens the map', s.open.map && !s.raid, s);
  await p.evaluate(() => __test.meta.openBase()); await p.waitForTimeout(4500); await scene(); s = await st();
  ok('its visit to camp starts the raid', s.cine && s.raid && s.raid.stage === 'cutscene', s);
  ok('nothing has gone from the save', await bag() === b0, [b0, await bag()]);
  // 2. closed during the cutscene
  await boot(); s = await st(); ok('closed in the cutscene: back at the menu', s.title && s.raid.stage === 'cutscene', s);
  await p.click('#start'); await scene(); s = await st(); ok('Continue plays the cutscene again', s.cine, s);
  ok('still nothing gone', await bag() === b0);
  await p.evaluate(() => __test.raidCut.end()); await p.waitForFunction(() => __G.raid && !__G.raid.cine && __G.mode === 'play', null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(500); s = await st(); ok('then the descent', s.lv === 'raid-descent' && !s.cine && s.raid.stage === 'descent', s);
  // 3. closed during the descent
  await p.evaluate(() => { __test.autoDismiss = true; __test.setMove(() => { __G.hp = 100; return [0, -1, 1]; }); }); await p.waitForTimeout(7000); const y1 = await p.evaluate(() => __G.player.y);
  await boot(); await p.click('#start'); await p.waitForFunction(() => __G.raid && __G.mode === 'play', null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(500); s = await st(); const y2 = await p.evaluate(() => __G.player.y);
  ok('closed in the descent: Continue picks it up where it was', s.lv === 'raid-descent' && s.mode === 'play' && Math.abs(y1 - y2) < 700, { s, y1, y2 });
  ok('supplies at home untouched while it runs', await bag() === b0, await bag());
  await p.evaluate(() => { __test.autoDismiss = false; });
  // 4. the arrival, and closing in it
  const carried = await p.evaluate(() => { const o = { b: __G.boosts, l: __G.lures, k: __G.kits }; return o; });
  await p.evaluate(() => { const r = __test.meta.save().raid; r.stage = 'arrival'; r.lost = ['mech', 'pilot', 'medic']; __test.meta.persist(); }); await boot(); await p.click('#start'); await p.waitForTimeout(900); s = await st();
  ok('closed in the arrival: Continue shows it from its start', s.raidUp && s.raid.stage === 'arrival', s);
  await p.click('#mRaidNext'); await p.waitForTimeout(500); await boot(); await p.click('#start'); await p.waitForTimeout(900); ok('and again after its second page', (await st()).raidUp);
  for (let i = 0; i < 8 && (await st()).raidUp; i++) { await p.click('#mRaidNext').catch(() => {}); await p.waitForTimeout(700); }
  s = await st(); ok('it ends at the base with the next-chapter card', s.open.base && s.open.card && s.raid.stage === 'done', s);
  await cards(); await p.waitForTimeout(700);   ok('at the base: everything still there', await bag() === b0, await bag());
  // 5. no dead ends
  const next = await p.evaluate(() => document.querySelector('.camp:not([hidden]) .campCount').textContent); ok('the base says how many were taken, and about supply runs', /Supply runs leave by the gate/.test(next) && /20 taken/.test(next), next);
  await p.click('#mBaseBack'); await p.waitForTimeout(400); ok('the airstrip button explains itself', /Chapter 2 is coming/.test(await p.evaluate(() => __test.meta.gear.card() || ''))); await cards();
  await p.evaluate(() => __test.meta.openMap()); await p.waitForTimeout(400); s = await st(); ok('the map cannot open', s.open.base && !s.open.map, s.open);
  await p.click('.metaMenuBtn >> visible=true'); await p.waitForTimeout(300); await p.click('#metaHow'); await p.waitForTimeout(300); ok('How to play says the mountain is lost', await p.evaluate(() => { const h = document.getElementById('howLost'); return !h.hidden && h.offsetParent !== null; }));   await p.click('#howReplay'); await p.waitForTimeout(1500); s = await st(); ok('Replay the intro still plays, as practice', s.lv === 'level-1' && s.mode === 'play', s);
  await p.evaluate(() => { __ui.openPause(); }); await p.waitForTimeout(300); await p.click('#quit'); await p.waitForTimeout(300); if (await p.isVisible('#quit').catch(() => false)) await p.click('#quit').catch(() => {}); await p.waitForTimeout(800); s = await st();
  ok('leaving it: the base again, with the practice card', s.open.base && s.open.card && /Practice over/.test(await p.evaluate(() => __test.meta.gear.card() || '')), [s, await p.evaluate(() => __test.meta.gear.card())]); await cards();
    ok('and nothing in the save changed', await bag() === b0, await bag());
  await boot(); ok('menu: Continue and Restart', (await p.textContent('#start')) === 'Continue' && await p.isVisible('#restartGame')); await p.click('#start'); await p.waitForTimeout(700); s = await st(); ok('Continue goes to the base', s.open.base && s.raid.stage === 'done', s);
  // a mission left over from the mountain can never be gone back to
  await p.evaluate(() => { __test.meta.save().raid = null; window.__campOnly = true; __test.meta.play('level-2'); }); await p.waitForTimeout(1500); await p.evaluate(() => { if (__G.drop) __G.drop.t = 99; __G.started = true; }); await p.waitForTimeout(6000);
  await p.evaluate(() => { __test.meta.save().raid = { stage: 'done', cp: 3, tries: 0, cut: true, cast: { ids: {}, names: {} } }; __test.meta.persist(); }); await boot(); await p.click('#start'); await p.waitForTimeout(700); s = await st(); ok('a leftover mission on the mountain: straight to the base', s.open.base && !s.ask, s);
  await boot(); await p.click('#restartGame'); await p.waitForTimeout(300); await p.click('#startOverYes'); await p.waitForTimeout(400); await p.click('#introSkip'); await p.waitForTimeout(700); await cards(); s = await st();
  ok('Restart: a whole new game, mountain open', s.open.map && !s.raid && await p.evaluate(() => __test.meta.status()[0].open && Object.values(__test.meta.save().levels).every(l => !(l.saved || []).length)), s);
  // 6. Ansel never brought home
  await older({ missing: ['l1-sci'] }); await boot(); await p.click('#start'); await p.waitForTimeout(500); await cards(); await p.evaluate(() => __test.meta.openBase()); await p.waitForTimeout(6500); s = await st();
  ok('Ansel missing: camp, no raid, and a card says why', s.open.base && !s.raid && s.open.card, [s, await p.evaluate(() => __test.meta.gear.card())]); await cards();
  await p.evaluate(() => { __test.meta.fake(d => ({ levelId: d.id, outcome: 'escaped', method: 'helicopter', time: 60, saved: ['sci'], taken: [], people: [] })); __test.meta.play('level-1'); }); await p.waitForTimeout(900); await p.evaluate(() => __test.meta.fake(null)); await cards(); await p.click('#mResultMap'); await p.waitForTimeout(1500);
  if (!(await st()).open.reunion) await p.waitForTimeout(5000); if ((await st()).open.reunion) { await p.click('#mReunionOk'); await p.waitForTimeout(4500); } await scene(); s = await st(); ok('bring Ansel home: the raid', s.cine, s);
  // 7. a reunion due on the same visit comes first
  const kid = await p.evaluate(() => { for (const l of __test.LEVELS) for (const q of l.people) if (q.with || q.relative || q.family) return [l.id, q.id, q.type]; return null; });
  const rel = await p.evaluate(() => { const all = __test.LEVELS.flatMap(l => l.people.map(q => ({ ...q, lv: l.id }))); const c = all.filter(q => q.type === 'child')[0]; return c ? { id: c.id, lv: c.lv, type: c.type } : null; });
  await older({ missing: [rel.id] }); await boot(); await p.evaluate(rel => { __test.meta.fake(d => ({ levelId: d.id, outcome: 'escaped', method: 'helicopter', time: 60, saved: [rel.type], taken: [], people: [] })); __test.meta.play(rel.lv); }, rel); await p.waitForTimeout(900); await p.evaluate(() => __test.meta.fake(null)); await cards(); await p.click('#mResultMap'); await p.waitForTimeout(700); s = await st();
  ok('a reunion due with the raid: the card first, no cutscene behind it', s.open.reunion && !s.cine && !s.raid, [s, rel, kid]);
  for (let i = 0; i < 3 && (await st()).open.reunion; i++) { await p.click('#mReunionOk'); await p.waitForTimeout(400); } await p.waitForTimeout(4500); await scene(); s = await st(); ok('then the raid', s.cine && !s.open.reunion, s);
  // 8. some people never rescued: how the base speaks of them
  await older({ missing: ['l2-driver', 'l3-medic'].filter(Boolean) }); const gone = await p.evaluate(() => { const s = __test.meta.save(), ids = __test.LEVELS.flatMap(l => l.people.map(q => q.id)); const m = ids.filter(i => /^l[34]-/.test(i)).slice(0, 2); for (const k in s.levels) { s.levels[k].saved = s.levels[k].saved.filter(i => !m.includes(i)); s.levels[k].taken = []; } s.raid = { stage: 'done', cp: 3, tries: 0, cut: true, cast: __test.raid.meta.cast() }; __test.meta.persist(); __test.meta.openBase(); return m; }); await p.waitForTimeout(1500);   const txt = await p.evaluate(() => document.querySelector('.camp:not([hidden]) .campCount').textContent); ok('never rescued: counted as still on the mountain', /still on the mountain/.test(txt), txt);
  await p.evaluate(id => __test.camp.tap('person', { id }), gone[0]); await p.waitForTimeout(600); const card = await p.evaluate(() => (document.querySelector('.deskWhoCard') || {}).textContent); ok('and their card does not suggest going back', /Still on the mountain/.test(card) && !/go back|Look on/i.test(card), card);   const words = await p.evaluate(() => { const out = []; for (const id of ['lab', 'workshop']) { __test.camp.close(); __test.camp.close(); __test.camp.tap(id); out.push(document.querySelector('[data-panel]').textContent); } return out.join(' '); }); ok('lab and workshop send nobody back up', !/still out there somewhere|Find the field notes|Bring back|the more chests/i.test(words), words.slice(0, 600));
  ok('no page errors', !errs.length, errs.slice(0, 4)); console.log(pass + ' of ' + n + ' passed'); await b.close();
})();
