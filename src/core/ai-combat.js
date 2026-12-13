// Enemy shooting behaviour: reaction delay, bursts, strafing. Pure.
import { isLineOfFireClear, shootWeapon } from './combat.js';
import { slide, tileOf, turnToward } from './ai-movement.js';
import { angleDiff } from './ai-perception.js';
import { statsOf } from './weapons.js';
import { TUNING } from './tuning.js';
import { TILE_SIZE } from './constants.js';

const AIM_TOLERANCE = 0.15; // rad
const STRAFE_SPEED = 0.35; // fraction of enemy speed
const GUN_REFILL = 30; // enemies never run completely dry

export function startEngage(ai, rng) {
  ai.state = 'engage';
  ai.alerted = true;
  ai.reaction = rng.range(TUNING.reactionMin, TUNING.reactionMax);
  ai.burstLeft = 0;
  ai.burstPause = 0;
  ai.lostTimer = 0;
  ai.blockedTime = 0;
  ai.strafe = 0;
  ai.strafeTimer = 0;
  ai.goal = null;
  ai.path = null;
}

/** Extra spread (rad) for an enemy shot: grows with distance; the first round of a burst is sloppier. */
export function shotSpread(e, target, first) {
  const tiles = Math.hypot(target.x - e.x, target.y - e.y) / TILE_SIZE;
  const spread = TUNING.enemySpreadBase + TUNING.enemySpreadPerTile * tiles;
  return first ? spread * TUNING.firstShotSpreadMul : spread;
}

/** Half-angle around the firing line in which a hostage/friendly makes the enemy hold fire. */
function holdFireCone(e, target, first) {
  return statsOf(e.weapon).spread + shotSpread(e, target, first);
}

/** Could a bullet fired along the weapon's current facing (worst-case spread) hit a hostage nearer than the target? */
function hostageNearAim(state, e, target, first) {
  const w = statsOf(e.weapon);
  const cone = w.spread + w.moveSpread + shotSpread(e, target, first);
  const dist = Math.hypot(target.x - e.x, target.y - e.y);
  return (state.hostages ?? []).some((h) => {
    if (!h.alive) return false;
    const d = Math.hypot(h.x - e.x, h.y - e.y);
    if (d >= dist) return false;
    return Math.abs(angleDiff(Math.atan2(h.y - e.y, h.x - e.x), e.angle)) <= cone + Math.atan2(h.radius, d);
  });
}

/**
 * Fire a burst at `target` once the reaction delay is over and the weapon is aimed.
 * Returns false when a wall/cover/friendly blocks the line of fire (caller may reposition).
 */
export function updateFire(state, e, ai, target, dt, rng) {
  const clear = isLineOfFireClear(state, e, target.x, target.y, holdFireCone(e, target, ai.burstLeft <= 0));
  if (ai.reaction > 0) {
    ai.reaction -= dt;
    return clear;
  }
  if (ai.burstPause > 0) {
    ai.burstPause -= dt;
    return clear;
  }
  const aim = Math.atan2(target.y - e.y, target.x - e.x);
  if (Math.abs(angleDiff(aim, e.angle)) > AIM_TOLERANCE || e.weapon.reloadTimer > 0) return clear;
  if (!clear || hostageNearAim(state, e, target, ai.burstLeft <= 0)) return false; // hold fire
  if (e.weapon.mag === 0 && e.weapon.reserve === 0) e.weapon.reserve = GUN_REFILL;
  if (ai.burstLeft <= 0) {
    ai.burstLeft = rng.int(TUNING.burstMin, TUNING.burstMax);
    ai.firstShot = true;
  }
  e.extraSpread = shotSpread(e, target, ai.firstShot);
  if (!shootWeapon(state, e)) return true;
  ai.firstShot = false;
  ai.burstLeft--;
  if (ai.burstLeft <= 0) ai.burstPause = rng.range(TUNING.burstPauseMin, TUNING.burstPauseMax);
  return true;
}

/** Small sideways movement while engaging. */
export function updateStrafe(state, e, ai, target, dt, rng, allowed) {
  ai.strafeTimer -= dt;
  if (ai.strafeTimer <= 0) {
    ai.strafe = rng.pick([-1, 0, 1]);
    ai.strafeTimer = rng.range(0.6, 1.4);
  }
  if (ai.strafe === 0) return;
  const a = Math.atan2(target.y - e.y, target.x - e.x) + (Math.PI / 2) * ai.strafe;
  const x0 = e.x;
  const y0 = e.y;
  const v = e.speed * STRAFE_SPEED;
  slide(state, e, Math.cos(a) * v, Math.sin(a) * v, dt);
  const t = tileOf(e);
  if (!allowed(t.x, t.y)) {
    e.x = x0;
    e.y = y0;
    ai.strafe = -ai.strafe;
  }
}

/** Face the target at the standard turn rate. */
export function aimAt(e, target, dt) {
  return turnToward(e, Math.atan2(target.y - e.y, target.x - e.x), dt);
}
