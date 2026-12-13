// Cached canvases for items, FX and dynamic decals (P13f): flashbang can, weapons, muzzle flash frames, casings, bullet holes.
import { buildTileAtlas, getSprite } from './tiles.js';
import { buildFlashGrid, buildFlashbangGrid, buildFragGrid, buildCasingGrid, buildWeaponGrid } from './props/items.js';
import { buildHoleGrid } from './props/decals.js';
import { makeCanvas } from './canvas.js';
import { extinguisherGrid } from './props/extinguisher-sprite.js';
import { HAZE_COLORS, HAZE_TILE, hazePattern } from '../cloud-haze.js';
import { FIRE_H, FIRE_W, firePixels } from '../gas-blast.js';
import { GLOW_KINDS, MUZZLE_RADIUS, radialAlpha } from '../lights.js';

const atlas = buildTileAtlas();

export const FLASH_FRAMES = 3;

/** Flashbang can canvas (8x11, outlined). `armed` = the stripe blinks bright red. */
export const flashbangSprite = (armed = false) => getSprite(atlas, `item:flashbang:${armed ? 1 : 0}`, () => buildFlashbangGrid(armed));
/** Frag grenade canvas (8x11, outlined). `armed` = blinking red. */
export const fragSprite = (armed = false) => getSprite(atlas, `item:frag:${armed ? 1 : 0}`, () => buildFragGrid(armed));
/** Muzzle flash frame 0 (big) .. 2 (small); centred on the muzzle. */
export const flashSprite = (frame) => getSprite(atlas, `fx:flash:${frame}`, () => buildFlashGrid(frame));
/** 2 px brass casing (variant even = vertical, odd = horizontal). */
export const casingSprite = (v = 0) => getSprite(atlas, `fx:casing:${v & 1}`, () => buildCasingGrid(v));
/** Standalone weapon side view: 'carbine' | 'pistol' | 'ak'. */
export const weaponSprite = (name) => getSprite(atlas, `item:weapon:${name}`, () => buildWeaponGrid(name));
/** Wall-mounted extinguisher (7x12): intact or burst. */
export const extinguisherSprite = (broken = false) => getSprite(atlas, `prop:ext:${broken ? 1 : 0}`, () => extinguisherGrid(broken));
/** Powder haze tile (16x16 dither): density level 1..6, churn phase 0..3. */
export const hazeSprite = (level, phase) => getSprite(atlas, `fx:haze:${level}:${phase}`, () => {
  const px = hazePattern(level, phase).map((i) => (i < 0 ? null : HAZE_COLORS[i]));
  return { w: HAZE_TILE, h: HAZE_TILE, px };
});
/** Flame tile (16x20, flames rise from the bottom row): intensity level 0..2, animation frame 0..2. */
export const fireSprite = (level, frame) => getSprite(atlas, `fx:fire:${level}:${frame}`, () => {
  const px = new Array(FIRE_W * FIRE_H).fill(null);
  for (const p of firePixels(level, frame)) px[p.y * FIRE_W + p.x] = p.color;
  return { w: FIRE_W, h: FIRE_H, px };
});
/** 3x3 bullet hole. */
export const holeSprite = (v = 0) => getSprite(atlas, `fx:hole:${v & 3}`, () => buildHoleGrid(v));

// ---------- light sprites (P13d): stepped + dithered radial falloff, drawn additively ----------

const lightCache = new Map();
const MUZZLE_RGB = [255, 190, 110]; // warm

function radialSprite(key, size, rgb, steps) {
  let c = lightCache.get(key);
  if (c) return c;
  const { canvas, g } = makeCanvas(size, size);
  const img = g.createImageData(size, size);
  const r = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      img.data[o] = rgb[0];
      img.data[o + 1] = rgb[1];
      img.data[o + 2] = rgb[2];
      img.data[o + 3] = radialAlpha(x + 0.5 - r, y + 0.5 - r, r, x, y, steps);
    }
  }
  g.putImageData(img, 0, 0);
  lightCache.set(key, canvas);
  return canvas;
}

/** Warm muzzle light: (2 * MUZZLE_RADIUS + 1) tiles square, centred on the muzzle tile. */
export const muzzleLightSprite = () => radialSprite('muzzle', (2 * MUZZLE_RADIUS + 1) * 16, MUZZLE_RGB, 6);
/** Orange explosion light: same size as the muzzle light, drawn stronger for 0.4 s. */
export const fragLightSprite = () => radialSprite('frag', (2 * MUZZLE_RADIUS + 1) * 16, [255, 140, 50], 6);
/** Small glow for 'monitor' | 'amber' | 'exit' (square of 2 r + 1 px, centred). */
export const glowSprite = (kind) => radialSprite(`glow:${kind}`, GLOW_KINDS[kind].r * 2 + 1, GLOW_KINDS[kind].rgb, 4);
/** Strong orange light for a gas blast: radius 5 tiles (11 x 11 tiles square). */
export const GAS_LIGHT_RADIUS = 5;
export const gasLightSprite = () => radialSprite('gas', (2 * GAS_LIGHT_RADIUS + 1) * 16, [255, 150, 50], 7);
/** Flicker light of a burning patch / jet flame: same size as the muzzle light, deep orange. */
export const fireLightSprite = () => radialSprite('fire', (2 * MUZZLE_RADIUS + 1) * 16, [255, 110, 30], 5);
