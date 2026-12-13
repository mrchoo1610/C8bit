// Entity factories. Pure data, no DOM.
export const ACTOR_RADIUS = 10;
export const HOSTAGE_RADIUS = 9;

const DEFAULT_SPEED = { player: 160, mate: 150, enemy: 120 };

export function createActor({
  id,
  team = 'swat',
  role = 'player',
  x,
  y,
  angle = 0,
  radius = ACTOR_RADIUS,
  hp = 100,
  weapon = null,
  speed,
} = {}) {
  return {
    id,
    team,
    role,
    x,
    y,
    angle,
    radius,
    hp,
    maxHp: hp,
    alive: true,
    speed: speed ?? DEFAULT_SPEED[role] ?? 120,
    weapon,
    ai: null,
    stunned: 0,
    revealed: 0, // s of enemy intel reveal left (src/core/intel.js)
  };
}

export function createHostage({ id, x, y }) {
  return { id, x, y, rescued: false, alive: true, radius: HOSTAGE_RADIUS, hp: 60 };
}
