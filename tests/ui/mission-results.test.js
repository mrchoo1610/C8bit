import test from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_DT } from '../../src/core/constants.js';
import { createGame, update } from '../../src/core/game-state.js';
import { tileCenter } from '../../src/core/grid.js';
import { starCriteria, starRating, resultRows } from '../../src/ui/results.js';

for (const rescueLast of [true, false]) {
  test(`seed 1: five floors, final hostages ${rescueLast ? 'rescued' : 'left behind'}`, () => {
    const g = createGame(1);
    for (let i = 0; i < g.floorsTotal; i++) {
      assert.equal(g.floorIndex, i);
      for (const a of g.actors) if (a.role === 'enemy') a.alive = false;
      for (const h of g.hostages) h.rescued = rescueLast || i < g.floorsTotal - 1;
      g.player.x = tileCenter(g.floor.exit.x);
      g.player.y = tileCenter(g.floor.exit.y);
      update(g, FIXED_DT, { interact: true });
      for (let t = 0; t < 60 && g.phase === 'transition'; t++) update(g, FIXED_DT);
    }
    assert.equal(g.phase, 'victory');
    assert.equal(starCriteria(g, true)[1].ok, rescueLast);
    assert.equal(starRating(g, true), rescueLast ? 3 : 2);
    const [, value] = resultRows(g, true).find(([key]) => key === 'CON TIN');
    assert.equal(value, rescueLast ? '6 CỨU / 0 MẤT' : '4 CỨU / 2 MẤT');
  });
}
