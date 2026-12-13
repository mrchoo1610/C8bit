// Line of sight and grid raycast (DDA tile traversal, world px). Pure.
import { TILE_SIZE } from './constants.js';
import { worldToTile } from './grid.js';

const blockedAt = (grid, tx, ty, blocks) => (blocks === 'sight' ? grid.blocksSight(tx, ty) : grid.blocksBullet(tx, ty));

function initAxis(d, p, t) {
  if (d > 0) return { step: 1, delta: TILE_SIZE / d, max: ((t + 1) * TILE_SIZE - p) / d };
  if (d < 0) return { step: -1, delta: -TILE_SIZE / d, max: (t * TILE_SIZE - p) / d };
  return { step: 0, delta: Infinity, max: Infinity };
}

/**
 * Walk from (x0,y0) along `angle` up to `maxDist` and report the first blocking tile.
 * Returns { hit, x, y, dist, tileX, tileY }; when nothing blocks, hit=false and (x,y) is the ray end.
 */
export function raycast(grid, x0, y0, angle, maxDist, blocks = 'bullet') {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let tx = worldToTile(x0);
  let ty = worldToTile(y0);
  const ax = initAxis(dx, x0, tx);
  const ay = initAxis(dy, y0, ty);
  let t = 0;
  for (;;) {
    if (blockedAt(grid, tx, ty, blocks)) return { hit: true, x: x0 + dx * t, y: y0 + dy * t, dist: t, tileX: tx, tileY: ty };
    if (ax.max < ay.max) {
      t = ax.max;
      if (t > maxDist) break;
      tx += ax.step;
      ax.max += ax.delta;
    } else {
      t = ay.max;
      if (t > maxDist) break;
      ty += ay.step;
      ay.max += ay.delta;
    }
  }
  return { hit: false, x: x0 + dx * maxDist, y: y0 + dy * maxDist, dist: maxDist, tileX: null, tileY: null };
}

/**
 * True when a powder-cloud tile (grid.cloudMask, P14b) lies strictly between the two points: the viewer's own tile and
 * the target's tile never count, so a viewer inside the cloud still sees the tiles next to it.
 */
export function cloudInTheWay(grid, x0, y0, x1, y1) {
  const m = grid.cloudMask;
  if (!m) return false;
  let tx = worldToTile(x0);
  let ty = worldToTile(y0);
  const ex = worldToTile(x1);
  const ey = worldToTile(y1);
  if (tx === ex && ty === ey) return false;
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const dx = (x1 - x0) / dist;
  const dy = (y1 - y0) / dist;
  const ax = initAxis(dx, x0, tx);
  const ay = initAxis(dy, y0, ty);
  for (;;) {
    let t;
    if (ax.max < ay.max) { t = ax.max; tx += ax.step; ax.max += ax.delta; } else { t = ay.max; ty += ay.step; ay.max += ay.delta; }
    if (t > dist || (tx === ex && ty === ey) || !grid.inBounds(tx, ty)) return false;
    if (m[tx + ty * grid.w]) return true;
  }
}

/**
 * True when no tile of the given kind ('sight' | 'bullet') lies between the two points. 'sight' also respects the
 * powder cloud (clouds = true by default for 'sight'; pass false for light / sound checks). Bullets ignore clouds.
 */
export function hasLineOfSight(grid, x0, y0, x1, y1, blocks = 'sight', clouds = blocks === 'sight') {
  const dist = Math.hypot(x1 - x0, y1 - y0);
  const angle = Math.atan2(y1 - y0, x1 - x0);
  if (raycast(grid, x0, y0, angle, dist, blocks).hit) return false;
  return !(clouds && cloudInTheWay(grid, x0, y0, x1, y1));
}
