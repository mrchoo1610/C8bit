import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { Grid, tileCenter, worldToTile } from '../../src/core/grid.js';
import { createGame, update } from '../../src/core/game-state.js';
import { createActor, createHostage } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createRng } from '../../src/core/rng.js';
import { alertAt, isLineOfFireClear, NOISE_RADIUS } from '../../src/core/combat.js';
import { createEnemyAi, updateEnemy } from '../../src/core/ai-enemy.js';

const DT = 1 / 60;

/** Walled w x h arena; player at tile (px,py); one enemy (non-holder) at tile (ex,ey) facing +x. */
function setup({ w = 20, h = 10, ex = 3, ey = 5, px = 10, py = 5, holder = false } = {}) {
  const s = createGame(1);
  const g = new Grid(w, h, TILE.FLOOR);
  for (let i = 0; i < w; i++) { g.set(i, 0, TILE.WALL); g.set(i, h - 1, TILE.WALL); }
  for (let j = 0; j < h; j++) { g.set(0, j, TILE.WALL); g.set(w - 1, j, TILE.WALL); }
  s.grid = g;
  s.floor = { rooms: [] };
  s.hostages = [];
  s.noises = [];
  s.player.x = tileCenter(px);
  s.player.y = tileCenter(py);
  const e = createActor({ id: 'e', team: 'terror', role: 'enemy', x: tileCenter(ex), y: tileCenter(ey), angle: 0, weapon: createWeapon('ak') });
  s.actors = [s.player, e];
  const rng = holder ? { ...createRng(9), chance: () => true } : { ...createRng(9), chance: () => false };
  e.ai = createEnemyAi(s, e, rng);
  return { s, e };
}

const run = (s, steps, input = {}) => {
  for (let i = 0; i < steps; i++) update(s, DT, input);
};
const shots = (s, id = 'e') => s.events.filter((ev) => ev.type === 'shot' && ev.shooter === id).length;

test('notices the player inside the cone with line of sight', () => {
  const { s, e } = setup();
  run(s, 2);
  assert.equal(e.ai.state, 'engage');
  assert.ok(s.events.some((ev) => ev.type === 'spotted' && ev.enemy === 'e'));
});

test('does not notice through a wall', () => {
  const { s, e } = setup();
  for (let y = 1; y < 9; y++) s.grid.set(6, y, TILE.WALL);
  run(s, 60);
  assert.notEqual(e.ai.state, 'engage');
});

test('does not notice a target behind it (outside the 120 degree cone) unless very close', () => {
  const { s, e } = setup({ ex: 12, px: 6 });
  e.ai.lookTimer = 1e9; // keep facing +x
  run(s, 30);
  assert.notEqual(e.ai.state, 'engage');
  s.player.x = e.x - 1.5 * 32; // within 2 tiles: always noticed
  s.player.y = e.y;
  run(s, 2);
  assert.equal(e.ai.state, 'engage');
});

test('does not fire before the reaction delay, fires after it', () => {
  const { s, e } = setup();
  run(s, Math.floor(0.38 / DT)); // < 0.4 s
  assert.equal(e.ai.state, 'engage');
  assert.equal(shots(s), 0);
  run(s, Math.floor(1.2 / DT));
  assert.ok(shots(s) > 0, 'fires once reaction (<=0.7 s) has passed');
});

test('fires in bursts of 3-5 with pauses', () => {
  const { s } = setup({ px: 7 });
  s.player.hp = 1e9;
  s.player.maxHp = 1e9;
  const times = [];
  for (let i = 0; i < 6 * 60; i++) {
    const before = s.events.length;
    update(s, DT, {});
    if (s.events.slice(before).some((ev) => ev.type === 'shot' && ev.shooter === 'e')) times.push(i * DT);
  }
  assert.ok(times.length >= 6);
  const gaps = times.slice(1).map((t, i) => t - times[i]);
  assert.ok(gaps.some((g) => g >= 0.35), 'has pauses between bursts');
  assert.ok(gaps.some((g) => g < 0.2), 'has fast shots inside a burst');
});

test('holds fire when a hostage or teammate is on the line of fire', () => {
  const { s, e } = setup({ px: 10 });
  s.hostages = [createHostage({ id: 'h', x: tileCenter(6), y: tileCenter(5) })];
  assert.equal(isLineOfFireClear(s, e, s.player.x, s.player.y), false);
  s.hostages[0].y += 40; // out of the way
  assert.equal(isLineOfFireClear(s, e, s.player.x, s.player.y), true);
  const mate = createActor({ id: 'm', team: 'terror', role: 'enemy', x: tileCenter(6), y: tileCenter(5) });
  s.actors.push(mate);
  assert.equal(isLineOfFireClear(s, e, s.player.x, s.player.y), false);
  s.actors.pop();
  s.grid.set(7, 5, TILE.COVER); // cover blocks bullets too
  assert.equal(isLineOfFireClear(s, e, s.player.x, s.player.y), false);
});

test('never shoots a hostage standing in front of it while engaging', () => {
  const { s } = setup({ px: 10 });
  s.player.hp = s.player.maxHp = 1e9;
  s.hostages = [createHostage({ id: 'h', x: tileCenter(5), y: tileCenter(5) })];
  run(s, 6 * 60);
  assert.equal(s.hostages[0].alive, true);
  assert.equal(s.hostages[0].hp, 60);
});

test('cover on the line of fire: the enemy repositions and still gets a shot', () => {
  const { s, e } = setup({ px: 10 });
  for (const y of [4, 5, 6]) s.grid.set(6, y, TILE.COVER);
  run(s, 12 * 60);
  assert.ok(s.player.hp < 100 || shots(s) > 0);
  assert.ok(e.ai.blockedTime >= 0);
});

test('hears a gunshot and walks toward it', () => {
  const { s, e } = setup({ w: 30, px: 2, py: 2 });
  s.actors = [e]; // nobody to see
  e.angle = Math.PI; // facing away from the noise
  const x0 = e.x;
  alertAt(s, tileCenter(20), tileCenter(5), NOISE_RADIUS, 'swat', 'player');
  run(s, 90);
  assert.equal(e.ai.state, 'alert');
  assert.ok(e.x > x0 + 40, `moved toward the noise: ${e.x - x0}`);
  run(s, 6 * 60);
  assert.ok(Math.abs(e.x - tileCenter(20)) < 40, 'reached the noise');
  assert.equal(e.ai.state, 'search');
});

test('a noise out of range is ignored; terrorist noise does not alert terrorists', () => {
  const { s, e } = setup({ w: 30 });
  s.actors = [e];
  alertAt(s, tileCenter(28), tileCenter(5), 3 * 32, 'swat', 'player');
  alertAt(s, tileCenter(5), tileCenter(5), NOISE_RADIUS, 'terror', 'other');
  run(s, 5);
  assert.equal(e.ai.state, 'idle');
});

test('stunned enemy does not see or shoot and shuffles slowly', () => {
  const { s, e } = setup({ px: 6 });
  e.stunned = 3;
  const start = { x: e.x, y: e.y };
  run(s, 2 * 60);
  assert.equal(shots(s), 0);
  assert.notEqual(e.ai.state, 'engage');
  assert.ok(Math.hypot(e.x - start.x, e.y - start.y) < 60);
  assert.ok(e.stunned > 0 && e.stunned < 3);
});

test('opens a closed door on its path', () => {
  const { s, e } = setup({ w: 14, h: 5, ex: 3, ey: 2, px: 1, py: 1 });
  s.actors = [e];
  for (let y = 1; y < 4; y++) s.grid.set(7, y, TILE.WALL);
  s.grid.set(7, 2, TILE.DOOR_CLOSED);
  alertAt(s, tileCenter(11), tileCenter(2), NOISE_RADIUS, 'swat', 'player');
  let maxX = 0;
  for (let i = 0; i < 10 * 60; i++) {
    update(s, DT, {});
    maxX = Math.max(maxX, e.x);
  }
  assert.equal(s.grid.get(7, 2), TILE.DOOR_OPEN);
  assert.ok(s.events.some((ev) => ev.type === 'door' && ev.open && ev.by === 'e'));
  assert.ok(maxX > tileCenter(10), 'went through the door');
});

test('holder never leaves its room', () => {
  const { s, e } = setup({ w: 30, h: 12, ex: 4, ey: 4, holder: true });
  s.actors = [e];
  s.floor = { rooms: [{ id: 1, x: 2, y: 2, w: 5, h: 5 }] };
  e.ai = createEnemyAi(s, e, { ...createRng(3), chance: () => true }, { roomId: 1 });
  assert.equal(e.ai.holder, true);
  for (let n = 0; n < 4; n++) alertAt(s, tileCenter(25), tileCenter(8), NOISE_RADIUS, 'swat', 'player');
  for (let i = 0; i < 20 * 60; i++) {
    update(s, DT, {});
    const tx = worldToTile(e.x);
    const ty = worldToTile(e.y);
    assert.ok(tx >= 2 && tx <= 6 && ty >= 2 && ty <= 6, `left the room at ${tx},${ty}`);
  }
});

test('search ends: enemy returns to idle at home after losing the player', () => {
  const { s, e } = setup({ w: 30, ex: 4 });
  s.actors = [e];
  alertAt(s, tileCenter(12), tileCenter(5), NOISE_RADIUS, 'swat', 'player');
  run(s, 25 * 60);
  assert.equal(e.ai.state, 'idle');
  assert.equal(e.ai.alerted, false);
  assert.equal(worldToTile(e.x), 4);
});

test('patrol enemy walks between home and its patrol target', () => {
  const { s, e } = setup({ w: 30, ex: 3, ey: 5 });
  s.actors = [e];
  e.ai = createEnemyAi(s, e, { ...createRng(2), chance: () => false }, { patrol: { x: 20, y: 5 } });
  assert.equal(e.ai.state, 'patrol');
  let maxX = 0;
  for (let i = 0; i < 20 * 60; i++) {
    update(s, DT, {});
    maxX = Math.max(maxX, e.x);
  }
  assert.ok(maxX > tileCenter(18));
});

test('patrol target on a blocked tile is snapped to the nearest walkable tile', () => {
  const { s, e } = setup();
  s.grid.set(12, 5, TILE.COVER);
  const ai = createEnemyAi(s, e, { ...createRng(2), chance: () => false }, { patrol: { x: 12, y: 5 } });
  assert.ok(s.grid.isWalkable(ai.patrol.x, ai.patrol.y));
});

test('deterministic: same seed, same enemy trajectory', () => {
  const trace = () => {
    const s = createGame(5);
    const out = [];
    for (let i = 0; i < 600; i++) {
      update(s, DT, {});
      if (i % 100 === 0) out.push(s.actors.map((a) => `${a.x.toFixed(2)},${a.y.toFixed(2)}`).join('|'));
    }
    return out;
  };
  assert.deepEqual(trace(), trace());
});

test('updateEnemy lazily creates AI for plain enemy actors', () => {
  const { s, e } = setup();
  e.ai = null;
  updateEnemy(s, e, DT, createRng(1));
  assert.ok(e.ai);
});

test('idle sweep: a player 90 degrees off the facing is noticed within 3.5 s', () => {
  for (const seedAngle of [0, 1, 2, 3]) {
    const { s, e } = setup({ px: 10, py: 5 });
    e.angle = Math.PI / 2; // facing south, player is to the east
    e.ai.sweepT = seedAngle; // different sweep phases
    s.actors = [s.player, e];
    let seen = -1;
    for (let i = 0; i < 3.5 * 60 && seen < 0; i++) {
      update(s, DT, {});
      if (s.events.some((ev) => ev.type === 'spotted')) seen = i * DT;
    }
    assert.ok(seen >= 0, `phase ${seedAngle}: noticed`);
  }
});

test('a spotting enemy alerts allies within 6 tiles in line of sight', () => {
  const { s, e } = setup({ px: 10, py: 5 });
  const ally = createActor({ id: 'a', team: 'terror', role: 'enemy', x: tileCenter(2), y: tileCenter(8), angle: Math.PI, weapon: createWeapon('ak') });
  const far = createActor({ id: 'f', team: 'terror', role: 'enemy', x: tileCenter(18), y: tileCenter(8), angle: Math.PI, weapon: createWeapon('ak') });
  s.actors.push(ally, far);
  run(s, 3);
  assert.equal(ally.ai.alerted, true);
  assert.ok(['alert', 'engage'].includes(ally.ai.state));
  assert.equal(far.ai?.state === 'alert' && far.ai.alerted && far.ai.state !== 'engage' ? 'alerted' : 'calm', 'calm');
});

test('enemy extra spread grows with distance and the first shot of a burst is sloppier', async () => {
  const { shotSpread } = await import('../../src/core/ai-combat.js');
  const e = { x: 0, y: 0 };
  const near = shotSpread(e, { x: 64, y: 0 }, false);
  const far = shotSpread(e, { x: 320, y: 0 }, false);
  assert.ok(far > near);
  assert.ok(shotSpread(e, { x: 320, y: 0 }, true) > far);
});
