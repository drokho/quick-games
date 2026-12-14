import './style.css';
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { ConvexHull } from 'three/examples/jsm/math/ConvexHull.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { HapticFeedbackStyle } from '@series-inc/rundot-game-sdk';
window.__ok = true;
// every SDK call can reject; a haptic is never worth crashing over
const buzz = style => { try { RundotGameAPI.triggerHapticAsync(style).catch(() => {}); } catch (e) {} };
// analytics: fire and forget, never allowed to throw into the game
const track = (name, params) => { if (import.meta.env.DEV) (window.__ev = window.__ev || []).push([name, params]); try { RundotGameAPI.analytics.recordCustomEvent(name, params).catch(() => {}); } catch (e) {} };
const step = (n, name, funnel, order) => { try { RundotGameAPI.analytics.trackFunnelStep(n, name, funnel, order).catch(() => {}); } catch (e) {} };
// boot triad: load_started → load_finished → first_tap
step(1, 'load_started', 'boot', 0);
addEventListener('error', e => track('client_error', {message:String(e.message).slice(0, 200), where:`${e.filename}:${e.lineno}`}));
addEventListener('unhandledrejection', e => track('client_error', {message:String(e.reason && e.reason.message || e.reason).slice(0, 200), where:'promise'}));
addEventListener('pointerdown', () => step(3, 'first_tap', 'boot', 0), {once:true});
// ---------- sound: a small Web Audio engine. Every sound is a local file in public/audio (nothing is fetched from anywhere
// else). The sound effects download once the game has loaded and decode on the first tap; music downloads when it's first
// needed. sfx() is throttled (a cooldown per sound, a few copies of one sound at most, MAXV voices in all) so a collapsing
// tower can't pile up dozens of clatters
const SND = (() => {
  const AC = window.AudioContext || window.webkitAudioContext;
  // sounds with takes: sfx('drop') is a soft whoosh and sfx('land') a padded whomp, a random take each time, never the
  // same take twice running. The cooldown, voice count, loudness and pitch spread go by the group name
  const TAKES = {drop:['woosh1', 'woosh2'], land:['whomp1', 'whomp2']};
  const NAMES = ['tap', ...TAKES.drop, ...TAKES.land, 'squish', 'stick', 'star', 'ring', 'ring2', 'float', 'save', 'bank', 'creak', 'crash', 'splat', 'win', 'buy', 'fireball', 'meteor', 'whale', 'ohno', 'phew', 'oh1a', 'oh1b', 'oh2a', 'oh2b', 'oh3a', 'oh3b'];
  // per-sound loudness trim, shortest gap between two of the same sound, and random pitch spread for the ones that repeat a lot
  const VOL = {tap:.55, drop:.8, land:.85, squish:.85, stick:.45, creak:.8, crash:.85, splat:.7, fireball:.7, meteor:.8, whale:.85, ohno:.95, phew:.6};
  const GAP = {tap:.05, drop:.08, land:.07, squish:.07, stick:.07, splat:.1, star:.15, creak:1.5, crash:1.5, win:1, ring:.8, ring2:.8, float:1, save:.8, bank:.8, buy:.5, meteor:.12, fireball:.15, whale:1, ohno:2, phew:3};
  const VARY = {tap:.06, drop:.04, land:.04, squish:.12, stick:.1, splat:.12, star:.04, meteor:.1, fireball:.1, crash:.05};
  const MAXV = 8, MAXSAME = 3, MUSIC_VOL = .55;
  const url = n => `./audio/${n}.mp3`;
  let ctx = null, master = null, sfxBus = null, musBus = null, muted = false, away = false, held = false;
  const bytes = {}, bufs = {}, last = {}, prevTake = {}, musBytes = {}, musBuf = {};
  let voices = [], musWant = null, musCur = null, fetched = false, peak = 0;
  const log = [];
  const live = () => ctx && ctx.state === 'running';
  const decode = ab => new Promise((res, rej) => { try { const p = ctx.decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); } catch (e) { rej(e); } });
  function make() {
    if (ctx || !AC) return ctx;
    try {
      ctx = new AC();
      master = ctx.createGain(); master.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.connect(master);
      musBus = ctx.createGain(); musBus.gain.value = MUSIC_VOL; musBus.connect(master);
      ctx.onstatechange = () => { if (!live()) return; if (muted || away || held) sleep(); else { decodeAll(); syncMusic(); } };
    } catch (e) { ctx = null; }
    return ctx;
  }
  // runs only when sound is wanted: not muted, the page showing and the RUN app not paused
  function wake() {
    if (!ctx || muted || away || held) return;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    else { decodeAll(); syncMusic(); }
  }
  function sleep() { if (ctx && ctx.state !== 'closed') ctx.suspend().catch(() => {}); }
  // the first touch or key press is allowed to start audio. Old iOS also wants a sound played inside that touch
  function unlock() {
    if (!make()) return;
    if (!unlock.done) { unlock.done = true; try { const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0); } catch (e) {} }
    // a context can start up running: if sound is off (or the page is away) it goes straight back to sleep
    if (muted || away || held) sleep(); else wake();
    if (live() || muted) ['pointerdown', 'touchend', 'keydown'].forEach(ev => removeEventListener(ev, unlock, true));
  }
  ['pointerdown', 'touchend', 'keydown'].forEach(ev => addEventListener(ev, unlock, true));
  // after the game has loaded: download every sound effect (small files) so they're ready to decode on the first tap
  function fetchAll() {
    if (fetched) return; fetched = true;
    for (const n of NAMES) fetch(url(n)).then(r => r.ok ? r.arrayBuffer() : null).then(ab => { if (ab) { bytes[n] = ab; decodeAll(); } }).catch(() => {});
  }
  function decodeAll() {
    if (!ctx) return;
    for (const n in bytes) { const ab = bytes[n]; delete bytes[n]; decode(ab).then(b => { bufs[n] = b; }).catch(() => {}); }
  }
  function sfx(n, o = {}) {
    const rec = {n, t:+performance.now().toFixed(0), ok:false};
    if (import.meta.env.DEV) { log.push(rec); if (log.length > 400) log.shift(); }
    const have = TAKES[n] ? TAKES[n].filter(k => bufs[k]) : bufs[n] ? [n] : [];
    if (muted || !live() || !have.length) { rec.why = muted ? 'muted' : !live() ? 'asleep' : 'loading'; return false; }
    const now = ctx.currentTime;
    if (now - (last[n] ?? -9) < (GAP[n] ?? .3)) { rec.why = 'gap'; return false; }
    voices = voices.filter(v => v.end > now);
    if (!o.force && (voices.length >= MAXV || voices.filter(v => v.n === n).length >= MAXSAME)) { rec.why = 'busy'; return false; }
    const pick = have.length > 1 ? have.filter(k => k !== prevTake[n]) : have, take = pick[Math.floor(Math.random() * pick.length)], buf = bufs[take];
    if (TAKES[n]) prevTake[n] = rec.take = take;
    const v = VARY[n] || 0, rate = (o.rate || 1) * (1 + (Math.random() * 2 - 1) * v);
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = buf; s.playbackRate.value = rate; rec.rate = +rate.toFixed(3);
    const dur = buf.duration / rate;
    g.gain.value = Math.max(0, Math.min(1.5, (o.vol ?? 1) * (VOL[n] ?? 1)));
    s.connect(g); g.connect(sfxBus); s.start();
    s.onended = () => { try { g.disconnect(); } catch (e) {} };
    voices.push({n, end:now + dur}); last[n] = now; peak = Math.max(peak, voices.length);
    rec.ok = true; return true;
  }
  // music: one looping track at a time, crossfading when it changes. Only the playing track stays decoded
  async function syncMusic() {
    if (!live()) return;
    const n = musWant;
    if (musCur && musCur.n === n) return;
    if (musCur) {
      const c = musCur; musCur = null;
      if (c.g) { c.g.gain.cancelScheduledValues(ctx.currentTime); c.g.gain.setTargetAtTime(0, ctx.currentTime, .35); }
      setTimeout(() => { try { c.s && c.s.stop(); c.g && c.g.disconnect(); } catch (e) {} if (c.n !== musWant && !(musCur && musCur.n === c.n)) delete musBuf[c.n]; }, 2200);
    }
    if (!n) return;
    const me = musCur = {n};
    try {
      if (!musBuf[n]) {
        if (!musBytes[n]) musBytes[n] = await fetch(url(`music_${n}`)).then(r => { if (!r.ok) throw new Error('music ' + r.status); return r.arrayBuffer(); });
        // decodeAudioData takes the buffer it's given, so it gets a copy and the download stays for next time
        musBuf[n] = await decode(musBytes[n].slice(0));
      }
    } catch (e) { if (musCur === me) musCur = null; return; }
    if (musCur !== me || !live()) { if (musCur === me) musCur = null; return; }
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = musBuf[n]; s.loop = true; s.connect(g); g.connect(musBus);
    g.gain.setValueAtTime(0, ctx.currentTime); g.gain.linearRampToValueAtTime(1, ctx.currentTime + 1.4);
    s.start(); me.s = s; me.g = g;
  }
  function music(n) { musWant = n; syncMusic(); }
  // the crowd: while the tower leans too far they go "oh?", a short worried question, every so often. Each "oh?" is a
  // one-shot on its own gain, outside the voice cap and the per-sound throttle, always at its recorded pitch (rate 1, no
  // random spread). crowd(x) is called every frame with how worked up they are, 0 to 1: the first "oh?" comes as soon as
  // x goes above 0, and then they keep coming, overlapping, until the tower settles or falls (a new one every ~0.65 s
  // when mild, ~0.3 s at the limit, with a little jitter, so 2 to 4 are going at once), louder, and from a bigger, more
  // alarmed crowd as x climbs. Each one is a bit quieter than a lone clip so the overlap doesn't get harsh. crowd(0) lets the last one fade out; crowd(0, true) cuts it
  const OH = [['oh1a', 'oh1b'], ['oh2a', 'oh2b'], ['oh3a', 'oh3b']];
  // x is about .3 at the warning line and .9 at the tilt limit (1 once it's tipping): k maps that onto 0..1 for the spacing
  // and the volume, and the takes go mild below .5, medium to .75, strong above
  const CROWD_VOL = .55, OH_MAX = 5, OH_GAP0 = .65, OH_GAP1 = .3, OH_JIT = .2, OH_X0 = .3, OH_X1 = .9;
  let crowdX = 0, crowdOn = false, ohLast = -9, ohJit = 1, ohPrev = null, ohs = [];
  const ohLog = [];
  const ohK = x => Math.max(0, Math.min(1, (x - OH_X0) / (OH_X1 - OH_X0)));
  const ohTier = x => x < .5 ? 0 : x < .75 ? 1 : 2;
  const ohGap = x => (OH_GAP0 + (OH_GAP1 - OH_GAP0) * ohK(x)) * ohJit;
  function ohPlay(x) {
    const tier = ohTier(x), have = OH[tier].filter(n => bufs[n]);
    if (!have.length) return false;
    if (ohs.length >= OH_MAX) return true;
    // a random take, never the same one twice running
    const pick = have.length > 1 ? have.filter(n => n !== ohPrev) : have;
    const n = pick[Math.floor(Math.random() * pick.length)];
    const now = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain(), vol = CROWD_VOL * (.55 + .45 * ohK(x));
    s.buffer = bufs[n]; s.playbackRate.value = 1; g.gain.value = vol;
    s.connect(g); g.connect(sfxBus); s.start();
    const o = {s, g}; ohs.push(o);
    s.onended = () => { ohs = ohs.filter(v => v !== o); try { g.disconnect(); } catch (e) {} };
    ohPrev = n; ohLast = now; ohJit = 1 + (Math.random() * 2 - 1) * OH_JIT;
    if (import.meta.env.DEV) { ohLog.push({n, tier, x:+x.toFixed(3), vol:+vol.toFixed(3), rate:s.playbackRate.value, detune:s.detune.value, t:+now.toFixed(3)}); if (ohLog.length > 200) ohLog.shift(); }
    return true;
  }
  function ohStop(fast) {
    if (!ohs.length) return;
    if (fast || !live()) { for (const o of ohs) { try { o.s.stop(); } catch (e) {} try { o.g.disconnect(); } catch (e) {} } ohs = []; return; }
    const now = ctx.currentTime;
    for (const o of ohs) { const g = o.g.gain; g.cancelScheduledValues(now); g.setValueAtTime(g.value, now); g.setTargetAtTime(0, now, .12); }
  }
  function crowd(x, fast = false) {
    x = Math.max(0, Math.min(1, x || 0));
    const on = x > 0 && !muted && ctx && live();
    if (!on) { if (crowdOn || fast || ohs.length) ohStop(fast || muted); crowdOn = false; crowdX = 0; ohLast = -9; return; }
    const now = ctx.currentTime;
    // the first one straight away, then the next once the gap for the current lean has passed (if it's still loading, try next frame)
    if ((!crowdOn || now - ohLast >= ohGap(x)) && !ohPlay(x) && !crowdOn) return;
    crowdOn = true; crowdX = x;
  }
  function setMuted(m) {
    muted = !!m;
    if (!ctx) return;
    if (muted) sleep(); else wake();
  }
  // the page hidden or the RUN app paused: everything goes quiet until it's back
  document.addEventListener('visibilitychange', () => { away = document.visibilityState === 'hidden'; if (away) sleep(); else wake(); });
  const hold = on => { held = on; if (on) sleep(); else wake(); };
  return {sfx, music, crowd, setMuted, fetchAll, hold, get muted() { return muted; },
    debug:{log, get state() { return ctx ? ctx.state : 'none'; }, get voices() { return ctx ? voices.filter(v => v.end > ctx.currentTime).length : 0; }, get peak() { return peak; }, resetPeak() { peak = 0; },
      get music() { return musCur && musCur.g ? musCur.n : null; }, get musicWant() { return musWant; }, get loaded() { return Object.keys(bufs); },
      get crowd() { return {on:crowdOn, x:+crowdX.toFixed(3), playing:ohs.length, rates:ohs.map(o => o.s.playbackRate.value), log:ohLog}; }}};
})();
const sfx = SND.sfx;
{
const $ = id => document.getElementById(id);
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({canvas, antialias:true, alpha:true});
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xc4e7f3, 24, 75);
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
const hemi = new THREE.HemisphereLight(0xe2f5ff, 0x6a8f5a, 1.3); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, {left:-8, right:8, top:8, bottom:-8, near:1, far:50});
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);
const glow = new THREE.PointLight(0xff6a20, 0, 30, 1.2); scene.add(glow);

// while a jelly piece is being built, JELLY holds its tint and every material comes out as see-through jelly
let JELLY = null;
// ---------- art style: cel shading (three flat tones) with a dark ink outline round every solid thing ----------
const INK = 0x1b2440;
const toonRamp = (() => { const t = new THREE.DataTexture(new Uint8Array([105, 185, 255]), 3, 1, THREE.RedFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t; })();
// only what a toon material understands; old 'metalness' hints just brighten shiny things a touch
function toon(c, o = {}) {
  const m = new THREE.MeshToonMaterial({color:c, gradientMap:toonRamp});
  for (const k of ['emissive', 'emissiveIntensity', 'transparent', 'opacity', 'side', 'fog', 'depthWrite']) if (o[k] !== undefined) m[k] = k === 'emissive' ? new THREE.Color(o[k]) : o[k];
  if (o.metalness > .4 && o.emissive === undefined) m.emissive = new THREE.Color(c).multiplyScalar(.18);
  return m;
}
const M = (c, o = {}) => JELLY !== null ? JM(new THREE.Color(c).lerp(new THREE.Color(JELLY), .6).getHex()) : toon(c, o);
const JM = c => toon(c, {transparent:true, opacity:.84, emissive:c, emissiveIntensity:.25});
const inkMat = new THREE.MeshBasicMaterial({color:INK, side:THREE.BackSide});
let OUTLINE = true;
const noRay = () => {};
// the outline is a slightly fattened copy of the mesh drawn inside out in ink: about the same thickness whatever the shape's size
function ink(m, th = .028) {
  const g = m.geometry; g.computeBoundingBox();
  const sz = g.boundingBox.getSize(new THREE.Vector3()), c = g.boundingBox.getCenter(new THREE.Vector3());
  if (Math.max(sz.x, sz.y, sz.z) < .14) return m;
  const h = new THREE.Mesh(g, inkMat), sc = new THREE.Vector3(1 + 2 * th / Math.max(sz.x, .06), 1 + 2 * th / Math.max(sz.y, .06), 1 + 2 * th / Math.max(sz.z, .06));
  h.scale.copy(sc); h.position.set(c.x * (1 - sc.x), c.y * (1 - sc.y), c.z * (1 - sc.z));
  h.userData.hull = true; h.raycast = noRay; m.add(h);
  return m;
}
// a physics shape (and its offset, for addShape) that is exactly a mesh's outline (its convex hull), so roofs, cones and spikes collide where they're drawn.
// Pass a low-poly stand-in geometry for round things. Call once the mesh is posed inside its piece
function cvx(m, geo = m.geometry) {
  m.updateWorldMatrix(true, false);
  const pa = geo.attributes.position, pts = [];
  for (let i = 0; i < pa.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pa, i).applyMatrix4(m.matrixWorld));
  const h = new ConvexHull().setFromPoints(pts), idx = new Map(), vertices = [], faces = [];
  // centred on its own middle (cannon wants the shape's origin inside it), and placed back with an offset
  const c = new THREE.Vector3(); h.vertices.forEach(v => c.add(v.point)); c.divideScalar(h.vertices.length || 1);
  for (const f of h.faces) {
    const fi = []; let e = f.edge;
    do { const v = e.head(); if (!idx.has(v)) { idx.set(v, vertices.length); vertices.push(new CANNON.Vec3(v.point.x - c.x, v.point.y - c.y, v.point.z - c.z)); } fi.push(idx.get(v)); e = e.next; } while (e !== f.edge);
    faces.push(fi);
  }
  return [new CANNON.ConvexPolyhedron({vertices, faces}), new CANNON.Vec3(c.x, c.y, c.z)];
}
const mk = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return OUTLINE ? ink(m) : m; };
// rounded boxes read as toys rather than blocks
// giant props: a thicker outline so it still reads from far away, and no shadow (the sun's shadow box only covers the island)
const big = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; return OUTLINE ? ink(m, .09) : m; };
const RB = (w, h, d) => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * .22);
const V = (x, y, z) => new CANNON.Vec3(x, y, z);
// a texture drawn on a canvas
const canvasTex = (w, h, draw) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; return tx; };
const rnd = (a, b) => a + Math.random() * (b - a);

// ---------- levels ----------
const LEVELS = {
  sea: {name:'Calm Sea', short:'Sea', blurb:'A floating island. Gentle tipping.', over:'Splash!', swatch:'linear-gradient(#5fb7ea,#22a9bd)',
    bg:'linear-gradient(#5fb7ea,#a9dcf3 50%,#c4e7f3)', fog:[0xc4e7f3, 24, 75], hemi:[0xe2f5ff, 0x6a8f5a, 1.3], sun:[0xfff1d6, 2.4], glow:[0, 0], ex:12,
    floor:-.6, deathY:-1.2, piv:-.6, bot:-1, tilt:{g:.3, k:6, d:2.5, lim:.3, a:.85}, look:[1, .8, 3.4], first:'crate', die:'splash', cloud:0xffffff,
    css:{cab1:'#1d5f7a', cab2:'#123f52', trim:'#ffd95a', col:'#0c3446', heat:'#0a5a8a'}},
  lava: {name:'Backyard BBQ', short:'BBQ', blurb:'Balanced on a skewer over a hot grill.', over:'Toasted!', swatch:'linear-gradient(#6ec2f2,#6cc24a 60%,#e8542a)',
    bg:'linear-gradient(#4fa8ec,#8fd0f6 45%,#cdeefa 75%,#e2f5fb)', fog:[0xd2eefa, 34, 120], hemi:[0xeaf6ff, 0x7aa860, 1.35], sun:[0xfff1d6, 2.4], glow:[0xff7a30, 12], ex:10,
    floor:-5.5, deathY:-4.9, piv:-2.6, bot:-2.9, tilt:{g:.45, k:5, d:1.1, lim:.5, a:.6}, look:[-.8, -.2, 4.6], first:'coalbag', die:'burn', cloud:0xffffff,
    css:{cab1:'#3f8a3a', cab2:'#2a6328', trim:'#ffc43a', col:'#173d1a', heat:'#ff5a1f'}},
  moon: {name:'Tiny Moon', short:'Moon', blurb:'Low gravity. Lose a piece to space.', over:'Lost in space!', swatch:'linear-gradient(#0b1030,#7a5cff)',
    bg:'radial-gradient(ellipse at 70% 15%,#2a2f6a,#0b1030 55%,#05060f)', fog:[0x0b1030, 34, 95], hemi:[0xc8d4ff, 0x30304a, 1.25], sun:[0xffffff, 2.7], glow:[0, 0], ex:10, grav:-3.6,
    floor:-4, deathY:-3.4, piv:-.6, bot:-2, tilt:{g:.35, k:5, d:1.1, lim:.42, a:.75}, look:[.6, .6, 3.6], first:'pod', die:'drift', cloud:0, isl:[0xb8bcc8, 0x8a8f9c, 0x5a5e6a],
    css:{cab1:'#1c2448', cab2:'#10152e', trim:'#7ad7ff', col:'#0a0e22', heat:'#7a5cff'}},
  spikes: {name:'Cactus', short:'Cactus', blurb:'Hangs in the sun over a giant cactus. Jelly bursts on its needles.', over:'Splat!', swatch:'linear-gradient(#7cc8f6,#5cbf5a 60%,#e07a4a)',
    bg:'linear-gradient(#5fb4ee,#a8dcf8 45%,#fff1d8 80%)', fog:[0xfdf0d6, 50, 150], hemi:[0xfffaf0, 0xc8a070, 1.45], sun:[0xfff2d0, 2.5], glow:[0, 0], ex:8,
    floor:-6.5, deathY:-4.8, piv:0, bot:-2.9, tilt:{g:.32, k:4.5, d:.8, lim:.5, a:1.6}, look:[-2.2, -1.4, 5.2], first:'jcrate', die:'burst', cloud:0xffffff,
    css:{cab1:'#3f8f4a', cab2:'#2b6a36', trim:'#ff8ab8', col:'#163d20', heat:'#ff4a7a'}},
  sky: {name:'Balloon Sky', short:'Sky', blurb:'Held up by balloons, high above the clouds.', over:'Poof!', swatch:'linear-gradient(#7ec8ff,#ffd0b0)',
    bg:'linear-gradient(#5aaef0,#9fd4fb 40%,#ffe3c8 85%)', fog:[0xffe6d0, 26, 80], hemi:[0xf4fbff, 0xffc8a8, 1.35], sun:[0xfff4e0, 2.3], glow:[0, 0], ex:10,
    floor:-7, deathY:-4.6, piv:0, bot:-2.9, tilt:{g:.34, k:4.8, d:.9, lim:.46, a:1.2}, look:[-1.8, -1.2, 4.8], first:'basket', die:'poof', cloud:0xffffff,
    css:{cab1:'#3a7ad0', cab2:'#2a5aa0', trim:'#ffb81f', col:'#1a3a70', heat:'#ff8a5a'}},
  ice: {name:'Lemonade', short:'Lemonade', blurb:'An ice cube in a giant glass. Cold glue snaps easily.', over:'Brrr!', swatch:'linear-gradient(#bfe8ff,#4a8ac0)',
    bg:'linear-gradient(#bfe6f0,#fdf3c8 55%,#fff8dc)', fog:[0xfdf0c4, 24, 76], hemi:[0xf0f8ff, 0x8ab0c8, 1.35], sun:[0xffffff, 2.2], glow:[0, 0], ex:9, glue:16000,
    floor:-.6, deathY:-1.2, piv:-.6, bot:-1, tilt:{g:.3, k:6, d:2.2, lim:.32, a:.9}, look:[1, .8, 3.4], first:'iceblock', die:'splash', cloud:0xffffff, isl:[0xf4fbff, 0xa8d8f0, 0x5a9ac0],
    css:{cab1:'#3a7aa8', cab2:'#2a5a80', trim:'#7ad7ff', col:'#12324a', heat:'#3aa0ff'}},
};
let L = LEVELS.sea, lvId = 'sea';

// ---------- world ----------
const world = new CANNON.World({gravity: V(0, -9.82, 0)});
world.solver.iterations = 22;
// how calm the island is: a multiplier on what pushes it, on the spring that rights it, and on how fast its wobble dies out
const calmPush = () => .55 + .25 * diff(), CALM_K = 1.3, CALM_D = 1.5;
// a see-saw island (the main one and the floating one): the weight on it, in its own frame. Weight high up makes any lean
// worse (like balancing a broom); weight sitting right on it (ground) steadies it. piv: how far its top is above its pivot
// (negative), keep: which pieces stand on it, extra: one more body weighing on it (the floating island once it has fallen on)
function seesawLoad(body, T, piv, e, keep, extra) {
  let tx = 0, tz = 0, ground = 0, high = 0;
  const inv = body.quaternion.conjugate();
  const add = b => {
    const l = inv.vmult(b.position.vsub(body.position)), hh = Math.max(0, l.y + piv);
    tx += b.mass * (l.z + T.a * hh * Math.sin(e.x)); tz -= b.mass * (l.x - T.a * hh * Math.sin(e.z));
    if (hh < 1) ground += b.mass;
    high += b.mass * hh;
  };
  for (const p of pieces) if (p.landed && !p.dead && keep(p)) add(p.b);
  if (extra) add(extra);
  return {tx, tz, ground, high, inv, K:T.k * (1 + .7 * ground)};
}
// ...then one step of its spin about one axis: the push leans it, a spring pulls it back and the wobble dies out (tuned calmer:
// pushes lean it less, the spring pulls back harder and the wobble dies out sooner)
const seesawSpin = (w, push, e, K, T, dt) => w + (push * T.g * calmPush() - e * K * CALM_K - w * T.d * CALM_D) * dt;
// at its tilt limit it stops leaning any further that way
const seesawLim = (w, e, T) => Math.abs(e) > T.lim && Math.sign(w) === Math.sign(e) ? 0 : w;
// glue joints: full strength (stiffer than cannon's default 1e7) where a piece sits squarely on what's below it,
// bendy where it only just touches (perched on a corner or a tip), so a well-supported, wide tower stays rigid and a wobbly one sways
const stiffen = (lc, s = 1) => { for (const e of lc.equations) e.setSpookParams(4e7 * s * s, 3, 1 / 60); return lc; };
function contactOf(a, b) {
  if (a === islandBody || b === islandBody || a === floatBody || b === floatBody) return 1;
  a.updateAABB(); b.updateAABB(); const A = a.aabb, B = b.aabb;
  const ox = Math.min(A.upperBound.x, B.upperBound.x) - Math.max(A.lowerBound.x, B.lowerBound.x), oz = Math.min(A.upperBound.z, B.upperBound.z) - Math.max(A.lowerBound.z, B.lowerBound.z);
  return Math.min(1, Math.max(.3, Math.sqrt(Math.max(0, ox) * Math.max(0, oz)) / .9));
}
world.defaultContactMaterial.friction = 1.1;
world.defaultContactMaterial.restitution = .02;
const jellyMat = new CANNON.Material('jelly');
world.addContactMaterial(new CANNON.ContactMaterial(jellyMat, world.defaultMaterial, {friction:1.2, restitution:.28}));
world.addContactMaterial(new CANNON.ContactMaterial(jellyMat, jellyMat, {friction:1.2, restitution:.3}));

// ---------- island ----------
// the island tilts about a pivot: its waterline (sea), the tip of a skewer (BBQ) or the cord knot on top (cactus windowsill)
const island = new THREE.Group(), islandIn = new THREE.Group(); island.add(islandIn); scene.add(island);
const islMats = [M(0x6cc24a), M(0xf0d29a), M(0x6e5f52)];
islandIn.add(mk(new THREE.CylinderGeometry(3, 3.05, .18, 28), islMats[0], 0, -.09, 0));
islandIn.add(mk(new THREE.CylinderGeometry(3.15, 2.1, 1.5, 28), islMats[1], 0, -.9, 0));
const under = mk(new THREE.ConeGeometry(2.1, .95, 9), islMats[2], 0, -2.125, 0); under.rotation.x = Math.PI; islandIn.add(under);
// moon craters on the island's top
const craters = new THREE.Group(); islandIn.add(craters);
[[1.4, .6, .45], [-1.2, -1.3, .35], [-.9, 1.5, .28], [.7, -1.8, .3], [2.1, -.6, .22]].forEach(([x, z, r]) => {
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, r * .22, 5, 18).rotateX(Math.PI / 2), M(0xc8ccd6)); rim.position.set(x, .01, z); rim.scale.y = .5; rim.receiveShadow = true; craters.add(rim);
  const pit = new THREE.Mesh(new THREE.CircleGeometry(r, 18).rotateX(-Math.PI / 2), M(0x7a7e8a)); pit.position.set(x, .005, z); craters.add(pit);
});
const knot = mk(new THREE.CylinderGeometry(.26, .34, .14, 12), M(0x8a8f9c, {metalness:.6, roughness:.4}), 0, .07, 0); islandIn.add(knot);
const islandBody = new CANNON.Body({type: CANNON.Body.KINEMATIC});
islandBody.addShape(new CANNON.Cylinder(3, 3, 1, 24), V(0, -.5, 0));
world.addBody(islandBody);
let wx = 0, wz = 0;

// ---------- scenery ----------
const groups = {sea:new THREE.Group(), lava:new THREE.Group(), moon:new THREE.Group(), spikes:new THREE.Group(), sky:new THREE.Group(), ice:new THREE.Group()};
Object.values(groups).forEach(g => scene.add(g));
const waveGeo = new THREE.PlaneGeometry(90, 90, 50, 50); waveGeo.rotateX(-Math.PI / 2);
const wavePos = waveGeo.attributes.position, waveNrm = waveGeo.attributes.normal, waveBase = Float32Array.from(wavePos.array);
const seaMat = M(0x22a9bd, {roughness:.45});
const waves = new THREE.Mesh(waveGeo, seaMat); waves.receiveShadow = true; scene.add(waves);
// sea: a few rocks
[[5.2,-1.5,.5],[-5.8,1,.7],[4,4.5,.35],[-3.5,-5,.45]].forEach(([x,z,s]) => { const r = mk(new THREE.DodecahedronGeometry(s), M(0x9a9184), x, -.55, z); r.rotation.set(x, z, 0); groups.sea.add(r); });
// backyard BBQ: the island sits on a giant skewer stuck through the grate of a kettle grill, glowing coals below, a sunny lawn and a fence far beyond
const GF = LEVELS.lava.floor, GR = 17;
const bbqCoals = [];
{
  const steel = M(0xc8ccd4, {metalness:.6}), enamel = M(0x24262e);
  // the skewer: a steel rod up through the grate with a chunk of pepper and onion threaded on low down
  groups.lava.add(mk(new THREE.CylinderGeometry(.11, .11, 4.4, 10), steel, 0, -4.8, 0));
  groups.lava.add(mk(new THREE.ConeGeometry(.11, .3, 10), steel, 0, -2.45, 0));
  const pep = mk(RB(.62, .5, .62), M(0xe83a2a), 0, -4.55, 0); pep.rotation.y = .5; groups.lava.add(pep);
  const oni = mk(RB(.58, .42, .58), M(0xf6e7c8), 0, -3.9, 0); oni.rotation.y = 1.2; groups.lava.add(oni);
  groups.lava.add(mk(RB(.6, .16, .6), M(0x5fb83a), 0, -3.48, 0));
  // the grate: steel bars across a ring (no ink on the thin bars, they read against the coals)
  const bars = [];
  for (let x = -GR + .6; x < GR; x += .9) { const l = 2 * Math.sqrt(GR * GR - x * x); bars.push(new THREE.CylinderGeometry(.09, .09, l, 6).rotateX(Math.PI / 2).translate(x, 0, 0)); }
  [-.5, .5].forEach(f => bars.push(new THREE.CylinderGeometry(.08, .08, 2 * GR * Math.sqrt(1 - f * f), 6).rotateZ(Math.PI / 2).translate(0, -.1, GR * f)));
  const grate = new THREE.Mesh(mergeGeometries(bars), steel); grate.position.y = GF - .1; grate.receiveShadow = true; groups.lava.add(grate);
  groups.lava.add(big(new THREE.TorusGeometry(GR, .22, 8, 64).rotateX(Math.PI / 2), steel, 0, GF - .1, 0));
  // the kettle: a black enamel bowl with a rolled rim, three legs down to the lawn
  const bowl = big(new THREE.SphereGeometry(GR + .9, 48, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), enamel, 0, GF + .4, 0); bowl.material = enamel.clone(); bowl.material.side = THREE.DoubleSide; bowl.scale.y = .5; groups.lava.add(bowl);
  groups.lava.add(big(new THREE.TorusGeometry(GR + .9, .45, 10, 72).rotateX(Math.PI / 2), enamel, 0, GF + .4, 0));
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + .3, l = big(new THREE.CylinderGeometry(.5, .5, 12, 10), steel, Math.cos(a) * 11, GF - 9, Math.sin(a) * 11); l.rotation.set(Math.sin(a) * .25, 0, -Math.cos(a) * .25); groups.lava.add(l); }
  // coals: a heap of briquettes, some dark, some glowing, over an orange bed
  const bed = new THREE.Mesh(new THREE.CircleGeometry(GR - 1, 48).rotateX(-Math.PI / 2), M(0xc8401a, {emissive:0xb02a00, emissiveIntensity:.6})); bed.position.y = GF - 2.3; groups.lava.add(bed);
  const bq = new THREE.SphereGeometry(.55, 8, 5); bq.scale(1, .62, .85);
  const dark = [], hot = [];
  for (let x = -GR; x < GR; x += 1.05) for (let z = -GR; z < GR; z += 1.05) { const d = Math.hypot(x, z); if (d < GR - 1.6) (Math.random() < .22 ? hot : dark).push([x + rnd(-.3, .3), GF - 2.05 + rnd(-.1, .15) + (d > GR - 4 ? -(d - GR + 4) * .35 : 0), z + rnd(-.3, .3)]); }
  const m4 = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  [[dark, M(0x34302f)], [hot, M(0xff8a3a, {emissive:0xff4a10, emissiveIntensity:.85})]].forEach(([list, mat]) => {
    const im = new THREE.InstancedMesh(bq, mat, list.length);
    list.forEach(([x, y, z], i) => im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(rnd(-.3, .3), rnd(0, 6), rnd(-.3, .3))), one)));
    groups.lava.add(im);
  });
  hot.forEach(c => bbqCoals.push(c));
  // the lawn far below, a white picket fence round the yard, a big tree and some bushes
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(40.5, 48).rotateX(-Math.PI / 2), M(0x7cc85a)); lawn.position.y = GF - 14; groups.lava.add(lawn);
  const stripes = new THREE.Mesh(new THREE.RingGeometry(40, 160, 48, 1).rotateX(-Math.PI / 2), M(0x6cba4c)); stripes.position.y = GF - 13.95; groups.lava.add(stripes);
  const ps = new THREE.Shape(); ps.moveTo(-.9, 0); ps.lineTo(.9, 0); ps.lineTo(.9, 9); ps.lineTo(0, 10.4); ps.lineTo(-.9, 9); ps.closePath();
  const pg = new THREE.ExtrudeGeometry(ps, {depth:.4, bevelEnabled:false}).translate(0, -5.2, -.2), pin = pg.clone().scale(1.1, 1.03, 1.6);
  const FD = 52, picks = [];
  for (let side = 0; side < 4; side++) for (let u = -FD; u <= FD; u += 2.6) picks.push([side, u]);
  const pw = new THREE.InstancedMesh(pg, M(0xfdfaf2), picks.length), pi = new THREE.InstancedMesh(pin, inkMat, picks.length);
  picks.forEach(([side, u], i) => { const a = side * Math.PI / 2, x = Math.sin(a) * -FD + Math.cos(a) * u, z = Math.cos(a) * -FD - Math.sin(a) * u; m4.compose(new THREE.Vector3(x, GF - 14 + 5.2, z), q.setFromEuler(e.set(0, a, 0)), one); pw.setMatrixAt(i, m4); pi.setMatrixAt(i, m4); });
  groups.lava.add(pi, pw);
  for (let side = 0; side < 4; side++) [3, 7.4].forEach(h => { const r = big(new THREE.BoxGeometry(2 * FD + 2, .8, .4), M(0xece6d8), 0, GF - 14 + h, 0); const a = side * Math.PI / 2; r.position.x = Math.sin(a) * -(FD + .5); r.position.z = Math.cos(a) * -(FD + .5); r.rotation.y = a; groups.lava.add(r); });
  const leaf = M(0x4fae3a), leaf2 = M(0x3f9a30), bark = M(0x8a5a32);
  [[-20, -44, 1], [34, 20, .85], [-38, 26, .9]].forEach(([x, z, s]) => {
    const tr = new THREE.Group(); tr.position.set(x, GF - 14, z); tr.scale.setScalar(s); groups.lava.add(tr);
    tr.add(big(new THREE.CylinderGeometry(1.6, 2.4, 22, 12), bark, 0, 11, 0));
    [[0, 26, 0, 9], [-6, 21, 2, 6.5], [6, 22, 1, 7], [2, 31, -1, 6]].forEach(([cx, cy, cz, r], i) => tr.add(big(new THREE.IcosahedronGeometry(r, 1), i % 2 ? leaf2 : leaf, cx, cy, cz)));
  });
  [[-6, -47, 4], [8, -46, 3.4], [16, -47, 4.4], [-30, -46, 3.6], [47, -10, 4], [-47, 4, 3.8], [12, 47, 4], [-16, 47, 3.4]].forEach(([x, z, r], i) => {
    const bu = big(new THREE.IcosahedronGeometry(r, 1), i % 2 ? leaf : leaf2, x, GF - 14 + r * .5, z); bu.scale.y = .8; groups.lava.add(bu);
    groups.lava.add(big(new THREE.IcosahedronGeometry(r * .7, 1), i % 2 ? leaf2 : leaf, x + r * .8, GF - 14 + r * .35, z + .5));
  });
  // a striped lawn chair and a red-and-white picnic blanket off to one side
  const chair = new THREE.Group(); chair.position.set(22, GF - 14, -30); chair.rotation.y = -.7; groups.lava.add(chair);
  const cs = M(0x3aa0e8), cw = M(0xffffff);
  for (let i = 0; i < 5; i++) chair.add(big(new THREE.BoxGeometry(1.6, .4, 7), i % 2 ? cw : cs, -3.2 + i * 1.6, 4, 0));
  for (let i = 0; i < 5; i++) { const bk = big(new THREE.BoxGeometry(1.6, 7, .4), i % 2 ? cw : cs, -3.2 + i * 1.6, 7.2, -3.8); bk.rotation.x = -.35; chair.add(bk); }
  [[-4, 2, 3.4], [4, 2, 3.4], [-4, 2, -3.4], [4, 2, -3.4]].forEach(([x, y, z]) => chair.add(big(new THREE.CylinderGeometry(.25, .25, 4, 6), steel, x, y, z)));
}
// spikes (the cactus windowsill): the island hangs from a macramé plant hanger over a giant potted barrel cactus
const SF = LEVELS.spikes.floor;
// the cord hangs from a hook high above; its bottom end follows the island as it swings. It's only a picture: pieces pass through it
const rope = mk(new THREE.CylinderGeometry(.06, .06, 40, 6).translate(0, -20, 0), M(0xf3e6c8), 0, 40, 0); groups.spikes.add(rope);
{
  // macramé knots and a wooden bead tied along the cord (children of the cord, so they swing with it)
  const cordM = M(0xf3e6c8), beadM = M(0xc8925a);
  [-28.6, -29.2].forEach(y => { const k = mk(new THREE.SphereGeometry(.2, 10, 6), cordM, 0, y, 0); k.scale.y = .8; rope.add(k); });
  rope.add(mk(new THREE.TorusGeometry(.26, .14, 6, 12).rotateX(Math.PI / 2), beadM, 0, -29.9, 0));
  [0, 1, 2, 3].forEach(i => { const a = i * Math.PI / 2, t = mk(new THREE.CylinderGeometry(.035, .035, 1.3, 4), cordM, Math.cos(a) * .18, -28, Math.sin(a) * .18); t.rotation.set(Math.sin(a) * .25, 0, -Math.cos(a) * .25); rope.add(t); });
}
const ROPE = 8, swing = {x:0, z:0, vx:0, vz:0};
// the "pit" is the top of a giant barrel cactus: a ribbed green dome bristling with pale needles, in a terracotta pot on a sunny windowsill
const CR = 13, CYS = .6, CC = SF - CR * CYS, NRIB = 22;
// a point on the ribbed dome: polar angle th from the top, azimuth ph; the ribs bulge out between shallow grooves
const ribK = (ph, th) => 1 - .07 * Math.sin(th) * Math.pow(1 - (.5 + .5 * Math.cos(NRIB * ph)), 1.4);
const cactusPt = (ph, th, out = new THREE.Vector3()) => { const k = ribK(ph, th) * CR; return out.set(Math.sin(th) * Math.cos(ph) * k, CC + Math.cos(th) * k * CYS, Math.sin(th) * Math.sin(ph) * k); };
const pitFloor = (() => {
  const g = new THREE.SphereGeometry(1, 110, 22, 0, Math.PI * 2, 0, Math.PI * .62), pa = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < pa.count; i++) { v.fromBufferAttribute(pa, i); const th = Math.acos(Math.max(-1, Math.min(1, v.y))), ph = Math.atan2(v.z, v.x); cactusPt(ph, th, v); pa.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals();
  const m = big(g, M(0x4fae4a)); m.receiveShadow = true; groups.spikes.add(m); return m;
})();
{
  // areoles (little white woolly tufts) along every rib, each sprouting a star of pale needles
  const areoles = [], ph0 = Math.PI / NRIB * 0;
  for (let i = 0; i < NRIB; i++) for (let th = .07; th < Math.PI * .5; th += .085) {
    // near the top the ribs crowd together: there, only every other rib (and the very crown, only every fourth) carries needles
    if (th < .25 && i % 2) continue; if (th < .12 && i % 4) continue;
    areoles.push([i * 2 * Math.PI / NRIB + ph0 + (i % 2 ? .0 : 0), th + (i % 2 ? .04 : 0)]);
  }
  // each needle is a pale shaft with an orange tip, painted in vertex colours so all of them are one instanced draw
  const tint = (g, c) => { const col = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const NPER = 5, needle = mergeGeometries([tint(new THREE.ConeGeometry(.075, 1, 3, 1, true).translate(0, .5, 0), 0xfff3c4), tint(new THREE.ConeGeometry(.032, .24, 3, 1, true).translate(0, .89, 0), 0xe8923a)]);
  const needleM = M(0xffffff); needleM.vertexColors = true; const spikeMesh = new THREE.InstancedMesh(needle, needleM, areoles.length * NPER);
  const fluff = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.22, 0), M(0xffffff), areoles.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), sc = new THREE.Vector3(), d = new THREE.Vector3();
  let k = 0;
  areoles.forEach(([ph, th], j) => {
    cactusPt(ph, th, p); cactusPt(ph + .01, th, a).sub(p); cactusPt(ph, th + .01, b).sub(p); n.crossVectors(a, b).normalize(); if (n.y < 0 && th < 1) n.negate();
    if (n.dot(p.clone().setY(p.y - CC)) < 0) n.negate();
    const t1 = b.clone().normalize(), t2 = new THREE.Vector3().crossVectors(n, t1).normalize();
    m4.compose(p, q.identity(), sc.set(1, .7, 1)); fluff.setMatrixAt(j, m4);
    for (let s = 0; s < NPER; s++) {
      // one straight out, the rest fanned round it
      if (s === 0) d.copy(n); else { const aa = s * Math.PI * 2 / (NPER - 1) + j; d.copy(n).multiplyScalar(.75).addScaledVector(t1, Math.cos(aa) * .7).addScaledVector(t2, Math.sin(aa) * .7).normalize(); }
      q.setFromUnitVectors(up, d); const h = s === 0 ? rnd(1.15, 1.4) : rnd(.7, 1);
      m4.compose(p, q, sc.set(1, h, 1)); spikeMesh.setMatrixAt(k, m4); k++;
    }
  });
  spikeMesh.receiveShadow = true; groups.spikes.add(spikeMesh, fluff);
  // a ring of pink flowers round the crown, out beyond the island
  const petal = M(0xff7ab8), petal2 = M(0xffb3d6), mid = M(0xffd23a);
  for (let i = 0; i < 7; i++) {
    const ph = i * Math.PI * 2 / 7 + .3, th = .6 + (i % 2) * .06, f = new THREE.Group(); cactusPt(ph, th, f.position); f.position.y += .3;
    const nn = new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.cos(th) / CYS, Math.sin(th) * Math.sin(ph)).normalize(); f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), nn); groups.spikes.add(f);
    const s = .62 + (i % 3) * .1; f.scale.setScalar(s);
    for (let j = 0; j < 7; j++) { const aa = j / 7 * Math.PI * 2, pe = mk(new THREE.SphereGeometry(.55, 7, 5), j % 2 ? petal : petal2, Math.cos(aa) * .7, .45, Math.sin(aa) * .7); pe.scale.set(1.5, .45, .8); pe.rotation.set(0, -aa, .45); f.add(pe); }
    f.add(mk(new THREE.CylinderGeometry(.3, .45, .7, 10), petal, 0, .2, 0));
    f.add(mk(new THREE.SphereGeometry(.38, 10, 8), mid, 0, .65, 0));
  }
}
// the windowsill: a deep white-painted ledge in a sunny bay, with a big window onto a garden, curtains, and other giant pot plants
const SILL = CC - 7, BX = 36, BZ0 = -36, BZ1 = 22, BH = 78;
const roomTex = (w, h, draw, rx = 1, ry = 1) => { const t = canvasTex(w, h, draw); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; };
{
  const room = new THREE.Group(); groups.spikes.add(room);
  const tm = (c, map, o) => { const m = M(c, o); m.map = map; return m; };
  const white = M(0xfdfaf2), wallC = 0xfff1d8;
  // the terracotta pot, with a rolled rim, a painted band, and a dark soil top round the cactus
  const PT = CC + 3.8, PH = PT - SILL;
  const potM = M(0xd96f45), rimM = M(0xe8875a), band = M(0xfff1d8);
  room.add(big(new THREE.CylinderGeometry(CR + 1.2, CR - 1.4, PH, 40), potM, 0, SILL + PH / 2, 0));
  room.add(big(new THREE.CylinderGeometry(CR + 2.2, CR + 1.9, 3.4, 40), rimM, 0, PT - 1.2, 0));
  room.add(new THREE.Mesh(new THREE.CircleGeometry(CR + 2.2, 40).rotateX(-Math.PI / 2).translate(0, PT + .45, 0), M(0x6a4630)));
  // white polka dots painted round the pot
  for (let r = 0; r < 1; r++) for (let i = 0; i < 18; i++) {
    const a = (i + r * .5) / 18 * Math.PI * 2, y = SILL + PH * .42, rr = CR - 1.4 + 2.6 * (y - SILL) / PH + .05;
    const dot = new THREE.Mesh(new THREE.CircleGeometry(.95, 16), band); dot.position.set(Math.cos(a) * rr, y, Math.sin(a) * rr); dot.lookAt(dot.position.x * 2, y + 1.2 * 0, dot.position.z * 2); room.add(dot);
  }
  // the sill: a thick painted board across the bay, with the wall of the bay rising either side and behind
  room.add(big(RB(2 * BX + 4, 3, BZ1 - BZ0 + 2), white, 0, SILL - 1.5, (BZ0 + BZ1) / 2 + 1));
  const paper = roomTex(64, 64, (g, w, h) => { g.fillStyle = '#fff1d8'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe2b8'; g.fillRect(0, 0, w / 2, h); }, 1, 1);
  const paperM = tm(0xffffff, paper), wall = (w, h, x, y, z, ry) => { const pg = new THREE.PlaneGeometry(w, h), uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * w / 8); const m = new THREE.Mesh(pg, paperM); m.position.set(x, y, z); m.rotation.y = ry; room.add(m); };
  // the room behind: the bay's side walls run on to a back wall with a child's drawing on it, above a wooden floor far below the sill
  const BK = 60, FL = SILL - 34, ZH = (BZ0 + BK) / 2;
  wall(BK - BZ0, BH + 34, -BX, (FL + SILL + BH) / 2, ZH, Math.PI / 2); wall(BK - BZ0, BH + 34, BX, (FL + SILL + BH) / 2, ZH, -Math.PI / 2);
  wall(2 * BX, BH + 34, 0, (FL + SILL + BH) / 2, BK, Math.PI);
  wall(2 * BX, SILL - 3 - FL, 0, (SILL - 3 + FL) / 2, BZ1 + 2.1, 0);
  room.add(new THREE.Mesh(new THREE.PlaneGeometry(2 * BX, BK - BZ1).rotateX(-Math.PI / 2).translate(0, FL, (BK + BZ1) / 2), M(0xc8925a)));
  const draw = canvasTex(128, 96, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(100, 22, 13, 0, 7); g.fill();
    g.strokeStyle = '#ffd23a'; g.lineWidth = 3; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(100 + Math.cos(a) * 17, 22 + Math.sin(a) * 17); g.lineTo(100 + Math.cos(a) * 24, 22 + Math.sin(a) * 24); g.stroke(); }
    g.fillStyle = '#4fae4a'; g.beginPath(); g.ellipse(46, 58, 18, 22, 0, 0, 7); g.fill(); g.fillRect(28, 52, 8, 16); g.fillStyle = '#d96f45'; g.fillRect(26, 74, 40, 18);
    g.fillStyle = '#ff7ab8'; g.beginPath(); g.arc(46, 36, 6, 0, 7); g.fill(); g.fillStyle = '#1b2440'; g.fillRect(39, 54, 3, 4); g.fillRect(50, 54, 3, 4); });
  const pic = new THREE.Group(); pic.position.set(-8, SILL + 22, BK - .2); pic.rotation.y = Math.PI; room.add(pic);
  pic.add(big(new THREE.BoxGeometry(18, 14, .8), M(0xff8ab8)));
  const pp = new THREE.Mesh(new THREE.PlaneGeometry(15.5, 11.5), tm(0xffffff, draw)); pp.position.z = .45; pic.add(pp);
  // the window wall: a big window from the sill up, framed in white with a cross of glazing bars
  const WW = 2 * BX - 6, WB = SILL + 2, WT = SILL + 62, WCY = (WB + WT) / 2, WH = WT - WB;
  const garden = canvasTex(512, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h * .7); gr.addColorStop(0, '#4fb4f4'); gr.addColorStop(1, '#bfe8ff'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,250,215,.55)'; g.beginPath(); g.arc(400, 92, 56, 0, 7); g.fill(); g.fillStyle = '#fff6c0'; g.beginPath(); g.arc(400, 92, 36, 0, 7); g.fill();
    const cloud = (x, y, s) => { g.fillStyle = '#ffffff'; [[0, 0, 22], [24, -10, 26], [50, 0, 20], [22, 8, 20]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, 7); g.fill(); }); };
    cloud(60, 90, 1.2); cloud(230, 60, .9); cloud(300, 170, .7); cloud(40, 210, .6);
    // far hills, then houses with bright roofs, round trees, a fence and the lawn
    g.fillStyle = '#9ad98a'; g.beginPath(); g.moveTo(0, 330); for (let x = 0; x <= w; x += 8) g.lineTo(x, 300 - Math.sin(x * .012) * 22 - Math.sin(x * .03) * 8); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    const house = (x, y, ww, hh, wallc, roof) => { g.fillStyle = wallc; g.fillRect(x, y - hh, ww, hh); g.fillStyle = roof; g.beginPath(); g.moveTo(x - 8, y - hh); g.lineTo(x + ww / 2, y - hh - ww * .55); g.lineTo(x + ww + 8, y - hh); g.fill();
      g.fillStyle = '#7ad7ff'; g.fillRect(x + ww * .18, y - hh * .72, ww * .22, hh * .26); g.fillRect(x + ww * .6, y - hh * .72, ww * .22, hh * .26); g.fillStyle = '#8a5a3a'; g.fillRect(x + ww * .42, y - hh * .4, ww * .16, hh * .4); };
    house(30, 368, 74, 54, '#fff6e0', '#e5533d'); house(150, 360, 64, 62, '#ffd9a0', '#4f7ad8'); house(330, 372, 80, 50, '#ffe3f0', '#e5533d'); house(440, 362, 60, 60, '#d8f0ff', '#ffae2e');
    const tree = (x, y, r) => { g.fillStyle = '#8a5a3a'; g.fillRect(x - 4, y - r, 8, r + 4); g.fillStyle = '#3f9a4a'; g.beginPath(); g.arc(x, y - r * 1.4, r, 0, 7); g.fill(); g.fillStyle = '#5cbf5a'; g.beginPath(); g.arc(x - r * .3, y - r * 1.6, r * .55, 0, 7); g.fill(); };
    tree(125, 380, 22); tree(272, 384, 30); tree(420, 386, 18); tree(500, 384, 24);
    g.fillStyle = '#6cc24a'; g.fillRect(0, 384, w, h); g.fillStyle = '#7fd35a'; for (let i = 0; i < 6; i++) g.fillRect(0, 400 + i * 20, w, 8);
    g.fillStyle = '#ffffff'; for (let x = 4; x < w; x += 22) { g.fillRect(x, 392, 12, 36); g.beginPath(); g.moveTo(x, 392); g.lineTo(x + 6, 384); g.lineTo(x + 12, 392); g.fill(); } g.fillRect(0, 402, w, 5); g.fillRect(0, 418, w, 5);
    [[60, 470, '#ff5a7a'], [150, 455, '#ffd23a'], [260, 480, '#ffffff'], [370, 462, '#ff8ad8'], [470, 476, '#ffd23a']].forEach(([x, y, c]) => { g.fillStyle = c; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + Math.cos(k * 1.26) * 7, y + Math.sin(k * 1.26) * 7, 6, 0, 7); g.fill(); } g.fillStyle = '#ffae2e'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); });
  });
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(WW, WH), new THREE.MeshBasicMaterial({map:garden, fog:false})); pane.position.set(0, WCY, BZ0 - .5); room.add(pane);
  [[0, WT + 1, WW + 4, 2], [0, WB - .2, WW + 4, 1.4], [-WW / 2 - 1, WCY, 2, WH + 2], [WW / 2 + 1, WCY, 2, WH + 2], [0, WCY + 6, WW, 1.1], [0, WCY, 1.1, WH]].forEach(([x, y, w, h]) => room.add(big(new THREE.BoxGeometry(w, h, 1.6), white, x, y, BZ0 + .2)));
  // wall above the window
  wall(2 * BX, BH - (WT + 2 - SILL), 0, (WT + 2 + SILL + BH) / 2, BZ0 - .1, 0);
  // curtains: soft yellow drapes with white dots, tied back either side, on a wooden pole
  const dots = roomTex(64, 64, (g, w) => { g.fillStyle = '#ffd86a'; g.fillRect(0, 0, w, w); g.fillStyle = '#fff6d0'; [[16, 16], [48, 48]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }); }, 3, 6);
  [-1, 1].forEach(sx => {
    const cu = big(new THREE.CylinderGeometry(3.2, 5.4, WH + 4, 14, 1, true, 0, Math.PI), tm(0xffffff, dots, {side:THREE.DoubleSide}), sx * (WW / 2 - 1.5), WCY - 1, BZ0 + 4);
    cu.rotation.y = sx > 0 ? -Math.PI / 2 : Math.PI / 2; cu.scale.z = .55; room.add(cu);
    room.add(big(new THREE.TorusGeometry(2.6, .45, 6, 16).rotateX(Math.PI / 2), M(0xff7ab8), sx * (WW / 2 - 1.5), WCY - 10, BZ0 + 4));
  });
  room.add(big(new THREE.CylinderGeometry(.6, .6, WW + 10, 8).rotateZ(Math.PI / 2), M(0xc8925a), 0, WT + 4, BZ0 + 4));
  // the hanger's hook up under the top of the bay
  room.add(big(new THREE.CylinderGeometry(1.4, 1.8, .8, 16), white, 0, 40.4, 0));
  room.add(big(new THREE.TorusGeometry(1.1, .3, 8, 20), M(0xc8925a), 0, 39.2, 0));
  room.add(new THREE.Mesh(new THREE.PlaneGeometry(2 * BX, BZ1 - BZ0).rotateX(Math.PI / 2), M(wallC)).translateY(40.8).translateZ((BZ0 + BZ1) / 2));
  // an aloe in a blue pot, back left
  const potA = new THREE.Group(); potA.position.set(-19, SILL, -22); room.add(potA);
  potA.add(big(new THREE.CylinderGeometry(6.2, 4.6, 10, 24), M(0x5aa8e0), 0, 5, 0));
  potA.add(big(new THREE.CylinderGeometry(6.8, 6.8, 1.8, 24), M(0x7ac0f0), 0, 9.8, 0));
  potA.add(new THREE.Mesh(new THREE.CircleGeometry(6.3, 24).rotateX(-Math.PI / 2).translate(0, 10.75, 0), M(0x6a4630)));
  const aloeM = M(0x7cc38a), leaf = new THREE.ConeGeometry(1.3, 1, 6).translate(0, .5, 0);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4, tilt = i < 3 ? .12 + i * .08 : .35 + (i % 4) * .12, len = 15 - (i % 4) * 1.6 - (i < 3 ? 0 : 1), l = big(leaf.clone(), aloeM, Math.cos(a) * .8, 10.5, Math.sin(a) * .8);
    l.scale.set(1, len, .45); l.rotation.set(0, -a, 0); l.rotateZ(-tilt); potA.add(l);
  }
  // a fat round echeveria rosette in a yellow pot, back right
  const potE = new THREE.Group(); potE.position.set(21, SILL, -16); room.add(potE);
  potE.add(big(new THREE.CylinderGeometry(6.8, 5.8, 7, 24), M(0xffd23a), 0, 3.5, 0));
  potE.add(big(new THREE.CylinderGeometry(7.2, 7.2, 1.4, 24), M(0xffe27a), 0, 7.2, 0));
  const ech = M(0x9ad0c0), echTip = M(0xff9ab8), pad = new THREE.SphereGeometry(1, 10, 6);
  [[8, 5.2, .25, 2.6], [7, 3.6, .75, 2.2], [6, 2, 1.25, 1.8], [4, .7, 1.6, 1.4]].forEach(([n, r, up, s], ring) => {
    for (let i = 0; i < n; i++) {
      const a = (i + ring * .5) / n * Math.PI * 2, lf = big(pad.clone(), ech, Math.cos(a) * r, 8.4 + ring * 1.3, Math.sin(a) * r);
      lf.scale.set(s * 1.25, s * .55, s * .9); lf.rotation.set(0, -a, up); potE.add(lf);
      potE.add(mk(new THREE.ConeGeometry(.35 * s, .9 * s, 6).rotateZ(-Math.PI / 2), echTip, Math.cos(a) * (r + s * 1.2), 8.6 + ring * 1.3 + up * s * .5, Math.sin(a) * (r + s * 1.2)));
    }
  });
  // a little bunny-ear cactus in a pink pot, peeking up behind the big one
  const potB = new THREE.Group(); potB.position.set(6, SILL, -29); room.add(potB);
  potB.add(big(new THREE.CylinderGeometry(4.6, 3.6, 7, 20), M(0xff8ab8), 0, 3.5, 0));
  potB.add(big(new THREE.CylinderGeometry(5, 5, 1.4, 20), M(0xffaad0), 0, 7.2, 0));
  const opM = M(0x6cc24a), padG = new THREE.SphereGeometry(1, 16, 12);
  [[0, 12.5, 0, 4.4, 0], [-3.4, 19.5, 0, 2.8, .5], [3.2, 20.5, 0, 2.6, -.45], [-.4, 21.5, .5, 2.2, .05]].forEach(([x, y, z, s, rz]) => { const p = big(padG.clone(), opM, x, y, z); p.scale.set(s * .8, s * 1.15, s * .38); p.rotation.z = rz; potB.add(p); });
  // a watering can on the sill, front left
  const can = new THREE.Group(); can.position.set(-22, SILL, 8); can.rotation.y = .7; room.add(can);
  const canM = M(0x4fc2b0);
  can.add(big(new THREE.CylinderGeometry(4, 4.4, 8, 24), canM, 0, 4, 0));
  can.add(big(new THREE.CylinderGeometry(3.4, 4, 1, 24), M(0x6ad8c4), 0, 8.4, 0));
  const spout = big(new THREE.CylinderGeometry(.5, .9, 9, 10), canM, 6.6, 6.5, 0); spout.rotation.z = -.95; can.add(spout);
  can.add(big(new THREE.CylinderGeometry(1.4, .9, 1.2, 12), M(0x6ad8c4), 10.2, 9.1, 0).rotateZ(-.95));
  can.add(big(new THREE.TorusGeometry(3, .55, 8, 20, Math.PI), canM, -1, 8.2, 0));
}
// moon: a starfield, a ringed planet and a little blue world far away
{
  const n = 700, pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const u = rnd(-1, 1), a = rnd(0, 6.28), r = 85, q = Math.sqrt(1 - u * u); pos[i * 3] = Math.cos(a) * q * r; pos[i * 3 + 1] = u * r; pos[i * 3 + 2] = Math.sin(a) * q * r; }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  groups.moon.add(new THREE.Points(sg, new THREE.PointsMaterial({color:0xffffff, size:.45, fog:false, transparent:true, opacity:.9})));
  const planet = new THREE.Mesh(new THREE.SphereGeometry(9, 28, 18), toon(0xe0a070, {fog:false, emissive:0x3a1a10, emissiveIntensity:.4}));
  planet.position.set(-34, 16, -66); groups.moon.add(planet);
  const pr = new THREE.Mesh(new THREE.RingGeometry(12, 17, 48), new THREE.MeshBasicMaterial({color:0xf0d0a0, side:THREE.DoubleSide, transparent:true, opacity:.55, fog:false}));
  pr.position.copy(planet.position); pr.rotation.set(1.25, .25, 0); groups.moon.add(pr);
  const earth = new THREE.Mesh(new THREE.SphereGeometry(2.4, 20, 14), toon(0x3a8ae0, {fog:false, emissive:0x10306a, emissiveIntensity:.5}));
  earth.position.set(30, 22, -58); groups.moon.add(earth);
}
// sky: a sea of fat clouds below, and balloons tied round the island's rim, floating straight up (they tilt with it)
const puffMat = M(0xffffff), puffPink = M(0xffe8f0), skyPuffs = [], puffIMs = [], puffM = new THREE.Matrix4();
{
  const r = (() => { let a = 7; return () => (a = (a * 16807) % 2147483647) / 2147483647; })();
  // two instanced meshes (white and pink) instead of a mesh per puff: they drift, so their matrices are rewritten each frame
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, d = 3 + r() * 30, s = 1.6 + r() * 2.6; skyPuffs.push({x:Math.cos(a) * d, y:LEVELS.sky.floor + r() * .8 - .4, z:Math.sin(a) * d, s, pink:!(i % 5), i}); }
  const pg = new THREE.IcosahedronGeometry(1, 1);
  [puffMat, puffPink].forEach((mat, k) => {
    const list = skyPuffs.filter(p => p.pink === !!k), im = new THREE.InstancedMesh(pg, mat, list.length);
    list.forEach((p, j) => { p.im = im; p.j = j; }); im.receiveShadow = true; im.frustumCulled = false; groups.sky.add(im); puffIMs.push(im);
  });
  stepPuffs(0);
}
function stepPuffs(dt) {
  for (const p of skyPuffs) {
    p.x += dt * .25 * (1 + p.i % 3 * .3); if (p.x > 34) p.x = -34;
    puffM.makeScale(p.s, p.s * .55, p.s).setPosition(p.x, p.y, p.z); p.im.setMatrixAt(p.j, puffM);
  }
  for (const im of puffIMs) im.instanceMatrix.needsUpdate = true;
}
const balloons = new THREE.Group(); islandIn.add(balloons);
[0xff4f6a, 0xffc83a, 0x4fb8ff, 0x6ad46a, 0xb98aff, 0xff9a3a].forEach((c, i) => {
  const a = 1.31 + Math.PI / 6 + i * Math.PI / 3, h = 3.5 + (i % 2) * .7 + (i % 3) * .2, x = Math.cos(a) * 2.95, z = Math.sin(a) * 2.95, bm = mk(new THREE.SphereGeometry(.62, 18, 14), M(c), x, h, z); bm.scale.y = 1.18; bm.castShadow = false; balloons.add(bm);
  const knotB = mk(new THREE.ConeGeometry(.1, .16, 8), M(c), x, h - .78, z); balloons.add(knotB);
  // each string runs straight up from the rim
  const str = new THREE.Mesh(new THREE.CylinderGeometry(.012, .012, h - .85, 4), new THREE.MeshBasicMaterial({color:0x5a5a6a}));
  str.position.set(x, (h - .85) / 2, z); balloons.add(str);
});
// ice: the floe floats in a giant glass of lemonade, with ice cubes, a striped straw, a lemon slice and rising bubbles
const lemonade = new THREE.Mesh(new THREE.CircleGeometry(31, 64).rotateX(-Math.PI / 2), M(0xf4d25a)); lemonade.position.y = LEVELS.ice.floor; lemonade.receiveShadow = true; groups.ice.add(lemonade);
const cubes = [];
[[7, -6, 2.6], [-8.5, -3, 2], [-5, -13, 3.4], [12, -12, 3.8], [-14, 2, 2.6], [14, 1, 2.1], [2, -18, 3]].forEach(([x, z, s], i) => {
  const c = big(RB(s, s, s), toon(0xeaf8ff, {transparent:true, opacity:.82}), x, LEVELS.ice.floor + s * .18, z); c.rotation.set(rnd(-.3, .3), x, rnd(-.3, .3)); c.userData.y = c.position.y; c.userData.p = i; groups.ice.add(c); cubes.push(c);
});
{
  const stripes = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#ff4a6a'; for (let i = -2; i < 3; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + 16, 0); g.lineTo(i * 32 + 16 + 64, 64); g.lineTo(i * 32 + 64, 64); g.fill(); } });
  stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping; stripes.repeat.set(2, 14);
  const sm = toon(0xffffff); sm.map = stripes;
  const straw = big(new THREE.CylinderGeometry(1, 1, 60, 20, 1, true), sm, 0, 0, 0); straw.material.side = THREE.DoubleSide;
  const sg = new THREE.Group(); sg.add(straw); sg.position.set(0, LEVELS.ice.floor + 6, -21); sg.rotation.set(-.25, 0, -.42); groups.ice.add(sg);
  const wheel = canvasTex(256, 256, (g, w) => {
    const c = w / 2; g.fillStyle = '#f2c81e'; g.beginPath(); g.arc(c, c, c, 0, 7); g.fill();
    g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(c, c, c * .86, 0, 7); g.fill();
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; g.fillStyle = '#ffe873'; g.beginPath(); g.moveTo(c + Math.cos(a + .08) * 10, c + Math.sin(a + .08) * 10); g.arc(c, c, c * .78, a + .08, a + Math.PI / 5 - .08); g.closePath(); g.fill(); }
  });
  const lm = toon(0xffffff); lm.map = wheel;
  const lemon = big(new THREE.CylinderGeometry(6.5, 6.5, .9, 48), [toon(0xf2c81e), lm, lm], -9, LEVELS.ice.floor + .1, -15); lemon.rotation.set(.18, 0, .12); lemon.userData.y = lemon.position.y; groups.ice.add(lemon); cubes.push(lemon);
  // the glass itself: a faint curved wall behind everything, and its rim
  const glass = new THREE.Mesh(new THREE.CylinderGeometry(31, 31, 34, 64, 1, true), new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.16, side:THREE.BackSide, depthWrite:false}));
  glass.position.y = LEVELS.ice.floor + 13; groups.ice.add(glass);
  const shine = new THREE.Mesh(new THREE.CylinderGeometry(30.8, 30.8, 30, 64, 1, true, -.5, .35), new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.35, side:THREE.BackSide, depthWrite:false}));
  shine.position.y = LEVELS.ice.floor + 13; groups.ice.add(shine);
}
const bubbleTex = canvasTex(32, 32, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(16, 16, 12, 0, 7); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(11, 11, 3, 0, 7); g.fill(); });
const snow = (() => { const n = 220, pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) { pos[i * 3] = rnd(-16, 16); pos[i * 3 + 1] = rnd(-1, 16); pos[i * 3 + 2] = rnd(-16, 10); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({color:0xffffff, size:.32, map:bubbleTex, transparent:true, opacity:.85, depthWrite:false})); groups.ice.add(pts); return g; })();
// one giant everyday thing per world, so the island reads as tiny
const grillDog = [];
const duck = new THREE.Group(), ball = new THREE.Group(), cheese = new THREE.Group(), plane = new THREE.Group();
{
  const yel = M(0xffd23a), org = M(0xff8a1f), blk = M(0x1a1018);
  duck.add(big(new THREE.SphereGeometry(3, 28, 20), yel, 0, 1, 0)); duck.children[0].scale.set(1.35, .85, 1);
  duck.add(big(new THREE.SphereGeometry(2, 24, 18), yel, 2.3, 3.6, 0));
  const beak = big(new THREE.SphereGeometry(1, 18, 12), org, 4.1, 3.3, 0); beak.scale.set(1.1, .38, .9); duck.add(beak);
  const tail = big(new THREE.ConeGeometry(1.1, 2.2, 14), yel, -3.9, 2.2, 0); tail.rotation.z = .9; duck.add(tail);
  const wing = big(new THREE.SphereGeometry(1.6, 18, 12), M(0xf5c020), -.2, 1.6, 2.4); wing.scale.set(1.2, .6, .4); duck.add(wing);
  [-1, 1].forEach(sz => duck.add(big(new THREE.SphereGeometry(.32, 12, 10), blk, 3.4, 4.2, sz * .95)));
  duck.position.set(-9, LEVELS.sea.floor - .4, -22); duck.rotation.y = -.9; groups.sea.add(duck);
  // beach ball: six coloured wedges inside one outline
  [0xff4a4a, 0xffffff, 0x3a8aff, 0xffd23a, 0xffffff, 0x4ac46a].forEach((c, i) => { const w = new THREE.Mesh(new THREE.SphereGeometry(2.4, 12, 16, i * Math.PI / 3, Math.PI / 3), M(c)); w.castShadow = true; ball.add(w); });
  const bi = new THREE.Mesh(new THREE.SphereGeometry(2.4 * 1.03, 24, 16), inkMat); ball.add(bi);
  ball.position.set(1.5, LEVELS.sea.floor + 1.4, -17); ball.rotation.x = .5; groups.sea.add(ball);
  // a giant hot dog sizzling on the grate behind the island, grill marks and all
  {
    const hd = new THREE.Group(), sm = M(0xc8502a), mark = M(0x5a2010);
    hd.add(big(new THREE.CapsuleGeometry(1.5, 13, 6, 20).rotateZ(Math.PI / 2), sm));
    for (let i = 0; i < 6; i++) { const gm = new THREE.Mesh(new THREE.TorusGeometry(1.5, .22, 4, 20, Math.PI * .6), mark); gm.rotation.set(0, Math.PI / 2, Math.PI * .15); gm.position.x = -5 + i * 2; hd.add(gm); }
    hd.position.set(-3, GF + 1.5, -13); hd.rotation.y = .12; groups.lava.add(hd); grillDog.push(hd);
  }
  // moon: a floating wedge of cheese, holes and all
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(9, 0); sh.lineTo(0, 4.2); sh.closePath();
  const ch = big(new THREE.ExtrudeGeometry(sh, {depth:5, bevelEnabled:true, bevelSize:.25, bevelThickness:.25, bevelSegments:2}), M(0xffcf4a)); cheese.add(ch);
  const hole = M(0xe0a020); [[1.8, 1, .7], [4, .8, .5], [1.2, 2.6, .45], [3.2, 1.9, .3], [6, .7, .4]].forEach(([x, y, r]) => { [-.27, 5.27].forEach(z => { const d = new THREE.Mesh(new THREE.CircleGeometry(r, 18), hole); d.position.set(x, y, z); if (z < 0) d.rotation.y = Math.PI; cheese.add(d); }); });
  cheese.position.set(-9, 3, -26); cheese.rotation.set(.3, -.6, .15); groups.moon.add(cheese);
  // sky: a paper aeroplane looping round far out
  const pg = new THREE.BufferGeometry(), v = [0, 0, 6, -4, .3, -4, 0, 0, -3,  0, 0, 6, 0, 0, -3, 4, .3, -4,  0, 0, 6, 0, 0, -3, 0, -1.4, -3.4];
  pg.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); pg.computeVertexNormals();
  const pm = new THREE.Mesh(pg, toon(0xfdfcf6, {side:THREE.DoubleSide})); plane.add(pm);
  plane.add(new THREE.LineSegments(new THREE.EdgesGeometry(pg), new THREE.LineBasicMaterial({color:INK})));
  plane.scale.setScalar(1.4); groups.sky.add(plane);
}
// sea: a ring of foam where the island meets the water
const foam = new THREE.Mesh(new THREE.TorusGeometry(3.25, .14, 6, 40).rotateX(Math.PI / 2), M(0xffffff)); foam.scale.y = .4; scene.add(foam);
const clouds = [], cloudMat = M(0xffffff, {roughness:1});
for (let i = 0; i < 5; i++) {
  const c = new THREE.Group();
  [[0,0,1.6],[1.5,-.2,1.2],[-1.4,-.3,1.1]].forEach(([x,y,s]) => { const p = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 1), cloudMat); p.position.set(x, y, 0); p.scale.y = .6; c.add(p); });
  c.position.set(-30 + i * 14, 9 + (i % 3) * 3, -28 - (i % 2) * 8); scene.add(c); clouds.push(c);
}

// ---------- static scenery, baked ----------
// every scenery mesh is a draw call of its own, and its ink outline another. Once the worlds are built, the parts that never
// move are merged: one mesh per look (same material settings), and all their outlines into one ink mesh drawn after them.
// Anything that moves or gets shown and hidden on its own is passed in skip and left alone (or baked inside its own group)
islMats.forEach(m => m.userData.live = true); cloudMat.userData.live = true;
const matKey = m => m.userData.live ? m.uuid : [m.type, m.color && m.color.getHex(), m.emissive && m.emissive.getHex(), m.emissiveIntensity, m.transparent, m.opacity, m.side, m.map ? m.map.uuid : '', m.fog, m.depthWrite].join();
// big scenery that catches shadows: the lowest quality stage turns that off
const shadowCatchers = [];
function bake(root, skip = []) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), buckets = new Map(), hulls = [], done = [], wp = new THREE.Vector3();
  const rel = o => new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
  const only = (g, names, m) => { const o = new THREE.BufferGeometry(); for (const n of names) if (g.attributes[n]) o.setAttribute(n, g.attributes[n].clone()); if (g.index) o.setIndex(g.index.clone()); return o.applyMatrix4(m); };
  (function walk(o) {
    if (o !== root && (skip.includes(o) || !o.visible)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.userData.hull && !Array.isArray(o.material) && !o.material.transparent && o.children.every(c => c.userData.hull)) {
      const m = rel(o);
      if (m.determinant() > 0) {
        const mat = o.material, names = mat.map ? ['position', 'normal', 'uv'] : ['position', 'normal'];
        // only things near the island can throw a shadow anyone sees (the sun's shadow box covers just the island)
        o.getWorldPosition(wp); const cast = o.castShadow && Math.hypot(wp.x, wp.z) < 9;
        // and only scenery round the middle can catch one: far-off or huge things (lawn, walls) skip the shadow lookup
        const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
        const bs = g.boundingSphere.clone().applyMatrix4(o.matrixWorld), recv = o.receiveShadow && Math.hypot(bs.center.x, bs.center.z) < 14 && bs.radius < 40;
        const key = matKey(mat) + '|' + cast + recv + '|' + !!g.index;
        if (!buckets.has(key)) buckets.set(key, {mat, cast, recv, geos:[]});
        buckets.get(key).geos.push(only(o.geometry, names, m));
        for (const h of o.children) if (h.visible) hulls.push(only(o.geometry, ['position'], rel(h)));
        done.push(o); return;
      }
    }
    o.children.forEach(walk);
  })(root);
  done.forEach(o => o.parent.remove(o));
  for (const b of buckets.values()) {
    const m = new THREE.Mesh(mergeGeometries(b.geos), b.mat); m.castShadow = b.cast; m.receiveShadow = b.recv; root.add(m);
    if (b.recv && root !== islandIn) shadowCatchers.push(m);
  }
  // outlines: indexed and unindexed shapes can't share a buffer, so at most two ink meshes
  for (const ix of [true, false]) {
    const gs = hulls.filter(g => !!g.index === ix); if (!gs.length) continue;
    const h = new THREE.Mesh(mergeGeometries(gs), inkMat); h.userData.hull = true; h.raycast = noRay; h.renderOrder = 1; root.add(h);
  }
}
bake(islandIn, [craters, balloons, knot]);
bake(groups.sea, [duck, ball]); bake(duck); bake(ball);
bake(groups.lava);
bake(groups.moon, [cheese]); bake(cheese);
bake(groups.spikes, [rope]); bake(rope);
bake(groups.sky, [plane]);
bake(groups.ice, cubes);
clouds.forEach(c => bake(c));

// ---------- particles ----------
// fire: glowing points that add light and fade
const ftex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,240,190,1)'); g.addColorStop(.35, 'rgba(255,150,40,.85)'); g.addColorStop(1, 'rgba(255,40,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
function fireSystem(n, size) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  // add light without touching canvas alpha, so sparks over the see-through sky don't turn into dark blots
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({size, map:ftex, vertexColors:true, transparent:true, depthWrite:false, blending:THREE.CustomBlending, blendSrc:THREE.SrcAlphaFactor, blendDst:THREE.OneFactor, blendSrcAlpha:THREE.ZeroFactor, blendDstAlpha:THREE.OneFactor}));
  pts.frustumCulled = false; scene.add(pts);
  return {geo, busy:true, parts: Array.from({length:n}, () => ({life:0, max:1, x:0, y:-99, z:0, vx:0, vy:0, vz:0}))};
}
// the big flames are for bursts (a toasted island); the coals' steady flicker uses smaller, fewer ones, cheap on a phone's GPU
const flames = fireSystem(320, 2.4), embers = fireSystem(160, .18), coalFire = fireSystem(40, 1.5);
// how much ambient effect to make: the lowest quality stage halves it
let fx = 1;
// smoke: soft grey puffs that drift up, grow and fade (drawn normally, not added as light)
const smokeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(.6, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const smoke = (() => {
  const n = 90, geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({size:3.2, map:smokeTex, vertexColors:true, transparent:true, depthWrite:false}));
  pts.frustumCulled = false; scene.add(pts);
  return {geo, busy:true, parts: Array.from({length:n}, () => ({life:0, max:1, x:0, y:-99, z:0, vx:0, vy:0, vz:0}))};
})();
// a spent particle is parked far out of view: left where it died, the GPU would still fill its (invisible) sprite every frame
const PARK = -1e4;
function stepSmoke(dt) {
  if (!smoke.busy) return;
  const pos = smoke.geo.attributes.position.array, col = smoke.geo.attributes.color.array; let live = 0;
  smoke.parts.forEach((p, i) => {
    if (p.life > 0) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vx *= 1 - dt * .3; }
    const a = Math.max(0, p.life / p.max), f = Math.min(1, (1 - a) * 5) * a * .8;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.life > 0 ? p.y : PARK; pos[i * 3 + 2] = p.z; live += p.life > 0;
    col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = .5 + a * .35; col[i * 4 + 3] = f;
  });
  smoke.geo.attributes.position.needsUpdate = smoke.geo.attributes.color.needsUpdate = true; smoke.busy = live > 0;
}
// finds a spent particle starting where the last search stopped (scanning from the start every time added up in a big crash)
function emit(sys, x, y, z, vx, vy, vz, life) {
  const ps = sys.parts, n = ps.length;
  for (let k = 0, i = sys.next || 0; k < n; k++, i = i + 1 === n ? 0 : i + 1) {
    const p = ps[i]; if (p.life > 0) continue;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.life = p.max = life; sys.busy = true; sys.next = i + 1 === n ? 0 : i + 1; return;
  }
}
function stepFire(sys, dt) {
  if (!sys.busy) return;
  const pos = sys.geo.attributes.position.array, col = sys.geo.attributes.color.array; let live = 0;
  sys.parts.forEach((p, i) => {
    if (p.life > 0) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    const a = Math.max(0, p.life / p.max), f = a * (1 - a) * 3.2;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.life > 0 ? p.y : PARK; pos[i * 3 + 2] = p.z; live += p.life > 0;
    col[i * 3] = f; col[i * 3 + 1] = f * (.18 + a * .4); col[i * 3 + 2] = f * a * .08;
  });
  sys.geo.attributes.position.needsUpdate = sys.geo.attributes.color.needsUpdate = true; sys.busy = live > 0;
}
// blobs: little balls of jelly or water that fly out, fall and settle
const blobGeo = new THREE.SphereGeometry(1, 10, 8);
let blobs = [], splats = [], shake = 0;
function spray(x, y, z, mat, n, speed, floorY, sink) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(blobGeo, mat), s = rnd(.08, .26); m.scale.setScalar(s); m.position.set(x, y, z); m.castShadow = true; scene.add(m);
    const a = rnd(0, 6.28), h = rnd(.3, 1) * speed;
    blobs.push({m, s, vx:Math.cos(a) * h, vy:rnd(.5, 1.3) * speed, vz:Math.sin(a) * h, life:rnd(2, 3.5), floorY, sink});
  }
}
function stepBlobs(dt) {
  blobs = blobs.filter(b => {
    b.life -= dt; b.vy -= 9.8 * dt;
    b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt;
    if (b.m.position.y < b.floorY) {
      if (b.sink) { scene.remove(b.m); return false; }
      b.m.position.y = b.floorY; b.vx *= .6; b.vz *= .6; b.vy = Math.abs(b.vy) > 1.5 ? -b.vy * .3 : 0; b.m.scale.y = b.s * .5;
    }
    if (b.life < .6) b.m.scale.setScalar(b.s * Math.max(0, b.life / .6));
    if (b.life <= 0) { scene.remove(b.m); return false; }
    return true;
  });
}

// ---------- pieces ----------
// rows of corn kernels, wrapped round the cob
const cornTex = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#e0a818'; g.fillRect(0, 0, w, h); for (let y = 0; y < 16; y++) for (let x = 0; x < 8; x++) { g.fillStyle = (x + y) % 5 ? '#ffd23a' : '#ffe27a'; g.beginPath(); g.ellipse(x * 8 + 4 + (y % 2) * 2, y * 8 + 4, 3.2, 3.6, 0, 0, 7); g.fill(); } });
// each level has its own pieces; what matters most is how heavy they are and how tall
const DEFS = {
  // ----- Calm Sea: beach things
  crate: {set:'sea', name:'Crate', mass:1, w:2.5, bot:.45, make(g, b) {
    g.add(mk(RB(.9, .9, .9), M(0xc98a4b)));
    g.add(mk(RB(.94, .12, .94), M(0x8f5a2c)));
    b.addShape(new CANNON.Box(V(.45, .45, .45))); }},
  hut: {set:'sea', name:'Beach Hut', mass:1.5, w:1.6, bot:.6, make(g, b) {
    g.add(mk(RB(1.2, .8, 1), M(0xfff4e2), 0, -.2, 0));
    const rg = new THREE.CylinderGeometry(.75, .75, 1.1, 3); rg.rotateX(-Math.PI / 2);
    const roof = mk(rg, M(0x2fb7c8), 0, .575, 0); g.add(roof); b.addShape(...cvx(roof));
    g.add(mk(RB(.26, .42, .03), M(0x6b4226), 0, -.39, .51));
    g.add(mk(RB(.24, .22, .03), M(0x9fd8f0), .36, -.15, .51));
    b.addShape(new CANNON.Box(V(.6, .4, .5)), V(0, -.2, 0));
    b.addShape(new CANNON.Box(V(.62, .18, .55)), V(0, .38, 0));
    b.addShape(new CANNON.Box(V(.22, .2, .55)), V(0, .75, 0)); }},
  palm: {set:'sea', name:'Palm', mass:.7, w:1.4, bot:.9, make(g, b) {
    const tm = M(0x9a6a3a), lm = M(0x3fae4f);
    for (let i = 0; i < 4; i++) g.add(mk(new THREE.CylinderGeometry(.11 - i * .012, .14 - i * .012, .46, 7), tm, i * .03, -.675 + i * .45, 0));
    for (let i = 0; i < 6; i++) { const lg = new THREE.Group(); lg.position.set(.1, .9, 0); lg.rotation.set(0, i / 6 * Math.PI * 2, -.4); lg.add(mk(RB(.9, .05, .26), lm, .45, 0, 0)); g.add(lg); }
    [[.12, .8, .1], [-.05, .8, -.12]].forEach(([x, y, z]) => g.add(mk(new THREE.SphereGeometry(.1, 8, 6), M(0x5c3a1e), x, y, z)));
    b.addShape(new CANNON.Cylinder(.13, .13, 1.8, 8));
    b.addShape(new CANNON.Cylinder(.2, .95, .38, 10), V(.1, .74, 0)); }},
  lighthouse: {set:'sea', name:'Lighthouse', mass:1.4, w:1, bot:.8, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.3, .42, 1.6, 12), M(0xfffaf0)));
    g.add(mk(new THREE.CylinderGeometry(.385, .405, .24, 12), M(0xe5533d), 0, -.4, 0));
    g.add(mk(new THREE.CylinderGeometry(.34, .36, .24, 12), M(0xe5533d), 0, .2, 0));
    g.add(mk(new THREE.CylinderGeometry(.22, .22, .25, 8), M(0xffd95a, {emissive:0xffb020, emissiveIntensity:.6}), 0, .93, 0));
    g.add(mk(new THREE.ConeGeometry(.3, .26, 8), M(0xe5533d), 0, 1.18, 0));
    b.addShape(new CANNON.Cylinder(.3, .42, 1.6, 10));
    b.addShape(new CANNON.Cylinder(.3, .3, .5, 8), V(0, 1.05, 0)); }},
  plank: {set:'sea', name:'Dock Plank', mass:.8, w:1.3, bot:.1, make(g, b) {
    g.add(mk(RB(2.4, .2, .7), M(0xa8743f)));
    g.add(mk(RB(2.42, .21, .05), M(0x8a5c30)));
    b.addShape(new CANNON.Box(V(1.2, .1, .35))); }},
  barrel: {set:'sea', name:'Barrel', mass:.9, w:1.3, bot:.4, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.36, .36, .8, 14), M(0x9a5f36)));
    [-.25, .25].forEach(y => g.add(mk(new THREE.CylinderGeometry(.375, .375, .06, 14), M(0x5c6670), 0, y, 0)));
    b.addShape(new CANNON.Cylinder(.36, .36, .8, 12)); }},
  buoy: {set:'sea', name:'Buoy', mass:.4, w:1.2, bot:.35, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.32, .32, .35, 14), M(0xe5533d), 0, -.175, 0));
    g.add(mk(new THREE.CylinderGeometry(.33, .33, .12, 14), M(0xfffaf0), 0, .06, 0));
    g.add(mk(new THREE.ConeGeometry(.28, .5, 14), M(0xe5533d), 0, .37, 0));
    g.add(mk(new THREE.SphereGeometry(.08, 8, 6), M(0xffd95a, {emissive:0xffb020, emissiveIntensity:.8}), 0, .66, 0));
    b.addShape(new CANNON.Cylinder(.32, .32, .47, 12), V(0, -.115, 0));
    b.addShape(new CANNON.Cylinder(.06, .28, .5, 10), V(0, .37, 0)); b.addShape(new CANNON.Sphere(.08), V(0, .66, 0)); }},
  boat: {set:'sea', name:'Rowboat', mass:.6, w:1.1, bot:.18, make(g, b) {
    const hm = M(0x3f8fd0);
    g.add(mk(RB(1.2, .36, .7), hm));
    for (const s of [1, -1]) { const pg = new THREE.CylinderGeometry(.4, .4, .36, 3); pg.rotateY(s * Math.PI / 2); const e = mk(pg, hm, s * .8, 0, 0); g.add(e); b.addShape(...cvx(e)); }
    g.add(mk(RB(1.5, .04, .56), M(0xfff4e2), 0, .17, 0));
    [-.3, .3].forEach(x => g.add(mk(RB(.14, .06, .66), M(0x8a5c30), x, .21, 0)));
    b.addShape(new CANNON.Box(V(1.05, .18, .35))); }},
  castle: {set:'sea', name:'Sandcastle', mass:2, w:1.1, bot:.3, make(g, b) {
    const sm = M(0xe9c98a);
    g.add(mk(RB(1.1, .6, 1.1), sm));
    for (const [x, z] of [[-.45, -.45], [.45, -.45], [-.45, .45], [.45, .45]]) {
      g.add(mk(new THREE.CylinderGeometry(.18, .22, .5, 8), sm, x, .55, z)); const c = mk(new THREE.ConeGeometry(.2, .22, 8), sm, x, .91, z); g.add(c); b.addShape(...cvx(c));
      b.addShape(new CANNON.Cylinder(.2, .2, .5, 8), V(x, .55, z));
    }
    g.add(mk(RB(.32, .32, .04), M(0x9a7a4a), 0, -.14, .56));
    g.add(mk(new THREE.CylinderGeometry(.02, .02, .7, 5), M(0x6b4226), 0, .65, 0));
    g.add(mk(RB(.3, .18, .02), M(0xff6b4a), .15, .9, 0));
    b.addShape(new CANNON.Box(V(.55, .3, .55))); }},


  // ----- Backyard BBQ: cookout things
  coalbag: {set:'lava', name:'Charcoal Bag', mass:1.3, w:2.4, bot:.4, make(g, b) {
    g.add(mk(RB(.95, .72, .7), M(0x3b3e46), 0, -.04, 0));
    g.add(mk(RB(.97, .2, .72), M(0xe5533d), 0, -.02, 0));
    g.add(mk(RB(.97, .1, .42), M(0x2c2e34), 0, .35, 0));
    g.add(mk(RB(.46, .3, .02), M(0xfff4e2), 0, .02, .352));
    const fl = mk(new THREE.ConeGeometry(.08, .2, 8), M(0xff8a1f, {emissive:0xff4a00, emissiveIntensity:.3}), 0, .05, .362); fl.scale.z = .2; g.add(fl);
    [-.07, .07].forEach(x => { const d = mk(new THREE.SphereGeometry(.05, 8, 6), M(0x1a1a1e), x, -.07, .362); d.scale.z = .25; g.add(d); });
    b.addShape(new CANNON.Box(V(.485, .36, .36)), V(0, -.04, 0));
    b.addShape(new CANNON.Box(V(.485, .05, .21)), V(0, .35, 0)); }},
  burger: {set:'lava', name:'Burger', mass:2.4, w:1, bot:.33, make(g, b) {
    const bun = M(0xe8a85a);
    g.add(mk(new THREE.CylinderGeometry(.5, .46, .16, 20), bun, 0, -.25, 0));
    g.add(mk(new THREE.CylinderGeometry(.52, .52, .16, 20), M(0x6a3a22), 0, -.09, 0));
    const ch = mk(RB(.74, .04, .74), M(0xffc83a), 0, .01, 0); ch.rotation.y = .5; g.add(ch);
    g.add(mk(new THREE.CylinderGeometry(.53, .53, .05, 16), M(0x6ad04a), 0, .05, 0));
    g.add(mk(new THREE.CylinderGeometry(.44, .44, .05, 16), M(0xe8402a), 0, .1, 0));
    g.add(mk(new THREE.CylinderGeometry(.5, .5, .1, 20), bun, 0, .17, 0));
    const dome = mk(new THREE.SphereGeometry(.5, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), bun, 0, .22, 0); dome.scale.y = .38; g.add(dome);
    [[.15, .1], [-.2, .05], [.02, -.22], [-.05, .25], [.25, -.12], [-.22, -.18]].forEach(([x, z]) => { const sd = mk(new THREE.SphereGeometry(.035, 6, 4), M(0xfff6dc), x, .22 + .19 * Math.sqrt(Math.max(0, 1 - (x * x + z * z) / .25)), z); sd.scale.set(1, .5, 1.6); g.add(sd); });
    b.addShape(new CANNON.Cylinder(.53, .5, .55, 12), V(0, -.055, 0));
    b.addShape(...cvx(dome, new THREE.SphereGeometry(.5, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2))); }},
  tomato: {set:'lava', name:'Tomato', mass:1.1, w:1.3, bot:.46, make(g, b) {
    g.add(mk(new THREE.SphereGeometry(.46, 18, 14), M(0xe8402a)));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, lf = mk(RB(.24, .03, .08), M(0x4fae3a), Math.cos(a) * .1, .445, Math.sin(a) * .1); lf.rotation.set(0, -a, -.25); g.add(lf); }
    g.add(mk(new THREE.CylinderGeometry(.03, .04, .1, 6), M(0x3f8a30), 0, .49, 0));
    b.addShape(new CANNON.Sphere(.46)); b.addShape(new CANNON.Cylinder(.05, .2, .1, 8), V(0, .49, 0)); }},
  ketchup: {set:'lava', name:'Ketchup', mass:1.6, w:1.1, bot:1, make(g, b) {
    const red = M(0xe02a22);
    g.add(mk(new THREE.CylinderGeometry(.32, .34, 1.5, 16), red, 0, -.25, 0));
    g.add(mk(new THREE.CylinderGeometry(.33, .35, .5, 16), M(0xfff4e2), 0, -.3, 0));
    g.add(mk(new THREE.CylinderGeometry(.11, .11, .03, 12).rotateX(Math.PI / 2), M(0x3fae4f), 0, -.3, .345));
    g.add(mk(new THREE.CylinderGeometry(.2, .32, .2, 16), red, 0, .6, 0));
    g.add(mk(new THREE.CylinderGeometry(.2, .2, .3, 14), M(0xfffaf0), 0, .85, 0));
    b.addShape(new CANNON.Cylinder(.33, .35, 1.5, 10), V(0, -.25, 0));
    b.addShape(new CANNON.Cylinder(.2, .32, .2, 10), V(0, .6, 0));
    b.addShape(new CANNON.Cylinder(.2, .2, .3, 10), V(0, .85, 0)); }},
  saucejar: {set:'lava', name:'BBQ Sauce', mass:1.2, w:1.2, bot:.45, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.42, .42, .72, 16), M(0x7a2a18), 0, -.09, 0));
    g.add(mk(new THREE.CylinderGeometry(.428, .428, .34, 16), M(0xf6e2b0), 0, -.12, 0));
    const fl = mk(new THREE.ConeGeometry(.09, .2, 8), M(0xff7a1f, {emissive:0xff4a00, emissiveIntensity:.3}), 0, -.12, .42); fl.scale.z = .3; g.add(fl);
    g.add(mk(new THREE.CylinderGeometry(.44, .44, .16, 16), M(0xd8332a), 0, .35, 0));
    b.addShape(new CANNON.Cylinder(.43, .43, .72, 12), V(0, -.09, 0));
    b.addShape(new CANNON.Cylinder(.44, .44, .16, 12), V(0, .35, 0)); }},
  kebab: {set:'lava', name:'Kebab', mass:1.4, w:1.2, bot:.18, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.035, .035, 2.6, 6).rotateZ(Math.PI / 2), M(0xc8ccd4, {metalness:.6})));
    [0x8a4a2a, 0xe8402a, 0xf6e7c8, 0x5fb83a, 0x8a4a2a, 0xffc83a].forEach((c, i) => { const ck = mk(RB(.34, .36, .36), M(c), -.95 + i * .38, 0, 0); ck.rotation.x = (i % 2 ? .12 : -.12); g.add(ck); });
    b.addShape(new CANNON.Box(V(1.13, .19, .19)));
    b.addShape(new CANNON.Box(V(1.3, .035, .035))); }},
  corn: {set:'lava', name:'Corn Cob', mass:.6, w:1.3, bot:.8, make(g, b) {
    const cm = M(0xffffff); cm.map = cornTex;
    g.add(mk(new THREE.CylinderGeometry(.16, .2, 1.1, 14), cm, 0, .1, 0));
    const tip = mk(new THREE.SphereGeometry(.16, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0xffd23a), 0, .65, 0); g.add(tip);
    g.add(mk(new THREE.CylinderGeometry(.12, .14, .35, 8), M(0x9ab84a), 0, -.625, 0));
    [[0, .45], [2.1, .5], [4.2, .4]].forEach(([a, r]) => { const lf = mk(RB(.24, .8, .04), M(0x8ccf4a), 0, 0, 0); const h = new THREE.Group(); h.rotation.y = a; h.position.y = -.42; lf.position.set(0, .3, .2); lf.rotation.x = r; h.add(lf); g.add(h); b.addShape(...cvx(lf)); });
    b.addShape(new CANNON.Cylinder(.16, .2, 1.1, 10), V(0, .1, 0));
    b.addShape(...cvx(tip, new THREE.SphereGeometry(.16, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2)));
    b.addShape(new CANNON.Cylinder(.12, .14, .35, 8), V(0, -.625, 0)); }},
  hotdog: {set:'lava', name:'Hot Dog', mass:.45, w:1.2, bot:.23, make(g, b) {
    const bun = M(0xe8a85a);
    g.add(mk(RB(1.3, .26, .56), bun, 0, -.1, 0));
    [-.21, .21].forEach(z => g.add(mk(RB(1.26, .24, .14), bun, 0, .06, z)));
    const sg = mk(new THREE.CapsuleGeometry(.14, 1.24, 4, 10).rotateZ(Math.PI / 2), M(0xc0502a), 0, .1, 0); g.add(sg);
    const pts = []; for (let i = 0; i <= 12; i++) pts.push(new THREE.Vector3(-.6 + i * .1, .25, (i % 2 ? .07 : -.07)));
    g.add(mk(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, .025, 5), M(0xffd23a)));
    b.addShape(new CANNON.Box(V(.65, .13, .28)), V(0, -.1, 0));
    b.addShape(new CANNON.Box(V(.63, .12, .07)), V(0, .06, -.21)); b.addShape(new CANNON.Box(V(.63, .12, .07)), V(0, .06, .21));
    b.addShape(...cvx(sg, new THREE.CapsuleGeometry(.14, 1.24, 2, 6).rotateZ(Math.PI / 2))); }},


  // ----- Tiny Moon: space gear
  pod: {set:'moon', name:'Space Pod', mass:.9, w:2.4, bot:.45, make(g, b) {
    const wm = M(0xe8ecf4, {metalness:.3, roughness:.5});
    g.add(mk(new THREE.CylinderGeometry(.45, .5, .6, 12), wm, 0, -.1, 0));
    g.add(mk(new THREE.CylinderGeometry(.2, .45, .4, 12), wm, 0, .4, 0));
    g.add(mk(new THREE.CylinderGeometry(.5, .5, .1, 12), M(0x5a4a3a), 0, -.4, 0));
    g.add(mk(new THREE.SphereGeometry(.13, 10, 8), M(0x7ad7ff, {emissive:0x3aa0ff, emissiveIntensity:.7}), 0, .05, .44));
    b.addShape(new CANNON.Cylinder(.5, .5, .7, 10), V(0, -.1, 0));
    b.addShape(new CANNON.Cylinder(.2, .45, .4, 10), V(0, .4, 0)); }},
  satellite: {set:'moon', name:'Satellite', mass:.55, w:1.4, bot:.3, make(g, b) {
    g.add(mk(RB(.5, .6, .5), M(0xd8a830, {metalness:.6, roughness:.35})));
    [-.8, .8].forEach(x => { g.add(mk(RB(1, .04, .45), M(0x2a4ab0, {metalness:.4, roughness:.3}), x, 0, 0)); g.add(mk(RB(.3, .03, .03), M(0xc0c4cc), x * .5, 0, 0)); });
    const sc = mk(new THREE.ConeGeometry(.18, .2, 10), M(0xf4f4f8), 0, .4, 0); g.add(sc); b.addShape(...cvx(sc));
    b.addShape(new CANNON.Box(V(.25, .3, .25)));
    b.addShape(new CANNON.Box(V(1.3, .03, .225))); }},
  moonrock: {set:'moon', name:'Moon Rock', mass:1.3, w:2, bot:.38, make(g, b) {
    const m = mk(new THREE.DodecahedronGeometry(.45), M(0x9a9aa6)); m.scale.set(1.15, .85, .95); g.add(m);
    b.addShape(new CANNON.Box(V(.48, .36, .4))); }},
  rocket: {set:'moon', name:'Rocket', mass:1, w:1, bot:.8, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.25, .28, 1.4, 12), M(0xf4f4f8), 0, -.1, 0));
    g.add(mk(new THREE.ConeGeometry(.25, .5, 12), M(0xe5533d), 0, .85, 0));
    g.add(mk(new THREE.CircleGeometry(.1, 12), M(0x7ad7ff, {emissive:0x3aa0ff, emissiveIntensity:.6}), 0, .25, .265));
    for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2, f = mk(RB(.04, .35, .22), M(0xe5533d), Math.sin(a) * .34, -.62, Math.cos(a) * .34); f.rotation.y = a; g.add(f); }
    b.addShape(new CANNON.Cylinder(.25, .28, 1.4, 10), V(0, -.1, 0));
    b.addShape(new CANNON.Cylinder(.03, .25, .5, 10), V(0, .85, 0));
    b.addShape(new CANNON.Cylinder(.45, .45, .3, 6), V(0, -.65, 0)); }},
  radar: {set:'moon', name:'Radar Dish', mass:.7, w:1.2, bot:.45, make(g, b) {
    g.add(mk(RB(.5, .3, .5), M(0x8a8f9c), 0, -.3, 0));
    g.add(mk(new THREE.CylinderGeometry(.06, .06, .4, 6), M(0xc0c4cc), 0, .05, 0));
    const d = mk(new THREE.SphereGeometry(.55, 16, 6, 0, Math.PI * 2, 0, Math.PI / 3), M(0xf4f4f8, {side:THREE.DoubleSide})); d.rotation.x = Math.PI + .5; d.position.y = .7; g.add(d);
    b.addShape(...cvx(d, new THREE.SphereGeometry(.55, 10, 2, 0, Math.PI * 2, 0, Math.PI / 3)));
    b.addShape(new CANNON.Box(V(.25, .15, .25)), V(0, -.3, 0));
    b.addShape(new CANNON.Cylinder(.06, .06, .4, 6), V(0, .05, 0));
    }},
  crystal: {set:'moon', name:'Crystal', mass:1, w:1.2, bot:.5, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.42, .45, .2, 7), M(0x6a6e7a), 0, -.4, 0));
    const cm = M(0xb98aff, {emissive:0x7a4aff, emissiveIntensity:.7, roughness:.2});
    [[0, .15, 0, 1.3, 0], [.2, .0, .1, .8, .4], [-.18, -.02, -.08, .9, -.45]].forEach(([x, y, z, s, r]) => { const m = mk(new THREE.OctahedronGeometry(.26), cm, x, y, z); m.scale.set(1, s * 2, 1); m.rotation.z = r; g.add(m); b.addShape(...cvx(m)); });
    b.addShape(new CANNON.Cylinder(.45, .45, .2, 7), V(0, -.4, 0)); }},
  solar: {set:'moon', name:'Solar Panel', mass:.5, w:1.2, bot:.05, make(g, b) {
    g.add(mk(RB(2.4, .08, .9), M(0xc0c4cc, {metalness:.5})));
    for (let i = 0; i < 4; i++) g.add(mk(RB(.54, .09, .8), M(0x2a4ab0, {metalness:.4, roughness:.25}), -.9 + i * .6, 0, 0));
    b.addShape(new CANNON.Box(V(1.2, .05, .45))); }},
  alien: {set:'moon', name:'Alien Plant', mass:.55, w:1.3, bot:.75, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.06, .1, 1.1, 7), M(0x4fd27a), 0, -.2, 0));
    g.add(mk(new THREE.SphereGeometry(.32, 14, 10), M(0xff7ad9, {emissive:0xff3ab0, emissiveIntensity:.5}), 0, .55, 0));
    [[.2, -.3, .6], [-.2, -.1, -.6]].forEach(([x, y, r]) => { const m = mk(new THREE.SphereGeometry(.14, 8, 6), M(0x4fd27a), x, y, 0); m.scale.set(1.8, .4, 1); m.rotation.z = r; g.add(m); });
    b.addShape(new CANNON.Cylinder(.1, .1, 1.1, 8), V(0, -.2, 0));
    b.addShape(new CANNON.Sphere(.32), V(0, .55, 0)); }},

  // ----- Balloon Sky: light, airy things
  basket: {set:'sky', name:'Balloon Basket', mass:1, w:2.4, bot:.4, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.5, .42, .7, 12), M(0xc8924a), 0, -.05, 0));
    g.add(mk(new THREE.TorusGeometry(.5, .07, 8, 16).rotateX(Math.PI / 2), M(0x8a5a2a), 0, .3, 0));
    [-.2, .1].forEach(y => g.add(mk(new THREE.TorusGeometry(.47, .025, 5, 16).rotateX(Math.PI / 2), M(0xa8743a), 0, y, 0)));
    b.addShape(new CANNON.Cylinder(.52, .45, .8, 10)); }},
  kite: {set:'sky', name:'Kite', mass:.3, w:1.2, bot:.1, make(g, b) {
    const sh = new THREE.Shape(); sh.moveTo(0, .9); sh.lineTo(.55, 0); sh.lineTo(0, -.6); sh.lineTo(-.55, 0); sh.lineTo(0, .9);
    const kd = mk(new THREE.ExtrudeGeometry(sh, {depth:.08, bevelEnabled:false}).rotateX(-Math.PI / 2).translate(0, -.04, 0), M(0xff5a7a)); g.add(kd); b.addShape(...cvx(kd));
    const st = mk(RB(.04, .06, 1.5), M(0xffd83a), 0, .03, .15); g.add(st);
    [.75, .95, 1.15].forEach((z, i) => g.add(mk(RB(.22, .05, .12), M([0x4fb8ff, 0x6ad46a, 0xffc83a][i]), (i % 2 - .5) * .2, 0, z)));
    b.addShape(new CANNON.Box(V(.17, .04, .42)), V(0, .01, .8)); }},
  birdhouse: {set:'sky', name:'Birdhouse', mass:.8, w:1.5, bot:.45, make(g, b) {
    g.add(mk(RB(.7, .7, .7), M(0x6ad4c8), 0, -.1, 0));
    const rg = new THREE.CylinderGeometry(.6, .6, .85, 3); rg.rotateX(-Math.PI / 2); const roof = mk(rg, M(0xff7a4a), 0, .42, 0); g.add(roof); b.addShape(...cvx(roof));
    g.add(mk(new THREE.CircleGeometry(.12, 16), M(0x1b2440), 0, 0, .356));
    g.add(mk(new THREE.CylinderGeometry(.03, .03, .2, 6).rotateX(Math.PI / 2), M(0x8a5a2a), 0, -.2, .45));
    b.addShape(new CANNON.Box(V(.35, .35, .35)), V(0, -.1, 0));
    }},
  plane: {set:'sky', name:'Toy Plane', mass:.7, w:1.3, bot:.25, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.2, .14, 1.4, 12).rotateZ(Math.PI / 2), M(0xffc83a)));
    g.add(mk(RB(.4, .06, 1.9), M(0xff4f6a), .1, 0, 0));
    g.add(mk(RB(.25, .05, .8), M(0xff4f6a), -.62, .08, 0));
    g.add(mk(RB(.25, .35, .05), M(0xff4f6a), -.62, .2, 0));
    g.add(mk(RB(.05, .5, .1), M(0x5a5a6a), .74, 0, 0));
    g.add(mk(new THREE.SphereGeometry(.12, 10, 8), M(0x7ad7ff), .15, .17, 0));
    b.addShape(new CANNON.Cylinder(.2, .2, 1.4, 8), V(0, 0, 0), new CANNON.Quaternion().setFromEuler(0, 0, Math.PI / 2));
    b.addShape(new CANNON.Box(V(.2, .04, .95)), V(.1, 0, 0));
    b.addShape(new CANNON.Box(V(.125, .03, .4)), V(-.62, .08, 0)); b.addShape(new CANNON.Box(V(.125, .175, .03)), V(-.62, .2, 0));
    b.addShape(new CANNON.Box(V(.03, .25, .05)), V(.74, 0, 0)); b.addShape(new CANNON.Sphere(.12), V(.15, .17, 0)); }},
  windmill: {set:'sky', name:'Windmill', mass:1.1, w:1, bot:.7, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.28, .45, 1.4, 8), M(0xfff4e2)));
    g.add(mk(new THREE.ConeGeometry(.36, .4, 8), M(0xe5533d), 0, .9, 0));
    const hub = new THREE.Group(); hub.position.set(0, .55, .32);
    for (let i = 0; i < 4; i++) { const bl = mk(RB(.12, .7, .03), M(0x8a5a2a), 0, .38, 0), arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2 + .4; arm.add(bl); hub.add(arm);
      const a = arm.rotation.z; b.addShape(new CANNON.Box(V(.06, .35, .03)), V(-Math.sin(a) * .38, .55 + Math.cos(a) * .38, .32), new CANNON.Quaternion().setFromEuler(0, 0, a)); }
    g.add(hub);
    b.addShape(new CANNON.Cylinder(.3, .45, 1.4, 8));
    b.addShape(new CANNON.Cylinder(.05, .36, .4, 8), V(0, .9, 0)); }},
  puff: {set:'sky', name:'Cloud Puff', mass:.25, w:1.2, bot:.35, make(g, b) {
    [[0, 0, 0, .42], [.42, -.08, 0, .3], [-.42, -.08, 0, .32], [.1, .2, .15, .3]].forEach(([x, y, z, r]) => { g.add(mk(new THREE.SphereGeometry(r, 14, 10), M(0xffffff), x, y, z)); b.addShape(new CANNON.Sphere(r), V(x, y, z)); }); }},
  vane: {set:'sky', name:'Weather Vane', mass:.5, w:1, bot:.8, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.35, .4, .12, 10), M(0x5a5a6a), 0, -.74, 0));
    g.add(mk(new THREE.CylinderGeometry(.04, .04, 1.3, 6), M(0x5a5a6a), 0, -.05, 0));
    g.add(mk(RB(1, .05, .05), M(0xffc83a, {metalness:.6}), 0, .45, 0));
    const ar = mk(new THREE.ConeGeometry(.12, .25, 4).rotateZ(-Math.PI / 2), M(0xffc83a, {metalness:.6}), .58, .45, 0); g.add(ar); b.addShape(...cvx(ar));
    b.addShape(new CANNON.Box(V(.125, .1, .02)), V(-.48, .45, 0));
    g.add(mk(RB(.25, .2, .03), M(0xffc83a, {metalness:.6}), -.48, .45, 0));
    b.addShape(new CANNON.Cylinder(.4, .4, .12, 8), V(0, -.74, 0));
    b.addShape(new CANNON.Cylinder(.06, .06, 1.3, 6), V(0, -.05, 0));
    b.addShape(new CANNON.Box(V(.55, .05, .05)), V(0, .45, 0)); }},

  // ----- Ice Floe: frozen things
  iceblock: {set:'ice', name:'Ice Block', mass:1.1, w:2.4, bot:.45, make(g, b) {
    g.add(mk(RB(.9, .9, .9), M(0xbfe8ff, {emissive:0x6ac8ff, emissiveIntensity:.15})));
    g.add(mk(RB(.4, .06, .06), M(0xffffff), -.15, .3, .45));
    b.addShape(new CANNON.Box(V(.45, .45, .45))); }},
  igloo: {set:'ice', name:'Igloo', mass:1.4, w:1.5, bot:.02, make(g, b) {
    g.add(mk(new THREE.SphereGeometry(.65, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(0xf4fbff)));
    g.add(mk(new THREE.CylinderGeometry(.22, .22, .45, 12, 1, false, 0, Math.PI).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), M(0xe2f2fc), 0, 0, .6));
    b.addShape(new CANNON.Box(V(.22, .11, .14)), V(0, .11, .68));
    for (let i = 1; i < 3; i++) g.add(mk(new THREE.TorusGeometry(.65 * Math.cos(i * .5), .015, 4, 24).rotateX(Math.PI / 2), M(0xb8dcf0), 0, .65 * Math.sin(i * .5), 0));
    b.addShape(new CANNON.Cylinder(.65, .65, .3, 12), V(0, .15, 0));
    b.addShape(new CANNON.Cylinder(.38, .62, .35, 12), V(0, .47, 0)); }},
  penguin: {set:'ice', name:'Penguin', mass:.6, w:1.4, bot:.48, make(g, b) {
    const bk = M(0x1f2a3a);
    const body = mk(new THREE.SphereGeometry(.34, 14, 12), bk, 0, -.12, 0); body.scale.y = 1.15; g.add(body);
    const belly = mk(new THREE.SphereGeometry(.28, 14, 12), M(0xffffff), 0, -.15, .09); belly.scale.set(.9, 1.05, .8); g.add(belly);
    g.add(mk(new THREE.SphereGeometry(.22, 12, 10), bk, 0, .36, 0));
    g.add(mk(new THREE.ConeGeometry(.07, .18, 8).rotateX(Math.PI / 2), M(0xffa21f), 0, .33, .24));
    [-.08, .08].forEach(x => g.add(mk(new THREE.SphereGeometry(.035, 6, 5), M(0xffffff), x, .42, .18)));
    [-.12, .12].forEach(x => g.add(mk(RB(.14, .04, .2), M(0xffa21f), x, -.5, .06)));
    b.addShape(new CANNON.Cylinder(.33, .33, .8, 10), V(0, -.1, 0));
    b.addShape(new CANNON.Sphere(.22), V(0, .36, 0)); }},
  sled: {set:'ice', name:'Sled', mass:.7, w:1.2, bot:.18, make(g, b) {
    g.add(mk(RB(1.5, .1, .6), M(0xd23a2a), 0, .05, 0));
    [-.25, .25].forEach(z => { g.add(mk(RB(1.6, .05, .06), M(0x5a5a6a), 0, -.15, z)); [-.5, 0, .5].forEach(x => g.add(mk(new THREE.CylinderGeometry(.025, .025, .18, 5), M(0x5a5a6a), x, -.06, z))); });
    b.addShape(new CANNON.Box(V(.8, .14, .3)), V(0, -.04, 0)); }},
  fishhut: {set:'ice', name:'Fishing Hut', mass:1.2, w:1.3, bot:.45, make(g, b) {
    g.add(mk(RB(.9, .85, .8), M(0x3a8ad0), 0, -.03, 0));
    const rg = new THREE.CylinderGeometry(.62, .62, .95, 3); rg.rotateX(-Math.PI / 2); const roof = mk(rg, M(0xf4fbff), 0, .55, 0); g.add(roof); b.addShape(...cvx(roof));
    g.add(mk(RB(.28, .45, .04), M(0x2a5a8a), .15, -.2, .41));
    g.add(mk(new THREE.CylinderGeometry(.07, .07, .4, 8), M(0x5a5a6a), -.25, .8, -.1));
    b.addShape(new CANNON.Box(V(.45, .43, .4)), V(0, -.03, 0));
    b.addShape(new CANNON.Cylinder(.07, .07, .4, 8), V(-.25, .8, -.1)); }},
  icicle: {set:'ice', name:'Icicle Tower', mass:.8, w:1, bot:.9, make(g, b) {
    const cm = M(0xd8f2ff, {emissive:0x8ad8ff, emissiveIntensity:.25});
    g.add(mk(new THREE.CylinderGeometry(.16, .32, 1.8, 6), cm));
    [[.25, -.4, .5], [-.22, -.3, -.5]].forEach(([x, y, r]) => { const m = mk(new THREE.ConeGeometry(.12, .7, 6), cm, x, y, 0); m.rotation.z = r; g.add(m); b.addShape(...cvx(m)); });
    b.addShape(new CANNON.Cylinder(.16, .32, 1.8, 6)); }},
  snowpile: {set:'ice', name:'Snow Pile', mass:1, w:1.4, bot:.02, make(g, b) {
    [[0, .0, 0, .55], [.4, -.05, .1, .38], [-.35, -.05, -.1, .4]].forEach(([x, y, z, r]) => { const m = mk(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(0xffffff), x, y, z); g.add(m); b.addShape(...cvx(m, new THREE.SphereGeometry(r, 9, 3, 0, Math.PI * 2, 0, Math.PI / 2))); }); }},
};
// cactus windowsill pieces: jelly versions of things from the other levels. While one is built, every material becomes jelly tinted toward its own colour
[['crate', 0xff4f7a], ['hut', 0xffae2e], ['lighthouse', 0x8a6bff], ['barrel', 0x4fd27a], ['plank', 0xffae2e], ['palm', 0x4fd27a], ['castle', 0xff9f6b],
 ['burger', 0x34c4ff], ['penguin', 0x34c4ff], ['igloo', 0xd8f4ff], ['birdhouse', 0x4fd27a], ['basket', 0xffae2e], ['ketchup', 0x8a6bff], ['kebab', 0xff4f7a], ['rocket', 0xff4f7a], ['satellite', 0x34c4ff], ['crystal', 0xb98aff], ['pod', 0x4fd27a]].forEach(([k, c]) => {
  const base = DEFS[k];
  DEFS['j' + k] = {...base, set:'spikes', jelly:true, color:c, mass:+(base.mass * .8).toFixed(2), w:base.w * .75,
    make(g, b) { JELLY = c; try { base.make(g, b); } finally { JELLY = null; } }};
});
// ---------- the Star Store: ridiculous pieces, bought with stars, that turn up in every world ----------
const Q = (x, y, z) => new CANNON.Quaternion().setFromEuler(x, y, z);
function toiletMake(c, o = {}) {
  return function (g, b) {
    const w = M(c, o);
    g.add(mk(new THREE.CylinderGeometry(.3, .22, .45, 16), w, 0, -.175, .05));
    const seat = mk(new THREE.TorusGeometry(.25, .055, 8, 18).rotateX(Math.PI / 2), w, 0, .08, .05); g.add(seat);
    g.add(mk(RB(.55, .5, .2), w, 0, .2, -.3));
    g.add(mk(RB(.6, .06, .24), w, 0, .48, -.3));
    g.add(mk(RB(.1, .04, .04), M(0xc0c4cc, {metalness:.7}), .2, .38, -.19));
    b.addShape(new CANNON.Cylinder(.3, .3, .5, 10), V(0, -.15, .05));
    b.addShape(new CANNON.Box(V(.28, .27, .12)), V(0, .22, -.3));
  };
}
const SILLY = {
  cone: {cost:2, name:'Traffic Cone', joke:'Marks the spot where it all fell over.', mass:.3, bot:.5, make(g, b) {
    const o = M(0xff7a1f);
    g.add(mk(RB(.8, .08, .8), o, 0, -.46, 0));
    g.add(mk(new THREE.ConeGeometry(.3, .9, 16), o));
    g.add(mk(new THREE.CylinderGeometry(.152, .192, .12, 16), M(0xffffff), 0, -.05, 0));
    g.add(mk(new THREE.CylinderGeometry(.07, .108, .1, 16), M(0xffffff), 0, .2, 0));
    b.addShape(new CANNON.Box(V(.4, .04, .4)), V(0, -.46, 0));
    b.addShape(new CANNON.Cylinder(.02, .3, .9, 10)); }},
  duck: {cost:3, name:'Rubber Duck', joke:'Squeaks under pressure.', mass:.5, bot:.37, make(g, b) {
    const y = M(0xffd83a);
    const body = mk(new THREE.SphereGeometry(.4, 14, 10), y, 0, -.05, 0); body.scale.set(1.2, .8, 1); g.add(body);
    g.add(mk(new THREE.SphereGeometry(.24, 12, 10), y, .32, .38, 0));
    g.add(mk(RB(.22, .08, .2), M(0xff8a1f), .56, .33, 0));
    [-.1, .1].forEach(z => g.add(mk(new THREE.SphereGeometry(.04, 6, 5), M(0x1a1a1a), .5, .46, z)));
    const tail = mk(new THREE.ConeGeometry(.12, .25, 8), y, -.5, .12, 0); tail.rotation.z = .9; g.add(tail); b.addShape(...cvx(tail));
    b.addShape(new CANNON.Box(V(.11, .04, .1)), V(.56, .33, 0));
    b.addShape(new CANNON.Box(V(.46, .3, .38)), V(0, -.05, 0));
    b.addShape(new CANNON.Sphere(.24), V(.32, .38, 0)); }},
  gnome: {cost:3, name:'Garden Gnome', joke:'Guards your tower. Badly.', mass:.6, bot:.55, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.22, .3, .6, 12), M(0x2f6fd0), 0, -.25, 0));
    g.add(mk(new THREE.SphereGeometry(.18, 12, 10), M(0xf2c29a), 0, .17, 0));
    const beard = mk(new THREE.ConeGeometry(.2, .38, 12), M(0xffffff), 0, .0, .07); beard.rotation.x = Math.PI; g.add(beard);
    g.add(mk(new THREE.SphereGeometry(.06, 8, 6), M(0xf08a7a), 0, .17, .18));
    g.add(mk(new THREE.ConeGeometry(.22, .55, 12), M(0xe5333d), 0, .52, 0));
    b.addShape(new CANNON.Cylinder(.22, .3, .6, 10), V(0, -.25, 0));
    b.addShape(new CANNON.Cylinder(.06, .22, .75, 8), V(0, .4, 0)); }},
  pizza: {cost:4, name:'Pizza Slice', joke:'Flat, cheesy, surprisingly good floor.', mass:.5, bot:.06, make(g, b) {
    const sh = new THREE.Shape(); sh.moveTo(0, -1); sh.lineTo(.75, .8); sh.lineTo(-.75, .8); sh.lineTo(0, -1);
    const geo = new THREE.ExtrudeGeometry(sh, {depth:.1, bevelEnabled:false}).rotateX(-Math.PI / 2).translate(0, -.05, 0);
    const pz = mk(geo, M(0xffcf5a)); g.add(pz); b.addShape(...cvx(pz));
    g.add(mk(RB(1.62, .16, .22), M(0xd99a4a), 0, .02, -.85));
    [[0, .3], [.28, -.35], [-.26, -.3], [.05, -.55]].forEach(([x, z]) => g.add(mk(new THREE.CylinderGeometry(.13, .13, .03, 14), M(0xd23a2a), x, .065, z)));
    b.addShape(new CANNON.Box(V(.81, .08, .11)), V(0, .02, -.85)); }},
  banana: {cost:4, name:'Banana', joke:'Mostly a slipping hazard.', mass:.4, bot:.21, make(g, b) {
    const yl = M(0xffe04a), R = 1.1;
    for (let i = 0; i < 6; i++) {
      const a = -.9 + (i + .5) * .3, r = .1 + Math.sin((i + .5) / 6 * Math.PI) * .07, x = Math.sin(a) * R, y = R * (1 - Math.cos(a)) - .05;
      const m = mk(new THREE.CylinderGeometry(r, r, .36, 10), yl, x, y, 0); m.rotation.z = a - Math.PI / 2; g.add(m);
      b.addShape(new CANNON.Box(V(.18, r, r)), V(x, y, 0), Q(0, 0, a));
    }
    [-1, 1].forEach(s => { const a = s * .9; g.add(mk(new THREE.SphereGeometry(.06, 6, 5), M(0x5c3a1e), Math.sin(a) * R, R * (1 - Math.cos(a)) - .05, 0)); }); }},
  donut: {cost:5, name:'Giant Donut', joke:'Has a hole in its plan.', mass:.6, bot:.22, make(g, b) {
    g.add(mk(new THREE.TorusGeometry(.5, .22, 10, 22).rotateX(Math.PI / 2), M(0xd99a4a)));
    const fr = mk(new THREE.TorusGeometry(.5, .2, 10, 22).rotateX(Math.PI / 2), M(0xff8ac8), 0, .06, 0); fr.scale.y = .75; g.add(fr);
    for (let i = 0; i < 18; i++) { const a = i / 18 * 6.28 + .2, rr = .5 + Math.sin(i * 7) * .14, s = mk(RB(.1, .03, .03), M([0xffffff, 0x4fd27a, 0x34c4ff, 0xffd83a][i % 4]), Math.cos(a) * rr, .21, Math.sin(a) * rr); s.rotation.y = i; g.add(s); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.28; b.addShape(new CANNON.Sphere(.22), V(Math.cos(a) * .5, 0, Math.sin(a) * .5)); } }},
  disco: {cost:5, name:'Disco Ball', joke:'Rolls. Shines. Ruins towers.', mass:.7, bot:.45, make(g, b) {
    g.add(mk(new THREE.IcosahedronGeometry(.45, 1), M(0xdfe4f0, {metalness:.95, roughness:.15, emissive:0x6a5aff, emissiveIntensity:.15})));
    g.add(mk(new THREE.CylinderGeometry(.06, .06, .12, 8), M(0x8a8f9c, {metalness:.7}), 0, .5, 0));
    b.addShape(new CANNON.Sphere(.45)); b.addShape(new CANNON.Cylinder(.06, .06, .12, 8), V(0, .5, 0)); }},
  toilet: {cost:6, name:'Toilet', joke:'Somebody had to.', mass:1.1, bot:.4, make:toiletMake(0xf8f8fb, {roughness:.3})},
  cow: {cost:7, name:'Cow', joke:'Moo-ved here for the view.', mass:1.6, bot:.58, make(g, b) {
    const w = M(0xf8f6f0), k = M(0x222222), legs = M(0xf8f6f0);
    g.add(mk(RB(1.1, .55, .6), w, 0, .05, 0));
    [[-.2, .15, .305, .3, .25], [.25, -.05, .305, .25, .2], [-.05, .1, -.305, .35, .22], [.3, .2, -.305, .2, .15]].forEach(([x, y, z, sw, sh]) => g.add(mk(RB(sw, sh, .02), k, x, y, z)));
    g.add(mk(RB(.32, .34, .38), w, .68, .25, 0));
    g.add(mk(RB(.1, .18, .3), M(0xf0a0b0), .87, .18, 0));
    [-.12, .12].forEach(z => { const h = mk(new THREE.ConeGeometry(.04, .16, 6), M(0xe8dcc0), .66, .48, z); g.add(h); });
    [[-.4, -.2], [-.4, .2], [.4, -.2], [.4, .2]].forEach(([x, z]) => g.add(mk(new THREE.CylinderGeometry(.07, .07, .36, 7), legs, x, -.4, z)));
    const tail = mk(new THREE.CylinderGeometry(.025, .025, .4, 5), w, -.6, -.05, 0); tail.rotation.z = -.3; g.add(tail);
    b.addShape(new CANNON.Box(V(.55, .275, .3)), V(0, .05, 0));
    b.addShape(new CANNON.Box(V(.18, .17, .19)), V(.68, .25, 0));
    b.addShape(new CANNON.Box(V(.47, .18, .27)), V(0, -.4, 0)); }},
  couch: {cost:8, name:'Comfy Couch', joke:'Take a seat at the top.', mass:1.4, bot:.3, make(g, b) {
    const c = M(0xc8503c), cu = M(0xe0705a);
    g.add(mk(RB(1.6, .3, .7), c, 0, -.15, 0));
    [-.38, .38].forEach(x => g.add(mk(RB(.74, .12, .6), cu, x, .06, .04)));
    g.add(mk(RB(1.6, .55, .18), c, 0, .25, -.26));
    [-.82, .82].forEach(x => g.add(mk(RB(.18, .45, .7), c, x, -.075, 0)));
    b.addShape(new CANNON.Box(V(.8, .21, .35)), V(0, -.09, 0));
    b.addShape(new CANNON.Box(V(.8, .275, .09)), V(0, .25, -.26));
    [-.82, .82].forEach(x => b.addShape(new CANNON.Box(V(.09, .225, .35)), V(x, -.075, 0))); }},
  snowman: {cost:8, name:'Snowman', joke:'Not built for a barbecue.', mass:.9, bot:.45, make(g, b) {
    const s = M(0xffffff, {roughness:.6});
    [[.42, -.03], [.3, .6], [.21, 1.02]].forEach(([r, y]) => { g.add(mk(new THREE.SphereGeometry(r, 14, 10), s, 0, y, 0)); b.addShape(new CANNON.Sphere(r), V(0, y, 0)); });
    g.add(mk(new THREE.CylinderGeometry(.16, .16, .24, 12), M(0x1a1a1a), 0, 1.3, 0)); b.addShape(new CANNON.Cylinder(.16, .16, .24, 10), V(0, 1.3, 0)); b.addShape(new CANNON.Cylinder(.24, .24, .04, 12), V(0, 1.19, 0));
    g.add(mk(new THREE.CylinderGeometry(.24, .24, .03, 12), M(0x1a1a1a), 0, 1.19, 0));
    const nose = mk(new THREE.ConeGeometry(.045, .22, 8), M(0xff8a1f), 0, 1.0, .28); nose.rotation.x = Math.PI / 2; g.add(nose);
    [-.07, .07].forEach(x => g.add(mk(new THREE.SphereGeometry(.03, 6, 5), M(0x1a1a1a), x, 1.08, .19))); }},
  piano: {cost:10, name:'Grand Piano', joke:'Very heavy. Very fancy.', mass:3, bot:.55, make(g, b) {
    const k = M(0x16161c, {roughness:.25, metalness:.2});
    g.add(mk(RB(1.5, .4, 1), k, 0, .15, 0));
    const lid = mk(RB(1.45, .03, .95), k, 0, .6, -.2); lid.rotation.x = -.5; g.add(lid);
    b.addShape(new CANNON.Box(V(.725, .04, .475)), V(0, .6, -.2), new CANNON.Quaternion().setFromEuler(-.5, 0, 0));
    b.addShape(new CANNON.Box(V(.65, .05, .13)), V(0, .27, .6));
    g.add(mk(RB(1.3, .06, .24), M(0xffffff), 0, .25, .58));
    for (let i = 0; i < 9; i++) g.add(mk(RB(.07, .04, .14), k, -.56 + i * .14, .29, .54));
    [[-.6, .35], [.6, .35], [0, -.4]].forEach(([x, z]) => g.add(mk(new THREE.CylinderGeometry(.06, .05, .5, 7), k, x, -.3, z)));
    b.addShape(new CANNON.Box(V(.75, .2, .5)), V(0, .15, 0));
    b.addShape(new CANNON.Box(V(.7, .25, .45)), V(0, -.3, 0)); }},
  goldloo: {cost:20, name:'Golden Toilet', joke:'The most ridiculous thing in the shop.', mass:1.4, bot:.4, make:toiletMake(0xffc83a, {metalness:.85, roughness:.25, emissive:0x6a4a00, emissiveIntensity:.25})},
};
const SILLY_KEYS = Object.keys(SILLY);
for (const k of SILLY_KEYS) DEFS[k] = {...SILLY[k], set:'silly', w:1};
// on Spikes they come as jelly, like everything else there
[['cone', 0xff9f6b], ['duck', 0xffd83a], ['gnome', 0x34c4ff], ['pizza', 0xffae2e], ['banana', 0xffe04a], ['donut', 0xff7ad9], ['disco', 0xb98aff],
 ['toilet', 0x8ad8ff], ['cow', 0xffffff], ['couch', 0xff4f7a], ['snowman', 0xd8f4ff], ['piano', 0x8a6bff], ['goldloo', 0xffc83a]].forEach(([k, c]) => {
  const base = DEFS[k];
  DEFS['j' + k] = {...base, set:'jsilly', jelly:true, color:c, mass:+(base.mass * .8).toFixed(2),
    make(g, b) { JELLY = c; try { base.make(g, b); } finally { JELLY = null; } }};
});
// ---------- tiny things: everyday small stuff that turns up in every world, so you can tell how small it all is ----------
// a paperclip's wire: straight runs joined by half-circles, laid flat
function clipCurve(s) {
  const pts = [], line = (x0, y0, x1, y1) => { for (let i = 0; i < 6; i++) pts.push([x0 + (x1 - x0) * i / 6, y0 + (y1 - y0) * i / 6]); },
    arc = (cx, cy, r, a0, a1) => { for (let i = 0; i < 10; i++) { const a = a0 + (a1 - a0) * i / 10; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } };
  line(.25, .08, -.45, .08); arc(-.45, -.04, .12, Math.PI / 2, Math.PI * 1.5);
  line(-.45, -.16, .55, -.16); arc(.55, .035, .195, -Math.PI / 2, Math.PI / 2);
  line(.55, .23, -.6, .23); arc(-.6, -.03, .26, Math.PI / 2, Math.PI * 1.5);
  line(-.6, -.29, .3, -.29); pts.push([.3, -.29]);
  return new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x * s, 0, y * s)));
}
const PIPS = {1:[[0, 0]], 2:[[-1, -1], [1, 1]], 3:[[-1, -1], [0, 0], [1, 1]], 4:[[-1, -1], [1, -1], [-1, 1], [1, 1]], 5:[[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6:[[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]};
const TINY = {
  paperclip: {name:'Paperclip', mass:.25, bot:.05, make(g, b) {
    g.add(mk(new THREE.TubeGeometry(clipCurve(1.4), 160, .045, 6), M(0xc8d0dc, {metalness:.7})));
    b.addShape(new CANNON.Box(V(.92, .05, .4)), V(-.04, 0, -.04)); }},
  tack: {name:'Thumbtack', mass:.2, bot:.55, make(g, b) {
    const red = M(0xe8423a);
    g.add(mk(new THREE.CylinderGeometry(.42, .42, .1, 22), red, 0, .25, 0));
    g.add(mk(new THREE.CylinderGeometry(.2, .27, .16, 18), red, 0, .12, 0));
    g.add(mk(new THREE.CylinderGeometry(.035, .006, .5, 8), M(0xc8d0dc, {metalness:.7}), 0, -.19, 0));
    b.addShape(new CANNON.Cylinder(.42, .42, .1, 12), V(0, .25, 0));
    b.addShape(new CANNON.Cylinder(.2, .27, .16, 10), V(0, .12, 0));
    b.addShape(new CANNON.Cylinder(.04, .02, .5, 6), V(0, -.19, 0)); }},
  grape: {name:'Grape', mass:.3, bot:.46, make(g, b) {
    const ball = mk(new THREE.SphereGeometry(.42, 20, 14), M(0x9ad65a)); ball.scale.y = 1.1; g.add(ball);
    g.add(mk(new THREE.SphereGeometry(.12, 8, 6), M(0xc9f08a, {transparent:true, opacity:.7}), .16, .2, .26));
    g.add(mk(new THREE.CylinderGeometry(.03, .04, .18, 6), M(0x7a5a2a), 0, .52, 0));
    b.addShape(new CANNON.Sphere(.44)); }},
  blueberry: {name:'Blueberry', mass:.2, bot:.32, make(g, b) {
    g.add(mk(new THREE.SphereGeometry(.33, 18, 12), M(0x3d4f9e)));
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, c = mk(new THREE.ConeGeometry(.045, .12, 5), M(0x252f66), Math.cos(a) * .08, .33, Math.sin(a) * .08); c.rotation.set(Math.sin(a) * .6, 0, -Math.cos(a) * .6); g.add(c); }
    b.addShape(new CANNON.Sphere(.33)); }},
  raspberry: {name:'Raspberry', mass:.25, bot:.3, make(g, b) {
    const rm = M(0xe0305a), dg = new THREE.SphereGeometry(.11, 8, 6);
    for (let row = 0; row < 5; row++) { const v = row / 4, r = .34 * Math.sin(.4 + v * 1.2), y = -.24 + v * .52, n = Math.max(3, Math.round(r * 24));
      for (let i = 0; i < n; i++) { const a = (i + row * .5) / n * Math.PI * 2; g.add(mk(dg, rm, Math.cos(a) * r, y, Math.sin(a) * r)); } }
    g.add(mk(new THREE.SphereGeometry(.1, 8, 6), rm, 0, .33, 0));
    b.addShape(new CANNON.Cylinder(.24, .36, .62, 10)); }},
  sugar: {name:'Sugar Cube', mass:.3, bot:.3, make(g, b) {
    g.add(mk(RB(.6, .6, .6), M(0xfdfcf6)));
    for (let i = 0; i < 6; i++) g.add(mk(RB(.07, .07, .07), M(0xffffff), rnd(-.22, .22), .3, rnd(-.22, .22)));
    b.addShape(new CANNON.Box(V(.3, .3, .3))); }},
  button: {name:'Button', mass:.15, bot:.06, make(g, b) {
    g.add(mk(new THREE.CylinderGeometry(.46, .46, .12, 26), M(0xff6fa0)));
    g.add(mk(new THREE.TorusGeometry(.4, .045, 6, 26).rotateX(Math.PI / 2), M(0xe0548a), 0, .06, 0));
    for (const [x, z] of [[-.11, -.11], [.11, -.11], [-.11, .11], [.11, .11]]) g.add(mk(new THREE.CylinderGeometry(.055, .055, .13, 8), M(0x7a2040), x, .005, z));
    b.addShape(new CANNON.Cylinder(.46, .46, .12, 12)); }},
  die: {name:'Dice', mass:.4, bot:.35, make(g, b) {
    g.add(mk(RB(.7, .7, .7), M(0xfafafa)));
    const pg = new THREE.SphereGeometry(.07, 8, 6), pm = M(0x1f2a44);
    // opposite faces add to 7
    [[1, 'y', 1], [6, 'y', -1], [2, 'x', 1], [5, 'x', -1], [3, 'z', 1], [4, 'z', -1]].forEach(([n, ax, sg]) => PIPS[n].forEach(([u, v]) => {
      const p = mk(pg, pm), o = .352 * sg; u *= .17; v *= .17;
      if (ax === 'y') { p.position.set(u, o, v); p.scale.set(1, .4, 1); } else if (ax === 'x') { p.position.set(o, u, v); p.scale.set(.4, 1, 1); } else { p.position.set(u, v, o); p.scale.set(1, 1, .4); }
      g.add(p);
    }));
    b.addShape(new CANNON.Box(V(.35, .35, .35))); }},
  eraser: {name:'Eraser', mass:.3, bot:.19, make(g, b) {
    g.add(mk(RB(1.1, .38, .6), M(0xff9fb5)));
    g.add(mk(RB(.5, .41, .63), M(0x4a8ad8), .26, 0, 0));
    b.addShape(new CANNON.Box(V(.55, .19, .3))); }},
  coin: {name:'Coin', mass:.3, bot:.05, make(g, b) {
    const gold = M(0xf2c13a, {metalness:.6});
    g.add(mk(new THREE.CylinderGeometry(.5, .5, .1, 30), gold));
    g.add(mk(new THREE.TorusGeometry(.46, .035, 6, 30).rotateX(Math.PI / 2), M(0xd9a020, {metalness:.6}), 0, .05, 0));
    g.add(mk(new THREE.CylinderGeometry(.26, .26, .11, 5), M(0xffd95a, {metalness:.6}), 0, .01, 0));
    b.addShape(new CANNON.Cylinder(.5, .5, .1, 14)); }},
};
const TINY_KEYS = Object.keys(TINY);
for (const k of TINY_KEYS) DEFS[k] = {...TINY[k], set:'tiny', w:1};
// on Spikes they come as jelly too
[['paperclip', 0x8ad8ff], ['tack', 0xff4f7a], ['grape', 0x4fd27a], ['blueberry', 0x8a6bff], ['raspberry', 0xff4f7a], ['sugar', 0xd8f4ff], ['button', 0xff7ad9], ['die', 0xffffff], ['eraser', 0xff9f6b], ['coin', 0xffc83a]].forEach(([k, c]) => {
  const base = DEFS[k];
  DEFS['j' + k] = {...base, set:'jtiny', jelly:true, color:c, mass:+(base.mass * .8).toFixed(2), make(g, b) { JELLY = c; try { base.make(g, b); } finally { JELLY = null; } }};
});
const KEYS = Object.keys(DEFS);
// in space, a piece that has left the island floats: cancel gravity on it every physics step
world.addEventListener('preStep', () => { for (const p of pieces) if (p.float && p.b.world) p.b.force.y -= p.b.mass * world.gravity.y; });
// a share of the cards are store pieces you own (more of them the more you own, up to about a third)
const jellyNow = () => lvId === 'spikes' || (mode === 'daily' && twist === 'jelly');
const pick = () => {
  if (mode === 'daily' && twist === 'silly') { const k = SILLY_KEYS[Math.floor(Math.random() * SILLY_KEYS.length)]; return jellyNow() ? 'j' + k : k; }
  const own = (save.own || []).filter(k => SILLY[k]);
  if (own.length && Math.random() < Math.min(.35, .1 + .05 * own.length)) { const k = own[Math.floor(Math.random() * own.length)]; return jellyNow() ? 'j' + k : k; }
  // about one card in five is a tiny everyday thing: a paperclip, a grape, a thumbtack...
  if (Math.random() < .2) { const k = TINY_KEYS[Math.floor(Math.random() * TINY_KEYS.length)]; return jellyNow() ? 'j' + k : k; }
  return pickLevel();
};
const pickLevel = () => { const set = mode === 'daily' && twist === 'jelly' ? 'spikes' : lvId, mix = mode === 'daily' && twist === 'mixed', ks = KEYS.filter(k => mix ? WORLDS.includes(DEFS[k].set) && DEFS[k].set !== 'spikes' : DEFS[k].set === set), sum = ks.reduce((s, k) => s + DEFS[k].w, 0); let r = Math.random() * sum; for (const k of ks) { r -= DEFS[k].w; if (r <= 0) return k; } return ks[0]; };
const firstKey = () => mode === 'daily' && twist === 'jelly' && lvId !== 'spikes' ? 'jcrate' : L.first;

// ---------- drop guide ----------
// a white ring on the spot below the piece and a white line down to it, each with a dark ink edge so they read on white ice
// and white pieces as well as on dark coals. The ring floats a hair above the surface and is pulled forward in depth so it
// never flickers into it; the line is a thin tube (a GL line can't be wider than a pixel on most phones) inside a fatter ink
// tube drawn inside out, so the ink shows round it from any angle
const guideMat = (c, o, side = THREE.FrontSide) => new THREE.MeshBasicMaterial({color:c, transparent:true, opacity:o, side, fog:false, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2, polygonOffsetUnits:-4});
const ring = new THREE.Group(), ringInk = new THREE.Mesh(new THREE.RingGeometry(.1, .32, 28).rotateX(-Math.PI / 2), guideMat(INK, .9)), ringW = new THREE.Mesh(new THREE.RingGeometry(.15, .27, 28).rotateX(-Math.PI / 2), guideMat(0xffffff, .95));
ringInk.renderOrder = 5; ringW.renderOrder = 6; ring.add(ringInk, ringW);
const tube = r => new THREE.CylinderGeometry(r, r, 1, 8, 1, true).translate(0, .5, 0);
const line = new THREE.Group(), lineInk = new THREE.Mesh(tube(.066), guideMat(INK, .9, THREE.BackSide)), lineW = new THREE.Mesh(tube(.027), guideMat(0xffffff, .95));
lineInk.renderOrder = 5; lineW.renderOrder = 6; line.add(lineInk, lineW);
for (const m of [ringInk, ringW, lineInk, lineW]) m.raycast = noRay;
ring.visible = line.visible = false; scene.add(ring, line);
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), rayO = new THREE.Vector3(), rayList = [];
// what a ray straight down at (x, z) could hit: the islands, and only the pieces whose box (plus a margin for parts drawn a
// little past their physics shape) is over that spot, so the per-frame rays don't test every triangle of the whole tower
function rayDown(x, z, ok) {
  rayList.length = 0; rayList.push(island); if (F.active) rayList.push(fIn);
  for (const p of pieces) { if (!ok(p) || p === cur && state === 'aim') continue; p.b.updateAABB(); const a = p.b.aabb; if (x > a.lowerBound.x - .5 && x < a.upperBound.x + .5 && z > a.lowerBound.z - .5 && z < a.upperBound.z + .5) rayList.push(p.g); }
  return rayList;
}

// ---------- par marker ----------
// two big rings around the island: par beats the level (it sits halfway between the first and second stars), exceptional is
// the top goal. Par only counts once you've touched a star this round (a new one or a faded one you already have)
function makeRing(col, side = 1) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, .04, 8, 72).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({color:col, transparent:true, opacity:.75}));
  // a fatter ink torus drawn inside out round the thin coloured one, so the ring shows on light skies too; it fades with it
  const edge = new THREE.Mesh(new THREE.TorusGeometry(3.4, .07, 8, 72).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({color:INK, side:THREE.BackSide, transparent:true, opacity:.75, fog:false})); ring.add(edge);
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 64;
  const tex = new THREE.CanvasTexture(cv), label = new THREE.Sprite(new THREE.SpriteMaterial({map:tex, transparent:true, depthTest:false}));
  // the label sits on one side of the ring (par on the right, ×2 on the left), far enough in to stay on a phone screen.
  // A floating island on the right moves the par label to the left, off the island (see setFloat)
  label.scale.set(2.5, .5, 1); scene.add(ring, label);
  const o = {ring, label, cv, tex, side, set(y, text, fill, op = .75) {
    ring.position.y = y; label.position.set(o.side * 2.4, y + .35, .6); label.userData.text = text; ring.material.color.set(fill); ring.material.opacity = edge.material.opacity = op;
    const x = cv.getContext('2d'); x.clearRect(0, 0, 320, 64); x.fillStyle = fill; x.beginPath(); x.roundRect(4, 4, 312, 56, 28); x.fill();
    x.fillStyle = '#0f3a4a'; x.font = '700 32px Fredoka, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    // long labels shrink to fit the pill
    const w = x.measureText(text).width; if (w > 290) x.font = `700 ${Math.floor(32 * 290 / w)}px Fredoka, system-ui, sans-serif`;
    x.fillText(text, 160, 34); tex.needsUpdate = true;
  }};
  return o;
}
const parR = makeRing('#ffd95a'), exR = makeRing('#d6b4ff', -1), wpR = (() => { const r = makeRing('#8fd8ff'), set = r.set; let k = ''; r.set = (y, text, fill) => { const kk = y + text + fill; if (kk !== k) { k = kk; set(y, text, fill); } }; r.ring.visible = r.label.visible = false; return r; })();
let par = 5;
// has a star been touched this round? Any star showing as got counts, new or a ghost you already own
const hasStar = () => stars.some(s => s.got);
// every star of this level, either grabbed this round or already won on an earlier go
const allStars = () => stars.length > 0 && bits(ghostMask | runGot) >= stars.length;
// a ring only counts once the tower has stayed above it for HOLD seconds; while you're holding, its label counts down
const HOLD = 3;
let parHold = 0, exHold = 0, ringKey = '', parWarned = false;
function drawRings() {
  const pc = !madePar && parHold > 0 ? Math.ceil((HOLD - parHold) * 10) / 10 : 0, ec = !madeEx && exHold > 0 ? Math.ceil((HOLD - exHold) * 10) / 10 : 0;
  // tall enough but no star yet: the par ring goes pale and asks for a star
  const need = !madePar && !hasStar() && top >= par;
  const key = [madePar, madeEx, pc, ec, par, EX, mode, need].join();
  if (key === ringKey) return; ringKey = key;
  parR.set(par, madePar ? 'Bank it?' : pc ? `Hold it! ${pc.toFixed(1)}` : need ? 'Grab a star first ★' : `Par ${par.toFixed(1)} cm`, madePar ? '#5ee08a' : pc ? '#ffffff' : need ? '#fff6d0' : '#ffd95a', need ? .4 : .75);
  exR.set(EX, madeEx ? (mode === 'daily' ? 'Double stars!' : 'Exceptional!') : ec ? `Hold it! ${ec.toFixed(1)}` : `×2 stars ${EX.toFixed(0)} cm`, madeEx ? '#5ee08a' : ec ? '#ffffff' : '#d6b4ff');
}

// ---------- floating island ----------
// from level 5 (and on the Daily Island) a little island hovers off to one side, its top level with the yellow (par) ring.
// It starts as a ghost that pieces fall straight through; build the tower up to the yellow ring (the same height that lights
// the ring) and it pops solid, and from then on it's a new place to build: a smaller see-saw of its own that tips under
// off-centre weight like the main island (a bit livelier, being small), and what stands on it doesn't push the main island over.
// Leaned on its limit too long (the main island's rule), it tips over and drops onto the main island, where it and its pieces
// stick to whatever they hit and become part of the tower
const FLOAT_FROM = 5, FR = .9;
// how it tips (the same knobs as a world's tilt, see seesawLoad), and how far below its top it pivots
const FT = {g:1, k:2.8, d:2, lim:.35, a:.6}, FP = .3;
const F = {on:false, active:false, x:0, y:0, z:0, pop:9};
let fwx = 0, fwz = 0;
const fe3 = new CANNON.Vec3();
// tipping over, by the main island's rule (tipClock): ftT is its clock. Once fTipped it rolls on about fTipAx, faster and
// faster (fTipW), and past FDROP it lets go (fFree: a dynamic body from then on) and falls onto the main island with its
// pieces still glued on; fLanded once it hits the island or the tower (where it sticks), fGone if it missed and fell away
let ftT = 0, fTipped = false, fFree = false, fLanded = false, fGone = false, fTipW = 0, fTipAng = 0;
const FDROP = .9, FMASS = 2;
const fFalling = () => fTipped && !fLanded && !fGone;
const fTipAx = new CANNON.Vec3(1, 0, 0);
// floatG sits on the pivot and turns with the body; fIn lifts the picture so its top is FP above that
const floatG = new THREE.Group(), fIn = new THREE.Group(); floatG.add(fIn); fIn.position.y = FP; scene.add(floatG);
const fMats = [M(0x6cc24a), M(0xf0d29a), M(0x6e5f52)];
fIn.add(mk(new THREE.CylinderGeometry(FR, FR, .14, 22), fMats[0], 0, -.07, 0));
fIn.add(mk(new THREE.CylinderGeometry(FR + .05, .6, .28, 22), fMats[1], 0, -.28, 0));
{ const u = mk(new THREE.ConeGeometry(.6, .36, 9), fMats[2], 0, -.6, 0); u.rotation.x = Math.PI; fIn.add(u);
  // a couple of pebbles stuck in its underside
  [[.34, -.46, .18, .12], [-.26, -.52, -.22, .1]].forEach(([x, y, z, s]) => fIn.add(mk(new THREE.DodecahedronGeometry(s), fMats[2], x, y, z))); }
// the ghost's glowing white rim
const fRim = new THREE.Mesh(new THREE.TorusGeometry(FR + .02, .05, 6, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, opacity:.85})); fRim.raycast = noRay; fIn.add(fRim);
// a soft glow behind the ghost, and a "Reach the ring!" tag under it
const fGlow = new THREE.Sprite(new THREE.SpriteMaterial({map:ftex, color:0xbfeaff, transparent:true, opacity:.5, depthWrite:false}));
fGlow.scale.set(3.6, 2.8, 1); scene.add(fGlow);
const fTag = new THREE.Sprite(new THREE.SpriteMaterial({transparent:true, depthTest:false, map:canvasTex(320, 64, (x, w, h) => {
  x.fillStyle = '#ffffffe0'; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 26); x.fill();
  x.fillStyle = '#0f3a4a'; x.font = '700 32px Fredoka, system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('Reach the ring!', w / 2, h / 2 + 2);
})}));
fTag.scale.set(2.1, .42, 1); fTag.renderOrder = 3; scene.add(fTag);
floatG.visible = fGlow.visible = fTag.visible = false;
// physics: the same shape as the picture (a flat top tapering to a point). Group 2; it ignores group 4, the tower pieces that
// already reach through it (see noFloat)
// It's kinematic, turning about its pivot (FP below its top), like the main island
const floatBody = new CANNON.Body({type:CANNON.Body.KINEMATIC});
floatBody.addShape(new CANNON.Cylinder(FR + .05, .6, .42, 16), V(0, FP - .21, 0));
floatBody.addShape(new CANNON.Cylinder(.6, .05, .36, 10), V(0, FP - .6, 0));
floatBody.collisionFilterGroup = 2; floatBody.collisionFilterMask = ~4;
// how wide the island is at a height h below its top (0 down to -.78)
const floatRad = h => h >= -.42 ? .6 + .35 * (1 + h / .42) : .05 + .55 * Math.max(0, 1 + (h + .42) / .36);
function floatLook(solid) {
  for (const m of fMats) { m.transparent = !solid; m.opacity = solid ? 1 : .6; m.depthWrite = solid; m.emissive.setHex(solid ? 0 : 0xb8ecff); m.emissiveIntensity = solid ? 0 : .85; m.needsUpdate = true; }
  fRim.visible = !solid;
  fIn.traverse(o => { if (o.userData.hull) o.visible = solid; if (o.isMesh && !o.userData.hull) o.castShadow = solid; });
  fGlow.material.opacity = solid ? 0 : .5; fTag.visible = !solid;
}
// where this round's floating island goes (or null): seeded by the level (or the day) like the stars, off to one side,
// 2.0 to 2.6 out (further on later levels; 3.1 in the sky), its top at the yellow ring's height. The stars stay where they
// are (the lowest one at its usual height, below the ring); the island turns away from any it would sit on or hide
function floatSpot(sts, parY) {
  if (mode === 'tower' || (mode === 'level' && level < FLOAT_FROM)) return null;
  const r = seeded(seedN * 31 + 7), kk = Math.min(1, diff() / curve(20));
  // off to the left or right as the camera sees it (never in front of the tower or hidden behind it)
  const left = r() < .5, jit = (r() - .5) * .7;
  const d = Math.round(Math.min(2.6, 2 + .6 * kk + (r() - .5) * .16) * 100) / 100, y = parY;
  // keep clear of the stars: not on top of one near its height, and never over one below it (it would roof it over)
  const clear = (a, dd) => !sts.some(([x, sy, z]) => Math.hypot(x - Math.cos(a) * dd, z - Math.sin(a) * dd) < FR + .6 && (sy < y || Math.abs(sy - y) < 1.6));
  const at = (a, dd) => ({x:Math.round(Math.cos(a) * dd * 100) / 100, y, z:Math.round(Math.sin(a) * dd * 100) / 100});
  // in the balloon sky, sit between two balloons on the near side, just outside their ring, where they don't hide it
  if (lvId === 'sky') { const sa = sd => 1.31 + sd * Math.PI / 3, s1 = left ? 1 : -1; return at(clear(sa(s1), 3.1) || !clear(sa(-s1), 3.1) ? sa(s1) : sa(-s1), 3.1); }
  // try its own side first, nudging round a little each way, then the other side, then nudging further
  for (const os of [[0, .35, -.35], [.7, -.7]]) for (const side of left ? [1, 0] : [0, 1]) for (const o of os) { const a = (side ? Math.PI - .26 : -.26) + jit + o; if (clear(a, d)) return at(a, d); }
  let a = (left ? Math.PI - .26 : -.26) + jit;
  for (let i = 0; i < 12 && !clear(a, d); i++) a += .5;
  return at(a, d);
}
function setFloat(s) {
  F.on = !!s; F.active = false; F.pop = 9; floatG.visible = fGlow.visible = F.on;
  // the island sits at the yellow ring's height: on the right, the par label would cover it, so it moves to the left
  parR.side = s && s.x > 0 ? -1 : 1; ringKey = '';
  if (floatBody.world) world.removeBody(floatBody);
  // level and still again
  fwx = fwz = 0; ftT = 0; fTipped = fFree = fLanded = fGone = false; fTipW = fTipAng = 0; floatKinematic(); floatBody.quaternion.set(0, 0, 0, 1); floatBody.angularVelocity.set(0, 0, 0); floatG.quaternion.identity();
  if (!s) { fTag.visible = false; return; }
  Object.assign(F, s);
  floatBody.position.set(F.x, F.y - FP, F.z); floatBody.collisionResponse = false; floatBody.aabbNeedsUpdate = true; world.addBody(floatBody);
  (L.isl || [0x6cc24a, 0xf0d29a, 0x6e5f52]).forEach((c, i) => fMats[i].color.setHex(c));
  floatG.position.set(F.x, F.y - FP, F.z); floatG.scale.setScalar(1); fGlow.position.set(F.x, F.y - .3, F.z); fTag.position.set(F.x, F.y - 1.2, F.z);
  floatLook(false);
}
// does a piece touch the island (with a little margin)? Its box is checked against the island's tapering shape
function touchesFloat(p, m) {
  p.b.updateAABB(); const a = p.b.aabb;
  if (a.upperBound.y < F.y - .78 - m || a.lowerBound.y > F.y + m) return false;
  const cx = Math.max(a.lowerBound.x, Math.min(F.x, a.upperBound.x)), cz = Math.max(a.lowerBound.z, Math.min(F.z, a.upperBound.z));
  return Math.hypot(cx - F.x, cz - F.z) < floatRad(Math.min(0, a.upperBound.y - F.y)) + m;
}
// a tower piece that reaches into the island passes through it from then on: it's held up by its glue, and pressing on a
// fixed island while the main one rocks would make the two fight
const noFloat = p => { p.nf = true; p.b.collisionFilterGroup = 4; };
// when the ghost turns solid, anything already inside it or brushing it (tower pieces built up through it, a piece falling
// through it right then) keeps passing through instead of being shoved out by the physics; only pieces that arrive later
// land on it
const clearFloatOverlaps = () => { for (const q of pieces) if (!q.dead && !q.nf && sideOf(q.b) !== 'F' && touchesFloat(q, .12)) noFloat(q); };
function activateFloat(quiet) {
  F.active = true; clearFloatOverlaps(); floatBody.collisionResponse = true; floatLook(true); floatG.position.y = F.y - FP;
  if (quiet) return;
  F.pop = 0; shake = Math.min(1, shake + .3);
  // a white ring rushes out from its rim (it grows and fades with the splash rings)
  const ring = new THREE.Mesh(new THREE.RingGeometry(.3, .4, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color:0xffffff, transparent:true, depthWrite:false}));
  ring.position.set(F.x, F.y + .03, F.z); ring.userData.ring = 0; scene.add(ring); splats.push(ring);
  for (let i = 0; i < 70; i++) { const a = rnd(0, 6.28), r = rnd(0, FR); emit(embers, F.x + Math.cos(a) * r, F.y + rnd(-.4, .2), F.z + Math.sin(a) * r, Math.cos(a) * rnd(1, 3.5), rnd(.5, 4), Math.sin(a) * rnd(1, 3.5), rnd(.6, 1.4)); }
  // reaching the ring without a star would also say "grab a star first": say both at once
  if (!madePar && mode !== 'tower' && !hasStar()) { parWarned = true; say('The floating island is solid! Grab a star ★'); }
  else say('The floating island is solid! Build on it');
  buzz(HapticFeedbackStyle.Light); sfx('float');
  track('float_reached', {mode, level, world:lvId, height:Math.round(top * 10) / 10, seconds:Math.round(t - roundT)});
}
// the solid island rocks on its pivot: the main island's see-saw (seesawLoad, seesawSpin, seesawLim) with its own tuning, pushed
// only by the pieces it holds up. As a ghost it stays level. Held on its limit as long as the main island would be, it tips over
// by the same rule. Returns how far it leans, as a share of its limit (0 as a ghost), for the warnings
function tiltFloat(dt) {
  if (!F.on || !F.active) { if (F.on) floatBody.angularVelocity.set(0, 0, 0); return 0; }
  if (fTipped) { stepFloatTip(dt); return 0; }
  floatBody.quaternion.toEuler(fe3);
  const {tx, tz, K} = seesawLoad(floatBody, FT, -FP, fe3, floatOnly);
  fwx = seesawSpin(fwx, tx, fe3.x, K, FT, dt); fwz = seesawSpin(fwz, tz, fe3.z, K, FT, dt);
  const tilt = Math.hypot(fe3.x, fe3.z);
  if (!lost() && (state === 'aim' || state === 'fall')) {
    ftT = tipClock(ftT, tilt, FT.lim, dt);
    if (ftT > .15 && t - creakT > 2.5) { creakT = t; sfx('creak'); }
    if (ftT > TIP_HOLD) { tipFloat(tilt); return 0; }
  }
  fwx = seesawLim(fwx, fe3.x, FT); fwz = seesawLim(fwz, fe3.z, FT);
  floatBody.angularVelocity.set(fwx, 0, fwz);
  return tilt / FT.lim;
}
// it goes over: the crowd has been asking "oh?" while it leaned; now it rolls on past its limit, its pieces still glued on
function tipFloat(tilt) {
  fTipped = true;
  fTipAx.set(fe3.x / (tilt || 1), 0, fe3.z / (tilt || 1)); fTipAng = tilt; fTipW = Math.max(.4, Math.hypot(fwx, fwz));
  shake = Math.min(1, shake + .25); buzz(HapticFeedbackStyle.Warning); sfx('creak', {force:true});
}
// rolling over, faster and faster about its pivot; past FDROP it lets go and falls, still turning
function stepFloatTip(dt) {
  if (fFree) return;
  fTipW = Math.min(2.2, fTipW + dt * 3);
  fTipAng += fTipW * dt;
  floatBody.angularVelocity.set(fTipAx.x * fTipW, 0, fTipAx.z * fTipW);
  if (fTipAng >= FDROP) floatDynamic();
}
// the floating island as a kinematic see-saw (normal) or a free, falling body (after it tips over). Light: about two pieces
function floatKinematic() {
  if (floatBody.type === CANNON.Body.KINEMATIC) return;
  floatBody.type = CANNON.Body.KINEMATIC; floatBody.mass = 0; floatBody.updateMassProperties();
  floatBody.velocity.set(0, 0, 0); floatBody.angularVelocity.set(0, 0, 0); floatBody.linearDamping = .01; floatBody.angularDamping = .01;
}
function floatDynamic() {
  fFree = true;
  floatBody.type = CANNON.Body.DYNAMIC; floatBody.mass = FMASS; floatBody.updateMassProperties();
  floatBody.linearDamping = .05; floatBody.angularDamping = .35; floatBody.wakeUp();
  floatBody.velocity.set(0, 0, 0); floatBody.angularVelocity.set(fTipAx.x * fTipW * .8, 0, fTipAx.z * fTipW * .8);
  for (const p of pieces) if (!p.dead && sideOf(p.b) === 'F') p.b.wakeUp();
}
function stepFloat(dt) {
  if (!F.on) return;
  // the picture turns with the body
  floatG.quaternion.set(floatBody.quaternion.x, floatBody.quaternion.y, floatBody.quaternion.z, floatBody.quaternion.w);
  if (fFree && !fGone) {
    floatG.position.set(floatBody.position.x, floatBody.position.y, floatBody.position.z);
    // missed the island and fell away: gone (its pieces falling with it end the round by the usual lost-piece rule)
    if (floatBody.position.y < Math.min(L.deathY, L.floor) - 3) { fGone = true; world.removeBody(floatBody); floatG.visible = false; glues = glues.filter(g => { if (g.bodyA === floatBody || g.bodyB === floatBody) { world.removeConstraint(g); return false; } return true; }); glueChanged(); }
  }
  if (!F.active) {
    // the ghost bobs, breathes and glows
    const k = Math.sin(t * 1.6);
    floatG.position.y = F.y - FP + k * .08; fMats.forEach(m => m.opacity = .56 + k * .08); fRim.material.opacity = .65 + k * .2; fGlow.material.opacity = .55 + k * .15;
    fTag.visible = state === 'aim' || state === 'fall'; fTag.position.y = F.y - 1.2 + k * .08; const lk = labelK(camDist); fTag.scale.set(2.4 * lk, .48 * lk, 1);
  } else if (F.pop < 1) {
    // pops solid: a quick squash and stretch (the physics doesn't move, only the picture)
    F.pop += dt; const s = Math.exp(-F.pop * 5) * Math.sin(F.pop * 18) * .18, f = Math.max(0, 1 - F.pop * 1.6);
    floatG.scale.set(1 + s, 1 - s, 1 + s);
    // ...and flashes white as it turns solid
    for (const m of fMats) { m.emissive.setHex(0xffffff); m.emissiveIntensity = f * .9; }
    if (F.pop >= 1) floatG.scale.setScalar(1);
  }
}
// the glue graph: which bodies hang off the main island and which off the floating one. Rebuilt only when the glue changes
let supDirty = true, onMain = new Set(), onFloat = new Set();
const glueChanged = () => { supDirty = true; };
function supports() {
  if (!supDirty) return; supDirty = false;
  const adj = new Map(), link = (a, b) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push(b); };
  for (const g of glues) { link(g.bodyA, g.bodyB); link(g.bodyB, g.bodyA); }
  const bfs = s => { const seen = new Set([s]), q = [s]; while (q.length) for (const n of adj.get(q.pop()) || []) if (!seen.has(n)) { seen.add(n); q.push(n); } seen.delete(s); return seen; };
  onMain = bfs(islandBody); onFloat = bfs(floatBody);
}
// 'M' glued (through any chain) to the main island, 'F' to the floating one, '' to neither yet (the floating island itself is
// 'M' once it has fallen onto the main island and stuck there)
const sideOf = b => b === islandBody ? 'M' : b === floatBody ? (fFree && (supports(), onMain.has(b)) ? 'M' : 'F') : (supports(), onMain.has(b) ? 'M' : onFloat.has(b) ? 'F' : '');
// pieces held only by the floating island: their weight doesn't tip the main one (glued to both would count as main)
const floatOnly = p => F.active && (supports(), onFloat.has(p.b) && !onMain.has(p.b));

// ---------- stars ----------
// three stars per level, off to the sides at different heights: reach one with a piece that has landed to collect it
const starShape = new THREE.Shape();
for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? .17 : .4; i ? starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r) : starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
const starGeo = new THREE.ExtrudeGeometry(starShape, {depth:.12, bevelEnabled:true, bevelSize:.03, bevelThickness:.03, bevelSegments:1}); starGeo.center();
const starMat = toon(0xffd23a, {emissive:0xffb000, emissiveIntensity:.55});
// stars you already have on this level show as see-through ghosts, so the missing ones stand out
const ghostMat = toon(0xfff4c0, {emissive:0xffe080, emissiveIntensity:.3, transparent:true, opacity:.3, depthWrite:false});
// each star casts a star-shaped shadow straight down onto whatever is under it, so you can see where to build
const starShadowGeo = new THREE.ShapeGeometry(starShape).rotateX(-Math.PI / 2);
const starShadowMat = new THREE.MeshBasicMaterial({color:0x1a1030, transparent:true, opacity:.42, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-2});
// runGot: new stars grabbed this round, held until you bank them
let stars = [], starCount = 0, ghostMask = 0, runGot = 0;
// the HUD's star count: on a level, every star of it you have (saved before plus new this round); elsewhere, this round's
const showStars = () => { $('stars').textContent = mode === 'level' ? bits(ghostMask | runGot) : starCount; };
// new spots every round: spread around the island, one low, one middling, one near par
// each level's stars are fixed (seeded by the level number) and climb a little higher every level
function seeded(n) {
  let a = Math.imul(n, 2654435761) >>> 0;
  return () => { a = a + 0x6D2B79F5 >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function genStars() {
  const r = seeded(seedN), rnd = (a, b) => a + r() * (b - a), k = Math.min(1, diff() / curve(10));
  const a0 = rnd(0, Math.PI * 2);
  return [.3, .56, .82].map((f, i) => {
    // early levels keep the stars close to the middle (1.2-1.8 out at level 1), widening to 1.7-2.6 by level 10
    const a = a0 + i * 2.094 + rnd(-.5, .5), r = rnd(1.2 + .5 * k, 1.8 + .8 * k);
    // heights are a fixed share of this level's exceptional ring, so stars and par rise every level
    return [Math.cos(a) * r, Math.max(1.2, Math.round(EX * f * 10) / 10), Math.sin(a) * r];
  });
}
function placeStars() {
  for (const st of stars) { st.g.removeFromParent(); st.sh.removeFromParent(); }
  const had = ghostMask;
  starK = 0;
  const gen = mode === 'tower' ? [] : genStars();
  par = mode === 'tower' ? 999 : Math.round((gen[0][1] + gen[1][1]) / 2 * 10) / 10; $('parv').textContent = par.toFixed(1);
  // a floating island goes where it's clear of the stars; the stars keep their places and heights
  setFloat(mode === 'tower' ? null : floatSpot(gen, par));
  stars = gen.map(([x, y, z], i) => makeStar(x, y, z, i, had >> i & 1));
  starCount = 0; runGot = 0; showStars();
  $('ptick').style.left = (par / EX * 100) + '%';
}
function makeStar(x, y, z, i, old) {
  const g = new THREE.Group(), m = old ? new THREE.Mesh(starGeo, ghostMat) : ink(new THREE.Mesh(starGeo, starMat), .035), halo = new THREE.Sprite(new THREE.SpriteMaterial({map:ftex, color:0xffe080, transparent:true, opacity:.55, depthWrite:false}));
  halo.scale.setScalar(1.6); if (old) halo.material.opacity = .15; g.add(halo, m); g.position.set(x, y, z);
  const sh = new THREE.Mesh(starShadowGeo, starShadowMat); sh.scale.setScalar(1.3); sh.visible = false;
  scene.add(g, sh);
  return {g, m, sh, x, y, z, i, old, got:false, pop:0};
}
// Sky's the Limit: a row of three stars every 3 cm from 1.5 cm, each row turned a half-step from the last so they zigzag up;
// one you've taken this week stays gone
function towerStarsTo(h) {
  const ts = towerState(), base = ts.week * 1.3;
  while (TSTAR0 + starK * TROW <= h) {
    const row = starK++, y = TSTAR0 + row * TROW, a0 = base + (row % 2) * Math.PI / 3;
    for (let j = 0; j < 3; j++) {
      const id = 1000 + row * 3 + j; if (ts.stars.includes(id)) continue;
      const a = a0 + j * Math.PI * 2 / 3;
      stars.push(makeStar(Math.cos(a) * 1.6, y, Math.sin(a) * 1.6, id, 0));
    }
  }
}
function collect(st) {
  if (mode === 'tower') {
    // tower stars pay straight away, once a week each
    st.got = true; const ts = towerState(); if (!ts.stars.includes(st.i)) ts.stars.push(st.i); save.bonus = (save.bonus || 0) + 1; persist();
    for (let i = 0; i < 40; i++) emit(embers, st.x, st.y, st.z, rnd(-3, 3), rnd(-1, 4), rnd(-3, 3), rnd(.6, 1.4));
    say(`★ +1 · the ${st.y} cm star`); buzz(HapticFeedbackStyle.Success); sfx('star'); track('tower_star', {height:st.y}); return;
  }
  // held, not saved: it only counts once you bank the level, and it's lost if the tower falls first
  const sv = mode === 'level' ? lvSave(level) : {got:0}, fresh = !(sv.got >> st.i & 1);
  st.got = true;
  if (!fresh) {
    // a faded star you already have: it just pops, and nothing says you collected it
    for (let i = 0; i < 10; i++) emit(embers, st.x, st.y, st.z, rnd(-1.5, 1.5), rnd(-.5, 2), rnd(-1.5, 1.5), rnd(.4, .8));
    const tt = $('toast'); tt.textContent = 'Already got this one'; tt.classList.remove('show'); void tt.offsetWidth; tt.classList.add('show');
    sfx('star', {vol:.35, rate:.9}); return;
  }
  starCount++;
  runGot |= 1 << st.i; showStars();
  for (let i = 0; i < 40; i++) emit(embers, st.x, st.y, st.z, rnd(-3, 3), rnd(-1, 4), rnd(-3, 3), rnd(.6, 1.4));
  const tt = $('toast'); tt.textContent = `New star! ★ ${bits(runGot)} to bank`; tt.classList.remove('show'); void tt.offsetWidth; tt.classList.add('show');
  buzz(HapticFeedbackStyle.Success); sfx('star');
}
function stepStars(dt) {
  for (const st of stars) {
    if (!st.got) {
      ray.set(rayO.set(st.x, st.y - .2, st.z), DOWN);
      const hit = ray.intersectObjects(rayDown(st.x, st.z, p => p.landed && !p.dead), true)[0];
      st.sh.visible = !!hit && state !== 'menu';
      if (hit) { st.sh.position.copy(hit.point).y += .03; st.sh.rotation.y = st.m.rotation.y * .3; starShadowMat.opacity = .3 + Math.sin(t * 3) * .08; }
    } else st.sh.visible = false;
    if (st.got) { st.pop += dt; st.g.scale.setScalar(Math.max(0, 1 + st.pop * 3 - st.pop * st.pop * 12)); st.g.position.y += dt * 2; continue; }
    st.m.rotation.y = Math.sin(t * 1.3 + st.x * 2) * 1.1; st.g.position.y = st.y + Math.sin(t * 2 + st.x) * .08;
    // nothing is collected once the island has tipped: pieces flying off a collapsing tower don't grab stars
    if ((state !== 'aim' && state !== 'fall') || lost()) continue;
    for (const p of pieces) {
      if (!p.landed || p.dead) continue;
      p.b.updateAABB(); const a = p.b.aabb, cx = Math.max(a.lowerBound.x, Math.min(st.x, a.upperBound.x)), cy = Math.max(a.lowerBound.y, Math.min(st.y, a.upperBound.y)), cz = Math.max(a.lowerBound.z, Math.min(st.z, a.upperBound.z));
      if (Math.hypot(cx - st.x, cy - st.y, cz - st.z) < .35) { collect(st); break; }
    }
  }
}

// ---------- state ----------
let state = 'menu', pieces = [], cur = null, t = 0, fallT = 0, calm = 0, lock = 0;
let aimX = 0, aimZ = 0, rotY = 0, drag = null, camDist = 12, glues = [], pending = [], sel = 0, cols = [];
const pairs = new Set(), pieceOf = new Map();
// joints give a little: a tall tower still bends under its own weight and can sway, but less than it used to
let tipT = 0, tipped = false;
// the tipping rule both islands share: leaning past 95% of its limit runs the clock up, easing off runs it back down twice as
// fast, and TIP_HOLD seconds on the clock tips it over
const TIP_AT = .95, TIP_HOLD = 1.1;
const tipClock = (c, tilt, lim, dt) => tilt > lim * TIP_AT ? c + dt : Math.max(0, c - dt * 2);
// the main island has tipped over: the round is lost, nothing more sticks, collects or banks (the floating island tipping
// over isn't a loss: it drops onto the main island and joins the tower)
const lost = () => tipped;
// once tipped, the island goes its own way: it rolls about tipAx, falls (tipV) and slides off its pole or rope (tipD)
let tipAx = new CANNON.Vec3(1, 0, 0), tipW = 0, tipAng = 0, tipV = 0, tipD = new CANNON.Vec3(), islLanded = false;
let top = 0, maxTop = 0, camY = 4, lookY = 1, camDistS = 14, madePar = false, madeEx = false;
// ---------- levels and save ----------
// level n uses world n-1 mod 4, and its rings sit a bit higher than the level before
const WORLDS = ['sea', 'lava', 'moon', 'spikes', 'sky', 'ice'];
// one difficulty curve for the levels: rises quickly at first, then levels out (0 at level 1, about .5 by level 9, .8 by 20).
// Ring heights, how far out the stars sit, how touchy the island is and how hard hazards hit all follow it
const curve = n => 1 - Math.exp(-(n - 1) / 12);
const diff = () => mode === 'tower' ? .5 : curve(level);
const levelEx = n => Math.round((6 + 8 * curve(n)) * 10) / 10;
let level = 1, EX = levelEx(1), roundT = 0, paused = false, lastRank = null;
// ---------- play modes: the numbered levels, the Daily Island and Sky's the Limit ----------
// mode 'level' plays level n; 'daily' is today's island (same for everyone, three tries); 'tower' has no rings, just build as high as you dare
let mode = 'level', twist = null, seedN = 1, bankTop = 0, bankLbl = '';
// banking is a checkpoint, not the end: the round keeps going and "I'm done" finishes it. If the tower falls after a bank,
// you can pick up from the banked tower (snap) or finish with what you banked
let banked = false, snap = null, paid = 0, roundFirst = false, roundSent = 0, roundMsgs = [], roundRec = {}, stars0 = 0;
// Sky's the Limit: a save point ring every 3 cm keeps your tower for next time, and three stars every 3 cm pay once a week
const WP = 3, TROW = 3, TSTAR0 = 1.5;
let wpY = WP, wpHold = 0, starK = 0;
const F12 = import.meta.env.MODE === 'pwa';
// days come from the host's clock (RUN's is the server's), so changing the phone's date can't replay a day. Days and weeks are UTC, like the boards
let timeOff = 0;
const now = () => Date.now() + timeOff, dayNo = () => Math.floor(now() / 864e5), weekNo = () => Math.floor((dayNo() + 3) / 7);
async function syncTime() { try { const r = await RundotGameAPI.requestTimeAsync(); if (r && r.serverTime) timeOff = r.serverTime - Date.now(); } catch (e) {} }
// the Daily Island opens once level 3 is banked, Sky's the Limit once level 6 is
const DAILY_FROM = 4, TOWER_FROM = 7, TRIES = 3;
const TWISTS = {
  classic: {name:'Classic Day', blurb:'Just you and the island.'},
  floaty: {name:'Floaty Day', blurb:'Half gravity: everything drifts down slowly.'},
  silly: {name:'Silly Day', blurb:'Only ridiculous pieces in the cards.'},
  jelly: {name:'Jelly Day', blurb:'Everything is bouncy jelly.'},
  stormy: {name:'Stormy Day', blurb:'The hazard comes twice as often.'},
  mixed: {name:'Mix-up Day', blurb:'Pieces from every world at once.'},
};
const TW_KEYS = Object.keys(TWISTS);
const hashN = n => { let a = Math.imul(n ^ 0x9e3779b9, 2654435761) >>> 0; a ^= a >>> 15; a = Math.imul(a, 2246822519) >>> 0; a ^= a >>> 13; return a >>> 0; };
// the worlds with a hazard, and which one: sparks popping out of the BBQ coals, meteors on the moon, a whale under the ice floe. The sea, cactus windowsill and sky have none
const HZ = {lava:'spark', moon:'meteor', ice:'whale'};
const dailyWorld = d => WORLDS[hashN(d) % WORLDS.length];
// a Stormy Day needs a hazard to make stormier, so a hazard-free world gets the next twist in the list instead
const dailyTwist = d => { const i = hashN(d * 7 + 3) % TW_KEYS.length, k = TW_KEYS[i]; return k === 'stormy' && !HZ[dailyWorld(d)] ? TW_KEYS[(i + 1) % TW_KEYS.length] : k; };
const towerWorld = w => WORLDS[(w % WORLDS.length + WORLDS.length) % WORLDS.length];
// the streak never resets: each day you bank the Daily Island moves you one step along a 7-day track, however long you were away
const STREAK = [2, 2, 3, 3, 4, 4, 'gift'];
const triesLeft = ds => TRIES + (ds.extra || 0) - ds.tries;
const dailyState = () => { const d = dayNo(); if (!save.daily || save.daily.day !== d) save.daily = {day:d, tries:0, best:0, banked:false}; return save.daily; };
const towerState = () => { const w = weekNo(), o = save.tower || {}; if (o.week !== w) save.tower = {week:w, wbest:0, best:o.best || 0, snap:null, stars:[]}; if (!save.tower.stars) save.tower.stars = []; return save.tower; };
// save lives in RUN appStorage (cloud-synced; browser localStorage is unavailable in the game frame)
let save = {unlocked:1, lv:{}, ftue:0, own:[], spent:0, fresh:null, bonus:0, streak:{n:0, last:-1}, daily:null, tower:null}, saveReadOk = false, writeChain = Promise.resolve();
const lvSave = n => save.lv[n] || (save.lv[n] = {best:0, stars:0, beat:0, got:0});
// which of a level's three stars you have, as bits; stars are what the Star Store takes
const bits = m => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1);
// a level banked over its exceptional ring pays its stars double
// (plus stars won on the Daily Island)
const starsEarned = () => Object.values(save.lv).reduce((s, l) => s + bits(l.got || 0) * (l.beat === 2 ? 2 : 1), 0) + (save.bonus || 0);
const starsToSpend = () => Math.max(0, starsEarned() - (save.spent || 0));
// keep the better of two saves, so a late cloud read never loses progress made this session
function mergeSave(d) {
  if (!d || !d.lv) return;
  save.unlocked = Math.max(save.unlocked, d.unlocked || 1); save.ftue = Math.max(save.ftue || 0, d.ftue || 0);
  save.spent = Math.max(save.spent || 0, d.spent || 0); save.own = [...new Set([...(save.own || []), ...(d.own || [])])]; if (d.fresh && !save.fresh) save.fresh = d.fresh;
  // the saved copy's daily deal wins for the same day, so every device agrees on it
  if (d.deal && (!save.deal || d.deal.day >= save.deal.day)) save.deal = d.deal;
  // the sound setting: the stored one, unless it was changed this session before the cloud read came back
  if (typeof d.mute === 'boolean' && !muteTouched) save.mute = d.mute;
  save.asked = save.asked || d.asked; save.bonus = Math.max(save.bonus || 0, d.bonus || 0); save.seen = Math.max(save.seen || 0, d.seen || 0);
  if (d.streak && d.streak.n > (save.streak || {n:0}).n) save.streak = d.streak;
  if (d.daily && (!save.daily || d.daily.day > save.daily.day)) save.daily = d.daily;
  else if (d.daily && save.daily && d.daily.day === save.daily.day) { const a = save.daily, b = d.daily; a.tries = Math.max(a.tries, b.tries); a.best = Math.max(a.best, b.best); a.banked = a.banked || b.banked; a.extra = Math.max(a.extra || 0, b.extra || 0); a.ad = a.ad || b.ad; }
  if (d.tower) { const a = save.tower || {week:-1, wbest:0, best:0}, b = d.tower; const nb = b.week > a.week ? b : a, same = a.week === b.week, sa = a.snap, sb = b.snap;
    save.tower = {week:Math.max(a.week, b.week), wbest:same ? Math.max(a.wbest, b.wbest) : nb.wbest, best:Math.max(a.best || 0, b.best || 0),
      snap:same ? ((sa && sb) ? (sb.h > sa.h ? sb : sa) : sa || sb || null) : nb.snap || null, stars:same ? [...new Set([...(a.stars || []), ...(b.stars || [])])] : nb.stars || []}; }
  for (const k in d.lv) {
    const a = lvSave(k), b = d.lv[k]; a.best = Math.max(a.best, b.best || 0); a.beat = Math.max(a.beat, b.beat || 0);
    // saves from before stars were tracked one by one only had a count
    a.got = (a.got || 0) | (b.got || 0) | (b.got === undefined ? (1 << (b.stars || 0)) - 1 : 0);
    a.stars = bits(a.got);
  }
}
async function loadSave() {
  try { const raw = await RundotGameAPI.appStorage.getItem('save'); if (raw) mergeSave(JSON.parse(raw)); saveReadOk = true; } catch (e) {}
}
// writes go one at a time; if the cloud read failed at boot, read again before writing so a new save never overwrites an old one
function persist() {
  writeChain = writeChain.then(async () => {
    if (!saveReadOk) await loadSave();
    if (!saveReadOk) return;
    await RundotGameAPI.appStorage.setItem('save', JSON.stringify(save));
  }).catch(() => {});
}
// first-time player funnel, each step recorded once ever
function ftue(n, name) { if ((save.ftue || 0) >= n) return; save.ftue = n; step(n, name, 'ftue', 1); if (name === 'level1_beaten') track('tutorial_complete'); persist(); }

// little pictures of each piece for the cards
const thumbs = {};
{
  const tr = new THREE.WebGLRenderer({antialias:true, alpha:true, preserveDrawingBuffer:true}); tr.setSize(96, 96);
  const ts = new THREE.Scene(), tc = new THREE.PerspectiveCamera(30, 1, .1, 50);
  ts.add(new THREE.HemisphereLight(0xffffff, 0x88aa88, 1.6));
  const dl = new THREE.DirectionalLight(0xffffff, 2); dl.position.set(3, 5, 4); ts.add(dl);
  for (const k of KEYS) {
    const g = new THREE.Group(); DEFS[k].make(g, new CANNON.Body()); ts.add(g);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()).length();
    tc.position.set(c.x + s * .9, c.y + s * .7, c.z + s * 1.5); tc.lookAt(c);
    tr.render(ts, tc); thumbs[k] = tr.domElement.toDataURL(); ts.remove(g);
  }
  // done with it: give its WebGL context back now rather than whenever it's garbage collected, as phones only allow a few
  tr.dispose(); tr.forceContextLoss();
}

function setLevel(id) {
  lvId = id; L = LEVELS[id]; qWait = Math.max(qWait, 1.5);
  for (const k in groups) groups[k].visible = k === id;
  document.body.style.background = L.bg;
  for (const k in L.css) document.documentElement.style.setProperty('--' + k, L.css[k]);
  scene.fog.color.setHex(L.fog[0]); scene.fog.near = L.fog[1]; scene.fog.far = L.fog[2];
  hemi.color.setHex(L.hemi[0]); hemi.groundColor.setHex(L.hemi[1]); hemi.intensity = L.hemi[2];
  sun.color.setHex(L.sun[0]); sun.intensity = L.sun[1];
  glow.color.setHex(L.glow[0] || 0); glow.position.set(0, L.floor + 1.4, 0);
  cloudMat.color.setHex(L.cloud); clouds.forEach(c => c.visible = id !== 'moon' && id !== 'sky' && id !== 'spikes');
  world.gravity.set(0, L.grav || -9.82, 0);
  (L.isl || [0x6cc24a, 0xf0d29a, 0x6e5f52]).forEach((c, i) => islMats[i].color.setHex(c)); craters.visible = id === 'moon';
  waves.visible = id === 'sea'; waves.position.y = L.floor;
  balloons.visible = id === 'sky'; balloons.children.forEach(c => c.visible = true); foam.visible = id === 'sea' || id === 'ice'; foam.position.y = L.floor + .02;
  knot.visible = id === 'spikes';
  island.position.y = L.piv; islandIn.position.y = -L.piv;
  islandBody.position.set(0, L.piv, 0); islandBody.shapeOffsets[0].set(0, -.5 - L.piv, 0);
  islandBody.updateBoundingRadius(); islandBody.aabbNeedsUpdate = true;
}
function renderMenu() {
  const n = Math.max(12, Math.ceil((save.unlocked + 3) / 4) * 4), nw = LEVELS[WORLDS[(save.unlocked - 1) % WORLDS.length]];
  $('play').innerHTML = `Play<small>Level ${save.unlocked} · ${nw.name}</small>`;
  $('storeLbl').textContent = `Store ${starsToSpend()}`;
  // once level 3 is banked the how-to gives way to the Daily Island and Sky's the Limit
  const open = save.unlocked >= DAILY_FROM, ds = dailyState(), tl = triesLeft(ds), st = (save.streak || {n:0}).n, done7 = st % 7 || (st && ds.banked ? 7 : 0);
  $('how').classList.toggle('hidden', open); $('modes').classList.toggle('hidden', !open);
  $('dailyLbl').textContent = tl > 0 ? `${TWISTS[dailyTwist(ds.day)].name} · ${tl} ${tl === 1 ? 'try' : 'tries'} left` : `Out of tries · best ${(ds.best / 100).toFixed(1)} cm · more?`;
  $('streak').innerHTML = STREAK.map((r, i) => `<i class="${i < done7 ? 'on' : ''}${r === 'gift' ? ' gift' : ''}"></i>`).join('');
  $('streak').setAttribute('aria-label', `Streak: ${done7} of 7 days, day 7 gives a free store piece`);
  const ton = save.unlocked >= TOWER_FROM, ts = towerState();
  $('towerBtn').disabled = !ton;
  $('towerLbl').textContent = ton ? `This week: ${LEVELS[towerWorld(ts.week)].short}${ts.snap ? ` · saved at ${ts.snap.h.toFixed(1)} cm` : ts.wbest ? ` · best ${(ts.wbest / 100).toFixed(1)} cm` : ''}` : 'Bank level 6 to unlock';
  const miss = missingLevel(), left = Array.from({length:save.unlocked - 1}, (_, i) => 3 - bits(lvSave(i + 1).got || 0)).reduce((a, b) => a + b, 0);
  $('findBtn').classList.toggle('hidden', !miss); $('findBtn').textContent = `Find ${left} missing star${left === 1 ? '' : 's'}`;
  $('lvs').innerHTML = Array.from({length:n}, (_, i) => {
    const k = i + 1, w = LEVELS[WORLDS[i % WORLDS.length]], sv = save.lv[k] || {stars:0, beat:0}, locked = k > save.unlocked;
    return `<button class="tile${locked ? ' locked' : ''}" data-n="${k}" style="background:${w.swatch}" ${locked ? 'disabled aria-label="Level ' + k + ' locked"' : 'aria-label="Level ' + k + ', ' + w.short + '"'}>
      <b>${k}</b><small>${w.short}</small><span class="ts">${locked ? 'locked' : '★'.repeat(sv.stars) + '<i>' + '★'.repeat(3 - sv.stars) + '</i>'}${sv.beat === 2 ? ' ×2' : ''}</span></button>`;
  }).join('');
}

// the first beaten level that still has a star to find
function missingLevel() { for (let n = 1; n < save.unlocked; n++) if (bits(lvSave(n).got || 0) < 3) return n; return 0; }
// one piece you don't own yet is half price each day. Today's pick is remembered, so buying it doesn't move the deal
// to another piece: once it's bought there's no deal until tomorrow
const dealKey = () => {
  const own = save.own || [], d = dayNo();
  if (!save.deal || save.deal.day !== d) {
    const left = SILLY_KEYS.filter(k => !own.includes(k));
    save.deal = {day:d, k:left.length ? left[hashN(d * 13 + 5) % left.length] : null}; persist();
  }
  return save.deal.k && !own.includes(save.deal.k) ? save.deal.k : null;
};
const costOf = k => k === dealKey() ? Math.ceil(SILLY[k].cost / 2) : SILLY[k].cost;
function renderStore() {
  const have = starsToSpend(), own = save.own || [], deal = dealKey();
  $('sbal').innerHTML = `You have <b>★ ${have}</b> to spend. Get more by banking stars on any level or the Daily Island. Levels banked over the purple ring pay double.`;
  renderPacks();
  $('shop').innerHTML = [...SILLY_KEYS].sort((a, b) => (b === deal) - (a === deal)).map(k => {
    const it = SILLY[k], got = own.includes(k), c = costOf(k), can = have >= c;
    return `<div class="item${got ? ' own' : ''}${k === deal ? ' deal' : ''}">${k === deal ? '<span class="tag">½ price today</span>' : ''}<img src="${thumbs[k]}" alt=""><b>${it.name}</b><small>${it.joke}</small>${got ? '<span class="owned">Unlocked ✓</span>' : `<button data-k="${k}" ${can ? '' : 'disabled'} aria-label="Unlock ${it.name} for ${c} stars">${k === deal ? `<s>${it.cost}</s> ` : ''}★ ${c}</button>`}</div>`;
  }).join('');
}
function openStore() { renderStore(); $('store').classList.remove('hidden'); track('store_open', {stars:starsToSpend()}); }
function buy(k) {
  const it = SILLY[k];
  const c = it && costOf(k);
  if (!it || (save.own || []).includes(k) || starsToSpend() < c) return;
  save.own = [...(save.own || []), k]; save.spent = (save.spent || 0) + c; save.fresh = k; persist();
  track('store_unlock', {item:k, cost:c, deal:c < it.cost});
  buzz(HapticFeedbackStyle.Success); sfx('buy');
  renderStore(); renderMenu();
  const tt = $('toast'); tt.textContent = `${it.name} unlocked!`; tt.classList.remove('show'); void tt.offsetWidth; tt.classList.add('show');
}
function makePiece(key) {
  const def = DEFS[key], g = new THREE.Group(), b = new CANNON.Body({mass:def.mass, linearDamping:.05, angularDamping:.15, material: def.jelly ? jellyMat : undefined});
  def.make(g, b);
  const p = {key, def, g, b, landed:false, joints:0, jig:0, hitT:null};
  b.addEventListener('collide', e => {
    if (e.body.isHazard) return;
    // the ghost of a floating island isn't there yet: pieces fall straight through it
    if (e.body === floatBody) { if (!F.active) return; p.touchF = true; }
    p.landed = true;
    if (def.jelly) p.jig = Math.min(1, Math.max(p.jig, Math.abs(e.contact.getImpactVelocityAlongNormal()) / 4));
    // everything is sticky: whatever a piece first lands on, it locks to. Lean the island too far for too long and it tips over
    if (p.hitT === null) {
      p.hitT = t;
      // the dropped piece touching down: a squish for jelly, a soft padded whomp for everything else, louder the harder it lands
      if (p === cur && state === 'fall' && !p.hazard) { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); sfx(def.jelly ? 'squish' : 'land', {vol:Math.min(1, .45 + v / 7)}); }
    }
    if (p.hitT === t && !lost()) pending.push([p, e.body]);
    // a moment after landing, a touch that crosses between the two islands may still swap which one it's glued to
    else if (!lost() && F.active && t - p.hitT <= SWAP && (e.body === floatBody || sideOf(p.b) === 'F')) pending.push([p, e.body, true]);
  });
  return p;
}
// the three pieces to choose from, as cards along the bottom
function renderMachine() {
  $('cols').innerHTML = cols.map((col, c) => `<button class="card${c === sel ? ' sel' : ''}" data-c="${c}" aria-label="Choose ${DEFS[col[0]].name}" aria-pressed="${c === sel}"><img src="${thumbs[col[0]]}" alt=""><span>${DEFS[col[0]].name}</span></button>`).join('');
}
function choose(c) {
  if (state !== 'aim') return;
  if (cur) scene.remove(cur.g);
  sel = c; cur = makePiece(cols[c][0]); scene.add(cur.g); rotY = 0; lock = .15;
  renderMachine();
}
function next() { state = 'aim'; cur = null; $('vend').classList.remove('busy'); choose(sel); }
function drop() {
  if (state !== 'aim' || lock > 0 || !cur) return;
  const {g, b} = cur;
  b.position.set(g.position.x, g.position.y, g.position.z);
  b.quaternion.set(g.quaternion.x, g.quaternion.y, g.quaternion.z, g.quaternion.w);
  world.addBody(b); pieces.push(cur); pieceOf.set(b, cur);
  cols[sel].shift(); cols[sel].push(pick());
  state = 'fall'; fallT = 0; calm = 0; ftue(1, 'first_drop');
  ring.visible = line.visible = false;
  $('hint').style.opacity = 0;
  $('vend').classList.add('busy'); renderMachine();
  sfx('drop');
}
// a piece belongs to the island it's sitting on: one resting on the floating island's top glues to that, anything else to
// the main tower. A joint joining the main island's tower to the floating island's is never made: the two supports move
// differently (each rocks on its own pivot) and a joint between them would fight. A piece touching both still rests on both,
// it's only glued to one. Contacts come one physics step at a time, so for a moment after landing a piece that turns out
// to sit on the other island can still swap its glue over (as long as nothing has been glued onto it yet)
const onFloatTop = p => { if (!F.active) return false; const l = floatBody.quaternion.conjugate().vmult(p.b.position.vsub(floatBody.position)); return l.y > FP && Math.hypot(l.x, l.z) < FR + .2; };
const SWAP = .25;
const ownGlue = p => glues.every(g => (g.bodyA !== p.b && g.bodyB !== p.b) || (p.own || []).includes(g));
function unstick(p) {
  for (const g of p.own || []) {
    world.removeConstraint(g); const o = g.bodyA === p.b ? g.bodyB : g.bodyA, op = pieceOf.get(o); if (op) op.joints--;
    pairs.delete(Math.min(p.b.id, o.id) + ':' + Math.max(p.b.id, o.id));
  }
  glues = glues.filter(g => !(p.own || []).includes(g)); p.own = []; p.joints = 0; glueChanged();
  if (p.nf) { p.nf = false; p.b.collisionFilterGroup = 1; }
}
function stick() {
  if (pending.length > 1) { const pri = ([p, o]) => { const so = sideOf(o); return so === 'F' ? (onFloatTop(p) ? 0 : 2) : so === 'M' ? (onFloatTop(p) ? 1.5 : 1) : 1.2; }; pending.sort((a, b) => pri(a) - pri(b)); }
  for (const [p, o, late] of pending) {
    if (p.dead) continue;
    const key = Math.min(p.b.id, o.id) + ':' + Math.max(p.b.id, o.id);
    if (pairs.has(key)) continue;
    const sp = sideOf(p.b), so = sideOf(o);
    if (sp && so && sp !== so) {
      if (so !== (onFloatTop(p) ? 'F' : 'M') || t - p.hitT > SWAP || !ownGlue(p)) continue;
      unstick(p);
    } else if (late) continue;
    if (p.joints >= 4) continue;
    pairs.add(key);
    const op = pieceOf.get(o), lc = stiffen(new CANNON.LockConstraint(p.b, o, {maxForce:L.glue || 50000, collideConnected:false}), contactOf(p.b, o));
    world.addConstraint(lc); glues.push(lc); glueChanged(); p.joints++; if (op) op.joints++; (p.own = p.own || []).push(lc);
    if (!p.stuck && p === cur && state === 'fall') { p.stuck = true; setTimeout(() => sfx('stick'), 70); }
  }
  pending.length = 0;
  if (import.meta.env.DEV) { const t0 = performance.now(); glueTouching(); glueMs += performance.now() - t0; glueN++; } else glueTouching();
  // a main-tower piece that has bumped into the floating island goes through it from now on
  if (F.active && !fTipped) for (const p of pieces) if (p.touchF && !p.nf && !p.dead && sideOf(p.b) === 'M' && !(t - p.hitT <= SWAP && onFloatTop(p))) noFloat(p);
}
// always sticky: two things that come into contact at any time (settled pieces, one tower leaning into another, the tower and
// the floating island once it's solid or has fallen on) lock together, once per pair. A dropped piece's first touch still
// decides what it's glued to (see the collide listener); this only joins pieces that have been down for STICKY_GRACE seconds.
// Each piece takes at most MAX_JOINTS locks (the solver stays stable and quick); the two islands take any number. Nothing new
// sticks once the main island has tipped or the round is over. Two pieces held by different islands don't lock while the
// floating island still rocks on its own (two see-saws chained together would fight); once it has fallen, they do. Nor do
// two things passing each other faster than STICKY_FAST
const STICKY_GRACE = .4, MAX_JOINTS = 4, STICKY_FAST = 3;
let glueMs = 0, glueN = 0;
function glueable(b) {
  if (b === islandBody) return true;
  if (b === floatBody) return F.active && !fGone;
  const p = pieceOf.get(b);
  return !!p && !p.dead && !p.hazard && p.landed && p.hitT !== null && t - p.hitT > STICKY_GRACE && !p.fall && p.drift === undefined && p.joints < MAX_JOINTS && !!p.b.world;
}
function glueTouching() {
  if (tipped || (state !== 'aim' && state !== 'fall')) return;
  for (const c of world.contacts) {
    const A = c.bi, B = c.bj;
    if (A.type !== CANNON.Body.DYNAMIC && B.type !== CANNON.Body.DYNAMIC) continue;
    if (!glueable(A) || !glueable(B)) continue;
    const key = Math.min(A.id, B.id) + ':' + Math.max(A.id, B.id);
    if (pairs.has(key)) continue;
    const sa = sideOf(A), sb = sideOf(B), cross = sa && sb && sa !== sb;
    // pieces knocking past each other fast (a tower coming down) don't grab on; the floating island landing does
    if (!(cross && fFree) && A.velocity.distanceTo(B.velocity) > STICKY_FAST) continue;
    if (cross) {
      if (!fFree) continue;
      // the fallen floating island (or something glued to it) hits the main island or the tower: a heavy whomp, and it sticks
      if (!fLanded) floatLanded();
    }
    const pa = pieceOf.get(A), pb = pieceOf.get(B);
    pairs.add(key);
    const lc = stiffen(new CANNON.LockConstraint(A, B, {maxForce:L.glue || 50000, collideConnected:false}), contactOf(A, B));
    world.addConstraint(lc); glues.push(lc); glueChanged(); if (pa) pa.joints++; if (pb) pb.joints++;
  }
}
function floatLanded() {
  fLanded = true; ftT = 0;
  shake = Math.min(1, shake + .45); buzz(HapticFeedbackStyle.Heavy);
  sfx('land', {vol:1, force:true}); sfx('crash', {vol:.45});
}
function unglue(b) { glues = glues.filter(g => { if (g.bodyA === b || g.bodyB === b) { world.removeConstraint(g); return false; } return true; }); glueChanged(); }
// ---------- tower snapshots: what's standing, in the island's own frame, and which pieces are glued to what ----------
const r3 = v => Math.round(v * 1000) / 1000;
function takeSnap() {
  const live = pieces.filter(p => !p.dead && !p.hazard && p.landed && p.b.world && !p.fall && p.drift === undefined);
  const iq = new THREE.Quaternion(islandBody.quaternion.x, islandBody.quaternion.y, islandBody.quaternion.z, islandBody.quaternion.w).invert(), ip = islandBody.position;
  // -1 is the main island, -2 the floating one
  const idx = new Map(live.map((p, i) => [p.b, i])); idx.set(islandBody, -1); if (F.active && !fGone) idx.set(floatBody, -2);
  const fb = floatBody, fq = new THREE.Quaternion(fb.quaternion.x, fb.quaternion.y, fb.quaternion.z, fb.quaternion.w), fiq = fq.clone().invert();
  const ps = live.map(p => {
    // pieces held by the floating island are kept in its frame (it rocks on its own), the rest in the main island's
    if (floatOnly(p)) {
      const v = new THREE.Vector3(p.b.position.x - fb.position.x, p.b.position.y - fb.position.y, p.b.position.z - fb.position.z).applyQuaternion(fiq);
      const q = fiq.clone().multiply(new THREE.Quaternion(p.b.quaternion.x, p.b.quaternion.y, p.b.quaternion.z, p.b.quaternion.w)).normalize();
      return {k:p.key, f:1, p:[r3(v.x), r3(v.y), r3(v.z)], q:[r3(q.x), r3(q.y), r3(q.z), r3(q.w)]};
    }
    const v = new THREE.Vector3(p.b.position.x - ip.x, p.b.position.y - ip.y, p.b.position.z - ip.z).applyQuaternion(iq);
    const q = iq.clone().multiply(new THREE.Quaternion(p.b.quaternion.x, p.b.quaternion.y, p.b.quaternion.z, p.b.quaternion.w)).normalize();
    return {k:p.key, p:[r3(v.x), r3(v.y), r3(v.z)], q:[r3(q.x), r3(q.y), r3(q.z), r3(q.w)], ...(p.nf ? {nf:1} : {})};
  });
  const glue = glues.filter(g => idx.has(g.bodyA) && idx.has(g.bodyB)).map(g => [idx.get(g.bodyA), idx.get(g.bodyB)]);
  return {pieces:ps, glue, h:Math.round(top * 100) / 100, got:runGot, cnt:starCount, maxTop:Math.round(maxTop * 100) / 100, madePar, madeEx, starsGot:stars.filter(s => s.got).map(s => s.i), world:lvId, float:F.active,
    // the floating island's tilt and spin, so it comes back leaning the way it was; once it has fallen onto the main island
    // (ff), where it lies, in the main island's frame like a tower piece; fg: it fell away and is gone
    ...(F.active && !fGone ? (fLanded ? (() => {
      const v = new THREE.Vector3(fb.position.x - ip.x, fb.position.y - ip.y, fb.position.z - ip.z).applyQuaternion(iq), q = iq.clone().multiply(fq).normalize();
      return {ff:1, fp:[r3(v.x), r3(v.y), r3(v.z)], fq:[r3(q.x), r3(q.y), r3(q.z), r3(q.w)]};
    })() : {fq:[r3(fq.x), r3(fq.y), r3(fq.z), r3(fq.w)], fw:[r3(fwx), r3(fwz)]}) : {}), ...(F.active && fGone ? {fg:1} : {})};
}
// pieces that were renamed: a saved tower that still has the old name builds the piece that took its place
const KEY_ALIAS = {basalt:'coalbag', anvil:'burger', lavarock:'tomato', pillar:'ketchup', cauldron:'saucejar', girder:'kebab', deadtree:'corn', brazier:'hotdog', janvil:'jburger', jpillar:'jketchup', jgirder:'jkebab'};
// rebuild a snapshot on a level island: same pieces, same places, same glue
function restoreSnap(s) {
  clearAll();
  madePar = !!s.madePar; madeEx = !!s.madeEx; runGot = s.got || 0; starCount = s.cnt || 0; maxTop = s.maxTop || 0; showStars();
  $('bar').classList.toggle('made', madePar); $('bar').classList.toggle('ex', madeEx);
  for (const st of stars) if ((s.starsGot || []).includes(st.i)) { st.got = true; st.g.visible = false; }
  if (s.fg && F.on) setFloat(null);
  else if (s.float && F.on) {
    activateFloat(true);
    if (s.ff) {
      // it had fallen onto the main island: free again, lying where it was on the tower
      fTipped = fLanded = true; fTipW = 0; floatDynamic(); floatBody.angularVelocity.set(0, 0, 0);
      const ib = islandBody, lp = ib.quaternion.vmult(V(...s.fp));
      floatBody.position.set(ib.position.x + lp.x, ib.position.y + lp.y, ib.position.z + lp.z); floatBody.quaternion.copy(ib.quaternion.mult(new CANNON.Quaternion(...s.fq))); floatBody.quaternion.normalize(); floatBody.aabbNeedsUpdate = true;
      floatG.position.copy(floatBody.position);
    } else if (s.fq) { floatBody.quaternion.set(...s.fq); floatBody.quaternion.normalize(); [fwx, fwz] = s.fw || [0, 0]; floatBody.angularVelocity.set(fwx, 0, fwz); floatBody.aabbNeedsUpdate = true; }
  }
  const ip = islandBody.position, fb = floatBody, made = [];
  for (const r of s.pieces) {
    const k = DEFS[r.k] ? r.k : KEY_ALIAS[r.k];
    if (!DEFS[k]) { made.push(null); continue; }
    const p = makePiece(k);
    if (r.f) {
      // in the floating island's frame (w: an older save, kept where it was in the world)
      const lp = fb.quaternion.vmult(V(...r.p)), lq = fb.quaternion.mult(new CANNON.Quaternion(...r.q));
      p.b.position.set(fb.position.x + lp.x, fb.position.y + lp.y, fb.position.z + lp.z); p.b.quaternion.copy(lq); p.b.quaternion.normalize();
    } else { if (r.w) p.b.position.set(...r.p); else p.b.position.set(ip.x + r.p[0], ip.y + r.p[1], ip.z + r.p[2]); p.b.quaternion.set(...r.q); }
    if (r.nf) noFloat(p);
    p.g.position.copy(p.b.position); p.g.quaternion.set(p.b.quaternion.x, p.b.quaternion.y, p.b.quaternion.z, p.b.quaternion.w); p.landed = true; p.hitT = -1;
    world.addBody(p.b); scene.add(p.g); pieces.push(p); pieceOf.set(p.b, p); made.push(p);
  }
  const bodyOf = i => i === -2 ? (F.active ? floatBody : null) : i < 0 ? islandBody : made[i] && made[i].b;
  for (const [a, b] of s.glue) {
    const A = bodyOf(a), B = bodyOf(b); if (!A || !B) continue;
    const key = Math.min(A.id, B.id) + ':' + Math.max(A.id, B.id); if (pairs.has(key)) continue; pairs.add(key);
    const lc = stiffen(new CANNON.LockConstraint(A, B, {maxForce:L.glue || 50000, collideConnected:false}), contactOf(A, B)); world.addConstraint(lc); glues.push(lc);
    if (a >= 0) made[a].joints++; if (b >= 0) made[b].joints++;
  }
  glueChanged();
  // a restored tower poking into a solid floating island goes through it, as it did before
  if (F.active && !fTipped) clearFloatOverlaps();
  if (mode === 'tower') { towerStarsTo(Math.max(s.h, maxTop) + 6); wpY = (Math.floor(s.h / WP) + 1) * WP; }
  top = s.h;
}
// back to building after a restore: the playing screen, a fresh hover piece and the same cards
function resumePlay() {
  ['over', 'board', 'store', 'tpick'].forEach(id => $(id).classList.add('hidden'));
  ['hud', 'hint', 'rot', 'vend', 'map', 'menuBtn'].forEach(id => $(id).classList.remove('hidden'));
  if (mode === 'tower') parR.ring.visible = parR.label.visible = exR.ring.visible = exR.label.visible = false;
  $('vend').classList.remove('busy'); $('hint').style.opacity = 1; bankLbl = ''; calmT = 0;
  state = 'aim'; cur = null; choose(sel); updateHud(); resize();
  crashed = false; creakT = -9; crowdStop(); sndUi();
}
function clearAll() {
  for (const g of glues) world.removeConstraint(g); glues = []; glueChanged(); wx = wz = 0; pending = []; pairs.clear(); pieceOf.clear();
  $('map').className = 'map';
  for (const p of pieces) { if (p.b.world) world.removeBody(p.b); p.g.removeFromParent(); }
  if (cur && !pieces.includes(cur)) scene.remove(cur.g);
  for (const b of blobs) scene.remove(b.m); for (const s of splats) scene.remove(s);
  blobs = []; splats = [];
  parR.ring.visible = parR.label.visible = exR.ring.visible = exR.label.visible = true;
  pieces = []; cur = null; top = maxTop = 0; madePar = madeEx = false; parHold = exHold = 0; parWarned = false; wpHold = 0; wpY = WP; ringKey = ''; clearHazards(); tipT = 0; tipped = false; placeStars(); drawRings(); $('bar').classList.remove('made', 'ex'); aimZ = 0; aimX = lvId === 'spikes' ? 1.3 : 0;
  islandBody.quaternion.set(0, 0, 0, 1); islandBody.angularVelocity.set(0, 0, 0); island.quaternion.set(0, 0, 0, 1);
  islandBody.position.set(0, L.piv, 0); islandBody.velocity.set(0, 0, 0); island.position.set(0, L.piv, 0); swing.x = swing.z = swing.vx = swing.vz = 0;
  $('heat').style.opacity = 0;
}
function start(n = level) {
  mode = 'level'; twist = null; seedN = n;
  level = n; EX = levelEx(n); setLevel(WORLDS[(n - 1) % WORLDS.length]); ghostMask = lvSave(n).got || 0;
  begin();
  track('level_start', {level:n, world:WORLDS[(n - 1) % WORLDS.length]}); if (n === 2) ftue(3, 'level2_started');
  $('lvn').textContent = `Level ${n} · ${L.short}`; $('best').textContent = lvSave(n).best.toFixed(1); $('exv').textContent = EX.toFixed(1);
  // the first time each world's hazard shows up, say what's coming
  if (n === FLOAT_FROM) say('Reach the yellow ring to make the floating island solid');
  if (n >= HZ_FROM && n < HZ_FROM + WORLDS.length && HZ[lvId]) say({spark:'Watch out: sparks!', meteor:'Watch out: meteors!', whale:'Watch out: a whale!'}[HZ[lvId]]);
}
// today's island: the same world, twist and stars for everyone, three tries a day, scored on the height you bank
function startDaily() {
  const ds = dailyState(); if (triesLeft(ds) <= 0) { openMore(); return; }
  ds.tries++; persist();
  mode = 'daily'; twist = dailyTwist(ds.day); seedN = 100000 + ds.day;
  level = 7; EX = levelEx(7); setLevel(dailyWorld(ds.day)); ghostMask = 0;
  if (twist === 'floaty') world.gravity.y *= .5;
  begin();
  track('daily_start', {day:ds.day, try:ds.tries, world:lvId, twist});
  $('lvn').textContent = `Daily · ${TWISTS[twist].name}`; $('best').textContent = (ds.best / 100).toFixed(1); $('exv').textContent = EX.toFixed(1);
  say(`${TWISTS[twist].name}: ${TWISTS[twist].blurb}`);
}
// Sky's the Limit: this week's world, no rings and no stars. Build as high as you dare and bank it; the hazards grow as the tower does
// dev: __ist.perf.tower(n, world) forces Sky's the Limit onto one world
let DEVTW = null, PERF = null;
function startTower(cont) {
  const ts = towerState(), saved = ts.snap && ts.snap.pieces && ts.snap.pieces.length;
  // a saved tower from this week: carry on building it, or clear it and start again
  if (cont === undefined && saved) {
    $('tsub').textContent = `You have a tower saved at ${ts.snap.h.toFixed(1)} cm on this week's ${LEVELS[towerWorld(ts.week)].name}. Starting over clears it.`;
    $('tcont').textContent = `Continue at ${ts.snap.h.toFixed(1)} cm`;
    $('tpick').classList.remove('hidden'); return;
  }
  $('tpick').classList.add('hidden');
  if (cont === false && ts.snap) { ts.snap = null; persist(); track('tower_restart'); }
  mode = 'tower'; twist = null; seedN = 1; level = 7; EX = Math.max(8, Math.ceil(ts.best / 100) + 1); setLevel((import.meta.env.DEV && DEVTW) || towerWorld(ts.week)); ghostMask = 0;
  begin();
  if (cont && saved) { restoreSnap(ts.snap); snap = ts.snap; banked = true; bankTop = ts.snap.h; resumePlay(); }
  else towerStarsTo(6);
  track('tower_start', {week:ts.week, world:lvId, continued:!!(cont && saved), height:cont && saved ? ts.snap.h : 0});
  $('lvn').textContent = `Sky's the Limit · ${L.short}`;
  $('m2x').textContent = `best this week ${(ts.wbest / 100).toFixed(1)} · ever ${(ts.best / 100).toFixed(1)} cm`;
  say(cont && saved ? `Back at ${ts.snap.h.toFixed(1)} cm. Keep building!` : 'Hold a blue ring to save your tower. Stars every 3 cm!');
}
// what every round shares: a clean island, fresh cards and the playing screen
function begin() {
  $('social').classList.add('hidden'); clearAll(); roundT = t; introT = 0; lastRank = null; bankLbl = ''; sessRounds++;
  banked = false; snap = null; paid = 0; roundFirst = false; roundSent = 0; roundMsgs = []; roundRec = {}; bankTop = 0; stars0 = starsToSpend();
  if (mode === 'tower') parR.ring.visible = parR.label.visible = exR.ring.visible = exR.label.visible = false;
  cols = [0, 1, 2].map(() => Array.from({length:2}, pick)); cols[0][0] = firstKey(); sel = 0;
  // something just bought from the store is waiting in the middle card
  if (save.fresh && SILLY[save.fresh]) { cols[1][0] = jellyNow() ? 'j' + save.fresh : save.fresh; save.fresh = null; persist(); }
  ['start', 'over', 'board', 'done', 'finish', 'store', 'home', 'tpick'].forEach(id => $(id).classList.add('hidden'));
  ['hud', 'hint', 'rot', 'vend', 'map', 'menuBtn'].forEach(id => $(id).classList.remove('hidden'));
  $('hud').classList.toggle('tower', mode === 'tower');
  $('done').textContent = 'Bank it ✓';
  $('vend').classList.remove('busy');
  $('hint').style.opacity = 1;
  resize(); state = 'aim'; choose(0); updateHud();
  SND.music('game'); sndUi(); crashed = false; creakT = -9; crowdStop();
}
// ---------- sound hooks shared by the round: one crash per fall, a creak at most every few seconds ----------
let crashed = false, creakT = -9, muteTouched = false;
// the fall also gets the crowd's 'ohhh nooo' (as recorded): the "oh?"s stop at once and they groan along with the crash
const crashSnd = () => { if (crashed) return; crashed = true; crowdStop(); sfx('crash'); setTimeout(() => sfx('ohno', {force:true}), 250); };
// the crowd watching: it starts asking "oh?" when the tower leans into the warning zone (the map's island dot turns red at
// 70% of the tilt limit), more often, louder and more alarmed the closer it gets to tipping. It settles below 55% (so it doesn't
// flicker on and off right at the line), and stays on for at least a moment once started
let crowdOn = false, crowdT = 0, crowdHush = 0;
const CROWD_IN = .7, CROWD_OUT = .55;
// dev: __ist.leanStub = 0..1 makes the crowd hear that lean whatever the island is really doing (null: back to the real one)
let LEANSTUB = null;
function crowdStop() { crowdOn = false; crowdT = 0; crowdHush = 0; SND.crowd(0, true); }
function crowdStep(lean, tipK, dt) {
  const live = !lost() && (state === 'aim' || state === 'fall');
  // just after a bank they hold their breath for a moment (the bank's own chime gets the stage)
  if (crowdHush > 0) crowdHush -= dt;
  if (!live || crowdHush > 0) { crowdOn = false; SND.crowd(0); return; }
  crowdT += dt;
  if (!crowdOn && lean >= CROWD_IN) { crowdOn = true; crowdT = 0; }
  else if (crowdOn && lean < CROWD_OUT && crowdT > .8) { crowdOn = false; if (tipT <= 0 && ftT <= 0) setTimeout(() => { if (!crowdOn && state !== 'over' && state !== 'menu') sfx('phew'); }, 150); }
  // how worked up: from mild at the warning line to alarmed at the limit, and right over the top once it's sitting on the limit
  const x = crowdOn ? Math.min(1, Math.max(.05, (lean - CROWD_OUT) / (.95 - CROWD_OUT)) * .8 + tipK * .45) : 0;
  SND.crowd(x);
}
// the speaker button: top-right on the home screen, under the map in a round, hidden on the loading screen
function sndUi() {
  const b = $('snd'), m = !!save.mute, inRound = state !== 'menu';
  b.classList.remove('hidden'); b.classList.toggle('lv', inRound); b.classList.toggle('off', m);
  b.setAttribute('aria-pressed', String(m)); b.setAttribute('aria-label', m ? 'Sound off. Turn sound on' : 'Sound on. Turn sound off');
}
$('snd').addEventListener('click', () => {
  save.mute = !save.mute; muteTouched = true; SND.setMuted(save.mute); persist(); sndUi();
  track('sound_toggle', {on:!save.mute});
  if (!save.mute) setTimeout(() => sfx('tap'), 120);
});
// every other button gives a soft pop when pressed
document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && b.id !== 'snd' && !b.disabled) sfx('tap'); });
function say(txt) { const tt = $('toast'); tt.textContent = txt; tt.classList.remove('show'); void tt.offsetWidth; tt.classList.add('show'); }
// home: the next level's island turns slowly behind a quick how-to and the big Play button
function menu() {
  state = 'menu'; mode = 'level'; twist = null; ghostMask = 0; setLevel(WORLDS[(save.unlocked - 1) % WORLDS.length]); level = seedN = save.unlocked; EX = levelEx(level); clearAll(); renderMenu();
  ['over', 'hud', 'hint', 'rot', 'vend', 'map', 'menuBtn', 'done', 'board', 'store', 'start', 'social', 'more', 'finish', 'tpick'].forEach(id => $(id).classList.add('hidden'));
  parR.ring.visible = parR.label.visible = exR.ring.visible = exR.label.visible = false;
  $('home').classList.remove('hidden'); resize();
  SND.music('home'); sndUi(); crowdStop();
}
const showLevels = () => { renderMenu(); $('start').classList.remove('hidden'); };
// the round ends when a piece is lost, or when the player banks a beaten level with Finish
function gameOver(finished = false) {
  state = 'over'; ring.visible = line.visible = false; crowdStop();
  if (cur && !pieces.includes(cur)) { scene.remove(cur.g); cur = null; }
  ['hint', 'rot', 'done', 'finish', 'menuBtn'].forEach(id => $(id).classList.add('hidden'));
  $('vend').classList.add('busy');
  // fell after a bank: the bank is safe, so offer to carry on from it
  if (!finished && snap) { fell(); crashSnd(); return; }
  setDock(false);
  if (mode === 'daily') dailyOver(finished);
  else if (mode === 'tower') towerOver(finished);
  else levelOver(finished);
  // a banked round gets a little fanfare; a new best a cha-ching when the results come up
  const won = finished && (mode === 'tower' ? bankTop > 0 : madePar), best = roundRec.best || roundRec.ever || roundRec.wk || roundRec.lvBest;
  if (won) setTimeout(() => { if (state === 'over') sfx('win'); }, 350);
  else crashSnd();
  // the new-best cha-ching only for a banked round (a lost round's 'best' still came down)
  if (best && won) setTimeout(() => { if (state === 'over') sfx('buy', {vol:.8}); }, 1900);
  // a lost round leaves in some silly way first; the results come up once it's gone
  if (!finished) setTimeout(() => { if (state === 'over') mapExit(); }, 500);
  setTimeout(() => { if (state === 'over') $('over').classList.remove('hidden'); }, finished ? 600 : 2400);
}
// the results dock either ends the round, or (after a fall with a bank behind it) offers Continue / I'm done
function setDock(fellMode) {
  ['resume', 'finish2'].forEach(id => $(id).classList.toggle('hidden', !fellMode));
  ['again', 'levels', 'storeBtn2', 'boardBtn2'].forEach(id => $(id).classList.toggle('hidden', fellMode));
  if (fellMode) $('nextlv').classList.add('hidden');
}
function fell() {
  track('fell_after_bank', {mode, level, height:snap.h});
  setTimeout(() => { if (state === 'over') mapExit(); }, 500);
  const h = snap.h.toFixed(1);
  $('otitle').textContent = L.over; $('final').textContent = maxTop.toFixed(1);
  $('osub').textContent = mode === 'tower' ? `Your tower is saved at ${h} cm. Build on from there, or call it done.` : `Your bank at ${h} cm is safe. Build on from there, or call it done.`;
  $('resume').textContent = `Continue from ${h} cm`;
  setDock(true);
  setTimeout(() => { if (state === 'over') $('over').classList.remove('hidden'); }, 2400);
}
// everything a bank locks in: the level beaten and its stars, today's score and streak, or the tower's height on the boards.
// Safe to call again: it only ever adds what's new
function secure() {
  const score = Math.round(bankTop * 100);
  if (mode === 'level') {
    const sv = lvSave(level); sv.beat = Math.max(sv.beat, madeEx ? 2 : 1); sv.got = (sv.got || 0) | runGot; sv.stars = bits(sv.got);
    save.unlocked = Math.max(save.unlocked, level + 1); if (bankTop > sv.best) sv.best = Math.round(bankTop * 10) / 10;
  } else if (mode === 'daily') {
    const ds = dailyState();
    if (!ds.banked) {
      ds.banked = true; roundFirst = true;
      const st = save.streak || {n:0, last:-1}, r = STREAK[st.n % 7]; save.streak = {n:st.n + 1, last:ds.day};
      if (r === 'gift') {
        const pool = SILLY_KEYS.filter(k => !(save.own || []).includes(k));
        if (pool.length) { const k = pool[hashN(ds.day) % pool.length]; save.own = [...(save.own || []), k]; save.fresh = k; roundMsgs.push(`Day 7 gift: a free ${SILLY[k].name}!`); }
        else { save.bonus = (save.bonus || 0) + 8; roundMsgs.push('Day 7 gift: ★ +8'); }
      } else { save.bonus = (save.bonus || 0) + r; roundMsgs.push(`Streak day ${st.n % 7 + 1}: ★ +${r}`); }
      ftue(4, 'daily_banked');
    }
    // the stars grabbed pay on the day's first banked round only, doubled over the purple ring
    if (roundFirst) { const want = bits(runGot) * (madeEx ? 2 : 1); if (want > paid) { save.bonus = (save.bonus || 0) + want - paid; paid = want; } }
    if (score > ds.best) { ds.best = score; roundRec.best = true; }
    if (score > roundSent) { roundSent = score; queueBoard('daily', score); }
  } else {
    const ts = towerState();
    if (score > ts.best) roundRec.ever = true; if (score > ts.wbest) roundRec.wk = true;
    ts.wbest = Math.max(ts.wbest, score); ts.best = Math.max(ts.best, score);
    if (score > roundSent) { roundSent = score; queueBoard('week', score); queueBoard('ever', score); }
    $('m2x').textContent = `best this week ${(ts.wbest / 100).toFixed(1)} · ever ${(ts.best / 100).toFixed(1)} cm`;
  }
  persist();
}
function bankNow() {
  bankTop = Math.max(bankTop, top); banked = true; snap = takeSnap(); secure(); bankLbl = '';
  track('bank', {mode, level, height:Math.round(bankTop * 10) / 10, stars:starCount});
  buzz(HapticFeedbackStyle.Success); sfx('bank'); crowdStop(); crowdHush = 1.5;
  say(mode === 'level' ? 'Banked! Go for ×2, or tap I\'m done' : `Banked ${bankTop.toFixed(1)} cm! Keep climbing, or tap I'm done`);
}
// Sky's the Limit save point: held above a blue ring, the tower is kept for next time and the height is banked
function saveWaypoint() {
  const ts = towerState(), s = takeSnap(); ts.snap = s; snap = s; banked = true; bankTop = Math.max(bankTop, s.h); secure();
  track('tower_savepoint', {height:wpY, pieces:s.pieces.length});
  say(`Save point! Your tower is saved at ${wpY} cm`); buzz(HapticFeedbackStyle.Success); sfx('save');
  wpY += WP; wpHold = 0; bankLbl = '';
}
function levelOver(finished) {
  // nothing from this round counts until it's banked: a fall before that loses the level and the stars grabbed
  const sv = lvSave(level), n = pieces.filter(p => !p.dead).length, isBest = maxTop > sv.best + 1e-6, banked = finished && madePar;
  const lostStars = bits(runGot);
  if (banked) secure();
  if (isBest) { sv.best = Math.round(maxTop * 10) / 10; if (maxTop > .5) roundRec.lvBest = true; }
  persist();
  track('level_end', {level, world:lvId, result:banked ? 'banked' : 'lost', beaten:banked, reached_par:madePar, exceptional:banked && madeEx, height:Math.round((banked ? bankTop : maxTop) * 10) / 10, stars:starCount, pieces:n, seconds:Math.round(t - roundT)});
  if (banked && level === 1) { ftue(2, 'level1_beaten'); if (!save.asked) setTimeout(askSocial, 1600); }
  $('best').textContent = sv.best.toFixed(1);
  $('otitle').textContent = banked ? (madeEx ? 'Exceptional!' : 'Level done!') : madePar ? 'Lost it all!' : L.over;
  $('final').textContent = (banked ? bankTop : maxTop).toFixed(1);
  const gain = starsToSpend() - stars0;
  $('osub').textContent = banked
    ? (gain ? `★ +${gain}${madeEx ? ' (double stars!)' : ''}` : 'Level banked') + (madeEx ? ` · over the ${EX.toFixed(1)} cm ring` : ` · hold the ${EX.toFixed(1)} cm ring for double stars`) + ` · ★ ${starsToSpend()} to spend`
    : (madePar ? `It fell before you banked it${lostStars ? `, and took ★ ${lostStars} with it` : ''}` : `${(par - maxTop).toFixed(1)} cm short of par`) + (isBest ? ' · new best!' : ` · best ${sv.best.toFixed(1)} cm`);
  $('nextlv').classList.toggle('hidden', save.unlocked <= level); $('nextlv').textContent = `Level ${level + 1}`;
  $('again').classList.toggle('ghost', save.unlocked > level); $('again').classList.remove('hidden'); $('again').textContent = 'Try again'; $('levels').textContent = 'Levels';
}
// Daily Island results. The first bank of the day pays the streak reward and the stars grabbed (double over the purple ring)
function dailyOver(finished) {
  const ds = dailyState(), banked = finished && madePar;
  if (banked) secure();
  const score = Math.round(bankTop * 100), left = triesLeft(ds), msg = banked ? [...roundMsgs] : [];
  if (banked) {
    if (paid) msg.push(`stars grabbed ★ +${paid}${madeEx ? ' (double!)' : ''}`);
    if (!roundFirst) msg.push(roundRec.best ? 'A new best for today!' : `Best today ${(ds.best / 100).toFixed(2)} cm`);
  } else msg.push(madePar ? 'It fell before you banked it' : `${(par - maxTop).toFixed(1)} cm short of par`);
  msg.push(left > 0 ? `${left} ${left === 1 ? 'try' : 'tries'} left today` : 'Out of tries: new island tomorrow!');
  persist();
  track('daily_end', {day:ds.day, try:ds.tries, result:banked ? 'banked' : 'lost', reached_par:madePar, height:banked ? score : Math.round(maxTop * 100), world:lvId, twist, streak:(save.streak || {n:0}).n, pieces:pieces.length, seconds:Math.round(t - roundT)});
  $('otitle').textContent = banked ? 'Banked!' : madePar ? 'Lost it all!' : L.over;
  $('final').textContent = (banked ? bankTop : maxTop).toFixed(2);
  $('osub').textContent = msg.join(' · ');
  $('nextlv').classList.add('hidden'); $('again').classList.remove('hidden', 'ghost'); $('again').textContent = left > 0 ? 'Try again' : 'More tries'; $('levels').textContent = 'Home';
}
// Sky's the Limit results: the banked height goes on this week's board and the all-time one
function towerOver(finished) {
  const ts = towerState(), done = finished && bankTop > 0, score = Math.round(bankTop * 100), msg = [];
  if (done) {
    secure();
    msg.push(roundRec.ever ? 'Your tallest ever!' : roundRec.wk ? 'Your best this week!' : `Best this week ${(ts.wbest / 100).toFixed(2)} cm`);
    if (ts.snap) msg.push(`tower saved at ${ts.snap.h.toFixed(1)} cm`);
  } else msg.push(`It fell before you banked it · best this week ${(ts.wbest / 100).toFixed(2)} cm`);
  persist();
  track('tower_end', {week:ts.week, result:done ? 'banked' : 'lost', height:done ? score : Math.round(maxTop * 100), world:lvId, pieces:pieces.length, seconds:Math.round(t - roundT)});
  $('otitle').textContent = done ? 'Banked!' : 'It fell!';
  $('final').textContent = (done ? bankTop : maxTop).toFixed(2);
  $('osub').textContent = msg.join(' · ');
  $('nextlv').classList.add('hidden'); $('again').classList.remove('hidden', 'ghost'); $('again').textContent = ts.snap ? 'Keep building' : 'Build again'; $('levels').textContent = 'Home';
}
// ---------- leaderboards: today's Daily Island, and the tallest banked towers this week and ever ----------
// scores are centimetres. RUN keeps daily and weekly boards itself; F12's shared board keeps one list per name, so each day and week gets its own name there
const BOARDS = {
  daily: {mode:'daily', period:'daily', title:'Daily Island', none:'Bank today\'s Daily Island to get on this board.', f12:() => 'daily-' + dayNo()},
  week: {mode:'tower', period:'weekly', title:'Tallest this week', none:'Bank a tower in Sky\'s the Limit to get on this board.', f12:() => 'tower-w' + weekNo()},
  ever: {mode:'tower', period:'alltime', title:'Tallest ever', none:'Bank a tower in Sky\'s the Limit to get on this board.', f12:() => 'tower'},
};
const boardArgs = k => F12 ? {mode:BOARDS[k].f12()} : {mode:BOARDS[k].mode, period:BOARDS[k].period};
const fmtH = sc => `${(sc / 100).toFixed(2)} cm`;
// submissions go one at a time, a few seconds apart (the board turns away rapid repeats), and a turned-away one is tried again
let boardQ = [], boardBusy = false;
function queueBoard(k, score) { if (score > 0) { boardQ.push({k, score, args:boardArgs(k), tries:0, dur:Math.max(1, Math.min(7000, Math.round(t - roundT)))}); pumpBoard(); } }
function pumpBoard() {
  if (boardBusy || !boardQ.length) return;
  boardBusy = true; const q = boardQ[0];
  const done = ok => { if (ok || ++q.tries >= 3) boardQ.shift(); setTimeout(() => { boardBusy = false; pumpBoard(); }, 4000); };
  try {
    RundotGameAPI.leaderboard.submitScore({score:q.score, duration:q.dur, ...q.args, metadata:{world:lvId}})
      .then(r => { if (r && r.accepted && r.rank && state === 'over') $('osub').textContent += ` · #${r.rank} ${BOARDS[q.k].title.toLowerCase()}`; done(!r || r.accepted || /best|lower|higher/i.test(r.reason || '')); })
      .catch(() => done(false));
  } catch (e) { done(true); }
}
let boardTab = 'daily';
async function showBoard(k = boardTab) {
  if ($('board').classList.contains('hidden')) track('board_open', {tab:k, screen:screenName()});
  boardTab = k; $('board').classList.remove('hidden');
  document.querySelectorAll('#btabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.b === k));
  const mine = k === 'daily' ? (dailyState().best || 0) : k === 'week' ? (towerState().wbest || 0) : (towerState().best || 0);
  $('bmine').textContent = mine ? `Your best: ${fmtH(mine)}` : BOARDS[k].none;
  $('blist').innerHTML = '<li class="muted">Loading…</li>';
  try {
    const r = await RundotGameAPI.leaderboard.getPodiumScores({...boardArgs(k), topCount:10, contextAhead:2, contextBehind:2});
    if (boardTab !== k) return;
    const c = r && r.context, rows = c ? [...c.topEntries, ...(c.omittedBefore ? [null] : []), ...c.beforePlayer, ...(c.playerEntry ? [c.playerEntry] : []), ...c.afterPlayer] : (r && r.entries) || [];
    const seen = new Set();
    const html = rows.filter(e => !e || (!seen.has(e.profileId + e.rank) && seen.add(e.profileId + e.rank))).map(e => e ? `<li class="${c && c.playerEntry && e.profileId === c.playerEntry.profileId ? 'me' : ''}"><b>#${e.rank ?? '–'}</b><span>${String(e.username || 'Player').replace(/[<>&]/g, '')}</span><em>${fmtH(e.score)}</em></li>` : '<li class="muted">…</li>').join('');
    $('blist').innerHTML = html || '<li class="muted">No one is on this board yet. Be the first!</li>';
  } catch (e) { if (boardTab === k) $('blist').innerHTML = '<li class="muted">The leaderboard isn\'t available right now.</li>'; }
}

const splashMat = M(0xffffff, {roughness:.3});
// puddles share one disc and one see-through copy of each piece's material
const puddleGeo = new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), puddleMats = new WeakMap();
// what happens to a piece that falls: it splashes, sizzles or bursts depending on the level
// A big crash loses dozens of pieces within a second or two: crashK counts recent losses (it fades by itself), and the sparks,
// smoke and splashes of each one shrink as it climbs, so one to five pieces look as before and a whole tower stays smooth
let crashK = 0;
const crashFx = () => Math.min(1, 4 / Math.max(1, crashK));
// a burnt piece shares one charred copy of each material (cloning per piece made new materials for every lost piece)
const burntMats = new WeakMap(), charC = new THREE.Color(0x2a1a14);
function burnt(m) {
  let b = burntMats.get(m);
  if (!b) { b = m.clone(); b.color.lerp(charC, .75); b.emissive = new THREE.Color(0xff4000); b.emissiveIntensity = .15; burntMats.set(m, b); }
  return b;
}
function kill(p) {
  p.dead = true; if (glues.length) unglue(p.b);
  crashK += 1; const k = crashFx(), n = c => Math.round(c * k);
  const {x, y, z} = p.b.position;
  if (L.die === 'burst') {
    const mat = p.g.children[0].material;
    spray(x, SF + 1, z, mat, Math.max(6, n(50)), 6, SF + .9, false);
    // puddles are see-through and never write depth, so where two overlap their colours mix instead of flickering through each other
    let pm = puddleMats.get(mat);
    if (!pm) { pm = mat.clone(); pm.transparent = true; pm.opacity = .62; pm.depthWrite = false; pm.polygonOffset = true; pm.polygonOffsetFactor = pm.polygonOffsetUnits = -2; puddleMats.set(mat, pm); }
    const s = new THREE.Mesh(puddleGeo, pm); s.scale.setScalar(rnd(.9, 1.3)); s.position.set(x, SF + .95 + splats.length * .004, z); s.renderOrder = 2; scene.add(s); splats.push(s);
    world.removeBody(p.b); p.g.visible = false; sfx('splat', {vol:.8});
  } else if (L.die === 'drift') {
    // no air, no floor: it just tumbles away into space
    const d = Math.hypot(x, z) || 1;
    for (let i = 0, m = n(30); i < m; i++) emit(embers, x, y, z, rnd(-1.5, 1.5), rnd(-1.5, 1.5), rnd(-1.5, 1.5), rnd(.8, 1.8));
    // it keeps whatever speed it had, gets a nudge outward and floats off with nothing pulling it down
    p.float = true; p.drift = 0; p.b.collisionFilterMask = 0; p.b.linearDamping = 0; p.b.angularDamping = 0;
    p.b.velocity.set(p.b.velocity.x * .5 + x / d * 1.1, p.b.velocity.y * .3 + rnd(.1, .5), p.b.velocity.z * .5 + z / d * 1.1);
    p.b.angularVelocity.set(rnd(-1.2, 1.2), rnd(-1.2, 1.2), rnd(-1.2, 1.2));
  } else if (L.die === 'burn') {
    // lands on the hot grate with a sizzle: a burst of sparks, a puff of smoke, and it goes black and keeps smoking
    for (let i = 0, m = Math.max(4, n(24)); i < m; i++) { const a = rnd(0, 6.28), sp = rnd(1, 3); emit(flames, x, L.floor + .2, z, Math.cos(a) * sp, rnd(1, 3), Math.sin(a) * sp, rnd(.2, .5)); }
    for (let i = 0, m = Math.max(6, n(40)); i < m; i++) emit(embers, x, L.floor + .3, z, rnd(-2.5, 2.5), rnd(2, 6), rnd(-2.5, 2.5), rnd(.6, 1.5));
    for (let i = 0, m = Math.max(1, n(6)); i < m; i++) emit(smoke, x + rnd(-.5, .5), L.floor + .4, z + rnd(-.5, .5), rnd(-.4, .4), rnd(1, 2.2), rnd(-.4, .4), rnd(2.5, 4));
    p.g.traverse(o => { if (o.material && !o.userData.hull) o.material = burnt(o.material); });
    // it settles onto the bars (nothing lands on it after) and sizzles for a while. It touches nothing on the way: a pile of
    // burnt pieces sinking through each other was a full collision test between every overlapping pair, every physics step
    p.sizzle = 5; p.b.type = CANNON.Body.KINEMATIC; p.b.collisionResponse = false; p.b.collisionFilterGroup = p.b.collisionFilterMask = 0;
    p.b.velocity.set(0, -.6, 0); p.b.angularVelocity.scale(.2, p.b.angularVelocity);
  } else if (L.die === 'poof') {
    // nothing below but sky: it keeps falling, tumbling, until it's gone
    p.fall = true; p.b.collisionFilterMask = 0; p.b.linearDamping = .02;
  } else {
    spray(x, L.floor, z, splashMat, Math.max(4, n(26)), 4, L.floor - .1, true);
    const r = new THREE.Mesh(new THREE.RingGeometry(.3, .45, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color:0xffffff, transparent:true}));
    r.position.set(x, L.floor + .08, z); r.userData.ring = 0; scene.add(r); splats.push(r);
    p.b.type = CANNON.Body.KINEMATIC; p.b.collisionFilterGroup = p.b.collisionFilterMask = 0; p.b.velocity.set(0, -.5, 0); p.b.angularVelocity.scale(.3, p.b.angularVelocity);
  }
  shake = Math.min(1, shake + .6);
  buzz(HapticFeedbackStyle.Heavy);
}
// (written only when a value changes: touching the page every frame makes the browser redo its layout)
const hudWas = {};
const hudSet = (id, k, v) => { if (hudWas[id] === v) return; hudWas[id] = v; if (k === 'w') $(id).style.width = v; else $(id).textContent = v; };
function updateHud() {
  hudSet('hval', 't', top.toFixed(1));
  hudSet('parfill', 'w', Math.min(100, maxTop / EX * 100).toFixed(1) + '%');
  hudSet('cnt', 't', String(state === 'fall' ? pieces.length - 1 : pieces.length));
}

// ---------- input ----------
const R = 3.4, clampAim = () => { const d = Math.hypot(aimX, aimZ); if (d > R && !(F.on && Math.hypot(aimX - F.x, aimZ - F.z) < FR + .3)) { aimX *= R / d; aimZ *= R / d; } };
canvas.addEventListener('pointerdown', e => {
  if (state !== 'aim' || drag) return;
  drag = {id: e.pointerId, x: e.clientX, y: e.clientY, ax: aimX, az: aimZ};
  try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
});
canvas.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  const k = 2 * camDist * Math.tan(THREE.MathUtils.degToRad(22.5)) / canvas.clientHeight * 1.15;
  aimX = drag.ax + (e.clientX - drag.x) * k; aimZ = drag.az + (e.clientY - drag.y) * k; clampAim();
});
canvas.addEventListener('pointerup', e => { if (drag && e.pointerId === drag.id) { drag = null; drop(); } });
canvas.addEventListener('pointercancel', () => { drag = null; });
$('rot').addEventListener('click', () => { if (state === 'aim') rotY += Math.PI / 2; });
addEventListener('keydown', e => {
  if (state !== 'aim') return;
  const m = {ArrowLeft:[-.3, 0], ArrowRight:[.3, 0], ArrowUp:[0, -.3], ArrowDown:[0, .3]}[e.code];
  if (m) { e.preventDefault(); aimX += m[0]; aimZ += m[1]; clampAim(); }
  else if (e.code === 'KeyR') rotY += Math.PI / 2;
  else if (e.code === 'Space') { e.preventDefault(); drop(); }
  else if (/^Digit[123]$/.test(e.code)) choose(+e.code.slice(5) - 1);
});
$('cols').addEventListener('click', e => { const b = e.target.closest('button.card'); if (b) choose(+b.dataset.c); });
$('lvs').addEventListener('click', e => { const b = e.target.closest('button.tile'); if (b && !b.disabled) start(+b.dataset.n); });
$('play').addEventListener('click', () => start(save.unlocked));
$('again').addEventListener('click', () => mode === 'daily' ? startDaily() : mode === 'tower' ? startTower() : start(level));
$('nextlv').addEventListener('click', () => start(level + 1));
$('levels').addEventListener('click', () => { const m = mode; menu(); if (m === 'level') showLevels(); });
$('levelsBtn').addEventListener('click', showLevels);
$('lvBack').addEventListener('click', () => $('start').classList.add('hidden'));
$('menuBtn').addEventListener('click', () => { if (state === 'aim' || state === 'fall') { track('round_quit', {mode, level, world:lvId, height:Math.round(maxTop * 10) / 10, reached_par:madePar, pieces:pieces.length, seconds:Math.round(t - roundT)}); menu(); } });
$('done').addEventListener('click', () => { if (bankReady()) bankNow(); });
$('finish').addEventListener('click', () => { if (!bankReady()) return; bankTop = Math.max(bankTop, top); track('finish', {mode, height:Math.round(bankTop * 10) / 10}); gameOver(true); });
$('resume').addEventListener('click', () => { if (state !== 'over' || !snap) return; track('resume', {mode, height:snap.h}); restoreSnap(snap); resumePlay(); });
$('finish2').addEventListener('click', () => {
  if (state !== 'over' || !snap) return;
  // finish with what was banked: the stars and rings as they were at the bank
  runGot = snap.got || 0; starCount = snap.cnt || 0; madePar = !!snap.madePar || mode === 'tower'; madeEx = !!snap.madeEx; snap = null;
  track('finish', {mode, height:Math.round(bankTop * 10) / 10, after_fall:true});
  $('over').classList.add('hidden'); gameOver(true);
});
$('tcont').addEventListener('click', () => startTower(true));
$('tnew').addEventListener('click', () => startTower(false));
$('tback').addEventListener('click', () => $('tpick').classList.add('hidden'));
$('dailyBtn').addEventListener('click', startDaily);
$('towerBtn').addEventListener('click', () => { if (save.unlocked >= TOWER_FROM) startTower(); });
$('btabs').addEventListener('click', e => { const b = e.target.closest('button[data-b]'); if (b) showBoard(b.dataset.b); });
$('boardBtn').addEventListener('click', () => showBoard(save.unlocked >= TOWER_FROM && !dailyState().best ? 'week' : 'daily'));
$('storeBtn').addEventListener('click', openStore);
$('storeBtn2').addEventListener('click', () => { menu(); openStore(); });
// you can bank once the yellow ring is held (with a star); in Sky's the Limit, any time the tower is standing
const canBank = () => (state === 'aim' || state === 'fall') && !lost() && (mode === 'tower' ? top >= .5 : madePar);
// you can only bank a tower that's standing still enough: a little sway is fine, sliding, lurching or a hard lean is not.
// It must stay calm for a moment before the button wakes up, so it doesn't flicker
let wob = {fast:0, lean:0, spin:0}, calmT = 0;
const CALM = .35;
function shaky() {
  if (lost() || tipT > 0 || ftT > 0 || fFalling()) return 'Tipping over!';
  if (wob.lean > .62) return 'Leaning too far';
  if (wob.fast > 1.1 || wob.spin > .5) return 'Still wobbling…';
  return '';
}
const bankReady = () => canBank() && calmT >= CALM;
// Bank (a checkpoint) and I'm done (finish the round), side by side once you've banked; both wait for a steady tower
function updateBankUi(why) {
  const live = state === 'aim' || state === 'fall', can = canBank(), ok = can && calmT >= CALM, wait = `${why || 'Steady…'} ✋`;
  let showBank = can && (!banked || (mode !== 'level' && top > bankTop + .5)); const showFin = live && banked;
  if (!ok && showBank && showFin) showBank = false;
  const bl = !ok ? wait : mode === 'level' ? 'Bank it ✓' : `Bank ${top.toFixed(1)} cm ✓`, fl = !ok ? wait : "I'm done ✓";
  const key = [showBank, showFin, bl, fl, ok].join('|'); if (key === bankLbl) return; bankLbl = key;
  const d = $('done'), f = $('finish'), pair = showBank && showFin;
  d.classList.toggle('hidden', !showBank); f.classList.toggle('hidden', !showFin);
  d.textContent = bl; f.textContent = fl;
  for (const b of [d, f]) { b.disabled = !ok; b.classList.toggle('wait', !ok); b.classList.toggle('pair', pair); }
}
$('findBtn').addEventListener('click', () => { const n = missingLevel(); if (n) start(n); });
$('sclose').addEventListener('click', () => { $('store').classList.add('hidden'); renderMenu(); });
$('shop').addEventListener('click', e => { const b = e.target.closest('button[data-k]'); if (b && !b.disabled) buy(b.dataset.k); });
$('boardBtn2').addEventListener('click', () => showBoard(mode === 'tower' ? 'week' : 'daily'));
$('bclose').addEventListener('click', () => $('board').classList.add('hidden'));


// ---------- top-down map ----------
// top right: the island from above, your tower's footprint shaded by height, the stars still to get, and which way it's leaning
const mapC = $('map'), mx = mapC.getContext('2d'), MW = 120, MS = 16, box3 = new THREE.Box3(), UP = new CANNON.Vec3(0, 1, 0);
function drawMap(tilt, T) {
  const c = MW / 2;
  mx.setTransform(mapC.width / MW, 0, 0, mapC.width / MW, 0, 0); mx.clearRect(0, 0, MW, MW);
  mx.fillStyle = '#' + islMats[0].color.getHexString(); mx.strokeStyle = '#0f3a4a40'; mx.lineWidth = 1.5;
  mx.beginPath(); mx.arc(c, c, 3 * MS, 0, 7); mx.fill(); mx.stroke();
  // the floating island: solid once reached (drawn under the pieces on it), a dashed ghost outline until then (drawn on top)
  const fx = c + (fFree ? floatBody.position.x : F.x) * MS, fz = c + (fFree ? floatBody.position.z : F.z) * MS;
  if (F.on && F.active && !fGone) { mx.fillStyle = '#' + fMats[0].color.getHexString(); mx.strokeStyle = '#0f3a4a'; mx.lineWidth = 1.5; mx.beginPath(); mx.arc(fx, fz, FR * MS, 0, 7); mx.fill(); mx.stroke(); }
  const boxes = pieces.filter(p => p.landed && !p.dead).map(p => { p.b.updateAABB(); return p.b.aabb; }).sort((a, b) => a.upperBound.y - b.upperBound.y);
  mx.lineWidth = 1;
  for (const a of boxes) {
    const h = Math.min(1, Math.max(0, a.upperBound.y / EX));
    mx.fillStyle = `hsl(${(210 - h * 170).toFixed(0)},80%,${(48 + h * 14).toFixed(0)}%)`; mx.strokeStyle = '#0f3a4a99';
    const x = c + a.lowerBound.x * MS, y = c + a.lowerBound.z * MS, w = (a.upperBound.x - a.lowerBound.x) * MS, hh = (a.upperBound.z - a.lowerBound.z) * MS;
    mx.beginPath(); mx.roundRect(x, y, w, hh, 2); mx.fill(); mx.stroke();
  }
  if (state === 'aim' && cur) {
    box3.setFromObject(cur.g); mx.setLineDash([3, 2]); mx.strokeStyle = '#fff'; mx.lineWidth = 1.6;
    mx.strokeRect(c + box3.min.x * MS, c + box3.min.z * MS, (box3.max.x - box3.min.x) * MS, (box3.max.z - box3.min.z) * MS); mx.setLineDash([]);
  }
  if (F.on && !F.active) { mx.setLineDash([4, 3]); mx.fillStyle = '#8fd8ff55'; mx.strokeStyle = '#0f3a4a'; mx.lineWidth = 1.6; mx.beginPath(); mx.arc(fx, fz, FR * MS, 0, 7); mx.fill(); mx.stroke(); mx.setLineDash([]); }
  mx.textAlign = 'center'; mx.textBaseline = 'middle';
  for (const st of stars) {
    if (st.got) continue;
    const x = c + st.x * MS, y = c + st.z * MS;
    mx.font = '700 17px Fredoka, system-ui, sans-serif'; mx.lineWidth = 3; mx.strokeStyle = '#0f3a4a'; mx.strokeText('★', x, y); mx.fillStyle = '#ffd23a'; mx.fillText('★', x, y);
    mx.font = '700 9px Fredoka, system-ui, sans-serif'; mx.lineWidth = 2.5; const lb = (st.y % 1 ? st.y.toFixed(1) : st.y.toFixed(0)) + 'cm'; if (mode !== 'tower' || st.i % 3 === 0) { mx.strokeText(lb, x, y + 11); mx.fillStyle = '#fff'; mx.fillText(lb, x, y + 11); }
  }
  // lean: the dot slides toward the side that's going down
  const n = islandBody.quaternion.vmult(UP), k = 40 / Math.sin(T.lim), dx = Math.max(-50, Math.min(50, n.x * k)), dy = Math.max(-50, Math.min(50, n.z * k));
  mx.strokeStyle = '#0f3a4a55'; mx.lineWidth = 1.5; mx.beginPath(); mx.arc(c, c, 5, 0, 7); mx.stroke();
  mx.fillStyle = tilt > T.lim * .7 ? '#ff5a3a' : '#5ec48a'; mx.strokeStyle = '#fff'; mx.lineWidth = 2;
  mx.beginPath(); mx.arc(c + dx, c + dy, 6, 0, 7); mx.fill(); mx.stroke();
  // the floating island's own lean dot, red from 70% of its limit too
  if (F.on && F.active && !fTipped) {
    const fn = floatBody.quaternion.vmult(UP), fk = FR * MS * .6 / Math.sin(FT.lim), fl = Math.hypot(fe3.x, fe3.z);
    mx.fillStyle = fl > FT.lim * .7 ? '#ff5a3a' : '#5ec48a'; mx.strokeStyle = '#fff'; mx.lineWidth = 1.5;
    mx.beginPath(); mx.arc(fx + Math.max(-10, Math.min(10, fn.x * fk)), fz + Math.max(-10, Math.min(10, fn.z * fk)), 4, 0, 7); mx.fill(); mx.stroke();
  }
}

// ---------- goal framing ----------
// the closest camera (distance along the usual view direction, and the height it looks at) that shows both rings with
// their labels, all three stars, the island's top and the hovering piece inside the open part of the screen: below the
// HUD and minimap, above the card tray and its round buttons. Cached until something it depends on changes
const gCam = new THREE.PerspectiveCamera(45, 1, .1, 200), gV = new THREE.Vector3();
// the ring labels scale up a little as the camera pulls back, so they stay readable on a zoomed-out level
const labelK = d => Math.min(1.8, Math.max(1, d / 13));
let goalKey = '', goalRes = null;
function goalFrame(topY, camUp) {
  const ch = canvas.clientHeight, cw = canvas.clientWidth;
  if (!ch || !cw) return null;
  const st = parseFloat(getComputedStyle($('map')).top) || 10;
  // the open band: below the HUD and minimap, above the round buttons; only the island's own rim may dip lower, between
  // the buttons, down to just above the hint line
  const bandT = Math.max(140, st + 130), bandB = ch - 112, lowB = ch - 76, bandL = 8, bandR = cw - 8, btn = 96;
  const key = [cw, ch, bandT, lvId, par, EX, Math.round(topY * 4), stars.map(s => s.x + ',' + s.y + ',' + s.z).join(), F.on && F.x + ',' + F.y + ',' + F.z].join();
  if (key === goalKey) return goalRes;
  goalKey = key;
  // what has to show: the rings (front, back and sides), their labels, the stars, the hovering piece and the island's rim
  const pts = [], rim = [];
  for (const y of [par, EX]) for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; pts.push([Math.cos(a) * 3.45, y, Math.sin(a) * 3.45]); }
  for (const s of stars) for (const [dx, dy] of [[-.45, -.45], [.45, -.45], [-.45, .45], [.45, .45]]) pts.push([s.x + dx, s.y + dy, s.z]);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; rim.push([Math.cos(a) * 3.05, -.2, Math.sin(a) * 3.05]); }
  pts.push([0, topY, 0]);
  // the floating island, its tip and its tag
  if (F.on) { for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; pts.push([F.x + Math.cos(a) * FR, F.y, F.z + Math.sin(a) * FR]); } pts.push([F.x, F.y - .78, F.z], [F.x - 1, F.y - 1.45, F.z], [F.x + 1, F.y - 1.45, F.z]); }
  gCam.aspect = cw / ch; gCam.updateProjectionMatrix();
  const tan = Math.tan(THREE.MathUtils.degToRad(22.5));
  // for a distance, slide the view up or down until the points sit in the middle of the room they have; report whether
  // they fit, and the slack: how far (in world units) the view could still slide with everything staying in view
  const place = d => {
    // the labels grow as the camera pulls back (see labelK), so where they reach depends on the distance
    const k = labelK(d), lp = [];
    for (const r of [parR, exR]) { const p = r.label.position, y = r.ring.position.y + .1 + .25 * k, w = 1.25 * k + .05, h = .25 * k + .05; for (const dx of [-w, w]) for (const dy of [-h, h]) lp.push([p.x + dx, y + dy, p.z]); }
    const all = pts.concat(lp);
    let look = (EX + topY) / 4, lo, hi, side;
    for (let it = 0; it < 6; it++) {
      gCam.position.set(d * .26, look + camUp * d / 12.5, d * .97); gCam.lookAt(0, look, 0); gCam.updateMatrixWorld();
      // lo..hi: how far (px, down is +) everything could move and still fit
      lo = -1e9; hi = 1e9; side = true;
      const test = (x, y, z, low) => {
        gV.set(x, y, z).project(gCam); const sx = (gV.x + 1) / 2 * cw, sy = (1 - gV.y) / 2 * ch;
        lo = Math.max(lo, bandT - sy); hi = Math.min(hi, (low && sx > btn && sx < cw - btn ? lowB : bandB) - sy);
        if (sx < bandL || sx > bandR) side = false;
      };
      for (const [x, y, z] of all) test(x, y, z, false);
      for (const [x, y, z] of rim) test(x, y, z, true);
      look += (lo + hi) / 2 * 2 * d * tan / ch;
    }
    return {look, slack:(hi - lo) / 2 * 2 * d * tan / ch, fit:lo <= hi && side};
  };
  let lo = 8, hi = 60;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (place(m).fit) hi = m; else lo = m; }
  return goalRes = {dist:hi, place};
}
// the intro's overview: on a level or the Daily Island, the goal framing above (both rings, all stars, the floating island),
// never closer than the play framing; in Sky's the Limit, the tower and the next save ring with a few rows of stars above
function overview(topY, botY, camUp, playDist, playLook, tan) {
  if (mode === 'tower') {
    const hi = Math.max(topY, wpY) + 6;
    return {dist:Math.max(playDist, (hi - botY) / 2 / tan * 1.4), look:Math.max(playLook, (hi + botY) / 2 - .4)};
  }
  const goal = stars.length ? goalFrame(topY, camUp) : null;
  if (!goal) return {dist:playDist, look:playLook};
  // keep the usual aim height unless that would push a goal out of the open band
  const dist = Math.max(playDist, goal.dist), g = goal.place(dist), slack = Math.max(0, g.slack);
  return {dist, look:Math.min(g.look + slack, Math.max(g.look - slack, playLook))};
}
// the intro's timing (s): how long the overview holds, then how long the zoom in takes. Any touch skips the hold
const INTRO_HOLD = 1.5, INTRO_EASE = 1.1;
let introT = 99;
addEventListener('pointerdown', () => { if (introT < INTRO_HOLD) introT = INTRO_HOLD; }, true);

// ---------- adaptive quality ----------
// phones differ a lot. While the game runs it watches how long frames take, and if it can't keep up (frames averaging over
// 22 ms across 1.5 s) it steps down one stage: first sharpness (pixel ratio 2 → 1.75 → 1.5 → 1.25 → 1, never below 1), then
// shadow detail, then fewer ambient effects. It steps back up only after a long smooth spell, and never back into a stage
// that proved too slow after stepping up into it, so it settles instead of flipping back and forth
const QL = (() => {
  const dpr = Math.max(1, Math.min(devicePixelRatio || 1, 2)), l = [];
  for (const pr of [dpr, 1.75, 1.5, 1.25, 1]) if (pr <= dpr && !l.some(q => q.pr === pr)) l.push({pr, shadow:1024, fx:1});
  l.push({pr:1, shadow:512, fx:1, low:true}, {pr:1, shadow:512, fx:.5, low:true});
  return l;
})();
let qi = Math.max(0, QL.findIndex(q => q.pr <= 1.75)), qTop = 0, qUp = false, qSum = 0, qN = 0, qWait = 3, qGood = 0;
function setQuality(i) {
  const up = i < qi; qi = i; const q = QL[i];
  if (renderer.getPixelRatio() !== q.pr) renderer.setPixelRatio(q.pr);
  if (sun.shadow.mapSize.x !== q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  // the low stages stop big scenery catching shadows; the island, the water and the pieces keep theirs
  for (const m of shadowCatchers) m.receiveShadow = !q.low;
  fx = q.fx; qUp = up; qSum = qN = qGood = 0; qWait = 2;
}
// dev: ?slow=30 adds 30 ms of busy work to every frame, to try the step-down
const SLOW = import.meta.env.DEV ? +(location.search.match(/[?&]slow=(\d+)/) || [])[1] || 0 : 0;
// dev: ?qstub=16 makes the quality watcher see 16 ms frames whatever the real ones (change it live with __ist.dbg.qstub)
let QSTUB = import.meta.env.DEV ? +(location.search.match(/[?&]qstub=(\d+)/) || [])[1] || 0 : 0;
// dev: ?q=0 pins a quality stage (0 = sharpest), for like-for-like measurements
const QPIN = import.meta.env.DEV && /[?&]q=\d/.test(location.search) ? Math.min(QL.length - 1, +location.search.match(/[?&]q=(\d)/)[1]) : -1;
function watchQuality(raw) {
  if (QPIN >= 0) { if (qi !== QPIN) setQuality(QPIN); return; }
  // a hitch (a shader compiling, the tab coming back) says nothing about the steady frame rate
  if (paused || document.hidden || raw > .25) { qSum = qN = 0; return; }
  if ((qWait -= raw) > 0) return;
  qSum += raw; qN++;
  if (qSum < 1.5) return;
  const ms = qSum / qN * 1000; qSum = qN = 0;
  if (ms > 22 && qi < QL.length - 1) {
    // too slow right after stepping up: that stage is off limits from now on
    if (qUp) qTop = qi + 1;
    setQuality(qi + 1);
  } else if (ms < 18 && qi > qTop) {
    // smooth (a 60 Hz screen shows ~16.7 ms) for 9 s in a row: try one stage sharper
    if ((qGood += 1.5) >= 9) setQuality(qi - 1);
  } else qGood = 0;
}
setQuality(qi);

// ---------- loop ----------
// redraw: something (a new size, a new level, the GPU coming back) wants a picture even while the game is paused
let seenW = -1, seenH = -1, redraw = true;
function resize() {
  const vh = $('vend').classList.contains('hidden') ? 0 : $('vend').offsetHeight;
  document.documentElement.style.setProperty('--vend', vh + 'px');
  seenW = innerWidth; seenH = innerHeight; redraw = true;
  const w = innerWidth, h = innerHeight - vh;
  // a webview that's still hidden or being laid out can report no size at all: keep the last good size (a 0 x 0 view
  // would make the camera's aspect NaN for good) and try again once it has one; the frame loop checks every frame
  if (w < 1 || h < 1) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
try { visualViewport.addEventListener('resize', resize); } catch (e) {}
try { new ResizeObserver(() => resize()).observe(canvas); } catch (e) {}
// the machine's height changes when the font and thumbnails load, so keep the layout in step with it
try { new ResizeObserver(() => resize()).observe($('vend')); } catch (e) {}
const e3 = new CANNON.Vec3(), clock = new THREE.Clock();

// ---------- more Daily Island tries (★1 each, or one a day for watching an ad) and a star pack for RUN bits ----------
// RUN says where ads and purchases can run; on F12 and plain web both are off, so these controls stay hidden
const capsOf = () => { try { return RundotGameAPI.system.getEnvironment().capabilities || {}; } catch (e) { return {}; } };
const CAN_ADS = !!capsOf().ads, CAN_BUY = !!capsOf().purchases;
const toast = txt => { const tt = $('toast'); tt.textContent = txt; tt.classList.remove('show'); void tt.offsetWidth; tt.classList.add('show'); };
function renderMore() {
  const ds = dailyState(), have = starsToSpend();
  $('msub').textContent = `A new Daily Island arrives tomorrow. Or keep going today (you have ★ ${have}):`;
  $('buyTry').disabled = have < 1;
  $('adTry').classList.toggle('hidden', !CAN_ADS || !!ds.ad);
  $('moreStars').classList.toggle('hidden', have >= 1 || !CAN_BUY);
}
function openMore() { renderMore(); $('more').classList.remove('hidden'); track('daily_more_open', {stars:starsToSpend(), ad_used:!!dailyState().ad}); }
const closeMore = () => $('more').classList.add('hidden');
function addTry(how) { const ds = dailyState(); ds.extra = (ds.extra || 0) + 1; if (how === 'ad') ds.ad = true; persist(); track('daily_extra_try', {how, day:ds.day, extra:ds.extra}); closeMore(); startDaily(); }
$('buyTry').addEventListener('click', () => { if (starsToSpend() < 1) return; save.spent = (save.spent || 0) + 1; buzz(HapticFeedbackStyle.Success); sfx('buy'); addTry('star'); });
let adBusy = false;
$('adTry').addEventListener('click', async () => {
  if (adBusy || dailyState().ad) return; adBusy = true;
  try {
    if (!(await RundotGameAPI.ads.isRewardedAdReadyAsync())) { toast('No ad ready right now. Try again in a moment'); return; }
    const earned = await RundotGameAPI.ads.showRewardedAdAsync({adDisplayId:'daily_extra_try', adDisplayName:'Extra Daily Island try'});
    track('daily_ad', {earned:!!earned});
    if (earned) addTry('ad'); else toast('Watch the whole ad to earn the try');
  } catch (e) { toast('No ad ready right now. Try again in a moment'); } finally { adBusy = false; }
});
$('moreStars').addEventListener('click', () => { closeMore(); openStore(); });
$('moreClose').addEventListener('click', () => { closeMore(); renderMenu(); });
// star packs for real money, from RUN's shop (rundot/shop.config.json). A paid pack lands as "star_credit" on the
// player's RUN account; the game turns it into stars when the purchase completes, and again at start-up and on
// resume, so a purchase that finished while the game was closed is never lost
let packs = [], buying = false;
const payKeys = {};
async function loadPacks() {
  if (!CAN_BUY) return;
  try { packs = ((await RundotGameAPI.shop.getCatalog()).items || []).filter(it => it.directPurchase && (it.entitlements || []).some(e => e.entitlementId === 'star_credit')).sort((a, b) => a.sortOrder - b.sortOrder); } catch (e) { packs = []; }
  renderPacks();
}
function renderPacks() {
  const el = $('packs'); el.classList.toggle('hidden', !packs.length);
  el.innerHTML = packs.map(it => { const n = it.entitlements.find(e => e.entitlementId === 'star_credit').quantity, d = it.directPurchase, pr = d.displayPrice || (d.nominalUsd != null ? '$' + d.nominalUsd.toFixed(2) : '');
    return `<button data-pack="${it.itemId}" ${buying ? 'disabled' : ''} aria-label="Buy ${n} stars for ${pr}">★ ${n}<small>${pr}</small></button>`; }).join('');
}
async function claimStars() {
  try {
    const q = await RundotGameAPI.entitlements.getQuantity('star_credit'); if (!(q > 0)) return 0;
    await RundotGameAPI.entitlements.consumeEntitlement('star_credit', q, () => { save.bonus = (save.bonus || 0) + q; persist(); }, 'Added to the Star Store');
    track('stars_claimed', {stars:q}); buzz(HapticFeedbackStyle.Success); sfx('buy');
    if (!$('store').classList.contains('hidden')) renderStore(); renderMenu(); toast(`★ ${q} added!`);
    return q;
  } catch (e) { return 0; }
}
$('packs').addEventListener('click', async e => {
  const b = e.target.closest('button[data-pack]'); if (!b || buying) return;
  const id = b.dataset.pack; buying = true; renderPacks(); track('star_pack_tap', {item:id, stars:starsToSpend()});
  // one key per intended purchase, kept for retries until it definitely succeeded or definitely didn't charge
  const key = payKeys[id] = payKeys[id] || (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
  try {
    const r = await RundotGameAPI.shop.purchase(id, key);
    if (r && r.success) { delete payKeys[id]; track('star_pack_bought', {item:id}); await claimStars(); }
    else delete payKeys[id];
  } catch (err) {
    const code = err && (err.code || err.message);
    if (code === 'USER_CANCELLED' || code === 'direct-purchase-unavailable') delete payKeys[id];
    else toast('Your purchase is still being confirmed. Your stars will appear soon');
    track('star_pack_error', {item:id, code:String(code).slice(0, 60)});
    setTimeout(() => claimStars(), 5000);
  } finally { buying = false; renderPacks(); }
});
// ---------- like & comment: asked once, after the first island is beaten, using RUN's own Like prompt and Comments panel ----------
// (on F12 both report unavailable, so the card never appears there)
const pop = RundotGameAPI.popups;
async function askSocial() {
  let like = false, com = false;
  try { [like, com] = await Promise.all([pop.canShowLikeDialog().then(r => !!r.available, () => false), pop.canShowCommentsPanel().then(r => !!r.available, () => false)]); } catch (e) {}
  if (like) { try { if ((await pop.getLikeState()).isLiked) like = false; } catch (e) {} }
  if ((!like && !com) || state !== 'over') return;
  save.asked = true; persist();
  $('likeBtn').classList.toggle('hidden', !like); $('commentBtn').classList.toggle('hidden', !com);
  $('soBtns').style.gridTemplateColumns = like && com ? '' : '1fr';
  $('social').classList.remove('hidden'); track('social_prompt', {like, comment:com});
}
const closeSocial = () => $('social').classList.add('hidden');
$('likeBtn').addEventListener('click', async () => {
  $('likeBtn').classList.add('hidden'); if ($('commentBtn').classList.contains('hidden')) closeSocial(); else $('soBtns').style.gridTemplateColumns = '1fr';
  try { const r = await pop.showLikeDialog(); track('social_like', {shown:!!r.shown, liked:!!(r.shown && r.liked)}); } catch (e) {}
});
$('commentBtn').addEventListener('click', async () => {
  closeSocial();
  try { const r = await pop.showCommentsPanel(); track('social_comment', {shown:!!r.shown}); } catch (e) {}
});
$('soClose').addEventListener('click', () => { closeSocial(); track('social_dismiss'); });
// ---------- sessions: when a visit starts, how long it lasts, and which screen the player was on when they left ----------
// A visit ends whenever the page is hidden (app closed, switched away, tab hidden); coming back starts a new one
let sessT = Date.now(), sessOpen = false, sessRounds = 0;
function screenName() {
  const open = ['store', 'board', 'start'].find(id => !$(id).classList.contains('hidden'));
  if (open) return {store:'store', board:'leaderboard', start:'level_select'}[open];
  if (state === 'menu') return 'main_menu';
  if (state === 'over') return 'game_over_' + mode;
  return 'gameplay_' + mode;
}
function sessionStart(trigger) {
  if (sessOpen) return; sessOpen = true; sessT = Date.now(); sessRounds = 0;
  const day = dayNo(), away = save.seen ? day - save.seen : -1;
  track('session_start', {trigger, days_away:away, unlocked:save.unlocked, streak:(save.streak || {n:0}).n, daily_tries:dailyState().tries});
  if (save.seen !== day) { save.seen = day; persist(); }
}
function sessionEnd(trigger) {
  if (!sessOpen) return; sessOpen = false;
  const playing = state === 'aim' || state === 'fall';
  track('session_end', {screen:screenName(), trigger, duration_seconds:Math.round((Date.now() - sessT) / 1000), rounds:sessRounds, mode, level, world:lvId, mid_round:playing, height:playing ? Math.round(maxTop * 10) / 10 : 0, unlocked:save.unlocked});
}
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' ? sessionEnd('hidden') : sessionStart('return'));
addEventListener('pagehide', () => sessionEnd('pagehide'));
try {
  RundotGameAPI.lifecycles.onPause(() => { paused = true; SND.hold(true); persist(); });
  RundotGameAPI.lifecycles.onResume(unpause);
} catch (e) {}
function unpause() { paused = false; redraw = true; SND.hold(false); claimStars(); clock.getDelta(); syncTime().then(() => { if (state === 'menu') renderMenu(); }); }
// RUN pauses the game while it covers it and should resume it after, but a resume that never arrived left the game frozen
// (and blank once a new level wiped the canvas). A touch on the game itself means it's in front again, so it resumes
addEventListener('pointerdown', () => { if (paused && !document.hidden) unpause(); }, true);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { redraw = true; clock.getDelta(); } });
// ---------- hazards: BBQ, moon and ice each have their own (HZ, above), gentle on a first visit and stronger each time you come back ----------
let hz = null, hazT = 7, hazN = 0, shots = [];
// the first 12 levels are calm; from level 13 each world's hazard arrives, gentle at first, stronger every lap of the worlds
const HZ_FROM = 13;
// the Daily Island has its world's hazard (if it has one), gently (twice as often on a stormy day); in Sky's the Limit it grows with the tower
const tier = () => mode === 'tower' ? Math.floor(maxTop / 4) : mode === 'daily' ? 0 : Math.max(0, Math.floor((level - HZ_FROM) / 12));
const hzCurve = () => 1 - Math.exp(-Math.max(0, level - HZ_FROM) / 12);
const hzPow = () => mode === 'tower' ? .45 + .07 * maxTop : mode === 'daily' ? (twist === 'stormy' ? .7 : .6) : .55 + .5 * hzCurve();
const hzRate = () => mode === 'tower' ? 1 + .08 * maxTop : mode === 'daily' ? (twist === 'stormy' ? 2 : 1) : 1 + .3 * hzCurve();
const hazOn = () => !!HZ[lvId] && (mode !== 'level' || level >= HZ_FROM);
// whale fin for the ice floe
const fin = mk(new THREE.ConeGeometry(.45, 1.1, 3), M(0x2a3a52)); fin.scale.z = .3; fin.visible = false; scene.add(fin);
const hzBall = new THREE.SphereGeometry(1, 14, 10), hzEmber = new THREE.IcosahedronGeometry(1.05, 0);
function clearHazards() {
  for (const sh of shots) { if (sh.b.world) world.removeBody(sh.b); sh.g.removeFromParent(); }
  shots = []; hz = null; hazT = 7; hazN = 0; fin.visible = false;
}
// something flies at the tower: a spark popping out of the coals, a meteor out of space, or a satellite drifting through
function launch(kind) {
  const pw = hzPow(), tx = rnd(-1, 1), tz = rnd(-1, 1), ty = rnd(1, Math.max(1.2, top + .3)), g = world.gravity.y;
  let start, T, r, mass, col;
  if (kind === 'spark') { const a = rnd(0, 6.28), d = rnd(6, 9); start = new CANNON.Vec3(Math.cos(a) * d, L.floor + .2, Math.sin(a) * d); T = 1.5; r = .24; mass = .45 * pw; col = 0xffb030; }
  else { const a = rnd(0, 6.28); start = new CANNON.Vec3(tx + Math.cos(a) * 12, ty + 9, tz + Math.sin(a) * 12); T = 1.1; r = .17; mass = .3 * pw; col = 0xfff0a0; }
  const b = new CANNON.Body({mass, linearDamping:0}); b.addShape(new CANNON.Sphere(r)); b.isHazard = true;
  b.position.copy(start); b.velocity.set((tx - start.x) / T, (ty - start.y) / T - .5 * g * T, (tz - start.z) / T);
  // a spark is a glowing chunk of ember; a meteor a little ball of light
  const m = new THREE.Mesh(kind === 'spark' ? hzEmber : hzBall, M(col, {emissive:kind === 'spark' ? 0xff6a00 : col, emissiveIntensity:kind === 'spark' ? 1.2 : .9})); m.scale.setScalar(r); scene.add(m);
  const sh = {kind, b, g:m, life:4, hit:false};
  b.addEventListener('collide', e => {
    // a meteor thumps on whatever it hits first, the island included
    if (kind === 'meteor' && !sh.thud) { sh.thud = true; sfx('meteor', {vol:e.body === islandBody ? .6 : .8}); }
    if (!sh.hit && e.body !== islandBody) { sh.hit = true; buzz(HapticFeedbackStyle.Medium); for (let i = 0; i < 24; i++) emit(embers, b.position.x, b.position.y, b.position.z, rnd(-3, 3), rnd(-1, 3), rnd(-3, 3), rnd(.4, 1)); } });
  world.addBody(b); shots.push(sh);
  if (kind === 'spark') sfx('fireball', {vol:.75});
}
function satellite() {
  const pw = hzPow(), g = new THREE.Group(), b = new CANNON.Body({mass:1.4 * pw, linearDamping:0, angularDamping:.4});
  DEFS.satellite.make(g, b); g.scale.setScalar(1); b.isHazard = true;
  const side = Math.random() < .5 ? -1 : 1, y = rnd(1.2, Math.max(1.4, top - .2));
  b.position.set(-side * 13, y, rnd(-.8, .8)); b.velocity.set(side * 1.5, 0, 0); b.angularVelocity.set(0, .4, .8);
  scene.add(g); world.addBody(b); shots.push({kind:'satellite', b, g, life:18, float:true});
}
function penguin() {
  // hops up out of the water onto the edge of the floe; it's not yours, so losing it doesn't end the round
  const p = makePiece('penguin'), a = rnd(0, 6.28);
  p.hazard = true; p.b.position.set(Math.cos(a) * 3.7, L.floor - .1, Math.sin(a) * 3.7); p.b.velocity.set(-Math.cos(a) * 1.1, 6, -Math.sin(a) * 1.1);
  world.addBody(p.b); scene.add(p.g); pieces.push(p); pieceOf.set(p.b, p);
  spray(p.b.position.x, L.floor, p.b.position.z, M(0xffffff), 14, 3, L.floor - .1, true);
  sfx('whale', {vol:.5, rate:1.25});
}
function startHazard() {
  const kind = HZ[lvId], pw = hzPow(), a = rnd(0, 6.28);
  if (!kind) return;
  hazN++;
  if (kind === 'whale') {
    if (tier() > 0 && hazN % 2 === 0) { penguin(); return; }
    hz = {kind, a, t:0, dur:2.6, str:.38 * pw, hit:false}; fin.visible = true;
  } else if (kind === 'spark') { const n = 1 + Math.min(3, tier()); for (let i = 0; i < n; i++) setTimeout(() => { if (state === 'aim' || state === 'fall') { launch('spark'); const c = bbqCoals[Math.floor(Math.random() * bbqCoals.length)]; for (let j = 0; j < 12; j++) emit(embers, c[0] * .5, GF, c[2] * .5, rnd(-2, 2), rnd(2, 6), rnd(-2, 2), rnd(.5, 1.2)); } }, i * 350); }
  else if (kind === 'meteor') {
    if (tier() > 0 && hazN % 3 === 0) satellite();
    else { const n = 1 + Math.min(4, tier()); for (let i = 0; i < n; i++) setTimeout(() => { if (state === 'aim' || state === 'fall') launch('meteor'); }, i * 260); }
  }
}
function stepShots(dt) {
  shots = shots.filter(sh => {
    sh.life -= dt;
    sh.g.position.copy(sh.b.position); sh.g.quaternion.set(sh.b.quaternion.x, sh.b.quaternion.y, sh.b.quaternion.z, sh.b.quaternion.w);
    if (sh.kind === 'spark') {
      // a fizzing trail of tiny sparks and a small glow round the ember
      for (let i = 0; i < 3; i++) emit(embers, sh.b.position.x, sh.b.position.y, sh.b.position.z, rnd(-1.2, 1.2), rnd(-.5, 1.2), rnd(-1.2, 1.2), rnd(.3, .7));
      if (Math.random() < .5) emit(flames, sh.b.position.x, sh.b.position.y, sh.b.position.z, 0, 0, 0, rnd(.15, .3));
      sh.g.rotation.set(t * 9, t * 5, t * 7);
    }
    if (sh.kind === 'meteor') emit(embers, sh.b.position.x, sh.b.position.y, sh.b.position.z, 0, 0, 0, rnd(.4, .7));
    if (sh.life <= 0 || sh.b.position.y < L.floor - 2) { if (sh.b.world) world.removeBody(sh.b); sh.g.removeFromParent(); return false; }
    return true;
  });
}
// a satellite floats: no gravity on it
world.addEventListener('preStep', () => { for (const sh of shots) if (sh.float && sh.b.world) sh.b.force.y -= sh.b.mass * world.gravity.y; });
// ---------- silly exits: when a level is lost, the map in the corner leaves in some silly way ----------
const EXITS = {flush:1, yeet:1, pop:1, frisbee:1, shrink:1};
let lastExit = '';
function mapExit() {
  const ks = Object.keys(EXITS).filter(k => k !== lastExit);
  let k = ks[Math.floor(Math.random() * ks.length)];
  if (import.meta.env.DEV && window.__forceExit) k = window.__forceExit;
  lastExit = k;
  const m = $('map'); m.className = 'map exit-' + k;
  buzz(HapticFeedbackStyle.Medium); track('level_exit', {kind:k});
  if (k === 'pop') setTimeout(() => {
    // the map bursts into confetti where it was
    const r = m.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    for (let i = 0; i < 28; i++) {
      const c = document.createElement('i'), a = Math.random() * 6.28, d = 60 + Math.random() * 110;
      c.className = 'confetti'; c.style.left = cx + 'px'; c.style.top = cy + 'px';
      c.style.background = ['#ff4f6a', '#ffc83a', '#4fb8ff', '#6ad46a', '#b98aff'][i % 5];
      c.style.setProperty('--dx', Math.cos(a) * d + 'px'); c.style.setProperty('--dy', Math.sin(a) * d + 'px'); c.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      document.body.appendChild(c); setTimeout(() => c.remove(), 1300);
    }
    buzz(HapticFeedbackStyle.Heavy);
  }, 760);
}
// what a tipped island does: the sea capsizes it, the BBQ and the cactus windowsill drop it off its skewer or cord, space flips it and spins it
function stepTip(dt) {
  const b = islandBody, topY = b.position.y - L.piv;
  if (L.die === 'splash') {
    // roll right over with a big splash, then float upside down, bobbing and rocking on the waves
    if (!islLanded && tipAng >= Math.PI * .95) {
      islLanded = true; tipV -= 1.6; shake = Math.min(1, shake + .5); buzz(HapticFeedbackStyle.Heavy);
      spray(b.position.x, L.floor, b.position.z, M(0xffffff, {roughness:.3}), 60, 6, L.floor - .1, true);
    }
    if (!islLanded) tipW = Math.min(2.2, tipW + dt * 2.5);
    // a spring toward a bobbing waterline: it plunges, pops back up and keeps riding the swell
    const rest = L.piv - .55 + Math.sin(t * 1.6) * .14 + Math.sin(t * 2.7 + 1) * .05;
    tipV += ((rest - b.position.y) * 7 - tipV * 1.1) * dt;
    const drift = islLanded ? .12 : 0;
    b.velocity.set(tipD.x * drift, tipV, tipD.z * drift);
    if (islLanded) {
      // rocking: a slow see-saw about the axis it rolled on, and a smaller one across it
      const r1 = Math.cos(t * 1.3) * .32, r2 = Math.sin(t * 1.05 + .7) * .22;
      b.angularVelocity.set(tipAx.x * r1 - tipAx.z * r2, 0, tipAx.z * r1 + tipAx.x * r2);
      return;
    }
  } else if (L.die === 'drift') {
    // no air to stop it: it flips and keeps on spinning
    tipW = Math.min(1.6, tipW + dt * 1.5);
    b.velocity.set(tipD.x * .15, 0, tipD.z * .15);
  } else if (!islLanded) {
    // falls off the pole or rope: slides toward the low side as it drops, still rolling
    tipW = Math.min(1.4, tipW + dt * 1.2); tipV -= 9.8 * dt;
    b.velocity.set(tipD.x * 1.6, tipV, tipD.z * 1.6);
    if (L.die === 'burst' && topY < SF + 2.7) {
      // stuck fast on the spikes
      islLanded = true; tipW = 0; b.velocity.set(0, 0, 0); shake = 1; buzz(HapticFeedbackStyle.Heavy); sfx('splat', {rate:.85});
      for (let i = 0; i < 30; i++) emit(embers, b.position.x, SF + 1, b.position.z, rnd(-3, 3), rnd(1, 4), rnd(-3, 3), rnd(.6, 1.4));
    }
    // balloon sky: nothing to land on, it drops through the clouds and out of sight
    if (L.die === 'poof') { tipV = Math.max(tipV, -22); if (topY < -90) { tipV = 0; tipW = 0; b.velocity.set(0, 0, 0); } }
    if (L.die === 'burn' && topY - 2.6 < L.floor) {
      islLanded = true; shake = 1; buzz(HapticFeedbackStyle.Heavy);
      for (let i = 0; i < 120 * fx; i++) { const a = rnd(0, 6.28), sp = rnd(1, 5); emit(flames, b.position.x, L.floor + .3, b.position.z, Math.cos(a) * sp, rnd(3, 9), Math.sin(a) * sp, rnd(.6, 1.6)); }
    }
  } else if (L.die === 'burn') {
    // settles on the grate and sizzles: flames lick up round it and smoke rolls off
    tipW *= Math.exp(-dt * 2); b.velocity.set(0, topY > L.floor + 1.6 ? -.6 : 0, 0);
    if (Math.random() < dt * 22 * fx) emit(flames, b.position.x + rnd(-2.5, 2.5), L.floor + .1, b.position.z + rnd(-2.5, 2.5), 0, rnd(1, 2.5), 0, rnd(.4, .9));
    if (Math.random() < dt * 4 * fx) emit(smoke, b.position.x + rnd(-2.5, 2.5), L.floor + 1, b.position.z + rnd(-2.5, 2.5), rnd(-.3, .3), rnd(1.2, 2.2), rnd(-.3, .3), rnd(3, 5));
  }
  tipAng += tipW * dt;
  b.angularVelocity.set(tipAx.x * tipW, 0, tipAx.z * tipW);
}
// dev: ?fixdt steps the game a phone's 1/60 s per frame whatever the real frame time, so effects build up as they would on a phone
const FIXDT = import.meta.env.DEV && /[?&]fixdt/.test(location.search);
// ---------- keeping the picture up ----------
// Paused (RUN covering the game, or the app in the background), the game stands still, but it still draws: a new level,
// a new size or the GPU coming back all wipe the canvas, and a paused game that never drew again showed only the sky
let lastTilt = 0, stillT = 0;
function still() {
  const now = performance.now();
  if (!redraw && now - stillT < 500) return;
  redraw = false; stillT = now;
  if (state !== 'menu') { drawMap(lastTilt, L.tilt); camera.position.set(camDistS * .26, camY, camDistS * .97); camera.lookAt(0, lookY, 0); }
  renderer.render(scene, camera);
}
// the GPU can take the canvas away (memory runs short on a phone, too many apps using it). three.js asks for it back; if
// it isn't back after a few seconds on screen, a card offers a reload instead of leaving an empty sky
let glLost = false, glLostFor = 0, oopsUp = false;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); glLost = true; glLostFor = 0; }, false);
canvas.addEventListener('webglcontextrestored', () => {
  // three.js has rebuilt what it needs; just draw again
  glLost = false; redraw = true;
  if (oopsUp) { oopsUp = false; $('oops').classList.add('hidden'); }
}, false);
function oops() {
  if (oopsUp) return; oopsUp = true;
  $('oops').classList.remove('hidden');
}
$('oopsBtn').addEventListener('click', () => { try { persist(); } catch (e) {} setTimeout(() => location.reload(), 150); });
// one bad frame shouldn't stop the game for good: the error is noted once and the next frame tries again; if every frame
// keeps failing (about 2 s of them) the reload card comes up
let badFrames = 0, badNoted = false;
function frame() {
  requestAnimationFrame(frame);
  if (innerWidth !== seenW || innerHeight !== seenH) resize();
  try {
    step();
    badFrames = 0;
  } catch (e) {
    if (!badNoted) { badNoted = true; console.error('frame error', e); track('client_error', {message:String(e && e.message || e).slice(0, 200), where:'frame'}); }
    try { renderer.render(scene, camera); } catch (e2) {}
    if (++badFrames >= 120) oops();
  }
}
function step() {
  const raw = clock.getDelta();
  let dt = Math.min(raw, 1 / 20);
  if (FIXDT) dt = 1 / 60;
  if (glLost && !document.hidden && (glLostFor += raw) > 4) oops();
  if (paused) { if (crowdOn) crowdStop(); still(); return; }
  watchQuality(QSTUB ? QSTUB / 1000 : raw);
  if (SLOW) { const e = performance.now() + SLOW; while (performance.now() < e); }
  if (import.meta.env.DEV && PERF) PERF.t0 = performance.now();
  t += dt; lock -= dt;

  // the island is a see-saw on its pivot: off-centre weight pushes it over, a spring pulls it back, and it wobbles.
  // Weight high up makes any lean worse (like balancing a broom), so tall, thin towers get touchy
  const T = L.tilt;
  islandBody.quaternion.toEuler(e3);
  // ...but weight sitting right on the island steadies it, so a wide, heavy ground floor lets you build higher.
  // What stands on the floating island weighs on that, not on this one
  let {tx, tz, high, inv, K} = seesawLoad(islandBody, T, L.piv, e3, p => !floatOnly(p), fLanded && !fGone && (supports(), onMain.has(floatBody)) ? floatBody : null);
  // hazards: on a world that has one (BBQ, moon, ice), every so often it arrives
  if ((state === 'aim' || state === 'fall') && !lost() && high > 0 && hazOn()) {
    hazT -= dt;
    if (hazT <= 0) { startHazard(); hazT = rnd(6, 9) / hzRate(); }
  }
  if (hz) {
    hz.t += dt; const k = Math.min(1, hz.t / hz.dur), dx = Math.cos(hz.a), dz = Math.sin(hz.a);
    if (hz.kind === 'whale') {
      // a fin heads for the floe... then a thump from underneath
      const r = 15 - 11.4 * Math.min(1, k / .7);
      fin.position.set(-dx * r, L.floor + .25 + Math.sin(t * 6) * .04, -dz * r); fin.rotation.y = Math.atan2(dx, dz); fin.visible = k < .7;
      if (k >= .7 && !hz.hit) {
        hz.hit = true; wx += dz * hz.str; wz -= dx * hz.str; shake = Math.min(1, shake + .5); buzz(HapticFeedbackStyle.Heavy); sfx('whale');
        spray(-dx * 3.3, L.floor, -dz * 3.3, M(0xffffff), 30, 5, L.floor - .1, true);
      }
    }
    if (hz.t >= hz.dur) { hz = null; fin.visible = false; }
  }
  // the cactus windowsill island hangs on a cord: knocked sideways, it swings back and forth like a pendulum and settles.
  // Each swing throws the tower the other way (weight up high lags behind), so tall towers get flung about
  if (lvId === 'spikes') {
    const ax = -9.8 / ROPE * swing.x - .45 * swing.vx, az = -9.8 / ROPE * swing.z - .45 * swing.vz;
    swing.vx += ax * dt; swing.vz += az * dt;
    if (tipped) { swing.x += swing.vx * dt; swing.z += swing.vz * dt; }
    else { tx -= az * high * .16; tz += ax * high * .16; }
  }
  wx = seesawSpin(wx, tx, e3.x, K, T, dt); wz = seesawSpin(wz, tz, e3.z, K, T, dt);
  const tilt = Math.hypot(e3.x, e3.z);
  // held at its limit for over a second, the island tips: everything comes unstuck and it keeps rolling over
  if (!lost() && (state === 'aim' || state === 'fall')) {
    tipT = tipClock(tipT, tilt, T.lim, dt);
    // leaning on its limit: the tower creaks (once, then not again for a while)
    if (tipT > .15 && t - creakT > 2.5) { creakT = t; sfx('creak'); }
    if (tipT > TIP_HOLD) {
      tipped = true;
      for (const g of glues) world.removeConstraint(g); glues = []; glueChanged();
      // roll about the axis it's leaning on; the low side is where it slides off to
      tipAx.set(e3.x / (tilt || 1), 0, e3.z / (tilt || 1)); tipAng = tilt; tipW = Math.hypot(wx, wz); tipV = 0; islLanded = false;
      tipD.set(-tipAx.z, 0, tipAx.x);
      if (lvId === 'sky') balloons.children.forEach((c, i) => { if (c.geometry.type !== 'SphereGeometry') { c.visible = false; return; } const w = c.getWorldPosition(new THREE.Vector3()); setTimeout(() => { if (!c.visible) return; c.visible = false; spray(w.x, w.y, w.z, c.material, 14, 4, -99, true); buzz(HapticFeedbackStyle.Light); }, i * 90); });
      shake = Math.min(1, shake + .5);
      buzz(HapticFeedbackStyle.Warning); crashSnd();
    }
  }
  if (tipped) stepTip(dt);
  else {
    wx = seesawLim(wx, e3.x, T); wz = seesawLim(wz, e3.z, T);
    islandBody.angularVelocity.set(wx, 0, wz);
    if (lvId === 'spikes') islandBody.velocity.set(swing.vx, (swing.x * swing.vx + swing.z * swing.vz) / ROPE, swing.vz);
  }
  const fLean = tiltFloat(dt);
  // the warnings follow whichever island is closer to tipping, each against its own limit
  const lean = Math.max(tilt / T.lim, fLean), tipC = Math.max(tipT, ftT);
  if (state !== 'aim' && state !== 'fall') $('heat').style.opacity = 0;
  else $('heat').style.opacity = Math.min(.9, Math.max(0, (lean - .25) / .75) * .6 + tipC * .35 * (1 + Math.sin(t * 18) * .3));

  crowdStep(LEANSTUB != null ? LEANSTUB : lean, Math.min(1, tipC / TIP_HOLD), dt);

  world.step(1 / 60, dt, 4);
  stick();
  stepFloat(dt);
  if (lvId === 'spikes') {
    if (!tipped) { swing.x = islandBody.position.x; swing.z = islandBody.position.z; }
    const dy = 40 - L.piv - .14; rope.rotation.set(-Math.atan2(swing.z, dy), 0, Math.atan2(swing.x, dy)); rope.scale.y = Math.hypot(swing.x, swing.z, dy) / 40;
  }
  island.position.set(islandBody.position.x, islandBody.position.y, islandBody.position.z);
  island.quaternion.set(islandBody.quaternion.x, islandBody.quaternion.y, islandBody.quaternion.z, islandBody.quaternion.w);
  crashK *= Math.exp(-dt * .7);
  let nSizzle = 0; for (const p of pieces) if (p.sizzle > 0) nSizzle++;
  for (const p of pieces) {
    p.g.position.copy(p.b.position); p.g.quaternion.set(p.b.quaternion.x, p.b.quaternion.y, p.b.quaternion.z, p.b.quaternion.w);
    if (p.def.jelly) { const s = Math.sin(t * 28) * p.jig * .2; p.g.scale.set(1 + s * .5, 1 - s, 1 + s * .5); p.jig *= Math.exp(-dt * 4); }
    if (p.fall && p.b.world && p.b.position.y < -90) { world.removeBody(p.b); p.g.visible = false; }
    if (p.drift !== undefined) { p.drift += dt; if (p.drift > 7) p.g.scale.setScalar(Math.max(.01, 1 - (p.drift - 7) / 3)); if (p.drift > 10 && p.b.world) { world.removeBody(p.b); p.g.visible = false; } }
    if (p.dead && !p.fall && p.b.world && p.b.position.y < L.floor - 3) { world.removeBody(p.b); p.g.visible = false; }
    if (p.sizzle > 0) {
      p.sizzle -= dt;
      // on the bars it stays put: out of the physics world, so it costs nothing from here on
      if (p.b.world && p.b.position.y < L.floor + .25) { p.b.velocity.set(0, 0, 0); p.b.angularVelocity.set(0, 0, 0); world.removeBody(p.b); }
      // only a handful of smoking pieces make smoke at full rate; a whole burnt tower shares that much between them
      if (Math.random() < dt * 6 * Math.min(1, 6 / nSizzle)) emit(smoke, p.b.position.x + rnd(-.3, .3), L.floor + .5, p.b.position.z + rnd(-.3, .3), rnd(-.2, .2), rnd(1, 2), rnd(-.2, .2), rnd(2, 3.5));
    }
  }

  // height of everything that has landed
  top = 0;
  for (const p of pieces) { if (p.dead || (state === 'fall' && p === cur)) continue; p.b.updateAABB(); top = Math.max(top, p.b.aabb.upperBound.y); }
  // how settled the tower is: the fastest-moving piece that's part of it, and how far the island leans
  let fast = 0;
  for (const p of pieces) { if (p.dead || p.hazard || !p.landed || p.fall || p.drift !== undefined) continue; fast = Math.max(fast, p.b.velocity.length()); }
  wob = {fast, lean:tilt / T.lim, spin:Math.hypot(wx, wz)};
  const why = shaky();
  calmT = why ? 0 : calmT + dt;
  if (state === 'aim' || state === 'fall') {
    maxTop = Math.max(maxTop, top); updateHud();
    // the floating island turns solid the moment the tower reaches the yellow ring (the same height that lights the ring)
    if (F.on && !F.active && !lost() && top >= F.y) activateFloat(false);
    const toast = txt => { const tt = $('toast'); tt.textContent = txt; tt.classList.remove('show'); void tt.offsetWidth; tt.classList.add('show'); buzz(HapticFeedbackStyle.Success); };
    // the tower has to stay above a ring for a few seconds; reaching one brings a hazard soon after, so every win survives one.
    // Par also needs a star touched this round: tall enough without one, it says so once and doesn't start holding
    const tallPar = !madePar && mode !== 'tower' && top >= par, inPar = tallPar && hasStar(), inEx = madePar && !madeEx && mode !== 'tower' && top >= EX;
    if (tallPar && !inPar && !parWarned && !lost()) { parWarned = true; say('Grab a star first! ★'); buzz(HapticFeedbackStyle.Light); }
    if (inPar && !parHold && !hz) hazT = Math.min(hazT, .4);
    if (inEx && !exHold && !hz) hazT = Math.min(hazT, .4);
    parHold = inPar && !lost() ? parHold + dt : 0;
    exHold = inEx && !lost() ? exHold + dt : 0;
    if (!madePar && parHold >= HOLD) { madePar = true; $('bar').classList.add('made'); toast('Bank it, or go for ×2!'); sfx('ring'); }
    // holding the top ring makes it double stars. A level only finishes by itself once it has the top ring AND every star
    // (this round's or ones already won before); until then it's Bank / I'm done as usual. The Daily Island just keeps climbing
    if (!madeEx && exHold >= HOLD) { madeEx = true; $('bar').classList.add('ex'); sfx('ring2'); if (!(mode === 'level' && allStars())) toast(mode === 'level' ? 'Double stars! Grab every ★ to finish, or bank it' : 'Double stars! Bank it, or keep climbing'); }
    if (madeEx && mode === 'level' && !lost() && (state === 'aim' || state === 'fall') && allStars()) { bankTop = Math.max(bankTop, top); gameOver(true); }
    updateBankUi(why);
    // Sky's the Limit: stars ahead of the tower, and the next save point ring to hold
    if (mode === 'tower') {
      towerStarsTo(maxTop + 6);
      wpHold = top >= wpY && !why && !lost() ? wpHold + dt : 0;
      if (wpHold >= HOLD) saveWaypoint();
      const wc = wpHold > 0 ? Math.ceil((HOLD - wpHold) * 10) / 10 : 0;
      wpR.set(wpY, wc ? `Hold it! ${wc.toFixed(1)}` : `Save point ${wpY} cm`, wc ? '#ffffff' : '#8fd8ff');
    }
    drawRings();
  }
  wpR.ring.visible = wpR.label.visible = mode === 'tower' && (state === 'aim' || state === 'fall');

  // anything that falls past the island is lost, and the first loss ends the round
  for (const p of pieces) {
    if (p.dead || !p.landed) { if (!p.dead && p.b.position.y < L.deathY) { if (!p.hazard && (state === 'aim' || state === 'fall')) gameOver(); kill(p); } continue; }
    let off = p.b.position.y < L.deathY;
    if (!off && lvId === 'moon') {
      // in space, a piece that slips off the edge of the island is gone, not just one that falls far
      const l = inv.vmult(p.b.position.vsub(islandBody.position)), h = l.y + L.piv;
      off = (Math.hypot(l.x, l.z) > 3.2 && h < .15) || h < -1.2 || (tipped && l.length() > 3.8);
    }
    if (off) { if (!p.hazard && (state === 'aim' || state === 'fall')) gameOver(); kill(p); }
  }

  if (state === 'aim') {
    const g = cur.g;
    g.position.set(aimX, Math.max(top, F.active && !fGone ? (fTipped ? (floatBody.updateAABB(), floatBody.aabb.upperBound.y) : F.y) : 0) + .9 + cur.def.bot + Math.sin(t * 2.2) * .06, aimZ);
    g.rotation.y += (rotY - g.rotation.y) * Math.min(1, dt * 12);
    ray.set(rayO.set(g.position.x, g.position.y - cur.def.bot - .01, g.position.z), DOWN);
    const hit = ray.intersectObjects(rayDown(g.position.x, g.position.z, p => !p.dead), true)[0];
    ring.visible = line.visible = !!hit;
    if (hit) {
      ring.position.copy(hit.point).y += .02;
      // the ray goes straight down, so the line is a vertical tube from the landing spot up to the piece
      line.position.copy(ring.position); line.scale.y = Math.max(.01, g.position.y - cur.def.bot - ring.position.y);
    }
  } else if (state === 'fall') {
    fallT += dt;
    const b = cur.b;
    calm = (b.velocity.length() < .15 && b.angularVelocity.length() < .3) ? calm + dt : 0;
    // the next piece is ready the moment this one touches down, so you can counterbalance a lean straight away
    if ((cur.landed && fallT > .05) || cur.dead || fallT > 4) { buzz(HapticFeedbackStyle.Light); next(); }
  }

  // scenery
  if (waves.visible) {
    const [amp, spd] = lvId === 'ice' ? [.04, .8] : [.07, 1.2];
    for (let i = 0; i < wavePos.count; i++) {
      const x = waveBase[i * 3], z = waveBase[i * 3 + 2];
      wavePos.array[i * 3 + 1] = Math.sin(x * .4 + t * spd) * amp + Math.cos(z * .45 + t * spd * 1.3) * amp;
      // the normal straight from the slope of that formula (cheaper than rebuilding it from the triangles)
      const sx = Math.cos(x * .4 + t * spd) * .4 * amp, sz = -Math.sin(z * .45 + t * spd * 1.3) * .45 * amp, k = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
      waveNrm.array[i * 3] = -sx * k; waveNrm.array[i * 3 + 1] = k; waveNrm.array[i * 3 + 2] = -sz * k;
    }
    wavePos.needsUpdate = waveNrm.needsUpdate = true;
  }
  if (lvId === 'lava') {
    // the coals breathe: little licks of flame and sparks through the grate, and now and then a wisp of smoke
    // (rates per second, so a fast phone doesn't make more of them than a slow one)
    if (Math.random() < dt * 20 * fx) { const c = bbqCoals[Math.floor(Math.random() * bbqCoals.length)]; emit(coalFire, c[0], GF - 1.6, c[2], 0, rnd(.8, 1.6), 0, rnd(.3, .65)); }
    if (Math.random() < dt * 12 * fx) { const c = bbqCoals[Math.floor(Math.random() * bbqCoals.length)]; emit(embers, c[0], GF - 1.2, c[2], rnd(-.3, .3), rnd(1.2, 3), rnd(-.3, .3), rnd(2, 4)); }
    if (Math.random() < dt * 1.2 * fx) { const a = rnd(0, 6.28), d = rnd(4, 14); emit(smoke, Math.cos(a) * d, GF, Math.sin(a) * d, rnd(-.2, .4), rnd(1, 1.8), rnd(-.2, .2), rnd(4, 7)); }
  }
  stepFire(flames, dt); stepFire(embers, dt); stepFire(coalFire, dt); stepSmoke(dt); stepBlobs(dt); stepStars(dt); stepShots(dt);
  glow.intensity = L.glow[1] ? L.glow[1] + Math.sin(t * 7) * 3 + rnd(0, 4) : 0;
  splats = splats.filter(s => { if (s.userData.ring === undefined) return true; s.userData.ring += dt; s.scale.setScalar(1 + s.userData.ring * 6); s.material.opacity = Math.max(0, 1 - s.userData.ring); if (s.userData.ring > 1) { scene.remove(s); return false; } return true; });
  for (const c of clouds) { c.position.x += dt * .4; if (c.position.x > 40) c.position.x = -40; }
  if (lvId === 'ice') {
    // fizz: bubbles rise and wobble, then start again at the bottom
    const a = snow.attributes.position.array; for (let i = 0; i < a.length; i += 3) { a[i + 1] += dt * (1 + (i % 7) * .15); a[i] += Math.sin(t * 3 + i) * dt * .15; if (a[i + 1] > 16) a[i + 1] = L.floor; } snow.attributes.position.needsUpdate = true;
    cubes.forEach((c, i) => { c.position.y = c.userData.y + Math.sin(t * .9 + i * 1.7) * .12; c.rotation.y += dt * .03 * (i % 2 ? 1 : -1); });
  }
  if (lvId === 'sea') { duck.position.y = L.floor - .4 + Math.sin(t * 1.1) * .25; duck.rotation.z = Math.sin(t * .9) * .06; duck.rotation.y = -.9 + Math.sin(t * .2) * .25; ball.position.y = L.floor + 1.4 + Math.sin(t * 1.3 + 1) * .2; ball.rotation.y += dt * .25; }
  if (lvId === 'moon') { cheese.rotation.y = -.6 + t * .08; cheese.rotation.x = .3 + Math.sin(t * .3) * .1; cheese.position.y = 3 + Math.sin(t * .5) * .6; }
  if (lvId === 'sky') {
    // the paper plane loops a wide lazy circle behind the island, banking into the turn
    const a = t * .16, px = Math.sin(a) * 30, pz = -24 + Math.cos(a) * 9, py = 4 + Math.sin(t * .4) * 2;
    plane.position.set(px, py, pz); plane.lookAt(px + Math.cos(a) * 30, py + Math.cos(t * .4) * .8, pz - Math.sin(a) * 9); plane.rotateZ(-.35);
  }
  if (lvId === 'sky') stepPuffs(dt);
  if (foam.visible) { const f = 1 + Math.sin(t * 2) * .02; foam.scale.set(f, .4, f); foam.quaternion.copy(island.quaternion); foam.visible = !tipped; }

  // camera rises with the stack, pulls back on tall, narrow screens, and shakes when something is lost
  const [lookMin, lookOff, camUp] = L.look;
  const over = state === 'over';
  // frame the whole build: from the island's underside to just above the hovering piece, plus the island's width
  const tan = Math.tan(THREE.MathUtils.degToRad(22.5));
  const topY = top + 2.6, botY = L.bot;
  const fitH = (topY - botY) / 2 / tan * 1.4, fitW = 4.4 / (tan * camera.aspect);
  const wantDist = Math.max(12.5, fitH, fitW) * (over ? 1.2 : 1), want = Math.max(lookMin, (topY + botY) / 2 - .4);
  const playing = state === 'aim' || state === 'fall';
  if (playing && introT < INTRO_HOLD + INTRO_EASE) {
    // the round's intro: the overview first, held a moment, then an eased zoom in to the play framing (which keeps
    // following the tower while it does, so it lands exactly where the usual camera would be)
    const ov = overview(topY, botY, camUp, wantDist, want, tan), k = introT < INTRO_HOLD ? 0 : (introT - INTRO_HOLD) / INTRO_EASE, e = k * k * (3 - 2 * k);
    camDistS = ov.dist + (wantDist - ov.dist) * e; lookY = ov.look + (want - ov.look) * e; camY = lookY + camUp * camDistS / 12.5;
    introT += dt;
  } else {
    camDistS += (wantDist - camDistS) * Math.min(1, dt * 1.5);
    lookY += ((over ? Math.min(want, (L.floor + 1) * .45) : want) - lookY) * Math.min(1, dt * (over ? 1.2 : 2));
    camY += (lookY + camUp * camDistS / 12.5 - camY) * Math.min(1, dt * 2);
  }
  // never leave the camera at NaN (one bad number would stick, as each frame eases from the last): back to a plain view
  if (!Number.isFinite(camDistS) || !Number.isFinite(lookY) || !Number.isFinite(camY)) { camDistS = 14; lookY = 1; camY = 4; }
  const dist = camDist = camDistS;
  const lk = labelK(dist);
  for (const r of [parR, exR]) { r.label.scale.set(2.5 * lk, .5 * lk, 1); r.label.position.y = r.ring.position.y + .1 + .25 * lk; }
  shake = Math.max(0, shake - dt * 1.5);
  if (state === 'menu') {
    // home: slowly circle the island, looking a little below it so it sits in the top half of the screen
    const a = t * .18, r = dist * 1.05;
    camera.position.set(Math.sin(a) * r, camY + 1.2, Math.cos(a) * r); camera.lookAt(0, lookY - 3.4, 0);
  } else {
    camera.position.set(dist * .26 + rnd(-.25, .25) * shake, camY + rnd(-.25, .25) * shake, dist * .97);
    camera.lookAt(0, lookY, 0);
  }
  sun.position.set(6, lookY + 13, 5); sun.target.position.set(0, lookY - 1, 0);

  if (state !== 'menu') drawMap(tilt, T);
  lastTilt = tilt; redraw = false;
  if (import.meta.env.DEV) { const t1 = performance.now(); renderer.render(scene, camera); if (PERF) PERF.push([t1 - PERF.t0, performance.now() - t1]); } else renderer.render(scene, camera);
}
// dev builds only: hooks for automated playtests
if (import.meta.env.DEV) window.__probe = () => Object.keys(DEFS).map(k => {
  // compares what each piece looks like with its physics shapes: how far the visible model sticks out past them
  const g = new THREE.Group(), b = new CANNON.Body({mass:1}); DEFS[k].make(g, b); g.updateMatrixWorld(true);
  const vb = new THREE.Box3(); const v3 = new THREE.Vector3(); g.traverse(o => { if (!o.isMesh || o.userData.hull) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) vb.expandByPoint(v3.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld)); });
  b.updateAABB(); const a = b.aabb;
  const out = [a.lowerBound.x - vb.min.x, vb.max.x - a.upperBound.x, a.lowerBound.y - vb.min.y, vb.max.y - a.upperBound.y, a.lowerBound.z - vb.min.z, vb.max.z - a.upperBound.z].map(v => +v.toFixed(2));
  return [k, Math.max(...out), out.join(' ')];
}).filter(r => r[1] > .06).sort((a, b) => b[1] - a[1]);
if (import.meta.env.DEV) window.__ist = {get goal() { return {dist:goalRes && goalRes.dist, camDist, lookY, introT}; }, get ftilt() { floatBody.quaternion.toEuler(fe3); return {x:+fe3.x.toFixed(4), z:+fe3.z.toFixed(4), wx:+fwx.toFixed(4), wz:+fwz.toFixed(4), gx:+floatG.quaternion.x.toFixed(4), gz:+floatG.quaternion.z.toFixed(4), py:+floatBody.position.y.toFixed(3)}; }, ftip(x, z) { floatBody.quaternion.setFromEuler(x, 0, z); }, snapNow() { snap = takeSnap(); return snap; }, get proj() {
  // screen boxes (CSS px) of both rings, their labels and the stars, for framing tests
  const r = canvas.getBoundingClientRect(), v = new THREE.Vector3(), P = (x, y, z) => { v.set(x, y, z).project(camera); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; };
  const box = ps => { const xs = ps.map(q => q[0]), ys = ps.map(q => q[1]); return {l:Math.round(Math.min(...xs)), r:Math.round(Math.max(...xs)), t:Math.round(Math.min(...ys)), b:Math.round(Math.max(...ys))}; };
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
  const spr = s => { const c = s.position, w = s.scale.x / 2, h = s.scale.y / 2; return box([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => P(c.x + right.x * w * a + up.x * h * b, c.y + right.y * w * a + up.y * h * b, c.z + right.z * w * a + up.z * h * b))); };
  const ring = rr => box([...Array(24)].map((_, i) => P(Math.cos(i / 24 * 6.283) * 3.4, rr.ring.position.y, Math.sin(i / 24 * 6.283) * 3.4)));
  return {par:ring(parR), ex:ring(exR), parLabel:spr(parR.label), exLabel:spr(exR.label), stars:stars.map(s => box([P(s.x - .4, s.y + .4, s.z), P(s.x + .4, s.y - .4, s.z)])), island:box([...Array(24)].map((_, i) => P(Math.cos(i / 24 * 6.283) * 3, 0, Math.sin(i / 24 * 6.283) * 3))), vend:$('vend').getBoundingClientRect().top, W:innerWidth, H:innerHeight};
}, api:RundotGameAPI, loadPacks, get pp() { return pieces.filter(p => !p.dead && p.landed).map(p => [p.key, +p.b.position.x.toFixed(2), +p.b.position.z.toFixed(2), +p.b.aabb.upperBound.y.toFixed(2)]); }, get vel() { return pieces.map(p => +p.b.velocity.length().toFixed(3)); }, get iw() { return [wx, wz].map(v => +v.toFixed(4)); }, get tl() { return wob.lean; }, get rings() { return {par, EX, hasStar:hasStar(), label:parR.label.userData.text, exLabel:exR.label.userData.text, parOp:parR.ring.material.opacity}; }, get starPos() { return stars.map(s => ({i:s.i, x:+s.x.toFixed(2), y:s.y, z:+s.z.toFixed(2), got:s.got, old:!!s.old})); }, force(k) { if (cur) scene.remove(cur.g); cur = makePiece(k); scene.add(cur.g); }, thumbs, TINY_KEYS, wp(y) { wpY = y; }, grab() { const st = stars.find(s => !s.got); if (st) collect(st); return st && st.i; }, get starIds() { return stars.filter(s => !s.got).map(s => s.i); }, spend: () => starsToSpend(), get snapH() { return snap && snap.h; }, get banked() { return banked; }, get nPieces() { return pieces.filter(p => !p.dead).length; }, startTower, get wob() { return {...wob, calmT, why:shaky()}; }, cover(dx = 0, dz = 0) { [parR, exR].forEach(r => { r.ring.visible = r.label.visible = false; }); stars.forEach(st => st.g.visible = false); duck.position.x += dx; duck.position.z += dz; }, hazard() { startHazard(); }, startDaily, startTower, bank() { $('done').click(); }, get mode() { return mode; }, get hazN() { return hazN; }, get swing() { return swing; }, get par() { return par; }, get top() { return top; }, get holding() { return parHold; }, get madePar() { return madePar; }, get maxTop() { return maxTop; }, get tipped() { return tipped; }, start, menu, give(n) { lvSave(99).got = 0; save.spent = (save.spent || 0) - n; }, get save() { return save; }, drop:(x, z) => { aimX = x; aimZ = z; lock = 0; drop(); }, tip() { islandBody.quaternion.setFromEuler(L.tilt.lim, 0, 0); tipT = 2; }, get state() { return state; }, get float() { supports(); return {on:F.on, active:F.active, x:F.x, y:F.y, z:F.z, r:FR, onFloat:pieces.filter(p => !p.dead && floatOnly(p)).length, onMain:pieces.filter(p => !p.dead && p.landed && !floatOnly(p)).length, nf:pieces.filter(p => p.nf).length, glues:glues.length, sides:pieces.map(p => p.dead ? 'x' : sideOf(p.b) || '-').join('')}; }, activateFloat() { activateFloat(false); }, aim(x, z) { aimX = x; aimZ = z; }, floatOff() { setFloat(null); }, get ev() { return window.__ev; }, get island() { return islandBody.position.y; }, get pieces() { return pieces.map(p => [p.dead, p.float, +p.b.position.y.toFixed(2)]); }};
// dev builds only: what the renderer drew last frame (draw calls, triangles, points), what it holds, and live particles
if (import.meta.env.DEV) window.__ist.dbg = {set qstub(v) { QSTUB = v; }, get quality() { return {qi, qTop, levels:QL.length, ...QL[qi], pr:renderer.getPixelRatio(), shadowMap:sun.shadow.mapSize.x, fx}; }, setQuality, scene, renderer, sun, groups, flames, embers, coalFire, smoke, island, camera};
// dev: which sounds were asked for (ok, or why not), voices playing, the most at once, and the music
if (import.meta.env.DEV) { window.__ist.audio = SND.debug; Object.defineProperty(window.__ist, 'leanStub', {set(v) { LEANSTUB = v; }, get() { return LEANSTUB; }}); Object.defineProperty(window.__ist, 'crowdOn', {get() { return crowdOn; }}); }
if (import.meta.env.DEV) window.__ist.rinfo = () => { const live = s => s.parts.reduce((n, p) => n + (p.life > 0), 0); return {...renderer.info.render, ...renderer.info.memory, pr:renderer.getPixelRatio(), particles:live(flames) + live(embers) + live(coalFire) + live(smoke), spritePx:spritePx()}; };
// dev: screen area (device px) of every particle sprite the GPU rasterizes (dead ones too, if they're still in view): the fill cost of the effects
const spritePx = () => { const v = new THREE.Vector3(), H = renderer.domElement.height; let a = 0; for (const pts of scene.children.filter(o => o.isPoints && o.visible)) { const pa = pts.geometry.attributes.position, n = Math.min(pa.count, pts.geometry.drawRange.count); for (let i = 0; i < n; i++) { v.fromBufferAttribute(pa, i).applyMatrix4(camera.matrixWorldInverse); if (v.z > -.1) continue; const d = pts.material.size * H / 2 / -v.z; v.applyMatrix4(camera.projectionMatrix); if (Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) continue; a += Math.min(d, 1024) ** 2; } } return Math.round(a); };
// boot to the home screen
setLevel('sea'); resize();
Promise.all([loadSave(), syncTime()]).finally(() => {
  step(2, 'load_finished', 'boot', 0); sessionStart('open'); loadPacks(); claimStars();
  SND.setMuted(save.mute);
  $('load').classList.add('hidden');
  menu();
  requestAnimationFrame(frame);
  // sounds download once the game is up, so they never slow the start
  setTimeout(SND.fetchAll, 300);
});
// dev: poke the end-of-level rule (top ring + every star)
if (import.meta.env.DEV) window.__ist.endRule = {get state() { return state; }, get madeEx() { return madeEx; }, set madeEx(v) { madeEx = madePar = v; }, set got(m) { runGot = m; }, get ghost() { return ghostMask; }, set ghost(m) { ghostMask = m; }, get nStars() { return stars.length; }, get all() { return allStars(); }};
// dev: the floating island tipping over, and always-sticky glue
if (import.meta.env.DEV) window.__ist.ftipState = {get s() { return {ftT:+ftT.toFixed(3), fTipped, fFree, fLanded, fGone, ang:+fTipAng.toFixed(3), side:F.active ? sideOf(floatBody) : '', fy:+floatBody.position.y.toFixed(2), type:floatBody.type, mass:floatBody.mass, glues:glues.length, crashed, heat:+$('heat').style.opacity || 0, lean:wob.lean}; }, glueBetween(i, j) { const A = pieces[i].b, B = pieces[j].b; return glues.some(g => (g.bodyA === A && g.bodyB === B) || (g.bodyA === B && g.bodyB === A)); }, get pcs() { return pieces; }, setFT(k, v) { FT[k] = v; }, get FT() { return {...FT}; }, place(k, x, y, z) { const p = makePiece(k); p.b.position.set(x, y, z); p.g.position.copy(p.b.position); world.addBody(p.b); scene.add(p.g); pieces.push(p); pieceOf.set(p.b, p); return pieces.length - 1; }, get islandBody() { return islandBody; }, get glueT() { return {ms:glueMs, n:glueN, contacts:world.contacts.length}; }, resetGlueT() { glueMs = glueN = 0; }, unglue(i) { unglue(pieces[i].b); pieces[i].joints = 0; }, push(i, x, y, z) { pieces[i].b.wakeUp(); pieces[i].b.velocity.set(x, y, z); }, get nGlues() { return glues.length; }};
// dev: a ready-built tall tower for frame-time tests: __ist.perf.tower(100, 'lava') builds 100 pieces two to a layer, glued
if (import.meta.env.DEV) window.__ist.perf = {tower(n, w = 'lava', keys) {
  DEVTW = w; startTower(false); DEVTW = null;
  const ks = keys || (w === 'lava' ? ['burger', 'tomato', 'saucejar', 'kebab'] : w === 'spikes' ? ['jburger', 'jtomato', 'jsaucejar', 'jkebab'] : null) || Object.keys(DEFS).filter(k => DEFS[k].set === w && DEFS[k].w <= 1.3).slice(0, 4);
  const s = {pieces:[], glue:[], h:0, got:0, cnt:0, maxTop:0, madePar:false, madeEx:false, starsGot:[], world:lvId, float:false, fg:1}; let y = 0;
  for (let i = 0; i < n; i += 2) {
    let hMax = 0;
    for (let j = 0; j < 2 && i + j < n; j++) {
      const k = ks[(i + j) % ks.length], p = makePiece(DEFS[k] ? k : ks[0]); p.b.position.set(0, 0, 0); p.b.updateAABB();
      const lo = p.b.aabb.lowerBound.y, h = p.b.aabb.upperBound.y - lo; hMax = Math.max(hMax, h);
      s.pieces.push({k:p.key, p:[j ? .72 : -.72, -L.piv + y - lo + .005, 0], q:[0, 0, 0, 1]});
      const me = i + j; s.glue.push([me, i >= 2 ? me - 2 : -1]); if (j) s.glue.push([me, me - 1]);
    }
    y += hMax + .01;
  }
  s.h = s.maxTop = y; restoreSnap(s); snap = null; resumePlay(); return {h:y, n:pieces.length, glues:glues.length};
}, rec() { PERF = []; }, get ft() { return PERF; }, get counts() { return {pieces:pieces.length, dead:pieces.filter(p => p.dead).length, inWorld:world.bodies.length, contacts:world.contacts.length, glues:glues.length, sizzle:pieces.filter(p => p.sizzle > 0).length}; }};
}
