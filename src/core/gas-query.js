// Read-only helpers over the kitchen gas cylinders and fire patches (P14c). No imports from combat / gas, so combat.js
// (mate fire check) and the AI can use them without import cycles. Spec: docs/specs/03-combat.md "Kitchen gas cylinders".
import { TILE_SIZE } from './constants.js';
import { tileCenter } from './grid.js';
import { TUNING } from './tuning.js';

/** Cylinders of the current floor that still stand (intact, leaking or primed by a chain reaction). */
export const standingCylinders = (state) => (state.floor?.gasCylinders ?? []).filter((c) => c.state !== 'boom');

/** Standing cylinder on tile (tx,ty) or null. */
export const cylinderAt = (state, tx, ty) => (state.floor?.gasCylinders ?? []).find((c) => c.tx === tx && c.ty === ty && c.state !== 'boom') ?? null;

/** True when tile (tx,ty) is burning (grid.fireMask). */
export function isBurning(state, tx, ty) {
  const m = state.grid?.fireMask;
  return !!m && state.grid.inBounds(tx, ty) && m[tx + ty * state.grid.w] === 1;
}

function angleGap(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Mates never fire past a cylinder: true when a standing cylinder lies closer than the target, within `cone` rad of the
 * firing line, and within gasMateBlockTiles of a living SWAT member (the shooter included).
 */
export function gasBlocksShot(state, shooter, angle, dist, cone) {
  if (shooter.team !== 'swat') return false;
  const near = TUNING.gasMateBlockTiles * TILE_SIZE;
  for (const c of standingCylinders(state)) {
    const cx = tileCenter(c.tx);
    const cy = tileCenter(c.ty);
    const d = Math.hypot(cx - shooter.x, cy - shooter.y);
    if (d < 1e-6 || d >= dist) continue;
    if (angleGap(Math.atan2(cy - shooter.y, cx - shooter.x), angle) > cone) continue;
    if (state.actors.some((a) => a.alive && a.team === 'swat' && Math.hypot(a.x - cx, a.y - cy) <= near)) return true;
  }
  return false;
}
