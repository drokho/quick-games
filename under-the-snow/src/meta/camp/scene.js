// THE CAMP SCENE: the camp as a place you look at. A night camp in the game's tilted view: the lab,
// the workshop, the board by the fire, tents, the people you've saved standing round the fire,
// empty outlines and lanterns for the ones who aren't here, and the helipad as the way out.
// It only draws: everything it shows comes from one plain data object (see `set`), and every tap
// goes back through `onTap(id, detail)`. Nothing here reads the save or knows the game's rules.
// How to call it is in under-the-snow/CLAUDE.md, "Camp scene and desk panels".
import { hasIcon, iconEl } from '../../core/icons.js';
import './camp.css';
import { figureCanvasPose, lookOf, LOOKS } from '../../party/figure.js';
import { litPicture, litShadow } from '../../party/light.js';
import { el } from '../ui.js';
import campArt from '../../art/gen/camp.webp';
import baseArt from '../../art/gen/base.webp';
import { BASE_PLAN, PLAN, campScale, campStill } from '../../raid/camp.js';

const K = 0.62;                       // the game's tilt: a circle on the ground is this tall
const UW = 390;                       // the scene is laid out 390 units wide
const IH = UW * 1376 / 768;           // the camp photograph (art/gen/camp.webp, 9:16) is laid over the scene 390 units wide, so this tall
const MIN_UH = 510;                   // ...and at least this much of its lower part is always in view (wider screens get margins)
const FPS = 30;
export const STAGE_AT = [1, 4, 8];    // people saved at which the camp steps up a stage (0..3)
export const stageOf = n => STAGE_AT.filter(v => n >= v).length;

// A SITE is what differs between the two places this scene shows: the camp, and the military base that
// takes over from it after the raid (meta/raid/). The picture, where things stand on it (fractions of the
// picture), the buttons over the buildings ([across, down, width, height, label's height]), and the words.
export const CAMP_SITE = {
  id: 'camp', art: campArt, names: { lab: 'Lab', workshop: 'Workshop', board: 'Board', helipad: 'Helipad' },
  lab: [0.19, 0.515], workshop: [0.77, 0.615], board: [0.33, 0.652], fire: [0.368, 0.712], pad: [0.785, 0.882], mast: [0.564, 0.381],
  labWin: [0.232, 0.478], shopWin: [0.70, 0.558], bench: [0.715, 0.598], pipe: [0.716, 0.476],
  at: { sci: [0.275, 0.528], mech: [0.665, 0.628], pilot: [0.60, 0.895] },
  tents: [[0.205, 0.69], [0.21, 0.775], [0.40, 0.80]],
  boxes: { lab: [0.19, 0.472, 100, 84, 0.405], workshop: [0.78, 0.545, 150, 112, 0.445], board: [0.33, 0.622, 58, 52, 0.578], helipad: [0.785, 0.872, 150, 104, 0.782] },
  hasFire: true, rowTitle: 'STILL OUT THERE', more: n => `+${n} FURTHER UP`, moreOnly: n => `: ${n} FURTHER UP`,
  count: (n, all) => (n ? `${n} of ${all} people home` : 'Nobody here yet')
};
// THE CAMP DRAWN BY THE GAME (the owner's try-out, 2026-12-25): not a photograph but the engine's own tilted view
// of the camp with the photographed buildings, tents and trees (raid/camp.js lays it out: PLAN, and draws it once:
// campStill). Things are placed from PLAN's world units, not from fractions of a picture. The photograph camp is
// still CAMP_SITE (`?campphoto`).
export const CAMP_DRAWN = { ...CAMP_SITE, drawn: true, art: null };
export const BASE_SITE = {
  id: 'base', art: baseArt, names: { lab: 'Field lab', workshop: 'Workshop', board: 'The missing', helipad: 'Airstrip', sled: 'Supply run' },
  lab: [0.22, 0.47], workshop: [0.82, 0.47], board: [0.33, 0.65], fire: [0.56, 0.69], pad: [0.80, 0.885], mast: [0.566, 0.381],
  labWin: [0.20, 0.432], shopWin: [0.80, 0.445], bench: [0.775, 0.462], pipe: null,
  at: { sci: [0.315, 0.492], mech: [0.70, 0.49], pilot: [0.62, 0.90] },
  tents: [[0.19, 0.675], [0.19, 0.765], [0.42, 0.775]],
  boxes: { lab: [0.21, 0.43, 150, 84, 0.352], workshop: [0.82, 0.44, 140, 96, 0.352], board: [0.33, 0.622, 58, 52, 0.578], helipad: [0.80, 0.872, 150, 104, 0.782], sled: [0.47, 0.79, 90, 64, 0.735] },
  hasFire: false, stationsAlways: true, rowTitle: 'THE MISSING', more: n => `+${n} MORE`, moreOnly: n => `: ${n}`,
  count: (n, all, taken) => `${taken} taken.` + (all - n - taken > 0 ? ` ${all - n - taken} still on the mountain.` : '') + '\nSupply runs leave by the gate.'
};

// The base drawn the same way (the photograph base is BASE_SITE, `?basephoto`).
export const BASE_DRAWN = { ...BASE_SITE, drawn: true, art: null, baseDrawn: true };

const cv = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = seed => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const facingOf = (dx, dy) => ((Math.round(Math.atan2(dx, dy) / (Math.PI / 4)) % 8) + 8) % 8;

function glow(r, col) { const c = cv(r * 2, r * 2), x = c.getContext('2d'), g = x.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, col.replace('A', '.9')); g.addColorStop(0.35, col.replace('A', '.38')); g.addColorStop(1, col.replace('A', '0')); x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2); return c; }

// ---- the scene ----------------------------------------------------------------------------------
// createCamp({ onTap }) -> { el, set(data), start(), stop(), destroy(), spots(), people(), info() }
export function createCamp(opts = {}) {
  const tap = (id, detail) => { if (opts.onTap) opts.onTap(id, detail); };
  const SITE = opts.site || CAMP_DRAWN;
  let data = null, L = null, raf = 0, running = false, last = 0, t = 0, built = false, ro = null;
  const back = el('canvas', { class: 'campBack', 'aria-hidden': 'true' }), live = el('canvas', { class: 'campLive', 'aria-hidden': 'true' });
  const spotBtn = {}, label = {};
  const NAMES = SITE.names;
  const spots = el('div', { class: 'campSpots' }, Object.keys(NAMES).map(id => (spotBtn[id] = el('button', { class: 'campSpot', 'data-spot': id, type: 'button', onclick: e => { const who = e.clientX || e.clientY ? nearest(e, 15) : null; if (who) tap('person', who); else tap(id); } },
    (label[id] = el('span', { class: 'campLabel' }, el('b', { text: NAMES[id] }), el('i', { class: 'campBang', 'aria-hidden': 'true', text: '!' })))))));
  const chips = el('button', { class: 'campParts', type: 'button', 'aria-label': 'Parts', onclick: () => tap('parts') });
  const count = el('p', { class: 'campCount', 'aria-live': 'polite' });
  const wide = el('div', { class: 'campWide', 'aria-hidden': 'true', style: `background-image:url(${SITE.art})` });
  const view = el('div', { class: 'campView' }, wide, back, live, spots, chips, count);
  // the photograph: the scene is redrawn when it arrives
  const art = { img: new Image(), ok: false }; art.img.decoding = 'async'; art.img.onload = () => { art.ok = true; if (L && data) { built = false; drawBack(); } }; if (SITE.art) art.img.src = SITE.art;
  let stillTries = 0;
  const belt = el('div', { class: 'campBelt' }), fly = el('button', { class: 'campFly', type: 'button', onclick: () => tap('fly') });
  const bar = el('div', { class: 'campBar' }, belt, fly);
  const root = el('div', { class: 'camp' }, view, bar);
  const stats = { ms: 0, frames: 0, worst: 0, pics: 0, picMs: 0, staticMs: 0 };

  // ---- people's pictures: made a couple a frame, kept by look | facing | frame | pose | size ----
  const pics = new Map(); let picBudget = 0;
  function pic(kind, facing, frame, pose, key) {
    const sp = LOOKS[kind] || lookOf(kind), px = L.figPx, id = kind + '|' + facing + '|' + frame + '|' + key + '|' + px;
    let p = pics.get(id); if (p) return p;
    if (picBudget <= 0) { for (const f of [0, 1, 7, 2, 6, 3, 5, 4]) { p = pics.get(kind + '|' + ((facing + f) % 8) + '|s||' + px); if (p) return p; } return null; }
    picBudget--; const t0 = performance.now();
    try { p = figureCanvasPose(sp, facing, frame, pose, px); } catch (e) { p = null; }
    stats.pics++; stats.picMs += performance.now() - t0;
    if (p) pics.set(id, p); return p;
  }

  // ---- layout: where everything stands, in scene units, for this size of screen ----------------
  // The photograph is fitted like `cover`, pinned to the bottom (the sky and the mountain are what a
  // short screen loses); a screen too wide for that shows it whole-width in the middle with margins.
  // Everything is placed at a fraction of the picture (P), so it sits on the same snow at any size.
  function layout() {
    const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (SITE.drawn) {
      // the engine's view: `u` CSS pixels a world unit, the middle of the plan in the middle of the view
      const PL = SITE.baseDrawn ? BASE_PLAN : PLAN, u = campScale(w, h), UH = h / u, UWd = w / u, cx = UWd / 2, cy = UH * 0.5 + 8;
      const Wp = (a, lift) => (a ? { x: cx + a[0] - PL.look[0], y: cy + (a[1] - PL.look[1]) * K - (lift || 0) } : null);
      return { w, h, dpr, u, UH, UW: UWd, ox: 0, oy: 0, cx, cy, rowY: UH - 50 - (SITE.baseDrawn ? 16 / u : 0), figPx: Math.max(0.5, Math.round(1.2 * u * dpr * 8) / 8),
        lab: Wp(PL.lab, 12), workshop: Wp(PL.shop, 12), board: Wp(PL.board, 4), fire: Wp(PL.fire), pad: Wp(PL.pad), sled: Wp(PL.sled), mast: Wp(PL.mast, 78),
        labWin: Wp([PL.lab[0], PL.lab[1] + 38], 18), shopWin: Wp([PL.shop[0], PL.shop[1] + 38], 18), bench: Wp(PL.bench), pipe: Wp(PL.pipe, 46),
        at: { sci: Wp(PL.sci), mech: Wp(PL.mech), pilot: Wp(PL.pilot) }, tentAll: PL.tents.map(a => Wp(a, 6)), tents: PL.tents.map(a => Wp(a, 6)), guards: (PL.guards || []).map(g => ({ ...Wp(g), facing: g[2] })) };
    }
    const u = Math.min(Math.max(w / UW, h / IH), h / MIN_UH), UH = h / u, ox = (w - UW * u) / 2, oy = UH - IH;
    const P = (fx, fy) => ({ x: fx * UW, y: oy + fy * IH });
    const Q = a => (a ? P(a[0], a[1]) : null);
    return { w, h, dpr, u, UH, UW, ox, oy, P, rowY: UH - 50, figPx: Math.max(0.5, Math.round(1.2 * u * dpr * 8) / 8),
      lab: Q(SITE.lab), workshop: Q(SITE.workshop), board: Q(SITE.board), fire: Q(SITE.fire), pad: Q(SITE.pad), mast: Q(SITE.mast),
      labWin: Q(SITE.labWin), shopWin: Q(SITE.shopWin), bench: Q(SITE.bench), pipe: Q(SITE.pipe),
      at: { sci: Q(SITE.at.sci), mech: Q(SITE.at.mech), pilot: Q(SITE.at.pilot) },
      tents: SITE.tents.map(Q) };
  }
  const saved = () => (data ? data.people.filter(p => p.state === 'saved') : []);
  const has = up => !!(data && data.upgrades && data.upgrades.includes(up));

  // ---- who stands where -------------------------------------------------------------------------
  let actors = [], ghosts = [], walker = null, nextWalk = 6;
  function place() {
    const here = saved(), byId = new Map(data.people.map(p => [p.id, p])), F = L.fire, B = data.buildings || {};
    actors = []; ghosts = [];
    const stations = [];
    if (B.lab && B.lab.built !== false) stations.push({ kinds: ['sci', 'scientist'], x: L.at.sci.x, y: L.at.sci.y, facing: 1, pose: 'stand' });
    if (B.workshop && B.workshop.built !== false) stations.push({ kinds: ['mech', 'mechanic'], x: L.at.mech.x, y: L.at.mech.y, facing: 2, pose: 'work' });
    stations.push({ kinds: ['pilot'], x: L.at.pilot.x, y: L.at.pilot.y, facing: 2, pose: 'stand' });
    const ring = [], used = new Set();
    // people go to their own place of work only once the fire has company without them
    const grown = q => !(LOOKS[q.kind] || {}).child; let spare = SITE.stationsAlways ? 99 : here.filter(grown).length - 3;
    for (const s of stations) { const p = spare > 0 && here.find(q => s.kinds.includes(q.kind) && !used.has(q.id)); if (p) { spare--; used.add(p.id); actors.push({ p, x: s.x, y: s.y, facing: s.facing, pose: s.pose, home: s }); } }
    // families stand together: a child goes beside its relative, not in the ring's order
    const kids = here.filter(p => !used.has(p.id) && p.with && byId.get(p.with) && byId.get(p.with).state === 'saved' && (LOOKS[p.kind] || {}).child);
    for (const k of kids) used.add(k.id);
    for (const p of here) if (!used.has(p.id)) ring.push(p);
    // round the fire, leaving the side nearest you open so the fire is never hidden
    // (more than ten: a second, wider ring behind the first, so nobody stands on anybody)
    const n = ring.length, n1 = n > 10 ? Math.ceil(n * 0.42) : n, rx = 34 + Math.min(n1, 10) * 2.2;
    L.wide = n > n1 ? rx * 1.62 * 1.07 : 0;
    ring.forEach((p, i) => {
      const outer = i >= n1, k = outer ? i - n1 : i, m = outer ? n - n1 : n1, r = outer ? rx * 1.62 : rx;
      const a = Math.PI * 2 * ((outer ? 0.16 : 0.11) + (outer ? 0.68 : 0.78) * (k + 0.5) / m), x = F.x + Math.sin(a) * r * (k % 2 ? 1.07 : 0.95), y = F.y + Math.cos(a) * r * K * (k % 2 ? 1.07 : 0.95) + 3;
      actors.push({ p, x, y, facing: facingOf(F.x - x, (F.y - y) / K), pose: i % 3 === 1 ? 'cold' : 'stand', ring: true });
    });
    for (const k of kids) { const par = actors.find(a => a.p.id === k.with); if (par) actors.push({ p: k, x: par.x + (par.x < F.x ? -13 : 13), y: par.y + 5, facing: facingOf(F.x - par.x, (F.y - par.y) / K), pose: 'stand', kid: true }); }
    // the ones who aren't here: beside a relative who is, otherwise in the row by the edge
    // (someone marked `far`, on a level you can't reach yet, is only counted: "+N further up")
    const rowOf = p => p.state !== 'saved' && !(p.with && actors.some(a => a.p.id === p.with));
    const near = data.people.filter(p => rowOf(p) && !p.far), room = Math.max(3, Math.floor((L.pad.x - 112) / 15) + 1), shown = new Set(near.slice(0, room).map(p => p.id));
    let row = 0; const gap = Math.min(25, (L.pad.x - 112) / Math.max(1, shown.size - 1));
    L.rowMore = data.people.filter(p => rowOf(p) && !shown.has(p.id)).length;
    for (const p of data.people) {
      if (p.state === 'saved') continue;
      const rel = p.with && actors.find(a => a.p.id === p.with);
      if (rel) ghosts.push({ p, x: rel.x + (rel.x < F.x ? -14 : 14), y: rel.y + 4, small: !!(LOOKS[p.kind] || {}).child });
      else if (shown.has(p.id)) { ghosts.push({ p, x: 26 + row * gap, y: L.rowY - (row % 2) * 3, small: !!(LOOKS[p.kind] || {}).child }); row++; }
    }
    // the base's guards: soldiers at their posts (they are not people you can open)
    for (const [i, g] of (L.guards || []).entries()) actors.push({ p: { id: 'guard' + i, kind: 'soldier', state: 'saved' }, x: g.x, y: g.y, facing: g.facing, pose: 'stand', guard: true });
    L.rowN = row; walker = null; nextWalk = t + 4;
  }

  // ---- the still layer: the photograph, and the little that is drawn on it ----------------------
  function drawBack() {
    const t0 = performance.now(), { w, h, dpr, u, UH, ox, oy } = L, n = saved().length, st = stageOf(n), B = data.buildings || {}, F = L.fire;
    back.width = live.width = Math.round(w * dpr); back.height = live.height = Math.round(h * dpr);
    const x = back.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.setTransform(u * dpr, 0, 0, u * dpr, ox * dpr, 0);
    if (SITE.drawn) {
      // the engine draws the camp as it stands now (how many tents, which lamps) and this layer keeps the picture
      const r = view.getBoundingClientRect(), nT = Math.min(L.tentAll.length, 1 + st);
      L.tents = L.tentAll.slice(0, nT);
      x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#0b0f16'; x.fillRect(0, 0, back.width, back.height);
      const ok = campStill({ s: u, cx: r.left + L.cx * u, cy: r.top + L.cy * u, camp: { site: SITE.baseDrawn ? 'base' : 'camp', tracks: SITE.baseDrawn ? 0 : data.tracks || 0, sleds: SITE.baseDrawn ? 0 : data.sleds || 0, tents: nT, lit: Math.min(nT, Math.ceil(n / 2)), crates: st >= 2 || !!SITE.baseDrawn, fire: n > 0, labDark: !!(B.lab && B.lab.built === false) } },
        (gcv, gd) => x.drawImage(gcv, r.left * gd, r.top * gd, w * gd, h * gd, 0, 0, back.width, back.height));
      if (!ok && stillTries++ < 20) setTimeout(() => { built = false; if (!running && L && data) drawBack(); }, 350);      // (the pictures were not all in: again shortly)
      x.setTransform(u * dpr, 0, 0, u * dpr, ox * dpr, 0);
    }
    else if (art.ok) x.drawImage(art.img, 0, oy, UW, IH);
    else { x.fillStyle = '#0b0f16'; x.fillRect(0, 0, UW, UH); }
    // a lab nobody works in yet is dark: its green light is put out
    if (!SITE.drawn && B.lab && B.lab.built === false) { const g = x.createRadialGradient(L.lab.x, L.lab.y - 20, 6, L.lab.x, L.lab.y - 20, 78); g.addColorStop(0, 'rgba(7,10,15,.9)'); g.addColorStop(0.6, 'rgba(7,10,15,.72)'); g.addColorStop(1, 'rgba(7,10,15,0)'); x.fillStyle = g; x.fillRect(L.lab.x - 80, L.lab.y - 100, 160, 160); }
    // which tents have a lamp lit inside (one for every two people home), and lamps down to the pad once the camp is full
    L.tentAt = L.tents; L.lit = L.tents.slice(0, Math.min(L.tents.length, Math.ceil(n / 2)));
    L.lamps = st >= 3 ? [0.4, 0.75].map(f => [lerp(F.x, L.pad.x - 50, f) + 26, lerp(F.y, L.pad.y - 20, f)]) : [];
    // the row of people still out there gets its heading
    if (L.rowN || L.rowMore) { x.font = '800 8px system-ui, sans-serif'; x.fillStyle = 'rgba(214,226,244,.7)'; x.textAlign = 'left'; if ('letterSpacing' in x) x.letterSpacing = '1.4px'; x.fillText(SITE.rowTitle + (L.rowMore ? (L.rowN ? '  ' + SITE.more(L.rowMore) : SITE.moreOnly(L.rowMore)) : ''), 14, L.rowN ? L.rowY - 52 : L.rowY - 14); }
    // on a screen wider than the picture its sides fade out into the blurred copy behind (camp.css .campWide)
    if (ox > 1) { x.globalCompositeOperation = 'destination-out'; const fw = UW * 0.16; for (const [a, b2] of [[0, fw], [UW, UW - fw]]) { const g = x.createLinearGradient(a, 0, b2, 0); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(Math.min(a, b2), 0, fw, UH); } x.globalCompositeOperation = 'source-over'; }
    wide.style.display = ox > 1 ? 'block' : 'none';
    stats.staticMs = performance.now() - t0; built = true;
    // buttons over the buildings: never smaller than 64 CSS pixels either way
    const top = chips.offsetTop + chips.offsetHeight + 6;   // a label that would sit under the parts chips goes on its building instead
    const box = (id, c, bw, bh, lf, at) => { const W2 = Math.max(64, bw * u), H2 = Math.max(64, bh * u), b = spotBtn[id], want = at != null ? at : oy + lf * IH, under = want < top / u + 14, ly = under ? c.y + 10 : want; b.style.left = ox + c.x * u - W2 / 2 + 'px'; b.style.top = c.y * u - H2 / 2 + 'px'; b.style.width = W2 + 'px'; b.style.height = H2 + 'px'; label[id].style.top = (ly - c.y) * u + H2 / 2 + 'px'; };
    if (SITE.drawn) for (const [id, c, lift, bw, bh, up] of [['lab', L.lab, 14, 104, 84, 62], ['workshop', L.workshop, 14, 104, 84, 66], ['board', L.board, 12, 58, 52, 40], ['helipad', L.pad, 4, 128, 88, 46], ...(L.sled ? [['sled', L.sled, 8, 84, 60, 38]] : [])]) box(id, { x: c.x, y: c.y - lift }, bw, bh, 0, c.y - lift - up);
    else for (const id of Object.keys(SITE.boxes)) { const [fx, fy, bw, bh, lf] = SITE.boxes[id]; box(id, L.P(fx, fy), bw, bh, lf); }
  }

  // ---- the moving layer ---------------------------------------------------------------------------
  const flakes = Array.from({ length: 46 }, (_, i) => ({ x: (i * 97) % 430, y: (i * 61) % 800, r: 0.5 + (i % 4) * 0.28, v: 14 + (i % 5) * 7, w: 5 + (i % 3) * 4 }));
  const puffs = [], embers = [], sparks = [];
  let gFire = null, gTeal = null, gLamp = null, gRed = null;
  // the light each of them stands in (party/light.js): whichever of the fire, the lab's teal window, the workshop's lamp and
  // (at the base) the floodlights reaches them most; the rest is the night the picture is painted in
  const LEFT = SITE.baseDrawn ? [0.56, 0.61, 0.74] : [0.47, 0.52, 0.65], FIRE = [1.12, 0.7, 0.38], TEAL = [0.32, 0.86, 0.82], LAMP = [1, 0.76, 0.46], FLOOD = [0.62, 0.68, 0.8];
  function lightOn(px, py, big) {
    let best = { k: 0, gx: 0, gy: 1 }; const B = data.buildings || {};
    const from = (q, reach, k, col, drop) => { if (!q) return; const dx = q.x - px, dy = (q.y + (drop || 0) - py) / K, d = Math.hypot(dx, dy) || 1, v = k * Math.min(1, Math.max(0, 1.25 - d / reach)); if (v > best.k) best = { k: v, gx: dx / d, gy: dy / d, col }; };
    if (SITE.hasFire && big > 0) from(L.fire, 105 + big * 45, 0.8 + big * 0.2, FIRE);
    if (B.lab && B.lab.built !== false) from(L.labWin, 70, 0.8, TEAL, 10);
    if (B.workshop && B.workshop.built !== false) from(L.shopWin, 62, 0.85, LAMP, 10);
    if (SITE.baseDrawn) for (const q of BASE_PLAN.towers) from({ x: L.cx + q[0] - BASE_PLAN.look[0], y: L.cy + (q[1] - BASE_PLAN.look[1]) * K }, 330, 0.7, FLOOD);
    return { am: LEFT, col: best.col || FIRE, ...best };
  }
  function person(x, a, now) {
    const pose = a.pose === 'cold' ? { cold: 1 } : a.pose === 'work' ? { work: 1 } : {};
    const frame = a.walk ? Math.floor(a.walk.d / 3.4) % 12 : a.pose === 'work' ? 'k' + Math.round(Math.sin(now * 5 + a.x) * 3) : 's';
    let p = pic(a.p.kind, a.look != null ? a.look : a.facing, frame, pose, a.pose === 'cold' ? 'c' : a.pose === 'work' ? 'w' : ''); if (!p) return;
    p = litPicture(p, a.light);
    const s = 1 / (L.u * L.dpr) , w = p.cv.width * s, h = p.cv.height * s, br = a.walk ? 1 : 1 + Math.sin(now * 1.9 + a.x * 0.7) * 0.012, sh = a.pose === 'cold' ? Math.sin(now * 31 + a.x) * 0.25 : 0;
    x.drawImage(p.cv, a.x - p.ox * s + sh, a.y - p.oy * s * br, w, h * br);
    a.sx = a.x; a.sy = a.y - 20;
  }
  let x = null;
  function ghost(gh, now) {
    const s = gh.small ? 0.72 : 1, gx = gh.x, gy = gh.y, taken = gh.p.state === 'taken';
    x.save(); x.translate(gx, gy); x.scale(s, s);
    x.setLineDash([2.6, 2.4]); x.lineWidth = 1.1; x.strokeStyle = taken ? 'rgba(255,170,150,.75)' : 'rgba(200,216,240,.6)';
    // (the height of the figures now that bodies are 20% shorter: BODY_SHORTEN in party/figure.js)
    x.beginPath(); x.arc(0, -29.5, 4.6, 0, 7); x.stroke();
    x.beginPath(); x.moveTo(-6.5, -23.5); x.quadraticCurveTo(0, -26, 6.5, -23.5); x.lineTo(7.5, -10); x.lineTo(3.6, -10); x.lineTo(3.6, 0); x.lineTo(-3.6, 0); x.lineTo(-3.6, -10); x.lineTo(-7.5, -10); x.closePath(); x.stroke();
    x.setLineDash([]); x.restore();
    if (taken) {                         // a lantern kept lit for someone who was dragged away
      const f = 0.75 + Math.sin(now * 7 + gx) * 0.12 + Math.sin(now * 13 + gx * 2) * 0.08;
      x.globalAlpha = 0.55 * f; x.drawImage(gLamp, gx + 9 - 16, gy - 5 - 16, 32, 32); x.globalAlpha = 1;
      x.fillStyle = '#1b1612'; x.fillRect(gx + 6.6, gy - 8, 4.8, 8); x.fillStyle = `rgba(255,214,130,${0.8 * f + 0.2})`; x.fillRect(gx + 7.5, gy - 6.6, 3, 5); x.strokeStyle = '#1b1612'; x.lineWidth = 0.7; x.beginPath(); x.arc(gx + 9, gy - 8.6, 1.8, Math.PI, 0); x.stroke();
    } else { x.fillStyle = 'rgba(200,216,240,.55)'; x.font = '800 7px system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('?', gx, gy - 17 * s); }
    gh.sx = gx; gh.sy = gy - 18;
  }
  function frame(now) {
    raf = running ? requestAnimationFrame(frame) : 0;
    if (!running || !L || !data) return;
    if (now - last < 1000 / FPS - 3) return;
    const dt = Math.min(0.1, (now - last) / 1000 || 0.033); last = now; t += dt;
    const t0 = performance.now(), { u, dpr, ox, UH } = L, F = L.fire, n = saved().length, st = stageOf(n), B = data.buildings || {};
    if (!built) drawBack();
    picBudget = 2;
    x = live.getContext('2d'); x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, live.width, live.height); x.setTransform(u * dpr, 0, 0, u * dpr, ox * dpr, 0);
    gFire = gFire || glow(64, 'rgba(255,168,72,A)'); gTeal = gTeal || glow(40, 'rgba(90,240,222,A)'); gLamp = gLamp || glow(32, 'rgba(255,200,110,A)'); gRed = gRed || glow(16, 'rgba(255,80,60,A)');
    const big = Math.min(1, n / 9), fl = 0.82 + Math.sin(t * 9) * 0.07 + Math.sin(t * 23.7) * 0.06 + Math.sin(t * 3.1) * 0.05;
    // light on the snow: the fire's pool, the lamps, the lab's window when something new is waiting
    if (n > 0 && SITE.hasFire) { const R = (110 + big * 60) * (0.96 + fl * 0.05); x.globalAlpha = 0.72 * fl; x.drawImage(gFire, F.x - R, F.y - R * K, R * 2, R * 2 * K); x.globalAlpha = 1; }
    for (const tn of L.lit || []) { const f = 0.78 + Math.sin(t * 5 + tn.x) * 0.08 + Math.sin(t * 13 + tn.y) * 0.05; x.globalAlpha = 0.5 * f; x.drawImage(gLamp, tn.x - 30, tn.y - 26, 60, 44); x.globalAlpha = 1; }
    for (const [lx, ly] of L.lamps || []) { const f = 0.8 + Math.sin(t * 8 + lx) * 0.1; x.globalAlpha = 0.3 * f; x.drawImage(gLamp, lx - 34, ly - 10, 68, 68 * K * 0.6); x.globalAlpha = 0.8 * f; x.drawImage(gLamp, lx - 9, ly - 14, 18, 18); x.fillStyle = '#ffe2a0'; x.fillRect(lx - 0.8, ly - 5.8, 1.6, 1.6); x.globalAlpha = 1; }
    if (L.mast) { const blink = (t % 2.4) < 0.25 ? 1 : 0.25; x.globalAlpha = blink; x.drawImage(gRed, L.mast.x - 9, L.mast.y - 9, 18, 18); x.fillStyle = '#ff5a48'; x.fillRect(L.mast.x - 0.9, L.mast.y - 0.9, 1.8, 1.8); x.globalAlpha = 1; }
    if (B.lab && B.lab.built !== false) {
      const pulse = B.lab.hasNew ? 0.55 + Math.sin(t * 3.2) * 0.4 : 0.22 + Math.sin(t * 0.9) * 0.05;
      x.globalAlpha = Math.max(0, pulse); x.drawImage(gTeal, L.labWin.x - 40, L.labWin.y - 30, 80, 60); x.globalAlpha = 1;
    }
    if (B.workshop && B.workshop.built !== false) {
      const f = 0.3 + Math.sin(t * 6.3) * 0.05 + (B.workshop.hasNew ? 0.25 + Math.sin(t * 3.2) * 0.2 : 0);
      x.globalAlpha = f; x.drawImage(gLamp, L.shopWin.x - 46, L.shopWin.y - 34, 92, 68); x.globalAlpha = 1;
      // sparks off the bench while the mechanic works
      if (actors.some(a => a.pose === 'work') && Math.sin(t * 2.3) > 0.2 && sparks.length < 26) for (let i = 0; i < 2; i++) sparks.push({ x: L.bench.x, y: L.bench.y - 4, vx: -8 + Math.random() * 34, vy: -34 - Math.random() * 30, l: 0.5 + Math.random() * 0.4 });
      // smoke from the stove pipe
      if (L.pipe && Math.random() < dt * 1.6) puffs.push({ x: L.pipe.x, y: L.pipe.y, r: 3, l: 4, v: 9, c: 190 });
    }
    for (let i = sparks.length - 1; i >= 0; i--) { const s = sparks[i]; s.l -= dt; s.vy += 150 * dt; s.x += s.vx * dt; s.y += s.vy * dt; if (s.l <= 0 || s.y > L.bench.y + 14) { sparks.splice(i, 1); continue; } x.fillStyle = `rgba(255,${190 + (s.l * 80 | 0)},110,${Math.min(1, s.l * 2.4)})`; x.fillRect(s.x, s.y, 1.3, 1.3); }
    // someone gets up and walks somewhere now and then, then comes back
    if (!walker && t > nextWalk) {
      const pool = actors.filter(a => a.ring && !(LOOKS[a.p.kind] || {}).child && !actors.some(k => k.kid && k.p.with === a.p.id));
      if (pool.length > 1) { const a = pool[Math.floor(Math.random() * pool.length)], tn = (L.tentAt || [])[Math.floor(Math.random() * (L.tentAt || []).length)], goals = [[L.board.x - 4, L.board.y + 10], [L.workshop.x - 70, L.workshop.y + 22], [F.x + 60, F.y - 20]]; if (tn) goals.push([tn.x + 22, tn.y + 16]); const gq = goals[Math.floor(Math.random() * goals.length)]; walker = { a, hx: a.x, hy: a.y, hf: a.facing, gx: gq[0], gy: gq[1], phase: 0, wait: 0 }; a.walk = { d: 0 }; }
      else nextWalk = t + 6;
    }
    if (walker) {
      const a = walker.a, tx = walker.phase === 0 ? walker.gx : walker.hx, ty = walker.phase === 0 ? walker.gy : walker.hy, dx = tx - a.x, dy = ty - a.y, dist = Math.hypot(dx, dy);
      if (walker.wait > 0) { walker.wait -= dt; a.walk = null; if (walker.wait <= 0) { walker.phase = 1; a.walk = { d: 0 }; } }
      else if (dist < 1.2) { if (walker.phase === 0) { walker.wait = 2.5 + Math.random() * 3; a.walk = null; a.facing = 4; } else { a.x = walker.hx; a.y = walker.hy; a.facing = walker.hf; a.walk = null; walker = null; nextWalk = t + 5 + Math.random() * 7; } }
      else { const sp = 21 * dt; a.x += dx / dist * sp; a.y += dy / dist * sp * 0.8; a.walk.d += sp; a.facing = facingOf(dx, dy / K); }
    }
    // people look round now and then
    for (const a of actors) if (a.ring && !a.walk) { const k = Math.sin(t * 0.23 + a.x * 1.7); a.look = k > 0.93 ? (a.facing + 1) % 8 : k < -0.95 ? (a.facing + 7) % 8 : null; } else a.look = null;
    // back to front: people, outlines, the fire itself
    const list = [...actors.map(a => ({ y: a.y, a })), ...ghosts.map(g => ({ y: g.y, g })), { y: F.y + 1, fire: true }].sort((p, q) => p.y - q.y);
    // (all the shadows first: one thrown by the fire must not lie across somebody standing behind it)
    for (const a of actors) { a.light = lightOn(a.x, a.y, n > 0 ? big : 0); litShadow(x, a.x, a.y, a.light, K, 0.95); }
    for (const it of list) {
      if (it.a) person(x, it.a, t);
      else if (it.g) ghost(it.g, t);
      else if (n > 0 && SITE.hasFire) {
        const hgt = 24 + big * 16, tongue = (off, wd, h2, col, ph) => { const sway = Math.sin(t * 7 + ph) * 2.2, top = F.y - 3 - h2 * (0.86 + Math.sin(t * 11 + ph) * 0.14); x.fillStyle = col; x.beginPath(); x.moveTo(F.x + off - wd, F.y - 1); x.quadraticCurveTo(F.x + off - wd * 1.1 + sway * 0.3, F.y - h2 * 0.5, F.x + off + sway, top); x.quadraticCurveTo(F.x + off + wd * 1.1 + sway * 0.3, F.y - h2 * 0.45, F.x + off + wd, F.y - 1); x.fill(); };
        x.globalAlpha = 0.95; x.drawImage(gFire, F.x - 24, F.y - hgt * 0.7 - 22, 48, 48); x.globalAlpha = 1;
        tongue(-6, 6, hgt * 0.72, '#e0661a', 1); tongue(6, 6, hgt * 0.8, '#e87a1c', 2.3); tongue(0, 8, hgt, '#f2a516', 0); tongue(0, 4.6, hgt * 0.62, '#ffe08a', 4); tongue(-1, 2.2, hgt * 0.34, '#fff6d0', 5);
        if (Math.random() < dt * (5 + big * 8)) embers.push({ x: F.x - 5 + Math.random() * 10, y: F.y - hgt * 0.7, vx: -5 + Math.random() * 10, vy: -16 - Math.random() * 22, l: 1 + Math.random() * 1.4 });
        if (Math.random() < dt * 2.2) puffs.push({ x: F.x, y: F.y - hgt, r: 4, l: 5, v: 12, c: 150 });
      }
    }
    for (let i = embers.length - 1; i >= 0; i--) { const e = embers[i]; e.l -= dt; e.x += (e.vx + Math.sin(t * 5 + i) * 6) * dt; e.y += e.vy * dt; if (e.l <= 0) { embers.splice(i, 1); continue; } x.fillStyle = `rgba(255,${150 + (e.l * 50 | 0)},70,${Math.min(1, e.l)})`; x.fillRect(e.x, e.y, 1.1, 1.1); }
    for (let i = puffs.length - 1; i >= 0; i--) { const p = puffs[i]; p.l -= dt; p.y -= p.v * dt; p.x += (6 + Math.sin(t + i) * 3) * dt; p.r += 3.4 * dt; if (p.l <= 0) { puffs.splice(i, 1); continue; } x.fillStyle = `rgba(${p.c},${p.c + 8},${p.c + 22},${Math.min(0.16, p.l * 0.04)})`; x.beginPath(); x.arc(p.x, p.y, p.r, 0, 7); x.fill(); }
    // the flag, the helicopter's rotor and lights
    for (const [ax, ay, ph] of [[L.pad.x - 68, L.pad.y + 2, 0], [L.pad.x + 66, L.pad.y + 2, 1.2], [L.pad.x - 4, L.pad.y + 48, 0.6], [L.pad.x + 2, L.pad.y - 44, 1.8]]) { const b = 0.3 + 0.7 * Math.max(0, Math.sin(t * 2.6 + ph)); x.globalAlpha = b; x.drawImage(gRed, ax - 7, ay - 7, 14, 14); x.fillStyle = '#ff6a58'; x.fillRect(ax - 0.9, ay - 0.9, 1.8, 1.8); x.globalAlpha = 1; }
    if (data.canFly !== false && (B.helipad || {}).hasNew) { x.globalAlpha = 0.35 + Math.sin(t * 3.2) * 0.25; x.strokeStyle = '#ffd84a'; x.lineWidth = 2; x.beginPath(); x.ellipse(L.pad.x, L.pad.y + 2, 66, 46, 0, 0, 7); x.stroke(); x.globalAlpha = 1; }
    // snow drifting across everything
    x.fillStyle = 'rgba(232,240,252,.75)'; const X0 = -ox / u, span = L.UW + 2 * ox / u + 20;
    for (const f of flakes) { f.y += f.v * dt; f.x += (10 + Math.sin(t * 0.8 + f.w) * f.w) * dt; if (f.y > UH + 4) f.y = -4; const fx = X0 + ((f.x % span) + span) % span; x.fillRect(fx, f.y, f.r * 1.4, f.r * 1.4); }
    const ms = performance.now() - t0; stats.ms += ms; stats.frames++; if (ms > stats.worst) stats.worst = ms;
  }

  // ---- taps on people (the buildings have real buttons) -------------------------------------------
  // the person nearest a tap, within `reach` scene units (a tap on a building's button asks with a short reach,
  // so someone standing at their bench or the lab door can still be picked)
  function nearest(e, reach) {
    if (!L) return null; const r = live.getBoundingClientRect(), px = (e.clientX - r.left - L.ox) / L.u, py = (e.clientY - r.top) / L.u;
    let best = null, bd = reach / Math.min(1, L.u);
    for (const a of [...actors.filter(a => !a.guard).map(a => ({ p: a.p, x: a.x, y: a.y - 20 })), ...ghosts.map(g => ({ p: g.p, x: g.x, y: g.y - 18 }))]) { const d = Math.hypot(a.x - px, (a.y - py) * 0.7); if (d < bd) { bd = d; best = a.p; } }
    return best;
  }
  live.addEventListener('click', e => { const best = nearest(e, 26); if (best) tap('person', best); });

  // ---- the bar: what's on your belt, and the way out ---------------------------------------------
  function drawBar() {
    belt.replaceChildren(); chips.replaceChildren();
    const slot = (o, key, cls) => el('button', { class: 'campSlot ' + cls + (o ? '' : ' empty'), type: 'button', 'data-slot': key, 'aria-label': o ? `${o.name}: ${o.count}` : 'Empty belt slot', onclick: () => tap('belt', key) },
      o ? (hasIcon(o.icon || o.id) ? iconEl(o.icon || o.id, 22, '') : el('i', { class: 'campDot', style: `background:${o.color || '#8fa3bd'}` })) : null, el('span', { text: o ? o.name : 'Empty' }), o ? el('b', { text: String(o.count) }) : null);
    (data.belt || [null, null]).forEach((d, i) => belt.append(slot(d, i, 'dev')));
    belt.append(slot({ name: 'Boost', icon: 'boost', count: data.boosts || 0, color: '#f2c531' }, 'boost', 'fixed'), slot({ name: 'Health', icon: 'kit', count: data.health || 0, color: '#e2544a' }, 'health', 'fixed'));
    fly.textContent = data.flyLabel || 'Fly out'; fly.disabled = data.canFly === false;
    const P = data.parts || {};
    for (const [k, name, col] of [['electronics', 'Electronics', '#3fd0c0'], ['engine', 'Engine', '#e58a3a'], ['scrap', 'Scrap', '#aab4c2']]) chips.append(el('span', { class: 'campChip', 'data-part': k }, iconEl(k, 20, ''), el('span', { text: name }), el('b', { text: String(P[k] || 0) })));
    const n = saved().length, all = data.people.length;
    count.textContent = SITE.count(n, all, data.people.filter(p => p.state === 'taken').length);
    for (const id of Object.keys(NAMES)) { const b = (data.buildings || {})[id] || {}; spotBtn[id].classList.toggle('new', !!b.hasNew); spotBtn[id].classList.toggle('unbuilt', b.built === false); label[id].firstChild.textContent = b.label || NAMES[id]; spotBtn[id].setAttribute('aria-label', (b.label || NAMES[id]) + (b.hasNew ? ': something new' : '') + (b.built === false ? ': not built yet' : '')); }
  }
  function rebuild() { L = layout(); if (!L || !data) return; pics.clear(); place(); built = false; drawBack(); }
  const onVis = () => { if (document.hidden) pause(); else if (running) { last = performance.now(); if (!raf) raf = requestAnimationFrame(frame); } };
  function pause() { if (raf) cancelAnimationFrame(raf); raf = 0; }
  const api = {
    el: root, stats,
    // data: see CLAUDE.md. Call again whenever anything changes; it redraws the still layer.
    set(d) { data = { people: [], buildings: {}, upgrades: [], parts: {}, belt: [null, null], ...d }; drawBar(); rebuild(); },
    start() { if (running) return; running = true; last = performance.now(); if (!ro && typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => rebuild()); ro.observe(view); } document.addEventListener('visibilitychange', onVis); if (!L) rebuild(); if (!document.hidden) raf = requestAnimationFrame(frame); },
    stop() { running = false; pause(); document.removeEventListener('visibilitychange', onVis); },
    destroy() { api.stop(); if (ro) ro.disconnect(); ro = null; root.remove(); pics.clear(); },
    // for tests: where the buttons and people are (CSS pixels within the scene), and what stage it's at
    spots: () => Object.fromEntries(Object.keys(NAMES).map(id => { const r = spotBtn[id].getBoundingClientRect(); return [id, { x: r.left, y: r.top, w: r.width, h: r.height }]; })),
    people: () => L ? [...actors.filter(a => !a.guard).map(a => ({ id: a.p.id, state: 'saved', x: L.ox + a.x * L.u, y: (a.y - 20) * L.u })), ...ghosts.map(g => ({ id: g.p.id, state: g.p.state, x: L.ox + g.x * L.u, y: (g.y - 18) * L.u }))] : [],
    info: () => ({ stage: stageOf(saved().length), tents: L && L.lit ? L.lit.length : 0, running, units: L ? { u: L.u, UH: L.UH } : null })
  };
  return api;
}
