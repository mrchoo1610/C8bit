import test from 'node:test';
import assert from 'node:assert/strict';
import { TILE } from '../../src/core/constants.js';
import { generateBuilding } from '../../src/core/map-gen.js';
import { DECAL_CAPS, HOLE_CAP, MAT, MAX_DECALS, buildDecor, decorSignature, roomAt } from '../../src/ui/decor.js';
import { COVER_KINDS } from '../../src/ui/pixel/props/cover-props.js';

const SEEDS = [1, 7, 42, 1331451749];
const decorOf = (seed, i) => {
  const b = generateBuilding(seed);
  return { b, f: b.floors[i], d: buildDecor(b.floors[i], b.skeleton, seed, i) };
};
const kinds = (d) => [...d.props.values()].map((p) => p.kind);

test('decor is deterministic per seed and differs between seeds', () => {
  for (const seed of SEEDS) {
    for (let i = 0; i < 5; i++) assert.equal(decorSignature(decorOf(seed, i).d), decorSignature(decorOf(seed, i).d), `seed ${seed} floor ${i}`);
  }
  assert.notEqual(decorSignature(decorOf(1, 2).d), decorSignature(decorOf(7, 2).d));
  assert.notEqual(decorSignature(decorOf(1, 2).d), decorSignature(decorOf(1, 3).d));
});

test('props sit only on COVER tiles, wall features only on wall-like tiles, doors only on doors', () => {
  for (const seed of SEEDS) {
    for (let i = 0; i < 5; i++) {
      const { f, d } = decorOf(seed, i);
      const g = f.grid;
      for (const [idx, p] of d.props) {
        assert.equal(g.cells[idx], TILE.COVER, `prop ${p.kind} on a non-cover tile`);
        assert.ok(COVER_KINDS.includes(p.kind), `unknown prop kind ${p.kind}`);
      }
      for (const [idx, w] of d.walls) assert.ok([TILE.WALL, TILE.ELEVATOR].includes(g.cells[idx]), `${w.kind} on ${g.cells[idx]}`);
      for (const idx of d.doors.keys()) assert.ok([TILE.DOOR_CLOSED, TILE.DOOR_OPEN].includes(g.cells[idx]));
      for (let idx = 0; idx < g.cells.length; idx++) if (g.cells[idx] === TILE.COVER) assert.ok(d.props.has(idx), 'every cover tile has a prop');
    }
  }
});

test('nothing solid-looking is drawn on walkable floor: decals are flat, sit on FLOOR tiles, never use a cover kind', () => {
  for (const seed of SEEDS) {
    for (let i = 0; i < 5; i++) {
      const { f, d } = decorOf(seed, i);
      for (const dc of d.decals) {
        assert.ok(!COVER_KINDS.includes(dc.kind));
        assert.equal(f.grid.get(Math.floor(dc.x / 16), Math.floor(dc.y / 16)), TILE.FLOOR, `${dc.kind} decal off the floor`);
      }
    }
  }
});

test('every lobby has a reception and elevator decor; office floors have desks', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const b = generateBuilding(seed);
    const lobby = buildDecor(b.floors[0], b.skeleton, seed, 0);
    assert.ok(kinds(lobby).includes('reception'), `seed ${seed}: reception`);
    assert.ok([...lobby.walls.values()].some((w) => w.kind === 'elev'), `seed ${seed}: elevator`);
    for (let i = 1; i < 5; i++) {
      const d = buildDecor(b.floors[i], b.skeleton, seed, i);
      assert.ok(kinds(d).includes('desk'), `seed ${seed} floor ${i}: desks`);
      assert.ok([...d.walls.values()].some((w) => w.kind === 'elev'));
    }
  }
});

test('lobby has gates, a glass entrance and the generic logo plate; stair doors get exit signs', () => {
  const { d } = decorOf(12345, 0);
  assert.ok(kinds(d).includes('gate'));
  assert.ok([...d.walls.values()].some((w) => w.kind === 'glass'));
  assert.ok([...d.walls.values()].some((w) => w.kind === 'logo'));
  assert.equal([...d.doors.values()].filter((s) => s === 'exit').length, 2);
});

test('barricade tiles get barricade props (crates / desk with tape)', () => {
  const { f, d } = decorOf(5, 2);
  for (const b of f.barricades) assert.equal(d.props.get(b.x + b.y * d.w).kind, 'barricade');
});

test('decal caps are respected (total and per kind)', () => {
  for (const seed of SEEDS) {
    for (let i = 0; i < 5; i++) {
      const { d } = decorOf(seed, i);
      assert.ok(d.decals.length <= MAX_DECALS);
      const n = {};
      for (const dc of d.decals) n[dc.kind] = (n[dc.kind] ?? 0) + 1;
      for (const [k, c] of Object.entries(n)) assert.ok(c <= DECAL_CAPS[k], `${k} ${c}`);
    }
  }
  assert.equal(HOLE_CAP, 64);
});

test('casings lie near enemy spawns', () => {
  const { f, d } = decorOf(42, 3);
  const cs = d.decals.filter((x) => x.kind === 'casing');
  assert.ok(cs.length > 0);
  for (const c of cs) assert.ok(f.enemySpawns.some((s) => Math.floor(c.x / 16) === s.x && Math.floor(c.y / 16) === s.y));
});

test('floor materials by zone: marble lobby, carpet in lease rooms, vinyl corridors, tiled restrooms, concrete stairs', () => {
  const { b, f, d } = decorOf(12345, 0);
  const at = (x, y) => d.mat[y * d.w + x];
  const sk = b.skeleton;
  assert.equal(at(24, 5), MAT.MARBLE);
  assert.equal(at(sk.restrooms[0].x, sk.restrooms[0].y + 1), MAT.TILE);
  assert.equal(at(sk.stairRects.A.x + 1, sk.stairRects.A.y + 1), MAT.CONCRETE);
  const o = decorOf(12345, 2);
  const mats = new Set(o.d.mat);
  for (const m of [MAT.CARPET, MAT.VINYL, MAT.TILE, MAT.CONCRETE]) assert.ok(mats.has(m), `office has material ${m}`);
  assert.ok(roomAt(f.rooms, f.start.x, f.start.y) !== undefined);
});

test('joins: neighbouring desks / reception tiles are joined, single props are not', () => {
  const { d } = decorOf(12345, 4);
  const joined = [...d.props.values()].filter((p) => p.kind === 'desk' && (p.join.l || p.join.r || p.join.u || p.join.d));
  assert.ok(joined.length > 0);
  for (const p of d.props.values()) if (p.kind === 'plant' || p.kind === 'cabinet') assert.deepEqual(p.join, { l: false, r: false, u: false, d: false });
});
