// @ts-nocheck
// Long Haul: haul pallets of freight between real US cities on real interstates. Fill your trailer with orders for
// several cities, plan a route that drops them off, beat the clock for early bonuses, and grow your rig.
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { HUBS as ALL_HUBS, GOODS, GOOD, MAKES, DIESEL, HEAVY_FROM } from './places';
import {
  WORLD, STATE_PATHS, BORDER_PATH, COAST_PATH, ROAD_LIST, HUB, HUB_TOWN, ADJ,
  shortest, buildPath, chainMiles, posAt, roadBetween, hubMiles, hubCost, bestChain, SLOW_MPH,
  ROAD_SIGNS, JUNCTIONS, nodeName, repairChain, project, MAG_STATES,
} from './map';
import { openRigShop, loadRigArt, RIG_STOCK, rigPerks, MURAL_COLOR, shopGoal, TRUCKS, drawRigAt, setRigUpgrades } from './rig';
import { loadScenes, regionOf, drawRoadCam, drawParked, drawPhoto, drawBunk, SCENE_NAME } from './scenes';
import { STATE_NAMES, ALL_STATES, PORT_MAGNETS, MAGNET_PRICE, LOOKOUTS, LOOKOUT_GOAL, PIES, PIE_GOAL } from './collect';
import { STORY_GOALS, PAGES, STAGES } from './story';
// Halfway (tiny: true) is a stop on the map but not part of the market, home, Mom or gig lists
const HUBS = ALL_HUBS.filter(h => !h.tiny);

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const rint = (a, b) => Math.floor(rnd(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const chance = (p) => Math.random() < p;
const money = (n) => (n < 0 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString();
const SAVE_KEY = 'long-haul-save', PREFS_KEY = 'long-haul-prefs';

// ------------------------------------------------------------------ tuning
const SPEEDS = { 55: { mpg: 7.4, tire: 0.8, label: 'Easy · best fuel' }, 65: { mpg: 6.5, tire: 1, label: 'Steady' }, 75: { mpg: 5.5, tire: 1.35, label: 'Hammer down · tickets' } };
const WARPS = [1, 2, 4, 8];
const HOURS_PER_SEC = 0.6;          // game hours per real second at 1x
const TIRE_WEAR = 0.0045;           // % per mile at 65 mph
const FATIGUE_PER_HR = 6.5;
const PAY_K = 0.13, PALLET_FEE = 12;                     // pay per pallet = miles x good rate x PAY_K + fee
const EARLY_MAX = 0.25, LATE_PER_HR = 0.03, LATE_MAX = 0.5;
const UNLOAD_H = 0.75, BOARD_HOURS = 24, NEEDS_PER_CITY = 4;
// game pace (S.pace, Menu): how fast fatigue/mood/family drain, how hard late pay drops, grace hours before it
// does, auto-fuel when the tank runs low, and how far apart road events are (ev x the gap)
const PACES = {
  chill: { name: 'Chill', icon: '🌴', drain: 0.7, late: 0.015, grace: 2, autoFuel: true, ev: 1.4, pay: 1, desc: 'Slower drains, late pay drops 1.5%/h after a 2h grace period, and the truck fuels up by itself.' },
  normal: { name: 'Normal', icon: '🚛', drain: 0.85, late: 0.02, grace: 1, autoFuel: false, ev: 1.2, pay: 1, desc: 'A little pressure. Late pay drops 2%/h after a 1h grace period.' },
  hauler: { name: 'Hauler', icon: '🔥', drain: 1, late: 0.03, grace: 0, autoFuel: false, ev: 1, pay: 1.1, desc: 'The full grind: fast drains, late pay drops 3%/h right away. Deliveries pay +10%.' },
};
const pace = () => PACES[S.pace] || PACES.chill;
const FLEX_PAY = 0.75;                  // easy-going loads (no clock) pay this much of a normal load
const UPGRADES = [
  { id: 'trailer', name: "53' trailer", icon: '🚚', cost: 4500, desc: 'Haul 26 pallets instead of 18' },
  { id: 'aero', name: 'Aero kit', icon: '🌬️', cost: 2800, desc: '+10% fuel mileage' },
  { id: 'tanks', name: 'Big fuel tanks', icon: '🛢️', cost: 2200, desc: 'Tank 150 → 230 gallons' },
  { id: 'sleeper', name: 'Deluxe sleeper', icon: '🛏️', cost: 2600, desc: 'Sleeping in the cab rests you fully and lifts your mood' },
  { id: 'cb', name: 'CB radio & stereo', icon: '📻', cost: 900, desc: 'Mood drops slower, and other truckers warn you about speed traps' },
  { id: 'tires', name: 'Premium tires', icon: '🛞', cost: 1800, desc: 'Tires wear 40% slower, fewer flats' },
  { id: 'engine', name: 'Engine tune', icon: '🔧', cost: 3500, desc: '+5% fuel mileage, fewer breakdowns' },
];

// ------------------------------------------------------------------ state
// ---- first-run funnel (RUN analytics): each step once per save, only for new players
const FUNNEL = ['', 'title', 'start', 'city', 'first_load', 'plan', 'trip_start', 'first_drop', 'first_trip_done', 'home_picked', 'second_trip'];
function funnel(n) {
  if (!S.onb) return; S.fn = S.fn || {}; if (S.fn[n]) return; S.fn[n] = 1;
  try { RundotGameAPI.analytics.trackFunnelStep(n, FUNNEL[n], 'first_run', 1); } catch (_) {}
}
const SESSION_T0 = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'hidden') return;
  try { RundotGameAPI.analytics.recordCustomEvent('session_end', { screen: G.modal && G.scene !== 'title' ? G.scene + '_popup' : G.scene, trigger: 'hidden', duration_seconds: Math.round((Date.now() - SESSION_T0) / 1000), drops: S.stats.drops, first_run: S.onb ? 1 : 0 }); } catch (_) {}
});
// training: three guided trips on one road before the rest of the game opens up (S.gt = guided trips done)
const GUIDE = [
  { from: 'CHI', loads: [['IND', 'steel', 12]] },
  { from: 'IND', loads: [['CHI', 'auto', 14]] },
  { from: 'CHI', loads: [['IND', 'dry', 8], ['SDF', 'frozen', 8]] },
];
const GUIDE_SLOW = 0.35; // guided drives run at about a third of normal 1x, so there's time to watch
const gstep = () => S.gt || 0;
const firstTrip = () => !!S.onb && !S.home && gstep() < GUIDE.length;
// put this training step's starter loads on the board (once per step)
function guideLoads(b, h) {
  if (!firstTrip() || S.trip || S.cargo.length) return b;
  const n = gstep(), g = GUIDE[n];
  if (g.from !== h || b.gstep === n) return b;
  const tos = g.loads.map(l => l[0]);
  b.orders = b.orders.filter(o => !tos.includes(o.to) && !o.start).slice(0, 6);
  for (const [to, gd, q] of g.loads) {
    const o = makeOrder(h, to, gd, q, false); o.start = true; o.flex = false; o.rush = false; o.pay = Math.round(o.pay * 1.5 / 5) * 5;
    o.early = Math.ceil(etaH(hubCost(h, to)) * 1.6 + 6); o.due = o.early + 12; b.orders.push(o);
  }
  b.orders.sort((a, o) => a.miles - o.miles); b.gstep = n;
  return b;
}
// heavy freight needs a truck of its class; fitsLoad = room in the trailer and a truck that can pull it
const canHaul = (o) => (GOOD[o.g].heavy || 0) <= (TRUCKS.find(m => m.id === (S.truck.model || 'classic'))?.haul || 0);
const fitsLoad = (o, room) => o.qty <= room && canHaul(o);
const haulNeed = (o) => TRUCKS.find(m => m.haul >= (GOOD[o.g].heavy || 0) && m.price > 0)?.name || 'bigger truck';
const heavyBadge = (g) => g.heavy ? `<span class="b heavy">🚛 Heavy · ${TRUCKS.find(m => m.haul >= g.heavy && m.price > 0)?.name}+</span>` : '';
function freshSave() {
  return {
    v: 2, money: 2500, hour: 8, loc: 'CHI',
    truck: { fuel: 150, tires: 100, cond: 100, up: {} },
    driver: { fatigue: 0, mood: 75 },
    stats: { drops: 0, pallets: 0, miles: 0, earned: 0, early: 0, late: 0 },
    cargo: [], market: {}, boards: {}, nextId: 1, visit: 1,
    trip: null, tutorial: true, onb: 1, unl: 1, fn: {}, coach: {},
    home: null, mom: null, momAt: null, family: 80, pace: 'chill', look: { ...RIG_STOCK }, owned: [], quests: { active: [], done: 0 }, lg: null,
  };
}
let S = freshSave();
const G = {
  scene: 'title', touchUI: false, portrait: false, safe: { top: 0, right: 0, bottom: 0, left: 0 },
  cam: { x: WORLD.w / 2, y: WORLD.h / 2, z: 1 }, follow: true, warp: 1, paused: false, hidden: false,
  plan: null, modal: null, time: 0, toastT: 0, tab: 'loads', sel: null,
};
const cap = () => (S.truck.up.trailer ? 26 : 18);
const loadNow = () => S.cargo.reduce((a, o) => a + o.qty, 0);
const model = () => TRUCKS.find(m => m.id === (S.truck.model || 'classic')) || TRUCKS[0];
const tankMax = () => Math.round((S.truck.up.tanks ? 230 : 150) * model().tank);
const mpgOf = (mph) => SPEEDS[mph].mpg * model().mpg * (S.truck.up.aero ? 1.1 : 1) * (S.truck.up.engine ? 1.05 : 1) * (S.truck.tires < 25 ? 0.95 : 1) * ((S.truck.cond ?? 100) < 40 ? 0.92 : 1) * (1.08 - 0.16 * loadNow() / cap());
const dayOf = (h) => Math.floor(h / 24) + 1;
const clock = (h) => { const m = Math.round((h % 24) * 60) % 1440; const hh = Math.floor(m / 60), mm = m % 60; return `${(hh % 12) || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`; };
const when = (h) => `Day ${dayOf(h)} ${clock(h)}`;
const dur = (h) => { h = Math.max(0, h); if (h < 10) return `${Math.round(h * 10) / 10}h`; const t = Math.round(h), d = Math.floor(t / 24), r = t % 24; return d ? `${d}d ${r}h` : `${t}h`; };
const isNight = (h) => { const t = h % 24; return t >= 20.5 || t < 5.5; };
const priceAt = (st) => DIESEL[st] ?? 3.8;
// diesel in a city or town (Halfway's fuel stop sells it 25% cheaper once it's rebuilt)
const fuelAt = (st, hub) => priceAt(st) * (hub === 'HFW' && townHas(1) ? 0.75 : 1);
// rough driving time for a distance, including sleep stops
const etaH = (miles, mph = 65) => { const d = miles / mph; return d + Math.floor(d / 11) * 8 + Math.floor(miles / 700) * 0.6; };

const TIRED_AT = 78;
function driveH(miles, mph, fat = S.driver.fatigue, fuel = S.truck.fuel) {
  if ((S.truck.cond ?? 100) < 15) mph = Math.min(mph, 45);
  const rate = FATIGUE_PER_HR * pace().drain * rigPerks(S.look).fatigue * 1.05, wake = S.truck.up.sleeper ? 0 : 15;
  const mpg = mpgOf(Math.min(75, Math.max(55, [55, 65, 75].reduce((a, v) => Math.abs(v - mph) < Math.abs(a - mph) ? v : a, 65)))), res = tankMax() * 0.15;
  const first = Math.max(0, (fuel - res) * mpg), full = (tankMax() - res) * mpg;
  const fuels = miles > first ? 1 + Math.floor((miles - first) / Math.max(50, full)) : 0;
  let left = miles / mph, h = 0, sleeps = 0;
  for (let i = 0; i < 50 && left > 0; i++) {
    const until = Math.max(0, (TIRED_AT - fat) / rate);
    if (until >= left) { h += left; break; }
    h += until + 8; left -= until; fat = wake; sleeps++;
  }
  return { h: h + fuels * 0.4, sleeps, fuels };
}

// ------------------------------------------------------------------ save
function save() { if (G.sim) return; try { RundotGameAPI.appStorage.setItem(SAVE_KEY, JSON.stringify(S)).catch(() => {}); } catch (_) {} }
async function load() {
  try {
    const s = await Promise.race([RundotGameAPI.appStorage.getItem(SAVE_KEY), new Promise(r => setTimeout(() => r(null), 4000))]);
    if (!s) return false;
    const d = JSON.parse(s), f = freshSave();
    if (!d || !HUB[d.loc]) return false;
    const truck = { ...f.truck, ...d.truck, up: { ...(d.truck?.up || {}) } }, driver = { ...f.driver, ...d.driver };
    if (d.v === 1) { // first version: single jobs. Keep money, truck and place; the trip in progress is dropped.
      S = { ...f, money: d.money, hour: d.hour, loc: d.loc, truck, driver, tutorial: false, stats: { ...f.stats, miles: d.stats?.miles || 0, earned: d.stats?.earned || 0 } };
      return true;
    }
    if (d.v !== 2) return false;
    S = { ...f, ...d, truck, driver, stats: { ...f.stats, ...d.stats }, look: { ...RIG_STOCK, ...(d.look || {}) }, owned: Array.isArray(d.owned) ? d.owned : [], cargo: Array.isArray(d.cargo) ? d.cargo : [], quests: { active: [], done: 0, ...(d.quests || {}) } };
    if (S.trip) { try {
      const T = S.trip; T.chain = repairChain(T.chain); T.path = joinLead(T.lead, T.chain); // roads may have been split since the save
      T.total = T.path[T.path.length - 1].mile; T.mile = Math.min(T.mile, T.total);
      T.nextTown = Math.max(1, T.path.findIndex(p => p.mile > T.mile + 0.01)); if (T.nextTown < 1 || T.path[T.nextTown].mile <= T.mile) T.nextTown = T.path.length - 1;
    } catch (_) { S.trip = null; } }
    return true;
  } catch (_) { return false; }
}

// ------------------------------------------------------------------ sound: generated SFX and music (public/sfx/), tiny synth fallback
// The AudioContext only exists after a user gesture (unlockAudio). Then every SFX file is fetched and decoded; a key whose
// file failed keeps its synth tone. Buses: master (mute) -> sfx bus (PREFS.sfx) and music bus (PREFS.music). The engine
// loop and the music are picked every frame by audioTick from the scene; the loops have their ends crossfaded at decode.
let AC = null, BUS = null;
const SND = {}, SND_LOADING = {};
const SFX_FILES = ['tap', 'cash', 'horn', 'horn-train', 'brake', 'unload', 'start', 'event', 'bad', 'fanfare', 'trophy', 'engine'];
const SFX_VOL = { tap: 0.35, cash: 0.9, horn: 0.5, 'horn-train': 0.4, brake: 0.6, unload: 0.55, start: 0.5, event: 0.5, bad: 0.45, fanfare: 0.6, trophy: 0.65 }; // evens out the files' loudness
const MUSIC_VOL = { title: 0.8, drive: 0.5 }, ENGINE_VOL = 0.28;
const sndUrl = (f) => `./sfx/${f}.mp3`;
function unlockAudio() {
  if (!AC) {
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      const master = AC.createGain(), sfxB = AC.createGain(), mus = AC.createGain();
      sfxB.connect(master); mus.connect(master); master.connect(AC.destination);
      BUS = { master, sfx: sfxB, mus }; applyVolumes();
      for (const f of SFX_FILES) loadSnd(f, f === 'engine');
    } catch (_) { AC = null; BUS = null; }
  }
  try { if (!document.hidden) AC?.resume?.()?.catch?.(() => {}); } catch (_) {}
}
function applyVolumes() {
  if (!BUS) return;
  const t = AC.currentTime, v = (g, x) => { try { g.gain.setTargetAtTime(x, t, 0.05); } catch (_) { g.gain.value = x; } };
  v(BUS.master, PREFS.mute ? 0 : 1); v(BUS.sfx, PREFS.sfx ?? 0.8); v(BUS.mus, PREFS.music ?? 0.5);
}
// fetch + decode one file into SND[name]; loop files get their last seconds crossfaded into the start so they loop cleanly
function loadSnd(name, loop = false) {
  if (!AC || SND[name] || SND_LOADING[name]) return SND_LOADING[name] || null;
  return (SND_LOADING[name] = (async () => {
    try {
      const r = await fetch(sndUrl(name), { mode: 'cors' });
      if (!r.ok) throw new Error(r.status);
      const data = await r.arrayBuffer();
      const buf = await new Promise((ok, no) => { const p = AC.decodeAudioData(data, ok, no); p?.catch?.(no); }); // callback form for old Safari
      SND[name] = loop ? loopBuf(trimBuf(buf, true), name === 'engine' ? 1.5 : 2.5) : trimBuf(buf, true);
    } catch (e) { SND[name] = null; console.warn('sound', name, e?.message || e); }
  })());
}
// cut leading silence (and trailing, for one-shots)
function trimBuf(b, tail) {
  try {
    const d = b.getChannelData(0), th = 0.004; let s = 0, e = d.length;
    while (s < d.length && Math.abs(d[s]) < th) s++;
    if (tail) while (e > s && Math.abs(d[e - 1]) < th) e--;
    s = Math.max(0, s - Math.round(b.sampleRate * 0.005)); e = Math.min(d.length, e + Math.round(b.sampleRate * 0.02));
    if (e - s < b.sampleRate * 0.05 || (s === 0 && e === d.length)) return b;
    const o = AC.createBuffer(b.numberOfChannels, e - s, b.sampleRate);
    for (let c = 0; c < b.numberOfChannels; c++) o.copyToChannel(b.getChannelData(c).subarray(s, e), c);
    return o;
  } catch (_) { return b; }
}
// equal-power crossfade of the tail into the head: the result loops with no click or gap
function loopBuf(b, sec) {
  try {
    const F = Math.min(Math.round(b.sampleRate * sec), Math.floor(b.length / 4)), n = b.length - F;
    const o = AC.createBuffer(b.numberOfChannels, n, b.sampleRate);
    for (let c = 0; c < b.numberOfChannels; c++) {
      const src = b.getChannelData(c), dst = o.getChannelData(c);
      dst.set(src.subarray(0, n));
      for (let i = 0; i < F; i++) { const k = i / F; dst[i] = src[i] * Math.sin(k * Math.PI / 2) + src[n + i] * Math.cos(k * Math.PI / 2); }
    }
    return o;
  } catch (_) { return b; }
}
function tone(f, t, type = 'square', vol = 0.06, delay = 0) {
  if (!AC || !BUS) return;
  const o = AC.createOscillator(), g = AC.createGain(), t0 = AC.currentTime + delay;
  o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t);
  o.connect(g); g.connect(BUS.sfx); o.start(t0); o.stop(t0 + t + 0.02);
}
const SYNTH = {
  tap: () => tone(660, 0.05, 'triangle', 0.05),
  horn: () => { tone(196, 0.5, 'sawtooth', 0.05); tone(247, 0.5, 'sawtooth', 0.04); },
  'horn-train': () => { tone(147, 0.8, 'sawtooth', 0.05); tone(185, 0.8, 'sawtooth', 0.045); tone(220, 0.8, 'sawtooth', 0.04); },
  cash: () => { tone(988, 0.08, 'square', 0.05); tone(1319, 0.25, 'square', 0.05, 0.08); },
  bad: () => { tone(220, 0.15, 'square', 0.05); tone(165, 0.3, 'square', 0.05, 0.12); },
  event: () => { tone(523, 0.08, 'triangle', 0.06); tone(784, 0.12, 'triangle', 0.06, 0.08); },
  brake: () => tone(90, 0.4, 'sawtooth', 0.03),
  unload: () => { for (let i = 0; i < 3; i++) tone(1046, 0.15, 'square', 0.03, i * 0.3); },
  start: () => { tone(55, 0.6, 'sawtooth', 0.05); tone(82, 0.5, 'sawtooth', 0.04, 0.4); },
  fanfare: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, i === 3 ? 0.5 : 0.14, 'triangle', 0.06, i * 0.13)),
  trophy: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.3, 'triangle', 0.05, i * 0.1)),
};
// play a sound now or after `delay` seconds. Silent while event previews simulate choices (G.sim)
function sfx(k, delay = 0) {
  if (G.sim || !AC || !BUS) return;
  if (k === 'horn' && S.look?.horns) k = 'horn-train';
  try {
    const b = SND[k];
    if (!b) { if (delay) setTimeout(() => sfx(k), delay * 1000); else SYNTH[k]?.(); return; }
    const s = AC.createBufferSource(), g = AC.createGain();
    s.buffer = b; g.gain.value = SFX_VOL[k] ?? 0.6; s.connect(g); g.connect(BUS.sfx); s.start(AC.currentTime + delay);
  } catch (_) {}
}
// a looping buffer through its own gain; fades in over `fade` seconds
function loopVoice(buf, bus, vol, fade) {
  const s = AC.createBufferSource(), g = AC.createGain(), t = AC.currentTime;
  s.buffer = buf; s.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + fade);
  s.connect(g); g.connect(bus); s.start(t);
  return { s, g };
}
function stopVoice(v, fade) {
  if (!v) return;
  try { const t = AC.currentTime; v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(v.g.gain.value, t); v.g.gain.linearRampToValueAtTime(0, t + fade); v.s.stop(t + fade + 0.05); } catch (_) {}
}
const AUD = { mus: null, musName: null, eng: null };
// every frame: which music and whether the engine should play. Music never stacks: one voice, the old one fades out
function audioTick() {
  if (!AC || !BUS || AC.state !== 'running') return;
  try {
    const want = G.scene === 'title' ? 'title' : G.scene === 'drive' && S.trip ? 'drive' : null;
    if (want !== AUD.musName) {
      if (want && SND[want] === undefined) loadSnd(want, true); // keep the old track until the new one is decoded
      else { stopVoice(AUD.mus, 1); AUD.mus = null; AUD.musName = want; if (want && SND[want]) AUD.mus = loopVoice(SND[want], BUS.mus, MUSIC_VOL[want], 1); }
    }
    const eng = G.scene === 'drive' && S.trip && !G.paused && !G.modal && !EDIT.active && SND.engine;
    if (eng && !AUD.eng) AUD.eng = loopVoice(SND.engine, BUS.sfx, ENGINE_VOL, 0.6);
    else if (!eng && AUD.eng) { stopVoice(AUD.eng, 0.4); AUD.eng = null; }
    if (AUD.eng) AUD.eng.s.playbackRate.setTargetAtTime(0.92 + 0.04 * Math.log2(G.warp || 1) + (S.trip.mph - 55) * 0.003 - (S.trip.slow ? 0.05 : 0), AC.currentTime, 0.3);
  } catch (_) {}
}
// the page went to the background (or RUN paused the game): stop all sound; back: carry on
function audioHidden(h) { try { if (!AC) return; if (h) AC.suspend().catch(() => {}); else AC.resume().catch(() => {}); } catch (_) {} }
document.addEventListener('visibilitychange', () => audioHidden(document.hidden));
addEventListener('pagehide', () => audioHidden(true));
// the first tap anywhere starts audio (title music plays as soon as the browser lets it)
addEventListener('pointerdown', () => unlockAudio(), { once: true, capture: true });
addEventListener('keydown', () => unlockAudio(), { once: true, capture: true });
function buzz() { if (G.sim) return; try { RundotGameAPI.triggerHapticAsync?.('light')?.catch?.(() => {}); } catch (_) {} }

// ------------------------------------------------------------------ market: what cities need, and the loads posted in each city
// Every city makes a few goods (MAKES) and needs a few others (S.market). A city's load board offers its own goods to
// the cities that need them. Delivering lowers that need; new needs show up as old ones are filled.
function newNeed(h, have) {
  const opts = GOODS.filter(g => !g.heavy && !MAKES[h].includes(g.id) && !have.includes(g.id));
  return { g: pick(opts).id, qty: 4 * rint(2, 6) }; // 8..24 pallets
}
function needsOf(h) {
  if (HUB[h]?.tiny) return townNeeds();
  let n = S.market[h];
  if (!n) n = S.market[h] = [];
  while (n.length < NEEDS_PER_CITY) n.push(newNeed(h, n.map(x => x.g)));
  return n;
}
function fulfill(h, g, qty) {
  if (HUB[h]?.tiny) return townFulfill(g, qty);
  const n = needsOf(h), i = n.findIndex(x => x.g === g);
  if (i >= 0) { n[i].qty -= qty; if (n[i].qty < 3) n.splice(i, 1); }
  needsOf(h);
}
// time limits from pickup: deliver before `early` hours for the full early bonus, before `due` to avoid a penalty
function orderTimes(miles, rush) {
  const t = etaH(miles, 62);
  return { early: Math.ceil(t * (rush ? 1.0 : 1.12) + (rush ? 2 : 4)), due: Math.ceil(t * (rush ? 1.35 : 1.7) + (rush ? 6 : 14)) };
}
function makeOrder(from, to, g, qty, rush) {
  const miles = Math.round(hubMiles(from, to));
  const pay = Math.round(qty * (miles * GOOD[g].rate * PAY_K + PALLET_FEE) * (rush ? 1.2 : 1) / 5) * 5;
  return { id: S.nextId++, from, to, g, qty, miles, pay, rush, ...orderTimes(hubCost(from, to), rush) };
}
// an easy-going load: no clock at all (no early bonus, no late penalty), for a bit less pay
function makeFlex(o) { o.flex = true; o.rush = false; o.early = o.due = null; o.pay = Math.round(o.pay * FLEX_PAY / 5) * 5; return o; }
const band = (m) => (m < 650 ? 0 : m < 1300 ? 1 : 2);
function boardOf(h) {
  const b = S.boards[h];
  if (b && S.hour < b.until) return guideLoads(b, h);
  const cands = [];
  for (const o of HUBS) if (o.id !== h) for (const n of needsOf(o.id)) if (MAKES[h].includes(n.g)) cands.push({ to: o.id, n, m: hubMiles(h, o.id) });
  shuffle(cands);
  const orders = [], perTo = {}, perBand = [0, 0, 0];
  for (const c of cands) {
    if (orders.length >= 8) break;
    const bd = band(c.m);
    if ((perTo[c.to] || 0) >= 2 || perBand[bd] >= 3) continue;
    perTo[c.to] = (perTo[c.to] || 0) + 1; perBand[bd]++;
    orders.push(makeOrder(h, c.to, c.n.g, Math.min(c.n.qty, rint(3, 14)), chance(0.22)));
  }
  // always a few general freight runs, so no city is a dead end
  const near = HUBS.filter(o => o.id !== h && hubMiles(h, o.id) < 1400 && !perTo[o.id]);
  while (orders.length < 6 && near.length) {
    const to = near.splice(Math.floor(Math.random() * near.length), 1)[0].id;
    orders.push(makeOrder(h, to, pick(MAKES[h]), rint(4, 12), chance(0.15)));
  }
  // heavy freight (new cars, heavy equipment) from the cities that make it: pays well, needs a bigger truck
  if (!firstTrip() && unl('shop')) for (const [g, from] of Object.entries(HEAVY_FROM)) if (from.includes(h)) {
    const far = HUBS.filter(o => o.id !== h && hubMiles(h, o.id) > 300 && hubMiles(h, o.id) < 1700);
    for (let i = rint(1, 2); i > 0 && far.length; i--) orders.push(makeOrder(h, far.splice(Math.floor(Math.random() * far.length), 1)[0].id, g, rint(8, 14), chance(0.15)));
  }
  // about a third of the board is easy-going, at least two loads
  for (const o of orders) if (!o.rush && chance(0.3)) makeFlex(o);
  for (const o of shuffle(orders.filter(o => !o.flex && !o.rush))) { if (orders.filter(x => x.flex).length >= 2) break; makeFlex(o); }
  addTownLoads(orders, h);
  orders.sort((a, b) => a.miles - b.miles);
  if ((S.lg?.rep ?? 50) >= REP_PICK && orders.length) { const o = pick(orders); o.pick = true; o.pay = Math.round(o.pay * 1.25 / 5) * 5; }
  return guideLoads(S.boards[h] = { orders, until: S.hour + BOARD_HOURS }, h);
}
function loadOrder(o) {
  const b = boardOf(S.loc);
  b.orders = b.orders.filter(x => x.id !== o.id);
  S.cargo.push({ ...o, earlyAt: o.flex ? null : S.hour + o.early, dueAt: o.flex ? null : S.hour + o.due, visit: S.visit, dmg: 0 });
  save();
}
function unloadOrder(o) {
  S.cargo = S.cargo.filter(x => x !== o);
  const { earlyAt, dueAt, visit, dmg, ...plain } = o;
  boardOf(S.loc).orders.push(plain); boardOf(S.loc).orders.sort((a, b) => a.miles - b.miles);
  save();
}
const canUnload = (o) => !S.trip && o.visit === S.visit && o.from === S.loc;
// what a delivery would pay if it arrived at hour t
function payAt(o, t) {
  let bonus = 0, pen = 0;
  const P = pace();
  if (o.flex || o.dueAt == null) { /* easy-going: no clock */ }
  else if (t <= o.dueAt) bonus = Math.round(o.pay * EARLY_MAX * clamp((o.dueAt - t) / Math.max(1, o.dueAt - o.earlyAt), 0, 1));
  else if (t > o.dueAt + P.grace) pen = -Math.round(o.pay * Math.min(LATE_MAX, (t - o.dueAt - P.grace) * P.late));
  const dmg = o.dmg ? -Math.round(o.pay * Math.min(0.5, o.dmg)) : 0;
  const fam = (S.family ?? 0) >= FAMILY_BONUS_AT ? Math.round(o.pay * FAMILY_BONUS) : 0;
  const extra = P.pay > 1 ? Math.round(o.pay * (P.pay - 1)) : 0;
  return { bonus, pen, dmg, fam, extra, total: o.pay + bonus + pen + dmg + fam + extra };
}
// what a load pays on time, with family pride and Hauler pay (the early bonus comes on top)
function surePay(o) { const r = payAt({ ...o, flex: true, dmg: 0 }, 0); return r.total; }
const earlyMax = (o) => Math.round(o.pay * EARLY_MAX);
const dueKey = (o) => o.dueAt ?? 1e9;
function timeTag(o, t = S.hour) {
  if (o.town) return '<span class="tg flex">🏗️ For Halfway · no clock</span>';
  if (o.flex || o.dueAt == null) return '<span class="tg flex">🌿 No clock</span>';
  const gr = pace().grace;
  if (t > o.dueAt && t <= o.dueAt + gr) return `<span class="tg ok">⏱️ grace period, ${dur(o.dueAt + gr - t)} left</span>`;
  if (t <= o.earlyAt) return `<span class="tg early">⚡ ${dur(o.earlyAt - t)} for full bonus</span>`;
  if (t <= o.dueAt) return `<span class="tg ok">⏱️ due in ${dur(o.dueAt - t)}</span>`;
  return `<span class="tg late">⏰ late ${dur(t - o.dueAt)}</span>`;
}

// ------------------------------------------------------------------ home, family, rig shops & side gigs
// Home and Mom's house fill the 🏠 family meter (high = pay bonus, low = homesick). Big Rig service centers are the only
// places that do full overhauls and install upgrades. Side gigs are posted on load boards and send you to set cities.
const SHOPS = ['LAX', 'DEN', 'DFW', 'CHI', 'ATL', 'NYC'];
const FAMILY_DECAY = 0.3;               // family meter per hour away (about 7 a day on Hauler, x pace drain)
const FAMILY_BONUS_AT = 60, FAMILY_BONUS = 0.10, HOMESICK_AT = 25;
const COND_WEAR = 0.006;                // rig condition % per mile
const MAX_GIGS = 2;
const SIGHTS = {
  STL: 'the Gateway Arch', NYC: 'Times Square', SFO: 'the Golden Gate Bridge', LAS: 'the Las Vegas Strip', MEM: 'Graceland',
  BNA: 'the Grand Ole Opry', DEN: 'Red Rocks', SEA: 'the Space Needle', CHI: 'the Bean', MSY: 'the French Quarter',
  DCA: 'the Lincoln Memorial', BOS: 'Fenway Park', FLG: 'the Grand Canyon', SAT: 'the Alamo', HOU: 'Space Center Houston',
  MIA: 'South Beach', LAX: 'the Hollywood sign', CLE: 'the Rock & Roll Hall of Fame', DTW: 'the Motown Museum',
  PHX: 'a real saguaro cactus', SLC: 'the Great Salt Lake', BIL: 'Little Bighorn', ATL: 'the aquarium', IND: 'the Speedway',
  SAN: 'the San Diego Zoo', MCI: 'real Kansas City barbecue', MSP: 'the Mall of America', PIT: 'the Duquesne Incline',
  OMA: 'the Henry Doorly Zoo', ABQ: 'the balloon fiesta grounds', DFW: 'the cowboys stadium', BOI: 'the Boise River',
};
const isShop = (h) => SHOPS.includes(h);
function famBump(n) { S.family = clamp((S.family ?? 80) + n, 0, 100); }
function ageFamily(h) { S.family = clamp((S.family ?? 80) - h * FAMILY_DECAY * pace().drain, 0, 100); }
function hubIcons(id) {
  return `${storyHub() === id ? (storyGoal().build != null ? '🏗️' : '📖') : ''}${id === S.home ? '🏠' : ''}${id === S.mom ? '👵' : ''}${isShop(id) ? '🔧' : ''}${gigCities().has(id) ? '🎟️' : ''}${via().includes(id) ? '📍' : ''}`;
}
function pickHome(id) {
  S.home = id;
  const far = HUBS.filter(h => h.id !== id && hubMiles(id, h.id) > 650 && hubMiles(id, h.id) < 1500);
  S.mom = (far.length ? pick(far) : pick(HUBS.filter(h => h.id !== id))).id;
  if (!S.stats.miles && !S.cargo.length) { S.loc = id; S.boards = {}; }
  S.family = 100;
  save();
}
function showHomePicker(then) {
  S.home = null;
  const list = [...HUBS].sort((a, b) => a.name.localeCompare(b.name));
  openModal(`<h2>🏠 Where's home?</h2>
    <p>Pick your home city. Your family lives there: stopping by keeps the 🏠 family meter up, and a happy family means <b>+10% pay</b> on every delivery. Mom lives a day or two's drive away.</p>
    <div class="homegrid">${list.map(h => `<button data-a="h:${h.id}">${h.name}<small>${h.st}${isShop(h.id) ? ' · 🔧' : ''}</small></button>`).join('')}</div>
    <div class="homesel">Tap a city. <small>🔧 = Big Rig service center</small></div>
    <div class="btns"><button class="primary" data-a="ok" disabled>Pick a home city</button></div>`, {
    ...Object.fromEntries(list.map(h => [`h:${h.id}`, (b) => {
      pickHome(h.id);
      document.querySelectorAll('.homegrid button').forEach(x => x.classList.toggle('on', x === b));
      document.querySelector('.homesel').innerHTML = `🏠 Home: <b>${h.name}, ${h.st}</b><br>👵 Mom lives in <b>${HUB[S.mom].name}, ${HUB[S.mom].st}</b>, ${Math.round(hubMiles(h.id, S.mom)).toLocaleString()} mi away`;
      const ok = document.querySelector('#modal [data-a="ok"]'); ok.disabled = false; ok.textContent = `Make ${h.name} home`;
    }])),
    ok: () => { if (!S.home) return; closeModal(); then(); },
  });
}

// ---- what unlocks when: new saves (S.unl) get the extras slowly, by game day; older saves keep everything.
// gigs from day 10 (one kind at a time), Rig Shop, truck dealer and upgrades on day 15, then one side quest every 5 days
const UNLOCKS = [
  { k: 'gigs', day: 10, icon: '🎟️', name: 'Side gigs', quiet: true }, // the gig walkthrough introduces them
  { k: 'ride', day: 12, icon: '🧒', name: 'Ride-along gigs', toast: 'New side gigs: ride-alongs. Give a family member a ride and show them the sights.' },
  { k: 'event', day: 14, icon: '💒', name: 'Family event gigs', toast: 'New side gigs: family events. Be in town for the party.' },
  { k: 'shop', day: 15, icon: '🎨', name: 'Rig Shop, truck dealer & upgrades', title: 'Time to fix up your rig!',
    text: "You've been hauling for two weeks, and you've earned it. The <b>🎨 Rig Shop</b> (paint, decals, chrome and more), the <b>🚛 truck dealer</b> and <b>🔧 garage upgrades</b> are open now. Find them under <b>More</b>. Upgrades and newer trucks save fuel and break down less, and a bigger truck can haul cars and heavy equipment.", btn: ['rig', '🎨 Open the Rig Shop'] },
  { k: 'show', day: 17, icon: '🏆', name: 'Big Rig Show gigs', toast: 'New side gigs: Big Rig Shows. Bring an upgraded truck and win $2,500.' },
  { k: 'story', day: 20, icon: '📖', name: "Grandpa's logbook", quiet: true }, // Mom's letter introduces it
  { k: 'mags', day: 25, icon: '🧲', name: 'State magnets & Missions', title: 'Collect a magnet from every state!',
    text: 'Truck stops and cities now sell a <b>🧲 fridge magnet</b> for their state ($8). Collect all 50 on your magnet board. The <b>🏁 Missions</b> board (in More and the Menu) tracks everything left to do, and each mission pays 10 ⭐.', btn: ['mags', '🧲 See the magnet board'] },
  { k: 'looks', day: 30, icon: '📸', name: 'Scenic lookouts', title: 'Scenic lookouts',
    text: "Some roads pass famous views. <b>Blue camera dots</b> on the map are lookouts: drive past one and you can pull over for a photo for your album. There are 25 to find for the Missions board." },
  { k: 'pie', day: 35, icon: '🥧', name: 'Pie hunt', title: 'The great pie hunt',
    text: 'Diners on the road now sometimes offer pie. Every state has its own favorites, and the menu shows which ones you haven\'t tried. Taste 15 kinds of pie for the Missions board.' },
];
const UNL = Object.fromEntries(UNLOCKS.map(u => [u.k, u]));
const unl = (k) => !S.unl || dayOf(S.hour) >= UNL[k].day;
const nextUnlock = () => S.unl ? UNLOCKS.find(u => !unl(u.k)) : null;
// on the city screen, introduce each newly unlocked thing once
function unlockTick() {
  if (!S.unl || G.modal || G.rig || G.sim || G.scene !== 'city' || S.trip || S.onb || !S.home || G.tab === 'cities') return;
  const seen = (S.unlSeen = S.unlSeen || []);
  const u = UNLOCKS.find(x => unl(x.k) && !seen.includes(x.k)); if (!u) return;
  seen.push(u.k); save();
  if (u.quiet) return;
  if (u.toast) { toast(`${u.icon} ${u.toast}`); return; }
  sfx('fanfare');
  const nx = nextUnlock();
  openModal(`<div class="evi">${u.icon}</div><h2>${u.title}</h2><p>${u.text}</p>${nx ? `<div class="sub">🔓 Next, on day ${nx.day}: ${nx.name}</div>` : ''}
    <div class="btns"><button data-a="ok">Later</button>${u.btn ? `<button class="primary" data-a="go">${u.btn[1]}</button>` : ''}</div>`, {
    ok: closeModal,
    go: () => { closeModal(); if (u.btn[0] === 'rig') openRig(); else if (u.btn[0] === 'mags') openMagnets(() => showCity()); },
  });
}
const gigKinds = () => ['visit', 'tour', 'visit', ...(unl('ride') ? ['ride', 'ride'] : []), ...(unl('event') ? ['event'] : []), ...(unl('show') ? ['show'] : [])];

// ---- side gigs
const GIG_ICON = { ride: '🧒', event: '💒', tour: '🧲', show: '🏆', visit: '🤝' };
function gigCities() {
  const s = new Set();
  for (const q of S.quests?.active || []) { for (const m of q.must || []) if (!q.seen.includes(m)) s.add(m); if (q.to && q.type !== 'tour' && q.type !== 'visit') s.add(q.to); }
  return s;
}
function between(from, to, n) {
  const d = hubMiles(from, to);
  const c = HUBS.filter(h => h.id !== from && h.id !== to && hubMiles(from, h.id) + hubMiles(h.id, to) < d * 1.45 + 200);
  return shuffle(c.filter(h => SIGHTS[h.id]).concat(c.filter(h => !SIGHTS[h.id]))).slice(0, n).map(h => h.id);
}
function tourMiles(from, stops, to) { const ch = bestChain(from, stops, to); return chainMiles(ch); }
const LOCAL_SIGHTS = ['the biggest diner in town', 'a minor-league ballgame', 'the county fair', 'the old train depot', 'the famous candy shop', 'the science museum'];
function makeGig(h) {
  const others = HUBS.filter(o => o.id !== h);
  const type = pick(S.unl ? gigKinds() : ['ride', 'ride', 'event', 'tour', 'show', 'visit']);
  const id = S.nextId++;
  if (type === 'ride') {
    const to = pick(others.filter(o => hubMiles(h, o.id) > 900)).id, must = between(h, to, 2);
    if (must.length < 2) return null;
    const who = pick([['nephew Sam', 'Your brother'], ['niece Maya', 'Your sister'], ['cousin Leo', 'Aunt Rita'], ['grandpa Joe', 'Your mom']]);
    const miles = tourMiles(h, must, to);
    return { id, type, icon: GIG_ICON.ride, from: h, to, must, seen: [], reward: Math.round((miles * 1.1 + 600) / 50) * 50, dueH: Math.ceil(etaH(miles) * 1.5 + 24),
      title: `Ride-along: ${who[0]} → ${HUB[to].name}`,
      text: `${who[1]} will pay you to drive ${who[0]} to ${HUB[to].name}. They really want to see ${must.map(m => `${m === S.mom ? 'your mom' : SIGHTS[m] || pick(LOCAL_SIGHTS)} in ${HUB[m].name}`).join(' and ')} on the way. Rides in the cab, no pallets.` };
  }
  if (type === 'event') {
    const to = pick(others.filter(o => hubMiles(h, o.id) < 1600)).id;
    const what = pick(["your cousin's wedding", "Grandma's 80th birthday", "your niece's graduation", 'the family reunion', "your best friend's barbecue"]);
    const start = Math.ceil(etaH(hubCost(h, to)) + rnd(12, 48));
    return { id, type, icon: GIG_ICON.event, from: h, to, must: [], seen: [], reward: 600, startH: start, endH: start + 20,
      title: `${what[0].toUpperCase() + what.slice(1)} in ${HUB[to].name}`,
      text: `Be in ${HUB[to].name} for ${what}. Show up during the party (a 20-hour window) for a cash gift, a full family meter and a big mood boost.` };
  }
  if (type === 'tour') {
    const must = shuffle(others.filter(o => hubMiles(h, o.id) < 1300).map(o => o.id)).slice(0, 3);
    const miles = tourMiles(h, must);
    return { id, type, icon: GIG_ICON.tour, from: h, must, seen: [], reward: Math.round((miles * 0.7 + 500) / 50) * 50, dueH: Math.ceil(etaH(miles) * 1.7 + 36),
      title: `Souvenir run: ${must.map(m => HUB[m].name).join(', ')}`,
      text: `Your kid collects fridge magnets. Get one from ${must.map(m => HUB[m].name).join(', ')} (any order) before the deadline.` };
  }
  if (type === 'show') {
    const to = pick(SHOPS.filter(s => s !== h));
    const start = Math.ceil(etaH(hubCost(h, to)) + rnd(18, 60));
    return { id, type, icon: GIG_ICON.show, from: h, to, must: [], seen: [], reward: 2500, startH: start, endH: start + 24,
      title: `Big Rig Show in ${HUB[to].name}`,
      text: `Enter your truck in the Big Rig Show in ${HUB[to].name}. Trucks with 2 or more upgrades compete for the $2,500 prize (others get $250 for showing up).` };
  }
  const to = pick(others.filter(o => hubMiles(h, o.id) < 1500)).id;
  const who = pick(['Your old army buddy', 'Your trucking school pal', 'An old friend from high school']);
  return { id, type: 'visit', icon: GIG_ICON.visit, from: h, must: [to], seen: [], reward: Math.round((hubMiles(h, to) * 0.5 + 400) / 50) * 50, dueH: Math.ceil(etaH(hubCost(h, to)) * 2 + 48),
    title: `Catch up in ${HUB[to].name}`, text: `${who} in ${HUB[to].name} still owes you money. Swing by before they skip town again.` };
}
function gigsOf(h) {
  if (!unl('gigs')) return [];
  const b = boardOf(h);
  if (!b.gigs) { b.gigs = []; const n = chance(0.35) ? 0 : chance(0.5) ? 1 : 2; for (let i = 0; i < n; i++) { const g = makeGig(h); if (g) b.gigs.push(g); } }
  return b.gigs;
}
function acceptGig(g) {
  if (S.quests.active.length >= MAX_GIGS) return toast(`You can only take ${MAX_GIGS} side gigs at a time.`);
  const b = boardOf(S.loc); b.gigs = b.gigs.filter(x => x.id !== g.id);
  const q = { ...g, seen: [] };
  if (q.dueH) q.dueAt = S.hour + q.dueH;
  if (q.startH) { q.startAt = S.hour + q.startH; q.endAt = S.hour + q.endH; }
  S.quests.active.push(q); save(); sfx('cash');
  toast(`${q.icon} Gig accepted`);
}
function gigStatus(q) {
  const left = (q.must || []).filter(m => !q.seen.includes(m));
  const parts = [];
  if (left.length) parts.push(`still to visit: ${left.map(m => HUB[m].name).join(', ')}`);
  if (q.type === 'ride') parts.push(`then drop off in ${HUB[q.to].name}`);
  if (q.startAt) parts.push(S.hour < q.startAt ? `starts ${when(q.startAt)}` : `on now until ${when(q.endAt)}`);
  if (q.dueAt) parts.push(S.hour <= q.dueAt ? `due in ${dur(q.dueAt - S.hour)}` : `late (half pay)`);
  return parts.join(' · ');
}
// you reached or passed through city h: progress gigs, return messages to show
function visitHub(h) {
  storyCheck('city', h); G.gigWait = null;
  if (S.via?.includes(h)) { S.via = S.via.filter(x => x !== h); G.cr = null; }
  const msgs = [];
  if (!S.quests) return msgs;
  for (const q of [...S.quests.active]) {
    if (q.must.includes(h) && !q.seen.includes(h)) {
      q.seen.push(h);
      if (q.type === 'ride') msgs.push(`${q.icon} Your passenger loved ${SIGHTS[h] || HUB[h].name}!`);
      if (q.type === 'tour') msgs.push(`🧲 Got a ${HUB[h].name} magnet (${q.seen.length}/${q.must.length}).`);
    }
    const allSeen = q.must.every(m => q.seen.includes(m));
    if ((q.type === 'tour' || q.type === 'visit') && allSeen) msgs.push(finishGig(q));
    else if (q.type === 'ride' && h === q.to) {
      if (allSeen) msgs.push(finishGig(q));
      else msgs.push(`${q.icon} Not yet! They still want to see ${q.must.filter(m => !q.seen.includes(m)).map(m => SIGHTS[m] || HUB[m].name).join(' and ')}.`);
    } else if ((q.type === 'event' || q.type === 'show') && h === q.to) {
      if (S.hour >= q.startAt && S.hour <= q.endAt) { passTime(3); msgs.push(finishGig(q)); }
      else if (S.hour < q.startAt) {
        if (S.trip && q.startAt - S.hour <= 12) { G.gigWait = q; msgs.push(`${q.icon} You're early for ${q.title[0].toLowerCase() + q.title.slice(1)}: it starts at ${clock(q.startAt)}, in ${hm(q.startAt - S.hour)}. Wait for it, then keep driving?`); }
        else msgs.push(`${q.icon} You're early for ${q.title[0].toLowerCase() + q.title.slice(1)}. It starts ${when(q.startAt)}. Wait here (end your trip and use ⏳ Wait) or come back.`);
      }
    }
  }
  return msgs;
}
function finishGig(q) {
  S.quests.active = S.quests.active.filter(x => x !== q);
  S.quests.done = (S.quests.done || 0) + 1; track('gig_done', { kind: q.kind || q.type || '', n: S.quests.done });
  let pay = q.reward, extra = '';
  if (q.dueAt && S.hour > q.dueAt) { pay = Math.round(pay / 2); extra = ' (late, half pay)'; }
  if (q.type === 'show') {
    const ups = Object.keys(S.truck.up).length;
    if (ups >= 2) extra = ` Your rig with ${ups} upgrades took first prize!`; else { pay = 250; extra = ' The judges wanted more upgrades, but you got $250 for entering.'; }
  }
  if (q.type === 'event') { famBump(100); mood(40); S.driver.fatigue = clamp(S.driver.fatigue - 20, 0, 100); }
  if (q.type === 'ride') { famBump(25); mood(15); }
  gain('bonus', pay); S.stats.earned += pay;
  col().gigs[q.type] = (col().gigs[q.type] || 0) + 1; checkMissions();
  sfx('cash');
  return `🎟️ <b>${q.title}</b> done! +${money(pay)}${extra}`;
}
// gigs that ran out of time
function expireGigs() {
  if (!S.quests) return;
  for (const q of [...S.quests.active]) {
    const gone = (q.endAt && S.hour > q.endAt) || ((q.type === 'tour' || q.type === 'visit') && q.dueAt && S.hour > q.dueAt + 24);
    if (!gone) continue;
    S.quests.active = S.quests.active.filter(x => x !== q);
    if (q.type === 'event') famBump(-30);
    toast(`${q.icon} Missed: ${q.title}`);
  }
}
// ---- day off: a whole day in a city. You rest up, the family doesn't miss you, and the clocks on your loads,
// gigs and the weekly board all wait for you.
const HOME_DAYS = ['Pancakes for breakfast, then the whole family goes to the park. You push the swings until your arms hurt.',
  'You fire up the grill in the backyard. The neighbors come over and everyone stays until the fireflies come out.',
  'Movie day on the couch with a giant bowl of popcorn. Nobody changes out of their pajamas.',
  'You take the kids fishing at the lake. Nobody catches anything, and it is the best day ever.'];
const MOM_DAYS = ["Mom makes her famous pancakes and shows you every photo album she owns. Twice.",
  "You fix Mom's squeaky porch swing, then sit on it together with lemonade all afternoon.",
  "Mom teaches you her pie recipe. Yours doesn't turn out like hers. She eats it anyway."];
const TOWN_DAYS = [(n) => `You find a little lake outside ${n} and fish all afternoon. You catch one tiny fish and let it go.`,
  (n) => `The ${n} minor league team is playing tonight. You eat a hot dog and almost catch a foul ball.`,
  (n) => `You sleep until noon, then find a diner in ${n} with eleven kinds of pie. You try three.`,
  (n) => `You walk around ${n}, mail a postcard to the family, and take a long nap in the park.`];
function dayOff(then) {
  const h = S.loc, home = h === S.home, mom = h === S.mom, name = HUB[h].name;
  const fuelNeed = tankMax() - S.truck.fuel, fuelCost = Math.round(fuelNeed * priceAt(HUB[h].st));
  const stay = home || mom ? 0 : 120, cost = stay + fuelCost;
  openModal(`<div class="evi">🌴</div><h2>Take a day off?</h2>
    <p>Spend a whole day off the road in ${name}${home ? ' with your family' : mom ? ' with Mom' : ''}.</p>
    <div class="offl"><div>☕ Awake → 100 · 🙂 Mood → 100${fuelNeed > 3 ? ` · ⛽ tank filled (${money(fuelCost)})` : ''}</div>
    <div>🏠 ${home ? 'Family → 100' : mom ? 'Family +50' : "Family doesn't drop while you're off"}</div>
    <div>⏸️ Your loads, gigs and the weekly board all wait. Nothing gets later.</div>
    <div>📋 A new load board is posted tomorrow.</div></div>
    <div class="btns"><button data-a="no">Not now</button><button class="primary" data-a="yes">Take the day (${cost ? money(cost) : 'free'})</button></div>`, {
    no: () => { closeModal(); then(); },
    yes: () => {
      S.money -= cost; S.hour += 24;
      for (const o of S.cargo) if (o.dueAt != null) { o.earlyAt += 24; o.dueAt += 24; }
      for (const q of S.quests.active) if (q.dueAt) q.dueAt += 24;
      if (S.lg) { S.lg.end += 24; for (const n of S.lg.npcs) for (const p of n.pays) if (p.t > S.hour - 24) p.t += 24; }
      S.driver.fatigue = 0; S.driver.mood = 100; S.truck.fuel = tankMax();
      if (home) S.family = 100; else if (mom) famBump(50);
      S.boards[h] = null; expireGigs(); const msgs = checkEventsHere(); save(); sfx('horn');
      const story = home ? pick(HOME_DAYS) : mom ? pick(MOM_DAYS) : SIGHTS[h] && chance(0.6) ? `You sleep in, then spend the afternoon at ${SIGHTS[h]}. You mail a postcard home.` : pick(TOWN_DAYS)(name);
      openModal(`<div class="evi">${home ? '🏡' : mom ? '🥧' : '🌴'}</div><h2>A day off in ${name}</h2><p>${story}</p>${msgs.map(m => `<p>${m}</p>`).join('')}
        <div class="sub">${when(S.hour)} · rested, happy and ready to roll.</div><div class="btns"><button class="primary" data-a="ok">Back to work</button></div>`, { ok: () => { closeModal(); then(); } });
    },
  });
}
// home and Mom's house, when you pass through or end a trip there
function familyStop(h, onRoad, then) {
  const home = h === S.home, momOk = h === S.mom && (S.momAt == null || S.hour - S.momAt > 96);
  if (!home && h !== S.mom) return then();
  const gift = 250;
  const opts = home
    ? [['night', '🛏️ Sleep at home tonight', 'Free, 8h · awake → 100, mood → 100, family → 100'], ['hello', '🍽️ Dinner with the family', '1.5h · family +45, mood +20, awake +10'], ...(onRoad ? [['wave', '👋 Honk and keep driving', 'Family +10']] : [])]
    : [['mom', '🥧 Visit Mom', `2h · home cooking, family +50, mood +25${momOk ? `, she slips you ${gift}` : ''}`], ...(onRoad ? [['wave', '👋 Call her from the road', 'Family +5']] : [['skip', 'Not today', '']])];
  openModal(`<div class="evi">${home ? '🏠' : '👵'}</div><h2>${home ? 'Home sweet home' : "Mom's house"}</h2>
    <p>${home ? `You're in ${HUB[h].name}. The family is waiting.` : `Mom lives right here in ${HUB[h].name}. She'll be hurt if you drive past.`}</p>
    <div class="opts">${opts.map(o => `<button class="opt choice" data-a="${o[0]}"><span class="ot">${o[1]}${o[2] ? `<small>${o[2]}</small>` : ''}</span></button>`).join('')}</div>`, {
    night: () => { passTime(8); S.driver.fatigue = 0; S.driver.mood = 100; S.family = 100; closeModal(); save(); toast('🏠 A night at home. You feel brand new.'); then(); },
    hello: () => { passTime(1.5); famBump(45); mood(20); tired(-10); closeModal(); save(); toast('🍽️ Dinner with the family'); then(); },
    mom: () => { passTime(2); famBump(50); mood(25); tired(-15); if (momOk) { gain('bonus', gift); S.momAt = S.hour; } closeModal(); save(); toast(momOk ? `👵 Mom made pot roast and slipped you ${gift}` : '👵 Mom made pot roast'); then(); },
    wave: () => { famBump(home ? 10 : 5); closeModal(); then(); },
    skip: () => { closeModal(); then(); },
  });
}
function showMsgs(msgs, h, then) {
  if (!msgs.length) return then();
  openModal(`<div class="evi">🎟️</div><h2>${HUB[h].name}</h2>${msgs.map(m => `<p>${m}</p>`).join('')}<div class="btns"><button class="primary" data-a="ok">OK</button></div>`, { ok: () => { closeModal(); then(); } });
}

// ------------------------------------------------------------------ trip
function startTrip(chain, mph) {
  const path = buildPath(chain);
  S.visit++;
  S.trip = {
    chain, path, mph, mile: 0, total: path[path.length - 1].mile, start: S.hour, from: chain[0],
    nextTown: 1, stopNext: false, nextEvent: rnd(100, 200) * pace().ev, slow: null, drops: [],
    ledger: { fuel: 0, food: 0, sleep: 0, fines: 0, repairs: 0, other: 0, bonus: 0 }, log: [], seen: {},
  };
  if (firstTrip()) { const n = gstep(); S.trip.gentle = true; S.trip.nextEvent = n === 2 ? Math.min(110, S.trip.total * 0.35) : 1e9; if (n < 2) funnel(n ? 10 : 6); }
  else if (S.onb && S.home) S.onb = 0;
  S.tutorial = false; G.plan = null; G.follow = true; G.warp = 1;
  setScene('drive'); save(); sfx('start'); sfx('horn', 1.8);
  toast(`Rolling out of ${HUB[chain[0]].name} ${S.cargo.length ? `with ${loadNow()} pallets` : 'empty'}`);
}
// ---- change route mid-trip. The truck keeps going to the next junction or city ahead, or turns around to the
// last one behind, then follows the new route. T.lead holds the towns from where you changed to that node.
const isNodeT = (t) => !!(t.hub || t.jn);
function leadTo(T, back) {
  const pos = posAt(T.path, T.mile), i = pos.i, A = T.path[i - 1], B = T.path[i];
  const f = clamp((T.mile - A.mile) / Math.max(0.001, B.mile - A.mile), 0, 1), em = A.emile + (B.emile - A.emile) * f;
  const here = { name: 'here', st: (f < 0.5 ? A : B).st, ll: [A.ll[0] + (B.ll[0] - A.ll[0]) * f, A.ll[1] + (B.ll[1] - A.ll[1]) * f], p: pos.p, mile: 0, emile: 0, hw: B.hw, slow: B.slow };
  const lead = [here];
  if (!back) { for (let k = i; k < T.path.length; k++) { const t = T.path[k]; lead.push({ ...t, mile: t.mile - T.mile, emile: t.emile - em }); if (isNodeT(t)) break; } }
  else { for (let k = i - 1; k >= 0; k--) { const t = T.path[k], nx = T.path[k + 1]; lead.push({ ...t, mile: T.mile - t.mile, emile: em - t.emile, hw: nx.hw, slow: nx.slow }); if (isNodeT(t)) break; } }
  const end = lead[lead.length - 1];
  return isNodeT(end) ? { lead, node: end.hub || end.jn, miles: end.mile } : null;
}
function joinLead(lead, chain) {
  if (!lead?.length) return buildPath(chain);
  if (chain.length < 2) return lead.map(t => ({ ...t }));
  const L = lead[lead.length - 1];
  return [...lead, ...buildPath(chain).slice(1).map(t => ({ ...t, mile: t.mile + L.mile, emile: t.emile + L.emile }))];
}
function openReroute() {
  const T = S.trip; if (!T || G.modal || G.scene !== 'drive') return;
  const f = leadTo(T, false), b = leadTo(T, true);
  if (!f) return;
  G.plan = { chain: [f.node], custom: true, mph: T.mph, from: f.node, lead: f.lead, re: { f, b, back: false } };
  setScene('plan');
}
function applyReroute(P) {
  const T = S.trip;
  T.chain = P.chain; T.lead = P.lead; T.path = joinLead(T.lead, T.chain);
  T.mile = 0; T.total = T.path[T.path.length - 1].mile; T.nextTown = 1; T.stopNext = false; T.mph = P.mph; T.nextEvent = rnd(60, 140) * pace().ev;
  G.plan = null; G.follow = true; setScene('drive'); save();
  toast(`🗺️ New route to ${nodeName(T.chain[T.chain.length - 1])}${P.re.back ? ' (turning around)' : ''}`);
}
function spend(kind, amt) { S.money -= amt; if (S.trip) S.trip.ledger[kind] = (S.trip.ledger[kind] || 0) + amt; }
function gain(kind, amt) { S.money += amt; if (S.trip) S.trip.ledger[kind] = (S.trip.ledger[kind] || 0) - amt; }
function passTime(h) { S.hour += h; ageFamily(h); }

function simDrive(dh) {
  const T = S.trip; if (!T || G.modal) return;
  let mph = T.mph;
  if ((S.truck.cond ?? 100) < 15) mph = Math.min(mph, 45);
  if (T.path[Math.min(T.nextTown, T.path.length - 1)]?.slow) mph = Math.min(mph, SLOW_MPH);
  if (T.slow) { mph *= T.slow.f; T.slow.h -= dh; if (T.slow.h <= 0) T.slow = null; }
  const dm = mph * dh;
  const step = Math.min(dm, T.total - T.mile);
  T.mile += step;
  const used = dh * (step / Math.max(0.0001, dm));
  S.hour += used; ageFamily(used);
  S.truck.cond = Math.max(0, (S.truck.cond ?? 100) - step * COND_WEAR * model().wear * (T.mph === 75 ? 1.25 : 1));
  S.stats.miles += step; dcAdd('miles', step);
  S.truck.fuel -= step / mpgOf(T.mph);
  S.truck.tires = Math.max(0, S.truck.tires - step * TIRE_WEAR * SPEEDS[T.mph].tire * (S.truck.up.tires ? 0.6 : 1));
  const D = S.driver;
  const pk = pace().drain, rp = rigPerks(S.look);
  D.fatigue = clamp(D.fatigue + FATIGUE_PER_HR * pk * rp.fatigue * dh * (D.mood < 30 ? 1.25 : 1) * (isNight(S.hour) ? 1.15 : 1), 0, 100);
  D.mood = clamp(D.mood - dh * pk * rp.mood * (S.truck.up.cb ? 0.6 : 1.1) * ((S.family ?? 80) < HOMESICK_AT ? 2 : 1), 0, 100);

  if (S.truck.fuel <= 0) { S.truck.fuel = 0; return showEvent(EV_OUT_OF_FUEL()); }
  if (D.fatigue >= 100) return showEvent(EV_DOZE());

  // passing towns and cities
  while (T.nextTown < T.path.length && T.path[T.nextTown].mile <= T.mile + 0.01) {
    const town = T.path[T.nextTown++];
    const nx = T.path[T.nextTown];
    const hwMsg = nx && nx.hw !== town.hw ? (nx.slow ? `onto ${nx.hw}: two-lane, 55 mph max` : `onto ${nx.hw}`) : '';
    if (hwMsg && !town.hub) toast('🛣️ ' + hwMsg[0].toUpperCase() + hwMsg.slice(1));
    const last = T.nextTown >= T.path.length;
    if (!town.hub) storyCheck('town', town.name);
    if (town.hub) {
      const h = town.hub, msgs = visitHub(h);
      if (last || S.cargo.some(o => o.to === h)) return hubStop(h, last, msgs);
      if (h === S.home || h === S.mom) return showMsgs(msgs, h, () => familyStop(h, true, () => {}));
      if (msgs.length) return gigStop(h, msgs);
      toast(`${town.name}, ${town.st}${hwMsg ? ` · 🛣️ ${hwMsg}` : ""}`);
    }
    let reason = stopReason(town);
    if (reason === 'fuel' && !T.stopNext && pace().autoFuel) { autoFuel(town); reason = stopReason(town); }
    if (T.stopNext || reason) { T.stopNext = false; updatePad(); return openStop(town, reason); }
    save();
  }
  if (!T.gentle) { // named lookouts along the route
    const L = tripLooks(T).find(l => !T.lkSeen?.[l.id] && l.mile <= T.mile);
    if (L) { (T.lkSeen = T.lkSeen || {})[L.id] = 1; const lo = lookPts().find(x => x.id === L.id);
      if (col().looks[L.id] && storyGoal()?.look !== L.id) toast(`📸 Passing ${lo.name} (you stopped here before)`); else return showEvent(lookoutEvent(lo)); }
  }
  if (T.mile >= T.nextEvent && T.total - T.mile > 25) {
    // wide-open country out west is often just quiet road; after any event there's a long calm stretch
    const k = pace().ev, rg = region(), west = T.path[Math.max(0, T.nextTown - 1)].ll[1] < -100;
    T.nextEvent = T.mile + rnd(150, 300) * k;
    if (!T.gentle && !rg.city && (west || rg.desert) && chance(0.5)) { if (chance(0.6)) toast(pick(CALM)); return; }
    if (T.gentle) { T.nextEvent = 1e9; return showEvent(EVENTS.find(e => e.gentle).make()); }
    const ev = rollEvent();
    if (ev) { T.nextEvent = T.mile + rnd(250, 400) * k; return showEvent(ev); }
  }
}
// Chill pace: fill the tank without stopping the game
function autoFuel(town) {
  const need = tankMax() - S.truck.fuel, cost = need * fuelAt(town.st, town.hub);
  spend('fuel', cost); S.truck.fuel = tankMax(); passTime(0.4); save();
  toast(`⛽ Filled up in ${town.name}: ${Math.round(need)} gal, ${money(cost)}`);
}
// should we suggest a stop at this town? (fuel won't reach the one after, or the driver is fried)
function stopReason(town) {
  const T = S.trip, nxt = T.path[T.nextTown], nxt2 = T.path[T.nextTown + 1];
  const range = S.truck.fuel * mpgOf(T.mph);
  if (nxt && range < (nxt2 ? nxt2.mile : nxt.mile) - town.mile + 20) return 'fuel';
  if (S.driver.fatigue >= TIRED_AT && !T.seen['tired' + Math.floor(T.mile / 60)]) { T.seen['tired' + Math.floor(T.mile / 60)] = 1; return 'tired'; }
  return null;
}
function deliver(o) {
  const r = { o, ...payAt(o, S.hour) };
  S.money += r.total; S.stats.earned += r.total; S.stats.drops++; S.stats.pallets += o.qty;
  if ([3, 5, 10, 25, 50, 100, 200, 500].includes(S.stats.drops)) track('drops_milestone', { drops: S.stats.drops, trips: S.stats.trips || 0 });
  dcAdd('drops', 1); dcAdd('earn', r.total); dcAdd('pallets', o.qty); dcAdd('city', 1, o.to);
  if (o.earlyAt != null && S.hour <= o.earlyAt) S.stats.early++;
  if (r.pen < 0) S.stats.late++;
  S.cargo = S.cargo.filter(x => x !== o);
  fulfill(o.to, o.g, o.qty);
  S.trip?.drops.push(r);
  return r;
}
function dropRows(rows) {
  return `<table class="ledger">${rows.map(r => {
    const g = GOOD[r.o.g];
    return `<tr><td>${g.icon} ${r.o.qty} pallets ${g.name} → ${HUB[r.o.to].name}</td><td>${money(r.o.pay)}</td></tr>`
      + (r.bonus ? `<tr class="sm"><td>⚡ Early bonus</td><td class="pos">+${money(r.bonus)}</td></tr>` : '')
      + (r.pen ? `<tr class="sm"><td>⏰ Late penalty</td><td class="neg">${money(r.pen)}</td></tr>` : '')
      + (r.dmg ? `<tr class="sm"><td>💥 Damaged cargo</td><td class="neg">${money(r.dmg)}</td></tr>` : '')
      + (r.fam ? `<tr class="sm"><td>🏠 Family pride</td><td class="pos">+${money(r.fam)}</td></tr>` : '')
      + (r.extra ? `<tr class="sm"><td>🔥 Hauler pay</td><td class="pos">+${money(r.extra)}</td></tr>` : '');
  }).join('')}<tr class="tot"><td>Paid</td><td class="pos">${money(rows.reduce((a, r) => a + r.total, 0))}</td></tr></table>`;
}
// reached a city on the route: unload anything for it; at the end of the route the trip ends here
function gigStop(h, msgs) {
  const q = G.gigWait;
  openModal(`<div class="evi">🎟️</div><h2>${HUB[h].name}</h2>${msgs.map(m => `<p>${m}</p>`).join('')}
    <div class="btns"><button data-a="stay">Stop here & look for loads</button>${q ? `<button data-a="go">Skip it</button><button class="primary" data-a="wait">⏳ Wait ${hm(q.startAt - S.hour)} for it</button>` : '<button class="primary" data-a="go">Keep driving</button>'}</div>`,
    { go: closeModal, stay: () => { closeModal(); endTrip(h); }, wait: () => gigWaitFor(h) });
}
// wait in town for a gig that starts soon, do it, then drive on
function gigWaitFor(h) {
  const q = G.gigWait; G.gigWait = null; closeModal(); if (!q) return;
  const w = Math.max(0, q.startAt - S.hour); passTime(w); S.driver.fatigue = clamp(S.driver.fatigue - w * 6, 0, 100);
  passTime(3); const m = finishGig(q); save(); updateHUD();
  showMsgs([m], h, () => {});
}
function hubStop(h, last, msgs = []) {
  const here = S.cargo.filter(o => o.to === h);
  const rows = here.map(deliver);
  if (rows.length) { passTime(UNLOAD_H); if (!last) { sfx('brake'); sfx('unload', 0.7); sfx('cash', 1.7); } if (S.trip.gentle) funnel(7); }
  save();
  if (last) return endTrip(h, msgs, rows.length > 0);
  const nd = nextDrop(), fam = h === S.home || h === S.mom, g = S.trip.gentle && rows.length;
  openModal(`<div class="evi">${g ? '🎉' : '📦'}</div><h2>${g && S.stats.drops === rows.length ? 'Your first delivery!' : `Unloaded in ${HUB[h].name}`}</h2>${dropRows(rows)}${msgs.map(m => `<p>${m}</p>`).join('')}
    <div class="sub" style="margin-top:8px">${S.cargo.length ? `${loadNow()} pallets still aboard${nd ? ` · next drop: ${nd.name}` : ''}` : 'Your trailer is empty now.'}</div>
    <div class="btns">${g ? '' : '<button data-a="stay">Stop here & look for loads</button>'}${G.gigWait && !g ? `<button data-a="wait">⏳ Wait ${hm(G.gigWait.startAt - S.hour)} for the gig</button>` : ''}<button class="primary${g ? ' nudge' : ''}" data-a="go">${g ? `On to ${nd ? nd.name : 'the next stop'}` : 'Keep driving'}</button></div>`,
    { go: () => { closeModal(); if (fam) familyStop(h, true, () => {}); else midRouteAd('drop'); }, stay: () => { closeModal(); endTrip(h); }, wait: () => gigWaitFor(h) });
}
// the next place you mean to stop (a drop, a gig city or the end of the route) and the clock time you'd get there
function nextStop() {
  const T = S.trip; if (!T) return null;
  const gigs = gigCities(), last = T.chain[T.chain.length - 1];
  for (let i = T.nextTown; i < T.path.length; i++) { const p = T.path[i]; if (p.hub && (S.cargo.some(o => o.to === p.hub) || gigs.has(p.hub) || (p.hub === last && i === T.path.length - 1))) return p; }
  return T.path[T.path.length - 1];
}
function stopEta(p = nextStop()) {
  const T = S.trip; if (!T || !p) return null;
  const prev = T.path[Math.max(0, T.nextTown - 1)], rem = Math.max(0, p.emile - (prev.emile + (T.mile - prev.mile)));
  const slowX = T.slow ? Math.max(0, T.slow.h) * (1 - T.slow.f) : 0;
  return { p, t: S.hour + driveH(rem, T.mph).h + slowX, mi: Math.max(0, p.mile - T.mile) };
}
const hm = (h) => { h = Math.abs(h); return h < 1 ? Math.max(1, Math.round(h * 60)) + ' min' : (Math.round(h * 2) / 2) + 'h'; };
// a clock time, with the day only when it isn't today
const at = (t) => dayOf(t) === dayOf(S.hour) ? clock(t) : `Day ${dayOf(t)} ${clock(t)}`;
function nextDrop() {
  const T = S.trip; if (!T) return null;
  for (let i = T.nextTown; i < T.path.length; i++) { const p = T.path[i]; if (p.hub && S.cargo.some(o => o.to === p.hub)) return p; }
  return null;
}
// rewarded ad on the trip summary: double pay up to $1,500, +50% above that. Only where RUN can show ads
// (its app); on the web and on F12 the button never appears. #fakead in a dev URL fakes a finished ad.
const AD_FAKE = import.meta.env.DEV && location.hash.includes('fakead');
// ---- Road Stars: the premium currency. Earned for a top-3 week on the board and for reputation; bought with RUN Bits
// (real money, RUN only); on F12 (no real money) traded for cash. Spent on: getting an ordered part now, a fresh load
// board, and a 24-hour video pass (anything that asks for a video just happens).
const ON_F12 = import.meta.env.MODE === 'pwa';
const STAR_PRIZES = [10, 6, 3];                         // 1st, 2nd, 3rd on the weekly board
const repStars = (r) => Math.floor(r / 25);             // each week: 0-4 for your reputation
const STAR_COST = { now: 4, board: 2, pass: 8 };
// real-money packs: items in rundot/shop.config.json pinned to RUN's price ladder; each grants the 'road_stars'
// entitlement, which claimStars() moves into S.stars (also at boot, so a purchase that finished while the game was closed still lands)
const STAR_PACKS = [
  { id: 'road_stars_5', stars: 5, usd: 0.99, label: 'A few stars' },
  { id: 'road_stars_30', stars: 30, usd: 4.99, label: 'Glovebox of stars', bonus: '+20%' },
  { id: 'road_stars_65', stars: 65, usd: 9.99, label: 'Trailer of stars', bonus: '+30%' },
  { id: 'road_stars_140', stars: 140, usd: 19.99, label: 'Convoy of stars', bonus: 'Best value +40%' },
];
const STAR_ENT = 'road_stars';
const CASH_PER_STAR = 1500, CASH_TRADES = [1, 5, 10];   // F12 only
const stars = () => S.stars || 0;
const passOn = () => (S.adPass || 0) > Date.now();
function addStars(n) { if (n > 0) { S.stars = stars() + n; hudKey = ''; } }
// pay stars for something; if short, open the stars screen
function spendStars(n, what) {
  if (stars() < n) { openStars(`You need ${n - stars()} more ⭐ for ${what}.`); return false; }
  S.stars = stars() - n; hudKey = ''; save(); updateHUD(); return true;
}
function openStars(note, back) {
  if (!G.modal || !document.querySelector('#modal [data-a^="pk:"]')) track('stars_shop_open', { stars: stars(), scene: G.scene });
  const pass = passOn(), left = pass ? Math.ceil((S.adPass - Date.now()) / 3600e3) : 0;
  const shop = ON_F12
    ? `<div class="lbl">Trade cash for stars</div><div class="opts">${CASH_TRADES.map(n => `<button class="opt" data-a="cash:${n}" ${S.money < n * CASH_PER_STAR ? 'disabled' : ''}><span class="oi">⭐</span><span class="ot">${n} Road Star${n > 1 ? 's' : ''}</span><span class="oc">${money(n * CASH_PER_STAR)}</span></button>`).join('')}</div>`
    : `<div class="lbl">Get more stars</div>${S.paidOnce ? '' : '<div class="tip first">🎁 <b>First purchase: double stars!</b> Any pack, once.</div>'}<div class="opts">${STAR_PACKS.map(p => `<button class="opt" data-a="pk:${p.id}"><span class="oi">⭐</span><span class="ot">${p.stars} Road Stars<small>${p.label}${p.bonus ? ' · ' + p.bonus : ''}</small></span><span class="oc" data-price="${p.id}">$${p.usd.toFixed(2)}</span></button>`).join('')}</div>`;
  openModal(`<div class="evi">⭐</div><h2>Road Stars: ${stars()}</h2>
    ${note ? `<div class="tip">${note}</div>` : ''}
    <p>Earn them by finishing <b>1st, 2nd or 3rd</b> on the weekly board (${STAR_PRIZES.join(', ')} ⭐) and for your <b>reputation</b> with dispatch (up to ${repStars(100)} ⭐ a week).</p>
    <div class="lbl">Spend them on</div>
    <div class="opts">
      <button class="opt" data-a="pass" ${pass ? 'disabled' : ''}><span class="oi">⏩</span><span class="ot">No videos for 24 hours<small>${pass ? `On for ${left} more hour${left > 1 ? 's' : ''}: anything that asks for a video just happens` : 'Anything that asks for a video just happens, free'}</small></span><span class="oc">${pass ? 'On' : '⭐ ' + STAR_COST.pass}</span></button>
      <div class="opt ro"><span class="oi">📦</span><span class="ot">Get an ordered part now<small>No waiting for tomorrow, fitted where you are</small></span><span class="oc">⭐ ${STAR_COST.now}</span></div>
      <div class="opt ro"><span class="oi">🔄</span><span class="ot">Fresh load board<small>New loads in this city right away</small></span><span class="oc">⭐ ${STAR_COST.board}</span></div>
    </div>
    ${shop}
    <div class="btns"><button class="primary" data-a="x">Close</button></div>`, {
    x: () => { closeModal(); back?.(); },
    pass: () => { if (passOn()) return; if (stars() < STAR_COST.pass) return openStars(`You need ${STAR_COST.pass - stars()} more ⭐ for the video pass.`, back); S.stars -= STAR_COST.pass; S.adPass = Date.now() + 24 * 3600e3; save(); hudKey = ''; updateHUD(); sfx('fanfare'); toast('⏩ No videos for 24 hours!'); openStars('', back); },
    ...Object.fromEntries(CASH_TRADES.map(n => [`cash:${n}`, () => { if (S.money < n * CASH_PER_STAR) return; S.money -= n * CASH_PER_STAR; addStars(n); save(); updateHUD(); sfx('cash'); toast(`⭐ +${n} Road Star${n > 1 ? 's' : ''}`); openStars('', back); }])),
    ...Object.fromEntries(STAR_PACKS.map(p => [`pk:${p.id}`, () => buyStars(p, back)])),
  });
  starPrices();
}
async function buyStars(p, back) {
  // one idempotency key per intended purchase, kept until it finishes, so a retry can never charge twice
  S.buyKey = S.buyKey || {}; const key = S.buyKey[p.id] || (S.buyKey[p.id] = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`)); save();
  try {
    const res = await RundotGameAPI.shop.purchase(p.id, key);
    if (res?.success) {
      delete S.buyKey[p.id]; save();
      track('stars_pack_purchased', { pack: p.id, usd: p.usd, stars: p.stars, first: S.paidOnce ? 0 : 1 });
      const got = await claimStars();
      if (!got) toast('⭐ Thanks! Your stars are on the way. They show up in a moment.');
      return openStars('', back);
    }
    delete S.buyKey[p.id]; save(); // the player closed checkout: nothing was charged
  } catch (e) {
    const m = String(e?.code || e?.message || e);
    track('stars_pack_failed', { pack: p.id, why: m.slice(0, 60) });
    if (m.includes('USER_CANCELLED')) { delete S.buyKey[p.id]; save(); return; }
    if (m.includes('pending')) return toast('Your purchase is still being confirmed. Try again in a little while.');
    if (m.includes('unavailable')) { delete S.buyKey[p.id]; save(); return toast('Purchases are not available here.'); }
    toast('The purchase did not go through. Try again in a moment.');
  }
}
// move bought stars (the 'road_stars' entitlement) into the save. Returns how many arrived.
let claiming = false;
async function claimStars() {
  if (ON_F12 || claiming) return 0; claiming = true;
  try {
    const q = await RundotGameAPI.entitlements.getQuantity(STAR_ENT);
    if (!(q > 0)) return 0;
    let got = 0;
    await RundotGameAPI.entitlements.consumeEntitlement(STAR_ENT, q, () => { got = q; addStars(q); save(); updateHUD(); }, 'Road Stars to save');
    if (got && !S.paidOnce) { S.paidOnce = 1; addStars(got); save(); updateHUD(); got *= 2; }
    if (got) { sfx('fanfare'); toast(`⭐ +${got} Road Stars!`); }
    return got;
  } catch (_) { return 0; } finally { claiming = false; }
}
// show the store's local prices when the catalog has them
async function starPrices() {
  if (ON_F12) return;
  try {
    const cat = await RundotGameAPI.shop.getCatalog();
    for (const it of cat?.items || []) { const el = document.querySelector(`#modal [data-price="${it.itemId}"]`), dp = it.directPurchase; if (el && dp) el.textContent = dp.displayPrice || (dp.nominalUsd ? '$' + dp.nominalUsd : el.textContent); }
  } catch (_) {}
}
// a fresh load board in this city (gigs posted here stay)
// is a rewarded video ready? cached for 20s since screens redraw often; shows every .adgo button on screen when it is
let adOk = { t: 0, v: false };
function adShow(root = document) {
  const go = (ok) => { if (ok) root.querySelectorAll('.adgo').forEach(b => b.classList.remove('gone')); };
  if (Date.now() - adOk.t < 20e3) return go(adOk.v);
  adReady().then(v => { adOk = { t: Date.now(), v }; go(v); });
}
// watch a rewarded video for a placement; true when the reward was earned
async function adFor(id, name, extra = {}) {
  const ok = await adWatch(id, name);
  if (!ok) { toast('The video did not finish, so nothing changed.'); return false; }
  track('rewarded_ad_complete', { reward: id, ...extra }); return true;
}
// a light interstitial during a drive, at a natural pause: when you tap Keep driving after a truck stop or a drop on the way
// (never at the end of a trip, where the payday video is offered). Not in training, not in the first 5 minutes of a session,
// at most one every 10 real minutes counting rewarded videos, never with the video pass. The drive waits while it shows.
const INT_GAP = 10 * 60e3;
async function midRouteAd(where) {
  const now = Date.now();
  if (G.sim || passOn() || S.onb || !S.trip || (S.stats.trips || 0) < 2 || now - SESSION_T0 < 5 * 60e3 || now - (G.lastAd || 0) < INT_GAP) return;
  try {
    if (RundotGameAPI.system?.getEnvironment?.()?.capabilities?.ads === false) return;
    if (!(await RundotGameAPI.ads.isInterstitialAdReadyAsync())) return;
    G.lastAd = Date.now(); const was = G.paused; G.paused = true; updatePad();
    try {
      const shown = await RundotGameAPI.ads.showInterstitialAd({ adDisplayId: 'mid_route', adDisplayName: 'Mid-route break' });
      if (shown) track('interstitial_shown', { placement: 'mid_route', where, trips: S.stats.trips || 0 });
    } finally { G.paused = was; updatePad(); last = performance.now(); }
  } catch (_) {}
}
function freshBoard(ad) {
  if (!ad && !spendStars(STAR_COST.board, 'a fresh load board')) return;
  const old = S.boards[S.loc]; delete S.boards[S.loc]; const nb = boardOf(S.loc); if (old?.gigs) nb.gigs = old.gigs;
  sfx('cash'); save(); toast('🔄 New loads are posted!'); closePick(); showCity();
}
const adBoost = (earned) => Math.round(earned <= 1500 ? earned : earned * 0.5);
async function adReady() {
  if (AD_FAKE || passOn()) return true;
  try { if (RundotGameAPI.system?.getEnvironment?.()?.capabilities?.ads === false) return false; return !!(await RundotGameAPI.ads.isRewardedAdReadyAsync()); } catch (_) { return false; }
}
async function adWatch(id, name) {
  if (passOn()) { toast('⏩ Video pass: no video needed'); return true; }
  if (AD_FAKE) { await new Promise(r => setTimeout(r, 600)); return true; }
  try { const ok = !!(await RundotGameAPI.ads.showRewardedAdAsync({ adDisplayId: id, adDisplayName: name })); G.lastAd = Date.now(); return ok; } catch (_) { return false; }
}
function offerPaydayAd(earned, costs) {
  const boost = adBoost(earned), el = document.querySelector('#modal .adbox');
  if (!el || boost <= 0) return;
  adReady().then(ok => {
    if (!ok || !el.isConnected) return;
    el.innerHTML = `<button class="adb" data-ad="1">📺 Watch a short ad: <b>${earned <= 1500 ? 'double your pay' : '+50% pay'}</b><span>+${money(boost)}</span></button>`;
    el.classList.remove('gone');
    el.querySelector('button').onclick = async (e) => {
      const b = e.currentTarget; if (b.disabled) return; b.disabled = true; unlockAudio(); sfx('tap');
      const was = G.paused; G.paused = true;
      const got = await adWatch('payday_boost', 'Payday boost');
      G.paused = was;
      if (!got) { b.disabled = false; toast('No bonus this time. The ad has to play to the end.'); return; }
      S.money += boost; S.stats.earned += boost; G.boosted = true; save(); sfx('cash'); updateHUD();
      try { RundotGameAPI.analytics.recordCustomEvent('rewarded_ad_complete', { reward: 'payday_boost', amount: boost }); } catch (_) {}
      el.innerHTML = `<div class="adok">✅ +${money(boost)} added. Thanks for watching!</div>`;
      const n = document.querySelector('#modal .net b'); if (n) { const p = earned - costs + boost; n.textContent = money(p); n.className = p >= 0 ? 'pos' : 'neg'; }
    };
  });
}
function endTrip(h, msgs = [], unloaded = false) {
  const T = S.trip;
  S.loc = h;
  const L = T.ledger, costs = L.fuel + L.food + L.sleep + L.fines + L.repairs + L.other - (L.bonus || 0);
  const earned = T.drops.reduce((a, r) => a + r.total, 0);
  const tripHours = S.hour - T.start;
  S.stats.trips = (S.stats.trips || 0) + 1;
  track('trip_complete', { trips: S.stats.trips, drops: T.drops.length, earned: Math.round(earned), profit: Math.round(earned - costs), miles: Math.round(T.mile), hours: Math.round(tripHours), truck: S.truck.model || 'stock', league: S.lg?.div ?? 0, week: S.lg?.wk ?? 0 });
  S.trip = null; G.follow = false; G.tab = 'loads'; G.sel = null;
  save(); sfx('brake'); if (unloaded) sfx('unload', 0.7);
  if (T.gentle && earned > 0) { S.gt = gstep() + 1; save(); G.pdCost = costs; if (S.gt < GUIDE.length) return guidePayday(h, T, earned, unloaded ? 1.8 : 0.9); return firstPayday(h, T, earned, unloaded ? 1.8 : 0.9); }
  if (earned) sfx('cash', unloaded ? 1.7 : 0.9);
  const costRows = [['⛽ Fuel', L.fuel], ['🍔 Food & showers', L.food], ['🛏️ Lodging', L.sleep], ['🚓 Tickets & fines', L.fines], ['🔧 Repairs & tows', L.repairs], ['🧾 Other', L.other - (L.bonus || 0)]].filter(r => Math.round(r[1]) !== 0);
  openModal(`
    <canvas class="shot" data-k="dock"></canvas>
    <h2>🏁 ${HUB[h].name}, ${HUB[h].st}</h2>
    <div class="sub">${when(S.hour)} · this trip took ${dur(tripHours)}</div>
    ${msgs.map(m => `<p>${m}</p>`).join('')}
    ${T.drops.length ? `<h3>Delivered this trip</h3>${dropRows(T.drops)}` : '<p>No deliveries this trip.</p>'}
    ${costRows.length ? `<h3>Spent on the road</h3><table class="ledger">${costRows.map(r => `<tr><td>${r[0]}</td><td class="neg">${money(-r[1])}</td></tr>`).join('')}</table>` : ''}
    <div class="net">Trip profit: <b class="${earned - costs >= 0 ? 'pos' : 'neg'}">${money(earned - costs)}</b></div>
    <div class="adbox gone"></div>
    ${S.cargo.length ? `<div class="tip">Still in your trailer: ${cargoLine()}</div>` : ''}
    <div class="btns"><button class="primary" data-a="ok">Loads in ${HUB[h].name}</button></div>`,
    { ok: () => { closeModal(); setScene('city'); rivalArrive(h, () => familyStop(h, false, () => showCity())); } });
  G.boosted = false;
  runShots();
  if (earned > 0) offerPaydayAd(earned, costs);
}
// paydays after training runs 1 and 2: short, then straight to the next guided load
function guidePayday(h, T, profit, delay = 0) {
  const n = S.gt; if (n === 1) funnel(8);
  const next = n === 1 ? 'Next: a load back to <b>Chicago</b> on the same road.' : 'Next: <b>two loads in one trip</b>, both down I-65. One drive, two paydays.';
  openModal(`<div class="evi">${n === 1 ? '🎉' : '👍'}</div><h2>${n === 1 ? 'First delivery done!' : 'Run 2 done!'}</h2>
    <div class="payday">+<span id="pdv">$0</span></div>
    <div class="sub" style="text-align:center">Training run ${n} of ${GUIDE.length} · ${HUB[h].name}, ${HUB[h].st}${T.drops.some(r => r.bonus) ? ' · ⚡ early bonus' : ''}${G.pdCost > 0 ? `<br>Fuel and food on the road: ${money(-G.pdCost)}` : ''}</div>
    <p>${n === 1 ? 'You picked a load, planned the route and delivered it early. That is the whole job!' : 'Same road, other way. Every city ships some goods and needs others.'} ${next}</p>
    <div class="btns"><button class="primary nudge" data-a="ok">Next load 📦</button></div>`, {
    ok: () => { closeModal(); setScene('city'); },
  });
  sfx('fanfare', delay);
  const el = $('pdv'), t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / 1000); if (!el.isConnected) return; el.textContent = money(Math.round(profit * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step); setTimeout(() => { if (el.isConnected) el.textContent = money(Math.round(profit)); }, 1200);
}
function firstPayday(h, T, profit, delay = 0) {
  funnel(8);
  const conf = Array.from({ length: 18 }, (_, i) => `<i style="left:${(i * 53) % 100}%;animation-delay:${(i % 6) * 0.18}s">${['🎉', '💵', '⭐'][i % 3]}</i>`).join('');
  openModal(`<div class="confetti">${conf}</div><div class="evi">🏁</div><h2>Training done!</h2>
    <div class="payday">+<span id="pdv">$0</span></div>
    <div class="sub" style="text-align:center">${T.drops.length} deliver${T.drops.length === 1 ? 'y' : 'ies'} · ${HUB[h].name}, ${HUB[h].st}${T.drops.some(r => r.bonus) ? ' · ⚡ early bonus' : ''}${G.pdCost > 0 ? `<br>Fuel and food on the road: ${money(-G.pdCost)}` : ''}</div>
    <p>That's the job: <b>fill the trailer with loads for cities on one road</b>, drop them off, and beat the clock. Bigger loads and longer runs pay more. Grandpa Joe would be proud.</p>
    <p>One more thing: <b>where's home?</b> Your family there gives you <b>+10%</b> on every delivery while they're happy.</p>
    <div class="btns"><button class="primary nudge" data-a="ok">🏠 Pick my home city</button></div>`, {
    ok: () => { closeModal(); showHomePicker(() => { funnel(9); dailyReward(() => setScene('city')); }); },
  });
  sfx('fanfare', delay);
  const el = $('pdv'), t0 = performance.now();
  const step = (t) => { const k = Math.min(1, (t - t0) / 1200); if (!el.isConnected) return; el.textContent = money(Math.round(profit * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step); setTimeout(() => { if (el.isConnected) el.textContent = money(Math.round(profit)); }, 1400);
}
function cargoLine() {
  const by = {};
  for (const o of S.cargo) by[o.to] = (by[o.to] || 0) + o.qty;
  return Object.entries(by).map(([h, q]) => `${q} → ${HUB[h].name}`).join(', ');
}

// ------------------------------------------------------------------ stops
function openStop(town, reason, again) {
  if (!again) {
    if (S.stats.stops == null) S.stats.stops = S.stats.drops > 3 ? 4 : 0; // older saves see the walkthrough soon
    S.stats.stops++;
    if (S.stats.stops >= 5 && !S.coach?.mis && !firstTrip() && unl('mags')) return misTour(() => openStop(town, reason, true), town);
  }
  const mst = magStates(town.st, town.hub);
  const T = S.trip, price = fuelAt(town.st, town.hub), need = tankMax() - S.truck.fuel, fuelCost = need * price;
  const big = !!town.hub;
  const D = S.driver, t = S.truck;
  // garage: small towns have a roadside mechanic, cities a garage, service centers do overhauls and upgrades
  const shop = big && isShop(town.hub), cond = Math.round(t.cond ?? 100);
  const fixTo = shop ? 100 : big ? 60 : 50, fixH = shop ? 4 : 2, fixCost = Math.round((fixTo - cond) * (shop ? 22 : 18) + (shop ? 150 : 80));
  const garageName = shop ? 'Big Rig service center' : big ? 'City garage' : 'Roadside mechanic';
  const garageTip = shop ? 'Full overhauls and every upgrade are done here.'
    : `${big ? 'City garages patch the rig up to 60%' : 'A small-town mechanic can patch the rig up to 50%'}. Full overhauls and upgrades only at Big Rig service centers: ${SHOPS.map(x => HUB[x].name).join(', ')}.`;
  const head = reason === 'fuel' ? `<div class="warn">⛽ Fuel won't reach the next truck stop.</div>`
    : reason === 'tired' ? `<div class="warn">😴 You're worn out. Better rest soon.</div>` : '';
  const nextPrices = T.path.slice(T.nextTown, T.nextTown + 4).filter(t => t.st && t.st !== town.st).map(t => t.st);
  const cheaper = [...new Set(nextPrices)].map(st => `${st} $${priceAt(st).toFixed(2)}`).join(' · ');
  const opts = [
    { k: 'fuel', icon: '⛽', n: 'Fill up', c: fuelCost, h: 0.4, ok: need > 3, d: `${Math.round(need)} gal` },
    { k: 'eat', icon: '🍳', n: 'Hot meal', c: 16, h: 0.75, ok: true, d: 'Mood +15, awake +8' },
    { k: 'shower', icon: '🚿', n: 'Shower', c: 14, h: 0.4, ok: true, d: 'Mood +10' },
    { k: 'nap', icon: '💤', n: 'Power nap', c: 0, h: 2, ok: true, d: 'Awake +30' },
    { k: 'cab', icon: '🛌', n: 'Sleep in cab', c: 0, h: 8, ok: true, d: S.truck.up.sleeper ? 'Fully rested, mood +15' : 'Rested, a bit cramped' },
    { k: 'motel', icon: '🏨', n: 'Motel', c: big ? 95 : 65, h: 8, ok: true, d: 'Fully rested, mood +20' },
    { k: 'tires', g: 1, icon: '🛞', n: 'New tires', c: tireCost(), h: 1.5, ok: t.tires < 70, d: `${Math.round(t.tires)}% → 100%` },
    { k: 'fix', g: 1, icon: '🔧', n: shop ? 'Full overhaul' : 'Patch-up', c: fixCost, h: fixH, ok: cond < fixTo - 2, d: `Rig ${cond}% → ${fixTo}%` },
  ].filter(o => o.ok);
  const sel = new Set(reason === 'tired' ? ['cab'] : []);
  if (reason === 'fuel' || S.truck.fuel < tankMax() * 0.4) sel.add('fuel');
  const nd = nextDrop();
  const after = () => { // what your stats will be after the picked options
    const a = { fuel: t.fuel, tires: t.tires, fat: D.fatigue, mood: D.mood, cond, money: S.money };
    for (const o of opts) if (sel.has(o.k)) {
      a.money -= o.c;
      if (o.k === 'fuel') a.fuel = tankMax();
      if (o.k === 'eat') { a.mood += 15; a.fat -= 8; }
      if (o.k === 'shower') a.mood += 10;
      if (o.k === 'nap') a.fat -= 30;
      if (o.k === 'cab') { a.fat = t.up.sleeper ? 0 : 15; a.mood += t.up.sleeper ? 15 : -5; }
      if (o.k === 'motel') { a.fat = 0; a.mood += 20; }
      if (o.k === 'tires') a.tires = 100;
      if (o.k === 'fix') a.cond = fixTo;
    }
    a.fat = clamp(a.fat, 0, 100); a.mood = clamp(a.mood, 0, 100);
    return a;
  };
  const pc = (v) => Math.round(v) + '%';
  const col = (v, inv) => { const bad = inv ? v > 75 : v < 25, mid = inv ? v > 50 : v < 50; return bad ? '#e8322e' : mid ? '#f0a020' : '#2bb36b'; };
  const row = (lbl, now, then, inv) => `<div class="st"><span>${lbl}</span><span class="gb"><i style="width:${clamp(then, 0, 100)}%;background:${col(then, inv)}"></i></span><span class="v">${Math.round(now) !== Math.round(then) ? `${pc(now)} <em>→ ${pc(then)}</em>` : pc(now)}</span></div>`;
  const statsBox = () => {
    const a = after(), extra = [], fine = [];
    if (t.tires < 40 || a.tires !== t.tires) extra.push(row('Tires', t.tires, a.tires)); else fine.push('tires');
    if (cond < 40 || a.cond !== cond) extra.push(row('Rig', cond, a.cond)); else fine.push('rig');
    if (S.home && (S.family ?? 0) < HOMESICK_AT) extra.push(row('Family', S.family ?? 0, S.family ?? 0)); else if (S.home) fine.push('family');
    return `<div class="stats3">${row('Fuel', t.fuel / tankMax() * 100, a.fuel / tankMax() * 100)}${row('Awake', 100 - D.fatigue, 100 - a.fat)}${row('Mood', D.mood, a.mood)}${extra.join('')}
      ${fine.length ? `<div class="okline">${fine.join(', ').replace(/^./, x => x.toUpperCase()).replace(/, ([^,]*)$/, ' and $1')} ${fine.length > 1 ? 'are' : 'is'} fine.</div>` : ''}</div>`;
  };
  const tile = (o) => `<button class="tile ${sel.has(o.k) ? 'on' : ''}" data-a="t:${o.k}"><span class="n">${o.icon} ${o.n}</span><span class="e">${o.d || ''}</span><span class="p"><b>${o.c ? money(o.c) : 'free'}</b><span>${dur(o.h)}</span></span></button>`;
  const render = () => {
    let c = 0, h = 0; for (const o of opts) if (sel.has(o.k)) { c += o.c; h += o.h; }
    const fix = opts.filter(o => o.g);
    return `<canvas class="shot sm" data-k="truckstop"></canvas><h2>${big ? '🏙️' : '🛻'} ${town.name}, ${town.st}</h2>
      <div class="sub">${big ? 'Big city truck stop' : 'Truck stop off ' + T.path[T.nextTown - 1].hw} · diesel $${price.toFixed(2)}${cheaper ? `<br>Ahead: ${cheaper}` : ''}</div>
      ${head}
      ${magRow(mst)}
      ${statsBox()}
      <div class="tiles">${opts.filter(o => !o.g).map(tile).join('')}</div>
      ${need > 10 && fuelCost >= 40 && !G.freeFuel ? `<button class="adrow adgo${adOk.v ? '' : ' gone'}" data-a="adfuel"><b>📺 Free fill-up</b><span>Watch a video, fill the tank for $0 (saves ${money(fuelCost)})</span></button>` : ''}
      ${fix.length ? `<div class="lbl">🔧 ${garageName}</div><div class="tiles">${fix.map(tile).join('')}</div>${shop ? '' : `<div class="sub gtip">Full overhauls and upgrades only at Big Rig service centers.</div>`}` : `<div class="mech">🔧 ${garageName} · nothing to fix</div>`}
      ${shop && unl('shop') ? `<div class="lbl">Upgrades</div><div class="opts">${UPGRADES.map(u => `<button class="opt ${t.up[u.id] ? 'owned' : ''}" data-a="u:${u.id}" ${t.up[u.id] || partOf(u.id) || S.money < u.cost ? 'disabled' : ''}><span class="oi">${u.icon}</span><span class="ot">${u.name}<small>${u.desc}</small></span><span class="oc">${t.up[u.id] ? '✔ owned' : money(u.cost)}<small>buy now</small></span></button>`).join('')}</div>` : ''}
      <div class="mfoot"><div class="sum">${sel.size ? `This stop<b>${c ? '-' + money(c) : 'free'} · ${dur(h)}</b>` : 'Pick what you need'}</div>${big ? '<button data-a="end">End trip here</button>' : ''}<button class="primary" data-a="go">${sel.size ? 'Do it & drive on' : 'Keep driving'}</button></div>`;
  };
  const doIt = () => {
    const msg = [];
    for (const o of opts) if (sel.has(o.k)) {
      if (o.k === 'fuel') { spend('fuel', o.c); S.truck.fuel = tankMax(); msg.push('tank full'); }
      if (o.k === 'eat') { spend('food', o.c); D.mood = clamp(D.mood + 15, 0, 100); D.fatigue = clamp(D.fatigue - 8, 0, 100); msg.push('fed'); }
      if (o.k === 'shower') { spend('food', o.c); D.mood = clamp(D.mood + 10, 0, 100); msg.push('fresh'); }
      if (o.k === 'nap') { D.fatigue = clamp(D.fatigue - 30, 0, 100); msg.push('napped'); }
      if (o.k === 'cab') { D.fatigue = S.truck.up.sleeper ? 0 : 15; D.mood = clamp(D.mood + (S.truck.up.sleeper ? 15 : -5), 0, 100); msg.push('slept'); }
      if (o.k === 'motel') { spend('sleep', o.c); D.fatigue = 0; D.mood = clamp(D.mood + 20, 0, 100); msg.push('slept'); }
      if (o.k === 'tires') { spend('repairs', o.c); S.truck.tires = 100; msg.push('new tires'); }
      if (o.k === 'fix') { spend('repairs', o.c); S.truck.cond = fixTo; msg.push(shop ? 'overhauled' : 'patched up'); }
      passTime(o.h);
    }
    closeModal(); save();
    return msg;
  };
  G.freeFuel = false;
  const acts = {
    adfuel: async (b) => { b.disabled = true; if (!(await adFor('free_fuel', 'Free fill-up', { amount: Math.round(fuelCost) }))) { b.disabled = false; return; }
      S.truck.fuel = tankMax(); G.freeFuel = true; sel.delete('fuel'); const fo = opts.find(o => o.k === 'fuel'); if (fo) { fo.c = 0; fo.ok = false; fo.d = 'full'; } passTime(0.4); save(); sfx('cash'); toast('⛽ Tank full, on the house!'); redraw(); },
    go: () => { const h0 = S.hour, cab = sel.has('cab'), msg = doIt(); const done = () => { if (msg.length) toast(`${msg.join(', ')} · ${clock(S.hour)}`); midRouteAd('stop'); }; if (cab) sleepScene(h0, S.hour, done); else done(); },
    end: () => { doIt(); endTrip(town.hub); },
  };
  const redraw = () => { const b = $('modal').querySelector('.box'), y = b.scrollTop, shot = b.querySelector('canvas.shot'); b.innerHTML = render(); if (shot) b.querySelector('canvas.shot')?.replaceWith(shot); b.scrollTop = y; };
  const box0 = () => $('modal').querySelector('.box')?.classList.add('stopbox');
  Object.assign(acts, magActs(mst, () => redraw()));
  if (shop) for (const u of UPGRADES) acts['u:' + u.id] = () => {
    if (t.up[u.id] || partOf(u.id) || S.money < u.cost) return;
    spend('repairs', u.cost); t.up[u.id] = 1; track('upgrade_bought', { item: u.id, cost: u.cost, where: 'stop' }); sfx('cash'); save(); toast(`${u.icon} ${u.name} installed!`); checkMissions(); redraw();
  };
  for (const o of opts) acts['t:' + o.k] = () => {
    if (sel.has(o.k)) sel.delete(o.k); else {
      sel.add(o.k);
      if (o.k === 'cab') { sel.delete('motel'); sel.delete('nap'); }
      if (o.k === 'motel') { sel.delete('cab'); sel.delete('nap'); }
      if (o.k === 'nap') { sel.delete('cab'); sel.delete('motel'); }
    }
    sfx('tap'); redraw();
  };
  openModal(render(), acts); box0(); runShots(); adShow($('modal'));
}
const tireCost = () => Math.round((100 - S.truck.tires) * 14 + 150);

// ------------------------------------------------------------------ events
// Each event: { icon, title, text, choices: [{ label, sub, fn -> result text }] }
const D_ = () => S.driver, T_ = () => S.trip;
function hasCargo(flag) { return S.cargo.some(o => GOOD[o.g][flag]); }
function damage(flag, x) { const c = S.cargo.filter(o => !flag || GOOD[o.g][flag]); if (!c.length) return false; const o = pick(c); o.dmg = (o.dmg || 0) + x; return true; }
function mood(n) { S.driver.mood = clamp(S.driver.mood + n, 0, 100); }
// how fast you're going and the limit on this road (two-lane US roads are 55)
function speedNow() { const T = S.trip, slowRd = !!T.path[Math.min(T.nextTown, T.path.length - 1)]?.slow, lim = slowRd ? 55 : 65; return { act: slowRd ? Math.min(T.mph, 55) : T.mph, lim }; }
function tired(n) { S.driver.fatigue = clamp(S.driver.fatigue + n, 0, 100); }
function delay(h) { passTime(h); }
function slow(f, h) { S.trip.slow = { f, h }; }
function curState() { const T = S.trip; return T.path[Math.max(0, T.nextTown - 1)].st; }
function region() {
  const T = S.trip, p = T.path[Math.max(0, T.nextTown - 1)];
  const [lat, lon] = p.ll;
  return { mountain: lon < -104.5 && lon > -122 && lat > 35 && !(lon < -114 && lat < 36.5), desert: lon < -105 && lat < 37, south: lat < 34, north: lat > 42, city: !!p.hub };
}

function EV_OUT_OF_FUEL() {
  return {
    icon: '⛽', title: 'Out of fuel!', text: 'The engine sputters and dies on the shoulder. You should have stopped back there.',
    choices: [{ label: 'Call for a fuel delivery', sub: '$180 + 40 gal · 2h', fn: () => { spend('repairs', 180); spend('fuel', 40 * priceAt(curState()) * 1.3); S.truck.fuel = 40; delay(2); mood(-10); return 'A service truck tops you off with 40 gallons. Pricey, but you are rolling again.'; } }],
  };
}
function EV_DOZE() {
  return {
    icon: '😵', title: 'Rumble strip!', text: 'Your eyes close for a second and the rumble strip jolts you awake. You need sleep, now.',
    choices: [{ label: 'Pull onto the shoulder and sleep', sub: '6h, free', fn: () => { delay(6); S.driver.fatigue = 20; mood(-12); return 'You sleep badly with trucks roaring past, but you are safe.'; } }],
  };
}

const CALM = ['🌄 Wide open road. Nothing but sky.', '🎶 A good song comes on the radio. You turn it up.', '🐄 A field of cows watches you roll by.',
  '☕ The coffee is still warm. Life is good.', '🌾 Miles of quiet road ahead.', '🦅 A hawk circles high over the highway.', '🌵 Not another car for miles.', '🚂 A long freight train runs next to you for a while.'];
const EVENTS = [
  { w: () => ((S.truck.cond ?? 100) < 40 ? 1.4 * model().brk : 0), make: () => ({
    icon: '🌡️', title: 'Engine overheating', text: 'The temperature needle is in the red and steam is curling from the hood. Your rig is overdue for a real overhaul.',
    choices: [
      { label: 'Get towed to a shop', sub: '$650 · 3h · condition +15', fn: () => { spend('repairs', 650); delay(3); S.truck.cond = Math.min(100, S.truck.cond + 15); return 'A roadside shop patches it up. Get a full overhaul at a Big Rig service center soon.'; } },
      { label: 'Let it cool and nurse it along', sub: 'slow for a while', fn: () => { delay(1); slow(0.6, 3); S.truck.cond = Math.max(0, S.truck.cond - 5); mood(-8); return 'You crawl along with the windows down and the heater blasting to pull heat off the engine.'; } },
    ] }) },
  { w: () => 1.2, make: () => ({
    icon: '🚧', title: 'Construction zone', text: 'Orange barrels as far as you can see. Traffic is crawling.',
    choices: [
      { label: 'Wait it out', sub: 'about 1h', fn: () => { delay(rnd(0.6, 1.4)); mood(-5); return 'You creep through one lane at 10 mph. At least the flaggers waved.'; } },
      { label: 'Take the detour', sub: 'gamble: faster or lost', fn: () => chance(0.6) ? (delay(0.3), mood(3), 'The back roads are empty. You pop out ahead of the jam!') : (delay(1.8), S.truck.fuel -= 8, mood(-8), 'The detour winds through every small town in the county. Ugh.') },
    ] }) },
  { w: () => 1, make: () => ({
    icon: '⚖️', title: 'Weigh station open', text: 'The sign says ALL TRUCKS MUST ENTER. The lights are on.',
    choices: [
      { label: 'Pull in', sub: '20 min', fn: () => { delay(0.35); if (chance(0.15)) { spend('fines', 120); return 'Your logbook has a gap. $120 fine, but the inspector was friendly about it.'; } return 'Green light. You are good to go.'; } },
      { label: 'Blow past it', sub: 'risky', fn: () => chance(0.45) ? (spend('fines', 450), delay(1), mood(-15), 'A state trooper follows you out. $450 fine and a lecture.') : 'Nobody noticed. Your heart is still pounding, though.' },
    ] }) },
  { w: () => 0.6 + (100 - S.truck.tires) / 60 * (S.truck.up.tires ? 0.5 : 1), make: () => ({
    icon: '🛞', title: 'Blowout!', text: `BANG. A trailer tire lets go${S.truck.tires < 40 ? ' (those tires were worn thin)' : ''}. You wrestle the rig onto the shoulder.`,
    choices: [
      { label: 'Change it yourself', sub: '$220 tire · 1.5h', fn: () => { spend('repairs', 220); delay(1.5); tired(10); mood(-6); return 'Greasy, sweaty, done. You feel kind of proud.'; } },
      { label: 'Call road service', sub: '$480 · 45 min', fn: () => { spend('repairs', 480); delay(0.75); return 'The service truck shows up fast. You drink a coffee while they work.'; } },
    ] }) },
  { w: () => { const { act, lim } = speedNow(); return act > lim ? 1.6 : act === lim ? 0.5 : 0; }, make: () => {
    const fr = S.lg?.friends?.length ? RIVALS.find(r => r.id === S.lg.friends[S.lg.friends.length - 1]) : null;
    if ((S.truck.up.cb || fr) && chance(0.6)) return { icon: '📻', title: 'Bear in the air', text: `"Breaker breaker, county mounty running radar at the next mile marker." ${fr ? `Your old rival ${fr.n} has your back.` : 'A trucker on the CB has your back.'}`,
      choices: [{ label: 'Ease off the throttle', sub: 'no ticket', fn: () => { mood(5); return 'You cruise past the cruiser at exactly the limit. Wave politely.'; } }] };
    return { icon: '🚓', title: 'Speed trap', text: `Blue lights in the mirror. You were doing ${speedNow().act + 6} in a ${speedNow().lim}.`,
      choices: [
        { label: 'Be polite', sub: 'probably a ticket', fn: () => chance(0.35) ? (delay(0.3), 'He lets you off with a warning. "Slow it down, driver."') : (spend('fines', 175), delay(0.4), mood(-8), '$175 ticket. Ouch.') },
        { label: 'Argue', sub: 'bad idea', fn: () => { spend('fines', 260); delay(0.7); mood(-12); return 'That went about as well as you would expect. $260.'; } },
      ] };
  } },
  { w: () => unl('pie') ? 1 : 0, gentle: true, make: () => pieEvent() },
  { w: () => 0.7, make: () => ({
    icon: '👍', title: 'Hitchhiker', text: 'A traveler with a guitar case is thumbing a ride at the on-ramp.',
    choices: [
      { label: 'Give them a lift', sub: 'company for a while', fn: () => { mood(14); if (chance(0.3)) { gain('bonus', 60); return 'They play songs for two hours and insist on chipping in $60 for gas.'; } return 'Great stories about every town you pass. The miles fly by.'; } },
      { label: 'Company policy says no', sub: '', fn: () => 'You give a sympathetic shrug and roll on.' },
    ] }) },
  { w: () => (region().mountain ? 1.6 : region().north ? 0.9 : 0.5), make: () => {
    const snow = region().mountain || region().north;
    return { icon: snow ? '🌨️' : '⛈️', title: snow ? 'Snow on the pass' : 'Thunderstorm', text: snow ? 'Snow is coming down hard and the road is getting slick. Chains required ahead.' : 'Sheets of rain. Wipers on max and you still can barely see.',
      choices: [
        { label: snow ? 'Chain up and go slow' : 'Slow way down', sub: 'safe, slow', fn: () => { slow(0.5, snow ? 2 : 1.5); tired(5); return 'Slow and steady. You watch a car in the ditch and feel smart.'; } },
        { label: 'Wait it out at the next exit', sub: '2–3h', fn: () => { delay(rnd(2, 3)); tired(-15); mood(2); return 'You catch a nap while it blows over. The road is clear when you wake up.'; } },
        { label: 'Push through', sub: 'risky', fn: () => { if (chance(0.35)) { const hit = damage(null, 0.12); spend('repairs', 300); delay(1); mood(-15); return hit ? 'You slide and clip the guardrail. Some cargo shifted and the bumper is bent. $300.' : 'You slide and clip the guardrail. The bumper is bent. $300.'; } mood(-4); tired(8); return 'White knuckles the whole way, but you made it through.'; } },
      ] };
  } },
  { w: () => { const t = S.hour % 24, rush = (t >= 6.5 && t < 9.5) || (t >= 15.5 && t < 18.5); return rush ? (region().city ? 2 : 0.3) : 0; }, make: () => ({
    icon: '🚗', title: 'Rush hour traffic', text: 'Six lanes of brake lights. Everyone is going nowhere.',
    choices: [
      { label: 'Sit in it', sub: '~1h', fn: () => { delay(rnd(0.7, 1.3)); mood(-8); return 'You listen to an entire podcast about lighthouses.'; } },
      { label: 'Pull over and eat until it clears', sub: '$14 · 1.5h', fn: () => { spend('food', 14); delay(1.5); mood(8); tired(-6); return 'Tacos from a truck-stop food truck. Traffic is clear when you leave.'; } },
    ] }) },
  { w: () => 0.5 * model().brk * (S.truck.up.engine ? 0.4 : 1) * ((S.truck.cond ?? 100) < 50 ? 2.2 : 1), make: () => ({
    icon: '⚠️', title: 'Check engine light', text: 'A little orange light blinks on the dash. The engine sounds... fine? Mostly?',
    choices: [
      { label: 'Get it checked now', sub: '$250 · 1.5h', fn: () => { spend('repairs', 250); delay(1.5); return 'Loose sensor. The mechanic fixes it in no time.'; } },
      { label: 'Ignore it', sub: 'it\'s probably nothing', fn: () => chance(0.55) ? 'The light goes off on its own after twenty miles. Lucky.' : (spend('repairs', 700), delay(3), mood(-15), S.truck.cond = Math.max(0, S.truck.cond - 10), 'It was not nothing. You limp into a shop. $700 and three hours.') },
    ] }) },
  { w: () => (region().desert || region().mountain ? 0.9 : 0.5), make: () => {
    const a = region().desert ? 'A coyote' : region().mountain ? 'A herd of elk' : 'A deer';
    return { icon: '🦌', title: 'Wildlife!', text: `${a} wanders onto the highway right in front of you.`,
      choices: [
        { label: 'Brake hard', sub: 'protect the cargo?', fn: () => { if (hasCargo('fragile') && chance(0.5)) { damage('fragile', 0.1); return 'You stop in time, but you hear something crash in the trailer. Some cargo is damaged.'; } return 'You stop with feet to spare. It stares at you, unimpressed, then strolls off.'; } },
        { label: 'Lay on the horn', sub: '', fn: () => { sfx('horn'); return chance(0.8) ? 'It bolts back into the brush. Crisis averted.' : (spend('repairs', 350), 'It panics the wrong way. Thump. A cracked headlight and a bent grille: $350.'); } },
      ] };
  } },
  { w: () => (hasCargo('perish') ? 0.9 : 0), make: () => ({
    icon: '🧊', title: 'Reefer unit alarm', text: 'The trailer\'s refrigeration unit is beeping. The temperature is creeping up.',
    choices: [
      { label: 'Find a repair shop', sub: '$320 · 1h', fn: () => { spend('repairs', 320); delay(1); return 'A tech swaps a fan belt. The load stays cold.'; } },
      { label: 'Hurry to the delivery', sub: 'some may spoil', fn: () => { damage('perish', 0.2); return 'You make good time, but some of the load will not survive the trip.'; } },
    ] }) },
  { w: () => (S.driver.mood < 40 ? 1.2 : 0.4), make: () => ({
    icon: '📱', title: 'Call from home', text: 'Your phone buzzes. It\'s family, asking when you\'ll be home.',
    choices: [
      { label: 'Pull over and talk', sub: '30 min', fn: () => { delay(0.5); mood(22); return 'Hearing their voice makes the road feel a lot shorter.'; } },
      { label: 'Call back later', sub: '', fn: () => { mood(-6); return 'You promise to call back tonight.'; } },
    ] }) },
  { w: () => (cap() - loadNow() >= 1 ? 0.5 : 0), make: () => ({
    icon: '🤝', title: 'Dispatcher on the line', text: 'Dispatch has a small pickup on your route: an extra pallet that needs a ride.',
    choices: [
      { label: 'Take it', sub: '+$' + 220 + ' · 1h', fn: () => { gain('bonus', 220); delay(1); return 'Easy money. You load the pallet and get back on the road.'; } },
      { label: 'Pass', sub: '', fn: () => 'You tell dispatch you are on a tight schedule.' },
    ] }) },
  { w: () => 0.5, make: () => ({
    icon: '🌅', title: 'Scenic overlook', text: 'A sign for a scenic overlook. The view out the window is already stunning.',
    choices: [
      { label: 'Stop and stretch', sub: '20 min', fn: () => { delay(0.35); mood(14); tired(-5); return 'You stand at the rail and breathe. This is why you drive.'; } },
      { label: 'Enjoy it from the cab', sub: '', fn: () => { mood(4); return 'Still pretty nice from up here.'; } },
    ] }) },
];
function rollEvent() {
  const T = S.trip;
  const pool = EVENTS.map((e, i) => ({ e, i, w: Math.max(0, e.w()) * (T.seen['e' + i] ? 0.35 : 1) })).filter(o => o.w > 0);
  let tot = pool.reduce((a, o) => a + o.w, 0), r = Math.random() * tot;
  for (const o of pool) { r -= o.w; if (r <= 0) { T.seen['e' + o.i] = 1; return o.e.make(); } }
  return null;
}
// the meters an event can move: snapshot before a choice, then show only what changed
const METERS = [
  ['⛽', 'Fuel', () => S.truck.fuel / tankMax() * 100], ['☕', 'Awake', () => 100 - S.driver.fatigue], ['🙂', 'Mood', () => S.driver.mood],
  ['🛞', 'Tires', () => S.truck.tires], ['🔧', 'Rig', () => S.truck.cond ?? 100], ['🏠', 'Family', () => S.family ?? 0],
];
const meterSnap = () => ({ m: METERS.map(x => x[2]()), money: S.money, eta: S.trip ? stopEta()?.t : null, stop: S.trip ? nextStop()?.hub : null });
function meterDiff(a, b) {
  const col = (v, inv) => { const bad = inv ? v > 75 : v < 25, mid = inv ? v > 50 : v < 50; return bad ? '#e8322e' : mid ? '#f0a020' : '#2bb36b'; };
  const rows = METERS.map((x, i) => [x, a.m[i], b.m[i]]).filter(([x, p, q]) => Math.round(p) !== Math.round(q) && (x[1] !== 'Family' || S.home))
    .map(([x, p, q]) => { const up = q > p, good = x[3] ? !up : up, w0 = clamp(p, 0, 100), w1 = clamp(q, 0, 100);
      return `<div class="st"><span>${x[0]} ${x[1]}</span><span class="gb"><i data-w="${w1}" style="width:${w0}%;background:${col(w1, x[3])}"></i></span><span class="v">${Math.round(p)}% <em class="${good ? 'up' : 'dn'}">${up ? '▲' : '▼'} ${Math.round(q)}%</em></span></div>`; });
  const dm = Math.round(b.money - a.money);
  if (dm) rows.push(`<div class="st mny"><span>💵 Cash</span><span></span><span class="v"><em class="${dm > 0 ? 'up' : 'dn'}">${dm > 0 ? '+' : '-'}${money(Math.abs(dm))}</em></span></div>`);
  if (a.eta != null && b.eta != null && a.stop === b.stop && Math.abs(b.eta - a.eta) >= 0.08) { const late = b.eta > a.eta; rows.push(`<div class="st mny"><span>🕒 ${HUB[b.stop]?.name || 'Next stop'}</span><span></span><span class="v">${at(b.eta)} <em class="${late ? 'dn' : 'up'}">${late ? '+' : '−'}${hm(b.eta - a.eta)}</em></span></div>`); }
  return rows.length ? `<div class="stats3 evm">${rows.join('')}</div>` : '';
}
// slide the bars from the old value to the new one
function growMeters() { requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('#modal .evm i[data-w]').forEach(i => { i.style.width = i.dataset.w + '%'; }))); }
// what a choice could do: try it several times on a copy of the game, then put everything back as it was
function restoreInto(d, src) {
  for (const k of Object.keys(d)) if (!(k in src)) delete d[k];
  if (Array.isArray(d)) d.length = src.length;
  for (const k of Object.keys(src)) { const a = d[k], b = src[k];
    if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) restoreInto(a, b); else d[k] = b; }
}
function previewChoice(c) {
  const orig = S, snap = structuredClone(orig), before = meterSnap(), dmg0 = S.cargo.reduce((a, o) => a + (o.dmg || 0), 0), runs = [];
  G.sim = true;
  try { for (let i = 0; i < 10; i++) { S = structuredClone(snap); try { c.fn(); runs.push({ ...meterSnap(), dmg: S.cargo.reduce((a, o) => a + (o.dmg || 0), 0) }); } catch (_) {} } }
  finally { G.sim = false; S = orig; restoreInto(orig, snap); }
  if (!runs.length) return '';
  const rows = [];
  METERS.forEach((m, i) => {
    if (m[1] === 'Family' && !S.home) return;
    const cur = before.m[i], vs = runs.map(r => r.m[i]), lo = Math.min(...vs), hi = Math.max(...vs);
    if (!Math.round(lo - cur) && !Math.round(hi - cur)) return;
    const inv = !!m[3], c0 = clamp(cur, 0, 100), l = clamp(lo, 0, 100), hh = clamp(hi, 0, 100);
    const seg = (a, b, good) => b > a ? `<i class="${good ? 'gd' : 'bd'}" style="left:${a}%;width:${b - a}%"></i>` : '';
    const d = (v) => { const n = Math.round(v - cur); return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); };
    const dl = Math.round(lo - cur), dh = Math.round(hi - cur), txt = dl === dh ? d(lo) : !dl ? `maybe ${d(hi)}` : !dh ? `maybe ${d(lo)}` : `${d(lo)} to ${d(hi)}`;
    const bad = inv ? hi > cur : lo < cur;
    rows.push(`<div class="pv"><span class="pn">${m[0]} ${m[1]}</span><span class="pb2"><i class="base" style="width:${Math.min(c0, l)}%"></i>${seg(l, c0, inv)}${seg(c0, hh, !inv)}</span><b class="${bad ? 'bd' : 'gd'}">${txt}</b></div>`);
  });
  const ms = runs.map(r => Math.round(r.money - before.money)), mlo = Math.min(...ms), mhi = Math.max(...ms);
  const mt = (n) => (n > 0 ? '+' : '−') + money(Math.abs(n));
  if (mlo || mhi) rows.push(`<div class="pv"><span class="pn">💵 Cash</span><span></span><b class="${mlo < 0 ? 'bd' : 'gd'}">${mlo === mhi ? mt(mlo) : !mhi ? `maybe ${mt(mlo)}` : !mlo ? `maybe ${mt(mhi)}` : `${mt(mlo)} to ${mt(mhi)}`}</b></div>`);
  if (before.eta != null) {
    const ds = runs.filter(r => r.eta != null && r.stop === before.stop).map(r => r.eta - before.eta), lo = Math.min(...ds), hi = Math.max(...ds);
    if (ds.length && (Math.abs(lo) >= 0.08 || Math.abs(hi) >= 0.08)) {
      const big = Math.abs(hi) >= Math.abs(lo) ? hi : lo, sure = Math.abs(hi - lo) < 0.08, os = S.cargo.filter(o => o.to === before.stop);
      const dPay = Math.round(os.reduce((a, o) => a + payAt(o, before.eta + big).total - payAt(o, before.eta).total, 0));
      rows.push(`<div class="pv"><span class="pn">🕒 Arrive</span><span class="pt2">${at(before.eta + big)}</span><b class="${big > 0 ? 'bd' : 'gd'}">${sure ? '' : 'maybe '}${big > 0 ? '+' : '−'}${hm(big)}${dPay ? ` · ${dPay > 0 ? '+' : '−'}${money(Math.abs(dPay))} pay` : ''}</b></div>`);
    }
  }
  const hurt = runs.filter(r => r.dmg > dmg0).length;
  if (hurt) rows.push(`<div class="pv"><span class="pn">📦 Cargo</span><span></span><b class="bd">${hurt === runs.length ? 'gets damaged' : 'might get damaged'}</b></div>`);
  return rows.length ? `<span class="evp">${rows.join('')}</span>` : '';
}
// first road event: explain the meters before the choice, so the previews make sense
const METER_WHY = {
  Fuel: 'Run dry and you sit on the shoulder waiting for help. Fill up at truck stops.',
  Awake: 'Drops as you drive, faster at night. Let it run out and you doze off at the wheel. Sleep or nap to fill it.',
  Mood: 'A happy driver stays sharp. Under 30% you tire out faster. Food, sights and home cheer you up.',
  Tires: 'Worn tires blow out more often and burn more fuel. New tires at any garage.',
  Rig: 'A worn rig breaks down more and burns more fuel. Under 15% it limps along at 45 mph.',
  Family: 'Over 60% your family is proud: every load pays 10% more. Under 25% you get homesick.',
};
function meterIntro(then) {
  const rows = METERS.filter(m => m[1] !== 'Family' || S.home).map(m => { const v = clamp(m[2](), 0, 100);
    return `<div class="mx"><span class="mxn">${m[0]} <b>${m[1]}</b></span><span class="gb"><i style="width:${v}%;background:${v < 25 ? '#e8322e' : v < 50 ? '#f0a020' : '#2bb36b'}"></i></span><b class="mxv">${Math.round(v)}%</b><small>${METER_WHY[m[1]]}</small></div>`; }).join('');
  openModal(`<div class="evi">🚦</div><h2>Your meters</h2><p>Things happen on the road, and your choices move these meters. A full bar is good, an empty bar means trouble.</p>
    <div class="mxs">${rows}</div>
    <div class="sub">Each choice shows what it would do: <b class="mxg">blue</b> means a bar goes up, <b class="mxr">red</b> means it goes down.</div>
    <div class="btns"><button class="primary" data-a="ok">Got it, show me</button></div>`, { ok: () => { closeModal(); then(); } });
}
function showEvent(ev, then) {
  if (!G.sim && !S.coach?.meters) { (S.coach ||= {}).meters = 1; save(); sfx('event'); if (G.warp > 2) { G.warp = 2; updatePad(); } return meterIntro(() => showEvent(ev, then)); }
  sfx('event'); buzz();
  if (G.warp > 2) { G.warp = 2; updatePad(); }
  const ne = S.trip ? stopEta() : null;
  openModal(`<div class="evi">${ev.icon}</div><h2>${ev.title}</h2><p>${ev.text}</p>
    ${ne ? `<div class="evnext">Next stop <b>${HUB[ne.p.hub]?.name || ne.p.name}</b> · ${Math.round(ne.mi)} mi · arrive <b>${at(ne.t)}</b></div>` : ''}
    <div class="opts">${ev.choices.map((c, i) => `<button class="opt choice" data-a="c${i}"><span class="ot">${c.label}${c.sub ? `<small>${c.sub}</small>` : ''}${previewChoice(c)}</span></button>`).join('')}</div>`,
    Object.fromEntries(ev.choices.map((c, i) => [`c${i}`, () => {
      const before = meterSnap(), dmg0 = S.cargo.reduce((a, o) => a + (o.dmg || 0), 0), res = c.fn(), diff = meterDiff(before, meterSnap());
      if (S.money - before.money <= -100 || S.cargo.reduce((a, o) => a + (o.dmg || 0), 0) > dmg0) sfx('bad', 0.15);
      S.trip?.log.push(ev.title);
      save();
      setTimeout(growMeters, 0);
      openModal(`<div class="evi">${ev.icon}</div><h2>${ev.title}</h2><p>${res}</p>${diff}<div class="btns"><button class="primary" data-a="ok">${then ? 'OK' : 'Back on the road'}</button></div>`, { ok: () => { closeModal(); then?.(); } });
    }])));
}


// ------------------------------------------------------------------ company board, divisions & rival
// Every 168 game hours the company posts the weekly board: you and 7 other drivers ranked by what they earned that
// week. Top 2 move up a league (Rookie → Regional → National); top 3 get a bonus check. One driver is your rival: they
// pull pranks on you, and you choose to prank back (hurts their week, costs reputation) or take the high road
// (reputation up). After 4 weeks comes a showdown week; how you played decides whether the rival becomes a friend.
const WEEK_H = 168;
const DIVS = [
  { name: 'Rookie League', icon: '🥉', base: 5000 },
  { name: 'Regional League', icon: '🥈', base: 6200 },
  { name: 'National League', icon: '🥇', base: 8600 },
];
const SLOW_EVERY = 3, SLOW_K = 0.7, SLOW_BONUS = 250;   // every 3rd week is a slow week
const PRIZES = [1000, 600, 300], PROMOTE = 2, SHOWDOWN_WK = 5, REP_PICK = 70, REP_LOW = 30;
const SKILLS = [0.62, 0.76, 0.9, 1.02, 1.14, 1.27, 1.4];
const DRIVER_POOL = [
  { name: 'Big Earl', icon: '🧔', from: 'Tulsa, OK', vary: 0.08, say: '"Slow and steady, folks. Slow and steady."' },
  { name: 'Rosa Delgado', icon: '🏎️', from: 'El Paso, TX', vary: 0.3, say: '"Pedal down, baby!"' },
  { name: 'Mama June', icon: '👵', from: 'Macon, GA', vary: 0.12, say: '"Y\'all come by for biscuits on Sunday."' },
  { name: 'Tiny Tom', icon: '🦍', from: 'Fargo, ND', vary: 0.15, say: '"Not bad for a little guy, huh?"' },
  { name: 'Lucky Lou', icon: '🍀', from: 'Reno, NV', vary: 0.4, say: '"Told ya. Lucky socks never fail."' },
  { name: 'Sunny Patel', icon: '☀️', from: 'Sacramento, CA', vary: 0.12, say: '"Good vibes and green lights!"' },
  { name: 'Gus "Gravy" Miller', icon: '🍗', from: 'Omaha, NE', vary: 0.18, say: '"I know every diner from here to Ohio."' },
  { name: 'Kat Nguyen', icon: '🐱', from: 'Portland, OR', vary: 0.14, say: '"Planned every mile. Every single one."' },
  { name: 'Hank Shaw', icon: '🐂', from: 'Cheyenne, WY', vary: 0.1, say: '"Thirty years on the road and still going."' },
  { name: 'Dee Dee Brooks', icon: '🎸', from: 'Memphis, TN', vary: 0.22, say: '"I sang the whole way. Every mile."' },
  { name: 'Professor Pete', icon: '🤓', from: 'Boston, MA', vary: 0.1, say: '"Statistically, this was inevitable."' },
  { name: 'Marge Kowalski', icon: '🧶', from: 'Toledo, OH', vary: 0.1, say: '"I knitted a sweater at every truck stop."' },
];
const RIVALS = [
  { id: 'duke', n: 'Duke', full: 'Duke "Diesel" Dawson', icon: '🤠', from: 'Amarillo, TX', he: 'he', him: 'him', his: 'his',
    intro: 'He\'s been Driver of the Week six times and he does NOT like new drivers.',
    brag: ['"See ya in my mirrors, rookie!"', '"Yeehaw! Catch me if you can!"', '"Diesel Dawson, comin\' through!"'],
    sore: ['"Beginner\'s luck. Won\'t happen twice."', '"Hmph. My truck was running rough this week."'],
    challenge: '"Next week it\'s you and me. Whoever hauls more wins. Loser washes the winner\'s truck. With a toothbrush."' },
  { id: 'rox', n: 'Roxanne', full: 'Roxanne "Rocket" Reyes', icon: '🚀', from: 'Phoenix, AZ', he: 'she', him: 'her', his: 'her',
    intro: 'She drives the fastest truck in the company and she wants your spot on the board.',
    brag: ['"Bye bye! Rocket\'s got places to be!"', '"Was that you? I couldn\'t tell, you were so far back."'],
    sore: ['"Okay, okay. You got lucky with the loads."', '"Enjoy it while it lasts."'],
    challenge: '"One week, head to head. Loser has to wear a chicken costume at the company picnic."' },
  { id: 'bo', n: 'Bo', full: '"Big Bo" Beauregard', icon: '🎩', from: 'Nashville, TN', he: 'he', him: 'him', his: 'his',
    intro: 'He calls himself the King of the Highway and he has a gold trophy shaped like his own truck.',
    brag: ['"Bow down to the King of the Highway!"', '"Another week, another crown."'],
    sore: ['"The King is merely... resting."', '"Enjoy your little moment."'],
    challenge: '"A royal challenge! One week. If I win, you call me Your Majesty on the CB for a month."' },
];
const PAYBACK = [
  'fill {his} cab with packing peanuts', 'put a rubber chicken on {his} dashboard', 'wrap {his} mirrors in plastic wrap',
  'stick a "HONK IF YOU LOVE POLKA" sign on {his} trailer', 'swap {his} radio presets to the polka station',
  'cover {his} windshield in sticky notes that say "nice try"',
];

function newLeague() {
  const L = { div: 0, wk: 1, start: S.hour, end: S.hour + WEEK_H, base: S.stats.earned, rep: 50, npcs: [], trophies: 0, best: 0, hist: [], rival: null, used: [], friends: [], intro: false, lastPrank: -99, dwk: 1, trial: true };
  S.lg = L;
  rollDrivers();
  startRival();
  planWeek();
  return L;
}
function ensureLeague() { if (!S.lg) newLeague(); return S.lg; }
// a fresh set of coworkers for this league
function rollDrivers() {
  const L = S.lg, keepRival = L.npcs.find(n => n.rival);
  const pool = shuffle(DRIVER_POOL.map((d, i) => ({ ...d, id: 'd' + i })));
  const n = keepRival ? 6 : 7, skills = shuffle(SKILLS.slice(keepRival ? 1 : 0));
  L.npcs = pool.slice(0, n).map((d, i) => ({ id: d.id, name: d.name, icon: d.icon, from: d.from, vary: d.vary, skill: skills[i], pays: [] }));
  if (keepRival) L.npcs.push(keepRival);
  L.dwk = 1;
}
const rivalDef = () => (S.lg?.rival ? RIVALS.find(r => r.id === S.lg.rival.id) : null);
const rv = (t) => { const r = rivalDef(); return t.replace(/\{his\}/g, r.his).replace(/\{him\}/g, r.him).replace(/\{he\}/g, r.he).replace(/\{n\}/g, r.n); };
function startRival() {
  const L = S.lg, next = RIVALS.find(r => !L.used.includes(r.id));
  if (!next || L.rival) return;
  L.used.push(next.id);
  L.rival = { id: next.id, wk: 1, clean: 0, dirty: 0 };
  // the rival takes the place of one regular driver
  const regs = L.npcs.filter(n => !n.rival);
  if (regs.length >= 7) L.npcs.splice(L.npcs.indexOf(regs[regs.length - 1]), 1);
  L.npcs.push({ id: 'rival', rival: true, name: next.full, icon: next.icon, from: next.from, vary: 0.08, skill: 1, pays: [] });
}
// what each driver will earn this week, paid out in chunks at random times
function planWeek() {
  const L = S.lg, d = DIVS[L.div], grow = 1 + 0.025 * (L.dwk - 1);
  L.slow = L.wk > 1 && L.wk % SLOW_EVERY === 0 && L.rival?.wk !== SHOWDOWN_WK;
  const sk = L.slow ? SLOW_K : 1;
  const mine = L.hist.filter(h => h.div === L.div && !h.slow).slice(-2).map(h => h.earned);
  const ref = mine.length ? mine.reduce((a, b) => a + b, 0) / mine.length : d.base * 0.85;
  for (const n of L.npcs) {
    let target;
    if (n.rival) target = Math.max(ref, d.base * 0.75) * rnd(1.0, 1.14) * (L.rival?.wk === SHOWDOWN_WK ? 1.06 : 1);
    else target = d.base * n.skill * grow * rnd(1 - n.vary, 1 + n.vary);
    target *= sk;
    const k = rint(5, 9), ws = Array.from({ length: k }, () => rnd(0.5, 1.5)), tot = ws.reduce((a, b) => a + b, 0);
    const ts = Array.from({ length: k }, () => rnd(L.start + 6, L.end - 1)).sort((a, b) => a - b);
    n.pays = ts.map((t, i) => ({ t, a: Math.round(target * ws[i] / tot / 5) * 5 }));
  }
}
const npcEarned = (n, t = S.hour) => n.pays.reduce((a, p) => a + (p.t <= t ? p.a : 0), 0);
const myWeek = () => Math.max(0, Math.round(S.stats.earned - S.lg.base));
function standings(t = S.hour) {
  const L = ensureLeague();
  return [{ id: 'you', you: true, name: 'You', icon: '🚛', earned: myWeek() }, ...L.npcs.map(n => ({ id: n.id, rival: n.rival, name: n.name, icon: n.icon, from: n.from, earned: npcEarned(n, t) }))]
    .sort((a, b) => b.earned - a.earned || (a.you ? -1 : b.you ? 1 : 0));
}
const myRank = () => standings().findIndex(r => r.you) + 1;
const rivalOn = () => !!S.lg?.rival && !S.lg.slow && S.hour - S.lg.lastPrank > 36 && S.stats.drops >= 3 && !!S.lg.intro;
const rep = (n) => { S.lg.rep = clamp(S.lg.rep + n, 0, 100); };
// the rival's future paydays shrink after a successful prank
function hitRival(f) { const n = S.lg.npcs.find(x => x.rival); if (n) for (const p of n.pays) if (p.t > S.hour) p.a = Math.round(p.a * f / 5) * 5; }

function boardTable(rows, showSay) {
  const top = Math.max(1, rows[0]?.earned || 1), L = S.lg;
  return `<div class="board">${rows.map((r, i) => `<div class="br ${r.you ? 'you' : ''} ${r.rival ? 'rv' : ''} ${i < PROMOTE && L.div < DIVS.length - 1 ? 'up' : ''}">
    <span class="rk">${i < 3 ? ['🥇', '🥈', '🥉'][i] : '#' + (i + 1)}</span><span class="bi">${r.icon}</span>
    <span class="bn"><b>${r.name}</b>${r.rival ? ' <span class="rvt">rival</span>' : ''}${r.you ? '' : `<small>${r.from}</small>`}</span>
    <span class="be"><b>${money(r.earned)}</b><i style="width:${Math.round(r.earned / top * 100)}%"></i></span></div>`).join('')}</div>`;
}
function repLine() {
  const r = Math.round(S.lg.rep);
  const note = r >= REP_PICK ? '<b class="pos">🏅 Dispatch saves you its best loads</b>' : r < REP_LOW ? '<b class="neg">weekly bonus checks are cut in half</b>' : `🏅 best loads at ${REP_PICK}%`;
  return `<div class="repl">🎖️ Dispatch reputation <b>${r}%</b> · ${note}</div>`;
}
function leagueCard() {
  const L = ensureLeague(), st = standings(), me = st.findIndex(r => r.you), rr = st.findIndex(r => r.rival);
  const show = L.rival?.wk === SHOWDOWN_WK;
  return `<button class="wk" data-a="league"><span class="wt">🏆 Week ${L.wk} · <b>#${me + 1}</b> of ${st.length} · ${money(st[me].earned)}</span>
    <small>${L.slow ? '😎 slow week · ' : ''}${DIVS[L.div].icon} ${DIVS[L.div].name} · ends in ${dur(L.end - S.hour)}${rr >= 0 ? ` · ${show ? '⚔️ showdown: ' : ''}${rivalDef().icon} ${rivalDef().n} #${rr + 1}` : ''}</small></button>`;
}
function openLeague(then) {
  if (S.lg?.trial) return openModal(`<div class="evi">📋</div><h2>Trial week</h2>
    <p>"This is your <b>trial week</b> at Long Haul Freight Co. Just haul some freight and get a feel for the road. When the week is over I'll show you how you stack up against our other drivers."</p>
    <div class="sub" style="text-align:center">Trial week ends ${when(S.lg.end)} (in ${dur(S.lg.end - S.hour)}).</div>
    <div class="btns"><button class="primary" data-a="ok">OK</button></div>`, { ok: () => { closeModal(); then?.(); } });
  const L = ensureLeague(), st = standings(), d = DIVS[L.div], show = L.rival?.wk === SHOWDOWN_WK;
  const mult = 1 + 0.5 * L.div;
  openModal(`<div class="evi">🏆</div><h2>Weekly board</h2><div class="sub" style="text-align:center">Long Haul Freight Co. · ${d.icon} ${d.name} · Week ${L.wk} · ends ${when(L.end)}</div>
    ${L.slow ? `<div class="tip">😎 <b>Slow week.</b> Freight is quiet, the other drivers haul less, no pranks, and every driver gets a ${money(SLOW_BONUS * mult)} bonus at the end. A good week for a day off.</div>` : ''}
    ${show ? `<div class="tip">⚔️ <b>Showdown week!</b> Beat ${rivalDef().n} on the board this week.</div>` : ''}
    ${boardTable(st)}
    <div class="sub">🥇 ${money(PRIZES[0] * mult)} + trophy · 🥈 ${money(PRIZES[1] * mult)} · 🥉 ${money(PRIZES[2] * mult)}${L.div < DIVS.length - 1 ? ` · top ${PROMOTE} move up to ${DIVS[L.div + 1].name}` : ''}. Counts what you earn from deliveries and gigs this week.</div>
    ${repLine()}
    <div class="stats2">🏆 Trophies: <b>${L.trophies}</b> · Best week: <b>${money(L.best)}</b>${L.friends.length ? ` · Friends: ${L.friends.map(f => RIVALS.find(r => r.id === f).icon).join(' ')}` : ''}</div>
    <div class="btns"><button class="primary" data-a="ok">OK</button></div>`, { ok: () => { closeModal(); then?.(); } });
}

// ---- daily contracts: three small jobs every real day (local date), cash each, plus ⭐ for finishing all three.
// The streak counts days in a row with all three done; one missed day is forgiven, two reset it. State: S.dc
const DC_STARS = [2, 2, 3, 3, 4, 4, 10];
const dcGap = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
const dcOn = () => !!S.home && !S.onb && S.stats.drops > 0;
function dc() {
  const t = today(); let D = S.dc;
  if (D && D.day === t) return D;
  let streak = D?.streak || 0;
  if (D?.lastAll && dcGap(D.lastAll, t) > 2) streak = 0;
  const near = HUBS.filter(h => h.id !== S.loc && hubMiles(S.loc, h.id) > 150 && hubMiles(S.loc, h.id) < 700);
  const onBoard = near.filter(h => boardOf(S.loc).orders.some(o => o.to === h.id));
  const city = pick(onBoard.length ? onBoard : near)?.id || 'IND';
  const lvl = 1 + Math.min(2, S.stats.drops / 40);
  const kinds = {
    drops: () => { const n = rint(2, 3); return { k: 'drops', n, cash: n * 400 }; },
    miles: () => { const n = pick([400, 600, 800]); return { k: 'miles', n, cash: n * 1.5 }; },
    city: () => ({ k: 'city', city, n: 1, cash: 1200 }),
    earn: () => { const n = Math.round(3000 * lvl / 500) * 500; return { k: 'earn', n, cash: 1000 }; },
    pallets: () => { const n = pick([20, 25, 30]); return { k: 'pallets', n, cash: n * 40 }; },
  };
  const ks = ['city', ...shuffle(['drops', 'miles', 'earn', 'pallets']).slice(0, 2)];
  S.dc = D = { day: t, list: ks.map(k => ({ ...kinds[k](), got: 0, done: 0, claimed: 0 })), streak, lastAll: D?.lastAll || null, all: 0 };
  return D;
}
function dcText(c) {
  return { drops: `Make ${c.n} deliveries`, miles: `Drive ${c.n.toLocaleString()} miles`, city: `Deliver a load to ${HUB[c.city]?.name}`, earn: `Earn ${money(c.n)} from deliveries`, pallets: `Deliver ${c.n} pallets` }[c.k];
}
const DC_ICON = { drops: '📦', miles: '🛣️', city: '📍', earn: '💵', pallets: '🧱' };
function dcAdd(k, v, city) {
  if (!dcOn() || G.sim) return;
  const D = dc();
  for (const c of D.list) {
    if (c.done || c.k !== k || (k === 'city' && c.city !== city)) continue;
    c.got = Math.min(c.n, c.got + v);
    if (c.got >= c.n) { c.done = 1; toast(`📋 Contract done: ${dcText(c)}! Claim it in any city.`); track('daily_contract_done', { kind: c.k }); }
  }
}
const dcClaimable = () => dcOn() ? dc().list.filter(c => c.done && !c.claimed).length : 0;
function dcRow() {
  if (!dcOn()) return '';
  const D = dc(), done = D.list.filter(c => c.done).length, cl = dcClaimable();
  if (!D.seen) { D.seen = 1; setTimeout(() => toast('📋 3 new daily contracts are up!'), 600); }
  return `<button class="tip dcrow${cl ? ' ready' : ''}" data-a="dc"><span>📋 <b>Daily contracts</b> · ${done}/3 done${D.streak ? ` · 🔥 ${D.streak}` : ''}</span>${cl ? '<em>Claim!</em>' : '<i>›</i>'}</button>`;
}
function openContracts(back) {
  if (!dcOn()) return;
  const D = dc(), left = (new Date().setHours(24, 0, 0, 0) - Date.now()) / 36e5;
  const nextStars = DC_STARS[D.streak % 7];
  const rows = D.list.map((c, i) => `<div class="dc${c.claimed ? ' got' : c.done ? ' ok' : ''}"><i>${DC_ICON[c.k]}</i><span><b>${dcText(c)}</b>
    <span class="dbar"><i style="width:${Math.round(c.got / c.n * 100)}%"></i></span><small>${c.k === 'earn' ? money(c.got) + ' / ' + money(c.n) : c.k === 'miles' ? Math.round(c.got) + ' / ' + c.n + ' mi' : c.got + ' / ' + c.n}${c.k === 'city' ? ` · ${Math.round(hubMiles(S.loc, c.city)).toLocaleString()} mi away` : ''}</small></span>
    <span class="dcr">${c.claimed ? '✓' : c.done ? `<button class="mini primary" data-a="c:${i}">Claim ${money(c.cash)}</button><button class="mini adgo gone" data-a="a:${i}">📺 ${money(c.cash * 2)}</button>` : `<b class="pos">${money(c.cash)}</b>`}</span></div>`).join('');
  const strip = DC_STARS.map((n, i) => `<div class="dly ${i < (D.all ? (D.streak - 1) % 7 + 1 : D.streak % 7) ? 'got' : ''} ${!D.all && i === D.streak % 7 ? 'now' : ''} ${i === 6 ? 'big' : ''}"><small>Day ${i + 1}</small><b>⭐${n}</b></div>`).join('');
  openModal(`<div class="evi">📋</div><h2>Daily contracts</h2>
    <div class="sub" style="text-align:center">New contracts in ${dur(left)} (real time)${D.streak ? ` · 🔥 ${D.streak}-day streak` : ''}</div>
    <div class="dcs">${rows}</div>
    <h3>${D.all ? 'All three done today! 🎉' : `Finish all three: ⭐${nextStars}`}</h3>
    <div class="dlys">${strip}</div>
    <div class="sub" style="text-align:center">Finish all three on days in a row to grow your streak. Missing one day is OK.</div>
    <div class="btns"><button class="primary" data-a="x">${back ? 'Back' : 'Close'}</button></div>`, {
    x: () => { closeModal(); back ? back() : (G.scene === 'city' && !S.trip && showCity()); },
    ...Object.fromEntries(D.list.map((c, i) => [`c:${i}`, () => dcClaim(c, 1, back)])),
    ...Object.fromEntries(D.list.map((c, i) => [`a:${i}`, async (b) => { b.disabled = true; const ok = await adWatch('contract_double', 'Double contract pay'); if (!ok) { b.disabled = false; return toast('The video did not finish, so nothing changed.'); } track('rewarded_ad_complete', { reward: 'contract_double', amount: c.cash }); dcClaim(c, 2, back); }])),
  });
  if (D.list.some(c => c.done && !c.claimed)) adReady().then(ok => { if (ok) document.querySelectorAll('#modal .adgo').forEach(b => b.classList.remove('gone')); });
}
function dcClaim(c, mult, back) {
  if (c.claimed) return;
  const D = dc(), amt = Math.round(c.cash * mult);
  c.claimed = 1; S.money += amt; S.stats.earned += amt; sfx('cash'); updateHUD();
  track('daily_contract_claim', { kind: c.k, cash: amt, doubled: mult > 1 ? 1 : 0, streak: D.streak });
  if (!D.all && D.list.every(x => x.claimed)) {
    const n = DC_STARS[D.streak % 7]; D.all = 1; D.streak++; D.lastAll = D.day; addStars(n); save();
    track('daily_contracts_all', { streak: D.streak, stars: n });
    sfx('fanfare');
    return openModal(`<div class="evi">🔥</div><h2>All three done!</h2><div class="payday">+⭐${n}</div>
      <p style="text-align:center">That's a <b>${D.streak}-day streak</b>. Come back tomorrow for three new contracts${D.streak % 7 === 6 ? ' and the big ⭐10 day' : ''}.</p>
      <div class="btns"><button data-a="st">⭐ Spend stars</button><button class="primary" data-a="ok">Nice!</button></div>`, { ok: () => openContracts(back), st: () => openStars('', () => openContracts(back)) });
  }
  save(); openContracts(back);
}
// analytics: custom events for RUN (never on F12, where the shim drops them)
function track(name, props = {}) { if (G.sim) return; try { RundotGameAPI.analytics.recordCustomEvent(name, props); } catch (_) {} }
// daily reward: once per real calendar day, $1,000 on days 1-6 and $5,000 on day 7, then the cycle starts over.
// Missing a day never resets it: the next visit is just the next day in the cycle.
const DAILY = [1000, 1000, 1000, 1000, 1000, 1000, 5000];
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => ymd(new Date());
// ---- parts on order: buy a garage upgrade or a service-center Rig Shop item anywhere, then pick it up at the service center you
// chose from the next real-life day, or watch a video to have it fitted right away. A part: {id} (garage upgrade) or {look: {k, v, name}}.
const parts = () => (S.parts || (S.parts = []));
const partOf = (id) => parts().find(p => p.id === id);
const lookOrdered = (k, v) => parts().find(p => p.look && p.look.k === k && JSON.stringify(p.look.v) === JSON.stringify(v));
const partReady = (p) => today() >= p.ready;
const partWhen = (p) => partReady(p) ? 'ready now' : 'ready tomorrow';
const partName = (p) => p.truck ? 'new ' + TRUCKS.find(m => m.id === p.truck)?.name : p.look ? p.look.name : UPGRADES.find(u => u.id === p.id)?.name || 'part';
const partIcon = (p) => p.truck ? '🚛' : p.look ? '✨' : UPGRADES.find(u => u.id === p.id)?.icon || '📦';
function fitPart(p) {
  if (p.truck) setModel(p.truck);
  else if (p.look) { const key = `${p.look.k}=${JSON.stringify(p.look.v)}`; S.owned = [...new Set([...(S.owned || []), key])]; S.look = { ...S.look, [p.look.k]: p.look.v }; }
  else S.truck.up[p.id] = 1;
}
// the order popup: pick a service center (ready tomorrow), or watch a video to get it now. Calls back with ({at}) or ({now: true}).
function orderModal(title, cost, cb, cancel, over) {
  const list = [...SHOPS].sort((a, b) => hubMiles(S.loc, a) - hubMiles(S.loc, b));
  openModal(`<h2>📦 ${title}</h2>
    <p>Pay ${money(cost)} now. It ships to the Big Rig service center you pick and is ready for pickup <b>tomorrow</b> (the next real-life day). Drive there any time after that and they fit it on the spot.</p>
    <button class="opt adgo gone" data-a="now"><span class="oi">📺</span><span class="ot">${passOn() ? 'Get it now (video pass)' : 'Watch a video: get it now'}<small>Fitted right here, no waiting</small></span></button>
    <button class="opt" data-a="star"><span class="oi">⭐</span><span class="ot">Get it now with Road Stars<small>Fitted right here · you have ${stars()} ⭐</small></span><span class="oc">⭐ ${STAR_COST.now}</span></button>
    <div class="lbl">Pick it up at</div>
    <div class="opts">${list.map(x => `<button class="opt" data-a="o:${x}"><span class="oi">${x === S.home ? '🏠' : '🔧'}</span><span class="ot">${HUB[x].name}, ${HUB[x].st}<small>${Math.round(hubMiles(S.loc, x)).toLocaleString()} mi from here${x === S.home ? ' · home' : ''}</small></span></button>`).join('')}</div>
    <div class="row"><button data-a="x">Not now</button></div>`, {
    x: () => { closeModal(); cancel?.(); },
    now: async (b) => { b.disabled = true; const ok = await adWatch('part_now', 'Get your part now'); if (!ok) { b.disabled = false; return toast('The video did not finish, so nothing changed.'); } closeModal(); cb({ now: true }); },
    star: () => { if (stars() < STAR_COST.now) return openStars(`You need ${STAR_COST.now - stars()} more ⭐ to get it now.`, () => orderModal(title, cost, cb, cancel, over)); S.stars -= STAR_COST.now; hudKey = ''; closeModal(); cb({ now: true }); },
    ...Object.fromEntries(list.map(x => [`o:${x}`, () => { closeModal(); cb({ at: x }); }])),
  });
  if (over) $('modal').classList.add('over');
  adReady().then(ok => { const b = document.querySelector('#modal .adgo'); if (ok && b) b.classList.remove('gone'); });
}
const tomorrowYmd = () => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); };
function orderPart(u, back) {
  if (S.truck.up[u.id] || partOf(u.id) || S.money < u.cost) return;
  orderModal(`Order: ${u.icon} ${u.name}`, u.cost, (r) => {
    if (S.money < u.cost || partOf(u.id) || S.truck.up[u.id]) return;
    S.money -= u.cost; track('upgrade_bought', { item: u.id, cost: u.cost, where: 'order', now: r.now ? 1 : 0 });
    if (r.now) { S.truck.up[u.id] = 1; sfx('fanfare'); toast(`${u.icon} ${u.name} fitted!`); }
    else { parts().push({ id: u.id, at: r.at, ready: tomorrowYmd() }); sfx('cash'); toast(`📦 ${u.name} ordered. Pick it up in ${HUB[r.at].name} from tomorrow.`); }
    save(); back?.();
  }, back);
}
// Rig Shop: service-center items picked away from one. Pays the whole look; cb(now) applies it (now: true = fit the ordered ones too)
function orderLook(items, cost, cb) {
  orderModal(items.length === 1 ? `Order: ${items[0].name}` : `Order: ${items.map(i => i.name).join(', ')}`, cost, (r) => {
    if (S.money < cost) return;
    if (!r.now) for (const it of items) parts().push({ look: it, at: r.at, ready: tomorrowYmd() });
    cb(!!r.now, r.at);
  }, () => { G.modal = 'rig'; }, true);
}
// in a city: fit any ready parts waiting here; tell the player once when an order anywhere becomes ready
function pickupParts() {
  if (G.modal || S.trip || !parts().length) return;
  const here = parts().filter(p => p.at === S.loc && partReady(p));
  if (here.length) {
    S.parts = parts().filter(p => !here.includes(p));
    for (const p of here) fitPart(p);
    sfx('fanfare'); save();
    return openModal(`<h2>📦 Your order is in!</h2><p>The crew at ${HUB[S.loc].name} fits it while you grab a coffee:</p>
      ${here.some(p => p.truck) ? `<canvas class="shot" data-k="dock"></canvas>` : ''}
      ${here.map(p => `<div class="tip">${partIcon(p)} <b>${partName(p)}</b>${p.look || p.truck ? '' : ': ' + UPGRADES.find(u => u.id === p.id).desc}</div>`).join('')}
      <div class="row"><button class="primary" data-a="ok">Nice!</button></div>`, { ok: () => { closeModal(); showCity(); } });
    runShots(); return;
  }
  const news = parts().filter(p => partReady(p) && !p.told);
  if (news.length) { for (const p of news) p.told = 1; save(); toast(`📦 Ready for pickup: ${news.map(p => `${partName(p)} in ${HUB[p.at].name}`).join(', ')}`); }
  else { const wait = parts().filter(p => p.at === S.loc && !partReady(p)); if (wait.length && G.ptNote !== S.loc + today()) { G.ptNote = S.loc + today(); toast(`📦 Your ${partName(wait[0])} gets here tomorrow. Come back then!`); } }
}
// watch a video to get a waiting part fitted right where you are
async function partNow(i, star) {
  const p = parts()[i]; if (!p) return;
  if (star) { if (!spendStars(STAR_COST.now, 'getting it now')) return; }
  else { const ok = await adWatch('part_now', 'Get your part now'); if (!ok) return toast('The video did not finish, so nothing changed.'); }
  S.parts = parts().filter(x => x !== p); fitPart(p); sfx('fanfare'); save(); toast(`${partIcon(p)} ${partName(p)} fitted!`); showCity();
}
function dailyReward(then) {
  const D = S.daily || (S.daily = { last: null, n: 0 });
  if (D.last === today()) return then?.();
  const day = D.n % 7, amt = DAILY[day];
  const boxes = DAILY.map((a, i) => `<div class="dly ${i < day ? 'got' : ''} ${i === day ? 'now' : ''} ${i === 6 ? 'big' : ''}"><small>Day ${i + 1}</small><b>${i < day ? '✓' : money(a)}</b></div>`).join('');
  openModal(`<div class="evi">${day === 6 ? '🎉' : '💵'}</div><h2>Daily bonus</h2>
    <p style="text-align:center">${day === 6 ? "Day 7! Dispatch says thanks for sticking with us all week." : 'Thanks for checking in with dispatch today. Come back tomorrow for the next one.'}</p>
    <div class="dlys">${boxes}</div>
    <div class="sub" style="text-align:center">${money(1000)} a day, and ${money(5000)} on day 7. Then it starts over.</div>
    <div class="btns"><button class="primary" data-a="ok">Collect ${money(amt)}</button></div>`,
  { ok: () => { D.last = today(); D.n++; S.money += amt; save(); sfx('cash'); closeModal(); toast(`💵 Daily bonus: +${money(amt)}`); then?.(); } });
}
function trialIntro() {
  S.lg.tintro = true; save();
  openModal(`<div class="evi">📻</div><h2>Dispatch calling</h2>
    <p>"Hi, this is Dot at dispatch. Welcome to <b>Long Haul Freight Co.</b>! Nice first delivery."</p>
    <p>"Your first week is a <b>trial week</b>. Haul whatever you like and learn the roads. When it ends, ${when(S.lg.end)}, I'll show you how you did next to our other drivers."</p>
    <div class="btns"><button class="primary" data-a="ok">Sounds good</button></div>`, { ok: closeModal });
}
function leagueIntro(then) {
  const L = S.lg; L.intro = true; save();
  const r = rivalDef();
  openModal(`<div class="evi">📻</div><h2>Dispatch calling</h2>
    <p>"Hi, this is Dot at dispatch. Welcome to <b>Long Haul Freight Co.</b>! Every week we post the <b>weekly board</b>: all our drivers, ranked by what they earned."</p>
    <p>"Finish in the top 3 for a bonus check. The top ${PROMOTE} move up to the next league. This week ends ${when(L.end)}."</p>
    ${r ? `<p>"Oh, and watch out for ${r.icon} <b>${r.full}</b>. ${r.intro} ${r.he[0].toUpperCase() + r.he.slice(1)} loves playing tricks. Whatever you do back, I'll remember it."</p>` : ''}
    <div class="btns"><button data-a="board">🏆 See the board</button><button class="primary" data-a="ok">Let's roll</button></div>`,
  { ok: () => { closeModal(); then?.(); }, board: () => openLeague(then) });
}

// the week is over: results, bonus check, promotion, rival story
// end of the trial week: you land 3rd or 4th of 8 no matter what, with your rival just ahead of you
function rigTrial() {
  const L = S.lg, mine = myWeek(), rank = chance(0.5) ? 3 : 4, r5 = (x) => Math.max(0, Math.round(x / 5) * 5);
  const regs = shuffle(L.npcs.filter(n => !n.rival)).sort((a, b) => b.skill - a.skill), rv = L.npcs.find(n => n.rival);
  const above = rank - 1, top = rv ? regs.slice(0, above - 1) : regs.slice(0, above), low = regs.filter(n => !top.includes(n));
  const at = L.end - 1;
  top.forEach((n, i) => { n.pays = [{ t: at, a: r5(mine * rnd(1.25, 1.6) + rnd(400, 900) * (top.length - i)) }]; });
  if (rv) rv.pays = [{ t: at, a: r5(mine * rnd(1.04, 1.12) + rnd(60, 250)) }];
  low.forEach((n) => { n.pays = [{ t: at, a: r5(mine * rnd(0.4, 0.93)) }]; });
}
function weekEnd() {
  const trial = !!S.lg.trial;
  if (trial) rigTrial();
  const L = S.lg, st = standings(L.end), me = st.findIndex(r => r.you), d = DIVS[L.div], mult = 1 + 0.5 * L.div;
  const earned = st[me].earned, r = rivalDef(), rr = st.findIndex(x => x.rival);
  let prize = me < 3 ? PRIZES[me] * mult : 0, lines = [];
  if (prize && L.rep < REP_LOW) { prize = Math.round(prize / 2); lines.push('🎖️ Dispatch cut your bonus in half because of your low reputation.'); }
  if (prize) { S.money += prize; sfx('fanfare', 0.3); }
  const slowPay = L.slow ? SLOW_BONUS * mult : 0;
  if (slowPay) { S.money += slowPay; lines.push(`😎 Slow-week bonus from dispatch: <b class="pos">+${money(slowPay)}</b>. Thanks for sticking around.`); }
  if (me === 0) L.trophies++;
  const starWin = me < 3 ? STAR_PRIZES[me] : 0, starRep = trial ? 0 : repStars(L.rep), starsNew = !S.starsSeen && starWin + starRep > 0;
  addStars(starWin + starRep); if (starWin + starRep) S.starsSeen = 1;
  const starLine = starWin + starRep ? `<div class="net stars">⭐ <b>+${starWin + starRep} Road Stars</b>${starWin ? ` · ${ordinal(me + 1)} place ${starWin}` : ''}${starRep ? ` · reputation ${starRep}` : ''}</div>${starsNew ? '<div class="tip">⭐ <b>Road Stars</b> are special: spend them to get ordered parts right away, post fresh loads, or skip videos for a day. Tap the ⭐ at the top any time.</div>' : ''}` : '';
  L.best = Math.max(L.best, earned);
  if (L.rep < 50) rep(4); // dispatch slowly forgives
  L.hist.push({ wk: L.wk, div: L.div, earned, rank: me + 1, slow: !!L.slow, trial });
  track('week_end', { week: L.wk, league: L.div, rank: me + 1, earned: Math.round(earned), trial: trial ? 1 : 0, rep: Math.round(L.rep) });
  const top = st[0];
  if (!top.you && !trial) { const nd = L.npcs.find(n => n.id === top.id); const say = top.rival ? pick(r.brag) : DRIVER_POOL.find(p => p.name === top.name)?.say; if (say) lines.unshift(`${top.icon} ${top.name.split(' "')[0]}: ${say}`); }
  // rival story
  if (r && !trial) {
    const R = L.rival, beat = me < rr;
    if (R.wk === SHOWDOWN_WK) {
      const friend = R.clean >= R.dirty;
      if (beat) { S.money += 1500; lines.push(`⚔️ <b>You won the showdown!</b> +$1,500 from dispatch.${r.id === 'duke' ? ` ${r.n} washes your truck with a toothbrush.` : r.id === 'rox' ? ` ${r.n} wears the chicken costume at the picnic.` : ` ${r.n} has to call you "Your Majesty" on the CB.`}`); }
      else lines.push(`⚔️ ${r.n} won the showdown. ${r.id === 'duke' ? 'You spend Saturday washing Duke\'s truck with a toothbrush.' : r.id === 'rox' ? 'You wear the chicken costume at the company picnic. Bawk.' : 'You call Bo "Your Majesty" on the CB. Everyone hears it.'}`);
      if (friend) {
        L.friends.push(r.id);
        lines.push(`🤝 ${r.n} shakes your hand. "You drive clean and you drive good. No more tricks. Friends?" <b>${r.n} will warn you about speed traps on the CB from now on.</b>`);
      } else {
        lines.push(`📋 Dispatch found out about the prank war. ${r.n} got moved to another company. Dot says: "I'm keeping an eye on you, too."`);
        rep(-10);
      }
      L.npcs = L.npcs.filter(n => !n.rival); L.rival = null;
    } else {
      lines.push(`${r.icon} ${r.n}: ${beat ? pick(r.sore) : pick(r.brag)}`);
      R.wk++;
      if (R.wk === SHOWDOWN_WK) lines.push(`⚔️ ${r.n} stomps into dispatch: ${r.challenge} <b>Next week is a showdown!</b>`);
    }
  }
  let promo = '';
  if (!trial && me < PROMOTE && L.div < DIVS.length - 1) { L.div++; promo = `<div class="promo">⬆️ You moved up to the <b>${DIVS[L.div].icon} ${DIVS[L.div].name}</b>! Tougher drivers, bigger bonus checks.</div>`; rollDrivers(); }
  else L.dwk++;
  const mult2 = 1 + 0.5 * L.div, rd = rivalDef();
  const trialHtml = `<div class="evi">📻</div><h2>Trial week: you passed!</h2>
    <p>${earned >= 500 ? `"Great first week! Here's how you did next to our other drivers," says Dot at dispatch.` : `"A quiet first week, and that's fine," says Dot at dispatch. "Here's how you did next to our other drivers."`}</p>
    ${boardTable(st)}
    <div class="net">You finished <b>#${me + 1}</b> of ${st.length} with ${money(earned)}${prize ? ` · bonus check <b class="pos">+${money(prize)}</b>` : ''}</div>${starLine}
    <p>"From now on the <b>weekly board</b> is for real. Every week we rank all our drivers by what they earn. Finish in the <b>top 3</b> for a bonus check (${money(PRIZES[0] * mult2)}, ${money(PRIZES[1] * mult2)}, ${money(PRIZES[2] * mult2)}) and ⭐ Road Stars (${STAR_PRIZES.join(', ')}), plus stars every week for a good reputation. The <b>top ${PROMOTE}</b> move up to the next league, and first place wins a 🏆 trophy."</p>
    ${rd ? `<p>"Oh, and watch out for ${rd.icon} <b>${rd.full}</b>, who just beat you. ${rd.intro} ${rd.he[0].toUpperCase() + rd.he.slice(1)} loves playing tricks. Whatever you do back, I'll remember it."</p>` : ''}`;
  const html = trial ? trialHtml : `<div class="evi">📻</div><h2>Week ${L.wk} results</h2><div class="sub" style="text-align:center">${d.icon} ${d.name} · Long Haul Freight Co.</div>
    ${boardTable(st)}
    <div class="net">You finished <b>#${me + 1}</b> with ${money(earned)}${prize ? ` · bonus check <b class="pos">+${money(prize)}</b>` : ''}${me === 0 ? ' · 🏆 Driver of the Week!' : ''}</div>${starLine}
    ${promo}${lines.map(l => `<p>${l}</p>`).join('')}
    ${me >= 3 && d === DIVS[0] ? '<div class="tip">💡 Fill your trailer with loads for cities on the same route, and deliver before the ⚡ time for bonuses.</div>' : ''}`;
  if (trial) { L.trial = false; L.intro = true; L.lastPrank = S.hour; }
  // next week
  L.wk++;
  L.start = Math.max(L.end, S.hour - 12); L.end = L.start + WEEK_H; L.base = S.stats.earned;
  if (!L.rival && L.used.length < RIVALS.length) startRival();
  while (L.npcs.length < 7) { const d = DRIVER_POOL.map((p, i) => ({ ...p, id: 'd' + i })).find(p => !L.npcs.some(n => n.id === p.id)); L.npcs.push({ id: d.id, name: d.name, icon: d.icon, from: d.from, vary: d.vary, skill: pick(SKILLS), pays: [] }); }
  planWeek();
  G.rank = null;
  save();
  const nr = !r || !L.rival || L.rival.id !== r.id ? rivalDef() : null;
  openModal(`${html}${L.slow ? `<p>😎 <b>Next week is a slow week.</b> Freight is quiet, the other drivers will haul less${L.rival ? ' and nobody pulls pranks' : ''}. Everyone gets a ${money(SLOW_BONUS * (1 + 0.5 * L.div))} bonus at the end. A good time for a day off.</p>` : ''}${nr ? `<p>😈 A new rival joins the board: ${nr.icon} <b>${nr.full}</b> from ${nr.from}. ${nr.intro}</p>` : ''}
    <div class="btns"><button class="primary" data-a="ok">Start week ${L.wk}</button></div>`, { ok: closeModal });
  if (me === 0) sfx('trophy', prize ? 2.6 : 0.4);
}
// called every frame
let rankCheckT = 0;
function leagueTick(dt) {
  if (!S.lg || G.scene === 'title' || EDIT.active) return;
  if (S.hour >= S.lg.end && !G.modal) return weekEnd();
  rankCheckT -= dt; if (rankCheckT > 0 || G.modal || S.lg.trial) return; rankCheckT = 0.5;
  const st = standings(), me = st.findIndex(r => r.you);
  if (G.rank == null) { G.rank = me; return; }
  if (me === G.rank) return;
  if (me < G.rank) { const by = st[me + 1]; toast(`🏆 You passed ${by.name.split(' "')[0]}! #${me + 1} this week.`); }
  else { const by = st[me - 1]; toast(by.rival ? `📻 ${rivalDef().n}: ${pick(rivalDef().brag)}` : `🏆 ${by.name.split(' "')[0]} passed you. #${me + 1} this week.`); }
  G.rank = me;
}

// ---- rival pranks
function payback() {
  const r = rivalDef(), what = rv(pick(PAYBACK));
  S.lg.rival.dirty++;
  spend('other', 60);
  if (chance(0.25)) { spend('other', 150); rep(-8); mood(-6); return `You try to ${what}, but ${r.n} catches you in the act. You pay $150 to clean it all up, and dispatch hears about it.`; }
  hitRival(0.82); rep(-12); mood(8);
  return `You ${what}. ${r.n} spends half a day sorting it out and loses some loads. Dispatch isn't amused (reputation down).`;
}
function highRoad() {
  const r = rivalDef();
  S.lg.rival.clean++; rep(8); mood(4);
  return pick([`You let it go. Dot at dispatch heard what ${r.n} did and says "Thanks for keeping it classy."`, `You wave and smile. ${r.n} looks confused. Dispatch likes your style (reputation up).`]);
}
const PRANK_OPTS = () => [
  { label: `😈 Get ${rivalDef().him} back`, sub: 'it costs ' + rivalDef().n + ' loads this week · reputation down · might backfire', fn: payback },
  { label: '😇 Take the high road', sub: 'reputation up', fn: highRoad },
];
// arriving in a city: the rival may have grabbed the best load first
function rivalArrive(h, then) {
  const L = S.lg;
  if (!rivalOn() || !chance(0.25)) return then();
  const b = boardOf(h); if (b.orders.length < 3) return then();
  const o = [...b.orders].sort((a, c) => c.pay - a.pay)[0], r = rivalDef();
  b.orders = b.orders.filter(x => x !== o); L.lastPrank = S.hour; save();
  showEvent({ icon: r.icon, title: `${r.n} got here first`, text: `${r.full} rolled in ten minutes ahead of you and grabbed the best load on the ${HUB[h].name} board: ${GOOD[o.g].icon} ${o.qty} pallets of ${GOOD[o.g].name} to ${HUB[o.to].name} (${money(o.pay)}). ${r.he[0].toUpperCase() + r.he.slice(1)} honks as ${r.he} pulls out.`, choices: PRANK_OPTS() }, then);
}
const RIVAL_EVENTS = [
  { w: () => (rivalOn() ? 0.8 : 0), make: () => {
    const r = rivalDef(); S.lg.lastPrank = S.hour; delay(1);
    return { icon: '⚖️', title: 'Pulled in for inspection', text: `The scale house waves you in. Someone called and said your truck looked "suspicious." You hear ${r.n} laughing on the CB as ${r.he} rolls past. The inspection takes an hour.`, choices: PRANK_OPTS() };
  } },
  { w: () => (rivalOn() ? 0.7 : 0), make: () => {
    const r = rivalDef(); S.lg.lastPrank = S.hour;
    return { icon: '📻', title: 'Road closed?', text: `"Breaker breaker, the interstate's closed up ahead, everybody take the next exit!" That voice sounds a LOT like ${r.n}...`,
      choices: [
        { label: 'Take the exit', sub: 'safe, but probably a trick', fn: () => { delay(1.5); mood(-6); return `The back roads go on forever. When you get back on the interstate, it's wide open. ${r.n} got you.`; } },
        { label: 'Stay on the interstate', sub: 'trust your gut', fn: () => chance(0.75) ? (mood(8), rep(3), `Nothing's closed. You roll right past ${r.n} and give a friendly honk.`) : (delay(1), mood(-4), 'Huh. There really was a wreck this time. You sit in traffic for an hour.') },
      ] };
  } },
  { w: () => (rivalOn() ? 0.6 : 0), make: () => {
    const r = rivalDef(); S.lg.lastPrank = S.hour;
    return { icon: r.icon, title: `${r.n}'s truck`, text: `You pull into a truck stop and spot ${r.full}'s rig. ${r.he[0].toUpperCase() + r.he.slice(1)}'s fast asleep in the cab with the window cracked open.`,
      choices: [
        { label: '😈 Prank time', sub: `slows ${r.him} down · reputation down · might backfire`, fn: payback },
        { label: '📝 Leave a friendly note', sub: 'reputation up', fn: () => { S.lg.rival.clean++; rep(6); return `You tuck a note under ${r.his} wiper: "Nice rig. See you on the board." Dot at dispatch hears about it and smiles.`; } },
        { label: 'Keep driving', sub: '', fn: () => 'You let sleeping truckers lie.' },
      ] };
  } },
];
EVENTS.push(...RIVAL_EVENTS);

// ------------------------------------------------------------------ canvas + camera
const cv = $('map'), ctx = cv.getContext('2d');
let VW = 0, VH = 0, DPR = 1;
function zoomFor(milesAcross) { return Math.min(VW, VH * 1.4) / (milesAcross / 2.75); } // ~2.75 mi per world unit
function fitUS() { const ri = rightInset(), z = Math.min((VW - ri) / WORLD.w, (VH - topInset() - bottomInset()) / WORLD.h) * 0.98; G.cam = { x: WORLD.w / 2 + ri / 2 / z, y: WORLD.h / 2 + (bottomInset() - topInset()) / 2 / z, z }; }
function rightInset() { const p = $('panel'); return !p.classList.contains('gone') && !p.classList.contains('shut') && !G.portrait ? p.offsetWidth : 0; }
function leftInset() { const m = $('mapside'); return m && !m.classList.contains('gone') ? m.offsetWidth + 10 : 0; }
function topInset() { const t = $('trailer'); return (G.scene !== 'title' ? hudH() : 0) + (t && !t.classList.contains('gone') ? t.offsetHeight + 8 : 0); }
function bottomInset() { const p = $('panel'); return !p.classList.contains('gone') && G.portrait ? p.offsetHeight : 0; }
function hudH() { return $('hud').offsetHeight || 0; }
const toScreen = (p) => ({ x: (p.x - G.cam.x) * G.cam.z + VW / 2, y: (p.y - G.cam.y) * G.cam.z + VH / 2 });
const toWorld = (x, y) => ({ x: (x - VW / 2) / G.cam.z + G.cam.x, y: (y - VH / 2) / G.cam.z + G.cam.y });
const zMin = () => Math.min(VW / WORLD.w, VH / WORLD.h) * 0.8, zMax = () => zoomFor(60);
function zoomAt(f, sx = VW / 2, sy = VH / 2) {
  if (G.pick) closePick();
  const before = toWorld(sx, sy);
  G.cam.z = clamp(G.cam.z * f, Math.min(zMin(), G.cam.z), zMax());
  const after = toWorld(sx, sy);
  G.cam.x += before.x - after.x; G.cam.y += before.y - after.y;
}

const RELIEF = new Image(); RELIEF.src = './relief.jpg';
const LAND_PATH = new Path2D(); for (const s of STATE_PATHS) LAND_PATH.addPath(s.p);
const loadsView = () => G.scene === 'city' && G.tab !== 'cities' && !S.trip;
// cities your gigs (taken, or posted here) need you to pass, with when
function gigStops() {
  const out = {};
  if (!loadsView()) return out;
  const now = S.hour, add = (id, t) => (out[id] || (out[id] = [])).push(t);
  const when = (q, posted) => {
    const st = posted ? q.startH : q.startAt - now, en = posted ? q.endH : q.endAt - now, due = posted ? q.dueH : q.dueAt - now;
    const sd = (h) => h >= 24 ? Math.floor(h / 24) + 'd' + (h % 24 >= 1 && h < 72 ? ' ' + Math.floor(h % 24) + 'h' : '') : Math.max(1, Math.ceil(h)) + 'h';
    if ((posted ? q.startH : q.startAt) != null) return st > 0 ? `in ${sd(st)}` : en > 0 ? 'now!' : 'over';
    return (posted ? q.dueH : q.dueAt) != null ? `${sd(Math.max(0, due))} left` : '';
  };
  const what = { ride: 'sight', event: 'party', tour: 'magnet', show: 'truck show', visit: 'old friend' };
  const one = (q, posted) => {
    const left = (q.must || []).filter(m => !(q.seen || []).includes(m)), w = when(q, posted);
    for (const m of left) if (m !== q.to) add(m, { icon: q.icon, txt: w, posted });
    if (q.to && (q.type !== 'ride' || true)) add(q.to, { icon: q.icon, txt: w, posted });
  };
  for (const q of S.quests.active) one(q, false);
  for (const g of gigsOf(S.loc)) one(g, true);
  delete out[S.loc];
  return out;
}
function boardDests() {
  const out = {}, room = cap() - loadNow();
  if (!loadsView()) return out;
  for (const o of boardOf(S.loc).orders) {
    const d = out[o.to] || (out[o.to] = { pay: 0, n: 0, fits: false });
    d.pay = Math.max(d.pay, surePay(o)); d.n++; d.fits = d.fits || fitsLoad(o, room);
  }
  return out;
}
function draw() {
  const night = (S.trip || G.scene === 'drive') ? nightAmt(S.hour) : 0;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  { const sea = ctx.createLinearGradient(0, 0, 0, VH); sea.addColorStop(0, '#7cc8ec'); sea.addColorStop(1, '#4a9fd0'); ctx.fillStyle = sea; ctx.fillRect(0, 0, VW, VH); }
  const z = G.cam.z;
  ctx.save();
  ctx.translate(VW / 2, VH / 2); ctx.scale(z, z); ctx.translate(-G.cam.x, -G.cam.y);
  const calm = loadsView();
  // land: shaded relief (public/relief.jpg, from tools/make-relief.mjs) clipped to the states
  if (RELIEF.complete && RELIEF.naturalWidth) { ctx.save(); ctx.clip(LAND_PATH); ctx.drawImage(RELIEF, 0, 0, WORLD.w, WORLD.h); ctx.restore(); }
  else for (const s of STATE_PATHS) { ctx.fillStyle = landColor(s.st); ctx.fill(s.p); }
  ctx.lineWidth = 1.1 / z; ctx.strokeStyle = 'rgba(70,60,45,.55)'; ctx.setLineDash([4 / z, 3 / z]); ctx.stroke(BORDER_PATH); ctx.setLineDash([]);
  ctx.lineWidth = 6 / z; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.stroke(COAST_PATH); ctx.lineWidth = 1.6 / z; ctx.strokeStyle = '#3d7fa6'; ctx.stroke(COAST_PATH);
  // state labels
  if (z > 1.6 * baseZ() && !calm) {
    ctx.fillStyle = 'rgba(110,95,70,.45)'; ctx.font = `600 ${11 / z}px system-ui, sans-serif`; ctx.textAlign = 'center';
    for (const s of STATE_PATHS) if (s.st) ctx.fillText(s.st, s.c[0], s.c[1]);
  }
  // roads
  const routeSet = new Set();
  const planning = G.scene === 'plan' && G.plan, cr = calm && G.cr?.loc === S.loc && (S.cargo.length || G.cr.stops.length) ? G.cr : null;
  const chain = planning ? G.plan.chain : S.trip ? S.trip.chain : cr ? cr.chain : G.plan?.chain;
  if (chain) for (let i = 1; i < chain.length; i++) { const r = roadBetween(chain[i - 1], chain[i]); if (r) routeSet.add(r.id); }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (calm) ctx.globalAlpha = 0.5;
  for (const r of ROAD_LIST) {
    ctx.beginPath(); r.pts.forEach((t, i) => i ? ctx.lineTo(t.p.x, t.p.y) : ctx.moveTo(t.p.x, t.p.y));
    // dark casing + bright fill so roads read on the relief: interstates white, two-lane US roads yellow
    if (r.slow) { ctx.strokeStyle = 'rgba(40,36,30,.8)'; ctx.lineWidth = 3.6 / z; ctx.stroke(); ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 1.9 / z; ctx.stroke(); }
    else { ctx.strokeStyle = '#23272d'; ctx.lineWidth = 5.6 / z; ctx.stroke(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2 / z; ctx.stroke(); }
  }
  ctx.globalAlpha = 1;
  // planned / active route
  if (chain && (chain.length > 1 || (planning && G.plan.path))) {
    const path = planning ? G.plan.path : S.trip ? S.trip.path : cr ? cr.path : G.plan.path;
    if (cr && G.time - cr.t0 < 0.9) { // draw it growing out from here
      const k = 1 - (1 - (G.time - cr.t0) / 0.9) ** 3, pos = posAt(path, k * path[path.length - 1].mile);
      ctx.beginPath(); for (let i = 0; i < pos.i; i++) i ? ctx.lineTo(path[i].p.x, path[i].p.y) : ctx.moveTo(path[i].p.x, path[i].p.y); ctx.lineTo(pos.p.x, pos.p.y);
    } else { ctx.beginPath(); path.forEach((t, i) => i ? ctx.lineTo(t.p.x, t.p.y) : ctx.moveTo(t.p.x, t.p.y)); }
    ctx.strokeStyle = '#23272d'; ctx.lineWidth = 9.5 / z; ctx.stroke();
    ctx.strokeStyle = '#ff6a00'; ctx.lineWidth = 6 / z; ctx.stroke();
    if (path && S.trip && !planning) { // driven part
      const pos = posAt(path, S.trip.mile);
      ctx.beginPath(); for (let i = 0; i < pos.i; i++) i ? ctx.lineTo(path[i].p.x, path[i].p.y) : ctx.moveTo(path[i].p.x, path[i].p.y);
      ctx.lineTo(pos.p.x, pos.p.y); ctx.strokeStyle = '#8a3b00'; ctx.lineWidth = 6 / z; ctx.stroke();
    }
  }
  // towns (stops) when zoomed in
  const zr = z / baseZ();
  if (zr > 2.2 && !PREFS.noNames && !calm) {
    ctx.font = `600 ${11 * signK() / z}px Overpass, system-ui, sans-serif`; ctx.textAlign = 'left';
    const shown = new Set();
    for (const r of ROAD_LIST) for (const t of r.pts) {
      if (t.hub || (t.jn && t.name.endsWith(' Jct')) || shown.has(t.name + t.st)) continue; shown.add(t.name + t.st);
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(t.p.x, t.p.y, 2.4 / z, 0, 7); ctx.fill();
      ctx.strokeStyle = '#555'; ctx.lineWidth = 1 / z; ctx.stroke();
      if (zr > 3.2) { textHalo(t.name, t.p.x + 4 / z, t.p.y + 4 * signK() / z, '#333', z); }
    }
  }
  // named lookouts (blue = not stopped at yet)
  if (zr > 1.6 && !calm && !firstTrip() && unl('looks')) {
    for (const L of lookPts()) {
      const got = col().looks[L.id];
      ctx.fillStyle = got ? '#9aa3ad' : '#1f8cff'; ctx.beginPath(); ctx.arc(L.p.x, L.p.y, 4.2 / z, 0, 7); ctx.fill();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4 / z; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(L.p.x - 2 / z, L.p.y - 1.2 / z, 4 / z, 2.6 / z);
      if (zr > 3.2 && !PREFS.noNames) { ctx.font = `700 ${10 * signK() / z}px Overpass, system-ui, sans-serif`; ctx.textAlign = 'left'; textHalo('📸 ' + L.name, L.p.x + 6 / z, L.p.y - 4 / z, got ? '#555' : '#0b4f9c', z); }
    }
  }
  // story goal that isn't a city: a book marker
  const sp = !firstTrip() && storyPt();
  if (sp) { const r = 9 / z; ctx.fillStyle = '#fff3c4'; ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 2 / z; ctx.beginPath(); ctx.arc(sp.x, sp.y, r + Math.sin(G.time * 4) * 1.2 / z, 0, 7); ctx.fill(); ctx.stroke();
    ctx.font = `${12 / z}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#000'; ctx.fillText('📖', sp.x, sp.y + 4 / z);
    ctx.font = `800 ${11 * signK() / z}px Overpass, system-ui, sans-serif`; ctx.textAlign = 'left'; textHalo(storyGoal().look ? lookPts().find(l => l.id === storyGoal().look)?.name || '' : 'Halfway', sp.x + r + 4 / z, sp.y + 4 / z, '#6b3d10', z); }
  // shields
  if (z > 1.3 * baseZ() && !PREFS.noSigns && !calm) {
    const seen = new Set(), showUS = z > 1.9 * baseZ();
    for (const r of [...ROAD_SIGNS].sort((a, b) => a.slow - b.slow)) { if (r.slow && !showUS) continue; const k = r.hw + Math.round(r.mid.x / 60) + Math.round(r.mid.y / 60); if (seen.has(k)) continue; seen.add(k); shield(r.hw, r.mid.x, r.mid.y, z); }
  }
  ctx.restore();

  // hubs (screen space so they stay readable)
  const plan = G.scene === 'plan' ? G.plan : null, dest = S.trip && !plan ? S.trip.chain[S.trip.chain.length - 1] : plan && plan.chain.length > 1 ? plan.chain[plan.chain.length - 1] : null;
  const last = plan?.chain[plan.chain.length - 1];
  const nextOpts = plan ? new Set(ADJ[last].map(n => n.to)) : null;
  const drops = {}; for (const o of S.cargo) drops[o.to] = (drops[o.to] || 0) + o.qty;
  const selCity = G.scene === 'city' && G.tab === 'cities' ? G.sel : null;
  const bd = boardDests(), gs = gigStops();
  if (calm) { // faint spokes from here to every load
    const h0 = toScreen(HUB_TOWN[S.loc].p); ctx.setLineDash([3, 5]); ctx.lineWidth = 1.5;
    for (const to in bd) { const t = toScreen(HUB_TOWN[to].p); ctx.strokeStyle = bd[to].fits ? 'rgba(29,36,51,.6)' : 'rgba(29,36,51,.25)'; ctx.beginPath(); ctx.moveTo(h0.x, h0.y); ctx.lineTo(t.x, t.y); ctx.stroke(); }
    ctx.setLineDash([]);
  }
  if (plan) for (const j of JUNCTIONS) {
    const s = toScreen(j.town.p);
    if (s.x < -30 || s.y < -30 || s.x > VW + 30 || s.y > VH + 30) continue;
    const canPick = nextOpts.has(j.id), inRoute = chain?.includes(j.id);
    if (!canPick && !inRoute && zr < 1.6) continue;
    const r = canPick || inRoute ? 5.5 : 3.5;
    if (canPick) { ctx.fillStyle = 'rgba(255,122,26,.25)'; ctx.beginPath(); ctx.arc(s.x, s.y, r + 8 + Math.sin(G.time * 5) * 2, 0, 7); ctx.fill(); }
    ctx.fillStyle = j.id === last && inRoute ? '#e8322e' : inRoute ? '#ff7a1a' : canPick ? '#ffc93c' : '#8a93a6';
    ctx.strokeStyle = '#1d2433'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(s.x, s.y - r); ctx.lineTo(s.x + r, s.y); ctx.lineTo(s.x, s.y + r); ctx.lineTo(s.x - r, s.y); ctx.closePath(); ctx.fill(); ctx.stroke();
    if ((canPick || j.id === last) && !j.town.name.endsWith(' Jct')) { ctx.font = '700 11px Overpass, system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(j.town.name, s.x + r + 3, s.y + 4); ctx.fillStyle = '#5a4a2a'; ctx.fillText(j.town.name, s.x + r + 3, s.y + 4); }
  }
  const tags = [], gtags = [];
  const zb = $('b-zin')?.getBoundingClientRect(), zl = zb?.width ? zb.left - cv.getBoundingClientRect().left : VW; // the zoom buttons column counts as off the map
  const mL = leftInset() + 8, mT = topInset() + 8, mR = Math.min(VW - (rightInset() || 0), zl) - 8, mB = VH - bottomInset() - 8;
  const sgh = storyHub();
  for (const h of ALL_HUBS) {
    const s = toScreen(HUB_TOWN[h.id].p);
    // load cities outside the visible map get an arrow chip on the edge instead
    if (calm && (bd[h.id] || drops[h.id]) && (s.x < mL || s.x > mR || s.y < mT || s.y > mB)) continue; // off the visible map: it's in the drawer's list
    if (s.x < -60 || s.y < -30 || s.x > VW + 60 || s.y > VH + 30) continue;
    const isDest = h.id === dest, isHere = !S.trip && h.id === S.loc, inRoute = chain?.includes(h.id), canPick = nextOpts?.has(h.id), isSel = h.id === selCity;
    const ld = bd[h.id], gg = gs[h.id], vs = calm && !isHere && via().includes(h.id), quiet = calm && !isHere && !ld && !gg && !vs && !drops[h.id] && h.id !== S.home && h.id !== S.mom;
    if (quiet) { ctx.fillStyle = 'rgba(43,58,85,.45)'; ctx.beginPath(); ctx.arc(s.x, s.y, 2.6, 0, 7); ctx.fill(); continue; }
    const r = (h.big ? 6 : h.tiny ? 3.8 : 4.6) * (zr > 1.8 ? 1.15 : 1);
    if (isSel) { ctx.strokeStyle = '#ff7a1a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s.x, s.y, r + 7 + Math.sin(G.time * 4) * 1.5, 0, 7); ctx.stroke(); }
    if (canPick) { ctx.fillStyle = 'rgba(255,122,26,.25)'; ctx.beginPath(); ctx.arc(s.x, s.y, r + 9 + Math.sin(G.time * 5) * 2, 0, 7); ctx.fill(); }
    ctx.fillStyle = isDest ? '#e8322e' : isHere ? '#1c8c4e' : inRoute ? '#ff7a1a' : '#2b3a55';
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, 7); ctx.fill(); ctx.stroke();
    const showName = (!PREFS.noNames && (h.big || zr > 1.5)) || isDest || isHere || inRoute || canPick || isSel || drops[h.id] || ld || gg || h.id === S.home || h.id === S.mom || parts().some(p => p.at === h.id) || sgh === h.id || vs;
    if (showName) {
      ctx.font = `${h.big || isDest || isHere ? 800 : 700} ${Math.round((zr > 1.8 ? 13 : 11) * (0.75 + 0.25 * signK()))}px Overpass, system-ui, sans-serif`; ctx.textAlign = 'left';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(h.name, s.x + r + 3, s.y + 4);
      ctx.fillStyle = '#1d2433'; ctx.fillText(h.name, s.x + r + 3, s.y + 4);
    }
    if (isDest) flag(s.x, s.y - r);
    if (calm && (ld || drops[h.id])) tags.push({ id: h.id, s, r, ld, mine: drops[h.id] || 0, name: showName ? h.name : '' });
    if (calm && gg) gtags.push({ id: h.id, s, r, gg });
    else if (vs && !ld && !drops[h.id]) gtags.push({ id: h.id, s, r, via: true });
    const ic = PREFS.noNames || calm ? '' : hubIcons(h.id);
    if (ic) { [...ic].filter(c => c.trim() && c !== '️').forEach((c, i) => { const bx = s.x + r + 4 + i * 17, by = s.y - r - 9; const shopB = c === '🔧'; ctx.fillStyle = shopB ? '#1f4fa8' : 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(bx, by, 8.5, 0, 7); ctx.fill(); ctx.strokeStyle = shopB ? '#fff' : '#1d2433'; ctx.lineWidth = 1.2; ctx.stroke(); ctx.textAlign = 'center'; if (shopB) { ctx.font = '700 13px system-ui, sans-serif'; ctx.fillStyle = '#fff'; ctx.fillText('⚙︎', bx, by + 4.5); } else { ctx.font = '11px system-ui, sans-serif'; ctx.fillStyle = '#000'; ctx.fillText(c, bx, by + 4); } }); }
    if (drops[h.id] && !calm) { // pallets you carry for this city
      const t = '📦' + drops[h.id]; ctx.font = '700 11px system-ui, sans-serif';
      const w = ctx.measureText(t).width + 10, bx = s.x - w - r - 2, by = s.y - r - 18;
      ctx.fillStyle = '#ff7a1a'; roundRect(bx, by, w, 17, 8); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.fillText(t, bx + 5, by + 12.5);
    }
  }
  drawLoadTags(tags, gtags, [mL, mT, mR, mB]);
  // the truck
  if (S.trip) {
    const pos = posAt(S.trip.path, S.trip.mile), s = toScreen(pos.p);
    drawTruck(s.x, s.y, pos.ang, night);
  } else if (G.scene !== 'title') {
    const s = toScreen(HUB_TOWN[S.loc].p); drawTruck(s.x + 2, s.y - 14, 0, 0, 0.8);
  }
  // night tint
  updateCoach();
  if (night > 0) { ctx.fillStyle = `rgba(10,20,60,${night * 0.42})`; ctx.fillRect(0, 0, VW, VH); if (S.trip) { const s = toScreen(posAt(S.trip.path, S.trip.mile).p); const g = ctx.createRadialGradient(s.x, s.y, 4, s.x, s.y, 70); g.addColorStop(0, `rgba(255,230,150,${night * 0.35})`); g.addColorStop(1, 'rgba(255,230,150,0)'); ctx.fillStyle = g; ctx.fillRect(s.x - 70, s.y - 70, 140, 140); } }
}
const baseZ = () => Math.min(VW / WORLD.w, VH / WORLD.h);
// load tags on the city map: pay on top, pallets under it. Placed so they don't cover each other; tap one to pick.
function drawLoadTags(tags, gtags = [], R = [0, 0, VW, VH]) {
  G.tagHits = [];
  if (!tags.length && !gtags.length) return;
  const room = cap() - loadNow(), placed = [], F1 = '900 13px Overpass, system-ui, sans-serif', F2 = '700 10.5px Overpass, system-ui, sans-serif';
  const hit = (a) => placed.some(b => a.x < b.x + b.w + 3 && b.x < a.x + a.w + 3 && a.y < b.y + b.h + 3 && b.y < a.y + a.h + 3);
  ctx.font = '700 13px Overpass, system-ui, sans-serif';
  for (const t of [...tags, ...gtags.filter(g => !tags.some(t => t.id === g.id))]) { placed.push({ x: t.s.x - t.r - 2, y: t.s.y - t.r - 2, w: t.r * 2 + 4, h: t.r * 2 + 4 }); if (t.name) placed.push({ x: t.s.x + t.r + 2, y: t.s.y - 5, w: ctx.measureText(t.name).width + 4, h: 12 }); }
  // keep tags out from under the panel, trailer strip, side icons, map buttons and off the screen edges
  for (const id of ['panel', 'trailer', 'mapside', 'hud', 'b-map', 'b-zin', 'b-zout', 'b-center']) { const e = $(id); if (!e || e.classList.contains('gone') || e.style.display === 'none') continue; const r = e.getBoundingClientRect(); if (r.width && r.height) placed.push({ x: r.left - 2, y: r.top - 2, w: r.width + 4, h: r.height + 4 }); }
  if (HUB_TOWN[S.loc]) { const q = toScreen(HUB_TOWN[S.loc].p); placed.push({ x: q.x - 30, y: q.y - 34, w: 60, h: 30 }); }  // the truck sits above the city dot
  placed.push({ x: -9999, y: -9999, w: 9999 + 4, h: 99999 }, { x: VW - 4, y: -9999, w: 9999, h: 99999 }, { x: -9999, y: -9999, w: 99999, h: 9999 + 4 }, { x: -9999, y: VH - 4, w: 99999, h: 9999 });
  if (G.tagLoc !== S.loc) { G.tagLoc = S.loc; G.tagOff = {}; }
  // once a tag has a spot next to its dot it keeps it for this city visit, even if that spot runs off the screen or
  // under a panel (the user would rather lose sight of it than see it jump). Offsets are from the dot to the tag's
  // top center, so a tag that gets wider or narrower stays centered where it was.
  const TO = G.tagOff, keepAt = (key, t, w) => { const o = TO[key]; return o ? [t.s.x + o[0] - w / 2, t.s.y + o[1]] : null; };
  const keep = (key, t, pos, w) => { if (!TO[key]) TO[key] = [pos[0] + w / 2 - t.s.x, pos[1] - t.s.y]; };
  const onScreen = (b) => b.x + b.w > R[0] && b.x < VW && b.y + b.h > R[1] && b.y < VH;
  const byKept = (a, b) => (TO[b.k + b.id] ? 1 : 0) - (TO[a.k + a.id] ? 1 : 0) || a.s.y - b.s.y;
  for (const t of tags) t.k = 'l'; for (const t of gtags) t.k = 'g';
  for (const t of [...tags].sort(byKept)) {
    const os = t.ld ? boardOf(S.loc).orders.filter(o => o.to === t.id).sort((a, b) => surePay(b) - surePay(a)) : [];
    const l1 = os.length ? money(surePay(os[0])) + (os.length > 1 ? ` +${os.length - 1}` : '') : '📦 yours';
    const l2 = `${HUB[t.id].name} · ` + (os.length ? `${os.map(o => o.qty).join('/')} pallets${t.mine ? ` · 📦${t.mine}` : ''}` : `${t.mine} pallets`);
    ctx.font = F1; let w = ctx.measureText(l1).width; ctx.font = F2; w = Math.max(w, ctx.measureText(l2).width) + 14;
    const h = 30, x0 = t.s.x - w / 2, up = t.s.y - t.r - h - 5, dn = t.s.y + t.r + 5;
    const cand = [[x0, up], [x0, dn], [t.s.x - w - t.r, up + 6], [t.s.x + t.r, up + 6], [t.s.x - w - t.r - 6, t.s.y - h / 2]];
    for (let d = 1; d <= 4; d++) for (const dx of [0, -w / 2 - 4, w / 2 + 4]) cand.push([x0 + dx, up - d * (h + 4)], [x0 + dx, dn + d * (h + 4)]);
    for (let d = 1; d <= 3; d++) for (const dy of [0, -h - 4, h + 4]) cand.push([t.s.x - w - t.r - 6 - d * (w * 0.6), t.s.y - h / 2 + dy], [t.s.x + t.r + 6 + (d - 1) * (w * 0.6), t.s.y - h / 2 + dy]);
    const over = ([x, y]) => placed.reduce((n, q) => n + Math.max(0, Math.min(x + w, q.x + q.w) - Math.max(x, q.x)) * Math.max(0, Math.min(y + h, q.y + q.h) - Math.max(y, q.y)), 0);
    let pos = keepAt('l' + t.id, t, w) || cand.find(([x, y]) => !hit({ x, y, w, h })) || [...cand].sort((p, q) => over(p) - over(q))[0];
    keep('l' + t.id, t, pos, w);
    const b = { x: pos[0], y: pos[1], w, h }; placed.push(b);
    const fits = os.some(o => fitsLoad(o, room)), sel = G.pick === t.id, tcol = !os.length ? dropColor(t.id) : fits ? '#ffd02e' : '#c9ccd1';
    ctx.strokeStyle = '#1d2433'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(t.s.x, t.s.y); ctx.lineTo(clamp(t.s.x, b.x + 6, b.x + w - 6), clamp(t.s.y, b.y, b.y + h)); ctx.stroke();
    ctx.strokeStyle = tcol; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = '#1d2433'; ctx.beginPath(); ctx.arc(t.s.x, t.s.y, t.r + 3.5, 0, 7); ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = tcol; ctx.stroke();
    if (G.guide === t.id && firstTrip() && !sel) { const p = 5 + Math.sin(G.time * 5) * 3; ctx.fillStyle = 'rgba(255,208,46,.35)'; roundRect(b.x - p, b.y - p, w + p * 2, h + p * 2, 12); ctx.fill();
      ctx.font = '26px system-ui, sans-serif'; ctx.textAlign = 'right'; ctx.fillStyle = '#000'; ctx.fillText('👉', b.x - 8 - Math.abs(Math.sin(G.time * 4)) * 7, b.y + h / 2 + 9); }
    ctx.fillStyle = tcol;
    roundRect(b.x, b.y, w, h, 8); ctx.fill(); ctx.strokeStyle = sel ? '#fff' : t.mine ? (os.length ? dropColor(t.id) : '#fff') : '#1d2433'; ctx.lineWidth = sel ? 3 : t.mine ? 2.5 : 1.5; ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = !os.length ? '#fff' : '#1d2433';
    ctx.font = F1; ctx.fillText(l1, b.x + w / 2, b.y + 14); ctx.font = F2; ctx.fillText(l2, b.x + w / 2, b.y + 26);
    if (onScreen(b)) G.tagHits.push({ id: t.id, ...b });
  }
  for (const t of [...gtags].sort(byKept)) {
    if (t.via) { // a stop you added by tapping the city
      const txt = '📍 Your stop'; ctx.font = '800 11px Overpass, system-ui, sans-serif';
      const w = ctx.measureText(txt).width + 14, h = 19, x0 = t.s.x - w / 2, up = t.s.y - t.r - h - 5, dn = t.s.y + t.r + 5;
      const cand = [[x0, up], [x0, dn], [t.s.x + t.r + 3, t.s.y - h / 2], [t.s.x - w - t.r - 3, t.s.y - h / 2]];
      for (let d = 1; d <= 3; d++) for (const dx of [0, -w / 2 - 4, w / 2 + 4]) cand.push([x0 + dx, up - d * (h + 4)], [x0 + dx, dn + d * (h + 4)]);
      const pos = keepAt('g' + t.id, t, w) || cand.find(([x, y]) => !hit({ x, y, w, h })) || cand[0], b = { x: pos[0], y: pos[1], w, h }; placed.push(b); keep('g' + t.id, t, pos, w);
      ctx.strokeStyle = '#1d2433'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(t.s.x, t.s.y, t.r + 3.5, 0, 7); ctx.stroke(); ctx.lineWidth = 2; ctx.strokeStyle = '#ff7a1a'; ctx.stroke();
      ctx.fillStyle = '#ff7a1a'; roundRect(b.x, b.y, w, h, 9); ctx.fill(); ctx.strokeStyle = G.pick === t.id ? '#fff' : '#1d2433'; ctx.lineWidth = G.pick === t.id ? 3 : 1.5; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(txt, b.x + w / 2, b.y + 13.5);
      if (onScreen(b)) G.tagHits.push({ id: t.id, via: true, ...b });
      continue;
    }
    const added = G.gx?.loc === S.loc && G.gx.ids.includes(t.id), canAdd = !added && !S.trip && t.gg.some(x => !x.posted);
    const g = t.gg[0], txt = `${added ? '✓ ' : canAdd ? '+ ' : ''}${g.icon} ${g.txt}${t.gg.length > 1 ? ` +${t.gg.length - 1}` : ''}`;
    ctx.font = '800 11px Overpass, system-ui, sans-serif';
    const w = ctx.measureText(txt).width + 14, h = 19, x0 = t.s.x - w / 2, up = t.s.y - t.r - h - 5, dn = t.s.y + t.r + 5;
    const cand = [[t.s.x - w - t.r - 3, t.s.y - h / 2], [x0, dn], [x0, up], [t.s.x + t.r + 3, t.s.y - h / 2]];
    for (let d = 1; d <= 3; d++) for (const dx of [0, -w / 2 - 4, w / 2 + 4]) cand.push([x0 + dx, dn + d * (h + 4)], [x0 + dx, up - d * (h + 4)]);
    for (let d = 1; d <= 3; d++) for (const dy of [0, -h - 4, h + 4]) cand.push([t.s.x - w - t.r - 3 - d * w * 0.6, t.s.y - h / 2 + dy], [t.s.x + t.r + 3 + d * w * 0.6, t.s.y - h / 2 + dy]);
    const over = ([x, y]) => placed.reduce((n, q) => n + Math.max(0, Math.min(x + w, q.x + q.w) - Math.max(x, q.x)) * Math.max(0, Math.min(y + h, q.y + q.h) - Math.max(y, q.y)), 0);
    const pos = keepAt('g' + t.id, t, w) || cand.find(([x, y]) => !hit({ x, y, w, h })) || [...cand].sort((p, q) => over(p) - over(q))[0], b = { x: pos[0], y: pos[1], w, h }; placed.push(b);
    keep('g' + t.id, t, pos, w);
    if (Math.hypot(clamp(t.s.x, b.x, b.x + w) - t.s.x, clamp(t.s.y, b.y, b.y + h) - t.s.y) > t.r + 9) { ctx.strokeStyle = 'rgba(107,68,35,.8)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(t.s.x, t.s.y); ctx.lineTo(clamp(t.s.x, b.x, b.x + w), clamp(t.s.y, b.y, b.y + h)); ctx.stroke(); }
    const posted = t.gg.every(x => x.posted);
    ctx.globalAlpha = posted ? 0.85 : 1; ctx.fillStyle = '#6b4423'; roundRect(b.x, b.y, w, h, 9); ctx.fill();
    ctx.strokeStyle = added ? '#ff7a1a' : '#fff'; ctx.lineWidth = added ? 3 : 1.5; if (posted) ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(txt, b.x + w / 2, b.y + 13.5); ctx.globalAlpha = 1;
    if (onScreen(b)) G.tagHits.push({ id: t.id, gig: true, ...b });
  }
}
// the little "pick this load" popup next to a city on the map
function closePick() { $('pick')?.remove(); G.pick = null; }
function openPick(id) {
  closePick();
  const b = boardOf(S.loc), room = cap() - loadNow(), os = b.orders.filter(o => o.to === id).sort((a, c) => surePay(c) - surePay(a));
  const mine = S.cargo.filter(o => o.to === id), back = mine.filter(canUnload), kept = mine.filter(o => !canUnload(o));
  if (!os.length && !mine.length) return;
  G.pick = id;
  const row = (o, on) => { const g = GOOD[o.g], fits = on || fitsLoad(o, room);
    return `<div class="pk${on ? ' on' : ''}"><div class="pt1"><span>${g.icon} <b>${o.qty} pallets</b> ${g.name.toLowerCase()}</span><b class="pp">${money(surePay(o))}</b></div>
      <div class="bdg">${whenBadge(o)}${o.pick ? '<span class="b pick">🏅 Dispatch pick</span>' : ''}${o.rush ? '<span class="b rush">Rush</span>' : ''}${g.perish ? '<span class="b cold">❄ Cold</span>' : ''}${g.fragile ? '<span class="b frag">Fragile</span>' : ''}${heavyBadge(g)}</div>
      ${on ? `<button class="pb" data-a="u:${o.id}">✓ Loaded · put it back</button>` : fits ? `<button class="pb primary${firstTrip() ? ' nudge' : ''}" data-a="l:${o.id}">📦 Pick this load</button>` : !canHaul(o) ? `<button class="pb" data-a="dealer">🚛 Needs the ${haulNeed(o)} or better</button>` : `<button class="pb" disabled>Needs ${o.qty} spots, you have ${room}</button>`}</div>`; };
  const el = document.createElement('div'); el.id = 'pick';
  const info = cityInfo(id, S.loc), isVia = via().includes(id);
  el.innerHTML = `<div class="pkh"><b>${HUB[id].name}, ${HUB[id].st}</b><small>${Math.round(hubMiles(S.loc, id)).toLocaleString()} mi</small><button data-a="x" aria-label="Close">✕</button></div>
    ${info.length ? `<div class="cis">${info.join('')}</div>` : ''}${isVia ? '<div class="cvia"><span>📍 One of your stops</span><button class="mini" data-a="rmvia">✕ Remove</button></div>' : ''}
    ${back.map(o => row(o, true)).join('')}${os.map(o => row(o, false)).join('')}
    ${kept.length ? `<div class="pkk">📦 ${kept.reduce((a, o) => a + o.qty, 0)} pallets already in your trailer for here</div>` : ''}`;
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) el.addEventListener(t, e => e.stopPropagation());
  el.onclick = e => { const btn = e.target.closest('[data-a]'); if (!btn) return; unlockAudio(); const a = btn.dataset.a; sfx('tap');
    if (a === 'x') return closePick();
    if (a === 'dealer') { closePick(); return openDealer(() => showCity()); }
    if (a === 'rmvia') { toggleVia(id, false); closePick(); toast(`Took ${HUB[id].name} off your route`); return showCity(); }
    const [k, oid] = a.split(':');
    if (k === 'l') { const o = b.orders.find(x => x.id === +oid); if (!o || !fitsLoad(o, cap() - loadNow())) return; loadOrder(o); funnel(4); sfx('cash'); }
    if (k === 'u') { const o = S.cargo.find(x => x.id === +oid); if (!o) return; unloadOrder(o); toast(`Put back: ${o.qty} → ${HUB[o.to].name}`); }
    closePick(); showCity();
    const more = boardOf(S.loc).orders.some(o => o.to === id && fitsLoad(o, cap() - loadNow()));
    if (more) requestAnimationFrame(() => openPick(id));
  };
  placePop(el, id);
}
function placePop(el, id) {
  el.style.visibility = 'hidden'; document.body.append(el);
  const r = cv.getBoundingClientRect(), sp = toScreen(HUB_TOWN[id].p), top0 = topInset() + 6, bot = VH - bottomInset() - 6, right = VW - rightInset() - 6;
  el.style.maxHeight = (bot - top0) + 'px';
  const w = el.offsetWidth, h = el.offsetHeight;
  let x = clamp(sp.x - w / 2, 6, right - w), y = sp.y - h - 30;
  if (y < top0) y = sp.y + 22;
  if (y + h > bot) { // no room above or below: open beside the city
    y = clamp(sp.y - h / 2, top0, Math.max(top0, bot - h));
    x = sp.x + 26 + w <= right ? sp.x + 26 : sp.x - 26 - w >= 6 ? sp.x - 26 - w : x;
  }
  el.style.left = (r.left + x) + 'px'; el.style.top = (r.top + y) + 'px'; el.style.visibility = '';
}
// ---- your own stops: tap any city on the loads map or in the planner to see what's there and add it to your route.
// S.via keeps them (saved) until you remove them or get there (visitHub).
const via = () => (S.via = (S.via || []).filter(id => HUB[id]));
function toggleVia(id, on) { const v = via(); S.via = on ? [...new Set([...v, id])] : v.filter(x => x !== id); G.cr = null; save(); }
// what's in a city for you: family, story, service center, gigs, parts, magnets, lookouts on the way
function cityInfo(id, from) {
  const out = [], h = HUB[id], g = storyGoal(), c = col();
  const add = (ic, html) => out.push(`<div class="ci"><i>${ic}</i><span>${html}</span></div>`);
  if (id === S.home) add('🏠', '<b>Home.</b> Stop by to fill the family meter and sleep for free.');
  if (id === S.mom) add('👵', '<b>Mom lives here.</b> Dinner, a family boost and sometimes a little cash.');
  if (g && !firstTrip() && storyHub() === id) add(g.build != null ? '🏗️' : '📖', `<b>Grandpa's logbook:</b> ${g.text}`);
  else if (id === 'HFW' && story().p >= 6) add('🏗️', `<b>Halfway:</b> ${townBuilt()} of ${STAGES.length} buildings rebuilt`);
  if (isShop(id)) add('🔧', '<b>Big Rig service center:</b> full overhauls, upgrades and chrome.');
  for (const q of S.quests?.active || []) if (((q.must || []).includes(id) && !q.seen.includes(id)) || q.to === id) add(q.icon, `<b>${q.title}</b> · ${gigStatus(q)}`);
  for (const p of parts()) if (p.at === id) add('📦', `<b>${partName(p)}</b> is waiting here (${partWhen(p)})`);
  const mine = S.cargo.filter(o => o.to === id).reduce((a, o) => a + o.qty, 0); if (mine) add('📦', `You're carrying <b>${mine} pallets</b> for here`);
  const mags = magStates(h.st, id).filter(x => !c.mags[x]); if (mags.length && !firstTrip()) add('🧲', `New magnet: <b>${mags.map(x => STATE_NAMES[x]).join(', ')}</b>`);
  // lookouts on the way there, or close to the city
  const L = [];
  if (from && from !== id && !firstTrip()) {
    const path = buildPath(shortest(from, id)), cp = HUB_TOWN[id].p;
    for (const lo of lookPts()) {
      if (!unl('looks') && g?.look !== lo.id) continue;
      let best = 1e9; for (let i = 1; i < path.length; i++) if (path[i - 1].p && path[i].p) best = Math.min(best, segProj(lo.p, path[i - 1].p, path[i].p).d);
      const near = Math.hypot(lo.p.x - cp.x, lo.p.y - cp.y) < 22;
      if (best < 5 || near) L.push(`${lo.name}${g?.look === lo.id ? ' 📖' : c.looks[lo.id] ? ' <small>✓ seen</small>' : ' <b class="new">new</b>'}`);
    }
  }
  if (L.length) add('📷', `<b>Lookout${L.length > 1 ? 's' : ''} on the way:</b> ${L.join(', ')}`);
  return out;
}
function openInfo(id) {
  closePick(); const h = HUB[id]; if (!h) return;
  G.pick = id;
  const P = G.scene === 'plan' ? G.plan : null, from = P ? (P.chain.includes(id) ? P.from : P.chain[P.chain.length - 1]) : S.loc, on = via().includes(id);
  const info = cityInfo(id, from), nd = needsOf(id);
  const el = document.createElement('div'); el.id = 'pick'; el.className = 'cinfo';
  el.innerHTML = `<div class="pkh"><b>${h.name}, ${h.st}</b><small>${Math.round(hubMiles(from, id)).toLocaleString()} mi</small><button data-a="x" aria-label="Close">✕</button></div>
    ${info.length ? `<div class="cis">${info.join('')}</div>` : `<div class="ci0">No loads for ${h.name} on this board.</div>`}
    <div class="cnb">${nd.length ? `Needs ${nd.map(n => GOOD[n.g].icon).join(' ')} · ` : ''}Ships ${MAKES[id].map(x => GOOD[x].icon).join(' ')}</div>
    <div class="cact"><div class="cask">${on ? '📍 This is one of your stops. It stays on your route until you remove it or get there.' : `Add ${h.name} to your route?`}</div>
    ${on ? '<button class="pb" data-a="rm">✕ Remove from my route</button>' : '<button class="pb primary" data-a="add">📍 Yes, route me there</button>'}
    ${P ? '' : `<button class="pb" data-a="more">More about ${h.name}</button>`}</div>`;
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'wheel']) el.addEventListener(t, e => e.stopPropagation());
  el.onclick = e => { const btn = e.target.closest('[data-a]'); if (!btn) return; unlockAudio(); const a = btn.dataset.a; sfx('tap');
    if (a === 'x') return closePick();
    closePick();
    if (a === 'more') { G.tab = 'cities'; G.sel = id; return showCity(false); }
    if (a === 'add') { toggleVia(id, true); toast(`📍 ${h.name} is on your route`); }
    if (a === 'rm') { toggleVia(id, false); toast(`Took ${h.name} off your route`); }
    if (P && G.plan === P) planVia(P, id, a === 'add'); else if (G.scene === 'city') showCity();
  };
  placePop(el, id);
}
// the planner after adding or removing one of your stops
function planVia(P, id, on) {
  if (!on) { if (P.chain.includes(id) || P.order) return setOrder(P, planStops(P).filter(x => x !== id)); return refreshPlan(); }
  if (P.order) return setOrder(P, [...planStops(P).filter(x => x !== P.end && x !== id), id]);
  if (P.custom || P.re) { const seg = shortest(P.chain[P.chain.length - 1], id); if (seg.length) P.chain.push(...seg.slice(1)); P.custom = true; }
  else P.chain = bestChain(P.from, [...new Set([...S.cargo.map(o => o.to), ...gigExtra(), ...via()])].filter(x => x !== P.end && x !== P.from), P.end);
  refreshPlan();
}
function nightAmt(h) { const t = h % 24; if (t >= 21 || t < 5) return 1; if (t >= 19) return (t - 19) / 2; if (t < 7) return 1 - (t - 5) / 2; return 0; }
const LAND = ['#f7e8b8', '#e3efc0', '#f8dcc2', '#d6ecc4', '#f5e4c6', '#ebe2f3', '#fbeed0'];
function landColor(st) { let h = 0; for (const c of st) h = h * 31 + c.charCodeAt(0); return LAND[Math.abs(h) % LAND.length]; }
function textHalo(t, x, y, col, z) { ctx.lineWidth = 3 / z; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.strokeText(t, x, y); ctx.fillStyle = col; ctx.fillText(t, x, y); }
const signK = () => PREFS.sign ?? 1;
// road sign: interstate (blue/red), US highway (white), turnpike (green). Sizes are screen pixels times the sign setting.
function shield(hw, x, y, z) {
  const num = hw.replace(/^[A-Z]+-/, ''), k = signK() / z, us = hw.startsWith('US-'), tpk = hw === 'FL-TPK';
  const w = (num.length > 2 ? 30 : num.length > 1 ? 25 : 21) * k, h = 23 * k;
  ctx.save(); ctx.translate(x, y);
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 3 * k * z; ctx.shadowOffsetY = 1.2 * k * z;
  ctx.beginPath();
  if (tpk) { roundRect(-w / 2, -h / 2, w, h * 0.9, 4 * k); ctx.fillStyle = '#1b7a3d'; ctx.fill(); }
  else if (us) {
    ctx.moveTo(-w / 2, -h / 2 + 3 * k); ctx.quadraticCurveTo(-w / 4, -h / 2 - 2 * k, 0, -h / 2 + 1.5 * k); ctx.quadraticCurveTo(w / 4, -h / 2 - 2 * k, w / 2, -h / 2 + 3 * k);
    ctx.lineTo(w / 2, h * 0.05); ctx.quadraticCurveTo(w / 2, h / 2, 0, h * 0.6); ctx.quadraticCurveTo(-w / 2, h / 2, -w / 2, h * 0.05); ctx.closePath();
    ctx.fillStyle = '#fff'; ctx.fill();
  } else {
    ctx.moveTo(-w / 2, -h / 2); ctx.lineTo(w / 2, -h / 2); ctx.lineTo(w / 2, h * 0.1);
    ctx.quadraticCurveTo(w / 2, h / 2, 0, h * 0.62); ctx.quadraticCurveTo(-w / 2, h / 2, -w / 2, h * 0.1); ctx.closePath();
    ctx.fillStyle = '#1f4fa8'; ctx.fill();
  }
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.5 * k; ctx.strokeStyle = us ? '#1d2433' : '#fff'; ctx.stroke();
  if (!us && !tpk) { ctx.save(); ctx.clip(); ctx.fillStyle = '#c8202f'; ctx.fillRect(-w / 2, -h / 2, w, 6 * k); ctx.restore(); }
  ctx.fillStyle = us ? '#1d2433' : '#fff'; ctx.font = '800 ' + ((tpk ? 10 : num.length > 2 ? 11.5 : 13) * k) + 'px Overpass, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(num, 0, (us ? 3 : tpk ? -1 : 3.5) * k);
  ctx.restore(); ctx.textBaseline = 'alphabetic';
}
function flag(x, y) {
  ctx.strokeStyle = '#222'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 22); ctx.stroke();
  const wv = Math.sin(G.time * 6) * 2;
  ctx.fillStyle = '#e8322e'; ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x + 15, y - 18 + wv); ctx.lineTo(x, y - 13); ctx.fill();
}
// top-down semi: trailer + cab, rotated to the road's heading
function drawTruck(x, y, ang, night, sc = 1) {
  const s = (G.portrait ? 1.1 : 1.25) * sc;
  const bob = S.trip && !G.modal && !G.paused ? Math.sin(G.time * 18) * 0.4 : 0;
  ctx.save(); ctx.translate(x, y + bob); ctx.rotate(ang); ctx.scale(s, s);
  const lk = S.look || RIG_STOCK; // your Rig Shop look
  if (lk.glow !== 'none' && night > 0.3) { ctx.fillStyle = lk.glow + '66'; ctx.beginPath(); ctx.ellipse(-4, 0, 28, 13, 0, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(-25, -6, 42, 14);
  ctx.fillStyle = MURAL_COLOR[lk.mural] || lk.trailer; ctx.strokeStyle = '#333'; ctx.lineWidth = 1;
  roundRect(-26, -7, 30, 14, 2); ctx.fill(); ctx.stroke(); // trailer
  ctx.fillStyle = lk.mural === 'none' || lk.mural === 'logo' ? lk.accent : '#ffffff88'; ctx.fillRect(-24, -2, 26, 4);
  ctx.fillStyle = lk.cab; roundRect(5, -6.5, 11, 13, 3); ctx.fill(); ctx.stroke(); // cab
  if (lk.decal !== 'none') { ctx.fillStyle = lk.decal === 'flames' ? '#f77f00' : lk.accent; ctx.fillRect(9, -1.5, 7, 3); }
  ctx.fillStyle = '#9fd3ff'; ctx.fillRect(12.5, -5, 2.5, 10); // windshield
  ctx.fillStyle = lk.stacks === 'stock' ? '#777' : '#eee'; ctx.fillRect(4.6, -8, 1.5, 3); if (lk.stacks === 'twin') ctx.fillRect(4.6, 5, 1.5, 3); // stacks
  if (lk.lights) { ctx.fillStyle = night > 0.3 ? '#ffd23f' : '#ffb000'; for (let i = -1; i <= 1; i++) ctx.fillRect(14.5, i * 3.4 - 0.8, 1.6, 1.6); }
  if (night > 0.3) { ctx.fillStyle = 'rgba(255,240,170,.55)'; ctx.beginPath(); ctx.moveTo(16, -4); ctx.lineTo(40, -11); ctx.lineTo(40, 11); ctx.lineTo(16, 4); ctx.fill(); }
  ctx.restore();
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// ------------------------------------------------------------------ map input (pan / pinch / tap)
const ptrs = new Map();
let gesture = null;
function setupMapInput() {
  cv.addEventListener('pointerdown', e => {
    unlockAudio();
    if (e.pointerType === 'touch' && !G.touchUI) { G.touchUI = true; layout(); }
    cv.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) gesture = { type: 'pan', sx: e.clientX, sy: e.clientY, cx: G.cam.x, cy: G.cam.y, moved: 0 };
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; gesture = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: G.cam.z, moved: 99 }; }
  });
  cv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!gesture) return;
    if (gesture.type === 'pan' && ptrs.size === 1) {
      const dx = e.clientX - gesture.sx, dy = e.clientY - gesture.sy;
      gesture.moved = Math.max(gesture.moved, Math.hypot(dx, dy));
      if (gesture.moved > 6) { if (G.pick) closePick(); G.cam.x = gesture.cx - dx / G.cam.z; G.cam.y = gesture.cy - dy / G.cam.z; if (G.follow && S.trip) { G.follow = false; updatePad(); } }
    } else if (gesture.type === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], r = cv.getBoundingClientRect();
      const f = (gesture.z0 * Math.hypot(a.x - b.x, a.y - b.y) / gesture.d0) / G.cam.z;
      zoomAt(f, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top);
    }
  });
  const up = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (gesture?.type === 'pan' && gesture.moved <= 6 && e.type === 'pointerup') { const r = cv.getBoundingClientRect(); mapTap(e.clientX - r.left, e.clientY - r.top); }
    if (ptrs.size === 0) gesture = null;
    else if (ptrs.size === 1) { const p = [...ptrs.values()][0]; gesture = { type: 'pan', sx: p.x, sy: p.y, cx: G.cam.x, cy: G.cam.y, moved: 99 }; }
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
}
function hubAt(x, y, rad = 26) {
  let best = null, bd = rad;
  const onRoute = G.scene === 'plan' && G.plan ? new Set(G.plan.chain) : new Set();
  const bdx = boardDests();
  for (const h of ALL_HUBS) { const s = toScreen(HUB_TOWN[h.id].p), d = Math.hypot(s.x - x, s.y - y) - (onRoute.has(h.id) || bdx[h.id] ? 8 : 0); if (d < bd) { bd = d; best = h.id; } }
  if (G.scene === 'plan' && G.plan) { // junctions on the route or next to its end win if they're close to the tap
    const cur = G.plan.chain[G.plan.chain.length - 1], near = new Set([cur, ...ADJ[cur].map(n => n.to), ...onRoute]);
    for (const j of JUNCTIONS) { const s = toScreen(j.town.p), d = Math.hypot(s.x - x, s.y - y) - (near.has(j.id) ? 8 : 0); if (d < bd && (near.has(j.id) || d < rad * 0.5)) { bd = d; best = j.id; } }
  }
  return best;
}
function mapTap(x, y) {
  if (loadsView()) {
    const pad = G.touchUI ? 8 : 3, t = (G.tagHits || []).find(b => x > b.x - pad && x < b.x + b.w + pad && y > b.y - pad && y < b.y + b.h + pad);
    if (t?.via) { sfx('tap'); return G.pick === t.id ? closePick() : openInfo(t.id); }
    if (t?.gig && gigCities().has(t.id)) { sfx('tap'); closePick(); const gx = gigExtra(), i = gx.indexOf(t.id);
      if (i >= 0) { gx.splice(i, 1); toast(`Took ${HUB[t.id].name} off your route`); } else { gx.push(t.id); toast(`${gigIcon(t.id)} Added ${HUB[t.id].name} to your route`); }
      G.cr = null; showCity(); return; }
    if (t?.gig) { sfx('tap'); closePick(); G.gigOpen = true; showCity(); const gb = document.querySelector('#panel .gigbar') || document.querySelector('#panel .gigs'); gb?.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    if (t) { sfx('tap'); return G.pick === t.id ? closePick() : openPick(t.id); }
  }
  const id = hubAt(x, y, G.touchUI ? 34 : 24); if (!id) return closePick();
  if (G.scene === 'plan' && G.plan) {
    const P = G.plan, cur = P.chain[P.chain.length - 1];
    if (HUB[id] && via().includes(id) && id !== P.from) { sfx('tap'); return G.pick === id ? closePick() : openInfo(id); }
    if (id === cur && P.chain.length > 1) P.chain.pop();
    else if (P.chain.includes(id) && id !== cur) { P.chain = P.chain.slice(0, P.chain.lastIndexOf(id) + 1); toast(`Route cut back to ${nodeName(id)}`); }
    else if (ADJ[cur].some(n => n.to === id)) P.chain.push(id);
    else if (HUB[id]) { sfx('tap'); return G.pick === id ? closePick() : openInfo(id); }
    else { toast(`${nodeName(id)} isn't one road away from ${nodeName(cur)}. Pick a glowing city or junction ◆.`); return; }
    P.custom = true; sfx('tap'); refreshPlan();
  } else if (G.scene === 'city' && loadsView() && id !== S.loc && (boardDests()[id] || S.cargo.some(o => o.to === id))) {
    sfx('tap'); openPick(id);
  } else if (G.scene === 'city' && loadsView() && id !== S.loc) {
    sfx('tap'); G.pick === id ? closePick() : openInfo(id);
  } else if (G.scene === 'city') {
    closePick();
    G.tab = 'cities'; G.sel = id === S.loc ? null : id; if (!G.sel) G.tab = 'loads';
    sfx('tap'); showCity(false);
  }
}

// ------------------------------------------------------------------ scenes & panels
function setScene(sc) {
  if (sc === 'garage' && G.scene !== 'garage') track('garage_visit', { cond: Math.round(S.truck.cond ?? 100), money: Math.round(S.money) });
  closePick();
  G.scene = sc;
  $('hud').classList.toggle('gone', sc === 'title'); hudKey = ''; updateHUD();
  if (sc === 'title') showTitle();
  else if (sc === 'city') showCity(true);
  else if (sc === 'plan') showPlan();
  else if (sc === 'garage') showGarage();
  else if (sc === 'drive') { hidePanel(); }
  updatePad(); layout(); updateTrailer();
  if (sc === 'drive') { G.cam.z = clamp(Math.max(G.cam.z, zoomFor(500)), zMin(), zMax()); }
  else if (sc === 'garage') fitUS();
}
function panel(html, acts) {
  const p = $('panel'), keep = p.classList.contains('gone') ? 0 : p.scrollTop;
  // a panel with __drawer gets a handle on top: tap it to slide the panel down to just its buttons (more map), tap again to open
  const dr = acts.__drawer;
  p.innerHTML = (dr ? `<button class="drw" data-a="__drw" aria-label="${PREFS.shut ? 'Show details' : 'Hide details'}"><span>${dr} <i>▴ Show</i></span></button>` : '') + html;
  p.classList.remove('gone'); p.classList.toggle('hasdock', html.includes('class="dock"')); p.classList.toggle('drawer', !!dr); p.classList.toggle('shut', !!dr && !!PREFS.shut);
  p.scrollTop = acts.__keepScroll ? keep : 0;
  p.onclick = e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; unlockAudio();
    if (b.dataset.a === '__drw') { if (Date.now() - (p._sw || 0) > 450) toggleDrawer(); return; }
    const f = acts[b.dataset.a]; if (f) { sfx('tap'); f(b); } };
  { let y0 = null; const h = p.querySelector('.drw'); // swipe the handle down to close, up to open
    if (h) { h.onpointerdown = e => { y0 = e.clientY; }; h.onpointerup = e => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; if (Math.abs(dy) > 24) { p._sw = Date.now(); if ((dy > 0) !== !!PREFS.shut) toggleDrawer(); } }; } }
  layout();
}
function toggleDrawer() {
  const p = $('panel'), b = p.querySelector('.drw'); if (!b) return;
  sfx('tap'); PREFS.shut = !PREFS.shut; savePrefs(); closePick();
  const b0 = bottomInset(), r0 = rightInset();
  p.classList.toggle('shut', PREFS.shut); b.setAttribute('aria-label', PREFS.shut ? 'Show details' : 'Hide details'); p.scrollTop = 0;
  layout(); updateTrailer();
  G.cam.y += (bottomInset() - b0) / 2 / G.cam.z; G.cam.x += (rightInset() - r0) / 2 / G.cam.z; // keep the same spot in the middle of the visible map
  draw();
}
function hidePanel() { $('panel').classList.add('gone'); }
function statLine() { return ''; } // money, time and pallets live in the status bar (#hud) on every screen
function showTitle() {
  hidePanel(); if (firstTrip()) funnel(1);
  const going = S.stats.drops || S.trip || S.cargo.length || S.stats.miles;
  openModal(`<div class="title"><div class="tsign"><div class="logo">🚛</div><h1>LONG HAUL</h1><div class="tag">Truckin' the trade routes of America</div></div>
    <p>Load pallets for cities that need them, plan a route that drops them all off, and beat the clock for bonuses. Real US cities, real interstates.</p>
    <div class="btns col"><button class="primary" data-a="play">${going ? 'Continue' : 'Start driving'}</button>
    ${going ? '<button data-a="new">Start over</button>' : ''}</div><div class="credit">Cover art made with RUN.world image generation</div></div>`, {
    play: () => { closeModal(); unlockAudio(); sfx('horn'); funnel(2); if (firstTrip() || (S.onb && S.trip)) return setScene(S.trip ? 'drive' : 'city'); const go = () => dailyReward(() => setScene(S.trip ? 'drive' : 'city')); if (!S.home) showHomePicker(go); else go(); },
    new: () => confirmBox('Start over with a new truck and $2,500? Your progress will be lost.', () => { const dl = S.daily; S = freshSave(); S.daily = dl; save(); closeModal(); setScene('city'); }),
  }, true);
  const m = $('modal'); const abs = (f) => `url("${new URL(f, location.href).href}")`; m.style.setProperty('--cover-tall', abs('./title-tall.jpg')); m.style.setProperty('--cover-wide', abs('./title-wide.jpg')); m.classList.add('cover');
}
const goodChip = (g, qty, cls = '') => `<span class="chip ${cls}" title="${GOOD[g].name}">${GOOD[g].icon}${qty != null ? `<b>${qty}</b>` : ''}</span>`;
function tags(o) {
  const g = GOOD[o.g];
  return `${o.flex ? '<span class="rush flex">🌿 EASY-GOING · NO CLOCK</span>' : ''}${o.pick ? '<span class="rush pick">🏅 DISPATCH PICK +25%</span>' : ''}${o.rush ? '<span class="rush">RUSH</span>' : ''}${g.fragile ? '<span class="tg">fragile</span>' : ''}${g.perish ? '<span class="tg">keep cold</span>' : ''}`;
}
function trailerBox() {
  const used = loadNow(), c = cap();
  const cells = Array.from({ length: c }, (_, i) => `<i class="${i < used ? 'on' : ''}"></i>`).join('');
  const rows = [...S.cargo].sort((a, b) => dueKey(a) - dueKey(b)).map(o => `<div class="cg"><span>${GOOD[o.g].icon} <b>${o.qty}</b> ${GOOD[o.g].name} → <b>${HUB[o.to].name}</b> <small>${Math.round(hubMiles(S.loc, o.to))} mi</small><br>${timeTag(o)} <small>${money(surePay(o))}${o.flex ? '' : ' + bonus'}</small></span>${canUnload(o) ? `<button class="mini" data-a="u:${o.id}">Unload</button>` : ''}</div>`).join('');
  return `<div class="trailer"><div class="tl"><b>Your trailer</b><span>${used}/${c} pallets</span></div><div class="cells">${cells}</div>${rows || '<div class="empty">Empty. Load some pallets below.</div>'}</div>`;
}
function famLine() {
  if (!S.home) return '';
  const f = Math.round(S.family ?? 0);
  const state = f >= FAMILY_BONUS_AT ? '<b class="pos">+10% family pride on deliveries</b>' : f < HOMESICK_AT ? '<b class="neg">homesick: mood drops twice as fast</b>' : 'no pay bonus below 60%';
  return `<div class="fam"><span>🏠 Family ${f}% · ${state}</span><small>Home: ${HUB[S.home].name} · Mom: ${HUB[S.mom].name}</small></div>`;
}
function checkEventsHere() {
  const msgs = [];
  for (const q of [...S.quests.active]) if ((q.type === 'event' || q.type === 'show') && q.to === S.loc && S.hour >= q.startAt && S.hour <= q.endAt) msgs.push(finishGig(q));
  return msgs;
}
function cityTags(id) {
  return [id === S.home && 'Home', id === S.mom && "Mom's", isShop(id) && 'Service center', parts().some(p => p.at === id) && '📦 Pickup', storyHub() === id && (storyGoal().build != null ? '🏗️ Rebuild' : '📖 Story'), id === 'HFW' && story().p >= 6 && !storyGoal() && '🏗️ Rebuilt', gigCities().has(id) && 'Gig stop'].filter(Boolean).map(t => `<span class="ptag">${t}</span>`).join('');
}
const ordinal = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');
// the time rule of a load in plain words
function whenBadge(o) {
  if (o.flex || (o.dueAt == null && o.early == null)) return '<span class="b easy">🌿 No clock</span>';
  if (o.dueAt == null) return `<span class="b clk">⚡ +${money(earlyMax(o))} if there in ${dur(o.early)}</span>`;
  if (S.hour <= o.earlyAt) return `<span class="b clk">⚡ +${money(earlyMax(o))} if there in ${dur(o.earlyAt - S.hour)}</span>`;
  if (S.hour <= o.dueAt) return `<span class="b clk">Due in ${dur(o.dueAt - S.hour)}</span>`;
  return `<span class="b late">Late ${dur(S.hour - o.dueAt)}</span>`;
}
function loadCard(o, room) {
  const on = !!S.cargo.find(c => c.id === o.id), fits = on || fitsLoad(o, room), g = GOOD[o.g];
  return `<button class="load ${on ? 'on' : ''} ${fits ? '' : 'nofit'}" data-to="${o.to}" data-a="${on ? 'u' : 'l'}:${o.id}" ${fits ? '' : 'disabled'}>
    <div class="m"><div class="lc">${HUB[o.to].name}, ${HUB[o.to].st}</div>
    <div class="what">${g.icon} ${o.qty} pallets ${g.name.toLowerCase()} · ${o.miles.toLocaleString()} mi</div>
    <div class="bdg">${whenBadge(o)}${o.pick ? '<span class="b pick">🏅 Dispatch pick</span>' : ''}${o.rush ? '<span class="b rush">Rush</span>' : ''}${g.perish ? '<span class="b cold">❄ Cold</span>' : ''}${g.fragile ? '<span class="b frag">Fragile</span>' : ''}${heavyBadge(g)}</div></div>
    <div class="pay"><b>${money(surePay(o))}</b></div>${fits ? `<span class="add">${on ? '✓' : '+'}</span>` : `<span class="need">${canHaul(o) ? `needs ${o.qty}` : '🚛 bigger truck'}</span>`}</button>`;
}
// 6. waiting keeps the board you have; it only changes if it runs out while you wait
function waitHere() {
  const b0 = boardOf(S.loc);
  passTime(6); S.driver.fatigue = clamp(S.driver.fatigue - 25, 0, 100); expireGigs();
  const fresh = boardOf(S.loc) !== b0;
  const m = checkEventsHere(); save(); showCity();
  if (m.length) showMsgs(m, S.loc, () => {}); else toast(fresh ? 'You rest a while. New loads are posted.' : 'You rest a while.');
}
// a night's sleep in town: free at home, a motel anywhere else. Loads in the trailer keep their clock.
const MOTEL = 90;
function sleepHere() {
  const home = S.loc === S.home, rosa = !home && rosaRoom();
  passTime(8); S.driver.fatigue = 0;
  if (home) { S.driver.mood = 100; S.family = 100; } else if (rosa) mood(25); else { S.money -= MOTEL; mood(20); sfx('cash'); }
  expireGigs();
  const m = checkEventsHere(); save(); showCity();
  if (m.length) showMsgs(m, S.loc, () => {}); else toast(home ? '🏠 A night at home. You feel brand new.' : rosa ? "🍳 Slept in Rosa's spare room. She left you a slice of cobbler." : '🏨 Slept 8h at a motel. Fully rested.');
}
// "More" on the city screen: everything you don't need on every stop
function openMore() {
  const fam = S.loc === S.home || S.loc === S.mom, shop = isShop(S.loc);
  const items = [
    fam && ['fam', S.loc === S.home ? '🏠' : '👵', S.loc === S.home ? 'Family' : 'Visit Mom', S.loc === S.home ? 'Sleep at home or have dinner' : 'Home cooking and a family boost'],
    ['cities', '🏙️', 'Cities & what they need', 'Find loads for where you want to go'],
    ['garage', '🔧', shop && unl('shop') ? 'Garage & upgrades' : 'Garage', shop && unl('shop') ? 'Overhauls, tires and upgrades' : shop ? 'Overhauls, tires and repairs' : 'Fuel, tires and quick repairs'],
    unl('shop') && ['rig', '🎨', 'Rig Shop', 'Paint, decals and more'],
    unl('shop') && ['dealer', '🚛', 'Truck dealer', `Driving: ${model().name} · newer trucks save fuel and break down less`],
    story().p && ['story', '📖', "Grandpa's logbook", storyGoal() ? `Next: ${storyGoal().text}` : storyDone()],
    story().p >= 6 && ['town', '🏗️', 'Halfway, KS', `${townBuilt()} of ${STAGES.length} buildings rebuilt`],
    (unl('looks') || photos().length) && ['album', '📷', 'Photo album', `${photos().length} photos from lookouts`],
    dcOn() && ['dc', '📋', 'Daily contracts', `${dc().list.filter(c => c.done).length} of 3 done today${dc().streak ? ` · 🔥 ${dc().streak}-day streak` : ''}`],
    ['stars', '⭐', `Road Stars: ${stars()}`, ON_F12 ? 'Trade cash for stars · video pass, parts now, fresh boards' : `${S.paidOnce ? '' : '🎁 First pack doubled · '}video pass, parts now, fresh boards`],
    unl('mags') && ['missions', '🏁', 'Missions', `${completion()}% of the game done · magnets, lookouts, pie and more`],
    ['sleep', '🛏️', S.loc === S.home ? 'Sleep at home' : rosaRoom() ? "Sleep in Rosa's spare room" : 'Sleep at a motel', S.loc === S.home ? 'Free, 8h · fully rested' : rosaRoom() ? 'Free, 8h · fully rested, mood +25' : `${money(MOTEL)}, 8h · fully rested, mood +20`],
    ['wait', '⏳', 'Wait 6 hours', `Rest a little (awake +25). The board changes in ${dur(boardOf(S.loc).until - S.hour)}`],
    ['off', '🌴', 'Take a day off', 'Fully rested, and nothing gets later'],
  ].filter(Boolean);
  const nx = nextUnlock();
  openModal(`<h2>More</h2><div class="opts">${items.map(i => `<button class="opt choice" data-a="${i[0]}"><span class="oi">${i[1]}</span><span class="ot">${i[2]}<small>${i[3]}</small></span></button>`).join('')}</div>
    ${nx ? `<div class="sub unlnext">🔓 Coming on day ${nx.day}: <b>${nx.name}</b> (today is day ${dayOf(S.hour)})</div>` : ''}
    <div class="btns"><button data-a="x">Close</button></div>`, {
    x: () => closeModal(),
    fam: () => { closeModal(); familyStop(S.loc, false, () => showCity()); },
    cities: () => { closeModal(); G.tab = 'cities'; G.sel = null; showCity(true); },
    garage: () => { closeModal(); setScene('garage'); },
    rig: () => { closeModal(); openRig(); },
    dealer: () => { closeModal(); openDealer(openMore); },
    dc: () => openContracts(openMore),
    stars: () => openStars('', openMore),
    album: () => { closeModal(); openAlbum(openMore); },
    story: () => { closeModal(); openLogbook(openMore); },
    town: () => { closeModal(); openTown(openMore); },
    missions: () => { closeModal(); openMissions(openMore); },
    wait: () => { closeModal(); waitHere(); },
    sleep: () => { closeModal(); sleepHere(); },
    off: () => { closeModal(); dayOff(() => showCity()); },
  });
}
function openFamInfo() {
  const f = Math.round(S.family ?? 0), here = S.loc === S.home || S.loc === S.mom;
  const state = f >= FAMILY_BONUS_AT ? 'Your family is proud of you: every delivery pays <b>10% extra</b>.' : f < HOMESICK_AT ? "You're <b>homesick</b>: your mood drops twice as fast. Go home or visit Mom soon." : `No pay bonus right now. Get the meter to ${FAMILY_BONUS_AT}% for +10% on every delivery.`;
  openModal(`<div class="evi">${f < HOMESICK_AT ? '💔' : '❤️'}</div><h2>Family ${f}%</h2><p>${state}</p>
    <div class="sub" style="text-align:center">Home: <b>${HUB[S.home].name}</b> · Mom: <b>${HUB[S.mom].name}</b><br>The meter goes down while you're on the road. Stop by home or Mom's to fill it.</div>
    <div class="btns">${here ? `<button data-a="go">${S.loc === S.home ? '🏠 Go home' : '👵 Visit Mom'}</button>` : ''}<button class="primary" data-a="ok">OK</button></div>`,
  { ok: () => closeModal(), go: () => { closeModal(); familyStop(S.loc, false, () => showCity()); } });
}
function showCity(fit) {
  if (G.sel === S.loc) G.sel = null;
  if (!S.trip) { storyCheck('city', S.loc); townArrive(); }
  if (G.tab === 'cities') return showCities(fit);
  ensureLeague();
  const here = HUB[S.loc], b = boardOf(S.loc), room = cap() - loadNow(), used = loadNow(), c = cap();
  if (S.onb && S.home && !S.trip && !G.modal) { S.onb = 0; save(); }
  const tip = !S.tipCity && !S.onb && S.stats.drops > 0 && !S.trip ? `<div class="tip tipx"><span>👋 Tap the price tags on the map to pick loads for <b>different cities</b> until the trailer is full. Your route builds itself. Get there early for a bonus.</span><button class="mini" data-a="tipok">Got it</button></div>` : '';
  if (G.gigLoc !== S.loc) { G.gigLoc = S.loc; G.gigOpen = false; }
  const gigs = gigsOf(S.loc), act = S.quests.active;
  const gigHtml = (act.length ? `<div class="gigs">${act.map(q => `<div class="gig on sm">${q.icon} <b>${q.title}</b> <small>${gigStatus(q)}</small></div>`).join('')}</div>` : '')
    + (gigs.length ? `<button class="gigbar" data-a="gigs">🎟️ ${gigs.length} side gig${gigs.length > 1 ? 's' : ''} posted here<i>${G.gigOpen ? '▾' : '›'}</i></button>`
    + (G.gigOpen ? `<div class="gigs">${gigs.map(g => `<button class="gig" data-a="g:${g.id}" ${act.length >= MAX_GIGS ? 'disabled' : ''}><div class="gt">${g.icon} <b>${g.title}</b><span class="pay">${money(g.reward)}</span></div><small>${g.text}</small><div class="gx"><span>${g.startH ? `⏱️ starts in ${dur(g.startH)}` : `⏱️ ${dur(g.dueH)} to finish`}</span><span class="ld">${act.length >= MAX_GIGS ? 'gig slots full' : '+ Take gig'}</span></div></button>`).join('')}</div>` : '') : '');
  const L = S.lg, st = standings(), me = st.findIndex(r => r.you), fm = Math.round(S.family ?? 0);
  const chips = `<div class="chips2"><button class="chip2 wkc" data-a="league"><i class="ci">🏆</i><span><b>${st.some(r => r.earned > 0) ? `${ordinal(me + 1)} of ${st.length}` : 'Weekly board'}</b><small>${L.slow ? 'Slow week' : `Week ${L.wk}`} · ${dur(L.end - S.hour)} left</small></span><i class="cv">›</i></button>
    ${S.home ? `<button class="chip2 famc" data-a="faminfo"><i class="ci">${fm < HOMESICK_AT ? '💔' : '❤️'}</i><span><b>Family ${fm}%</b><small>${fm >= FAMILY_BONUS_AT ? '+10% pay' : fm < HOMESICK_AT ? 'homesick' : 'no bonus yet'}</small></span><i class="cv">›</i></button>` : ''}</div>`;
  const mine = S.cargo.filter(canUnload), old = S.cargo.filter(o => !canUnload(o)).sort((a, o) => dueKey(a) - dueKey(o));
  const trailer = `    ${old.length ? `<div class="aboard">${old.map(o => `<span class="ab">${GOOD[o.g].icon} ${o.qty} → <b>${HUB[o.to].name}</b> ${whenBadge(o)}</span>`).join('')}</div>` : ''}`;
  const fat = Math.round(S.driver.fatigue), atFam = S.loc === S.home;
  const tiredBar = fat >= 60 ? `<div class="tiredb"><span>😴 <b>${fat >= 80 ? "You're worn out" : 'Getting tired'}</b> · awake ${100 - fat}%</span><span class="pbtn"><button class="mini adgo gone" data-a="nap">📺 1h nap</button><button class="mini" data-a="sleep">${atFam ? 'Sleep at home' : rosaRoom() ? "Rosa's room · free" : `Motel · ${money(MOTEL)}`}</button></span></div>` : '';
  // first run: walk the player through tapping the two starter tags on the map
  const starter = firstTrip() ? b.orders.filter(o => o.start && o.qty <= room) : [], got = S.cargo.filter(o => o.start);
  const nxt = starter.sort((a, o) => a.miles - o.miles)[0];
  G.guide = nxt && !S.trip ? nxt.to : null;
  const startBox = nxt ? `<div class="starter"><div class="sh">${got.length ? '👍 Nice, one loaded!' : gstep() ? `👉 Training run ${gstep() + 1} of ${GUIDE.length}` : '👉 Start here'}</div>
    <p>${got.length ? `Room for more! Grab the load for <b>${HUB[nxt.to].name}</b> too.` : gstep() === 0 ? `Your first job is a short one: <b>${nxt.qty} pallets</b> of steel to <b>${HUB[nxt.to].name}</b>, ${Math.round(nxt.miles)} miles, for <b>${money(surePay(nxt))}</b>.` : gstep() === 1 ? `Now take <b>${nxt.qty} pallets</b> back to <b>${HUB[nxt.to].name}</b> on the same road, for <b>${money(surePay(nxt))}</b>. Tap its glowing tag.` : `Two loads this time, both down I-65: <b>${HUB[nxt.to].name}</b>, then <b>${HUB[starter[1]?.to || nxt.to].name}</b>. One trip, two paydays.`}</p></div>` : '';
  if (firstTrip()) funnel(3);
  const lean = startBox || (firstTrip() && got.length && !S.trip);
  const byPay = G.sort === 'pay', orders = [...b.orders].filter(o => !starter.includes(o)).sort((a, o) => byPay ? o.pay - a.pay : a.miles - o.miles);
  const R = !startBox && !S.trip ? cityRoute() : null;
  if (R && firstTrip()) funnel(5);
  const routeBox = R ? `<div class="rbox"><div class="rh"><b>🗺️<em> Your route</em></b><span>${Math.round(R.miles).toLocaleString()} mi · ${dur(R.h)} · <b class="pos">${money(R.pay)}</b></span><button class="mini" data-a="plan">✏️ Edit</button></div>
    <div class="rst"><span>${here.name}</span>${R.stops.map(x => `<i>›</i><span class="${x.late ? 'late' : ''}">${x.via ? '📍 ' : x.gig ? gigIcon(x.city) + ' ' : ''}${HUB[x.city].name}<small>${x.late ? 'late · ' : ''}${clock(x.t)}</small></span>`).join('')}</div>
    ${firstTrip() ? '<div class="rtip">👉 Your route is on the map. Tap <b>PLAN ROUTE</b>!</div>' : R.sleeps ? `<div class="rtip">😴 includes ${R.sleeps} sleep stop${R.sleeps > 1 ? 's' : ''}</div>` : ''}</div>` : '';
  panel(`<div class="ph city"><h2>${here.name}, ${here.st}</h2><div class="ptags">${cityTags(S.loc)}</div></div>
    ${startBox}${tip}${tiredBar}${lean ? '' : dcRow() + storyRow()}${lean ? '' : magRow(magStates(HUB[S.loc].st, S.loc))}${parts().length && !startBox ? `<div class="tip parts">${parts().map((p, i) => `<div class="prow"><span>📦 <b>${partName(p)}</b>: ${p.at === S.loc ? (partReady(p) ? 'ready here' : 'gets here tomorrow') : `${partWhen(p)} in ${HUB[p.at].name} · ${Math.round(hubMiles(S.loc, p.at)).toLocaleString()} mi`}</span><span class="pbtn"><button class="mini adgo gone" data-a="pnow:${i}">📺 Now</button><button class="mini" data-a="pstar:${i}">⭐${STAR_COST.now} Now</button></span></div>`).join('')}</div>` : ''}${trailer}${lean ? '' : gigHtml}
${lean ? '' : b.orders.length || mine.length ? `<div class="lbl lhd"><span>Loads here <small>new in ${dur(b.until - S.hour)}</small> <button class="mini fresh" data-a="fresh">🔄 ⭐${STAR_COST.board}</button><button class="mini fresh adgo gone" data-a="freshad">🔄 📺</button></span><span class="srt"><button class="mini${byPay ? '' : ' on'}" data-a="sort:near">Nearest</button><button class="mini${byPay ? ' on' : ''}" data-a="sort:pay">Best pay</button></span></div><div class="loads">${[...mine, ...orders].map(o => loadCard(o, room)).join('')}</div>`
      : `<div class="mapnote"><span class="mi">📭</span><span><b>No loads left here.</b> Drive on, or wait for new ones (More › Wait).<small>New loads in ${dur(b.until - S.hour)}</small></span></div>`}
    <div class="dock">${startBox ? `<div class="dhint">👆 Tap the glowing tag on the map</div>` : ''}${startBox ? '' : R ? (firstTrip() ? '<button class="primary big nudge" data-a="review">🗺️ PLAN ROUTE</button>' : '<button class="primary" data-a="review">🗺️ Review your route</button>') : '<button class="primary" data-a="plan">🗺️ Plan route</button>'}<button class="more" data-a="more">☰ More</button></div>`, {
    ...Object.fromEntries(gigs.map(g => [`g:${g.id}`, () => { acceptGig(g); showCity(); }])),
    league: () => openLeague(),
    faminfo: () => openFamInfo(),
    tipok: () => { S.tipCity = true; save(); showCity(); },
    gigs: () => { G.gigOpen = !G.gigOpen; showCity(); },
    'sort:near': () => { G.sort = 'near'; showCity(); }, 'sort:pay': () => { G.sort = 'pay'; showCity(); },
    __keepScroll: !fit,
    ...Object.fromEntries(orders.map(o => [`l:${o.id}`, () => { if (!fitsLoad(o, cap() - loadNow())) return; loadOrder(o); funnel(4); sfx('cash'); closePick(); showCity(); }])),
    ...Object.fromEntries(mine.map(o => [`u:${o.id}`, () => { unloadOrder(o); toast(`Put back: ${o.qty} → ${HUB[o.to].name}`); closePick(); showCity(); }])),
    ...magActs(magStates(HUB[S.loc].st, S.loc), () => showCity()),
    ...Object.fromEntries(parts().map((p, i) => [`pnow:${i}`, () => partNow(i)])),
    ...Object.fromEntries(parts().map((p, i) => [`pstar:${i}`, () => partNow(i, true)])),
    fresh: () => freshBoard(),
    freshad: async (b) => { b.disabled = true; if (await adFor('fresh_board', 'Fresh load board')) freshBoard(true); else b.disabled = false; },
    nap: async (b) => { b.disabled = true; if (!(await adFor('power_nap', 'Power nap'))) { b.disabled = false; return; } passTime(1); S.driver.fatigue = 0; mood(10); save(); showCity(); toast('😴 A 1-hour power nap. Fully rested!'); },
    story: () => openLogbook(() => showCity()),
    town: () => openTown(() => showCity()),
    dc: () => openContracts(),
    __drawer: firstTrip() ? '' : `${here.name} · ${b.orders.length} load${b.orders.length === 1 ? '' : 's'}${gigs.length ? ` · ${gigs.length} gig${gigs.length > 1 ? 's' : ''}` : ''}`,
    plan: () => openPlan(),
    review: () => openPlan(),
    more: () => openMore(),
    sleep: () => sleepHere(),
    starter: () => { for (const o of starter) if (o.qty <= cap() - loadNow()) loadOrder(o); funnel(4); sfx('cash'); showCity(); },
  });
  updateTrailer();
  if (fit) cityView();
  if (!G.modal && !S.onb && S.stats.drops >= 1) { if (S.lg.trial) { if (!S.lg.tintro) trialIntro(); } else if (!S.lg.intro) leagueIntro(); }
  if (!startBox && !S.tipGig && gigs.length) setTimeout(maybeGigTour, 350);
  if (firstTrip() && !S.trip && !(S.coach || {}).intro && !G.modal) showIntro();
  if (!firstTrip()) { pickupParts(); checkMissions(); }
  adShow($('panel'));
}
// first run: a few sentences on what the game is, before the coach bubbles take over
// the trailer as a row of pallet squares across the top of the map, colored by drop city (in route order)
const DROP_COLORS = ['#ff7a1a', '#3d8bff', '#2bb36b', '#c05cff', '#ff4a8d', '#16b8c8', '#e0b800', '#8a5a2b'];
function dropOrder() { const R = G.cr?.loc === S.loc ? G.cr : null; return [...new Set([...(R ? R.stops.filter(x => !x.gig).map(x => x.city) : []), ...S.cargo.map(o => o.to)])]; }
function dropColor(to) { const i = dropOrder().indexOf(to); return DROP_COLORS[Math.max(0, i) % DROP_COLORS.length]; }
function updateTrailer() {
  const el = $('trailer'), on = G.scene === 'city' && !S.trip;
  const sb = $('mapside'), side = on && S.lg && (!S.lg.trial || S.home); sb.classList.toggle('gone', !side);
  if (side) {
    const st = standings(), me = st.findIndex(r => r.you), fm = Math.round(S.family ?? 0), ranked = st.some(r => r.earned > 0);
    sb.innerHTML = `${S.lg.trial ? '' : `<button data-s="league" aria-label="Weekly board"><i>🏆</i><small>${ranked ? ordinal(me + 1) : 'Week ' + S.lg.wk}</small></button>`}${S.home ? `<button data-s="fam" class="fam${fm < HOMESICK_AT ? ' low' : ''}" aria-label="Family"><i>${fm < HOMESICK_AT ? '💔' : '❤️'}</i><small>${fm}%</small></button>` : ''}`;
    sb.onclick = (e) => { const b = e.target.closest('[data-s]'); if (!b) return; unlockAudio(); sfx('tap'); closePick(); if (b.dataset.s === 'league') openLeague(); else openFamInfo(); };
  }
  el.classList.toggle('gone', !on);
  if (!on) { G.trlN = null; return; }
  const c = cap(), used = loadNow(), order = dropOrder(), col = dropColor;
  const sq = [];
  for (const to of order) for (const o of S.cargo.filter(o => o.to === to)) for (let i = 0; i < o.qty; i++) sq.push({ to, g: o.g, first: i === 0 });
  const prev = G.trlN ?? used; G.trlN = used;
  el.innerHTML = `<div class="th"><b>🚛 Trailer</b><span>${used}/${c} pallets${used >= c ? ' · full!' : used ? ` · room for ${c - used}` : ''}</span>${order.length ? `<div class="tl">${order.map(to => `<span><i style="background:${col(to)}"></i>${HUB[to].name} ${S.cargo.filter(o => o.to === to).reduce((a, o) => a + o.qty, 0)}</span>`).join('')}</div>` : ''}</div>
    <div class="sqs" style="--n:${c}">${Array.from({ length: c }, (_, i) => { const p = sq[i]; return p ? `<i class="f${i >= prev ? ' new' : ''}" style="background:${col(p.to)};animation-delay:${Math.max(0, i - prev) * 25}ms">${p.first ? GOOD[p.g].icon : ''}</i>` : '<i></i>'; }).join('')}</div>`;
  const sa = G.safe;
  Object.assign(el.style, { top: (sa.top + hudH() + 6) + 'px', left: (sa.left + 8) + 'px', right: (rightInset() + sa.right + 8) + 'px' });
  Object.assign(sb.style, { left: (sa.left + 8) + 'px', top: (sa.top + hudH() + 6 + el.offsetHeight + 8) + 'px' });
}
function showIntro() {
  openModal(`<div class="evi">🚚</div><h2>Welcome to Long Haul!</h2>
    <p>You drive a big rig across real America. Cities need goods, and you're the one who brings them.</p>
    <div class="isteps"><div><i>📦</i><b>Pick loads</b><small>pallets going to other cities</small></div><div><i>🛣️</i><b>Drive</b><small>real highways, real towns</small></div><div><i>💵</i><b>Get paid</b><small>early = bonus cash</small></div></div>
    <p>Your rig, <b>Old Faithful</b>, was your <b>Grandpa Joe's</b>. He hauled freight in her for years, and now she's yours. Fill your trailer with loads headed the same way and you earn more on every trip. Let's do your first run, out of Chicago!</p>
    <div class="btns"><button class="primary" data-a="ok">Let's roll 🚛</button></div>`, { ok: () => { (S.coach || (S.coach = {})).intro = 1; save(); closeModal(); sfx('horn'); } });
}
// coach bubbles: a small note with an arrow pointing at what to tap next, and a ring around it.
// Taps go straight through to the game; steps with a button wait for "Got it".
function coachStep() {
  const C = S.coach || {};
  const cvr = () => cv.getBoundingClientRect();
  const tag = (id) => () => { const t = (G.tagHits || []).find(h => h.id === id); if (!t) return null; const r = cvr(); return { x: r.left + t.x, y: r.top + t.y, w: t.w, h: t.h }; };
  const el = (sel) => () => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.left, y: r.top, w: r.width, h: r.height, e } : null; };
  if (!G.modal && !G.rig && G.scene === 'city' && !S.trip && G.tab !== 'cities' && !G.pick && !firstTrip()) {
    if (S.home && !C.fam && document.querySelector('#mapside [data-s="fam"]')) return { key: 'fam', btn: 'fam', at: el('#mapside [data-s="fam"]'), html: 'This is your <b>family</b> meter. It drops while you\'re on the road. Stop by home or Mom\'s to fill it. At <b>60%</b> or more, every delivery pays <b>10% extra</b>. Tap it any time.' };
    if (S.lg && !S.lg.trial && S.lg.intro && !C.board && document.querySelector('#mapside [data-s="league"]')) return { key: 'board', btn: 'board', at: el('#mapside [data-s="league"]'), html: 'This is the <b>weekly board</b>. Once you start earning, your rank this week shows under the 🏆. Tap it any time to see the other drivers and the bonus checks.' };
  }
  if (!S.onb || G.modal || G.rig || !C.intro) return null;
  if (G.scene === 'city' && firstTrip() && !S.trip && G.tab !== 'cities') {
    if (document.querySelector('#pick .pb.primary')) return { key: 'pick' + G.pick, at: el('#pick .pb.primary'), below: true, html: 'Tap <b>Pick this load</b> to put these pallets in your trailer.' };
    if (G.guide) { const got = S.cargo.some(o => o.start);
      return { key: 'tag' + G.guide, at: tag(G.guide), html: got ? `Your trailer still has room. Tap the tag for <b>${HUB[G.guide].name}</b> too.` : gstep() ? `Tap the glowing tag for <b>${HUB[G.guide].name}</b>.` : `Each yellow tag is a load: <b>pay</b> on top, <b>pallets</b> below. Tap the one for <b>${HUB[G.guide].name}</b>.` }; }
    if (S.cargo.length) return { key: 'review', at: el('#panel .dock [data-a="review"]'), html: 'Loaded! Tap <b>PLAN ROUTE</b>.' };
  }
  if (G.scene === 'plan' && firstTrip() && G.plan && !G.plan.re && S.cargo.length) {
    return { key: 'go', at: el('#panel .dock [data-a="go"]'), html: 'The game planned the fastest way. Get there before the ⚡ time for a bonus. Tap <b>Hit the road</b>!' };
  }
  if (G.scene === 'drive' && S.trip?.gentle) {
    if (!C.truck) return { key: 'truck', btn: 'truck', at: () => { const p = toScreen(posAt(S.trip.path, S.trip.mile).p), r = cvr(); return { x: r.left + p.x - 18, y: r.top + p.y - 18, w: 36, h: 36 }; }, html: "That's you! Your truck drives itself along the <b>orange route</b>. Sit back and watch the towns go by." };
    if (gstep() >= 1 && !C.hud) return { key: 'hud', btn: 'hud', at: el('#hud'), below: true, html: 'Up here: your <b>cash</b>, the <b>clock</b>, and when you reach your <b>next drop</b>.' };
  }
  return null;
}
function updateCoach() {
  const st = coachStep(); let box = $('coach'), ring = $('coachring');
  const r = st?.at();
  if (!st || !r) { if (box) { box.remove(); ring?.remove(); if (G.coachPause) { G.paused = false; G.coachPause = false; updatePad(); } } G.coachKey = null; return; }
  if (!box) { box = document.createElement('div'); box.id = 'coach'; document.body.append(box); ring = document.createElement('div'); ring.id = 'coachring'; document.body.append(ring);
    box.addEventListener('click', e => { const b = e.target.closest('[data-c]'); if (!b) return; sfx('tap'); (S.coach || (S.coach = {}))[b.dataset.c] = 1; save(); }); }
  if (G.coachKey !== st.key) {
    G.coachKey = st.key;
    box.innerHTML = `<div>${st.html}</div>${st.btn ? `<button data-c="${st.btn}">Got it</button>` : ''}`;
    if (r.e && r.e.closest('#panel')) r.e.scrollIntoView({ block: 'nearest' });
    if (st.pause && !G.paused) { G.paused = true; G.coachPause = true; updatePad(); }
    if (!st.pause && G.coachPause) { G.paused = false; G.coachPause = false; updatePad(); }
  }
  const W = innerWidth, H = innerHeight, bw = box.offsetWidth, bh = box.offsetHeight, cx = r.x + r.w / 2;
  // try above/below first (below first for buttons at the bottom of a popup), then beside the target
  const fit = { above: r.y - bh - 16 >= 6, below: r.y + r.h + bh + 16 <= H, right: r.x + r.w + bw + 16 <= W, left: r.x - bw - 16 >= 0 };
  const mode = (st.below ? ['below', 'right', 'left', 'above'] : ['above', 'below', 'right', 'left']).find(m => fit[m]) || (st.below ? 'below' : 'above');
  const cy = r.y + r.h / 2;
  let x, y;
  if (mode === 'above' || mode === 'below') { x = clamp(cx - bw / 2, 8, W - bw - 8); y = mode === 'below' ? r.y + r.h + 13 : r.y - bh - 13; box.style.setProperty('--ax', clamp(cx - x, 18, bw - 18) + 'px'); }
  else { x = mode === 'right' ? r.x + r.w + 13 : r.x - bw - 13; y = clamp(cy - bh / 2, 6, H - bh - 6); box.style.setProperty('--ay', clamp(cy - y, 16, bh - 16) + 'px'); }
  box.style.left = x + 'px'; box.style.top = y + 'px'; box.className = { above: 'down', below: 'up', right: 'pl', left: 'pr' }[mode];
  ring.style.left = (r.x - 6) + 'px'; ring.style.top = (r.y - 6) + 'px'; ring.style.width = (r.w + 12) + 'px'; ring.style.height = (r.h + 12) + 'px';
}
function maybeGigTour() {
  if (S.tipGig || G.modal || G.scene !== 'city' || G.tab === 'cities' || S.trip || !S.stats.drops || !S.home || !gigsOf(S.loc).length) return;
  gigTour(0);
}
function gigTour(step) {
  const gs = gigsOf(S.loc), ex = [...gs].sort((a, b) => b.reward - a.reward)[0];
  const dots = `<div class="tdots">${[0, 1, 2].map(i => `<i class="${i === step ? 'on' : ''}"></i>`).join('')}</div>`;
  const pages = [
    `<div class="evi">🎟️</div><h2>Side gigs!</h2>
     <p>Some cities post <b>side gigs</b>: little jobs you do while you haul freight. They pay <b>extra cash</b> on top of your loads, and some make your family happy too.</p>
     <p class="sub" style="text-align:center">${HUB[S.loc].name} has ${gs.length} right now.</p>`,
    `<div class="evi">🗺️</div><h2>Kinds of gigs</h2>
     <div class="gkinds"><div><i>${GIG_ICON.ride}</i><span><b>Ride-along</b>Drive a relative to a city and see sights on the way.</span></div>
     <div><i>${GIG_ICON.event}</i><span><b>Family event</b>Be in a city while the party is on.</span></div>
     <div><i>${GIG_ICON.tour}</i><span><b>Souvenir run</b>Pass through 3 cities, any order.</span></div>
     <div><i>${GIG_ICON.visit}</i><span><b>Catch up</b>Swing by an old friend's city.</span></div>
     <div><i>${GIG_ICON.show}</i><span><b>Big Rig Show</b>Show off your truck at a service center.</span></div></div>`,
    `<div class="evi">✅</div><h2>How they work</h2>
     <div class="gkinds"><div><i>✋</i><span><b>Take up to ${MAX_GIGS}</b>They ride along at the top of every city screen, with what's left to do.</span></div>
     <div><i>🛣️</i><span><b>Pass through, done</b>Just drive through the gig's cities. No stopping needed, except for events.</span></div>
     <div><i>🎟️</i><span><b>Via gigs</b>In the route editor, this button plans a route through your gig cities.</span></div></div>
     ${ex ? `<div class="gex">${ex.icon} <b>${ex.title}</b><span class="pay">${money(ex.reward)}</span></div>` : ''}`,
  ];
  const last = step === pages.length - 1;
  openModal(`${pages[step]}${dots}<div class="btns">${last ? '<button data-a="later">Maybe later</button><button class="primary" data-a="show">🎟️ Show me the gigs</button>' : '<button data-a="later">Skip</button><button class="primary" data-a="next">Next</button>'}</div>`, {
    next: () => gigTour(step + 1),
    later: () => { S.tipGig = true; save(); closeModal(); },
    show: () => { S.tipGig = true; save(); closeModal(); G.gigOpen = true; showCity();
      const gb = document.querySelector('#panel .gigbar'); if (gb) { gb.scrollIntoView({ block: 'start', behavior: 'smooth' }); document.querySelectorAll('#panel .gig:not(.on)').forEach(g => g.classList.add('nudge')); } },
  });
}
// Rig Shop (src/rig.ts): paint and decals in any city, chrome/wheels/seats at Big Rig service centers
function openRig() {
  if (G.rig) return;
  G.modal = 'rig'; updatePad();
  G.rig = openRigShop({
    S, shop: isShop(S.loc), where: `${HUB[S.loc].name}, ${HUB[S.loc].st}<br>${isShop(S.loc) ? 'Big Rig service center' : 'Paint and decals'}`,
    shops: SHOPS.map(x => HUB[x].name).join(', '), money, save, toast, sfx, spend: (n) => { S.money -= n; track('rig_shop_buy', { cost: n }); },
    order: orderLook, ordered: (k, v) => { const p = lookOrdered(k, v); return p ? HUB[p.at].name : ''; },
    onClose: () => { G.rig = null; G.modal = null; updatePad(); if (G.scene === 'city') showCity(); },
  });
}
// every city: what it needs, what it makes, and what loads are posted there
function showCities(fit) {
  const here = S.loc;
  if (G.sel) return showCityDetail(G.sel, fit);
  const list = HUBS.filter(h => h.id !== here).map(h => ({ h, m: hubMiles(here, h.id) })).sort((a, b) => a.m - b.m);
  const mine = {}; for (const o of S.cargo) mine[o.to] = (mine[o.to] || 0) + o.qty;
  panel(`<div class="ph"><h2>🏙️ Cities</h2></div>
    <div class="tip">What each city <b>needs</b> (pallets wanted) and what it ships. <span class="chip hl">🔆</span> = ${HUB[here].name} ships it, so it may show up on the board here. Tap a city for details.<div class="legend">${Object.values(GOOD).map(g => `<span>${g.icon} ${g.name}</span>`).join('')}</div></div>
    <div class="cities">${list.map(({ h, m }) => {
      const needs = needsOf(h.id), b = S.boards[h.id] && S.hour < S.boards[h.id].until ? S.boards[h.id] : null;
      return `<button class="city" data-a="c:${h.id}"><div class="ct"><span><b>${h.name}</b>, ${h.st} ${hubIcons(h.id)}</span><small>${Math.round(m).toLocaleString()} mi</small>${mine[h.id] ? `<span class="mine">📦 ${mine[h.id]} yours</span>` : ''}</div>
        <div class="cn"><span class="k">Needs</span>${needs.map(n => goodChip(n.g, n.qty, MAKES[here].includes(n.g) ? 'hl' : '')).join('')}</div>
        <div class="cn"><span class="k">Ships</span>${MAKES[h.id].map(g => goodChip(g)).join('')}${b ? `<span class="cnt">${b.orders.length} loads</span>` : ''}</div></button>`;
    }).join('')}</div>
    <div class="dock"><button class="primary" data-a="tab:loads">◀ Back to loads</button></div>`, {
    'tab:loads': () => { G.tab = 'loads'; showCity(true); },
    ...Object.fromEntries(list.map(({ h }) => [`c:${h.id}`, () => { G.sel = h.id; showCity(true); }])),
  });
  if (fit) fitUS();
}
function showCityDetail(id, fit) {
  const h = HUB[id], here = S.loc, m = hubMiles(here, id), needs = needsOf(id), b = boardOf(id);
  const mine = S.cargo.filter(o => o.to === id);
  const makers = (g) => HUBS.filter(o => o.id !== id && MAKES[o.id].includes(g)).sort((a, c) => hubMiles(id, a.id) - hubMiles(id, c.id)).slice(0, 3).map(o => o.id === here ? `<b>${o.name}</b>` : o.name).join(', ');
  panel(`<div class="ph"><h2>🏙️ ${h.name}, ${h.st} ${hubIcons(id)}</h2>
    <div class="sub">${Math.round(m).toLocaleString()} mi from ${HUB[here].name} · about ${dur(hubCost(here, id) / 62)} of driving</div></div>
    ${id === S.home ? '<div class="tip">🏠 Home. Stop by to refill the family meter (and sleep for free).</div>' : ''}${id === S.mom ? '<div class="tip">👵 Mom lives here. Visit for a home-cooked meal and a family boost.</div>' : ''}${isShop(id) ? '<div class="tip">🔧 Big Rig service center: full overhauls and upgrades.</div>' : ''}${S.quests.active.filter(q => (q.must.includes(id) && !q.seen.includes(id)) || q.to === id).map(q => `<div class="tip">🎟️ ${q.title}: ${gigStatus(q)}</div>`).join('')}
    ${mine.length ? `<div class="tip">📦 You're carrying ${mine.reduce((a, o) => a + o.qty, 0)} pallets for ${h.name}.</div>` : ''}
    <h3>Needs</h3>
    <div class="needs">${needs.map(n => `<div class="need ${MAKES[here].includes(n.g) ? 'hl' : ''}"><span>${GOOD[n.g].icon} <b>${n.qty}</b> pallets of ${GOOD[n.g].name}</span><small>${MAKES[here].includes(n.g) ? (boardOf(here).orders.some(o => o.to === id && o.g === n.g) ? `🔆 On the load board in ${HUB[here].name} right now` : `🔆 ${HUB[here].name} ships this, but it's not on today's board. Check back when the board changes.`) : `shipped from ${makers(n.g) || 'far away'}`}</small></div>`).join('')}</div>
    <h3>Ships</h3><div class="sub">${MAKES[id].map(g => `${GOOD[g].icon} ${GOOD[g].name}`).join(' · ')}</div>
    <h3>Loads posted in ${h.name} <small>· for the next ${dur(b.until - S.hour)}</small></h3>
    <div class="jobs">${b.orders.map(o => `<div class="job ro"><div class="jt">${GOOD[o.g].icon} <b>${o.qty}</b> ${GOOD[o.g].name} → <b>${HUB[o.to].name}</b></div>
      <div class="jm"><span>${o.miles.toLocaleString()} mi</span><span>${o.flex ? '🌿 No clock' : `⚡ ${dur(o.early)}`}</span><span class="pay">${money(surePay(o))}</span></div></div>`).join('')}</div>
    <div class="sub">These loads may be gone if you arrive after the board changes.</div>
    <div class="dock"><button data-a="back">◀ Cities</button><button class="primary" data-a="route">🗺️ Route to ${h.name}</button></div>`, {
    back: () => { G.sel = null; showCity(true); },
    route: () => openPlan(id),
  });
  if (fit) fitTo([here, id]);
}

// ------------------------------------------------------------------ route planner
// gig cities the player tapped on the city map to add to the route (only while in this city, only cities a taken gig needs)
function gigExtra() {
  if (G.gx?.loc !== S.loc) G.gx = { loc: S.loc, ids: [] };
  const gc = gigCities(); G.gx.ids = G.gx.ids.filter(id => gc.has(id) && id !== S.loc);
  return G.gx.ids;
}
const gigIcon = (id) => S.quests.active.filter(q => (q.must || []).includes(id) || q.to === id).map(q => q.icon).join('') || '🎟️';
function cityRoute() {
  const gx0 = gigExtra(), vs = via().filter(x => x !== S.loc), gx = [...new Set([...gx0, ...vs])], ds = [...new Set([...S.cargo.map(o => o.to), ...gx])]; if (!ds.length) return (G.cr = null);
  const mph = G.mph || 65, key = S.loc + '|' + S.cargo.map(o => o.id).join(',') + '|' + gx.join(',') + '|' + mph + '|' + Math.round(S.hour * 4);
  if (G.cr?.key === key) return G.cr;
  const chain = bestChain(S.loc, ds), P = { chain, mph, path: buildPath(chain) }, drops = planDrops(P);
  const stops = []; for (const d of drops) { let x = stops.find(y => y.city === d.city); if (!x) stops.push(x = { city: d.city, t: d.t, late: false }); x.late = x.late || !!d.pen; }
  for (const id of gx) if (!stops.some(y => y.city === id)) { // gig stops: arrival from the path, counting unloads before them
    const i = P.path.findIndex((p, j) => j > 0 && p.hub === id); if (i < 0) continue;
    const before = new Set(P.path.slice(1, i).filter(p => p.hub && S.cargo.some(o => o.to === p.hub)).map(p => p.hub)).size;
    stops.push({ city: id, t: S.hour + driveH(P.path[i].emile, mph).h + before * UNLOAD_H, late: false, gig: true, via: !gx0.includes(id), i });
  }
  const at = (c) => P.path.findIndex((p, j) => j > 0 && p.hub === c); stops.sort((a, b) => at(a.city) - at(b.city));
  const dv = driveH(P.path[P.path.length - 1].emile, mph);
  const same = G.cr && G.cr.loc === S.loc && G.cr.chain.join() === chain.join();
  return (G.cr = { key, loc: S.loc, chain, mph, path: P.path, stops, miles: P.path[P.path.length - 1].mile, h: dv.h + stops.filter(x => !x.gig).length * UNLOAD_H, sleeps: dv.sleeps,
    pay: drops.reduce((a, d) => a + d.total, 0), t0: same ? G.cr.t0 : G.time });
}
function openPlan(end) {
  const drops = [...new Set([...S.cargo.map(o => o.to), ...(S.trip ? [] : gigExtra()), ...via()])].filter(x => x !== S.loc);
  const chain = drops.length || end ? bestChain(S.loc, drops, end) : [S.loc];
  G.plan = { chain, custom: !drops.length && !end, mph: G.plan?.mph || G.mph || 65, end, from: S.loc };
  setScene('plan');
}
function showPlan() { refreshPlan(true); }
// arrival estimate at each drop on a chain
function planDrops(P) {
  const out = [];
  if (!P.path) return out;
  let k = 0, seen = new Set();
  for (let i = 1; i < P.path.length; i++) {
    const p = P.path[i];
    if (!p.hub || seen.has(p.hub)) continue;
    const os = S.cargo.filter(o => o.to === p.hub);
    if (!os.length) continue;
    seen.add(p.hub);
    const t = S.hour + driveH(p.emile, P.mph).h + k * UNLOAD_H; k++;
    for (const o of os) out.push({ o, t, city: p.hub, ...payAt(o, t) });
  }
  return out;
}
function routeNotes(P) {
  const on = new Set(P.path.slice(1).filter(p => p.hub).map(p => p.hub)), notes = [];
  const slowHw = [...new Set(P.path.slice(1).filter(p => p.slow).map(p => p.hw))];
  if (slowHw.length) notes.push(`🛣️ two-lane highways (55 mph max): ${slowHw.join(', ')}`);
  if (on.has(S.home)) notes.push('🏠 passes home');
  if (on.has(S.mom)) notes.push("👵 passes Mom's");
  const shops = SHOPS.filter(x => on.has(x)); if (shops.length) notes.push(`🔧 service center: ${shops.map(x => HUB[x].name).join(', ')}`);
  for (const q of S.quests.active) {
    const need = [...q.must.filter(m => !q.seen.includes(m)), ...(q.to && q.type !== 'tour' && q.type !== 'visit' ? [q.to] : [])];
    const hit = need.filter(m => on.has(m)), miss = need.filter(m => !on.has(m));
    notes.push(`${q.icon} ${q.title}: ${hit.length ? `<b class="pos">✓ ${hit.map(m => HUB[m].name).join(', ')}</b>` : ''}${miss.length ? ` <span class="neg">✗ ${miss.map(m => HUB[m].name).join(', ')}</span>` : ''}`);
  }
  return notes.length ? `<div class="notes">${notes.map(n => `<div>${n}</div>`).join('')}</div>` : '';
}
// ---- numbered stops: drops, gig cities and the end city in the order you want; drag to reorder, the road between is auto-routed
function stopSet(P) { return new Set([...S.cargo.map(o => o.to), ...gigCities(), ...via(), ...(P.end ? [P.end] : [])].filter(x => x !== P.from)); }
function planStops(P) {
  const want = stopSet(P), seen = [];
  if (P.order) return P.order.filter(x => x !== P.from);
  for (const id of P.chain.slice(1)) if (want.has(id) && !seen.includes(id)) seen.push(id);
  for (const id of new Set(S.cargo.map(o => o.to))) if (!seen.includes(id) && id !== P.from) seen.push(id);   // drops must stay on the list
  return seen;
}
function chainFor(from, order) {
  const chain = [from];
  for (const h of order) { const seg = shortest(chain[chain.length - 1], h); if (seg.length) chain.push(...seg.slice(1)); }
  return chain;
}
// when the truck first reaches each node of the path (hours from now), counting unload stops before it
// stops in your order: each one is reached the first time the path gets there after the stop before it
function pathArrivals(P, order) {
  const out = {}; if (!P.path) return out;
  const firstAt = {}, unl = new Set(); let k = 0;
  const tAt = (i) => { let n = 0; for (let j = 1; j < i; j++) { const h = P.path[j].hub; if (h && !unl.has(h) && S.cargo.some(o => o.to === h)) { unl.add(h); } } n = unl.size; unl.clear(); return S.hour + driveH(P.path[i].emile, P.mph).h + n * UNLOAD_H; };
  for (let i = 1; i < P.path.length; i++) { const h = P.path[i].hub; if (h && firstAt[h] == null) firstAt[h] = i; }
  let at = 0;
  for (const id of order) { let i = P.path.findIndex((p, j) => j > at && p.hub === id); if (i < 0) i = firstAt[id] ?? -1; if (i < 0) continue; out[id] = tAt(i); at = i; }
  return out;
}
// what each gig needs at this city, judged against when you'd get there
function gigAt(city, t) {
  const out = [], sd = (h) => h >= 24 ? Math.floor(h / 24) + 'd' + (h % 24 >= 1 ? ' ' + Math.floor(h % 24) + 'h' : '') : Math.max(1, Math.round(h)) + 'h';
  for (const q of S.quests.active) {
    const sight = (q.must || []).includes(city) && !(q.seen || []).includes(city) && city !== q.to, dest = q.to === city && q.type !== 'tour' && q.type !== 'visit';
    if (!sight && !dest && !(q.to === city)) continue;
    if (sight) { out.push({ icon: q.icon, txt: 'see the sight', cls: '' }); continue; }
    if (q.startAt != null && t != null) out.push(t < q.startAt ? { icon: q.icon, txt: `early: starts in ${sd(q.startAt - t)} after you arrive`, cls: 'warnc' } : t <= q.endAt ? { icon: q.icon, txt: 'on time ✓', cls: 'pos' } : { icon: q.icon, txt: 'you\'d miss it', cls: 'neg' });
    else if (q.dueAt != null && t != null) out.push(t <= q.dueAt ? { icon: q.icon, txt: `on time ✓ (${sd(q.dueAt - t)} to spare)`, cls: 'pos' } : { icon: q.icon, txt: 'late: half pay', cls: 'neg' });
    else out.push({ icon: q.icon, txt: q.title, cls: '' });
  }
  return out;
}
function stopList(P, drops) {
  const order = planStops(P); if (!order.length) return '';
  const arr = pathArrivals(P, order), gigs = gigCities(), off = [...new Set([...gigs, ...via()])].filter(g => !order.includes(g) && g !== P.from);
  const rows = order.map((id, i) => {
    const ds = drops.filter(d => d.city === id), t = arr[id] != null && !ds.length ? arr[id] : ds[0]?.t ?? arr[id], g = gigAt(id, t), cargo = S.cargo.filter(o => o.to === id);
    const pay = ds.reduce((a, d) => a + d.total, 0), onRoute = arr[id] != null, bon = ds.reduce((a, d) => a + (d.bonus || 0), 0), pen = ds.reduce((a, d) => a + (d.pen || 0), 0);
    const st = !ds.length ? '' : pen ? `<span class="neg">late ${money(pen)}</span>` : ds.every(d => d.o.flex) ? '🌿 No clock' : bon ? `⚡ +${money(bon)}` : 'on time';
    // when the loads here are due, and how early or late this route gets you there
    const timed = cargo.filter(o => !o.flex && o.dueAt != null);
    let dueLine = '';
    if (timed.length) {
      const early = Math.min(...timed.map(o => o.earlyAt ?? o.dueAt)), due = Math.min(...timed.map(o => o.dueAt));
      const grace = pace().grace || 0;
      const stt = !onRoute ? '' : t <= early ? `<b class="pos">${dur(early - t)} early · full ⚡ bonus</b>`
        : t <= due ? `<b class="warnc">${dur(due - t)} before due</b> <span class="dim">· smaller ⚡ bonus (full if ${dur(t - early)} sooner)</span>`
        : t <= due + grace ? `<b class="warnc">${dur(t - due)} past due</b> <span class="dim">· no late cut yet</span>`
        : `<b class="neg">${dur(t - due)} late</b> <span class="dim">· pay cut</span>`;
      dueLine = `<small class="sdue">⚡ by ${when(early)} · due ${when(due)}${stt ? '<br>' + stt : ''}</small>`;
    }
    const what = [...cargo.map(o => `${GOOD[o.g].icon} ${o.qty}`), ...g.map(x => `<span class="${x.cls}">${x.icon} ${x.txt}</span>`)].join(' · ') || (via().includes(id) ? '📍 your stop' : id === P.end ? 'end here' : '');
    return `<div class="srow" data-i="${i}" data-id="${id}"><span class="grip" aria-label="Drag to reorder">${i + 1}</span><span class="sm"><b>${HUB[id].name}</b><small>${onRoute ? 'arrive ' + when(t) : '<span class="neg">not on route</span>'}${what ? ' · ' + what : ''}</small>${dueLine}</span>${pay ? `<span class="sp"><b class="${pen ? 'neg' : 'pos'}">${money(pay)}</b><small>${st}</small></span>` : ''}${!cargo.length && id !== P.end ? `<button class="mini sx" data-a="stopx:${id}" aria-label="Skip this stop">✕</button>` : ''}</div>`;
  }).join('');
  const dv = P.path ? driveH(P.path[P.path.length - 1].emile, P.mph) : null, slowR = P.path?.some(p => p.slow);
  const why = dv ? `Times count ${P.mph} mph${slowR ? ' (55 on two-lane roads)' : ''}${dv.fuels ? `, ${dv.fuels} fill-up${dv.fuels > 1 ? 's' : ''}` : ''}${dv.sleeps ? `, ${dv.sleeps} night${dv.sleeps > 1 ? 's' : ''} of sleep` : ''} and ${UNLOAD_H * 60} min to unload at each drop.` : '';
  return `<div class="lbl">Your stops <small>drag ⠿ to change the order</small></div><div class="slist">${rows}</div>${why ? `<div class="swhy">${why}</div>` : ''}
    ${off.length ? `<div class="addg">${off.map(id => `<button class="mini" data-a="stop+:${id}">+ ${[...S.quests.active].filter(q => (q.must || []).includes(id) || q.to === id).map(q => q.icon).join('') || (via().includes(id) ? '📍' : '')} ${HUB[id].name}</button>`).join('')}</div>` : ''}`;
}
function setOrder(P, order) {
  if (G.plan !== P) return;
  if (P.end) order = [...order.filter(x => x !== P.end), P.end];
  P.order = order; P.chain = chainFor(P.from, order); P.custom = true; refreshPlan();
}
// drag a stop row by its number to move it; rows slide out of the way, the route rebuilds on release
function wireStopDrag(P) {
  const list = document.querySelector('#panel .slist'); if (!list) return;
  list.querySelectorAll('.grip').forEach(gr => gr.addEventListener('pointerdown', (e) => {
    const row = gr.closest('.srow'), rows = [...list.children], from = rows.indexOf(row), h = row.offsetHeight + 6, y0 = e.clientY;
    let to = from; try { gr.setPointerCapture(e.pointerId); } catch (_) {} row.classList.add('drag'); unlockAudio(); sfx('tap'); e.preventDefault();
    const move = (ev) => {
      const dy = ev.clientY - y0; row.style.transform = `translateY(${dy}px)`;
      to = clamp(from + Math.round(dy / h), 0, rows.length - 1);
      rows.forEach((r, i) => { if (r === row) return; const sh = from < to && i > from && i <= to ? -h : from > to && i < from && i >= to ? h : 0; r.style.transform = sh ? `translateY(${sh}px)` : ''; });
    };
    const up = () => {
      gr.removeEventListener('pointermove', move); gr.removeEventListener('pointerup', up); gr.removeEventListener('pointercancel', up);
      rows.forEach(r => { r.style.transform = ''; }); row.classList.remove('drag');
      if (to === from) return;
      const order = rows.map(r => r.dataset.id); order.splice(to, 0, order.splice(from, 1)[0]);
      sfx('tap'); setOrder(P, order);
    };
    gr.addEventListener('pointermove', move); gr.addEventListener('pointerup', up); gr.addEventListener('pointercancel', up);
  }));
}
function refreshPlan(fit) {
  const P = G.plan; if (firstTrip()) funnel(5);
  P.path = P.re ? joinLead(P.lead, P.chain) : P.chain.length > 1 ? buildPath(P.chain) : null;
  const end0 = P.chain[P.chain.length - 1], ready = !!P.path && P.path.length > 1 && !!HUB[end0];
  const miles = P.path ? P.path[P.path.length - 1].mile : 0;
  const end = P.chain[P.chain.length - 1];
  const fuelGal = miles / mpgOf(P.mph);
  const hws = P.path ? [...new Set(P.path.slice(1).map(t => t.hw))].join(' → ') : '';
  const drops = planDrops(P), missed = S.cargo.filter(o => !drops.some(d => d.o === o));
  const est = drops.reduce((a, d) => a + d.total, 0);
  const last = P.chain.length - 1, wps = P.chain.map((id, i) => i).filter(i => i === 0 || i === last || HUB[P.chain[i]]);
  const tip = P.order && HUB[end] ? `Your own order. Drag a stop's number to move it; the roads in between are picked for you. Tap <b>Fastest</b> to go back to the quickest order.` : P.re ? `The truck heads to <b>${nodeName(P.from)}</b>, then follows your new route. Tap <b>glowing</b> cities or junctions ◆ from there, or use Fastest order. The route must end in a city.` : P.custom
    ? (!HUB[end] ? `You're at a junction (◆ ${nodeName(end)}). Keep going: tap a <b>glowing</b> city or junction until your route ends in a city. Tap a stop on the route to cut back to it.` : `Tap a <b>glowing city</b> or junction ◆ next to ${nodeName(end)} to drive there. You can switch roads wherever they cross. ${P.chain.length > 1 ? 'Tap a stop on the route to cut back to it.' : ''}`)
    : `Fastest order for your drops${P.end ? ` ending in ${HUB[P.end].name}` : ''}. Tap a stop to cut the route back to it.`;
  const minis = `${last > 0 ? '<button class="mini" data-a="undo">Undo</button><button class="mini" data-a="clear">Clear</button>' : ''}${(S.cargo.length || via().length) && (P.custom || P.re) ? '<button class="mini" data-a="auto">Fastest</button>' : ''}${gigCities().size ? '<button class="mini" data-a="viagigs">🎟️ Via gigs</button>' : ''}`;
  const chips = last > 0 ? wps.map(i => `<button class="stop${i === last ? ' end' : ''}${HUB[P.chain[i]] ? '' : ' jn'}" data-a="cut:${i}"${i === last ? ' disabled' : ''}>${i === 0 && P.re ? '🚛 ' : HUB[P.chain[i]] ? '' : '◆ '}${nodeName(P.chain[i])}</button>`).join('<span class="arr">›</span>') : '';
  const status = (d) => d.o.flex ? '🌿 No clock' : d.pen ? `late ${money(d.pen)}` : d.t <= d.o.earlyAt ? `⚡ +${money(d.bonus)}` : `+${money(d.bonus)}`;
  const dv = driveH(P.path ? P.path[P.path.length - 1].emile : 0, P.mph), hours = dv.h + drops.length * UNLOAD_H;
  panel(`${P.re ? `<div class="lbl">Where to turn</div><div class="seg"><button class="${!P.re.back ? 'on' : ''}" data-a="fwd"><b>Keep going</b><small>to ${nodeName(P.re.f.node)} · ${Math.round(P.re.f.miles)} mi</small></button>${P.re.b ? `<button class="${P.re.back ? 'on' : ''}" data-a="uturn"><b>Turn around</b><small>to ${nodeName(P.re.b.node)} · ${Math.round(P.re.b.miles)} mi</small></button>` : ''}</div>` : ''}
    <div class="pt">${P.path ? `<b>${Math.round(miles).toLocaleString()} mi</b><small>${P.re ? 'new route' : P.custom ? 'your route' : 'fastest order'} · ${hws}</small>` : `<b>${P.re ? 'Change route' : 'Plan your route'}</b>`}</div>
    ${P.custom || P.re || !P.path ? `<div class="hint">${tip}</div>` : firstTrip() && drops.length ? `<div class="tip">👉 Your route is ready. Tap <b>Hit the road</b> and watch your truck go.</div>` : ''}
    ${P.chain.length > 1 || S.cargo.length ? stopList(P, drops) : ''}
    ${chips ? '<div class="lbl">City by city</div>' : ''}
    ${chips || minis ? `<div class="stops">${chips}<span class="sbtn">${minis}</span></div>` : ''}
    ${ready ? routeNotes(P) : ''}
    ${missed.length ? `<div class="warn">Not on this route: ${missed.map(o => `${GOOD[o.g].icon}${o.qty} → ${HUB[o.to].name}`).join(', ')}. It stays in your trailer and the clock keeps ticking.</div>` : ''}
    ${!S.cargo.length ? `<div class="hint">Your trailer is empty. Driving empty pays nothing, but a city with better loads can pay off later.</div>` : ''}
    <div class="spd">${[55, 65, 75].map(m => `<button class="${P.mph === m ? 'on' : ''}" data-a="s${m}">${m}${P.mph === m ? ' mph' : ''}</button>`).join('')}</div>
    <div class="cap">${SPEEDS[P.mph].label}</div>
    ${ready ? `<div class="tots"><div><b>${dur(hours)}</b>${[dv.sleeps ? `${dv.sleeps} sleep${dv.sleeps > 1 ? 's' : ''}` : 'no sleep', dv.fuels ? `${dv.fuels} fill-up${dv.fuels > 1 ? 's' : ''}` : ''].filter(Boolean).join(', ')}</div><div><b>${money(fuelGal * 3.9)}</b>fuel</div>${drops.length ? `<div class="pay"><b>${money(est)}</b>pay</div>` : ''}</div>` : ''}
    <div class="dock"><button data-a="back">Back</button><button class="primary${firstTrip() && ready ? ' big nudge' : ''}" data-a="go" ${ready ? '' : 'disabled'}>${P.re ? 'Take new route 🚛' : 'Hit the road 🚛'}</button></div>`, {
    __keepScroll: !fit,
    back: () => { G.plan = null; setScene(P.re ? 'drive' : 'city'); },
    fwd: () => { P.order = null; P.re.back = false; P.from = P.re.f.node; P.lead = P.re.f.lead; P.chain = [P.from]; refreshPlan(true); },
    uturn: () => { if (!P.re.b) return; P.order = null; P.re.back = true; P.from = P.re.b.node; P.lead = P.re.b.lead; P.chain = [P.from]; refreshPlan(true); },
    auto: () => { P.order = null; P.chain = bestChain(P.from, [...new Set([...S.cargo.map(o => o.to), ...via()])].filter(x => x !== P.from && x !== P.end), P.end); P.custom = false; refreshPlan(); },
    clear: () => { P.order = null; P.chain = [P.from]; P.custom = true; refreshPlan(); toast('Fresh start: tap a glowing city or junction'); },
    undo: () => { if (P.chain.length > 1) { P.order = null; P.chain.pop(); P.custom = true; refreshPlan(); } },
    ...Object.fromEntries(wps.map(i => [`cut:${i}`, () => { P.order = null; P.chain = P.chain.slice(0, i + 1); P.custom = true; refreshPlan(); }])),
    viagigs: () => { P.order = null; const ride = S.quests.active.find(q => q.type === 'ride'), end = P.end || ride?.to; P.chain = bestChain(P.from, [...new Set([...S.cargo.map(o => o.to), ...gigCities()])].filter(x => x !== end), end); P.custom = true; refreshPlan(true); },
    s55: () => { P.mph = G.mph = 55; refreshPlan(); }, s65: () => { P.mph = G.mph = 65; refreshPlan(); }, s75: () => { P.mph = G.mph = 75; refreshPlan(); },
    go: () => { if (!ready) return; if (P.re) applyReroute(P); else startTrip(P.chain, P.mph); },
    ...Object.fromEntries(planStops(P).map(id => [`stopx:${id}`, () => { if (via().includes(id)) { toggleVia(id, false); toast(`Took ${HUB[id].name} off your route`); } setOrder(P, planStops(P).filter(x => x !== id)); }])),
    ...Object.fromEntries([...new Set([...gigCities(), ...via()])].map(id => [`stop+:${id}`, () => { const o = planStops(P).filter(x => x !== P.end); setOrder(P, [...o, id]); }])),
  });
  wireStopDrag(P);
  if (fit) fitTo(P.chain.length > 1 ? P.chain : [P.from, ...S.cargo.map(o => o.to)]);
}
// city screen: about half the country, centered on the truck (kept on the map; far loads get edge chips)
function cityView() {
  const ti = topInset(), bi = bottomInset(), ri = rightInset() ? rightInset() + 16 : 0, li = leftInset(), aw = VW - ri - li, ah = VH - ti - bi;
  const z = clamp(Math.sqrt(aw * ah / (WORLD.w * WORLD.h * 0.4)), zMin() * 0.55, zoomFor(300));
  const p = HUB_TOWN[S.loc].p, vw = aw / z, vh = ah / z;
  const cx = vw < WORLD.w ? clamp(p.x, vw / 2, WORLD.w - vw / 2) : WORLD.w / 2, cy = vh < WORLD.h ? clamp(p.y, vh / 2, WORLD.h - vh / 2) : WORLD.h / 2;
  G.cam.z = z; G.cam.x = cx + (ri - li) / 2 / z; G.cam.y = cy + (bi - ti) / 2 / z;
}
function fitTo(ids) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) { const p = HUB_TOWN[id].p; x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  // tags sit above and beside the city dots, so leave more room up top and at the sides
  const px = clamp(VW * 0.09, 28, 78), pt = 50, pb = 30, ti = topInset(), bi = bottomInset(), ri = (rightInset() ? rightInset() + 16 : 0) + 44, li = leftInset();
  const aw = VW - ri - li - px * 2, ah = VH - ti - bi - pt - pb;
  const z = clamp(Math.min(aw / Math.max(40, x1 - x0), ah / Math.max(40, y1 - y0)), zMin() * 0.55, zoomFor(300));
  G.cam.z = z; G.cam.x = (x0 + x1) / 2 + (ri - li) / 2 / z; G.cam.y = (y0 + y1) / 2 + (bi + pb - ti - pt) / 2 / z;
}
function showGarage() {
  const t = S.truck, tc = tireCost(), shop = isShop(S.loc), cond = Math.round(t.cond ?? 100);
  const fixTo = shop ? 100 : 60, fixCost = Math.round((fixTo - cond) * (shop ? 22 : 18) + (shop ? 150 : 80)), fixH = shop ? 4 : 2;
  panel(`<div class="ph"><h2>🔧 ${shop ? 'Big Rig service center' : 'Garage'} · ${HUB[S.loc].name}</h2></div>
    <div class="gauges">${gauge('⛽ Fuel', t.fuel / tankMax() * 100, `${Math.round(t.fuel)}/${tankMax()} gal`)}${gauge('🛞 Tires', t.tires, Math.round(t.tires) + '%')}${gauge('☕ Awake', 100 - S.driver.fatigue, Math.round(100 - S.driver.fatigue) + '%')}${gauge('🙂 Mood', S.driver.mood, Math.round(S.driver.mood) + '%')}${gauge('🔧 Rig', cond, cond + '%')}${gauge('🏠 Family', S.family ?? 0, Math.round(S.family ?? 0) + '%')}</div>
    <div class="opts">
      <button class="opt" data-a="fuel" ${t.fuel >= tankMax() - 1 ? 'disabled' : ''}><span class="oi">⛽</span><span class="ot">Fill the tank<small>$${fuelAt(HUB[S.loc].st, S.loc).toFixed(2)}/gal here</small></span><span class="oc">${money((tankMax() - t.fuel) * fuelAt(HUB[S.loc].st, S.loc))}</span></button>
      <button class="opt" data-a="tires" ${t.tires >= 99 ? 'disabled' : ''}><span class="oi">🛞</span><span class="ot">New set of tires<small>Worn tires blow out more and waste fuel</small></span><span class="oc">${money(tc)}</span></button>
      <button class="opt" data-a="fix" ${cond >= fixTo - 2 ? 'disabled' : ''}><span class="oi">🔧</span><span class="ot">${shop ? 'Full overhaul' : 'Patch-up repair'}<small>${shop ? 'Rig condition → 100%' : 'Small shops can only get it to 60%. Full overhauls at service centers.'} · ${fixH}h</small></span><span class="oc">${cond >= fixTo - 2 ? '—' : money(fixCost)}</span></button>
      <button class="opt" data-a="rest" ${S.driver.fatigue < 5 && S.driver.mood > 90 ? 'disabled' : ''}><span class="oi">🏨</span><span class="ot">Night at a motel<small>Awake → 100, mood +20 · 8h (loads in your trailer keep their clock)</small></span><span class="oc">${money(MOTEL)}</span></button>
    </div>
    ${unl('shop') ? `<button class="opt" data-a="dealer"><span class="oi">🚛</span><span class="ot">Truck dealer<small>You drive the ${model().name}. Newer trucks save fuel, wear slower and break down less.</small></span><span class="oc">›</span></button>
    <h3>Upgrades</h3>${shop ? '' : `<div class="tip">📦 Order an upgrade here and pick it up at a Big Rig service center (${SHOPS.map(x => HUB[x].name).join(', ')}) from tomorrow. At a service center they fit it right away.</div>`}` : ''}
    <div class="opts">${(unl('shop') ? UPGRADES : []).map(u => { const p = partOf(u.id); return `<button class="opt ${t.up[u.id] ? 'owned' : ''}" data-a="u:${u.id}" ${t.up[u.id] || p || S.money < u.cost ? 'disabled' : ''}><span class="oi">${u.icon}</span><span class="ot">${u.name}<small>${u.desc}</small></span><span class="oc">${t.up[u.id] ? '✔ owned' : p ? `📦 ${HUB[p.at].name}<small>${partWhen(p)}</small>` : `${money(u.cost)}<small>${shop ? 'fit now' : 'order'}</small>`}</span></button>`; }).join('')}</div>
    <div class="dock"><button class="primary" data-a="back">◀ Back to loads</button></div>`, {
    __keepScroll: true,
    back: () => setScene('city'),
    dealer: () => openDealer(showGarage),
    fuel: () => { const c = (tankMax() - t.fuel) * fuelAt(HUB[S.loc].st, S.loc); S.money -= c; t.fuel = tankMax(); sfx('cash'); save(); showGarage(); },
    tires: () => { S.money -= tc; t.tires = 100; sfx('cash'); save(); showGarage(); },
    fix: () => { S.money -= fixCost; t.cond = fixTo; passTime(fixH); sfx('cash'); save(); showGarage(); toast(shop ? '🔧 Overhauled. She runs like new.' : '🔧 Patched up.'); },
    rest: () => { S.money -= MOTEL; S.driver.fatigue = 0; mood(20); passTime(8); sfx('cash'); save(); showGarage(); toast('Rested. The load board may have changed.'); },
    ...Object.fromEntries(UPGRADES.map(u => [`u:${u.id}`, () => { if (S.money < u.cost || t.up[u.id] || partOf(u.id)) return; if (!shop) return orderPart(u, showGarage); S.money -= u.cost; t.up[u.id] = 1; track('upgrade_bought', { item: u.id, cost: u.cost, where: 'garage' }); sfx('cash'); save(); showGarage(); toast(`${u.icon} ${u.name} installed!`); }])),
  });
}
function gauge(label, pct, txt, inv) {
  pct = clamp(pct, 0, 100);
  const bad = inv ? pct > 75 : pct < 25, mid = inv ? pct > 50 : pct < 50;
  return `<div class="g"><div class="gl">${label}<span>${txt}</span></div><div class="gb"><i style="width:${pct}%;background:${bad ? '#e8322e' : mid ? '#f0a020' : '#2bb36b'}"></i></div></div>`;
}

// ------------------------------------------------------------------ HUD
let hudKey = '';
function updateHUD() {
  if (G.scene === 'title') return;
  const T = G.scene === 'drive' ? S.trip : null, t = S.truck, D = S.driver;
  const k = [G.scene, T?.nextTown, Math.round(S.money), stars(), passOn(), Math.floor(S.hour * 12), T ? Math.round(T.total - T.mile) : 0, Math.round(t.fuel), Math.round(t.tires), Math.round(D.fatigue), Math.round(D.mood), G.portrait, loadNow(), Math.round(t.cond ?? 100), Math.round(S.family ?? 0)].join();
  if (k === hudKey) return; hudKey = k;
  const hh0 = $('hud').offsetHeight;
  let mid = '';
  if (T) {
    const left = T.total - T.mile, nd = nextStop(), ndOrders = nd ? S.cargo.filter(o => o.to === nd.hub) : [];
    const soon = ndOrders.sort((a, b) => dueKey(a) - dueKey(b))[0], end = HUB[T.chain[T.chain.length - 1]].name;
    let clockTxt = '';
    if (soon?.flex) clockTxt = '🌿 No clock';
    else if (soon) clockTxt = S.hour <= soon.earlyAt ? `<span class="pos2">⚡ ${dur(soon.earlyAt - S.hour)}</span>` : S.hour <= soon.dueAt ? `due ${dur(soon.dueAt - S.hour)}` : `<span class="neg">LATE ${dur(S.hour - soon.dueAt)}</span>`;
    const prev = T.path[Math.max(0, T.nextTown - 1)];
    const eta = (p) => at(stopEta(p).t);
    mid = `<div class="hrow mid">${hwBadge(T)}${nd ? `<span><b>${nd.name}</b> ${Math.max(0, Math.round(nd.mile - T.mile))} mi · arr ${eta(nd)}</span><span>${clockTxt}</span>` : `<span><b>${end}</b> ${Math.round(left).toLocaleString()} mi · ${eta(T.path[T.path.length - 1])}</span>`}</div>`;
  }
  $('hud').innerHTML = `<div class="hrow top"><span class="hm">${money(S.money)}</span><button class="hs" data-s="stars" aria-label="Road Stars">⭐${stars()}${passOn() ? '<i>⏩</i>' : ''}</button><span class="hc"><i class="sun">${isNight(S.hour) ? '🌙' : '☀️'}</i> <span class="dy">Day ${dayOf(S.hour)} · </span>${clock(S.hour)}</span><span class="hd">📦 ${loadNow()}/${cap()}</span></div>${mid}`;
  // gauges: fuel always, other stats only when they need you
  const gz = $('gauges');
  gz.classList.toggle('gone', !T);
  if (T) {
    const fuel = t.fuel / tankMax() * 100, cond = t.cond ?? 100, fam = S.family ?? 0, w = [];
    if (D.fatigue >= 60) w.push(['😴', D.fatigue >= 80 ? 'Very tired · rest now' : 'Getting tired']);
    if (t.tires < 35) w.push(['🛞', 'Tires worn']);
    if (cond < 35) w.push(['🔧', cond < 15 ? 'Rig limping · fix it' : 'Rig needs work']);
    if (D.mood < 35) w.push(['🙁', 'Feeling down']);
    if (S.home && fam < HOMESICK_AT) w.push(['🏠', 'Missing home']);
    gz.innerHTML = `<div class="gz"><span>⛽</span><span class="gb"><i style="width:${clamp(fuel, 0, 100)}%;background:${fuel < 25 ? '#e8322e' : fuel < 50 ? '#f0a020' : '#2bb36b'}"></i></span><b>${Math.round(fuel)}%</b></div>${w.map(x => `<div class="gz warn"><span>${x[0]}</span>${x[1]}</div>`).join('')}${w.length ? '' : '<div class="gz ok">✓ All good</div>'}`;
  }
  if ($('hud').offsetHeight !== hh0) layout(); else placeGauges();
}
function placeGauges() { const g = $('gauges'), ch = camH(); g.style.left = (G.safe.left + 10) + 'px'; g.style.top = (G.safe.top + hudH() + 8 + (ch ? ch + 6 : 0)) + 'px'; }
// tap the gauges: every stat of truck and driver
function openStatus() {
  const t = S.truck, cond = Math.round(t.cond ?? 100), wasPaused = G.paused;
  openModal(`<h2>Truck & driver</h2><div class="gauges">${gauge('⛽ Fuel', t.fuel / tankMax() * 100, `${Math.round(t.fuel)}/${tankMax()} gal`)}${gauge('🛞 Tires', t.tires, Math.round(t.tires) + '%')}${gauge('☕ Awake', 100 - S.driver.fatigue, Math.round(100 - S.driver.fatigue) + '%')}${gauge('🙂 Mood', S.driver.mood, Math.round(S.driver.mood) + '%')}${gauge('🔧 Rig', cond, cond + '%')}${gauge('🏠 Family', S.family ?? 0, Math.round(S.family ?? 0) + '%')}</div>
    <div class="sub">Fuel, food and sleep at truck stops (tap STOP NEXT TOWN). Tires and repairs at garages.</div>
    <div class="btns"><button class="primary" data-a="ok">OK</button></div>`, { ok: () => { closeModal(); G.paused = wasPaused; } });
}
function hwBadge(T) {
  const p = T.path[Math.min(T.nextTown, T.path.length - 1)];
  return p ? `<span class="hwb ${p.slow ? "us" : ""}">${p.hw}${p.slow ? " · 55" : ""}</span>` : "";
}
function mini(icon, pct, inv) {
  pct = clamp(pct, 0, 100);
  const bad = inv ? pct > 75 : pct < 25, mid = inv ? pct > 50 : pct < 50;
  return `<div class="mb"><span>${icon}</span><div class="gb"><i style="width:${pct}%;background:${bad ? '#e8322e' : mid ? '#f0a020' : '#2bb36b'}"></i></div></div>`;
}

// ------------------------------------------------------------------ modal / toast
function openModal(html, acts, plain) {
  const m = $('modal');
  m.innerHTML = `<div class="box ${plain ? 'plain' : ''}">${html}</div>`; m.classList.remove('cover');
  m.classList.remove('gone'); G.modal = true;
  m.onclick = e => { const b = e.target.closest('[data-a]'); if (!b) return; unlockAudio(); const f = acts?.[b.dataset.a]; if (f) { if (!b.dataset.a.startsWith('t:')) sfx('tap'); f(b); } };
  updatePad();
}
function closeModal() { $('modal').classList.add('gone'); $('modal').classList.remove('cover', 'over'); $('modal').innerHTML = ''; G.modal = null; updatePad(); }
function confirmBox(text, yes) { openModal(`<p>${text}</p><div class="btns"><button data-a="no">Cancel</button><button class="primary" data-a="yes">Yes</button></div>`, { no: () => { closeModal(); if (G.scene === 'title') showTitle(); }, yes }); }
function toast(t) { if (G.sim) return; const el = $('toast'); el.textContent = t; el.classList.remove('gone'); G.toastT = 3; }

// ------------------------------------------------------------------ menu / settings
let PREFS = { layouts: {}, mute: false, sign: 1, noNames: false, noSigns: false, sfx: 0.8, music: 0.5, cam: true };
// ------------------------------------------------------------------ missions, magnets, lookouts & pie
// The Missions board (Menu) tracks finishing the game: 5 missions, 10 ⭐ each. S.col = { mags, looks, pies, gigs, done }.
const GIG_KINDS = [['ride', '🧒', 'Ride-along'], ['event', '💒', 'Family event'], ['tour', '🧲', 'Souvenir run'], ['show', '🏆', 'Big Rig Show'], ['visit', '🤝', 'Visit a friend']];
const MISSION_STARS = 10;
function col() { const c = (S.col = S.col || {}); for (const k of ['mags', 'looks', 'pies', 'gigs', 'done']) c[k] = c[k] || {}; return c; }
const shopTotal = () => shopGoal().length + UPGRADES.length;
function shopLeft() { const own = new Set(S.owned || []); return [...UPGRADES.filter(u => !S.truck.up[u.id]).map(u => `${u.icon} ${u.name}`), ...shopGoal().filter(i => !own.has(i.key)).map(i => i.name)]; }
const magCount = () => ALL_STATES.filter(x => col().mags[x]).length;
const MISSIONS = [
  { id: 'shop', icon: '🛍️', name: 'Shop it all', desc: 'Buy every Rig Shop item and every garage upgrade', have: () => shopTotal() - shopLeft().length, need: shopTotal },
  { id: 'gigs', icon: '🎟️', name: 'Gig sampler', desc: 'Finish one of each kind of side gig', have: () => GIG_KINDS.filter(([k]) => col().gigs[k]).length, need: () => GIG_KINDS.length },
  { id: 'mags', icon: '🧲', name: '50-state magnets', desc: 'Get a souvenir magnet from every state', have: magCount, need: () => ALL_STATES.length },
  { id: 'looks', icon: '📸', name: 'Lookout hopper', desc: `Pull over at ${LOOKOUT_GOAL} named lookouts`, have: () => Math.min(LOOKOUT_GOAL, Object.keys(col().looks).length), need: () => LOOKOUT_GOAL },
  { id: 'pies', icon: '🥧', name: 'Pie expert', desc: `Try ${PIE_GOAL} different kinds of pie`, have: () => Math.min(PIE_GOAL, Object.keys(col().pies).length), need: () => PIE_GOAL },
];
const completion = () => Math.floor(MISSIONS.reduce((a, m) => a + Math.min(1, m.have() / m.need()), 0) / MISSIONS.length * 100);
function checkMissions() {
  if (G.sim || !S) return;
  for (const m of MISSIONS) if (!col().done[m.id] && m.have() >= m.need()) {
    col().done[m.id] = Math.round(S.hour); addStars(MISSION_STARS); save(); sfx('fanfare'); updateHUD();
    toast(`🏁 Mission complete: ${m.name}! +${MISSION_STARS} ⭐`);
  }
}
function misCard(m, btn) {
  const c = col(), h = m.have(), n = m.need(), d = c.done[m.id];
  return `<div class="mis ${d ? 'done' : ''}">
      <div class="mt"><span class="mi">${m.icon}</span><b>${m.name}</b><span class="mr">${d ? '✅ Done' : `⭐ ${MISSION_STARS}`}</span></div>
      <div class="ms">${m.desc}</div>
      <div class="mp"><div class="gb"><i style="width:${Math.min(100, h / n * 100)}%"></i></div><span>${h} / ${n}</span></div>
      ${btn ? `<button class="mini" data-a="m:${m.id}">${m.id === 'shop' ? "What's left?" : m.id === 'mags' ? '🧲 Your magnet board' : 'See details'}</button>` : ''}</div>`;
}
function openMissions(back) {
  const pct = completion();
  openModal(`<div class="evi">🏁</div><h2>Missions</h2>
    <div class="mtot"><span>Game completion</span><b>${pct}%</b></div><div class="gb big"><i style="width:${pct}%"></i></div>
    <p class="sub">Finish a mission for ${MISSION_STARS} ⭐ Road Stars.</p>
    ${storyCard()}${MISSIONS.map(m => misCard(m, true)).join('')}
    <div class="btns"><button class="primary" data-a="x">Close</button></div>`, {
    x: () => { closeModal(); back?.(); },
    story: () => { closeModal(); openLogbook(() => openMissions(back)); },
    ...Object.fromEntries(MISSIONS.map(m => [`m:${m.id}`, () => { closeModal(); if (m.id === 'mags') openMagnets(() => openMissions(back)); else openMission(m, () => openMissions(back)); }])),
  });
}
// one mission's details on its own screen
function openMission(m, back) {
  const c = col();
  let body = '';
  if (m.id === 'gigs') body = `<div class="mchips">${GIG_KINDS.map(([k, i, n]) => `<span class="${c.gigs[k] ? 'on' : ''}">${i} ${n}${c.gigs[k] ? ` <b>×${c.gigs[k]}</b>` : ''}</span>`).join('')}</div><div class="sub">Side gigs are posted on city boards. Each kind counts once for the mission; the number shows how many times you've done it.</div>`;
  if (m.id === 'shop') { const left = shopLeft(); body = `<div class="lbl">Still to buy (${left.length})</div><div class="mlist">${left.length ? left.join(' · ') : 'Everything is yours!'}</div><div class="sub">Garage upgrades are at any garage; chrome, wheels, seats and the fridge at service centers.</div>`; }
  if (m.id === 'looks') body = `<button class="mini" data-a="album">📷 Your photo album (${photos().length})</button><div class="mlist">${lookPts().map(L => `<span class="${c.looks[L.id] ? 'on' : ''}">${c.looks[L.id] ? '✓' : '·'} ${L.name}</span>`).join('')}</div><div class="sub">Blue camera dots on the map are lookouts you haven't stopped at.</div>`;
  if (m.id === 'pies') body = `<div class="mlist">${PIES.map(p => `<span class="${c.pies[p[0]] ? 'on' : ''}">${c.pies[p[0]] ? `✓ ${p[1]} ×${c.pies[p[0]]}` : `· ${p[2].length ? '???' : p[1]}`}</span>`).join('')}</div><div class="sub">??? pies only show up in certain states. Keep driving!</div>`;
  openModal(`${misCard(m, false)}${body}<div class="btns"><button data-a="back">← Missions</button></div>`, {
    back: () => { closeModal(); back?.(); },
    album: () => { closeModal(); openAlbum(() => openMission(m, back)); },
  });
}

// ---- souvenir magnets: one per state, sold at every truck stop and city ($8); Alaska and Hawaii in port cities
const magStates = (st, hub) => [...new Set([st, ...(PORT_MAGNETS[hub] || [])])].filter(x => STATE_NAMES[x]);
function magRow(sts) {
  if (!unl('mags')) return '';
  if (!sts.length || firstTrip()) return '';
  const port = (x) => x === 'AK' ? ' (barges sail north from here)' : x === 'HI' ? ' (ships sail to the islands from here)' : '';
  return `<div class="tip mag">${sts.map(x => col().mags[x]
    ? `<div class="mrow"><span>🧲 ${STATE_NAMES[x]} magnet <b class="pos">✓ on your board</b></span></div>`
    : `<div class="mrow"><span>🧲 <b>${STATE_NAMES[x]} magnet</b>${port(x)} · <b class="new">new!</b></span><button class="mini" data-a="mag:${x}" ${S.money < MAGNET_PRICE ? 'disabled' : ''}>Buy ${money(MAGNET_PRICE)}</button></div>`).join('')}</div>`;
}
const magActs = (sts, after) => Object.fromEntries(sts.map(x => [`mag:${x}`, () => buyMagnet(x, after)]));
function buyMagnet(x, after) {
  if (col().mags[x] || S.money < MAGNET_PRICE) return;
  spend('other', MAGNET_PRICE); col().mags[x] = Math.round(S.hour); sfx('cash'); save(); updateHUD();
  toast(`🧲 ${STATE_NAMES[x]} magnet! ${magCount()}/50 on your board`); checkMissions(); after?.();
}
// the magnet board: a brushed-steel panel in the cab with a US map made of magnets
const MAG_COLORS = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a', '#457b9d', '#8e44ad', '#ff70a6', '#06d6a0', '#118ab2', '#ef476f', '#ffb703', '#6ab04c'];
function drawMagBoard(cv) {
  const r = devicePixelRatio || 1, W = cv.clientWidth || 320, H = Math.round(W * 0.64);
  cv.width = W * r; cv.height = H * r; cv.style.height = H + 'px';
  const c = cv.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0);
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#b9c0c8'); g.addColorStop(0.45, '#eef1f4'); g.addColorStop(1, '#a3abb4');
  c.fillStyle = g; c.beginPath(); c.roundRect(0, 0, W, H, 10); c.fill();
  let seed = 7; const rn = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < H; y += 1.5) { c.fillStyle = rn() < 0.5 ? `rgba(255,255,255,${rn() * 0.18})` : `rgba(0,0,0,${rn() * 0.06})`; c.fillRect(4, y, W - 8, 1); }
  c.strokeStyle = '#7d858e'; c.lineWidth = 2; c.beginPath(); c.roundRect(1, 1, W - 2, H - 2, 10); c.stroke();
  for (const [x, y] of [[12, 12], [W - 12, 12], [12, H - 12], [W - 12, H - 12]]) { c.fillStyle = '#8b939c'; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fill(); c.strokeStyle = '#555c63'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - 3, y - 3); c.lineTo(x + 3, y + 3); c.stroke(); }
  const k = Math.min((W - 30) / 1000, (H - 30) / 620), ox = (W - 1000 * k) / 2, oy = (H - 620 * k) / 2;
  cv._t = { k, ox, oy, r };
  c.setTransform(r * k, 0, 0, r * k, r * ox, r * oy);
  MAG_STATES.forEach((m, i) => {
    if (!col().mags[m.st]) { c.setLineDash([5, 5]); c.strokeStyle = 'rgba(60,70,80,.4)'; c.lineWidth = 1.4 / k * 0.6; c.stroke(m.p); c.setLineDash([]); return; }
    c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 5 * r; c.shadowOffsetX = 2 * r; c.shadowOffsetY = 3 * r;
    c.fillStyle = MAG_COLORS[i % MAG_COLORS.length]; c.fill(m.p); c.restore();
    c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.stroke(m.p);
  });
  c.font = `900 ${12 / k * 0.75}px Overpass, system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const m of MAG_STATES) if (col().mags[m.st] && m.area > 250) { c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.55)'; c.strokeText(m.st, m.c[0], m.c[1]); c.fillStyle = '#fff'; c.fillText(m.st, m.c[0], m.c[1]); }
  c.setTransform(1, 0, 0, 1, 0, 0);
}
function openMagnets(back) {
  const n = magCount();
  openModal(`<div class="evi">🧲</div><h2>Your magnet board</h2>
    <div class="sub">Stuck to the steel panel behind your seat. <b>${n} of 50</b> states.</div>
    <canvas id="magcv" class="magcv"></canvas>
    <div class="sub" id="magnote">Tap a state. Every truck stop and city sells a magnet for its state (${money(MAGNET_PRICE)}). No road goes to Alaska or Hawaii: get those in Seattle or Portland (Alaska) and Los Angeles, San Francisco or San Diego (Hawaii).</div>
    <div class="btns"><button class="primary" data-a="x">Close</button></div>`, { x: () => { closeModal(); back?.(); } });
  const cv = $('magcv'); if (!cv) return;
  requestAnimationFrame(() => drawMagBoard(cv));
  cv.addEventListener('click', (e) => {
    const t = cv._t; if (!t) return; const b = cv.getBoundingClientRect(), c = cv.getContext('2d');
    c.setTransform(t.r * t.k, 0, 0, t.r * t.k, t.r * t.ox, t.r * t.oy);
    const hit = MAG_STATES.find(m => c.isPointInPath(m.p, (e.clientX - b.left) * t.r, (e.clientY - b.top) * t.r));
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (!hit) return; const got = col().mags[hit.st];
    $('magnote').innerHTML = got ? `🧲 <b>${STATE_NAMES[hit.st]}</b>: picked up on day ${dayOf(got)}.` : `<b>${STATE_NAMES[hit.st]}</b>: not yet. ${hit.st === 'AK' ? 'Look in Seattle or Portland.' : hit.st === 'HI' ? 'Look in Los Angeles, San Francisco or San Diego.' : 'Stop anywhere in the state to buy one.'}`;
  });
}

// ---- pie: the diner offers 1 to 3 flavors; some only show up in their home states
function pieEvent() {
  const T = S.trip, st = T?.path[Math.max(0, T.nextTown - 1)]?.st;
  const pool = PIES.filter(p => !p[2].length || p[2].includes(st)), local = pool.filter(p => p[2].length);
  const n = 1 + Math.floor(Math.random() * 3), list = shuffle(pool).slice(0, n);
  if (local.length && !list.some(p => p[2].length) && chance(0.7)) list[0] = pick(local);
  const name = (p) => /pie/i.test(p[1]) ? p[1] : p[1] + ' pie';
  return {
    icon: '🥧', title: 'Famous pie, next exit',
    text: `A billboard: "WORLD'S BEST PIE · TRUCK PARKING". On the board today: ${list.map(p => name(p).replace(/ \(.*\)/, '')).join(', ')}.`,
    choices: [...list.map(p => ({ label: name(p), sub: `$11 · 40 min · ${col().pies[p[0]] ? `tried ${col().pies[p[0]]}×` : 'NEW!'}${p[2].length ? ' · local' : ''}`,
      fn: () => {
        spend('food', 11); delay(0.65); mood(18); tired(-8);
        const first = !col().pies[p[0]]; col().pies[p[0]] = (col().pies[p[0]] || 0) + 1; const k = Object.keys(col().pies).length; checkMissions();
        return `${pick(['Best you have ever had. Worth it.', 'A bottomless coffee on the side. You feel human again.', 'The waitress calls you "hon" and you swear it heals your soul.', 'Still warm from the oven.'])} ${first ? `New pie! That's ${k} kind${k > 1 ? 's' : ''} tried${k <= PIE_GOAL ? ` (${k}/${PIE_GOAL})` : ''}.` : `Your ${ordinal(col().pies[p[0]])} slice of ${name(p).toLowerCase()}.`}`;
      } })),
      { label: 'Keep rolling', sub: '', fn: () => { mood(-3); return 'You think about that pie for the next fifty miles.'; } }],
  };
}

// ---- named lookouts: snapped to the roads once; on a trip each one near the route is offered as you pass it
function segProj(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1e-9, f = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1);
  return { d: Math.hypot(p.x - a.x - dx * f, p.y - a.y - dy * f), f };
}
let LOOK_PTS = null;
const LOOKOUTS_ST = {};
function lookPts() {
  if (LOOK_PTS) return LOOK_PTS;
  LOOK_PTS = [];
  for (const [id, name, lat, lon, blurb] of LOOKOUTS) {
    const p = project([lat, lon]); let best = 1e9;
    let st = '';
    for (const r of ROAD_LIST) for (let i = 1; i < r.pts.length; i++) { const d = segProj(p, r.pts[i - 1].p, r.pts[i].p).d; if (d < best) { best = d; st = r.pts[i].st; } }
    LOOKOUTS_ST[id] = st;
    if (best < 5) LOOK_PTS.push({ id, name, blurb, p, ll: [lat, lon] });
  }
  return LOOK_PTS;
}
function tripLooks(T) {
  const key = T.path.length + ':' + Math.round(T.total);
  if (T.lk?.key === key) return T.lk.list;
  const list = [];
  for (const L of lookPts()) {
    if (!unl('looks') && storyGoal()?.look !== L.id) continue;
    let best = 1e9, mile = 0;
    for (let i = 1; i < T.path.length; i++) { const A = T.path[i - 1], B = T.path[i]; if (!A.p || !B.p) continue; const q = segProj(L.p, A.p, B.p); if (q.d < best) { best = q.d; mile = A.mile + (B.mile - A.mile) * q.f; } }
    if (best < 5 && mile > T.mile + 1) list.push({ id: L.id, mile });
  }
  list.sort((a, b) => a.mile - b.mile);
  T.lk = { key, list }; return list;
}
function lookoutEvent(lo) {
  return { icon: '📸', title: lo.name, text: `Scenic lookout, next exit. ${lo.blurb}`, choices: [
    { label: 'Pull over and look', sub: '25 min · mood up', fn: () => { delay(0.4); mood(12); tired(-4); col().looks[lo.id] = Math.round(S.hour); const n = Object.keys(col().looks).length; checkMissions(); storyCheck('look', lo.id); if (!G.sim) G.snap = lo; return `You stretch your legs and snap a picture of your rig with the view. ${n <= LOOKOUT_GOAL ? `Lookout ${n} of ${LOOKOUT_GOAL}!` : `${n} lookouts so far!`}`; } },
    { label: 'Keep rolling', sub: 'maybe next time', fn: () => 'You catch a quick look out the window. Next time.' },
  ] };
}

// ------------------------------------------------------------------ story: Grandpa's logbook (src/story.ts)
// S.story = { p: pages found (5 = chapter 1 done), at: { n: hour } }. From week 2 Mom mails the logbook; each page sends
// you somewhere (a city, a lookout, a town) and getting there shows the next one (G.storyPend, opened by storyTick).
const story = () => S.story || (S.story = { p: 0, at: {} });
function storyGoal() {
  const g = STORY_GOALS[story().p]; if (!g) return null;
  if (g.build == null) return g;
  const nd = townNeeds(), st = STAGES[g.build];
  return { ...g, text: `${st.name}: bring ${nd.length ? nd.map(n => `${n.qty} ${GOOD[n.g].name.toLowerCase()}`).join(', ') : 'the last pallets'} to Halfway` };
}
const storyHub = () => { const g = storyGoal(); return g ? g.city || g.hub || null : null; };
const storyDone = () => story().p >= 11 ? 'Chapter 2 done' : story().p >= 5 ? 'Chapter 1 done' : '';
function storyCheck(kind, id) { const g = storyGoal(); if (!G.sim && g && g[kind] === id) G.storyPend = true; }
function storyPt() { const g = storyGoal(); if (!g) return null; if (g.look) return lookPts().find(l => l.id === g.look)?.p; if (g.town === 'Halfway') return project([37.92, -99.41]); return null; }
function storyKickoff() { return !story().p && unl('story') && S.lg && !S.lg.trial && S.lg.intro && S.lg.wk >= 2 && S.home && !S.onb && G.scene === 'city' && !S.trip && G.tab !== 'cities'; }
function storyTick() {
  if (G.modal || G.rig || G.sim || !S) return;
  if (G.storyPend && (G.scene === 'drive' || G.scene === 'city')) { G.storyPend = false; if (storyGoal()) storyScene(story().p + 1); return; }
  if (storyKickoff()) storyScene(1);
  else if (actTwoKickoff()) storyScene(6);
}
function logPage(pg) { return pg.page ? `<div class="logpage"><div class="ld">${pg.date}</div><p>${pg.page}</p><div class="ls">J.M.</div></div>` : ''; }
function storyScene(n, reread) {
  const pg = PAGES[n - 1]; if (!pg) return;
  if (!reread) {
    const st = story(); st.p = n; st.at[n] = Math.round(S.hour); track('story_page', { page: n });
    if (n === 2) { mood(15); col().pies.pecan = (col().pies.pecan || 0) + 1; checkMissions(); }
    if (n === 4) { S.truck.cond = 100; S.truck.tires = 100; }
    if (n === 5) { S.money += 1500; S.stats.earned += 1500; }
    if (pg.act === 2) { // Act 2: start the next rebuild stage, pay the thank-you, post the new supplies
      st.need = n - 6 < STAGES.length ? { ...STAGES[n - 6].need } : null;
      if (pg.cash) { S.money += pg.cash; S.stats.earned += pg.cash; }
      if (n === 8) S.truck.fuel = tankMax();
      for (const k of Object.keys(S.boards)) if (k !== S.loc) delete S.boards[k];
      if (!S.trip && S.boards[S.loc]) addTownLoads(S.boards[S.loc].orders, S.loc);
    }
    addStars(pg.stars); save(); updateHUD(); sfx(n === 5 ? 'fanfare' : 'cash');
  }
  const g = reread ? null : storyGoal(), wasUp = model().id !== 'classic';
  // if you traded Old Faithful in, people talk about you instead of the truck
  const UPX = { 1: [['from all his years driving <b>Old Faithful</b>', 'from all his years driving <b>Old Faithful</b>, the truck you started out in']], 2: [['looks at your truck out the window and gasps', 'looks up from the register and gasps'], ['Is that Old Faithful?', "You look just like Joe!"]], 4: [['then at your truck, and slowly', 'and slowly'], ['He gives Old Faithful a full tune-up', 'He gives your rig a full tune-up']], 5: [["And Joe's truck.", "And Joe's grandkid, I can tell."]], 10: [['THANK YOU, OLD FAITHFUL!', 'THANK YOU, TRUCKER!']] };
  const scene = wasUp ? (UPX[n] || []).reduce((t, [x, y]) => t.replace(x, y), pg.scene) : pg.scene;
  openModal(`<div class="evi">${pg.icon}</div><h2>${pg.title}</h2>${pg.town != null ? '<canvas class="town" width="640" height="300"></canvas>' : ''}${scene}${logPage(pg)}${pg.act === 2 && n > 6 ? `<div class="sgoal">🎁 <b>New in Halfway:</b> ${STAGES[n - 7].perk}</div>` : ''}<p class="sub">${pg.after}</p>
    ${reread ? '' : `<div class="srew">${n === 2 ? '<span>🥧 Pecan pie · mood +15</span>' : ''}${n === 4 ? '<span>🔧 Free tune-up · rig 100%</span>' : ''}${n === 5 ? '<span class="pos">+$1,500</span>' : ''}${n === 8 ? '<span>⛽ Free fill-up</span>' : ''}${pg.cash ? `<span class="pos">+${money(pg.cash)}</span>` : ''}<span>+${pg.stars} ⭐</span></div>`}
    ${g && !reread ? `<div class="sgoal">📖 <b>Next:</b> ${g.text}<small>${g.hint}</small></div>` : ''}
    <div class="btns">${reread ? '<button data-a="ok">Back</button>' : '<button class="primary" data-a="ok">Close the logbook</button>'}</div>`, {
    ok: () => { closeModal(); if (typeof reread === 'function') reread(); else if (G.scene === 'city' && !S.trip) showCity(); },
  });
  if (pg.town != null) paintTown(document.querySelector('#modal canvas.town'), pg.town, reread ? -1 : pg.town - 1);
}
function storyRow() {
  const g = storyGoal();
  if (!g) return S.loc === 'HFW' && story().p >= 6 ? `<button class="tip story" data-a="town"><span>🏗️ <b>Halfway</b> · ${townBuilt()} of ${STAGES.length} rebuilt</span><i>›</i></button>` : '';
  const hub = g.city || g.hub, far = hub && hub !== S.loc ? ` · ${Math.round(hubMiles(S.loc, hub)).toLocaleString()} mi` : '';
  if (g.build != null) return `<button class="tip story" data-a="town"><span>🏗️ <b>Rebuilding Halfway</b> · ${g.text}${far}</span><i>›</i></button>`;
  return `<button class="tip story" data-a="story"><span>📖 <b>Grandpa's logbook</b> · ${g.text}${far}</span><i>›</i></button>`;
}
function storyCard() {
  const p = story().p, g = storyGoal();
  if (!p) return `<div class="mis story"><div class="mt"><span class="mi">📖</span><b>Story</b></div><div class="ms">Something from Grandpa Joe is on its way. Keep driving!</div></div>`;
  return `<div class="mis story"><div class="mt"><span class="mi">📖</span><b>Grandpa's logbook</b><span class="mr">${p >= 11 ? '✅ Chapter 2' : p >= 6 ? `🏗️ ${townBuilt()} of ${STAGES.length} rebuilt` : p >= 5 ? '✅ Chapter 1' : `Page ${p} of 4`}</span></div>
    <div class="ms">${g ? `Next: ${g.text}` : p >= 11 ? 'Chapter 3, reopening Halfway Freight, is coming soon.' : 'Rosa will call you soon about Halfway.'}</div><button class="mini" data-a="story">Open the logbook</button></div>`;
}
function openLogbook(back) {
  const p = story().p, g = storyGoal();
  openModal(`<div class="evi">📖</div><h2>Grandpa's logbook</h2><p class="sub" style="text-align:center">Grandpa Joe drove Old Faithful for years and left his logbook pages with friends along the road.</p>
    ${g ? `<div class="sgoal">📖 <b>Next:</b> ${g.text}<small>${g.hint}</small></div>` : p >= 11 ? '<div class="sgoal">🎉 <b>Halfway is back!</b><small>Reopening Halfway Freight is the next chapter, coming in a future update.</small></div>' : p >= 5 ? '<div class="sgoal">🏚️ <b>You found Halfway.</b><small>Rosa says she will call you soon. She has a plan.</small></div>' : ''}
    <div class="opts">${PAGES.slice(0, p).map(pg => `<button class="opt choice" data-a="r:${pg.n}"><span class="oi">${pg.icon}</span><span class="ot">${pg.title}<small>${pg.date ? 'Page ' + pg.n + ' · ' + pg.date : pg.act === 2 ? 'Chapter 2' : 'Chapter 1 ending'}</small></span></button>`).join('')}</div>
    <div class="btns">${p >= 6 ? '<button data-a="town">🏗️ Halfway</button>' : ''}<button class="primary" data-a="x">Close</button></div>`, {
    x: () => { closeModal(); back?.(); },
    town: () => { closeModal(); openTown(() => openLogbook(back)); },
    ...Object.fromEntries(PAGES.map(pg => [`r:${pg.n}`, () => { closeModal(); storyScene(pg.n, () => openLogbook(back)); }])),
  });
}

// ------------------------------------------------------------------ story Act 2: bringing Halfway back
// Halfway (hub HFW, tiny: true) rebuilds in STAGES (story.ts). S.story.p 6..10 = building stage p - 6, S.story.need =
// pallets still needed for it. Cities that make those goods post "For Halfway" loads (o.town: no clock, full pay);
// delivering them in Halfway counts down the need (fulfill → townFulfill) and the last pallet opens the next page.
// Each finished building adds a perk in Halfway (townHas): free bed, cheap diesel, free repairs, pride pay, family.
const townStage = () => STORY_GOALS[story().p]?.build ?? -1;
const townHas = (i) => story().p >= 7 + i;           // building i is done
const townBuilt = () => clamp(story().p - 6, 0, STAGES.length);
const townPop = () => [212, 260, 311, 368, 425, 486][townBuilt()];
const rosaRoom = () => S.loc === 'HFW' && townHas(0);
function townNeeds() {
  const i = townStage(); if (i < 0) return [];
  const st = story(); if (!st.need) st.need = { ...STAGES[i].need };
  return Object.entries(st.need).filter(([, q]) => q > 0).map(([g, qty]) => ({ g, qty }));
}
function townFulfill(g, qty) {
  const st = story(); if (townStage() < 0 || !st.need || !(st.need[g] > 0)) return;
  st.need[g] = Math.max(0, st.need[g] - qty);
  if (!G.sim && !townNeeds().length) G.storyPend = true;
}
// up to 2 "For Halfway" loads on a city's board, for the goods the town still needs that this city makes
function addTownLoads(orders, h) {
  if (h === 'HFW' || orders.some(o => o.town)) return;
  let n = 0;
  for (const nd of shuffle(townNeeds())) {
    if (n >= 2 || !MAKES[h]?.includes(nd.g)) continue;
    const o = makeOrder(h, 'HFW', nd.g, Math.min(nd.qty, rint(4, 10)), false), pay = o.pay;
    makeFlex(o); o.pay = Math.round(pay * (townHas(3) ? 1.25 : 1) / 5) * 5; o.town = true;
    orders.push(o); n++;
  }
}
function actTwoKickoff() { const st = story(); return st.p === 5 && G.scene === 'city' && !S.trip && !S.onb && G.tab !== 'cities' && S.hour - (st.at[5] ?? 0) >= 6; }
// stopping in Halfway: free repairs once the garage is open, family once the park is done (once per visit)
function townArrive() {
  const st = story();
  if (S.loc !== 'HFW' || st.hv === S.visit || G.sim) return;
  st.hv = S.visit;
  const m = [];
  if (townHas(2) && S.truck.cond < 99) { S.truck.cond = 100; m.push('🔧 Marcus fixed up your rig for free.'); }
  if (townHas(4) && (S.family ?? 0) < 100) { famBump(30); m.push('❤️ Halfway feels like home (family +30).'); }
  if (m.length) { save(); updateHUD(); setTimeout(() => toast(m.join(' ')), 400); }
}
const makersNear = (g) => HUBS.filter(o => MAKES[o.id].includes(g)).sort((a, b) => hubMiles(S.loc, a.id) - hubMiles(S.loc, b.id)).slice(0, 3).map(o => o.id === S.loc ? `<b>${o.name}</b>` : o.name).join(', ');
function openTown(back) {
  const b = townBuilt(), cur = townStage();
  const rows = STAGES.map((st, k) => {
    const done = townHas(k), now = k === cur, need = story().need || st.need;
    const body = now ? Object.entries(st.need).map(([g, tot]) => {
      const left = need[g] ?? tot, have = tot - left;
      return `<div class="tneed"><span class="tg1">${GOOD[g].icon} ${GOOD[g].name}</span><span class="tbar"><i style="width:${Math.round(have / tot * 100)}%"></i></span><b>${have}/${tot}</b>${left ? `<small>Made in ${makersNear(g)}</small>` : ''}</div>`;
    }).join('') : '';
    return `<div class="tstage${done ? ' done' : now ? ' cur' : ''}"><div class="tt"><span>${st.icon}</span><b>${st.name}</b><em>${done ? '✅ ' + st.short : now ? 'Building now' : '🔒 Later'}</em></div>${body}${done || now ? `<small class="tperk">🎁 ${st.perk}</small>` : ''}</div>`;
  }).join('');
  openModal(`<h2>🏗️ Halfway, KS</h2><canvas class="town" width="640" height="300"></canvas>
    <p class="sub" style="text-align:center">${b >= STAGES.length ? 'Halfway is back! Population 486, and growing.' : `Pop. ${townPop()} · ${b} of ${STAGES.length} rebuilt. Pick up 🏗️ For Halfway loads and deliver them to Halfway.`}</p>
    ${rows}<div class="btns"><button class="primary" data-a="x">Close</button></div>`, { x: () => { closeModal(); back?.(); } });
  paintTown(document.querySelector('#modal canvas.town'), b, -1);
}
// the town picture: main street on US-50, each building boarded up until it's rebuilt (fresh = the one just finished)
function paintTown(cv, built, fresh) {
  if (!cv) return;
  const c = cv.getContext('2d'), W = 640, H = 300, done = (i) => built > i, all = built >= STAGES.length;
  const rect = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  const text = (t, x, y, size, col, weight = 800) => { c.font = `${weight} ${size}px Overpass, system-ui, sans-serif`; c.textAlign = 'center'; c.fillStyle = col; c.fillText(t, x, y); };
  const boards = (x, y, w, h) => { rect(x, y, w, h, '#4a4038'); c.strokeStyle = '#a08360'; c.lineWidth = 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + w, y + h); c.moveTo(x + w, y); c.lineTo(x, y + h); c.stroke(); };
  const win = (x, y, w, h, ok) => ok ? (rect(x, y, w, h, '#ffe39a'), rect(x + w / 2 - 1, y, 2, h, 'rgba(120,80,30,.35)')) : boards(x, y, w, h);
  // sky, sun, fields
  const sky = c.createLinearGradient(0, 0, 0, 200);
  sky.addColorStop(0, all ? '#5b7fd6' : '#8fb3e0'); sky.addColorStop(1, all ? '#ffcf8a' : '#f7e3c0');
  rect(0, 0, W, 200, sky);
  c.fillStyle = '#fff2b8'; c.beginPath(); c.arc(560, 70, 26, 0, 7); c.fill();
  rect(0, 188, W, 30, '#dcbb62'); rect(0, 200, W, 60, '#c9a55c');
  c.strokeStyle = 'rgba(150,110,40,.35)'; c.lineWidth = 1; for (let x = 0; x < W; x += 9) { c.beginPath(); c.moveTo(x, 190); c.lineTo(x + 3, 198); c.stroke(); }
  if (all) for (const [fx, fy, col] of [[90, 40, '#ff5fa2'], [300, 30, '#ffd23f'], [430, 55, '#7fe0ff']]) { c.strokeStyle = col; c.lineWidth = 2; for (let a = 0; a < 12; a++) { const t = a / 12 * Math.PI * 2; c.beginPath(); c.moveTo(fx + Math.cos(t) * 5, fy + Math.sin(t) * 5); c.lineTo(fx + Math.cos(t) * 16, fy + Math.sin(t) * 16); c.stroke(); } }
  // grain elevator and water tower in the back
  rect(14, 96, 44, 120, '#c4bdb0'); rect(20, 80, 32, 18, '#aaa294'); for (let i = 0; i < 3; i++) rect(18 + i * 13, 100, 2, 112, 'rgba(0,0,0,.12)');
  c.strokeStyle = '#6d6458'; c.lineWidth = 3; c.beginPath(); c.moveTo(78, 200); c.lineTo(88, 120); c.moveTo(118, 200); c.lineTo(108, 120); c.moveTo(80, 165); c.lineTo(116, 165); c.stroke();
  c.fillStyle = all ? '#3d7cc9' : '#8a7b6a'; c.beginPath(); c.ellipse(98, 104, 30, 22, 0, 0, 7); c.fill(); rect(68, 98, 60, 14, all ? '#3d7cc9' : '#8a7b6a');
  c.fillStyle = all ? '#2c5e9e' : '#6d6052'; c.beginPath(); c.moveTo(66, 92); c.lineTo(98, 70); c.lineTo(130, 92); c.fill();
  text(all ? 'HALFWAY' : 'HALF AY', 98, 110, 11, all ? '#fff' : 'rgba(255,255,255,.45)');
  // 0 diner
  { const x = 128, y = 150, w = 92, h = 66, ok = done(0);
    rect(x, y, w, h, ok ? '#efe7d4' : '#8d8378'); rect(x, y + 34, w, 7, ok ? '#c8302f' : '#6b625a'); rect(x - 4, y - 6, w + 8, 8, ok ? '#c8302f' : '#5f574f');
    win(x + 8, y + 10, 34, 20, ok); win(x + 50, y + 10, 34, 20, ok); rect(x + 38, y + 44, 16, 22, ok ? '#8a4b2a' : '#4a4038');
    if (ok) { rect(x + 14, y - 26, 64, 18, '#2a1d2e'); text("ROSA'S", x + w / 2, y - 12, 14, '#ff6fb0'); } else text('DINER', x + w / 2, y - 10, 9, 'rgba(255,255,255,.3)'); }
  // 1 fuel stop
  { const x = 230, ok = done(1);
    rect(x + 46, 168, 40, 48, ok ? '#e6e2da' : '#8d8378'); win(x + 52, 178, 26, 16, ok); rect(x + 60, 198, 12, 18, ok ? '#5b6b7a' : '#4a4038');
    c.fillStyle = ok ? '#2f6fb3' : '#6b625a'; c.fillRect(x - 4, 132, 84, 12); if (ok) { rect(x - 4, 140, 84, 3, '#fff'); text('FUEL', x + 38, 142, 10, '#fff'); }
    else { c.fillStyle = '#c9a55c'; c.beginPath(); c.moveTo(x + 50, 132); c.lineTo(x + 66, 144); c.lineTo(x + 80, 132); c.fill(); }
    rect(x + 4, 144, 4, 72, ok ? '#ddd' : '#6b625a'); rect(x + 36, 144, 4, 72, ok ? '#ddd' : '#6b625a');
    if (ok) { rect(x + 12, 188, 10, 28, '#d33a2c'); rect(x + 24, 188, 10, 28, '#d33a2c'); rect(x + 14, 192, 6, 6, '#fff'); rect(x + 26, 192, 6, 6, '#fff'); } else { rect(x + 14, 208, 6, 8, '#5a5048'); rect(x + 26, 210, 6, 6, '#5a5048'); } }
  // 2 garage
  { const x = 322, y = 148, w = 84, h = 68, ok = done(2);
    rect(x, y, w, h, ok ? '#7c8d9e' : '#7d7368'); rect(x - 3, y - 6, w + 6, 8, ok ? '#4b5a68' : '#5f574f');
    rect(x + 10, y + 18, 50, 50, ok ? '#cfd4d9' : '#7a5a40'); c.strokeStyle = ok ? '#9aa2aa' : '#5e432e'; c.lineWidth = 2; for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(x + 10, y + 18 + i * 8); c.lineTo(x + 60, y + 18 + i * 8); c.stroke(); }
    win(x + 66, y + 22, 12, 16, ok); if (ok) text('GARAGE', x + w / 2, y + 12, 10, '#fff'); else { c.fillStyle = '#4a4038'; c.beginPath(); c.arc(x + 30, y + 40, 7, 0, 7); c.fill(); } }
  // 3 school
  { const x = 414, y = 132, w = 102, h = 84, ok = done(3);
    rect(x, y, w, h, ok ? '#b5543c' : '#7f5b4f'); rect(x - 3, y - 5, w + 6, 7, ok ? '#f2efe6' : '#6b625a');
    c.fillStyle = ok ? '#b5543c' : '#7f5b4f'; c.beginPath(); c.moveTo(x + 36, y - 4); c.lineTo(x + 51, y - 26); c.lineTo(x + 66, y - 4); c.fill();
    c.fillStyle = ok ? '#ffd23f' : '#5a5048'; c.beginPath(); c.arc(x + 51, y - 12, 4, 0, 7); c.fill();
    for (let i = 0; i < 4; i++) win(x + 8 + i * 24, y + 12, 16, 18, ok); for (let i = 0; i < 4; i++) if (i !== 1 && i !== 2) win(x + 8 + i * 24, y + 44, 16, 18, ok);
    rect(x + 40, y + 50, 22, 34, ok ? '#5b3a24' : '#4a4038'); if (ok) { text('SCHOOL', x + w / 2, y + 44, 9, '#fff'); rect(x + w + 8, y - 20, 2, 104, '#ccc'); rect(x + w + 10, y - 20, 18, 11, '#d33a2c'); rect(x + w + 10, y - 20, 7, 6, '#2f4fa8'); } }
  // 4 park
  { const x = 548, ok = done(4);
    c.fillStyle = ok ? '#6fb24a' : '#a88a52'; c.beginPath(); c.ellipse(x + 44, 214, 52, 10, 0, 0, 7); c.fill();
    if (ok) {
      for (const [tx, r] of [[x + 14, 18], [x + 74, 22]]) { rect(tx - 3, 180, 6, 34, '#6b4a2b'); c.fillStyle = '#3f9a45'; c.beginPath(); c.arc(tx, 172, r, 0, 7); c.fill(); c.fillStyle = '#58b85a'; c.beginPath(); c.arc(tx - r / 3, 166, r / 2, 0, 7); c.fill(); }
      c.strokeStyle = '#d33a2c'; c.lineWidth = 3; c.beginPath(); c.moveTo(x + 30, 214); c.lineTo(x + 38, 186); c.lineTo(x + 54, 186); c.lineTo(x + 62, 214); c.stroke();
      c.strokeStyle = '#555'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 42, 186); c.lineTo(x + 42, 204); c.moveTo(x + 50, 186); c.lineTo(x + 50, 204); c.stroke(); rect(x + 40, 204, 12, 3, '#2f4fa8');
    } else {
      c.strokeStyle = '#5e4630'; c.lineWidth = 3; c.beginPath(); c.moveTo(x + 40, 214); c.lineTo(x + 40, 170); c.moveTo(x + 40, 186); c.lineTo(x + 26, 172); c.moveTo(x + 40, 180); c.lineTo(x + 54, 168); c.stroke();
      c.strokeStyle = '#7a6040'; c.lineWidth = 2; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(x + i * 18, 214); c.lineTo(x + i * 18 + (i % 2 ? 6 : 0), 198); c.stroke(); }
      c.strokeStyle = '#9b7a45'; c.lineWidth = 1.5; c.beginPath(); c.arc(x + 76, 208, 6, 0, 7); c.stroke();
    } }
  // road and the Halfway Freight sign
  rect(0, 226, W, 74, '#3b3b3e'); rect(0, 224, W, 4, '#9a9488'); for (let x = 10; x < W; x += 46) rect(x, 262, 26, 4, '#f2c230');
  rect(16, 232, 4, 26, '#6b4a2b'); rect(116, 232, 4, 26, '#6b4a2b'); rect(10, 216, 116, 22, '#f2ead8'); text('HALFWAY FREIGHT', 68, 232, 12, '#b22a22', 900);
  rect(560, 236, 2, 30, '#ccc'); rect(530, 236, 62, 22, '#1d6b3a'); c.strokeStyle = '#fff'; c.lineWidth = 1; c.strokeRect(532, 238, 58, 18);
  text('HALFWAY', 561, 246, 8, '#fff'); text(`POP. ${townPop()}`, 561, 255, 7, '#fff', 700);
  // the building that was just finished sparkles
  const SP = [174, 270, 364, 465, 592];
  if (fresh >= 0 && fresh < SP.length) { c.fillStyle = '#fff6a0'; for (const [dx, dy, r] of [[-44, -70, 5], [40, -84, 4], [-20, -100, 3], [46, -40, 4], [-50, -24, 3]]) { const px = SP[fresh] + dx, py = 214 + dy; c.beginPath(); for (let k = 0; k < 8; k++) { const t = k / 8 * Math.PI * 2, rr = k % 2 ? r * 0.4 : r * 1.6; c.lineTo(px + Math.cos(t) * rr, py + Math.sin(t) * rr); } c.fill(); } }
}

// ------------------------------------------------------------------ trucks, road cam, photos, parked shots & the bunk
// Truck models (TRUCKS in rig.ts) change mpg, wear, breakdowns and tank size. The road cam, lookout photos, the shots of the
// rig pulling in (payday dock, truck stops, a new truck) and the bunk while you sleep in the cab are drawn by scenes.ts.
const rigUp = () => setRigUpgrades({ ...S.truck.up, model: S.truck.model });
const tradeIn = (m) => m.id === 'classic' ? 2500 : Math.round(m.price * 0.5);
function setModel(id) { S.truck.model = id; S.truck.cond = 100; S.truck.tires = 100; S.truck.fuel = Math.min(S.truck.fuel, tankMax()); rigUp(); }
function truckStats(m) {
  return [m.mpg > 1 ? `⛽ +${Math.round((m.mpg - 1) * 100)}% mpg` : '⛽ Stock mpg', m.wear < 1 ? `🔧 Wears ${Math.round((1 - m.wear) * 100)}% slower` : '🔧 Stock wear',
    m.brk < 1 ? `💥 ${Math.round((1 - m.brk) * 100)}% fewer breakdowns` : '', m.haul >= 2 ? '🚜 Hauls new cars and heavy equipment' : m.haul >= 1 ? '🚗 Hauls new cars' : '', `🛢️ ${Math.round((S.truck.up.tanks ? 230 : 150) * m.tank)} gal tank`].filter(Boolean);
}
function paintTrucks() {
  const go = () => { for (const cvs of document.querySelectorAll('#modal canvas.tpic')) { const w = cvs.clientWidth, h = cvs.clientHeight; if (!w) continue; const d = Math.min(2, devicePixelRatio || 1); cvs.width = Math.round(w * d); cvs.height = Math.round(h * d); const c = cvs.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); rigUp();
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5b6470'); g.addColorStop(0.78, '#8d96a0'); g.addColorStop(0.78, '#4a4d52'); g.addColorStop(1, '#3a3d42'); c.fillStyle = g; c.fillRect(0, 0, w, h);
    const k = Math.min(w * 0.9 / 1300, h * 0.95 / 560); drawRigAt(c, S.look, w - 1290 * k - w * 0.03, h * 0.9, k, { model: cvs.dataset.m, small: k < 0.45 }); } };
  go(); for (const ms of [300, 900, 2000, 4000, 7000]) setTimeout(go, ms);
}
function openDealer(back) {
  const cur = model(), shop = isShop(S.loc), ord = parts().find(p => p.truck), trade = tradeIn(cur);
  const card = (m) => {
    const mine = m.id === cur.id, cost = Math.max(0, m.price - trade), up = m.price > cur.price;
    const buy = mine || !up ? '' : ord ? (ord.truck === m.id ? `<div class="tip">📦 On order · pick it up in ${HUB[ord.at].name} (${partWhen(ord)})</div>` : '')
      : `<div class="trow"><span>${money(m.price)}<small>− ${money(trade)} trade-in = <b>${money(cost)}</b></small></span><button class="${S.money >= cost ? 'primary' : ''}" data-a="b:${m.id}" ${S.money < cost ? 'disabled' : ''}>${S.money < cost ? `Need ${money(cost - S.money)} more` : shop ? 'Buy it' : 'Order it'}</button></div>`;
    return `<div class="truck ${mine ? 'mine' : ''}"><canvas class="tpic" data-m="${m.id}"></canvas><div class="tt"><b>${m.name}</b>${mine ? '<span class="tag">✔ You drive this</span>' : !up ? '<span class="tag dim">Older than yours</span>' : ''}</div><div class="sub">${m.desc}</div><div class="tst">${truckStats(m).map(x => `<span>${x}</span>`).join('')}</div>${buy}</div>`;
  };
  openModal(`<div class="evi">🚛</div><h2>Truck dealer</h2><p class="sub">Trade in your ${cur.name} for ${money(trade)}. Your paint, decals and add-ons move to the new truck, and it rolls out with new tires and a full overhaul.${shop ? '' : ' You are not at a Big Rig service center, so you order it here and pick it up at one from tomorrow.'}</p>${TRUCKS.map(card).join('')}<div class="btns"><button data-a="x">Back</button></div>`, {
    x: () => { closeModal(); back?.(); },
    ...Object.fromEntries(TRUCKS.map(m => [`b:${m.id}`, () => buyTruck(m, back)])),
  });
  paintTrucks();
}
function buyTruck(m, back) {
  const cost = Math.max(0, m.price - tradeIn(model()));
  if (S.money < cost || parts().some(p => p.truck)) return;
  const got = () => { setModel(m.id); track('truck_bought', { truck: m.id, price: m.price }); sfx('fanfare'); save(); newTruck(m, back); checkMissions(); };
  if (!isShop(S.loc)) return orderModal(`Order: 🚛 ${m.name}`, cost, (r) => {
    if (S.money < cost) return; S.money -= cost;
    if (r.now) got(); else { parts().push({ truck: m.id, at: r.at, ready: tomorrowYmd() }); sfx('cash'); save(); toast(`📦 Your ${m.name} is ordered. Pick it up in ${HUB[r.at].name} from tomorrow.`); back?.(); }
  }, () => openDealer(back));
  openModal(`<h2>🚛 Buy the ${m.name}?</h2><p>${money(m.price)} minus ${money(tradeIn(model()))} for your ${model().name} = <b>${money(cost)}</b>.</p><div class="btns"><button data-a="no">Not yet</button><button class="primary" data-a="yes">Buy it</button></div>`,
    { no: () => openDealer(back), yes: () => { S.money -= cost; got(); } });
}
function newTruck(m, back) {
  openModal(`<canvas class="shot" data-k="dock"></canvas><h2>🚛 Your new ${m.name}!</h2><div class="tst">${truckStats(m).map(x => `<span>${x}</span>`).join('')}</div><p class="sub">Fresh tires, full overhaul, and your paint job came along.</p><div class="btns"><button class="primary" data-a="ok">Let's roll</button></div>`,
    { ok: () => { closeModal(); back?.(); } });
  runShots();
}
// the rig pulling into the picture on payday, at truck stops and with a new truck
function runShots() {
  for (const cvs of document.querySelectorAll('#modal canvas.shot:not([data-run])')) {
    cvs.dataset.run = 1; const t0 = performance.now(), k = cvs.dataset.k;
    const step = (t) => {
      if (!cvs.isConnected) return;
      const w = cvs.clientWidth, h = cvs.clientHeight; if (!w) return void requestAnimationFrame(step);
      const d = Math.min(2, devicePixelRatio || 1); if (cvs.width !== Math.round(w * d)) { cvs.width = Math.round(w * d); cvs.height = Math.round(h * d); }
      const c = cvs.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); rigUp();
      const p = G.sim ? 1 : Math.min(1, (t - t0) / 1700);
      drawParked(c, w, h, { scene: k, p, night: nightAmt(S.hour), look: S.look, model: S.truck.model, share: k === 'truckstop' ? 0.6 : 0.7 });
      if (t - t0 < 4500) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
// sleeping in the cab: the bunk, a blanket lump breathing, the clock running through the night
function sleepScene(h0, h1, then) {
  let done = false; const fin = () => { if (done) return; done = true; closeModal(); then?.(); };
  openModal(`<canvas class="bunk"></canvas><div class="bunkt"><b id="bclk">${clock(h0)}</b><small>Sleeping in the cab${S.truck.up.sleeper ? ' · deluxe sleeper' : ''}</small></div><div class="btns"><button class="primary" data-a="ok">Wake up</button></div>`, { ok: fin });
  const cvs = document.querySelector('#modal canvas.bunk'), t0 = performance.now(), D = 4500;
  const step = (t) => {
    if (done || !cvs?.isConnected) return;
    const w = cvs.clientWidth, h = cvs.clientHeight, d = Math.min(2, devicePixelRatio || 1);
    if (w && cvs.width !== Math.round(w * d)) { cvs.width = Math.round(w * d); cvs.height = Math.round(h * d); }
    const k = Math.min(1, (t - t0) / D), c = cvs.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    drawBunk(c, w, h, { t: (t - t0) / 1000, k });
    const el = $('bclk'); if (el) el.textContent = k < 1 ? clock(h0 + (h1 - h0) * k) : `${clock(h1)} · rise and shine ☀️`;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// ---- lookout photos: your rig at the pull-off with the view, kept in the album (redrawn from what's saved)
const photos = () => (S.photos || (S.photos = []));
function paintPhoto(cvs, ph) {
  const go = () => {
    if (!cvs?.isConnected) return; const w = cvs.clientWidth, h = cvs.clientHeight; if (!w) return;
    const d = Math.min(2, devicePixelRatio || 1); cvs.width = Math.round(w * d); cvs.height = Math.round(h * d);
    const c = cvs.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    setRigUpgrades({ ...S.truck.up, trailer: ph.long ? 1 : 0, model: ph.model });
    drawPhoto(c, w, h, { scene: ph.sc, look: ph.look, model: ph.model, night: ph.nt, pan: ph.pan }); rigUp();
  };
  go(); for (const ms of [250, 800, 2000, 4000]) setTimeout(go, ms);
}
function snapPhoto(lo) {
  const sc = regionOf(LOOKOUTS_ST[lo.id], lo.ll?.[0], lo.ll?.[1]), had = photos().some(p => p.id === lo.id);
  const ph = { id: lo.id, n: lo.name, at: Math.round(S.hour), sc, nt: +nightAmt(S.hour).toFixed(2), look: { ...S.look }, model: S.truck.model || 'classic', pan: Math.round(Math.random() * 500), long: S.truck.up.trailer ? 1 : 0 };
  openModal(`<div class="polaroid"><canvas class="photo"></canvas><div class="cap">${lo.name}<small>${when(S.hour)}</small></div></div><p class="sub" style="text-align:center">${lo.blurb}</p><div class="btns"><button data-a="no">Skip</button><button class="primary" data-a="keep">📷 ${had ? 'Replace the old photo' : 'Keep it in the album'}</button></div>`, {
    no: () => closeModal(),
    keep: () => { S.photos = [...photos().filter(p => p.id !== lo.id), ph]; save(); sfx('cash'); closeModal(); toast(`📷 Saved to your photo album (${photos().length})`); },
  });
  paintPhoto(document.querySelector('#modal canvas.photo'), ph);
}
function openAlbum(back) {
  const list = [...photos()].sort((a, b) => b.at - a.at);
  openModal(`<div class="evi">📷</div><h2>Photo album</h2><p class="sub" style="text-align:center">${list.length ? `${list.length} photo${list.length > 1 ? 's' : ''} of your rig at lookouts. Tap one to see it big.` : 'Pull over at a scenic lookout (blue camera dots on the map) to take a photo of your rig with the view.'}</p>
    <div class="album">${list.map((p, i) => `<button class="aph" data-a="p:${i}"><canvas class="photo"></canvas><span>${p.n}<small>Day ${dayOf(p.at)}</small></span></button>`).join('')}</div>
    <div class="btns"><button class="primary" data-a="x">Close</button></div>`, {
    x: () => { closeModal(); back?.(); },
    ...Object.fromEntries(list.map((p, i) => [`p:${i}`, () => {
      openModal(`<div class="polaroid"><canvas class="photo"></canvas><div class="cap">${p.n}<small>${when(p.at)}</small></div></div><div class="btns"><button class="primary" data-a="b">← Album</button></div>`, { b: () => openAlbum(back) });
      paintPhoto(document.querySelector('#modal canvas.photo'), p);
    }])),
  });
  document.querySelectorAll('#modal .aph canvas').forEach((cv, i) => paintPhoto(cv, list[i]));
}
// ---- road cam: your rig rolling through the kind of country you're in (toggle with the 🎥 button)
const camOn = () => G.scene === 'drive' && !!S.trip && PREFS.cam !== false && !EDIT.active;
function camRect() {
  if (!camOn()) return null;
  const sa = G.safe;
  if (G.portrait) return { x: 0, y: sa.top + hudH(), w: VW, h: Math.round(Math.min(VW * 0.4, VH * 0.24)) };
  const w = Math.round(Math.min(VW * 0.4, 520)); return { x: sa.left + 10, y: sa.top + hudH() + 6, w, h: Math.round(w * 0.42) };
}
const camH = () => camRect()?.h || 0;
function placeCam() {
  const el = $('cam'), r = camRect(); el.classList.toggle('gone', !r); if (!r) return;
  Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  if (el.width !== Math.round(r.w * DPR) || el.height !== Math.round(r.h * DPR)) { el.width = Math.round(r.w * DPR); el.height = Math.round(r.h * DPR); }
}
function camScene(T) {
  const i = posAt(T.path, T.mile).i, A = T.path[i - 1] || T.path[0], B = T.path[i] || A;
  if ((A.hub && !HUB[A.hub].tiny && T.mile - A.mile < 10) || (B.hub && !HUB[B.hub].tiny && B.mile - T.mile < 10)) return 'city';
  const p = T.mile - A.mile < B.mile - T.mile ? A : B;
  return regionOf(p.st, p.ll?.[0], p.ll?.[1]);
}
function drawCam(dt) {
  const el = $('cam'), r = camRect();
  if (!r) { if (!el.classList.contains('gone')) placeCam(); return; }
  if (el.classList.contains('gone') || el.style.top !== r.y + 'px' || el.style.width !== r.w + 'px' || el.style.height !== r.h + 'px') placeCam();
  const T = S.trip, moving = !G.paused && !G.modal;
  G.camT = (G.camT || 0) + dt; if (moving) G.camD = (G.camD || 0) + dt * r.w * 0.8 * (T.mph || 65) / 65;
  const sc = camScene(T);
  if (sc !== G.camSc) {
    // going back to the scene that is still fading out: reverse the fade from where it is (the easing is symmetric, so no jump)
    if (G.camFade > 0 && sc === G.camPrev) { G.camPrev = G.camSc; G.camFade = 1 - G.camFade; }
    // otherwise fade out whichever picture is showing more right now
    else { if (!(G.camFade > 0.5)) G.camPrev = G.camSc; G.camFade = G.camPrev ? 1 : 0; }
    G.camSc = sc;
  }
  const c = el.getContext('2d'); c.setTransform(DPR, 0, 0, DPR, 0, 0); rigUp();
  const o = { t: G.camT, dist: G.camD, night: nightAmt(S.hour), look: S.look, model: S.truck.model, moving };
  // scenery crossfade over about 4 seconds, eased so it starts and ends gently
  const fk = G.camFade > 0 ? G.camFade * G.camFade * (3 - 2 * G.camFade) : 0;
  drawRoadCam(c, r.w, r.h, { ...o, scene: sc, prev: G.camPrev, fade: fk });
  if (G.camFade > 0) G.camFade = Math.max(0, G.camFade - dt * 0.25);
}

// ---- walkthrough on the 5th truck stop: missions, magnets, lookouts and pie
function misTour(then, town) {
  S.coach = S.coach || {}; S.coach.mis = 1; save();
  const here = town ? magStates(town.st, town.hub).filter(x => !col().mags[x]) : [];
  const pages = [
    `<div class="evi">🏁</div><h2>Missions</h2><p>The <b>Missions</b> board in the ☰ Menu tracks how much of the game you've finished. Each mission pays <b>${MISSION_STARS} ⭐ Road Stars</b>:</p>
     <div class="mlist">${MISSIONS.map(m => `<span>${m.icon} <b>${m.name}</b>: ${m.desc.toLowerCase()}</span>`).join('')}</div>`,
    `<div class="evi">🧲</div><h2>Souvenir magnets</h2><p>Every truck stop and city sells a magnet for its state (${money(MAGNET_PRICE)}). Stick all 50 on the steel <b>magnet board</b> in your cab.</p>
     <p>No road goes to Alaska or Hawaii: look for those in port cities. Seattle and Portland ship to Alaska; Los Angeles, San Francisco and San Diego ship to Hawaii.</p>
     ${here.length ? `<div class="tip">🧲 This stop sells the <b>${STATE_NAMES[here[0]]}</b> magnet. It's at the top of the stop screen.</div>` : ''}`,
    `<div class="evi">📸</div><h2>Lookouts and pie</h2><p><b>Named lookouts</b> pop up along the highways (blue camera dots on the map). Pull over at ${LOOKOUT_GOAL} of them.</p>
     <p>🥧 Diners offer <b>1 to 3 kinds of pie</b> and tell you which ones you've tried. Taste ${PIE_GOAL} different kinds. Some only show up in their home states, like key lime in Florida.</p>`,
  ];
  const show = (i) => openModal(`${pages[i]}<div class="dots">${pages.map((_, j) => `<i class="${j === i ? 'on' : ''}"></i>`).join('')}</div>
    <div class="btns">${i < pages.length - 1 ? `<button class="primary" data-a="next">Next</button>` : `<button data-a="mis">See my missions</button><button class="primary" data-a="done">Back to my stop</button>`}</div>`, {
    next: () => show(i + 1), done: () => { closeModal(); then(); }, mis: () => { closeModal(); openMissions(then); },
  });
  show(0);
}

function openMenu() {
  const wasPaused = G.paused; G.paused = true;
  const close = () => { closeModal(); G.paused = wasPaused; updatePad(); };
  openModal(`<h2>☰ Menu</h2>
    ${S.trip ? `<div class="lbl">Cruise speed</div><div class="seg">${[55, 65, 75].map(m => `<button class="${S.trip.mph === m ? 'on' : ''}" data-a="s${m}"><b>${m}</b><small>${SPEEDS[m].mpg.toFixed(1)} mpg</small></button>`).join('')}</div>` : ''}
    <div class="stats2">Drops: <b>${S.stats.drops}</b> · Pallets: <b>${S.stats.pallets}</b> · Early: <b>${S.stats.early}</b> · Late: <b>${S.stats.late}</b> · Gigs: <b>${S.quests.done || 0}</b><br> · Miles: <b>${Math.round(S.stats.miles).toLocaleString()}</b> · Earned: <b>${money(S.stats.earned)}</b></div>
    ${S.lg ? `<div class="stats2">🏆 ${DIVS[S.lg.div].name} · Week ${S.lg.wk}: <b>#${myRank()}</b> · Trophies: <b>${S.lg.trophies}</b> · Reputation: <b>${Math.round(S.lg.rep)}%</b></div>` : ''}
    ${S.trip ? '<div class="btns"><button data-a="reroute">🗺️ Change route</button></div>' : ''}
    <h3>Settings</h3>
    <div class="lbl">Pace</div><div class="seg">${Object.entries(PACES).map(([k, p]) => `<button class="${pace() === p ? 'on' : ''}" data-a="p:${k}"><b>${p.icon} ${p.name}</b></button>`).join('')}</div>
    <div class="sub">${pace().desc}</div>
    <div class="btns col">
      ${unl('mags') ? `<button data-a="missions">🏁 Missions · ${completion()}% done</button>` : ''}
      ${S.lg ? '<button data-a="board">🏆 Weekly board</button>' : ''}
      <button data-a="mute">${PREFS.mute ? '🔇 Sound off' : '🔊 Sound on'}</button>
      ${volRow('sfx', '🔔 Sound effects')}${volRow('music', '🎵 Music')}
      <button data-a="edit">✋ Edit controls</button>
      <button data-a="reset">↺ Reset controls</button>
      <button data-a="title">🏠 Title screen</button>
      <button class="primary" data-a="close">Resume</button>
    </div>
    <div class="credit">Map relief from Terrain Tiles (Mapzen / AWS Open Data: USGS, SRTM and others)</div>`, {
    close, s55: () => { S.trip.mph = 55; close(); toast('Cruise set to 55 mph'); }, s65: () => { S.trip.mph = 65; close(); toast('Cruise set to 65 mph'); }, s75: () => { S.trip.mph = 75; close(); toast('Cruise set to 75 mph'); },
    reroute: () => { closeModal(); G.paused = wasPaused; openReroute(); },
    mute: () => { PREFS.mute = !PREFS.mute; savePrefs(); applyVolumes(); G.paused = wasPaused; openMenu(); },
    ...Object.fromEntries(Object.keys(PACES).map(k => [`p:${k}`, () => { S.pace = k; save(); G.paused = wasPaused; openMenu(); toast(`${PACES[k].icon} Pace: ${PACES[k].name}`); }])),
    board: () => { closeModal(); openLeague(() => { G.paused = wasPaused; updatePad(); }); },
    missions: () => { closeModal(); openMissions(() => { G.paused = wasPaused; updatePad(); }); },
    edit: () => { closeModal(); G.paused = wasPaused; enterEdit(); },
    reset: () => { delete PREFS.layouts[ctlKey()]; savePrefs(); applyCtls(); toast('Controls reset'); },
    title: () => { closeModal(); G.paused = wasPaused; save(); setScene('title'); },
  });
  wireVol();
}
// Settings sliders for sound effects and music (0-100%), saved in PREFS like the rest
const volRow = (k, name) => `<label class="vol${PREFS.mute ? ' muted' : ''}"><span>${name}</span><input type="range" min="0" max="100" step="5" value="${Math.round((PREFS[k] ?? 0) * 100)}" data-vol="${k}"><b>${Math.round((PREFS[k] ?? 0) * 100)}%</b></label>`;
function wireVol() {
  document.querySelectorAll('#modal input[data-vol]').forEach(inp => {
    const k = inp.dataset.vol, out = inp.parentElement.querySelector('b');
    inp.addEventListener('input', () => { unlockAudio(); PREFS[k] = Number(inp.value) / 100; out.textContent = inp.value + '%'; applyVolumes(); });
    inp.addEventListener('change', () => { savePrefs(); if (k === 'sfx') sfx('cash'); });
  });
}

// ------------------------------------------------------------------ CUSTOM CONTROLS
// Menu > Edit controls: tap a control, drag to move, pinch or slider to resize, opacity slider,
// Reset / Cancel / Done. Saved per screen shape (portrait / landscape) as fractions of the screen,
// in RUN appStorage under its own key (separate from progress).
const CTL_IDS = ['b-menu', 'b-pause', 'b-speed', 'b-stop', 'b-route', 'b-center', 'b-zin', 'b-zout', 'b-map', 'b-cam'];
const CTL_NAMES = { 'b-menu': 'Menu', 'b-pause': 'Pause', 'b-speed': 'Time speed', 'b-stop': 'Stop at next town', 'b-route': 'Change route', 'b-center': 'Follow truck', 'b-zin': 'Zoom in', 'b-zout': 'Zoom out', 'b-map': 'Map: names and road signs', 'b-cam': 'Road cam' };
const SIZE_MIN = 0.6, SIZE_MAX = 1.8, ALPHA_MIN = 0.2, SIGN_MIN = 0.7, SIGN_MAX = 2.2;
const DEF = {}, GEO = {};
const EDIT = { active: false, over: {}, sel: null, drag: null, pinch: null, pts: new Map(), low: false };
const ctlKey = () => (G.portrait ? 'portrait' : 'landscape');
function def(id, x, y, w, h) { DEF[id] = { x, y, w, h }; }
function curLayout() { return EDIT.active ? EDIT.over : (PREFS.layouts[ctlKey()] || {}); }
function place(el, x, y, w, h) { Object.assign(el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' }); }
function applyCtl(id) {
  const d = DEF[id]; if (!d) return;
  const o = curLayout()[id] || {};
  const s = o.s ?? 1, w = d.w * s, h = d.h * s;
  const cx = clamp(o.x != null ? o.x * VW : d.x + d.w / 2, w / 2, VW - w / 2);
  const cy = clamp(o.y != null ? o.y * VH : d.y + d.h / 2, h / 2, VH - h / 2);
  const el = $(id);
  place(el, cx - w / 2, cy - h / 2, w, h);
  el.style.opacity = String(o.a ?? 1);
  el.style.fontSize = (id === 'b-stop' || id === 'b-route' ? clamp(h * 0.22, 10, 16) : id === 'b-menu' ? clamp(h * 0.36, 10, 16) : id === 'b-map' ? clamp(h * 0.2, 9, 13) : clamp(Math.min(w, h) * 0.32, 12, 22)) + 'px';
  GEO[id] = { x: cx, y: cy, w, h };
  el.classList.toggle('lbl-up', cy > VH * 0.6);
}
function applyCtls() { for (const id of CTL_IDS) applyCtl(id); for (const id of CTL_IDS) $(id).classList.toggle('sel', EDIT.active && EDIT.sel === id); }
function savePrefs() { try { RundotGameAPI.appStorage.setItem(PREFS_KEY, JSON.stringify(PREFS)).catch(() => {}); } catch (_) {} }
async function loadPrefs() {
  try {
    const s = await Promise.race([RundotGameAPI.appStorage.getItem(PREFS_KEY), new Promise(r => setTimeout(() => r(null), 4000))]);
    if (!s) return;
    const d = JSON.parse(s), out = { layouts: {}, mute: !!d.mute, sign: Number.isFinite(d.sign) ? clamp(d.sign, SIGN_MIN, SIGN_MAX) : 1, noNames: !!d.noNames, noSigns: !!d.noSigns, sfx: Number.isFinite(d.sfx) ? clamp(d.sfx, 0, 1) : 0.8, music: Number.isFinite(d.music) ? clamp(d.music, 0, 1) : 0.5, shut: !!d.shut, cam: d.cam !== false };
    for (const key of ['portrait', 'landscape']) {
      const lay = d.layouts?.[key]; if (!lay) continue;
      const clean = {};
      for (const id of CTL_IDS) {
        const p = lay[id]; if (!p) continue; const c = {};
        if (Number.isFinite(p.x) && Number.isFinite(p.y)) { c.x = clamp(p.x, 0, 1); c.y = clamp(p.y, 0, 1); }
        if (Number.isFinite(p.s)) c.s = clamp(p.s, SIZE_MIN, SIZE_MAX);
        if (Number.isFinite(p.a)) c.a = clamp(p.a, ALPHA_MIN, 1);
        if (Object.keys(c).length) clean[id] = c;
      }
      if (Object.keys(clean).length) out.layouts[key] = clean;
    }
    PREFS = out; applyVolumes();
  } catch (_) {}
}
function enterEdit() {
  EDIT.active = true; EDIT.sel = null; EDIT.drag = null; EDIT.pinch = null; EDIT.pts.clear();
  EDIT.over = JSON.parse(JSON.stringify(PREFS.layouts[ctlKey()] || {})); EDIT.sign0 = signK();
  $('pad').classList.add('edit'); $('pad').classList.remove('gone');
  for (const id of CTL_IDS) $(id).classList.remove('gone');
  buildEditBar(); applyCtls(); updateEditBar();
}
function exitEdit(saveIt) {
  if (!EDIT.active) return;
  if (saveIt) { if (Object.keys(EDIT.over).length) PREFS.layouts[ctlKey()] = EDIT.over; else delete PREFS.layouts[ctlKey()]; savePrefs(); }
  else PREFS.sign = EDIT.sign0;
  EDIT.active = false; EDIT.sel = null;
  $('pad').classList.remove('edit'); $('ctl-edit')?.remove();
  applyCtls(); updatePad(); sfx('tap');
}
function buildEditBar() {
  $('ctl-edit')?.remove();
  const el = document.createElement('div'); el.id = 'ctl-edit';
  el.innerHTML = `<div class="he-head"><b>EDIT CONTROLS</b><span class="he-sel"></span><button class="he-flip" title="Move this panel">⇅</button></div>
    <label><span>Size</span><input class="he-s" type="range" min="${SIZE_MIN * 100}" max="${SIZE_MAX * 100}" step="5" value="100" disabled><b class="he-pct">100%</b></label>
    <label><span>Opacity</span><input class="he-a" type="range" min="${ALPHA_MIN * 100}" max="100" step="5" value="100" disabled><b class="he-apct">100%</b></label>
    <label class="he-signrow"><span>Road signs</span><input class="he-sign" type="range" min="${SIGN_MIN * 100}" max="${SIGN_MAX * 100}" step="10" value="${Math.round(signK() * 100)}"><b class="he-signpct">${Math.round(signK() * 100)}%</b></label>
    <div class="he-btns"><button class="he-reset">RESET</button><button class="he-cancel">CANCEL</button><button class="he-done">DONE</button></div>
    <div class="he-hint">Tap a control, then drag it to move it. Pinch it or use the slider to resize. Road signs changes the size of highway signs and town names on the map. Saved for this screen shape (${ctlKey()}).</div>`;
  for (const t of ['pointerdown', 'pointermove', 'pointerup', 'touchstart']) el.addEventListener(t, e => e.stopPropagation());
  const sz = el.querySelector('.he-s'), al = el.querySelector('.he-a');
  sz.addEventListener('input', () => { if (EDIT.sel) setOver(EDIT.sel, { s: Number(sz.value) / 100 }); });
  al.addEventListener('input', () => { if (EDIT.sel) { const a = Number(al.value) / 100; setOver(EDIT.sel, { a: a >= 1 ? undefined : a }); } });
  const sg = el.querySelector('.he-sign');
  sg.addEventListener('input', () => { PREFS.sign = Number(sg.value) / 100; el.querySelector('.he-signpct').textContent = sg.value + '%'; });
  el.querySelector('.he-reset').onclick = () => { EDIT.over = {}; EDIT.sel = null; PREFS.sign = 1; sg.value = '100'; el.querySelector('.he-signpct').textContent = '100%'; applyCtls(); updateEditBar(); sfx('tap'); };
  el.querySelector('.he-cancel').onclick = () => exitEdit(false);
  el.querySelector('.he-done').onclick = () => exitEdit(true);
  el.querySelector('.he-flip').onclick = () => { EDIT.low = !EDIT.low; placeEditBar(); };
  $('app').append(el); placeEditBar();
}
function placeEditBar() {
  const el = $('ctl-edit'); if (!el) return;
  const bw = Math.min(440, VW * 0.92);
  Object.assign(el.style, { left: (VW - bw) / 2 + 'px', width: bw + 'px', top: (EDIT.low ? VH * 0.45 : VH * 0.12) + 'px' });
}
function updateEditBar() {
  const el = $('ctl-edit'); if (!el) return;
  const sel = EDIT.sel, o = sel ? (EDIT.over[sel] || {}) : {}, s = o.s ?? 1, a = o.a ?? 1;
  el.querySelector('.he-sel').textContent = sel ? ' · ' + CTL_NAMES[sel] : ' · tap a control';
  const sz = el.querySelector('.he-s'), al = el.querySelector('.he-a');
  sz.disabled = al.disabled = !sel;
  sz.value = String(Math.round(s * 100)); el.querySelector('.he-pct').textContent = Math.round(s * 100) + '%';
  al.value = String(Math.round(a * 100)); el.querySelector('.he-apct').textContent = Math.round(a * 100) + '%';
}
function setOver(id, patch) {
  const o = { ...EDIT.over[id], ...patch };
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  if (o.s != null) o.s = clamp(o.s, SIZE_MIN, SIZE_MAX);
  if (Object.keys(o).length) EDIT.over[id] = o; else delete EDIT.over[id];
  applyCtls(); updateEditBar();
}
function setupEditGestures() {
  const pad = $('pad');
  const local = e => { const r = $('app').getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hitCtl = p => {
    let best = null, area = Infinity;
    for (const id of CTL_IDS) { const g = GEO[id]; if (!g) continue; if (Math.abs(p.x - g.x) <= g.w / 2 + 8 && Math.abs(p.y - g.y) <= g.h / 2 + 8 && g.w * g.h < area) { best = id; area = g.w * g.h; } }
    return best;
  };
  // capture phase: while editing, the buttons never see the touches
  const block = e => { if (EDIT.active) { e.stopPropagation(); e.preventDefault(); } };
  pad.addEventListener('click', block, true);
  pad.addEventListener('pointerdown', e => {
    if (!EDIT.active) return;
    e.stopPropagation(); e.preventDefault();
    const p = local(e); EDIT.pts.set(e.pointerId, p);
    if (EDIT.sel && EDIT.drag && EDIT.pts.size === 2) {
      const a = EDIT.pts.get(EDIT.drag.pid);
      if (a) { EDIT.pinch = { d0: Math.max(20, Math.hypot(p.x - a.x, p.y - a.y)), s0: (EDIT.over[EDIT.sel]?.s ?? 1) }; return; }
    }
    const id = hitCtl(p); EDIT.sel = id;
    if (id) { const g = GEO[id]; EDIT.drag = { pid: e.pointerId, dx: p.x - g.x, dy: p.y - g.y }; try { pad.setPointerCapture(e.pointerId); } catch (_) {} }
    applyCtls(); updateEditBar();
  }, true);
  pad.addEventListener('pointermove', e => {
    if (!EDIT.active || !EDIT.pts.has(e.pointerId)) return;
    e.stopPropagation();
    const p = local(e); EDIT.pts.set(e.pointerId, p);
    if (!EDIT.sel) return;
    if (EDIT.pinch && EDIT.pts.size >= 2) {
      const [a, b] = [...EDIT.pts.values()];
      setOver(EDIT.sel, { s: EDIT.pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y) / EDIT.pinch.d0 });
    } else if (EDIT.drag && EDIT.drag.pid === e.pointerId) {
      setOver(EDIT.sel, { x: clamp((p.x - EDIT.drag.dx) / VW, 0, 1), y: clamp((p.y - EDIT.drag.dy) / VH, 0, 1) });
    }
  }, true);
  const up = e => {
    if (!EDIT.active) return;
    e.stopPropagation();
    EDIT.pts.delete(e.pointerId);
    if (EDIT.pinch && EDIT.pts.size < 2) EDIT.pinch = null;
    if (EDIT.drag && EDIT.drag.pid === e.pointerId) EDIT.drag = null;
  };
  pad.addEventListener('pointerup', up, true); pad.addEventListener('pointercancel', up, true);
}
function toggleMap(k) {
  PREFS[k] = !PREFS[k]; savePrefs(); updatePad();
  toast(k === 'noNames' ? (PREFS.noNames ? 'City and town names hidden' : 'City and town names shown') : (PREFS.noSigns ? 'Road signs hidden' : 'Road signs shown'));
}
// MAP button: city names and road signs on/off (keys N and H still work)
function openMapOpts() {
  const wasPaused = G.paused; G.paused = true;
  const opt = (k, a, icon, name) => `<button class="opt choice ${PREFS[k] ? '' : 'on'}" data-a="${a}"><span class="oi">${icon}</span><span class="ot">${name}<small>${PREFS[k] ? 'Hidden' : 'Shown'} on the map</small></span><span class="oc">${PREFS[k] ? 'OFF' : 'ON'}</span></button>`;
  const r = () => openModal(`<h2>🗺️ Map</h2><div class="opts">${opt('noNames', 'n', '🏙️', 'City and town names')}${opt('noSigns', 's', '🛡️', 'Road signs')}</div>
    <div class="sub">Change how big signs and names are in Menu › Edit controls.</div>
    <div class="btns"><button class="primary" data-a="ok">Done</button></div>`, {
    n: () => { toggleMap('noNames'); r(); }, s: () => { toggleMap('noSigns'); r(); }, ok: () => { closeModal(); G.paused = wasPaused; updatePad(); },
  });
  r();
}
function setupButtons() {
  for (const id of CTL_IDS) $(id).dataset.name = CTL_NAMES[id];
  const on = (id, f) => $(id).addEventListener('click', e => { e.stopPropagation(); if (EDIT.active) return; unlockAudio(); sfx('tap'); f(); });
  on('b-menu', openMenu);
  on('b-pause', () => { G.paused = !G.paused; updatePad(); });
  on('b-speed', () => { G.warp = WARPS[(WARPS.indexOf(G.warp) + 1) % WARPS.length]; updatePad(); });
  on('b-stop', () => { if (S.trip) { S.trip.stopNext = !S.trip.stopNext; updatePad(); toast(S.trip.stopNext ? `Stopping at ${S.trip.path[S.trip.nextTown]?.name}` : 'Not stopping'); } });
  on('b-route', () => openReroute());
  on('b-center', () => { G.follow = true; updatePad(); });
  on('b-zin', () => zoomAt(1.4));
  on('b-zout', () => zoomAt(1 / 1.4));
  on('b-map', openMapOpts);
  on('b-cam', () => { PREFS.cam = PREFS.cam === false; savePrefs(); placeCam(); placeGauges(); updatePad(); toast(PREFS.cam ? '🎥 Road cam on' : '🎥 Road cam off'); });
  addEventListener('keydown', e => {
    if (EDIT.active) { if (e.key === 'Escape') exitEdit(false); return; }
    if (G.rig) { if (e.key === 'Escape') G.rig.close(); return; }
    if (G.modal) { const b = $('modal').querySelectorAll('[data-a]'); if (e.key === 'Enter' || e.key === ' ') { const p = $('modal').querySelector('.primary') || b[0]; p?.click(); e.preventDefault(); } else if (/^[1-9]$/.test(e.key) && b[+e.key - 1]) b[+e.key - 1].click(); return; }
    if (G.scene !== 'drive') return;
    if (e.key === ' ') { G.paused = !G.paused; updatePad(); e.preventDefault(); }
    else if (/^[1-4]$/.test(e.key)) { G.warp = WARPS[+e.key - 1]; updatePad(); }
    else if (e.key === 's' || e.key === 'S') $('b-stop').click();
    else if (e.key === 'r' || e.key === 'R') openReroute();
    else if (e.key === 'c' || e.key === 'C') { G.follow = true; updatePad(); }
    else if (e.key === 'n' || e.key === 'N') toggleMap('noNames');
    else if (e.key === 'h' || e.key === 'H') toggleMap('noSigns');
    else if (e.key === 'v' || e.key === 'V') $('b-cam').click();
    else if (e.key === '+' || e.key === '=') zoomAt(1.4);
    else if (e.key === '-') zoomAt(1 / 1.4);
    else if (e.key === 'Escape' || e.key === 'm') openMenu();
  });
}
function updatePad() {
  if (EDIT.active) return;
  const drive = G.scene === 'drive';
  const show = (id, v) => $(id).classList.toggle('gone', !v);
  $('pad').classList.toggle('gone', G.scene === 'title');
  show('b-menu', G.scene !== 'title'); show('b-pause', drive); show('b-speed', drive); show('b-stop', drive); show('b-route', drive && !!S.trip);
  show('b-center', drive && !G.follow); show('b-zin', G.scene !== 'title'); show('b-zout', G.scene !== 'title');
  show('b-map', G.scene !== 'title'); show('b-cam', drive && !!S.trip);
  $('b-cam').classList.toggle('on', PREFS.cam !== false);
  $('b-pause').textContent = G.paused ? '▶' : '❚❚';
  $('b-pause').classList.toggle('on', G.paused);
  $('b-speed').textContent = G.warp + '×';
  $('b-stop').classList.toggle('on', !!S.trip?.stopNext);
  $('b-stop').innerHTML = S.trip?.stopNext ? 'STOPPING<br>NEXT TOWN' : 'STOP<br>NEXT TOWN';
}

// ------------------------------------------------------------------ layout
function layout() {
  const app = $('app');
  VW = app.clientWidth; VH = app.clientHeight; DPR = Math.min(2, devicePixelRatio || 1);
  cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR);
  G.portrait = VW / VH < 1.1;
  app.classList.toggle('portrait', G.portrait);
  const sa = G.safe, m = 10;
  const L = sa.left + m, R = VW - sa.right - m, T = sa.top + m, B = VH - sa.bottom - m;
  $('hud').style.top = sa.top + 'px';
  // panels: bottom sheet in portrait, side sheet in landscape
  const p = $('panel');
  if (G.portrait) Object.assign(p.style, { left: '0px', right: '0px', width: 'auto', top: 'auto', bottom: '0px', maxHeight: Math.round(VH * 0.56) + 'px' });
  else Object.assign(p.style, { left: 'auto', right: sa.right + 'px', width: Math.min(420, Math.max(320, VW * 0.38)) + 'px', top: p.classList.contains('shut') ? 'auto' : (G.scene !== 'title' ? sa.top + hudH() : 0) + 'px', bottom: '0px', maxHeight: 'none' });
  // default control spots
  const hb = (G.scene === 'drive' ? hudH() : 0) + sa.top;
  const bs = clamp(Math.min(VW, VH) * 0.14, 46, 64);             // round button size
  const pnl = !p.classList.contains('gone');
  const shut = p.classList.contains('shut'); // a closed drawer sits low in the corner: buttons go to the screen edge, above it
  const panelTop = pnl && (G.portrait || shut) ? VH - p.offsetHeight : VH;
  const panelLeft = pnl && !G.portrait && !shut ? VW - p.offsetWidth : VW;
  const rr = Math.min(R, panelLeft - m);
  def('b-menu', R - 64, sa.top + 6, 64, 30);         // sits in the status bar
  const by = B - bs;
  def('b-pause', L, by, bs, bs);
  def('b-speed', L + bs + 10, by, bs, bs);
  const sw = clamp(VW * 0.3, 110, 170);
  def('b-stop', rr - sw, by, sw, bs);
  const rh = Math.round(bs * 0.72);
  def('b-route', rr - sw, by - rh - 8, sw, rh);
  const zx = rr - bs * 0.8, zb = Math.min(by - rh - 22, panelTop - 10);
  def('b-zout', zx, zb - bs * 0.8, bs * 0.8, bs * 0.8);
  def('b-zin', zx, zb - bs * 1.7, bs * 0.8, bs * 0.8);
  def('b-map', zx, zb - bs * 2.6, bs * 0.8, bs * 0.8);
  def('b-center', zx - bs * 0.9, zb - bs * 0.8, bs * 0.8, bs * 0.8);
  def('b-cam', L, by - bs * 0.8 - 10, bs * 0.8, bs * 0.8);
  applyCtls(); placeEditBar(); placeCam(); placeGauges();
}

// ------------------------------------------------------------------ loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  tick(dt); draw(); drawCam(dt);
  requestAnimationFrame(frame);
}
function tick(dt) {
  G.time += dt;
  if (G.toastT > 0) { G.toastT -= dt; if (G.toastT <= 0) $('toast').classList.add('gone'); }
  if (G.scene === 'drive' && S.trip && !G.paused && !G.modal && !EDIT.active) {
    let dh = dt * HOURS_PER_SEC * G.warp * (S.trip.gentle ? GUIDE_SLOW : 1);
    while (dh > 0 && S.trip && !G.modal) { const s = Math.min(dh, 0.05); simDrive(s); dh -= s; }
    expireGigs();
  }
  if (G.scene === 'drive' && S.trip && G.follow) {
    const pos = posAt(S.trip.path, S.trip.mile).p;
    const ty = pos.y - (hudH() + (G.portrait ? camH() : 0) - (G.portrait ? 60 : 30)) / 2 / G.cam.z;
    const k = Math.min(1, dt * 4);
    G.cam.x += (pos.x - G.cam.x) * k; G.cam.y += (ty - G.cam.y) * k;
  }
  if (G.snap && !G.modal && G.scene === 'drive') { const lo = G.snap; G.snap = null; snapPhoto(lo); }
  storyTick();
  unlockTick();
  leagueTick(dt);
  updateHUD();
  audioTick();
}

// ------------------------------------------------------------------ boot
export async function boot() {
  try { const s = RundotGameAPI.system.getSafeArea(); if (s) G.safe = { top: s.top | 0, right: s.right | 0, bottom: s.bottom | 0, left: s.left | 0 }; } catch (_) {}
  G.touchUI = (matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints || 0) > 0;
  try { RundotGameAPI.lifecycles.onPause(() => { G.hidden = true; save(); audioHidden(true); }); RundotGameAPI.lifecycles.onResume(() => { G.hidden = false; last = performance.now(); audioHidden(document.hidden); claimStars(); }); } catch (_) {}
  addEventListener('resize', () => layout());
  setupMapInput(); setupButtons(); setupEditGestures(); loadScenes(); loadRigArt();
  $('gauges').addEventListener('click', () => { if (EDIT.active || G.modal) return; unlockAudio(); sfx('tap'); openStatus(); });
  $('hud').addEventListener('click', (e) => { if (!e.target.closest('.hs') || EDIT.active || G.modal || G.rig) return; unlockAudio(); sfx('tap'); openStars(); });
  layout(); fitUS();
  await Promise.all([load(), loadPrefs()]);
  layout(); fitUS();
  setScene('title');
  requestAnimationFrame(frame);
  claimStars();
  track('load_time', { ms: Math.round(performance.now()), returning: S.stats.drops ? 1 : 0 });
  let errs = 0;
  const onErr = (msg, src) => { if (errs++ >= 5) return; track('client_error', { msg: String(msg).slice(0, 120), src: String(src || '').split('/').pop().slice(0, 60), scene: G.scene }); };
  addEventListener('error', (e) => onErr(e.message, e.filename ? `${e.filename}:${e.lineno}` : ''));
  addEventListener('unhandledrejection', (e) => onErr('promise: ' + (e.reason?.message || e.reason), ''));
  if (import.meta.env.DEV) {
    window.__game = {
      get S() { return S; }, G, EDIT,
      get audio() { return { state: AC?.state, snd: Object.fromEntries(Object.entries(SND).map(([k, v]) => [k, v ? +v.duration.toFixed(2) : null])), mus: AUD.musName, eng: !!AUD.eng, prefs: { mute: PREFS.mute, sfx: PREFS.sfx, music: PREFS.music } }; }, sfx, unlockAudio, get AC() { return AC; }, SND, openMenu, endTrip,
      step(sec = 1, n = 1) { for (let i = 0; i < n; i++) tick(sec); draw(); drawCam(sec); return { scene: G.scene, mile: S.trip?.mile, hour: S.hour, modal: !!G.modal }; },
      lookPts, storyScene, openLogbook, story, storyGoal, openTown, townNeeds, paintTown, openDealer, openAlbum, snapPhoto, sleepScene, setModel, runShots, model, photos, lookoutEvent, openMissions, openMagnets, pieEvent, misTour, col, buyMagnet, checkMissions, draw, layout, buildPath, boardOf, loadOrder, startTrip, bestChain, standings, weekEnd, openLeague, cap, loadNow, openStop, HUB_TOWN, dayOff, PACES, openRig, dailyReward, openMore, openStatus, openMapOpts, showCity: (...a) => showCity(...a), gigsOf: (h) => gigsOf(h), acceptGig: (g) => acceptGig(g), showGarage: () => showGarage(), setScene: (s) => setScene(s),
    };
    // dev screenshots: #demo=city|plan|drive|stop|more|map (fresh game in Chicago, nothing saved)
    const demo = location.hash.match(/demo=(\w+)/)?.[1];
    if (demo) {
      save = () => {}; closeModal(); S = freshSave(); pickHome('CHI'); ensureLeague(); S.lg.intro = true; S.lg.trial = false; S.coach = { intro: 1, fam: 1, board: 1, meters: 1 }; S.daily = { last: today(), n: 1 };
      setScene('city'); const o = boardOf(S.loc).orders; loadOrder(o[0]); if (demo !== 'city') loadOrder(o[2]); showCity(true);
      if (demo === 'more') openMore();
      if (demo === 'plan') openPlan();
      if (demo === 'drive' || demo === 'stop' || demo === 'map') { startTrip(bestChain(S.loc, [...new Set(S.cargo.map(x => x.to))]), 65); for (let i = 0; i < 40; i++) tick(0.05); S.driver.fatigue = 66; hudKey = ''; updateHUD(); }
      if (demo === 'stop') openStop(S.trip.path[Math.min(S.trip.path.length - 1, S.trip.nextTown + 1)], 'fuel');
      if (demo === 'map') openMapOpts();
    }
  }
}

