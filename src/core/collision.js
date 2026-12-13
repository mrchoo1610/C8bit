// Circle-vs-grid collision shared by the player and AI actors. Pure.
import { TILE_SIZE } from './constants.js';
import { worldToTile } from './grid.js';

/** Does a circle overlap any non-walkable tile? */
export function circleHitsGrid(grid, cx, cy, r) {
  const x0 = worldToTile(cx - r);
  const x1 = worldToTile(cx + r);
  const y0 = worldToTile(cy - r);
  const y1 = worldToTile(cy + r);
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (grid.isWalkable(tx, ty)) continue;
      if (circleOverlapsTile(cx, cy, r, tx, ty)) return true;
    }
  }
  return false;
}

export function circleOverlapsTile(cx, cy, r, tx, ty) {
  const nx = Math.max(tx * TILE_SIZE, Math.min(cx, (tx + 1) * TILE_SIZE));
  const ny = Math.max(ty * TILE_SIZE, Math.min(cy, (ty + 1) * TILE_SIZE));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

/** Move actor by (dx, dy), X then Y, sub-stepped so it never tunnels. Mutates actor. */
export function moveActor(grid, actor, dx, dy) {
  const maxStep = Math.max(1, actor.radius * 0.5);
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / maxStep));
  const sx = dx / n;
  const sy = dy / n;
  for (let i = 0; i < n; i++) {
    if (sx !== 0 && !circleHitsGrid(grid, actor.x + sx, actor.y, actor.radius)) actor.x += sx;
    if (sy !== 0 && !circleHitsGrid(grid, actor.x, actor.y + sy, actor.radius)) actor.y += sy;
  }
}
