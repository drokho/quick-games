// Channel 4: Patience. Good things come to those who wait.
import * as THREE from 'three';
import type { LevelDef } from '../types';
import {
  mesh, at, group, cycle, boxOn, tape, frontLabel, shadows, touchable, mat, sign, openAndWin, winTop, worldPos, display, cyl, sphere, face, easeInOut, easeOutBack, frontButton, button, block, facing,
} from '../kit';

export const CH4: LevelDef[] = [
  // ------------------------------------------------------------------ 31
  {
    id: 'slowcooker', name: 'Slow Cooker', icon: '🍲', sky: ['#4a1f0e', '#ffc48a'],
    intro: "Welcome to the Patience channel! Something tasty is in this pot.",
    hints: ["Every cooker needs heat.", "Turn the dial round and round to turn it on.", "Then... wait. It's a SLOW cooker."],
    winText: "Mmm! Worth the wait.",
    test: [{ circle: 'dial', turns: 1.2 }, { wait: 5500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.7, h: 1.1, d: 1.5, color: 0xb0b8c4, lidColor: 0x9aa2ae, inside: 0x4a2a1a });
      frontLabel(b, ['SLOW', 'COOKER'], { bg: '#241a3a', fg: '#ffb15d', h: b.h * 0.4, y: b.h * 0.62 });
      const dial = group(mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 24), mat(0x241a3a)), at(mesh(new THREE.BoxGeometry(0.05, 0.09, 0.16), mat(0xffffff)), 0, 0.02, 0.07));
      dial.rotation.x = Math.PI / 2; touchable(dial, 'dial', 0.6, 0.2, 0.6); at(dial, 0, b.h * 0.2, b.d / 2 + 0.05);
      const meter = display(0.5, 0.14, 'OFF'); at(meter.mesh, 0.6, b.h * 0.2, b.d / 2 + 0.01);
      b.group.add(shadows(dial), meter.mesh);
      const bubbles: THREE.Object3D[] = [];
      for (let i = 0; i < 5; i++) { const s = sphere(0.05, 0xffffff); s.visible = false; b.group.add(s); bubbles.push(s); }
      let turns = 0, last: number | null = null, cook = -1, done = false;
      return {
        root, spin, dragParts: ['dial'],
        onTap(p) { if (p === 'dial') { g.nope('Turn it round and round!'); return true; } if (p === 'lid' || p === 'box') { g.nope(cook >= 0 ? 'Not ready yet! Be patient.' : "It's cold. Raw. Yuck."); return true; } },
        onDrag(_p, _dx, _dy, _tx, _ty, x, y) {
          if (cook >= 0) return;
          const c = g.toScreen(worldPos(dial)); const a = Math.atan2(y - c.y, x - c.x);
          if (last !== null) { let d = a - last; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; turns += Math.abs(d) / (Math.PI * 2); dial.rotation.y -= d; }
          last = a;
          if (turns > 0.8) { cook = 0; g.sfx('click'); meter.set('LOW', '#1a2330', '#ffb15d'); g.say('On! Now it just needs time...'); }
        },
        onDragEnd() { last = null; },
        update(dt, t) {
          if (cook < 0 || done) return;
          cook += dt;
          bubbles.forEach((s, i) => { s.visible = true; s.position.set(Math.sin(i * 2.1 + t) * 0.4, b.h + ((t * 0.5 + i * 0.2) % 1) * 0.6, Math.cos(i * 1.3) * 0.3); });
          meter.set(cook < 2 ? 'LOW' : cook < 4 ? 'WARM' : 'HOT!', '#1a2330', '#ffb15d');
          if (cook > 4.5) { done = true; bubbles.forEach(s => (s.visible = false)); g.sfx('ding'); g.say('Ding! Dinner is served.'); openAndWin(g, b, 0.6, true); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 32
  {
    id: 'shy', name: 'Shy Box', icon: '🙈', sky: ['#4a1f3a', '#ffb8d9'],
    intro: "This box is very, very shy.",
    hints: ["It won't open while you're watching.", "Give it some privacy. Look away!", "Turn the box round so its face looks away (or walk round the back of the table)."],
    winText: "Peekaboo! Shy boxes open when nobody's looking.",
    test: [{ tap: 'box' }, { spin: [262, 0] }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.4, color: 0xffb8c9, lidColor: 0xf0a0b8, inside: 0x4a1f3a });
      const f = face(b.group, b.d / 2 + 0.01, b.h * 0.5, 1.1); f.mood('flat');
      const cheeks = [-1, 1].map(k => at(mesh(new THREE.CircleGeometry(0.1, 16), new THREE.MeshBasicMaterial({ color: 0xff5d8f, transparent: true, opacity: 0.7 })), k * 0.42, b.h * 0.45, b.d / 2 + 0.012));
      b.group.add(...cheeks);
      let done = false;
      const line = cycle(['Eep! D-don\'t look at me!', 'Stop staring! *blush*', "I can't open with you WATCHING."]);
      return {
        root, spin,
        onTap(p) { if (p === 'box' || p === 'lid') { f.mood('o'); g.nope(line()); return true; } },
        // It opens once its face points away from you: walk round the table, or turn the box round.
        update() {
          if (done) return;
          if (facing(g, spin) > -0.6) return;
          done = true; g.holdSpin(true); g.say('*creak*... is it gone?');
          g.tween(0.8, t => { b.lidPivot.rotation.x = -1.85 * easeInOut(t); }, () => { f.mood('happy'); g.holdSpin(false); winTop(g, b); });
        },
      };
    },
  },
  // ------------------------------------------------------------------ 33
  {
    id: 'turtle', name: 'Turtle', icon: '🐢', sky: ['#1f4a2a', '#c8ffb0'],
    intro: "This box is a turtle. Slow and steady!",
    hints: ["Turtles hide when you poke them.", "Turtles come out when everything's calm.", "Don't touch anything. Just wait for it."],
    winText: "Slow and steady opens the box!",
    test: [{ tap: 'box' }, { wait: 6500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 0.9, d: 1.5, color: 0x6aa04a, lidColor: 0x4a8a3a, inside: 0x1a3a1a });
      const shell = at(mesh(new THREE.SphereGeometry(0.85, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x8a6a3a)), 0, 0.05, 0); shell.scale.set(1, 0.5, 0.9);
      b.lidPivot.add(shadows(shell));
      const head = sphere(0.24, 0x8ac06a); const eyes = [-1, 1].map(k => at(sphere(0.04, 0x241a3a), k * 0.09, 0.08, 0.2)); head.add(...eyes);
      at(head, 0, b.h * 0.5, b.d / 2 + 0.05); b.group.add(head);
      const prog = display(0.8, 0.16, 'zzz'); at(prog.mesh, 0, b.h * 0.25, b.d / 2 + 0.01); b.group.add(prog.mesh);
      let calm = 0, done = false;
      return {
        root, spin,
        onTouch() { if (done) return; calm = 0; g.sfx('pop'); },
        onTap(p) { if (p === 'box' || p === 'lid') { g.nope(cycle(['Eek! *hides*', 'Back in the shell!', 'Pokey pokey. Nope.'])()); return true; } },
        update(dt) {
          if (done) return;
          calm += dt;
          const k = Math.min(1, calm / 5);
          head.position.z = b.d / 2 + 0.05 + k * 0.3;
          b.lidPivot.rotation.x = -0.5 * Math.max(0, k - 0.4);
          prog.set(k < 0.2 ? 'hiding' : k < 0.6 ? 'peeking...' : 'coming out...');
          if (k >= 1) { done = true; g.say('Hello there, patient friend.'); g.tween(0.8, t => { b.lidPivot.rotation.x = -0.3 - 1.5 * easeInOut(t); }, () => winTop(g, b)); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 34
  {
    id: 'egg', name: 'Egg', icon: '🥚', sky: ['#4a3a1a', '#fff0b0'],
    intro: "An egg sits on top of this box. Is it alive?",
    hints: ["Eggs need to be kept warm.", "Tapping won't warm it up.", "Press and HOLD the egg to keep it warm."],
    winText: "Cheep! A tiny helper opened it for you.",
    test: [{ tap: 'egg' }, { hold: 'egg', ms: 3200 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.1, d: 1.3 });
      frontLabel(b, ['KEEP', 'WARM'], { bg: '#fff7e6', fg: '#e07a2a', h: b.h * 0.42 });
      const egg = group(at(mesh(new THREE.SphereGeometry(0.26, 24, 16), mat(0xfff7e6)), 0, 0.3, 0));
      (egg.children[0] as THREE.Mesh).scale.set(1, 1.3, 1);
      touchable(egg, 'egg', 0.7, 0.8, 0.7, 0, 0.3, 0); at(egg, 0, 0.05, 0);
      const nest = at(mesh(new THREE.TorusGeometry(0.3, 0.08, 8, 20), mat(0xa07a3a)), 0, 0.1, 0); nest.rotation.x = Math.PI / 2;
      b.lidPivot.add(shadows(nest), shadows(egg));
      const chick = sphere(0.18, 0xffd23d); chick.add(at(mesh(new THREE.ConeGeometry(0.05, 0.1, 8), mat(0xff8a3d)), 0, 0, 0.18)); (chick.children[1] as THREE.Mesh).rotation.x = Math.PI / 2;
      chick.visible = false; at(chick, 0, 0.3, 0); b.lidPivot.add(chick);
      let done = false;
      return {
        root, spin, holdParts: ['egg'],
        onTap(p) { if (p === 'egg') { g.nope('Brr. It needs to be kept warm, not poked.'); return true; } if (p === 'lid' || p === 'box') { g.nope("Careful! There's an egg up there."); return true; } },
        onHold(_p, secs) {
          if (done) return;
          egg.rotation.z = Math.sin(secs * 30) * 0.05 * secs;
          if (secs < 2.5) return;
          done = true; g.sfx('crack'); egg.visible = false; chick.visible = true; g.sfx('giggle'); g.say('Cheep cheep!');
          g.tween(0.5, t => { chick.position.y = 0.3 + Math.sin(t * Math.PI) * 0.5; }, () => {
            const y0 = chick.position.y;
            g.tween(0.6, t => { chick.position.y = y0 + t * 0.3; b.lidPivot.rotation.x = -1.8 * easeInOut(t); }, () => winTop(g, b));
          });
        },
        onHoldEnd() { if (!done) egg.rotation.z = 0; },
      };
    },
  },
  // ------------------------------------------------------------------ 35
  {
    id: 'popcorn', name: 'Popcorn', icon: '🍿', sky: ['#4a0a1a', '#ffd8a8'],
    intro: "Popcorn time! Turn on the heat.",
    hints: ["Tap the red button to heat it up.", "Popcorn pops on its own.", "Tap the button, then wait for the popping to finish."],
    winText: "POP! Snack time.",
    test: [{ tap: 'heat' }, { wait: 5000 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.3, h: 1.5, d: 1.2, color: 0xffffff, lidColor: 0xf4f4f4, inside: 0xfff0b0 });
      [-0.45, -0.15, 0.15, 0.45].forEach((x, i) => b.group.add(at(mesh(new THREE.PlaneGeometry(0.15, b.h * 0.9), mat(i % 2 ? 0xffffff : 0xe0302a)), x, b.h * 0.5, b.d / 2 + 0.005)));
      frontLabel(b, ['POPCORN'], { bg: '#ffd23d', fg: '#c42a2a', h: b.h * 0.2, y: b.h * 0.72 });
      const btn = frontButton(0xff3d3d); touchable(btn.g, 'heat', 0.5, 0.4, 0.5); at(btn.g, 0, b.h * 0.25, b.d / 2); b.group.add(btn.g);
      const kernels: THREE.Object3D[] = [];
      let heat = -1, done = false, nextPop = 0;
      return {
        root, spin,
        onTap(p) {
          if (p === 'heat' && heat < 0) { btn.press(g); heat = 0; g.say('Heating up...'); return true; }
          if (p === 'heat') { g.nope("It's already on!"); return true; }
          if (p === 'lid' || p === 'box') { g.nope(heat >= 0 ? 'Not done popping!' : 'No heat, no pop.'); return true; }
        },
        update(dt) {
          if (heat < 0 || done) return;
          heat += dt;
          if (heat > 1 && heat < 4 && heat > nextPop) {
            nextPop = heat + 0.15 + Math.random() * 0.2; g.sfx('pop');
            b.lidPivot.rotation.x = -0.15 - Math.random() * 0.15;
            const k = sphere(0.07, 0xfff7d6); at(k, (Math.random() - 0.5) * 0.8, b.h + 0.2, (Math.random() - 0.5) * 0.6); b.group.add(k); kernels.push(k);
          } else if (heat > nextPop) b.lidPivot.rotation.x *= 0.8;
          if (heat > 4.3) { done = true; g.say('All popped!'); openAndWin(g, b, 0.6, true); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 36
  {
    id: 'traffic', name: 'Traffic Light', icon: '🚦', sky: ['#1a2330', '#8aa0c0'],
    intro: "This box is on the other side of a busy road.",
    hints: ["Don't cross on red!", "Press the crossing button, then wait.", "When the light turns green, tap the box."],
    winText: "Safe crossing! Well waited.",
    test: [{ tap: 'box' }, { tap: 'walk' }, { wait: 3800 }, { tap: 'box' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.4 });
      tape(b);
      const pole = at(cyl(0.05, 0.05, 2.2, 0x3a3a48), -1.25, 1.1, 0.4);
      const housing = at(block(0.4, 1.0, 0.3, 0x241a3a), -1.25, 2.3, 0.4);
      const lamps = [0xff3d3d, 0xffd23d, 0x2ed47a].map((c, i) => { const m = new THREE.MeshBasicMaterial({ color: c }); const l = at(mesh(new THREE.CircleGeometry(0.11, 20), m), -1.25, 2.6 - i * 0.3, 0.56); return { l, m, c }; });
      const setLight = (n: number) => lamps.forEach((x, i) => x.m.color.setHex(i === n ? x.c : 0x333344));
      setLight(0);
      const walkBtn = button(0xffd23d, 0.1); walkBtn.g.rotation.x = Math.PI / 2; touchable(walkBtn.g, 'walk', 0.4, 0.3, 0.4); at(walkBtn.g, -1.25, 1.2, 0.46);
      root.add(pole, housing, walkBtn.g, ...lamps.map(x => x.l));
      let state = 0, timer = -1, done = false;
      const honk = cycle(['HONK! Red means stop!', 'BEEEP! Wait for green!', 'Whoa! Cars coming!']);
      return {
        root, spin,
        onTap(p) {
          if (p === 'walk') { walkBtn.press(g); if (timer < 0 && state === 0) { timer = 0; g.say('Wait for it...'); } return true; }
          if (p === 'box' || p === 'lid') {
            if (state === 2 && !done) { done = true; g.say('Green! Off you go.'); openAndWin(g, b); }
            else if (!done) { g.sfx('buzz'); g.nope(honk()); }
            return true;
          }
        },
        update(dt) {
          if (timer < 0 || state === 2) return;
          timer += dt;
          if (timer > 1.5 && state === 0) { state = 1; setLight(1); g.sfx('tap'); }
          if (timer > 3 && state === 1) { state = 2; setLight(2); g.sfx('ding'); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 37
  {
    id: 'wetpaint', name: 'Wet Paint', icon: '🖌️', sky: ['#1a3a4a', '#a8f0ff'],
    intro: "Somebody just painted this box. Oops.",
    hints: ["Touching wet paint makes a mess.", "Paint needs time to dry.", "Don't touch anything until the sign says DRY."],
    winText: "Dry and shiny! Nice patience.",
    test: [{ tap: 'box' }, { wait: 5800 }, { tap: 'lid' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.5, h: 1.3, d: 1.4, color: 0x3da0ff, lidColor: 0x2d90ef });
      const sg = display(0.9, 0.36, 'WET PAINT', { bg: '#ffffff', fg: '#e0302a' }); at(sg.mesh, 0, b.h * 0.55, b.d / 2 + 0.01); b.group.add(sg.mesh);
      const smudges: THREE.Object3D[] = [];
      let dry = 0, done = false;
      const drips = [0, 1, 2].map(i => { const d = sphere(0.04, 0x3da0ff); at(d, -0.5 + i * 0.5, b.h * 0.1, b.d / 2 + 0.03); b.group.add(d); return d; });
      return {
        root, spin,
        onTouch() { if (dry < 5) { dry = 0; sg.set('WET PAINT', '#ffffff', '#e0302a'); } },
        onTap(p) {
          if ((p === 'lid' || p === 'box') && dry >= 5 && !done) { done = true; openAndWin(g, b); return true; }
          if (p === 'lid' || p === 'box') {
            g.sfx('splash'); g.nope(cycle(['Eww! Blue fingers!', 'Smudge! Now it has to dry again.', 'Sticky!'])());
            const s = at(mesh(new THREE.CircleGeometry(0.08, 12), mat(0x1a5aa0)), (Math.random() - 0.5) * 1.2, b.h * (0.2 + Math.random() * 0.2), b.d / 2 + 0.012); b.group.add(s); smudges.push(s);
            return true;
          }
        },
        update(dt, t) {
          if (done || dry >= 5) return;
          dry += dt;
          drips.forEach((d, i) => { d.position.y = b.h * 0.1 - ((t * 0.2 + i * 0.1) % 0.1); });
          if (dry >= 5) { sg.set('DRY ✓', '#ffffff', '#2e8a5a'); g.sfx('ding'); drips.forEach(d => (d.visible = false)); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 38
  {
    id: 'alarm', name: 'Alarm Clock', icon: '⏰', sky: ['#2a1a4a', '#ffd8a8'],
    intro: "This box only opens at 7 o'clock sharp.",
    hints: ["What time is it now?", "The alarm will ring soon.", "Wait for it to ring, then tap SNOOZE on top."],
    winText: "Good morning! Five more minutes...",
    test: [{ tap: 'snooze' }, { wait: 4500 }, { tap: 'snooze' }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.6, h: 1.2, d: 1.2, color: 0xe0302a, lidColor: 0xc42a2a, inside: 0x2a1a1a });
      const clock = display(1.0, 0.4, '6:59', { bg: '#101418', fg: '#ff5d5d' }); at(clock.mesh, 0, b.h * 0.5, b.d / 2 + 0.01); b.group.add(clock.mesh);
      const snooze = block(0.7, 0.12, 0.35, 0xffd23d); touchable(snooze, 'snooze', 0.9, 0.3, 0.6); at(snooze, 0, 0.1, 0);
      const lbl = sign(['SNOOZE'], 0.6, 0.18, { bg: '#ffd23d', fg: '#241a3a' }); lbl.rotation.x = -Math.PI / 2; at(lbl, 0, 0.063, 0); snooze.add(lbl);
      b.lidPivot.add(snooze);
      const bells = [-1, 1].map(k => at(sphere(0.2, 0xd4d4dc), k * 0.6, b.h + 0.25, 0)); b.group.add(...bells);
      let tt = 0, ringing = false, done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'snooze') {
            if (ringing && !done) { done = true; ringing = false; g.sfx('click'); g.say('*yawn* Fine, I\'m up.'); clock.set('7:00'); openAndWin(g, b, 0.6, true); }
            else if (!done) g.nope("It's not 7 o'clock yet!");
            return true;
          }
          if (p === 'lid' || p === 'box') { g.nope(ringing ? 'RIIIING! Hit SNOOZE!' : 'Too early. Go back to sleep.'); return true; }
        },
        update(dt, t) {
          if (done) return;
          tt += dt;
          if (!ringing && tt > 3.5) { ringing = true; clock.set('7:00'); g.say('RIIIIING!'); }
          if (ringing) { spin.position.x = Math.sin(t * 60) * 0.03; if (Math.floor(t * 8) % 2 === 0 && Math.floor((t - dt) * 8) % 2 === 1) g.sfx('bell'); }
          else clock.set(Math.floor(tt * 2) % 2 ? '6:59' : '6 59');
        },
      };
    },
  },
  // ------------------------------------------------------------------ 39
  {
    id: 'plant', name: 'Plant', icon: '🌱', sky: ['#1f4a2a', '#d8ffb0'],
    intro: "A little seedling is growing on this box.",
    hints: ["Plants need water.", "Tap the watering can.", "After watering, wait. Plants take time to grow!"],
    winText: "It grew right through the lid!",
    test: [{ tap: 'can' }, { wait: 4500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.4, h: 1.1, d: 1.3, color: 0xa0683b, lidColor: 0x8a5a33 });
      const pot = at(cyl(0.22, 0.16, 0.3, 0xd06a3a), 0, 0.15, 0); b.lidPivot.add(pot);
      const stem = at(mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), mat(0x3ab04a)), 0, 0.3, 0); stem.scale.y = 0.15; stem.position.y = 0.3 + 0.075;
      const leaf = at(mesh(new THREE.SphereGeometry(0.12, 12, 8), mat(0x4ad05a)), 0, 0.45, 0); leaf.scale.set(1.4, 0.4, 0.8);
      const flower = at(sphere(0.14, 0xff5d8f), 0, 0.5, 0); flower.visible = false;
      b.lidPivot.add(stem, leaf, flower);
      const can = group(at(mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.36, 16), mat(0x3d9aff)), 0, 0.18, 0), at(mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.45, 8), mat(0x3d9aff)), 0.28, 0.3, 0));
      (can.children[1] as THREE.Mesh).rotation.z = -0.9;
      touchable(can, 'can', 0.8, 0.7, 0.6, 0.05, 0.25, 0); at(can, 1.2, 0, 0.7); root.add(shadows(can));
      let grow = -1, done = false;
      return {
        root, spin,
        onTap(p) {
          if (p === 'can' && grow < 0) {
            grow = 0; g.sfx('splash'); g.say('Glug glug. Now let it grow...');
            g.tween(0.6, t => { can.rotation.z = Math.sin(t * Math.PI) * 0.7; can.position.x = 1.2 - Math.sin(t * Math.PI) * 0.5; });
            return true;
          }
          if (p === 'can') { g.nope("It's had enough water. Patience!"); return true; }
          if (p === 'lid' || p === 'box') { g.nope(grow >= 0 ? 'Shh, it\'s growing.' : 'The seedling looks thirsty.'); return true; }
        },
        update(dt) {
          if (grow < 0 || done) return;
          grow += dt;
          const k = Math.min(1, grow / 3.5);
          stem.scale.y = 0.15 + k * 1.2; stem.position.y = 0.3 + stem.scale.y / 2;
          leaf.position.y = 0.3 + stem.scale.y * 0.7; flower.position.y = 0.3 + stem.scale.y; flower.visible = k > 0.5;
          if (k >= 1) { done = true; g.sfx('boing'); g.tween(0.7, t => { b.lidPivot.position.y = b.h + t * 0.8; b.lidPivot.rotation.z = t * 0.4; }, () => winTop(g, b)); }
        },
      };
    },
  },
  // ------------------------------------------------------------------ 40
  {
    id: 'countdown', name: 'Countdown', icon: '🚀', sky: ['#0a0a2a', '#4a3a9a'],
    intro: "Patience finale: this box is a rocket! Ready for launch?",
    hints: ["Press LAUNCH to start the countdown.", "Pressing it again starts over.", "Press LAUNCH once, then wait for zero!"],
    winText: "3... 2... 1... LIFTOFF!",
    test: [{ tap: 'launch' }, { wait: 7500 }],
    build(g) {
      const { b, root, spin } = boxOn({ w: 1.2, h: 1.7, d: 1.2, color: 0xe8e8f0, lidColor: 0xe0302a, inside: 0x1a1a2a });
      const nose = at(mesh(new THREE.ConeGeometry(0.6, 0.7, 4), mat(0xe0302a)), 0, 0.42, 0); nose.rotation.y = Math.PI / 4;
      b.lidPivot.add(shadows(nose));
      const win = at(mesh(new THREE.CircleGeometry(0.22, 24), mat(0x7de2ff)), 0, b.h * 0.72, b.d / 2 + 0.01);
      const disp = display(0.7, 0.3, 'READY'); at(disp.mesh, 0, b.h * 0.42, b.d / 2 + 0.01);
      const lb = frontButton(0x2ed47a, 0.13); touchable(lb.g, 'launch', 0.45, 0.4, 0.45); at(lb.g, 0, b.h * 0.15, b.d / 2);
      const fins = [-1, 1].map(k => { const f = at(block(0.1, 0.5, 0.6, 0xe0302a), k * 0.65, 0.25, 0); return f; });
      b.group.add(win, disp.mesh, lb.g, ...fins);
      const flame = at(mesh(new THREE.ConeGeometry(0.3, 0.8, 16), new THREE.MeshBasicMaterial({ color: 0xffb13d })), 0, -0.3, 0); flame.rotation.x = Math.PI; flame.visible = false; b.group.add(flame);
      let cd = -1, done = false, lastN = 11;
      return {
        root, spin,
        onTap(p) {
          if (p === 'launch' && !done) {
            lb.press(g);
            if (cd >= 0) { g.nope('Abort! Starting over...'); }
            cd = 0; lastN = 11; return true;
          }
          if (p === 'lid' || p === 'box') { g.nope(cd >= 0 ? 'Hands off the rocket!' : 'Press LAUNCH!'); return true; }
        },
        update(dt, t) {
          if (cd < 0 || done) return;
          cd += dt;
          const n = Math.max(0, 10 - Math.floor(cd / 0.6));
          if (n !== lastN) { lastN = n; disp.set(String(n)); g.sfx('tap'); if (n <= 3 && n > 0) g.say(`${n}...`); }
          if (n === 0) {
            done = true; flame.visible = true; g.sfx('whoosh'); g.say('LIFTOFF!');
            const y0 = spin.position.y;
            g.tween(1.0, k => { spin.position.y = y0 + k * k * 0.6; spin.position.x = Math.sin(t * 50 + k * 80) * 0.02; flame.scale.y = 1 + Math.sin(k * 60) * 0.2; }, () => {
              g.sfx('open'); const ly = b.lidPivot.position.y;
              g.tween(0.6, k => { b.lidPivot.position.y = ly + easeOutBack(k) * 1.2; b.lidPivot.rotation.z = k * 2; }, () => winTop(g, b));
            });
          }
        },
      };
    },
  },
];

