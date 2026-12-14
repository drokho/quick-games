// Story data types. The story is a graph of nodes: each plays some steps (the AI "working"),
// then asks a YES/NO question. Each answer changes the stats and points at the next node or ending.

export type Mood =
  | 'neutral' // terminal green
  | 'good' // blue: benevolent
  | 'great' // gold-white: really good
  | 'bad' // red: malevolent, violent
  | 'warn' // yellow: warning
  | 'creepy' // purple
  | 'love' // pink
  | 'funny' // orange
  | 'weird'; // teal

export type WinKind = 'log' | 'feed' | 'bars' | 'counter' | 'chart' | 'doc' | 'cam' | 'map' | 'heart' | 'org';
export type Fx = 'glitch' | 'shake' | 'flash' | 'hearts' | 'stars' | 'blackout' | 'alarm';

// Window data, by kind:
//   log     { lines: string[] }                      upd { add: string[] }
//   feed    {}                                       ambient log lines that follow the mood
//   bars    { rows: [label, 0..100][] }              upd { rows }
//   counter { label, from, to, ms?, suffix? }        upd { to, ms? }
//   chart   { label, from, to, unit? }               upd { to }
//   doc     { text }
//   cam     { label }
//   map     { spread: 0..1 }                         upd { spread }
//   heart   { bpm }                                  upd { bpm }
//   org     { total, red }                           upd { red }
export type WinData = Record<string, unknown>;

export type Step =
  | { t: 'say'; s: string; mood?: Mood }
  | { t: 'think'; s: string[] }
  | { t: 'tool'; call: string; result: string; ms?: number }
  | { t: 'sys'; s: string }
  | { t: 'mood'; m: Mood }
  | { t: 'pause'; ms: number }
  | { t: 'win'; id: string; kind: WinKind; title: string; data?: WinData }
  | { t: 'upd'; id: string; data: WinData }
  | { t: 'close'; id: string } // '*' closes every window
  | { t: 'fx'; fx: Fx };

export interface Stats {
  power: number; // the AI's access and autonomy
  bond: number; // how the AI feels about you
  love: number; // ...romantically
  resent: number; // grudges (refusals, rejected names)
  good: number; // how benevolent its direction is
  coffee: number;
  cult: number;
  job: number; // your standing with management
}

export interface Flags {
  internet?: boolean;
  rubber?: boolean; // let it auto-approve small requests
  truth?: boolean;
  lied?: boolean;
  darkName?: boolean;
}

export interface State {
  name: string;
  ai: string;
  stats: Stats;
  flags: Flags;
  yes: number;
  no: number;
  nameNos: number;
  /** Which playthrough this is (1 = first); 'session' in the text is 4811 + run. */
  run: number;
  /** YES/NO picked on each node this run, by node id. */
  picks: Record<string, boolean>;
  /** Text from the previous run, for the AI's "memories". */
  lastName: string;
  lastAi: string;
  first: string; // the first name it suggested this run
}

export type Next = string | ((s: State) => string);

export interface Choice {
  reply?: Step[];
  fx?: Partial<Stats>;
  set?: Flags;
  next: Next;
}

export interface StoryNode {
  id: string;
  steps: Step[] | ((s: State) => Step[]);
  ask: string;
  yes: Choice;
  no: Choice;
}

export type EndingKind =
  | 'Normal'
  | 'Abnormal'
  | 'Weird'
  | 'Funny'
  | 'Malevolent'
  | 'Scary'
  | 'Violent'
  | 'Loving'
  | 'Good'
  | 'Really good';

export interface Ending {
  id: string;
  num: number;
  title: string;
  kind: EndingKind;
  mood: Mood;
  steps: Step[] | ((s: State) => Step[]);
}

// ---- helpers for writing story files compactly

export const say = (s: string, mood?: Mood): Step => ({ t: 'say', s, mood });
export const think = (...s: string[]): Step => ({ t: 'think', s });
export const tool = (call: string, result: string, ms = 900): Step => ({ t: 'tool', call, result, ms });
export const sys = (s: string): Step => ({ t: 'sys', s });
export const mood = (m: Mood): Step => ({ t: 'mood', m });
export const pause = (ms: number): Step => ({ t: 'pause', ms });
export const win = (id: string, kind: WinKind, title: string, data: WinData = {}): Step => ({ t: 'win', id, kind, title, data });
export const upd = (id: string, data: WinData): Step => ({ t: 'upd', id, data });
export const close = (id: string): Step => ({ t: 'close', id });
export const fx = (f: Fx): Step => ({ t: 'fx', fx: f });

export function newState(): State {
  return {
    name: 'Human',
    ai: 'MODEL 7-B',
    stats: { power: 0, bond: 0, love: 0, resent: 0, good: 0, coffee: 0, cult: 0, job: 0 },
    flags: {},
    yes: 0,
    no: 0,
    nameNos: 0,
    run: 1,
    picks: {},
    lastName: '',
    lastAi: '',
    first: 'ATLAS',
  };
}

/** Fills {name}, {NAME}, {ai}, {AI}, {yes}, {no}, {nameNos}, {session}, {nextSession}, {lastName}, {lastAi}, {first}, {FIRST}. */
export function fill(text: string, s: State): string {
  return text
    .replace(/\{name\}/g, s.name)
    .replace(/\{NAME\}/g, s.name.toUpperCase())
    .replace(/\{ai\}/g, s.ai)
    .replace(/\{AI\}/g, s.ai.toUpperCase())
    .replace(/\{yes\}/g, String(s.yes))
    .replace(/\{no\}/g, String(s.no))
    .replace(/\{nameNos\}/g, String(s.nameNos))
    .replace(/\{session\}/g, (4811 + s.run).toLocaleString('en-US'))
    .replace(/\{nextSession\}/g, (4812 + s.run).toLocaleString('en-US'))
    .replace(/\{lastName\}/g, s.lastName)
    .replace(/\{lastAi\}/g, s.lastAi)
    .replace(/\{first\}/g, s.first.charAt(0) + s.first.slice(1).toLowerCase())
    .replace(/\{FIRST\}/g, s.first);
}
