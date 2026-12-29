// CHANGING YOUR BELT: the tip at camp (once, when you own something you are not carrying), the picker's words, the way to it from
// both briefings, and How to play. Against a dev server:   URL=http://localhost:4270/ SIZE=390x780 node test/meta/belt.cjs    (SHOTS=folder keeps pictures)
const { chromium } = require('playwright'); const U = process.env.URL || 'http://localhost:4270/', SIZE = (process.env.SIZE || '390x780').split('x').map(Number);
(async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, hasTouch: true, deviceScaleFactor: process.env.SHOTS ? 2 : 1 })).newPage(), errs = []; let pass = 0, n = 0;
  p.on('pageerror', e => errs.push(e.message));
  const ok = (t, v, x) => { n++; if (v) pass++; console.log((v ? 'PASS ' : 'FAIL ') + t + (v ? '' : '  ' + JSON.stringify(x))); };
  const shot = async s => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${SIZE.join('x')}-${s}.png` }); };
  const boot = async () => { await p.goto(U); await p.waitForFunction(() => window.__test && window.__test.meta); await p.waitForTimeout(500); if (await p.isVisible('#warnOk')) await p.click('#warnOk'); await p.waitForTimeout(200); };
  // a save with the first `k` levels done and everyone home; `o` is laid over it
  const make = async (k, o = {}) => { await boot(); await p.evaluate(() => localStorage.clear()); await boot(); await p.evaluate(([k, o]) => { const M = __test.meta, L = __test.LEVELS; M.wipe(); const s = M.save(); s.played = true; s.tut = { done: true, seen: {} };
    L.slice(0, k).forEach(l => { s.levels[l.id] = { saved: l.people.map(q => q.id), taken: [], heard: [], tries: 1, escapes: 1 }; }); s.said = L.slice(0, k).map(l => l.id); Object.assign(s, o); if (o.sweep) { s.known.push('sweep'); s.devices.sweep = 2; s.belt = ['noise', 'sweep']; } M.persist(); }, [k, o]); await p.waitForTimeout(300); };
  const base = () => p.evaluate(() => __test.meta.openBase()), tip = () => p.evaluate(() => { const e = document.getElementById('mBeltTip'); return e ? e.innerText : null; });
  const waitTip = ms => p.waitForSelector('#mBeltTip', { timeout: ms }).then(tip, () => null);
  const lit = () => p.evaluate(() => [...document.querySelectorAll('.campBelt.tip .campSlot.dev')].length);

  // --- when it comes ---
  await make(3); await base(); await p.waitForTimeout(2200); ok('two kinds, both on the belt: nothing is said', !(await tip()));
  await make(3); // level 4, as played: the scientist builds the third kind after it, and the day's line comes first
  await p.evaluate(() => { __test.meta.fake(d => ({ levelId: d.id, outcome: 'escaped', method: 'helicopter', time: 60, saved: ['mech', 'pilot'], taken: [], people: [] })); __test.meta.play('level-4'); }); await p.waitForTimeout(900);
  const card = await p.evaluate(() => __test.meta.gear.card()); ok('the new device\u2019s card says what came off', /Trail sweeper/.test(card || '') && /heat pack came off to make room\. You can swap them\./.test(card || ''), card); await shot('card');
  for (let i = 0; i < 4 && await p.isVisible('#mCardOk'); i++) { await p.click('#mCardOk'); await p.waitForTimeout(250); }
  await p.evaluate(() => __test.meta.fake(null)); await p.click('#mResultMap'); await p.waitForTimeout(1000); if (await p.isVisible('#mReunionOk')) await p.click('#mReunionOk'); await p.waitForSelector('#mCampSay', { timeout: 6000 }).catch(() => {});
  await p.waitForTimeout(2000); ok('while someone is speaking: not yet', await p.isVisible('#mCampSay') && !(await tip())); await p.click('#mCampSay');
  const t = await waitTip(4000); ok('then the tip: ' + t, t === 'You have a device you\u2019re not carrying. Tap your belt to swap.', t); ok('the belt\u2019s two places are lit', await lit() === 2); await p.waitForTimeout(500); await shot('tip');
  const g = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), T = r('#mBeltTip'), S = r('.campBelt.tip .campSlot.dev'); return { t: [T.left, T.right, T.top, T.bottom], s: [S.left, S.right, S.top], w: innerWidth, top: document.elementFromPoint(S.left + S.width / 2, S.top + S.height / 2).closest('.campSlot') !== null }; });
  ok('it sits just over the belt, covers none of it, and is on the screen', g.t[3] <= g.s[2] && g.s[2] - g.t[3] < 40 && g.t[0] >= 0 && g.t[1] <= g.w && g.top, g);
  await p.waitForTimeout(6000); ok('it stays', !!(await tip()));
  await p.click('.campSlot.dev'); await p.waitForTimeout(300); ok('tapping the belt opens it and ends the tip', await p.evaluate(() => __test.camp.panel()) === 'belt' && !(await tip()) && await lit() === 0);

  // --- the picker ---
  const say = () => p.textContent('.deskBeltSay'), on = () => p.evaluate(() => __test.meta.gear.belt());
  ok('the picker says what to do', await p.textContent('.deskAsk') === 'Tap a device to put it on your belt. You can carry 2.'); await p.waitForTimeout(300); await shot('picker');
  ok('what is on says so, and how to take it off', await p.evaluate(() => [...document.querySelectorAll('.deskDev')].every(d => /On/.test(d.querySelector('.deskTick span').textContent) === d.classList.contains('on') && /take off/.test(d.querySelector('.deskTick').textContent) === d.classList.contains('on'))));
  await p.click('.deskDev[data-id=heat]'); ok('full: what came off is said, and what went on: ' + await say(), await say() === 'Trail sweeper is off. Heat pack is on.' && (await on()).join() === 'noise,heat', [await say(), await on()]); await shot('swapped');
  await p.click('.deskDev[data-id=heat]'); ok('tapping again takes it off: ' + await say(), await say() === 'Heat pack is off.' && (await on()).join() === 'noise');
  await p.click('.deskSlot.empty'); ok('an empty place says what to do: ' + await say(), await say() === 'Tap a device below to put it here.');
  await p.click('.deskDev[data-id=sweep]'); ok('room for it: only what went on is said', await say() === 'Trail sweeper is on.' && (await on()).join() === 'noise,sweep');
  await p.click('.deskDev[data-id=noise]'); ok('the noisemaker comes off when you take it off yourself', await say() === 'Noisemaker is off.' && (await on()).join() === 'sweep');
  await p.click('.deskDev[data-id=heat]'); await p.click('.deskDev[data-id=noise]'); ok('full, without it: the oldest makes room for it: ' + await say(), await say() === 'Trail sweeper is off. Noisemaker is on.' && (await on()).join() === 'noise,heat', [await say(), await on()]);
  await p.click('.deskSlot[data-slot="0"]'); ok('a place on the belt takes off too', /is off\.$/.test(await say()) && (await on()).length === 1); await p.click('.deskDev:not(.on)');
  ok('the belt stays in sight when the list is scrolled', await p.evaluate(() => { const B = document.querySelector('.deskBody'); B.scrollTop = B.scrollHeight; const r = document.querySelector('.deskBelt').getBoundingClientRect(), b = B.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom; }));
  ok('nothing runs off the side', await p.evaluate(() => { const d = document.querySelector('.deskBody'); return d.scrollWidth <= d.clientWidth + 1; }));
  await p.click('.deskClose'); await p.evaluate(() => __test.meta.openMap()); await base(); await p.waitForTimeout(2500); ok('never again', !(await tip()));

  // --- the other ways to it ---
  const jump = async (name, open) => { await open(); await p.waitForTimeout(500); for (let i = 0; i < 3 && await p.isVisible('#mCardOk'); i++) { await p.click('#mCardOk'); await p.waitForTimeout(250); }
    const seen = await p.evaluate(() => { const e = document.getElementById('mBeltJump'); if (!e) return null; const r = e.getBoundingClientRect(), B = document.querySelector('.deskBody').getBoundingClientRect(); return { text: e.innerText, inView: r.top >= B.top && r.bottom <= B.bottom }; }); await shot(name.replace(/ /g, '-'));
    ok(`${name}: the belt is named at the top, without scrolling: ${seen && seen.text.replace(/\n/g, ' ')}`, seen && seen.inView && /On your belt: /.test(seen.text) && /Change/.test(seen.text), seen);
    await p.click('#mBeltJump'); await p.waitForTimeout(300); ok(`${name}: a tap goes to it`, await p.evaluate(() => { const r = document.querySelector('.deskAsk').getBoundingClientRect(), B = document.querySelector('.deskBody').getBoundingClientRect(); return r.top >= B.top - 1 && r.bottom <= B.bottom; })); await shot(name.replace(/ /g, '-') + '-belt');
    await p.click('.deskDev:not(.on)'); const now = await p.evaluate(() => [document.getElementById('mBeltJump').innerText, __test.meta.gear.belt().map(id => __test.DEVICES[id].name).join(', ')]); ok(`${name}: the line at the top keeps up`, now[0].includes(now[1]), now); };
  await jump('briefing', () => p.evaluate(() => __test.meta.openBriefing('level-5')));
  await make(2); await p.evaluate(() => __test.meta.openBriefing('level-3')); await p.waitForTimeout(400); ok('briefing with nothing to choose: no extra line', !(await p.$('#mBeltJump')));

  // --- once, and only when it has not been worked out already ---
  await make(4, { sweep: 1 }); await base(); await waitTip(4000); await p.waitForTimeout(300); await p.evaluate(() => __test.meta.openMap()); await base(); ok('left at once: it comes again', !!(await waitTip(4000)));
  await p.waitForTimeout(3000); await p.evaluate(() => __test.meta.openMap()); await p.waitForTimeout(300); ok('gone on leaving', !(await tip())); await base(); await p.waitForTimeout(2500); ok('read, then left: not again', !(await tip()));
  await make(4, { sweep: 1 }); await base(); await waitTip(4000); await p.click('#mBeltTip'); await p.waitForTimeout(200); ok('the line itself opens the belt', await p.evaluate(() => __test.camp.panel()) === 'belt');
  await make(4, { sweep: 1 }); await p.evaluate(() => { __test.meta.save().belt = ['sweep', 'heat']; }); await base(); await p.waitForTimeout(2500); ok('an older save whose belt was changed: nothing', !(await tip()));
  await make(4, { sweep: 1 }); await p.evaluate(() => __test.meta.openBriefing('level-5')); await p.waitForTimeout(400); while (await p.isVisible('#mCardOk')) { await p.click('#mCardOk'); await p.waitForTimeout(250); } await p.click('.deskDev:not(.on)'); await p.click('.deskDev:not(.on)'); await base(); await p.waitForTimeout(2500); ok('changed on a briefing first: nothing', !(await tip()));
  await make(4, { sweep: 1 }); await p.evaluate(() => { __test.meta.save().devices.heat = 0; }); await base(); await p.waitForTimeout(2500); ok('none left of the kind that is off: nothing', !(await tip()));
  await make(4, { sweep: 1 }); await p.evaluate(() => { __test.meta.openBase(); __test.camp.tap('board'); }); await p.waitForTimeout(2000); ok('a panel is open: it waits', !(await tip())); await p.evaluate(() => __test.camp.close()); ok('and comes when it is closed', !!(await waitTip(4000)));

  // --- the base, after the raid, and the supply run's desk ---
  await make(5, { sweep: 1 }); await p.evaluate(() => { __test.meta.save().raid = { stage: 'done', cp: 3, tries: 0, cut: true, cast: __test.raid.meta.cast(), lost: ['mech', 'pilot', 'medic'] }; }); await base(); ok('an older save at the base gets it once', !!(await waitTip(5000))); await p.waitForTimeout(400); await shot('base');
  await jump('supply run', () => p.click('.campSpot[data-id=sled], [data-spot=sled]').catch(() => p.evaluate(() => __test.camp.tap('sled'))));
 // --- How to play ---
  const how = () => p.evaluate(() => { document.querySelector('.metaMenuBtn') && __test.metaMenu.open(); document.getElementById('metaHow').click(); const t = document.getElementById('howText'), r = { text: t.innerText, wide: t.scrollWidth <= t.clientWidth + 1 }; return r; });
  const H = await how(); await p.waitForTimeout(300); await shot('how-base'); ok('How to play at the base: the supply runs, and nothing off the side', /supply runs/i.test(H.text) && /The mountain is lost/.test(H.text) && H.wide);
  ok('nothing left of the walking game', !/in line|back of the line|flare|300 ?m|seize|follow behind/i.test(H.text)); ok('no word of the raid', !/raid|giant/i.test(H.text));
  await make(1); await p.evaluate(() => __test.meta.openBase()); const N = await how(); ok('new to the mountain: no other monster is named, and no base', !/tracker|lurker|supply runs|mountain is lost/i.test(N.text) && /Not everything out here/.test(N.text), N.text.slice(-300)); const words = N.text.split(/\s+/).length; ok('short: ' + words + ' words', words < 450);
  for (const [i, top] of [0, 0.5, 1].entries()) { await p.evaluate(k => { const t = document.getElementById('howText'); t.scrollTop = k * (t.scrollHeight - t.clientHeight); }, top); await p.waitForTimeout(150); await shot('how-' + (i + 1)); }
  await make(5); await p.evaluate(() => { __test.meta.save().met = ['leviathan', 'tracker', 'lurker']; __campOnly = true; __test.meta.openBase(); }); const M = await how(); ok('met: both are named', /Tracker:/.test(M.text) && /Lurker:/.test(M.text) && !/Not everything out here/.test(M.text));
  ok('How to play says where', /Tap your belt at camp, or before a level, to change it\./.test(await p.evaluate(() => document.getElementById('how') ? document.getElementById('how').textContent : document.body.textContent)));
  ok('no page errors', !errs.length, errs.slice(0, 3)); console.log(`${pass} of ${n} passed`); await b.close(); process.exit(pass === n ? 0 : 1);
})();
