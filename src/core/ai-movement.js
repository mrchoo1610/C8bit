// Enemy movement helpers: turning, steering toward points, following A* paths, opening doors. Pure.
import { TILE, TILE_SIZE } from './constants.js';
import { moveActor } from './collision.js';
import { tileCenter, worldToTile } from './grid.js';
import { alertAt, DOOR_NOISE_RADIUS } from './combat.js';
import { angleDiff } from './ai-perception.js';
import { findPath, nearestWalkable } from './pathfinding.js';

export const TURN_RATE = 6; // rad/s
export const REPATH_INTERVAL = 0.5; // s
const WAYPOINT_EPS = 5; // px
const GOAL_EPS = 16; // px: the final waypoint counts as reached this close (crowded goals)
const DOOR_REACH = 1.45 * TILE_SIZE;
const STUCK_TIME = 0.7;

/** Rotate e.angle toward `target` by at most rate*dt. Returns the remaining absolute difference. */
export function turnToward(e, target, dt, rate = TURN_RATE) {
  const d = angleDiff(target, e.angle);
  const step = rate * dt;
  e.angle = Math.abs(d) <= step ? target : e.angle + Math.sign(d) * step;
  return Math.abs(angleDiff(target, e.angle));
}

/** Move toward a world point with collision; returns the distance still to go. */
export function steer(state, e, px, py, speed, dt) {
  const dx = px - e.x;
  const dy = py - e.y;
  const dist = Math.hypot(dx, dy);
  const step = Math.min(speed * dt, dist);
  if (step > 0) {
    const x0 = e.x;
    const y0 = e.y;
    moveActor(state.grid, e, (dx / dist) * step, (dy / dist) * step);
    e.moveSpeed = dt > 0 ? Math.hypot(e.x - x0, e.y - y0) / dt : 0;
  }
  return dist - step;
}

/** Move by a velocity vector (strafing); returns nothing. */
export function slide(state, e, vx, vy, dt) {
  const x0 = e.x;
  const y0 = e.y;
  moveActor(state.grid, e, vx * dt, vy * dt);
  e.moveSpeed = dt > 0 ? Math.hypot(e.x - x0, e.y - y0) / dt : 0;
}

export const tileOf = (e) => ({ x: worldToTile(e.x), y: worldToTile(e.y) });

/** Ask for a path to tile (tx,ty); computed by followPath at most every REPATH_INTERVAL. */
export function setGoal(ai, tx, ty) {
  if (ai.goal && ai.goal.x === tx && ai.goal.y === ty) return;
  ai.goal = { x: tx, y: ty };
  ai.path = null; // recompute
}

export function clearGoal(ai) {
  ai.goal = null;
  ai.path = null;
  ai.stuck = 0;
}

function computePath(state, e, ai) {
  ai.repathTimer = REPATH_INTERVAL;
  const t = tileOf(e);
  const goal = nearestWalkable(state.grid, ai.goal.x, ai.goal.y) ?? ai.goal;
  ai.path = findPath(state.grid, t.x, t.y, goal.x, goal.y, { allowDoors: true, maxNodes: 4000 });
}

/** Open a closed door tile (door event + noise). */
export function openDoor(state, e, tx, ty) {
  state.grid.set(tx, ty, TILE.DOOR_OPEN);
  const x = tileCenter(tx);
  const y = tileCenter(ty);
  state.events.push({ type: 'door', x, y, open: true, by: e.id });
  if (e.role === 'enemy') alertAt(state, x, y, DOOR_NOISE_RADIUS, e.team, e.id); // mates and hostages are quiet
}

function noteProgress(ai, moved, expected, dt) {
  ai.stuck = moved < expected * 0.25 ? (ai.stuck ?? 0) + dt : 0;
  if (ai.stuck > STUCK_TIME) {
    ai.stuck = 0;
    ai.path = null; // force a repath (respecting REPATH_INTERVAL)
  }
}

/**
 * Walk along ai.goal. Returns 'arrived' | 'moving' | 'blocked' (no path) | 'none' (no goal).
 */
export function followPath(state, e, ai, dt, speed) {
  if (!ai.goal) return 'none';
  ai.repathTimer = Math.max(0, (ai.repathTimer ?? 0) - dt);
  if (!ai.path) {
    if (ai.repathTimer > 0) return 'moving';
    computePath(state, e, ai);
    if (!ai.path) return 'blocked';
  }
  while (ai.path.length) {
    const eps = ai.path.length === 1 ? GOAL_EPS : WAYPOINT_EPS;
    if (Math.hypot(tileCenter(ai.path[0].x) - e.x, tileCenter(ai.path[0].y) - e.y) >= eps) break;
    ai.path.shift();
  }
  if (ai.path.length === 0) return 'arrived';
  const next = ai.path[0];
  const px = tileCenter(next.x);
  const py = tileCenter(next.y);
  if (state.grid.get(next.x, next.y) === TILE.DOOR_CLOSED && Math.hypot(px - e.x, py - e.y) <= DOOR_REACH) {
    openDoor(state, e, next.x, next.y);
  }
  const before = { x: e.x, y: e.y };
  steer(state, e, px, py, speed, dt);
  const moved = Math.hypot(e.x - before.x, e.y - before.y);
  turnToward(e, Math.atan2(py - before.y, px - before.x), dt);
  noteProgress(ai, moved, speed * dt, dt);
  return 'moving';
}
