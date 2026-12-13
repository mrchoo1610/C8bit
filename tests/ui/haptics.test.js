import test from 'node:test';
import assert from 'node:assert/strict';
import { createHaptics, hitsPlayer, TAP_MS } from '../../src/ui/haptics.js';

test('vibrates when enabled and supported', () => {
  const calls = [];
  const h = createHaptics({ enabled: () => true, nav: { vibrate: (ms) => { calls.push(ms); return true; } } });
  assert.equal(h.tap(), true);
  h.damage();
  assert.equal(calls[0], TAP_MS);
  assert.equal(calls.length, 2);
});

test('respects the setting and feature detection', () => {
  const calls = [];
  const nav = { vibrate: (ms) => calls.push(ms) };
  assert.equal(createHaptics({ enabled: () => false, nav }).tap(), false);
  assert.equal(calls.length, 0);
  assert.equal(createHaptics({ nav: {} }).tap(), false);
  assert.equal(createHaptics({ nav: undefined }).damage(), false);
  assert.equal(createHaptics({ nav: { vibrate() { throw new Error('x'); } } }).tap(), false);
});

test('hitsPlayer', () => {
  assert.equal(hitsPlayer([{ type: 'hit', target: 'player' }]), true);
  assert.equal(hitsPlayer([{ type: 'hit', target: 'mate0' }, { type: 'shot' }]), false);
  assert.equal(hitsPlayer([]), false);
});

import { touchEnabled } from '../../src/ui/ui-math.js';
test('touchEnabled mode rules', () => {
  assert.equal(touchEnabled('on', false), true);
  assert.equal(touchEnabled('off', true), false);
  assert.equal(touchEnabled('auto', true), true);
  assert.equal(touchEnabled('auto', false), false);
});
