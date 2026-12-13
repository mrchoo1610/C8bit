// Flashbang: throw, flight, fuse, detonation (stun + noise). Pure. Spec: docs/specs/03-combat.md
import { TILE_SIZE } from './constants.js';
import { startAlert } from './ai-enemy.js';
import { alertAt, NOISE_RADIUS } from './combat.js';
import { GRENADE_SPEED, THROW_MAX, grenadeLanding, launchGrenade, registerGrenadeKind } from './grenade.js';
import { hasLineOfSight } from './los.js';

export { updateGrenades } from './grenade.js';
export const FLASH_SPEED = GRENADE_SPEED; // px/s
export const FLASH_MAX_THROW = THROW_MAX;
export const FLASH_RADIUS = 7 * TILE_SIZE;
export const FLASH_FUSE = 1.0; // s from release to bang
export const ENEMY_STUN = 3.5; // s
export const SWAT_STUN = 1.0; // s (player, mates, hostages)
export const FLASH_FACING = Math.PI / 3; // 60 deg: SWAT looking this close to the blast are blinded
export const MSG_NO_FLASH = 'HẾT LỰU ĐẠN CHOÁNG';

function angleBetween(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/** Landing point: toward the target, clamped to 6 tiles and stopped just before the first sight-blocking tile. */
export const flashLanding = (state, x, y, tx, ty) => grenadeLanding(state, x, y, tx, ty, 'sight');

/** Throw one flashbang from `actor` toward (tx,ty). Only the player has a limited stock. Returns true when thrown. */
export function throwFlashbang(state, actor, tx, ty) {
  if (!actor.alive) return false;
  if (actor.role === 'player') {
    if ((state.flashbangs ?? 0) <= 0) {
      state.messages.push({ text: MSG_NO_FLASH, ttl: 2 });
      return false;
    }
    state.flashbangs--;
  }
  const { land } = launchGrenade(state, actor, tx, ty, { kind: 'flash', fuse: FLASH_FUSE });
  state.events.push({ type: 'flashThrown', x: actor.x, y: actor.y, tx: land.x, ty: land.y, by: actor.id });
  return true;
}

function sees(state, g, c) {
  return hasLineOfSight(state.grid, g.lx, g.ly, c.x, c.y, 'sight', false);
}

function stunSwat(state, g, c, isPlayer) {
  const toBlast = Math.atan2(g.ly - c.y, g.lx - c.x);
  if (angleBetween(c.angle ?? 0, toBlast) > FLASH_FACING) return;
  if (isPlayer) c.flashed = SWAT_STUN;
  else c.stunned = Math.max(c.stunned ?? 0, SWAT_STUN);
  state.events.push({ type: 'flashed', id: c.id, x: c.x, y: c.y, player: isPlayer });
}

function applyBlast(state, g, rng) {
  for (const a of state.actors) {
    if (!a.alive) continue;
    const d = Math.hypot(a.x - g.lx, a.y - g.ly);
    if (a.role === 'enemy') {
      if (d <= FLASH_RADIUS && sees(state, g, a)) a.stunned = Math.max(a.stunned ?? 0, ENEMY_STUN);
      if (a.stunned > 0 && d <= NOISE_RADIUS) startAlert(state, a, g.lx, g.ly, rng);
    } else if (a.team === 'swat' && d <= FLASH_RADIUS && sees(state, g, a)) {
      stunSwat(state, g, a, a.role === 'player');
    }
  }
  for (const h of state.hostages ?? []) {
    // hostages have no facing: any hostage in range with LOS is dazed
    if (h.alive && Math.hypot(h.x - g.lx, h.y - g.ly) <= FLASH_RADIUS && sees(state, g, h)) h.stunned = SWAT_STUN;
  }
}

function detonate(state, g) {
  state.events.push({ type: 'flashBang', x: g.lx, y: g.ly });
  applyBlast(state, g, state.rng);
  alertAt(state, g.lx, g.ly, NOISE_RADIUS, g.team, g.owner); // stunned enemies ignore it (hearNoise) until the stun ends
}

registerGrenadeKind('flash', { detonate });
