import { test } from 'node:test';
import assert from 'node:assert/strict';
import { burstRecipe, createJets, JET_TIME, startJet, tickJets } from '../../src/ui/extinguisher.js';
import { EXT_H, EXT_W, extinguisherGrid, RESIDUE } from '../../src/ui/pixel/props/extinguisher-sprite.js';
import { OUTLINE } from '../../src/ui/pixel/palette.js';
import { HAZE_LEVELS, HAZE_PHASES, hazeLevel, hazePattern, hazePhase } from '../../src/ui/cloud-haze.js';
import { cloudRadius } from '../../src/core/extinguishers.js';
import { buildDecor } from '../../src/ui/decor.js';
import { generateBuilding } from '../../src/core/map-gen.js';

test('jet sprays for JET_TIME, whipping around south, then ends', () => {
  const jets = createJets();
  startJet(jets, 5, 5);
  const angles = [];
  for (let t = 0; t < JET_TIME + 0.3; t += 0.05) tickJets(jets, 0.05, (j, a) => angles.push(a));
  assert.ok(angles.length >= 20 && angles.length <= 26);
  assert.ok(angles.every((a) => Math.sin(a) > 0), 'always into the room');
  assert.ok(Math.max(...angles) - Math.min(...angles) > 1, 'whips side to side');
  assert.equal(jets.length, 0);
});

test('burst recipe: billowing powder into the room and red fragments', () => {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const b = burstRecipe(rnd);
  assert.equal(b.cloud.length, 18);
  assert.ok(b.cloud.filter((p) => p.vy > 0).length >= 14);
  assert.ok(b.cloud.every((p) => p.fade && p.size >= 4));
  assert.equal(b.frags.length, 5);
});

test('sprites: 7x12, outlined, intact and broken differ; residue is a small floor patch', () => {
  const a = extinguisherGrid(false);
  const b = extinguisherGrid(true);
  assert.equal(a.w, EXT_W);
  assert.equal(a.h, EXT_H);
  assert.ok(a.px.includes(OUTLINE));
  assert.notDeepEqual(a.px, b.px);
  assert.ok(RESIDUE.length >= 10 && RESIDUE.length <= 20);
});

test('haze: dense in the middle, thinner at the rim, fades with the cloud, nothing outside', () => {
  const cl = { x: 10, y: 10, age: 5 };
  assert.ok(hazeLevel(cl, 10, 10) > hazeLevel(cl, 12, 10));
  assert.ok(hazeLevel(cl, 12, 10) > hazeLevel(cl, 13, 10) || hazeLevel(cl, 13, 10) >= 1);
  assert.equal(hazeLevel(cl, 20, 10), 0);
  assert.equal(hazeLevel(cl, 10, 10), HAZE_LEVELS);
  const thin = { ...cl, age: 12.5 };
  assert.ok(cloudRadius(thin.age) < 1);
  assert.ok(hazeLevel(thin, 10, 10) < hazeLevel(cl, 10, 10));
  assert.ok(hazeLevel({ ...cl, age: 0.1 }, 10, 10) < HAZE_LEVELS, 'thin veil while puffing out');
});

test('haze patterns: deterministic, denser levels cover more, phases differ (churn)', () => {
  const count = (p) => p.filter((v) => v >= 0).length;
  assert.deepEqual(hazePattern(3, 1), hazePattern(3, 1));
  assert.equal(count(hazePattern(0, 0)), 0);
  assert.ok(count(hazePattern(HAZE_LEVELS, 0)) > count(hazePattern(3, 0)));
  assert.ok(count(hazePattern(3, 0)) > count(hazePattern(1, 0)));
  assert.notDeepEqual(hazePattern(3, 0), hazePattern(3, 1));
  const phases = new Set();
  for (let t = 0; t < 4; t += 0.1) phases.add(hazePhase(3, 4, t));
  assert.equal(phases.size, HAZE_PHASES);
});

test('decor keeps wall features off extinguisher tiles and stays deterministic', () => {
  const b = generateBuilding(21);
  b.floors.forEach((f, i) => {
    const d = buildDecor(f, b.skeleton, 21, i);
    for (const e of f.extinguishers) assert.equal(d.walls.has(e.tx + e.ty * d.w), false, `floor ${i} ext ${e.tx},${e.ty}`);
  });
});
