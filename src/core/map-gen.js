// Floor / building dispatcher. Lobby on floor index 0, offices above, one shared skeleton.
import { FLOORS } from './constants.js';
import { createRng } from './rng.js';
import { createSkeleton } from './building.js';
import { generateLobby } from './lobby-gen.js';
import { generateOffice } from './office-gen.js';
import { placeExtinguishers } from './extinguishers.js';

export { bfsDistance, floodFill, isPassable } from './floor-utils.js';

export function generateFloor(rng, floorIndex, { skeleton, arriveStair } = {}) {
  const sk = skeleton ?? createSkeleton(rng);
  const floor = floorIndex === 0 ? generateLobby(rng, sk) : generateOffice(rng, floorIndex, sk, arriveStair ?? 'A');
  floor.extinguishers = placeExtinguishers(floor.grid, floor.kind, rng.int(0, 0x3fffffff));
  return floor;
}

export function generateBuilding(seed, floors = FLOORS) {
  const skeleton = createSkeleton(createRng(seed));
  const list = [];
  for (let i = 0; i < floors; i++) {
    const rng = createRng(seed + 1 + i * 7919);
    const arriveStair = i > 0 ? list[i - 1].exitStair : undefined;
    list.push(generateFloor(rng, i, { skeleton, arriveStair }));
  }
  return { skeleton, floors: list };
}
