// Two things the raid shows that the engine does not draw by itself; nothing here reads the save or decides anything.
//   paintGiant(width)                                       the giant leviathan, painted large (raid/camp.js brings it up)
//   playArrival(root, { cast, lost, others, onDone })       the field report, the flight out, the base, the briefing
import { photoImg } from '../photos.js';
import { el } from '../ui.js';
import arrivalArt from '../../art/gen/arrival.webp';
import baseArt from '../../art/gen/base.webp';
import worldArt from '../../art/gen/world.webp';

const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

// THE GIANT, painted to look like the monster on the title card (meta/menu-art.jpg): a huge blunt black head with a
// long mouth of small pale teeth and a pale lower jaw, great blade fins down its back, snow and ice caked on it.
// Painted once, large, lying on its side with the head at the right, and reduced (the house rule). The lower jaw is a
// piece of its own so the mouth can open. Returns { body, jaw: { c, ox, oy, hx, hy } } (hx, hy: the hinge, in body pixels).
export function paintGiant(W) {
  const U = 1000, H = 660, k = W / U, mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * 2); c.height = Math.ceil(h * 2); const g = c.getContext('2d'); g.scale(2 * k, 2 * k); g.lineJoin = 'round'; g.lineCap = 'round'; return [c, g]; };
  const half = c => { const o = document.createElement('canvas'); o.width = Math.ceil(c.width / 2); o.height = Math.ceil(c.height / 2); const g = o.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, o.width, o.height); return o; };
  const R = rnd(5), cy = 350;                                  // (the spine is 20 below the middle of the picture: room above for the fins)
  // The shape of the monster on the title card: a deep body, a long head that narrows to a point, the upper jaw
  // over the lower, a dark back and a pale underside, snow lying thick along the back, three raked fins.
  const top = xx => cy - (xx < 600 ? 20 + 130 * Math.pow(Math.sin(Math.min(1, xx / 600) * Math.PI / 2), 0.8) : 150 - 146 * Math.pow((xx - 600) / 400, 1.7));
  const bot = xx => cy + (xx < 720 ? 16 + 104 * Math.pow(Math.sin(Math.min(1, xx / 720) * Math.PI / 2), 0.9) : 120 - 84 * Math.pow((xx - 720) / 280, 0.7));
  const under = xx => (xx > 720 ? Math.min(bot(xx), cy + 30 - (xx - 720) * 0.085) : bot(xx));      // (forward of the hinge the underside is the upper lip)
  const [bc, g] = mk(W, H * k);
  const outline = () => { g.beginPath(); g.moveTo(0, cy); for (let xx = 0; xx <= 1000; xx += 8) g.lineTo(xx, top(xx)); g.lineTo(1000, cy + 5); for (let xx = 992; xx >= 0; xx -= 8) g.lineTo(xx, under(xx)); g.closePath(); };
  // fins first (behind the back's edge): raked back, the leading edge full, the trailing edge hollow, snow on the leading edge
  const fin = (fx, fh, fw) => {
    const bx = fx + fw * 0.5, rx = fx - fw * 0.45, tx = fx - fw * 0.95, ty = top(fx) - fh;
    const gr = g.createLinearGradient(bx, top(bx), tx, ty + fh * 0.5); gr.addColorStop(0, '#3d5170'); gr.addColorStop(0.5, '#243246'); gr.addColorStop(1, '#141c29');
    g.fillStyle = gr; g.beginPath(); g.moveTo(bx, top(bx) + 8); g.bezierCurveTo(fx + fw * 0.1, top(fx) - fh * 0.62, fx - fw * 0.5, ty + fh * 0.1, tx, ty);
    g.bezierCurveTo(fx - fw * 0.62, ty + fh * 0.42, fx - fw * 0.5, top(rx) - fh * 0.2, rx, top(rx) + 8); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(176,196,222,.6)'; g.lineWidth = 6; g.beginPath(); g.moveTo(bx - 4, top(bx) - 2); g.bezierCurveTo(fx + fw * 0.1, top(fx) - fh * 0.62, fx - fw * 0.5, ty + fh * 0.1, tx, ty); g.stroke();
    g.strokeStyle = 'rgba(8,12,18,.45)'; g.lineWidth = 1.4; for (let i = 1; i < 5; i++) { const q = i / 5; g.beginPath(); g.moveTo(bx - (bx - rx) * q, top(fx) + 2); g.quadraticCurveTo(fx - fw * (0.2 + 0.4 * q), top(fx) - fh * 0.5, tx + fw * 0.12 * (1 - q), ty + fh * (0.12 + 0.3 * q)); g.stroke(); }
  };
  fin(540, 190, 200); fin(360, 150, 170); fin(210, 100, 130);
  g.fillStyle = '#18212e'; g.beginPath(); g.moveTo(46, cy - 14); g.quadraticCurveTo(10, cy - 40, -6, cy - 78); g.quadraticCurveTo(8, cy - 10, 16, cy); g.quadraticCurveTo(8, cy + 14, -6, cy + 70); g.quadraticCurveTo(14, cy + 36, 46, cy + 14); g.closePath(); g.fill();
  // the body: slate blue along the back going dark down the flank, then the pale underside below a clean line
  const body = g.createLinearGradient(0, cy - 150, 0, cy + 120); body.addColorStop(0, '#42577a'); body.addColorStop(0.3, '#26344a'); body.addColorStop(0.62, '#141c29'); body.addColorStop(1, '#0f151f');
  g.fillStyle = body; outline(); g.fill();
  g.save(); outline(); g.clip();
  const belly = g.createLinearGradient(0, cy + 20, 0, cy + 124); belly.addColorStop(0, '#727d7b'); belly.addColorStop(0.5, '#566162'); belly.addColorStop(1, '#3a444c');
  g.fillStyle = belly; g.beginPath(); g.moveTo(30, cy + 22); g.bezierCurveTo(260, cy + 62, 520, cy + 56, 736, cy + 30); g.lineTo(736, cy + 200); g.lineTo(30, cy + 200); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(8,12,18,.55)'; g.lineWidth = 3; g.beginPath(); g.moveTo(30, cy + 22); g.bezierCurveTo(260, cy + 62, 520, cy + 56, 736, cy + 30); g.stroke();
  // (folds along the throat, and the hide: long scars)
  g.strokeStyle = 'rgba(30,38,44,.4)'; g.lineWidth = 1.6; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(430 + i * 6, cy + 64 + i * 7); g.quadraticCurveTo(600, cy + 70 + i * 6, 730, cy + 40 + i * 5); g.stroke(); }
  g.strokeStyle = 'rgba(150,176,210,.12)'; g.lineWidth = 1.2; for (let i = 0; i < 60; i++) { const xx = 60 + R() * 860, yy = top(xx) + 30 + R() * Math.max(4, cy + 10 - top(xx) - 30), ln = 20 + R() * 70; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + ln, yy + (R() - 0.5) * 10); g.stroke(); }
  // the round of the head: light off the top of the snout, shadow under the brow
  const hl = g.createLinearGradient(700, 0, 1000, 0); hl.addColorStop(0, 'rgba(110,140,180,0)'); hl.addColorStop(1, 'rgba(110,140,180,.28)'); g.fillStyle = hl; g.fillRect(700, cy - 160, 300, 150);
  g.restore();
  // the lip, the gum under it, the teeth: small and even, like a saw
  g.fillStyle = '#3a0f14'; g.beginPath(); g.moveTo(736, cy + 22); g.quadraticCurveTo(870, cy + 26, 990, cy + 4); g.lineTo(992, cy + 8); g.quadraticCurveTo(870, cy + 36, 736, cy + 32); g.closePath(); g.fill();
  g.strokeStyle = '#06090d'; g.lineWidth = 4; g.beginPath(); g.moveTo(732, cy + 22); g.quadraticCurveTo(870, cy + 26, 992, cy + 3); g.stroke();
  g.fillStyle = '#efe9d6'; for (let i = 0; i < 25; i++) { const q = i / 24, xx = 748 + q * 232, yy = cy + 25 + Math.sin(q * Math.PI) * 5 - q * 20, th = 9 + (i % 2) * 2.5 - q * 3; g.beginPath(); g.moveTo(xx - 4.2, yy); g.lineTo(xx + 0.6, yy + th); g.lineTo(xx + 4.2, yy); g.closePath(); g.fill(); }
  // the eye: small, set well back, a hard glint
  g.fillStyle = '#05080c'; g.beginPath(); g.ellipse(792, cy - 22, 7, 5.5, -0.2, 0, 7); g.fill(); g.fillStyle = '#d7e4f4'; g.beginPath(); g.arc(794, cy - 24, 1.9, 0, 7); g.fill();
  g.strokeStyle = 'rgba(8,12,18,.6)'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(772, cy - 34); g.quadraticCurveTo(796, cy - 40, 818, cy - 30); g.stroke();
  // snow lying thick along the back and the top of the head: one cap with a lumpy lower edge, in shadow underneath, cracked
  const lump = []; for (let xx = 130; xx <= 968; xx += 14) lump.push([xx, top(xx) + 12 + 36 * Math.sin((xx - 130) / 838 * Math.PI) * (0.45 + R() * 0.75)]);
  const cap = (dy, style) => { g.fillStyle = style; g.beginPath(); g.moveTo(130, top(130)); for (let xx = 130; xx <= 968; xx += 14) g.lineTo(xx, top(xx) - 5 - (xx % 28 ? 2 : 0)); g.lineTo(968, top(968) + 4); for (let i = lump.length - 1; i >= 0; i--) g.lineTo(lump[i][0], lump[i][1] + dy); g.closePath(); g.fill(); };
  cap(5, 'rgba(8,13,22,.5)');
  const sn = g.createLinearGradient(0, cy - 160, 0, cy - 40); sn.addColorStop(0, '#cbd8ea'); sn.addColorStop(0.5, '#9fb2cc'); sn.addColorStop(1, '#6f86a6'); cap(0, sn);
  g.strokeStyle = 'rgba(60,84,118,.55)'; g.lineWidth = 1.5; for (let i = 0; i < 26; i++) { const xx = 160 + R() * 780, yy = top(xx) - 2; g.beginPath(); g.moveTo(xx, yy); g.lineTo(xx + (R() - 0.5) * 22, yy + 10 + R() * 16); g.stroke(); }
  // the lower jaw: pale, long, its hinge well back
  const JW = 290, JH = 110, [jc, j] = mk(JW * k, JH * k);
  const jg = j.createLinearGradient(0, 0, 0, JH); jg.addColorStop(0, '#6c7774'); jg.addColorStop(0.45, '#8d9489'); jg.addColorStop(1, '#4f5a5e');
  j.fillStyle = jg; j.beginPath(); j.moveTo(6, 14); j.quadraticCurveTo(150, 22, 286, 6); j.quadraticCurveTo(200, 66, 20, 84); j.quadraticCurveTo(-2, 50, 6, 14); j.closePath(); j.fill();
  j.fillStyle = '#3a0f14'; j.beginPath(); j.moveTo(14, 15); j.quadraticCurveTo(150, 24, 270, 10); j.quadraticCurveTo(150, 38, 14, 30); j.closePath(); j.fill();
  j.fillStyle = '#efe9d6'; for (let i = 0; i < 22; i++) { const q = i / 21, xx = 34 + q * 226, yy = 17 + Math.sin(q * Math.PI) * 4.5 - q * 5, th = 7.5 + (i % 2) * 2 - q * 2.5; j.beginPath(); j.moveTo(xx - 3.8, yy); j.lineTo(xx + 0.5, yy - th); j.lineTo(xx + 3.8, yy); j.closePath(); j.fill(); }
  j.strokeStyle = 'rgba(40,50,56,.45)'; j.lineWidth = 1.4; for (let i = 0; i < 5; i++) { j.beginPath(); j.moveTo(24, 44 + i * 8); j.quadraticCurveTo(140, 50 + i * 7, 250 - i * 22, 26 + i * 6); j.stroke(); }
  return { body: half(bc), jaw: { c: half(jc), ox: 8 * k, oy: 16 * k, hx: 728 * k, hy: (cy + 24) * k } };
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
