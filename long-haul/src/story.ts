// The story, "Halfway Home". Old Faithful was Grandpa Joe's truck. From week 2 Mom sends his old logbook; its missing pages
// were left with friends along the road. Act 1 (this file): find 4 pages and follow them to Halfway, Kansas, where his
// trucking company, Halfway Freight, used to be. Act 2: rebuild the town (STAGES), one building at a time, by hauling
// supplies there ("For Halfway" loads). Act 3 (reopening the company) comes later.
// Each goal: city = reach that hub, look = pull over at that lookout, town = drive through that town,
// build = finish that rebuild stage (deliver its pallets to Halfway, hub HFW).

export type Goal = { city?: string; look?: string; town?: string; build?: number; hub?: string; text: string; hint: string };
export type Page = { n: number; icon: string; title: string; scene: string; date: string; page: string; after: string; stars: number; act?: number; town?: number; cash?: number };
export type Stage = { id: string; icon: string; name: string; need: Record<string, number>; perk: string; short: string };

// Act 2: what Halfway rebuilds, in order. need = pallets of each good delivered to Halfway.
export const STAGES: Stage[] = [
  { id: 'diner', icon: '🍳', name: "Rosa's Diner", need: { lumber: 8, frozen: 6 }, short: 'Sleep free', perk: "Rosa's spare room: sleep in Halfway for free." },
  { id: 'fuel', icon: '⛽', name: 'The fuel stop', need: { steel: 8, chem: 6 }, short: 'Cheap diesel', perk: 'Diesel costs 25% less in Halfway.' },
  { id: 'garage', icon: '🔧', name: 'The garage', need: { auto: 8, mach: 6 }, short: 'Free repairs', perk: 'Free repairs: your rig is fixed up to 100% every time you stop in Halfway.' },
  { id: 'school', icon: '🏫', name: 'The school', need: { paper: 8, furn: 6, elec: 4 }, short: 'Pride pay', perk: 'Town pride: "For Halfway" loads pay 25% more.' },
  { id: 'park', icon: '🌳', name: 'The park and water tower', need: { lumber: 8, dry: 8 }, short: 'Feels like home', perk: 'Halfway feels like home: stopping there fills the family meter.' },
];

// goals by the number of pages you have (the goal leads to the next page)
export const STORY_GOALS: Record<number, Goal> = {
  1: { city: 'AMA', text: 'Find June at the Cactus Cafe in Amarillo, TX', hint: 'Drive to Amarillo (end a trip there or pass through).' },
  2: { look: 'raton', text: 'Pull over at Raton Pass', hint: 'Raton Pass is a lookout on I-25 at the Colorado / New Mexico line. Drive past it and pull over.' },
  3: { city: 'MEM', text: "Find Walt's garage in Memphis, TN", hint: 'Drive to Memphis (end a trip there or pass through).' },
  4: { city: 'HFW', text: 'Take the sign home to Halfway, KS', hint: 'Halfway is a small town on US-50 between Wichita and Dodge City, Kansas. Drive through it or end a trip there (a route from Wichita to Denver on US-50 goes right past it).' },
  // Act 2: the game fills in the text with the pallets still needed
  6: { build: 0, hub: 'HFW', text: '', hint: 'Look for 🏗️ For Halfway loads on the load boards of cities that make what the town needs, and deliver them to Halfway.' },
  7: { build: 1, hub: 'HFW', text: '', hint: 'Look for 🏗️ For Halfway loads on the load boards of cities that make what the town needs, and deliver them to Halfway.' },
  8: { build: 2, hub: 'HFW', text: '', hint: 'Look for 🏗️ For Halfway loads on the load boards of cities that make what the town needs, and deliver them to Halfway.' },
  9: { build: 3, hub: 'HFW', text: '', hint: 'Look for 🏗️ For Halfway loads on the load boards of cities that make what the town needs, and deliver them to Halfway.' },
  10: { build: 4, hub: 'HFW', text: '', hint: 'Look for 🏗️ For Halfway loads on the load boards of cities that make what the town needs, and deliver them to Halfway.' },
};

export const PAGES: Page[] = [
  { n: 1, icon: '📦', title: 'A package from Mom',
    scene: `<p>A package is waiting for you at the front desk. It's from Mom!</p>
      <p class="note">"I was cleaning out the attic and found Grandpa Joe's old logbook, from all his years driving <b>Old Faithful</b>. Most of the pages fell out long ago. He used to leave them with friends along the road. He said it was so the road would remember him. Here's the first one. Maybe you can find the rest? Love, Mom"</p>`,
    date: 'May 3, 1974',
    page: `Bought her today. A used rig with a cranky starter and a big heart. I'm calling her Old Faithful, because she'd better be. First load: cattle feed to Amarillo. June at the Cactus Cafe makes the best pecan pie on Route 66. I'll leave the next page with her.`,
    after: `The Cactus Cafe in Amarillo. Is it still there?`, stars: 2 },
  { n: 2, icon: '🥧', title: 'The Cactus Cafe',
    scene: `<p>The Cactus Cafe is still here, with the same red stools and a pie case by the door. The owner, June's granddaughter, looks at your truck out the window and gasps.</p>
      <p class="note">"Is that Old Faithful? Grandma June kept something for Joe behind the register for fifty years. She always said somebody would come for it." She hands you a yellowed page, and a slice of pecan pie on the house.</p>`,
    date: 'August 12, 1976',
    page: `Fourteen hours on the road and the old girl climbed every hill. Whenever I head north I pull over at Raton Pass, right on the Colorado line. You can see where the Santa Fe Trail wagons came through. Best view in the West. I drew it on the next page.`,
    after: `Raton Pass. Next time you're out that way, pull over and look.`, stars: 2 },
  { n: 3, icon: '🏔️', title: 'Raton Pass',
    scene: `<p>You walk to the railing at Raton Pass. Carved into the old wooden post, worn smooth: <b>J.M. 1976</b>. Grandpa stood right here.</p>
      <p>You hold the logbook up to the view. The wind flips the pages, and two pages that were stuck together for years peel apart. One is a pencil drawing of this exact view. The other is a new page!</p>`,
    date: 'October 2, 1979',
    page: `Old Faithful blew a hose outside Memphis. My buddy Walt fixed her for a plate of barbecue and wouldn't take a dime. Walt keeps my spare parts and my spare pages. Best mechanic on the Mississippi, and the best friend a trucker could have.`,
    after: `Walt in Memphis. Is he still turning wrenches?`, stars: 2 },
  { n: 4, icon: '🔧', title: "Walt's garage",
    scene: `<p>Walt's garage is still open. Walt is ninety now, sitting in a folding chair by the door. He squints at you, then at your truck, and slowly stands up.</p>
      <p class="note">"Well, I'll be. You've got Joe's eyes." He gives Old Faithful a full tune-up for free ("for old times' sake"), then takes a page and a long wooden crate from his shelf.</p>`,
    date: 'June 30, 1988',
    page: `The new interstate opened and nobody drives through Halfway anymore. We closed the Halfway Freight depot today. Rosa cried. I did too. Someday somebody ought to bring that town back.`,
    after: `"Halfway Freight was your grandpa's company," Walt says. "He gave me the old sign to keep. I think it's time it went home. Halfway is on US-50 in Kansas, between Hutchinson and Dodge City."`, stars: 2 },
  { n: 5, icon: '🏚️', title: 'Halfway, Kansas',
    scene: `<p>The sign says <b>HALFWAY, KS · POP. 212</b>. Boarded windows, a dusty water tower, a gas station with no pumps. On a weedy lot by the highway stands an empty frame where a sign used to hang.</p>
      <p>You unload Walt's crate and lift out the old sign: <b>HALFWAY FREIGHT</b>, in faded red letters. It fits the frame perfectly.</p>
      <p class="note">The door of the only open building, a diner, swings open. A woman in an apron walks over and puts her hand on the sign. "Joe's sign. And Joe's truck." She smiles at you. "I'm Rosa. Your grandpa and I ran this place together, a long time ago. This town needs a lot of help. But you know what? It feels like today things might start turning around."</p>`,
    date: '',
    page: '',
    after: `<b>Chapter 1 done!</b> You found Halfway. Rosa says she'll call you soon. She has a plan.`, stars: 10, act: 1 },
  // ---- Act 2: bringing Halfway back (town = how many buildings are done in the picture)
  { n: 6, act: 2, town: 0, icon: '📞', title: 'A call from Rosa',
    scene: `<p>Your phone buzzes. It's Rosa, calling from the diner in Halfway.</p>
      <p class="note">"Guess what? Last night we had a town meeting. Eleven people came! That's the most folks in this diner since 1988. We made a list of what Halfway needs to come back to life: my diner fixed up, a fuel stop, a garage, the old school, and the park.</p>
      <p class="note">We can't do it without supplies, and nobody hauls out here anymore. Except you. I put the word out, so cities all over will post loads <b>For Halfway</b>. No clock on those, sugar. Bring them when you can."</p>`,
    date: '', page: '',
    after: `Halfway is a stop now: you can end a trip there and pick up its loads too. Every pallet you bring helps rebuild the town.`, stars: 2 },
  { n: 7, act: 2, town: 1, icon: '🍳', title: "Rosa's Diner reopens",
    scene: `<p>New floorboards, a shiny freezer, fresh paint. The neon sign buzzes, flickers... and lights up: <b>ROSA'S</b>. Farmers from down the road fill the red stools, and the smell of peach cobbler drifts across the highway.</p>
      <p>While fixing the old counter, Rosa finds an envelope taped underneath. "Joe's handwriting," she whispers, and hands you a logbook page.</p>`,
    date: 'July 4, 1981',
    page: `Rosa's peach cobbler won the county fair again. I told her she should sell it at every truck stop from here to Denver. She said, "Joe, people should come to Halfway for it. That's the whole point." She's right. She usually is.`,
    after: `Next up: the fuel stop. Without fuel, trucks won't stop in Halfway.`, stars: 4, cash: 500 },
  { n: 8, act: 2, town: 2, icon: '⛽', title: 'The pumps are back',
    scene: `<p>New tanks are in the ground and the old pumps are polished up. A pickup pulls in, then a tractor, then a big rig from Colorado. Halfway is on the map again!</p>
      <p>The first fill-up is yours, on the house. Tucked in the old cash drawer is another page.</p>`,
    date: 'March 9, 1983',
    page: `Blizzard on US-50. Eleven trucks stuck in Halfway for three days. Rosa cooked for everybody, and we slept in the depot on pallets of feed. Best party this town ever had. Nobody wanted to leave when the plows came.`,
    after: `Next up: the garage. Walt says he knows just the mechanic.`, stars: 4, cash: 500 },
  { n: 9, act: 2, town: 3, icon: '🔧', title: 'The garage opens',
    scene: `<p>A young mechanic in a Memphis ball cap rolls up the big garage door. It's <b>Marcus</b>, Walt's grandnephew. "Uncle Walt said if I wanted to learn from the best, I should fix trucks where Joe Miller hauled them. So here I am."</p>
      <p>On the pegboard, behind an old wrench, hangs a folded page.</p>`,
    date: 'May 20, 1985',
    page: `Walt drove up from Memphis just to teach the Halfway kids how an engine works. Little Maria asked more questions than all the boys put together. Walt says she'll run a garage someday. I believe it.`,
    after: `Next up: the school. Families are starting to move back, and their kids need a place to learn.`, stars: 4, cash: 750 },
  { n: 10, act: 2, town: 4, icon: '🏫', title: 'The school bell rings',
    scene: `<p>The old brick school has new desks, new books and new computers. On the first morning the bell rings and fourteen kids run up the steps.</p>
      <p>That afternoon they paint a big sign on the wall: <b>THANK YOU, OLD FAITHFUL!</b> The teacher gives you a page the kids found in a dusty desk.</p>`,
    date: 'January 15, 1986',
    page: `Drove the school bus this winter while Pete's leg healed. Twenty kids singing every song they know, twice. Louder than Old Faithful's engine. A town is only as alive as its kids are happy.`,
    after: `Last one: the park and the old water tower. Then Halfway will really be back.`, stars: 4, cash: 750 },
  { n: 11, act: 2, town: 5, icon: '🎉', title: 'Halfway is back!',
    scene: `<p>The park has new benches, a playground and a stage. Up on the water tower, fresh blue letters spell <b>HALFWAY</b>. The whole town throws a party. There's music, cobbler and even fireworks.</p>
      <p>The sign by the highway gets a new number: <b>POP. 486</b>. Rosa climbs the water tower ladder and comes back down with a little tin box. Inside are a rusty key and the very last page.</p>`,
    date: 'December 31, 1990',
    page: `Last page in this book. If anybody ever wants to open Halfway Freight again, the depot key is in the box on the water tower ladder. Old Faithful knows the way. Keep on trucking. Love, Grandpa Joe.`,
    after: `<b>Chapter 2 done!</b> You rebuilt Halfway. The key fits the old Halfway Freight depot. Reopening Grandpa's company is the next chapter, coming in a future update.`, stars: 10, cash: 2500 },
];
