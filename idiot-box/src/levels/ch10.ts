// Channel 10: Behind the Scenes. The tricks are in the game itself: the buttons, Telly, the title...
import * as THREE from 'three';
import type { LevelDef } from '../types';
import {
  V, mesh, at, group, cycle, boxOn, frontLabel, shadows, touchable, mat, sign, openAndWin, winTop, worldPos, display, cyl, sphere, easeInOut, easeOutBack, block, labelPlane, labelTexture, makeBox, frontButton, sequence,
} from '../kit';
import { note } from '../audio';

export const CH10: LevelDef[] = [
  // ------------------------------------------------------------------ 91
  {
    id: 'hintbox', name: 'Hint Box', icon: '💡', sky: ['#1a1a3a', '#c0c0ff'],
    intro: "Welcome to the last channel: Behind the Scenes! This box needs a little help.",
    hints: ["(You found it!)", "(You found it!)", "(You found it!)"],
    winText: "The hint WAS the answer. And it didn't cost a star!",
    test: [{ tap: 'box' }, { hud: 'hint' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.4, d: 1.4, color: 0xffd23d, lidColor: 0xf0c020 });
      frontLabel(b, ['NEED A HINT?', '↗ ↗ ↗'], { bg: '#ffffff', fg: '#241a3a', h: b.h * 0.45 });
      let done = false;
      return {
        root, spin,
        onTap(p) { if (p === 'box' || p === 'lid') { g.nope(cycle(['Stuck? Maybe ask for a HINT.', 'Psst. Hint button. Top corner.', 'Need a hint? There\'s a button for that!'])()); return true; } },
        onHint() {
          if (done) return true;
          done = true; g.sfx('hint'); g.say("Here's a hint: you just opened it!"); openAndWin(g, b, 0.6, true); return true;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 92
  {
    id: 'asktelly', name: 'Ask Telly', icon: '📺', sky: ['#2a1a4a', '#d8b8ff'],
    intro: "This box has a quiz question. I wonder who knows the answer...",
    hints: ["The question is about me!", "Who knows Telly best? Telly!", "Tap ME, Telly, down in the corner."],
    winText: "Purple! Obviously. Thanks for asking!",
    test: [{ tap: 'box' }, { hud: 'telly' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.7, h: 1.4, d: 1.3, color: 0x8a5ad0, lidColor: 0x7a4ac0 });
      frontLabel(b, ['QUIZ:', "WHAT IS TELLY'S", 'FAVOURITE COLOUR?'], { bg: '#ffffff', fg: '#8a3ab0', h: b.h * 0.55 });
      const answers = ['RED', 'BLUE', 'GREEN'].map((a, i) => { const s = touchable(group(sign([a], 0.45, 0.2, { fg: ['#e0302a', '#2b6fd1', '#2e8a2a'][i] })), 'ans' + i, 0.5, 0.25, 0.1); at(s, -0.5 + i * 0.5, b.h * 0.15, b.d / 2 + 0.01); b.group.add(s); return s; });
      let done = false;
      return {
        root, spin,
        onTap(p) {
          if (p && p.startsWith('ans')) { g.sfx('buzz'); g.nope('BZZT! Wrong! (Who would know?)'); answers.forEach(a => (a.visible = true)); return true; }
          if (p === 'box' || p === 'lid') { g.nope("Hmm, I wonder who'd know that..."); return true; }
        },
        onTelly() {
          if (done) return true;
          done = true; g.sfx('ding'); g.say('Me? My favourite colour is PURPLE! Like this box!'); openAndWin(g, b, 0.6, true); return true;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 93
  {
    id: 'titlebox', name: 'Tap Me (up here!)', icon: '🏷️', sky: ['#1a3a3a', '#b8f0f0'],
    intro: "This box has no name on it. Where did its name go?",
    hints: ["Every box has a name. Where's this one's?", "Look at the top of the screen.", "Tap the box's name at the top!"],
    winText: "The name was the button all along!",
    test: [{ tap: 'box' }, { hud: 'title' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.3 });
      frontLabel(b, ['MY NAME', 'IS UP THERE ↑'], { bg: '#ffffff', fg: '#2a8a8a', h: b.h * 0.45 });
      let done = false;
      return {
        root, spin,
        onTap(p) { if (p === 'box' || p === 'lid') { g.nope('What does my name say?'); return true; } },
        onTitle() { if (done) return true; done = true; g.sfx('click'); g.say('You read the title! Most people never do.'); openAndWin(g, b, 0.6, true); return true; },
      };
    },
  },
  // ------------------------------------------------------------------ 94
  {
    id: 'loading', name: 'Loading...', icon: '⏳', sky: ['#1a2a3a', '#a8c8e8'],
    intro: "This box is still loading. Please wait. Please wait. Please...",
    hints: ["It's stuck at 99%. Forever.", "The bar is part of the box. Can you touch it?", "Drag the loading bar to the right, all the way to 100%."],
    winText: "100%! Done loading. Finally!",
    test: [{ wait: 1500 }, { drag: 'bar', dx: 160, dy: 0 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.8, h: 1.2, d: 1.2, color: 0xe0e8f0, lidColor: 0xd0d8e0 });
      const trough = at(mesh(new THREE.PlaneGeometry(1.4, 0.22), mat(0x241a3a)), 0, b.h * 0.5, b.d / 2 + 0.005);
      const fill = at(mesh(new THREE.PlaneGeometry(1.36, 0.18), new THREE.MeshBasicMaterial({ color: 0x2ed47a })), 0, b.h * 0.5, b.d / 2 + 0.01);
      const pct = display(0.6, 0.18, '0%', { bg: '#e0e8f0', fg: '#241a3a' }); at(pct.mesh, 0, b.h * 0.25, b.d / 2 + 0.005);
      const bar = touchable(group(), 'bar', 1.5, 0.4, 0.2); at(bar, 0, b.h * 0.5, b.d / 2 + 0.05);
      const spinner = at(labelPlane(['◌'], 0.3, 0.3, { bg: undefined, fg: '#241a3a' }), 0, b.h * 0.8, b.d / 2 + 0.01);
      b.group.add(trough, fill, pct.mesh, bar, spinner);
      let k = 0, done = false, stuck = 0;
      const setK = (v: number) => { k = v; fill.scale.x = Math.max(0.001, v); fill.position.x = -0.68 * (1 - v); pct.set(Math.floor(v * 100) + '%'); };
      setK(0);
      return {
        root, spin, dragParts: ['bar'],
        onTap(p) { if (p === 'bar' || p === 'box' || p === 'lid') { g.nope(cycle(['Please wait...', 'Still loading...', '99%... 99%... 99%...'])()); return true; } },
        onDrag(_p, dx) { if (!done && k >= 0.99) { setK(Math.min(1, k + dx / 1200)); if (dx > 0) stuck += dx; } },
        onDragEnd() { if (!done && stuck > 60) { done = true; setK(1); g.sfx('ding'); g.say('Ding! Loaded!'); spinner.visible = false; openAndWin(g, b, 0.6, true); } },
        update(dt) { if (!done) { if (k < 0.99) setK(Math.min(0.99, k + dt * 0.9)); spinner.rotation.z -= dt * 5; } },
      };
    },
  },
  // ------------------------------------------------------------------ 95
  {
    id: 'error', name: 'Error', icon: '⚠️', sky: ['#2a3a6a', '#a0c0ff'],
    intro: "Uh oh. Something went wrong. Very, very wrong.",
    hints: ["Pressing OK just makes more of them!", "Pop-ups are just windows. You can move windows.", "Drag the error window out of the way, then open the box."],
    winText: "Error fixed! Have you tried moving it out of the way?",
    test: [{ tap: 'ok' }, { drag: 'popup', dx: 320, dy: 0 }, { tap: 'lid' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.1, d: 1.2 });
      const popup = group(at(block(2.0, 1.3, 0.05, 0xf0f0f0), 0, 0, 0), at(mesh(new THREE.PlaneGeometry(2.0, 0.22), mat(0x2b6fd1)), 0, 0.54, 0.03),
        at(labelPlane(['⚠ ERROR', 'Box.exe has', 'stopped working'], 1.6, 0.7, { bg: '#f0f0f0', fg: '#241a3a' }), 0, 0.02, 0.03));
      const ok = touchable(group(sign(['OK'], 0.45, 0.2, { bg: '#e0e0e0', fg: '#241a3a', border: '#241a3a' })), 'ok', 0.5, 0.25, 0.1); at(ok, 0, -0.48, 0.035); popup.add(ok);
      touchable(popup, 'popup', 2.0, 1.3, 0.1); at(popup, 0, 1.4, 1.0); root.add(shadows(popup));
      const extras: THREE.Object3D[] = [];
      let moved = false, done = false;
      return {
        root, spin, dragParts: ['popup'],
        onTap(p) {
          if (p === 'ok') {
            g.sfx('buzz'); g.say(cycle(['ERROR: Error not found.', 'ERROR: OK is not OK.', 'ERROR: Too many errors.'])());
            const e = at(labelPlane(['⚠ ERROR'], 0.9, 0.4, { bg: '#f0f0f0', fg: '#c42a2a', border: '#2b6fd1' }), (Math.random() - 0.5) * 1.5, 1.4 + (Math.random() - 0.5) * 0.8, 1.1 + extras.length * 0.02);
            root.add(e); extras.push(e); return true;
          }
          if (p === 'popup') { g.nope('Error error error!'); return true; }
          if ((p === 'lid' || p === 'box') && moved && !done) { done = true; openAndWin(g, b); return true; }
          if (p === 'lid' || p === 'box') { g.nope('The error is in the way!'); return true; }
        },
        onDrag(_p, _dx, _dy, tx, ty) { if (!moved) { popup.position.x = tx / 100; popup.position.y = 1.4 - ty / 100; } },
        onDragEnd() {
          if (moved) return;
          if (Math.abs(popup.position.x) > 1.5) { moved = true; g.sfx('whoosh'); g.tween(0.3, t => { popup.position.x += Math.sign(popup.position.x) * t * 2; }); extras.forEach(e => (e.visible = false)); g.say('Out of the way!'); }
          else { popup.position.set(0, 1.4, 1.0); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 96
  {
    id: 'password', name: 'Password', icon: '🔐', sky: ['#0a2a1a', '#a0ffc0'],
    intro: "ENTER PASSWORD. Hmm. Nobody told you the password.",
    hints: ["People always write passwords down somewhere.", "Check behind the box for a sticky note.", "Walk round the back, read the note, then come back and type it."],
    winText: "Access granted! (Don't stick your password on your computer!)",
    test: [{ orbit: 390 }, { orbit: -390 }, { tap: 'k7' }, { tap: 'k3' }, { tap: 'k1' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.4, d: 1.2, color: 0x3a3a48, lidColor: 0x2a2a38 });
      const disp = display(1.0, 0.25, 'PASSWORD: ___'); at(disp.mesh, 0, b.h * 0.82, b.d / 2 + 0.01); b.group.add(disp.mesh);
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
      keys.forEach((k, i) => { const o = touchable(group(sign([k], 0.24, 0.2, { bg: '#e0e0e8', fg: '#241a3a' })), 'k' + k, 0.28, 0.24, 0.1); at(o, -0.3 + (i % 3) * 0.3, b.h * 0.58 - Math.floor(i / 3) * 0.24, b.d / 2 + 0.01); b.group.add(o); });
      const note0 = at(labelPlane(['password:', '7 3 1'], 0.6, 0.5, { bg: '#ffef7a', fg: '#241a3a' }), 0.2, b.h * 0.5, -b.d / 2 - 0.01); note0.rotation.y = Math.PI; note0.rotation.z = 0.1; b.group.add(note0);
      const seq = sequence(['7', '3', '1']); let typed = '', done = false;
      return {
        root, spin,
        onTap(p) {
          if (!p) return;
          if (p.length === 2 && p[0] === 'k' && !done) {
            note(Number(p[1])); typed += p[1]; disp.set('PASSWORD: ' + typed.padEnd(3, '_'));
            const r = seq.press(p[1]);
            if (r === 'done') { done = true; disp.set('ACCESS GRANTED', '#1a2330', '#7dff9a'); g.sfx('ding'); setTimeout(() => openAndWin(g, b), 400); }
            else if (r === 'wrong' || typed.length >= 3) { g.sfx('buzz'); disp.set('WRONG!', '#3a1010', '#ff5d5d'); typed = seq.step ? p[1] : ''; g.nope('ACCESS DENIED.'); }
            return true;
          }
          if (p === 'lid' || p === 'box') { g.nope('ENTER PASSWORD.'); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 97
  {
    id: 'fakewin', name: 'You Win!', icon: '⭐', sky: ['#4a3a0a', '#fff0a0'],
    intro: "Wow, look! The prize is already out! Easiest box ever!",
    hints: ["Is that star real?", "Real stars don't peel.", "Drag the fake star off the box, then press the button under it."],
    winText: "THIS is the real prize. Don't trust easy wins!",
    test: [{ tap: 'fakestar' }, { drag: 'fakestar', dx: 260, dy: 0 }, { tap: 'button' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.3 });
      const btn = frontButton(0x2ed47a); touchable(btn.g, 'button', 0.45, 0.4, 0.45); at(btn.g, 0, b.h * 0.5, b.d / 2); b.group.add(btn.g);
      const star = touchable(group(labelPlane(['⭐'], 1.0, 1.0, { bg: undefined, fg: '#ffd23d' })), 'fakestar', 0.9, 0.9, 0.2); at(star, 0, b.h * 0.5, b.d / 2 + 0.12); b.group.add(star);
      const banner = at(labelPlane(['YOU WIN!'], 1.4, 0.35, { bg: '#ffd23d', fg: '#c42a2a' }), 0, b.h + 0.6, 0); b.group.add(banner);
      let peeled = false, done = false;
      return {
        root, spin, dragParts: ['fakestar'],
        onTap(p) {
          if (p === 'fakestar') { g.sfx('nope'); g.nope("Hee hee, it's just a sticker!"); return true; }
          if (p === 'button' && peeled && !done) { done = true; btn.press(g); banner.visible = false; g.say('THIS is the real prize!'); openAndWin(g, b, 0.6, true); return true; }
          if (p === 'box' || p === 'lid') { g.nope("You already won! ...didn't you?"); return true; }
        },
        onDrag(_p, _dx, _dy, tx) { if (!peeled) { star.position.x = tx / 150; star.rotation.z = -tx / 400; } },
        onDragEnd() {
          if (peeled) return;
          if (Math.abs(star.position.x) > 0.9) { peeled = true; g.sfx('rub'); g.say('A sticker! And a button underneath...'); g.tween(0.4, t => { star.position.y = b.h * 0.5 - t * b.h * 0.5; star.rotation.z += 0.1; }, () => (star.visible = false)); }
          else { star.position.x = 0; star.rotation.z = 0; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 98
  {
    id: 'baby', name: 'Shhh!', icon: '👶', sky: ['#2a2a4a', '#d0d0ff'],
    intro: "Shhh! There's a baby sleeping in this box. Not a single sound!",
    hints: ["Every tap makes a little noise...", "Can you make the WHOLE game quiet?", "Tap the sound button at the top to mute it. (Turn it back on after!)"],
    winText: "Shhh... the baby's still asleep. You can turn the sound back on now!",
    test: [{ tap: 'box' }, { hud: 'mute' }, { wait: 1500 }, { hud: 'mute' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.0, d: 1.2, color: 0xb8d8ff, lidColor: 0xa8c8f0, inside: 0xffe8f0 });
      frontLabel(b, ['QUIET', 'PLEASE'], { bg: '#ffffff', fg: '#2b6fd1', h: b.h * 0.45 });
      const zz = at(labelPlane(['z z Z'], 0.7, 0.3, { bg: undefined, fg: '#ffffff' }), 0.4, b.h + 0.4, 0); b.group.add(zz);
      let done = false, cries = 0;
      const open = () => { if (done) return; done = true; g.say('*tiptoe*... there you go.'); g.tween(1.2, t => { b.lidPivot.rotation.x = -1.8 * easeInOut(t); }, () => winTop(g, b)); };
      return {
        root, spin,
        onTap(p) {
          if (p === 'box' || p === 'lid') {
            if (g.muted) { open(); return true; }
            cries++; g.sfx('nope'); g.nope(cries > 1 ? 'WAAAAH! The sound woke the baby!' : 'Shh! Even taps make noise!'); return true;
          }
        },
        onMute(m) { if (m) { g.say('...perfect silence...'); setTimeout(open, 600); } return true; },
        update(_dt, t) { zz.position.y = b.h + 0.4 + Math.sin(t * 1.5) * 0.08; },
      };
    },
  },
  // ------------------------------------------------------------------ 99
  {
    id: 'nested', name: 'Box in a Box', icon: '🪆', sky: ['#4a1a2a', '#ffc8d8'],
    intro: "This one's easy. Just open the box. Then the box. Then...",
    hints: ["Open the lid!", "There's another box inside. Keep going!", "Keep tapping each box until you reach the prize."],
    winText: "Box-ception! Boxes all the way down.",
    test: [{ tap: 'box' }, { wait: 1200 }, { tap: 'box2' }, { wait: 1200 }, { tap: 'box3' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.8, h: 1.2, d: 1.6 });
      frontLabel(b, ['OPEN ME'], { bg: '#ffffff', fg: '#c42a4a', h: b.h * 0.3 });
      const b2 = makeBox({ w: 1.2, h: 0.9, d: 1.1, color: 0xff8ab0, lidColor: 0xff7aa0 }); b2.group.traverse(o => { if (o.userData.part) o.userData.part = 'box2'; }); b2.group.userData.part = 'box2';
      const b3 = makeBox({ w: 0.7, h: 0.55, d: 0.65, color: 0x7de2ff, lidColor: 0x6dd2ef }); b3.group.traverse(o => { if (o.userData.part) o.userData.part = 'box3'; }); b3.group.userData.part = 'box3';
      b2.group.position.y = 0.05; b3.group.position.y = 0.05; b2.group.visible = false; b3.group.visible = false;
      b.group.add(b2.group); b2.group.add(b3.group);
      let stage = 0;
      const lift = (bx: typeof b, next: THREE.Object3D | null, line: string) => {
        g.sfx('open'); g.say(line);
        g.tween(0.6, t => { bx.lidPivot.rotation.x = -1.85 * easeInOut(t); }, () => {
          if (!next) return;
          next.visible = true; const y0 = next.position.y;
          g.tween(0.5, t => { next.position.y = y0 + easeOutBack(t) * bx.h * 0.9; });
        });
      };
      return {
        root, spin,
        onTap(p) {
          if (stage === 0 && (p === 'box' || p === 'lid')) { stage = 1; lift(b, b2.group, 'Another box?!'); return true; }
          if (stage === 1 && p === 'box2') { stage = 2; lift(b2, b3.group, 'And ANOTHER one?!'); return true; }
          if (stage === 2 && p === 'box3') { stage = 3; g.sfx('open'); g.say('Finally!'); g.tween(0.6, t => { b3.lidPivot.rotation.x = -1.85 * easeInOut(t); }, () => g.win(worldPos(b3.group, V(0, b3.h, 0)))); return true; }
          if (p === 'box' || p === 'lid') { g.nope('That one\'s open! Look inside.'); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 100
  {
    id: 'ultimate', name: 'The Ultimate Idiot Box', icon: '🏆', sky: ['#0a0820', '#6a3aca'],
    intro: "This is it. Box 100. The Ultimate Idiot Box. It's waiting for a channel number...",
    hints: ["It's a TV again! Find the remote.", "Power won't do it this time. It wants a channel number.", "Which box is this? Type 1, 0, 0 and press OK on the remote."],
    winText: "Channel 100: starring YOU! You opened every single box. You are officially NOT an idiot!",
    test: [{ tap: 'remote' }, { remote: ['POWER'] }, { remote: ['1', '0', '0', 'OK'] }],
    build(g) {
      const root = new THREE.Group(), spin = new THREE.Group();
      const W = 2.2, H = 1.6, D = 1.0;
      spin.position.y = H / 2 + 0.3;
      const cab = mesh(new THREE.BoxGeometry(W, H, D), mat(0xffd23d)); cab.userData.part = 'tv';
      const frame = at(mesh(new THREE.BoxGeometry(1.75, 1.2, 0.06), mat(0x241a3a)), -0.15, 0, D / 2 + 0.02);
      const scrMat = new THREE.MeshBasicMaterial({ map: labelTexture(['ENTER', 'CHANNEL', '_ _ _'], { w: 256, h: 192, bg: '#1a2330', fg: '#7dff9a', size: 34 }), toneMapped: false });
      const screen = at(mesh(new THREE.PlaneGeometry(1.6, 1.08), scrMat), -0.15, 0, D / 2 + 0.052); screen.userData.part = 'tv';
      const crown = group(); for (let i = 0; i < 5; i++) crown.add(at(mesh(new THREE.ConeGeometry(0.12, 0.35, 4), mat(0xffd23d)), -0.5 + i * 0.25, H / 2 + 0.17, 0));
      const jewels = [0xff3d3d, 0x3d8aff, 0x2ed47a].map((c, i) => at(sphere(0.07, c), W / 2 - 0.15, 0.3 - i * 0.3, D / 2 + 0.05));
      const legs = [-1, 1].map(s => at(cyl(0.06, 0.05, 0.35, 0x241a3a), s * (W / 2 - 0.25), -H / 2 - 0.15, 0));
      spin.add(cab, frame, screen, crown, ...jewels, ...legs); root.add(shadows(spin));
      const remote = group(at(mesh(new THREE.BoxGeometry(0.24, 0.07, 0.62), mat(0xffd23d)), 0, 0, 0), at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 14), mat(0xff3d3d)), 0, 0.045, -0.2));
      touchable(remote, 'remote', 0.6, 0.4, 0.9); remote.position.set(0.85, 0.05, 1.3); remote.rotation.y = 0.6; root.add(shadows(remote));
      const show = (lines: string[], bg = '#1a2330', fg = '#7dff9a') => { scrMat.map = labelTexture(lines, { w: 256, h: 192, bg, fg, size: 34 }); scrMat.needsUpdate = true; };
      let typed = '', done = false, party = -1;
      const onKey = (k: string) => {
        if (done) return;
        if (k === 'OK') {
          if (typed === '100') {
            done = true; g.hideRemote(); g.sfx('tv'); show(['CHANNEL 100', '★ YOU ★'], '#7de2ff', '#241a3a'); party = 0;
            [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => setTimeout(() => note(n), i * 110));
            setTimeout(() => g.win(worldPos(screen)), 900);
          } else { g.sfx('buzz'); show(['NO SIGNAL', 'ON ' + (typed || '___')], '#3a1010', '#ff5d5d'); g.nope(typed ? `Channel ${typed}? Nothing on. Which box is THIS?` : 'Type a channel number first!'); typed = ''; }
          return;
        }
        typed = (typed + k).slice(-3); show(['ENTER', 'CHANNEL', typed.padEnd(3, '_').split('').join(' ')]); note(Number(k));
      };
      const onPower = () => { g.sfx('tv'); g.say('It\'s already on! It wants a CHANNEL number.'); show(['ENTER', 'CHANNEL', '_ _ _']); };
      return {
        root, spin,
        onTap(p) {
          if (p === 'remote') { g.sfx('pop'); g.showRemote(onPower, onKey); return true; }
          if (p === 'tv') { g.nope(cycle(["You can't open a TV! Not even this one.", 'It\'s waiting for a channel...', 'Find the remote!'])()); return true; }
        },
        update(dt, t) {
          crown.rotation.y = Math.sin(t) * 0.1;
          if (party >= 0) { party += dt; jewels.forEach((j, i) => j.scale.setScalar(1 + Math.abs(Math.sin(t * 8 + i)) * 0.6)); spin.rotation.y = Math.sin(party * 3) * 0.15; }
        },
      };
    },
  },
];
