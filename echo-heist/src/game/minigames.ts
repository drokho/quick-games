/// <reference types="vite/client" />
import Phaser from 'phaser';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';

/**
 * Heist minigames (lockpick, safe, alarm panel, two-dial echo safe). Each one is an overlay scene launched on top
 * of a paused caller; the promise resolves once the player wins, fails or quits.
 */
export type MinigameKind = 'lockpick' | 'safe' | 'panel' | 'echosafe';
export interface MinigameResult {
  ok: boolean;
  ms: number;
}

/** Data handed to the overlay scene (see scenes/minigames/MinigameBase.ts). */
export interface MinigameLaunchData {
  difficulty: 1 | 2 | 3;
  onDone: (ok: boolean) => void;
  seed?: number;
}

export const MINIGAME_KEYS: Record<MinigameKind, string> = { lockpick: 'mg-lockpick', safe: 'mg-safe', panel: 'mg-panel', echosafe: 'mg-echosafe' };

/** Pauses `caller`, launches the minigame scene on top, resumes caller and resolves when done. */
export function startMinigame(caller: Phaser.Scene, kind: MinigameKind, difficulty: 1 | 2 | 3, opts: { seed?: number } = {}): Promise<MinigameResult> {
  return new Promise((resolve) => {
    const key = MINIGAME_KEYS[kind];
    const mgr = caller.game.scene;
    if (!mgr.getScene(key) || mgr.isActive(key) || mgr.isPaused(key)) {
      resolve({ ok: false, ms: 0 });
      return;
    }
    const callerKey = caller.scene.key;
    const t0 = performance.now();
    let open = true;
    // Callers rebuild themselves on resize (scene.restart), which would un-pause them while the
    // minigame is still up; keep them paused until we're done.
    const repause = () => {
      if (open && mgr.isActive(callerKey)) mgr.pause(callerKey);
    };
    caller.events.on(Phaser.Scenes.Events.CREATE, repause);
    const d = Math.max(1, Math.min(3, Math.round(difficulty))) as 1 | 2 | 3;
    const data: MinigameLaunchData = {
      difficulty: d,
      seed: opts.seed,
      onDone: (ok: boolean) => {
        if (!open) return;
        open = false;
        const ms = Math.round(performance.now() - t0);
        // Step outside Phaser's update loop before tearing the overlay down.
        setTimeout(() => {
          caller.events.off(Phaser.Scenes.Events.CREATE, repause);
          mgr.stop(key);
          if (mgr.isPaused(callerKey)) mgr.resume(callerKey);
          resolve({ ok, ms });
        }, 0);
      },
    };
    mgr.pause(callerKey);
    caller.scene.launch(key, data);
    caller.scene.bringToTop(key);
  });
}

export type HapticStyle = 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';
let lastHaptic = 0;
/** Best-effort haptic pulse (no-ops where unsupported). `minGapMs` throttles rapid ticks. */
export function haptic(style: HapticStyle, minGapMs = 0) {
  const now = performance.now();
  if (minGapMs && now - lastHaptic < minGapMs) return;
  lastHaptic = now;
  try {
    const api = RundotGameAPI as unknown as { triggerHapticAsync?: (s: string) => Promise<void> };
    api.triggerHapticAsync?.(style)?.catch?.(() => {});
  } catch {
    /* no haptics here */
  }
}

/**
 * Dev hook: `__mg('safe', 2)` from the browser console launches a minigame over whichever scene
 * is on top. Only installed in dev builds or with `?dev` in the URL.
 */
export function installMinigameDevHook(game: Phaser.Game) {
  const dev = import.meta.env.DEV || /[?&]dev\b/.test(location.search);
  if (!dev) return;
  (window as unknown as { __mg: unknown }).__mg = (kind: MinigameKind, d: 1 | 2 | 3 = 1, seed?: number) => {
    const scenes = game.scene.getScenes(true).filter((s) => !s.scene.key.startsWith('mg-'));
    const top = scenes[scenes.length - 1];
    if (!top) return Promise.resolve({ ok: false, ms: 0 });
    return startMinigame(top, kind, d, { seed }).then((r) => {
      console.log('[minigame]', kind, d, r);
      return r;
    });
  };
}
