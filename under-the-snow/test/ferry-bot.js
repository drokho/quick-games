// A scripted player for a level on the snowmobile (sled/ferry.js), run in the page: ferryBot({ opts }).
//   look: how far ahead it sees (seconds of travel); lapse: seconds between moments of not looking; use: tools; draw: rides round to
//   pull leviathans off the repair; stay: () => true while it should stand still.
window.ferryBot = (o = {}) => {
  const look = o.look || 1.25; let chill = false, blind = 0, last = 0, bAt = -9, lAt = -9, off = 0, offT = 0, goal = null, ang = 0, round = null;
  const R = o => (o.rock ? 10.5 : 5.5) * o.s, doorX = h => h.x + ({ shed: -0.19, radio: -0.19 }[h.kind] || 0);
  __test.setMove(() => {
    const G = __G, s = G.sled, p = G.player; if (!s || G.mode !== 'play') return null;
    if (o.stay && o.stay()) return null;
    const dt = Math.max(0, G.t - last); last = G.t;
    const to = (x, y, k = 1) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy) || 1; return d < 2 ? null : [dx / d, dy / d, k]; };
    const g = G.garage, way = G.level.escape.type, box = (q, hw, d, x, y, r) => Math.abs(x - q.x) < hw + r && y > q.y - d - r && y < q.y - 1 + r * 0.6;
    const wall = (x, y, r) => (g.kind === 'garage' && box(g, 95, 46, x, y, r)) || (way === 'garage' && box(G.pad, 95, 46, x, y, r)) || (way === 'truck' && s.on && box({ x: G.pad.x, y: G.pad.y + 8 }, 84, 26, x, y, r));
    const oval = (o, x, y) => { const c = Math.cos(o.rot), n = Math.sin(o.rot), dx = x - o.x, dy = y - o.y; return ((dx * c + dy * n) / (o.rx + 12)) ** 2 + ((dy * c - dx * n) / (o.ry + 12)) ** 2 < 1; };
    const steer = (tx, ty, pace, r, reach) => {
      let best = null, bs = 1e9; const base = Math.atan2(ty - p.y, tx - p.x), td = Math.hypot(tx - p.x, ty - p.y);
      for (let k = 0; k < 27; k++) {
        const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.13, c = Math.cos(a), n = Math.sin(a); let clear = Math.min(reach, td);
        const disc = (x, y, q) => { const dx = x - p.x, dy = y - p.y, al = dx * c + dy * n, ac = Math.abs(-dx * n + dy * c); if (al > 0 && al < clear && ac < q + r) clear = al; };
        for (const q of G.scenery) disc(q.x, q.y, R(q));
        if (s.on) { for (const q of G.cocoons) if (!q.freed && td > 90) disc(q.x, q.y, 15); if (G.escape.id === 'helicopter' && td > 140) disc(G.pad.x, G.pad.y - 14, 28); }
        if (s.on && s.v > 60 && td > 60) { if (G.level.bumpy) { for (const q of G.bumps) if (!q.dug) disc(q.x, q.y, 6); for (const q of G.beasts) if (q.type === 'lurker' && (o.sharp ? Math.hypot(q.x - p.x, q.y - p.y) < 420 : q.seen > 0)) disc(q.x, q.y, 70); } if (G.lake) for (let k3 = 20; k3 < clear; k3 += 25) if (G.lake.thin.some(t => oval(t, p.x + c * k3, p.y + n * k3))) { clear = Math.max(k3, clear * 0.6); break; } }
        for (let k2 = 8; k2 < clear; k2 += 12) { const x = p.x + c * k2, y = p.y + n * k2; if (wall(x, y, r) || (!(s.on && td < 90) && G.huts.some(h => h !== G.inside && Math.abs(x - h.x) < 48 + r && Math.abs(y - h.y) < 38 + r))) { clear = k2; break; } }
        const sc = Math.abs(a - base) * 1.1 + (1 - clear / Math.min(reach, td || 1)) * 3.2 + (s.on ? Math.abs(Math.atan2(Math.sin(a - s.a), Math.cos(a - s.a))) * 0.35 : 0);
        if (sc < bs) { bs = sc; best = [a, clear]; }
      }
      return [Math.cos(best[0]), Math.sin(best[0]), pace * (s.on && best[1] < reach * 0.55 ? 0.6 : 1)];
    };
    let nd = 1e9, nb = null; for (const b of G.beasts) { const d = Math.hypot(b.x - p.x, b.y - p.y); if (d < nd) { nd = d; nb = b; } }
    const hunt = nb && ['hunt', 'charge', 'trail', 'strike'].includes(nb.state);
    if (o.use !== false) {
      if (G.seize && G.seize.t > 0.2 && !G.lure && !G.shot && !s.fall && G.t - lAt > 1) { lAt = G.t; if (G.lures > 0) __test.throwLure(); else __test.boost(); }
      if (s.on && hunt && nd < 130 && G.boosts > 0 && G.boost <= 0 && G.t - bAt > 3 && Math.random() < 0.06) { bAt = G.t; __test.boost(); }
      if (hunt && nd < 170 && G.lures > 1 && !G.lure && !G.shot && G.t - lAt > 7 && Math.random() < 0.03) { lAt = G.t; __test.throwLure(); }
      if (G.hp < 45 && G.kits > 0) __test.useKit();
    }
    if (s.fall) return null;
    const with_ = G.party.find(f => !f.safe && !f.atJob), out = [...G.huts.filter(h => h.role && !h.found), ...G.cocoons.filter(c => !c.freed)];
    if (s.locked) return g.t > 0 ? null : steer(g.x, g.y + (g.kind === 'garage' ? 20 : 0), o.creep ? 0.3 : 1, 5, 150);
    // everyone back: the job. Pull anything off the pad by riding round it, or just wait
    if (!with_ && !out.length && (G.fix.started && !G.fix.ready)) {
      if (!s.on) return steer(s.x, s.y, 1, 5, 150);
      if (o.draw === false || !G.beasts.some(b => Math.hypot(b.x - G.pad.x, b.y - G.pad.y) < 420)) return null;
      ang = Math.atan2(p.y - G.pad.y, p.x - G.pad.x) + 0.5; return steer(G.pad.x + Math.cos(ang) * 620, G.pad.y + Math.sin(ang) * 620, 1, 15, 260);
    }
    const home = with_ || !out.length;
    if (!s.on) {
      const c = G.cocoons.find(c => !c.freed && Math.hypot(c.x - p.x, c.y - p.y) < 130);
      if (G.warm < 22 && !o.literal) chill = true; else if (G.warm > 80) chill = false;
      if (c && !with_ && (chill || (hunt && nd < 150 && !o.literal))) { const a = Math.atan2(p.y - c.y, p.x - c.x) + 0.5, k = nb && nd < 200 ? Math.atan2(p.y - nb.y, p.x - nb.x) : a; return steer(p.x + Math.cos(nd < 200 ? k : a) * 90, p.y + Math.sin(nd < 200 ? k : a) * 90, chill ? 1 : 0.3, 5, 90); }
      if (c && !with_) return Math.hypot(c.x - p.x, c.y - p.y) < 10 ? null : to(c.x, c.y, 1);
      if (G.inside) { const h = G.inside; if (h.role && !h.found && !with_) return to(h.x, h.y); if (h.chest && !h.open) return to(h.x - 24, h.y - 14); const cx = doorX(h); return Math.abs(p.x - cx) > 3 && p.y < h.y + 40 ? to(cx, h.y + 14) : to(cx, h.y + 90); }
      const h = !with_ && G.huts.find(h => h.role && !h.found && Math.hypot(doorX(h) - p.x, h.y + 58 - p.y) < 130);
      if (h) { const cx = doorX(h); if (p.y < h.y + 36) return steer(h.x + (p.x < h.x ? -80 : 80), h.y + 90, 1, 5, 100); if (p.y < h.y + 50 && Math.abs(p.x - cx) > 9) return to(p.x, h.y + 70); return p.y > h.y + 46 && Math.abs(p.x - cx) > 3 ? to(cx, h.y + 56) : to(cx, h.y - 10); }
      if (!o.literal) return steer(s.x, s.y, 1, 5, 150);
      // on foot to the machine: round a building that stands between, by the side it is nearer to; the last bit straight (it may stand against a wall)
      const b = G.huts.find(h => [0.1, 0.25, 0.4, 0.55, 0.7, 0.85].some(k => Math.abs(p.x + (s.x - p.x) * k - h.x) < 50 && Math.abs(p.y + (s.y - p.y) * k - h.y) < 40));
      if (b) { if (!round || round.h !== b) round = { h: b, sd: s.x + p.x >= 2 * b.x ? 1 : -1 }; const cx = b.x + round.sd * 72; return Math.abs(p.x - cx) > 10 && Math.abs(p.y - b.y) >= 38 ? (Math.abs(p.y - b.y) < 46 ? to(p.x + round.sd * 40, b.y + Math.sign(p.y - b.y) * 60) : to(cx, p.y)) : to(cx, s.y); }
      round = null; return Math.hypot(s.x - p.x, s.y - p.y) < 130 ? to(s.x, s.y) : steer(s.x, s.y, 1, 5, 150);
    }
    if (with_ && !with_.aboard) return null;
    let tx, ty, near = 0;
    if (home) { tx = G.pad.x; ty = G.pad.y + 60; }
    else {
      if (!goal || !out.includes(goal)) goal = out.sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
      const h = goal, hut = !!h.kind; tx = hut ? doorX(h) : h.x; ty = h.y + (hut ? 88 : 50);
      if (p.y < h.y + 40 && Math.abs(p.x - h.x) < 300) { tx = h.x + (p.x < h.x ? -120 : 120); ty = h.y + 120; } else near = Math.hypot(tx - p.x, ty - p.y) + 1;
      if (near && near < 40) return null;
    }
    blind -= dt; if (blind < -(o.lapse || 1e9) * (0.5 + Math.random())) blind = 0.45;
    if (blind > 0) return [Math.cos(s.a), Math.sin(s.a), 1];
    const slow = near && near < 200 ? Math.max(0.3, near / 200 * 0.7) : 1;
    offT -= dt; if (offT < 0) { offT = 0.7 + Math.random(); off = hunt && nd < 120 ? (Math.random() < 0.5 ? -1 : 1) * 130 : 0; }
    return steer(tx - Math.sin(s.a) * off, ty + Math.cos(s.a) * off, slow, 15, Math.max(130, s.v * look));
  });
};
