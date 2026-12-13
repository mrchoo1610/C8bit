// Teammate AI: follow / hold, engage visible enemies, never fire through friendlies. Pure. Spec: docs/specs/04-ai.md
import { TILE_SIZE } from './constants.js';
import { isLineOfFireClear, reloadWeapon, shootWeapon } from './combat.js';
import { tileCenter, worldToTile } from './grid.js';
import { hasLineOfSight, raycast } from './los.js';
import { angleDiff } from './ai-perception.js';
import { clearGoal, followPath, setGoal, slide, turnToward } from './ai-movement.js';
import { escapeFire } from './ai-gas.js';
import { MATE_VIEW } from './visibility.js';
import { TUNING } from './tuning.js';

const awareRange = () => TUNING.mateAwareTiles * TILE_SIZE; // 360 degree awareness
const hurtRange = () => TUNING.mateHurtTiles * TILE_SIZE; // awareness after being hit

export const MATE_NAMES = Object.freeze(['ALPHA-2', 'ALPHA-3']);
export const MSG_FOLLOW = 'ĐỘI: BÁM THEO';
export const MSG_HOLD = 'ĐỘI: GIỮ VỊ TRÍ';

export const FIRE_CONE = (15 * Math.PI) / 180; // never shoot with a friendly this close to the line
const AIM_TOLERANCE = 0.12; // rad
const LOSE_TARGET_AFTER = 0.5; // s without sight before the target is forgotten
const HURT_TIME = 3; // s of extended awareness after taking damage
const RETARGET_INTERVAL = 0.5; // s between slot re-evaluations / A* repaths
const SLOT_ARRIVE = 0.4 * TILE_SIZE;
const SLOT_LEAVE = 1.0 * TILE_SIZE;
const MAX_FOLLOW_DIST = 3 * TILE_SIZE;
const CATCH_UP = 1.15; // speed multiplier when far from the slot
const SIDESTEP_AFTER = 0.6; // s of blocked fire before stepping aside
const SIDESTEP_UNTIL = 1.6; // ... and giving up (cover, not a friendly)
const SIDESTEP_SPEED = 0.5; // fraction of mate speed
const HOLD_EPS = 0.5 * TILE_SIZE;

// formation slots: [tiles behind the player, tiles to the player's left] candidates, best first
const SLOTS = [
  [[2, 1], [2, 0], [3, 0]],
  [[2.5, -1], [2.5, 0], [3, 0]],
];

// ---------- creation / mode ----------

export function createMateAi(slot) {
  return {
    slot,
    goal: null,
    path: null,
    repathTimer: 0,
    stuck: 0,
    retargetTimer: 0,
    moving: false,
    holdPos: null,
    holdAngle: 0,
    targetId: null,
    lostTimer: 0,
    reaction: 0,
    burstLeft: 0,
    burstPause: 0,
    blockedTime: 0,
    lastHp: null,
    hurtTimer: 0,
    flee: null, // { x, y, ttl }: running away from a landed frag
  };
}

export const livingMates = (state) => state.actors.filter((a) => a.role === 'mate' && a.alive);

function applyMode(state, mode) {
  state.teamMode = mode;
  for (const m of livingMates(state)) {
    const ai = (m.ai ??= createMateAi(slotOf(m)));
    ai.goal = null;
    ai.path = null;
    ai.moving = false;
    ai.retargetTimer = 0;
    ai.holdPos = mode === 'hold' ? { x: m.x, y: m.y } : null;
    ai.holdAngle = state.player.angle;
  }
}

/** F key: toggle follow/hold for every living mate and show a message. */
export function toggleTeamMode(state) {
  const next = state.teamMode === 'hold' ? 'follow' : 'hold';
  applyMode(state, next);
  state.messages.push({ text: next === 'hold' ? MSG_HOLD : MSG_FOLLOW, ttl: 2.5 });
  state.events.push({ type: 'teamCmd', mode: next });
  return next;
}

function slotOf(mate) {
  return mate.id.endsWith('1') ? 1 : 0;
}

// ---------- perception ----------

export function canMateSee(state, mate, e, range) {
  const dx = e.x - mate.x;
  const dy = e.y - mate.y;
  const dist = Math.hypot(dx, dy);
  const half = MATE_VIEW.coneHalfAngle;
  const inCone = dist <= MATE_VIEW.coneRadius * TILE_SIZE && Math.abs(angleDiff(Math.atan2(dy, dx), mate.angle)) <= half;
  if (dist > range && !inCone) return false;
  return hasLineOfSight(state.grid, mate.x, mate.y, e.x, e.y, 'sight');
}

/** Nearest living enemy the mate can see (360 degrees within 8 tiles, plus the view cone). */
export function findEnemyForMate(state, mate, range = awareRange()) {
  let best = null;
  let bestD = Infinity;
  for (const e of state.actors) {
    if (e.team !== 'terror' || !e.alive) continue;
    const d = Math.hypot(e.x - mate.x, e.y - mate.y);
    if (d >= bestD || !canMateSee(state, mate, e, range)) continue;
    best = e;
    bestD = d;
  }
  return best;
}

// ---------- formation ----------

function slotPoint(player, back, left) {
  const f = player.angle;
  return {
    x: player.x - Math.cos(f) * back * TILE_SIZE + Math.sin(f) * left * TILE_SIZE,
    y: player.y - Math.sin(f) * back * TILE_SIZE - Math.cos(f) * left * TILE_SIZE,
  };
}

/** World position of formation slot `slot` (0/1) behind the player; falls back to the player position. */
export function formationSlot(state, slot) {
  const p = state.player;
  for (const [back, left] of SLOTS[slot] ?? SLOTS[0]) {
    const s = slotPoint(p, back, left);
    if (!state.grid.isWalkable(worldToTile(s.x), worldToTile(s.y))) continue;
    if (!hasLineOfSight(state.grid, p.x, p.y, s.x, s.y, 'bullet')) continue;
    return s;
  }
  return { x: p.x, y: p.y };
}

function retarget(ai, x, y) {
  const before = ai.goal;
  setGoal(ai, worldToTile(x), worldToTile(y));
  if (ai.goal !== before) ai.repathTimer = 0; // new goal: A* right away
}

function decideFollow(state, mate, ai) {
  const slot = formationSlot(state, ai.slot);
  const d = Math.hypot(slot.x - mate.x, slot.y - mate.y);
  const dp = Math.hypot(state.player.x - mate.x, state.player.y - mate.y);
  if (ai.moving && d < SLOT_ARRIVE) {
    ai.moving = false;
    clearGoal(ai);
  } else if (!ai.moving && (d > SLOT_LEAVE || dp > MAX_FOLLOW_DIST)) {
    ai.moving = true;
  }
  if (ai.moving) retarget(ai, slot.x, slot.y);
  return d;
}

function decideHold(mate, ai) {
  const d = Math.hypot(ai.holdPos.x - mate.x, ai.holdPos.y - mate.y);
  ai.moving = d > HOLD_EPS;
  if (ai.moving) retarget(ai, ai.holdPos.x, ai.holdPos.y);
  else if (ai.goal) clearGoal(ai);
}

/** Choose the goal every RETARGET_INTERVAL; returns distance to the slot (follow) or 0. */
function planMovement(state, mate, ai, dt) {
  ai.retargetTimer -= dt;
  if (ai.retargetTimer > 0) return;
  ai.retargetTimer = RETARGET_INTERVAL;
  if (state.teamMode === 'hold' && ai.holdPos) decideHold(mate, ai);
  else decideFollow(state, mate, ai);
}

function moveSpeedFor(state, mate, ai) {
  if (state.teamMode === 'hold') return mate.speed;
  const dp = Math.hypot(state.player.x - mate.x, state.player.y - mate.y);
  return dp > MAX_FOLLOW_DIST + TILE_SIZE ? mate.speed * CATCH_UP : mate.speed;
}

function walkPath(state, mate, ai, dt) {
  if (!ai.moving || !ai.goal) return false;
  const r = followPath(state, mate, ai, dt, moveSpeedFor(state, mate, ai));
  if (r === 'arrived') clearGoal(ai);
  return r === 'moving';
}

// ---------- combat ----------

function acquire(ai, target, dt) {
  if (target) {
    ai.lostTimer = 0;
    if (ai.targetId === null) {
      ai.reaction = TUNING.mateReaction;
      ai.burstLeft = 0;
      ai.burstPause = 0;
      ai.blockedTime = 0;
    }
    ai.targetId = target.id;
    return;
  }
  ai.lostTimer += dt;
  if (ai.lostTimer > LOSE_TARGET_AFTER) ai.targetId = null;
}

/** Fire bursts at the target when reacted, aimed and the line is clear. Returns whether the line is clear. */
function updateMateFire(state, mate, ai, target, dt, rng) {
  const clear = isLineOfFireClear(state, mate, target.x, target.y, FIRE_CONE);
  ai.blockedTime = clear ? 0 : ai.blockedTime + dt;
  if (ai.reaction > 0) {
    ai.reaction -= dt;
    return clear;
  }
  if (ai.burstPause > 0) {
    ai.burstPause -= dt;
    return clear;
  }
  const aim = Math.atan2(target.y - mate.y, target.x - mate.x);
  if (!clear || Math.abs(angleDiff(aim, mate.angle)) > AIM_TOLERANCE || mate.weapon.reloadTimer > 0) return clear;
  if (ai.burstLeft <= 0) ai.burstLeft = rng.int(3, 5);
  if (!shootWeapon(state, mate)) return clear;
  ai.burstLeft--;
  if (ai.burstLeft <= 0) ai.burstPause = rng.range(0.25, 0.5);
  return clear;
}

/** Step aside (perpendicular to the firing line) when a friendly keeps blocking the shot. */
function sidestep(state, mate, ai, target, dt) {
  const a = Math.atan2(target.y - mate.y, target.x - mate.x) + (Math.PI / 2) * (ai.slot === 0 ? -1 : 1);
  const v = mate.speed * SIDESTEP_SPEED;
  slide(state, mate, Math.cos(a) * v, Math.sin(a) * v, dt);
}

function idleFacing(state, mate, ai, dt) {
  const goal = state.teamMode === 'hold' && ai.holdPos ? ai.holdAngle : state.player.angle;
  turnToward(mate, goal, dt);
}

// ---------- frag evade (P14) ----------

const FLEE_STEPS = 12; // BFS depth (tiles)
const FLEE_SPEED = 1.15;
const FLEE_COVER_BONUS = 3; // a tile hidden from the blast counts as this many steps closer

/**
 * Tile to run to: the cheapest (steps, with a bonus for being shielded from the blast) walkable tile at least
 * TUNING.fragFleeTo tiles from (bx,by), found by BFS. Returns { x, y } tile coordinates or null.
 */
export function findFleeTile(state, mate, bx, by) {
  const grid = state.grid;
  const min = TUNING.fragFleeTo * TILE_SIZE;
  const start = { x: worldToTile(mate.x), y: worldToTile(mate.y) };
  const seen = new Set([start.y * grid.w + start.x]);
  let frontier = [start];
  let best = null;
  for (let steps = 0; steps <= FLEE_STEPS && frontier.length; steps++) {
    const next = [];
    for (const t of frontier) {
      const cx = tileCenter(t.x);
      const cy = tileCenter(t.y);
      const d = Math.hypot(cx - bx, cy - by);
      if (d >= min) {
        const hidden = raycast(grid, bx, by, Math.atan2(cy - by, cx - bx), d, 'bullet').hit;
        const score = steps - (hidden ? FLEE_COVER_BONUS : 0);
        if (!best || score < best.score) best = { x: t.x, y: t.y, score };
      }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = t.x + dx;
        const ny = t.y + dy;
        const k = ny * grid.w + nx;
        if (seen.has(k) || !grid.isWalkable(nx, ny)) continue;
        seen.add(k);
        next.push({ x: nx, y: ny });
      }
    }
    if (best && steps - FLEE_COVER_BONUS > best.score) break; // nothing later can beat it
    frontier = next;
  }
  return best;
}

/** A frag landed / a cylinder is leaking at (bx,by): this mate (or enemy, P14c) runs for `ttl` seconds (until the blast is over). */
export function startFlee(state, mate, bx, by, ttl) {
  const ai = mate.ai ?? (mate.role === 'mate' ? (mate.ai = createMateAi(slotOf(mate))) : null);
  if (!ai) return false;
  const t = findFleeTile(state, mate, bx, by);
  if (!t) return false;
  ai.flee = { tx: t.x, ty: t.y, ttl };
  ai.moving = false;
  clearGoal(ai);
  return true;
}

/** Run to the flee tile; returns true while fleeing (the normal behaviour is skipped). Works for enemies too. */
export function runFlee(state, mate, ai, dt) {
  const f = ai.flee;
  f.ttl -= dt;
  if (f.ttl <= 0) {
    ai.flee = null;
    clearGoal(ai);
    ai.retargetTimer = 0;
    return false;
  }
  setGoal(ai, f.tx, f.ty);
  const r = followPath(state, mate, ai, dt, mate.speed * FLEE_SPEED);
  if (r !== 'moving') clearGoal(ai); // arrived or boxed in: wait here for the blast
  return true;
}

// ---------- entry point ----------

function trackDamage(mate, ai, dt) {
  if (ai.lastHp !== null && mate.hp < ai.lastHp) ai.hurtTimer = HURT_TIME;
  ai.lastHp = mate.hp;
  ai.hurtTimer = Math.max(0, ai.hurtTimer - dt);
}

/** Advance one SWAT teammate by dt. All randomness comes from `rng`. */
export function updateMate(state, mate, dt, rng) {
  if (!mate.alive) return;
  const ai = (mate.ai ??= createMateAi(slotOf(mate)));
  mate.moveSpeed = 0;
  mate.walking = false;
  mate.extraSpread = TUNING.mateSpread;
  trackDamage(mate, ai, dt);
  if (escapeFire(state, mate, dt)) return;
  if (ai.flee && runFlee(state, mate, ai, dt)) return;
  const target = findEnemyForMate(state, mate, ai.hurtTimer > 0 ? hurtRange() : awareRange());
  acquire(ai, target, dt);
  const engaged = !!target || ai.lostTimer <= LOSE_TARGET_AFTER && ai.targetId !== null;
  const aimTarget = target ?? state.actors.find((a) => a.id === ai.targetId && a.alive);
  planMovement(state, mate, ai, dt);
  const clear = target ? updateMateFire(state, mate, ai, target, dt, rng) : true;
  if (target && !ai.moving && ai.blockedTime > SIDESTEP_AFTER && ai.blockedTime < SIDESTEP_UNTIL) {
    sidestep(state, mate, ai, target, dt);
    turnToward(mate, Math.atan2(target.y - mate.y, target.x - mate.x), dt);
    return;
  }
  const angle0 = mate.angle;
  const moved = walkPath(state, mate, ai, dt);
  if (engaged && aimTarget) {
    if (moved) mate.angle = angle0; // keep facing the target while walking
    turnToward(mate, Math.atan2(aimTarget.y - mate.y, aimTarget.x - mate.x), dt);
  } else if (!moved) {
    idleFacing(state, mate, ai, dt);
    if (mate.weapon.mag < 10 && mate.weapon.reserve > 0 && !ai.targetId) reloadWeapon(state, mate);
  }
}
