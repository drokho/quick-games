#!/bin/bash
# Generates two takes of each SFX and the two music tracks into art/sound/ (skips files that exist). Run from the project root.
export PATH="$PATH:$LOCALAPPDATA/Programs/Rundot"
cd "$(dirname "$0")/../.."
run() { # out, then the rundot args. RUN allows about one generation a minute: wait, and on 'Rate limited; retry in N seconds' wait N+5
  local out=$1; shift
  for try in 1 2 3 4 5 6 7 8 9 10; do
    [ -s "$out" ] && return 0
    local log; log=$(rundot generate "$@" --out "$out" 2>&1 | grep -v -i elapsed)
    echo "$log"
    local wait; wait=$(echo "$log" | sed -n 's/.*retry in \([0-9]*\) second.*/\1/p')
    if [ -z "$wait" ]; then sleep 62; return 0; fi
    sleep $((wait + 5))
  done
}
gen() { # name duration description
  for t in 1 2; do echo "=== $1 take $t ($2s)"; run "art/sound/$1-$t.mp3" sfx --description "$3" --duration "$2"; done
}
gen tap 0.5 "Soft gentle UI button click, short wooden tap, friendly mobile game menu sound, clean, no reverb"
gen cash 1.5 "Cheerful cash register cha-ching with a small bell ding and coins, bright happy payment sound for a kids game"
gen horn 1.5 "Semi truck air horn, one short friendly blast, big rig honk, clean recording, no traffic"
gen horn-train 2 "Deep chrome train horn on a semi truck, one rich low multi-tone chord blast, powerful but warm, short"
gen brake 2 "Big semi truck air brake hiss as the truck stops, pssshh release of air, clean, no engine roar"
gen unload 2 "Forklift reverse beeping a few times then a wooden pallet set down with a soft thud, warehouse dock"
gen start 2 "Diesel semi truck engine starting, starter crank then the engine catches and rumbles to idle, friendly not harsh"
gen engine 10 "Steady constant diesel truck engine drone with smooth road and tire hum heard from inside the cab while cruising on the highway, even and continuous, no gear changes, no horns, seamless loop"
gen event 1 "CB radio squelch and short chirp, two-way radio click on, friendly trucker radio beep"
gen bad 1 "Soft gentle cartoon uh-oh sound, two descending mellow marimba notes, cute and not scary, kids game"
gen fanfare 3 "Short happy brass fanfare with a cheerful flourish, celebration jingle for a kids game payday, bright and friendly"
gen trophy 3 "Achievement unlocked jingle, sparkling chimes and a rising happy melody with a glittery shimmer, trophy won, kids game"
echo '=== drive music (90s)'
run art/sound/drive.mp3 music --duration 90 --prompt "Relaxed warm easygoing instrumental road trip song, light country americana, acoustic guitar strumming, soft pedal steel, gentle brushed drums and upright bass, steady mellow groove at medium tempo, open highway feeling, no vocals, consistent energy from start to end so it loops smoothly"
echo '=== title music (60s)'
run art/sound/title.mp3 music --duration 60 --prompt "Friendly cheerful title theme for a family trucking video game, light country americana, bright acoustic guitar picking, harmonica melody, soft banjo, warm bass and light drums, welcoming and upbeat, no vocals, loopable"
