// Touch controls: floating move stick (left half), floating aim stick (right half), action buttons, pause button.
// Writes into the same input object as keyboard/mouse; edge flags are consumed by input.consumeEdges().
import { AIM_DISTANCE, aimFromStick, moveFromStick, stickVector, STICK_RADIUS, touchEnabled } from './ui-math.js';
import { el, iconEl, knobCanvas, ptext, ringCanvas } from './pixel-dom.js';

const BUTTONS = [
  ['NẠP', 'reload', 'reload'], ['CỬA', 'interact', 'door'], ['CHOÁNG', 'flash', 'flash'], ['NỔ', 'frag', 'frag'], ['ĐỔI', 'swap', 'swap'], ['ĐỘI', 'teamCmd', 'team'],
];
const NO_HAPTICS = { tap: () => false, damage: () => false };

/** One floating stick bound to a zone element; tracks a single pointerId. */
function createStick(zone, sensitivity) {
  const base = el('div', 'stick-base');
  const knob = knobCanvas(10, 4);
  base.append(ringCanvas(28, 4), knob);
  base.hidden = true;
  zone.append(base);
  const s = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 };

  function place(x, y) {
    const r = zone.getBoundingClientRect();
    base.style.transform = `translate(${x - r.left}px, ${y - r.top}px)`;
  }
  function moveKnob() {
    const len = Math.hypot(s.dx, s.dy) || 1;
    const k = Math.min(1, len / STICK_RADIUS);
    knob.style.transform = `translate(${Math.round((s.dx / len) * k * STICK_RADIUS)}px, ${Math.round((s.dy / len) * k * STICK_RADIUS)}px)`;
  }
  function end(e) {
    if (e.pointerId !== s.id) return;
    s.id = null;
    s.dx = s.dy = 0;
    base.hidden = true;
  }

  zone.addEventListener('pointerdown', (e) => {
    if (s.id !== null || e.target !== zone) return;
    e.preventDefault();
    s.id = e.pointerId;
    s.ox = e.clientX;
    s.oy = e.clientY;
    s.dx = s.dy = 0;
    try { zone.setPointerCapture(e.pointerId); } catch { /* synthetic or already-ended pointer */ }
    base.hidden = false;
    place(e.clientX, e.clientY);
    moveKnob();
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== s.id) return;
    s.dx = (e.clientX - s.ox) * sensitivity();
    s.dy = (e.clientY - s.oy) * sensitivity();
    moveKnob();
  });
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  zone.addEventListener('lostpointercapture', end);

  return { vector: () => (s.id === null ? { x: 0, y: 0, mag: 0 } : stickVector(s.dx, s.dy)), active: () => s.id !== null, reset: () => end({ pointerId: s.id }) };
}

/**
 * root: parent element; input: shared input object; onPause: pause button callback; haptics: { tap() }.
 * Returns { apply(game, camera), reticle(game, camera), setVisible(bool), setMode('auto'|'on'|'off'), isEnabled(), reset() }.
 */
export function createTouchControls({ root, input, onPause, haptics = NO_HAPTICS }) {
  const layer = el('div', 'touch');
  layer.id = 'touch';
  const left = el('div', 'touch-zone left');
  const right = el('div', 'touch-zone right');
  const btns = el('div', 'touch-buttons');
  layer.append(left, right, btns);
  root.append(layer);
  layer.addEventListener('contextmenu', (e) => e.preventDefault());

  let sensitivity = 1;
  const moveStick = createStick(left, () => sensitivity);
  const aimStick = createStick(right, () => sensitivity);

  for (const [label, flag, icon] of BUTTONS) {
    const b = el('button', 'tbtn plate');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.append(iconEl(icon, { scale: 3, color: '#e8e2c8' }), ptext(label, { scale: 1, color: '#e8e2c8' }));
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      input[flag] = true;
      b.classList.add('down');
      haptics.tap();
    });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => b.classList.remove('down'));
    btns.append(b);
  }
  const pause = el('button', 'tbtn plate tpause');
  pause.type = 'button';
  pause.setAttribute('aria-label', 'Tạm dừng');
  pause.append(iconEl('pause', { scale: 3, color: '#f2b33d' }));
  pause.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    haptics.tap();
    onPause();
  });
  layer.append(pause);

  let detected = false; // a touch screen was seen (coarse pointer or a touch event)
  let mode = 'auto'; // settings: auto | on | off
  let enabled = false; // controls exist on this device (mode applied to detected)
  let visible = false; // currently shown (playing)
  let lastDir = null;

  function refresh() {
    document.body.classList.toggle('touch', enabled);
    layer.hidden = !(enabled && visible);
  }
  function recompute() {
    enabled = touchEnabled(mode, detected);
    refresh();
  }
  function enable() {
    if (detected) return;
    detected = true;
    recompute();
  }
  if (window.matchMedia?.('(pointer: coarse)').matches) detected = true;
  enabled = touchEnabled(mode, detected);
  window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') enable(); }, { passive: true, capture: true });
  window.addEventListener('touchstart', enable, { passive: true, once: true });
  refresh();

  return {
    isEnabled: () => enabled,
    setSensitivity(value) { sensitivity = value; },
    setMode(m) {
      mode = m;
      recompute();
    },
    setVisible(v) {
      visible = v;
      if (!v) { moveStick.reset(); aimStick.reset(); }
      refresh();
    },
    reset() {
      moveStick.reset();
      aimStick.reset();
      lastDir = null;
    },
    /** Call after input.sample(): overrides move/aim/fire while the sticks are in use. */
    apply(game, camera) {
      if (!enabled || !visible) return;
      const m = moveStick.vector();
      if (m.mag > 0) Object.assign(input, moveFromStick(m));
      const a = aimStick.vector();
      if (a.mag > 0 || lastDir) {
        const r = aimFromStick(a, game.player, lastDir);
        lastDir = r.dir;
        input.aimX = r.aimX;
        input.aimY = r.aimY;
        input.fire = input.fire || r.fire;
      }
    },
    /** Reticle in canvas px (same shape as the mouse object) or null. */
    reticle(game, camera) {
      if (!enabled || !visible || !lastDir) return null;
      const z = camera.zoom || 1;
      const wx = game.player.x + lastDir.x * AIM_DISTANCE;
      const wy = game.player.y + lastDir.y * AIM_DISTANCE;
      return { sx: (wx - (camera.ox ?? 0)) * z, sy: (wy - (camera.oy ?? 0)) * z, inside: true };
    },
  };
}
