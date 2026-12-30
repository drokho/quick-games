// Playing together. One player hosts: their game owns the world (saving, creatures, time of day).
// Friends join with a 6-letter room code. Everyone shares block changes, positions and chest contents
// through the F12 relay. Everyone can be in a different world (overworld, Glimmer Realm, Underglow:
// portal.ts): positions, edits, chests and creatures carry which world they're in (none = overworld,
// so older games still understand each other), and the host keeps and saves the edits of every world a
// friend is in. Creatures: the host runs them in its own world; a friend in another world runs that
// world's (friendly) creatures in their own game. No typing to each other: names are picked from a list, and "talking" is a
// handful of ready-made phrases (it's a kids' game).

import * as THREE from 'three';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { Game } from './game';
import { Mob, MOB_KINDS, MOBS, setShorn, REGROW } from './entities';
import { avatar, restyle, appearanceOf, cleanAppearance, Appearance } from './avatar';
import { itemCanvas } from './textures';
import { I } from './items';
import { packChunk, unpackChunk, BlockEntity, World } from './world/world';
import { WorldInfo, WorldSave, PlayerSave, loadEdits, saveWorld, KEY_RE } from './save';
import { H } from './world/gen';
import { sfx } from './audio';

// ---------------------------------------------------------------- the room API (RUN SDK shape, F12 relay underneath)
interface RoomPlayer { id: string; username: string }
interface RoomEvents {
  onMessage?: (m: unknown) => void; onPrivateMessage?: (m: unknown) => void;
  onPlayerJoined?: (p: RoomPlayer) => void; onPlayerLeft?: (id: string) => void;
  onDisconnect?: () => void; onReconnecting?: () => void; onReconnected?: () => void;
}
interface Room {
  roomCode: string; playerId: string; isCreator: boolean; players: RoomPlayer[];
  on(e: RoomEvents): void; send(m: unknown): void; leave(): void;
  /** F12 only: list (or unlist) this room for devices on the same internet connection. */
  announce?(on: boolean, host?: string): Promise<void>;
}
export interface NearbyRoom { code: string; host: string; players: number; maxPlayers: number }
const realtime = () => (RundotGameAPI as unknown as { realtime: { createRoom(t: string, o?: { createOptions?: { maxPlayers?: number } }): Promise<Room>; joinRoomByCode(c: string): Promise<Room>; nearbyRooms?(): Promise<NearbyRoom[]> } }).realtime;

/** Worlds open on this Wi-Fi (same internet connection). null when this platform or server can't tell. */
export async function nearbyWorlds(): Promise<NearbyRoom[] | null> {
  const rt = realtime();
  if (!rt?.nearbyRooms) return null;
  try {
    const r = await rt.nearbyRooms();
    return Array.isArray(r) ? r.filter(x => x && typeof x.code === 'string').map(x => ({ code: x.code, host: cleanName(x.host), players: Number(x.players) || 0, maxPlayers: Number(x.maxPlayers) || MAX_PLAYERS })) : [];
  } catch (e) { return /unknown action/i.test(String((e as Error)?.message)) ? null : []; }
}

/** How many can play in one world: the host and 9 friends. The F12 relay allows up to 16 a room; on RUN, createOptions can
 *  only lower a room type's cap (10 by default). */
export const MAX_PLAYERS = 10;

export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PHRASES = ['Hi! 👋', 'Follow me!', 'Look at this!', 'Help!', 'Nice! ⭐', 'Come here!', 'Wait for me!', 'Bye! 👋'];
/** Player colours (append only: saves and messages keep the index; castle.ts COLOR_WOOL matches them). 12, so 10 players never share. */
export const COLORS = ['#e04848', '#3a7ae0', '#3ab04a', '#f0b020', '#a050e0', '#ff7ab0', '#20b8c0', '#f07a20', '#f4f4f4', '#8a5a32', '#2e2e3a', '#1f7a3a'];
export const COLOR_NAMES = ['red', 'blue', 'green', 'yellow', 'purple', 'pink', 'aqua', 'orange', 'white', 'brown', 'black', 'dark green'];
const ADJ = ['Brave', 'Happy', 'Speedy', 'Clever', 'Mighty', 'Sneaky', 'Jolly', 'Cosmic', 'Lucky', 'Fluffy', 'Silly', 'Sunny'];
const ANIMAL = ['Fox', 'Panda', 'Otter', 'Tiger', 'Owl', 'Bunny', 'Dragon', 'Koala', 'Penguin', 'Wolf', 'Llama', 'Turtle'];
export const randomPlayerName = () => `${ADJ[Math.floor(Math.random() * ADJ.length)]} ${ANIMAL[Math.floor(Math.random() * ANIMAL.length)]}`;
/** Names only ever come from these words, so nobody can type anything to anyone. */
function cleanName(n: unknown): string {
  if (typeof n !== 'string') return 'Friend';
  const [a, b] = n.split(' ');
  return ADJ.includes(a) && ANIMAL.includes(b) ? `${a} ${b}` : 'Friend';
}
const num = (v: unknown, lo = -1e7, hi = 1e7) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);

interface Msg { type: 'down'; from: string; kind: string; data: unknown }
const asMsg = (m: unknown): Msg | null => {
  const o = m as Msg;
  return o && o.type === 'down' && typeof o.kind === 'string' && typeof o.from === 'string' ? o : null;
};

// ---------------------------------------------------------------- a friend's blocky body
// avatar.ts draws it (six meshes, dressed in their look); kept exported here for older callers.
export { avatar };

let shieldTex: THREE.Texture | null = null;
/** A friend's shield: the item sprite on a board strapped to the outside of their left arm. */
function heldShield(): THREE.Mesh {
  if (!shieldTex) {
    shieldTex = new THREE.CanvasTexture(itemCanvas(I.shield));
    shieldTex.magFilter = THREE.NearestFilter; shieldTex.minFilter = THREE.NearestFilter; shieldTex.generateMipmaps = false;
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshBasicMaterial({ map: shieldTex, alphaTest: 0.5, side: THREE.DoubleSide }));
  m.name = 'shield';
  m.rotation.y = -Math.PI / 2;
  m.position.set(-0.16, -0.42, 0.05);
  return m;
}

export interface Me { name: string; color: number; look?: Appearance }

export class Net {
  room: Room;
  isGuest: boolean;
  game: Game | null = null;
  me: Me;
  names = new Map<string, { name: string; color: number; look?: Appearance }>();
  private edits: number[] = [];
  private editT = 0; private posT = 0; private timeT = 0; private mobT = 0; private stateT = 0;
  private lastPos = '';
  onStatus: (() => void) | null = null;
  onEnd: ((why: string) => void) | null = null;
  hostId = '';
  /** Guests: messages that came in while the world was still loading. */
  private early: Msg[] = [];
  private worldParts: string[] = [];
  private worldHead: { info: WorldInfo; time: number; day: number; ents: [string, BlockEntity][]; host: [number, number, number] | null; you: PlayerSave | null; total: number; weather?: [number, number]; castles?: WorldSave['castles'] } | null = null;
  /** Host: the worlds friends are in while you're somewhere else (their edits and chests only, no chunks). */
  private sides = new Map<number, { world: World; ready: Promise<void> }>();
  /** Host: which world each friend is in. */
  private dims = new Map<string, number>();
  /** Which world the unsent edits belong to. */
  private editsDim = 0;
  /** Guests: which world the host is in (its creatures are only shown there). */
  hostDim = 0;
  /** Guests: a world asked for through a portal, arriving in parts. */
  private dimWant: { dim: number; done: (v: { edits: Record<string, string>; ents: [string, BlockEntity][] } | null) => void; head: { dim: number; ents: [string, BlockEntity][]; total: number } | null; parts: string[] } | null = null;
  private worldDone: ((s: { save: WorldSave; edits: Record<string, string> } | null) => void) | null = null;
  ended = false;
  /** Host: shown in other players' "Worlds on your Wi-Fi" list. */
  shown = false;
  /** Host: false when this platform or the relay can't list worlds on the Wi-Fi. */
  canShow = true;
  /** Host: players we've let in (sent the world to). Anyone else's messages are ignored. */
  private welcomed = new Set<string>();
  /** Host: players from the Wi-Fi list waiting for a yes. */
  asking = new Map<string, Me>();
  onAsk: ((id: string, name: string) => void) | null = null;
  private denied = false;
  /** Host: each guest's private player key (save.ts playerKey), from a 'key' message sent to the host alone.
   *  Never sent on to anyone. Guests without one (older games) are kept by their name. */
  private keys = new Map<string, string>();
  /** Host: guests whose hello said they have a key, until it arrives (then their hello goes on). */
  private keyWait = new Map<string, { via: string; t: ReturnType<typeof setTimeout> }>();
  /** Guest: this device's player key (only ever sent to the host, privately). */
  private myKey = '';
  /** What everyone is called on this screen: two players with the same name are told apart ("Sunny Fox 2"). */
  private display = new Map<string, string>();

  private constructor(room: Room, me: Me) {
    this.room = room;
    this.me = me;
    this.isGuest = !room.isCreator;
    room.on({
      onMessage: m => this.recv(m),
      onPrivateMessage: m => this.recv(m),
      onPlayerJoined: () => { this.refreshNames(); this.onStatus?.(); },
      onPlayerLeft: id => this.gone(id),
      onDisconnect: () => this.end('lost'),
    });
    this.send('me', this.meMsg());
  }

  // ---------------------------------------------------------------- starting
  static async host(game: Game, me: Me): Promise<Net> {
    const room = await realtime().createRoom('world', { createOptions: { maxPlayers: MAX_PLAYERS } });
    const n = new Net(room, me);
    n.attach(game);
    await n.show(true);
    return n;
  }
  /** Host: list or unlist this world for players on the same Wi-Fi. */
  async show(on: boolean) {
    if (this.isGuest || !this.room.announce) { this.shown = false; this.canShow = false; return; }
    try { await this.room.announce(on, this.me.name); this.shown = on; }
    catch (e) { this.shown = false; if (/unknown action/i.test(String((e as Error)?.message))) this.canShow = false; }
  }
  /** Join a friend's world: resolves when the host has sent it (or null if it didn't come). */
  static async join(code: string, me: Me, nearby = false, key = ''): Promise<{ net: Net; save: WorldSave; edits: Record<string, string> }> {
    const room = await realtime().joinRoomByCode(code);
    const n = new Net(room, me);
    n.myKey = KEY_RE.test(key) ? key : '';
    const got = await new Promise<{ save: WorldSave; edits: Record<string, string> } | null>(res => {
      n.worldDone = res;
      // k: 1 = "I have a player key": a newer host asks for it in a private message ('kq') before sending the
      // world, and the key goes back to the host alone ('key'). The hello itself goes to everyone, so no key in it.
      n.send('hello', { name: me.name, color: me.color, via: nearby ? 'nearby' : 'code', ...(n.myKey ? { k: 1 } : {}) });
      // a join from the Wi-Fi list waits for the host to say yes
      setTimeout(() => res(null), nearby ? 60000 : 25000);
    });
    if (!got) {
      n.room.leave();
      if (n.denied) throw new Error('Your friend said not right now.');
      throw new Error(nearby ? 'Your friend didn\'t answer. Ask them to tap ✓ to let you in.' : 'The world didn\'t arrive. Check the code and that your friend\'s game is open.');
    }
    return { net: n, ...got };
  }
  attach(game: Game) {
    this.game = game;
    game.net = this;
    game.world.isGuest = this.isGuest;
    game.ents.puppet = this.isGuest;
    this.ownColor = game.settings.color;
    for (const m of this.early.splice(0)) this.recv(m);
    this.lookKey = ''; // the outfit goes out on the next tick
    this.fixColor();
    this.refreshNames();
  }
  /** The colour picked in Settings, given back when you leave (fixColor may lend you another one). */
  private ownColor = -1;
  /** Two players with the same colour: the host keeps theirs, otherwise the one whose id sorts first does, and
   *  the other takes the first free colour for this visit (everyone runs the same rule, so it settles at once). */
  private fixColor() {
    const g = this.game;
    if (!g || this.ended) return;
    const mine = this.me.color, myId = this.room.playerId, taken = new Set<number>();
    let yield_ = false;
    for (const p of this.room.players) {
      if (p.id === myId) continue;
      const c = this.names.get(p.id)?.color;
      if (c === undefined) continue;
      taken.add(c);
      if (c === mine && this.isGuest && (p.id === this.hostId || (this.hostId && p.id < myId))) yield_ = true;
    }
    if (!yield_) return;
    const free = COLORS.findIndex((_, i) => !taken.has(i));
    if (free < 0) return;
    this.me.color = free; g.settings.color = free; g.handKey = -1;
    this.lookKey = '';
    this.send('me', this.meMsg());
    g.ui.toast(`A friend already has your colour, so you're ${COLOR_NAMES[free]} in this world.`);
    this.onStatus?.();
  }
  /** Who we are: name, colour and (newer games) what we look like; older games ignore the look. */
  private meMsg(): Me {
    const g = this.game;
    const look = g ? appearanceOf(g.settings.look, COLORS[this.me.color] ?? COLORS[0], g.inv.wear, g.inv.armor) : this.me.look;
    return look ? { name: this.me.name, color: this.me.color, look } : { name: this.me.name, color: this.me.color };
  }
  private lookKey = '';
  private lookT = 0;

  get code() { return this.room.roomCode; }
  /** This player's id in the room (carts.ts says who rides which cart by it). */
  get myId() { return this.room.playerId; }
  get count() { return this.room.players.length; }

  private send(kind: string, data: unknown, to?: string) {
    if (this.ended) return;
    this.room.send(to ? { type: 'up', kind, data, to } : { type: 'up', kind, data });
  }

  // ---------------------------------------------------------------- every frame
  tick(dt: number) {
    const g = this.game;
    if (!g || this.ended) return;
    this.editT += dt; this.posT += dt; this.timeT += dt; this.mobT += dt; this.stateT += dt;
    if (this.edits.length && this.editT > 0.1) this.flush();
    // a change of clothes, hair or armour: tell everyone
    this.lookT += dt;
    if (this.lookT > 1) {
      this.lookT = 0;
      const me = this.meMsg(), key = me.look?.join(',') ?? '';
      if (key !== this.lookKey) { this.lookKey = key; this.send('me', me); }
    }
    // a friend in another world than the host runs that world's creatures themselves
    if (this.isGuest) { const host = g.dim === this.hostDim; if (g.ents.puppet !== host) { g.ents.clear(); g.ents.puppet = host; } }
    if (this.posT > 0.15) {
      this.posT = 0;
      const r = (v: number) => Math.round(v * 100) / 100;
      // 8th and 9th numbers (newer games): the horse you're riding and its heading (horses.ts)
      const p = [r(g.body.x), r(g.body.y), r(g.body.z), r(g.yaw), r(g.pitch), g.inv.held?.id ?? 0, g.dim, ...(g.horses.riding ? g.horses.posExtra() : g.boats.posExtra())]; // (or the boat you're in: boats.ts)
      const s = p.join(',');
      if (s !== this.lastPos) { this.lastPos = s; this.send('pos', p); }
    }
    if (!this.isGuest) {
      if (this.timeT > 4) { this.timeT = 0; this.send('time', [g.time, g.day, g.save.info.mode, g.save.info.difficulty, ...g.weather.toJSON()]); }
      if (this.mobT > 0.25 && this.count > 1) { this.mobT = 0; const near = g.playerSpots(); this.send('mobs', g.dim ? { d: g.dim, m: g.ents.mobList(near) } : g.ents.mobList(near)); }
    } else if (this.stateT > 8) {
      this.stateT = 0;
      this.send('state', g.snapshot().player, this.hostId || undefined);
    }
  }
  edit(x: number, y: number, z: number, id: number, meta: number) {
    const dim = this.game?.dim ?? 0;
    if (dim !== this.editsDim) { this.flush(); this.editsDim = dim; }
    if (this.edits.length < 6000) this.edits.push(x, y, z, id, meta);
  }
  /** Sends the unsent edits now (the overworld's as a plain list, as older games expect). */
  flush() {
    if (this.edits.length) this.send('edit', this.editsDim ? { d: this.editsDim, e: this.edits } : this.edits);
    this.edits = []; this.editT = 0;
  }
  /** Paint or wallpaper on one side of a block (`World.setDeco`): [x, y, z, face, value, dim]. The edits go
   *  first, so a block placed and painted at once arrives before its paint. Older games ignore 'deco'. */
  deco(x: number, y: number, z: number, face: number, v: number) {
    this.flush();
    this.send('deco', [x, y, z, face, v, this.game?.dim ?? 0]);
  }
  hurtOther(id: string, dmg: number, m: Mob) { this.send('hurt', [dmg, m.body.x, m.body.z], id); }
  hitMob(m: Mob, dmg: number) { this.send('hit', [m.id, dmg], this.hostId || undefined); }
  /** [kind, x, y, z, shorn]: a 5th number (newer games) says a sheared sheep, so no wool. */
  loot(to: string, m: Mob) { this.send('loot', [MOB_KINDS.indexOf(m.kind), m.body.x, m.body.y, m.body.z, m.shorn ? 1 : 0], to); }
  /** Guest: tell the host you sheared its sheep (older hosts ignore this; the wool is already yours). */
  shear(m: Mob) { this.send('shear', [m.id], this.hostId || undefined); }
  /** Guest: you fed one of the host's animals (farming.ts; older hosts ignore it). */
  feed(m: Mob, item: number) { this.send('feed', [m.id, item], this.hostId || undefined); }
  entity(key: string) { const e = this.game?.world.entities.get(key) ?? null; this.send('ent', [key, e, this.game?.dim ?? 0]); }
  /** Castles (castle.ts): archers' arrows, claiming, conquering. */
  castle(data: unknown) { this.send('castle', data); }
  emote(i: number) { this.send('emote', i); this.showEmote(this.room.playerId, i); }
  /** Horses (horses.ts): a guest's tap goes to the host; the host answers one friend or tells everyone. */
  horse(d: unknown, to?: string) { this.send('horse', d, to ?? (this.isGuest ? this.hostId || undefined : undefined)); }
  /** Pets (pets.ts): like horse. */
  pet(d: unknown, to?: string) { this.send('pet', d, to ?? (this.isGuest ? this.hostId || undefined : undefined)); }
  /** Boats (boats.ts): a guest puts a boat down or breaks one; the host does it. Older hosts ignore it. */
  boat(d: unknown) { if (this.isGuest) this.send('boat', d, this.hostId || undefined); }
  /** Carts (carts.ts): the host's list goes to everyone; a guest's taps go to the host. Older games ignore 'cart'. */
  cart(d: unknown, to?: string) { this.send('cart', d, to ?? (this.isGuest ? this.hostId || undefined : undefined)); }

  // ---------------------------------------------------------------- incoming
  private recv(raw: unknown) {
    const m = asMsg(raw);
    if (!m) return;
    const g = this.game;
    if (m.kind === 'deny') { if (this.isGuest && !g) { this.denied = true; this.end('denied'); } return; }
    if (m.kind === 'kq') {
      // the host asks for our player key: it goes to the host alone (while joining, the one asking is the host)
      if (this.isGuest && this.myKey && (g ? m.from === this.hostId : !this.hostId || m.from === this.hostId)) this.send('key', this.myKey, m.from);
      return;
    }
    if (!g && !['world', 'me', 'time'].includes(m.kind)) { if (this.early.length < 5000) this.early.push(m); return; }
    // the host only listens to players it has let in
    if (!this.isGuest && m.kind !== 'hello' && m.kind !== 'me' && m.kind !== 'key' && !this.welcomed.has(m.from)) return;
    const d = m.data;
    switch (m.kind) {
      case 'me': {
        const o = d as Me;
        const look = cleanAppearance((o as Me)?.look) ?? undefined;
        this.names.set(m.from, { name: cleanName(o?.name), color: num(o?.color, 0, COLORS.length - 1) ?? 0, look });
        const other = g?.others.get(m.from);
        if (other && look) restyle(other.group, look);
        this.refreshNames();
        this.fixColor();
        this.onStatus?.();
        break;
      }
      case 'hello': {
        // someone new: tell them who we are and where we stand
        this.lastPos = ''; this.send('me', this.meMsg());
        if (!this.isGuest && g) {
          const o = d as { name?: unknown; color?: unknown; via?: string; k?: number };
          const who: Me = { name: cleanName(o?.name), color: num(o?.color, 0, COLORS.length - 1) ?? 0 };
          this.names.set(m.from, who);
          this.refreshNames();
          const via = o?.via === 'nearby' ? 'nearby' : 'code';
          // a newer game has a player key: ask for it privately first (older games are kept by name; no answer
          // in 5 s, the same)
          if (o?.k === 1 && !this.welcomed.has(m.from) && !this.keys.has(m.from)) {
            if (!this.keyWait.has(m.from)) {
              this.keyWait.set(m.from, { via, t: setTimeout(() => { if (this.keyWait.delete(m.from)) this.admit(m.from, via); }, 5000) });
              this.send('kq', 1, m.from);
            }
            break;
          }
          this.admit(m.from, via);
        }
        break;
      }
      case 'key': {
        // a guest's player key, sent to the host alone, and only taken while we're waiting for it
        const w = this.keyWait.get(m.from);
        if (this.isGuest || !g || !w) break;
        clearTimeout(w.t); this.keyWait.delete(m.from);
        // (a key someone here is already using is not taken: they're kept by name instead)
        if (typeof d === 'string' && KEY_RE.test(d) && ![...this.keys.values()].includes(d)) this.keys.set(m.from, d);
        this.admit(m.from, w.via);
        break;
      }
      case 'world': this.gotWorld(m.from, d); break;
      case 'pos': this.gotPos(m.from, d); break;
      case 'edit': {
        if (!g) break;
        const o = d as { d?: number; e?: unknown };
        const list = Array.isArray(d) ? d : Array.isArray(o?.e) ? o.e : null;
        const dim = Array.isArray(d) ? 0 : num(o?.d, 0, 2);
        if (!list || dim === null) break;
        this.inWorld(dim, w => {
          for (let i = 0; i + 4 < list.length; i += 5) {
            const x = num(list[i]), y = num(list[i + 1], 0, H - 1), z = num(list[i + 2]), id = num(list[i + 3], 0, 255), meta = num(list[i + 4], 0, 255);
            if (x === null || y === null || z === null || id === null || meta === null) continue;
            w.applyEdit(x, y, z, id, meta);
          }
        });
        break;
      }
      case 'deco': {
        if (!Array.isArray(d) || !g) break;
        const x = num(d[0]), y = num(d[1], 0, H - 1), z = num(d[2]), f = num(d[3], 0, 5), v = num(d[4], 0, 0xfff), dim = num(d[5] ?? 0, 0, 2);
        if (x === null || y === null || z === null || f === null || v === null || dim === null) break;
        this.inWorld(dim, w => w.setDeco(x, y, z, f, v));
        break;
      }
      case 'ent': {
        if (!Array.isArray(d) || typeof d[0] !== 'string' || !g) break;
        const e = d[1] as BlockEntity | null, key = d[0], dim = num(d[2] ?? 0, 0, 2);
        if (dim === null) break;
        this.inWorld(dim, w => { if (e && (e.kind === 'chest' || e.kind === 'furnace')) w.entities.set(key, e); else w.entities.delete(key); });
        break;
      }
      case 'go': {
        // a friend stepped through a portal: send them that world
        const dim = num(d, 0, 2);
        if (this.isGuest || !g || dim === null) break;
        this.dims.set(m.from, dim);
        void this.sendDim(m.from, dim);
        break;
      }
      case 'dimw': this.gotDim(d); break;
      case 'time':
        if (this.isGuest && Array.isArray(d) && g) {
          const t = num(d[0], 0, 1), day = num(d[1], 0);
          if (t !== null) g.time = t;
          if (day !== null) g.day = day;
          if (d[2] === 'creative' || d[2] === 'survival') { if (g.save.info.mode !== d[2]) g.setMode(d[2]); }
          if (d[3] === 'peaceful' || d[3] === 'easy' || d[3] === 'normal') g.save.info.difficulty = d[3];
          const wk = num(d[4], 0, 2), wl = num(d[5], 0, 3600);
          if (wk !== null) g.weather.set(wk, wl ?? undefined);
        }
        break;
      case 'mobs': {
        if (!this.isGuest || !g) break;
        const o = d as { d?: number; m?: unknown };
        const list = Array.isArray(d) ? d : o?.m, dim = Array.isArray(d) ? 0 : num(o?.d, 0, 2);
        if (Array.isArray(list) && dim === g.dim && g.ents.puppet) g.ents.applyMobs(list as number[][]);
        break;
      }
      case 'hit': {
        if (this.isGuest || !Array.isArray(d) || !g) break;
        const mob = g.ents.mobs.find(x => x.id === d[0]);
        const dmg = num(d[1], 0, 100);
        if (!mob || dmg === null) break;
        mob.hp -= dmg; mob.hurt = 0.3; mob.flee = 4;
        const o = g.others.get(m.from);
        if (o) { const dx = mob.body.x - o.tx, dz = mob.body.z - o.tz, l = Math.hypot(dx, dz) || 1; mob.body.vx = dx / l * 7; mob.body.vz = dz / l * 7; mob.body.vy = 5; }
        g.mobDamaged(mob, m.from);
        break;
      }
      case 'shear': {
        if (this.isGuest || !Array.isArray(d) || !g) break;
        const mob = g.ents.mobs.find(x => x.id === d[0]);
        if (mob && mob.kind === 'sheep' && !mob.shorn) { setShorn(mob, true); mob.regrow = REGROW; }
        break;
      }
      case 'feed': {
        if (this.isGuest || !Array.isArray(d) || !g) break;
        const mob = g.ents.mobs.find(x => x.id === d[0]), item = num(d[1], 0, 4095);
        if (mob && item !== null) g.farming.fedBy(mob, item);
        break;
      }
      case 'loot': {
        if (!Array.isArray(d) || !g) break;
        const kind = MOB_KINDS[d[0] as number], x = num(d[1]), y = num(d[2]), z = num(d[3]);
        if (kind && x !== null && y !== null && z !== null && (!g.creative || MOBS[kind].hostile)) g.ents.dropLoot(kind, x, y, z, d[4] === 1);
        break;
      }
      case 'hurt': {
        if (!Array.isArray(d) || !g) break;
        const dmg = num(d[0], 0, 20), x = num(d[1]), z = num(d[2]);
        if (dmg === null || x === null || z === null) break;
        const fake = { body: { x, z } } as unknown as Mob;
        g.hurtFrom(dmg, fake);
        break;
      }
      case 'state':
        if (!this.isGuest && g && d && typeof d === 'object') {
          g.save.guests = g.save.guests ?? {};
          g.save.guests[this.keyOf(m.from)] = { ...(d as PlayerSave), nm: this.rawName(m.from) };
        }
        break;
      case 'castle': if (g) g.castles.onNet(d, this.nameOf(m.from), this.names.get(m.from)?.color ?? 0, !this.isGuest); break;
      case 'horse': g?.horses.recv(m.from, d); break;
      case 'pet': g?.pets.recv(m.from, d); break;
      case 'boat': g?.boats.recv(m.from, d); break;
      case 'cart': g?.carts.recv(m.from, d); break;
      case 'emote': { const i = num(d, 0, PHRASES.length - 1); if (i !== null) this.showEmote(m.from, i); break; }
      case 'left': this.gone(m.from); break;
    }
  }

  /** Host: a hello (and its key, if any) is in: let them in, or (from the Wi-Fi list) ask first. */
  private admit(id: string, via: string) {
    const g = this.game;
    if (this.isGuest || !g || this.ended) return;
    // from the Wi-Fi list: anyone on the same internet could see it, so the host says yes first
    if (via === 'nearby' && !this.welcomed.has(id)) {
      if (!this.asking.has(id)) { const who = this.names.get(id) ?? { name: 'Friend', color: 0 }; this.asking.set(id, who); this.onAsk?.(id, this.nameOf(id)); sfx.pop(); }
      return;
    }
    this.letIn(id);
  }
  /** Host: send the world to a player and start listening to them. */
  letIn(id: string) {
    const g = this.game;
    if (this.isGuest || !g || this.ended) return;
    this.asking.delete(id);
    const first = !this.welcomed.has(id);
    this.welcomed.add(id);
    if (first) this.adopt(id);
    this.sendWorld(id);
    if (first) { g.ui.toast(`${this.nameOf(id)} joined your world!`); sfx.levelUp(); }
    this.onStatus?.();
  }
  /** Host: say no to a player from the Wi-Fi list. */
  refuse(id: string) {
    this.asking.delete(id);
    this.send('deny', 1, id);
    this.onStatus?.();
  }

  /** What a player is called on screen (two with the same name: "Sunny Fox" and "Sunny Fox 2"). */
  nameOf(id: string) { return this.display.get(id) ?? this.names.get(id)?.name ?? 'Friend'; }
  /** The name a player picked (the same for two players with the same name). */
  rawName(id: string) { return id === this.room.playerId ? this.me.name : this.names.get(id)?.name ?? 'Friend'; }
  /** Your own name on screen. */
  get myName() { return this.nameOf(this.room.playerId); }
  /** Host: who a player is for keeping things (their saved things, pets' and horses' owner): '' = you (the host),
   *  their private player key, or (older games without one) their name. Never sent to anyone. */
  keyOf(id: string): string {
    if (id === this.room.playerId && !this.isGuest) return '';
    return this.keys.get(id) ?? this.rawName(id);
  }
  /** Host: the player here now who is kept under this owner key, if any ('' = you). */
  idForKey(k: string): string {
    if (!k) return this.isGuest ? '' : this.room.playerId;
    for (const p of this.room.players) if (p.id !== this.room.playerId && this.welcomed.has(p.id) && this.keyOf(p.id) === k) return p.id;
    return '';
  }
  /** Host: what to call an owner key on screen: the player's name now if they're here, else the name they had last. */
  nameForKey(k: string): string {
    const id = this.idForKey(k);
    // (an older game, kept by name, knows its pets by its own name, so it gets that, not "Sunny Fox 2")
    if (id) return this.keys.has(id) ? this.nameOf(id) : this.rawName(id);
    if (!k) return this.myName;
    const nm = this.game?.save.guests?.[k]?.nm;
    return nm ? cleanName(nm) : k.includes(' ') ? cleanName(k) : 'a friend';
  }
  /** Same name, told apart: everyone runs the same rule (the host first, then the room's list in order: the
   *  server's join order), so every screen agrees. Display only; nobody's name is changed. */
  private refreshNames() {
    const order: string[] = [];
    const host = this.isGuest ? this.hostId : this.room.playerId;
    if (host) order.push(host);
    for (const p of this.room.players) if (!order.includes(p.id)) order.push(p.id);
    if (!order.includes(this.room.playerId)) order.push(this.room.playerId);
    const used = new Map<string, number>();
    this.display.clear();
    for (const id of order) {
      if (id !== this.room.playerId && !this.names.has(id)) continue;
      const n = this.rawName(id), k = (used.get(n) ?? 0) + 1;
      used.set(n, k);
      this.display.set(id, k > 1 ? `${n} ${k}` : n);
    }
    const g = this.game;
    if (g) for (const [id, o] of g.others) {
      const n = this.nameOf(id);
      if (o.name !== n) { o.name = n; if (!o.label.classList.contains('talk')) o.label.textContent = n; }
    }
  }
  /** Host: a guest with a player key arrives, and this world kept their things under their name (before keys):
   *  they get them (their saved things, and pets and horses they own). Only when they're the only one here with
   *  that name, so two players with the same name can't take each other's; the first to come alone does. */
  private adopt(id: string) {
    const g = this.game, k = this.keys.get(id);
    if (!g || !k) return;
    const guests = (g.save.guests ??= {});
    if (guests[k]) return;
    const name = this.rawName(id);
    const same = this.room.players.filter(p => p.id !== this.room.playerId && this.names.get(p.id)?.name === name).length;
    if (same !== 1 && !(same === 0 && this.names.get(id)?.name === name)) return;
    let moved = false;
    if (guests[name]) { guests[k] = { ...guests[name], nm: name }; delete guests[name]; moved = true; }
    if (g.horses.rekey(name, k)) moved = true;
    if (g.pets.rekey(name, k)) moved = true;
    if (moved && import.meta.env.DEV) console.info(`GambleCraft: ${name}'s things are now kept under their player key.`);
  }

  private gone(id: string) {
    const g = this.game;
    const w = this.keyWait.get(id);
    if (w) { clearTimeout(w.t); this.keyWait.delete(id); }
    this.dims.delete(id);
    if (this.asking.delete(id)) this.onAsk?.(id, '');
    const o = g?.others.get(id);
    if (o && g) { g.renderer.scene.remove(o.group); o.label.remove(); g.others.delete(id); g.ui.toast(`${this.nameOf(id)} left.`); }
    this.welcomed.delete(id);
    this.keys.delete(id);
    this.names.delete(id);
    this.refreshNames();
    if (this.isGuest && id === this.hostId) this.end('host');
    this.onStatus?.();
  }
  private end(why: string) {
    if (this.ended) return;
    this.ended = true;
    this.onEnd?.(why);
    this.worldDone?.(null);
  }
  leave() {
    if (this.game && this.ownColor >= 0) { this.game.settings.color = this.ownColor; this.game.handKey = -1; }
    if (!this.ended) { if (this.shown) void this.show(false); this.ended = true; this.room.leave(); }
    const g = this.game;
    if (g) {
      for (const o of g.others.values()) { g.renderer.scene.remove(o.group); o.label.remove(); }
      g.others.clear();
      g.net = null;
      g.world.isGuest = false;
      g.ents.puppet = false;
    }
  }

  private gotPos(from: string, d: unknown) {
    const g = this.game;
    if (!g || !Array.isArray(d)) return;
    const [x, y, z, yaw] = [num(d[0]), num(d[1], -100, 300), num(d[2]), num(d[3])];
    if (x === null || y === null || z === null || yaw === null) return;
    let o = g.others.get(from);
    if (!o) {
      const info = this.names.get(from) ?? { name: 'Friend', color: 0 };
      const group = avatar(info.look ?? COLORS[info.color] ?? COLORS[0]);
      g.renderer.scene.add(group);
      const label = document.createElement('div');
      label.className = 'nametag';
      const name = this.nameOf(from);
      label.textContent = name;
      document.getElementById('ui')!.appendChild(label);
      o = { group, x, y, z, yaw, tx: x, ty: y, tz: z, tyaw: yaw, name, label };
      g.others.set(from, o);
    }
    o.tx = x; o.ty = y; o.tz = z; o.tyaw = yaw;
    // which world they're in (older games don't say: the overworld)
    const dim = num(d[6] ?? 0, 0, 2) ?? 0;
    if (o.dim !== dim && o.dim !== undefined) { o.x = x; o.y = y; o.z = z; }
    o.dim = dim;
    if (from === this.hostId) this.hostDim = dim;
    // the horse they're riding, if any (horses.ts seats it under them)
    o.ride = num(d[7] ?? 0, 0) ?? 0; o.rideYaw = num(d[8] ?? 0, -10, 10) ?? 0;
    if (!this.isGuest) this.dims.set(from, dim);
    // what they hold: a shield shows on their left arm
    const held = num(d[5] ?? 0) ?? 0;
    const armL = o.group.getObjectByName('armL');
    const has = o.group.getObjectByName('shield');
    if (armL && (held === I.shield) !== !!has) {
      if (has) { has.parent?.remove(has); ((has as THREE.Mesh).material as THREE.Material).dispose(); }
      else armL.add(heldShield());
    }
    const head = o.group.getObjectByName('head');
    const pitch = num(d[4]);
    if (head && pitch !== null) head.rotation.x = -pitch;
  }

  private showEmote(from: string, i: number) {
    const g = this.game;
    if (!g) return;
    const who = from === this.room.playerId ? 'You' : this.nameOf(from);
    g.ui.toast(`${who}: ${PHRASES[i]}`);
    const o = g.others.get(from);
    if (o) {
      o.label.textContent = `${o.name}: ${PHRASES[i]}`;
      o.label.classList.add('talk');
      setTimeout(() => { o.label.textContent = o.name; o.label.classList.remove('talk'); }, 3500);
    }
    sfx.pop();
  }

  // ---------------------------------------------------------------- sending and receiving the world
  /** A world's edits cut into message-sized parts. */
  private static parts(w: World): string[] {
    const edits: Record<string, string> = {};
    for (const [k, m] of w.edits) if (m.size) edits[k] = packChunk(k, m);
    const blob = JSON.stringify(edits), size = 40000, parts: string[] = [];
    for (let i = 0; i < blob.length; i += size) parts.push(blob.slice(i, i + size));
    if (!parts.length) parts.push('{}');
    return parts;
  }
  /** A friend joining comes back into the world they were in last; new friends start in the overworld
   *  (next to you if you're there, at your bed or the portal you left by if you're not). */
  private async sendWorld(to: string) {
    const g = this.game!;
    const you = g.save.guests?.[this.keyOf(to)] ?? null;
    const dim = you ? (you.dim ?? 0) : 0;
    const s = this.side(dim);
    await s.ready;
    if (this.ended || this.game !== g) return;
    this.dims.set(to, dim);
    const parts = Net.parts(s.world);
    const spot = g.spawn ?? g.save.home ?? null;
    const host = dim === g.dim ? [g.body.x, g.body.y, g.body.z] : dim === 0 && spot ? [spot[0] + 0.5, spot[1], spot[2] + 0.5] : null;
    const info: WorldInfo = { ...g.save.info };
    if (dim) info.dim = dim; else delete info.dim;
    const head = { info, time: g.time, day: g.day, ents: [...s.world.entities.entries()], host, you, total: parts.length, weather: g.weather.toJSON(), castles: g.save.castles };
    this.send('world', { head }, to);
    parts.forEach((p, i) => this.send('world', { i, p }, to));
  }

  // ---------------------------------------------------------------- the other worlds (portal.ts)
  /** Host: a world friends can be in. Your own is the game's; others are loaded from the save on first use. */
  private side(dim: number): { world: World; ready: Promise<void> } {
    const g = this.game!;
    if (dim === g.dim) return { world: g.world, ready: Promise.resolve() };
    let s = this.sides.get(dim);
    if (!s) {
      const w = new World(g.world.seed, g.save.info.flat, dim);
      s = { world: w, ready: loadEdits(g.save.info.id, g.save, w).catch(() => undefined) };
      this.sides.set(dim, s);
    }
    return s;
  }
  /** Does something to the world a message is about: yours now, a friend's (host) when it's loaded, or nothing. */
  private inWorld(dim: number, f: (w: World) => void) {
    const g = this.game!;
    if (dim === g.dim) { f(g.world); return; }
    if (this.isGuest) return; // a world you're not in: the host keeps it
    const s = this.side(dim);
    void s.ready.then(() => { if (this.sides.get(dim) === s) f(s.world); else if (this.game?.dim === dim) f(this.game.world); });
  }
  /** Host: save the worlds friends are in, and forget the ones nobody is in any more. */
  async saveSides() {
    const g = this.game;
    if (!g || this.isGuest) return;
    for (const [dim, s] of [...this.sides]) {
      await s.ready;
      await saveWorld(g.save, s.world);
      if (![...this.dims.values()].includes(dim)) this.sides.delete(dim);
    }
  }
  /** Host: you went through a portal; the world you arrive in may have friends' newer edits in it. */
  hostMoving(from: number, to: number) {
    const g = this.game;
    if (!g) return;
    void from;
    const s = this.sides.get(to);
    if (s) {
      for (const [k, m] of s.world.edits) { g.world.edits.set(k, m); g.world.dirtyEdits.add(k); }
      for (const [k, e] of s.world.entities) g.world.entities.set(k, e);
      this.sides.delete(to);
    }
    this.lastPos = '';
  }
  /** Host: send one friend the edits and chests of a world (they went through a portal). */
  private async sendDim(to: string, dim: number) {
    const g = this.game!;
    const s = this.side(dim);
    await s.ready;
    if (this.ended || this.game !== g) return;
    const parts = Net.parts(s.world);
    this.send('dimw', { head: { dim, ents: [...s.world.entities.entries()], total: parts.length } }, to);
    parts.forEach((p, i) => this.send('dimw', { i, p }, to));
  }
  /** Guests: ask the host for another world (going through a portal). Null if it didn't come. */
  worldOf(dim: number): Promise<{ edits: Record<string, string>; ents: [string, BlockEntity][] } | null> {
    if (!this.isGuest) return Promise.resolve(null);
    this.dimWant?.done(null);
    return new Promise(res => {
      const want = { dim, done: res, head: null, parts: [] as string[] };
      this.dimWant = want;
      this.send('go', dim, this.hostId || undefined);
      setTimeout(() => { if (this.dimWant === want) { this.dimWant = null; res(null); } }, 20000);
    });
  }
  private gotDim(d: unknown) {
    const w = this.dimWant;
    if (!this.isGuest || !w) return;
    const o = d as { head?: { dim: number; ents: [string, BlockEntity][]; total: number }; i?: number; p?: string };
    if (o?.head) { if (o.head.dim !== w.dim) return; w.head = o.head; w.parts = []; }
    else if (typeof o?.i === 'number' && typeof o.p === 'string') w.parts[o.i] = o.p;
    if (!w.head || w.parts.filter(x => x !== undefined).length < w.head.total) return;
    let edits: Record<string, string> = {};
    try { edits = JSON.parse(w.parts.join('')); } catch { edits = {}; }
    this.dimWant = null;
    w.done({ edits, ents: Array.isArray(w.head.ents) ? w.head.ents : [] });
  }
  private gotWorld(from: string, d: unknown) {
    if (!this.isGuest || this.game) return;
    const o = d as { head?: Net['worldHead']; i?: number; p?: string };
    if (o?.head) { this.worldHead = o.head; this.hostId = from; this.worldParts = []; }
    else if (typeof o?.i === 'number' && typeof o.p === 'string') this.worldParts[o.i] = o.p;
    const h = this.worldHead;
    if (!h || this.worldParts.filter(x => x !== undefined).length < h.total) return;
    let edits: Record<string, string> = {};
    try { edits = JSON.parse(this.worldParts.join('')); } catch { edits = {}; }
    const info: WorldInfo = { ...h.info, id: 'guest' };
    // next to the host, or where you were last time; with neither, the game finds a spot itself
    const at = h.host;
    const player: PlayerSave | null = h.you ?? (at ? { x: at[0] + 1, y: at[1] + 0.5, z: at[2], yaw: 0, pitch: 0, health: 20, hunger: 20, flying: false, inv: { slots: [], armor: [], sel: 0 }, spawn: [Math.floor(at[0]), Math.floor(at[1]), Math.floor(at[2])] } : null);
    const save: WorldSave = { info, time: h.time, day: h.day, player, entities: h.ents, regions: [] };
    if (h.weather) save.weather = h.weather;
    if (h.castles && typeof h.castles === 'object') save.castles = h.castles; // which castles are won (castle.ts)
    if (h.you?.home) save.home = h.you.home;
    if (h.you && info.dim) save.realmSpots = { [info.dim]: [Math.floor(h.you.x), Math.floor(h.you.y), Math.floor(h.you.z)] };
    this.worldDone?.({ save, edits });
    this.worldDone = null;
  }
}

export function applyEdits(world: { edits: Map<string, Map<number, number>> }, edits: Record<string, string>) {
  for (const [k, b64] of Object.entries(edits)) { try { world.edits.set(k, unpackChunk(k, b64)); } catch { /* skip a bad chunk */ } }
}
