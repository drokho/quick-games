// Everything outside the canvas: HUD, goal banner, lot chips, the tabbed shop panel, toasts and pop-up cards.
import * as A from './art.js';
import * as E from './econ.js';
import * as G from './game.js';
import { sfx } from './audio.js';

const $ = id => document.getElementById(id);
const { PLACES, PLACE, GEAR, ITEMS, HQ, EQUIP, fmt } = E;
const money = n => '$' + fmt(n);

// ------------------------------------------------------------------ toasts & modal
export function toast(msg, img) {
  const d = document.createElement('div'); d.className = 'toast';
  if (img) { const i = document.createElement('img'); i.src = img; i.alt = ''; d.appendChild(i); }
  d.appendChild(document.createTextNode(msg));
  const box = $('toasts'); box.appendChild(d);
  while (box.children.length > 2) box.firstChild.remove();
  setTimeout(() => d.remove(), 3000);
}
const queue = [];
export function modal(opts) { queue.push(opts); if (queue.length === 1) showModal(); }
export const modalOpen = () => queue.length > 0;
function showModal() {
  const o = queue[0]; if (!o) return;
  $('mImg').src = o.img || ''; $('mTitle').textContent = o.title || ''; $('mText').textContent = o.text || '';
  const btns = $('mBtns'); btns.innerHTML = '';
  for (const b of (o.buttons || [{ label: 'OK' }])) {
    const el = document.createElement('button'); el.className = 'buy' + (b.alt ? ' go' : ''); el.textContent = b.label;
    el.onclick = () => { sfx.tap(); queue.shift(); $('modal').hidden = true; try { b.fn && b.fn(); } finally { if (queue.length) showModal(); } };
    btns.appendChild(el);
  }
  $('modal').hidden = false;
}

// ------------------------------------------------------------------ tabs
let tab = 'gear', builtKey = '';
export function setTab(t) {
  if (!tabOpen(t)) { sfx.nope(); toast(t === 'crew' ? 'Your friends will want to help soon. Keep shoveling!' : 'Something BIG has to happen first...'); return; }
  tab = t; builtKey = ''; $('panel').scrollTop = 0; refresh();
}
function tabOpen(t) {
  const s = G.st();
  if (t === 'crew') return s.friendIntro;
  if (t === 'empire') return s.yeti >= 2;
  return true;
}
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => { sfx.tap(); setTab(b.dataset.tab); }));

// ------------------------------------------------------------------ panel content
const iconCache = {};
const ico = (id, size = 96) => iconCache[id + size] ||= A.iconURL(id, size);
const itemIco = (id) => iconCache['it' + id] ||= A.itemURL(id, 96);
const faceIco = (n) => iconCache['f' + n] ||= A.portrait(A.friendLook(n), 96).toDataURL();
const placeIco = (pid) => iconCache['pl' + pid] ||= A.backdrop(PLACE[pid].kind, 0, 120, 48).toDataURL();
const yetiIco = () => iconCache.yeti ||= A.yetiURL({ eyes: 'happy', mouth: 'smile', arms: 'down', scarf: true }, 120);

const btn = (act, cost, label, sub) => `<button class="buy" data-act="${act}" ${cost != null ? `data-cost="${cost}"` : ''}>${label}${sub ? `<small>${sub}</small>` : ''}</button>`;
const row = (img, title, sub, right, cls = '') => `<div class="row ${cls}"><img src="${img}" alt="">` +
  `<div class="info"><b>${title}</b><small>${sub}</small></div>${right}</div>`;

function structKey() {
  const s = G.st();
  const base = [tab, s.yeti, s.hq, s.friendIntro, Object.keys(s.places).join(), s.friends.length];
  if (tab === 'gear') base.push(JSON.stringify(s.gear));
  if (tab === 'crew') base.push(s.friends.map(f => f.lvl).join());
  if (tab === 'empire') base.push(Object.values(s.places).map(p => p.equip).join(), s.contract ? s.contract.p + (s.contract.have >= s.contract.need) : '', s.contractsDone);
  if (tab === 'finds') base.push(JSON.stringify(s.found));
  if (tab === 'places') base.push(s.cur.p);
  return base.join('|');
}

function buildPanel() {
  const s = G.st(); let h = '';
  if (tab === 'gear') {
    const desc = { shovel: l => `Scoops ${l.r < 0.8 ? '1 tile' : l.r < 1.2 ? 'about 3 tiles' : l.r < 1.6 ? 'a wide strip' : l.r < 2 ? 'a huge strip' : 'everything nearby'} at a time`, boots: l => `Dig ${Math.round(1 / l.cool)} scoops a second`, cocoa: l => `Energy ${l.max}, refills ${l.regen}/s` };
    for (const k of ['shovel', 'boots', 'cocoa']) {
      const cur = GEAR[k].levels[s.gear[k]], nxt = G.gearNext(k);
      h += row(ico(k), cur.label, nxt ? `Next: ${nxt.label}. ${desc[k](nxt)}` : desc[k](cur) + '. The best there is!',
        nxt ? btn('gear:' + k, nxt.cost, money(nxt.cost), 'upgrade') : '<button class="buy" disabled>MAX</button>');
    }
    h += `<div class="note">Drag over the snow to shovel. Deep snow needs a few scoops. Watch for sparkles: something is buried there!</div>`;
  }
  if (tab === 'crew') {
    for (const p of PLACES) {
      if (!s.places[p.id] || p.special) continue;
      h += `<h3><span>${p.name}</span><span>${G.crewIn(p.id)}/${p.lots} crew</span></h3>`;
      for (let l = 0; l < p.lots; l++) {
        const f = G.friendAt(p.id, l);
        if (f) {
          const max = f.lvl >= E.MAX_LVL, rate = G.friendDig(f);
          h += row(faceIco(f.look), `${f.name} <span style="color:#2f6fd6">Lv ${f.lvl}</span>`, `${cap(p.lotWord)} ${l + 1}: digs ${rate.toFixed(1)} scoops/s`,
            max ? '<button class="buy" disabled>MAX</button>' : btn(`lvl:${s.friends.indexOf(f)}`, G.levelCostOf(f), money(G.levelCostOf(f)), 'level up'));
        } else {
          const n = s.friends.length, name = G.FRIEND_NAMES[n % G.FRIEND_NAMES.length];
          h += row(faceIco(n), `Hire ${name}`, `${cap(p.lotWord)} ${l + 1} needs a shoveler`, btn(`hire:${p.id}:${l}`, G.hireCostAt(p.id), money(G.hireCostAt(p.id)), 'hire'), 'special');
          break; // one open spot at a time keeps it simple
        }
      }
    }
  }
  if (tab === 'places') {
    for (const p of PLACES) {
      const have = !!s.places[p.id];
      if (p.special) {
        if (s.yeti !== 1) continue;
        h += row(placeIco(p.id), p.name + ' <span style="color:#e2453c">NEW!</span>', 'A GIANT snow drift appeared overnight. Nobody can move it. Only you can dig here!',
          s.cur.p === p.id ? '<button class="buy" disabled>Here</button>' : `<button class="buy go" data-act="go:${p.id}">Go dig!</button>`, 'special');
        continue;
      }
      if (have) {
        const snowy = s.places[p.id].lots.filter(l => G.left(l) > 0).length;
        h += row(placeIco(p.id), p.name, `${p.lots} ${p.lotWord}s, ${money(E.lotPay(p, 0) * G.mult())}+ each. ${G.crewIn(p.id)}/${p.lots} crew. ${snowy} snowy now.`,
          s.cur.p === p.id ? '<button class="buy" disabled>Here</button>' : `<button class="buy go" data-act="go:${p.id}">Go</button>`);
      } else if (p.needYeti && s.yeti < 2) {
        h += row(ico('lock'), p.name, 'Way too big for kids with shovels... you need a SUPER strong partner.', '<button class="buy" disabled>Locked</button>');
      } else {
        h += row(placeIco(p.id), p.name, `${p.lots} ${p.lotWord}s that pay ${money(E.lotPay(p, 0) * G.mult())}+ each`, btn('unlock:' + p.id, p.cost, money(p.cost), 'unlock'));
      }
    }
  }
  if (tab === 'empire') {
    h += row(yetiIco(), 'Yuki the Yeti', 'Your partner! Doubles all pay. Tap YETI STOMP to clear a whole lot at once for double pay.', '', 'special');
    const nx = G.hqNext();
    h += `<h3><span>Company HQ</span><span>${HQ[s.hq].name}</span></h3>`;
    h += row(ico('hq'), nx ? 'Build ' + nx.name : HQ[s.hq].name, nx ? `All pay x${nx.mult} (now x${HQ[s.hq].mult})${s.hq === 3 ? '. The final goal!' : ''}` : 'The biggest snow company ever!',
      nx ? btn('hq', nx.cost, money(nx.cost), 'build') : '<button class="buy" disabled>Done!</button>');
    const c = s.contract;
    if (c) {
      const done = c.have >= c.need;
      h += `<h3><span>City contract</span><span>#${s.contractsDone + 1}</span></h3>`;
      h += row(ico('contract'), `Clear ${c.need} lots at ${PLACE[c.p].short}`, `<span data-live="contract">${c.have}/${c.need}</span> done. Reward ${money(c.reward)}<div class="prog"><b data-live="contractBar" style="width:${Math.min(100, c.have / c.need * 100)}%"></b></div>`,
        done ? btn('contract', null, 'Collect!') : '<button class="buy" disabled>Working</button>', done ? 'special' : '');
    }
    h += `<h3><span>Machines</span><span>crews dig faster</span></h3>`;
    for (const p of PLACES) {
      const pl = s.places[p.id]; if (!pl || p.special) continue;
      const n = G.equipNext(p.id), have = EQUIP[pl.equip];
      h += row(ico(pl.equip >= 2 ? 'plow' : pl.equip === 1 ? 'blower' : 'shovel'), `${p.short}: ${have.name}`,
        n ? `Get ${n.name}: crew digs x${n.mult}` : `Crew digs x${have.mult}. Top machines!`,
        n ? btn('equip:' + p.id, n.cost(p), money(n.cost(p)), 'buy') : '<button class="buy" disabled>MAX</button>');
    }
  }
  if (tab === 'finds') {
    h += `<h3><span>Snow surprises</span><span>${ITEMS.filter(i => s.found[i.id]).length}/${ITEMS.length} found</span></h3><div class="finds">`;
    for (const it of ITEMS) {
      const n = s.found[it.id] || 0;
      const eff = it.id === 'penguin' ? '+10% pay each' : it.id === 'flake' ? '+25% pay each' : it.id === 'chest' ? 'Tap to crack!' : 'Coins';
      h += `<div class="find ${n ? '' : 'no'}"><img src="${n ? itemIco(it.id) : ico('question')}" alt=""><b>${n ? it.name : '???'}</b><small>${n ? 'x' + n + ' · ' + eff : 'Keep digging!'}</small></div>`;
    }
    h += `</div><div class="note">Things get buried in every snowfall. Your crew finds them too!${s.yeti >= 2 ? '' : ' And people say something HUGE is sleeping under the snow somewhere...'}</div>`;
    h += `<button class="small-btn" data-act="reset">Start a new game</button>`;
  }
  $('panel').innerHTML = h;
}
const cap = s => s[0].toUpperCase() + s.slice(1);

// one click handler for the whole panel
let actionHandler = () => {};
export function onAction(fn) { actionHandler = fn; }
$('panel').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b || b.disabled) return;
  actionHandler(b.dataset.act);
});

// ------------------------------------------------------------------ per-frame refresh
let lastCoins = -1;
export function refresh() {
  const s = G.st();
  const k = structKey();
  if (k !== builtKey) { builtKey = k; buildPanel(); }
  // HUD
  if (Math.floor(s.coins) !== lastCoins) { lastCoins = Math.floor(s.coins); $('coins').textContent = money(s.coins); }
  const inc = G.crewIncome();
  $('rate').textContent = inc > 0 ? `crew: +${money(inc)}/s` : 'shovel to earn!';
  const c = G.cocoa(), pct = Math.max(0, s.stamina / c.max);
  $('stamBar').style.width = (pct * 100).toFixed(1) + '%';
  $('energy').classList.toggle('low', pct < 0.15);
  // affordability
  document.querySelectorAll('#panel [data-cost]').forEach(b => b.classList.toggle('cant', s.coins < +b.dataset.cost));
  document.querySelectorAll('#panel [data-live]').forEach(el => {
    const c2 = s.contract; if (!c2) return;
    if (el.dataset.live === 'contract') el.textContent = `${c2.have}/${c2.need}`;
    if (el.dataset.live === 'contractBar') el.style.width = Math.min(100, c2.have / c2.need * 100) + '%';
  });
  // tabs: which are open, which have something to buy
  const g = G.goal();
  document.querySelectorAll('#tabs button').forEach(b => {
    const t = b.dataset.tab; b.classList.toggle('on', t === tab); b.classList.toggle('locked', !tabOpen(t));
    b.classList.toggle('dot', tabOpen(t) && t !== tab && canBuyIn(t));
    b.classList.toggle('hint', !!g && t !== tab && tabOpen(t) && g.text.toLowerCase().includes(t + ' tab'));
  });
  // goal
  $('goalText').textContent = g ? g.text : 'You built a snow empire! Keep growing it.';
  $('goalReward').textContent = g && g.reward ? '+' + money(g.reward) : '';
  // lot chips
  refreshChips();
  // stomp
  const st = $('stomp');
  st.hidden = !(s.yeti >= 2) || PLACE[s.cur.p].special;
}
function canBuyIn(t) {
  const s = G.st(), c = s.coins;
  if (t === 'gear') return ['shovel', 'boots', 'cocoa'].some(k => { const n = G.gearNext(k); return n && n.cost <= c; });
  if (t === 'crew') return PLACES.some(p => s.places[p.id] && !p.special && G.crewIn(p.id) < p.lots && G.hireCostAt(p.id) <= c);
  if (t === 'places') return PLACES.some(p => G.canUnlock(p.id) && p.cost <= c) || s.yeti === 1;
  if (t === 'empire') { const n = G.hqNext(); return (n && n.cost <= c) || (s.contract && s.contract.have >= s.contract.need) || PLACES.some(p => s.places[p.id] && !p.special && G.equipNext(p.id) && G.equipNext(p.id).cost(p) <= c); }
  return false;
}

let chipKey = '';
function refreshChips() {
  const s = G.st(), p = PLACE[s.cur.p], pl = s.places[s.cur.p];
  $('placeBtn').textContent = p.name + ' \u25BE';
  const key = s.cur.p + ':' + pl.lots.length + ':' + s.cur.l + ':' + pl.lots.map((l, i) => (G.left(l) > 0 ? 1 : 0) + (G.friendAt(s.cur.p, i) ? 'f' + G.friendAt(s.cur.p, i).look : '')).join();
  if (key === chipKey) {
    // just the snow bars
    document.querySelectorAll('#chips .pct').forEach((b, i) => { const lot = pl.lots[i]; b.style.width = (G.left(lot) / (E.TILES * (p.special ? 3 : p.dmax)) * 100).toFixed(0) + '%'; });
    return;
  }
  chipKey = key;
  let h = '';
  pl.lots.forEach((lot, i) => {
    const f = G.friendAt(s.cur.p, i), snowy = G.left(lot) > 0;
    h += `<button class="chip ${snowy ? 'snowy' : 'clear'} ${i === s.cur.l ? 'on' : ''}" data-lot="${i}" aria-label="${p.lotWord} ${i + 1}">` +
      (f ? `<img src="${faceIco(f.look)}" alt="">` : `<span>${i + 1}</span>`) + `<i class="pct"></i></button>`;
  });
  $('chips').innerHTML = h;
}
let lotHandler = () => {};
export function onLot(fn) { lotHandler = fn; }
$('chips').addEventListener('click', e => { const b = e.target.closest('[data-lot]'); if (b) lotHandler(+b.dataset.lot); });
$('placeBtn').addEventListener('click', () => { sfx.tap(); setTab('places'); });

export function flashEnergy() { const e = $('energy'); e.classList.remove('flash'); void e.offsetWidth; e.classList.add('flash'); }
export function goalPop() { const e = $('goal'); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
export function rebuild() { builtKey = ''; chipKey = ''; }
export const currentTab = () => tab;
export function initIcons() {
  $('coinIco').src = A.coin(68).toDataURL();
  $('stompIco').src = A.yetiURL({ eyes: 'happy', mouth: 'open', arms: 'up', scarf: true }, 108);
}
export function setMuteIcon(m) { $('muteIco').src = ico(m ? 'soundoff' : 'sound', 52); }
export function stompCooldown(k) { $('stompCd').style.transform = `scaleY(${Math.max(0, Math.min(1, k))})`; }
