import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../../src/ui/input.js';
import { DEFAULT_KEYS } from '../../src/services/bindings.js';

test('gameplay uses the new movement and action keys and releases shifted digits', t => {
  const target = new EventTarget();
  globalThis.window = target;
  t.after(() => { delete globalThis.window; });
  const keys = { ...DEFAULT_KEYS, w: '3', e: 'i' };
  const input = createInput(new EventTarget(), { x: 0, y: 0 }, () => keys);
  const press = (type, key, code) => target.dispatchEvent(Object.assign(new Event(type), { key, code }));
  press('keydown', 'w');
  press('keydown', 'e');
  assert.equal(input.sample().moveY, 0);
  assert.equal(input.input.interact, false);
  press('keydown', '3', 'Digit3');
  press('keydown', 'I');
  assert.equal(input.sample().moveY, -1);
  assert.equal(input.input.interact, true);
  press('keyup', '#', 'Digit3');
  assert.equal(input.sample().moveY, 0);
});
