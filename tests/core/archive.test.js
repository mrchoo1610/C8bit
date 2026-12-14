import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/core/game-state.js';
import { bfsDistance } from '../../src/core/floor-utils.js';
import { collectFile } from '../../src/core/archive.js';
import { updateStairs } from '../../src/core/floor-flow.js';
import { tileCenter } from '../../src/core/grid.js';
import { createHistory } from '../../src/services/history.js';
import { captureFloorEntry } from '../../src/core/floor-snapshot.js';
import { encodeProgress, decodeProgress } from '../../src/services/progress.js';
import { createFloorTimes } from '../../src/ui/results.js';

test('each archive floor has a reachable file and exit', () => {
  for (let seed = 1; seed <= 20; seed++) {
    for (const f of createGame(seed, 'normal', 'archive').building.floors) {
      const dist = bfsDistance(f.grid, f.start.x, f.start.y);
      for (const p of [f.file, f.exit]) assert.ok(dist[p.y * f.grid.w + p.x] > 0);
    }
  }
});

test('archive file gates progression and survives resume', () => {
  const g = createGame(9, 'easy', 'archive');
  const entry = captureFloorEntry(g);
  const move = p => Object.assign(g.player, { x: tileCenter(p.x), y: tileCenter(p.y) });
  for (const a of g.actors) if (a.role === 'enemy') a.alive = false;
  move(g.floor.exit);
  updateStairs(g, 1, true);
  assert.equal(g.phase, 'playing');
  move(g.floor.file);
  collectFile(g);
  const restored = decodeProgress(encodeProgress(g, entry, createFloorTimes())).game;
  assert.deepEqual(restored.floor.file, g.floor.file);
  assert.ok(restored.collected);
  move(g.floor.exit);
  updateStairs(g, 1, true);
  assert.equal(g.phase, 'transition');
});

test('history retains 30 runs and permanent achievements, excluding debug', () => {
  const g = createGame(1, 'hard', 'archive');
  const log = createHistory(null);
  g.phase = 'victory';
  log.finish(g);
  assert.ok(log.data.earned.includes('archive'));
  g.phase = 'gameOver';
  for (let i = 0; i < 33; i++) log.finish(g);
  g.debugUsed = true;
  log.finish(g);
  assert.equal(log.data.total, 34);
  assert.equal(log.data.runs.length, 30);
  assert.equal(log.data.wins, 1);
  assert.ok(log.data.earned.includes('hard'));
});
