// Hitscan combat. Pure.
import { TILE_SIZE } from './constants.js';
import { difficulty } from './difficulty.js';
import { gasBlocksShot } from './gas-query.js';
import { raycast } from './los.js';
import { canFire, consumeShot, startReload, statsOf } from './weapons.js';

export const NOISE_RADIUS = 18 * TILE_SIZE;
export const TRACER_TTL = 0.06;
const NOISE_TTL = 0.5;

export const FOOTSTEP_RADIUS = 3 * TILE_SIZE;
export const DOOR_NOISE_RADIUS = 5 * TILE_SIZE;

/**
 * Record a noise (passes through walls). Enemies of the other team react to it once (`fresh`)
 * when game-state dispatches noises; `team` is the noise maker's team, `source` its actor id.
 */
export function alertAt(state, x, y, radius = NOISE_RADIUS, team = 'swat', source = null) {
  (state.noises ??= []).push({ x, y, radius, ttl: NOISE_TTL, team, source, fresh: true });
}

/** Aim spread in radians: base + moveSpread * speed fraction; walking halves it. */
export function computeSpread(shooter) {
  const s = statsOf(shooter.weapon);
  const frac = Math.min(1, (shooter.moveSpeed ?? 0) / (shooter.speed || 1));
  const spread = s.spread + s.moveSpread * frac;
  const total = shooter.walking ? spread / 2 : spread;
  return total + (shooter.extraSpread ?? 0);
}

/** Distance along the ray at which it enters the circle, or null when it misses. */
function circleEntry(x0, y0, dx, dy, c) {
  const px = c.x - x0;
  const py = c.y - y0;
  const along = px * dx + py * dy;
  const perp2 = px * px + py * py - along * along;
  const r2 = c.radius * c.radius;
  if (perp2 > r2) return null;
  const t = along - Math.sqrt(r2 - perp2);
  if (along < 0 && t < 0) return null;
  return Math.max(0, t);
}

function nearestTarget(state, shooter, x0, y0, angle, maxDist) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let best = null;
  const consider = (c, isHostage) => {
    if (!c.alive || c === shooter) return;
    if (!isHostage && c.team === shooter.team) return;
    const t = circleEntry(x0, y0, dx, dy, c);
    if (t !== null && t <= maxDist && (!best || t < best.t)) best = { c, t, isHostage };
  };
  for (const a of state.actors) consider(a, false);
  for (const h of state.hostages ?? []) consider(h, true);
  return best;
}

export function applyDamage(state, shooter, hit, damage, x, y) {
  const { c, isHostage } = hit;
  if (!isHostage && c.team === 'swat' && damage > 0 && state.difficulty && state.difficulty !== 'normal') {
    damage = Math.max(1, Math.round(damage * difficulty(state.difficulty).damagePercent / 100));
  }
  c.hp = (c.hp ?? 100) - damage;
  state.events.push({ type: 'hit', x, y, target: c.id, damage, hostage: isHostage, shooter: shooter.id, sx: shooter.x, sy: shooter.y });
  if (shooter.role === 'player' && !isHostage) state.stats.hits++;
  if (c.hp > 0) return;
  c.hp = 0;
  c.alive = false;
  state.events.push({ type: 'kill', x: c.x, y: c.y, target: c.id, by: shooter.id, sx: shooter.x, sy: shooter.y, hostage: isHostage });
  if (isHostage) {
    state.stats.hostagesLost++;
    state.messages.push({ text: 'Hostage killed!', ttl: 3 });
  } else if (shooter.team === 'swat' && c.team !== 'swat') {
    state.stats.kills++;
  }
}

/** True when friendly `c` stands closer than the target and within `cone` rad of the firing line (in front). */
function inFriendlyCone(shooter, c, angle, dist, cone) {
  const dx = c.x - shooter.x;
  const dy = c.y - shooter.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-6 || d >= dist) return false;
  let diff = Math.atan2(dy, dx) - angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) <= cone;
}

/**
 * Can `shooter` shoot at (tx,ty) without a wall/cover in between and without a hostage or a
 * same-team actor on the line closer than the point? Used by AI to hold fire.
 * `friendlyCone` (rad, optional): friendlies/hostages closer than the target and within this angle
 * of the firing line also block (teammates use ~15 degrees).
 */
export function isLineOfFireClear(state, shooter, tx, ty, friendlyCone = 0) {
  const dist = Math.hypot(tx - shooter.x, ty - shooter.y);
  const angle = Math.atan2(ty - shooter.y, tx - shooter.x);
  if (raycast(state.grid, shooter.x, shooter.y, angle, dist, 'bullet').hit) return false;
  if (friendlyCone > 0 && gasBlocksShot(state, shooter, angle, dist, friendlyCone)) return false; // P14c: no shots past a cylinder
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const blocks = (c) => {
    if (!c.alive || c === shooter) return false;
    const t = circleEntry(shooter.x, shooter.y, dx, dy, { x: c.x, y: c.y, radius: c.radius + 3 });
    if (t !== null && t < dist - c.radius) return true;
    return friendlyCone > 0 && inFriendlyCone(shooter, c, angle, dist, friendlyCone);
  };
  return !state.actors.some((a) => a.team === shooter.team && blocks(a))
    && !(state.hostages ?? []).some((h) => blocks(h));
}

/** Fire one hitscan bullet (spread applied here). Does not spend ammo. */
export function fireHitscan(state, shooter, angle, rng) {
  const w = statsOf(shooter.weapon);
  const a = angle + (rng.next() * 2 - 1) * computeSpread(shooter);
  const wall = raycast(state.grid, shooter.x, shooter.y, a, w.range, 'bullet');
  const reach = wall.hit ? wall.dist : w.range;
  const hit = nearestTarget(state, shooter, shooter.x, shooter.y, a, reach);
  const dist = hit ? hit.t : reach;
  const x1 = shooter.x + Math.cos(a) * dist;
  const y1 = shooter.y + Math.sin(a) * dist;
  state.tracers.push({ x0: shooter.x, y0: shooter.y, x1, y1, ttl: TRACER_TTL, angle: a, shooter: shooter.id, wall: !hit && wall.hit });
  state.events.push({ type: 'shot', x: shooter.x, y: shooter.y, shooter: shooter.id, angle: a, weapon: shooter.weapon.type });
  alertAt(state, shooter.x, shooter.y, NOISE_RADIUS, shooter.team, shooter.id);
  if (hit) applyDamage(state, shooter, hit, w.damage, x1, y1);
  else if (wall.hit) state.events.push({ type: 'impact', x: x1, y: y1, tx: wall.tileX, ty: wall.tileY, by: shooter.id, sx: shooter.x, sy: shooter.y });
  return hit ? hit.c : null;
}

export function reloadWeapon(state, actor) {
  if (!startReload(actor.weapon)) return false;
  state.events.push({ type: 'reload', x: actor.x, y: actor.y, actor: actor.id });
  return true;
}

/** Trigger pulled: fire if possible; an empty magazine starts a reload instead. Returns true if a shot was fired. */
export function shootWeapon(state, shooter) {
  const w = shooter.weapon;
  if (w.mag === 0) {
    reloadWeapon(state, shooter);
    return false;
  }
  if (!canFire(w) || !consumeShot(w)) return false;
  if (shooter.role === 'player') state.stats.shots++;
  fireHitscan(state, shooter, shooter.angle, state.rng);
  return true;
}
