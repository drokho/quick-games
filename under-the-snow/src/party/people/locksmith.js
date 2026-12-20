// The locksmith: finds something extra in every chest you open, and forces the garage door.
import { buzz } from '../../run.js';
import { sfx } from '../../core/audio.js';
import { hud } from '../../core/hud.js';
import { G } from '../../core/state.js';
import { PEOPLE } from '../../registry.js';

export const LOCK_CARRY = 4;         // the extra is a noisemaker or a boost, whichever you have fewer of, up to this many

const opened = () => G.huts.reduce((n, h) => n + (h.chest && h.open ? 1 : 0), 0);

export const locksmith = {
  id: 'lock', name: 'Locksmith', the: 'the locksmith', letter: 'L', color: '#5f8f1f',
  joinText: 'finds something extra in every chest you open',
  onJoin(f) { f.chests = opened(); },
  onUpdate(f) {
    const n = opened();
    if (f.chests === undefined) f.chests = n;
    if (n <= f.chests) return;
    f.chests = n;
    // the false bottom: one more of whichever you're shorter of
    const lure = G.lures <= G.boosts;
    if (lure ? G.lures >= LOCK_CARRY : G.boosts >= LOCK_CARRY) return;
    if (lure) G.lures++; else G.boosts++;
    G.pops.push({ x: f.x, y: f.y - 26, t: G.t, text: lure ? '+1 NOISEMAKER' : '+1 BOOST', gold: true, long: true });
    sfx.pickup(); buzz('light'); hud();
  },
  benefit: {
    text: 'One more noisemaker at the start of every mission',
    apply(run, count) { run.startLures = (run.startLures || 0) + Math.min(count, 2); }
  }
};
PEOPLE.lock = locksmith;
