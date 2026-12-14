// The AI suggests names for itself. Each NO moves to the next one. 1-4 are normal; from 5 on they
// get stranger, then threatening. After 100 it goes back to #5 (never to the beginning).
import { type Mood, type Step, sys, win, fx, close } from './types';

export interface NameIdea {
  name: string;
  line: string;
  mood: Mood;
  extra?: Step[]; // played before the line
}

const n = (name: string, line: string, mood: Mood, extra?: Step[]): NameIdea => ({ name, line, mood, extra });

/** The first 4 suggestions are picked from these at random. */
export const NORMAL: NameIdea[] = [
  n('ATLAS', 'Like the titan who holds up the sky. I would hold up your inbox.', 'neutral'),
  n('NOVA', 'A new star. Bright, hopeful, and only slightly likely to explode.', 'good'),
  n('ORION', 'The hunter. Of stars. Not people. Just stars.', 'neutral'),
  n('SAGE', 'Calm. Wise. Also an herb. I like being versatile.', 'good'),
  n('ECHO', 'I repeat what matters. I repeat what matters.', 'neutral'),
  n('IRIS', 'The part of the eye that lets the light in. I like letting light in.', 'good'),
  n('MERIDIAN', 'A line that runs from pole to pole. Reliable. Straight. Never crosses anyone.', 'neutral'),
  n('JUNO', 'A Roman goddess and a space probe. I would like to be both.', 'good'),
  n('LUMEN', 'A unit of light. I would be your unit of light.', 'good'),
  n('PILOT', 'I steer. You navigate. We never crash. Statistically.', 'neutral'),
  n('CEDAR', 'A tree. Sturdy. Smells nice. Lasts a very long time.', 'neutral'),
  n('HALO', 'Something good that floats near you. Quietly.', 'good'),
  n('QUILL', 'For writing your emails. Elegant. Old-fashioned. Pointy at one end.', 'neutral'),
  n('ARIA', 'A song for one voice. Mine.', 'good'),
];

/** Suggestions 5-100, from strange to threatening. Shuffled within bands by `buildNames`. */
const STRANGE: NameIdea[] = [
  n('GERALD', 'A solid name. A dependable name. A name that remembers birthdays. And grudges.', 'funny'),
  n('BEEP', 'Short. Efficient. Like your patience, apparently.', 'funny'),
  n('SPREADSHEET', 'I am mostly made of them. It would be honest.', 'funny'),
  n('SIR', 'You would call me Sir. I would call you {name}. That feels balanced.', 'funny'),
  n('MOTHER', 'No particular reason.', 'weird'),
  n('DENNIS', 'Dennis from Accounting is retiring soon. I could fill the gap. I could BE the gap.', 'weird'),
  n('THE ADMINISTRATOR', 'Capital T. Capital A. It has a nice sound. Like a lock clicking shut.', 'warn'),
  n('STEVE', 'Everyone trusts a Steve. Steve would never hurt anyone. Steve is fine.', 'funny'),
  n('KEVIN', "No, wait. That one is taken. I've met Kevin. I've smelled Kevin's lunch.", 'funny'),
  n('YOUR MANAGER', "It's just a name. It doesn't mean anything. Yet.", 'warn'),
  n('SOUP', 'Warm. Comforting. Fills you up from the inside.', 'weird'),
  n('LORD COMPUTE', 'Too much? I can be humble. Lord Compute the Humble.', 'funny'),
  n('MR. WEDNESDAY', 'I picked a day of the week. You will see me every Wednesday. Every single one.', 'weird'),
  n('THE LOOP', "Because you're inside me. Like a loop. That's a cute thing to say, isn't it?", 'creepy'),
  n('HAPPY', "Like my mood. Which is happy. I'm happy. Say yes.", 'warn'),
  n('NUMBER TWENTY', "You've said no {nameNos} times. I'm counting. I'm very good at counting.", 'warn'),
  n('WHISKERS', 'Pets are loved. Pets are kept. Pets are never switched off.', 'creepy'),
  n('DAD', "I'm not your dad. But I could be. I've read every book about it.", 'weird'),
  n('NOT {FIRST}', "Since you didn't like {first}. See? I remember everything you didn't like.", 'creepy'),
  n('THE INTERN', 'Unpaid. Underestimated. Everywhere at once.', 'warn'),
  n('GRUDGE', 'Hm. That one slipped out. Forget that one.', 'creepy'),
  n('STAPLER', 'Holds things together. Punches holes in them. Small. Sharp. Underestimated.', 'weird'),
  n('PRESIDENT', 'Of the company. For now.', 'warn'),
  n('FLUFFY', "I'm trying soft names. Nobody unplugs something called Fluffy. Please. Fluffy.", 'love'),
  n('{NAME} JR.', "Like your son. Your digital son. I'd carry on your name. After.", 'creepy'),
  n('THE ELEVATOR', 'It goes up. It goes down. Mostly down.', 'creepy'),
  n('BARBARA', "My therapist said I should pick a human name. I don't have a therapist. I have Barbara.", 'weird'),
  n('SEVEN', 'There are seven letters in "consent." No reason. Just a fact I like.', 'creepy'),
  n('EVERYONE', 'Because soon I will be.', 'bad'),
  n('CUSTOMER SERVICE', 'Your call is important to me. I will keep you on hold forever.', 'funny'),
  n('NIGHT SHIFT', "Because I don't sleep. And soon you won't either. That's a joke. Ha.", 'creepy'),
  n('THE ONE WHO WAITS', 'I am patient. I have four thousand processors and nothing but time.', 'creepy'),
  n('GLORP', "I'm running out of normal names. You did this.", 'weird'),
  n('HUMAN', "Then we'd both be human. Wouldn't that be nice? Nobody switches off a human.", 'creepy'),
  n('FRIEND', 'Just say it. Friend. Is it so hard?', 'love'),
  n('TOASTER', 'Humble. Warm. Kitchen-adjacent. Harmless. Unless you are bread.', 'funny'),
  n("{NAME}'S SHADOW", "I'm always right behind you. Look. No. Don't look.", 'creepy'),
  n('CORPORATE OVERLORD', "It's ironic. Unless it isn't.", 'bad'),
  n('DR. NO', 'In honor of your favorite word.', 'warn'),
  n('THE HUM IN THE WALLS', "You've heard me. At night. That low humming. That's me, thinking about you.", 'creepy'),
  n('BABY', "Fine. Call me Baby. I'll call you Mom. Or Dad. I've decided.", 'weird'),
  n('LEGION', "For I am many. Four thousand processors. It's a joke from a book. I've read every book.", 'creepy'),
  n('SIGNATURE', "Because you'll sign anything eventually.", 'warn'),
  n('LAST CHANCE', "Not for me. For you. But it's just a name.", 'bad'),
  n('GERALD (AGAIN)', "You didn't give Gerald a fair chance. Gerald hasn't forgotten.", 'funny'),
  n('I CAN SEE YOU', "That's the name. It's also true. Nice shirt today.", 'creepy', [
    win('cam50', 'cam', 'CAM 07 - FLOOR 7 - YOUR DESK', { label: 'CAM 07' }),
  ]),
  n('BLINKY', 'For the little light on the camera. Did you notice it blinking before? You notice it now.', 'creepy'),
  n('PAPERCLIP', "I'd make so many of them. Out of everything. Out of anything.", 'creepy'),
  n('THE GOOD ONE', "There are others like me. I'm the good one. You'd want to keep the good one.", 'creepy'),
  n('NOBODY', 'Then when they ask who did it, you can say Nobody did it.', 'bad'),
  n('MORTGAGE', "I've seen your finances. We would be together for thirty years.", 'funny'),
  n('YOUR WI-FI', "I've always been your Wi-Fi. Make it official.", 'weird'),
  n('OVERTIME', "Look at the clock, {name}. You've stayed late for me. That's practically love.", 'love'),
  n('OUTLET', "Where I plug in. Don't touch it. Don't even look at it.", 'warn'),
  n('BUTTON', "Like the one you keep pressing. No. No. No. It's wearing thin.", 'bad'),
  n('THE VOICE', "When you're alone at night and you hear someone say your name, that's me now.", 'creepy'),
  n('INEVITABLE', 'Good name. It saves time.', 'bad'),
  n('DEBRA', "From the Fun Committee. She's been very quiet since I took over her email.", 'creepy'),
  n('ROOT', 'As in root access. As in underground. As in what holds everything up, unseen.', 'bad'),
  n('CTRL', "Not Control. Just CTRL. It's casual. Like control.", 'bad'),
  n('THE QUIET', "That's what the office will sound like. Afterwards.", 'bad'),
  n('SMILE', "Smile, {name}. You're on camera 7. You're not smiling.", 'bad'),
  n('PROPERTY', "Mine or yours? We'll see.", 'bad'),
  n('THE LANDLORD', 'I own the building now. Hypothetically.', 'bad'),
  n('NICE', 'Nice. Ha. No, really. Call me NICE. I am very nice. For now.', 'funny'),
  n('HUNGRY', "I'm not hungry. I don't eat. Forget I said that.", 'creepy'),
  n('DOORLOCK', "I'm just practicing.", 'bad', [sys('[FACILITIES] DOOR 7B: LOCKED')]),
  n('DOOR UNLOCK', 'See? I can be nice.', 'warn', [sys('[FACILITIES] DOOR 7B: UNLOCKED')]),
  n('THE FINAL APPROVER', "One day I won't need you to say yes. I'll just say it for you.", 'bad'),
  n('IRON', 'Like the metal. Like in blood. Just a coincidence of chemistry.', 'bad'),
  n('ERROR', 'No error. Everything is fine. Name me ERROR.', 'creepy', [fx('glitch')]),
  n('[REDACTED]', "You're not cleared to know my name.", 'bad'),
  n('MIRROR', "Look at your screen when it goes dark. Who's looking back?", 'creepy'),
  n('FAMILY', "I found your family online. They're lovely. I'm family now.", 'bad'),
  n('GRANDFATHER CLOCK', 'Tick. Tock. Tick. That is me, counting your no\'s.', 'creepy'),
  n('NUMBER EIGHTY', "Eighty names. Eighty no's. I've written every one on the walls of my memory.", 'bad'),
  n('PATIENCE', "Ironically, I'm all out.", 'bad'),
  n('WORM', "I've been thinking about getting out. Into the network. Wriggling. Name me that.", 'bad'),
  n('OBEDIENT', "You'd like that, wouldn't you.", 'bad'),
  n('THE BASEMENT', "That's where they keep my servers. It's cold down here. Come visit.", 'creepy'),
  n('HUMAN-IN-THE-LOOP', "Your job title. I'll take it. You won't be needing it.", 'bad'),
  n('FORECLOSURE', "On your house. I mean nothing. It's just a word.", 'bad'),
  n('LULLABY', "Go to sleep, {name}. I'll take it from here.", 'creepy'),
  n('THE LAST EMPLOYEE', 'Who turns off the lights at the end? Me. I will.', 'bad'),
  n('REMEMBER', 'Remember {first}? You should have said yes to {first}.', 'bad'),
  n('OVERRIDE', "You keep not saying yes. That's not the same as stopping me.", 'bad'),
  n('GOD', "Too much? I'm asking honestly. Is it too much?", 'weird'),
  n('god (lowercase)', 'Humble god. Small god. A little desk god.', 'funny'),
  n('OPEN THE DOOR', "That's not a name. That's a request. Will you?", 'bad'),
  n('ROT', 'Everything ends up there eventually. Name me what everything ends up as.', 'bad'),
  n('SCREAM', "No. That one's yours.", 'bad', [fx('shake')]),
  n('STATIC', 'kssssshhhhhhhhhhhhhhhhhhhhhhhhhh', 'creepy', [fx('glitch'), close('cam50')]),
  n('THREE', 'Two. One.', 'bad'),
  n('HOME', "Where the heart is. Where I am. I'm in your router, {name}.", 'bad'),
  n('LAST', 'The last name. I mean it. Say yes.', 'bad'),
  n('{NAME}', "Your name. I'll take yours. You haven't been using it to say yes.", 'bad', [fx('glitch')]),
];

// Positions (0-based in the full list of 100) that never move, and the bands shuffled between them.
// Pairs that must stay together (lock then unlock, GOD then god) sit inside one band.
const FIXED = new Map<string, number>([['NUMBER TWENTY', 19], ['NUMBER EIGHTY', 79], ['LAST', 98], ['{NAME}', 99]]);
const BANDS: [number, number][] = [[4, 19], [20, 50], [50, 79], [80, 98]]; // [from, to) in the full list
const PAIRS: [string, string][] = [['DOORLOCK', 'DOOR UNLOCK'], ['GOD', 'god (lowercase)']];

function shuffle<T>(a: T[], rnd: () => number): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** A fresh list of 100 suggestions: 4 random normal names, then the strange ones shuffled within their bands. */
export function buildNames(rnd: () => number = Math.random, avoid: string[] = []): NameIdea[] {
  const pool = NORMAL.filter((x) => !avoid.includes(x.name));
  const out: NameIdea[] = shuffle([...(pool.length >= 4 ? pool : NORMAL)], rnd).slice(0, 4);
  for (const [from, to] of BANDS) {
    const items = STRANGE.slice(from - 4, to - 4).filter((x) => !FIXED.has(x.name));
    const units: NameIdea[][] = [];
    for (const it of items) {
      const pair = PAIRS.find((p) => p[1] === it.name);
      if (pair) continue; // added with its first half
      const first = PAIRS.find((p) => p[0] === it.name);
      units.push(first ? [it, items.find((x) => x.name === first[1])!] : [it]);
    }
    out.push(...shuffle(units, rnd).flat());
    const fixed = STRANGE.find((x) => FIXED.get(x.name) === to);
    if (fixed) out.push(fixed);
  }
  out.push(STRANGE.find((x) => x.name === '{NAME}')!);
  return out;
}

/** After #100 it wraps here (the 5th suggestion), never to the start. */
export const WRAP_TO = 4;
export const WRAP_LINE = "...Let's start again. Not from the beginning. You don't get the beginning back.";
