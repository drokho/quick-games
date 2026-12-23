import { PEOPLE } from '../../registry.js';
export const scientist = {
  id: 'sci', name: 'Scientist', the: 'the scientist', letter: 'S', color: '#8e5bd0',
  joinText: 'you can now see how close you can get to a leviathan: the ring round the leviathan is where it would hear you, and its marker shows when it has',
  // the instruments: a ring on the snow round each leviathan at the distance it would hear you from (party/waves.js), and a monster's marker shows its mood.
  // (Everyone sees how far their own noise carries now: the ripples. That used to be this skill.)
  shows: { hearRing: true, monsterMood: true },
  // at camp: what a saved scientist gives every later mission
  benefit: { text: 'You see how close you can get to a leviathan from the start of every mission', apply(run) { run.shows.hearRing = true; } }
};
PEOPLE.sci = scientist;
