// The driver: keeps everyone steady on their feet, and digs out and starts the buried truck.
import { G } from '../../core/state.js';
import { PEOPLE } from '../../registry.js';

export const DRIVER_BRACE = 0.75;    // a grab costs this share of its usual health while you're on the move with the driver along

export const driver = {
  id: 'driver', name: 'Driver', the: 'the driver', letter: 'D', color: '#9a5b1e',
  joinText: 'a grab hurts less while you keep moving',
  onGrabModifier(hurt) { return G.player.moving ? Math.round(hurt * DRIVER_BRACE) : hurt; },
  // once one is safe at the base, for good. run: the numbers a mission starts with.
  benefit: {
    text: "The way out's loud job goes 10% quicker",
    apply(run, count) { run.jobSpeed = (run.jobSpeed || 1) * (1 + 0.1 * Math.min(count, 2)); }
  }
};
PEOPLE.driver = driver;
