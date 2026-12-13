import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARC_TTL, FEED_MAX, FEED_TTL, FLASH_NEAR, HIT_TTL, KILL_TTL, SHAKE, SHAKE_KEY,
  arcAngle, arcExclusions, createFeedback, damageArcs, feedLineFor, feedText, isShakeEnabled, killFeedLines, markerOf,
  onEvents, readShakeSetting, resetFeedback, setShakeEnabled, shakeOffset, tick, vignetteAlpha, vignetteIntensity,
} from '../../src/ui/feedback.js';
import { arcPixels, arcRing, markerPixels } from '../../src/ui/feedback-draw.js';
import { computeHudLayout, rectsOverlap } from '../../src/ui/hud-layout.js';
import { hasGlyph } from '../../src/ui/pixel/font.js';

const game = () => ({
  roster: [{ id: 'mate0', name: 'ALPHA-2' }, { id: 'mate1', name: 'ALPHA-3' }],
  player: { id: 'player', x: 100, y: 100 },
  actors: [],
});
const mem = (init = {}) => {
  const data = { ...init };
  return { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, data };
};
const fresh = () => createFeedback({ shake: true });

test('player hit on an enemy gives a hit marker (150 ms), a kill gives a longer kill marker (300 ms)', () => {
  const fb = fresh();
  onEvents(fb, [{ type: 'hit', shooter: 'player', target: 'e0-0', hostage: false }], game());
  assert.equal(markerOf(fb).kind, 'hit');
  tick(fb, HIT_TTL - 0.01);
  assert.ok(markerOf(fb));
  tick(fb, 0.02);
  assert.equal(markerOf(fb), null);

  onEvents(fb, [{ type: 'hit', shooter: 'player', target: 'e0-0' }, { type: 'kill', by: 'player', target: 'e0-0' }], game());
  assert.equal(markerOf(fb).kind, 'kill', 'kill overrides the hit of the same step');
  onEvents(fb, [{ type: 'hit', shooter: 'player', target: 'e0-1' }], game());
  assert.equal(markerOf(fb).kind, 'kill', 'a later hit does not downgrade a running kill marker');
  tick(fb, KILL_TTL - 0.01);
  assert.ok(markerOf(fb));
  tick(fb, 0.02);
  assert.equal(markerOf(fb), null);
});

test('markers ignore mates, enemies and hostages', () => {
  const fb = fresh();
  onEvents(fb, [
    { type: 'hit', shooter: 'mate0', target: 'e0-0', sx: 0, sy: 0 },
    { type: 'kill', by: 'mate1', target: 'e0-1' },
    { type: 'hit', shooter: 'player', target: 'h0-0', hostage: true },
    { type: 'kill', by: 'player', target: 'h0-0', hostage: true },
  ], game());
  assert.equal(markerOf(fb), null);
  assert.ok(markerPixels('kill')[0].s > markerPixels('hit')[0].s, 'kill marker is bigger');
  assert.equal(markerPixels('hit').length, 12, '4 diagonal ticks of 3 pixels');
});

test('damage arc points from the player to the shooter (4 cardinal cases)', () => {
  const p = { x: 100, y: 100 };
  const angle = (sx, sy) => arcAngle(p, { x: sx, y: sy });
  assert.ok(Math.abs(angle(200, 100) - 0) < 1e-9, 'right');
  assert.ok(Math.abs(angle(100, 200) - Math.PI / 2) < 1e-9, 'down');
  assert.ok(Math.abs(Math.abs(angle(0, 100)) - Math.PI) < 1e-9, 'left');
  assert.ok(Math.abs(angle(100, 0) + Math.PI / 2) < 1e-9, 'up');
  const fb = fresh();
  onEvents(fb, [{ type: 'hit', shooter: 'e0-0', target: 'player', sx: 100, sy: 0 }], game());
  const [a] = damageArcs(fb, p);
  assert.equal(a.id, 'e0-0');
  assert.ok(Math.abs(a.angle + Math.PI / 2) < 1e-9);
  assert.equal(a.alpha, 1);
});

test('arcs: several shooters, same shooter refreshes, fade out after 1 s', () => {
  const fb = fresh();
  const g = game();
  onEvents(fb, [{ type: 'hit', shooter: 'e0-0', target: 'player', sx: 300, sy: 100 }, { type: 'hit', shooter: 'e0-1', target: 'player', sx: 100, sy: 300 }], g);
  assert.equal(fb.arcs.length, 2);
  tick(fb, 0.6);
  assert.ok(Math.abs(damageArcs(fb, g.player)[0].alpha - 0.4) < 1e-9);
  onEvents(fb, [{ type: 'hit', shooter: 'e0-0', target: 'player', sx: 300, sy: 200 }], g);
  assert.equal(fb.arcs.length, 2, 'no duplicate for the same shooter');
  const a0 = damageArcs(fb, g.player).find((a) => a.id === 'e0-0');
  assert.equal(a0.alpha, 1);
  assert.ok(Math.abs(a0.angle - Math.atan2(100, 200)) < 1e-9, 'position updated');
  tick(fb, 0.5);
  assert.deepEqual(damageArcs(fb, g.player).map((a) => a.id), ['e0-0'], 'the other shooter faded out');
  tick(fb, ARC_TTL);
  assert.equal(fb.arcs.length, 0);
});

test('arc follows a living shooter and a hit without shooter position adds no arc', () => {
  const fb = fresh();
  const g = game();
  g.actors = [{ id: 'e0-0', alive: true, x: 500, y: 100 }];
  onEvents(fb, [{ type: 'hit', shooter: 'e0-0', target: 'player', sx: 300, sy: 100 }, { type: 'hit', target: 'player' }], g);
  assert.equal(fb.arcs.length, 1);
  tick(fb, 0.1, g);
  assert.equal(fb.arcs[0].x, 500);
});

test('arc pixels stay inside the safe rect and out of excluded rects', () => {
  for (const [w, h, touch] of [[1280, 800, false], [375, 812, true], [812, 375, true]]) {
    const L = computeHudLayout({ w, h, touch });
    const safe = { x0: L.safeRect.x0 * L.u, y0: L.safeRect.y0 * L.u, x1: L.safeRect.x1 * L.u, y1: L.safeRect.y1 * L.u };
    const ring = arcRing(safe, L.u);
    const exclude = arcExclusions(L);
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2 - Math.PI;
      const px = arcPixels(angle, ring, L.u, exclude);
      for (const q of px) {
        assert.ok(q.x >= safe.x0 && q.y >= safe.y0 && q.x + q.s <= safe.x1 && q.y + q.s <= safe.y1, `${w}x${h} angle ${angle}: ${JSON.stringify(q)} outside safe`);
        for (const e of exclude) assert.ok(!rectsOverlap({ x: q.x, y: q.y, w: q.s, h: q.s }, e), `${w}x${h}: arc pixel over excluded rect`);
      }
      if (!touch) assert.ok(px.length > 20, 'desktop arc has pixels');
    }
  }
});

test('shake: small on own shots, medium on hits taken, large on a near flashbang; decays to 0', () => {
  const g = game();
  let fb = fresh();
  onEvents(fb, [{ type: 'shot', shooter: 'player' }], g);
  assert.equal(fb.amp, SHAKE.shot);
  onEvents(fb, [{ type: 'shot', shooter: 'e0-0' }], g);
  assert.equal(fb.amp, SHAKE.shot, 'enemy shots do not shake');
  onEvents(fb, [{ type: 'hit', shooter: 'e0-0', target: 'player', sx: 0, sy: 0 }], g);
  assert.equal(fb.amp, SHAKE.hit);
  fb = fresh();
  onEvents(fb, [{ type: 'flashBang', x: 100 + FLASH_NEAR + 10, y: 100 }], g);
  assert.equal(fb.amp, 0, 'far flashbang: no shake');
  onEvents(fb, [{ type: 'flashBang', x: 100 + FLASH_NEAR - 10, y: 100 }], g);
  assert.equal(fb.amp, SHAKE.flash);
  for (let i = 0; i < 6; i++) {
    const o = shakeOffset(fb);
    assert.ok(Number.isInteger(o.x) && Number.isInteger(o.y));
    assert.ok(Math.abs(o.x) <= SHAKE.flash && Math.abs(o.y) <= SHAKE.flash);
  }
  let prev = fb.amp;
  for (let i = 0; i < 60; i++) { tick(fb, 1 / 60); assert.ok(fb.amp <= prev); prev = fb.amp; }
  assert.equal(fb.amp, 0);
  assert.deepEqual(shakeOffset(fb), { x: 0, y: 0 });
});

test('shake flag: disabled means no amplitude and zero offset; setting persists in storage', () => {
  const g = game();
  const fb = createFeedback({ shake: false });
  onEvents(fb, [{ type: 'shot', shooter: 'player' }, { type: 'hit', shooter: 'e0-0', target: 'player', sx: 0, sy: 0 }, { type: 'flashBang', x: 100, y: 100 }], g);
  assert.equal(fb.amp, 0);
  assert.deepEqual(shakeOffset(fb), { x: 0, y: 0 });
  const st = mem();
  assert.equal(readShakeSetting(st), true, 'default on');
  setShakeEnabled(fb, true, st);
  assert.equal(isShakeEnabled(fb), true);
  onEvents(fb, [{ type: 'shot', shooter: 'player' }], g);
  assert.equal(fb.amp, SHAKE.shot);
  setShakeEnabled(fb, false, st);
  assert.equal(fb.amp, 0, 'turning it off stops a running shake');
  assert.equal(st.data[SHAKE_KEY], '0');
  assert.equal(readShakeSetting(st), false);
  assert.equal(readShakeSetting(mem({ [SHAKE_KEY]: '1' })), true);
  assert.equal(readShakeSetting({ getItem() { throw new Error('denied'); } }), true);
});

test('kill feed: text format, team/enemy tones, max 4 lines, 4 s expiry with fade', () => {
  const g = game();
  assert.equal(feedText(feedLineFor({ by: 'player', target: 'e0-0' }, g)), 'ALPHA-1 ✕ KHỦNG BỐ');
  assert.equal(feedText(feedLineFor({ by: 'mate0', target: 'e0-0' }, g)), 'ALPHA-2 ✕ KHỦNG BỐ');
  assert.equal(feedText(feedLineFor({ by: 'e0-0', target: 'mate1' }, g)), 'KHỦNG BỐ ✕ ALPHA-3');
  assert.equal(feedText(feedLineFor({ by: 'e0-0', target: 'player' }, g)), 'KHỦNG BỐ ✕ ALPHA-1');
  assert.equal(feedText(feedLineFor({ by: 'e0-0', target: 'h0-0', hostage: true }, g)), 'CON TIN BỊ HẠ');
  const tones = feedLineFor({ by: 'mate0', target: 'e0-0' }, g).parts.map((p) => p.tone);
  assert.deepEqual(tones, ['team', 'text', 'danger']);
  assert.ok(hasGlyph('✕'), 'font has the ✕ glyph');

  const fb = fresh();
  for (let i = 0; i < 6; i++) onEvents(fb, [{ type: 'kill', by: i % 2 ? 'mate0' : 'player', target: `e0-${i}` }], g);
  assert.equal(fb.feed.length, FEED_MAX);
  assert.equal(killFeedLines(fb).length, 4);
  tick(fb, FEED_TTL - 0.5);
  const lines = killFeedLines(fb);
  assert.equal(lines.length, 4);
  assert.ok(lines.every((l) => l.alpha > 0.45 && l.alpha < 0.55), 'fading in the last second');
  tick(fb, 0.6);
  assert.equal(killFeedLines(fb).length, 0);
});

test('feed lines expire independently', () => {
  const fb = fresh();
  const g = game();
  onEvents(fb, [{ type: 'kill', by: 'player', target: 'e0-0' }], g);
  tick(fb, 2);
  onEvents(fb, [{ type: 'kill', by: 'mate0', target: 'e0-1' }], g);
  tick(fb, 2.1);
  assert.deepEqual(killFeedLines(fb).map((l) => l.text), ['ALPHA-2 ✕ KHỦNG BỐ']);
  resetFeedback(fb);
  assert.equal(killFeedLines(fb).length, 0);
});

test('vignette: 0 at >= 30 HP and when dead, grows to ~1 near 0 HP, pulses about 1 Hz', () => {
  assert.equal(vignetteIntensity(100), 0);
  assert.equal(vignetteIntensity(30), 0);
  assert.equal(vignetteIntensity(0), 0, 'dead: the death screen handles it');
  assert.equal(vignetteIntensity(-5), 0);
  assert.ok(vignetteIntensity(29) > 0 && vignetteIntensity(29) < 0.1);
  assert.ok(vignetteIntensity(1) > 0.95);
  assert.ok(vignetteIntensity(10) > vignetteIntensity(20) && vignetteIntensity(20) > vignetteIntensity(29));
  const a = vignetteAlpha(10, 0);
  const b = vignetteAlpha(10, 0.25);
  const c = vignetteAlpha(10, 1);
  assert.ok(Math.abs(a - c) < 1e-9, 'period of 1 s');
  assert.ok(b > a, 'peak a quarter period in');
  assert.equal(vignetteAlpha(50, 0.25), 0);
});

test('kill feed rect does not overlap other plates, messages or touch buttons', () => {
  for (const [w, h, touch] of [[1280, 800, false], [375, 812, true], [812, 375, true]]) {
    for (const safe of [{}, { t: 24, b: 34 }]) {
      const L = computeHudLayout({ w, h, touch, safe });
      const f = L.killFeed;
      assert.ok(f.w > 80 && f.h > 0, `${w}x${h}: feed has room (${f.w})`);
      assert.ok(f.x >= L.inner.x0 && f.x + f.w <= L.inner.x1 && f.y + f.h <= L.bandTop, `${w}x${h}: inside the viewport above the band`);
      const others = { objective: L.objective, player: L.player, minimap: L.minimap, team: L.team, messages: L.messages };
      if (!L.floorsHorizontal) others.floors = L.floors;
      if (L.touch) Object.assign(others, { pause: L.touch.pause, buttons: L.touch.buttons });
      for (const [k, r] of Object.entries(others)) assert.ok(!rectsOverlap(f, r), `${w}x${h}: kill feed overlaps ${k}`);
    }
  }
});
