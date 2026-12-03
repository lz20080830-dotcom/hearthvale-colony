// shots.js — composed scenes for the screenshots (?shot=<name>&seed=<n>).
// One job: arrange a real game state worth photographing. Nothing here fakes
// a render: the sim runs, the colonists work, render.js draws what it finds.

import { MAP_W, TILE } from './config.js';
import { idx, neighboursFree } from './world.js';
import { makeBuilding, makeColonist, stampBlocked, assignBeds, logEvent } from './state.js';
import { treeTask, rockTask, plotTask, buildTask, useBuildingTask, eatTask } from './sim.js';

function addBuilding(state, type, x, y, done = true, progress = 1) {
  const b = makeBuilding(type, x, y, done);
  b.progress = progress;
  state.buildings.push(b);
  if (type !== 'farm') stampBlocked(state, b, 1);
  return b;
}

function addPlot(state, x, y, sown, growth) {
  addBuilding(state, 'farm', x, y, true);
  state.plots.set(idx(x, y), { sown, growth });
}

function teleport(c, tx, ty) {
  c.x = tx * TILE + TILE / 2;
  c.y = ty * TILE + TILE / 2;
}

// Put a colonist beside their work and start the task mid-swing.
function setWorking(state, c, task) {
  if (!task) return;
  const stand = task.path.length ? task.path[task.path.length - 1] : null;
  if (stand) teleport(c, stand[0], stand[1]);
  task.path = [];
  task.phase = 'work';
  task.t = task.dur * 0.4;
  c.task = task;
}

// The tree / rock closest to the settlement, so the work reads in the frame
// instead of happening off in a corner.
function nearestSpot(state, grid) {
  const cx = MAP_W >> 1, cy = 11;
  let best = null, bestD = 1e9;
  for (let y = 1; y < 21; y++) for (let x = 1; x < 26; x++) {
    if (grid[idx(x, y)] <= 0) continue;
    if (!neighboursFree(state, x, y).length) continue;
    const d = (x - cx) ** 2 + (y - cy) ** 2;
    if (d < bestD) { bestD = d; best = [x, y]; }
  }
  return best;
}

function firstTreeSpot(state) { return nearestSpot(state, state.world.trees); }
function firstRockSpot(state) { return nearestSpot(state, state.world.rocks); }

// The developed colony the cover shows: every trade at work at once.
function developedColony(state) {
  const cx = MAP_W >> 1, cy = 11;
  addBuilding(state, 'house', cx - 5, cy + 3);
  addBuilding(state, 'kitchen', cx + 2, cy + 3);
  addBuilding(state, 'workbench', cx + 4, cy - 1);
  addPlot(state, cx - 1, cy + 1, true, 1);      // ripe, being harvested
  addPlot(state, cx - 1, cy + 2, true, 0.55);
  addPlot(state, cx, cy + 2, true, 0.25);
  // A sixth settler joins for the photograph: Nessa, the crafter.
  const nessa = makeColonist(state.rng, 'Nessa', 'crafter', cx + 4, cy + 1);
  state.colonists.push(nessa);
  assignBeds(state);
  return { cx, cy, nessa };
}

export function applyShot(state, name) {
  state.shotMode = true;
  const byJob = (job) => state.colonists.find((c) => c.job === job);
  const cx = MAP_W >> 1, cy = 11;

  if (name === 'cover') {
    const { nessa } = developedColony(state);
    state.seasonIdx = 1; state.day = 3; state.dayT = 0.40; state.weather = 'sun';
    state.res = { food: 26, wheat: 17, wood: 34, stone: 12, planks: 5 };
    state.menuOpen = true;
    state.plots.get(idx(cx - 3, cy + 1)).growth = 1;   // a second ripe plot, gold in the frame
    logEvent(state, 'Kitchen smoke is up — Edda is baking, and the wheat is in.');
    setWorking(state, byJob('farmer'), plotTask(state, byJob('farmer'), 'harvest'));
    const tree = firstTreeSpot(state);
    if (tree) { teleport(byJob('woodcutter'), tree[0] - 1, tree[1]); setWorking(state, byJob('woodcutter'), treeTask(state, byJob('woodcutter'))); }
    const rock = firstRockSpot(state);
    if (rock) { teleport(byJob('miner'), rock[0] - 1, rock[1]); setWorking(state, byJob('miner'), rockTask(state, byJob('miner'))); }
    teleport(byJob('cook'), cx + 3, cy + 2);
    setWorking(state, byJob('cook'), useBuildingTask(state, byJob('cook'), 'cook', 'kitchen'));
    teleport(nessa, cx + 4, cy + 1);
    setWorking(state, nessa, useBuildingTask(state, nessa, 'craft', 'workbench'));
    teleport(byJob('builder'), cx - 4, cy - 1);
  }

  if (name === 'build') {
    state.seasonIdx = 0; state.day = 2; state.dayT = 0.30; state.weather = 'sun';
    state.res = { food: 16, wheat: 9, wood: 21, stone: 7, planks: 2 };
    addBuilding(state, 'tent', cx + 3, cy + 3, false, 0.45);   // going up now
    logEvent(state, 'A second tent goes up before the nights turn cold.');
    state.menuOpen = true;
    state.buildChoice = 'house';
    state.hover = [cx - 5, cy - 5];
    const builder = byJob('builder');
    setWorking(state, builder, buildTask(state, builder));
    const tree = firstTreeSpot(state);
    if (tree) { teleport(byJob('woodcutter'), tree[0] - 1, tree[1]); setWorking(state, byJob('woodcutter'), treeTask(state, byJob('woodcutter'))); }
    setWorking(state, byJob('farmer'), plotTask(state, byJob('farmer'), 'sow'));
    teleport(byJob('cook'), cx, cy + 2);
    teleport(byJob('miner'), cx - 3, cy - 1);
  }

  if (name === 'harvest') {
    const { nessa } = developedColony(state);
    state.seasonIdx = 2; state.day = 4; state.dayT = 0.48; state.weather = 'sun';
    state.res = { food: 38, wheat: 29, wood: 26, stone: 10, planks: 8 };
    state.menuOpen = false;
    logEvent(state, 'The autumn harvest comes in golden — fill the stores.');
    // Autumn: three plots stand ripe and gold.
    for (const plot of state.plots.values()) { plot.sown = true; }
    state.plots.get(idx(cx - 1, cy + 1)).growth = 1;
    state.plots.get(idx(cx - 3, cy + 1)).growth = 1;
    state.plots.get(idx(cx - 3, cy + 2)).growth = 1;
    state.plots.get(idx(cx - 2, cy + 1)).growth = 0.8;
    setWorking(state, byJob('farmer'), plotTask(state, byJob('farmer'), 'harvest'));
    nessa.job = 'farmer';
    teleport(nessa, cx - 3, cy);
    setWorking(state, nessa, plotTask(state, nessa, 'harvest'));
    const tree = firstTreeSpot(state);
    if (tree) { teleport(byJob('woodcutter'), tree[0] - 1, tree[1]); setWorking(state, byJob('woodcutter'), treeTask(state, byJob('woodcutter'))); }
    teleport(byJob('cook'), cx + 3, cy + 2);
    setWorking(state, byJob('cook'), useBuildingTask(state, byJob('cook'), 'cook', 'kitchen'));
    teleport(byJob('builder'), cx + 1, cy - 2);
    teleport(byJob('miner'), cx - 2, cy - 3);
  }

  if (name === 'winter') {
    developedColony(state);
    state.seasonIdx = 3; state.day = 2; state.dayT = 0.55; state.weather = 'snow';
    state.res = { food: 44, wheat: 18, wood: 31, stone: 14, planks: 9 };
    state.menuOpen = false;
    logEvent(state, 'Snow on the roofs. The stores hold — for now.');
    for (const plot of state.plots.values()) { plot.sown = false; plot.growth = 0; }
    teleport(byJob('farmer'), cx - 4, cy + 2);
    // Dinner by the hearth while the snow comes down.
    const cook = byJob('cook');
    teleport(cook, cx, cy - 2);
    setWorking(state, cook, eatTask(state, cook));
    const miner = byJob('miner');
    teleport(miner, cx - 2, cy);
    setWorking(state, miner, eatTask(state, miner));
    const tree = firstTreeSpot(state);
    if (tree) { teleport(byJob('woodcutter'), tree[0] - 1, tree[1]); setWorking(state, byJob('woodcutter'), treeTask(state, byJob('woodcutter'))); }
    teleport(byJob('farmer'), cx + 2, cy - 2);
    teleport(byJob('builder'), cx - 4, cy + 1);
  }
}
