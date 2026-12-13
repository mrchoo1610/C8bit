import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { createGame, isActorVisible, update } from '../../src/core/game-state.js';
import { createActor } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createMateAi } from '../../src/core/ai-team.js';
import { createEnemyAi } from '../../src/core/ai-enemy.js';
import { clockHour, isEnemyRevealed, updateIntel } from '../../src/core/intel.js';
import { TUNING } from '../../src/core/tuning.js';

const DT = 1 / 60;
const run = (s, steps, input = {}) => {
  for (let i = 0; i < steps; i++) {
    s.events.length = 0;
    update(s, DT, input);
  }
};

/** Walled arena with the player (facing +x), optional mates and enemies (tile coords). */
function arena({ w = 40, h = 12, player = [5, 5], mates = [], enemies = [], walls = [] } = {}) {
  const s = createGame(1);
  const g = new Grid(w, h, TILE.FLOOR);
  for (let i = 0; i < w; i++) { g.set(i, 0, TILE.WALL); g.set(i, h - 1, TILE.WALL); }
  for (let j = 0; j < h; j++) { g.set(0, j, TILE.WALL); g.set(w - 1, j, TILE.WALL); }
  for (const [x, y] of walls) g.set(x, y, TILE.WALL);
  s.grid = g;
  s.floor = { rooms: [], enemySpawns: [], hostageSpawns: [], start: { x: 5, y: 5 } };
  s.hostages = [];
  s.noises = [];
  s.floorAnnounced = true;
  s.player.x = tileCenter(player[0]);
  s.player.y = tileCenter(player[1]);
  s.player.angle = 0;
  s.actors = [s.player];
  mates.forEach(([x, y], i) => {
    const m = createActor({ id: `mate${i}`, team: 'swat', role: 'mate', x: tileCenter(x), y: tileCenter(y), weapon: createWeapon('carbine') });
    m.name = `ALPHA-${i + 2}`;
    m.ai = createMateAi(i);
    s.actors.push(m);
  });
  enemies.forEach(([x, y], i) => {
    const e = createActor({ id: `e${i}`, team: 'terror', role: 'enemy', x: tileCenter(x), y: tileCenter(y), angle: Math.PI, weapon: createWeapon('ak') });
    e.ai = createEnemyAi(s, e, { chance: () => false, range: () => 0 });
    s.actors.push(e);
  });
  return s;
}

const enemy = (s, i = 0) => s.actors.find((a) => a.id === `e${i}`);

test('an enemy firing at the player is revealed for revealOnFire, even outside the player view', () => {
  const s = arena({ enemies: [[16, 5]] });
  s.player.angle = Math.PI; // facing away: the enemy at +x is behind the player
  const e = enemy(s);
  e.ai.state = 'engage';
  e.ai.targetId = 'player';
  e.ai.alerted = true;
  let revealedAfterShot = false;
  for (let i = 0; i < 240 && !revealedAfterShot; i++) {
    s.events.length = 0;
    update(s, DT, {});
    if (s.events.some((ev) => ev.type === 'shot' && ev.shooter === 'e0')) {
      assert.ok(isEnemyRevealed(s, e));
      assert.ok(Math.abs(e.revealed - TUNING.revealOnFire) < 0.05);
      assert.ok(!isActorVisible(s, e), 'shooter is outside the player visibility');
      revealedAfterShot = true;
    }
  }
  assert.ok(revealedAfterShot, 'enemy fired a shot');
});

test('a stray enemy shot with no SWAT target does not reveal the shooter', () => {
  const s = arena({ enemies: [[12, 5]] });
  const e = enemy(s);
  s.events.push({ type: 'shot', shooter: 'e0', x: e.x, y: e.y, angle: 0, weapon: 'ak' });
  e.ai.state = 'patrol';
  e.ai.targetId = null;
  updateIntel(s, DT);
  assert.equal(e.revealed, 0);
});

test('a mate seeing an enemy reveals it, emits one callout and refreshes while seen', () => {
  const s = arena({ mates: [[6, 5]], enemies: [[14, 5]] });
  const e = enemy(s);
  e.ai.state = 'idle';
  e.stunned = 100; // harmless
  s.actors.find((a) => a.id === 'mate0').stunned = 0;
  updateIntel(s, DT);
  assert.ok(Math.abs(e.revealed - TUNING.revealOnSpot) < 1e-9);
  assert.equal(s.events.filter((ev) => ev.type === 'callout').length, 1);
  assert.equal(s.messages.length, 1);
  assert.match(s.messages[0].text, /^ALPHA-2: ĐỊCH HƯỚNG 12 GIỜ$/);
  for (let i = 0; i < 60; i++) updateIntel(s, DT); // keeps seeing it: refreshed to full, no new callout
  assert.equal(s.events.filter((ev) => ev.type === 'callout').length, 1);
  assert.ok(Math.abs(e.revealed - TUNING.revealOnSpot) < 1e-9);
});

test('a mate behind a wall does not reveal', () => {
  const s = arena({ mates: [[6, 5]], enemies: [[14, 5]], walls: [[10, 4], [10, 5], [10, 6]] });
  updateIntel(s, DT);
  assert.equal(enemy(s).revealed, 0);
});

test('the reveal expires into a last-known marker, which then expires', () => {
  const s = arena({ enemies: [[20, 5]] });
  const e = enemy(s);
  e.revealed = 0.1;
  updateIntel(s, 0.05);
  assert.ok(isEnemyRevealed(s, e));
  updateIntel(s, 0.06);
  assert.ok(!isEnemyRevealed(s, e));
  assert.equal(s.intel.lastKnown.length, 1);
  assert.equal(s.intel.lastKnown[0].id, 'e0');
  assert.equal(s.intel.lastKnown[0].x, e.x);
  updateIntel(s, TUNING.lastKnownTtl - 0.1);
  assert.equal(s.intel.lastKnown.length, 1);
  updateIntel(s, 0.2);
  assert.equal(s.intel.lastKnown.length, 0);
});

test('killing an enemy clears its reveal and markers', () => {
  const s = arena({ enemies: [[20, 5], [22, 5]] });
  const a = enemy(s, 0);
  const b = enemy(s, 1);
  a.revealed = 2;
  b.revealed = 0.01;
  updateIntel(s, 0.02); // b -> marker
  assert.equal(s.intel.lastKnown.length, 1);
  a.alive = false;
  b.alive = false;
  updateIntel(s, DT);
  assert.equal(a.revealed, 0);
  assert.equal(s.intel.lastKnown.length, 0);
});

test('clock direction: ahead 12, right 3, behind 6, left 9 (relative to facing)', () => {
  const p = { x: 100, y: 100, angle: 0 };
  assert.equal(clockHour(p, 200, 100), 12);
  assert.equal(clockHour(p, 100, 200), 3);
  assert.equal(clockHour(p, 0, 100), 6);
  assert.equal(clockHour(p, 100, 0), 9);
  const q = { x: 100, y: 100, angle: Math.PI / 2 }; // facing down: right is -x
  assert.equal(clockHour(q, 100, 200), 12);
  assert.equal(clockHour(q, 0, 100), 3);
});

test('callout messages are throttled to one per 2 s but every first spot emits an event', () => {
  const s = arena({ mates: [[6, 5]], enemies: [[14, 5], [15, 6]] });
  updateIntel(s, DT);
  assert.equal(s.events.filter((ev) => ev.type === 'callout').length, 2);
  assert.equal(s.messages.length, 1);
  for (const e of s.actors.filter((a) => a.role === 'enemy')) e.revealed = 0;
  updateIntel(s, 1.0); // still within the 2 s gap
  assert.equal(s.messages.length, 1);
  for (const e of s.actors.filter((a) => a.role === 'enemy')) e.revealed = 0;
  updateIntel(s, 1.5); // gap over
  assert.equal(s.messages.length, 2);
});
