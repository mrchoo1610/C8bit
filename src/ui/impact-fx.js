// Wall-impact bursts (UI only, art px): a 3-frame pixel flash where a bullet strikes a wall, plus the spark fan
// direction (bounces back toward the shooter). Fixed pool, oldest evicted. Pure: no DOM.

export const IMPACT_CAP = 24;
export const IMPACT_TTL = 0.12; // s for the whole 3-frame flash
export const IMPACT_FRAMES = 3;

/** Flash pixels per frame, as [dx, dy, colorIndex] around the impact point (0 = hot core, 1 = orange, 2 = smoke grey). */
export const IMPACT_SHAPES = [
  // frame 0: small white-hot cross
  [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [-2, 0, 1], [2, 0, 1], [0, -2, 1], [0, 2, 1]],
  // frame 1: bigger orange star with diagonal rays
  [[0, 0, 0], [-1, 0, 1], [1, 0, 1], [0, -1, 1], [0, 1, 1], [-3, 0, 1], [3, 0, 1], [0, -3, 1], [0, 3, 1],
    [-2, -2, 1], [2, -2, 1], [-2, 2, 1], [2, 2, 1], [-2, 0, 2], [2, 0, 2], [0, -2, 2], [0, 2, 2]],
  // frame 2: dying embers / smoke ring
  [[-1, -1, 2], [1, -1, 2], [-1, 1, 2], [1, 1, 2], [-3, -1, 2], [3, 1, 2], [0, -3, 2], [0, 0, 1]],
];
export const IMPACT_COLORS = ['#fff6d8', '#ffab3d', '#8f8a80'];

export function createImpacts(cap = IMPACT_CAP) {
  const items = [];
  for (let i = 0; i < cap; i++) items.push({ ttl: 0, x: 0, y: 0, back: 0 });
  return { items, next: 0, cap };
}

/** angle = bullet travel angle (rad); sparks fly back along angle + PI. */
export function addImpact(im, x, y, angle) {
  const p = im.items[im.next];
  im.next = (im.next + 1) % im.cap;
  p.ttl = IMPACT_TTL;
  p.x = x;
  p.y = y;
  p.back = angle + Math.PI;
  return p;
}

export function tickImpacts(im, dt) {
  for (const p of im.items) if (p.ttl > 0) p.ttl = Math.max(0, p.ttl - dt);
}

export function clearImpacts(im) {
  for (const p of im.items) p.ttl = 0;
  im.next = 0;
}

/** Current flash frame 0..2, or -1 when finished. */
export function impactFrame(p) {
  if (p.ttl <= 0) return -1;
  const k = 1 - p.ttl / IMPACT_TTL;
  return Math.min(IMPACT_FRAMES - 1, Math.floor(k * IMPACT_FRAMES));
}

/** Spark velocity for spark i of n: a fan of ±70° around the bounce-back direction. r = 0..1 random. */
export function sparkVelocity(back, i, n, speed, r) {
  const spread = (70 * Math.PI) / 180;
  const a = back + (n > 1 ? (i / (n - 1) - 0.5) * 2 * spread : 0) + (r - 0.5) * 0.3;
  const sp = speed * (0.6 + r * 0.7);
  return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp };
}
