// Branches of the first play: death and retry, the pad fight failing, nobody to fly, Skip, Replay, returning saves, migration, moved layouts.
const { open } = require('./lib.cjs');
const size = process.argv[2] || '390x780', pre = process.argv[3] || 'sc390';
const only = process.argv[4], WALK = !!process.env.WALK;      // WALK=1: the same on foot, as it was (`?walk`)
const openIt = open; const start = (s, o) => openIt(s, { ...o, query: WALK ? '?walk' : '' });
// landed: on foot there is a card; on the snowmobile a line on the screen and no stop
const landed = async T => { if (WALK) { const m = await T.waitMsg(/parachuted/, 8000); await T.ok(); return !!m; } return !!(await T.waitHint(/Drag .*walk/, 8000)); };
const intro = async (T) => { await T.load(); await T.p.click('#start'); await landed(T); await T.ev(() => { __G.started = true; }); };
const monster = async (T) => { await T.ev(() => __test.tut.bring()); await T.waitMsg(/BE QUIET/, 8000); await T.ok(); await T.p.waitForTimeout(600); await T.p.touchscreen.tap(T.W / 2, T.H * 0.3); await T.p.waitForTimeout(300); };
// (level 1 cannot be lost until somebody is back, sled/ease.js: that is switched off for it)
const die = async (T) => { await T.ev(() => { __G.level = { ...__G.level, ease: null }; }); for (let i = 0; i < 8; i++) { await T.ev(() => { if (__G.mode === 'play') { __G.safe = 0; __test.grab(); } }); await T.p.waitForTimeout(150); if (await T.msg()) await T.ok(); } const t0 = Date.now(); while (Date.now() - t0 < 15000 && !(await T.ev(() => __test.meta.open().result))) { if (await T.msg()) await T.ok(); await T.p.waitForTimeout(200); } };
// everyone (but `lost`) is at the helicopter with you: on foot, walked up to it; on the snowmobile, the last of them ridden in
const atPad = (T, lost) => T.ev(([walk, lost]) => {
  __test.addPeople(); const G = __G; G.tut.seen.rescue = 1; G.tut.seen.back = 1; G.tut.padShown = true; if (lost) { G.lost.push(lost); G.party = G.party.filter(f => f.role.id !== lost); }
  if (walk) { G.player.x = G.pad.x; G.player.y = G.pad.y + 20; return; }
  const s = G.sled; G.garage.open = true; G.garage.k = 1; G.garage.t = 2; s.locked = false; s.on = true; s.told.pick = 1; s.x = G.player.x = G.pad.x; s.y = G.player.y = G.pad.y + 330; s.a = -Math.PI / 2; G.scenery = G.scenery.filter(q => Math.hypot(q.x - s.x, q.y - s.y) > 400);
  G.party.forEach((f, i) => { if (i) { f.safe = true; f.home = { x: G.pad.x + 60, y: G.pad.y + 60 }; f.x = f.home.x; f.y = f.home.y; } else f.aboard = true; });
  __test.setMove(() => (G.party.some(f => !f.safe && !f.atJob && !f.solo) && s.on ? [0, -1, 0.6] : null));
}, [WALK, lost]);
const S = {};

S.death = async () => {
  const T = await start(size, { prefix: pre + '-death' }); const { p } = T;
  await intro(T); await monster(T);
  await die(T);
  let r = await T.ev(() => ({ open: __test.meta.open(), title: (document.getElementById('mResultTitle') || {}).textContent, btn: (document.getElementById('mResultMap') || {}).textContent, tut: __test.meta.save().tut }));
  T.check('death mid-intro: the normal result screen', r.open.result && r.title === 'The leviathan got you' && r.btn === 'Map', r);
  T.check('steps seen are saved, intro not done', r.tut.done === false && r.tut.seen.land && r.tut.seen.monster && r.tut.seen.tools && !r.tut.seen.noise, r.tut);
  await T.shot('result');
  await p.click('#mResultAgain'); await p.waitForTimeout(3500);
  r = await T.ev(() => ({ mode: __G.mode, tut: !!__G.tut, msg: __test.message(), beasts: __G.beasts.length, log: __test.messages().filter(m => /parachuted|BE QUIET/.test(m)).length + (__G.tut && __G.tut.seen.land && !/parachuted/.test(__test.messages().join()) ? 1 : 0), arrows: __test.trackerArrows().map(a => [a.id, a.pulse]), hint: __test.tut.hint() }));
  T.check('Try again: level 1 again, intro on, steps already seen not repeated', r.mode === 'play' && r.tut && !r.msg && r.log === 2 && !/lost out/i.test(r.hint || ''), r);
  T.check('the monster is there from the start now; still only the nearest tracker', r.beasts === 1 && r.arrows.filter(a => !String(a[0]).startsWith('beast')).length === 1 && (WALK || r.arrows.some(a => a[0] === 'garage')), r);
  // the unseen lessons still come: bring it close
  await T.ev(() => { const G = __G, b = G.beasts[0], q = G.player; G.started = true; G.time = 20; b.x = q.x; b.y = q.y - 170; b.hist = []; b.rest = 0; b.state = 'hunt'; b.react = 0; __test.setMove(() => [0, 1, 1]); });
  T.check('the noisemaker lesson still comes on the retry', await T.waitHold('noise', 10000));
  await T.tapEl('throw');
  // reload half way: Continue goes straight back in
  await p.reload(); await p.waitForTimeout(700); await p.click('#warnOk'); await p.waitForTimeout(250);
  T.check('after a reload the menu says Continue', await T.ev(() => document.getElementById('start').textContent === 'Continue'));
  await p.click('#start'); await p.waitForTimeout(400);
  T.check('the mission in progress is offered', await T.ev(() => __ui.menuPanel() === 'resumeAsk'));
  await p.click('#resumeYes'); await p.waitForTimeout(400);
  r = await T.ev(() => ({ mode: __G.mode, tut: !!__G.tut, open: __test.meta.open(), seen: __G.tut && __G.tut.seen }));
  T.check('Continue before getting out of level 1 drops back into the intro', r.mode === 'play' && r.tut && !r.open.map && r.seen.noise === 1, r);
  // Skip the intro
  await p.waitForTimeout(3600); if (await T.msg()) await T.ok();
  await p.click('#pauseBtn'); await p.waitForTimeout(200);
  T.check('pause menu offers Skip the intro', await T.ev(() => !document.getElementById('skipIntro').hidden)); await T.shot('pause');
  await p.click('#skipIntro'); await p.waitForTimeout(400);
  r = await T.ev(() => ({ tut: __G.tut, ui: __ui.uiOpen(), kit: document.getElementById('kit').hidden, arrows: __test.trackerArrows().filter(a => !String(a.id).startsWith('beast')).length, done: __test.meta.save().tut.done, beasts: __G.beasts.length }));
  T.check('Skip: intro off, everything showing, saved as done', r.tut === null && !r.ui && !r.kit && r.arrows === (WALK ? 5 : 1) && r.done === true && r.beasts >= 1, r);
  await T.ev(() => { __G.started = true; }); await p.waitForTimeout(300);
  T.check('radio button back after Skip', await T.ev(() => !document.getElementById('radio').hidden));
  await p.click('#pauseBtn'); await p.waitForTimeout(200);
  T.check('no Skip button once it is off', await T.ev(() => document.getElementById('skipIntro').hidden));
  await T.end();
};

S.padfail = async () => {
  const T = await start(size, { prefix: pre + '-padfail' }); const { p } = T;
  await intro(T); await monster(T); await T.monstersAway();
  await atPad(T);
  let m = await T.waitMsg(WALK ? /is fixing it/ : /is fixing the helicopter/, 8000); T.check('fight begins', !!m); await T.ok();
  await T.ev(() => { __G.hp = 5; __G.safe = 0; __test.grab(); });
  await die(T);
  T.check('died in the last fight', await T.ev(() => __test.meta.open().result && __test.meta.save().tut.seen.fightBegun === 1 && !__test.meta.save().tut.seen.radio));
  await p.click('#mResultAgain');
  m = await T.waitMsg(WALK ? /RADIO button/ : /Tap RADIO/, 10000);
  const h = await T.ev(() => ({ lit: __test.tut.lit(), radio: !document.getElementById('radio').hidden, t: __G.time }));
  T.check('next try: the radio is explained on landing, its button lit', (WALK ? /went badly last time/ : /Need another way out\?/).test(m || '') && h.radio && h.lit.join() === 'radio', { m, h });
  await T.shot('radio-again'); await T.ok();
  // and it works: call it
  await T.ev(() => { __G.started = true; }); await p.waitForTimeout(300);
  await T.tapEl('radio'); await p.waitForTimeout(300);
  T.check('the Radio button asks, as usual', (WALK ? /Radio for pickup\?/ : /Call a helicopter\?/).test((await T.msg()) || ''));
  await T.end();
};

S.grounded = async () => {
  const T = await start(size, { prefix: pre + '-grounded' }); const { p } = T;
  await intro(T); await monster(T);
    await T.monstersAway();
  await atPad(T, 'pilot');
  const m = await T.waitMsg(WALK ? /RADIO button/ : /Tap RADIO/, 8000);
  const h = await T.ev(() => ({ lit: __test.tut.lit(), radio: !document.getElementById('radio').hidden }));
  T.check('pilot taken: the helicopter can\'t be used, the radio is explained', (WALK ? /The pilot has been taken, and nobody else can fly the helicopter/ : /The pilot has been taken\. Nobody else can fly\./).test(m || '') && h.radio && h.lit.join() === 'radio', { m, h });
  await T.shot('grounded'); await T.ok();
  await T.end();
};

S.replay = async () => {
  // a game in progress (made by this build), then Replay the intro from Settings
  const T = await start(size, { prefix: pre + '-replay' }); const { p } = T;
  await T.load();
  await T.ev(() => { const s = __test.meta.save(); s.played = true; s.met = ['leviathan']; s.tut = { done: true, seen: {} }; s.levels['level-1'] = { saved: ['l1-sci', 'l1-mech'], taken: ['l1-medic'], tries: 2, escapes: 1, bestTime: 200 }; s.stock.boosts = 7; s.parts.scrap = 5; __test.meta.persist(); __ui.paintMenu(); });
  const snap = () => T.ev(() => { const s = __test.meta.save(), lv = {}; for (const k in s.levels) if (s.levels[k].tries || s.levels[k].saved.length || s.levels[k].taken.length) lv[k] = s.levels[k]; return JSON.stringify({ ...s, levels: lv, tut: 0, at: 0 }); });
  const before = await snap();
  T.check('menu says Continue', await T.ev(() => document.getElementById('start').textContent === 'Continue'));
  await p.click('#start'); await p.waitForTimeout(400);
  T.check('a returning player goes to the map, no intro', await T.ev(() => __test.meta.open().map && !__G.tut));
  await T.ev(() => { __test.meta.play('level-1'); }); await p.waitForTimeout(600);
  let r = await T.ev(() => ({ tut: __G.tut, roles: __G.roles.length, belt: __G.belt, escape: __G.escape.id }));
  T.check('their level 1 is the normal replay (no intro, people saved are away, vehicle gone)', r.tut === null && r.roles === 2 && r.belt.length === 2 && r.escape === 'gone', r);
  await T.ev(() => __test.meta.openMap()); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(700); await p.click('#warnOk'); await p.waitForTimeout(250);
  await p.click('#settingsLink'); await p.waitForTimeout(200);
  T.check('Settings has Replay the intro', await T.ev(() => !document.getElementById('introSet').hidden)); await T.shot('settings');
  await p.click('#replayIntro'); await p.waitForTimeout(500);
  r = await T.ev(() => ({ mode: __G.mode, tut: __G.tut && { practice: __G.tut.practice, seen: Object.keys(__G.tut.seen).length }, roles: __G.roles.length, belt: __G.belt, escape: __G.escape.id, ui: __ui.uiOpen() }));
  T.check('Replay: the intro again as practice, all four out there, helicopter back', r.mode === 'play' && r.tut && r.tut.practice && r.roles === 4 && r.belt.join() === 'noise' && r.escape === 'helicopter' && !r.ui, r);
  T.check('the landing is explained again', await landed(T));
  await T.ev(() => { __G.started = true; }); await p.waitForTimeout(200);
  await T.ev(() => { __G.lures -= 2; __G.boosts -= 1; });
  await p.click('#pauseBtn'); await p.waitForTimeout(200); await p.click('#quit'); await p.waitForTimeout(500);
  r = await T.ev(() => ({ open: __test.meta.open(), card: __test.meta.gear.card(), tut: __test.meta.save().tut }));
  T.check('leaving it: back on the map with a card saying nothing changed', r.open.map && /Practice over/.test(r.card || '') && r.tut.done === true && !r.tut.practice, r);
  await T.shot('practice-over'); await T.ev(() => __test.meta.gear.okCard());
  { const after = await snap(); const A = JSON.parse(before), B = JSON.parse(after); T.check('the saved game is untouched', after === before, Object.keys(B).filter(k => JSON.stringify(A[k]) !== JSON.stringify(B[k])).map(k => k + ': ' + JSON.stringify(A[k]) + ' -> ' + JSON.stringify(B[k]))); }
  // How to play > Replay the intro
  await p.reload(); await p.waitForTimeout(700); await p.click('#warnOk'); await p.waitForTimeout(250);
  await p.click('#howLink'); await p.waitForTimeout(200);
  await T.ev(() => { const t = document.getElementById('howText'); t.scrollTop = 0; }); await T.shot('how');
  await p.click('#howReplay'); await p.waitForTimeout(500);
  T.check('How to play > Replay the intro starts it too', await T.ev(() => __G.mode === 'play' && !!__G.tut && __G.tut.practice && __ui.menuPanel() === null));
  await T.end();
};

S.migrate = async () => {
  // saves as the live build writes them (version 3, no `tut`)
  const base = { v: 3, levels: {}, stock: { boosts: 10, lures: 10, sticks: 0, kits: 3 }, devices: { heat: 2 }, known: ['noise', 'heat'], belt: ['noise', 'heat'], parts: { elec: 0, engine: 0, scrap: 0 }, pages: [], met: [], up: {}, camp: { pages: 0, known: ['noise', 'heat'], people: '0/0' }, reunions: [], seen: {}, settings: {}, at: null, played: false };
  const cases = [
    ['never pressed Start', { ...base }, false],
    ['pressed Start, nothing banked', { ...base, played: true, at: 'level-1', met: ['leviathan'] }, true],
    ['level 1 done', { ...base, played: true, at: 'level-1', met: ['leviathan'], levels: { 'level-1': { saved: ['l1-sci', 'l1-mech', 'l1-pilot', 'l1-medic'], taken: [], tries: 1, escapes: 1, bestTime: 180, page: true } }, pages: [{ level: 'level-1', about: 'tracker', n: 0 }], parts: { elec: 5, engine: 8, scrap: 9 } }, true],
    ['a version 2 save', { v: 2, levels: { 'level-1': { saved: ['l1-sci'], taken: ['l1-medic'], tries: 3, escapes: 1, bestTime: 0 } }, stock: { boosts: 4, lures: 6, sticks: 1 }, reunions: [], seen: {}, settings: {}, at: 'level-1', played: true }, true]
  ];
  for (const [name, sv, done] of cases) {
    const T = await start(size, { prefix: pre + '-mig', save: { saga: sv, stick: 'fixed' } }); const { p } = T;
    await T.load();
    const r = await T.ev(() => ({ tut: __test.meta.save().tut, start: document.getElementById('start').textContent, levels: JSON.stringify(__test.meta.save().levels), stock: __test.meta.save().stock }));
    T.check(`migration, ${name}: intro ${done ? 'counted as had' : 'still to come'}`, r.tut && r.tut.done === done && r.levels === JSON.stringify(sv.levels) && r.stock.boosts === sv.stock.boosts && r.stock.lures === sv.stock.lures, r);
    await p.click('#start'); await p.waitForTimeout(500);
    const o = await T.ev(() => ({ open: __test.meta.open(), mode: __G.mode, tut: !!__G.tut }));
    T.check(`  ...and Start / Continue goes ${done ? 'to the map' : 'into the intro'}`, done ? o.open.map && !o.tut : o.mode === 'play' && o.tut, o);
    await T.end();
  }
};

S.layout = async () => {
  // a moved layout and the floating joystick: the lit buttons and the words still line up
  const T = await start(size, { prefix: pre + '-layout', save: { stick: 'float', stickChosen: true, hud: { tall: { boost: { x: 0.2, y: 0.55, s: 1.3 }, throw: { x: 0.5, y: 0.3, s: 0.8, a: 0.4 } }, wide: {} } } }); const { p, W, H } = T;
  await intro(T);
  T.check('floating joystick: the hint says so', (WALK ? /Touch and drag anywhere/ : /Drag anywhere/).test(await T.ev(() => __test.tut.hint() || '')));
  await T.shot('hint-float');
  await T.ev(() => __test.tut.bring()); await T.waitMsg(/BE QUIET/, 8000); await T.ok(); await p.waitForTimeout(600);
  let r = await T.ev(() => { const b = id => { const q = document.getElementById(id).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); }; const c = document.getElementById('tutCoach').getBoundingClientRect(); const cs = getComputedStyle(document.getElementById('throw')); return { boost: b('boost'), thr: b('throw'), coach: [c.left, c.top, c.right, c.bottom].map(Math.round), op: cs.filter + '|' + cs.opacity, z: cs.zIndex }; });
  const inside = q => q[0] >= 0 && q[1] >= 0 && q[2] <= W && q[3] <= H, over = (a, b) => !(a[0] > b[2] || a[2] < b[0] || a[1] > b[3] || a[3] < b[1]);
  if (!WALK) T.check('on the snowmobile there is no lesson about two tools: the card closes and play goes on', await T.ev(() => __test.tut.hold() === null && __G.tut.seen.tools === 1));
  if (WALK) T.check('moved buttons: lit where the player put them, at full strength, words on the screen', inside(r.coach) && r.z === '105' && /none/.test(r.op) && r.boost[0] < W * 0.4, r);
  if (WALK) T.check('the words do not cover a lit button', !over(r.coach, r.boost) && !over(r.coach, r.thr), r);
  await T.shot('tools-moved');
  await p.touchscreen.tap(W - 20, H - 20); await p.waitForTimeout(300);
  await T.ev(() => { const G = __G, b = G.beasts[0], q = G.player; G.time = 20; G.safe = 0; b.x = q.x; b.y = q.y - 170; b.hist = []; b.rest = 0; b.state = 'hunt'; b.react = 0; __test.setMove(() => [0, 1, 1]); });
  T.check('noise hold with the moved button', await T.waitHold('noise', 10000));
  r = await T.ev(() => { const b = id => { const q = document.getElementById(id).getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); }; const c = document.getElementById('tutCoach').getBoundingClientRect(); return { thr: b('throw'), coach: [c.left, c.top, c.right, c.bottom].map(Math.round) }; });
  T.check('words on screen, clear of the button', inside(r.coach) && !over(r.coach, r.thr), r);
  await T.shot('noise-moved');
  // the Skip link lets you out without the button
  console.log('   skip:', JSON.stringify(await T.ev(() => { const s = document.getElementById('tutSkip'), r = s.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { r: [r.x, r.y, r.width, r.height], hidden: s.hidden, top: e && (e.id || e.tagName), hold: __test.tut.hold() }; })));
  await p.click('#tutSkip', { timeout: 5000 }); await p.waitForTimeout(200);
  T.check('Skip on the hold carries on without using one', await T.ev(() => __test.tut.hold() === null && __G.lures >= 5 && __G.tut.seen.noise === 1));
  if (!WALK) { T.check('and none about the boost', await T.ev(() => { const G = __G, b = G.beasts[0], q = G.player; G.tut.noiseAt = -99; G.safe = 0; G.lure = null; b.x = q.x; b.y = q.y - 170; b.hist = []; b.rest = 0; b.state = 'hunt'; b.react = 0; return true; }) && !(await T.waitHold('boost', 2500))); await T.end(); return; }
  // keyboard: the boost lesson with F
  await T.ev(() => { const G = __G, b = G.beasts[0], q = G.player; G.tut.noiseAt = -99; G.safe = 0; G.lure = null; b.x = q.x; b.y = q.y - 170; b.hist = []; b.rest = 0; b.state = 'hunt'; b.react = 0; });
  T.check('boost hold', await T.waitHold('boost', 10000));
  await p.keyboard.press('Space'); await p.waitForTimeout(100);
  T.check('Space (the noisemaker key) does nothing', await T.ev(() => __test.tut.hold() === 'boost'));
  await p.keyboard.press('f'); await p.waitForTimeout(200);
  T.check('F uses the boost and play goes on', await T.ev(() => __test.tut.hold() === null && __G.boost > 0));
  await T.end();
};

S.restart = async () => {
  // the menu's Restart, and Settings > Wipe save, both lead back to the first play
  const T = await start(size, { prefix: pre + '-restart' }); const { p } = T;
  await T.load();
  await T.ev(() => { const s = __test.meta.save(); s.played = true; s.met = ['leviathan']; s.tut = { done: true, seen: {} }; s.levels['level-1'] = { saved: ['l1-sci', 'l1-mech', 'l1-pilot', 'l1-medic'], taken: [], tries: 1, escapes: 1, bestTime: 200 }; __test.meta.persist(); __ui.paintMenu(); });
  await p.click('#restartGame'); await p.waitForTimeout(200); await p.click('#startOverYes'); await p.waitForTimeout(300); await p.click('#introPlay'); await p.waitForTimeout(500);
  let r = await T.ev(() => ({ mode: __G.mode, tut: !!__G.tut, practice: __G.tut && __G.tut.practice, roles: __G.roles.length, open: __test.meta.open(), lv: Object.keys(__test.meta.save().levels).length }));
  T.check('menu Restart: save wiped, straight into the first play (not practice)', r.mode === 'play' && r.tut && !r.practice && r.roles === 4 && !r.open.briefing && !r.open.map, r);
  T.check('the landing is explained', await landed(T));
  // pause > Restart mission keeps the intro going; Quit to map then the level from the map does too
  await T.ev(() => { __G.started = true; }); await p.waitForTimeout(200);
  await p.click('#pauseBtn'); await p.waitForTimeout(200); await p.click('#restart'); await p.waitForTimeout(3600);
  r = await T.ev(() => ({ mode: __G.mode, tut: !!__G.tut, msg: __test.message(), land: __G.tut && __G.tut.seen.land }));
  T.check('pause > Restart mission: the intro goes on, the landing card is not repeated', r.mode === 'play' && r.tut && !r.msg && r.land === 1 && !(await T.hint() || '').includes('lost out'), r);
  await T.ev(() => { __G.started = true; }); await p.waitForTimeout(200);
  await p.click('#pauseBtn'); await p.waitForTimeout(200); await p.click('#quit'); await p.waitForTimeout(500);
  T.check('pause > Quit to map: the map', await T.ev(() => __test.meta.open().map));
  await T.ev(() => { __test.meta.openBriefing('level-1'); }); await p.waitForTimeout(400); await p.click('#mBriefStart'); await p.waitForTimeout(500);
  T.check('level 1 from the map is still the first play until you get out of it', await T.ev(() => __G.mode === 'play' && !!__G.tut && __G.belt.join() === 'noise'));
  await T.end();
};

(async () => { for (const k of Object.keys(S)) { if (only && !only.split(',').includes(k)) continue; console.log('--- ' + k); try { await S[k](); } catch (e) { console.log('FAIL scenario threw: ' + e.message.split('\n')[0]); } } })();
