// Environment drawing (3/4 view, 16x16 art px per tile). Sprites are pixel grids (src/ui/pixel/props/*, pure and tested),
// turned into small canvases once and cached. The static floor layer (materials, stairs, decals) is rendered once per floor
// into one offscreen canvas; only raised parts (walls, doors, cover) and open-door leaves are drawn per frame.
import { TILE } from '../../core/constants.js';
import { makeCanvas } from './canvas.js';
import { paintGrid } from './chars/sprite-grid.js';
import { FLOOR_VARIANTS, buildFloorGrid } from './props/floors.js';
import { buildCapGrid, buildFaceGrid, buildLeafGrid, buildStairsGrid, buildSwingLeafGrid } from './props/walls.js';
import { buildCoverGrid } from './props/cover-props.js';
import { buildDecalGrid } from './props/decals.js';
import { COVER_LIFT, joinMask } from './props/prop-grid.js';
import { tileHeight } from './props/tile-height.js';
import { COVER_H, WALL_H } from './props/wall-h.js';

export const ART_TILE = 16;
export { WALL_H, COVER_H, tileHeight };

const MASS_WALL = (t) => tileHeight(t) === WALL_H;
const FACE_FOR_DOOR = { wood: 'door', glass: 'glassdoor', exit: 'exitdoor' };

function hash(tx, ty) {
  return (Math.imul(tx + 1, 73856093) ^ Math.imul(ty + 1, 19349663)) >>> 0;
}

/** Paint a pixel grid onto a fresh canvas. */
export function gridToCanvas(grid) {
  const { canvas, g } = makeCanvas(grid.w, grid.h);
  paintGrid(g, grid);
  return canvas;
}

const shared = { kind: 'shared', cache: new Map() };

/** Sprite cache shared by all floors (sprites depend only on their key). `kind` is kept for API compatibility. */
export function buildTileAtlas() {
  return shared;
}

/** Cached canvas for `key`, built from `build()` (a pixel grid) on first use. */
export function getSprite(atlas, key, build) {
  let c = atlas.cache.get(key);
  if (!c) {
    c = gridToCanvas(build());
    atlas.cache.set(key, c);
  }
  return c;
}

// ---------- static floor layer ----------

function floorTileSprite(atlas, d, tx, ty, t) {
  if (t === TILE.STAIRS_UP) return getSprite(atlas, 'stairs:up', () => buildStairsGrid(true));
  if (t === TILE.STAIRS_DOWN) return getSprite(atlas, 'stairs:down', () => buildStairsGrid(false));
  const mat = d.mat[ty * d.w + tx];
  const v = hash(tx, ty) % FLOOR_VARIANTS;
  return getSprite(atlas, `floor:${mat}:${v}`, () => buildFloorGrid(mat, v));
}

/** Render the whole static floor (materials, stairs, exit-sign light, decals) once. Returns a canvas of map size. */
export function buildFloorLayer(grid, decor, atlas = shared) {
  const { canvas, g } = makeCanvas(grid.w * ART_TILE, grid.h * ART_TILE);
  for (let ty = 0; ty < grid.h; ty++) {
    for (let tx = 0; tx < grid.w; tx++) {
      g.drawImage(floorTileSprite(atlas, decor, tx, ty, grid.get(tx, ty)), tx * ART_TILE, ty * ART_TILE);
    }
  }
  for (const e of decor.exitGlows) { // faint green spill from the exit signs
    if (!grid.isWalkable(e.x, e.y)) continue;
    g.fillStyle = 'rgba(74,255,138,0.10)';
    g.fillRect(e.x * ART_TILE, e.y * ART_TILE, ART_TILE, ART_TILE);
    g.fillStyle = 'rgba(74,255,138,0.07)';
    g.fillRect(e.x * ART_TILE, e.y * ART_TILE - 4, ART_TILE, 4);
    g.fillRect(e.x * ART_TILE, e.y * ART_TILE + ART_TILE, ART_TILE, 4);
  }
  for (const dc of decor.decals) g.drawImage(getSprite(atlas, `decal:${dc.kind}:${dc.v & 3}`, () => buildDecalGrid(dc.kind, dc.v & 3)), dc.x, dc.y);
  return canvas;
}

/** Copy the visible part of the floor layer into the low-res buffer at view origin (ox, oy). */
export function drawFloorLayer(g, layer, ox, oy, bw, bh) {
  const sx = Math.max(0, ox);
  const sy = Math.max(0, oy);
  const sw = Math.min(layer.width, ox + bw) - sx;
  const sh = Math.min(layer.height, oy + bh) - sy;
  if (sw > 0 && sh > 0) g.drawImage(layer, sx, sy, sw, sh, sx - ox, sy - oy, sw, sh);
}

const isVerticalRun = (grid, tx, ty) => grid.get(tx - 1, ty) === TILE.WALL && grid.get(tx + 1, ty) === TILE.WALL;

/**
 * Open doors: a leaf lying against the frame, drawn over the floor each frame (state changes at runtime).
 * `skip(tx, ty)` (optional) hides a tile whose door is mid-swing (drawn by drawSwingDoors instead).
 */
export function drawOpenDoors(g, atlas, grid, decor, x0, x1, y0, y1, ox, oy, skip = null) {
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      if (grid.get(tx, ty) !== TILE.DOOR_OPEN || (skip && skip(tx, ty))) continue;
      const vertical = isVerticalRun(grid, tx, ty);
      const glass = decor.doors.get(ty * decor.w + tx) === 'glass';
      g.drawImage(getSprite(atlas, `leaf:${vertical ? 1 : 0}:${glass ? 1 : 0}`, () => buildLeafGrid(vertical, glass)), tx * ART_TILE - ox, ty * ART_TILE - oy);
    }
  }
}

/** Intermediate leaf of a door swinging open or shut (step 0..2, closed -> open). Cached: 12 tiny canvases in total. */
export function drawSwingLeaf(g, atlas, grid, decor, tx, ty, step, ox, oy) {
  const vertical = isVerticalRun(grid, tx, ty);
  const glass = decor.doors.get(ty * decor.w + tx) === 'glass';
  const sprite = getSprite(atlas, `swing:${vertical ? 1 : 0}:${glass ? 1 : 0}:${step}`, () => buildSwingLeafGrid(vertical, glass, step));
  g.drawImage(sprite, tx * ART_TILE - ox, ty * ART_TILE - oy);
}

// ---------- raised parts ----------

function capMask(grid, tx, ty) {
  return (MASS_WALL(grid.get(tx, ty - 1)) ? 1 : 0) | (MASS_WALL(grid.get(tx - 1, ty)) ? 2 : 0)
    | (MASS_WALL(grid.get(tx + 1, ty)) ? 4 : 0) | (MASS_WALL(grid.get(tx, ty + 1)) ? 8 : 0);
}

function faceInfo(t, decor, i) {
  if (t === TILE.DOOR_CLOSED) return { kind: FACE_FOR_DOOR[decor.doors.get(i) ?? 'wood'], v: 0 };
  const w = decor.walls.get(i);
  if (t === TILE.ELEVATOR) return { kind: 'elev', v: w?.v ?? 0 };
  return { kind: w?.kind ?? 'plain', v: (w?.v ?? 0) & 3 };
}

function drawMass(g, atlas, grid, decor, tx, ty, dx, dy, t) {
  const cm = capMask(grid, tx, ty);
  const capKind = t === TILE.WALL ? 'wall' : t === TILE.DOOR_CLOSED ? FACE_FOR_DOOR[decor.doors.get(ty * decor.w + tx) ?? 'wood'] : 'elev';
  g.drawImage(getSprite(atlas, `cap:${capKind}:${cm}`, () => buildCapGrid(capKind, cm)), dx, dy - WALL_H);
  if (MASS_WALL(grid.get(tx, ty + 1))) return;
  const fm = (MASS_WALL(grid.get(tx - 1, ty)) ? 1 : 0) | (MASS_WALL(grid.get(tx + 1, ty)) ? 2 : 0);
  const f = faceInfo(t, decor, ty * decor.w + tx);
  g.drawImage(getSprite(atlas, `face:${f.kind}:${fm}:${f.v}`, () => buildFaceGrid(f.kind, fm, f.v)), dx, dy + ART_TILE - WALL_H);
}

const FALLBACK_PROP = { kind: 'plant', variant: 0 };

function drawCover(g, atlas, decor, tx, ty, dx, dy) {
  const spec = decor.props.get(ty * decor.w + tx) ?? FALLBACK_PROP;
  const mask = spec.join ? joinMask(spec.join) : 0;
  const key = `cover:${spec.kind}:${spec.variant}:${spec.on ? 1 : 0}${spec.papers ? 1 : 0}${spec.mug ? 1 : 0}${spec.partition ? 1 : 0}${spec.plate ? 1 : 0}${spec.side ?? ''}${spec.item ?? ''}:${mask}`;
  g.drawImage(getSprite(atlas, key, () => buildCoverGrid(spec, mask)), dx, dy - COVER_LIFT);
}

/** Draw the raised part (cap + front face) of the tall / low tile at (tx, ty); (dx, dy) = buffer position of its ground rect. */
export function drawSolidTile(g, atlas, grid, decor, tx, ty, dx, dy) {
  const t = grid.get(tx, ty);
  if (t === TILE.COVER) drawCover(g, atlas, decor, tx, ty, dx, dy);
  else if (tileHeight(t) > 0) drawMass(g, atlas, grid, decor, tx, ty, dx, dy, t);
}
