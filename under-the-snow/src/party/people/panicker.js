// The panicker: someone to rescue who can't keep their head. When a monster that's after you
// gets close they bolt a little way and scream. The scream is loud: for a moment you can't go
// quiet, and anything else that hunts by sound hears it from a long way off. Then they come back.
// They don't do it inside a building.
import { noiseHit, tone } from '../../core/audio.js';
import { F, G } from '../../core/state.js';
import { clamp, dist } from '../../core/util.js';
import { Y, ctx } from '../../core/view.js';
import { drawFigure } from '../train.js';
import { PEOPLE } from '../../registry.js';
import { MAP_H, MAP_W } from '../../world/map.js';

export const PANIC_R = 140;          // a monster that's after you this close to them sets them off...
export const PANIC_TIME = 2.4;       // ...for this many seconds: they run off to one side...
export const PANIC_RUN = 80;         // ...this far...
export const PANIC_HEAR = 360;       // ...screaming: you're heard this much farther off than a walk...
export const PANIC_LOUD = 1.5;       // ...for this many seconds
export const PANIC_EVERY = 9;        // and then they hold together for at least this long

export const panicker = {
  id: 'panicker', name: 'Panicker', the: 'the panicker', letter: 'K', color: '#e2552f', kind: 'rescue',
  harder: 'screams when a monster gets close, and everything hears it',
  joinText: 'loses their head. When it gets close they bolt and scream, and everything hears that. Keep it away from them',
  onMonsterNear(f, m, dp, kind) {
    if (f.panic || (f.calmT || 0) > G.t || G.inside || f.atJob || !kind.isAttacking(m) || dist(m, f) > PANIC_R) return;
    // off to one side, away from it
    const a = Math.atan2(f.y - m.y, f.x - m.x) + (Math.random() < 0.5 ? 0.9 : -0.9);
    f.panic = { t: 0, x: f.x, y: f.y, tx: clamp(f.x + Math.cos(a) * PANIC_RUN, 30, MAP_W - 30), ty: clamp(f.y + Math.sin(a) * PANIC_RUN, 60, MAP_H - 30) };
    G.pops.push({ x: f.x, y: f.y - 24, t: G.t, text: 'AAAH!' });
    tone(880, 1500, 0.3, 0.5, 'sawtooth'); tone(1320, 1900, 0.14, 0.45, 'square', 0.05); noiseHit(2600, 2, 0.16, 0.4);
    G.shake = Math.max(G.shake, 3);
  },
  onUpdate(f, dt) {
    const q = f.panic;
    if (!q) return;
    q.t += dt;
    // they run to the spot and stay there shaking (the train would walk them back; this holds them)
    const k = clamp(q.t / 0.55, 0, 1);
    f.x = q.x + (q.tx - q.x) * k; f.y = q.y + (q.ty - q.y) * k; f.moving = k < 1; f.fx = Math.sign(q.tx - q.x) || 1;
    if (F.playing && q.t < PANIC_LOUD && !G.inside) { G.loud = 1; G.noiseBoost = Math.max(G.noiseBoost || 0, PANIC_HEAR); }
    if (q.t > PANIC_TIME) { f.panic = null; f.calmT = G.t + PANIC_EVERY; }
  },
  // an orange anorak; arms up and shaking while they panic
  look(x, y, fx, step, sc) {
    const f = G.party.find(q => q.role.id === 'panicker'), on = f && f.panic;
    drawFigure(x + (on ? Math.sin(G.t * 40) * 1.2 : 0), y, fx, step, '#e2552f', '#3b4a5c', sc, 0);
    if (on) {
      const gy = Y(y);
      ctx.strokeStyle = '#e2552f'; ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - 6, gy - 18); ctx.lineTo(x - 11, gy - 30 + Math.sin(G.t * 30) * 2); ctx.moveTo(x + 6, gy - 18); ctx.lineTo(x + 11, gy - 30 - Math.sin(G.t * 30) * 2); ctx.stroke();
    }
  }
};
PEOPLE.panicker = panicker;
