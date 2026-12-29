// WHAT IS KNOWN ABOUT EACH MONSTER: the pages of field notes that can be found about it, and the
// device a scientist at camp builds against it. Plain data; imports nothing.
//   LORE[<monster id>] = { name, device (an id from DEVICES in world/devices.js), pages: [text, ...], built (the card when the device is made) }
// To give a new monster its page and device: add it here (and its device to DEVICES). The page a
// level's chests hold is always about the next monster the campaign will bring that you have not
// met; when there is none left it is one of STORY (by level id, then `more` in order).
export const LORE = {
  leviathan: {
    name: 'the leviathan', device: 'noise',
    pages: [
      'The leviathan has no eyes that I can find. It turned toward the generator, then toward my boots, then toward nothing at all when I stood still. The leviathan hunts sound. Whatever is loudest is what it wants.',
      'We threw a can of bolts down the slope. The leviathan went for the can and sat on it, deaf to us, for about as long as the rattle lasted. A few seconds. Enough to move.'
    ],
    built: 'has turned the notes on the leviathan into noisemakers: throw one and it goes for the rattle.'
  },
  tracker: {
    name: 'the tracker', device: 'sweep',
    pages: [
      'There is a second kind out by the lake. Narrower. Faster. We call it the tracker. It ignored the generator and it ignored us shouting. The tracker went up and down our ski tracks like a dog on a scent. It is not listening. The tracker is reading the snow.',
      'We tested the tracker. Walked a loop, then watched from the roof. The tracker followed the loop exactly, slower where the prints were old. Where Petra crossed bare ice it stopped and circled, lost. Standing still does nothing against the tracker: the trail is already laid.',
      'If the tracker follows prints, take the prints away. A weighted mat dragged behind you fills them in as you go. A blower motor and a relay would do the job. I have drawn the design up. Someone get this page to the camp.'
    ],
    built: 'read the pages about the tracker and built a TRAIL SWEEPER. It wipes your tracks and you leave none for 20 seconds: the tracker loses your trail. It also throws snow behind you, and a leviathan chasing you slows down for 4 seconds.'
  },
  lurker: {
    name: 'the lurker', device: 'ping',
    // (one page: only the level before its first one can hold it)
    pages: [
      'Far shore, day 2. Ilse dug at a drift for the supply cache and the drift opened. A third kind: pale, broad, all mouth. We call it the lurker. It was not hunting anything. The lurker had been lying there shaped like every other bump on the slope, and it struck when she stood on it. Lurkers do not listen and they do not follow: they feel footfalls. Kaya crept past one and it never stirred; I walked past and it had my boot. A lurker rears first. Turn aside. The live ones breathe: watch the bumps. A hard thump on the ground makes every one of them flinch. Build something that thumps.'
    ],
    built: 'read the pages about the lurker and built a GROUND PINGER. It thumps the snow. Leviathans near you stop to listen for 3 seconds, and lurkers near you show themselves for 40.'
  }
};
export const STORY = {
  'level-1': 'Day 3. The drilling woke something. The cores came up warm. Ansel says that is impossible and keeps saying it. We are shutting the rig down tonight.',
  'level-2': 'The road crew say the snow moved under the grader. Not a slide: it went uphill. Hank laughed at them. He is not laughing now that the truck is under two metres of snow.',
  'level-3': 'Patrol log. Dogs will not go past the top station. Found the east fence pushed over from below. Locking the sleds in the garage until someone tells us what is going on.',
  'level-4': 'The things under the snow do not come up through the ice. I have watched for two nights. The leviathan slows down under the ice, as if it cannot hear well through it. The lake is the safest place on this mountain, and the coldest.',
  'level-5': 'Last entry. The things in the cocoons are alive. Warm. Breathing. They are not being eaten. They are being kept. I do not want to think about what for. If you find this, get them out.',
  more: [
    'The weather service says the storm will not move. It has sat on this mountain for four days. Storms do not do that.',
    'Count your people at every door. Count them again when you leave.'
  ]
};

// What someone says when they come out of a cocoon (world/cocoons.js), and afterwards at camp (meta/workshop.js).
// One line each, never explained: the story's seed (see "Story plan" in CLAUDE.md). A kind of person always says the same one.
export const HEARD = ['I could still hear them.', 'It was never quiet in there.', 'They were all listening.', 'I can still hear them.'];
export const heardLine = type => HEARD[[...String(type)].reduce((n, ch) => n + ch.charCodeAt(0), 0) % HEARD.length];
