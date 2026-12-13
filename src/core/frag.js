// Frag grenade: throw (player H / enemy AI), flight, blast damage with falloff and cover, doors, noise. Pure.
// Spec: docs/specs/03-combat.md "Frag grenades (P14)". Shares the projectile code with the flashbang (grenade.js).
import { TILE_SIZE } from './constants.js';
import { alertAt } from './combat.js';
import { blastDamage, blowDoors, falloff, shrapnel } from './explosion.js';
import { blastGas } from './gas.js';
import { startFlee } from './ai-team.js';
import { launchGrenade, registerGrenadeKind } from './grenade.js';
import { blastBurst } from './extinguishers.js';
import { TUNING } from './tuning.js';

export const MSG_NO_FRAG = 'HẾT LỰU ĐẠN NỔ';
export const BEEP_TIMES = [0.5, 0.25]; // s before the blast: warning beeps
const SHRAPNEL_REACH = 3 * TILE_SIZE;
const SHRAPNEL_RAYS = 14;

/** Damage at distance d (px) from the blast centre: fragDamage * (1 - d / R) ^ fragExponent, 0 at/after the edge. */
export function fragDamage(d) {
  return falloff(d, TUNING.fragRadiusTiles * TILE_SIZE, TUNING.fragDamage, TUNING.fragExponent);
}

/** Throw a frag from `actor` toward (tx,ty). The player spends state.frags; enemies are limited by their AI. */
export function throwFrag(state, actor, tx, ty) {
  if (!actor.alive) return false;
  if (actor.role === 'player') {
    if ((state.frags ?? 0) <= 0) {
      state.messages.push({ text: MSG_NO_FRAG, ttl: 2 });
      return false;
    }
    state.frags--;
  }
  // flies over low cover, stops at walls / closed doors, never lands inside a cover tile
  const { land } = launchGrenade(state, actor, tx, ty, { kind: 'frag', fuse: TUNING.fragFuse, blocks: 'sight', clearTile: true });
  state.events.push({ type: 'fragThrown', x: actor.x, y: actor.y, tx: land.x, ty: land.y, by: actor.id, team: actor.team });
  return true;
}

/** +1 frag for the player after a cleared floor (capped). */
export function addFrag(state, n = 1) {
  state.frags = Math.min(TUNING.fragMax, (state.frags ?? 0) + n);
}

/** Per-step timers (enemy throw cooldown). */
export function tickFrags(state, dt) {
  if (state.fragCooldown > 0) state.fragCooldown = Math.max(0, state.fragCooldown - dt);
}

// ---------- hooks ----------

function onLand(state, g) {
  state.events.push({ type: 'fragLanded', x: g.lx, y: g.ly, by: g.owner, team: g.team });
  const left = Math.max(0, g.fuse - g.age);
  const trigger = TUNING.fragFleeTiles * TILE_SIZE;
  for (const m of state.actors) {
    if (m.role !== 'mate' || !m.alive || m.stunned > 0) continue;
    if (Math.hypot(m.x - g.lx, m.y - g.ly) <= trigger) startFlee(state, m, g.lx, g.ly, left + 0.5);
  }
}

function onTick(state, g) {
  const left = g.fuse - g.age;
  g.beeps ??= 0;
  while (g.beeps < BEEP_TIMES.length && left <= BEEP_TIMES[g.beeps]) {
    state.events.push({ type: 'fragBeep', x: g.x, y: g.y, n: g.beeps });
    g.beeps++;
  }
}

function detonate(state, g) {
  const thrower = state.actors.find((a) => a.id === g.owner);
  // damage source: the thrower's identity (kill feed, credit) at the blast position (damage arcs point at the blast)
  const src = { id: g.owner, team: g.team, role: 'frag', x: g.lx, y: g.ly, thrower };
  state.events.push({ type: 'fragBlast', x: g.lx, y: g.ly, by: g.owner, team: g.team });
  const first = state.events.length;
  blastDamage(state, src, g.lx, g.ly, TUNING.fragRadiusTiles * TILE_SIZE, TUNING.fragDamage, TUNING.fragExponent);
  for (let i = first; i < state.events.length; i++) state.events[i].frag = true;
  blowDoors(state, g.lx, g.ly, TUNING.fragDoorTiles * TILE_SIZE, g.owner);
  blastBurst(state, g.lx, g.ly, thrower ?? src);
  shrapnel(state, g.lx, g.ly, SHRAPNEL_REACH, SHRAPNEL_RAYS, state.rng.int(3, 5), state.rng);
  blastGas(state, g.lx, g.ly, g.owner, g.team);
  alertAt(state, g.lx, g.ly, TUNING.fragNoiseTiles * TILE_SIZE, g.team, g.owner);
}

registerGrenadeKind('frag', { detonate, land: onLand, tick: onTick });
