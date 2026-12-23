// Snow Shovel Tycoon: boot, input, the main loop, and the story beats (friends, the drift, Yuki, the ending).
import '@series-inc/rundot-game-sdk/api';
import * as RUN from './run.js';
import * as A from './art.js';
import * as E from './econ.js';
import * as G from './game.js';
import * as V from './view.js';
import * as UI from './ui.js';
import { sfx, unlock as unlockAudio, setMuted, suspend as suspendAudio } from './audio.js';

const { PLACE, ITEM, fmt } = E;
const money = n => '$' + fmt(n);
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

// ------------------------------------------------------------------ load
await RUN.syncTime();
const saved = await RUN.loadSave();
G.S.s = G.adopt(saved);
const s = () => G.S.s;
setMuted(s().muted);
UI.initIcons(); UI.setMuteIcon(s().muted);
V.setToast((m) => UI.toast(m));
V.resize();
window.addEventListener('resize', () => { V.resize(); });

function persist(now = false) { s().lastSeen = RUN.now(); RUN.save(s(), now); }
setInterval(() => persist(), 8000);

// ------------------------------------------------------------------ time away
function awayPay(ms) {
  const sec = Math.min(2 * 3600, ms / 1000);
  const inc = G.crewIncome();
  const pay = Math.floor(inc * sec * 0.5);
  if (pay > 0 && sec > 30) {
    G.earn(pay);
    return pay;
  }
  return 0;
}
if (saved && s().lastSeen) {
  const pay = awayPay(RUN.now() - s().lastSeen);
  if (pay) UI.modal({ title: 'Welcome back!', img: A.portrait(A.friendLook(0), 200).toDataURL(), text: `While you were away, your crew kept shoveling and earned\n${money(pay)}!`, buttons: [{ label: 'Awesome!' }] });
}

// ------------------------------------------------------------------ story beats
if (!s().intro) {
  UI.modal({ title: 'SNOW DAY!', img: A.person(0, 'cheer', 260).toDataURL(),
    text: 'School is closed and the whole street is buried in snow!\nGrab your shovel and clear your neighbors\' driveways to earn some money.',
    buttons: [{ label: 'Let\'s shovel!', fn: () => { s().intro = true; persist(); } }] });
}

G.on('goal', ({ g, next }) => {
  UI.goalPop(); sfx.buy();
  UI.toast(`Goal done!${g.reward ? ' +' + money(g.reward) : ''}`);
  if (next && next === G.GOALS[4] && !s().friendIntro) friendIntro();
  if (!next) ending();
  persist();
});
function friendIntro() {
  UI.modal({ title: 'Maya wants in!', img: A.portrait(A.friendLook(0), 260).toDataURL(),
    text: '"Whoa, you\'re making real money! Can I help? Hire me and I\'ll shovel a driveway all by myself, all day long."',
    buttons: [{ label: 'Open the Crew tab', fn: () => { s().friendIntro = true; UI.setTab('crew'); persist(); } }] });
}
G.on('driftAppears', () => {
  sfx.rumble(0.5); V.addShake(6);
  UI.modal({ title: 'BREAKING NEWS', img: A.backdrop('park', 0, 400, 160).toDataURL(),
    text: 'A GIANT snow drift appeared in Willow Park overnight! It\'s taller than a house. The plows can\'t move it. Your crew won\'t go near it...\n\nSomeone heard it SNORING.',
    buttons: [{ label: 'Go dig it out!', fn: () => { G.goTo('park'); V.clearPops(); UI.rebuild(); } }, { label: 'Later', alt: true }] });
  persist();
});
G.on('drift', ({ done }) => {
  if (done >= E.DRIFT_REVEAL && !V.revealing() && s().yeti === 1) startReveal();
});
function startReveal() {
  V.playReveal(() => {
    UI.modal({ title: 'Meet Yuki the Yeti!', img: A.yetiURL({ eyes: 'happy', mouth: 'open', arms: 'up', scarf: true }, 300),
      text: '"YAWWWN... Who dug me out? YOU did?! I\'ve been napping in that drift since the last ice age!\n\nI LOVE snow. Let\'s be partners and clear the WHOLE town!"',
      buttons: [{ label: 'Partners!', fn: freeYeti }] });
  });
}
function freeYeti() {
  const st = s();
  st.yeti = 2; delete st.places.park;
  G.goTo('downtown'); V.clearPops(); UI.rebuild();
  sfx.fanfare();
  UI.modal({ title: 'SNOW CO. IS OPEN!', img: A.iconURL('hq', 220),
    text: 'Yuki joined your company!\n\n- All pay is DOUBLED\n- Tap YETI STOMP to clear a whole lot in one stomp\n- The EMPIRE tab is open: build an HQ, buy snowblowers and plow trucks, and take city contracts!',
    buttons: [{ label: 'Let\'s build an empire!', fn: () => UI.setTab('empire') }] });
  G.checkGoals(); persist(true);
}
function ending() {
  if (s().ended) return;
  s().ended = true;
  UI.modal({ title: 'SNOW PALACE BUILT!', img: A.iconURL('hq', 220),
    text: 'From one kid with a little shovel to the biggest snow company in the world!\n\nBut wait... the ground is shaking again...',
    buttons: [{ label: 'What?!', fn: () => {
      V.playEnding(() => {
        s().family = true; sfx.fanfare();
        UI.modal({ title: 'SURPRISE!', img: A.yetiURL({ eyes: 'happy', mouth: 'open', arms: 'up', scarf: true }, 300),
          text: 'Yuki\'s whole FAMILY was napping under the snow too! They\'re joining Snow Co.\n\nPay is doubled again, forever.\n\nTHE END... but the snow never stops. Keep growing your empire!',
          buttons: [{ label: 'Hooray!', fn: () => persist(true) }] });
      });
    } }] });
}

// ------------------------------------------------------------------ feedback for things happening
G.on('found', ({ id, who, view, value }) => {
  const it = ITEM[id];
  if (who === 'you' || who === 'yuki') UI.toast(it.text + (value ? ' +' + money(value) : ''), A.itemURL(id, 60));
  else if (id === 'penguin' || id === 'flake' || id === 'chest') UI.toast(`${who} found a ${it.name.toLowerCase()}!` + (value ? ' +' + money(value) : ''), A.itemURL(id, 60));
  else if (view && value) UI.toast(`${who} found a ${it.name.toLowerCase()}! +${money(value)}`, A.itemURL(id, 60));
  if (id === 'penguin' || id === 'flake') persist();
});
G.on('chest', () => UI.toast(ITEM.chest.text, A.itemURL('chest', 60)));
let tiredAt = 0;
G.on('tired', () => { const n = performance.now(); if (n - tiredAt > 1500) { tiredAt = n; sfx.tired(); UI.flashEnergy(); UI.toast(s().gear.cocoa < E.GEAR.cocoa.levels.length - 1 ? 'Out of breath! Wait a sec, or buy hot cocoa for more energy.' : 'Catch your breath!'); } });
G.on('nope', () => sfx.nope());
G.on('bought', (b) => {
  sfx.buy(); RUN.buzz('light');
  if (b.what === 'hire') UI.toast(`${b.f.name} joined your crew!`, A.portrait(A.friendLook(b.f.look), 60).toDataURL());
  if (b.what === 'place') { UI.toast(`${PLACE[b.pid].name} unlocked!`); G.goTo(b.pid); V.clearPops(); }
  if (b.what === 'hq') { UI.toast(`${E.HQ[b.lv].name} built! Pay x${E.HQ[b.lv].mult}`); sfx.fanfare(); if (b.lv >= E.HQ.length - 1) ending(); }
  if (b.what === 'equip') UI.toast(`${E.EQUIP[s().places[b.pid].equip].name} for the ${PLACE[b.pid].short} crew!`);
  G.checkGoals(); persist();
});
G.on('contract', c => { UI.toast(`Contract done! +${money(c.reward)}`); sfx.fanfare(); G.checkGoals(); persist(); });
G.on('paid', ({ who, view }) => {
  G.checkGoals();
  if (who === 'you' && view) {
    const from = s().cur.p + ':' + s().cur.l;
    setTimeout(() => {
      if (s().cur.p + ':' + s().cur.l !== from || dragging) return;
      const l = G.nextOpenLot(); if (l >= 0) { G.goTo(s().cur.p, l); V.clearPops(); }
    }, 1400);
  }
});

// ------------------------------------------------------------------ actions from the panel and lot chips
UI.onAction(act => {
  const [k, a, b] = act.split(':');
  if (k === 'gear') G.buyGear(a);
  else if (k === 'hire') G.hire(a, +b);
  else if (k === 'lvl') G.levelUp(s().friends[+a]);
  else if (k === 'unlock') G.unlock(a);
  else if (k === 'go') { sfx.tap(); G.goTo(a); V.clearPops(); }
  else if (k === 'equip') G.buyEquip(a);
  else if (k === 'hq') G.buyHQ();
  else if (k === 'contract') G.collectContract();
  else if (k === 'reset') UI.modal({ title: 'Start over?', text: 'This wipes your company, your crew and everything you found.', buttons: [{ label: 'Keep playing', alt: true }, { label: 'Start over', fn: () => { RUN.wipeSave(); G.S.s = G.adopt(null); UI.rebuild(); location.reload(); } }] });
  UI.refresh();
});
UI.onLot(l => { sfx.tap(); G.goTo(s().cur.p, l); V.clearPops(); UI.refresh(); });

let stompCd = 0;
document.getElementById('stomp').addEventListener('click', () => {
  unlockAudio();
  if (stompCd > 0 || V.inCutscene()) { sfx.nope(); return; }
  if (G.left(G.curLot()) === 0) { UI.toast('Nothing to stomp here right now!'); return; }
  stompCd = E.YETI_STOMP_CD;
  V.playStomp(() => G.stomp());
});

document.getElementById('mute').addEventListener('click', () => {
  unlockAudio(); s().muted = !s().muted; setMuted(s().muted); UI.setMuteIcon(s().muted); persist();
});

// ------------------------------------------------------------------ shoveling input
const cv = document.getElementById('scene');
let dragging = false, lx = 0, ly = 0;
function toGrid(x, y) { return [(x - V.L.gx) / V.L.tile, (y - V.L.gy) / V.L.tile]; }
function digLine(x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(d / (V.L.tile * 0.3)));
  for (let k = 1; k <= steps; k++) { const [fx, fy] = toGrid(x0 + (x1 - x0) * k / steps, y0 + (y1 - y0) * k / steps); G.digAt(fx, fy); }
}
function pos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
cv.addEventListener('pointerdown', e => {
  unlockAudio();
  if (UI.modalOpen() || V.inCutscene()) return;
  const [x, y] = pos(e);
  if (V.tapChest(x, y)) return;
  dragging = true; lx = x; ly = y; try { cv.setPointerCapture(e.pointerId); } catch (err) {}
  V.setPointer(true, x, y);
  const [fx, fy] = toGrid(x, y); G.digAt(fx, fy);
});
cv.addEventListener('pointermove', e => {
  if (!dragging) return;
  const [x, y] = pos(e); digLine(lx, ly, x, y); lx = x; ly = y; V.setPointer(true, x, y);
});
const stop = () => { dragging = false; V.setPointer(false); };
cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop); cv.addEventListener('lostpointercapture', stop);

// ------------------------------------------------------------------ lifecycle
let paused = false;
RUN.onPause(() => { paused = true; suspendAudio(); persist(true); });
RUN.onResume(() => { paused = false; lastT = performance.now(); unlockAudio(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(true); });
window.addEventListener('pagehide', () => persist(true));

// ------------------------------------------------------------------ main loop
let lastT = performance.now(), lastWall = RUN.now(), uiT = 0, holdT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const wall = RUN.now();
  if (wall - lastWall > 15000 && !paused) { const pay = awayPay(wall - lastWall); if (pay) UI.toast(`Your crew earned ${money(pay)} while you were gone!`); }
  lastWall = wall;
  if (paused) { lastT = now; return; }
  let dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  if (DEBUG && window.__sst.speed) dt *= window.__sst.speed;
  // holding still on a spot keeps digging it
  if (dragging) { holdT += dt; if (holdT > 0.05) { holdT = 0; const [fx, fy] = toGrid(lx, ly); G.digAt(fx, fy); } }
  if (!V.revealing()) G.update(dt);
  if (stompCd > 0) stompCd -= dt;
  UI.stompCooldown(stompCd / E.YETI_STOMP_CD);
  V.frame(dt, now);
  uiT += dt; if (uiT > 0.12) { uiT = 0; if (!UI.modalOpen()) G.checkGoals(); UI.refresh(); }
}
UI.refresh();
requestAnimationFrame(loop);

// ------------------------------------------------------------------ debug helpers (?debug) for testing
if (DEBUG) {
  window.__sst = {
    speed: 0, G, s,
    give(n) { G.earn(n); },
    clearLot() { const lot = G.curLot(); for (let i = 0; i < lot.s.length; i++) while (lot.s[i]) { s().stamina = 999; G.digAt(i % E.COLS + 0.5, Math.floor(i / E.COLS) + 0.5); } },
    stage(name) {
      const st = s();
      if (name === 'crew') { st.intro = true; G.earn(500); st.clears = Math.max(st.clears, 6); G.checkGoals(); }
      if (name === 'drift') {
        st.intro = true; st.friendIntro = true; G.earn(20000);
        for (const id of ['cul', 'downtown']) if (!st.places[id]) G.unlock(id);
        for (const id of ['maple', 'cul', 'downtown']) for (let l = 0; l < PLACE[id].lots; l++) if (!G.friendAt(id, l)) G.hire(id, l);
        st.clearsAt.downtown = Math.max(1, st.clearsAt.downtown || 0); st.goal = 11;
      }
      if (name === 'dig') { const lot = s().places.park.lots[0]; for (let i = 0; i < lot.s.length * 0.75; i++) lot.s[i] = 0; }
      if (name === 'empire') { if (st.yeti < 2) { st.yeti = 2; delete st.places.park; } st.friendIntro = true; G.earn(5e6); }
      UI.rebuild(); UI.refresh();
    }
  };
}
