// Hostage frames: civilian (white shirt, dark trousers, no gear), hands up when idle. Front and back drawings only.
import { DIR } from '../direction.js';
import { LINE, lightOf, shadeOf } from '../palette.js';
import { addOutline, createGrid, createPen } from './sprite-grid.js';
import { ANCHOR_X, ANCHOR_Y, FRAME_H, FRAME_W } from './frame-common.js';

export const HOSTAGE_MUZZLE = { x: 0, y: -12 };

function legs(d, pal) {
  d.shape([[-4, -8, 4, 5]], pal.pants, {});
  d.shape([[0, -8, 4, 5]], pal.pants, { line: true });
  d.shape([[-5, -3, 5, 2]], pal.shoe, { line: true });
  d.shape([[0, -3, 5, 2]], pal.shoe, { line: true });
}

function torso(d, pal, by, back) {
  d.shape([[-4, -15 + by, 8, 7 - by]], pal.shirt, {});
  d.rect(-4, -9, 8, 1, pal.belt);
  if (back) {
    d.rect(0, -13 + by, 1, 3 - by, shadeOf(pal.shirt)); // spine crease
  } else {
    d.shape([[-2, -15 + by, 4, 2]], lightOf(pal.shirt), { flat: true }); // open collar
    d.px(0, -12 + by, shadeOf(pal.shirt)); // buttons
    d.px(0, -10 + by, shadeOf(pal.shirt));
  }
}

function arms(d, pal, by) {
  // arms raised, hands open at head height
  d.shape([[-6, -21 + by, 2, 7]], pal.shirt, { line: true });
  d.shape([[4, -21 + by, 2, 7]], pal.shirt, { line: true });
  d.shape([[-6, -23 + by, 2, 2]], pal.skin, { line: true });
  d.shape([[4, -23 + by, 2, 2]], pal.skin, { line: true });
}

function head(d, pal, by, back) {
  d.shape([[-4, -25 + by, 8, 9]], back ? pal.hair : pal.skin, {});
  if (back) {
    d.shape([[-2, -17 + by, 4, 1]], pal.skin, { flat: true });
    return;
  }
  d.shape([[-4, -25 + by, 8, 4]], pal.hair, {}); // hair
  d.px(-4, -21 + by, pal.hair);
  d.px(3, -21 + by, pal.hair);
  d.px(-3, -19 + by, pal.eye);
  d.px(2, -19 + by, pal.eye);
  d.px(-1, -17 + by, shadeOf(pal.skin)); // worried mouth
  d.px(0, -17 + by, shadeOf(pal.skin));
  d.px(-3, -20 + by, LINE); // brows
  d.px(2, -20 + by, LINE);
}

export function buildHostageGrid(pal, baseDir, anim, f) {
  const grid = createGrid(FRAME_W, FRAME_H);
  const d = createPen(grid, ANCHOR_X, ANCHOR_Y);
  const by = f % 2;
  const back = baseDir === DIR.N || baseDir === DIR.NE;
  legs(d, pal);
  torso(d, pal, by, back);
  arms(d, pal, by);
  head(d, pal, by, back);
  void anim;
  return addOutline(grid);
}
