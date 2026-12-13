// Flat dead pose (22x12, anchored at its centre): a body lying in a dark red pool.
import { shadeOf } from '../palette.js';
import { addOutline, createGrid, createPen } from './sprite-grid.js';

export const DEAD_W = 22;
export const DEAD_H = 12;
export const DEAD_AX = 11;
export const DEAD_AY = 7;

export function buildDeadGrid(pal) {
  const grid = createGrid(DEAD_W, DEAD_H);
  const d = createPen(grid, DEAD_AX, DEAD_AY);
  d.shape([[-9, -1, 18, 3], [-7, -2, 14, 5], [-5, -3, 10, 7]], pal.dead.pool, { flat: true });
  d.px(-3, 2, shadeOf(pal.dead.pool));
  if (pal.kind === 'hostage') {
    d.shape([[-8, -3, 6, 3]], pal.pants, {});
    d.shape([[-10, -3, 2, 3]], pal.shoe, {});
    d.shape([[-2, -4, 6, 4]], pal.shirt, {});
    d.shape([[4, -4, 4, 4]], pal.hair, {});
    d.px(8, -2, pal.skin);
    return addOutline(grid);
  }
  const swat = pal.head === 'helmet';
  const cloth = (rects, role, ox, oy) => (swat
    ? d.shape(rects, null, { camo: { seed: pal.seed, pal, ox, oy } })
    : d.shape(rects, pal[role], {}));
  cloth([[-8, -4, 6, 3]], 'pants', -8, -4);
  d.shape([[-10, -4, 3, 3]], pal.boot, {});
  cloth([[-2, -5, 6, 5]], 'jacket', -2, -5);
  d.shape([[-1, -4, 4, 4]], pal.carrier, {});
  if (swat) {
    cloth([[4, -6, 6, 5]], 'jacket', 4, -6);
    d.shape([[8, -3, 2, 2]], pal.skin, {});
  } else {
    d.shape([[4, -6, 5, 5]], pal.cloth, {});
    d.shape([[8, -4, 2, 2]], pal.skin, {});
  }
  d.shape([[-4, 0, 9, 1]], pal.rifle, { flat: true });
  return addOutline(grid);
}
