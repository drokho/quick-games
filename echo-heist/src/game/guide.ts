/**
 * "How it works": the always-available guide (the "?" on the hub top bars), and the hideout's
 * next-step nudge. Everything here reads live state.
 */
import Phaser from 'phaser';
import { COLORS, makeButton, txt } from './ui';
import { u } from './view';
import { LEVELS } from './levels';
import { DISTRICTS, RUTH_FEE, STORY_EVIDENCE } from './jobs';
import { cash, economy, hasTip } from './economy';
import { CONTRACT_REWARD, FENCE_MAX, LETTER_CASH, STREAK_MAX, STREAK_STEP } from './daily';
import {
  BONUS_EVIDENCE,
  bonusEvidenceCount,
  cleared,
  districtOpen,
  FINALE_IDS,
  finaleCleared,
  finaleNextStage,
  finaleUnlocked,
  fmtCash,
  foundersKnown,
  nextStoryIndex,
  sideCleared,
  sideJobs,
  sideJobVisible,
  storyEvidenceCount,
} from './hub';
import { closeModal, openModal, type Ctr } from './hubui';
import { replayTour } from './walkthrough';

export interface Nudge {
  /** One line for the hideout. */
  text: string;
  /** Where the player should tap. */
  go: 'city' | 'ruth' | 'caseboard' | 'none';
}

/** The single most useful next thing to do, from real state. */
export function nextStep(): Nudge {
  if (finaleCleared()) return { text: 'Case closed. Mom is home, and Sunday dinner is at the kitchen table now.', go: 'none' };
  if (finaleUnlocked()) {
    const st = finaleNextStage();
    return {
      text: st > 0 ? `Founders' Night: stage ${st + 1} of ${FINALE_IDS.length}. It's in THE CITY.` : "Founders' Night is ready. Gear up at Gus's, then find it in THE CITY.",
      go: 'city',
    };
  }
  const ni = nextStoryIndex();
  if (ni !== null) {
    const l = LEVELS[ni];
    if (ni === 0) return { text: `Start with THE CITY: ${DISTRICTS[0]}, story job 1, "${l.title}".`, go: 'city' };
    return { text: `Next story job: ${l.title} (${DISTRICTS[l.act]}, ${ni + 1} of ${LEVELS.length}).`, go: 'city' };
  }
  // every story job done: the required evidence is pinned; the fee is what's left
  if (storyEvidenceCount() < STORY_EVIDENCE.length) return { text: 'New evidence is waiting on the Case Board.', go: 'caseboard' };
  if (!economy().ruthPaid) {
    if (cash() >= RUTH_FEE)
      return { text: foundersKnown() ? `You have Ruth's ${fmtCash(RUTH_FEE)}. Tap RUTH and pay her: that opens Founders' Night.` : `You have Ruth's ${fmtCash(RUTH_FEE)}. Tap RUTH and pay her.`, go: 'ruth' };
    const side = sideTip();
    return { text: `Ruth needs ${fmtCash(RUTH_FEE)}; you have ${fmtCash(cash())}. ${side}`, go: 'city' };
  }
  // (can't happen without Chapter 7, but never name Founders' Night before it)
  if (!foundersKnown()) return { text: 'Ruth has what she needs. Check the Case Board.', go: 'caseboard' };
  return { text: "Founders' Night is ready. Find it in THE CITY.", go: 'city' };
}

/** A concrete way to earn: an open side job not yet cleared, or a tip worth buying. */
function sideTip() {
  for (let d = 0; d < DISTRICTS.length; d++) {
    if (!districtOpen(d)) continue;
    const j = sideJobs(d).find((s) => sideJobVisible(s) && !sideCleared(s));
    if (j) return `Try the side job "${j.title}" (${DISTRICTS[d]}).`;
  }
  for (let d = 0; d < DISTRICTS.length; d++) {
    const j = sideJobs(d).find((s) => s.tipPrice && !hasTip(s.id));
    if (j && districtOpen(d)) return `Buy Gus's tip for a side job in ${DISTRICTS[d]}: it has bonus evidence.`;
  }
  return 'Side job bounties, the daily contract and the fence all pay.';
}

const GLOSSARY: [string, string][] = [
  ['Echoes', 'Rewind the watch and your last run keeps going as an echo, repeating every step. Echoes stand on plates, block shoppers and draw guards while you take the bag. Fewer echoes, more stars.'],
  ['Story jobs', `The ${LEVELS.length} jobs that tell the story, in order. No gear, ever ("Bring nothing. You didn't."). Stars pay cash.`],
  ['Side jobs', 'Extra jobs on each district board. They pay once, plus bounties, and you can bring up to 3 pieces of gear.'],
  ['Gear', "Smoke bombs, noisemakers, lockpicks and soft shoes from Gus. One use each, only in side jobs and Founders' Night."], // swapped in glossary() before Chapter 7
  ['Bounties', 'Optional goals on a side job (no echoes, never seen, under a time). Each pays once.'],
  ['Tips', "Gus sells tips that put hidden side jobs on the board. Those hold the bonus evidence."],
  ['Evidence', `${STORY_EVIDENCE.length} required pieces come from story jobs. ${BONUS_EVIDENCE.length} bonus pieces (from tipped side jobs) make the case stronger.`],
  ['Daily contract', `One of your old story jobs with one extra condition. New every day, ${fmtCash(CONTRACT_REWARD)}.`],
  ['Streak', `Come back each day: +${fmtCash(STREAK_STEP)} a day in a row, up to +${fmtCash(STREAK_MAX)}. One missed day is forgiven.`],
  ['Letters', `A letter from Mom in Larkhill each day, with ${fmtCash(LETTER_CASH)} folded in.`],
  ['The fence', `Leave up to ${fmtCash(FENCE_MAX)} with Gus overnight; tomorrow you collect half again.`],
  ['Hints', "\"A spare note\" draws the path through a story job: your first echo's walk, if it needs one. Watch a short video for one, or buy a pack."],
];
const PER_PAGE = 6;
const PAGES = 1 + Math.ceil(GLOSSARY.length / PER_PAGE);

/** The guide. `tour` names the tour REPLAY TOUR restarts (the scene restarts to run it). */
export function openGuide(scene: Phaser.Scene, opts: { tour?: string; page?: number } = {}) {
  const page = opts.page ?? 0;
  openModal(
    scene,
    (c, left, top, w) => {
      const ip = u(20);
      let y = top + ip;
      c.add(txt(scene, left + w - ip, y + u(4), `${page + 1} / ${PAGES}`, 12, COLORS.dim, { bold: true, spacing: 1 }).setOrigin(1, 0));
      const h = txt(scene, left + ip, y, page === 0 ? 'How it works' : 'Words to know', 26, COLORS.goldText, { serif: true, bold: true });
      c.add(h);
      y += h.height + u(8);
      y = page === 0 ? path(scene, c, left + ip, y, w - 2 * ip) : glossary(scene, c, left + ip, y, w - 2 * ip, page - 1);
      y += u(14);
      // buttons: ◀ [REPLAY TOUR | CLOSE] ▶
      const bh = u(44);
      const aw = u(52);
      const mid = w - 2 * ip - 2 * aw - u(16);
      c.add(makeButton(scene, left + ip + aw / 2, y + bh / 2, aw, bh, '', 'ghost', () => openGuide(scene, { ...opts, page: (page + PAGES - 1) % PAGES }), { icon: 'left', iconOnly: true }));
      c.add(makeButton(scene, left + w - ip - aw / 2, y + bh / 2, aw, bh, '', 'ghost', () => openGuide(scene, { ...opts, page: (page + 1) % PAGES }), { icon: 'right', iconOnly: true }));
      if (opts.tour && page === 0) {
        const bw = (mid - u(8)) / 2;
        const x0 = left + ip + aw + u(8);
        c.add(makeButton(scene, x0 + bw / 2, y + bh / 2, bw, bh, 'REPLAY TOUR', 'plain', () => {
          closeModal(scene);
          replayTour(opts.tour!);
          scene.scene.restart();
        }, { fontSize: u(16) }));
        c.add(makeButton(scene, x0 + bw + u(8) + bw / 2, y + bh / 2, bw, bh, 'CLOSE', 'primary', () => closeModal(scene), { fontSize: u(16) }));
      } else {
        c.add(makeButton(scene, left + w / 2, y + bh / 2, mid, bh, 'CLOSE', 'primary', () => closeModal(scene), { fontSize: u(16) }));
      }
      return y + bh + ip - top;
    },
    { w: u(420) },
  );
}

function path(scene: Phaser.Scene, c: Ctr, x: number, y: number, w: number) {
  const intro = txt(scene, x, y, "Mom is serving nine years for a theft she didn't commit. To get her out:", 15, COLORS.text, { wrap: w });
  c.add(intro);
  y += intro.height + u(12);
  const storyDone = LEVELS.filter((l) => cleared(l.id)).length;
  const ev = storyEvidenceCount();
  const paid = economy().ruthPaid;
  const known = foundersKnown();
  const steps: [boolean, string, string][] = [
    [storyDone === LEVELS.length, 'Follow the notes.', `Play the story jobs in THE CITY. (${storyDone}/${LEVELS.length})`],
    [ev === STORY_EVIDENCE.length, 'Pin the proof', `on the Case Board. (${ev}/${STORY_EVIDENCE.length})`],
    [paid, `Save ${fmtCash(RUTH_FEE)}`, paid ? "Ruth's filing fee: paid." : `for Ruth's filing fee. (You have ${fmtCash(cash())}.)`],
    known
      ? [finaleCleared(), "Pull Founders' Night.", finaleCleared() ? 'Done. Mom is home.' : finaleUnlocked() ? 'Ready: it is in THE CITY. Bring gear.' : 'Opens once 2 and 3 are done.']
      : [false, '???', "The notes haven't said yet."],
  ];
  steps.forEach(([done, head, note], i) => {
    const mark = txt(scene, x, y, done ? '✓' : `${i + 1}.`, 17, done ? COLORS.goldText : COLORS.echoText, { bold: true });
    const t1 = txt(scene, x + u(26), y, head, 17, done ? COLORS.dim : COLORS.text, { bold: true, wrap: w - u(26) });
    const t2 = txt(scene, x + u(26), y + t1.height + u(1), note, 14, COLORS.dim, { wrap: w - u(26) });
    c.add([mark, t1, t2]);
    y += t1.height + t2.height + u(10);
  });
  const bonus = txt(scene, x, y, `Bonus evidence: ${bonusEvidenceCount()}/${BONUS_EVIDENCE.length} (tips from Gus open the side jobs that hold it).`, 14, COLORS.echoText, { wrap: w });
  c.add(bonus);
  y += bonus.height + u(12);
  const now = txt(scene, x, y, `RIGHT NOW: ${nextStep().text}`, 15, COLORS.goldText, { bold: true, wrap: w });
  c.add(now);
  return y + now.height;
}

function glossary(scene: Phaser.Scene, c: Ctr, x: number, y: number, w: number, p: number) {
  for (const [term, full] of GLOSSARY.slice(p * PER_PAGE, p * PER_PAGE + PER_PAGE)) {
    const body = term === 'Gear' && !foundersKnown() ? 'Smoke bombs, noisemakers, lockpicks and soft shoes from Gus. One use each, only in side jobs, never in the jobs in the notes.' : full;
    const t = txt(scene, x, y, term.toUpperCase(), 13, COLORS.goldText, { bold: true, spacing: 1.5 });
    const b = txt(scene, x, y + t.height + u(1), body, 14, COLORS.text, { wrap: w });
    c.add([t, b]);
    y += t.height + b.height + u(10);
  }
  return y;
}
