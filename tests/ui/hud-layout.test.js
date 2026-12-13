import test from 'node:test';
import assert from 'node:assert/strict';
import { computeHudLayout, rectsOverlap, rendererBounds } from '../../src/ui/hud-layout.js';
import { GRID } from '../../src/ui/theme.js';

const SIZES = [
  { name: '1280x800', w: 1280, h: 800, touch: false },
  { name: '375x812', w: 375, h: 812, touch: true },
  { name: '812x375', w: 812, h: 375, touch: true },
];
const SAFES = [{}, { t: 24, r: 0, b: 34, l: 0 }, { t: 0, r: 44, b: 21, l: 44 }];

function inside(r, L, safe) {
  const s = (v) => Math.ceil((v ?? 0) / L.u);
  return r.x >= s(safe.l) && r.y >= s(safe.t) && r.x + r.w <= L.vw - s(safe.r) && r.y + r.h <= L.vh - s(safe.b);
}

for (const size of SIZES) {
  for (const safe of SAFES) {
    if (size.h > size.w && (safe.l || safe.r)) continue; // portrait phones have notch insets top/bottom only
    test(`layout ${size.name} safe ${JSON.stringify(safe)}: plates inside the viewport minus safe areas, no overlaps`, () => {
      const L = computeHudLayout({ w: size.w, h: size.h, touch: size.touch, safe });
      const named = { objective: L.objective, player: L.player, minimap: L.minimap, team: L.team };
      if (!L.floorsHorizontal) named.floors = L.floors;
      for (const [k, r] of Object.entries(named)) {
        assert.ok(inside(r, L, safe), `${k} outside: ${JSON.stringify(r)}`);
        assert.ok(r.w > 0 && r.h > 0, k);
      }
      assert.ok(inside(L.messages, L, safe), 'messages');
      assert.ok(L.messages.w >= 100, `messages too narrow: ${L.messages.w}`);
      const keys = Object.keys(named);
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          assert.ok(!rectsOverlap(named[keys[i]], named[keys[j]]), `${keys[i]} overlaps ${keys[j]}`);
        }
      }
      assert.ok(!rectsOverlap(L.messages, L.objective), 'messages vs objective');
      // floors (inside the minimap plate in portrait) and map stay inside their plate
      assert.ok(L.map.x >= L.minimap.x && L.map.x + L.map.w <= L.minimap.x + L.minimap.w);
      assert.ok(L.map.y >= L.minimap.y && L.map.y + L.map.h <= L.minimap.y + L.minimap.h);
      if (L.floorsHorizontal) {
        assert.ok(L.floors.y + L.floors.h <= L.minimap.y + L.minimap.h);
        assert.ok(!rectsOverlap(L.floors, L.map));
      }
      if (L.touch) {
        const { pause, buttons } = L.touch;
        assert.ok(inside(pause, L, safe) && inside(buttons, L, safe), 'touch controls inside');
        assert.ok(!rectsOverlap(L.messages, pause), 'messages vs pause');
        assert.ok(!rectsOverlap(pause, L.objective) && !rectsOverlap(buttons, L.objective), 'touch vs objective');
        for (const r of Object.values(named)) assert.ok(!rectsOverlap(buttons, r), 'buttons vs plates');
        assert.ok(buttons.y + buttons.h <= L.bandTop, 'buttons above the bottom band');
      }
      // the playfield safe rect is clear of the plates
      const sr = { x: L.safeRect.x0, y: L.safeRect.y0, w: L.safeRect.x1 - L.safeRect.x0, h: L.safeRect.y1 - L.safeRect.y0 };
      assert.ok(sr.w > 40 && sr.h > 40, 'safe rect has room');
      for (const [k, r] of Object.entries(named)) assert.ok(!rectsOverlap(sr, r), `safe rect overlaps ${k}`);
    });
  }
}

test('plates sit on the 4 px grid', () => {
  for (const size of SIZES) {
    const L = computeHudLayout({ w: size.w, h: size.h, touch: size.touch });
    for (const r of [L.objective, L.player, L.minimap, L.team]) {
      assert.equal(r.w % GRID, 0);
      assert.equal(r.h % GRID, 0);
    }
    assert.equal(L.minimap.x % GRID, 0);
  }
});

test('unit, minimap scale and bottom band per viewport', () => {
  const d = computeHudLayout({ w: 1280, h: 800 });
  assert.equal(d.u, 2);
  assert.equal(d.tile, 2);
  assert.equal(d.map.w, 96); // 96 HUD px = 192 CSS px
  assert.equal(d.touch, null);
  const p = computeHudLayout({ w: 375, h: 812, touch: true });
  assert.equal(p.u, 1);
  assert.equal(p.tile, 3);
  assert.equal(p.map.w, 144);
  assert.equal(p.floorsHorizontal, true);
  const l = computeHudLayout({ w: 812, h: 375, touch: true });
  assert.equal(l.u, 1);
  assert.equal(l.map.w, 96);
  assert.equal(l.floorsHorizontal, false);
  assert.equal(p.bandCss, (p.vh - p.bandTop) * p.u);
});

test('rendererBounds converts to CSS px and reserves the touch buttons', () => {
  const L = computeHudLayout({ w: 375, h: 812, touch: true });
  const b = rendererBounds(L);
  assert.equal(b.safe.x1, L.safeRect.x1 * L.u);
  assert.equal(b.reserve.x0, L.touch.buttons.x * L.u);
  assert.equal(rendererBounds(computeHudLayout({ w: 1280, h: 800 })).reserve, null);
});
