// Dynamic bullet holes on walls / cover (UI only): a capped ring buffer fed from 'impact' events, plus the pure
// function that maps an impact point to a visible spot on the tile mass it hit.
import { HOLE_CAP } from './decor.js';
import { tileHeight } from './pixel/props/tile-height.js';

const WU = 2; // world units per art px

/** Ring buffer: add() overwrites the oldest entry once `cap` is reached. list() returns oldest -> newest. */
export function createHoleBuffer(cap = HOLE_CAP) {
  const items = [];
  let head = 0;
  return {
    cap,
    add(h) {
      if (items.length < cap) items.push(h);
      else { items[head] = h; head = (head + 1) % cap; }
    },
    list() { return items.length < cap ? items.slice() : [...items.slice(head), ...items.slice(0, head)]; },
    clear() { items.length = 0; head = 0; },
    get size() { return items.length; },
  };
}

function nearestMass(grid, tx, ty, wx, wy) {
  let best = null;
  for (const [dx, dy] of [[0, 0], [0, 1], [1, 0], [-1, 0], [0, -1]]) {
    const x = tx + dx;
    const y = ty + dy;
    if (tileHeight(grid.get(x, y)) === 0) continue;
    const cx = Math.max(x * 32, Math.min(wx, x * 32 + 31));
    const cy = Math.max(y * 32, Math.min(wy, y * 32 + 31));
    const dist = Math.hypot(cx - wx, cy - wy);
    if (!best || dist < best.dist) best = { x, y, dist };
  }
  return best;
}

/**
 * Where a bullet that struck world point (wx, wy) leaves a hole: { tx, ty, x, y, v } with x, y in absolute art px
 * (the centre of the 3x3 mark). Holes go on the front face when it is visible, otherwise on the cap. null if no mass is near.
 */
export function locateHole(grid, wx, wy, salt = 0) {
  const t = nearestMass(grid, Math.floor(wx / 32), Math.floor(wy / 32), wx, wy);
  if (!t) return null;
  const h = tileHeight(grid.get(t.x, t.y));
  const v = (Math.imul(Math.floor(wx) + 31 * Math.floor(wy), 2654435761) ^ salt) >>> 28; // 0..15
  const ax = Math.max(t.x * 16 + 2, Math.min(Math.round(wx / WU), t.x * 16 + 13));
  const faceVisible = tileHeight(grid.get(t.x, t.y + 1)) < h;
  const dy = t.y * 16;
  const y = faceVisible ? dy + 16 - Math.max(3, h - 4) + (v % 3) : dy - h + Math.max(2, Math.min(13, Math.round(wy / WU) - dy));
  return { tx: t.x, ty: t.y, x: ax, y, v: v & 3 };
}
