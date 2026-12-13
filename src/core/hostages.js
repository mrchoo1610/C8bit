// Hostage rescue + following. Pure. Spec: docs/specs/06-game-flow.md
import { TILE_SIZE } from './constants.js';
import { clearGoal, followPath, setGoal, tileOf } from './ai-movement.js';
import { isActorVisible } from './state-queries.js';

export const RESCUE_DIST = 20; // px
export const RESCUE_ENEMY_RANGE = 6 * TILE_SIZE;
export const HOSTAGE_SPEED = 90; // px/s
const FOLLOW_START = 2.2 * TILE_SIZE; // start walking when the player is farther than this
const FOLLOW_STOP = 1.5 * TILE_SIZE;
export const MSG_RESCUED = 'ĐÃ GIẢI CỨU CON TIN';

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Is a living enemy that the team can see within 6 tiles of the hostage? */
function enemyNear(state, h) {
  return state.actors.some((a) => a.role === 'enemy' && a.alive && dist(a, h) < RESCUE_ENEMY_RANGE && isActorVisible(state, a));
}

function rescue(state, h) {
  h.rescued = true;
  h.ai = { goal: null, path: null, repathTimer: 0, stuck: 0 };
  state.events.push({ type: 'hostageRescued', id: h.id, x: h.x, y: h.y });
  state.messages.push({ text: MSG_RESCUED, ttl: 3 });
}

function tryRescue(state, h) {
  const near = state.actors.some((a) => a.team === 'swat' && a.alive && dist(a, h) <= RESCUE_DIST);
  if (near && !enemyNear(state, h)) rescue(state, h);
}

/** Rescued hostages trail the player loosely using A*. */
function follow(state, h, dt) {
  h.ai ??= { goal: null, path: null, repathTimer: 0, stuck: 0 };
  const p = state.player;
  const d = dist(h, p);
  if (!p.alive || d <= FOLLOW_STOP) return clearGoal(h.ai);
  if (d < FOLLOW_START && !h.ai.goal) return undefined;
  const t = tileOf(p);
  setGoal(h.ai, t.x, t.y);
  followPath(state, h, h.ai, dt, HOSTAGE_SPEED);
  return undefined;
}

export function updateHostages(state, dt) {
  for (const h of state.hostages) {
    if (!h.alive) continue;
    if (h.rescued) follow(state, h, dt);
    else tryRescue(state, h);
  }
}

/** A rescue only counts once the team leaves the floor (or wins) with the hostage still alive. */
export function bankRescued(state) {
  for (const h of state.hostages) {
    if (h.alive && h.rescued && !h.banked) {
      h.banked = true;
      state.stats.hostagesRescued++;
    }
  }
}

/** Taking the stairs: unrescued living hostages are left behind (lost); rescued ones leave with the team. */
export function leaveHostages(state) {
  bankRescued(state);
  for (const h of state.hostages) {
    if (h.alive && !h.rescued) {
      state.stats.hostagesLost++;
      state.events.push({ type: 'hostageLost', id: h.id, x: h.x, y: h.y });
    }
  }
  state.hostages = [];
}
