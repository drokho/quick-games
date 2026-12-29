// URL=http://localhost:4270/ node test/play/midsave.cjs [only]   (dev server: npx vite --mode demo; SIZE=390x780; OUT a folder for its two pictures)
// Mid-mission saving: pictures at many points, reload, resume, compare
const { chromium } = require('playwright');
const URL = process.env.URL || 'http://localhost:4277/', SIZE = (process.env.SIZE || '390x780').split('x').map(Number), ONLY = process.argv[2];
let n = 0, fails = 0; const errs = [];
const check = (name, ok, extra) => { n++; if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) + ']' : '')); };
const IGN = /^(grace|shake|slow|tut\.(cardAt|pulseAll|hold|intro))$/;
function diff(a, b, path, out) {
  if (out.length > 12) return out;
  if (a === b) return out;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') { if (!IGN.test(path)) out.push(path + ': ' + JSON.stringify(a) + ' -> ' + JSON.stringify(b)); return out; }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], path ? path + '.' + k : k, out);
  return out;
}
(async () => {
  const b = await chromium.launch();
  const mk = async () => { const ctx = await b.newContext({ viewport: { width: SIZE[0], height: SIZE[1] }, hasTouch: true }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message + ' ' + (e.stack || '').split('\n')[1])); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); if (/^DBG/.test(m.text())) console.log(m.text().slice(0, 1500)); if (m.type() === 'warning' && /under-the-snow/.test(m.text())) errs.push('warn: ' + m.text()); }); return p; };
  const boot = async (p, auto = true) => { await p.goto(URL); await p.waitForFunction(() => window.__test && window.__test.meta && window.__test.midsave); await p.waitForTimeout(500); await p.click('#warnOk'); await p.waitForTimeout(250); if (auto) await p.evaluate(() => { __test.autoDismiss = true; }); };
  const seed = async (p, fn) => { await p.goto(URL); await p.evaluate(() => localStorage.clear()); await boot(p); await p.evaluate(() => { const s = __test.meta.save(); s.tut = { done: true, seen: {} }; s.played = true; __test.meta.persist(); }); if (fn) await p.evaluate(fn); };
  const warm = p => p.evaluate(() => { clearInterval(window.__warm); window.__warm = setInterval(() => { if (__G.mode === 'play') __G.warm = 100; }, 100); });
  const playLevel = async (p, id) => { await p.evaluate(async id => { __test.meta.play(id); await new Promise(r => setTimeout(r, 250)); if (__G.drop) __G.drop.t = 99; }, id); await p.waitForTimeout(1500); };
  const snap = p => p.evaluate(() => { const ok = __test.midsave.can(); __test.midsave.now(); const w = __test.midsave.waiting(); return { ok, state: w && w.state, bytes: __test.midsave.stats.bytes, mapBytes: __test.midsave.stats.mapBytes, ms: __test.midsave.stats.lastMs, dropped: __test.midsave.stats.dropped.slice(0, 10), scen: w && w.scenery.length }; });
  // reload, Start, the card, Continue; returns the picture of G straight after it was put back
  const resume = async (p, name) => {
    await boot(p);
    await p.click('#start'); await p.waitForTimeout(300);
    const card = await p.evaluate(() => [__ui.menuPanel(), document.getElementById('resumeAskText').textContent]);
    check(name + ': the card is up after a reload', card[0] === 'resumeAsk', card[1]);
    return p.evaluate(() => { const stored = __test.midsave.waiting().state; document.getElementById('resumeYes').click(); return { stored, pic: __test.midsave.picture(), mode: __G.mode, scen: __G.scenery.length, keeping: __test.midsave.keeping(), levelOk: __G.level && __G.level.id, roles: __G.roles.every(r => Object.values(__test.PEOPLE).includes(r)) }; });
  };
  const roundtrip = async (name, level, setup, after) => {
    if (ONLY && !name.includes(ONLY)) return;
    const p = await mk(); const e0 = errs.length;
    await seed(p); await playLevel(p, level);
    await warm(p);
    const info = await p.evaluate(setup);
    if (info && info.wait) await p.waitForTimeout(info.wait);
    const s = await snap(p);
    check(name + ': a picture could be taken', s.ok && !!s.state, { bytes: s.bytes, map: s.mapBytes, ms: Math.round(s.ms * 10) / 10, info });
    check(name + ': nothing had to be left out', s.dropped.length === 0, s.dropped);
    const r = await resume(p, name);
    const d = diff(r.stored, r.pic, '', []);
    check(name + ': G is the same after it is put back', d.length === 0 && r.mode === 'play' && r.scen === s.scen && r.roles && r.keeping, d.length ? d : { scen: r.scen });
    const t0 = await p.evaluate(() => __G.t); await p.waitForTimeout(5800);
    const st = await p.evaluate(() => ({ t: __G.t - 0, mode: __G.mode, grace: __G.grace, writes: __test.midsave.stats.writes }));
    check(name + ': it plays on (time moves, pictures go on being taken)', st.t > t0 + 2 && st.writes >= 1 && !(st.grace > 0), st);
    if (after) await after(p, s, r);
    check(name + ': no page errors', errs.length === e0, errs.slice(e0, e0 + 3));
    await p.context().close();
  };

  await roundtrip('start', 'level-1', () => ({ t: __G.time, started: __G.started }));
  await roundtrip('followers', 'level-1', async () => { __test.addPeople(['sci', 'mech', 'pilot']); __test.setMove(() => [0.3, -1, 1]); await new Promise(r => setTimeout(r, 2500)); __test.setMove(null); return { party: __G.party.length, path: __G.path.length, prints: __G.prints.length }; });
  await roundtrip('chase', 'level-1', async () => {
    const G = __G; __test.addPeople(['sci']); G.time = 40; const m = G.beasts[0]; m.x = G.player.x + 260; m.y = G.player.y - 60; m.hist = []; m.rest = 0;
    __test.setMove(() => [-0.4, -1, 1]); await new Promise(r => setTimeout(r, 2200)); return { state: m.state, d: Math.round(Math.hypot(m.x - G.player.x, m.y - G.player.y)), loud: G.loud };
  }, async (p, s) => { const m = await p.evaluate(() => { const b = __G.beasts[0]; return { state: b.state, d: Math.round(Math.hypot(b.x - __G.player.x, b.y - __G.player.y)) }; }); check('chase: the leviathan is still there after the grace', !!m.state, m); });
  await roundtrip('seized', 'level-1', async () => { __test.addPeople(['sci', 'mech']); await new Promise(r => setTimeout(r, 300)); const ok = __test.seize('mech', 0); await new Promise(r => setTimeout(r, 400)); return { ok, seize: !!__G.seize, same: __G.seize && __G.party.includes(__G.seize.f) && __G.beasts.includes(__G.seize.b) }; },
    async p => { const q = await p.evaluate(() => ({ seize: !!__G.seize, haul: !!__G.haul, lost: __G.lost.slice(), party: __G.party.length })); check('seized: the seizure carried over (still held, or being dragged, or taken)', q.seize || q.haul || q.lost.length > 0, q); });
  await roundtrip('inside', 'level-1', async () => { const G = __G, h = G.huts.find(q => q.chest && !q.open); G.player.x = h.x; G.player.y = h.y; G.path = [{ x: h.x, y: h.y }]; await new Promise(r => setTimeout(r, 900)); return { inside: !!G.inside, open: h.open, kits: G.kits, parts: G.partsGot, wait: 200 }; },
    async (p, s) => { const q = await p.evaluate(() => ({ inside: !!__G.inside, isHut: __G.huts.includes(__G.inside), opened: __G.huts.filter(h => h.open).length })); check('inside: still indoors, in one of the map\'s own buildings', q.inside && q.isHut, q); });
  await roundtrip('radio', 'level-1', async () => { __test.addPeople(['sci']); await new Promise(r => setTimeout(r, 300)); const ok = __test.startRadio(); await new Promise(r => setTimeout(r, 2500)); return { ok, t: __G.radio && __G.radio.t, x: __G.radio && __G.radio.x }; },
    async (p, s) => { const q = await p.evaluate(() => ({ t: __G.radio && __G.radio.t, x: __G.radio && __G.radio.x, bar: document.getElementById('radiobar').classList.contains('on') })); check('radio: the pickup is still counting, to the same flare, with its bar up', q.t > s.state.radio.t && Math.abs(q.x - s.state.radio.x) < 0.02 && q.bar, { before: s.state.radio.t, ...q }); });
  await roundtrip('selfjob', 'level-1', async () => {
    const G = __G; __test.addPeople(['sci', 'pilot', 'medic']); G.lost.push('mech'); __test.atExit(100, 3000); await new Promise(r => setTimeout(r, 1500));
    let hits = 0; for (let i = 0; i < 400 && hits < 3; i++) { const m = G.fix.mini; if (m && m.active && m.wait <= 0 && Math.abs(m.pos - m.at) < m.zone / 2) { if (__test.hitMini()) hits++; } await new Promise(r => setTimeout(r, 16)); }
    return { self: G.fix.self, hits: G.fix.mini && G.fix.mini.hits, started: G.fix.started };
  }, async (p, s) => { const q = await p.evaluate(() => ({ hits: __G.fix.mini && __G.fix.mini.hits, bar: !document.getElementById('mini').hidden, count: document.getElementById('miniCount').textContent })); check('selfjob: the job you were doing yourself kept its hits, and its bar is back', q.hits >= 1 && q.bar, q); });
  await roundtrip('level4-tracker', 'level-4', async () => { __test.addPeople(); __test.setMove(() => [0.2, -1, 1]); await new Promise(r => setTimeout(r, 2500)); __test.setMove(null); return { beasts: __G.beasts.map(b => b.type), lake: !!__G.lake, prints: __G.prints.length }; },
    async (p, s) => { const q = await p.evaluate(() => ({ beasts: __G.beasts.map(b => b.type + ':' + b.state), lake: !!__G.lake })); check('level4: the tracker and the lake are there', q.beasts.some(x => /tracker/.test(x)) && q.lake, q); });
  await roundtrip('level5-lurker', 'level-5', async () => { __test.addPeople(); __test.setMove(() => [0.2, -1, 1]); await new Promise(r => setTimeout(r, 2500)); __test.setMove(null); return { beasts: __G.beasts.map(b => b.type + ':' + b.state) }; },
    async (p, s) => { const q = await p.evaluate(() => ({ beasts: __G.beasts.map(b => b.type + ':' + b.state) })); check('level5: the lurker is there', q.beasts.some(x => /lurker/.test(x)), q); });
  await roundtrip('level2-truck', 'level-2', async () => { __test.addPeople(); __test.atExit(100, 3000); __test.speed = 4; await new Promise(r => setTimeout(r, 3000)); __test.speed = 1; return { fix: { started: __G.fix.started, done: __G.fix.done, ready: __G.fix.ready } }; },
    async (p, s) => { const q = await p.evaluate(() => ({ done: __G.fix.done, started: __G.fix.started })); check('level2: the job carried on from where it was', q.started && q.done >= s.state.fix.done, { before: s.state.fix.done, ...q }); });
  await roundtrip('level3-garage', 'level-3', async () => { __test.addPeople(); await new Promise(r => setTimeout(r, 500)); return { escape: __G.escape.id }; });

  // ----- a cocoon: someone taken on an earlier attempt -----
  if (!ONLY || 'cocoon'.includes(ONLY)) {
    const p = await mk(); const e0 = errs.length;
    await seed(p);
    await p.evaluate(async () => { __test.meta.fake(d => ({ levelId: d.id, outcome: 'escaped', method: 'radio', time: 100, saved: ['sci', 'pilot'], taken: ['mech'], people: [] })); __test.meta.play('level-1'); await new Promise(r => setTimeout(r, 80)); __test.meta.fake(null); __test.autoDismiss = true; });
    await playLevel(p, 'level-1');
    const info = await p.evaluate(async () => { const G = __G, c = G.cocoons[0]; if (!c) return null; G.started = true; G.player.x = c.x + 10; G.player.y = c.y + 10; G.path = [{ x: G.player.x, y: G.player.y }]; await new Promise(r => setTimeout(r, 2500)); return { id: c.role.id, t: c.t, freed: c.freed, escape: G.escape.id, roles: G.roles.map(r => r.id), n: G.cocoons.length, starts: G.cocoons.map(c => [c.role.id, !!c.start]), found: G.attempt.found }; });
    const s = await snap(p);
    check('cocoon: a picture with a cocoon part broken open', s.ok && info && info.t > 0, info);
    const r = await resume(p, 'cocoon');
    const d = diff(r.stored, r.pic, '', []);
    check('cocoon: G is the same after it is put back', d.length === 0, d);
    const q = await p.evaluate(() => ({ cocoons: __test.cocoons().map(c => ({ id: c.id, t: c.t, freed: c.freed })), escape: __G.escape.id, attempt: __G.attempt }));
    const mine = q.cocoons.find(c => c.id === info.id); const starts = await p.evaluate(() => __G.cocoons.map(c => [c.role.id, !!c.start]));
    check('cocoon: the cocoon kept its progress; the vehicle is still gone; who started in a cocoon is still marked', mine && mine.t >= info.t - 0.01 && q.escape === 'gone' && starts.length === info.n && JSON.stringify(starts) === JSON.stringify(info.starts), { q, starts });
    check('cocoon: no page errors', errs.length === e0, errs.slice(e0, e0 + 3));
    await p.context().close();
  }

  // ----- finishing a resumed mission: result, camp, and the picture gone -----
  if (!ONLY || 'finish'.includes(ONLY)) {
    const p = await mk(); const e0 = errs.length;
    await seed(p); await playLevel(p, 'level-1'); await warm(p);
    const before = await p.evaluate(async () => { __test.addPeople(['sci', 'mech']); __test.openChest(0); await new Promise(r => setTimeout(r, 300)); __test.boost(); await new Promise(r => setTimeout(r, 300)); const s = __test.meta.save(); return { stock: { ...s.stock }, parts: { ...s.parts }, boosts: __G.boosts, got: { ...__G.partsGot } }; });
    await snap(p);
    await resume(p, 'finish'); await warm(p);
    const res = await p.evaluate(async () => {
      __test.autoDismiss = true; __test.addPeople(); __test.atExit(100, 3000); __test.speed = 8;
      const t0 = Date.now(); while (!__test.meta.open().result && Date.now() - t0 < 60000) { for (const m of __G.beasts) { m.x = 200; m.y = 5400; m.hist = []; m.trail = []; m.state = m.type === 'tracker' ? 'seek' : 'wander'; m.rest = 30; m.wp = null; } await new Promise(r => setTimeout(r, 100)); }
      __test.speed = 1; console.log('DBG', JSON.stringify({ mode: __G.mode, fix: __G.fix, party: __G.party.map(f => f.role.id + (f.atJob ? '*' : '')), msg: __test.message(), hold: __test.tut.hold(), atPad: __G.atPad, time: __G.time, beasts: __G.beasts.map(b => [b.state, Math.round(Math.hypot(b.x - __G.pad.x, b.y - __G.pad.y))]) })); const s = __test.meta.save(), ch = __test.meta.lastChange();
      return { result: __test.meta.open().result, outcome: ch && ch.outcome, rec: s.levels['level-1'], stock: { ...s.stock }, parts: { ...s.parts }, waiting: !!__test.midsave.waiting(), keys: Object.keys(localStorage).filter(k => /mission/.test(k)), keeping: __test.midsave.keeping() };
    });
    check('finish: the resumed mission ends on the result screen, escaped', res.result && res.outcome === 'escaped', res.outcome);
    check('finish: everyone is saved at camp', res.rec && res.rec.saved.length === 4 && res.rec.escapes === 1 && res.rec.tries === 1, res.rec);
    check('finish: the boost used before the reload stays used, the chest\'s parts are banked', res.stock.boosts === before.boosts && Object.keys(before.got).every(k => res.parts[k] >= before.parts[k] + before.got[k]), { before, stock: res.stock, parts: res.parts });
    check('finish: someone broken out of a cocoon BEFORE the reload is still banked as out of a cocoon', (res.rec.heard || []).includes('l1-sci'), res.rec);
    check('finish: the picture is gone', !res.waiting && res.keys.length === 0 && !res.keeping, res.keys);
    await boot(p); await p.click('#start'); await p.waitForTimeout(400);
    const o = await p.evaluate(() => ({ panel: __ui.menuPanel(), open: __test.meta.open() }));
    check('finish: the next launch goes to the map, with no card', !o.panel && o.open.map, o);
    check('finish: no page errors', errs.length === e0, errs.slice(e0, e0 + 3));
    await p.context().close();
  }

  // ----- a mission already decided when the game was closed -----
  for (const kind of ['died', 'froze', 'escaped']) {
    if (ONLY && !('end-' + kind).includes(ONLY)) continue;
    const p = await mk(); const e0 = errs.length;
    await seed(p); await playLevel(p, 'level-1');
    const st = await p.evaluate(async kind => {
      const G = __G; __test.addPeople(['sci', 'mech', 'pilot']); await new Promise(r => setTimeout(r, 300)); G.time = 77; G.level = { ...G.level, ease: null };      // (with somebody back: until then level 1 cannot be lost, sled/ease.js)
      if (kind === 'died') { G.lost.push('pilot'); G.party = G.party.filter(f => f.role.id !== 'pilot'); await new Promise(r => setTimeout(r, 1300)); G.hp = 1; G.safe = 0; __test.grab(); }
      if (kind === 'froze') { G.warm = 0.01; }
      if (kind === 'escaped') { __test.addPeople(); __test.atExit(100, 3000); await new Promise(r => setTimeout(r, 200)); __test.win(); }
      await new Promise(r => setTimeout(r, 250));
      const w = __test.midsave.waiting(); return { mode: G.mode, end: w && w.end, keeping: __test.midsave.keeping() };
    }, kind);
    check(`end-${kind}: the moment it is decided is kept as that ending`, st.end && st.end.won === (kind === 'escaped') && /dying|ending/.test(st.mode), st);
    await boot(p); await p.click('#start'); await p.waitForTimeout(700);
    const r = await p.evaluate(() => { const ch = __test.meta.lastChange(), s = __test.meta.save(); return { panel: __ui.menuPanel(), open: __test.meta.open(), outcome: ch && ch.outcome, rec: s.levels['level-1'], waiting: !!__test.midsave.waiting(), mode: __G.mode }; });
    check(`end-${kind}: the next launch goes straight to that result (no card, no second chance)`, !r.panel && r.open.result && r.outcome === kind && !r.waiting, r);
    if (kind === 'died') check('end-died: the person taken before the end is recorded as taken', r.rec && r.rec.taken.includes('l1-pilot') && r.rec.saved.length === 0, r.rec);
    if (kind === 'escaped') check('end-escaped: everyone with you is saved', r.rec && r.rec.saved.length === 4, r.rec);
    check(`end-${kind}: no page errors`, errs.length === e0, errs.slice(e0, e0 + 3));
    await p.context().close();
  }

  // ----- Abandon, Esc, Restart, the pause menu's Quit, and what is never kept -----
  if (!ONLY || 'menu'.includes(ONLY)) {
    const p = await mk(); const e0 = errs.length;
    await seed(p); await playLevel(p, 'level-1'); await p.evaluate(() => __test.addPeople(['sci'])); await p.waitForTimeout(300); await snap(p);
    await boot(p); await p.click('#start'); await p.waitForTimeout(300);
    if (process.env.OUT) await p.screenshot({ path: process.env.OUT + `/card-${SIZE.join('x')}.png` });
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    let q = await p.evaluate(() => ({ panel: __ui.menuPanel(), waiting: !!__test.midsave.waiting(), mode: __G.mode }));
    check('menu: Esc closes the card and leaves the mission waiting', !q.panel && q.waiting && q.mode === 'title', q);
    await p.click('#start'); await p.waitForTimeout(300); await p.click('#resumeNo'); await p.waitForTimeout(200);
    q = await p.evaluate(() => ({ panel: __ui.menuPanel(), txt: document.getElementById('resumeNo').textContent, waiting: !!__test.midsave.waiting() }));
    check('menu: Abandon asks once more', q.panel === 'resumeAsk' && /again/i.test(q.txt) && q.waiting, q);
    if (process.env.OUT) await p.screenshot({ path: process.env.OUT + `/card-abandon-${SIZE.join('x')}.png` });
    await p.click('#resumeNo'); await p.waitForTimeout(400);
    q = await p.evaluate(() => ({ panel: __ui.menuPanel(), open: __test.meta.open(), waiting: !!__test.midsave.waiting(), rec: __test.meta.save().levels['level-1'], keys: Object.keys(localStorage).filter(k => /mission/.test(k)) }));
    check('menu: the second press abandons: the map, nothing banked, the picture gone', !q.panel && q.open.map && !q.waiting && q.keys.length === 0 && !(q.rec && q.rec.tries), q);
    // Restart on the main menu wipes it
    await playLevel(p, 'level-1'); await snap(p);
    await boot(p);
    await p.click('#restartGame'); await p.waitForTimeout(200); await p.click('#startOverYes'); await p.waitForTimeout(300);
    q = await p.evaluate(() => ({ waiting: !!__test.midsave.waiting(), keys: Object.keys(localStorage).filter(k => /mission/.test(k)), panel: __ui.menuPanel() }));
    check('menu: Restart (start over) throws the mission away with the save', !q.waiting && q.keys.length === 0, q);
    // the pause menu's Quit to map
    await seed(p); await playLevel(p, 'level-1'); await snap(p);
    q = await p.evaluate(async () => { const had = !!__test.midsave.waiting(); document.getElementById('pauseBtn').click(); await new Promise(r => setTimeout(r, 200)); document.getElementById('quit').click(); await new Promise(r => setTimeout(r, 200)); return { had, waiting: !!__test.midsave.waiting(), open: __test.meta.open(), keeping: __test.midsave.keeping() }; });
    check('menu: Quit to map in the pause menu throws the picture away', q.had && !q.waiting && q.open.map && !q.keeping, q);
    // Restart mission in the pause menu: the old picture goes, the new attempt is kept
    await playLevel(p, 'level-1'); await p.evaluate(() => __test.addPeople(['sci'])); await p.waitForTimeout(300); await snap(p);
    q = await p.evaluate(async () => { document.getElementById('pauseBtn').click(); await new Promise(r => setTimeout(r, 200)); document.getElementById('restart').click(); await new Promise(r => setTimeout(r, 400)); if (__G.drop) __G.drop.t = 99; await new Promise(r => setTimeout(r, 1500)); __test.midsave.now(); const w = __test.midsave.waiting(); return { party: __G.party.length, wparty: w && (w.state.party || []).length, keeping: __test.midsave.keeping() }; });
    check('menu: Restart mission starts a fresh attempt, and that one is kept', q.party === 0 && q.wparty === 0 && q.keeping, q);
    // a mission that isn't from the map (a test's) is not kept and leaves a waiting one alone
    q = await p.evaluate(async () => { const before = __test.midsave.waiting(); __test.startMission(__test.LEVEL_1, { drop: false, showResult: false }); await new Promise(r => setTimeout(r, 600)); __test.midsave.now(); const w = __test.midsave.waiting(); return { keeping: __test.midsave.keeping(), same: !!w && w.at === before.at }; });
    check('menu: a mission not started from the map is not kept', !q.keeping, q);
    check('menu: no page errors', errs.length === e0, errs.slice(e0, e0 + 3));
    await p.context().close();
  }

  // ----- when pictures are taken -----
  if (!ONLY || 'timing'.includes(ONLY)) {
    const p = await mk(); const e0 = errs.length;
    await seed(p);
    await p.evaluate(async () => { __test.meta.play('level-1'); await new Promise(r => setTimeout(r, 600)); });
    let q = await p.evaluate(() => ({ drop: !!__G.drop && !__G.drop.landed, can: __test.midsave.can(), writes: __test.midsave.stats.writes, waiting: !!__test.midsave.waiting() }));
    check('timing: nothing is kept under the parachute', q.drop && !q.can && q.writes === 0 && !q.waiting, q);
    await p.evaluate(() => { __G.drop.t = 99; }); await p.waitForTimeout(1500);
    q = await p.evaluate(() => ({ writes: __test.midsave.stats.writes, waiting: !!__test.midsave.waiting() }));
    check('timing: the first picture comes as soon as you have landed', q.writes >= 1 && q.waiting, q);
    const w0 = q.writes;
    await p.evaluate(() => __test.setMove(() => [0.1, -1, 0.3])); await p.waitForTimeout(11000);
    q = await p.evaluate(() => ({ writes: __test.midsave.stats.writes, ms: __test.midsave.stats.ms, every: __test.midsave.AUTOSAVE_EVERY }));
    check('timing: about one picture every 5 seconds while nothing happens', q.writes - w0 >= 2 && q.writes - w0 <= 4, { writes: q.writes - w0, avgMs: Math.round(q.ms / q.writes * 100) / 100 });
    const w1 = q.writes;
    await p.evaluate(() => { __test.setMove(null); __test.addPeople(['sci']); }); await p.waitForTimeout(900);
    q = await p.evaluate(() => ({ writes: __test.midsave.stats.writes, party: (__test.midsave.waiting().state.party || []).length }));
    check('timing: someone found is kept within a second', q.writes > w1 && q.party === 1, q);
    const w2 = q.writes;
    q = await p.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); const a = __test.midsave.stats.writes; window.dispatchEvent(new Event('pagehide')); const b = __test.midsave.stats.writes; delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); return { a, b }; });
    check('timing: hiding the page and leaving it each take a picture at once', q.a === w2 + 1 && q.b === w2 + 2, q);
    // a card stops pictures: the one from before it is the one kept
    q = await p.evaluate(async () => { __test.autoDismiss = false; __test.say('A card.'); await new Promise(r => setTimeout(r, 400)); const open = !!__test.message(), can = __test.midsave.can(), a = __test.midsave.stats.writes; __test.midsave.now(); const b2 = __test.midsave.stats.writes; __test.dismiss(); return { open, can, a, b: b2 }; });
    check('timing: no picture is taken behind a card', q.open && !q.can && q.a === q.b, q);
    check('timing: no page errors', errs.length === e0, errs.slice(e0, e0 + 3));
    await p.context().close();
  }

  // ----- the first play (the guided intro) -----
  if (!ONLY || 'intro'.includes(ONLY)) {
    const p = await mk(); const e0 = errs.length;
    await p.goto(URL); await p.evaluate(() => localStorage.clear()); await boot(p, false);
    await p.click('#start'); await p.waitForTimeout(500);
    await p.evaluate(() => { if (__G.drop) __G.drop.t = 99; });
    // the line that says how to walk (landing has no card), then walk a little
    const okCard = async () => { for (let i = 0; i < 40; i++) { if (await p.evaluate(() => !!__test.message())) { await p.waitForTimeout(450); await p.evaluate(() => document.getElementById('msgOk').click()); return true; } await p.waitForTimeout(100); } return false; };
    check('intro: the walking line comes, and no card', await p.waitForFunction(() => /walk/.test(__test.tut.hint() || '') && !__test.message(), null, { timeout: 6000 }).then(() => true, () => false));
    await p.evaluate(() => __test.setMove(() => [0, -1, 1])); await p.waitForTimeout(350); await p.evaluate(() => __test.setMove(null)); await p.waitForTimeout(200);
    let q = await p.evaluate(() => { __test.midsave.now(); const w = __test.midsave.waiting(); return { tut: !!__G.tut, seen: __G.tut && Object.keys(__G.tut.seen), hint: __G.tut && __G.tut.hint, w: !!w, intro: w && w.meta.intro, first: w && !!w.state.tut.first, x: __G.player.x, y: __G.player.y }; });
    check('intro: the first play is kept too', q.tut && q.w && q.intro && q.first, q);
    const before = q;
    await boot(p, false); await p.click('#start'); await p.waitForTimeout(300);
    check('intro: the card is offered on the way back in', await p.evaluate(() => __ui.menuPanel()) === 'resumeAsk');
    await p.click('#resumeYes'); await p.waitForTimeout(600);
    q = await p.evaluate(() => { const G = __G, t = G.tut; return { tut: !!t, seen: t && Object.keys(t.seen), hint: t && t.hint, hintShown: !document.getElementById('tutHint').hidden, mark: typeof (G.level.tutorial && G.level.tutorial.mark), first: t && (G.huts.includes(t.first) || G.cocoons.includes(t.first)), x: G.player.x, y: G.player.y, msg: __test.message(), beasts: G.beasts.length, held: t && t.heldBack, belt: G.belt }; });
    check('intro: it carries on where it was: same lessons had, the walking hint back, the arrow to the same person, no landing card again', q.tut && q.seen.join() === before.seen.join() && q.hint === before.hint && !!before.hint && q.hintShown && q.mark === 'function' && q.first && !q.msg && Math.abs(q.x - before.x) < 0.02, q);
    // walk on: the monster lesson still comes
    await p.evaluate(() => __test.setMove(() => [0, -1, 1]));
    let hold = null; for (let i = 0; i < 150 && !hold; i++) { await p.waitForTimeout(100); hold = await p.evaluate(() => __test.tut.hold() || (__test.message() ? 'card' : null)); }
    await p.evaluate(() => __test.setMove(null));
    q = await p.evaluate(() => ({ hold: __test.tut.hold(), msg: __test.message() && String(__test.message().text || __test.message()).slice(0, 60), seen: Object.keys(__G.tut.seen), can: __test.midsave.can(), beasts: __G.beasts.length }));
    check('intro: the monster lesson still comes after a resume', !!hold && q.beasts >= 1, q);
    // close the game in the middle of that lesson: the picture from before it is the one kept, and the lesson comes again
    const kept = await p.evaluate(() => { __test.midsave.now(); const w = __test.midsave.waiting(); return { can: __test.midsave.can(), seenInPicture: Object.keys(w.state.tut.seen) }; });
    check('intro: no picture is taken in the middle of a lesson', !kept.can, kept);
    await boot(p, false); await p.click('#start'); await p.waitForTimeout(300); await p.click('#resumeYes'); await p.waitForTimeout(400);
    await p.evaluate(() => __test.setMove(() => [0, -1, 1]));
    hold = null; for (let i = 0; i < 200 && !hold; i++) { await p.waitForTimeout(100); hold = await p.evaluate(() => __test.tut.hold() || (__test.message() ? 'card' : null)); }
    q = await p.evaluate(() => ({ hold: __test.tut.hold(), msg: __test.message() && String(__test.message().text || __test.message()).slice(0, 80), seen: Object.keys(__G.tut.seen), beasts: __G.beasts.length }));
    check('intro: a lesson cut off by closing the game is given again', !!hold, q);
    check('intro: no page errors', errs.length === e0, errs.slice(e0, e0 + 3));
    await p.context().close();
  }

  // ----- the intro replayed for practice is not kept; sizes on every level -----
  if (!ONLY || 'misc'.includes(ONLY)) {
    const p = await mk(); const e0 = errs.length;
    await seed(p, () => { const s = __test.meta.save(); s.levels['level-1'] = { saved: ['l1-sci'], taken: [], tries: 1, escapes: 1, bestTime: 0 }; __test.meta.persist(); });
    let q = await p.evaluate(async () => { __test.meta.replayIntro(); await new Promise(r => setTimeout(r, 500)); if (__G.drop) __G.drop.t = 99; await new Promise(r => setTimeout(r, 1500)); return { practice: __G.level.tutorial && __G.level.tutorial.practice, keeping: __test.midsave.keeping(), waiting: !!__test.midsave.waiting() }; });
    check('misc: the intro replayed for practice is not kept', q.practice && !q.keeping && !q.waiting, q);
    const sizes = {};
    for (const id of ['level-1', 'level-2', 'level-3', 'level-4', 'level-5']) {
      await seed(p); await playLevel(p, id);
      await p.evaluate(async () => { __test.addPeople(); __test.setMove(() => [0.3, -1, 1]); __test.speed = 4; await new Promise(r => setTimeout(r, 5000)); __test.speed = 1; __test.setMove(null); });
      const s = await snap(p); sizes[id] = { live: s.bytes, map: s.mapBytes, ms: Math.round(s.ms * 100) / 100, ok: s.ok };
    }
    const worst = Math.max(...Object.values(sizes).map(s => s.live + s.map));
    check('misc: a picture is well inside what RUN keeps comfortably (256 KiB a value)', worst < 200 * 1024 && Object.values(sizes).every(s => s.ok), sizes);
    // an old save (v2: before devices) still loads, with no mission waiting
    await p.goto(URL); await p.evaluate(() => { localStorage.clear(); localStorage.setItem('under-the-snow-demo', JSON.stringify({ saga: { v: 2, levels: { 'level-1': { saved: ['l1-sci', 'l1-mech'], taken: ['l1-pilot'], tries: 2, escapes: 1, bestTime: 300 } }, stock: { boosts: 4, lures: 6, sticks: 1 }, played: true, seen: {}, settings: {}, reunions: [] } })); });
    await boot(p); await p.click('#start'); await p.waitForTimeout(400);
    q = await p.evaluate(() => { const s = __test.meta.save(); return { v: s.v, saved: s.levels['level-1'].saved, taken: s.levels['level-1'].taken, stock: s.stock, open: __test.meta.open(), panel: __ui.menuPanel() }; });
    check('misc: an older save still loads and goes to the map', q.v === 3 && q.saved.length === 2 && q.taken.length === 1 && q.stock.lures === 6 && q.open.map && !q.panel, q);
    // a picture of another shape (an older or newer build's) is thrown away, not loaded
    await seed(p); await playLevel(p, 'level-1'); await snap(p);
    await p.evaluate(() => { __G.mode = 'meta'; const k = Object.keys(localStorage).find(x => /mission$/.test(x)); const o = JSON.parse(localStorage.getItem(k)); o.v = 999; localStorage.setItem(k, JSON.stringify(o)); });
    await boot(p); await p.click('#start'); await p.waitForTimeout(400);
    q = await p.evaluate(() => ({ panel: __ui.menuPanel(), open: __test.meta.open(), keys: Object.keys(localStorage).filter(k => /mission/.test(k)) }));
    check('misc: a picture of another shape is thrown away and the game goes on to the map', !q.panel && q.open.map && q.keys.length === 0, q);
    // one that can't be read (damaged): the same
    await seed(p); await playLevel(p, 'level-1'); await p.evaluate(() => __test.addPeople(['sci'])); await p.waitForTimeout(300); await snap(p);
    await p.evaluate(() => { __G.mode = 'meta'; const k = Object.keys(localStorage).find(x => /mission$/.test(x)); const o = JSON.parse(localStorage.getItem(k)); o.state.party[0].role = { $r: 'PEOPLE.nobody' }; localStorage.setItem(k, JSON.stringify(o)); });
    await boot(p); await p.click('#start'); await p.waitForTimeout(300); await p.click('#resumeYes'); await p.waitForTimeout(500);
    q = await p.evaluate(() => ({ open: __test.meta.open(), mode: __G.mode, keys: Object.keys(localStorage).filter(k => /mission/.test(k)) }));
    check('misc: a damaged picture drops you on the map instead of breaking the game', q.open.map && q.keys.length === 0, q);
    const warned = errs.splice(e0).filter(e => !/mission not resumed/.test(e));
    check('misc: no page errors (but the one warning for the damaged picture)', warned.length === 0, warned.slice(0, 3));
    await p.context().close();
  }
  console.log(`== ${n - fails} of ${n} passed`);
  await b.close();
})();
