// Enemy AI state machine: idle | patrol | alert | engage | search. Pure. Spec: docs/specs/04-ai.md
import { TILE_SIZE } from './constants.js';
import { worldToTile } from './grid.js';
import { hasLineOfSight } from './los.js';
import { nearestWalkable } from './pathfinding.js';
import { findTarget } from './ai-perception.js';
import { clearGoal, followPath, setGoal, slide, tileOf, turnToward } from './ai-movement.js';
import { aimAt, startEngage, updateFire, updateStrafe } from './ai-combat.js';
import { escapeFire } from './ai-gas.js';
import { runFlee } from './ai-team.js';
import { carriesFrag, holdForFrag, tryThrowFrag, updateCoverTime } from './ai-frag.js';
import { TUNING } from './tuning.js';

const HOLDER_CHANCE = 0.25;
const HOLDER_RADIUS = 3; // tiles around home when the room is unknown
const SEARCH_TIME = 4;
const LOSE_SIGHT_GRACE = 0.6;
const REPOSITION_AFTER = 1.2; // s without a clear shot before a non-holder moves
const ADVANCE_SPEED = 0.7; // fraction of enemy speed
const LOOK_RATE = 2.6; // rad/s (fast enough to follow the sweep)
const SHUFFLE_SPEED = 25; // px/s while stunned

// ---------- creation ----------

function boundsFor(state, home, roomId) {
  const r = (state.floor?.rooms ?? []).find((room) => room.id === roomId);
  if (r) return { x0: r.x, y0: r.y, x1: r.x + r.w - 1, y1: r.y + r.h - 1 };
  return { x0: home.x - HOLDER_RADIUS, y0: home.y - HOLDER_RADIUS, x1: home.x + HOLDER_RADIUS, y1: home.y + HOLDER_RADIUS };
}

/** Build the AI record of an enemy; spawn = { roomId, patrol:{x,y} } from the floor generator (optional). */
export function createEnemyAi(state, enemy, rng, spawn = null) {
  const home = tileOf(enemy);
  const holder = rng.chance(HOLDER_CHANCE);
  const target = !holder && spawn?.patrol ? nearestWalkable(state.grid, spawn.patrol.x, spawn.patrol.y) : null;
  enemy.extraSpread = TUNING.enemySpreadBase;
  return {
    state: target ? 'patrol' : 'idle',
    home,
    patrol: target,
    toPatrol: true,
    holder,
    bounds: holder ? boundsFor(state, home, spawn?.roomId) : null,
    alerted: false,
    goal: null,
    path: null,
    repathTimer: 0,
    stuck: 0,
    lookAngle: enemy.angle,
    sweepBase: null,
    sweepT: 0,
    wait: 0,
    targetId: null,
    lastKnown: null,
    reaction: 0,
    burstLeft: 0,
    burstPause: 0,
    lostTimer: 0,
    blockedTime: 0,
    strafe: 0,
    strafeTimer: 0,
    searchTimer: 0,
    shuffleAngle: 0,
    shuffleTimer: 0,
    frags: carriesFrag(state, enemy) ? 1 : 0,
    coverTime: 0,
  };
}

/** Holders may only stand inside their room. */
function allowed(ai) {
  return (tx, ty) => !ai.holder || (tx >= ai.bounds.x0 && tx <= ai.bounds.x1 && ty >= ai.bounds.y0 && ty <= ai.bounds.y1);
}

// ---------- helpers ----------

/** Scan back and forth around a base facing (a real sweep, not random turns). */
function lookAround(e, ai, dt, rng) {
  if (ai.sweepBase == null) {
    ai.sweepBase = e.angle;
    ai.sweepT = rng.range(0, TUNING.sweepPeriod);
  }
  ai.sweepT += dt;
  const phase = (ai.sweepT / TUNING.sweepPeriod) * Math.PI * 2;
  ai.lookAngle = ai.sweepBase + TUNING.sweepAmplitude * Math.sin(phase);
  turnToward(e, ai.lookAngle, dt, LOOK_RATE);
}

/** Forget the sweep so the next scan starts from the current facing. */
const resetSweep = (ai) => { ai.sweepBase = null; };

function restingState(ai) {
  return ai.patrol ? 'patrol' : 'idle';
}

/** Walk (or stay put) toward a world position; holders ignore positions outside their room. */
function goTo(ai, x, y) {
  const tx = worldToTile(x);
  const ty = worldToTile(y);
  if (allowed(ai)(tx, ty)) setGoal(ai, tx, ty);
  else clearGoal(ai);
}

function beginSearch(e, ai, x, y, walk = true) {
  ai.state = 'search';
  ai.searchTimer = SEARCH_TIME;
  ai.lastKnown = { x, y };
  ai.lookAngle = Math.atan2(y - e.y, x - e.x);
  ai.sweepBase = walk ? null : ai.lookAngle;
  ai.sweepT = 0;
  if (walk) goTo(ai, x, y);
  else clearGoal(ai);
}

function finishSearch(ai) {
  ai.alerted = false;
  ai.sweepBase = null;
  ai.state = restingState(ai);
  clearGoal(ai);
  ai.wait = 0;
}

// ---------- noise ----------

/** Send an enemy (not already fighting) to investigate (x,y). Works while stunned: it acts once the stun ends. */
export function startAlert(state, e, x, y, rng) {
  const ai = (e.ai ??= createEnemyAi(state, e, rng));
  if (ai.state === 'engage') return;
  ai.alerted = true;
  ai.state = 'alert';
  ai.lastKnown = { x, y };
  ai.lookAngle = Math.atan2(y - e.y, x - e.x);
  goTo(ai, x, y);
}

/** A noise reaches this enemy: go and check it out (unless busy fighting). */
export function hearNoise(state, e, noise, rng) {
  if (!e.alive || e.stunned > 0 || noise.team === e.team) return;
  if (Math.hypot(noise.x - e.x, noise.y - e.y) > noise.radius) return;
  startAlert(state, e, noise.x, noise.y, rng);
}

/** Deliver every fresh noise to the enemies in range. Call once per step before updating enemies. */
export function dispatchNoises(state, rng) {
  for (const n of state.noises) {
    if (!n.fresh) continue;
    n.fresh = false;
    for (const a of state.actors) if (a.role === 'enemy' && a.alive) hearNoise(state, a, n, rng);
  }
}

// ---------- ally alert ----------

function roomIdAt(state, x, y) {
  const tx = worldToTile(x);
  const ty = worldToTile(y);
  const r = (state.floor?.rooms ?? []).find((room) => tx >= room.x && tx < room.x + room.w && ty >= room.y && ty < room.y + room.h);
  return r ? r.id : null;
}

/** An enemy that has just spotted the player warns nearby allies (LOS or same room): they rush to the spot. */
export function alertAllies(state, e, x, y, rng) {
  const range = TUNING.allyAlertTiles * TILE_SIZE;
  const room = roomIdAt(state, e.x, e.y);
  for (const a of state.actors) {
    if (a === e || a.role !== 'enemy' || !a.alive || a.ai?.state === 'engage') continue;
    if (Math.hypot(a.x - e.x, a.y - e.y) > range) continue;
    const sameRoom = room !== null && roomIdAt(state, a.x, a.y) === room;
    if (sameRoom || hasLineOfSight(state.grid, e.x, e.y, a.x, a.y, 'sight')) startAlert(state, a, x, y, rng);
  }
}

// ---------- state ticks ----------

function tickIdle(state, e, ai, dt, rng) {
  const t = tileOf(e);
  if (t.x !== ai.home.x || t.y !== ai.home.y) {
    setGoal(ai, ai.home.x, ai.home.y);
    const r = followPath(state, e, ai, dt, e.speed);
    if (r === 'moving') return resetSweep(ai);
    clearGoal(ai);
  }
  lookAround(e, ai, dt, rng);
}

function tickPatrol(state, e, ai, dt, rng) {
  if (ai.wait > 0) {
    ai.wait -= dt;
    lookAround(e, ai, dt, rng);
    return;
  }
  const wp = ai.toPatrol ? ai.patrol : ai.home;
  setGoal(ai, wp.x, wp.y);
  const r = followPath(state, e, ai, dt, e.speed);
  if (r === 'moving') return resetSweep(ai);
  clearGoal(ai);
  if (r === 'arrived') ai.toPatrol = !ai.toPatrol;
  ai.wait = rng.range(1, 2.5);
}

function tickAlert(state, e, ai, dt) {
  const r = ai.goal ? followPath(state, e, ai, dt, e.speed) : 'none';
  if (r === 'moving') return;
  beginSearch(e, ai, ai.lastKnown.x, ai.lastKnown.y, false); // arrived (or cannot go): look around from here
}

function tickSearch(state, e, ai, dt, rng) {
  if (ai.goal) {
    if (followPath(state, e, ai, dt, e.speed) === 'moving') return;
    clearGoal(ai);
    ai.sweepBase = Math.atan2(ai.lastKnown.y - e.y, ai.lastKnown.x - e.x);
    ai.sweepT = 0;
  }
  lookAround(e, ai, dt, rng);
  ai.searchTimer -= dt;
  if (ai.searchTimer <= 0) finishSearch(ai);
}

function tickEngage(state, e, ai, seen, dt, rng) {
  const target = seen ?? state.actors.find((a) => a.id === ai.targetId);
  if (!target || !target.alive) {
    beginSearch(e, ai, ai.lastKnown.x, ai.lastKnown.y);
    return;
  }
  if (!seen) {
    ai.lostTimer += dt;
    turnToward(e, Math.atan2(ai.lastKnown.y - e.y, ai.lastKnown.x - e.x), dt);
    tryThrowFrag(state, e, ai);
    if (ai.lostTimer > LOSE_SIGHT_GRACE) beginSearch(e, ai, ai.lastKnown.x, ai.lastKnown.y);
    return;
  }
  ai.lostTimer = 0;
  updateCoverTime(state, e, ai, seen, dt);
  tryThrowFrag(state, e, ai);
  const clear = updateFire(state, e, ai, target, dt, rng);
  ai.blockedTime = clear ? 0 : ai.blockedTime + dt;
  if (ai.blockedTime > REPOSITION_AFTER && !ai.holder && !holdForFrag(ai)) advance(state, e, ai, target, dt);
  else updateStrafe(state, e, ai, target, dt, rng, allowed(ai));
  aimAt(e, target, dt);
}

/** Cover or a friendly is in the way: walk toward the target along A* (facing is restored by the caller). */
function advance(state, e, ai, target, dt) {
  setGoal(ai, worldToTile(target.x), worldToTile(target.y));
  followPath(state, e, ai, dt, e.speed * ADVANCE_SPEED);
}

function shuffle(state, e, ai, dt, rng) {
  ai.shuffleTimer -= dt;
  if (ai.shuffleTimer <= 0) {
    ai.shuffleAngle = rng.range(0, Math.PI * 2);
    ai.shuffleTimer = rng.range(0.4, 0.9);
  }
  const x0 = e.x;
  const y0 = e.y;
  slide(state, e, Math.cos(ai.shuffleAngle) * SHUFFLE_SPEED, Math.sin(ai.shuffleAngle) * SHUFFLE_SPEED, dt);
  const t = tileOf(e);
  if (!allowed(ai)(t.x, t.y)) {
    e.x = x0;
    e.y = y0;
  }
}

// ---------- entry point ----------

/** Advance one enemy by dt. All randomness comes from `rng`. */
export function updateEnemy(state, e, dt, rng) {
  if (!e.alive) return;
  const ai = (e.ai ??= createEnemyAi(state, e, rng));
  e.moveSpeed = 0;
  if (e.stunned > 0) {
    e.stunned = Math.max(0, e.stunned - dt);
    shuffle(state, e, ai, dt, rng);
    return;
  }
  if (escapeFire(state, e, dt)) return; // standing in a fire patch (P14c)
  if (ai.flee && runFlee(state, e, ai, dt)) return; // running from a leaking gas cylinder
  const seen = findTarget(state, e, ai.alerted);
  if (seen) {
    ai.lastKnown = { x: seen.x, y: seen.y };
    ai.targetId = seen.id;
    if (ai.state !== 'engage') {
      startEngage(ai, rng);
      state.events.push({ type: 'spotted', x: e.x, y: e.y, enemy: e.id, target: seen.id });
      alertAllies(state, e, seen.x, seen.y, rng);
    }
  }
  switch (ai.state) {
    case 'engage': return tickEngage(state, e, ai, seen, dt, rng);
    case 'alert': return tickAlert(state, e, ai, dt);
    case 'search': return tickSearch(state, e, ai, dt, rng);
    case 'patrol': return tickPatrol(state, e, ai, dt, rng);
    default: return tickIdle(state, e, ai, dt, rng);
  }
}
