/**
 * The story, told in short chapters between jobs. See STORY.md for the whole plan.
 *
 * Main campaign: Remy Cole, 16. Mom is in prison for a theft Conrad Holden pinned on her;
 * Dad walked out "for milk" eight years ago and left Remy his pocket watch. Notes in a neat,
 * slanted hand start leading Remy to the evidence.
 *
 * Prequel ("The Honest Man"): Elliot Cole, eight years earlier.
 */
export interface Page {
  /** Texture key of this page's painting; loaded from `assets/art/<key>.jpg` when the chapter opens. */
  art?: string;
  text: string;
  clue?: boolean; // shown as a CLUE card (a clue, a piece of evidence, or the mystery)
  /** A closing line that isn't a clue: same big italic card, but no CLUE badge. */
  end?: boolean;
}

export type StoryCampaign = 'main' | 'prequel' | 'finale';

export interface Chapter {
  id: string;
  label: string; // "PROLOGUE", "CHAPTER 1"…
  title: string;
  art: string; // texture key
  /** Plays after this level is cleared (before the next one). Omit for chapters started from a menu. */
  after?: string;
  campaign?: StoryCampaign; // default 'main'
  pages: Page[];
}

export const CHAPTERS: Chapter[] = [
  // ------------------------------------------------------------------ main campaign
  {
    id: 'prologue',
    label: 'PROLOGUE',
    title: 'The Watch',
    art: 'story-note',
    pages: [
      { art: 'story/prologue-1', text: 'Eight years ago, your dad went out for milk. At the door he stopped, turned around, and hugged you and your baby brother like he was trying to memorize you.' },
      { art: 'story/prologue-2', text: 'He pressed his pocket watch into your hand. "Never wind it." He kissed Mom and said, "I\'m an honest man, and I love you."\n\nHe never came back.' },
      { art: 'story/prologue-p3', text: 'Dad used to adjust insurance claims for Holden & Rowe, the big bank downtown. After he left, the bank\'s director, Mr. Holden, gave Mom a job behind the counter. "A second chance," he called it.' },
      { art: 'story/prologue-p4', text: 'Fourteen months ago, $2.4 million disappeared from Holden & Rowe. Mom\'s signature was on the paperwork. They arrested her at her own window.' },
      { art: 'story/prologue-p5', text: 'Her lawyer, Ruth Calder, fought for her. The jury didn\'t believe Mom.\n\nNine years, at Larkhill.' },
      { art: 'story/prologue-p6', text: 'Mom counts her change twice. She returns library books early. She did not take that money.\n\nSomeone made it look like she did.' },
      { art: 'story/prologue-p7', text: 'Ruth still believes her too. "Bring me proof. Real proof. Then I can file an appeal."\n\nThe filing fee alone is $2,500. You\'re sixteen. You have neither.' },
      { art: 'story/prologue-3', text: 'The apartment is gone. Theo is in a group home across the river. You sleep in a storeroom above a laundromat, where nobody asks questions.' },
      { art: 'story/prologue-4', text: 'Sundays, you see Theo through the schoolyard fence. Today he asked when Mom is coming home. You didn\'t have an answer.' },
      { art: 'story-note', text: 'That night, in the covered market, you find a folded note in your pocket. You didn\'t put it there.\n\n"Wind it back. Then the stall behind the fish market. The man in the camel coat never checks his left side."' },
      { art: 'story/ch1-3', text: 'For eight years you\'ve carried Dad\'s watch, and you\'ve never once wound it. Tonight, up on the laundromat roof in the rain, you do.' },
      { art: 'story/ch1-4', text: 'Down in the market alley, you try it again. You snap back to where you started, and the you from a minute ago keeps running without you: an echo, repeating every step you took.' },
      { art: 'story/prologue-6', text: 'Nobody has ever gotten into your pockets. Until now. And whoever it was knows about Dad\'s watch.\n\nWho left it?', clue: true },
    ],
  },
  {
    id: 'ch1',
    label: 'CHAPTER 1',
    title: 'Bring Nothing',
    art: 'story-watch',
    after: 'market-crowd',
    pages: [
      { art: 'story/ch1-1', text: 'Every tip has been right. The back gate. The watchman\'s blind side. The shopper who stops for your echo. Even the man in the camel coat.' },
      { art: 'story-watch', text: 'Then a new note, in the same neat, slanted hand:\n\n"Keep winding it back. Bring nothing. You didn\'t."' },
      { art: 'story/ch1-5', text: 'You didn\'t? The notes know where every purse will be before the shoppers do. They know about the watch. Whoever writes them has done all this before.', clue: true },
    ],
  },
  {
    id: 'ch2',
    label: 'CHAPTER 2',
    title: 'Ines',
    art: 'story-ines',
    after: 'market-3',
    pages: [
      { art: 'story/ch2-1', text: 'The bag the note sent you after holds no money. Just a Holden & Rowe deposit slip, with Mom\'s signature on it.' },
      { art: 'story/ch2-2', text: 'Except Mom always crosses her sevens. This seven isn\'t crossed. Someone else signed it.' },
      { art: 'story-ines', text: 'Ines Okoro runs the fruit stall by the market gate, and cleans the bank at night. When you show her the slip, she goes pale.' },
      { art: 'story/ch2-4', text: '"The night that money went missing, someone was in the counting room at two in the morning. Not your mother. A man in a good suit, counting money that wasn\'t his."' },
      { art: 'story/ch2-5', text: '"I never saw his face. And nobody believes a cleaner. Bring me proof, and I\'ll say what I saw in court."' },
      { art: 'story/ch2-6', text: 'Evidence: a forged deposit slip. Mom didn\'t take the money. Someone made it look like she did.', clue: true },
    ],
  },
  {
    id: 'ch3',
    label: 'CHAPTER 3',
    title: 'The Courier',
    art: 'story-courier',
    after: 'docks-crane',
    pages: [
      { art: 'story/ch3-1', text: 'You decide to catch them. All night you sit against the crates with your jacket hung on a nail beside you, pocket open, pretending to sleep.' },
      { art: 'story-courier', text: 'Just before dawn, someone in a black cap reaches into your jacket, and is round the corner before you\'re on your feet. You run.' },
      { art: 'story/ch3-3', text: 'The alley is empty. There\'s only a faint cyan shimmer in the air, fading like breath on glass. The same cyan the watch leaves behind when you wind it.' },
      { art: 'story/ch3-4', text: 'The courier wore black sneakers, scuffed on the left toe. Just like yours.', clue: true },
    ],
  },
  {
    id: 'ch4',
    label: 'CHAPTER 4',
    title: 'The Clipping',
    art: 'story-clipping',
    after: 'docks-2',
    pages: [
      { art: 'story/ch4-1', text: 'The manifest is right where the note said: twelve crates of "printed matter," shipped the week the money vanished. Billed to Holden & Rowe. Signed "C.H."' },
      { art: 'story/ch4-1b', text: 'C.H. There\'s only one C.H. at Holden & Rowe.\n\nConrad Holden. The man who gave Mom her second chance.' },
      { art: 'story-clipping', text: 'Above the desk, yellow and curling, someone has pinned a newspaper clipping from eight years ago.' },
      { art: 'story/ch4-3', text: 'IMPOSSIBLE VAULT JOB AT HOLDEN & ROWE. Two men on camera, inside a vault no one could open.' },
      { art: 'story/ch4-4', text: 'The photo is grainy. Two figures, exactly alike, both in a navy coat with a torn left pocket. You used to hide in that coat.' },
      { art: 'story/ch4-5', text: 'The same week as that photo, Dad went out for milk.' },
      { art: 'story/ch4-6', text: 'Evidence: the shipping manifest. And something you didn\'t want to know. Dad was a thief.', clue: true },
    ],
  },
  {
    id: 'ch5',
    label: 'CHAPTER 5',
    title: 'Keep Her Close',
    art: 'story-file',
    after: 'manor-study',
    pages: [
      { art: 'story/ch5-1', text: 'Past the second lock in Holden\'s study is everything the note promised: a safe-deposit box number, 1147, and a key you press into wax.' },
      { art: 'story/ch5-2', text: 'Under it is a folder with your family\'s name on it.' },
      { art: 'story-file', text: 'Dad\'s photo, cut from that same clipping. Mom\'s job application. And beside the date he hired her, in Holden\'s hand: "Keep her close."' },
      { art: 'story/ch5-4', text: 'He never gave Mom a second chance. He was saving her for later.' },
      { art: 'story/ch5-5', text: 'Tucked in the folder is one more note, shakier than the rest:\n\n"Last time he saw me here. He burned everything before I could reach it. He doesn\'t see you this time. Promise me."' },
      { art: 'story/ch5-6', text: 'Evidence: box 1147 and its key. Holden hired Mom so he\'d have someone to blame.', clue: true },
    ],
  },
  {
    id: 'ch6',
    label: 'CHAPTER 6',
    title: 'The Handwriting',
    art: 'story-notes',
    after: 'manor-2',
    pages: [
      { art: 'story/ch6-1', text: 'Back at the market, you tell Ines about the folder. She\'s quiet for a long time.' },
      { art: 'story/ch6-2', text: '"Eight years ago, Holden\'s bank took my house with papers I never signed. A week later there was an envelope in my mailbox. Every cent, and then some."' },
      { art: 'story/ch6-3', text: '"Half this street got one. Nobody ever knew who." She looks at the watch in your hand. "I think you do."' },
      { art: 'story-notes', text: 'That night you lay every note out side by side. The same slant. The same hooked "y". The same habit of pressing too hard on the last letter.' },
      { art: 'story/ch6-5', text: 'It\'s your handwriting. And it\'s his. He taught you to write at the kitchen table, his hand over yours.', clue: true },
    ],
  },
  {
    id: 'ch7',
    label: 'CHAPTER 7',
    title: 'No More Notes',
    art: 'story-gala',
    after: 'vault-1',
    pages: [
      { art: 'story/ch7-1', text: 'The night-deposit vault gives up its last secret: the plan for Founders\' Night, the bank\'s charity gala.' },
      { art: 'story/ch7-2', text: 'Once a year, for the audit, every box comes out of the wall. Box 1147, for one hour.' },
      { art: 'story/ch7-3', text: 'Ruth reads it all twice. "Box 1147 is where he keeps his real books. Without those, it isn\'t enough."' },
      { art: 'story/ch7-4', text: 'Then the last note. It isn\'t a tip.\n\n"This is where I lost. I don\'t know what comes next. Bring everything."' },
      { art: 'story/ch7-5', text: 'Next: Founders\' Night.', end: true },
    ],
  },

  // ------------------------------------------------------------------ finale: Founders' Night
  {
    id: 'finale-intro',
    label: 'THE BIG SCORE',
    title: "Founders' Night",
    art: 'story-gala',
    campaign: 'finale',
    pages: [
      { art: 'story/finale-intro-1', text: 'Ruth has filed the papers. All she needs now is the books.' },
      { art: 'story-gala', text: "Upstairs, the city's richest people are toasting Conrad Holden. Downstairs, for one hour, box 1147 is out of the wall." },
      { art: 'story/finale-intro-3', text: 'For once there is no note in your pocket. Just Dad\'s watch, and everything Gus could sell you.' },
      { art: 'story/finale-intro-4', text: 'Bring everything.', end: true },
    ],
  },
  {
    id: 'finale-coat',
    label: 'THE BIG SCORE',
    title: 'The Camel Coat',
    art: 'story-camel',
    after: 'finale-4',
    campaign: 'finale',
    pages: [
      { art: 'story/finale-coat-1', text: 'The vault gate gives. You are on the stairs when Conrad Holden steps out of the gala crowd at the top of the stairs and looks straight at you.' },
      { art: 'story/finale-coat-2', text: 'This is how it went last time. You know it, the way you know your own handwriting.' },
      { art: 'story-camel', text: 'Then a man in a camel coat steps out of that same crowd at the top of the stairs, into Holden\'s path. He knocks a tray of champagne flat. He shouts. Every camera at the gala turns his way.' },
      { art: 'story/finale-coat-4', text: 'He never checks his left side. He looks back at you over his right shoulder, just once, and you know his face.' },
      { art: 'story/finale-coat-5', text: '"Go," Dad says. "Box 1147. Go." And you go.', end: true },
    ],
  },
  {
    id: 'epilogue',
    label: 'EPILOGUE',
    title: 'Larkhill',
    art: 'story-larkhill',
    after: 'finale-5',
    campaign: 'finale',
    pages: [
      { art: 'story/epilogue-1', text: 'Ruth reads the books in one night. By morning they are with a judge. By noon Conrad Holden is arrested at his own front door.' },
      { art: 'story/epilogue-2', text: 'Ines testifies. So does every family that ever found an envelope in its mailbox. There are a lot of them.' },
      { art: 'story/epilogue-3', text: 'Six weeks later, the gate at Larkhill opens, and Mom walks out into the parking lot.' },
      { art: 'story-larkhill', text: 'Theo runs the whole length of it.' },
      { art: 'story/epilogue-5', text: 'Dad stands in front of the judge and tells the truth about the vault, all of it. The families pack the courtroom every day. He gets two years.', end: true },
    ],
  },
  {
    id: 'epilogue-2',
    label: 'EPILOGUE',
    title: 'Same Time Next Loop',
    art: 'story-kitchen',
    campaign: 'finale',
    pages: [
      { art: 'story/epilogue-2-1', text: 'Two years later. A small apartment, a real kitchen table, and all four of you around it.' },
      { art: 'story/epilogue-2-2', text: 'Late that night, when everyone else is asleep, you sit down with a pen and a scrap of paper. You know exactly what to write. You\'ve read it a hundred times.' },
      { art: 'story/epilogue-2-3', text: '"The man in the camel coat. He never checks his left side."' },
      { art: 'story-kitchen', text: 'Dad reads it over your shoulder. He smiles, and reaches for his coat. He has a hungry kid to go and feed.' },
      { art: 'story/epilogue-2-5', text: 'You wind the watch back. This time, you know how it ends.', end: true },
    ],
  },

  // ------------------------------------------------------------------ prequel: The Honest Man
  {
    id: 'honest-intro',
    label: 'THE HONEST MAN',
    title: 'Eight Years Ago',
    art: 'story-elliot',
    campaign: 'prequel',
    pages: [
      { art: 'story/honest-intro-1', text: 'Eight years ago. Elliot Cole adjusts insurance claims for Holden & Rowe. He\'s good at it. He believes people should get back what they lost.' },
      { art: 'story-elliot', text: 'Claim #4471: a family on Alder Street lost their house to Holden & Rowe. The loan papers say they signed. Their handwriting says they didn\'t.' },
      { art: 'story/honest-intro-3', text: 'Elliot can\'t prove it. Not in any way a court would accept.' },
      { art: 'story/honest-intro-4', text: 'But he has a pocket watch that nobody knows about. And one rule he has never broken.' },
      { art: 'story/honest-intro-5', text: 'Take only what was taken.', end: true },
    ],
  },
  {
    id: 'honest-412',
    label: 'THE HONEST MAN',
    title: 'Four Hundred More',
    art: 'story-records',
    after: 'honest-claim',
    campaign: 'prequel',
    pages: [
      { art: 'story/honest-412-1', text: 'The real file is inside his coat. Under the kitchen lamp, he reads it twice. It\'s worse than he thought.' },
      { art: 'story-records', text: 'Not one forged loan. Four hundred and twelve. Four hundred and twelve families, put out of houses they paid for.' },
      { art: 'story/honest-412-3', text: 'Somewhere in that bank is every dollar they took.', end: true },
    ],
  },
  {
    id: 'honest-bedtime',
    label: 'THE HONEST MAN',
    title: 'Bedtime',
    art: 'story-bedtime',
    after: 'honest-casing',
    campaign: 'prequel',
    pages: [
      { art: 'story/honest-bedtime-1', text: 'Home past midnight. The boys are supposed to be asleep. Remy, eight, is not.' },
      { art: 'story-bedtime', text: '"Read the one about the fox." So he does, twice, until Remy\'s breathing slows and baby Theo stops fussing in the next room.' },
      { art: 'story/honest-bedtime-3', text: 'Dana is leaning in the doorway. "You\'re working late again."\n\n"Paperwork," he says. It isn\'t a lie. Not exactly.' },
      { art: 'story/honest-bedtime-4', text: 'On the nightstand, the watch ticks. Remy reaches for it in his sleep. Elliot lets him hold it a while.' },
      { art: 'story/honest-bedtime-5', text: 'Tomorrow night: the vault.', end: true },
    ],
  },
  {
    id: 'honest-two-men',
    label: 'THE HONEST MAN',
    title: 'Two Men',
    art: 'story-monitors',
    after: 'honest-vault-2',
    campaign: 'prequel',
    pages: [
      { art: 'story/honest-two-men-1', text: 'On the way out he passes the guard station. Every monitor shows the vault.' },
      { art: 'story-monitors', text: 'On every screen, there are two of him.' },
      { art: 'story/honest-two-men-3', text: '"They\'ll say it took two men," Elliot says to nobody. "Let them."', end: true },
    ],
  },
  {
    id: 'honest-end',
    label: 'THE HONEST MAN',
    title: 'Milk',
    art: 'story-door',
    after: 'honest-milk',
    campaign: 'prequel',
    pages: [
      { art: 'story/honest-end-1', text: 'Headlights turn into the street. He has a minute, maybe less.' },
      { art: 'story-door', text: 'He hugs Remy. He hugs Theo. He presses the watch into an eight-year-old\'s hand. Nobody searches a child.' },
      { art: 'story/honest-end-3', text: 'He kisses Dana. "I\'m an honest man, and I love you."' },
      { art: 'story/honest-end-4', text: 'Then he\'s gone.' },
      { art: 'story/honest-end-5', text: 'He never came back. He never went far.', end: true },
    ],
  },
];

export const chapterAfter = (levelId: string) => CHAPTERS.find((c) => c.after === levelId);
export const chapterById = (id: string) => CHAPTERS.find((c) => c.id === id)!;
export const chaptersFor = (c: StoryCampaign) => CHAPTERS.filter((ch) => (ch.campaign ?? 'main') === c);

/** The prequel opens for the player once they've learned Dad was a thief. */
export const PREQUEL_UNLOCK_CHAPTER = 'ch4';
