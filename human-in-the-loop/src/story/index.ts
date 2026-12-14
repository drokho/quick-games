import type { StoryNode } from './types';
import { ACT1 } from './act1';
import { ACT2 } from './act2';
import { ACT3 } from './act3';
export { ENDINGS, ENDING_BY_ID } from './endings';
export { buildNames, NORMAL, WRAP_TO, WRAP_LINE } from './names';
export { GREET, RECALL, NEW_NAME, OLD_AI, type RunRecord } from './memory';
export { FEEDS } from './feeds';

export const NODES: Record<string, StoryNode> = Object.fromEntries([...ACT1, ...ACT2, ...ACT3].map((n) => [n.id, n]));
export const FIRST_NODE = 'a1_email';

/** Grudges from rejected names: every few NOs after the 4th adds one, up to 4. */
export const nameResent = (nameNos: number) => (nameNos <= 4 ? 0 : Math.min(4, Math.ceil((nameNos - 4) / 4)));
