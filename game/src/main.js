// main.js — boots Hearthvale Colony: builds the state, wires the input,
// runs the day clock, draws every frame. One job: the loop. Rules live in
// sim.js, pixels in render.js, gestures in input.js, sound in audio.js.

import { BUILDINGS } from './config.js';
import { newGame } from './state.js';
import { stepSim } from './sim.js';
import { drawGame } from './render.js';
import { attachInput } from './input.js';
import { unlockAudio, drainSfx } from './audio.js';
import { applyShot } from './shots.js';

// The hearth is a building like any other to the map, but no one builds it:
// it was here before the colony, and the colony is built around it.
const HEARTH_DEF = { name: 'The Hearth', w: 2, h: 2, cost: {}, blurb: 'The heart of Hearthvale. Settlers eat here, warm themselves here, and sleep beside it when no bed is free.' };
export const BUILDING_DEFS = { ...BUILDINGS, hearth: HEARTH_DEF };

const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7) >>> 0;
const shot = params.get('shot');

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const state = newGame(seed, BUILDING_DEFS);
if (shot) applyShot(state, shot);
attachInput(canvas, state);
canvas.addEventListener('pointerdown', unlockAudio, { once: false });

let last = performance.now();
let statusClock = 0;
function frame(now) {
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!state.paused) {
    // Step in small slices so a 4x day never tunnels through a wall of work.
    let remaining = rawDt * state.speed;
    while (remaining > 0) {
      const dt = Math.min(0.05, remaining);
      stepSim(state, dt);
      remaining -= dt;
    }
  }
  drainSfx(state);
  drawGame(ctx, state);
  statusClock += rawDt;
  if (status && statusClock > 1) {
    statusClock = 0;
    const s = ['Spring', 'Summer', 'Autumn', 'Winter'][state.seasonIdx];
    status.textContent = `Hearthvale Colony. Day ${state.day} of ${s}, year ${state.year}. ` +
      `${state.colonists.length} settlers. Food ${state.res.food}, wheat ${state.res.wheat}, ` +
      `wood ${state.res.wood}, stone ${state.res.stone}, planks ${state.res.planks}.`;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
