import test from 'node:test';
import assert from 'node:assert/strict';
import { createFloorTimes, floorTimeRows, formatFloorTime, matesLost, parTime, recordFloorTimes, resultRows, starRating } from '../../src/ui/results.js';

const game = (o = {}) => ({
  floorsTotal: 5, floorIndex: 4,
  stats: { kills: 30, shots: 100, hits: 10, hostagesRescued: 0, hostagesLost: 2, timeSec: 2000, ...o.stats },
  roster: o.roster ?? [{ dead: true }, { dead: false }, { dead: false }],
});

test('defeat has no stars', () => {
  assert.equal(starRating(game(), false), 0);
});

test('victory alone = 1 star', () => {
  assert.equal(starRating(game(), true), 1);
});

test('accuracy >= 40% earns the second star', () => {
  assert.equal(starRating(game({ stats: { hits: 40 } }), true), 2);
  assert.equal(starRating(game({ stats: { hits: 39 } }), true), 1);
});

test('all hostages rescued also earns the second star (needs at least one rescued)', () => {
  assert.equal(starRating(game({ stats: { hostagesLost: 0, hostagesRescued: 5 } }), true), 2);
  assert.equal(starRating(game({ stats: { hostagesLost: 0, hostagesRescued: 0 } }), true), 1);
});

test('no mate lost and under par earns the third star', () => {
  const g = game({ stats: { timeSec: parTime(5) }, roster: [{ dead: false }, { dead: false }] });
  assert.equal(starRating(g, true), 2);
  const slow = game({ stats: { timeSec: parTime(5) + 1 }, roster: [{ dead: false }] });
  assert.equal(starRating(slow, true), 1);
  const lost = game({ stats: { timeSec: 10 } });
  assert.equal(starRating(lost, true), 1, 'a dead mate blocks the speed star');
});

test('three stars', () => {
  const g = game({ stats: { hits: 90, timeSec: 300 }, roster: [{ dead: false }] });
  assert.equal(starRating(g, true), 3);
});

test('per-floor time recording from events', () => {
  const ft = createFloorTimes();
  recordFloorTimes(ft, [], 10);
  recordFloorTimes(ft, [{ type: 'nextFloor', floorIndex: 1 }], 60);
  recordFloorTimes(ft, [{ type: 'nextFloor', floorIndex: 2 }], 150);
  assert.deepEqual(ft.times, [60, 90]);
  const g = game({ stats: { timeSec: 170 } });
  g.floorIndex = 2;
  const rows = floorTimeRows(ft, g);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0], { floor: 1, sec: 60, state: 'done' });
  assert.deepEqual(rows[2], { floor: 3, sec: 20, state: 'current' });
  assert.deepEqual(rows[4], { floor: 5, sec: null, state: 'todo' });
  assert.equal(formatFloorTime(rows[0]), '01:00');
  assert.equal(formatFloorTime(rows[4]), '--:--');
  recordFloorTimes(ft, [{ type: 'victory' }], 400);
  assert.equal(ft.times[2], 250);
});

test('result rows: defeat shows the floor reached', () => {
  const lose = resultRows(game(), false);
  assert.ok(lose.some(([k, v]) => k === 'TẦNG ĐẠT TỚI' && v === '5/5'));
  const win = resultRows(game(), true);
  assert.ok(!win.some(([k]) => k === 'TẦNG ĐẠT TỚI'));
  assert.equal(matesLost(game()), 1);
  assert.deepEqual(win.find(([k]) => k === 'ĐỒNG ĐỘI'), ['ĐỒNG ĐỘI', '2/3 SỐNG', 'bad']);
});
