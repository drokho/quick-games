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
import { homeWord, rider } from '../sled/ferry.js';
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
  driveHint: 700,         // the driving line goes once you have ridden this far
  doorHint: 520,          // the first person's building this near: how to get off
  signHint: 9,            // seconds the line about the yellow sign stays
  creepRead: 4,           // seconds the creeping line is left to be read before the noisemaker's lesson, unless you are about to be caught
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
  // (short on purpose: the owner, 2026-12-28, "instructions are as simple as possible"; the longer story is in How to play)
  cocoon: name => `${name} is alive in there!\n\nStand still on the cocoon until it breaks.`,
  heal: "You're hurt!\n\nTap HEAL to use a health pack.",
  cold: "You're getting cold!\n\nGo inside a building to warm up.",
  indoors: 'Safe and warm! Nothing can hear you in here.',
  controls: 'You can move and resize the buttons.\n\nTap pause, then Settings.',
  // ---- the same, on the snowmobile (a level with `ferry`: sled/ferry.js) ----
  // One short sentence for one thing, when it is needed. Most of it is the line low on the screen, which stops nothing
  // (guide() below picks it); a card that stops the game is kept for the leviathan and for what can go wrong.
  ferry: {
    land: n => `A drilling team is lost out here. Find all ${n} people.`,                 // (while you hang under the parachute)
    walk: 'Drag anywhere to walk. Follow the sign.', walkFixed: 'Drag the joystick to walk. Follow the sign.',
    monster: "BE QUIET!\n\nThe leviathan can't see, but it can hear you.",
    creep: 'Drag only a little to creep silently.', creepFixed: 'Push the joystick only a little to creep silently.',
    getOn: 'Walk up to the snowmobile to get on.',
    drive: 'Drag to drive. The engine is loud!', driveFixed: 'Push the joystick to drive. The engine is loud!',
    door: 'Stop at the door to get off.', inside: 'Walk inside.',
    pick: name => `You found ${name}! Walk back to the snowmobile.`,
    home: home => `Follow the yellow sign to the ${home}.`,
    crash: 'You crashed! Walk back to the snowmobile.', knocked: 'The leviathan knocked you off! Get back on.',
    wait: (first, home) => `Only one person fits.\n\nTake ${first} to the ${home} first.`,
    safe: (name, left) => `${name} is safe!\n\nNow bring back the other${left === 1 ? '' : ' ' + left}, one at a time.`,
    helps: { sci: n => `${n} hears them coming. The red ! shows up sooner now.`, mech: () => 'The snowmobile is faster now.', pilot: () => 'The helicopter will take less time to fix.', medic: n => `${n} heals you every time you come back.` },
    fix: (who, all) => `${all ? 'Everyone is back!\n\n' : ''}${who} is fixing the helicopter. Keep the leviathans out of the ring!`,
    paused: 'The leviathan stopped the repair!\n\nRide past to lead the leviathan away.',
    self: 'Fix the helicopter yourself!\n\nStand next to it. Tap when the marker is in the green.',
    held: name => `The leviathan has ${name}!\n\nThrow a noisemaker, fast!`,
    taken: name => `The leviathan took ${name} away.\n\n${name} is alive. You can come back for ${name}.`,
    radio: lead => `${lead}\n\nTap RADIO to call another helicopter.`,
    radioLead: { fight: 'Too many leviathans?', grounded: who => `${who} has been taken. Nobody else can fly.`, again: 'Need another way out?' },
    call: secs => `Call a helicopter? It takes ${secs} seconds, and every leviathan will hear.\n\nAnyone you haven't brought back stays here.`,
    noise: 'The leviathan chases noise.'
  },
  hintWalk: 'Drag the joystick to walk. Follow the flashing arrow.',
  hintWalkFloat: 'Touch and drag anywhere to walk. Follow the flashing arrow.',
  hintCreep: 'Push the joystick only a little to creep silently.',
  hintCreepFloat: 'Drag only a little to creep silently.'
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
    tip: null, crept: 0, rode: 0, signT: 0, crash: false, found: '',   // (the line on the snowmobile: guide())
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
// the garage door is up (sled/ferry.js). True the first time: the leviathan leaves you alone while you get on
export function tutGarage() { const t = G.tut; if (!t || t.seen.garage) return false; mark('garage'); return true; }
// the sign over the snowmobile beats while the line on the screen is about it
export const tutSled = () => !!G.tut && G.tut.toSled === true;
// someone brought in: the whole card (null: the game's own)
export function tutBack(role, name, left) {
  const t = G.tut; if (!t || !fer()) return null;
  const first = !t.seen.back; mark('back'); if (first) t.backAt = G.time;
  const h = TEXT.ferry.helps[role.id];
  return first && left ? TEXT.ferry.safe(name, left) : `${name} is safe!` + (h ? '\n\n' + h(name) : '');
}
// The game's own words for things that go wrong, in the first play's short ones (null: say the usual)
export const tutWord = (k, ...a) => { if (!G.tut || !fer()) return null; const q = TEXT.ferry[k]; return typeof q === 'function' ? q(...a) : q; };
export const tutName = role => { const q = ((G.level && G.level.people) || []).find(x => x.type === role.id); return (q && q.name) || role.name; };
// coming off the snowmobile (sled/ride.js): the line on the screen says it, and nothing stops. True = said
export function tutOff(k) {
  const t = G.tut; if (!t || !fer() || (k !== 'thrown' && k !== 'knocked')) return false;
  t.crash = k; return true;
}
// things kept off the screen until they are explained: 'kit' (the Heal button), 'radio', 'dig' (the bump hint), 'woke'
export function tutHides(what) {
  const t = G.tut; if (!t) return false;
  if (what === 'kit') return !t.kitShown;
  if (what === 'radio') return !t.radioShown;
  if (what === 'dig') return !t.seen.rescue;
  if (what === 'woke') return fer() ? 'toast' : true;
  return false;
}
// the card for someone joining (party/train.js): the first rescue is explained
export function tutJoin(role, from) {
  const t = G.tut; if (!t || t.seen.rescue) return null;
  const q = (G.level.people || []).find(x => x.type === role.id), name = (q && q.name) || role.name;
  const last = allFound();
  mark('rescue'); t.first = null;
  if (G.sled) G.sled.told.pick = 1;
  if (fer()) { t.found = name; return from === 'cocoon' ? null : { said: true }; }     // (the line on the screen says what to do; out of a cocoon they have words of their own)
  return { text: (last ? TEXT.rescueLast : TEXT.rescue)(name, role.the, role.joinText), opts: { live: true, onOpen() { t.pulseAll = now() + 1e9; }, onClose() { if (G.tut) G.tut.pulseAll = now() + TUT.pulse; } } };
}
// the card the first time you come near a cocoon (world/cocoons.js): what a cocoon is, with the cocoon ringed
export function tutCocoon(c) {
  const t = G.tut; if (!t || t.seen.cocoon) return null;
  mark('cocoon');
  const q = (G.level.people || []).find(x => x.type === c.role.id), name = (q && q.name) || c.role.name;
  return { text: TEXT.cocoon(name), opts: { at: () => (onScreen(c.x, c.y)[1] > onScreen(G.player.x, G.player.y)[1] ? 'top' : 'bottom'), spot: c } };
}
// the card once everyone is found (party/train.js)
export function tutEveryone() {
  const t = G.tut; if (!t || t.seen.everyone || G.escape.id !== 'helicopter') { if (t) t.padShown = true; return null; }
  mark('everyone');
  if (fer()) { t.padShown = true; return null; }          // (the repair's card, a moment later, says so)
  return { text: TEXT.everyone(G.beasts.length > 1), opts: { live: true, onOpen() { t.padShown = true; t.padPulse = true; }, at: awayFrom(G.pad) } };
}
// the card when the mechanic starts on the helicopter (escapes/helicopter.js)
export function tutFixText() {
  const t = G.tut; if (!t || t.seen.fix) return null;
  mark('fix'); mark('fightBegun');
  const q = (G.level.people || []).find(x => x.type === 'mech');
  if (fer()) return TEXT.ferry.fix((q && q.name) || 'The mechanic', !G.lost.length);
  return TEXT.fix(Math.round(G.fix.total), q && q.name ? `${q.name} the mechanic` : 'the mechanic');
}
// the card when nobody can fly it (escapes/helicopter.js): the radio, with its button lit
export function tutGrounded(who) {
  const t = G.tut; if (!t || t.seen.radio) return null;
  return radioCard(W3().radioLead.grounded(who));
}
const W3 = () => (fer() ? TEXT.ferry : TEXT);
function radioCard(lead) {
  mark('radio');
  return { text: W3().radio(lead), opts: { hi: ['radio'], onOpen() { if (G.tut) G.tut.radioShown = true; const b = $('radio'); if (G.mode === 'play' && !G.radio) b.hidden = false; } } };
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
  if (dropping()) { if (fer() && !t.seen.land) hint(TEXT.ferry.land(G.roles.length), 1e9); return; }
  // 1. landed: what you are here for, and the one arrow
  // (not until the jolt of touching down has died away, and a beat after: the card stops the game)
  if (!t.seen.land) {
    t.settle = G.shake > 0 ? 0 : (t.settle || 0) + dt; t.waited = (t.waited || 0) + dt;
    if ((t.settle < LAND_BEAT || lampLevel() < 1) && t.waited < 1.5) return;   // and not until your flashlight is on
    mark('land');
    if (fer()) return;                             // (no card: you can walk, and the line on the screen says how)
    note(TEXT.land(G.roles.length), { live: true, at: t.first ? awayFrom(t.first) : 'bottom' });
    hint(fixedStick() ? TEXT.hintWalk : TEXT.hintWalkFloat, 1e9);
    return;
  }
  // (a second try after the last fight went wrong: the radio is explained on landing)
  if (t.fightBefore && !t.seen.radio && !t.againTold) { t.againTold = true; say(radioCard(W3().radioLead.again)); return; }
  t.walked += Math.hypot(p.x - t.lx, p.y - t.ly); t.lx = p.x; t.ly = p.y;
  if (fer()) hint(guide(dt), 1e9);
  else {
    if (t.hint && t.hintUntil > 1e8 && t.walked > TUT.hintWalk) hint(null);
    if (t.hint && G.time > t.hintUntil) hint(null);
  }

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
        note(W3().monster, { clear: !!m, at: (sy < H * 0.5 ? 'bottom' : 'top') + (!m ? '' : sx < W / 2 ? ' clear-left' : ' clear-right'), spot: m,
          onClose() { G.safe = Math.max(G.safe, TUT.grace); if (fer()) toolsDone(m); else startHold('tools', m); } });
      }
    }
  } else {
    // 3 and 4. the first two times it gets close: the noisemaker, then the speed boost
    const close = F.nearHunting && F.near < TUT.closeAt && G.safe <= 0 && !G.inside && !G.seize && !msgs.open && !msgs.queue.length;
    if (close && !t.seen.noise && (G.time - t.toolsAt > (fer() ? TUT.creepRead : 1.5) || (fer() && nearlyCaught())) && !G.lure && !G.shot) { startHold('noise'); return; }
    if (!fer() && close && t.seen.noise && !t.seen.boost && G.time - t.noiseAt > TUT.closeGap && G.boost <= 0 && !G.lure && !G.shot) { startHold('boost'); return; }
  }

  // things explained the first time they matter (one card each, never on top of another)
  const quiet = !msgs.open && !msgs.queue.length;
  if (quiet && !t.seen.heal && G.hp < HP_MAX && G.safe < 1.2) {
    mark('heal');
    note(TEXT.heal, { hi: ['kit'], onOpen() { t.kitShown = true; if (G.mode === 'play') $('kit').hidden = false; } });
    return;
  }
  if (quiet && !t.seen.cold && G.warm <= TUT.coldAt && G.started) { mark('cold'); note(TEXT.cold); return; }
  // every button has been introduced (the boost lesson was the last): say the controls can be moved and resized.
  // Once, at a calm moment, and never straight after another card.
  if (quiet && (fer() ? t.seen.back && t.seen.noise && !(G.sled.on && G.sled.v > 30) : t.seen.boost) && !t.seen.controls && G.started && !t.hold && G.boost <= 0 && !G.seize && !(F.nearHunting && F.near < TUT.calmAt)
    && G.time - (t.boostAt || t.backAt || 0) > TUT.controlsAfter && now() - (t.cardAt || 0) > TUT.cardGap) {
    mark('controls'); note(TEXT.controls, { hi: ['pauseBtn'] }); return;
  }
  const inside = G.inside;
  if (quiet && !t.seen.indoors && inside && inside !== t.wasInside && !inside.role) { mark('indoors'); if (fer()) t.tip = { text: TEXT.indoors, until: G.time + 5, k: 'in' }; else note(TEXT.indoors); }
  t.wasInside = inside;
  if (t.padPulse && (G.atPad || G.fix.started)) t.padPulse = false;
  // 7. the last fight is going badly: the radio
  if (G.fix.started && !G.fix.ready) {
    t.fightT += dt;
    if (quiet && !t.seen.radio && (G.hp <= TUT.hurtBy || t.fightT > TUT.fightLong || (t.fightT > 12 && G.boosts < 1 && G.lures + G.sticks < 1))) say(radioCard(W3().radioLead.fight));
  }
}

// THE LINE LOW ON THE SCREEN on the snowmobile's first play: the one thing to do next, in a few words, or null when there is
// nothing you need told. It stops nothing, and goes the moment you have done it. What has been done is kept (mark), so a
// second try does not say it again.
function guide(dt) {
  const t = G.tut, s = G.sled, p = G.player, W2 = TEXT.ferry, fixed = fixedStick(); if (!s) return null;
  t.toSled = false;
  if (t.tip) {
    if (t.tip.k === 'creep' && F.moved && !s.on && G.loud === 0 && !G.inside) t.crept += dt;
    // (creeping: until you have done it, or the snowmobile is there to get on, once there has been time to read it)
    const gone = t.tip.k === 'creep' ? s.on || t.crept > 1.6 || (G.garage && G.garage.open && t.tip.until - G.time < TUT.creepHint - TUT.creepRead) : !G.inside;
    if (gone || G.time > t.tip.until) t.tip = null; else return t.tip.text;
  }
  if (!t.seen.gWalk) { if (t.walked <= TUT.hintWalk && !s.on) return fixed ? W2.walkFixed : W2.walk; mark('gWalk'); }
  if (s.fall || G.seize || G.haul || !G.garage || !G.garage.open || G.fix.started || G.radio) return null;
  if (s.on) {
    t.crash = false;
    if (!t.seen.gDrive && !t.seen.rescue && t.first && dist(p, t.first) < TUT.doorHint * 0.6) mark('gDrive');      // (there already: how to stop matters more)
    if (!t.seen.gDrive) { t.rode += s.v * dt; if (t.rode < TUT.driveHint) return fixed ? W2.driveFixed : W2.drive; mark('gDrive'); }
  }
  else if (t.crash) { t.toSled = true; return t.crash === 'knocked' ? W2.knocked : W2.crash; }
  else if (!t.seen.gDrive) { t.toSled = true; return W2.getOn; }
  if (!t.seen.rescue) {
    const d = t.first ? dist(p, t.first) : 1e9;
    return s.on ? (d < TUT.doorHint ? W2.door : null) : d < 170 ? W2.inside : null;
  }
  if (t.seen.back) return null;
  const f = rider(); if (!f || f.seized || f.fall) return null;
  if (!s.on) { t.toSled = true; return W2.pick(t.found || tutName(f.role)); }
  if (f.aboard && t.signT < TUT.signHint) { t.signT += dt; return W2.home(homeWord()); }
  return null;
}

// one of them in the air at you, or this close with nothing in its way: the noisemaker is needed now
const nearlyCaught = () => F.near < 110 || G.beasts.some(b => b.type === 'leviathan' && b.state === 'lunge' && dist(b, G.player) < TUT.closeAt + 40);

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
  mark('tools'); t.toolsAt = G.time;
  if (fer()) t.tip = { text: fixedStick() ? TEXT.ferry.creepFixed : TEXT.ferry.creep, until: G.time + TUT.creepHint, k: 'creep' };
  else hint(fixedStick() ? TEXT.hintCreep : TEXT.hintCreepFloat, G.time + TUT.creepHint);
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
    const e = document.createElement('b'), short = h.kind === 'noise' && fer(), btn = h.kind === 'noise' ? $('throwLbl').textContent || 'Throw' : 'Boost';
    e.textContent = short ? `Tap ${btn.toUpperCase()}! ${TEXT.ferry.noise}` : TEXT[h.kind]; coachText.append(e);
    if (!short) { const go = document.createElement('small'); go.textContent = `Tap the flashing ${btn} button.`; coachText.append(go); }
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
  if (text && t.hint === text && !hintEl.hidden) return;
  t.hint = text; t.hintUntil = until || 0;
  if (!text) { hintEl.hidden = true; return; }
  hintEl.textContent = text; hintEl.hidden = false; placeHint();
}
function placeHint() {
  const t = G.tut; if (!t || !t.hint || hintEl.hidden) return;
  const stop = !!msgs.open || !!t.hold;
  hintEl.classList.toggle('off', stop);
  hintEl.style.maxWidth = '';
  const g = stickGeom(), w = hintEl.offsetWidth; let h = hintEl.offsetHeight;
  let x = (W - w) / 2, y = Math.max(H - 210 - h, Math.round(H * 0.62));   // (floating joystick: low in the middle, clear of the edge arrows and the buttons)
  if (g) { x = clamp(g.cx - w / 2, 8, W - w - 8); y = g.cy - g.r - h - 14; if (y < 120) y = Math.min(H - h - 8, g.cy + g.r + 12); }
  // never over a button, and never over you: to the left of it if there is room, else above it, else a narrow column beside it
  const py = G.player ? onScreen(G.player.x, G.player.y)[1] + 14 : 0, rs = [];
  for (const id of ['sledBtn', 'kit', 'boost', 'throw']) { const e = $(id); if (!e || e.hidden) continue; const r = e.getBoundingClientRect(); if (r.width) rs.push(id === 'sledBtn' && G.sled && G.sled.on ? { left: r.left, right: r.right, top: r.top - 24, bottom: r.bottom } : r); }      // (the speed bar stands on Get off)
  const hits = (a, b) => rs.filter(r => a < r.right + 6 && a + w > r.left - 6 && b < r.bottom + 6 && b + h > r.top - 6), over = hits(x, y);
  if (over.length) {
    const left = Math.max(8, Math.min(...over.map(r => r.left)) - w - 8), up = Math.min(...over.map(r => r.top)) - h - 8;
    if (!hits(left, y).length) x = left; else if (up > py && !hits(x, up).length) y = up; else if (up > py && !hits(8, up).length) { x = 8; y = up; } else {       // (a small screen: a narrow column beside them)
      x = 8; hintEl.style.maxWidth = Math.max(104, Math.min(...rs.filter(r => r.top < y + h * 2.6 && r.bottom > y).map(r => r.left)) - 16) + 'px';
      h = hintEl.offsetHeight; y = Math.min(y, H - h - 8);
    }
  }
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
