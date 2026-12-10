import Phaser from 'phaser';
import { COLORS, echoPips, makeButton, starString, txt, isDuplicatePress } from '../game/ui';
import { u } from '../game/view';
import { playMusic, sfx } from '../game/audio';
import { getProgress } from '../game/save';
import { buyTip, cash, economy, hasEvidence, hasTip } from '../game/economy';
import { DISTRICTS, STORY_EVIDENCE, type SideJobMeta } from '../game/jobs';
import { contractDone, todaysContract } from '../game/daily';
import { LEVELS } from '../game/levels';
import {
  bountiesDone,
  districtCleared,
  districtOpen,
  FINALE_IDS,
  finaleCleared,
  finaleNextStage,
  finaleUnlocked,
  fmtCash,
  foundersKnown,
  holdenKnown,
  holdenSuspected,
  sideCleared,
  sideJobVisible,
  sideJobs,
  storyJobs,
  storyUnlocked,
  syncEvidence,
} from '../game/hub';
import { startJob, type CityData } from '../game/flow';
import { bannerImage, closeModal, markDirty, modalOpen, openModal, restartOnResize, rowButton, toast, topBar } from '../game/hubui';
import { openContract, openRuth, openSideJob } from '../game/hubModals';
import { runTour, type TourStep } from '../game/walkthrough';
import { openGuide } from '../game/guide';

const BLURBS = [
  'Your turf. Covered stalls, careless shoppers, and a fruit seller who knows everyone.',
  'Cranes, crates and a shipping office nobody locks properly.',
  "Conrad Holden's house. Ballroom, study, and a file with your family's name on it.",
  "Holden & Rowe Bank. Founders' Night is the one way in.",
];
/** Neutral blurbs until the story has said more (docs/STORYBOARD.md Part 3). */
function blurbFor(d: number) {
  if (d === 2 && !holdenSuspected()) return 'The big houses on the hill.';
  if (d === 2 && !holdenKnown()) return "Conrad Holden's house. Ballroom, study, and whatever C.H. keeps in them.";
  if (d === 3 && !foundersKnown()) return 'Holden & Rowe Bank, downtown. Where Mom used to work.';
  return BLURBS[d];
}

/** The city: four districts (overview), or one district's job board. */
export default class CityScene extends Phaser.Scene {
  private d: CityData = {};
  private storyRows: Phaser.GameObjects.GameObject[] = [];
  private sideRows: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('city');
  }

  init(d: CityData) {
    this.d = d ?? {};
  }

  create() {
    this.cameras.main.setBackgroundColor(COLORS.bg).fadeIn(220, 0, 0, 0);
    playMusic('theme', this);
    syncEvidence();
    if (this.d.district !== undefined && districtOpen(this.d.district)) this.board(this.d.district);
    else this.overview();
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modalOpen(this)) closeModal(this);
      else this.back();
    });
    restartOnResize(this);
  }

  private back() {
    if (this.d.district !== undefined) this.scene.restart({});
    else this.scene.start('hideout');
  }

  // ---------------------------------------------------------------- overview
  private overview() {
    const W = this.scale.width;
    const H = this.scale.height;
    const bar = topBar(this, 'The City', () => this.back(), { help: () => openGuide(this, { tour: 'city' }) });
    void bar;
    const pad = u(12);
    const wide = W > H * 1.1;
    const gap = u(10);
    const top = bar.bottom + u(4);
    // Founders' Night has no row until Chapter 7 has named it
    const showFin = foundersKnown();
    const finH = showFin ? u(54) : 0;
    const conH = todaysContract() ? u(44) : 0;
    const gridH = H - top - pad - (finH ? finH + gap : 0) - (conH ? conH + gap : 0);
    const cols = wide ? 2 : 1;
    const rows = 4 / cols;
    const cw = (W - 2 * pad - (cols - 1) * gap) / cols;
    const ch = (gridH - (rows - 1) * gap) / rows;
    const cards = DISTRICTS.map((name, d) => {
      const x = pad + (d % cols) * (cw + gap);
      const y = top + Math.floor(d / cols) * (ch + gap);
      return this.districtCard(d, name, x, y, cw, ch);
    });
    let conRow: Phaser.GameObjects.GameObject | null = null;
    let y = top + gridH + gap;
    if (conH) {
      const con = todaysContract()!;
      const lv = LEVELS.find((l) => l.id === con.levelId)!;
      const done = contractDone();
      conRow = rowButton(this, pad, y, W - 2 * pad, conH, `DAILY CONTRACT · ${lv.title}`, '', 'echo', () => openContract(this), {
        text: done ? 'DONE ✓' : `${con.bounty.label} · $150`,
        color: done ? COLORS.dim : COLORS.echoText,
      });
      y += conH + gap;
    }
    let finRow: Phaser.GameObjects.GameObject | null = null;
    if (showFin) {
      // Founders' Night
      const open = finaleUnlocked();
      const stage = finaleNextStage();
      const sub = finaleCleared()
        ? 'Done. Play it again any time.'
        : stage > 0
          ? `Stage ${stage + 1} of ${FINALE_IDS.length}. Pick it back up.`
          : 'The gala. Box 1147. Bring everything.';
      finRow = rowButton(
        this,
        pad,
        y,
        W - 2 * pad,
        finH,
        "FOUNDERS' NIGHT",
        open ? sub : this.finaleNeeds(),
        open ? 'primary' : 'ghost',
        () => (open ? startJob(this, { campaign: 'finale', stage }) : openRuth(this)),
        { text: open ? 'GO' : 'LOCKED', color: open ? COLORS.goldText : '#77725f' },
      );
    }
    if (this.d.opened !== undefined && this.d.opened < DISTRICTS.length) {
      this.time.delayedCall(350, () => (sfx('star'), toast(this, `${DISTRICTS[this.d.opened!]} is open`)));
    }

    // first visit: the walkthrough
    const steps: TourStep[] = [
      {
        title: 'Four districts',
        body: "Four parts of town. They open one at a time, as the notes lead you on. Each card counts the story jobs and side jobs you've done there.",
        target: () => cards,
        each: true,
      },
    ];
    if (conRow)
      steps.push({
        title: 'The daily contract',
        body: "A job you've already done, with one extra condition. New every day. $150 if you pull it off.",
        target: () => conRow,
      });
    if (finRow)
      steps.push({
        title: "Founders' Night",
        body: 'The last job: the gala, and box 1147. It opens once the four required pieces are pinned and Ruth is paid. Tap it any time to see what\'s missing.',
        target: () => finRow,
      });
    steps.push({
      title: DISTRICTS[0],
      body: "Start in the Market. The note's waiting.",
      target: () => cards[0],
      tapThrough: true,
    });
    runTour(this, 'city', steps);
  }

  private finaleNeeds() {
    const missing = STORY_EVIDENCE.filter((e) => !hasEvidence(e.id)).length;
    const parts: string[] = [];
    if (missing) parts.push(`${missing} more piece${missing > 1 ? 's' : ''} of evidence`);
    if (!economy().ruthPaid) parts.push("Ruth's fee");
    return `Needs ${parts.join(' and ')}.`;
  }

  private districtCard(d: number, name: string, x: number, y: number, w: number, h: number) {
    const open = districtOpen(d);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.5).fillRoundedRect(x, y + u(3), w, h, u(12));
    const art = bannerImage(this, `act-${d}`, x, y, w, h, 0.5);
    if (!open) art.setTint(0x555555);
    const shade = this.add.graphics();
    shade.fillGradientStyle(0x07080c, 0x07080c, 0x07080c, 0x07080c, 0.15, 0.15, 0.9, 0.9).fillRect(x, y, w, h);
    shade.lineStyle(Math.max(1, u(1.4)), this.d.opened === d ? COLORS.gold : COLORS.panelEdge, this.d.opened === d ? 1 : 0.55).strokeRoundedRect(x, y, w, h, u(4));
    const ip = u(12);
    const titleSize = Math.min(26, h / u(3.4));
    txt(this, x + ip, y + h - ip, name, titleSize, open ? COLORS.goldText : '#8a8471', { serif: true, bold: true }).setOrigin(0, 1).setShadow(0, u(2), '#000', u(6), true, true);
    txt(this, x + ip, y + ip * 0.7, `DISTRICT ${d + 1}`, 11, COLORS.dim, { bold: true, spacing: 2 });
    const jobs = storyJobs(d);
    const doneN = jobs.filter((o) => (getProgress().stars[o.l.id] ?? 0) > 0).length;
    const side = sideJobs(d);
    const sideDone = side.filter(sideCleared).length;
    const status = !open
      ? `Clear ${DISTRICTS[d - 1]} to open`
      : districtCleared(d)
        ? `Story done · side jobs ${sideDone}/${side.length}`
        : `Story ${doneN}/${jobs.length} · side ${sideDone}/${side.length}`;
    txt(this, x + w - ip, y + ip * 0.7, status.toUpperCase(), 11, open ? COLORS.text : '#8a8471', { bold: true, spacing: 1 }).setOrigin(1, 0);
    if (open && h > u(90) && w > u(260)) {
      const b = txt(this, x + ip, y + h - ip - u(titleSize) * 1.35, blurbFor(d), 13, '#cfc8b4', { wrap: w - 2 * ip });
      b.setOrigin(0, 1).setShadow(0, u(1), '#000', u(4), true, true);
      if (b.y - b.height < y + u(28)) b.destroy();
    }
    const hit = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0, 0).setInteractive({ useHandCursor: open });
    void hit;
    hit.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (isDuplicatePress(p)) return;
      if (modalOpen(this)) return;
      if (!open) return toast(this, `Clear ${DISTRICTS[d - 1]} first`, COLORS.dim);
      sfx('click');
      this.scene.restart({ district: d } satisfies CityData);
    });
    return hit;
  }

  // ---------------------------------------------------------------- one district's job board
  private board(d: number) {
    const W = this.scale.width;
    const H = this.scale.height;
    const wide = W > H * 1.1;
    const pad = u(12);
    // banner art behind the top bar
    const bannerH = wide ? H : Math.min(H * 0.28, u(240));
    const bannerW = wide ? W * 0.34 : W;
    bannerImage(this, `act-${d}`, 0, 0, bannerW, bannerH, 0.5);
    const g = this.add.graphics();
    if (wide) {
      g.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 1, 0, 1).fillRect(bannerW * 0.5, 0, bannerW * 0.5 + 1, H);
    } else {
      g.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0.65, 0.65, 0, 0).fillRect(0, 0, W, u(80));
      g.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 0, 1, 1).fillRect(0, bannerH * 0.45, W, bannerH * 0.55 + 1);
    }
    const bar = topBar(this, DISTRICTS[d], () => this.back(), { help: () => openGuide(this, { tour: 'board' }) });
    const blurb = txt(this, pad, wide ? H - pad : bannerH - u(36), blurbFor(d), 14, '#cfc8b4', { wrap: wide ? bannerW * 0.56 : W - 2 * pad }).setOrigin(0, 1);
    blurb.setShadow(0, u(1), '#000', u(5), true, true);

    const x0 = wide ? bannerW * 0.62 : pad;
    const areaW = W - x0 - pad;
    const top = wide ? bar.bottom + u(4) : Math.max(bar.bottom + u(6), bannerH - u(30));
    const avail = H - top - pad;
    const story = storyJobs(d);
    const side = sideJobs(d);
    const twoCol = wide && areaW > u(520);
    const head = u(26);
    const gap = u(6);
    if (twoCol) {
      const cw = (areaW - u(14)) / 2;
      const n = Math.max(story.length, side.length);
      const rh = Math.min(u(62), (avail - head - (n - 1) * gap) / n);
      this.storyList(story, x0, top, cw, rh, gap, head);
      this.sideList(side, x0 + cw + u(14), top, cw, rh, gap, head);
    } else {
      const n = story.length + side.length;
      const rh = Math.min(u(60), (avail - 2 * head - u(10) - (n - 1) * gap) / n);
      const y = this.storyList(story, x0, top, areaW, rh, gap, head);
      this.sideList(side, x0, y + u(10), areaW, rh, gap, head);
    }
    runTour(this, 'board', [
      {
        title: 'Story jobs',
        body: 'They tell the story, in order, and bring in the evidence. No gear here, ever: "Bring nothing. You didn\'t." Fewer echoes earn more stars, and stars pay.',
        target: () => this.storyRows,
      },
      {
        title: 'Side jobs',
        body: "Paid work. Each pays once, plus bounties for extra goals, and you can bring Gus's gear. A locked row is a tip Gus sells: it opens a job with bonus evidence.",
        target: () => this.sideRows,
      },
      {
        title: 'Go',
        body: 'The gold row is your next story job. Tap it when you\'re ready: the story picks up from there.',
        target: () => [...this.storyRows].reverse().find((r) => (r as unknown as { enabled?: boolean }).enabled === true) ?? this.storyRows[0],
        tapThrough: true,
      },
    ]);
  }

  private storyList(jobs: ReturnType<typeof storyJobs>, x: number, y: number, w: number, rh: number, gap: number, head: number) {
    this.storyRows = [txt(this, x + u(2), y + head / 2, 'STORY JOBS · NO GEAR', 12, COLORS.dim, { bold: true, spacing: 2 }).setOrigin(0, 0.5)];
    y += head;
    for (const { l, index } of jobs) {
      const unlocked = storyUnlocked(index);
      const stars = getProgress().stars[l.id] ?? 0;
      const ev = STORY_EVIDENCE.find((e) => e.after === l.id);
      // the evidence is named once it's pinned (a name like "box 1147" would get ahead of the story)
      const note = unlocked ? (ev ? (hasEvidence(ev.id) ? `Evidence: ${ev.name}` : 'Evidence: ???') : `Pays up to ${fmtCash(l.reward)}`) : 'Locked: clear the job before it';
      const b = rowButton(this, x, y, w, rh, unlocked ? `${index + 1}   ${l.title}` : `${index + 1}   ???`, note, unlocked ? (stars ? 'plain' : 'primary') : 'ghost', () =>
        startJob(this, { campaign: 'main', index }),
      unlocked ? { text: starString(stars), color: stars ? COLORS.goldText : COLORS.dim } : { text: 'LOCKED', color: '#5d5a52' });
      this.storyRows.push(b);
      if (!unlocked) b.setEnabled(false);
      else if (l.maxEchoes) {
        const r = u(3.5);
        const pips = echoPips(this, 0, 0, l.maxEchoes, 0, r);
        pips.setPosition(w / 2 - u(86) - (l.maxEchoes - 1) * r * 2.6, -rh * 0.17);
        b.add(pips);
      }
      y += rh + gap;
    }
    return y;
  }

  private sideList(jobs: SideJobMeta[], x: number, y: number, w: number, rh: number, gap: number, head: number) {
    this.sideRows = [txt(this, x + u(2), y + head / 2, 'SIDE JOBS · GEAR ALLOWED', 12, COLORS.dim, { bold: true, spacing: 2 }).setOrigin(0, 0.5)];
    y += head;
    for (const j of jobs) {
      if (!sideJobVisible(j)) {
        const price = j.tipPrice!;
        this.sideRows.push(rowButton(this, x, y, w, rh, 'Buy the tip from Gus', 'Somebody knows something. Evidence inside.', 'ghost', () => this.buyTipModal(j), {
          text: fmtCash(price),
          color: COLORS.goldText,
        }));
      } else {
        const done = sideCleared(j);
        const bd = bountiesDone(j);
        const parts = [`Bounties ${bd}/${j.bounties.length}`];
        if (j.evidence) parts.push(hasEvidence(j.evidence.id) ? 'evidence pinned' : 'evidence!');
        this.sideRows.push(rowButton(this, x, y, w, rh, j.title, parts.join(' · '), done ? 'plain' : 'echo', () => openSideJob(this, j), {
          text: done ? 'CLEARED' : fmtCash(j.reward),
          color: done ? COLORS.dim : COLORS.goldText,
        }));
      }
      y += rh + gap;
    }
    return y;
  }

  private buyTipModal(j: SideJobMeta) {
    openModal(this, (c, left, top, w) => {
      const ip = u(20);
      const cx = left + w / 2;
      let y = top + ip;
      c.add(txt(this, cx, y, "Gus leans over the counter", 22, COLORS.goldText, { serif: true, bold: true, align: 'center', wrap: w - 2 * ip }).setOrigin(0.5, 0));
      y += u(40);
      const t = txt(this, cx, y, `"I hear things, kid. This one's worth knowing, and it'll cost you ${fmtCash(j.tipPrice!)}."`, 16, COLORS.text, { italic: true, align: 'center', wrap: w - 2 * ip }).setOrigin(0.5, 0);
      c.add(t);
      y += t.height + u(10);
      const t2 = txt(this, cx, y, `You have ${fmtCash(cash())}. Tips open side jobs with bonus evidence.`, 14, COLORS.dim, { align: 'center', wrap: w - 2 * ip }).setOrigin(0.5, 0);
      c.add(t2);
      y += t2.height + u(16);
      const bw = (w - 2 * ip - u(10)) / 2;
      c.add(makeButton(this, left + ip + bw / 2, y + u(24), bw, u(48), 'NOT NOW', 'plain', () => closeModal(this)));
      const buy = makeButton(this, left + w - ip - bw / 2, y + u(24), bw, u(48), `BUY ${fmtCash(j.tipPrice!)}`, 'primary', () => {
        if (!hasTip(j.id) && buyTip(j.id, j.tipPrice!)) {
          sfx('loot');
          markDirty(this);
          closeModal(this);
          toast(this, `New side job: ${j.title}`);
        }
      });
      if (cash() < j.tipPrice!) buy.setEnabled(false);
      c.add(buy);
      return y + u(48) + ip - top;
    });
  }
}

