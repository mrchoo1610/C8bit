import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addTrail, clearTrails, createTrails, flightTime, forEachSmoke, forEachStreak, headDistance,
  liveTrails, styleOf, tickTrails, trailDone, TRAIL_STYLES,
} from '../../src/ui/bullet-trails.js';

const smoke = (t) => { const out = []; forEachSmoke(t, (x, y, size, a) => out.push({ x, y, size, a })); return out; };
const streak = (t) => { const out = []; forEachStreak(t, (x, y, c) => out.push({ x, y, c })); return out; };

test('head travels from muzzle to impact, then the streak disappears', () => {
  const tr = createTrails(4);
  const t = addTrail(tr, 0, 0, 140, 0, 'carbine', 1);
  assert.equal(headDistance(t), 0);
  tickTrails(tr, flightTime(t) / 2);
  assert.ok(Math.abs(headDistance(t) - 70) < 1e-6);
  assert.equal(streak(t)[0].c, TRAIL_STYLES.carbine.core);
  tickTrails(tr, flightTime(t));
  assert.equal(headDistance(t), null);
  assert.equal(streak(t).length, 0);
});

test('smoke is only laid behind the head and fades out', () => {
  const tr = createTrails(4);
  const t = addTrail(tr, 0, 0, 140, 0, 'carbine', 7);
  tickTrails(tr, flightTime(t) / 2);
  const half = smoke(t);
  assert.ok(half.length > 0);
  assert.ok(half.every((p) => p.x <= 71 + 2));
  tickTrails(tr, flightTime(t));
  const full = smoke(t).length;
  assert.ok(full > half.length);
  const a1 = smoke(t).reduce((s, p) => s + p.a, 0) / full;
  tickTrails(tr, 0.3);
  const later = smoke(t);
  const a2 = later.reduce((s, p) => s + p.a, 0) / later.length;
  assert.ok(a2 < a1);
  assert.ok(later.some((p) => p.y < 0), 'smoke drifts upward');
});

test('trail ends after flight + smoke life and frees its slot', () => {
  const tr = createTrails(4);
  const t = addTrail(tr, 0, 0, 50, 0, 'pistol');
  tickTrails(tr, flightTime(t) + styleOf('pistol').smoke + 0.01);
  assert.ok(trailDone(t));
  assert.equal(liveTrails(tr), 0);
});

test('pool evicts the oldest trail when full', () => {
  const tr = createTrails(2);
  const a = addTrail(tr, 0, 0, 10, 0, 'ak');
  addTrail(tr, 0, 0, 20, 0, 'ak');
  const c = addTrail(tr, 0, 0, 30, 0, 'ak');
  assert.equal(a, c);
  assert.equal(c.len, 30);
  assert.equal(liveTrails(tr), 2);
  clearTrails(tr);
  assert.equal(liveTrails(tr), 0);
});

test('weapons look different and unknown weapons fall back to carbine', () => {
  assert.ok(styleOf('ak').smoke > styleOf('pistol').smoke);
  assert.ok(styleOf('ak').head > styleOf('pistol').head);
  assert.equal(styleOf('nope'), TRAIL_STYLES.carbine);
});

test('smoke jitter is deterministic per seed', () => {
  const mk = (seed) => { const tr = createTrails(1); const t = addTrail(tr, 0, 0, 100, 0, 'carbine', seed); tickTrails(tr, 0.2); return smoke(t); };
  assert.deepEqual(mk(5), mk(5));
  assert.notDeepEqual(mk(5), mk(6));
});
