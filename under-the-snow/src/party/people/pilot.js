import { PEOPLE } from '../../registry.js';
export const PILOT_SPEED = 1.1;      // how much faster everyone walks with the pilot...
export const PILOT_EDGE = 1.06;      // ...and how much of that the leviathan matches (so the pilot is still a small gain)

export const pilot = {
  id: 'pilot', name: 'Pilot', the: 'the pilot', letter: 'P', color: '#2f7fd6',
  joinText: 'everyone walks 10% faster',
  speed: PILOT_SPEED, monsterEdge: PILOT_EDGE,
  // at camp: what a saved pilot gives every later mission
  benefit: { text: 'The snowmobile turns 5% sharper', apply(run) { run.steer *= 1.05; } }
};
PEOPLE.pilot = pilot;
