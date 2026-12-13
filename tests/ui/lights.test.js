import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_H, MAP_W } from '../../src/core/constants.js';
import {
  GLOW_CAP, GLOW_KINDS, MUZZLE_RADIUS, VISIBLE_DIM, buildGlows, createLightTiles, cullGlows, glowPulse, lightTiles, lineClear, radialAlpha,
} from '../../src/ui/lights.js';
import { cellRgb, flickerScale, tileDarkness } from '../../src/ui/fog.js';

const noWalls = () => false;

function arrays() {
  return { visible: new Uint8Array(MAP_W * MAP_H), explored: new Uint8Array(MAP_W * MAP_H) };
}

test('muzzle light never lights unseen tiles and never touches the visibility arrays', () => {
  const { visible, explored } = arrays();
  const cx = 20;
  const cy = 20;
  for (let y = cy - 4; y <= cy + 4; y++) for (let x = cx - 4; x <= cx + 4; x++) if ((x + y) % 3 === 0) explored[y * MAP_W + x] = 1;
  visible[cy * MAP_W + cx] = 200;
  visible[cy * MAP_W + cx + 1] = 90;
  const v0 = visible.slice();
  const e0 = explored.slice();
  const out = createLightTiles();
  const n = lightTiles(visible, explored, noWalls, MAP_W, MAP_H, cx, cy, MUZZLE_RADIUS, out);
  assert.ok(n > 3);
  for (let i = 0; i < n; i++) {
    const idx = out.ty[i] * MAP_W + out.tx[i];
    assert.ok(visible[idx] > 0 || explored[idx], `tile ${out.tx[i]},${out.ty[i]} was seen`);
    assert.ok(Math.hypot(out.tx[i] - cx, out.ty[i] - cy) <= MUZZLE_RADIUS + 0.5);
  }
  assert.deepEqual(visible, v0);
  assert.deepEqual(explored, e0);
  assert.equal(lightTiles(new Uint8Array(MAP_W * MAP_H), new Uint8Array(MAP_W * MAP_H), noWalls, MAP_W, MAP_H, cx, cy, MUZZLE_RADIUS, out), 0, 'all-dark map: nothing lit');
});

test('muzzle light: visible tiles get the dim boost, explored-only the full boost; edges of the map are safe', () => {
  const { visible, explored } = arrays();
  explored.fill(1);
  visible[5 * MAP_W + 5] = 255;
  const out = createLightTiles();
  const n = lightTiles(visible, explored, noWalls, MAP_W, MAP_H, 0, 0, MUZZLE_RADIUS, out);
  assert.ok(n > 0 && n <= (2 * MUZZLE_RADIUS + 1) ** 2);
  for (let i = 0; i < n; i++) assert.ok(out.tx[i] >= 0 && out.ty[i] >= 0);
  const m = lightTiles(visible, explored, noWalls, MAP_W, MAP_H, 5, 5, MUZZLE_RADIUS, out);
  let own = -1;
  for (let i = 0; i < m; i++) if (out.tx[i] === 5 && out.ty[i] === 5) own = out.k[i];
  assert.equal(own, VISIBLE_DIM);
  const other = [...Array(m).keys()].find((i) => !(out.tx[i] === 5 && out.ty[i] === 5));
  assert.equal(out.k[other], 1);
});

test('muzzle light is blocked by walls (no bleeding into the next room)', () => {
  const { visible, explored } = arrays();
  explored.fill(1);
  const wallAtX22 = (x) => x === 22;
  assert.equal(lineClear(wallAtX22, 20, 20, 24, 20), false);
  assert.equal(lineClear(wallAtX22, 20, 20, 22, 20), true, 'the wall tile itself is lit');
  const out = createLightTiles();
  const n = lightTiles(visible, explored, wallAtX22, MAP_W, MAP_H, 20, 20, MUZZLE_RADIUS, out);
  for (let i = 0; i < n; i++) assert.ok(out.tx[i] <= 22, `no light past the wall (${out.tx[i]})`);
});

test('radial falloff: opaque near the centre, zero outside the radius, deterministic', () => {
  let near = 0;
  let far = 0;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { near += radialAlpha(x - 4, y - 4, 12, x, y); far += radialAlpha(x + 8, y + 8, 12, x, y); }
  assert.ok(near > far);
  assert.equal(radialAlpha(12, 0, 12, 3, 3), 0);
  assert.equal(radialAlpha(3, 2, 12, 5, 6), radialAlpha(3, 2, 12, 5, 6));
});

function fakeDecor() {
  const w = 48;
  return {
    w,
    props: new Map([
      [3 + 4 * w, { kind: 'desk', on: true, side: 's' }],
      [10 + 4 * w, { kind: 'desk', on: false }],
      [30 + 20 * w, { kind: 'reception', on: true }],
      [40 + 40 * w, { kind: 'desk', on: true, side: 'l', partition: true }],
    ]),
    doors: new Map([[5 + 5 * w, 'exit'], [6 + 6 * w, 'wood']]),
  };
}

test('glow list: lit monitors, powered reception and exit doors only', () => {
  const glows = buildGlows(fakeDecor(), null);
  assert.deepEqual(glows.map((g) => g.kind).sort(), ['amber', 'exit', 'monitor', 'monitor']);
  for (const g of glows) assert.ok(GLOW_KINDS[g.kind]);
  assert.deepEqual(buildGlows(fakeDecor(), null), glows, 'deterministic');
});

test('glow culling: only glows reaching the viewport, capped per frame, buffer reused', () => {
  const list = [];
  for (let i = 0; i < 100; i++) list.push({ x: i * 20, y: 40, tx: 0, ty: 0, kind: 'monitor', phase: 0 });
  const out = [];
  const n = cullGlows(list, 200, 0, 100, 100, GLOW_CAP, out);
  assert.equal(n, out.length);
  assert.ok(n > 0 && n < 12);
  for (const g of out) assert.ok(g.x + 9 >= 200 && g.x - 9 <= 300, 'inside the view (with the glow radius)');
  const all = cullGlows(list, 0, 0, 5000, 100, GLOW_CAP, out);
  assert.equal(all, GLOW_CAP, 'capped');
  const same = out;
  cullGlows(list, 0, 0, 10, 10, GLOW_CAP, out);
  assert.equal(out, same);
  assert.equal(cullGlows(list, 9000, 9000, 10, 10, GLOW_CAP, out), 0);
});

test('glow pulse is slight (+-6%) and deterministic', () => {
  for (let t = 0; t < 20; t += 0.37) {
    const p = glowPulse(3, t);
    assert.ok(p >= 0.88 - 1e-9 && p <= 1 + 1e-9);
    assert.equal(p, glowPulse(3, t));
  }
});

test('flashlight flicker: within +-3%, deterministic; warm edge only in the middle of the falloff', () => {
  let lo = 2;
  let hi = 0;
  for (let t = 0; t < 30; t += 0.013) {
    const k = flickerScale(t);
    lo = Math.min(lo, k);
    hi = Math.max(hi, k);
    assert.equal(k, flickerScale(t));
  }
  assert.ok(lo >= 0.97 - 1e-9 && hi <= 1.03 + 1e-9);
  assert.ok(hi - lo > 0.02, 'it does flicker');
  const state = { visible: new Uint8Array(MAP_W * MAP_H), explored: new Uint8Array(MAP_W * MAP_H) };
  state.visible[0] = 200;
  const a = tileDarkness(state, 0, 0, 1);
  const b = tileDarkness(state, 0, 0, 1.03);
  assert.ok(b < a && a - b < 0.04);
  assert.equal(tileDarkness(state, 0, 0), a, 'default scale = 1');
  assert.deepEqual(cellRgb(0, 0, 0, 0), cellRgb(8, 8, 8, 8), 'clear and opaque cells keep the cool fog colour');
  const mid = cellRgb(3, 3, 3, 3);
  assert.ok(mid[0] > cellRgb(0, 0, 0, 0)[0], 'mid falloff leans warm (more red)');
});
