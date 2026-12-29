// THE SPEED BAR: a short curved bar on top of Get off, there only while you ride. It fills with how fast you are going out of how
// fast you can go now (a mechanic's tuning, a passenger, bare ice and so on included). Flat out it turns from pale blue to yellow,
// grows thicker and the mark at its end stands up; a speed boost runs on past the mark. It is part of the button (#spd in
// index.html), so it moves, grows and goes left-handed with it (core/layout.js).
import { clean } from './look.js';
import { G } from './state.js';
import { clamp } from './util.js';

export const FULL = 0.965;                       // this much of the top speed counts as flat out
const MARK = 82;                                 // where along the bar (of 100) flat out is; the rest is for a boost
export const flatOut = () => { const s = G.sled; return !!s && s.on && s.v >= (s.max || 1e9) * FULL; };
let was = '', look = 0;
export function gauge() {
  const e = document.getElementById('spd'), s = G.sled, on = clean() && G.mode === 'play' && !!s && s.on && !s.fall;
  const k = on ? clamp(s.v / (s.max || 240), 0, 1.4) : 0, flat = on && flatOut(), past = on && G.boost > 0 ? clamp((s.v / (s.max || 240) - 1) / 0.35, 0, 1) : 0;
  const fill = Math.round((Math.min(1, k / FULL) * MARK + past * (100 - MARK)) / 2) * 2, key = on + ':' + fill + flat + (past > 0);
  // (no room over the button, on a very low screen or where it has been moved to the top: it hangs under it)
  if (on && --look < 0) { look = 30; e.classList.toggle('under', e.parentNode.getBoundingClientRect().top < 108); }
  if (key === was) return; was = key;
  e.style.display = on ? '' : 'none'; if (!on) return;
  e.classList.toggle('flat', flat); e.classList.toggle('past', past > 0);
  e.querySelector('.spFill').style.strokeDasharray = `${fill} 200`;
}
