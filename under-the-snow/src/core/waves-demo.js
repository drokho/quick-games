// DEMO ONLY (built with VITE_WAVES_DEMO=1): skips the warning, the menu and the intro, starts level 1
// at once, and puts three small switches on the screen: the stick's feel (new / old), and how the
// sound waves are drawn (rings / arcs / off). None of this is in the game's normal builds.
import { play } from '../meta/flow.js';
import { persist, save } from '../meta/save.js';
import { closeWarning } from '../meta/warning.js';
import { LEVELS } from '../levels/index.js';
import { sorted } from '../meta/progress.js';
import { setStickFeel } from '../party/player.js';
import { WAVES } from '../party/waves.js';
import { syncStickSize } from './settings.js';
import { placeLayout } from './layout.js';

const st = document.createElement('style');
st.textContent = `#wd{position:fixed;left:calc(8px + env(safe-area-inset-left));bottom:calc(8px + env(safe-area-inset-bottom));z-index:60;display:flex;flex-direction:column;align-items:flex-start;gap:6px;font:600 11px system-ui,sans-serif;pointer-events:none}
#wd button{pointer-events:auto;border:1px solid rgba(22,32,44,.35);background:rgba(255,255,255,.82);color:#16202c;border-radius:999px;padding:6px 10px;min-height:30px;white-space:nowrap}
#wd button b{color:#1b6b3a}`;
document.head.append(st);
const bar = document.createElement('div'); bar.id = 'wd';
const chip = (label, opts, get, set) => {
  const b = document.createElement('button'); b.type = 'button';
  const paint = () => { b.innerHTML = `${label}: <b>${get()}</b>`; };
  b.addEventListener('click', () => { const i = opts.indexOf(get()); set(opts[(i + 1) % opts.length]); paint(); });
  paint(); bar.append(b);
};
let feel = 'new';
chip('Stick', ['new', 'old'], () => feel, v => { feel = v; setStickFeel(v); syncStickSize(); try { placeLayout(); } catch (e) {} });
chip('Waves', ['rings', 'arcs', 'off'], () => WAVES.style, v => { WAVES.style = v; });
document.body.append(bar);

setTimeout(() => {
  closeWarning(true);
  const s = save(); s.tut = { done: true, seen: {} }; persist();
  play(sorted(LEVELS)[0]);
}, 50);
