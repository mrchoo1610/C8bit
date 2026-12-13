// Decor model (UI side, pure, deterministic): from a floor + the building seed, derive floor materials, prop variants for
// COVER tiles, wall / door features and flat siege decals. The core is only read, never changed: collision, tile types
// and generation stay as they are, so every solid-looking prop maps onto an existing COVER / WALL / DOOR / ELEVATOR tile.
import { MAP_W, MAP_H, TILE } from '../core/constants.js';
import { createRng } from '../core/rng.js';
import { MAT } from './pixel/props/floors.js';

export { MAT };
export const MAX_DECALS = 120;
export const DECAL_CAPS = Object.freeze({ paper: 40, chair: 14, chairDown: 8, glass: 8, casing: 30 });
export const HOLE_CAP = 64; // dynamic bullet holes (ring buffer, see bullet-holes.js)
const JOIN_KINDS = new Set(['desk', 'reception', 'sofa', 'counter']);
const COUNTER_ITEMS = [['sink'], ['sink', 'kettle'], ['sink', 'microwave', 'kettle'], ['sink', 'plain', 'microwave', 'kettle'], ['sink', 'plain', 'microwave', 'plain', 'kettle']];
const OFFICE_STRIP = ['cabinet', 'plant', 'printer', 'cooler', 'desk', 'desk'];
const GLASS_ROOMS = /Executive|Meeting|Conference/;
const BOARD_ROOMS = /Meeting|Conference/;

const inRect = (r, x, y) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

/** Smallest room containing the tile (null in corridors / the ring / the core). Read-only helper. */
export function roomAt(rooms, x, y) {
  let best = null;
  for (const r of rooms) if (inRect(r, x, y) && (!best || r.w * r.h < best.w * best.h)) best = r;
  return best;
}

const isTall = (t) => t === TILE.WALL || t === TILE.DOOR_CLOSED || t === TILE.ELEVATOR;

// ---------- floor materials ----------

function materialAt(floor, sk, x, y) {
  if (inRect(sk.stairRects.A, x, y) || inRect(sk.stairRects.B, x, y)) return MAT.CONCRETE;
  if (sk.restrooms.some((r) => inRect(r, x, y))) return MAT.TILE;
  if (inRect(sk.elevatorLobby, x, y)) return MAT.MARBLE;
  const room = roomAt(floor.rooms, x, y);
  if (floor.kind === 'lobby') {
    if (!room) return MAT.MARBLE;
    if (/Storage|Janitor|Mail|Security/.test(room.name)) return MAT.VINYL;
    return room.name === 'Cafe' ? MAT.CARPET : MAT.MARBLE;
  }
  if (!room) return MAT.VINYL; // corridors and the ring
  if (room.name === 'Pantry') return MAT.TILE; // kitchen floor
  return room.name.startsWith('Stair') ? MAT.CONCRETE : MAT.CARPET;
}

function assignMaterials(d, floor, sk) {
  for (let y = 0; y < d.h; y++) for (let x = 0; x < d.w; x++) d.mat[y * d.w + x] = materialAt(floor, sk, x, y);
}

// ---------- cover props ----------

function classifyLobby(floor, sk, rng, x, y, bi) {
  const y1 = sk.core.y + sk.core.h - 1;
  const cx = MAP_W >> 1;
  if (bi >= 0) return { kind: 'barricade', variant: bi % 3 };
  if (y === y1 + 2) return { kind: 'gate', variant: 0, on: rng.chance(0.25) };
  if (x >= cx - 3 && x <= cx + 3 && y >= y1 + 4 && y <= y1 + 6) {
    return { kind: 'reception', variant: 0, on: rng.chance(0.55), plate: y === y1 + 6 && x === cx };
  }
  const room = roomAt(floor.rooms, x, y);
  if (room?.name === 'Cafe') return { kind: rng.chance(0.5) ? 'armchair' : 'table', variant: rng.int(0, 3) };
  return { kind: 'plant', variant: rng.int(0, 3) };
}

const deskSpec = (rng) => ({ kind: 'desk', variant: 0, on: rng.chance(0.4), papers: rng.chance(0.5), mug: rng.chance(0.35), partition: rng.chance(0.3), side: 's' });

function classifyOffice(floor, rng, x, y, bi) {
  if (bi >= 0) return { kind: 'barricade', variant: bi % 3 };
  const room = roomAt(floor.rooms, x, y);
  if (room?.name === 'Open plan') return deskSpec(rng);
  const kind = rng.pick(OFFICE_STRIP);
  return kind === 'desk' ? deskSpec(rng) : { kind, variant: rng.int(0, 1) };
}

/** Every office floor shows at least one desk (all-cellular floors only have corridor-strip props). */
function ensureDesk(d, rng) {
  if ([...d.props.values()].some((p) => p.kind === 'desk')) return;
  const spots = [...d.props].filter(([, p]) => p.kind !== 'barricade').slice(0, 2);
  for (const [i] of spots) d.props.set(i, deskSpec(rng));
}

/** Lobby planter rows: horizontal runs of 2+ cover tiles become sofas (in chunks of up to 3) with some probability. */
function sofaRuns(d, grid, rng) {
  const y = MAP_H - 2;
  let x = 0;
  while (x < d.w) {
    if (grid.get(x, y) !== TILE.COVER || !d.props.has(x + y * d.w)) { x++; continue; }
    let e = x;
    while (grid.get(e + 1, y) === TILE.COVER) e++;
    if (e > x && rng.chance(0.65)) {
      for (let a = x; a <= e; a += 3) {
        const v = rng.int(0, 1);
        for (let k = a; k <= Math.min(e, a + 2); k++) d.props.set(k + y * d.w, { kind: 'sofa', variant: v });
      }
    }
    x = e + 1;
  }
}

const PAIR_SWAPS = [['cabinet', 'cabinet'], ['printer', 'cooler'], ['plant', 'plant'], ['cooler', 'cabinet']];

/** Some desk pairs become a bank of cabinets / printer + cooler / plants (variety without touching collision). */
function swapDeskPairs(d, rng) {
  for (const [i, p] of [...d.props]) {
    if (p.kind !== 'desk') continue;
    const isDesk = (j) => d.props.get(j)?.kind === 'desk';
    if (isDesk(i - 1) || isDesk(i - d.w)) continue; // not the pair anchor
    const mate = isDesk(i + 1) ? i + 1 : isDesk(i + d.w) ? i + d.w : -1;
    if (mate < 0 || !rng.chance(0.18)) continue;
    const [a, b] = rng.pick(PAIR_SWAPS);
    d.props.set(i, { kind: a, variant: rng.int(0, 1) });
    d.props.set(mate, { kind: b, variant: rng.int(0, 1) });
  }
}

function addJoins(d, grid) {
  for (const [i, p] of d.props) {
    const x = i % d.w;
    const y = (i / d.w) | 0;
    const same = (dx, dy) => d.props.get(x + dx + (y + dy) * d.w)?.kind === p.kind && grid.get(x + dx, y + dy) === TILE.COVER;
    const vert = p.kind !== 'sofa';
    p.join = JOIN_KINDS.has(p.kind) ? { l: same(-1, 0), r: same(1, 0), u: vert && same(0, -1), d: vert && same(0, 1) } : { l: false, r: false, u: false, d: false };
    if (p.kind === 'desk') p.side = p.join.r && !p.join.l ? 'l' : p.join.l && !p.join.r ? 'r' : 's';
  }
}

/** Pantry props by tile index: counter tiles (sink / microwave / kettle / plain, in order along the run) and gas cylinders. */
function pantryProps(floor, w) {
  const out = new Map();
  const run = floor.pantry?.counter ?? [];
  const items = COUNTER_ITEMS[Math.min(run.length, COUNTER_ITEMS.length) - 1] ?? [];
  run.forEach((t, i) => out.set(t.x + t.y * w, { kind: 'counter', variant: 0, item: items[i] ?? 'plain' }));
  for (const c of floor.gasCylinders ?? []) out.set(c.tx + c.ty * w, { kind: 'gas', variant: 0 });
  return out;
}

function assignCover(d, floor, sk, rng) {
  const grid = floor.grid;
  const bar = new Map((floor.barricades ?? []).map((b, i) => [b.x + b.y * d.w, i]));
  const pantry = pantryProps(floor, d.w); // P14c: counter run + gas cylinders (the rng is still drawn for these tiles)
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      if (grid.get(x, y) !== TILE.COVER) continue;
      const bi = bar.has(x + y * d.w) ? bar.get(x + y * d.w) : -1;
      const spec = floor.kind === 'lobby' ? classifyLobby(floor, sk, rng, x, y, bi) : classifyOffice(floor, rng, x, y, bi);
      d.props.set(x + y * d.w, pantry.get(x + y * d.w) ?? spec);
    }
  }
  if (floor.kind === 'lobby') sofaRuns(d, grid, rng);
  else { swapDeskPairs(d, rng); ensureDesk(d, rng); }
  addJoins(d, grid);
}

// ---------- walls, doors ----------

function wallFeature(d, floor, sk, rng, x, y) {
  const grid = floor.grid;
  const southOpen = !isTall(grid.get(x, y + 1)) && grid.get(x, y + 1) !== TILE.COVER;
  if (!southOpen) return null;
  const room = roomAt(floor.rooms, x, y + 1);
  if (y === 0 && x > 0 && x < d.w - 1) return rng.chance(0.8) ? { kind: 'window', v: x } : null;
  if (floor.kind === 'lobby') {
    const ent = floor.rooms.find((r) => r.name === 'Entrance');
    if (ent && y === ent.y - 1 && x >= ent.x - 1 && x <= ent.x + ent.w) return { kind: 'glass', v: 0 };
    const lob = sk.elevatorLobby;
    const y1 = sk.core.y + sk.core.h - 1;
    if (y === y1 && (x === lob.x - 1 || x === lob.x + lob.w)) return { kind: 'logo', v: 0 };
    return null;
  }
  if (room && BOARD_ROOMS.test(room.name) && rng.chance(0.6)) return { kind: 'whiteboard', v: x };
  if (room && /Office/.test(room.name) && rng.chance(0.25)) return { kind: 'art', v: x };
  return null;
}

function doorStyle(d, floor, sk, x, y) {
  const stairDoors = [sk.stairADoor, sk.stairBDoor];
  if (stairDoors.some((p) => p.x === x && p.y === y)) return 'exit';
  const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => roomAt(floor.rooms, x + dx, y + dy));
  return near.some((r) => r && GLASS_ROOMS.test(r.name)) ? 'glass' : 'wood';
}

function assignWalls(d, floor, sk, rng) {
  const grid = floor.grid;
  const extTiles = new Set((floor.extinguishers ?? []).map((e) => e.tx + e.ty * d.w)); // P14b: the canister sits on a plain wall
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      const t = grid.get(x, y);
      const i = x + y * d.w;
      if (t === TILE.WALL) {
        const f = wallFeature(d, floor, sk, rng, x, y); // (always drawn from the rng so other features do not shift)
        if (f && !extTiles.has(i)) d.walls.set(i, f);
      } else if (t === TILE.ELEVATOR) {
        d.walls.set(i, { kind: 'elev', v: (x + y) % 2 });
      } else if (t === TILE.DOOR_CLOSED || t === TILE.DOOR_OPEN) {
        d.doors.set(i, doorStyle(d, floor, sk, x, y));
      }
    }
  }
  d.exitGlows.push({ x: sk.stairADoor.x - 1, y: sk.stairADoor.y }, { x: sk.stairBDoor.x + 1, y: sk.stairBDoor.y });
}

// ---------- decals ----------

function createDecalList() {
  const counts = {};
  const list = [];
  return {
    list,
    add(kind, x, y, v) {
      if (list.length >= MAX_DECALS || (counts[kind] ?? 0) >= DECAL_CAPS[kind]) return false;
      counts[kind] = (counts[kind] ?? 0) + 1;
      list.push({ kind, x, y, v });
      return true;
    },
  };
}

const around4 = (x, y) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]];

function scatterDecals(d, floor, rng) {
  const grid = floor.grid;
  const dl = createDecalList();
  const office = floor.kind === 'office';
  const cand = { chair: [], paper: [], glass: [], loose: [] };
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      if (grid.get(x, y) !== TILE.FLOOR) continue;
      const nb = around4(x, y).map(([a, b]) => grid.get(a, b));
      if (office && d.props.get(x + (y - 1) * d.w)?.kind === 'desk') cand.chair.push([x, y]);
      else if (nb.includes(TILE.COVER)) cand.paper.push([x, y]);
      if (nb.includes(TILE.DOOR_CLOSED) || nb.includes(TILE.DOOR_OPEN)) cand.glass.push([x, y]);
      if (office && roomAt(floor.rooms, x, y)) cand.loose.push([x, y]);
    }
  }
  // shuffled picks, so the capped decals spread over the whole floor instead of piling up in the first rows
  const pick = (list, n, fn) => rng.shuffle(list).slice(0, n).forEach(([x, y]) => fn(x * 16, y * 16));
  pick(cand.chair, 26, (px, py) => dl.add(rng.chance(0.35) ? 'chairDown' : 'chair', px + 3, py + 2, rng.int(0, 3)));
  pick(cand.paper, 24, (px, py) => dl.add('paper', px + rng.int(1, 9), py + rng.int(1, 9), rng.int(0, 3)));
  pick(cand.glass, 6, (px, py) => dl.add('glass', px + rng.int(0, 8), py + rng.int(0, 10), rng.int(0, 3)));
  pick(cand.loose, 14, (px, py) => dl.add('paper', px + rng.int(1, 9), py + rng.int(1, 9), rng.int(0, 3)));
  for (const s of floor.enemySpawns ?? []) {
    const n = rng.int(2, 3);
    for (let i = 0; i < n; i++) dl.add('casing', s.x * 16 + rng.int(1, 13), s.y * 16 + rng.int(1, 13), rng.int(0, 3));
  }
  d.decals = dl.list;
}

// ---------- entry point ----------

/** Decor for one floor. `skeleton` = building.skeleton, `seed` = game seed, `floorIndex` = 0-based. Deterministic. */
export function buildDecor(floor, skeleton, seed = 0, floorIndex = 0) {
  const rng = createRng(((seed >>> 0) ^ Math.imul(floorIndex + 1, 0x9e3779b1) ^ 0x51ed) >>> 0);
  const d = {
    kind: floor.kind, w: floor.grid.w, h: floor.grid.h, floorIndex,
    mat: new Uint8Array(floor.grid.w * floor.grid.h),
    props: new Map(), walls: new Map(), doors: new Map(), decals: [], exitGlows: [],
  };
  assignMaterials(d, floor, skeleton);
  assignCover(d, floor, skeleton, rng);
  assignWalls(d, floor, skeleton, rng);
  scatterDecals(d, floor, rng);
  return d;
}

/** Stable summary of a decor (used by tests to compare two builds). */
export function decorSignature(d) {
  return JSON.stringify([[...d.mat].join(''), [...d.props], [...d.walls], [...d.doors], d.decals]);
}
