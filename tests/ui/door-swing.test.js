import test from 'node:test';
import assert from 'node:assert/strict';
import { SWING_FRAMES, SWING_SEC, clearSwings, createDoorSwings, findSwing, startSwing, swingFrame, tickSwings } from '../../src/ui/door-swing.js';
import { buildLeafGrid, buildSwingLeafGrid } from '../../src/ui/pixel/props/walls.js';
import { OUTLINE } from '../../src/ui/pixel/palette.js';

const FRAME = SWING_SEC / SWING_FRAMES;

test('opening swing: 3 frames closed -> open over ~150 ms, then removed', () => {
  const s = createDoorSwings();
  const sw = startSwing(s, 4, 7, true);
  assert.equal(SWING_FRAMES, 3);
  assert.ok(Math.abs(SWING_SEC - 0.15) < 1e-9);
  const seen = [];
  for (let i = 0; i < 3; i++) {
    seen.push(swingFrame(sw));
    tickSwings(s, FRAME);
  }
  assert.deepEqual(seen, [0, 1, 2]);
  assert.equal(s.list.length, 0, 'cleaned up once the swing time is over');
  assert.equal(findSwing(s, 4, 7), null);
});

test('closing swing plays the frames in reverse', () => {
  const s = createDoorSwings();
  const sw = startSwing(s, 1, 1, false);
  const seen = [];
  for (let i = 0; i < 3; i++) {
    seen.push(swingFrame(sw));
    tickSwings(s, FRAME);
  }
  assert.deepEqual(seen, [2, 1, 0]);
});

test('a second event on the same door restarts it in the new direction (no duplicate)', () => {
  const s = createDoorSwings();
  startSwing(s, 3, 3, true);
  tickSwings(s, 0.1);
  const again = startSwing(s, 3, 3, false);
  assert.equal(s.list.length, 1);
  assert.equal(again.t, 0);
  assert.equal(again.open, false);
  startSwing(s, 5, 5, true);
  assert.equal(s.list.length, 2);
  tickSwings(s, SWING_SEC + 0.01);
  assert.equal(s.list.length, 0);
});

test('large dt and clear leave no swings behind; frame index never leaves 0..2', () => {
  const s = createDoorSwings();
  const sw = startSwing(s, 0, 0, true);
  sw.t = 5;
  assert.equal(swingFrame(sw), 2);
  tickSwings(s, 1);
  assert.equal(s.list.length, 0);
  startSwing(s, 1, 2, true);
  clearSwings(s);
  assert.equal(s.list.length, 0);
});

test('swing leaf grids: every run (horizontal / vertical, wood / glass), 3 distinct outlined frames', () => {
  for (const vertical of [true, false]) {
    for (const glass of [true, false]) {
      const frames = [0, 1, 2].map((k) => buildSwingLeafGrid(vertical, glass, k));
      assert.equal(new Set(frames.map((g) => g.px.join(','))).size, 3, 'frames differ');
      for (const g of frames) {
        assert.equal(g.w, 16);
        assert.equal(g.h, 16);
        const n = g.px.filter(Boolean).length;
        assert.ok(n > 20, 'not empty');
        assert.ok(g.px.includes(OUTLINE), 'outlined');
      }
      // the last step is close to the resting open leaf (most of its pixels overlap)
      const open = buildLeafGrid(vertical, glass);
      const last = frames[2];
      let both = 0;
      let openN = 0;
      for (let i = 0; i < 256; i++) { if (open.px[i]) openN++; if (open.px[i] && last.px[i]) both++; }
      assert.ok(both / openN > 0.4, `last swing step resembles the open leaf (${(both / openN).toFixed(2)})`);
    }
  }
});
