// WHERE TO GO on a supply run: the signs round the edge of the screen (core/hud.js hands over to this one while G.sled is set).
//   - BASE, a yellow plate, always. The three nearest cabins you have not opened, a crate each. The snowmobile (S) when you are off it.
//     The two nearest leviathans that are not on the screen, a small red ! with no distance.
//   - A sign sits where a straight line from YOU to the place leaves the free part of the screen, so it points the true way
//     whatever the camera is doing. The free part is the screen without the bars at the top and the thumb buttons.
//   - None covers another: a later one is turned a few degrees round you until it is clear.
//   - A place that is on the screen has its sign standing on it instead.
import { G } from '../core/state.js';
import { H, W, ctx, onScreen } from '../core/view.js';
import { HUT_D } from '../world/buildings.js';
import { dist } from '../core/util.js';
import { MONSTERS } from '../registry.js';
import { clean } from '../core/look.js';
import { arrowKind } from '../monsters/alert.js';
import { tutSign, tutSled } from '../core/tutorial.js';
import { homeSign, rider } from './ferry.js';
import { gateAt } from './ride.js';
import { raidPick } from '../raid/descent.js';

// flashing: it is after you now (steady: Ansel hears it coming, or it is going for the repair)
const hot = b => (clean() ? arrowKind(b) === 'chase' : b.state === 'hunt');
const $ = id => document.getElementById(id);
export const EDGE = { side: 34, top: 122, foot: 40, near: 84, dx: 56, dy: 46, turn: 5, most: 75 };     // pixels, and degrees
let topNow = EDGE.top;                // where the free part of the screen starts (lower while the repair's or the radio's bar is up)
let boxes = [], boxAt = -1e9, boxKey = '', kept = [], signs = {};
// the buttons, looked up a few times a second (asking the page where things are is not free)
function buttons() {
  const t = performance.now(), key = W + 'x' + H;
  if (t - boxAt < 250 && key === boxKey) return boxes;
  boxAt = t; boxKey = key; boxes = [];
  for (const id of ['sledBtn', 'boost', 'throw', 'dev2', 'dev3', 'kit', 'stick', 'pauseBtn', 'radio']) { const e = $(id); if (!e || (id === 'stick' && e.classList.contains('float'))) continue; const r = e.getBoundingClientRect(); if (r.width && r.height && getComputedStyle(e).visibility !== 'hidden') boxes.push([r.left - 26, r.top - 32 - (id === 'sledBtn' && G.sled && G.sled.on && clean() ? 10 : 0), r.right + 26, r.bottom + 22]); }       // (the speed bar stands on Get off)
  if (!G.sled.fall && !boxes.some(b => b[0] > W - 190 && b[3] < H - 150)) boxes.push([W - 146, H - 280, W, H - 190]);      // (Get on comes and goes: its place is kept free)
  return boxes;
}
const inBox = (x, y) => { for (const b of boxes) if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) return true; return false; };
// from (px, py) the way `a`: the last free point before the edge of the screen or a button
function edgeAt(px, py, a) {
  const c = Math.cos(a), s = Math.sin(a); let k = 1e9;
  if (c > 1e-6) k = Math.min(k, (W - EDGE.side - px) / c); else if (c < -1e-6) k = Math.min(k, (EDGE.side - px) / c);
  if (s > 1e-6) k = Math.min(k, (H - EDGE.foot - py) / s); else if (s < -1e-6) k = Math.min(k, (topNow - py) / s);
  let out = false;                                             // (on a small screen you can be behind a button yourself)
  for (let r = 0; r < k; r += 4) { if (!inBox(px + c * r, py + s * r)) out = true; else if (out) { k = r - 4; break; } }
  if (inBox(px + c * k, py + s * k)) k = 0;
  return { x: px + c * k, y: py + s * k, r: k };
}
// A mountain level on the snowmobile (sled/ferry.js): the way out, the people still out there, the nearest building with a
// chest you have not opened. With someone behind you only the way out matters, so the people wait their turn off the screen.
function ferryTargets() {
  const p = G.player, s = G.sled, out = [], f = rider(), g = G.garage, T = tutSign;
  const add = q => { const t = T(q); if (t !== 'hide') out.push({ ...q, d: dist(q, p), pulse: t === 'pulse' || q.pulse }); };
  if (s.locked && g.kind !== 'garage') out.push({ id: 'sled', kind: 'sled', x: g.x, y: g.y, up: 44, d: dist(g, p), pulse: true });
  else if (s.locked) { out.push({ id: 'garage', kind: 'garage', x: g.x, y: g.y + 14, up: 84, d: dist(g, p), pulse: true }); }
  else {
    add({ id: 'home', kind: 'home', x: G.pad.x, y: G.pad.y, up: 74, pulse: !!f || (G.fix.ready && !G.radio) });
    if (!s.on && !s.fall && !s.over) out.push({ id: 'sled', kind: 'sled', x: s.x, y: s.y, up: 34, d: dist(s, p), pulse: tutSled() });
    if (!f) {
      const who = [...G.huts.filter(h => h.role && !h.found).map(h => ({ x: h.x, y: h.y + HUT_D / 2, up: 92, r: h.role })), ...(G.cocoons || []).filter(c => !c.freed).map(c => ({ x: c.x, y: c.y, up: 58, r: c.role, cocoon: true }))];
      who.sort((a, b) => dist(a, p) - dist(b, p)).forEach(q => add({ id: 'who-' + q.r.id, kind: 'who', x: q.x, y: q.y, up: q.up, col: q.r.color, letter: q.r.letter, cocoon: q.cocoon }));
    }
    const shut = G.huts.filter(h => h.chest && !h.open), score = h => dist(h, p) * (kept.includes(h) ? 0.85 : 1);
    kept = shut.sort((a, b) => score(a) - score(b)).slice(0, 1);
    for (const h of kept) if (dist(h, p) < 1500) add({ id: 'cabin' + G.huts.indexOf(h), kind: 'cabin', x: h.x, y: h.y + HUT_D / 2, up: 74 });
  }
  const bad = G.beasts.filter(b => arrowKind(b) && MONSTERS[b.type].marker(b) && dist(b, p) < 1200).sort((a, b) => dist(a, p) - dist(b, p)).slice(0, 2);
  bad.forEach(b => out.push({ id: 'beast' + G.beasts.indexOf(b), kind: 'beast', x: b.x, y: b.y, d: dist(b, p), hunting: hot(b) }));
  return out;
}
// the escape from the raided camp: where the radio reaches the base (then where the pickup lands), the gate while it is shut,
// your machine when you are off it, the giant, and the two nearest of the others
function raidTargets() {
  const p = G.player, s = G.sled, R = G.raid, out = [], q = G.radio || raidPick();
  out.push({ id: 'home', kind: 'home', word: G.radio ? 'PICKUP' : 'RADIO', x: q.x, y: q.y, up: 74, d: dist(q, p) });
  if (!R.gate.open && dist(R.gate, p) < 2600) out.push({ id: 'gate', kind: 'garage', word: 'GATE', x: R.gate.x, y: R.gate.y, up: 60, d: dist(R.gate, p) });
  if (!s.on && !s.fall && !s.over) out.push({ id: 'sled', kind: 'sled', x: s.x, y: s.y, up: 34, d: dist(s, p) });
  const bad = G.beasts.filter(b => arrowKind(b) && MONSTERS[b.type].marker(b) && dist(b, p) < 1200).sort((a, b) => (b.type === 'giant') - (a.type === 'giant') || dist(a, p) - dist(b, p)).slice(0, 3);
  bad.forEach(b => { const m = MONSTERS[b.type].marker(b); out.push({ id: 'beast' + G.beasts.indexOf(b), kind: 'beast', x: m.x, y: m.y, d: dist(m, p), hunting: b.type === 'giant' || hot(b) }); });
  return out;
}
function targets() {
  if (G.sled.raid) return raidTargets();
  if (G.sled.ferry) return ferryTargets();
  const p = G.player, s = G.sled, out = [], g = gateAt(), shut = G.huts.filter(h => h.chest && !h.open);
  out.push({ id: 'base', kind: 'base', x: g.x, y: g.y, up: 58, d: dist(g, p) });
  // the three nearest; one already shown is let go only for one that is clearly nearer, so they do not swap to and fro
  const score = h => dist(h, p) * (kept.includes(h) ? 0.85 : 1);
  kept = shut.sort((a, b) => score(a) - score(b)).slice(0, 3);
  for (const h of kept.slice().sort((a, b) => dist(a, p) - dist(b, p))) out.push({ id: 'cabin' + G.huts.indexOf(h), kind: 'cabin', x: h.x, y: h.y + HUT_D / 2, up: 74, d: dist(h, p) });
  if (!s.on && !s.fall) out.push({ id: 'sled', kind: 'sled', x: s.x, y: s.y, up: 34, d: dist(s, p) });
  const bad = G.beasts.filter(b => arrowKind(b) && MONSTERS[b.type].marker(b) && dist(b, p) < 1200).sort((a, b) => dist(a, p) - dist(b, p)).slice(0, 2);
  bad.forEach(b => out.push({ id: 'beast' + G.beasts.indexOf(b), kind: 'beast', x: b.x, y: b.y, d: dist(b, p), hunting: hot(b) }));
  return out;
}
// where every sign goes this frame: [{ id, kind, x, y, ang (the true way), off (how far round it was turned, radians), on (standing on the place), metres }]
const up = id => { const e = $(id); return !!e && e.classList.contains('on'); };
export function placeSigns() {
  buttons(); topNow = EDGE.top + (G.sled.ferry ? 6 : G.sled.raid ? 28 : 0) + (G.sled.ferry || G.sled.raid ? (up('fixbar') ? 60 : 0) + (up('radiobar') ? 60 : 0) : 0);
  let [px, py] = onScreen(G.player.x, G.player.y); py -= 8;
  px = Math.max(EDGE.side + 2, Math.min(W - EDGE.side - 2, px)); py = Math.max(topNow + 2, Math.min(H - EDGE.foot - 2, py));
  const out = [], was = signs; signs = {};
  const clear = (x, y) => out.every(o => Math.abs(o.x - x) >= EDGE.dx || Math.abs(o.y - y) >= EDGE.dy);
  for (const t of targets()) {
    const [sx, sy] = onScreen(t.x, t.y), ang = Math.atan2(sy - py, sx - px), q = { id: t.id, kind: t.kind, ang, off: 0, metres: Math.round(t.d / 10), hunting: t.hunting, col: t.col, letter: t.letter, cocoon: t.cocoon, pulse: t.pulse, word: t.word };
    if (sx >= EDGE.side && sx <= W - EDGE.side && sy >= topNow && sy <= H - EDGE.foot) {
      if (t.kind === 'beast') continue;                       // (you can see it)
      q.on = true; q.x = sx; q.y = Math.max(topNow, sy - t.up); for (let n = 0; n < 30 && inBox(q.x, q.y) && q.y > topNow; n++) q.y -= 8; if (clear(q.x, q.y)) out.push(q); continue;
    }
    const first = was[t.id] && was[t.id].off < 0 ? -1 : 1;
    for (let n = 0; n <= (t.kind === 'base' || t.kind === 'home' || t.kind === 'garage' || t.kind === 'sled' ? 180 : EDGE.most) / EDGE.turn * 2; n++) {
      const off = (n % 2 ? first : -first) * Math.ceil(n / 2) * EDGE.turn * Math.PI / 180, e = edgeAt(px, py, ang + off);
      if (e.r < EDGE.near || !clear(e.x, e.y)) continue;
      q.x = e.x; q.y = e.y; q.off = off; out.push(q); signs[t.id] = q; break;
    }
  }
  return out;
}
export function drawSigns() {
  const list = placeSigns();
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  for (const q of list.slice().reverse()) {
    const a = q.on ? Math.PI / 2 : q.ang, base = q.kind === 'base' || q.kind === 'home' || q.kind === 'garage', beast = q.kind === 'beast';
    const word = q.word || (q.kind === 'garage' ? 'GARAGE' : q.kind === 'home' ? homeSign() : 'BASE'), wide = word.length > 5 ? 34 : 25;
    const col = base ? '#f7b733' : beast ? '#c8322b' : q.kind === 'sled' ? '#d65c1c' : q.kind === 'who' ? q.col : '#1d7f8c', R = beast ? 10 : 14, bob = q.on ? Math.sin(performance.now() / 260) * 3 : 0;
    if (base && !q.on) q.x = Math.max(wide + 8, Math.min(W - wide - 8, q.x));       // (a long word stays on the screen)
    ctx.save(); ctx.translate(q.x, q.y + bob); ctx.globalAlpha = beast ? (q.hunting ? 0.7 + 0.3 * Math.sin(performance.now() / 90) : clean() ? 0.8 : 0.5) : 1;
    if (q.pulse) { const k = 0.5 + 0.5 * Math.sin(performance.now() / 170); ctx.save(); ctx.globalAlpha = 0.55 - 0.4 * k; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, 0, 30 + 12 * k, 0, 7); ctx.fill(); ctx.restore(); ctx.scale(1.08 + 0.12 * k, 1.08 + 0.12 * k); }
    // the point, on the side it points to
    const ex = base ? Math.min((wide + 2) / Math.max(0.01, Math.abs(Math.cos(a))), 13 / Math.max(0.01, Math.abs(Math.sin(a)))) : R;
    ctx.save(); ctx.rotate(a); ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = beast ? 1.5 : 2; ctx.beginPath(); ctx.moveTo(ex - 3, -8); ctx.lineTo(ex + (beast ? 8 : 11), 0); ctx.lineTo(ex - 3, 8); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    ctx.fillStyle = col; ctx.strokeStyle = '#fff'; ctx.lineWidth = beast ? 1.5 : 2; ctx.beginPath();
    if (base) ctx.roundRect(-wide, -12, wide * 2, 24, 7); else ctx.arc(0, 0, R, 0, 7);
    ctx.fill(); ctx.stroke();
    if (base) { ctx.fillStyle = '#1b2430'; ctx.font = '900 13px system-ui, sans-serif'; ctx.fillText(word, 0, 1); }
    else if (q.kind === 'who') {
      ctx.fillStyle = '#fff'; ctx.font = '900 14px system-ui, sans-serif'; ctx.fillText(q.letter, 0, 1);
      if (q.cocoon) { ctx.fillStyle = '#eef4fa'; ctx.strokeStyle = '#5d7595'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(11, -11, 6, 7.5, 0.35, 0, 7); ctx.fill(); ctx.stroke(); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(9, -16); ctx.lineTo(12, -12); ctx.lineTo(10, -10); ctx.lineTo(13, -6); ctx.stroke(); }
    }
    else if (q.kind === 'cabin') { ctx.lineWidth = 2; ctx.strokeRect(-6.5, -4, 13, 9.5); ctx.beginPath(); ctx.moveTo(-6.5, -0.5); ctx.lineTo(6.5, -0.5); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(-1.6, -2, 3.2, 3.4); }
    else { ctx.fillStyle = '#fff'; ctx.font = `900 ${beast ? 12 : 14}px system-ui, sans-serif`; ctx.fillText(beast ? '!' : 'S', 0, 1); }
    // how far, under it, or over it if it points down
    if (!beast && !(q.on && q.metres < 12)) { const y = Math.sin(a) > 0.5 ? -(base ? 21 : 23) : base ? 21 : 23; ctx.font = '800 12px system-ui, sans-serif'; ctx.strokeStyle = 'rgba(16,24,36,.85)'; ctx.lineWidth = 3.5; ctx.strokeText(q.metres + ' m', 0, y); ctx.fillStyle = '#fff'; ctx.fillText(q.metres + ' m', 0, y); }
    ctx.restore();
  }
  ctx.restore();
  return list;
}
