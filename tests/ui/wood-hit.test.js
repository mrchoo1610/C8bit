import { test } from 'node:test';
import assert from 'node:assert/strict';
import { materialOf, propAt, SPLINTER_COLORS, woodBurst, WOOD_FLASH } from '../../src/ui/wood-hit.js';

const seq = () => { let s = 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

test('crates, desks, tables and reception are wood; other props are hard', () => {
  for (const k of ['barricade', 'desk', 'table', 'reception']) assert.equal(materialOf({ kind: k }), 'wood');
  for (const k of ['cabinet', 'plant', 'printer', 'sofa']) assert.equal(materialOf({ kind: k }), 'hard');
  assert.equal(materialOf(null), 'hard');
});

test('propAt looks up the prop under an art-px point', () => {
  const decor = { w: 10, props: new Map([[3 + 2 * 10, { kind: 'barricade' }]]) };
  assert.equal(propAt(decor, 3 * 16 + 5, 2 * 16 + 9, 16).kind, 'barricade');
  assert.equal(propAt(decor, 0, 0, 16), null);
  assert.equal(propAt(null, 0, 0, 16), null);
});

test('splinters fan back toward the shooter; heavy hits make more', () => {
  const back = Math.PI; // bullet went +x
  const b = woodBurst(back, seq());
  assert.ok(b.splinters.length >= 8 && b.chunks.length >= 2 && b.dust.length === 4);
  assert.ok(b.splinters.filter((p) => p.vx < 0).length >= b.splinters.length * 0.7);
  assert.ok(b.splinters.every((p) => SPLINTER_COLORS.includes(p.color)));
  assert.ok(woodBurst(back, seq(), true).splinters.length > b.splinters.length);
  assert.ok(b.chunks.every((p) => p.size === 2) && b.dust.every((p) => p.fade && p.gravity < 0));
});

test('burst is deterministic for the same random source', () => {
  assert.deepEqual(woodBurst(1, seq()), woodBurst(1, seq()));
  assert.equal(WOOD_FLASH.length, 2);
});
