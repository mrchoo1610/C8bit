// Bitmap font: 5x7 caps with Vietnamese marks composed from a base glyph. No font files.
// Text is uppercased on input. Coordinates: y passed to drawText is the TOP of the capital letters;
// marks reach TEXT_ASCENT rows above it and the dot-below mark TEXT_DESCENT rows under the baseline.
// Rendered strings are cached on offscreen canvases keyed by (text, scale, color, outline).
import { THEME } from '../theme.js';
import { GLYPHS } from './font-data.js';
import { makeCanvas } from './canvas.js';

export const TEXT_CAP = 7; // cap height in font px
export const TEXT_ASCENT = 4; // rows above the cap line used by marks
export const TEXT_DESCENT = 2; // rows below the baseline used by the dot-below mark
export const LINE_PITCH = 12; // recommended line pitch (font px) for stacked lines
const CACHE_LIMIT = 500;

// Vowel marks: pixel lists [x, y] relative to the glyph's cap-top-left (negative y = above).
const CIRCUMFLEX = [[2, -2], [1, -1], [3, -1]];
const BREVE = [[0, -2], [4, -2], [1, -1], [2, -1], [3, -1]];
const HORN = [[5, 0], [5, 1]];
// Tone marks: 3x2 bitmaps; placed at rows -3..-2 alone or rows -4..-3 (shifted right) above a vowel mark.
const TONES = {
  '́': ['..#', '.#.'], // acute
  '̀': ['#..', '.#.'], // grave
  '̉': ['##.', '.#.'], // hook above
  '̃': ['##.', '.##'], // tilde
};
const DOT_BELOW = '̣';
const MARK_CIRC = '̂';
const MARK_BREVE = '̆';
const MARK_HORN = '̛';

const BOX = ['#####', '#...#', '#...#', '#...#', '#...#', '#...#', '#####'];

function rowsToPixels(rows) {
  const px = [];
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) if (row[x] === '#') px.push([x, y]); });
  return px;
}

function tonePixels(bitmap, x0, y0) {
  return rowsToPixels(bitmap).map(([x, y]) => [x + x0, y + y0]);
}

const glyphCache = new Map();

/** Resolve an uppercase char (precomposed or base + marks) to { w, px, known }. */
function build(ch) {
  const direct = GLYPHS[ch];
  if (direct) return { w: direct[0].length, px: rowsToPixels(direct), known: true };
  const [base, ...marks] = ch.normalize('NFD');
  const rows = GLYPHS[base];
  if (!rows || marks.length === 0 || ![...marks].every((m) => m === MARK_CIRC || m === MARK_BREVE || m === MARK_HORN || m === DOT_BELOW || TONES[m])) {
    return { w: BOX[0].length, px: rowsToPixels(BOX), known: false };
  }
  let w = rows[0].length;
  const px = rowsToPixels(rows);
  const vowelMark = marks.some((m) => m === MARK_CIRC || m === MARK_BREVE);
  for (const m of marks) {
    if (m === MARK_CIRC) px.push(...CIRCUMFLEX);
    else if (m === MARK_BREVE) px.push(...BREVE);
    else if (m === MARK_HORN) { px.push(...HORN); w = Math.max(w, 6); }
    else if (m === DOT_BELOW) px.push([2, 8]);
    else px.push(...(vowelMark ? tonePixels(TONES[m], 2, -4) : tonePixels(TONES[m], 1, -3)));
  }
  return { w, px, known: true };
}

/** Glyph record for one (already uppercased) char. Unknown chars resolve to a hollow box (known=false). */
export function glyphFor(ch) {
  let g = glyphCache.get(ch);
  if (!g) {
    g = build(ch);
    glyphCache.set(ch, g);
  }
  return g;
}

/** True when the char has a real glyph (after uppercasing). */
export function hasGlyph(ch) {
  return glyphFor(ch.toUpperCase()).known;
}

const prep = (str) => [...String(str).toUpperCase().normalize('NFC')];

/** Width in font px (scale 1): glyph widths + 1 px between glyphs. */
export function textUnits(str) {
  const chars = prep(str);
  if (chars.length === 0) return 0;
  let w = chars.length - 1;
  for (const c of chars) w += glyphFor(c).w;
  return w;
}

/** Width of the string in canvas px at the given integer scale. */
export function measureText(str, scale = 1) {
  return textUnits(str) * scale;
}

const surfaces = new Map();

function render(str, scale, color, outline) {
  const pad = outline ? 1 : 0;
  const w = textUnits(str) * scale + pad * 2;
  const h = (TEXT_ASCENT + TEXT_CAP + TEXT_DESCENT) * scale + pad * 2;
  const { canvas, g } = makeCanvas(Math.max(1, w), h);
  const glyphs = [];
  let x = 0;
  for (const c of prep(str)) {
    const gl = glyphFor(c);
    glyphs.push([x, gl]);
    x += gl.w + 1;
  }
  const each = (fn) => { for (const [gx, gl] of glyphs) for (const [px, py] of gl.px) fn((gx + px) * scale + pad, (py + TEXT_ASCENT) * scale + pad); };
  if (outline) {
    g.fillStyle = THEME.outline;
    each((cx, cy) => g.fillRect(cx - 1, cy - 1, scale + 2, scale + 2));
  }
  g.fillStyle = color;
  each((cx, cy) => g.fillRect(cx, cy, scale, scale));
  return canvas;
}

/**
 * Draw text with its cap-top at y. opts: { scale = 1, color, outline = false, align = 'left' | 'center' | 'right' }.
 * Returns the text width in canvas px.
 */
export function drawText(ctx, str, x, y, opts = {}) {
  const { scale = 1, color = THEME.hudText, outline = false, align = 'left' } = opts;
  const text = String(str);
  const width = measureText(text, scale);
  if (width === 0) return 0;
  const key = `${scale}|${color}|${outline ? 1 : 0}|${text}`;
  let s = surfaces.get(key);
  if (!s) {
    if (surfaces.size >= CACHE_LIMIT) surfaces.clear();
    s = render(text, scale, color, outline);
    surfaces.set(key, s);
  }
  const pad = outline ? 1 : 0;
  const left = align === 'right' ? x - width : align === 'center' ? x - Math.floor(width / 2) : x;
  ctx.drawImage(s, Math.round(left) - pad, Math.round(y) - TEXT_ASCENT * scale - pad);
  return width;
}

/** Number of cached string surfaces (tests / debugging). */
export const cacheSize = () => surfaces.size;
