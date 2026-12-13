// Gas cylinder visuals (UI only, art px): leak jet, explosion timeline, particle recipe, scorch and fire patch levels.
// Same pixel style as frag-blast.js but bigger and more orange. Pure timelines + shapes; the renderer draws them and spawns
// the particles from gasParticles(). Rules (leak, blast, fire) live in src/core/gas.js. No DOM.
import { rnd } from './frag-blast.js';

export const GAS_FLASH_TTL = 0.1; // s: white flash
export const GAS_FIRE_TTL = 0.8; // s: fireball + flame blobs
export const GAS_RING_TTL = 0.9; // s: dust ring
export const GAS_LIGHT_TTL = 0.5; // s: warm glow over the fog
export const GAS_SCORCH_CAP = 8;
export const GAS_FIREBALL_MAX = 26; // art px radius
export const GAS_RING_MAX = 72; // art px radius
export const GAS_PARTICLES = Object.freeze({ sparks: 30, metal: 6, counter: 4, smoke: 20, dust: 12, embers: 8 });
export const JET_WHITE_TTL = 0.3; // s the leak is a white hiss before it ignites
export const FIRE_FADE = 1.5; // s: the patch dies down over its last seconds
export const FIRE_FRAMES = 3;

const lerp = (a, b, k) => a + (b - a) * k;
const clamp01 = (k) => Math.max(0, Math.min(1, k));

/** Number of flame blobs (5-7) rolling upward out of the fireball. */
export const gasBlobCount = (seed) => 5 + Math.floor(rnd(seed, 1) * 3);

/** Fireball colour ramp: hot white-yellow -> orange -> red -> dark red-brown. */
export function gasFireColor(k) {
  return k < 0.15 ? '#ffe9a0' : k < 0.35 ? '#ffb43a' : k < 0.6 ? '#ff7a1f' : k < 0.82 ? '#c9461a' : '#7a2a14';
}

/**
 * Shape of the explosion t s after the bang: flashR (white flash, 0-0.1 s), fireR (main fireball radius, grows to
 * GAS_FIREBALL_MAX then shrinks), lift (art px the whole ball has risen), fireColor, rim, blobs ([{ dx, dy, r, color }]
 * 5-7 flame blobs rolling upward), ring ({ r, a } flat dust ring, null when over), light 0..1.
 */
export function gasShape(t, seed = 0) {
  const k = clamp01(t / GAS_FIRE_TTL);
  const flashR = t < GAS_FLASH_TTL ? Math.round(lerp(14, 30, clamp01(t / GAS_FLASH_TTL))) : 0;
  let fireR = 0;
  if (t < GAS_FIRE_TTL) fireR = Math.round(k < 0.4 ? lerp(8, GAS_FIREBALL_MAX, Math.sqrt(k / 0.4)) : lerp(GAS_FIREBALL_MAX, 8, (k - 0.4) / 0.6));
  const lift = Math.round(lerp(0, 24, Math.sqrt(k)));
  const blobs = [];
  if (t > 0.06 && t < GAS_FIRE_TTL) {
    const n = gasBlobCount(seed);
    const bk = clamp01((t - 0.06) / (GAS_FIRE_TTL - 0.06));
    for (let i = 0; i < n; i++) {
      const a = Math.PI * (0.12 + 0.76 * ((i + rnd(seed, 10 + i) * 0.6) / n)); // fan over the upper half
      const dist = lerp(8, 20 + rnd(seed, 20 + i) * 14, Math.sqrt(bk));
      blobs.push({
        dx: Math.round(Math.cos(a) * dist * 1.1),
        dy: -Math.round(Math.sin(a) * dist) - Math.round(bk * 10),
        r: Math.max(2, Math.round(lerp(9 - (i % 3), 2, bk))),
        color: gasFireColor(clamp01(bk * 0.9 + rnd(seed, 30 + i) * 0.2)),
      });
    }
  }
  const rk = clamp01(t / GAS_RING_TTL);
  return {
    flashR, fireR, lift,
    fireColor: gasFireColor(k), rim: k < 0.5 ? '#8a2e12' : '#3e2418',
    blobs,
    ring: rk < 1 ? { r: Math.round(lerp(8, GAS_RING_MAX, Math.sqrt(rk))), a: 0.75 * (1 - rk) } : null,
    light: 1 - clamp01(t / GAS_LIGHT_TTL),
  };
}

/** Big scorch (~10 px) with soot streaks and debris specks. emit(dx, dy, shade): 0 dark core, 1 mid, 2 light fringe, 3 speck, 4 soot streak. */
export function forEachGasScorch(seed, emit) {
  const R = 10;
  for (let dy = -R; dy <= R; dy++) {
    for (let dx = -R - 5; dx <= R + 5; dx++) {
      const d = Math.hypot(dx / 1.5, dy);
      const edge = R - 2 + rnd(seed, (dy + 14) * 53 + dx + 14) * 3.5;
      if (d < edge * 0.5) emit(dx, dy, 0);
      else if (d < edge) emit(dx, dy, 1);
      else if (d < edge + 3 && rnd(seed, 2500 + (dy + 14) * 53 + dx) > 0.75) emit(dx, dy, 2);
    }
  }
  for (let s = 0; s < 9; s++) { // soot streaks radiating along the floor
    const a = (s / 9) * Math.PI * 2 + rnd(seed, 4000 + s) * 0.5;
    const len = 14 + Math.floor(rnd(seed, 4100 + s) * 10);
    for (let i = R - 2; i < len; i++) {
      if (rnd(seed, 4200 + s * 31 + i) < 0.18 + i / len * 0.45) continue; // thins out with distance
      emit(Math.round(Math.cos(a) * i * 1.4), Math.round(Math.sin(a) * i * 0.85), 4);
    }
  }
  for (let i = 0; i < 18; i++) {
    const a = rnd(seed, 3000 + i) * Math.PI * 2;
    const r = 8 + rnd(seed, 3100 + i) * 14;
    emit(Math.round(Math.cos(a) * r * 1.3), Math.round(Math.sin(a) * r * 0.8), 3);
  }
}

/**
 * Particle descriptors for one blast, deterministic from `seed`. Each: { kind, dx, dy, vx, vy, ttl, color, size, g, fade, alpha? }
 * (art px, velocities in art px/s). Mushroom-ish smoke: a rising stem of puffs, then a cap that spreads sideways; it lingers 4-5 s.
 */
export function gasParticles(seed) {
  const out = [];
  let n = 0;
  const next = () => rnd(seed, 5000 + n++);
  const { sparks, metal, counter, smoke, dust, embers } = GAS_PARTICLES;
  for (let i = 0; i < sparks; i++) {
    const a = (i / sparks) * Math.PI * 2 + (next() - 0.5) * 0.4;
    const sp = 80 + next() * 130;
    out.push({ kind: 'spark', dx: 0, dy: -6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - 35, ttl: 0.3 + next() * 0.45, color: i % 2 ? '#ff9a2e' : '#ffe27a', size: 1, g: 150, fade: false });
  }
  for (let i = 0; i < metal; i++) { // dented cylinder pieces: orange / grey
    const a = (i / metal) * Math.PI * 2 + next();
    const sp = 110 + next() * 90;
    out.push({ kind: 'metal', dx: 0, dy: -6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - 55, ttl: 0.6 + next() * 0.5, color: i % 3 === 0 ? '#c9502a' : i % 3 === 1 ? '#4a4f56' : '#80868e', size: 2 + (i % 2), g: 320, fade: false });
  }
  for (let i = 0; i < counter; i++) { // chunks of the kitchen counter: laminate top, wooden door
    const a = (i / counter) * Math.PI * 2 + next() * 1.2;
    const sp = 70 + next() * 70;
    out.push({ kind: 'counter', dx: 0, dy: -5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - 50, ttl: 0.55 + next() * 0.4, color: i % 2 ? '#7a7468' : '#6b5a48', size: 3, g: 300, fade: false });
  }
  for (let i = 0; i < embers; i++) { // burning debris: glows and lingers a moment
    const a = next() * Math.PI * 2;
    const sp = 40 + next() * 70;
    out.push({ kind: 'debris', dx: 0, dy: -6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.6 - 70, ttl: 0.8 + next() * 0.5, color: i % 2 ? '#ff7a1f' : '#ffb43a', size: 2, g: 200, fade: true, alpha: 1 });
  }
  for (let i = 0; i < dust; i++) {
    const a = (i / dust) * Math.PI * 2 + next() * 0.5;
    const sp = 34 + next() * 36;
    out.push({ kind: 'dust', dx: 0, dy: 0, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.35, ttl: 0.8 + next() * 0.6, color: i % 2 ? '#8c7f6d' : '#a39a8c', size: 3 + (i % 3), g: 0, fade: true });
  }
  const stem = Math.round(smoke * 0.6);
  for (let i = 0; i < smoke; i++) {
    const shade = i % 3 === 0 ? '#2a2a2e' : i % 3 === 1 ? '#3c3c42' : '#55555c';
    if (i < stem) { // narrow stem
      const row = i / stem;
      out.push({ kind: 'smoke', dx: Math.round((next() - 0.5) * 8), dy: -4 - Math.round(row * 10), vx: (next() - 0.5) * 6, vy: -(18 + next() * 16), ttl: 4 + next() * 1, color: shade, size: 5 + Math.floor(next() * 3), g: -1, fade: true, alpha: 1 });
    } else { // cap: rises, then spreads sideways (the sign of vx fans the mushroom out)
      const side = (i - stem) % 2 ? 1 : -1;
      out.push({ kind: 'smoke', dx: side * Math.round(2 + next() * 3), dy: -22 - Math.round(next() * 8), vx: side * (10 + next() * 14), vy: -(9 + next() * 8), ttl: 4 + next() * 1, color: shade, size: 7 + Math.floor(next() * 3), g: -0.5, fade: true, alpha: 1 });
    }
  }
  return out;
}

// ---------- leak ----------

/** 1 px shake of the leaking cylinder (alternates every ~1/30 s). */
export function leakShake(t) {
  return { dx: Math.floor(t * 30) % 2 === 0 ? 1 : -1, dy: 0 };
}

/**
 * Jet from the valve, t s after the leak started: a white hiss for JET_WHITE_TTL, then a blue-orange jet flame (flickering).
 * emit(dx, dy, color) relative to the valve (art px, y up = negative). seed varies the flicker.
 */
export function forEachJetPixel(t, seed, emit) {
  const flame = t >= JET_WHITE_TTL;
  const len = flame ? 12 + Math.round(rnd(seed, Math.floor(t * 24)) * 5) : Math.round(lerp(4, 11, clamp01(t / JET_WHITE_TTL)));
  for (let i = 0; i < len; i++) {
    const wob = Math.round((rnd(seed, 100 + i + Math.floor(t * 20) * 17) - 0.5) * (flame ? 2 : 3));
    const x = Math.round(i * 0.55) + wob;
    const y = -i;
    const half = flame ? (i < 3 ? 1 : i < len - 4 ? 1 : 0) : (i < 5 ? 0 : 1);
    for (let w = -half; w <= half; w++) {
      let color;
      if (!flame) color = (i + w) % 2 === 0 ? '#ffffff' : '#d9dee6';
      else if (i < 3) color = w === 0 ? '#bfe4ff' : '#5ab4ff'; // blue base
      else if (i < len - 3) color = w === 0 ? '#ffd36a' : '#ff8a24'; // orange body
      else color = '#ffe9a0'; // pale tip
      emit(x + w, y, color);
    }
  }
}

// ---------- fire patch ----------

/** Intensity level 0 (full) .. 2 (embers) of a patch with `age` s of `life`: it dies down over the last FIRE_FADE s. */
export function fireLevel(age, life) {
  const left = life - age;
  if (left > FIRE_FADE) return 0;
  return left > FIRE_FADE / 2 ? 1 : 2;
}

/** Animation frame 0..FIRE_FRAMES-1 for a tile at clock `t` (s); neighbouring tiles are offset. */
export const fireFrame = (t, tx, ty) => (Math.floor(t * 9) + tx * 2 + ty) % FIRE_FRAMES;

const TONGUES = [
  // [cx, height, halfWidth] per level, per frame (3 frames)
  [
    [[3, 11, 2], [7, 15, 3], [11, 12, 2], [13, 8, 1], [5, 7, 1]],
    [[3, 13, 2], [8, 14, 3], [12, 10, 2], [1, 7, 1], [10, 7, 1]],
    [[4, 10, 2], [7, 16, 3], [11, 13, 2], [14, 8, 1], [2, 8, 1]],
  ],
  [
    [[4, 6, 2], [8, 9, 2], [12, 6, 1], [6, 4, 1]],
    [[3, 7, 2], [8, 8, 2], [12, 5, 1], [10, 4, 1]],
    [[5, 6, 2], [8, 10, 2], [11, 6, 1], [2, 4, 1]],
  ],
  [
    [[4, 3, 1], [9, 4, 1], [12, 2, 1]],
    [[3, 2, 1], [8, 4, 1], [13, 3, 1]],
    [[5, 3, 1], [10, 3, 1], [2, 2, 1]],
  ],
];
export const FIRE_W = 16;
export const FIRE_H = 20;

/** Pixels of one flame tile sprite (16 x 20, flames grow up from the bottom row): [{ x, y, color }]. */
export function firePixels(level, frame) {
  const out = [];
  const used = new Set();
  for (const [cx, h, hw] of TONGUES[level][frame % FIRE_FRAMES]) {
    for (let r = 0; r < h; r++) {
      const k = r / h; // 0 base .. 1 tip
      const half = Math.max(0, Math.round(hw * (1 - k) ** 0.8) - (r === h - 1 ? 1 : 0));
      const color = k < 0.3 ? '#b8341a' : k < 0.6 ? '#ff6a1f' : k < 0.85 ? '#ffa72a' : '#ffe27a';
      for (let dx = -half; dx <= half; dx++) {
        const x = cx + dx;
        const y = FIRE_H - 1 - r;
        const key = x + y * FIRE_W;
        if (x < 0 || x >= FIRE_W || used.has(key)) continue;
        used.add(key);
        out.push({ x, y, color });
      }
    }
  }
  if (level === 0) for (const [x, y] of [[7, FIRE_H - 4], [8, FIRE_H - 5]]) out.push({ x, y, color: '#fff0b0' }); // hot core
  return out;
}
