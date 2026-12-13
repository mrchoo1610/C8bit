import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAP_H, MAP_W, TILE } from '../../src/core/constants.js';
import { floodFill, generateBuilding } from '../../src/core/map-gen.js';

const SEEDS = Array.from({ length: 20 }, (_, i) => 1000 + i * 7919);
const BUILDINGS = SEEDS.map((s) => generateBuilding(s));

function forEachFloor(fn) {
  BUILDINGS.forEach((b, bi) => b.floors.forEach((f, i) => fn(f, i, b, SEEDS[bi])));
}

function countTile(grid, tile) {
  let n = 0;
  for (let i = 0; i < grid.cells.length; i++) if (grid.cells[i] === tile) n++;
  return n;
}

const contains = (r, p) => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h;

test('one STAIRS_UP and one STAIRS_DOWN, at exit and start', () => {
  forEachFloor((f) => {
    assert.equal(countTile(f.grid, TILE.STAIRS_UP), 1);
    assert.equal(countTile(f.grid, TILE.STAIRS_DOWN), 1);
    assert.equal(f.grid.get(f.start.x, f.start.y), TILE.STAIRS_DOWN);
    assert.equal(f.grid.get(f.exit.x, f.exit.y), TILE.STAIRS_UP);
  });
});

test('stairs line up between floors, arrive != exit', () => {
  for (const b of BUILDINGS) {
    b.floors.forEach((f, i) => {
      assert.notEqual(f.arriveStair, f.exitStair);
      if (i > 0) {
        assert.deepEqual(f.start, b.floors[i - 1].exit);
        assert.equal(f.arriveStair, b.floors[i - 1].exitStair);
      }
    });
  }
});

test('core walls, elevators and columns identical on all floors', () => {
  const structural = (t) => (t === TILE.WALL || t === TILE.ELEVATOR ? t : -1);
  for (const b of BUILDINGS) {
    const { x, y, w, h } = b.skeleton.core;
    const ref = b.floors[0].grid;
    for (const f of b.floors) {
      for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) assert.equal(structural(f.grid.get(i, j)), structural(ref.get(i, j)));
      }
      for (const c of b.skeleton.columns) assert.equal(f.grid.get(c.x, c.y), TILE.WALL);
    }
  }
});

test('start reaches exit and every spawn', () => {
  forEachFloor((f) => {
    const reach = floodFill(f.grid, f.start.x, f.start.y);
    const ok = (p) => reach[p.x + p.y * f.grid.w] === 1;
    assert.ok(ok(f.exit));
    assert.ok(f.enemySpawns.every(ok));
    assert.ok(f.hostageSpawns.every(ok));
  });
});

test('enemy counts, per-room cap, none in start room', () => {
  forEachFloor((f, i) => {
    assert.equal(f.enemySpawns.length, Math.min(4 + i * 2, 14));
    const counts = new Map();
    for (const e of f.enemySpawns) counts.set(e.roomId, (counts.get(e.roomId) || 0) + 1);
    for (const n of counts.values()) assert.ok(n <= 3);
    const startIds = f.rooms.filter((r) => contains(r, f.start)).map((r) => r.id);
    for (const e of f.enemySpawns) assert.ok(!startIds.includes(e.roomId));
  });
});

test('hostages: none on lobby, at most 2 elsewhere; spawns on plain floor', () => {
  forEachFloor((f, i) => {
    if (i === 0) assert.equal(f.hostageSpawns.length, 0);
    else assert.ok(f.hostageSpawns.length <= 2);
    for (const s of [...f.enemySpawns, ...f.hostageSpawns]) assert.equal(f.grid.get(s.x, s.y), TILE.FLOOR);
  });
});

test('map border is all wall', () => {
  forEachFloor((f) => {
    for (let x = 0; x < MAP_W; x++) {
      assert.equal(f.grid.get(x, 0), TILE.WALL);
      assert.equal(f.grid.get(x, MAP_H - 1), TILE.WALL);
    }
    for (let y = 0; y < MAP_H; y++) {
      assert.equal(f.grid.get(0, y), TILE.WALL);
      assert.equal(f.grid.get(MAP_W - 1, y), TILE.WALL);
    }
  });
});

test('same seed gives identical building', () => {
  const a = generateBuilding(SEEDS[3]);
  const b = generateBuilding(SEEDS[3]);
  assert.deepEqual(a.skeleton, b.skeleton);
  a.floors.forEach((f, i) => {
    assert.deepEqual(f.grid.cells, b.floors[i].grid.cells);
    assert.deepEqual(f.enemySpawns, b.floors[i].enemySpawns);
    assert.deepEqual(f.hostageSpawns, b.floors[i].hostageSpawns);
  });
});

test('closed doors framed by walls', () => {
  forEachFloor((f) => {
    const g = f.grid;
    for (let y = 0; y < g.h; y++) {
      for (let x = 0; x < g.w; x++) {
        if (g.get(x, y) !== TILE.DOOR_CLOSED) continue;
        const w = (a, b) => g.get(a, b) === TILE.WALL;
        assert.ok((w(x - 1, y) && w(x + 1, y)) || (w(x, y - 1) && w(x, y + 1)), `door ${x},${y}`);
      }
    }
  });
});

test('floor kinds and layout variety', () => {
  const layouts = new Set();
  forEachFloor((f, i) => {
    assert.equal(f.kind, i === 0 ? 'lobby' : 'office');
    if (i > 0) layouts.add(f.layout);
  });
  assert.ok(layouts.size >= 2, [...layouts].join());
});

test('core centered, lease depth >= 10 on every side', () => {
  for (const b of BUILDINGS) {
    const { x, y, w, h } = b.skeleton.core;
    const west = x - 1;
    const east = MAP_W - 2 - (x + w - 1);
    const north = y - 1;
    const south = MAP_H - 2 - (y + h - 1);
    assert.ok(Math.abs(west - east) <= 1 && Math.abs(north - south) <= 1);
    for (const d of [west, east, north, south]) assert.ok(d >= 10);
  }
});
