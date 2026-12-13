import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLAST_FLASH_TTL, blastShape, forEachRay, forEachScorchPixel, radialVelocity } from '../../src/ui/flash-blast.js';

test('core pops up fast, then shrinks to nothing', () => {
  assert.ok(blastShape(0.06).coreR > blastShape(0).coreR);
  assert.ok(blastShape(0.25).coreR < blastShape(0.06).coreR);
  assert.equal(blastShape(0.5).coreR, 0);
  assert.equal(blastShape(0).coreColor, '#ffffff');
});

test('star rays only in the first instant', () => {
  assert.ok(blastShape(0.05).rays > 0);
  assert.equal(blastShape(0.3).rays, 0);
  let n = 0;
  forEachRay(10, () => n++);
  assert.equal(n, 4 * 10 + 4 * 6);
  forEachRay(0, () => assert.fail('no rays'));
});

test('shockwave rings grow, fade and finish with the flash', () => {
  const a = blastShape(0.1).rings[0];
  const b = blastShape(0.4).rings[0];
  assert.ok(b.r > a.r && b.a < a.a);
  assert.equal(blastShape(0.3).rings.length, 2);
  assert.equal(blastShape(BLAST_FLASH_TTL).rings.length, 0);
  assert.equal(blastShape(BLAST_FLASH_TTL).light, 0);
});

test('scorch mark is deterministic, dark in the middle and wider than tall', () => {
  const px = (seed) => { const o = []; forEachScorchPixel(seed, (x, y, k) => o.push([x, y, k])); return o; };
  assert.deepEqual(px(4), px(4));
  assert.notDeepEqual(px(4), px(5));
  const p = px(4);
  assert.ok(p.some(([x, y, k]) => x === 0 && y === 0 && k === 0));
  const w = Math.max(...p.map(([x]) => Math.abs(x)));
  const h = Math.max(...p.map(([, y]) => Math.abs(y)));
  assert.ok(w > h);
});

test('particles spread all around, flatter vertically', () => {
  const v = Array.from({ length: 8 }, (_, i) => radialVelocity(i, 8, 100, 0.5));
  assert.ok(v.some((q) => q.vx > 0) && v.some((q) => q.vx < 0) && v.some((q) => q.vy > 0) && v.some((q) => q.vy < 0));
  assert.ok(Math.max(...v.map((q) => Math.abs(q.vy))) < Math.max(...v.map((q) => Math.abs(q.vx))));
});
