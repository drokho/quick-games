// The first play ON THE SNOWMOBILE (level 1 as it is now), through the real screens, from an empty save to the camp and the start
// of level 2: every card's words, what is on the screen with it, and what each step does. The riding is steered by the script
// over cleared snow; the crashes, the chase and whole missions played by a rider are in ../ferry-check.cjs and ../ferry-levels.cjs.
const { open } = require('./lib.cjs');
const size = process.argv[2] || '390x780', prefix = process.argv[3] || 'ride';
(async () => {
  const T = await open(size, { prefix }); const { p, W, H } = T;
  const box = () => T.ev(() => { const r = document.querySelector('.msgCard').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
  const clear = (a, c) => !(a.x > c.left && a.x < c.right && a.y > c.top && a.y < c.bottom);
  // walk, or steer the machine, to a place and stop there
  const go = (x, y, near = 12) => p.evaluate(([x, y, near]) => { window.__goal = { x, y }; __test.setMove(() => { const g = window.__goal, s = __G.sled, q = __G.player; if (!g || s.fall) return null; const dx = g.x - q.x, dy = g.y - q.y, d = Math.hypot(dx, dy) || 1; if (d < near) return null; return [dx / d, dy / d, s.on ? Math.min(1, Math.max(0.25, d / 330)) : 1]; }); }, [x, y, near]);
  const till = (f, ms = 15000) => p.waitForFunction(f, null, { timeout: ms, polling: 50 }).then(() => true, () => false);
  const calm = () => T.ev(() => { const G = __G; G.warm = 100; for (const m of G.beasts) { m.x = 60; m.y = 90; m.hist = []; m.trail = []; m.state = 'wander'; m.rest = 60; m.wp = null; m.hunting = false; } });
  const toSled = async () => { await T.ev(() => { __test.setMove(() => { const s = __G.sled, q = __G.player; if (s.on || s.fall) return null; const dx = s.x - q.x, dy = s.y - q.y, d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d, 1]; }); }); return till(() => __G.sled.on); };
  await T.load();
  T.check('menu shows Start only', await T.ev(() => document.getElementById('start').textContent === 'Start' && document.getElementById('restartGame').hidden));
  await p.click('#start'); await p.waitForTimeout(300);
  const o = await T.ev(() => ({ ...__test.meta.open(), mode: __G.mode, tut: !!__G.tut, drop: !!__G.drop }));
  T.check('Start drops straight into the mission (no map, briefing or camp)', o.mode === 'play' && o.tut && !o.map && !o.briefing && !o.base && o.drop, o);
  T.check('four people, one of them (Ansel) in a cocoon, three in buildings', await T.ev(() => __G.roles.length === 4 && __G.cocoons.length === 1 && __G.cocoons[0].role.id === 'sci' && __G.huts.filter(h => h.role).length === 3));
  // 1. landing, and the garage
  let m = await T.waitMsg(/parachuted/, 8000);
  T.check('landing card, word for word', m === "You have parachuted onto a mountainside to rescue 4 members of a drilling company's research team.\n\nThe company says there is a snowmobile in the garage close by. Follow the flashing sign to it, and go quietly: something out here hunts by sound.", m);
  await p.waitForTimeout(300); let ar = await T.arrows();
  T.check('only the garage sign, pulsing', ar.length === 1 && ar[0].id === 'garage' && ar[0].pulse, ar);
  T.check('game stopped while the card is up, and the card is clear of the sign', (await T.frozen()) && clear(ar[0], await box()), [ar, await box()]);
  T.check('no monster yet; Heal, Radio and a second device hidden; no Get on button', await T.ev(() => { const h = i => document.getElementById(i).hidden; return __G.beasts.length === 0 && h('kit') && h('radio') && h('dev2') && h('sledBtn') && !h('boost') && !h('throw'); }));
  await T.shot('01-land'); await T.ok();
  T.check('walk hint', /Follow the flashing sign/.test(await T.ev(() => __test.tut.hint() || '')) && await T.ev(() => !document.getElementById('tutHint').hidden));
  const g = await T.ev(() => ({ x: __G.garage.x, y: __G.garage.y }));
  await go(g.x, g.y + 26);
  m = await T.waitMsg(/BE QUIET/, 20000);
  T.check('monster card, word for word', m === "BE QUIET! That is the leviathan. The leviathan can't see, but it can feel every loud step.\n\nKeep your thumb close to where you touched and you creep. Creeping is slow, and silent.", m);
  const mon = await T.ev(() => { const G = __G, b = G.beasts[0], s = __test.onScreen(b.x, b.y); return { n: G.beasts.length, d: Math.hypot(b.x - G.player.x, b.y - G.player.y), sx: s[0], sy: s[1], spot: !!__test.tut.spot() }; });
  T.check('the monster is on the screen, ringed, at a safe distance, game stopped', mon.n === 1 && mon.sx > 20 && mon.sx < W - 20 && mon.sy > 100 && mon.sy < H - 90 && mon.d > 120 && mon.spot && await T.frozen(), mon);
  await T.shot('02-monster'); await T.ok();
  T.check('creep hint', /creep/i.test(await T.ev(() => __test.tut.hint() || '')));
  await calm(); await go(g.x, g.y + 26);
  m = await T.waitMsg(/^The snowmobile!/, 20000);
  T.check('garage card, word for word', m === "The snowmobile! Walk up to it to get on.\n\nPush the way you want to go, and further to go faster. It takes time to turn, so look ahead in the headlight.\n\nThe engine is LOUD. The leviathan will come, but flat out on open snow you are faster than it is.\n\nFollow the flashing sign to the first person. Stop by the door to get off.", m);
  T.check('the garage is open, the machine ringed', await T.ev(() => __G.garage.open && !__G.sled.locked && !!__test.tut.spot())); await T.shot('03-garage'); await T.ok();
  T.check('walk up to it and you are on', await toSled());
  // 2. the first person
  const first = await T.ev(() => { __G.scenery.length = 0; const G = __G, t = G.tut.first; return { id: t.role.id, x: t.x, y: t.y }; });
  await p.waitForTimeout(400); ar = await T.arrows();
  T.check('now only the first person\'s sign, pulsing', ar.length === 1 && ar[0].id === 'who-' + first.id && ar[0].pulse, ar);
  T.check('it is the person nearest the garage', await T.ev(() => { const G = __G; return G.huts.filter(h => h.role).sort((a, b) => Math.hypot(a.x - G.garage.x, a.y - G.garage.y) - Math.hypot(b.x - G.garage.x, b.y - G.garage.y))[0].role.id === G.tut.first.role.id; }));
  T.check('riding shows Get off', await T.ev(() => !document.getElementById('sledBtn').hidden && /Get off/.test(document.getElementById('sledBtn').textContent)));
  await T.ev(([x, y]) => { const s = __G.sled, q = __G.player; s.x = q.x = x; s.y = q.y = y; s.v = s.vx = s.vy = 0; }, [first.x + 40, first.y + 620]);
  await calm(); await go(first.x, first.y + 70, 26);
  T.check('stopping by the door gets you off', await till(() => !__G.sled.on, 20000));
  await calm(); await go(first.x, first.y + 52, 4); await till(() => Math.hypot(__goal.x - __G.player.x, __goal.y - __G.player.y) < 6, 5000); await go(first.x, first.y + 14, 4);
  m = await T.waitMsg(/Well done/, 15000);
  T.check('first rescue card, word for word', /^Well done! You found (Rosa|Mara|Tomas), the (mechanic|pilot|medic)\.\n\nThe snowmobile takes ONE passenger\. Walk back to it and \1 gets on behind you\.\n\nThen follow the yellow sign to the helicopter\. With two of you the snowmobile is slower and heavier\.$/.test(m || ''), m);
  await T.shot('04-rescue'); await T.ok(); await calm(); await go(first.x, first.y + 80, 6); await p.waitForTimeout(900);
  T.check('back to the machine, and they get on behind you', await toSled() && await till(() => { const f = __G.party.find(f => !f.safe); return f && f.aboard; }, 9000));
  ar = await T.arrows(); T.check('the way back has its yellow sign', ar.some(a => a.id === 'home'), ar);
  // 3. the noisemaker, the first time it gets close
  await T.ev(() => { const G = __G, b = G.beasts[0], s = G.sled; s.from = 0; window.__goal = null; G.safe = 0; b.x = s.x + 170; b.y = s.y + 170; b.a = -2.36; b.hist = []; b.rest = 0; b.daze = 0; b.tired = 0; b.state = 'hunt'; b.react = 0; });
  const pad = await T.ev(() => ({ x: __G.pad.x, y: __G.pad.y }));
  const held = await T.waitHold('noise', 9000), h = await T.ev(() => ({ lit: __test.tut.lit(), coach: __test.tut.coach() }));
  T.check('noisemaker lesson when it gets close, in the ride\'s own words', held && h.lit.join() === 'throw' && /Throw a noisemaker! The leviathan goes for the rattle, and leaves you alone for a few seconds\./.test(h.coach) && await T.frozen(), h);
  T.check('Boost is under the dimmed screen, Throw is on top', (await T.topAt('boost')) === 'tutDim' && (await T.topAt('throw')) === 'throw'); await T.shot('05-noise');
  const l0 = await T.ev(() => __G.lures); await T.tapEl('throw');
  T.check('the Throw button restarts play and throws one', await T.ev(l => __test.tut.hold() === null && __G.lures === l - 1, l0));
  // 4. bringing them in
  await T.ev(([x, y]) => { const s = __G.sled, q = __G.player; s.x = q.x = x; s.y = q.y = y; s.v = s.vx = s.vy = 0; s.on = true; s.fall = null; const f = __G.party.find(f => !f.safe); f.aboard = true; f.fall = null; f.seized = false; __G.seize = null; }, [pad.x, pad.y + 560]);
  await calm(); await go(pad.x, pad.y, 10);
  m = await T.waitMsg(/is safe at the helicopter/, 15000);
  T.check('brought in: they are safe, and what they do for you', /^(\w+) is safe at the helicopter\. Everyone you bring back waits here, and nothing can reach them\.\n\n.+\n\n1 back, 3 still out there: .+\.$/s.test(m || ''), m);
  await T.shot('06-home'); await T.ok(); ar = await T.arrows();
  T.check('now everyone still out there has a sign, one with the cocoon badge', ar.filter(a => String(a.id).startsWith('who-')).length === 3 && (await T.ev(() => __test.trackerArrows().filter(a => a.cocoon).map(a => a.id))).join() === 'who-sci', ar);
  T.check('their slot is lit', (await T.ev(() => document.querySelectorAll('#party i.on').length)) === 1);
  await T.ev(() => { window.__goal = null; }); await calm();
  m = await T.waitMsg(/size and position/, 20000);
  T.check('controls card, once things are quiet', m === 'You can change the size and position of the buttons at any time, and swap to a joystick that stays in one place.\n\nPress the pause button at the top of the screen, then Settings.' && (await T.ev(() => __test.tut.lit())).join() === 'pauseBtn', m); await T.shot('07-controls'); await T.ok();
  // 5. hurt, cold, indoors
  await T.ev(() => { const G = __G, b = G.beasts[0]; b.x = G.player.x + 30; b.y = G.player.y + 200; G.safe = 0; __test.grab(); });
  m = await T.waitMsg(/You're hurt/, 9000); T.check('caught while riding alone: thrown, then the Heal button with its card', !!m && await T.ev(() => !document.getElementById('kit').hidden && __test.tut.lit().join() === 'kit' && __G.sled.crashes > 0), m); await T.ok(); await calm();
  await T.ev(() => { __G.warm = 40; }); m = await T.waitMsg(/getting cold/, 9000); T.check('cold card', !!m); await T.ok(); await calm();
  const hut = await T.ev(() => { const h = __G.huts.find(h => !h.role); return { x: h.x, y: h.y }; });
  await till(() => !__G.sled.fall, 5000); await T.ev(([x, y]) => { const G = __G, s = G.sled, q = G.player; s.on = false; s.x = x + 130; s.y = y + 150; s.v = s.vx = s.vy = 0; q.x = x; q.y = y + 120; G.path = [{ x: q.x, y: q.y }]; }, [hut.x, hut.y]);
  await go(hut.x, hut.y + 58, 4); await p.waitForTimeout(1000); await go(hut.x, hut.y + 18, 4); m = await T.waitMsg(/indoors/, 12000); T.check('indoors card in a supply building', !!m, m); await T.ok();
  // 6. the cocoon
  const c = await T.ev(() => ({ x: __G.cocoons[0].x, y: __G.cocoons[0].y }));
  await T.ev(([x, y]) => { const G = __G, s = G.sled, q = G.player; s.on = false; s.x = x + 60; s.y = y + 300; q.x = x; q.y = y + 230; G.path = [{ x: q.x, y: q.y }]; G.inside = null; G.scenery.length = 0; G.huts = G.huts.filter(h => h.role || Math.hypot(h.x - x, h.y - y) > 400); G.shake = 0; }, [c.x, c.y]); await calm(); await p.waitForTimeout(500);
  await go(c.x, c.y + 4, 4); m = await T.waitMsg(/Someone is alive in there/, 15000);
  T.check('cocoon card, word for word', m === "Someone is alive in there. The leviathans don't eat people. They wrap them up and keep them.\n\nThat is Ansel, the scientist. Stand on the cocoon and keep still, 15 seconds in all, to break it open. It is loud, cold work.", m);
  const lay = await T.ev(() => { const c = __G.cocoons[0], s = __test.onScreen(c.x, c.y); return { x: s[0], y: s[1] - 30, spot: !!__test.tut.spot() }; });
  T.check('the cocoon is on the screen, ringed, and the card does not cover it', lay.spot && lay.x > 10 && lay.x < W - 10 && clear(lay, await box()), [lay, await box()]); await T.shot('08-cocoon'); await T.ok();
  await T.ev(() => { __G.cocoons[0].t = 13.5; }); const t0 = Date.now(); m = null; while (Date.now() - t0 < 15000 && !m) { await calm(); await p.waitForTimeout(150); const q = await T.msg(); if (q && /out of the cocoon/.test(q)) m = q; else if (q) await T.ok(); }
  T.check('broken out: Ansel, with his line', /^Ansel is out of the cocoon\.\n\n"I can still hear them\."/.test(m || ''), m); await T.ok();
  // 7. the last ones in: everyone is back, the repair, the radio
  await T.ev(() => { const G = __G; G.party.filter(f => f.role.id === 'sci').forEach(f => { f.safe = true; f.home = { x: G.pad.x + 60, y: G.pad.y + 60 }; f.x = f.home.x; f.y = f.home.y; }); const left = G.roles.map(r => r.id).filter(id => !G.party.some(f => f.role.id === id)); __test.addPeople(left); G.party.filter(f => left.includes(f.role.id)).forEach((f, i) => { if (i) { f.safe = true; f.home = { x: G.pad.x - 60, y: G.pad.y + 60 }; f.x = f.home.x; f.y = f.home.y; } else f.aboard = true; }); const s = G.sled; s.on = true; s.fall = null; s.x = G.player.x = G.pad.x; s.y = G.player.y = G.pad.y + 520; s.a = -Math.PI / 2; s.v = s.vx = s.vy = 0; G.hp = 100; });
  await calm(); await go(pad.x, pad.y, 10); m = await T.waitMsg(/Everyone is back!/, 15000);
  T.check('everyone-back card', /^Everyone is back! Now get them out\./.test(m || ''), m); await T.ok();
  m = await T.waitMsg(/won't start, so/, 12000);
  T.check('the repair card, word for word', /^The helicopter won't start, so Rosa the mechanic is fixing it\. That takes \d+ seconds of work, and the work is LOUD: the leviathans come for the helicopter\.\n\nWhile a leviathan is inside the dashed ring the work stops\. Get on the snowmobile and ride past: the engine draws the leviathan after you\. A noisemaker works too\.\n\nWhen the repair bar at the top is full, get back to the helicopter\.$/.test(m || ''), m); await T.shot('09-fix'); await T.ok();
  T.check('radio still hidden', await T.ev(() => document.getElementById('radio').hidden));
  await T.ev(() => { __G.hp = 35; }); m = await T.waitMsg(/rescue helicopter comes/, 9000);
  T.check('going badly: the radio is explained, its button lit', /comes to the helicopter 60 seconds later/.test(m || '') && await T.ev(() => !document.getElementById('radio').hidden && __test.tut.lit().join() === 'radio'), m); await T.shot('10-radio'); await T.ok();
  // 8. out, and home
  await calm(); await T.ev(() => { __G.hp = 100; __G.fix.done = __G.fix.total - 0.6; }); await go(pad.x, pad.y + 40, 10);
  const t1 = Date.now(); while (Date.now() - t1 < 40000 && !(await T.ev(() => __test.meta.open().result))) { if (await T.msg()) await T.ok(); await calm().catch(() => {}); await p.waitForTimeout(250); }
  const res = await T.ev(() => ({ open: __test.meta.open(), title: (document.getElementById('mResultTitle') || {}).textContent, btn: (document.getElementById('mResultMap') || {}).textContent, tut: __test.meta.save().tut, lv: __test.meta.save().levels['level-1'] }));
  T.check('result screen, then "To camp"', res.open.result && res.btn === 'To camp' && /got out/i.test(res.title), res);
  T.check('intro marked done, four people banked, Ansel out of a cocoon', res.tut.done === true && res.lv.saved.length === 4 && (res.lv.heard || []).join() === 'l1-sci', res.lv); await T.shot('11-result');
  await p.click('#mResultMap'); await p.waitForTimeout(600); for (let i = 0; i < 4 && await T.ev(() => __test.meta.open().card); i++) { await T.ev(() => __test.meta.gear.okCard()); await p.waitForTimeout(200); }
  T.check('camp opens, and someone has something to say', await T.ev(() => __test.meta.open().base && !!document.getElementById('mCampSay'))); await T.shot('12-camp');
  await p.click('#mBaseBack'); await p.waitForTimeout(400); T.check('camp → map', await T.ev(() => __test.meta.open().map));
  await T.ev(() => __test.meta.openBriefing('level-2')); await p.waitForTimeout(400); T.check('level 2 has its briefing and belt picker', await T.ev(() => __test.meta.open().briefing && !!document.getElementById('mBelt')));
  await p.click('#mBriefStart'); await p.waitForTimeout(500); const n2 = await T.ev(() => ({ tut: __G.tut, belt: __G.belt, mode: __G.mode, sled: !!__G.sled, start: __G.garage && __G.garage.kind }));
  T.check('level 2 is a normal mission, on the snowmobile', n2.tut === null && n2.belt.length === 2 && n2.mode === 'play' && n2.sled, n2);
  T.check('the controls card was shown once', (await T.ev(() => window.__ctl)) === 1);
  await T.end();
})();
