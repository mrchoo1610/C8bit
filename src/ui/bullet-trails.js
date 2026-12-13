// Bullet trails (UI only, art px): a bright streak that flies from the muzzle to the impact, leaving a smoke trail
// that drifts up, spreads and fades. Fixed-size pool (oldest evicted), no allocation after creation.
// Pure: no DOM. The renderer feeds 'shot' events + the matching tracer and draws with drawTrail().

export const TRAIL_CAP = 48;
export const BULLET_SPEED = 1400; // art px / s (visual only; the shot itself is hitscan)

/** Per-weapon look. head = streak length (art px); smoke = seconds a puff lingers; step = px between puffs. */
export const TRAIL_STYLES = {
  carbine: { head: 7, core: '#fff6c8', mid: '#ffd65a', tail: '#c9862a', smoke: 0.7, step: 2, alpha: 0.34, smokeColor: '#b9b8ae' },
  pistol: { head: 4, core: '#ffffff', mid: '#ffe9a0', tail: '#b89a5a', smoke: 0.45, step: 3, alpha: 0.28, smokeColor: '#c4c2b8' },
  ak: { head: 8, core: '#fff0b0', mid: '#ffb347', tail: '#c0502a', smoke: 0.9, step: 2, alpha: 0.4, smokeColor: '#a8a49a' },
};
const RISE = 7;   // art px / s the smoke drifts up
const SPREAD = 5; // art px / s the smoke spreads sideways

export const styleOf = (weapon) => TRAIL_STYLES[weapon] ?? TRAIL_STYLES.carbine;

export function createTrails(cap = TRAIL_CAP) {
  const items = [];
  for (let i = 0; i < cap; i++) items.push({ live: false, x0: 0, y0: 0, x1: 0, y1: 0, len: 0, age: 0, seed: 0, style: TRAIL_STYLES.carbine, wall: false, arrived: false });
  return { items, next: 0, cap };
}

/** Start a trail from (x0,y0) to (x1,y1) in art px. Overwrites the oldest slot when full. */
export function addTrail(tr, x0, y0, x1, y1, weapon, seed = 0, wall = false) {
  const t = tr.items[tr.next];
  tr.next = (tr.next + 1) % tr.cap;
  t.live = true;
  t.x0 = x0; t.y0 = y0; t.x1 = x1; t.y1 = y1;
  t.len = Math.hypot(x1 - x0, y1 - y0);
  t.age = 0;
  t.seed = seed >>> 0;
  t.style = styleOf(weapon);
  t.wall = wall;
  t.arrived = false;
  return t;
}

/** Seconds the bullet takes to reach the impact (at least one frame so it is always seen). */
export const flightTime = (t) => Math.max(1 / 60, t.len / BULLET_SPEED);

/** A trail is done once the last smoke puff (laid at impact time) has faded. */
export const trailDone = (t) => t.age >= flightTime(t) + t.style.smoke;

export function tickTrails(tr, dt) {
  for (const t of tr.items) {
    if (!t.live) continue;
    t.age += dt;
    if (trailDone(t)) t.live = false;
  }
}

/** Calls onArrive(t) once for each trail whose bullet head has just reached its end (wall, body or max range). */
export function collectArrivals(tr, onArrive) {
  for (const t of tr.items) {
    if (!t.live || t.arrived || headDistance(t) !== null) continue;
    t.arrived = true;
    onArrive(t);
  }
}

export function liveTrails(tr) {
  let n = 0;
  for (const t of tr.items) if (t.live) n++;
  return n;
}

export function clearTrails(tr) {
  for (const t of tr.items) t.live = false;
  tr.next = 0;
}

/** Distance (art px) the bullet head has travelled along the trail; null once it has hit. */
export function headDistance(t) {
  const ft = flightTime(t);
  return t.age >= ft ? null : (t.age / ft) * t.len;
}

// deterministic per-puff jitter in [-1, 1)
function hash(seed, i) {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 0x80000000 - 1;
}

/**
 * Smoke puffs laid so far: calls emit(x, y, size, alpha) for each live puff. A puff is laid when the head passes it,
 * then rises, spreads and fades over style.smoke seconds.
 */
export function forEachSmoke(t, emit) {
  if (t.len < 1) return;
  const st = t.style;
  const ft = flightTime(t);
  const ux = (t.x1 - t.x0) / t.len;
  const uy = (t.y1 - t.y0) / t.len;
  for (let i = 0, d = st.step; d < t.len; i++, d += st.step) {
    const laid = (d / t.len) * ft;
    const since = t.age - laid;
    if (since < 0) break; // head has not reached this puff yet
    const k = since / st.smoke;
    if (k >= 1) continue;
    const j = hash(t.seed, i);
    const side = j * (1 + SPREAD * since);
    const size = k < 0.2 ? 1 : k < 0.55 ? 2 : 3;
    const half = (size - 1) / 2; // grow around the puff centre
    const x = t.x0 + ux * d - uy * side - half;
    const y = t.y0 + uy * d + ux * side - RISE * since - half;
    emit(x, y, size, st.alpha * (1 - k) * (0.75 + 0.25 * Math.abs(j)));
  }
}

/** Streak segment behind the head: calls emit(x, y, color) per art px, core first. Nothing once the bullet has hit. */
export function forEachStreak(t, emit) {
  const hd = headDistance(t);
  if (hd === null || t.len < 1) return;
  const st = t.style;
  const ux = (t.x1 - t.x0) / t.len;
  const uy = (t.y1 - t.y0) / t.len;
  for (let s = 0; s < st.head; s++) {
    const d = hd - s;
    if (d < 0) break;
    const color = s < 2 ? st.core : s < st.head * 0.6 ? st.mid : st.tail;
    emit(t.x0 + ux * d, t.y0 + uy * d, color);
  }
}
