import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { Grid } from '../../src/core/grid.js';
import { createHoleBuffer, locateHole } from '../../src/ui/bullet-holes.js';

test('hole ring buffer keeps at most `cap` entries and overwrites the oldest first', () => {
  const b = createHoleBuffer(64);
  assert.equal(b.cap, 64);
  for (let i = 0; i < 100; i++) b.add({ i });
  assert.equal(b.size, 64);
  const l = b.list();
  assert.equal(l.length, 64);
  assert.equal(l[0].i, 36);
  assert.equal(l[63].i, 99);
  b.clear();
  assert.equal(b.size, 0);
});

test('small buffers wrap too and list stays oldest -> newest', () => {
  const b = createHoleBuffer(3);
  for (const i of [1, 2, 3, 4, 5]) b.add(i);
  assert.deepEqual(b.list(), [3, 4, 5]);
});

test('locateHole maps an impact onto the wall tile it hit (front face when visible), null in open floor', () => {
  const g = new Grid(10, 10, TILE.FLOOR);
  g.set(5, 5, TILE.WALL);
  const h = locateHole(g, 5 * 32 + 10, 5 * 32 + 30, 3);
  assert.equal(h.tx, 5);
  assert.equal(h.ty, 5);
  assert.ok(h.x >= 5 * 16 + 2 && h.x <= 5 * 16 + 13);
  assert.ok(h.y > 5 * 16 + 4 && h.y < 5 * 16 + 16, 'on the front face');
  const near = locateHole(g, 5 * 32 + 10, 4 * 32 + 30, 0); // bullet stopped just north of the wall
  assert.equal(near.ty, 5);
  assert.equal(locateHole(g, 1 * 32, 1 * 32, 0), null);
});

test('hole goes on the cap when the tile south of it is also tall (face hidden)', () => {
  const g = new Grid(10, 10, TILE.FLOOR);
  g.set(5, 5, TILE.WALL);
  g.set(5, 6, TILE.WALL);
  const h = locateHole(g, 5 * 32 + 10, 5 * 32 + 6, 0);
  assert.equal(h.ty, 5);
  assert.ok(h.y < 5 * 16 + 4, 'on the cap, above the face area');
});
