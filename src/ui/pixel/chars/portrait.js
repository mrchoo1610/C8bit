// Portraits: ~40x56 art px, front 3/4 view, more detail than the in-game sprites (2 px eyes with a highlight,
// pouches, backpack specular). Used by the title screen and (cropped) by the HUD team cards. Pure grids.
import { LINE, SPECULAR, lightOf, shadeOf } from '../palette.js';
import { addOutline, createGrid, createPen } from './sprite-grid.js';

export const PORTRAIT_W = 40;
export const PORTRAIT_H = 56;
const AX = 20;
const AY = 55;
/** Head-and-shoulders crop (portrait px) used for the HUD team cards: 2:1 reduced to the 14x12 icon. */
export const HEAD_CROP = Object.freeze({ x: 6, y: 0, w: 28, h: 24 });

const CAMO_K = 0.62; // portrait camo blotches are bigger than the in-game ones (the art is ~2x larger)

function kit(grid, pal) {
  const d = createPen(grid, AX, AY);
  const fabric = (rects, role, ox, oy, extra = {}) => {
    if (pal.camo) d.shape(rects, null, { camo: { seed: pal.seed, pal, ox, oy, k: CAMO_K }, ...extra });
    else d.shape(rects, pal[role], extra);
  };
  return { d, fabric };
}

/** Two-pixel eye with a white highlight: (x, y) = top-left. */
function eye(d, pal, x, y) {
  d.rect(x, y, 2, 2, pal.eye);
  d.px(x, y, SPECULAR);
}

function face(d, pal, x0, w, y0, rows) {
  d.shape([[x0, y0, w, rows]], pal.skin, {});
  return shadeOf(pal.skin);
}

// ---------- SWAT ----------

function swatHead(c, pal) {
  const { d, fabric } = c;
  fabric([[-8, -54, 16, 1], [-11, -53, 22, 1], [-13, -52, 26, 1], [-14, -51, 28, 9]], 'jacket', -14, -54);
  d.shape([[-14, -43, 28, 2]], pal.helmBand, { flat: true });
  d.shape([[-10, -49, 8, 3], [2, -49, 8, 3]], pal.gog, { line: true }); // goggles pushed up
  d.rect(-9, -49, 2, 1, pal.glint);
  d.rect(3, -49, 2, 1, pal.glint);
  d.rect(-14, -46, 28, 1, LINE); // goggle strap
  fabric([[-14, -42, 6, 8], [8, -42, 6, 8]], 'jacket', -14, -42, { line: true });
  d.shape([[-8, -42, 16, 8]], pal.skin, {});
  eye(d, pal, -6, -39);
  eye(d, pal, 4, -39);
  d.rect(-6, -41, 4, 1, LINE); // brows
  d.rect(2, -41, 4, 1, LINE);
  d.px(0, -38, shadeOf(pal.skin));
  d.px(0, -37, shadeOf(pal.skin));
  d.rect(-2, -35, 4, 1, LINE); // mouth
  d.px(-7, -37, shadeOf(pal.skin));
  d.shape([[-9, -34, 18, 2]], pal.collar, { flat: true });
  if (pal.accent) d.rect(-1, -53, 2, 2, pal.accent);
}

function swatTorso(c, pal) {
  const { d, fabric } = c;
  fabric([[-11, -33, 22, 16]], 'jacket', -11, -33);
  d.shape([[-10, -32, 20, 13]], pal.carrier, {});
  d.shape([[-9, -33, 4, 3], [5, -33, 4, 3]], pal.camo[1], { flat: true });
  for (const x of [-9, -2, 5]) {
    d.shape([[x, -28, 5, 5]], pal.pouch, { line: true });
    d.rect(x, -28, 5, 1, lightOf(pal.pouch));
    d.px(x + 2, -26, shadeOf(pal.pouch));
  }
  d.shape([[-9, -31, 4, 2]], lightOf(pal.carrier), { line: true }); // radio patch
  d.shape([[4, -31, 5, 2]], pal.camo[2], { line: true }); // name tape
  d.rect(0, -32, 1, 3, LINE);
  d.rect(-11, -19, 22, 2, pal.helmBand);
  d.rect(-1, -19, 3, 2, lightOf(pal.glove)); // buckle
}

function swatPack(c, pal) {
  const { d } = c;
  d.shape([[-19, -35, 6, 21]], pal.pack, { line: true });
  d.rect(-18, -34, 2, 1, SPECULAR);
  d.px(-18, -33, SPECULAR);
  d.px(-17, -33, lightOf(pal.pack));
  d.rect(-18, -29, 5, 1, shadeOf(pal.pack));
  d.rect(-18, -24, 5, 1, shadeOf(pal.pack));
}

function swatLegs(c, pal) {
  const { d, fabric } = c;
  fabric([[-9, -17, 9, 12]], 'pants', -9, -17, { line: true });
  fabric([[0, -17, 9, 12]], 'pants', 0, -17, { line: true });
  d.shape([[-8, -11, 7, 3]], pal.helmBand, { line: true }); // knee pads
  d.shape([[1, -11, 7, 3]], pal.helmBand, { line: true });
  d.shape([[5, -16, 4, 5]], pal.rifle, { line: true }); // holster
  d.px(6, -15, pal.rifleLight);
  d.shape([[-11, -5, 11, 4]], pal.boot, { line: true });
  d.shape([[0, -5, 11, 4]], pal.boot, { line: true });
  d.rect(-11, -2, 11, 1, LINE);
  d.rect(0, -2, 11, 1, LINE);
  d.px(-9, -4, lightOf(pal.boot));
  d.px(2, -4, lightOf(pal.boot));
}

/** Rifle held diagonally across the chest + arms. */
function arms(c, pal, hand) {
  const { d, fabric } = c;
  fabric([[-15, -33, 5, 12]], 'jacket', -15, -33, { line: true });
  fabric([[10, -33, 5, 10]], 'jacket', 10, -33, { line: true });
  if (pal.accent) d.shape([[-15, -28, 5, 2]], pal.accent, { flat: true });
  else if (pal.head === 'cloth') d.shape([[-15, -28, 5, 2]], pal.accent, { flat: true });
  const g = [];
  for (let i = 0; i < 24; i++) g.push([-10 + i, -17 - Math.floor(i / 2), 1, 3]);
  d.shape(g, pal.rifle, { line: true });
  if (pal.wood) {
    d.shape([[-10, -17, 5, 3], [3, -22, 6, 4]], pal.wood, { line: true });
  } else {
    d.rect(2, -24, 8, 1, pal.rifleLight);
    d.shape([[-2, -16, 3, 5]], pal.rifle, { line: true });
  }
  d.shape([[-14, -22, 6, 6]], hand, { line: true }); // left hand on the stock
  d.shape([[5, -27, 6, 5]], hand, { line: true }); // right hand on the fore-end
  d.rect(-13, -21, 3, 1, lightOf(hand));
}

function swatPortrait(grid, pal) {
  const c = kit(grid, pal);
  swatPack(c, pal);
  swatLegs(c, pal);
  swatTorso(c, pal);
  arms(c, pal, pal.glove);
  swatHead(c, pal);
}

// ---------- terrorist ----------

function terrorHead(c, pal) {
  const { d } = c;
  d.shape([[-7, -54, 14, 1], [-9, -53, 18, 1], [-11, -52, 22, 1], [-12, -51, 24, 17]], pal.cloth, {});
  d.shape([[-10, -34, 20, 1]], shadeOf(pal.cloth), { flat: true });
  d.shape([[-9, -45, 18, 6]], pal.skin, {}); // eye slit
  d.rect(-9, -46, 18, 1, LINE);
  eye(d, pal, -6, -43);
  eye(d, pal, 4, -43);
  d.rect(-7, -45, 5, 1, LINE); // heavy brows
  d.rect(3, -45, 5, 1, LINE);
  d.px(0, -42, shadeOf(pal.skin));
  d.shape([[-15, -42, 4, 8]], pal.cloth, { line: true }); // knot tail
  d.rect(-9, -38, 1, 3, shadeOf(pal.cloth)); // folds
  d.rect(7, -38, 1, 3, shadeOf(pal.cloth));
  d.shape([[-9, -33, 18, 2]], shadeOf(pal.jacket), { flat: true });
}

function terrorTorso(c, pal) {
  const { d } = c;
  d.shape([[-11, -33, 22, 16]], pal.jacket, {});
  d.shape([[-9, -32, 18, 13]], pal.carrier, {});
  for (const x of [-7, -2, 3]) {
    d.shape([[x, -28, 4, 7]], pal.pouch, { line: true });
    d.rect(x, -28, 4, 1, lightOf(pal.pouch));
  }
  d.shape([[-10, -33, 3, 3], [7, -33, 3, 3]], pal.carrier, { line: true });
  d.rect(-11, -19, 22, 2, shadeOf(pal.jacket));
  d.shape([[-2, -19, 4, 2]], pal.rifleLight, { flat: true });
}

function terrorLegs(c, pal) {
  const { d } = c;
  d.shape([[-9, -17, 9, 12]], pal.pants, { line: true });
  d.shape([[0, -17, 9, 12]], pal.pants, { line: true });
  d.rect(-4, -14, 1, 5, shadeOf(pal.pants));
  d.rect(5, -14, 1, 5, shadeOf(pal.pants));
  d.shape([[-11, -5, 11, 4]], pal.boot, { line: true });
  d.shape([[0, -5, 11, 4]], pal.boot, { line: true });
  d.rect(-11, -2, 11, 1, LINE);
  d.rect(0, -2, 11, 1, LINE);
}

function terrorPortrait(grid, pal) {
  const c = kit(grid, pal);
  terrorLegs(c, pal);
  terrorTorso(c, pal);
  // sleeves use the jacket colour; hands are bare
  const { d } = c;
  d.shape([[-15, -33, 5, 12]], pal.jacket, { line: true });
  d.shape([[10, -33, 5, 10]], pal.jacket, { line: true });
  d.shape([[-15, -28, 5, 2]], pal.accent, { flat: true });
  arms(c, { ...pal, camo: undefined }, pal.skin);
  terrorHead(c, pal);
}

// ---------- hostage ----------

function hostagePortrait(grid, pal) {
  const { d } = kit(grid, pal);
  d.shape([[-9, -17, 9, 12]], pal.pants, { line: true });
  d.shape([[0, -17, 9, 12]], pal.pants, { line: true });
  d.shape([[-11, -5, 11, 4]], pal.shoe, { line: true });
  d.shape([[0, -5, 11, 4]], pal.shoe, { line: true });
  d.shape([[-11, -33, 22, 16]], pal.shirt, {});
  d.rect(-11, -19, 22, 2, pal.belt);
  d.rect(-1, -19, 3, 2, pal.buckle);
  d.rect(0, -30, 1, 10, shadeOf(pal.shirt)); // placket
  for (const y of [-28, -25, -22]) d.px(0, y, SPECULAR);
  d.shape([[-5, -33, 10, 3]], lightOf(pal.shirt), { line: true }); // collar
  d.shape([[-17, -48, 5, 18]], pal.shirt, { line: true }); // raised arms
  d.shape([[12, -48, 5, 18]], pal.shirt, { line: true });
  d.shape([[-18, -53, 6, 6]], pal.skin, { line: true }); // open hands
  d.shape([[12, -53, 6, 6]], pal.skin, { line: true });
  d.shape([[-10, -54, 20, 21]], pal.skin, {}); // head
  d.shape([[-10, -54, 20, 8]], pal.hair, {});
  d.rect(-10, -47, 3, 4, pal.hair);
  d.rect(7, -47, 3, 4, pal.hair);
  eye(d, pal, -6, -43);
  eye(d, pal, 4, -43);
  d.rect(-7, -45, 4, 1, LINE);
  d.rect(3, -45, 4, 1, LINE);
  d.px(0, -40, shadeOf(pal.skin));
  d.rect(-2, -36, 4, 1, LINE); // worried mouth
}

/** Portrait grid (PORTRAIT_W x PORTRAIT_H, outline included) for a resolved palette. */
export function buildPortraitGrid(pal) {
  const grid = createGrid(PORTRAIT_W, PORTRAIT_H);
  if (pal.kind === 'hostage') hostagePortrait(grid, pal);
  else if (pal.head === 'cloth') terrorPortrait(grid, pal);
  else swatPortrait(grid, pal);
  return addOutline(grid);
}
