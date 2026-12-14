import { createGame } from '../core/game-state.js';
import { difficultyId } from '../core/difficulty.js';
import { createRng } from '../core/rng.js';
import { FLOORS, MAP_W, MAP_H } from '../core/constants.js';

// Persist only the active floor. Regenerate immutable building geometry from the seed.
export function encodeProgress(game, entry, times) {
  const { building, floor, player, rng, ...state } = game;
  const { extinguishers, gasCylinders } = floor;
  return JSON.stringify({ version: 1, state, entry, times, random: rng.getState(), extinguishers, gasCylinders },
    (_, value) => value instanceof Uint8Array ? Array.from(value) : value);
}

function linkPlayer(player) {
  player.weapon = player.weapons[player.weaponIndex];
  if (!player.weapon || !Number.isFinite(player.x) || !Number.isFinite(player.y)) throw Error('Invalid player');
}

export function decodeProgress(text) {
  try {
    const { version, state, entry, times, random, extinguishers, gasCylinders } = JSON.parse(text);
    const i = state.floorIndex;
    if (version !== 1 || state.phase !== 'playing' || state.debugUsed || !Number.isInteger(state.seed) ||
        !Number.isInteger(random) || !Number.isInteger(i) || i < 0 || i >= FLOORS ||
        entry.floorIndex !== i || times.floor !== i || !Array.isArray(times.times) ||
        !Number.isFinite(state.stats.timeSec) || state.actors[0].id !== 'player' ||
        !Array.isArray(state.roster) || !Array.isArray(state.hostages)) return null;
    const game = createGame(state.seed, state.difficulty, state.campaign);
    state.difficulty = difficultyId(state.difficulty);
    const grid = game.grid;
    const bytes = data => {
      if (!Array.isArray(data) || data.length !== MAP_W * MAP_H) throw Error('Invalid map');
      return Uint8Array.from(data);
    };
    grid.cells = bytes(state.grid.cells);
    for (const field of ['cloudMask', 'fireMask']) grid[field] = state.grid[field] ? bytes(state.grid[field]) : null;
    const floor = game.building.floors[i];
    floor.extinguishers = extinguishers;
    floor.gasCylinders = gasCylinders;
    linkPlayer(entry.player);
    linkPlayer(state.actors[0]);
    Object.assign(game, state, { grid, floor, rng: createRng(random), player: state.actors[0],
      visible: bytes(state.visible), explored: bytes(state.explored) });
    return { game, entry, times };
  } catch {
    return null;
  }
}

export function progressStore(key = 'c8bit.progress', storage) {
  let saved = null;
  try {
    storage ??= localStorage;
    saved = storage.getItem(key);
  } catch { /* Private browsing */ }
  return {
    load: () => saved && decodeProgress(saved),
    save(game, entry, times) {
      if (game.debugUsed || game.phase !== 'playing') return false;
      try {
        saved = encodeProgress(game, entry, times);
        storage.setItem(key, saved);
        return true;
      } catch { return false; }
    },
    clear() {
      saved = null;
      try { storage.removeItem(key); } catch { /* Memory only */ }
    },
  };
}
