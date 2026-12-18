// Channel 9: Nature. Animals, plants, sand, sun and a volcano.
import * as THREE from 'three';
import type { LevelDef, Game } from '../types';
import {
  V, mesh, at, group, cycle, boxOn, shadows, touchable, mat, openAndWin, winTop, worldPos, cyl, sphere, face, easeInOut, easeOutBack, block, labelPlane, dragTo, rubber, masher,
} from '../kit';

function flyTo(g: Game, o: THREE.Object3D, to: THREE.Vector3, dur: number, done: () => void, arc = 0.4) {
  const from = o.position.clone();
  g.tween(dur, t => { o.position.lerpVectors(from, to, easeInOut(t)); o.position.y += Math.sin(t * Math.PI) * arc; }, done);
}
/** A draggable prop that drops onto a target part (wires dragTo into the level's handlers). */
function dropper(g: Game, prop: THREE.Object3D, planeY: number, target: () => THREE.Vector3, px: number, onDrop: () => boolean | void, onMiss?: () => void) {
  const d = dragTo(g, prop, planeY, target, px, onDrop, onMiss);
  return { move: (x: number, y: number) => d.move(x, y), end: () => d.end(), get done() { return d.done; } };
}

export const CH9: LevelDef[] = [
  // ------------------------------------------------------------------ 81
  {
    id: 'sandbox', name: 'Sandbox', icon: '🏖️', sky: ['#4a8ad0', '#ffe8b0'],
    intro: "Welcome to the Nature channel! This box is buried in a sandbox.",
    hints: ["Where's the lid? Under all that sand!", "Brush the sand away.", "Rub the sand back and forth with your finger."],
    winText: "Dug it up! Beach treasure!",
    test: [{ tap: 'sand' }, { rub: 'sand', n: 12 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.3, h: 0.55, d: 1.1, color: 0x3d9aff, lidColor: 0x2d8aef });
      const sandMat = mat(0xf0d890);
      const sand = touchable(group(at(mesh(new THREE.SphereGeometry(1.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), sandMat), 0, 0, 0)), 'sand', 2.4, 1.2, 2.2, 0, 0.5, 0);
      (sand.children[0] as THREE.Mesh).scale.y = 0.75; root.add(shadows(sand));
      const shovel = group(at(cyl(0.03, 0.03, 0.6, 0xe0302a), 0, 0.3, 0), at(block(0.22, 0.25, 0.04, 0xe0302a), 0, 0.02, 0)); shovel.rotation.z = 0.5; at(shovel, 1.5, 0.1, 0.5); root.add(shovel);
      let done = false;
      const r = rubber(g, 1600, k => { sand.children[0].scale.set(1, 0.75 * (1 - k * 0.95), 1); }, () => { done = true; sand.visible = false; g.sfx('ding'); g.say('There it is!'); setTimeout(() => openAndWin(g, b, 0.6, true), 400); });
      return {
        root, spin, dragParts: ['sand'],
        onTap(p) { if (p === 'sand') { g.nope('Pat pat. Still buried!'); return true; } if (p === 'box' || p === 'lid') { g.nope('Dig it out first!'); return true; } },
        onDrag(_p, dx, dy) { if (!done) r.rub(dx, dy); },
      };
    },
  },
  // ------------------------------------------------------------------ 82
  {
    id: 'birdbox', name: 'Bird Box', icon: '🐦', sky: ['#4a9ad0', '#d8ffe8'],
    intro: "A little bird lives on this box. It looks hungry.",
    hints: ["Birds like to eat seeds.", "There's a bag of seeds on the table.", "Drag the seeds to the bird."],
    winText: "Tweet tweet! Thanks for lunch!",
    test: [{ tap: 'bird' }, { dragTo: 'seeds', to: 'bird' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.3, h: 1.4, d: 1.2, color: 0xa0683b, lidColor: 0x8a5a33 });
      const roof = at(mesh(new THREE.ConeGeometry(1.05, 0.5, 4), mat(0xc42a2a)), 0, 0.3, 0); roof.rotation.y = Math.PI / 4; b.lidPivot.add(shadows(roof));
      const hole = at(mesh(new THREE.CircleGeometry(0.2, 20), mat(0x241a0a)), 0, b.h * 0.6, b.d / 2 + 0.005); b.group.add(hole);
      const bird = group(sphere(0.18, 0x3d9aff), at(mesh(new THREE.ConeGeometry(0.05, 0.12, 6), mat(0xffb13d)), 0, 0, 0.2), at(sphere(0.03, 0x241a3a), 0.08, 0.07, 0.14), at(sphere(0.03, 0x241a3a), -0.08, 0.07, 0.14));
      (bird.children[1] as THREE.Mesh).rotation.x = Math.PI / 2; touchable(bird, 'bird', 0.5, 0.5, 0.5); at(bird, 0, b.h * 0.25, b.d / 2 + 0.25); b.group.add(bird);
      const perch = at(cyl(0.03, 0.03, 0.4, 0x8a5a33), 0, b.h * 0.25 - 0.18, b.d / 2 + 0.2); perch.rotation.x = Math.PI / 2; b.group.add(perch);
      const seeds = group(at(mesh(new THREE.BoxGeometry(0.35, 0.45, 0.2), mat(0xe8d4a8)), 0, 0.22, 0), at(labelPlane(['SEEDS'], 0.3, 0.12, { fg: '#8a5a2a' }), 0, 0.25, 0.105));
      touchable(seeds, 'seeds', 0.5, 0.6, 0.4, 0, 0.22, 0); at(seeds, -1.25, 0, 0.6); root.add(shadows(seeds));
      let done = false;
      const d = dropper(g, seeds, 0.6, () => worldPos(bird), 130, () => {
        done = true; seeds.visible = false; g.sfx('munch'); g.say('Tweet! Tweet tweet!');
        g.tween(0.8, t => { bird.position.y = b.h * 0.25 + Math.abs(Math.sin(t * Math.PI * 3)) * 0.3; }, () => { g.sfx('giggle'); openAndWin(g, b, 0.6, true); });
      });
      return {
        root, spin, dragParts: ['seeds'],
        onTap(p) { if (p === 'bird') { g.sfx('giggle'); g.nope('Tweet? *hungry look*'); return true; } if (p === 'seeds') { g.nope('Bring them to the bird!'); return true; } if (p === 'box' || p === 'lid') { g.nope("It's the bird's house. Ask the bird!"); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { if (!done) d.move(x, y); },
        onDragEnd() { if (!done) d.end(); },
        update(_dt, t) { if (!done) bird.rotation.y = Math.sin(t * 2) * 0.4; },
      };
    },
  },
  // ------------------------------------------------------------------ 83
  {
    id: 'beehive', name: 'Beehive', icon: '🐝', sky: ['#4a3a0a', '#fff0a0'],
    intro: "Honey inside! But the bees are guarding it. Bzzz.",
    hints: ["Opening it now gets you stung!", "Beekeepers use a smoker to calm the bees.", "Tap the smoker first, then open the lid."],
    winText: "Sweet honey, no stings!",
    test: [{ tap: 'lid' }, { tap: 'smoker' }, { wait: 1200 }, { tap: 'lid' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.3, d: 1.2, color: 0xffd23d, lidColor: 0xf0c020, inside: 0xffb13d });
      [0.25, 0.5, 0.75].forEach(y => b.group.add(at(mesh(new THREE.BoxGeometry(b.w + 0.02, 0.04, b.d + 0.02), mat(0xc09010)), 0, b.h * y, 0)));
      const bees = Array.from({ length: 5 }, () => { const be = group(sphere(0.06, 0xffd23d), at(sphere(0.04, 0x241a3a), 0, 0, -0.06)); b.group.add(be); return be; });
      const smoker = group(at(cyl(0.15, 0.15, 0.4, 0xb0b8c4), 0, 0.2, 0), at(mesh(new THREE.ConeGeometry(0.15, 0.2, 12), mat(0x9aa2ae)), 0, 0.5, 0));
      touchable(smoker, 'smoker', 0.5, 0.8, 0.5, 0, 0.3, 0); at(smoker, 1.2, 0, 0.6); root.add(shadows(smoker));
      const puffs: THREE.Object3D[] = [];
      let calm = false, done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'smoker' && !calm) {
            calm = true; g.sfx('whoosh'); g.say('Puff puff... the bees are getting sleepy.');
            for (let i = 0; i < 6; i++) { const s = sphere(0.15, 0xe0e0e8); at(s, 1.2, 0.7, 0.6); root.add(s); puffs.push(s); const to = V(-0.5 + Math.random(), 1.2 + Math.random() * 0.5, Math.random() * 0.4); g.tween(1 + i * 0.1, t => { s.position.lerpVectors(V(1.2, 0.7, 0.6), to, t); s.scale.setScalar(1 + t * 2); }, () => (s.visible = false)); }
            return true;
          }
          if (p === 'lid' || p === 'box') {
            if (calm && !done) { done = true; openAndWin(g, b); }
            else if (!done) { g.sfx('buzz'); g.nope(cycle(['BZZZZ! OUCH! Stung!', 'BZZZZZZZ! Angry bees!', 'Ow ow ow! Calm them down first!'])()); }
            return true;
          }
        },
        update(_dt, t) {
          bees.forEach((be, i) => {
            const sp = calm ? 0.3 : 3; const r = calm ? 0.3 : 0.9;
            be.position.set(Math.cos(t * sp + i * 1.3) * r, (calm ? 0.2 : b.h * 0.6) + Math.sin(t * sp * 2 + i) * 0.2, Math.sin(t * sp + i * 1.3) * r + (calm ? 0 : 0.3));
            be.rotation.y = -(t * sp + i * 1.3);
          });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 84
  {
    id: 'snowman', name: 'Snowman', icon: '⛄', sky: ['#5a8ac0', '#f0f8ff'],
    intro: "Brrr! This snowman box is missing something.",
    hints: ["Look at the snowman's face.", "Snowmen have a special kind of nose.", "Drag the carrot onto the snowman's face."],
    winText: "Now that's a proper snowman!",
    test: [{ tap: 'box' }, { dragTo: 'carrot', to: 'snowface' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.2, d: 1.2, color: 0xf8fbff, lidColor: 0xf0f4ff, inside: 0xc0d8f0 });
      const head = group(sphere(0.45, 0xffffff)); touchable(head, 'snowface', 0.9, 0.9, 0.9); at(head, 0, 0.5, 0); b.lidPivot.add(head);
      const hat = group(at(cyl(0.3, 0.3, 0.04, 0x241a3a), 0, 0.35, 0), at(cyl(0.2, 0.2, 0.35, 0x241a3a), 0, 0.55, 0)); head.add(hat);
      const f = face(head, 0.46, 0.0, 0.55); f.mood('sad');
      [0.7, 0.45, 0.2].forEach(y => b.group.add(at(sphere(0.06, 0x241a3a), 0, b.h * y, b.d / 2 + 0.02)));
      const carrot = group(mesh(new THREE.ConeGeometry(0.07, 0.35, 10), mat(0xff8a3d))); carrot.rotation.z = Math.PI / 2;
      touchable(carrot, 'carrot', 0.5, 0.3, 0.3); at(carrot, -1.2, 0.08, 0.8); root.add(shadows(carrot));
      let done = false;
      const d = dropper(g, carrot, 1.6, () => worldPos(head), 120, () => {
        done = true; head.attach(carrot); carrot.position.set(0, 0, 0.55); carrot.rotation.set(Math.PI / 2, 0, 0);
        g.sfx('ding'); f.mood('happy'); g.say("My nose! Thank you!"); setTimeout(() => openAndWin(g, b, 0.6, true), 500);
      });
      return {
        root, spin, dragParts: ['carrot'],
        onTap(p) { if (p === 'snowface') { g.nope('Something is missing from my face...'); return true; } if (p === 'carrot') { g.nope('Crunchy! Where could it go?'); return true; } if (p === 'box' || p === 'lid') { g.nope('*sniff* I feel incomplete.'); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { if (!done) d.move(x, y); },
        onDragEnd() { if (!done) d.end(); },
      };
    },
  },
  // ------------------------------------------------------------------ 85
  {
    id: 'sunflower', name: 'Sunflower', icon: '🌻', sky: ['#4a8ad0', '#fff8c0'],
    intro: "This sunflower box is all droopy.",
    hints: ["Sunflowers love the sun.", "Where's the sun? Behind the box!", "Drag the box sideways to turn it round to face the sun."],
    winText: "It turned to the sun and bloomed!",
    test: [{ tap: 'box' }, { spin: [262, 0], ms: 800 }, { wait: 500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.3, h: 1.2, d: 1.2, color: 0x4ab04a, lidColor: 0x3aa03a });
      const flower = group(at(mesh(new THREE.CircleGeometry(0.4, 20), mat(0xffd23d)), 0, 0, 0), at(mesh(new THREE.CircleGeometry(0.2, 20), mat(0x6a3a1a)), 0, 0, 0.005));
      at(flower, 0, b.h * 0.55, b.d / 2 + 0.01); b.group.add(flower);
      const sun = group(mesh(new THREE.SphereGeometry(0.4, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffd23d })));
      for (let i = 0; i < 8; i++) { const r = at(mesh(new THREE.ConeGeometry(0.08, 0.25, 6), new THREE.MeshBasicMaterial({ color: 0xffb13d })), Math.cos(i * 0.785) * 0.55, Math.sin(i * 0.785) * 0.55, 0); r.rotation.z = i * 0.785 - Math.PI / 2; sun.add(r); }
      at(sun, 0, 2.2, -2.5); root.add(sun);
      let done = false, droop = 0.5;
      const fwd = new THREE.Vector3();
      return {
        root, spin,
        onTap(p) { if (p === 'box' || p === 'lid') { g.nope('*droop* ...so... dark...'); return true; } },
        update() {
          if (done) return;
          fwd.set(0, 0, 1).applyQuaternion(spin.quaternion);
          const face = -fwd.z; droop = 0.5 * (1 - Math.max(0, face));
          flower.rotation.x = droop;
          if (face > 0.85) {
            done = true; g.sfx('ding'); g.say('Ahh, sunshine!');
            g.tween(0.6, t => { flower.scale.setScalar(1 + easeOutBack(t) * 0.4); flower.rotation.x = 0; }, () => openAndWin(g, b, 0.6, true));
          }

        },
      };
    },
  },
  // ------------------------------------------------------------------ 86
  {
    id: 'clam', name: 'Clam', icon: '🦪', sky: ['#0a3a5a', '#90e0ff'],
    intro: "A clam! There's a pearl inside, but it's clammed up tight.",
    hints: ["You can't pry a clam open.", "Clams are very ticklish!", "Tickle it! Tap it lots of times, fast."],
    winText: "Hee hee! A pearl for you!",
    test: [{ taps: 'box', n: 10, gap: 70 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 0.7, d: 1.4, color: 0xf0c8d8, lidColor: 0xffd8e8, inside: 0xffe8f0 });
      for (let i = 0; i < 5; i++) b.group.add(at(mesh(new THREE.BoxGeometry(0.04, b.h * 0.9, 0.02), mat(0xd8a8b8)), -0.6 + i * 0.3, b.h * 0.5, b.d / 2 + 0.01));
      const m = masher(8, 0.4); let done = false;
      return {
        root, spin,
        onTap(p) {
          if (done) return true;
          if (p === 'box' || p === 'lid') {
            g.sfx('giggle'); b.lidPivot.rotation.x = -0.1; setTimeout(() => !done && (b.lidPivot.rotation.x = 0), 80);
            if (m.tap()) { done = true; g.say('HAHAHA! Stop! OK OK, here!'); openAndWin(g, b); }
            else g.say(m.count < 3 ? 'Hee!' : m.count < 6 ? 'Hee hee hee!' : 'HAHA! Stop it!');
            return true;
          }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 87
  {
    id: 'ants', name: 'Ant Farm', icon: '🐜', sky: ['#3a2a0a', '#f8e0b0'],
    intro: "Ants live in this box. They're strong, but they need a reason to come out.",
    hints: ["What do ants love?", "Food! There's a cookie on the table.", "Tap the cookie to make crumbs, then wait."],
    winText: "Teamwork! Ants can lift 50 times their weight.",
    test: [{ tap: 'cookie' }, { wait: 4000 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.2, d: 0.6, color: 0xc89a5a, lidColor: 0x8a6a3a });
      const glass = at(mesh(new THREE.PlaneGeometry(1.4, 1.1), mat(0xa0784a)), 0, b.h * 0.5, b.d / 2 + 0.005); b.group.add(glass);
      const tunnel = at(labelPlane(['〰 〰 〰'], 1.2, 0.6, { bg: '#a0784a', fg: '#6a4a2a' }), 0, b.h * 0.5, b.d / 2 + 0.01); b.group.add(tunnel);
      const cookie = group(mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.08, 20), mat(0xd8a050))); for (let i = 0; i < 5; i++) cookie.add(at(sphere(0.04, 0x4a2a1a), Math.cos(i * 1.3) * 0.15, 0.05, Math.sin(i * 1.3) * 0.15));
      touchable(cookie, 'cookie', 0.6, 0.3, 0.6); at(cookie, 1.2, 0.04, 0.7); root.add(shadows(cookie));
      const ants = Array.from({ length: 10 }, () => { const a = group(sphere(0.04, 0x241a1a), at(sphere(0.03, 0x241a1a), 0, 0, 0.05)); a.visible = false; root.add(a); return a; });
      let t0 = -1, done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'cookie' && t0 < 0) { t0 = 0; g.sfx('crack'); g.say('Crumbs! Now... who smells cookie?'); cookie.scale.setScalar(0.7); return true; }
          if (p === 'cookie') { g.nope('Enough crumbs. Wait for the ants!'); return true; }
          if (p === 'box' || p === 'lid') { g.nope(t0 >= 0 ? 'Here they come...' : 'The ants are busy inside.'); return true; }
        },
        update(dt) {
          if (t0 < 0 || done) return;
          t0 += dt;
          ants.forEach((a, i) => {
            const k = Math.max(0, Math.min(1, (t0 - i * 0.12) / 1.5)); a.visible = k > 0;
            if (t0 < 2.2) a.position.set(-0.6 + i * 0.13 + k * 0, b.h + 0.02, 0.2 * Math.sin(i)); else { const k2 = Math.min(1, (t0 - 2.2) / 0.8); a.position.set(-0.6 + i * 0.13, b.h + 0.02 + k2 * 0.6, 0.2 * Math.sin(i)); }
          });
          if (t0 > 2.2) { const k2 = Math.min(1, (t0 - 2.2) / 0.8); b.lidPivot.position.y = b.h + k2 * 0.6; }
          if (t0 > 3.0) { done = true; g.say('Heave-ho! Teamwork!'); g.tween(0.5, t => { b.lidPivot.position.x = t * 2.5; }, () => winTop(g, b)); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 88
  {
    id: 'catbox', name: 'Cat Nap', icon: '🐈', sky: ['#2a1a3a', '#e0c8f0'],
    intro: "A cat is sleeping on the lid. Cats LOVE boxes.",
    hints: ["The cat won't budge if you poke it.", "Cats can't resist a laser dot.", "Tap the laser pointer, then drag the red dot away."],
    winText: "Zoom! The cat chased it away.",
    test: [{ tap: 'cat' }, { tap: 'laser' }, { drag: 'dot', dx: 300, dy: 60 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.0, d: 1.2 });
      const cat = group(at(sphere(0.35, 0xff9a3d), 0, 0.25, 0), at(sphere(0.22, 0xff9a3d), 0.35, 0.35, 0.1), at(mesh(new THREE.ConeGeometry(0.07, 0.15, 4), mat(0xff9a3d)), 0.45, 0.55, 0.1), at(mesh(new THREE.ConeGeometry(0.07, 0.15, 4), mat(0xff9a3d)), 0.28, 0.55, 0.2));
      (cat.children[0] as THREE.Mesh).scale.set(1.3, 0.6, 1);
      touchable(cat, 'cat', 1.1, 0.7, 0.8, 0.1, 0.3, 0); at(cat, 0, 0.05, 0); b.lidPivot.add(shadows(cat));
      const zz = at(labelPlane(['z z Z'], 0.6, 0.25, { bg: undefined, fg: '#ffffff' }), 0.4, 0.9, 0); b.lidPivot.add(zz);
      // the laser lies in front of the box (in view on a narrow phone), with a red tip and a button
      const laser = group(at(cyl(0.07, 0.07, 0.55, 0x3a3a48), 0, 0, 0), at(cyl(0.075, 0.075, 0.06, 0xff3030), 0.29, 0, 0), at(cyl(0.03, 0.03, 0.04, 0xff3030), -0.05, 0.075, 0));
      laser.children[0].rotation.z = Math.PI / 2; laser.children[1].rotation.z = Math.PI / 2;
      touchable(laser, 'laser', 0.9, 0.45, 0.5); laser.rotation.y = 0.35; at(laser, -0.45, 0.07, 1.15); root.add(shadows(laser));
      const dotMat = (c: number, o: number) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false });
      const dot = group(mesh(new THREE.CircleGeometry(0.22, 24), dotMat(0xff4040, 0.35)), mesh(new THREE.CircleGeometry(0.1, 20), dotMat(0xff1a1a, 1)));
      for (const c of dot.children) { c.rotation.x = -Math.PI / 2; c.renderOrder = 5; }
      dot.children[1].position.y = 0.002;
      touchable(dot, 'dot', 0.6, 0.15, 0.6); dot.visible = false; at(dot, 0.45, 0.02, 1.2); root.add(dot);
      let on = false, done = false;
      return {
        root, spin, dragParts: ['dot'],
        onTap(p) {
          if (p === 'cat') { g.sfx('giggle'); g.nope(cycle(['Mrrrow. *doesn\'t move*', 'Purrrr... zzz.', '*flicks tail* Nope.'])()); return true; }
          if (p === 'laser' && !on) { on = true; dot.visible = true; g.sfx('zap'); g.say('A red dot! The cat opened one eye...'); return true; }
          if (p === 'laser') { g.nope('Move the red dot!'); return true; }
          if (p === 'box' || p === 'lid') { g.nope('The cat is sleeping on it!'); return true; }
        },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { if (done) return; const pt = g.toPlane(x, y, 0.02); if (pt) dot.position.set(pt.x, 0.02, pt.z); },
        update(dt) { if (on && !done) { const k = 1 + Math.sin(performance.now() / 160) * 0.12; dot.scale.set(k, 1, k); } void dt; },
        onDragEnd() {
          if (done || !on) return;
          if (Math.hypot(dot.position.x, dot.position.z) > 1.3) {
            done = true; g.sfx('whoosh'); g.say('MEOW! *pounce*'); zz.visible = false; root.attach(cat);
            flyTo(g, cat, dot.position.clone(), 0.5, () => openAndWin(g, b), 0.8);
          } else g.say('The cat\'s watching... move it further!');
        },
      };
    },
  },
  // ------------------------------------------------------------------ 89
  {
    id: 'volcano', name: 'Volcano', icon: '🌋', sky: ['#4a1a0a', '#ffb080'],
    intro: "A science fair volcano box! Make it erupt.",
    hints: ["You need two ingredients.", "Baking soda AND vinegar.", "Drag the baking soda into the crater, then the vinegar."],
    winText: "KABOOM! Science!",
    test: [{ dragTo: 'soda', to: 'crater' }, { dragTo: 'vinegar', to: 'crater' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 0.9, d: 1.4, color: 0x8a5a3a, lidColor: 0x7a4a2a, inside: 0xff5a1a });
      const cone = at(mesh(new THREE.CylinderGeometry(0.25, 0.75, 0.6, 20, 1, true), mat(0x7a4a2a)), 0, 0.3, 0); b.lidPivot.add(shadows(cone));
      const crater = group(at(mesh(new THREE.CircleGeometry(0.25, 20), mat(0x3a1a0a)), 0, 0, 0)); crater.children[0].rotation.x = -Math.PI / 2;
      touchable(crater, 'crater', 0.6, 0.2, 0.6); at(crater, 0, 0.61, 0); b.lidPivot.add(crater);
      const mkJar = (lbl: string, c: string, x: number, name: string) => { const j = group(at(cyl(0.14, 0.14, 0.4, 0xffffff), 0, 0.2, 0), at(labelPlane([lbl], 0.28, 0.14, { bg: c, fg: '#ffffff' }), 0, 0.2, 0.145)); touchable(j, name, 0.45, 0.6, 0.45, 0, 0.2, 0); at(j, x, 0, 0.9); root.add(shadows(j)); return j; };
      const soda = mkJar('SODA', '#3d9aff', -1.2, 'soda'), vin = mkJar('VINEGAR', '#e0302a', 1.2, 'vinegar');
      const lava: THREE.Object3D[] = [];
      let hasSoda = false, done = false;
      const pour = (o: THREE.Object3D) => { o.position.copy(worldPos(crater, V(0, 0.35, 0))); o.rotation.z = 2.2; };
      const ds = dropper(g, soda, 1.4, () => worldPos(crater), 120, () => { hasSoda = true; pour(soda); g.sfx('rub'); g.say('Soda in! Something is missing...'); setTimeout(() => (soda.visible = false), 500); });
      const dv = dropper(g, vin, 1.4, () => worldPos(crater), 120, () => {
        if (!hasSoda) { g.nope('Fizz... nothing. Vinegar alone isn\'t enough!'); return false; }
        done = true; pour(vin); g.sfx('splash'); setTimeout(() => (vin.visible = false), 400);
        g.say('Fizz... FIZZ... KABOOM!');
        for (let i = 0; i < 14; i++) { const s = sphere(0.08, i % 2 ? 0xff5a1a : 0xffd23d); root.add(s); const to = V((Math.random() - 0.5) * 3, 0.1, (Math.random() - 0.5) * 2.5); const from = worldPos(crater); g.tween(0.9, t => { s.position.lerpVectors(from, to, t); s.position.y += Math.sin(t * Math.PI) * 1.4; }); lava.push(s); }
        setTimeout(() => { g.sfx('drum'); const ly = b.lidPivot.position.y; g.tween(0.6, t => { b.lidPivot.position.y = ly + easeOutBack(t) * 1.4; b.lidPivot.rotation.z = t; }, () => winTop(g, b)); }, 500);
      });
      return {
        root, spin, dragParts: ['soda', 'vinegar'],
        onTap(p) { if (p === 'soda' || p === 'vinegar') { g.nope('Pour it in the volcano!'); return true; } if (p === 'crater' || p === 'box' || p === 'lid') { g.nope('A volcano needs ingredients.'); return true; } },
        onDrag(p, _dx, _dy, _tx, _ty, x, y) { if (!done) (p === 'soda' ? ds : dv).move(x, y); },
        onDragEnd(p) { if (!done) (p === 'soda' ? ds : dv).end(); },
      };
    },
  },
  // ------------------------------------------------------------------ 90
  {
    id: 'treasure', name: 'Treasure Map', icon: '🗺️', sky: ['#1a4a6a', '#a8f0e0'],
    intro: "Nature finale! A treasure map. X marks the spot!",
    hints: ["The box is a map. Where's the X?", "Treasure is buried. You'll have to dig!", "Rub the X back and forth to dig."],
    winText: "Ahoy! Buried treasure!",
    test: [{ tap: 'box' }, { rub: 'xspot', n: 10 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 2.0, h: 1.3, d: 1.0, color: 0xe8d4a8, lidColor: 0xf0dcb0, inside: 0x8a5a2a });
      const fz = b.d / 2 + 0.005;
      const map = at(labelPlane(['~ ~ ~        ', '🌴      ', '      ~ ~ ~'], 1.8, 1.1, { bg: '#f0dcb0', fg: '#4a8ac0', border: '#8a5a2a' }), 0, b.h * 0.5, fz); b.group.add(map);
      const x = touchable(group(labelPlane(['X'], 0.7, 0.7, { bg: undefined, fg: '#c42a2a' })), 'xspot', 1.0, 0.8, 0.15); at(x, 0.45, b.h * 0.42, fz + 0.01); b.group.add(x);
      const hole = at(mesh(new THREE.CircleGeometry(0.3, 20), mat(0x6a4a2a)), 0.45, b.h * 0.42, fz + 0.005); hole.scale.setScalar(0.01); b.group.add(hole);
      let done = false;
      const r = rubber(g, 1300, k => { hole.scale.setScalar(Math.max(0.01, k)); }, () => {
        done = true; g.sfx('knock'); g.say('CLUNK! Hit something!');
        const chest = group(at(block(0.5, 0.3, 0.35, 0x8a5a2a), 0, 0, 0), at(block(0.52, 0.05, 0.37, 0xffd23d), 0, 0.05, 0)); at(chest, 0.45, b.h * 0.42, 0); b.group.add(chest);
        g.tween(0.6, t => { chest.position.z = easeOutBack(t) * (b.d / 2 + 0.4); chest.position.y = b.h * 0.42 + Math.sin(t * Math.PI) * 0.3; }, () => g.win(worldPos(chest, V(0, 0.2, 0))));
      });
      return {
        root, spin, dragParts: ['xspot'],
        onTap(p) { if (p === 'xspot') { g.nope('X marks the spot! Dig, dig!'); return true; } if (p === 'box' || p === 'lid') { g.nope('Find the X!'); return true; } },
        onDrag(_p, dx, dy) { if (!done) r.rub(dx, dy); },
      };
    },
  },
];
