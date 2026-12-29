// THE CLEAN LOOK (the owner, 29 Dec 2026: "get rid of all the visual indicator circles and waves for sound and the monsters, and
// clean things up"). Nothing is drawn round a monster or round you to say who hears whom. The snow says where one is coming up
// (monsters/heave.js), the red ! at the edge says one is after you (monsters/alert.js), and the bar on Get off says how fast you
// are going (core/gauge.js). Circles that mark a PLACE or a timer stay: the landing spot, the repair's ring, a cocoon, a dig.
// The look before it is kept only for comparing, in the test build and the dev server: ?look=old, or __look('old') while playing.
// In the RUN and F12 builds there is no switch: clean() is always true there.
const CAN = import.meta.env.MODE === 'demo' || import.meta.env.DEV;
let old = CAN && typeof location !== 'undefined' && /[?&]look=old\b/.test(location.search);
export const clean = () => !CAN || !old;
if (CAN && typeof window !== 'undefined') window.__look = v => { if (v) old = v === 'old'; return old ? 'old' : 'new'; };
