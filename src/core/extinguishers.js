// Wall-mounted fire extinguishers + the sight-blocking powder cloud (P14b). Pure, deterministic.
// Spec: docs/specs/03-combat.md "Fire extinguishers + powder cloud (P14b)".
// - placement at floor-generation time (floor.extinguishers = [{ tx, ty, broken }])
// - burst by a bullet from the room side (once) or by a frag blast within 2 tiles
// - state.clouds = [{ x, y, age, r, tiles }]; the union of their tiles is a bitmask on state.grid.cloudMask,
//   rebuilt only when a radius step changes. los.js ('sight' mode) and visibility.js read that mask.
import { TILE, TILE_SIZE } from './constants.js';
import { alertAt } from './combat.js';
import { createRng } from './rng.js';
import { TUNING } from './tuning.js';

const isTall = (t) => t === TILE.WALL || t === TILE.DOOR_CLOSED || t === TILE.ELEVATOR;
const isDoor = (t) => t === TILE.DOOR_CLOSED || t === TILE.DOOR_OPEN;
const FACE_SLACK = 2; // px: a bullet ending this close to the south face of the wall tile came from the room

// ---------- placement ----------

/**
 * Wall tiles that get an extinguisher: south neighbour is floor (visible face), not beside a door, flat wall run
 * (tall neighbours left/right), spaced extMinGap apart. kind = 'office' | 'lobby'. Returns [{ tx, ty, broken: false }].
 */
export function placeExtinguishers(grid, kind, seed) {
  const want = kind === 'office' ? TUNING.extPerOffice : kind === 'lobby' ? TUNING.extPerLobby : 0;
  if (!want) return [];
  const cand = [];
  for (let y = 1; y < grid.h - 1; y++) {
    for (let x = 1; x < grid.w - 1; x++) {
      if (grid.get(x, y) !== TILE.WALL || grid.get(x, y + 1) !== TILE.FLOOR) continue;
      if (isDoor(grid.get(x - 1, y)) || isDoor(grid.get(x + 1, y))) continue;
      if (!isTall(grid.get(x - 1, y)) || !isTall(grid.get(x + 1, y))) continue;
      cand.push({ tx: x, ty: y });
    }
  }
  const rng = createRng((seed ^ 0x51f0e1) >>> 0);
  for (let i = cand.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [cand[i], cand[j]] = [cand[j], cand[i]];
  }
  const out = [];
  for (const c of cand) {
    if (out.length >= want) break;
    if (out.every((o) => Math.abs(o.tx - c.tx) + Math.abs(o.ty - c.ty) >= TUNING.extMinGap)) out.push({ tx: c.tx, ty: c.ty, broken: false });
  }
  return out;
}

/** Extinguisher at wall tile (tx,ty) of the current floor, or null. */
export const extinguisherAt = (state, tx, ty) => (state.floor?.extinguishers ?? []).find((e) => e.tx === tx && e.ty === ty) ?? null;

/** Reset per-floor extinguisher + cloud state (floor load / restart). */
export function resetExtinguishers(state) {
  for (const e of state.floor?.extinguishers ?? []) e.broken = false;
  state.clouds = [];
  if (state.grid) state.grid.cloudMask = null;
}

// ---------- cloud timeline ----------

export const cloudLife = () => TUNING.cloudGrow + TUNING.cloudHold + TUNING.cloudThin;

/** Cloud radius in tiles at `age` seconds: R0 -> R1 over cloudGrow, held, then R1 -> 0 over cloudThin; 0 after. */
export function cloudRadius(age) {
  const { cloudR0: r0, cloudR1: r1, cloudGrow: g, cloudHold: h, cloudThin: t } = TUNING;
  if (age < g) return r0 + (r1 - r0) * (age / g);
  if (age < g + h) return r1;
  if (age < g + h + t) return r1 * (1 - (age - g - h) / t);
  return 0;
}

/** Walkable tiles within `r` tiles (centre to centre) of (cx,cy), reached without crossing walls / closed doors. */
export function cloudTiles(grid, cx, cy, r) {
  if (r <= 0) return [];
  const lim = (r + 0.45) ** 2;
  const out = [];
  const seen = new Set([cx + cy * grid.w]);
  const queue = [[cx, cy]];
  for (let q = 0; q < queue.length; q++) {
    const [x, y] = queue[q];
    out.push(x + y * grid.w);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const k = nx + ny * grid.w;
      if (seen.has(k) || !grid.inBounds(nx, ny) || !grid.isWalkable(nx, ny)) continue;
      if ((nx - cx) ** 2 + (ny - cy) ** 2 > lim) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return out;
}

function rebuildMask(state) {
  const clouds = state.clouds;
  if (!clouds.length) { state.grid.cloudMask = null; return; }
  const m = new Uint8Array(state.grid.w * state.grid.h);
  for (const c of clouds) for (const i of c.tiles) m[i] = 1;
  state.grid.cloudMask = m;
}

/** True when (tx,ty) is covered by powder (blocks sight through it). */
export function isCloudTile(state, tx, ty) {
  const m = state.grid.cloudMask;
  return !!m && state.grid.inBounds(tx, ty) && m[tx + ty * state.grid.w] === 1;
}

/** Clouds as render data: [{ x, y, age, radius, tiles: [index...] }] (read-only for the UI). */
export const cloudsOf = (state) => state.clouds ?? [];

/** Start a cloud centred on tile (x,y). */
export function spawnCloud(state, x, y) {
  const c = { x, y, age: 0, r: Math.round(cloudRadius(0)), tiles: [] };
  c.tiles = cloudTiles(state.grid, x, y, c.r);
  (state.clouds ??= []).push(c);
  rebuildMask(state);
  return c;
}

/** Age the clouds; rebuild their tiles / the mask only when a radius step changed or a cloud expired. */
export function tickClouds(state, dt) {
  const clouds = state.clouds;
  if (!clouds?.length) return;
  let dirty = false;
  for (const c of clouds) {
    c.age += dt;
    const r = c.age >= cloudLife() ? 0 : Math.round(cloudRadius(c.age));
    if (r === c.r) continue;
    c.r = r;
    c.tiles = cloudTiles(state.grid, c.x, c.y, r);
    dirty = true;
  }
  const keep = clouds.filter((c) => c.age < cloudLife());
  if (keep.length !== clouds.length) { state.clouds = keep; dirty = true; }
  if (dirty) rebuildMask(state);
}

// ---------- burst ----------

/** Burst extinguisher e: broken, event, noise and a cloud in front of it. No damage. */
function burst(state, e, by) {
  if (e.broken) return false;
  e.broken = true;
  const x = (e.tx + 0.5) * TILE_SIZE;
  const y = (e.ty + 1) * TILE_SIZE;
  state.events.push({ type: 'extinguisher', tx: e.tx, ty: e.ty, x, y, by: by?.id ?? null });
  alertAt(state, x, y + TILE_SIZE / 2, TUNING.extNoiseTiles * TILE_SIZE, by?.team ?? 'swat', by?.id ?? null);
  spawnCloud(state, e.tx, e.ty + 1);
  return true;
}

/** A bullet ended on wall tile (tx,ty) at world (x,y), fired by `shooter`: bursts an intact extinguisher from the room side. */
export function bulletHitWall(state, shooter, tx, ty, x, y) {
  const e = extinguisherAt(state, tx, ty);
  if (!e || e.broken) return false;
  if (y < (ty + 1) * TILE_SIZE - FACE_SLACK) return false; // entered through a side face
  if ((shooter?.y ?? Infinity) < (ty + 1) * TILE_SIZE) return false; // fired from behind the wall
  return burst(state, e, shooter);
}

/** Blast at world (x,y) (frag, gas cylinder): bursts every extinguisher within `tiles` (default extFragTiles). */
export function blastBurst(state, x, y, by, tiles = TUNING.extFragTiles) {
  let n = 0;
  const r = tiles * TILE_SIZE;
  for (const e of state.floor?.extinguishers ?? []) {
    if (e.broken) continue;
    if (Math.hypot((e.tx + 0.5) * TILE_SIZE - x, (e.ty + 0.5) * TILE_SIZE - y) > r) continue;
    if (burst(state, e, by)) n++;
  }
  return n;
}

/** Process this step's bullet impacts (impact events carry tx, ty, sx, sy, by); each is handled once. */
export function processImpacts(state) {
  for (const ev of state.events) {
    if (ev.type !== 'impact' || ev.ext || ev.tx === undefined) continue;
    ev.ext = true;
    const shooter = state.actors.find((a) => a.id === ev.by) ?? { x: ev.sx, y: ev.sy, id: ev.by, team: 'swat' };
    bulletHitWall(state, shooter, ev.tx, ev.ty, ev.x, ev.y);
  }
}
