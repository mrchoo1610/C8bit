// Fixed scenario: rescue everyone except on the last floor. Exercise real stairs,
// transition events and scoring, with cleared rooms supplied as test fixtures.
import assert from 'node:assert/strict';
import { FIXED_DT } from '../src/core/constants.js';
import { FADE_TIME } from '../src/core/floor-flow.js';
import { isConnected } from '../src/core/floor-utils.js';
import { createGame, update } from '../src/core/game-state.js';
import { tileCenter } from '../src/core/grid.js';
import { starCriteria } from '../src/ui/results.js';

const count = Number(process.argv[2] ?? 500);
const first = Number(process.argv[3] ?? 1);
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(first) &&
  first >= 0 && first + count <= 2 ** 32, 'Usage: npm run simulate -- [count] [firstSeed]');
const report = { count, first, floors: 0, layouts: {}, allMixed: 0, noHostages: 0, withFinalHostages: 0, rescued: 0, lost: 0 };
for (let seed = first; seed < first + count; seed++) {
  const g = createGame(seed);
  let total = 0;
  let mixed = 0;
  for (let i = 0; i < g.floorsTotal; i++) {
    const label = `seed ${seed}, floor ${i + 1}`;
    assert.equal(g.floorIndex, i, label);
    const f = g.floor;
    assert.ok(isConnected(g.grid, f.start, f.exit, [...f.enemySpawns, ...f.hostageSpawns]), label);
    report.floors++;
    if (f.kind === 'office') {
      report.layouts[f.layout] = (report.layouts[f.layout] ?? 0) + 1;
      if (f.layout === 'mixed') mixed++;
    }
    const final = i === g.floorsTotal - 1;
    total += f.hostageSpawns.length;
    for (const h of g.hostages) h.rescued = !final;
    for (const a of g.actors) if (a.role === 'enemy') a.alive = false;
    g.player.x = tileCenter(f.exit.x);
    g.player.y = tileCenter(f.exit.y);
    update(g, FIXED_DT, { interact: true });
    for (let tick = 0; tick < Math.ceil(FADE_TIME / FIXED_DT) + 2 && g.phase === 'transition'; tick++) {
      update(g, FIXED_DT);
    }
    assert.equal(g.phase, final ? 'victory' : 'playing', label);
    assert.equal(g.stats.hostagesRescued + g.stats.hostagesLost, total, label);
    assert.equal(g.stats.hostagesLost, final ? f.hostageSpawns.length : 0, label);
    g.events.length = 0;
  }
  assert.equal(starCriteria(g, true)[1].ok, total > 0 && !g.stats.hostagesLost, `seed ${seed}`);
  if (mixed === g.floorsTotal - 1) report.allMixed++;
  if (!total) report.noHostages++;
  if (g.stats.hostagesLost) report.withFinalHostages++;
  report.rescued += g.stats.hostagesRescued;
  report.lost += g.stats.hostagesLost;
}
console.log(JSON.stringify(report, null, 2));
