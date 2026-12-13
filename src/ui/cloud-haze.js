// Powder-cloud haze (UI only): a soft white veil over the cloud tiles, drawn as cached 16x16 dither tiles.
// Density falls off from the centre, fades with the cloud as it thins, and the pattern slowly churns (4 phases).
// Pure: no DOM. The renderer turns hazePattern() into cached canvases and blits one per cloud tile.
import { cloudRadius } from '../core/extinguishers.js';
import { TUNING } from '../core/tuning.js';

export const HAZE_TILE = 16;
export const HAZE_LEVELS = 6; // density steps 1..HAZE_LEVELS (0 = none)
export const HAZE_PHASES = 4;
export const HAZE_COLORS = ['#f4f4f0', '#dedfdb', '#c9cbc7'];
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** Density step 0..HAZE_LEVELS of tile (tx,ty) for a cloud: dense in the middle, thin at the rim, fading as it thins. */
export function hazeLevel(cloud, tx, ty) {
  const r = Math.max(0.5, cloudRadius(cloud.age));
  const d = Math.hypot(tx - cloud.x, ty - cloud.y);
  if (d > r + 0.9) return 0;
  const edge = Math.max(0, 1 - d / (r + 0.9)); // 1 at the centre -> 0 beyond the rim
  const life = Math.min(1, cloudRadius(cloud.age) / TUNING.cloudR1) ** 0.6; // fades while the cloud thins
  const grow = Math.min(1, 0.55 + cloud.age / TUNING.cloudGrow); // thin veil while it is still puffing out
  return Math.min(HAZE_LEVELS, Math.round((0.25 + 0.75 * edge) * HAZE_LEVELS * life * grow));
}

/** Churn phase 0..HAZE_PHASES-1 of a tile at time t (s): neighbours are out of step so the veil seems to roll. */
export const hazePhase = (tx, ty, t) => (Math.floor(t * 2.2 + ((tx * 5 + ty * 3) % HAZE_PHASES)) % HAZE_PHASES + HAZE_PHASES) % HAZE_PHASES;

/** One 16x16 dither pattern: array of 256 colour indices (0..2) or -1. Deterministic per (level, phase). */
export function hazePattern(level, phase) {
  const out = new Array(HAZE_TILE * HAZE_TILE).fill(-1);
  if (level <= 0) return out;
  const cover = (level / HAZE_LEVELS) * 0.85; // never fully opaque: actors inside stay faintly visible
  for (let y = 0; y < HAZE_TILE; y++) {
    for (let x = 0; x < HAZE_TILE; x++) {
      const sx = x + phase * 3;
      const sy = y + (phase >> 1) * 2;
      const b = (BAYER4[(sy & 3) * 4 + (sx & 3)] + 0.5) / 16;
      // blobby low-frequency term (so it clumps like powder) mixed with the fine dither
      const blob = (Math.sin(sx * 0.9 + phase) + Math.sin(sy * 0.8 - phase * 1.3) + 2) / 4;
      if (cover > b * 0.6 + blob * 0.4) out[y * HAZE_TILE + x] = (x * 7 + y * 3 + phase) % 3;
    }
  }
  return out;
}
