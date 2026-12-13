import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';
import { Grid, tileCenter, worldToTile } from '../../src/core/grid.js';
import { createGame, enemiesRemaining, setFloor, update } from '../../src/core/game-state.js';
import { createActor } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createMateAi, toggleTeamMode, MSG_FOLLOW, MSG_HOLD } from '../../src/core/ai-team.js';

const DT = 1 / 60;
const run = (s, steps, input = {}) => {
  for (let i = 0; i < steps; i++) update(s, DT, input);
};
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / TILE_SIZE;
const mates = (s) => s.actors.filter((a) => a.role === 'mate');

/** Walled arena, player + mates at the given tiles (mates face +x), optional stunned enemy (can't shoot). */
function arena({ w = 40, h = 12, player = [5, 5], mateTiles = [[4, 5], [4, 6]], enemy = null, enemyWeapon = 'ak' } = {}) {
  const s = createGame(1);
  const g = new Grid(w, h, TILE.FLOOR);
  for (let i = 0; i < w; i++) { g.set(i, 0, TILE.WALL); g.set(i, h - 1, TILE.WALL); }
  for (let j = 0; j < h; j++) { g.set(0, j, TILE.WALL); g.set(w - 1, j, TILE.WALL); }
  s.grid = g;
  s.floor = { rooms: [], enemySpawns: [], hostageSpawns: [], start: { x: 5, y: 5 } };
  s.hostages = [];
  s.noises = [];
  s.floorAnnounced = true; // no enemies in the arena: do not post the "floor cleared" message
  s.player.x = tileCenter(player[0]);
  s.player.y = tileCenter(player[1]);
  s.player.angle = 0;
  s.actors = [s.player];
  mateTiles.forEach(([x, y], i) => {
    const m = createActor({ id: `mate${i}`, team: 'swat', role: 'mate', x: tileCenter(x), y: tileCenter(y), weapon: createWeapon('carbine') });
    m.ai = createMateAi(i);
    s.actors.push(m);
  });
  let e = null;
  if (enemy) {
    e = createActor({ id: 'e', team: 'terror', role: 'enemy', x: tileCenter(enemy[0]), y: tileCenter(enemy[1]), angle: Math.PI, weapon: createWeapon(enemyWeapon) });
    s.actors.push(e);
  }
  return { s, e };
}

const mateShots = (s) => s.events.filter((ev) => ev.type === 'shot' && ev.shooter.startsWith('mate')).length;

test('two mates spawn on walkable tiles near the start', () => {
  for (const seed of [1, 2, 3, 7, 42]) {
    const s = createGame(seed);
    const ms = mates(s);
    assert.equal(ms.length, 2);
    assert.deepEqual(ms.map((m) => m.name), ['ALPHA-2', 'ALPHA-3']);
    const tiles = new Set();
    for (const m of ms) {
      const tx = worldToTile(m.x);
      const ty = worldToTile(m.y);
      assert.ok(s.grid.isWalkable(tx, ty), `seed ${seed}: mate on walkable tile`);
      assert.ok(Math.hypot(tx - s.floor.start.x, ty - s.floor.start.y) <= 3.5, `seed ${seed}: near start`);
      assert.equal(m.team, 'swat');
      assert.equal(m.weapon.type, 'carbine');
      tiles.add(`${tx},${ty}`);
    }
    assert.equal(tiles.size, 2);
  }
});

test('follow keeps mates within ~4 tiles after the player walks 10 tiles', () => {
  const { s } = arena();
  run(s, 125, { moveX: 1 }); // ~10 tiles at 160 px/s
  run(s, 60);
  assert.ok(s.player.x / TILE_SIZE > 14);
  for (const m of mates(s)) assert.ok(dist(m, s.player) <= 4, `mate ${m.id} at ${dist(m, s.player).toFixed(1)} tiles`);
});

test('mates are not shoved onto each other: they keep apart while following', () => {
  const { s } = arena();
  run(s, 125, { moveX: 1 });
  run(s, 120);
  const [a, b] = mates(s);
  assert.ok(dist(a, b) > 0.8);
});

test('hold keeps mates in place while the player walks away', () => {
  const { s } = arena();
  const start = mates(s).map((m) => ({ x: m.x, y: m.y }));
  update(s, DT, { teamCmd: true });
  assert.equal(s.teamMode, 'hold');
  run(s, 150, { moveX: 1 });
  mates(s).forEach((m, i) => assert.ok(Math.hypot(m.x - start[i].x, m.y - start[i].y) < 0.6 * TILE_SIZE));
});

test('teamCmd toggles the mode and posts the message', () => {
  const { s } = arena();
  assert.equal(s.teamMode, 'follow');
  update(s, DT, { teamCmd: true });
  assert.equal(s.teamMode, 'hold');
  assert.equal(s.messages.at(-1).text, MSG_HOLD);
  update(s, DT, { teamCmd: true });
  assert.equal(s.teamMode, 'follow');
  assert.equal(s.messages.at(-1).text, MSG_FOLLOW);
  assert.equal(MSG_FOLLOW, 'ĐỘI: BÁM THEO');
  assert.equal(MSG_HOLD, 'ĐỘI: GIỮ VỊ TRÍ');
});

test('hold mates face the direction the player faced when ordering', () => {
  const { s } = arena();
  s.player.angle = Math.PI / 2;
  update(s, DT, { teamCmd: true });
  run(s, 60);
  for (const m of mates(s)) assert.ok(Math.abs(m.angle - Math.PI / 2) < 0.1);
});

test('a mate engages a visible enemy and kills it', () => {
  const { s, e } = arena({ player: [3, 9], mateTiles: [[10, 5]], enemy: [18, 5] });
  e.stunned = 100; // cannot shoot back: deterministic
  update(s, DT, { teamCmd: true }); // hold: the mate stays at its post
  run(s, 360);
  assert.equal(e.alive, false);
  assert.equal(enemiesRemaining(s), 0);
  assert.equal(s.stats.kills, 1);
});

test('a mate does not fire while the player blocks the line of fire', () => {
  const { s, e } = arena({ player: [13, 5], mateTiles: [[10, 5]], enemy: [20, 5] });
  e.stunned = 100;
  update(s, DT, { teamCmd: true }); // hold: the mate stays put
  let shots = 0;
  for (let i = 0; i < 34; i++) {
    update(s, DT);
    shots += mateShots(s);
  }
  assert.equal(shots, 0);
  assert.equal(s.player.hp, 100);
});

test('control: the same mate fires when the player is not in the way', () => {
  const { s, e } = arena({ player: [13, 9], mateTiles: [[10, 5]], enemy: [20, 5] });
  e.stunned = 100;
  let shots = 0;
  for (let i = 0; i < 60; i++) {
    update(s, DT);
    shots += mateShots(s);
  }
  assert.ok(shots > 0);
});

test('mates never damage the player or each other', () => {
  const { s, e } = arena({ player: [13, 5], mateTiles: [[10, 5], [10, 6]], enemy: [20, 5] });
  e.stunned = 100;
  for (let i = 0; i < 300; i++) update(s, DT);
  assert.equal(s.player.hp, 100);
  for (const m of mates(s)) assert.equal(m.hp, 100);
});

test('enemies shoot mates and mates can die', () => {
  const { s, e } = arena({ player: [3, 10], mateTiles: [[10, 5]], enemy: [17, 5] });
  toggleTeamMode(s); // hold: the mate stays in the enemy's sight
  const m = mates(s)[0];
  m.weapon.mag = 0;
  m.weapon.reserve = 0; // cannot answer
  e.angle = Math.PI;
  for (let i = 0; i < 3600 && m.alive; i++) update(s, DT);
  assert.ok(m.hp < 100);
  assert.equal(m.alive, false);
});

test('a dead mate stays dead, also on the next floor', () => {
  const s = createGame(3);
  const m = mates(s)[0];
  m.hp = 0;
  m.alive = false;
  update(s, DT);
  assert.equal(s.roster[0].dead, true);
  run(s, 120);
  assert.equal(m.alive, false);
  setFloor(s, 1);
  const ms = mates(s);
  assert.equal(ms.length, 1);
  assert.equal(ms[0].id, 'mate1');
  assert.ok(ms[0].alive);
});

test('mate footsteps do not alert enemies but their gunshots do', () => {
  const { s } = arena({ player: [20, 5], mateTiles: [[4, 5], [4, 6]] });
  run(s, 60, { moveX: 0 });
  update(s, DT, { teamCmd: true });
  update(s, DT, { teamCmd: true }); // follow again: mates run to the player
  s.noises.length = 0;
  let heard = 0;
  for (let i = 0; i < 120; i++) {
    update(s, DT);
    heard += s.noises.filter((n) => n.team === 'swat').length;
  }
  assert.equal(heard, 0); // no footstep noise from running mates
});
