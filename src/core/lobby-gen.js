// Lobby fit-out for floor index 0: open hall around the core, entrance vestibule, ground-floor rooms.
import { MAP_H, MAP_W, TILE } from './constants.js';
import { columnSet, createFloorGrid } from './building.js';
import { addDoor, fillRect, isConnected, middleFirst, placeEnemies, tryPlaceBlocking } from './floor-utils.js';
import { genCellular, makeZone } from './lease-zones.js';
import { barricadeStair, otherStair, placeStair, stairPos, stairRooms } from './stairs.js';

const ATTEMPTS = 20;
const CX = MAP_W >> 1;
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function buildEntrance(grid) {
  const top = MAP_H - 6;
  fillRect(grid, CX - 5, top, 10, 6, TILE.WALL);
  fillRect(grid, CX - 4, top + 1, 8, 4, TILE.FLOOR);
  grid.set(CX - 2, top, TILE.DOOR_OPEN);
  grid.set(CX + 1, top, TILE.DOOR_OPEN);
  const start = { x: CX, y: MAP_H - 3 };
  grid.set(start.x, start.y, TILE.STAIRS_DOWN);
  return { start, room: { x: CX - 4, y: top + 1, w: 8, h: 4, name: 'Entrance' } };
}

function buildReception(grid, sk) {
  const y1 = sk.core.y + sk.core.h - 1;
  const ts = y1 + 2;
  for (let x = CX - 4; x < CX + 4; x += 2) grid.set(x, ts, TILE.COVER); // turnstiles, 1-tile gaps
  const top = y1 + 4;
  const bottom = y1 + 6;
  fillRect(grid, CX - 3, bottom, 7, 1, TILE.COVER);
  fillRect(grid, CX - 3, top, 1, 3, TILE.COVER);
  fillRect(grid, CX + 3, top, 1, 3, TILE.COVER);
}

function addTables(grid, rng, room, probe) {
  const n = rng.int(4, 6);
  for (let i = 0; i < n; i++) {
    const t = { x: rng.int(room.x, room.x + room.w - 1), y: rng.int(room.y, room.y + room.h - 1) };
    tryPlaceBlocking(grid, [t], TILE.COVER, probe);
  }
}

function buildCafe(grid, rng, sk, columns, probe) {
  const { x, y, h } = sk.core;
  const y1 = y + h - 1;
  const wx = x - 5;
  fillRect(grid, 1, y - 2, wx, 1, TILE.WALL);
  fillRect(grid, 1, y1 + 2, wx, 1, TILE.WALL);
  fillRect(grid, wx, y - 2, 1, h + 4, TILE.WALL);
  const cands = middleFirst(range(y - 1, y1 + 1)).map((yy) => ({ x: wx, y: yy }));
  addDoor(grid, rng, cands, { x: 1, y: 0 }, columns);
  const room = { x: 1, y: y - 1, w: wx - 1, h: h + 2, name: 'Cafe' };
  addTables(grid, rng, room, probe);
  return room;
}

function buildEastRooms(grid, rng, sk, columns) {
  const { x, y, w, h } = sk.core;
  const x1 = x + w - 1;
  const y1 = y + h - 1;
  const wx = x1 + 5;
  const ya = y - 1;
  const yb = y1 + 1;
  const ydiv = (ya + yb) >> 1;
  fillRect(grid, wx, y - 2, MAP_W - 1 - wx, 1, TILE.WALL);
  fillRect(grid, wx, y1 + 2, MAP_W - 1 - wx, 1, TILE.WALL);
  fillRect(grid, wx, y - 2, 1, h + 4, TILE.WALL);
  fillRect(grid, wx, ydiv, MAP_W - 1 - wx, 1, TILE.WALL);
  const specs = [[ya, ydiv - 1, 'Security office'], [ydiv + 1, yb, 'Mail room']];
  return specs.map(([a, b, name]) => {
    const cands = middleFirst(range(a, b)).map((yy) => ({ x: wx, y: yy }));
    addDoor(grid, rng, cands, { x: -1, y: 0 }, columns);
    return { x: wx + 1, y: a, w: MAP_W - 2 - wx, h: b - a + 1, name };
  });
}

function buildStorage(grid, rng, columns) {
  const z = makeZone(grid, { side: 'N', x: 1, y: 1, w: MAP_W - 2, h: 6 }, columns);
  return genCellular(z, rng, { od: 4, exec: false, names: ['Storage', 'Storage', 'Janitor closet'] });
}

function addPlanters(grid, rng, probe) {
  const spans = [[2, 16], [31, 45]];
  for (const [a, b] of spans) {
    for (let i = 0; i < 4; i++) {
      const x = rng.int(a, b - 1);
      tryPlaceBlocking(grid, [{ x, y: MAP_H - 2 }, { x: x + 1, y: MAP_H - 2 }], TILE.COVER, probe);
    }
  }
}

function hallRooms(sk) {
  const { x, y, w, h } = sk.core;
  const x1 = x + w - 1;
  const y1 = y + h - 1;
  const defs = [
    { x: 1, y: 6, w: MAP_W - 2, h: y - 8 },
    { x: 1, y: y1 + 3, w: MAP_W - 2, h: 27 - y1 },
    { x: x - 4, y: y - 2, w: 4, h: h + 4 },
    { x: x1 + 1, y: y - 2, w: 4, h: h + 4 },
    { x, y: y - 2, w, h: 2 },
    { x, y: y1 + 1, w, h: 2 },
  ];
  return defs.map((r) => ({ ...r, name: 'Lobby hall' }));
}

function attempt(rng, sk) {
  const grid = createFloorGrid(sk);
  const columns = columnSet(sk);
  const exitStair = rng.pick(['A', 'B']);
  const exit = { ...stairPos(sk, exitStair) };
  placeStair(grid, sk, exitStair, TILE.STAIRS_UP);
  const barricades = barricadeStair(grid, sk, otherStair(exitStair));
  const { start, room: entrance } = buildEntrance(grid);
  buildReception(grid, sk);
  const rooms = [...stairRooms(sk), entrance];
  const pool = [
    ...hallRooms(sk),
    buildCafe(grid, rng, sk, columns, start),
    ...buildEastRooms(grid, rng, sk, columns),
    ...buildStorage(grid, rng, columns),
  ];
  addPlanters(grid, rng, start);
  rooms.push(...pool);
  rooms.forEach((r, i) => (r.id = i));
  const enemySpawns = placeEnemies(grid, pool, null, 0, rng, new Set());
  if (!enemySpawns || !isConnected(grid, start, exit, enemySpawns)) return null;
  return {
    kind: 'lobby', layout: 'lobby', grid, start, exit,
    arriveStair: 'entrance', exitStair, enemySpawns, hostageSpawns: [], rooms, barricades,
  };
}

export function generateLobby(rng, skeleton) {
  for (let i = 0; i < ATTEMPTS; i++) {
    const floor = attempt(rng, skeleton);
    if (floor) return floor;
  }
  throw new Error('lobby generation failed');
}
