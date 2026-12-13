// Office fit-out for floor index 1..4: ring corridor + four lease zones.
import { TILE } from './constants.js';
import { columnSet, createFloorGrid } from './building.js';
import { bfsDistance, isConnected, placeEnemies, takeTile } from './floor-utils.js';
import { genCellular, genOpen, leaseZones, makeZone } from './lease-zones.js';
import { addPantry } from './pantry.js';
import { barricadeStair, otherStair, placeStair, stairPos, stairProbe, stairRooms } from './stairs.js';

const ATTEMPTS = 20;
const STAIR_ROOMS = 2;

function fitOutZones(grid, sk, rng, probe) {
  const columns = columnSet(sk);
  const kinds = [];
  const rooms = [];
  for (const zone of leaseZones(sk)) {
    const z = makeZone(grid, zone, columns);
    const kind = rng.chance(0.5) ? 'open' : 'cellular';
    kinds.push(kind);
    rooms.push(...(kind === 'open' ? genOpen(z, rng) : genCellular(z, rng, { probe })));
  }
  return { kinds, rooms };
}

function layoutOf(kinds) {
  if (kinds.every((k) => k === 'open')) return 'open';
  if (kinds.every((k) => k === 'cellular')) return 'cellular';
  return 'mixed';
}

function roomDistance(grid, dist, room) {
  let best = Infinity;
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      const d = dist[x + y * grid.w];
      if (grid.get(x, y) === TILE.FLOOR && d >= 0 && d < best) best = d;
    }
  }
  return best;
}

function placeHostages(grid, pool, start, rng, used) {
  const dist = bfsDistance(grid, start.x, start.y);
  const far = pool
    .map((r) => ({ r, d: roomDistance(grid, dist, r) }))
    .filter((e) => e.d !== Infinity)
    .sort((a, b) => b.d - a.d)
    .slice(0, Math.max(1, pool.length >> 1))
    .map((e) => e.r);
  const out = [];
  const n = rng.int(0, 2);
  for (let i = 0; i < n; i++) {
    const room = rng.pick(far);
    const tile = room && takeTile(grid, room, used, rng);
    if (tile) out.push({ x: tile.x, y: tile.y, roomId: room.id });
  }
  return out;
}

function attempt(rng, floorIndex, sk, arriveStair) {
  const exitStair = otherStair(arriveStair);
  const grid = createFloorGrid(sk);
  const start = { ...stairPos(sk, arriveStair) };
  const exit = { ...stairPos(sk, exitStair) };
  placeStair(grid, sk, arriveStair, TILE.STAIRS_DOWN);
  placeStair(grid, sk, exitStair, TILE.STAIRS_UP);
  const barricades = barricadeStair(grid, sk, arriveStair);
  const { kinds, rooms: zoneRooms } = fitOutZones(grid, sk, rng, stairProbe(sk, arriveStair));
  const rooms = [...stairRooms(sk), ...zoneRooms];
  rooms.forEach((r, i) => (r.id = i));
  const pool = rooms.slice(STAIR_ROOMS);
  const used = new Set();
  const hostageSpawns = placeHostages(grid, pool, start, rng, used);
  const enemySpawns = placeEnemies(grid, pool, null, floorIndex, rng, used);
  if (!enemySpawns || !isConnected(grid, start, exit, [...enemySpawns, ...hostageSpawns])) return null;
  return {
    kind: 'office', layout: layoutOf(kinds), grid, start, exit,
    arriveStair, exitStair, enemySpawns, hostageSpawns, rooms, barricades,
  };
}

export function generateOffice(rng, floorIndex, skeleton, arriveStair = 'A') {
  for (let i = 0; i < ATTEMPTS; i++) {
    const floor = attempt(rng, floorIndex, skeleton, arriveStair);
    if (floor) return addPantry(floor, skeleton, floorIndex);
  }
  throw new Error(`office generation failed (floor ${floorIndex})`);
}
