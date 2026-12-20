// THE REGISTRIES: every kind of person, monster and escape the game knows. This module imports
// nothing. Each kind's own file adds itself here when it loads (PEOPLE.sci = scientist), and the
// index.js beside those files imports them all, so to add a kind you write its file and add one
// import line to that index.js. See party/people/index.js, monsters/index.js and escapes/index.js.
export const PEOPLE = {};      // by id: the kinds of people there are to find
export const MONSTERS = {};    // by id: the kinds of monster
export const ESCAPES = {};     // by id: the ways out of a level
