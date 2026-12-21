// The monsters' drawing. initMonsterArt() (called from main.js) gives each kind of monster its
// look: it replaces the kind's shape / drawFlat / drawUpright / drawCatch with the ones made
// here and adds drawDrag. What a monster DOES stays in monsters/<id>.js; nothing here changes it.
import { G } from '../../core/state.js';
import { MONSTERS } from '../../registry.js';
import { makeArt } from './creature-art.js';
import { leviathanCfg } from './leviathan-art.js';
import { lurkerCfg, lurkerHide } from './lurker-art.js';
import { pump, stats, waiting } from './sprites.js';
import { trackerCfg } from './tracker-art.js';

function install(id, cfg) {
  const kind = MONSTERS[id];
  if (!kind || kind.art) return;
  const old = { shape: kind.shape, drawFlat: kind.drawFlat, drawUpright: kind.drawUpright, drawCatch: kind.drawCatch };
  const art = makeArt(cfg, old);
  kind.art = art; kind.oldArt = old;
  art.sprites = { pump, stats, waiting };      // for tests: how many pictures are still to make, and what they cost
  kind.shape = art.shape; kind.drawFlat = art.drawFlat; kind.drawUpright = art.drawUpright; kind.drawCatch = art.drawCatch;
  kind.drawDrag = art.drawDrag;
}
export const WARM_EVERY = 30;      // milliseconds between pictures made ahead of time, while no mission is being played
export function initMonsterArt() {
  install('leviathan', leviathanCfg());
  install('tracker', trackerCfg());
  if (!MONSTERS.lurker.art) { install('lurker', lurkerCfg()); lurkerHide(MONSTERS.lurker); }   // (lying in wait it is drawn as a bump)
  // Make the pictures ahead of time, one every WARM_EVERY ms, while the warning, the menu, the map
  // and the briefing are up (nothing else is running then). During a mission whatever is left is
  // made a little at a time by the drawing itself (creature-art.js).
  for (const id of ['leviathan', 'tracker', 'lurker']) MONSTERS[id].art.prewarm();
  const tick = () => { if (!waiting()) return; if (G.mode !== 'play' && G.mode !== 'ending' && G.mode !== 'dying') pump(0); setTimeout(tick, WARM_EVERY); };
  setTimeout(tick, 400);
}
// A monster with someone in its jaws, pulling them away from `from` (you, if left out). Call it
// from an upright piece (inside put). victim: { x, y }; t: seconds it has had them.
export function drawDrag(m, victim, t, from) { const k = MONSTERS[m.type]; if (k && k.drawDrag) k.drawDrag(m, victim, t, from); }
// a big picture of a kind of monster (a canvas): for a briefing or a card
export function monsterPicture(id, px, yaw, jaw) { const k = MONSTERS[id]; return k && k.art ? k.art.master(px, yaw, jaw) : null; }
