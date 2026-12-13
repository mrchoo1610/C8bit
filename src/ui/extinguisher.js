// Fire extinguisher visuals (UI only, art px): the burst recipe (pop, billowing powder, red fragments) and the
// whipping jet a burst canister keeps spraying for ~1.2 s. Rules (placement, burst, cloud) live in
// src/core/extinguishers.js. Pure: no DOM.

export const JET_TIME = 1.2; // s the broken canister keeps spraying
export const POWDER = ['#f2f2ee', '#dcdcd6', '#c8cac4'];
export const CAN_RED = ['#c42a24', '#8e1c18', '#e85048'];

/** Jets in progress: [{ tx, ty, t (s left), angle, seed }]. */
export const createJets = () => [];

/** A canister at wall tile (tx,ty) just burst: it starts spraying south, then whips around. */
export function startJet(jets, tx, ty, seed = 0) {
  jets.push({ tx, ty, t: JET_TIME, angle: Math.PI / 2, seed: ((tx * 31 + ty * 17 + seed) % 97) * 0.37 });
}

/** Advance the jets; emit(jet, angle, k) once per tick for each spraying canister (k = 1 -> 0 time left fraction). */
export function tickJets(jets, dt, emit) {
  for (let i = jets.length - 1; i >= 0; i--) {
    const j = jets[i];
    j.t = Math.max(0, j.t - dt);
    const t = JET_TIME - j.t;
    j.angle = Math.PI / 2 + Math.sin(t * 9 + j.seed) * 1.1; // whip left / right across the floor
    if (emit) emit(j, j.angle, j.t / JET_TIME);
    if (j.t <= 0) jets.splice(i, 1);
  }
}

/** Burst recipe (art px velocities): big powder cloud billowing south, red canister fragments, a white pop. */
export function burstRecipe(rnd) {
  const cloud = [];
  for (let i = 0; i < 18; i++) {
    const a = Math.PI / 2 + (rnd() - 0.5) * 2.6; // mostly into the room (south)
    const sp = 10 + rnd() * 26;
    cloud.push({ vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.8, ttl: 2.2 + rnd() * 1.4, color: POWDER[i % 3], size: 4 + Math.floor(rnd() * 4), gravity: -3, fade: true });
  }
  const frags = [];
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + (rnd() - 0.5) * 2.2;
    const sp = 50 + rnd() * 50;
    frags.push({ vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.7 - 40, ttl: 0.5 + rnd() * 0.3, color: CAN_RED[i % 3], size: i < 2 ? 2 : 1, gravity: 220, fade: false });
  }
  return { cloud, frags };
}

/** Pop flash pixels (frame 0, 1) around the canister. */
export const POP_FLASH = [
  [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-2, -1], [2, -1], [-2, 1], [2, 1]],
  [[-3, 0], [3, 0], [0, -3], [0, 3], [-2, -2], [2, -2], [-2, 2], [2, 2]],
];
export const POP_TTL = 0.1;
