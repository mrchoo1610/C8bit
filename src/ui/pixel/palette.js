// Colour tables for procedural pixel art (spec docs/specs/09-art-style.md, "Character redesign — chibi camo").
// Only base colours live here; the sprite pen derives the 2 shading steps (light / shade) from them.

export const OUTLINE = '#1e1a14'; // silhouette outline (dark brown-black, never pure black)
export const LINE = '#33291d'; // interior lines between parts
export const SPECULAR = '#ffffff';
export const CAMO_VARIANTS = 4; // distinct atlases per palette (memory cap)

const SWAT = {
  kind: 'soldier', head: 'helmet', rig: 'carrier', weapon: 'carbine',
  camo: ['#3e4a2c', '#5c6b36', '#8c7a3e', '#5b4128'], // dark olive, olive, ochre, brown
  helmBand: '#2f3528', collar: '#2a2f22',
  skin: '#e2b48c', eye: '#2f86ff', gog: '#1d2230', glint: '#6f8fb3',
  carrier: '#2b3024', pouch: '#4a5238', pack: '#6b6048',
  glove: '#2a2620', boot: '#2f2a22',
  rifle: '#2b2d30', rifleLight: '#5a5f66', wood: null,
  accent: null,
  dead: { pool: '#5a1a1a' },
};

const TERROR_JACKETS = ['#5a5348', '#4b4f4a', '#564c40', '#403f44'];
const TERROR_PANTS = ['#2e2e32', '#38342e', '#2b3038', '#34302c'];
const HOSTAGE_SHIRTS = ['#e6e9ee', '#dde6ef', '#ece8de', '#e1e4e0'];
const HOSTAGE_HAIR = ['#3a2c22', '#1f1a17', '#6b4a2a', '#8a7a62'];
const HOSTAGE_PANTS = ['#2e3440', '#33302c', '#27303a', '#3a3a40'];

const BASE = {
  swat: SWAT,
  'swat-leader': { ...SWAT, accent: '#4aa3ff' },
  terror: {
    kind: 'soldier', head: 'cloth', rig: 'rig', weapon: 'ak',
    cloth: '#26262a', jacket: TERROR_JACKETS[0], pants: TERROR_PANTS[0],
    skin: '#c99a70', eye: '#f4ecd8',
    carrier: '#1f1f22', pouch: '#3a352c', pack: null,
    glove: '#3a2f28', boot: '#1d1d20',
    rifle: '#2b2d30', rifleLight: '#5a5f66', wood: '#7a4a26',
    accent: '#b33a3a',
    dead: { pool: '#5a1a1a' },
  },
  hostage: {
    kind: 'hostage',
    hair: HOSTAGE_HAIR[0], skin: '#e2b48c', eye: '#2b2118',
    shirt: HOSTAGE_SHIRTS[0], pants: HOSTAGE_PANTS[0], shoe: '#1c1c1f', belt: '#4a3a2a', buckle: '#c9b27a',
    dead: { pool: '#5a1a1a' },
  },
};

/** Per-variant tweaks (variant 0..3). SWAT varies by camo seed only (see CAMO_SEEDS). */
const VARIANT_PATCH = {
  terror: (v) => ({ jacket: TERROR_JACKETS[v], pants: TERROR_PANTS[v] }),
  hostage: (v) => ({ shirt: HOSTAGE_SHIRTS[v], hair: HOSTAGE_HAIR[v], pants: HOSTAGE_PANTS[v] }),
};

/** Camo noise seeds, one per variant. */
export const CAMO_SEEDS = Object.freeze([1013, 7919, 31337, 60013]);

export const PALETTES = Object.freeze(Object.fromEntries(Object.entries(BASE).map(([k, v]) => [k, Object.freeze(v)])));

/** Silhouette colour for occluded teammates (SWAT blue). */
export const SILHOUETTE_COLOR = '#4aa3ff';

export function getPalette(name, variant = 0) {
  const p = PALETTES[name];
  if (!p) throw new Error(`Unknown palette: ${name}`);
  const v = ((variant % CAMO_VARIANTS) + CAMO_VARIANTS) % CAMO_VARIANTS;
  const patch = VARIANT_PATCH[name]?.(v);
  return Object.freeze({ ...p, ...patch, name, variant: v, seed: CAMO_SEEDS[v] });
}

/** Stable variant (0..CAMO_VARIANTS-1) for an actor id (number or string). */
export function variantOf(id) {
  const s = String(id);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) >>> 3) % CAMO_VARIANTS;
}

// ---------- colour maths ----------

const toRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
export const mixHex = (a, b, t) => mix(a, b, t);
const mix = (a, b, t) => toHex(toRgb(a).map((v, i) => v + (toRgb(b)[i] - v) * t));
const memo = new Map();
const cached = (key, fn) => { let v = memo.get(key); if (v === undefined) { v = fn(); memo.set(key, v); } return v; };

/** Darker step (towards the outline colour). */
export const shadeOf = (hex) => cached(`s${hex}`, () => mix(hex, OUTLINE, 0.34));
/** Lighter step (towards warm white). */
export const lightOf = (hex) => cached(`l${hex}`, () => mix(hex, '#fff4d0', 0.22));

/** Every colour a sprite of this palette may contain (each palette entry with up to 2 light/shade steps, outline, line, specular). */
export function colorSet(pal) {
  const out = new Set([OUTLINE, LINE, SPECULAR, pal.dead.pool, shadeOf(pal.dead.pool)]);
  // base, its two shading steps, and one more step of detail colours painted on shaded parts
  const add = (c) => { for (const t of [c, shadeOf(c), lightOf(c)]) { out.add(t); out.add(shadeOf(t)); out.add(lightOf(t)); } };
  for (const v of Object.values(pal)) {
    if (typeof v === 'string' && v.startsWith('#')) add(v);
    else if (Array.isArray(v)) v.forEach(add);
  }
  return out;
}

// ---------- environment (P13f): props, floors, walls ----------
// Muted and cool (night interior) so the saturated characters always pop. Shading steps come from lightOf/shadeOf.
export const ENV = Object.freeze({
  // floors (darkest layer)
  carpet: '#2d3441', carpetAlt: '#29303c', marble: '#41444c', marbleAlt: '#3b3e46', vinyl: '#383d44', vinylAlt: '#33383f',
  tile: '#36444d', tileAlt: '#303d46', concrete: '#3b3e44', concreteAlt: '#35383d', seam: '#262b34',
  // walls
  wallCap: '#6b7079', plaster: '#878b93', baseboard: '#4a4d55', frame: '#59514a', door: '#6e5640', doorDark: '#554230',
  // furniture
  wood: '#675848', woodFace: '#52463a', metal: '#6c7681', metalDark: '#454d57', stone: '#767a84', stoneFace: '#505662',
  fabric: '#4a586b', sofa: '#3f5a60', armchair: '#62484a', paper: '#a7acb4', plastic: '#9ba1a9',
  leaf: '#38603f', leafLight: '#52805a', pot: '#58443a', crate: '#85683e', tape: '#d9b53a',
  // light sources (the only warm / saturated accents)
  screenOn: '#58a6dc', screenOff: '#1d2128', amber: '#e6b24a', exitGreen: '#4aff8a', ledRed: '#d04a4a', glass: '#6c9db6', night: '#18263a',
  brass: '#c9a24a', brassLight: '#f0d98a',
});
