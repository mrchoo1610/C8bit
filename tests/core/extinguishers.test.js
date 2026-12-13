import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { createGame, update, setFloor, isCloudTile } from '../../src/core/game-state.js';
import { createActor } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createRng } from '../../src/core/rng.js';
import { createEnemyAi } from '../../src/core/ai-enemy.js';
import { fireHitscan } from '../../src/core/combat.js';
import { hasLineOfSight } from '../../src/core/los.js';
import { canSee } from '../../src/core/ai-perception.js';
import { canMateSee } from '../../src/core/ai-team.js';
import { computeVisible, PLAYER_VIEW } from '../../src/core/visibility.js';
import { generateBuilding } from '../../src/core/map-gen.js';
import { throwFrag } from '../../src/core/frag.js';
import { TUNING } from '../../src/core/tuning.js';
import {
  blastBurst, cloudRadius, cloudTiles, placeExtinguishers, spawnCloud, tickClouds,
} from '../../src/core/extinguishers.js';

const DT = 1 / 60;
const c = tileCenter;

/** 30x12 hall: wall row y=0 with an extinguisher at (10,0); floor below; wall row y=11. Player (4,5) facing +x. */
function hall(seed = 1) {
  const s = createGame(seed);
  const g = new Grid(30, 12, TILE.FLOOR);
  for (let i = 0; i < 30; i++) { g.set(i, 0, TILE.WALL); g.set(i, 11, TILE.WALL); }
  for (let j = 0; j < 12; j++) { g.set(0, j, TILE.WALL); g.set(29, j, TILE.WALL); }
  s.grid = g;
  s.floor = { rooms: [], extinguishers: [{ tx: 10, ty: 0, broken: false }], kind: 'office' };
  s.hostages = [];
  s.noises = [];
  s.clouds = [];
  s.grenades = [];
  s.player.x = c(4);
  s.player.y = c(5);
  s.player.angle = 0;
  s.actors = [s.player];
  s.events.length = 0;
  return s;
}
const addEnemy = (s, id, tx, ty) => {
  const e = createActor({ id, team: 'terror', role: 'enemy', x: c(tx), y: c(ty), angle: Math.PI, weapon: createWeapon('ak') });
  e.ai = createEnemyAi(s, e, { ...createRng(9), chance: () => false });
  s.actors.push(e);
  return e;
};
/** The player fires at the wall tile (10,0) from (px,py) tile. */
function shootExt(s, px, py) {
  s.player.x = c(px);
  s.player.y = c(py);
  const a = Math.atan2(c(0) + TILE_SIZE / 2 - s.player.y, c(10) - s.player.x);
  s.player.angle = a;
  const rng = { next: () => 0.5 };
  fireHitscan(s, s.player, a, rng);
  update(s, DT, {});
}

// ---------- placement ----------

test('placement: counts, south face open, not beside doors, spaced, deterministic', () => {
  const b = generateBuilding(7);
  const b2 = generateBuilding(7);
  b.floors.forEach((f, i) => {
    assert.equal(f.extinguishers.length, i === 0 ? TUNING.extPerLobby : TUNING.extPerOffice, `floor ${i}`);
    assert.deepEqual(f.extinguishers, b2.floors[i].extinguishers);
    for (const e of f.extinguishers) {
      assert.equal(f.grid.get(e.tx, e.ty), TILE.WALL);
      assert.equal(f.grid.get(e.tx, e.ty + 1), TILE.FLOOR);
      assert.equal(e.broken, false);
      for (const dx of [-1, 1]) assert.ok(![TILE.DOOR_CLOSED, TILE.DOOR_OPEN].includes(f.grid.get(e.tx + dx, e.ty)));
    }
    for (let k = 0; k < f.extinguishers.length; k++) for (let j = k + 1; j < f.extinguishers.length; j++) {
      const a = f.extinguishers[k];
      const o = f.extinguishers[j];
      assert.ok(Math.abs(a.tx - o.tx) + Math.abs(a.ty - o.ty) >= TUNING.extMinGap);
    }
  });
  assert.deepEqual(placeExtinguishers(hall().grid, 'stairs', 3), []);
});

// ---------- burst ----------

test('a bullet from the room bursts it: event, noise 8 tiles, cloud in front, once only', () => {
  const s = hall();
  shootExt(s, 10, 5);
  const ev = s.events.filter((e) => e.type === 'extinguisher');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].tx, 10);
  assert.equal(s.floor.extinguishers[0].broken, true);
  assert.equal(s.clouds.length, 1);
  assert.deepEqual([s.clouds[0].x, s.clouds[0].y], [10, 1]);
  assert.ok(s.noises.some((n) => n.radius === TUNING.extNoiseTiles * TILE_SIZE));
  assert.ok(isCloudTile(s, 10, 1));
  shootExt(s, 10, 6);
  assert.equal(s.events.filter((e) => e.type === 'extinguisher').length, 1);
  assert.equal(s.clouds.length, 1);
});

test('a shot from behind the wall or along its side does not burst it', () => {
  const s = hall();
  // behind: a second room north of the wall is faked by moving the shooter above the face
  s.player.x = c(10);
  s.player.y = c(0) - 5; // y < wall row (north of the wall)
  const ev = { type: 'impact', x: c(10), y: 1 * TILE_SIZE, tx: 10, ty: 0, by: 'player', sx: s.player.x, sy: s.player.y };
  s.events.push(ev);
  update(s, DT, {});
  assert.equal(s.floor.extinguishers[0].broken, false);
  // side: bullet ending inside the row of the wall (entered through the west face)
  s.events.length = 0;
  s.player.y = c(5);
  s.events.push({ type: 'impact', x: 10 * TILE_SIZE, y: 0.5 * TILE_SIZE, tx: 10, ty: 0, by: 'player', sx: c(2), sy: c(0) });
  update(s, DT, {});
  assert.equal(s.floor.extinguishers[0].broken, false);
  assert.equal(s.clouds.length, 0);
});

test('a frag within 2 tiles bursts it; a far one does not', () => {
  const s = hall();
  assert.equal(blastBurst(s, c(10), c(5), s.player), 0);
  assert.equal(blastBurst(s, c(11), c(1), s.player), 1);
  assert.equal(s.clouds.length, 1);
  assert.equal(blastBurst(s, c(11), c(1), s.player), 0, 'once');
});

test('frag thrown by the player near the wall bursts it through the grenade path', () => {
  const s = hall();
  s.player.x = c(10);
  s.player.y = c(5);
  throwFrag(s, s.player, c(10), c(2));
  for (let i = 0; i < 240; i++) update(s, DT, {});
  assert.equal(s.floor.extinguishers[0].broken, true);
});

// ---------- cloud ----------

test('radius timeline: 1 -> 3 over 1.2 s, hold, thin to 0 over 4 s', () => {
  assert.equal(cloudRadius(0), 1);
  assert.ok(Math.abs(cloudRadius(0.6) - 2) < 1e-9);
  assert.equal(cloudRadius(1.2), 3);
  assert.equal(cloudRadius(9), 3);
  assert.ok(Math.abs(cloudRadius(1.2 + 8 + 2) - 1.5) < 1e-9);
  assert.equal(cloudRadius(13.2), 0);
});

test('cloud grows, holds, thins and expires; the mask only follows', () => {
  const s = hall();
  spawnCloud(s, 10, 3);
  const n0 = s.clouds[0].tiles.length;
  for (let t = 0; t < 1.3; t += DT) tickClouds(s, DT);
  const n1 = s.clouds[0].tiles.length;
  assert.ok(n1 > n0 * 3, `${n0} -> ${n1}`);
  for (let t = 0; t < 8; t += DT) tickClouds(s, DT);
  assert.equal(s.clouds[0].tiles.length, n1);
  assert.ok(isCloudTile(s, 10, 3) && isCloudTile(s, 13, 3) && !isCloudTile(s, 14, 3));
  for (let t = 0; t < 4.1; t += DT) tickClouds(s, DT);
  assert.equal(s.clouds.length, 0);
  assert.equal(s.grid.cloudMask, null);
  assert.ok(!isCloudTile(s, 10, 3));
});

test('mask is rebuilt only when a radius step changes', () => {
  const s = hall();
  spawnCloud(s, 10, 3);
  tickClouds(s, DT);
  const m = s.grid.cloudMask;
  for (let i = 0; i < 10; i++) tickClouds(s, DT);
  assert.equal(s.grid.cloudMask, m, 'same object while the integer radius is unchanged');
  for (let i = 0; i < 60; i++) tickClouds(s, DT);
  assert.notEqual(s.grid.cloudMask, m);
});

test('flood fill does not cross walls or closed doors', () => {
  const g = new Grid(20, 11, TILE.FLOOR);
  for (let y = 0; y < 11; y++) g.set(10, y, TILE.WALL);
  g.set(10, 5, TILE.DOOR_CLOSED);
  const idx = (x, y) => x + y * g.w;
  let t = new Set(cloudTiles(g, 8, 5, 3));
  assert.ok(t.has(idx(8, 5)) && t.has(idx(9, 5)));
  assert.ok(![...t].some((i) => i % g.w >= 10), 'blocked by the wall and the closed door');
  g.set(10, 5, TILE.DOOR_OPEN);
  t = new Set(cloudTiles(g, 8, 5, 3));
  assert.ok(t.has(idx(10, 5)) && t.has(idx(11, 5)), 'an open door lets it through');
  assert.ok(![...t].some((i) => Math.hypot((i % g.w) - 8, ((i / g.w) | 0) - 5) > 3.5));
});

// ---------- sight ----------

function bigCloud(s, x, y) {
  const cl = spawnCloud(s, x, y);
  for (let t = 0; t < 1.3; t += DT) tickClouds(s, DT);
  return cl;
}

test('hasLineOfSight: a line through the cloud is blocked, bullets pass, viewer inside sees only adjacent tiles', () => {
  const s = hall();
  bigCloud(s, 15, 5); // radius 3: x 12..18
  const g = s.grid;
  assert.equal(hasLineOfSight(g, c(5), c(5), c(25), c(5), 'sight'), false);
  assert.equal(hasLineOfSight(g, c(5), c(5), c(25), c(5), 'bullet'), true, 'bullets pass');
  assert.equal(hasLineOfSight(g, c(5), c(5), c(25), c(5), 'sight', false), true, 'light/sound checks ignore it');
  assert.equal(hasLineOfSight(g, c(5), c(9), c(25), c(9), 'sight'), true, 'a line outside the cloud');
  // viewer inside: own tile never blocks, adjacent cloud tile is visible, the one behind it is not
  assert.equal(hasLineOfSight(g, c(15), c(5), c(16), c(5), 'sight'), true);
  assert.equal(hasLineOfSight(g, c(15), c(5), c(17), c(5), 'sight'), false);
  // target standing in the first cloud tile is seen from outside, the next one is not
  assert.equal(hasLineOfSight(g, c(5), c(5), c(12), c(5), 'sight'), true);
  assert.equal(hasLineOfSight(g, c(5), c(5), c(13), c(5), 'sight'), false);
});

test('player visibility: cloud tiles are lit but nothing behind them; inside sees radius 1', () => {
  const s = hall();
  bigCloud(s, 12, 5);
  const out = new Uint8Array(30 * 12);
  computeVisible(s.grid, [{ x: c(6), y: c(5), angle: 0, ...PLAYER_VIEW }], out);
  const at = (x, y) => out[y * 30 + x];
  assert.ok(at(9, 5) > 0, 'the near edge of the cloud is visible');
  assert.equal(at(14, 5), 0, 'behind the cloud');
  assert.equal(at(20, 5), 0);
  // standing inside
  computeVisible(s.grid, [{ x: c(12), y: c(5), angle: 0, ...PLAYER_VIEW }], out);
  assert.ok(at(13, 5) > 0 && at(11, 5) > 0 && at(12, 6) > 0);
  assert.equal(at(14, 5), 0);
  assert.equal(at(12, 8), 0);
});

test('AI perception: an enemy cannot see (or be seen by a mate) through the cloud', () => {
  const s = hall();
  const e = addEnemy(s, 'e0', 16, 5);
  s.player.x = c(5);
  const mate = createActor({ id: 'm0', team: 'swat', role: 'mate', x: c(4), y: c(6), weapon: createWeapon('carbine') });
  s.actors.push(mate);
  assert.equal(canSee(s, e, s.player, true), true);
  assert.equal(canMateSee(s, mate, e, 30 * TILE_SIZE), true);
  bigCloud(s, 10, 5);
  assert.equal(canSee(s, e, s.player, true), false);
  assert.equal(canMateSee(s, mate, e, 30 * TILE_SIZE), false);
  // a bullet still reaches through it
  assert.equal(hasLineOfSight(s.grid, e.x, e.y, s.player.x, s.player.y, 'bullet'), true);
});

test('bullets pass through the cloud and hit', () => {
  const s = hall();
  const e = addEnemy(s, 'e0', 22, 5);
  bigCloud(s, 14, 5);
  s.player.x = c(5);
  s.player.y = c(5);
  const hit = fireHitscan(s, s.player, 0, { next: () => 0.5 });
  assert.equal(hit, e);
});

// ---------- lifecycle ----------

test('clouds and broken flags reset on floor change; extinguishers come back intact on a restart', () => {
  const s = createGame(5);
  s.floor.extinguishers[0].broken = true;
  spawnCloud(s, s.floor.start.x, s.floor.start.y);
  assert.ok(s.clouds.length === 1);
  setFloor(s, 1);
  assert.equal(s.clouds.length, 0);
  assert.equal(s.grid.cloudMask, null);
  setFloor(s, 0);
  assert.ok(s.floor.extinguishers.every((e) => !e.broken));
});

test('deterministic: the same seed and the same shots give the same clouds', () => {
  const run = () => {
    const s = hall(3);
    shootExt(s, 10, 6);
    for (let i = 0; i < 120; i++) update(s, DT, {});
    return JSON.stringify(s.clouds.map((x) => [x.x, x.y, x.r, x.tiles]));
  };
  assert.equal(run(), run());
});
