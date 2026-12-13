// Seeded camo blotches: layered value noise, quantised to the palette's 4 tones (dark olive, olive, ochre, brown).
// Pure and deterministic: the same (seed, x, y) always gives the same tone.

function hash2(seed, x, y) {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t) => t * t * (3 - 2 * t);

/** Bilinear value noise in 0..1 with lattice spacing `cell` px. */
function valueNoise(seed, x, y, cell) {
  const gx = x / cell;
  const gy = y / cell;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = smooth(gx - x0);
  const fy = smooth(gy - y0);
  const a = hash2(seed, x0, y0);
  const b = hash2(seed, x0 + 1, y0);
  const c = hash2(seed, x0, y0 + 1);
  const d = hash2(seed, x0 + 1, y0 + 1);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}

/**
 * Tone index into pal.camo for pixel (x, y): 0 dark olive, 1 olive (base), 2 ochre, 3 brown.
 * Olive is the ground; dark, ochre and brown blotches are laid over it (later layers win).
 */
export function camoTone(seed, x, y) {
  if (valueNoise(seed + 3, x + 11, y + 5, 3.4) > 0.6) return 3;
  if (valueNoise(seed + 2, x + 7, y + 13, 3.8) > 0.55) return 2;
  if (valueNoise(seed + 1, x, y, 4.2) > 0.52) return 0;
  return 1;
}
