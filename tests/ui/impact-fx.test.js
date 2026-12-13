import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addImpact, clearImpacts, createImpacts, IMPACT_COLORS, IMPACT_SHAPES, IMPACT_TTL, impactFrame, sparkVelocity, tickImpacts,
} from '../../src/ui/impact-fx.js';
import { addTrail, collectArrivals, createTrails, flightTime, tickTrails } from '../../src/ui/bullet-trails.js';

test('flash plays frames 0,1,2 then ends', () => {
  const im = createImpacts(2);
  const p = addImpact(im, 10, 10, 0);
  const seen = [];
  for (let t = 0; t < IMPACT_TTL + 0.05; t += 0.01) { seen.push(impactFrame(p)); tickImpacts(im, 0.01); }
  assert.deepEqual([...new Set(seen)], [0, 1, 2, -1]);
});

test('shapes use only known colours', () => {
  assert.equal(IMPACT_SHAPES.length, 3);
  for (const f of IMPACT_SHAPES) for (const [, , c] of f) assert.ok(c >= 0 && c < IMPACT_COLORS.length);
});

test('sparks fan back toward the shooter', () => {
  const back = Math.PI; // bullet travelled +x, so sparks go -x
  for (let i = 0; i < 6; i++) assert.ok(sparkVelocity(back, i, 6, 70, 0.5).vx < 0);
});

test('pool evicts oldest and clears', () => {
  const im = createImpacts(2);
  const a = addImpact(im, 0, 0, 0);
  addImpact(im, 1, 0, 0);
  assert.equal(addImpact(im, 2, 0, 0), a);
  clearImpacts(im);
  assert.equal(impactFrame(a), -1);
});

test('arrival fires once per trail, when the visible bullet arrives', () => {
  const tr = createTrails(4);
  const wall = addTrail(tr, 0, 0, 140, 0, 'carbine', 1, true);
  addTrail(tr, 0, 0, 140, 0, 'carbine', 2, false);
  const hits = [];
  tickTrails(tr, flightTime(wall) / 2);
  collectArrivals(tr, (t) => t.wall && hits.push(t));
  assert.equal(hits.length, 0);
  tickTrails(tr, flightTime(wall));
  collectArrivals(tr, (t) => t.wall && hits.push(t));
  collectArrivals(tr, (t) => t.wall && hits.push(t));
  assert.deepEqual(hits, [wall]);
});
