// THE LEVELS, in one file each. A level is plain data; startMission(level) in level.js plays it.
// To add one: write levels/<id>.js like level-1.js, import it here and put it in LEVELS. The map
// screen (src/meta/) orders them by `overworld.order`.
import { LEVEL_1 as WALKED_1 } from './level-1.js';
import { LEVEL_2 as WALKED_2 } from './level2.js';
import { LEVEL_3 as WALKED_3 } from './level3.js';
import { LEVEL_4 as WALKED_4 } from './level4.js';
import { LEVEL_5 as WALKED_5 } from './level5.js';
// A level with `ferry.on` is played on the snowmobile (sled/ferry.js): the same level with what its `ferry` lists laid over it,
// and `ferry: true`. `?walk` in the address (the test build and the dev server only; or VITE_WALK=1 for a server) plays them all on foot, as they were.
const dev = import.meta.env.MODE === 'demo' || import.meta.env.DEV, onFoot = dev && (!!import.meta.env.VITE_WALK || (typeof location !== 'undefined' && /[?&]walk\b/.test(location.search)));
const asPlayed = lv => { if (!lv.ferry) return lv; const { on, ...over } = lv.ferry; const { ferry, ...base } = lv; return on && !onFoot ? { ...base, ...over, ferry: true } : base; };
const [LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5] = [WALKED_1, WALKED_2, WALKED_3, WALKED_4, WALKED_5].map(asPlayed);
export { WALKED_1, LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5 };
export const LEVELS = [LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5];
