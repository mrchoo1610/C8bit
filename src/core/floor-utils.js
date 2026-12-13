// Shared helpers for floor generators (office + lobby). Pure logic, tile coords.
import { TILE, TILE_PROPS } from './constants.js';

const DIRS4 = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

export const MAX_ENEMIES = 14;
export const MAX_PER_ROOM = 3;
const PATROL_CHANCE = 0.3;

/** Passable for connectivity: walkable tiles plus closed doors. */
export function isPassable(grid, x, y) {
  const t = grid.get(x, y);
  return TILE_PROPS[t].walkable || t === TILE.DOOR_CLOSED;
}

/** BFS distance (4-neighbour) from a tile. Returns Int16Array, -1 = unreachable. */
export function bfsDistance(grid, sx, sy) {
  const dist = new Int16Array(grid.w * grid.h).fill(-1);
  if (!isPassable(grid, sx, sy)) return dist;
  const queue = [sx + sy * grid.w];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const i = queue[head];
    const x = i % grid.w;
    const y = (i / grid.w) | 0;
    for (const [dx, dy] of DIRS4) {
      const nx = x + dx;
      const ny = y + dy;
      if (!grid.inBounds(nx, ny) || !isPassable(grid, nx, ny)) continue;
      const ni = nx + ny * grid.w;
      if (dist[ni] !== -1) continue;
      dist[ni] = dist[i] + 1;
      queue.push(ni);
    }
  }
  return dist;
}

/** Flood fill from a tile (closed doors walkable). Returns Uint8Array, 1 = reached. */
export function floodFill(grid, sx, sy) {
  const dist = bfsDistance(grid, sx, sy);
  const out = new Uint8Array(dist.length);
  for (let i = 0; i < dist.length; i++) out[i] = dist[i] >= 0 ? 1 : 0;
  return out;
}

export function countReachable(grid, sx, sy) {
  const dist = bfsDistance(grid, sx, sy);
  let n = 0;
  for (let i = 0; i < dist.length; i++) if (dist[i] >= 0) n++;
  return n;
}

export function roomCenter(r) {
  return { x: r.x + (r.w >> 1), y: r.y + (r.h >> 1) };
}

/** Place blocking tiles (cover/pillar) only if they keep the map connected. */
export function tryPlaceBlocking(grid, tiles, tile, probe) {
  if (!tiles.every((t) => grid.get(t.x, t.y) === TILE.FLOOR)) return false;
  const before = countReachable(grid, probe.x, probe.y);
  const passableLost = tile === TILE.COVER || tile === TILE.WALL ? tiles.length : 0;
  for (const t of tiles) grid.set(t.x, t.y, tile);
  const after = countReachable(grid, probe.x, probe.y);
  if (after === before - passableLost) return true;
  for (const t of tiles) grid.set(t.x, t.y, TILE.FLOOR);
  return false;
}

function freeFloorTiles(grid, room, used) {
  const out = [];
  for (let y = room.y; y < room.y + room.h; y++) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (grid.get(x, y) === TILE.FLOOR && !used.has(x + y * grid.w)) out.push({ x, y });
    }
  }
  return out;
}

export function takeTile(grid, room, used, rng) {
  const tile = rng.pick(freeFloorTiles(grid, room, used));
  if (tile) used.add(tile.x + tile.y * grid.w);
  return tile;
}

/** Enemies: min(4 + floor*2, 14), max 3 per room, never in the start room. Null on failure. */
export function placeEnemies(grid, rooms, startRoom, floorIndex, rng, used) {
  const count = Math.min(4 + floorIndex * 2, MAX_ENEMIES);
  const counts = new Map();
  const spawns = [];
  const pool = rooms.filter((r) => r !== startRoom);
  for (let i = 0; i < count; i++) {
    const open = pool.filter((r) => (counts.get(r.id) || 0) < MAX_PER_ROOM);
    const room = rng.pick(open);
    if (!room) return null;
    const tile = takeTile(grid, room, used, rng);
    if (!tile) return null;
    counts.set(room.id, (counts.get(room.id) || 0) + 1);
    const spawn = { x: tile.x, y: tile.y, roomId: room.id };
    if (rng.chance(PATROL_CHANCE)) {
      const target = rng.pick(pool.filter((r) => r !== room));
      if (target) {
        const c = roomCenter(target);
        spawn.patrol = { roomId: target.id, x: c.x, y: c.y };
      }
    }
    spawns.push(spawn);
  }
  return spawns;
}

/** Start reaches exit and every spawn. */
export function isConnected(grid, start, exit, spawns) {
  const dist = bfsDistance(grid, start.x, start.y);
  const ok = (p) => dist[p.x + p.y * grid.w] >= 0;
  return ok(exit) && spawns.every(ok);
}

export function fillRect(grid, x, y, w, h, tile) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) grid.set(i, j, tile);
}

/** Sort items so those nearest the middle come first. */
export function middleFirst(items) {
  const mid = (items.length - 1) / 2;
  return items
    .map((v, i) => ({ v, d: Math.abs(i - mid) }))
    .sort((a, b) => a.d - b.d)
    .map((e) => e.v);
}

/**
 * Turn the first valid candidate wall tile into a door (50% closed / open).
 * dir = unit vector across the wall; both sides must be FLOOR. Returns the tile or null.
 */
export function addDoor(grid, rng, candidates, dir, columns) {
  for (const c of candidates) {
    if (grid.get(c.x, c.y) !== TILE.WALL || columns.has(c.x + c.y * grid.w)) continue;
    if (grid.get(c.x + dir.x, c.y + dir.y) !== TILE.FLOOR) continue;
    if (grid.get(c.x - dir.x, c.y - dir.y) !== TILE.FLOOR) continue;
    grid.set(c.x, c.y, rng.chance(0.5) ? TILE.DOOR_CLOSED : TILE.DOOR_OPEN);
    return c;
  }
  return null;
}

/**
 * Split `total` tiles into room widths separated by 1-tile walls.
 * sum(widths) + (n-1) === total. Optional fixed first/last widths.
 */
export function splitWidths(rng, total, first = 0, last = rng.int(3, 5)) {
  const ws = [];
  let rem = total;
  if (first) {
    ws.push(first);
    rem -= first + 1;
  }
  rem -= last;
  while (rem > 0) {
    if (rem < 4) {
      last += rem;
      break;
    }
    let w = rng.int(3, 5);
    if (rem - (w + 1) < 4) w = rem - 1;
    ws.push(w);
    rem -= w + 1;
    if (rem < 4 && rem > 0) {
      last += rem;
      break;
    }
  }
  ws.push(last);
  return ws;
}
