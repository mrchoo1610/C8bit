// Cover props (COVER tiles): desks, cabinets, printers, coolers, plants, reception, gates, sofas, tables, barricade pieces.
// Every painter fills one 16x23 cover sprite (see prop-grid.js) in the shared style; `finishCover` adds the common cover cue.
import { ENV, OUTLINE, lightOf, shadeOf } from '../palette.js';
import { createCover, finishCover, glowOn, joinOf, unit } from './prop-grid.js';

const PLANT_SPOTS = [[3, 3], [9, 2], [6, 7], [11, 8], [4, 11], [9, 12]];

function monitor(c, x, y, on, tint = ENV.screenOn) {
  c.cap(x, y, 6, 4, '#262a32');
  c.cap(x + 1, y + 1, 4, 2, on ? tint : ENV.screenOff);
  c.capPx(x + 2, y + 3, '#262a32');
  if (on) c.capPx(x + 1, y + 1, lightOf(tint));
  else c.capPx(x + 4, y + 1, '#394049'); // glint on the dark glass
  c.cap(x + 2, y + 4, 2, 1, '#3a4049'); // stand
}

function desk(c, v) {
  const wood = ENV.wood;
  c.base(v.on ? glowOn(wood, ENV.screenOn, 0.18) : wood, ENV.woodFace);
  c.cap(0, 0, 16, 16, wood);
  if (v.on) c.cap(3, 3, 10, 8, glowOn(wood, ENV.screenOn, 0.16)); // screen light spilling on the desk
  const top = v.partition ? 4 : 2;
  if (v.partition) {
    c.cap(0, 0, 16, 4, ENV.fabric);
    c.cap(0, 0, 16, 1, lightOf(ENV.fabric));
    c.cap(0, 3, 16, 1, shadeOf(ENV.fabric));
  }
  const mx = 5 + (v.side === 'r' ? 2 : v.side === 'l' ? -1 : 0);
  monitor(c, mx, top, v.on);
  c.cap(mx, top + 6, 6, 2, '#8d939c'); // keyboard
  c.cap(mx, top + 6, 6, 1, lightOf('#8d939c'));
  c.capPx(mx + 8, top + 6, '#3a4049'); // mouse
  if (v.papers) { c.cap(11, 10, 3, 3, ENV.paper); c.cap(12, 11, 2, 1, '#8a8f98'); c.capPx(13, 10, shadeOf(ENV.paper)); }
  if (v.mug) { c.cap(2, 11, 2, 2, '#d9dde3'); c.capPx(2, 11, '#b33a3a'); }
  c.face(2, 1, 12, 4, shadeOf(ENV.woodFace));
  c.face(3, 2, 10, 2, ENV.woodFace);
  c.facePx(7, 2, ENV.brass);
  c.facePx(8, 2, ENV.brass);
  finishCover(c);
}

function cabinet(c, v) {
  const m = ENV.metal;
  c.base(m, ENV.metalDark);
  c.slab(2, 2, 12, 12, lightOf(m));
  c.cap(4, 4, 8, 3, '#8c95a0'); // binders on top
  c.cap(4, 4, 8, 1, ENV.paper);
  if (v.variant) c.cap(5, 9, 6, 3, ENV.paper);
  for (const y of [0, 3]) {
    c.face(2, y + 1, 12, 2, shadeOf(ENV.metalDark));
    c.face(6, y + 1, 4, 1, lightOf(ENV.metalDark)); // handle
  }
  finishCover(c);
}

function printer(c) {
  const m = ENV.plastic;
  c.base(m, shadeOf(m));
  c.slab(1, 3, 14, 10, '#aab0b8');
  c.cap(3, 5, 8, 3, ENV.paper);
  c.cap(4, 6, 6, 1, '#8a8f98');
  c.cap(11, 10, 3, 2, '#2a2f37');
  c.capPx(12, 10, ENV.exitGreen);
  c.face(3, 2, 10, 2, '#23272e');
  finishCover(c);
}

function cooler(c) {
  c.base('#8c949e', '#69717b');
  c.cap(4, 1, 8, 8, '#6aa5d4'); // water bottle seen from above
  c.cap(5, 2, 3, 2, lightOf('#6aa5d4'));
  c.cap(5, 8, 6, 1, shadeOf('#6aa5d4'));
  c.cap(3, 10, 10, 4, '#b9bec6');
  c.facePx(5, 2, '#d04a4a');
  c.facePx(9, 2, '#4a8ad0');
  c.face(4, 3, 8, 1, shadeOf('#69717b'));
  finishCover(c);
}

function plant(c, v) {
  c.base(ENV.leaf, ENV.pot);
  c.cap(0, 0, 16, 16, shadeOf(ENV.leaf));
  PLANT_SPOTS.forEach(([x, y], i) => {
    const big = (i + v.variant) % 2 === 0;
    c.cap(x, y, big ? 4 : 3, big ? 3 : 3, ENV.leaf);
    c.cap(x, y, big ? 3 : 2, 1, ENV.leafLight);
  });
  c.capPx(8 + (v.variant % 3), 6, lightOf(ENV.leafLight));
  c.face(1, 1, 14, 4, ENV.pot);
  c.face(1, 1, 14, 1, lightOf(ENV.pot));
  finishCover(c);
}

function reception(c, v) {
  c.base(ENV.stone, '#5b4a3c'); // stone top, warm wood front panel
  c.cap(2, 2, 12, 12, lightOf(ENV.stone));
  c.cap(2, 12, 12, 1, shadeOf(ENV.stone));
  if (v.on) {
    c.cap(3, 2, 10, 8, glowOn(lightOf(ENV.stone), ENV.amber, 0.14));
    c.cap(4, 3, 7, 4, '#262a32');
    c.cap(5, 4, 5, 2, ENV.amber);
    c.capPx(5, 4, lightOf(ENV.amber));
    c.cap(5, 8, 5, 1, '#8d939c');
  } else {
    c.cap(4, 4, 3, 3, ENV.paper);
    c.cap(9, 8, 2, 2, '#2a2f37');
  }
  c.face(1, 1, 14, 4, shadeOf('#5b4a3c'));
  c.face(1, 1, 14, 1, lightOf('#5b4a3c'));
  if (v.plate) c.face(6, 2, 4, 2, ENV.brass);
  finishCover(c);
}

function gate(c, v) {
  const m = ENV.metal;
  c.base(m, ENV.metalDark);
  c.cap(2, 1, 12, 14, '#59626d');
  c.slab(6, 2, 4, 12, '#2f353d'); // pedestal
  c.cap(3, 7, 10, 2, '#7fa9bd'); // glass flap
  c.capPx(4, 7, '#d6ecf4');
  c.cap(7, 3, 2, 1, v.on ? ENV.ledRed : ENV.exitGreen);
  c.facePx(7, 2, v.on ? ENV.ledRed : ENV.exitGreen);
  c.facePx(8, 2, v.on ? ENV.ledRed : ENV.exitGreen);
  finishCover(c);
}

function sofa(c, v) {
  const col = v.variant % 2 ? ENV.armchair : ENV.sofa;
  c.base(col, shadeOf(col));
  c.cap(0, 0, 16, 5, shadeOf(col)); // back rest
  c.cap(0, 0, 16, 1, lightOf(col));
  c.cap(0, 5, 16, 11, col);
  c.cap(0, 5, 16, 1, shadeOf(shadeOf(col)));
  const j = c.join;
  if (!j.l) c.cap(1, 3, 2, 12, shadeOf(col)); // arm
  if (!j.r) c.cap(13, 3, 2, 12, shadeOf(col));
  c.cap(j.l ? 0 : 3, 6, (j.r ? 16 : 13) - (j.l ? 0 : 3), 8, lightOf(col));
  c.cap(7, 6, 1, 8, shadeOf(col)); // cushion seam
  c.face(1, 2, 14, 3, col);
  finishCover(c);
}

function armchair(c, v) {
  const col = v.variant % 2 ? ENV.sofa : ENV.armchair;
  c.base(col, shadeOf(col));
  c.cap(2, 1, 12, 5, shadeOf(col));
  c.cap(2, 1, 12, 1, lightOf(col));
  c.cap(2, 6, 12, 9, lightOf(col));
  c.cap(2, 4, 2, 11, shadeOf(col));
  c.cap(12, 4, 2, 11, shadeOf(col));
  c.face(2, 2, 12, 3, col);
  finishCover(c);
}

function table(c, v) {
  c.base('#6d5c4d', '#4d4036');
  c.cap(1, 1, 14, 14, lightOf('#6d5c4d'));
  c.cap(5, 5, 2, 2, '#e4e6ea');
  c.cap(9, 8, 2, 2, '#e4e6ea');
  c.capPx(5, 5, '#8a5a3a');
  if (v.variant) c.cap(3, 10, 3, 2, ENV.paper);
  c.face(2, 1, 2, 5, '#3a3128');
  c.face(12, 1, 2, 5, '#3a3128');
  finishCover(c);
}

function crateBox(c, tape) {
  c.base(ENV.crate, shadeOf(ENV.crate));
  c.cap(0, 0, 16, 16, ENV.crate);
  c.cap(7, 0, 2, 16, shadeOf(ENV.crate));
  c.cap(0, 5, 16, 1, shadeOf(ENV.crate));
  c.cap(0, 10, 16, 1, shadeOf(ENV.crate));
  c.cap(2, 2, 4, 1, lightOf(ENV.crate));
  c.cap(10, 7, 4, 1, lightOf(ENV.crate));
  c.face(7, 0, 2, 6, shadeOf(shadeOf(ENV.crate)));
  c.face(0, 2, 16, 1, shadeOf(shadeOf(ENV.crate)));
  if (tape) for (let i = 0; i < 12; i += 3) { c.capPx(2 + i, 2 + i, ENV.tape); c.capPx(3 + i, 2 + i, ENV.tape); c.capPx(2 + i, 3 + i, '#2a2418'); }
}

function barricade(c, v) {
  if (v.variant === 1) { // overturned desk + chair legs, taped
    c.base(ENV.wood, ENV.woodFace);
    c.cap(0, 0, 16, 16, lightOf(ENV.woodFace));
    c.cap(1, 8, 14, 1, shadeOf(ENV.woodFace));
    for (const x of [3, 7, 11]) c.cap(x, 2, 1, 5, '#2a2f37'); // chair legs
    c.cap(2, 2, 12, 1, '#2a2f37');
    c.cap(0, 12, 16, 2, ENV.tape);
    for (let x = 1; x < 16; x += 4) c.cap(x, 12, 2, 2, '#2a2418');
  } else {
    crateBox(c, v.variant === 0);
  }
  finishCover(c);
}

// ---------- pantry (P14c): kitchen counter run + LPG gas cylinder ----------

const LAMINATE = '#7b766c';
const CAB = '#4f5963';
const STEEL = '#aab2bb';
const GAS = Object.freeze({ body: '#c9502a', light: '#e8793a', dark: '#8f3414', band: '#e9e6dc', plate: '#30353d', collar: '#8c949e', valve: ENV.brass });

function disc(c, cx, cy, r, col) {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (Math.hypot(x - cx, y - cy) <= r) c.capPx(x, y, col);
}

/** Kitchen counter tile: laminate top over cabinet doors; `item` puts a sink, microwave or kettle on the top (joins left / right). */
function counter(c, v) {
  c.base(LAMINATE, CAB);
  c.cap(0, 0, 16, 16, LAMINATE);
  c.cap(0, 0, 16, 2, lightOf(LAMINATE)); // back edge catches the light
  c.cap(0, 14, 16, 2, shadeOf(LAMINATE));
  switch (v.item) {
    case 'sink':
      c.cap(2, 4, 12, 9, STEEL);
      c.cap(3, 5, 10, 7, shadeOf(STEEL));
      c.cap(4, 6, 8, 5, '#7d858e');
      c.capPx(8, 8, '#2a2f37'); // drain
      c.cap(7, 2, 2, 3, '#d0d6dc'); // tap
      c.capPx(7, 2, '#ffffff');
      c.cap(4, 4, 2, 1, lightOf(STEEL));
      break;
    case 'microwave':
      c.cap(2, 3, 12, 10, '#c9cdd3');
      c.cap(2, 3, 12, 1, lightOf('#c9cdd3'));
      c.cap(3, 5, 7, 6, '#23282f'); // door window
      c.cap(4, 6, 2, 1, '#394049');
      c.cap(11, 5, 2, 6, '#3a4048'); // control panel
      c.capPx(11, 6, ENV.exitGreen);
      c.capPx(12, 8, ENV.amber);
      c.cap(2, 12, 12, 1, shadeOf('#c9cdd3'));
      break;
    case 'kettle':
      disc(c, 7.5, 8.5, 4.5, '#b9c0c8');
      disc(c, 7, 8, 3, '#d3d9df');
      c.cap(11, 7, 3, 4, '#2a2f37'); // handle
      c.cap(2, 8, 2, 1, '#b9c0c8'); // spout
      c.capPx(7, 5, ENV.ledRed);
      c.cap(2, 11, 4, 3, '#d9dde3'); // a mug beside it
      c.capPx(2, 11, '#b33a3a');
      break;
    default: // plain: mugs, a tea tin and a dish rack
      c.cap(3, 5, 3, 3, '#d9dde3');
      c.capPx(3, 5, '#4a8ad0');
      c.cap(8, 4, 4, 5, '#9a7a3a');
      c.cap(8, 4, 4, 1, lightOf('#9a7a3a'));
      c.cap(4, 10, 8, 3, '#8d939c');
      c.cap(4, 10, 8, 1, lightOf('#8d939c'));
  }
  c.face(1, 1, 14, 4, shadeOf(CAB)); // cabinet doors
  c.face(3, 2, 4, 2, CAB);
  c.face(9, 2, 4, 2, CAB);
  c.facePx(6, 2, ENV.brass);
  c.facePx(9, 2, ENV.brass);
  finishCover(c);
}

/** LPG gas cylinder (squat, red-orange with a white band): top view with the valve, front face with the band and a dented foot. */
function gas(c) {
  c.base(GAS.plate, GAS.body);
  c.cap(0, 0, 16, 16, GAS.plate);
  disc(c, 7.5, 7.5, 6.6, GAS.dark); // rim
  disc(c, 7.5, 7.5, 5.8, GAS.body);
  disc(c, 6.5, 6.5, 3.6, GAS.light); // light from the top-left
  disc(c, 7.5, 7.5, 3.2, GAS.collar); // collar ring around the valve
  disc(c, 7.5, 7.5, 2.3, shadeOf(GAS.collar));
  c.cap(7, 7, 2, 2, GAS.valve); // valve
  c.capPx(7, 7, lightOf(GAS.valve));
  c.cap(9, 6, 3, 1, GAS.valve); // outlet
  c.capPx(11, 6, '#2a2f37');
  c.cap(3, 11, 3, 1, GAS.dark); // dent
  c.face(1, 0, 14, 6, GAS.body);
  c.face(1, 0, 14, 1, GAS.light);
  c.face(1, 2, 14, 2, GAS.band); // white band
  c.face(1, 3, 14, 1, shadeOf(GAS.band));
  c.face(2, 1, 3, 1, GAS.dark);
  c.face(1, 5, 14, 1, GAS.dark); // foot
  c.facePx(4, 5, shadeOf(GAS.dark)); // dented base
  c.facePx(5, 5, shadeOf(GAS.dark));
  c.facePx(11, 4, GAS.dark);
  finishCover(c);
}

export const COVER_PAINTERS = Object.freeze({ desk, cabinet, printer, cooler, plant, reception, gate, sofa, armchair, table, barricade, counter, gas });
export const COVER_KINDS = Object.freeze(Object.keys(COVER_PAINTERS));

/** Pixel grid of a cover prop. `spec` = { kind, variant, on, ... }; `mask` = join mask (see prop-grid.js). */
export function buildCoverGrid(spec, mask = 0) {
  const paint = COVER_PAINTERS[spec.kind] ?? plant;
  const c = createCover(joinOf(mask));
  paint(c, spec);
  return c.grid;
}

export { OUTLINE, unit };
