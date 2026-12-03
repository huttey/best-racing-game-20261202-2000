# Cliffside Coast GP — 3 tracks, 6 cars, 14 race systems

[![make.fun bounty](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![make.fun rank](https://make.fun/badge/best-racing-game-20261202-2000/huttey/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![make.fun reward](https://make.fun/badge/best-racing-game-20261202-2000/huttey/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A complete top-down arcade racing game that runs in a desktop browser from
static files — no build step, no network request. Built for the make.fun
"Make the best racing game" bounty.

Play it: open `game/index.html` from any static server (for example
`node serve.ts` is not needed — any `python3 -m http.server` from `game/`
works), or play the hosted entry.

Referral: https://make.fun/r/rsq9xkyh

## The game

Race 3 laps around a coastal cliff circuit against 3 rivals. Brake early
for the named corners, keep the car on the asphalt, and chase your best lap.

- **3 tracks** — Cliffside Coast (4.2 km), Harbour Hairpins (3.1 km),
  Dune Ridge (5.0 km) — each with named corners and sectors.
- **6 cars** — different top speed, acceleration, grip and tyre wear.
- **14 race systems** — countdown start, checkpoints, sector times, lap
  counter, speed readout, position, best lap, minimap, weather, track
  conditions, tyre wear, fuel, slipstream, and a best-lap ghost.
- **Controls** — keyboard: ↑/W throttle, ↓/S brake, ←/→ or A/D steer,
  Space handbrake, P pause, R restart. Mouse: menus, car and track picks.

## How it is built

Plain 2D canvas, split into small files named for what they do:

- `game/src/track.js` — track centre lines, corners, sectors, checkpoints
- `game/src/car.js` — player car physics: throttle, grip, drift, tyres
- `game/src/rivals.js` — rival AI, rubber-banding, race positions
- `game/src/hud.js` — HUD, gauges, minimap, countdown, results
- `game/src/input.js` — keyboard and mouse state
- `game/src/audio.js` — WebAudio engine hum and beeps, no audio files
- `game/src/main.js` — game loop and race state machine

Screenshots in `screenshots/` are real renders of the game's own code.
