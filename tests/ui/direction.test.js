import test from 'node:test';
import assert from 'node:assert/strict';
import { DIR, angleToDir8, dirMirror } from '../../src/ui/pixel/direction.js';

const Q = Math.PI / 4;

test('cardinal angles', () => {
  assert.equal(angleToDir8(0), DIR.E);
  assert.equal(angleToDir8(Math.PI / 2), DIR.S);
  assert.equal(angleToDir8(Math.PI), DIR.W);
  assert.equal(angleToDir8(-Math.PI / 2), DIR.N);
  assert.equal(angleToDir8(-Math.PI), DIR.W);
});

test('diagonals', () => {
  assert.equal(angleToDir8(Q), DIR.SE);
  assert.equal(angleToDir8(3 * Q), DIR.SW);
  assert.equal(angleToDir8(-3 * Q), DIR.NW);
  assert.equal(angleToDir8(-Q), DIR.NE);
});

test('sector boundaries (+-22.5 deg)', () => {
  const e = 1e-6;
  assert.equal(angleToDir8(Q / 2 - e), DIR.E);
  assert.equal(angleToDir8(Q / 2 + e), DIR.SE);
  assert.equal(angleToDir8(-Q / 2 + e), DIR.E);
  assert.equal(angleToDir8(-Q / 2 - e), DIR.NE);
  assert.equal(angleToDir8(Math.PI - Q / 2 - e), DIR.SW);
  assert.equal(angleToDir8(Math.PI - Q / 2 + e), DIR.W);
});

test('angles wrap around', () => {
  assert.equal(angleToDir8(Math.PI * 2), DIR.E);
  assert.equal(angleToDir8(Math.PI / 2 + 4 * Math.PI), DIR.S);
  assert.equal(angleToDir8(-Math.PI / 2 - 6 * Math.PI), DIR.N);
  for (let i = -50; i <= 50; i++) {
    const d = angleToDir8(i * 0.37);
    assert.ok(Number.isInteger(d) && d >= 0 && d < 8);
  }
});

test('dirMirror: W/SW/NW mirror E/SE/NE, the rest are drawn directly', () => {
  assert.deepEqual(dirMirror(DIR.W), { base: DIR.E, flip: true });
  assert.deepEqual(dirMirror(DIR.SW), { base: DIR.SE, flip: true });
  assert.deepEqual(dirMirror(DIR.NW), { base: DIR.NE, flip: true });
  for (const d of [DIR.E, DIR.SE, DIR.S, DIR.N, DIR.NE]) assert.deepEqual(dirMirror(d), { base: d, flip: false });
});

test('dirMirror: mirrored direction has opposite x component', () => {
  const dx = (d) => Math.round(Math.cos(d * Q));
  for (let d = 0; d < 8; d++) {
    const { base, flip } = dirMirror(d);
    const bx = Math.round(Math.cos(base * Q));
    assert.equal(dx(d), flip ? -bx : bx);
  }
});
