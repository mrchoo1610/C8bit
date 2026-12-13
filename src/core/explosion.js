// Shared explosion helpers for frag grenades (P14) and gas cylinders (P14c): falloff damage blocked by walls / cover,
// door blow-open, shrapnel marks. Pure; the caller decides radius / damage / noise. Spec: docs/specs/03-combat.md.
import { TILE } from './constants.js';
import { applyDamage } from './combat.js';
import { tileCenter, worldToTile } from './grid.js';
import { raycast } from './los.js';

/** max * (1 - d / R) ^ exponent, 0 at / after the edge (d and R in the same unit). */
export function falloff(d, R, max, exponent) {
  if (d >= R) return 0;
  return max * (1 - d / R) ** exponent;
}

/**
 * Damage every living actor and hostage within radiusPx of (x,y) that has a clear bullet line to the blast (walls,
 * closed doors and cover shield; the blast's own tile must already be walkable). `src` is the damage source
 * ({ id, team, role, x, y }): kill credit, kill feed and stats work as for gunshots. Rounded, min 1.
 */
export function blastDamage(state, src, x, y, radiusPx, max, exponent) {
  const hit = (c, isHostage) => {
    const d = Math.hypot(c.x - x, c.y - y);
    if (d >= radiusPx) return;
    const angle = Math.atan2(c.y - y, c.x - x);
    if (raycast(state.grid, x, y, angle, d, 'bullet').hit) return;
    const dmg = Math.max(1, Math.round(falloff(d, radiusPx, max, exponent)));
    applyDamage(state, src, { c, isHostage }, dmg, c.x, c.y);
  };
  for (const a of [...state.actors]) if (a.alive) hit(a, false);
  for (const h of state.hostages ?? []) if (h.alive) hit(h, true);
}

/** Closed doors within radiusPx of (x,y) become DOOR_OPEN (door events with blown: true). */
export function blowDoors(state, x, y, radiusPx, owner) {
  const t0x = worldToTile(x - radiusPx);
  const t1x = worldToTile(x + radiusPx);
  const t0y = worldToTile(y - radiusPx);
  const t1y = worldToTile(y + radiusPx);
  for (let ty = t0y; ty <= t1y; ty++) {
    for (let tx = t0x; tx <= t1x; tx++) {
      if (state.grid.get(tx, ty) !== TILE.DOOR_CLOSED) continue;
      if (Math.hypot(tileCenter(tx) - x, tileCenter(ty) - y) > radiusPx) continue;
      state.grid.set(tx, ty, TILE.DOOR_OPEN);
      state.events.push({ type: 'door', x: tileCenter(tx), y: tileCenter(ty), open: true, by: owner, blown: true });
    }
  }
}

/** `want` shrapnel marks on walls within reachPx of (x,y): impact events with frag: true (bullet holes, no sound). */
export function shrapnel(state, x, y, reachPx, rays, want, rng) {
  const off = rng.range(0, Math.PI * 2);
  let n = 0;
  for (let i = 0; i < rays && n < want; i++) {
    const a = off + (i / rays) * Math.PI * 2 + rng.range(-0.1, 0.1);
    const r = raycast(state.grid, x, y, a, reachPx, 'bullet');
    if (!r.hit) continue;
    state.events.push({ type: 'impact', x: r.x, y: r.y, frag: true });
    n++;
  }
  return n;
}
