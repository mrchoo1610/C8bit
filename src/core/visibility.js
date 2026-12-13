// Field of view: recursive shadowcasting (8 octants) + radius + flashlight cone. Pure: no DOM.
// Spec: docs/specs/05-visibility-fog.md
import { MAP_W, TILE_SIZE } from './constants.js';

export const PLAYER_VIEW = Object.freeze({ radius: 7, coneRadius: 14, coneHalfAngle: (30 * Math.PI) / 180 });
export const MATE_VIEW = Object.freeze({ radius: 5, coneRadius: 10, coneHalfAngle: (25 * Math.PI) / 180 });

const B_CENTER = 255; // brightness at the viewer
const B_EDGE = 90; // brightness at the edge of the 360 radius
const B_CONE_NEAR = 215; // brightness of the cone near the viewer
const B_CONE_FAR = 70; // brightness at the far end of the cone
const WALL_FACTOR = 0.9; // walls lit by an adjacent visible floor tile

// Octant transforms: [xx, xy, yx, yy]
const OCTANTS = [
  [1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 0], [-1, 0, 0, 1],
  [-1, 0, 0, -1], [0, -1, -1, 0], [0, 1, -1, 0], [1, 0, 0, -1],
];

/** Viewer from an actor-like {x,y,angle} (world px). kind: PLAYER_VIEW or MATE_VIEW. */
export function makeViewer(actor, kind = PLAYER_VIEW) {
  return { x: actor.x, y: actor.y, angle: actor.angle ?? 0, radius: kind.radius, coneRadius: kind.coneRadius, coneHalfAngle: kind.coneHalfAngle };
}

const wrapAngle = (a) => {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
};

/** Brightness (0..255) of a tile at offset (dx,dy) tiles from viewer v, or 0 when outside radius and cone. */
function brightnessAt(v, dx, dy) {
  const d = Math.hypot(dx, dy);
  if (d === 0) return B_CENTER;
  let b = 0;
  if (d <= v.radius) b = B_CENTER - (B_CENTER - B_EDGE) * (d / v.radius);
  if (d <= v.coneRadius) {
    const da = Math.abs(wrapAngle(Math.atan2(dy, dx) - v.angle));
    if (da <= v.coneHalfAngle) {
      const side = 1 - 0.3 * (da / v.coneHalfAngle) ** 2;
      b = Math.max(b, (B_CONE_NEAR - (B_CONE_NEAR - B_CONE_FAR) * (d / v.coneRadius)) * side);
    }
  }
  return b;
}

function markTile(ctx, x, y) {
  if (x < 0 || y < 0 || x >= ctx.w || y >= ctx.h) return;
  const b = brightnessAt(ctx.v, x - ctx.cx, y - ctx.cy);
  if (b <= 0) return;
  const i = y * ctx.w + x;
  const bi = Math.round(b);
  if (bi > ctx.out[i]) ctx.out[i] = bi;
}

function castLight(ctx, row, start, end, t) {
  if (start < end) return;
  const [xx, xy, yx, yy] = t;
  const r2 = ctx.range * ctx.range;
  let s = start;
  for (let j = row; j <= ctx.range; j++) {
    let dx = -j - 1;
    const dy = -j;
    let blocked = false;
    let newStart = s;
    while (dx <= 0) {
      dx++;
      const X = ctx.cx + dx * xx + dy * xy;
      const Y = ctx.cy + dx * yx + dy * yy;
      const lSlope = (dx - 0.5) / (dy + 0.5);
      const rSlope = (dx + 0.5) / (dy - 0.5);
      if (s < rSlope) continue;
      if (end > lSlope) break;
      if (dx * dx + dy * dy <= r2) markTile(ctx, X, Y);
      const solid = ctx.grid.blocksSight(X, Y) || (ctx.cloud !== null && ctx.grid.inBounds(X, Y) && ctx.cloud[Y * ctx.w + X] === 1);
      if (blocked) {
        if (solid) {
          newStart = rSlope;
          continue;
        }
        blocked = false;
        s = newStart;
      } else if (solid && j < ctx.range) {
        blocked = true;
        castLight(ctx, j + 1, s, lSlope, t);
        newStart = rSlope;
      }
    }
    if (blocked) break;
  }
}

function castViewer(grid, v, out) {
  const cx = Math.floor(v.x / TILE_SIZE);
  const cy = Math.floor(v.y / TILE_SIZE);
  const ctx = { grid, out, w: grid.w, h: grid.h, v, cloud: grid.cloudMask ?? null, cx: 0, cy: 0, range: Math.ceil(Math.max(v.radius, v.coneRadius)) };
  ctx.cx = cx;
  ctx.cy = cy;
  markTile(ctx, cx, cy);
  for (const t of OCTANTS) castLight(ctx, 1, 1, 0, t);
}

/** Walls/closed doors next to a visible non-blocking tile are visible too, so they get drawn. */
function revealAdjacentWalls(grid, out) {
  const { w, h } = grid;
  const add = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const b = out[y * w + x];
      if (b === 0 || grid.blocksSight(x, y)) continue;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!grid.inBounds(nx, ny) || !grid.blocksSight(nx, ny)) continue;
          add.push(ny * w + nx, Math.round(b * WALL_FACTOR));
        }
      }
    }
  }
  for (let k = 0; k < add.length; k += 2) if (add[k + 1] > out[add[k]]) out[add[k]] = add[k + 1];
}

/**
 * Fill `out` (Uint8Array w*h) with per-tile brightness 0..255 (0 = not visible).
 * viewers: [{ x, y (world px), angle (rad), radius, coneRadius (tiles), coneHalfAngle (rad) }]
 */
export function computeVisible(grid, viewers, out) {
  out.fill(0);
  for (const v of viewers) castViewer(grid, v, out);
  revealAdjacentWalls(grid, out);
  return out;
}

/** Mark every currently visible tile as explored. */
export function updateExplored(explored, visible) {
  for (let i = 0; i < visible.length; i++) if (visible[i] > 0) explored[i] = 1;
}

/** Tile visibility helpers shared by core and ui. */
export function tileVisibleIn(visible, tx, ty, w = MAP_W) {
  return tx >= 0 && ty >= 0 && tx < w && ty * w + tx < visible.length && visible[ty * w + tx] > 0;
}
