// Floor progression: cleared announcement, stairs use, fade transition, rewards, victory. Pure.
import { worldToTile } from './grid.js';
import { livingMates } from './ai-team.js';
import { leaveHostages } from './hostages.js';
import { loadFloor } from './spawn.js';
import { enemiesRemaining } from './state-queries.js';
import { statsOf } from './weapons.js';
import { addFrag } from './frag.js';
import { difficulty } from './difficulty.js';

export const FADE_TIME = 0.6; // s total: half fading to black, half back in
export const STAIRS_DWELL = 0.5; // s standing on the stairs counts as "use"
export const STAIRS_RETRY = 1.5; // s between "N targets left" messages
export const REWARD_AMMO = 60;
export const REWARD_HEAL = difficulty('normal').heal;
export const MAX_FLASHBANGS = 3;
export const MSG_VICTORY = 'NHIỆM VỤ HOÀN THÀNH';

// ---------- floor cleared ----------

export const clearedMessage = (floorIndex) => `TẦNG ${floorIndex + 1} ĐÃ AN TOÀN — tới cầu thang lên`;

/** Announce once per floor when the last enemy dies. */
export function checkFloorCleared(state) {
  if (state.floorAnnounced || enemiesRemaining(state) > 0) return;
  state.floorAnnounced = true;
  state.events.push({ type: 'floorCleared', floorIndex: state.floorIndex });
  state.messages.push({ text: state.floor.file && !state.collected ? 'LẤY HỒ SƠ MÀU XANH' : clearedMessage(state.floorIndex), ttl: 4 });
}

// ---------- stairs ----------

/** Chebyshev tile distance from the player to this floor's STAIRS_UP tile. */
function stairsDistance(state) {
  const exit = state.floor.exit;
  if (!exit) return Infinity;
  const p = state.player;
  return Math.max(Math.abs(worldToTile(p.x) - exit.x), Math.abs(worldToTile(p.y) - exit.y));
}

function useStairs(state) {
  if (state.floor.file && !state.collected) {
    if (!state.stairsCooldown) state.messages.push({ text: 'CẦN LẤY HỒ SƠ', ttl: 3 });
    state.stairsCooldown = STAIRS_RETRY;
    return;
  }
  const left = enemiesRemaining(state);
  if (left > 0) {
    if ((state.stairsCooldown ?? 0) <= 0) {
      state.stairsCooldown = STAIRS_RETRY;
      state.messages.push({ text: `CÒN ${left} MỤC TIÊU`, ttl: 2.5 });
    }
    return;
  }
  const last = state.floorIndex >= state.building.floors.length - 1;
  state.phase = 'transition';
  state.transition = { t: 0, swapped: false, victory: last };
}

/** Top floor: fade to black, then the game is won (the screen stays black behind the end screen). */
function winGame(state) {
  leaveHostages(state);
  state.phase = 'victory';
  state.events.push({ type: 'victory', x: state.player.x, y: state.player.y });
  state.messages.push({ text: MSG_VICTORY, ttl: Infinity });
}

/**
 * Called every playing step. `interact` is the E edge; standing on the stairs for STAIRS_DWELL also uses them.
 * Returns true when the interact press was consumed by the stairs (so it does not also toggle a door).
 */
export function updateStairs(state, dt, interact) {
  state.stairsCooldown = Math.max(0, (state.stairsCooldown ?? 0) - dt);
  const d = stairsDistance(state);
  state.stairsTimer = d === 0 ? (state.stairsTimer ?? 0) + dt : 0;
  const wantsUse = (interact && d <= 1) || state.stairsTimer >= STAIRS_DWELL;
  if (!wantsUse) return false;
  state.stairsTimer = 0;
  useStairs(state);
  return interact;
}

/** Would an E press right now be handled by the stairs? */
export const nearStairs = (state) => stairsDistance(state) <= 1;

// ---------- transition ----------

/** 0..1 black overlay for the UI: 0 outside a transition, 1 at the swap moment. */
export function fadeAlpha(state) {
  if (state.phase === 'victory' && state.transition?.victory) return 1;
  if (state.phase !== 'transition' || !state.transition) return 0;
  const half = FADE_TIME / 2;
  const t = state.transition.t;
  return Math.max(0, Math.min(1, t < half ? t / half : (FADE_TIME - t) / half));
}

function addReserve(actor, n) {
  for (const w of actor.weapons ?? [actor.weapon]) w.reserve = Math.min(statsOf(w).reserve, w.reserve + n);
}

function applyRewards(state) {
  for (const a of [state.player, ...livingMates(state)]) {
    addReserve(a, REWARD_AMMO);
    a.hp = Math.min(a.maxHp, a.hp + difficulty(state.difficulty).heal);
  }
  state.flashbangs = Math.min(MAX_FLASHBANGS, (state.flashbangs ?? 0) + 1);
  addFrag(state);
}

/** Move the team to the next floor, keeping hp/ammo, then hand out the rewards. */
export function advanceFloor(state) {
  const carried = new Map(livingMates(state).map((m) => [m.id, { hp: m.hp, weapon: m.weapon }]));
  leaveHostages(state);
  loadFloor(state, state.floorIndex + 1);
  for (const m of livingMates(state)) {
    const c = carried.get(m.id);
    if (!c) continue;
    m.hp = c.hp;
    m.weapon = c.weapon;
    c.weapon.cooldown = 0;
    c.weapon.reloadTimer = 0;
  }
  applyRewards(state);
  state.events.push({ type: 'nextFloor', floorIndex: state.floorIndex, x: state.player.x, y: state.player.y });
  state.messages.push({ text: `TẦNG ${state.floorIndex + 1}/${state.floorsTotal}`, ttl: 2.5 });
}

/** Advance the fade; swap floors at the black midpoint; back to 'playing' at the end. */
export function updateTransition(state, dt) {
  const tr = state.transition;
  tr.t += dt;
  if (!tr.swapped && tr.t >= FADE_TIME / 2) {
    tr.swapped = true;
    if (tr.victory) return winGame(state);
    advanceFloor(state);
  }
  if (tr.t >= FADE_TIME) {
    state.transition = null;
    state.phase = 'playing';
  }
}

