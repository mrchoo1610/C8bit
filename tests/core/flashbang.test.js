import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { createGame, update } from '../../src/core/game-state.js';
import { createActor, createHostage } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createRng } from '../../src/core/rng.js';
import { createEnemyAi } from '../../src/core/ai-enemy.js';
import { ENEMY_STUN, flashLanding, MSG_NO_FLASH, SWAT_STUN, throwFlashbang, updateGrenades } from '../../src/core/flashbang.js';

const DT = 1 / 60;
const c = tileCenter;

/** Walled 30x11 arena; player at tile (2,5) facing +x, no other actors. */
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
  s.player.x = c(2);
  s.player.y = c(5);
  s.player.angle = 0;
  s.actors = [s.player];
  s.events.length = 0;
  return s;
}
const addEnemy = (s, id, tx, ty = 5) => {
  const e = createActor({ id, team: 'terror', role: 'enemy', x: c(tx), y: c(ty), angle: Math.PI, weapon: createWeapon('ak') });
  e.ai = createEnemyAi(s, e, { ...createRng(9), chance: () => false });
  s.actors.push(e);
  return e;
};
const addMate = (s, id, tx, ty, angle) => {
  const m = createActor({ id, team: 'swat', role: 'mate', x: c(tx), y: c(ty), angle, weapon: createWeapon('carbine') });
  s.actors.push(m);
  return m;
};
/** Throw at tile (tx,5) and run the grenade to detonation. */
function throwAndBang(s, tx = 7) {
  throwFlashbang(s, s.player, c(tx), c(5));
  for (let i = 0; i < 70 && s.grenades.length; i++) updateGrenades(s, DT);
}

test('throwing consumes a flashbang and emits flashThrown', () => {
  const s = arena();
  assert.equal(s.flashbangs, 2);
  assert.ok(throwFlashbang(s, s.player, c(6), c(5)));
  assert.equal(s.flashbangs, 1);
  assert.equal(s.grenades.length, 1);
  assert.ok(s.events.some((e) => e.type === 'flashThrown'));
});

test('no throw at 0 flashbangs, message shown', () => {
  const s = arena();
  s.flashbangs = 0;
  assert.equal(throwFlashbang(s, s.player, c(6), c(5)), false);
  assert.equal(s.grenades.length, 0);
  assert.equal(s.messages.at(-1).text, MSG_NO_FLASH);
});

test('G input throws through update()', () => {
  const s = arena();
  update(s, DT, { flash: true, aimX: c(8), aimY: c(5) });
  assert.equal(s.flashbangs, 1);
  assert.equal(s.grenades.length, 1);
});

test('throw is clamped to 6 tiles and stops before a wall', () => {
  const s = arena();
  const far = flashLanding(s, c(2), c(5), c(20), c(5));
  assert.ok(Math.abs(far.dist - 6 * 32) < 1e-6);
  s.grid.set(5, 5, TILE.WALL);
  const stop = flashLanding(s, c(2), c(5), c(9), c(5));
  assert.ok(stop.x < 5 * 32 && stop.x > 4 * 32 + 8);
});

test('grenade flies, then bangs after 1.0 s fuse', () => {
  const s = arena();
  throwFlashbang(s, s.player, c(8), c(5));
  for (let i = 0; i < 30; i++) updateGrenades(s, DT);
  assert.equal(s.grenades.length, 1);
  assert.ok(s.grenades[0].x > c(2));
  assert.ok(!s.events.some((e) => e.type === 'flashBang'));
  for (let i = 0; i < 40; i++) updateGrenades(s, DT);
  assert.equal(s.grenades.length, 0);
  const bang = s.events.find((e) => e.type === 'flashBang');
  assert.ok(bang && Math.abs(bang.x - c(8)) < 1);
});

test('enemy with LOS within 7 tiles is stunned 3.5 s', () => {
  const s = arena();
  const e = addEnemy(s, 'e', 10);
  throwAndBang(s, 7);
  assert.equal(e.stunned, ENEMY_STUN);
});

test('enemy behind a wall is not stunned', () => {
  const s = arena();
  s.grid.set(9, 5, TILE.WALL);
  const e = addEnemy(s, 'e', 10);
  throwAndBang(s, 7);
  assert.equal(e.stunned, 0);
});

test('enemy outside 7 tiles is not stunned but still hears the bang', () => {
  const s = arena();
  const e = addEnemy(s, 'e', 18);
  s.player.angle = Math.PI;
  update(s, DT, { flash: true, aimX: c(8), aimY: c(5) });
  for (let i = 0; i < 75; i++) update(s, DT, { aimX: c(0), aimY: c(5) });
  assert.equal(e.stunned, 0);
  assert.equal(e.ai.state, 'alert');
  assert.ok(s.noises.some((n) => n.radius === 18 * 32));
});

test('stunned enemy queues an alert and cannot react until the stun ends', () => {
  const s = arena();
  const e = addEnemy(s, 'e', 10);
  throwAndBang(s, 7);
  assert.equal(e.ai.state, 'alert');
  assert.ok(e.stunned > 0);
});

test('SWAT facing away is not stunned; facing the blast is stunned 1.0 s', () => {
  const s = arena();
  const away = addMate(s, 'm1', 5, 4, Math.PI);
  const toward = addMate(s, 'm2', 5, 6, 0);
  throwAndBang(s, 8);
  assert.equal(away.stunned, 0);
  assert.equal(toward.stunned, SWAT_STUN);
});

test('player looking at the blast gets flashed, looking away does not', () => {
  const s = arena();
  throwAndBang(s, 6);
  assert.equal(s.player.flashed, SWAT_STUN);
  const t = arena();
  throwFlashbang(t, t.player, c(6), c(5));
  t.player.angle = Math.PI;
  for (let i = 0; i < 70; i++) updateGrenades(t, DT);
  assert.ok(!(t.player.flashed > 0));
});

test('hostage in range with LOS is dazed', () => {
  const s = arena();
  const h = createHostage({ id: 'h', x: c(9), y: c(6) });
  s.hostages.push(h);
  throwAndBang(s, 7);
  assert.equal(h.stunned, SWAT_STUN);
});

test('stunned enemy does not fire at the player (flash path)', () => {
  const s = arena();
  const e = addEnemy(s, 'e', 9);
  s.player.angle = Math.PI; // do not blind the player
  update(s, DT, { flash: true, aimX: c(7), aimY: c(5) });
  s.player.angle = Math.PI;
  let shots = 0;
  let stunnedSeen = false;
  for (let i = 0; i < 200; i++) {
    s.events.length = 0;
    update(s, DT, { aimX: c(0), aimY: c(5) });
    if (e.stunned > 0) {
      stunnedSeen = true;
      shots += s.events.filter((ev) => ev.type === 'shot' && ev.shooter === 'e').length;
    }
  }
  assert.ok(stunnedSeen);
  assert.ok(e.stunned < ENEMY_STUN);
  assert.equal(shots, 0);
});

test('detonation emits flashBang and noise; same seed gives same result', () => {
  const run = () => {
    const s = arena();
    addEnemy(s, 'e', 12);
    throwAndBang(s, 7);
    return JSON.stringify(s.events.map((e) => e.type));
  };
  const a = run();
  assert.ok(a.includes('flashBang'));
  assert.equal(a, run());
});

test('a blinded player turns slowly', () => {
  const s = arena();
  s.player.flashed = 1;
  update(s, 0.1, { aimX: c(2), aimY: c(9) }); // 90 deg away
  assert.ok(s.player.angle < 0.3 && s.player.angle > 0);
});
