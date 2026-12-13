// Read-only helpers over the game state (visibility refresh, enemy counts). Pure: no DOM/window access.
import { worldToTile } from './grid.js';
import { computeVisible, makeViewer, MATE_VIEW, tileVisibleIn, updateExplored } from './visibility.js';

/** Recompute state.visible from the SWAT side (player + mates) and accumulate state.explored. */
export function refreshVisibility(state) {
  if (state.player && !state.player.alive) return; // after death keep the last snapshot on screen
  const viewers = [];
  for (const a of state.actors) {
    if (a.team !== 'swat' || !a.alive) continue;
    viewers.push(makeViewer(a, a.role === 'player' ? undefined : MATE_VIEW));
  }
  computeVisible(state.grid, viewers, state.visible);
  updateExplored(state.explored, state.visible);
}

export const isTileVisible = (state, tx, ty) => tileVisibleIn(state.visible, tx, ty, state.grid.w);

/** SWAT actors are always visible; everything else needs a visible tile. */
export function isActorVisible(state, actor) {
  return actor.team === 'swat' || isTileVisible(state, worldToTile(actor.x), worldToTile(actor.y));
}

export function enemiesRemaining(state) {
  return state.actors.reduce((n, a) => n + (a.role === 'enemy' && a.alive ? 1 : 0), 0);
}

export const isFloorCleared = (state) => enemiesRemaining(state) === 0;
