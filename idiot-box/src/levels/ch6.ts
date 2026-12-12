// Channel 6: Kitchen. Every box is something to eat (or cook with).
import * as THREE from 'three';
import type { LevelDef, Game } from '../types';
import {
  V, mesh, at, group, cycle, boxOn, frontLabel, shadows, touchable, mat, sign, openAndWin, winTop,
  worldPos, display, cyl, sphere, easeInOut, easeOutBack, block, labelPlane, sequence, twister,
} from '../kit';

function flyTo(g: Game, o: THREE.Object3D, to: THREE.Vector3, dur: number, done: () => void) {
  const from = o.position.clone();
  g.tween(dur, t => { o.position.lerpVectors(from, to, easeInOut(t)); o.position.y += Math.sin(t * Math.PI) * 0.4; }, done);
}
/** A little round key on a panel (a part). */
function padKey(label: string, name: string, w = 0.26, color = '#f4f4f4') {
  const k = labelPlane([label], w, 0.18, { bg: color, fg: '#241a3a', border: '#241a3a' });
  return touchable(group(k), name, w + 0.04, 0.22, 0.1);
}

export const CH6: LevelDef[] = [
  // ------------------------------------------------------------------ 51
  {
    id: 'cereal', name: 'Cereal Box', icon: '🥣', sky: ['#4a3a0a', '#fff0a8'],
    intro: "Welcome to the Kitchen channel! Breakfast time. Free prize inside!",
    hints: ["How do you get cereal out of a box?", "You pour it!", "Drag the box up to tip it upside down over the bowl."],
    winText: "Breakfast AND a prize!",
    test: [{ tap: 'lid' }, { spin: [0, -270] }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.1, h: 1.8, d: 0.5, color: 0xff8a3d, lidColor: 0xff7a2d, inside: 0xfff0b0 });
      frontLabel(b, ['CRUNCHY', 'O\'s', '★ PRIZE INSIDE ★'], { bg: '#ffd23d', fg: '#c42a2a', h: b.h * 0.55 });
      const bowl = at(cyl(0.45, 0.25, 0.3, 0xffffff), 1.3, 0.15, 0.6); root.add(bowl);
      let done = false;
      return {
        root, spin,
        onTap(p) { if (p === 'lid' || p === 'box') { g.nope(cycle(['The flap is glued shut. Hmm.', 'How do you usually get cereal out?', 'Shake shake... it rattles!'])()); return true; } },
        onSpin(up) {
          if (done || up.y > -0.3) return;
          done = true; g.sfx('rub'); g.say('Pour! Crunch crunch...');
          for (let i = 0; i < 12; i++) { const o = sphere(0.06, 0xffc04a); at(o, (Math.random() - 0.5) * 0.4, 1.2 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3); bowl.add(o); g.tween(0.5 + i * 0.03, t => { o.position.y = 1.2 * (1 - t) + 0.18; }); }
          setTimeout(() => g.win(worldPos(bowl, V(0, 0.3, 0))), 700);
        },
      };
    },
  },
  // ------------------------------------------------------------------ 52
  {
    id: 'juice', name: 'Juice Box', icon: '🧃', sky: ['#4a1f3a', '#ffc0e0'],
    intro: "A juice box! Thirsty?",
    hints: ["How do you open a juice box?", "You don't! You use the straw.", "Drag the straw into the little hole on top."],
    winText: "Slurrrp! Delicious.",
    test: [{ tap: 'box' }, { dragTo: 'straw', to: 'hole' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.0, h: 1.6, d: 0.7, color: 0xb05ad0, lidColor: 0xa04ac0, inside: 0x6a2a8a });
      frontLabel(b, ['GRAPE', 'JUICE'], { bg: '#ffffff', fg: '#8a3ab0', h: b.h * 0.35 });
      const hole = group(at(mesh(new THREE.CircleGeometry(0.06, 16), mat(0xe0e0e0)), 0, 0.075, 0)); (hole.children[0] as THREE.Mesh).rotation.x = -Math.PI / 2;
      touchable(hole, 'hole', 0.35, 0.15, 0.35, 0, 0.07, 0); at(hole, 0.25, 0, 0.15); b.lidPivot.add(hole);
      const straw = group(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 8), mat(0xffd23d)), 0, 0, 0)); straw.rotation.z = Math.PI / 2;
      touchable(straw, 'straw', 0.3, 1.0, 0.3); at(straw, 1.25, 0.05, 0.6); root.add(shadows(straw));
      let done = false;
      const dt0 = { lx: 0, ly: 0 };
      return {
        root, spin, dragParts: ['straw'],
        onTap(p) { if (p === 'straw') { g.nope('A straw! What\'s it for?'); return true; } if (p === 'box' || p === 'lid' || p === 'hole') { g.nope("You can't open a juice box. Well... not like that."); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) {
          if (done) return; dt0.lx = x; dt0.ly = y;
          const pt = g.toPlane(x, y, 0.4); if (pt) { straw.position.set(pt.x, 0.4, pt.z); straw.rotation.z = Math.PI / 2 * 0.3; }
        },
        onDragEnd() {
          if (done) return;
          const s = g.toScreen(worldPos(hole));
          if (Math.hypot(dt0.lx - s.x, dt0.ly - s.y) < 120) {
            done = true; g.sfx('pop'); const top = worldPos(hole, V(0, 0.45, 0)); straw.position.copy(top); straw.rotation.z = 0;
            g.say('Slurrrrrp...'); g.sfx('munch');
            g.tween(1.0, t => { b.group.scale.set(1 - t * 0.25, 1, 1 - t * 0.4); }, () => { g.sfx('boing'); winTop(g, b); });
          } else { g.tween(0.3, t => { straw.position.lerp(V(1.25, 0.05, 0.6), t); }); straw.rotation.z = Math.PI / 2; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 53
  {
    id: 'eggs', name: 'Egg Carton', icon: '🥚', sky: ['#3a3a1a', '#f8f0c8'],
    intro: "Six eggs, each with a letter. Very fancy eggs.",
    hints: ["The letters spell something.", "What do you want this carton to do?", "Tap the eggs O, P, E, N in that order."],
    winText: "O-P-E-N spells... OPEN!",
    test: [{ tap: 'eX' }, { tap: 'eO' }, { tap: 'eP' }, { tap: 'eE' }, { tap: 'eN' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.8, h: 0.5, d: 1.0, color: 0xd8c8a8, lidColor: 0xc8b898, inside: 0xb8a888 });
      b.lidPivot.visible = false;
      const letters = ['P', 'X', 'N', 'E', 'O', 'G'];
      const eggs = letters.map((L, i) => {
        const e = group(at(mesh(new THREE.SphereGeometry(0.2, 18, 12), mat(0xfff7e6)), 0, 0, 0)); (e.children[0] as THREE.Mesh).scale.set(1, 1.25, 1);
        const lbl = labelPlane([L], 0.22, 0.22, { fg: '#8a3ab0' }); lbl.position.set(0, 0.03, 0.205); e.add(lbl);
        touchable(e, 'e' + L, 0.45, 0.55, 0.45); at(e, -0.6 + (i % 3) * 0.6, b.h + 0.15, i < 3 ? -0.22 : 0.22); b.group.add(shadows(e)); return e;
      });
      const seq = sequence(['O', 'P', 'E', 'N']);
      let done = false;
      const bob = (e: THREE.Object3D) => { const y0 = b.h + 0.15; g.tween(0.25, t => { e.position.y = y0 + Math.sin(t * Math.PI) * 0.15; }); };
      return {
        root, spin,
        onTap(p) {
          if (done || !p || !p.startsWith('e') || p.length !== 2) { if (p === 'box') { g.nope('Fancy letters on those eggs...'); return true; } return; }
          const L = p[1]; bob(eggs[letters.indexOf(L)]);
          const r = seq.press(L);
          if (r === 'wrong') { g.sfx('crack'); g.nope(`${L}? That's not it.`); }
          else if (r === 'ok') { g.sfx('ding'); g.say(['O', 'O-P', 'O-P-E'][seq.step - 1] ?? L); }
          else {
            done = true; g.sfx('win'); g.say('O-P-E-N!');
            eggs.forEach((e, i) => g.tween(0.6, t => { e.position.y = b.h + 0.15 + easeOutBack(t) * (0.6 + i * 0.05); e.rotation.z = t * 6; }));
            setTimeout(() => g.win(worldPos(b.group, V(0, b.h + 0.3, 0))), 600);
          }
          return true;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 54
  {
    id: 'fridge', name: 'Fridge', icon: '🧊', sky: ['#1a3a4a', '#d8f4ff'],
    intro: "Does the light really go off when the fridge door shuts?",
    hints: ["Tap the door. It shuts again so fast!", "Keep the door open.", "Press and HOLD the door handle."],
    winText: "Mystery solved. And a snack!",
    test: [{ tap: 'door' }, { hold: 'door', ms: 2200 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.2, h: 2.0, d: 1.0, color: 0xf0f4f8, lidColor: 0xe0e4e8, inside: 0xffffff });
      const inside = at(mesh(new THREE.PlaneGeometry(1.0, 1.8), new THREE.MeshBasicMaterial({ color: 0xfffbe0 })), 0, 1.0, b.d / 2 + 0.003); b.group.add(inside);
      const pivot = new THREE.Group(); pivot.position.set(b.w / 2, 1.0, b.d / 2 + 0.03);
      const door = at(mesh(new THREE.BoxGeometry(b.w, 1.9, 0.06), mat(0xf4f8fc)), -b.w / 2, 0, 0);
      const handle = at(mesh(new THREE.BoxGeometry(0.06, 0.5, 0.08), mat(0x9aa2ae)), -b.w + 0.15, 0.1, 0.06);
      const magnet = at(sign(['ICE COLD'], 0.4, 0.2, { fg: '#2b6fd1' }), -b.w / 2, 0.5, 0.035);
      const dGroup = touchable(group(door, handle, magnet), 'door', b.w, 1.9, 0.3, -b.w / 2, 0, 0);
      pivot.add(shadows(dGroup)); b.group.add(pivot);
      const snack = at(sphere(0.18, 0xff5d8f), 0, 1.0, b.d / 2 - 0.2); b.group.add(snack);
      let done = false;
      return {
        root, spin, holdParts: ['door'],
        onTap(p) {
          if (p === 'door' && !done) { g.sfx('creak'); g.tween(0.5, t => { pivot.rotation.y = Math.sin(t * Math.PI) * 1.2; }); g.nope('*thunk* It swung shut again!'); return true; }
          if (p === 'lid' || p === 'box') { g.nope("The door is the way in."); return true; }
        },
        onHold(_p, secs) {
          if (done) return;
          pivot.rotation.y = Math.min(1.6, secs * 1.2);
          if (secs > 1.5) { done = true; g.say('The light IS on! And look, a snack!'); g.win(worldPos(snack)); }
        },
        onHoldEnd() { if (!done) g.tween(0.3, t => { pivot.rotation.y *= 1 - t; }); },
      };
    },
  },
  // ------------------------------------------------------------------ 55
  {
    id: 'toaster', name: 'Toaster', icon: '🍞', sky: ['#4a2a0a', '#ffd0a0'],
    intro: "Something smells toasty...",
    hints: ["How does a toaster work?", "Push the lever down.", "Push the lever down, then wait for the POP."],
    winText: "POP! Golden brown.",
    test: [{ tap: 'lever' }, { drag: 'lever', dx: 0, dy: 140 }, { wait: 3500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.1, d: 0.9, color: 0xc0c8d0, lidColor: 0xb0b8c0, inside: 0x3a2a1a });
      const slots = [-0.3, 0.3].map(x => at(mesh(new THREE.BoxGeometry(0.5, 0.02, 0.15), mat(0x241a1a)), x, 0.07, 0)); b.lidPivot.add(...slots);
      const toast = [-0.3, 0.3].map(x => { const t = at(block(0.45, 0.5, 0.1, 0xe0a050), x, -0.15, 0); b.lidPivot.add(t); return t; });
      const lever = block(0.2, 0.12, 0.2, 0x241a3a); touchable(lever, 'lever', 0.45, 0.4, 0.4); at(lever, b.w / 2 + 0.1, b.h * 0.8, 0); b.group.add(lever);
      const glow = at(mesh(new THREE.PlaneGeometry(0.2, 0.08), new THREE.MeshBasicMaterial({ color: 0x441111 })), 0.45, b.h * 0.2, b.d / 2 + 0.005); b.group.add(glow);
      let down = false, timer = 0, done = false;
      return {
        root, spin, dragParts: ['lever'],
        onTap(p) { if (p === 'lever') { g.nope('Push it DOWN.'); return true; } if (p === 'lid' || p === 'box') { g.nope(down ? 'Wait for it...' : 'It\'s a toaster. Make toast!'); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!down) lever.position.y = b.h * 0.8 - Math.max(0, Math.min(0.55, ty / 200)); },
        onDragEnd() {
          if (down) return;
          if (lever.position.y < b.h * 0.4) { down = true; g.sfx('click'); (glow.material as THREE.MeshBasicMaterial).color.setHex(0xff3d1d); g.say('Toasting...'); }
          else lever.position.y = b.h * 0.8;
        },
        update(dt) {
          if (!down || done) return;
          timer += dt;
          toast.forEach(t => (t.children[0] as THREE.Mesh) && ((t.children[0] as THREE.Mesh).material as THREE.MeshToonMaterial).color.lerp(new THREE.Color(0x8a4a1a), dt * 0.3));
          if (timer > 3) {
            done = true; g.sfx('boing'); lever.position.y = b.h * 0.8; (glow.material as THREE.MeshBasicMaterial).color.setHex(0x441111);
            g.tween(0.5, t => { toast.forEach(o => (o.position.y = -0.15 + easeOutBack(t) * 0.7)); b.lidPivot.rotation.x = -1.6 * easeInOut(t); }, () => winTop(g, b));
          }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 56
  {
    id: 'pepper', name: 'Spice Box', icon: '🌶️', sky: ['#4a1a0a', '#ffb090'],
    intro: "This box has a big nose. And it's very ticklish.",
    hints: ["What makes a nose go AH-CHOO?", "There's a pepper shaker on the table.", "Tap the pepper shaker!"],
    winText: "AH-CHOO! Bless you!",
    test: [{ tap: 'nose' }, { tap: 'pepper' }, { wait: 2000 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.3, color: 0xf0c890, lidColor: 0xe0b880 });
      const eyes = [-1, 1].map(k => at(mesh(new THREE.CircleGeometry(0.1, 16), mat(0x241a3a)), k * 0.3, b.h * 0.7, b.d / 2 + 0.01)); b.group.add(...eyes);
      const nose = sphere(0.22, 0xff9a7a); touchable(nose, 'nose', 0.5, 0.5, 0.4); at(nose, 0, b.h * 0.45, b.d / 2 + 0.12); b.group.add(nose);
      const pep = group(at(mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.4, 16), mat(0x3a3a48)), 0, 0.2, 0), at(mesh(new THREE.SphereGeometry(0.12, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xd4d4dc)), 0, 0.4, 0));
      touchable(pep, 'pepper', 0.5, 0.7, 0.5, 0, 0.25, 0); at(pep, -1.2, 0, 0.7); root.add(shadows(pep));
      let done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'nose') { g.sfx('giggle'); g.nope('Hee hee! That tickles. But not enough.'); return true; }
          if (p === 'pepper' && !done) {
            done = true; g.sfx('whoosh');
            flyTo(g, pep, worldPos(b.group, V(0, b.h * 0.45 + 0.5, b.d / 2 + 0.5)), 0.5, () => {
              pep.rotation.z = Math.PI * 0.8; g.sfx('rub'); g.say('Ah... ahh... AHHH...');
              g.tween(1.0, t => { nose.scale.setScalar(1 + t * 0.4); }, () => {
                g.sfx('sneeze'); g.say('AH-CHOOOO!'); const ly = b.lidPivot.position.y;
                g.tween(0.6, t => { b.lidPivot.position.y = ly + easeOutBack(t) * 1.3; b.lidPivot.rotation.x = -t * 3; nose.scale.setScalar(1.4 - t * 0.4); }, () => winTop(g, b));
              });
            });
            return true;
          }
          if (p === 'lid' || p === 'box') { g.nope('Sniff sniff.'); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 57
  {
    id: 'cake', name: 'Birthday Cake', icon: '🎂', sky: ['#4a1a4a', '#ffd0f0'],
    intro: "Happy birthday! Make a wish.",
    hints: ["What do you do with birthday candles?", "Blow them out! Fwoosh!", "Swipe fast across the cake to blow out the candles."],
    winText: "Wish granted!",
    test: [{ tap: 'candle' }, { swipe: [340, 0] }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.0, d: 1.6, color: 0xffb8d9, lidColor: 0xfff0f8, inside: 0x8a4a2a });
      const flames: THREE.Object3D[] = [];
      [-0.45, -0.15, 0.15, 0.45].forEach((x, i) => {
        const c = at(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.4, 8), mat([0x7de2ff, 0xffd23d, 0x8af0c8, 0xff5d8f][i])), x, 0.27, 0);
        const f = at(mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffb13d })), x, 0.53, 0); f.scale.y = 1.6;
        b.lidPivot.add(touchable(group(c), 'candle', 0.15, 0.5, 0.15)); b.lidPivot.add(f); flames.push(f);
      });
      frontLabel(b, ['HAPPY', 'BIRTHDAY'], { bg: '#ffffff', fg: '#e0307a', h: b.h * 0.5 });
      let done = false;
      return {
        root, spin,
        onTap(p) { if (p === 'candle') { g.sfx('zap'); g.nope('Ouch! Hot!'); return true; } if (p === 'lid' || p === 'box') { g.nope('Make a wish first!'); return true; } },
        onSwipe(speed) {
          if (done) return;
          if (speed < 0.7) { g.say('Fff... blow HARDER!'); flames.forEach(f => (f.scale.x = 0.6)); return; }
          done = true; g.sfx('whoosh'); flames.forEach(f => (f.visible = false)); g.say('Fwoosh! Yaaay!');
          setTimeout(() => openAndWin(g, b, 0.6, true), 500);
        },
        update(_dt, t) { flames.forEach((f, i) => { f.scale.x = Math.min(1, f.scale.x + 0.02); f.position.x = [-0.45, -0.15, 0.15, 0.45][i] + Math.sin(t * 12 + i) * 0.01; }); },
      };
    },
  },
  // ------------------------------------------------------------------ 58
  {
    id: 'tincan', name: 'Tin Can', icon: '🥫', sky: ['#3a3a3a', '#e0e0e8'],
    intro: "Canned beans! No can opener, though.",
    hints: ["Look at the top of the can.", "There's a ring pull!", "Drag the ring UP to peel the lid off."],
    winText: "Ring pulls are the best.",
    test: [{ tap: 'ring' }, { drag: 'ring', dx: 0, dy: -170 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.3, h: 1.5, d: 1.3, color: 0xc0c8d0, lidColor: 0xd0d8e0, inside: 0x8a3a1a });
      b.group.children.forEach(c => (c.visible = c === b.lidPivot));
      const can = at(cyl(0.68, 0.68, b.h, 0xc0c8d0, 32), 0, b.h / 2, 0); b.group.add(can);
      const label = at(mesh(new THREE.CylinderGeometry(0.69, 0.69, b.h * 0.6, 32, 1, true), new THREE.MeshToonMaterial({ map: (labelPlane(['BEANS'], 1, 1, { bg: '#e0302a', fg: '#ffffff' }).material as THREE.MeshBasicMaterial).map })), 0, b.h / 2, 0); b.group.add(label);
      b.lidPivot.children.forEach(c => (c.visible = false));
      const lidDisc = at(mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.04, 32), mat(0xd8e0e8)), 0, 0.02, 0); b.lidPivot.add(lidDisc);
      const ring = group(mesh(new THREE.TorusGeometry(0.14, 0.03, 8, 20), mat(0x9aa2ae))); ring.children[0].rotation.x = Math.PI / 2;
      touchable(ring, 'ring', 0.45, 0.2, 0.45); at(ring, 0, 0.06, 0.4); b.lidPivot.add(ring);
      b.lidPivot.position.z = -0.6; lidDisc.position.z = 0.6; ring.position.z = 1.0;
      let done = false;
      return {
        root, spin, dragParts: ['ring'],
        onTap(p) { if (p === 'ring') { g.nope('Pull it up!'); return true; } if (p === 'box' || p === 'lid') { g.nope('Tink tink. It\'s a tin can.'); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done) { ring.rotation.x = -Math.min(1.2, Math.max(0, -ty / 80)); b.lidPivot.rotation.x = -Math.min(0.5, Math.max(0, (-ty - 60) / 200)); } },
        onDragEnd(_p, _tx, ty) {
          if (done) return;
          if (ty < -110) { done = true; g.sfx('creak'); const a = b.lidPivot.rotation.x; g.tween(0.6, t => { b.lidPivot.rotation.x = a + (-2.2 - a) * easeInOut(t); }, () => g.win(worldPos(b.group, V(0, b.h, 0)))); }
          else { ring.rotation.x = 0; b.lidPivot.rotation.x = 0; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 59
  {
    id: 'jar', name: 'Pickle Jar', icon: '🥒', sky: ['#1f3a1a', '#d8f8b0'],
    intro: "The pickle jar lid is SO tight.",
    hints: ["Turn the lid round and round.", "Righty tighty...", "...lefty loosey! Turn the lid ANTI-clockwise."],
    winText: "Pop! Lefty loosey!",
    test: [{ circle: 'jarlid', turns: 0.6, dir: 1, around: true }, { circle: 'jarlid', turns: 1.6, dir: -1, around: true }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.3, h: 1.4, d: 1.3, color: 0x8ad06a, lidColor: 0xd0a030 });
      b.group.children.forEach(c => (c.visible = c === b.lidPivot)); b.lidPivot.children.forEach(c => (c.visible = false));
      const glass = at(mesh(new THREE.CylinderGeometry(0.62, 0.62, b.h, 32), mat(0xbfe8b0, { transparent: true, opacity: 0.6 })), 0, b.h / 2, 0); b.group.add(glass);
      for (let i = 0; i < 4; i++) { const p = at(mesh(new THREE.CapsuleGeometry(0.1, 0.6, 4, 8), mat(0x4a8a2a)), -0.3 + i * 0.2, 0.55, (i % 2 - 0.5) * 0.3); p.rotation.z = (i - 1.5) * 0.15; b.group.add(p); }
      const lbl = at(sign(['PICKLES'], 0.8, 0.3, { fg: '#2e8a2a' }), 0, b.h * 0.5, 0.63); b.group.add(lbl);
      const cap = group(at(mesh(new THREE.CylinderGeometry(0.66, 0.66, 0.2, 32), mat(0xd0a030)), 0, 0.1, 0));
      for (let i = 0; i < 16; i++) { const r = at(mesh(new THREE.BoxGeometry(0.04, 0.18, 0.04), mat(0xb08020)), Math.cos(i / 16 * Math.PI * 2) * 0.66, 0.1, Math.sin(i / 16 * Math.PI * 2) * 0.66); cap.add(r); }
      touchable(cap, 'jarlid', 1.4, 0.3, 1.4, 0, 0.1, 0); b.lidPivot.add(shadows(cap));
      const tw = twister(g, () => worldPos(cap, V(0, 0.2, 0)));
      let done = false, warned = 0;
      return {
        root, spin, dragParts: ['jarlid'],
        onTap(p) { if (p === 'jarlid') { g.nope('Turn it, don\'t tap it!'); return true; } if (p === 'box' || p === 'lid') { g.nope('Pickles are in there. The lid is the problem.'); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) {
          if (done) return;
          const t = tw.twist(x, y);
          if (t > 0.25) { tw.reset(); if (++warned % 2) { g.sfx('creak'); g.nope('Ngh! Even TIGHTER now!'); } return; }
          cap.rotation.y = -t * Math.PI * 2 * 0.5;
          if (t < -1) { done = true; g.sfx('pop'); g.say('POP!'); g.tween(0.6, k => { b.lidPivot.position.y = b.h + easeOutBack(k) * 0.9; b.lidPivot.rotation.z = k * 0.8; }, () => winTop(g, b)); }
        },
        onDragEnd() { tw.lift(); },
      };
    },
  },
  // ------------------------------------------------------------------ 60
  {
    id: 'microwave', name: 'Microwave', icon: '📟', sky: ['#1a2a2a', '#c0f0e0'],
    intro: "Kitchen finale! Heat up your prize. The note says: 30 seconds.",
    hints: ["Microwaves need a cooking time.", "The note on top says how long.", "Type 3, 0, then press START."],
    winText: "DING! Hot prize, coming up!",
    test: [{ tap: 'k3' }, { tap: 'k0' }, { tap: 'kSTART' }, { wait: 3500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.9, h: 1.1, d: 1.1, color: 0xe8e8f0, lidColor: 0xd8d8e0, inside: 0x1a1a1a });
      const win = at(mesh(new THREE.PlaneGeometry(1.1, 0.8), mat(0x1a2a2a)), -0.3, b.h * 0.5, b.d / 2 + 0.005); b.group.add(win);
      const note = labelPlane(['COOK', '30 SEC'], 0.6, 0.4, { bg: '#ffef7a', fg: '#241a3a' }); note.rotation.x = -Math.PI / 2; at(note, -0.4, 0.08, 0.1); b.lidPivot.add(note);
      const disp = display(0.5, 0.16, '--:--'); at(disp.mesh, 0.62, b.h * 0.82, b.d / 2 + 0.01); b.group.add(disp.mesh);
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
      keys.forEach((k, i) => { const o = padKey(k, 'k' + k, 0.14); at(o, 0.48 + (i % 3) * 0.15, b.h * 0.64 - Math.floor(i / 3) * 0.12, b.d / 2 + 0.01); if (k === '0') o.position.x = 0.63; b.group.add(o); });
      const start = padKey('START', 'kSTART', 0.42, '#7dff9a'); at(start, 0.63, b.h * 0.1, b.d / 2 + 0.01); b.group.add(start);
      let typed = '', cooking = -1, done = false;
      return {
        root, spin,
        onTap(p) {
          if (done || !p) return;
          if (p.startsWith('k') && cooking < 0) {
            const k = p.slice(1); g.sfx('tap');
            if (k === 'START') {
              if (typed === '30') { cooking = 0; g.sfx('buzz'); g.say('Mmmmmmmm...'); }
              else { g.nope(typed ? `${typed} seconds? Check the note!` : 'Type a time first!'); typed = ''; disp.set('--:--'); }
            } else { typed = (typed + k).slice(-2); disp.set('0:' + typed.padStart(2, '0')); }
            return true;
          }
          if (p === 'lid' || p === 'box') { g.nope(cooking >= 0 ? 'Still cooking!' : 'Cook it first.'); return true; }
        },
        update(dt) {
          if (cooking < 0 || done) return;
          cooking += dt;
          disp.set('0:' + String(Math.max(0, 30 - Math.floor(cooking * 10))).padStart(2, '0'));
          (win.material as THREE.MeshToonMaterial).color.setHex(Math.floor(cooking * 4) % 2 ? 0x8a7a2a : 0x6a5a1a);
          if (cooking > 3) { done = true; g.sfx('ding'); disp.set('DONE'); g.say('DING!'); openAndWin(g, b, 0.6, true); }
        },
      };
    },
  },
];
