// THE PEOPLE REGISTRY (PEOPLE in registry.js). To add a kind of person: write party/people/<name>.js
// with an object like the ones here, ending `PEOPLE.<id> = <object>;`, and import it below. A level
// lists who it has (levels/index.js). Fields (only id, name, the, letter, color and joinText are needed):
//   id, name, the ("the pilot"), letter (on the party slot and the tracker arrow), color
//   joinText            the line shown when they join: "<name> found: <joinText>"
//   look(x, y, fx, step, sc)   draws them, if a plain coat in their colour won't do
//   speed               multiplies everyone's walking speed while they're with you
//   monsterEdge         multiplies the monsters' hunting speed while they're with you
//   shows               { hearRing, monsterMood }: extra things you can see with them along
//   recharge            { cd, every, readyText, color }: a skill on a timer; cd names the countdown on G
//   onJoin(f)           once, when they join (f is their place in the train: { role, x, y, fx })
//   onUpdate(f, dt)     every frame while they're with you
//   onMonsterNear(f, monster, dist, kind)   every frame, for each monster; kind is its entry in MONSTERS
//   onGrabModifier(hurt, f)    return what a grab should cost instead
//   benefit             { text, apply(run, count) }: what having `count` of them safe at the base adds to every
//                       mission from then on (run: the numbers a mission starts with, e.g. run.startLures, run.jobSpeed)
import './scientist.js';
import './mechanic.js';
import './pilot.js';
import './medic.js';
import './driver.js';
import './locksmith.js';
import './neighbor.js';
import './child.js';
import './panicker.js';
import './injured.js';
import './mate.js';
