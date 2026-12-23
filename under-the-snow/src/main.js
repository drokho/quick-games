// Something Under the Snow: the entry point. It sets everything up, shows the title screen and
// plays level 1. The game itself is in core/ (engine), world/, party/, monsters/, escapes/ and
// level.js (a mission); under-the-snow/CLAUDE.md has the map.
import { initAnalytics } from './core/analytics.js';
import './run.js';
import './core/state.js';
import './party/people/index.js';
import './monsters/index.js';
import './escapes/index.js';
import { initAudio } from './core/audio.js';
import { initInput } from './core/input.js';
import { startLoop } from './core/loop.js';
import { initMessages } from './core/messages.js';
import { initSettings } from './core/settings.js';
import { G } from './core/state.js';
import { initTest } from './core/test.js';
import { rand } from './core/util.js';
import { H, W, makeSnowPattern, resize } from './core/view.js';
import { prepareMission } from './level.js';
import { initMonsterArt } from './monsters/art/index.js';
import { LEVEL_1 } from './levels/index.js';
import { initMeta } from './meta/flow.js';
import { initTutorial } from './core/tutorial.js';
import { initWarning } from './meta/warning.js';

initTest();
initMonsterArt();                 // how the monsters look (monsters/art/): replaces their drawing, not what they do
initInput();
initAudio();
initMessages();
initAnalytics();
initMeta();                       // the map, briefings, camp and saving: Start on the title screen goes to them
initSettings();
initTutorial();                   // the first play: the guided run of level 1 (core/tutorial.js)
initWarning();                    // the first thing on every load: "this game is hard"

G.player = null;
resize();
makeSnowPattern();
for (let i = 0; i < 80; i++) G.flakes.push({ x: Math.random() * W, y: Math.random() * H, r: rand(1, 2.6), vx: rand(18, 55), vy: rand(50, 130) });
prepareMission(LEVEL_1);          // laid out behind the title screen; Start plays it
window.addEventListener('resize', resize);
startLoop();
// the sound-waves demo build (VITE_WAVES_DEMO=1 npm run build:demo): straight into level 1, with switches to compare
if (import.meta.env.VITE_WAVES_DEMO) import('./core/waves-demo.js');
// a look at the camp scene and desk panels with made-up data (meta/camp/demo.js): only with ?campdemo in the address
if (/[?&]campdemo\b/.test(location.search)) import('./meta/camp/demo.js');
