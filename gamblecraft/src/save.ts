// Saving worlds and settings with the game SDK's storage (on F12 that's this device's browser storage).
// Each world keeps: its info (seed, mode, the player), and the blocks you changed, grouped by region.

import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import type { CastleSave } from './castle';
import type { Look } from './clothesData';
import { DECO, packChunk, Slot, unpackChunk, World, BlockEntity } from './world/world';

const store = RundotGameAPI.appStorage;

/** Storage key of a region's edits: the overworld keeps the old `w:<id>:r:<rx>,<rz>`; realms add `:d<dim>`. */
const regionKey = (id: string, dim: number, r: string) => (dim ? `w:${id}:d${dim}:r:${r}` : `w:${id}:r:${r}`);
/** The region list and chests of the dimension a world is in (made on first use for a realm). */
function dimRecord(save: WorldSave, dim: number): { regions: string[]; entities: [string, BlockEntity][] } {
  if (!dim) return save;
  if (!save.realms) save.realms = {};
  return save.realms[dim] ?? (save.realms[dim] = { regions: [], entities: [] });
}

export type Mode = 'survival' | 'creative';
export type Difficulty = 'peaceful' | 'easy' | 'normal';
export interface WorldInfo {
  id: string; name: string; seed: number; mode: Mode; difficulty: Difficulty; flat: boolean;
  created: number; played: number; keepInventory: boolean;
  /** Which world the player is in: absent or 0 the overworld, 1 the Glimmer Realm, 2 the Underglow (realms.ts).
   *  Kept here so friends who join get the same world. */
  dim?: number;
}
export interface PlayerSave {
  x: number; y: number; z: number; yaw: number; pitch: number; health: number; hunger: number; flying: boolean;
  inv: { slots: Slot[]; armor: Slot[]; sel: number; wear?: Slot[] }; spawn: [number, number, number] | null;
  /** The world they're in (absent: the overworld) and the overworld portal they left through (friends' saves). */
  dim?: number; home?: [number, number, number];
  /** Active potion boosts (boosts.ts): [kind, seconds left] and golden hearts left. */
  boosts?: { t: [string, number][]; gold?: number };
  /** Friends' saves only: the name they had last time (labels for their pets and horses while they're away). */
  nm?: string;
}
export interface WorldSave {
  info: WorldInfo; time: number; day: number; player: PlayerSave | null; entities: [string, BlockEntity][]; regions: string[];
  /** Friends who played here, so they get their things back next time: by their device's private player key
   *  (net.ts), or by their name for older games without one (and saves from before keys). */
  guests?: Record<string, PlayerSave>;
  /** [kind, seconds left] (weather.ts); old saves have none and start clear. */
  weather?: [number, number];
  /** The realms' own edited regions and chests, by dimension ("1", "2"). `regions` and `entities` are the overworld's. */
  realms?: Record<string, { regions: string[]; entities: [string, BlockEntity][] }>;
  /** The overworld portal you last left through (to come back out of it). */
  home?: [number, number, number];
  /** Where you arrived in each realm (where you come back after a fall or a faint there). */
  realmSpots?: Record<string, [number, number, number]>;
  /** Village folk by settlement ("s<rx>,<rz>" of its 288-block region): where each one is (villagers.ts). */
  villagers?: Record<string, { p: [number, number, number] }[]>;
  /** The Good Witch's potions sold today, by candy house (witch.ts restocks them each day). */
  witch?: Record<string, { day: number; sold: Record<string, number> }>;
  /** Castles by key (castle.ts): which raiders are beaten for good, and who conquered it. */
  castles?: Record<string, CastleSave>;
  /** Farm animals (farming.ts): [kind, x, y, z, baby seconds left, breeding cooldown, dim]. */
  farm?: { a: [string, number, number, number, number, number, number][] };
  /** Tamed horses (horses.ts): seed (coat, name), where, owner ('' = you), saddle, armour. */
  horses?: import('./horses').HorseSave[];
  /** Tamed pets (pets.ts): kind, seed (coat), where and which world, owner, name, collar, sitting, baby. */
  pets?: import('./pets').PetSave[];
  /** Boats (boats.ts): wood, where, heading, key, and r = 1 for the one you were sitting in. */
  boats?: import('./boats').BoatSave[];
  /** Carts and trains on the Rail Track (carts.ts): each train's cars in order, speed, fuel, who rides. */
  carts?: import('./carts').CartSave;
}

export interface Settings {
  renderDist: number; fancy: boolean; effects: boolean; scale: number; autoScale: boolean; controlSize: number; sensitivity: number;
  invertY: boolean; volume: number; showFps: boolean; autoJump: boolean; fov: number; name: string; color: number;
  /** Off: always clear skies. */
  weather: boolean;
  /** Camera: 0 first person, 1 over the shoulder, 2 front view (looking at you). */
  view: number;
  /** Block texture detail: 'high' 32 px tiles, 'normal' 16 px; 'auto' (or unset) = high with Fancy graphics on a
   *  device that isn't a weak tablet (textures.ts setAtlasRes). */
  texDetail?: 'auto' | 'normal' | 'high';
  /** Boy or girl, skin, hair style and colour (clothesData.ts Look; the wardrobe and the hairdresser change it). */
  look?: Look;
  /** Riding carts round loops: 'roll' (or unset) turns the camera upside down with the cart, 'level' keeps it upright. */
  coasterCam?: 'roll' | 'level';
  /** This device's player key: random, never shown, only ever sent to the host of a world you join (net.ts), which
   *  keeps your things under it. Not personal data; made on first use by `playerKey`. */
  key?: string;
}
/** Old or small tablets (Kindle Fire and the like): touch screens with few cores. */
export const weakDevice = () => matchMedia('(pointer: coarse)').matches && ((navigator.hardwareConcurrency || 4) <= 4 || /Silk|KF[A-Z]{2,4}/.test(navigator.userAgent));
/** Whether blocks get the 32 px textures (see Settings.texDetail). */
export const texHigh = (s: Settings) => s.texDetail === 'high' || (s.texDetail !== 'normal' && s.fancy && !weakDevice());
export const defaultSettings = (): Settings => {
  const touch = matchMedia('(pointer: coarse)').matches;
  const weak = weakDevice();
  return {
    // sun shadows and glow cost a second drawing of the world: computers only, unless switched on
    renderDist: weak ? 3 : touch ? 4 : 6, fancy: !weak, effects: !touch, scale: weak ? 0.75 : 1, autoScale: true, controlSize: 1, sensitivity: 1,
    invertY: false, volume: 0.7, showFps: false, autoJump: touch, fov: 72, name: '', color: 0, weather: true, view: 0, texDetail: 'auto',
  };
};

async function getJSON<T>(key: string): Promise<T | null> {
  try { const s = await store.getItem(key); return s ? (JSON.parse(s) as T) : null; } catch { return null; }
}
async function setJSON(key: string, v: unknown) {
  await store.setItem(key, JSON.stringify(v));
}

export async function loadSettings(): Promise<Settings> {
  return { ...defaultSettings(), ...((await getJSON<Partial<Settings>>('settings')) ?? {}) };
}
export async function saveSettings(s: Settings) {
  try { await setJSON('settings', s); } catch { /* storage full: settings aren't vital */ }
}

/** A player key looks like this (random base36). */
export const KEY_RE = /^[0-9a-z]{12,40}$/;
/** This device's player key, made (and saved) the first time it's wanted. */
export function playerKey(s: Settings): string {
  if (s.key && KEY_RE.test(s.key)) return s.key;
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  s.key = Array.from(b, v => (v % 36).toString(36)).join('');
  void saveSettings(s);
  return s.key;
}

export async function listWorlds(): Promise<WorldInfo[]> {
  const ids = (await getJSON<string[]>('worlds')) ?? [];
  const out: WorldInfo[] = [];
  for (const id of ids) { const w = await getJSON<WorldSave>(`w:${id}`); if (w) out.push(w.info); }
  return out.sort((a, b) => b.played - a.played);
}

export async function loadWorld(id: string): Promise<WorldSave | null> {
  return getJSON<WorldSave>(`w:${id}`);
}
/** Put a world's saved edits back into a fresh World. */
export async function loadEdits(id: string, save: WorldSave, world: World) {
  const rec = dimRecord(save, world.dim);
  for (const r of rec.regions) {
    const reg = await getJSON<Record<string, string>>(regionKey(id, world.dim, r));
    if (!reg) continue;
    // block edits by chunk key, and (newer saves) each chunk's paint and wallpaper under `d:<chunk key>`
    for (const [ck, b64] of Object.entries(reg)) { try { world.edits.set(ck, unpackChunk(ck, b64)); } catch { /* skip a bad chunk */ } }
  }
  for (const [k, e] of rec.entities) world.entities.set(k, e);
}

const regionOf = (ck: string) => { const [x, z] = (ck.startsWith(DECO) ? ck.slice(DECO.length) : ck).split(',').map(Number); return `${Math.floor(x / 8)},${Math.floor(z / 8)}`; };

/** Save the world. Returns false if the device ran out of room. */
export async function saveWorld(save: WorldSave, world: World, all = false): Promise<boolean> {
  try {
    const id = save.info.id, dim = world.dim, rec = dimRecord(save, dim);
    const regions = new Set(rec.regions);
    const touched = new Set<string>();
    for (const ck of all ? world.edits.keys() : world.dirtyEdits) touched.add(regionOf(ck));
    for (const r of touched) {
      const reg: Record<string, string> = {};
      for (const [ck, m] of world.edits) if (regionOf(ck) === r && m.size) reg[ck] = packChunk(ck, m);
      await setJSON(regionKey(id, dim, r), reg);
      regions.add(r);
    }
    world.dirtyEdits.clear();
    rec.regions = [...regions];
    rec.entities = [...world.entities.entries()];
    save.info.played = Date.now();
    await setJSON(`w:${id}`, save);
    const ids = (await getJSON<string[]>('worlds')) ?? [];
    if (!ids.includes(id)) { ids.push(id); await setJSON('worlds', ids); }
    return true;
  } catch {
    return false;
  }
}

export async function deleteWorld(id: string) {
  const save = await loadWorld(id);
  if (save) for (const r of save.regions) await store.removeItem(regionKey(id, 0, r));
  if (save?.realms) for (const [d, rec] of Object.entries(save.realms)) for (const r of rec.regions) await store.removeItem(regionKey(id, Number(d), r));
  await store.removeItem(`w:${id}`);
  const ids = ((await getJSON<string[]>('worlds')) ?? []).filter(x => x !== id);
  await setJSON('worlds', ids);
}

export function newWorldId() {
  return Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}
