// Playing together. One player hosts: their game owns the world (saving, creatures, time of day).
// Friends join with a 6-letter room code. Everyone shares block changes, positions and chest contents
// through the F12 relay. No typing to each other: names are picked from a list, and "talking" is a
// handful of ready-made phrases (it's a kids' game).

import * as THREE from 'three';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { Game } from './game';
import { Mob, MOB_KINDS, MOBS } from './entities';
import { packEdits, unpackEdits, BlockEntity } from './world/world';
import { WorldInfo, WorldSave, PlayerSave } from './save';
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
    return Array.isArray(r) ? r.filter(x => x && typeof x.code === 'string').map(x => ({ code: x.code, host: cleanName(x.host), players: Number(x.players) || 0, maxPlayers: Number(x.maxPlayers) || 4 })) : [];
  } catch (e) { return /unknown action/i.test(String((e as Error)?.message)) ? null : []; }
}

export const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PHRASES = ['Hi! 👋', 'Follow me!', 'Look at this!', 'Help!', 'Nice! ⭐', 'Come here!', 'Wait for me!', 'Bye! 👋'];
export const COLORS = ['#e04848', '#3a7ae0', '#3ab04a', '#f0b020', '#a050e0', '#ff7ab0', '#20b8c0', '#f07a20'];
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
function avatar(color: string): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const part = (c: string | number, w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D = g) => {
    const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: c }));
    m.scale.set(w, h, d); m.position.set(x, y, z); parent.add(m); return m;
  };
  const head = new THREE.Group(); head.position.y = 1.5; head.name = 'head'; g.add(head);
  part(0xf0c8a0, 0.5, 0.5, 0.5, 0, 0.25, 0, head);
  part(0x4a3020, 0.52, 0.14, 0.52, 0, 0.47, 0, head);
  part(0x202028, 0.08, 0.08, 0.02, -0.11, 0.28, -0.26, head); part(0x202028, 0.08, 0.08, 0.02, 0.11, 0.28, -0.26, head);
  part(color, 0.5, 0.75, 0.28, 0, 1.12, 0);
  const limb = (c: string | number, x: number, y: number, h: number, name: string) => {
    const p = new THREE.Group(); p.position.set(x, y, 0); p.name = name; g.add(p);
    part(c, 0.24, h, 0.24, 0, -h / 2, 0, p);
  };
  limb(color, -0.37, 1.48, 0.7, 'armL'); limb(color, 0.37, 1.48, 0.7, 'armR');
  limb(0x3a4a9a, -0.13, 0.75, 0.75, 'legL'); limb(0x3a4a9a, 0.13, 0.75, 0.75, 'legR');
  return g;
}

export interface Me { name: string; color: number }

export class Net {
  room: Room;
  isGuest: boolean;
  game: Game | null = null;
  me: Me;
  names = new Map<string, { name: string; color: number }>();
  private edits: number[] = [];
  private editT = 0; private posT = 0; private timeT = 0; private mobT = 0; private stateT = 0;
  private lastPos = '';
  onStatus: (() => void) | null = null;
  onEnd: ((why: string) => void) | null = null;
  hostId = '';
  /** Guests: messages that came in while the world was still loading. */
  private early: Msg[] = [];
  private worldParts: string[] = [];
  private worldHead: { info: WorldInfo; time: number; day: number; ents: [string, BlockEntity][]; host: [number, number, number]; you: PlayerSave | null; total: number } | null = null;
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

  private constructor(room: Room, me: Me) {
    this.room = room;
    this.me = me;
    this.isGuest = !room.isCreator;
    room.on({
      onMessage: m => this.recv(m),
      onPrivateMessage: m => this.recv(m),
      onPlayerJoined: () => this.onStatus?.(),
      onPlayerLeft: id => this.gone(id),
      onDisconnect: () => this.end('lost'),
    });
    this.send('me', { name: me.name, color: me.color });
  }

  // ---------------------------------------------------------------- starting
  static async host(game: Game, me: Me): Promise<Net> {
    const room = await realtime().createRoom('world', { createOptions: { maxPlayers: 4 } });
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
  static async join(code: string, me: Me, nearby = false): Promise<{ net: Net; save: WorldSave; edits: Record<string, string> }> {
    const room = await realtime().joinRoomByCode(code);
    const n = new Net(room, me);
    const got = await new Promise<{ save: WorldSave; edits: Record<string, string> } | null>(res => {
      n.worldDone = res;
      n.send('hello', { name: me.name, color: me.color, via: nearby ? 'nearby' : 'code' });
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
    for (const m of this.early.splice(0)) this.recv(m);
  }

  get code() { return this.room.roomCode; }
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
    if (this.edits.length && this.editT > 0.1) { this.send('edit', this.edits); this.edits = []; this.editT = 0; }
    if (this.posT > 0.15) {
      this.posT = 0;
      const r = (v: number) => Math.round(v * 100) / 100;
      const p = [r(g.body.x), r(g.body.y), r(g.body.z), r(g.yaw), r(g.pitch), g.inv.held?.id ?? 0];
      const s = p.join(',');
      if (s !== this.lastPos) { this.lastPos = s; this.send('pos', p); }
    }
    if (!this.isGuest) {
      if (this.timeT > 4) { this.timeT = 0; this.send('time', [g.time, g.day, g.save.info.mode, g.save.info.difficulty]); }
      if (this.mobT > 0.25 && this.count > 1) { this.mobT = 0; this.send('mobs', g.ents.mobList()); }
    } else if (this.stateT > 8) {
      this.stateT = 0;
      this.send('state', g.snapshot().player, this.hostId || undefined);
    }
  }
  edit(x: number, y: number, z: number, id: number, meta: number) {
    if (this.edits.length < 6000) this.edits.push(x, y, z, id, meta);
  }
  hurtOther(id: string, dmg: number, m: Mob) { this.send('hurt', [dmg, m.body.x, m.body.z], id); }
  hitMob(m: Mob, dmg: number) { this.send('hit', [m.id, dmg], this.hostId || undefined); }
  loot(to: string, m: Mob) { this.send('loot', [MOB_KINDS.indexOf(m.kind), m.body.x, m.body.y, m.body.z], to); }
  entity(key: string) { const e = this.game?.world.entities.get(key) ?? null; this.send('ent', [key, e]); }
  emote(i: number) { this.send('emote', i); this.showEmote(this.room.playerId, i); }

  // ---------------------------------------------------------------- incoming
  private recv(raw: unknown) {
    const m = asMsg(raw);
    if (!m) return;
    const g = this.game;
    if (m.kind === 'deny') { if (this.isGuest && !g) { this.denied = true; this.end('denied'); } return; }
    if (!g && !['world', 'me', 'time'].includes(m.kind)) { if (this.early.length < 5000) this.early.push(m); return; }
    // the host only listens to players it has let in
    if (!this.isGuest && m.kind !== 'hello' && m.kind !== 'me' && !this.welcomed.has(m.from)) return;
    const d = m.data;
    switch (m.kind) {
      case 'me': {
        const o = d as Me;
        this.names.set(m.from, { name: cleanName(o?.name), color: num(o?.color, 0, COLORS.length - 1) ?? 0 });
        const other = g?.others.get(m.from);
        if (other) other.label.textContent = this.names.get(m.from)!.name;
        this.onStatus?.();
        break;
      }
      case 'hello':
        // someone new: tell them who we are and where we stand
        this.lastPos = ''; this.send('me', { name: this.me.name, color: this.me.color });
        if (!this.isGuest && g) {
          const who: Me = { name: cleanName((d as Me)?.name), color: num((d as Me)?.color, 0, 7) ?? 0 };
          this.names.set(m.from, who);
          // from the Wi-Fi list: anyone on the same internet could see it, so the host says yes first
          if ((d as { via?: string })?.via === 'nearby' && !this.welcomed.has(m.from)) {
            if (!this.asking.has(m.from)) { this.asking.set(m.from, who); this.onAsk?.(m.from, who.name); sfx.pop(); }
            break;
          }
          this.letIn(m.from);
        }
        break;
      case 'world': this.gotWorld(m.from, d); break;
      case 'pos': this.gotPos(m.from, d); break;
      case 'edit': {
        if (!Array.isArray(d) || !g) break;
        for (let i = 0; i + 4 < d.length; i += 5) {
          const x = num(d[i]), y = num(d[i + 1], 0, H - 1), z = num(d[i + 2]), id = num(d[i + 3], 0, 255), meta = num(d[i + 4], 0, 255);
          if (x === null || y === null || z === null || id === null || meta === null) continue;
          g.world.set(x, y, z, id, meta, true);
        }
        break;
      }
      case 'ent': {
        if (!Array.isArray(d) || typeof d[0] !== 'string' || !g) break;
        const e = d[1] as BlockEntity | null;
        if (e && (e.kind === 'chest' || e.kind === 'furnace')) g.world.entities.set(d[0], e); else g.world.entities.delete(d[0]);
        break;
      }
      case 'time':
        if (this.isGuest && Array.isArray(d) && g) {
          const t = num(d[0], 0, 1), day = num(d[1], 0);
          if (t !== null) g.time = t;
          if (day !== null) g.day = day;
          if (d[2] === 'creative' || d[2] === 'survival') { if (g.save.info.mode !== d[2]) g.setMode(d[2]); }
          if (d[3] === 'peaceful' || d[3] === 'easy' || d[3] === 'normal') g.save.info.difficulty = d[3];
        }
        break;
      case 'mobs': if (this.isGuest && Array.isArray(d) && g) g.ents.applyMobs(d as number[][]); break;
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
      case 'loot': {
        if (!Array.isArray(d) || !g) break;
        const kind = MOB_KINDS[d[0] as number], x = num(d[1]), y = num(d[2]), z = num(d[3]);
        if (kind && x !== null && y !== null && z !== null && (!g.creative || MOBS[kind].hostile)) g.ents.dropLoot(kind, x, y, z);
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
          const name = this.nameOf(m.from);
          g.save.guests = g.save.guests ?? {};
          g.save.guests[name] = d as PlayerSave;
        }
        break;
      case 'emote': { const i = num(d, 0, PHRASES.length - 1); if (i !== null) this.showEmote(m.from, i); break; }
      case 'left': this.gone(m.from); break;
    }
  }

  /** Host: send the world to a player and start listening to them. */
  letIn(id: string) {
    const g = this.game;
    if (this.isGuest || !g || this.ended) return;
    this.asking.delete(id);
    const first = !this.welcomed.has(id);
    this.welcomed.add(id);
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

  nameOf(id: string) { return this.names.get(id)?.name ?? 'Friend'; }

  private gone(id: string) {
    const g = this.game;
    this.welcomed.delete(id);
    if (this.asking.delete(id)) this.onAsk?.(id, '');
    const o = g?.others.get(id);
    if (o && g) { g.renderer.scene.remove(o.group); o.label.remove(); g.others.delete(id); g.ui.toast(`${this.nameOf(id)} left.`); }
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
      const group = avatar(COLORS[info.color] ?? COLORS[0]);
      g.renderer.scene.add(group);
      const label = document.createElement('div');
      label.className = 'nametag';
      label.textContent = info.name;
      document.getElementById('ui')!.appendChild(label);
      o = { group, x, y, z, yaw, tx: x, ty: y, tz: z, tyaw: yaw, name: info.name, label };
      g.others.set(from, o);
    }
    o.tx = x; o.ty = y; o.tz = z; o.tyaw = yaw;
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
  private sendWorld(to: string) {
    const g = this.game!;
    const edits: Record<string, string> = {};
    for (const [k, m] of g.world.edits) if (m.size) edits[k] = packEdits(m);
    const blob = JSON.stringify(edits);
    const size = 40000;
    const parts: string[] = [];
    for (let i = 0; i < blob.length; i += size) parts.push(blob.slice(i, i + size));
    if (!parts.length) parts.push('{}');
    const name = this.nameOf(to);
    const you = g.save.guests?.[name] ?? null;
    const head = { info: g.save.info, time: g.time, day: g.day, ents: [...g.world.entities.entries()], host: [g.body.x, g.body.y, g.body.z], you, total: parts.length };
    this.send('world', { head }, to);
    parts.forEach((p, i) => this.send('world', { i, p }, to));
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
    const [hx, hy, hz] = h.host;
    const player: PlayerSave = h.you ?? { x: hx + 1, y: hy + 0.5, z: hz, yaw: 0, pitch: 0, health: 20, hunger: 20, flying: false, inv: { slots: [], armor: [], sel: 0 }, spawn: [Math.floor(hx), Math.floor(hy), Math.floor(hz)] };
    const save: WorldSave = { info, time: h.time, day: h.day, player, entities: h.ents, regions: [] };
    this.worldDone?.({ save, edits });
    this.worldDone = null;
  }
}

export function applyEdits(world: { edits: Map<string, Map<number, number>> }, edits: Record<string, string>) {
  for (const [k, b64] of Object.entries(edits)) { try { world.edits.set(k, unpackEdits(b64)); } catch { /* skip a bad chunk */ } }
}
