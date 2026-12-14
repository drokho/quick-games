// Text speeds, shared by the game and the story checker's time estimates.
export const SAY_CPS = 40; // characters per second for the AI's words
export const THINK_CPS = 140; // reasoning lines rush by
export const SYS_CPS = 60;
export const TOOL_MIN_MS = 500;
export const STEP_GAP_MS = 260; // pause between steps
export const DECIDE_S = 3; // rough time a player takes to read the question and tap

import type { Step } from './story/types';

/** Rough seconds a list of steps takes to play (for the checker). */
export function stepsSeconds(steps: Step[]): number {
  let ms = 0;
  for (const st of steps) {
    ms += STEP_GAP_MS;
    if (st.t === 'say') ms += (st.s.length / SAY_CPS) * 1000 + 350;
    else if (st.t === 'think') ms += (st.s.join(' ').length / THINK_CPS) * 1000 + 600;
    else if (st.t === 'tool') ms += Math.max(TOOL_MIN_MS, st.ms ?? 900) + 300;
    else if (st.t === 'sys') ms += (st.s.length / SYS_CPS) * 1000 + 300;
    else if (st.t === 'pause') ms += st.ms;
  }
  return ms / 1000;
}
