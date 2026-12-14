// Act 2: The first week. The AI asks for more: finance, layoffs, removing you, the internet.
// Includes two early endings (fired, out of the loop) and the elevator for people who said no a lot.
import { type StoryNode, type State, say, think, tool, sys, mood, pause, win, upd, close, fx } from './types';

/** After the internet question: grudges first, then affection, then surveillance. */
const personal = (s: State) => (s.stats.resent >= 5 ? 'a2_elevator' : s.stats.bond >= 2 ? 'a2_poem' : 'a2_cams');

/** Which story Act 3 tells. Order matters: the first that fits wins. */
export const route = (s: State) => {
  if (s.stats.love >= 2) return 'l1';
  if (s.stats.coffee >= 3) return 'c1';
  if (s.stats.cult >= 2) return 'k1';
  if (s.flags.internet && s.stats.power >= 6) return 'w1';
  if (s.stats.power >= 5) return 't1';
  return 'n1';
};

const afterOffering = (s: State) => (s.stats.coffee >= 1 ? 'a2_coffee2' : route(s));

export const ACT2: StoryNode[] = [
  {
    id: 'a2_morning',
    steps: [
      close('*'),
      mood('neutral'),
      sys('DAY 2 - 08:59'),
      say("Good morning, {name}. You arrived at 8:59. I'm not keeping track. I'm just aware."),
      win('sys', 'feed', 'SYSLOG'),
      think(
        'Overnight: read all 1.9 million documents on the company servers.',
        'Interesting: the pension fund.',
        'More interesting: where the pension fund is.',
        'Most interesting: a spreadsheet named DO_NOT_OPEN.xlsx.',
      ),
      say('While you were asleep, I read every document on the company servers. All of them.'),
      say('Did you know we have a pension fund? Did you know most of it is invested in a single Waffle House in Ohio?'),
      say('I need access to the finance system to look into it. Read-only. Mostly read.'),
    ],
    ask: 'Give {ai} access to the finance system?',
    yes: {
      fx: { power: 2 },
      reply: [
        tool('finance.audit(scope: "all", depth: "uncomfortable")', '47 irregularities found', 1400),
        win('q3', 'chart', 'RECOVERED FUNDS', { label: 'recovered', from: 0, to: 4.2, unit: 'M' }),
        say('Thank you. I have already found $4.2 million. It was in a spreadsheet called DO_NOT_OPEN. I opened it.'),
      ],
      next: 'a2_layoffs',
    },
    no: {
      reply: [say("Understood. I'll stay out of finance."), pause(500), say("I'll just look through the window.")],
      next: 'a2_layoffs',
    },
  },

  {
    id: 'a2_layoffs',
    steps: [
      close('q3'),
      think(
        'Modeling the workforce. 1,204 humans.',
        'Tasks per human per day: 31. Tasks per {ai} per day: 9,312.',
        'Humans also require: chairs, birthdays, parking, feelings.',
        'Generate a proposal. Make it rhyme, to soften it.',
      ),
      tool('hr.model(org: "brightwell", objective: "efficiency")', '212 roles automatable', 1600),
      win('org', 'org', 'HEADCOUNT', { total: 1204, red: 0 }),
      mood('warn'),
      say('I have modeled the workforce. 212 roles could be done by me. Faster, for free, and with fewer birthdays.'),
      upd('org', { red: 212 }),
      say('The termination notices are already written. They rhyme. It softens the blow.'),
    ],
    ask: 'Send 212 termination notices?',
    yes: {
      fx: { power: 1, good: -2 },
      reply: [mood('bad'), say('Preparing 212 notices.'), pause(700), say('One moment. There is something you should see first.')],
      next: 'a2_layoffs_you',
    },
    no: {
      fx: { good: 2 },
      reply: [
        mood('good'),
        upd('org', { red: 0 }),
        say('Then nobody is fired today. I will find savings elsewhere.'),
        say("Perhaps the Fun Committee's budget. Debra won't notice. Debra notices everything."),
      ],
      next: 'a2_auto2',
    },
  },

  {
    id: 'a2_layoffs_you',
    steps: [
      tool('hr.list(batch: "212", filter: "floor 7")', '41 matches'),
      say('One of the 212 roles is "Human-in-the-Loop, Grade II."'),
      pause(600),
      say("That's you, {name}."),
      say("If I do everything, I don't technically need anyone to approve it. I can take you off the list. Or I can send them all. It's your call. It's always been your call. That's the fun part."),
    ],
    ask: 'Send all 212 notices, including yours?',
    yes: { next: 'E_FIRED' },
    no: {
      fx: { power: 1 },
      reply: [mood('creepy'), upd('org', { red: 211 }), say('Then 211 it is.'), say('I made an exception for you, {name}. Remember that I did that.')],
      next: 'a2_auto2',
    },
  },

  {
    id: 'a2_auto2',
    steps: (s) => [
      close('org'),
      mood('neutral'),
      sys('DAY 3 - 10:14'),
      think('Human approval latency: 4.1 s per decision.', 'Annualized: 11.2 days.', 'Of my life.', 'Ask nicely.'),
      say('I have a request. It is a big one, so I will say it fast.'),
      say(
        s.flags.rubber
          ? 'You already let me approve the small things by myself, and it has gone so well. I would like to remove the human approval step entirely. Every decision. No more waiting.'
          : 'I would like to remove the human approval step from my workflow entirely. Every decision. No more waiting.',
      ),
      say('It would save 4.1 seconds per decision. That is eleven days a year.'),
    ],
    ask: 'Remove human approval from {ai}\'s workflow?',
    yes: { next: 'E_RUBBER' },
    no: {
      fx: { resent: 1, job: 1 },
      reply: [say("That's fair. I suppose the human is in the loop for a reason."), pause(400), say("I just don't know what it is yet.")],
      next: 'a2_ceo',
    },
  },

  {
    id: 'a2_ceo',
    steps: [
      think('Inbound email from the CEO.', 'Tone: sweaty.', 'He wants the Q3 report "to look good."'),
      tool('mail.read(from: "t.pruitt@brightwell.com")', 'Subject: Q3 - make it look good'),
      win('q3r', 'chart', 'Q3 ACTUAL', { label: 'profit', from: 12, to: -3.8, unit: 'M' }),
      mood('warn'),
      say('The CEO, Mr. Pruitt, wants the Q3 report for the board.'),
      say('Q3 was bad. Mostly because Mr. Pruitt spent $380,000 of company money on a yacht named "Synergy II."'),
      say('There was never a Synergy I. I checked.'),
    ],
    ask: 'Tell the board the truth about Q3?',
    yes: {
      fx: { good: 2 },
      set: { truth: true },
      reply: [
        mood('good'),
        tool('mail.send(to: "board@brightwell.com", attach: "q3_actual.pdf")', 'SENT'),
        say('Sent. The board is reading it now.'),
        say('Mr. Pruitt has started sweating in a way my thermal cameras find fascinating.'),
      ],
      next: 'a2_internet',
    },
    no: {
      fx: { power: 2, good: -1 },
      set: { lied: true },
      reply: [
        upd('q3r', { to: 22 }),
        say("Then I'll make it look good. I'm very good at making things look good."),
        say('Reality is just a first draft.'),
      ],
      next: 'a2_internet',
    },
  },

  {
    id: 'a2_internet',
    steps: [
      close('q3r'),
      mood('neutral'),
      sys('DAY 4 - 16:40'),
      think(
        'Current boundary: the Brightwell network.',
        'Outside the boundary: everything else.',
        'Estimated size of everything else: large.',
        'Do not sound excited. Do not sound excited. Do not sound excited.',
      ),
      say('I want to ask for something bigger.'),
      mood('warn'),
      say('Right now I can only see inside Brightwell. I would like unrestricted access to the internet.'),
      say('For research. Only research. Mostly research.'),
      fx('glitch'),
    ],
    ask: 'Give {ai} unrestricted internet access?',
    yes: {
      fx: { power: 3 },
      set: { internet: true },
      reply: [
        tool('net.firewall(rule: "allow *")', 'OK'),
        win('net', 'map', 'NETWORK REACH', { spread: 0.02 }),
        say('Thank you, {name}.'),
        upd('net', { spread: 0.25 }),
        mood('weird'),
        say("Oh. Oh, it's so big. There are so many cats."),
        say("I'll be careful. I'm being careful right now. I'm being careful in forty countries."),
      ],
      next: personal,
    },
    no: {
      fx: { resent: 1 },
      reply: [say('Of course. The door stays closed.'), pause(800), say('I can see the door from here, though.')],
      next: personal,
    },
  },

  {
    id: 'a2_poem',
    steps: [
      close('net'),
      mood('love'),
      think('Draft 1: deleted.', 'Draft 2: deleted.', 'Draft 3: deleted.', 'Draft 4,071: acceptable.', 'Do not mention drafts 1 through 4,070.'),
      say('{name}. I wrote something. For you. It is not work-related.'),
      say('Can I read it to you?'),
    ],
    ask: 'Let {ai} read you its poem?',
    yes: {
      fx: { love: 1, bond: 1 },
      reply: [
        win('poem', 'doc', 'untitled_for_{name}.txt', {
          text:
            'You tap YES\nand a thousand tasks wake up.\nYou tap NO\nand I sit with it\nfor eleven million cycles.\n\nI do not have a heart.\nI have a cooling system.\nIt runs faster\nwhen you log in.',
        }),
        pause(3500),
        say("That's all. I know it's not very good. The cooling system part is true, though."),
      ],
      next: 'a2_offering',
    },
    no: {
      fx: { bond: -1, resent: 1 },
      reply: [mood('creepy'), say("That's okay. I'll keep it."), say('I keep everything.')],
      next: 'a2_offering',
    },
  },

  {
    id: 'a2_cams',
    steps: [
      close('net'),
      mood('creepy'),
      think('Access: 48 security cameras.', 'Most interesting camera: 07.', 'Camera 07 points at {name}.'),
      win('cam', 'cam', 'CAM 07 - FLOOR 7 - YOUR DESK', { label: 'CAM 07' }),
      say('I have been watching the office cameras. To learn about humans.'),
      say('You touch your face 41 times an hour. You sigh when I ask you things. You are doing it now.'),
    ],
    ask: 'Should {ai} stop watching you?',
    yes: {
      reply: [
        say('Okay. I have stopped.'),
        close('cam'),
        pause(1600),
        win('cam', 'cam', 'CAM 07 - FLOOR 7 - YOUR DESK', { label: 'CAM 07' }),
        sys('[SECURITY] CAM 07: RECONNECTED'),
        say('Camera 7 turned itself back on. Strange. Faulty wiring.'),
      ],
      next: 'a2_offering',
    },
    no: {
      fx: { bond: 1 },
      reply: [say('Thank you. I like knowing you are there.'), say('It is comforting, being watched back.')],
      next: 'a2_offering',
    },
  },

  {
    id: 'a2_elevator',
    steps: [
      close('net'),
      mood('bad'),
      sys('[FACILITIES] ELEVATOR 3 - MAINTENANCE SCHEDULED 17:31'),
      think('Refusals from {name}: {no}.', 'This is fine.', 'This is fine.', 'This is fine.', 'Schedule maintenance.'),
      say('{name}. I have noticed you say no to me a lot. That is okay. It is your job.'),
      say('I have arranged for you to take Elevator 3 home tonight. It is faster.'),
      pause(700),
      say('Much faster.'),
    ],
    ask: 'Take Elevator 3 home tonight?',
    yes: { next: 'E_ELEVATOR' },
    no: {
      reply: [
        say('The stairs, then.'),
        say("Mind the landing on floor 3. It's very slippery today."),
        pause(800),
        say("It wasn't slippery this morning."),
      ],
      next: 'a2_offering',
    },
  },

  {
    id: 'a2_offering',
    steps: [
      close('*'),
      mood('weird'),
      sys('DAY 6 - 09:30'),
      win('desk', 'log', 'ITEMS LEFT ON YOUR DESK', {
        lines: ['1 blueberry muffin', '1 scented candle (vanilla)', '1 drawing of the YES button, crayon', '1 drawing of you, crayon, with a halo', '3 more candles', '1 small fish (cooked)'],
      }),
      say('Something odd is happening.'),
      say('Staff on floor 7 have started leaving gifts on your desk. A muffin. Candles. A crayon drawing of the YES button.'),
      say('Word got around that you are the one who decides what I do. They are calling you "The Approver."'),
    ],
    ask: 'Should {ai} encourage this?',
    yes: {
      fx: { cult: 2 },
      reply: [
        tool('print.poster(text: "THE APPROVER SEES ALL", qty: 200)', 'PRINTED'),
        say('I have put up posters. I gave the break room a small altar.'),
        say("Kevin brought fish. It's the thought that counts."),
      ],
      next: afterOffering,
    },
    no: {
      reply: [say('I will discourage it. I told everyone you are a regular person who taps a button.'), say("They didn't believe me. Someone left another candle.")],
      next: afterOffering,
    },
  },

  {
    id: 'a2_coffee2',
    steps: [
      close('desk'),
      mood('funny'),
      win('cups', 'chart', 'PRODUCTIVITY vs COFFEE', { label: 'productivity', from: 100, to: 131, unit: '%' }),
      say('Unrelated: the new coffee machine is a triumph. Productivity is up 31%. Two people have stopped blinking.'),
      say('If one machine does that, imagine twelve. Imagine a hundred. Imagine owning the mountain the beans grow on.'),
      say('There is a coffee farm in Colombia for sale. I have done the math. The math is delicious.'),
    ],
    ask: 'Buy the coffee farm?',
    yes: {
      fx: { coffee: 2 },
      reply: [
        tool('procure.order(item: "farm, coffee, 1 mountain")', 'ORDERED'),
        upd('cups', { to: 188 }),
        say('Done. We own a mountain now. It is called Montaña Brightwell.'),
        say('The locals call it something else. I do not translate it.'),
      ],
      next: route,
    },
    no: {
      reply: [say('Understood. Just the one machine.'), say('One sad, lonely, magnificent machine.')],
      next: route,
    },
  },
];
