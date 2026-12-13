import test from 'node:test';
import assert from 'node:assert/strict';
import { PARTICLE_CAP, createParticles, liveCount, particleAlpha, spawnParticle, tickParticles } from '../../src/ui/particles.js';
import { CASING_FLYING_MAX, createFlyingCasings, ejectCasing, stepCasing, stepCasings } from '../../src/ui/casings.js';

test('particle pool: global cap 200, never grows, oldest evicted first', () => {
  const ps = createParticles();
  assert.equal(PARTICLE_CAP, 200);
  for (let i = 0; i < 500; i++) spawnParticle(ps, i, 0, 0, 0, 10, '#fff');
  assert.equal(ps.items.length, 200);
  assert.equal(liveCount(ps), 200);
  const xs = ps.items.map((p) => p.x);
  assert.ok(Math.min(...xs) >= 300, 'only the newest 200 remain');
  assert.equal(Math.max(...xs), 499);
});

test('eviction order: the first particle spawned is the first overwritten', () => {
  const ps = createParticles(3);
  for (const x of [1, 2, 3]) spawnParticle(ps, x, 0, 0, 0, 1, '#fff');
  spawnParticle(ps, 4, 0, 0, 0, 1, '#fff');
  assert.deepEqual(ps.items.map((p) => p.x), [4, 2, 3]);
  spawnParticle(ps, 5, 0, 0, 0, 1, '#fff');
  assert.deepEqual(ps.items.map((p) => p.x), [4, 5, 3]);
});

test('particles expire after their ttl and dust fades linearly', () => {
  const ps = createParticles(4);
  const dust = spawnParticle(ps, 0, 0, 0, 0, 0.3, '#bbb', 4, 0, true);
  spawnParticle(ps, 0, 0, 0, 0, 0.1, '#fff');
  tickParticles(ps, 0.15);
  assert.equal(liveCount(ps), 1);
  assert.ok(Math.abs(particleAlpha(dust) - 0.5) < 1e-9);
  tickParticles(ps, 0.2);
  assert.equal(liveCount(ps), 0);
});

test('casing: lands, bounces once (tiny hop), then settles and is handed to the floor', () => {
  const fc = createFlyingCasings();
  const c = ejectCasing(fc, 100, 50, 0, 0.5, 0.5, 0.2);
  let t = 0;
  let landed = false;
  let hopped = false;
  let peakAfterBounce = 0;
  while (t < 2) {
    const done = stepCasing(c, 1 / 60);
    t += 1 / 60;
    if (c.bounces === 1) {
      landed = true;
      peakAfterBounce = Math.max(peakAfterBounce, c.h);
      if (c.h > 0) hopped = true;
    }
    if (done) break;
  }
  assert.ok(landed && hopped, 'bounced once');
  assert.ok(peakAfterBounce > 0 && peakAfterBounce < 3, `tiny hop (${peakAfterBounce.toFixed(2)} px)`);
  assert.equal(c.bounces, 1, 'only one bounce');
  assert.ok(t < 1, `settles within a second (${t.toFixed(2)})`);
  assert.equal(c.h, 0);
});

test('settled casings go to the sink once, flying ones are removed in place; flying count is capped', () => {
  const fc = createFlyingCasings();
  for (let i = 0; i < CASING_FLYING_MAX + 10; i++) ejectCasing(fc, i, 0, 0, 0.5, 0.5, 0.5);
  assert.equal(fc.list.length, CASING_FLYING_MAX);
  const rested = [];
  const sink = { add: (c) => rested.push(c) };
  for (let i = 0; i < 120; i++) stepCasings(fc, 1 / 60, sink);
  assert.equal(fc.list.length, 0);
  assert.equal(rested.length, CASING_FLYING_MAX);
  assert.ok(rested.every((c) => Number.isInteger(c.x) && Number.isInteger(c.y)));
});
