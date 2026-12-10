/** Gus's gear. One use each, side jobs and the finale only (never story/leaderboard jobs). */
export type GearId = 'smoke' | 'noise' | 'pick' | 'shoes';

export interface GearDef {
  id: GearId;
  name: string;
  price: number; // in-game cash
  blurb: string;
}

export const GEAR: GearDef[] = [
  { id: 'smoke', name: 'Smoke Bomb', price: 120, blurb: 'Guards within a step of where it lands can\'t see for 3 turns.' },
  { id: 'noise', name: 'Noisemaker', price: 80, blurb: 'Throw it up to 3 tiles. The nearest guard walks over to check.' },
  { id: 'pick', name: 'Lockpick', price: 150, blurb: 'Opens one door with nobody on its plate.' },
  { id: 'shoes', name: 'Soft Shoes', price: 200, blurb: 'For one job, guards see one tile less.' },
];

export const MAX_GEAR_PER_JOB = 3;
export const gearById = (id: GearId) => GEAR.find((g) => g.id === id)!;
