import test from 'node:test';
import assert from 'node:assert/strict';
import {
  accuracy, aimFromStick, formatTime, moveFromStick, statRows, stickVector,
} from '../../src/ui/ui-math.js';

test('formatTime mm:ss', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(65.9), '01:05');
  assert.equal(formatTime(3725), '62:05');
  assert.equal(formatTime(-3), '00:00');
});

test('accuracy', () => {
  assert.equal(accuracy({ shots: 0, hits: 0 }), 0);
  assert.equal(accuracy({ shots: 3, hits: 1 }), 33);
  assert.equal(accuracy({ shots: 4, hits: 9 }), 100);
});

test('stickVector dead zone, clamp, direction', () => {
  assert.equal(stickVector(0, 0).mag, 0);
  assert.equal(stickVector(3, 3).mag, 0);
  const v = stickVector(200, 0);
  assert.equal(v.mag, 1);
  assert.equal(v.x, 1);
  const d = stickVector(30, 40, 100);
  assert.ok(Math.abs(d.mag - 0.5) < 1e-9);
  assert.ok(Math.abs(d.x - 0.6) < 1e-9 && Math.abs(d.y - 0.8) < 1e-9);
});

test('moveFromStick walks under 0.5, runs above', () => {
  assert.deepEqual(moveFromStick({ x: 0, y: 0, mag: 0 }), { moveX: 0, moveY: 0, walk: false });
  assert.equal(moveFromStick({ x: 1, y: 0, mag: 0.4 }).walk, true);
  assert.equal(moveFromStick({ x: 1, y: 0, mag: 0.8 }).walk, false);
});

test('aimFromStick fires above 0.6 and keeps last direction', () => {
  const p = { x: 100, y: 100 };
  const a = aimFromStick({ x: 0, y: -1, mag: 0.9 }, p);
  assert.equal(a.fire, true);
  assert.equal(a.aimX, 100);
  assert.equal(a.aimY, -100);
  const b = aimFromStick({ x: 0, y: -1, mag: 0.5 }, p);
  assert.equal(b.fire, false);
  const c = aimFromStick({ x: 0, y: 0, mag: 0 }, p, a.dir);
  assert.equal(c.fire, false);
  assert.equal(c.aimY, -100);
  assert.equal(aimFromStick({ x: 0, y: 0, mag: 0 }, p).aimX, 300);
});

test('statRows adds mates for victory', () => {
  const game = {
    floorIndex: 2, floorsTotal: 5, roster: [{ dead: false }, { dead: true }],
    stats: { kills: 7, shots: 10, hits: 5, hostagesRescued: 2, hostagesLost: 1, timeSec: 125 },
  };
  const rows = statRows(game, false);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[0], ['THỜI GIAN', '02:05']);
  assert.deepEqual(rows[3], ['ĐỘ CHÍNH XÁC', '50%']);
  const v = statRows(game, true);
  assert.deepEqual(v[5], ['ĐỒNG ĐỘI', '1/2 SỐNG']);
});

test('tracerEndLift: gun height on actors, impact height on walls', async () => {
  const { tracerEndLift, WALL_IMPACT_LIFT } = await import('../../src/ui/ui-math.js');
  assert.equal(tracerEndLift({ wall: false }, -13), -13);
  assert.equal(tracerEndLift({ wall: true }, -13), WALL_IMPACT_LIFT);
});

test('edgeIndicator: null on screen, clamped inside the view otherwise, reserve box pushes left', async () => {
  const { edgeIndicator } = await import('../../src/ui/ui-math.js');
  assert.equal(edgeIndicator(50, 40, 100, 80), null);
  const r = edgeIndicator(300, 40, 100, 80, 8);
  assert.ok(Math.abs(r.x - 92) < 1e-9 && Math.abs(r.y - 40) < 1e-9 && Math.abs(r.angle) < 1e-9);
  const u = edgeIndicator(50, -200, 100, 80, 8);
  assert.ok(Math.abs(u.y - 8) < 1e-9 && Math.abs(u.x - 50) < 1e-9);
  const d = edgeIndicator(-500, 500, 100, 80, 8);
  assert.ok(d.x >= 8 && d.x <= 92 && d.y >= 8 && d.y <= 72);
  const k = edgeIndicator(300, 40, 100, 80, 8, { x0: 60, y1: 50 });
  assert.equal(k.x, 92);
  assert.equal(k.y, 50);
  const top = edgeIndicator(95, -500, 100, 80, 8, { x0: 40, y1: 50 });
  assert.equal(top.x, 40);
  const k2 = edgeIndicator(300, 500, 100, 80, 8, { x0: 60, y1: 50 });
  assert.ok(k2.x > 60);
});

test('edgeIndicator with a safe rect keeps arrows between the HUD plates', async () => {
  const { edgeIndicator } = await import('../../src/ui/ui-math.js');
  const safe = { x0: 10, y0: 30, x1: 90, y1: 60 };
  const down = edgeIndicator(50, 500, 100, 80, 4, null, safe);
  assert.ok(Math.abs(down.y - 56) < 1e-9 && Math.abs(down.x - 50) < 1e-9);
  const up = edgeIndicator(50, -500, 100, 80, 4, null, safe);
  assert.ok(Math.abs(up.y - 34) < 1e-9);
  for (const [px, py] of [[300, 300], [-300, -300], [300, -50], [-50, 300]]) {
    const r = edgeIndicator(px, py, 100, 80, 4, null, safe);
    assert.ok(r.x >= 14 && r.x <= 86 && r.y >= 34 && r.y <= 56, `${px},${py} -> ${r.x},${r.y}`);
  }
  assert.equal(edgeIndicator(50, 40, 100, 80, 4, null, safe), null);
});
