// Fog of war, drifting mist and vignette in the low-res pixel buffer (1 px = 1 art px).
// Fog is composed from cached 16x16 "cell" tiles: 4 corner darkness levels, bilinear across the
// cell, then quantized with an ordered 4x4 Bayer threshold so edges look pixelated and soft.
// Spec: docs/specs/05-visibility-fog.md, docs/specs/09-art-style.md
import { MAP_H, MAP_W } from '../core/constants.js';
import { makeCanvas } from './pixel/canvas.js';
import { ART_TILE, tileHeight } from './pixel/tiles.js';

const LEVELS = 8; // darkness steps (0 = clear, 8 = opaque)
const UNEXPLORED = '#07080a';
const FOG_RGB = [8, 12, 22]; // cool near-black blue
const EXPLORED_DARK = 0.78;
const VISIBLE_MAX_DARK = 0.95; // darkness = 1 - brightness/255 * 0.95
const MIST_ALPHA = 0.12;
const MIST_COLOR = [205, 216, 230];
const WARM_EDGE_RGB = [38, 22, 10]; // the flashlight's falloff reads warm: partial cells lean to a dark amber
const WARM_EDGE_MAX = 0.55;
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const bayer = (x, y) => (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;

// ---------- tile darkness ----------

/**
 * Subtle flashlight flicker: a deterministic, cheap sum of sines in 0.97..1.03 (+-3% of the visible brightness).
 * It only moves the soft edge of the cone by a fraction of a fog level, so it shimmers rather than blinks.
 */
export function flickerScale(t) {
  const n = Math.sin(t * 17.3) * 0.5 + Math.sin(t * 31.1 + 1.3) * 0.3 + Math.sin(t * 5.7 + 4.1) * 0.2;
  return 1 + 0.03 * n;
}

/** Darkness 0..1 of a tile: unexplored 1, explored 0.78, visible by brightness (times `k`, the flicker scale). */
export function tileDarkness(state, tx, ty, k = 1) {
  if (tx < 0 || ty < 0 || tx >= MAP_W || ty >= MAP_H) return 1;
  const i = ty * MAP_W + tx;
  const b = state.visible[i];
  if (b > 0) return 1 - (Math.min(255, b * k) / 255) * VISIBLE_MAX_DARK;
  return state.explored[i] ? EXPLORED_DARK : 1;
}

const toLevel = (d) => Math.round(d * LEVELS);

// ---------- cell atlas (lazy, cached by 4 corner levels) ----------

/** Fog colour of a cell: cool blue, leaning warm in the middle of the light falloff (mean corner level 1..5). */
export function cellRgb(tl, tr, bl, br) {
  const avg = (tl + tr + bl + br) / 4;
  const w = Math.max(0, 1 - Math.abs(avg - 3) / 3) * WARM_EDGE_MAX;
  return FOG_RGB.map((c, i) => Math.round(c + (WARM_EDGE_RGB[i] - c) * w));
}

function buildCell(tl, tr, bl, br) {
  const { canvas, g } = makeCanvas(ART_TILE, ART_TILE);
  const rgb = cellRgb(tl, tr, bl, br);
  const img = g.createImageData(ART_TILE, ART_TILE);
  for (let y = 0; y < ART_TILE; y++) {
    const v = (y + 0.5) / ART_TILE;
    for (let x = 0; x < ART_TILE; x++) {
      const u = (x + 0.5) / ART_TILE;
      const top = tl + (tr - tl) * u;
      const bot = bl + (br - bl) * u;
      const d = (top + (bot - top) * v) / LEVELS;
      const q = Math.min(LEVELS, Math.floor(d * LEVELS + bayer(x, y))) / LEVELS;
      const o = (y * ART_TILE + x) * 4;
      img.data[o] = rgb[0];
      img.data[o + 1] = rgb[1];
      img.data[o + 2] = rgb[2];
      img.data[o + 3] = Math.round(q * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

// ---------- mist blobs ----------

/** Pre-render one large dithered noise blob (binary alpha pixels). */
function buildBlob(w, h, seed) {
  const { canvas, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const phase = [seed * 1.7, seed * 2.9, seed * 4.1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x / w) * 2 - 1;
      const ny = (y / h) * 2 - 1;
      const fall = Math.max(0, 1 - (nx * nx + ny * ny));
      const n = 0.5 + 0.28 * Math.sin(x * 0.045 + phase[0] + Math.sin(y * 0.03 + phase[1]) * 1.5)
        + 0.22 * Math.sin(y * 0.07 + phase[2] + Math.cos(x * 0.06 + phase[0]) * 1.2);
      const a = fall * n * 1.25;
      const on = a > bayer(x, y) * 0.9 + 0.08;
      const o = (y * w + x) * 4;
      img.data[o] = MIST_COLOR[0];
      img.data[o + 1] = MIST_COLOR[1];
      img.data[o + 2] = MIST_COLOR[2];
      img.data[o + 3] = on ? 255 : 0;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

const BLOB_DEFS = [
  { w: 200, h: 140, seed: 1, vx: 3.2, vy: 1.1, px: 360, py: 260, ox: 0, oy: 0 },
  { w: 240, h: 150, seed: 2, vx: -2.2, vy: 1.8, px: 420, py: 300, ox: 130, oy: 90 },
  { w: 180, h: 130, seed: 3, vx: 1.4, vy: -2.6, px: 330, py: 240, ox: 220, oy: 40 },
];

// ---------- vignette ----------

function buildVignette(w, h) {
  const { canvas, g } = makeCanvas(w, h);
  const img = g.createImageData(w, h);
  const steps = 6;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5) / w * 2 - 1;
      const ny = (y + 0.5) / h * 2 - 1;
      const r = nx * nx + ny * ny; // 0 center .. 2 corner
      const t = Math.min(1, Math.max(0, (r - 0.5) / 1.1));
      const q = Math.floor(t * steps + bayer(x, y)) / steps; // stepped + dithered
      const o = (y * w + x) * 4;
      img.data[o + 3] = Math.round(Math.min(1, q) * 150);
    }
  }
  g.putImageData(img, 0, 0);
  return canvas;
}

// ---------- fog renderer ----------

export function createFog() {
  const cells = new Map();
  const blobs = BLOB_DEFS.map((d) => ({ ...d, canvas: null }));
  let layer = null; // { canvas, g, w, h }
  let vignette = null; // { canvas, w, h }
  let flicker = 1; // flashlight flicker scale of the frame being drawn

  function cellFor(tl, tr, bl, br) {
    const key = ((tl * 9 + tr) * 9 + bl) * 9 + br;
    let c = cells.get(key);
    if (!c) {
      c = buildCell(tl, tr, bl, br);
      cells.set(key, c);
    }
    return c;
  }

  function ensure(w, h) {
    if (!layer || layer.w !== w || layer.h !== h) {
      const { canvas, g } = makeCanvas(w, h);
      layer = { canvas, g, w, h };
      vignette = { canvas: buildVignette(w, h), w, h };
    }
  }

  /** Corner level between tiles (tx-1..tx, ty-1..ty): average darkness of the 4 tiles around corner (cx,cy). */
  function cornerLevel(state, cx, cy) {
    const k = flicker;
    const s = tileDarkness(state, cx - 1, cy - 1, k) + tileDarkness(state, cx, cy - 1, k)
      + tileDarkness(state, cx - 1, cy, k) + tileDarkness(state, cx, cy, k);
    return toLevel(s / 4);
  }

  /** Fog cell of tile (tx,ty): fully unexplored -> solid, else dithered by corner levels. */
  function tileCell(state, tx, ty) {
    const tl = cornerLevel(state, tx, ty);
    const tr = cornerLevel(state, tx + 1, ty);
    const bl = cornerLevel(state, tx, ty + 1);
    const br = cornerLevel(state, tx + 1, ty + 1);
    if (tl === LEVELS && tr === LEVELS && bl === LEVELS && br === LEVELS && tileDarkness(state, tx, ty, flicker) === 1) return null;
    return cellFor(tl, tr, bl, br);
  }

  function drawFlatCell(g, state, tx, ty, dx, dy) {
    const c = tileCell(state, tx, ty);
    if (c) g.drawImage(c, dx, dy);
    else {
      g.fillStyle = UNEXPLORED;
      g.fillRect(dx, dy, ART_TILE, ART_TILE);
    }
  }

  /** Solid tile: its fog covers the raised cap (shifted up by h) and the front face; replaces, never doubles. */
  function drawSolidCell(g, state, tx, ty, dx, dy, h) {
    const c = tileCell(state, tx, ty);
    g.clearRect(dx, dy - h, ART_TILE, ART_TILE + h);
    if (!c) {
      g.fillStyle = UNEXPLORED;
      g.fillRect(dx, dy - h, ART_TILE, ART_TILE + h);
      return;
    }
    g.drawImage(c, dx, dy - h);
    g.drawImage(c, 0, ART_TILE - h, ART_TILE, h, dx, dy + ART_TILE - h, ART_TILE, h);
  }

  function drawFogCells(state, ox, oy, bw, bh) {
    const g = layer.g;
    g.clearRect(0, 0, bw, bh);
    const grid = state.grid;
    const x0 = Math.max(0, Math.floor(ox / ART_TILE) - 1);
    const x1 = Math.min(grid.w - 1, Math.floor((ox + bw - 1) / ART_TILE) + 1);
    const y0 = Math.max(0, Math.floor(oy / ART_TILE));
    const yFloor1 = Math.min(grid.h - 1, Math.floor((oy + bh - 1) / ART_TILE));
    const yEnd = Math.min(grid.h - 1, yFloor1 + 2);
    for (let ty = y0; ty <= yFloor1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (tileHeight(grid.get(tx, ty)) === 0) drawFlatCell(g, state, tx, ty, tx * ART_TILE - ox, ty * ART_TILE - oy);
      }
    }
    for (let ty = y0; ty <= yEnd; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const h = tileHeight(grid.get(tx, ty));
        if (h === 0) continue;
        drawSolidCell(g, state, tx, ty, tx * ART_TILE - ox, ty * ART_TILE - oy, h);
      }
    }
  }

  /** Mist: big dithered blobs, tiled and drifting with the clock (world-anchored, art px). Drawn under the fog. */
  function drawMist(g, ox, oy, bw, bh, clock) {
    g.save();
    g.globalAlpha = MIST_ALPHA;
    for (const b of blobs) {
      b.canvas ??= buildBlob(b.w, b.h, b.seed);
      const offX = (((b.ox + b.vx * clock) % b.px) + b.px) % b.px;
      const offY = (((b.oy + b.vy * clock) % b.py) + b.py) % b.py;
      const kx0 = Math.floor((ox - offX - b.w) / b.px) + 1;
      const ky0 = Math.floor((oy - offY - b.h) / b.py) + 1;
      for (let ky = ky0; ky * b.py + offY < oy + bh; ky++) {
        for (let kx = kx0; kx * b.px + offX < ox + bw; kx++) {
          g.drawImage(b.canvas, Math.round(kx * b.px + offX - ox), Math.round(ky * b.py + offY - oy));
        }
      }
    }
    g.restore();
  }

  /** Draw mist then fog onto the world buffer g (call after the world, before overlay effects). */
  function drawFog(g, state, ox, oy, bw, bh, clock) {
    ensure(bw, bh);
    flicker = flickerScale(clock);
    drawMist(g, ox, oy, bw, bh, clock);
    drawFogCells(state, ox, oy, bw, bh);
    g.drawImage(layer.canvas, 0, 0);
  }

  function drawVignette(g, bw, bh) {
    ensure(bw, bh);
    g.drawImage(vignette.canvas, 0, 0);
  }

  return { drawFog, drawVignette };
}
