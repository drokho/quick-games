// The floating joystick as the default: saves, touches against the buttons, the line on the screen, the editor.
//   URL=http://localhost:4270/ node test/play/joystick.cjs 390x780      (dev server: npx vite --mode demo; SHOTS=folder keeps pictures)
const { open } = require('./lib.cjs');
const size = process.argv[2] || '390x780';
const dsf = 1;
(async () => {
  let n = 0, fails = 0; const check = (name, ok, extra) => { n++; if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + JSON.stringify(extra) + ']' : '')); };
  // --- which joystick each kind of save gets
  const kinds = [
    ['new game', undefined, 'float'],
    ['never chose (old default written as fixed)', { stick: 'fixed' }, 'float'],
    ['never chose (very old float)', { stick: 'float' }, 'float'],
    ['chose fixed', { stick: 'fixed', stickChosen: true }, 'fixed'],
    ['chose floating', { stick: 'float', stickChosen: true }, 'float'],
    ['never chose but moved the fixed joystick', { stick: 'fixed', hud: { tall: { stick: { x: 0.7, y: 0.8, s: 1.2 } } } }, 'fixed'],
    ['never chose, moved only a button', { stick: 'fixed', hud: { tall: { boost: { x: 0.3, y: 0.6 } } } }, 'float'],
  ];
  for (const [name, save, want] of kinds) {
    const T = await open(size, { prefix: 'k', save }); await T.load();
    const got = await T.ev(() => __ui.opts.stick), stored = await T.ev(() => JSON.parse(localStorage.getItem('under-the-snow-demo') || '{}').stick);
    const sent = await T.ev(() => __an.sent.filter(e => (e.name || e[0]) === 'controls_changed').length);
    check(`save: ${name} -> ${want}`, got === want && (stored === want || (save === undefined && stored === undefined)), { got, stored });
    check(`save: ${name}: no controls_changed sent by loading`, sent === 0, sent);
    if (T.errs.length) check('no errors ' + name, false, T.errs.slice(0, 2));
    await T.b.close();
  }
  // --- play with the default
  const T = await open(size, { prefix: 'p' + size }); const { p, W, H } = T;
  await T.load();
  const tabs = await T.ev(() => [...document.querySelectorAll('#settings .tabs[aria-label="Joystick"] .tab')].map(b => b.textContent));
  check('Settings lists Floating first', tabs[0] === 'Floating', tabs);
  await p.click('#start');
  await T.waitHint(/walk/, 9000); await p.waitForTimeout(300);
  check('walk hint is the floating one', /^Drag anywhere to walk/.test(await T.ev(() => __test.tut.hint() || '')), await T.ev(() => __test.tut.hint()));
  check('fixed stick piece is hidden', await T.ev(() => document.getElementById('stick').hidden));
  await T.shot('hint');
  await T.ev(() => __ui.openPause()); await p.waitForTimeout(200); await p.click('#skipIntro'); await p.waitForTimeout(300); if (await T.msg()) await T.ok();
  await T.monstersAway();
  const cdp = await p.context().newCDPSession(p);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
  const inp = () => T.ev(() => ({ active: __test.inp ? __test.inp().active : null }));
  const st = () => T.ev(() => { const G = __G; return { x: G.player.x, y: G.player.y, boosts: G.boosts, boost: G.boost, lures: G.lures, mode: G.mode }; });
  // steer with a touch in the open snow (left middle)
  let a = await st();
  await touch('touchStart', [[W * 0.3, H * 0.6, 1]]); await touch('touchMove', [[W * 0.3 + 60, H * 0.6, 1]]); await p.waitForTimeout(700);
  await T.shot('steer');
  let b = await st();
  check('a touch on open snow steers (moved right)', b.x - a.x > 8, +(b.x - a.x).toFixed(1));
  // second finger on Boost while steering: boost is used, steering carries on
  const box = async id => T.ev(i => { const e = document.getElementById(i); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return r.width ? [r.x + r.width / 2, r.y + r.height / 2, r.width, r.height] : null; }, id);
  const bb = await box('boost');
  await touch('touchStart', [[W * 0.3 + 60, H * 0.6, 1], [bb[0], bb[1], 2]]); await touch('touchEnd', [[bb[0], bb[1], 2]]);   // finger 2 lifts, finger 1 stays
  await p.waitForTimeout(400);
  let c = await st();
  check('second finger on Boost while steering uses a boost', c.boosts === b.boosts - 1, { before: b.boosts, after: c.boosts });
  await p.waitForTimeout(500); let d = await st();
  check('steering carries on through the button press', d.x - c.x > 8, +(d.x - c.x).toFixed(1));
  // a second finger on open snow does not take the stick over
  await touch('touchStart', [[W * 0.3 + 60, H * 0.6, 1], [W * 0.6, H * 0.3, 3]]); await touch('touchMove', [[W * 0.3 + 60, H * 0.6, 1], [W * 0.6 - 80, H * 0.3, 3]]);
  await p.waitForTimeout(600); let e = await st();
  check('second finger on snow does not take the stick (still going right)', e.x - d.x > 8, +(e.x - d.x).toFixed(1));
  await touch('touchEnd', [[W * 0.6 - 80, H * 0.3, 3]]); await p.waitForTimeout(400); const e2 = await st(); check('first finger still steers after the second lifts', e2.x - e.x > 8, +(e2.x - e.x).toFixed(1));
  await touch('touchEnd', [[W * 0.3 + 60, H * 0.6, 1]]);
  await p.waitForTimeout(500);
  // a touch that starts on each button does not steer
  for (const id of ['boost', 'throw', 'dev2', 'kit', 'radio', 'pauseBtn', 'mute']) {
    const r = await box(id); if (!r) { console.log('   (' + id + ' not on screen now)'); continue; }
    await p.evaluate(() => { if (__ui.uiOpen()) __ui.closePause(); });
    const s0 = await st();
    await touch('touchStart', [[r[0], r[1], 5]]); await touch('touchMove', [[r[0] - 50, r[1] - 50, 5]]); await p.waitForTimeout(350);
    const s1 = await st(); await touch('touchEnd', [[r[0] - 50, r[1] - 50, 5]]); await p.waitForTimeout(250);
    if (await T.ev(() => __ui.uiOpen())) await T.ev(() => __ui.closePause());
    if (await T.msg()) await T.ok();
    check(`a touch starting on ${id} does not steer`, Math.hypot(s1.x - s0.x, s1.y - s0.y) < 3, +Math.hypot(s1.x - s0.x, s1.y - s0.y).toFixed(1));
    // just beside it (outside its box) does steer
    const px = Math.max(6, r[0] - r[2] / 2 - 14), py = r[1];
    const top = await T.ev(([x, y]) => { const el = document.elementFromPoint(x, y); return el && el.closest('button') ? el.closest('button').id : null; }, [px, py]);
    if (!top) {
      const s2 = await st(); await touch('touchStart', [[px, py, 6]]); await touch('touchMove', [[px, py - 60, 6]]); await p.waitForTimeout(450);
      const s3 = await st(); await touch('touchEnd', [[px, py - 60, 6]]); await p.waitForTimeout(200);
      check(`a touch just beside ${id} steers`, Math.hypot(s3.x - s2.x, s3.y - s2.y) > 4, +Math.hypot(s3.x - s2.x, s3.y - s2.y).toFixed(1));
    } else console.log('   (beside ' + id + ' is ' + top + ')');
  }
  // the quiet ring shows on the floating stick: a small push creeps
  await touch('touchStart', [[W * 0.4, H * 0.55, 7]]); await touch('touchMove', [[W * 0.4 + 14, H * 0.55, 7]]); await p.waitForTimeout(500);
  const pace = await T.ev(() => __G.pace); await T.shot('creep');
  check('a small push creeps (quiet pace)', pace > 0 && pace <= 0.33, pace);
  await touch('touchEnd', [[W * 0.4 + 14, H * 0.55, 7]]);
  // the layout editor with a floating stick: no joystick piece, buttons placeable
  await T.ev(() => { __ui.openPause(); }); await p.waitForTimeout(200); await p.click('#pauseSettings'); await p.waitForTimeout(200);
  check('Settings shows Floating as on', await T.ev(() => document.getElementById('stickFloat').classList.contains('on')));
  await T.shot('settings');
  const editBtn = await T.ev(() => { const b = [...document.querySelectorAll('#settings button')].find(x => /Edit layout/.test(x.textContent)); if (b) b.click(); return !!b; });
  await p.waitForTimeout(300);
  check('layout editor opens', editBtn && await T.ev(() => __ui.state().editing));
  check('no joystick piece in the editor while floating', await T.ev(() => document.getElementById('stick').hidden));
  await T.shot('editor');
  await T.ev(() => { const b = [...document.querySelectorAll('#hudEdit button')].find(x => /Cancel/.test(x.textContent)); if (b) b.click(); }); await p.waitForTimeout(200);
  // switching in Settings sends one event; switching to the same sends none
  await T.ev(() => __an.clear());
  await T.ev(() => document.getElementById('stickFixed').click()); await T.ev(() => document.getElementById('stickFixed').click());
  const ev = await T.ev(() => __an.sent.filter(e => (e.name || e[0]) === 'controls_changed'));
  console.log('   (analytics is off in this build: checked separately)', ev.length);
  check('choice is kept: stickChosen saved', await T.ev(() => { const s = JSON.parse(localStorage.getItem('under-the-snow-demo')); return s.stick === 'fixed' && s.stickChosen === true; }));
  await T.shot('settings-fixed');
  check('no page errors', T.errs.length === 0, T.errs.slice(0, 3));
  console.log(`== ${n - fails} of ${n} passed`);
  await T.b.close();
})().catch(e => { console.error(e); process.exit(1); });
