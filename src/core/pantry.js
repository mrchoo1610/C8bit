// Pantry (staff kitchen) fit-out for office floors (P14c): exactly one per floor, with a kitchen counter run (COVER) along
// the wall opposite the door and 1-2 gas cylinders (COVER) at the end of the counter. Pure, deterministic.
// Spec: docs/specs/03-combat.md "Kitchen gas cylinders (P14c)", docs/specs/02-building-generation.md.
// Runs after the floor is complete and uses its own rng (seeded from the finished grid), so no other generator draw shifts.
import { TILE } from './constants.js';
import { columnSet } from './building.js';
import { isConnected } from './floor-utils.js';
import { leaseZones, makeZone } from './lease-zones.js';
import { createRng } from './rng.js';

const MIN_LINE = 3; // counter wall length (tiles)
const BOX_W = 4; // carved pantry: interior width x depth
const BOX_D = 3;

const SIDES = [
  { name: 'N', dx: 0, dy: -1 },
  { name: 'S', dx: 0, dy: 1 },
  { name: 'W', dx: -1, dy: 0 },
  { name: 'E', dx: 1, dy: 0 },
];
const OPPOSITE = { N: 'S', S: 'N', W: 'E', E: 'W' };
const isDoor = (t) => t === TILE.DOOR_CLOSED || t === TILE.DOOR_OPEN;

/** Cheap deterministic hash of a grid (used as the pantry rng seed). */
function hashGrid(grid, salt) {
  let h = (0x811c9dc5 ^ salt) >>> 0;
  for (let i = 0; i < grid.cells.length; i++) h = Math.imul(h ^ grid.cells[i], 0x01000193) >>> 0;
  return h;
}

/** Side of room r (rect) that has a door in the wall ring around it, or null. */
function doorSideOf(grid, r) {
  for (const s of SIDES) {
    const tiles = [];
    if (s.dy) for (let x = r.x; x < r.x + r.w; x++) tiles.push([x, s.dy < 0 ? r.y - 1 : r.y + r.h]);
    else for (let y = r.y; y < r.y + r.h; y++) tiles.push([s.dx < 0 ? r.x - 1 : r.x + r.w, y]);
    if (tiles.some(([x, y]) => isDoor(grid.get(x, y)))) return s.name;
  }
  return null;
}

/** Tiles of the room's wall line on the side opposite the door, in order along the wall. */
function counterLine(r, doorSide) {
  const wall = OPPOSITE[doorSide];
  const out = [];
  if (wall === 'N' || wall === 'S') for (let x = r.x; x < r.x + r.w; x++) out.push({ x, y: wall === 'N' ? r.y : r.y + r.h - 1 });
  else for (let y = r.y; y < r.y + r.h; y++) out.push({ x: wall === 'W' ? r.x : r.x + r.w - 1, y });
  return { wall, line: out };
}

/**
 * Put counters + cylinders on `line` of room r. Returns the pantry record or null (nothing is changed when it does not
 * fit: occupied tiles, a spawn in the way, or the floor would no longer be connected).
 */
function fitOut(floor, room, rng) {
  const { grid } = floor;
  const side = doorSideOf(grid, room);
  if (!side) return null;
  const { wall, line } = counterLine(room, side);
  if (line.length < MIN_LINE) return null;
  const spawns = [...floor.enemySpawns, ...floor.hostageSpawns];
  const taken = new Set([...spawns, floor.start, floor.exit].map((p) => p.x + p.y * grid.w));
  if (!line.every((t) => grid.get(t.x, t.y) === TILE.FLOOR && !taken.has(t.x + t.y * grid.w))) return null;
  if (rng.chance(0.5)) line.reverse();
  const k = line.length >= 4 ? rng.int(1, 2) : 1;
  const cylinders = line.slice(0, k); // at the end of the run
  const counter = line.slice(k).reverse(); // from the free end towards the cylinders
  for (const t of line) grid.set(t.x, t.y, TILE.COVER);
  if (!isConnected(grid, floor.start, floor.exit, spawns)) {
    for (const t of line) grid.set(t.x, t.y, TILE.FLOOR);
    return null;
  }
  return { roomId: room.id, wall, counter: counter.map((t) => ({ ...t })), cylinders: cylinders.map((t) => ({ ...t })) };
}

function commit(floor, rec) {
  const room = floor.rooms[rec.roomId];
  room.name = 'Pantry';
  floor.pantry = { roomId: rec.roomId, wall: rec.wall, counter: rec.counter };
  floor.gasCylinders = rec.cylinders.map((t) => ({ tx: t.x, ty: t.y, state: 'intact' }));
}

// ---------- carving a small pantry out of an open-plan zone ----------

const hitsRect = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * Wall a BOX_W x BOX_D room off the ring side of an open-plan N / S zone (interior starts at zone column `ua`) with a
 * door onto the ring. Returns the new room or null (grid restored) when it does not fit.
 */
function carve(floor, sk, zone, ua, rng) {
  const { grid } = floor;
  const z = makeZone(grid, zone, columnSet(sk));
  const d = z.depth;
  const vTop = d - 2 - BOX_D; // interior rows vTop+1 .. d-2, walls at vTop and d-1
  const interior = z.rect(ua, vTop + 1, BOX_W, BOX_D);
  const region = z.rect(ua - 1, vTop, BOX_W + 2, BOX_D + 2);
  if (floor.rooms.some((r) => r.name !== 'Open plan' && hitsRect(region, r))) return null;
  const spawns = [...floor.enemySpawns, ...floor.hostageSpawns, floor.start, floor.exit];
  const inInterior = (p) => p.x >= interior.x && p.y >= interior.y && p.x < interior.x + interior.w && p.y < interior.y + interior.h;
  const inRegion = (p) => p.x >= region.x && p.y >= region.y && p.x < region.x + region.w && p.y < region.y + region.h;
  if (spawns.some((p) => inRegion(p) && !inInterior(p))) return null;
  const saved = grid.cells.slice();
  const wallAt = [];
  for (let u = ua - 1; u <= ua + BOX_W; u++) for (const v of [vTop, d - 1]) wallAt.push(z.at(u, v));
  for (let v = vTop + 1; v <= d - 2; v++) for (const u of [ua - 1, ua + BOX_W]) wallAt.push(z.at(u, v));
  const ok = wallAt.every((t) => [TILE.FLOOR, TILE.WALL, TILE.COVER].includes(grid.get(t.x, t.y)));
  let good = ok;
  for (let v = vTop + 1; v <= d - 2 && good; v++) for (let u = ua; u < ua + BOX_W; u++) {
    const t = z.at(u, v);
    if (![TILE.FLOOR, TILE.COVER].includes(grid.get(t.x, t.y)) || columnSet(sk).has(t.x + t.y * grid.w)) good = false;
  }
  if (!good) return null;
  for (const t of wallAt) grid.set(t.x, t.y, TILE.WALL);
  for (let v = vTop + 1; v <= d - 2; v++) for (let u = ua; u < ua + BOX_W; u++) { const t = z.at(u, v); grid.set(t.x, t.y, TILE.FLOOR); }
  const du = rng.int(1, BOX_W - 2);
  const door = z.at(ua + du, d - 1);
  const outside = z.at(ua + du, d);
  const inside = z.at(ua + du, d - 2);
  if (grid.get(outside.x, outside.y) !== TILE.FLOOR || grid.get(inside.x, inside.y) !== TILE.FLOOR) { grid.cells.set(saved); return null; }
  grid.set(door.x, door.y, rng.chance(0.5) ? TILE.DOOR_CLOSED : TILE.DOOR_OPEN);
  const room = { id: floor.rooms.length, ...interior, name: 'Pantry?' };
  floor.rooms.push(room);
  if (!isConnected(grid, floor.start, floor.exit, [...floor.enemySpawns, ...floor.hostageSpawns])) {
    floor.rooms.pop();
    grid.cells.set(saved);
    return null;
  }
  return { room, saved };
}

/** Add the pantry to a finished office floor (mutates it): floor.pantry, floor.gasCylinders, a room named 'Pantry'. */
export function addPantry(floor, sk, floorIndex = 1) {
  const rng = createRng(hashGrid(floor.grid, 0x9a47 + floorIndex));
  const cand = floor.rooms.filter((r) => r.name === 'Office' && r.w >= MIN_LINE && r.h >= MIN_LINE);
  for (const room of rng.shuffle([...cand])) {
    const rec = fitOut(floor, room, rng);
    if (rec) { commit(floor, rec); return floor; }
  }
  const zones = leaseZones(sk).filter((z) => (z.side === 'N' || z.side === 'S')
    && floor.rooms.some((r) => r.name === 'Open plan' && r.x === z.x && r.y === z.y && r.w === z.w && r.h === z.h));
  const coreU = sk.core.x + (sk.core.w >> 1) - 1; // zone column above / below the core centre (N / S zones start at x = 1)
  const tries = zones.flatMap((z) => {
    const out = [];
    for (let ua = 0; ua + BOX_W <= z.w; ua++) out.push([z, ua, Math.abs(ua + BOX_W / 2 - coreU) + rng.next() * 4]);
    return out;
  }).sort((a, b) => a[2] - b[2]);
  for (const [zone, ua] of tries) {
    const c = carve(floor, sk, zone, ua, rng);
    if (!c) continue;
    const rec = fitOut(floor, c.room, rng);
    if (rec) { commit(floor, rec); return floor; }
    floor.rooms.pop();
    floor.grid.cells.set(c.saved);
  }
  return floor;
}
