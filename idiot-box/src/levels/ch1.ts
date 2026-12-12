// Channel 1: Basics. Ten boxes, each opened by a trick.
import * as THREE from 'three';
import type { LevelDef } from '../types';
import { note } from '../audio';
import {
  V, mesh, worldPos, hitbox, cycle, stand, popLid, makeBox, frontLabel, lidLabel, tape, part, shadows,
  easeInOut, easeOutBack, mat, labelPlane, labelTexture, openAndWin,
} from '../kit';

export const CH1: LevelDef[] = [
  // ------------------------------------------------------------------ 1
  {
    id: 'push', name: 'Push', icon: '🚪', sky: ['#3b2a63', '#ff9ec4'],
    intro: "An easy one to start. Open the box!",
    hints: ["Signs on doors aren't always right.", "What's the opposite of PUSH?", "Drag the knob DOWN, toward you, to pull the door open."],
    winText: "You pulled it off!",
    test: [{ drag: 'knob', dx: 0, dy: 150 }],
    build(g) {
      const b = makeBox({ w: 1.6, h: 1.6, d: 1.4 });
      tape(b);
      const { root, spin } = stand(b);
      const dw = b.w - 0.24, dh = b.h * 0.78;
      const hole = mesh(new THREE.PlaneGeometry(dw, dh), mat(0x2a1a0e));
      hole.position.set(0, b.h * 0.45, b.d / 2 + 0.004);
      const doorPivot = new THREE.Group();
      const baseZ = b.d / 2 + 0.01;
      doorPivot.position.set(-dw / 2, b.h * 0.45, baseZ);
      const door = part(mesh(new THREE.BoxGeometry(dw, dh, 0.06), mat(0xc98a4b)), 'door');
      door.position.set(dw / 2, 0, 0.03);
      const sign = part(labelPlane(['PUSH'], dw * 0.62, dh * 0.24, { bg: '#ffffff', fg: '#e0302a', border: '#e0302a' }), 'door');
      sign.position.set(dw / 2, dh * 0.2, 0.065);
      const knob = part(mesh(new THREE.SphereGeometry(0.1, 20, 14), mat(0xffd23d)), 'knob');
      knob.position.set(dw - 0.2, -0.06, 0.13);
      const knobHit = hitbox('knob', 0.36, 0.36, 0.3); knobHit.position.copy(knob.position);
      doorPivot.add(door, sign, knob, knobHit);
      shadows(doorPivot);
      b.group.add(hole, doorPivot);
      let open = false;
      const pushLine = cycle(["It says PUSH. You pushed. Nothing.", "Pushing harder won't help.", "Nope. Still stuck."]);
      const springBack = () => { const a0 = -doorPivot.rotation.y; g.tween(0.25, t => { doorPivot.rotation.y = -a0 * (1 - t); doorPivot.position.z = baseZ; }); };
      return {
        root, spin, dragParts: ['door', 'knob'],
        onTap(p) {
          if (p === 'door' || p === 'knob') { g.tween(0.25, t => { doorPivot.position.z = baseZ - Math.sin(t * Math.PI) * 0.05; }); g.nope(pushLine()); return true; }
          if (p === 'lid' || p === 'box') { g.nope("The top's taped shut. Try the door."); return true; }
        },
        onDrag(_p, _dx, _dy, _tx, ty) {
          if (open) return;
          if (ty > 0) doorPivot.rotation.y = -Math.min(0.5, (ty / 110) * 0.5);
          else doorPivot.position.z = baseZ + Math.max(-0.05, ty / 600);
        },
        onDragEnd(_p, _tx, ty) {
          if (open) return;
          if (ty > 70) {
            open = true; g.sfx('creak');
            const a0 = -doorPivot.rotation.y;
            g.tween(0.6, t => { doorPivot.rotation.y = -(a0 + (1.9 - a0) * easeOutBack(t)); }, () => g.win(worldPos(b.group, V(0, b.h * 0.45, b.d / 2))));
          } else {
            springBack();
            if (ty < -20) g.nope(pushLine());
          }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 2
  {
    id: 'boxing', name: 'Boxing', icon: '🥊', sky: ['#2a1f45', '#ff7a5c'],
    intro: "This box has been training all week.",
    hints: ["This box wants a fight.", "Taps are too gentle. Throw a real punch!", "Swipe FAST right across the box."],
    winText: "Knockout! Winner by TKO.",
    test: [{ tap: 'box' }, { swipe: [320, 0] }],
    build(g) {
      const b = makeBox({ w: 1.7, h: 1.4, d: 1.5, color: 0xe0453a });
      frontLabel(b, ['BOXING'], { bg: '#ffffff', fg: '#e0453a', h: b.h * 0.42 });
      lidLabel(b, ['ROUND 1'], { bg: '#241a3a', fg: '#ffd23d' });
      const { root, spin } = stand(b);
      for (const s of [-1, 1]) {
        const glove = new THREE.Group();
        const fist = mesh(new THREE.SphereGeometry(0.32, 24, 16), mat(0xd42a2a)); fist.scale.set(1, 0.9, 1.15);
        const thumb = mesh(new THREE.SphereGeometry(0.13, 16, 12), mat(0xd42a2a)); thumb.position.set(0, 0.2, 0.22);
        const cuff = mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 20), mat(0xffffff)); cuff.rotation.z = Math.PI / 2; cuff.position.x = -s * 0.28;
        glove.add(fist, thumb, cuff); glove.scale.setScalar(0.8); glove.position.set(s * (b.w / 2 + 0.27), b.h * 0.55, 0.1);
        part(glove, 'box'); b.group.add(shadows(glove));
      }
      let done = false;
      const soft = cycle(["Tap. Tap. Is that a punch?", "Float like a butterfly... and then what?", "My grandma hits harder than that!"]);
      return {
        root, spin,
        onTap(p) { if (p === 'box' || p === 'lid') { g.sfx('tap'); g.nope(soft()); return true; } },
        onSwipe(speed, over) {
          if (done || !over) return;
          if (speed < 0.7) { g.say("Faster! Really swing!"); return; }
          done = true; g.sfx('punch'); g.say('KNOCKOUT!');
          g.tween(0.25, t => { spin.rotation.x = -0.5 * Math.sin(t * Math.PI); });
          popLid(g, b, 0.7);
          setTimeout(() => g.win(worldPos(b.group, V(0, b.h, 0))), 500);
        },
      };
    },
  },
  // ------------------------------------------------------------------ 3
  {
    id: 'thisway', name: 'This Way Up', icon: '⬆️', sky: ['#1f3a63', '#9ee0ff'],
    intro: "This one's very particular about which way is up.",
    hints: ["The label is telling you something... but maybe not what you think.", "You can turn a box by dragging it.", "Flip it upside down! Drag the box up or down until it's on its head."],
    winText: "Turns out down was the way to go.",
    test: [{ spin: [0, -270] }],
    build(g) {
      const b = makeBox({ w: 1.5, h: 1.6, d: 1.5 });
      tape(b);
      frontLabel(b, ['↑ THIS ↑', '↑ WAY UP ↑'], { bg: '#fff7e6', fg: '#1f6fd1', h: b.h * 0.5, y: b.h * 0.42 });
      const { root, spin } = stand(b);
      let done = false;
      const tapLine = cycle(["Sealed tight. And look, it's the right way up!", "Read the label.", "Up is up. Or is it?"]);
      return {
        root, spin,
        onTap(p) { if (p === 'box' || p === 'lid') { g.nope(tapLine()); return true; } },
        onSpin(up) {
          if (done || up.y > -0.55) return;
          done = true; g.holdSpin(true); g.sfx('creak');
          g.tween(0.7, t => { b.lidPivot.rotation.x = -1.7 * easeInOut(t); }, () => { g.sfx('thud'); g.win(worldPos(b.group, V(0, b.h * 0.5, 0))); });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 4
  {
    id: 'shoebox', name: 'Shoebox', icon: '👟', sky: ['#3a2d5c', '#ffd28a'],
    intro: "Brand new shoes! Well, a box of them.",
    hints: ["What do you do with shoes before you take them off?", "Untie them!", "Drag one of the dangling lace ends."],
    winText: "Knot bad at all!",
    test: [{ drag: 'lace', dx: 10, dy: 120 }],
    build(g) {
      const b = makeBox({ w: 2.1, h: 0.85, d: 1.25, color: 0xff8a3d, lidColor: 0xf06a2a, inside: 0x7a3a10 });
      lidLabel(b, ['SHOES'], { bg: '#ffffff', fg: '#f06a2a', w: 1.0, h: 0.38 });
      const { root, spin } = stand(b);
      const laceMat = mat(0xffffff);
      const lace = new THREE.Group();
      const topY = b.h + 0.13;
      // band across the lid and down both long sides
      const band = mesh(new THREE.BoxGeometry(0.07, 0.02, b.d + 0.1), laceMat); band.position.set(0, topY, 0);
      const sideF = mesh(new THREE.BoxGeometry(0.07, b.h, 0.02), laceMat); sideF.position.set(0, b.h / 2 + 0.06, b.d / 2 + 0.05);
      const sideB = sideF.clone(); sideB.position.z = -b.d / 2 - 0.05;
      lace.add(band, sideF, sideB);
      // the bow on top
      const bow = new THREE.Group();
      for (const s of [-1, 1]) {
        const loop = mesh(new THREE.TorusGeometry(0.18, 0.035, 10, 24), laceMat);
        loop.scale.set(1.4, 0.7, 1); loop.rotation.x = -Math.PI / 2; loop.position.set(s * 0.24, 0, 0.05);
        bow.add(loop);
      }
      const knot = mesh(new THREE.SphereGeometry(0.07, 14, 10), laceMat); bow.add(knot);
      part(bow, 'bow'); bow.position.set(0, topY + 0.03, 0.1);
      // two loose ends hanging over the front edge
      const ends: THREE.Group[] = [];
      for (const s of [-1, 1]) {
        const end = new THREE.Group();
        const strand = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 8), laceMat); strand.position.y = -0.37;
        const tip = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.1, 8), mat(0x9aa0aa)); tip.position.y = -0.76;
        const hit = hitbox('lace', 0.32, 0.95, 0.32); hit.position.y = -0.42;
        end.add(strand, tip, hit);
        part(end, 'lace');
        end.position.set(s * 0.08, topY, b.d / 2 + 0.06); end.rotation.z = s * 0.25;
        ends.push(end);
      }
      shadows(lace); shadows(bow); ends.forEach(e => shadows(e));
      b.group.add(lace, bow, ...ends);
      let done = false;
      return {
        root, spin, dragParts: ['lace'],
        onTap(p) {
          if (p === 'bow') { g.nope("Knots are tricky. Maybe pull a loose end?"); return true; }
          if (p === 'lid' || p === 'box') { g.nope("It's tied shut, like a shoe."); return true; }
          if (p === 'lace') { g.say("Give it a good pull!"); return true; }
        },
        onDrag(_p, _dx, _dy, tx, ty) { if (!done) ends.forEach((e, i) => { e.rotation.x = Math.min(0.5, Math.hypot(tx, ty) / 300); e.rotation.z = (i ? 1 : -1) * 0.25; }); },
        onDragEnd(_p, tx, ty) {
          if (done) return;
          if (Math.hypot(tx, ty) < 60) { ends.forEach(e => { e.rotation.x = 0; }); return; }
          done = true; g.sfx('whoosh'); g.say('Untied!');
          g.tween(0.5, t => {
            bow.scale.setScalar(1 - t);
            ends.forEach(e => { e.position.y = topY - t * 1.2; e.scale.setScalar(1 - t); });
            lace.scale.set(1 - t, 1, 1);
          }, () => {
            lace.visible = bow.visible = false; ends.forEach(e => { e.visible = false; });
            const y0 = b.lidPivot.position.y; g.sfx('open');
            g.tween(0.7, t => { const e = easeInOut(t); b.lidPivot.position.y = y0 + e * 0.9; b.lidPivot.position.z = -b.d / 2 - e * 0.9; b.lidPivot.rotation.x = -0.6 * e; },
              () => g.win(worldPos(b.group, V(0, b.h, 0))));
          });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 5
  {
    id: 'care', name: 'Handle with Care', icon: '🍷', sky: ['#2a1f45', '#c6a8ff'],
    intro: "Ooh, something precious in this one.",
    hints: ["Read the label carefully. Very carefully.", "Handle it... with CARE. Gently!", "Press and HOLD the handle until the circle fills up."],
    winText: "Gently does it. Nothing broken!",
    test: [{ hold: 'handle', ms: 2000 }],
    build(g) {
      const b = makeBox({ w: 1.6, h: 1.3, d: 1.4, color: 0xe8d4a8 });
      frontLabel(b, ['FRAGILE', 'HANDLE WITH CARE'], { bg: '#ffffff', fg: '#e0302a', border: '#e0302a', h: b.h * 0.5 });
      const { root, spin } = stand(b);
      const handle = new THREE.Group();
      const arc = mesh(new THREE.TorusGeometry(0.34, 0.06, 12, 32, Math.PI), mat(0x3a2d5c));
      const hit = hitbox('handle', 0.95, 0.55, 0.4); hit.position.y = 0.2;
      handle.add(arc, hit); part(handle, 'handle');
      handle.position.set(0, 0.12, b.d / 2);
      b.lidPivot.add(shadows(handle));
      // cracks appear with every rough tap
      const crackTex = (n: number) => {
        const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
        x.strokeStyle = '#2a1a0e'; x.lineWidth = 6; x.lineJoin = 'round';
        const paths = [[[40, 20], [80, 70], [60, 110], [110, 160]], [[230, 40], [190, 90], [210, 130], [160, 190], [170, 240]], [[120, 250], [130, 200], [100, 170], [140, 120]]];
        paths.slice(0, n).forEach(p => { x.beginPath(); p.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.stroke(); });
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
      };
      const cracks = mesh(new THREE.PlaneGeometry(b.w * 0.95, b.h * 0.95), new THREE.MeshBasicMaterial({ map: crackTex(0), transparent: true }));
      cracks.position.set(0, b.h / 2, b.d / 2 + 0.012);
      b.group.add(cracks);
      let hits = 0, done = false;
      const setCracks = (n: number) => { (cracks.material as THREE.MeshBasicMaterial).map = crackTex(n); (cracks.material as THREE.MeshBasicMaterial).needsUpdate = true; };
      return {
        root, spin, holdParts: ['handle'],
        onTap(p) {
          if (done) return true;
          if (p === 'handle' || p === 'lid' || p === 'box') {
            hits++; g.sfx('crack'); setCracks(Math.min(3, hits));
            if (hits >= 3) {
              g.sfx('thud'); g.say("You broke it! Good thing I keep spares...");
              setTimeout(() => { hits = 0; setCracks(0); }, 700);
            } else g.nope(hits === 1 ? 'CAREFUL!' : 'Easy! EASY!');
            return true;
          }
        },
        onHold(_p, secs) {
          if (done || secs < 1.5) return;
          done = true; g.sfx('creak'); g.say('So gentle. So caring.');
          g.tween(1.4, t => { b.lidPivot.rotation.x = -1.8 * easeInOut(t); }, () => g.win(worldPos(b.group, V(0, b.h, 0))));
        },
      };
    },
  },
  // ------------------------------------------------------------------ 6
  {
    id: 'outside', name: 'Think Outside the Box', icon: '🧠', sky: ['#1f3a4f', '#8af0c8'],
    intro: "Use your brain on this one.",
    hints: ["Stop staring at the box.", "Look around! Drag the background to walk around the table.", "There's a button on the table, behind the box."],
    winText: "Look at you, thinking outside the box!",
    test: [{ orbit: 400 }, { tap: 'button' }],
    build(g) {
      const b = makeBox({ w: 1.6, h: 1.75, d: 1.4 });
      tape(b);
      for (const s of [-1, 1]) { const t = mesh(new THREE.BoxGeometry(b.w + 0.1, 0.24, 0.02), mat(0xc9b87a, { transparent: true, opacity: 0.85 })); t.position.set(0, b.h * (0.5 + s * 0.39), b.d / 2 + 0.013); b.group.add(t); }
      frontLabel(b, ['THINK', 'OUTSIDE', 'THE BOX'], { bg: '#fff7e6', fg: '#2a7a5a', h: b.h * 0.5, y: b.h * 0.5 });
      const { root, spin } = stand(b);
      const button = new THREE.Group();
      const base = mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.1, 24), mat(0x3a3a48)); base.position.y = 0.05;
      const cap = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.12, 24), mat(0xff3d3d)); cap.position.y = 0.15;
      const sign = labelPlane(['PRESS'], 0.5, 0.18, { fg: '#ffffff' }); sign.rotation.x = -Math.PI / 2; sign.rotation.z = Math.PI; sign.position.set(0, 0.012, 0.42);
      const hit = hitbox('button', 0.7, 0.5, 0.7); hit.position.y = 0.15;
      button.add(base, cap, sign, hit); part(button, 'button');
      button.position.set(0, 0, -1.75);
      root.add(shadows(button));
      let done = false;
      const boxLine = cycle(["Nope. Very sealed.", "You're thinking INSIDE the box.", "Staring harder won't help!", "This box is a dead end."]);
      return {
        root, spin,
        onTap(p) {
          if (p === 'button' && !done) {
            done = true; g.sfx('click');
            g.tween(0.2, t => { cap.position.y = 0.15 - 0.06 * Math.sin(t * Math.PI); });
            setTimeout(() => { popLid(g, b, 0.6); setTimeout(() => g.win(worldPos(b.group, V(0, b.h, 0))), 450); }, 250);
            return true;
          }
          if (p === 'box' || p === 'lid') { g.nope(boxLine()); return true; }
          if (p === null) { g.say("That's the table. Have a good look around it."); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 7
  {
    id: 'donotopen', name: 'Do Not Open', icon: '🚫', sky: ['#2a0f1f', '#ff5d5d'],
    intro: "Whatever you do... do NOT open this box.",
    hints: ["Have you tried following the instructions?", "Don't open it. Don't touch it. Don't do anything.", "Take your finger off the screen and just wait."],
    winText: "You did absolutely nothing. Perfect!",
    test: [{ wait: 10000 }],
    build(g) {
      const b = makeBox({ w: 1.6, h: 1.4, d: 1.4, color: 0xd42a3a, inside: 0x3a0a12 });
      frontLabel(b, ['DO NOT', 'OPEN'], { bg: '#ffd23d', fg: '#1a1a1a', border: '#1a1a1a', h: b.h * 0.48, y: b.h * 0.55 });
      const { root, spin } = stand(b);
      const lock = new THREE.Group();
      const body = mesh(new THREE.BoxGeometry(0.3, 0.26, 0.1), mat(0xc9c9d4));
      const shackle = mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 20, Math.PI), mat(0x9a9aa8)); shackle.position.y = 0.13;
      lock.add(body, shackle); part(lock, 'box');
      lock.position.set(0, b.h - 0.12, b.d / 2 + 0.06);
      b.group.add(shadows(lock));
      let idle = 0, done = false, said = 0;
      const touchLine = cycle(["It literally says DO NOT OPEN.", "Hands off!", "Did you read the box?", "Nope. Nope nope nope."]);
      return {
        root, spin,
        onTouch() { if (done) return; idle = 0; said = 0; g.nope(touchLine()); },
        onTap() { return true; },
        update(dt, t) {
          if (done) return;
          idle += dt;
          if (idle > 4 && said === 0) { said = 1; g.say('...'); }
          if (idle > 6.5 && said === 1) { said = 2; g.say("...the box is getting curious."); }
          spin.position.x = idle > 6.5 ? Math.sin(t * 45) * 0.012 * (idle - 6.5) : 0;
          if (idle > 9) {
            done = true; spin.position.x = 0; g.sfx('creak'); g.say("...FINE. I'll open myself. I was curious too!");
            g.tween(1.2, e => { b.lidPivot.rotation.x = -1.8 * easeInOut(e); }, () => g.win(worldPos(b.group, V(0, b.h, 0))));
          }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 8
  {
    id: 'jack', name: 'Jack-in-the-Box', icon: '🤡', sky: ['#3a1f5c', '#ffb86b'],
    intro: "Ooh, a music box! At least, I think it is...",
    hints: ["Not everything on a box is a lid.", "What's that handle on the side for?", "Grab the crank and wind it round and round."],
    winText: "Pop goes the box!",
    test: [{ tap: 'lid' }, { circle: 'crank', turns: 5 }],
    build(g) {
      const b = makeBox({ w: 1.5, h: 1.5, d: 1.5, color: 0xff5d8f, lidColor: 0xffd23d, inside: 0x5a1a3a });
      frontLabel(b, ['JACK'], { bg: '#ffffff', fg: '#7b3ff2', border: '#7b3ff2', h: b.h * 0.36, y: b.h * 0.6 });
      // polka dots on the front
      for (const [x, y] of [[-0.5, 0.2], [0.5, 0.25], [-0.45, 1.3], [0.48, 1.32]] as [number, number][]) {
        const dot = mesh(new THREE.CircleGeometry(0.09, 20), mat(0x7de2ff)); dot.position.set(x, y, b.d / 2 + 0.005); b.group.add(dot);
      }
      const { root, spin } = stand(b);
      // the crank on the right side: shaft, arm, handle
      const crank = new THREE.Group();
      const shaft = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 12), mat(0xc9c9d4)); shaft.rotation.z = Math.PI / 2; shaft.position.x = 0.14;
      const arm = mesh(new THREE.BoxGeometry(0.06, 0.42, 0.08), mat(0xc9c9d4)); arm.position.set(0.28, 0.18, 0);
      const knob = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.22, 14), mat(0xff3d3d)); knob.rotation.z = Math.PI / 2; knob.position.set(0.39, 0.36, 0);
      const hit = hitbox('crank', 0.7, 0.9, 0.6); hit.position.set(0.28, 0.15, 0);
      crank.add(shaft, arm, knob, hit); part(crank, 'crank');
      crank.position.set(b.w / 2, b.h * 0.5, 0);
      b.group.add(shadows(crank));
      // Jack, hiding inside: a spring and a clown head
      const jack = new THREE.Group();
      for (let i = 0; i < 6; i++) { const r = mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 20), mat(0xc9c9d4)); r.rotation.x = Math.PI / 2; r.position.y = i * 0.12; jack.add(r); }
      const head = mesh(new THREE.SphereGeometry(0.3, 24, 16), mat(0xfff0e0)); head.position.y = 0.9;
      const nose = mesh(new THREE.SphereGeometry(0.07, 14, 10), mat(0xff3d3d)); nose.position.set(0, 0.88, 0.29);
      const eyes = [-1, 1].map(s => { const e = mesh(new THREE.SphereGeometry(0.04, 10, 8), mat(0x241a3a)); e.position.set(s * 0.1, 0.98, 0.26); return e; });
      const hat = mesh(new THREE.ConeGeometry(0.2, 0.4, 20), mat(0x7b3ff2)); hat.position.y = 1.33;
      const pom = mesh(new THREE.SphereGeometry(0.07, 12, 10), mat(0xffd23d)); pom.position.y = 1.55;
      const smile = mesh(new THREE.TorusGeometry(0.1, 0.02, 8, 16, Math.PI), mat(0xff3d3d)); smile.rotation.z = Math.PI; smile.position.set(0, 0.78, 0.27);
      jack.add(head, nose, ...eyes, hat, pom, smile);
      jack.position.y = b.h * 0.2; jack.scale.setScalar(0.01); jack.visible = false;
      b.group.add(shadows(jack));
      g.stage.orbit.yaw = 0.5; // start a little to the right, so the crank shows
      let wound = 0, notes = 0, done = false;
      const TURNS = 12; // music notes before the pop
      const lidLine = cycle(["It won't budge. Something's holding it shut.", "The lid's stuck. Hmm, what else is on this box?", "Nope. Maybe it needs some music first?"]);
      const pop = () => {
        done = true; g.sfx('pop'); g.say('POP!');
        b.lidPivot.rotation.x = 0;
        popLid(g, b, 0.45);
        jack.visible = true;
        g.tween(0.6, t => { jack.scale.setScalar(Math.max(0.01, easeOutBack(t))); jack.position.y = b.h * 0.2 + easeOutBack(t) * 0.95; },
          () => g.tween(1.2, t => { jack.rotation.z = Math.sin(t * Math.PI * 6) * 0.25 * (1 - t); }, () => g.win(worldPos(b.group, V(0, b.h + 0.6, 0)))));
      };
      return {
        root, spin, dragParts: ['crank'],
        onTap(p) {
          if (p === 'crank') { g.say("It's a crank. Cranks like to be turned."); return true; }
          if (p === 'lid' || p === 'box') { g.nope(lidLine()); return true; }
        },
        onDrag(_p, dx, dy) {
          if (done) return;
          const d = Math.hypot(dx, dy);
          wound += d;
          crank.rotation.x -= d * 0.025;
          b.lidPivot.rotation.x = -Math.min(0.06, notes * 0.006) * Math.abs(Math.sin(wound * 0.05)); // the lid starts to rattle
          while (wound > (notes + 1) * 70 && notes < TURNS) { note(notes); notes++; }
          if (notes >= TURNS) pop();
        },
        onDragEnd() { if (!done && notes > 0 && notes < TURNS) g.say(notes < 6 ? 'Keep winding!' : 'Almost... keep going!'); },
      };
    },
  },
  // ------------------------------------------------------------------ 9
  {
    id: 'checkbox', name: 'Checkbox', icon: '☑️', sky: ['#2a3a63', '#a8f0d8'],
    intro: "This box came with a to-do list.",
    hints: ["Read the sticker. It's a list of jobs.", "How do you finish a job on a to-do list?", "Tick the little square on the sticker!"],
    winText: "Task complete!",
    test: [{ tap: 'lid' }, { tap: 'check' }],
    build(g) {
      const b = makeBox({ w: 1.7, h: 1.4, d: 1.5 });
      tape(b);
      const { root, spin } = stand(b);
      const sticker = labelPlane(['', 'Open this box'], b.w * 0.86, b.h * 0.5, { bg: '#fff9b8', fg: '#241a3a' });
      sticker.position.set(0, b.h * 0.48, b.d / 2 + 0.006); sticker.rotation.z = -0.03;
      const sq = (txt: string) => labelTexture([txt], { w: 128, h: 128, bg: '#ffffff', fg: '#2e8a5a', border: '#241a3a', size: 100 });
      const boxMat = new THREE.MeshBasicMaterial({ map: sq(' ') });
      const check = part(mesh(new THREE.PlaneGeometry(0.34, 0.34), boxMat), 'check');
      check.position.set(-b.w * 0.3, b.h * 0.6, b.d / 2 + 0.012);
      const checkHit = hitbox('check', 0.5, 0.5, 0.08); checkHit.position.copy(check.position);
      const title = labelPlane(['TO DO:'], 0.7, 0.2, { fg: '#e0302a' }); title.position.set(-b.w * 0.18, b.h * 0.66, b.d / 2 + 0.01);
      b.group.add(sticker, check, checkHit, title);
      let done = false;
      const tapLine = cycle(["Read the list!", "The lid won't budge until the job's done.", "Nope. Check the sticker."]);
      return {
        root, spin,
        onTap(p) {
          if (p === 'check' && !done) {
            done = true; boxMat.map = sq('✓'); boxMat.needsUpdate = true; g.sfx('ding'); g.say('Ticked! Job done.');
            setTimeout(() => openAndWin(g, b), 400);
            return true;
          }
          if (p === 'box' || p === 'lid') { g.nope(tapLine()); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 10
  {
    id: 'idiotbox', name: 'The TV Box', icon: '📺', sky: ['#14102a', '#5a3a9a'],
    intro: "The last box of the channel. A box with a screen? Hmm...",
    hints: ["Not every box has a lid. What do people call a TV?", "You don't open a TV. You turn it ON.", "Tap the remote on the table and press Power."],
    winText: "You found the remote and switched on the TV box. Clever you!",
    test: [{ tap: 'remote' }, { remote: ['POWER'] }],
    build(g) {
      const root = new THREE.Group(), spin = new THREE.Group();
      const W = 1.9, H = 1.4, D = 1.0;
      spin.position.y = H / 2 + 0.25;
      const cab = part(mesh(new THREE.BoxGeometry(W, H, D), mat(0x7a4a2a)), 'tv');
      const frame = mesh(new THREE.BoxGeometry(1.42, 1.02, 0.06), mat(0x2a2030)); frame.position.set(-0.18, 0, D / 2 + 0.02);
      const scrCanvas = document.createElement('canvas'); scrCanvas.width = 256; scrCanvas.height = 192;
      const sx = scrCanvas.getContext('2d')!; sx.fillStyle = '#1a2330'; sx.fillRect(0, 0, 256, 192);
      const scrTex = new THREE.CanvasTexture(scrCanvas); scrTex.colorSpace = THREE.SRGBColorSpace;
      const screen = part(mesh(new THREE.PlaneGeometry(1.3, 0.92), new THREE.MeshBasicMaterial({ map: scrTex, toneMapped: false })), 'tv');
      screen.position.set(-0.18, 0, D / 2 + 0.052);
      const knobs = [0.25, -0.1].map(y => { const k = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.08, 16), mat(0xd9c49a)); k.rotation.x = Math.PI / 2; k.position.set(W / 2 - 0.2, y, D / 2 + 0.04); return k; });
      const ant = [-1, 1].map(s => { const a = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 8), mat(0x9a9aa8)); a.position.set(s * 0.25, H / 2 + 0.38, 0); a.rotation.z = -s * 0.45; return a; });
      const legs = [-1, 1].map(s => { const l = mesh(new THREE.CylinderGeometry(0.05, 0.04, 0.3, 8), mat(0x3a2a20)); l.position.set(s * (W / 2 - 0.2), -H / 2 - 0.13, 0); return l; });
      spin.add(cab, frame, screen, ...knobs, ...ant, ...legs);
      root.add(shadows(spin));
      // the remote, lying on the table
      const remote = new THREE.Group();
      const rb = mesh(new THREE.BoxGeometry(0.24, 0.07, 0.62), mat(0x2b2b33));
      const pw = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14), mat(0xff3d3d)); pw.position.set(0, 0.045, -0.2);
      const hit = hitbox('remote', 0.6, 0.4, 0.9);
      remote.add(rb, pw, hit); part(remote, 'remote');
      remote.position.set(0.85, 0.05, 1.25); remote.rotation.y = 0.6;
      root.add(shadows(remote));
      let on = false, staticT = 0;
      const tvLine = cycle(["That's a TV, silly. A box with pictures inside!", "No lid. No latch. No door. Hmm.", "You can't open a TV like that!"]);
      const turnOn = () => {
        if (on) return; on = true; g.hideRemote(); g.sfx('tv'); staticT = 0.7;
        setTimeout(() => {
          const t = labelTexture(["YOU'RE SO", 'CLEVER!'], { w: 256, h: 192, bg: '#7de2ff', fg: '#241a3a', size: 52 });
          (screen.material as THREE.MeshBasicMaterial).map = t; (screen.material as THREE.MeshBasicMaterial).needsUpdate = true;
          g.win(worldPos(screen));
        }, 800);
      };
      return {
        root, spin,
        onTap(p) {
          if (p === 'remote') { g.sfx('pop'); g.showRemote(turnOn); return true; }
          if (p === 'tv') { g.nope(tvLine()); return true; }
        },
        update(dt) {
          if (staticT <= 0) return;
          staticT -= dt;
          const img = sx.createImageData(256, 192);
          for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
          sx.putImageData(img, 0, 0); scrTex.needsUpdate = true;
        },
      };
    },
  },
];
