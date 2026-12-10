import Phaser from 'phaser';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { ACTS } from '../game/levels';
import { levelsFor, isStory } from '../game/campaigns';
import { runTour, tourActive, type TourStep } from '../game/walkthrough';
import type { CampaignId } from '../game/campaigns';
import { recordClear, currentRank, hasSeen, markSeen, addLifetimeMove, flushLifetimeMoves, recordBest, getBest, getProgress, saveProgress } from '../game/save';
import { fmtTime, levelRecord, submitLevelTime, submitTotalMoves } from '../game/boards';
import type { Rec } from '../game/boards';
import { chapterAfter } from '../game/story';
import { DV, guardSight, isDoor, isOpenTile, isPlate, moveGear, parseLevel, simulate } from '../game/sim';
import type { Dir, LevelDef, Move, ParsedLevel, Pos, SimState } from '../game/sim';
import { afterWin, leaveJob, type JobRef } from '../game/flow';
import { prequelOwnedCached } from '../game/prequelAccess';
import { ON_F12 } from '../game/platform';
import { SIDE_LEVELS } from '../game/sidelevels';
import { FINALE_LEVELS, FINALE_MINIGAMES } from '../game/finale';
import { sideJob, type Bounty } from '../game/jobs';
import { GEAR, MAX_GEAR_PER_JOB, gearById, type GearId } from '../game/gear';
import { addCash, addEvidence, addGear, echoTint, gearCount, markBounty, useGear, economy } from '../game/economy';
import { activeContract, camelCoatAvailable, completeContract, takeCamelCoat, CAMEL_COAT_CASH } from '../game/daily';
import { buyHints, earnHintByAd, hintCount, hintCountCached, useHint, HINT_PACK, HINT_PRICE } from '../game/hints';
import { ALL_SOLUTIONS, LIVE_HINTS } from '../game/solutions';
import { startMinigame, type MinigameKind } from '../game/minigames';
import { COLORS, FONT, echoPips, makeButton, panel, starString, txt, coverImage } from '../game/ui';
import type { Button } from '../game/ui';
import { Rig } from '../game/rig';
import type { CharKey } from '../game/rig';
import { u, px } from '../game/view';
import { LOOT_KEY } from './BootScene';
import { duckMusic, playMusic, sfx } from '../game/audio';
import { FEEDBACK_TEXT, FEEDBACK_TITLE, canComment, markFeedbackAsked, maybeAskLike, openComments, shouldAskFeedback } from '../game/engage';

const PLATE_COLORS: Record<string, number> = { a: 0xffa94d, b: 0xb197fc, c: 0x38d9a9, d: 0xf783ac };
const MOVE_MS = 340;
/** Height of the tool row (HINT on story jobs, gear on side jobs and the finale). */
const toolH = () => u(40);
const HEIGHT: Record<CharKey, number> = { thief: 1.55, guard: 1.72, mark: 1.66, elliot: 1.72 };
/** Honest folk (and the valuables that aren't yours) are marked in this soft blue-green. */
const HONEST_COLOR = 0x8ce99a;
const DROP_COLOR = 0x74c0fc;

/** "ACT 2 · THE DOCKS", or the level's own heading (the prequel's jobs). */
const headingFor = (def: LevelDef) => def.heading ?? `ACT ${def.act + 1} · ${ACTS[def.act].toUpperCase()}`;

interface Actor {
  rig: Rig;
  shadow: Phaser.GameObjects.Image;
  badge?: Phaser.GameObjects.Text;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  t: number;
  moving: boolean;
  placed: boolean;
}

/** Gear you can throw or use (soft shoes are worn for the whole job). */
type ActiveGear = 'smoke' | 'noise' | 'pick';
const ACTIVE_GEAR: ActiveGear[] = ['smoke', 'noise', 'pick'];
const GEAR_SHORT: Record<GearId, string> = { smoke: 'SMOKE', noise: 'NOISE', pick: 'PICK', shoes: 'SHOES' };
const SMOKE_COLOR = 0xb8c0cc;
const SAFE_COLOR = 0xe9c46a;
const CAMEL_COLOR = 0xd9a45b;
/** Bonus purses (optional guests) pay this on a side job's first clear. */
const BONUS_PURSE_CASH = 15;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/** The man in the camel coat: walks back and forth over `path`, outside the sim (he blocks nothing). */
interface Camel {
  path: Pos[];
}

interface WinInfo {
  stars: number;
  used: number;
  earned: number;
  /** Extra lines for the win card: [text, color]. */
  extras?: [string, string][];
  rankUp: string | null;
  ms: number;
  moves: number;
  bestMs: boolean;
  bestMoves: boolean;
}

interface SceneData {
  index?: number;
  /** Which campaign `index` counts into (default: the main story). */
  campaign?: CampaignId;
  /** Side jobs: which one. */
  sideId?: string;
  /** Finale: which stage (0-based). */
  stage?: number;
  /** Side jobs / finale: the gear brought (picked on the intro card). */
  loadout?: Partial<Record<GearId, number>>;
  /** Gear already taken from the inventory for this job (kept in step with the moves). */
  spent?: Partial<Record<ActiveGear, number>>;
  /** A hint was used: keep showing its path for this attempt. */
  hint?: boolean;
  camel?: Camel | null;
  camelTaken?: boolean;
  echoes?: Move[][];
  live?: Move[];
  trails?: Pos[][];
  skipIntro?: boolean;
  win?: WinInfo | null;
  elapsed?: number;
  timing?: boolean;
}

interface Layout {
  mode: 'stack' | 'side';
  T: number;
  ox: number;
  oy: number;
  board: { x: number; y: number; w: number; h: number };
  B: number;
  pad: number;
}

export default class GameScene extends Phaser.Scene {
  private index = 0;
  private campaign: CampaignId = 'main';
  private job!: JobRef;
  private loadout: Partial<Record<GearId, number>> = {};
  private spent: Partial<Record<ActiveGear, number>> = {};
  private armed: ActiveGear | null = null;
  private hint = false;
  private camel: Camel | null = null;
  private camelTaken = false;
  private camelA: Actor | null = null;
  private mgBusy = false;
  private hintBusy = false;
  private toolBtns: Partial<Record<ActiveGear | 'hint', Button>> = {};
  private toolY = 0;
  private gearG!: Phaser.GameObjects.Graphics;
  private smokeImgs: Phaser.GameObjects.Image[] = [];
  private hintPathG!: Phaser.GameObjects.Graphics;
  private safeImgs: Record<string, { closed: Phaser.GameObjects.GameObject[]; open: Phaser.GameObjects.GameObject[] }> = {};
  private lv!: ParsedLevel;
  private echoes: Move[][] = [];
  private trails: Pos[][] = [];
  private live: Move[] = [];
  private state!: SimState;
  private skipIntro = false;
  private win: WinInfo | null = null;
  private askingFeedback = false;
  /** Level timer: starts on the first move, pauses during modals and videos. */
  private elapsed = 0;
  private timing = false;
  private shownTenth = -1;
  private record: Rec | null | undefined = undefined;
  private adBusy = false;
  private hudTime!: Phaser.GameObjects.Text;
  private hudRecord!: Phaser.GameObjects.Text;
  private winRecordText: Phaser.GameObjects.Text | null = null;

  private L!: Layout;
  private T = 72;
  private ox = 0;
  private oy = 0;
  private act = 0;

  private lightG!: Phaser.GameObjects.Graphics;
  private markG!: Phaser.GameObjects.Graphics;
  private hintG!: Phaser.GameObjects.Graphics;
  private plateGlow: Record<string, Phaser.GameObjects.Image> = {};
  private doorImgs: Record<string, { door: Phaser.GameObjects.Image; frame: Phaser.GameObjects.Graphics; lamp: Phaser.GameObjects.Image }> = {};
  private lootImgs: Record<string, Phaser.GameObjects.Image[]> = {};
  private dropImgs: Record<string, { full: Phaser.GameObjects.GameObject[]; glow: Phaser.GameObjects.Image }> = {};

  private liveA!: Actor;
  private echoA: Actor[] = [];
  private guardA: Actor[] = [];
  private markA: Actor[] = [];

  private hudTurn!: Phaser.GameObjects.Text;
  private hudLoot!: Phaser.GameObjects.Text;
  private hudEchoes!: Phaser.GameObjects.Text;
  private pips: Phaser.GameObjects.Graphics | null = null;
  private pipPos = { x: 0, y: 0, r: 4 };
  private msg!: Phaser.GameObjects.Text;
  private msgHome = 0;
  private msgBg: Phaser.GameObjects.Graphics | null = null;
  private hudBottom = 0;
  private rewindBtn!: Button;
  private undoBtn!: Button;
  private clearBtn!: Button;

  private modal: Phaser.GameObjects.Container | null = null;
  /** When the open modal appeared (keyboard confirm waits a moment). */
  private modalAt = 0;
  private pendingLoopEnd = false;
  /** True on a fresh start of the job (not a resize / replay of the same run): roll the camel coat. */
  private campInit = false;

  constructor() {
    super('game');
  }

  init(data: SceneData) {
    this.campaign = data.campaign ?? 'main';
    this.index = data.index ?? 0;
    if (this.campaign === 'side') this.index = Math.max(0, SIDE_LEVELS.findIndex((l) => l.id === data.sideId));
    if (this.campaign === 'finale') this.index = Math.min(FINALE_LEVELS.length - 1, Math.max(0, data.stage ?? 0));
    const id = this.levels()[this.index]?.id ?? '';
    this.job =
      this.campaign === 'side'
        ? { campaign: 'side', id }
        : this.campaign === 'finale'
          ? { campaign: 'finale', stage: this.index }
          : { campaign: this.campaign, index: this.index };
    this.loadout = data.loadout ?? {};
    this.spent = data.spent ?? {};
    this.armed = null;
    this.hint = !!data.hint;
    this.camel = data.camel === undefined ? null : data.camel;
    this.camelTaken = !!data.camelTaken;
    this.camelA = null;
    this.mgBusy = false;
    this.hintBusy = false;
    this.toolBtns = {};
    this.safeImgs = {};
    this.smokeImgs = [];
    this.msgBg = null;
    this.campInit = data.camel === undefined;
    this.echoes = data.echoes ?? [];
    this.trails = data.trails ?? [];
    this.live = data.live ?? [];
    this.skipIntro = !!data.skipIntro;
    this.win = data.win ?? null;
    this.askingFeedback = false;
    this.elapsed = data.elapsed ?? 0;
    this.timing = data.timing ?? false;
    this.shownTenth = -1;
    this.adBusy = false;
    this.winRecordText = null;
    this.record = undefined;
    this.echoA = [];
    this.guardA = [];
    this.markA = [];
    this.plateGlow = {};
    this.doorImgs = {};
    this.lootImgs = {};
    this.dropImgs = {};
    this.pips = null;
    this.modal = null;
    this.pendingLoopEnd = false;
  }

  create(): void {
    const def = this.levels()[this.index];
    if (!def) {
      leaveJob(this, this.job);
      return;
    }
    // The prequel's paywall: job 1 is free, the rest need the unlock.
    if (this.campaign === 'prequel' && this.index > 0 && !prequelOwnedCached()) {
      this.scene.start('menu', { open: 'prequel' });
      return;
    }
    // Side jobs: Gus hands over a free item the first time (it teaches the gear).
    const sj = this.campaign === 'side' ? sideJob(def.id) : undefined;
    if (sj?.gift && !hasSeen(`gift:${sj.id}`)) {
      markSeen(`gift:${sj.id}`);
      addGear(sj.gift, 1);
      this.time.delayedCall(400, () => this.toast(`Gus slipped you a ${gearById(sj.gift!).name}.`));
    }
    // The man in the camel coat (main story only, once a day).
    if (this.campInit) this.camel = this.campaign === 'main' && camelCoatAvailable() ? this.placeCamel(def) : null;
    this.lv = parseLevel(def, this.gearAllowed() && (this.loadout.shoes ?? 0) > 0 ? { softShoes: true } : {});
    this.act = def.act;
    this.cameras.main.setBackgroundColor(COLORS.bg);
    playMusic(def.act < 2 ? 'heist-a' : 'heist-b', this);
    this.L = this.computeLayout();
    this.T = this.L.T;
    this.ox = this.L.ox;
    this.oy = this.L.oy;

    this.drawBackdrop();
    this.drawStaticBoard();
    this.buildDynamicBoard();

    this.lv.guardStarts.forEach(() => this.guardA.push(this.makeActor('guard')));
    this.lv.markStarts.forEach(() => this.markA.push(this.makeActor('mark')));
    if (this.camel) {
      this.camelA = this.makeActor('mark');
      this.camelA.badge = this.add
        .text(0, 0, '$', { fontFamily: FONT, fontSize: px(18), color: '#1a1206', fontStyle: '700', backgroundColor: hex(CAMEL_COLOR), padding: { x: u(5), y: u(1) } })
        .setOrigin(0.5, 1)
        .setDepth(3000);
    }
    this.liveA = this.makeActor(this.playerRig());
    this.rebuildEchoActors();

    this.buildHud();
    this.buildControls();
    this.buildTools();
    this.setupInput();

    this.recompute(false);
    this.drawHintPath();
    this.updateTimeHud(true);
    if (isStory(this.campaign))
      void levelRecord(def.id).then((r) => {
        if (!this.scene.isActive() || this.lv.def.id !== def.id) return;
        this.record = r;
        this.updateRecordHud();
      });
    else this.record = null;
    if (this.win) this.showWin();
    else if (!this.skipIntro) this.showIntro();
    else if (this.live.length || this.echoes.length) this.handleEvents(true);
    if (!this.win && this.skipIntro) this.toolTour();

    // Re-layout on any resize (fold/unfold, rotation): rebuild the scene with the same run.
    const onResize = () => this.relayout();
    this.scale.on('resize', onResize);
    this.events.once('shutdown', () => this.scale.off('resize', onResize));

    if (!this.skipIntro) {
      try {
        RundotGameAPI.analytics.recordCustomEvent('level_start', { level: def.id });
      } catch {
        /* analytics is best-effort */
      }
    }
  }

  private levels() {
    return levelsFor(this.campaign);
  }

  private isLast() {
    return this.index === this.levels().length - 1;
  }

  /** Remy, or Elliot in the prequel (echoes look like whoever recorded them). */
  private playerRig(): CharKey {
    return this.campaign === 'prequel' ? 'elliot' : 'thief';
  }

  /** Gear: side jobs and the finale only, never story (leaderboard) jobs. */
  private gearAllowed() {
    return this.campaign === 'side' || this.campaign === 'finale';
  }

  /** Data that restarts this job from scratch (REPLAY). */
  private freshData(): SceneData {
    return { index: this.index, campaign: this.campaign, sideId: this.campaign === 'side' ? this.lv.def.id : undefined, stage: this.campaign === 'finale' ? this.index : undefined };
  }

  private relayout() {
    this.scene.restart({
      ...this.freshData(),
      loadout: this.loadout,
      spent: this.spent,
      hint: this.hint,
      camel: this.camel,
      camelTaken: this.camelTaken,
      echoes: this.echoes,
      live: this.live,
      trails: this.trails,
      skipIntro: true,
      win: this.win,
      elapsed: this.elapsed,
      timing: this.timing,
    } satisfies SceneData);
  }

  // ---------------------------------------------------------------- layout

  private computeLayout(): Layout {
    const W = this.scale.width;
    const H = this.scale.height;
    const pad = u(12);
    const gw = this.lv.w;
    const gh = this.lv.h + 0.75 + 0.25; // headroom for tall characters + wall lip

    // Stacked (portrait): HUD on top, board, message, controls at the bottom.
    let sB = Math.min(u(62), (W - 2 * pad - u(16)) / 5.1);
    const hudH = u(78);
    const msgH = u(54) + toolH() + u(6); // the message line + the tool row (hints / gear) above it
    let areaH = H - hudH - msgH - (3 * sB + u(12)) - pad * 2.5;
    const Ts = Math.max(8, Math.min((W - 2 * pad) / gw, areaH / gh));
    const slack = areaH - Ts * gh;
    if (slack > 0) sB = Math.min(sB * 1.28, sB + slack / 4, (W - 2 * pad - u(16)) / 5.1);
    areaH = H - hudH - msgH - (3 * sB + u(12)) - pad * 2.5;

    // Side (wide / square / landscape): board on the left, a control panel on the right.
    let wB = u(60);
    const need = (b: number) => u(120) + u(120) + toolH() + 3 * b + u(12) + 1.75 * b + u(28) + 2 * pad;
    if (need(wB) > H) wB = Math.max(u(30), (H - 2 * pad - u(150) - toolH()) / 4.75);
    const panelW = Math.max(3 * wB + u(12), u(200)) + 2 * pad;
    const Tw = Math.max(8, Math.min((W - panelW - 2 * pad) / gw, (H - 2 * pad) / gh));

    const side = Tw > Ts * 1.06;
    const T = Math.floor(Math.min(side ? Tw : Ts, u(150)));
    const board = side
      ? { x: pad, y: pad, w: W - panelW - 2 * pad, h: H - 2 * pad }
      : { x: pad, y: hudH + pad * 0.5, w: W - 2 * pad, h: areaH };
    const ox = Math.floor(board.x + (board.w - T * this.lv.w) / 2);
    const oy = Math.floor(board.y + (board.h - T * gh) / 2 + T * 0.75);
    return { mode: side ? 'side' : 'stack', T, ox, oy, board, B: side ? wB : sB, pad };
  }

  // ---------------------------------------------------------------- drawing

  private cx(x: number) {
    return this.ox + x * this.T + this.T / 2;
  }
  private cy(y: number) {
    return this.oy + y * this.T + this.T / 2;
  }
  private feetY(y: number) {
    return this.oy + y * this.T + this.T * 0.8;
  }

  private drawBackdrop() {
    const W = this.scale.width;
    const H = this.scale.height;
    const bg = coverImage(this, `act-${this.act}`, W / 2, H / 2, W, H);
    bg.setAlpha(0.3).setTint(0x6a7a90);
    const v = this.add.image(W / 2, H / 2, 'vignette').setDisplaySize(W * 1.4, H * 1.4);
    v.setAlpha(0.9);
  }

  private drawStaticBoard() {
    const T = this.T;
    const { w, h, tiles } = this.lv;
    const sh = this.add.graphics();
    sh.fillStyle(0x000000, 0.6).fillRoundedRect(this.ox - u(6), this.oy - u(6), w * T + u(12), h * T + T * 0.3 + u(12), u(10));

    const rng = new Phaser.Math.RandomDataGenerator([this.lv.def.id]);
    const rotate = this.act === 0 || this.act === 3; // planks & parquet only look right one way
    const floorTint = (v: number) => Phaser.Display.Color.GetColor(v, v, v);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const t = tiles[y][x];
        if (t === '#') continue;
        const im = this.add.image(this.cx(x), this.cy(y), `floor-${this.act}`).setDisplaySize(T + 1, T + 1);
        im.setAngle(rotate ? rng.pick([0, 90, 180, 270]) : rng.pick([0, 180]));
        im.setTint(floorTint(rng.between(158, 178)));
      }
    // one warm lamp pool over the room, like the style frame
    const pool = this.add.image(this.ox + (w * T) / 2, this.oy + (h * T) / 2, 'glow');
    pool.setDisplaySize(w * T * 1.1, h * T * 1.1).setTint(COLORS.light).setAlpha(0.16).setBlendMode(Phaser.BlendModes.ADD);

    // plates (static base; glow is dynamic)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const t = tiles[y][x];
        if (isPlate(t)) {
          const glow = this.add.image(this.cx(x), this.cy(y), 'glow').setTint(PLATE_COLORS[t]).setBlendMode(Phaser.BlendModes.ADD);
          glow.setDisplaySize(T * 1.25, T * 1.25);
          this.plateGlow[`${x},${y}`] = glow;
          const pl = this.add.image(this.cx(x), this.cy(y), 'plate');
          pl.setScale((T * 0.74) / pl.width).setTint(0xbbbbbb);
          const ring = this.add.graphics();
          ring.lineStyle(Math.max(2, T * 0.035), PLATE_COLORS[t], 0.9).strokeRoundedRect(this.cx(x) - T * 0.3, this.cy(y) - T * 0.27, T * 0.6, T * 0.5, T * 0.05);
        }
        if (t === 'E') {
          const g = this.add.image(this.cx(x), this.cy(y) + T * 0.2, 'glow').setTint(0x69db7c).setBlendMode(Phaser.BlendModes.ADD);
          g.setDisplaySize(T * 1.4, T * 0.9).setAlpha(0.55);
          const ex = this.add.image(this.cx(x), this.oy + (y + 1) * T - T * 0.06, 'exit').setOrigin(0.5, 1);
          ex.setDisplaySize(T * 0.86, T * 1.02);
          this.tweens.add({ targets: g, alpha: 0.3, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
        }
      }

    // walls: dark top + a lit front face where the wall meets open floor (3/4 view)
    const wallKey = `wall-${this.act}`;
    const tex = this.textures.get(wallKey).getSourceImage() as HTMLImageElement;
    const face = T * 0.3;
    const wg = this.add.graphics();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (tiles[y][x] !== '#') continue;
        const px0 = this.ox + x * T;
        const py0 = this.oy + y * T;
        const top = this.add.image(px0, py0, wallKey).setOrigin(0, 0).setDisplaySize(T + 1, T + 1);
        top.setTint(0x3c3a38);
        const below = tiles[y + 1]?.[x];
        if (below !== '#') {
          const f = this.add.image(px0, py0 + T, wallKey).setOrigin(0, 0);
          f.setScale((T + 1) / tex.width);
          f.setCrop(0, 0, tex.width, face / ((T + 1) / tex.width));
          f.setTint(0x9a948a);
          wg.fillStyle(0x000000, 0.35).fillRect(px0, py0 + T + face * 0.55, T + 1, face * 0.45);
          wg.fillStyle(0xffffff, 0.08).fillRect(px0, py0 + T - 1, T + 1, Math.max(1, T * 0.02));
        }
      }
    wg.setDepth(1);
  }

  private buildDynamicBoard() {
    const T = this.T;
    const { w, h, tiles } = this.lv;
    this.lightG = this.add.graphics().setBlendMode(Phaser.BlendModes.ADD).setDepth(2);
    this.markG = this.add.graphics().setDepth(2);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const t = tiles[y][x];
        if (isDoor(t)) {
          const col = PLATE_COLORS[t.toLowerCase()];
          const frame = this.add.graphics().setDepth(3);
          const px0 = this.ox + x * T;
          const py0 = this.oy + y * T;
          frame.fillStyle(0x1a1410, 1).fillRect(px0, py0, T * 0.1, T).fillRect(px0 + T * 0.9, py0, T * 0.1, T);
          frame.fillStyle(col, 0.25).fillRect(px0 + T * 0.1, py0 + T * 0.45, T * 0.8, T * 0.1);
          const door = this.add.image(this.cx(x), py0 + T, 'door').setOrigin(0.5, 1).setDisplaySize(T * 0.96, T * 1.12).setDepth(3);
          const lamp = this.add.image(this.cx(x), py0 - T * 0.08, 'glow').setTint(col).setBlendMode(Phaser.BlendModes.ADD);
          lamp.setDisplaySize(T * 0.55, T * 0.55).setDepth(4);
          this.doorImgs[`${x},${y}`] = { door, frame, lamp };
        }
      }
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (tiles[y][x] === '%') this.drawNotYours(x, y);
        else if (tiles[y][x] === '*') this.drawDrop(x, y);
        else if (tiles[y][x] === '&') this.drawSafe(x, y);
      }
    const lootKey = this.lv.def.lootArt ?? LOOT_KEY[this.act];
    for (const { x, y } of this.lv.lootStarts) {
      const k = `${x},${y}`;
      const shadow = this.add.image(this.cx(x), this.cy(y) + T * 0.2, 'shadow').setDisplaySize(T * 0.6, T * 0.22).setDepth(4);
      const im = this.add.image(this.cx(x), this.cy(y) + T * 0.22, lootKey).setOrigin(0.5, 1).setDepth(4);
      im.setScale((T * 0.58) / Math.max(im.width, im.height));
      const glint = this.add.image(this.cx(x), this.cy(y), 'glow').setTint(COLORS.gold).setBlendMode(Phaser.BlendModes.ADD).setDepth(4);
      glint.setDisplaySize(T * 0.9, T * 0.9).setAlpha(0.25);
      this.tweens.add({ targets: glint, alpha: 0.08, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.lootImgs[k] = [shadow, im, glint];
    }
    this.hintG = this.add.graphics().setDepth(5);
    this.hintPathG = this.add.graphics().setDepth(5);
    this.gearG = this.add.graphics().setDepth(3500);
  }

  /** Which minigame this job's `&` tiles run, and how hard (by district). */
  private minigame(): { kind: MinigameKind; difficulty: 1 | 2 | 3 } {
    const id = this.lv.def.id;
    if (this.campaign === 'finale') return FINALE_MINIGAMES[id] ?? { kind: 'safe', difficulty: 3 };
    if (this.lv.def.minigame) return this.lv.def.minigame;
    const j = sideJob(id);
    const d = j?.district ?? this.lv.def.act;
    return { kind: j?.minigame ?? 'lockpick', difficulty: d >= 3 ? 3 : d >= 2 ? 2 : 1 };
  }

  /** A `&`: a locked cabinet, a wall safe or an alarm panel. Solid; bump it to try your hand. */
  private drawSafe(x: number, y: number) {
    const T = this.T;
    const kind = this.minigame().kind;
    const px0 = this.ox + x * T;
    const py0 = this.oy + y * T;
    const glow = this.add.image(this.cx(x), this.cy(y), 'glow').setTint(SAFE_COLOR).setBlendMode(Phaser.BlendModes.ADD).setDepth(3);
    glow.setDisplaySize(T * 1.4, T * 1.4).setAlpha(0.4);
    this.tweens.add({ targets: glow, alpha: 0.15, duration: 1000, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.add.image(this.cx(x), py0 + T * 0.92, 'shadow').setDisplaySize(T * 0.85, T * 0.25).setDepth(3);
    const g = this.add.graphics().setDepth(3);
    const bx = px0 + T * 0.14;
    const by = py0 + T * 0.1;
    const bw = T * 0.72;
    const bh = T * 0.8;
    const lw = Math.max(1.5, T * 0.03);
    g.fillStyle(kind === 'panel' ? 0x1d2530 : kind === 'safe' || kind === 'echosafe' ? 0x2c2a26 : 0x3a2a1c, 1).fillRoundedRect(bx, by, bw, bh, T * 0.06);
    g.lineStyle(lw, SAFE_COLOR, 0.95).strokeRoundedRect(bx, by, bw, bh, T * 0.06);
    const closed = this.add.graphics().setDepth(3);
    const open = this.add.graphics().setDepth(3);
    const ccx = bx + bw / 2;
    const ccy = by + bh * 0.5;
    if (kind === 'echosafe') {
      // two small dials side by side, the left one in echo cyan
      for (const [dx, col] of [[-0.2, COLORS.echo], [0.2, 0xd8c8a0]] as const) {
        const x0 = ccx + bw * dx;
        closed.lineStyle(lw, col, 1).strokeCircle(x0, ccy, bw * 0.15);
        closed.fillStyle(col, 1).fillCircle(x0, ccy, bw * 0.04);
        closed.lineBetween(x0, ccy, x0, ccy - bw * 0.12);
      }
    } else if (kind === 'safe') {
      closed.lineStyle(lw, 0xd8c8a0, 1).strokeCircle(ccx, ccy, bw * 0.24);
      closed.fillStyle(0xd8c8a0, 1).fillCircle(ccx, ccy, bw * 0.06);
      closed.lineBetween(ccx, ccy, ccx, ccy - bw * 0.2);
    } else if (kind === 'panel') {
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) closed.fillStyle([0xe0563f, 0x38d9a9, 0xffd98a][(i + j) % 3], 0.9).fillRect(bx + bw * (0.18 + i * 0.24), by + bh * (0.2 + j * 0.22), bw * 0.16, bh * 0.14);
    } else {
      closed.lineStyle(lw, 0x8a6a40, 1).lineBetween(ccx, by + bh * 0.08, ccx, by + bh * 0.92);
      closed.fillStyle(0xd8c8a0, 1).fillCircle(ccx + bw * 0.14, ccy, bw * 0.07);
      closed.fillStyle(0x0b0d12, 1).fillRect(ccx + bw * 0.12, ccy, bw * 0.04, bh * 0.1);
    }
    // cracked: a dark open box, empty
    open.fillStyle(0x07080c, 0.95).fillRoundedRect(bx + bw * 0.1, by + bh * 0.1, bw * 0.8, bh * 0.8, T * 0.04);
    open.lineStyle(lw, SAFE_COLOR, 0.5).strokeRoundedRect(bx + bw * 0.1, by + bh * 0.1, bw * 0.8, bh * 0.8, T * 0.04);
    this.safeImgs[`${x},${y}`] = { closed: [closed, glow], open: [open] };
  }

  /** The man in the camel coat: a back-and-forth walk on plain floor, far from the start. */
  private placeCamel(def: LevelDef): Camel | null {
    const lv = parseLevel(def);
    const free = (x: number, y: number) => lv.tiles[y]?.[x] === '.' && !(x === lv.start.x && y === lv.start.y);
    let best: { path: Pos[]; score: number } | null = null;
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
    ]) {
      for (let y = 0; y < lv.h; y++)
        for (let x = 0; x < lv.w; x++) {
          if (!free(x, y) || free(x - dx, y - dy)) continue; // start of a run
          const run: Pos[] = [];
          for (let i = 0; free(x + i * dx, y + i * dy) && run.length < 4; i++) run.push({ x: x + i * dx, y: y + i * dy });
          if (run.length < 3) continue;
          const dist = Math.min(...run.map((p) => Math.abs(p.x - lv.start.x) + Math.abs(p.y - lv.start.y)));
          const score = dist * 10 + run.length + (dx ? 0.5 : 0);
          if (dist >= 3 && (!best || score > best.score)) best = { path: run, score };
        }
    }
    return best ? { path: best.path } : null;
  }

  /** Where he is (and which way he faces) at the start of `turn`. */
  private camelAt(turn: number): { x: number; y: number; facing: Dir } {
    const p = this.camel!.path;
    const n = p.length;
    const cyc = 2 * (n - 1);
    const i = turn % cyc;
    const at = i < n ? p[i] : p[cyc - i];
    const j = (turn + 1) % cyc;
    const nxt = j < n ? p[j] : p[cyc - j];
    const facing: Dir = nxt.x > at.x ? 'R' : nxt.x < at.x ? 'L' : nxt.y > at.y ? 'D' : 'U';
    return { ...at, facing };
  }

  /** The hint's path ("a spare note"): the first echo's walk, or the first live moves. */
  private drawHintPath() {
    const g = this.hintPathG;
    g.clear();
    if (!this.hint) return;
    const id = this.lv.def.id;
    const echo = ALL_SOLUTIONS[id]?.[0];
    const moves = (echo ?? (LIVE_HINTS[id] ?? '').slice(0, 8)).split('') as Move[];
    const T = this.T;
    const pts: { x: number; y: number; waits: number }[] = [{ ...this.lv.start, waits: 0 }];
    for (let t = 1; t <= moves.length; t++) {
      const st = simulate(this.lv, [], moves.slice(0, t));
      const last = pts[pts.length - 1];
      if (st.live.x === last.x && st.live.y === last.y) last.waits++;
      else pts.push({ x: st.live.x, y: st.live.y, waits: 0 });
    }
    const col = 0xfff1c8;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      for (let k = 1; k <= 4; k++) {
        const f = k / 5;
        g.fillStyle(col, 0.55).fillCircle(this.cx(a.x + (b.x - a.x) * f), this.cy(a.y + (b.y - a.y) * f) + T * 0.1, Math.max(1.5, T * 0.03));
      }
    }
    pts.forEach((p, i) => {
      const last = i === pts.length - 1;
      g.lineStyle(Math.max(1.5, T * 0.03), col, 0.8).strokeCircle(this.cx(p.x), this.cy(p.y) + T * 0.1, T * (last ? 0.18 : 0.08));
      if (p.waits)
        this.add
          .text(this.cx(p.x) + T * 0.22, this.cy(p.y) - T * 0.12, `wait ${p.waits}`, { fontFamily: FONT, fontSize: px(12), color: '#fff1c8', fontStyle: '700' })
          .setOrigin(0.5)
          .setShadow(0, 1, '#000', 3, true, true)
          .setDepth(3600);
    });
  }

  /** Someone else's valuables: a cool, untouchable pile with a "not yours" ring. */
  private drawNotYours(x: number, y: number) {
    const T = this.T;
    const g = this.add.graphics().setDepth(4);
    g.fillStyle(HONEST_COLOR, 0.12).fillRoundedRect(this.ox + x * T + T * 0.06, this.oy + y * T + T * 0.06, T * 0.88, T * 0.88, T * 0.1);
    g.lineStyle(Math.max(1.5, T * 0.03), HONEST_COLOR, 0.7).strokeRoundedRect(this.ox + x * T + T * 0.06, this.oy + y * T + T * 0.06, T * 0.88, T * 0.88, T * 0.1);
    this.add.image(this.cx(x), this.cy(y) + T * 0.2, 'shadow').setDisplaySize(T * 0.55, T * 0.2).setDepth(4);
    const im = this.add.image(this.cx(x), this.cy(y) + T * 0.22, 'loot-wallet').setOrigin(0.5, 1).setDepth(4);
    im.setScale((T * 0.5) / Math.max(im.width, im.height)).setTint(0xb8c8d8);
    // a small "no" sign: it isn't yours
    const r = T * 0.13;
    const nx = this.cx(x) + T * 0.28;
    const ny = this.cy(y) - T * 0.26;
    const no = this.add.graphics().setDepth(4);
    no.fillStyle(0x10141c, 0.85).fillCircle(nx, ny, r * 1.15);
    no.lineStyle(Math.max(1.5, T * 0.028), COLORS.danger, 0.95).strokeCircle(nx, ny, r);
    no.lineBetween(nx - r * 0.7, ny + r * 0.7, nx + r * 0.7, ny - r * 0.7);
  }

  /** A drop (mailbox, drawer): a solid little cabinet with a slot; it lights up once delivered. */
  private drawDrop(x: number, y: number) {
    const T = this.T;
    const px0 = this.ox + x * T;
    const py0 = this.oy + y * T;
    const glow = this.add.image(this.cx(x), this.cy(y), 'glow').setTint(DROP_COLOR).setBlendMode(Phaser.BlendModes.ADD).setDepth(3);
    glow.setDisplaySize(T * 1.3, T * 1.3).setAlpha(0.35);
    this.tweens.add({ targets: glow, alpha: 0.15, duration: 1200, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.add.image(this.cx(x), py0 + T * 0.92, 'shadow').setDisplaySize(T * 0.85, T * 0.25).setDepth(3);
    const g = this.add.graphics().setDepth(3);
    const bx = px0 + T * 0.16;
    const by = py0 + T * 0.12;
    const bw = T * 0.68;
    const bh = T * 0.78;
    g.fillStyle(0x2a2f3a, 1).fillRoundedRect(bx, by, bw, bh, T * 0.08);
    g.fillStyle(0x3b4252, 1).fillRoundedRect(bx + T * 0.04, by + T * 0.04, bw - T * 0.08, bh * 0.42, T * 0.06);
    g.lineStyle(Math.max(1.5, T * 0.03), DROP_COLOR, 0.9).strokeRoundedRect(bx, by, bw, bh, T * 0.08);
    g.fillStyle(0x0b0d12, 1).fillRect(bx + bw * 0.2, by + bh * 0.2, bw * 0.6, Math.max(2, T * 0.05)); // the slot
    // delivered: an envelope sticking out of the slot, and a warm light
    const env = this.add.graphics().setDepth(3);
    env.fillStyle(0xf1e3c8, 1).fillRect(bx + bw * 0.26, by + bh * 0.08, bw * 0.48, bh * 0.16);
    env.lineStyle(Math.max(1, T * 0.015), 0x9c8a6a, 1).lineBetween(bx + bw * 0.26, by + bh * 0.08, this.cx(x), by + bh * 0.17);
    env.lineBetween(bx + bw * 0.74, by + bh * 0.08, this.cx(x), by + bh * 0.17);
    const lit = this.add.image(this.cx(x), this.cy(y), 'glow').setTint(COLORS.gold).setBlendMode(Phaser.BlendModes.ADD).setDepth(3);
    lit.setDisplaySize(T * 1.1, T * 1.1).setAlpha(0.5);
    this.dropImgs[`${x},${y}`] = { full: [env, lit], glow };
  }

  private makeActor(ch: CharKey, echo = false): Actor {
    const rig = new Rig(this, ch, echo);
    this.add.existing(rig);
    rig.fitHeight(this.T * HEIGHT[ch], this.T);
    const shadow = this.add.image(0, 0, 'shadow').setDisplaySize(this.T * 0.75, this.T * 0.24);
    if (echo) {
      rig.setAlpha(0.9);
      shadow.setTint(echoTint()).setAlpha(0.35).setBlendMode(Phaser.BlendModes.ADD);
      // The ghost textures are painted cyan; other echo colors tint them.
      if (economy().equipped.echo !== 'cyan') rig.each((c: Phaser.GameObjects.Image) => c.setTint(echoTint()));
    }
    const a: Actor = { rig, shadow, fx: 0, fy: 0, tx: 0, ty: 0, t: 1, moving: false, placed: false };
    if (ch === 'guard' || echo) {
      a.badge = this.add
        .text(0, 0, '', {
          fontFamily: FONT,
          fontSize: px(echo ? 13 : 24),
          color: echo ? '#07080c' : COLORS.dangerText,
          fontStyle: '700',
          backgroundColor: echo ? hex(echoTint()) : undefined,
          padding: echo ? { x: u(5), y: u(1) } : undefined,
        })
        .setOrigin(0.5, 1)
        .setShadow(0, u(2), '#000', u(4), true, true)
        .setDepth(3000);
    }
    return a;
  }

  private rebuildEchoActors() {
    this.echoA.forEach((e) => {
      e.rig.destroy();
      e.shadow.destroy();
      e.badge?.destroy();
    });
    this.echoA = this.echoes.map((_, i) => {
      const a = this.makeActor(this.playerRig(), true);
      a.badge!.setText(`${i + 1}`);
      return a;
    });
  }

  private placeActor(a: Actor, x: number, y: number, facing: Dir, animate: boolean) {
    const tx = this.cx(x);
    const ty = this.feetY(y);
    if (facing === 'L' || facing === 'R') a.rig.setFacing(facing);
    if (animate && a.placed && (a.tx !== tx || a.ty !== ty)) {
      a.fx = a.rig.x;
      a.fy = a.rig.y;
      a.rig.vertical = Math.abs(ty - a.fy) > Math.abs(tx - a.fx);
      a.tx = tx;
      a.ty = ty;
      a.t = 0;
      a.moving = true;
      a.rig.moving = true;
    } else {
      a.tx = a.fx = tx;
      a.ty = a.fy = ty;
      a.t = 1;
      a.moving = false;
      a.rig.moving = false;
      this.syncActor(a, tx, ty);
      a.rig.pose(0);
    }
    a.placed = true;
  }

  private syncActor(a: Actor, x: number, y: number) {
    a.rig.setPosition(x, y).setDepth(1000 + y);
    a.shadow.setPosition(x, y - this.T * 0.02).setDepth(999 + y);
    if (a.badge) a.badge.setPosition(x, y - this.T * (HEIGHT[a.rig.ch] + 0.08));
  }

  /** Snap any in-flight walk to its end so rapid input stays responsive. */
  private finishMoves() {
    for (const a of this.allActors()) {
      if (!a.moving) continue;
      a.moving = false;
      a.rig.moving = false;
      a.t = 1;
      this.syncActor(a, a.tx, a.ty);
      a.rig.pose(0);
    }
  }

  private allActors() {
    return [...this.guardA, ...this.markA, ...(this.camelA ? [this.camelA] : []), ...this.echoA, this.liveA];
  }

  update(_t: number, dt: number) {
    if (this.timing && !this.modal && !this.adBusy && !this.mgBusy && !this.state?.escaped && !this.pendingLoopEnd) {
      this.elapsed += dt;
      this.updateTimeHud();
    }
    for (const a of this.allActors()) {
      if (!a.rig.active) continue;
      if (a.moving) {
        a.t = Math.min(1, a.t + dt / MOVE_MS);
        this.syncActor(a, Phaser.Math.Linear(a.fx, a.tx, a.t), Phaser.Math.Linear(a.fy, a.ty, a.t));
        a.rig.pose(a.t, 0, true);
        if (a.t >= 1) {
          a.moving = false;
          a.rig.moving = false;
          a.rig.pose(0);
        }
      } else a.rig.idle(dt);
    }
  }

  private render(animate: boolean) {
    const s = this.state;
    const T = this.T;
    if (animate) this.finishMoves();

    // doors & plates
    for (const [k, d] of Object.entries(this.doorImgs)) {
      const [x, y] = k.split(',').map(Number);
      const open = s.doorsOpen[this.lv.tiles[y][x]];
      d.door.setVisible(!open);
      d.lamp.setAlpha(open ? 0.35 : 0.95);
    }
    for (const [k, g] of Object.entries(this.plateGlow)) {
      const [x, y] = k.split(',').map(Number);
      const held = s.doorsOpen[this.lv.tiles[y][x].toUpperCase()];
      g.setAlpha(held ? 0.9 : 0.28);
    }
    for (const [k, imgs] of Object.entries(this.lootImgs)) imgs.forEach((i) => i.setVisible(s.loot.includes(k)));
    for (const [k, d] of Object.entries(this.dropImgs)) {
      const done = s.delivered.includes(k);
      d.full.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(done));
      d.glow.setVisible(!done);
    }
    for (const [k, d] of Object.entries(this.safeImgs)) {
      const done = s.cracked.includes(k);
      d.closed.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(!done));
      d.open.forEach((o) => (o as Phaser.GameObjects.Image).setVisible(done));
    }
    this.renderGear();

    // guard flashlights: lit tiles fade with distance
    const lg = this.lightG;
    const mg = this.markG;
    const hg = this.hintG;
    lg.clear();
    mg.clear();
    hg.clear();
    for (const gd of s.guards) {
      const sight = guardSight(this.lv, s, gd);
      const chase = gd.mode === 'chase';
      sight.forEach((p, i) => {
        const a = Math.max(0.1, 0.42 - i * 0.07);
        lg.fillStyle(chase ? 0xff6a3d : COLORS.light, a).fillRect(this.ox + p.x * T, this.oy + p.y * T, T, T);
        mg.lineStyle(Math.max(1.5, T * 0.025), chase ? 0xff6a3d : COLORS.danger, 0.55 - i * 0.06);
        mg.strokeRect(this.ox + p.x * T + T * 0.06, this.oy + p.y * T + T * 0.06, T * 0.88, T * 0.88);
      });
    }
    // Mark "front" tiles: approaching from here gets you caught.
    for (const m of s.marks) {
      if (this.lv.def.marks![m.id].honest) {
        // honest folk: a calm ring at their feet (no red front: walking into them head-on is harmless)
        mg.lineStyle(Math.max(2, T * 0.035), HONEST_COLOR, 0.75).strokeEllipse(this.cx(m.x), this.cy(m.y) + T * 0.3, T * 0.72, T * 0.26);
        continue;
      }
      // bonus guests (optional purses): a gold ring
      if (this.lv.def.marks![m.id].optional && m.hasPurse) mg.lineStyle(Math.max(2, T * 0.035), COLORS.gold, 0.8).strokeEllipse(this.cx(m.x), this.cy(m.y) + T * 0.3, T * 0.72, T * 0.26);
      if (!m.hasPurse) continue;
      const fx = m.x + DV[m.facing][0];
      const fy = m.y + DV[m.facing][1];
      if (this.lv.tiles[fy]?.[fx] && this.lv.tiles[fy][fx] !== '#') {
        mg.fillStyle(COLORS.danger, 0.2).fillRect(this.ox + fx * T + T * 0.04, this.oy + fy * T + T * 0.04, T * 0.92, T * 0.92);
        mg.lineStyle(Math.max(1.5, T * 0.025), COLORS.danger, 0.5).strokeRect(this.ox + fx * T + T * 0.04, this.oy + fy * T + T * 0.04, T * 0.92, T * 0.92);
      }
    }
    // Echo trails (where each echo will walk next)
    this.trails.forEach((trail, i) => {
      if (!s.echoes[i]?.alive) return;
      for (let t = s.turn + 1; t < trail.length; t++) {
        const p = trail[t];
        hg.fillStyle(echoTint(), 0.45).fillCircle(this.cx(p.x), this.cy(p.y) + T * 0.25, Math.max(2, T * 0.05));
      }
    });
    // Preview of where guards & marks step next (if you wait)
    if (!s.caught && !s.escaped) {
      const nxt = simulate(this.lv, this.echoes, [...this.live, 'W']);
      [...nxt.guards, ...nxt.marks].forEach((n, i) => {
        const cur = i < s.guards.length ? s.guards[i] : s.marks[i - s.guards.length];
        if (n.x !== cur.x || n.y !== cur.y) {
          hg.lineStyle(Math.max(2, T * 0.03), 0xffffff, 0.45).strokeEllipse(this.cx(n.x), this.cy(n.y) + T * 0.28, T * 0.5, T * 0.22);
        }
      });
    }

    // Actors
    s.guards.forEach((gd, i) => {
      const a = this.guardA[i];
      this.placeActor(a, gd.x, gd.y, gd.facing, animate);
      a.badge!.setText(gd.mode === 'chase' ? '!' : gd.mode === 'search' ? '?' : '');
    });
    s.marks.forEach((m, i) => {
      const a = this.markA[i];
      this.placeActor(a, m.x, m.y, m.facing, animate);
      a.rig.bagVisible = m.hasPurse && !this.lv.def.marks![m.id].honest;
    });
    s.echoes.forEach((e, i) => {
      const a = this.echoA[i];
      if (!a) return;
      this.placeActor(a, e.x, e.y, e.facing, animate);
      const target = e.alive ? 0.9 : 0;
      if (a.rig.alpha !== target) {
        if (animate && !e.alive) {
          this.tweens.add({ targets: [a.rig, a.shadow, a.badge], alpha: 0, duration: 420 });
          this.tweens.add({ targets: a.rig, scaleY: a.rig.scaleY * 1.25, duration: 420 });
        } else {
          a.rig.setAlpha(target);
          a.shadow.setAlpha(e.alive ? 0.35 : 0);
          a.badge?.setAlpha(e.alive ? 1 : 0);
        }
      }
    });
    if (this.camelA && this.camel) {
      const c = this.camelAt(s.turn);
      this.placeActor(this.camelA, c.x, c.y, c.facing, animate);
      this.camelA.rig.bagVisible = !this.camelTaken;
      this.camelA.badge!.setVisible(!this.camelTaken);
      this.camelA.rig.setAlpha(0.92);
      if (!this.camelTaken) mg.lineStyle(Math.max(2, T * 0.035), CAMEL_COLOR, 0.8).strokeEllipse(this.cx(c.x), this.cy(c.y) + T * 0.3, T * 0.72, T * 0.26);
    }
    this.placeActor(this.liveA, s.live.x, s.live.y, s.live.facing, animate);
    this.liveA.rig.setAlpha(!s.live.alive ? 0.15 : s.caught ? 0.55 : 1);

    // HUD
    const def = this.lv.def;
    const left = def.loopTurns - s.turn;
    this.hudTurn.setText(`${left} TURNS`).setColor(left <= 5 ? COLORS.dangerText : COLORS.text);
    const goals: string[] = [];
    if (s.totalLoot || !s.totalDrops) goals.push(`LOOT ${s.carried}/${s.totalLoot}`);
    if (s.totalDrops) goals.push(`${def.dropLabel ?? 'DELIVERED'} ${s.delivered.length}/${s.totalDrops}`);
    this.hudLoot.setText(goals.join('  ')).setScale(1);
    if (def.maxEchoes) {
      this.hudEchoes.setText('ECHOES');
      this.pips?.destroy();
      this.pips = echoPips(this, this.pipPos.x, this.pipPos.y, def.maxEchoes, this.echoes.length, this.pipPos.r).setDepth(5001);
    } else this.hudEchoes.setText('');
    this.fitHudRow();
    const fatal = this.isFatal();
    this.undoBtn.setLabel(fatal && !ON_F12 ? 'WATCH VIDEO' : 'UNDO');
    this.undoBtn.setEnabled(fatal ? !this.adBusy : this.live.length > 0 || this.echoes.length > 0);
    this.rewindBtn.setEnabled(def.maxEchoes > 0 && this.echoes.length < def.maxEchoes && this.live.length > 0 && !s.escaped);
    this.clearBtn.setEnabled(this.echoes.length > 0 || this.live.length > 0);
    this.updateTools();
  }

  /** The goals text varies in length ("ENVELOPES 2/4"): flow the echo pips after it, and shrink to fit. */
  private fitHudRow() {
    const W = this.scale.width;
    const { pad, mode } = this.L;
    if (mode === 'stack') {
      const x0 = pad + u(96);
      const avail = W - pad - x0 - (this.lv.def.maxEchoes ? u(70) + this.lv.def.maxEchoes * this.pipPos.r * 3 : 0);
      if (this.hudLoot.width > avail) this.hudLoot.setScale(avail / this.hudLoot.width);
      const ex = Math.max(pad + u(190), x0 + this.hudLoot.displayWidth + u(14));
      const dx = ex - this.hudEchoes.x;
      if (dx) {
        this.hudEchoes.x = ex;
        this.pipPos.x += dx;
        this.pips?.setX(this.pips.x + dx);
      }
    } else {
      const pw = W - (this.L.board.x + this.L.board.w) - pad;
      const avail = pw - 3 * pad - (this.hudLoot.x - (W - pw + pad));
      if (this.hudLoot.width > avail) this.hudLoot.setScale(avail / this.hudLoot.width);
    }
  }

  // ---------------------------------------------------------------- HUD & controls

  private updateTimeHud(force = false) {
    const tenth = Math.floor(this.elapsed / 100);
    if (!force && tenth === this.shownTenth) return;
    this.shownTenth = tenth;
    // the side panel shares the row with the echo pips: four of them leave no room for the label
    const prefix = this.L.mode === 'side' && this.lv.def.maxEchoes <= 3 ? 'TIME ' : '';
    this.hudTime?.setText(prefix + fmtTime(this.elapsed));
    // turn gold while you're on pace to beat the record
    const beat = this.record && this.timing && this.elapsed < this.record.score;
    this.hudTime?.setColor(!this.timing ? COLORS.dim : beat ? COLORS.goldText : COLORS.text);
  }

  private updateRecordHud() {
    const r = this.record;
    const mine = getBest(this.lv.def.id);
    let t = '';
    if (r) t = r.mine ? `RECORD ${fmtTime(r.score)} · YOU` : `RECORD ${fmtTime(r.score)} · ${r.username}`;
    else if (mine) t = `YOUR BEST ${fmtTime(mine.ms)}`;
    this.hudRecord?.setText(t);
    this.updateTimeHud(true);
  }

  private buildHud() {
    const W = this.scale.width;
    const H = this.scale.height;
    const def = this.lv.def;
    const { pad, mode } = this.L;
    const D = 5000;
    if (mode === 'stack') {
      const g = this.add.graphics().setDepth(D - 1);
      g.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0.75, 0.75, 0, 0).fillRect(0, 0, W, u(96));
      txt(this, pad, pad * 0.8, headingFor(def), 12, COLORS.dim, { spacing: 1.5, bold: true }).setDepth(D);
      txt(this, pad, pad * 0.8 + u(15), def.title, 22, COLORS.text, { serif: true, bold: true }).setDepth(D);
      const sy = pad * 0.8 + u(48);
      this.hudTurn = txt(this, pad, sy, '', 16, COLORS.text, { bold: true, spacing: 1 }).setDepth(D);
      this.hudLoot = txt(this, pad + u(96), sy, '', 16, COLORS.goldText, { bold: true, spacing: 1 }).setDepth(D);
      this.hudEchoes = txt(this, pad + u(190), sy, '', 16, COLORS.echoText, { bold: true, spacing: 1 }).setDepth(D);
      this.pipPos = { x: pad + u(254), y: sy + u(10), r: u(5) };
      makeButton(this, W - pad - u(22), pad + u(20), u(44), u(40), '', 'ghost', () => this.toMenu(), { icon: 'menu', iconOnly: true }).setDepth(D);
      // timer + the level's record, top right next to the menu button
      const rx = W - pad - u(54);
      this.hudRecord = txt(this, rx, pad * 0.8, '', 12, COLORS.dim, { bold: true, spacing: 1 }).setOrigin(1, 0).setDepth(D);
      this.hudTime = txt(this, rx, pad * 0.8 + u(15), '', 22, COLORS.text, { bold: true, spacing: 1 }).setOrigin(1, 0).setDepth(D);
    } else {
      const pw = W - (this.L.board.x + this.L.board.w) - pad * 1;
      const x0 = W - pw;
      panel(this, x0, pad, pw - pad, H - 2 * pad, 0.82).setDepth(D - 1);
      const ix = x0 + pad;
      const iw = pw - 3 * pad;
      txt(this, ix, pad * 2, headingFor(def), 12, COLORS.dim, { spacing: 1.5, bold: true }).setDepth(D);
      const tt = txt(this, ix, pad * 2 + u(16), def.title, 22, COLORS.text, { serif: true, bold: true, wrap: iw - u(44) }).setDepth(D);
      makeButton(this, x0 + pw - pad * 2 - u(20), pad * 2 + u(14), u(40), u(36), '', 'ghost', () => this.toMenu(), { icon: 'menu', iconOnly: true }).setDepth(D);
      const sy = tt.y + tt.height + u(8);
      this.hudTurn = txt(this, ix, sy, '', 16, COLORS.text, { bold: true, spacing: 1 }).setDepth(D);
      this.hudLoot = txt(this, ix + iw * 0.5, sy, '', 16, COLORS.goldText, { bold: true, spacing: 1 }).setDepth(D);
      this.hudEchoes = txt(this, ix, sy + u(24), '', 16, COLORS.echoText, { bold: true, spacing: 1 }).setDepth(D);
      this.pipPos = { x: ix + u(66), y: sy + u(34), r: u(5) };
      // the timer shares the echoes row (right-aligned); the record line only on story jobs
      this.hudTime = txt(this, ix + iw, sy + u(24), '', 18, COLORS.text, { bold: true, spacing: 1 }).setOrigin(1, 0).setDepth(D);
      this.hudRecord = txt(this, ix, sy + u(50), '', 13, COLORS.dim, { bold: true, spacing: 1, wrap: iw }).setDepth(D);
      this.hudBottom = sy + u(isStory(this.campaign) ? 70 : 50);
    }
  }

  private buildControls() {
    const W = this.scale.width;
    const H = this.scale.height;
    const { pad, B, mode } = this.L;
    const D = 5000;
    const gap = u(6);
    let dcx: number;
    let dcy: number;
    if (mode === 'stack') {
      const ctrlTop = H - pad - (3 * B + 2 * gap);
      const dpadW = 3 * B + 2 * gap;
      const colWant = Math.min(W - 2 * pad - dpadW - u(16), 2.6 * B);
      const groupW = dpadW + u(16) + colWant;
      const gx = Math.max(pad, (W - groupW) / 2);
      dcx = gx + dpadW / 2;
      dcy = ctrlTop + 1.5 * B + gap;
      // message line sits between the board and the controls; the tool row above it
      this.msgHome = W / 2;
      this.msg = txt(this, W / 2, ctrlTop - u(30), '', 15, COLORS.text, { align: 'center', wrap: W - 2 * pad }).setOrigin(0.5).setDepth(D);
      this.toolY = ctrlTop - u(54) - toolH() / 2 - u(2);
      const colX0 = gx + dpadW + u(16);
      const colW = colWant;
      const cx = colX0 + colW / 2;
      const hR = 1.15 * B;
      const hO = (3 * B + 2 * gap - hR - 2 * gap) / 2;
      let y = ctrlTop;
      this.rewindBtn = makeButton(this, cx, y + hR / 2, colW, hR, 'REWIND', 'echo', () => this.rewind(), { icon: 'rewind', fontSize: Math.min(u(20), hR * 0.3), silent: true }).setDepth(D);
      y += hR + gap;
      this.undoBtn = makeButton(this, cx, y + hO / 2, colW, hO, 'UNDO', 'plain', () => this.undo(), { icon: 'undo', silent: true }).setDepth(D);
      y += hO + gap;
      this.clearBtn = makeButton(this, cx, y + hO / 2, colW, hO, 'RESTART', 'danger', () => this.startOver(), { icon: 'reset', silent: true }).setDepth(D);
    } else {
      const pw = W - (this.L.board.x + this.L.board.w) - pad;
      const x0 = W - pw;
      const iw = pw - 3 * pad;
      const cx = x0 + pad + iw / 2;
      const actH = 0.95 * B;
      const smallH = 0.8 * B;
      const bottom = H - pad * 2;
      const dpadBottom = bottom - actH - smallH - 2 * gap - u(10);
      dcx = cx;
      dcy = dpadBottom - 1.5 * B - gap;
      this.toolY = this.hudBottom + u(6) + toolH() / 2;
      // keep a sliver of air between the tool row and the d-pad (borrowed from the gap above REWIND)
      const crowd = this.toolY + toolH() / 2 + u(6) - (dcy - 1.5 * B - gap);
      if (crowd > 0) dcy += Math.min(crowd, u(10));
      const msgTop = this.toolY + toolH() / 2 + u(8);
      const dpadTop = dcy - 1.5 * B - gap;
      if (dpadTop - msgTop >= u(62)) {
        this.msgHome = x0 + pad;
        this.msg = txt(this, x0 + pad, msgTop, '', 15, COLORS.text, { wrap: iw }).setDepth(D);
      } else {
        // short screens: the message floats over the bottom of the board, on a dark strip
        const b = this.L.board;
        this.msgHome = b.x + b.w / 2;
        this.msg = txt(this, this.msgHome, b.y + b.h - u(8), '', 15, COLORS.text, { wrap: b.w - 4 * pad, align: 'center' }).setOrigin(0.5, 1).setDepth(D);
        this.msgBg = this.add.graphics().setDepth(D - 1);
      }
      this.rewindBtn = makeButton(this, cx, bottom - smallH - gap - actH / 2, iw, actH, 'REWIND', 'echo', () => this.rewind(), { icon: 'rewind', silent: true }).setDepth(D);
      const hw = (iw - gap) / 2;
      this.undoBtn = makeButton(this, cx - hw / 2 - gap / 2, bottom - smallH / 2, hw, smallH, 'UNDO', 'plain', () => this.undo(), { icon: 'undo', silent: true }).setDepth(D);
      this.clearBtn = makeButton(this, cx + hw / 2 + gap / 2, bottom - smallH / 2, hw, smallH, 'RESTART', 'danger', () => this.startOver(), { icon: 'reset', silent: true }).setDepth(D);
    }
    const pad4: [Dir | 'W', number, number, 'up' | 'down' | 'left' | 'right' | 'wait'][] = [
      ['U', 0, -1, 'up'],
      ['D', 0, 1, 'down'],
      ['L', -1, 0, 'left'],
      ['R', 1, 0, 'right'],
      ['W', 0, 0, 'wait'],
    ];
    for (const [mv, dx, dy, icon] of pad4) {
      makeButton(this, dcx + dx * (B + gap), dcy + dy * (B + gap), B, B, '', mv === 'W' ? 'ghost' : 'plain', () => this.doMove(mv), { icon, iconOnly: true, silent: true }).setDepth(D);
    }
  }

  private setupInput() {
    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown', (e: KeyboardEvent) => {
        if (tourActive(this)) return;
        if (this.modal) {
          // Enter only (Space is a move key), and not in the first moment: the key that made
          // the move which opened this card must not also confirm it.
          if (e.key === 'Enter' && !e.repeat && (e.timeStamp || performance.now()) - this.modalAt > 500) this.modal.emit('confirm');
          return;
        }
        const k = e.key.toLowerCase();
        const map: Record<string, Dir | 'W'> = {
          arrowup: 'U', w: 'U', arrowdown: 'D', s: 'D', arrowleft: 'L', a: 'L', arrowright: 'R', d: 'R', ' ': 'W', '.': 'W',
        };
        if (map[k]) this.doMove(map[k]);
        else if (k === 'r') this.rewind();
        else if (k === 'z' || k === 'backspace') this.undo();
        else if (k === 'escape') (this.armed ? this.disarm(true) : this.toMenu());
      });
    }
    // swipe on the board
    const b = this.L.board;
    // A swipe only counts if it started on the board itself (not on a button or card) with no card
    // open, and ended with the same finger. The start is always cleared on release, so a stale start
    // can never turn a later tap into a phantom move.
    let start: { x: number; y: number; id: number } | null = null;
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      const onBoard = p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
      start = onBoard && !over.length && !this.modal && !this.mgBusy && !tourActive(this) ? { x: p.x, y: p.y, id: p.id } : null;
    });
    this.input.on('gameobjectdown', () => (start = null));
    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      const s0 = start;
      start = null;
      if (!s0 || s0.id !== p.id || this.modal || this.mgBusy || tourActive(this)) return;
      const dx = p.x - s0.x;
      const dy = p.y - s0.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < u(28)) {
        // a tap: aims armed gear at a tile
        if (this.armed) this.onBoardTap(Math.floor((p.x - this.ox) / this.T), Math.floor((p.y - this.oy) / this.T));
        return;
      }
      if (this.armed) this.disarm();
      this.doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'R' : 'L') : dy > 0 ? 'D' : 'U');
    });
  }

  // ---------------------------------------------------------------- game flow

  /** After a win: play the next story chapter if it hasn't been seen, then move on. */
  private goNext() {
    const id = this.lv.def.id;
    if (this.askingFeedback) return;
    if (!shouldAskFeedback(id)) return this.advance();
    this.askingFeedback = true;
    void canComment().then((ok) => {
      if (!this.scene.isActive()) return;
      if (!ok) {
        this.askingFeedback = false;
        return this.advance();
      }
      this.askFeedback(id);
    });
  }

  /** "New game, looking for feedback" card, then RUN's comments panel. */
  private askFeedback(id: string) {
    this.closeModal();
    const done = (opened: boolean) => {
      markFeedbackAsked(id, opened);
      this.askingFeedback = false;
      this.closeModal();
      this.advance();
    };
    const modal = this.openModal((c, left, mw) => {
      const ip = u(22);
      const cxm = left + mw / 2;
      let y = ip;
      const h1 = txt(this, cxm, y, FEEDBACK_TITLE, 28, COLORS.goldText, { serif: true, bold: true }).setOrigin(0.5, 0);
      y += h1.height + u(12);
      const body = txt(this, cxm, y, FEEDBACK_TEXT, 17, COLORS.text, { align: 'center', wrap: mw - 2 * ip }).setOrigin(0.5, 0);
      y += body.height + u(20);
      const bh = u(50);
      const bw = mw - 2 * ip;
      const go = makeButton(this, cxm, y + bh / 2, bw, bh, 'LEAVE A COMMENT', 'primary', () => {
        void openComments().then((opened) => this.scene.isActive() && done(opened));
      });
      y += bh + u(10);
      const later = makeButton(this, cxm, y + bh * 0.4, bw, bh * 0.8, 'NOT NOW', 'ghost', () => done(false));
      y += bh * 0.8 + ip;
      c.add([h1, body, go, later]);
      return y;
    });
    modal.on('confirm', () => void openComments().then((opened) => this.scene.isActive() && done(opened)));
  }

  /** Continue after a win: play the next story chapter if it hasn't been seen, then move on. */
  private advance() {
    const ch = chapterAfter(this.lv.def.id);
    if (ch && !hasSeen(ch.id)) this.scene.start('story', { id: ch.id, next: { scene: 'after', job: this.job } });
    else afterWin(this, this.job);
  }

  private toMenu() {
    if (this.mgBusy) return;
    flushLifetimeMoves();
    leaveJob(this, this.job);
  }

  private recompute(animate: boolean) {
    this.state = simulate(this.lv, this.echoes, this.live);
    this.render(animate);
  }

  private doMove(mv: Dir | 'W') {
    const s = this.state;
    if (this.modal || this.pendingLoopEnd || this.mgBusy || s.escaped) return;
    if (this.armed === 'pick' && mv !== 'W') {
      this.usePick(mv);
      return;
    }
    if (this.armed) this.disarm();
    if (s.caught && (!s.live.alive || !this.canKeepAsEcho())) {
      this.shakeMsg();
      return;
    }
    if (mv !== 'W') {
      const nx = s.live.x + DV[mv][0];
      const ny = s.live.y + DV[mv][1];
      const t = this.lv.tiles[ny]?.[nx];
      if (t === '#' || t === undefined) {
        this.finishMoves();
        sfx('bump', { vary: 120 });
        if (mv === 'L' || mv === 'R') this.liveA.rig.setFacing(mv);
        const r = this.liveA.rig;
        const hx = r.x;
        const hy = r.y;
        this.tweens.add({ targets: r, x: hx + DV[mv][0] * this.T * 0.06, y: hy + DV[mv][1] * this.T * 0.06, duration: 60, yoyo: true });
        return;
      }
      // A locked cabinet / safe / panel: only the live, unblown run can try it.
      if (t === '&' && !s.caught && !s.cracked.includes(`${nx},${ny}`)) {
        void this.tryMinigame(mv);
        return;
      }
    }
    this.pushMove(mv);
  }

  /** Record one move of the live run (steps, waits, gear, minigame results) and play it out. */
  private pushMove(mv: Move) {
    const s = this.state;
    const before = { x: s.live.x, y: s.live.y };
    const lift = this.camelLift(mv);
    this.live.push(mv);
    this.timing = true;
    addLifetimeMove();
    this.syncGear();
    this.recompute(true);
    if (this.state.live.x !== before.x || this.state.live.y !== before.y) {
      // two soft footfalls per tile, alternating samples
      sfx('step', { vary: 150 });
      sfx('step2', { vary: 150, delay: (MOVE_MS * 0.5) / 1000 });
    }
    this.handleEvents();
    if (lift && !this.state.caught) this.liftCamel();
  }

  // ---------------------------------------------------------------- the man in the camel coat

  /** Would this move lift his wallet? (Into his tile from the side or behind, live and unblown.) */
  private camelLift(mv: Move): boolean {
    const s = this.state;
    if (!this.camel || this.camelTaken || s.caught || mv.length !== 1 || mv === 'W') return false;
    const c = this.camelAt(s.turn);
    const d = DV[mv as Dir];
    if (s.live.x + d[0] !== c.x || s.live.y + d[1] !== c.y) return false;
    const front = { x: c.x + DV[c.facing][0], y: c.y + DV[c.facing][1] };
    return !(front.x === s.live.x && front.y === s.live.y);
  }

  private liftCamel() {
    const got = takeCamelCoat();
    this.camelTaken = true;
    if (!got) return;
    sfx('pickpocket');
    const c = this.camelAt(this.state.turn);
    this.floatText(c.x, c.y, `+$${got}`, COLORS.goldText);
    this.toast(`+$${got} · He never checks his left side.`);
    this.render(false);
  }

  // ---------------------------------------------------------------- minigames

  private async tryMinigame(d: Dir) {
    if (this.mgBusy) return;
    this.mgBusy = true;
    this.finishMoves();
    const { kind, difficulty } = this.minigame();
    let ok = false;
    let alarm = false;
    try {
      const r = await startMinigame(this, kind, difficulty);
      ok = r.ok;
      if (!ok && kind === 'panel' && difficulty === 3) {
        const mg = this.game.scene.getScene('mg-panel') as unknown as { testInfo?: () => { timeLeft: number } } | null;
        alarm = (mg?.testInfo?.().timeLeft ?? 1) <= 0;
      }
    } catch {
      ok = false;
    }
    this.mgBusy = false;
    if (!this.scene.isActive() || this.state.escaped) return;
    this.timing = true;
    if (ok) this.pushMove(`X${d}`);
    else if (alarm) this.pushMove(`!${d}`);
    else {
      this.pushMove(d); // a plain bump: the try cost a turn
      if (!this.state.caught) this.setMsg("It didn't give. Bump it again to have another go.", COLORS.dim);
    }
  }

  // ---------------------------------------------------------------- gear

  /** How many of each active gear the current moves use (echoes + live; an echo's replay is the same use). */
  private gearUsed(): Record<ActiveGear, number> {
    const n: Record<ActiveGear, number> = { smoke: 0, noise: 0, pick: 0 };
    for (const run of [...this.echoes, this.live])
      for (const m of run) {
        const g = moveGear(m);
        if (g) n[g]++;
      }
    return n;
  }

  /** Keep the inventory in step with the moves: use on throw, refund on undo / restart. */
  private syncGear() {
    if (!this.gearAllowed()) return;
    const used = this.gearUsed();
    for (const k of ACTIVE_GEAR) {
      let d = used[k] - (this.spent[k] ?? 0);
      while (d > 0 && useGear(k)) d--;
      if (d < 0) addGear(k, -d);
      this.spent[k] = used[k];
    }
  }

  private gearLeft(k: ActiveGear) {
    return Math.max(0, (this.loadout[k] ?? 0) - this.gearUsed()[k]);
  }

  /** Tiles a thrown item can land on: within 3 steps (as the crow walks) of you, not a wall. */
  private throwTargets(k: 'smoke' | 'noise'): Pos[] {
    const s = this.state;
    const out: Pos[] = [];
    for (let y = 0; y < this.lv.h; y++)
      for (let x = 0; x < this.lv.w; x++) {
        const d = Math.abs(x - s.live.x) + Math.abs(y - s.live.y);
        if (d < 1 || d > 3) continue;
        if (k === 'noise' ? !isOpenTile(this.lv, s, x, y) : this.lv.tiles[y][x] === '#') continue;
        out.push({ x, y });
      }
    return out;
  }

  /** Closed doors next to you (lockpick targets). */
  private pickTargets(): { d: Dir; x: number; y: number }[] {
    const s = this.state;
    return (['U', 'D', 'L', 'R'] as Dir[])
      .map((d) => ({ d, x: s.live.x + DV[d][0], y: s.live.y + DV[d][1] }))
      .filter((p) => {
        const t = this.lv.tiles[p.y]?.[p.x];
        return !!t && isDoor(t) && !s.doorsOpen[t];
      });
  }

  private canAct() {
    const s = this.state;
    return !this.modal && !this.pendingLoopEnd && !this.mgBusy && !s.escaped && s.live.alive && !(s.caught && !this.canKeepAsEcho());
  }

  private onGear(k: ActiveGear) {
    if (!this.canAct()) return this.shakeMsg();
    if (this.armed === k) return this.disarm(true);
    if (this.gearLeft(k) <= 0) return this.setMsg(`No ${gearById(k).name.toLowerCase()} left for this job.`, COLORS.dim);
    if (k === 'pick') {
      const t = this.pickTargets();
      if (!t.length) return this.setMsg('Stand next to a closed door, then use the lockpick.', COLORS.dim);
      if (t.length === 1) return this.usePick(t[0].d);
    }
    this.armed = k;
    sfx('click', { vary: 80 });
    this.setMsg(
      k === 'pick' ? 'Which door? Tap it, or press its direction.' : k === 'smoke' ? 'Tap where to throw the smoke bomb (up to 3 tiles away).' : 'Tap where to throw the noisemaker (up to 3 tiles away).',
      COLORS.goldText,
    );
    this.render(false);
  }

  private disarm(say = false) {
    this.armed = null;
    if (say) this.setMsg('Put it away.', COLORS.dim);
    this.render(false);
  }

  private usePick(d: Dir) {
    if (!this.pickTargets().some((p) => p.d === d)) {
      this.disarm();
      return this.setMsg("There's no closed door that way.", COLORS.dim);
    }
    this.armed = null;
    this.pushMove(`P${d}`);
  }

  /** A tap on the board while gear is armed. */
  private onBoardTap(x: number, y: number) {
    const k = this.armed;
    if (!k) return;
    if (k === 'pick') {
      const t = this.pickTargets().find((p) => p.x === x && p.y === y);
      if (t) this.usePick(t.d);
      else this.disarm();
      return;
    }
    if (!this.throwTargets(k).some((p) => p.x === x && p.y === y)) {
      this.setMsg('Too far, or not a spot it can land. Pick a lit tile.', COLORS.dim);
      return;
    }
    this.armed = null;
    this.pushMove(`${k === 'smoke' ? 'S' : 'N'}@${x},${y}`);
  }

  /** Smoke clouds and the tiles an armed item can target. */
  private renderGear() {
    const g = this.gearG;
    const s = this.state;
    const T = this.T;
    g.clear();
    this.smokeImgs.forEach((i) => i.destroy());
    this.smokeImgs = [];
    for (const c of s.smoke) {
      if (s.turn >= c.until) continue;
      const a = Math.min(0.85, 0.3 + 0.15 * (c.until - s.turn));
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = c.x + dx;
          const y = c.y + dy;
          if (this.lv.tiles[y]?.[x] === undefined || this.lv.tiles[y][x] === '#') continue;
          // soft grey puffs (the 'glow' texture, drawn normally, not added)
          const j = ((x * 7 + y * 13) % 5) / 5;
          const im = this.add.image(this.cx(x) + (j - 0.5) * T * 0.2, this.cy(y) - T * 0.15, 'glow').setTint(SMOKE_COLOR).setDepth(3500);
          im.setDisplaySize(T * (1.7 + j * 0.3), T * (1.4 + j * 0.3)).setAlpha(a * (dx || dy ? 0.75 : 1));
          this.smokeImgs.push(im);
        }
    }
    if (!this.armed) return;
    const tiles = this.armed === 'pick' ? this.pickTargets() : this.throwTargets(this.armed);
    for (const p of tiles) {
      g.fillStyle(COLORS.gold, 0.14).fillRect(this.ox + p.x * T + 2, this.oy + p.y * T + 2, T - 4, T - 4);
      g.lineStyle(Math.max(1.5, T * 0.025), COLORS.gold, 0.8).strokeRect(this.ox + p.x * T + 3, this.oy + p.y * T + 3, T - 6, T - 6);
    }
  }

  /** The tool row: HINT on story jobs, gear on side jobs and the finale. */
  private buildTools() {
    const W = this.scale.width;
    const { pad, mode } = this.L;
    const D = 5000;
    const h = toolH() * 0.9;
    let x0: number;
    let x1: number;
    if (mode === 'stack') {
      x0 = pad;
      x1 = W - pad;
    } else {
      const pw = W - (this.L.board.x + this.L.board.w) - pad;
      x0 = W - pw + pad;
      x1 = W - pad * 2;
    }
    const y = this.toolY;
    if (isStory(this.campaign)) {
      const bw = Math.min(u(170), x1 - x0);
      const b = makeButton(this, (x0 + x1) / 2, y, bw, h, 'HINT', 'plain', () => this.onHint(), { fontSize: u(16) }).setDepth(D);
      this.toolBtns.hint = b;
      void hintCount().then(() => this.scene.isActive() && this.updateTools());
      return;
    }
    if (!this.gearAllowed()) return;
    const kinds = ACTIVE_GEAR.filter((k) => (this.loadout[k] ?? 0) > 0);
    const shoes = (this.loadout.shoes ?? 0) > 0;
    if (!kinds.length && !shoes) {
      txt(this, (x0 + x1) / 2, y, 'NO GEAR PACKED', 13, COLORS.dim, { bold: true, spacing: 1.5 }).setOrigin(0.5).setDepth(D);
      return;
    }
    const slots = kinds.length + (shoes ? 1 : 0);
    const gap = u(6);
    const bw = Math.min(u(120), (x1 - x0 - gap * (slots - 1)) / slots);
    let x = (x0 + x1) / 2 - (slots * bw + (slots - 1) * gap) / 2 + bw / 2;
    for (const k of kinds) {
      this.toolBtns[k] = makeButton(this, x, y, bw, h, GEAR_SHORT[k], 'plain', () => this.onGear(k), { fontSize: u(15), silent: true }).setDepth(D);
      x += bw + gap;
    }
    if (shoes) {
      const g = this.add.graphics().setDepth(D);
      g.lineStyle(Math.max(1, u(1.2)), COLORS.brass, 0.5).strokeRoundedRect(x - bw / 2, y - h / 2, bw, h, u(10));
      txt(this, x, y, bw >= u(110) ? 'SOFT SHOES' : 'SHOES', 13, COLORS.goldText, { bold: true, spacing: 1 }).setOrigin(0.5).setDepth(D);
    }
  }

  private updateTools() {
    const hb = this.toolBtns.hint;
    if (hb) {
      const n = hintCountCached();
      hb.setLabel(this.hint ? 'HINT SHOWN' : n > 0 && !ON_F12 ? `HINT · ${n}` : 'HINT');
      hb.setEnabled(!this.hint && !this.state.escaped);
    }
    for (const k of ACTIVE_GEAR) {
      const b = this.toolBtns[k];
      if (!b) continue;
      const left = this.gearLeft(k);
      b.setLabel(this.armed === k ? 'CANCEL' : `${GEAR_SHORT[k]} ×${left}`);
      b.setEnabled(left > 0 || this.armed === k);
    }
  }

  private toast(text: string, color: string = COLORS.goldText) {
    const W = this.scale.width;
    const H = this.scale.height;
    const t = txt(this, W / 2, H * 0.2, text, 18, color, { bold: true, align: 'center', wrap: W - u(60) }).setOrigin(0.5).setDepth(20001);
    const bg = this.add
      .rectangle(W / 2, H * 0.2, t.width + u(32), t.height + u(18), 0x07080c, 0.92)
      .setStrokeStyle(Math.max(1, u(1.2)), COLORS.brass, 0.7)
      .setDepth(20000);
    this.tweens.add({ targets: [t, bg], y: `-=${u(30)}`, alpha: { from: 1, to: 0 }, delay: 1800, duration: 700, onComplete: () => (t.destroy(), bg.destroy()) });
  }

  // ---------------------------------------------------------------- hints ("a spare note")

  private onHint() {
    if (this.hint || this.hintBusy || this.modal || this.mgBusy) return;
    const n = hintCountCached();
    const modal = this.openModal((c, left, mw) => {
      const ip = u(20);
      const cxm = left + mw / 2;
      let y = ip;
      const h1 = txt(this, cxm, y, 'A spare note', 26, COLORS.goldText, { serif: true, bold: true, italic: true }).setOrigin(0.5, 0);
      y += h1.height + u(10);
      const body = txt(
        this,
        cxm,
        y,
        n > 0
          ? `Stuck? Unfold a note: ${this.lv.def.maxEchoes > 0 ? 'it shows where your first echo walks' : 'it shows the way through'}.${ON_F12 ? '' : `\nYou have ${n} note${n === 1 ? '' : 's'}.`}`
          : `Out of notes. Watch a short video for one, or buy a pack of ${HINT_PACK} for ${HINT_PRICE} RUN Bits.`,
        16,
        COLORS.text,
        { align: 'center', wrap: mw - 2 * ip },
      ).setOrigin(0.5, 0);
      y += body.height + u(16);
      c.add([h1, body]);
      const bw = mw - 2 * ip;
      const bh = u(48);
      const add = (label: string, v: 'primary' | 'plain' | 'echo' | 'ghost', fn: () => void) => {
        c.add(makeButton(this, cxm, y + bh / 2, bw, bh, label, v, fn));
        y += bh + u(8);
      };
      if (n > 0) add('UNFOLD A NOTE', 'primary', () => void this.spendHint());
      else {
        add('WATCH A VIDEO', 'echo', () => void this.getHint(() => earnHintByAd(), 'No video right now. Try again later.'));
        add(`BUY ${HINT_PACK} · ${HINT_PRICE} BITS`, 'primary', () => void this.getHint(() => buyHints(), "The purchase didn't go through."));
      }
      add('NOT NOW', 'ghost', () => this.closeModal());
      return y + ip - u(8);
    });
    modal.on('confirm', () => (n > 0 ? void this.spendHint() : this.closeModal()));
  }

  private async getHint(get: () => Promise<boolean>, failMsg: string) {
    if (this.hintBusy) return;
    this.hintBusy = true;
    let ok = false;
    try {
      ok = await get();
    } catch {
      ok = false;
    }
    this.hintBusy = false;
    if (!this.scene.isActive()) return;
    if (!ok) {
      this.closeModal();
      this.setMsg(failMsg, COLORS.dim);
      return;
    }
    await this.spendHint();
  }

  private async spendHint() {
    if (this.hintBusy) return;
    this.hintBusy = true;
    let ok = false;
    try {
      ok = await useHint();
    } catch {
      ok = false;
    }
    this.hintBusy = false;
    if (!this.scene.isActive()) return;
    this.closeModal();
    if (!ok) {
      this.setMsg("Couldn't unfold a note right now. Try again in a moment.", COLORS.dim);
      this.updateTools();
      return;
    }
    this.hint = true;
    this.drawHintPath();
    this.updateTools();
    const echoes = ALL_SOLUTIONS[this.lv.def.id]?.length ?? 0;
    this.setMsg(
      echoes ? `Same neat, slanted hand: "${echoes} echo${echoes > 1 ? 'es' : ''}. The first one walks the dotted line."` : '"Walk the dotted line. The rest is yours."',
      COLORS.goldText,
    );
    try {
      RundotGameAPI.analytics.recordCustomEvent('hint_used', { level: this.lv.def.id });
    } catch {
      /* best-effort */
    }
  }

  private canKeepAsEcho() {
    return this.echoes.length < this.lv.def.maxEchoes;
  }

  private handleEvents(quiet = false) {
    const s = this.state;
    this.setMsg('');
    if (!quiet) this.playEventSounds(s);
    if (!quiet)
      for (const ev of s.events) {
        if (ev.startsWith('pickpocket')) this.floatText(s.live.x, s.live.y, '+ BAG', COLORS.goldText);
        else if (ev.startsWith('loot')) this.floatText(s.live.x, s.live.y, '+ LOOT', COLORS.goldText);
        else if (ev.startsWith('deliver:')) {
          const [x, y] = ev.slice(8).split(',').map(Number);
          this.floatText(x, y, this.lv.def.dropDone ?? 'DELIVERED', COLORS.goldText);
        } else if (ev.startsWith('greet')) this.setMsg('"Evening." Head-on is fine. Never brush past honest folk from the side or behind.', COLORS.dim);
        else if (ev.startsWith('crack:')) {
          const [x, y] = ev.slice(6).split(',').map(Number);
          this.floatText(x, y, '+ GOT IT', COLORS.goldText);
          sfx('loot', { delay: 0.1 });
        } else if (ev.startsWith('bonus:')) this.floatText(s.live.x, s.live.y, '+ BONUS PURSE', COLORS.goldText);
        else if (ev.startsWith('smoke:')) {
          this.setMsg("Smoke! Nobody sees into it, and a guard inside it can't see out.", COLORS.dim);
          sfx('rewind', { vary: 200 });
        } else if (ev.startsWith('noise:')) {
          const [x, y] = ev.slice(6).split(',').map(Number);
          this.floatText(x, y, 'CLANG!', COLORS.warnText);
          sfx('bump', { vary: 0 });
        } else if (ev.startsWith('noise_guard')) this.setMsg('A guard heads over to check the noise.', COLORS.warnText);
        else if (ev.startsWith('pick:')) {
          this.floatText(s.live.x, s.live.y, 'CLICK', COLORS.goldText);
          this.setMsg('Picked. That door stays open for the rest of the run.', COLORS.dim);
        } else if (ev === 'echo_dissolved') this.setMsg('An echo was caught, and dissolved into thin air.', COLORS.echoText);
        else if (ev.startsWith('alert')) this.setMsg('A guard spotted your echo and gave chase!', COLORS.warnText);
        else if (ev === 'need_loot') {
          const left = s.totalLoot - s.carried;
          const drops = s.totalDrops - s.delivered.length;
          const label = (this.lv.def.dropLabel ?? 'deliveries').toLowerCase();
          this.setMsg(left > 0 ? `The job isn't done. ${left} loot still out there.` : `The job isn't done. ${drops} ${label} still to deliver.`, COLORS.goldText);
        }
      }
    if (s.caught) {
      if (!quiet && s.events.some((e) => e.startsWith('caught') || e.startsWith('captured'))) {
        this.cameras.main.flash(250, 200, 30, 30);
        this.cameras.main.shake(200, 0.006);
        try {
          RundotGameAPI.analytics.recordCustomEvent('caught', { level: this.lv.def.id });
        } catch {
          /* best-effort */
        }
      }
      const keep = this.canKeepAsEcho();
      if (!s.live.alive) {
        this.setMsg(keep ? 'Captured. REWIND to keep this run as an echo, or UNDO.' : (ON_F12 ? 'Captured! UNDO to take it back, or RESTART.' : 'Captured! WATCH a short VIDEO to take it back, or RESTART.'), COLORS.dangerText);
      } else if (keep) {
        this.setMsg(`${s.caught.reason} This run is blown, but keep moving: lead them on a chase, then REWIND and it becomes your bait.`, COLORS.warnText);
      } else {
        this.setMsg(`${s.caught.reason} ${this.lv.def.maxEchoes ? "The watch can't hold another echo." : 'No echoes on this job.'} ${ON_F12 ? 'UNDO' : 'WATCH a VIDEO'} to take it back, or RESTART.`, COLORS.dangerText);
      }
    }
    if (quiet) return;
    if (s.escaped) {
      this.time.delayedCall(MOVE_MS + 120, () => this.finishLevel());
      return;
    }
    if (s.turn >= this.lv.def.loopTurns) {
      this.pendingLoopEnd = true;
      const canEcho = this.echoes.length < this.lv.def.maxEchoes;
      this.setMsg(canEcho ? "Time's up. You snap back to the start…" : "Time's up! Back to the start…", COLORS.echoText);
      sfx('tick');
      this.time.delayedCall(900, () => {
        this.pendingLoopEnd = false;
        if (canEcho) this.rewind(true);
        else {
          this.live = [];
          this.recompute(false);
        }
      });
    }
  }

  private rewind(forced = false) {
    const def = this.lv.def;
    if (this.modal || this.mgBusy || (!forced && this.pendingLoopEnd)) return;
    this.armed = null;
    if (!def.maxEchoes) {
      this.setMsg('The watch holds no echoes on this job.', COLORS.dim);
      return;
    }
    if (this.state.escaped) return;
    if (this.live.length === 0) {
      this.setMsg('Move first, then rewind to leave an echo behind.', COLORS.dim);
      return;
    }
    if (this.echoes.length >= def.maxEchoes) {
      this.setMsg("The watch can't hold more echoes. UNDO one, or RESTART.", COLORS.echoText);
      return;
    }
    const trail: Pos[] = [];
    for (let t = 0; t <= this.live.length; t++) {
      const st = simulate(this.lv, this.echoes, this.live.slice(0, t));
      trail.push({ x: st.live.x, y: st.live.y });
    }
    this.echoes.push([...this.live]);
    this.trails.push(trail);
    this.live = [];
    this.rebuildEchoActors();
    this.recompute(false);
    const ec = Phaser.Display.Color.IntegerToRGB(echoTint());
    this.cameras.main.flash(300, ec.r * 0.6, ec.g * 0.6, ec.b * 0.6);
    sfx('rewind');
    this.setMsg(`Rewound! Echo ${this.echoes.length} will repeat everything you just did.`, COLORS.echoText);
  }

  /** Caught with no way to keep the run as an echo: the "life" is lost. */
  private isFatal() {
    const s = this.state;
    return !!s && !!s.caught && !s.escaped && (!s.live.alive || !this.canKeepAsEcho());
  }

  /** Watch a rewarded video to take back the moves that got you caught. */
  private async redoWithVideo() {
    if (this.adBusy || !this.isFatal()) return;
    this.adBusy = true;
    this.render(false);
    this.setMsg('Loading a video…', COLORS.dim);
    let earned = ON_F12;
    let ready = ON_F12;
    if (!ON_F12) try {
      ready = await RundotGameAPI.ads.isRewardedAdReadyAsync();
      if (ready) earned = await RundotGameAPI.ads.showRewardedAdAsync({ adDisplayId: 'redo_life', adDisplayName: 'Redo last life' });
    } catch {
      /* treat as not earned */
    }
    if (!this.scene.isActive()) return;
    this.adBusy = false;
    if (!ready) {
      this.render(false);
      this.setMsg('No video available right now. RESTART to try again.', COLORS.dim);
      return;
    }
    if (!earned) {
      this.render(false);
      this.setMsg('No video, no redo. Try the video again, or RESTART.', COLORS.dim);
      return;
    }
    // step back to the last moment you were free
    while (this.live.length && simulate(this.lv, this.echoes, this.live).caught) this.live.pop();
    this.syncGear();
    this.recompute(false);
    this.handleEvents(true);
    sfx('rewind');
    this.cameras.main.flash(300, 102, 217, 232);
    this.setMsg("Second chance! You're back to just before they caught you.", COLORS.echoText);
    try {
      RundotGameAPI.analytics.recordCustomEvent('redo_life', { level: this.lv.def.id });
    } catch {
      /* best-effort */
    }
  }

  private undo() {
    if (this.modal || this.pendingLoopEnd || this.mgBusy) return;
    this.armed = null;
    if (this.isFatal()) {
      void this.redoWithVideo();
      return;
    }
    if (this.live.length || this.echoes.length) sfx('undo', { vary: 60 });
    if (this.live.length > 0) {
      this.live.pop();
      this.syncGear();
      this.recompute(false);
      this.handleEvents(true);
    } else if (this.echoes.length > 0) {
      this.live = this.echoes.pop()!;
      this.trails.pop();
      this.rebuildEchoActors();
      this.recompute(false);
      this.handleEvents(true);
      this.setMsg("Un-rewound: you're back in that run.", COLORS.echoText);
    }
  }

  private startOver() {
    if (this.modal || this.pendingLoopEnd || this.mgBusy) return;
    this.armed = null;
    sfx('restart');
    this.elapsed = 0;
    this.timing = false;
    this.updateTimeHud(true);
    this.live = [];
    this.echoes = [];
    this.trails = [];
    this.syncGear();
    this.rebuildEchoActors();
    this.recompute(false);
    this.setMsg('Fresh start. No echoes.', COLORS.dim);
  }

  // ---------------------------------------------------------------- feedback & modals

  /** One sound per kind of thing that happened this turn. */
  private playEventSounds(s: SimState) {
    const has = (p: string) => s.events.some((e) => e === p || e.startsWith(p + ':'));
    if (has('caught') || has('captured')) {
      sfx('caught');
      sfx('sting-caught', { delay: 0.15 });
      duckMusic(3500);
    } else if (has('alert')) sfx('alert');
    if (has('echo_dissolved')) sfx('dissolve');
    if (has('loot')) sfx('loot', { delay: 0.12 });
    if (has('pickpocket')) sfx('pickpocket', { delay: 0.1 });
    if (has('deliver')) sfx('loot', { delay: 0.1 });
    if (has('door_open')) {
      sfx('plate', { vary: 80 });
      sfx('door-open', { delay: 0.08 });
    } else if (has('door_close')) sfx('door-close');
    if (has('escaped')) sfx('escape', { delay: 0.15 });
  }

  private setMsg(t: string, color: string = COLORS.text) {
    this.msg.setText(t).setColor(color);
    const bg = this.msgBg;
    if (!bg) return;
    bg.clear();
    if (!t) return;
    const m = this.msg;
    const w = m.width + u(24);
    const h = m.height + u(12);
    bg.fillStyle(0x07080c, 0.82).fillRoundedRect(this.msgHome - w / 2, m.y - m.height - u(6), w, h, u(8));
  }

  private shakeMsg() {
    const home = this.msgHome;
    this.tweens.killTweensOf(this.msg);
    this.msg.x = home;
    this.tweens.add({ targets: this.msg, x: home + u(6), duration: 40, yoyo: true, repeat: 2, onComplete: () => (this.msg.x = home) });
  }

  private floatText(x: number, y: number, t: string, color: string) {
    const f = txt(this, this.cx(x), this.cy(y) - this.T, t, 18, color, { bold: true, spacing: 1.5 })
      .setOrigin(0.5)
      .setShadow(0, u(2), '#000', u(4), true, true)
      .setDepth(4000);
    this.tweens.add({ targets: f, y: f.y - this.T * 0.8, alpha: 0, duration: 900, ease: 'Cubic.easeOut', onComplete: () => f.destroy() });
  }

  /** Builds a centred modal. `build` adds content top-down and returns the content height. */
  private openModal(build: (c: Phaser.GameObjects.Container, left: number, width: number) => number) {
    const W = this.scale.width;
    const H = this.scale.height;
    const pad = this.L.pad;
    const c = this.add.container(0, 0).setDepth(10000);
    const shade = this.add.rectangle(W / 2, H / 2, W, H, 0x000000, 0.72).setInteractive();
    c.add(shade);
    const mw = Math.min(W - 2 * pad, u(440));
    const left = (W - mw) / 2;
    const inner = this.add.container(0, 0);
    const ch = build(inner, left, mw);
    const top = Math.max(pad, (H - ch) / 2);
    const bg = panel(this, left, top, mw, ch, 0.96);
    inner.y = top;
    c.add([bg, inner]);
    // if the content is taller than the screen, scale it down to fit
    if (ch > H - 2 * pad) {
      const s = (H - 2 * pad) / ch;
      bg.setScale(s);
      inner.setScale(s);
      const ox = (W - mw * s) / 2 - left * s;
      bg.setPosition(ox, pad - top * s);
      inner.setPosition(ox, pad);
    }
    c.setAlpha(0);
    this.tweens.add({ targets: c, alpha: 1, duration: 180 });
    this.modal = c;
    this.modalAt = performance.now();
    return c;
  }

  private closeModal() {
    this.modal?.destroy();
    this.modal = null;
  }

  private showIntro() {
    const def = this.lv.def;
    const has = (c: string) => def.map.some((r) => r.includes(c));
    const legend: [number, string][] = [];
    if (has('M')) legend.push([0xc9a06a, 'MARK: lift the bag from the side or behind. The red tile is their front.']);
    if (has('H')) legend.push([HONEST_COLOR, "HONEST FOLK: they block a guard's view and wait for you. Never bump them from the side or behind."]);
    if (has('%')) legend.push([HONEST_COLOR, "NOT YOURS: step on it and the run is blown. Echoes can walk over it."]);
    if (has('*')) legend.push([DROP_COLOR, def.dropHint ?? 'DROP: bump into it to deliver. Only you can, not an echo.']);
    if (has('G')) legend.push([COLORS.light, 'GUARD: lit tiles are his flashlight. A white ring shows his next step.']);
    if (/[a-d]/.test(def.map.join(''))) legend.push([PLATE_COLORS.a, 'PLATE: holds its matching door open while you or an echo stand on it.']);
    if (has('&')) {
      const k = this.minigame().kind;
      if (k === 'echosafe') legend.push([SAFE_COLOR, 'TWO-DIAL SAFE: bump it to crack it. Only you can, not an echo, but inside your echo takes a dial.']);
      else legend.push([SAFE_COLOR, `${k === 'safe' ? 'SAFE' : k === 'panel' ? 'ALARM PANEL' : 'LOCKED CABINET'}: bump it to ${k === 'safe' ? 'crack it' : k === 'panel' ? 'rewire it' : 'pick the lock'}. Only you can, not an echo.${k === 'panel' && this.minigame().difficulty === 3 ? ' Run out of time and the alarm goes off.' : ''}`]);
    }
    if (def.marks?.some((m) => m.optional)) legend.push([COLORS.gold, 'BONUS GUEST (gold ring): an extra purse, not needed for the job.']);
    const doorLetters = [...new Set(def.map.join('').match(/[A-D]/g) ?? [])];
    if (doorLetters.some((d) => !def.map.join('').includes(d.toLowerCase()))) legend.push([PLATE_COLORS.a, 'A door with no plate is locked. A lockpick opens it.']);
    if (def.maxEchoes) legend.push([echoTint(), `THE WATCH holds ${def.maxEchoes} echo${def.maxEchoes > 1 ? 'es' : ''}. Echoes can't carry loot.`]);
    if (this.camel) legend.push([CAMEL_COLOR, `THE MAN IN THE CAMEL COAT is here. Lift his wallet from the side or behind for $${CAMEL_COAT_CASH}. He's not part of the job, and gets in nobody's way.`]);

    this.openModal((c, left, mw) => {
      const ip = u(20);
      let y = 0;
      // act illustration banner
      const art = this.add.image(left, 0, `act-${def.act}`).setOrigin(0, 0);
      const s = mw / art.width;
      const bh = Math.min(mw * 0.42, art.height * s);
      const cropH = bh / s;
      const cropY = (art.height - cropH) / 2;
      art.setScale(s).setCrop(0, cropY, art.width, cropH).setY(-cropY * s);
      const fade = this.add.graphics();
      fade.fillGradientStyle(COLORS.panel, COLORS.panel, COLORS.panel, COLORS.panel, 0, 0, 1, 1).fillRect(left, bh * 0.55, mw, bh * 0.45 + 1);
      c.add([art, fade]);
      y = bh - u(26);
      const actT = txt(this, left + mw / 2, y, headingFor(def), 13, COLORS.dim, { bold: true, spacing: 2 }).setOrigin(0.5, 0);
      y += u(18);
      const title = txt(this, left + mw / 2, y, def.title, 30, COLORS.goldText, { serif: true, bold: true }).setOrigin(0.5, 0);
      y += title.height + u(4);
      const recT = txt(this, left + mw / 2, y, ' ', 14, COLORS.echoText, { bold: true, spacing: 1 }).setOrigin(0.5, 0);
      const fillRec = () => {
        if (!recT.active || !isStory(this.campaign)) return;
        const r = this.record;
        const mine = getBest(def.id);
        const parts: string[] = [];
        if (r) parts.push(`FASTEST ${fmtTime(r.score)} · ${r.mine ? 'YOU' : r.username}`);
        else if (r === null) parts.push(mine ? 'WORLD RECORD: NONE YET' : 'NO RECORD YET: SET ONE');
        if (mine) parts.push(`YOUR BEST ${fmtTime(mine.ms)}`);
        recT.setText(parts.join('   ·   '));
      };
      fillRec();
      if (isStory(this.campaign))
        void levelRecord(def.id).then((r) => {
          this.record = r;
          fillRec();
        });
      c.add(recT);
      y += recT.height + u(10);
      const blurb = txt(this, left + mw / 2, y, def.blurb, 16, COLORS.text, { wrap: mw - 2 * ip, align: 'center' }).setOrigin(0.5, 0);
      y += blurb.height + u(16);
      c.add([actT, title, blurb]);
      const lg = this.add.graphics();
      c.add(lg);
      for (const [col, line] of legend) {
        lg.fillStyle(col, 0.95).fillRoundedRect(left + ip, y + u(4), u(10), u(10), u(2));
        const t = txt(this, left + ip + u(18), y, line, 14, COLORS.dim, { wrap: mw - 2 * ip - u(18) });
        c.add(t);
        y += t.height + u(8);
      }
      if (this.gearAllowed()) y = this.introExtras(c, left, mw, y + u(4));
      y += u(12);
      const bw = Math.min(mw - 2 * ip, u(240));
      const go = makeButton(this, left + mw / 2, y + u(26), bw, u(52), 'PULL THE JOB', 'primary', () => this.pullTheJob(), { fontSize: u(20) });
      c.add(go);
      this.introRefs.go = go;
      y += u(52) + ip;
      return y;
    });
    this.modal?.on('confirm', () => this.pullTheJob());
    if (this.gearAllowed()) this.loadoutTour();
  }

  /** Gear picked on the intro card (side jobs / finale). */
  private pick: Partial<Record<GearId, number>> = {};
  /** What the loadout walkthrough points at on the intro card. */
  private introRefs: { bounties: Phaser.GameObjects.GameObject[]; gear: Phaser.GameObjects.GameObject[]; go: Phaser.GameObjects.GameObject | null } = { bounties: [], gear: [], go: null };

  /** First side job / Founders' Night: walk through bounties, the loadout and PULL THE JOB. */
  private loadoutTour() {
    const r = this.introRefs;
    const steps: TourStep[] = [];
    if (r.bounties.length)
      steps.push({
        title: 'Bounties',
        body: "Optional goals for this job. Each one pays once, on top of the job's pay. Miss one? Play it again later.",
        target: () => r.bounties,
      });
    steps.push({
      title: 'Bring gear',
      body: 'Pick up to 3 pieces of gear you own with + and -, then PULL THE JOB. In the job each one is a button by the board. Gus sells more.',
      target: () => r.gear,
      tapThrough: true,
    });
    runTour(this, 'loadout', steps, { depth: 30000 });
  }

  /** In-level coach marks: the HINT button (story jobs) or the gear bar (side jobs / finale). */
  private toolTour() {
    if (this.modal) return;
    const hint = this.toolBtns.hint;
    if (hint) {
      // The tour talks about echoes (every story job has them; this guards any job without).
      if (this.lv.def.maxEchoes <= 0) return;
      const hintTour = () =>
        runTour(
          this,
          'hint',
          [
            {
              title: 'Stuck?',
              body: 'HINT unfolds a spare note: the path your first echo should take. Get one free for a short video, or buy a pack.',
              target: () => hint,
            },
          ],
          { depth: 30000 },
        );
      // The first story job: how the watch works (before the HINT step).
      const watch = runTour(
        this,
        'watch',
        [
          {
            title: "Dad's watch",
            body: 'Walk somewhere, then tap REWIND. You snap back to the start, and the run you just made replays as an ECHO, step for step, while you move again. Echoes hold plates, block shoppers and draw guards. They can\'t carry loot.',
            target: () => this.rewindBtn,
          },
        ],
        { depth: 30000, onDone: () => hintTour() },
      );
      if (!watch) hintTour();
      return;
    }
    const gear = ACTIVE_GEAR.map((k) => this.toolBtns[k]).filter((b) => !!b);
    if (!gear.length) return;
    runTour(
      this,
      'gearbar',
      [
        {
          title: 'Your gear',
          body: 'SMOKE / NOISE: tap it, then tap a lit tile up to 3 away. Smoke blinds nearby guards for 3 turns; noise pulls the nearest guard over. PICK: stand next to a locked door and tap it. Each use costs a move.',
          target: () => gear,
        },
      ],
      { depth: 30000 },
    );
  }

  /** Side jobs and the finale: bounties, evidence and the loadout picker on the intro card. */
  private introExtras(c: Phaser.GameObjects.Container, left: number, mw: number, y: number) {
    const ip = u(20);
    const sj = this.campaign === 'side' ? sideJob(this.lv.def.id) : undefined;
    this.introRefs = { bounties: [], gear: [], go: null };
    if (sj) {
      const bt = txt(this, left + ip, y, 'BOUNTIES', 12, COLORS.dim, { bold: true, spacing: 1.5 });
      c.add(bt);
      this.introRefs.bounties.push(bt);
      y += u(20);
      for (const b of sj.bounties) {
        const ok = economy().bounties.includes(`${sj.id}:${b.id}`);
        c.add(txt(this, left + ip, y, ok ? '✓' : '○', 15, ok ? COLORS.goldText : COLORS.dim, { bold: true }));
        c.add(txt(this, left + ip + u(22), y, b.label, 15, ok ? COLORS.dim : COLORS.text, { bold: true }));
        const rt = txt(this, left + mw - ip, y, ok ? 'paid' : `+$${b.reward}`, 15, ok ? COLORS.dim : COLORS.goldText, { bold: true }).setOrigin(1, 0);
        c.add(rt);
        this.introRefs.bounties.push(rt);
        y += u(22);
      }
      if (sj.evidence) {
        const t = txt(this, left + ip, y + u(2), `EVIDENCE: ${sj.evidence.name}`, 13, COLORS.echoText, { bold: true, wrap: mw - 2 * ip });
        c.add(t);
        y += t.height + u(6);
      }
      y += u(6);
    }
    // the loadout
    this.pick = {};
    const gl = txt(this, left + ip, y, `BRING GEAR (UP TO ${MAX_GEAR_PER_JOB})`, 12, COLORS.dim, { bold: true, spacing: 1.5 });
    c.add(gl);
    this.introRefs.gear.push(gl);
    y += u(22);
    const owned = GEAR.filter((g) => gearCount(g.id) > 0);
    if (!owned.length) {
      const t = txt(this, left + ip, y, "You've got nothing. Gus sells smoke bombs, noisemakers, lockpicks and soft shoes.", 14, COLORS.dim, { wrap: mw - 2 * ip });
      c.add(t);
      this.introRefs.gear.push(t);
      return y + t.height + u(4);
    }
    const total = () => Object.values(this.pick).reduce((a, b) => a + (b ?? 0), 0);
    const rows: { id: GearId; n: Phaser.GameObjects.Text; minus: Button; plus: Button }[] = [];
    const refresh = () =>
      rows.forEach((r) => {
        const v = this.pick[r.id] ?? 0;
        r.n.setText(`${v}`).setColor(v ? COLORS.goldText : COLORS.dim);
        r.minus.setEnabled(v > 0);
        r.plus.setEnabled(total() < MAX_GEAR_PER_JOB && v < gearCount(r.id) && !(r.id === 'shoes' && v >= 1));
      });
    const rh = u(36);
    for (const g of owned) {
      const cy = y + rh / 2;
      const name = txt(this, left + ip, cy, g.name, 16, COLORS.text, { bold: true }).setOrigin(0, 0.5);
      const have = txt(this, left + ip + name.width + u(8), cy, `(${gearCount(g.id)})`, 13, COLORS.dim).setOrigin(0, 0.5);
      const bx = left + mw - ip;
      const plus = makeButton(this, bx - u(18), cy, u(36), u(32), '+', 'plain', () => {
        this.pick[g.id] = (this.pick[g.id] ?? 0) + 1;
        refresh();
      }, { fontSize: u(22) });
      const n = txt(this, bx - u(52), cy, '0', 18, COLORS.dim, { bold: true }).setOrigin(0.5);
      const minus = makeButton(this, bx - u(86), cy, u(36), u(32), '−', 'plain', () => {
        this.pick[g.id] = Math.max(0, (this.pick[g.id] ?? 0) - 1);
        refresh();
      }, { fontSize: u(22) });
      c.add([name, have, plus, n, minus]);
      this.introRefs.gear.push(name, plus);
      rows.push({ id: g.id, n, minus, plus });
      y += rh + u(4);
    }
    refresh();
    return y;
  }

  /** Close the intro. With gear picked, the job restarts with it (soft shoes change the rules). */
  private pullTheJob() {
    if (!this.modal) return;
    this.closeModal();
    if (!this.gearAllowed()) return this.toolTour();
    const loadout: Partial<Record<GearId, number>> = {};
    for (const g of GEAR) {
      const n = Math.min(this.pick[g.id] ?? 0, gearCount(g.id));
      if (n > 0) loadout[g.id] = n;
    }
    this.pick = {};
    if (!Object.keys(loadout).length) return this.toolTour();
    // Soft shoes are worn for the whole job: used up now.
    if (loadout.shoes && !useGear('shoes')) loadout.shoes = 0;
    this.scene.restart({ ...this.freshData(), loadout, skipIntro: true, camel: this.camel, camelTaken: this.camelTaken } satisfies SceneData);
  }

  private finishLevel() {
    const def = this.lv.def;
    const used = this.echoes.length;
    const stars = used <= def.parEchoes ? 3 : used <= def.parEchoes + 1 ? 2 : 1;
    // Stars are recorded in every campaign (the hub's checkmarks and unlocks read them). The
    // prequel pays nothing (every dollar goes back); side jobs pay once, on the first clear.
    const main = this.campaign === 'main';
    const story = isStory(this.campaign);
    const before = currentRank().idx;
    const firstClear = !(getProgress().stars[def.id] > 0);
    // Today's contract, as offered before this clear (it only picks jobs already cleared).
    const con = main ? activeContract() : null;
    let earned = recordClear(def.id, stars);
    const moves = this.echoes.reduce((n, e) => n + e.length, 0) + this.live.length;
    const ms = Math.max(100, Math.round(this.elapsed));
    const extras: [string, string][] = [];
    const log: string[] = [];
    const fin = simulate(this.lv, this.echoes, this.live, log);
    const gearUsed = this.gearAllowed() && ([...this.echoes.flat(), ...this.live].some((m) => moveGear(m)) || (this.loadout.shoes ?? 0) > 0);
    const held = (b: Bounty) => {
      switch (b.kind) {
        case 'solo':
          return used === 0;
        case 'ghost':
          return !log.some((e) => e.startsWith('alert') || e.startsWith('caught'));
        case 'moves':
          return moves <= (b.param ?? 0);
        case 'time':
          return ms <= (b.param ?? 0) * 1000;
        case 'nogear':
          return !gearUsed;
        case 'clean':
          return fin.bonus === 0;
      }
    };
    const sj = this.campaign === 'side' ? sideJob(def.id) : undefined;
    if (sj) {
      if (firstClear && fin.bonus > 0) {
        addCash(fin.bonus * BONUS_PURSE_CASH);
        earned += fin.bonus * BONUS_PURSE_CASH;
        extras.push([`Bonus purse${fin.bonus > 1 ? 's' : ''}: +$${fin.bonus * BONUS_PURSE_CASH}`, COLORS.goldText]);
      }
      for (const b of sj.bounties) {
        if (!held(b) || !markBounty(sj.id, b.id)) continue;
        addCash(b.reward);
        extras.push([`BOUNTY · ${b.label}: +$${b.reward}`, COLORS.goldText]);
      }
      if (sj.evidence && addEvidence(sj.evidence.id)) extras.push([`Pinned to the Case Board: ${sj.evidence.name}`, COLORS.echoText]);
    }
    if (this.campaign === 'finale' && this.isLast() && !(getProgress().stars.finale > 0)) {
      getProgress().stars.finale = 3;
      saveProgress();
    }
    // The Daily Contract (a main story job, its condition held).
    if (main) {
      if (con && con.levelId === def.id && held(con.bounty)) {
        const paid = completeContract(def.id, moves, ms);
        if (paid) extras.push([`+$${paid} Daily Contract`, COLORS.goldText]);
      }
    }
    const after = currentRank();
    const better = recordBest(def.id, moves, ms);
    flushLifetimeMoves();
    this.win = { stars, used, earned, extras, rankUp: after.idx > before ? after.rank.name : null, ms, moves, bestMs: better.ms, bestMoves: better.moves };
    // leaderboards (best-effort, async; story jobs only): this job's time, then the whole-game moves total
    if (story)
      void submitLevelTime(def.id, ms, moves)
        .then(() => levelRecord(def.id, true))
        .then((r) => {
          if (!this.scene.isActive()) return;
          this.record = r;
          this.updateRecordHud();
          this.setWinRecordText();
        });
    if (main) void submitTotalMoves();
    duckMusic(3500);
    sfx('sting-win');
    for (let i = 0; i < stars; i++) sfx('star', { delay: 0.55 + i * 0.22, vary: 0 });
    // a good beat to ask for a like (RUN shows its own dialog; once, and only if not liked yet)
    this.time.delayedCall(1600, () => void maybeAskLike(def.id));
    try {
      RundotGameAPI.analytics.recordCustomEvent('level_complete', { level: def.id, echoes: used, stars });
    } catch {
      /* best-effort */
    }
    this.showWin();
  }

  /** Fill the "who holds the record" line on the win card. */
  private setWinRecordText() {
    const t = this.winRecordText;
    if (!t || !t.active || !this.win) return;
    const r = this.record;
    if (r === undefined) return t.setText(" ").setColor(COLORS.dim);
    if (!r) return t.setText('Fastest time on this job: yours, for now.').setColor(COLORS.dim);
    if (r.mine) return t.setText(`NEW RECORD! Fastest anyone has beaten it.`).setColor(COLORS.goldText);
    t.setText(`RECORD ${fmtTime(r.score)} by ${r.username}`).setColor(COLORS.dim);
  }

  private showWin() {
    const def = this.lv.def;
    const w = this.win!;
    const last = this.isLast();
    const main = this.campaign === 'main';
    const story = isStory(this.campaign);
    const modal = this.openModal((c, left, mw) => {
      const ip = u(20);
      const cxm = left + mw / 2;
      let y = ip;
      const h1 = txt(this, cxm, y, last && main ? 'THE PERFECT LOOP' : 'CLEAN GETAWAY', 30, COLORS.goldText, { serif: true, bold: true }).setOrigin(0.5, 0);
      y += h1.height + u(6);
      const st = this.add.text(cxm, y, starString(w.stars), { fontFamily: FONT, fontSize: px(48), color: COLORS.goldText }).setOrigin(0.5, 0);
      y += st.height + u(4);
      st.setScale(0.3);
      this.tweens.add({ targets: st, scale: 1, duration: 400, ease: 'Back.easeOut' });
      const e = txt(this, cxm, y, def.maxEchoes ? `ECHOES USED ${w.used}  ·  PAR ${def.parEchoes}` : 'NO ECHOES NEEDED', 15, COLORS.echoText, { bold: true, spacing: 1.5 }).setOrigin(0.5, 0);
      y += e.height + u(6);
      const tm = txt(
        this,
        cxm,
        y,
        `TIME ${fmtTime(w.ms)}${w.bestMs ? ' (BEST)' : ''}  ·  ${w.moves} MOVES${w.bestMoves ? ' (BEST)' : ''}`,
        15,
        COLORS.text,
        { bold: true, spacing: 1.2 },
      ).setOrigin(0.5, 0);
      y += tm.height + u(4);
      c.add(tm);
      if (story) {
        this.winRecordText = txt(this, cxm, y, 'Checking the record…', 14, COLORS.dim, { bold: true, spacing: 1 }).setOrigin(0.5, 0);
        y += this.winRecordText.height + u(8);
        c.add(this.winRecordText);
        this.setWinRecordText();
      } else y += u(6);
      const noCash =
        this.campaign === 'prequel'
          ? 'You keep nothing. Every dollar goes back.'
          : this.campaign === 'side'
            ? 'Paid already. The bounties still stand.'
            : this.campaign === 'finale'
              ? last
                ? 'Box 1147 is open. The books are in your bag.'
                : `Stage ${this.index + 1} of ${FINALE_LEVELS.length}. Keep moving.`
              : 'No new stars, no new cash.';
      const cash = txt(this, cxm, y, w.earned ? `+$${w.earned}` : noCash, w.earned ? 30 : 15, w.earned ? COLORS.goldText : COLORS.dim, { bold: true }).setOrigin(0.5, 0);
      y += cash.height + u(8);
      c.add([h1, st, e, cash]);
      for (const [line, col] of w.extras ?? []) {
        const t = txt(this, cxm, y, line, 15, col, { bold: true, align: 'center', wrap: mw - 2 * ip }).setOrigin(0.5, 0);
        c.add(t);
        y += t.height + u(6);
      }
      if (w.rankUp) {
        const r = txt(this, cxm, y, `RANK UP: ${w.rankUp.toUpperCase()}`, 18, COLORS.text, { bold: true, spacing: 2 }).setOrigin(0.5, 0);
        c.add(r);
        y += r.height + u(8);
      }
      if (last && main) {
        const n = txt(this, cxm, y + u(4), "In the drawer, under the plan, a folded note. You don't open it yet.", 17, COLORS.text, {
          serif: true,
          italic: true,
          align: 'center',
          wrap: mw - 2 * ip,
        }).setOrigin(0.5, 0);
        c.add(n);
        y += n.height + u(12);
      }
      y += u(10);
      const bh = u(50);
      const bwR = (mw - 2 * ip - u(10)) * 0.4;
      const bwN = mw - 2 * ip - u(10) - bwR;
      const again = makeButton(this, left + ip + bwR / 2, y + bh / 2, bwR, bh, 'REPLAY', 'plain', () => this.scene.restart(this.freshData()), { icon: 'undo' });
      const label =
        this.campaign === 'prequel' ? (last ? 'CONTINUE' : 'NEXT JOB') : this.campaign === 'finale' || (main && last) ? 'CONTINUE' : 'BACK TO THE BOARD';
      const next = makeButton(this, left + mw - ip - bwN / 2, y + bh / 2, bwN, bh, label, 'primary', () => this.goNext(), { icon: 'right' });
      c.add([again, next]);
      y += bh + ip;
      return y;
    });
    modal.on('confirm', () => this.goNext());
  }
}
