# Long Haul sounds

Made with `rundot generate sfx` (3 credits/s, rounded up per file) and `rundot generate music` (3.75 credits/s),
on 2026-12-12. `gen-sound.sh` (run from the project root) regenerates anything missing here; RUN allows about one
generation a minute, so the script waits and retries when rate limited. Delete a file to redo it.
Two takes of each SFX (`<name>-1.mp3`, `<name>-2.mp3`), one take of each music track. The picked take is copied to
`public/sfx/<name>.mp3`. Takes were picked by measuring them in the browser (length, peak, loudness over time,
silence), since there was no ffmpeg: no re-encode or trim on disk; the game trims silence and crossfades loops at decode.

| File | Prompt | Length | Credits (both takes) | Picked |
|---|---|---|---|---|
| tap | Soft gentle UI button click, short wooden tap, friendly mobile game menu sound, clean, no reverb | 0.5s | 4 | 1 (take 2 is silent) |
| cash | Cheerful cash register cha-ching with a small bell ding and coins, bright happy payment sound for a kids game | 1.5s | 10 | 1 (louder) |
| horn | Semi truck air horn, one short friendly blast, big rig honk, clean recording, no traffic | 1.5s | 10 | 1 (take 2 is a 0.25s blip) |
| horn-train | Deep chrome train horn on a semi truck, one rich low multi-tone chord blast, powerful but warm, short | 2s | 12 | 1 (fades out; take 2 is cut off) |
| brake | Big semi truck air brake hiss as the truck stops, pssshh release of air, clean, no engine roar | 2s | 12 | 1 (natural decay) |
| unload | Forklift reverse beeping a few times then a wooden pallet set down with a soft thud, warehouse dock | 2s | 12 | 1 (beeps, then thud) |
| start | Diesel semi truck engine starting, starter crank then the engine catches and rumbles to idle, friendly not harsh | 2s | 12 | 1 |
| engine | Steady constant diesel truck engine drone with smooth road and tire hum heard from inside the cab while cruising on the highway, even and continuous, no gear changes, no horns, seamless loop | 10s | 60 | 2 (steadier level) |
| event | CB radio squelch and short chirp, two-way radio click on, friendly trucker radio beep | 1s | 6 | 1 (starts right away) |
| bad | Soft gentle cartoon uh-oh sound, two descending mellow marimba notes, cute and not scary, kids game | 1s | 6 | 1 (softer) |
| fanfare | Short happy brass fanfare with a cheerful flourish, celebration jingle for a kids game payday, bright and friendly | 3s | 18 | 1 (longer) |
| trophy | Achievement unlocked jingle, sparkling chimes and a rising happy melody with a glittery shimmer, trophy won, kids game | 3s | 18 | 1 (rings out; take 2 is cut off) |
| drive (music) | Relaxed warm easygoing instrumental road trip song, light country americana, acoustic guitar strumming, soft pedal steel, gentle brushed drums and upright bass, steady mellow groove at medium tempo, open highway feeling, no vocals, consistent energy from start to end so it loops smoothly | 90s | 338 | - |
| title (music) | Friendly cheerful title theme for a family trucking video game, light country americana, bright acoustic guitar picking, harmonica melody, soft banjo, warm bass and light drums, welcoming and upbeat, no vocals, loopable | 60s | 225 | - |

Total: **743 credits** by the per-file "Used N credits" lines (SFX 180, music 563). The account balance dropped by 746
(453,508 to 452,762); the other 3 are unaccounted for (maybe one rate-limited attempt was charged).
