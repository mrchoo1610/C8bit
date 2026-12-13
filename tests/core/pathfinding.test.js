import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { Grid } from '../../src/core/grid.js';
import { findPath, nearestWalkable } from '../../src/core/pathfinding.js';

/** Open w x h grid with a wall border. */
function open(w = 10, h = 10) {
  const g = new Grid(w, h, TILE.FLOOR);
  for (let i = 0; i < w; i++) { g.set(i, 0, TILE.WALL); g.set(i, h - 1, TILE.WALL); }
  for (let j = 0; j < h; j++) { g.set(0, j, TILE.WALL); g.set(w - 1, j, TILE.WALL); }
  return g;
}

test('open grid: straight path excludes start and ends at target', () => {
  const p = findPath(open(), 1, 1, 6, 1);
  assert.equal(p.length, 5);
  assert.deepEqual(p[0], { x: 2, y: 1 });
  assert.deepEqual(p.at(-1), { x: 6, y: 1 });
});

test('open grid: diagonals are used (octile-optimal length)', () => {
  const p = findPath(open(), 1, 1, 6, 6);
  assert.equal(p.length, 5);
  assert.deepEqual(p.at(-1), { x: 6, y: 6 });
});

test('start equals target gives an empty path', () => {
  assert.deepEqual(findPath(open(), 3, 3, 3, 3), []);
});

test('null when the target is walled off or blocked', () => {
  const g = open();
  for (let y = 1; y < 9; y++) g.set(5, y, TILE.WALL);
  assert.equal(findPath(g, 1, 1, 8, 8), null);
  assert.equal(findPath(open(), 1, 1, 0, 0), null); // wall target
  const c = open();
  c.set(4, 4, TILE.COVER);
  assert.equal(findPath(c, 1, 1, 4, 4), null); // cover target
});

test('no diagonal corner cutting', () => {
  const g = open(5, 5);
  g.set(2, 1, TILE.WALL); // path from (1,1) to (2,2) may not squeeze past the corner
  const p = findPath(g, 1, 1, 2, 2);
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { x: 1, y: 2 });
  for (let i = 0, prev = { x: 1, y: 1 }; i < p.length; prev = p[i++]) {
    const dx = p[i].x - prev.x;
    const dy = p[i].y - prev.y;
    if (dx !== 0 && dy !== 0) {
      assert.ok(g.isWalkable(prev.x + dx, prev.y) && g.isWalkable(prev.x, prev.y + dy));
    }
  }
});

test('closed doors: walkable with allowDoors, blocking without', () => {
  const g = open(9, 5);
  for (let y = 1; y < 4; y++) g.set(4, y, TILE.WALL);
  g.set(4, 2, TILE.DOOR_CLOSED);
  const through = findPath(g, 1, 2, 7, 2, { allowDoors: true });
  assert.ok(through.some((n) => n.x === 4 && n.y === 2));
  assert.equal(findPath(g, 1, 2, 7, 2, { allowDoors: false }), null);
  g.set(4, 2, TILE.DOOR_OPEN);
  assert.ok(findPath(g, 1, 2, 7, 2, { allowDoors: false }));
});

test('maxNodes limits the search', () => {
  assert.equal(findPath(open(40, 40), 1, 1, 38, 38, { maxNodes: 5 }), null);
  assert.ok(findPath(open(40, 40), 1, 1, 38, 38));
});

test('works on a generated floor (start reaches stairs)', async () => {
  const { generateBuilding } = await import('../../src/core/map-gen.js');
  const f = generateBuilding(3).floors[1];
  const exit = f.exit ?? f.start;
  const p = findPath(f.grid, f.start.x, f.start.y, exit.x, exit.y);
  assert.ok(p !== null);
});

test('nearestWalkable: itself when walkable, else the closest free tile, null when none in range', () => {
  const g = open();
  g.set(4, 4, TILE.COVER);
  assert.deepEqual(nearestWalkable(g, 2, 2), { x: 2, y: 2 });
  const n = nearestWalkable(g, 4, 4);
  assert.ok(g.isWalkable(n.x, n.y));
  assert.ok(Math.abs(n.x - 4) <= 1 && Math.abs(n.y - 4) <= 1);
  const solid = new Grid(5, 5, TILE.WALL);
  assert.equal(nearestWalkable(solid, 2, 2, { maxRadius: 3 }), null);
});
