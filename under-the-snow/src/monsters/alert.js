// WHICH MONSTERS HAVE AN ARROW at the edge of the screen (core/hud.js on foot, sled/arrows.js on the snowmobile). In the clean look
// (core/look.js) only what is truly coming for you, or for the repair: one that is only wandering has none, so an arrow always
// means something. While you wait for the pickup in the escape none is after you, so there are none.
//   'chase' it is after you     'job' it is on its way to the repair     'tag' a device has hold of it (the ? and the snowflake)
//   'soon'  Ansel hears it: about a second before it would be after you (leviathan.js sets `soon`)
import { clean } from '../core/look.js';
import { G } from '../core/state.js';
import { dist } from '../core/util.js';
import { partyShows } from '../party/train.js';
import { waiting } from '../raid/vigil.js';
import { MONSTERS } from '../registry.js';

export const EARLY = { far: 190, secs: 1, hold: 0.7 };       // how much sooner: this much further off, or this long before its rest is over; and it is not let flicker
export function arrowKind(m) {
  const k = MONSTERS[m.type];
  if (!clean()) return k.marker(m) ? 'old' : null;
  if (waiting()) return null;
  if (m.type === 'giant') return 'chase';
  if (m.hark > 0 || m.slowed > 0) return 'tag';
  if (k.isAttacking(m)) return 'chase';
  if (m.state === 'pad') return dist(m, G.pad) > G.fix.guard ? 'job' : null;
  return m.soon > 0 && partyShows('hearRing') ? 'soon' : null;
}
