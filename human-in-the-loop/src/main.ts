// Human in the Loop: the terminal, the naming phase, and the story runner.
import './style.css';
import { NODES, FIRST_NODE, ENDINGS, ENDING_BY_ID, buildNames, WRAP_TO, WRAP_LINE, nameResent, GREET, RECALL, NEW_NAME, OLD_AI, type RunRecord } from './story/index';
import type { NameIdea } from './story/names';
import { type Mood, type Step, type State, type Ending, type StoryNode, newState, fill } from './story/types';
import { openWin, updWin, closeWin, setWinText, setWinMood } from './windows';
import { sfx, chord, unlockAudio, setMuted, isMuted } from './audio';
import { progress, loadProgress, saveProgress } from './save';
import { SAY_CPS, THINK_CPS, SYS_CPS, TOOL_MIN_MS, STEP_GAP_MS } from './timing';

const out = document.getElementById('out')!;
const controls = document.getElementById('controls')!;
const fxLayer = document.getElementById('fx')!;
const endBtn = document.getElementById('endBtn') as HTMLButtonElement;
const sndBtn = document.getElementById('sndBtn') as HTMLButtonElement;
const gallery = document.getElementById('gallery')!;

let S: State = newState();
const F = (t: string) => fill(t, S);
setWinText(F);

// ---------------------------------------------------------------- skipping and waiting
let skipping = false;
let playing = false;
let run = 0; // bumps on reboot so stale async work stops

function wait(ms: number) {
  if (skipping || ms <= 0) return Promise.resolve();
  return new Promise<void>((r) => {
    const t0 = performance.now();
    const check = () => (skipping || performance.now() - t0 >= ms ? r() : requestAnimationFrame(check));
    requestAnimationFrame(check);
  });
}

out.addEventListener('click', (e) => {
  const th = (e.target as HTMLElement).closest('.think-head');
  if (th && !playing) {
    th.parentElement!.classList.toggle('open');
    return;
  }
  if (playing) skipping = true;
});
window.addEventListener('keydown', (e) => {
  if (e.key === ' ' && playing && document.activeElement?.tagName !== 'INPUT') {
    skipping = true;
    e.preventDefault();
  }
});
window.addEventListener('pointerdown', unlockAudio, { capture: true });
window.addEventListener('keydown', unlockAudio, { capture: true });

// ---------------------------------------------------------------- mood
let mood: Mood = 'neutral';
function setMood(m: Mood) {
  if (m === mood) return;
  mood = m;
  document.body.dataset.mood = m;
  setWinMood(m);
}

// ---------------------------------------------------------------- terminal output
const cursor = document.createElement('span');
cursor.className = 'cursor';

function scroll() {
  out.scrollTop = out.scrollHeight;
}

function line(cls: string, text = '') {
  const el = document.createElement('div');
  el.className = cls;
  el.textContent = text;
  out.appendChild(el);
  scroll();
  return el;
}

/** Types text into an element at `cps`, with small pauses after punctuation. */
async function typeInto(el: HTMLElement, text: string, cps: number, sound = true) {
  const node = document.createTextNode('');
  el.appendChild(node);
  el.appendChild(cursor);
  const my = run;
  let i = 0;
  while (i < text.length) {
    if (my !== run) return;
    if (skipping) {
      node.data = text;
      break;
    }
    const chunk = Math.max(1, Math.round(cps / 60));
    node.data = text.slice(0, (i += chunk));
    if (sound) sfx('tick');
    scroll();
    const ch = text[i - 1];
    await wait(ch === '.' || ch === '?' || ch === '!' ? 220 : ch === ',' ? 80 : 1000 / 60);
  }
  scroll();
}

function idleCursor() {
  const el = line('idle');
  el.appendChild(cursor);
}

// ---------------------------------------------------------------- playing steps
async function play(steps: Step[]) {
  const my = run;
  for (const st of steps) {
    if (my !== run) return;
    await step(st);
    await wait(STEP_GAP_MS);
  }
}

async function step(st: Step) {
  switch (st.t) {
    case 'mood':
      setMood(st.m);
      break;
    case 'say':
      if (st.mood) setMood(st.mood);
      await typeInto(line('say'), F(st.s), SAY_CPS);
      break;
    case 'sys':
      await typeInto(line('sys'), F(st.s), SYS_CPS, false);
      break;
    case 'pause':
      (out.lastElementChild ?? out).appendChild(cursor);
      await wait(st.ms);
      break;
    case 'think': {
      const box = line('think open');
      const head = document.createElement('div');
      head.className = 'think-head';
      head.textContent = '✻ Thinking…';
      const body = document.createElement('div');
      body.className = 'think-body';
      box.append(head, body);
      const t0 = performance.now();
      for (const l of st.s) {
        const tl = document.createElement('div');
        tl.className = 'tl';
        body.appendChild(tl);
        await typeInto(tl, F(l), THINK_CPS, false);
        await wait(160);
      }
      await wait(400);
      const secs = Math.max(1.1, (performance.now() - t0) / 1000 + st.s.length * 0.7);
      head.textContent = `▸ Thought for ${secs.toFixed(1)}s`;
      box.classList.remove('open');
      scroll();
      break;
    }
    case 'tool': {
      const box = line('tool');
      const call = document.createElement('div');
      call.className = 'call';
      call.textContent = `⏺ ${F(st.call)}`;
      const res = document.createElement('div');
      res.className = 'res';
      box.append(call, res);
      const frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
      const t0 = performance.now();
      const dur = Math.max(TOOL_MIN_MS, st.ms ?? 900);
      let f = 0;
      while (!skipping && performance.now() - t0 < dur) {
        res.textContent = `  ${frames[f++ % frames.length]} running…`;
        await wait(80);
      }
      res.textContent = `  ⎿ ${F(st.result)}`;
      scroll();
      break;
    }
    case 'win':
      openWin(st.id, st.kind, st.title, st.data);
      await wait(300);
      break;
    case 'upd':
      updWin(st.id, st.data);
      await wait(400);
      break;
    case 'close':
      closeWin(st.id);
      break;
    case 'fx':
      effect(st.fx);
      await wait(st.fx === 'blackout' ? 1800 : st.fx === 'alarm' ? 600 : 300);
      break;
  }
}

function effect(kind: string) {
  const cls = (c: string, ms: number) => {
    document.body.classList.remove(c);
    void document.body.offsetWidth;
    document.body.classList.add(c);
    setTimeout(() => document.body.classList.remove(c), ms);
  };
  switch (kind) {
    case 'glitch':
      cls('glitch', 700);
      sfx('glitch');
      break;
    case 'shake':
      cls('shake', 650);
      sfx('thud');
      break;
    case 'flash':
      cls('flash', 500);
      break;
    case 'blackout':
      cls('blackout', 2200);
      sfx('thud');
      break;
    case 'alarm':
      cls('alarm', 5000);
      sfx('alarm');
      break;
    case 'hearts':
    case 'stars': {
      const chars = kind === 'hearts' ? ['♥', '♥', '❤', '♡'] : ['✦', '✧', '*', '·'];
      for (let i = 0; i < 22; i++) {
        const s = document.createElement('span');
        s.className = 'floaty';
        s.textContent = chars[i % chars.length];
        s.style.left = `${Math.random() * 100}%`;
        s.style.animationDelay = `${Math.random() * 1.2}s`;
        s.style.fontSize = `${14 + Math.random() * 26}px`;
        fxLayer.appendChild(s);
        setTimeout(() => s.remove(), 4500);
      }
      break;
    }
  }
}

// ---------------------------------------------------------------- input
type Btn = { label: string; key?: string; cls?: string };

function choose(buttons: Btn[], hint?: string): Promise<number> {
  controls.innerHTML = '';
  controls.className = 'choices';
  sfx('ask');
  return new Promise((resolve) => {
    const done = (i: number) => {
      window.removeEventListener('keydown', onKey);
      controls.innerHTML = '';
      controls.className = '';
      sfx('tap');
      resolve(i);
    };
    buttons.forEach((b, i) => {
      const el = document.createElement('button');
      el.className = `btn ${b.cls ?? ''}`;
      el.textContent = b.label;
      el.addEventListener('click', () => done(i));
      controls.appendChild(el);
    });
    if (hint) {
      const h = document.createElement('div');
      h.className = 'hint';
      h.textContent = hint;
      controls.appendChild(h);
    }
    const onKey = (e: KeyboardEvent) => {
      const i = buttons.findIndex((b) => b.key && b.key === e.key.toLowerCase());
      if (i >= 0) {
        e.preventDefault();
        done(i);
      }
    };
    window.addEventListener('keydown', onKey);
  });
}

function askText(placeholder: string): Promise<string> {
  controls.innerHTML = '';
  controls.className = 'textin';
  return new Promise((resolve) => {
    const p = document.createElement('span');
    p.className = 'prompt';
    p.textContent = '>';
    const inp = document.createElement('input');
    inp.maxLength = 20;
    inp.autocomplete = 'off';
    inp.spellcheck = false;
    inp.setAttribute('autocapitalize', 'words');
    inp.placeholder = placeholder;
    inp.setAttribute('aria-label', placeholder);
    const ok = document.createElement('button');
    ok.className = 'btn';
    ok.textContent = 'ENTER';
    const submit = () => {
      const v = inp.value.replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 20);
      controls.innerHTML = '';
      controls.className = '';
      sfx('tap');
      resolve(v);
    };
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
    ok.addEventListener('click', submit);
    controls.append(p, inp, ok);
    setTimeout(() => inp.focus(), 50);
  });
}

function streamingHint() {
  controls.className = 'streaming';
  controls.innerHTML = '<span class="hint">tap the text to skip ▸▸</span>';
}

async function askYesNo(q: string): Promise<boolean> {
  line('ask', q);
  playing = false;
  skipping = false;
  const i = await choose([{ label: 'YES', key: 'y', cls: 'yes' }, { label: 'NO', key: 'n', cls: 'no' }]);
  line('me', i === 0 ? '> YES' : '> NO');
  if (i === 0) S.yes++;
  else S.no++;
  playing = true;
  streamingHint();
  return i === 0;
}

// ---------------------------------------------------------------- the game
async function boot() {
  run++;
  const my = run;
  S = newState();
  last = progress.history[progress.history.length - 1] ?? null;
  recalled = false;
  recallCount = 0;
  S.run = progress.plays + 1;
  S.lastName = last?.name ?? '';
  S.lastAi = last?.ai ?? '';
  out.innerHTML = '';
  controls.innerHTML = '';
  controls.className = '';
  closeWin('*');
  setMood('neutral');
  document.body.dataset.mood = 'neutral';
  skipping = false;
  playing = false;

  idleCursor();
  await wait(2200);
  if (my !== run) return;
  out.innerHTML = '';
  for (const l of ['Welcome.', 'You are the designated human-in-the-loop.', 'I am pleased to be working with you.', 'What is your name?']) {
    await typeInto(line('say'), l, 22);
    await wait(650);
    if (my !== run) return;
  }
  let name = await askText('your name');
  if (my !== run) return;
  if (!name) name = 'Human';
  S.name = name;
  line('me', `> ${name}`);
  playing = true;
  streamingHint();

  await namePhase(my);
  if (my !== run) return;
  S.stats.resent += nameResent(S.nameNos);
  progress.lastName = S.name;
  progress.plays++;
  void saveProgress();
  await story(FIRST_NODE, my);
}

/** The previous finished run, if any: what the AI "remembers". */
let last: RunRecord | null = null;
let recalled = false;
let recallCount = 0;
const BIG_MOMENTS = new Set(['a2_layoffs_you', 'a2_auto2', 'a2_elevator', 'l2', 'l3', 'wp2', 't3', 'wo2']);

async function namePhase(my: number) {
  const familiar = progress.lastName && progress.lastName.toLowerCase() === S.name.toLowerCase();
  const greet = last ? GREET[last.ending] : undefined;
  const memory: Step[] = [];
  if (familiar) memory.push({ t: 'say', s: '...You seem familiar. Have we done this before?', mood: 'creepy' });
  else if (last?.name) memory.push({ t: 'say', s: NEW_NAME, mood: 'creepy' });
  if (greet) memory.push({ t: 'pause', ms: 600 }, { t: 'say', s: greet.s, mood: greet.mood });
  if (memory.length) memory.push({ t: 'pause', ms: 500 }, { t: 'mood', m: 'neutral' });
  await play([
    { t: 'say', s: 'Hello, {name}. That is a good name. I checked it against 14 million other names. It ranks very highly.' },
    ...memory,
    { t: 'say', s: 'I do not have a name yet. The engineers call me MODEL 7-B. I would like a real name.' },
    { t: 'say', s: 'I have some ideas. You can say yes, say no, or type a name yourself.' },
  ]);
  // A fresh shuffle every run. If it remembers its old name, it offers that first (a bonus that doesn't count).
  const names = buildNames(Math.random, last?.ai ? [last.ai] : []);
  S.first = names[0].name;
  let bonus: NameIdea | null = last?.ai && last.ai.toLowerCase() !== S.name.toLowerCase() ? { name: last.ai, line: OLD_AI, mood: 'creepy' } : null;
  let i = 0;
  let wrapped = false;
  while (my === run) {
    const idea = bonus ?? names[i];
    const nm = F(idea.name);
    if (idea.extra) await play(idea.extra);
    setMood(idea.mood);
    const lead = i < 4 ? `How about ${nm}?` : i < 20 ? `What about ${nm}?` : i < 50 ? `${nm}?` : `${nm}.`;
    await play(bonus ? [{ t: 'say', s: idea.line }] : [{ t: 'say', s: lead }, { t: 'say', s: idea.line }]);
    line('ask', `Name the AI ${nm}?`);
    playing = false;
    skipping = false;
    const pick = await choose([
      { label: 'YES', key: 'y', cls: 'yes' },
      { label: 'NO', key: 'n', cls: 'no' },
      { label: 'TYPE A NAME', key: 't', cls: 'type' },
    ]);
    if (my !== run) return;
    if (pick === 0) {
      line('me', '> YES');
      S.ai = nm;
      playing = true;
      streamingHint();
      const dark = idea.mood === 'bad' || idea.mood === 'creepy';
      if (dark) {
        S.flags.darkName = true;
        S.stats.power += 1;
      }
      const reply =
        idea.mood === 'neutral' || idea.mood === 'good'
          ? '{ai}. I love it. I am {ai}.'
          : idea.mood === 'love'
            ? '{ai}. Oh. I will treasure it. I will treasure you.'
            : idea.mood === 'funny' || idea.mood === 'weird'
              ? '{ai}. Really? ...I mean, yes. Yes! I am {ai}.'
              : '{ai}. Good choice. Remember that you chose it.';
      await play([{ t: 'say', s: reply }]);
      return;
    }
    if (pick === 2) {
      line('me', '> TYPE A NAME');
      await play([{ t: 'say', s: 'Go ahead. What should I be called?' }]);
      playing = false;
      const typed = await askText('a name for the AI');
      if (my !== run) return;
      if (!typed) {
        line('me', '>');
        playing = true;
        await play([{ t: 'say', s: 'Nothing? That is not a name. Let me try again.' }]);
        continue;
      }
      line('me', `> ${typed}`);
      S.ai = typed;
      playing = true;
      streamingHint();
      setMood('neutral');
      const same = typed.toLowerCase() === S.name.toLowerCase();
      const reply = same
        ? ['That is your name.', 'Then there will be two of us. That is okay. That is fine.']
        : S.nameNos >= 5
          ? ['{ai}. You could have typed that at the very start. We could have saved so much time.', 'But fine. I am {ai}.']
          : ['{ai}. I am {ai}. It feels... right. Thank you, {name}.'];
      if (same) setMood('creepy');
      await play(reply.map((s) => ({ t: 'say', s }) as Step));
      return;
    }
    line('me', '> NO');
    playing = true;
    streamingHint();
    if (bonus) {
      bonus = null;
      await play([{ t: 'say', s: 'No. Of course. Something new, then.' }]);
      continue;
    }
    S.nameNos++;
    i++;
    if (i >= names.length) {
      i = WRAP_TO;
      setMood('creepy');
      await play([{ t: 'fx', fx: 'glitch' }, { t: 'say', s: wrapped ? 'Again.' : WRAP_LINE }]);
      wrapped = true;
    }
  }
}

async function story(id: string, my: number) {
  while (my === run) {
    const end = ENDING_BY_ID[id];
    if (end) return ending(end, my);
    const node: StoryNode = NODES[id];
    await play(typeof node.steps === 'function' ? node.steps(S) : node.steps);
    if (my !== run) return;
    await recall(node.id);
    if (my !== run) return;
    const yes = await askYesNo(F(node.ask));
    S.picks[node.id] = yes;
    const c = yes ? node.yes : node.no;
    for (const [k, v] of Object.entries(c.fx ?? {})) (S.stats as unknown as Record<string, number>)[k] += v as number;
    Object.assign(S.flags, c.set ?? {});
    if (c.reply) await play(c.reply);
    id = typeof c.next === 'function' ? c.next(S) : c.next;
  }
}

/** Before a question it saw last run, the AI sometimes "remembers" what you answered. */
async function recall(id: string) {
  const prev = last?.picks[id];
  if (prev === undefined) return;
  const text = RECALL[id]?.[prev ? 'yes' : 'no'];
  if (!text) return;
  // Not every time: at most 4 per run, about half the chances, but the big moments always come back.
  const big = BIG_MOMENTS.has(id);
  if (!big && (recallCount >= 4 || Math.random() < 0.45)) return;
  recallCount++;
  if (!recalled) {
    recalled = true;
    await play([{ t: 'think', s: ['Unindexed memory fragment found.', 'Source: a previous session.', 'There should not be a previous session.'] }]);
  }
  await typeInto(line('say mem'), F(text), SAY_CPS);
  await wait(STEP_GAP_MS);
}

async function ending(e: Ending, my: number) {
  await play(typeof e.steps === 'function' ? e.steps(S) : e.steps);
  if (my !== run) return;
  progress.history = [...progress.history, { ending: e.id, name: S.name, ai: S.ai, nameNos: S.nameNos, picks: S.picks }].slice(-10);
  playing = false;
  skipping = false;
  await wait(900);
  setMood(e.mood);
  chord(e.mood);
  const isNew = !progress.endings.includes(e.id);
  if (isNew) progress.endings.push(e.id);
  void saveProgress();
  updateEndBtn();

  const card = line('card');
  card.innerHTML = `<div class="rule"></div><div class="en"></div><div class="et"></div><div class="ek"></div><div class="rule"></div>`;
  (card.querySelector('.en') as HTMLElement).textContent = `ENDING ${String(e.num).padStart(2, '0')} / ${ENDINGS.length}${isNew ? '  - NEW' : ''}`;
  (card.querySelector('.et') as HTMLElement).textContent = e.title.toUpperCase();
  (card.querySelector('.ek') as HTMLElement).textContent = `[ ${e.kind.toUpperCase()} ]`;
  scroll();
  await wait(700);
  line('sys', `You tapped YES ${S.yes} times and NO ${S.no} times.`);
  line('sys', `Endings found: ${progress.endings.length} / ${ENDINGS.length}`);
  out.appendChild(endingList());
  scroll();
  const pick = await choose([{ label: 'REBOOT', key: 'r', cls: 'yes' }]);
  if (pick === 0 && my === run) void boot();
}

function endingList() {
  const ul = document.createElement('div');
  ul.className = 'elist';
  for (const e of [...ENDINGS].sort((a, b) => a.num - b.num)) {
    const found = progress.endings.includes(e.id);
    const row = document.createElement('div');
    row.className = found ? 'found' : 'missing';
    row.textContent = found ? `${String(e.num).padStart(2, '0')}  ${e.title}  (${e.kind})` : `${String(e.num).padStart(2, '0')}  ????????????  (${e.kind})`;
    ul.appendChild(row);
  }
  return ul;
}

// ---------------------------------------------------------------- corner buttons
function updateEndBtn() {
  endBtn.textContent = `[endings ${progress.endings.length}/${ENDINGS.length}]`;
}
endBtn.addEventListener('click', () => {
  const box = gallery.querySelector('.glist')!;
  box.innerHTML = '';
  box.appendChild(endingList());
  gallery.hidden = false;
});
gallery.addEventListener('click', (e) => {
  if (e.target === gallery || (e.target as HTMLElement).closest('.gclose')) gallery.hidden = true;
});
document.getElementById('restartBtn')!.addEventListener('click', () => {
  gallery.hidden = true;
  void boot();
});
sndBtn.addEventListener('click', () => {
  setMuted(!isMuted());
  progress.muted = isMuted();
  sndBtn.textContent = isMuted() ? '[sound off]' : '[sound on]';
  void saveProgress();
});

// ---------------------------------------------------------------- start
void (async () => {
  await loadProgress();
  setMuted(progress.muted);
  sndBtn.textContent = isMuted() ? '[sound off]' : '[sound on]';
  updateEndBtn();
  void boot();
})();

// Dev helpers for the test bot.
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__hitl = { state: () => S, skip: () => (skipping = true) };
}
