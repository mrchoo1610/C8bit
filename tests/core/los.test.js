import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { hasLineOfSight, raycast } from '../../src/core/los.js';

function room() {
  return new Grid(12, 12, TILE.FLOOR);
}
const c = tileCenter;

test('clear line in an open room', () => {
  const g = room();
  assert.equal(hasLineOfSight(g, c(1), c(1), c(10), c(8), 'sight'), true);
  assert.equal(hasLineOfSight(g, c(1), c(1), c(10), c(8), 'bullet'), true);
});

test('wall blocks sight and bullets', () => {
  const g = room();
  g.set(5, 3, TILE.WALL);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'sight'), false);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'bullet'), false);
});

test('closed door blocks, open door does not', () => {
  const g = room();
  g.set(5, 3, TILE.DOOR_CLOSED);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'sight'), false);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'bullet'), false);
  g.set(5, 3, TILE.DOOR_OPEN);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'sight'), true);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'bullet'), true);
});

test('cover blocks bullets but not sight', () => {
  const g = room();
  g.set(5, 3, TILE.COVER);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'sight'), true);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'bullet'), false);
});

test('elevator blocks both', () => {
  const g = room();
  g.set(5, 3, TILE.ELEVATOR);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'sight'), false);
  assert.equal(hasLineOfSight(g, c(1), c(3), c(10), c(3), 'bullet'), false);
});

test('diagonal ray is blocked by a diagonal wall tile', () => {
  const g = room();
  g.set(4, 4, TILE.WALL);
  assert.equal(hasLineOfSight(g, c(1), c(1), c(8), c(8), 'sight'), false);
});

test('works in all directions (reversed ray, vertical, out of bounds)', () => {
  const g = room();
  g.set(5, 5, TILE.WALL);
  assert.equal(hasLineOfSight(g, c(10), c(5), c(1), c(5)), false);
  assert.equal(hasLineOfSight(g, c(5), c(1), c(5), c(10)), false);
  assert.equal(hasLineOfSight(g, c(5), c(10), c(5), c(1)), false);
  assert.equal(hasLineOfSight(g, c(1), c(1), c(1), c(10)), true);
  assert.equal(hasLineOfSight(g, c(1), c(1), c(30), c(1)), false); // outside the map = wall
});

test('raycast reports the first blocking tile and distance', () => {
  const g = room();
  g.set(6, 4, TILE.WALL);
  g.set(8, 4, TILE.WALL);
  const r = raycast(g, c(2), c(4), 0, 900, 'bullet');
  assert.equal(r.hit, true);
  assert.equal(r.tileX, 6);
  assert.equal(r.tileY, 4);
  assert.ok(Math.abs(r.x - 6 * 32) < 1e-6);
  assert.ok(Math.abs(r.dist - (6 * 32 - c(2))) < 1e-6);
});

test('raycast stops at maxDist when nothing blocks', () => {
  const g = room();
  const r = raycast(g, c(1), c(1), 0, 100, 'bullet');
  assert.equal(r.hit, false);
  assert.ok(Math.abs(r.x - (c(1) + 100)) < 1e-6);
  assert.equal(raycast(g, c(1), c(1), 0, 100, 'sight').dist, 100);
});

test('raycast does not see a wall beyond maxDist', () => {
  const g = room();
  g.set(9, 4, TILE.WALL);
  assert.equal(raycast(g, c(1), c(4), 0, 100, 'bullet').hit, false);
});

test('raycast starting inside a blocking tile hits at distance 0', () => {
  const g = room();
  g.set(3, 3, TILE.WALL);
  const r = raycast(g, c(3), c(3), 1, 500, 'bullet');
  assert.equal(r.hit, true);
  assert.equal(r.dist, 0);
});
