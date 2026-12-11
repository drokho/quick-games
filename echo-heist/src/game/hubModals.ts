/**
 * Hub modals shared by the hideout, the city and the menu: the daily contract, Ruth, letters,
 * Theo's Sundays, a side job's card, and the prequel ("The Honest Man").
 */
import Phaser from 'phaser';
import { COLORS, makeButton, txt } from './ui';
import { u } from './view';
import { LEVELS } from './levels';
import { RUTH_FEE, STORY_EVIDENCE, type SideJobMeta } from './jobs';
import { cash, economy, hasEvidence, payRuth } from './economy';
import { gearById } from './gear';
import { hasSeen, markSeen } from './save';
import {
  BONUS_EVIDENCE,
  PREQUEL_TITLES,
  bonusEvidenceCount,
  fmtCash,
  finaleCleared,
  finaleUnlocked,
  foundersKnown,
  holdenKnown,
  prequelCleared,
  prequelNextIndex,
  sideCleared,
  storyEvidenceCount,
} from './hub';
import {
  CONTRACT_REWARD,
  LETTER_CASH,
  THEO_MAX_WEEK,
  contractDone,
  contractIsGlobal,
  daysToSunday,
  familyHome,
  finishTheoSunday,
  fmtCountdown,
  globalContractLevel,
  letters,
  msToNextDay,
  pastTheoScenes,
  readLetter,
  setAsideForTheo,
  theoFund,
  theoScene,
  theoSundayDue,
  todaysContract,
  type LetterInfo,
} from './daily';
import { dailyBoard } from './boards';
import { startJob } from './flow';
import { buyPrequel, PREQUEL_PRICE, prequelOwnedCached, refreshPrequelOwned } from './prequelAccess';
import { bannerImage, closeModal, markDirty, modalOpen, openModal, pager, toast, type Ctr } from './hubui';
import { sfx } from './audio';

const IP = () => u(20);

/** Painted header across the top of a card. Returns its height. */
function header(scene: Phaser.Scene, c: Ctr, key: string, left: number, top: number, w: number, h: number, focusY = 0.5) {
  // short screens (landscape phones): a thin strip, so the card isn't scaled down to nothing
  if (scene.scale.height < u(560)) h = Math.min(h, u(64));
  const inset = u(3);
  const im = bannerImage(scene, key, left + inset, top + inset, w - 2 * inset, h - inset, focusY);
  const g = scene.add.graphics();
  g.fillGradientStyle(0x0d0f15, 0x0d0f15, 0x0d0f15, 0x0d0f15, 0, 0, 1, 1).fillRect(left + inset, top + h * 0.45, w - 2 * inset, h * 0.55 + 1);
  c.add([im, g]);
  return h;
}

function closeBtn(scene: Phaser.Scene, c: Ctr, cx: number, y: number, label = 'CLOSE') {
  c.add(makeButton(scene, cx, y + u(22), u(160), u(44), label, 'plain', () => closeModal(scene)));
  return y + u(44);
}

function para(scene: Phaser.Scene, c: Ctr, x: number, y: number, s: string, size: number, color: string, w: number, o: { serif?: boolean; italic?: boolean; bold?: boolean; center?: boolean } = {}) {
  const t = txt(scene, o.center ? x + w / 2 : x, y, s, size, color, { wrap: w, align: o.center ? 'center' : 'left', serif: o.serif, italic: o.italic, bold: o.bold });
  if (o.center) t.setOrigin(0.5, 0);
  c.add(t);
  return y + t.height;
}

// ---------------------------------------------------------------- daily contract
export function openContract(scene: Phaser.Scene) {
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    const cx = left + w / 2;
    const con = todaysContract();
    let y = top + ip;
    c.add(txt(scene, cx, y, 'DAILY CONTRACT', 13, COLORS.dim, { bold: true, spacing: 2.5 }).setOrigin(0.5, 0));
    y += u(22);
    if (!con) {
      y = para(scene, c, left + ip, y, 'Clear your first job and Gus will start passing you a contract every day: one of your old jobs, one condition, $150.', 16, COLORS.text, w - 2 * ip, { center: true });
      return closeBtn(scene, c, cx, y + u(16)) + ip;
    }
    const lv = LEVELS.find((l) => l.id === con.levelId)!;
    const done = contractDone();
    y = para(scene, c, left + ip, y, lv.title, 28, COLORS.goldText, w - 2 * ip, { serif: true, center: true }) + u(6);
    y = para(scene, c, left + ip, y, con.bounty.label.toUpperCase(), 17, COLORS.echoText, w - 2 * ip, { bold: true, center: true }) + u(4);
    y = para(scene, c, left + ip, y, done ? `Paid. A new contract in ${fmtCountdown(msToNextDay())}.` : `Pays ${fmtCash(CONTRACT_REWARD)} today. Same job for everyone, new one at midnight UTC.`, 14, done ? COLORS.goldText : COLORS.dim, w - 2 * ip, { center: true }) + u(14);
    // the daily board
    c.add(txt(scene, left + ip, y, "TODAY'S BOARD · FEWEST MOVES", 12, COLORS.dim, { bold: true, spacing: 1.5 }));
    y += u(20);
    const rowH = u(24);
    const rows = 5;
    const listTop = y;
    if (contractIsGlobal(con)) {
      const loading = txt(scene, cx, listTop + u(6), 'Loading…', 14, COLORS.dim).setOrigin(0.5, 0);
      c.add(loading);
      void dailyBoard(rows).then((b) => {
        if (!loading.active) return;
        if (!b || !b.rows.length) {
          loading.setText(b ? 'Nobody yet today. Be the first.' : "Couldn't load the board.");
          return;
        }
        loading.destroy();
        b.rows.forEach((r, i) => {
          const yy = listTop + i * rowH;
          const col = r.mine ? COLORS.goldText : COLORS.text;
          c.add(txt(scene, left + ip, yy, `${r.rank}.  ${r.mine ? `${r.username} (you)` : r.username}`, 15, col, { bold: true }));
          c.add(txt(scene, left + w - ip, yy, `${r.score}`, 15, col, { bold: true }).setOrigin(1, 0));
        });
      });
    } else {
      para(scene, c, left + ip, listTop, `Today's board job is ${globalContractLevel().title}. You haven't cleared it yet, so this one is just for the cash.`, 14, COLORS.dim, w - 2 * ip);
    }
    y = listTop + rows * rowH + u(12);
    const bw = (w - 2 * ip - u(10)) / 2;
    c.add(makeButton(scene, left + ip + bw / 2, y + u(24), bw, u(48), 'CLOSE', 'plain', () => closeModal(scene)));
    c.add(
      makeButton(scene, left + w - ip - bw / 2, y + u(24), bw, u(48), done ? 'PLAY AGAIN' : 'PLAY', 'primary', () =>
        startJob(scene, { campaign: 'main', index: LEVELS.indexOf(lv) }),
      ),
    );
    return y + u(48) + ip - top;
  });
}

// ---------------------------------------------------------------- Ruth
export function openRuth(scene: Phaser.Scene) {
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    const cx = left + w / 2;
    let y = top + header(scene, c, 'place-ruth', left, top, w, u(120));
    y = para(scene, c, left + ip, y - u(30), 'Ruth Calder', 28, COLORS.goldText, w - 2 * ip, { serif: true }) + u(4);
    const paid = economy().ruthPaid;
    y = para(
      scene,
      c,
      left + ip,
      y,
      finaleCleared()
        ? '"Appeal granted. I\'ve never been so glad to be right."'
        : paid
        ? foundersKnown()
          ? '"The fee\'s paid. If those books ever land on my desk, Remy, I won\'t ask how. Your mother\'s appeal will be in front of a judge by morning."'
          : '"The fee\'s paid. Bring me real proof, Remy, and I\'ll file the appeal the same day."'
        : holdenKnown()
          ? '"Bring me what Holden can\'t explain away, and the filing fee. I\'ll do the rest. Your mother already paid enough."'
          : '"Bring me proof. Real proof. And the filing fee. I\'ll do the rest. Your mother already paid enough."',
      15,
      COLORS.text,
      w - 2 * ip,
      { italic: true },
    ) + u(14);
    c.add(txt(scene, left + ip, y, `THE CASE · ${storyEvidenceCount()}/${STORY_EVIDENCE.length} REQUIRED`, 12, COLORS.dim, { bold: true, spacing: 1.5 }));
    y += u(20);
    for (const e of STORY_EVIDENCE) {
      const have = hasEvidence(e.id);
      const lv = LEVELS.find((l) => l.id === e.after);
      c.add(txt(scene, left + ip, y, have ? '✓' : '·', 16, have ? COLORS.goldText : COLORS.dim, { bold: true }));
      y = para(scene, c, left + ip + u(20), y, have ? e.name : `Still missing (clear "${lv?.title ?? '?'}")`, 15, have ? COLORS.text : COLORS.dim, w - 2 * ip - u(20)) + u(4);
    }
    y = para(scene, c, left + ip, y + u(2), `Bonus evidence: ${bonusEvidenceCount()}/${BONUS_EVIDENCE.length}. It makes the case stronger.`, 14, COLORS.echoText, w - 2 * ip) + u(14);
    c.add(txt(scene, left + ip, y, 'THE FILING FEE', 12, COLORS.dim, { bold: true, spacing: 1.5 }));
    c.add(txt(scene, left + w - ip, y - u(4), paid ? 'PAID' : fmtCash(RUTH_FEE), 20, COLORS.goldText, { bold: true }).setOrigin(1, 0));
    y += u(26);
    if (!paid) {
      const can = cash() >= RUTH_FEE;
      y = para(scene, c, left + ip, y, can ? 'You have it. Once you pay, it\'s gone.' : `You have ${fmtCash(cash())}. Side jobs, bounties and Gus's fence help.`, 14, COLORS.dim, w - 2 * ip) + u(10);
      const b = makeButton(scene, cx, y + u(24), w - 2 * ip, u(48), `PAY RUTH ${fmtCash(RUTH_FEE)}`, 'primary', () => {
        if (payRuth(RUTH_FEE)) {
          sfx('loot');
          toast(scene, 'Paid. Ruth has her fee.');
          markDirty(scene);
          openRuth(scene);
        }
      });
      if (!can) b.setEnabled(false);
      c.add(b);
      y += u(58);
    }
    const ready = finaleUnlocked();
    y = para(
      scene,
      c,
      left + ip,
      y,
      finaleCleared()
        ? '"Your mother is coming home, Remy. You did this."'
        : ready
          ? "Founders' Night is on. Find it in the city."
          : foundersKnown()
            ? "Founders' Night opens when the four required pieces are pinned and the fee is paid."
            : 'She files the appeal once the four required pieces are pinned and the fee is paid.',
      15,
      ready ? COLORS.goldText : COLORS.text,
      w - 2 * ip,
      { center: true, bold: ready },
    ) + u(14);
    return closeBtn(scene, c, cx, y) + ip - top;
  });
}

// ---------------------------------------------------------------- letters from Mom
export function openLetters(scene: Phaser.Scene, page = 0) {
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    const cx = left + w / 2;
    let y = top + header(scene, c, 'place-letter', left, top, w, u(110));
    y = para(scene, c, left + ip, y - u(28), 'Letters from Mom', 26, COLORS.goldText, w - 2 * ip, { serif: true }) + u(2);
    const all = letters();
    const home = familyHome();
    y = para(
      scene,
      c,
      left + ip,
      y,
      home
        ? "Mom's home. No more letters."
        : all.length
          ? 'From Larkhill. One a day, and there\'s always a little money folded in.'
          : 'Nothing yet. Mail comes once you\'ve done your first job.',
      14,
      home ? COLORS.goldText : COLORS.dim,
      w - 2 * ip,
    ) + u(12);
    if (all.length) {
      const rowH = u(50);
      const pg = pager(scene, c, all, Math.min(4, all.length), left + ip, y, w - 2 * ip, rowH, u(6), (l, x, yy, ww, hh) => {
        const b = makeButton(scene, x + ww / 2, yy + hh / 2, ww, hh, '', l.unread ? 'primary' : 'plain', () => openLetter(scene, l, Math.floor(all.indexOf(l) / 4)));
        const first = l.text.split('\n').slice(1).join(' ');
        b.add(txt(scene, -ww / 2 + u(12), -hh * 0.18, `Letter ${l.n + 1}`, 16, COLORS.text, { serif: true, bold: true }).setOrigin(0, 0.5));
        const prev = txt(scene, -ww / 2 + u(12), hh * 0.2, first.slice(0, 48) + '…', 12, l.unread ? '#f3e2b5' : COLORS.dim).setOrigin(0, 0.5);
        if (prev.width > ww - u(80)) prev.setScale((ww - u(80)) / prev.width);
        b.add(prev);
        if (l.unread) b.add(txt(scene, ww / 2 - u(12), 0, 'NEW', 13, '#fff6df', { bold: true, spacing: 1.5 }).setOrigin(1, 0.5));
        return [b];
      }, page);
      y += pg.height + u(6);
    }
    const theoLabel = home ? "THEO'S HOME: OLD SUNDAYS" : theoSundayDue() ? 'SUNDAY: THEO IS AT THE FENCE' : 'SUNDAYS WITH THEO';
    c.add(makeButton(scene, cx, y + u(22), w - 2 * ip, u(44), theoLabel, theoSundayDue() ? 'primary' : 'plain', () => openTheo(scene)));
    y += u(56);
    return closeBtn(scene, c, cx, y) + ip - top;
  });
}

export function openLetter(scene: Phaser.Scene, l: LetterInfo, page = 0) {
  const got = l.unread ? readLetter(l.n) : 0;
  if (got) {
    markDirty(scene);
    sfx('page');
  }
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    const cx = left + w / 2;
    let y = top + ip;
    // a sheet of lined prison paper
    const pw = w - 2 * ip;
    const body = txt(scene, left + ip + u(18), y + u(20), l.text, 17, '#2b2418', { serif: true, italic: true, wrap: pw - u(36) });
    const ph = body.height + u(40);
    const g = scene.add.graphics();
    g.fillStyle(0x000000, 0.35).fillRoundedRect(left + ip, y + u(4), pw, ph, u(4));
    g.fillStyle(0xeee3c8, 1).fillRoundedRect(left + ip, y, pw, ph, u(4));
    g.lineStyle(1, 0x9fb4c8, 0.45);
    for (let ly = y + u(30); ly < y + ph - u(8); ly += u(24)) g.lineBetween(left + ip + u(8), ly, left + ip + pw - u(8), ly);
    g.lineStyle(1, 0xc96a5a, 0.4).lineBetween(left + ip + u(12), y + u(6), left + ip + u(12), y + ph - u(6));
    c.add([g, body]);
    y += ph + u(12);
    if (got) {
      c.add(txt(scene, cx, y, `+${fmtCash(got)} folded inside`, 18, COLORS.goldText, { bold: true }).setOrigin(0.5, 0));
      y += u(30);
    }
    const bw = (w - 2 * ip - u(10)) / 2;
    c.add(makeButton(scene, left + ip + bw / 2, y + u(22), bw, u(44), 'ALL LETTERS', 'plain', () => openLetters(scene, page)));
    c.add(makeButton(scene, left + w - ip - bw / 2, y + u(22), bw, u(44), 'CLOSE', 'plain', () => closeModal(scene)));
    return y + u(44) + ip - top;
  });
}

// ---------------------------------------------------------------- Theo
export function openTheo(scene: Phaser.Scene) {
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    const cx = left + w / 2;
    let y = top + header(scene, c, 'place-theo', left, top, w, u(120));
    y = para(scene, c, left + ip, y - u(30), 'Sundays with Theo', 26, COLORS.goldText, w - 2 * ip, { serif: true }) + u(8);
    if (theoSundayDue()) {
      for (const line of theoScene()) {
        const quote = line.startsWith('"');
        y = para(scene, c, left + ip, y, line, 16, quote ? COLORS.text : COLORS.dim, w - 2 * ip, { italic: !quote }) + u(8);
      }
      y += u(4);
      c.add(
        makeButton(scene, cx, y + u(22), w - 2 * ip, u(44), 'SAME TIME NEXT WEEK', 'primary', () => {
          finishTheoSunday();
          markDirty(scene);
          openTheo(scene);
        }),
      );
      return y + u(44) + ip - top;
    }
    if (familyHome()) {
      y = para(scene, c, left + ip, y, "No more fence. Theo's home, and Sunday dinner is at the kitchen table now.", 15, COLORS.text, w - 2 * ip) + u(14);
      const past = pastTheoScenes();
      if (past.length) {
        c.add(makeButton(scene, cx, y + u(20), w - 2 * ip, u(40), `PAST SUNDAYS (${past.length})`, 'ghost', () => openPastSundays(scene, past.length - 1)));
        y += u(50);
      }
      return closeBtn(scene, c, cx, y) + ip - top;
    }
    const d = daysToSunday();
    y = para(scene, c, left + ip, y, d === 0 ? 'You saw him today. Next Sunday, same fence.' : `Next Sunday at the schoolyard fence: ${d === 1 ? 'tomorrow' : `in ${d} days`}.`, 15, COLORS.text, w - 2 * ip) + u(14);
    const fund = theoFund();
    c.add(txt(scene, left + ip, y, 'PUT MONEY ASIDE FOR THEO', 12, COLORS.dim, { bold: true, spacing: 1.5 }));
    y += u(20);
    y = para(scene, c, left + ip, y, fund ? `${fmtCash(fund)} set aside this week. He'll find it at the office.` : 'Leave an envelope at the group home office. Up to $100 a week.', 14, fund ? COLORS.goldText : COLORS.dim, w - 2 * ip) + u(10);
    const amts = [20, 50, 100];
    const bw = (w - 2 * ip - u(16)) / 3;
    amts.forEach((a, i) => {
      const b = makeButton(scene, left + ip + bw / 2 + i * (bw + u(8)), y + u(22), bw, u(44), `$${a}`, 'plain', () => {
        if (setAsideForTheo(a)) {
          sfx('loot');
          markDirty(scene);
          openTheo(scene);
        }
      });
      if (fund + a > THEO_MAX_WEEK || cash() < a) b.setEnabled(false);
      c.add(b);
    });
    y += u(58);
    const past = pastTheoScenes();
    if (past.length) {
      c.add(makeButton(scene, cx, y + u(20), w - 2 * ip, u(40), `PAST SUNDAYS (${past.length})`, 'ghost', () => openPastSundays(scene, past.length - 1)));
      y += u(50);
    }
    return closeBtn(scene, c, cx, y) + ip - top;
  });
}

function openPastSundays(scene: Phaser.Scene, i: number) {
  const past = pastTheoScenes();
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    const cx = left + w / 2;
    let y = top + ip;
    c.add(txt(scene, cx, y, `SUNDAY ${i + 1}`, 13, COLORS.dim, { bold: true, spacing: 2 }).setOrigin(0.5, 0));
    y += u(26);
    for (const line of past[i]) {
      const quote = line.startsWith('"');
      y = para(scene, c, left + ip, y, line, 16, quote ? COLORS.text : COLORS.dim, w - 2 * ip, { italic: !quote }) + u(8);
    }
    y += u(8);
    const bw = (w - 2 * ip - u(20)) / 3;
    const n = past.length;
    c.add(makeButton(scene, left + ip + bw / 2, y + u(22), bw, u(44), '', 'ghost', () => openPastSundays(scene, (i + n - 1) % n), { icon: 'left', iconOnly: true }));
    c.add(makeButton(scene, cx, y + u(22), bw, u(44), 'BACK', 'plain', () => openTheo(scene)));
    c.add(makeButton(scene, left + w - ip - bw / 2, y + u(22), bw, u(44), '', 'ghost', () => openPastSundays(scene, (i + 1) % n), { icon: 'right', iconOnly: true }));
    return y + u(44) + ip - top;
  });
}

// ---------------------------------------------------------------- a side job's card
export function openSideJob(scene: Phaser.Scene, j: SideJobMeta) {
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    let y = top + header(scene, c, `act-${j.district}`, left, top, w, u(100));
    c.add(txt(scene, left + ip, y - u(50), 'SIDE JOB', 12, COLORS.dim, { bold: true, spacing: 2 }));
    y = para(scene, c, left + ip, y - u(30), j.title, 26, COLORS.goldText, w - 2 * ip, { serif: true }) + u(6);
    y = para(scene, c, left + ip, y, j.blurb, 15, COLORS.text, w - 2 * ip) + u(12);
    const done = sideCleared(j);
    c.add(txt(scene, left + ip, y, 'PAY', 12, COLORS.dim, { bold: true, spacing: 1.5 }));
    c.add(txt(scene, left + w - ip, y - u(3), done ? 'CLEARED' : fmtCash(j.reward), 17, COLORS.goldText, { bold: true }).setOrigin(1, 0));
    y += u(24);
    c.add(txt(scene, left + ip, y, 'BOUNTIES', 12, COLORS.dim, { bold: true, spacing: 1.5 }));
    y += u(20);
    for (const b of j.bounties) {
      const ok = economy().bounties.includes(`${j.id}:${b.id}`);
      c.add(txt(scene, left + ip, y, ok ? '✓' : '○', 15, ok ? COLORS.goldText : COLORS.dim, { bold: true }));
      c.add(txt(scene, left + ip + u(22), y, b.label, 15, ok ? COLORS.dim : COLORS.text, { bold: true }));
      c.add(txt(scene, left + w - ip, y, ok ? 'paid' : `+${fmtCash(b.reward)}`, 15, ok ? COLORS.dim : COLORS.goldText, { bold: true }).setOrigin(1, 0));
      y += u(24);
    }
    if (j.evidence) {
      const have = hasEvidence(j.evidence.id);
      y = para(scene, c, left + ip, y + u(4), `Evidence: ${j.evidence.name}${have ? '  (pinned)' : ''}`, 14, COLORS.echoText, w - 2 * ip, { bold: true }) + u(4);
    }
    const notes: string[] = ['Not in the notes: gear allowed (up to 3).'];
    if (j.gift) notes.push(`Gus throws in a free ${gearById(j.gift).name} the first time.`);
    if (j.minigame) notes.push({ lockpick: 'There is a lock to pick.', safe: 'There is a safe to crack.', panel: 'There is an alarm panel to beat.', echosafe: 'There is a two-dial safe: one hand for you, one for your echo.' }[j.minigame]);
    y = para(scene, c, left + ip, y + u(4), notes.join(' '), 13, COLORS.dim, w - 2 * ip) + u(14);
    const bw = (w - 2 * ip - u(10)) / 2;
    c.add(makeButton(scene, left + ip + bw / 2, y + u(24), bw, u(48), 'CLOSE', 'plain', () => closeModal(scene)));
    c.add(makeButton(scene, left + w - ip - bw / 2, y + u(24), bw, u(48), done ? 'PLAY AGAIN' : 'PLAY', 'primary', () => startJob(scene, { campaign: 'side', id: j.id })));
    return y + u(48) + ip - top;
  });
}

// ---------------------------------------------------------------- the prequel
export function openPrequel(scene: Phaser.Scene) {
  markSeen('ui:prequel-opened');
  void refreshPrequelOwned().then((own) => {
    if (own && scene.scene.isActive() && modalOpen(scene) && scene.data.get('prequel-shown-owned') === false) openPrequel(scene);
  });
  const owned = prequelOwnedCached();
  scene.data.set('prequel-shown-owned', owned);
  openModal(scene, (c, left, top, w) => {
    const ip = IP();
    const cx = left + w / 2;
    let y = top + header(scene, c, 'story-elliot', left, top, w, u(130), 0.28);
    c.add(txt(scene, left + ip, y + u(2), 'A PREQUEL', 12, COLORS.dim, { bold: true, spacing: 2.5 }));
    y = para(scene, c, left + ip, y + u(20), 'The Honest Man', 28, COLORS.goldText, w - 2 * ip, { serif: true }) + u(4);
    y = para(scene, c, left + ip, y, 'Eight years ago, Dad walked into the Holden & Rowe vault with a watch nobody knew about. Find out why.', 15, COLORS.text, w - 2 * ip) + u(12);
    const rowH = u(34);
    PREQUEL_TITLES.forEach((t, i) => {
      const open = i === 0 || owned;
      const done = prequelCleared(i);
      const yy = y + i * (rowH + u(4));
      const b = makeButton(scene, cx, yy + rowH / 2, w - 2 * ip, rowH, '', open ? 'plain' : 'ghost', () => open && startJob(scene, { campaign: 'prequel', index: i }));
      b.add(txt(scene, -(w - 2 * ip) / 2 + u(12), 0, `${i + 1}   ${t}`, 16, open ? COLORS.text : '#77725f', { bold: true }).setOrigin(0, 0.5));
      const tag = done ? '✓' : i === 0 && !owned ? 'FREE' : open ? '' : 'LOCKED';
      if (tag) b.add(txt(scene, (w - 2 * ip) / 2 - u(12), 0, tag, done ? 16 : 12, done ? COLORS.goldText : open ? COLORS.echoText : '#5d5a52', { bold: true, spacing: done ? 0 : 1.5 }).setOrigin(1, 0.5));
      if (!open) b.setEnabled(false);
      c.add(b);
    });
    y += PREQUEL_TITLES.length * (rowH + u(4)) + u(10);
    const next = prequelNextIndex();
    const started = hasSeen('honest-intro');
    if (!owned) {
      c.add(
        makeButton(scene, cx, y + u(24), w - 2 * ip, u(48), `UNLOCK JOBS 2-7 · ${PREQUEL_PRICE} BITS`, next > 0 ? 'primary' : 'echo', () => {
          void buyPrequel().then((r) => {
            if (!scene.scene.isActive()) return;
            if (r === 'ok') {
              toast(scene, 'The Honest Man: unlocked');
              openPrequel(scene);
            } else if (r === 'error') toast(scene, "Couldn't reach the shop. Try again later.", COLORS.dangerText);
          });
        }),
      );
      y += u(58);
    }
    const canPlay = next === 0 || owned;
    const bw = (w - 2 * ip - u(10)) / 2;
    c.add(makeButton(scene, left + ip + bw / 2, y + u(24), bw, u(48), 'CLOSE', 'plain', () => closeModal(scene)));
    const play = makeButton(scene, left + w - ip - bw / 2, y + u(24), bw, u(48), started ? 'CONTINUE' : 'PLAY', 'primary', () =>
      startJob(scene, { campaign: 'prequel', index: canPlay ? next : 0 }),
    );
    c.add(play);
    return y + u(48) + ip - top;
  });
}

export { LETTER_CASH };
