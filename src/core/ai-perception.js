// Enemy perception: who can this enemy see? Pure.
import { TILE_SIZE } from './constants.js';
import { hasLineOfSight } from './los.js';
import { TUNING } from './tuning.js';

export const VIEW_HALF_ANGLE = Math.PI / 3; // 120 degree cone

/** Smallest signed difference a - b wrapped to (-PI, PI]. */
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** Can `enemy` see `target`? alerted = 360 degree awareness. */
export function canSee(state, enemy, target, alerted) {
  const dx = target.x - enemy.x;
  const dy = target.y - enemy.y;
  const dist = Math.hypot(dx, dy);
  if (dist > TUNING.enemySightTiles * TILE_SIZE) return false;
  const near = dist <= TUNING.enemyNoticeTiles * TILE_SIZE;
  if (!near && !alerted && Math.abs(angleDiff(Math.atan2(dy, dx), enemy.angle)) > VIEW_HALF_ANGLE) return false;
  return hasLineOfSight(state.grid, enemy.x, enemy.y, target.x, target.y, 'sight');
}

/** Nearest living SWAT actor the enemy can see, or null. */
export function findTarget(state, enemy, alerted) {
  let best = null;
  let bestD = Infinity;
  for (const a of state.actors) {
    if (a.team !== 'swat' || !a.alive) continue;
    const d = Math.hypot(a.x - enemy.x, a.y - enemy.y);
    if (d >= bestD || !canSee(state, enemy, a, alerted)) continue;
    best = a;
    bestD = d;
  }
  return best;
}
