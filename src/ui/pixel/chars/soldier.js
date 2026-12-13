// In-game SWAT / terrorist frames (chibi, ~26 px tall). Five drawn views: S, SE, E, NE, N (the rest mirror).
// SWAT: camo helmet + camo fatigues + dark plate carrier + backpack. Terrorist: cloth head, jacket, chest rig, AK.
import { DIR } from '../direction.js';
import { LINE, SPECULAR, lightOf, shadeOf } from '../palette.js';
import { addOutline, createGrid, createPen } from './sprite-grid.js';
import { ANCHOR_X, ANCHOR_Y, FRAME_H, FRAME_W, makePose } from './frame-common.js';

/** Muzzle position (art px from the feet) for the drawn directions; mirrored directions flip x. */
export const MUZZLE = {
  [DIR.E]: { x: 9, y: -11 },
  [DIR.SE]: { x: 9, y: -7 },
  [DIR.S]: { x: 1, y: -12 },
  [DIR.NE]: { x: 9, y: -17 },
  [DIR.N]: { x: 4, y: -17 },
};

// ---------- small helpers ----------

/** Paint cloth: camo for SWAT, flat palette colour (role) for terrorists. ox/oy anchor the camo to the part. */
function fabric(c, rects, role, ox, oy, extra = {}) {
  const { d, pal } = c;
  if (pal.camo) d.shape(rects, null, { camo: { seed: pal.seed, pal, ox, oy }, ...extra });
  else d.shape(rects, pal[role], extra);
}

const isSwat = (c) => c.pal.head === 'helmet';

// ---------- head ----------

function helmetDome(c, x0, w, by, back) {
  const { d, pal } = c;
  const hw = w / 2;
  fabric(c, [[-hw + 3 + x0, -25 + by, w - 6, 1], [-hw + 1 + x0, -24 + by, w - 2, 1], [-hw + x0, -23 + by, w, 4]], 'jacket', -hw + x0, -25);
  d.shape([[-hw + x0, -19 + by, w, 1]], pal.helmBand, { flat: true });
  if (back) {
    fabric(c, [[-hw + x0, -18 + by, w, 3]], 'jacket', -hw + x0, -18);
    d.shape([[-2 + x0, -16 + by, 4, 1]], pal.skin, {});
  }
}

function headHelmetFront(c, ox, by) {
  const { d, pal } = c;
  helmetDome(c, ox, 14, by, false);
  fabric(c, [[-7 + ox, -18 + by, 3, 3], [4 + ox, -18 + by, 3, 3]], 'jacket', -7 + ox, -18, { line: true });
  d.shape([[-4 + ox, -18 + by, 8, 3]], pal.skin);
  d.px(-3 + ox, -17 + by, pal.eye);
  d.px(2 + ox, -17 + by, pal.eye);
  d.px(-1 + ox, -16 + by, shadeOf(pal.skin));
  d.shape([[-4 + ox, -15 + by, 8, 1]], pal.collar, { flat: true });
  if (pal.accent) d.px(ox - 1, -24 + by, pal.accent); // leader marker on the helmet
}

function headHelmet34(c, by) {
  const { d, pal } = c;
  helmetDome(c, 1, 14, by, false);
  fabric(c, [[-6, -18 + by, 4, 3], [5, -18 + by, 2, 3]], 'jacket', -6, -18, { line: true });
  d.shape([[-2, -18 + by, 7, 3]], pal.skin);
  d.px(-1, -17 + by, pal.eye);
  d.px(3, -17 + by, pal.eye);
  d.px(1, -16 + by, shadeOf(pal.skin));
  d.shape([[-3, -15 + by, 8, 1]], pal.collar, { flat: true });
  if (pal.accent) d.px(0, -24 + by, pal.accent);
}

function headHelmetSide(c, by) {
  const { d, pal } = c;
  helmetDome(c, 0, 12, by, false);
  fabric(c, [[-6, -18 + by, 6, 3]], 'jacket', -6, -18, { line: true });
  d.shape([[0, -18 + by, 5, 3]], pal.skin);
  d.px(3, -17 + by, pal.eye);
  d.px(5, -17 + by, pal.skin);
  d.shape([[-2, -15 + by, 6, 1]], pal.collar, { flat: true });
  if (pal.accent) d.px(1, -24 + by, pal.accent);
}

function headHelmetBack(c, by, ox) {
  const { d, pal } = c;
  helmetDome(c, ox, 14, by, true);
  if (ox) d.shape([[5, -18 + by, 1, 2]], pal.skin);
  d.shape([[-3 + ox, -15 + by, 6, 1]], pal.collar, { flat: true });
  if (pal.accent) d.px(ox, -24 + by, pal.accent);
}

// terrorist: dark cloth head, no helmet, eye slit
function clothDome(c, x0, w, by) {
  const { d, pal } = c;
  const hw = w / 2;
  d.shape([[-hw + 2 + x0, -25 + by, w - 4, 1], [-hw + x0, -24 + by, w, 9]], pal.cloth, {});
}

function headClothFront(c, ox, by, side) {
  const { d, pal } = c;
  clothDome(c, ox, 10, by);
  const sx = side ? 1 : 0;
  d.shape([[-4 + ox + sx, -21 + by, 8 - sx, 2]], pal.skin);
  d.px(-3 + ox + sx, -20 + by, pal.eye);
  d.px(2 + ox + sx, -20 + by, pal.eye);
  d.px(-3 + ox + sx, -21 + by, pal.cloth); // brow
  d.px(2 + ox + sx, -21 + by, pal.cloth);
  d.px(ox + 3, -16 + by, shadeOf(pal.cloth));
}

function headClothSide(c, by) {
  const { d, pal } = c;
  clothDome(c, 0, 10, by);
  d.shape([[0, -21 + by, 5, 2]], pal.skin);
  d.px(3, -20 + by, pal.eye);
  d.px(-5, -17 + by, pal.cloth); // knot tail
  d.px(-5, -16 + by, pal.cloth);
}

function headClothBack(c, by, ox) {
  const { d, pal } = c;
  clothDome(c, ox, 10, by);
  d.px(-4 + ox, -17 + by, shadeOf(pal.cloth)); // knot
  d.px(-4 + ox, -16 + by, pal.cloth);
}

// ---------- legs ----------

function legsFront(c) {
  const { d, pal, pose } = c;
  for (const [x0, lift, bx] of [[-4, pose.liftL, -5], [0, pose.liftR, 0]]) {
    fabric(c, [[x0, -8, 4, 5 - lift]], 'pants', x0, -8 - lift);
    d.shape([[bx, -3 - lift, 5, 2]], pal.boot, { line: true });
  }
  d.shape([[2, -7, 2, 2]], isSwat(c) ? pal.rifle : shadeOf(pal.pants), { flat: true }); // holster / pocket
}

function legsSide(c) {
  const { d, pal, pose } = c;
  const s = pose.stride;
  const far = -s;
  fabric(c, [[-1 + far, -8, 3, 5 - (far < 0 ? 1 : 0)]], 'pants', -1, -9, { line: true });
  d.shape([[-1 + far, -3 - (far < 0 ? 1 : 0), 4, 2]], shadeOf(pal.boot), { flat: true });
  fabric(c, [[-1 + s, -8, 3, 5 - (s < 0 ? 1 : 0)]], 'pants', 1, -8, { line: true });
  d.shape([[-1 + s, -3 - (s < 0 ? 1 : 0), 4, 2]], pal.boot, { line: true });
  d.px(1 + s, -3 - (s < 0 ? 1 : 0), lightOf(pal.boot));
}

// ---------- torso ----------

function pouches(c, y) {
  const { d, pal } = c;
  for (const x of [-4, -1, 2]) {
    d.shape([[x, y, 2, 2]], pal.pouch, { line: true });
    d.px(x, y, lightOf(pal.pouch));
  }
}

function torsoFront(c, back) {
  const { d, pal, pose } = c;
  const by = pose.by;
  fabric(c, [[-4, -15 + by, 8, 7 - by]], 'jacket', -4, -15);
  if (back) {
    if (pal.pack) packBack(c, -4, 8);
    else {
      d.shape([[-3, -14 + by, 6, 5 - by]], pal.carrier, {});
      d.rect(-1, -13 + by, 1, 4 - by, LINE);
    }
  } else if (isSwat(c)) {
    d.shape([[-4, -14 + by, 8, 6 - by]], pal.carrier, {});
    pouches(c, -12);
    d.rect(-4, -9, 8, 1, LINE);
  } else {
    d.shape([[-3, -14 + by, 6, 5 - by]], pal.carrier, {});
    pouches(c, -12);
    d.rect(-4, -9, 8, 1, shadeOf(pal.jacket));
  }
}

function packBack(c, x0, w) {
  const { d, pal, pose } = c;
  const by = pose.by;
  d.shape([[x0, -15 + by, w, 7 - by]], pal.pack, { line: true });
  d.px(x0 + 1, -14 + by, SPECULAR);
  d.px(x0 + 2, -14 + by, lightOf(pal.pack));
  d.rect(x0 + 1, -12 + by, w - 2, 1, shadeOf(pal.pack));
  d.rect(x0 + 2, -11 + by, 1, 2, LINE);
  d.rect(x0 + w - 3, -11 + by, 1, 2, LINE);
}

function armsFront(c, back) {
  const { d, pal, pose } = c;
  const by = pose.by;
  const aL = pose.swing;
  const aR = -pose.swing;
  fabric(c, [[-6, -14 + by + aL, 2, 4]], 'jacket', -6, -14, { line: true });
  fabric(c, [[4, -14 + by + aR, 2, 4]], 'jacket', 4, -14, { line: true });
  const hand = isSwat(c) ? pal.glove : pal.skin;
  d.shape([[back ? -6 : -5, -10 + by + aL, 2, 2]], hand, { line: true });
  d.shape([[back ? 4 : 3, -10 + by + aR, 2, 2]], hand, { line: true });
  if (pal.accent) d.shape([[-6, -12 + by + aL, 2, 1]], pal.accent, { flat: true });
}

// ---------- weapons ----------

function gunDiag(c, x0, y0, slope) {
  const { d, pal, pose } = c;
  const by = pose.by;
  const rects = [];
  for (let i = 0; i < 10; i++) rects.push([x0 + i, y0 + by + slope * Math.floor(i / 2), 1, 2]);
  d.shape(rects, pal.rifle, { line: false });
  if (pal.wood) d.shape([[x0 + 1, y0 + by + slope, 2, 2], [x0 + 3, y0 + by + slope * 1, 2, 2]], pal.wood, { flat: true });
  d.px(x0 + 5, y0 + by + slope * 2 - (slope > 0 ? 1 : 0), pal.rifleLight);
}

function gunSide(c, y) {
  const { d, pal, pose } = c;
  const by = pose.by;
  d.shape([[-2, y + by, 10, 2]], pal.rifle, {});
  d.shape([[0, y - 1 + by, 5, 1]], pal.rifleLight, { flat: true });
  d.shape([[2, y + 2 + by, 1, 3]], pal.rifle, { flat: true });
  if (pal.wood) {
    d.shape([[-2, y + by, 3, 2]], pal.wood, {});
    d.shape([[4, y + by, 3, 2]], pal.wood, {});
  }
  d.px(8, y + by, pal.rifleLight);
}

// ---------- per-direction drawings ----------

function viewS(c) {
  const { d, pal, pose } = c;
  const by = pose.by;
  legsFront(c);
  torsoFront(c, false);
  d.shape([[0, -13 + by, 3, 6]], pal.rifle, { line: true }); // carbine pointing at the viewer
  d.px(1, -13 + by, pal.rifleLight);
  if (pal.wood) d.px(2, -9 + by, pal.wood);
  armsFront(c, false);
  if (isSwat(c)) headHelmetFront(c, 0, by);
  else headClothFront(c, 0, by, false);
}

function viewSE(c) {
  const { d, pal, pose } = c;
  const by = pose.by;
  if (pal.pack) d.shape([[-9, -15 + by, 4, 8 - by]], pal.pack, { line: true });
  if (pal.pack) { d.px(-8, -14 + by, SPECULAR); }
  legsFront(c);
  torsoFront(c, false);
  gunDiag(c, 0, -11, 1);
  armsFront(c, false);
  d.shape([[3, -10 + by, 2, 2]], isSwat(c) ? pal.glove : pal.skin, { line: true });
  if (isSwat(c)) headHelmet34(c, by);
  else headClothFront(c, 1, by, true);
}

function viewE(c) {
  const { d, pal, pose } = c;
  const by = pose.by;
  if (pal.pack) {
    d.shape([[-8, -16 + by, 5, 9 - by]], pal.pack, { line: true });
    d.px(-7, -15 + by, SPECULAR);
    d.px(-6, -15 + by, lightOf(pal.pack));
    d.rect(-7, -12 + by, 4, 1, shadeOf(pal.pack));
  }
  legsSide(c);
  fabric(c, [[-3, -15 + by, 6, 7 - by]], 'jacket', -3, -15);
  d.shape([[-3, -14 + by, 6, 6 - by]], pal.carrier, {});
  d.shape([[2, -12, 2, 2]], pal.pouch, { line: true });
  d.px(2, -12, lightOf(pal.pouch));
  d.rect(-3, -9, 6, 1, LINE);
  fabric(c, [[-2, -14 + by, 3, 2]], 'jacket', -2, -14, { line: true });
  gunSide(c, -12);
  d.shape([[3, -12 + by, 2, 2]], isSwat(c) ? pal.glove : pal.skin, { line: true });
  d.shape([[-1, -11 + by, 2, 2]], isSwat(c) ? pal.glove : pal.skin, { line: true });
  if (pal.accent) d.px(-2, -13 + by, pal.accent);
  if (isSwat(c)) headHelmetSide(c, by);
  else headClothSide(c, by);
}

function viewNE(c) {
  const by = c.pose.by;
  gunDiag(c, 0, -14, -1);
  legsFront(c);
  torsoFront(c, true);
  armsFront(c, true);
  if (isSwat(c)) headHelmetBack(c, by, 1);
  else headClothBack(c, by, 1);
}

function viewN(c) {
  const { d, pal, pose } = c;
  const by = pose.by;
  d.shape([[3, -13 + by, 2, 6]], pal.rifle, { line: true }); // carbine muzzle up, held at the right
  legsFront(c);
  torsoFront(c, true);
  armsFront(c, true);
  if (isSwat(c)) headHelmetBack(c, by, 0);
  else headClothBack(c, by, 0);
}

const VIEWS = { [DIR.S]: viewS, [DIR.SE]: viewSE, [DIR.E]: viewE, [DIR.NE]: viewNE, [DIR.N]: viewN };

/** Magazine well (local px, top-left of the 2x3 mag) per drawn direction, relative to the pose's body bob. */
const MAG_AT = {
  [DIR.S]: { x: 1, y: -9 },
  [DIR.SE]: { x: 4, y: -8 },
  [DIR.E]: { x: 4, y: -10 },
  [DIR.NE]: { x: 4, y: -13 },
  [DIR.N]: { x: 4, y: -10 },
};

/** Reload: f0 the old mag slides out, f1 it falls away from the gun, f2 a fresh (lighter) mag is seated. */
function reloadMag(c, baseDir) {
  const { d, pal, pose } = c;
  const m = MAG_AT[baseDir];
  const y = m.y + pose.by;
  if (pose.reload === 0) d.shape([[m.x, y + 1, 2, 3]], pal.rifle, { line: true });
  else if (pose.reload === 1) d.shape([[m.x + 1, y + 3, 2, 3]], pal.rifle, { line: true });
  else d.shape([[m.x, y, 2, 3]], pal.rifleLight, { line: true });
}

/** Flinch: the head and helmet snap back `lean` px (rows above the collar); the body stays. */
function leanHead(grid, lean) {
  const headRows = ANCHOR_Y - 16; // frame rows 0..headRows hold the head (local y <= -16)
  for (let y = 0; y <= headRows; y++) {
    const row = y * grid.w;
    for (let x = 0; x < grid.w; x++) {
      const sx = x + lean;
      grid.px[row + x] = sx < grid.w ? grid.px[row + sx] : null;
    }
  }
}

/** One soldier frame as a pixel grid (outline included). baseDir is one of the 5 drawn directions. */
export function buildSoldierGrid(pal, baseDir, anim, f) {
  const grid = createGrid(FRAME_W, FRAME_H);
  const c = { d: createPen(grid, ANCHOR_X, ANCHOR_Y), pal, pose: makePose(anim, f) };
  VIEWS[baseDir](c);
  if (c.pose.reload >= 0) reloadMag(c, baseDir);
  if (c.pose.lean > 0) leanHead(grid, c.pose.lean);
  return addOutline(grid);
}
