// Tile grid. Out-of-bounds tiles behave as walls.
import { TILE, TILE_PROPS, TILE_SIZE } from './constants.js';

export class Grid {
  constructor(w, h, fill = TILE.WALL) {
    this.w = w;
    this.h = h;
    this.cells = new Uint8Array(w * h).fill(fill);
    this.cloudMask = null; // P14b: Uint8Array (1 = powder cloud tile, blocks sight) or null; set by core/extinguishers.js
    this.fireMask = null; // P14c: Uint8Array (1 = burning tile) or null; set by core/gas.js, read by pathfinding
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(x, y) {
    return this.inBounds(x, y) ? this.cells[y * this.w + x] : TILE.WALL;
  }

  set(x, y, v) {
    if (this.inBounds(x, y)) this.cells[y * this.w + x] = v;
  }

  isWalkable(x, y) {
    return TILE_PROPS[this.get(x, y)].walkable;
  }

  blocksSight(x, y) {
    return TILE_PROPS[this.get(x, y)].blocksSight;
  }

  blocksBullet(x, y) {
    return TILE_PROPS[this.get(x, y)].blocksBullet;
  }

  clone() {
    const g = new Grid(this.w, this.h);
    g.cells.set(this.cells);
    return g;
  }
}

export const worldToTile = (px) => Math.floor(px / TILE_SIZE);
export const tileCenter = (t) => t * TILE_SIZE + TILE_SIZE / 2;
