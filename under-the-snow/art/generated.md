# Generated art (RUN image generator)

Made 2026-12-24 with `rundot generate image` (model `gemini-3.1-flash-image-preview`, 120 credits an image,
768x1376 at 9:16 and 1024x1024 at 1:1; calls one at a time, about 20 seconds apart). The owner chose the
look from three camp samples: **C, "ominous mountain"** (near-monochrome, mist in the pines, photoreal).
The finished files live in `src/art/gen/` as WebP; the PNG originals are not in the repo.

Negative prompt on every call: `cartoon, illustration, painting, anime, 3d render, text, letters, numbers, watermark, logo, gore, blood, daylight`

## Camp (`src/art/gen/camp.webp`, 9:16, no reference image)
> Photorealistic cinematic night photograph, high angle looking down across a small mountain rescue base camp on a snowy slope, vertical composition. Layout from top to bottom: a dark pine treeline and a looming mountain under a black sky; upper left a small weathered research hut with cold teal light in its window; upper right a timber workshop cabin with warm amber windows and a workbench with tools under a lean-to; in the middle a notice board on posts and a campfire ringed with stones, with trampled footprint trails in the snow linking everything; a few snow-loaded canvas expedition tents around the fire; a thin radio mast with one red lamp; at the bottom right a round helipad marked with a painted yellow circle and a small rescue helicopter parked on it, rotors still. Real snow, real materials, frost, breath-cold air, light snowfall caught in the lamps, film grain, shallow pools of warm light swallowed by deep blue-black darkness. Horror atmosphere: isolated, quiet, something unseen out beyond the light. No people, no text, no logos, no watermark. Most ominous, the mountain towers over the camp filling the top third, low mist drifting between the pines, one long disturbed furrow in the snow leading from the treeline toward the camp.

## Mountain map (`src/art/gen/map.webp`, 9:16, reference image: the camp)
> Photorealistic cinematic night photograph, vertical composition, a whole snow-covered mountain seen from the valley floor looking up, the mountain centred and filling the frame from bottom to top. At the very bottom centre the foot of the mountain with a tiny rescue camp: a few small warm lights and one faint teal light in the snow. Above it dark snow-loaded pine forest on the lower slopes with pale clearings and a faint trail of trampled snow winding up through the middle of the frame. About two thirds of the way up a pale flat frozen lake on a wide snowy plateau. Above that bare black rock, ice and a jagged summit half lost in low cloud at the top. Near-monochrome cold blue-grey palette, drifting mist between the trees, light snowfall, film grain, moonless, very dark at the edges. Horror atmosphere, vast and silent. Same photographic style and colour grade as the reference image. No people, no text, no labels, no map markers, no logos, no watermark. Seen from higher up, like an aerial photograph from a helicopter, so the slope reads as a route climbing away from the viewer; the frozen lake clearly visible as a smooth pale oval.

## Desk (`src/art/gen/desk.webp`, 9:16, cropped to the planks: the lamp and the dark border are cut off)
> Photorealistic top-down photograph looking straight down at the empty top of an old dark wooden field desk inside an expedition hut at night, vertical composition. Worn scratched planks, dark stains, a few faint ring marks, fine grain. Lit only by an oil lamp just out of frame at the top, so a soft warm pool of light falls on the upper third and the rest sinks into deep shadow. Completely empty surface: no objects, no papers, no hands, no lamp visible. Muted, low contrast, dark, cinematic, slight film grain. No text, no logos, no watermark.

## People (`src/art/gen/people/<person id>.webp` 208 px and `<person id>@2.webp` 512 px; 1:1)
One call each, all first tries. `l1-sci` was made first with no reference; every other call passed `l1-sci` as
`--reference-image` so the framing, light and background match. The prompt is this with PERSON replaced
(for `l1-sci`, without the "Same photographic style ... different person." sentence):
> Photorealistic documentary portrait photograph, head and shoulders, facing the camera, of PERSON. Winter expedition clothing with frost on the fabric, weathered wind-burnt skin, tired serious expression, direct on-camera flash like an expedition ID photo taken at night, plain very dark charcoal background, fine film grain, muted cold colour grade but the coat colour clearly readable. Centred, eyes one third from the top, square crop. Same photographic style, framing, lighting and background as the reference photo, but a completely different person. No text, no logos, no lettering or badges on the clothes, no watermark.

Each person wears their kind's coat and hat from `LOOKS` in `src/party/figure.js`, so the photo and the
figure on the mountain read as the same person.

| id | PERSON |
|---|---|
| l1-sci | a man in his early forties with brown skin, long dark hair tied back, round wire glasses and a short dark beard, wearing a long purple parka, a cream wool beanie and a cream scarf; a field scientist, thin and intelligent-looking, a little haunted |
| l1-mech | a woman in her mid thirties with light olive skin and dark brown hair in a short ponytail, a smear of engine grease on her cheek (recoloured by hand to a plain grey on 25 Dec 2026: the brown read as a scrape), wearing an orange high-visibility work jacket with grey reflective stripes, a yellow hard hat and a dark slate scarf; a mechanic, sturdy and capable |
| l1-pilot | a woman in her thirties with dark brown skin and short black hair, wearing a blue quilted flight jacket with a pale sheepskin fur collar, a brown leather aviator cap with goggles pushed up on the forehead and a white scarf; a helicopter pilot, calm and steady |
| l1-medic | a man in his early forties with light tan skin, dark brown hair and stubble, kind worn eyes, wearing a long white medical parka, a red knitted wool hat with a white pompom, a pale grey scarf, and the red strap of a medical bag over one shoulder; a field medic |
| l2-driver | a heavy-set man in his fifties with ruddy tan skin and a thick dark moustache, wearing a brown canvas coat with a dark brown fur collar, a dark fur ushanka hat with ear flaps and a red scarf; a truck driver, gruff |
| l2-sci | a Black woman in her fifties with very dark skin, greying hair under her hat and rectangular glasses, wearing a long purple parka, a cream wool beanie and a cream scarf; a senior scientist, stern and exhausted |
| l2-medic | a woman in her early thirties with pale freckled skin and long auburn hair, wearing a long white medical parka, a red knitted wool hat with a white pompom, a pale grey scarf, and the red strap of a medical bag over one shoulder; a young doctor |
| l2-neighbor | an elderly woman in her late seventies with pale wrinkled skin and white hair, wearing a rose-red patterned wool headscarf tied under the chin and a long grey-lavender wool coat; a villager's mother, frail but stubborn |
| l3-lock | a woman in her twenties with fair skin and copper-red hair, wearing an olive green hooded parka with the hood up and a cream scarf, a ring of old keys hanging from a cord at her collar; a locksmith, sharp-eyed and wary |
| l3-pilot | a Japanese man in his fifties with short greying black hair, wearing a blue quilted flight jacket with a pale sheepskin fur collar, a brown leather aviator cap with goggles pushed up on the forehead and a white scarf; a veteran helicopter captain, composed |
| l3-mech | a broad man in his fifties with pale weathered skin and a full grey-brown beard, wearing an orange high-visibility work jacket with grey reflective stripes, a yellow hard hat and a dark slate scarf; an old mechanic |
| l3-medic | a man in his sixties with pale skin, a trimmed white beard and tired blue eyes, wearing a long white medical parka, a red knitted wool hat with a white pompom, a pale grey scarf, and the red strap of a medical bag over one shoulder; an old country doctor |
| l4-mechanic | a woman in her forties with brown skin and black hair tucked under her helmet, wearing an orange high-visibility work jacket with grey reflective stripes, a yellow hard hat and a dark slate scarf; an engineer, practical and tough |
| l4-pilot | a man in his mid twenties with fair skin and light brown stubble, wearing a blue quilted flight jacket with a pale sheepskin fur collar, a brown leather aviator cap with goggles pushed up on the forehead and a white scarf; a young helicopter pilot, nervous but determined |
| l4-child | a boy about eight years old with light tan skin and brown hair, wearing a bright yellow quilted winter jacket, a teal knitted hat with a white pompom and a teal scarf, the straps of a small blue backpack on his shoulders; cold and frightened but brave, fully bundled up |
| l4-panicker | a thin man in his thirties with pale skin and messy sandy blond hair, wide anxious eyes, wearing a red-orange quilted jacket, dark slate ear muffs and a dark slate scarf; badly shaken and frightened |
| l5-scientist | a woman in her thirties with light brown skin, long dark hair and thin round glasses, wearing a long purple parka, a cream wool beanie and a cream scarf; a young field scientist, alert and worried |
| l5-mechanic | a tall man in his thirties with dark brown skin and a short black beard, wearing an orange high-visibility work jacket with grey reflective stripes, a yellow hard hat and a dark slate scarf; a mechanic |
| l5-pilot | an Inuit woman in her thirties with brown skin and black hair in a braid, wearing a blue quilted flight jacket with a pale sheepskin fur collar, a brown leather aviator cap with goggles pushed up on the forehead and a white scarf; a bush pilot, resolute |
| l5-medic | a South Asian woman in her thirties with brown skin and dark hair, wearing a long white medical parka, a red knitted wool hat with a white pompom, a pale grey scarf, and the red strap of a medical bag over one shoulder; a paramedic, focused |
| l5-injured | an Inuit man in his seventies with brown weathered skin and grey hair, a clean white bandage wrapped round his forehead, wearing a slate grey-blue coat and a tan scarf; injured and in pain but dignified, no blood |

## The mountain's props (`src/art/gen/world/<name>.webp` + `meta.json`; drawn by `src/world/gen.js`)
Made 2026-12-24, 12 calls, 1,737 credits, all first tries. Cut-outs use `--remove-background` (147 credits);
no reference image was passed (the look comes from the prompt's light and colour words).
**One call makes four things:** a 16:9 sheet of four separate objects in a row is cut apart at the gaps
(the trees and rocks were made this way: 3 calls for 12 pictures).
What was learnt about the view:
- **Buildings come out straight-on** when the prompt says "perfectly straight-on front elevation ... neither
  side wall is visible ... left-right symmetric ... almost orthographic". "Seen from the front and above at
  35 degrees" alone gave a three-quarter view (the first test hut).
- **Side-on vehicles** need "strict side profile, an exact side elevation ... camera level".
- **The helicopter has no blades** ("removed for maintenance: only the bare rotor mast and hub"), so the game
  can still draw and spin its own rotor.
- **The pad** is a photograph from straight above; the game lays it flat, squashed like all the ground.
- **The snow** is not used as a picture: its lighting is taken out and its edges made to wrap, and it is kept
  as light and dark around mid-grey (512 px) and laid over the drawn snow tile as grain.

After a call, the picture is cut, sized and measured by a script (Pillow + numpy): faint haze under
alpha 24 dropped, cropped to what is there, reduced (trees 440 px tall, rocks 200 wide, buildings 560 wide,
garage 640, truck 480, helicopter 420, pad 440), saved as WebP quality 82 to 84. `meta.json` holds, per name:
`w`, `h`, `ax` (how far across its foot stands: found from the bottom rows for a tree, so a leaning trunk
still stands on its solid base); for a building `x0`/`x1` (the wall's edges, inside the roof's overhang),
`eave` (the row where roof meets wall), `top` (the row where the roof proper starts, under a chimney) and
`win` (its two windows: across the wall, and down it); for the garage `dx0`/`dx1`/`dy0` (the roller door);
for the helicopter `mx` (rotor mast), `tx`/`ty` (tail rotor). The numbers for the garage door, the windows
and the helicopter were read off the picture by eye. The script is not in the repo (it was in the session
scratchpad: `art/sprites/proc.py`, `p_*.py`).

Prompts (negative prompt as at the top of this file, plus `people`):

### `tree1..tree4` (16:9, `--remove-background`)
> Four different tall dark spruce and pine trees standing in a row side by side, clearly separated with wide gaps between them and not touching, each a different shape and height (one tall and narrow, one fuller, one slightly crooked, one shorter and ragged), branches heavy with snow, each bare trunk visible at the bottom, all the trunk bases on the same level line. Photorealistic. Isolated on a plain flat mid-grey studio background with empty margin all round. Seen from the front and from above at about 35 degrees, like a game sprite in a tilted top-down view, no perspective distortion (long lens, almost orthographic). Soft even overcast moonlight from the upper left, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no logos, no watermark.

### `tree5..tree8` (16:9, `--remove-background`)
> Four different trees standing in a row side by side, clearly separated with wide gaps between them and not touching: two dead leafless trees with twisted bare black branches rimed with frost and snow, one broken dead pine snag with a few stubs of branches, and one sparse half-dead spruce with gaps in its branches. Eerie, bleak. Each trunk visible at the bottom, all the trunk bases on the same level line. Photorealistic. Isolated on a plain flat mid-grey studio background with empty margin all round. Seen from the front and from above at about 35 degrees, like a game sprite in a tilted top-down view, no perspective distortion (long lens, almost orthographic). Soft even overcast moonlight from the upper left, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no logos, no watermark.

### `rock1..rock4` (16:9, `--remove-background`)
> Four different granite boulders in a row side by side, clearly separated with wide gaps and not touching, each a different shape (one rounded, one tall and angular, one low and wide, one split), pale light-grey weathered stone with thick bright white caps of snow lying on top and frost on the sides, bright enough to read clearly at night. Photorealistic. Isolated on a plain flat mid-grey studio background with empty margin all round. Seen from the front and from above at about 35 degrees, like a game sprite in a tilted top-down view, no perspective distortion (long lens, almost orthographic). Soft even overcast moonlight from the upper left, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no logos, no watermark.

### `hut-cabin` (1:1, `--remove-background`)
> A small low weathered log cabin, wide and squat (the front wall about two and a half times wider than it is tall), with a large snow-covered pitched roof slope rising behind the front wall (the roof slope looks taller than the wall), a dark plank door exactly in the centre of the front wall reaching almost up to the eave, one small window glowing warm amber on each side of the door, a stone chimney near the right end of the roof, icicles on the eave. Perfectly straight-on front elevation: the camera is directly in front of the centre of the front wall and raised about 35 degrees, so only the front wall and the front slope of the roof are visible. Neither side wall is visible at all. Left-right symmetric, the roof ridge and the eave run horizontally across the full width, the bottom edge of the wall is a straight horizontal line. Almost orthographic (very long lens), no perspective distortion, no vanishing lines. Photorealistic, a single building isolated and centred on a plain flat mid-grey studio background with empty margin all round. Soft even overcast moonlight, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no signs, no logos, no watermark.

### `hut-shed` (1:1, `--remove-background`)
> A small low storage shed made of grey-blue corrugated steel sheets with rust streaks, wide and squat (the front wall about two and a half times wider than it is tall), with a large snow-covered shallow mono-pitch roof rising behind the front wall (the roof looks taller than the wall), a dark steel door exactly in the centre of the front wall reaching almost up to the eave, one small window glowing warm amber on each side of the door. Perfectly straight-on front elevation: the camera is directly in front of the centre of the front wall and raised about 35 degrees, so only the front wall and the front slope of the roof are visible. Neither side wall is visible at all. Left-right symmetric, the roof ridge and the eave run horizontally across the full width, the bottom edge of the wall is a straight horizontal line. Almost orthographic (very long lens), no perspective distortion, no vanishing lines. Photorealistic, a single building isolated and centred on a plain flat mid-grey studio background with empty margin all round. Soft even overcast moonlight, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no signs, no logos, no watermark.

### `hut-radio` (1:1, `--remove-background`)
> A small low old radio shack built of timber boards painted faded rust-red, peeling paint, wide and squat (the front wall about two and a half times wider than it is tall), with a large snow-covered pitched roof slope rising behind the front wall (the roof slope looks taller than the wall), a dark wooden door exactly in the centre of the front wall reaching almost up to the eave, one small window glowing warm amber on each side of the door, no antenna and no mast. Perfectly straight-on front elevation: the camera is directly in front of the centre of the front wall and raised about 35 degrees, so only the front wall and the front slope of the roof are visible. Neither side wall is visible at all. Left-right symmetric, the roof ridge and the eave run horizontally across the full width, the bottom edge of the wall is a straight horizontal line. Almost orthographic (very long lens), no perspective distortion, no vanishing lines. Photorealistic, a single building isolated and centred on a plain flat mid-grey studio background with empty margin all round. Soft even overcast moonlight, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no signs, no logos, no watermark.

### `hut-lab` (1:1, `--remove-background`)
> A small low polar research station module with pale off-white insulated panel walls and a dark steel frame, wide and squat (the front wall about two and a half times wider than it is tall), with a large snow-covered flat-pitched roof rising behind the front wall (the roof looks taller than the wall), a dark insulated door with a small porthole exactly in the centre of the front wall reaching almost up to the eave, one small window glowing warm amber on each side of the door, no antenna, no dish and no mast. Perfectly straight-on front elevation: the camera is directly in front of the centre of the front wall and raised about 35 degrees, so only the front wall and the front slope of the roof are visible. Neither side wall is visible at all. Left-right symmetric, the roof ridge and the eave run horizontally across the full width, the bottom edge of the wall is a straight horizontal line. Almost orthographic (very long lens), no perspective distortion, no vanishing lines. Photorealistic, a single building isolated and centred on a plain flat mid-grey studio background with empty margin all round. Soft even overcast moonlight, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no signs, no logos, no watermark.

### `heli` (16:9, `--remove-background`)
> A small light rescue helicopter parked level on its skids. Strict side profile, an exact side elevation: nose pointing to the left, tail boom to the right, the fuselage perfectly horizontal, camera level with the cabin, almost orthographic (very long lens). Weathered dark red body with a white stripe along the side, frost on the bubble canopy. The main rotor blades and the tail rotor blades have been removed for maintenance: only the bare rotor mast and hub stand on top, no blades anywhere. Photorealistic, a single object isolated and centred on a plain flat mid-grey studio background, the whole object in frame with empty margin all round. Soft even overcast moonlight from the upper left, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no logos, no watermark.

### `garage` (16:9, `--remove-background`)
> A wide low weathered vehicle garage built of dark timber boards with a snow-covered flat roof edge along the top, the front wall about two and a half times wider than it is tall, a large closed grey steel roller shutter door exactly in the centre taking up about half of the width and two thirds of the height, one small dark window on the right of the door. Only the flat front wall and the snow lying along the top edge are visible, no side walls, no roof slope. Perfectly straight-on front elevation: the camera is directly in front of the centre of the front wall and raised about 35 degrees, so only the front wall and the front slope of the roof are visible. Neither side wall is visible at all. Left-right symmetric, the roof ridge and the eave run horizontally across the full width, the bottom edge of the wall is a straight horizontal line. Almost orthographic (very long lens), no perspective distortion, no vanishing lines. Photorealistic, a single building isolated and centred on a plain flat mid-grey studio background with empty margin all round. Soft even overcast moonlight, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no signs, no logos, no watermark.

### `truck` (16:9, `--remove-background`)
> An old heavy six-wheeled expedition cargo truck. Strict side profile, an exact side elevation: cab and nose pointing to the left, load box to the right, perfectly horizontal, camera level with the truck, almost orthographic (very long lens). Faded mustard-yellow cab, a grey canvas-covered load box behind it, three large wheels with chunky snow tyres, frost and packed snow on the wheel arches and bumper, headlights off. Photorealistic, a single object isolated and centred on a plain flat mid-grey studio background, the whole object in frame with empty margin all round. Soft even overcast moonlight from the upper left, cold blue-grey muted colours, no harsh highlights, no cast shadow on the ground, no ground plane, no other objects. No text, no logos, no watermark.

### `pad` (1:1, `--remove-background`)
> Top-down aerial photograph looking exactly straight down at a round concrete helicopter landing pad: a perfect circle of weathered grey concrete with a painted yellow ring just inside its edge and a large painted white capital letter H in the middle, the surface cracked, frosted and dusted with windblown snow, patches of ice. The circle fills most of the frame. Photorealistic, flat even light, no shadows, isolated on a plain flat mid-grey studio background, nothing else. No logos, no watermark.

### `snow` (1:1)
> Top-down photograph looking exactly straight down at a flat field of fresh untouched snow at night, filling the whole frame edge to edge: a smooth uniform surface with very subtle soft wind ripples and fine sparkle, evenly lit by soft overcast moonlight, pale cold blue-grey, low contrast, completely uniform from edge to edge with no gradient, no shadows, no footprints, no tracks, no rocks, no plants, no objects. Seamless tileable texture. Photorealistic.

## To add or redo one
From `under-the-snow/`: `rundot generate image --prompt "<prompt>" --negative-prompt "<above>" --aspect-ratio 1:1 --reference-image <a PNG of l1-sci or any finished portrait> --out new.png`,
then reduce it to the two WebP sizes (Pillow: `im.resize((208, 208), Image.LANCZOS).save(..., 'WEBP', quality=78)` and 512).
A new person needs nothing else: `src/meta/photos.js` picks the files up by person id.
Ask the owner before spending credits (count and estimate first).

## The raid (2026-12-24, 4 calls, 480 credits, all first tries; 9:16, reference image: camp C)
`wreck.webp` (the camp destroyed; removed 2026-12-25, the wreck is drawn now), `base.webp` (the military base, laid out
like the camp: lab upper left, workshop upper right, board in the middle, pad bottom right, so `BASE_SITE` in
`meta/camp/scene.js` is the camp's fractions nudged), `arrival.webp` (from the helicopter door) and `world.webp`
(the pinned world map). Prompts are in the session scratchpad `raid/art/gen.sh`; each ends with the style line
"Near-monochrome cold blue-grey palette, drifting mist, light snowfall, film grain, moonless, very dark at the
edges, photoreal. Same photographic style and colour grade as the reference image. No text ...".
`world/heli-mil.webp` is not generated: it is `heli.webp` recoloured olive drab with a script (PIL colorize).
## Doors (25 Dec 2026)

Each building's entry in `src/art/gen/world/meta.json` has `"door": [left, right]`: the painted door with its frame, in the picture's own pixels. The game's doorway (what you can walk through, the doorstep, the drawn door) is read from it, so **if you remake a building's picture, measure its door again** and keep the door in the middle of the wall. `meta.json` is written with sorted keys, one per line.


## The camp's props and wreckage (2026-12-25, 2 calls, 294 credits, both first tries; 16:9 sheets, `--remove-background`)
For the camp drawn in the game's view (`src/raid/camp.js`). Each call is a sheet of four objects cut apart by the same
script as the trees (the two tents touched and were cut by hand at x = 481 of 1376). In `src/art/gen/world/`:
`tent1` (320 wide), `tent2` (260), `board` (150), `crates` (220); `wreck-tent`, `wreck-cabin`, `wreck-lab` (300; these three
are seen from above and are drawn flat on the snow), `wreck-mast` (240). All `ax` 0.5.
Both prompts end with the trees' tail ("Photorealistic. Isolated on a plain flat mid-grey studio background ... Seen from the
front and from above at about 35 degrees ... No text, no logos, no watermark.").
> Four different expedition camp objects standing in a row side by side, clearly separated with wide gaps between them and not touching, all their bases on the same level line: first, a weathered olive-grey canvas ridge tent with guy ropes, its door flap closed, snow lying on the roof; second, a smaller low grey-green canvas tunnel tent half buried in drifted snow; third, a wooden notice board on two timber posts with a small snow-capped roof over it and several pale papers and a map pinned to it; fourth, a tidy stack of three wooden supply crates beside a low pile of split firewood, dusted with snow.

> Four different pieces of wreckage in a row side by side, clearly separated with wide gaps between them and not touching, all their bases on the same level line: first, a flattened torn olive-grey canvas tent crushed flat on the ground with snapped poles and tangled ropes; second, a low heap of splintered dark timber logs, broken planks and roof boards from a smashed log cabin, snow thrown over it; third, a heap of crumpled pale off-white insulated wall panels and a bent dark steel frame from a destroyed research module; fourth, a short broken stump of a steel lattice radio mast, bent over and snapped, with trailing cable.

## The mountain behind the camp (2026-12-25, 1 call, 120 credits, first try; 16:9, reference image: camp C)
`src/art/gen/far.webp` (1376 x 768, drawn behind the treeline of the camp in the game's view by `src/raid/camp.js drawCampFar`).
> Photorealistic cinematic night photograph, very wide panorama. A huge dark ominous snow mountain looming over a forest, seen from a clearing far below: the black jagged summit and rock faces fill the upper middle of the frame against a dark overcast night sky, low cloud and mist wrapped round its shoulders, long snowfields faintly visible on its flanks. Along the whole bottom third: a dense dark spruce forest running up the lower slopes, fading into thick pale drifting mist at the very bottom edge so that the bottom of the picture is soft even fog with only faint tree tops showing. No buildings, no people, no lights, no moon. (then the raid pictures' style line)

## The base's props (2026-12-25, 1 call, 147 credits, first try; 16:9 sheet, `--remove-background`)
`hangar` (440 wide), `tower` (90), `wall` (300), `gate` (240) in `src/art/gen/world/`, cut by hand at x = 618, 716, 1086 of 1376. Prompt (then the trees' tail):
> Four different pieces of a small snowbound military field base standing in a row side by side, clearly separated with wide gaps between them and not touching, all their bases on the same level line: first, a wide low arched corrugated steel aircraft hangar seen straight-on from the front, olive drab, its big sliding doors closed, one small door with a dim amber lamp over it, snow on the curved roof; second, a tall thin steel lattice floodlight tower with a bank of four floodlights at the top switched on and glowing white; third, a straight section of perimeter wall seen straight-on: a row of big square sand-filled wire-mesh barrier blocks with a coil of razor wire along the top, snow drifted against it; fourth, a small sandbagged guard post with a corrugated roof beside a red and white striped boom gate lowered across.
