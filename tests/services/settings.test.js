import test from 'node:test';
import { actionKey, DEFAULT_KEYS, validateKeys } from '../../src/services/bindings.js';
import assert from 'node:assert/strict';
import { createSettings, cycleChoice, DEFAULTS, legacyValues, loadSettings, saveSettings, SCALE_CHOICES, SETTINGS_KEY, validate } from '../../src/services/settings.js';

const mem = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m };
};

test('defaults when storage is empty', () => {
  assert.deepEqual(loadSettings(mem()), { ...DEFAULTS });
});

test('bindings persist, free the old key and leave arrow controls intact', () => {
  const store = mem();
  createSettings(store).set('bindings', { ...DEFAULT_KEYS, w: 'i', r: ' ' });
  const keys = loadSettings(store).bindings;
  assert.equal(actionKey(keys, 'i'), 'w');
  assert.equal(actionKey(keys, 'w'), null);
  assert.equal(actionKey(keys, ' '), 'r');
  assert.equal(actionKey(keys, 'arrowup'), 'arrowup');
});

test('invalid or duplicate bindings fall back to a working keyboard', () => {
  for (const key of ['p', 'm', 'n', 'Escape', 's', 'f1', null]) {
    assert.equal(validateKeys({ ...DEFAULT_KEYS, w: key }), DEFAULT_KEYS);
  }
  assert.equal(validateKeys({ w: 'i' }), DEFAULT_KEYS);
});

test('save then load round-trips', () => {
  const st = mem();
  const s = { ...DEFAULTS, volume: 0.25, shake: false, scale: 3, colorblind: true, touch: 'on', fps: true };
  assert.ok(saveSettings(s, st));
  assert.ok(st.m.has(SETTINGS_KEY));
  assert.deepEqual(loadSettings(st), s);
});

test('validation clamps and rejects bad values', () => {
  const v = validate({ volume: 7, muted: 'yes', shake: 0, scale: 9, fps: null, colorblind: 1, touch: 'maybe', extra: 1 });
  assert.equal(v.volume, 1);
  assert.equal(v.muted, false);
  assert.equal(v.shake, true);
  assert.equal(v.scale, 'auto');
  assert.equal(v.touch, 'auto');
  assert.ok(!('extra' in v));
  assert.equal(validate({ volume: -3 }).volume, 0);
  assert.equal(validate({ volume: 'loud' }).volume, DEFAULTS.volume);
  assert.deepEqual(validate(null), { ...DEFAULTS });
});

test('corrupt JSON falls back to defaults', () => {
  assert.deepEqual(loadSettings(mem({ [SETTINGS_KEY]: '{oops' })), { ...DEFAULTS });
});

test('migrates the legacy volume / shake / muted keys', () => {
  const st = mem({ 'c8bit.volume': '0.3', 'c8bit.shake': '0', 'c8bit.muted': '1' });
  assert.deepEqual(legacyValues(st), { volume: 0.3, shake: false, muted: true });
  const s = loadSettings(st);
  assert.equal(s.volume, 0.3);
  assert.equal(s.shake, false);
  assert.equal(s.muted, true);
  assert.equal(s.scale, 'auto');
});

test('the new key wins over legacy keys', () => {
  const st = mem({ 'c8bit.volume': '0.3', [SETTINGS_KEY]: JSON.stringify({ volume: 0.9 }) });
  assert.equal(loadSettings(st).volume, 0.9);
});

test('a throwing storage never throws', () => {
  const bad = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } };
  assert.deepEqual(loadSettings(bad), { ...DEFAULTS });
  assert.equal(saveSettings(DEFAULTS, bad), false);
});

test('store: set persists, notifies, ignores no-ops and unknown keys', () => {
  const st = mem();
  const s = createSettings(st);
  const seen = [];
  s.subscribe((cur, key) => seen.push([key, cur[key]]));
  s.set('volume', 0.1);
  s.set('volume', 0.1);
  s.set('nope', 1);
  s.set('scale', 12);
  assert.deepEqual(seen, [['volume', 0.1]]);
  assert.equal(JSON.parse(st.m.get(SETTINGS_KEY)).volume, 0.1);
  s.reset();
  assert.equal(s.value('volume'), DEFAULTS.volume);
});

test('cycleChoice wraps in both directions', () => {
  assert.equal(cycleChoice(SCALE_CHOICES, 'auto', 1), 2);
  assert.equal(cycleChoice(SCALE_CHOICES, 4, 1), 'auto');
  assert.equal(cycleChoice(SCALE_CHOICES, 'auto', -1), 4);
});
