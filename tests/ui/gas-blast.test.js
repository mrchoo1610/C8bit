import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIRE_FADE, FIRE_FRAMES, FIRE_H, FIRE_W, GAS_FIRE_TTL, GAS_FIREBALL_MAX, GAS_FLASH_TTL, GAS_LIGHT_TTL, GAS_PARTICLES, GAS_RING_MAX, GAS_RING_TTL,
  JET_WHITE_TTL, fireFrame, fireLevel, firePixels, forEachGasScorch, forEachJetPixel, gasBlobCount, gasParticles, gasShape, leakShake,
} from '../../src/ui/gas-blast.js';
import { fragShape, forEachFragScorch, FRAG_FIREBALL_MAX, FRAG_RING_MAX } from '../../src/ui/frag-blast.js';
import { GAS_BIG, GAS_MID, SHAKE, createFeedback, onEvents } from '../../src/ui/feedback.js';
import { generateBuilding } from '../../src/core/map-gen.js';
import { TILE } from '../../src/core/constants.js';
import { MAT, buildDecor, decorSignature } from '../../src/ui/decor.js';
import { buildCoverGrid } from '../../src/ui/pixel/props/cover-props.js';

test('white flash lasts 0.1 s, the fireball is bigger than the frag one (~26 px) and gone at 0.8 s', () => {
  assert.ok(gasShape(0.02).flashR > 0);
  assert.equal(gasShape(GAS_FLASH_TTL + 0.01).flashR, 0);
  const peak = Math.max(...Array.from({ length: 81 }, (_, i) => gasShape(i / 100).fireR));
  assert.equal(peak, GAS_FIREBALL_MAX);
  assert.ok(GAS_FIREBALL_MAX > FRAG_FIREBALL_MAX);
  assert.ok(gasShape(0.3).fireR > gasShape(0.7).fireR);
  assert.equal(gasShape(GAS_FIRE_TTL).fireR, 0);
  assert.notEqual(gasShape(0.05).fireColor, gasShape(0.6).fireColor);
  assert.ok(fragShape(0.2).fireR < gasShape(0.3).fireR);
});

test('5-7 flame blobs roll upward, deterministic per seed; the ball rises', () => {
  for (let seed = 0; seed < 60; seed++) {
    const n = gasBlobCount(seed);
    assert.ok(n >= 5 && n <= 7);
    assert.equal(gasShape(0.4, seed).blobs.length, n);
  }
  assert.equal(gasShape(0.03, 1).blobs.length, 0);
  assert.deepEqual(gasShape(0.4, 9).blobs, gasShape(0.4, 9).blobs);
  const early = gasShape(0.15, 3).blobs;
  const late = gasShape(0.7, 3).blobs;
  assert.ok(Math.min(...late.map((b) => b.dy)) < Math.min(...early.map((b) => b.dy)), 'blobs climb');
  assert.ok(gasShape(0.6).lift > gasShape(0.1).lift);
});

test('dust ring reaches ~72 px (bigger than the frag ring) and fades; light lasts 0.5 s', () => {
  assert.ok(GAS_RING_MAX > FRAG_RING_MAX);
  const a = gasShape(0.1).ring;
  const b = gasShape(0.5).ring;
  assert.ok(b.r > a.r && b.a < a.a);
  assert.ok(gasShape(GAS_RING_TTL - 0.01).ring.r >= GAS_RING_MAX - 8);
  assert.equal(gasShape(GAS_RING_TTL).ring, null);
  assert.equal(gasShape(0).light, 1);
  assert.equal(gasShape(GAS_LIGHT_TTL).light, 0);
});

test('particle recipe: 30 sparks, 6 metal, 4 counter chunks, 20 smoke puffs lingering 4-5 s as a mushroom (stem + sideways cap)', () => {
  const ps = gasParticles(42);
  const by = (k) => ps.filter((p) => p.kind === k);
  assert.equal(by('spark').length, 30);
  assert.equal(by('metal').length, 6);
  assert.equal(by('counter').length, 4);
  assert.equal(by('smoke').length, 20);
  assert.equal(by('debris').length, GAS_PARTICLES.embers);
  for (const p of by('smoke')) {
    assert.ok(p.ttl >= 4 && p.ttl <= 5, `ttl ${p.ttl}`);
    assert.ok(p.vy < 0 && p.fade);
    assert.ok(((parseInt(p.color.slice(1), 16) >> 16) & 255) < 100, 'dark');
  }
  const smoke = by('smoke');
  assert.ok(smoke.some((p) => Math.abs(p.vx) <= 3 + 3) && smoke.some((p) => Math.abs(p.vx) >= 10), 'stem and spreading cap');
  assert.ok(Math.min(...smoke.map((p) => p.dy)) < -22, 'the cap sits above the stem');
  for (const p of by('metal')) assert.ok(p.g >= 200 && Math.hypot(p.vx, p.vy) > 25);
  assert.deepEqual(gasParticles(42), ps);
  assert.notDeepEqual(gasParticles(43), ps);
});

test('scorch is bigger than the frag scorch, with soot streaks and debris specks, deterministic', () => {
  const gas = (seed) => { const o = []; forEachGasScorch(seed, (x, y, k) => o.push([x, y, k])); return o; };
  const frag = []; forEachFragScorch(3, (x, y) => frag.push([x, y]));
  const a = gas(3);
  assert.deepEqual(a, gas(3));
  assert.notDeepEqual(a, gas(4));
  assert.ok(a.length > frag.length * 1.5);
  assert.ok(Math.max(...a.map(([, y]) => Math.abs(y))) >= 9);
  for (const k of [0, 1, 3, 4]) assert.ok(a.some(([, , s]) => s === k), `shade ${k}`);
  assert.ok(a.some(([x, y, k]) => x === 0 && y === 0 && k === 0));
});

test('leak: 1 px shake alternates; white jet for 0.3 s, then a blue-orange jet flame', () => {
  const dx = new Set(Array.from({ length: 12 }, (_, i) => leakShake(i / 60).dx));
  assert.deepEqual([...dx].sort(), [-1, 1]);
  const colors = (t) => { const s = new Set(); forEachJetPixel(t, 5, (x, y, c) => s.add(c)); return s; };
  const white = colors(0.1);
  assert.ok([...white].every((c) => ['#ffffff', '#d9dee6'].includes(c)), 'hiss is white');
  const flame = colors(JET_WHITE_TTL + 0.1);
  assert.ok(flame.has('#5ab4ff') || flame.has('#bfe4ff'), 'blue base');
  assert.ok(flame.has('#ff8a24') || flame.has('#ffd36a'), 'orange body');
  let up = 0;
  forEachJetPixel(0.5, 5, (x, y) => { if (y < 0) up++; });
  assert.ok(up > 12, 'the jet goes up from the valve');
  const len = (t) => { let m = 0; forEachJetPixel(t, 5, (x, y) => { m = Math.max(m, -y); }); return m; };
  assert.ok(len(0.28) > len(0.02), 'hiss grows');
});

test('fire patch: 3 animation frames, dies down over the last 1.5 s, frames differ and stay inside the tile sprite', () => {
  assert.equal(fireLevel(0, 6), 0);
  assert.equal(fireLevel(6 - FIRE_FADE - 0.01, 6), 0);
  assert.equal(fireLevel(6 - FIRE_FADE + 0.1, 6), 1);
  assert.equal(fireLevel(6 - 0.3, 6), 2);
  for (let level = 0; level < 3; level++) {
    const sigs = new Set();
    for (let f = 0; f < FIRE_FRAMES; f++) {
      const px = firePixels(level, f);
      assert.ok(px.length > 8);
      for (const p of px) assert.ok(p.x >= 0 && p.x < FIRE_W && p.y >= 0 && p.y < FIRE_H, `${level}/${f} ${p.x},${p.y}`);
      sigs.add(JSON.stringify(px));
    }
    assert.equal(sigs.size, FIRE_FRAMES, `level ${level} frames differ`);
  }
  const height = (level) => Math.min(...firePixels(level, 0).map((p) => p.y));
  assert.ok(height(0) < height(1) && height(1) < height(2), 'lower flames as it dies');
  assert.ok(firePixels(0, 0).length > firePixels(2, 0).length * 2);
  const frames = new Set(Array.from({ length: 30 }, (_, i) => fireFrame(i / 9, 3, 4)));
  assert.equal(frames.size, FIRE_FRAMES);
  assert.notEqual(fireFrame(0.5, 3, 4), fireFrame(0.5, 4, 4), 'neighbouring tiles are offset');
});

test('heavy screen shake: 10 within 10 tiles, 5 within 16, none farther; stronger than a frag', () => {
  const g = { player: { id: 'player', x: 0, y: 0 } };
  const amp = (d) => {
    const fb = createFeedback({ shake: true });
    onEvents(fb, [{ type: 'gasBoom', x: d * 32, y: 0 }], g);
    return fb.amp;
  };
  assert.equal(amp(3), SHAKE.gasBig);
  assert.equal(amp(10), SHAKE.gasBig);
  assert.equal(amp(12), SHAKE.gasMid);
  assert.equal(amp(16), SHAKE.gasMid);
  assert.equal(amp(17), 0);
  assert.ok(SHAKE.gasBig > SHAKE.fragBig);
  assert.equal(GAS_BIG, 10 * 32);
  assert.equal(GAS_MID, 16 * 32);
  const off = createFeedback({ shake: false });
  onEvents(off, [{ type: 'gasBoom', x: 0, y: 0 }], g);
  assert.equal(off.amp, 0);
});

test('pantry decor: counter run with a sink, gas cylinders, kitchen tile floor; deterministic', () => {
  for (const seed of [1, 7, 42]) {
    const b = generateBuilding(seed);
    b.floors.forEach((f, i) => {
      const d = buildDecor(f, b.skeleton, seed, i);
      if (i === 0) { assert.ok(![...d.props.values()].some((p) => p.kind === 'gas' || p.kind === 'counter')); return; }
      const counters = [...d.props].filter(([, p]) => p.kind === 'counter');
      const cyl = [...d.props].filter(([, p]) => p.kind === 'gas');
      assert.equal(counters.length, f.pantry.counter.length);
      assert.equal(cyl.length, f.gasCylinders.length);
      assert.ok(counters.some(([, p]) => p.item === 'sink'), 'sink');
      if (counters.length >= 3) assert.ok(counters.some(([, p]) => p.item === 'microwave') && counters.some(([, p]) => p.item === 'kettle'));
      for (const [idx] of [...counters, ...cyl]) assert.equal(f.grid.cells[idx], TILE.COVER);
      const room = f.rooms[f.pantry.roomId];
      let tiles = 0;
      for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) if (d.mat[x + y * d.w] === MAT.TILE) tiles++;
      assert.equal(tiles, room.w * room.h, 'tile floor in the pantry');
      assert.equal(decorSignature(d), decorSignature(buildDecor(f, b.skeleton, seed, i)));
    });
  }
});

test('gas cylinder sprite: red-orange body with a white band and a brass valve; counter items read differently', () => {
  const colors = (g) => new Set(g.px.filter(Boolean));
  const g = colors(buildCoverGrid({ kind: 'gas', variant: 0 }, 0));
  assert.ok(g.has('#c9502a') && g.has('#e9e6dc') && g.has('#c9a24a'), 'orange body, white band, brass valve');
  const sig = (item) => JSON.stringify(buildCoverGrid({ kind: 'counter', variant: 0, item }, 0).px);
  const all = ['sink', 'microwave', 'kettle', 'plain'].map(sig);
  assert.equal(new Set(all).size, 4);
});
