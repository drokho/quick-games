// GambleCraft: boots the title screen and runs worlds.

import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import './style.css';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import { Game } from './game';
import { Menus } from './ui/menus';
import { Title } from './ui/title';
import { World } from './world/world';
import { loadEdits, loadSettings, loadWorld, playerKey, Settings, texHigh, WorldInfo, WorldSave } from './save';
import { setAtlasRes } from './textures';
import { setVolume, unlockAudio } from './audio';
import { el } from './ui/hud';
import { Net, applyEdits, MAX_PLAYERS } from './net';
import { lootKeyProblems } from './world/structures';
import { FOLK, FACE_STYLES, getFaceStyle, setFaceStyle as setFolkFaceStyle } from './folklooks';

const app = document.getElementById('ui')!;
let settings: Settings;
let title: Title | null = null;
let game: Game | null = null;
let menus: Menus | null = null;

async function boot() {
  settings = await loadSettings();
  playerKey(settings); // this device's private player key (net.ts), made on first launch
  setVolume(settings.volume);
  // block textures at the chosen detail (Normal on Fast graphics and weak tablets), built between frames while the
  // title shows; a world that starts sooner finishes it first
  void setAtlasRes(texHigh(settings), true);
  if (import.meta.env.DEV) { const bad = lootKeyProblems(); if (bad.length) console.warn('GambleCraft: loot keys that are not items:', bad); }
  showTitle();
  addEventListener('resize', () => game?.resize());
  // save when the app is hidden or closed
  const saveNow = () => { if (game) void game.persist(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  addEventListener('pagehide', saveNow);
  try { RundotGameAPI.lifecycles.onPause(saveNow); } catch { /* not on this platform */ }
  addEventListener('pointerdown', unlockAudio, { once: true });
  addEventListener('keydown', unlockAudio, { once: true });
}

function showTitle() {
  title = new Title(app, settings, { play: (info, isNew) => void startWorld(info, isNew), join: (code, nearby) => joinWorld(code, nearby) });
}

async function joinWorld(code: string, nearby = false) {
  unlockAudio();
  let got: Awaited<ReturnType<typeof Net.join>>;
  try { got = await Net.join(code, { name: settings.name, color: settings.color }, nearby, playerKey(settings)); }
  catch (e) {
    const m = String((e as Error)?.message ?? e);
    if (/said not right now|didn't answer/.test(m)) throw e;
    if (/not.?found|no such|unknown|full|closed/i.test(m)) throw new Error(/full/i.test(m) ? `That world is full (${MAX_PLAYERS} players).` : 'No world has that code. Check the letters with your friend.');
    if (/fetch|network|failed|offline/i.test(m)) throw new Error('Can\'t reach the internet right now.');
    throw new Error(m);
  }
  const { net, save, edits } = got;
  save.info = { ...save.info, id: 'guest' };
  const world = new World(save.info.seed, save.info.flat, save.info.dim ?? 0);
  applyEdits(world, edits);
  runWorld(save, world, false, net);
}

async function startWorld(info: WorldInfo, isNew: boolean) {
  unlockAudio();
  let save: WorldSave | null = isNew ? null : await loadWorld(info.id);
  if (!save) save = { info, time: 0.04, day: 1, player: null, entities: [], regions: [] };
  const world = new World(save.info.seed, save.info.flat, save.info.dim ?? 0);
  if (!isNew) await loadEdits(info.id, save, world);
  runWorld(save, world, isNew, null);
}

function runWorld(save: WorldSave, world: World, isNew: boolean, net: Net | null) {
  title?.destroy(); title = null;

  const canvas = el('canvas', 'game') as HTMLCanvasElement;
  document.body.insertBefore(canvas, app);
  const layer = el('div', 'layer', app);
  game = new Game(canvas, layer, save, world, settings);
  menus = new Menus(game, app);
  game.ui = menus;
  menus.quit = () => void quit();
  menus.endGuest = why => void quit(why);
  if (net) { net.attach(game); menus.wireNet(net); if (game.creative) game.giveCreativeStarter(); }
  game.start();
  if (import.meta.env.DEV) {
    const g = game;
    // __gc.setFaceStyle(n): try the villager face styles (folklooks.ts FACE_STYLES) on everyone out now
    const setFaceStyle = (n: number) => { setFolkFaceStyle(n); g.ents.refreshLooks(FOLK); return FACE_STYLES[getFaceStyle()]; };
    (window as unknown as { __gc: unknown }).__gc = { game, menus, setFaceStyle };
  }
  if (isNew) {
    void game.persist();
    menus.toast(save.info.mode === 'creative' ? 'Creative: tap ▲ twice (or Space twice) to fly!' : 'Hold on a tree to collect wood. Open your bag (•••) to craft!');
  }
  if (net) menus.toast(`You joined ${net.nameOf(net.hostId)}'s world!`);
  else if (!game.input.touch) setTimeout(() => menus?.toast('Click the world to look around. Esc pauses.'), 2800);
}

async function quit(why?: string) {
  if (!game) return;
  const g = game;
  const net = g.net as Net | null;
  const guest = !!net?.isGuest;
  if (!guest) await g.persist();
  net?.leave();
  g.stop();
  g.input.destroy();
  g.ents.clear();
  g.portals.destroy();
  for (const k of [...g.renderer.meshes.keys()]) g.renderer.dropChunk(k);
  g.renderer.detach();
  g.renderer.three.dispose();
  g.renderer.three.forceContextLoss();
  g.renderer.canvas.remove();
  menus?.destroy();
  app.querySelector('.layer')?.remove();
  for (const o of g.others.values()) o.label.remove();
  game = null; menus = null;
  showTitle();
  if (why) title?.message('World closed', why, () => title?.home());
}

void boot();
