// Enemy frag decision: a terrorist that knows where a camping SWAT actor is lobs a frag at it. Each gate is exported
// separately through fragGate() so it can be tested alone. Pure. Spec: docs/specs/03-combat.md "Frag grenades (P14)".
import { TILE_SIZE } from './constants.js';
import { grenadeLanding } from './grenade.js';
import { hasLineOfSight } from './los.js';
import { throwFrag } from './frag.js';
import { TUNING } from './tuning.js';

/** Deterministic 0..1 hash of a string + seed (does not touch any rng stream, so spawns stay unchanged). */
function hash01(str, seed) {
  let h = (seed ^ 0x811c9dc5) >>> 0;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

/** Does this enemy carry a frag? Seeded per enemy id; only floors from TUNING.fragMinFloor on. */
export function carriesFrag(state, enemy) {
  if ((state.floorIndex ?? 0) < TUNING.fragMinFloor) return false;
  return hash01(enemy.id, state.seed ?? 0) < TUNING.fragCarryChance;
}

/**
 * Track how long the target has been shielded by a wall / cover while the enemy still knows where it is.
 * Call every engage tick: seen = the target (or null when out of sight).
 */
export function updateCoverTime(state, e, ai, seen, dt) {
  if (!seen) return; // lost sight: keep the timer for the short grace period before the search
  const shielded = !hasLineOfSight(state.grid, e.x, e.y, seen.x, seen.y, 'bullet');
  ai.coverTime = shielded ? (ai.coverTime ?? 0) + dt : 0;
}

/** Name of the first gate that stops the throw, or null when the enemy may throw now. */
export function fragGate(state, e, ai) {
  if (!(ai.frags > 0)) return 'noFrag';
  if (state.fragCooldown > 0) return 'cooldown';
  const t = ai.lastKnown;
  if (!t) return 'noTarget';
  if ((ai.coverTime ?? 0) < TUNING.fragCoverTime) return 'coverTime';
  const d = Math.hypot(t.x - e.x, t.y - e.y) / TILE_SIZE;
  if (d < TUNING.fragMinTiles || d > TUNING.fragMaxTiles) return 'distance';
  const iso = TUNING.fragIsolationTiles * TILE_SIZE;
  if (state.actors.some((a) => a !== e && a.role === 'enemy' && a.alive && Math.hypot(a.x - t.x, a.y - t.y) < iso)) return 'allies';
  // the grenade may stop short of the target: never throw one that would land inside its own blast radius
  const land = grenadeLanding(state, e.x, e.y, t.x, t.y, 'sight', true);
  if (Math.hypot(land.x - e.x, land.y - e.y) < TUNING.fragRadiusTiles * TILE_SIZE) return 'selfSafe';
  return null;
}

/** Throw a frag at the last known position when every gate passes. Returns true when thrown. */
export function tryThrowFrag(state, e, ai) {
  if (fragGate(state, e, ai) !== null) return false;
  if (!throwFrag(state, e, ai.lastKnown.x, ai.lastKnown.y)) return false;
  ai.frags--;
  ai.coverTime = 0;
  state.fragCooldown = TUNING.fragCooldown;
  return true;
}

/** A frag carrier waits behind its position (instead of advancing on a camper) until the throw window has passed. */
export function holdForFrag(ai) {
  return ai.frags > 0 && (ai.coverTime ?? 0) < TUNING.fragCoverTime + 1;
}
