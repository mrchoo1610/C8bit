// World state + per-step update. Pure: no DOM/window access.
import { FLOORS, MAP_H, MAP_W, TILE, TILE_SIZE } from './constants.js';
import { difficultyId } from './difficulty.js';
import { archiveFloor, collectFile } from './archive.js';
import { alertAt, DOOR_NOISE_RADIUS, FOOTSTEP_RADIUS, reloadWeapon, shootWeapon } from './combat.js';
import { processImpacts, tickClouds } from './extinguishers.js';
import { tickGas } from './gas.js';
import { throwFlashbang, updateGrenades } from './flashbang.js';
import { throwFrag, tickFrags } from './frag.js';
import { TUNING } from './tuning.js';
import { dispatchNoises, updateEnemy } from './ai-enemy.js';
import { MATE_NAMES, toggleTeamMode, updateMate } from './ai-team.js';
import { circleOverlapsTile, moveActor } from './collision.js';
import { createActor } from './entities.js';
import { checkFloorCleared, nearStairs, updateStairs, updateTransition } from './floor-flow.js';
import { tileCenter, worldToTile } from './grid.js';
import { updateHostages } from './hostages.js';
import { createIntel, updateIntel } from './intel.js';
import { generateBuilding } from './map-gen.js';
import { createRng } from './rng.js';
import { loadFloor, spawnFloorActors } from './spawn.js';
import { refreshVisibility } from './state-queries.js';
import { canFire, createWeapon, tickWeapon, triggerWants } from './weapons.js';

export { circleHitsGrid, circleOverlapsTile, moveActor } from './collision.js';
export { enemiesRemaining, isActorVisible, isFloorCleared, isTileVisible, refreshVisibility } from './state-queries.js';
export { isEnemyKnown, isEnemyRevealed } from './intel.js';
export { fadeAlpha } from './floor-flow.js';
export { isCloudTile } from './extinguishers.js';

export const PLAYER_SPEED = 160;
export const PLAYER_WALK_SPEED = 85;
export const DOOR_REACH = 1.5 * TILE_SIZE;
export const DEATH_MESSAGE = 'BẠN ĐÃ HY SINH';
const SOFT_PUSH = 0.6; // px per step between two enemies
const SWAP_DELAY = 0.25; // s before a freshly drawn weapon can fire
const FIRE_BUFFER = 0.35; // s a trigger press is remembered while the weapon is not ready
const STEP_INTERVAL = 0.3; // s between footstep noises while running
const STEP_MIN_SPEED = 30; // px/s
const FLASHED_TURN_RATE = 1.5; // rad/s while the player is blinded
const FRONT_DOT = 0.3; // cos of the "in front" half-angle (~72 deg)

// ---------- creation ----------

export function createGame(seed, mode = 'normal', campaign = 'classic') {
  const building = generateBuilding(seed);
  if (campaign === 'archive') building.floors.forEach(archiveFloor);
  const state = {
    campaign, collected: false,
    seed,
    difficulty: difficultyId(mode),
    debugUsed: false,
    building,
    floorIndex: 0,
    floorsTotal: FLOORS,
    floor: building.floors[0],
    grid: building.floors[0].grid.clone(),
    explored: new Uint8Array(MAP_W * MAP_H),
    visible: new Uint8Array(MAP_W * MAP_H),
    actors: [],
    hostages: [],
    tracers: [],
    events: [],
    flashbangs: 2,
    frags: TUNING.fragStart,
    fragCooldown: 0,
    grenades: [],
    clouds: [],
    fires: [],
    floorAnnounced: false,
    stairsTimer: 0,
    stairsCooldown: 0,
    transition: null,
    phase: 'playing',
    floorClearedTimer: 0,
    stats: { kills: 0, shots: 0, hits: 0, hostagesRescued: 0, hostagesLost: 0, timeSec: 0 },
    messages: [],
    noises: [],
    intel: createIntel(),
    teamMode: 'follow',
    roster: MATE_NAMES.map((name, i) => ({ id: `mate${i}`, name, dead: false })),
    rng: createRng((seed ^ 0x9e3779b9) >>> 0),
    player: null,
  };
  const s = state.floor.start;
  state.player = createActor({ id: 'player', team: 'swat', role: 'player', x: tileCenter(s.x), y: tileCenter(s.y) });
  state.player.weapons = [createWeapon('carbine'), createWeapon('pistol')];
  state.player.weaponIndex = 0;
  state.player.weapon = state.player.weapons[0];
  spawnFloorActors(state);
  refreshVisibility(state);
  return state;
}

/** Debug: jump to floor i (0-based), player placed at that floor's start. */
export function setFloor(state, i) {
  if (!Number.isInteger(i) || i < 0 || i >= state.building.floors.length) return;
  state.debugUsed = true; // run-wide, survives floor restarts
  state.transition = null;
  if (state.phase === 'transition') state.phase = 'playing';
  loadFloor(state, i);
}

// ---------- doors ----------

function actorOverlapsTile(actor, tx, ty) {
  return circleOverlapsTile(actor.x, actor.y, actor.radius, tx, ty);
}

function findDoor(state) {
  const p = state.player;
  const { grid } = state;
  const px = worldToTile(p.x);
  const py = worldToTile(p.y);
  const reach = Math.ceil(DOOR_REACH / TILE_SIZE) + 1;
  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);
  let front = null;
  let any = null;
  for (let ty = py - reach; ty <= py + reach; ty++) {
    for (let tx = px - reach; tx <= px + reach; tx++) {
      const t = grid.get(tx, ty);
      if (t !== TILE.DOOR_CLOSED && t !== TILE.DOOR_OPEN) continue;
      const dx = tileCenter(tx) - p.x;
      const dy = tileCenter(ty) - p.y;
      const d = Math.hypot(dx, dy);
      if (d > DOOR_REACH) continue;
      const cand = { tx, ty, d };
      if (!any || d < any.d) any = cand;
      const dot = d > 0 ? (dx * fx + dy * fy) / d : 1;
      if (dot >= FRONT_DOT && (!front || d < front.d)) front = cand;
    }
  }
  return front ?? any;
}

function toggleDoor(state) {
  const door = findDoor(state);
  if (!door) return;
  const { tx, ty } = door;
  const cur = state.grid.get(tx, ty);
  if (cur === TILE.DOOR_OPEN) {
    if (state.actors.some((a) => a.alive && actorOverlapsTile(a, tx, ty))) return;
    state.grid.set(tx, ty, TILE.DOOR_CLOSED);
  } else {
    state.grid.set(tx, ty, TILE.DOOR_OPEN);
  }
  state.events.push({ type: 'door', x: tileCenter(tx), y: tileCenter(ty), open: cur !== TILE.DOOR_OPEN });
  alertAt(state, tileCenter(tx), tileCenter(ty), DOOR_NOISE_RADIUS, 'swat', state.player.id);
}

// ---------- player ----------

function updatePlayer(state, dt, input) {
  const p = state.player;
  if (!p.alive) return;
  let mx = input.moveX || 0;
  let my = input.moveY || 0;
  const len = Math.hypot(mx, my);
  if (len > 1) {
    mx /= len;
    my /= len;
  }
  const speed = input.walk ? PLAYER_WALK_SPEED : PLAYER_SPEED;
  const x0 = p.x;
  const y0 = p.y;
  moveActor(state.grid, p, mx * speed * dt, my * speed * dt);
  p.moveSpeed = dt > 0 ? Math.hypot(p.x - x0, p.y - y0) / dt : 0;
  p.walking = !!input.walk;
  emitFootsteps(state, dt);
  if (input.aimX !== undefined && input.aimY !== undefined) {
    const ax = input.aimX - p.x;
    const ay = input.aimY - p.y;
    if (ax !== 0 || ay !== 0) aimPlayer(p, Math.atan2(ay, ax), dt);
  }
  if (input.flash) throwFlashbang(state, p, input.aimX ?? p.x + Math.cos(p.angle), input.aimY ?? p.y + Math.sin(p.angle));
  if (input.frag) throwFrag(state, p, input.aimX ?? p.x + Math.cos(p.angle), input.aimY ?? p.y + Math.sin(p.angle));
  const usedStairs = updateStairs(state, dt, !!input.interact);
  if (input.interact && !usedStairs && !nearStairs(state)) toggleDoor(state);
  updatePlayerWeapon(state, input, dt);
}

/** Face `target`; a blinded player turns slowly. */
function aimPlayer(p, target, dt) {
  if (!(p.flashed > 0)) {
    p.angle = target;
    return;
  }
  let d = target - p.angle;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  const max = FLASHED_TURN_RATE * dt;
  p.angle += Math.max(-max, Math.min(max, d));
}

/** Running (not walking) makes footstep noise every STEP_INTERVAL s; walking is silent. */
function emitFootsteps(state, dt) {
  const p = state.player;
  if (p.walking || p.moveSpeed < STEP_MIN_SPEED) {
    p.stepTimer = 0;
    return;
  }
  p.stepTimer = (p.stepTimer ?? 0) - dt;
  if (p.stepTimer > 0) return;
  p.stepTimer = STEP_INTERVAL;
  state.events.push({ type: 'step', x: p.x, y: p.y });
  alertAt(state, p.x, p.y, FOOTSTEP_RADIUS, p.team, p.id);
}

function selectWeapon(state, p, index) {
  if (index < 0 || index >= p.weapons.length || index === p.weaponIndex) return;
  p.weapon.reloadTimer = 0; // switching cancels a reload
  p.weaponIndex = index;
  p.weapon = p.weapons[index];
  state?.events?.push({ type: 'swap', x: p.x, y: p.y });
  p.weapon.cooldown = Math.max(p.weapon.cooldown, SWAP_DELAY);
}

/** Pull the trigger; a press that only fails because of the swap/cooldown delay is kept for FIRE_BUFFER s. */
function pullTrigger(state, p) {
  const w = p.weapon;
  if (shootWeapon(state, p)) p.fireBuffer = 0;
  else if (w.mag > 0 && w.reloadTimer <= 0 && w.cooldown > 0) p.fireBuffer = FIRE_BUFFER;
}

function updatePlayerWeapon(state, input, dt) {
  const p = state.player;
  if (input.swap) selectWeapon(state, p, (p.weaponIndex + 1) % p.weapons.length);
  else if (input.weaponSelect !== undefined && input.weaponSelect >= 0) selectWeapon(state, p, input.weaponSelect);
  if (input.reload) reloadWeapon(state, p);
  const held = !!input.fire;
  if (triggerWants(p.weapon, held, p.triggerHeld)) pullTrigger(state, p);
  else if (p.fireBuffer > 0 && canFire(p.weapon)) {
    p.fireBuffer = 0;
    shootWeapon(state, p);
  }
  p.fireBuffer = Math.max(0, (p.fireBuffer ?? 0) - dt);
  p.triggerHeld = held;
}

function tickTimers(state, dt) {
  for (const a of state.actors) {
    if (!a.alive) continue;
    for (const w of a.weapons ?? (a.weapon ? [a.weapon] : [])) tickWeapon(w, dt);
  }
  state.tracers = state.tracers.filter((t) => (t.ttl -= dt) > 0);
  state.noises = state.noises.filter((n) => (n.ttl -= dt) > 0);
  state.messages = state.messages.filter((m) => (m.ttl -= dt) > 0);
  tickFrags(state, dt);
  if (state.player) state.player.flashed = Math.max(0, (state.player.flashed ?? 0) - dt);
  for (const h of state.hostages ?? []) if (h.stunned > 0) h.stunned = Math.max(0, h.stunned - dt);
}

// ---------- enemies, separation, death ----------

function updateMates(state, dt) {
  for (const a of state.actors) {
    if (a.role !== 'mate' || !a.alive) continue;
    if (a.stunned > 0) a.stunned = Math.max(0, a.stunned - dt); // blinded by a flashbang: frozen
    else updateMate(state, a, dt, state.rng);
  }
}

/** Dead mates stay dead for the rest of the game. */
function syncRoster(state) {
  for (const a of state.actors) {
    if (a.role !== 'mate' || a.alive) continue;
    const r = state.roster.find((x) => x.id === a.id);
    if (r && !r.dead) {
      r.dead = true;
      state.events.push({ type: 'mateDown', id: a.id, x: a.x, y: a.y });
    }
  }
}

function updateEnemies(state, dt) {
  dispatchNoises(state, state.rng);
  for (const a of state.actors) if (a.role === 'enemy' && a.alive) updateEnemy(state, a, dt, state.rng);
}

/** Soft actor-vs-actor separation: overlapping living circles are pushed apart (never into walls). */
export function separateActors(state) {
  const live = state.actors.filter((a) => a.alive);
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i];
      const b = live[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const overlap = a.radius + b.radius - dist;
      if (overlap <= 0) continue;
      const nx = dist > 1e-6 ? dx / dist : 1;
      const ny = dist > 1e-6 ? dy / dist : 0;
      // enemy-vs-enemy pushes are capped so a crowd can still squeeze through a doorway
      const mateVsPlayer = a.role === 'player' || b.role === 'player';
      if (mateVsPlayer && (a.role === 'mate' || b.role === 'mate')) {
        const mate = a.role === 'mate' ? a : b; // the player is never shoved by a teammate
        const dir = mate === b ? 1 : -1;
        moveActor(state.grid, mate, nx * overlap * dir, ny * overlap * dir);
        continue;
      }
      const push = Math.min(overlap * 0.5, a.role === 'enemy' && b.role === 'enemy' ? SOFT_PUSH : Infinity);
      moveActor(state.grid, a, -nx * push, -ny * push);
      moveActor(state.grid, b, nx * push, ny * push);
    }
  }
}

/** Hostages are soft too: living actors (team, enemies) and other hostages push them out of overlap. */
function separateHostages(state) {
  const hostages = state.hostages ?? [];
  for (const h of hostages) {
    if (!h.alive) continue;
    for (const o of [...state.actors, ...hostages]) {
      if (o === h || !o.alive) continue;
      const dx = h.x - o.x;
      const dy = h.y - o.y;
      const dist = Math.hypot(dx, dy);
      const overlap = h.radius + o.radius - dist;
      if (overlap <= 0) continue;
      const nx = dist > 1e-6 ? dx / dist : 1;
      const ny = dist > 1e-6 ? dy / dist : 0;
      moveActor(state.grid, h, nx * overlap * 0.5, ny * overlap * 0.5);
    }
  }
}

function checkPlayerDeath(state) {
  if (state.player.alive || state.phase !== 'playing') return;
  state.phase = 'gameOver';
  state.events.push({ type: 'playerDead', x: state.player.x, y: state.player.y });
  state.messages.push({ text: DEATH_MESSAGE, ttl: Infinity });
}

export function update(state, dt, input = {}) {
  if (state.phase === 'transition') {
    tickTimers(state, dt);
    updateTransition(state, dt);
    return;
  }
  if (state.phase !== 'playing') return;
  state.stats.timeSec += dt;
  tickTimers(state, dt);
  updatePlayer(state, dt, input);
  updateGrenades(state, dt);
  if (input.teamCmd) toggleTeamMode(state);
  updateEnemies(state, dt);
  updateMates(state, dt);
  processImpacts(state);
  tickGas(state, dt);
  tickClouds(state, dt);
  updateIntel(state, dt);
  separateActors(state);
  separateHostages(state);
  syncRoster(state);
  checkPlayerDeath(state);
  refreshVisibility(state);
  if (state.phase !== 'playing') return;
  updateHostages(state, dt);
  collectFile(state);
  checkFloorCleared(state);
}
