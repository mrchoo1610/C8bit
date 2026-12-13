// Door swing state (UI only; the core opens and closes doors instantly). A swing lasts SWING_SEC and shows SWING_FRAMES
// intermediate leaf frames; frame 0 is nearest the closed pose, frame SWING_FRAMES - 1 nearest the open pose.
// Pure and allocation-free after warm-up: swings live in a small array and are removed in place.
export const SWING_FRAMES = 3;
export const SWING_SEC = 0.15;
const FRAME_SEC = SWING_SEC / SWING_FRAMES;

export function createDoorSwings() {
  return { list: [] };
}

/** Start (or restart) the swing of the door tile (tx, ty); `open` = the direction it is going. */
export function startSwing(s, tx, ty, open) {
  const cur = findSwing(s, tx, ty);
  if (cur) {
    cur.open = open;
    cur.t = 0;
    return cur;
  }
  const sw = { tx, ty, open, t: 0 };
  s.list.push(sw);
  return sw;
}

export function findSwing(s, tx, ty) {
  for (let i = 0; i < s.list.length; i++) {
    const sw = s.list[i];
    if (sw.tx === tx && sw.ty === ty) return sw;
  }
  return null;
}

/** Advance all swings and drop the finished ones (swap-remove, no allocation). */
export function tickSwings(s, dt) {
  const list = s.list;
  for (let i = list.length - 1; i >= 0; i--) {
    list[i].t += dt;
    if (list[i].t >= SWING_SEC) {
      list[i] = list[list.length - 1];
      list.pop();
    }
  }
}

/** Leaf frame (0..SWING_FRAMES-1, ordered closed -> open) to draw for a swing right now. */
export function swingFrame(sw) {
  const i = Math.min(SWING_FRAMES - 1, Math.floor(sw.t / FRAME_SEC));
  return sw.open ? i : SWING_FRAMES - 1 - i;
}

export function clearSwings(s) {
  s.list.length = 0;
}
