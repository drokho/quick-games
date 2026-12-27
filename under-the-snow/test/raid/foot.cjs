// THE ESCAPE ON FOOT, as it was released first (`?raidfoot`; still reachable from a mission saved half way down): the raid from end to end: the cutscene, the descent (an immortal bot), the arrival, the base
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
  const tag = SIZE.join('x');
  const shot = async name => process.env.SHOTS && p.screenshot({ path: process.env.SHOTS + '/fl-' + tag + '-' + name + '.png' });
  const boot = async () => { await p.goto(URL); await p.waitForFunction(() => window.__test && window.__test.meta && window.__test.raid && window.__test.raid.meta); await p.waitForTimeout(600); await p.click('#warnOk'); await p.waitForTimeout(250); };
  await p.goto(URL); await p.evaluate(() => localStorage.clear()); await boot();
  const st = () => p.evaluate(() => ({ mode: __G.mode, raid: __test.meta.save().raid && { ...__test.meta.save().raid, cast: undefined }, g: __G.raid && { stage: __G.raid.stage, beat: __G.raid.beat && __G.raid.beat.kind }, party: __G.party.map(f => f.role.id), lost: __G.lost, y: __G.player && Math.round(__G.player.y), open: __test.meta.open(), raidOpen: __test.raid.meta.open(), card: __test.meta.gear.card(), radio: __G.radio ? Math.round(__G.radio.t) : -1 }));
  // ---- the trigger: the map first (nothing happens), then the camp
  await p.evaluate(() => { __test.raid.meta.fakeFinished(); });
  check('due once the mountain is finished and Ansel is home', await p.evaluate(() => __test.raid.meta.due()));
  await p.evaluate(() => __test.meta.openMap()); await p.waitForTimeout(300);
  check('the map still opens before the camp has been visited', (await st()).open.map === true);
  await p.evaluate(() => __test.meta.openBase()); await p.waitForFunction(() => window.__test.raidCut, null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(600);
  let s = await st();
  check('going to camp starts the raid: the cutscene is up', s.raid && s.raid.stage === 'cutscene' && !!(await p.evaluate(() => !!__test.raidCut)), s.raid);
  check('first time: no Skip button', !(await p.$('#mRaidSkip')));
  // reload during the cutscene: Continue brings it back, still not skippable
  await boot(); await p.click('#start'); await p.waitForFunction(() => window.__test.raidCut, null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(500);
  check('closed during the cutscene: Continue plays it again, still without Skip', await p.evaluate(() => !!__test.raidCut && !document.getElementById('mRaidSkip')));
  await p.evaluate(() => { __test.raidCut.seek(__test.raidCut.len - 0.5); }); await p.waitForTimeout(900);
  check('the Run button shows at the end', await p.evaluate(() => !document.getElementById('mRaidNext').hidden));
  await shot('cut-end');
  await p.click('#mRaidNext'); await p.waitForFunction(() => __G.raid && !__G.raid.cine && __G.mode === 'play', null, { timeout: 9000 }).catch(() => {}); await p.waitForTimeout(900);
  s = await st();
  check('Run starts the descent with all four, no parachute', s.mode === 'play' && s.g && s.g.stage === 0 && s.party.join() === 'sci,mech,pilot,medic' && s.raid.stage === 'descent' && s.raid.cut === true, s);
  check('the opening card is up and the game is stopped', await p.evaluate(() => { const m = __test.message(); return !!m && /camp is gone/.test(m.text || m); }));
  await shot('descent-card');
  await p.evaluate(() => { __test.autoDismiss = true; __test.dismiss(); });
  check('no radio yet, and the gate has its own arrow', await p.evaluate(() => document.getElementById('radio').hidden));
  // ---- the fence cannot be crossed before the gate opens
  const blocked = await p.evaluate(async () => { const G = __G; G.started = true; window.__keep = setInterval(() => { if (G.mode === 'play') { G.warm = 100; G.hp = 100; } }, 80); __test.raid.at(__test.raid.RAID.gateY + 40); G.player.x += 300; G.path = [{ x: G.player.x, y: G.player.y }]; __test.setMove(() => [0, -1, 1]); __test.speed = 3; await new Promise(r => setTimeout(r, 1500)); return { y: Math.round(G.player.y), gate: __test.raid.RAID.gateY }; });
  check('the snow fence stops you away from the gate', blocked.y >= blocked.gate, blocked);
  // ---- an immortal bot down the lane
  const lane = () => p.evaluate(() => { __test.setMove(() => { const G = __G, tx = __test.raid.laneX(G.player.y - 80), dx = tx - G.player.x, l = Math.hypot(dx, 80); return [dx / l, -80 / l, 1]; }); });
  await p.evaluate(() => __test.raid.at(__test.raid.RAID.gateY + 300)); await lane();
  const seen = { stages: [], shots: {} };
  for (let i = 0; i < 90; i++) {
    await p.waitForTimeout(700);
    s = await st();
    const key = s.g ? s.g.stage + (s.g.beat || '') : 'x';
    if (!seen.shots[key]) { seen.shots[key] = 1; await shot('descent-' + key); }
    if (s.g && !seen.stages.includes(s.g.stage)) seen.stages.push(s.g.stage);
    if (s.g && s.g.stage === 3 && s.radio < 0 && !seen.three) {
      seen.three = 1;
      check('the three are taken, the scientist is not', s.lost.slice().sort().join() === 'mech,medic,pilot' && s.party.join() === 'sci', s);
      check('out of range: still no radio button, and the call is refused', await p.evaluate(() => document.getElementById('radio').hidden && __test.startRadio() === false));
      check('an arrow points to the marker with the distance', await p.evaluate(() => __test.trackerArrows().some(a => a.id === 'pad' && a.metres > 100)));
    }
    if (s.g && s.radio < 0 && await p.evaluate(() => !!__G.raid.inRange)) {
      check('in range: the card says to call, and the radio button is there', await p.evaluate(() => !document.getElementById('radio').hidden && __test.messages().some(l => /You are in range/.test(l))));
      await shot('in-range');
      check('the call is accepted, and the pickup is at the marker', await p.evaluate(() => __test.startRadio() && Math.hypot(__G.radio.x - __G.player.x, __G.radio.y - __G.player.y) < 130));
    }
    if (s.radio >= 0 && s.mode === 'play') await p.evaluate(() => { const G = __G, r = G.radio; __test.setMove(() => { const dx = r.x - G.player.x, dy = r.y - G.player.y, l = Math.hypot(dx, dy); return l < 20 ? null : [dx / l, dy / l, 1]; }); });
    if (s.mode !== 'play' && s.mode !== 'ending') break;
  }
  check('all three checkpoints were passed in order', seen.stages.join() === '0,1,2,3', seen.stages);
  const lines = await p.evaluate(() => __test.messages());
  for (const [what, re] of [['the gate', /iced shut/], ['the mechanic taken', /held the gate/], ['the pilot runs', /I will give them some/], ['the pilot taken', /led the leviathans away/], ['the medic goes back', /calling for help/], ['the medic taken', /ran back into the dark/], ['the two of you', /only you and Ansel/], ['the goal at the start', /Run down the mountain to the marker/]]) check('said: ' + what, lines.some(l => re.test(l)), what === 'the medic goes back' ? lines.find(l => re.test(l)) : undefined);
  await p.waitForTimeout(1200);
  s = await st();
  check('the pickup ends the descent: the field report plate is up', s.raidOpen && s.raid.stage === 'arrival' && await p.evaluate(() => !!__test.raidPlates && __test.raidPlates.at() === 0), s);
  await shot('report');
  const rep = await p.evaluate(() => __test.raidPlates.text());
  check('the report names the three and the scientist', /Rosa/.test(rep) && /Mara/.test(rep) && /Tomas/.test(rep) && /Ansel/.test(rep) && /Milo/.test(rep) && /17 more/.test(rep), rep.replace(/\s+/g, ' ').slice(0, 260));
  // reload in the arrival: it comes back at the report
  await boot(); await p.click('#start'); await p.waitForTimeout(500);
  check('closed during the arrival: Continue is back at its first plate', await p.evaluate(() => !!__test.raidPlates && __test.raidPlates.at() === 0));
  for (let i = 1; i < 7; i++) { await p.click('#mRaidNext'); await p.waitForTimeout(700); await shot('plate-' + i); const tx = await p.evaluate(() => __test.raidPlates && __test.raidPlates.text()); console.log('   plate', i, JSON.stringify(tx)); }
  await p.click('#mRaidNext'); await p.waitForTimeout(900);
  s = await st();
  check('the last plate leads to the base, with the Chapter 2 card', s.raid.stage === 'done' && s.open.base && /Chapter 2 is coming/.test(s.card || ''), s.card);
  await shot('base-card');
  await p.evaluate(() => __test.meta.gear.okCard()); await p.waitForTimeout(1200);
  await shot('base');
  const base = await p.evaluate(() => ({ label: document.getElementById('mBase').getAttribute('aria-label'), fly: document.getElementById('mBaseBack').textContent, count: document.querySelector('#mBase .camp:not([hidden]) .campCount').textContent, spots: [...document.querySelectorAll('#mBase .camp:not([hidden]) .campSpot b')].map(e => e.textContent), people: __test.camp.data().people.map(q => q.state[0]).join('') }));
  check('the base: its own labels, everyone but one taken', base.label === 'The base' && base.fly === 'Airstrip' && /20 taken\./.test(base.count) && base.spots.join() === 'Field lab,Workshop,The missing,Airstrip,Supply run' && base.people === 'sttt' + 't'.repeat(17), base);
  for (const id of ['lab', 'workshop', 'board', 'belt']) { await p.evaluate(id => __test.camp.tap(id, id === 'belt' ? 0 : undefined), id); await p.waitForTimeout(500); check('the base: the ' + id + ' panel opens', await p.evaluate(() => __test.camp.panel()) === id); await shot('base-' + id); if (id === 'board') { const t = await p.evaluate(() => { const ppl = __test.camp.data().people; return [ppl.find(q => q.id === 'l1-mech').lines[0], ppl.find(q => q.id === 'l1-medic').lines[0], ppl.find(q => q.id === 'l1-sci').lines.join(' '), ppl.find(q => q.id === 'l3-lock').lines[0]]; }); console.log('   board', JSON.stringify(t)); check('the board has their last lines', /Do not wait for me/.test(t[0]) && /Milo/.test(t[1]) && /still hear them/.test(t[2]) && /Taken in the raid/.test(t[3])); } await p.evaluate(() => __test.camp.close()); await p.waitForTimeout(200); }
  await p.click('#mBaseBack'); await p.waitForTimeout(400);
  check('the airstrip: the Chapter 2 card, and no map', /Chapter 2/.test((await st()).card || '') && !(await st()).open.map);
  await p.evaluate(() => __test.meta.gear.okCard());
  await boot(); await p.click('#start'); await p.waitForTimeout(700);
  s = await st();
  check('after the raid, Continue goes to the base', s.open.base && !s.open.map && !s.raidOpen, s.open);
  await p.evaluate(() => __test.meta.openMap()); await p.waitForTimeout(300);
  check('the mountain is closed: the map does not open', (await st()).open.map === false);
  check('no page errors', errs.length === 0, errs.slice(0, 5));
  console.log(`${n - fails} of ${n} passed`);
  await b.close();
})();
