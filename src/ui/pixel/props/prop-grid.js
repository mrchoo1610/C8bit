// Pixel-grid helpers for environment props (P13f). Pure JS (no DOM), same outline / 2-step shading rules as the P13e characters.
// A cover sprite is the whole raised object of one COVER tile: 1 outline row + 16 cap rows + 6 face rows, drawn at (tile x, tile y - 7).
import { ENV, OUTLINE, lightOf, mixHex, shadeOf } from '../palette.js';
import { createGrid } from '../chars/sprite-grid.js';

export const COVER_W = 16;
export const CAP_ROWS = 16;
export const FACE_ROWS = 6;
export const COVER_SPRITE_H = 1 + CAP_ROWS + FACE_ROWS; // 23
export const COVER_LIFT = 7; // sprite is drawn this many art px above the tile's ground rect

export const joinMask = ({ l, r, u, d }) => (l ? 1 : 0) | (r ? 2 : 0) | (u ? 4 : 0) | (d ? 8 : 0);
export const joinOf = (m) => ({ l: !!(m & 1), r: !!(m & 2), u: !!(m & 4), d: !!(m & 8) });

/**
 * Painter context over a cover sprite. Cap coords: (0,0) is the top-left of the raised top (grid row 1).
 * Face coords: (0,0) is the first front-face row (grid row 17). Painting is clipped to the body, so joined sides
 * (neighbouring props of the same kind) stay seamless and the outline is only added on open sides.
 */
export function createCover(join) {
  const grid = createGrid(COVER_W, COVER_SPRITE_H);
  const x0 = join.l ? 0 : 1;
  const x1 = join.r ? 15 : 14;
  const put = (x, y, c) => {
    if (x >= x0 && x <= x1 && y >= 0 && y < COVER_SPRITE_H) grid.px[y * COVER_W + x] = c;
  };
  const fill = (x, gy, w, h, c) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, gy + j, c); };
  const api = {
    grid, join, x0, x1,
    cap: (x, y, w, h, c) => fill(x, 1 + y, w, h, c),
    face: (x, y, w, h, c) => fill(x, 17 + y, w, h, c),
    capPx: (x, y, c) => put(x, 1 + y, c),
    facePx: (x, y, c) => put(x, 17 + y, c),
    /** Lit slab on the cap: top row light, bottom row shade (light from the top-left). */
    slab(x, y, w, h, c) {
      api.cap(x, y, w, h, c);
      if (h > 2) { api.cap(x, y, w, 1, lightOf(c)); api.cap(x, y + h - 1, w, 1, shadeOf(c)); }
      if (w > 2 && h > 2) api.cap(x, y + 1, 1, h - 2, lightOf(c));
    },
    base(capColor, faceColor) {
      api.cap(0, 0, COVER_W, CAP_ROWS, capColor);
      api.face(0, 0, COVER_W, FACE_ROWS, faceColor);
      api.caps = { capColor, faceColor };
    },
  };
  return api;
}

/** Common cover cue + outline: darker rim around the cap, lighter edge on the face top, outline on the open sides. */
export function finishCover(c) {
  const { grid, join, x0, x1, caps } = c;
  const set = (x, y, col) => { if (x >= x0 && x <= x1) grid.px[y * COVER_W + x] = col; };
  const rim = shadeOf(caps.capColor);
  for (let x = x0; x <= x1; x++) {
    if (!join.u) set(x, 1, rim);
    set(x, 16, rim);
    set(x, 17, lightOf(caps.faceColor));
    set(x, 21, shadeOf(caps.faceColor));
  }
  for (let y = 1; y <= 16; y++) {
    if (!join.l) set(x0, y, rim);
    if (!join.r) set(x1, y, rim);
  }
  outlineEdges(grid, join, x0, x1);
  return grid;
}

function outlineEdges(grid, join, x0, x1) {
  const last = COVER_SPRITE_H - 1;
  const o = (x, y) => { grid.px[y * COVER_W + x] = OUTLINE; };
  for (let x = x0; x <= x1; x++) {
    if (!join.u) o(x, 0);
    if (!join.d) o(x, last);
  }
  for (let y = 0; y <= last; y++) {
    if (!join.l) o(x0, y);
    if (!join.r) o(x1, y);
  }
  const clear = (x, y) => { grid.px[y * COVER_W + x] = null; };
  if (!join.u && !join.l) clear(x0, 0);
  if (!join.u && !join.r) clear(x1, 0);
  if (!join.d && !join.l) clear(x0, last);
  if (!join.d && !join.r) clear(x1, last);
}

/** Blend a colour towards a light colour (screen glow on a surface). */
export const glowOn = (surface, light, t = 0.3) => mixHex(surface, light, t);

/** Deterministic small hash -> [0,1). */
export function unit(a, b = 0, c = 0) {
  let h = (Math.imul(a + 1, 73856093) ^ Math.imul(b + 7, 19349663) ^ Math.imul(c + 13, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

export { ENV };
