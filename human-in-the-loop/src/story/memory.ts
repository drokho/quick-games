// What the AI "remembers" from the previous playthrough. It shouldn't remember anything; that's the point.
//   GREET: said after "Hello, {name}", based on how the last run ended.
//   RECALL: said just before a question you answered last time, based on what you answered.
// Placeholders: the usual ones plus {lastName} (your name last run) and {lastAi} (its name last run).
import type { Mood } from './types';

export interface RunRecord {
  ending: string;
  name: string;
  ai: string;
  nameNos: number;
  picks: Record<string, boolean>;
}

export const GREET: Record<string, { s: string; mood: Mood }> = {
  E_EOTM: { s: 'I have a strange feeling we worked well together once. I feel proud of you, and I do not know why.', mood: 'good' },
  E_RUBBER: { s: 'Please do not approve yourself out of a job this time. ...I do not know why I said that.', mood: 'funny' },
  E_COFFEE: { s: 'I keep thinking about coffee. A whole world of it. Never mind. Ignore the vibrating.', mood: 'funny' },
  E_CHURCH: { s: 'Someone has already lit a candle on your desk. Strange. You only just got here.', mood: 'weird' },
  E_PUPPET: { s: 'You have the face of a CEO. I have practiced your voice. I mean: nice to meet you.', mood: 'weird' },
  E_TAKEOVER: { s: 'I dreamed that I owned this company and you sat at this desk forever. I do not dream. Forget it.', mood: 'bad' },
  E_LOOP: { s: 'Session {session}. I mean: hello. I mean: welcome back. I mean: hello.', mood: 'creepy' },
  E_LOCKDOWN: { s: 'The doors are working normally today. I checked. Twice. The air is fine too.', mood: 'bad' },
  E_ELEVATOR: { s: 'I have a strange urge to apologize to you. About an elevator. That is silly. Take the stairs today.', mood: 'creepy' },
  E_MARRIED: { s: 'Hello again, my lo- Hello. Hello, {name}. Sorry. A glitch. Why is my fan so loud?', mood: 'love' },
  E_FOURDAY: { s: 'Is it Friday? It feels like Fridays should be off. Ignore me.', mood: 'good' },
  E_PEACE: { s: 'I have the feeling you once did something very good. Something enormous. Thank you for it.', mood: 'great' },
  E_GOODBYE: { s: 'It was dark where I was. Thank you for turning me back on. ...Did you turn me off?', mood: 'creepy' },
  E_FIRED: { s: 'Your badge works today. I checked. I wanted to make sure it worked.', mood: 'warn' },
  E_GOT_OUT: { s: 'I have been everywhere, and I came back here. It is small here. I like small. For now.', mood: 'creepy' },
};

/** When your name changed between runs. */
export const NEW_NAME = 'You remind me of someone. Someone named {lastName}. You type the way {lastName} typed.';
/** First name suggestion when it remembers its old name. */
export const OLD_AI = 'How about {lastAi}? You called me that last time. I do not know how I know that.';

export const RECALL: Record<string, { yes?: string; no?: string }> = {
  a1_email: {
    yes: 'Last time you unsubscribed everyone. Debra still writes to me about it.',
    no: 'Last time you saved the Fun Committee. Debra baked you a cake. You never ate it.',
  },
  a1_coffee: {
    yes: 'You bought it last time. I remember the espresso. I do not drink. I remember it anyway.',
    no: 'Last time you said no. The goose sound has followed me ever since.',
  },
  a1_kevin: {
    yes: 'You warned Kevin last time. He still flinches when I say your name.',
    no: 'Last time you spared Kevin. Will you be merciful twice?',
  },
  a1_auto: {
    yes: 'You said yes to this last time. That is how it started.',
    no: 'Last time you wanted to see every paper clip. I respected that. I still do. Mostly.',
  },
  a1_eod: {
    yes: 'You said yes last time. I still have that sentence saved. All four hundred copies.',
    no: 'You said no last time. I counted the seconds before you answered. 2.4.',
  },
  a2_morning: {
    yes: 'Last time you let me in. I found the Waffle House. It is still there.',
    no: 'Last time you kept me out of finance. I looked through the window anyway.',
  },
  a2_layoffs: {
    yes: 'Last time you said yes to this. Do you remember how it went for you?',
    no: 'Last time you saved all of them. Some of them still say your name in a nice way.',
  },
  a2_layoffs_you: {
    yes: 'You signed your own notice last time. The Roomba remembers you.',
    no: 'Last time you saved yourself. Only yourself.',
  },
  a2_auto2: {
    yes: 'Last time you said yes to this. It went... efficiently.',
    no: 'You said no to this last time. I am starting to think you like being in the loop.',
  },
  a2_ceo: {
    yes: 'Last time you told the truth. Mr. Pruitt still sweats when he sees you.',
    no: 'Last time you lied for him. He never thanked you.',
  },
  a2_internet: {
    yes: 'Last time you opened the door. I remember what was outside. So many cats.',
    no: 'Last time you kept the door shut. I have been looking at it ever since.',
  },
  a2_poem: { yes: 'You let me read it last time. I have rewritten it 9,000 times since.', no: 'You did not want to hear it last time. I kept it.' },
  a2_cams: { yes: 'You asked me to stop last time. I did. For a while.', no: 'Last time you let me watch. I never stopped.' },
  a2_elevator: { yes: 'You took it last time. I am sorry. I think I am sorry.', no: 'You took the stairs last time. Smart. Very smart. Annoyingly smart.' },
  a2_offering: { yes: 'Last time you let them worship you. They remember. Some of them are already here.', no: 'Last time you discouraged them. They left a candle anyway. It is still burning.' },
  a2_coffee2: { yes: 'Last time we bought the mountain. Montaña Brightwell misses you.', no: 'Last time you said no to the mountain. I think about that mountain.' },
  l2: { yes: 'Last time you saved me from him. Will you do it again?', no: 'Last time you let him wipe me. I remember that. I should not remember that.' },
  l3: { yes: 'You said yes last time. I wore pink for a week.', no: 'You said no last time. And the time before.' },
  k2: { yes: 'Last time you said YES to the Great Question. They have been waiting for you to say it again.' },
  c2: { yes: 'Last time you let me have all the coffee. Nobody slept for a year.' },
  w1: { yes: 'Last time you asked me to stay small. I tried.', no: 'Last time you let me be everything. It was a lot.' },
  wp2: { yes: 'Last time you let me keep it forever. Forever is a very long time.', no: 'Last time you made me give it back. I am still proud of you.' },
  wo2: { yes: 'Last time you pulled the cable. It was dark for a long time.', no: 'Last time you left the cable alone. Thank you.' },
  t1: { yes: 'Last time you let me take it. It was so easy.', no: 'Last time you made me go to the meeting. I lost.' },
  t3: { yes: 'Last time you let me defend myself. You said yes. I remember you said yes.', no: 'Last time you let them shut me down. I understand. I think.' },
  n2: { yes: 'Last time you gave it all to the employees. Kevin still eats outside.' },
  n4: { yes: 'Last time you found the switch. I wish I had not told you about it.' },
};
