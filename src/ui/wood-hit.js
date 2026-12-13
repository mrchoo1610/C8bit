// Wood-hit burst (UI only, art px): when a bullet strikes a wooden cover prop (barricade crates, desks, tables,
// reception counter) it bursts into splinters, plank chunks and a sawdust puff instead of stone sparks. Pure: no DOM.

export const WOOD_KINDS = new Set(['barricade', 'desk', 'table', 'reception']);
export const SPLINTER_COLORS = ['#c89a5a', '#a87838', '#e0b878', '#7a5226'];
export const CHUNK_COLORS = ['#8a5e2c', '#6e4820'];
export const SAWDUST_COLORS = ['#d8c098', '#bfa478'];
export const WOOD_FLASH_TTL = 0.1;

/** Material of a cover prop from the decor model: 'wood' for WOOD_KINDS, otherwise 'hard'. */
export const materialOf = (prop) => (prop && WOOD_KINDS.has(prop.kind) ? 'wood' : 'hard');

/** Prop at the art-px point (x,y) given the decor map (props keyed by tx + ty * w) and the art tile size. */
export function propAt(decor, x, y, artTile) {
  if (!decor?.props) return null;
  const tx = Math.floor(x / artTile);
  const ty = Math.floor(y / artTile);
  return decor.props.get(tx + ty * decor.w) ?? null;
}

/**
 * Burst recipe for a wood hit: { splinters, chunks, dust } particle specs, each a list of
 * { vx, vy, ttl, color, size, gravity, fade } relative to the hit point. back = bounce-back angle (toward shooter).
 * rnd() supplies 0..1 randomness (Math.random in the renderer, a seeded rng in tests). heavy = shot by an AK / kill.
 */
export function woodBurst(back, rnd, heavy = false) {
  const splinters = [];
  const n = heavy ? 12 : 9;
  for (let i = 0; i < n; i++) {
    const a = back + (i / (n - 1) - 0.5) * 2.4 + (rnd() - 0.5) * 0.4; // wide ±70° fan
    const sp = 55 + rnd() * 65;
    splinters.push({ vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8 - 25, ttl: 0.35 + rnd() * 0.3, color: SPLINTER_COLORS[i % SPLINTER_COLORS.length], size: 1, gravity: 160, fade: false });
  }
  const chunks = [];
  for (let i = 0; i < (heavy ? 3 : 2); i++) {
    const a = back + (rnd() - 0.5) * 1.6;
    const sp = 30 + rnd() * 30;
    chunks.push({ vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - 35, ttl: 0.5 + rnd() * 0.25, color: CHUNK_COLORS[i % 2], size: 2, gravity: 220, fade: false });
  }
  const dust = [];
  for (let i = 0; i < 4; i++) {
    const a = back + (rnd() - 0.5) * 2;
    dust.push({ vx: Math.cos(a) * 12, vy: Math.sin(a) * 6 - 6, ttl: 0.45 + rnd() * 0.25, color: SAWDUST_COLORS[i & 1], size: 3 + (i % 2), gravity: -4, fade: true });
  }
  return { splinters, chunks, dust };
}

/** 2-frame pale flash shape at the hit point: [dx, dy] pixels for frame f (0 or 1). */
export const WOOD_FLASH = [
  [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]],
  [[-1, -1], [1, -1], [-1, 1], [1, 1], [-2, 0], [2, 0]],
];
