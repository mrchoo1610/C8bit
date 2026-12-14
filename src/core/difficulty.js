// Each run keeps its own preset, independent of subsequent menu changes.
const presets = {
  easy: { label: 'DỄ', damagePercent: 60, heal: 45 },
  normal: { label: 'THƯỜNG', damagePercent: 100, heal: 25 },
  hard: { label: 'KHÓ', damagePercent: 125, heal: 10 },
};

export const difficulties = Object.freeze(Object.keys(presets));
export const difficultyId = value => difficulties.includes(value) ? value : 'normal';
export const difficulty = value => presets[difficultyId(value)];
