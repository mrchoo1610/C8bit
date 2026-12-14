// Keyboard + mouse -> input object (shape in docs/specs/01-data-model.md).
import { actionKey, DEFAULT_KEYS } from '../services/bindings.js';
const MOVE_KEYS = {
  w: [0, -1], arrowup: [0, -1],
  s: [0, 1], arrowdown: [0, 1],
  a: [-1, 0], arrowleft: [-1, 0],
  d: [1, 0], arrowright: [1, 0],
};

/** Debug shortcuts are only active during live play. Floor indices are zero-based. */
export function debugAction(key, enabled, ui, game) {
  if (!enabled || ui !== 'playing' || game.phase !== 'playing') return null;
  if (key === 'n') return 'new';
  if (!/^f[1-9]$/.test(key)) return null;
  const floor = Number(key[1]) - 1;
  return floor < game.floorsTotal ? floor : null;
}

/**
 * camera = { x, y, zoom, ox, oy }: zoom = screen px per world unit, ox/oy = world position of the view's top-left corner.
 * Call `sample()` once per frame (updates aim from the camera), `consumeEdges()` after each update step.
 */
export function createInput(canvas, camera, bindings = () => DEFAULT_KEYS) {
  const keys = new Set();
  const mouse = { sx: 0, sy: 0, inside: false };
  let mouseHeld = false;
  let clickLatch = false; // keeps a quick click alive until the next update step
  const input = {
    moveX: 0, moveY: 0, aimX: 0, aimY: 0,
    fire: false, reload: false, interact: false, flash: false, frag: false, swap: false, walk: false, teamCmd: false,
    weaponSelect: -1, // edge: 0/1 = direct weapon slot, -1 = none
  };

  // Shift changes the printed digit on many layouts, including on keyup.
  const mappedKey = e => actionKey(bindings(), /^Digit[0-9]$/.test(e.code) ? e.code.slice(-1) : e.key.toLowerCase());
  const onKeyDown = (e) => {
    if (e.target?.tagName === 'INPUT') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = mappedKey(e);
    if (!k) return;
    if (!e.repeat) {
      if (k === 'e') input.interact = true;
      else if (k === 'r') input.reload = true;
      else if (k === 'g') input.flash = true;
      else if (k === 'h') input.frag = true;
      else if (k === 'q') input.swap = true;
      else if (k === 'f') input.teamCmd = true;
      else if (k === '1') input.weaponSelect = 0;
      else if (k === '2') input.weaponSelect = 1;
    }
    keys.add(k);
    if (k in MOVE_KEYS || e.key === ' ') e.preventDefault();
  };
  const onKeyUp = (e) => keys.delete(mappedKey(e));
  const clear = () => {
    keys.clear();
    mouseHeld = false;
    clickLatch = false;
    input.fire = false;
  };
  const onMouseMove = (e) => {
    const r = canvas.getBoundingClientRect();
    mouse.sx = e.clientX - r.left;
    mouse.sy = e.clientY - r.top;
    mouse.inside = true;
  };
  const onMouseDown = (e) => {
    if (e.button !== 0) return;
    mouseHeld = true;
    clickLatch = true;
    input.fire = true;
  };
  const onMouseUp = (e) => {
    if (e.button === 0) mouseHeld = false;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', clear);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('mouseleave', () => (mouse.inside = false));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  function axis(i) {
    let v = 0;
    for (const k of keys) {
      const m = MOVE_KEYS[k];
      if (m) v += m[i];
    }
    return Math.max(-1, Math.min(1, v));
  }

  /** Refresh move/aim from current keys, mouse and camera. */
  function sample() {
    input.moveX = axis(0);
    input.moveY = axis(1);
    input.walk = keys.has('shift');
    input.fire = mouseHeld || clickLatch;
    const z = camera.zoom || 1;
    // camera.ox/oy = world position of the (art-pixel snapped) view corner, set by renderer.updateCamera
    const ox = camera.ox ?? camera.x - canvas.clientWidth / 2 / z;
    const oy = camera.oy ?? camera.y - canvas.clientHeight / 2 / z;
    input.aimX = ox + mouse.sx / z;
    input.aimY = oy + mouse.sy / z;
    return input;
  }

  function consumeEdges() {
    input.reload = false;
    input.interact = false;
    input.flash = false;
    input.frag = false;
    input.swap = false;
    input.weaponSelect = -1;
    input.teamCmd = false;
    clickLatch = false;
    input.fire = mouseHeld;
  }

  /** Drop held keys/buttons and pending edges (used on pause / screen changes). */
  function reset() {
    clear();
    consumeEdges();
  }

  return { input, sample, consumeEdges, reset, mouse, isDown: (k) => keys.has(k) };
}
