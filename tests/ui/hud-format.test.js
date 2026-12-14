import test from 'node:test';
import assert from 'node:assert/strict';
import {
  floorKindLabel, floorLabel, formatAmmo, formatHostages, hpColor, hpSegments, messageAlpha,
} from '../../src/ui/hud-format.js';
import { THEME } from '../../src/ui/theme.js';
import { measureText } from '../../src/ui/pixel/font.js';
import { PLATE } from '../../src/ui/hud-layout.js';
import { objectiveParts as objectiveLine } from '../../src/ui/hud-format.js';

test('objective counters leave room for office label and hostage icon', () => {
  assert.ok(measureText('F5 · VĂN PHÒNG') + 4 <= PLATE.objective.w - 48);
  assert.ok(20 + measureText('99 ') + 1 + measureText('2') <= 44);
  for (const cleared of [true, false]) {
    const parts = objectiveLine(12, cleared, 2, 3);
    const width = parts.reduce((sum, p) => sum + measureText(p.text) + 1 + (p.icon ? 10 : 0), 0);
    assert.ok(width <= PLATE.objective.w - 8);
  }
});

test('hpColor shifts green -> amber -> red', () => {
  assert.equal(hpColor(100), THEME.safe);
  assert.equal(hpColor(50), THEME.amber);
  assert.equal(hpColor(10), THEME.danger);
  assert.equal(hpColor(0), THEME.danger);
});

test('hpSegments', () => {
  assert.equal(hpSegments(100), 10);
  assert.equal(hpSegments(55), 6);
  assert.equal(hpSegments(1), 1);
  assert.equal(hpSegments(0), 0);
  assert.equal(hpSegments(-5), 0);
});

test('formatAmmo', () => {
  assert.equal(formatAmmo(30, 120), '30/120');
  assert.equal(formatAmmo(0, 0, true), 'RELOADING');
});

test('messageAlpha fades at the end', () => {
  assert.equal(messageAlpha(3), 1);
  assert.equal(messageAlpha(0.3), 0.5);
  assert.equal(messageAlpha(0), 0);
});

test('labels', () => {
  assert.equal(floorLabel(1, 5), 'TẦNG 2/5');
  assert.equal(floorKindLabel('lobby'), 'SẢNH');
  assert.equal(floorKindLabel('office'), 'VĂN PHÒNG');
  assert.equal(formatHostages(1, 3), '1/3');
});

test('mateSlot: name, hp fraction, mode label, KIA', async () => {
  const { mateSlot } = await import('../../src/ui/hud-format.js');
  const r = { id: 'mate0', name: 'ALPHA-2', dead: false };
  const a = { hp: 50, maxHp: 100, alive: true };
  assert.equal(mateSlot(r, a, 'follow').label, 'BÁM');
  assert.equal(mateSlot(r, a, 'hold').label, 'GIỮ');
  assert.equal(mateSlot(r, a, 'hold').frac, 0.5);
  const kia = mateSlot({ ...r, dead: true }, { hp: 0, maxHp: 100, alive: false }, 'follow');
  assert.equal(kia.label, 'KIA');
  assert.equal(kia.dead, true);
  assert.equal(mateSlot(r, undefined, 'follow').label, 'KIA');
});

test('reloadProgress, magGrid, floorStates', async () => {
  const { reloadProgress, magGrid, floorStates, objectiveParts, messageTone } = await import('../../src/ui/hud-format.js');
  assert.equal(reloadProgress({ reloadTimer: 0 }, 2), null);
  assert.equal(reloadProgress({ reloadTimer: 1 }, 2), 0.5);
  assert.equal(reloadProgress({ reloadTimer: 5 }, 2), 0);
  assert.deepEqual(magGrid(30), { rows: 2, perRow: 15 });
  assert.deepEqual(magGrid(15), { rows: 1, perRow: 15 });
  assert.deepEqual(floorStates(2, 5), ['cleared', 'cleared', 'current', 'todo', 'todo']);
  assert.equal(objectiveParts(3, false, 1, 2).map((p) => p.text).join(''), 'ĐỊCH 3 · CON TIN 1/2');
  assert.equal(objectiveParts(0, true, 2, 2)[0].text, 'AN TOÀN');
  assert.equal(objectiveParts(2, false, 0, 0).length, 1);
  assert.equal(objectiveParts(0, true, 2, 2).at(-1).icon, 'hostage');
  assert.equal(messageTone('BẠN ĐÃ HY SINH'), 'danger');
  assert.equal(messageTone('ALPHA-2: ĐỊCH HƯỚNG 2 GIỜ'), 'amber');
  assert.equal(messageTone('TẦNG 2/5'), 'text');
});

import { introObjective } from '../../src/ui/hud-format.js';
test('introObjective', () => {
  assert.equal(introObjective(8, 2), 'ĐỊCH 8 · CON TIN 2');
  assert.equal(introObjective(5, 0), 'ĐỊCH 5');
});
