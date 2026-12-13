// Lighting helpers (UI only, pure): muzzle light tile selection, lamp / screen glow list with viewport culling, and the
// radial dither pattern used by the cached light sprites. Lights only ever brighten tiles the player has already seen
// (explored or currently visible); they never write to the visibility arrays and never reveal anything new.
import { TILE } from '../core/constants.js';
import { COVER_LIFT } from './pixel/props/prop-grid.js';
import { WALL_H } from './pixel/props/wall-h.js';

export const MUZZLE_RADIUS = 3; // tiles
export const MUZZLE_LIGHT_SEC = 0.05;
export const MAX_MUZZLE_LIGHTS = 6; // simultaneous muzzle lights drawn
export const GLOW_CAP = 24; // glows drawn per frame
export const VISIBLE_DIM = 0.5; // already-lit tiles get half the boost; dim (explored) tiles the full boost
const TILE_PX = 16;

// ---------- muzzle light ----------

/** Reusable result buffer for lightTiles: n entries of (tx, ty, k). */
export function createLightTiles(radius = MUZZLE_RADIUS) {
  const cap = (2 * radius + 1) ** 2;
  return { n: 0, tx: new Int16Array(cap), ty: new Int16Array(cap), k: new Float32Array(cap) };
}

/** True when no solid tile lies strictly between (x0, y0) and (x1, y1) on a grid line (cheap stepping, no allocation). */
export function lineClear(solid, x0, y0, x1, y1) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const n = Math.max(Math.abs(dx), Math.abs(dy));
  for (let s = 1; s < n; s++) {
    if (solid(Math.round(x0 + (dx * s) / n), Math.round(y0 + (dy * s) / n))) return false;
  }
  return true;
}

/**
 * Tiles lit by a muzzle flash at tile (cx, cy): within `radius`, seen before (visible[i] > 0 or explored[i]) and in line
 * of sight (a wall between blocks the light). k = boost factor (VISIBLE_DIM when the tile is visible, 1 when only explored).
 * Reads the arrays, never writes them. Fills `out` and returns its count.
 */
export function lightTiles(visible, explored, solid, w, h, cx, cy, radius, out) {
  let n = 0;
  for (let ty = cy - radius; ty <= cy + radius; ty++) {
    for (let tx = cx - radius; tx <= cx + radius; tx++) {
      if (tx < 0 || ty < 0 || tx >= w || ty >= h) continue;
      if (Math.hypot(tx - cx, ty - cy) > radius + 0.5) continue;
      const i = ty * w + tx;
      const seen = visible[i] > 0;
      if (!seen && !explored[i]) continue; // unseen tiles stay dark
      if (!lineClear(solid, cx, cy, tx, ty)) continue;
      out.tx[n] = tx;
      out.ty[n] = ty;
      out.k[n] = seen ? VISIBLE_DIM : 1;
      n++;
    }
  }
  out.n = n;
  return n;
}

// ---------- radial dither (cached sprites are built from this) ----------

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Alpha (0..255) of a stepped, ordered-dither radial falloff pixel at offset (dx, dy) from the centre, radius r px. */
export function radialAlpha(dx, dy, r, x, y, steps = 5) {
  const d = Math.hypot(dx, dy) / r;
  if (d >= 1) return 0;
  const v = (1 - d) * (1 - d); // soft falloff
  const q = Math.floor(v * steps + (BAYER4[(y & 3) * 4 + (x & 3)] + 0.5) / 16) / steps;
  return Math.round(Math.min(1, q) * 255);
}

// ---------- lamp / screen glows ----------

export const GLOW_KINDS = Object.freeze({
  monitor: { rgb: [88, 166, 220], r: 9, alpha: 0.5 },
  amber: { rgb: [230, 178, 74], r: 10, alpha: 0.5 },
  exit: { rgb: [74, 255, 138], r: 9, alpha: 0.55 },
});

/**
 * Glow sources of a floor from its decor: lit desk monitors (blue), reception terminals (amber) and EXIT signs (green).
 * Each entry: { x, y (art px of the light centre), tx, ty (tile that must have been seen), kind, phase }. Deterministic.
 */
export function buildGlows(decor, grid) {
  const out = [];
  for (const [i, p] of decor.props) {
    if (!p.on) continue;
    const tx = i % decor.w;
    const ty = (i / decor.w) | 0;
    if (p.kind === 'desk') {
      const mx = 5 + (p.side === 'r' ? 2 : p.side === 'l' ? -1 : 0);
      const top = p.partition ? 4 : 2;
      out.push({ x: tx * TILE_PX + mx + 3, y: ty * TILE_PX - COVER_LIFT + 1 + top + 2, tx, ty, kind: 'monitor', phase: (tx * 7 + ty * 13) % 17 });
    } else if (p.kind === 'reception') {
      out.push({ x: tx * TILE_PX + 8, y: ty * TILE_PX - COVER_LIFT + 1 + 5, tx, ty, kind: 'amber', phase: (tx * 5 + ty * 11) % 19 });
    }
  }
  for (const [i, style] of decor.doors) {
    if (style !== 'exit') continue;
    const tx = i % decor.w;
    const ty = (i / decor.w) | 0;
    if (grid && grid.get(tx, ty) !== TILE.DOOR_CLOSED && grid.get(tx, ty) !== TILE.DOOR_OPEN) continue;
    out.push({ x: tx * TILE_PX + 8, y: ty * TILE_PX + TILE_PX - WALL_H + 2, tx, ty, kind: 'exit', phase: (tx * 3 + ty) % 23 });
  }
  return out;
}

/** Glows whose light reaches the view rect (art px origin ox, oy, size w x h), at most `cap`; fills `out` (length reset). */
export function cullGlows(list, ox, oy, w, h, cap, out) {
  out.length = 0;
  for (let i = 0; i < list.length && out.length < cap; i++) {
    const g = list[i];
    const r = GLOW_KINDS[g.kind].r;
    if (g.x + r < ox || g.x - r > ox + w || g.y + r < oy || g.y - r > oy + h) continue;
    out.push(g);
  }
  return out.length;
}

/** Slow, slight pulse: deterministic, 0.88..1.0 of the base alpha. */
export const glowPulse = (phase, clock) => 0.94 + 0.06 * Math.sin(clock * 2.2 + phase);
