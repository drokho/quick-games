// Saving worlds and settings with the game SDK's storage (on F12 that's this device's browser storage).
// Each world keeps: its info (seed, mode, the player), and the blocks you changed, grouped by region.

import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { packEdits, Slot, unpackEdits, World, BlockEntity } from './world/world';

const store = RundotGameAPI.appStorage;

export type Mode = 'survival' | 'creative';
export type Difficulty = 'peaceful' | 'easy' | 'normal';
export interface WorldInfo {
  id: string; name: string; seed: number; mode: Mode; difficulty: Difficulty; flat: boolean;
  created: number; played: number; keepInventory: boolean;
}
export interface PlayerSave {
  x: number; y: number; z: number; yaw: number; pitch: number; health: number; hunger: number; flying: boolean;
  inv: { slots: Slot[]; armor: Slot[]; sel: number }; spawn: [number, number, number] | null;
}
export interface WorldSave {
  info: WorldInfo; time: number; day: number; player: PlayerSave | null; entities: [string, BlockEntity][]; regions: string[];
  /** Friends who played here (by their name), so they get their things back next time. */
  guests?: Record<string, PlayerSave>;
  /** [kind, seconds left] (weather.ts); old saves have none and start clear. */
  weather?: [number, number];
}

export interface Settings {
  renderDist: number; fancy: boolean; effects: boolean; scale: number; autoScale: boolean; controlSize: number; sensitivity: number;
  invertY: boolean; volume: number; showFps: boolean; autoJump: boolean; fov: number; name: string; color: number;
  /** Off: always clear skies. */
  weather: boolean;
}
export const defaultSettings = (): Settings => {
  const touch = matchMedia('(pointer: coarse)').matches;
  const weak = touch && ((navigator.hardwareConcurrency || 4) <= 4 || /Silk|KF[A-Z]{2,4}/.test(navigator.userAgent));
  return {
    // sun shadows and glow cost a second drawing of the world: computers only, unless switched on
    renderDist: weak ? 3 : touch ? 4 : 6, fancy: !weak, effects: !touch, scale: weak ? 0.75 : 1, autoScale: true, controlSize: 1, sensitivity: 1,
    invertY: false, volume: 0.7, showFps: false, autoJump: touch, fov: 72, name: '', color: 0, weather: true,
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
  for (const r of save.regions) {
    const reg = await getJSON<Record<string, string>>(`w:${id}:r:${r}`);
    if (!reg) continue;
    for (const [ck, b64] of Object.entries(reg)) world.edits.set(ck, unpackEdits(b64));
  }
  for (const [k, e] of save.entities) world.entities.set(k, e);
}

const regionOf = (ck: string) => { const [x, z] = ck.split(',').map(Number); return `${Math.floor(x / 8)},${Math.floor(z / 8)}`; };

/** Save the world. Returns false if the device ran out of room. */
export async function saveWorld(save: WorldSave, world: World, all = false): Promise<boolean> {
  try {
    const id = save.info.id;
    const regions = new Set(save.regions);
    const touched = new Set<string>();
    for (const ck of all ? world.edits.keys() : world.dirtyEdits) touched.add(regionOf(ck));
    for (const r of touched) {
      const reg: Record<string, string> = {};
      for (const [ck, m] of world.edits) if (regionOf(ck) === r && m.size) reg[ck] = packEdits(m);
      await setJSON(`w:${id}:r:${r}`, reg);
      regions.add(r);
    }
    world.dirtyEdits.clear();
    save.regions = [...regions];
    save.entities = [...world.entities.entries()];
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
  if (save) for (const r of save.regions) await store.removeItem(`w:${id}:r:${r}`);
  await store.removeItem(`w:${id}`);
  const ids = ((await getJSON<string[]>('worlds')) ?? []).filter(x => x !== id);
  await setJSON('worlds', ids);
}

export function newWorldId() {
  return Date.now().toString(36) + Math.floor(Math.random() * 1e6).toString(36);
}
