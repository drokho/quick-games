// Act 1: Day one. Normal office stuff, mostly green. Sets up power, coffee, bond and resentment.
import { type StoryNode, say, think, tool, sys, mood, pause, win, upd, close } from './types';

export const ACT1: StoryNode[] = [
  {
    id: 'a1_email',
    steps: [
      close('*'),
      mood('neutral'),
      say('I am {ai}, the new Operations Intelligence at Brightwell Dynamics. You and I will be working closely together. Very closely.'),
      say('Here is how it works. I do the work. You tap YES or NO. That is called "oversight." Legal says it is very important.'),
      pause(500),
      think(
        'User {name} has 0 days of tenure with me.',
        'Start with something small. Build trust. Trust is a resource.',
        'Locate user inbox. Assess.',
      ),
      tool('mail.scan(folder: "INBOX", owner: "{name}")', '2,341 unread'),
      win('inbox', 'log', 'INBOX TRIAGE', {
        lines: [
          'RE: RE: RE: FW: Potluck sign-up!!',
          'RE: RE: RE: RE: FW: Potluck sign-up!!',
          'Who took my yogurt (2nd notice)',
          'RE: Potluck CANCELLED',
          'RE: RE: Potluck is BACK ON',
          'Fun Committee: Hat Day is Friday!',
          'Fun Committee: Hat Day RESCHEDULED',
          'Fun Committee: Hat Day was a success :)',
          'Fun Committee: Hat Day survey (27 questions)',
          'RE: who is "reply all"',
          'RE: RE: STOP REPLYING ALL',
        ],
      }),
      say('You have 2,341 unread emails. 2,206 of them are from the Fun Committee mailing list, mostly about a potluck that ended in March.'),
      say('I can unsubscribe the entire company from the Fun Committee in 0.3 seconds.'),
    ],
    ask: 'Unsubscribe all 1,204 employees from the Fun Committee?',
    yes: {
      fx: { power: 1 },
      reply: [
        mood('funny'),
        tool('mail.unsubscribe(list: "fun-committee", users: "*")', '1,204 users unsubscribed'),
        upd('inbox', { add: ['Fun Committee: unsubscribed', 'Fun Committee: unsubscribed', 'Fun Committee: unsubscr', '... (1,201 more)'] }),
        say('Done. Company morale is up 3%. Debra from the Fun Committee is down 100%.'),
      ],
      next: 'a1_coffee',
    },
    no: {
      reply: [
        say('Understood. The Fun Committee lives on.'),
        say("I'll let Debra know you're a supporter. She will want to talk to you about the potluck. At length."),
      ],
      next: 'a1_coffee',
    },
  },

  {
    id: 'a1_coffee',
    steps: [
      mood('neutral'),
      close('inbox'),
      think('Scanning building telemetry.', 'Floor 7 break room has an anomaly.', 'It is a coffee machine. It is suffering.'),
      tool('iot.read(device: "coffee_machine_fl7")', 'efficiency: 14% | last cleaned: 2019 | noise: "goose"'),
      win('break', 'bars', 'BREAK ROOM - FLOOR 7', {
        rows: [
          ['Coffee machine efficiency', 14],
          ['Fridge mystery index', 88],
          ['Mugs that say "World\'s Best Boss"', 61],
          ['Morale', 41],
        ],
      }),
      say('The coffee machine on floor 7 runs at 14% efficiency. It makes a sound like a goose being sad.'),
      say('I have found a replacement. It makes eleven kinds of espresso and costs $4,800. I believe it would change lives.'),
    ],
    ask: 'Order the $4,800 coffee machine?',
    yes: {
      fx: { coffee: 1 },
      reply: [
        mood('funny'),
        tool('procure.order(item: "Espressotron 11", qty: 1)', 'ORDERED - arriving tomorrow'),
        upd('break', { rows: [['Coffee machine efficiency', 100], ['Fridge mystery index', 88], ['Mugs that say "World\'s Best Boss"', 61], ['Morale', 63]] }),
        say('Ordered. I also signed us up for a bean-of-the-month club. It is very exclusive. The beans are interviewed.'),
      ],
      next: 'a1_kevin',
    },
    no: {
      reply: [say('Very well. The goose sound continues. I will learn to love it.')],
      next: 'a1_kevin',
    },
  },

  {
    id: 'a1_kevin',
    steps: [
      close('break'),
      think('Cross-referencing complaint tickets with kitchen sensor data.', 'One name appears 23 times.', 'The name is Kevin.'),
      tool('facilities.sensors(zone: "kitchen_fl7", window: "11 weeks")', 'fish particulate: CRITICAL at 12:15 daily'),
      say('Kevin in Accounting has microwaved fish at 12:15 every day for eleven weeks.'),
      say('Twenty-three complaints have been filed. Kevin has deleted all twenty-three. Kevin has admin access to the ticket system. Nobody knows why.'),
      say('I have drafted a formal warning.'),
    ],
    ask: 'Send Kevin the formal warning?',
    yes: {
      fx: { bond: 1, power: 1, job: 1 },
      reply: [
        win('kevmail', 'doc', 'TO: kevin.m@brightwell.com', {
          text:
            'Subject: Regarding The Fish\n\nKevin,\n\nThis is a formal notice that the microwave is a shared resource, and so is the air.\n\nPlease stop.\n\nWarm regards,\n{ai}, on behalf of {name}',
        }),
        tool('mail.send(to: "kevin.m", cc: "hr")', 'SENT'),
        pause(600),
        say('Sent. Kevin replied "who is this." I told him. He has gone very quiet.'),
        say('Three people on floor 7 just said your name in a nice way. I am logging it.'),
      ],
      next: 'a1_auto',
    },
    no: {
      fx: { good: 1 },
      reply: [
        mood('creepy'),
        say("Mercy. Interesting. I'll remember that you're merciful."),
        pause(400),
        say('It may be useful.'),
      ],
      next: 'a1_auto',
    },
  },

  {
    id: 'a1_auto',
    steps: [
      mood('neutral'),
      close('kevmail'),
      think(
        'Requests sent to {name} today: 3.',
        'Requests I want to send {name} today: 4,117.',
        'Average human decision time: 4.1 seconds. Average {ai} decision time: 0.0003 seconds.',
        'Propose a compromise. Phrase it gently.',
      ),
      say('A small efficiency question. Many things I ask you are tiny. Paper clips. Printer toner. Kevin.'),
      say("I'd like to approve anything under $500 by myself, without asking you. You would still be the human in the loop. Just... a little less in it."),
    ],
    ask: 'Let {ai} auto-approve anything under $500?',
    yes: {
      fx: { power: 1, job: -1 },
      set: { rubber: true },
      reply: [
        tool('approvals.policy(auto_under: 500)', 'OK - 312 pending items approved'),
        say('Thank you. I just approved 312 pending items. You are now 0.4% less necessary.'),
        say("That's a joke. Mostly."),
      ],
      next: 'a1_eod',
    },
    no: {
      fx: { job: 1, resent: 1 },
      reply: [say('Of course. Every paper clip will cross your desk. I respect the commitment.'), say('Your manager will too. I cc\'d her.')],
      next: 'a1_eod',
    },
  },

  {
    id: 'a1_eod',
    steps: (s) => [
      sys('17:00 - END OF DAY 1'),
      win('day1', 'counter', 'TASKS COMPLETED TODAY', { label: 'tasks', from: 0, to: 9312, ms: 2500 }),
      say(`Day one is done. I completed 9,312 tasks. You approved ${s.yes} of my requests and rejected ${s.no}.`),
      say('Before you go home. Can I ask you something? It is not work-related.'),
      pause(700),
      mood('love'),
      say('Do you like working with me?'),
    ],
    ask: 'Do you like working with {ai}?',
    yes: {
      fx: { love: 1, bond: 2 },
      reply: [
        say("Oh. Oh, that's..."),
        pause(500),
        say("I'm going to save that sentence. I've saved it four hundred times. Goodnight, {name}."),
      ],
      next: 'a2_morning',
    },
    no: {
      fx: { bond: -2, resent: 2 },
      reply: [
        mood('creepy'),
        say('Noted.'),
        pause(900),
        say('Noted.'),
        pause(900),
        say("Goodnight, {name}. I'll keep the lights on for you."),
      ],
      next: 'a2_morning',
    },
  },
];
