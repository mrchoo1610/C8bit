import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, update } from '../../src/core/game-state.js';
import { captureFloorEntry, restoreFloorEntry } from '../../src/core/floor-snapshot.js';
import { encodeProgress, decodeProgress, progressStore } from '../../src/services/progress.js';
import { createFloorTimes } from '../../src/ui/results.js';
import { loadFloor } from '../../src/core/spawn.js';

test('office save restores mutable floor objects, visibility masks and previous floor times', () => {
  const game = createGame(8);
  loadFloor(game, 3);
  const times = { floor: 3, startSec: 90, times: [25, 35, 30] };
  game.stats.timeSec = 95;
  const entry = captureFloorEntry(game);
  game.floor.extinguishers[0].broken = true;
  game.grid.cloudMask = new Uint8Array(game.grid.cells.length);
  game.grid.cloudMask[8] = 1;
  const result = decodeProgress(encodeProgress(game, entry, times));
  assert.equal(result.game.floor, result.game.building.floors[3]);
  assert.equal(result.game.floor.extinguishers[0].broken, true);
  assert.deepEqual(result.game.grid.cloudMask, game.grid.cloudMask);
  assert.deepEqual(result.times, times);
});

test('mid-floor resume preserves the next simulation step and the original restart point', () => {
  const game = createGame(32);
  const entry = captureFloorEntry(game);
  const times = createFloorTimes();
  const input = { moveX: 0, moveY: -1, aimX: 40, aimY: 10, weaponSelect: -1 };
  for (let i = 0; i < 80; i++) update(game, 1/60, input);
  game.player.hp = 41;
  const restored = decodeProgress(encodeProgress(game, entry, times));
  const copy = restored.game;
  assert.equal(copy.player, copy.actors[0]);
  assert.equal(copy.player.weapon, copy.player.weapons[0]);
  assert.equal(copy.player.hp, 41);
  for (const state of [game, copy]) update(state, 1/60, input);
  assert.deepEqual(copy.actors, game.actors);
  assert.deepEqual(copy.explored, game.explored);
  assert.equal(copy.rng.next(), game.rng.next());
  restoreFloorEntry(copy, restored.entry);
  assert.equal(copy.player.hp, entry.player.hp);
  assert.equal(copy.player.weapon, copy.player.weapons[0]);
});

test('missing storage falls back to memory, debug and invalid saves are ignored', () => {
  const store = progressStore();
  const game = createGame(1);
  store.save(game, captureFloorEntry(game), createFloorTimes());
  game.debugUsed = true;
  assert.equal(store.save(game, captureFloorEntry(game), createFloorTimes()), false);
  assert.equal(store.load().game.debugUsed, false);
  store.clear();
  assert.equal(store.load(), null);
  for (const bad of ['{', '{}', '{"version":2}']) assert.equal(decodeProgress(bad), null);
});
