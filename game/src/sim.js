// sim.js — the living rules: hunger and sleep, jobs and tasks, crops growing,
// buildings rising, days and seasons turning. One job: step the state forward.
// Nothing here draws or reads the DOM, so Node can run the same rules headless.

import {
  TILE, MAP_W, MAP_H, DAY_SECONDS, DAYS_PER_SEASON, SEASONS, WEATHERS, WINTER_WEATHERS,
  TREE_WOOD, WHEAT_PER_PLOT, WINTER_STORES_GOAL, COLONIST_NAMES,
} from './config.js';
import { idx, inMap, findPath, neighboursFree, nearestMatching } from './world.js';
import { makeColonist, logEvent, assignBeds, bedCapacity, stampBlocked } from './state.js';

const WALK_SPEED = 64;                 // pixels per second
const GROWTH_PER_DAY = 0.55;           // wheat fills a plot in ~2 summer days
const BUILD_SECONDS = 7;               // one builder, start to roof

export const tileOf = (c) => [Math.floor(c.x / TILE), Math.floor(c.y / TILE)];
export const season = (state) => SEASONS[state.seasonIdx];
export const isNight = (state) => state.dayT >= 0.86;
export const storesTotal = (state) => state.res.food + state.res.wheat;

// ---- geometry helpers -------------------------------------------------------

export function buildingAt(state, x, y) {
  for (const b of state.buildings) {
    const def = state.buildingDefs[b.type];
    if (x >= b.x && x < b.x + def.w && y >= b.y && y < b.y + def.h) return b;
  }
  return null;
}

// Free tiles around a building's footprint: where people stand to use it.
export function standTilesForBuilding(state, b) {
  const def = state.buildingDefs[b.type];
  const out = [], seen = new Set();
  for (let dy = -1; dy <= def.h; dy++) for (let dx = -1; dx <= def.w; dx++) {
    const x = b.x + dx, y = b.y + dy;
    if (dx >= 0 && dx < def.w && dy >= 0 && dy < def.h) continue;   // inside
    if (!inMap(x, y) || seen.has(idx(x, y))) continue;
    seen.add(idx(x, y));
    if (!state.blocked[idx(x, y)] && state.world.terrain[idx(x, y)] !== 1 &&
        !state.world.trees[idx(x, y)] && !state.world.rocks[idx(x, y)]) out.push([x, y]);
  }
  return out;
}

function hearthOf(state) {
  return state.buildings.find((b) => b.type === 'hearth');
}

// ---- task construction ------------------------------------------------------

// A task walks a colonist to a stand tile, then works for `dur` seconds.
// kind decides what the work does when it lands (see finishWork / tickWork).
function makeTask(state, c, kind, tx, ty, standTiles, dur) {
  if (!standTiles || !standTiles.length) return null;
  const [sx, sy] = tileOf(c);
  const path = findPath(state, sx, sy, standTiles);
  if (path === null) return null;
  return { kind, tx, ty, path, phase: 'go', t: 0, dur, stand: standTiles[0] };
}

export function treeTask(state, c) {
  const [sx, sy] = tileOf(c);
  const hit = nearestMatching(state, sx, sy, (x, y) => state.world.trees[idx(x, y)] > 0 && !reserved(state, 't' + idx(x, y), c));
  if (!hit) return null;
  return makeTask(state, c, 'chop', hit.x, hit.y, neighboursFree(state, hit.x, hit.y), 0.8);
}

export function rockTask(state, c) {
  const [sx, sy] = tileOf(c);
  const hit = nearestMatching(state, sx, sy, (x, y) => state.world.rocks[idx(x, y)] > 0 && !reserved(state, 'r' + idx(x, y), c));
  if (!hit) return null;
  return makeTask(state, c, 'mine', hit.x, hit.y, neighboursFree(state, hit.x, hit.y), 0.8);
}

export function plotTask(state, c, kind) {
  let best = null, bestD = 1e9;
  const [sx, sy] = tileOf(c);
  for (const [i, plot] of state.plots) {
    const x = i % MAP_W, y = (i / MAP_W) | 0;
    const want = kind === 'harvest' ? (plot.sown && plot.growth >= 1) : (!plot.sown && state.seasonIdx !== 3);
    if (!want || reserved(state, 'p' + i, c)) continue;
    const d = Math.abs(x - sx) + Math.abs(y - sy);
    if (d < bestD) { bestD = d; best = { x, y }; }
  }
  if (!best) return null;
  // A plot is stood on, not beside: its own tile is the stand tile.
  return makeTask(state, c, kind, best.x, best.y, [[best.x, best.y]], kind === 'sow' ? 1.4 : 1.6);
}

export function buildTask(state, c) {
  let best = null, bestD = 1e9;
  const [sx, sy] = tileOf(c);
  for (const b of state.buildings) {
    if (b.done || b.type === 'farm' || reserved(state, 'b' + b.id, c)) continue;
    const d = Math.abs(b.x - sx) + Math.abs(b.y - sy);
    if (d < bestD) { bestD = d; best = b; }
  }
  if (!best) return null;
  const t = makeTask(state, c, 'build', best.x, best.y, standTilesForBuilding(state, best), BUILD_SECONDS);
  if (t) t.targetId = best.id;
  return t;
}

export function useBuildingTask(state, c, kind, type) {
  const b = state.buildings.find((bb) => bb.type === type && bb.done);
  if (!b) return null;
  return makeTask(state, c, kind, b.x, b.y, standTilesForBuilding(state, b), 2.2);
}

export function eatTask(state, c) {
  const h = hearthOf(state);
  return makeTask(state, c, 'eat', h.x, h.y, standTilesForBuilding(state, h), 2.0);
}

export function sleepTask(state, c) {
  const home = state.buildings.find((b) => b.id === c.homeId) || hearthOf(state);
  return makeTask(state, c, 'sleep', home.x, home.y, standTilesForBuilding(state, home), 0);
}

function wanderTask(state, c) {
  const h = hearthOf(state);
  for (let tries = 0; tries < 8; tries++) {
    const x = h.x + state.rng.int(-4, 5), y = h.y + state.rng.int(-3, 4);
    if (!inMap(x, y)) continue;
    const t = makeTask(state, c, 'idle', x, y, [[x, y]], state.rng.range(0.8, 2.2));
    if (t) return t;
  }
  return null;
}

function reserved(state, key, except) {
  for (const o of state.colonists) {
    if (o !== except && o.task && o.task.key === key) return true;
  }
  return false;
}

// ---- choosing work ----------------------------------------------------------

function chooseTask(state, c) {
  // Night, or exhaustion, beats every job.
  if (isNight(state) || c.energy <= 4) return sleepTask(state, c);
  // A hungry colonist with anything to eat goes to the hearth first.
  if (c.hunger <= 38 && (state.res.food > 0 || state.res.wheat > 0)) return eatTask(state, c);
  if (c.starving) return null;   // no food anywhere: sit by the hearth (handled below)

  let t = null;
  switch (c.job) {
    case 'farmer':
      t = plotTask(state, c, 'harvest') || plotTask(state, c, 'sow');
      if (t) t.key = 'p' + idx(t.tx, t.ty);
      break;
    case 'woodcutter':
      t = treeTask(state, c); if (t) t.key = 't' + idx(t.tx, t.ty);
      break;
    case 'miner':
      t = rockTask(state, c); if (t) t.key = 'r' + idx(t.tx, t.ty);
      break;
    case 'builder':
      t = buildTask(state, c); if (t) t.key = 'b' + t.targetId;
      break;
    case 'cook':
      if (state.res.wheat >= 2 && state.res.food < 10 + state.colonists.length * 2) {
        t = useBuildingTask(state, c, 'cook', 'kitchen');
      }
      break;
    case 'crafter':
      if (state.res.wood >= 2 && state.res.planks < 12) {
        t = useBuildingTask(state, c, 'craft', 'workbench');
      }
      break;
  }
  if (!t && c.job === 'idle') {
    t = buildTask(state, c);
    if (t) t.key = 'b' + t.targetId;
  }
  return t || wanderTask(state, c);
}

// A direct order from the player: click a tree with a colonist selected, and
// that tree — not just the nearest one — is the one they walk to.
export function orderTask(state, c, x, y) {
  const i = idx(x, y);
  let t = null;
  if (state.world.trees[i] > 0) {
    t = makeTask(state, c, 'chop', x, y, neighboursFree(state, x, y), 0.8);
    if (t) t.key = 't' + i;
  } else if (state.world.rocks[i] > 0) {
    t = makeTask(state, c, 'mine', x, y, neighboursFree(state, x, y), 0.8);
    if (t) t.key = 'r' + i;
  } else if (state.plots.has(i)) {
    const plot = state.plots.get(i);
    const kind = plot.sown && plot.growth >= 1 ? 'harvest' : 'sow';
    t = makeTask(state, c, kind, x, y, [[x, y]], kind === 'sow' ? 1.4 : 1.6);
    if (t) t.key = 'p' + i;
  } else {
    const b = buildingAt(state, x, y);
    if (b && !b.done && b.type !== 'farm') {
      t = makeTask(state, c, 'build', b.x, b.y, standTilesForBuilding(state, b), BUILD_SECONDS);
      if (t) { t.targetId = b.id; t.key = 'b' + b.id; }
    } else t = makeTask(state, c, 'idle', x, y, [[x, y]], 1.2);
  }
  if (t) { t.override = true; c.task = t; }
  return t;
}

// ---- work effects -----------------------------------------------------------

function burst(state, x, y, color, n = 6, spread = 26) {
  for (let i = 0; i < n; i++) {
    state.particles.push({
      x, y, vx: state.rng.range(-spread, spread), vy: state.rng.range(-spread - 18, -6),
      life: state.rng.range(0.35, 0.7), age: 0, color, size: state.rng.range(1.6, 3.2),
    });
  }
}

export function floater(state, x, y, text, color = '#fff') {
  state.floaters.push({ x, y, text, color, age: 0, life: 1.5 });
}

function tickWork(state, c, dt) {
  const t = c.task;
  c.swing += dt * 7;
  const i = idx(t.tx, t.ty);
  switch (t.kind) {
    case 'chop': case 'mine': {
      // Each swing lands at the end of its timer; the resource loses a hit.
      if (t.t >= t.dur) {
        t.t = 0;
        const isTree = t.kind === 'chop';
        const grid = isTree ? state.world.trees : state.world.rocks;
        if (grid[i] > 0) {
          grid[i]--;
          burst(state, t.tx * TILE + 16, t.ty * TILE + 12, isTree ? '#6d4c2f' : '#a8adb2', 5);
          state.sfx.push(isTree ? 'chop' : 'mine');
          if (!isTree) { state.res.stone++; floater(state, t.tx * TILE + 16, t.ty * TILE, '+1 Stone', '#cfd4d8'); }
          if (grid[i] === 0) {
            if (isTree) { state.res.wood += 3; floater(state, t.tx * TILE + 16, t.ty * TILE, '+3 Wood', '#d9a05e'); }
            c.task = null;
          }
        } else c.task = null;
      }
      break;
    }
    case 'build': {
      const b = state.buildings.find((bb) => bb.id === t.targetId) ||
                state.buildings.find((bb) => !bb.done && bb.x === t.tx && bb.y === t.ty);
      if (!b) { c.task = null; break; }
      t.targetId = b.id;
      b.progress += dt / BUILD_SECONDS;
      if (state.rng.chance(dt * 3)) burst(state, t.tx * TILE + 16, t.ty * TILE + 10, '#e8d9a0', 2, 14);
      if (state.rng.chance(dt * 2.2)) state.sfx.push('hammer');
      if (b.progress >= 1) {
        b.progress = 1; b.done = true;
        stampBlocked(state, b, 1);
        state.stats.built++;
        assignBeds(state);
        logEvent(state, `${state.buildingDefs[b.type].name} finished — the colony grows.`);
        state.sfx.push('built');
        floater(state, b.x * TILE + 16, b.y * TILE, state.buildingDefs[b.type].name, '#ffe9a8');
        c.task = null;
      }
      break;
    }
    case 'sleep': {
      const inHouse = c.homeId !== 0;
      c.energy = Math.min(100, c.energy + dt * (inHouse ? 11 : 8));
      c.hunger = Math.max(0, c.hunger - dt * 0.35);
      if (state.rng.chance(dt * 0.8)) {
        state.particles.push({ x: c.x + 6, y: c.y - 14, vx: 4, vy: -12, life: 1.1, age: 0, color: '#bcd3ff', size: 3, zzz: true });
      }
      if (!isNight(state) && c.energy > 30) c.task = null;
      break;
    }
    default: {
      // Timed one-shot work: sow, harvest, cook, craft, eat, idle.
      if (t.t >= t.dur) { finishWork(state, c); }
    }
  }
}

function finishWork(state, c) {
  const t = c.task;
  const i = idx(t.tx, t.ty);
  switch (t.kind) {
    case 'sow': {
      const plot = state.plots.get(i);
      if (plot && !plot.sown) { plot.sown = true; plot.growth = 0; state.sfx.push('pop'); }
      break;
    }
    case 'harvest': {
      const plot = state.plots.get(i);
      if (plot && plot.sown && plot.growth >= 1) {
        plot.sown = false; plot.growth = 0;
        state.res.wheat += WHEAT_PER_PLOT;
        state.stats.harvested++;
        state.sfx.push('pop');
        floater(state, t.tx * TILE + 16, t.ty * TILE, `+${WHEAT_PER_PLOT} Wheat`, '#e8d06a');
        burst(state, t.tx * TILE + 16, t.ty * TILE + 14, '#d9c25a', 6);
      }
      break;
    }
    case 'cook': {
      if (state.res.wheat >= 2) {
        state.res.wheat -= 2; state.res.food += 3;
        state.sfx.push('cook');
        floater(state, t.tx * TILE + 16, t.ty * TILE, '+3 Food', '#f0b45a');
      }
      break;
    }
    case 'craft': {
      if (state.res.wood >= 2) {
        state.res.wood -= 2; state.res.planks += 1;
        state.sfx.push('hammer');
        floater(state, t.tx * TILE + 16, t.ty * TILE, '+1 Plank', '#d9b078');
      }
      break;
    }
    case 'eat': {
      if (state.res.food > 0) { state.res.food--; c.hunger = Math.min(100, c.hunger + 95); state.stats.meals++; state.sfx.push('eat'); }
      else if (state.res.wheat > 0) { state.res.wheat--; c.hunger = Math.min(100, c.hunger + 45); state.stats.meals++; state.sfx.push('eat'); }
      break;
    }
  }
  c.task = null;
}

// ---- the day turning --------------------------------------------------------

function newDay(state) {
  state.day++;
  if (state.day > DAYS_PER_SEASON) {
    state.day = 1;
    state.seasonIdx = (state.seasonIdx + 1) % 4;
    if (state.seasonIdx === 0) state.year++;
    const s = season(state);
    logEvent(state, `${s.name} settles over Hearthvale. (Year ${state.year})`);
    if (s.id === 'winter') {
      // Standing wheat dies in the first frost: what was not harvested is lost.
      let lost = 0;
      for (const plot of state.plots.values()) if (plot.sown) { plot.sown = false; plot.growth = 0; lost++; }
      if (lost) logEvent(state, `Frost takes ${lost} unharvested plot${lost > 1 ? 's' : ''}. The stores must carry everyone now.`);
    }
  }
  state.weather = state.rng.pick(state.seasonIdx === 3 ? WINTER_WEATHERS : WEATHERS);
  if (state.seasonIdx === 2 && state.day >= 3) {
    logEvent(state, `Winter is coming — ${storesTotal(state)}/${WINTER_STORES_GOAL} stores laid by.`);
  }
  // A fed, housed colony with room draws a new settler at dawn.
  const hasStore = state.buildings.some((b) => b.type === 'storehouse' && b.done);
  const avgMorale = state.colonists.reduce((s, c) => s + c.morale, 0) / Math.max(1, state.colonists.length);
  if (hasStore && state.colonists.length < bedCapacity(state) && state.colonists.length < COLONIST_NAMES.length &&
      storesTotal(state) >= 25 && avgMorale > 55) {
    const used = new Set(state.colonists.map((c) => c.name));
    const name = COLONIST_NAMES.find((n) => !used.has(n));
    const h = hearthOf(state);
    const nc = makeColonist(state.rng, name, 'idle', h.x, h.y + 3);
    state.colonists.push(nc);
    assignBeds(state);
    state.stats.born++;
    logEvent(state, `${name} walks out of the treeline and joins Hearthvale.`);
    state.sfx.push('arrive');
  }
  // Wake everyone.
  for (const c of state.colonists) if (c.task && c.task.kind === 'sleep') c.task = null;
}

function recomputeScore(state) {
  const builtValue = state.buildings.reduce((s, b) => s + (b.done ? 25 : 0), 0);
  const stores = state.res.food * 2 + state.res.wheat + state.res.wood +
                 state.res.stone * 2 + state.res.planks * 4;
  state.score = state.colonists.length * 20 + builtValue + Math.floor(stores / 4) + state.stats.harvested;
}

// ---- the step ---------------------------------------------------------------

export function stepSim(state, dt) {
  state.time += dt;
  state.dayT += dt / DAY_SECONDS;
  if (state.dayT >= 1) { state.dayT -= 1; newDay(state); }

  // Crops drink the weather and grow.
  const growthRate = season(state).growth * (state.weather === 'rain' ? 1.35 : 1);
  if (growthRate > 0) {
    for (const plot of state.plots.values()) {
      if (plot.sown && plot.growth < 1) plot.growth = Math.min(1, plot.growth + (dt / DAY_SECONDS) * GROWTH_PER_DAY * growthRate);
    }
  }

  for (const c of state.colonists) {
    // Needs drain through the day.
    c.hunger = Math.max(0, c.hunger - dt * (100 / (DAY_SECONDS * 1.7)));
    if (!c.task || c.task.kind !== 'sleep') c.energy = Math.max(0, c.energy - dt * (100 / (DAY_SECONDS * 1.25)));
    c.starving = c.hunger <= 0;
    const housed = c.homeId !== 0;
    const moraleTarget = c.starving ? 8 : (45 + c.hunger * 0.3 + c.energy * 0.15 + (housed ? 12 : 0));
    c.morale += (Math.min(100, moraleTarget) - c.morale) * Math.min(1, dt * 0.2);

    // A starving colonist with no food anywhere waits by the hearth.
    if (c.starving && state.res.food === 0 && state.res.wheat === 0) {
      if (!c.task || (c.task.kind !== 'idle' && c.task.kind !== 'sleep')) {
        const h = hearthOf(state);
        c.task = makeTask(state, c, 'idle', h.x, h.y, standTilesForBuilding(state, h), 1.5);
      }
    }
    if (!c.task) c.task = chooseTask(state, c);
    if (!c.task) continue;

    const t = c.task;
    if (t.phase === 'go') {
      if (!t.path.length) { t.phase = 'work'; t.t = 0; }
      else {
        const [nx, ny] = t.path[0];
        const txp = nx * TILE + TILE / 2, typ = ny * TILE + TILE / 2;
        const dx = txp - c.x, dy = typ - c.y;
        const dist = Math.hypot(dx, dy);
        const step = WALK_SPEED * (c.starving ? 0.6 : 1) * dt;
        if (dist <= step) { c.x = txp; c.y = typ; t.path.shift(); }
        else { c.x += (dx / dist) * step; c.y += (dy / dist) * step; }
        c.swing += dt * 10;
      }
    }
    if (t.phase === 'work') { t.t += dt; tickWork(state, c, dt); }
  }

  // Particles and floaters live briefly.
  for (const p of state.particles) { p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 60 * dt; }
  state.particles = state.particles.filter((p) => p.age < p.life);
  for (const f of state.floaters) { f.age += dt; f.y -= 22 * dt; }
  state.floaters = state.floaters.filter((f) => f.age < f.life);

  recomputeScore(state);
}
