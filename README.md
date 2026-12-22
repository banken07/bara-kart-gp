# Bara Kart GP — volcano kart racing

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/banken07/bara-kart-gp/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/banken07/bara-kart-gp/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Eight karts, three laps, one smoking volcano. Race Sinta, Raka, Dewi, Bimo,
Ayu, Joko and Laras around island circuits at sunset, grab item boxes, drift
the corners for mini-turbo and cross the chequered finish first.

- **3 circuits** — Ember Caldera (sunset volcano), Mangrove Coast (turquoise
  shallows), Temple Ridge (dusk switchbacks), each a closed spline with
  hills, kerbs, tyre stacks, temple gates, grandstand and boost pads.
- **Full race** — starting grid, countdown lights, 7 AI rivals that brake for
  curvature and use items, live standings tower, lap counter, minimap,
  position, speedometer, best lap and a finish order.
- **Items** — Turbo Chili, Ember Orb (homing projectile), Ash Slick,
  Bubble Shield and Golden Starfruit, weighted by race position so the
  tail of the pack fights back.
- **Driving feel** — drift charging with coloured sparks, boost pads,
  off-track slowdown, kart-to-kart bumps, spin-outs, chase/close/high cameras.
- **All procedural** — hand-rolled WebGL low-poly world (volcano with lava
  streaks and smoke, palms, stilt houses, clouds) and WebAudio engine,
  jingles and a pentatonic loop. No assets, no library, no network.

## Play

Serve the `game/` folder with any static server and open `index.html`:

```sh
python3 -m http.server --directory game 8080
# then open http://localhost:8080
```

Controls: W/↑ drive, S/↓ brake/reverse, A D or ← → (or mouse) steer,
SHIFT/Space drift, E or click use item, C camera, P/Esc pause, R restart,
M mute, 1–3 pick circuit, Enter start.

## Layout

- `game/` — the playable game (static files, ES modules, no build step)
- `game/src/track.js` — Catmull-Rom circuits, arc-length sampling, minimap data
- `game/src/karts.js` — race simulation: physics, drifting, AI, items, laps
- `game/src/render3d.js` — WebGL renderer and the procedural island world
- `game/src/hud.js` — standings, lap counter, minimap, menus, results
- `game/src/input.js` — keyboard + mouse controls
- `game/src/audio.js` — procedural engine and music
- `game/src/main.js` — menu/race flow, cameras, screenshot staging
- `screenshots/` — real renders of the game (grid, race, drift, finish)
- `main.ts` + `vendor/makefun-game.ts` — make.fun dossier hand-in
