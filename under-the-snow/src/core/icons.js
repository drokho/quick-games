// ITEM ICONS: one small picture for everything a chest, a bump or a person can give you, and for
// what the workshop builds and spends. One family: a dark navy edge (so they read on snow), a
// bright fill (so they read on the dark panels), a pale moonlit rim top-left and one warm accent.
// Each is drawn ONCE on a big master (256 px, real detail), shrunk in halving steps with smoothing
// to the size asked for, and kept. Nothing here is drawn per frame: callers blit the kept canvas.
//   iconCanvas(id, px)  -> a canvas px CSS pixels square (2x backing), kept; for ctx.drawImage
//   iconURL(id, px)     -> the same as a data URL, kept; for CSS background-image
//   iconEl(id, px, label) -> an <img> for the page (label is its alt; '' hides it from readers)
//   itemChips([{ id, n, text }]) -> a row of [icon n text] chips for lists on the meta screens
// ids: elec, engine, scrap (parts); noise, sweep, ping, heat (belt devices); boost, kit (always
// with you); page, stick, drink; tools, belt (camp upgrades). Aliases below take the other
// spellings the game uses (electronics, lure, pack, slot...).
const EDGE = '#0d1726', RIM = 'rgba(236,244,255,.85)';
const ALIAS = { electronics: 'elec', lure: 'noise', noisemaker: 'noise', health: 'kit', pack: 'kit', slot: 'belt', twig: 'stick' };
export const ICON_NAMES = { elec: 'Electronics', engine: 'Engine parts', scrap: 'Scrap', noise: 'Noisemaker', sweep: 'Trail sweeper', ping: 'Ground pinger', heat: 'Heat pack', boost: 'Speed boost', kit: 'Health pack', page: 'Page', stick: 'Stick', drink: 'Hot drink', tools: 'Tools', belt: 'Belt' };
export const iconId = id => (ALIAS[id] || id);
export const hasIcon = id => !!DRAW[iconId(id)];

// ---- drawing helpers (all in a 256 x 256 box) ----
const path = (x, pts, close = true) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); if (close) x.closePath(); };
const solid = (x, fill, lw = 14) => { x.lineJoin = 'round'; x.lineCap = 'round'; x.lineWidth = lw; x.strokeStyle = EDGE; x.stroke(); x.fillStyle = fill; x.fill(); };
const rr = (x, a, b, w, h, r) => { x.beginPath(); x.roundRect(a, b, w, h, r); };
const grad = (x, y0, y1, c0, c1) => { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, c0); g.addColorStop(1, c1); return g; };
const line = (x, pts, col, lw) => { path(x, pts, false); x.lineCap = 'round'; x.lineJoin = 'round'; x.strokeStyle = col; x.lineWidth = lw; x.stroke(); };
const dot = (x, a, b, r, col) => { x.beginPath(); x.arc(a, b, r, 0, 7); x.fillStyle = col; x.fill(); };

const DRAW = {
  // a circuit board: teal, a dark chip with pins, one lit amber trace
  elec(x) {
    rr(x, 34, 44, 188, 168, 22); solid(x, grad(x, 44, 212, '#35c7b6', '#12857c'));
    line(x, [[46, 62], [150, 56]], RIM, 7);
    line(x, [[62, 176], [62, 128], [96, 128]], '#0b5b55', 9); line(x, [[196, 84], [166, 84], [166, 106]], '#0b5b55', 9);
    line(x, [[70, 82], [110, 82], [110, 106]], '#ffc64a', 10); dot(x, 70, 82, 10, '#ffe08a');
    line(x, [[160, 150], [194, 150], [194, 184]], '#ffc64a', 10); dot(x, 194, 184, 10, '#ffe08a');
    for (const px of [104, 128, 152]) { line(x, [[px, 98], [px, 110]], '#cfd8e3', 8); line(x, [[px, 158], [px, 170]], '#cfd8e3', 8); }
    rr(x, 92, 108, 72, 52, 8); x.fillStyle = '#16202e'; x.fill(); rr(x, 100, 114, 28, 10, 4); x.fillStyle = '#3c4d63'; x.fill();
  },
  // a gear: orange steel, eight teeth, a dark hub
  engine(x) {
    x.beginPath();
    const T = 8, R0 = 70, R1 = 100;
    for (let i = 0; i < T; i++) { const a = i / T * Math.PI * 2 - Math.PI / 2, w = Math.PI / T; for (const [da, r] of [[-w * 0.62, R0], [-w * 0.38, R1], [w * 0.38, R1], [w * 0.62, R0]]) x.lineTo(128 + Math.cos(a + da) * r, 128 + Math.sin(a + da) * r); }
    x.closePath(); solid(x, grad(x, 28, 228, '#f6a34a', '#c7641a'));
    x.beginPath(); x.arc(128, 128, 60, Math.PI * 1.05, Math.PI * 1.55); x.strokeStyle = RIM; x.lineWidth = 8; x.lineCap = 'round'; x.stroke();
    x.beginPath(); x.arc(128, 128, 32, 0, 7); x.fillStyle = EDGE; x.fill(); dot(x, 128, 128, 15, '#5d6f86');
  },
  // scrap: a torn, bent plate with a bolt hole and a loose nut
  scrap(x) {
    path(x, [[40, 96], [112, 44], [176, 70], [214, 54], [206, 132], [228, 170], [150, 214], [92, 190], [36, 200], [58, 146]]); solid(x, grad(x, 44, 214, '#c3ccd8', '#77859a'));
    line(x, [[112, 52], [124, 128], [96, 184]], '#5a677a', 8); line(x, [[58, 104], [108, 66]], RIM, 7);
    dot(x, 174, 112, 15, EDGE); dot(x, 174, 112, 7, '#8b98ab');
    x.beginPath(); for (let i = 0; i < 6; i++) x.lineTo(160 + Math.cos(i / 6 * 6.283) * 26, 170 + Math.sin(i / 6 * 6.283) * 26); x.closePath(); solid(x, '#e39a4c', 10); dot(x, 160, 170, 10, EDGE);
  },
  // a noisemaker: a teal rattle-ball with a cap, and sound coming off it
  noise(x) {
    x.beginPath(); x.arc(112, 146, 74, 0, 7); solid(x, grad(x, 72, 220, '#2fc2b2', '#0f7a72'));
    x.beginPath(); x.arc(112, 146, 52, Math.PI * 1.08, Math.PI * 1.55); x.strokeStyle = RIM; x.lineWidth = 9; x.lineCap = 'round'; x.stroke();
    line(x, [[52, 146], [172, 146]], '#0b5b55', 9);
    rr(x, 92, 54, 40, 30, 8); solid(x, '#f2a516', 10);
    for (const [r, lw] of [[36, 12], [64, 11]]) { x.beginPath(); x.arc(170, 96, r, -Math.PI * 0.42, Math.PI * 0.08); x.strokeStyle = EDGE; x.lineWidth = lw + 8; x.lineCap = 'round'; x.stroke(); x.strokeStyle = '#ffd35c'; x.lineWidth = lw; x.stroke(); }
  },
  // a trail sweeper: a wide brush, bristles down, with swept snow lines
  sweep(x) {
    path(x, [[178, 30], [206, 46], [136, 134], [110, 116]]); solid(x, '#b98a57', 12);
    path(x, [[60, 118], [150, 100], [176, 136], [92, 168]]); solid(x, grad(x, 100, 168, '#8496e6', '#4658b4'), 12);
    path(x, [[92, 168], [176, 136], [204, 206], [174, 198], [156, 222], [136, 204], [110, 228], [98, 204], [66, 220]]); solid(x, grad(x, 140, 226, '#eef3fb', '#aab8d6'), 12);
    line(x, [[122, 176], [130, 208]], '#7d8cae', 6); line(x, [[152, 164], [166, 196]], '#7d8cae', 6);
    line(x, [[76, 126], [140, 112]], RIM, 6);
  },
  // a ground pinger: a spike in the snow with rings going out from it
  ping(x) {
    for (const [ry, lw] of [[92, 12], [58, 12]]) { x.beginPath(); x.ellipse(128, 176, ry * 1.18, ry * 0.42, 0, 0, 7); x.strokeStyle = EDGE; x.lineWidth = lw + 9; x.stroke(); x.strokeStyle = ry > 60 ? '#f08aa6' : '#ffc1d0'; x.lineWidth = lw; x.stroke(); }
    path(x, [[98, 60], [158, 60], [146, 150], [128, 196], [110, 150]]); solid(x, grad(x, 60, 196, '#d9456f', '#8f1f44'), 12);
    rr(x, 86, 30, 84, 40, 12); solid(x, '#3a4960', 12); line(x, [[100, 44], [140, 44]], RIM, 6);
    dot(x, 128, 104, 13, '#ffd35c');
  },
  // a heat pack: a flame
  heat(x) {
    x.beginPath(); x.moveTo(128, 22); x.bezierCurveTo(150, 70, 214, 104, 206, 164); x.bezierCurveTo(200, 212, 164, 238, 128, 238); x.bezierCurveTo(88, 238, 50, 210, 50, 162); x.bezierCurveTo(50, 132, 72, 114, 84, 92); x.bezierCurveTo(94, 116, 104, 122, 110, 124); x.bezierCurveTo(104, 84, 112, 50, 128, 22); x.closePath();
    solid(x, grad(x, 22, 238, '#ffb13d', '#e0481f'));
    x.beginPath(); x.moveTo(130, 122); x.bezierCurveTo(152, 150, 170, 168, 164, 192); x.bezierCurveTo(160, 214, 146, 224, 128, 224); x.bezierCurveTo(108, 224, 94, 210, 94, 190); x.bezierCurveTo(94, 170, 118, 152, 130, 122); x.closePath(); x.fillStyle = '#ffe68a'; x.fill();
  },
  // a speed boost: a lightning bolt
  boost(x) {
    path(x, [[152, 18], [52, 142], [112, 142], [88, 238], [206, 100], [140, 100]]); solid(x, grad(x, 18, 238, '#ffe066', '#f2a516'));
    line(x, [[140, 44], [78, 124]], 'rgba(255,255,255,.8)', 7);
  },
  // a health pack: a white case with a red cross and a handle
  kit(x) {
    rr(x, 92, 34, 72, 44, 14); x.lineWidth = 12; x.strokeStyle = EDGE; x.stroke(); x.lineWidth = 0;
    rr(x, 30, 66, 196, 152, 24); solid(x, grad(x, 66, 218, '#ffffff', '#d5dde8'));
    line(x, [[46, 86], [150, 82]], '#ffffff', 7);
    x.fillStyle = '#d2322a'; x.fillRect(108, 94, 40, 96); x.fillRect(80, 122, 96, 40);
  },
  // a page of field notes: paper, a folded corner, written lines
  page(x) {
    path(x, [[58, 26], [162, 26], [206, 70], [206, 230], [58, 230]]); solid(x, grad(x, 26, 230, '#fbf3dc', '#dccb9f'));
    path(x, [[162, 26], [162, 70], [206, 70]]); x.fillStyle = '#b9a676'; x.fill(); x.lineWidth = 8; x.strokeStyle = EDGE; x.lineJoin = 'round'; x.stroke();
    for (const [yy, w] of [[104, 108], [132, 96], [160, 108], [188, 62]]) line(x, [[80, yy], [80 + w, yy]], '#5b5340', 9);
    dot(x, 88, 66, 12, '#d2322a');
  },
  // a stick
  stick(x) {
    path(x, [[36, 196], [150, 86], [166, 40], [186, 46], [176, 82], [226, 72], [230, 94], [164, 110], [58, 220]]); solid(x, grad(x, 40, 220, '#a57746', '#6b4a2c'), 13);
    line(x, [[60, 190], [146, 106]], 'rgba(255,236,200,.55)', 7);
  },
  // a hot drink: a mug with steam
  drink(x) {
    x.beginPath(); x.arc(186, 158, 34, -Math.PI / 2, Math.PI / 2); x.strokeStyle = EDGE; x.lineWidth = 30; x.stroke(); x.strokeStyle = '#d5dde8'; x.lineWidth = 14; x.stroke();
    rr(x, 44, 104, 142, 122, 22); solid(x, grad(x, 104, 226, '#f1f5fa', '#b9c5d6'));
    rr(x, 58, 114, 114, 22, 10); x.fillStyle = '#7a4a22'; x.fill();
    for (const sx of [90, 140]) { x.beginPath(); x.moveTo(sx, 86); x.bezierCurveTo(sx - 22, 66, sx + 22, 52, sx, 26); x.strokeStyle = EDGE; x.lineWidth = 20; x.lineCap = 'round'; x.stroke(); x.strokeStyle = '#ffd9a0'; x.lineWidth = 9; x.stroke(); }
  },
  // better tools: a spanner
  tools(x) {
    x.save(); x.translate(128, 128); x.rotate(-Math.PI / 4);
    x.beginPath(); x.moveTo(-22, -40); x.lineTo(-22, 96); x.arc(0, 96, 22, Math.PI, 0, true); x.lineTo(22, -40); x.arc(0, -72, 46, Math.PI * 0.32, Math.PI * 1.36, false); x.lineTo(-14, -78); x.lineTo(14, -78); x.arc(0, -72, 46, Math.PI * 1.64, Math.PI * 0.68, false); x.closePath();
    solid(x, grad(x, -110, 110, '#e6ecf4', '#8494ab')); x.restore();
    dot(x, 82, 174, 9, EDGE);
  },
  // the belt: a strap and a buckle
  belt(x) {
    rr(x, 18, 96, 220, 64, 12); solid(x, grad(x, 96, 160, '#9a6b3a', '#5f3f1f'));
    for (const hx of [44, 70, 200]) dot(x, hx, 128, 7, EDGE);
    rr(x, 96, 76, 76, 104, 14); x.lineWidth = 34; x.strokeStyle = EDGE; x.stroke(); x.lineWidth = 18; x.strokeStyle = '#f2c531'; x.stroke();
    line(x, [[134, 128], [176, 128]], '#f2c531', 12);
  }
};

// ---- shrinking and keeping ----
const masters = {}, kept = {}, urls = {};
function master(id) {
  if (masters[id]) return masters[id];
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); DRAW[id](x);
  return (masters[id] = c);
}
export function iconCanvas(id, px = 20) {
  id = iconId(id); if (!DRAW[id]) return null;
  const key = id + '@' + px; if (kept[key]) return kept[key];
  const out = Math.max(8, Math.round(px * 2));
  let src = master(id), w = 256;
  // halve until the next step would pass the size wanted, then one last smooth draw: no speckle at 16 px
  while (w / 2 >= out * 1.5) { const h = document.createElement('canvas'); h.width = h.height = w / 2; const hx = h.getContext('2d'); hx.imageSmoothingEnabled = true; hx.imageSmoothingQuality = 'high'; hx.drawImage(src, 0, 0, w / 2, w / 2); src = h; w /= 2; }
  const c = document.createElement('canvas'); c.width = c.height = out;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, out, out);
  return (kept[key] = c);
}
export function iconURL(id, px = 20) {
  id = iconId(id); const key = id + '@' + px;
  if (urls[key]) return urls[key];
  const c = iconCanvas(id, px); return c ? (urls[key] = c.toDataURL()) : '';
}
// an <img> for the page. `label` is read out; pass '' when the words are right beside it.
export function iconEl(id, px = 20, label) {
  const k = iconId(id), i = document.createElement('img');
  i.className = 'ico'; i.width = i.height = px; i.alt = label == null ? (ICON_NAMES[k] || '') : label; if (label === '') i.setAttribute('aria-hidden', 'true');
  i.draggable = false; i.dataset.icon = k; i.src = iconURL(k, px);
  return i;
}
// a row of chips for a list of things: [{ id, n, text }] -> <span class="icoRow">[icon n text]...</span>
// (`text` is optional words after the number; with none, the thing's name is the chip's label for readers)
export function itemChips(items, px = 20) {
  const row = document.createElement('span'); row.className = 'icoRow';
  for (const it of items) {
    const k = iconId(it.id), chip = document.createElement('span'); chip.className = 'icoChip'; chip.dataset.item = k;
    chip.setAttribute('aria-label', `${it.n != null ? it.n + ' ' : ''}${it.text || (ICON_NAMES[k] || k).toLowerCase()}`); chip.title = ICON_NAMES[k] || '';
    if (DRAW[k]) chip.append(iconEl(k, px, ''));
    if (it.n != null) { const b = document.createElement('b'); b.textContent = String(it.n); chip.append(b); }
    if (it.text) { const s = document.createElement('span'); s.textContent = it.text; chip.append(s); }
    row.append(chip);
  }
  return row;
}
