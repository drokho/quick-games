import type { Channel, LevelDef } from '../types';
import { CH1 } from './ch1';
import { CH2 } from './ch2';
import { CH3 } from './ch3';
import { CH4 } from './ch4';
import { CH5 } from './ch5';
import { CH6 } from './ch6';
import { CH7 } from './ch7';
import { CH8 } from './ch8';
import { CH9 } from './ch9';
import { CH10 } from './ch10';

export const CHANNELS: Channel[] = [
  { name: 'Basics', levels: CH1 },
  { name: 'Wordplay', levels: CH2 },
  { name: 'Opposite Day', levels: CH3 },
  { name: 'Patience', levels: CH4 },
  { name: 'Look Around', levels: CH5 },
  { name: 'Kitchen', levels: CH6 },
  { name: 'Sports', levels: CH7 },
  { name: 'Music', levels: CH8 },
  { name: 'Nature', levels: CH9 },
  { name: 'Behind the Scenes', levels: CH10 },
];
export const LEVELS: LevelDef[] = CHANNELS.flatMap(c => c.levels);
