// Thrown grenades shared by flashbangs and frags: launch, flight, fuse, per-kind hooks. Pure. Spec: docs/specs/03-combat.md
import { TILE_SIZE } from './constants.js';
import { worldToTile } from './grid.js';
import { raycast } from './los.js';

export const GRENADE_SPEED = 500; // px/s
export const THROW_MAX = 6 * TILE_SIZE;
const WALL_GAP = 4; // px left between the grenade and the wall it stops at

const KINDS = {};

/** Register a grenade kind: hooks = { detonate(state, g), land?(state, g), tick?(state, g, dt) }. */
export function registerGrenadeKind(kind, hooks) {
  KINDS[kind] = hooks;
}

/**
 * Landing point: toward the target, clamped to 6 tiles and stopped just before the first tile that blocks `blocks`
 * ('sight' | 'bullet'). `clearTile` additionally backs out of a tile nobody can stand on (cover).
 */
export function grenadeLanding(state, x, y, tx, ty, blocks = 'sight', clearTile = false) {
  const angle = Math.atan2(ty - y, tx - x);
  let dist = Math.min(Math.hypot(tx - x, ty - y), THROW_MAX);
  const wall = raycast(state.grid, x, y, angle, dist, blocks);
  if (wall.hit) dist = Math.max(0, wall.dist - WALL_GAP);
  if (clearTile) {
    while (dist > 0 && !state.grid.isWalkable(worldToTile(x + Math.cos(angle) * dist), worldToTile(y + Math.sin(angle) * dist))) dist -= 4;
    dist = Math.max(0, dist);
  }
  return { x: x + Math.cos(angle) * dist, y: y + Math.sin(angle) * dist, dist, angle };
}

/** Put a grenade in flight from `actor` to a landing point (see grenadeLanding). Returns { grenade, land }. */
export function launchGrenade(state, actor, tx, ty, { kind, fuse, blocks = 'sight', clearTile = false }) {
  const land = grenadeLanding(state, actor.x, actor.y, tx, ty, blocks, clearTile);
  const grenade = {
    kind, x0: actor.x, y0: actor.y, x: actor.x, y: actor.y, lx: land.x, ly: land.y,
    flight: land.dist / GRENADE_SPEED, age: 0, fuse, owner: actor.id, team: actor.team,
  };
  (state.grenades ??= []).push(grenade);
  return { grenade, land };
}

/** Advance all grenades by dt: fly toward the landing point, call the kind's hooks, detonate when the fuse runs out. */
export function updateGrenades(state, dt) {
  const list = state.grenades;
  if (!list || list.length === 0) return;
  for (const g of list) {
    const k = KINDS[g.kind ?? 'flash'];
    g.age += dt;
    const f = g.flight > 0 ? Math.min(1, g.age / g.flight) : 1;
    g.x = g.x0 + (g.lx - g.x0) * f;
    g.y = g.y0 + (g.ly - g.y0) * f;
    if (!g.landed && g.age >= g.flight) {
      g.landed = true;
      k?.land?.(state, g);
    }
    k?.tick?.(state, g, dt);
    if (g.age >= g.fuse) {
      g.done = true;
      k?.detonate(state, g);
    }
  }
  state.grenades = state.grenades.filter((g) => !g.done);
}
