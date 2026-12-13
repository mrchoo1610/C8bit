// DOM helpers that keep screen text crisp: text is drawn with the bitmap font (pixel/font.js) into small canvases,
// one per word (so long text still wraps), at integer scales. Icons are drawn the same way. The canvases are
// aria-hidden; the wrapper span carries the text as aria-label. Colours may be CSS colours or theme tokens.
import { THEME } from './theme.js';
import { drawText, measureText, TEXT_ASCENT, TEXT_CAP, TEXT_DESCENT } from './pixel/font.js';
import { ICONS, iconSize } from './pixel/icons.js';

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function wordCanvas(word, scale, color, cls) {
  const c = el('canvas', cls);
  c.width = Math.max(1, measureText(word, scale));
  c.height = (TEXT_ASCENT + TEXT_CAP + TEXT_DESCENT) * scale;
  c.setAttribute('aria-hidden', 'true');
  drawText(c.getContext('2d'), word, 0, TEXT_ASCENT * scale, { scale, color });
  return c;
}

/**
 * Pixel text node. opts: { scale = 2, color = THEME.hudText, selColor } - with selColor a second set of canvases is made
 * (class c-sel) that the stylesheet shows while an ancestor has .sel. Words wrap like normal text.
 */
export function ptext(text, opts = {}) {
  const { scale = 2, color = THEME.hudText, selColor = null } = opts;
  const box = el('span', 'ptx');
  box.setAttribute('aria-label', text);
  box.style.columnGap = `${4 * scale}px`;
  box.style.rowGap = `${2 * scale}px`;
  const words = String(text).split(' ').filter(Boolean);
  for (const w of words) {
    const grp = el('span', 'pw');
    grp.append(wordCanvas(w, scale, color, 'c-n'));
    if (selColor) grp.append(wordCanvas(w, scale, selColor, 'c-sel'));
    box.append(grp);
  }
  return box;
}

/** Replace the content of a ptext box in place (value labels that change). */
export function setPtext(box, text, opts = {}) {
  const next = ptext(text, opts);
  box.replaceChildren(...next.childNodes);
  box.setAttribute('aria-label', text);
}

/** Width in CSS px of a one-line text at a scale (layout hints). */
export const textWidth = (text, scale = 2) => measureText(text, scale);

/** Canvas of a named icon at an integer scale. */
export function iconEl(name, opts = {}) {
  const { scale = 2, color = THEME.hudText, selColor = null } = opts;
  const { w, h } = iconSize(name);
  const mk = (col, cls) => {
    const c = el('canvas', cls);
    c.width = w * scale;
    c.height = h * scale;
    c.setAttribute('aria-hidden', 'true');
    const g = c.getContext('2d');
    g.fillStyle = col;
    ICONS[name].forEach((row, j) => {
      for (let i = 0; i < row.length; i++) if (row[i] === '#') g.fillRect(i * scale, j * scale, scale, scale);
    });
    return c;
  };
  const box = el('span', 'pic');
  box.append(mk(color, 'c-n'));
  if (selColor) box.append(mk(selColor, 'c-sel'));
  return box;
}

/** Text scales for the current viewport: phones/landscape get smaller headings so everything fits. */
export function textScales(w = window.innerWidth, h = window.innerHeight) {
  const small = w < 600;
  const short = h < 460;
  return { body: 2, head: short ? 2 : 3, title: small || short ? 3 : 5 };
}

// ----- touch stick art -----

function pixelCircle(g, cx, cy, r, thick) {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.hypot(x + 0.5, y + 0.5);
      if (d <= r + 0.5 && d > r + 0.5 - thick) g.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}

/** Joystick outer ring: an n x n art-px canvas (CSS size n*scale), pixel circle + N/E/S/W ticks. */
export function ringCanvas(n = 28, scale = 4) {
  const c = el('canvas', 'stick-ring');
  c.width = n;
  c.height = n;
  c.style.width = `${n * scale}px`;
  c.style.height = `${n * scale}px`;
  const g = c.getContext('2d');
  const m = n / 2;
  g.fillStyle = 'rgba(10,14,12,0.35)';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.hypot(x + 0.5 - m, y + 0.5 - m) < m - 1) g.fillRect(x, y, 1, 1);
  g.fillStyle = THEME.hudLine;
  pixelCircle(g, m, m, m - 0.5, 2);
  g.fillStyle = THEME.amberDim;
  for (const [x, y, w, h] of [[m - 1, 0, 2, 3], [m - 1, n - 3, 2, 3], [0, m - 1, 3, 2], [n - 3, m - 1, 3, 2]]) g.fillRect(x, y, w, h);
  return c;
}

/** Joystick knob: n x n art px, a small disc with L brackets in the corners. */
export function knobCanvas(n = 10, scale = 4) {
  const c = el('canvas', 'stick-knob');
  c.width = n;
  c.height = n;
  c.style.width = `${n * scale}px`;
  c.style.height = `${n * scale}px`;
  const g = c.getContext('2d');
  const m = n / 2;
  g.fillStyle = 'rgba(242,179,61,0.55)';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (Math.hypot(x + 0.5 - m, y + 0.5 - m) < m - 1.5) g.fillRect(x, y, 1, 1);
  g.fillStyle = THEME.amber;
  const k = 3;
  for (const [x, y] of [[0, 0], [n - k, 0], [0, n - 1], [n - k, n - 1]]) g.fillRect(x, y, k, 1);
  for (const [x, y] of [[0, 0], [n - 1, 0], [0, n - k], [n - 1, n - k]]) g.fillRect(x, y, 1, k);
  return c;
}
