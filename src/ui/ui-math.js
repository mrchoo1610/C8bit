// Pure helpers for screens and touch controls (no DOM).
export const STICK_RADIUS = 56; // px of finger travel for a full push
export const DEAD_ZONE = 0.15;
export const WALK_BELOW = 0.5; // move magnitude under this = walk
export const FIRE_ABOVE = 0.6; // aim magnitude over this = fire
export const AIM_DISTANCE = 200; // world px from the player to the aim point

export const WALL_IMPACT_LIFT = -5; // art px above the ground point where bullets strike walls (same as the impact sparks)

/** Art-px vertical offset (negative = up) of a tracer's end: gun height on actors, impact height on walls. */
export function tracerEndLift(tracer, muzzleY) {
  return tracer.wall ? WALL_IMPACT_LIFT : muzzleY;
}

/**
 * Edge arrow for an off-screen point (px,py) in a w x h view: null when the point is on screen,
 * else { x, y, angle } clamped inside the bounds (`inset` from every bound edge). `safe` = { x0, y0, x1, y1 } narrows
 * the bounds to the area between the HUD plates (default: the whole view). `reserve` = { x0, y1 } keeps arrows out of a
 * top-right box (touch buttons): x > x0 and y < y1 slides down to y1 (right edge) or left to x0 (top edge).
 */
export function edgeIndicator(px, py, w, h, inset = 8, reserve = null, safe = null) {
  if (px >= 0 && px < w && py >= 0 && py < h) return null;
  const cx = w / 2;
  const cy = h / 2;
  const dx = px - cx;
  const dy = py - cy;
  const b = safe ?? { x0: 0, y0: 0, x1: w, y1: h };
  const bx0 = Math.min(cx - 1, b.x0 + inset);
  const bx1 = Math.max(cx + 1, b.x1 - inset);
  const by0 = Math.min(cy - 1, b.y0 + inset);
  const by1 = Math.max(cy + 1, b.y1 - inset);
  const tx = dx > 0 ? (bx1 - cx) / dx : dx < 0 ? (bx0 - cx) / dx : Infinity;
  const ty = dy > 0 ? (by1 - cy) / dy : dy < 0 ? (by0 - cy) / dy : Infinity;
  const t = Math.min(tx, ty);
  let x = cx + dx * t;
  let y = cy + dy * t;
  if (reserve && x > reserve.x0 && y < reserve.y1) {
    if (x >= bx1 - 1) y = reserve.y1; // on the right edge: slide down below the box
    else x = reserve.x0; // on the top edge: slide left of the box
  }
  return { x, y, angle: Math.atan2(dy, dx) };
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Accuracy percent (0..100, integer); 0 when no shots were fired. */
export function accuracy(stats) {
  if (!stats || !stats.shots) return 0;
  return Math.min(100, Math.round((stats.hits / stats.shots) * 100));
}

/** Stick offset (dx, dy px from its origin) -> { x, y, mag } with a unit direction and mag 0..1 (0 inside the dead zone). */
export function stickVector(dx, dy, radius = STICK_RADIUS, dead = DEAD_ZONE) {
  const len = Math.hypot(dx, dy);
  if (len === 0 || radius <= 0) return { x: 0, y: 0, mag: 0 };
  const mag = Math.min(1, len / radius);
  if (mag < dead) return { x: 0, y: 0, mag: 0 };
  return { x: dx / len, y: dy / len, mag };
}

/** Left stick -> move input. */
export function moveFromStick(v) {
  if (v.mag === 0) return { moveX: 0, moveY: 0, walk: false };
  return { moveX: v.x, moveY: v.y, walk: v.mag < WALK_BELOW };
}

/** Right stick -> aim point (world) and fire flag. Without a push, aim keeps pointing at the last direction. */
export function aimFromStick(v, player, last = null, dist = AIM_DISTANCE) {
  const dir = v.mag > 0 ? v : last;
  if (!dir) return { aimX: player.x + dist, aimY: player.y, fire: false, dir: null };
  return {
    aimX: player.x + dir.x * dist,
    aimY: player.y + dir.y * dist,
    fire: v.mag > FIRE_ABOVE,
    dir: { x: dir.x, y: dir.y },
  };
}

/** Labels of the end-of-mission stats rows. */
export function statRows(game, victory) {
  const s = game.stats;
  const rows = [
    ['THỜI GIAN', formatTime(s.timeSec)],
    ['TẦNG', `${game.floorIndex + 1}/${game.floorsTotal}`],
    ['HẠ GỤC', String(s.kills)],
    ['ĐỘ CHÍNH XÁC', `${accuracy(s)}%`],
    ['CON TIN', `${s.hostagesRescued} CỨU / ${s.hostagesLost} MẤT`],
  ];
  if (victory) {
    const alive = (game.roster || []).filter((r) => !r.dead).length;
    rows.push(['ĐỒNG ĐỘI', `${alive}/${(game.roster || []).length} SỐNG`]);
  }
  return rows;
}

/** Are the touch controls active? mode = 'auto' | 'on' | 'off' (settings); detected = touch input seen / coarse pointer. */
export function touchEnabled(mode, detected) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return !!detected;
}
