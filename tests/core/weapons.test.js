import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, canFire, consumeShot, createWeapon, startReload, tickWeapon, triggerWants } from '../../src/core/weapons.js';

test('createWeapon starts full', () => {
  const w = createWeapon('carbine');
  assert.equal(w.mag, 30);
  assert.equal(w.reserve, 120);
  assert.equal(canFire(w), true);
  assert.throws(() => createWeapon('nope'));
});

test('fire decrements the magazine and starts the cooldown', () => {
  const w = createWeapon('carbine');
  assert.equal(consumeShot(w), true);
  assert.equal(w.mag, 29);
  assert.ok(Math.abs(w.cooldown - 60 / 600) < 1e-9);
  assert.equal(canFire(w), false);
  assert.equal(consumeShot(w), false);
  assert.equal(w.mag, 29);
  tickWeapon(w, 0.11);
  assert.equal(canFire(w), true);
});

test('cannot fire during reload', () => {
  const w = createWeapon('pistol');
  w.mag = 5;
  assert.equal(startReload(w), true);
  assert.equal(canFire(w), false);
  assert.equal(consumeShot(w), false);
  tickWeapon(w, WEAPONS.pistol.reload + 0.01);
  assert.equal(canFire(w), true);
  assert.equal(w.mag, 15);
});

test('reload moves rounds from reserve', () => {
  const w = createWeapon('carbine');
  w.mag = 10;
  startReload(w);
  assert.equal(tickWeapon(w, 1), false);
  assert.equal(tickWeapon(w, 1.3), true);
  assert.equal(w.mag, 30);
  assert.equal(w.reserve, 100);
});

test('reload with low reserve moves only what is left', () => {
  const w = createWeapon('carbine');
  w.mag = 5;
  w.reserve = 8;
  startReload(w);
  tickWeapon(w, 3);
  assert.equal(w.mag, 13);
  assert.equal(w.reserve, 0);
});

test('reload refused with full mag, empty reserve, or already reloading', () => {
  const w = createWeapon('carbine');
  assert.equal(startReload(w), false);
  w.mag = 1;
  w.reserve = 0;
  assert.equal(startReload(w), false);
  w.reserve = 10;
  assert.equal(startReload(w), true);
  assert.equal(startReload(w), false);
});

test('auto weapons fire while held, semi-auto needs a new press', () => {
  const carbine = createWeapon('carbine');
  const pistol = createWeapon('pistol');
  assert.equal(triggerWants(carbine, true, true), true);
  assert.equal(triggerWants(pistol, true, true), false);
  assert.equal(triggerWants(pistol, true, false), true);
  assert.equal(triggerWants(pistol, false, false), false);
});
