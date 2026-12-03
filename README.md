# Hearthvale Colony

[![make.fun · best-colony-sim-game-20261203-0200](https://make.fun/badge/best-colony-sim-game-20261203-0200.svg)](https://make.fun/bounty/best-colony-sim-game-20261203-0200?utm_source=github&utm_medium=readme&utm_campaign=best-colony-sim-game-20261203-0200)
[![rank](https://make.fun/badge/best-colony-sim-game-20261203-0200/lz20080830-dotcom/hearthvale-colony/rank.svg)](https://make.fun/bounty/best-colony-sim-game-20261203-0200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-colony-sim-game-20261203-0200)
[![reward](https://make.fun/badge/best-colony-sim-game-20261203-0200/lz20080830-dotcom/hearthvale-colony/reward.svg)](https://make.fun/bounty/best-colony-sim-game-20261203-0200?utm_source=github&utm_medium=readme&utm_campaign=best-colony-sim-game-20261203-0200)

A small, complete colony simulation for the desktop browser, drawn entirely
with canvas shapes — no images, no libraries, no network. Five named settlers
found a colony around a hearth and must eat through winter: fell trees for
wood, break rock for stone, sow and harvest wheat, bake it into food, saw
planks, raise tents, houses, a kitchen, a workbench and a storehouse — and
fill the winter stores before the frost takes whatever is still standing in
the fields.

**Play it:** `node serve.ts`, then open http://localhost:8080
(serve.ts is a tiny static server for the `game/` folder; any static
server works just as well).

## How to play

- **Settlers** (right, or click one on the map): every settler has a name, a
  trade, and a hunger of their own. Give them a trade on their card —
  Farmer, Woodcutter, Miner, Builder, Cook, Crafter — or select one and
  click a tree, rock, plot or building site to order that exact job.
- **Build** (bottom of the map, or key B): Farm Plots, Tents, Houses, a
  Workbench (2 wood → 1 plank), a Kitchen (2 wheat → 3 food) and a
  Storehouse. Planned buildings go up under the builders' hammers.
- **Needs**: settlers eat at the hearth in the evening and sleep at night —
  in a bed if the colony has one. A hungry settler works slowly; a starving
  one stops and waits by the hearth for food that may not come.
- **Seasons**: four seasons of five days. Wheat grows fast in spring, not at
  all in winter, and frost kills whatever is still standing when winter
  arrives. The stores counter (top right) tracks food + wheat against the
  winter goal of 50.
- **Growth**: a fed colony with a storehouse, spare beds and full stores
  draws a new settler at dawn. Your score and settlement rank — Camp,
  Hamlet, Village, Town, Borough — follow your people and your buildings.
- **Keys**: Space pauses, 1/2/3 set the speed, B opens the build menu,
  Esc cancels. The buttons in the top bar do the same.

## Layout

- `game/` — the game itself: `index.html` plus ES modules under `src/`,
  one job each: `config.js` (data), `random.js` (seeded RNG), `world.js`
  (terrain and pathfinding), `state.js` (the colony as data), `sim.js`
  (needs, jobs, production, seasons), `render.js` (all drawing),
  `input.js` (mouse and keys), `audio.js` (synthesized sounds),
  `shots.js` (screenshot scenes), `main.js` (the loop).
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to
  the output and writes `dossier.json` with `vendor/makefun-game.ts`.
- `screenshots/` — four real renders of the game: a summer colony at work,
  a tent going up in spring, the autumn harvest, and winter dinner at the
  hearth.
