// Wall-mounted fire extinguisher sprites (7×12 art px), intact and burst, in the P13e/P13f style:
// 1 px outline, light from the top-left, 2-step shading. Pure: returns pixel grids (no DOM).
import { OUTLINE } from '../palette.js';
import { createGrid } from '../chars/sprite-grid.js';

export const EXT_W = 7;
export const EXT_H = 12;

const RED = '#c42a24';
const RED_LIGHT = '#e85048';
const RED_DARK = '#8e1c18';
const STEEL = '#b8bcc0';
const STEEL_DARK = '#7a8086';
const HOSE = '#202326';
const LABEL = '#efe6cf';
const POWDER = '#f2f2ee';

// rows of 7 chars: o outline, r red, l light, d dark, s steel, t steel dark, h hose, w label, p powder, . empty
const INTACT = [
  '..oo...',
  '.otso..',
  '.osshh.',
  'oollrdh',
  'olrrrdh',
  'olwwrdh',
  'olwwrd.',
  'olrrrd.',
  'olrrrdo',
  'olrrrdo',
  '.ordddo',
  '..ooo..',
];
const BROKEN = [
  '.......',
  '..p.p..',
  '.optpo.',
  'oodlpd.',
  'olrrpdh',
  'olwwrdh',
  'oldwrd.',
  'olrrdd.',
  'olrdrdo',
  'olrrrdo',
  '.ordddo',
  '..ooo..',
];
const COLORS = { o: OUTLINE, r: RED, l: RED_LIGHT, d: RED_DARK, s: STEEL, t: STEEL_DARK, h: HOSE, w: LABEL, p: POWDER };

function fromRows(rows) {
  const g = createGrid(EXT_W, EXT_H);
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') g.px[y * EXT_W + x] = COLORS[ch]; }));
  return g;
}

/** Pixel grid { w, h, px[] } of the extinguisher: intact or burst. */
export const extinguisherGrid = (broken = false) => fromRows(broken ? BROKEN : INTACT);

/** White powder residue on the floor under a burst canister: [dx, dy] around the wall foot. */
export const RESIDUE = [[-3, 0], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [-2, 1], [-1, 1], [0, 1], [1, 1], [3, 1], [-4, 1], [0, 2], [-1, 2], [2, 2]];
