// AN EASIER START (the owner, 2026-12-29: "make level 1 easier"). Only a level with `ease` in its data has any of this (level 1,
// levels/level-1.js); everywhere else each of these gives back what it was given. The leviathan plays by the same rules as on the
// other levels: it hears the same noise from as far off and charges the exact spot it last heard. What changes is how fast it is,
// how much it hurts, how quickly you get cold, and how far you ride. Two parts:
//   early  nobody is back yet: one slow leviathan that can knock you off and frighten you, but cannot end the mission or take
//          your first passenger; nor can the cold
//   after  the rest of the level, a little harder: still kinder than the others
// `level.easeN` is how many times this level has been lost since it was last beaten (meta/flow.js): each one eases it a little
// more, up to three. The player is never told.
import { G } from '../core/state.js';
import { clamp } from '../core/util.js';

const E = () => (G.level && G.level.ease) || null;
export const eased = () => !!E();
export const easeEarly = () => !!E() && !!G.sled && !G.party.some(f => f.safe) && !G.fix.started && !G.radio;
// a number of the level's: [early, after], or one for both; `each`: x this for every time it has been lost
const get = (k, each = 1) => { const v = E()[k], n = clamp(G.level.easeN || 0, 0, 3); return (Array.isArray(v) ? v[easeEarly() ? 0 : 1] : v) * Math.pow(each, n); };

export const easeCold = rate => (E() && rate < 0 ? rate * get('cold', 0.9) : rate);
// (and beside the way out, for good: "hold out here" has you stand there a minute for the pickup)
export const easeWarm = w => (E() && (easeEarly() || (G.pad && Math.hypot(G.player.x - G.pad.x, G.player.y - G.pad.y) < 300)) ? Math.max(w, E().warmFloor) : w);
export const easeHurt = hp => (E() ? Math.round(get('hurt', 0.9)) : hp);
export const easeHp = hp => (E() && easeEarly() ? Math.max(hp, E().hpFloor) : hp);
export const easeChase = (v, b) => (E() ? v * get('chase', 0.96) * (b.second ? E().second : 1) : v);
export const easeReact = t => (E() ? t + get('react') : t);
export const easeRest = t => (E() ? t * get('rest', 1.1) : t);
export const easeRun = t => (E() ? t * get('run') : t);
export const easeDaze = t => (E() ? t * get('daze', 1.08) : t);
export const easeHold = t => (E() ? E().hold : t);            // seconds before the count starts on a passenger it has hold of
export const easeCocoon = t => (E() ? E().cocoon : t);
export const easeCrash = v => (E() ? get('crashAt') : v);
export const easeJob = t => (E() ? Math.round(t * E().job * Math.pow(0.92, clamp(G.level.easeN || 0, 0, 3))) : t);
