// Floor loading: place the team at the arrival tile and spawn enemies, hostages and living mates. Pure.
import { TILE } from './constants.js';
import { createEnemyAi } from './ai-enemy.js';
import { createMateAi } from './ai-team.js';
import { resetExtinguishers } from './extinguishers.js';
import { resetGas } from './gas.js';
import { createIntel } from './intel.js';
import { createActor, createHostage } from './entities.js';
import { tileCenter } from './grid.js';
import { createRng } from './rng.js';
import { refreshVisibility } from './state-queries.js';
import { createWeapon } from './weapons.js';

function placePlayerAtStart(state) {
  const { start } = state.floor;
  const p = state.player;
  p.x = tileCenter(start.x);
  p.y = tileCenter(start.y);
}

/** Free walkable tiles around the start tile, nearest first (start tile and spawn tiles excluded). */
function startNeighbours(state) {
  const { start } = state.floor;
  const taken = new Set([...state.floor.enemySpawns, ...state.floor.hostageSpawns].map((t) => `${t.x},${t.y}`));
  const out = [];
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      const x = start.x + dx;
      const y = start.y + dy;
      if ((dx || dy) && state.grid.get(x, y) === TILE.FLOOR && !taken.has(`${x},${y}`)) out.push({ x, y, d: Math.hypot(dx, dy) });
    }
  }
  return out.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
}

/** Spawn the living members of the team roster next to the player. */
function spawnMates(state) {
  const spots = startNeighbours(state);
  state.roster.forEach((r, i) => {
    if (r.dead || !spots.length) return;
    const t = spots.shift();
    const m = createActor({ id: r.id, team: 'swat', role: 'mate', x: tileCenter(t.x), y: tileCenter(t.y), angle: state.player.angle, weapon: createWeapon('carbine') });
    m.name = r.name;
    m.ai = createMateAi(i);
    state.actors.push(m);
  });
}

/** Replace all non-player actors and hostages with the spawns of the current floor. */
export function spawnFloorActors(state) {
  const rng = createRng((state.seed ^ 0x5bd1e995) + state.floorIndex);
  const { enemySpawns, hostageSpawns } = state.floor;
  state.actors = [state.player];
  state.hostages = hostageSpawns.map((s, i) =>
    createHostage({ id: `h${state.floorIndex}-${i}`, x: tileCenter(s.x), y: tileCenter(s.y) }));
  enemySpawns.forEach((s, i) => {
    const e = createActor({
      id: `e${state.floorIndex}-${i}`, team: 'terror', role: 'enemy',
      x: tileCenter(s.x), y: tileCenter(s.y), angle: rng.range(0, Math.PI * 2), weapon: createWeapon('ak'),
    });
    e.ai = createEnemyAi(state, e, rng, s);
    state.actors.push(e);
  });
  spawnMates(state);
  state.tracers.length = 0;
  state.noises.length = 0;
  state.grenades = [];
  state.fragCooldown = 0;
  state.intel = createIntel();
}

/** Load floor i: fresh grid copy, player at the start tile, new actors, reset fog and per-floor flags. */
export function loadFloor(state, i) {
  state.collected = false;
  state.floorIndex = i;
  state.floor = state.building.floors[i];
  state.grid = state.floor.grid.clone();
  resetExtinguishers(state);
  resetGas(state);
  state.explored.fill(0);
  state.visible.fill(0);
  state.floorAnnounced = false;
  state.stairsTimer = 0;
  state.stairsCooldown = 0;
  placePlayerAtStart(state);
  spawnFloorActors(state);
  refreshVisibility(state);
}
