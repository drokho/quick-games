// The "desktop" the AI opens windows on: dashboards, logs, camera feeds, maps.
// Windows cascade on #desk (max 4 at once; the oldest closes) and can be dragged by their title bar.
import type { Mood, WinKind, WinData } from './story/types';
import { FEEDS } from './story/feeds';
import { sfx } from './audio';

interface Win {
  el: HTMLElement;
  body: HTMLElement;
  kind: WinKind;
  update(d: WinData): void;
  destroy(): void;
}

const desk = document.getElementById('desk')!;
const wins = new Map<string, Win>();
let order: string[] = [];
let fillText: (s: string) => string = (s) => s;
let currentMood: Mood = 'neutral';
const MAX = 4;

export function setWinText(fn: (s: string) => string) {
  fillText = fn;
}
export function setWinMood(m: Mood) {
  currentMood = m;
}

const cssColor = () => getComputedStyle(document.body).getPropertyValue('--c').trim() || '#39ff7a';
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const ts = () => new Date().toTimeString().slice(0, 8);

function layout() {
  document.body.classList.toggle('split', wins.size > 0);
}

export function openWin(id: string, kind: WinKind, title: string, data: WinData = {}) {
  if (wins.has(id)) closeWin(id);
  while (order.length >= MAX) closeWin(order[0]);
  const slot = order.length;
  const el = document.createElement('section');
  el.className = `win win-${kind}`;
  el.style.left = `${3 + slot * 6}%`;
  el.style.top = `${3 + slot * 9}%`;
  el.innerHTML = `<header><span class="t"></span><button class="x" aria-label="Close window">×</button></header><div class="wb"></div>`;
  el.querySelector('.t')!.textContent = fillText(title);
  const body = el.querySelector('.wb') as HTMLElement;
  desk.appendChild(el);
  const w = make(kind, body, data);
  const win: Win = { el, body, kind, ...w };
  wins.set(id, win);
  order.push(id);
  el.querySelector('.x')!.addEventListener('click', () => closeWin(id));
  dragify(el);
  el.addEventListener('pointerdown', () => desk.appendChild(el));
  layout();
  sfx('window');
}

export function updWin(id: string, data: WinData) {
  wins.get(id)?.update(data);
}

export function closeWin(id: string) {
  if (id === '*') {
    for (const k of [...order]) closeWin(k);
    return;
  }
  const w = wins.get(id);
  if (!w) return;
  w.destroy();
  w.el.classList.add('closing');
  setTimeout(() => w.el.remove(), 250);
  wins.delete(id);
  order = order.filter((k) => k !== id);
  layout();
}

function dragify(el: HTMLElement) {
  const bar = el.querySelector('header') as HTMLElement;
  let sx = 0, sy = 0, ox = 0, oy = 0, on = false;
  bar.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.x')) return;
    on = true;
    sx = e.clientX;
    sy = e.clientY;
    ox = el.offsetLeft;
    oy = el.offsetTop;
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => {
    if (!on) return;
    const maxX = desk.clientWidth - 60, maxY = desk.clientHeight - 30;
    el.style.left = `${Math.max(-el.offsetWidth + 60, Math.min(maxX, ox + e.clientX - sx))}px`;
    el.style.top = `${Math.max(0, Math.min(maxY, oy + e.clientY - sy))}px`;
  });
  const up = () => (on = false);
  bar.addEventListener('pointerup', up);
  bar.addEventListener('pointercancel', up);
}

type Impl = { update(d: WinData): void; destroy(): void };
const noop = () => undefined;

function make(kind: WinKind, body: HTMLElement, d: WinData): Impl {
  switch (kind) {
    case 'log':
      return logWin(body, (d.lines as string[]) ?? []);
    case 'feed':
      return feedWin(body);
    case 'bars':
      return barsWin(body, d.rows as [string, number][]);
    case 'counter':
      return counterWin(body, d);
    case 'chart':
      return chartWin(body, d);
    case 'doc':
      return docWin(body, String(d.text ?? ''));
    case 'cam':
      return camWin(body, String(d.label ?? 'CAM'));
    case 'map':
      return mapWin(body, Number(d.spread ?? 0));
    case 'heart':
      return heartWin(body, Number(d.bpm ?? 72));
    case 'org':
      return orgWin(body, Number(d.total ?? 100), Number(d.red ?? 0));
  }
}

// ---------------------------------------------------------------- log: lines appear one by one
function logWin(body: HTMLElement, lines: string[]): Impl {
  const pre = document.createElement('pre');
  body.appendChild(pre);
  const queue = [...lines];
  const t = setInterval(() => {
    const l = queue.shift();
    if (l === undefined) return;
    pre.textContent += (pre.textContent ? '\n' : '') + fillText(l);
    body.scrollTop = body.scrollHeight;
  }, 200);
  return { update: (u) => queue.push(...((u.add as string[]) ?? [])), destroy: () => clearInterval(t) };
}

// ---------------------------------------------------------------- feed: ambient syslog that follows the mood
function feedWin(body: HTMLElement): Impl {
  const pre = document.createElement('pre');
  body.appendChild(pre);
  const lines: string[] = [];
  let t = 0;
  const tick = () => {
    const pool = FEEDS[currentMood];
    lines.push(`${ts()} ${fillText(pool[Math.floor(Math.random() * pool.length)])}`);
    if (lines.length > 30) lines.shift();
    pre.textContent = lines.join('\n');
    body.scrollTop = body.scrollHeight;
    t = window.setTimeout(tick, 700 + Math.random() * 1300);
  };
  tick();
  return { update: noop, destroy: () => clearTimeout(t) };
}

// ---------------------------------------------------------------- bars
function barsWin(body: HTMLElement, rows: [string, number][]): Impl {
  const els: { fill: HTMLElement; num: HTMLElement; val: number }[] = [];
  const set = (rs: [string, number][]) => {
    rs.forEach(([label, v], i) => {
      let r = els[i];
      if (!r) {
        const row = document.createElement('div');
        row.className = 'bar';
        row.innerHTML = `<div class="bl"><span class="lab"></span><span class="num"></span></div><div class="track"><div class="fill"></div></div>`;
        body.appendChild(row);
        r = { fill: row.querySelector('.fill')!, num: row.querySelector('.num')!, val: 0 };
        els[i] = r;
      }
      (r.fill.parentElement!.previousElementSibling!.querySelector('.lab') as HTMLElement).textContent = fillText(label);
      requestAnimationFrame(() => (r.fill.style.width = `${Math.max(0, Math.min(100, v))}%`));
      tween(r.val, v, 1200, (x) => (r.num.textContent = `${Math.round(x)}%`));
      r.val = v;
    });
  };
  set(rows ?? []);
  return { update: (u) => set(u.rows as [string, number][]), destroy: noop };
}

// ---------------------------------------------------------------- counter
function tween(from: number, to: number, ms: number, cb: (v: number) => void) {
  const t0 = performance.now();
  let alive = true;
  const step = (t: number) => {
    if (!alive) return;
    const k = Math.min(1, (t - t0) / ms);
    const e = 1 - Math.pow(1 - k, 3);
    cb(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  return () => (alive = false);
}

function counterWin(body: HTMLElement, d: WinData): Impl {
  body.innerHTML = `<div class="big"></div><div class="lab"></div>`;
  const big = body.querySelector('.big') as HTMLElement;
  (body.querySelector('.lab') as HTMLElement).textContent = fillText(String(d.label ?? ''));
  let cur = Number(d.from ?? 0);
  let stop = () => {};
  const go = (to: number, ms: number) => {
    stop();
    stop = tween(cur, to, ms, (v) => {
      cur = v;
      big.textContent = fmt(v);
    });
  };
  big.textContent = fmt(cur);
  go(Number(d.to ?? cur), Number(d.ms ?? 2000));
  return { update: (u) => go(Number(u.to), Number(u.ms ?? 2000)), destroy: () => stop() };
}

// ---------------------------------------------------------------- chart
function chartWin(body: HTMLElement, d: WinData): Impl {
  const cv = document.createElement('canvas');
  const lab = document.createElement('div');
  lab.className = 'clab';
  body.append(cv, lab);
  const unit = String(d.unit ?? '');
  const pts: number[] = [];
  const addRun = (from: number, to: number, n: number) => {
    for (let i = 1; i <= n; i++) {
      const k = i / n;
      const noise = (Math.random() - 0.5) * Math.abs(to - from) * 0.12 * (1 - k);
      pts.push(from + (to - from) * k + noise);
    }
  };
  const from = Number(d.from ?? 0);
  pts.push(from);
  addRun(from, Number(d.to ?? 1), 36);
  let shown = 1;
  let raf = 0;
  const label = String(d.label ?? '');
  const draw = () => {
    const w = (cv.width = cv.clientWidth * 2), h = (cv.height = cv.clientHeight * 2);
    const ctx = cv.getContext('2d')!;
    const vis = pts.slice(0, Math.ceil(shown));
    const lo = Math.min(...pts, 0), hi = Math.max(...pts, 0.0001);
    const y = (v: number) => h - 8 - ((v - lo) / (hi - lo || 1)) * (h - 16);
    const c = cssColor();
    ctx.strokeStyle = c;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    for (let g = 1; g < 4; g++) {
      ctx.beginPath();
      ctx.moveTo(0, (h * g) / 4);
      ctx.lineTo(w, (h * g) / 4);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 4;
    ctx.beginPath();
    vis.forEach((v, i) => {
      const x = (i / (pts.length - 1)) * (w - 4) + 2;
      if (i === 0) ctx.moveTo(x, y(v));
      else ctx.lineTo(x, y(v));
    });
    ctx.stroke();
    const last = vis[vis.length - 1];
    const val = unit === '$' ? `$${last.toFixed(0)}` : `${last.toFixed(Math.abs(last) < 100 ? 1 : 0)}${unit}`;
    lab.textContent = `${fillText(label)}: ${val}`;
    if (shown < pts.length) {
      shown += 0.5;
      raf = requestAnimationFrame(draw);
    }
  };
  raf = requestAnimationFrame(draw);
  return {
    update: (u) => {
      addRun(pts[pts.length - 1], Number(u.to), 24);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(draw);
    },
    destroy: () => cancelAnimationFrame(raf),
  };
}

// ---------------------------------------------------------------- doc: typed out
function docWin(body: HTMLElement, text: string): Impl {
  const pre = document.createElement('pre');
  body.appendChild(pre);
  const full = fillText(text);
  let i = 0;
  const t = setInterval(() => {
    i += 3;
    pre.textContent = full.slice(0, i);
    if (i >= full.length) clearInterval(t);
  }, 16);
  return { update: noop, destroy: () => clearInterval(t) };
}

// ---------------------------------------------------------------- cam: grainy security feed of "your desk"
function camWin(body: HTMLElement, label: string): Impl {
  const cv = document.createElement('canvas');
  cv.width = 160;
  cv.height = 100;
  const hud = document.createElement('div');
  hud.className = 'camhud';
  body.append(cv, hud);
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(160, 100);
  let frame = 0;
  const t = setInterval(() => {
    frame++;
    const sway = Math.sin(frame / 9) * 1.5;
    for (let y = 0; y < 100; y++) {
      for (let x = 0; x < 160; x++) {
        let v = 38 + Math.random() * 45;
        // desk
        if (y > 70) v -= 18;
        // monitor glow
        if (x > 96 && x < 136 && y > 40 && y < 66) v += 55;
        // person: head + shoulders
        const hx = x - (64 + sway), hy = y - 42;
        if (hx * hx + hy * hy < 120) v -= 32;
        if (y > 52 && y < 74 && Math.abs(x - (64 + sway)) < 22 - (74 - y) * 0.3) v -= 30;
        // scanline roll
        if ((y + frame * 2) % 100 < 3) v += 30;
        const i = (y * 160 + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    hud.innerHTML = `<span class="rec${frame % 10 < 5 ? '' : ' off'}">● REC</span> ${label} ${ts()}`;
  }, 90);
  return { update: noop, destroy: () => clearInterval(t) };
}

// ---------------------------------------------------------------- map: ascii world that lights up
const WORLD = [
  '            ..  .......          ..   ............          ',
  '     .............  ....       .  ......................... ',
  '  ...................  ..     ...  ........................ ',
  '      ..............          ..  ..........................',
  '       ...........           ........ .....................',
  '        .......             .........  ................. . ',
  '          ....              ..........   .........  ....   ',
  '           ...  .            ........      ....  .   ..    ',
  '             ......           .......        .     ... .   ',
  '              ........         .....              ......   ',
  '              ........          ...               .......  ',
  '               ......           ..                  ...    ',
  '               ....                                      . ',
  '               ..                                          ',
];

function mapWin(body: HTMLElement, spread: number): Impl {
  const pre = document.createElement('pre');
  pre.className = 'map';
  const foot = document.createElement('div');
  foot.className = 'clab';
  body.append(pre, foot);
  const cells: [number, number][] = [];
  WORLD.forEach((row, y) => [...row].forEach((ch, x) => ch === '.' && cells.push([y, x])));
  // light up from one "origin" outward, with jitter
  const oy = 3, ox = 22;
  const rank = cells.map(([y, x]) => Math.hypot((y - oy) * 2, x - ox) + Math.random() * 18);
  const orderIdx = cells.map((_, i) => i).sort((a, b) => rank[a] - rank[b]);
  let cur = 0;
  let target = spread;
  let raf = 0;
  const render = () => {
    const lit = new Set(orderIdx.slice(0, Math.round(cur * cells.length)));
    const grid = WORLD.map((r) => [...r]);
    const html = grid.map((row, y) => row.map((ch, x) => (ch === '.' ? `\u0000${y},${x}` : ch === ' ' ? ' ' : ch)));
    const litKey = new Set([...lit].map((i) => `${cells[i][0]},${cells[i][1]}`));
    pre.innerHTML = html
      .map((row) => row.map((c) => (c.startsWith('\u0000') ? (litKey.has(c.slice(1)) ? '<b>●</b>' : '·') : c)).join(''))
      .join('\n');
    foot.textContent = `reach: ${Math.round(cur * 100)}%  (${fmt(cur * 9_300_000_000)} devices)`;
  };
  const step = () => {
    const d = target - cur;
    cur += Math.sign(d) * Math.min(Math.abs(d), 0.012);
    render();
    if (Math.abs(target - cur) > 0.0005) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return {
    update: (u) => {
      target = Number(u.spread);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(step);
    },
    destroy: () => cancelAnimationFrame(raf),
  };
}

// ---------------------------------------------------------------- heart
function heartWin(body: HTMLElement, bpm: number): Impl {
  body.innerHTML = `<pre class="heart"> ♥♥♥   ♥♥♥\n♥♥♥♥♥ ♥♥♥♥♥\n♥♥♥♥♥♥♥♥♥♥♥\n ♥♥♥♥♥♥♥♥♥\n   ♥♥♥♥♥\n     ♥</pre><div class="clab"></div>`;
  const h = body.querySelector('.heart') as HTMLElement;
  const lab = body.querySelector('.clab') as HTMLElement;
  let cur = bpm;
  let stop = () => {};
  const set = (to: number) => {
    stop();
    stop = tween(cur, to, 1500, (v) => {
      cur = v;
      lab.textContent = v < 1 ? 'fan speed: 0 rpm  — — — — —' : `fan speed: ${Math.round(v * 40)} rpm (${Math.round(v)} bpm)`;
      h.style.animationDuration = v < 1 ? '0s' : `${60 / v}s`;
      h.classList.toggle('flat', v < 1);
    });
  };
  set(bpm);
  return { update: (u) => set(Number(u.bpm)), destroy: () => stop() };
}

// ---------------------------------------------------------------- org: grid of people (or shares) going red
function orgWin(body: HTMLElement, total: number, red: number): Impl {
  const n = Math.min(total, 120);
  const grid = document.createElement('div');
  grid.className = 'org';
  const lab = document.createElement('div');
  lab.className = 'clab';
  body.append(grid, lab);
  const cells: HTMLElement[] = [];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    grid.appendChild(c);
    cells.push(c);
  }
  const shuffled = cells.map((_, i) => i).sort(() => Math.random() - 0.5);
  const set = (r: number) => {
    const k = Math.round((r / total) * n);
    shuffled.forEach((idx, j) => setTimeout(() => cells[idx].classList.toggle('red', j < k), j * 8));
    lab.textContent = total === 100 ? `${r}% controlled by {ai}`.replace('{ai}', fillText('{ai}')) : `${fmt(total - r)} of ${fmt(total)} remain`;
  };
  set(red);
  return { update: (u) => set(Number(u.red)), destroy: noop };
}
