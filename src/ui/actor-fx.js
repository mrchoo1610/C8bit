// Per-actor visual reactions (UI only): hit flinch, firing recoil and reload frame selection. Pure and allocation-free
// after warm-up (one entry per actor id, reused). The renderer reads the entries; the sprites live in pixel/sprites.js.
import { RELOAD_FRAMES } from './pixel/chars/frame-common.js';

export const FLINCH_SEC = 0.12; // 2 flinch frames of 60 ms
export const RECOIL_SEC = 0.06;

/** Reload frame (0..2: mag out, drop, in) from the weapon's remaining reload time, -1 when not reloading. */
export function reloadFrame(timer, total) {
  if (!(timer > 0) || !(total > 0)) return -1;
  const p = 1 - timer / total;
  return Math.max(0, Math.min(RELOAD_FRAMES - 1, Math.floor(p * RELOAD_FRAMES)));
}

/** Flinch frame (0 = hard, 1 = partial recovery) from the seconds left, -1 when done. */
export function flinchFrame(left) {
  if (!(left > 0)) return -1;
  return left > FLINCH_SEC / 2 ? 0 : 1;
}

/** Knock-back distance in px for the flinch frame: 1 px on the hard frame, none on the recovery frame. */
export const flinchKnock = (left) => (flinchFrame(left) === 0 ? 1 : 0);

const sign = (v) => (v > 0 ? 1 : v < 0 ? -1 : 0);
const FACING = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]; // per DIR index (E, SE, S ...)

/** 1 px kick opposite to the facing direction while a shot's recoil lasts; writes into `out` ({x, y}). */
export function recoilOffset(dir, left, out) {
  out.x = 0;
  out.y = 0;
  if (!(left > 0)) return out;
  const f = FACING[((dir % 8) + 8) % 8];
  if (f[0] !== 0) out.x = -f[0];
  else out.y = -f[1];
  return out;
}

export function createActorFx() {
  return new Map();
}

function entry(fx, id) {
  let e = fx.get(id);
  if (!e) {
    e = { flinch: 0, kx: 0, ky: 0, recoil: 0 };
    fx.set(id, e);
  }
  return e;
}

/** A hit landed on `id`; (dx, dy) = from the shooter to the target (the knock-back is along the dominant axis). */
export function fxHit(fx, id, dx, dy) {
  const e = entry(fx, id);
  e.flinch = FLINCH_SEC;
  if (Math.abs(dx) >= Math.abs(dy)) { e.kx = sign(dx); e.ky = 0; } else { e.kx = 0; e.ky = sign(dy); }
}

export function fxShot(fx, id) {
  entry(fx, id).recoil = RECOIL_SEC;
}

let tickDt = 0;
function tickEntry(e, id, fx) {
  e.flinch = Math.max(0, e.flinch - tickDt);
  e.recoil = Math.max(0, e.recoil - tickDt);
  if (e.flinch === 0 && e.recoil === 0) fx.delete(id);
}

export function fxTick(fx, dt) {
  tickDt = dt;
  fx.forEach(tickEntry);
}
