// world.js — the valley itself: terrain, trees, rocks, the pond, and finding a
// way across it. One job: everything about the map as data. No drawing, no people.

import { MAP_W, MAP_H } from './config.js';
import { tileHash } from './random.js';

export const T_GRASS = 0, T_WATER = 1, T_SAND = 2;

export const idx = (x, y) => y * MAP_W + x;
export const inMap = (x, y) => x >= 0 && y >= 0 && x < MAP_W && y < MAP_H;

// Grow a fresh valley. The centre is kept clear for the first settlement;
// forest clusters ring it, rocks gather on the east rise, a pond sits south-west.
export function generateWorld(rng) {
  const terrain = new Uint8Array(MAP_W * MAP_H);
  const trees = new Uint8Array(MAP_W * MAP_H);   // hits left, 0 = no tree
  const rocks = new Uint8Array(MAP_W * MAP_H);   // hits left, 0 = no rock

  // Pond: a soft ellipse in the south-west.
  const px = 4.5, py = 17.5;
  for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
    const d = ((x - px) / 3.6) ** 2 + ((y - py) / 2.6) ** 2;
    if (d < 1) terrain[idx(x, y)] = T_WATER;
    else if (d < 1.45 && tileHash(x, y) > 0.35) terrain[idx(x, y)] = T_SAND;
  }

  const cx = MAP_W >> 1, cy = MAP_H >> 1;
  const clearOfCentre = (x, y) => Math.max(Math.abs(x - cx), Math.abs(y - cy)) > 5;

  // Forest: a few seeded clusters plus strays, never on water or the centre.
  const clusters = [];
  for (let i = 0; i < 7; i++) clusters.push([rng.int(1, MAP_W - 2), rng.int(1, MAP_H - 2)]);
  for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
    const i = idx(x, y);
    if (terrain[i] !== T_GRASS || !clearOfCentre(x, y)) continue;
    let near = false;
    for (const [gx, gy] of clusters) if ((x - gx) ** 2 + (y - gy) ** 2 < 9) near = true;
    if ((near && rng.chance(0.62)) || rng.chance(0.045)) trees[i] = 3;
  }
  // Rocks: an east rise and a few strays.
  for (let y = 1; y < MAP_H - 1; y++) for (let x = 1; x < MAP_W - 1; x++) {
    const i = idx(x, y);
    if (terrain[i] !== T_GRASS || trees[i] || !clearOfCentre(x, y)) continue;
    if ((x > MAP_W - 8 && rng.chance(0.20)) || rng.chance(0.02)) rocks[i] = 3;
  }
  return { terrain, trees, rocks };
}

// Is this tile blocked for walking? Buildings are checked by the caller through
// the same grid stamp the state keeps in state.blocked.
export function tileBlocked(state, x, y) {
  if (!inMap(x, y)) return true;
  const i = idx(x, y);
  return state.world.terrain[i] === T_WATER || state.world.trees[i] > 0 ||
         state.world.rocks[i] > 0 || state.blocked[i] === 1;
}

// Breadth-first path from (sx,sy) to any tile in `goals` (array of [x,y]).
// Returns a list of steps [[x,y],...] excluding the start, or null.
export function findPath(state, sx, sy, goals) {
  const goalSet = new Set(goals.map(([x, y]) => idx(x, y)));
  if (goalSet.has(idx(sx, sy))) return [];
  const prev = new Int32Array(MAP_W * MAP_H).fill(-2);
  prev[idx(sx, sy)] = -1;
  const queue = [idx(sx, sy)];
  let head = 0, found = -1;
  while (head < queue.length) {
    const cur = queue[head++];
    if (goalSet.has(cur)) { found = cur; break; }
    const cx = cur % MAP_W, cy = (cur / MAP_W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!inMap(nx, ny)) continue;
      const ni = idx(nx, ny);
      if (prev[ni] !== -2) continue;
      // The goal tiles themselves may be blocked (a plot you stand on is not,
      // but a building's doorstep is the tile beside it — callers pass free tiles).
      if (tileBlocked(state, nx, ny) && !goalSet.has(ni)) continue;
      prev[ni] = cur;
      queue.push(ni);
    }
  }
  if (found === -1) return null;
  const path = [];
  for (let cur = found; cur !== -1; cur = prev[cur]) path.push([cur % MAP_W, (cur / MAP_W) | 0]);
  path.reverse();
  path.shift();
  return path;
}

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// Free tiles beside (x,y) — where a colonist stands to work on that tile.
export function neighboursFree(state, x, y) {
  const out = [];
  for (const [dx, dy] of DIRS) {
    const nx = x + dx, ny = y + dy;
    if (inMap(nx, ny) && !tileBlocked(state, nx, ny)) out.push([nx, ny]);
  }
  return out;
}

// Nearest tile (by BFS distance over free ground) matching pred, from (sx,sy).
export function nearestMatching(state, sx, sy, pred) {
  const seen = new Uint8Array(MAP_W * MAP_H);
  const queue = [[sx, sy, 0]];
  seen[idx(sx, sy)] = 1;
  let head = 0;
  while (head < queue.length) {
    const [cx, cy, d] = queue[head++];
    if (pred(cx, cy)) return { x: cx, y: cy, dist: d };
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx, ny = cy + dy;
      if (!inMap(nx, ny) || seen[idx(nx, ny)]) continue;
      seen[idx(nx, ny)] = 1;
      if (!tileBlocked(state, nx, ny) || pred(nx, ny)) queue.push([nx, ny, d + 1]);
    }
  }
  return null;
}
