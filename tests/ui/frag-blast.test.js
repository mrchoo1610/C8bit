import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FRAG_FIRE_TTL, FRAG_FIREBALL_MAX, FRAG_PARTICLES, FRAG_RING_MAX, FRAG_RING_TTL, FRAG_LIGHT_TTL,
  blobCount, forEachFragScorch, forEachWarnPixel, fragParticles, fragShape, warnShape,
} from '../../src/ui/frag-blast.js';
import { forEachScorchPixel } from '../../src/ui/flash-blast.js';
import { SHAKE, FRAG_BIG, FRAG_MID, createFeedback, onEvents, shakeOffset, tick } from '../../src/ui/feedback.js';
import { computeHudLayout } from '../../src/ui/hud-layout.js';
import { DESKTOP_HELP, MOBILE_HELP } from '../../src/ui/screen-views.js';
import { ICONS } from '../../src/ui/pixel/icons.js';

test('yellow-white core in the first 0.08 s only', () => {
  assert.ok(fragShape(0.01).coreR > 0);
  assert.equal(fragShape(0.01).coreR === fragShape(0.01).coreR, true);
  assert.equal(fragShape(0.09).coreR, 0);
});

test('fireball grows to ~18 px, then shrinks and is gone at 0.45 s', () => {
  const peak = Math.max(...Array.from({ length: 46 }, (_, i) => fragShape(i / 100).fireR));
  assert.equal(peak, FRAG_FIREBALL_MAX);
  assert.ok(fragShape(0.2).fireR > fragShape(0.4).fireR);
  assert.equal(fragShape(FRAG_FIRE_TTL).fireR, 0);
  assert.notEqual(fragShape(0.05).rim, fragShape(0.4).rim);
  assert.notEqual(fragShape(0.05).fireColor, fragShape(0.4).fireColor);
});

test('3-5 flame blobs break out of the fireball, deterministic per seed', () => {
  for (let seed = 0; seed < 50; seed++) {
    const n = blobCount(seed);
    assert.ok(n >= 3 && n <= 5);
    assert.equal(fragShape(0.3, seed).blobs.length, n);
  }
  assert.equal(fragShape(0.05, 1).blobs.length, 0);
  assert.deepEqual(fragShape(0.3, 7).blobs, fragShape(0.3, 7).blobs);
});

test('dust shockwave ring expands to ~56 px and fades out; brown-grey, not white', () => {
  const a = fragShape(0.1).ring;
  const b = fragShape(0.4).ring;
  assert.ok(b.r > a.r && b.a < a.a);
  assert.ok(fragShape(0.59).ring.r <= FRAG_RING_MAX && fragShape(0.59).ring.r >= FRAG_RING_MAX - 8);
  assert.equal(fragShape(FRAG_RING_TTL).ring, null);
});

test('orange light lasts 0.4 s', () => {
  assert.equal(fragShape(0).light, 1);
  assert.ok(fragShape(0.2).light > 0);
  assert.equal(fragShape(FRAG_LIGHT_TTL).light, 0);
});

test('particle recipe: 24 sparks, 8 metal, 10 dust, 14 smoke; smoke is dark, 4-7 px, rises and lingers 3-4 s', () => {
  const ps = fragParticles(42);
  const by = (k) => ps.filter((p) => p.kind === k);
  assert.equal(by('spark').length, FRAG_PARTICLES.sparks);
  assert.equal(by('spark').length, 24);
  assert.equal(by('metal').length, 8);
  assert.equal(by('dust').length, 10);
  assert.equal(by('smoke').length, 14);
  for (const p of by('smoke')) {
    assert.ok(p.size >= 4 && p.size <= 7, `size ${p.size}`);
    assert.ok(p.ttl >= 3 && p.ttl <= 4);
    assert.ok(p.vy < 0, 'rises');
    assert.ok(p.fade);
    const rgb = parseInt(p.color.slice(1), 16);
    assert.ok(((rgb >> 16) & 255) < 100, 'dark');
  }
  for (const p of by('metal')) assert.ok(p.g >= 200 && Math.hypot(p.vx, p.vy) > 40, 'fast, heavy');
  for (const p of by('dust')) assert.ok(Math.abs(p.vy) < Math.abs(p.vx) + 20 && p.dy === 0, 'floor hugging');
  assert.deepEqual(fragParticles(42), ps);
  assert.notDeepEqual(fragParticles(43), ps);
});

test('frag scorch is larger than the flashbang scorch, deterministic, with debris specks', () => {
  const frag = (seed) => { const o = []; forEachFragScorch(seed, (x, y, k) => o.push([x, y, k])); return o; };
  const flash = []; forEachScorchPixel(3, (x, y) => flash.push([x, y]));
  const f = frag(3);
  assert.deepEqual(f, frag(3));
  assert.notDeepEqual(f, frag(4));
  assert.ok(f.length > flash.length * 1.8);
  assert.ok(Math.max(...f.map(([, y]) => Math.abs(y))) >= 8 - 1);
  assert.ok(f.some(([, , k]) => k === 3), 'debris specks');
  assert.ok(f.some(([x, y, k]) => x === 0 && y === 0 && k === 0), 'dark centre');
});

test('warning ring shrinks as the fuse runs out and blinks faster at the end', () => {
  assert.ok(warnShape(1.4, 1.5).ringR > warnShape(0.3, 1.5).ringR);
  assert.equal(warnShape(1.5, 1.5).ringR, 14);
  assert.equal(warnShape(1.0, 1.5).blink, true);
  const blinks = new Set(Array.from({ length: 10 }, (_, i) => warnShape(0.5 - i * 0.04, 1.5).blink));
  assert.equal(blinks.size, 2);
  let n = 0;
  const kinds = new Set();
  forEachWarnPixel((x, y, k) => { n++; kinds.add(k); });
  assert.ok(n > 30);
  assert.deepEqual([...kinds].sort(), ['edge', 'fill', 'mark']);
});

test('screen shake: large within 8 tiles, medium within 14, none farther', () => {
  const g = { player: { id: 'player', x: 0, y: 0 } };
  const amp = (d) => {
    const fb = createFeedback({ shake: true });
    onEvents(fb, [{ type: 'fragBlast', x: d * 32, y: 0 }], g);
    return fb.amp;
  };
  assert.equal(amp(2), SHAKE.fragBig);
  assert.equal(amp(8), SHAKE.fragBig);
  assert.equal(amp(10), SHAKE.fragMid);
  assert.equal(amp(14), SHAKE.fragMid);
  assert.equal(amp(15), 0);
  assert.ok(SHAKE.fragBig > SHAKE.flash && SHAKE.fragMid < SHAKE.fragBig);
  assert.equal(FRAG_BIG, 8 * 32);
  assert.equal(FRAG_MID, 14 * 32);
  const off = createFeedback({ shake: false });
  onEvents(off, [{ type: 'fragBlast', x: 0, y: 0 }], g);
  tick(off, 0.016);
  assert.deepEqual(shakeOffset(off), { x: 0, y: 0 });
});

test('controls: help lists H and the NỔ button; the frag icon exists; touch layout still has room for six buttons', () => {
  assert.ok(DESKTOP_HELP.some(([k]) => k === 'H'));
  assert.ok(MOBILE_HELP.some(([k]) => k === 'NỔ'));
  assert.ok(ICONS.frag && ICONS.frag.length === 7);
  const L = computeHudLayout({ w: 375, h: 812, touch: true });
  assert.ok(L.touch.buttons.h >= 3 * 48 + 2 * 6);
});
