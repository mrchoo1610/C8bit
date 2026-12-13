// Weapon table and ammo/reload logic. Pure.
import { TUNING } from './tuning.js';

export const WEAPONS = Object.freeze({
  carbine: { name: 'Carbine', damage: 34, rpm: 600, mag: 30, reserve: 120, reload: 2.2, spread: 0.035, moveSpread: 0.08, range: 900, auto: true },
  pistol: { name: 'Pistol', damage: 25, rpm: 300, mag: 15, reserve: 45, reload: 1.5, spread: 0.05, moveSpread: 0.09, range: 700, auto: false },
  ak: { name: 'AK', damage: TUNING.akDamage, rpm: 550, mag: 30, reserve: 90, reload: 2.5, spread: 0.06, moveSpread: 0.12, range: 850, auto: true },
});

export const statsOf = (w) => WEAPONS[w.type];

export function createWeapon(type) {
  const s = WEAPONS[type];
  if (!s) throw new Error(`unknown weapon: ${type}`);
  return { type, mag: s.mag, reserve: s.reserve, cooldown: 0, reloadTimer: 0 };
}

export const isReloading = (w) => w.reloadTimer > 0;

export function canFire(w) {
  return w.mag > 0 && w.cooldown <= 0 && w.reloadTimer <= 0;
}

/** Start a reload. Returns false when it is pointless (already reloading, full mag, no reserve). */
export function startReload(w) {
  if (isReloading(w) || w.mag >= statsOf(w).mag || w.reserve <= 0) return false;
  w.reloadTimer = statsOf(w).reload;
  return true;
}

function finishReload(w) {
  const n = Math.min(statsOf(w).mag - w.mag, w.reserve);
  w.mag += n;
  w.reserve -= n;
  w.reloadTimer = 0;
}

/** Advance timers. Returns true on the step the reload completes. */
export function tickWeapon(w, dt) {
  if (w.cooldown > 0) w.cooldown = Math.max(0, w.cooldown - dt);
  if (w.reloadTimer <= 0) return false;
  w.reloadTimer -= dt;
  if (w.reloadTimer > 0) return false;
  finishReload(w);
  return true;
}

/** Spend one round and start the cooldown. Returns false when the weapon cannot fire. */
export function consumeShot(w) {
  if (!canFire(w)) return false;
  w.mag -= 1;
  w.cooldown = 60 / statsOf(w).rpm;
  return true;
}

/** Trigger rule: automatic weapons fire while held; semi-auto needs a fresh press. */
export function triggerWants(w, held, wasHeld) {
  return statsOf(w).auto ? held : held && !wasHeld;
}
