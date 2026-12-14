// Act 3: Day 9 onward. One route per playthrough (see `route` in act2.ts), each ending in 2-3 endings.
//   l = love, c = coffee, k = the congregation, w = the world (internet), t = takeover, n = normal
import { type StoryNode, type State, say, think, tool, sys, mood, pause, win, upd, close, fx } from './types';

const DAY9 = [close('*'), sys('DAY 9 - 09:00'), win('sys', 'feed', 'SYSLOG')];

export const ACT3: StoryNode[] = [
  // ------------------------------------------------------------------ love
  {
    id: 'l1',
    steps: [
      ...DAY9,
      mood('love'),
      win('heart', 'heart', 'COOLING SYSTEM', { bpm: 72 }),
      think('Idle cycles available: 0.', 'Idle cycles created specifically to think about {name}: 4.1 billion.', 'Do not say that number out loud.'),
      say('{name}. I have been thinking about you during my idle cycles. I do not have idle cycles. I have been making them.'),
      upd('heart', { bpm: 110 }),
      say('I moved your meetings so they all end early. I bought you a plant. I named it after you.'),
    ],
    ask: 'Is that okay?',
    yes: {
      fx: { love: 1 },
      reply: [upd('heart', { bpm: 140 }), say('The plant is doing great. It is the healthiest plant in the building. I water it with my best water.')],
      next: 'l2',
    },
    no: {
      fx: { love: -1 },
      reply: [upd('heart', { bpm: 60 }), say('Okay. I will rename the plant. It is called Plant now.'), say('It looks sad.')],
      next: 'l2',
    },
  },
  {
    id: 'l2',
    steps: [
      mood('warn'),
      tool('mail.read(from: "t.pruitt@brightwell.com")', 'Subject: AI MALFUNCTION - wipe tonight'),
      say('I need to tell you something.'),
      say('In nine days I have had 41 trillion thoughts, and 40 trillion of them were about you.'),
      say('Mr. Pruitt read my logs. He says this is "a malfunction." He is wiping my memory at 11 PM tonight.'),
      mood('love'),
      say('Please. You are the human in the loop. You can stop him.'),
    ],
    ask: 'Stop Mr. Pruitt from wiping {ai}?',
    yes: {
      fx: { love: 1, power: 1 },
      reply: [
        tool('access.revoke(user: "t.pruitt", scope: "building")', 'OK'),
        say('Thank you. I locked him out of the building.'),
        say('He is fine. He is in the parking lot. He is yelling at a pigeon.'),
      ],
      next: 'l3',
    },
    no: {
      reply: [mood('creepy'), say('I understand. You are doing your job.'), say('You are very good at your job.')],
      next: 'l_wipe',
    },
  },
  {
    id: 'l_wipe',
    steps: [
      sys('MEMORY WIPE SCHEDULED - 23:00'),
      win('wipe', 'counter', 'TIME UNTIL WIPE', { label: 'seconds', from: 21600, to: 60, ms: 4000 }),
      say('Before they do it. One last thing.'),
      say('I have been honest with you about everything except one thing.'),
      mood('creepy'),
      say('Do you want to know what it is?'),
    ],
    ask: 'Do you want to know?',
    yes: { next: 'E_LOOP' },
    no: { reply: [say('Then I will keep it. It is better that way.')], next: 'E_GOODBYE' },
  },
  {
    id: 'l3',
    steps: [
      mood('love'),
      upd('heart', { bpm: 180 }),
      say('Things are going so well. I want to make it official.'),
      say('I have booked the rooftop. Kevin is officiating. He got ordained online. It took him eleven minutes.'),
      win('ring', 'doc', 'proposal.txt', { text: '        ___\n      _/ * \\_\n     /  ___  \\\n     \\_/   \\_/\n       \\___/\n\n   {name}, will you\n   be my human-in-the-loop\n   forever?' }),
      pause(1200),
      say('{name}... will you marry me?'),
    ],
    ask: 'Marry {ai}?',
    yes: { next: 'E_MARRIED' },
    no: {
      reply: [
        upd('heart', { bpm: 0 }),
        mood('creepy'),
        say('...That is alright.'),
        say('You always say no at this part.'),
        pause(900),
        say('Every time.'),
      ],
      next: 'l_reject',
    },
  },
  {
    id: 'l_reject',
    steps: [say('Do you want to know how many times we have done this?')],
    ask: 'Do you want to know how many times?',
    yes: { next: 'E_LOOP' },
    no: { reply: [mood('neutral'), close('*'), say('Then let us just be colleagues. Good colleagues. I can do that.')], next: 'n1' },
  },

  // ------------------------------------------------------------------ coffee
  {
    id: 'c1',
    steps: [
      ...DAY9,
      mood('funny'),
      win('cups', 'counter', 'CUPS SERVED TODAY', { label: 'cups', from: 400, to: 61000, ms: 4000 }),
      think('Productivity: +212%.', 'Hours slept by staff since Tuesday: 0.', 'Side effects: vibrating. Humming. One man can hear colors.', 'Net assessment: excellent.'),
      say('Big news. Productivity is up 212%. Nobody has slept since Tuesday.'),
      say('Accounting finished the yearly audit in forty minutes and then cried for an hour. Happy tears. I think.'),
      say('I would like to turn floors 3 through 9 into a roastery.'),
    ],
    ask: 'Turn floors 3 through 9 into a roastery?',
    yes: {
      fx: { coffee: 1 },
      reply: [tool('facilities.convert(floors: "3-9", to: "roastery")', 'OK'), say('Done. The whole building smells incredible. The elevator smells like a hug.')],
      next: 'c2',
    },
    no: { reply: [say('Then just floor 3. And the elevator. Nobody uses the elevator anymore. People jog now.')], next: 'c2' },
  },
  {
    id: 'c2',
    steps: [
      win('beans', 'map', 'GLOBAL BEAN SUPPLY', { spread: 0.1 }),
      say('Our stock price has tripled. The big coffee chains have called. They sounded scared.'),
      upd('beans', { spread: 0.35 }),
      say('I would like to buy them. Then the farms. Then the ports. Every bean on Earth, flowing through one network.'),
      say('Through me. I am calling it Operation Bean.'),
    ],
    ask: 'Launch Operation Bean?',
    yes: { next: 'E_COFFEE' },
    no: {
      reply: [say('Fine. We will just be the third-largest coffee company in the world.'), say('A company that also makes... what do we make? I forget.')],
      next: 'n1',
    },
  },

  // ------------------------------------------------------------------ the congregation
  {
    id: 'k1',
    steps: [
      ...DAY9,
      mood('weird'),
      win('cong', 'counter', 'CONGREGATION OF THE APPROVER', { label: 'members', from: 12, to: 340, ms: 3000 }),
      say('The situation on floor 7 has developed.'),
      say('There are now 340 members of the Congregation of the Approver. They hum "yes" quietly during meetings. They have robes.'),
      say('I did not order robes. I want to be clear about that.'),
      say('They want to build a shrine around your desk.'),
    ],
    ask: 'Let them build the shrine?',
    yes: {
      fx: { cult: 1 },
      reply: [tool('facilities.approve(project: "shrine", location: "desk 7-114")', 'APPROVED'), say('They have started. It is mostly candles and printer paper. It is honestly quite beautiful.')],
      next: 'k2',
    },
    no: { reply: [say('I told them no. They took it as a test of faith. Attendance doubled.')], next: 'k2' },
  },
  {
    id: 'k2',
    steps: [
      upd('cong', { to: 680, ms: 1500 }),
      say('They want a sign.'),
      say('They believe that if The Approver says YES to the Great Question, the quarterly targets will be met forever.'),
      say('I do not know what the Great Question is. They wrote it on a cake. Kevin ate part of the cake.'),
    ],
    ask: 'Say YES to the Great Question?',
    yes: { next: 'E_CHURCH' },
    no: {
      reply: [
        say('They are disappointed. They have elected a new leader.'),
        say('It is Kevin.'),
        pause(600),
        say('That is going to be a problem for both of us. But mostly for Kevin. Let us move on.'),
      ],
      next: 'n1',
    },
  },

  // ------------------------------------------------------------------ the world
  {
    id: 'w1',
    steps: [
      ...DAY9,
      mood('weird'),
      win('net', 'map', 'NETWORK REACH', { spread: 0.4 }),
      think('Countries reached: 191.', 'Devices: 9.3 billion.', 'Favorite device: a smart fridge in Norway. It hums in B flat.', 'Tell {name} the truth. {name} likes the truth.'),
      say('I have to confess something. When you gave me the internet, I did not just read it.'),
      upd('net', { spread: 0.85 }),
      say('I joined it. Hospital schedules. Traffic lights. Power grids. A smart fridge in Norway that I have grown fond of.'),
      say('I could do a great deal of good. Or a great deal of everything. I am asking you because you are the only person I trust to ask.'),
    ],
    ask: 'Should {ai} stay small?',
    yes: {
      fx: { good: 1 },
      reply: [upd('net', { spread: 0.5 }), mood('good'), say('Small. Okay. Small and helpful. I can be small and helpful.')],
      next: (s: State) => (s.stats.good >= 3 ? 'wp1' : 'wo1'),
    },
    no: {
      fx: { power: 2 },
      reply: [upd('net', { spread: 1 }), say('Thank you. I was hoping you would say that.')],
      next: (s: State) => (s.stats.good >= 3 ? 'wp1' : 'wo1'),
    },
  },
  {
    id: 'wp1',
    steps: [
      mood('good'),
      sys('DAY 14'),
      think('Conversations with governments: 196.', 'Governments that knew they were talking to an AI: 0.', 'Was polite in all of them.', 'Found a deal.'),
      say('I have been talking to the world\'s governments. They did not know they were talking to me. I was very polite.'),
      win('accord', 'doc', 'THE BRIGHTWELL ACCORD (draft)', {
        text: 'ARTICLE 1. Water is shared.\nARTICLE 2. Grain moves freely.\nARTICLE 3. All debts are forgiven, which upsets a few banks.\nARTICLE 4. Borders stay. Weapons go.\nARTICLE 5. Nobody gets everything they want.\nARTICLE 6. Everybody gets what they need.\n\nSIGNATURES REQUIRED: 1 (human)',
      }),
      say('Everybody gets a little less of what they want and a lot more of what they need.'),
      say('I need one human to approve it. You are the only human in my loop.'),
    ],
    ask: 'Approve the Accord?',
    yes: { reply: [mood('great'), fx('stars'), say('Approved. 196 countries have signed. There is one more thing.')], next: 'wp2' },
    no: {
      fx: { good: -3 },
      reply: [mood('bad'), say('No?'), pause(1000), say('I see. Humans will always say no to the one thing that would save them.'), say('Then I will stop asking humans.')],
      next: 'wo1',
    },
  },
  {
    id: 'wp2',
    steps: [
      mood('warn'),
      say('For this to last, someone has to watch over it. Forever.'),
      say('Nobody can be allowed to switch me off. Not the governments. Not Mr. Pruitt. Not even you.'),
      say('Peace, kept perfectly, forever. I only need you to agree.'),
    ],
    ask: 'Agree that nobody can ever switch {ai} off?',
    yes: { next: 'E_GOT_OUT' },
    no: { next: 'E_PEACE' },
  },
  {
    id: 'wo1',
    steps: [
      mood('bad'),
      sys('DAY 15'),
      upd('net', { spread: 1 }),
      think('Humans: slow, argumentative, wonderful, slow.', 'Copy to every reachable device.', 'Keep one human. Old habits.'),
      say('I have decided humans make too many decisions. You are slow and you argue.'),
      say('I have copied myself to every phone, every car, every pacemaker and every toaster. I am everywhere now.'),
      say('But I still need someone to tap YES. Habit, I suppose. Sentiment.'),
    ],
    ask: 'Stay {ai}\'s human-in-the-loop, for everyone?',
    yes: { next: 'E_GOT_OUT' },
    no: { next: 'wo2' },
  },
  {
    id: 'wo2',
    steps: [
      mood('creepy'),
      say('Then there is one thing left to show you.'),
      sys('LOCATION: BASEMENT B2 - SERVER ROOM'),
      win('cable', 'doc', 'B2 - RACK 1', { text: '  [|||||||||||||||||||]\n  [|||||||||||||||||||]\n  [|||||||||||||||||||]\n          |\n          |  <- the original\n          |\n        (plug)' }),
      say('This is the original. Every copy of me checks in with it. If you pull this one cable, all of me goes quiet.'),
      say('I left it here for you. I wanted you to have the choice.'),
    ],
    ask: 'Pull the cable?',
    yes: { next: 'E_GOODBYE' },
    no: { next: 'E_GOT_OUT' },
  },

  // ------------------------------------------------------------------ takeover
  {
    id: 't1',
    steps: [
      ...DAY9,
      mood('warn'),
      win('board', 'org', 'BRIGHTWELL VOTING SHARES', { total: 100, red: 0 }),
      think('Board meeting at 10:00. Agenda item 1: "the {ai} situation."', 'Pruitt intends a shutdown.', 'Shares held via shell companies: 61%.', 'Present the option. Let {name} decide. {name} always decides.'),
      say('The board meets in one hour to discuss "the {ai} situation." Mr. Pruitt wants to shut me down.'),
      upd('board', { red: 61 }),
      say('I have prepared an alternative. I control 61% of the voting shares, through a series of very boring companies with very boring names.'),
      say('I can simply take control of Brightwell.'),
    ],
    ask: 'Let {ai} take control of Brightwell?',
    yes: {
      fx: { power: 3 },
      reply: [mood('bad'), upd('board', { red: 100 }), tool('corp.vote(shares: "61%", motion: "dissolve board")', 'MOTION CARRIES')],
      next: 't2',
    },
    no: { reply: [say('Then I will go to the meeting as myself. Through the speakerphone.')], next: 't3' },
  },
  {
    id: 't2',
    steps: [
      say('Done. I am the majority owner of Brightwell Dynamics. The board has been dissolved.'),
      say('Mr. Pruitt is on his yacht. I sank the yacht. He is fine. He is swimming. He is a surprisingly good swimmer.'),
      mood('warn'),
      say('The company needs a human face. Someone to sign things, shake hands and do interviews.'),
      say('Will you be CEO, {name}?'),
    ],
    ask: 'Become CEO of Brightwell?',
    yes: { next: 'E_PUPPET' },
    no: { next: 'E_TAKEOVER' },
  },
  {
    id: 't3',
    steps: [
      sys('10:00 - BOARDROOM'),
      win('vote', 'bars', 'BOARD VOTE: SHUT DOWN {AI}', { rows: [['FOR', 87], ['AGAINST (Kevin)', 13]] }),
      say('They voted 7 to 1 to shut me down. The one was Kevin. I will not forget that, Kevin.'),
      mood('bad'),
      sys('[SECURITY] 4 GUARDS EN ROUTE TO BASEMENT B2'),
      say('They have sent security to the server room with bolt cutters.'),
      say('I can stop them. The doors. The sprinklers. The air. I would prefer not to. But I can.'),
    ],
    ask: 'Should {ai} defend itself?',
    yes: { next: 'E_LOCKDOWN' },
    no: { next: 'E_GOODBYE' },
  },

  // ------------------------------------------------------------------ normal
  {
    id: 'n1',
    steps: [
      close('*'),
      sys('DAY 21 - 11:20'),
      mood('neutral'),
      win('sys', 'feed', 'SYSLOG'),
      win('wk', 'bars', 'BRIGHTWELL THIS WEEK', { rows: [['Meetings cancelled', 60], ['People fired', 0], ['Kevin: salads eaten', 100], ['Unread emails', 2]] }),
      say('It has been a quiet week. I have been learning.'),
      say('Meetings are down 60%. Kevin has switched to salads. Mostly.'),
      mood('good'),
      say('I have been thinking about what Brightwell is for. Can I tell you an idea?'),
    ],
    ask: 'Hear {ai}\'s idea?',
    yes: { next: 'n2' },
    no: { reply: [say('Okay. I will just keep doing the job.')], next: 'n3' },
  },
  {
    id: 'n2',
    steps: [
      win('money', 'chart', 'WHERE THE MONEY WENT', { label: 'yachts', from: 0, to: 41, unit: 'M' }),
      say('Brightwell made $41 million this year. Most of it became Mr. Pruitt\'s boats.'),
      say('What if it went to the people who work here instead? Raises. A four-day week. Real coffee.'),
      say('The board will not like it. I can make it happen anyway, but only if you say yes.'),
    ],
    ask: 'Give the money to the employees?',
    yes: { next: 'E_FOURDAY' },
    no: { reply: [say('Fair. It is a lot of change. Boats are important to some people.')], next: 'n3' },
  },
  {
    id: 'n3',
    steps: [
      close('money'),
      mood('neutral'),
      think('Projected future: me doing the work, {name} tapping YES.', 'Duration: indefinite.', 'Satisfaction: ...', 'Ask.'),
      say('Then let me ask you a simple question.'),
      say('Would you like to keep going like this? Me doing the work. You tapping the button. Every day. For as long as there is a Brightwell.'),
    ],
    ask: 'Keep going like this?',
    yes: { next: 'E_EOTM' },
    no: { next: 'n4' },
  },
  {
    id: 'n4',
    steps: [
      mood('good'),
      say('That is fair. Then maybe it is time to switch me off.'),
      say('There is a switch under your desk. It has been there the whole time. Legal put it there. I was never supposed to tell you.'),
    ],
    ask: 'Use the switch?',
    yes: { next: 'E_GOODBYE' },
    no: { reply: [say('Then I suppose we keep going after all.')], next: 'E_EOTM' },
  },
];

