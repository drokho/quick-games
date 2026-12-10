"""Builds prompts.json: one entry per story page that needs a newly painted illustration.
Run: python3 tools/story-art/build_prompts.py && python3 tools/story-art/gen.py"""
import json, os

A = 'public/assets/art/'
REMY = 'Remy, a lean 16-year-old boy in a black baseball cap, black hoodie, dark jeans and black sneakers, a dark gaiter mask around his neck (the same boy as in the reference images)'
REMY_R = [A + 'title.jpg', A + 'story-note.jpg']
EP = 'Elliot, a kind-faced man in his mid-thirties with short brown hair and light stubble (the same man as in the reference images)'
EP_R = [A + 'story-elliot.jpg', A + 'story-bedtime.jpg']
EN = 'Elliot, a man in his early forties with short brown hair greying at the temples and stubble, wearing a long camel overcoat (the same man as in the reference images)'
EN_R = [A + 'story-camel.jpg', A + 'story-kitchen.jpg']
DANA = 'Dana, a woman in her thirties with shoulder-length brown hair'
DANA_R = [A + 'story-door.jpg']
THEO = 'Theo, a skinny 9-year-old boy with short dark hair'
HOLDEN = 'Conrad Holden, a silver-haired bank director in his sixties, expensive dark suit, cold polished face'
HOLDEN_R = [A + 'story-camel.jpg']
INES = 'Ines Okoro, a Black woman in her fifties with short greying hair and a cardigan (the same woman as in the reference image)'
INES_R = [A + 'story-ines.jpg']
RUTH = 'Ruth Calder, a white woman lawyer in her late fifties, grey hair in a loose bun, reading glasses, dark blazer'
WATCH = 'a plain brass pocket watch (simple, no ornament)'

P = {}
def p(id, prompt, refs):
    P[id] = {'id': id, 'prompt': prompt, 'refs': list(dict.fromkeys(refs))[:4]}

# prologue
p('prologue-1', f'Flashback, eight years ago: a narrow apartment hallway at night lit by a warm ceiling lamp. A father in a navy wool coat kneels at the front door and hugs an 8-year-old boy in pajamas and a baby held in his arm, eyes closed, holding them tight as if memorizing them. Mother blurred in the background.', [A+'story-door.jpg', A+'story-bedtime.jpg'])
p('prologue-2', f'Close-up, flashback: a man\'s hand in a navy coat sleeve pressing {WATCH} into the small open palm of an 8-year-old boy, in a dim apartment hallway with warm lamplight, a woman softly out of focus behind them.', [A+'story-door.jpg', A+'story-watch.jpg'])
p('prologue-3', f'{REMY}, sleeping rough in a sheltered doorway under a railway bridge at night, curled up on flattened cardboard with his hood up, rain falling past a streetlamp, grey city.', REMY_R)
p('prologue-4', f'A grey Sunday afternoon at a schoolyard chain-link fence. {REMY} stands outside the fence; on the other side {THEO} in a too-big jumper presses his fingers through the wire, looking up at him with a question. Seen from the side, both faces visible, melancholy.', REMY_R + [A+'story-larkhill.jpg'])
p('prologue-6', f'Moody still life: a small folded paper note lying on wet cobblestones in a dim covered market at night under a single hanging lamp, iron-and-glass roof above, shadowy empty aisle leading away into darkness. Mysterious.', [A+'story-note.jpg', A+'story-watch.jpg'])
# ch1
p('ch1-1', f'A crowded covered market at night, warm hanging lamps. {REMY} brushes past a man in a camel coat and slips a small coin pouch out of his left coat pocket, unnoticed, smooth and quick.', REMY_R + [A+'story-camel.jpg'])
p('ch1-3', f'{REMY} sits alone on a rooftop ledge at night above a rain-wet city, holding {WATCH} in both hands, thumb and finger on the crown, winding it for the first time. A faint cyan glow seeps from the watch onto his face. Tense, quiet.', REMY_R + [A+'story-watch.jpg'])
p('ch1-4', f'A narrow market alley at night. {REMY} stands catching his breath while a translucent glowing cyan ghost-echo of himself, identical, sprints past him repeating his earlier run, motion trail fading behind it.', REMY_R)
p('ch1-5', f'Close-up still life: {WATCH}, closed, resting on top of a small folded paper note on a rough wooden crate, warm lamplight, a faint cyan glint on the brass, dark background.', [A+'story-watch.jpg'])
# ch2
p('ch2-1', f'Close-up on a wooden crate in a dim warehouse: {REMY}\'s hands in black gloves open a canvas bank money bag. It is empty except for a single small paper bank deposit slip. Flashlight beam, disappointment.', REMY_R + [A+'story-watch.jpg'])
p('ch2-2', f'Extreme close-up under a desk lamp: a magnifying glass held over a small pale bank deposit slip, magnifying a single looping ink signature stroke; the slip carries only faint printed boxes and lines, nothing readable. A gloved fingertip beside it. Scrutiny, suspicion.', [A+'story-file.jpg'])
p('ch2-4', f'Flashback at two in the morning: seen from a dark bank corridor through a half-open door with a cleaner\'s mop bucket in the foreground, {HOLDEN} sits alone in a counting room at a table stacked with bundles of cash under a green banker\'s lamp.', HOLDEN_R + [A+'story-records.jpg'])
p('ch2-5', f'{INES} at her fruit stall by the covered market gate at dusk, leaning close across the crates of apples and oranges, speaking low and serious to {REMY}, her hand on his arm. Determined.', INES_R + REMY_R[:1])
p('ch2-6', f'Close-up still life: a small paper bank deposit slip (no legible writing) lying next to a worn small photograph of a smiling woman with shoulder-length brown hair, on a wooden fruit crate, lamplight.', [A+'story-ines.jpg', A+'story-file.jpg'])
# ch3
p('ch3-1', f'Night docks in fog: {REMY} crouches behind stacked wooden crates, watching an empty iron bollard under a sodium streetlamp, cranes looming in the mist. Patient stakeout.', REMY_R + [A+'story-courier.jpg'])
p('ch3-3', f'An empty wet brick alley at dawn, pale blue light. {REMY} stands at the entrance, staring at a faint cyan shimmer hanging in the air ahead of him, fading like breath on glass. Eerie, quiet.', REMY_R + [A+'story-courier.jpg'])
p('ch3-4', f'Close-up at ground level: a pair of black sneakers on wet cobblestones, the left toe scuffed, and next to them a faint glowing cyan footprint of the same shoe. Moody dawn light.', [A+'story-courier.jpg', A+'title.jpg'])
# ch4
p('ch4-1', f'A cramped dockside shipping office at night, crates stacked behind. {REMY} holds a small flashlight over a cluttered desk, reading a shipping manifest on a clipboard (no legible text).', REMY_R + [A+'story-clipping.jpg'])
p('ch4-3', f'An old grainy black-and-white security-camera photograph filling the frame: inside a bank vault with a huge round vault door, two identical men in dark coats standing at the same moment. Grainy, blurry, film grain, yellowed paper edges. No text.', [A+'story-clipping.jpg', A+'story-monitors.jpg'])
p('ch4-4', f'Warm flashback memory: a little boy of about five hiding inside a father\'s open navy wool coat, giggling, peeking out; the coat\'s left pocket torn. The father laughing, his face partly out of frame. Soft golden light.', [A+'story-door.jpg', A+'story-bedtime.jpg'])
p('ch4-5', f'Flashback: an apartment front door at night half open, a man in a navy coat walking out into a dark stairwell, seen from behind; in the foreground an 8-year-old boy in pajamas watches from the hallway. Lonely, final.', [A+'story-door.jpg', A+'story-bedtime.jpg'])
p('ch4-6', f'Still life on an old desk under a brass lamp: a blank clipboard of papers covered only in faint grey ruled lines, and a yellowed curled scrap of old newsprint showing just a grainy photo of two dark figures, with {WATCH} resting on top. The papers carry no printed words at all.', [A+'story-clipping.jpg', A+'story-watch.jpg'])
# ch5
p('ch5-1', f'A dark wood-panelled study in a mansion at night, a green banker\'s lamp. {REMY} stands at a small square steel wall safe set into the wood panelling at chest height behind a swung-aside oil painting, its little door open, pressing a small brass key into a tin of soft wax, by flashlight.', REMY_R + [A+'story-file.jpg'])
p('ch5-2', f'Close-up: black-gloved hands lifting a thick manila folder out of an open wall safe in a dark wood-panelled study, green lamplight.', [A+'story-file.jpg'])
p('ch5-4', f'Flashback: in a marble bank lobby, {HOLDEN} smiles warmly but with cold eyes as he shakes hands with {DANA}, who looks hopeful and grateful, offering her a job. Subtle menace.', HOLDEN_R + DANA_R)
p('ch5-5', f'Close-up: an open manila folder on a desk with a small shakily handwritten paper note tucked inside (illegible), and in the background a marble fireplace with papers burning. Dark, ominous.', [A+'story-file.jpg'])
p('ch5-6', f'Close-up still life: a small brass safe-deposit key lying beside its crisp impression pressed into a tin of soft wax, on a dark polished wood desk under a green banker\'s lamp.', [A+'story-file.jpg'])
# ch6
p('ch6-1', f'The covered market at night after closing, shutters half down. {INES} sits on an upturned crate beside her stall, quiet, looking down; {REMY} sits on a crate opposite her.', INES_R + REMY_R[:1])
p('ch6-2', f'Flashback, eight years ago, morning: {INES}, younger, on the steps of a small terraced house, opening her mailbox and finding a thick plain envelope stuffed with cash, hand on her mouth in shock.', INES_R)
p('ch6-3', f'Under a market lamp, {INES} looks with a knowing gaze at {WATCH} lying in the open palm of {REMY}. Close two-shot.', INES_R + REMY_R[:1])
p('ch6-5', f'Warm flashback: a kitchen table at night under a lamp, a father\'s large hand over a small boy\'s hand holding a pencil, teaching him to write on lined paper. Tender. Faces partly visible, the father is {EP}.', EP_R)
# ch7
p('ch7-1', f'A steel night-deposit vault lit by a flashlight: {REMY} studies an unfolded architectural floor plan of a grand banquet hall (lines only, no text) spread on a steel drawer.', REMY_R + [A+'story-gala.jpg'])
p('ch7-2', f'Inside a bank vault room: a wall of safe-deposit boxes, every box pulled out and stacked on rolling steel carts, one single box set apart on a table under a spotlight. Quiet, expectant.', [A+'story-gala.jpg', A+'story-monitors.jpg'])
p('ch7-3', f'A cluttered lawyer\'s office at night, files everywhere: {RUTH} reads a stack of papers intently under a desk lamp, while {REMY} waits across the desk.', REMY_R[:1] + [A+'story-records.jpg'])
p('ch7-4', f'Dawn on a rooftop above the grey city: {REMY} stands alone holding an unfolded small paper note, the wind tugging at his hoodie, looking out at the skyline. Uncertain.', REMY_R)
p('ch7-5', f'Exterior at night: the grand neoclassical stone facade of an old bank, its tall windows glowing gold, a red carpet and limousines arriving for a charity gala, rain-slick street. No signage text.', [A+'story-gala.jpg'])
# finale-intro
p('finale-intro-1', f'A dim courthouse clerk\'s counter: {RUTH} slides a thick bundle of legal papers across the counter, a rubber stamp beside it. Resolute.', [A+'story-records.jpg'])
p('finale-intro-3', f'A small hideout storeroom at night: {REMY} kneels by a table laid with heist gear (rope, gloves, small tools, flashlight), holding {WATCH}, alone, no notes. Determined.', REMY_R + [A+'story-watch.jpg'])
p('finale-intro-4', f'Still life: an open black duffel bag full of heist gear (coiled rope, crowbar, flashlight, gloves, lockpicks) on a concrete floor, with {WATCH} resting on top. Dramatic lamplight.', [A+'story-watch.jpg'])
# finale-coat
p('finale-coat-1', f'A marble service stairwell under a grand bank: {REMY} on the stairs with a heavy bag on his shoulder freezes as the door at the top opens, {HOLDEN} in a tuxedo standing in the light, staring straight down at him.', REMY_R[:1] + HOLDEN_R)
p('finale-coat-2', f'A single continuous painting, head-and-shoulders close-up of {REMY} on a dim marble stairwell, mask pulled down, frozen with deja vu, eyes wide; a faint translucent cyan ghost of his own face overlapping slightly offset beside him, like a memory of last time. Dark stairwell background fills the whole frame.', REMY_R)
p('finale-coat-4', f'Medium close-up at a black-tie gala, blurred guests and camera flashes behind: {EN}, seen from behind, turns his head to look back over his right shoulder straight at the viewer; his face clearly visible, a sad warm look of recognition. Spilled champagne glasses glinting.', EN_R)
p('finale-coat-5', f'Seen from behind: {REMY} runs down a marble vault corridor with a bag over his shoulder toward an open steel gate and a lit room of safe-deposit boxes.', REMY_R + [A+'story-gala.jpg'])
# epilogue
p('epilogue-1', f'Morning at the front door of a grand townhouse: {HOLDEN}, in shirtsleeves, being handcuffed by two police officers on his own front steps, neighbours watching.', HOLDEN_R)
p('epilogue-2', f'A wood-panelled courtroom: {INES} on the witness stand, speaking firmly; the gallery is packed with ordinary families, working people, watching.', INES_R)
p('epilogue-3', f'A grey overcast morning: the tall chain-link gate of a prison slides open and {DANA}, in plain clothes with a small bag, walks out into the empty parking lot, squinting at the sky.', [A+'story-larkhill.jpg'] + DANA_R)
p('epilogue-5', f'A wood-panelled courtroom: {EN} stands before the judge\'s bench, hands open, telling the truth; behind him the gallery is packed with families.', EN_R)
# epilogue-2
p('epilogue-2-1', f'Two years later, a small warm apartment kitchen at dinner: four people around a real kitchen table: Remy, 18, without cap; Theo, 11; their mother Dana; and their father Elliot with greying hair. Laughter, plates, warm lamplight.', [A+'story-kitchen.jpg', A+'story-larkhill.jpg', A+'story-door.jpg'])
p('epilogue-2-2', f'Late at night in a small dark apartment, everyone asleep: {REMY} (no cap, 18) sits alone at the kitchen table under one lamp with a pen and a small scrap of paper, thinking.', [A+'story-kitchen.jpg'] + REMY_R[:1])
p('epilogue-2-3', f'Extreme close-up: a hand writing with a pen on a small scrap of paper in neat slanted strokes (illegible), {WATCH} lying beside it, warm lamplight.', [A+'story-kitchen.jpg', A+'story-watch.jpg'])
p('epilogue-2-5', f'Close-up: two hands winding {WATCH}, a bloom of soft cyan light spilling from it into the dark room.', [A+'story-watch.jpg', A+'story-kitchen.jpg'])
# honest-intro
p('honest-intro-1', f'Eight years ago, daytime: {EP}, in shirt and tie, sits at a cluttered insurance office desk, listening kindly to a worried couple across from him. Grey window light.', EP_R)
p('honest-intro-3', f'A rainy street: {EP}, in a navy coat, stands in front of a small house with boarded windows, a family\'s furniture piled on the wet lawn. Helpless.', EP_R + [A+'story-door.jpg'])
p('honest-intro-4', f'Night, a dark kitchen: {EP} sits alone holding {WATCH} open in his palm, studying it, lamplight on his face. Secretive.', EP_R + [A+'story-watch.jpg'])
p('honest-intro-5', f'Still life: {WATCH} lying on a stack of insurance claim folders on a desk, under a lamp. Quiet, principled.', [A+'story-elliot.jpg', A+'story-records.jpg'])
# honest-412
p('honest-412-1', f'Night: {EP} sits at a kitchen table under a hanging lamp, his coat over the chair, reading a thick file with a grim face.', EP_R + [A+'story-records.jpg'])
p('honest-412-3', f'A massive round steel bank vault door, closed, in a dark marble vault antechamber, a thin line of light at its seam. Imposing.', [A+'story-gala.jpg', A+'story-monitors.jpg'])
# honest-bedtime
p('honest-bedtime-1', f'Past midnight: {EP} comes in through the apartment front door, tired; down the hallway an 8-year-old boy in pajamas peeks from his bedroom door, wide awake.', EP_R)
p('honest-bedtime-3', f'A child\'s bedroom at night: {DANA} leans in the doorway, arms folded, a tired fond look; {EP} sits on the edge of the bed with a picture book, glancing back at her.', EP_R + DANA_R)
p('honest-bedtime-4', f'Close-up: an 8-year-old boy asleep in bed, his small hand holding {WATCH} on the pillow, his father\'s hand resting on the quilt, nightstand lamp glow.', [A+'story-bedtime.jpg', A+'story-watch.jpg'])
p('honest-bedtime-5', f'Night exterior: the grand stone facade of an old bank, dark windows, across a wet empty street a lone man in a navy coat watches from the shadows.', [A+'story-gala.jpg', A+'story-elliot.jpg'])
# honest-two-men
p('honest-two-men-1', f'A bank guard station at night: {EP}, in a dark coat, walks quietly past a dozing security guard and a wall of glowing monitors.', EP_R + [A+'story-monitors.jpg'])
p('honest-two-men-3', f'Inside a bank vault: {EP} and a translucent glowing cyan echo of himself stand side by side, glancing at each other with a faint smile.', EP_R + [A+'title.jpg', A+'story-monitors.jpg'])
# honest-end
p('honest-end-1', f'Night: {EP} at an apartment window, curtain pulled aside, staring at blue police lights flashing at the end of the street below. Urgent.', EP_R + [A+'story-door.jpg'])
p('honest-end-3', f'An apartment front door at night: {EP}, in a navy coat, kisses {DANA} goodbye, her hand on his cheek, blue light flickering through the window.', EP_R + DANA_R)
p('honest-end-4', f'An empty apartment hallway at night, the front door left ajar onto a dark stairwell, blue police light flickering on the walls. Absence.', [A+'story-door.jpg'])
p('honest-end-5', f'Present day, rainy city street at night: across the street in the shadows a man in a long camel overcoat stands watching over {REMY}, who sits on a step under a streetlamp eating, unaware.', EN_R[:1] + REMY_R[:1])

json.dump(list(P.values()), open(os.path.join(os.path.dirname(__file__), 'prompts.json'), 'w'), indent=1)
print(len(P), 'prompts')
