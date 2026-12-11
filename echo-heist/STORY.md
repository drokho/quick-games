# Echo Heist: Story Outline

> Working draft. This is the plan the game is built from: districts, jobs, money, gear and the
> finale all hang off it. The in-game text lives in `src/game/story.ts` and level blurbs.

## The cast

| Who | Role |
|---|---|
| **Remy Cole** (16) | You. The oldest son. Since the family fell apart, sleeps in a storeroom above a laundromat. Quick hands, quicker feet. Has carried his dad's pocket watch for eight years and never once wound it. |
| **Elliot Cole** | Your dad. An insurance adjuster, as far as anyone knew. Went out for milk eight years ago and never came back. |
| **Dana Cole** | Your mom. Cashier at Holden & Rowe Bank. Convicted of stealing $2.4 million she never touched. Fourteen months into a nine-year sentence at Larkhill. |
| **Theo Cole** (9) | Your little brother. Was one year old when Dad left; doesn't remember him. In a group home across the river now. You see him Sundays through the schoolyard fence. |
| **Conrad Holden** | Director of Holden & Rowe. Runs a quiet fraud: forged loan papers, foreclosed homes, land sold on to developers. Framed your mom. |
| **Ines Okoro** | Runs the fruit stall in the covered market, and cleans the bank at night. One of the families Holden foreclosed on, years ago. Saw something the night the $2.4 million went missing. |
| **Gus Varga** | Old pawnbroker and fence behind the market. Buys what you steal, sells you gear. Doesn't ask questions. |
| **Ruth Calder** | Your mom's lawyer. Lost the trial, never stopped believing her. She'll file an appeal the moment she has proof, and the court fee. |

## The backstory (the truth, which the player uncovers in pieces)

**Eight years ago.** Elliot Cole really was an insurance adjuster. His job was making people
whole after they lost something. Working claims, he found out what Holden & Rowe was doing:
forged loan papers, families thrown out of homes they'd paid for. He couldn't prove it in court.

But he had the watch.

One night he walked into the Holden & Rowe vault and took the money back. Within a week, envelopes
of cash turned up in the mailbox of every family the bank had cheated. He didn't keep a dollar.
The vault cameras showed two men inside at the same moment, so the police said no one could have
done it alone. The second man was his echo.

That night, before he left "for milk," he stopped at the door. He hugged both boys, put his pocket
watch in eight-year-old Remy's hand (he couldn't be caught with it, and no one searches a child),
kissed Dana and said: *"I'm an honest man, and I love you."* He never came back.

Elliot was named as the suspect. Because "it took two people," the police arrested Dana as the
accomplice, but she was in the ER with a feverish Theo all night, on hospital cameras, and they
had to let her go. Dana had no idea her husband was anything but an adjuster.

**Why Dad couldn't come home:** he was a wanted man. Coming back meant prison, and it would have
reopened the case against Dana as his accomplice. Staying away was the only way to protect her.

**Holden** suspected Elliot from the start. After the arrest, Dana was fired and no one would hire
her. Then Holden came along and offered her a job at his bank, all smiles and "second chances."
Really he wanted two things: the thief's family where he could watch them, in case Elliot came
back, and a ready-made scapegoat. Seven years later, when he needed to cover a $2.4 million hole,
he took the money and put her name on it. With her old arrest on file, the jury believed it.

**Fourteen months ago** Dana went to prison. The apartment went. Theo went into care. Remy ran from
care and found a storeroom above a laundromat, where nobody asks questions.

**Dad never left the city.** He's been close the whole time, unable to come closer. Since Remy
went off on his own, a man in a camel coat has been making sure his son eats.

## The goal

Get the proof that Conrad Holden framed your mom (and what he did to all those families), get
Ruth to file the appeal, and bring your family home.

## The mystery

The game opens with the watch you've carried for eight years, the one Dad told you never to wind.
Then notes start turning up in your pockets: perfect tips in a neat, slanted hand. The first one
says *"Wind it back."* How does a stranger know about your watch? Wind it, and you rewind, and the
run you abandoned keeps going as an **echo**. The notes are dated tomorrow. The courier wears your
shoes. The handwriting is yours.

**Twist 1:** the notes come from future-you, who already tried all of this once **and failed**:
Holden spotted him at the manor and burned the books before he could reach them. Mom stayed in prison.
Future-you wound the watch back as far as it would go and started writing notes, so this time
you get one step further.

**Twist 2:** your handwriting is your dad's, because he taught you to write. Most of the notes are
from future-you, but the warning notes are from Dad. The player shouldn't be able to tell which
until the end.

**Twist 3:** the very first tip: *"The man in the camel coat. He never checks his left side."*
The man in the camel coat is Dad. He never checks his left side because he's leaving it open for
you.

## What the player learns, and when

| When | Reveal |
|---|---|
| Prologue | Dad left eight years ago "for milk." The hug, the watch, "I'm an honest man." Mom's in prison, Theo's in care. Then the note: *"Wind it back."* |
| Act I: Market | The watch works. The man in the camel coat appears, unexplained. |
| Act II: Docks | An old newspaper clipping: the "impossible" Holden & Rowe vault job, eight years ago. A blurry photo of two identical men in the vault. One is wearing Dad's coat. **Dad was a thief.** |
| Act III: Manor | Holden's study: a file on your family. He hired Mom on purpose. Ines tells you about the envelope that saved her home. **Dad gave it all back.** |
| Act IV: Vault | The handwriting is yours, and it's his. You can't tell any more who's writing which notes. |
| Finale | The camel coat steps into Holden's way. |
| Epilogue | Everything, in Dad's own words. |

## The gear rule (why story jobs are empty-handed)

Every story note ends the same way:

> **"Bring nothing. You didn't."**

The notes describe the jobs exactly as they went the first time. Change anything (carry
something the first run didn't have) and history shifts, and the evidence may not be where the
note says it is. So **story jobs are pure puzzle, with no gear**. They're the leaderboard jobs.

**Side jobs and bounties** aren't in the notes. Nobody wrote them down, so anything goes: bring
whatever Gus sells you.

The finale is the exception, and the payoff: it's the part future-you never got past, so there
are no notes for it, and no rule. *"This is where I lost. I don't know what comes next. Bring
everything."*

## The Case Board (the goal screen)

Your hideout (a storeroom above a laundromat) has a corkboard with photos, string and pinned
evidence. Every piece of evidence you find pins to it. It's the progress screen:

- **Story evidence** (required): one key piece per district, from story jobs.
- **Bonus evidence** (optional): from tip-unlocked side jobs. Makes the case stronger and unlocks
  extra scenes in the ending.
- **Ruth's fee**: she needs money to file the appeal. That's what ties side jobs and money to
  the main goal.

When the required pieces are pinned and Ruth's fee is paid, **The Big Score** unlocks.

## Act I: The Market (your turf)

Story jobs: Market Day, The Watchman, Crowded Aisle, The Strongbox. Every one needs the watch (at least one echo).

- **Prologue, "The Note":** a Sunday at the schoolyard fence. Theo asks when Mom is coming home.
  You don't have an answer. That night you find a folded note in your pocket: *"Wind it back."*
  and the man in the camel coat. For the first time in eight years, you wind the watch, so the
  very first job already uses an echo.
- **Chapter 1, "Bring Nothing"** (after Crowded Aisle): every tip has been right. The next note
  says *"Keep winding it back. Bring nothing. You didn't."* Whoever writes them has done this before.
- **Evidence: the deposit slip** (The Strongbox). A bag in a strongbox the note sends you after holds a bank
  slip with your mom's signature, but she always crossed her sevens, and this one doesn't. Forged.
- **Chapter 2, "Ines"** (after The Strongbox): you show the slip to Ines. She goes pale. She was
  cleaning that night and saw a man in a good suit in the counting room at 2 a.m. She never saw his face. "Nobody will
  believe a cleaner. Bring me proof and I'll say it in court."
- **Side jobs:** pickpocket bounties, Gus's first errands. Unlocks Gus's shop.

## Act II: The Docks (where the money went)

Story jobs: Bait, Doorstop, Crane Yard, Two Locks.

- **Evidence: the shipping manifest** (Two Locks). Twelve crates of "printed matter" shipped out
  the week after the theft, billed to Holden & Rowe and signed "C.H."
- **Chapter 3, "The Courier"** (after Crane Yard): the notes turn up in your pocket, so you sit
  up all night with your jacket hung open beside you. Someone in a black cap reaches in; you chase
  them and find only a cyan shimmer and scuffed black sneakers like yours. Pinned in the shipping office:
  an eight-year-old clipping about the impossible vault job, two identical men on camera, one in
  your dad's coat. **Dad was a thief.**
- **Side jobs:** **lockpicking** in the harbor records office (bonus evidence: the harbor log that
  matches the manifest), cargo bounties.

## Act III: The Manor (Holden's house)

Story jobs: Lights Out, The Ballroom, Two Keys, Double Guard.

- **The Ballroom:** you overhear Holden telling his partner that "the originals" are somewhere no
  one can reach: his own box, in his own vault.
- **Holden's file on your family** (Two Keys): Dad's photo, cut from the same clipping, Mom's job
  application, and a note in Holden's hand next to her hiring date: *"Keep her close."*
- **Ines and the envelope:** back at the market, Ines tells you how an envelope of cash saved her
  home eight years ago. **Dad gave it all back.**
- **Evidence: the box number and key** (Two Keys). In the study: safe-deposit box 1147, and a wax
  impression of the key.
- **Chapter 4, "The Handwriting"** (after Double Guard): the handwriting is yours, and you
  remember who taught it to you. And a new note,
  shakier than the rest: *"Last time he saw me here. He burned everything before I could reach it.
  He doesn't see you this time. Promise me."*
- **Side jobs:** **safe cracking** on Holden's wall safe (bonus evidence: a private ledger page),
  "Ghost" bounties (never be seen) that echo the note's warning.

## Act IV: The Vault (Holden & Rowe Bank)

Story jobs: The Lobby, Twin Doors, The Vault. These are prep: casing the bank before the gala.

- **The Lobby:** copy the guard rota.
- **Twin Doors:** map the service tunnels under the bank.
- **Evidence: the gala plan** (The Vault). The night-deposit vault holds the plan for Founders'
  Night, when the boxes come out of the wall for the yearly audit, and box 1147 is reachable for
  one hour.
- **Side jobs:** **security panel** jobs (bonus evidence: alarm logs showing Holden's own code was
  used the night of the theft).
- **Chapter 5, "No More Notes":** the last note isn't a tip. *"This is where I lost. I don't know
  what comes next. Bring everything."*

## The Big Score: Founders' Night

The finale. Off the leaderboard, gear allowed. A multi-stage job on the night of the bank's
charity gala:

1. **The Service Door**: in with the catering staff (a waiter's jacket from the staff locker,
   **lockpick**).
2. **The Security Office**: kill the alarm (**security panel**). Lock the night guard in his own
   supply closet.
3. **Holden's Office**: the executive floor; the vault-lift key is in his desk safe (**safe**).
4. **The Vault Stairs**: the last guard before the boxes, and the vault gate (**lockpick**). Then
   Holden spots you, exactly how future-you failed last time, and a man in a camel coat steps
   into his path and makes a scene in front of the whole gala and the press. Dad gets himself
   arrested on purpose, so you can get to the box.
5. **Box 1147** (**safe cracking**, one try): four locks, all four echoes. Inside: the real books,
   the forged loan files, every transfer signed in Holden's hand. Proof of the frame, and of what
   Dad was fighting. Then the way out.

## Epilogue: "Same Time Next Loop"

- Ruth files the appeal. Ines testifies. Holden is arrested at his own front door.
- Your mom walks out of Larkhill. Theo runs the whole length of the parking lot.
- One by one, the families from the envelopes come forward for Dad. (Exactly how his story ends,
  short sentence or cleared, is still open.) Then he's home.
- Last scene: the kitchen table, all four of you. You write the first note: *"The man in the camel
  coat. He never checks his left side."* Dad reads it over your shoulder, smiles, and reaches for
  his coat. He has a kid to go feed. Then you wind the watch back.

## Money

Stolen loot is cash. Spend it on:

- **Ruth's fee** (the gate to the finale).
- **Gear from Gus** (side jobs and the finale only): smoke bomb (blinds a guard for 3 turns),
  noisemaker (lures a guard), soft shoes, lockpick (one door, no plate), and more.
- **Tips** that unlock hidden evidence side jobs.
- **The hideout**: starts as a bare storeroom with a mattress on the floor. Upgrade it: a lamp, a
  desk for the Case Board, a bunk for when Theo visits.
- **Looks**: jackets, gaiter colors and patterns.
- **Money for Theo** (small story scenes on Sundays).

## Echo rules (unchanged)

The watch rewinds **you**, not the time you already spent. The run you abandoned carries on as an
**echo**, repeating every step exactly.

- **An echo is real enough to matter.** It can stand on a plate, hold a door, or catch a guard's
  eye.
- **An echo can't keep anything.** Only the run you finish keeps the loot.
- **A guard's grab ends an echo.**
- **Getting caught isn't wasted.** Wind it back, and that run becomes your bait.
- **The watch can only hold so many echoes.** Each act teaches you to hold one more.
