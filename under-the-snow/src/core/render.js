// Drawing a frame. The ground is drawn squashed (the tilted view), then everything that stands
// up is drawn upright, back to front.
import { figuresFrame } from '../party/figure.js';
import { drawDusk, drawFlakes, drawParts, drawPops, drawRings, drawSlabs, drawZap } from './fx.js';
import { drawTracker, trackerTop } from './hud.js';
import { genFrame } from '../world/gen.js';
import { drawStickUI, inp } from './input.js';
import { NIGHT, drawNight, drawNightGlows } from './night.js';
import { drawRadioFlat, drawRadioUp } from '../escapes/radio.js';
import { drawAwayCue, drawLossesFlat, drawLossesUp } from '../party/losses.js';
import { drawCocoons, drawCocoonsFlat } from '../world/cocoons.js';
import { G } from './state.js';
import { clean } from './look.js';
import { MOON, drawHeavesFlat, drawHeavesMoon, drawHeavesUp, heaves } from '../monsters/heave.js';
import { rand } from './util.js';
import { K, S, cam, ctx, dpr, drawSnow, vis } from './view.js';
import { drawParty, drawPartyFlat, drawPrints, playerScale } from '../party/player.js';
import { drawTrackedPrints } from '../monsters/tracker.js';
import { MONSTERS } from '../registry.js';
import { drawHark } from '../monsters/leviathan.js';
import { drawHearRings } from '../party/waves.js';
import { drawRaidGoalFlat, drawRaidGoalUp, drawRaidHud } from '../raid/descent.js';
import { drawCampFar, drawCampGlow, drawCampOver } from '../raid/camp.js';
import { drawRideGlow } from '../raid/sleds.js';
import { drawSledGlow, drawSledHud } from '../sled/ride.js';
import { drawHutFloor, drawHuts } from '../world/buildings.js';
import { drawBumps, drawBumpsFlat, drawFind } from '../world/bumps.js';
import { drawThrown, drawThrownShadows } from '../world/items.js';
import { drawSceneryShadows, drawSceneryUp } from '../world/props.js';
import { terrainDrawFlat, terrainDrawUp } from '../world/terrain/index.js';

// `quiet`: the game is stopped for a card, a lesson or a menu. The screen shake is left out then,
// so the picture you read a card over is still (and not frozen part-way through a jolt).
let frameNo = 0;
export function draw(quiet) {
  figuresFrame(); genFrame(++frameNo);
  const sh = quiet ? 0 : G.shake;
  const shx = sh > 0 ? rand(-1, 1) * sh : 0, shy = sh > 0 ? rand(-1, 1) * sh : 0;
  drawSnow(shx, shy);
  drawCampFar(shx, shy);          // the camp in the game's view: the mountain behind the treeline (raid/camp.js)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const beasts = G.beasts.filter(b => vis(b.x, b.y, 140));
  const shapes = beasts.map(b => [b, MONSTERS[b.type].shape(b)]);
  const huts = G.huts.filter(h => vis(h.x, h.y, 160));
  const padOn = G.escape.visible();

  ctx.save();
  if (sh > 0) ctx.translate(shx, shy);

  // ----- everything that lies flat on the snow, drawn squashed -----
  ctx.save();
  ctx.scale(S, S * K);
  ctx.translate(-cam.x, -cam.y);

  terrainDrawFlat();              // the level's ground, under the footprints
  drawPrints();
  drawLossesFlat();               // the marks a struggle leaves, the mark under whoever it's after
  drawRadioFlat();
  drawRaidGoalFlat();             // the descent: where the radio is in range
  drawTrackedPrints();            // the ones a tracker is following, lit red
  if (padOn) G.escape.drawFlat();
  for (const h of huts) drawHutFloor(h);
  drawSceneryShadows();
  drawBumpsFlat();
  drawCocoonsFlat();
  for (const b of beasts) MONSTERS[b.type].drawTrail(b);
  heaves(); drawHeavesFlat();     // where the snow is breaking over something (monsters/heave.js)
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
  drawCocoons(put);
  drawThrown(put);
  for (const [b, shape] of shapes) MONSTERS[b.type].drawUpright(b, shape, put);
  drawSlabs(put);
  drawParty(put, psc);
  drawHeavesUp(put);
  drawLossesUp(put); drawRadioUp(put); drawRaidGoalUp(put);
  if (G.jaws) put(G.jaws.y + 1, () => MONSTERS[G.jaws.type || 'leviathan'].drawCatch(G.jaws));
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.fn();

  for (const z of G.zaps) drawZap(z);
  for (const q of G.finds) drawFind(q);
  drawParts();
  if (!(G.raid && G.raid.cine)) drawPops();      // (no words over the raid's scene)
  ctx.restore();

  drawFlakes();
  // ----- night: the dark with everyone's flashlight cut out of it, then what has to show in the dark -----
  drawNight(shx, shy);
  ctx.save();
  if (sh > 0) ctx.translate(shx, shy);
  ctx.save();
  ctx.scale(S, S * K); ctx.translate(-cam.x, -cam.y);
  if (!(G.raid && G.raid.cine)) drawHearRings();                // the scientist's rings (the ripples of your noise are laid down with the dark: core/night.js)
  if (!(G.raid && G.raid.cine)) drawRings();                    // where a leviathan is charging
  drawTrackedPrints();
  drawRadioFlat();
  for (const [b, shape] of shapes) if (MONSTERS[b.type].drawReach && !(G.raid && G.raid.cine)) MONSTERS[b.type].drawReach(b, shape);
  drawHeavesFlat(MOON);
  ctx.restore();
  ctx.scale(S, S); ctx.translate(-cam.x, -cam.y * K);
  drawHeavesMoon();               // (the broken snow again, by the moon)
  drawNightGlows();
  drawSledGlow();                 // the snowmobile's lamp (sled/ride.js)
  drawRideGlow();                 // the raid: the other machines' lamps (raid/sleds.js)
  drawCampGlow();                 // the camp in the game's view (raid/camp.js): what shows over the dark
  // which noise each monster is after while the escape's job is going on
  if (G.mode === 'play') for (const b of beasts) drawHark(b);
  if (!clean() && G.mode === 'play' && G.fix.started && !G.fix.ready) for (const b of beasts) MONSTERS[b.type].drawTag(b);
  ctx.restore();
  if (!NIGHT.on) drawDusk();
  if (G.raid && G.raid.cine) { drawCampOver(); return; }          // the raid's scene: no arrows, no plates
  drawTracker();
  drawAwayCue(trackerTop);
  drawRaidHud(trackerTop - 34);   // the descent: how far to radio range
  drawSledHud(trackerTop - 46);   // a supply run: what you carry and how far home is
  if (inp.active && G.mode === 'play') drawStickUI();
}
