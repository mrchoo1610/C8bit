import test from 'node:test';
import assert from 'node:assert/strict';
import { createMenu, menuStep, moveSelection, navKey, selectIndex } from '../../src/ui/menu-model.js';

const items = [
  { id: 'start', kind: 'button' },
  { id: 'help', kind: 'button', disabled: true },
  { id: 'vol', kind: 'slider' },
  { id: 'shake', kind: 'toggle' },
  { id: 'scale', kind: 'choice' },
];

test('key mapping', () => {
  assert.equal(navKey('ArrowUp'), 'up');
  assert.equal(navKey('S'), 'down');
  assert.equal(navKey(' '), 'enter');
  assert.equal(navKey('Escape'), 'back');
  assert.equal(navKey('x'), null);
});

test('selection wraps and skips disabled items', () => {
  let m = createMenu(items);
  assert.equal(m.sel, 0);
  m = moveSelection(m, 1);
  assert.equal(items[m.sel].id, 'vol');
  m = moveSelection(m, -1);
  assert.equal(m.sel, 0);
  m = moveSelection(m, -1);
  assert.equal(items[m.sel].id, 'scale', 'wraps to the end');
  m = moveSelection(m, 1);
  assert.equal(m.sel, 0, 'wraps to the start');
});

test('createMenu moves off a disabled start index', () => {
  assert.equal(createMenu(items, 1).sel, 2);
});

test('hover select ignores disabled items', () => {
  const m = createMenu(items);
  assert.equal(selectIndex(m, 3).sel, 3);
  assert.equal(selectIndex(m, 1).sel, 0);
  assert.equal(selectIndex(m, 99).sel, 0);
});

test('enter activates buttons, flips toggles, cycles choices, ignores sliders', () => {
  let m = createMenu(items);
  assert.deepEqual(menuStep(m, 'enter').action, { type: 'activate', id: 'start' });
  m = selectIndex(m, 2);
  assert.equal(menuStep(m, 'enter').action, null);
  assert.deepEqual(menuStep(m, 'right').action, { type: 'adjust', id: 'vol', dir: 1 });
  assert.deepEqual(menuStep(m, 'left').action, { type: 'adjust', id: 'vol', dir: -1 });
  m = selectIndex(m, 3);
  assert.deepEqual(menuStep(m, 'enter').action, { type: 'adjust', id: 'shake', dir: 1 });
  assert.deepEqual(menuStep(selectIndex(m, 4), 'enter').action, { type: 'adjust', id: 'scale', dir: 1 });
});

test('left/right do nothing on buttons; back always reports back', () => {
  const m = createMenu(items);
  assert.equal(menuStep(m, 'left').action, null);
  assert.deepEqual(menuStep(m, 'back').action, { type: 'back' });
  assert.equal(menuStep(m, 'bogus').action, null);
});

test('empty menu is safe', () => {
  const m = createMenu([]);
  assert.equal(moveSelection(m, 1), m);
  assert.equal(menuStep(m, 'enter').action, null);
});
