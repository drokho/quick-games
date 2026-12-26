// Does everybody stay the same size? Run against a dev server:  npx vite --mode demo --port 4218 &  then
//   node test/size-check.cjs [http://localhost:4218/] [only]        (`only`: part of a run's name; LOG=file.json keeps every measurement)
// It watches what is really put on the game's canvas: every picture drawn for a person, how tall it came out, against
// how tall a person is at the camera's scale in that same frame. So the camera may zoom or cut as it likes and that is
// not counted, but a person drawn bigger or smaller than the frame before is. (The owner saw it on 2026-12-25: "the
// player and the other runners keep changing sizes they glitch back and forth from big to small": pictures left over
// from another zoom were drawn at the size they were made for.) Nothing in the game helps it or needs to know.
// Runs: levels 1, 3 and 5, walking, creeping and boosting with everyone in the line, while the screen is turned and
// resized or the picture is made less sharp under them (core/loop.js does that by itself on a slow phone); and the raid,
// from the first frame of its cutscene into the descent; and a supply run, being thrown off the snowmobile again and again. On an unsteady clock, always from a cold start, and once more
// each with the CPU slowed 4x. Needs the dev server (it imports a module).
const { chromium } = require('playwright');
const fs = require('fs');
const URL = process.argv[2] || 'http://localhost:4218/', ONLY = process.argv[3] || '', LOG = process.env.LOG;
const JUMP = 0.06;       // a change of more than this from one frame to the next (rounding to whole pixels is under 0.04)
const OFF = 0.08;        // further than this from a person's proper size
const log = {};
function watch() {
  // an unsteady clock: frames 8 to 45 ms apart, never regular
  let q = [], seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  window.__fno = 0;
  window.requestAnimationFrame = f => { q.push(f); return q.length; };
  const fire = () => { const c = q; q = []; window.__fno++; const t = performance.now(); c.forEach(f => { try { f(t); } catch (e) { setTimeout(() => { throw e; }); } }); setTimeout(fire, 8 + rnd() * 37); };
  setTimeout(fire, 20);
  // (called once the game is up) party/figure.js looks its own `at` up by who it is about to draw: that says who the next pictures on the canvas are
  window.__watchSizes = () => {
    const cv = document.getElementById('game'), ctx = cv.getContext('2d'), real = ctx.drawImage.bind(ctx), UNIT = 49 * 1.15 * 0.7;      // BOX up + down, FIG_SCALE, PERSON_SCALE
    let who = null; const out = window.__sizes = [];
    window.__fig.at = new Proxy({}, { get: (t, k) => { const m = ctx.getTransform(); who = { k: String(k), a: m.a, f: window.__fno }; return t[k]; } });
    const save = ctx.restore.bind(ctx);
    ctx.restore = () => { save(); who = null; };
    ctx.drawImage = (im, ...r) => {
      if (who && r.length === 2 && who.f === window.__fno) {
        const G = window.__G, m = ctx.getTransform(), x = m.a * r[0] + m.c * r[1] + m.e, y = m.b * r[0] + m.d * r[1] + m.f, sy = Math.hypot(m.c, m.d);
        // (someone being dragged off shrinks as they go under, the parachute grows: those are meant)
        const meant = G.mode !== 'play' || !!G.drop || (G.haul && G.haul.f.role.id === who.k) || (G.hauls || []).some(h => h.f.role.id === who.k) || (G.seize && G.seize.f.role.id === who.k);
        if (!meant) out.push([who.f, who.k, Math.round((x + im.width * sy / 2) / who.a), Math.round((y + im.height * sy) / who.a), +(im.height * sy / (UNIT * who.a)).toFixed(3), +who.a.toFixed(3), +G.t.toFixed(2), G.raid ? (G.raid.cine ? G.raid.phase : 'descent') : 'level', im.height]);
      }
      return real(im, ...r);
    };
  };
}
async function run(name, o) {
  if (ONLY && !name.includes(ONLY)) return true;
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true })).newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(watch);
  if (o.throttle) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: o.throttle });
  await p.goto(URL); await p.waitForFunction(() => window.__test && window.__test.meta, null, { timeout: 120000 });
  for (let i = 0; i < 40 && await p.evaluate(() => { const w = document.getElementById('warnOk'), up = !!w && w.offsetParent !== null; if (up) w.click(); return up; }); i++) await p.waitForTimeout(250);      // (the warning holds the game, and may not be listening yet)
  const done = async () => { const s = await p.evaluate(() => window.__sizes || []); await b.close(); return s; };
  let s;
  if (o.raid) {
    if (!await p.evaluate(() => !!(window.__test.raid && window.__test.raid.meta))) { await b.close(); console.log('skip ' + name + ' (no raid here)'); return true; }
    await p.evaluate(() => { __watchSizes(); __test.autoDismiss = true; __test.raid.meta.fakeFinished(); __test.meta.openBase(); });
    await p.waitForFunction(() => { const r = document.getElementById('mRaidNext'); return r && !r.hidden; }, null, { timeout: 240000 });
    await p.evaluate(() => { document.getElementById('mRaidNext').click(); });
    await p.waitForFunction(() => __G.mode === 'play' && __G.raid && !__G.raid.cine, null, { timeout: 30000 });
    await p.evaluate(() => { let n = 0; __test.setMove(() => { __G.hp = 100; if (++n === 120) { __G.boost = 3; __G.boostOf = 3; } return [Math.sin(__G.t) * 0.5, -1, 1]; }); });
    await p.waitForTimeout(o.throttle ? 16000 : 11000);
  } else if (o.sled) {
    // a supply run: ride into trees over and over, walk back and get on again (pictures of you are drawn only while you are off the machine)
    if (!await p.evaluate(() => !!window.__test.sledMeta)) { await b.close(); console.log('skip ' + name + ' (no supply runs here)'); return true; }
    await p.evaluate(() => {
      __watchSizes(); __test.autoDismiss = true; __test.raid.meta.fakeFinished(); __test.sledMeta.play(null, true); let t = 0;
      __test.setMove(() => {
        const G = __G, s = G.sled, p = G.player; if (!s) return null; G.warm = 100;
        if (s.on) { if (G.t - t > 2.5) { t = G.t; G.scenery.push({ x: s.x + Math.cos(s.a) * 60, y: s.y + Math.sin(s.a) * 60, s: 1, v: 0.5 }); s.v = 200; s.vx = Math.cos(s.a) * 200; s.vy = Math.sin(s.a) * 200; } return [Math.cos(s.a), Math.sin(s.a), 1]; }
        t = G.t; const dx = s.x - p.x, dy = s.y - p.y, d = Math.hypot(dx, dy) || 1; if (s.armed || d > 30) { G.scenery = G.scenery.filter(q => Math.hypot(q.x - p.x, q.y - p.y) > 120); } return [dx / d, dy / d, d > 40 ? 1 : 0.25];
      });
    });
    await p.waitForTimeout(o.throttle ? 20000 : 14000);
  } else {
    await p.evaluate(level => {
      __watchSizes(); __test.autoDismiss = true; __test.startMission({ ...__test.LEVELS.find(l => l.id === level) }, { drop: false, showResult: false });
      const G = __G; __test.addPeople(G.roles.map(r => r.id));
      __test.setMove(() => {
        G.beasts.forEach(m => { m.x = 9e4; m.y = 9e4; m.state = 'wander'; }); G.hp = 100; G.warm = 100;
        const n = Math.floor(G.t / 1.6), a = n % 8 * Math.PI / 4; G.boost = n % 3 === 1 ? 1 : 0; G.boostOf = 1;       // walk, boost, creep, round and round
        return [Math.cos(a), Math.sin(a), n % 3 === 2 ? 0.25 : 1];
      });
    }, o.level || 'level-1');
    await p.waitForTimeout(5000);
    if (o.sizes) for (const [w, h] of [[500, 900], [390, 780], [780, 390], [390, 780]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(3500); }
    else if (o.sharp) for (const q of [0.8, 0.6, 1]) { await p.evaluate(async q => (await import('/src/core/view.js')).setQuality(q), q); await p.waitForTimeout(3500); }      // what core/loop.js does by itself on a slow phone
    else await p.waitForTimeout(9000);
  }
  s = await done(); log[name] = s;
  // follow each person from frame to frame: the same kind of person, nearest to where they were
  const frames = new Map(); for (const e of s) { if (!frames.has(e[0])) frames.set(e[0], []); frames.get(e[0]).push(e); }
  const jumps = [], off = s.filter(e => Math.abs(e[4] - 1) > OFF), people = new Set(s.map(e => e[1])); let last = null;
  for (const [f, now] of frames) {
    if (last && f - last.f <= 2) for (const e of now) {
      const was = last.now.filter(q => q[1] === e[1]).sort((a, c) => Math.hypot(a[2] - e[2], a[3] - e[3]) - Math.hypot(c[2] - e[2], c[3] - e[3]))[0];
      if (was && Math.abs(was[4] - e[4]) > JUMP) jumps.push([e[7], e[1], e[6], was[4], e[4]]);
    }
    last = { f, now };
  }
  const bad = [];
  if (people.size < (o.sled ? 1 : 5) || frames.size < (o.sled ? 30 : 60)) bad.push(`only ${people.size} people in ${frames.size} frames were seen`);
  if (jumps.length) {
    const by = {}; for (const j of jumps) (by[j[0]] = by[j[0]] || []).push(j);
    for (const k in by) { const w = by[k].reduce((a, c) => (Math.abs(a[3] - a[4]) > Math.abs(c[3] - c[4]) ? a : c)); bad.push(`${k}: ${by[k].length} jumps in size, ${new Set(by[k].map(j => j[1])).size} people; the worst: ${w[1]} at ${w[2]} s went from ${w[3]} to ${w[4]} of their size`); }
  }
  if (off.length) bad.push(`${off.length} of ${s.length} pictures were the wrong size (${Math.min(...off.map(e => e[4]))} to ${Math.max(...off.map(e => e[4]))})`);
  if (o.raid) {
    // and nobody blinks: in the takes, how many frames in a row of people are broken by one with nobody at all
    const fs2 = [...frames.keys()].filter(f => frames.get(f)[0][7] === 'panic'), gaps = fs2.filter((f, i) => i && f - fs2[i - 1] > 1).length;
    if (gaps > 5) bad.push(`everybody vanished for a frame or more ${gaps} times during the takes`);
  }
  if (errs.length) bad.push('page errors: ' + errs.slice(0, 3).join('; '));
  console.log((bad.length ? 'FAIL ' : 'ok   ') + name + `  (${frames.size} frames, ${s.length} pictures of ${people.size} people)` + (bad.length ? '\n  ' + bad.join('\n  ') : ''));
  return !bad.length;
}
(async () => {
  let ok = true;
  for (const [name, o] of [['level 1, one screen size', {}],
    ['level 1, the screen turned and resized', { sizes: true }], ['level 1, the picture made less sharp', { sharp: true }],
    ['level 3, the screen turned and resized', { sizes: true, level: 'level-3' }], ['level 5, the picture made less sharp', { sharp: true, level: 'level-5' }],
    ['level 1, the screen turned and resized, CPU slowed 4x', { sizes: true, throttle: 4 }],
    ['raid: cutscene into the descent', { raid: true }], ['raid: cutscene into the descent, CPU slowed 4x', { raid: true, throttle: 4 }],
    ['supply run: thrown off and back on', { sled: true }], ['supply run: thrown off and back on, CPU slowed 4x', { sled: true, throttle: 4 }]]) ok = await run(name, o) && ok;
  if (LOG) fs.writeFileSync(LOG, JSON.stringify(log));
  process.exit(ok ? 0 : 1);
})();
