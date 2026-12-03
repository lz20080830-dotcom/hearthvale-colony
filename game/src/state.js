// state.js — builds a new colony: the world, the first buildings, the first
// five settlers, and every counter the HUD shows. One job: the state shape.
// Rules that change the state live in sim.js; this file only sets it up.

import { MAP_W, MAP_H, TILE, COLONIST_NAMES, SKIN_TONES, HAIR_COLORS } from './config.js';
import { makeRng } from './random.js';
import { generateWorld, idx } from './world.js';

let nextId = 1;

export function makeColonist(rng, name, job, tx, ty) {
  return {
    id: nextId++,
    name, job,
    x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2,   // pixel position
    path: [],                                            // tiles left to walk
    task: null,                                          // current task (sim.js)
    hunger: 78, energy: 92, morale: 75,
    skin: SKIN_TONES[rng.int(0, SKIN_TONES.length - 1)],
    hair: HAIR_COLORS[rng.int(0, HAIR_COLORS.length - 1)],
    homeId: 0,           // building id of their bed, 0 = sleeps by the hearth
    starving: false,
    swing: 0,            // work-animation phase, render reads it
  };
}

export function makeBuilding(type, x, y, done) {
  return { id: nextId++, type, x, y, progress: done ? 1 : 0, done: !!done };
}

// Stamp / clear a building's footprint on the blocked grid.
export function stampBlocked(state, b, value) {
  const def = state.buildingDefs[b.type];
  for (let dy = 0; dy < def.h; dy++) for (let dx = 0; dx < def.w; dx++) {
    const x = b.x + dx, y = b.y + dy;
    if (x >= 0 && y >= 0 && x < MAP_W && y < MAP_H) state.blocked[idx(x, y)] = value;
  }
}

export function newGame(seed, buildingDefs) {
  nextId = 1;
  const rng = makeRng(seed);
  const world = generateWorld(rng);
  const state = {
    seed, rng, buildingDefs,
    world,
    blocked: new Uint8Array(MAP_W * MAP_H),
    plots: new Map(),              // tile idx -> { growth, sown }
    buildings: [],
    colonists: [],
    res: { food: 14, wheat: 8, wood: 24, stone: 6, planks: 0 },
    day: 1, seasonIdx: 0, year: 1, dayT: 0.22,   // start mid-morning, day 1 of spring
    weather: 'sun',
    speed: 1, paused: false,
    time: 0,
    score: 0,
    stats: { harvested: 0, built: 0, meals: 0, born: 0 },
    log: [],
    sfx: [],                       // sound names queued for audio.js
    particles: [], floaters: [],   // render-side life, sim feeds them
    selected: null,                // { kind:'colonist', id } | { kind:'tile', x, y }
    buildChoice: null,             // building type being placed, or null
    menuOpen: true,                // the build palette starts open: it is the game
    hover: null,                   // tile under the mouse
    shotMode: false,
    over: false,
  };

  const cx = MAP_W >> 1, cy = MAP_H >> 1;
  const add = (type, x, y, done = true) => {
    const b = makeBuilding(type, x, y, done);
    state.buildings.push(b);
    if (type !== 'farm') stampBlocked(state, b, 1);
    return b;
  };

  // The founding settlement: a hearth at the centre, two tents, a storehouse,
  // and four farm plots — two of them already sown.
  add('hearth', cx - 1, cy - 1);
  add('tent', cx - 4, cy - 3);
  add('tent', cx + 2, cy - 3);
  add('storehouse', cx + 1, cy + 1);
  const plotTiles = [[cx - 3, cy + 1], [cx - 2, cy + 1], [cx - 3, cy + 2], [cx - 2, cy + 2]];
  for (const [x, y] of plotTiles) {
    add('farm', x, y);
    state.plots.set(idx(x, y), { growth: 0, sown: false });
  }
  state.plots.get(idx(cx - 3, cy + 1)).sown = true;
  state.plots.get(idx(cx - 3, cy + 1)).growth = 0.45;
  state.plots.get(idx(cx - 2, cy + 1)).sown = true;
  state.plots.get(idx(cx - 2, cy + 1)).growth = 0.1;

  const jobs = ['farmer', 'woodcutter', 'miner', 'builder', 'cook'];
  const spots = [[cx, cy + 1], [cx - 1, cy + 2], [cx + 1, cy], [cx - 2, cy], [cx, cy - 2]];
  for (let i = 0; i < 5; i++) {
    state.colonists.push(makeColonist(rng, COLONIST_NAMES[i], jobs[i], spots[i][0], spots[i][1]));
  }
  assignBeds(state);
  logEvent(state, 'Five settlers raise the hearth of Hearthvale.');
  logEvent(state, 'Spring is kind. Winter is not — stockpile food before it comes.');
  return state;
}

// Give every colonist a bed in a finished tent or house, first come first served.
export function assignBeds(state) {
  const beds = [];
  for (const b of state.buildings) {
    const def = state.buildingDefs[b.type];
    if (b.done && def.beds) for (let i = 0; i < def.beds; i++) beds.push(b.id);
  }
  for (const c of state.colonists) c.homeId = beds.length ? beds.shift() : 0;
}

export function bedCapacity(state) {
  let n = 0;
  for (const b of state.buildings) {
    const def = state.buildingDefs[b.type];
    if (b.done && def.beds) n += def.beds;
  }
  return n;
}

// Can a building of `type` be planned with its top-left corner at (x, y)?
// Ground must be clear grass or sand inside the map, with nothing on it.
export function canPlace(state, type, x, y) {
  const def = state.buildingDefs[type];
  for (let dy = 0; dy < def.h; dy++) for (let dx = 0; dx < def.w; dx++) {
    const tx = x + dx, ty = y + dy;
    if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return false;
    const i = idx(tx, ty);
    if (state.world.terrain[i] === 1) return false;                 // water
    if (state.world.trees[i] > 0 || state.world.rocks[i] > 0) return false;
    if (state.blocked[i] === 1) return false;                       // another building
    if (state.plots.has(i) && type !== 'farm') return false;        // a farm plot
    if (type === 'farm' && state.plots.has(i)) return false;
  }
  return true;
}

export function logEvent(state, text) {
  state.log.unshift({ day: state.day, season: state.seasonIdx, text });
  if (state.log.length > 30) state.log.pop();
}
