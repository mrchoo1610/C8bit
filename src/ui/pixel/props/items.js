// Items and FX sprites in the shared outline style: flashbang can, weapons (carbine / pistol / AK), muzzle flash, casings. Pure grids.
import { ENV, OUTLINE, SPECULAR, getPalette, lightOf, shadeOf } from '../palette.js';
import { addOutline, createGrid, createPen } from '../chars/sprite-grid.js';

const pal = getPalette('swat');
const ak = getPalette('terror');

function mk(w, h, ax, ay, fn) {
  const g = createGrid(w, h);
  fn(createPen(g, ax, ay));
  return g;
}

/** Flashbang can (6x9 incl. outline): dark body, red stripe, pin ring on top. */
export function buildFlashbangGrid(armed = false) {
  const g = mk(8, 11, 1, 1, (d) => {
    d.shape([[0, 2, 5, 6]], '#3c424a', {});
    d.shape([[0, 4, 5, 1]], armed ? '#ff4a4a' : '#c24a4a', { flat: true });
    d.shape([[1, 1, 3, 1]], '#8a919b', { flat: true }); // cap + lever
    d.px(4, 0, '#cfd2d6'); d.px(5, 0, '#cfd2d6'); // pin ring
    d.px(0, 3, SPECULAR);
  });
  return addOutline(g);
}

/** Frag grenade (8x11 incl. outline): dark green rounded body with a segment grid, grey lever, pin ring; blinks red when armed. */
export function buildFragGrid(armed = false) {
  const g = mk(8, 11, 1, 1, (d) => {
    d.shape([[1, 2, 3, 1], [0, 3, 5, 4], [1, 7, 3, 1]], armed ? '#4f7a3f' : '#3d5a34', {});
    d.shape([[0, 5, 5, 1]], '#2b3f26', { flat: true }); // segment groove
    d.shape([[2, 3, 1, 4]], '#2b3f26', { flat: true });
    d.shape([[1, 1, 3, 1]], '#8a919b', { flat: true }); // neck + lever
    d.px(4, 0, armed ? '#ff4a4a' : '#cfd2d6'); d.px(5, 0, armed ? '#ff4a4a' : '#cfd2d6'); // pin ring (red when armed)
    d.px(1, 3, SPECULAR);
  });
  return addOutline(g);
}

/** Muzzle flash, 3 frames: big star, medium, small (odd sizes, centre = muzzle). */
export function buildFlashGrid(frame) {
  const r = [3, 2, 1][frame];
  const s = r * 2 + 1;
  const g = createGrid(s, s);
  const set = (x, y, c) => { g.px[(r + y) * s + r + x] = c; };
  for (let i = -r; i <= r; i++) { set(i, 0, '#ffd34a'); set(0, i, '#ffd34a'); }
  if (r >= 2) for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) set(x, y, '#ffb43a');
  if (r === 3) for (const [x, y] of [[2, 2], [-2, 2], [2, -2], [-2, -2]]) set(x, y, '#ffe9a0');
  set(0, 0, '#fff6c8');
  if (r >= 2) for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) set(x, y, '#ffeaa0');
  return g;
}

/** Spent brass casing (2 px). */
export function buildCasingGrid(v = 0) {
  const g = createGrid(v % 2 ? 2 : 1, v % 2 ? 1 : 2);
  g.px[0] = ENV.brass;
  g.px[1] = ENV.brassLight;
  return g;
}

const WEAPONS = {
  // side views, muzzle to the right
  carbine: [16, 7, (d) => {
    d.shape([[1, 2, 10, 2]], pal.rifle, {});
    d.shape([[11, 3, 4, 1]], pal.rifle, { flat: true });
    d.shape([[3, 4, 3, 2]], pal.rifle, {}); // magazine
    d.shape([[0, 2, 3, 3]], shadeOf(pal.rifle), {}); // stock
    d.px(4, 2, pal.rifleLight); d.px(8, 2, pal.rifleLight);
  }],
  pistol: [8, 7, (d) => {
    d.shape([[0, 1, 6, 2]], pal.rifle, {});
    d.shape([[0, 3, 2, 3]], shadeOf(pal.rifle), {}); // grip
    d.px(2, 1, pal.rifleLight); d.px(4, 1, pal.rifleLight);
  }],
  ak: [17, 7, (d) => {
    d.shape([[3, 2, 10, 2]], ak.rifle, {});
    d.shape([[13, 3, 3, 1]], ak.rifle, { flat: true });
    d.shape([[0, 2, 4, 3]], ak.wood, {}); // wooden stock
    d.shape([[8, 2, 4, 2]], ak.wood, {}); // handguard
    d.shape([[6, 4, 2, 3]], ak.rifle, {}); // curved magazine
    d.px(5, 2, ak.rifleLight); d.px(7, 2, ak.rifleLight);
  }],
};
export const WEAPON_NAMES = Object.freeze(Object.keys(WEAPONS));

/** Standalone weapon sprite (outlined) for a weapon type: 'carbine' | 'pistol' | 'ak'. */
export function buildWeaponGrid(name) {
  const [w, h, fn] = WEAPONS[name];
  return addOutline(mk(w + 2, h + 2, 1, 1, fn));
}

export { OUTLINE, lightOf };
