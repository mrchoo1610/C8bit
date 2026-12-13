// Pure audio helpers (no WebAudio): distance attenuation, stereo pan, voice throttling.
const TILE = 32;
export const HEAR_RANGE = 24 * TILE; // beyond this a sound is inaudible
export const NEAR_DIST = 2 * TILE; // full volume inside this
export const PAN_RANGE = 10 * TILE; // |dx| at which the pan is at its maximum
export const MAX_PAN = 0.85;
export const MAX_VOICES = 16;
export const MIN_GAP = 0.03; // s between two identical sounds
export const MUFFLE_GAIN = 0.55;
export const MUFFLE_FREQ = 0.22; // lowpass cutoff multiplier when there is no line of sight

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Gain 0..1 for a source `dist` world px away: 1 when near, inverse-square falloff, 0 beyond HEAR_RANGE. */
export function attenuation(dist) {
  if (!(dist < HEAR_RANGE)) return 0;
  if (dist <= NEAR_DIST) return 1;
  const k = (dist - NEAR_DIST) / (6 * TILE);
  const fade = 1 - (dist - NEAR_DIST) / (HEAR_RANGE - NEAR_DIST); // reaches 0 exactly at HEAR_RANGE
  return clamp((1 / (1 + k * k)) * fade, 0, 1);
}

/** Stereo pan -MAX_PAN..MAX_PAN from the horizontal offset dx (source minus listener). */
export function pan(dx) {
  return clamp(dx / PAN_RANGE, -1, 1) * MAX_PAN;
}

/**
 * True when a sound named `key` must be dropped: too many voices already, or the same key
 * played less than `minGap` s ago. `last` maps key -> last play time.
 */
export function shouldThrottle(last, key, now, active, maxVoices = MAX_VOICES, minGap = MIN_GAP) {
  if (active >= maxVoices) return true;
  const t = last.get(key);
  return t !== undefined && now - t < minGap;
}

/** Final per-voice parameters for a positional sound. */
export function spatial(dx, dy, hasLos) {
  const g = attenuation(Math.hypot(dx, dy));
  return { gain: hasLos ? g : g * MUFFLE_GAIN, pan: pan(dx), lowpass: hasLos ? 1 : MUFFLE_FREQ };
}
