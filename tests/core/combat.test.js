import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { createRng } from '../../src/core/rng.js';
import { createActor, createHostage } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { computeSpread, fireHitscan, reloadWeapon, shootWeapon } from '../../src/core/combat.js';

const c = tileCenter;

function world() {
  const state = {
    grid: new Grid(20, 10, TILE.FLOOR),
    actors: [], hostages: [], tracers: [], events: [], noises: [], messages: [],
    stats: { kills: 0, shots: 0, hits: 0, hostagesRescued: 0, hostagesLost: 0, timeSec: 0 },
    rng: createRng(5),
  };
  state.shooter = createActor({ id: 'p', team: 'swat', role: 'player', x: c(2), y: c(5), weapon: createWeapon('carbine') });
  state.actors.push(state.shooter);
  return state;
}
const enemy = (id, tx, ty = 5) => createActor({ id, team: 'terror', role: 'enemy', x: c(tx), y: c(ty), weapon: createWeapon('ak') });
const noSpread = { next: () => 0.5 }; // rng.next() = 0.5 -> zero spread

test('hitscan damages the first actor on the ray', () => {
  const s = world();
  const near = enemy('near', 6);
  const far = enemy('far', 9);
  s.actors.push(near, far);
  const hit = fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(hit, near);
  assert.equal(near.hp, 100 - 34);
  assert.equal(far.hp, 100);
  assert.equal(s.stats.hits, 1);
  assert.ok(s.events.some((e) => e.type === 'shot'));
  assert.ok(s.events.some((e) => e.type === 'hit' && e.target === 'near'));
});

test('a wall stops the bullet before the target', () => {
  const s = world();
  const e = enemy('e', 9);
  s.actors.push(e);
  s.grid.set(5, 5, TILE.WALL);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(e.hp, 100);
  const t = s.tracers[0];
  assert.ok(t.x1 <= 5 * 32 + 1e-6 && t.x1 > 4 * 32);
  assert.ok(s.events.some((ev) => ev.type === 'impact'));
});

test('cover stops bullets too; an open door does not', () => {
  const s = world();
  const e = enemy('e', 9);
  s.actors.push(e);
  s.grid.set(5, 5, TILE.COVER);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(e.hp, 100);
  s.grid.set(5, 5, TILE.DOOR_OPEN);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(e.hp, 66);
});

test('same team takes no damage and does not block the shot', () => {
  const s = world();
  const mate = createActor({ id: 'm', team: 'swat', role: 'mate', x: c(4), y: c(5) });
  const e = enemy('e', 8);
  s.actors.push(mate, e);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(mate.hp, 100);
  assert.equal(e.hp, 66);
});

test('kill marks the actor dead and pushes a kill event', () => {
  const s = world();
  const e = enemy('e', 6);
  e.hp = 20;
  s.actors.push(e);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(e.alive, false);
  assert.equal(e.hp, 0);
  assert.equal(s.stats.kills, 1);
  const k = s.events.find((ev) => ev.type === 'kill');
  assert.equal(k.target, 'e');
  assert.equal(k.by, 'p');
});

test('dead actors are ignored by later shots', () => {
  const s = world();
  const dead = enemy('dead', 5);
  dead.alive = false;
  const e = enemy('e', 8);
  s.actors.push(dead, e);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(e.hp, 66);
});

test('hostages can be hit and killed', () => {
  const s = world();
  const h = createHostage({ id: 'h', x: c(6), y: c(5) });
  s.hostages.push(h);
  fireHitscan(s, s.shooter, 0, noSpread);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(h.alive, false);
  assert.equal(s.stats.hostagesLost, 1);
  assert.equal(s.stats.hits, 0); // hostage hits are not counted as hits
  assert.ok(s.messages.length > 0);
});

test('misses when the target is off the ray, and ignores targets behind', () => {
  const s = world();
  const off = enemy('off', 6, 8);
  const behind = enemy('behind', 0);
  s.actors.push(off, behind);
  assert.equal(fireHitscan(s, s.shooter, 0, noSpread), null);
  assert.equal(off.hp, 100);
  assert.equal(behind.hp, 100);
});

test('range limits the shot', () => {
  const s = world();
  s.grid = new Grid(60, 10, TILE.FLOOR);
  const e = enemy('e', 40); // 38 tiles = 1216 px > range 900
  s.actors.push(e);
  fireHitscan(s, s.shooter, 0, noSpread);
  assert.equal(e.hp, 100);
  assert.ok(Math.abs(s.tracers[0].x1 - (s.shooter.x + 900)) < 1e-6);
});

test('tracer shape, shot noise', () => {
  const s = world();
  fireHitscan(s, s.shooter, 0, noSpread);
  const t = s.tracers[0];
  assert.equal(t.x0, s.shooter.x);
  assert.equal(t.y0, s.shooter.y);
  assert.equal(t.ttl, 0.06);
  assert.equal(s.noises.length, 1);
  assert.equal(s.noises[0].radius, 18 * 32);
});

test('spread: grows with movement, halved when walking', () => {
  const s = world();
  const p = s.shooter;
  const base = computeSpread(p);
  assert.equal(base, 0.035);
  p.moveSpeed = p.speed;
  assert.ok(Math.abs(computeSpread(p) - (0.035 + 0.08)) < 1e-9);
  p.walking = true;
  assert.ok(Math.abs(computeSpread(p) - (0.035 + 0.08) / 2) < 1e-9);
});

test('spread is deterministic for a seed and bounded', () => {
  const run = (seed) => {
    const s = world();
    s.shooter.moveSpeed = s.shooter.speed;
    const rng = createRng(seed);
    for (let i = 0; i < 20; i++) fireHitscan(s, s.shooter, 0, rng);
    return s.tracers.map((t) => t.angle);
  };
  const a = run(9);
  assert.deepEqual(a, run(9));
  assert.ok(a.every((x) => Math.abs(x) <= 0.115 + 1e-9));
  assert.ok(a.some((x) => x !== a[0]));
});

test('shootWeapon spends ammo and counts the shot; empty mag auto-reloads', () => {
  const s = world();
  assert.equal(shootWeapon(s, s.shooter), true);
  assert.equal(s.shooter.weapon.mag, 29);
  assert.equal(s.stats.shots, 1);
  s.shooter.weapon.cooldown = 0;
  s.shooter.weapon.mag = 0;
  assert.equal(shootWeapon(s, s.shooter), false);
  assert.ok(s.shooter.weapon.reloadTimer > 0);
  assert.ok(s.events.some((e) => e.type === 'reload'));
  assert.equal(reloadWeapon(s, s.shooter), false); // already reloading
});
