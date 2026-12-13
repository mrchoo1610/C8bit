// Design tokens for the Tactical HUD (spec docs/specs/10-ui-upgrade.md section 0).
// Pure data + small helpers; installCssVars() is the only function that touches the DOM (and gets the element passed in).

export const BASE_THEME = Object.freeze({
  hudBg: 'rgba(10,14,12,0.72)',
  hudBgSolid: '#0a0e0c',
  hudLine: '#3d4a3f',
  hudText: '#e8e2c8',
  amber: '#f2b33d',
  amberDim: '#8a6a2a',
  danger: '#e04a3a',
  dangerDim: '#6a2a24',
  safe: '#6fcf6a',
  safeDim: '#2f5a2e',
  team: '#5fb4e8',
  muted: '#7d8578',
  hostage: '#ffd84a',
  outline: '#0a0e0c', // 1 px text outline
  track: '#1c2420', // empty bar / pip background
});

/** Colorblind palette (spec section 0): danger/safe become orange/blue. */
export const COLORBLIND_TOKENS = Object.freeze({
  danger: '#ff8a1f',
  dangerDim: '#7a4210',
  safe: '#3d8bff',
  safeDim: '#1e3f73',
});

/**
 * Live tokens. Mutable on purpose: applyColorblind() swaps danger/safe in place so every module that reads
 * THEME.xxx at draw time follows the setting (modules must not cache these two pairs at import time).
 */
export const THEME = { ...BASE_THEME };

let colorblind = false;
export const isColorblind = () => colorblind;

/** Token set for the palette mode (pure). */
export const paletteTokens = (on) => (on ? { ...BASE_THEME, ...COLORBLIND_TOKENS } : { ...BASE_THEME });

/** Switch the palette live: updates THEME and (if `el` is given) its CSS custom properties. */
export function applyColorblind(on, el = null) {
  colorblind = !!on;
  Object.assign(THEME, paletteTokens(colorblind));
  if (el) installCssVars(el, THEME);
}

/** Colour for a red "enemy / danger" marker: the literal `normal` colour, or the colorblind danger token. */
export const dangerOr = (normal) => (colorblind ? THEME.danger : normal);
/** Same for a green "safe / healthy" marker. */
export const safeOr = (normal) => (colorblind ? THEME.safe : normal);

/** Spacing grid: every plate position and size is a multiple of this (HUD pixels). */
export const GRID = 4;
export const MARGIN = GRID;

/** camelCase token name -> CSS custom property name (hudBg -> --hud-bg). */
export function cssVarName(key) {
  return `--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

/** Export every token to CSS custom properties on `el` (call once at startup). */
export function installCssVars(el, theme = THEME) {
  for (const [k, v] of Object.entries(theme)) el.style.setProperty(cssVarName(k), v);
}

/** Round up to a multiple of GRID. */
export const snap = (n, g = GRID) => Math.ceil(n / g) * g;

/**
 * HUD unit: CSS px per HUD pixel (integer). 2 on desktop-sized screens, 1 on phones.
 * The bitmap font is always drawn at 1x HUD px, so its on-screen scale equals this unit.
 */
export function hudUnit(w, h, touch = false) {
  const short = Math.min(w, h);
  if (touch && short < 700) return 1;
  if (w < 700 || h < 460) return 1;
  return 2;
}

/** Font scale helper: glyph pixel size in HUD px (1 normally, 2 for big titles). */
export const fontScale = (big = false) => (big ? 2 : 1);

/** '#rrggbb' + alpha 0..1 -> 'rgba(r,g,b,a)'. */
export function withAlpha(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
