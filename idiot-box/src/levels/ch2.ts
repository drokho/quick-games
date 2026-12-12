// Channel 2: Wordplay. Every box is a pun on its name.
import * as THREE from 'three';
import type { LevelDef } from '../types';
import {
  V, mesh, at, group, cycle, boxOn, tape, frontLabel, lidLabel, part, shadows, touchable, mat, sign, openAndWin, worldPos, dragTo, masher, display, key, block, cyl, easeInOut, face,
} from '../kit';

export const CH2: LevelDef[] = [
  // ------------------------------------------------------------------ 11
  {
    id: 'sesame', name: 'Open Sesame', icon: '🍔', sky: ['#4a2a1a', '#ffcf8a'],
    intro: "This box only opens for the magic words.",
    hints: ["Open... SESAME. What has sesame seeds on it?", "Have a look at the table. Something tasty.", "Tap the sesame bun. Open sesame!"],
    winText: "Open sesame! (The bun, that is.)",
    test: [{ tap: 'box' }, { tap: 'bun' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.4, d: 1.4, color: 0x8a5a3b });
      tape(b);
      frontLabel(b, ['OPEN', 'SESAME'], { bg: '#ffe9a8', fg: '#8a3a10', h: b.h * 0.46 });
      const bottom = cyl(0.36, 0.32, 0.14, 0xd9963a);
      const top = group(mesh(new THREE.SphereGeometry(0.38, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe0a24a)));
      for (let i = 0; i < 14; i++) { const a = i * 2.4, r = 0.1 + (i % 4) * 0.06; const s = at(mesh(new THREE.SphereGeometry(0.025, 6, 4), mat(0xfff8e0)), Math.cos(a) * r, Math.sqrt(Math.max(0, 0.14 - r * r)) + 0.0, Math.sin(a) * r); s.scale.set(1, 0.5, 1.6); top.add(s); }
      top.position.y = 0.07;
      const k = key(); k.scale.setScalar(0.8); at(k, 0, 0.1, 0); k.visible = false;
      const bun = touchable(group(bottom, top, k), 'bun', 0.9, 0.6, 0.9, 0, 0.2, 0);
      at(bun, 1.05, 0.07, 1.05);
      root.add(bun);
      let done = false;
      const boxLine = cycle(["Say the magic words? I can't hear you!", "Abracadabra? Nope, wrong box.", "It's not the BOX you need to open..."]);
      return {
        root, spin,
        onTap(p) {
          if (p === 'bun' && !done) {
            done = true; g.sfx('pop'); g.say('Open sesame!');
            k.visible = true;
            g.tween(0.5, t => { top.position.y = 0.07 + t * 0.5; top.rotation.z = t * 0.8; }, () => {
              const from = worldPos(k); const to = worldPos(b.group, V(0, b.h * 0.6, b.d / 2));
              g.tween(0.6, t => { k.position.copy(bun.worldToLocal(from.clone().lerp(to, easeInOut(t)).add(V(0, Math.sin(t * Math.PI) * 0.6, 0)))); }, () => { k.visible = false; g.sfx('click'); openAndWin(g, b); });
            });
            return true;
          }
          if (p === 'box' || p === 'lid') { g.nope(boxLine()); return true; }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 12
  {
    id: 'lunchbox', name: 'Lunch Box', icon: '🥪', sky: ['#2a4a3a', '#ffe08a'],
    intro: "This lunch box is grumpy. It skipped breakfast.",
    hints: ["Listen to its tummy.", "It's a LUNCH box. What does it want?", "Drag the sandwich into its mouth."],
    winText: "BURP! Lunch is served.",
    test: [{ tap: 'box' }, { dragTo: 'sandwich', to: 'mouth' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.8, h: 1.2, d: 1.3, color: 0x3dbf6a, lidColor: 0x2e9a54, inside: 0x1a4a2a });
      lidLabel(b, ['LUNCH'], { bg: '#ffffff', fg: '#2e9a54', h: 0.32 }).position.z = b.d * 0.72;
      const handle = mesh(new THREE.TorusGeometry(0.3, 0.05, 10, 24, Math.PI), mat(0x241a3a)); handle.position.set(0, 0.12, b.d * 0.22); b.lidPivot.add(handle);
      const f = face(b.group, b.d / 2 + 0.01, b.h * 0.62, 1); f.mood('sad');
      const mouthHole = at(mesh(new THREE.CircleGeometry(0.2, 24), mat(0x1a0a0a)), 0, b.h * 0.32, b.d / 2 + 0.012); mouthHole.scale.y = 0.6;
      const mouth = touchable(group(), 'mouth', 0.8, 0.5, 0.3); at(mouth, 0, b.h * 0.32, b.d / 2 + 0.1);
      b.group.add(mouthHole, mouth);
      const sandwich = group(at(block(0.6, 0.06, 0.5, 0xf0d9a0), 0, 0, 0), at(block(0.62, 0.05, 0.52, 0x5fd16a), 0, 0.05, 0), at(block(0.58, 0.05, 0.48, 0xff6a5a), 0, 0.09, 0), at(block(0.6, 0.06, 0.5, 0xf0d9a0), 0, 0.14, 0));
      touchable(sandwich, 'sandwich', 0.8, 0.5, 0.7, 0, 0.1, 0);
      at(sandwich, 1.05, 0.05, 1.1); sandwich.rotation.y = 0.4;
      root.add(sandwich);
      const drag = dragTo(g, sandwich, 0.05, () => worldPos(mouth), 110, () => {
        g.tween(0.4, t => { sandwich.scale.setScalar(1 - t); sandwich.position.lerp(worldPos(b.group, V(0, b.h * 0.3, b.d / 2)), t * 0.3); }, () => {
          sandwich.visible = false;
          [0, 250, 500].forEach(d => setTimeout(() => g.sfx('munch'), d));
          setTimeout(() => { f.mood('happy'); g.say('BURP! Ahh, much better.'); openAndWin(g, b); }, 800);
        });
      }, () => g.say('Closer! Right to its mouth.'));
      const tum = cycle(["*rumble rumble* ...I'm SO hungry.", "Can't... open... too... hungry...", "Is it lunchtime yet?"]);
      return {
        root, spin, dragParts: ['sandwich'],
        onTap(p) {
          if (p === 'mouth') { g.say('Feed me!'); return true; }
          if (p === 'sandwich') { g.say('Mmm, looks tasty. Maybe someone else is hungrier?'); return true; }
          if (p === 'box' || p === 'lid') { g.nope(tum()); return true; }
        },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { drag.move(x, y); },
        onDragEnd() { drag.end(); },
      };
    },
  },
  // ------------------------------------------------------------------ 13
  {
    id: 'toolbox', name: 'Toolbox', icon: '🧰', sky: ['#3a3a48', '#ffb86b'],
    intro: "The toolbox is screwed shut. Typical.",
    hints: ["It's screwed shut. You need a tool.", "Not every tool is the right tool.", "Drag the SCREWDRIVER onto the box."],
    winText: "Right tool for the job!",
    test: [{ dragTo: 'hammer', to: 'box' }, { dragTo: 'driver', to: 'box' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 2.0, h: 0.9, d: 1.0, color: 0xd42a2a, lidColor: 0xe03a3a, inside: 0x3a0a0a });
      frontLabel(b, ['TOOLBOX'], { bg: '#f4f4f4', fg: '#d42a2a', h: b.h * 0.4 });
      const screws: THREE.Group[] = [];
      for (const [x, z] of [[-0.85, 0.15], [0.85, 0.15], [-0.85, 0.85], [0.85, 0.85]]) {
        const s = group(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 14), mat(0xc9c9d4)), at(mesh(new THREE.BoxGeometry(0.09, 0.035, 0.015), mat(0x55555f)), 0, 0.01, 0));
        at(s, x, 0.13, z); part(s, 'screw'); b.lidPivot.add(s); screws.push(s);
      }
      const hammer = group(at(block(0.07, 0.07, 0.7, 0x8a5a33), 0, 0, 0), at(block(0.32, 0.12, 0.12, 0x55555f), 0, 0, -0.35));
      touchable(hammer, 'hammer', 0.5, 0.4, 0.9); at(hammer, -1.0, 0.06, 1.15); hammer.rotation.y = 0.3;
      const driver = group(at(cyl(0.06, 0.06, 0.28, 0xffb020), 0, 0, 0), at(cyl(0.02, 0.02, 0.3, 0xc9c9d4), 0, 0, 0)); driver.children[0].position.z = -0.14; driver.children[1].position.z = 0.14;
      driver.children.forEach(c => { c.rotation.x = Math.PI / 2; });
      touchable(driver, 'driver', 0.4, 0.4, 0.8); at(driver, 1.0, 0.06, 1.15); driver.rotation.y = -0.4;
      root.add(hammer, driver);
      const boxTarget = () => worldPos(b.group, V(0, b.h / 2, 0));
      const hd = dragTo(g, hammer, 0.06, boxTarget, 150, () => { g.sfx('knock'); g.nope('BONK! Ow. Wrong tool.'); return false; });
      const dd = dragTo(g, driver, 0.06, boxTarget, 150, () => {
        driver.visible = false; g.say('Unscrewing...');
        screws.forEach((s, i) => setTimeout(() => { g.sfx('click'); g.tween(0.3, t => { s.rotation.y = t * 12; s.position.y = 0.13 + t * 0.3; s.scale.setScalar(1 - t); }); }, i * 250));
        setTimeout(() => openAndWin(g, b), 1200);
      });
      return {
        root, spin, dragParts: ['hammer', 'driver'],
        onTap(p) {
          if (p === 'screw') { g.nope("Screwed shut. You'll need a tool."); return true; }
          if (p === 'hammer' || p === 'driver') { g.say('Pick it up and bring it over.'); return true; }
          if (p === 'box' || p === 'lid') { g.nope('It is VERY screwed shut.'); return true; }
        },
        onDrag(p, _dx, _dy, _tx, _ty, x, y) { (p === 'hammer' ? hd : dd).move(x, y); },
        onDragEnd(p) { (p === 'hammer' ? hd : dd).end(); },
      };
    },
  },
  // ------------------------------------------------------------------ 14
  {
    id: 'boxoffice', name: 'Box Office', icon: '🎟️', sky: ['#4a0f2a', '#ff7aa8'],
    intro: "The show's about to start! Box office is open.",
    hints: ["Box offices sell something.", "You'll need a ticket to get in.", "Drag the ticket to the window."],
    winText: "Enjoy the show!",
    test: [{ tap: 'window' }, { dragTo: 'ticket', to: 'window' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.8, h: 1.7, d: 1.3, color: 0xc42a4a, lidColor: 0xffd23d, inside: 0x3a0a1a });
      const marquee = sign(['BOX OFFICE'], b.w * 0.9, 0.32, { bg: '#ffd23d', fg: '#c42a4a' }); at(marquee, 0, b.h * 0.86, b.d / 2 + 0.01);
      const win = at(mesh(new THREE.PlaneGeometry(0.9, 0.6), mat(0x1a1030)), 0, b.h * 0.45, b.d / 2 + 0.008);
      const slot = at(mesh(new THREE.PlaneGeometry(0.5, 0.06), mat(0x000000)), 0, b.h * 0.18, b.d / 2 + 0.01);
      const window = touchable(group(), 'window', 1.0, 0.9, 0.3); at(window, 0, b.h * 0.4, b.d / 2 + 0.1);
      b.group.add(marquee, win, slot, window);
      const ticket = group(mesh(new THREE.BoxGeometry(0.55, 0.02, 0.28), mat(0xff9ec4)));
      const tl = sign(['ADMIT 1'], 0.5, 0.2, { bg: '#ff9ec4', fg: '#7a1a3a' }); tl.rotation.x = -Math.PI / 2; tl.position.y = 0.012; ticket.add(tl);
      touchable(ticket, 'ticket', 0.8, 0.3, 0.5); at(ticket, -1.0, 0.03, 1.15); ticket.rotation.y = 0.3;
      root.add(ticket);
      const d = dragTo(g, ticket, 0.03, () => worldPos(window), 120, () => {
        g.tween(0.35, t => { ticket.scale.setScalar(1 - t); }, () => { ticket.visible = false; g.sfx('ding'); g.say('One ticket? Right this way!'); setTimeout(() => openAndWin(g, b), 400); });
      });
      return {
        root, spin, dragParts: ['ticket'],
        onTap(p) {
          if (p === 'window') { g.say('Ticket, please!'); return true; }
          if (p === 'ticket') { g.say("That's a ticket. Bring it to the window!"); return true; }
          if (p === 'box' || p === 'lid') { g.nope('No ticket, no show!'); return true; }
        },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) { d.move(x, y); },
        onDragEnd() { d.end(); },
      };
    },
  },
  // ------------------------------------------------------------------ 15
  {
    id: 'penalty', name: 'Penalty Box', icon: '🏒', sky: ['#1f3a63', '#cfe9ff'],
    intro: "Uh oh. This box is in the penalty box.",
    hints: ["What happens in a penalty box?", "You sit there and wait. No touching!", "Leave it alone until the timer runs out."],
    winText: "Penalty served. Back in the game!",
    test: [{ wait: 6500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.4, d: 1.3, color: 0xffffff, lidColor: 0x2b6fd1, inside: 0x1a2a4a });
      frontLabel(b, ['PENALTY', 'BOX'], { bg: '#2b6fd1', fg: '#ffffff', h: b.h * 0.36, y: b.h * 0.36 });
      const clock = display(0.8, 0.34, '0:05'); at(clock.mesh, 0, b.h * 0.78, b.d / 2 + 0.01); b.group.add(clock.mesh);
      let left = 5, done = false;
      const line = cycle(["Touching the box? That's another penalty!", "Back to five seconds. Hands off!", "No touching in the penalty box!"]);
      return {
        root, spin,
        onTouch() { if (done) return; left = 5; clock.set('0:05'); g.nope(line()); },
        onTap() { return true; },
        update(dt) {
          if (done) return;
          const before = Math.ceil(left); left -= dt;
          if (Math.ceil(left) !== before) clock.set(`0:0${Math.max(0, Math.ceil(left))}`);
          if (left <= 0) { done = true; clock.set('GO!', '#2e8a5a', '#ffffff'); g.sfx('bell'); g.say('Penalty over!'); openAndWin(g, b); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 16
  {
    id: 'pizza', name: 'Pizza Box', icon: '🍕', sky: ['#5a1f0a', '#ffb86b'],
    intro: "Pizza delivery! Hot and ready.",
    hints: ["How does a delivery person let you know they're there?", "Knock knock!", "Tap the box three times quickly, like knocking on a door."],
    winText: "Pizza's here!",
    test: [{ taps: 'box', n: 3, gap: 120 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 2.2, h: 0.4, d: 2.0, color: 0xf4ecdf, lidColor: 0xf4ecdf, inside: 0xd9963a });
      lidLabel(b, ['PIZZA', 'HOT!'], { bg: '#e0302a', fg: '#ffffff', w: 1.3, h: 0.9 });
      const pie = group(mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.06, 32), mat(0xffb020)));
      for (let i = 0; i < 7; i++) { const a = i * 0.9; pie.add(at(mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 14), mat(0xc42a2a)), Math.cos(a) * 0.5, 0.04, Math.sin(a) * 0.5)); }
      at(pie, 0, b.h - 0.02, 0); b.group.add(shadows(pie));
      const knock = masher(3, 0.8);
      const words = ['Knock...', 'Knock knock...'];
      return {
        root, spin,
        onTap(p) {
          if (p !== 'box' && p !== 'lid') return;
          g.sfx('knock');
          if (knock.tap()) { g.say("Pizza delivery!"); openAndWin(g, b, 0.6); return true; }
          g.say(words[knock.count - 1] ?? 'Knock...');
          return true;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 17
  {
    id: 'matchbox', name: 'Matchbox', icon: '🔥', sky: ['#2a1a10', '#ff8a3d'],
    intro: "A tiny matchbox. Well, a big one.",
    hints: ["Matchboxes don't have lids.", "They open like a drawer.", "Slide the inside part out to the side."],
    winText: "It's a match!",
    test: [{ tap: 'box' }, { drag: 'drawer', dx: 170, dy: 0 }],
    build(g) {
      const root = new THREE.Group(), spin = new THREE.Group();
      const W = 2.0, H = 0.7, D = 1.3;
      spin.position.y = H / 2;
      const sleeve = part(mesh(new THREE.BoxGeometry(W, H, D), mat(0xffd23d)), 'box');
      const top = sign(['MATCHES', '🔥 SAFETY 🔥'], 1.5, 0.8, { bg: '#e0302a', fg: '#ffffff' }); top.rotation.x = -Math.PI / 2; top.position.y = H / 2 + 0.006;
      const strip = at(mesh(new THREE.PlaneGeometry(W * 0.9, H * 0.6), mat(0x6a3a1a)), 0, 0, D / 2 + 0.005);
      const drawer = part(group(at(mesh(new THREE.BoxGeometry(W - 0.06, H - 0.08, D - 0.06), mat(0xf4ecdf)), 0, 0, 0)), 'drawer');
      for (let i = 0; i < 6; i++) drawer.add(at(mesh(new THREE.BoxGeometry(1.3, 0.05, 0.05), mat(0xe8d4a8)), -0.1, H / 2 - 0.12, -0.45 + i * 0.18), at(mesh(new THREE.SphereGeometry(0.06, 10, 8), mat(0xd42a2a)), 0.58, H / 2 - 0.12, -0.45 + i * 0.18));
      touchable(drawer, 'drawer', 0.6, H, D, W / 2, 0, 0);
      drawer.position.x = 0.06;
      spin.add(sleeve, top, strip, drawer);
      root.add(shadows(spin));
      let done = false;
      return {
        root, spin, dragParts: ['drawer'],
        onTap(p) {
          if (p === 'drawer') { g.say('That bit sticks out a little...'); return true; }
          if (p === 'box') { g.nope("There's no lid on a matchbox!"); return true; }
        },
        onDrag(_p, _dx, _dy, tx) { if (!done) drawer.position.x = 0.06 + Math.max(0, Math.min(1.2, tx / 120)); },
        onDragEnd(_p, tx) {
          if (done) return;
          if (tx > 90) { done = true; g.sfx('whoosh'); g.tween(0.3, t => { drawer.position.x += (1.3 - drawer.position.x) * t; }, () => g.win(worldPos(spin, V(0.6, H / 2, 0)))); }
          else g.tween(0.2, t => { drawer.position.x += (0.06 - drawer.position.x) * t; });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 18
  {
    id: 'gift', name: 'Gift Box', icon: '🎁', sky: ['#5a1a4a', '#ffc2e6'],
    intro: "A present! Just for you.",
    hints: ["Presents come wrapped up.", "That ribbon is holding the lid on.", "Pull the loose end of the ribbon."],
    winText: "Surprise! Happy un-birthday!",
    test: [{ tap: 'bow' }, { drag: 'tail', dx: 0, dy: 140 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.3, d: 1.6, color: 0x7b3ff2, lidColor: 0x8a4fff, inside: 0x2a1060 });
      const rib = mat(0xffd23d);
      const r1 = at(mesh(new THREE.BoxGeometry(0.22, 0.02, b.d + 0.12), rib), 0, 0.14, b.d / 2);
      const r2 = at(mesh(new THREE.BoxGeometry(b.w + 0.12, 0.02, 0.22), rib), 0, 0.14, b.d / 2);
      const down = at(mesh(new THREE.BoxGeometry(0.22, b.h, 0.02), rib), 0, b.h / 2, b.d / 2 + 0.02);
      const bow = part(group(...[-1, 1].map(s => { const l = mesh(new THREE.TorusGeometry(0.2, 0.06, 10, 24), rib); l.position.set(s * 0.2, 0.18, 0); l.rotation.y = s * 0.5; return l; }), mesh(new THREE.SphereGeometry(0.09, 12, 10), rib)), 'bow');
      at(bow, 0, 0.2, b.d / 2);
      b.lidPivot.add(r1, r2, bow);
      const tail = group(at(mesh(new THREE.BoxGeometry(0.12, 0.7, 0.02), rib), 0, -0.35, 0));
      touchable(tail, 'tail', 0.4, 0.9, 0.3, 0, -0.4, 0);
      at(tail, 0.3, b.h + 0.1, b.d / 2 + 0.05); tail.rotation.z = -0.3;
      const tag = sign(['TO: YOU'], 0.5, 0.25, { bg: '#ffffff', fg: '#7b3ff2' }); at(tag, -0.45, b.h * 0.45, b.d / 2 + 0.01); tag.rotation.z = 0.2;
      b.group.add(down, tail, tag);
      shadows(b.group);
      let done = false;
      return {
        root, spin, dragParts: ['tail'],
        onTap(p) {
          if (p === 'bow') { g.nope('Pretty bow. Very tied.'); return true; }
          if (p === 'tail') { g.say('Give it a tug!'); return true; }
          if (p === 'box' || p === 'lid') { g.nope("It's all wrapped up!"); return true; }
        },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done) tail.position.y = b.h + 0.1 - Math.max(0, Math.min(0.4, ty / 300)); },
        onDragEnd(_p, tx, ty) {
          if (done) return;
          if (Math.hypot(tx, ty) > 80) {
            done = true; g.sfx('whoosh'); g.say('Unwrapped!');
            g.tween(0.4, t => { [r1, r2, bow, down, tail].forEach(o => o.scale.setScalar(1 - t)); }, () => openAndWin(g, b, 0.6, true));
          } else tail.position.y = b.h + 0.1;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 19
  {
    id: 'mailbox', name: 'Mailbox', icon: '📬', sky: ['#2a4a6a', '#bfe8ff'],
    intro: "Anything in the mailbox today?",
    hints: ["Mailboxes have a little signal on the side.", "Raise the flag to say there's mail!", "Drag the red flag UP."],
    winText: "You've got mail!",
    test: [{ tap: 'door' }, { drag: 'flag', dx: 0, dy: -130 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.3, h: 1.2, d: 1.9, color: 0x2b6fd1, lidColor: 0x2b6fd1, inside: 0x0a1a3a });
      const door = touchable(group(at(mesh(new THREE.PlaneGeometry(b.w * 0.9, b.h * 0.85), mat(0x3a82e0)), 0, 0, 0)), 'door', b.w, b.h, 0.1);
      const lbl = sign(['MAIL'], 0.7, 0.26, { bg: '#ffffff', fg: '#2b6fd1' }); at(lbl, 0, 0.1, 0.005); door.add(lbl);
      at(door, 0, b.h / 2, b.d / 2 + 0.006); b.group.add(door);
      const flagPivot = new THREE.Group(); flagPivot.position.set(b.w / 2 + 0.05, b.h * 0.5, 0.2);
      const pole = at(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.7), mat(0xc9c9d4)), 0, 0, 0.35);
      const flag = at(mesh(new THREE.BoxGeometry(0.03, 0.26, 0.28), mat(0xff3d3d)), 0, 0.1, 0.6);
      flagPivot.add(pole, flag); touchable(flagPivot, 'flag', 0.4, 0.6, 1.0, 0, 0.1, 0.4);
      b.group.add(shadows(flagPivot));
      g.stage.orbit.yaw = 0.45;
      let done = false;
      return {
        root, spin, dragParts: ['flag'],
        onTap(p) {
          if (p === 'flag') { g.say("That's the flag. It's down right now."); return true; }
          if (p === 'door' || p === 'box' || p === 'lid') { g.nope('Empty. Nobody has sent anything yet.'); return true; }
        },
        onDrag(_p, _dx, _dy, _tx, ty) { if (!done) flagPivot.rotation.x = Math.max(-1.57, Math.min(0, ty / 80)); },
        onDragEnd() {
          if (done) return;
          if (flagPivot.rotation.x < -1.0) { done = true; flagPivot.rotation.x = -1.57; g.sfx('ding'); g.say("Flag's up! The mail carrier's here..."); setTimeout(() => openAndWin(g, b), 600); }
          else flagPivot.rotation.x = 0;
        },
      };
    },
  },
  // ------------------------------------------------------------------ 20
  {
    id: 'blackbox', name: 'Black Box', icon: '🔦', sky: ['#05050a', '#1a1a2a'],
    intro: "It's so dark in here. Is there even a box?",
    hints: ["You can't open what you can't see.", "Something on the table could help you see.", "Turn on the lamp, then tap what it lights up."],
    winText: "Lights on, box open!",
    test: [{ tap: 'box' }, { tap: 'lamp' }, { tap: 'keyhole' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.4, d: 1.4, color: 0x1a1a22, lidColor: 0x22222c, inside: 0x000000 });
      const kh = group(at(mesh(new THREE.CircleGeometry(0.08, 20), mat(0xffd23d, { emissive: 0xffaa00 })), 0, 0.04, 0), at(mesh(new THREE.PlaneGeometry(0.06, 0.14), mat(0xffd23d, { emissive: 0xffaa00 })), 0, -0.05, 0));
      touchable(kh, 'keyhole', 0.5, 0.5, 0.2); at(kh, 0, b.h * 0.55, b.d / 2 + 0.01); kh.visible = false;
      b.group.add(kh);
      const lamp = group(at(cyl(0.18, 0.22, 0.06, 0x3a3a48), 0, 0.03, 0), at(cyl(0.025, 0.025, 0.7, 0x3a3a48), 0, 0.38, 0));
      const shade = at(mesh(new THREE.ConeGeometry(0.22, 0.25, 20, 1, true), mat(0xffd23d, { side: THREE.DoubleSide })), -0.1, 0.72, 0); shade.rotation.z = 0.6;
      lamp.add(shade); touchable(lamp, 'lamp', 0.6, 1.0, 0.6, 0, 0.45, 0); at(lamp, 1.15, 0, 0.6);
      const light = new THREE.PointLight(0xffe0a0, 0, 6); light.position.set(0.9, 1.4, 1.2);
      root.add(shadows(lamp), light);
      let on = false, done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'lamp' && !on) { on = true; g.sfx('click'); light.intensity = 25; kh.visible = true; g.stage.setBackground('#2a2a3a', '#5a5a7a'); g.say('Aha! A glowing keyhole!'); return true; }
          if (p === 'keyhole' && !done) { done = true; g.sfx('click'); g.say('Click!'); openAndWin(g, b); return true; }
          if (p === 'box' || p === 'lid') { g.nope(on ? 'Look closer at the front.' : "It's too dark to find the lid!"); return true; }
        },
      };
    },
  },
];
