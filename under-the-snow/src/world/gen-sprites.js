// TEST ONLY (branch claude/saga-sprite-test): generated cut-outs for a hut, a tree, a rock and the
// helicopter, switched with window.__gen (or ?gensprites). Not shipped.
import hut from '../art/test/hut.webp';
import tree from '../art/test/tree.webp';
import rock from '../art/test/rock.webp';
import heli from '../art/test/heli.webp';
const load = u => { const i = new Image(); i.src = u; return i; };
export const GEN = { hut: load(hut), tree: load(tree), rock: load(rock), heli: load(heli) };
if (typeof window !== 'undefined' && window.__gen === undefined) window.__gen = /gensprites/.test(location.search);
export const genOn = k => typeof window !== 'undefined' && window.__gen && GEN[k].complete && GEN[k].naturalWidth > 0;
