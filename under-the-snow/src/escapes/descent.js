// THE WAY OUT OF THE DESCENT (levels/raid.js): there is no vehicle. `G.pad` is the wheel that works the
// gate in the snow fence, and the "job" is the mechanic freeing it (raid/descent.js runs it and draws the
// fence). You leave by radio, picked up by a helicopter from the base at the foot of the mountain.
import { G } from '../core/state.js';
import { vis } from '../core/view.js';
import { RAID, drawRaidFlat, drawRaidUp, gateSite, raidMarker } from '../raid/descent.js';
import { ESCAPES } from '../registry.js';

export const descent = {
  id: 'descent', name: 'Radio pickup',
  requires: [],
  tag: 'G', readyText: 'The gate is open: go!',
  winText: 'A military helicopter pulled the two of you out.',
  goText: 'Get everyone down the mountain.',
  job: { label: 'Freeing the gate', total: RAID.gateTime, hear: 1100, guard: 0, performer: 'mech' },
  place: () => gateSite(),
  workSpot: () => ({ x: G.pad.x - 10, y: G.pad.y + 2 }),
  update() {},
  ending: { start() {}, update() {} },
  visible: () => vis(G.pad.x, G.pad.y, 700),
  marker: () => raidMarker(),
  drawFlat: drawRaidFlat, drawUpright: drawRaidUp
};
ESCAPES.descent = descent;
