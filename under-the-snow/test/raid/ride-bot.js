// o.raw: does not know the way past the rocks and through the trees, only what is close in front of it; o.wobble: how unsteady its hand is
// steers down the way: ahead along the lane, round what is near. o.skill: how far it looks (s); o.lapse: seconds between moments of not looking; o.pace
window.rideBot = (o = {}) => { const R = o2 => o2.r || (o2.rock ? 10.5 : 5.5) * o2.s, slope = __test.raid.slope; let blind = 0, last = 0, stuck = 0;
  const lane = y => 1300 + Math.sin(y / 1000) * 420 + Math.sin(y / 410) * 85;
  __test.setMove(() => { const G = __G, s = G.sled, p = G.player, W = G.raid; if (!s || !W || G.mode !== 'play') return null; const dt = Math.max(0, G.t - last); last = G.t; if (o.kit && G.hp < 45 && G.kits > 0) __test.useKit(); if (s.fall) return null;
    const steer = (tx, ty, pace, reach) => { const base = Math.atan2(ty - p.y, tx - p.x), td = Math.hypot(tx - p.x, ty - p.y); let best = base, bs = 1e9, bc = 0;
      for (let k = 0; k < 25; k++) { const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.13, c = Math.cos(a), n = Math.sin(a); let cl = Math.min(reach, td); for (const q of G.scenery) { const dx = q.x - p.x, dy = q.y - p.y, al = dx * c + dy * n; if (al > 0 && al < cl && Math.abs(dy * c - dx * n) < R(q) + 15) cl = al; } for (const h of G.huts) { const dx = h.x - p.x, dy = h.y - p.y, al = dx * c + dy * n; if (al > 0 && al < cl && Math.abs(dy * c - dx * n) < 62) cl = al; }
        const sc = Math.abs(a - base) * 1.1 + (1 - cl / Math.min(reach, td || 1)) * 3.2 + (s.on ? Math.abs(Math.atan2(Math.sin(a - s.a), Math.cos(a - s.a))) * 0.35 : 0); if (sc < bs) { bs = sc; best = a; bc = cl; } }
      if (o.wobble) best += Math.sin(G.t * 1.7) * o.wobble + Math.sin(G.t * 4.3) * o.wobble * 0.5;
      return [Math.cos(best), Math.sin(best), pace * (s.on && bc < reach * 0.5 ? 0.6 : 1)]; };
    if (!s.on) return steer(s.x, s.y, 1, 120);
    if (!G.party.find(f => f.role.id === 'sci').aboard) return null;
    const g = W.gate; if (!g.open && p.y < g.y + 330) return s.v > 60 && o.wait !== 'ride' ? null : p.y > g.y + 260 ? null : [0, 1, 0.3];
    if (o.stop && o.stop(p, W)) return null;
    if (W.inRange && !G.radio && !o.nocall) { __test.startRadio(); }
    const goal = G.radio ? { x: G.radio.x, y: G.radio.y } : { x: lane(1700), y: 1700 };      // (the pickup comes to where you called from)
    if (G.radio) { if (G.radio.heli || G.radio.t > G.radio.total - 6) return Math.hypot(goal.x - p.x, goal.y - p.y) < 40 ? null : steer(goal.x, goal.y, 0.8, 150); const a = Math.atan2(p.y - goal.y, p.x - goal.x) + 0.55, r = o.ring || 330; return steer(goal.x + Math.cos(a) * r, goal.y + Math.sin(a) * r, 1, 170); }
    blind -= dt; if (o.lapse && blind < -o.lapse * (0.5 + Math.random())) blind = 0.45; if (blind > 0) return [Math.cos(s.a), Math.sin(s.a), 1];
    if (Math.hypot(goal.x - p.x, goal.y - p.y) < 260) return steer(goal.x, goal.y, 0.8, 150);
    if (o.raw) { o.slow = s.v < 95 ? (o.slow || 0) + dt : 0; o.see = Math.max(0, (o.see || 0) - dt); if (o.slow > 1.5) o.see = 4; }      // (nose against a rock for a second and a half, it works out which way round)
    const ty = p.y - 210, w = o.raw && !(o.see > 0) ? null : slope.way(ty, lane(ty), p.x);      // (it goes for the way past an outcrop or through a stand once that is about 540 off: the headlight shows 700)
    return steer(w ? w.x : !g.open || Math.abs(p.y - g.y) > 300 ? lane(ty) : g.x, ty, o.pace || 1, Math.max(120, s.v * (o.skill || 1.25))); }); };
