// Flat floor / wall decals (no collision): papers, chairs, broken glass, brass casings, bullet holes. Pure pixel grids.
import { ENV, OUTLINE, lightOf, shadeOf } from '../palette.js';
import { addOutline, createGrid } from '../chars/sprite-grid.js';

export const DECAL_KINDS = Object.freeze(['paper', 'chair', 'chairDown', 'glass', 'casing']);

function mk(w, h, fn, off = 0) {
  const g = createGrid(w + off * 2, h + off * 2);
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) g.px[(y + off) * g.w + x + off] = c; };
  const rect = (x, y, ww, hh, c) => { for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) set(x + i, y + j, c); };
  fn(set, rect);
  return g;
}

function paper(v) {
  const sheets = [[4, 3], [3, 4], [4, 4], [5, 3]][v % 4];
  return mk(6, 6, (set, rect) => {
    rect(0, 0, sheets[0], sheets[1], ENV.paper);
    rect(0, sheets[1] - 1, sheets[0], 1, shadeOf(ENV.paper));
    set(1, 1, '#8a8f98');
    if (v % 2) { rect(2, 2, 4, 3, lightOf(ENV.paper)); set(3, 3, '#8a8f98'); }
  });
}

function chair(v) {
  const body = '#2f3947';
  const g = mk(9, 9, (set, rect) => {
    rect(1, 2, 7, 5, body);
    rect(1, 0, 7, 2, shadeOf(body));
    rect(1, 2, 7, 1, lightOf(body));
    rect(0, 7, 2, 1, '#171b22'); rect(7, 7, 2, 1, '#171b22'); // wheels
    set(4, 8 - (v % 2), '#171b22');
  }, 1);
  return addOutline(g);
}

function chairDown(v) {
  const body = '#2f3947';
  const g = mk(11, 8, (set, rect) => {
    rect(1, 2, 6, 4, body);
    rect(7, 1, 2, 6, shadeOf(body)); // backrest on the floor
    rect(1, 2, 6, 1, lightOf(body));
    set(0, v % 2 ? 1 : 5, '#171b22'); set(0, 3, '#171b22'); set(9, 0, '#171b22'); // wheels in the air
  }, 1);
  return addOutline(g);
}

function glass(v) {
  return mk(8, 6, (set) => {
    const pts = [[1, 1], [4, 0], [6, 2], [2, 3], [5, 4], [7, 5], [0, 5]];
    pts.forEach(([x, y], i) => { if ((i + v) % 3 !== 0) set(x, y, i % 2 ? '#bfe0ee' : '#7fa9bd'); });
  });
}

function casing(v) {
  return v % 2
    ? mk(2, 1, (set) => { set(0, 0, ENV.brass); set(1, 0, ENV.brassLight); })
    : mk(1, 2, (set) => { set(0, 0, ENV.brassLight); set(0, 1, ENV.brass); });
}

const B = { paper, chair, chairDown, glass, casing };

/** Grid of a decal kind and variant (0..3). */
export function buildDecalGrid(kind, v = 0) {
  return B[kind](v);
}

/** Bullet hole on a wall (3x3): dark core + pale plaster dust. */
export function buildHoleGrid(v = 0) {
  return mk(3, 3, (set) => {
    set(1, 1, OUTLINE);
    set(v % 2 ? 0 : 2, 0, '#b9bcc2');
    set(v % 2 ? 2 : 0, 2, '#9a9da4');
    set(1, 0, '#3a3d44'); set(0, 1, '#3a3d44');
  });
}
