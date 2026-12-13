// Kitchen gas cylinders (P14c): leak -> blast -> chain reaction -> fire patch. Pure, deterministic.
// Spec: docs/specs/03-combat.md "Kitchen gas cylinders (P14c)".
// - floor.gasCylinders = [{ tx, ty, state }] (state: 'intact' | 'leaking' | 'primed' | 'boom'); runtime fields fuse / timer / by / team
// - a bullet that ends on an intact cylinder starts a leak (fuse gasFuse); a frag blast within gasFragTiles or a burning
//   tile within gasFireTiles detonates it at once; a blast primes cylinders within gasChainTiles (gasChainDelay)
// - state.fires = [{ x, y, tiles, age, life, by, team }] + grid.fireMask (pathfinding cost, UI)
import { TILE, TILE_SIZE } from './constants.js';
import { alertAt, applyDamage } from './combat.js';
import { blastDamage, blowDoors, shrapnel } from './explosion.js';
import { blastBurst } from './extinguishers.js';
import { cylinderAt, standingCylinders } from './gas-query.js';
import { tileCenter, worldToTile } from './grid.js';
import { raycast } from './los.js';
import { createRng } from './rng.js';
import { startFlee } from './ai-team.js';
import { TUNING } from './tuning.js';

const SHRAPNEL_RAYS = 18;

export { cylinderAt, standingCylinders } from './gas-query.js';

/** Reset per-floor gas state (floor load / restart): cylinders intact again, no fires. */
export function resetGas(state) {
  for (const c of state.floor?.gasCylinders ?? []) {
    c.state = 'intact';
    delete c.fuse;
    delete c.timer;
    delete c.by;
    delete c.team;
  }
  state.fires = [];
  if (state.grid) state.grid.fireMask = null;
}

const centreOf = (c) => ({ x: tileCenter(c.tx), y: tileCenter(c.ty) });

/** Derived rng per cylinder (does not touch state.rng, so other streams do not shift). */
const gasRng = (state, c) =>
  createRng(((state.seed ?? 0) ^ Math.imul(c.tx + 1, 0x9e3779b1) ^ Math.imul(c.ty + 1, 0x85ebca6b) ^ Math.imul((state.floorIndex ?? 0) + 3, 0x27d4eb2f)) >>> 0);

// ---------- leak ----------

/** Does a blast at the cylinder reach (x,y)? Cylinder tile counts as open (it is destroyed first). */
function exposed(state, c, x, y) {
  const o = centreOf(c);
  const d = Math.hypot(x - o.x, y - o.y);
  const t = state.grid.get(c.tx, c.ty);
  state.grid.set(c.tx, c.ty, TILE.FLOOR);
  const hit = raycast(state.grid, o.x, o.y, Math.atan2(y - o.y, x - o.x), d, 'bullet').hit;
  state.grid.set(c.tx, c.ty, t);
  return !hit;
}

/** Enemies and mates close to a leaking cylinder run away (same evade as for a landed frag). */
function alarm(state, c) {
  const o = centreOf(c);
  const r = TUNING.gasFleeTiles * TILE_SIZE;
  for (const a of state.actors) {
    if (!a.alive || a.stunned > 0 || (a.role !== 'enemy' && a.role !== 'mate')) continue;
    if (Math.hypot(a.x - o.x, a.y - o.y) > r || !exposed(state, c, a.x, a.y)) continue;
    startFlee(state, a, o.x, o.y, TUNING.gasFuse + 0.8);
  }
}

/** Cylinder c starts hissing: leak event, noise, fuse. `by` = shooter id, `team` its team. */
export function startLeak(state, c, by = null, team = 'swat') {
  if (c.state !== 'intact') return false;
  const o = centreOf(c);
  c.state = 'leaking';
  c.fuse = TUNING.gasFuse;
  c.by = by;
  c.team = team;
  state.events.push({ type: 'gasLeak', tx: c.tx, ty: c.ty, x: o.x, y: o.y, by, team });
  alertAt(state, o.x, o.y, TUNING.gasLeakNoiseTiles * TILE_SIZE, team, by);
  alarm(state, c);
  return true;
}

// ---------- blast ----------

const burnable = (t) => t === TILE.FLOOR || t === TILE.DOOR_OPEN;

/** 3-5 walkable tiles around the cylinder (its own tile first), nearest first with a little jitter. */
function patchTiles(state, c, rng) {
  const { grid } = state;
  const seen = new Set([c.tx + c.ty * grid.w]);
  const out = [{ x: c.tx, y: c.ty, d: 0 }];
  for (let q = 0; q < out.length; q++) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = out[q].x + dx;
      const y = out[q].y + dy;
      const k = x + y * grid.w;
      const d = Math.hypot(x - c.tx, y - c.ty);
      if (seen.has(k) || !grid.inBounds(x, y) || !burnable(grid.get(x, y)) || d > TUNING.fireReach + 0.01) continue;
      seen.add(k);
      out.push({ x, y, d });
    }
  }
  const n = rng.int(TUNING.fireMin, TUNING.fireMax);
  const rest = out.slice(1).map((t) => ({ t, k: t.d + rng.next() * 1.5 })).sort((a, b) => a.k - b.k).slice(0, n - 1).map((e) => e.t);
  return [out[0], ...rest];
}

function rebuildFireMask(state) {
  const fires = state.fires;
  if (!fires?.length) { state.grid.fireMask = null; return; }
  const m = new Uint8Array(state.grid.w * state.grid.h);
  for (const f of fires) for (const i of f.tiles) m[i] = 1;
  state.grid.fireMask = m;
}

function spawnFire(state, c, by, team, rng) {
  const tiles = patchTiles(state, c, rng);
  const o = centreOf(c);
  (state.fires ??= []).push({ x: o.x, y: o.y, tiles: tiles.map((t) => t.x + t.y * state.grid.w), age: 0, life: TUNING.fireLife, by, team });
  rebuildFireMask(state);
  state.events.push({ type: 'gasFire', x: o.x, y: o.y, by, team, tiles: tiles.map((t) => [t.x, t.y]) });
}

/** Cylinder c explodes now (credit to `by` / `team`): damage, doors, shrapnel, noise, chain, extinguishers, fire. */
export function detonateCylinder(state, c, by = c.by ?? null, team = c.team ?? 'swat') {
  if (c.state === 'boom') return false;
  c.state = 'boom';
  const o = centreOf(c);
  state.grid.set(c.tx, c.ty, TILE.FLOOR); // the cylinder is gone (adjacent counter tiles stay)
  state.events.push({ type: 'gasBoom', tx: c.tx, ty: c.ty, x: o.x, y: o.y, by, team });
  const thrower = state.actors.find((a) => a.id === by);
  const src = { id: by, team, role: 'frag', x: o.x, y: o.y, thrower };
  const first = state.events.length;
  blastDamage(state, src, o.x, o.y, TUNING.gasRadiusTiles * TILE_SIZE, TUNING.gasDamage, TUNING.gasExponent);
  for (let i = first; i < state.events.length; i++) state.events[i].gas = true;
  blowDoors(state, o.x, o.y, TUNING.gasDoorTiles * TILE_SIZE, by);
  const rng = gasRng(state, c);
  shrapnel(state, o.x, o.y, (TUNING.gasRadiusTiles - 0.5) * TILE_SIZE, SHRAPNEL_RAYS, rng.int(TUNING.gasShrapnelMin, TUNING.gasShrapnelMax), rng);
  blastBurst(state, o.x, o.y, thrower ?? src, TUNING.gasExtTiles);
  alertAt(state, o.x, o.y, TUNING.gasNoiseTiles * TILE_SIZE, team, by);
  for (const other of standingCylinders(state)) { // chain reaction
    if (other === c || Math.hypot(tileCenter(other.tx) - o.x, tileCenter(other.ty) - o.y) > TUNING.gasChainTiles * TILE_SIZE + 0.01) continue;
    const t = other.state === 'leaking' ? Math.min(other.fuse, TUNING.gasChainDelay) : other.state === 'primed' ? Math.min(other.timer, TUNING.gasChainDelay) : TUNING.gasChainDelay;
    other.state = 'primed';
    other.timer = t;
    other.by = by;
    other.team = team;
  }
  spawnFire(state, c, by, team, rng);
  return true;
}

/** A frag blast at world (x,y): every cylinder within gasFragTiles detonates at once (credit to the thrower). */
export function blastGas(state, x, y, by, team) {
  const r = TUNING.gasFragTiles * TILE_SIZE;
  let n = 0;
  for (const c of standingCylinders(state)) {
    if (Math.hypot(tileCenter(c.tx) - x, tileCenter(c.ty) - y) > r) continue;
    if (detonateCylinder(state, c, by, team)) n++;
  }
  return n;
}

// ---------- per-step ----------

/** Bullet impacts (impact events with tx, ty) on an intact cylinder start a leak; each event is handled once. */
export function processGasImpacts(state) {
  for (const ev of state.events) {
    if (ev.type !== 'impact' || ev.gasDone || ev.tx === undefined) continue;
    ev.gasDone = true;
    const c = cylinderAt(state, ev.tx, ev.ty);
    if (!c || c.state !== 'intact') continue;
    const shooter = state.actors.find((a) => a.id === ev.by);
    startLeak(state, c, ev.by ?? null, shooter?.team ?? 'swat');
  }
}

function burnDamage(state, dt) {
  const fires = state.fires;
  const w = state.grid.w;
  const tick = TUNING.fireDps * TUNING.fireTick;
  const check = (c, isHostage) => {
    const i = worldToTile(c.x) + worldToTile(c.y) * w;
    const f = state.grid.fireMask?.[i] ? fires.find((q) => q.tiles.includes(i)) : null;
    if (!f) { c.burn = 0; return; }
    c.burn = (c.burn ?? 0) + TUNING.fireDps * dt;
    if (c.burn < tick) return;
    c.burn -= tick;
    const src = { id: f.by, team: f.team, role: 'fire', x: f.x, y: f.y };
    const first = state.events.length;
    applyDamage(state, src, { c, isHostage }, Math.round(tick), c.x, c.y);
    for (let k = first; k < state.events.length; k++) state.events[k].fire = true;
  };
  for (const a of [...state.actors]) if (a.alive) check(a, false);
  for (const h of state.hostages ?? []) if (h.alive) check(h, true);
}

function tickFires(state, dt) {
  const fires = state.fires;
  if (!fires?.length) return;
  for (const f of fires) f.age += dt;
  burnDamage(state, dt);
  const keep = fires.filter((f) => f.age < f.life);
  if (keep.length !== fires.length) { state.fires = keep; rebuildFireMask(state); }
  // a patch that has burned for a moment ignites a cylinder standing next to it
  const reach = TUNING.gasFireTiles * TILE_SIZE + 0.01;
  for (const c of standingCylinders(state)) {
    if (c.state !== 'intact' && c.state !== 'leaking') continue;
    const o = centreOf(c);
    const f = state.fires.find((q) => q.age >= TUNING.gasFireIgnoreAge
      && q.tiles.some((i) => Math.hypot(tileCenter(i % state.grid.w) - o.x, tileCenter((i / state.grid.w) | 0) - o.y) <= reach));
    if (f) detonateCylinder(state, c, f.by, f.team);
  }
}

/** Gas step: new leaks from this step's impacts, fuses, chain timers, fire patches. Call after the bullets are resolved. */
export function tickGas(state, dt) {
  processGasImpacts(state);
  const due = [];
  for (const c of state.floor?.gasCylinders ?? []) {
    if (c.state === 'leaking') { c.fuse -= dt; if (c.fuse <= 0) due.push(c); } else if (c.state === 'primed') { c.timer -= dt; if (c.timer <= 0) due.push(c); }
  }
  for (const c of due) detonateCylinder(state, c);
  tickFires(state, dt);
}
