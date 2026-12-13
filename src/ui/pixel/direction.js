// 8-direction helpers. Pure, no DOM. Angle 0 = east, grows clockwise on screen (y down).
export const DIR = Object.freeze({ E: 0, SE: 1, S: 2, SW: 3, W: 4, NW: 5, N: 6, NE: 7 });

const TAU = Math.PI * 2;
const SECTOR = Math.PI / 4;

/** Angle (rad) -> direction index 0..7 (E, SE, S, SW, W, NW, N, NE). Sector borders belong to the next sector. */
export function angleToDir8(angle) {
  const a = ((angle % TAU) + TAU) % TAU;
  return Math.floor(a / SECTOR + 0.5) % 8;
}

// Only 5 directions are drawn; the others mirror them horizontally.
const MIRROR = [
  { base: DIR.E, flip: false },
  { base: DIR.SE, flip: false },
  { base: DIR.S, flip: false },
  { base: DIR.SE, flip: true },
  { base: DIR.E, flip: true },
  { base: DIR.NE, flip: true },
  { base: DIR.N, flip: false },
  { base: DIR.NE, flip: false },
];

/** dir 0..7 -> { base, flip }: which drawn direction to use and whether to mirror it. */
export function dirMirror(dir) {
  return MIRROR[((dir % 8) + 8) % 8];
}
