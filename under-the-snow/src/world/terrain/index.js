// TERRAIN: what the ground of a level is, beyond plain snow. To add one: write world/terrain/<name>.js
// with an object like lake.js has, ending `TERRAINS.<id> = <object>;`, import it below, and name it
// in a level (`terrain: '<id>'`, with any options in `terrainOpts`). Fields, all optional:
//   layout(start)        after makeMap() has placed everything: reshape the map (G.huts, G.bumps, G.scenery)
//   update(dt)           every frame, right after your steps are worked out (it may change G.loud, G.warm, G.prints)
//   drawFlat()           flat on the ground, under the footprints
//   drawUpright(put)     things that stand up (put(y, fn))
import { G } from '../../core/state.js';
import { TERRAINS } from './registry.js';
import './lake.js';

const here = () => (G.level && TERRAINS[G.level.terrain]) || null;

// (a level on the snowmobile lays its people out round the lake, so the lake's shape comes first: sled/ferry.js)
export function terrainShape(start) { G.lake = null; const t = here(); if (t && t.shape) t.shape(start); }
export function terrainLayout(start) {
  if (!(G.lake && G.lake.fresh)) G.lake = null;
  const t = here(); if (t && t.layout) t.layout(start);
}
export function terrainUpdate(dt) {
  G.noiseBoost = 0;                 // extra distance you're heard from this frame (thin ice cracking, someone shouting)
  const t = here(); if (t && t.update) t.update(dt);
}
export function terrainDrawFlat() { const t = here(); if (t && t.drawFlat) t.drawFlat(); }
export function terrainDrawUp(put) { const t = here(); if (t && t.drawUpright) t.drawUpright(put); }
