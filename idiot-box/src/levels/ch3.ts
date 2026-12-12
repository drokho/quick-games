// Channel 3: Opposite Day. Whatever the box says, do the opposite.
import * as THREE from 'three';
import type { LevelDef } from '../types';
import {
  V, mesh, at, group, cycle, boxOn, tape, frontLabel, part, shadows, touchable, mat, sign, openAndWin, winTop, worldPos, display, cyl, sphere, rubber, face, easeInOut, easeOutBack, labelTexture,
  labelPlane,
} from '../kit';

export const CH3: LevelDef[] = [
  // ------------------------------------------------------------------ 21
  {
    id: 'closeme', name: 'Close Me', icon: '🙃', sky: ['#3a1f5c', '#a8e0ff'],
    intro: "Welcome to Opposite Day! This box is already open... and empty?",
    hints: ["It's Opposite Day.", "The label tells you exactly what to do.", "Tap the lid to close the box."],
    winText: "Closing it was the way to open it!",
    test: [{ tap: 'box' }, { tap: 'lid' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.3, d: 1.4 });
      frontLabel(b, ['CLOSE ME'], { bg: '#fff7e6', fg: '#c42a4a', h: b.h * 0.4 });
      b.lidPivot.rotation.x = -1.85;
      let done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'lid' && !done) {
            done = true; g.sfx('thud'); g.say('Closed! Now...');
            g.tween(0.4, t => { b.lidPivot.rotation.x = -1.85 * (1 - easeInOut(t)); }, () => setTimeout(() => openAndWin(g, b, 0.6, true), 350));
            return true;
          }
          if (p === 'box') { g.nope("It's open already. And empty! Read the label."); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 22
  {
    id: 'pull', name: 'Pull', icon: '🚪', sky: ['#3b2a63', '#ffb8d9'],
    intro: "Remember the PUSH door? This one's different.",
    hints: ["Opposite Day strikes again.", "The sign says PULL. So...", "Drag the knob UP, away from you, to push the door in."],
    winText: "Pushed it! Opposite Day wins again.",
    test: [{ drag: 'knob', dx: 0, dy: 140 }, { drag: 'knob', dx: 0, dy: -150 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.6, d: 1.4 });
      tape(b);
      const dw = b.w - 0.24, dh = b.h * 0.78, baseZ = b.d / 2 + 0.01;
      const hole = at(mesh(new THREE.PlaneGeometry(dw, dh), mat(0x2a1a0e)), 0, b.h * 0.45, b.d / 2 + 0.004);
      const doorPivot = new THREE.Group(); doorPivot.position.set(-dw / 2, b.h * 0.45, baseZ);
      const door = part(at(mesh(new THREE.BoxGeometry(dw, dh, 0.06), mat(0x7a9ac9)), dw / 2, 0, 0.03), 'door');
      const sgn = part(at(sign(['PULL'], dw * 0.62, dh * 0.24, { fg: '#2b6fd1', border: '#2b6fd1' }), dw / 2, dh * 0.2, 0.065), 'door');
      const knob = group(mesh(new THREE.SphereGeometry(0.1, 20, 14), mat(0xffd23d)));
      touchable(knob, 'knob', 0.4, 0.4, 0.3); at(knob, dw - 0.2, -0.06, 0.13);
      doorPivot.add(door, sgn, knob); b.group.add(hole, shadows(doorPivot));
      let done = false;
      const pullLine = cycle(["You pulled. It's stuck.", "Pulling harder won't help.", "It says PULL... but it's Opposite Day."]);
      return {
        root, spin, dragParts: ['door', 'knob'],
        onTap(p) { if (p === 'door' || p === 'knob') { g.nope('Pull? Push? Hmm.'); return true; } if (p === 'lid' || p === 'box') { g.nope('Try the door.'); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (done) return; if (ty < 0) doorPivot.rotation.y = Math.min(0.5, (-ty / 110) * 0.5); else doorPivot.rotation.y = -Math.min(0.08, ty / 900); },
        onDragEnd(_p, _tx, ty) {
          if (done) return;
          if (ty < -70) { done = true; g.sfx('creak'); const a0 = doorPivot.rotation.y; g.tween(0.6, t => { doorPivot.rotation.y = a0 + (1.6 - a0) * easeOutBack(t); }, () => g.win(worldPos(b.group, V(0, b.h * 0.45, b.d / 2)))); }
          else { doorPivot.rotation.y = 0; if (ty > 20) g.nope(pullLine()); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 23
  {
    id: 'quiet', name: 'Quiet Please', icon: '😴', sky: ['#10183a', '#4a5a9a'],
    intro: "Shhh! This box is fast asleep.",
    hints: ["Don't wake it up!", "Fast and loud wakes it. What's the opposite?", "Drag the lid up very, very SLOWLY."],
    winText: "Sneaky! It never woke up.",
    test: [{ tap: 'box' }, { drag: 'lid', dx: 0, dy: -150, ms: 2600 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.7, h: 1.3, d: 1.4, color: 0x7a8ad9, lidColor: 0x6a7ac9, inside: 0x1a1a3a });
      const cap = at(mesh(new THREE.ConeGeometry(0.35, 0.8, 20), mat(0x3a4a9a)), 0.4, 0.5, b.d / 2); cap.rotation.z = -0.6;
      const pom = at(sphere(0.1, 0xffffff), 0.75, 0.78, b.d / 2);
      b.lidPivot.add(shadows(cap), pom);
      const f = face(b.group, b.d / 2 + 0.01, b.h * 0.5, 1.1); f.eyes.forEach(e => e.scale.set(1, 0.18, 1)); f.mood('flat');
      const zzz = at(labelPlane(['z Z z'], 0.8, 0.3, { bg: undefined, fg: '#ffffff' }), 0.5, b.h + 0.7, 0); b.group.add(zzz);
      let done = false, angry = 0;
      const wake = () => { g.sfx('nope'); f.eyes.forEach(e => e.scale.set(1, 1, 1)); f.mood('o'); angry = 1.5; b.lidPivot.rotation.x = 0; };
      return {
        root, spin, dragParts: ['lid'],
        onTap(p) { if (p === 'lid' || p === 'box') { wake(); g.say('HEY! I was sleeping! ...zzz'); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done && ty < 0) b.lidPivot.rotation.x = -Math.min(0.6, -ty / 250); },
        onDragEnd(_p, _tx, ty, ms) {
          if (done) return;
          const speed = Math.abs(ty) / Math.max(1, ms);
          if (ty < -80 && speed < 0.1) { done = true; g.say('*snore* ...'); g.tween(1.2, t => { b.lidPivot.rotation.x = -0.6 - 1.2 * easeInOut(t); }, () => winTop(g, b)); }
          else { wake(); g.say(ty < -40 ? 'Too fast! You woke me up!' : 'Mmmf... five more minutes.'); }
        },
        update(dt, t) {
          zzz.position.y = b.h + 0.7 + Math.sin(t * 2) * 0.06;
          if (angry > 0) { angry -= dt; if (angry <= 0) { f.eyes.forEach(e => e.scale.set(1, 0.18, 1)); f.mood('flat'); } }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 24
  {
    id: 'stop', name: 'Stop!', icon: '🛑', sky: ['#4a0a0a', '#ff9a7a'],
    intro: "Whoa there. This box has a message for you.",
    hints: ["The sign is the problem.", "What's the opposite of STOP?", "Tap the STOP sign itself."],
    winText: "Green light! Go go go!",
    test: [{ tap: 'box' }, { tap: 'stopsign' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.5, d: 1.4, color: 0xd9a066 });
      tape(b);
      const shape = new THREE.Shape();
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; const x = Math.cos(a) * 0.5, y = Math.sin(a) * 0.5; if (i) shape.lineTo(x, y); else shape.moveTo(x, y); }
      const octMat = new THREE.MeshBasicMaterial({ map: labelTexture(['STOP'], { w: 256, h: 256, bg: '#d42a2a', fg: '#ffffff', size: 80 }) });
      const geo = new THREE.ShapeGeometry(shape); const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5);
      const oct = part(at(mesh(geo, octMat), 0, b.h * 0.5, b.d / 2 + 0.01), 'stopsign');
      b.group.add(oct, at(touchable(group(), 'stopsign', 1.0, 1.0, 0.2), 0, b.h * 0.5, b.d / 2 + 0.05));
      let done = false;
      const line = cycle(['STOP! Hands off.', 'I said STOP!', 'Stop. Stop. STOP.']);
      return {
        root, spin,
        onTap(p) {
          if (p === 'stopsign' && !done) {
            done = true; g.sfx('ding');
            octMat.map = labelTexture(['GO'], { w: 256, h: 256, bg: '#2ed47a', fg: '#ffffff', size: 100 }); octMat.needsUpdate = true;
            g.say('GO!'); setTimeout(() => openAndWin(g, b, 0.6, true), 400); return true;
          }
          if (p === 'box' || p === 'lid') { g.nope(line()); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 25
  {
    id: 'locked', name: 'Locked', icon: '🔒', sky: ['#2a2a3a', '#c9c9e0'],
    intro: "Locked up tight with a giant padlock.",
    hints: ["Look at the lock. Really look.", "There's no keyhole. Is it even locked?", "Just pull the padlock off! Drag it down."],
    winText: "It was never locked at all!",
    test: [{ tap: 'lock' }, { drag: 'lock', dx: 0, dy: 140 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.4, d: 1.4, color: 0x8a5a3b, lidColor: 0x7a4a2b });
      frontLabel(b, ['LOCKED'], { bg: '#241a3a', fg: '#ffd23d', h: b.h * 0.24, y: b.h * 0.25 });
      const hasp = at(mesh(new THREE.BoxGeometry(0.16, 0.4, 0.04), mat(0x9a9aa8)), 0, b.h - 0.05, b.d / 2 + 0.03); b.group.add(hasp);
      const lock = group(at(mesh(new THREE.BoxGeometry(0.46, 0.4, 0.14), mat(0xffd23d)), 0, 0, 0), at(mesh(new THREE.TorusGeometry(0.16, 0.045, 10, 20, Math.PI), mat(0xc9c9d4)), 0, 0.2, 0));
      touchable(lock, 'lock', 0.7, 0.8, 0.4, 0, 0.1, 0); at(lock, 0, b.h * 0.72, b.d / 2 + 0.12);
      b.group.add(shadows(lock));
      let done = false;
      return {
        root, spin, dragParts: ['lock'],
        onTap(p) { if (p === 'lock') { g.nope("Hmm. No keyhole? Weird lock."); return true; } if (p === 'box' || p === 'lid') { g.nope('Locked! Says so right there.'); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done) lock.position.y = b.h * 0.72 - Math.max(0, Math.min(0.25, ty / 400)); },
        onDragEnd(_p, _tx, ty) {
          if (done) return;
          if (ty > 80) { done = true; g.sfx('thud'); g.say('It just... came off.'); g.tween(0.5, t => { lock.position.y = b.h * 0.72 - 0.25 - t * (b.h * 0.72); lock.rotation.z = t * 1.2; }, () => openAndWin(g, b)); }
          else lock.position.y = b.h * 0.72;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 26
  {
    id: 'thisway', name: 'This Way →', icon: '➡️', sky: ['#1f4a3a', '#c8ffd8'],
    intro: "Follow the arrow to find the latch. Easy!",
    hints: ["Do you trust that arrow?", "Opposite Day! Go the OTHER way.", "Walk around to the LEFT side of the box and tap the latch."],
    winText: "Left was right!",
    test: [{ orbit: -200 }, { tap: 'nothing' }, { orbit: 400 }, { tap: 'latch' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.4, d: 1.5 });
      tape(b);
      frontLabel(b, ['LATCH', 'THIS WAY →'], { bg: '#ffffff', fg: '#2e8a5a', h: b.h * 0.42 });
      const latch = group(at(mesh(new THREE.BoxGeometry(0.06, 0.3, 0.24), mat(0xc9c9d4)), 0, 0, 0), at(mesh(new THREE.BoxGeometry(0.1, 0.1, 0.12), mat(0xffd23d)), -0.05, 0.1, 0));
      touchable(latch, 'latch', 0.3, 0.6, 0.6); at(latch, -b.w / 2 - 0.03, b.h - 0.2, 0);
      const right = sign(['NOTHING', 'HERE!'], 0.9, 0.5, { bg: '#fff7e6', fg: '#c42a4a' }); right.rotation.y = Math.PI / 2; at(right, b.w / 2 + 0.006, b.h * 0.5, 0);
      const rightHit = touchable(group(), 'nothing', 0.2, b.h, b.d); at(rightHit, b.w / 2 + 0.1, b.h / 2, 0);
      b.group.add(shadows(latch), right, rightHit);
      let done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'latch' && !done) { done = true; g.sfx('click'); openAndWin(g, b); return true; }
          if (p === 'nothing') { g.nope('Told you. Nothing here!'); return true; }
          if (p === 'box' || p === 'lid') { g.nope('The arrow says the latch is that way...'); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 27
  {
    id: 'sad', name: 'Sad Box', icon: '😢', sky: ['#2a3a5a', '#9ab0d0'],
    intro: "Aww. This box is having a bad day.",
    hints: ["Sad boxes don't want to open up.", "Turn that frown upside down!", "Drag its frown UP into a smile."],
    winText: "Smiles open doors. And boxes!",
    test: [{ tap: 'box' }, { drag: 'mouth', dx: 0, dy: -110 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.4, d: 1.4, color: 0x7ab0e0, lidColor: 0x6aa0d0, inside: 0x1a2a4a });
      const f = face(b.group, b.d / 2 + 0.01, b.h * 0.55, 1.4); f.mood('sad');
      const mouth = touchable(group(), 'mouth', 0.8, 0.4, 0.2); at(mouth, 0, b.h * 0.55 - 0.17, b.d / 2 + 0.06); b.group.add(mouth);
      const tear = at(sphere(0.05, 0x7de2ff), -0.32, b.h * 0.6, b.d / 2 + 0.05); b.group.add(tear);
      let done = false;
      const line = cycle(['*sniff*', 'Leave me alone... *sniff*', 'Nobody ever opens me... *sob*']);
      return {
        root, spin, dragParts: ['mouth'],
        onTap(p) { if (p === 'mouth' || p === 'box' || p === 'lid') { g.nope(line()); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done && ty < -60) { done = true; f.mood('happy'); tear.visible = false; g.sfx('giggle'); g.say("Hee hee! I feel so much better!"); setTimeout(() => openAndWin(g, b, 0.6, true), 500); } },
        update(_dt, t) { if (tear.visible) tear.position.y = b.h * 0.6 - ((t * 0.4) % 0.5); },
      };
    },
  },
  // ------------------------------------------------------------------ 28
  {
    id: 'heavy', name: 'Heavy Box', icon: '🎈', sky: ['#4a3a1a', '#ffe9a8'],
    intro: "Careful, this one's REALLY heavy.",
    hints: ["You'll never lift that lid by yourself.", "What's the opposite of heavy?", "Tap the balloons on the table."],
    winText: "Light as a feather!",
    test: [{ drag: 'lid', dx: 0, dy: -120 }, { tap: 'balloons' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.7, h: 1.2, d: 1.5, color: 0x6a6a78, lidColor: 0x5a5a68, inside: 0x1a1a22 });
      frontLabel(b, ['HEAVY!', '1000 KG'], { bg: '#ffd23d', fg: '#241a3a', h: b.h * 0.46 });
      const bunch = group();
      const cols = [0xff5d8f, 0x7de2ff, 0xffd23d, 0x8af0c8];
      cols.forEach((c, i) => { const bl = sphere(0.2, c); bl.scale.set(1, 1.2, 1); at(bl, (i - 1.5) * 0.18, 1.0 + (i % 2) * 0.2, 0); bunch.add(bl); });
      bunch.add(at(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.9, 4), mat(0xffffff)), 0, 0.45, 0), at(cyl(0.12, 0.14, 0.12, 0x3a3a48), 0, 0.06, 0));
      touchable(bunch, 'balloons', 0.8, 1.5, 0.5, 0, 0.75, 0); at(bunch, -1.15, 0, 0.8);
      root.add(bunch);
      let done = false;
      const lift = cycle(['Hnnngh! Way too heavy!', "It won't budge. 1000 kilos!", 'Ugh! Nope!']);
      return {
        root, spin, dragParts: ['lid'],
        onTap(p) {
          if (p === 'balloons' && !done) {
            done = true; g.sfx('boing'); g.say('Up, up and away!');
            const from = bunch.position.clone(), to = worldPos(b.group, V(0, b.h + 0.1, 0));
            g.tween(0.8, t => bunch.position.lerpVectors(from, to, easeInOut(t)), () => {
              const y0 = b.lidPivot.position.y;
              g.tween(1.0, t => { const e = easeInOut(t); b.lidPivot.position.y = y0 + e * 1.4; bunch.position.y = to.y + e * 1.4; }, () => winTop(g, b));
            });
            return true;
          }
          if (p === 'lid' || p === 'box') { g.nope(lift()); return true; }
        },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done) b.lidPivot.rotation.x = -Math.min(0.04, Math.max(0, -ty / 2000)); },
        onDragEnd() { if (!done) { b.lidPivot.rotation.x = 0; g.nope(lift()); } },
      };
    },
  },
  // ------------------------------------------------------------------ 29
  {
    id: 'frozen', name: 'Frozen Box', icon: '🧊', sky: ['#1a3a5a', '#dff4ff'],
    intro: "Brrr! This box is frozen solid.",
    hints: ["Cold things need warming up.", "Rubbing your hands warms them up...", "Rub the ice back and forth to melt it."],
    winText: "Melted! Nice and toasty.",
    test: [{ tap: 'ice' }, { rub: 'ice', n: 12 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.2, d: 1.3 });
      frontLabel(b, ['KEEP', 'COLD'], { bg: '#dff4ff', fg: '#2b6fd1', h: b.h * 0.42 });
      const iceMat = mat(0xbfe8ff, { transparent: true, opacity: 0.6 });
      const ice = part(at(mesh(new THREE.BoxGeometry(b.w + 0.4, b.h + 0.4, b.d + 0.4), iceMat), 0, b.h / 2 + 0.05, 0), 'ice');
      b.group.add(ice);
      let done = false;
      const melt = rubber(g, 1600, k => { iceMat.opacity = 0.6 * (1 - k * 0.8); ice.scale.setScalar(1 - k * 0.15); }, () => {
        done = true; g.sfx('splash'); g.say('Melted!');
        g.tween(0.4, t => { iceMat.opacity = 0.12 * (1 - t); }, () => { ice.visible = false; openAndWin(g, b, 0.6, true); });
      });
      return {
        root, spin, dragParts: ['ice'],
        onTap(p) { if (p === 'ice' || p === 'box' || p === 'lid') { g.nope("Brrr! It's frozen solid."); return true; } },
        onDrag(_p, dx, dy) { if (!done) melt.rub(dx, dy); },
      };
    },
  },
  // ------------------------------------------------------------------ 30
  {
    id: 'alwayson', name: 'Always On', icon: '💡', sky: ['#2a1a3a', '#ffe08a'],
    intro: "Opposite Day finale! This box is ALWAYS on.",
    hints: ["It's on. It's always on. What's the opposite?", "There's a switch on the front.", "Flip the switch to OFF."],
    winText: "Off is the new open!",
    test: [{ tap: 'box' }, { tap: 'switch' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.7, h: 1.4, d: 1.4, color: 0x241a3a, lidColor: 0x2a2040, inside: 0x0a0a1a });
      frontLabel(b, ['ALWAYS ON'], { bg: '#241a3a', fg: '#ffd23d', h: b.h * 0.22, y: b.h * 0.82 });
      const lights = [-0.55, -0.2, 0.15, 0.5].map((x, i) => { const l = at(mesh(new THREE.SphereGeometry(0.08, 14, 10), mat([0xff5d8f, 0xffd23d, 0x7de2ff, 0x8af0c8][i], { emissive: [0xff5d8f, 0xffd23d, 0x7de2ff, 0x8af0c8][i] })), x, b.h * 0.15, b.d / 2 + 0.05); b.group.add(l); return l; });
      const plate = at(mesh(new THREE.BoxGeometry(0.5, 0.7, 0.05), mat(0xf4f4f4)), 0, b.h * 0.48, b.d / 2 + 0.03);
      const lever = at(mesh(new THREE.BoxGeometry(0.16, 0.3, 0.14), mat(0xff3d3d)), 0, b.h * 0.56, b.d / 2 + 0.1);
      const lbl = display(0.4, 0.14, 'ON', { bg: '#f4f4f4', fg: '#2e8a5a' }); at(lbl.mesh, 0, b.h * 0.3, b.d / 2 + 0.06);
      const sw = touchable(group(), 'switch', 0.6, 0.8, 0.3); at(sw, 0, b.h * 0.48, b.d / 2 + 0.1);
      b.group.add(plate, lever, lbl.mesh, sw);
      shadows(b.group);
      let done = false;
      return {
        root, spin, dragParts: [],
        onTap(p) {
          if (p === 'switch' && !done) {
            done = true; g.sfx('click'); lever.position.y = b.h * 0.4; lbl.set('OFF', '#f4f4f4', '#c42a4a');
            lights.forEach(l => { (l.material as THREE.MeshToonMaterial).emissive.setHex(0x000000); });
            g.say('Click. Lights out... and the lid pops!'); setTimeout(() => openAndWin(g, b, 0.6, true), 500); return true;
          }
          if (p === 'box' || p === 'lid') { g.nope("It's on! It's ALWAYS on!"); return true; }
        },
        update(_dt, t) { if (!done) lights.forEach((l, i) => { l.visible = Math.sin(t * 6 + i) > -0.5; }); },
      };
    },
  },
];
