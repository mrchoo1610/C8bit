import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';
import { Grid, tileCenter, worldToTile } from '../../src/core/grid.js';
import { createGame, update, setFloor, isTileVisible, isActorVisible, moveActor, PLAYER_SPEED, PLAYER_WALK_SPEED } from '../../src/core/game-state.js';

const DT = 1 / 60;

/** Game with an empty 10x10 arena (walls on the border), player at tile (5,5) facing +x. */
function arena() {
  const s = createGame(1);
  const g = new Grid(10, 10, TILE.FLOOR);
  for (let i = 0; i < 10; i++) {
    g.set(i, 0, TILE.WALL);
    g.set(i, 9, TILE.WALL);
    g.set(0, i, TILE.WALL);
    g.set(9, i, TILE.WALL);
  }
  s.grid = g;
  s.player.x = tileCenter(5);
  s.player.y = tileCenter(5);
  s.player.angle = 0;
  return s;
}

const run = (s, input, steps) => {
  for (let i = 0; i < steps; i++) update(s, DT, input);
};
const aimRight = (s) => ({ aimX: s.player.x + 100, aimY: s.player.y });

test('createGame: initial state', () => {
  const s = createGame(42);
  const st = s.floor.start;
  assert.equal(s.phase, 'playing');
  assert.equal(s.floorIndex, 0);
  assert.equal(worldToTile(s.player.x), st.x);
  assert.equal(worldToTile(s.player.y), st.y);
  assert.ok(s.actors.includes(s.player));
  assert.deepEqual(s.events, []);
  assert.notEqual(s.grid, s.floor.grid); // cloned
});

test('createGame is deterministic for a seed', () => {
  const a = createGame(7);
  const b = createGame(7);
  assert.deepEqual(a.grid.cells, b.grid.cells);
  assert.equal(a.player.x, b.player.x);
  assert.equal(a.player.y, b.player.y);
});

test('moves freely and aims at the mouse', () => {
  const s = arena();
  run(s, { moveX: 1, moveY: 0 }, 10);
  update(s, DT, { aimX: s.player.x, aimY: s.player.y + 50 });
  assert.ok(s.player.x > tileCenter(5));
  assert.ok(Math.abs(s.player.angle - Math.PI / 2) < 1e-6);
});

for (const [name, tile] of [['WALL', TILE.WALL], ['COVER', TILE.COVER], ['DOOR_CLOSED', TILE.DOOR_CLOSED], ['ELEVATOR', TILE.ELEVATOR]]) {
  test(`blocked by ${name}`, () => {
    const s = arena();
    s.grid.set(7, 5, tile);
    run(s, { moveX: 1, moveY: 0 }, 120);
    assert.ok(s.player.x + s.player.radius <= 7 * TILE_SIZE + 1e-6, `x=${s.player.x}`);
    assert.ok(s.player.x > 6 * TILE_SIZE); // got close
  });
}

test('walks through an open door', () => {
  const s = arena();
  s.grid.set(7, 5, TILE.DOOR_OPEN);
  s.grid.set(8, 5, TILE.DOOR_OPEN);
  run(s, { moveX: 1, moveY: 0 }, 60);
  assert.ok(s.player.x > 8 * TILE_SIZE);
});

test('slides along a wall keeping the free axis', () => {
  const s = arena();
  s.grid.set(7, 4, TILE.WALL);
  s.grid.set(7, 5, TILE.WALL);
  s.grid.set(7, 6, TILE.WALL);
  const y0 = s.player.y;
  run(s, { moveX: 1, moveY: 1 }, 20);
  assert.ok(s.player.y > y0 + 30, 'kept moving along y');
  assert.ok(s.player.x + s.player.radius <= 7 * TILE_SIZE + 1e-6);
});

test('diagonal speed is normalized', () => {
  const s = arena();
  const x0 = s.player.x;
  const y0 = s.player.y;
  run(s, { moveX: 1, moveY: 1 }, 30);
  const dist = Math.hypot(s.player.x - x0, s.player.y - y0);
  assert.ok(Math.abs(dist - PLAYER_SPEED * 0.5) < 0.5, `dist=${dist}`);
});

test('walk is slower than run', () => {
  const a = arena();
  const b = arena();
  run(a, { moveX: 1 }, 20);
  run(b, { moveX: 1, walk: true }, 20);
  const da = a.player.x - tileCenter(5);
  const db = b.player.x - tileCenter(5);
  assert.ok(Math.abs(da - PLAYER_SPEED / 3) < 0.5);
  assert.ok(Math.abs(db - PLAYER_WALK_SPEED / 3) < 0.5);
  assert.ok(db < da);
});

test('huge dt does not tunnel through a 1-tile wall', () => {
  const s = arena();
  s.grid.set(6, 5, TILE.WALL);
  update(s, 2, { moveX: 1 }); // 320 px in one step
  assert.ok(s.player.x + s.player.radius <= 6 * TILE_SIZE + 1e-6, `x=${s.player.x}`);
  const a = { x: tileCenter(5), y: tileCenter(5), radius: 10 };
  moveActor(s.grid, a, 500, 0);
  assert.ok(a.x < 6 * TILE_SIZE);
});

test('interact toggles a nearby door both ways and emits events', () => {
  const s = arena();
  s.grid.set(6, 5, TILE.DOOR_CLOSED);
  update(s, DT, { ...aimRight(s), interact: true });
  assert.equal(s.grid.get(6, 5), TILE.DOOR_OPEN);
  assert.equal(s.events.length, 1);
  assert.deepEqual(s.events[0], { type: 'door', x: tileCenter(6), y: tileCenter(5), open: true });
  s.player.x = 170; // step back (clear of the door tile, still in reach)
  update(s, DT, { ...aimRight(s), interact: true });
  assert.equal(s.grid.get(6, 5), TILE.DOOR_CLOSED);
  assert.equal(s.events[1].open, false);
});

test('interact ignores doors that are too far', () => {
  const s = arena();
  s.grid.set(9, 5, TILE.DOOR_CLOSED);
  s.grid.set(1, 5, TILE.DOOR_CLOSED);
  update(s, DT, { ...aimRight(s), interact: true });
  assert.equal(s.grid.get(9, 5), TILE.DOOR_CLOSED);
  assert.equal(s.events.length, 0);
});

test('interact prefers the door in front', () => {
  const s = arena();
  s.grid.set(4, 5, TILE.DOOR_CLOSED); // behind, slightly nearer
  s.grid.set(6, 5, TILE.DOOR_CLOSED); // in front
  s.player.x = tileCenter(5) - 3;
  update(s, DT, { aimX: s.player.x + 100, aimY: s.player.y, interact: true });
  assert.equal(s.grid.get(6, 5), TILE.DOOR_OPEN);
  assert.equal(s.grid.get(4, 5), TILE.DOOR_CLOSED);
});

test('door does not close while the player overlaps it', () => {
  const s = arena();
  s.grid.set(6, 5, TILE.DOOR_OPEN);
  s.player.x = tileCenter(6); // standing in the doorway
  update(s, DT, { aimX: s.player.x + 100, aimY: s.player.y, interact: true });
  assert.equal(s.grid.get(6, 5), TILE.DOOR_OPEN);
  assert.equal(s.events.length, 0);
});

test('door does not close while another actor overlaps it', () => {
  const s = arena();
  s.grid.set(6, 5, TILE.DOOR_OPEN);
  s.actors.push({ id: 'e1', x: tileCenter(6), y: tileCenter(5), radius: 10, alive: true });
  update(s, DT, { ...aimRight(s), interact: true });
  assert.equal(s.grid.get(6, 5), TILE.DOOR_OPEN);
});

test('setFloor moves the player to that floor start', () => {
  const s = createGame(3);
  setFloor(s, 2);
  const st = s.building.floors[2].start;
  assert.equal(s.floorIndex, 2);
  assert.equal(worldToTile(s.player.x), st.x);
  assert.equal(worldToTile(s.player.y), st.y);
  assert.equal(s.floor, s.building.floors[2]);
});

// ---------- P4: weapons, shooting, spawns ----------

import { enemiesRemaining, isFloorCleared } from '../../src/core/game-state.js';
import { createActor } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';

test('createGame spawns enemies and hostages as real actors', () => {
  const s = createGame(11);
  const f = s.floor;
  const enemies = s.actors.filter((a) => a.role === 'enemy');
  assert.equal(enemies.length, f.enemySpawns.length);
  assert.ok(enemies.length > 0);
  assert.ok(enemies.every((e) => e.team === 'terror' && e.alive && e.weapon.type === 'ak'));
  assert.equal(s.hostages.length, f.hostageSpawns.length);
  assert.equal(enemiesRemaining(s), enemies.length);
  assert.equal(s.player.weapons.length, 2);
  assert.equal(s.player.weapon.type, 'carbine');
});

test('setFloor respawns enemies and hostages for that floor', () => {
  const s = createGame(11);
  s.actors.find((a) => a.role === 'enemy').alive = false;
  setFloor(s, 1);
  const f = s.building.floors[1];
  assert.equal(s.actors.filter((a) => a.role === 'enemy').length, f.enemySpawns.length);
  assert.ok(s.actors.every((a) => a.alive));
  assert.equal(s.hostages.length, f.hostageSpawns.length);
  assert.equal(s.actors[0], s.player);
  assert.equal(s.floor.barricades.length, 3);
});

test('firing emits a shot event, lowers the mag and adds a tracer', () => {
  const s = arena();
  update(s, DT, { ...aimRight(s), fire: true });
  assert.ok(s.events.some((e) => e.type === 'shot'));
  assert.equal(s.player.weapon.mag, 29);
  assert.equal(s.stats.shots, 1);
  assert.equal(s.tracers.length, 1);
  run(s, {}, 10); // tracer expires
  assert.equal(s.tracers.length, 0);
});

test('holding fire: carbine is automatic, pistol is semi-auto', () => {
  const s = arena();
  run(s, { ...aimRight(s), fire: true }, 30);
  assert.ok(s.stats.shots >= 4, `shots=${s.stats.shots}`);
  const p = arena();
  update(p, DT, { swap: true });
  assert.equal(p.player.weapon.type, 'pistol');
  run(p, {}, 20); // swap delay
  run(p, { ...aimRight(p), fire: true }, 60);
  assert.equal(p.player.weapon.mag, 14); // held trigger: one shot only
  run(p, { ...aimRight(p), fire: false }, 1);
  run(p, { ...aimRight(p), fire: true }, 1);
  assert.equal(p.player.weapon.mag, 13); // new click: another shot
});

test('weapon select, swap and reload keys', () => {
  const s = arena();
  update(s, DT, { weaponSelect: 1 });
  assert.equal(s.player.weapon.type, 'pistol');
  update(s, DT, { swap: true });
  assert.equal(s.player.weapon.type, 'carbine');
  s.player.weapon.mag = 10;
  update(s, DT, { reload: true });
  assert.ok(s.player.weapon.reloadTimer > 0);
  assert.ok(s.events.some((e) => e.type === 'reload'));
  run(s, {}, 150);
  assert.equal(s.player.weapon.mag, 30);
});

test('killing an enemy marks it dead and clears the floor', () => {
  const s = arena();
  s.actors = [s.player];
  const e = createActor({ id: 'x', team: 'terror', role: 'enemy', x: tileCenter(7), y: tileCenter(5), weapon: createWeapon('ak') });
  e.stunned = 100; // passive target: this test is about player fire
  s.actors.push(e);
  assert.equal(isFloorCleared(s), false);
  s.player.weapon.cooldown = 0;
  for (let i = 0; i < 120 && e.alive; i++) update(s, DT, { ...aimRight(s), fire: true });
  assert.equal(e.alive, false);
  assert.ok(s.actors.includes(e)); // corpse stays
  assert.equal(isFloorCleared(s), true);
  assert.ok(s.stats.kills >= 1);
});

test('visibility: player tile visible, explored grows, both reset on setFloor', () => {
  const s = createGame(7);
  const px = worldToTile(s.player.x);
  const py = worldToTile(s.player.y);
  assert.ok(isTileVisible(s, px, py));
  assert.ok(isActorVisible(s, s.player));
  s.explored.fill(1);
  setFloor(s, 1);
  const total = s.explored.length;
  const seen = s.explored.reduce((n, v) => n + v, 0);
  assert.ok(seen > 0 && seen < total / 2);
  assert.ok(isTileVisible(s, worldToTile(s.player.x), worldToTile(s.player.y)));
});

test('isActorVisible: enemy on a dark tile is hidden', () => {
  const s = createGame(3);
  const enemy = s.actors.find((a) => a.role === 'enemy');
  s.visible.fill(0);
  assert.equal(isActorVisible(s, enemy), false);
  s.visible[worldToTile(enemy.y) * s.grid.w + worldToTile(enemy.x)] = 200;
  assert.equal(isActorVisible(s, enemy), true);
});

// ---------- P7: enemies, noise, death ----------

function withEnemy(s, tx, ty) {
  const e = createActor({ id: 'e', team: 'terror', role: 'enemy', x: tileCenter(tx), y: tileCenter(ty), weapon: createWeapon('ak') });
  s.actors = [s.player, e];
  s.hostages = [];
  return e;
}

test('enemy fire damages the player', () => {
  const s = arena();
  withEnemy(s, 3, 5);
  run(s, {}, 5 * 60);
  assert.ok(s.player.hp < 100, `hp=${s.player.hp}`);
  assert.ok(s.events.some((e) => e.type === 'hit' && e.target === 'player'));
});

test('player death: phase gameOver, playerDead event, message, updates stop', () => {
  const s = arena();
  withEnemy(s, 3, 5);
  s.player.hp = 1;
  run(s, {}, 10 * 60);
  assert.equal(s.player.alive, false);
  assert.equal(s.phase, 'gameOver');
  assert.equal(s.events.filter((e) => e.type === 'playerDead').length, 1);
  assert.ok(s.messages.some((m) => m.text.includes('HY SINH')));
  const t = s.stats.timeSec;
  run(s, {}, 10);
  assert.equal(s.stats.timeSec, t);
});

test('running makes footstep noise that alerts enemies within 3 tiles; walking is silent', () => {
  const mk = () => {
    const s = arena();
    for (let y = 1; y < 9; y++) s.grid.set(7, y, TILE.WALL); // wall between: noise goes through, sight does not
    const e = withEnemy(s, 8, 5);
    e.angle = 0;
    return { s, e };
  };
  const a = mk();
  run(a.s, { moveX: 1, moveY: 0, aimX: a.s.player.x + 100, aimY: a.s.player.y }, 30);
  assert.equal(a.e.ai.alerted, true);
  const b = mk();
  run(b.s, { moveX: 1, moveY: 0, walk: true, aimX: b.s.player.x + 100, aimY: b.s.player.y }, 30);
  assert.equal(b.e.ai.alerted, false);
});

test('player gunshot alerts enemies through walls; opening a door makes noise within 5 tiles', () => {
  const s = arena();
  for (let y = 1; y < 9; y++) s.grid.set(7, y, TILE.WALL);
  const e = withEnemy(s, 8, 8);
  update(s, DT, { ...aimRight(s), fire: true });
  update(s, DT, {});
  assert.equal(e.ai.alerted, true);
  const d = arena();
  const e2 = withEnemy(d, 8, 2);
  d.grid.set(6, 5, TILE.DOOR_CLOSED);
  update(d, DT, { interact: true });
  update(d, DT, {});
  assert.equal(d.grid.get(6, 5), TILE.DOOR_OPEN);
  assert.equal(e2.ai.alerted, true);
});

test('soft separation pushes overlapping actors apart but never into walls', () => {
  const s = arena();
  const e = withEnemy(s, 5, 5);
  e.stunned = 100;
  e.x = s.player.x + 4;
  e.y = s.player.y;
  run(s, {}, 30);
  assert.ok(Math.hypot(e.x - s.player.x, e.y - s.player.y) > 15);
  const n = arena();
  const e2 = withEnemy(n, 1, 5);
  e2.stunned = 100;
  n.player.x = e2.x + 5; // enemy squeezed against the west wall
  n.player.y = e2.y;
  run(n, {}, 60);
  assert.ok(e2.x - e2.radius >= 32 - 1e-6);
});
