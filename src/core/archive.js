import { TILE, TILE_SIZE } from './constants.js';
import { bfsDistance } from './floor-utils.js';

// Add cross aisles through internal partitions without closing any existing path.
export function archiveFloor(floor) {
  const { grid, start } = floor;
  const racks = [];
  for (let y = 2; y < grid.h - 2; y++) {
    for (let x = 2; x < grid.w - 2; x++) {
      if (grid.get(x, y) !== TILE.WALL || (floor.extinguishers ?? []).some(e => e.tx === x && e.ty === y)) continue;
      const open = (dx, dy) => grid.get(x + dx, y + dy) === TILE.FLOOR;
      if ((open(-1, 0) && open(1, 0)) || (open(0, -1) && open(0, 1))) racks.push({ x, y });
    }
  }
  for (let i = 0; i < racks.length; i += Math.max(1, Math.ceil(racks.length / 6))) {
    grid.set(racks[i].x, racks[i].y, TILE.DOOR_OPEN);
  }
  const distances = bfsDistance(grid, start.x, start.y);
  let far = -1;
  distances.forEach((d, i) => {
    if (d <= far || grid.cells[i] !== TILE.FLOOR) return;
    far = d;
    floor.file = { x: i % grid.w, y: Math.floor(i / grid.w) };
  });
}

export function collectFile(game) {
  const file = game.floor.file;
  if (!file || game.collected) return;
  const p = game.player;
  if (Math.floor(p.x / TILE_SIZE) !== file.x || Math.floor(p.y / TILE_SIZE) !== file.y) return;
  game.collected = true;
  game.events.push({ type: 'file' });
  game.messages.push({ text: 'ĐÃ LẤY HỒ SƠ', ttl: 3 });
}
