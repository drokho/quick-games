// Helpers for the scripts that go through the first play the way a player does. They run against a dev server:
//   npx vite --mode demo --port 4270 &   URL=http://localhost:4270/ node test/play/first-ride.cjs 390x780      (SHOTS=folder keeps screenshots)
const { chromium } = require('playwright');
exports.open = async function (size, opts = {}) {
  const [W, H] = size.split('x').map(Number);
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: opts.dsf || 1, hasTouch: true });
  const p = await ctx.newPage();
  await p.addInitScript(() => { window.__ctl = 0; setInterval(() => { try { const box = document.getElementById('msg'), c = box && box.classList.contains('on') && box.querySelector('.msgCard'); const t = c && c.textContent; if (t && /move and resize/.test(t)) { if (!window.__ctlOn) { window.__ctlOn = true; window.__ctl++; } } else window.__ctlOn = false; } catch (e) {} }, 60); });
  const errs = []; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  if (opts.save) await p.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('under-the-snow-demo', s); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(opts.save));
  const T = { p, b, W, H, errs, fails: 0, n: 0 };
  T.load = async () => { await p.goto((opts.url || process.env.URL || 'http://localhost:4270/') + (opts.query || '')); await p.waitForTimeout(700); await p.click('#warnOk'); await p.waitForTimeout(250); };
  T.arrows = () => p.evaluate(() => __test.trackerArrows().filter(a => !String(a.id).startsWith('beast')).map(a => ({ id: a.id, pulse: a.pulse, x: a.x, y: a.y })));
  T.ev = (f, a) => p.evaluate(f, a);
  T.check = (name, ok, extra) => { T.n++; if (!ok) T.fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) + ']' : '')); };
  // the line low on the screen (it stops nothing): waits for it; and where it is, for checking it covers nothing it is about
  T.hint = () => p.evaluate(() => { const e = document.getElementById('tutHint'); return e && !e.hidden && !e.classList.contains('off') ? e.textContent : null; });
  T.waitHint = async (re, ms = 9000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const h = await T.hint(); if (h && re.test(h)) return h; await p.waitForTimeout(50); } return null; };
  T.hintBox = () => p.evaluate(() => { const r = document.getElementById('tutHint').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });
  T.shot = async name => { if (!process.env.SHOTS) return; await p.waitForTimeout(200); await p.screenshot({ path: `${process.env.SHOTS}/${opts.prefix || 's'}-${name}.png` }); };
  T.msg = () => p.evaluate(() => { const m = __test.message(); return m ? (m.text || m) : null; });
  T.waitMsg = async (re, ms = 20000, other) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const m = await T.msg();
      if (m && (!re || re.test(m))) return m;
      if (m) { if (other) await other(m); else console.log('   (card passed: ' + m.slice(0, 70).replace(/\n/g, ' ') + ')'); await T.ok(); }
      await p.waitForTimeout(80);
    }
    return null;
  };
  T.ok = async () => { await p.waitForTimeout(420); await p.evaluate(() => { const b = document.getElementById('msgOk'); if (b && __test.message()) b.click(); }); await p.waitForTimeout(120); };
  T.tapEl = async id => { const c = await p.evaluate(i => { const r = document.getElementById(i).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }, id); await p.touchscreen.tap(c[0], c[1]); await p.waitForTimeout(150); };
  T.topAt = id => p.evaluate(i => { const r = document.getElementById(i).getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e ? (e.closest('button') || e).id : null; }, id);
  T.waitHold = async (kind, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await p.evaluate(() => __test.tut.hold()) === kind) return true; const m = await T.msg(); if (m) { console.log('   (card passed: ' + m.slice(0, 70).replace(/\n/g, ' ') + ')'); await T.ok(); } await p.waitForTimeout(80); } return false; };
  T.frozen = async () => { const a = await p.evaluate(() => __G.t); await p.waitForTimeout(450); return (await p.evaluate(() => __G.t)) === a; };
  T.walkTo = (x, y) => p.evaluate(([x, y]) => { window.__goal = { x, y }; __test.setMove(G => { const g = window.__goal; if (!g) return null; const dx = g.x - G.player.x, dy = g.y - G.player.y, d = Math.hypot(dx, dy); return d < 4 ? null : [dx / d, dy / d, 1]; }); }, [x, y]);
  T.stop = () => p.evaluate(() => { window.__goal = null; });
  T.monstersAway = () => p.evaluate(() => { for (const m of __G.beasts) { m.x = __G.player.x < 2200 ? 4200 : 200; m.y = 300; m.hist = []; m.trail = []; m.state = 'wander'; m.rest = 30; m.wp = null; m.hunting = false; } });
  T.place = (x, y) => p.evaluate(([x, y]) => { const G = __G; G.player.x = x; G.player.y = y; G.path = [{ x, y: y + 200 }, { x, y }]; G.party.forEach((f, i) => { f.x = x; f.y = y + (i + 1) * 22; }); }, [x, y]);
  T.end = async () => { T.check('no page errors', T.errs.length === 0, T.errs.slice(0, 3)); console.log(`== ${T.n - T.fails} of ${T.n} passed`); await b.close(); };
  return T;
};
