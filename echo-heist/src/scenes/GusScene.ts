import Phaser from 'phaser';
import { COLORS, makeButton, panel, txt, type Button } from '../game/ui';
import { u } from '../game/view';
import { playMusic, sfx } from '../game/audio';
import { GEAR } from '../game/gear';
import {
  ECHO_COLORS,
  MAX_GEAR_STOCK,
  UPGRADES,
  buyCosmetic,
  buyGear,
  buyTip,
  buyUpgrade,
  cash,
  economy,
  equipEcho,
  gearCount,
  hasTip,
  hasUpgrade,
  ownsCosmetic,
} from '../game/economy';
import { DISTRICTS, SIDE_JOBS } from '../game/jobs';
import { districtOpen, fmtCash, foundersKnown, tipOffered } from '../game/hub';
import { FENCE_BONUS, FENCE_MAX, fenceCollect, fenceHold, fenceState, fmtCountdown, msToNextDay } from '../game/daily';
import { HINT_PACK, HINT_PRICE, buyHints, earnHintByAd, hintCount, hintCountCached } from '../game/hints';
import { ON_F12 } from '../game/platform';
import { PREMIUM_ECHO_ITEMS, buyPremium, ownsPremium, refreshPremium } from '../game/premium';
import { bannerImage, closeModal, modalOpen, pager, restartOnResize, rowButton, toast, topBar } from '../game/hubui';
import { runTour } from '../game/walkthrough';
import { openGuide } from '../game/guide';

type Tab = 'gear' | 'tips' | 'looks' | 'room' | 'fence';
const TABS: [Tab, string][] = [
  ['gear', 'GEAR'],
  ['tips', 'TIPS'],
  ['looks', 'LOOKS'],
  ['room', 'ROOM'],
  ['fence', 'FENCE'],
];
const LINES: Record<Tab, string> = {
  gear: '"One use each, and not on the jobs in your notes. Don\'t ask me why I know that."',
  tips: '"I hear things. Things cost money. That\'s the whole business, kid."',
  looks: '"A man should look like somebody. Even a kid. Even a ghost."',
  room: '"That storeroom of yours could use a lamp. I know a guy. The guy is me."',
  fence: '"Leave some with me overnight. I move it, you get half again tomorrow. Two hundred, tops."',
};

/** Cash buys at or above this take a second tap. */
const CONFIRM_FROM = 100;

/** Gus Varga's pawnshop: gear, tips, looks, hideout upgrades, the fence, hints. */
export default class GusScene extends Phaser.Scene {
  private tab: Tab = 'gear';
  private page = 0;
  private refreshCash: () => void = () => {};
  private gearRows: Phaser.GameObjects.GameObject[] = [];
  private hintRows: Phaser.GameObjects.GameObject[] = [];

  constructor() {
    super('gus');
  }

  init(d: { tab?: Tab; page?: number }) {
    this.tab = d?.tab ?? 'gear';
    this.page = d?.page ?? 0;
  }

  create() {
    const W = this.scale.width;
    const H = this.scale.height;
    const wide = W > H * 1.1;
    const pad = u(12);
    this.cameras.main.setBackgroundColor(COLORS.bg).fadeIn(200, 0, 0, 0);
    playMusic('theme', this);

    const bannerW = wide ? W * 0.36 : W;
    const bannerH = wide ? H : Math.min(H * 0.3, u(250));
    bannerImage(this, 'place-gus', 0, 0, bannerW, bannerH, 0.5);
    const g = this.add.graphics();
    if (wide) g.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 1, 0, 1).fillRect(bannerW * 0.5, 0, bannerW * 0.5 + 1, H);
    else {
      g.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0.65, 0.65, 0, 0).fillRect(0, 0, W, u(80));
      g.fillGradientStyle(COLORS.bg, COLORS.bg, COLORS.bg, COLORS.bg, 0, 0, 1, 1).fillRect(0, bannerH * 0.45, W, bannerH * 0.55 + 1);
    }
    const bar = topBar(this, "Gus's", () => this.scene.start('hideout'), { help: () => openGuide(this, { tour: 'gus' }) });
    this.refreshCash = bar.refresh;

    const x0 = wide ? bannerW * 0.66 : pad;
    const cw = W - x0 - pad;
    let y = wide ? bar.bottom + u(2) : Math.max(bar.bottom + u(4), bannerH - u(40));
    if (wide) {
      txt(this, pad, H - pad, LINES[this.tab], 15, '#e6dcc4', { italic: true, wrap: bannerW * 0.6 }).setOrigin(0, 1).setShadow(0, u(1), '#000', u(5), true, true);
    } else {
      const q = txt(this, pad, y, LINES[this.tab], 14, '#e6dcc4', { italic: true, wrap: W - 2 * pad }).setShadow(0, u(1), '#000', u(5), true, true);
      y += q.height + u(8);
    }

    // tabs
    const th = u(38);
    const tw = (cw - u(4) * (TABS.length - 1)) / TABS.length;
    const tabBtns = TABS.map(([id, label], i) =>
      makeButton(this, x0 + i * (tw + u(4)) + tw / 2, y + th / 2, tw, th, label, id === this.tab ? 'primary' : 'ghost', () => this.scene.restart({ tab: id }), {
        fontSize: u(15),
      }),
    );
    y += th + u(10);
    const areaH = H - y - pad;
    this.gearRows = [];
    this.hintRows = [];
    this[this.tab](x0, y, cw, areaH);

    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (modalOpen(this)) closeModal(this);
      else this.scene.start('hideout');
    });
    restartOnResize(this);

    // first visit (on the GEAR tab): the walkthrough
    if (this.tab === 'gear')
      runTour(this, 'gus', [
        {
          title: "Gus's counter",
          body: 'GEAR for jobs. TIPS open hidden side jobs (with bonus evidence). LOOKS: echo colors. ROOM: upgrades for the hideout. FENCE: leave cash overnight, get half again tomorrow.',
          target: () => tabBtns,
        },
        {
          title: 'Gear',
          body: foundersKnown()
            ? "One use each, up to 3 per job. Gear only works in side jobs and Founders' Night, never in story jobs: \"Bring nothing. You didn't.\""
            : 'One use each, up to 3 per job. Gear only works in side jobs, never in the jobs in the notes.',
          target: () => this.gearRows.slice(0, 1),
        },
        {
          title: 'Stuck on a story job?',
          body: ON_F12
            ? 'Hints are spare notes: each draws the path for a story job. Here they are free: tap HINT in any story job.'
            : this.hintRows.length
            ? "Hints are spare notes: each draws the path for a story job. Get one free for a short video, or buy a pack."
            : "Hints are spare notes: each draws the path for a story job. They're on the next page of this tab: one free per short video, or buy a pack.",
          target: () => this.hintRows,
        },
      ]);
  }

  /** Rows with a pager when they don't fit. */
  private list<T>(items: T[], x: number, y: number, w: number, h: number, draw: (it: T, x: number, y: number, w: number, h: number) => Phaser.GameObjects.GameObject[]) {
    const gap = u(6);
    let rh = u(58);
    let per = Math.floor((h + gap) / (rh + gap));
    if (per < items.length) {
      rh = Math.max(u(46), rh);
      per = Math.max(1, Math.floor((h - u(44) + gap) / (rh + gap)));
    }
    if (per >= items.length) per = items.length;
    pager(this, null, items, per, x, y, w, rh, gap, draw, this.page);
  }

  /** Pending "are you sure?" on a $100+ buy: which row, and until when. */
  private confirm?: { key: string; until: number; cover: Phaser.GameObjects.Container };

  /**
   * Buys of $100 or more take a second tap: the row turns into "TAP TO CONFIRM · $X" for 3 s.
   * Returns true when the buy should go ahead.
   */
  private confirmed(b: Button, key: string, price: number): boolean {
    if (price < CONFIRM_FROM) return true;
    const p = this.confirm;
    if (p && p.key === key && this.time.now < p.until) {
      p.cover.destroy();
      this.confirm = undefined;
      return true;
    }
    p?.cover.destroy();
    const w = b.width;
    const h = b.height;
    const g = this.add.graphics();
    g.fillStyle(COLORS.gold, 0.96).fillRoundedRect(-w / 2, -h / 2, w, h, Math.min(h * 0.22, u(12)));
    const t = txt(this, 0, 0, `TAP TO CONFIRM · ${fmtCash(price)}`, 17, '#1a1406', { bold: true, spacing: 1.5 }).setOrigin(0.5);
    if (t.width > w - u(16)) t.setScale((w - u(16)) / t.width);
    const cover = this.add.container(0, 0, [g, t]);
    b.add(cover);
    const until = this.time.now + 3000;
    this.confirm = { key, until, cover };
    this.time.delayedCall(3000, () => {
      if (this.confirm?.cover !== cover) return;
      cover.destroy();
      this.confirm = undefined;
    });
    return false;
  }

  private bought(msg: string) {
    sfx('loot');
    toast(this, msg);
    this.refreshCash();
  }

  private restartSoon() {
    this.time.delayedCall(700, () => this.scene.restart({ tab: this.tab }));
  }

  // ---------------------------------------------------------------- tabs
  private gear(x: number, y: number, w: number, h: number) {
    type Item = { kind: 'gear'; i: number } | { kind: 'hints' } | { kind: 'ad' };
    const items: Item[] = [...GEAR.map((_, i) => ({ kind: 'gear' as const, i })), ...(ON_F12 ? [] : [{ kind: 'hints' as const }, { kind: 'ad' as const }])];
    let hintLabel: Phaser.GameObjects.Text | null = null;
    this.list(items, x, y, w, h, (it, xx, yy, ww, hh) => {
      if (it.kind === 'gear') {
        const gd = GEAR[it.i];
        const n = gearCount(gd.id);
        const full = n >= MAX_GEAR_STOCK;
        const b: Button = rowButton(this, xx, yy, ww, hh, `${gd.name}  ·  have ${n}`, gd.blurb, 'plain', () => {
          if (full) return toast(this, `${MAX_GEAR_STOCK} is plenty, kid.`, COLORS.dim);
          if (cash() < gd.price) return toast(this, 'Not enough cash.', COLORS.dangerText);
          if (!this.confirmed(b, `gear:${gd.id}`, gd.price)) return;
          if (buyGear(gd.id, gd.price)) {
            this.bought(`${gd.name} +1`);
            this.scene.restart({ tab: 'gear', page: 0 });
          }
        }, { text: full ? 'FULL' : fmtCash(gd.price), color: full ? COLORS.dim : COLORS.goldText });
        this.gearRows.push(b);
        return [b];
      }
      if (it.kind === 'hints') {
        const b = rowButton(this, xx, yy, ww, hh, `Spare notes ×${HINT_PACK}`, `Hints for story jobs. You have ${hintCountCached()}.`, 'echo', () => {
          void buyHints().then((ok) => {
            if (!this.scene.isActive()) return;
            if (ok) {
              this.bought(`+${HINT_PACK} hints`);
              this.restartSoon();
            }
          });
        }, { text: `${HINT_PRICE} BITS`, color: COLORS.echoText });
        hintLabel = b.list[b.list.length - 2] as Phaser.GameObjects.Text;
        this.hintRows.push(b);
        return [b];
      }
      const b = rowButton(this, xx, yy, ww, hh, 'Watch a video: +1 hint', 'Gus has a TV in the back. Sit through an ad.', 'plain', () => {
        void earnHintByAd().then((ok) => {
          if (!this.scene.isActive()) return;
          if (ok) {
            this.bought('+1 hint');
            this.restartSoon();
          } else toast(this, 'No video right now. Try later.', COLORS.dim);
        });
      }, { text: 'FREE', color: COLORS.echoText });
      this.hintRows.push(b);
      return [b];
    });
    void hintCount().then((n) => {
      const l = hintLabel as Phaser.GameObjects.Text | null;
      if (l?.active) l.setText(`Hints for story jobs. You have ${n}.`);
    });
  }

  private tips(x: number, y: number, w: number, h: number) {
    const tips = SIDE_JOBS.filter((j) => j.tipPrice);
    this.list(tips, x, y, w, h, (j, xx, yy, ww, hh) => {
      const have = hasTip(j.id);
      const open = districtOpen(j.district);
      const offered = tipOffered(j);
      const b: Button = rowButton(
        this,
        xx,
        yy,
        ww,
        hh,
        have ? j.title : `A tip about ${DISTRICTS[j.district]}`,
        have
          ? `On the job board in ${DISTRICTS[j.district]}.`
          : !open
            ? `Gus will talk once ${DISTRICTS[j.district]} is open.`
            : offered
              ? 'Opens a side job with bonus evidence.'
              : "Gus is still asking around. Check back later.",
        have || (open && offered) ? 'plain' : 'ghost',
        () => {
          if (have) return this.scene.start('city', { district: j.district });
          if (!open) return toast(this, `Not yet. ${DISTRICTS[j.district]} first.`, COLORS.dim);
          if (!offered) return toast(this, '"Nothing yet, kid. Give it time."', COLORS.dim);
          if (cash() < j.tipPrice!) return toast(this, 'Not enough cash.', COLORS.dangerText);
          if (!this.confirmed(b, `tip:${j.id}`, j.tipPrice!)) return;
          if (buyTip(j.id, j.tipPrice!)) {
            this.bought(`New side job: ${j.title}`);
            this.restartSoon();
          }
        },
        { text: have ? 'BOUGHT ✓' : fmtCash(j.tipPrice!), color: have || !(open && offered) ? COLORS.dim : COLORS.goldText },
      );
      return [b];
    });
  }

  private looks(x: number, y: number, w: number, h: number) {
    void refreshPremium().then(() => {
      // re-render if the server knows about a purchase we didn't
      const changed = Object.values(PREMIUM_ECHO_ITEMS).some((id) => ownsPremium(id) !== this.data.get(`own-${id}`));
      if (changed && this.scene.isActive() && !modalOpen(this)) this.scene.restart({ tab: 'looks' });
    });
    Object.values(PREMIUM_ECHO_ITEMS).forEach((id) => this.data.set(`own-${id}`, ownsPremium(id)));
    const colors = Object.entries(ECHO_COLORS);
    const eq = economy().equipped.echo;
    const head = txt(this, x, y, 'ECHO COLOR · LOOKS ONLY', 12, COLORS.dim, { bold: true, spacing: 2 });
    void head;
    this.list(colors, x, y + u(22), w, h - u(22), ([key, c], xx, yy, ww, hh) => {
      const premium = PREMIUM_ECHO_ITEMS[key];
      const owned = premium ? ownsPremium(premium) : c.price === 0 || ownsCosmetic(`echo-${key}`);
      const on = eq === key;
      const right = on ? { text: 'WEARING', color: COLORS.echoText } : owned ? { text: 'WEAR', color: COLORS.text } : premium ? { text: `${c.premiumBits} BITS`, color: COLORS.echoText } : { text: fmtCash(c.price), color: COLORS.goldText };
      const b: Button = rowButton(this, xx, yy, ww, hh, `      ${c.name}`, owned ? (on ? 'Your echoes glow this color.' : 'Owned.') : premium ? 'Premium. Never affects play.' : 'Never affects play.', on ? 'echo' : 'plain', () => {
        if (on) return;
        if (owned) {
          equipEcho(key);
          sfx('star');
          return this.scene.restart({ tab: 'looks' });
        }
        if (premium) {
          void buyPremium(premium).then((r) => {
            if (!this.scene.isActive()) return;
            if (r === 'ok') {
              equipEcho(key);
              this.bought(`${c.name} echoes`);
              this.restartSoon();
            } else if (r === 'error') toast(this, "Couldn't reach the shop.", COLORS.dangerText);
          });
          return;
        }
        if (cash() < c.price) return toast(this, 'Not enough cash.', COLORS.dangerText);
        if (!this.confirmed(b, `echo:${key}`, c.price)) return;
        if (buyCosmetic(`echo-${key}`, c.price)) {
          equipEcho(key);
          this.bought(`${c.name} echoes`);
          this.restartSoon();
        }
      }, right);
      const sw = this.add.graphics();
      sw.fillStyle(c.tint, 0.35).fillCircle(-ww / 2 + u(22), -hh * 0.17, u(10));
      sw.fillStyle(c.tint, 1).fillCircle(-ww / 2 + u(22), -hh * 0.17, u(6));
      b.add(sw);
      return [b];
    });
  }

  private room(x: number, y: number, w: number, h: number) {
    this.list(UPGRADES, x, y, w, h, (up, xx, yy, ww, hh) => {
      const have = hasUpgrade(up.id);
      const b: Button = rowButton(this, xx, yy, ww, hh, up.name, up.blurb, have ? 'ghost' : 'plain', () => {
        if (have) return this.scene.start('hideout');
        if (cash() < up.price) return toast(this, 'Not enough cash.', COLORS.dangerText);
        if (!this.confirmed(b, `room:${up.id}`, up.price)) return;
        if (buyUpgrade(up.id)) {
          this.bought(`${up.name}: delivered to the hideout`);
          this.restartSoon();
        }
      }, { text: have ? 'IN THE HIDEOUT' : fmtCash(up.price), color: have ? COLORS.dim : COLORS.goldText });
      return [b];
    });
  }

  private fence(x: number, y: number, w: number, h: number) {
    const st = fenceState();
    const ph = Math.min(h, u(250));
    panel(this, x, y, w, ph, 0.9);
    const ip = u(16);
    let yy = y + ip;
    txt(this, x + ip, yy, 'THE FENCE', 12, COLORS.dim, { bold: true, spacing: 2 });
    yy += u(22);
    const say = (s: string, col: string = COLORS.text, size = 16) => {
      const t = txt(this, x + ip, yy, s, size, col, { wrap: w - 2 * ip });
      yy += t.height + u(10);
    };
    if (st.holding) {
      if (st.holding.ready) {
        say(`Gus has your ${fmtCash(st.holding.amount)}, plus half again.`, COLORS.text, 17);
        makeButton(this, x + w / 2, yy + u(26), w - 2 * ip, u(52), `COLLECT ${fmtCash(st.holding.payout)}`, 'primary', () => {
          const got = fenceCollect();
          if (got) {
            this.bought(`+${fmtCash(got)}`);
            this.restartSoon();
          }
        });
      } else {
        say(`Gus is holding ${fmtCash(st.holding.amount)} for you.`, COLORS.text, 17);
        say(`Back tomorrow: ${fmtCash(st.holding.payout)}. Ready in ${fmtCountdown(msToNextDay())}.`, COLORS.goldText);
      }
      return;
    }
    if (!st.canHold) {
      say(cash() <= 0 ? 'Nothing to hold. Come back with some cash.' : '"One a day, kid. Come back tomorrow."', COLORS.dim);
      return;
    }
    say(`Hand Gus up to ${fmtCash(FENCE_MAX)} today. Tomorrow (UTC) he gives it back with +${Math.round(FENCE_BONUS * 100)}%. One at a time.`, COLORS.text, 15);
    const amts = [50, 100, FENCE_MAX];
    const bw = (w - 2 * ip - u(16)) / 3;
    amts.forEach((a, i) => {
      const b = makeButton(this, x + ip + bw / 2 + i * (bw + u(8)), yy + u(26), bw, u(52), '', 'plain', () => {
        if (fenceHold(a)) {
          this.bought(`Gus holds ${fmtCash(a)}`);
          this.restartSoon();
        }
      });
      b.add(txt(this, 0, -u(9), fmtCash(a), 18, COLORS.text, { bold: true }).setOrigin(0.5));
      b.add(txt(this, 0, u(11), `→ ${fmtCash(a * (1 + FENCE_BONUS))}`, 13, COLORS.goldText, { bold: true }).setOrigin(0.5));
      if (a > st.maxHold) b.setEnabled(false);
    });
  }
}
