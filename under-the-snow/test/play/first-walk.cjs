// The first play ON FOOT, as it was before the snowmobile (`?walk`): through the real screens, from an empty save. No new game is
// played this way, but a mission saved before the change is picked up on foot, with these same lessons (see old-saves.cjs).
const { open } = require('./lib.cjs');
const size = process.argv[2] || '390x780', prefix = process.argv[3] || 'f390';
(async () => {
  const T = await open(size, { prefix, query: '?walk', dsf: +(process.env.DSF || 1) }); const { p, W, H } = T;
  await T.load();
  T.check('menu shows Start only', await T.ev(() => document.getElementById('start').textContent === 'Start' && document.getElementById('restartGame').hidden));
  await T.shot('00-menu');
  await p.click('#start'); await p.waitForTimeout(300);
  const o = await T.ev(() => ({ ...__test.meta.open(), mode: __G.mode, tut: !!__G.tut, drop: !!__G.drop }));
  T.check('Start drops straight into the mission (no map, briefing or camp)', o.mode === 'play' && o.tut && !o.map && !o.briefing && !o.base && o.drop, o);
  T.check('four people to rescue', await T.ev(() => __G.roles.length === 4));
  // 1. landing
  let m = await T.waitMsg(/parachuted/, 8000);
  T.check('landing card, the owner\'s words', m === 'You have parachuted onto a mountainside to rescue 4 stranded members of a research team. They have lost contact with base camp, but you have a tracker that shows where they are. Go find them, but be careful.', m);
  await p.waitForTimeout(300);
  let ar = await T.ev(() => __test.trackerArrows().map(a => ({ id: a.id, pulse: a.pulse, x: a.x, y: a.y })));
  T.check('only the nearest person\'s arrow, pulsing', ar.length === 1 && ar[0].pulse && ['mech', 'pilot', 'medic'].includes(ar[0].id), ar);
  T.check('one of the four starts in a cocoon (the scientist), the other three in buildings', await T.ev(() => __G.cocoons.length === 1 && __G.cocoons[0].role.id === 'sci' && __G.cocoons[0].start && __G.huts.filter(h => h.role).length === 3));
  T.check('it is the nearest person', await T.ev(() => { const G = __G, p = G.player, hs = G.huts.filter(h => h.role).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)); return hs[0].role.id === __test.trackerArrows()[0].id; }));
  T.check('game stopped while the card is up', await T.frozen());
  const card = await T.ev(() => { const r = document.querySelector('.msgCard').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
  T.check('card does not cover the arrow', !(ar[0].x > card.left && ar[0].x < card.right && ar[0].y > card.top && ar[0].y < card.bottom), { card, ar: ar[0] });
  T.check('no monster yet, Heal / Radio / second device hidden', await T.ev(() => __G.beasts.length === 0 && document.getElementById('kit').hidden && document.getElementById('radio').hidden && document.getElementById('dev2').hidden && !document.getElementById('boost').hidden && !document.getElementById('throw').hidden));
  await T.shot('01-land');
  await T.ok();
  T.check('walk hint by the joystick', /Follow the flashing arrow/.test(await T.ev(() => __test.tut.hint() || '')) && await T.ev(() => !document.getElementById('tutHint').hidden));
  await T.shot('02-hint');
  // 2. the monster
  const first = await T.ev(() => ({ x: __G.tut.first.x, y: __G.tut.first.y }));
  await T.walkTo(first.x, first.y + 30);
  m = await T.waitMsg(/BE QUIET/, 20000);
  T.check('monster card, the owner\'s words', m === "BE QUIET! The research team is being hunted by a monster that can't see but can hunt through vibrations. They call it the leviathan. You have two tools to help you stay alive.", m);
  const mon = await T.ev(() => { const G = __G, b = G.beasts[0], s = __test.onScreen(b.x, b.y); return { n: G.beasts.length, d: Math.hypot(b.x - G.player.x, b.y - G.player.y), sx: s[0], sy: s[1], state: b.state, walked: G.tut.walked, toFirst: Math.hypot(G.player.x - G.tut.first.x, G.player.y - G.tut.first.y), spot: __test.tut.spot() }; });
  T.check('the monster is on the screen, ringed, at a safe distance', mon.n === 1 && mon.sx > 20 && mon.sx < W - 20 && mon.sy > 110 && mon.sy < H - 100 && mon.d > 120 && !!mon.spot, mon);
  T.check('well before the first person', mon.toFirst > 400, mon.toFirst);
  T.check('hint gone, game stopped', await T.frozen());
  await T.shot('03-monster');
  await T.ok();
  // the two tools
  let h = await T.ev(() => ({ hold: __test.tut.hold(), lit: __test.tut.lit(), coach: __test.tut.coach() }));
  T.check('then the Boost and Noisemaker buttons are lit', h.hold === 'tools' && h.lit.includes('boost') && h.lit.includes('throw') && /SPEED BOOST/.test(h.coach) && /NOISEMAKER/.test(h.coach), h);
  T.check('game stopped during it', await T.frozen());
  await T.shot('04-tools');
  await p.touchscreen.tap(W / 2, H * 0.3); await p.waitForTimeout(200);
  T.check('a tap carries on', await T.ev(() => __test.tut.hold() === null && __G.boosts >= 5 && __G.lures >= 5));
  T.check('creep hint', /creep/i.test(await T.ev(() => __test.tut.hint() || '')));
  await T.shot('05-creep-hint');
  // 3. the monster gets close: noisemaker
  let natural = await T.waitHold('noise', 25000);
  if (!natural) { await T.ev(() => { const G = __G, b = G.beasts[0], p = G.player; b.x = p.x - p.fx * 175; b.y = p.y - p.fy * 175; b.hist = []; b.rest = 0; b.state = 'hunt'; b.react = 0; }); await T.waitHold('noise', 8000); }
  h = await T.ev(() => ({ hold: __test.tut.hold(), lit: __test.tut.lit(), coach: __test.tut.coach(), near: Math.min(...__G.beasts.map(b => Math.hypot(b.x - __G.player.x, b.y - __G.player.y))), found: __G.party.length }));
  T.check('noisemaker lesson when it gets close' + (natural ? ' (came by itself)' : ' (monster moved by the test)'), h.hold === 'noise' && h.lit.join() === 'throw' && /Throw a noisemaker to divert the leviathan's attention away from your footsteps!/.test(h.coach), h);
  T.check('game stopped', await T.frozen());
  await T.shot('06-noise');
  T.check('Boost is under the dimmed screen, Throw is on top', (await T.topAt('boost')) === 'tutDim' && (await T.topAt('throw')) === 'throw', [await T.topAt('boost'), await T.topAt('throw')]);
  await T.tapEl('boost'); await p.touchscreen.tap(W / 2, H / 2); await p.keyboard.press('f'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
  T.check('nothing else restarts play', await T.ev(() => __test.tut.hold() === 'noise' && __G.boost === 0 && !__ui.uiOpen()));
  const l0 = await T.ev(() => __G.lures);
  await T.tapEl('throw');
  T.check('the Throw button restarts play and throws one', await T.ev(l => __test.tut.hold() === null && __G.lures === l - 1 && (!!__G.shot || !!__G.lure), l0));
  await p.waitForTimeout(900);
  T.check('the monster goes for the noise', await T.ev(() => !!__G.lure && __G.beasts.some(b => b.state === 'listen' || b.dazed)), await T.ev(() => __G.beasts.map(b => b.state)));
  await T.shot('07-after-noise');
  // 4. next time: the boost (keep walking in the open, away from the huts)
  { const q = await T.ev(() => ({ x: __G.player.x, y: __G.player.y })); await T.walkTo(q.x < 2200 ? q.x + 1700 : q.x - 1700, q.y - 150); }
  natural = await T.waitHold('boost', 22000);
  if (!natural) { await T.ev(() => { const G = __G, b = G.beasts[0], p = G.player; G.lure = null; G.safe = 0; b.x = p.x - p.fx * 175; b.y = p.y - p.fy * 175; b.hist = []; b.rest = 0; b.state = 'hunt'; b.react = 0; b.dazed = false; G.tut.noiseAt = -99; }); await T.waitHold('boost', 8000); }
  h = await T.ev(() => ({ hold: __test.tut.hold(), lit: __test.tut.lit(), coach: __test.tut.coach(), found: __G.party.length }));
  T.check('boost lesson the next time it gets close' + (natural ? ' (came by itself)' : ' (monster moved by the test)'), h.hold === 'boost' && h.lit.join() === 'boost' && /speed boost/i.test(h.coach), h);
  await T.shot('08-boost');
  await T.tapEl('throw'); await p.waitForTimeout(100);
  T.check('Throw does nothing now', await T.ev(() => __test.tut.hold() === 'boost'));
  await T.tapEl('boost');
  T.check('the Boost button restarts play, boosted', await T.ev(() => __test.tut.hold() === null && __G.boost > 0));
  // the controls card: once, after the last button lesson
  await T.monstersAway();
  m = await T.waitMsg(/size and position/, 15000);
  T.check('controls card after the boost lesson', m === 'You can change the size and position of the buttons at any time, and swap to a joystick that stays in one place.\n\nPress the pause button at the top of the screen, then Settings.', m);
  await p.waitForTimeout(300);
  T.check('the pause button is lit while it shows', (await T.ev(() => __test.tut.lit())).join() === 'pauseBtn', await T.ev(() => __test.tut.lit()));
  T.check('the card is clear of the pause button', await T.ev(() => { const c = document.querySelector('.msgCard').getBoundingClientRect(), b = document.getElementById('pauseBtn').getBoundingClientRect(); return c.top >= b.bottom || c.bottom <= b.top; }));
  await T.shot('08b-controls'); await T.ok();
  // 5. first rescue
  await T.monstersAway(); await T.place(first.x, first.y + 130); await T.walkTo(first.x, first.y + 30);
  m = await T.waitMsg(/Well done/, 20000);
  T.check('first rescue card: congratulates, take them with you, their skill, rescue the rest', /^Well done! You found \w+, the \w+\./.test(m || '') && /Take them with you/.test(m) && /does for you/.test(m) && /rescue everyone else/.test(m), m);
  await p.waitForTimeout(300);
  ar = await T.ev(() => __test.trackerArrows().filter(a => a.id !== 'beast').map(a => ({ id: a.id, pulse: a.pulse })));
  T.check('the other three trackers are showing, pulsing; no helicopter arrow yet', ar.length === 3 && ar.every(a => a.pulse) && !ar.some(a => a.id === 'pad'), ar);
  T.check('one of them has the cocoon badge', (await T.ev(() => __test.trackerArrows().filter(a => a.cocoon).map(a => a.id))).join() === 'sci');
  await T.shot('09-rescue');
  await T.ok(); await T.shot('10-after-rescue');
  // hurt: the Heal button
  await T.stop();
  await T.ev(() => { const G = __G, b = G.beasts[0]; b.x = G.player.x + 30; b.y = G.player.y + 200; G.safe = 0; __test.grab(); });
  m = await T.waitMsg(/You're hurt/, 8000);
  h = await T.ev(() => ({ lit: __test.tut.lit(), kit: !document.getElementById('kit').hidden, cls: document.getElementById('msg').className }));
  T.check('hurt: Heal button appears, lit, with its card', !!m && h.kit && h.lit.join() === 'kit', { m, h });
  await T.shot('11-heal'); await T.ok(); await T.monstersAway();
  // cold
  await T.ev(() => { __G.warm = 40; });
  m = await T.waitMsg(/getting cold/, 6000); T.check('cold card (now or already, while waiting for the controls card)', !!m || await T.ev(() => !!(__G.tut && __G.tut.seen.cold)), m); await T.shot('12-cold'); await T.ok();
  await T.ev(() => { __G.warm = 100; });
  // indoors (a supply building)
  const hut = await T.ev(() => { const G = __G, p = G.player, hs = G.huts.filter(h => !h.role && G.cocoons.every(c => Math.hypot(c.x - h.x, c.y - h.y) > 450)).sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y)); return { x: hs[0].x, y: hs[0].y }; });
  await T.place(hut.x, hut.y + 120); await T.walkTo(hut.x, hut.y + 22);
  m = await T.waitMsg(/indoors/, 10000); T.check('indoors card in a supply building', !!m, m); await T.shot('13-indoors'); await T.ok();
  await p.waitForTimeout(1500); if (await T.msg()) { console.log('   (card: ' + (await T.msg()).slice(0, 60) + ')'); await T.ok(); }
  // the other two in buildings
  for (let i = 0; i < 2; i++) {
    const nx = await T.ev(() => { const h = __G.huts.find(h => h.role && !h.found); return h ? { x: h.x, y: h.y, id: h.role.id } : null; });
    await T.monstersAway(); await T.ev(() => { __G.warm = 100; });
    await T.place(nx.x, nx.y + 120); await T.walkTo(nx.x, nx.y + 30);
    m = await T.waitMsg(/ found: /, 15000);
    T.check(`rescue ${i + 2}: the usual card`, !!m, m); if (i === 0) await T.shot('14-join'); await T.ok();
  }
  // the cocoon: its lesson, then 15 seconds of standing on it
  {
    const c = await T.ev(() => ({ x: __G.cocoons[0].x, y: __G.cocoons[0].y }));
    await T.monstersAway(); await T.ev(() => { __G.warm = 100; __G.shake = 0; });
    await T.place(c.x, c.y + 230); await T.walkTo(c.x, c.y + 4);
    m = await T.waitMsg(/Someone is alive in there/, 15000);
    T.check('cocoon card, first time near one', m === "Someone is alive in there. The leviathans don't eat people. They wrap them up and keep them.\n\nThat is Ansel, the scientist. Stand on the cocoon and keep still, 15 seconds in all, to break it open. It is loud, cold work.", m);
    await p.waitForTimeout(300);
    T.check('game stopped while the cocoon card is up, no screen shake', (await T.frozen()) && await T.ev(() => __G.shake <= 0));
    const lay = await T.ev(() => { const c = __G.cocoons[0], s = __test.onScreen(c.x, c.y), r = document.querySelector('.msgCard').getBoundingClientRect(), sp = __test.tut.spot(); return { sx: s[0], sy: s[1], top: r.top, bottom: r.bottom, left: r.left, right: r.right, spot: sp, d: Math.hypot(c.x - __G.player.x, c.y - __G.player.y) }; });
    T.check('the cocoon is on the screen, ringed, and the card does not cover it', lay.sx > 10 && lay.sx < W - 10 && lay.sy > 100 && lay.sy < H - 60 && !!lay.spot && !(lay.sy - 30 > lay.top && lay.sy - 30 < lay.bottom && lay.sx > lay.left && lay.sx < lay.right), lay);
    T.check('it comes up before you reach the cocoon', lay.d > 60 && lay.d < 125, lay.d);
    await T.shot('14b-cocoon-card'); await T.ok();
    T.check('the cocoon card is saved as seen', await T.ev(() => __test.meta.save().tut.seen.cocoon === 1));
    // on it: the ring fills a second at a time; step off and the progress stays
    let t0 = Date.now(); while (Date.now() - t0 < 12000 && (await T.ev(() => __G.cocoons[0].t)) < 5) { await T.ev(() => { __G.warm = 100; for (const b of __G.beasts) { b.x = 200; b.y = 300; b.state = 'wander'; b.rest = 30; b.hunting = false; } }); await p.waitForTimeout(150); if (await T.msg()) await T.ok(); }
    const mid = await T.ev(() => ({ t: __G.cocoons[0].t, work: __G.cocoon === __G.cocoons[0], dig: __G.digging }));
    T.check('standing still on it breaks it, and it is heard like digging', mid.t >= 5 && mid.work && mid.dig, mid);
    await T.shot('14c-cocoon-work');
    await T.walkTo(c.x + 70, c.y + 10); await p.waitForTimeout(900);
    const off = await T.ev(() => ({ t: __G.cocoons[0].t, work: !!__G.cocoon }));
    await p.waitForTimeout(500);
    T.check('step away and the cracks stay', !off.work && off.t >= 5 && (await T.ev(() => __G.cocoons[0].t)) === off.t, off);
    await T.walkTo(c.x, c.y + 4);
    t0 = Date.now(); m = null;
    while (Date.now() - t0 < 25000 && !m) { await T.ev(() => { __G.warm = 100; for (const b of __G.beasts) { b.x = 200; b.y = 300; b.state = 'wander'; b.rest = 30; b.hunting = false; } }); await p.waitForTimeout(150); const q = await T.msg(); if (q && /out of the cocoon/.test(q)) m = q; else if (q) await T.ok(); }
    T.check('broken out: Ansel joins, with his line and his skill', /^Scientist is out of the cocoon\.\n\n"I can still hear them\."\n\nYou can now see/.test(m || '') && await T.ev(() => __G.party.some(f => f.role.id === 'sci') && __G.freed.includes('sci')), m);
    await T.shot('14d-cocoon-free'); await T.ok();
  }
  // 6. everyone found: the helicopter
  await T.stop();
  m = await T.waitMsg(/You found everyone/, 8000);
  T.check('everyone-found card explains the helicopter', /helicopter is on its pad/.test(m || '') && /marked H/.test(m), m);
  await p.waitForTimeout(300);
  ar = await T.ev(() => __test.trackerArrows().map(a => ({ id: a.id, pulse: a.pulse })));
  T.check('the helicopter arrow is showing, pulsing', ar.some(a => a.id === 'pad' && a.pulse), ar);
  T.check('second monster held until now', await T.ev(() => __G.beasts.length === 2));
  await T.shot('15-everyone'); await T.ok();
  const pad = await T.ev(() => ({ x: __G.pad.x, y: __G.pad.y }));
  await T.monstersAway(); await T.ev(() => { __G.warm = 100; __G.hp = 100; });
  await T.place(pad.x, pad.y + 150); await p.waitForTimeout(300); await T.shot('16-pad-arrow');
  await T.walkTo(pad.x, pad.y + 20);
  m = await T.waitMsg(/is fixing it/, 12000);
  T.check('at the pad: fixing the helicopter and keeping the monsters away', /Rosa the mechanic is fixing it/.test(m || '') && /30 seconds/.test(m) && /dashed ring/.test(m) && /noisemaker/.test(m) && /repair bar/.test(m), m);
  await T.shot('17-fix'); await T.ok(); await T.stop();
  T.check('radio still hidden', await T.ev(() => document.getElementById('radio').hidden));
  // 7. it goes badly: the radio
  await T.ev(() => { __G.hp = 35; });
  m = await T.waitMsg(/RADIO button/, 8000);
  h = await T.ev(() => ({ lit: __test.tut.lit(), radio: !document.getElementById('radio').hidden }));
  T.check('fight going badly: the radio is explained, its button lit', /another way out/.test(m || '') && /60 seconds/.test(m) && h.radio && h.lit.join() === 'radio', { m, h });
  await T.shot('18-radio'); await T.ok();
  await p.waitForTimeout(400);
  T.check('radio button stays', await T.ev(() => !document.getElementById('radio').hidden));
  // finish the repair and fly out
  await T.monstersAway(); await T.ev(() => { __G.hp = 100; __G.warm = 100; __G.fix.done = __G.fix.total - 0.6; });
  await T.place(pad.x, pad.y + 110);
  m = await T.waitMsg(/Helicopter fixed/, 15000); T.check('repair done card', !!m); await T.ok();
  await T.walkTo(pad.x, pad.y + 10);
  const t0 = Date.now(); while (Date.now() - t0 < 25000 && !(await T.ev(() => __test.meta.open().result))) await p.waitForTimeout(200);
  const res = await T.ev(() => ({ open: __test.meta.open(), title: (document.getElementById('mResultTitle') || {}).textContent, btn: (document.getElementById('mResultMap') || {}).textContent, tut: __test.meta.save().tut, lv: __test.meta.save().levels['level-1'] }));
  T.check('result screen, then "To camp"', res.open.result && res.btn === 'To camp' && /got out/i.test(res.title), res);
  T.check('intro marked done, four people banked', res.tut.done === true && res.lv.saved.length === 4, res);
  T.check('Ansel is marked as brought home out of a cocoon', (res.lv.heard || []).join() === 'l1-sci', res.lv);
  await T.shot('19-result');
  await p.click('#mResultMap'); await p.waitForTimeout(600);
  // (a card may be up over the camp)
  for (let i = 0; i < 4 && await T.ev(() => __test.meta.open().card); i++) { await T.ev(() => __test.meta.gear.okCard()); await p.waitForTimeout(200); }
  T.check('camp opens after level 1', await T.ev(() => __test.meta.open().base && !__test.meta.open().map));
  await p.waitForTimeout(800); await T.shot('20-camp');
  // from there the normal game: map, briefing with the belt, a normal mission
  await p.click('#mBaseBack'); await p.waitForTimeout(400);
  T.check('camp → map', await T.ev(() => __test.meta.open().map));
  await T.ev(() => __test.meta.openBriefing('level-2')); await p.waitForTimeout(400);
  T.check('level 2 has its briefing and belt picker', await T.ev(() => __test.meta.open().briefing && !!document.getElementById('mBelt')));
  await p.click('#mBriefStart'); await p.waitForTimeout(500);
  const n2 = await T.ev(() => ({ tut: __G.tut, belt: __G.belt, kit: document.getElementById('kit').hidden, mode: __G.mode }));
  T.check('level 2 is a normal mission (no intro, full belt)', n2.tut === null && n2.belt.length === 2 && n2.mode === 'play', n2);
  T.check('the controls card was shown once and is saved as seen', (await T.ev(() => window.__ctl)) === 1 && await T.ev(() => __test.meta.save().tut.seen.controls === 1), await T.ev(() => [window.__ctl, __test.meta.save().tut.seen]));
  await T.end();
})();
