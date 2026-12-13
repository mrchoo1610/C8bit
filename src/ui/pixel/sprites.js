// Procedural character sheets and portraits (chibi camo redesign, spec docs/specs/09-art-style.md).
// Frames are drawn as pixel grids (pure, testable; see chars/*.js) and converted to offscreen canvases once, then cached.
// Local drawing coords: x = 0 is the line between two pixel columns (sprite centre), y = 0 is the feet line, y < 0 is up.
import { CAMO_VARIANTS, OUTLINE, getPalette } from './palette.js';
import { DIR, dirMirror } from './direction.js';
import { makeCanvas } from './canvas.js';
import { ANCHOR_X, ANCHOR_Y, FLINCH_FRAMES, FRAME_H, FRAME_W, IDLE_FRAMES, RELOAD_FRAMES, WALK_FRAMES } from './chars/frame-common.js';
import { MUZZLE, buildSoldierGrid } from './chars/soldier.js';
import { HOSTAGE_MUZZLE, buildHostageGrid } from './chars/hostage.js';
import { DEAD_AX, DEAD_AY, DEAD_H, DEAD_W, buildDeadGrid } from './chars/dead.js';
import { HEAD_CROP, PORTRAIT_H, PORTRAIT_W, buildPortraitGrid } from './chars/portrait.js';
import { createGrid, flipGrid, paintGrid } from './chars/sprite-grid.js';

export { FRAME_W, FRAME_H, ANCHOR_X, ANCHOR_Y, IDLE_FRAMES, WALK_FRAMES, RELOAD_FRAMES, FLINCH_FRAMES, PORTRAIT_W, PORTRAIT_H, HEAD_CROP };
export const IDLE_FRAME_SEC = 0.5;
export const WALK_FPS = 8;
/** Visible sprite extents (art px) used by the renderer for occlusion and overlays: height above the feet, half width. */
export const SPRITE_HEIGHT = 26;
export const SPRITE_HALF_W = 8;
export const HEAD_ICON_W = 14;
export const HEAD_ICON_H = 12;

const BASE_DIRS = [DIR.S, DIR.SE, DIR.E, DIR.NE, DIR.N];

/** Art px offset from the feet to the weapon muzzle for a facing direction (0..7). */
export function muzzleOffset(dir, paletteName) {
  const { base, flip } = dirMirror(dir);
  const m = paletteName === 'hostage' ? HOSTAGE_MUZZLE : MUZZLE[base];
  return { x: flip ? -m.x : m.x, y: m.y };
}

// ---------- grids -> canvases ----------

/** Pixel grid of one drawn frame: baseDir is one of S, SE, E, NE, N; anim 'idle' | 'walk'; f = frame index. */
export function buildFrameGrid(pal, baseDir, anim, f) {
  return pal.kind === 'hostage' ? buildHostageGrid(pal, baseDir, anim, f) : buildSoldierGrid(pal, baseDir, anim, f);
}

/**
 * Pixel grid of an action frame (P13d): anim 'reload' (f 0..2, mag out / drop / in) or 'flinch' (f 0..1, head thrown back).
 * Only armed palettes have them; the hostage returns null (it keeps its idle frames).
 */
export function buildActionGrid(pal, baseDir, anim, f) {
  return pal.kind === 'hostage' ? null : buildSoldierGrid(pal, baseDir, anim, f);
}

function gridCanvas(grid) {
  const { canvas, g } = makeCanvas(grid.w, grid.h);
  paintGrid(g, grid);
  return canvas;
}

function buildDirGrids(pal, baseDir) {
  const idle = [];
  const walk = [];
  for (let f = 0; f < IDLE_FRAMES; f++) idle.push(buildFrameGrid(pal, baseDir, 'idle', f));
  const walkCount = pal.kind === 'hostage' ? IDLE_FRAMES : WALK_FRAMES;
  for (let f = 0; f < walkCount; f++) walk.push(buildFrameGrid(pal, baseDir, 'walk', f));
  return { idle, walk };
}

const mapFrames = (frames, fn) => ({ idle: frames.idle.map(fn), walk: frames.walk.map(fn) });

/**
 * All 8 directions of grids for a palette: grids[dir] = { idle: [grid], walk: [grid] }. Mirrored directions are flipped
 * copies of the drawn ones. Pure (no DOM).
 */
export function buildSheetGrids(pal) {
  const bases = new Map();
  for (const b of BASE_DIRS) bases.set(b, buildDirGrids(pal, b));
  return Array.from({ length: 8 }, (_, dir) => {
    const { base, flip } = dirMirror(dir);
    return flip ? mapFrames(bases.get(base), flipGrid) : bases.get(base);
  });
}

/**
 * Build (uncached) the sheet for one palette + camo variant: sheet.frames[dir].idle[0..1] / .walk[0..3] (dir 0..7), sheet.dead.
 * Anchor: frame pixel (sheet.ax, sheet.ay) is the actor's feet. Prefer getCharacterSheet (cached).
 */
export function buildCharacterSheet(paletteName, variant = 0) {
  const pal = getPalette(paletteName, variant);
  const frames = buildSheetGrids(pal).map((set) => mapFrames(set, gridCanvas));
  return {
    name: paletteName, variant: pal.variant, pal, extra: new Map(), w: FRAME_W, h: FRAME_H, ax: ANCHOR_X, ay: ANCHOR_Y, frames,
    dead: gridCanvas(buildDeadGrid(pal)), deadW: DEAD_W, deadH: DEAD_H, deadAx: DEAD_AX, deadAy: DEAD_AY,
  };
}

const sheetCache = new Map();
/** Cached sheet: at most CAMO_VARIANTS per palette are ever built. */
export function getCharacterSheet(paletteName, variant = 0) {
  const v = ((variant % CAMO_VARIANTS) + CAMO_VARIANTS) % CAMO_VARIANTS;
  const k = `${paletteName}:${v}`;
  let s = sheetCache.get(k);
  if (!s) sheetCache.set(k, (s = buildCharacterSheet(paletteName, v)));
  return s;
}

/** Pick a frame: idle uses t in seconds (0.5 s per frame); walk uses t in seconds at WALK_FPS. */
export function getFrame(sheet, dir, anim, t) {
  const set = sheet.frames[((dir % 8) + 8) % 8];
  const list = anim === 'walk' ? set.walk : set.idle;
  const rate = anim === 'walk' ? WALK_FPS : 1 / IDLE_FRAME_SEC;
  const i = Math.floor(Math.max(0, t) * rate) % list.length;
  return list[i];
}

/** Number of frames of an action anim ('reload' | 'flinch'). */
export const actionFrameCount = (anim) => (anim === 'reload' ? RELOAD_FRAMES : FLINCH_FRAMES);

/**
 * Lazily built, cached canvas of an action frame for one direction (mirrored directions flip the drawn one). At most
 * 8 dirs x (RELOAD_FRAMES + FLINCH_FRAMES) per sheet, and only the ones that were actually shown. Hostages fall back to idle.
 */
export function getActionFrame(sheet, dir, anim, f) {
  const d = ((dir % 8) + 8) % 8;
  const i = Math.max(0, Math.min(actionFrameCount(anim) - 1, f | 0));
  const key = `${d}:${anim}:${i}`;
  let c = sheet.extra.get(key);
  if (c) return c;
  const { base, flip } = dirMirror(d);
  const grid = buildActionGrid(sheet.pal, base, anim, i);
  c = grid ? gridCanvas(flip ? flipGrid(grid) : grid) : sheet.frames[d].idle[0];
  sheet.extra.set(key, c);
  return c;
}

// ---------- portraits ----------

const portraitCache = new Map();
const headCache = new Map();
const cacheKey = (name, variant) => `${name}:${((variant % CAMO_VARIANTS) + CAMO_VARIANTS) % CAMO_VARIANTS}`;

/** Portrait grid (PORTRAIT_W x PORTRAIT_H). Pure. */
export function buildPortrait(paletteName, variant = 0) {
  return buildPortraitGrid(getPalette(paletteName, variant));
}

/** Cached portrait canvas, PORTRAIT_W x PORTRAIT_H art px (draw it scaled by an integer with smoothing off). */
export function getPortrait(paletteName, variant = 0) {
  const k = cacheKey(paletteName, variant);
  let c = portraitCache.get(k);
  if (!c) portraitCache.set(k, (c = gridCanvas(buildPortrait(paletteName, variant))));
  return c;
}

/** 2:1 reduction of a grid region; each 2x2 block keeps the outline if it dominates, else its most common colour. */
export function downsample2(grid, x0, y0, w, h, outline) {
  const out = createGrid(w >> 1, h >> 1);
  for (let y = 0; y < out.h; y++) {
    for (let x = 0; x < out.w; x++) {
      const counts = new Map();
      let n = 0;
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < 2; i++) {
          const c = grid.px[(y0 + y * 2 + j) * grid.w + x0 + x * 2 + i];
          if (c) { counts.set(c, (counts.get(c) ?? 0) + 1); n++; }
        }
      }
      if (!n) continue;
      if ((counts.get(outline) ?? 0) >= 2) { out.px[y * out.w + x] = outline; continue; }
      let best = null;
      for (const [c, k] of counts) if (c !== outline && (!best || k > counts.get(best))) best = c;
      out.px[y * out.w + x] = best ?? outline;
    }
  }
  return out;
}

/** Cached HEAD_ICON_W x HEAD_ICON_H head crop of the portrait (2:1 reduction) for the HUD team cards. */
export function getHeadIcon(paletteName, variant = 0) {
  const k = cacheKey(paletteName, variant);
  let c = headCache.get(k);
  if (!c) {
    const grid = downsample2(buildPortrait(paletteName, variant), HEAD_CROP.x, HEAD_CROP.y, HEAD_CROP.w, HEAD_CROP.h, OUTLINE);
    headCache.set(k, (c = gridCanvas(grid)));
  }
  return c;
}
