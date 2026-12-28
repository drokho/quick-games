// Two things the raid shows that the engine does not draw by itself; nothing here reads the save or decides anything.
//   paintGiant(width)                                       the giant leviathan, painted large (raid/camp.js brings it up)
//   playArrival(root, { cast, lost, others, onDone })       the field report, the flight out, the base, the briefing
import { photoImg } from '../photos.js';
import { el } from '../ui.js';
import arrivalArt from '../../art/gen/arrival.webp';
import baseArt from '../../art/gen/base.webp';
import worldArt from '../../art/gen/world.webp';

const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// THE GIANT, painted to look like the monster on the first title card (art/card-key-art.png): a long wedge of a head that comes to
// a point, a mouth of small pale teeth and a pale lower jaw, great blade fins down its back, snow and ice caked on it.
// THE PROFILE ONLY EVER GETS THICKER GOING BACK (the owner, 27 Dec 2026: it was "thicker at what would be the eyebrow than
// behind it, and headed toward the back it tapers, so it looks really weird"). `top` and `bot` each climb from the nose, fast
// along the snout, slowly past the hinge, and never come down again: no brow, no pinch, a neck thicker than the skull. The
// lower jaw follows the same `bot`, so with the mouth shut the chin runs into the throat without a step. The far end of the
// picture (the first 5% or so) is a plain stub: the hole always hides it.
// Painted once, large, lying on its side with the head at the right, and reduced (the house rule). The lower jaw is a
// piece of its own so the mouth can open. Returns { body, jaw: { c, ox, oy, hx, hy } } (hx, hy: the hinge, in body pixels;
// skin: where the throat ends, and the point under the jaw, from the hinge, that the loose skin of the throat runs to when it opens).
export function paintGiant(W) {
  const U = 1000, H = 760, k = W / U, mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * 2); c.height = Math.ceil(h * 2); const g = c.getContext('2d'); g.scale(2 * k, 2 * k); g.lineJoin = 'round'; g.lineCap = 'round'; return [c, g]; };
  const half = c => { const o = document.createElement('canvas'); o.width = Math.ceil(c.width / 2); o.height = Math.ceil(c.height / 2); const g = o.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; };
  const R = rnd(5), cy = 400, HX = 728, HY = cy + 30;          // (the spine is 20 below the middle of the picture: room above for the fins; HX, HY the hinge)
  const back = xx => Math.max(0, 1000 - xx);
  const top = xx => cy - 5 - 152 * (1 - Math.exp(-back(xx) / 205));
  const bot = xx => cy + 12 + 126 * (1 - Math.exp(-Math.max(0, 985 - xx) / 165));
  const lip = xx => HY - (xx - HX) * 0.085 + Math.sin(Math.max(0, Math.min(1, (xx - HX) / 272)) * Math.PI) * 5;      // the edge of the upper jaw
  const PALE = (g, y0, y1) => { const q = g.createLinearGradient(0, y0, 0, y1); q.addColorStop(0, '#87918a'); q.addColorStop(0.45, '#6c7876'); q.addColorStop(1, '#3b4650'); return q; };
  const [bc, g] = mk(W, H * k);
  // the body and the upper jaw: along the back to the nose, back along the lip to the corner of the mouth, round the cheek into the throat
  const outline = () => {
    g.beginPath(); g.moveTo(-4, top(0)); for (let xx = 0; xx <= 992; xx += 8) g.lineTo(xx, top(xx)); g.quadraticCurveTo(1001, cy - 4, 998, lip(996));
    for (let xx = 992; xx >= HX + 8; xx -= 8) g.lineTo(xx, lip(xx)); g.quadraticCurveTo(HX - 8, HY + 2, HX - 14, HY + 26); g.quadraticCurveTo(HX - 30, bot(HX) - 22, HX - 84, bot(HX - 84));
    for (let xx = HX - 92; xx >= -4; xx -= 8) g.lineTo(xx, bot(xx)); g.closePath();
  };
  // fins first (behind the back's edge): raked back, the leading edge full, the trailing edge hollow, snow on the leading edge
  const fin = (fx, fh, fw) => {
    const bx = fx + fw * 0.5, rx = fx - fw * 0.45, tx = fx - fw * 0.95, ty = top(fx) - fh;
    const gr = g.createLinearGradient(bx, top(bx), tx, ty + fh * 0.5); gr.addColorStop(0, '#33445e'); gr.addColorStop(0.5, '#212d3f'); gr.addColorStop(1, '#141c29');
    const shape = () => { g.beginPath(); g.moveTo(bx, top(bx) + 8); g.bezierCurveTo(fx + fw * 0.1, top(fx) - fh * 0.62, fx - fw * 0.5, ty + fh * 0.1, tx, ty); g.bezierCurveTo(fx - fw * 0.62, ty + fh * 0.42, fx - fw * 0.5, top(rx) - fh * 0.2, rx, top(rx) + 8); g.closePath(); };
    g.fillStyle = gr; shape(); g.fill();
    g.save(); shape(); g.clip();
    g.strokeStyle = 'rgba(8,12,18,.45)'; g.lineWidth = 1.6; for (let i = 1; i < 6; i++) { const q = i / 6; g.beginPath(); g.moveTo(bx - (bx - rx) * q, top(fx) + 8); g.quadraticCurveTo(fx - fw * (0.2 + 0.4 * q), top(fx) - fh * 0.5, tx + fw * 0.12 * (1 - q), ty + fh * (0.12 + 0.3 * q)); g.stroke(); }
    const ft = g.createLinearGradient(0, top(fx) + 8, 0, top(fx) - fh * 0.4); ft.addColorStop(0, 'rgba(8,12,18,.6)'); ft.addColorStop(1, 'rgba(8,12,18,0)'); g.fillStyle = ft; g.fillRect(tx, ty, fw * 1.6, fh + 20);
    g.restore();
    g.strokeStyle = 'rgba(176,196,222,.6)'; g.lineWidth = 5; g.beginPath(); g.moveTo(bx - 4, top(bx) - 2); g.bezierCurveTo(fx + fw * 0.1, top(fx) - fh * 0.62, fx - fw * 0.5, ty + fh * 0.1, tx, ty); g.stroke();
  };
  fin(560, 196, 200); fin(368, 176, 180); fin(196, 150, 160);
  // the body: slate blue along the back going dark down the flank, then the pale underside below a clean line
  const body = g.createLinearGradient(0, cy - 158, 0, cy + 90); body.addColorStop(0, '#3e5170'); body.addColorStop(0.3, '#27354a'); body.addColorStop(0.7, '#141c29'); body.addColorStop(1, '#0f151f');
  g.fillStyle = body; outline(); g.fill();
  g.save(); outline(); g.clip();
  const seam = () => { g.beginPath(); g.moveTo(-6, cy + 78); g.bezierCurveTo(300, cy + 74, 560, cy + 66, HX - 4, HY + 2); };
  g.fillStyle = PALE(g, cy + 30, cy + 142); seam(); g.lineTo(HX + 4, cy + 200); g.lineTo(-6, cy + 200); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(8,12,18,.6)'; g.lineWidth = 4; seam(); g.stroke();
  // folds along the throat, and the hide: long scars, and the flank catching a little light where it rounds over
  g.strokeStyle = 'rgba(26,34,40,.42)'; g.lineWidth = 1.8; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(120 + i * 40, cy + 90 + i * 8); g.bezierCurveTo(360, cy + 90 + i * 8, 560, cy + 84 + i * 8.5, HX - 22 - i * 2, HY + 20 + i * 13); g.stroke(); }
  for (let i = 0; i < 90; i++) { const xx = R() * 940, t = top(xx), yy = t + 34 + R() * Math.max(4, cy + 22 - t - 34), ln = 24 + R() * 80; g.strokeStyle = i % 3 ? 'rgba(150,176,210,.11)' : 'rgba(6,9,14,.3)'; g.lineWidth = 1 + R(); g.beginPath(); g.moveTo(xx, yy); g.quadraticCurveTo(xx + ln * 0.5, yy + (R() - 0.5) * 7, xx + ln, yy + (xx > 700 ? ln * 0.14 : 0)); g.stroke(); }
  for (let w = 9; w > 0; w--) { g.strokeStyle = 'rgba(128,158,198,.022)'; g.lineWidth = w * 12; g.beginPath(); for (let xx = -10; xx <= 1000; xx += 10) { const yy = top(xx) + 22 + back(xx) * 0.02; if (xx < 0) g.moveTo(xx, yy); else g.lineTo(xx, yy); } g.stroke(); }
  g.restore();
  // the lip, the gum under it, the teeth: small and even, like a saw
  const along = (x0, x1, dy) => { for (let xx = x0; x0 < x1 ? xx <= x1 : xx >= x1; xx += x0 < x1 ? 8 : -8) g.lineTo(xx, lip(xx) + dy); };
  g.fillStyle = '#3a0f14'; g.beginPath(); g.moveTo(HX, HY); along(HX, 992, -2); g.lineTo(990, lip(990) + 3); along(984, HX, 9); g.closePath(); g.fill();
  g.strokeStyle = '#06090d'; g.lineWidth = 4; g.beginPath(); g.moveTo(HX - 6, HY + 3); along(HX, 994, -1); g.stroke();
  g.fillStyle = '#e4dfcf'; for (let i = 0; i < 25; i++) { const q = i / 24, xx = HX + 20 + q * 232, yy = lip(xx) + 3, th = 10 + (i % 2) * 3 - q * 2; g.beginPath(); g.moveTo(xx - 4.4, yy); g.lineTo(xx + 0.6, yy + th); g.lineTo(xx + 4.4, yy); g.closePath(); g.fill(); }
  // the eye: small, set back over the corner of the mouth in a shallow dark socket, a hard glint
  { const ex = 800, ey = cy - 24, sg = g.createRadialGradient(ex, ey, 3, ex, ey, 26); sg.addColorStop(0, 'rgba(5,8,12,.75)'); sg.addColorStop(1, 'rgba(5,8,12,0)'); g.fillStyle = sg; g.beginPath(); g.ellipse(ex, ey, 26, 15, 0.2, 0, 7); g.fill();
    g.fillStyle = '#05080c'; g.beginPath(); g.ellipse(ex, ey, 7.5, 5.5, 0.2, 0, 7); g.fill(); g.fillStyle = '#c3d2e4'; g.beginPath(); g.arc(ex + 2, ey - 2, 1.8, 0, 7); g.fill(); }
  // snow lying along the back, the same depth all the way and thinning out over the snout, with a broken lower edge; and
  // crusts of it further down the flank
  const depth = xx => Math.min(1, Math.max(0, (915 - xx) / 260)), edge = []; { let v = 0.5; for (let xx = -6; xx <= 930; xx += 9) { v = Math.min(1, Math.max(0, v + (R() - 0.5) * 0.55)); edge.push([xx, top(xx) + (9 + 22 * v) * depth(xx)]); } }
  const cap = (dy, style) => { g.fillStyle = style; g.beginPath(); g.moveTo(-6, top(0) - 6); for (let xx = 0; xx <= 930; xx += 14) g.lineTo(xx, top(xx) - (2.5 + R() * 3) * depth(xx)); for (let i = edge.length - 1; i >= 0; i--) { const q = edge[i], n = edge[Math.max(0, i - 1)]; g.quadraticCurveTo(q[0], q[1] + dy, (q[0] + n[0]) / 2, (q[1] + n[1]) / 2 + dy); } g.closePath(); g.fill(); };
  cap(6, 'rgba(8,13,22,.42)');
  const sn = g.createLinearGradient(0, cy - 162, 0, cy - 70); sn.addColorStop(0, '#c3d1e4'); sn.addColorStop(0.5, '#93a8c5'); sn.addColorStop(1, '#6f86a6'); cap(0, sn);
  for (let i = 0; i < 30; i++) { const xx = R() * 760, d = 44 + R() * R() * 95, w = 5 + R() * 20; if (top(xx) + d > cy + 20) continue; g.fillStyle = `rgba(150,172,202,${0.36 - d * 0.002})`; g.beginPath(); g.moveTo(xx - w, top(xx) + d); g.quadraticCurveTo(xx - w * 0.3, top(xx) + d - 5 - R() * 4, xx + w, top(xx) + d + 1); g.quadraticCurveTo(xx + w * 0.2, top(xx) + d + 5 + R() * 5, xx - w, top(xx) + d); g.fill(); }
  // the lower jaw: pale, long, one line with the throat; its back end stays behind the cheek and the skin of the throat whichever way it swings
  const JB = 40, JT = 14, JW = JB + 262, JH = 150, [jc, j] = mk(JW * k, JH * k), X = xx => xx - HX + JB, YJ = yy => yy - HY + JT;
  j.fillStyle = PALE(j, YJ(cy + 30), YJ(cy + 142)); j.beginPath(); j.moveTo(X(HX - 30), YJ(HY)); for (let xx = HX; xx <= 980; xx += 8) j.lineTo(X(xx), YJ(lip(xx)) + 3); j.quadraticCurveTo(X(992), YJ(lip(984)) + 5, X(978), YJ(bot(972)));
  for (let xx = 968; xx >= HX - JB + 4; xx -= 8) j.lineTo(X(xx), YJ(bot(xx))); j.closePath(); j.fill(); j.save(); j.clip();
  j.strokeStyle = 'rgba(26,34,40,.42)'; j.lineWidth = 1.8; for (let i = 0; i < 5; i++) { j.beginPath(); j.moveTo(X(HX - 24), YJ(HY + 24 + i * 14)); j.quadraticCurveTo(X(HX + 110), YJ(HY + 26 + i * 12), X(HX + 236 - i * 30), YJ(HY + 4 + i * 9)); j.stroke(); }
  j.restore();
  j.fillStyle = '#3a0f14'; j.beginPath(); j.moveTo(X(HX - 20), YJ(HY) - 2); for (let xx = HX; xx <= 976; xx += 8) j.lineTo(X(xx), YJ(lip(xx)) + 2); for (let xx = 968; xx >= HX - 20; xx -= 8) j.lineTo(X(xx), YJ(lip(xx)) + 4 + Math.min(12, (976 - xx) * 0.1)); j.closePath(); j.fill();
  j.fillStyle = '#e4dfcf'; for (let i = 0; i < 22; i++) { const q = i / 21, xx = HX + 24 + q * 218, yy = YJ(lip(xx)) + 5, th = 8.5 + (i % 2) * 2.5 - q * 2; j.beginPath(); j.moveTo(X(xx) - 4, yy); j.lineTo(X(xx) + 0.5, yy - th); j.lineTo(X(xx) + 4, yy); j.closePath(); j.fill(); }
  return { body: half(bc), jaw: { c: half(jc), ox: JB * k, oy: JT * k, hx: HX * k, hy: HY * k, skin: [(HX - 92) * k, bot(HX - 92) * k, 118 * k, (bot(HX + 118) - HY) * k] } };
}

// ---- after the descent: the report, the flight, the base, the briefing --------------------------------------
// o: { cast: { names, ids, kid }, lost: ['mech', 'pilot', 'medic' (those who were with you and taken)], foot: true if you ran, others: how many more were taken at the camp, onDone() }
export function playArrival(root, o) {
  const cast = o.cast || { names: {}, ids: {} }, N = cast.names, sci = N.sci || 'Ansel';
  const HOW = o.foot ? {      // (the escape as it was, on foot: meta/raid/state.js `fled`)
    mech: 'held the gate open, and was taken at the wheel',
    pilot: 'drew the leviathans away, and was taken',
    medic: cast.kid ? `went back for ${cast.kid}, and was taken` : 'went back for someone calling for help, and was taken'
  } : {
    mech: 'held the gate open, and was taken at the wheel',
    mate: 'was taken off the second snowmobile, riding alone',
    pilot: N.medic ? `was taken with ${N.medic}, off the last of the other snowmobiles` : 'was taken off the last of the other snowmobiles',
    medic: N.pilot ? `was taken with ${N.pilot}` : 'was taken off the last of the other snowmobiles'
  };
  const face = id => { const im = id && photoImg(id, false, 'raidFace'); return im || el('i', { class: 'raidFace none' }); };
  const row = (id, name, text, cls) => el('li', { class: 'raidRow ' + (cls || '') }, face(id), el('div', {}, el('b', { text: name }), el('span', { text })));
  const report = el('div', { class: 'raidPaper' },
    el('p', { class: 'raidKicker', text: 'Field report' }),
    el('h2', { text: 'The descent' }),
    el('ul', { class: 'raidList' },
      ...(o.lost || []).filter(k => N[k]).map(k => row(cast.ids[k], N[k], HOW[k], 'taken')),
      o.others > 0 ? el('li', { class: 'raidRow taken' }, el('i', { class: 'raidFace none', text: '+' + o.others }), el('div', {}, el('b', { text: `${o.others} more` }), el('span', { text: 'everyone else who was at the camp, taken in the raid' }))) : null,
      row(cast.ids.sci, sci, 'got out with you. They never touched him', 'out')),
    el('p', { class: 'raidStamp', text: 'CAMP LOST' }));
  const plates = [
    { kicker: 'The mountain', body: report, button: 'Continue' },
    { art: arrivalArt, kicker: 'The flight out', text: `A military helicopter lifts the two of you off the mountain. Below, at its foot, there is a base: walls, floodlights, an airstrip. Out across the dark plain, fires are burning.` },
    { art: baseArt, kicker: 'The commanding officer', text: `"You are the rescue lead the energy company sent up there. I am told the two of you are the only ones they did not take. Your employers hold the drilling rights to that whole mountain. Their people are on their way here, and they want to talk to you."` },
    // (two questions nobody answers, and Ansel in the room: see the story plan in CLAUDE.md. Only ever about the attack on
    // the camp: noise does turn the leviathans on the way down.)
    { art: baseArt, kicker: 'The commanding officer', text: `"Five days on that mountain, and they never touched your camp. Then every one of them came at once. What changed?" An engineer turns one of your noisemakers over. "These worked every time before. That night, at your camp, not one leviathan turned for them. Why not?" ${sci} says nothing.` },
    { art: worldArt, kicker: 'The commanding officer', text: `"This is not only your mountain. Every pin is a place where the leviathans have come up through the snow since the storm began. They take people, and they do not stop. We are losing ground everywhere."` },
    { art: worldArt, kicker: sci, text: `${sci} looks at the map for a long time. "I can still hear them," he says. Nobody asks him what he means.` },
    { art: baseArt, kicker: 'The base', text: `This is home now. The field lab, the workshop and the board are here, as they were at camp. The airstrip will take you to the other places the leviathans have reached.`, button: 'To the base' }
  ];
  let i = -1;
  const bg = el('div', { class: 'raidPlateArt' }), kick = el('p', { class: 'raidKicker' }), text = el('p', { class: 'raidPlateText' }), body = el('div', { class: 'raidPlateBody' });
  const next = el('button', { class: 'mBtn', type: 'button', id: 'mRaidNext', onclick: () => step() });
  const box = el('div', { class: 'raidPlate' }, bg, el('div', { class: 'raidPlateShade' }), el('div', { class: 'raidPlatePanel' }, kick, body, text, next));
  root.replaceChildren(box);
  function step() {
    i++;
    if (i >= plates.length) { if (window.__test) delete window.__test.raidPlates; if (o.onDone) o.onDone(); return; }
    const p = plates[i];
    bg.style.backgroundImage = p.art ? `url(${p.art})` : 'none'; box.classList.toggle('plain', !p.art);
    bg.classList.remove('in'); void bg.offsetWidth; bg.classList.add('in');
    kick.textContent = p.kicker || ''; text.textContent = p.text || ''; text.hidden = !p.text;
    body.replaceChildren(...(p.body ? [p.body] : [])); body.hidden = !p.body;
    next.textContent = p.button || 'Next'; next.focus({ preventScroll: true });
  }
  if (window.__test) window.__test.raidPlates = { at: () => i, of: plates.length, next: () => step(), text: () => kick.textContent + '\n' + (text.hidden ? report.textContent : text.textContent) };
  step();
}
