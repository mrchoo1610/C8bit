import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, setFloor, update } from '../../src/core/game-state.js';
import { advanceFloor } from '../../src/core/floor-flow.js';
import { captureFloorEntry, restoreFloorEntry } from '../../src/core/floor-snapshot.js';
import { livingMates } from '../../src/core/ai-team.js';

const idle = { moveX: 0, moveY: 0, aimX: 0, aimY: 0, fire: false, reload: false, interact: false, flash: false, swap: false, walk: false, teamCmd: false, weaponSelect: -1 };

test('restoring the floor-entry snapshot rolls back damage, ammo, stats and enemies but keeps the clock', () => {
  const g = createGame(1234);
  advanceFloor(g);
  const snap = captureFloorEntry(g);
  const enemies = g.actors.filter((a) => a.role === 'enemy').length;
  // mess the floor up
  g.player.hp = 5;
  g.player.weapon.mag = 0;
  g.flashbangs = 0;
  g.stats.kills = 9;
  g.stats.shots = 20;
  g.roster[0].dead = true;
  g.actors.find((a) => a.role === 'enemy').alive = false;
  for (let i = 0; i < 10; i++) update(g, 1 / 60, idle);
  const clock = g.stats.timeSec;
  restoreFloorEntry(g, snap);
  assert.equal(g.floorIndex, 1);
  assert.equal(g.player.hp, snap.player.hp);
  assert.equal(g.player.weapon, g.player.weapons[g.player.weaponIndex]);
  assert.equal(g.player.weapon.mag, snap.player.weapon.mag);
  assert.equal(g.flashbangs, snap.flashbangs);
  assert.equal(g.stats.kills, snap.stats.kills);
  assert.equal(g.stats.timeSec, clock);
  assert.equal(g.roster[0].dead, false);
  assert.equal(g.actors.filter((a) => a.role === 'enemy' && a.alive).length, enemies);
  assert.equal(livingMates(g).length, g.roster.filter((r) => !r.dead).length);
  assert.equal(g.phase, 'playing');
});

test('the snapshot is independent of later changes', () => {
  const g = createGame(7);
  const snap = captureFloorEntry(g);
  g.player.hp = 1;
  g.player.weapon.mag = 0;
  assert.notEqual(snap.player.hp, 1);
  setFloor(g, 2);
  restoreFloorEntry(g, snap);
  assert.equal(g.floorIndex, 0);
  assert.equal(g.player.hp, snap.player.hp);
});

test('repeated restarts restore the actual entry stock, including zero and floor rewards', () => {
  const g = createGame(1);
  function checkRestarts(stock) {
    assert.equal(g.frags, stock);
    const snap = captureFloorEntry(g);
    for (let i = 1; i <= 2; i++) {
      g.frags = stock ? 0 : 1;
      g.stats.timeSec += 5;
      const elapsed = g.stats.timeSec;
      restoreFloorEntry(g, snap);
      assert.equal(g.frags, stock);
      assert.equal(g.stats.timeSec, elapsed);
    }
  }
  checkRestarts(1);
  advanceFloor(g);
  checkRestarts(2);
  g.frags = 0;
  checkRestarts(0);
});
