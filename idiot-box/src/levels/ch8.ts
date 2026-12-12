// Channel 8: Music. Every box wants to make some noise.
import * as THREE from 'three';
import type { LevelDef } from '../types';
import {
  mesh, at, group, cycle, boxOn, frontLabel, shadows, touchable, mat, sign, openAndWin, winTop, worldPos, display, cyl, sphere, easeInOut, easeOutBack, block, labelPlane, sequence, twister, masher,
} from '../kit';
import { note } from '../audio';

export const CH8: LevelDef[] = [
  // ------------------------------------------------------------------ 71
  {
    id: 'musicbox', name: 'Music Box', icon: '🎶', sky: ['#3a1a4a', '#f0c8ff'],
    intro: "Welcome to the Music channel! A pretty music box... that won't play.",
    hints: ["Music boxes need winding up.", "The winding key is on the back.", "Walk round the back, then turn the key round and round."],
    winText: "Ting-a-ling! How lovely.",
    test: [{ tap: 'box' }, { orbit: 390 }, { circle: 'windkey', turns: 2.5, around: true }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.0, d: 1.2, color: 0xf0a8c8, lidColor: 0xe098b8, inside: 0x8a2a5a });
      frontLabel(b, ['♪ ♫ ♪'], { bg: '#fff0f8', fg: '#b03a7a', h: b.h * 0.35 });
      const k = group(at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 8), mat(0xffd23d)), 0, 0, 0), at(mesh(new THREE.BoxGeometry(0.4, 0.2, 0.04), mat(0xffd23d)), 0, 0, -0.14));
      k.children[0].rotation.x = Math.PI / 2; touchable(k, 'windkey', 0.6, 0.6, 0.4, 0, 0, -0.1); at(k, 0, b.h * 0.5, -b.d / 2 - 0.12); b.group.add(shadows(k));
      const dancer = group(at(cyl(0.02, 0.02, 0.3, 0xffffff), 0, 0.15, 0), at(mesh(new THREE.ConeGeometry(0.15, 0.2, 16), mat(0xff8ac0)), 0, 0.3, 0), at(sphere(0.07, 0xffd0a0), 0, 0.45, 0));
      dancer.visible = false; at(dancer, 0, b.h - 0.4, 0); b.group.add(dancer);
      const tw = twister(g, () => worldPos(k)); let wound = 0, done = false, playing = -1;
      return {
        root, spin, dragParts: ['windkey'],
        onTap(p) { if (p === 'windkey') { g.nope('Turn it round and round!'); return true; } if (p === 'box' || p === 'lid') { g.nope("It won't play. Is it wound up?"); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) {
          if (done) return;
          const t = tw.twist(x, y); k.rotation.z = t * Math.PI * 2;
          const w = Math.abs(t); if (Math.floor(w * 4) > Math.floor(wound * 4)) g.sfx('click'); wound = w;
          if (w > 1.2) { done = true; playing = 0; g.say('Click click click... ♪'); g.tween(0.8, t2 => { b.lidPivot.rotation.x = -1.8 * easeInOut(t2); dancer.visible = true; dancer.position.y = b.h - 0.4 + t2 * 0.45; }, () => winTop(g, b)); }
        },
        onDragEnd() { tw.lift(); },
        update(dt) {
          if (playing < 0) return;
          const before = Math.floor(playing * 4); playing += dt; dancer.rotation.y += dt * 3;
          if (Math.floor(playing * 4) !== before && playing < 4) note([0, 2, 4, 7, 4, 2, 0, 4, 7, 9, 7, 4, 0, 2, 4, 0][Math.floor(playing * 4) % 16]);
        },
      };
    },
  },
  // ------------------------------------------------------------------ 72
  {
    id: 'drum', name: 'Drum Roll', icon: '🥁', sky: ['#4a0a0a', '#ffc0a0'],
    intro: "And now... a drum roll, please!",
    hints: ["This box is a drum.", "One bang isn't a drum ROLL.", "Tap the drum really fast, lots of times!"],
    winText: "Ba-dum TSSS!",
    test: [{ taps: 'drumtop', n: 12, gap: 60 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.0, d: 1.5, color: 0xe0302a, lidColor: 0xf0f0f0 });
      b.group.children.forEach(c => (c.visible = c === b.lidPivot)); b.lidPivot.children.forEach(c => (c.visible = false));
      const shell = at(cyl(0.75, 0.75, b.h, 0xe0302a, 32), 0, b.h / 2, 0); b.group.add(shell);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const z = at(mesh(new THREE.BoxGeometry(0.04, b.h, 0.04), mat(0xffd23d)), Math.cos(a) * 0.76, b.h / 2, Math.sin(a) * 0.76); z.rotation.y = -a; z.rotation.z = (i % 2 ? 0.5 : -0.5); b.group.add(z); }
      const skin = group(at(mesh(new THREE.CylinderGeometry(0.74, 0.74, 0.04, 32), mat(0xfff7e6)), 0, 0.02, 0)); touchable(skin, 'drumtop', 1.5, 0.2, 1.5, 0, 0.05, 0);
      b.lidPivot.add(skin); b.lidPivot.position.z = 0; b.lidPivot.position.y = b.h;
      const m = masher(10, 0.35); let done = false;
      return {
        root, spin,
        onTap(p) {
          if (done) return true;
          if (p === 'drumtop' || p === 'box' || p === 'lid') {
            g.sfx('drum'); skin.position.y = -0.03; setTimeout(() => (skin.position.y = 0), 60);
            if (m.tap()) { done = true; g.sfx('bell'); g.say('Ba-dum TSSS!'); g.tween(0.6, t => { b.lidPivot.position.y = b.h + easeOutBack(t) * 1.2; b.lidPivot.rotation.x = -t * 2; }, () => winTop(g, b)); }
            else if (m.count === 1) g.say('Boom. ...Is that it?'); else if (m.count > 4) g.say('Brrrrrrrr...');
            return true;
          }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 73
  {
    id: 'piano', name: 'Piano', icon: '🎹', sky: ['#1a1a2a', '#d0d0f0'],
    intro: "This piano box says: 'Play the word on my lid.'",
    hints: ["Read the lid. It's a word.", "Each piano key has a letter.", "Play C, A, B. It spells CAB!"],
    winText: "C-A-B! A taxi for your prize.",
    test: [{ tap: 'kD' }, { tap: 'kC' }, { tap: 'kA' }, { tap: 'kB' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 2.2, h: 1.0, d: 1.0, color: 0x241a2a, lidColor: 0x1a1020 });
      const lbl = labelPlane(['CAB'], 0.9, 0.4, { bg: '#ffffff', fg: '#241a2a' }); lbl.rotation.x = -Math.PI / 2; at(lbl, 0, 0.08, 0.05); b.lidPivot.add(lbl);
      const names = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
      const keys = names.map((n, i) => {
        const k = group(at(mesh(new THREE.BoxGeometry(0.27, 0.5, 0.06), mat(0xffffff)), 0, 0, 0), at(labelPlane([n], 0.2, 0.16, { bg: '#ffffff', fg: '#8a8aa0' }), 0, -0.15, 0.035));
        touchable(k, 'k' + n, 0.28, 0.5, 0.2); at(k, -0.87 + i * 0.29, b.h * 0.45, b.d / 2 + 0.04); b.group.add(k); return k;
      });
      [0, 1, 3, 4, 5].forEach(i => b.group.add(at(mesh(new THREE.BoxGeometry(0.15, 0.3, 0.08), mat(0x101018)), -0.87 + i * 0.29 + 0.145, b.h * 0.55, b.d / 2 + 0.08)));
      const seq = sequence(['C', 'A', 'B']); let done = false;
      return {
        root, spin,
        onTap(p) {
          if (!p) return;
          if (p.length === 2 && p[0] === 'k' && !done) {
            const n = p[1], i = names.indexOf(n); note(i * 2 - (i > 2 ? 1 : 0)); const kk = keys[i]; kk.rotation.x = 0.15; setTimeout(() => (kk.rotation.x = 0), 150);
            const r = seq.press(n);
            if (r === 'done') { done = true; g.say('C-A-B!'); setTimeout(() => openAndWin(g, b), 300); }
            else if (r === 'wrong') g.say(cycle(['Pretty! But not the word.', 'Hmm, read the lid.', 'Nice tune. Wrong word.'])());
            return true;
          }
          if (p === 'lid' || p === 'box') { g.nope('Play the piano!'); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 74
  {
    id: 'boombox', name: 'Boom Box', icon: '📻', sky: ['#2a0a4a', '#ff90e0'],
    intro: "A boom box! But it's so quiet you can barely hear it.",
    hints: ["Turn it UP!", "The volume knob is on the front.", "Turn the volume knob clockwise, all the way!"],
    winText: "BOOM! Party time!",
    test: [{ tap: 'box' }, { circle: 'knob', turns: 2, dir: 1, around: true }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 2.0, h: 1.1, d: 0.8, color: 0x3a3a48, lidColor: 0x2a2a38 });
      const spk = [-1, 1].map(k => { const s = group(at(mesh(new THREE.CircleGeometry(0.33, 28), mat(0x101018)), 0, 0, 0), at(mesh(new THREE.CircleGeometry(0.12, 20), mat(0x5a5a68)), 0, 0, 0.005)); at(s, k * 0.6, b.h * 0.45, b.d / 2 + 0.01); b.group.add(s); return s; });
      const knob = group(mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 20), mat(0xffd23d)), at(mesh(new THREE.BoxGeometry(0.03, 0.09, 0.1), mat(0x241a3a)), 0, 0.01, 0.07));
      knob.rotation.x = Math.PI / 2; touchable(knob, 'knob', 0.4, 0.2, 0.4); at(knob, 0, b.h * 0.65, b.d / 2 + 0.05); b.group.add(knob);
      const vol = display(0.36, 0.12, 'VOL 1'); at(vol.mesh, 0, b.h * 0.3, b.d / 2 + 0.01); b.group.add(vol.mesh);
      const tw = twister(g, () => worldPos(knob)); let done = false, level = 1;
      return {
        root, spin, dragParts: ['knob'],
        onTap(p) { if (p === 'knob') { g.nope('Turn it, don\'t tap it!'); return true; } if (p === 'box' || p === 'lid') { g.nope('*tiny music* ...can you even hear that?'); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) {
          if (done) return;
          const t = Math.max(0, tw.twist(x, y)); knob.rotation.y = -t * Math.PI * 1.5;
          const l = Math.min(10, 1 + Math.floor(t * 8)); if (l !== level) { level = l; vol.set('VOL ' + l); note(l); }
          if (t > 1.15) {
            done = true; vol.set('VOL 11!'); g.sfx('drum'); g.say('BOOM BOOM BOOM!');
            g.tween(0.8, k => { spk.forEach(s => s.scale.setScalar(1 + Math.sin(k * 40) * 0.15)); }, () => openAndWin(g, b, 0.6, true));
          }
        },
        onDragEnd() { tw.lift(); },
      };
    },
  },
  // ------------------------------------------------------------------ 75
  {
    id: 'doorbell', name: 'Knock Knock', icon: '🔔', sky: ['#2a3a2a', '#d0f0d0'],
    intro: "Ding dong! Is anybody home?",
    hints: ["The doorbell's broken.", "There's another way to say hello at a door.", "Knock! Tap the box twice: knock knock!"],
    winText: "Who's there? You are!",
    test: [{ tap: 'bell' }, { taps: 'box', n: 2, gap: 150 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.6, d: 1.2 });
      frontLabel(b, ['BELL BROKEN', 'PLEASE KNOCK'], { bg: '#ffffff', fg: '#241a3a', h: b.h * 0.3, y: b.h * 0.68 });
      const bell = group(mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.05, 16), mat(0xffd23d))); bell.rotation.x = Math.PI / 2; touchable(bell, 'bell', 0.35, 0.2, 0.35); at(bell, 0.5, b.h * 0.3, b.d / 2 + 0.03); b.group.add(bell);
      let knocks = 0, lastT = 0, done = false;
      return {
        root, spin,
        onTap(p) {
          if (done) return true;
          if (p === 'bell') { g.sfx('buzz'); g.nope('Bzzzt. Broken. Read the sign!'); return true; }
          if (p === 'box' || p === 'lid') {
            const now = performance.now(); if (now - lastT > 800) knocks = 0; lastT = now; knocks++; g.sfx('knock');
            if (knocks >= 2) { done = true; g.say("Who's there? Oh, it's you! Come in!"); setTimeout(() => openAndWin(g, b), 500); }
            return true;
          }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 76
  {
    id: 'tooloud', name: 'Turn It Down', icon: '🔊', sky: ['#4a0a2a', '#ffa0c0'],
    intro: "WHAT? I CAN'T HEAR YOU! THIS BOX IS TOO LOUD!",
    hints: ["Loud boxes are cranky boxes.", "Find the volume slider.", "Drag the slider all the way DOWN."],
    winText: "Ahh. Peace and quiet.",
    test: [{ tap: 'box' }, { drag: 'slider', dx: 0, dy: 200 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.4, d: 1.0, color: 0xff3d8a, lidColor: 0xef2d7a });
      const notes: THREE.Object3D[] = [];
      for (let i = 0; i < 4; i++) { const n = at(labelPlane(['♪'], 0.3, 0.3, { fg: '#241a3a' }), (i - 1.5) * 0.4, b.h + 0.3, 0); b.group.add(n); notes.push(n); }
      const track = at(mesh(new THREE.BoxGeometry(0.06, 0.9, 0.02), mat(0x241a3a)), 0.5, b.h * 0.5, b.d / 2 + 0.01); b.group.add(track);
      const slider = block(0.25, 0.12, 0.08, 0xffffff); touchable(slider, 'slider', 0.45, 0.3, 0.3); at(slider, 0.5, b.h * 0.5 + 0.4, b.d / 2 + 0.04); b.group.add(slider);
      const lbl = at(sign(['VOL'], 0.3, 0.15, {}), 0.5, b.h * 0.5 + 0.55, b.d / 2 + 0.01); b.group.add(lbl);
      let done = false; const top = b.h * 0.5 + 0.4;
      return {
        root, spin, dragParts: ['slider'],
        onTap(p) { if (p === 'slider') { g.nope('WHAT?! SLIDE IT!'); return true; } if (p === 'box' || p === 'lid') { g.nope(cycle(['WHAT?!', 'I CAN\'T HEAR YOU!', 'SPEAK UP!'])()); return true; } },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done) slider.position.y = top - Math.max(0, Math.min(0.8, ty / 180)); },
        onDragEnd() {
          if (done) return;
          if (slider.position.y < top - 0.7) { done = true; notes.forEach(n => (n.visible = false)); g.say('...ahh. Thank you. *whisper* come in.'); setTimeout(() => openAndWin(g, b), 500); }
          else g.say('STILL TOO LOUD!');
        },
        update(_dt, t) { if (!done) { const k = 1 - (top - slider.position.y) / 0.8; notes.forEach((n, i) => { n.position.y = b.h + 0.3 + Math.abs(Math.sin(t * 6 + i)) * 0.3 * k; }); spin.position.x = Math.sin(t * 50) * 0.02 * k; } },
      };
    },
  },
  // ------------------------------------------------------------------ 77
  {
    id: 'echo', name: 'Copy Cat', icon: '🐱', sky: ['#1a2a4a', '#b0c8ff'],
    intro: "This box plays a tune with its lights. Can you copy it?",
    hints: ["Watch the lights carefully.", "Tap the pads in the same order.", "It's red, blue, red, green. Tap Telly to hear it again!"],
    winText: "Purr-fect copy!",
    test: [{ wait: 2600 }, { tap: 'pR' }, { tap: 'pB' }, { tap: 'pR' }, { tap: 'pG' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.8, h: 1.0, d: 1.4, color: 0x2a2a3a, lidColor: 0x1a1a2a });
      const cols: Record<string, number> = { R: 0xff3d3d, B: 0x3d8aff, G: 0x2ed47a, Y: 0xffd23d };
      const pads: Record<string, THREE.MeshBasicMaterial> = {};
      Object.keys(cols).forEach((k, i) => {
        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(cols[k]).multiplyScalar(0.35) }); pads[k] = m;
        const p = group(at(mesh(new THREE.BoxGeometry(0.34, 0.34, 0.05), m), 0, 0, 0)); touchable(p, 'p' + k, 0.38, 0.38, 0.12);
        at(p, -0.6 + i * 0.4, b.h * 0.5, b.d / 2 + 0.03); b.group.add(p);
      });
      const tune = ['R', 'B', 'R', 'G'];
      const flash = (k: string) => { pads[k].color.setHex(cols[k]); note('RBGY'.indexOf(k) * 2 + 2); setTimeout(() => pads[k].color.setHex(cols[k]).multiplyScalar(0.35), 250); };
      const play = () => tune.forEach((k, i) => setTimeout(() => flash(k), 400 + i * 450));
      play();
      const seq = sequence(tune); let done = false;
      return {
        root, spin,
        onTap(p) {
          if (!p) return;
          if (p.length === 2 && p[0] === 'p' && !done) {
            flash(p[1]); const r = seq.press(p[1]);
            if (r === 'done') { done = true; g.say('Meow! Perfect!'); setTimeout(() => openAndWin(g, b, 0.6, true), 400); }
            else if (r === 'wrong') { g.nope('Not quite! Watch again.'); setTimeout(play, 600); }
            return true;
          }
          if (p === 'lid' || p === 'box') { g.nope('Copy the lights!'); return true; }
        },
        onTelly() { if (!done) { g.say('Watch closely...'); play(); } return true; },
      };
    },
  },
  // ------------------------------------------------------------------ 78
  {
    id: 'guitar', name: 'Guitar', icon: '🎸', sky: ['#4a2a0a', '#ffd8a0'],
    intro: "Rock and roll! Strum the guitar box.",
    hints: ["Swipe across the strings to strum.", "Sounds terrible? It's out of tune!", "Tap the tuning peg at the top, then strum again."],
    winText: "Now THAT'S rock and roll!",
    test: [{ drag: 'strings', dx: 0, dy: 120 }, { tap: 'peg' }, { drag: 'strings', dx: 0, dy: 120 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.3, d: 0.7, color: 0xc06a2a, lidColor: 0xb05a1a });
      const hole = at(mesh(new THREE.CircleGeometry(0.28, 24), mat(0x241a0a)), 0, b.h * 0.5, b.d / 2 + 0.005); b.group.add(hole);
      const strings = group(); for (let i = 0; i < 4; i++) strings.add(at(mesh(new THREE.BoxGeometry(0.015, b.h * 0.9, 0.01), mat(0xe0e0e8)), -0.18 + i * 0.12, 0, 0));
      touchable(strings, 'strings', 0.6, b.h * 0.9, 0.15); at(strings, 0, b.h * 0.5, b.d / 2 + 0.03); b.group.add(strings);
      const peg = group(mesh(new THREE.BoxGeometry(0.15, 0.1, 0.1), mat(0xffd23d))); touchable(peg, 'peg', 0.35, 0.3, 0.3); at(peg, 0.35, b.h - 0.12, b.d / 2 + 0.05); b.group.add(peg);
      let tuned = false, done = false;
      return {
        root, spin, dragParts: ['strings'],
        onTap(p) {
          if (p === 'peg' && !tuned) { tuned = true; g.sfx('click'); peg.rotation.z = 1.2; note(7); g.say('Ping! Sounds better already.'); return true; }
          if (p === 'peg') { g.say('Already in tune!'); return true; }
          if (p === 'strings') { g.nope('Strum it! Swipe across.'); return true; }
          if (p === 'lid' || p === 'box') { g.nope('Play the guitar!'); return true; }
        },
        onDrag(_p, dx, dy) { strings.position.x = Math.max(-0.05, Math.min(0.05, (dx + dy) * 0.002)); },
        onDragEnd(_p, tx, ty) {
          strings.position.x = 0;
          if (done || Math.hypot(tx, ty) < 50) return;
          if (!tuned) { note(1); setTimeout(() => note(6), 40); g.sfx('nope'); g.nope('BLANNGGG! Ugh, out of tune!'); return; }
          done = true; [0, 4, 7, 12].forEach((n, i) => setTimeout(() => note(n), i * 50)); g.say('STRUMMM! Rock on!');
          setTimeout(() => openAndWin(g, b, 0.6, true), 400);
        },
      };
    },
  },
  // ------------------------------------------------------------------ 79
  {
    id: 'maracas', name: 'Maracas', icon: '🪇', sky: ['#4a3a0a', '#ffe890'],
    intro: "This box is full of beans. Make some music!",
    hints: ["Maracas go shaka-shaka.", "Tapping isn't shaking.", "Drag the box quickly left and right, back and forth!"],
    winText: "Shaka-shaka-shaka! Olé!",
    test: [{ tap: 'box' }, { shake: 10 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.2, h: 1.2, d: 1.2, color: 0x2ed47a, lidColor: 0x1ec46a });
      frontLabel(b, ['SHAKA', 'SHAKA'], { bg: '#ffd23d', fg: '#e0302a', h: b.h * 0.42 });
      const handle = at(cyl(0.08, 0.1, 0.8, 0xa0683b), 0, -0.3, 0); b.group.add(handle);
      b.group.position.y += 0.4; spin.position.y += 0.0;
      let shakes = 0, lastDir = 0, done = false, lastT = 0;
      return {
        root, spin,
        onTap(p) { if (p === 'box' || p === 'lid') { g.sfx('tap'); g.nope('Tick. That\'s not a shake!'); return true; } },
        onSpinDrag(dx) {
          if (done || Math.abs(dx) < 4) return;
          const d = Math.sign(dx); if (d === lastDir) return; lastDir = d;
          const now = performance.now(); if (now - lastT > 500) shakes = 0; lastT = now;
          shakes++; g.sfx('rub');
          if (shakes >= 12) { done = true; g.say('Shaka-shaka-OLÉ!'); g.holdSpin(true); setTimeout(() => { g.holdSpin(false); openAndWin(g, b, 0.6, true); }, 300); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 80
  {
    id: 'encore', name: 'Encore!', icon: '👏', sky: ['#2a0a2a', '#ff8ad0'],
    intro: "Music finale! The box just played its big show. It's taking a bow...",
    hints: ["What does the crowd do after a great show?", "Clap! Applause!", "Tap the CLAP button lots of times, fast!"],
    winText: "ENCORE! ENCORE! Bravo!",
    test: [{ tap: 'box' }, { taps: 'clap', n: 12, gap: 70 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.2, d: 1.2, color: 0x8a3ab0, lidColor: 0x7a2aa0 });
      const bow = group(); b.group.add(bow);
      const curtainL = at(block(0.8, 2.5, 0.1, 0xc42a2a), -1.6, 1.25, -0.8), curtainR = at(block(0.8, 2.5, 0.1, 0xc42a2a), 1.6, 1.25, -0.8); root.add(curtainL, curtainR);
      const clap = group(mesh(new THREE.CylinderGeometry(0.25, 0.28, 0.12, 24), mat(0xffd23d)), at(labelPlane(['👏'], 0.3, 0.3, { bg: undefined }), 0, 0.07, 0));
      (clap.children[1] as THREE.Mesh).rotation.x = -Math.PI / 2; touchable(clap, 'clap', 0.6, 0.3, 0.6); at(clap, 0, 0.06, 1.35); root.add(shadows(clap));
      const m = masher(10, 0.45); let done = false, t0 = 0;
      return {
        root, spin,
        onTap(p) {
          if (done) return true;
          if (p === 'clap') {
            g.sfx('pop'); clap.scale.y = 0.6; setTimeout(() => (clap.scale.y = 1), 60);
            if (m.tap()) { done = true; g.sfx('win'); g.say('ENCORE! ENCORE!'); [0, 4, 7, 12, 16].forEach((n, i) => setTimeout(() => note(n), i * 90)); setTimeout(() => openAndWin(g, b, 0.6, true), 500); }
            else if (m.count > 5) g.say('Louder! LOUDER!');
            return true;
          }
          if (p === 'box' || p === 'lid') { g.nope('*bows* Thank you... thank you...'); return true; }
        },
        update(dt) { t0 += dt; if (!done) spin.rotation.x = Math.max(0, Math.sin(t0 * 1.5)) * 0.35; else spin.rotation.x *= 0.9; },
      };
    },
  },
];
