// The running game: the player, mining and building, survival rules, day and night, and loading the
// world around you a few chunks at a time so slower tablets stay smooth.

import * as THREE from 'three';
import { B, block, BLOCKS, DIR4, isGrassy, isSolid, isWaterish, isTwoTall, POT_PLANTS, SAPLING_KIND, SEAT_Y, STORAGE, TORCH_WALL, torchMetaFor, WALLPAPER, WOOL_COLORS } from './blocks';
import { I, isBlockItem, itemDef, itemOfBlock, ITEMS, TAGS } from './items';
import { Inventory } from './inventory';
import { Input, prefs } from './input';
import { Renderer } from './render';
import { World, ck, pk, FurnaceState, ChestState, BlockEntity, DECO_PAINT, DECO_PAPER, decoValue } from './world/world';
import { meshChunk, settings as meshSettings, lightAt } from './world/mesher';
import { COLORS, avatar } from './net';
import { restyle } from './avatar';
import { myAppearance } from './ui/wardrobe';
import { CS, H, SEA } from './world/gen';
import { Body, move, raycast, Hit, hasFloor, stuck } from './physics';
import { Entities, Mob, MOBS, itemMesh, Drop, firstPersonArm, setShorn, REGROW } from './entities';
import { Arrows, Arrow } from './arrows';
import { atlasStats, setAtlasRes, spriteCanvas } from './textures';
import { fillLootChest, findStructure, StructureKind } from './world/structures';
import { sfx, matOf, unlockAudio } from './audio';
import { saveWorld, saveSettings, Settings, texHigh, WorldSave } from './save';
import { Weather } from './weather';
import { Portals } from './portal';
import { realmDaylight, realmSky } from './world/realms';
import { Villagers } from './villagers';
import { abyssNotice } from './world/abyss';
// the Good Witch's candy house, her potions and their boosts (witch.ts, boosts.ts, world/candyhouse.ts)
import { Witches, isWitch } from './witch';
import { Boosts, POTION, isPotion, BOOSTS, SPRING_JUMP, FEATHER_FALL } from './boosts';
import { fillCandyChest, candyCrumb } from './world/candyhouse';
import { Castles } from './castle';
import { Farming, farmDrops, farmlandWetAt, plantWhat, slowsYou } from './farming';
import { Horses } from './horses';
import { Pets } from './pets';
import { Sea } from './sea';
import { Boats } from './boats';
import { Fishing } from './fishing';
import { Carts, Car } from './carts';

export const DAY_LEN = 720; // seconds for a whole day and night
/** Seconds to draw the bow all the way. */
const BOW_FULL = 1;

export interface GameUI {
  hud(): void;
  /** Brightens the crosshair when it's over something in reach. */
  setAim(on: boolean): void;
  toast(text: string): void;
  openInventory(kind: 'bag' | 'bench' | 'loom'): void;
  /** The Sink: dye a piece of clothing (ui/wardrobe.ts). */
  openSink?(): void;
  /** Chests, and furniture with storage (title and look from the block: cupboard, fridge...). */
  openChest(key: string, c: ChestState, id?: number): void;
  openFurnace(key: string, f: FurnaceState): void;
  openPause(): void;
  death(): void;
  menuOpen(): boolean;
  closeMenu(): void;
  flash(color: string): void;
  sleep(): void;
  openEmotes(): void;
  /** The bow's draw round the crosshair, 0..1 (0 hides it). */
  charge(p: number): void;
  /** A little screen shake (a blow caught on the shield). */
  shake(): void;
  /** Swapping things with village folk (villagers.ts). */
  openTrade?(m: Mob): void;
  /** Swapping with the Good Witch (witch.ts). */
  openWitch?(m: Mob): void;
}

/** Paint buckets and wallpaper rolls: the colour (WOOL_COLORS index) each one puts on a wall. */
const PAINT_OF: Record<number, number> = {}, PAPER_OF: Record<number, number> = {};
WOOL_COLORS.forEach((c, i) => { PAINT_OF[I[`paint_${c}`]] = i; PAPER_OF[I[`wallpaper_${c}`]] = i; });
/** Walls you can paint or paper. */
const PAINTABLE = new Set<number>([...TAGS.planks, B.stone, B.cobble, B.mossy_cobble, B.stone_bricks, B.mossy_stone_bricks, B.cracked_stone_bricks,
  B.bricks, B.slate, B.polished_slate, B.sandstone, B.rosestone, B.polished_rosestone, B.ashstone, B.polished_ashstone, B.chalkstone,
  B.polished_chalkstone, B.terracotta, B.clay, B.painted_wall, B.wallpaper]);

export class Game {
  renderer: Renderer;
  world: World;
  input: Input;
  inv = new Inventory();
  ents: Entities;
  /** Clouds, rain, snow and storms (weather.ts). */
  weather: Weather;
  ui!: GameUI;
  save: WorldSave;
  body: Body = { x: 0.5, y: 40, z: 0.5, vx: 0, vy: 0, vz: 0, w: 0.6, h: 1.8, onGround: false, hitWall: false };
  yaw = 0; pitch = -0.2;
  health = 20; hunger = 20; air = 10; exhaustion = 0;
  flying = false; alive = true;
  spawn: [number, number, number] | null = null;
  time = 0.05; day = 1;
  private fallStart: number | null = null;
  private regen = 0; private starve = 0; private cactusCd = 0; private drownCd = 0; private hurtCd = 0;
  private mining: { x: number; y: number; z: number; id: number; t: number; need: number; snd: number } | null = null;
  private mineCd = 0; private attackCd = 0; private useCd = 0;
  private stepDist = 0;
  /** Swing animation: 1 at the start of a swing, counts down to 0. */
  private swing = 0;
  /** Seconds spent eating the food in your hand (hold to eat). */
  private eating = 0;
  /** Seconds the bow has been drawn (0 = not drawing). */
  bowDraw = 0;
  /** The chair or couch you're sitting on (jump or move to get up). */
  seat: [number, number, number] | null = null;
  /** Your arrows in flight or stuck in blocks (arrows.ts). */
  arrows: Arrows;
  private crunchT = 0;
  /** Starts a swing; while digging this keeps the arm or tool chopping. */
  private swingAgain() { if (this.swing <= 0) this.swing = 1; }
  /** The held item drawn in first person (-1 = draw it again, e.g. net.ts after a colour change). */
  handKey = -1;
  /** The shield jolts back when it catches a blow (1 counting down to 0). */
  private shieldHit = 0;
  private bowTex = new Map<number, THREE.Texture>();
  private handMats: THREE.Material[] = [];
  /** Your own body, drawn only in the third-person views. Local only: friends already see you through their own updateOthers. */
  private self: { group: THREE.Group; key: string; held: number; heldMats: THREE.Material[]; walk: number } | null = null;
  /** Where your eyes are (the third-person camera sits away from them; reach is measured from them). */
  eyeP = new THREE.Vector3();
  /** How far the third-person camera is from your eyes right now (pulled in by walls). */
  camDist = 0;
  private camTmp = new THREE.Vector3();
  private running = false;
  private last = 0;
  private fpsT = 0; private fpsN = 0; fps = 60;
  /** Auto-smooth switched the blocks to Normal detail (this visit only), after everything else was already down. */
  private texDrop = false;
  private lowFor = 0; private highFor = 0;
  private saveT = 0;
  loadedOnce = false;
  /** Multiplayer hook: called for every local block change and every frame. */
  net: {
    tick(dt: number): void; edit(x: number, y: number, z: number, id: number, meta: number): void; isGuest: boolean;
    hurtOther(id: string, dmg: number, m: Mob): void; hitMob(m: Mob, dmg: number): void; entity(key: string): void; loot(to: string, m: Mob): void;
    /** Guest: you sheared one of the host's sheep. */
    shear(m: Mob): void;
    /** Portals (portal.ts): send unsent edits now; host: save friends' other worlds; guest: ask the host for another world. */
    flush(): void; saveSides(): Promise<void>; worldOf(dim: number): Promise<{ edits: Record<string, string>; ents: [string, BlockEntity][] } | null>;
    /** Host: you're moving between worlds (friends may still be in the old one). */
    hostMoving(from: number, to: number): void;
    /** Guest: you fed one of the host's animals (farming.ts). */
    feed?(m: Mob, item: number): void;
    /** Paint or wallpaper on one side of a block. */
    deco?(x: number, y: number, z: number, face: number, v: number): void;
    /** Horses (horses.ts): a 'horse' message (guests: to the host; the host: to one friend or everyone), and a friend's name. */
    horse?(d: unknown, to?: string): void; nameOf?(id: string): string;
    /** Owners (net.ts): a player's owner key ('' = the host; their private player key, or name for older games),
     *  the player here now with an owner key, and what to call an owner key on screen. Host only. */
    keyOf?(id: string): string; idForKey?(k: string): string; nameForKey?(k: string): string;
    /** Your own name on screen (told apart from a friend with the same name). */
    myName?: string;
    /** Pets (pets.ts): a 'pet' message, like horse. */
    pet?(d: unknown, to?: string): void;
    /** Boats (boats.ts): a guest puts a boat down or breaks one (to the host). */
    boat?(d: unknown): void;
    /** Carts (carts.ts): 'cart' messages; this player's id in the room; how many are in it. */
    cart?(d: unknown, to?: string): void; myId?: string; count?: number;
  } | null = null;
  others = new Map<string, { dim?: number; group: THREE.Group; x: number; y: number; z: number; yaw: number; tx: number; ty: number; tz: number; tyaw: number; name: string; label: HTMLDivElement; ride?: number; rideYaw?: number }>();
  stats = { show: false };
  /** Portals to the other worlds (portal.ts). */
  portals: Portals;
  /** Village folk (villagers.ts). */
  villagers: Villagers;
  /** The Good Witches of the candy houses (witch.ts). */
  witches: Witches;
  /** Potion boosts on you (boosts.ts). */
  boosts = new Boosts();
  /** Castles and the Grimwood Raiders (castle.ts). */
  castles: Castles;
  /** Crops, farm animals, eggs (farming.ts). */
  farming: Farming;
  /** Horses: taming, riding (horses.ts). */
  horses: Horses;
  /** Pets: puppies, kittens and little birds (pets.ts). */
  pets: Pets;
  /** Fish and sea creatures (sea.ts), boats (boats.ts) and the fishing rod (fishing.ts). */
  sea: Sea;
  boats: Boats;
  fishing: Fishing;
  /** Carts on the Rail Track: riding, trains, the engine (carts.ts, rails.ts). */
  carts: Carts;

  constructor(canvas: HTMLCanvasElement, layer: HTMLElement, save: WorldSave, world: World, public settings: Settings) {
    this.renderer = new Renderer(canvas);
    this.world = world;
    this.save = save;
    this.input = new Input(canvas, layer);
    this.ents = new Entities(world, this.renderer.scene, this.renderer.tex);
    this.weather = new Weather(this.renderer, world, save.weather);
    this.arrows = new Arrows(world, this.renderer.scene, this.ents);
    this.world.onBreak = (x, y, z, id) => this.dropsFor(id, x, y, z, 0, true);
    this.world.onEdit.push((x, y, z, id, meta) => this.net?.edit(x, y, z, id, meta));
    this.inv.onChange.push(() => this.ui?.hud());
    this.inv.onBreakTool = () => { sfx.brk('wood'); this.ui.toast('Your tool broke!'); };
    this.portals = new Portals(this);
    this.villagers = new Villagers(this);
    this.witches = new Witches(this);
    this.castles = new Castles(this);
    this.farming = new Farming(this);
    this.horses = new Horses(this);
    this.pets = new Pets(this);
    this.sea = new Sea(this);
    this.boats = new Boats(this);
    this.fishing = new Fishing(this);
    this.carts = new Carts(this);
    this.ents.realm = world.dim;
    this.time = save.time; this.day = save.day;
    const p = save.player;
    if (p) {
      Object.assign(this.body, { x: p.x, y: p.y, z: p.z });
      this.yaw = p.yaw; this.pitch = p.pitch; this.health = p.health; this.hunger = p.hunger; this.flying = p.flying && this.creative;
      this.inv.load(p.inv); this.spawn = p.spawn;
      this.boosts.load(p.boosts); // potions still working when you saved
    } else {
      this.findSpawn();
      if (this.creative) this.giveCreativeStarter();
    }
    this.applySettings();
  }

  get creative() { return this.save.info.mode === 'creative'; }
  /** Which world you're in: 0 the overworld, 1 the Glimmer Realm, 2 the Underglow (world/realms.ts). */
  get dim() { return this.world.dim; }
  /** How bright the sky is right now (realms have their own fixed light). */
  dayLevel() { return this.dim ? realmDaylight(this.dim) : Math.max(0, Math.min(1, Math.sin(this.time * Math.PI * 2) * 2.2 + 0.5)); }
  /** Puts you somewhere at once (portals), with no fall damage from where you were. */
  teleport(x: number, y: number, z: number, yaw?: number) {
    this.horses?.dismount(false); // portals and the like: off the horse first
    this.boats?.dismount(false); // (and out of the boat)
    this.carts?.dismount(false);
    Object.assign(this.body, { x, y, z, vx: 0, vy: 0, vz: 0 });
    if (yaw !== undefined) { this.yaw = yaw; this.pitch = -0.1; }
    this.fallStart = null;
  }
  /** Dev builds only (window.__gc.game.goDimension(n)): jump straight to a world for testing. */
  goDimension(n: number) { if (import.meta.env.DEV) return this.portals.travelTo(n); }
  /** Dev builds only (window.__gc.game.findStructure('pyramid')): the nearest generated structure of a kind. */
  findStructure(kind: StructureKind) { if (import.meta.env.DEV) return findStructure(this.world.gen, this.world.seed, kind, Math.floor(this.body.x), Math.floor(this.body.z)); }
  /** Dev builds only (window.__gc.game.findCastle()): the nearest castle (castles.go('gate'|'town'|'hall'|'roof'|'sky') jumps there). */
  findCastle() { if (import.meta.env.DEV) return this.castles.find(); }
  get peaceful() { return this.save.info.difficulty === 'peaceful'; }

  applySettings() {
    const s = this.settings;
    meshSettings.fancyLeaves = s.fancy;
    prefs.sensitivity = s.sensitivity; prefs.invertY = s.invertY; prefs.autoJump = s.autoJump; prefs.controlSize = s.controlSize;
    this.renderer.scale = s.scale;
    this.renderer.setEffects(s.effects);
    this.renderer.setWind(s.fancy);
    this.weather.on = s.weather !== false; this.weather.quality(s.fancy);
    this.renderer.camera.fov = s.fov;
    this.renderer.setFog(s.renderDist * CS);
    // block detail: rebuilds the atlas only when it changes (render.ts re-uploads it); auto-smooth may have dropped it
    setAtlasRes(texHigh(s) && !(this.texDrop && s.texDetail !== 'high'));
    this.resize();
    // leaves look changed: remesh everything
    for (const k of this.world.chunks.keys()) this.world.remesh.add(k);
  }
  resize() { this.renderer.resize(innerWidth, innerHeight); }

  private findSpawn() {
    for (let r = 0; r < 200; r += 3) {
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const x = Math.round(Math.cos(a) * r), z = Math.round(Math.sin(a) * r);
        this.world.load(Math.floor(x / CS), Math.floor(z / CS));
        const y = this.world.surface(x, z);
        const id = this.world.get(x, y, z);
        if (y > SEA && (isGrassy(id) || id === B.sand || id === B.red_sand || id === B.dirt)) {
          this.body.x = x + 0.5; this.body.z = z + 0.5; this.body.y = y + 1;
          return;
        }
      }
    }
    this.body.y = this.world.surface(0, 0) + 1;
  }
  /** Fills an empty hotbar with building blocks (new creative worlds, guests, switching to creative). */
  giveCreativeStarter() {
    if (this.inv.slots.slice(0, 9).some(x => x)) return;
    const start = [B.grass, B.oak_planks, B.cobble, B.glass, B.torch, B.bricks, B.oak_log, B.lamp, B.wool_red];
    start.forEach((id, i) => { this.inv.slots[i] = { id, n: 64 }; });
  }

  start() {
    this.running = true;
    this.input.enabled = true;
    this.last = performance.now();
    const loop = (t: number) => {
      if (!this.running) return;
      requestAnimationFrame(loop);
      const dt = Math.min(0.1, (t - this.last) / 1000);
      this.last = t;
      this.frame(dt);
    };
    requestAnimationFrame(loop);
  }
  stop() {
    this.running = false;
    this.input.enabled = false;
    this.input.exitLock();
    this.weather.stop();
  }

  // ---------------------------------------------------------------- per frame
  private frame(dt: number) {
    // going through a portal: the old world is being saved and the new one loaded
    if (this.portals.busy) { this.net?.tick(dt); this.renderer.render(dt); return; }
    const menu = this.ui.menuOpen();
    this.input.enabled = !menu && this.alive;
    this.input.pollPad(dt);
    this.stream(menu ? 12 : 6);
    const ready = this.world.isLoaded(Math.floor(this.body.x), Math.floor(this.body.z)) && this.loadedOnce;
    if (!menu && ready) this.handleActions(dt);
    if (ready) {
      // the world keeps going while menus are open (furnaces smelt, night comes)
      this.time = (this.time + dt / DAY_LEN) % 1;
      if (this.time < dt / DAY_LEN) this.day++;
      this.world.tick(dt, Math.random);
      if (!menu || this.net) this.updatePlayer(menu ? 0 : dt, menu);
      this.portals.tick(dt);
      const daylight = this.dayLevel();
      const cap = this.peaceful || this.dim ? 0 : this.save.info.difficulty === 'easy' ? 3 : 6;
      const me = { id: 'me', x: this.body.x, y: this.body.y, z: this.body.z, heldId: this.inv.held?.id ?? 0, alive: this.alive && !this.creative };
      this.villagers.tick(dt);
      this.witches.tick(dt);
      abyssNotice(this, dt); // "You found The Abyss!" (world/abyss.ts)
      this.castles.tick(dt); // castle raiders and town folk
      const targets = [me, ...this.netTargets(), ...this.villagers.targets(daylight), ...this.pets.targets()];
      this.ents.update(dt, targets, daylight, this.net?.isGuest ? 0 : cap, (d, m, who) => this.pets.attacked(m, who, d) || (who === 'me' ? this.hurtBy(d, m) : who.startsWith('vil:') ? this.villagers.scare(who) : this.net?.hurtOther(who, d, m)), o => this.pickup(o));
      this.farming.tick(dt);
      if (this.arrows.dim !== this.dim) { this.arrows.clear(); this.arrows.dim = this.dim; }
      this.arrows.update(dt, me, daylight, (m, d, a) => this.arrowHit(m, d, a), () => sfx.thunk(), () => this.pickupArrow());
      this.horses.tick(dt);
      this.pets.tick(dt);
      this.sea.tick(dt); // sea creatures (sea.ts)
      this.boats.tick(dt); // boats (boats.ts)
      this.fishing.tick(dt); // the fishing rod's float and line (fishing.ts)
      this.carts.tick(dt);
    }
    this.net?.tick(dt);
    this.updateOthers(dt);
    this.updateCamera(dt);
    const cp = this.renderer.camera.position;
    const under = isWaterish(this.world.get(Math.floor(cp.x), Math.floor(cp.y), Math.floor(cp.z)));
    if (this.dim) this.renderer.setRealmSky(realmSky(this.dim, performance.now() / 1000));
    else this.renderer.setTime(this.time, under);
    // the overworld's weather keeps going while you're in a realm, but only shows at home
    this.weather.frame(dt, under, !this.net?.isGuest, this.renderer.camera.position, this.dim !== 0);
    this.renderer.render(dt);
    this.input.endFrame();
    this.measure(dt);
    this.saveT += dt;
    if (this.saveT > 45 && !this.net?.isGuest) { this.saveT = 0; void this.persist(); }
  }

  private measure(dt: number) {
    this.fpsT += dt; this.fpsN++;
    if (this.fpsT >= 1) {
      this.fps = Math.round(this.fpsN / this.fpsT);
      this.fpsT = 0; this.fpsN = 0;
      if (this.settings.autoScale && this.loadedOnce && !this.ui.menuOpen()) {
        // slow tablet? draw fewer pixels; fast again? draw more
        if (this.fps < 26) { this.lowFor++; this.highFor = 0; } else if (this.fps > 50) { this.highFor++; this.lowFor = 0; } else { this.lowFor = 0; this.highFor = 0; }
        const r = this.renderer;
        // shadows and glow go first (until the world is opened again), then pixels
        if (this.lowFor >= 3 && r.effects) { r.setEffects(false); this.lowFor = 0; }
        else if (this.lowFor >= 3 && r.scale > 0.5) { r.scale = Math.max(0.5, r.scale - 0.1); this.resize(); this.lowFor = 0; }
        // still slow at the lowest sharpness: the lighter 16 px block textures (unless High was picked by hand)
        else if (this.lowFor >= 5 && atlasStats().res > 16 && this.settings.texDetail !== 'high') { this.texDrop = true; setAtlasRes(false); this.lowFor = 0; }
        if (this.highFor >= 6 && r.scale < this.settings.scale) { r.scale = Math.min(this.settings.scale, r.scale + 0.1); this.resize(); this.highFor = 0; }
      }
      this.ui.hud();
      // furnaces glow while they burn, even when nobody is looking at them
      for (const [k, e] of this.world.entities) if (e.kind === 'furnace') this.furnaceLook(k, e);
    }
    if (!this.loadedOnce && this.fpsN % 10 === 0) this.ui.hud();
  }

  // ---------------------------------------------------------------- chunk streaming
  private stream(budgetMs: number) {
    const w = this.world, rd = this.settings.renderDist;
    const pcx = Math.floor(this.body.x / CS), pcz = Math.floor(this.body.z / CS);
    const t0 = performance.now();
    // changed chunks first (what you just built), nearest first
    if (w.remesh.size) {
      const list = [...w.remesh].map(k => { const [x, z] = k.split(',').map(Number); return { k, x, z, d: Math.hypot(x - pcx, z - pcz) }; }).sort((a, b) => a.d - b.d);
      for (const c of list) {
        if (performance.now() - t0 > budgetMs && c.d > 1.5) break;
        w.remesh.delete(c.k);
        const ch = w.chunks.get(c.k);
        if (!ch || !ch.meshed) continue;
        this.renderer.setChunk(c.k, c.x, c.z, meshChunk(w, c.x, c.z));
      }
    }
    // load then mesh, in rings out from the player
    const want: { x: number; z: number; d: number }[] = [];
    for (let dz = -rd - 1; dz <= rd + 1; dz++) for (let dx = -rd - 1; dx <= rd + 1; dx++) {
      const d = Math.hypot(dx, dz);
      if (d <= rd + 1.5) want.push({ x: pcx + dx, z: pcz + dz, d });
    }
    want.sort((a, b) => a.d - b.d);
    let did = 0;
    for (const c of want) {
      if (performance.now() - t0 > budgetMs && did > 0) break;
      const key = ck(c.x, c.z);
      if (!w.chunks.has(key)) { w.load(c.x, c.z); did++; continue; }
      const ch = w.chunks.get(key)!;
      if (ch.meshed || c.d > rd + 0.5) continue;
      // need the neighbours for edges and light
      let ok = true;
      for (let dz = -1; dz <= 1 && ok; dz++) for (let dx = -1; dx <= 1; dx++) if (!w.chunks.has(ck(c.x + dx, c.z + dz))) { ok = false; break; }
      if (!ok) continue;
      this.renderer.setChunk(key, c.x, c.z, meshChunk(w, c.x, c.z));
      ch.meshed = true;
      did++;
    }
    if (!this.loadedOnce) {
      const near = want.filter(c => c.d <= Math.min(2, rd));
      if (near.every(c => w.chunks.get(ck(c.x, c.z))?.meshed)) { this.loadedOnce = true; this.ui.hud(); }
    }
    // forget far chunks (your changes stay saved in world.edits)
    if (Math.random() < 0.05) for (const [key, ch] of w.chunks) {
      if (Math.hypot(ch.cx - pcx, ch.cz - pcz) > rd + 4) { this.renderer.dropChunk(key); w.unload(key); }
    }
  }
  loadProgress() {
    const rd = Math.min(2, this.settings.renderDist), pcx = Math.floor(this.body.x / CS), pcz = Math.floor(this.body.z / CS);
    let n = 0, m = 0;
    for (let dz = -rd; dz <= rd; dz++) for (let dx = -rd; dx <= rd; dx++) { if (Math.hypot(dx, dz) > rd) continue; n++; if (this.world.chunks.get(ck(pcx + dx, pcz + dz))?.meshed) m++; }
    return n ? m / n : 1;
  }

  // ---------------------------------------------------------------- player movement
  private updatePlayer(dt: number, menu: boolean) {
    if (!this.alive) return;
    const b = this.body, inp = this.input, w = this.world;
    if (!menu) {
      this.yaw -= inp.look.dx;
      this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - inp.look.dy));
    }
    // on horseback (horses.ts): the horse moves and carries you; potion timers, air, hunger and healing go on (hunger slower)
    if (this.horses.riding) {
      if (this.seat) this.standUp();
      if (this.boosts.tick(dt)) this.ui.hud();
      this.horses.ride(dt, menu); this.fallStart = null; this.vitals(dt, 0.6); return;
    }
    // in a boat (boats.ts): the same, rowing
    if (this.boats.riding) {
      if (this.seat) this.standUp();
      if (this.boosts.tick(dt)) this.ui.hud();
      this.boats.ride(dt, menu); this.fallStart = null; this.vitals(dt, 0.6); return;
    }
    // in a cart (carts.ts): the track carries you; the controls drive an engine or push a cart
    if (this.carts.riding) {
      if (this.seat) this.standUp();
      if (this.boosts.tick(dt)) this.ui.hud();
      this.carts.ride(dt, menu); this.fallStart = null; this.vitals(dt, 0.6); return;
    }
    // sitting on a chair or couch: stay put until you jump or move (or it's gone)
    const seat = this.seat;
    if (seat) {
      const sid = w.get(seat[0], seat[1], seat[2]);
      if (!SEAT_Y[sid] || this.flying || (!menu && (inp.jump || inp.jumpPressed || Math.hypot(inp.move.x, inp.move.z) > 0.3))) this.standUp();
      else { b.vx = 0; b.vy = 0; b.vz = 0; b.onGround = true; this.fallStart = null; }
    }
    const sitting = this.seat !== null;
    const headId = w.get(Math.floor(b.x), Math.floor(b.y + 1.55), Math.floor(b.z));
    const feetId = w.get(Math.floor(b.x), Math.floor(b.y + 0.2), Math.floor(b.z));
    const inWater = isWaterish(feetId) || isWaterish(headId);
    const sneak = inp.sneak && !this.flying;
    if (this.boosts.tick(dt)) this.ui.hud(); // potion timers (the HUD shows each one's seconds)
    let speed = this.flying ? (inp.sprint ? 20 : 10.5) : sneak ? 1.4 : inp.sprint && this.hunger > 6 ? 5.8 : 4.3;
    if (!this.flying) speed *= this.boosts.speedMul(); // Speedy Feet / a sugar rush
    if (inWater && !this.flying) speed *= 0.55 * this.sea.swimBoost(); // a Bubblefin beside you: much faster (sea.ts)
    if (slowsYou(feetId) && !this.flying) speed *= 0.6; // berry bushes (farming.ts)
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let mx = (fx * inp.move.z + rx * inp.move.x), mz = (fz * inp.move.z + rz * inp.move.x);
    const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    if (sitting) { mx = 0; mz = 0; }
    const tvx = mx * speed, tvz = mz * speed;
    const accel = this.flying ? 6 : b.onGround ? 14 : inWater ? 6 : 3.2;
    b.vx += (tvx - b.vx) * Math.min(1, dt * accel);
    b.vz += (tvz - b.vz) * Math.min(1, dt * accel);
    if (this.flying) {
      const up = (inp.jump || inp.flyUp ? 1 : 0) - (inp.sneak || inp.flyDown ? 1 : 0);
      b.vy += (up * 9 - b.vy) * Math.min(1, dt * 8);
    } else if (inWater) {
      // kids float: you drift up to the surface on your own; sneak (or ⬇) dives
      const headUnder = isWaterish(headId);
      const want = inp.jump ? 3.2 : sneak ? -2.6 : headUnder ? 1.8 : -0.4;
      b.vy += (want - b.vy) * Math.min(1, dt * (b.vy > want ? 6 : 3));
      // swimming into a bank climbs it, and hops out at the top
      if (ml > 0.3 && !sneak && b.vy < 6) {
        const ax = Math.floor(b.x + mx / ml * 0.6), az = Math.floor(b.z + mz / ml * 0.6);
        const fy = Math.floor(b.y + 0.05);
        const solidAt = (x: number, y: number, z: number) => isSolid[w.get(x, y, z)];
        const roof = solidAt(Math.floor(b.x), fy + 2, Math.floor(b.z));
        if (!roof && (solidAt(ax, fy, az) || solidAt(ax, fy + 1, az))) {
          let climbed = false;
          for (let k = 0; k <= 1; k++) {
            if (solidAt(ax, fy + k, az) && !solidAt(ax, fy + k + 1, az) && !solidAt(ax, fy + k + 2, az)) { b.vy = k === 0 ? 6.5 : 9; climbed = true; break; }
          }
          if (!climbed) b.vy = Math.max(b.vy, 3);
        }
      }
    } else if (!sitting) {
      b.vy -= 28 * dt;
      b.vy = Math.max(b.vy, -55);
      if ((inp.jump || inp.jumpPressed) && b.onGround) { b.vy = this.boosts.has('jump') ? SPRING_JUMP : 8.6; this.exhaust(0.05); }
      if (this.boosts.has('feather') && b.vy < -FEATHER_FALL) b.vy = -FEATHER_FALL; // Feather Fall: float down slowly
      // auto-jump: walking into a one-block step hops up it
      if (prefs.autoJump && b.onGround && ml > 0.3 && !sneak) {
        const ax = b.x + mx / Math.max(ml, 1e-3) * 0.55, az = b.z + mz / Math.max(ml, 1e-3) * 0.55;
        const fy = Math.floor(b.y + 0.05);
        if (isSolid[w.get(Math.floor(ax), fy, Math.floor(az))] && !isSolid[w.get(Math.floor(ax), fy + 1, Math.floor(az))] && !isSolid[w.get(Math.floor(ax), fy + 2, Math.floor(az))]
          && !isSolid[w.get(Math.floor(b.x), fy + 2, Math.floor(b.z))]) {
          const bid = w.get(Math.floor(ax), fy, Math.floor(az));
          if (block(bid).shape !== 'slab' && bid !== B.fence && !this.lowStepAhead(bid, Math.floor(ax), fy, Math.floor(az), mx, mz)) b.vy = 8.6;
        }
      }
    }
    // ladders: jump or forward climbs, sneak holds on, otherwise you slide down slowly
    const ladder = !this.flying && !inWater && this.onLadder();
    if (ladder) {
      if (inp.jump || inp.move.z > 0.3) b.vy = 3.4;
      else if (sneak) b.vy = 0;
      else b.vy = Math.max(b.vy, -2.4);
    }
    // sneaking stops you walking off edges
    if (sneak && b.onGround) {
      if (!hasFloor(w, b, b.x + b.vx * dt, b.z)) b.vx = 0;
      if (!hasFloor(w, b, b.x, b.z + b.vz * dt)) b.vz = 0;
    }
    const vyBefore = b.vy;
    const ox = b.x, oz = b.z;
    if (sitting) { b.vx = 0; b.vy = 0; b.vz = 0; }
    else {
      if (stuck(w, b)) b.y += 0.05; // pushed out of a block (sand fell on you)
      move(w, b, dt, 0.55);
    }
    if (b.onGround && this.flying && !this.creative) this.flying = false;
    if (b.onGround && this.flying && inp.sneak) this.flying = false;
    // bounce blocks
    const below = w.get(Math.floor(b.x), Math.floor(b.y - 0.05), Math.floor(b.z));
    if (b.onGround && below === B.bounce && vyBefore < -4 && !sneak) { b.vy = -vyBefore * 0.85; b.onGround = false; this.fallStart = null; sfx.pop(); }
    // footsteps
    const moved = Math.hypot(b.x - ox, b.z - oz);
    if (b.onGround) {
      this.stepDist += moved;
      if (this.stepDist > 1.8) { this.stepDist = 0; if (below) sfx.step(matOf(below)); }
      this.exhaust(moved * (inp.sprint ? 0.1 : 0.025));
    }
    // falling
    if (!b.onGround && !inWater && !this.flying) { if (this.fallStart === null || b.y > this.fallStart) this.fallStart = Math.max(this.fallStart ?? b.y, b.y); }
    else {
      if (this.fallStart !== null && b.onGround && !inWater) {
        const fall = this.fallStart - b.y;
        if (this.boosts.has('feather')) { /* Feather Fall: no fall damage */ }
        else if (fall > 3.5 && below !== B.bounce && below !== B.hay) this.damage(Math.floor(fall - 3), 'fall');
        else if (fall > 3.5 && below === B.hay) this.damage(Math.floor((fall - 3) * 0.2), 'fall');
      }
      this.fallStart = null;
    }
    if (inWater && !this.flying) this.fallStart = null;
    if (ladder) this.fallStart = null;
    this.vitals(dt);
  }
  /** Air, cactus, hunger and healing; `drain` below 1 makes you hungry more slowly (riding). */
  private vitals(dt: number, drain = 1) {
    const b = this.body, w = this.world;
    const headId = w.get(Math.floor(b.x), Math.floor(b.y + 1.55), Math.floor(b.z));
    if (this.creative) { this.health = 20; this.hunger = 20; this.air = 10; return; }
    // air
    if (isWaterish(headId) && !this.boosts.has('gills')) { // Fishgills: breathe under water
      this.air -= dt;
      if (this.air < 0) { this.drownCd -= dt; if (this.drownCd <= 0) { this.drownCd = 1; this.damage(2, 'drown'); } }
    } else this.air = Math.min(10, this.air + dt * 4);
    // cactus
    this.cactusCd -= dt;
    if (this.cactusCd <= 0) {
      for (const [dx, dz] of [[0.35, 0], [-0.35, 0], [0, 0.35], [0, -0.35], [0, 0]]) {
        if (w.get(Math.floor(b.x + dx), Math.floor(b.y + 0.5), Math.floor(b.z + dz)) === B.cactus || w.get(Math.floor(b.x + dx), Math.floor(b.y - 0.1), Math.floor(b.z + dz)) === B.cactus) { this.damage(1, 'cactus'); this.cactusCd = 0.6; break; }
      }
    }
    // hunger and healing
    if (this.peaceful) {
      this.hunger = 20;
      this.regen += dt;
      if (this.regen > 1 && this.health < 20) { this.health++; this.regen = 0; this.ui.hud(); }
    } else {
      this.exhaust(dt * 0.025 * drain); // a slow tummy rumble: about 1 🍗 every 2½ minutes
      this.regen += dt;
      if (this.hunger >= 16 && this.health < 20 && this.regen > 3) { this.health++; this.regen = 0; this.exhaust(3); this.ui.hud(); }
      if (this.hunger <= 0) {
        this.starve += dt;
        const floor = this.save.info.difficulty === 'easy' ? 10 : 2;
        if (this.starve > 4) { this.starve = 0; if (this.health > floor) this.damage(1, 'hunger'); }
      }
    }
    this.hurtCd -= dt;
    if (b.y < -20) { if (this.boosts.has('star')) this.backToSafety(); else this.damage(100, 'void'); }
  }

  private sayT = 0;
  /** A toast that won't repeat every tap. */
  private say(t: string) { const now = performance.now(); if (now - this.sayT > 2500) { this.sayT = now; this.ui.toast(t); } }

  exhaust(x: number) {
    if (this.creative || this.peaceful) return;
    this.exhaustion += x;
    if (this.exhaustion >= 4) { this.exhaustion = 0; this.hunger = Math.max(0, this.hunger - 1); this.ui.hud(); }
  }

  damage(n: number, why: string) {
    if (this.creative || !this.alive || n <= 0) return;
    if (why === 'mob') {
      const armor = this.inv.armorPoints();
      n = Math.max(1, Math.round(n * (1 - Math.min(20, armor) * 0.04)));
      this.inv.damageArmor();
    }
    // potion boosts: Starshine stops it all, Toughskin halves it, Hearty's golden hearts go first
    const gold = this.boosts.gold;
    n = this.boosts.soften(n);
    if (n <= 0) {
      if (this.boosts.gold !== gold) { sfx.hurt(); this.ui.flash('rgba(255,210,60,0.35)'); this.ui.hud(); }
      else if (this.boosts.has('star') && why !== 'hunger') sfx.ting();
      return;
    }
    this.health = Math.max(0, this.health - n);
    sfx.hurt();
    this.ui.flash('rgba(255,40,40,0.35)');
    this.ui.hud();
    if (this.health <= 0) this.die();
  }
  hurtFrom(dmg: number, m: Mob) { this.hurtBy(dmg, m); }
  private hurtBy(dmg: number, m: Mob) {
    if (this.creative || this.hurtCd > 0) return;
    if (this.boosts.has('star')) { this.hurtCd = 0.4; sfx.ting(); return; } // Starshine: nothing gets through, not even a push
    this.hurtCd = 0.4;
    let d = this.save.info.difficulty === 'easy' ? Math.ceil(dmg / 2) : dmg;
    const dx = this.body.x - m.body.x, dz = this.body.z - m.body.z, l = Math.hypot(dx, dz) || 1;
    // a shield in your hand catches blows from in front (within about 100 degrees of where you look):
    // a quarter of the damage (the fraction rounds up or down at random, so it averages 25%)
    const blocked = this.inv.held?.id === I.shield && this.alive && (-Math.sin(this.yaw) * -dx + -Math.cos(this.yaw) * -dz) / l > Math.cos((50 * Math.PI) / 180);
    if (blocked) {
      const q = d * 0.25;
      d = Math.floor(q) + (Math.random() < q - Math.floor(q) ? 1 : 0);
      sfx.block(); this.ui.shake(); this.input.haptic('medium');
      this.inv.useHeld(1);
      this.shieldHit = 1;
    }
    this.damage(d, 'mob');
    // knock back (only a nudge through a shield)
    const kb = blocked ? 2.5 : 6;
    this.body.vx += dx / l * kb; this.body.vz += dz / l * kb; this.body.vy = blocked ? 2.5 : 5;
  }
  private die() {
    this.horses.dismount(false);
    this.boats.dismount(false);
    this.carts.dismount(false);
    this.alive = false;
    this.boosts.clear(); // potions wear off when you faint
    this.mining = null;
    this.renderer.hideTarget();
    if (!this.save.info.keepInventory) {
      for (let i = 0; i < 36; i++) { const s = this.inv.slots[i]; if (s) this.ents.drop(s.id, s.n, this.body.x, this.body.y + 1, this.body.z, s.d); this.inv.slots[i] = null; }
      for (let i = 0; i < 4; i++) { const s = this.inv.armor[i]; if (s) this.ents.drop(s.id, s.n, this.body.x, this.body.y + 1, this.body.z, s.d); this.inv.armor[i] = null; }
      this.inv.changed();
    }
    this.input.release();
    this.input.exitLock();
    this.ui.death();
  }
  respawn() {
    this.alive = true;
    this.health = 20; this.hunger = 20; this.air = 10; this.fallStart = null;
    this.body.vx = this.body.vy = this.body.vz = 0;
    const realmSpot = this.dim ? this.save.realmSpots?.[this.dim] : undefined;
    if (realmSpot) this.teleport(realmSpot[0] + 0.5, realmSpot[1], realmSpot[2] + 0.5); // in a realm: back at its portal
    else if (this.spawn) {
      const [x, y, z] = this.spawn;
      this.body.x = x + 0.5; this.body.z = z + 0.5; this.body.y = y + 0.6;
    } else this.findSpawn();
    this.ui.hud();
  }

  /** Starshine and a fall into the void (in a realm): you're lifted back to your spawn instead of fainting. */
  private backToSafety() {
    const realmSpot = this.dim ? this.save.realmSpots?.[this.dim] : undefined;
    if (realmSpot) this.teleport(realmSpot[0] + 0.5, realmSpot[1], realmSpot[2] + 0.5);
    else if (this.spawn) this.teleport(this.spawn[0] + 0.5, this.spawn[1] + 0.6, this.spawn[2] + 0.5);
    else this.findSpawn();
    this.body.vy = 0; this.fallStart = null;
    sfx.sparkle(); this.ui.toast('✨ Starshine caught you!');
  }

  // ---------------------------------------------------------------- camera and the held item
  private updateCamera(dt: number) {
    const cam = this.renderer.camera, b = this.body;
    const eye = this.seat ? 1.05 : this.input.sneak && !this.flying ? 1.45 : 1.62;
    const sp = Math.hypot(b.vx, b.vz);
    const view = this.alive ? this.view : 0;
    const bob = view === 0 && b.onGround && sp > 0.5 && !this.seat ? Math.sin(performance.now() / 110) * 0.035 * Math.min(1, sp / 4) : 0;
    this.eyeP.set(b.x, b.y + eye, b.z);
    cam.rotation.order = 'YXZ';
    // riding a cart (carts.ts): the camera rides with it, upside down too
    if (this.carts.camera(dt, view)) { /* placed */ }
    else if (view === 0) {
      cam.position.set(b.x, b.y + eye + bob, b.z);
      cam.rotation.set(this.pitch, this.yaw, 0);
    } else {
      // where you look (f) and your right (r)
      const cp = Math.cos(this.pitch), fx = -Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp;
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      // over the shoulder: 3.5 back and a little right and up; front view: 3 out in front of your face
      const [dx, dy, dz] = view === 1 ? [-fx * 3.5 + rx * 0.7, -fy * 3.5 + 0.3, -fz * 3.5 + rz * 0.7] : [fx * 3, fy * 3, fz * 3];
      const len = Math.hypot(dx, dy, dz), ux = dx / len, uy = dy / len, uz = dz / len;
      // pushed in by walls at once, eased back out when they're gone
      const free = this.camRoom(ux, uy, uz, len);
      this.camDist = Math.min(free, this.camDist + dt * 8);
      cam.position.set(this.eyeP.x + ux * this.camDist, this.eyeP.y + uy * this.camDist, this.eyeP.z + uz * this.camDist);
      if (view === 1) cam.rotation.set(this.pitch, this.yaw, 0);
      else cam.lookAt(this.eyeP);
    }
    cam.updateMatrixWorld();
    this.updateSelf(dt, view);
    // held item
    const held = this.inv.held, id = held ? held.id : 0;
    // the bow shows its pulled-back frames while drawn
    const pull = id === I.bow && this.bowDraw > 0 ? 1 + Math.min(2, Math.floor(Math.min(1, this.bowDraw / BOW_FULL) * 3)) : 0;
    const key = id * 4 + pull;
    if (key !== this.handKey) {
      this.handKey = key;
      for (const c of [...this.renderer.hand.children]) this.renderer.hand.remove(c);
      for (const m of this.handMats) m.dispose();
      this.handMats = [];
      if (!key) {
        // an empty hand shows your arm, so punching looks like punching
        // (a sleeve and a hand, shaded like the world; the hand pass clears depth, so it can depth-test itself)
        const arm = firstPersonArm(parseInt((COLORS[this.settings.color] ?? COLORS[1]).slice(1), 16));
        arm.position.set(0.02, 0.08, -0.05);
        arm.rotation.set(0.55, -0.3, 0.1);
        arm.renderOrder = 999;
        this.renderer.hand.add(arm);
        this.handMats = [arm.material as THREE.Material];
      } else if (pull) {
        let tex = this.bowTex.get(pull);
        if (!tex) {
          tex = new THREE.CanvasTexture(spriteCanvas(`bow_pull_${pull}`));
          tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false;
          this.bowTex.set(pull, tex);
        }
        const m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true });
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), m);
        mesh.renderOrder = 999;
        mesh.scale.setScalar(0.5);
        this.renderer.hand.add(mesh);
        this.handMats = [m];
      } else {
        const { mesh, mats } = itemMesh(id, this.renderer.tex);
        // drawn last (after water and glass), on top of everything
        for (const m of mats) { m.depthTest = false; m.depthWrite = false; m.transparent = true; }
        mesh.renderOrder = 999;
        if (isBlockItem(id) && block(id).shape !== 'cross' && block(id).shape !== 'torch') { mesh.scale.setScalar(0.22); mesh.rotation.set(0, 0.7, 0); }
        else if (id === I.shield) { mesh.scale.setScalar(0.72); mesh.rotation.set(0, -0.25, 0); }
        else { mesh.scale.setScalar(0.62); mesh.rotation.set(0, -0.5, 0.2); }
        this.renderer.hand.add(mesh);
        this.handMats = mats;
      }
    }
    this.swing = Math.max(0, this.swing - dt * 3.4);
    // a chop: up and back, then down and forward
    const ph = this.swing > 0 ? 1 - this.swing : 0;
    const s = Math.sin(ph * Math.PI), back = Math.sin(ph * Math.PI * 2) * (ph < 0.5 ? 1 : 0.3);
    // keep the hand on screen when the screen is tall and narrow
    const cam3 = this.renderer.camera as THREE.PerspectiveCamera;
    const hx = Math.min(0.36, 0.6 * Math.tan((cam3.fov * Math.PI) / 360) * cam3.aspect * 0.72);
    const hy = cam3.aspect < 1 ? -0.2 : -0.3;
    this.renderer.hand.scale.setScalar(cam3.aspect < 1 ? Math.max(0.55, cam3.aspect) : 1);
    this.shieldHit = Math.max(0, this.shieldHit - dt * 5);
    if (pull) {
      // drawing the bow: brought to the middle, upright with the arrow pointing ahead, pulled back as it charges
      const p = Math.min(1, this.bowDraw / BOW_FULL), shiver = p >= 1 ? Math.sin(performance.now() / 30) * 0.004 : 0;
      this.renderer.hand.position.set(hx * 0.35 + shiver, hy + 0.17, -0.62 + p * 0.06);
      this.renderer.hand.rotation.set(-0.35, 0.2, -Math.PI / 4);
    } else if (id === I.shield && this.swing <= 0) {
      // the shield is held up a little, in front of you, and jolts back when it catches a blow
      const jolt = this.shieldHit;
      this.renderer.hand.position.set(hx * 0.7, hy + 0.1 + bob * 0.5, -0.55 + jolt * 0.1);
      this.renderer.hand.rotation.set(jolt * 0.25, 0.1, 0);
    } else if (this.eating > 0) {
      // bring the food up to your mouth and munch
      const k = Math.min(1, this.eating / 0.25), munch = Math.sin(this.eating * 24) * 0.025;
      this.renderer.hand.position.set(hx * (1 - 0.7 * k), hy + 0.12 * k + munch, -0.6 + 0.12 * k);
      this.renderer.hand.rotation.set(0.25 * k, 0.4 * k, 0);
    } else {
      this.renderer.hand.position.set(hx - s * 0.16, hy + back * 0.06 - s * 0.1 + bob * 0.5, -0.6 - s * 0.18);
      this.renderer.hand.rotation.set(back * 0.35 - s * 1.1, s * 0.25, s * 0.35);
    }
    if (this.handMats.length) {
      const [sky, bl] = lightAt(this.world, b.x, b.y + 1.2, b.z);
      const dl = this.dayLevel();
      const br = Math.max(this.dim === 2 ? 0.4 : 0.2, Math.max(sky * (0.2 + 0.8 * dl), bl));
      // Starshine: your hand shimmers gold
      const star = this.boosts.has('star') ? 0.3 + Math.sin(performance.now() / 120) * 0.18 : 0;
      for (const m of this.handMats) (m as THREE.MeshBasicMaterial).color.setRGB(br + star, br + star * 0.85, br + star * 0.2);
    }
    this.renderer.hand.visible = this.alive && view === 0;
  }

  /** The camera view: 0 first person, 1 over the shoulder, 2 front view (looking at you). Kept in settings. */
  get view() { return Math.max(0, Math.min(2, this.settings.view | 0)); }
  cycleView() {
    this.settings.view = (this.view + 1) % 3;
    void saveSettings(this.settings);
    this.camDist = 0.3; // start close and ease out
    this.ui.toast(['📷 First person', '📷 Over the shoulder', '📷 Front view'][this.view]);
    this.ui.hud();
  }
  /** How far the camera can go from your eyes along (ux, uy, uz), up to `max`, before a solid block (a ray through the grid). */
  camRoom(ux: number, uy: number, uz: number, max: number) {
    const w = this.world, o = this.eyeP;
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const sx = ux > 0 ? 1 : -1, sy = uy > 0 ? 1 : -1, sz = uz > 0 ? 1 : -1;
    const tdx = Math.abs(1 / ux), tdy = Math.abs(1 / uy), tdz = Math.abs(1 / uz);
    let tx = (ux > 0 ? x + 1 - o.x : o.x - x) * tdx, ty = (uy > 0 ? y + 1 - o.y : o.y - y) * tdy, tz = (uz > 0 ? z + 1 - o.z : o.z - z) * tdz;
    let t = 0, room = max;
    for (let i = 0; i < 24; i++) {
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; } else if (ty < tz) { y += sy; t = ty; ty += tdy; } else { z += sz; t = tz; tz += tdz; }
      if (t >= max) break;
      if (isSolid[w.get(x, y, z)]) { room = t; break; }
    }
    // stop just before the hit, and keep the camera's little box out of blocks beside the ray too
    let d = Math.max(0.15, room - 0.3);
    const p = this.camTmp, r = 0.18;
    for (; d > 0.2; d -= 0.2) {
      p.set(o.x + ux * d, o.y + uy * d, o.z + uz * d);
      let hit = false;
      for (let k = 0; k < 8 && !hit; k++) hit = !!isSolid[w.get(Math.floor(p.x + (k & 1 ? r : -r)), Math.floor(p.y + (k & 2 ? r : -r)), Math.floor(p.z + (k & 4 ? r : -r)))];
      if (!hit) break;
    }
    return Math.max(0.15, d);
  }
  /** Your body as friends see it: your wardrobe look (boy/girl, skin, hair, clothes, armour; avatar.ts). */
  private selfModel(): { group: THREE.Group; key: string } {
    const a = myAppearance(this);
    return { group: avatar(a), key: a.join(',') };
  }
  /** Draws and animates your own body in the third-person views (hidden in first person). */
  private updateSelf(dt: number, view: number) {
    const show = view !== 0 && this.alive;
    if (!show) { if (this.self) this.self.group.visible = false; return; }
    const b = this.body;
    if (!this.self) {
      const m = this.selfModel();
      this.renderer.scene.add(m.group);
      this.self = { ...m, held: -1, heldMats: [], walk: 0 };
    } else if ((this.fpsN & 3) === 0) {
      // new clothes, hair, colour or armour: re-dress the same model (what you hold stays in your hand)
      const a = myAppearance(this), key = a.join(',');
      if (key !== this.self.key) { restyle(this.self.group, a); this.self.key = key; }
    }
    const me = this.self, g = me.group;
    // squeezed right up against you by a wall, the camera would be inside your body: hide it
    g.visible = this.camDist > 0.6;
    g.position.set(b.x, b.y - (this.input.sneak && !this.flying ? 0.12 : 0), b.z);
    g.rotation.y = this.yaw;
    const part = (n: string) => g.getObjectByName(n);
    const head = part('head'), armL = part('armL'), armR = part('armR'), legL = part('legL'), legR = part('legR');
    if (head) { head.rotation.x = Math.max(-1.1, Math.min(1.1, this.pitch)); head.visible = this.camDist > 0.9; }
    // on horseback (horses.ts): sat astride, facing where the horse goes, legs either side, a hand on the reins
    const riding = this.horses.seatSelf(g) || this.boats.seatSelf(g) || this.carts.seatSelf(g); // (or sat in a boat: boats.ts, or a cart: carts.ts)
    // walking swings arms and legs (by distance, so running swings faster)
    const sp = riding ? 0 : Math.hypot(b.vx, b.vz);
    me.walk += dt * Math.min(sp, 8) * 2.2;
    const sw = this.flying ? 0 : Math.sin(me.walk) * Math.min(1, sp / 3) * 0.75;
    if (!riding) {
      if (legL) legL.rotation.x = sw;
      if (legR) legR.rotation.x = -sw;
    }
    if (armL) armL.rotation.x = riding ? -0.5 : -sw;
    // the right arm holds the item a little forward and swings it when mining or hitting
    const id = this.inv.held?.id ?? 0;
    const ph = this.swing > 0 ? 1 - this.swing : 0, s = Math.sin(ph * Math.PI);
    let ax = (id ? 0.3 : 0) + sw * (id ? 0.4 : 1) + s * (1.4 + this.pitch * 0.6);
    if (this.eating > 0) ax = 1.5 + Math.sin(this.eating * 24) * 0.1;
    if (id === I.bow && this.bowDraw > 0) { ax = 1.45 + this.pitch; if (armL) armL.rotation.x = 1.45 + this.pitch; }
    if (armR) { armR.rotation.x = ax; armR.rotation.z = s * 0.25; }
    // the held item, in the right hand
    if (id !== me.held && armR) {
      me.held = id;
      for (const c of [...armR.children]) armR.remove(c);
      for (const m of me.heldMats) m.dispose();
      me.heldMats = [];
      if (id) {
        const { mesh, mats } = itemMesh(id, this.renderer.tex);
        const flat = !(isBlockItem(id) && ['cube', 'slab', 'cactus', 'bed', 'fence'].includes(block(id).shape));
        if (flat) { mesh.scale.setScalar(1.1); mesh.rotation.set(0, Math.PI / 2, 0); mesh.position.set(0, -0.5, -0.2); }
        else { mesh.scale.setScalar(0.24); mesh.position.set(0, -0.7, -0.12); }
        armR.add(mesh);
        me.heldMats = mats;
      }
    }
    // lit like friends' avatars: darker at night and in caves, bright by torches
    if ((this.fpsN & 3) === 0) {
      const [sky, bl] = lightAt(this.world, b.x, b.y + 1.2, b.z);
      const br = Math.max(this.dim === 2 ? 0.4 : 0.15, Math.max(sky * (0.2 + 0.8 * this.dayLevel()), bl));
      (g.userData.mat as THREE.MeshBasicMaterial | undefined)?.color.setScalar(br);
      for (const m of me.heldMats) (m as THREE.MeshBasicMaterial).color.setScalar(br);
    }
  }

  // ---------------------------------------------------------------- mining, building, using
  /** The ray from the eye through the crosshair (screen centre): every mine, hit, tap and click aims along it. */
  private rayFrom() {
    const cam = this.renderer.camera;
    const dir = new THREE.Vector3();
    cam.getWorldDirection(dir);
    const o = cam.position.clone();
    // over the shoulder: the ray still goes through the crosshair, but starts level with your head
    // (the point on it nearest your eyes), so nothing behind you is picked
    if (this.view === 1) { const t = this.camTmp.copy(this.eyeP).sub(o).dot(dir); if (t > 0) o.addScaledVector(dir, t); }
    return { o, d: dir };
  }
  get reach() { return this.creative ? 7 : 5; }
  private target(water = false): { hit: Hit | null; mob: Mob | null; cart?: Car } {
    const { o, d } = this.rayFrom();
    let hit = raycast(this.world, o.x, o.y, o.z, d.x, d.y, d.z, this.reach, water);
    let mr = this.ents.rayMob(o.x, o.y, o.z, d.x, d.y, d.z, Math.min(this.reach, 4));
    if (this.view === 1) {
      // third person: reach is measured from you, never farther than in first person
      const far = (t: number, max: number) => this.camTmp.copy(o).addScaledVector(d, t).distanceTo(this.eyeP) > max;
      if (hit && far(hit.dist, this.reach)) hit = null;
      if (mr && far(mr.dist, Math.min(this.reach, 4))) mr = null;
    }
    // carts (carts.ts) in front of everything else (against a block's real shape: the thin rail under a cart doesn't hide it)
    const cr = this.carts.ray(o, d, Math.min(this.reach, 4));
    if (cr && (!hit || cr.dist < (hit.bd ?? hit.dist)) && (!mr || cr.dist < mr.dist) && !(this.view === 1 && this.camTmp.copy(o).addScaledVector(d, cr.dist).distanceTo(this.eyeP) > 4)) return { hit: null, mob: null, cart: cr.car };
    if (mr && (!hit || mr.dist < hit.dist)) return { hit: null, mob: mr.mob };
    return { hit, mob: null };
  }

  private handleActions(dt: number) {
    const inp = this.input;
    for (const a of inp.actions.splice(0)) {
      if (a === 'inventory') { this.input.release(); this.input.exitLock(); this.ui.openInventory('bag'); }
      else if (a === 'escape' || a === 'pause') { this.input.release(); this.ui.openPause(); }
      else if (a === 'dismount') { this.horses.dismount(); this.boats.dismount(); this.carts.dismount(); }
      else if (a === 'fly' && this.creative && !this.horses.riding && !this.boats.riding && !this.carts.riding) { this.flying = !this.flying; this.body.vy = 0; this.ui.hud(); }
      else if (a === 'drop') this.dropHeld(false);
      else if (a === 'pick') this.pickBlock();
      else if (a === 'stats') this.stats.show = !this.stats.show;
      else if (a === 'talk' && this.net) { this.input.release(); this.input.exitLock(); this.ui.openEmotes(); }
      else if (a === 'view') this.cycleView();
    }
    if (!this.alive) return;
    if (inp.hotbarDelta) { this.inv.sel = ((this.inv.sel + inp.hotbarDelta) % 9 + 9) % 9; this.inv.changed(); }
    if (inp.hotbarPick >= 0) { this.inv.sel = inp.hotbarPick; this.inv.changed(); }
    this.mineCd -= dt; this.attackCd -= dt; this.useCd -= dt;
    if (this.view === 2) {
      // front view: you're looking at yourself, so no aiming, mining or placing (the HUD shows how to go back)
      inp.uses = 0; this.mining = null; this.eating = 0; this.bowDraw = 0;
      this.ui.setAim(false); this.ui.charge(0); this.renderer.hideTarget();
      return;
    }

    // outline the block the crosshair at the screen centre points at (holds and taps act there too).
    // Mining below still only happens while inp.mine is held.
    const look = this.target();
    // brighten the crosshair over something in reach (Hud.setAim only touches the DOM when it changes)
    this.ui.setAim(!!(look.hit || look.mob || look.cart));
    if (look.hit) this.renderer.showTarget(look.hit.x, look.hit.y, look.hit.z, this.mining && this.mining.x === look.hit.x && this.mining.y === look.hit.y && this.mining.z === look.hit.z ? Math.floor((this.mining.t / this.mining.need) * 5) : -1);
    else this.renderer.hideTarget();

    // holding food (touch: tap and hold; mouse: hold right button; controller: hold LT) eats it
    // a boost potion (boosts.ts) is drunk the same way: hold it
    const potion = isPotion(this.inv.held?.id);
    const food = this.inv.held ? itemDef(this.inv.held.id).food ?? (potion ? { hunger: 0 } : undefined) : undefined;
    const eatHold = !!food && (inp.useHeld || (inp.touch && inp.mine));
    if (eatHold) {
      if (this.creative && !potion) { this.say('No need to eat in Creative!'); this.eating = 0; }
      else if (!potion && this.hunger >= 20 && this.inv.held!.id !== I.golden_apple && !this.peaceful) { this.say('You\'re full! Eat when the 🍗 bar goes down.'); this.eating = 0; }
      else {
        this.eating += dt;
        this.crunchT -= dt;
        if (this.crunchT <= 0) { this.crunchT = potion ? 0.3 : 0.24; if (potion) sfx.sip(); else sfx.crunch(); }
        if (this.eating >= 1.1) { if (potion) this.drink(); else this.eat(); this.eating = 0.25; }
      }
    } else this.eating = 0;

    // the bow: hold to draw (touch: the hold that would mine; mouse: right button; controller: LT), let go to shoot
    const bow = this.inv.held?.id === I.bow;
    const drawHold = bow && (inp.useHeld || (inp.touch && inp.mine));
    if (drawHold) {
      if (!this.creative && this.inv.count([I.arrow]) <= 0) { this.say('You need arrows! Make them from cobblestone, a stick and a feather.'); this.bowDraw = 0; }
      else this.bowDraw += dt;
    } else if (this.bowDraw > 0) {
      if (bow && this.bowDraw >= 0.15) this.shoot();
      this.bowDraw = 0;
    }
    this.ui.charge(bow && this.bowDraw > 0 ? Math.min(1, this.bowDraw / BOW_FULL) : 0);

    // taps / right clicks
    let uses = inp.uses; inp.uses = 0;
    if (inp.useHeld && this.useCd <= 0 && !uses && !food && !bow) uses = 1;
    for (; uses > 0; uses--) {
      const tool = !this.inv.held || !!itemDef(this.inv.held.id).tool;
      const before = this.swing;
      this.use(); this.useCd = 0.25;
      // a tap with an empty hand or a tool always swings it (unless it already swung, like a hit)
      if (tool && this.swing <= before) { this.swing = 1; sfx.whoosh(); }
    }

    // holding: mine or hit
    if (inp.mine && look && !eatHold && !(bow && inp.touch)) {
      if (look.cart) {
        // a cart: a shove, and a few quick hits break it (carts.ts)
        this.mining = null;
        if (this.attackCd <= 0) { this.attackCd = 0.45; this.swing = 1; sfx.whoosh(); this.carts.hit(look.cart); }
      } else if (look.mob) {
        this.mining = null;
        if (this.attackCd <= 0) this.attack(look.mob);
      } else if (look.hit) this.dig(look.hit, dt);
      else this.mining = null;
    } else this.mining = null;
  }

  private attack(m: Mob) {
    this.attackCd = 0.45;
    this.swing = 1; sfx.whoosh();
    // village folk are never hurt: just a sad face and a little push
    if (this.villagers.isVillager(m)) { this.villagers.poke(m, this.body.x, this.body.z); return; }
    if (isWitch(m)) { this.witches.poke(m, this.body.x, this.body.z); return; } // nor is the Good Witch
    if (this.horses.isHorse(m)) { this.horses.hit(m, this.body.x, this.body.z); if (this.net?.isGuest && this.ents.puppet) this.net.hitMob(m, 0); return; } // never hurt: a wild one runs off
    if (this.pets.isPet(m)) { this.pets.hit(m, this.body.x, this.body.z); if (this.net?.isGuest && this.ents.puppet) this.net.hitMob(m, 0); return; } // nor are pets (pets.ts)
    if (this.boats.hit(m)) return; // three hits and a boat is an item again (boats.ts)
    if (this.sea.hit(m, this.body.x, this.body.z)) { if (this.net?.isGuest && this.ents.puppet) this.net.hitMob(m, 0); return; } // Bubblefins and turtles swim off (sea.ts)
    this.input.haptic('medium'); // once per hit (attackCd keeps a held finger to about 2 a second)
    const tool = this.inv.held ? itemDef(this.inv.held.id).tool : undefined;
    const dmg = tool ? tool.damage : 1;
    if (this.net?.isGuest && this.ents.puppet) {
      // the host's game decides what happens to creatures
      m.hurt = 0.3;
      this.net.hitMob(m, this.creative ? 100 : dmg);
      sfx.mobHurt(m.kind);
      if (tool) this.inv.useHeld(tool.kind === 'sword' ? 1 : 2);
      return;
    }
    m.hp -= this.creative ? 100 : dmg;
    m.hurt = 0.3;
    m.flee = 4;
    const dx = m.body.x - this.body.x, dz = m.body.z - this.body.z, l = Math.hypot(dx, dz) || 1;
    m.body.vx = dx / l * 7; m.body.vz = dz / l * 7; m.body.vy = 5;
    sfx.mobHurt(m.kind);
    if (tool) this.inv.useHeld(tool.kind === 'sword' ? 1 : 2);
    this.exhaust(0.1);
    this.mobDamaged(m, null);
  }
  /** Lets an arrow go along the crosshair: faster and harder-hitting the longer the bow was drawn. */
  private shoot() {
    const p = Math.min(1, this.bowDraw / BOW_FULL);
    if (!this.creative && !this.inv.remove([I.arrow], 1)) return;
    const { o, d } = this.rayFrom();
    const speed = 12 + 30 * p, dmg = Math.max(1, Math.round(1 + 7 * p));
    this.arrows.shoot(o.x + d.x * 0.4, o.y + d.y * 0.4 - 0.05, o.z + d.z * 0.4, d.x, d.y, d.z, speed, dmg, !this.creative);
    sfx.bow(p);
    this.input.haptic('light');
    this.inv.useHeld(1);
    this.exhaust(0.05);
  }
  /** One of your arrows hit a creature: hurt it and push it along the arrow's way. */
  private arrowHit(m: Mob, dmg: number, a: Arrow) {
    if (this.villagers.isVillager(m)) { this.villagers.poke(m, this.body.x, this.body.z); return; } // village folk are never hurt
    if (isWitch(m)) { this.witches.poke(m, this.body.x, this.body.z); return; }
    if (this.horses.isHorse(m)) { this.horses.hit(m, this.body.x - a.vx, this.body.z - a.vz); if (this.net?.isGuest && this.ents.puppet) this.net.hitMob(m, 0); return; }
    if (this.pets.isPet(m)) { this.pets.hit(m, this.body.x - a.vx, this.body.z - a.vz); if (this.net?.isGuest && this.ents.puppet) this.net.hitMob(m, 0); return; }
    if (this.boats.isBoat(m)) return;
    if (this.sea.hit(m, this.body.x - a.vx, this.body.z - a.vz)) { if (this.net?.isGuest && this.ents.puppet) this.net.hitMob(m, 0); return; }
    sfx.mobHurt(m.kind);
    m.hurt = 0.3;
    if (this.net?.isGuest && this.ents.puppet) { this.net.hitMob(m, dmg); return; } // the host decides, as for a hit
    m.hp -= dmg;
    m.flee = 4;
    const l = Math.hypot(a.vx, a.vz) || 1;
    m.body.vx = a.vx / l * 6; m.body.vz = a.vz / l * 6; m.body.vy = 4;
    this.mobDamaged(m, null);
  }
  /** Walked over one of your stuck arrows. */
  private pickupArrow() {
    if (this.inv.add(I.arrow, 1) > 0) return false;
    sfx.pickup();
    return true;
  }
  /** Shears on a sheep: 1 to 3 wool, and it's bare until the wool grows back. */
  private shear(m: Mob) {
    if (m.shorn) { this.say('Its wool is still growing back. Sheep on grass grow it faster!'); return; }
    this.ents.drop(I.wool_white, 1 + Math.floor(Math.random() * 3), m.body.x, m.body.y + 0.9, m.body.z);
    setShorn(m, true); m.regrow = REGROW;
    sfx.snip(); this.swing = 1; this.input.haptic('light');
    this.inv.useHeld(1);
    if (this.net?.isGuest && this.ents.puppet) this.net.shear(m);
  }
  /** After a creature is hit (by you, or by a friend: then `by` is their id and they get the loot). */
  mobDamaged(m: Mob, by: string | null) {
    if (this.villagers.isVillager(m) || isWitch(m)) { m.hp = MOBS[m.kind].hp; return; }
    if (this.horses.isHorse(m) || this.pets.isPet(m)) { m.hp = Math.max(m.hp, 1); return; } // horses are never hurt by players (net 'hit' already made it run)
    if (this.boats.isBoat(m) || this.sea.gentle(m)) { m.hp = MOBS[m.kind].hp; return; } // boats, Bubblefins, turtles
    if (m.hp <= 0) {
      this.castles.defeated(m); // a raider poofs and stays beaten (castle.ts)
      if (by) this.net?.loot(by, m);
      else if (!this.creative || MOBS[m.kind].hostile) this.ents.dropLoot(m.kind, m.body.x, m.body.y, m.body.z, !!m.shorn);
      this.ents.removeMob(m);
      this.ents.mobs = this.ents.mobs.filter(x => x !== m);
      sfx.fade();
    }
  }

  /** Seconds to break a block with what you're holding (Infinity if it can't be broken). */
  breakTime(id: number): number {
    const d = block(id);
    if (d.hardness < 0) return Infinity;
    if (this.creative) return 0;
    if (d.hardness === 0) return 0.05;
    const tool = this.inv.held ? itemDef(this.inv.held.id).tool : undefined;
    const right = tool && d.tool && tool.kind === d.tool;
    if (right && tool) return Math.max(0.05, (d.tier > 0 ? d.hardness * 0.3 : d.hardness) / tool.speed);
    if (tool?.kind === 'sword' && (d.key.includes('leaves') || d.shape === 'cross')) return 0.05;
    if (tool?.kind === 'shears') {
      if (d.key.includes('leaves') || d.shape === 'cross' || d.key.includes('vine')) return 0.05;
      if (d.key.startsWith('wool_')) return 0.2;
    }
    return d.hardness;
  }
  private dig(h: Hit, dt: number) {
    if (this.mineCd > 0) return;
    const m = this.mining;
    if (!m || m.x !== h.x || m.y !== h.y || m.z !== h.z || m.id !== h.id) {
      this.mining = { x: h.x, y: h.y, z: h.z, id: h.id, t: 0, need: this.breakTime(h.id), snd: 0 };
      return;
    }
    m.t += dt; m.snd -= dt;
    this.swingAgain();
    if (m.snd <= 0) { m.snd = 0.22; sfx.dig(matOf(m.id)); }
    if (m.t >= m.need) {
      this.breakBlock(h.x, h.y, h.z);
      this.input.haptic('light'); // every block broken buzzes, also when a hold keeps mining
      this.mining = null;
      this.mineCd = this.creative ? 0.18 : 0.05;
    }
  }

  breakBlock(x: number, y: number, z: number) {
    const w = this.world, id = w.get(x, y, z), meta = w.getMeta(x, y, z);
    if (!id || block(id).hardness < 0) return;
    if (this.castles.locked(x, y, z)) { this.say('🔒 Defeat the Raider Captain first!'); return; } // a castle's treasure
    sfx.brk(matOf(id));
    // a cupboard or fridge: its other half goes too, and its things are kept at the bottom
    const by = isTwoTall(id) && meta & 8 ? y - 1 : y;
    // spill a chest or furnace
    const ent = w.entities.get(pk(x, by, z)) ?? fillLootChest(w, x, y, z) ?? fillCandyChest(w, x, y, z) ?? this.castles.fillChest(x, y, z); // generated chests (structures, villages, candy houses, castles) fill now
    if (ent && !this.creative) {
      const items = ent.kind === 'chest' ? ent.items : [ent.input, ent.fuel, ent.out];
      for (const s of items) if (s) this.ents.drop(s.id, s.n, x + 0.5, by + 0.5, z + 0.5, s.d);
    }
    w.entities.delete(pk(x, by, z));
    if (isTwoTall(id)) {
      const oy = meta & 8 ? y - 1 : y + 1;
      if (w.get(x, oy, z) === id) w.set(x, oy, z, 0);
    }
    if (pk(x, y, z) === (this.seat ? pk(...this.seat) : '')) this.standUp();
    if (id === B.door) {
      const oy = meta & 8 ? y - 1 : y + 1;
      if (w.get(x, oy, z) === B.door) w.set(x, oy, z, 0);
    }
    w.set(x, y, z, 0);
    if (!this.creative) {
      this.dropsFor(id, x, y, z, meta);
      const tool = this.inv.held ? itemDef(this.inv.held.id).tool : undefined;
      if (tool && block(id).hardness > 0) this.inv.useHeld(1);
      this.exhaust(0.005);
    }
  }

  /** What a broken block gives you. */
  dropsFor(id: number, x: number, y: number, z: number, meta = 0, natural = false) {
    const d = block(id);
    const tool = !natural && this.inv.held ? itemDef(this.inv.held.id).tool : undefined;
    if (!natural && d.tier > 0 && !(tool && tool.kind === d.tool && tool.tier >= d.tier)) return;
    const cx = x + 0.5, cy = y + 0.4, cz = z + 0.5;
    // shears snip leaves, tall grass and vines off whole
    if (tool?.kind === 'shears' && (d.key.includes('leaves') || id === B.tall_grass || d.key.includes('vine'))) { this.ents.drop(id, 1, cx, cy, cz); return; }
    if (!natural) { const c = candyCrumb(id); if (c) this.ents.drop(c, 1, cx, cy, cz); } // candy blocks sometimes give a sweet
    const spec = d.drop;
    if (!spec) return;
    if (id === B.planter && POT_PLANTS[meta]) this.ents.drop(POT_PLANTS[meta], 1, cx, cy, cz);
    if (spec === 'self') { this.ents.drop(itemOfBlock(id, meta), 1, cx, cy, cz); return; }
    if (spec === 'farm') { for (const [it, n] of farmDrops(id, meta)) this.ents.drop(it, n, cx, cy, cz); return; }
    if (spec === 'cotton_crop') {
      if ((meta & 3) >= 3) { this.ents.drop(I.cotton, 1 + Math.floor(Math.random() * 2), cx, cy, cz); this.ents.drop(I.cotton_seeds, 1 + Math.floor(Math.random() * 2), cx, cy, cz); }
      else this.ents.drop(I.cotton_seeds, 1, cx, cy, cz);
      return;
    }
    if (spec === 'wild_cotton') {
      // seeds as often as tall grass gives wheat seeds, and now and then a fluffy boll of cotton
      if (Math.random() < 0.15) this.ents.drop(I.cotton_seeds, 1, cx, cy, cz);
      if (Math.random() < 0.1) this.ents.drop(I.cotton, 1, cx, cy, cz);
      return;
    }
    if (spec === 'crop') {
      if ((meta & 3) >= 3) { this.ents.drop(I.wheat_item, 1, cx, cy, cz); this.ents.drop(I.seeds, 1 + Math.floor(Math.random() * 3), cx, cy, cz); }
      else this.ents.drop(I.seeds, 1, cx, cy, cz);
      return;
    }
    if (spec.startsWith('leaves:')) {
      const kind = spec.slice(7);
      const r = Math.random();
      if (r < 0.06) this.ents.drop(I[`${kind}_sapling`], 1, cx, cy, cz);
      else if (r < 0.09) this.ents.drop(I.stick, 1, cx, cy, cz);
      else if (kind === 'oak' && r < 0.11) this.ents.drop(I.apple, 1, cx, cy, cz);
      return;
    }
    const m = spec.match(/^(\w+)(?:\*(\d+))?(?:\?([\d.]+))?$/);
    if (!m) return;
    if (m[3] && Math.random() > Number(m[3])) return;
    this.ents.drop(I[m[1]], Number(m[2] ?? 1), cx, cy, cz);
  }

  private use() {
    const w = this.world, held = this.inv.held, def = held ? itemDef(held.id) : null;
    if (held?.id === I.fishing_rod) { this.fishing.use(); this.swing = 1; return; } // cast, reel in, catch (fishing.ts)
    const boat = !!def?.key.startsWith('boat_');
    const { hit, mob, cart } = this.target(held?.id === I.bucket || boat);
    if (cart) { this.carts.use(cart); this.swing = 1; return; } // ride, fuel, unhook or open it (carts.ts)
    if (boat && !(mob && this.boats.isBoat(mob)) && this.boats.place(held!.id, hit)) return; // put a boat down (boats.ts)
    if (mob) {
      if (this.boats.use(mob)) return; // climb into a boat (boats.ts)
      if (this.villagers.isVillager(mob) && this.ui.openTrade) { this.input.release(); this.input.exitLock(); this.ui.openTrade(mob); return; }
      if (isWitch(mob) && this.ui.openWitch) { this.input.release(); this.input.exitLock(); this.ui.openWitch(mob); return; }
      // horses: treats (wheat and apples go here, never to farm breeding), saddle, armour, climbing on (horses.ts)
      if (this.horses.use(mob)) return;
      if (this.pets.use(mob)) { this.swing = 1; return; } // pets: food, dye, sit / follow (pets.ts)
      if (held?.id === I.shears && mob.kind === 'sheep') { this.shear(mob); return; }
      if (this.farming.feed(mob)) { this.swing = 1; return; } // their food: breeding (farming.ts)
      if (held?.id === I.bow) return; // the bow shoots (hold), it doesn't bonk
      if (this.attackCd <= 0) this.attack(mob);
      return;
    }
    // tapping a useful block opens it (unless sneaking to build against it)
    if (hit && !this.input.sneak) {
      const id = hit.id, key = pk(hit.x, hit.y, hit.z);
      if (this.castles.tap(hit.x, hit.y, hit.z)) return; // a castle's great banner, or its locked treasure (castle.ts)
      if (this.carts.tapBlock(hit, held?.id ?? 0)) return; // Zoom Track <-> Stop Track (carts.ts)
      if (id === B.workbench) { this.input.release(); this.input.exitLock(); this.ui.openInventory('bench'); return; }
      if (id === B.loom) { this.input.release(); this.input.exitLock(); this.ui.openInventory('loom'); return; }
      if (id === B.sink && this.ui.openSink) { sfx.splash(); this.input.release(); this.input.exitLock(); this.ui.openSink(); return; }
      if (id === B.chest) {
        let e = (w.entities.get(key) ?? fillLootChest(w, hit.x, hit.y, hit.z, t => this.ui.toast(t)) ?? fillCandyChest(w, hit.x, hit.y, hit.z) ?? this.castles.fillChest(hit.x, hit.y, hit.z)) as ChestState | undefined;
        if (!e) { e = { kind: 'chest', items: new Array(27).fill(null) }; w.entities.set(key, e); }
        sfx.chest(); this.input.release(); this.input.exitLock(); this.ui.openChest(key, e); return;
      }
      if (id === B.furnace || id === B.furnace_lit) {
        let e = w.entities.get(key) as FurnaceState | undefined;
        if (!e) { e = { kind: 'furnace', input: null, fuel: null, out: null, burn: 0, burnMax: 0, cook: 0 }; w.entities.set(key, e); }
        this.input.release(); this.input.exitLock(); this.ui.openFurnace(key, e); return;
      }
      if (this.useFurniture(hit, held?.id ?? 0)) return;
      if (id === B.door) {
        const m = w.getMeta(hit.x, hit.y, hit.z);
        const oy = m & 8 ? hit.y - 1 : hit.y + 1;
        w.set(hit.x, hit.y, hit.z, B.door, m ^ 4);
        if (w.get(hit.x, oy, hit.z) === B.door) w.set(hit.x, oy, hit.z, B.door, w.getMeta(hit.x, oy, hit.z) ^ 4);
        sfx.door();
        return;
      }
      if (id === B.hatch) {
        w.set(hit.x, hit.y, hit.z, B.hatch, w.getMeta(hit.x, hit.y, hit.z) ^ 4);
        sfx.door();
        return;
      }
      if (id === B.planter && this.usePlanter(hit.x, hit.y, hit.z)) return;
      if (this.farming.tap(hit)) { this.swing = 1; return; } // pick berries, eat cake
      if (id === B.bed) {
        this.spawn = [hit.x, hit.y + 1, hit.z];
        const night = this.time > 0.5 && this.time < 0.98;
        if (night) { this.ui.sleep(); }
        else this.ui.toast('Spawn point set! You can sleep here at night.');
        return;
      }
    }
    // planting carrots, potatoes, berries, pumpkin and melon seeds, sugar cane (farming.ts)
    const fp = hit && held ? plantWhat(w, hit, held.id) : null;
    if (fp) {
      if (fp.ok) { this.takeOne(); sfx.place('plant'); this.swing = 1; } else if (fp.msg) this.say(fp.msg);
      return;
    }
    // food is eaten by holding (see handleActions); a quick tap just gives a hint
    if (def?.food) {
      if (this.input.touch && !this.creative) this.say('Tap and hold to eat!');
      return;
    }
    if (def && isPotion(def.id)) { if (this.input.touch) this.say('Tap and hold to drink it!'); return; }
    if (!hit || !held || !def) return;
    if (this.portals.tap(hit, held.id)) { this.swing = 1; return; }
    this.useBlockOrItem(hit, held, def);
  }

  /** Finishes eating the food in your hand. */
  private eat() {
    const held = this.inv.held, def = held ? itemDef(held.id) : null;
    if (!def?.food) return;
    {
      this.hunger = Math.min(20, this.hunger + def.food.hunger);
      if (def.id === I.golden_apple) this.health = Math.min(20, this.health + 8);
      if (def.id === I.chocolate_bar) this.boosts.give('sugar'); // a little sugar rush: 15% faster for 10 seconds
      sfx.eat();
      if (def.id === I.mushroom_stew) this.inv.slots[this.inv.sel] = { id: I.bowl, n: 1 };
      else this.takeOne();
      this.ui.hud();
    }
  }

  /** Finishes drinking the boost potion in your hand (boosts.ts): its boost starts and the bottle is kept. */
  private drink() {
    const held = this.inv.held, k = held ? POTION[held.id] : undefined;
    if (!k) return;
    this.boosts.give(k);
    sfx.sparkle();
    this.ui.flash(BOOSTS[k].color + '55');
    this.ui.toast(`${BOOSTS[k].name}! ✨`);
    if (!this.creative) this.replaceOne(I.glass_bottle);
    this.ui.hud();
  }

  private useBlockOrItem(hit: Hit, held: NonNullable<Inventory['held']>, def: ReturnType<typeof itemDef>) {
    const w = this.world;
    if (this.carts.placeFrom(hit, held.id)) return; // a cart onto the track (carts.ts)
    // tools used on blocks
    if (def.tool?.kind === 'hoe' && (isGrassy(hit.id) && hit.id !== B.snowy_grass || hit.id === B.dirt) && w.get(hit.x, hit.y + 1, hit.z) === 0) {
      w.set(hit.x, hit.y, hit.z, B.farmland, farmlandWetAt(w, hit.x, hit.y, hit.z) ? 1 : 0); sfx.place('dirt'); this.inv.useHeld(1); this.swing = 1; return;
    }
    // an axe peels the bark off a log
    const PEEL: Record<number, number> = { [B.oak_log]: B.peeled_oak_log, [B.birch_log]: B.peeled_birch_log, [B.pine_log]: B.peeled_pine_log,
      [B.jungle_log]: B.peeled_jungle_log, [B.sunwood_log]: B.peeled_sunwood_log, [B.blossom_log]: B.peeled_blossom_log };
    if (def.tool?.kind === 'axe' && PEEL[hit.id]) {
      w.set(hit.x, hit.y, hit.z, PEEL[hit.id], w.getMeta(hit.x, hit.y, hit.z)); sfx.place('wood'); this.inv.useHeld(1); this.swing = 1; return;
    }
    if (PAINT_OF[held.id] !== undefined || PAPER_OF[held.id] !== undefined) { this.decorate(hit, held); return; }
    if (held.id === I.bucket) {
      if (hit.id === B.water) { w.set(hit.x, hit.y, hit.z, 0); this.replaceOne(I.water_bucket); sfx.splash(); }
      return;
    }
    if (held.id === I.seeds || held.id === I.cotton_seeds) {
      if (hit.id === B.farmland && w.get(hit.x, hit.y + 1, hit.z) === 0) { w.set(hit.x, hit.y + 1, hit.z, held.id === I.seeds ? B.wheat : B.cotton_plant, 0); this.takeOne(); sfx.place('plant'); }
      else this.say('Seeds grow on farmland: dig grass with a hoe first.');
      return;
    }
    const place = def.places ?? (isBlockItem(held.id) ? held.id : 0);
    if (!place) return;
    if (place === B.ladder && hit.id === B.ladder && this.extendLadder(hit)) return;
    let { px, py, pz } = hit;
    // clicking a plant or snow layer replaces it instead of building next to it
    if (block(hit.id).replaceable && hit.id !== B.water) { px = hit.x; py = hit.y; pz = hit.z; }
    if (py < 0 || py >= H) return;
    const there = w.get(px, py, pz);
    if (!block(there).replaceable) return;
    const pd = block(place);
    // don't build inside yourself (or a creature)
    if (pd.solid && this.overlapsBody(px, py, pz)) return;
    // torches go on the floor, or on the side of the block you tapped
    let torchMeta = 0;
    if (place === B.torch && py === hit.y && (px !== hit.x || pz !== hit.z) && isSolid[hit.id]) {
      torchMeta = Math.max(0, torchMetaFor(hit.x - px, hit.z - pz));
    } else if (place === B.torch && py === hit.y - 1) { this.say('Torches go on the floor or on a wall.'); return; }
    if (pd.needsFloor && place !== B.lily && !torchMeta) {
      const below = w.get(px, py - 1, pz);
      if (place === B.cactus ? below !== B.sand && below !== B.red_sand && below !== B.cactus : !isSolid[below] && below !== B.farmland) { this.ui.toast(`${pd.name} needs ground under it.`); return; }
      if (SAPLING_KIND[place]) {
        if (!isGrassy(below) && below !== B.dirt && below !== B.farmland && below !== B.mud) { this.ui.toast('Saplings grow in dirt or grass.'); return; }
      }
    }
    if (place === B.lily && w.get(px, py - 1, pz) !== B.water) return;
    let meta = torchMeta;
    if (pd.facing) meta = [0, 3, 2, 1][((Math.round(this.yaw / (Math.PI / 2)) % 4) + 4) % 4];
    meta = this.placeMeta(place, meta, hit, px, py, pz);
    if (meta < 0) return;
    meta |= def.placeMeta ?? 0;
    if (place === B.door || isTwoTall(place)) {
      if (!block(w.get(px, py + 1, pz)).replaceable || this.overlapsBody(px, py + 1, pz)) { if (place !== B.door) this.say(`${pd.name} needs two blocks of room.`); return; }
      w.set(px, py, pz, place, meta);
      w.set(px, py + 1, pz, place, meta | 8);
    } else if (place === B.water) {
      w.set(px, py, pz, B.water, 0);
      if (!this.creative) this.replaceOne(I.bucket);
      sfx.splash();
      this.swing = 1;
      return;
    } else w.set(px, py, pz, place, meta);
    sfx.place(matOf(place));
    this.swing = 1;
    if (!this.creative) this.takeOne();
  }
  /** Meta for steps, ladders, hatches and hanging lamps from where you tapped; -1 = can't go there. */
  private placeMeta(place: number, meta: number, hit: Hit, px: number, py: number, pz: number): number {
    const w = this.world, shape = block(place).shape;
    // rails (rails.ts): fixed to the face you tap, joined to the track around them
    if (shape === 'rail') return this.carts.placeMeta(hit, px, py, pz);
    const side = py === hit.y && (px !== hit.x || pz !== hit.z);
    const high = side && (hit.hy ?? 0) > 0.5;
    if (shape === 'steps') return meta | (py === hit.y - 1 || high ? 4 : 0);
    if (shape === 'hatch') {
      if (side) return DIR4.findIndex(([a, b]) => a === hit.x - px && b === hit.z - pz) | (high ? 8 : 0);
      return meta | (py === hit.y - 1 ? 8 : 0);
    }
    if (shape === 'ladder') {
      if (side && isSolid[hit.id]) return Math.max(0, torchMetaFor(hit.x - px, hit.z - pz)) || -1;
      // tapped the floor: hang it on the wall you're looking toward, if there is one
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const [dx, dz] = Math.abs(fx) > Math.abs(fz) ? [Math.sign(fx), 0] : [0, Math.sign(fz)];
      if (isSolid[w.get(px + dx, py, pz + dz)]) return torchMetaFor(dx, dz);
      this.say('Ladders go on a wall.');
      return -1;
    }
    if (shape === 'lantern') {
      if (py === hit.y - 1 && isSolid[hit.id]) return 1;
      if (isSolid[w.get(px, py - 1, pz)]) return 0;
      if (isSolid[w.get(px, py + 1, pz)]) return 1;
      this.say('Hang it under a block or stand it on one.');
      return -1;
    }
    if (shape === 'tall' && !block(w.get(px, py + 1, pz)).replaceable) return -1;
    // curtains hang on the wall or window you tapped (their front faces away from it), else away from you
    if (shape === 'curtain') {
      if (side) return DIR4.findIndex(([a, b]) => a === px - hit.x && b === pz - hit.z);
      return [0, 3, 2, 1][((Math.round(this.yaw / (Math.PI / 2)) % 4) + 4) % 4];
    }
    return meta;
  }
  /** Tapping a ladder with a ladder adds one to the top (looking up) or bottom (looking down) of it. */
  private extendLadder(hit: Hit): boolean {
    const w = this.world, m = w.getMeta(hit.x, hit.y, hit.z), dir = this.pitch > 0 ? 1 : -1;
    const [dx, dz] = TORCH_WALL[m] ?? [0, 0];
    let y = hit.y;
    for (let k = 0; k < 24 && w.get(hit.x, y, hit.z) === B.ladder; k++) y += dir;
    if (y < 0 || y >= H || !block(w.get(hit.x, y, hit.z)).replaceable || !isSolid[w.get(hit.x + dx, y, hit.z + dz)]) return false;
    w.set(hit.x, y, hit.z, B.ladder, m);
    sfx.place('wood'); this.swing = 1; this.takeOne();
    return true;
  }
  /** Inside the ladder's block (feet or chest)? */
  private onLadder() {
    const b = this.body, x = Math.floor(b.x), z = Math.floor(b.z);
    return this.world.get(x, Math.floor(b.y + 0.05), z) === B.ladder || this.world.get(x, Math.floor(b.y + 0.9), z) === B.ladder;
  }
  /** Walking up to the low side of a step: the step-up handles it, so no auto-jump. */
  private lowStepAhead(id: number, x: number, y: number, z: number, mx: number, mz: number) {
    if (block(id).shape !== 'steps') return false;
    const m = this.world.getMeta(x, y, z);
    if (m & 4) return false;
    const [dx, dz] = DIR4[m & 3];
    return dx * mx + dz * mz < 0;
  }
  /** Tap a planter with a flower or sapling to plant it; tap it again to take the plant back. */
  private usePlanter(x: number, y: number, z: number): boolean {
    const w = this.world, m = w.getMeta(x, y, z), held = this.inv.held;
    if (m && POT_PLANTS[m]) {
      w.set(x, y, z, B.planter, 0);
      if (this.inv.add(POT_PLANTS[m], 1) > 0) this.ents.drop(POT_PLANTS[m], 1, x + 0.5, y + 0.6, z + 0.5);
      sfx.place('plant'); this.swing = 1;
      return true;
    }
    const k = held ? POT_PLANTS.indexOf(held.id) : -1;
    if (k <= 0) return false;
    w.set(x, y, z, B.planter, k);
    this.takeOne(); sfx.place('plant'); this.swing = 1;
    return true;
  }
  private overlapsBody(x: number, y: number, z: number) {
    const b = this.body, r = b.w / 2;
    if (b.x + r > x && b.x - r < x + 1 && b.y + b.h > y && b.y < y + 1 && b.z + r > z && b.z - r < z + 1) return true;
    for (const m of this.ents.mobs) { const q = m.body, s = q.w / 2; if (q.x + s > x && q.x - s < x + 1 && q.y + q.h > y && q.y < y + 1 && q.z + s > z && q.z - s < z + 1) return true; }
    return false;
  }
  private takeOne() {
    const s = this.inv.held;
    if (!s || this.creative) return;
    if (--s.n <= 0) this.inv.slots[this.inv.sel] = null;
    this.inv.changed();
  }
  private replaceOne(id: number) {
    const s = this.inv.held;
    if (!s) return;
    if (s.n <= 1) this.inv.slots[this.inv.sel] = { id, n: 1 };
    else { s.n--; if (this.inv.add(id, 1) > 0) this.ents.drop(id, 1, this.body.x, this.body.y + 1, this.body.z); }
    this.inv.changed();
  }
  dropHeld(all: boolean) {
    const s = this.inv.held;
    if (!s) return;
    const n = all ? s.n : 1;
    const fx = -Math.sin(this.yaw) * Math.cos(this.pitch), fz = -Math.cos(this.yaw) * Math.cos(this.pitch);
    this.ents.drop(s.id, n, this.body.x + fx * 0.6, this.body.y + 1.4, this.body.z + fz * 0.6, s.d, [fx * 4, 2.5, fz * 4], 1.2);
    s.n -= n;
    if (s.n <= 0) this.inv.slots[this.inv.sel] = null;
    this.inv.changed();
  }
  /** Middle click: in creative, get the block you're looking at. */
  private pickBlock() {
    const { hit } = this.target();
    if (!hit) return;
    let id = hit.id;
    if (id === B.door) id = I.door_item; else if (id === B.bed) id = I.bed_item; else if (id === B.furnace_lit) id = B.furnace; else if (id === B.wheat) id = I.seeds; else if (id === B.cotton_plant) id = I.cotton_seeds;
    else id = itemOfBlock(id, this.world.getMeta(hit.x, hit.y, hit.z));
    const at = this.inv.slots.findIndex(s => s?.id === id);
    if (at >= 0 && at < 9) this.inv.sel = at;
    else if (this.creative) this.inv.slots[this.inv.sel] = { id, n: 64 };
    else if (at >= 9) { const t = this.inv.slots[this.inv.sel]; this.inv.slots[this.inv.sel] = this.inv.slots[at]; this.inv.slots[at] = t; }
    this.inv.changed();
  }
  private pickup(o: Drop): boolean {
    const left = this.inv.add(o.id, o.n, o.d);
    if (left === o.n) return false;
    sfx.pickup();
    if (left > 0) { o.n = left; return false; }
    return true;
  }

  // ---------------------------------------------------------------- home furniture (blocks.ts 76-79, 92-99)
  /** Tapping furniture: sit on chairs and couches, open cupboards, fridges, night stands, desks and stoves,
   *  open and close curtains. False if it isn't furniture (or you're holding paint or wallpaper for a wall). */
  private useFurniture(hit: Hit, heldId: number): boolean {
    const w = this.world, id = hit.id, m = w.getMeta(hit.x, hit.y, hit.z);
    if (SEAT_Y[id]) { this.sitOn(hit.x, hit.y, hit.z); return true; }
    if (STORAGE[id]) {
      // cupboards and fridges keep their things in the bottom half
      const y = isTwoTall(id) && m & 8 ? hit.y - 1 : hit.y, key = pk(hit.x, y, hit.z);
      let e = w.entities.get(key) as ChestState | undefined;
      if (!e || e.kind !== 'chest') { e = { kind: 'chest', items: new Array(STORAGE[id]).fill(null) }; w.entities.set(key, e); }
      if (id === B.fridge) sfx.fridge(); else sfx.chest();
      this.input.release(); this.input.exitLock(); this.ui.openChest(key, e, id); return true;
    }
    if (id === B.stove || id === B.stove_lit) {
      const key = pk(hit.x, hit.y, hit.z);
      let e = w.entities.get(key) as FurnaceState | undefined;
      if (!e || e.kind !== 'furnace') { e = { kind: 'furnace', input: null, fuel: null, out: null, burn: 0, burnMax: 0, cook: 0, stove: true }; w.entities.set(key, e); }
      e.stove = true;
      this.input.release(); this.input.exitLock(); this.ui.openFurnace(key, e); return true;
    }
    if (id === B.curtain) { this.toggleCurtains(hit.x, hit.y, hit.z); return true; }
    void heldId;
    return false;
  }
  /** Sit down on a chair or couch: the camera drops onto the seat, facing the way it faces. */
  sitOn(x: number, y: number, z: number) {
    const id = this.world.get(x, y, z), m = this.world.getMeta(x, y, z), b = this.body;
    if (!SEAT_Y[id]) return;
    const [dx, dz] = DIR4[m & 3];
    // a couch's seat is a little forward of the middle (its back is thick)
    const fwd = id === B.couch ? 0.12 : 0;
    this.seat = [x, y, z];
    this.flying = false;
    b.x = x + 0.5 + dx * fwd; b.z = z + 0.5 + dz * fwd; b.y = y + 0.12; b.vx = 0; b.vy = 0; b.vz = 0;
    this.yaw = Math.atan2(-dx, -dz); this.pitch = -0.1;
    sfx.place('wool');
    this.say(this.input.touch ? 'Sitting! Jump or move to get up.' : 'Sitting! Press Space or move to get up.');
  }
  standUp() {
    const s = this.seat;
    if (!s) return;
    this.seat = null;
    const id = this.world.get(s[0], s[1], s[2]);
    // step up onto the seat (the chair's back sits behind it, so you never end up inside it)
    this.body.y = s[1] + (SEAT_Y[id] ?? 0) + 0.02;
    this.body.vy = 0;
  }
  /** Curtains open and close together: the whole hanging (same facing, side by side and above each other). */
  private toggleCurtains(x: number, y: number, z: number) {
    const w = this.world, m0 = w.getMeta(x, y, z), open = !(m0 & 4), face = m0 & 3;
    const [ax, az] = DIR4[(face + 1) & 3]; // along the curtain
    const seen = new Set<string>(), todo: [number, number, number][] = [[x, y, z]];
    while (todo.length && seen.size < 24) {
      const [cx, cy, cz] = todo.pop()!, k = pk(cx, cy, cz);
      if (seen.has(k) || w.get(cx, cy, cz) !== B.curtain || (w.getMeta(cx, cy, cz) & 3) !== face) continue;
      seen.add(k);
      const cm = w.getMeta(cx, cy, cz);
      w.set(cx, cy, cz, B.curtain, open ? cm | 4 : cm & ~4);
      todo.push([cx + ax, cy, cz + az], [cx - ax, cy, cz - az], [cx, cy + 1, cz], [cx, cy - 1, cz]);
    }
    sfx.place('wool');
    this.swing = 1;
  }
  /** Paint one side of a wall (planks, stone and the like) with a paint bucket, or paper it with a wallpaper roll:
   *  only the face you tap changes (`World.setDeco`), the block stays what it is. Papering a side that's already
   *  papered in that colour changes its pattern instead (free). */
  private decorate(hit: Hit, held: NonNullable<Inventory['held']>) {
    const w = this.world, id = hit.id, m = w.getMeta(hit.x, hit.y, hit.z), f = hit.face;
    if (!PAINTABLE.has(id) || f < 0) { this.say('Paint and wallpaper go on walls: planks, stone, bricks and painted walls.'); return; }
    const was = w.getDeco(hit.x, hit.y, hit.z, f);
    // what this side looks like now: its decoration, or a whole painted / papered block's own colour
    const kind = was ? was >> 8 : id === B.painted_wall ? DECO_PAINT : id === B.wallpaper ? DECO_PAPER : 0;
    const col = was ? was & 15 : m & 15, pat = was ? (was >> 4) & 15 : m >> 4;
    const put = (v: number) => {
      w.setDeco(hit.x, hit.y, hit.z, f, v);
      this.net?.deco?.(hit.x, hit.y, hit.z, f, v);
      this.swing = 1;
    };
    const paint = PAINT_OF[held.id];
    if (paint !== undefined) {
      if (kind === DECO_PAINT && col === paint) { this.say('That side is already that colour!'); return; }
      put(decoValue(DECO_PAINT, paint));
      sfx.splash();
      if (!this.creative) {
        held.d = (held.d ?? 0) + 1;
        if (held.d >= (itemDef(held.id).uses ?? 1)) { this.inv.slots[this.inv.sel] = { id: I.bucket, n: 1 }; this.ui.toast('Your paint ran out!'); }
        this.inv.changed();
      }
      return;
    }
    const c = PAPER_OF[held.id];
    if (kind === DECO_PAPER && col === c) {
      const p = (Math.min(pat, WALLPAPER.length - 1) + 1) % WALLPAPER.length;
      put(decoValue(DECO_PAPER, c, p));
      this.say(`${WALLPAPER[p]}! Tap again for another pattern.`);
      sfx.place('wool');
      return;
    }
    const p = kind === DECO_PAPER ? Math.min(pat, WALLPAPER.length - 1) : 0;
    put(decoValue(DECO_PAPER, c, p));
    this.say(`${WALLPAPER[p]}! Tap it again with the same roll for another pattern.`);
    sfx.place('wool');
    this.takeOne();
  }

  /** Lit furnaces glow while they're burning. */
  furnaceLook(key: string, f: FurnaceState) {
    const [x, y, z] = key.split(',').map(Number);
    const id = this.world.get(x, y, z), lit = f.burn > 0;
    if (id === B.furnace && lit) this.world.set(x, y, z, B.furnace_lit, this.world.getMeta(x, y, z));
    else if (id === B.furnace_lit && !lit) this.world.set(x, y, z, B.furnace, this.world.getMeta(x, y, z));
    // the stove's burners glow while it cooks
    else if (id === B.stove && lit) this.world.set(x, y, z, B.stove_lit, this.world.getMeta(x, y, z));
    else if (id === B.stove_lit && !lit) this.world.set(x, y, z, B.stove, this.world.getMeta(x, y, z));
  }

  sleepThrough() {
    this.time = 0.02;
    this.day++;
    for (const m of [...this.ents.mobs]) if (MOBS[m.kind].hostile) this.ents.removeMob(m);
    this.ents.mobs = this.ents.mobs.filter(m => !m.dead);
  }

  setMode(mode: 'survival' | 'creative') {
    this.save.info.mode = mode;
    if (mode === 'survival') this.flying = false;
    else { this.giveCreativeStarter(); this.inv.changed(); }
    this.ui.hud();
  }

  // ---------------------------------------------------------------- other players (multiplayer)
  /** Where every player in this world is: x, z pairs (you first). */
  playerSpots(): number[] {
    const out = [this.body.x, this.body.z];
    for (const o of this.others.values()) if ((o.dim ?? 0) === this.dim) out.push(o.tx, o.tz);
    return out;
  }
  private netTargets() {
    const out: { id: string; x: number; y: number; z: number; heldId: number; alive: boolean }[] = [];
    if (this.save.info.mode === 'creative') return out;
    for (const [id, o] of this.others) if ((o.dim ?? 0) === this.dim) out.push({ id, x: o.tx, y: o.ty, z: o.tz, heldId: 0, alive: true });
    return out;
  }
  private updateOthers(dt: number) {
    const k = Math.min(1, dt * 10);
    for (const [oid, o] of this.others) {
      o.x += (o.tx - o.x) * k; o.y += (o.ty - o.y) * k; o.z += (o.tz - o.z) * k;
      let dy = o.tyaw - o.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
      o.yaw += dy * k;
      const sp = Math.hypot(o.tx - o.x, o.tz - o.z);
      o.group.position.set(o.x, o.y, o.z);
      o.group.rotation.y = o.yaw;
      // lit like the creatures: darker at night and in caves, bright by torches
      const mat = o.group.userData.mat as THREE.MeshBasicMaterial | undefined;
      if (mat && (this.fpsN & 7) === 0) {
        const [sky, bl] = lightAt(this.world, o.x, o.y + 1.2, o.z);
        const dl = Math.max(0, Math.min(1, Math.sin(this.time * Math.PI * 2) * 2.2 + 0.5));
        mat.color.setScalar(Math.max(0.15, Math.max(sky * (0.2 + 0.8 * dl), bl)));
      }
      // swing arms and legs while they walk
      const sw = Math.sin(performance.now() / 120) * Math.min(1, sp * 3) * 0.7;
      for (const [n, k] of [['legL', 1], ['legR', -1], ['armL', -1], ['armR', 1]] as const) { const l = o.group.getObjectByName(n); if (l) l.rotation.x = sw * k; }
      // riding a horse (horses.ts): seat the horse under them and them astride it
      if (o.ride && (o.dim ?? 0) === this.dim) { this.horses.seat(o, dt); this.boats.seat(o, dt); } else if (o.group.userData.rode) this.horses.unseat(o);
      o.group.userData.rode = !!o.ride;
      this.carts.seatOther(oid, o); // riding a cart (carts.ts)
      // name tag
      const p = new THREE.Vector3(o.x, o.y + 2.2, o.z).project(this.renderer.camera);
      // friends in another world (through a portal) aren't drawn here
      const here = (o.dim ?? 0) === this.dim;
      o.group.visible = here;
      const vis = here && p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1;
      o.label.style.display = vis ? 'block' : 'none';
      if (vis) o.label.style.transform = `translate(-50%,-100%) translate(${(p.x + 1) / 2 * innerWidth}px, ${(1 - p.y) / 2 * innerHeight}px)`;
    }
  }

  // ---------------------------------------------------------------- saving
  snapshot(): WorldSave {
    const s = this.save;
    s.time = this.time; s.day = this.day; s.weather = this.weather.toJSON();
    s.farm = this.farming.toJSON();
    s.carts = this.carts.toJSON();
    s.player = {
      x: this.body.x, y: this.body.y, z: this.body.z, yaw: this.yaw, pitch: this.pitch, health: this.health, hunger: this.hunger,
      flying: this.flying, inv: this.inv.toJSON(), spawn: this.spawn, boosts: this.boosts.toJSON(),
      ...(this.dim ? { dim: this.dim } : {}), ...(s.home ? { home: s.home } : {}),
    };
    return s;
  }
  async persist(): Promise<boolean> {
    if (this.net?.isGuest || this.portals.busy) return true;
    const ok = await saveWorld(this.snapshot(), this.world);
    // as host: the realms (or overworld) friends are in while you're elsewhere
    if (ok && this.net) await this.net.saveSides();
    if (!ok) this.ui.toast('Could not save: this device is out of room. Delete an old world to free some.');
    return ok;
  }
}

export { BLOCKS, ITEMS, unlockAudio };
