import type { MinigameKind } from './minigames';

/**
 * Job registry for the open city (see docs/BUILD_PLAN.md).
 * Story jobs are the 15 levels in levels.ts (district = act). Side jobs are listed here; their
 * maps live in sidelevels.ts (same ids). The finale is its own campaign.
 */
export type BountyKind =
  | 'solo' // win with no echoes
  | 'ghost' // never seen by a guard (live run or echoes)
  | 'moves' // win in at most `param` moves (echo steps count)
  | 'time' // win in at most `param` seconds
  | 'nogear' // win without using gear
  | 'clean'; // lift no purses / take no optional loot

export interface Bounty {
  id: string;
  kind: BountyKind;
  param?: number;
  reward: number;
  label: string;
}

export interface SideJobMeta {
  id: string;
  district: 0 | 1 | 2 | 3;
  title: string;
  blurb: string;
  reward: number; // cash for the first clear
  bounties: Bounty[];
  evidence?: { id: string; name: string };
  /** Must buy this tip from Gus before the job shows on the board. */
  tipPrice?: number;
  /** Gus only offers the tip once this story chapter has been seen. */
  tipAfter?: string;
  minigame?: MinigameKind;
  /** Free gear handed over for this job the first time (teaches the item). */
  gift?: 'smoke' | 'noise' | 'pick' | 'shoes';
}

export const DISTRICTS = ['The Market', 'The Docks', 'The Manor', 'The Vault'];

export const SIDE_JOBS: SideJobMeta[] = [
  {
    id: 'side-errand',
    district: 0,
    title: 'An Errand for Gus',
    blurb: 'Gus wants three purses lifted from three very rich, very careless shoppers. No questions.',
    reward: 120,
    bounties: [
      { id: 'solo', kind: 'solo', reward: 60, label: 'No echoes' },
      { id: 'fast', kind: 'time', param: 45, reward: 50, label: 'Under 0:45' },
    ],
  },
  {
    id: 'side-cleaners',
    district: 0,
    title: "The Cleaner's Log",
    blurb: "The cleaning company keeps a sign-in book for the bank's night shift. Gus thinks it's worth a look.",
    reward: 150,
    tipPrice: 100,
    tipAfter: 'ch2', // Ines and the night shift come up in Chapter 2
    evidence: { id: 'cleaners-log', name: "The cleaners' sign-in book" },
    bounties: [
      { id: 'ghost', kind: 'ghost', reward: 80, label: 'Never seen' },
      { id: 'moves', kind: 'moves', param: 40, reward: 60, label: '40 moves or fewer' },
    ],
  },
  {
    id: 'side-cargo',
    district: 1,
    title: 'Cargo Run',
    blurb: "A crate of watches nobody declared. Gus's buyer wants it gone before the morning shift. Here, take a smoke bomb.",
    reward: 180,
    gift: 'smoke',
    bounties: [
      { id: 'nogear', kind: 'nogear', reward: 80, label: 'No gear' },
      { id: 'fast', kind: 'time', param: 60, reward: 60, label: 'Under 1:00' },
    ],
  },
  {
    id: 'side-harbor',
    district: 1,
    title: 'Harbor Records',
    blurb: "The harbor master's log for the weeks after the money went missing. It's in a locked cabinet. Bring a light touch.",
    reward: 200,
    tipPrice: 150,
    minigame: 'lockpick',
    evidence: { id: 'harbor-log', name: "The harbor master's log" },
    bounties: [
      { id: 'ghost', kind: 'ghost', reward: 100, label: 'Never seen' },
      { id: 'solo', kind: 'solo', reward: 80, label: 'No echoes' },
    ],
  },
  {
    id: 'side-garden',
    district: 2,
    title: 'Garden Party',
    blurb: "Holden's garden party. Champagne, string quartet, and guests who never check their coats. A noisemaker helps.",
    reward: 240,
    gift: 'noise',
    bounties: [
      { id: 'clean', kind: 'clean', reward: 90, label: 'Only the marked guests' },
      { id: 'moves', kind: 'moves', param: 45, reward: 70, label: '45 moves or fewer' },
    ],
  },
  {
    id: 'side-wallsafe',
    district: 2,
    title: 'The Wall Safe',
    blurb: "Behind the painting in Holden's dressing room: a two-dial wall safe, and a page torn from his private ledger.",
    reward: 260,
    tipPrice: 200,
    minigame: 'echosafe',
    evidence: { id: 'ledger-page', name: "A page of Holden's private ledger" },
    bounties: [
      { id: 'ghost', kind: 'ghost', reward: 120, label: 'Never seen' },
      { id: 'nogear', kind: 'nogear', reward: 90, label: 'No gear' },
    ],
  },
  {
    id: 'side-deposits',
    district: 3,
    title: 'Night Deposits',
    blurb: 'The night-deposit chute fills up by midnight. Three bags, one guard who never stops pacing, one lockpick.',
    reward: 300,
    gift: 'pick',
    bounties: [
      { id: 'solo', kind: 'solo', reward: 120, label: 'No echoes' },
      { id: 'fast', kind: 'time', param: 75, reward: 90, label: 'Under 1:15' },
    ],
  },
  {
    id: 'side-alarmlogs',
    district: 3,
    title: 'Alarm Logs',
    blurb: "The alarm company keeps every code ever entered. Holden's code, 2:04 a.m., the night of the theft. Get past the panel.",
    reward: 320,
    tipPrice: 250,
    minigame: 'panel',
    evidence: { id: 'alarm-log', name: 'The alarm log: his code, 2:04 a.m.' },
    bounties: [
      { id: 'ghost', kind: 'ghost', reward: 140, label: 'Never seen' },
      { id: 'moves', kind: 'moves', param: 50, reward: 100, label: '50 moves or fewer' },
    ],
  },
];

/** Required evidence, earned from story jobs. */
export const STORY_EVIDENCE: { id: string; name: string; after: string }[] = [
  { id: 'deposit-slip', name: 'A forged deposit slip', after: 'market-3' },
  { id: 'manifest', name: 'The shipping manifest, signed "C.H."', after: 'docks-2' },
  { id: 'box-key', name: 'Box 1147 and a wax key', after: 'manor-study' },
  { id: 'gala-plan', name: "The plan for Founders' Night", after: 'vault-1' },
];

export const RUTH_FEE = 2500;

/** Daily contract modifiers applied to a story job. */
export interface DailyContract {
  day: string; // UTC yyyy-mm-dd
  levelId: string;
  bounty: Bounty;
}

export const sideJob = (id: string) => SIDE_JOBS.find((j) => j.id === id);
