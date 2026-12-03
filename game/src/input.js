// input.js — mouse and keys: selecting settlers, giving orders, placing
// buildings, driving the speed controls. One job: turn gestures into state.
// Hit regions come from render.js so what you click is what was drawn.

import { TILE, MAP_W, MAP_H, BUILDINGS, JOBS, JOB_ORDER, canAfford, payCost } from './config.js';
import { idx } from './world.js';
import {
  VIEW, pxToTile, speedRects, buildToggleRect, buildCardRect, rosterStartY, rosterRowH, jobButtonRect,
} from './render.js';
import { makeBuilding, stampBlocked, canPlace, logEvent } from './state.js';
import { orderTask, buildingAt } from './sim.js';

const BUILD_ORDER = ['farm', 'tent', 'house', 'workbench', 'kitchen', 'storehouse'];
const inRect = (x, y, r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

function canvasPoint(canvas, ev) {
  const rect = canvas.getBoundingClientRect();
  return [
    (ev.clientX - rect.left) * (canvas.width / rect.width),
    (ev.clientY - rect.top) * (canvas.height / rect.height),
  ];
}

function tileInfo(state, x, y) {
  const i = idx(x, y);
  const b = buildingAt(state, x, y);
  if (b) {
    const def = state.buildingDefs[b.type];
    return { title: def.name, text: b.done ? def.blurb : `${def.name} — planned. A builder with a hammer will raise it; click it with a settler selected to send them.` };
  }
  if (state.plots.has(i)) {
    const plot = state.plots.get(i);
    return { title: 'Farm Plot', text: plot.sown ? `Wheat is growing here (${Math.round(plot.growth * 100)}% to ripe). A farmer harvests it when it turns gold.` : 'Tilled soil, waiting for seed. A farmer sows it in spring, summer or autumn — never in winter.' };
  }
  if (state.world.trees[i] > 0) return { title: 'Pine', text: 'Three good hits of wood in this tree. Woodcutters fell them; select a settler and click the tree to order it felled.' };
  if (state.world.rocks[i] > 0) return { title: 'Granite', text: 'Stone for kitchens and storehouses. Miners break it, one stone a hit.' };
  if (state.world.terrain[i] === 1) return { title: 'The Pond', text: 'Cold, clear, and full of frogs. The colony drinks here and builds nowhere near it.' };
  return { title: 'Open Ground', text: 'Grass of the vale. Open the build menu (B) and put something useful on it.' };
}

function placeBuilding(state, type, x, y) {
  const def = BUILDINGS[type];
  payCost(state.res, def.cost);
  const b = makeBuilding(type, x, y, type === 'farm');
  state.buildings.push(b);
  if (type === 'farm') {
    state.plots.set(idx(x, y), { growth: 0, sown: false });
    logEvent(state, 'A new farm plot is tilled.');
  } else {
    stampBlocked(state, b, 1);
    logEvent(state, `${def.name} planned. The builders have their work.`);
    state.sfx.push('plan');
  }
  if (!canAfford(state.res, def.cost)) state.buildChoice = null;
}

export function attachInput(canvas, state) {
  canvas.addEventListener('pointermove', (ev) => {
    if (state.shotMode) return;   // a composed scene keeps its own hover
    const [px, py] = canvasPoint(canvas, ev);
    if (px >= VIEW.mapX && px < VIEW.mapX + VIEW.mapW && py >= VIEW.mapY && py < VIEW.mapY + VIEW.mapH) {
      state.hover = pxToTile(px, py);
    } else state.hover = null;
  });

  canvas.addEventListener('pointerdown', (ev) => {
    const [px, py] = canvasPoint(canvas, ev);
    if (ev.button === 2) { state.buildChoice = null; state.selected = null; return; }

    // Speed controls.
    speedRects.forEach((r, i) => {
      if (inRect(px, py, r)) {
        if (i === 0) state.paused = !state.paused;
        else { state.speed = [1, 2, 4][i - 1]; state.paused = false; }
      }
    });

    // Build menu toggle and cards.
    if (inRect(px, py, buildToggleRect)) { state.menuOpen = !state.menuOpen; return; }
    if (state.menuOpen) {
      for (let i = 0; i < BUILD_ORDER.length; i++) {
        if (inRect(px, py, buildCardRect(i))) {
          const type = BUILD_ORDER[i];
          state.buildChoice = state.buildChoice === type ? null : type;
          return;
        }
      }
    }

    // Roster: select a settler.
    const gx = VIEW.panelX + 16, gw = VIEW.panelW - 32;
    let hitPanel = false;
    state.colonists.slice(0, 7).forEach((c, i) => {
      const r = { x: gx, y: rosterStartY + i * rosterRowH, w: gw, h: 21 };
      if (inRect(px, py, r)) { state.selected = { kind: 'colonist', id: c.id }; hitPanel = true; }
    });
    if (hitPanel) return;

    // Job buttons on the selected settler's card.
    if (state.selected && state.selected.kind === 'colonist') {
      const c = state.colonists.find((cc) => cc.id === state.selected.id);
      if (c) {
        for (let i = 0; i < JOB_ORDER.length; i++) {
          const r = jobButtonRect(i);
          if (inRect(px, py, r)) {
            c.job = JOB_ORDER[i];
            if (c.task && !c.task.override) c.task = null;
            logEvent(state, `${c.name} takes up the ${JOBS[c.job].name.toLowerCase()}'s work.`);
            return;
          }
        }
      }
    }

    // The map itself.
    if (px >= VIEW.mapX && px < VIEW.mapX + VIEW.mapW && py >= VIEW.mapY && py < VIEW.mapY + VIEW.mapH) {
      const [tx, ty] = pxToTile(px, py);
      if (state.buildChoice) {
        const def = BUILDINGS[state.buildChoice];
        if (canPlace(state, state.buildChoice, tx, ty) && canAfford(state.res, def.cost)) {
          placeBuilding(state, state.buildChoice, tx, ty);
        } else state.sfx.push('deny');
        return;
      }
      // A settler near the click wins selection; otherwise the selected settler
      // takes an order; otherwise the tile itself is selected.
      const wx = px - VIEW.mapX, wy = py - VIEW.mapY;
      let clicked = null;
      for (const c of state.colonists) {
        if (Math.hypot(c.x - wx, c.y - wy) < 15) { clicked = c; break; }
      }
      if (clicked) { state.selected = { kind: 'colonist', id: clicked.id }; return; }
      if (state.selected && state.selected.kind === 'colonist') {
        const c = state.colonists.find((cc) => cc.id === state.selected.id);
        if (c) { orderTask(state, c, tx, ty); return; }
      }
      state.selected = { kind: 'tile', x: tx, y: ty, ...tileInfo(state, tx, ty) };
    }
  });

  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

  window.addEventListener('keydown', (ev) => {
    if (ev.key === ' ') { state.paused = !state.paused; ev.preventDefault(); }
    else if (ev.key === '1') { state.speed = 1; state.paused = false; }
    else if (ev.key === '2') { state.speed = 2; state.paused = false; }
    else if (ev.key === '3') { state.speed = 4; state.paused = false; }
    else if (ev.key === 'b' || ev.key === 'B') state.menuOpen = !state.menuOpen;
    else if (ev.key === 'Escape') { state.buildChoice = null; state.selected = null; }
  });
}
