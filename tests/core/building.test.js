import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../../src/core/rng.js';
import { MAP_H, MAP_W, TILE } from '../../src/core/constants.js';
import { createFloorGrid, createSkeleton, stampSkeleton } from '../../src/core/building.js';
import { Grid } from '../../src/core/grid.js';

const skeletons = Array.from({ length: 20 }, (_, i) => createSkeleton(createRng(500 + i * 31)));
const inCore = (c, x, y) => x >= c.x && y >= c.y && x < c.x + c.w && y < c.y + c.h;

test('core centered, lease depth >= 10', () => {
  for (const sk of skeletons) {
    const c = sk.core;
    assert.ok(Math.abs(c.x - (MAP_W - c.x - c.w)) <= 1);
    assert.ok(Math.abs(c.y - (MAP_H - c.y - c.h)) <= 1);
    assert.ok(c.x - 1 >= 10 && MAP_W - 2 - (c.x + c.w - 1) >= 10);
    assert.ok(c.y - 1 >= 10 && MAP_H - 2 - (c.y + c.h - 1) >= 10);
  }
});

test('two stairwells with doors on west/east faces', () => {
  for (const sk of skeletons) {
    const g = createFloorGrid(sk);
    const c = sk.core;
    assert.equal(sk.stairADoor.x, c.x);
    assert.equal(sk.stairBDoor.x, c.x + c.w - 1);
    assert.equal(g.get(sk.stairADoor.x, sk.stairADoor.y), TILE.DOOR_CLOSED);
    assert.equal(g.get(sk.stairBDoor.x, sk.stairBDoor.y), TILE.DOOR_CLOSED);
    assert.ok(g.isWalkable(sk.stairA.x, sk.stairA.y) && g.isWalkable(sk.stairB.x, sk.stairB.y));
  }
});

test('elevator passage open north-south, cars are ELEVATOR', () => {
  for (const sk of skeletons) {
    const g = createFloorGrid(sk);
    const l = sk.elevatorLobby;
    for (let x = l.x; x < l.x + l.w; x++) {
      for (let y = l.y; y < l.y + l.h; y++) assert.equal(g.get(x, y), TILE.FLOOR);
    }
    assert.equal(sk.elevators.length, 4);
    for (const e of sk.elevators) assert.equal(g.get(e.x, e.y), TILE.ELEVATOR);
  }
});

test('columns not inside core or border', () => {
  for (const sk of skeletons) {
    assert.ok(sk.columns.length > 0);
    for (const { x, y } of sk.columns) {
      assert.ok(!inCore(sk.core, x, y));
      assert.ok(x > 0 && y > 0 && x < MAP_W - 1 && y < MAP_H - 1);
    }
  }
});

test('stampSkeleton is deterministic', () => {
  const sk = skeletons[0];
  const a = new Grid(MAP_W, MAP_H, TILE.FLOOR);
  const b = new Grid(MAP_W, MAP_H, TILE.FLOOR);
  stampSkeleton(a, sk);
  stampSkeleton(b, sk);
  assert.deepEqual(a.cells, b.cells);
});
