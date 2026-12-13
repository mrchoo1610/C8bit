import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { createGame, update } from '../../src/core/game-state.js';
import { createActor } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createRng } from '../../src/core/rng.js';
import { createEnemyAi, updateEnemy } from '../../src/core/ai-enemy.js';
import { carriesFrag, fragGate, holdForFrag, tryThrowFrag, updateCoverTime } from '../../src/core/ai-frag.js';
import { TUNING } from '../../src/core/tuning.js';

const DT = 1 / 60;
const c = tileCenter;

function arena() {
  const s = createGame(1);
  const g = new Grid(30, 11, TILE.FLOOR);
  for (let i = 0; i < 30; i++) { g.set(i, 0, TILE.WALL); g.set(i, 10, TILE.WALL); }
  for (let j = 0; j < 11; j++) { g.set(0, j, TILE.WALL); g.set(29, j, TILE.WALL); }
  s.grid = g;
  s.floor = { rooms: [] };
  s.hostages = [];
  s.noises = [];
  s.grenades = [];
  s.player.x = c(14);
  s.player.y = c(5);
  s.actors = [s.player];
  s.events.length = 0;
  return s;
}
/** Enemy at tile 8 that has camped-out knowledge of the player 6 tiles away. */
function setup(over = {}) {
  const s = arena();
  const e = createActor({ id: 'e1', team: 'terror', role: 'enemy', x: c(8), y: c(5), angle: 0, weapon: createWeapon('ak') });
  e.ai = createEnemyAi(s, e, { ...createRng(9), chance: () => false });
  s.actors.push(e);
  Object.assign(e.ai, { frags: 1, coverTime: 3, lastKnown: { x: c(14), y: c(5) }, state: 'engage', targetId: 'player' }, over);
  return { s, e, ai: e.ai };
}

test('all gates open: the enemy may throw', () => {
  const { s, e, ai } = setup();
  assert.equal(fragGate(s, e, ai), null);
});

test('gate: needs a frag', () => {
  const { s, e, ai } = setup({ frags: 0 });
  assert.equal(fragGate(s, e, ai), 'noFrag');
  assert.equal(tryThrowFrag(s, e, ai), false);
});

test('gate: global 12 s cooldown between enemy frags, counts down', () => {
  const { s, e, ai } = setup();
  assert.equal(tryThrowFrag(s, e, ai), true);
  assert.equal(s.fragCooldown, 12);
  s.player.hp = 1e9; // survive the blast so the clock keeps running
  ai.frags = 1;
  ai.coverTime = 3;
  assert.equal(fragGate(s, e, ai), 'cooldown');
  for (let i = 0; i < 12 * 60 + 2; i++) update(s, DT, {});
  assert.equal(s.fragCooldown, 0);
});

test('gate: target must be out of the line of fire for 2.5 s', () => {
  const { s, e, ai } = setup({ coverTime: 2.4 });
  assert.equal(fragGate(s, e, ai), 'coverTime');
  ai.coverTime = 2.5;
  assert.equal(fragGate(s, e, ai), null);
});

test('cover time grows only while a wall / cover shields a visible target and resets in the open', () => {
  const { s, e, ai } = setup({ coverTime: 0 });
  s.grid.set(11, 5, TILE.COVER);
  updateCoverTime(s, e, ai, s.player, 1);
  updateCoverTime(s, e, ai, s.player, 1);
  assert.equal(ai.coverTime, 2);
  updateCoverTime(s, e, ai, null, 1); // lost sight: unchanged
  assert.equal(ai.coverTime, 2);
  s.grid.set(11, 5, TILE.FLOOR);
  updateCoverTime(s, e, ai, s.player, 1);
  assert.equal(ai.coverTime, 0);
});

test('gate: distance 3-7 tiles to the last known position', () => {
  const { s, e, ai } = setup();
  ai.lastKnown = { x: c(8 + 2), y: c(5) };
  assert.equal(fragGate(s, e, ai), 'distance');
  ai.lastKnown = { x: c(8 + 8), y: c(5) };
  assert.equal(fragGate(s, e, ai), 'distance');
  ai.lastKnown = { x: c(8 + 7), y: c(5) };
  assert.equal(fragGate(s, e, ai), null);
});

test('gate: no other enemy within 2.5 tiles of the target', () => {
  const { s, e, ai } = setup();
  const buddy = createActor({ id: 'e2', team: 'terror', role: 'enemy', x: c(15), y: c(6), weapon: createWeapon('ak') });
  s.actors.push(buddy);
  assert.equal(fragGate(s, e, ai), 'allies');
  buddy.x = c(18);
  assert.equal(fragGate(s, e, ai), null);
  buddy.x = c(15);
  buddy.alive = false;
  assert.equal(fragGate(s, e, ai), null);
});

test('gate: never throws a grenade that would land inside its own blast radius', () => {
  const { s, e, ai } = setup();
  s.grid.set(10, 5, TILE.WALL); // grenade stops 1.5 tiles away
  assert.equal(fragGate(s, e, ai), 'selfSafe');
});

test('gate: needs a known target position', () => {
  const { s, e, ai } = setup({ lastKnown: null });
  assert.equal(fragGate(s, e, ai), 'noTarget');
});

test('the throw consumes the enemy frag, targets the last known position and is a terror frag', () => {
  const { s, e, ai } = setup();
  assert.equal(tryThrowFrag(s, e, ai), true);
  assert.equal(ai.frags, 0);
  assert.equal(s.frags, 1); // the player stock is untouched
  const ev = s.events.find((x) => x.type === 'fragThrown');
  assert.equal(ev.team, 'terror');
  assert.ok(Math.abs(ev.tx - c(14)) < 1);
});

test('carry chance: floors 1-2 never, later floors seeded and deterministic, ~35 percent', () => {
  const s = createGame(7);
  const mk = (i) => createActor({ id: `e${s.floorIndex}-${i}`, team: 'terror', role: 'enemy', x: 0, y: 0 });
  s.floorIndex = 1;
  assert.equal(Array.from({ length: 40 }, (_, i) => carriesFrag(s, mk(i))).filter(Boolean).length, 0);
  s.floorIndex = 2;
  const a = Array.from({ length: 400 }, (_, i) => carriesFrag(s, mk(i)));
  const b = Array.from({ length: 400 }, (_, i) => carriesFrag(s, mk(i)));
  assert.deepEqual(a, b);
  const share = a.filter(Boolean).length / 400;
  assert.ok(share > 0.28 && share < 0.42, `share ${share}`);
  assert.ok(TUNING.fragCarryChance === 0.35);
});

test('a frag carrier waits for the throw window instead of advancing, then gives up', () => {
  const { ai } = setup({ coverTime: 0 });
  assert.equal(holdForFrag(ai), true);
  ai.coverTime = 3.4;
  assert.equal(holdForFrag(ai), true);
  ai.coverTime = 3.5;
  assert.equal(holdForFrag(ai), false);
  ai.coverTime = 0;
  ai.frags = 0;
  assert.equal(holdForFrag(ai), false);
});

test('engage integration: a target camping behind cover draws a frag after ~2.5 s', () => {
  const { s, e, ai } = setup({ coverTime: 0 });
  e.angle = 0;
  s.grid.set(12, 4, TILE.COVER); s.grid.set(12, 5, TILE.COVER); s.grid.set(12, 6, TILE.COVER);
  s.player.hp = 100;
  s.player.x = c(14);
  let thrown = null;
  for (let i = 0; i < 6 * 60 && !thrown; i++) {
    updateEnemy(s, e, DT, s.rng);
    thrown = s.events.find((x) => x.type === 'fragThrown');
    s.player.hp = 100;
  }
  assert.ok(thrown, 'enemy threw');
  assert.equal(ai.frags, 0);
  assert.ok(Math.abs(e.x - c(8)) < 4, 'stayed put while waiting');
});
