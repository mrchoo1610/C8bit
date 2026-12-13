// Blood on hits (UI only, art px): spray direction helpers and floor splats that land a moment after the hit,
// darken as they dry and stay for the rest of the floor. Fixed pool (oldest evicted). Pure: no DOM.

export const SPLAT_CAP = 96;
export const DRY_TIME = 1.2; // s from fresh red to dried dark red
export const BLOOD_FRESH = ['#b3262a', '#8f1c20', '#d23a3a'];
export const BLOOD_DRY = ['#5a1416', '#4a1012', '#6c1a1c'];

// small seeded pixel blobs (dx, dy) by size class
const BLOBS = [
  [[0, 0], [1, 0], [0, 1]],
  [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]],
  [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [2, 0], [-2, 1], [1, -1], [2, 1], [0, 2]],
];

export function createSplats(cap = SPLAT_CAP) {
  const items = [];
  for (let i = 0; i < cap; i++) items.push({ live: false, x: 0, y: 0, size: 0, delay: 0, age: 0, seed: 0 });
  return { items, next: 0, cap };
}

/** Queue a floor splat at (x,y) that lands after `delay` s. size 0..2. */
export function addSplat(sp, x, y, size, delay = 0, seed = 0) {
  const s = sp.items[sp.next];
  sp.next = (sp.next + 1) % sp.cap;
  s.live = true;
  s.x = x; s.y = y;
  s.size = Math.max(0, Math.min(BLOBS.length - 1, size | 0));
  s.delay = delay;
  s.age = 0;
  s.seed = seed >>> 0;
  return s;
}

export function tickSplats(sp, dt) {
  for (const s of sp.items) if (s.live) s.age += dt;
}

export function clearSplats(sp) {
  for (const s of sp.items) s.live = false;
  sp.next = 0;
}

export const splatLanded = (s) => s.live && s.age >= s.delay;

/** 0 = fresh, 1 = fully dried. */
export const splatDryness = (s) => Math.max(0, Math.min(1, (s.age - s.delay) / DRY_TIME));

/** Calls emit(x, y, color) for each pixel of a landed splat. */
export function forEachSplatPixel(s, emit) {
  if (!splatLanded(s)) return;
  const dry = splatDryness(s) >= 0.5;
  const pal = dry ? BLOOD_DRY : BLOOD_FRESH;
  const blob = BLOBS[s.size];
  for (let i = 0; i < blob.length; i++) {
    const [dx, dy] = blob[i];
    emit(s.x + dx, s.y + dy, pal[(s.seed + i) % pal.length]);
  }
}

/**
 * Droplet velocity for droplet i of n, sprayed forward along the bullet (exit wound, cone ±35°),
 * or backward (entry, `back` true, cone ±50°, slower). r = 0..1 random.
 */
export function sprayVelocity(angle, i, n, speed, r, back = false) {
  const cone = ((back ? 50 : 35) * Math.PI) / 180;
  const base = back ? angle + Math.PI : angle;
  const a = base + (n > 1 ? (i / (n - 1) - 0.5) * 2 * cone : 0) + (r - 0.5) * 0.25;
  const sp = speed * (back ? 0.45 : 1) * (0.55 + r * 0.8);
  return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp };
}

/** Where a droplet with that velocity lands on the floor after `t` s (flat ground, no gravity sideways). */
export const landingPoint = (x, y, vx, vy, t) => ({ x: x + vx * t, y: y + vy * t });
