// Channel 7: Sports. Get physical with the boxes.
import * as THREE from 'three';
import type { LevelDef, Game } from '../types';
import {
  V, mesh, at, group, boxOn, frontLabel, shadows, touchable, mat, sign, openAndWin, winTop, worldPos, display, cyl, sphere, easeInOut, block, dragTo, masher,
} from '../kit';

function flyTo(g: Game, o: THREE.Object3D, to: THREE.Vector3, dur: number, done: () => void, arc = 0.4) {
  const from = o.position.clone();
  g.tween(dur, t => { o.position.lerpVectors(from, to, easeInOut(t)); o.position.y += Math.sin(t * Math.PI) * arc; }, done);
}
const soccer = () => { const s = group(mesh(new THREE.IcosahedronGeometry(0.22, 1), mat(0xffffff))); for (let i = 0; i < 6; i++) { const a = i * 1.05; s.add(at(mesh(new THREE.SphereGeometry(0.06, 8, 6), mat(0x241a3a)), Math.cos(a) * 0.19, Math.sin(a * 1.7) * 0.1, Math.sin(a) * 0.19)); } return s; };

export const CH7: LevelDef[] = [
  // ------------------------------------------------------------------ 61
  {
    id: 'kick', name: 'Goal!', icon: '⚽', sky: ['#1a4a1a', '#b0f0a0'],
    intro: "Welcome to the Sports channel! This box is a goal. Score!",
    hints: ["Tapping the ball is just a little nudge.", "You need a real KICK.", "Swipe fast UP from the ball towards the goal."],
    winText: "GOOOOOAL!",
    test: [{ tap: 'ball' }, { swipe: [0, -320], from: 'ball' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.8, h: 1.2, d: 0.9, color: 0xffffff, lidColor: 0xf0f0f0, inside: 0x2a6a2a });
      const net = at(sign(['GOAL'], 1.4, 0.8, { bg: '#e8f4e8', fg: '#2e8a2a', border: '#2e8a2a' }), 0, b.h * 0.5, b.d / 2 + 0.01); b.group.add(net);
      const ball = soccer(); touchable(ball, 'ball', 0.6, 0.6, 0.6); at(ball, 0, 0.22, 1.6); root.add(shadows(ball));
      g.holdSpin(true);
      let done = false;
      return {
        root, spin,
        onTap(p) { if (p === 'ball') { g.sfx('tap'); g.tween(0.3, t => { ball.position.z = 1.6 - Math.sin(t * Math.PI) * 0.1; }); g.nope('Tap tap. That\'s not a kick!'); return true; } if (p === 'box' || p === 'lid') { g.nope("It's a goal! Kick the ball in."); return true; } },
        onSwipe(speed, _o, _dx, dy) {
          if (done) return;
          if (dy > -60) return;
          if (speed < 0.7) { g.say('Harder! Really boot it!'); return; }
          done = true; g.sfx('punch');
          flyTo(g, ball, V(0, 0.6, 0.6), 0.4, () => { g.sfx('whoosh'); g.say('GOOOAL!'); g.holdSpin(false); openAndWin(g, b, 0.6, true); }, 0.5);
        },
        update(dt) { if (!done) ball.rotation.y += dt; },
      };
    },
  },
  // ------------------------------------------------------------------ 62
  {
    id: 'hoops', name: 'Hoops', icon: '🏀', sky: ['#4a2a0a', '#ffc890'],
    intro: "Nothing but net! Shoot a basket.",
    hints: ["The ball is on the table.", "The hoop is on top of the box.", "Drag the basketball up into the hoop."],
    winText: "Swish! Three points!",
    test: [{ tap: 'box' }, { dragTo: 'ball', to: 'hoop' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.0, d: 1.2, color: 0x2b6fd1, lidColor: 0x1b5fc1 });
      const pole = at(cyl(0.05, 0.05, 1.4, 0x9aa2ae), 0, 0.7, -0.45); const board = at(block(1.1, 0.7, 0.06, 0xffffff), 0, 1.5, -0.45);
      const hoop = group(mesh(new THREE.TorusGeometry(0.25, 0.03, 8, 24), mat(0xff6a1a))); hoop.children[0].rotation.x = Math.PI / 2;
      touchable(hoop, 'hoop', 0.7, 0.3, 0.6); at(hoop, 0, 1.3, -0.15);
      b.lidPivot.add(pole, board, hoop);
      const ball = sphere(0.2, 0xff8a3d); touchable(ball, 'ball', 0.55, 0.55, 0.55); at(ball, 1.2, 0.2, 0.8); root.add(ball);
      let done = false;
      const d = dragTo(g, ball, 0.9, () => worldPos(hoop), 130, () => {
        done = true; g.sfx('whoosh'); const top = worldPos(hoop, V(0, 0.4, 0)); ball.position.copy(top);
        g.tween(0.5, t => { ball.position.y = top.y - t * 0.9; }, () => { g.say('Swish!'); g.sfx('ding'); openAndWin(g, b); });
      });
      return {
        root, spin, dragParts: ['ball'],
        onTap(p) { if (p === 'ball') { g.sfx('boing'); g.nope('Bounce bounce! Now shoot it.'); return true; } if (p === 'box' || p === 'lid' || p === 'hoop') { g.nope('Score a basket!'); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { if (!done) d.move(x, y); },
        onDragEnd() { if (!done) d.end(); },
      };
    },
  },
  // ------------------------------------------------------------------ 63
  {
    id: 'bowling', name: 'Bowling', icon: '🎳', sky: ['#2a1a4a', '#d0b0ff'],
    intro: "Ten pins... well, three pins. And a box.",
    hints: ["Bowling balls get rolled, not thrown.", "Knock down the pins in front of the box.", "Drag the ball forward toward the pins and let go."],
    winText: "STRIKE!",
    test: [{ tap: 'pin' }, { drag: 'bowl', dx: 0, dy: -200, ms: 250 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.1, d: 1.0, color: 0x8a6a4a, lidColor: 0x7a5a3a });
      frontLabel(b, ['STRIKE', 'TO OPEN'], { bg: '#ffffff', fg: '#8a3ab0', h: b.h * 0.42 });
      const pins = [-0.35, 0, 0.35].map(x => { const p = group(at(mesh(new THREE.CapsuleGeometry(0.09, 0.3, 4, 10), mat(0xffffff)), 0, 0.24, 0), at(mesh(new THREE.TorusGeometry(0.09, 0.02, 6, 12), mat(0xe0302a)), 0, 0.36, 0)); (p.children[1] as THREE.Mesh).rotation.x = Math.PI / 2; touchable(p, 'pin', 0.25, 0.5, 0.25, 0, 0.24, 0); at(p, x, 0, 0.85); root.add(shadows(p)); return p; });
      const bowl = sphere(0.24, 0x2a2a6a); touchable(bowl, 'bowl', 0.6, 0.6, 0.6); at(bowl, 0, 0.24, 2.0); root.add(bowl);
      g.holdSpin(true);
      let done = false;
      return {
        root, spin, dragParts: ['bowl'],
        onTap(p) { if (p === 'pin') { g.nope('Knocking them over by hand is cheating!'); return true; } if (p === 'bowl') { g.nope('Roll it!'); return true; } if (p === 'box' || p === 'lid') { g.nope('Get a strike!'); return true; } },
        onDrag(_p, _dx, _dy, tx) { if (!done) bowl.position.x = Math.max(-0.6, Math.min(0.6, tx / 200)); },
        onDragEnd(_p, _tx, ty) {
          if (done) return;
          if (ty > -80) { bowl.position.x = 0; g.nope('Roll it forward, toward the pins!'); return; }
          done = true; g.sfx('rub');
          g.tween(0.5, t => { bowl.position.z = 2.0 - t * 1.2; bowl.rotation.x -= 0.3; }, () => {
            g.sfx('drum'); g.say('STRIKE!');
            pins.forEach((p, i) => g.tween(0.5, t => { p.rotation.x = -t * 1.5; p.rotation.z = (i - 1) * t; p.position.z = 0.85 - t * 0.2; }));
            setTimeout(() => { g.holdSpin(false); openAndWin(g, b, 0.6, true); }, 500);
          });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 64
  {
    id: 'golf', name: 'Hole in One', icon: '⛳', sky: ['#2a4a1a', '#d8ffb8'],
    intro: "There's a hole in this box. Can you get a hole in one?",
    hints: ["You need the golf club.", "Golfers swing the club BACK before they hit.", "Drag the club to the left, then let go."],
    winText: "Hole in one! Fore!",
    test: [{ tap: 'golfball' }, { drag: 'club', dx: -160, dy: 0 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.1, d: 1.2, color: 0x4ab04a, lidColor: 0x3aa03a });
      const hole = at(mesh(new THREE.CircleGeometry(0.16, 20), mat(0x0a1a0a)), 0, 0.2, b.d / 2 + 0.01); b.group.add(hole);
      const flag = group(at(cyl(0.02, 0.02, 0.9, 0xffffff), 0, 0.45, 0), at(mesh(new THREE.PlaneGeometry(0.35, 0.22), mat(0xe0302a, { side: THREE.DoubleSide })), 0.18, 0.78, 0)); at(flag, 0.4, 0.06, 0); b.lidPivot.add(flag);
      const ball = sphere(0.08, 0xffffff); touchable(ball, 'golfball', 0.35, 0.35, 0.35); at(ball, 0, 0.08, 1.3); root.add(ball);
      const club = group(at(mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 8), mat(0x9aa2ae)), 0, 0.5, 0), at(mesh(new THREE.BoxGeometry(0.22, 0.08, 0.1), mat(0x3a3a48)), -0.08, 0.02, 0));
      touchable(club, 'club', 0.35, 1.1, 0.35, 0, 0.5, 0); at(club, 0.25, 0.04, 1.3); root.add(shadows(club));
      let done = false;
      return {
        root, spin, dragParts: ['club'],
        onTap(p) { if (p === 'golfball') { g.nope('Use the club!'); return true; } if (p === 'club') { g.nope('Swing it back first!'); return true; } if (p === 'box' || p === 'lid') { g.nope('Hit the ball into the hole.'); return true; } },
        onDrag(_p, _dx, _dy, tx) { if (!done) club.rotation.z = Math.max(-1.2, Math.min(0.4, tx / 150)) * -1; },
        onDragEnd(_p, tx) {
          if (done) return;
          if (tx > -60) { club.rotation.z = 0; g.nope('Swing BACK first. Drag it the other way!'); return; }
          done = true; const a = club.rotation.z;
          g.tween(0.15, t => { club.rotation.z = a * (1 - t) - 0.5 * t; }, () => {
            g.sfx('click');
            g.tween(0.7, t => { ball.position.z = 1.3 - t * (1.3 - b.d / 2); ball.position.y = 0.08 + Math.sin(t * Math.PI) * 0.15 + t * 0.12; }, () => { ball.visible = false; g.sfx('ding'); g.say('Hole in one!'); openAndWin(g, b, 0.6, true); });
          });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 65
  {
    id: 'karate', name: 'Karate', icon: '🥋', sky: ['#4a0a0a', '#ffb0a0'],
    intro: "There's a wooden board nailed across the lid. HI-YAH?",
    hints: ["You can't pull the board off.", "Karate masters CHOP boards.", "Swipe fast DOWN across the board."],
    winText: "HI-YAH! Black belt!",
    test: [{ tap: 'board' }, { swipe: [0, 320], from: 'board' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.1, d: 1.2 });
      frontLabel(b, ['DOJO'], { bg: '#ffffff', fg: '#c42a2a', h: b.h * 0.3 });
      const halves = [-1, 1].map(k => { const h = at(block(0.8, 0.08, 0.45, 0xd0a060), k * 0.4, 0.06, 0); return h; });
      const board = touchable(group(...halves), 'board', 1.7, 0.4, 0.6, 0, 0.1, 0); b.lidPivot.add(board);
      g.holdSpin(true);
      let done = false;
      return {
        root, spin,
        onTap(p) { if (p === 'board') { g.sfx('knock'); g.nope('Ow! That\'s not how karate works.'); return true; } if (p === 'box' || p === 'lid') { g.nope('The board is in the way.'); return true; } },
        onSwipe(speed, _o, _dx, dy) {
          if (done || dy < 60) return;
          if (speed < 0.7) { g.say('More power! HI-YAH!'); return; }
          done = true; g.sfx('punch'); g.say('HI-YAH!');
          g.tween(0.5, t => halves.forEach((h, i) => { const k = i ? 1 : -1; h.position.x = k * (0.4 + t * 0.8); h.position.y = 0.06 + Math.sin(t * Math.PI) * 0.4 - t * 0.6; h.rotation.z = k * t * 1.5; }), () => { g.holdSpin(false); openAndWin(g, b); });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 66
  {
    id: 'tug', name: 'Tug of War', icon: '🪢', sky: ['#3a2a1a', '#f0d8b0'],
    intro: "Something inside is holding the rope. Pull!",
    hints: ["One pull isn't enough.", "Whoever's in there is strong!", "Drag the rope to the right three times."],
    winText: "You win the tug of war!",
    test: [{ drag: 'rope', dx: 220, dy: 0 }, { drag: 'rope', dx: 220, dy: 0 }, { drag: 'rope', dx: 220, dy: 0 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.2, d: 1.2 });
      frontLabel(b, ['PULL', 'HARD'], { bg: '#fff7e6', fg: '#8a5a2a', h: b.h * 0.4 });
      b.lidPivot.rotation.x = -0.15;
      const rope = group(at(mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8), mat(0xd0b070)), 0, 0, 0)); rope.children[0].rotation.z = Math.PI / 2;
      touchable(rope, 'rope', 1.6, 0.3, 0.3); at(rope, b.w / 2 + 0.7, b.h - 0.05, 0.2); b.group.add(rope);
      const meter = display(0.8, 0.16, '■□□'); at(meter.mesh, 0, b.h + 0.5, 0); b.group.add(meter.mesh);
      let pulls = 0, done = false;
      const x0 = b.w / 2 + 0.7;
      return {
        root, spin, dragParts: ['rope'],
        onTap(p) { if (p === 'rope') { g.nope('Pull it! Drag it away from the box.'); return true; } if (p === 'box' || p === 'lid') { g.nope('Pull the rope!'); return true; } },
        onDrag(_p, _dx, _dy, tx) { if (!done) rope.position.x = x0 + Math.max(0, Math.min(0.6, tx / 300)); },
        onDragEnd(_p, tx) {
          if (done) return;
          if (tx > 120) {
            pulls++; g.sfx('creak'); meter.set(['■□□', '■■□', '■■■'][Math.min(2, pulls)]);
            if (pulls >= 3) { done = true; g.say('Whoa! You pulled it right open!'); g.tween(0.4, t => { rope.position.x = x0 + 0.6 + t; }, () => openAndWin(g, b, 0.6, true)); return; }
            g.say(pulls === 1 ? 'Hnngh! It pulled back!' : 'Almost! One more!');
          } else g.nope('Pull harder!');
          g.tween(0.3, t => { rope.position.x = rope.position.x + (x0 - rope.position.x) * t; });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 67
  {
    id: 'weights', name: 'Heavy Lifting', icon: '🏋️', sky: ['#2a2a3a', '#c8c8e0'],
    intro: "A barbell is sitting on the lid. Can you lift it?",
    hints: ["A quick tap won't lift it.", "Weightlifters hold it up... and HOLD...", "Press and HOLD the barbell."],
    winText: "Strong! Feel the burn.",
    test: [{ tap: 'barbell' }, { hold: 'barbell', ms: 3000 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.0, d: 1.2, color: 0x6a6a78, lidColor: 0x5a5a68 });
      const bar = group(at(mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 8), mat(0xd4d4dc)), 0, 0, 0));
      bar.children[0].rotation.z = Math.PI / 2;
      [-1, 1].forEach(k => { const w = at(mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.14, 20), mat(0x241a3a)), k * 1.0, 0, 0); w.rotation.z = Math.PI / 2; bar.add(w); });
      touchable(bar, 'barbell', 2.4, 0.7, 0.7); at(bar, 0, 0.35, 0); b.lidPivot.add(shadows(bar));
      let done = false;
      return {
        root, spin, holdParts: ['barbell'],
        onTap(p) { if (p === 'barbell') { g.sfx('thud'); g.nope('Hup! ...Too heavy for a quick tap.'); return true; } if (p === 'lid' || p === 'box') { g.nope('The barbell is in the way.'); return true; } },
        onHold(_p, secs) {
          if (done) return;
          bar.position.y = 0.35 + Math.min(1, secs / 2) * 0.9; bar.rotation.z = Math.sin(secs * 20) * 0.03;
          if (secs > 2) { done = true; g.say('HNNNNG! YEAH!'); g.sfx('drum'); g.tween(0.6, t => { bar.position.x = t * 2.5; b.lidPivot.rotation.x = -1.8 * easeInOut(t); }, () => winTop(g, b)); }
        },
        onHoldEnd() { if (!done) { g.sfx('thud'); g.tween(0.2, t => { bar.position.y = bar.position.y + (0.35 - bar.position.y) * t; }); g.say('Clang! Hold it longer!'); } },
      };
    },
  },
  // ------------------------------------------------------------------ 68
  {
    id: 'darts', name: 'Bullseye', icon: '🎯', sky: ['#3a0a1a', '#ffb8c8'],
    intro: "Hit the bullseye to open the box.",
    hints: ["Throw the dart at the board.", "Only the very middle counts.", "Drag the dart right onto the red centre."],
    winText: "BULLSEYE!",
    test: [{ tap: 'bull' }, { dragTo: 'dart', to: 'bull' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.6, d: 1.0, color: 0x3a2a1a, lidColor: 0x2a1a0a });
      const rings = [0.7, 0.55, 0.4, 0.25].map((r, i) => at(mesh(new THREE.CircleGeometry(r, 32), mat(i % 2 ? 0xffffff : 0x2a8a3a)), 0, b.h * 0.5, b.d / 2 + 0.005 + i * 0.002));
      const bull = group(mesh(new THREE.CircleGeometry(0.1, 20), mat(0xe0302a))); touchable(bull, 'bull', 0.22, 0.22, 0.1); at(bull, 0, b.h * 0.5, b.d / 2 + 0.015);
      b.group.add(...rings, bull);
      const dart = group(at(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 8), mat(0xffd23d)), 0, 0, 0), at(mesh(new THREE.ConeGeometry(0.06, 0.12, 4), mat(0x2b6fd1)), 0, -0.2, 0));
      dart.rotation.x = Math.PI / 2; touchable(dart, 'dart', 0.35, 0.6, 0.35); at(dart, 1.2, 0.05, 1.0); root.add(shadows(dart));
      let done = false, misses = 0;
      const d = dragTo(g, dart, 1.2, () => worldPos(bull), 45, () => {
        done = true; g.sfx('click'); dart.position.copy(worldPos(bull, V(0, 0, 0.2))); g.say('BULLSEYE!');
        setTimeout(() => openAndWin(g, b, 0.6, true), 400);
      }, () => { misses++; g.nope(misses > 1 ? 'Closer to the middle!' : 'Missed!'); });
      return {
        root, spin, dragParts: ['dart'],
        onTap(p) { if (p === 'bull' || p === 'box' || p === 'lid') { g.nope('Throw the dart!'); return true; } if (p === 'dart') { g.nope('Pick it up and aim it!'); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { if (!done) d.move(x, y); },
        onDragEnd() { if (!done) d.end(); },
      };
    },
  },
  // ------------------------------------------------------------------ 69
  {
    id: 'relay', name: 'Relay Race', icon: '🏃', sky: ['#1a3a4a', '#b8e8ff'],
    intro: "The box is waiting for the baton! Pass it on!",
    hints: ["A relay runner needs the baton.", "There's a hand reaching out of the box.", "Drag the baton into the waiting hand."],
    winText: "Great handoff!",
    test: [{ tap: 'hand' }, { dragTo: 'baton', to: 'hand' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.2, d: 1.2, color: 0xe0302a, lidColor: 0xd0202a });
      frontLabel(b, ['RELAY', 'TEAM'], { bg: '#ffffff', fg: '#c42a2a', h: b.h * 0.4 });
      b.lidPivot.rotation.x = -0.2;
      const hand = group(at(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 10), mat(0xffd0a0)), 0, 0, 0), at(sphere(0.12, 0xffd0a0), 0, 0.3, 0));
      hand.rotation.z = -1.2; touchable(hand, 'hand', 0.6, 0.6, 0.5, 0, 0.2, 0); at(hand, b.w / 2 + 0.1, b.h + 0.05, 0.2); b.group.add(hand);
      const baton = group(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 12), mat(0xffd23d))); baton.rotation.z = Math.PI / 2;
      touchable(baton, 'baton', 0.6, 0.3, 0.3); at(baton, -1.2, 0.06, 0.8); root.add(shadows(baton));
      let done = false;
      const d = dragTo(g, baton, 1.0, () => worldPos(hand, V(0, 0.3, 0)), 120, () => {
        done = true; g.sfx('ding'); g.say('Got it! GO GO GO!');
        hand.attach(baton); baton.position.set(0, 0.3, 0);
        g.tween(0.6, t => { hand.rotation.z = -1.2 + t * 2; }, () => openAndWin(g, b, 0.6, true));
      });
      return {
        root, spin, dragParts: ['baton'],
        onTap(p) { if (p === 'hand') { g.sfx('giggle'); g.nope('High five! ...no, it wants the baton.'); return true; } if (p === 'baton') { g.nope('Pass it!'); return true; } if (p === 'box' || p === 'lid') { g.nope('The runner is waiting!'); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { if (!done) d.move(x, y); },
        onDragEnd() { if (!done) d.end(); },
        update(_dt, t) { if (!done) hand.rotation.x = Math.sin(t * 4) * 0.2; },
      };
    },
  },
  // ------------------------------------------------------------------ 70
  {
    id: 'race', name: 'Big Race', icon: '🏁', sky: ['#1a1a1a', '#e0e0e0'],
    intro: "Sports finale! The box is racing to the finish line. Cheer it on!",
    hints: ["The box runs when you tap it.", "One tap is one step.", "Tap the box really fast, again and again!"],
    winText: "FIRST PLACE! What a race!",
    test: [{ taps: 'box', n: 14, gap: 70 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.0, h: 0.9, d: 0.9, color: 0x2b6fd1, lidColor: 0x1b5fc1 });
      frontLabel(b, ['7'], { bg: '#ffffff', fg: '#2b6fd1', h: b.h * 0.5, w: b.w * 0.5 });
      const track = at(mesh(new THREE.PlaneGeometry(2.6, 1.2), mat(0xd06a3a)), 0.05, 0.02, 0); track.rotation.x = -Math.PI / 2;
      const finish = at(mesh(new THREE.PlaneGeometry(0.15, 1.2), mat(0xffffff)), 0.95, 0.025, 0); finish.rotation.x = -Math.PI / 2;
      root.add(track, finish);
      const m = masher(1, 0.5);
      let x = -0.75, speed = 0, done = false, lastTap = 0;
      spin.position.x = x;
      return {
        root, spin,
        onTap(p) {
          if (done || !(p === 'box' || p === 'lid')) return;
          m.tap(); const now = performance.now() / 1000;
          speed = Math.min(3, speed + (now - lastTap < 0.4 ? 0.6 : 0.25)); lastTap = now;
          g.sfx('tap'); return true;
        },
        update(dt, t) {
          if (done) return;
          x += speed * dt * 0.6; speed = Math.max(0, speed - dt * 1.8);
          spin.position.x = x; spin.position.y = b.h / 2 + Math.abs(Math.sin(t * 12)) * 0.05 * Math.min(1, speed);
          if (speed < 0.05 && x > -0.65 && x < 0.85 && Math.floor(t) % 4 === 0 && Math.floor(t - dt) % 4 === 3) g.say('Faster! Tap tap tap!');
          if (x > 0.85) { done = true; g.sfx('win'); g.say('FIRST PLACE!'); openAndWin(g, b, 0.6, true); }
        },
      };
    },
  },
];
