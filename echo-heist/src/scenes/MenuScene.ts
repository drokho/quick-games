import Phaser from 'phaser';
import { LEVELS } from '../game/levels';
import { currentRank, getBest, getProgress, hasProgress, hasSeen, nextLevelIndex, resetProgress } from '../game/save';
import { chaptersFor } from '../game/story';
import { resetEconomy } from '../game/economy';
import { fmtCash, prequelIsNew, prequelVisible } from '../game/hub';
import { openPrequel } from '../game/hubModals';
import { badge, closeModal as closeHubModal, modalOpen, toast } from '../game/hubui';
import { askCode, tryTesterCode } from '../game/tester';
import { COLORS, makeButton, panel, txt } from '../game/ui';
import { u } from '../game/view';
import { audioSettings, playMusic, setMusicOn, setSfxOn, sfx } from '../game/audio';
import type { StoryData } from './StoryScene';
import { canComment, markFeedbackAsked, openComments } from '../game/engage';
import { movesBoard } from '../game/boards';
import { totalBestMoves } from '../game/save';

/** Main menu: continue, start over, pick a job, or re-read the story. */
export default class MenuScene extends Phaser.Scene {
  private modal: Phaser.GameObjects.Container | null = null;
  private gen = 0;
  private openOnStart: 'prequel' | null = null;
  /** A toast to show once the menu is back up (the tester code restarts the scene). */
  private toastOnStart: string | null = null;

  constructor() {
    super('menu');
  }

  init(d: { open?: 'prequel'; toast?: string }) {
    this.openOnStart = d?.open ?? null;
    this.toastOnStart = d?.toast ?? null;
  }

  create() {
    this.modal = null;
    const W = this.scale.width;
    const H = this.scale.height;
    const pad = u(18);
    const wide = W > H * 0.95;
    this.cameras.main.setBackgroundColor(COLORS.bg).fadeIn(300, 0, 0, 0);
    playMusic('theme', this);

    // Key art
    const artW = wide ? W * 0.55 : W;
    const art = this.add.image(artW / 2, H / 2, 'title-art');
    const s = Math.max(artW / art.width, H / art.height);
    art.setScale(s);
    if (wide) art.setCrop((art.width - artW / s) / 2, 0, artW / s, art.height);
    this.tweens.add({ targets: art, scale: s * 1.04, duration: 20000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const fade = this.add.graphics();
    if (wide) {
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 1, 0, 1).fillRect(artW * 0.55, 0, artW * 0.45 + 1, H);
      fade.fillStyle(COLORS.bg, 1).fillRect(artW, 0, W - artW, H);
    } else {
      fade.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 0, 0.97, 0.97).fillRect(0, H * 0.42, W, H * 0.58);
    }

    // Title
    const colX = wide ? artW : 0;
    const colW = wide ? W - artW : W;
    const cx = colX + colW / 2;
    const titleSize = Math.min(58, (colW / u(1)) * 0.125);
    const ty = wide ? Math.max(H * 0.16, pad + u(56)) : pad + u(54); // clear of the sound toggles
    const title = txt(this, wide ? cx : W / 2, ty, 'ECHO HEIST', titleSize, COLORS.goldText, { serif: true, bold: true, spacing: 2 }).setOrigin(0.5, 0);
    title.setShadow(0, u(4), '#000', u(12), true, true);
    // hidden: 7 taps on the title -> tester code (unlocks the prequel on this device)
    let taps = 0;
    let lastTap = 0;
    title.setInteractive().on('pointerdown', () => {
      const now = Date.now();
      taps = now - lastTap < 1500 ? taps + 1 : 1;
      lastTap = now;
      if (taps < 7) return;
      taps = 0;
      void askCode().then(async (code) => {
        if (code === null) return;
        const r = await tryTesterCode(code);
        if (!this.scene.isActive()) return;
        if (r === null) toast(this, 'Wrong code', COLORS.dim);
        // restart first (the prequel button appears), then say so
        else this.scene.restart({ toast: r ? 'Tester mode on: prequel unlocked' : 'Tester mode off' });
      });
    });
    const sub = txt(this, title.x, ty + title.height + u(2), 'Every rewind leaves an echo. You are your own crew.', 15, COLORS.echoText, {
      align: 'center',
      wrap: colW - 2 * pad,
    }).setOrigin(0.5, 0);
    sub.setShadow(0, u(2), '#000', u(6), true, true);

    // Buttons
    const bw = Math.min(colW - 2 * pad, u(300));
    let bh = u(52);
    let gap = u(12);
    const started = hasProgress();
    const items: [string, 'primary' | 'plain' | 'danger' | 'ghost', () => void, string?][] = [];
    const prequel = prequelVisible();
    if (started) {
      const ni = nextLevelIndex();
      items.push(['CONTINUE', 'primary', () => this.continueGame(), ni === null ? 'Back to the hideout' : `Next: ${ni + 1} · ${LEVELS[ni].title}`]);
      if (prequel) items.push(['THE HONEST MAN', 'plain', () => openPrequel(this)]);
      items.push(['STORY', 'plain', () => this.storyList()]);
      items.push(['RECORDS', 'plain', () => this.records()]);
      items.push(['NEW GAME', 'danger', () => this.confirmNew()]);
    } else {
      items.push(['START', 'primary', () => this.newGame()]);
      if (prequel) items.push(['THE HONEST MAN', 'plain', () => openPrequel(this)]);
      items.push(['RECORDS', 'plain', () => this.records()]);
    }
    // shrink the buttons if the column is short (landscape phones)
    const room = H - (sub.y + sub.height + u(wide ? 40 : 20)) - pad * 1.5 - u(36);
    const fit = room / items.length;
    if (fit < bh + gap) {
      gap = Math.max(u(6), fit * 0.12);
      bh = Math.max(u(30), fit - gap);
    }
    const blockH = items.length * (bh + gap) + u(36);
    let y = wide ? Math.min(Math.max(sub.y + sub.height + u(40), (H - blockH) / 2 + u(40)), H - pad * 1.5 - blockH) : H - pad * 1.5 - blockH;
    y = Math.max(y, sub.y + sub.height + u(8)); // never under the subtitle
    const p = getProgress();
    const { rank } = currentRank();
    if (started) {
      txt(this, cx, y, `${rank.name.toUpperCase()}  ·  ${fmtCash(p.cash)}`, 14, '#cfc6ae', { bold: true, spacing: 2 })
        .setOrigin(0.5, 0)
        .setShadow(0, u(1), '#000', u(6), true, true);
    }
    y += u(36);
    for (const [label, v, fn, note] of items) {
      const b = makeButton(this, cx, y + bh / 2, bw, bh, label, v, () => !modalOpen(this) && fn(), { fontSize: u(20) });
      if (label === 'THE HONEST MAN' && prequelIsNew()) badge(this, cx + bw / 2 - u(18), y + u(2), 'NEW');
      if (note) {
        b.list.forEach((o) => o instanceof Phaser.GameObjects.Text && o.setY(-bh * 0.14));
        b.add(txt(this, 0, bh * 0.2, note, 12, '#f3e2b5', { bold: true }).setOrigin(0.5));
      }
      y += bh + gap;
    }

    // Sound toggles, top-right
    const tb = u(44);
    const st = audioSettings();
    const musicBtn = makeButton(this, W - pad - tb / 2, pad + tb / 2, tb, tb, '', 'ghost', () => {
      const on = !audioSettings().music;
      setMusicOn(on);
      if (on) playMusic('theme', this);
      this.scene.restart();
    }, { icon: st.music ? 'music' : 'music-off', iconOnly: true });
    makeButton(this, musicBtn.x - tb - u(8), pad + tb / 2, tb, tb, '', 'ghost', () => {
      const on = !audioSettings().sfx;
      setSfxOn(on);
      if (on) sfx('click');
      this.scene.restart();
    }, { icon: st.sfx ? 'sound' : 'sound-off', iconOnly: true, silent: true });

    // Feedback, top-left: opens RUN's comments panel (only where comments are available)
    const gen = ++this.gen; // ignore answers that arrive after a resize restart
    void canComment().then((ok) => {
      if (!ok || !this.scene.isActive() || gen !== this.gen) return;
      makeButton(this, pad + u(62), pad + tb / 2, u(124), tb, 'FEEDBACK', 'ghost', () => {
        void openComments().then((opened) => opened && markFeedbackAsked('menu', true));
      }, { fontSize: u(15) });
    });

    if (this.openOnStart === 'prequel') {
      this.openOnStart = null;
      openPrequel(this);
    }
    if (this.toastOnStart) {
      const msg = this.toastOnStart;
      this.toastOnStart = null;
      this.time.delayedCall(350, () => (sfx('star'), toast(this, msg)));
    }

    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (modalOpen(this)) {
        if (e.key === 'Escape') closeHubModal(this);
        return;
      }
      if (this.modal) {
        if (e.key === 'Escape') this.closeModal();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') (started ? this.continueGame() : this.newGame());
    });

    const onResize = () => this.scene.restart();
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));
  }

  private story(id: string, next: StoryData['next']) {
    this.scene.start('story', { id, next } satisfies StoryData);
  }

  /** START / after NEW GAME: the prologue, then the hideout. */
  private newGame() {
    resetProgress();
    resetEconomy();
    this.story('prologue', { scene: 'hideout' });
  }

  private continueGame() {
    if (!hasSeen('prologue')) return this.story('prologue', { scene: 'hideout' });
    this.scene.start('hideout');
  }

  // ---------------------------------------------------------------- modals

  private openModal(h: number, build: (c: Phaser.GameObjects.Container, left: number, top: number, w: number) => void) {
    const W = this.scale.width;
    const H = this.scale.height;
    const c = this.add.container(0, 0).setDepth(100);
    const shade = this.add.rectangle(W / 2, H / 2, W * 4, H * 4, 0x000000, 0.75).setInteractive();
    // Only a tap that starts on the backdrop closes it; the release of the tap that opened the modal must not.
    let armed = false;
    shade.on('pointerdown', () => (armed = true));
    shade.on('pointerup', () => armed && this.closeModal());
    const w = Math.min(W - u(32), u(400));
    const left = (W - w) / 2;
    const fits = h <= H - 2 * u(16);
    const top = fits ? Math.max(u(16), (H - h) / 2) : (H - h) / 2;
    const bg = panel(this, left, top, w, h, 0.97);
    const blocker = this.add.rectangle(left + w / 2, top + h / 2, w, h, 0, 0).setInteractive();
    c.add([shade, bg, blocker]);
    build(c, left, top, w);
    if (!fits) {
      // too tall for this screen (landscape phones): scale the whole card around the centre
      const s = (H - 2 * u(16)) / h;
      c.setScale(s).setPosition(((1 - s) * W) / 2, ((1 - s) * H) / 2);
    }
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 160 });
    this.modal = c;
  }

  private closeModal() {
    this.modal?.destroy();
    this.modal = null;
  }

  private confirmNew() {
    const h = u(240);
    this.openModal(h, (c, left, top, w) => {
      const ip = u(20);
      c.add(txt(this, left + w / 2, top + ip, 'Start a new game?', 24, COLORS.goldText, { serif: true, bold: true }).setOrigin(0.5, 0));
      c.add(
        txt(this, left + w / 2, top + ip + u(40), 'Your cash, stars, story, gear, evidence and hideout will be wiped. Looks, purchases and the prequel stay.', 15, COLORS.text, { align: 'center', wrap: w - 2 * ip }).setOrigin(
          0.5,
          0,
        ),
      );
      const bw = (w - 2 * ip - u(10)) / 2;
      const by = top + h - ip - u(24);
      c.add(makeButton(this, left + ip + bw / 2, by, bw, u(48), 'CANCEL', 'plain', () => this.closeModal()));
      c.add(makeButton(this, left + w - ip - bw / 2, by, bw, u(48), 'WIPE IT', 'danger', () => this.newGame()));
    });
  }

  /** Fewest-moves leaderboard + your own totals. */
  private records() {
    const ip = u(20);
    const rowH = u(30);
    const ROWS = 10;
    const h = ip * 2 + u(84) + ROWS * rowH + u(118);
    this.openModal(h, (c, left, top, w) => {
      const cx = left + w / 2;
      c.add(txt(this, cx, top + ip, 'Fewest Moves', 26, COLORS.goldText, { serif: true, bold: true }).setOrigin(0.5, 0));
      c.add(
        txt(this, cx, top + ip + u(36), `Beat all ${LEVELS.length} jobs in the fewest total moves. Echo steps count too. Resets whenever new jobs are added.`, 13, COLORS.dim, {
          align: 'center',
          wrap: w - 2 * ip,
        }).setOrigin(0.5, 0),
      );
      const listTop = top + ip + u(84);
      const loading = txt(this, cx, listTop + u(10), 'Loading…', 15, COLORS.dim).setOrigin(0.5, 0);
      c.add(loading);
      const p = getProgress();
      const mine = totalBestMoves();
      const cleared = LEVELS.filter((l) => getBest(l.id)).length;
      const footY = listTop + ROWS * rowH + u(10);
      const you = txt(this, cx, footY, mine ? `YOUR TOTAL: ${mine.moves} MOVES` : `CLEAR ALL ${LEVELS.length} JOBS TO RANK  (${cleared}/${LEVELS.length})`, 15, COLORS.text, {
        bold: true,
        spacing: 1,
      }).setOrigin(0.5, 0);
      const life = txt(this, cx, footY + u(24), `LIFETIME MOVES: ${p.lifetimeMoves.toLocaleString()}`, 14, COLORS.echoText, { bold: true, spacing: 1.5 }).setOrigin(0.5, 0);
      c.add([you, life]);
      c.add(makeButton(this, cx, footY + u(78), u(160), u(44), 'CLOSE', 'plain', () => this.closeModal()));
      void movesBoard(ROWS).then((b) => {
        if (!loading.active || this.modal !== c) return; // closed meanwhile
        if (!b || !b.rows.length) {
          loading.setText(b ? 'No one has beaten every job yet.\nBe the first.' : "Couldn't load the leaderboard.").setAlign('center');
          return;
        }
        loading.destroy();
        b.rows.forEach((r, i) => {
          const y = listTop + i * rowH;
          const col = r.mine ? COLORS.goldText : COLORS.text;
          if (r.mine) {
            const g = this.add.graphics();
            g.fillStyle(COLORS.gold, 0.12).fillRoundedRect(left + ip - u(6), y - u(3), w - 2 * ip + u(12), rowH - u(2), u(6));
            c.add(g);
          }
          c.add(txt(this, left + ip, y, `${r.rank}.`, 16, COLORS.dim, { bold: true }));
          c.add(txt(this, left + ip + u(34), y, r.mine ? `${r.username} (you)` : r.username, 16, col, { bold: true }));
          c.add(txt(this, left + w - ip, y, `${r.score}`, 16, col, { bold: true }).setOrigin(1, 0));
        });
        if (b.myRank && !b.rows.some((r) => r.mine)) you.setText(`YOU: #${b.myRank} · ${b.myScore ?? mine?.moves ?? '?'} MOVES`);
      });
    });
  }

  private storyList() {
    const rowH = u(44);
    const ip = u(20);
    const list = chaptersFor('main');
    const h = ip * 2 + u(44) + list.length * (rowH + u(6)) + u(56);
    this.openModal(h, (c, left, top, w) => {
      c.add(txt(this, left + w / 2, top + ip, 'The Story So Far', 24, COLORS.goldText, { serif: true, bold: true }).setOrigin(0.5, 0));
      let y = top + ip + u(44);
      for (const ch of list) {
        const open = hasSeen(ch.id) || ch.id === 'prologue' || (!!ch.after && (getProgress().stars[ch.after] ?? 0) > 0);
        const b = makeButton(this, left + w / 2, y + rowH / 2, w - 2 * ip, rowH, '', open ? 'plain' : 'ghost', () => this.story(ch.id, { scene: 'menu' }));
        b.add(txt(this, -(w - 2 * ip) / 2 + u(14), 0, ch.label, 12, COLORS.dim, { bold: true, spacing: 1.5 }).setOrigin(0, 0.5));
        b.add(txt(this, -(w - 2 * ip) / 2 + u(98), 0, open ? ch.title : '???', 17, open ? COLORS.text : '#5d5a52', { serif: true, bold: true }).setOrigin(0, 0.5));
        if (!open) b.setEnabled(false);
        c.add(b);
        y += rowH + u(6);
      }
      c.add(makeButton(this, left + w / 2, y + u(26), u(160), u(44), 'CLOSE', 'plain', () => this.closeModal()));
    });
  }
}
