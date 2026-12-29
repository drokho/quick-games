// A scripted BEGINNER for a level on the snowmobile, and a way to play whole missions without drawing them, run in the page
// (test/ferry-beginners.cjs). It sits on top of test/ferry-bot.js, which decides where to go; this one gets it wrong the
// way new players do: late, shaky, frightened, and forgetting what the buttons are for.
//   lag: seconds before a turn is acted on    shake: how far off its aim is (radians)    look: how far ahead it sees (seconds)
//   scare: chance of stopping dead when a leviathan comes for you, for `freeze` seconds    stray: share of the time it goes the wrong way
//   tool: chance of using a noisemaker or a boost each time one gets close (after `slow` seconds)    save: chance of throwing one for a
//   passenger who is held    heal: chance, every 4 seconds, of thinking of the health packs    guard: at the repair, rides round to
//   draw them off (chance, decided once a mission)
window.BEGINNERS = {
  usual:  { lag: 0.32, shake: 0.2, look: 0.95, lapse: 6, scare: 0.4, freeze: [0.8, 2.4], stray: 0.1, tool: 0.35, slow: [0.6, 1.3], save: 0.6, heal: 0.4, guard: 0.5 },
  shaky:  { lag: 0.45, shake: 0.32, look: 0.8, lapse: 4, scare: 0.65, freeze: [1.2, 3.2], stray: 0.18, tool: 0.2, slow: [0.9, 1.8], save: 0.4, heal: 0.25, guard: 0.3 },
  // the ones RUN's numbers show since the snowmobile update (2026-12-28 and 29): a crash every 15 seconds or so, never a boost, over
  // in 72 to 131 seconds with too few hits to have been caught for good. They stand still where nothing told them the cold kills.
  lost:   { lag: 0.5, shake: 0.42, look: 0.7, lapse: 3, scare: 0.75, freeze: [2.5, 7], stray: 0.3, tool: 0.15, slow: [1, 2.2], save: 0.3, heal: 0.4, guard: 0.3, dither: [1, 6] },
  bare:   { lag: 0.32, shake: 0.2, look: 0.95, lapse: 6, scare: 0.4, freeze: [0.8, 2.4], stray: 0.1, tool: 0, slow: [1, 1], save: 0, heal: 0, guard: 0.5 },
  steady: { lag: 0.2, shake: 0.08, look: 1.25, lapse: 12, scare: 0.08, freeze: [0.5, 1], stray: 0.02, tool: 0.75, slow: [0.35, 0.7], save: 0.9, heal: 0.9, guard: 0.9 }
};
window.beginner = kind => {
  const o = BEGINNERS[kind], T = __test, R = (a, b) => a + Math.random() * (b - a), set = T.setMove; let base = null;
  T.setMove = f => { base = f; }; ferryBot({ look: o.look, lapse: o.lapse, use: false, draw: Math.random() < o.guard, literal: true }); T.setMove = set;      // (literal: it does what the cards say, so it stands on a cocoon until it breaks)
  let next = 0, line = [], wob = 0, stop = 0, was = false, stray = 0, strayA = 0, strayAt = R(10, 30), fell = null, fixAt = 0, call = 0, healT = 4, plan = null, saveAt = null, held = null;
  set(() => {
    const G = __G, p = G.player, t = G.t; if (G.mode !== 'play') return null;
    let nd = 1e9, nb = null; for (const b of G.beasts) { const d = Math.hypot(b.x - p.x, b.y - p.y); if (d < nd) { nd = d; nb = b; } }
    const coming = !!nb && ['hunt', 'charge', 'lunge'].includes(nb.state) && nd < 230 && !G.inside;
    if (coming && !was) {
      if (Math.random() < o.scare) stop = t + R(...o.freeze);
      if (Math.random() < o.tool) plan = { at: t + R(...o.slow), boost: Math.random() < 0.35 };
    }
    was = coming;
    if (o.dither && fell && !G.sled.fall && !G.sled.on) stop = Math.max(stop, t + R(...o.dither));       // (looks about before walking back)
    fell = G.sled.fall;
    if (plan && t > plan.at) { if (plan.boost && G.boosts > 0) T.boost(); else if (G.lures > 0) T.throwLure(); plan = null; }
    if (G.seize && G.seize !== held) { held = G.seize; saveAt = Math.random() < o.save ? t + R(o.slow[0], o.slow[1]) + 0.8 : null; }
    if (saveAt && t > saveAt && G.seize && G.seize.t > 0) { saveAt = null; T.throwLure(); }
    healT -= 1 / 30; if (healT < 0) { healT = 4; if (G.hp < 55 && G.kits > 0 && Math.random() < o.heal) T.useKit(); }
    if (t > strayAt) { strayAt = t + R(12, 30); if (Math.random() < o.stray * 5) { stray = t + R(2, 5); strayA = R(0, 6.28); } }
    if (t >= next) { next = t + 0.1; wob = wob * 0.8 + R(-1, 1) * o.shake * 0.75; let m = base(); if (m && t < stray && G.sled.on) m = [Math.cos(strayA), Math.sin(strayA), 0.8]; if (m && G.sled.on) { const a = Math.atan2(m[1], m[0]) + wob; m = [Math.cos(a), Math.sin(a), m[2]]; } line.push({ t, m }); }
    // nobody left who can fly it, or mend it, or it has gone on too long: the radio, once they think of it. Then to where it comes down
    const gone = G.lost.includes('pilot') || G.lost.includes('mech'), all = G.party.length + G.lost.length === G.roles.length && G.party.every(f => f.safe);
    if (!G.radio && ((all && gone) || (G.fix.started && t - (fixAt = fixAt || t) > 80))) { call = call || t + R(6, 25); if (t > call) T.startRadio(); }
    if (G.radio && !G.sled.fall && t >= stop) { const dx = G.radio.x - p.x, dy = G.radio.y - p.y, d = Math.hypot(dx, dy); if (!G.sled.on && d > 200) { const a = G.sled.x - p.x, b = G.sled.y - p.y, e = Math.hypot(a, b) || 1; return [a / e, b / e, 1]; } return d < 45 ? null : [dx / d, dy / d, d < 200 ? 0.5 : 1]; }
    if (t < stop) return null;
    let m = null; const lag = G.sled.on ? o.lag : 0.08; while (line.length > 1 && line[1].t <= t - lag) line.shift(); if (line.length && line[0].t <= t - lag) m = line[0].m;
    return m;
  });
};
// One player: a new game, level 1 with the guided first play, tried up to `tries` times. Not drawn and not in real time.
window.playNew = async (kind, tries = 3, level = 'level-1') => {
  const { update } = await import('/src/level.js'), { setPaused } = await import('/src/core/loop.js'); setPaused(true);
  const T = __test, M = T.meta, s = M.save(), out = []; T.autoDismiss = true;
  const fresh = window.__fresh || (window.__fresh = JSON.stringify(s)); for (const k of Object.keys(s)) delete s[k]; Object.assign(s, JSON.parse(fresh));      // (a new game each time)
  s.tut = { done: level !== 'level-1', seen: {}, practice: false }; M.persist();
  if (window.__tune) window.__tune();
  for (let n = 0; n < tries; n++) {
    const before = M.lastChange(); M.play(level); await 0; beginner(kind);
    const G = __G, r = { find: null, home: null, home2: null, home4: null, crashes: 0, grabs: 0, downs: 0, fix: null }; let steps = 0, was = 0;
    while (G.mode !== 'over' && G.mode !== 'won' && G.mode !== 'meta' && steps++ < 30 * 900) {
      if (G.tut && G.tut.hold) { if (Math.random() < 0.85) T.throwLure(); const { tutTick } = await tick; tutTick(); if (G.tut.hold) { document.querySelector('#tutSkip, .tut-skip')?.click(); tutTick(); } if (G.tut.hold) G.tut.hold = null; }
      update(1 / 30);
      const safe = G.party.filter(f => f.safe).length;
      if (r.find === null && G.party.length) r.find = G.time;
      if (r.home === null && safe >= 1) r.home = G.time; if (r.home2 === null && safe >= 2) r.home2 = G.time; if (r.fix === null && G.fix.started) r.fix = G.time;
      if (G.sled && G.sled.crashes > was) { was = G.sled.crashes; if (G.sled.fall && G.sled.fall.why === 'monster') r.downs++; else r.crashes++; }
      r.safe = safe; r.hp = G.hp;
      if (steps % 3000 === 0) await new Promise(q => setTimeout(q));
    }
    for (let i = 0; i < 50 && M.lastChange() === before; i++) await new Promise(q => setTimeout(q, 5));
    const c = M.lastChange(); r.time = G.time; r.out = c === before ? 'stuck' : c.outcome; r.how = c && c.method; r.saved = c && c.saved ? c.saved.length : 0; r.lost = (G.lost || []).length; r.grabs = G.grabs; r.cause = G.cause; r.used = G.used && { ...G.used };
    out.push(r); if (r.out === 'escaped') break; if (r.out === 'stuck') break;           // (it never ended: the page is opened afresh, ferry-beginners.cjs)
  }
  return out;
};
const tick = import('/src/core/tutorial.js');
