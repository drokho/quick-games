// THE FIRST PLAY: a guided run of level 1 (the owner's design, 2026-12-21). Start on the main menu
// drops a new player straight onto the mountain, and the game explains itself as things first
// happen: the tracker, the monster, the two tools, the first rescue, the way out, the radio.
//   It is switched on by a level carrying `tutorial: { seen: { step: 1 }, mark(step), practice }`
// (meta/flow.js adds that to level 1 until the save says the intro is done). `G.tut` is its state,
// null in every other mission, and everything here does nothing then.
//   Cards are the game's own message cards (core/messages.js), so the game is stopped while one is
// up. A HOLD is the other way it stops the game: the screen is dimmed and one button is lit; play
// starts again when that button is pressed (or Skip).
import { introStep, track } from './analytics.js';
import { iconEl } from './icons.js';
import './tutorial.css';
import { sfx } from './audio.js';
import { crack, puff } from './fx.js';
import { inp } from './input.js';
import { resetClock } from './loop.js';
import { msgs, note } from './messages.js';
import { fixedStick, stickGeom } from './settings.js';
import { F, G } from './state.js';
import { $, clamp, dist } from './util.js';
import { H, W, onScreen } from './view.js';
import { spawnMonster, wakeIfDue } from '../monsters/index.js';
import { homeWord } from '../sled/ferry.js';
import { HP_MAX, dropping, lampLevel } from '../party/player.js';
import { allFound } from '../party/train.js';
import { hutAt } from '../world/buildings.js';
import { MAP_H, MAP_W } from '../world/map.js';

export const TUT = {
  monsterAfter: 330,      // world units you walk before the monster shows up...
  monsterBy: 520,         // ...or sooner, when you are this near the first person
  showAt: 270,            // how far from you it comes up
  closeAt: 190,           // "the monster gets close": one that is after you, this near
  calmAt: 300,            // the controls card waits until nothing that is after you is this near
  controlsAfter: 4,       // ...and this many seconds of play after the boost lesson
  cardGap: 2500,          // ...and this many ms after the last card closed
  closeGap: 7,            // seconds of play between the noisemaker lesson and the boost lesson
  grace: 1.3,             // seconds nothing can grab you after a hold lets go
  hintWalk: 70,           // the "drag to walk" hint goes once you have walked this far
  creepHint: 12,          // seconds the creeping hint stays
  pulse: 7000,            // ms the other people's arrows pulse once they appear
  coldAt: 42,             // warmth at which the cold is explained
  hurtBy: 40, fightLong: 80   // the radio is explained when the last fight is going badly: health this low, or this many seconds of it
};

// ----- the words (the owner's, with typos fixed) -----
const NUM = ['no', 'one', '2', '3', '4', '5', '6', '7', '8'];
const TEXT = {
  land: n => `You have parachuted onto a mountainside to rescue ${NUM[n] || n} stranded member${n === 1 ? '' : 's'} of a research team. They have lost contact with base camp, but you have a tracker that shows where they are. Go find them, but be careful.`,
  monster: "BE QUIET! The research team is being hunted by a monster that can't see but can hunt through vibrations. They call it the leviathan. You have two tools to help you stay alive.",
  tools: ['These are your two tools.', 'SPEED BOOST: everyone runs for 6 seconds. It is loud.', 'NOISEMAKER: throw it and the leviathan goes for the noise.'],
  noise: "Throw a noisemaker to divert the leviathan's attention away from your footsteps!",
  boost: 'The leviathan is close again. Use a speed boost to outrun it!',
  rescue: (name, the, skill) => `Well done! You found ${name}, ${the}.\n\nTake them with you: they follow right behind you.\n\nWhat ${name} does for you: ${skill}.\n\nNow rescue everyone else. Their trackers are on your screen.`,
  rescueLast: (name, the, skill) => `Well done! You found ${name}, ${the}.\n\nTake them with you: they follow right behind you.\n\nWhat ${name} does for you: ${skill}.`,
  everyone: second => `You found everyone! Now get them out.\n\nThe team's helicopter is on its pad. Its tracker, marked H, is on your screen now: follow it.` + (second ? '\n\nCareful: a second leviathan has just woken up.' : ''),
  fix: (secs, who) => `The helicopter won't start, so ${who} is fixing it. That takes ${secs} seconds of work, and the work is LOUD: the leviathans come for the helicopter.\n\nWhile a leviathan is inside the dashed ring the work stops. Draw it away: walk off and make noise, or throw a noisemaker, then come back. The mechanic stays and keeps working while you are gone.\n\nWatch the repair bar at the top. When it is full, get back to the helicopter.`,
  radio: lead => `${lead}\n\nCall for a pickup and a rescue helicopter comes to a flare about 300m away, 60 seconds later. Every monster hears the call and hunts you the whole way, indoors too. Get to the flare with whoever is with you. Anyone who is not with you stays out here for another try.`,
  radioLead: { fight: "Can't keep the leviathans off the helicopter? There is another way out: the RADIO button.", grounded: who => `${who} has been taken, and nobody else can fly the helicopter. There is another way out: the RADIO button.`, again: 'The helicopter fight went badly last time. Remember there is another way out: the RADIO button.' },
  cocoon: (name, the, secs) => `Someone is alive in there. The leviathans don't eat people. They wrap them up and keep them.\n\nThat is ${name}, ${the}. Stand on the cocoon and keep still, ${secs} seconds in all, to break it open. It is loud, cold work.`,
  heal: packs => `You're hurt.\n\nThe HEAL button uses a health pack: 40 health and some warmth back. You are carrying ${packs}.`,
  cold: "You're getting cold.\n\nStanding still is silent, but it freezes you, and it will not save you from a leviathan that has heard you. Walking warms you up, and so does going into a building. Creeping holds your warmth steady.\n\nIf the warmth bar runs out, you freeze.",
  indoors: "You're indoors. Nothing can hear you or grab you in a building, so it is a place to hide. You warm up in here too, even standing still.\n\nA chest opens when you walk up to it.",
  controls: 'You can change the size and position of the joystick and buttons at any time.\n\nPress the pause button at the top of the screen, then Settings, then Edit layout.',
  controlsFloat: 'You can change the size and position of the buttons at any time, and swap to a joystick that stays in one place.\n\nPress the pause button at the top of the screen, then Settings.',
  // ---- the same, on the snowmobile (a level with `ferry`: sled/ferry.js) ----
  ferry: {
    land: n => `You have parachuted onto a mountainside to rescue ${NUM[n] || n} member${n === 1 ? '' : 's'} of a drilling company's research team.\n\nThe company says there is a snowmobile in the garage close by. Follow the flashing sign to it, and go quietly: something out here hunts by sound.`,
    monster: "BE QUIET! That is the leviathan. The leviathan can't see, but it can feel every loud step.\n\nKeep your thumb close to where you touched and you creep. Creeping is slow, and silent.",
    monsterFixed: "BE QUIET! That is the leviathan. The leviathan can't see, but it can feel every loud step.\n\nPush the joystick only a little and you creep. Creeping is slow, and silent.",
    garage: "The snowmobile! Walk up to it to get on.\n\nPush the way you want to go, and further to go faster. It takes time to turn, so look ahead in the headlight.\n\nThe engine is LOUD. The leviathan will come, but flat out on open snow you are faster than it is.\n\nFollow the flashing sign to the first person. Stop by the door to get off.",
    rescue: (name, the, home) => `Well done! You found ${name}, ${the}.\n\nThe snowmobile takes ONE passenger. Walk back to it and ${name} gets on behind you.\n\nThen follow the yellow sign to the ${home}. With two of you the snowmobile is slower and heavier.`,
    back: (name, home) => `Everyone you bring back waits here, and nothing can reach them.`,
    everyone: second => `Everyone is back! Now get them out.` + (second ? '\n\nCareful: a second leviathan has woken up.' : ''),
    fix: (secs, who) => `The helicopter won't start, so ${who} is fixing it. That takes ${secs} seconds of work, and the work is LOUD: the leviathans come for the helicopter.\n\nWhile a leviathan is inside the dashed ring the work stops. Get on the snowmobile and ride past: the engine draws the leviathan after you. A noisemaker works too.\n\nWhen the repair bar at the top is full, get back to the helicopter.`,
    radio: (lead, home) => `${lead}\n\nCall for a pickup and a rescue helicopter comes to the ${home} 60 seconds later. Every monster hears the call and hunts you the whole time, indoors too. It takes everyone who is back, and whoever is with you. Anyone else stays out here for another try.`,
    noise: 'Throw a noisemaker! The leviathan goes for the rattle, and leaves you alone for a few seconds.',
    hintWalk: 'Drag the joystick to walk. Follow the flashing sign.', hintWalkFloat: 'Touch and drag anywhere to walk. Follow the flashing sign.'
  },
  hintWalk: 'Drag the joystick to walk. Follow the flashing arrow.',
  hintWalkFloat: 'Touch and drag anywhere to walk. Follow the flashing arrow.',
  hintCreep: 'Keep the joystick inside its inner ring to creep. Creeping is silent. A leviathan that hears you comes to the exact spot: creep away from it, do not just stop.',
  hintCreepFloat: 'Keep your thumb inside the inner ring to creep. Creeping is silent. A leviathan that hears you comes to the exact spot: creep away from it, do not just stop.'
};

let hooks = null;                 // { skip(), replay() } from meta/flow.js
export function setTutorialHooks(h) { hooks = h; }
export const replayIntro = () => { if (hooks && hooks.replay) hooks.replay(); };

const now = () => performance.now();
const on = () => !!G.tut;
export const tutActive = on;
const seen = k => !!G.tut.seen[k];
// which steps of the first play are steps of the analytics funnel (noise and boost only when the button was really pressed)
const FUNNEL = { land: 'intro_start', monster: 'intro_monster_seen', rescue: 'intro_first_rescue', everyone: 'intro_everyone_found', fix: 'intro_helipad_reached' };
const fer = () => !!(G.level && G.level.ferry);
const practice = () => !!(G.level.tutorial && G.level.tutorial.practice);
function mark(k) {
  const t = G.tut; if (!t || t.seen[k]) return;
  t.seen[k] = 1;
  if (FUNNEL[k] && !practice()) introStep(FUNNEL[k]);
  if (G.level.tutorial && G.level.tutorial.mark) G.level.tutorial.mark(k);
}

// ----- starting a mission (called at the end of reset() in level.js) -----
export function resetTutorial() {
  clearScreen();
  const d = G.level && G.level.tutorial;
  if (!d) { G.tut = null; return; }
  const p = G.player;
  const t = G.tut = {
    seen: { ...(d.seen || {}) }, practice: !!d.practice,
    first: null,                 // the one person whose arrow shows until the first rescue
    heldBack: 0,                 // monsters kept off the map until the monster is introduced
    walked: 0, lx: p.x, ly: p.y,
    intro: null,                 // the monster coming up: { m, t }
    hold: null,                  // the game is stopped for one button: { kind, ... }
    toolsAt: -99, noiseAt: -99, // (mission time) when those lessons ended
    padShown: false, padPulse: false, pulseAll: 0,
    kitShown: false, radioShown: false,
    fightT: 0, hint: null, hintUntil: 0, wasInside: null,
    fightBefore: !!(d.seen && d.seen.fightBegun)    // an earlier try got as far as the last fight (and did not get out)
  };
  // who is nearest: their arrow is the only one until someone is found
  if (!t.seen.rescue) {
    // (someone in a hut: the cocoon has its own lesson, when you first come near it)
    let list = G.huts.filter(h => h.role && !h.found);
    if (!list.length) list = (G.cocoons || []).filter(c => !c.freed);
    const from = G.garage || p; list.sort((a, b) => dist(a, from) - dist(b, from));
    t.first = list[0] || null;
  }
  t.padShown = !!t.seen.everyone; t.kitShown = !!t.seen.heal; t.radioShown = !!t.seen.radio;
  // the monster hasn't shown up yet: it comes when you have walked a little (spawned again then)
  if (!t.seen.monster) { t.heldBack = G.beasts.length; G.beasts = []; }
}

// ----- what the rest of the game asks -----
// the tracker (core/hud.js): 'hide', 'pulse' or nothing for a target
export function tutTrack(tg) {
  const t = G.tut; if (!t) return null;
  if (tg.id === 'beast' || tg.id === 'pickup') return null;
  if (tg.id === 'pad') return !t.padShown ? 'hide' : t.padPulse ? 'pulse' : null;
  if (!t.seen.rescue) return t.first && tg.x === t.first.x && tg.y === t.first.y ? 'pulse' : 'hide';
  return now() < t.pulseAll ? 'pulse' : null;
}
// the signs of a level on the snowmobile (sled/arrows.js): 'hide', 'pulse' or nothing
export function tutSign(q) {
  const t = G.tut; if (!t || t.seen.rescue) return null;
  if (q.kind === 'home' || q.kind === 'cabin') return 'hide';
  if (q.kind === 'who') return t.first && t.first.role.id === q.id.slice(4) ? 'pulse' : 'hide';
  return null;
}
// the garage door is up (sled/ferry.js)
export function tutGarage() { const t = G.tut; if (!t || t.seen.garage) return null; mark('garage'); hint(null); return { text: TEXT.ferry.garage, opts: { spot: G.sled, at: 'top' } }; }
// the first person brought in
export function tutBack(name, home) { const t = G.tut; if (!t || t.seen.back) return ''; mark('back'); t.backAt = G.time; return TEXT.ferry.back(name, home); }
// things kept off the screen until they are explained: 'kit' (the Heal button), 'radio', 'dig' (the bump hint), 'woke'
export function tutHides(what) {
  const t = G.tut; if (!t) return false;
  if (what === 'kit') return !t.kitShown;
  if (what === 'radio') return !t.radioShown;
  if (what === 'dig') return !t.seen.rescue;
  if (what === 'woke') return true;
  return false;
}
// the card for someone joining (party/train.js): the first rescue is explained
export function tutJoin(role) {
  const t = G.tut; if (!t || t.seen.rescue) return null;
  const q = (G.level.people || []).find(x => x.type === role.id), name = (q && q.name) || role.name;
  const last = allFound();
  mark('rescue'); t.first = null;
  if (G.sled) G.sled.told.pick = 1;
  if (fer()) return { text: TEXT.ferry.rescue(name, role.the, homeWord()), opts: { at: 'bottom' } };
  return { text: (last ? TEXT.rescueLast : TEXT.rescue)(name, role.the, role.joinText), opts: { live: true, onOpen() { t.pulseAll = now() + 1e9; }, onClose() { if (G.tut) G.tut.pulseAll = now() + TUT.pulse; } } };
}
// the card the first time you come near a cocoon (world/cocoons.js): what a cocoon is, with the cocoon ringed
export function tutCocoon(c) {
  const t = G.tut; if (!t || t.seen.cocoon) return null;
  mark('cocoon');
  const q = (G.level.people || []).find(x => x.type === c.role.id), name = (q && q.name) || c.role.name;
  return { text: TEXT.cocoon(name, c.role.the, 15), opts: { at: () => (onScreen(c.x, c.y)[1] > onScreen(G.player.x, G.player.y)[1] ? 'top' : 'bottom'), spot: c } };
}
// the card once everyone is found (party/train.js)
export function tutEveryone() {
  const t = G.tut; if (!t || t.seen.everyone || G.escape.id !== 'helicopter') { if (t) t.padShown = true; return null; }
  mark('everyone');
  return { text: (fer() ? TEXT.ferry : TEXT).everyone(G.beasts.length > 1), opts: { live: true, onOpen() { t.padShown = true; t.padPulse = true; }, at: awayFrom(G.pad) } };
}
// the card when the mechanic starts on the helicopter (escapes/helicopter.js)
export function tutFixText() {
  const t = G.tut; if (!t || t.seen.fix) return null;
  mark('fix'); mark('fightBegun');
  const q = (G.level.people || []).find(x => x.type === 'mech');
  return (fer() ? TEXT.ferry : TEXT).fix(Math.round(G.fix.total), q && q.name ? `${q.name} the mechanic` : 'the mechanic');
}
// the card when nobody can fly it (escapes/helicopter.js): the radio, with its button lit
export function tutGrounded(who) {
  const t = G.tut; if (!t || t.seen.radio) return null;
  return radioCard(TEXT.radioLead.grounded(who));
}
function radioCard(lead) {
  mark('radio');
  return { text: fer() ? TEXT.ferry.radio(lead, homeWord()) : TEXT.radio(lead), opts: { hi: ['radio'], onOpen() { if (G.tut) G.tut.radioShown = true; const b = $('radio'); if (G.mode === 'play' && !G.radio) b.hidden = false; } } };
}
const say = c => note(c.text, c.opts);

// where a card should sit so it doesn't cover the arrow to a place: the half of the screen away from it, and clear of that edge
function awayFrom(place) {
  return () => {
    const [sx, sy] = onScreen(place.x, place.y), [px, py] = onScreen(G.player.x, G.player.y);
    return (sy > py ? 'top' : 'bottom') + (sx < px ? ' clear-left' : ' clear-right');
  };
}

const LAND_BEAT = 0.2;   // seconds of still picture after landing before the first card
// ----- one step of the game (level.js update, after the monsters have moved) -----
export function updateTutorial(dt) {
  const t = G.tut; if (!t || G.mode !== 'play') return;
  const p = G.player;
  if (dropping()) return;
  // 1. landed: what you are here for, and the one arrow
  // (not until the jolt of touching down has died away, and a beat after: the card stops the game)
  if (!t.seen.land) {
    t.settle = G.shake > 0 ? 0 : (t.settle || 0) + dt; t.waited = (t.waited || 0) + dt;
    if ((t.settle < LAND_BEAT || lampLevel() < 1) && t.waited < 1.5) return;   // and not until your flashlight is on
    mark('land');
    note((fer() ? TEXT.ferry : TEXT).land(G.roles.length), { live: true, at: fer() ? awayFrom(G.garage) : t.first ? awayFrom(t.first) : 'bottom' });
    const W2 = fer() ? TEXT.ferry : TEXT; hint(fixedStick() ? W2.hintWalk : W2.hintWalkFloat, 1e9);
    return;
  }
  // (a second try after the last fight went wrong: the radio is explained on landing)
  if (t.fightBefore && !t.seen.radio && !t.againTold) { t.againTold = true; say(radioCard(TEXT.radioLead.again)); return; }
  t.walked += Math.hypot(p.x - t.lx, p.y - t.ly); t.lx = p.x; t.ly = p.y;
  if (t.hint && t.hintUntil > 1e8 && t.walked > TUT.hintWalk) hint(null);
  if (t.hint && G.time > t.hintUntil) hint(null);

  // 2. the monster shows up, once you have walked a little and well before the first person
  if (!t.seen.monster) {
    if (!t.intro) {
      const nearFirst = !fer() && t.first && dist(p, t.first) < TUT.monsterBy;
      if ((t.walked > (fer() ? 120 : TUT.monsterAfter) || nearFirst || (fer() && G.garage.t > 0 && !G.sled.on)) && !G.inside && !msgs.open && !msgs.queue.length) bringMonster();
    } else {
      const m = t.intro.m; t.intro.t += dt;
      G.safe = Math.max(G.safe, 0.6);                // nothing is caught while it makes its entrance
      if (!m || (m.state === 'listen' && m.st > 0.45) || t.intro.t > 4) {
        mark('monster'); t.intro = null;
        const [sx, sy] = m ? onScreen(m.x, m.y) : [0, 0];
        note(fer() ? (fixedStick() ? TEXT.ferry.monsterFixed : TEXT.ferry.monster) : TEXT.monster, { clear: !!m, at: (sy < H * 0.5 ? 'bottom' : 'top') + (!m ? '' : sx < W / 2 ? ' clear-left' : ' clear-right'), spot: m,
          onClose() { G.safe = Math.max(G.safe, TUT.grace); if (fer()) toolsDone(m); else startHold('tools', m); } });
      }
    }
  } else {
    // 3 and 4. the first two times it gets close: the noisemaker, then the speed boost
    const close = F.nearHunting && F.near < TUT.closeAt && G.safe <= 0 && !G.inside && !G.seize && !msgs.open && !msgs.queue.length;
    if (close && !t.seen.noise && G.time - t.toolsAt > 1.5 && !G.lure && !G.shot) { startHold('noise'); return; }
    if (!fer() && close && t.seen.noise && !t.seen.boost && G.time - t.noiseAt > TUT.closeGap && G.boost <= 0 && !G.lure && !G.shot) { startHold('boost'); return; }
  }

  // things explained the first time they matter (one card each, never on top of another)
  const quiet = !msgs.open && !msgs.queue.length;
  if (quiet && !t.seen.heal && G.hp < HP_MAX && G.safe < 1.2) {
    mark('heal');
    note(TEXT.heal(G.kits), { hi: ['kit'], onOpen() { t.kitShown = true; if (G.mode === 'play') $('kit').hidden = false; } });
    return;
  }
  if (quiet && !t.seen.cold && G.warm <= TUT.coldAt && G.started) { mark('cold'); note(TEXT.cold); return; }
  // every button has been introduced (the boost lesson was the last): say the controls can be moved and resized.
  // Once, at a calm moment, and never straight after another card.
  if (quiet && (fer() ? t.seen.back && t.seen.noise && !(G.sled.on && G.sled.v > 30) : t.seen.boost) && !t.seen.controls && G.started && !t.hold && G.boost <= 0 && !G.seize && !(F.nearHunting && F.near < TUT.calmAt)
    && G.time - (t.boostAt || t.backAt || 0) > TUT.controlsAfter && now() - (t.cardAt || 0) > TUT.cardGap) {
    mark('controls'); note(fixedStick() ? TEXT.controls : TEXT.controlsFloat, { hi: ['pauseBtn'] }); return;
  }
  const inside = G.inside;
  if (quiet && !t.seen.indoors && inside && inside !== t.wasInside && !inside.role) { mark('indoors'); note(TEXT.indoors); }
  t.wasInside = inside;
  if (t.padPulse && (G.atPad || G.fix.started)) t.padPulse = false;
  // 7. the last fight is going badly: the radio
  if (G.fix.started && !G.fix.ready) {
    t.fightT += dt;
    if (quiet && !t.seen.radio && (G.hp <= TUT.hurtBy || t.fightT > TUT.fightLong || (t.fightT > 12 && G.boosts < 1 && G.lures + G.sticks < 1))) say(radioCard(TEXT.radioLead.fight));
  }
}

// The monster's entrance: it comes up from just off to one side, crosses a little of the screen and stops to listen.
function bringMonster() {
  const t = G.tut, p = G.player;
  // a place on the screen, clear of the bars and the buttons, about TUT.showAt from where you will be when it has
  // arrived (you are walking): off to one side of the way you are heading first, never straight ahead of you
  const hd = Math.atan2(p.fy, p.fx), lead = p.moving ? 150 : 0, ax = Math.cos(hd) * lead, ay = Math.sin(hd) * lead;
  let best = null;
  for (const d of [TUT.showAt, TUT.showAt - 50, TUT.showAt - 90]) {
    for (const a of [60, -60, 90, -90, 120, -120, 35, -35, 145, -145, 180]) {
      const r = hd + a * Math.PI / 180, x = p.x + ax + Math.cos(r) * d, y = p.y + ay + Math.sin(r) * d;
      const [sx, sy] = onScreen(x - ax, y - ay);         // (the camera will have moved with you by then)
      if (sx < 36 || sx > W - 36 || sy < 150 || sy > H - 210) continue;
      if (x < 80 || x > MAP_W - 80 || y < 80 || y > MAP_H - 80 || hutAt(x, y)) continue;
      if (G.huts.some(h => Math.hypot(h.x - x, h.y - y) < 130)) continue;
      best = { x, y, r }; break;
    }
    if (best) break;
  }
  if (!best) best = { x: clamp(p.x, 80, MAP_W - 80), y: clamp(p.y - 200, 80, MAP_H - 80), r: -Math.PI / 2 };
  let m = null;
  for (const b of releaseHeld()) {
    if (m || b.type !== 'leviathan') continue;        // (anything else there from the start comes as usual)
    m = b;
    // it starts farther out on the same line and charges in to the place, so it is seen arriving
    const far = 150;
    b.x = clamp(best.x + Math.cos(best.r) * far, 40, MAP_W - 40); b.y = clamp(best.y + Math.sin(best.r) * far, 40, MAP_H - 40);
    b.a = Math.atan2(best.y - b.y, best.x - b.x); b.tx = best.x; b.ty = best.y;
    b.state = 'charge'; b.st = 0; b.sp = 100; b.rest = 6; b.rise = 0.9; b.hist = []; b.trail = [];
  }
  t.intro = { m, t: 0 };
  G.safe = Math.max(G.safe, 0.6);
  if (m) { crack(m.x, m.y, 12, 150); puff(m.x, m.y, 14, 110, 0.6); }
  sfx.wake(); G.shake = Math.max(G.shake, 7);
}
// the monsters the level has from the start, which the intro kept off the map: here they come
function releaseHeld() {
  const t = G.tut, out = [];
  if (!t || !t.heldBack) return out;
  t.heldBack = 0;
  for (const e of G.level.monsters) if (!e.wakeAtPeople) for (let i = 0; i < (e.count || 1); i++) out.push(spawnMonster(e.type, e.far || 1400, e.props));
  return out;
}

// ----- holds: the game stopped with one thing lit -----
const BTN = { noise: 'throw', boost: 'boost' };
function startHold(kind, m) {
  const t = G.tut; if (!t) return;
  if (kind === 'noise' || kind === 'boost') {
    const b = $(BTN[kind]);
    if (!b || b.hidden || (kind === 'noise' && G.belt[0] !== 'noise')) { mark(kind); return; }   // nothing to press: don't stop the game for it
    if (kind === 'noise') { t.sticks = G.sticks; G.sticks = 0; if (G.lures < 1) G.lures = 1; t.had = G.lures; }   // (a noisemaker, not a stick, for the lesson)
    else if (G.boosts < 1) G.boosts = 1;
  }
  t.hold = { kind, at: now(), m };
  inp.active = false; inp.keys.clear();
  paintHold();
}
function endHold(used) {
  const t = G.tut, h = t && t.hold; if (!h) return;
  t.hold = null;
  if (h.kind === 'noise') { G.sticks += t.sticks || 0; t.sticks = 0; mark('noise'); t.noiseAt = G.time; }
  if (h.kind === 'boost') { mark('boost'); t.boostAt = G.time; }
  if ((h.kind === 'noise' || h.kind === 'boost') && !practice()) { if (used) introStep(h.kind === 'noise' ? 'intro_noisemaker_used' : 'intro_boost_used'); else if (!t.skipping) track('intro_skipped', { where: 'step_link', step: h.kind }); }
  // (the monster has finished listening: a beat from now it can hear you again)
  if (h.kind === 'tools') toolsDone(h.m);
  G.safe = Math.max(G.safe, TUT.grace);
  inp.active = false; inp.keys.clear();
  clearHold(); resetClock();
}
function toolsDone(m) {
  const t = G.tut; if (!t) return;
  mark('tools'); t.toolsAt = G.time; hint(fixedStick() ? TEXT.hintCreep : TEXT.hintCreepFloat, G.time + TUT.creepHint);
  if (m) { m.state = 'wander'; m.st = 0; m.rest = 1.1; m.wp = null; }
}
export const tutHold = () => !!(G.tut && G.tut.hold);
// A mission picked up again from its picture (level.js resumeMission): the first play carries on from where the
// picture was taken. Nothing in a picture is ever mid-lesson; clock times in it are from another session.
export function tutResumed() {
  const t = G.tut; if (!t) return;
  if (!G.level.tutorial) { G.tut = null; return; }
  t.hold = null; t.intro = null; t.pulseAll = 0; t.cardAt = now();
  const text = t.hint; t.hint = null;
  if (text) hint(text, t.hintUntil);
}
// a tutorial card that keeps the picture moving behind it (a pulsing arrow), or a hold
export const tutLive = () => !!(G.tut && (G.tut.hold || (msgs.open && msgs.open.live)));

// a press on the dimmed screen (not on the lit button)
function dimPress(e) {
  e.preventDefault(); e.stopPropagation();
  const t = G.tut, h = t && t.hold; if (!h) return;
  if (h.kind === 'tools' && now() - h.at > 450) endHold(false);
}
// keys while a hold is up (core/input.js): the lit button's own key, or Enter / Space to carry on from the tools
export function tutKey(k, press) {
  const t = G.tut, h = t && t.hold; if (!h) return;
  if (h.kind === 'tools') { if ((k === 'Enter' || k === ' ') && now() - h.at > 450) endHold(false); return; }
  if (h.kind === 'noise' && (k === ' ' || k === 'e' || k === '1')) press('noise');
  if (h.kind === 'boost' && k === 'f') press('boost');
}

// ----- every frame, moving or not (core/loop.js) -----
export function tutTick() {
  const t = G.tut;
  if (!t) return;
  if (G.mode !== 'play') { if (t.hold) { t.hold = null; clearHold(); } if (t.hint) hint(null); return; }
  const h = t.hold;
  if (h) {
    // the button was pressed: play starts again
    if (h.kind === 'noise' && (G.shot || G.lure || G.lures < t.had)) endHold(true);
    else if (h.kind === 'boost' && G.boost > 0) endHold(true);
  }
  placeHint();
  placeSpot();
}

// ----- what it puts on the page -----
let dim = null, coach = null, coachText = null, skipBtn = null, hintEl = null, spot = null, lit = [];
function light(ids, look) {
  unlight();
  for (const id of ids) { const e = $(id); if (!e) continue; e.classList.add('tut-hi'); if (look) e.classList.add('tut-look'); lit.push(e); }
}
function unlight() { for (const e of lit) e.classList.remove('tut-hi', 'tut-look'); lit = []; }
function paintHold() {
  const h = G.tut.hold;
  dim.hidden = false; coach.hidden = false;
  coachText.textContent = '';
  if (h.kind === 'tools') {
    light(['boost', 'throw'], true);
    TEXT.tools.forEach((line, i) => { const e = document.createElement(i ? 'span' : 'b'); e.textContent = line; if (i) { e.className = (i === 1 ? 'tb' : 'tn') + ' ti'; e.prepend(iconEl(i === 1 ? 'boost' : 'noise', 20, '')); } coachText.append(e); });
    const go = document.createElement('small'); go.textContent = 'Tap anywhere to carry on.'; coachText.append(go);
    skipBtn.hidden = true;
  } else {
    light([BTN[h.kind]], false);
    const e = document.createElement('b'); e.textContent = h.kind === 'noise' && fer() ? TEXT.ferry.noise : TEXT[h.kind]; coachText.append(e);
    const go = document.createElement('small'); go.textContent = `Tap the flashing ${h.kind === 'noise' ? $('throwLbl').textContent || 'Throw' : 'Boost'} button.`; coachText.append(go);
    skipBtn.hidden = false;
  }
  placeHold();
}
// the words sit just above the lit buttons when there is room; failing that below them, or wherever on the screen is clear of them
function placeHold() {
  if (!lit.length || coach.hidden) return;
  const rs = lit.map(e => e.getBoundingClientRect()).filter(r => r.width);
  const ch = coach.offsetHeight, cw = coach.offsetWidth;
  if (!rs.length) { coach.style.left = (W - cw) / 2 + 'px'; coach.style.top = '110px'; coach.classList.remove('tail'); return; }
  const top = Math.min(...rs.map(r => r.top)), bottom = Math.max(...rs.map(r => r.bottom)), mid = (Math.min(...rs.map(r => r.left)) + Math.max(...rs.map(r => r.right))) / 2;
  const clear = (x, y) => y >= 8 && y + ch <= H - 8 && rs.every(r => x > r.right + 14 || x + cw < r.left - 14 || y > r.bottom + 14 || y + ch < r.top - 14);
  const cx = clamp(mid - cw / 2, 8, W - cw - 8);
  // (if nowhere is clear, a small screen with the buttons moved to its middle, the place that covers least of them: they stay on top and usable)
  const covered = (x, y) => rs.reduce((n, r) => n + Math.max(0, Math.min(x + cw, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(y + ch, r.bottom) - Math.max(y, r.top)), 0);
  const tries = [[cx, top - ch - 22], [cx, bottom + 22], [cx, 110], [cx, H - ch - 16], [cx, (H - ch) / 2], [8, 110], [W - cw - 8, 110], [8, H - ch - 16], [W - cw - 8, H - ch - 16]];
  let spot = tries.find(([x, y]) => clear(x, y));
  if (!spot) spot = tries.filter(([, y]) => y >= 8 && y + ch <= H - 8).sort((a, b) => covered(...a) - covered(...b))[0] || [cx, 110];
  coach.style.left = spot[0] + 'px'; coach.style.top = spot[1] + 'px';
  coach.classList.toggle('tail', spot[1] === top - ch - 22);
  coach.style.setProperty('--tail', clamp(mid - spot[0], 24, cw - 24) + 'px');
}
function clearHold() { if (!dim) return; dim.hidden = true; coach.hidden = true; unlight(); }
function clearScreen() { if (!dim) return; clearHold(); hintEl.hidden = true; spot.hidden = true; }

// a line by the joystick that doesn't stop anything
function hint(text, until) {
  const t = G.tut; if (!t) return;
  t.hint = text; t.hintUntil = until || 0;
  if (!text) { hintEl.hidden = true; return; }
  hintEl.textContent = text; hintEl.hidden = false; placeHint();
}
function placeHint() {
  const t = G.tut; if (!t || !t.hint || hintEl.hidden) return;
  const stop = !!msgs.open || !!t.hold;
  hintEl.classList.toggle('off', stop);
  const g = stickGeom(), w = hintEl.offsetWidth, h = hintEl.offsetHeight;
  let x = (W - w) / 2, y = Math.max(H - 210 - h, Math.round(H * 0.62));   // (floating joystick: low in the middle, clear of the edge arrows and the buttons)
  if (g) { x = clamp(g.cx - w / 2, 8, W - w - 8); y = g.cy - g.r - h - 14; if (y < 120) y = Math.min(H - h - 8, g.cy + g.r + 12); }
  hintEl.style.left = x + 'px'; hintEl.style.top = y + 'px';
}
// the ring round the monster while its card is up
function placeSpot() {
  const m = msgs.open && msgs.open.spot;
  if (!m) { if (!spot.hidden) spot.hidden = true; return; }
  const [sx, sy] = onScreen(m.x, m.y);
  spot.hidden = false;
  spot.style.left = clamp(sx, 40, W - 40) + 'px'; spot.style.top = clamp(sy - 8, 130, H - 60) + 'px';
}
// what a card lights up while it is open (core/messages.js calls these for a card with `hi`)
export function cardOpened(m) {
  if (m && m.hi) {
    light(m.hi, true);
    // the card keeps clear of the button it is about: above it when the button is low on the screen, below it when it is high
    let top = 1e9, bottom = -1e9, left = 1e9, right = -1e9;
    for (const e of lit) { const r = e.getBoundingClientRect(); if (!r.width) continue; top = Math.min(top, r.top - 12); bottom = Math.max(bottom, r.bottom + 12); left = Math.min(left, r.left); right = Math.max(right, r.right); }
    const box = $('msg'), cw = Math.min(360, W - 32) / 2 + 8;
    if (top < 1e8 && right > W / 2 - cw && left < W / 2 + cw) {       // (on a wide screen the button may be off to one side of the card anyway)
      box.classList.add('at-top'); box.classList.remove('at-bottom');
      if ((top + bottom) / 2 > H / 2) { box.style.paddingBottom = Math.round(H - top + 8) + 'px'; if (top - 126 < 300) box.style.paddingTop = '10px'; }
      else box.style.paddingTop = Math.round(bottom + 8) + 'px';
      // (and never runs off the screen: its words scroll if they must)
      const cs = getComputedStyle(box), card = box.querySelector('.msgCard');
      card.style.boxSizing = 'border-box';
      card.style.maxHeight = Math.max(150, Math.floor(H - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom))) + 'px';
    }
  }
  placeSpot();
}
export function cardClosed(m) {
  if (G.tut) G.tut.cardAt = now();
  if (m && m.hi) { unlight(); const box = $('msg'); box.style.paddingTop = box.style.paddingBottom = ''; const card = box.querySelector('.msgCard'); card.style.maxHeight = card.style.boxSizing = ''; }
  if (spot) spot.hidden = true;
}

// "Skip the intro" in the pause menu: everything shows, the monster comes as it would have, and the save is told
export function skipTutorial() {
  const t = G.tut; if (!t) return;
  track('intro_skipped', { where: 'pause_menu' });
  t.skipping = true;
  if (t.hold) endHold(false);
  releaseHeld();
  clearScreen();
  G.tut = null;
  wakeIfDue();
  if (hooks && hooks.skip) hooks.skip();
}

export function initTutorial() {
  const mk = (tag, id, cls) => { const e = document.createElement(tag); e.id = id; if (cls) e.className = cls; e.hidden = true; document.body.append(e); return e; };
  dim = mk('div', 'tutDim');
  spot = mk('div', 'tutSpot'); spot.append(document.createElement('i'));
  coach = mk('div', 'tutCoach'); coach.setAttribute('role', 'dialog'); coach.setAttribute('aria-live', 'assertive');
  coachText = document.createElement('p'); coachText.id = 'tutCoachText'; coach.append(coachText);
  skipBtn = document.createElement('button'); skipBtn.id = 'tutSkip'; skipBtn.textContent = 'Skip'; coach.append(skipBtn);
  hintEl = mk('div', 'tutHint'); hintEl.setAttribute('aria-live', 'polite');
  dim.addEventListener('pointerdown', dimPress);
  window.addEventListener('resize', () => { if (tutHold()) setTimeout(placeHold, 60); });   // (placed once, not every frame: the lit button's beat would make the words bob)
  coach.addEventListener('pointerdown', e => { if (e.target !== skipBtn) dimPress(e); });
  skipBtn.addEventListener('click', () => endHold(false));
  if (window.__test) window.__test.tut = {
    state: () => G.tut, TUT, TEXT, hold: () => (G.tut && G.tut.hold ? G.tut.hold.kind : null), hint: () => (G.tut ? G.tut.hint : null),
    lit: () => lit.map(e => e.id), spot: () => (spot.hidden ? null : spot.getBoundingClientRect().toJSON()), coach: () => (coach.hidden ? null : coach.textContent),
    skip: skipTutorial, bring: bringMonster
  };
}
