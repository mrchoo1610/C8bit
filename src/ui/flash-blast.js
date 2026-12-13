// Flashbang detonation look (UI only, art px). Pure timeline + shapes; the renderer draws them and spawns the
// particles (sparks, canister debris, lingering smoke). No DOM.

export const BLAST_FLASH_TTL = 0.6; // s: core flash, star rays and shockwave rings
export const SCORCH_CAP = 8;

const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (k) => Math.max(0, Math.min(1, k));

/**
 * Shape of the blast at time t (s since detonation):
 * coreR = radius of the white-hot core, rays = length of the 8 star rays (0 = none), coreColor,
 * rings = [{ r, a }] expanding shockwave rings with alpha, light = 0..1 strength of the fog-lighting glow.
 */
export function blastShape(t) {
  const k = clamp01(t / BLAST_FLASH_TTL);
  const pop = clamp01(t / 0.06); // first 60 ms: the core blows up
  const coreR = t < 0.06 ? Math.round(lerp(6, 14, pop)) : Math.max(0, Math.round(lerp(14, 0, clamp01((t - 0.06) / 0.3))));
  const rays = t < 0.22 ? Math.round(lerp(18, 28, clamp01(t / 0.22)) * (1 - clamp01((t - 0.1) / 0.12))) : 0;
  const coreColor = t < 0.08 ? '#ffffff' : t < 0.18 ? '#fffbe0' : '#cfe6ff';
  const rings = [];
  if (k < 1) {
    rings.push({ r: Math.round(lerp(6, 64, Math.sqrt(k))), a: 0.9 * (1 - k) });
    if (k > 0.12) rings.push({ r: Math.round(lerp(4, 44, Math.sqrt((k - 0.12) / 0.88))), a: 0.6 * (1 - k) });
  }
  return { coreR, rays, coreColor, rings, light: 1 - k };
}

/** Pixels of an 8-way star ray set of length len: calls emit(dx, dy, hot) (hot = near the centre). */
export function forEachRay(len, emit) {
  if (len <= 0) return;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  for (const [dx, dy] of dirs) {
    const n = dx && dy ? Math.round(len * 0.6) : len; // diagonals shorter
    for (let s = 1; s <= n; s++) emit(dx * s, dy * s, s < n * 0.5);
  }
}

// deterministic 0..1 noise
function rnd(seed, i) {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

/** Scorch mark left on the floor: irregular dark disc + soot specks. Calls emit(dx, dy, shade 0 dark..2 light). */
export function forEachScorchPixel(seed, emit) {
  const R = 5;
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R - 2; dx <= R + 2; dx++) {
      const d = Math.hypot(dx / 1.4, dy); // flattened for the 3/4 floor
      const edge = R - 1 + rnd(seed, (dy + 9) * 31 + dx + 9) * 2;
      if (d < edge * 0.45) emit(dx, dy, 0);
      else if (d < edge) emit(dx, dy, 1);
      else if (d < edge + 2 && rnd(seed, 900 + (dy + 9) * 31 + dx) > 0.75) emit(dx, dy, 2);
    }
  }
}

/** Radial velocity for particle i of n (evenly spread + jitter). r = 0..1 random. */
export function radialVelocity(i, n, speed, r) {
  const a = (i / n) * Math.PI * 2 + (r - 0.5) * 0.5;
  const sp = speed * (0.6 + r * 0.8);
  return { vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 }; // flatter vertically (3/4 floor)
}
