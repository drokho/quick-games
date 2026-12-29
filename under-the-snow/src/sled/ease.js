// AN EASIER START (the owner, 2026-12-29: "make level 1 easier"). Only a level with `ease` in its data has this (level 1,
// levels/level-1.js); everywhere else each of these gives back what it was given, but for easeWarm's waiting (below). The leviathan plays by the same rules as on the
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
// How cold you can get. On every level: waiting for the helicopter you called, or for the repair (or the digging, or the door) that is
// under way, beside it, the cold cannot end it. "Hold out here" and "keep the leviathans out of the ring" have you wait there for up to a
// minute, and standing still froze you in 11 seconds. Nor can it on a first play before anybody is found: the first card says to be
// quiet, and people stand still. On level 1 also until somebody is back, and anywhere near the way out.
export const WAIT_COLD = { floor: 10, r: 210 };      // (r: from the middle of it: the ring, and where you leave the snowmobile beside it)
const by = (o, r) => !!o && Math.hypot(G.player.x - o.x, G.player.y - o.y) < r;
export const waitingThere = () => !!G.sled && ((!!G.fix.started && !G.fix.ready && by(G.pad, WAIT_COLD.r)) || by(G.radio, WAIT_COLD.r));
export const easeWarm = w => (waitingThere() || (G.tut && !G.tut.seen.rescue) || (E() && (easeEarly() || by(G.pad, 300))) ? Math.max(w, WAIT_COLD.floor) : w);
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
