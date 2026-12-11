import Phaser from 'phaser';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/**
 * Music + sound effects.
 * - Music tracks crossfade; the gameplay tracks are lazy-loaded so boot stays fast.
 * - Settings (music on/off, sfx on/off) are kept in RUN app storage.
 */
export const SFX = [
  'step',
  'step2',
  'bump',
  'loot',
  'pickpocket',
  'door-open',
  'door-close',
  'plate',
  'alert',
  'caught',
  'dissolve',
  'rewind',
  'undo',
  'restart',
  'tick',
  'escape',
  'click',
  'page',
  'star',
  'sting-win',
  'sting-caught',
  // minigames
  'pin-set',
  'dial-tick',
  'safe-open',
  'power-on',
] as const;
export type SfxKey = (typeof SFX)[number];
export type MusicKey = 'theme' | 'heist-a' | 'heist-b';

const BASE = 'assets/audio/';
const MUSIC_VOL = 0.42;
const VOL: Partial<Record<SfxKey, number>> = {
  step: 0.35,
  step2: 0.35,
  bump: 0.5,
  click: 0.35,
  page: 0.5,
  undo: 0.45,
  plate: 0.6,
  tick: 0.7,
  alert: 0.5,
  escape: 0.55,
  'pin-set': 0.7,
  'dial-tick': 0.6,
  'safe-open': 0.75,
  'power-on': 0.6,
};

const settings = { music: true, sfx: true };
const SETTINGS_KEY = 'echo-heist-audio';

/** Load the sound settings (RUN app storage; browser storage is not allowed). */
export async function loadAudioSettings() {
  try {
    const raw = await Promise.race([RundotGameAPI.appStorage.getItem(SETTINGS_KEY), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
    if (raw) Object.assign(settings, JSON.parse(raw));
  } catch {
    /* defaults */
  }
}
const persist = () => {
  RundotGameAPI.appStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)).catch(() => {});
};

let game: Phaser.Game | null = null;
let current: { key: MusicKey; snd: Phaser.Sound.BaseSound } | null = null;
let wanted: MusicKey | null = null;
const loading = new Set<MusicKey>();

export function preloadAudio(scene: Phaser.Scene) {
  for (const k of SFX) scene.load.audio(k, BASE + k + '.mp3');
  scene.load.audio('theme', BASE + 'theme.mp3');
}

export function initAudio(g: Phaser.Game) {
  game = g;
  g.sound.pauseOnBlur = true;
}

export const audioSettings = () => ({ ...settings });

export function setMusicOn(on: boolean) {
  settings.music = on;
  persist();
  if (!on) {
    current?.snd.stop();
    current?.snd.destroy();
    current = null;
  } else if (wanted) {
    const w = wanted;
    wanted = null;
    playMusic(w);
  }
}

export function setSfxOn(on: boolean) {
  settings.sfx = on;
  persist();
}

/** Play a sound effect. `vary` adds a little pitch randomness so repeats don't sound robotic. */
export function sfx(key: SfxKey, opts: { volume?: number; vary?: number; delay?: number } = {}) {
  if (!game || !settings.sfx || !game.cache.audio.exists(key)) return;
  const vary = opts.vary ?? 0;
  try {
    game.sound.play(key, {
      volume: (opts.volume ?? 1) * (VOL[key] ?? 0.7),
      detune: vary ? (Math.random() * 2 - 1) * vary : 0,
      delay: opts.delay ?? 0,
    });
  } catch {
    /* audio not unlocked yet */
  }
}

/** Switch the background music, crossfading. Loads the track on first use. */
export function playMusic(key: MusicKey, scene?: Phaser.Scene) {
  if (!game) return;
  if (current?.key === key && current.snd.isPlaying) return;
  wanted = key;
  if (!settings.music) return;
  if (!game.cache.audio.exists(key)) {
    if (!scene || loading.has(key)) return;
    loading.add(key);
    const ld = scene.load;
    const onDone = () => {
      loading.delete(key);
      if (wanted === key && game!.cache.audio.exists(key)) {
        wanted = null;
        playMusic(key);
      }
    };
    ld.once(`filecomplete-audio-${key}`, onDone);
    // If the scene ends before the track arrives, let the next scene retry.
    scene.events.once('shutdown', () => {
      ld.off(`filecomplete-audio-${key}`, onDone);
      loading.delete(key);
    });
    ld.audio(key, BASE + key + '.mp3');
    if (!ld.isLoading()) ld.start();
    return;
  }
  wanted = null;
  const old = current;
  const snd = game.sound.add(key, { loop: true, volume: 0 });
  snd.play({ loop: true, volume: 0 });
  (snd as Phaser.Sound.WebAudioSound).setVolume(0);
  current = { key, snd };
  fade(snd, MUSIC_VOL, 1400, undefined, 0);
  if (old) {
    fade(old.snd, 0, 900, () => {
      old.snd.stop();
      old.snd.destroy();
    });
  }
}

/** Duck the music briefly (for stingers). */
export function duckMusic(ms = 2200) {
  if (!current) return;
  const snd = current.snd;
  fade(snd, MUSIC_VOL * 0.25, 150, () => setTimeout(() => current?.snd === snd && fade(snd, MUSIC_VOL, 900), ms));
}

function fade(snd: Phaser.Sound.BaseSound, to: number, ms: number, done?: () => void, fromVol?: number) {
  const s = snd as Phaser.Sound.WebAudioSound;
  const from = fromVol ?? s.volume;
  const t0 = performance.now();
  const stepFn = () => {
    if (!s.manager) return; // destroyed
    const k = Math.min(1, (performance.now() - t0) / ms);
    s.setVolume(from + (to - from) * k);
    if (k < 1) requestAnimationFrame(stepFn);
    else done?.();
  };
  requestAnimationFrame(stepFn);
}

export function pauseAllAudio() {
  game?.sound.pauseAll();
}
export function resumeAllAudio() {
  game?.sound.resumeAll();
}
