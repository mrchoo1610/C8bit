import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addSplat, BLOOD_DRY, BLOOD_FRESH, clearSplats, createSplats, DRY_TIME, forEachSplatPixel, landingPoint,
  splatDryness, splatLanded, sprayVelocity, tickSplats,
} from '../../src/ui/blood-fx.js';

const pixels = (s) => { const out = []; forEachSplatPixel(s, (x, y, c) => out.push({ x, y, c })); return out; };

test('splat lands after its delay, fresh first, then dries and stays', () => {
  const sp = createSplats(4);
  const s = addSplat(sp, 10, 10, 1, 0.2, 3);
  assert.equal(pixels(s).length, 0);
  tickSplats(sp, 0.25);
  assert.ok(splatLanded(s));
  assert.ok(pixels(s).every((p) => BLOOD_FRESH.includes(p.c)));
  tickSplats(sp, DRY_TIME * 3);
  assert.equal(splatDryness(s), 1);
  assert.ok(pixels(s).every((p) => BLOOD_DRY.includes(p.c)));
});

test('bigger splats have more pixels; size is clamped', () => {
  const sp = createSplats(4);
  const sizes = [0, 1, 2, 9].map((n) => pixels(addSplat(sp, 0, 0, n, 0)).length);
  assert.ok(sizes[0] < sizes[1] && sizes[1] < sizes[2]);
  assert.equal(sizes[3], sizes[2]);
});

test('pool evicts the oldest splat and clears', () => {
  const sp = createSplats(2);
  const a = addSplat(sp, 0, 0, 0);
  addSplat(sp, 1, 0, 0);
  assert.equal(addSplat(sp, 2, 0, 0), a);
  clearSplats(sp);
  assert.equal(pixels(a).length, 0);
});

test('exit spray goes along the bullet, entry spray goes back toward the shooter', () => {
  for (let i = 0; i < 6; i++) assert.ok(sprayVelocity(0, i, 6, 60, 0.5).vx > 0);
  for (let i = 0; i < 3; i++) assert.ok(sprayVelocity(0, i, 3, 60, 0.5, true).vx < 0);
  const f = sprayVelocity(0, 0, 1, 60, 0.5);
  const b = sprayVelocity(0, 0, 1, 60, 0.5, true);
  assert.ok(Math.hypot(f.vx, f.vy) > Math.hypot(b.vx, b.vy));
});

test('landing point follows the droplet velocity', () => {
  assert.deepEqual(landingPoint(10, 20, 30, -10, 0.5), { x: 25, y: 15 });
});
