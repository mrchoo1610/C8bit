// Shared frame geometry and animation poses for the in-game sprites.
export const FRAME_W = 22;
export const FRAME_H = 28;
export const ANCHOR_X = 11; // frame column where local x = 0 sits (FRAME_W / 2, so a mirror maps x -> -1 - x)
export const ANCHOR_Y = 27; // frame row where local y = 0 (feet line) sits
export const IDLE_FRAMES = 2;
export const WALK_FRAMES = 4;
export const RELOAD_FRAMES = 3; // mag out, mag dropping, new mag in
export const FLINCH_FRAMES = 2; // hard recoil, partial recovery

/**
 * Pose for one frame. by = how far the upper body is lowered (0 or 1 px: breathing / step bob),
 * liftL/liftR = front-view foot lift, stride = side-view leg offset, swing = arm swing (+1/-1).
 * reload = -1 or the reload frame (0..2); lean = px the head is thrown back (flinch).
 */
export function makePose(anim, f) {
  if (anim === 'reload') return { by: f === 1 ? 1 : 0, liftL: 0, liftR: 0, stride: 0, swing: [0, 1, -1][f], reload: f, lean: 0 };
  if (anim === 'flinch') return { by: 1, liftL: 0, liftR: 0, stride: 0, swing: 0, reload: -1, lean: 2 - f };
  if (anim === 'walk') {
    return {
      by: f % 2 === 0 ? 1 : 0,
      liftL: f === 1 ? 1 : 0,
      liftR: f === 3 ? 1 : 0,
      stride: [0, 2, 0, -2][f],
      swing: [0, 1, 0, -1][f],
      reload: -1,
      lean: 0,
    };
  }
  return { by: f, liftL: 0, liftR: 0, stride: 0, swing: 0, reload: -1, lean: 0 };
}
