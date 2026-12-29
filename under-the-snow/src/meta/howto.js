// How to play (#how in index.html), opened from the main menu and from the camp's menu: what it shows follows the save. The
// monsters are named only once you have been on a level with them, and the base and its supply runs only once you live there.
import { $ } from '../core/util.js';
import { mountainClosed } from './raid/state.js';
import { save } from './save.js';

export function fillHow() {
  const lost = mountainClosed(), met = save().met, t = met.includes('tracker'), l = met.includes('lurker');
  $('howLost').hidden = $('howSled').hidden = !lost;
  $('howTracker').hidden = $('howIce').hidden = !t; $('howLurker').hidden = !l; $('howOthers').hidden = t && l;
  $('howText').scrollTop = 0;
}
