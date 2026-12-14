// User settings: one localStorage key (c8bit.settings), validated on load, migrated from the older single keys.
// Pure logic + an injectable storage, so it is unit-tested without a DOM. Subscribers get every change (apply live).
import { DEFAULT_KEYS, validateKeys } from './bindings.js';
import { difficultyId } from '../core/difficulty.js';
export const SETTINGS_KEY = 'c8bit.settings';
const LEGACY = { volume: 'c8bit.volume', shake: 'c8bit.shake', muted: 'c8bit.muted' };

export const SCALE_CHOICES = Object.freeze(['auto', 2, 3, 4]);
export const TOUCH_CHOICES = Object.freeze(['auto', 'on', 'off']);

export const DEFAULTS = Object.freeze({
  difficulty: 'normal',
  campaign: 'classic',
  buttonSize: 100, buttonOffset: 0, sensitivity: 100,
  bindings: DEFAULT_KEYS,
  volume: 0.6, // 0..1
  muted: false,
  shake: true,
  scale: 'auto', // renderer pixel scale override: auto | 2 | 3 | 4
  fps: false,
  colorblind: false,
  touch: 'auto', // touch controls: auto | on | off
  haptics: true,
});

const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const oneOf = (v, list, d) => (list.includes(v) ? v : d);

/** Coerce any value into a complete, valid settings object (unknown keys dropped, bad values -> defaults). */
export function validate(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const vol = Number(r.volume);
  return {
    bindings: validateKeys(r.bindings),
    difficulty: difficultyId(r.difficulty),
    campaign: oneOf(r.campaign, ['classic', 'archive'], 'classic'),
    buttonSize: oneOf(r.buttonSize, [100, 110, 125], 100),
    buttonOffset: oneOf(r.buttonOffset, [0, 24, 48], 0),
    sensitivity: oneOf(r.sensitivity, [70, 85, 100, 115, 130], 100),
    volume: typeof r.volume === 'number' && Number.isFinite(vol) ? Math.round(Math.min(1, Math.max(0, vol)) * 100) / 100 : DEFAULTS.volume,
    muted: bool(r.muted, DEFAULTS.muted),
    shake: bool(r.shake, DEFAULTS.shake),
    scale: oneOf(r.scale, SCALE_CHOICES, DEFAULTS.scale),
    fps: bool(r.fps, DEFAULTS.fps),
    colorblind: bool(r.colorblind, DEFAULTS.colorblind),
    touch: oneOf(r.touch, TOUCH_CHOICES, DEFAULTS.touch),
    haptics: bool(r.haptics, DEFAULTS.haptics),
  };
}

function read(storage, key) {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Values from the pre-P13c keys (volume, shake, muted); only the ones that exist. */
export function legacyValues(storage) {
  const out = {};
  const vol = read(storage, LEGACY.volume);
  if (vol !== null && vol !== '' && Number.isFinite(Number(vol))) out.volume = Number(vol);
  const shake = read(storage, LEGACY.shake);
  if (shake !== null) out.shake = shake !== '0';
  const muted = read(storage, LEGACY.muted);
  if (muted !== null) out.muted = muted === '1';
  return out;
}

/** Stored settings, else the legacy keys merged over the defaults, else the defaults. Never throws. */
export function loadSettings(storage = globalThis.localStorage) {
  const text = read(storage, SETTINGS_KEY);
  if (text !== null) {
    try {
      return validate(JSON.parse(text));
    } catch {
      return validate(null);
    }
  }
  return validate(legacyValues(storage));
}

export function saveSettings(settings, storage = globalThis.localStorage) {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(validate(settings)));
    return true;
  } catch {
    return false; // storage unavailable: settings live in memory only
  }
}

/** Store with subscribe: get() -> copy, set(key, value), reset(). */
export function createSettings(storage = globalThis.localStorage) {
  let cur = loadSettings(storage);
  const subs = new Set();
  const emit = (key) => subs.forEach((fn) => fn(cur, key));
  return {
    get: () => ({ ...cur }),
    value: (key) => cur[key],
    set(key, value) {
      if (!(key in DEFAULTS)) return;
      const next = validate({ ...cur, [key]: value });
      if (next[key] === cur[key]) return;
      cur = next;
      saveSettings(cur, storage);
      emit(key);
    },
    reset() {
      cur = validate(null);
      saveSettings(cur, storage);
      emit(null);
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
  };
}

/** Next value of a list-valued setting (wraps); dir = +1 / -1. */
export function cycleChoice(list, current, dir) {
  const i = Math.max(0, list.indexOf(current));
  return list[(i + dir + list.length) % list.length];
}
