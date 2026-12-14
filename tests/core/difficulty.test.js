import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../../src/core/game-state.js';
import { advanceFloor } from '../../src/core/floor-flow.js';
import { applyDamage } from '../../src/core/combat.js';
import { captureFloorEntry, restoreFloorEntry } from '../../src/core/floor-snapshot.js';
import { encodeProgress, decodeProgress } from '../../src/services/progress.js';
import { createFloorTimes } from '../../src/ui/results.js';
import { validate } from '../../src/services/settings.js';

for (const [mode, damage, heal] of [['easy', 12, 45], ['normal', 20, 25], ['hard', 25, 10]]) {
  test(mode + ' applies only to the team and survives restart, load and advancement', () => {
    const state = createGame(12, mode);
    const entry = captureFloorEntry(state);
    const enemy = state.actors.find(a => a.role === 'enemy');
    for (const c of state.actors) {
      const hp = c.hp;
      applyDamage(state, enemy, { c, isHostage: false }, 20, c.x, c.y);
      assert.equal(hp - c.hp, c.team === 'swat' ? damage : 20);
      assert.equal(state.events.at(-1).damage, hp - c.hp);
    }
    const restored = decodeProgress(encodeProgress(state, entry, createFloorTimes()));
    assert.equal(restored.game.difficulty, mode);
    restoreFloorEntry(restored.game, restored.entry);
    restored.game.player.hp = 30;
    advanceFloor(restored.game);
    assert.equal(restored.game.player.hp, 30 + heal);
    assert.equal(restored.game.difficulty, mode);
  });
}

test('older saves and invalid settings use the original difficulty', () => {
  const g = createGame(4);
  delete g.difficulty;
  const data = encodeProgress(g, captureFloorEntry(g), createFloorTimes());
  assert.equal(decodeProgress(data).game.difficulty, 'normal');
  assert.equal(validate({ difficulty: 'unknown' }).difficulty, 'normal');
});
