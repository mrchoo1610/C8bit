// Pure HUD layout: where every cluster goes for a given viewport. No DOM. All rects are in HUD pixels
// ({ x, y, w, h }); one HUD pixel = `u` CSS px (integer). Plates sit on a 4 px grid (theme GRID).
import { MAP_H, MAP_W } from '../core/constants.js';
import { GRID, hudUnit, MARGIN, snap } from './theme.js';

export const PLATE = Object.freeze({
  objective: { w: 136, h: 36 },
  player: { w: 100, h: 52 },
  team: { w: 80, h: 52 },
  messageW: 200,
  messageH: 36,
  feedW: 164,
  feedLines: 4,
  feedPitch: 10,
});
export const FLOOR_BOX = 11; // one floor-stack cell
export const FLOOR_GAP = 3;
export const FLOOR_FLOORS = 5;
// Touch UI sizes in CSS px (kept in sync with main.css .tpause / .touch-buttons)
export const TOUCH_CSS = Object.freeze({ edge: 6, pause: 52, gap: 8, buttonsW: 126, buttonsH: 156 });

const rect = (x, y, w, h) => ({ x, y, w, h });
export const rectsOverlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Use the larger portrait map only when the centred plate clears both side panels. */
export function minimapTile(u, portrait, width = Infinity) {
  const side = Math.max(PLATE.player.w, PLATE.team.w) + MARGIN * 2;
  return u === 1 && portrait && width >= 2 * side + snap(MAP_W * 3 + 8) ? 3 : 2;
}

const stackSize = (n) => n * FLOOR_BOX + (n - 1) * FLOOR_GAP;

function touchRects(u, x1, y0, compact, height) {
  const css = (v) => Math.ceil(v / u);
  const edge = css(TOUCH_CSS.edge);
  const p = css(TOUCH_CSS.pause);
  if (compact) {
    // Keep 60 × 48 targets, moving pause beside the grid on short landscape screens.
    const columns = height < 222 ? 3 : 2;
    const width = columns * 66 - 6;
    const buttons = rect(x1 - edge - width, y0 + edge, width, (6 / columns) * 54 - 6);
    const pause = rect(buttons.x - edge - p, y0 + edge, p, p);
    return { pause, buttons, columns };
  }
  const pause = rect(x1 - edge - p, y0 + edge, p, p);
  const buttons = rect(x1 - edge - css(TOUCH_CSS.buttonsW), pause.y + p + css(TOUCH_CSS.gap), css(TOUCH_CSS.buttonsW), css(TOUCH_CSS.buttonsH));
  return { pause, buttons };
}

function bottomRow(inner, mm, portrait, floors) {
  const below = portrait; // portrait: floor stack goes inside the minimap plate, under the map
  const cw = mm.w + (below ? 0 : MARGIN + 20);
  const centered = Math.floor((inner.x0 + (inner.x1 - inner.x0 - cw) / 2) / GRID) * GRID;
  const cx = Math.max(centered, snap(inner.x0 + MARGIN + PLATE.player.w));
  const yb = inner.y1 - MARGIN;
  const minimap = rect(cx, yb - mm.h, mm.w, mm.h);
  const player = rect(inner.x0 + MARGIN, yb - PLATE.player.h, PLATE.player.w, PLATE.player.h);
  const team = rect(inner.x1 - MARGIN - PLATE.team.w, yb - PLATE.team.h, PLATE.team.w, PLATE.team.h);
  const map = rect(minimap.x + 4, minimap.y + 4, mm.mapW, mm.mapH);
  const n = floors;
  const fr = below
    ? rect(minimap.x + Math.floor((minimap.w - stackSize(n)) / 2), map.y + map.h + FLOOR_GAP, stackSize(n), FLOOR_BOX)
    : rect(minimap.x + minimap.w + MARGIN, minimap.y, 20, minimap.h);
  return { minimap, player, team, map, floors: fr, floorsHorizontal: below };
}

/**
 * Layout for a viewport of w x h CSS px. opts: { touch, safe: { t, r, b, l } (CSS px insets), floors }.
 * Returns { u, vw, vh, tile, plates, objective, messages, killFeed, player, team, minimap, map, floors, floorsHorizontal,
 *           bandTop, bandCss, safeRect, touch: { pause, buttons } | null }.
 */
export function computeHudLayout({ w, h, touch = false, safe = {}, floors = FLOOR_FLOORS, buttonSize = 100, buttonOffset = 0 }) {
  const u = hudUnit(w, h, touch);
  const vw = Math.floor(w / u);
  const vh = Math.floor(h / u);
  const s = { t: Math.ceil((safe.t ?? 0) / u), r: Math.ceil((safe.r ?? 0) / u), b: Math.ceil((safe.b ?? 0) / u), l: Math.ceil((safe.l ?? 0) / u) };
  const inner = { x0: s.l, y0: s.t, x1: vw - s.r, y1: vh - s.b };
  const portrait = h > w;
  const tile = minimapTile(u, portrait, inner.x1 - inner.x0);
  const mapW = MAP_W * tile;
  const mapH = MAP_H * tile;
  const below = u === 1 && portrait;
  const mm = { w: snap(mapW + 8), h: snap(mapH + 8 + (below ? FLOOR_GAP + FLOOR_BOX : 0)), mapW, mapH };
  const row = bottomRow(inner, mm, portrait && u === 1, floors);
  const objective = rect(inner.x0 + MARGIN, inner.y0 + MARGIN, PLATE.objective.w, PLATE.objective.h);
  const height = inner.y1 - inner.y0;
  const compact = touch && !portrait && u === 1 && height < 320 && inner.x1 - inner.x0 >= 480;
  if (compact) {
    const x = objective.x;
    const y = objective.y + objective.h + MARGIN;
    Object.assign(row.minimap, { x, y });
    Object.assign(row.map, { x: x + 4, y: y + 4 });
    Object.assign(row.floors, { x: x + mm.w + MARGIN, y });
    if (row.player.y < y + mm.h + MARGIN) row.player.x = row.floors.x + row.floors.w + MARGIN;
  }
  const band = (compact ? row.player.y : row.minimap.y) - MARGIN;
  const offset = Math.min(Math.ceil(buttonOffset / u), Math.max(0, inner.x1 - inner.x0 - (compact ? 510 : 320)));
  const tr = touch ? touchRects(u, inner.x1 - offset, inner.y0, compact, height) : null;
  if (tr) {
    const b = tr.buttons;
    const factor = Math.max(1, Math.min(buttonSize / 100, (band - b.y) / b.h,
      (tr.pause.x - objective.x - objective.w - 108 + b.w) / b.w));
    const extra = Math.ceil(b.w * factor) - b.w;
    b.x -= extra;
    b.w += extra;
    b.h = Math.ceil(b.h * factor);
    if (compact) tr.pause.x -= extra;
    tr.factor = factor;
    tr.offset = offset * u;
  }
  const msgRight = tr ? tr.pause.x - MARGIN : inner.x1 - MARGIN;
  const msgLeft = Math.max(msgRight - PLATE.messageW, objective.x + objective.w + MARGIN);
  const messages = rect(msgLeft, inner.y0 + MARGIN, Math.max(0, msgRight - msgLeft), PLATE.messageH);
  // kill feed: right-aligned under the messages; on touch it sits left of the touch buttons (they start below the pause button)
  const feedRight = tr && !compact ? tr.buttons.x - MARGIN : msgRight;
  const feedH = PLATE.feedLines * PLATE.feedPitch;
  const feedW = Math.max(0, Math.min(PLATE.feedW, feedRight - inner.x0 - MARGIN));
  const killFeed = rect(feedRight - feedW, messages.y + messages.h + MARGIN, feedW, feedH);
  const bandTop = compact ? row.player.y - MARGIN : Math.min(row.minimap.y, row.player.y, row.team.y) - MARGIN;
  const safeRect = { x0: inner.x0 + MARGIN, y0: objective.y + objective.h + MARGIN, x1: inner.x1 - MARGIN, y1: bandTop };
  if (compact) safeRect.x0 = objective.x + objective.w + MARGIN;
  const plates = [objective, row.player, row.minimap, row.team];
  if (!row.floorsHorizontal) plates.push(row.floors);
  return {
    u, vw, vh, tile, portrait, plates, objective, messages, killFeed, ...row, bandTop,
    bandCss: (vh - bandTop) * u, safeRect, touch: tr, inner,
  };
}

/** Convert a layout's safe rect / touch reserve to CSS px for the renderer: { safe, reserve }. */
export function rendererBounds(layout) {
  const { u, safeRect: r, touch } = layout;
  return {
    safe: { x0: r.x0 * u, y0: r.y0 * u, x1: r.x1 * u, y1: r.y1 * u },
    reserve: touch ? { x0: touch.buttons.x * u, y1: (touch.buttons.y + touch.buttons.h) * u } : null,
  };
}
