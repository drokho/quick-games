# Relay change needed: "worlds on your Wi-Fi" (`announce` + `nearby`)

GambleCraft's title screen can list friends' open worlds on the same internet connection and let a
kid join with a tap (the host still taps ✓ to let them in). The game and the shim
(`platform/run-shim.ts`, `F12Room.announce` and `realtime.nearbyRooms`) already send the requests
below. The live relay (`https://games.f12crowd.com/api/room.php`) doesn't know them yet: it answers
`{"error":"Unknown action"}`, so the game hides the list. Add these two actions to `room.php`.

The relay code isn't in the quick-games repo (it lives in the PC copy of f12-games and on the site),
so this has to be done there and uploaded with the site, not from a cloud session.

## Requests (POST JSON, like every other action; `game` is always present)

### `announce`: the host shows or hides its room

```json
{ "game": "gamblecraft", "action": "announce", "code": "ABCDEF", "playerId": "...", "token": "...", "on": true, "host": "Sparkly Otter" }
```

- Only the room's **host** may announce (the player who created the room). Check `playerId` and `token`
  the same way `poll`/`leave` do, and that this player is the room's creator. Otherwise send an error.
- `on: true` marks the room as announced and stores:
  - a **hash of the caller's public IP**: for example `hash_hmac('sha256', $ip, SECRET)`, with a server-side
    secret. **Never store or return the raw IP** (kids' platform: no personal data).
  - `host`: a display name. Names in GambleCraft are preset words. Accept at most 32 characters of
    letters, digits, spaces, `-` and `'`, and strip anything else.
- `on: false` removes the announcement.
- Reply `{ "ok": true }`.

### `nearby`: list announced rooms from the same connection

```json
{ "game": "gamblecraft", "action": "nearby" }
```

Reply with the rooms of **the same `game`** whose stored IP hash equals the caller's IP hash:

```json
{ "rooms": [ { "code": "ABCDEF", "host": "Sparkly Otter", "players": 2, "maxPlayers": 4 } ] }
```

- Leave out rooms that are full, closed, or whose host hasn't polled recently. Reuse whatever timeout the
  relay already uses to drop dead players (about 20–30 s).
- Return at most 10 rooms. An empty list is `{ "rooms": [] }`, not an error.
- `players` is the current player count; `maxPlayers` is the room's limit (GambleCraft uses 4).

## Clean-up

- Drop the announcement when the room closes, when the host leaves, or when the host stops polling.
- The game calls `announce` with `on: false` when the host turns off "Show on my Wi-Fi" or quits.

## How to check it

1. Upload the updated `room.php`. Then
   `curl -s -X POST https://games.f12crowd.com/api/room.php -H 'Content-Type: application/json' --data '{"game":"gamblecraft","action":"nearby"}'`
   should answer `{"rooms":[]}` instead of `Unknown action`.
2. Open a world on one tablet. On another tablet on the same Wi-Fi, the title screen should list it
   under nearby worlds. Tap Join, and the host taps ✓.
