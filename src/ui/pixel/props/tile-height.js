// Height in art px of a tile's solid mass (0 = flat floor). Pure; lives apart from tiles.js so tests need no canvas.
import { TILE } from '../../../core/constants.js';
import { COVER_H, WALL_H } from './wall-h.js';

export function tileHeight(t) {
  if (t === TILE.WALL || t === TILE.DOOR_CLOSED || t === TILE.ELEVATOR) return WALL_H;
  if (t === TILE.COVER) return COVER_H;
  return 0;
}
