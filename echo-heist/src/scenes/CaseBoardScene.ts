import Phaser from 'phaser';
import { COLORS, makeButton, panel, txt, SERIF, isDuplicatePress } from '../game/ui';
import { u } from '../game/view';
import { playMusic, sfx } from '../game/audio';
import { economy, hasEvidence } from '../game/economy';
import { RUTH_FEE, STORY_EVIDENCE } from '../game/jobs';
import { LEVELS } from '../game/levels';
import { BONUS_EVIDENCE, bonusEvidenceCount, finaleCleared, finaleUnlocked, fmtCash, holdenKnown, holdenSuspected, storyEvidenceCount, syncEvidence } from '../game/hub';
import { closeModal, modalOpen, openModal, restartOnResize, topBar } from '../game/hubui';
import { openRuth } from '../game/hubModals';
import { runTour } from '../game/walkthrough';
import { openGuide } from '../game/guide';

/** What each piece says, once it's pinned. */
const DETAIL: Record<string, string> = {
  'deposit-slip': "Mom's signature on a Holden & Rowe slip. But Mom always crosses her sevens, and this seven isn't crossed.",
  manifest: 'Twelve crates of "printed matter," shipped the week the money vanished. Billed to Holden & Rowe. Signed "C.H."',
  'box-key': 'Safe-deposit box 1147, and a wax impression of its key. Box 1147 is Holden\'s own box, in his own vault.',
  'gala-plan': "Founders' Night: once a year, for the audit, every box comes out of the wall. Box 1147, for one hour.",
  'cleaners-log': "The night shift's sign-in book. 2:00 a.m., the night of the theft: a signature that isn't a cleaner's.",
  'harbor-log': "The harbor master's log: twelve crates of 'printed matter,' shipped the week the money vanished.",
  'ledger-page': "A torn page from Holden's private ledger: the $2.4 million, in his own hand, going somewhere it shouldn't.",
  'alarm-log': "The alarm company's record: Holden's personal code, entered at 2:04 a.m. the night of the theft.",
};

interface Piece {
  id: string;
  name: string;
  bonus: boolean;
  where: string;
}

/** The goal screen: a cork board of evidence, red string, Ruth's fee. */
export default class CaseBoardScene extends Phaser.Scene {
  constructor() {
    super('caseboard');
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;
    const wide = W > H * 1.1;
    this.cameras.main.setBackgroundColor(COLORS.bg).fadeIn(220, 0, 0, 0);
    playMusic('theme', this);
    const fresh = syncEvidence();

    // cork
    const cork = this.add.image(W / 2, H / 2, 'cork');
    cork.setScale(Math.max(W / cork.width, H / cork.height));
    const vg = this.add.image(W / 2, H / 2, 'vignette').setDisplaySize(W * 1.3, H * 1.3).setAlpha(0.85);
    void vg;
    const tg = this.add.graphics();
    tg.fillGradientStyle(0, 0, 0, 0, 0.7, 0.7, 0, 0).fillRect(0, 0, W, u(90));

    const bar = topBar(this, 'The Case Board', () => this.scene.start('hideout'), { help: () => openGuide(this, { tour: 'caseboard' }) });
    const pad = u(12);
    const sideW = wide ? Math.min(u(300), W * 0.34) : 0;
    const infoH = wide ? 0 : u(176);
    const ax = pad;
    const ay = bar.bottom + u(4);
    const aw = W - 2 * pad - (wide ? sideW + pad : 0);
    const ah = H - ay - pad - (wide ? 0 : infoH + pad);

    const story: Piece[] = STORY_EVIDENCE.map((e) => ({ id: e.id, name: e.name, bonus: false, where: `Clear "${LEVELS.find((l) => l.id === e.after)?.title}"` }));
    const bonus: Piece[] = BONUS_EVIDENCE.map((e) => ({ id: e.id, name: e.name, bonus: true, where: `Side job "${e.job.title}" (tip from Gus)` }));
    // 3x3: story across the top and right, bonus down the left and bottom, Holden in the middle
    const cells: (Piece | 'holden')[] = [story[0], story[1], story[2], bonus[0], 'holden', story[3], bonus[1], bonus[2], bonus[3]];
    const cw = aw / 3;
    const ch = ah / 3;
    const cardW = Math.min(cw * 0.88, ch * 0.88 * 1.5);
    const cardH = Math.min(ch * 0.84, cardW * 1.3);
    const centre = (i: number) => ({ x: ax + (i % 3) * cw + cw / 2, y: ay + Math.floor(i / 3) * ch + ch / 2 });

    // red string first (under the cards)
    const string = this.add.graphics();
    const hc = centre(4);
    const hp = { x: hc.x, y: hc.y - cardH / 2 + u(8) };
    cells.forEach((p, i) => {
      if (p === 'holden' || !hasEvidence(p.id)) return;
      const c = centre(i);
      const from = { x: c.x, y: c.y - cardH / 2 + u(8) };
      const mid = new Phaser.Math.Vector2((from.x + hp.x) / 2, Math.max(from.y, hp.y) + u(26));
      const curve = new Phaser.Curves.QuadraticBezier(new Phaser.Math.Vector2(from.x, from.y), mid, new Phaser.Math.Vector2(hp.x, hp.y));
      string.lineStyle(Math.max(2, u(2.2)), 0x000000, 0.35);
      curve.draw(string, 24);
      string.lineStyle(Math.max(1.5, u(1.6)), 0xb3261e, 0.95);
      curve.draw(string, 24);
    });

    const reqCards: Phaser.GameObjects.Container[] = [];
    const bonusCards: Phaser.GameObjects.Container[] = [];
    let holden: Phaser.GameObjects.Container | null = null;
    cells.forEach((p, i) => {
      const c = centre(i);
      const rot = Phaser.Math.DegToRad(((i * 37) % 9) - 4);
      if (p === 'holden') holden = this.holdenCard(c.x, c.y, cardW, cardH, rot);
      else (p.bonus ? bonusCards : reqCards).push(this.card(p, c.x, c.y, cardW, cardH, rot, fresh.includes(p.id)));
    });

    // the info panel: Ruth's fee, what's missing
    const ix = wide ? W - pad - sideW : pad;
    const iy = wide ? ay : H - pad - infoH;
    const iw = wide ? sideW : W - 2 * pad;
    const ih = wide ? H - ay - pad : infoH;
    panel(this, ix, iy, iw, ih, 0.94);
    const ip = u(14);
    let y = iy + ip;
    txt(this, ix + ip, y, 'THE CASE', 12, COLORS.dim, { bold: true, spacing: 2 });
    txt(this, ix + iw - ip, y, `${storyEvidenceCount()}/${STORY_EVIDENCE.length} REQUIRED · ${bonusEvidenceCount()}/${BONUS_EVIDENCE.length} BONUS`, 12, COLORS.text, { bold: true, spacing: 1 }).setOrigin(1, 0);
    y += u(22);
    const paid = economy().ruthPaid;
    const missing = STORY_EVIDENCE.filter((e) => !hasEvidence(e.id));
    const lines: string[] = [];
    if (finaleCleared()) lines.push('CASE CLOSED. The books from box 1147 are with the judge. Holden was arrested at his own front door, and Mom walked out of Larkhill.');
    else if (finaleUnlocked()) lines.push("Everything Ruth needs. Founders' Night is on: it's in the city.");
    else {
      // unfound pieces stay unnamed: their names would get ahead of the story
      if (missing.length) lines.push(`Still missing: ${missing.length} required piece${missing.length > 1 ? 's' : ''}. The story jobs will lead you to ${missing.length > 1 ? 'them' : 'it'}.`);
      lines.push(paid ? "Ruth's fee: paid." : `Ruth's fee: ${fmtCash(RUTH_FEE)}, not paid yet.`);
    }
    const body = txt(this, ix + ip, y, lines.join('\n'), 14, COLORS.text, { wrap: iw - 2 * ip });
    const btnH = u(44);
    const maxBody = iy + ih - ip - btnH - u(10) - y;
    if (body.height > maxBody) body.setScale(Math.max(0.7, maxBody / body.height));
    const ruthBtn = makeButton(this, ix + iw / 2, iy + ih - ip - btnH / 2, iw - 2 * ip, btnH, paid ? 'SEE RUTH' : `SEE RUTH · FEE ${fmtCash(RUTH_FEE)}`, finaleUnlocked() || !paid ? 'primary' : 'plain', () => openRuth(this));

    if (fresh.length) this.time.delayedCall(300, () => sfx('star'));
    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modalOpen(this)) closeModal(this);
      else this.scene.start('hideout');
    });
    restartOnResize(this);

    // first visit: the walkthrough
    const known = holdenKnown();
    const suspect = holdenSuspected();
    runTour(this, 'caseboard', [
      {
        title: 'Required evidence',
        body: "What Ruth needs before she can file: proof that Mom didn't do it. The story jobs will lead you to it.",
        target: () => reqCards,
        each: true,
        dim: () => [...bonusCards, holden],
      },
      {
        title: 'Bonus evidence',
        body: "Extra proof. Ruth doesn't need it, but it makes the case stronger. Gus sells tips that lead to it.",
        target: () => bonusCards,
        each: true,
        dim: () => [...reqCards, holden],
      },
      {
        title: known ? 'Conrad Holden' : suspect ? 'C.H.?' : 'Who?',
        body: known
          ? "The person who really took the money: Conrad Holden, the bank's director."
          : suspect
            ? 'Whoever signed for those crates: "C.H." Conrad Holden, the man who gave Mom her job? You need proof.'
            : "The person who really took the money. You don't know who that is. Yet.",
        target: () => holden,
      },
      {
        title: 'See Ruth',
        body: 'When the proof is pinned and you have her fee, pay Ruth here.',
        target: () => ruthBtn,
        tapThrough: true,
      },
    ]);
  }

  private pin(c: Phaser.GameObjects.Container, x: number, y: number) {
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.4).fillCircle(x + u(2), y + u(3), u(6));
    g.fillStyle(0xb3261e, 1).fillCircle(x, y, u(6));
    g.fillStyle(0xffffff, 0.45).fillCircle(x - u(2), y - u(2), u(2));
    c.add(g);
  }

  private holdenCard(x: number, y: number, w: number, h: number, rot: number) {
    const known = holdenKnown();
    const suspect = holdenSuspected();
    const c = this.add.container(x, y).setRotation(rot * 0.5);
    const g = this.add.graphics();
    g.fillStyle(0x000000, 0.45).fillRect(-w / 2 + u(3), -h / 2 + u(5), w, h);
    g.fillStyle(0xf1ece0, 1).fillRect(-w / 2, -h / 2, w, h);
    const ph = h - u(30);
    g.fillStyle(0x23252b, 1).fillRect(-w / 2 + u(7), -h / 2 + u(7), w - u(14), ph - u(7));
    // a silhouette: head and shoulders in a good suit
    const sx = 0;
    const sy = -h / 2 + u(7) + (ph - u(7)) * 0.42;
    const r = Math.min(w, ph) * 0.15;
    g.fillStyle(0x0b0c10, 1).fillCircle(sx, sy, r);
    g.fillEllipse(sx, sy + r * 2.6, r * 4.2, r * 2.8);
    g.fillStyle(0xe8e2d4, 1).fillTriangle(sx - r * 0.35, sy + r * 1.35, sx + r * 0.35, sy + r * 1.35, sx, sy + r * 2.2);
    c.add(g);
    if (!known) {
      // before Chapter 2 nobody has a name yet: a question mark over the silhouette
      c.add(txt(this, 0, sy + r * 0.6, '?', Math.min(44, ph / u(2.6)), '#e8e2d4', { serif: true, bold: true }).setOrigin(0.5).setAlpha(0.85));
    }
    c.add(txt(this, 0, h / 2 - u(13), known ? 'C. HOLDEN' : suspect ? 'C.H.?' : 'WHO?', Math.min(15, w / u(7)), '#2b2418', { serif: true, bold: true }).setOrigin(0.5));
    this.pin(c, 0, -h / 2 + u(8));
    return c.setSize(w, h);
  }

  private card(p: Piece, x: number, y: number, w: number, h: number, rot: number, fresh: boolean) {
    const have = hasEvidence(p.id);
    const c = this.add.container(x, y).setRotation(have ? rot : 0);
    const g = this.add.graphics();
    if (have) {
      g.fillStyle(0x000000, 0.45).fillRect(-w / 2 + u(3), -h / 2 + u(5), w, h);
      g.fillStyle(p.bonus ? 0xe9dfc0 : 0xf3ecda, 1).fillRect(-w / 2, -h / 2, w, h);
      g.fillStyle(p.bonus ? 0x2f6f78 : 0x8a2a1e, 0.9).fillRect(-w / 2, -h / 2 + u(14), w, u(3));
      c.add(g);
      const fs = Math.min(17, w / u(8.5), h / u(6.5));
      c.add(txt(this, -w / 2 + u(8), -h / 2 + u(20), p.bonus ? 'BONUS' : 'EVIDENCE', Math.min(10, fs * 0.8), p.bonus ? '#2f6f78' : '#8a2a1e', { bold: true, spacing: 1.5 }));
      const t = this.add.text(-w / 2 + u(8), -h / 2 + u(20) + u(fs), p.name, {
        fontFamily: SERIF,
        fontSize: `${Math.round(u(fs))}px`,
        color: '#2b2418',
        fontStyle: 'bold',
        wordWrap: { width: w - u(16), useAdvancedWrap: true },
      });
      if (t.y + t.height > h / 2 - u(4)) t.setScale(Math.max(0.6, (h / 2 - u(4) - t.y) / t.height));
      c.add(t);
      this.pin(c, 0, -h / 2 + u(8));
      if (fresh) {
        c.setScale(1.3).setAlpha(0);
        this.tweens.add({ targets: c, scale: 1, alpha: 1, duration: 500, delay: 300, ease: 'Back.easeOut' });
      }
    } else {
      g.fillStyle(0x000000, 0.28).fillRect(-w / 2, -h / 2, w, h);
      g.lineStyle(Math.max(1, u(1.4)), 0xe8e2d4, 0.35);
      const dash = u(6);
      for (let xx = -w / 2; xx < w / 2; xx += dash * 2) {
        g.lineBetween(xx, -h / 2, Math.min(xx + dash, w / 2), -h / 2);
        g.lineBetween(xx, h / 2, Math.min(xx + dash, w / 2), h / 2);
      }
      for (let yy = -h / 2; yy < h / 2; yy += dash * 2) {
        g.lineBetween(-w / 2, yy, -w / 2, Math.min(yy + dash, h / 2));
        g.lineBetween(w / 2, yy, w / 2, Math.min(yy + dash, h / 2));
      }
      c.add(g);
      c.add(txt(this, 0, -h * 0.12, '?', Math.min(34, h / u(3.5)), '#e8e2d4', { serif: true, bold: true }).setOrigin(0.5).setAlpha(0.55));
      c.add(txt(this, 0, h * 0.22, p.bonus ? 'BONUS' : 'REQUIRED', Math.min(11, w / u(9)), '#e8e2d4', { bold: true, spacing: 1.5 }).setOrigin(0.5).setAlpha(0.6));
    }
    c.setSize(w, h).setInteractive({ useHandCursor: true });
    c.on('pointerdown', (ptr: Phaser.Input.Pointer) => !isDuplicatePress(ptr) && !modalOpen(this) && this.detail(p));
    return c;
  }

  private detail(p: Piece) {
    const have = hasEvidence(p.id);
    openModal(this, (c, left, top, w) => {
      const ip = u(20);
      let y = top + ip;
      c.add(txt(this, left + ip, y, have ? (p.bonus ? 'BONUS EVIDENCE' : 'EVIDENCE') : 'NOT FOUND YET', 12, COLORS.dim, { bold: true, spacing: 2 }));
      y += u(20);
      const t = txt(this, left + ip, y, have ? p.name : '???', 24, COLORS.goldText, { serif: true, bold: true, wrap: w - 2 * ip });
      c.add(t);
      y += t.height + u(10);
      const b = txt(this, left + ip, y, have ? DETAIL[p.id] ?? '' : `Where: ${p.where}.`, 16, COLORS.text, { wrap: w - 2 * ip });
      c.add(b);
      y += b.height + u(18);
      c.add(makeButton(this, left + w / 2, y + u(22), u(160), u(44), 'CLOSE', 'plain', () => closeModal(this)));
      return y + u(44) + ip - top;
    });
  }
}
