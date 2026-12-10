import Phaser from 'phaser';
import RundotGameAPI from '@series-inc/rundot-game-sdk/api';
import '@fontsource/playfair-display/700.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import BootScene from './scenes/BootScene';
import MenuScene from './scenes/MenuScene';
import StoryScene from './scenes/StoryScene';
import TitleScene from './scenes/TitleScene';
import HideoutScene from './scenes/HideoutScene';
import CityScene from './scenes/CityScene';
import CaseBoardScene from './scenes/CaseBoardScene';
import GusScene from './scenes/GusScene';
import GameScene from './scenes/GameScene';
import LockpickScene from './scenes/minigames/LockpickScene';
import SafeScene from './scenes/minigames/SafeScene';
import PanelScene from './scenes/minigames/PanelScene';
import EchoSafeScene from './scenes/minigames/EchoSafeScene';
import { installMinigameDevHook } from './game/minigames';
import { loadProgress } from './game/save';
import { loadEconomy } from './game/economy';
import { loadPrequelOwned } from './game/prequelAccess';
import { loadTester } from './game/tester';
import { loadPremium } from './game/premium';
import { syncTime } from './game/daily';
import { installHubDevHook } from './game/devhook';
import { measure } from './game/view';
import { initAudio, loadAudioSettings, pauseAllAudio, resumeAllAudio } from './game/audio';
import './style.css';

const safeEvent = (name: string) => {
  try {
    RundotGameAPI.analytics.recordCustomEvent(name);
  } catch {
    /* analytics is best-effort */
  }
};

RundotGameAPI.lifecycles.onPause(() => {
  safeEvent('game_paused');
  pauseAllAudio();
});
RundotGameAPI.lifecycles.onResume(() => {
  safeEvent('game_resumed');
  resumeAllAudio();
});
RundotGameAPI.lifecycles.onSleep(() => {
  safeEvent('game_sleep');
  pauseAllAudio();
});
RundotGameAPI.lifecycles.onQuit(() => safeEvent('game_quit'));

async function loadFonts() {
  const fonts = ['700 32px "Playfair Display"', '500 32px "Barlow Condensed"', '600 32px "Barlow Condensed"', '700 32px "Barlow Condensed"'];
  try {
    await Promise.race([Promise.all(fonts.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 2500))]);
  } catch {
    /* fall back to system fonts */
  }
}

async function bootstrap(): Promise<void> {
  await Promise.all([loadProgress(), loadEconomy(), loadPrequelOwned(), loadTester(), loadPremium(), syncTime(), loadFonts(), loadAudioSettings()]);
  const size = measure();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    width: size.w,
    height: size.h,
    parent: 'app',
    backgroundColor: '#07080c',
    scene: [BootScene, MenuScene, StoryScene, TitleScene, HideoutScene, CityScene, CaseBoardScene, GusScene, GameScene, LockpickScene, SafeScene, PanelScene, EchoSafeScene],
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: { antialias: true, mipmapFilter: 'LINEAR_MIPMAP_LINEAR' },
  });

  initAudio(game);
  (window as unknown as { __game: Phaser.Game }).__game = game; // handy for automated checks
  installMinigameDevHook(game); // window.__mg('safe', 2) in dev builds / with ?dev
  installHubDevHook(game); // window.__hub.cash(5000) etc. in dev builds / with ?dev

  // Follow the window: phone rotation, foldable open/close, desktop resizes.
  let timer = 0;
  const onResize = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const s = measure();
      if (s.w !== game.scale.width || s.h !== game.scale.height) game.scale.setGameSize(s.w, s.h);
    }, 120);
  };
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);
  const app = document.getElementById('app');
  if (app && 'ResizeObserver' in window) new ResizeObserver(onResize).observe(app);

  safeEvent('game_loaded');
  try {
    RundotGameAPI.analytics.trackFunnelStep(1, 'game_loaded', 'boot', 1);
  } catch {
    /* best-effort */
  }
}

bootstrap().catch((e) => console.error('[Main] Bootstrap error:', e));
