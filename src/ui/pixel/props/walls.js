// Wall caps / front faces, doors, elevator, stairs and the open-door leaf (pixel grids, pure). Same outline + 2-step shading style.
// Cap mask bits: N=1 W=2 E=4 S=8 (a neighbour that is also a tall tile). Face mask bits: W=1 E=2.
import { ENV, LINE, OUTLINE, lightOf, mixHex, shadeOf } from '../palette.js';
import { addOutline, createGrid } from '../chars/sprite-grid.js';
import { WALL_H } from './wall-h.js';

const W = 16;

function surface(w, h) {
  const g = createGrid(w, h);
  const set = (x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) g.px[y * w + x] = c; };
  const rect = (x, y, ww, hh, c) => { for (let j = 0; j < hh; j++) for (let i = 0; i < ww; i++) set(x + i, y + j, c); };
  return { g, set, rect };
}

// ---------- caps (top faces) ----------

const CAP_BASE = { wall: ENV.wallCap, door: '#5c4733', glassdoor: '#4d6572', exitdoor: '#5c4733', elev: '#646d77' };

/** Cap (16x16) of a wall / door / elevator tile. */
export function buildCapGrid(kind, mask = 0) {
  const base = CAP_BASE[kind];
  const { g, set, rect } = surface(W, W);
  rect(0, 0, W, W, base);
  const n = mask & 1; const w = mask & 2; const e = mask & 4; const s = mask & 8;
  if (kind === 'door' || kind === 'glassdoor' || kind === 'exitdoor') rect(3, 4, 10, 8, shadeOf(base));
  if (kind === 'glassdoor') { rect(4, 5, 8, 6, ENV.glass); set(5, 6, lightOf(lightOf(ENV.glass))); }
  if (kind === 'exitdoor') exitCapSign(rect);
  if (kind === 'elev') elevatorCap(rect, set, w, e, base);
  if (!n) rect(0, 1, W, 1, lightOf(base)); // lit top edge (light from the top-left)
  if (!w) rect(1, 0, 1, W, lightOf(base));
  if (!s) rect(0, 14, W, 1, shadeOf(base));
  rect(0, 15, W, 1, s ? base : OUTLINE);
  if (!n) rect(0, 0, W, 1, OUTLINE);
  if (!w) rect(0, 0, 1, W, OUTLINE);
  if (!e) rect(W - 1, 0, 1, W, OUTLINE);
  if (!n && !w) set(0, 0, null);
  if (!n && !e) set(W - 1, 0, null);
  return g;
}

/** Lit EXIT sign seen from above, on the lintel of a stairwell door. */
function exitCapSign(rect) {
  rect(2, 3, 12, 10, mixHex(ENV.exitGreen, '#5c4733', 0.8));
  rect(3, 5, 10, 6, '#0e2a18');
  rect(4, 6, 8, 1, ENV.exitGreen);
  rect(4, 8, 8, 1, '#2f8a56');
  rect(4, 9, 8, 1, ENV.exitGreen);
}

/** Elevator doors seen from above: brushed-metal leaves on the passage side, a seam per car and an amber indicator. */
function elevatorCap(rect, set, w, e, base) {
  rect(0, 7, W, 1, shadeOf(base));
  const x = e ? 3 : 10; // the open side faces the passage (the neighbour that is not a wall)
  rect(x, 1, 3, 14, lightOf('#98a2ad'));
  rect(x + 1, 1, 1, 14, shadeOf('#98a2ad'));
  set(x, 4, ENV.amber); set(x, 11, '#6a4a1a');
  set(x + 2, 6, '#ffffff');
}

// ---------- faces (front, WALL_H rows) ----------

function faceBase(base, mask) {
  const { g, set, rect } = surface(W, WALL_H);
  rect(0, 0, W, WALL_H, base);
  rect(0, 0, W, 1, lightOf(base));
  rect(0, WALL_H - 3, W, 1, shadeOf(base));
  rect(0, WALL_H - 2, W, 1, ENV.baseboard); // baseboard
  rect(0, WALL_H - 1, W, 1, OUTLINE);
  if (!(mask & 1)) rect(0, 0, 1, WALL_H, OUTLINE);
  if (!(mask & 2)) rect(W - 1, 0, 1, WALL_H, OUTLINE);
  return { g, set, rect, base };
}

function plaster(mask) {
  const f = faceBase(ENV.plaster, mask);
  for (let y = 2; y < 8; y += 3) for (let x = (y % 2) * 2 + 1; x < 15; x += 4) f.set(x, y, shadeOf(ENV.plaster));
  return f;
}

function windowFace(mask, v) {
  const f = plaster(mask);
  const { rect, set } = f;
  rect(1, 1, 14, 8, ENV.baseboard); // frame
  for (const x of [2, 9]) {
    rect(x, 2, 5, 6, ENV.night);
    rect(x, 2, 5, 1, mixHex(ENV.night, '#2c4466', 0.6));
    set(x + 1, 6, '#e6c070'); // far lit windows
    if ((v + x) % 3 === 0) set(x + 3, 4, '#e6c070');
    set(x + 3, 3, '#7da3c4'); set(x + 2, 4, '#5f86a8'); // reflection streak
  }
  rect(7, 1, 2, 8, lightOf(ENV.baseboard));
  return f;
}

function glassFace(mask) {
  const f = plaster(mask);
  const { rect, set } = f;
  rect(0, 1, W, 8, ENV.glass);
  for (const x of [0, 5, 10, 15]) rect(x, 1, 1, 8, ENV.metalDark);
  rect(0, 1, W, 1, ENV.metalDark);
  rect(0, 8, W, 1, ENV.metalDark);
  for (const [x, y] of [[2, 6], [3, 5], [4, 4], [7, 6], [8, 5], [9, 4], [12, 6], [13, 5]]) set(x, y, lightOf(lightOf(ENV.glass)));
  for (const x of [1, 6, 11]) rect(x, 2, 3, 1, mixHex(ENV.glass, '#0c1a28', 0.4));
  return f;
}

function logoFace(mask) {
  const f = plaster(mask);
  f.rect(3, 2, 10, 5, '#26303f');
  f.rect(3, 2, 10, 1, '#3a4658');
  f.rect(3, 6, 10, 1, '#161c26');
  f.rect(7, 3, 2, 2, ENV.brass); // generic emblem: a brass diamond bar
  f.set(6, 4, ENV.brass); f.set(9, 4, ENV.brass);
  f.set(7, 3, ENV.brassLight);
  return f;
}

function whiteboardFace(mask, v) {
  const f = plaster(mask);
  f.rect(2, 1, 12, 7, ENV.metal);
  f.rect(3, 2, 10, 5, '#d8dce2');
  f.rect(3, 2, 10, 1, '#eef0f3');
  f.rect(3, 6, 10, 1, '#aeb4bd');
  f.rect(4, 3, 4, 1, '#3a6ab0');
  f.rect(4, 5, 6, 1, '#b04a4a');
  f.rect(9 + (v % 2), 3, 2, 1, '#3a6ab0');
  return f;
}

function artFace(mask) {
  const f = plaster(mask);
  f.rect(5, 2, 6, 5, ENV.frame);
  f.rect(6, 3, 4, 3, '#4a6a82');
  f.rect(6, 5, 4, 1, '#3e5a3e');
  f.set(6, 3, lightOf('#4a6a82'));
  return f;
}

function doorFace(mask, style) {
  const f = faceBase(ENV.door, mask);
  const { rect, set } = f;
  rect(1, 1, 14, 9, ENV.doorDark); // frame
  if (style === 'glass') {
    rect(2, 2, 12, 7, ENV.glass);
    rect(2, 2, 12, 1, shadeOf(ENV.glass));
    for (const [x, y] of [[3, 7], [4, 6], [5, 5], [9, 7], [10, 6], [11, 5]]) set(x, y, lightOf(lightOf(ENV.glass)));
    rect(7, 2, 1, 7, ENV.doorDark);
  } else {
    rect(2, 2, 12, 7, ENV.door);
    rect(2, 2, 12, 1, lightOf(ENV.door));
    rect(2, 8, 12, 1, shadeOf(ENV.door));
    rect(4, 4, 8, 3, shadeOf(ENV.door));
    rect(4, 4, 8, 1, ENV.doorDark);
  }
  rect(11, 5, 1, 2, ENV.brass); // handle
  set(11, 5, ENV.brassLight);
  if (style === 'exit') exitSign(f);
  return f;
}

/** Emergency EXIT sign (green glow) on a face: dark box, bright letters, dim halo. */
function exitSign(f) {
  const halo = mixHex(ENV.exitGreen, ENV.door, 0.7);
  f.rect(3, 0, 10, 5, halo);
  f.rect(4, 1, 8, 3, '#0e2a18');
  for (const x of [5, 7, 9, 10]) f.rect(x, 2, 1, 1, ENV.exitGreen);
  f.rect(5, 1, 6, 1, ENV.exitGreen);
  f.rect(4, 1, 8, 1, '#2f8a56');
  f.rect(5, 1, 6, 1, ENV.exitGreen);
}

function elevFace(mask, v) {
  const f = faceBase('#8d97a2', mask);
  const { rect, set } = f;
  rect(0, 0, 8, 12 - 3, '#98a2ad');
  rect(8, 0, 8, 12 - 3, '#7b858f');
  for (let x = 1; x < 15; x += 3) { rect(x, 4, 1, 4, lightOf('#98a2ad')); }
  rect(7, 0, 2, 9, '#3a4048'); // seam
  rect(4, 1, 8, 3, '#1f232a'); // indicator box
  set(5, 2, v % 2 ? ENV.amber : '#6a4a1a'); set(7, 2, v % 2 ? '#6a4a1a' : ENV.amber); set(9, 2, '#6a4a1a'); set(10, 2, '#6a4a1a');
  rect(5, 3, 6, 1, '#3a4048');
  rect(13, 5, 1, 1, ENV.amber); // call button
  set(2, 5, '#ffffff'); set(3, 6, '#dfe6ee'); // brushed-metal glints
  return f;
}

/** Front face (16 x WALL_H). kind: plain | window | glass | logo | whiteboard | art | door | glassdoor | exitdoor | elev. */
export function buildFaceGrid(kind, mask = 0, v = 0) {
  return sealFace(rawFace(kind, mask, v), mask);
}

/** Re-apply the side and bottom outline (feature painters may have covered it). */
function sealFace(g, mask) {
  for (let y = 0; y < WALL_H; y++) {
    if (!(mask & 1)) g.px[y * W] = OUTLINE;
    if (!(mask & 2)) g.px[y * W + W - 1] = OUTLINE;
  }
  for (let x = 0; x < W; x++) g.px[(WALL_H - 1) * W + x] = OUTLINE;
  return g;
}

function rawFace(kind, mask, v) {
  switch (kind) {
    case 'window': return windowFace(mask, v).g;
    case 'glass': return glassFace(mask).g;
    case 'logo': return logoFace(mask).g;
    case 'whiteboard': return whiteboardFace(mask, v).g;
    case 'art': return artFace(mask).g;
    case 'door': return doorFace(mask, 'wood').g;
    case 'glassdoor': return doorFace(mask, 'glass').g;
    case 'exitdoor': return doorFace(mask, 'exit').g;
    case 'elev': return elevFace(mask, v).g;
    default: return plaster(mask).g;
  }
}

// ---------- flat tiles ----------

/** Stairs tile: 4 steps, lit edges. `up` = bright green rim + chevron; down = darker. */
export function buildStairsGrid(up) {
  const { g, set, rect } = surface(W, W);
  rect(0, 0, W, W, '#3d4148');
  for (let i = 0; i < 4; i++) {
    rect(0, i * 4, W, 1, up ? '#8fd18f' : '#4e7a58');
    rect(0, i * 4 + 1, W, 2, up ? '#585d66' : '#33373d');
    rect(0, i * 4 + 3, W, 1, up ? '#2b2f35' : '#202328');
  }
  rect(0, 0, 1, W, LINE);
  rect(W - 1, 0, 1, W, LINE);
  const c = up ? '#bff0bf' : '#6a9a74';
  for (let k = 0; k < 3; k++) { set(7 - k, 6 + (up ? k : -k) + (up ? 0 : 4), c); set(8 + k, 6 + (up ? k : -k) + (up ? 0 : 4), c); }
  return g;
}

/** Open-door leaf lying against the frame (16x16). */
export function buildLeafGrid(vertical, glass) {
  const { g, rect } = surface(W, W);
  const col = glass ? ENV.glass : ENV.door;
  if (vertical) { rect(1, 2, 3, 12, col); rect(3, 2, 1, 12, shadeOf(col)); rect(1, 2, 1, 12, lightOf(col)); }
  else { rect(2, 1, 12, 3, col); rect(2, 3, 12, 1, shadeOf(col)); rect(2, 1, 12, 1, lightOf(col)); }
  return addOutline(g);
}

const SWING_STEPS = 3;
const LEAF_LEN = 11;

/**
 * Door leaf mid-swing (16x16), step 0..2 from nearly closed to nearly open. The hinge is the end of the open leaf:
 * the leaf pivots 90 degrees around it, so the last step is close to buildLeafGrid(vertical, glass).
 * vertical = the door sits in a horizontal wall run (the open leaf lies up-down against the frame).
 */
export function buildSwingLeafGrid(vertical, glass, step) {
  const { g } = surface(W, W);
  const col = glass ? ENV.glass : ENV.door;
  const frac = (step + 1) / (SWING_STEPS + 1);
  const hx = 2.5;
  const hy = vertical ? 13.5 : 2.5;
  const a0 = vertical ? 0 : Math.PI / 2; // closed: the leaf crosses the opening
  const a1 = vertical ? -Math.PI / 2 : 0;
  const a = a0 + (a1 - a0) * frac;
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const px = x + 0.5 - hx;
      const py = y + 0.5 - hy;
      const t = px * dx + py * dy;
      const perp = -px * dy + py * dx;
      if (t < -0.6 || t > LEAF_LEN || Math.abs(perp) > 1.5) continue;
      g.px[y * W + x] = perp < -0.6 ? lightOf(col) : perp > 0.6 ? shadeOf(col) : col;
    }
  }
  return addOutline(g);
}
