import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { computeVisible, updateExplored, PLAYER_VIEW, MATE_VIEW } from '../../src/core/visibility.js';

const N = 40;
function open() {
  return new Grid(N, N, TILE.FLOOR);
}
const viewer = (tx, ty, angle = 0, kind = PLAYER_VIEW) => ({ x: tileCenter(tx), y: tileCenter(ty), angle, ...kind });
const calc = (grid, viewers) => computeVisible(grid, viewers, new Uint8Array(grid.w * grid.h));
const at = (v, g, x, y) => v[y * g.w + x];

test('viewer tile is visible at full brightness', () => {
  const g = open();
  const v = calc(g, [viewer(10, 10)]);
  assert.equal(at(v, g, 10, 10), 255);
});

test('360 radius: lit within 7 tiles behind the aim, dark beyond', () => {
  const g = open();
  const v = calc(g, [viewer(20, 20, 0)]);
  assert.ok(at(v, g, 14, 20) > 0); // 6 tiles behind
  assert.equal(at(v, g, 11, 20), 0); // 9 tiles behind
  assert.ok(at(v, g, 20, 14) > 0);
});

test('cone reaches further than radius only in the facing direction', () => {
  const g = open();
  const v = calc(g, [viewer(10, 20, 0)]);
  assert.ok(at(v, g, 10 + 12, 20) > 0); // ahead, beyond radius 7
  assert.equal(at(v, g, 10 - 9, 20), 0); // behind
  assert.equal(at(v, g, 10, 20 + 12), 0); // sideways
  assert.equal(at(v, g, 10 + 15, 20), 0); // beyond cone radius 14
});

test('brightness falls off with distance', () => {
  const g = open();
  const v = calc(g, [viewer(20, 20, Math.PI)]);
  assert.ok(at(v, g, 21, 20) > at(v, g, 25, 20));
  assert.ok(at(v, g, 25, 20) > at(v, g, 26 + 0, 20) - 1);
});

test('tile behind a wall is not visible; the wall itself is', () => {
  const g = open();
  g.set(14, 20, TILE.WALL);
  const v = calc(g, [viewer(10, 20)]);
  assert.ok(at(v, g, 14, 20) > 0);
  assert.equal(at(v, g, 16, 20), 0);
});

test('closed door blocks, open door does not', () => {
  const g = open();
  g.set(14, 20, TILE.DOOR_CLOSED);
  assert.equal(at(calc(g, [viewer(10, 20)]), g, 16, 20), 0);
  g.set(14, 20, TILE.DOOR_OPEN);
  assert.ok(at(calc(g, [viewer(10, 20)]), g, 16, 20) > 0);
});

test('cover does not block sight', () => {
  const g = open();
  g.set(14, 20, TILE.COVER);
  assert.ok(at(calc(g, [viewer(10, 20)]), g, 16, 20) > 0);
});

test('walls adjacent to visible floor become visible', () => {
  const g = open();
  for (let x = 0; x < N; x++) g.set(x, 21, TILE.WALL);
  const v = calc(g, [viewer(10, 20)]);
  assert.ok(at(v, g, 10, 21) > 0);
  assert.equal(at(v, g, 10, 22), 0);
});

test('multiple viewers merge; mate profile is smaller than the player profile', () => {
  const g = open();
  const v = calc(g, [viewer(5, 5, 0, MATE_VIEW), viewer(30, 30, 0, MATE_VIEW)]);
  assert.ok(at(v, g, 5, 5) > 0 && at(v, g, 30, 30) > 0);
  assert.equal(at(v, g, 5 - 6, 5), 0);
});

test('explored accumulates and persists after moving away', () => {
  const g = open();
  const explored = new Uint8Array(g.w * g.h);
  const vis = new Uint8Array(g.w * g.h);
  computeVisible(g, [viewer(5, 5)], vis);
  updateExplored(explored, vis);
  assert.equal(explored[5 * g.w + 6], 1);
  computeVisible(g, [viewer(30, 30)], vis);
  updateExplored(explored, vis);
  assert.equal(vis[5 * g.w + 6], 0);
  assert.equal(explored[5 * g.w + 6], 1);
  assert.equal(explored[30 * g.w + 30], 1);
});
