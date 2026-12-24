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
| l1-mech | a woman in her mid thirties with light olive skin and dark brown hair in a short ponytail, a smear of engine grease on her cheek, wearing an orange high-visibility work jacket with grey reflective stripes, a yellow hard hat and a dark slate scarf; a mechanic, sturdy and capable |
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

## To add or redo one
From `under-the-snow/`: `rundot generate image --prompt "<prompt>" --negative-prompt "<above>" --aspect-ratio 1:1 --reference-image <a PNG of l1-sci or any finished portrait> --out new.png`,
then reduce it to the two WebP sizes (Pillow: `im.resize((208, 208), Image.LANCZOS).save(..., 'WEBP', quality=78)` and 512).
A new person needs nothing else: `src/meta/photos.js` picks the files up by person id.
Ask the owner before spending credits (count and estimate first).
