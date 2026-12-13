import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindows, planSkyline, seededRandom, SKY_H, SKY_W } from '../../src/ui/skyline.js';

test('seeded random is deterministic and in [0,1)', () => {
  const a = seededRandom(5);
  const b = seededRandom(5);
  for (let i = 0; i < 20; i++) {
    const v = a();
    assert.equal(v, b());
    assert.ok(v >= 0 && v < 1);
  }
});

test('skyline plan is deterministic and stays inside the canvas', () => {
  const p = planSkyline(7);
  assert.deepEqual(planSkyline(7).tower, p.tower);
  assert.ok(p.tower.x >= 0 && p.tower.x + p.tower.w <= SKY_W && p.tower.y >= 0 && p.tower.y + p.tower.h <= SKY_H);
  assert.ok(p.far.length > 5);
  assert.ok(p.towerWindows.some((w) => w.lit) && p.towerWindows.some((w) => w.flicker));
});

test('windows sit inside their building', () => {
  const r = { x: 10, y: 20, w: 30, h: 40 };
  for (const w of makeWindows(r, seededRandom(1))) {
    assert.ok(w.x >= r.x && w.x + 3 <= r.x + r.w && w.y >= r.y && w.y + 3 <= r.y + r.h);
  }
});
