import { PEOPLE } from '../../registry.js';
export const scientist = {
  id: 'sci', name: 'Scientist', the: 'the scientist', letter: 'S', color: '#8e5bd0',
  joinText: 'you can now see how far your noise carries, and when the leviathan has heard you',
  // his instruments: the ring on the snow that shows how far your noise carries, and whether a monster's marker shows its mood
  shows: { noiseRing: true, monsterMood: true },
  // at camp: what a saved scientist gives every later mission
  benefit: { text: 'You see how far your noise carries from the start of every mission', apply(run) { run.shows.noiseRing = true; } }
};
PEOPLE.sci = scientist;
