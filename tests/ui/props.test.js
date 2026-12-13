import test from 'node:test';
import assert from 'node:assert/strict';
import { ENV, OUTLINE, mixHex } from '../../src/ui/pixel/palette.js';
import { COVER_KINDS, buildCoverGrid } from '../../src/ui/pixel/props/cover-props.js';
import { COVER_SPRITE_H, COVER_W, joinOf } from '../../src/ui/pixel/props/prop-grid.js';
import { buildCapGrid, buildFaceGrid, buildLeafGrid, buildStairsGrid } from '../../src/ui/pixel/props/walls.js';
import { FLOOR_VARIANTS, MAT, buildFloorGrid } from '../../src/ui/pixel/props/floors.js';
import { WEAPON_NAMES, buildCasingGrid, buildFlashGrid, buildFlashbangGrid, buildWeaponGrid } from '../../src/ui/pixel/props/items.js';
import { DECAL_KINDS, buildDecalGrid, buildHoleGrid } from '../../src/ui/pixel/props/decals.js';
import { WALL_H } from '../../src/ui/pixel/props/wall-h.js';

const at = (g, x, y) => (x < 0 || y < 0 || x >= g.w || y >= g.h ? null : g.px[y * g.w + x]);
const opaque = (g) => g.px.filter(Boolean).length;

/** Every opaque pixel with a transparent neighbour must be the outline, except on sides marked `closed` (joined to a neighbour). */
function edgesAreOutline(g, closed = {}, padTop = 0) {
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (!at(g, x, y)) continue;
      for (const [dx, dy, side] of [[1, 0, 'r'], [-1, 0, 'l'], [0, 1, 'd'], [0, -1, 'u']]) {
        const off = x + dx < 0 || y + dy < padTop || x + dx >= g.w || y + dy >= g.h;
        if (off && closed[side]) continue;
        if (!at(g, x + dx, y + dy) && at(g, x, y) !== OUTLINE) return `${x},${y} side ${side}`;
      }
    }
  }
  return null;
}

const SPEC = { variant: 1, on: true, papers: true, mug: true, partition: true, plate: true, side: 's' };

test('cover props: every kind, every join mask has an outline on its open edges and the common cover cue', () => {
  for (const kind of COVER_KINDS) {
    for (let mask = 0; mask < 16; mask++) {
      for (const v of [{ ...SPEC, kind }, { kind, variant: 0 }]) {
        const g = buildCoverGrid(v, mask);
        assert.equal(g.w, COVER_W);
        assert.equal(g.h, COVER_SPRITE_H);
        assert.ok(opaque(g) > 120, `${kind}: not empty`);
        const j = joinOf(mask);
        assert.equal(edgesAreOutline(g, j, j.u ? 1 : 0), null, `${kind} mask ${mask}`);
      }
    }
  }
});

test('cover cue: open top edge is outlined, face top has a lighter edge row', () => {
  for (const kind of COVER_KINDS) {
    const g = buildCoverGrid({ ...SPEC, kind }, 0);
    assert.equal(at(g, 8, 0), OUTLINE, `${kind} top outline`);
    assert.equal(at(g, 8, COVER_SPRITE_H - 1), OUTLINE, `${kind} bottom outline`);
    assert.notEqual(at(g, 8, 17), at(g, 8, 19), `${kind}: lighter face edge row`);
  }
});

test('walls: caps and faces are outlined on every open side', () => {
  for (const kind of ['wall', 'door', 'glassdoor', 'exitdoor', 'elev']) {
    for (let m = 0; m < 16; m++) {
      const g = buildCapGrid(kind, m);
      assert.equal(g.w, 16);
      assert.equal(g.h, 16);
      assert.equal(edgesAreOutline(g, { u: m & 1, l: m & 2, r: m & 4, d: m & 8 }), null, `${kind} cap ${m}`);
    }
  }
  const faces = ['plain', 'window', 'glass', 'logo', 'whiteboard', 'art', 'door', 'glassdoor', 'exitdoor', 'elev'];
  for (const kind of faces) {
    for (let m = 0; m < 4; m++) {
      const g = buildFaceGrid(kind, m, 1);
      assert.equal(g.h, WALL_H);
      assert.equal(edgesAreOutline(g, { u: true, l: m & 1, r: m & 2 }), null, `${kind} face ${m}`);
    }
  }
});

test('stairs, leaves, decals, items: sizes, outlines on solid items', () => {
  for (const up of [true, false]) assert.equal(buildStairsGrid(up).w, 16);
  for (const v of [0, 1]) for (const glass of [false, true]) assert.equal(edgesAreOutline(buildLeafGrid(!!v, glass)), null);
  for (const k of DECAL_KINDS) for (let v = 0; v < 4; v++) assert.ok(opaque(buildDecalGrid(k, v)) > 0, k);
  for (const k of ['chair', 'chairDown']) assert.equal(edgesAreOutline(buildDecalGrid(k, 0)), null, k);
  assert.ok(opaque(buildHoleGrid(0)) >= 3);
  for (const armed of [false, true]) assert.equal(edgesAreOutline(buildFlashbangGrid(armed)), null);
  for (const w of WEAPON_NAMES) assert.equal(edgesAreOutline(buildWeaponGrid(w)), null, w);
  assert.deepEqual(WEAPON_NAMES.slice().sort(), ['ak', 'carbine', 'pistol']);
});

test('flashbang has a red stripe and a pin; muzzle flash has 3 shrinking frames; casing is 2 px', () => {
  const g = buildFlashbangGrid(false);
  assert.ok(g.px.includes('#c24a4a'), 'red stripe');
  assert.ok(g.px.includes('#cfd2d6'), 'pin');
  const sizes = [0, 1, 2].map((f) => buildFlashGrid(f).w);
  assert.deepEqual(sizes, [7, 5, 3]);
  for (const v of [0, 1]) assert.equal(opaque(buildCasingGrid(v)), 2);
});

test('floors: every material is dark and calm (darker than walls and cover), 4 variants differ', () => {
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).reduce((a, b, i) => a + b * [0.3, 0.59, 0.11][i], 0);
  for (const m of Object.values(MAT)) {
    const grids = Array.from({ length: FLOOR_VARIANTS }, (_, v) => buildFloorGrid(m, v));
    for (const g of grids) {
      assert.equal(opaque(g), 256);
      const avg = g.px.reduce((a, c) => a + lum(c), 0) / 256;
      assert.ok(avg < lum(ENV.plaster) * 0.6, `material ${m} avg ${avg}`);
      assert.ok(avg < lum(ENV.wood), `material ${m} darker than wood`);
    }
    assert.ok(new Set(grids.map((g) => g.px.join())).size > 1, `material ${m} has variants`);
  }
  assert.ok(lum(mixHex(ENV.exitGreen, '#000000', 0)) > 150); // light sources stay the brightest accents
});
