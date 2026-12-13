// Stairwell helpers: positions, rooms, barricades.
import { TILE } from './constants.js';

export const otherStair = (id) => (id === 'A' ? 'B' : 'A');
export const stairPos = (sk, id) => (id === 'A' ? sk.stairA : sk.stairB);

/** Tile just outside the stairwell door (ring/hall side). */
export function stairProbe(sk, id) {
  return id === 'A' ? { x: sk.stairADoor.x - 1, y: sk.yc } : { x: sk.stairBDoor.x + 1, y: sk.yc };
}

/** The two stairwell rooms, as rooms index 0 (A) and 1 (B). */
export function stairRooms(sk) {
  return ['A', 'B'].map((id) => ({ ...sk.stairRects[id], name: `Stair ${id}` }));
}

export function placeStair(grid, sk, id, tile) {
  const p = stairPos(sk, id);
  grid.set(p.x, p.y, tile);
}

/** Barricade the upward flight: 3 COVER tiles beside the stair, away from the door. Returns the tiles (drawn as crates). */
export function barricadeStair(grid, sk, id) {
  const p = stairPos(sk, id);
  const dx = id === 'A' ? 1 : -1;
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) {
    grid.set(p.x + dx, p.y + dy, TILE.COVER);
    tiles.push({ x: p.x + dx, y: p.y + dy });
  }
  return tiles;
}
