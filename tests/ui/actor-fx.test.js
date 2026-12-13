import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLINCH_SEC, RECOIL_SEC, createActorFx, flinchFrame, flinchKnock, fxHit, fxShot, fxTick, recoilOffset, reloadFrame,
} from '../../src/ui/actor-fx.js';
import { WEAPONS } from '../../src/core/weapons.js';
import { DIR } from '../../src/ui/pixel/direction.js';

test('reloadFrame: 3 frames across the reload, -1 when not reloading', () => {
  const total = WEAPONS.carbine.reload;
  assert.equal(reloadFrame(0, total), -1);
  assert.equal(reloadFrame(-1, total), -1);
  assert.equal(reloadFrame(total, total), 0); // just started
  assert.equal(reloadFrame(total * 0.9, total), 0);
  assert.equal(reloadFrame(total * 0.5, total), 1);
  assert.equal(reloadFrame(total * 0.2, total), 2);
  assert.equal(reloadFrame(0.001, total), 2);
  const seq = [];
  for (let t = total; t > 0; t -= 0.05) seq.push(reloadFrame(t, total));
  assert.deepEqual([...new Set(seq)], [0, 1, 2]);
  assert.ok(seq.every((f, i) => i === 0 || f >= seq[i - 1]), 'monotonic');
  assert.equal(reloadFrame(1, 0), -1);
});

test('flinch: ~120 ms, 2 frames, knock-back on the first only, entry removed after', () => {
  assert.ok(Math.abs(FLINCH_SEC - 0.12) < 1e-9);
  assert.equal(flinchFrame(0), -1);
  assert.equal(flinchFrame(FLINCH_SEC), 0);
  assert.equal(flinchFrame(FLINCH_SEC * 0.4), 1);
  assert.equal(flinchKnock(FLINCH_SEC), 1);
  assert.equal(flinchKnock(FLINCH_SEC * 0.4), 0);
  const fx = createActorFx();
  fxHit(fx, 'e1', 30, 5); // shooter to the west of the target: knocked east
  const e = fx.get('e1');
  assert.deepEqual([e.kx, e.ky], [1, 0]);
  fxHit(fx, 'e1', -2, -40);
  assert.deepEqual([e.kx, e.ky], [0, -1]);
  fxTick(fx, 0.05);
  assert.equal(flinchFrame(fx.get('e1').flinch), 0);
  fxTick(fx, 0.05);
  assert.equal(flinchFrame(fx.get('e1').flinch), 1);
  fxTick(fx, 0.05);
  assert.equal(fx.size, 0, 'finished entries are dropped');
});

test('recoil: 1 px kick against the facing for RECOIL_SEC', () => {
  const out = { x: 9, y: 9 };
  assert.deepEqual(recoilOffset(DIR.E, RECOIL_SEC, out), { x: -1, y: 0 });
  assert.deepEqual(recoilOffset(DIR.W, RECOIL_SEC, out), { x: 1, y: 0 });
  assert.deepEqual(recoilOffset(DIR.S, RECOIL_SEC, out), { x: 0, y: -1 });
  assert.deepEqual(recoilOffset(DIR.N, RECOIL_SEC, out), { x: 0, y: 1 });
  for (let d = 0; d < 8; d++) {
    const o = recoilOffset(d, RECOIL_SEC, { x: 0, y: 0 });
    assert.equal(Math.abs(o.x) + Math.abs(o.y), 1);
  }
  assert.deepEqual(recoilOffset(DIR.E, 0, out), { x: 0, y: 0 });
  const fx = createActorFx();
  fxShot(fx, 'p');
  assert.equal(fx.get('p').recoil, RECOIL_SEC);
  fxTick(fx, RECOIL_SEC + 0.001);
  assert.equal(fx.size, 0);
});
