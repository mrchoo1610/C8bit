import test from 'node:test';
import assert from 'node:assert/strict';
import { attenuation, HEAR_RANGE, MAX_PAN, MUFFLE_GAIN, pan, shouldThrottle, spatial } from '../../src/services/audio-math.js';

test('attenuation: full when near, monotonic, zero when far', () => {
  assert.equal(attenuation(0), 1);
  assert.equal(attenuation(60), 1);
  let prev = 1;
  for (let d = 70; d < HEAR_RANGE; d += 40) {
    const a = attenuation(d);
    assert.ok(a <= prev && a >= 0);
    prev = a;
  }
  assert.equal(attenuation(HEAR_RANGE), 0);
  assert.equal(attenuation(5000), 0);
});

test('pan: left negative, right positive, clamped, centered at 0', () => {
  assert.equal(pan(0), 0);
  assert.ok(pan(-100) < 0 && pan(100) > 0);
  assert.equal(pan(99999), MAX_PAN);
  assert.equal(pan(-99999), -MAX_PAN);
});

test('shouldThrottle: voice cap and identical-sound gap', () => {
  const last = new Map();
  assert.equal(shouldThrottle(last, 'shot', 1, 0), false);
  last.set('shot', 1);
  assert.equal(shouldThrottle(last, 'shot', 1.01, 0), true);
  assert.equal(shouldThrottle(last, 'shot', 1.05, 0), false);
  assert.equal(shouldThrottle(last, 'door', 1.01, 0), false);
  assert.equal(shouldThrottle(last, 'door', 2, 16), true);
});

test('spatial: no line of sight muffles', () => {
  const open = spatial(100, 0, true);
  const wall = spatial(100, 0, false);
  assert.ok(wall.gain < open.gain);
  assert.ok(Math.abs(wall.gain - open.gain * MUFFLE_GAIN) < 1e-9);
  assert.ok(wall.lowpass < open.lowpass);
});
