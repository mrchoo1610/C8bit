import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { createActor, createHostage } from '../../src/core/entities.js';
import { FADE_TIME, fadeAlpha } from '../../src/core/floor-flow.js';
import { createGame, enemiesRemaining, isFloorCleared, PLAYER_SPEED, setFloor, update } from '../../src/core/game-state.js';
import { Grid, tileCenter, worldToTile } from '../../src/core/grid.js';
import { createWeapon } from '../../src/core/weapons.js';
import { openDoor } from '../../src/core/ai-movement.js';

const DT = 1 / 60;
const run = (s, steps, input = {}) => { for (let i = 0; i < steps; i++) update(s, DT, input); };
const types = (s) => s.events.map((e) => e.type);
const mates = (s) => s.actors.filter((a) => a.role === 'mate');

function killEnemies(s) {
  for (const a of s.actors) if (a.role === 'enemy') { a.alive = false; a.hp = 0; }
}
function standOnExit(s) {
  const { exit } = s.floor;
  s.player.x = tileCenter(exit.x);
  s.player.y = tileCenter(exit.y);
}
/** Interact on the stairs, then run the fade to its end. */
function takeStairs(s) {
  update(s, DT, { interact: true });
  run(s, Math.ceil(FADE_TIME / DT) + 3);
}

test('killing all enemies announces the floor once', () => {
  const s = createGame(3);
  assert.equal(isFloorCleared(s), false);
  killEnemies(s);
  run(s, 3);
  assert.equal(isFloorCleared(s), true);
  assert.equal(types(s).filter((t) => t === 'floorCleared').length, 1);
  assert.ok(s.messages.some((m) => m.text === 'TẦNG 1 ĐÃ AN TOÀN — tới cầu thang lên'));
});

test('stairs before clearing: stay on the floor with a CÒN N MỤC TIÊU message', () => {
  const s = createGame(3);
  const n = enemiesRemaining(s);
  standOnExit(s);
  update(s, DT, { interact: true });
  assert.equal(s.floorIndex, 0);
  assert.equal(s.phase, 'playing');
  assert.equal(s.messages.at(-1).text, `CÒN ${n} MỤC TIÊU`);
  run(s, 200); // standing there keeps nagging at most every STAIRS_RETRY s, never transitions
  assert.equal(s.floorIndex, 0);
});

test('E adjacent to the stairs (1 tile) works; 2 tiles away does not', () => {
  const s = createGame(3);
  killEnemies(s);
  standOnExit(s);
  s.player.x += 2 * 32;
  update(s, DT, { interact: true });
  assert.equal(s.phase, 'playing');
  standOnExit(s);
  s.player.x += 32 - 2;
  update(s, DT, { interact: true });
  assert.equal(s.phase, 'transition');
});

test('standing on the stairs 0.5 s uses them', () => {
  const s = createGame(3);
  killEnemies(s);
  standOnExit(s);
  run(s, 20);
  assert.equal(s.phase, 'playing');
  run(s, 15);
  assert.equal(s.phase, 'transition');
});

test('cleared stairs: next floor, player at the previous exit tile, fade blocks input then ends', () => {
  const s = createGame(3);
  const exit = { ...s.floor.exit };
  killEnemies(s);
  standOnExit(s);
  update(s, DT, { interact: true });
  assert.equal(s.phase, 'transition');
  const x0 = s.player.x;
  run(s, 5, { moveX: 1 });
  assert.equal(s.player.x, x0); // input ignored while fading
  run(s, Math.ceil(FADE_TIME / DT) + 3);
  assert.equal(s.phase, 'playing');
  assert.equal(s.floorIndex, 1);
  assert.equal(worldToTile(s.player.x), exit.x);
  assert.equal(worldToTile(s.player.y), exit.y);
  assert.equal(s.floor.start.x, exit.x);
  assert.equal(s.floor.start.y, exit.y);
  assert.ok(enemiesRemaining(s) > 0);
  assert.equal(s.floorAnnounced, false);
  assert.ok(types(s).includes('nextFloor'));
  assert.equal(mates(s).length, 2);
});

test('living mates keep hp and ammo (plus rewards); dead mates are not respawned', () => {
  const s = createGame(3);
  const [a, b] = mates(s);
  a.hp = 40;
  a.weapon.mag = 7;
  a.weapon.reserve = 10;
  b.alive = false;
  b.hp = 0;
  killEnemies(s);
  update(s, DT);
  standOnExit(s);
  takeStairs(s);
  const now = mates(s);
  assert.equal(now.length, 1);
  assert.equal(now[0].id, a.id);
  assert.equal(now[0].hp, 65); // 40 + 25, not refilled
  assert.equal(now[0].weapon.mag, 7);
  assert.equal(now[0].weapon.reserve, 70);
  assert.ok(s.roster.find((r) => r.id === b.id).dead);
});

test('rewards: reserve +60 capped, heal +25 capped, flashbangs +1 capped at 3', () => {
  const s = createGame(3);
  assert.equal(s.flashbangs, 2);
  s.player.hp = 90;
  s.player.weapons[0].reserve = 100; // carbine max 120
  s.player.weapons[1].reserve = 0;
  killEnemies(s);
  standOnExit(s);
  takeStairs(s);
  assert.equal(s.player.hp, 100);
  assert.equal(s.player.weapons[0].reserve, 120);
  assert.equal(s.player.weapons[1].reserve, 45); // pistol max 45
  assert.equal(s.flashbangs, 3);
  killEnemies(s);
  standOnExit(s);
  takeStairs(s);
  assert.equal(s.floorIndex, 2);
  assert.equal(s.flashbangs, 3);
});

test('explored/visible are reset on the new floor', () => {
  const s = createGame(3);
  killEnemies(s);
  standOnExit(s);
  takeStairs(s);
  const explored = s.explored.reduce((n, v) => n + (v ? 1 : 0), 0);
  assert.ok(explored > 0 && explored < 300);
});

/** Open arena with the player at (5,5) facing +x. */
function arena() {
  const s = createGame(1);
  const g = new Grid(20, 10, TILE.FLOOR);
  for (let i = 0; i < 20; i++) { g.set(i, 0, TILE.WALL); g.set(i, 9, TILE.WALL); }
  for (let j = 0; j < 10; j++) { g.set(0, j, TILE.WALL); g.set(19, j, TILE.WALL); }
  s.grid = g;
  s.floor = { rooms: [], enemySpawns: [], hostageSpawns: [], start: { x: 5, y: 5 } };
  s.actors = [s.player];
  s.noises = [];
  s.floorAnnounced = true;
  s.player.x = tileCenter(5);
  s.player.y = tileCenter(5);
  s.hostages = [createHostage({ id: 'h', x: tileCenter(5) + 15, y: tileCenter(5) })];
  return s;
}
function addEnemy(s, tx, ty) {
  const e = createActor({ id: 'e', team: 'terror', role: 'enemy', x: tileCenter(tx), y: tileCenter(ty), weapon: createWeapon('ak') });
  e.stunned = 999;
  s.actors.push(e);
  return e;
}

test('hostage is rescued when the player is adjacent and no enemy is near', () => {
  const s = arena();
  update(s, DT);
  assert.equal(s.hostages[0].rescued, true);
  assert.equal(s.stats.hostagesRescued, 0, 'counted only when the team leaves the floor with it');
  assert.ok(types(s).includes('hostageRescued'));
  assert.ok(s.messages.some((m) => m.text === 'ĐÃ GIẢI CỨU CON TIN'));
});

test('hostage is not rescued while a visible enemy is within 6 tiles; rescued once it is dead', () => {
  const s = arena();
  const e = addEnemy(s, 9, 5);
  run(s, 5);
  assert.equal(s.hostages[0].rescued, false);
  e.alive = false;
  run(s, 2);
  assert.equal(s.hostages[0].rescued, true);
});

test('an enemy farther than 6 tiles does not block the rescue', () => {
  const s = arena();
  addEnemy(s, 15, 5);
  run(s, 2);
  assert.equal(s.hostages[0].rescued, true);
});

test('a rescued hostage follows the player slowly', () => {
  const s = arena();
  run(s, 2);
  s.player.x = tileCenter(14);
  run(s, 180);
  const h = s.hostages[0];
  const d = Math.hypot(h.x - s.player.x, h.y - s.player.y);
  assert.ok(h.x > tileCenter(5) + 40, 'hostage moved');
  assert.ok(d < 2.6 * 32, `hostage close to player (${d})`);
  assert.ok(PLAYER_SPEED > 90);
});

test('leaving with an unrescued hostage counts it as lost; a rescued one is not', () => {
  const s = createGame(3);
  setFloor(s, 1);
  s.hostages = [createHostage({ id: 'a', x: 40, y: 40 }), createHostage({ id: 'b', x: 80, y: 40 })];
  s.hostages[1].rescued = true;
  killEnemies(s);
  standOnExit(s);
  takeStairs(s);
  assert.equal(s.stats.hostagesLost, 1);
  assert.ok(s.hostages.every((h) => h.id.startsWith('h2')));
});

test('last floor cleared + stairs -> victory, and the game stops updating', () => {
  const s = createGame(3);
  setFloor(s, 4);
  killEnemies(s);
  standOnExit(s);
  update(s, DT, { interact: true });
  assert.equal(s.phase, 'transition', 'fades out before the victory');
  assert.ok(!types(s).includes('victory'));
  run(s, Math.ceil(FADE_TIME / DT) + 3);
  assert.equal(s.phase, 'victory');
  assert.equal(fadeAlpha(s), 1, 'screen stays black behind the end screen');
  assert.ok(types(s).includes('victory'));
  assert.equal(s.messages.at(-1).text, 'NHIỆM VỤ HOÀN THÀNH');
  const t = s.stats.timeSec;
  run(s, 10, { moveX: 1 });
  assert.equal(s.stats.timeSec, t);
});

test('player death -> gameOver; timeSec only ticks while playing', () => {
  const s = createGame(3);
  run(s, 60);
  assert.ok(Math.abs(s.stats.timeSec - 1) < 1e-6);
  s.player.alive = false;
  s.player.hp = 0;
  update(s, DT);
  assert.equal(s.phase, 'gameOver');
  const t = s.stats.timeSec;
  run(s, 10);
  assert.equal(s.stats.timeSec, t);
});

test('setFloor still works for debugging and clears a pending transition', () => {
  const s = createGame(3);
  killEnemies(s);
  standOnExit(s);
  update(s, DT, { interact: true });
  setFloor(s, 3);
  assert.equal(s.phase, 'playing');
  assert.equal(s.floorIndex, 3);
  assert.equal(s.floorAnnounced, false);
});

// ---------- P12 polish ----------

test('a rescued hostage that dies later counts as lost, never as rescued', () => {
  const s = createGame(3);
  setFloor(s, 1);
  s.hostages = [createHostage({ id: 'a', x: 40, y: 40 })];
  s.hostages[0].rescued = true;
  s.hostages[0].alive = false;
  killEnemies(s);
  standOnExit(s);
  takeStairs(s);
  assert.equal(s.stats.hostagesRescued, 0);
});

test('a rescued living hostage is counted once when the team takes the stairs', () => {
  const s = createGame(3);
  setFloor(s, 1);
  s.hostages = [createHostage({ id: 'a', x: 40, y: 40 })];
  s.hostages[0].rescued = true;
  killEnemies(s);
  standOnExit(s);
  takeStairs(s);
  assert.equal(s.stats.hostagesRescued, 1);
});

test('rescued hostages are banked on victory too', () => {
  const s = createGame(3);
  setFloor(s, 4);
  s.hostages = [createHostage({ id: 'a', x: 40, y: 40 })];
  s.hostages[0].rescued = true;
  killEnemies(s);
  standOnExit(s);
  update(s, DT, { interact: true });
  run(s, Math.ceil(FADE_TIME / DT) + 3);
  assert.equal(s.stats.hostagesRescued, 1);
});

test('victory counts each remaining hostage once, before emitting victory', () => {
  const s = createGame(1);
  setFloor(s, s.floorsTotal - 1);
  s.hostages = ['saved', 'left', 'dead'].map((id) => createHostage({ id, x: 40, y: 40 }));
  s.hostages[0].rescued = true;
  s.hostages[2].alive = false;
  s.stats.hostagesLost = 1; // already counted at death
  killEnemies(s);
  standOnExit(s);
  takeStairs(s);
  run(s, 60, { interact: true });
  assert.equal(s.phase, 'victory');
  assert.equal(s.stats.hostagesRescued, 1);
  assert.equal(s.stats.hostagesLost, 2);
  assert.deepEqual(s.events.filter((e) => e.type === 'hostageLost').map((e) => e.id), ['left']);
  assert.ok(types(s).indexOf('hostageLost') < types(s).indexOf('victory'));
});

test('hostages are pushed out of the team (soft separation)', () => {
  const s = arena();
  s.hostages[0].x = s.player.x + 2;
  s.hostages[0].y = s.player.y;
  s.hostages[0].rescued = true;
  s.hostages[0].ai = { goal: null, path: null, repathTimer: 0, stuck: 0 };
  run(s, 30);
  const h = s.hostages[0];
  assert.ok(Math.hypot(h.x - s.player.x, h.y - s.player.y) >= h.radius + s.player.radius - 1);
});

test('after the player dies the last visibility snapshot is kept', () => {
  const s = createGame(3);
  const before = Array.from(s.visible).filter(Boolean).length;
  assert.ok(before > 0);
  s.player.hp = 0;
  s.player.alive = false;
  run(s, 3);
  assert.equal(s.phase, 'gameOver');
  assert.equal(Array.from(s.visible).filter(Boolean).length, before);
});

test('a trigger press during the weapon swap delay fires when the weapon is ready', () => {
  const s = createGame(3);
  s.actors = [s.player];
  s.player.weapons[1].mag = 15;
  update(s, DT, { swap: true });
  const pistol = s.player.weapon;
  assert.equal(pistol.type, 'pistol');
  const mag = pistol.mag;
  update(s, DT, { fire: true }); // press while still swapping
  assert.equal(pistol.mag, mag);
  update(s, DT, {}); // released
  run(s, 20);
  assert.equal(pistol.mag, mag - 1, 'the buffered press fired exactly one shot');
});

test('a stale buffered press expires', () => {
  const s = createGame(3);
  s.actors = [s.player];
  update(s, DT, { swap: true });
  const pistol = s.player.weapon;
  update(s, DT, { fire: true });
  update(s, DT, {});
  s.player.weapon.cooldown = 2; // not ready for a long time
  run(s, 60);
  s.player.weapon.cooldown = 0;
  const mag = pistol.mag;
  run(s, 10);
  assert.equal(pistol.mag, mag);
});

test('doors opened by mates and hostages make no noise; the player\'s do', () => {
  const s = arena();
  s.noises = [];
  openDoor(s, { id: 'm', role: 'mate', team: 'swat' }, 3, 3);
  openDoor(s, { id: 'h', x: 0, y: 0 }, 4, 4);
  assert.equal(s.noises.length, 0);
  openDoor(s, { id: 'e', role: 'enemy', team: 'terror' }, 5, 5);
  assert.equal(s.noises.length, 1);
});
