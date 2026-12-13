import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE, TILE_SIZE } from '../../src/core/constants.js';
import { Grid, tileCenter } from '../../src/core/grid.js';
import { createGame, update } from '../../src/core/game-state.js';
import { createActor, createHostage } from '../../src/core/entities.js';
import { createWeapon } from '../../src/core/weapons.js';
import { createRng } from '../../src/core/rng.js';
import { createEnemyAi } from '../../src/core/ai-enemy.js';
import { createMateAi, findFleeTile } from '../../src/core/ai-team.js';
import { addFrag, fragDamage, MSG_NO_FRAG, throwFrag } from '../../src/core/frag.js';
import { updateGrenades } from '../../src/core/flashbang.js';
import { advanceFloor } from '../../src/core/floor-flow.js';
import { TUNING } from '../../src/core/tuning.js';

const DT = 1 / 60;
const c = tileCenter;

/** Walled 30x11 arena; player at tile (2,5) facing +x, no other actors. */
function arena(seed = 1) {
  const s = createGame(seed);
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
const addEnemy = (s, id, tx, ty = 5, hp = 100) => {
  const e = createActor({ id, team: 'terror', role: 'enemy', x: c(tx), y: c(ty), angle: Math.PI, weapon: createWeapon('ak'), hp });
  e.ai = createEnemyAi(s, e, { ...createRng(9), chance: () => false });
  s.actors.push(e);
  return e;
};
const addMate = (s, id, tx, ty) => {
  const m = createActor({ id, team: 'swat', role: 'mate', x: c(tx), y: c(ty), angle: 0, weapon: createWeapon('carbine') });
  m.ai = createMateAi(0);
  s.actors.push(m);
  return m;
};
/** Throw at tile (tx,5), run until the grenade is gone. */
function throwAndBlow(s, tx = 7, ty = 5) {
  assert.ok(throwFrag(s, s.player, c(tx), c(ty)));
  for (let i = 0; i < 200 && s.grenades.length; i++) updateGrenades(s, DT);
}

test('player starts with 1 frag, throwing spends it and emits fragThrown; empty stock refuses with a message', () => {
  const s = arena();
  assert.equal(s.frags, 1);
  assert.equal(throwFrag(s, s.player, c(6), c(5)), true);
  assert.equal(s.frags, 0);
  assert.equal(s.events.at(-1).type, 'fragThrown');
  assert.equal(s.grenades.length, 1);
  assert.equal(s.grenades[0].kind, 'frag');
  assert.equal(throwFrag(s, s.player, c(6), c(5)), false);
  assert.equal(s.grenades.length, 1);
  assert.ok(s.messages.some((m) => m.text === MSG_NO_FRAG));
});

test('input.frag throws toward the aim point', () => {
  const s = arena();
  update(s, DT, { frag: true, aimX: c(8), aimY: c(5) });
  assert.equal(s.frags, 0);
  assert.equal(s.grenades.length, 1);
  assert.ok(Math.abs(s.grenades[0].lx - c(8)) < 1);
});

test('range clamps to 6 tiles, walls and closed doors stop the grenade, it flies over cover', () => {
  const s = arena();
  throwFrag(s, s.player, c(20), c(5));
  assert.ok(Math.abs(s.grenades[0].lx - (s.player.x + 6 * TILE_SIZE)) < 1);
  const s2 = arena();
  s2.grid.set(5, 5, TILE.WALL);
  throwFrag(s2, s2.player, c(8), c(5));
  assert.ok(s2.grenades[0].lx < 5 * TILE_SIZE);
  const s3 = arena();
  s3.grid.set(5, 5, TILE.DOOR_CLOSED);
  throwFrag(s3, s3.player, c(8), c(5));
  assert.ok(s3.grenades[0].lx < 5 * TILE_SIZE);
  const s4 = arena();
  s4.grid.set(5, 5, TILE.COVER);
  throwFrag(s4, s4.player, c(5), c(5)); // aimed into the cover tile: lands in front of it, on a walkable tile
  assert.ok(s4.grid.isWalkable(Math.floor(s4.grenades[0].lx / TILE_SIZE), 5));
  const s5 = arena();
  s5.grid.set(5, 5, TILE.COVER);
  throwFrag(s5, s5.player, c(8), c(5)); // lobbed over the cover
  assert.ok(Math.abs(s5.grenades[0].lx - c(8)) < 1);
});

test('fuse is 1.5 s, fragLanded is emitted on landing, fragBlast on the bang, beeps before it', () => {
  const s = arena();
  throwFrag(s, s.player, c(7), c(5));
  let t = 0;
  const types = [];
  while (s.grenades.length && t < 3) {
    updateGrenades(s, DT);
    t += DT;
    for (const e of s.events) types.push(e.type);
    s.events.length = 0;
  }
  assert.ok(Math.abs(t - 1.5) < 0.05, `t=${t}`);
  assert.equal(types.filter((x) => x === 'fragLanded').length, 1);
  assert.equal(types.filter((x) => x === 'fragBeep').length, 2);
  assert.equal(types.filter((x) => x === 'fragBlast').length, 1);
  assert.ok(types.indexOf('fragLanded') < types.indexOf('fragBeep') && types.indexOf('fragBeep') < types.indexOf('fragBlast'));
});

test('damage falls off with distance: >= 100 within half a tile, 0 at the edge, monotonic', () => {
  assert.ok(fragDamage(0.4 * TILE_SIZE) >= 100);
  assert.equal(fragDamage(3.5 * TILE_SIZE), 0);
  assert.equal(fragDamage(5 * TILE_SIZE), 0);
  let prev = Infinity;
  for (let d = 0; d < 3.5 * TILE_SIZE; d += 4) {
    const v = fragDamage(d);
    assert.ok(v <= prev);
    prev = v;
  }
  const s = arena();
  const near = addEnemy(s, 'near', 7, 5);
  const mid = addEnemy(s, 'mid', 7, 7); // 2 tiles from the blast, a clear line
  const far = addEnemy(s, 'far', 11, 5); // 4 tiles: outside
  for (const e of [near, mid, far]) e.ai.state = 'idle';
  throwAndBlow(s, 7, 5);
  assert.ok(near.hp <= 0 && !near.alive);
  assert.ok(mid.alive && mid.hp < 100 && mid.hp > 0, `mid hp ${mid.hp}`);
  assert.equal(far.hp, 100);
});

test('walls, closed doors and cover shield the blast', () => {
  for (const tile of [TILE.WALL, TILE.DOOR_CLOSED, TILE.COVER]) {
    const s = arena();
    s.grid.set(8, 5, tile);
    const e = addEnemy(s, 'e', 9, 5);
    throwAndBlow(s, 7, 5);
    assert.equal(e.hp, 100, `tile ${tile}`);
    assert.equal(e.alive, true);
  }
  const s = arena();
  const e = addEnemy(s, 'e', 9, 5);
  throwAndBlow(s, 7, 5);
  assert.ok(e.hp < 100);
});

test('friendly fire: the thrower and mates are hurt, hostages too; kills are credited to the thrower', () => {
  const s = arena();
  const mate = addMate(s, 'mate0', 7, 6);
  const hostage = createHostage({ id: 'h', x: c(8), y: c(5) });
  s.hostages = [hostage];
  s.player.x = c(5);
  s.player.y = c(5);
  const hp0 = s.player.hp;
  const e = addEnemy(s, 'e', 7, 5);
  e.ai.state = 'idle';
  throwAndBlow(s, 7, 5);
  assert.ok(s.player.hp < hp0, 'player hurt');
  assert.ok(mate.hp < mate.maxHp, 'mate hurt');
  assert.ok(hostage.hp < 60);
  const kill = s.events.find((ev) => ev.type === 'kill' && ev.target === 'e');
  assert.ok(kill && kill.by === 'player');
  assert.equal(s.stats.kills, 1); // only the terrorist counts, not a killed mate
  assert.ok(s.events.filter((ev) => ev.type === 'hit').every((ev) => ev.frag === true && ev.shooter === 'player'));
});

test('killing the player with an own frag ends the game; mate kills do not count as kills', () => {
  const s = arena();
  s.player.x = c(7);
  s.player.y = c(5);
  const mate = addMate(s, 'mate0', 7, 5);
  mate.stunned = 9; // frozen: cannot run away
  throwFrag(s, s.player, s.player.x, s.player.y);
  for (let i = 0; i < 120; i++) update(s, DT, {});
  assert.equal(s.player.alive, false);
  assert.equal(mate.alive, false);
  assert.equal(s.phase, 'gameOver');
  assert.equal(s.stats.kills, 0);
});

test('closed doors within 1.5 tiles are blown open (door events), farther ones are not', () => {
  const s = arena();
  s.grid.set(8, 4, TILE.DOOR_CLOSED); // ~1.4 tiles from a blast at (7,5)... centre distance sqrt(1+1)=1.41
  s.grid.set(7, 8, TILE.DOOR_CLOSED); // 3 tiles
  throwAndBlow(s, 7, 5);
  assert.equal(s.grid.get(8, 4), TILE.DOOR_OPEN);
  assert.equal(s.grid.get(7, 8), TILE.DOOR_CLOSED);
  assert.ok(s.events.some((e) => e.type === 'door' && e.open && e.blown));
});

test('the blast is loud (22 tiles) and 3-5 shrapnel impacts appear on nearby walls', () => {
  const s = arena();
  s.grid.set(8, 4, TILE.WALL);
  s.grid.set(8, 6, TILE.WALL);
  throwAndBlow(s, 7, 5);
  const n = s.noises.find((x) => x.radius === 22 * TILE_SIZE);
  assert.ok(n && n.team === 'swat' && n.source === 'player');
  const holes = s.events.filter((e) => e.type === 'impact' && e.frag);
  assert.ok(holes.length >= 3 && holes.length <= 5, `holes ${holes.length}`);
});

test('+1 frag per cleared floor, capped at 2', () => {
  const s = createGame(3);
  assert.equal(s.frags, 1);
  advanceFloor(s);
  assert.equal(s.frags, 2);
  advanceFloor(s);
  assert.equal(s.frags, 2);
  s.frags = 0;
  addFrag(s);
  assert.equal(s.frags, 1);
});

test('mates within 4 tiles of a landed frag flee to a tile 4.5+ tiles away; far mates stay', () => {
  const s = arena();
  const near = addMate(s, 'mate0', 9, 5);
  const far = addMate(s, 'mate1', 20, 5);
  s.player.y = c(2);
  throwFrag(s, s.player, c(7), c(5));
  for (let i = 0; i < 30; i++) updateGrenades(s, DT);
  assert.ok(near.ai.flee, 'near mate flees');
  assert.equal(far.ai.flee, null);
  const bx = s.grenades[0].lx;
  const by = s.grenades[0].ly;
  assert.ok(Math.hypot(c(near.ai.flee.tx) - bx, c(near.ai.flee.ty) - by) >= 4.5 * TILE_SIZE - 1);
  const d0 = Math.hypot(near.x - bx, near.y - by);
  for (let i = 0; i < 60; i++) update(s, DT, { aimX: c(7), aimY: c(5) });
  assert.ok(Math.hypot(near.x - bx, near.y - by) > d0 + TILE_SIZE, 'mate ran away from the grenade');
});

test('flee prefers a tile hidden behind a wall and never picks an unreachable one', () => {
  const s = arena();
  const m = addMate(s, 'mate0', 9, 5);
  for (let y = 1; y < 10; y++) s.grid.set(11, y, TILE.WALL); // sealed room: only tiles x < 11 reachable
  const t = findFleeTile(s, m, c(7), c(5));
  assert.ok(t);
  assert.ok(t.x < 11);
  assert.ok(Math.hypot(c(t.x) - c(7), c(t.y) - c(5)) >= 4.5 * TILE_SIZE);
});

test('a frag fight is deterministic for the same seed', () => {
  const run = () => {
    const s = arena(5);
    addEnemy(s, 'a', 9, 4);
    addEnemy(s, 'b', 8, 7);
    throwAndBlow(s, 8, 5);
    return JSON.stringify([s.events.map((e) => [e.type, Math.round(e.x ?? 0), Math.round(e.y ?? 0), e.damage]), s.actors.map((a) => a.hp)]);
  };
  assert.equal(run(), run());
});

test('tuning knobs drive the blast', () => {
  const s = arena();
  const e = addEnemy(s, 'e', 9, 5);
  const old = TUNING.fragDamage;
  TUNING.fragDamage = 10;
  try { throwAndBlow(s, 7, 5); } finally { TUNING.fragDamage = old; }
  assert.ok(e.alive && e.hp > 90);
});
