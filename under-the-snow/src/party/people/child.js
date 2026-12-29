// The child: someone to rescue, not a helper. Small legs: the whole line slows down for them,
// unless a grown-up who knows what they're doing is right in front of them to hold their hand
// (you, at the head of the line, or a 'useful' person; not another rescue). So where they are in
// the line matters.
import { G } from '../../core/state.js';
import { Y, ctx } from '../../core/view.js';
import { drawRole } from '../figure.js';
import { PEOPLE } from '../../registry.js';

export const CHILD_SLOW = 0.72;      // everyone's walking speed while the child has no hand to hold

// is whoever walks directly ahead of them a grown-up helper (or you)?
export function childHeld() {
  const line = G.party.filter(f => !f.atJob && !f.gone);
  const i = line.findIndex(f => f.role.id === 'child');
  if (i < 0) return true;
  if (i === 0) return true;                                 // right behind you
  const ahead = line[i - 1], entry = (G.level.people || []).find(q => q.type === ahead.role.id);
  return ((entry && entry.kind) || ahead.role.kind || 'useful') === 'useful';
}

export const child = {
  id: 'child', name: 'Child', the: 'the child', letter: 'C', color: '#f0b429', kind: 'rescue',
  harder: 'slows everyone down unless they walk right behind you or one of your helpers', harderRide: null,      // (on the snowmobile he weighs next to nothing)
  joinText: 'small legs. Everyone slows down for them unless they are right behind you or one of your helpers, holding a hand',
  get speed() { return childHeld() ? 1 : CHILD_SLOW; },
  // a child's size and shape, in a bright yellow coat and a bobble hat
  look(x, y, fx, step, sc) {
    drawRole(child, x, y, fx, step, sc);
    if (G.mode === 'play' && !childHeld()) {
      // falling behind: three dots over their head
      ctx.fillStyle = '#16202c';
      for (let i = 0; i < 3; i++) { ctx.globalAlpha = 0.35 + 0.65 * (Math.floor(G.t * 3) % 3 === i ? 1 : 0); ctx.beginPath(); ctx.arc(x - 6 + i * 6, Y(y) - 34, 1.8, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  }
};
PEOPLE.child = child;
