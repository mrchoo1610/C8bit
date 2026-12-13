import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Grid, worldToTile, tileCenter } from '../../src/core/grid.js';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';

test('out of bounds behaves as wall', () => {
  const g = new Grid(4, 3, TILE.FLOOR);
  assert.equal(g.get(-1, 0), TILE.WALL);
  assert.equal(g.get(4, 0), TILE.WALL);
  assert.equal(g.isWalkable(0, 5), false);
  g.set(10, 10, TILE.FLOOR); // ignored, no throw
});

test('tile properties', () => {
  const g = new Grid(5, 1, TILE.FLOOR);
  g.set(1, 0, TILE.WALL);
  g.set(2, 0, TILE.DOOR_CLOSED);
  g.set(3, 0, TILE.DOOR_OPEN);
  g.set(4, 0, TILE.COVER);
  assert.equal(g.isWalkable(0, 0), true);
  assert.equal(g.blocksSight(1, 0), true);
  assert.equal(g.blocksSight(2, 0), true);
  assert.equal(g.blocksSight(3, 0), false);
  assert.equal(g.isWalkable(3, 0), true);
  assert.equal(g.isWalkable(4, 0), false);
  assert.equal(g.blocksSight(4, 0), false);
  assert.equal(g.blocksBullet(4, 0), true);
});

test('elevator blocks move, sight and bullets', () => {
  const g = new Grid(1, 1, TILE.ELEVATOR);
  assert.equal(g.isWalkable(0, 0), false);
  assert.equal(g.blocksSight(0, 0), true);
  assert.equal(g.blocksBullet(0, 0), true);
});

test('clone is independent', () => {
  const g = new Grid(2, 2, TILE.FLOOR);
  const c = g.clone();
  c.set(0, 0, TILE.WALL);
  assert.equal(g.get(0, 0), TILE.FLOOR);
});

test('coordinate helpers', () => {
  assert.equal(worldToTile(0), 0);
  assert.equal(worldToTile(TILE_SIZE - 0.01), 0);
  assert.equal(worldToTile(TILE_SIZE), 1);
  assert.equal(tileCenter(2), 2 * TILE_SIZE + TILE_SIZE / 2);
});
