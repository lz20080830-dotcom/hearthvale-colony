// config.js — every table the game runs on: seasons, jobs, buildings, balance.
// One job: data. No logic lives here beyond tiny lookups other files import.

export const TILE = 32;          // pixels per map tile
export const MAP_W = 27;         // tiles across
export const MAP_H = 22;         // tiles down
export const DAY_SECONDS = 90;   // one in-game day at 1x speed
export const DAYS_PER_SEASON = 5;

export const SEASONS = [
  { id: 'spring', name: 'Spring', growth: 1.25, grass: '#79b657', grassAlt: '#71ac50' },
  { id: 'summer', name: 'Summer', growth: 1.0,  grass: '#63984a', grassAlt: '#5c9045' },
  { id: 'autumn', name: 'Autumn', growth: 0.75, grass: '#8f9c4c', grassAlt: '#879347' },
  { id: 'winter', name: 'Winter', growth: 0.0,  grass: '#cfd8d4', grassAlt: '#c3cfca' },
];

export const WEATHERS = ['sun', 'sun', 'cloud', 'rain'];       // spring–autumn roll table
export const WINTER_WEATHERS = ['snow', 'snow', 'cloud', 'sun'];

// The people of Hearthvale. Names are the colony's own; hair and skin vary so a
// screenshot reads as a crowd of individuals, not clones.
export const COLONIST_NAMES = [
  'Ada', 'Bram', 'Cleo', 'Dain', 'Edda', 'Finn', 'Greta', 'Holt',
  'Ilsa', 'Joren', 'Kira', 'Milo', 'Nessa', 'Odo', 'Petra', 'Rurik',
];
export const SKIN_TONES = ['#f2c79b', '#e0aa72', '#c68850', '#9c6642'];
export const HAIR_COLORS = ['#4a3220', '#7a4b21', '#b98a44', '#2e2a26', '#8c8c84', '#a34d28'];

// Jobs: the tunic colour is how a screenshot tells who does what.
export const JOBS = {
  farmer:    { name: 'Farmer',    color: '#7fae3f', blurb: 'Sows and harvests the farm plots.' },
  woodcutter:{ name: 'Woodcutter',color: '#3f7fbf', blurb: 'Fells trees for wood.' },
  miner:     { name: 'Miner',     color: '#8d6e4c', blurb: 'Breaks rocks for stone.' },
  builder:   { name: 'Builder',   color: '#c2543a', blurb: 'Raises whatever is planned.' },
  cook:      { name: 'Cook',      color: '#e0e4e8', blurb: 'Bakes wheat into food at the kitchen.' },
  crafter:   { name: 'Crafter',   color: '#7a4fbf', blurb: 'Saws wood into planks at the bench.' },
  idle:      { name: 'Resting',   color: '#9a9a92', blurb: 'No trade. Wanders by the hearth.' },
};
export const JOB_ORDER = ['farmer', 'woodcutter', 'miner', 'builder', 'cook', 'crafter', 'idle'];

// Buildings. cost keys are resource ids; beds add population capacity;
// winterStores is the food + wheat the colony is urged to hold before winter.
export const BUILDINGS = {
  farm:      { name: 'Farm Plot',  w: 1, h: 1, cost: { wood: 2 },               blurb: 'Tilled soil. Farmers sow wheat here.' },
  tent:      { name: 'Tent',       w: 2, h: 2, cost: { wood: 8 },  beds: 3,     blurb: 'Canvas shelter. Sleeps 3.' },
  house:     { name: 'House',      w: 2, h: 2, cost: { wood: 14, planks: 6 }, beds: 4, blurb: 'A real roof. Sleeps 4, rests better.' },
  workbench: { name: 'Workbench',  w: 2, h: 1, cost: { wood: 10 },              blurb: 'A crafter saws 2 wood into 1 plank here.' },
  kitchen:   { name: 'Kitchen',    w: 2, h: 2, cost: { wood: 12, stone: 6 },    blurb: 'A cook bakes 2 wheat into 3 food here.' },
  storehouse:{ name: 'Storehouse', w: 3, h: 2, cost: { wood: 12, stone: 4 },    blurb: 'Roofed stores. New settlers only join a colony that has one.' },
};

export const RESOURCES = {
  food:   { name: 'Food',   color: '#e8a33d' },
  wheat:  { name: 'Wheat',  color: '#d9c25a' },
  wood:   { name: 'Wood',   color: '#9a6a3f' },
  stone:  { name: 'Stone',  color: '#9aa0a4' },
  planks: { name: 'Planks', color: '#c49a5e' },
};
export const RESOURCE_ORDER = ['food', 'wheat', 'wood', 'stone', 'planks'];

export const WINTER_STORES_GOAL = 50;  // food + wheat to hold when winter starts
export const TREE_WOOD = 3;            // wood per felled tree
export const ROCK_STONE = 3;           // stone per broken rock (over its hits)
export const WHEAT_PER_PLOT = 5;       // wheat per harvested plot

// Settlement ranks by score: a hamlet that feeds itself becomes a town.
export const RANKS = [
  { at: 0,   name: 'Camp' },
  { at: 80,  name: 'Hamlet' },
  { at: 180, name: 'Village' },
  { at: 320, name: 'Town' },
  { at: 520, name: 'Borough' },
];

export function rankFor(score) {
  let rank = RANKS[0].name;
  for (const r of RANKS) if (score >= r.at) rank = r.name;
  return rank;
}

export function costText(cost) {
  return Object.entries(cost).map(([k, v]) => `${v} ${RESOURCES[k].name}`).join(' · ');
}

export function canAfford(res, cost) {
  return Object.entries(cost).every(([k, v]) => (res[k] || 0) >= v);
}

export function payCost(res, cost) {
  for (const [k, v] of Object.entries(cost)) res[k] -= v;
}
