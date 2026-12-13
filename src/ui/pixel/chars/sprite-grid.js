// Pixel grid + "pen" used by the character builders. Pure JS (no DOM) so frames can be unit-tested.
// Local coords: x = 0 is the sprite centre column boundary, y = 0 is the feet line, y < 0 is up.
import { camoTone } from './camo.js';
import { LINE, OUTLINE, lightOf, shadeOf } from '../palette.js';

export function createGrid(w, h) {
  return { w, h, px: new Array(w * h).fill(null) };
}

const key = (x, y) => (y + 128) * 512 + (x + 128);

/**
 * Pen over a grid. Shapes are lists of [x, y, w, h] rects (local coords) painted as one part:
 *  - shading is automatic, light from the top-left: top/left edge = light, bottom/right edge = shade, rest = base;
 *  - opts.camo = { seed, pal, ox, oy } colours the part with camo blotches (sampled relative to ox, oy);
 *  - opts.line draws a 1 px interior line around the part over pixels that are already painted;
 *  - opts.flat skips shading.
 */
export function createPen(grid, ax, ay) {
  const set = (x, y, c) => {
    const fx = ax + x;
    const fy = ay + y;
    if (fx >= 0 && fy >= 0 && fx < grid.w && fy < grid.h) grid.px[fy * grid.w + fx] = c;
  };
  const get = (x, y) => {
    const fx = ax + x;
    const fy = ay + y;
    return fx >= 0 && fy >= 0 && fx < grid.w && fy < grid.h ? grid.px[fy * grid.w + fx] : null;
  };

  function shape(rects, color, opts = {}) {
    const mask = new Set();
    for (const [x, y, w, h] of rects) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) mask.add(key(x + i, y + j));
    for (const [x, y, w, h] of rects) {
      for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) {
          let base = color;
          if (opts.camo) base = opts.camo.pal.camo[camoTone(opts.camo.seed, (i - opts.camo.ox) * (opts.camo.k ?? 1), (j - opts.camo.oy) * (opts.camo.k ?? 1))];
          set(i, j, opts.flat ? base : stepColor(mask, i, j, base));
        }
      }
    }
    if (opts.line) {
      for (const k of mask) {
        const x = (k % 512) - 128;
        const y = Math.floor(k / 512) - 128;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          if (!mask.has(key(x + dx, y + dy)) && get(x + dx, y + dy)) set(x + dx, y + dy, LINE);
        }
      }
    }
  }

  const px = (x, y, c) => set(x, y, c);
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
  return { shape, px, rect, get, set };
}

function stepColor(mask, x, y, base) {
  const up = mask.has(key(x, y - 1));
  const down = mask.has(key(x, y + 1));
  const left = mask.has(key(x - 1, y));
  const right = mask.has(key(x + 1, y));
  if (!down && !up && !left && !right) return base;
  if (!down && up) return shadeOf(base);
  if (!up && down) return lightOf(base);
  if (!right && left && up && down) return shadeOf(base);
  if (!left && right && up && down) return lightOf(base);
  return base;
}

/** Add the 1 px silhouette outline: every transparent pixel 4-adjacent to an opaque one becomes OUTLINE. */
export function addOutline(grid) {
  const { w, h, px } = grid;
  const add = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[y * w + x]) continue;
      if ((x > 0 && px[y * w + x - 1]) || (x < w - 1 && px[y * w + x + 1]) || (y > 0 && px[(y - 1) * w + x]) || (y < h - 1 && px[(y + 1) * w + x])) add.push(y * w + x);
    }
  }
  for (const i of add) px[i] = OUTLINE;
  return grid;
}

export function flipGrid(grid) {
  const out = createGrid(grid.w, grid.h);
  for (let y = 0; y < grid.h; y++) for (let x = 0; x < grid.w; x++) out.px[y * grid.w + x] = grid.px[y * grid.w + (grid.w - 1 - x)];
  return out;
}

/** Draw a grid into a 2D context at (0, 0): one fillRect per opaque pixel, batched per colour. */
export function paintGrid(g, grid) {
  const byColor = new Map();
  for (let i = 0; i < grid.px.length; i++) {
    const c = grid.px[i];
    if (!c) continue;
    let l = byColor.get(c);
    if (!l) byColor.set(c, (l = []));
    l.push(i);
  }
  for (const [c, list] of byColor) {
    g.fillStyle = c;
    for (const i of list) g.fillRect(i % grid.w, Math.floor(i / grid.w), 1, 1);
  }
}
