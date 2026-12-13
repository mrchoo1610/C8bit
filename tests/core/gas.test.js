import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';
import { Grid, tileCenter, worldToTile } from '../../src/core/grid.js';
import { createGame, update, setFloor } from '../../src/core/game-state.js';
import { createActor, createHostage } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createRng } from '../../src/core/rng.js';
import { createEnemyAi, updateEnemy } from '../../src/core/ai-enemy.js';
import { createMateAi } from '../../src/core/ai-team.js';
import { fireHitscan, isLineOfFireClear } from '../../src/core/combat.js';
import { findPath } from '../../src/core/pathfinding.js';
import { generateBuilding } from '../../src/core/map-gen.js';
import { isConnected } from '../../src/core/floor-utils.js';
import { throwFrag } from '../../src/core/frag.js';
import { blastGas, detonateCylinder, startLeak } from '../../src/core/gas.js';
import { TUNING } from '../../src/core/tuning.js';

const DT = 1 / 60;
const c = tileCenter;

/** 30x12 hall, cylinders (COVER) at the given tiles, player (4,5) facing +x, no other actors. */
function hall(cyl = [[10, 5]], seed = 1) {
  const s = createGame(seed);
  const g = new Grid(30, 12, TILE.FLOOR);
  for (let i = 0; i < 30; i++) { g.set(i, 0, TILE.WALL); g.set(i, 11, TILE.WALL); }
  for (let j = 0; j < 12; j++) { g.set(0, j, TILE.WALL); g.set(29, j, TILE.WALL); }
  for (const [x, y] of cyl) g.set(x, y, TILE.COVER);
  s.grid = g;
  s.floor = { rooms: [], extinguishers: [], gasCylinders: cyl.map(([tx, ty]) => ({ tx, ty, state: 'intact' })), kind: 'office' };
  s.hostages = [];
  s.noises = [];
  s.clouds = [];
  s.fires = [];
  s.grenades = [];
  s.player.x = c(4);
  s.player.y = c(5);
  s.player.angle = 0;
  s.actors = [s.player];
  s.events.length = 0;
  return s;
}
const addEnemy = (s, id, tx, ty, hp = 100) => {
  const e = createActor({ id, team: 'terror', role: 'enemy', x: c(tx), y: c(ty), angle: Math.PI, weapon: createWeapon('ak'), hp });
  e.ai = createEnemyAi(s, e, { ...createRng(9), chance: () => false });
  s.actors.push(e);
  return e;
};
const addMate = (s, id, tx, ty, hp = 100) => {
  const m = createActor({ id, team: 'swat', role: 'mate', x: c(tx), y: c(ty), angle: 0, weapon: createWeapon('carbine'), hp });
  m.ai = createMateAi(0);
  s.actors.push(m);
  return m;
};
/** The player fires along +x from (px,py) at row py (no spread) and one step runs. */
function shoot(s, px = 4, py = 5) {
  s.player.x = c(px);
  s.player.y = c(py);
  s.player.angle = 0;
  fireHitscan(s, s.player, 0, { next: () => 0.5 });
  update(s, DT, {});
}
const run = (s, sec) => { for (let i = 0; i < Math.round(sec / DT); i++) update(s, DT, {}); };
const count = (s, type) => s.events.filter((e) => e.type === type).length;

// ---------- generator ----------

test('pantry: exactly one per office floor, none in the lobby; cylinders and counters are COVER; floors stay connected', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const b = generateBuilding(seed);
    b.floors.forEach((f, i) => {
      if (i === 0) { assert.equal(f.gasCylinders, undefined); assert.equal(f.rooms.filter((r) => r.name === 'Pantry').length, 0); return; }
      const rooms = f.rooms.filter((r) => r.name === 'Pantry');
      assert.equal(rooms.length, 1, `seed ${seed} floor ${i}`);
      assert.equal(f.rooms[f.pantry.roomId], rooms[0]);
      const n = f.gasCylinders.length;
      assert.ok(n >= 1 && n <= 2, 'one or two cylinders');
      for (const cy of f.gasCylinders) {
        assert.equal(cy.state, 'intact');
        assert.equal(f.grid.get(cy.tx, cy.ty), TILE.COVER);
        assert.ok(cy.tx >= rooms[0].x && cy.tx < rooms[0].x + rooms[0].w && cy.ty >= rooms[0].y && cy.ty < rooms[0].y + rooms[0].h, 'inside the pantry');
      }
      assert.ok(f.pantry.counter.length >= 2);
      for (const t of f.pantry.counter) assert.equal(f.grid.get(t.x, t.y), TILE.COVER);
      assert.ok(isConnected(f.grid, f.start, f.exit, [...f.enemySpawns, ...f.hostageSpawns]));
      // a cylinder sits at the end of the counter run: next to a counter tile
      assert.ok(f.gasCylinders.some((cy) => f.pantry.counter.some((t) => Math.abs(t.x - cy.tx) + Math.abs(t.y - cy.ty) === 1)));
    });
  }
});

test('pantry: deterministic; spawns are never on counter / cylinder tiles', () => {
  const a = generateBuilding(11);
  const b = generateBuilding(11);
  assert.deepEqual(a.floors.map((f) => [f.pantry, f.gasCylinders]), b.floors.map((f) => [f.pantry, f.gasCylinders]));
  for (const f of a.floors.slice(1)) for (const sp of [...f.enemySpawns, ...f.hostageSpawns]) assert.equal(f.grid.get(sp.x, sp.y), TILE.FLOOR);
});

// ---------- leak -> boom ----------

test('a bullet on an intact cylinder leaks (event, noise 10 tiles), booms after 1.0 s; the tile becomes FLOOR', () => {
  const s = hall();
  shoot(s);
  assert.equal(count(s, 'gasLeak'), 1);
  const cy = s.floor.gasCylinders[0];
  assert.equal(cy.state, 'leaking');
  assert.ok(s.noises.some((n) => n.radius === TUNING.gasLeakNoiseTiles * TILE_SIZE));
  run(s, 0.9);
  assert.equal(count(s, 'gasBoom'), 0);
  assert.equal(s.grid.get(10, 5), TILE.COVER);
  run(s, 0.2);
  assert.equal(count(s, 'gasBoom'), 1);
  assert.equal(cy.state, 'boom');
  assert.equal(s.grid.get(10, 5), TILE.FLOOR);
  assert.ok(s.noises.some((n) => n.radius === TUNING.gasNoiseTiles * TILE_SIZE));
  shoot(s); // nothing left to hit; no second leak / boom
  assert.equal(count(s, 'gasLeak'), 1);
});

test('shooting a wall or another cover tile does not leak', () => {
  const s = hall([[10, 5]]);
  s.grid.set(10, 8, TILE.COVER);
  s.player.x = c(4);
  s.player.y = c(8);
  fireHitscan(s, s.player, 0, { next: () => 0.5 });
  update(s, DT, {});
  assert.equal(count(s, 'gasLeak'), 0);
});

test('a frag within 2.5 tiles detonates at once (no leak), credit to the thrower; a far one does nothing', () => {
  const s = hall();
  s.player.x = c(10);
  s.player.y = c(8);
  throwFrag(s, s.player, c(10), c(7)); // lands ~1 tile from the player... use a direct blast instead for the near case
  assert.equal(blastGas(s, c(20), c(5), 'player', 'swat'), 0);
  assert.equal(blastGas(s, c(12), c(5), 'player', 'swat'), 1);
  assert.equal(count(s, 'gasLeak'), 0);
  const boom = s.events.find((e) => e.type === 'gasBoom');
  assert.equal(boom.by, 'player');
  assert.equal(s.grid.get(10, 5), TILE.FLOOR);
});

test('a frag grenade landing near the cylinder sets it off at the frag blast', () => {
  const s = hall();
  s.player.x = c(7);
  s.player.y = c(5);
  s.player.angle = 0;
  throwFrag(s, s.player, c(9), c(5)); // lands in front of the cylinder
  run(s, 1.8);
  assert.equal(count(s, 'fragBlast'), 1);
  assert.equal(count(s, 'gasBoom'), 1);
  assert.equal(count(s, 'gasLeak'), 0);
});

// ---------- damage ----------

test('damage falls off as 150 (1 - d/4)^0.8, is zero at 4 tiles, and walls / cover shield', () => {
  const s = hall();
  const e1 = addEnemy(s, 'e1', 11, 5, 1000); // 1 tile
  const e2 = addEnemy(s, 'e2', 13, 5, 1000); // 3 tiles
  const e3 = addEnemy(s, 'e3', 15, 5, 1000); // 5 tiles: outside
  const e4 = addEnemy(s, 'e4', 10, 8, 1000); // 3 tiles south, then shielded by a cover tile
  s.grid.set(10, 7, TILE.COVER);
  s.player.x = c(4);
  s.player.y = c(9);
  const cy = s.floor.gasCylinders[0];
  detonateCylinder(s, cy, 'player', 'swat');
  const lost = (e) => 1000 - e.hp;
  const expect = (d) => Math.round(150 * (1 - d / 4) ** 0.8);
  assert.ok(Math.abs(lost(e1) - expect(1)) <= 1, `1 tile: ${lost(e1)} vs ${expect(1)}`);
  assert.ok(Math.abs(lost(e2) - expect(3)) <= 1, `3 tiles: ${lost(e2)}`);
  assert.equal(lost(e3), 0);
  assert.equal(lost(e4), 0, 'cover shields');
});

test('the cylinder own tile does not shield (blast reaches an actor right behind it)', () => {
  const s = hall();
  const e = addEnemy(s, 'e1', 9, 5, 1000);
  detonateCylinder(s, s.floor.gasCylinders[0], 'player', 'swat');
  assert.ok(e.hp < 1000);
});

test('kill credit goes to the shooter of the cylinder; friendly fire hurts mates and the shooter side', () => {
  const s = hall();
  const e = addEnemy(s, 'e1', 11, 5, 40);
  e.stunned = 100; // stays put (an awake enemy would run from the hiss)
  const m = addMate(s, 'mate0', 9, 6, 1000);
  m.stunned = 100;
  shoot(s);
  run(s, 1.2);
  const kill = s.events.find((ev) => ev.type === 'kill' && ev.target === 'e1');
  assert.ok(kill, 'enemy died');
  assert.equal(kill.by, 'player');
  assert.equal(s.stats.kills, 1);
  assert.ok(m.hp < 1000, 'friendly fire');
  assert.ok(s.events.some((ev) => ev.type === 'hit' && ev.target === 'mate0' && ev.gas));
});

test('hostages are hurt too', () => {
  const s = hall();
  s.hostages = [createHostage({ id: 'h0', x: c(11), y: c(5) })];
  detonateCylinder(s, s.floor.gasCylinders[0], 'player', 'swat');
  assert.equal(s.hostages[0].alive, false);
});

// ---------- doors, extinguishers, chain ----------

test('doors within 2 tiles are blown open, extinguishers within 2.5 tiles burst', () => {
  const s = hall();
  s.grid.set(11, 6, TILE.DOOR_CLOSED);
  s.grid.set(10, 9, TILE.DOOR_CLOSED); // 4 tiles away
  s.floor.extinguishers = [{ tx: 10, ty: 0, broken: false }, { tx: 20, ty: 0, broken: false }];
  s.grid.set(10, 3, TILE.WALL);
  detonateCylinder(s, s.floor.gasCylinders[0], 'player', 'swat');
  assert.equal(s.grid.get(11, 6), TILE.DOOR_OPEN);
  assert.equal(s.grid.get(10, 9), TILE.DOOR_CLOSED);
  assert.ok(s.events.some((e) => e.type === 'door' && e.blown));
  assert.equal(s.floor.extinguishers[0].broken, false, '5 tiles away');
  s.floor.extinguishers[0] = { tx: 10, ty: 3, broken: false }; // 2 tiles north of the cylinder
  s.floor.gasCylinders.push({ tx: 22, ty: 5, state: 'boom' });
  const s2 = hall();
  s2.grid.set(10, 3, TILE.WALL);
  s2.floor.extinguishers = [{ tx: 10, ty: 3, broken: false }];
  detonateCylinder(s2, s2.floor.gasCylinders[0], 'player', 'swat');
  assert.equal(s2.floor.extinguishers[0].broken, true);
  assert.equal(s2.clouds.length, 1);
});

test('chain reaction: a cylinder within 3 tiles goes off 0.15 s later; one 5 tiles away does not', () => {
  const s = hall([[10, 5], [13, 5], [20, 5]]);
  const [a, b, far] = s.floor.gasCylinders;
  detonateCylinder(s, a, 'player', 'swat');
  assert.equal(b.state, 'primed');
  assert.equal(far.state, 'intact');
  run(s, 0.1);
  assert.equal(b.state, 'primed');
  run(s, 0.08);
  assert.equal(b.state, 'boom');
  assert.equal(far.state, 'intact');
  assert.equal(s.grid.get(13, 5), TILE.FLOOR);
  assert.equal(s.events.filter((e) => e.type === 'gasBoom').length, 2);
  assert.equal(b.by, 'player');
});

// ---------- fire ----------

test('fire patch: 3-5 walkable tiles, 8 hp/s to anyone inside (friendly fire), gone after 6 s', () => {
  const s = hall();
  const m = addMate(s, 'mate0', 10, 5, 1000);
  detonateCylinder(s, s.floor.gasCylinders[0], 'player', 'swat');
  m.hp = 1000;
  assert.equal(s.fires.length, 1);
  const f = s.fires[0];
  assert.ok(f.tiles.length >= 3 && f.tiles.length <= 5, `${f.tiles.length} tiles`);
  for (const i of f.tiles) assert.ok(s.grid.isWalkable(i % 30, (i / 30) | 0));
  assert.ok(f.tiles.includes(10 + 5 * 30), 'the cylinder tile burns');
  assert.ok(s.grid.fireMask);
  m.ai.flee = null;
  m.x = c(10);
  m.y = c(5);
  const e = addEnemy(s, 'e1', 12, 8, 1000); // not in the fire: unhurt
  e.stunned = 100;
  for (let i = 0; i < 66; i++) { m.x = c(10); m.y = c(5); update(s, DT, {}); } // pinned inside for 1.1 s
  assert.equal(1000 - m.hp, 8, '8 hp per second, in 4 hp ticks');
  assert.equal(e.hp, 1000);
  run(s, 6);
  assert.equal(s.fires.length, 0);
  assert.equal(s.grid.fireMask, null);
});

test('a burning actor takes damage from the fire owner: kill credit', () => {
  const s = hall();
  const e = addEnemy(s, 'e1', 10, 5, 3);
  s.floor.gasCylinders[0].state = 'intact';
  detonateCylinder(s, s.floor.gasCylinders[0], 'player', 'swat'); // e dies in the blast
  assert.equal(e.alive, false);
  const s2 = hall();
  detonateCylinder(s2, s2.floor.gasCylinders[0], 'player', 'swat');
  const e2 = addEnemy(s2, 'e2', 10, 5, 3);
  e2.ai.flee = null;
  s2.stats.kills = 0;
  for (let i = 0; i < 40 && e2.alive; i++) { e2.x = c(10); e2.y = c(5); update(s2, DT, {}); }
  assert.equal(e2.alive, false);
  assert.equal(s2.stats.kills, 1);
  assert.ok(s2.events.some((ev) => ev.type === 'hit' && ev.fire));
});

test('burning tiles ignite a standing cylinder within 1 tile once the patch has burned a moment', () => {
  const s = hall([[10, 5], [20, 5]]);
  const [a, b] = s.floor.gasCylinders;
  detonateCylinder(s, a, 'player', 'swat');
  // hand-place a patch next to b
  s.fires.push({ x: c(19), y: c(5), tiles: [19 + 5 * 30], age: 0, life: 6, by: 'player', team: 'swat' });
  s.grid.fireMask = new Uint8Array(30 * 12);
  s.grid.fireMask[19 + 5 * 30] = 1;
  run(s, 0.1);
  assert.equal(b.state, 'intact', 'a fresh patch waits');
  run(s, 0.2);
  assert.equal(b.state, 'boom');
});

// ---------- AI ----------

test('pathfinding treats burning tiles as expensive: the path goes around a patch', () => {
  const g = new Grid(12, 7, TILE.FLOOR);
  g.fireMask = new Uint8Array(12 * 7);
  for (let y = 2; y <= 4; y++) g.fireMask[5 + y * 12] = 1;
  const p = findPath(g, 1, 3, 10, 3);
  assert.ok(p.every((t) => !g.fireMask[t.x + t.y * 12]), 'no step inside the fire');
  const plain = new Grid(12, 7, TILE.FLOOR);
  assert.ok(findPath(plain, 1, 3, 10, 3).some((t) => t.x === 5 && t.y === 3), 'without fire it goes straight');
});

test('an actor standing in a fire patch steps out of it', () => {
  const s = hall();
  const e = addEnemy(s, 'e1', 20, 5);
  detonateCylinder(s, s.floor.gasCylinders[0], 'player', 'swat');
  const start = s.fires[0].tiles[0];
  e.x = c(start % 30);
  e.y = c(((start / 30) | 0));
  const burning = (a) => s.grid.fireMask[worldToTile(a.x) + worldToTile(a.y) * 30] === 1;
  assert.ok(burning(e));
  for (let i = 0; i < 90 && burning(e); i++) updateEnemy(s, e, DT, s.rng);
  assert.ok(!burning(e), 'out of the fire');
});

test('an enemy within 4 tiles of a leaking cylinder flees; a far one and a stunned one stay', () => {
  const s = hall();
  const near = addEnemy(s, 'near', 12, 5);
  const far = addEnemy(s, 'far', 20, 5);
  const stunned = addEnemy(s, 'st', 12, 7);
  stunned.stunned = 2;
  const mate = addMate(s, 'mate0', 8, 5);
  const x0 = near.x;
  shoot(s);
  assert.ok(near.ai.flee, 'near enemy runs');
  assert.ok(!far.ai.flee);
  assert.ok(!stunned.ai.flee);
  assert.ok(mate.ai.flee, 'mates take cover too');
  for (let i = 0; i < 40; i++) update(s, DT, {});
  assert.ok(Math.hypot(near.x - c(10), near.y - c(5)) > Math.hypot(x0 - c(10), 0) - 1);
});

test('mates do not fire past a cylinder near a SWAT member; only SWAT shooters are restricted', () => {
  const s = hall();
  const m = addMate(s, 'mate0', 4, 6);
  const cone = (15 * Math.PI) / 180;
  const clear = (shooter, tx, ty) => isLineOfFireClear(s, shooter, c(tx), c(ty), cone);
  s.player.x = c(8);
  s.player.y = c(4); // within 4 tiles of the cylinder (10,5)
  assert.equal(clear(m, 14, 6), false, 'cylinder (10,5) sits inside the cone of the row-6 shot');
  assert.equal(clear(m, 14, 9), true, 'aiming away from it is fine');
  assert.equal(isLineOfFireClear(s, m, c(14), c(6), 0), true, 'no cone, no check (plain bullet line is free)');
  const foe = addMate(s, 'foe', 4, 6);
  foe.team = 'terror';
  assert.equal(clear(foe, 14, 6), true, 'enemies are not restricted');
  s.player.x = c(1);
  s.player.y = c(10);
  m.x = c(4);
  m.y = c(6); // nobody within 4 tiles of the cylinder (mate is 6.1 away)
  assert.equal(clear(m, 14, 6), true);
});

// ---------- misc ----------

test('startLeak is idempotent; a second bullet does not restart the fuse', () => {
  const s = hall();
  const cy = s.floor.gasCylinders[0];
  assert.equal(startLeak(s, cy, 'player', 'swat'), true);
  cy.fuse = 0.4;
  assert.equal(startLeak(s, cy, 'player', 'swat'), false);
  assert.equal(cy.fuse, 0.4);
});

test('floor change resets cylinders and fires', () => {
  const s = createGame(3);
  setFloor(s, 1);
  const f = s.floor;
  assert.ok(f.gasCylinders.length >= 1);
  const cy = f.gasCylinders[0];
  s.grid.set(cy.tx, cy.ty, TILE.FLOOR);
  cy.state = 'boom';
  s.fires.push({ x: 0, y: 0, tiles: [1], age: 0, life: 6 });
  setFloor(s, 1);
  assert.equal(cy.state, 'intact');
  assert.equal(s.grid.get(cy.tx, cy.ty), TILE.COVER);
  assert.equal(s.fires.length, 0);
  assert.equal(s.grid.fireMask, null);
});

test('deterministic: the same blast twice gives the same fire patch and events', () => {
  const sig = () => {
    const s = hall([[10, 5], [12, 5]]);
    addEnemy(s, 'e1', 14, 6);
    shoot(s);
    run(s, 2);
    return JSON.stringify([s.fires.map((f) => f.tiles), s.events.map((e) => [e.type, Math.round(e.x ?? 0), Math.round(e.y ?? 0)]), s.actors.map((a) => a.hp)]);
  };
  assert.equal(sig(), sig());
});
