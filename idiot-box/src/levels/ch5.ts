// Channel 5: Look Around. The answer is somewhere you haven't looked.
import * as THREE from 'three';
import type { LevelDef } from '../types';
import {
  V, mesh, at, group, cycle, boxOn, tape, frontLabel, shadows, touchable, mat, sign, openAndWin, worldPos, cyl, sphere, easeInOut, frontButton, block, key, labelPlane,
} from '../kit';

/** Fly a prop to a world point, then call done. */
function flyTo(g: Parameters<LevelDef['build']>[0], o: THREE.Object3D, to: THREE.Vector3, dur: number, done: () => void) {
  const from = o.position.clone();
  g.tween(dur, t => { o.position.lerpVectors(from, to, easeInOut(t)); o.position.y += Math.sin(t * Math.PI) * 0.4; }, done);
}

export const CH5: LevelDef[] = [
  // ------------------------------------------------------------------ 41
  {
    id: 'backdoor', name: 'Back Door', icon: '🚪', sky: ['#2a3a1a', '#e0ffb0'],
    intro: "Welcome to Look Around! This box has a sign out front.",
    hints: ["Read the sign on the front.", "The way in is round the back.", "Drag the background to walk round behind the box, then tap the door."],
    winText: "Round the back! Sneaky.",
    test: [{ tap: 'box' }, { orbit: 390 }, { tap: 'backdoor' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.5, d: 1.4 });
      frontLabel(b, ['CLOSED', 'PLEASE USE', 'BACK DOOR'], { bg: '#ffffff', fg: '#c42a4a', h: b.h * 0.6 });
      const door = group(at(mesh(new THREE.BoxGeometry(0.6, 0.9, 0.05), mat(0x7a4a2a)), 0, 0, 0), at(sphere(0.05, 0xffd23d), 0.2, 0, -0.04));
      door.rotation.y = Math.PI; touchable(door, 'backdoor', 0.8, 1.1, 0.3); at(door, 0, 0.5, -b.d / 2 - 0.03);
      b.group.add(shadows(door));
      let done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'backdoor' && !done) { done = true; g.sfx('knock'); g.say('Come on in!'); g.tween(0.5, t => { door.rotation.y = Math.PI + t * 1.5; }, () => openAndWin(g, b)); return true; }
          if (p === 'box' || p === 'lid') { g.nope(cycle(['We\'re CLOSED. Read the sign!', 'Front door is closed!', 'Back. Door.'])()); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 42
  {
    id: 'under', name: 'Under the Box', icon: '🔑', sky: ['#3a2a1a', '#ffd8a8'],
    intro: "Locked! But where's the key?",
    hints: ["People hide spare keys in funny places.", "Have you looked underneath?", "Drag the box up to flip it upside down. Then tap the key."],
    winText: "Who hides a key under the box it opens?!",
    test: [{ tap: 'box' }, { spin: [0, -270] }, { wait: 800 }, { tap: 'key' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.4 });
      frontLabel(b, ['LOCKED'], { bg: '#241a3a', fg: '#ffd23d', h: b.h * 0.24, y: b.h * 0.7 });
      const hole = at(mesh(new THREE.CircleGeometry(0.08, 16), mat(0x241a3a)), 0, b.h * 0.35, b.d / 2 + 0.01); b.group.add(hole);
      const k = key(); touchable(k, 'key', 0.7, 0.4, 0.5, 0.15, 0, 0); k.rotation.x = Math.PI / 2; at(k, -0.15, 0.01, 0.2); b.group.add(k);
      let fallen = false, done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'key' && fallen && !done) {
            done = true; g.sfx('click');
            flyTo(g, k, worldPos(b.group, V(-0.2, b.h * 0.35, b.d / 2 + 0.2)), 0.6, () => { g.say('Click!'); openAndWin(g, b); });
            return true;
          }
          if (p === 'box' || p === 'lid') { g.nope(cycle(['Locked tight.', 'No key, no entry.', 'Where would YOU hide a key?'])()); return true; }
        },
        onSpin(up) {
          if (fallen || up.y > -0.2) return;
          fallen = true; g.sfx('ding'); g.say('Clink! Something fell out.');
          root.attach(k); const p = k.position.clone();
          g.tween(0.5, t => { k.position.set(p.x * (1 - t) + 0.9 * t, Math.max(0.03, p.y * (1 - t)), p.z * (1 - t) + 1.0 * t); k.rotation.set(-Math.PI / 2, 0, t * 3); });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 43
  {
    id: 'tinyprint', name: 'Tiny Print', icon: '🔍', sky: ['#1a2a4a', '#b0d8ff'],
    intro: "There's some writing on this box, but it's sooo small.",
    hints: ["Can you read the tiny writing?", "There's a magnifying glass on the table.", "Tap the magnifying glass. Then do what it says!"],
    winText: "Always read the small print!",
    test: [{ tap: 'glass' }, { wait: 800 }, { tap: 'dot' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.3, d: 1.4 });
      tape(b);
      const tiny = at(labelPlane(['press the tiny dot in the corner'], 0.4, 0.05, { bg: '#ffffff', fg: '#241a3a' }), 0, b.h * 0.5, b.d / 2 + 0.01);
      const dot = at(mesh(new THREE.CircleGeometry(0.03, 12), mat(0xe0302a)), b.w / 2 - 0.1, 0.1, b.d / 2 + 0.01);
      const dotHit = touchable(group(), 'dot', 0.3, 0.3, 0.2); at(dotHit, b.w / 2 - 0.1, 0.1, b.d / 2 + 0.05);
      b.group.add(tiny, dot, dotHit);
      const glass = group(at(mesh(new THREE.TorusGeometry(0.2, 0.04, 10, 24), mat(0x3a3a48)), 0, 0, 0), at(mesh(new THREE.CircleGeometry(0.2, 24), new THREE.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.35 })), 0, 0, 0), at(mesh(new THREE.BoxGeometry(0.06, 0.35, 0.05), mat(0x7a4a2a)), 0, -0.36, 0));
      touchable(glass, 'glass', 0.6, 0.9, 0.3, 0, -0.1, 0); glass.rotation.z = 0.6; at(glass, 1.25, 0.4, 0.7); root.add(shadows(glass));
      let looked = false, done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'glass' && !looked) {
            looked = true; g.sfx('whoosh');
            flyTo(g, glass, worldPos(b.group, V(0, b.h * 0.5, b.d / 2 + 0.3)), 0.6, () => { glass.rotation.z = 0; tiny.scale.setScalar(3.5); tiny.position.z = b.d / 2 + 0.35; tiny.position.y = b.h * 0.85; g.say('"press the tiny dot in the corner"'); });
            return true;
          }
          if (p === 'dot' && !done) { done = true; g.sfx('click'); openAndWin(g, b, 0.6, true); return true; }
          if (p === 'box' || p === 'lid') { g.nope(looked ? 'Do what the small print says!' : 'Hmm? What does that tiny writing say?'); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 44
  {
    id: 'hideseek', name: 'Hide and Seek', icon: '🐭', sky: ['#3a1a3a', '#f0c0ff'],
    intro: "A little mouse has the key to this box. It's hiding! Find it.",
    hints: ["Check the plant, the mug and the book.", "Not there? Have you checked EVERYWHERE? Even off the table?", "Tap me! Telly! It's hiding on my head!"],
    winText: "Found you! The mouse was on Telly all along.",
    test: [{ tap: 'plant' }, { tap: 'mug' }, { hud: 'telly' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.2, d: 1.3 });
      frontLabel(b, ['FIND THE', 'MOUSE'], { bg: '#fff7e6', fg: '#8a3ab0', h: b.h * 0.42 });
      const plant = group(cyl(0.2, 0.15, 0.3, 0xd06a3a), at(sphere(0.3, 0x4ab04a), 0, 0.45, 0)); touchable(plant, 'plant', 0.7, 0.9, 0.7, 0, 0.35, 0); at(plant, -1.25, 0.15, 0.4);
      const mug = group(cyl(0.18, 0.16, 0.35, 0xffffff)); touchable(mug, 'mug', 0.5, 0.5, 0.5); at(mug, 1.2, 0.18, 0.6);
      const book = block(0.6, 0.15, 0.45, 0x2b6fd1); touchable(book, 'book', 0.7, 0.3, 0.6); at(book, 1.0, 0.08, -0.5);
      root.add(plant, mug, book);
      const mouse = group(sphere(0.14, 0x9a9aa8), at(sphere(0.05, 0xffb8c9), -0.08, 0.12, 0), at(sphere(0.05, 0xffb8c9), 0.08, 0.12, 0)); mouse.visible = false; root.add(mouse);
      const looked = new Set<string>(); let done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'plant' || p === 'mug' || p === 'book') {
            looked.add(p); const o = p === 'plant' ? plant : p === 'mug' ? mug : book; const y0 = o.position.y;
            g.tween(0.4, t => { o.position.y = y0 + Math.sin(t * Math.PI) * 0.3; });
            g.nope(looked.size >= 3 ? 'Not there either! Where else could it be?' : 'Not here!'); return true;
          }
          if (p === 'box' || p === 'lid') { g.nope("The mouse has the key, remember?"); return true; }
        },
        onTelly() {
          if (done) return true;
          done = true; g.sfx('giggle'); g.say('EEK! Get off my head! ...Oh, it had the key!');
          mouse.visible = true; mouse.position.set(0, 3, 1.5);
          flyTo(g, mouse, worldPos(b.group, V(0, b.h + 0.15, 0)), 0.9, () => openAndWin(g, b, 0.6, true));
          return true;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 45
  {
    id: 'readback', name: 'Read the Back', icon: '📜', sky: ['#4a3a1a', '#fff0c8'],
    intro: "This box comes with instructions.",
    hints: ["Where are the instructions?", "The front says to look at the back.", "Walk round to the back, read it, and do exactly what it says."],
    winText: "Instructions followed perfectly!",
    test: [{ orbit: 390 }, { taps: 'box', n: 3, gap: 150 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.4, d: 1.4 });
      frontLabel(b, ['INSTRUCTIONS', 'ON BACK →'], { bg: '#ffffff', fg: '#241a3a', h: b.h * 0.4 });
      const back = at(sign(['TAP ME', '3 TIMES', '(from back here)'], b.w * 0.8, b.h * 0.55, { fg: '#2b6fd1' }), 0, b.h * 0.5, -b.d / 2 - 0.01); back.rotation.y = Math.PI; b.group.add(back);
      let taps = 0, lastT = 0, done = false, yaw = 0;
      return {
        root, spin,
        onOrbit(y) { yaw = y; },
        onTap(p) {
          if (done || !(p === 'box' || p === 'lid')) return;
          if (Math.abs(yaw) < 2.0) { taps = 0; g.nope('Have you read the instructions?'); return true; }
          const now = performance.now(); if (now - lastT > 900) taps = 0; lastT = now; taps++;
          g.sfx('knock');
          if (taps >= 3) { done = true; g.say('Three! Perfect.'); openAndWin(g, b, 0.6, true); } else g.say(taps === 1 ? 'One...' : 'Two...');
          return true;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 46
  {
    id: 'doormat', name: 'Doormat', icon: '🧹', sky: ['#2a3a2a', '#d0f0c0'],
    intro: "Welcome! Wipe your feet. The box is locked, of course.",
    hints: ["Where do people hide a spare key?", "Under the welcome mat!", "Drag the mat to the side, then tap the key."],
    winText: "The oldest trick in the book!",
    test: [{ drag: 'mat', dx: 220, dy: 0 }, { tap: 'key' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.2 });
      frontLabel(b, ['HOME', 'SWEET BOX'], { bg: '#fff7e6', fg: '#2e8a5a', h: b.h * 0.42 });
      const k = key(); touchable(k, 'key', 0.6, 0.3, 0.5, 0.15, 0, 0); k.rotation.x = -Math.PI / 2; at(k, -0.15, 0.02, 1.15); k.scale.y = 0.5; root.add(k);
      const mat0 = group(at(mesh(new THREE.BoxGeometry(1.3, 0.04, 0.7), mat(0xa0683b)), 0, 0.05, 0));
      const words = labelPlane(['WELCOME'], 1.1, 0.4, { bg: '#a0683b', fg: '#4a2a1a' }); words.rotation.x = -Math.PI / 2; at(words, 0, 0.075, 0); mat0.add(words);
      touchable(mat0, 'mat', 1.3, 0.15, 0.7, 0, 0.05, 0); at(mat0, 0, 0, 1.15); root.add(mat0);
      let moved = false, done = false;
      return {
        root, spin, dragParts: ['mat'],
        onTap(p) {
          if (p === 'mat') { g.nope('Wipe wipe. Nice mat.'); return true; }
          if (p === 'key' && !done) { done = true; g.sfx('click'); flyTo(g, k, worldPos(b.group, V(0, b.h * 0.3, b.d / 2 + 0.1)), 0.5, () => openAndWin(g, b)); return true; }
          if (p === 'box' || p === 'lid') { g.nope('Locked!'); return true; }
        },
        onDrag(_p, _dx, _dy, tx) { if (!moved) mat0.position.x = Math.max(-1.4, Math.min(1.4, tx / 120)); },
        onDragEnd() { if (Math.abs(mat0.position.x) > 0.8) { if (!moved) { moved = true; g.sfx('ding'); g.say('Ooh, what\'s that?'); } } else if (!moved) mat0.position.x = 0; },
      };
    },
  },
  // ------------------------------------------------------------------ 47
  {
    id: 'tower', name: 'Box Tower', icon: '🗼', sky: ['#1a2a3a', '#c0d8f0'],
    intro: "Three boxes! Which one has the prize?",
    hints: ["The top two say EMPTY. Believe them.", "The real box is at the bottom.", "Drag the top boxes off the pile, then open the bottom one."],
    winText: "The best is at the bottom!",
    test: [{ drag: 'top', dx: 260, dy: 0 }, { drag: 'mid', dx: -260, dy: 0 }, { tap: 'lid' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 0.8, d: 1.3 });
      frontLabel(b, ['PRIZE'], { bg: '#ffd23d', fg: '#241a3a', h: b.h * 0.5 });
      const mk = (name: string, w: number, h: number, y: number, c: number) => {
        const o = group(at(mesh(new THREE.BoxGeometry(w, h, w * 0.85), mat(c)), 0, h / 2, 0), at(sign(['EMPTY'], w * 0.7, h * 0.4, { fg: '#888' }), 0, h / 2, w * 0.425 + 0.01));
        touchable(o, name, w, h, w * 0.85, 0, h / 2, 0); at(o, 0, y, 0); root.add(shadows(o)); return o;
      };
      const mid = mk('mid', 1.2, 0.7, b.h, 0xc89060), top = mk('top', 0.9, 0.6, b.h + 0.7, 0xb88050);
      const off = { top: false, mid: false };
      let done = false;
      const slide = (o: THREE.Object3D, tx: number) => { o.position.x = Math.max(-2, Math.min(2, tx / 120)); };
      return {
        root, spin, dragParts: ['top', 'mid'],
        onTap(p) {
          if (p === 'top' || p === 'mid') { g.nope('EMPTY. It says so!'); return true; }
          if (p === 'lid' || p === 'box') {
            if (off.top && off.mid && !done) { done = true; openAndWin(g, b); }
            else g.nope("Can't open it with boxes on top!");
            return true;
          }
        },
        onDrag(p, _dx, _dy, tx) {
          if (p === 'mid' && !off.top) return;
          if (p === 'top' || p === 'mid') slide(p === 'top' ? top : mid, tx);
        },
        onDragEnd(p) {
          if (p !== 'top' && p !== 'mid') return;
          if (p === 'mid' && !off.top) { g.nope('Take the top one off first!'); return; }
          const o = p === 'top' ? top : mid;
          if (Math.abs(o.position.x) > 1.3) { off[p] = true; g.sfx('thud'); const y0 = o.position.y; g.tween(0.3, t => { o.position.y = y0 * (1 - t); }); }
          else o.position.x = 0;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 48
  {
    id: 'moon', name: 'Night Owl', icon: '🦉', sky: ['#4a8ad0', '#ffe9a8'],
    intro: "This owl box only opens at night. But it's daytime!",
    hints: ["Owls wake up at night.", "Can you make it night?", "Drag the sun down below the table."],
    winText: "Hoo-hoo! Good evening!",
    test: [{ tap: 'box' }, { drag: 'sun', dx: 0, dy: 300 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.4, d: 1.3, color: 0x8a6a4a, lidColor: 0x7a5a3a, inside: 0x2a1a0e });
      const eyesOpen = [-1, 1].map(k => at(mesh(new THREE.CircleGeometry(0.2, 20), mat(0xffffff)), k * 0.3, b.h * 0.62, b.d / 2 + 0.01));
      const lids = [-1, 1].map(k => at(mesh(new THREE.CircleGeometry(0.21, 20), mat(0x6a4a2a)), k * 0.3, b.h * 0.62, b.d / 2 + 0.015));
      const pupils = [-1, 1].map(k => at(mesh(new THREE.CircleGeometry(0.08, 16), mat(0x241a3a)), k * 0.3, b.h * 0.62, b.d / 2 + 0.012));
      const beak = at(mesh(new THREE.ConeGeometry(0.1, 0.2, 4), mat(0xffb13d)), 0, b.h * 0.4, b.d / 2 + 0.05); beak.rotation.x = Math.PI;
      b.group.add(...eyesOpen, ...lids, ...pupils, beak);
      const sun = group(mesh(new THREE.SphereGeometry(0.35, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffd23d })));
      touchable(sun, 'sun', 0.9, 0.9, 0.6); at(sun, 1.3, 2.4, -0.8); root.add(sun);
      const skyLight = new THREE.HemisphereLight(0x223366, 0x000000, 0); root.add(skyLight);
      let done = false;
      return {
        root, spin, dragParts: ['sun'],
        onTap(p) { if (p === 'sun') { g.nope('Bright! Maybe move it?'); return true; } if (p === 'box' || p === 'lid') { g.nope('Zzz... *snore* ...it\'s daytime, go away...'); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done) sun.position.y = Math.max(-0.5, 2.4 - ty / 100); },
        onDragEnd() {
          if (done) return;
          if (sun.position.y < 0.5) {
            done = true; g.sfx('giggle'); g.say('Hoo! Is it night already?'); sun.visible = false;
            g.stage.setBackground('#0a0a2a', '#2a2a6a');
            lids.forEach(l => (l.visible = false));
            setTimeout(() => openAndWin(g, b, 0.6, true), 600);
          } else g.tween(0.3, t => { sun.position.y = sun.position.y + (2.4 - sun.position.y) * t; });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 49
  {
    id: 'curtain', name: 'Curtain Call', icon: '🎭', sky: ['#4a0a1a', '#ff9ab0'],
    intro: "Ladies and gentlemen, the box is... wait, where is it?",
    hints: ["Something's hiding behind the curtain.", "The show must go on!", "Drag the curtain aside, then press the button."],
    winText: "Ta-da! Take a bow.",
    test: [{ drag: 'curtain', dx: 260, dy: 0 }, { tap: 'button' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.2, d: 1.2, color: 0xffd23d, lidColor: 0xf0c020 });
      const btn = frontButton(0x2ed47a); touchable(btn.g, 'button', 0.45, 0.4, 0.45); at(btn.g, 0, b.h * 0.45, b.d / 2); b.group.add(btn.g);
      const curtain = group();
      for (let i = 0; i < 7; i++) curtain.add(at(mesh(new THREE.CylinderGeometry(0.15, 0.15, 2.2, 10), mat(0xc42a2a)), -0.9 + i * 0.3, 1.1, 0));
      touchable(curtain, 'curtain', 2.1, 2.2, 0.4, 0, 1.1, 0); at(curtain, 0, 0, 1.05);
      const rod = at(cyl(0.04, 0.04, 3, 0xffd23d), 0, 2.25, 1.05); rod.rotation.z = Math.PI / 2;
      root.add(shadows(curtain), rod);
      let open = false, done = false;
      return {
        root, spin, dragParts: ['curtain'],
        onTap(p) {
          if (p === 'curtain') { g.nope('Just a curtain. Or is it?'); return true; }
          if (p === 'button' && !done) { done = true; btn.press(g); g.say('Ta-da!'); openAndWin(g, b, 0.6, true); return true; }
        },
        onDrag(_p, _dx, _dy, tx) { if (!open) { curtain.position.x = tx / 100; curtain.scale.x = Math.max(0.3, 1 - Math.abs(tx) / 400); } },
        onDragEnd() { if (Math.abs(curtain.position.x) > 1.2) { open = true; g.sfx('whoosh'); curtain.position.x = Math.sign(curtain.position.x) * 2; curtain.scale.x = 0.3; } else { curtain.position.x = 0; curtain.scale.x = 1; } },
      };
    },
  },
  // ------------------------------------------------------------------ 50
  {
    id: 'maze', name: 'Marble Maze', icon: '🔮', sky: ['#1a1a4a', '#a8b8ff'],
    intro: "Look Around finale: get the marble in the hole to open the box.",
    hints: ["You can't touch the marble. Tilt the whole box!", "Drag the box up or down and hold it there.", "Drag the box UP and hold to tilt it back. The hole is at the back."],
    winText: "Plop! Perfectly balanced.",
    test: [{ tap: 'marble' }, { spin: [0, -90], ms: 1800 }, { wait: 800 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.0, d: 1.6, color: 0x4a6aa0, lidColor: 0x3a5a90, inside: 0x1a1a3a });
      const tray = at(mesh(new THREE.BoxGeometry(0.4, 0.02, 1.4), mat(0x2a3a60)), 0, 0.075, 0);
      const walls = [-1, 1].map(k => at(mesh(new THREE.BoxGeometry(0.05, 0.12, 1.4), mat(0xffd23d)), k * 0.22, 0.12, 0));
      const hole = at(mesh(new THREE.CircleGeometry(0.13, 20), mat(0x0a0a1a)), 0, 0.087, -0.55); hole.rotation.x = -Math.PI / 2;
      const marble = group(mesh(new THREE.SphereGeometry(0.11, 20, 14), mat(0xff5d8f))); touchable(marble, 'marble', 0.4, 0.3, 0.4); at(marble, 0, 0.19, 0.55);
      b.lidPivot.add(tray, ...walls, hole, shadows(marble));
      let vz = 0, done = false;
      const gl = new THREE.Vector3(), q = new THREE.Quaternion();
      return {
        root, spin,
        onTap(p) { if (p === 'marble') { g.nope("Can't reach it! Tilt the box."); return true; } if (p === 'box' || p === 'lid') { g.nope('The marble has to go in the hole.'); return true; } },
        update(dt) {
          if (done) return;
          q.copy(spin.quaternion).invert(); gl.set(0, -1, 0).applyQuaternion(q);
          vz += gl.z * 9 * dt; vz *= Math.exp(-dt * 1.5);
          marble.position.z += vz * dt;
          if (marble.position.z > 0.6) { marble.position.z = 0.6; vz = -vz * 0.3; }
          if (marble.position.z < -0.6) { marble.position.z = -0.6; vz = -vz * 0.3; }
          marble.rotation.x += vz * dt * 9;
          if (Math.abs(marble.position.z + 0.55) < 0.08 && Math.abs(vz) < 2.5) {
            done = true; g.sfx('pop'); g.holdSpin(true);
            g.tween(0.3, t => { marble.position.y = 0.19 - t * 0.25; }, () => { g.holdSpin(false); g.say('Plop!'); openAndWin(g, b, 0.6, true); });
          }
        },
      };
    },
  },
];
