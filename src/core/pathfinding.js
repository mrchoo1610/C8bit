// Grid A* (8 directions, octile heuristic, no diagonal corner cutting). Pure.
import { TILE } from './constants.js';
import { TUNING } from './tuning.js';

const SQRT2 = Math.SQRT2;
const DIRS = [
  [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1],
];

/** Walkable for pathing; closed doors count when allowDoors (the AI opens them on arrival). */
export function pathWalkable(grid, x, y, allowDoors = true) {
  return grid.isWalkable(x, y) || (allowDoors && grid.get(x, y) === TILE.DOOR_CLOSED);
}

const octile = (dx, dy) => {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return Math.max(ax, ay) + (SQRT2 - 1) * Math.min(ax, ay);
};

/** Binary min-heap of node indices ordered by f (ties: larger g first). */
function createHeap(f, g) {
  const a = [];
  const less = (i, j) => f[i] < f[j] || (f[i] === f[j] && g[i] > g[j]);
  return {
    get size() { return a.length; },
    push(n) {
      a.push(n);
      let i = a.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (!less(a[i], a[p])) break;
        [a[i], a[p]] = [a[p], a[i]];
        i = p;
      }
    },
    pop() {
      const top = a[0];
      const last = a.pop();
      if (a.length > 0) {
        a[0] = last;
        let i = 0;
        for (;;) {
          const l = 2 * i + 1;
          const r = l + 1;
          let m = i;
          if (l < a.length && less(a[l], a[m])) m = l;
          if (r < a.length && less(a[r], a[m])) m = r;
          if (m === i) break;
          [a[i], a[m]] = [a[m], a[i]];
          i = m;
        }
      }
      return top;
    },
  };
}

function reconstruct(parent, w, goal, start) {
  const path = [];
  for (let n = goal; n !== start; n = parent[n]) path.push({ x: n % w, y: (n / w) | 0 });
  return path.reverse();
}

/**
 * Shortest tile path from (sx,sy) to (tx,ty), excluding the start tile.
 * Returns [] when start == target, null when unreachable, blocked target or maxNodes exceeded.
 */
export function findPath(grid, sx, sy, tx, ty, { allowDoors = true, maxNodes = 4000 } = {}) {
  if (!pathWalkable(grid, tx, ty, allowDoors)) return null;
  if (sx === tx && sy === ty) return [];
  const w = grid.w;
  const size = w * grid.h;
  const g = new Float32Array(size).fill(Infinity);
  const f = new Float32Array(size);
  const parent = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);
  const heap = createHeap(f, g);
  const fire = grid.fireMask; // P14c: burning tiles cost fireTileCost times more
  const start = sx + sy * w;
  const goal = tx + ty * w;
  g[start] = 0;
  f[start] = octile(tx - sx, ty - sy);
  heap.push(start);
  let expanded = 0;
  while (heap.size > 0) {
    const cur = heap.pop();
    if (closed[cur]) continue;
    if (cur === goal) return reconstruct(parent, w, goal, start);
    closed[cur] = 1;
    if (++expanded > maxNodes) return null;
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (!grid.inBounds(nx, ny) || !pathWalkable(grid, nx, ny, allowDoors)) continue;
      if (dx !== 0 && dy !== 0 && !(pathWalkable(grid, cx + dx, cy, allowDoors) && pathWalkable(grid, cx, cy + dy, allowDoors))) continue;
      const ni = nx + ny * w;
      if (closed[ni]) continue;
      const ng = g[cur] + (dx !== 0 && dy !== 0 ? SQRT2 : 1) * (fire && fire[ni] ? TUNING.fireTileCost : 1);
      if (ng >= g[ni]) continue;
      g[ni] = ng;
      f[ni] = ng + octile(tx - nx, ty - ny);
      parent[ni] = cur;
      heap.push(ni);
    }
  }
  return null;
}

/** Nearest walkable tile to (x,y) by ring search (the tile itself when walkable), or null within maxRadius. */
export function nearestWalkable(grid, x, y, { allowDoors = true, maxRadius = 8 } = {}) {
  if (pathWalkable(grid, x, y, allowDoors)) return { x, y };
  for (let r = 1; r <= maxRadius; r++) {
    let best = null;
    let bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (!grid.inBounds(x + dx, y + dy) || !pathWalkable(grid, x + dx, y + dy, allowDoors)) continue;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = { x: x + dx, y: y + dy }; }
      }
    }
    if (best) return best;
  }
  return null;
}
