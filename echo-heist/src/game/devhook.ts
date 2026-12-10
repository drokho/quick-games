import type Phaser from 'phaser';
import { addCash, addEvidence, economy, saveEconomy } from './economy';
import { getProgress, markSeen, saveProgress } from './save';
import { LEVELS } from './levels';
import { devShiftDays } from './daily';
import { openContract, openLetters, openPrequel, openRuth, openTheo } from './hubModals';

/**
 * Dev hook for testing the hub: `__hub.cash(5000)`, `__hub.clear(7)` (first n story jobs at 3 stars),
 * `__hub.evidence('harbor-log')`, `__hub.days(1)` (shift the clock), `__hub.seen('ch4')`, `__hub.go('gus')`.
 * Only installed in dev builds or with `?dev` in the URL.
 */
export function installHubDevHook(game: Phaser.Game) {
  const dev = import.meta.env.DEV || /[?&]dev\b/.test(location.search);
  if (!dev) return;
  const top = () => game.scene.getScenes(true)[0];
  (window as unknown as { __hub: unknown }).__hub = {
    cash: (n: number) => addCash(n),
    clear: (n: number) => {
      LEVELS.slice(0, n).forEach((l) => (getProgress().stars[l.id] = 3));
      markSeen('prologue');
      saveProgress();
    },
    evidence: (id: string) => addEvidence(id),
    days: (n: number) => devShiftDays(n),
    seen: (id: string) => markSeen(id),
    eco: () => economy(),
    save: () => saveEconomy(),
    go: (key: string, data?: object) => top()?.scene.start(key, data),
    modal: (k: 'ruth' | 'letters' | 'theo' | 'prequel' | 'contract') => {
      const s = top();
      if (s) ({ ruth: openRuth, letters: openLetters, theo: openTheo, prequel: openPrequel, contract: openContract })[k](s);
    },
    top: () => top()?.scene.key,
    game,
  };
}
