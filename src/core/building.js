// Building skeleton shared by every floor: exterior, central core, stairwells, elevators, columns.
import { MAP_H, MAP_W, TILE } from './constants.js';
import { Grid } from './grid.js';
import { fillRect } from './floor-utils.js';

const STAIR_W = 3;
const PASSAGE_W = 4;

function inRect(r, x, y) {
  return x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;
}

function computeColumns(core) {
  const x1 = core.x + core.w - 1;
  const y1 = core.y + core.h - 1;
  const xs = [core.x >> 1, core.x, x1, (x1 + MAP_W - 1) >> 1];
  const ys = [core.y >> 1, core.y, y1, (y1 + MAP_H - 1) >> 1];
  const out = [];
  for (const x of xs) {
    for (const y of ys) {
      const border = x <= 0 || y <= 0 || x >= MAP_W - 1 || y >= MAP_H - 1;
      if (!border && !inRect(core, x, y)) out.push({ x, y });
    }
  }
  return out;
}

/**
 * Core layout (west -> east): stair A | restroom W | elevators + 4-wide passage | restroom E | stair B.
 * Width = 16 + 2*restW. (Deviation: spec's 14-18 cannot fit; see Implementation notes.)
 */
export function createSkeleton(rng) {
  const restW = rng.int(2, 3);
  const w = 16 + 2 * restW;
  const h = rng.int(8, 10);
  const x = (MAP_W - w) >> 1;
  const y = (MAP_H - h) >> 1;
  const core = { x, y, w, h };
  const x1 = x + w - 1;
  const y1 = y + h - 1;
  const yc = y + (h >> 1);
  const restWx = x + 1 + STAIR_W + 1;
  const elevWx = restWx + restW;
  const lobbyX = elevWx + 1;
  const elevEx = lobbyX + PASSAGE_W;
  const restEx = elevEx + 1;
  const carTop = { y: y + 1, h: yc - y - 1 };
  const carBot = { y: yc + 1, h: y1 - yc - 1 };
  const elevators = [elevWx, elevEx].flatMap((ex) => [carTop, carBot].map((c) => ({ x: ex, y: c.y, w: 1, h: c.h })));
  return {
    core,
    restW,
    yc,
    stairA: { x: x + 2, y: yc },
    stairB: { x: x1 - 2, y: yc },
    stairADoor: { x, y: yc },
    stairBDoor: { x: x1, y: yc },
    stairRects: {
      A: { x: x + 1, y: y + 1, w: STAIR_W, h: h - 2 },
      B: { x: x1 - STAIR_W, y: y + 1, w: STAIR_W, h: h - 2 },
    },
    elevatorLobby: { x: lobbyX, y, w: PASSAGE_W, h },
    elevators,
    restrooms: [
      { x: restWx, y: y + 1, w: restW, h: h - 2, door: { x: restWx + (restW >> 1), y } },
      { x: restEx, y: y + 1, w: restW, h: h - 2, door: { x: restEx + (restW >> 1), y: y1 } },
    ],
    columns: computeColumns(core),
  };
}

function stampCore(grid, sk) {
  const { x, y, w, h } = sk.core;
  const x1 = x + w - 1;
  const y1 = y + h - 1;
  fillRect(grid, x, y, w, h, TILE.WALL);
  fillRect(grid, x + 1, y + 1, w - 2, h - 2, TILE.FLOOR);
  const lobby = sk.elevatorLobby;
  const elevCols = [lobby.x - 1, lobby.x + lobby.w];
  const walls = [x + 1 + STAIR_W, x1 - 1 - STAIR_W];
  for (const wx of walls) fillRect(grid, wx, y, 1, h, TILE.WALL);
  for (const ex of elevCols) fillRect(grid, ex, y + 1, 1, h - 2, TILE.ELEVATOR);
  for (const ex of elevCols) grid.set(ex, sk.yc, TILE.WALL); // seam between the two cars
  fillRect(grid, lobby.x, y, lobby.w, h, TILE.FLOOR); // passage open on north + south faces
  for (const d of [sk.stairADoor, sk.stairBDoor, ...sk.restrooms.map((r) => r.door)]) {
    grid.set(d.x, d.y, TILE.DOOR_CLOSED);
  }
}

/** Writes core and columns into the grid (deterministic, no rng). */
export function stampSkeleton(grid, sk) {
  stampCore(grid, sk);
  for (const c of sk.columns) grid.set(c.x, c.y, TILE.WALL);
}

/** Fresh floor grid: border wall, open interior, skeleton stamped. */
export function createFloorGrid(sk) {
  const grid = new Grid(MAP_W, MAP_H, TILE.WALL);
  fillRect(grid, 1, 1, MAP_W - 2, MAP_H - 2, TILE.FLOOR);
  stampSkeleton(grid, sk);
  return grid;
}

export function columnSet(sk) {
  return new Set(sk.columns.map((c) => c.x + c.y * MAP_W));
}
