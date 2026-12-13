// Shared constants and tuning values. Pure data, no DOM.

export const TILE = Object.freeze({
  FLOOR: 0,
  WALL: 1,
  DOOR_CLOSED: 2,
  DOOR_OPEN: 3,
  STAIRS_UP: 4,
  STAIRS_DOWN: 5,
  COVER: 6,
  ELEVATOR: 7,
});

export const TILE_SIZE = 32; // world px per tile
export const MAP_W = 48; // tiles
export const MAP_H = 36; // tiles
export const FLOORS = 5;

export const FIXED_DT = 1 / 60; // seconds per update step
export const MAX_STEPS_PER_FRAME = 5;

// Tile properties: [walkable, blocksSight, blocksBullet]
export const TILE_PROPS = Object.freeze({
  [TILE.FLOOR]: { walkable: true, blocksSight: false, blocksBullet: false },
  [TILE.WALL]: { walkable: false, blocksSight: true, blocksBullet: true },
  [TILE.DOOR_CLOSED]: { walkable: false, blocksSight: true, blocksBullet: true },
  [TILE.DOOR_OPEN]: { walkable: true, blocksSight: false, blocksBullet: false },
  [TILE.STAIRS_UP]: { walkable: true, blocksSight: false, blocksBullet: false },
  [TILE.STAIRS_DOWN]: { walkable: true, blocksSight: false, blocksBullet: false },
  [TILE.COVER]: { walkable: false, blocksSight: false, blocksBullet: true },
  [TILE.ELEVATOR]: { walkable: false, blocksSight: true, blocksBullet: true },
});

export const COLORS = Object.freeze({
  bg: '#0b0d10',
  floor: '#22262b',
  wall: '#4a515a',
  door: '#8a6a3a',
  cover: '#3c4a3a',
  desk: '#6b5640',
  elevator: '#7d8793',
  swat: '#4aa3ff',
  terror: '#ff4a4a',
  hostage: '#ffd84a',
  stairs: '#4aff8a',
});
