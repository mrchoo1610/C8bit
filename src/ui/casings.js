// Ejected brass casings in flight (UI only). Art px: x, y = ground position, h = height above the ground.
// A casing flies out, lands, bounces once (tiny hop) and settles; settled casings are handed to a sink (the floor buffer).
export const CASING_FLYING_MAX = 40;
const GRAVITY = 220;
const BOUNCE_KEEP = 0.3; // vertical speed kept on the first landing
const SLIDE_KEEP = 0.4; // horizontal speed kept on the first landing

export function createFlyingCasings() {
  return { list: [] };
}

/** Eject a casing from (x, y) (art px) to the side opposite the aim. r1..r3 are random numbers in [0, 1). */
export function ejectCasing(fc, x, y, angle, r1, r2, r3) {
  if (fc.list.length >= CASING_FLYING_MAX) return null;
  const side = Math.cos(angle ?? 0) >= 0 ? -1 : 1;
  const c = { x, y, h: 9, vx: side * (14 + r1 * 22), vh: 30 + r2 * 25, v: Math.floor(r3 * 4), bounces: 0 };
  fc.list.push(c);
  return c;
}

/** Advance one casing; returns true when it has settled. */
export function stepCasing(c, dt) {
  c.x += c.vx * dt;
  c.h += c.vh * dt;
  c.vh -= GRAVITY * dt;
  if (c.h > 0) return false;
  if (c.bounces === 0) {
    c.bounces = 1;
    c.h = 0;
    c.vh = Math.abs(c.vh) * BOUNCE_KEEP;
    c.vx *= SLIDE_KEEP;
    return false;
  }
  c.h = 0;
  return true;
}

/** Step all casings; settled ones are passed to sink.add({ x, y, v }) (rounded to whole px) and removed in place. */
export function stepCasings(fc, dt, sink) {
  const list = fc.list;
  for (let i = list.length - 1; i >= 0; i--) {
    const c = list[i];
    if (!stepCasing(c, dt)) continue;
    sink.add({ x: Math.round(c.x), y: Math.round(c.y), v: c.v });
    list[i] = list[list.length - 1];
    list.pop();
  }
}
