// Canvas drawing for combat feedback (state in feedback.js). Screen-space overlays are drawn on the game canvas after
// the world (so they ignore the world shake); the kill feed is drawn in HUD pixels on the HUD canvas.
import { THEME } from './theme.js';
import { drawText, measureText } from './pixel/font.js';
import { rectsOverlap } from './hud-layout.js';

const ARC_HALF = 0.4; // rad: half width of a damage arc
const ARC_ROWS = 4; // radial thickness in HUD units
const ARC_BANDS = [1, 0.7, 0.4]; // alpha taper from the arc centre to its ends
export const FEED_PITCH = 10;
const FEED_GAP = 3;
const TONE = {
  get team() { return THEME.team; }, get danger() { return THEME.danger; }, get amber() { return THEME.amber; }, get text() { return THEME.hudText; },
};

// ----- hit / kill marker -----

/** Diagonal tick pixels of the marker around (0,0) in marker units: kill = longer, 2x2 blocks. */
export function markerPixels(kind) {
  const big = kind === 'kill';
  const d0 = big ? 4 : 3; // distance of the first pixel from the crosshair centre (per axis)
  const len = big ? 4 : 3;
  const size = big ? 2 : 1;
  const out = [];
  for (let k = 0; k < len; k++) {
    const d = d0 + k * size;
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) out.push({ x: sx * d - (sx < 0 ? size - 1 : 0), y: sy * d - (sy < 0 ? size - 1 : 0), s: size });
  }
  return out;
}

/** (cx, cy) = crosshair centre in CSS px; p = CSS px per marker unit (the crosshair's art-pixel scale). */
export function drawHitMarker(ctx, cx, cy, marker, p) {
  if (!marker) return;
  const kill = marker.kind === 'kill';
  const alpha = Math.min(1, 0.35 + marker.frac);
  ctx.save();
  ctx.globalAlpha = alpha;
  const px = markerPixels(marker.kind);
  ctx.fillStyle = THEME.outline;
  for (const m of px) ctx.fillRect(cx + m.x * p - 1, cy + m.y * p - 1, m.s * p + 2, m.s * p + 2);
  ctx.fillStyle = kill ? THEME.danger : THEME.hudText;
  for (const m of px) ctx.fillRect(cx + m.x * p, cy + m.y * p, m.s * p, m.s * p);
  ctx.restore();
}

// ----- damage direction arcs -----

/** Ring in CSS px inside a safe rect { x0, y0, x1, y1 }: arcs stay within it (outer edge <= half the shorter side). */
export function arcRing(safe, u) {
  const w = safe.x1 - safe.x0;
  const h = safe.y1 - safe.y0;
  const thick = ARC_ROWS * u;
  return { cx: Math.round(safe.x0 + w / 2), cy: Math.round(safe.y0 + h / 2), r: Math.max(0, Math.floor(Math.min(w, h) / 2) - thick - u), thick };
}

/** Pixel squares of one arc: [{ x, y, s, a }] (a = taper 0..1). Squares inside `exclude` rects (CSS px) are dropped. */
export function arcPixels(angle, ring, u, exclude = []) {
  const out = [];
  if (ring.r <= 0) return out;
  for (let row = 0; row < ARC_ROWS; row++) {
    const r = ring.r + row * u;
    const step = u / r;
    for (let d = -ARC_HALF; d <= ARC_HALF; d += step) {
      const a = angle + d;
      const x = Math.round((ring.cx + Math.cos(a) * r) / u) * u;
      const y = Math.round((ring.cy + Math.sin(a) * r) / u) * u;
      const sq = { x, y, w: u, h: u };
      if (exclude.some((e) => rectsOverlap(sq, e))) continue;
      const k = Math.abs(d) / ARC_HALF;
      out.push({ x, y, s: u, a: k < 0.5 ? ARC_BANDS[0] : k < 0.85 ? ARC_BANDS[1] : ARC_BANDS[2] });
    }
  }
  return out;
}

/** arcs = damageArcs() output. */
export function drawDamageArcs(ctx, arcs, safe, u, exclude = []) {
  if (!arcs.length || !safe) return;
  const ring = arcRing(safe, u);
  ctx.save();
  ctx.fillStyle = THEME.danger;
  for (const arc of arcs) {
    for (const q of arcPixels(arc.angle, ring, u, exclude)) {
      ctx.globalAlpha = arc.alpha * q.a;
      ctx.fillRect(q.x, q.y, q.s, q.s);
    }
  }
  ctx.restore();
}

// ----- low-HP vignette -----

const VIGNETTE_BANDS = 6;

/** Red frame at the screen edges in stepped bands (pixel look); alpha 0..1 is the pulsing strength. */
export function drawVignette(ctx, w, h, alpha, u) {
  if (alpha <= 0.01) return;
  const bw = 6 * u;
  ctx.save();
  ctx.fillStyle = THEME.danger;
  for (let i = 0; i < VIGNETTE_BANDS; i++) {
    ctx.globalAlpha = alpha * 0.5 * (1 - i / VIGNETTE_BANDS);
    const o = i * bw;
    ctx.fillRect(o, o, w - 2 * o, bw);
    ctx.fillRect(o, h - o - bw, w - 2 * o, bw);
    ctx.fillRect(o, o + bw, bw, h - 2 * o - 2 * bw);
    ctx.fillRect(w - o - bw, o + bw, bw, h - 2 * o - 2 * bw);
  }
  ctx.restore();
}

// ----- kill feed (HUD pixels) -----

/** Width in HUD px of a kill-feed line. */
export const feedWidth = (parts) => parts.reduce((s, p) => s + measureText(p.text), 0) + FEED_GAP * (parts.length - 1);

/** lines = killFeedLines() (oldest first); right-aligned in rect r, top to bottom. */
export function drawKillFeed(g, r, lines) {
  lines.slice(-Math.floor(r.h / FEED_PITCH)).forEach((l, i) => {
    let x = r.x + r.w - feedWidth(l.parts);
    const y = r.y + 2 + i * FEED_PITCH;
    g.save();
    g.globalAlpha = l.alpha;
    for (const p of l.parts) x += drawText(g, p.text, x, y, { color: TONE[p.tone] ?? THEME.hudText, outline: true }) + FEED_GAP;
    g.restore();
  });
}
