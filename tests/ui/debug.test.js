import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, setFloor } from '../../src/core/game-state.js';
import { captureFloorEntry, restoreFloorEntry } from '../../src/core/floor-snapshot.js';
import { debugAction } from '../../src/ui/input.js';
import { createFloorTimes, floorTimeRows, starRating } from '../../src/ui/results.js';

test('debug shortcuts require explicit opt-in and active gameplay', () => {
  const game = createGame(3);
  for (const key of ['n', 'f1', 'f2', 'f3', 'f4', 'f5']) {
    assert.equal(debugAction(key, false, 'playing', game), null);
    for (const ui of ['title', 'paused', 'over']) assert.equal(debugAction(key, true, ui, game), null);
    for (const phase of ['transition', 'gameOver', 'victory']) {
      assert.equal(debugAction(key, true, 'playing', { ...game, phase }), null);
    }
  }
  assert.equal(debugAction('n', true, 'playing', game), 'new');
  assert.equal(debugAction('f1', true, 'playing', game), 0);
  assert.equal(debugAction('f5', true, 'playing', game), 4);
  for (const key of ['1', 'f0', 'f6', 'f12']) assert.equal(debugAction(key, true, 'playing', game), null);
});

test('a floor jump marks only this run, including after restart, and skips unplayed times', () => {
  const game = createGame(7);
  setFloor(game, -1);
  assert.equal(game.debugUsed, false);
  game.stats.timeSec = 15;
  setFloor(game, 4);
  const ft = createFloorTimes(game.floorIndex, game.stats.timeSec);
  const snap = captureFloorEntry(game);
  game.stats.timeSec += 4;
  restoreFloorEntry(game, snap);
  assert.equal(game.debugUsed, true);
  assert.equal(starRating(game, true), 0);
  assert.deepEqual(floorTimeRows(ft, game).map((r) => r.sec), [null, null, null, null, 4]);
  assert.equal(createGame(7).debugUsed, false);
});
