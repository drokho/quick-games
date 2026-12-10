import Phaser from 'phaser';
import { COLORS, makeButton, txt, isDuplicatePress } from '../game/ui';
import { u } from '../game/view';
import { playMusic, sfx, type MusicKey } from '../game/audio';
import { hasUpgrade, type UpgradeId } from '../game/economy';
import { LEVELS } from '../game/levels';
import { runTour, type TourStep } from '../game/walkthrough';
import { nextStep, openGuide } from '../game/guide';
import { checkIn, contractDone, streakDays, syncTime, theoSundayDue, todaysContract, unreadLetters } from '../game/daily';
import { prequelIsNew, prequelVisible, syncEvidence } from '../game/hub';
import { badge, chip, modalOpen, closeModal, restartOnResize, toast, topBar } from '../game/hubui';
import { openContract, openLetters, openPrequel, openRuth, openTheo } from '../game/hubModals';

/** Overlay layers painted onto the base hideout (base image is 768x1376; [x, y] of each layer). */
const LAYERS: { id: UpgradeId; at: [number, number] }[] = [
  { id: 'record', at: [61, 601] },
  { id: 'desk', at: [35, 438] },
  { id: 'bunk', at: [338, 464] },
  { id: 'lamp', at: [259, 137] },
];
const LAMP_AT = [466, 262];
const BOARD_AT = { x: 75, y: 470, w: 110, h: 250 }; // the cork board on the desk wall
const RECORD_AT = { x: 180, y: 620, w: 120, h: 110 };

const TRACKS: MusicKey[] = ['theme', 'heist-a', 'heist-b'];
let track = 0;

/** The hub: a storeroom above a laundromat. */
export default class HideoutScene extends Phaser.Scene {
  constructor() {
    super('hideout');
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;
    const wide = W > H * 0.95;
    this.cameras.main.setBackgroundColor(COLORS.bg).fadeIn(250, 0, 0, 0);
    playMusic(hasUpgrade('record') ? TRACKS[track] : 'theme', this);

    // ---- the painting
    const artW = wide ? Math.min(W * 0.5, H * 0.75) : W;
    const room = this.add.container(0, 0);
    room.add(this.add.image(0, 0, 'hideout').setOrigin(0, 0));
    for (const l of LAYERS) if (hasUpgrade(l.id)) room.add(this.add.image(l.at[0], l.at[1], `hideout-${l.id}`).setOrigin(0, 0));
    // portrait: cover the screen; landscape: show the whole room top to bottom (the lamp hangs near the top)
    const s = wide ? H / 1376 : Math.max(artW / 768, H / 1376);
    room.setScale(s).setPosition((artW - 768 * s) / 2, (H - 1376 * s) / 2);
    const P = (x: number, y: number) => ({ x: room.x + x * s, y: room.y + y * s });
    if (hasUpgrade('lamp')) {
      const p = P(LAMP_AT[0], LAMP_AT[1]);
      const glow = this.add.image(p.x, p.y + 120 * s, 'glow').setTint(COLORS.light).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.28);
      glow.setDisplaySize(900 * s, 900 * s);
      this.tweens.add({ targets: glow, alpha: 0.2, duration: 2400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }
    // tap the cork board / the record player
    if (hasUpgrade('desk')) this.hotspot(P(BOARD_AT.x, BOARD_AT.y), BOARD_AT.w * s, BOARD_AT.h * s, () => this.scene.start('caseboard'));
    if (hasUpgrade('record'))
      this.hotspot(P(RECORD_AT.x, RECORD_AT.y), RECORD_AT.w * s, RECORD_AT.h * s, () => {
        track = (track + 1) % TRACKS.length;
        playMusic(TRACKS[track], this);
        toast(this, '♪ A new record', COLORS.echoText);
      });

    const fade = this.add.graphics();
    if (wide) {
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 1, 0, 1).fillRect(artW * 0.6, 0, artW * 0.4 + 1, H);
      fade.fillStyle(COLORS.bg, 1).fillRect(artW, 0, W - artW, H);
    } else {
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0.75, 0.75, 0, 0).fillRect(0, 0, W, u(120));
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 0, 0.96, 0.96).fillRect(0, H * 0.5, W, H * 0.5);
    }

    // ---- top bar
    const bar = topBar(this, 'The Hideout', () => this.scene.start('menu'), { sound: true, help: () => openGuide(this, { tour: 'hideout' }) });

    // ---- daily: check in (streak), pin new evidence
    const pinned = syncEvidence();
    const ci = checkIn();
    void syncTime();

    // chips under the bar: streak + daily contract
    const pad = u(14);
    let cy = bar.bottom + u(14);
    const streak = chip(this, 0, cy, `DAY ${streakDays()} STREAK`, COLORS.goldText, COLORS.gold, 13);
    streak.x = pad + streak.width / 2;
    const con = todaysContract();
    if (con) {
      const lv = LEVELS.find((l) => l.id === con.levelId)!;
      const done = contractDone();
      const cc = chip(this, 0, cy, done ? 'CONTRACT DONE ✓' : `CONTRACT: ${lv.title.toUpperCase()} · $150`, done ? COLORS.dim : COLORS.echoText, COLORS.echo, 13);
      cc.x = streak.x + streak.width / 2 + u(8) + cc.width / 2;
      if (cc.x + cc.width / 2 > (wide ? artW : W) - pad) {
        cc.x = pad + cc.width / 2;
        cc.y = cy + u(30);
        cy += u(30);
      }
      cc.setInteractive({ useHandCursor: true }).on('pointerdown', (p: Phaser.Input.Pointer) => !isDuplicatePress(p) && !modalOpen(this) && openContract(this));
    }

    // ---- buttons
    const colX = wide ? artW + pad : pad;
    const colW = wide ? W - artW - 2 * pad : W - 2 * pad;
    const extras: [string, () => void, 'primary' | 'plain' | 'echo', string?][] = [];
    if (theoSundayDue()) extras.push(['SUNDAY: THEO AT THE FENCE', () => openTheo(this), 'echo']);
    if (prequelVisible()) extras.push(['THE HONEST MAN', () => openPrequel(this), 'plain', prequelIsNew() ? 'NEW' : undefined]);
    const rows = 3 + extras.length;
    const gap = u(10);
    const top0 = wide ? bar.bottom + u(30) : 0;
    const avail = wide ? H - top0 - pad : H * 0.42;
    const bh = Math.max(u(40), Math.min(u(56), (avail - (rows - 1) * gap - u(28)) / rows));
    const blockH = rows * bh + (rows - 1) * gap;
    let y = wide ? top0 + Math.max(0, (avail - blockH - u(28)) / 2) + u(28) : H - pad * 1.4 - blockH;

    // where the story stands: the single most useful next thing (tap it to go there)
    let nudge = nextStep();
    const status = txt(this, colX + colW / 2, y - u(14), nudge.text, 14, nudge.go === 'none' ? COLORS.dim : COLORS.goldText, { bold: true, align: 'center', wrap: colW }).setOrigin(0.5, 1);
    status.setInteractive({ useHandCursor: true }).on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (isDuplicatePress(p)) return;
      if (modalOpen(this) || nudge.go === 'none') return;
      if (nudge.go === 'ruth') openRuth(this);
      else this.scene.start(nudge.go);
    });
    // a modal changed something (paid Ruth, read a letter): keep the line behind it current
    const refreshNudge = () => {
      if (!status.active) return;
      nudge = nextStep();
      status.setText(nudge.text).setColor(nudge.go === 'none' ? COLORS.dim : COLORS.goldText);
    };
    this.events.on('hub-cash', refreshNudge);
    this.events.once('shutdown', () => this.events.off('hub-cash', refreshNudge));

    const cityBtn = makeButton(this, colX + colW / 2, y + bh / 2, colW, bh, 'THE CITY', 'primary', () => this.scene.start('city'), { fontSize: u(21) });
    y += bh + gap;
    const half = (colW - gap) / 2;
    const grid: [string, () => void, string?][] = [
      ['CASE BOARD', () => this.scene.start('caseboard'), pinned.length ? 'NEW' : undefined],
      ["GUS'S", () => this.scene.start('gus')],
      ['RUTH', () => openRuth(this)],
      ['LETTERS', () => openLetters(this), unreadLetters() ? String(unreadLetters()) : undefined],
    ];
    const gridBtns: Phaser.GameObjects.Container[] = [];
    grid.forEach(([label, fn, b], i) => {
      const x = colX + (i % 2) * (half + gap);
      const yy = y + Math.floor(i / 2) * (bh + gap);
      gridBtns[i] = makeButton(this, x + half / 2, yy + bh / 2, half, bh, label, 'plain', () => !modalOpen(this) && fn(), { fontSize: u(18) });
      if (b) badge(this, x + half - u(14), yy + u(2), b);
    });
    y += 2 * (bh + gap);
    for (const [label, fn, v, b] of extras) {
      makeButton(this, colX + colW / 2, y + bh / 2, colW, bh, label, v, () => !modalOpen(this) && fn(), { fontSize: u(18) });
      if (b) badge(this, colX + colW - u(16), y + u(2), b);
      y += bh + gap;
    }

    // ---- toasts for today's check-in / new evidence
    const msgs: string[] = [];
    if (ci.bonus) msgs.push(`Day ${ci.streak} in a row: +$${ci.bonus}`);
    if (pinned.length) msgs.push(`New evidence for the Case Board`);
    msgs.forEach((m, i) => this.time.delayedCall(400 + i * 1900, () => (sfx('loot'), toast(this, m), bar.refresh())));

    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modalOpen(this)) closeModal(this);
      else this.scene.start('menu');
    });
    restartOnResize(this);

    // ---- first visit (right after the prologue): the walkthrough
    const [caseBtn, gusBtn, ruthBtn, lettersBtn] = gridBtns;
    const steps: TourStep[] = [
      {
        title: 'Home, for now',
        body: "A storeroom above a laundromat. It's dry, and nobody asks questions. This is where you'll work out how to prove Mom was framed.",
      },
      {
        title: 'The City',
        body: 'Where the work is. Story jobs follow the notes in your pocket and turn up clues. Side jobs pay cash.',
        target: () => cityBtn,
      },
      {
        title: 'The Case Board',
        body: "Anything that proves Mom didn't take the money gets pinned up here, along with what Ruth still needs.",
        target: () => caseBtn,
      },
      {
        title: "Gus's",
        body: 'Gus runs the pawnshop behind the market. He buys what you lift, and sells gear, tips and odds and ends. Gear is for side jobs, never for the jobs in the notes.',
        target: () => gusBtn,
      },
      {
        title: 'Ruth',
        body: "Mom's lawyer. She'll file the appeal as soon as she has real proof and the $2,500 filing fee.",
        target: () => ruthBtn,
      },
      {
        title: 'Letters from Mom',
        body: "Mom writes from Larkhill. Once you've done your first job, a letter comes every day, with a few dollars folded in.",
        target: () => lettersBtn,
      },
      {
        title: 'The little things',
        body: 'Your cash is top right. Come back each day to build a streak for bonus cash. "?" explains everything, any time.',
        target: () => [bar.cashChip, streak, bar.help, bar.sound],
        each: true,
      },
      {
        title: 'Start here',
        body: 'This gold line always tells you the next thing to do. Right now: the note. Tap THE CITY.',
        target: () => [status, cityBtn],
        tapThrough: true,
      },
    ];
    runTour(this, 'hideout', steps);
  }

  private hotspot(p: { x: number; y: number }, w: number, h: number, fn: () => void) {
    const r = this.add.rectangle(p.x + w / 2, p.y + h / 2, w, h, 0xffffff, 0).setInteractive({ useHandCursor: true });
    r.on('pointerdown', (p: Phaser.Input.Pointer) => !isDuplicatePress(p) && !modalOpen(this) && fn());
  }
}
