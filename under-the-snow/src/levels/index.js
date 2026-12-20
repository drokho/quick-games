// THE LEVELS, in one file each. A level is plain data; startMission(level) in level.js plays it.
// To add one: write levels/<id>.js like level-1.js, import it here and put it in LEVELS. The map
// screen (src/meta/) orders them by `overworld.order`.
import { LEVEL_1 } from './level-1.js';
export { LEVEL_1 };
export const LEVELS = [LEVEL_1];
