// AI reaction to fire patches (P14c): an actor standing in a burning tile steps to the nearest tile that is not burning.
// Pure. Spec: docs/specs/03-combat.md "Kitchen gas cylinders (P14c)" (leak evade lives in ai-team.js: startFlee / runFlee).
import { steer, turnToward } from './ai-movement.js';
import { isBurning } from './gas-query.js';
import { tileCenter, worldToTile } from './grid.js';

const ESCAPE_SPEED = 1.15;
const MAX_STEPS = 8;

/** Nearest walkable tile (4-neighbour BFS over walkable tiles) that is not burning, or null. */
export function nearestSafeTile(state, tx, ty) {
  const { grid } = state;
  const seen = new Set([tx + ty * grid.w]);
  let frontier = [{ x: tx, y: ty }];
  for (let step = 0; step < MAX_STEPS && frontier.length; step++) {
    const next = [];
    for (const t of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = t.x + dx;
        const y = t.y + dy;
        const k = x + y * grid.w;
        if (seen.has(k) || !grid.isWalkable(x, y)) continue;
        seen.add(k);
        if (!isBurning(state, x, y)) return { x, y };
        next.push({ x, y });
      }
    }
    frontier = next;
  }
  return null;
}

/** True when the actor stands in a burning tile (it then moves out and skips its other behaviour this step). */
export function escapeFire(state, a, dt) {
  if (!state.grid.fireMask) return false;
  const tx = worldToTile(a.x);
  const ty = worldToTile(a.y);
  if (!isBurning(state, tx, ty)) return false;
  const t = nearestSafeTile(state, tx, ty);
  if (!t) return false;
  const px = tileCenter(t.x);
  const py = tileCenter(t.y);
  steer(state, a, px, py, a.speed * ESCAPE_SPEED, dt);
  turnToward(a, Math.atan2(py - a.y, px - a.x), dt);
  return true;
}

