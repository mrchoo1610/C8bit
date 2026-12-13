import test from 'node:test';
import assert from 'node:assert/strict';
import { CAMO_VARIANTS, OUTLINE, PALETTES, colorSet, getPalette, variantOf } from '../../src/ui/pixel/palette.js';
import { DIR, dirMirror } from '../../src/ui/pixel/direction.js';
import { flipGrid } from '../../src/ui/pixel/chars/sprite-grid.js';

// Minimal canvas stub so the cached getters can run under node.
let created = 0;
globalThis.document = {
  createElement() {
    created++;
    const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
    return { width: 0, height: 0, getContext: () => ctx };
  },
};
const S = await import('../../src/ui/pixel/sprites.js');

const NAMES = Object.keys(PALETTES);
const BASE = [DIR.S, DIR.SE, DIR.E, DIR.NE, DIR.N];
const at = (g, x, y) => (x < 0 || y < 0 || x >= g.w || y >= g.h ? null : g.px[y * g.w + x]);

/** Every opaque pixel with a transparent (or off-grid) 4-neighbour must be the outline colour. */
function edgePixelsAreOutline(g) {
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (!at(g, x, y)) continue;
      const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !at(g, x + dx, y + dy));
      if (open && at(g, x, y) !== OUTLINE) return false;
    }
  }
  return true;
}

const opaque = (g) => g.px.filter(Boolean).length;
const rowSpan = (g, y) => { let a = -1; let b = -1; for (let x = 0; x < g.w; x++) if (at(g, x, y)) { if (a < 0) a = x; b = x; } return a < 0 ? 0 : b - a + 1; };

test('sheet grids: 8 directions, frame counts and dimensions per palette', () => {
  for (const name of NAMES) {
    const grids = S.buildSheetGrids(getPalette(name, 0));
    assert.equal(grids.length, 8);
    for (const set of grids) {
      assert.equal(set.idle.length, 2);
      assert.equal(set.walk.length, name === 'hostage' ? 2 : 4);
      for (const g of [...set.idle, ...set.walk]) {
        assert.equal(g.w, S.FRAME_W);
        assert.equal(g.h, S.FRAME_H);
        assert.ok(opaque(g) > 150, `${name}: frame is not empty`);
      }
    }
  }
});

test('every frame has the 1 px dark outline on its whole silhouette', () => {
  for (const name of NAMES) {
    for (const variant of [0, 1]) {
      const grids = S.buildSheetGrids(getPalette(name, variant));
      for (const set of grids) for (const g of [...set.idle, ...set.walk]) assert.ok(edgePixelsAreOutline(g), `${name}#${variant}`);
    }
  }
});

test('frames only use palette tones (base + 2 shading steps + outline/line/specular)', () => {
  for (const name of NAMES) {
    for (let v = 0; v < CAMO_VARIANTS; v++) {
      const pal = getPalette(name, v);
      const allowed = colorSet(pal);
      for (const set of S.buildSheetGrids(pal)) for (const g of [...set.idle, ...set.walk]) for (const c of g.px) if (c) assert.ok(allowed.has(c), `${name}#${v}: ${c}`);
    }
  }
});

test('SWAT camo: 3-4 tones in irregular blotches, not a checkerboard', () => {
  const pal = getPalette('swat', 0);
  const g = S.buildPortrait('swat', 0);
  const toneOf = new Map();
  pal.camo.forEach((c, i) => toneOf.set(c, i));
  const used = new Set();
  let pairs = 0;
  let same = 0;
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w - 1; x++) {
      const a = toneOf.get(g.px[y * g.w + x]);
      const b = toneOf.get(g.px[y * g.w + x + 1]);
      if (a !== undefined) used.add(a);
      if (a !== undefined && b !== undefined) { pairs++; if (a === b) same++; }
    }
  }
  assert.ok(used.size >= 3, `tones used: ${used.size}`);
  assert.ok(pairs > 100 && same / pairs > 0.6, `neighbour agreement ${(same / pairs).toFixed(2)}`);
});

test('variants are deterministic per seed and differ between variants', () => {
  const key = (g) => g.px.join(',');
  const a = S.buildSheetGrids(getPalette('swat', 2))[2].idle[0];
  const b = S.buildSheetGrids(getPalette('swat', 2))[2].idle[0];
  assert.equal(key(a), key(b));
  const seen = new Set();
  for (let v = 0; v < CAMO_VARIANTS; v++) seen.add(key(S.buildSheetGrids(getPalette('swat', v))[2].idle[0]));
  assert.equal(seen.size, CAMO_VARIANTS);
  for (const name of ['terror', 'hostage']) {
    const keys = new Set();
    for (let v = 0; v < CAMO_VARIANTS; v++) keys.add(key(S.buildSheetGrids(getPalette(name, v))[2].idle[0]));
    assert.equal(keys.size, CAMO_VARIANTS, name);
  }
  assert.deepEqual(getPalette('swat', 5), getPalette('swat', 1)); // variants wrap
});

test('variantOf is stable and capped', () => {
  for (const id of ['player', 'mate-1', 'e12', 7, 'h0-1']) {
    const v = variantOf(id);
    assert.equal(v, variantOf(id));
    assert.ok(Number.isInteger(v) && v >= 0 && v < CAMO_VARIANTS);
  }
  const used = new Set(Array.from({ length: 60 }, (_, i) => variantOf(`e${i}`)));
  assert.equal(used.size, CAMO_VARIANTS);
});

test('mirrored directions are exact flips of the drawn ones', () => {
  const grids = S.buildSheetGrids(getPalette('swat', 0));
  for (const dir of [DIR.SW, DIR.W, DIR.NW]) {
    const { base } = dirMirror(dir);
    assert.deepEqual(grids[dir].idle[0].px, flipGrid(grids[base].idle[0]).px);
  }
});

test('feet sit on the anchor row; head stays inside the frame', () => {
  for (const name of NAMES) {
    for (const dir of BASE) {
      const g = S.buildSheetGrids(getPalette(name, 0))[dir].idle[0];
      let bottom = -1;
      let top = g.h;
      for (let y = 0; y < g.h; y++) if (rowSpan(g, y)) { bottom = y; top = Math.min(top, y); }
      assert.equal(bottom, S.ANCHOR_Y - 1, `${name} dir ${dir}`);
      assert.ok(S.ANCHOR_Y - top <= S.SPRITE_HEIGHT + 2 && top >= 0, `${name} dir ${dir} height`);
    }
  }
});

test('SWAT vs terrorist read differently: wide helmet vs narrow cloth head', () => {
  const swat = S.buildSheetGrids(getPalette('swat', 0))[DIR.S].idle[0];
  const terror = S.buildSheetGrids(getPalette('terror', 0))[DIR.S].idle[0];
  const head = (g) => Math.max(...[...Array(8).keys()].map((i) => rowSpan(g, 3 + i)));
  assert.ok(head(swat) >= head(terror) + 4, `${head(swat)} vs ${head(terror)}`);
  // olive vs grey-black: average luminance of the torso rows differs in hue family (green channel dominance)
  const avg = (g) => { let r = 0; let gr = 0; let n = 0; for (const c of g.px) if (c) { r += parseInt(c.slice(1, 3), 16); gr += parseInt(c.slice(3, 5), 16); n++; } return gr / n - r / n; };
  assert.ok(avg(swat) > avg(terror) - 1);
});

test('idle breathes (2 different frames) and walk frames differ', () => {
  for (const name of ['swat', 'terror']) {
    const set = S.buildSheetGrids(getPalette(name, 0))[DIR.S];
    assert.notDeepEqual(set.idle[0].px, set.idle[1].px);
    const keys = new Set(set.walk.map((g) => g.px.join(',')));
    assert.ok(keys.size >= 3, `${name} walk has distinct frames`);
  }
});

test('muzzle offsets mirror with the direction and are set for every direction', () => {
  for (let dir = 0; dir < 8; dir++) {
    const m = S.muzzleOffset(dir);
    assert.ok(Number.isFinite(m.x) && m.y < 0);
  }
  assert.equal(S.muzzleOffset(DIR.W).x, -S.muzzleOffset(DIR.E).x);
});

test('portraits: 40x56, outlined, palette tones only, for every palette', () => {
  for (const name of NAMES) {
    for (const v of [0, 3]) {
      const g = S.buildPortrait(name, v);
      assert.equal(g.w, 40);
      assert.equal(g.h, 56);
      assert.ok(edgePixelsAreOutline(g), `${name}#${v} outline`);
      const allowed = colorSet(getPalette(name, v));
      for (const c of g.px) if (c) assert.ok(allowed.has(c), `${name}#${v}: ${c}`);
    }
  }
  assert.equal(S.PORTRAIT_W, 40);
  assert.equal(S.PORTRAIT_H, 56);
});

test('portrait eyes: 2 px with a highlight', () => {
  const g = S.buildPortrait('swat', 0);
  const eye = getPalette('swat', 0).eye;
  assert.equal(g.px.filter((c) => c === eye).length, 6); // two 2x2 eyes minus one highlight pixel each
});

test('head icon crop reduces 2:1', () => {
  const grid = S.downsample2(S.buildPortrait('swat', 0), S.HEAD_CROP.x, S.HEAD_CROP.y, S.HEAD_CROP.w, S.HEAD_CROP.h, OUTLINE);
  assert.equal(grid.w, S.HEAD_ICON_W);
  assert.equal(grid.h, S.HEAD_ICON_H);
  assert.ok(opaque(grid) > 100);
});

test('atlases are built once: getters return the cached objects without new canvases', () => {
  const s1 = S.getCharacterSheet('swat', 1);
  const p1 = S.getPortrait('terror', 2);
  const h1 = S.getHeadIcon('swat', 0);
  const before = created;
  assert.equal(S.getCharacterSheet('swat', 1), s1);
  assert.equal(S.getCharacterSheet('swat', 1 + CAMO_VARIANTS), s1);
  assert.equal(S.getPortrait('terror', 2), p1);
  assert.equal(S.getHeadIcon('swat', 0), h1);
  assert.equal(created, before);
  assert.equal(s1.frames.length, 8);
  assert.equal(s1.w, S.FRAME_W);
  assert.equal(s1.ax, S.ANCHOR_X);
  assert.equal(p1.width, 40);
  assert.equal(p1.height, 56);
  assert.equal(h1.width, 14);
  assert.equal(S.getFrame(s1, DIR.S, 'idle', 0), s1.frames[DIR.S].idle[0]);
  assert.equal(S.getFrame(s1, DIR.S, 'walk', 0.126), s1.frames[DIR.S].walk[1]);
});

// ---------- P13d: reload / flinch action frames ----------

test('action grids: reload (3) and flinch (2) frames are distinct, outlined, palette-only for armed palettes', () => {
  assert.equal(S.RELOAD_FRAMES, 3);
  assert.equal(S.FLINCH_FRAMES, 2);
  for (const name of ['swat', 'swat-leader', 'terror']) {
    const pal = getPalette(name, 0);
    const allowed = colorSet(pal);
    for (const base of BASE) {
      const idle = S.buildFrameGrid(pal, base, 'idle', 0);
      for (const [anim, count] of [['reload', 3], ['flinch', 2]]) {
        const frames = Array.from({ length: count }, (_, f) => S.buildActionGrid(pal, base, anim, f));
        assert.equal(new Set(frames.map((g) => g.px.join(','))).size, count, `${name} ${anim} dir ${base}: frames differ`);
        for (const g of frames) {
          assert.equal(g.w, S.FRAME_W);
          assert.equal(g.h, S.FRAME_H);
          assert.notDeepEqual(g.px, idle.px, `${name} ${anim}: differs from idle`);
          assert.ok(edgePixelsAreOutline(g), `${name} ${anim} dir ${base}: outline`);
          for (const c of g.px) if (c) assert.ok(allowed.has(c), `${name} ${anim}: ${c}`);
          assert.ok(opaque(g) > 150);
        }
      }
    }
  }
  assert.equal(S.buildActionGrid(getPalette('hostage', 0), DIR.S, 'flinch', 0), null, 'hostages have no action frames');
});

test('flinch throws the head back; the body rows stay put', () => {
  const pal = getPalette('swat', 0);
  const idle = S.buildFrameGrid(pal, DIR.E, 'idle', 1);
  const fl = S.buildActionGrid(pal, DIR.E, 'flinch', 0);
  const centre = (g, y0, y1) => { let sum = 0; let n = 0; for (let y = y0; y <= y1; y++) for (let x = 0; x < g.w; x++) if (at(g, x, y)) { sum += x; n++; } return sum / n; };
  assert.ok(centre(fl, 2, 9) < centre(idle, 2, 9) - 1, 'head moved back (left for an east-facing actor)');
});

test('action frames are lazy, cached, mirrored for flipped dirs and bounded per sheet', () => {
  const sheet = S.getCharacterSheet('terror', 3);
  assert.equal(sheet.extra.size, 0, 'nothing built until it is shown');
  const before = created;
  const a = S.getActionFrame(sheet, DIR.E, 'reload', 1);
  assert.equal(created, before + 1);
  assert.equal(S.getActionFrame(sheet, DIR.E, 'reload', 1), a);
  assert.equal(created, before + 1, 'second call reuses the canvas');
  const w = S.getActionFrame(sheet, DIR.W, 'reload', 1);
  assert.notEqual(w, a);
  for (let dir = 0; dir < 8; dir++) for (let f = 0; f < 3; f++) S.getActionFrame(sheet, dir, 'reload', f);
  for (let dir = 0; dir < 8; dir++) for (let f = 0; f < 2; f++) S.getActionFrame(sheet, dir, 'flinch', f);
  assert.ok(sheet.extra.size <= 8 * (S.RELOAD_FRAMES + S.FLINCH_FRAMES));
  assert.equal(S.getActionFrame(sheet, DIR.S, 'flinch', 9), S.getActionFrame(sheet, DIR.S, 'flinch', 1), 'frame index is clamped');
  const hostage = S.getCharacterSheet('hostage', 0);
  assert.equal(S.getActionFrame(hostage, DIR.S, 'reload', 0), hostage.frames[DIR.S].idle[0], 'hostage falls back to idle');
});
