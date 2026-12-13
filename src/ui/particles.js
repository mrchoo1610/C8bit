// Small particle pool (UI only): fixed capacity, round-robin slots, so the oldest particle is always the one evicted
// when the cap is hit. No allocation after creation. Positions are art px (world / 2).
export const PARTICLE_CAP = 200;

export function createParticles(cap = PARTICLE_CAP) {
  const items = [];
  for (let i = 0; i < cap; i++) items.push({ ttl: 0, life: 1, x: 0, y: 0, vx: 0, vy: 0, g: 0, size: 1, fade: false, alpha: 0.6, color: '#ffffff' });
  return { items, next: 0, cap };
}

/** Add one particle; when all slots are in use the oldest one is overwritten. */
export function spawnParticle(ps, x, y, vx, vy, ttl, color, size = 1, gravity = 90, fade = false, alpha = 0.6) {
  const p = ps.items[ps.next];
  ps.next = (ps.next + 1) % ps.cap;
  p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.ttl = ttl; p.life = ttl; p.color = color; p.size = size; p.g = gravity; p.fade = fade; p.alpha = alpha;
  return p;
}

export function tickParticles(ps, dt) {
  const items = ps.items;
  for (let i = 0; i < items.length; i++) {
    const p = items[i];
    if (p.ttl <= 0) continue;
    p.ttl -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.g * dt;
  }
}

export function liveCount(ps) {
  let n = 0;
  for (let i = 0; i < ps.items.length; i++) if (ps.items[i].ttl > 0) n++;
  return n;
}

export function clearParticles(ps) {
  for (let i = 0; i < ps.items.length; i++) ps.items[i].ttl = 0;
  ps.next = 0;
}

/** Fade alpha 0..1 of a fading particle (1 for the others). */
export const particleAlpha = (p) => (p.fade ? Math.max(0, p.ttl / p.life) : 1);
