// Drawing a frame. The ground is drawn squashed (the tilted view), then everything that stands
// up is drawn upright, back to front.
import { drawDusk, drawFlakes, drawParts, drawPops, drawRings, drawSlabs, drawZap } from './fx.js';
import { drawTracker } from './hud.js';
import { drawStickUI, inp } from './input.js';
import { drawRadioFlat, drawRadioUp } from '../escapes/radio.js';
import { drawLossesFlat, drawLossesUp } from '../party/losses.js';
import { G } from './state.js';
import { rand } from './util.js';
import { H, K, S, VH, VW, W, cam, ctx, dpr, snowPattern, vis } from './view.js';
import { drawParty, drawPartyFlat, drawPrints, playerScale } from '../party/player.js';
import { drawTrackedPrints } from '../monsters/tracker.js';
import { MONSTERS } from '../registry.js';
import { drawHutFloor, drawHuts } from '../world/buildings.js';
import { drawBumps, drawBumpsFlat, drawFind } from '../world/bumps.js';
import { drawThrown, drawThrownShadows } from '../world/items.js';
import { drawSceneryShadows, drawSceneryUp } from '../world/props.js';
import { terrainDrawFlat, terrainDrawUp } from '../world/terrain/index.js';

export function draw() {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = '#dfe7ef'; ctx.fillRect(0, 0, W, H);

  const beasts = G.beasts.filter(b => vis(b.x, b.y, 140));
  const shapes = beasts.map(b => [b, MONSTERS[b.type].shape(b)]);
  const huts = G.huts.filter(h => vis(h.x, h.y, 160));
  const padOn = G.escape.visible();

  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * G.shake, rand(-1, 1) * G.shake);

  // ----- everything that lies flat on the snow, drawn squashed -----
  ctx.save();
  ctx.scale(S, S * K);
  ctx.translate(-cam.x, -cam.y);
  ctx.fillStyle = snowPattern; ctx.fillRect(cam.x - 20, cam.y - 20, VW + 40, VH + 40);

  terrainDrawFlat();              // the level's ground, under the footprints
  drawPrints();
  drawLossesFlat();               // blood on the snow, the mark under whoever it's after
  drawRadioFlat();
  drawTrackedPrints();            // the ones a tracker is following, lit red
  if (padOn) G.escape.drawFlat();
  for (const h of huts) drawHutFloor(h);
  drawSceneryShadows();
  drawBumpsFlat();
  for (const b of beasts) MONSTERS[b.type].drawTrail(b);
  drawRings();
  // shadows under the things that stand up
  drawThrownShadows();
  for (const [b, shape] of shapes) MONSTERS[b.type].drawFlat(b, shape);
  const psc = playerScale();
  drawPartyFlat(psc);
  ctx.restore();

  // ----- everything that stands up, drawn upright, back to front -----
  ctx.scale(S, S);
  ctx.translate(-cam.x, -cam.y * K);
  const items = [];
  const put = (y, fn) => items.push({ y, fn });
  drawSceneryUp(put);
  terrainDrawUp(put);
  drawHuts(huts, put);
  if (padOn) G.escape.drawUpright(put);
  drawBumps(put);
  drawThrown(put);
  for (const [b, shape] of shapes) MONSTERS[b.type].drawUpright(b, shape, put);
  drawSlabs(put);
  drawParty(put, psc);
  drawLossesUp(put); drawRadioUp(put);
  if (G.jaws) put(G.jaws.y + 1, () => MONSTERS[G.jaws.type || 'leviathan'].drawCatch(G.jaws));
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.fn();

  // which noise each monster is after while the escape's job is going on
  if (G.mode === 'play' && G.fix.started && !G.fix.ready) for (const b of beasts) MONSTERS[b.type].drawTag(b);
  for (const z of G.zaps) drawZap(z);
  for (const q of G.finds) drawFind(q);
  drawParts();
  drawPops();
  ctx.restore();

  drawFlakes();
  drawDusk();
  drawTracker();
  if (inp.active && G.mode === 'play') drawStickUI();
}
