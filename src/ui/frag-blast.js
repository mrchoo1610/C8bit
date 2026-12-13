// Frag grenade explosion look (UI only, art px). Pure timelines + shapes; the renderer draws them and spawns the
// particles from fragParticles(). Same pixel style as flash-blast.js. No DOM.

export const FRAG_FIRE_TTL = 0.45; // s: flash core + fireball + flame blobs
export const FRAG_RING_TTL = 0.6; // s: dust shockwave ring
export const FRAG_LIGHT_TTL = 0.4; // s: warm glow over the fog
export const FRAG_SCORCH_CAP = 12;
export const FRAG_FIREBALL_MAX = 18; // art px radius
export const FRAG_RING_MAX = 56; // art px radius

const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (k) => Math.max(0, Math.min(1, k));

// deterministic 0..1 noise
export function rnd(seed, i) {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
}

/**
 * Number of flame blobs (3-5) breaking out of the fireball for this blast.
 */
export const blobCount = (seed) => 3 + Math.floor(rnd(seed, 1) * 3);

/**
 * Shape of the explosion t s after the bang: coreR (yellow-white flash core, 0-0.08 s then gone), fireR (orange
 * fireball radius, grows to FRAG_FIREBALL_MAX then shrinks), rim (red-brown rim colour), fireColor, blobs
 * ([{ dx, dy, r }] flame blobs flying out, 3-5), ring ({ r, a } dust shockwave, null when over), light 0..1.
 */
export function fragShape(t, seed = 0) {
  const k = clamp01(t / FRAG_FIRE_TTL);
  const coreR = t < 0.08 ? Math.round(lerp(8, 12, clamp01(t / 0.08))) : 0;
  let fireR = 0;
  if (t < FRAG_FIRE_TTL) fireR = Math.round(k < 0.45 ? lerp(5, FRAG_FIREBALL_MAX, Math.sqrt(k / 0.45)) : lerp(FRAG_FIREBALL_MAX, 4, (k - 0.45) / 0.55));
  const fireColor = k < 0.3 ? '#ffb43a' : k < 0.65 ? '#ff7a1f' : '#c9461a';
  const rim = k < 0.5 ? '#8a2e12' : '#4a2a1c';
  const blobs = [];
  if (t > 0.1 && t < FRAG_FIRE_TTL) {
    const n = blobCount(seed);
    const bk = clamp01((t - 0.1) / (FRAG_FIRE_TTL - 0.1));
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd(seed, 10 + i) * 0.7) / n) * Math.PI * 2;
      const dist = lerp(10, 15 + rnd(seed, 20 + i) * 8, Math.sqrt(bk)); // breaks out past the fireball rim
      blobs.push({ dx: Math.round(Math.cos(a) * dist), dy: Math.round(Math.sin(a) * dist * 0.75), r: Math.max(1, Math.round(lerp(4, 1, bk))) });
    }
  }
  const rk = clamp01(t / FRAG_RING_TTL);
  const ring = rk < 1 ? { r: Math.round(lerp(6, FRAG_RING_MAX, Math.sqrt(rk))), a: 0.7 * (1 - rk) } : null;
  return { coreR, fireR, fireColor, rim, blobs, ring, light: 1 - clamp01(t / FRAG_LIGHT_TTL) };
}

/** Scorch mark left on the floor: bigger than the flashbang's (radius ~8) with scattered debris specks. emit(dx, dy, shade 0 dark..2 light, speck?) */
export function forEachFragScorch(seed, emit) {
  const R = 8;
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R - 4; dx <= R + 4; dx++) {
      const d = Math.hypot(dx / 1.5, dy);
      const edge = R - 2 + rnd(seed, (dy + 12) * 41 + dx + 12) * 3;
      if (d < edge * 0.5) emit(dx, dy, 0);
      else if (d < edge) emit(dx, dy, 1);
      else if (d < edge + 3 && rnd(seed, 1500 + (dy + 12) * 41 + dx) > 0.8) emit(dx, dy, 2);
    }
  }
  // debris specks scattered around the mark
  for (let i = 0; i < 14; i++) {
    const a = rnd(seed, 3000 + i) * Math.PI * 2;
    const r = 6 + rnd(seed, 3100 + i) * 9;
    emit(Math.round(Math.cos(a) * r * 1.3), Math.round(Math.sin(a) * r * 0.8), 3);
  }
}

/** Counts of the particles one blast spawns (spec numbers). */
export const FRAG_PARTICLES = Object.freeze({ sparks: 24, metal: 8, dust: 10, smoke: 14 });

/**
 * Particle descriptors for one blast, deterministic from `seed`. Each: { kind, dx, dy, vx, vy, ttl, color, size, g, fade }
 * (dx/dy = spawn offset in art px, velocities in art px/s, g = gravity, alpha = peak opacity of a fading puff). Smoke is a thick black-grey column that
 * rises and lingers 3-4 s.
 */
export function fragParticles(seed) {
  const out = [];
  const r = (i) => rnd(seed, 5000 + i);
  let n = 0;
  const next = () => r(n++);
  const { sparks, metal, dust, smoke } = FRAG_PARTICLES;
  for (let i = 0; i < sparks; i++) {
    const a = (i / sparks) * Math.PI * 2 + (next() - 0.5) * 0.4;
    const sp = 70 + next() * 110;
    out.push({ kind: 'spark', dx: 0, dy: -4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - 25, ttl: 0.25 + next() * 0.35, color: i % 2 ? '#ff9a2e' : '#ffe27a', size: 1, g: 140, fade: false });
  }
  for (let i = 0; i < metal; i++) {
    const a = (i / metal) * Math.PI * 2 + next();
    const sp = 120 + next() * 80;
    out.push({ kind: 'metal', dx: 0, dy: -4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - 40, ttl: 0.5 + next() * 0.4, color: i % 2 ? '#2e3236' : '#555b60', size: 2, g: 300, fade: false });
  }
  for (let i = 0; i < dust; i++) {
    const a = (i / dust) * Math.PI * 2 + next() * 0.5;
    const sp = 28 + next() * 30;
    out.push({ kind: 'dust', dx: 0, dy: 0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.35, ttl: 0.7 + next() * 0.5, color: i % 2 ? '#8c7f6d' : '#a39a8c', size: 3 + (i % 2), g: 0, fade: true });
  }
  for (let i = 0; i < smoke; i++) {
    const row = i / smoke;
    out.push({
      kind: 'smoke', dx: Math.round((next() - 0.5) * 8), dy: -2 - Math.round(row * 10), vx: (next() - 0.5) * 9, vy: -(10 + next() * 9),
      ttl: 3 + next() * 1, color: i % 3 === 0 ? '#323236' : i % 3 === 1 ? '#444449' : '#5e5e64', size: 4 + Math.floor(next() * 4), g: -1.5, fade: true, alpha: 1,
    });
  }
  return out;
}

/** Warning marker over a live frag: ring radius shrinks from 14 to 4 art px as the fuse runs out; blink speeds up. */
export function warnShape(left, fuse) {
  const k = clamp01(left / fuse);
  return { ringR: Math.round(lerp(4, 14, k)), blink: left < 0.5 ? Math.floor(left * 20) % 2 === 0 : true };
}

/** Pixels of a ⚠ warning triangle (11 wide, 10 tall): calls emit(dx, dy, kind) kind = 'edge' | 'fill' | 'mark', origin at the apex. */
export function forEachWarnPixel(emit) {
  for (let y = 0; y < 10; y++) {
    const half = Math.floor(y * 0.55) + (y === 0 ? 0 : 1);
    for (let x = -half; x <= half; x++) {
      const edge = Math.abs(x) === half || y === 9;
      emit(x, y, edge ? 'edge' : 'fill');
    }
  }
  for (const [x, y] of [[0, 3], [0, 4], [0, 5], [0, 6], [0, 8]]) emit(x, y, 'mark');
}
