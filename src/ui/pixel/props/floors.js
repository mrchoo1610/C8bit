// Floor material tiles (16x16 pixel grids): the darkest, calmest layer so actors and props pop. Pure (no DOM).
import { ENV, lightOf, shadeOf } from '../palette.js';
import { createGrid } from '../chars/sprite-grid.js';
import { createRng } from '../../../core/rng.js';

export const MAT = Object.freeze({ MARBLE: 0, CARPET: 1, VINYL: 2, TILE: 3, CONCRETE: 4 });
export const MAT_NAMES = Object.freeze(['marble', 'carpet', 'vinyl', 'tile', 'concrete']);
export const FLOOR_VARIANTS = 4;
const T = 16;

function paint(fn) {
  const g = createGrid(T, T);
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < T && y < T) g.px[y * T + x] = c; };
  const rect = (x, y, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(x + i, y + j, c); };
  fn(set, rect);
  return g;
}

function carpet(v) {
  const rng = createRng(200 + v);
  return paint((set, rect) => {
    rect(0, 0, T, T, ENV.carpet);
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) if (rng.chance(0.26)) set(x, y, ENV.carpetAlt);
    for (let i = 0; i < T; i += 2) { set(i, 0, ENV.seam); set(0, i + 1, ENV.seam); } // dotted carpet-tile seam
  });
}

function marble(v) {
  const rng = createRng(100 + v);
  return paint((set, rect) => {
    for (let by = 0; by < 2; by++) for (let bx = 0; bx < 2; bx++) rect(bx * 8, by * 8, 8, 8, (bx + by) % 2 === 0 ? ENV.marble : ENV.marbleAlt);
    for (let i = 0; i < 5; i++) set(rng.int(1, 14), rng.int(1, 14), lightOf(ENV.marble)); // veins
    rect(0, 0, T, 1, ENV.seam);
    rect(0, 0, 1, T, ENV.seam);
    set(rng.int(2, 13), rng.int(2, 13), lightOf(lightOf(ENV.marble))); // sparse polish glint
  });
}

function vinyl(v) {
  const rng = createRng(300 + v);
  return paint((set, rect) => {
    rect(0, 0, T, T, ENV.vinyl);
    for (let i = 0; i < 14; i++) set(rng.int(0, 15), rng.int(0, 15), ENV.vinylAlt);
    rect(0, 7 + (v % 2), T, 1, ENV.vinylAlt);
    rect(0, 0, 1, T, ENV.vinylAlt);
    rect(0, 0, T, 1, shadeOf(ENV.vinyl));
  });
}

function tile(v) {
  return paint((set, rect) => {
    for (let by = 0; by < 4; by++) for (let bx = 0; bx < 4; bx++) rect(bx * 4, by * 4, 4, 4, (bx + by + v) % 2 === 0 ? ENV.tile : ENV.tileAlt);
    for (let i = 0; i < T; i += 4) { rect(i, 0, 1, T, ENV.seam); rect(0, i, T, 1, ENV.seam); }
    set(1 + v, 2, lightOf(ENV.tile));
  });
}

function concrete(v) {
  const rng = createRng(500 + v);
  return paint((set, rect) => {
    rect(0, 0, T, T, ENV.concrete);
    for (let i = 0; i < 26; i++) set(rng.int(0, 15), rng.int(0, 15), ENV.concreteAlt);
    for (let i = 0; i < 3; i++) set(rng.int(0, 15), rng.int(0, 15), lightOf(ENV.concrete));
  });
}

const BUILDERS = [marble, carpet, vinyl, tile, concrete];

/** Pixel grid of a floor material tile (mat = MAT.*, v = 0..FLOOR_VARIANTS-1). */
export function buildFloorGrid(mat, v = 0) {
  return BUILDERS[mat](v % FLOOR_VARIANTS);
}
