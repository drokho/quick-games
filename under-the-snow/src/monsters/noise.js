// NOISE: what there is to hear. Monsters ask here, so a new kind of monster can listen for
// different things (or not listen at all) without touching the others.
import { G } from '../core/state.js';

export const HEAR_MIN = 90;          // how far off it hears you just above the quiet pace...
export const HEAR_MAX = 340;         // ...and at a full walk
export const HEAR_BOOST = 90;        // ...and this much farther still while a speed boost is on
// Which noise it goes for when it can hear both: yours, if you are nearer to it than the pad is
// times (PULL.base + PULL.loud x how loud you are, 0 to 1). So a run pulls it from farther than a walk.
export const PULL = { base: 0.55, loud: 0.65 };
export const HEAR_PER = 10;          // how much farther it hears you for each person following you

// how many are with you (on a level on the snowmobile, not the ones already back at the way out)
const withYou = () => G.party.reduce((n, f) => n + (f.safe ? 0 : 1), 0);
// how far off a leviathan hears you at that loudness (0 = it can't)
export const hearRange = loud => loud <= 0 ? 0 : HEAR_MIN + (HEAR_MAX - HEAR_MIN) * loud + HEAR_PER * withYou() + (G.boost > 0 ? HEAR_BOOST : 0) + (G.noiseBoost || 0);

// you: how loud (0 = silent), from how far you can be heard, and whether you're digging
export const playerNoise = () => ({ x: G.player.x, y: G.player.y, loud: G.loud, range: hearRange(G.loud), digging: G.digging && !G.inside });
// a thrown noisemaker, stick or a squirrel, if one is making a noise: where, and from how far it draws them
export const lureNoise = () => G.lure ? { x: G.lure.x, y: G.lure.y, range: G.lure.r || lureRange() } : null;
export const lureRange = () => 500 + HEAR_PER * withYou();
// the escape's loud job (the helicopter repair), if it's making a noise right now
export const jobNoise = () => G.fix && G.fix.started && !G.fix.ready && G.fix.on ? { x: G.fix.x, y: G.fix.y, range: G.fix.hear } : null;
// with both to hear, a monster dPlayer from you and dJob from the job goes for you only if you're the nearer, louder noise
export const prefersPlayer = (dPlayer, dJob) => dPlayer < dJob * (PULL.base + PULL.loud * G.loud);
