import { PEOPLE } from '../../registry.js';
export const scientist = {
  id: 'sci', name: 'Scientist', the: 'the scientist', letter: 'S', color: '#8e5bd0',
  joinText: 'hears the leviathans coming, so the red ! at the edge of the screen shows up sooner',
  // Hears them coming (the owner, 29 Dec 2026, in place of the rings): the arrow of one that is about to be after you shows about a
  // second before it would (monsters/alert.js 'soon'). It keeps the name `hearRing`, which half-finished missions have saved.
  // (In the old look it is still the ring round each leviathan at the distance it would hear you from, party/waves.js.)
  shows: { hearRing: true, monsterMood: true },
  // at camp: what a saved scientist gives every later mission
  benefit: { text: '{name} hears them coming: the red ! shows up sooner', apply(run) { run.shows.hearRing = true; } }
};
PEOPLE.sci = scientist;
