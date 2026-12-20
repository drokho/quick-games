// THE LEVELS, in one file each. A level is plain data; startMission(level) in level.js plays it.
// To add one: write levels/<id>.js like level-1.js, import it here and put it in LEVELS. The map
// screen (src/meta/) orders them by `overworld.order`.
import { LEVEL_1 } from './level-1.js';
import { LEVEL_2 } from './level2.js';
import { LEVEL_3 } from './level3.js';
import { LEVEL_4 } from './level4.js';
import { LEVEL_5 } from './level5.js';
export { LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5 };
export const LEVELS = [LEVEL_1, LEVEL_2, LEVEL_3, LEVEL_4, LEVEL_5];
