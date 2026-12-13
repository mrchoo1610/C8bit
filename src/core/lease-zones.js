// Lease-zone fit-out (cellular / open plan) in a zone-local frame:
// u runs along the facade, v runs from the facade (0) toward the ring/hall (depth-1).
import { MAP_H, MAP_W, TILE } from './constants.js';
import { addDoor, middleFirst, splitWidths, tryPlaceBlocking } from './floor-utils.js';

const RING = 2;
const DIRS = { N: { x: 0, y: 1 }, S: { x: 0, y: -1 }, W: { x: 1, y: 0 }, E: { x: -1, y: 0 } };

/** Four lease zones around the ring: N and S span the full width, W and E the middle rows. */
export function leaseZones(sk) {
  const { x, y, w, h } = sk.core;
  const x1 = x + w - 1;
  const y1 = y + h - 1;
  return [
    { side: 'N', x: 1, y: 1, w: MAP_W - 2, h: y - RING - 1 },
    { side: 'S', x: 1, y: y1 + RING + 1, w: MAP_W - 2, h: MAP_H - 2 - (y1 + RING) },
    { side: 'W', x: 1, y: y - RING, w: x - RING - 1, h: h + 2 * RING },
    { side: 'E', x: x1 + RING + 1, y: y - RING, w: MAP_W - 2 - (x1 + RING), h: h + 2 * RING },
  ];
}

function mapAt(zone, u, v) {
  switch (zone.side) {
    case 'N': return { x: zone.x + u, y: zone.y + v };
    case 'S': return { x: zone.x + u, y: zone.y + zone.h - 1 - v };
    case 'W': return { x: zone.x + v, y: zone.y + u };
    default: return { x: zone.x + zone.w - 1 - v, y: zone.y + u };
  }
}

/** Zone-local view of the grid. */
export function makeZone(grid, zone, columns) {
  const vert = zone.side === 'N' || zone.side === 'S';
  const len = vert ? zone.w : zone.h;
  const at = (u, v) => mapAt(zone, u, v);
  return {
    grid,
    columns,
    bounds: { x: zone.x, y: zone.y, w: zone.w, h: zone.h },
    side: zone.side,
    dir: DIRS[zone.side],
    depth: vert ? zone.h : zone.w,
    u0: vert ? 0 : 1,
    u1: vert ? len - 1 : len - 2,
    at,
    get: (u, v) => grid.get(at(u, v).x, at(u, v).y),
    set: (u, v, t) => grid.set(at(u, v).x, at(u, v).y, t),
    rect(u, v, lu, lv) {
      const a = at(u, v);
      const b = at(u + lu - 1, v + lv - 1);
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
    },
  };
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

function wallBox(z, ua, ub, depthV) {
  for (let v = 0; v <= depthV; v++) {
    z.set(ua - 1, v, TILE.WALL);
    z.set(ub + 1, v, TILE.WALL);
  }
  for (let u = ua - 1; u <= ub + 1; u++) z.set(u, depthV, TILE.WALL);
}

function doorFor(z, rng, ua, ub, v) {
  const cands = middleFirst(range(ua, ub)).map((u) => z.at(u, v));
  return addDoor(z.grid, rng, cands, z.dir, z.columns);
}

function scatterProps(z, rng, od, probe) {
  const n = rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const u = rng.int(z.u0, z.u1);
    const v = rng.int(od + 2, z.depth - 2);
    tryPlaceBlocking(z.grid, [z.at(u, v)], TILE.COVER, probe);
  }
}

/** Private offices along the facade + inner corridor strip. Returns rooms. */
export function genCellular(z, rng, opts = {}) {
  const od = opts.od ?? rng.int(4, 5);
  const execCorners = (opts.exec ?? true) && (z.side === 'N' || z.side === 'S');
  const names = opts.names ?? ['Office'];
  const total = z.u1 - z.u0 + 1;
  const widths = splitWidths(rng, total, execCorners ? rng.int(6, 7) : 0, execCorners ? rng.int(6, 7) : undefined);
  wallBox(z, z.u0, z.u1, od);
  const rooms = [];
  let u = z.u0;
  widths.forEach((w, i) => {
    if (i < widths.length - 1) for (let v = 0; v <= od; v++) z.set(u + w, v, TILE.WALL);
    doorFor(z, rng, u, u + w - 1, od);
    const corner = execCorners && (i === 0 || i === widths.length - 1);
    rooms.push({ ...z.rect(u, 0, w, od), name: corner ? 'Executive office' : rng.pick(names) });
    u += w + 1;
  });
  if (opts.probe) scatterProps(z, rng, od, opts.probe);
  return rooms;
}

function placeDesks(z, spans) {
  const blocked = (u, v) => spans.some((s) => u >= s.ua - 1 && u <= s.ub + 1 && v <= s.md + 1);
  for (let v = 1; v <= z.depth - 3; v += 3) {
    for (let u = z.u0 + 1; u + 1 <= z.u1 - 1; u += 3) {
      if (blocked(u, v) || blocked(u + 1, v)) continue;
      if (z.get(u, v) !== TILE.FLOOR || z.get(u + 1, v) !== TILE.FLOOR) continue;
      z.set(u, v, TILE.COVER);
      z.set(u + 1, v, TILE.COVER);
    }
  }
}

/** Open plan: desk rows + 1-2 meeting rooms at the zone ends. Returns rooms. */
export function genOpen(z, rng) {
  const rooms = [{ ...z.bounds, name: 'Open plan' }];
  const count = z.u1 - z.u0 + 1 >= 24 ? rng.int(1, 2) : 1;
  const spans = [];
  for (let i = 0; i < count; i++) {
    const mu = rng.int(5, 7);
    const md = rng.int(4, 5);
    const ua = i === 0 ? z.u0 : z.u1 - mu + 1;
    const ub = ua + mu - 1;
    wallBox(z, ua, ub, md);
    doorFor(z, rng, ua, ub, md);
    spans.push({ ua, ub, md });
    rooms.push({ ...z.rect(ua, 0, mu, md), name: rng.pick(['Meeting room', 'Conference room']) });
  }
  placeDesks(z, spans);
  return rooms;
}
