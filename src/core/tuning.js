// All gameplay balance knobs in one place (P12). Plain numbers; modules read them at call time,
// so a headless simulation may override them before running. Units: tiles, seconds, radians.
import { TILE_SIZE } from './constants.js';

export const TUNING = {
  // --- enemies ---
  enemySightTiles: 12, // max distance an enemy can see
  enemyNoticeTiles: 2, // always noticed (with LOS) inside this range
  reactionMin: 0.5, // s from spotting the player to the first shot
  reactionMax: 0.8,
  burstMin: 2, // rounds per burst
  burstMax: 4,
  burstPauseMin: 0.8, // s between bursts
  burstPauseMax: 1.3,
  enemySpreadBase: 0.05, // rad, added on top of the weapon spread
  enemySpreadPerTile: 0.012, // rad of extra spread per tile of distance to the target
  firstShotSpreadMul: 2.5, // spread multiplier for the first round of a burst (small miss bias)
  akDamage: 20, // AK damage per hit (vs everyone); read once at load (weapons.js)
  allyAlertTiles: 6, // an enemy that spots the player alerts allies this close (LOS or same room)
  sweepAmplitude: 1.25, // rad: idle/search scan swings +-this around the base facing
  sweepPeriod: 4, // s per full scan cycle
  // --- mates ---
  mateAwareTiles: 12, // 360 degree awareness (with LOS)
  mateHurtTiles: 14,
  mateSpread: 0.06,
  mateReaction: 0.3,
  // --- intel markers (P12b) ---
  revealOnFire: 2.5, // s an enemy stays revealed after shooting at a SWAT actor
  revealOnSpot: 3.0, // s an enemy stays revealed after a mate sees it
  lastKnownTtl: 2, // s the last-known marker lingers after a reveal ends
  // --- frag grenades (P14) ---
  fragFuse: 1.5, // s from release to blast
  fragRadiusTiles: 3.5, // blast radius
  fragDamage: 120, // damage at the centre; falls off as (1 - d / radius) ^ fragExponent
  fragExponent: 0.8,
  fragNoiseTiles: 22, // gunshot-like alert radius
  fragDoorTiles: 1.5, // closed doors this close to the blast are blown open
  fragStart: 1, // frags at the start of a run
  fragMax: 2, // stock cap (+1 per cleared floor)
  fragFleeTiles: 4, // a mate this close to a landed frag runs away
  fragFleeTo: 4.5, // ... to a tile at least this far from it
  fragCarryChance: 0.35, // chance that a terrorist carries one frag (floors fragMinFloor+1 .. 5 only)
  fragMinFloor: 2, // 0-based index of the first floor whose terrorists carry frags (floor 3)
  fragCoverTime: 2.5, // s the target must be out of the enemy's line of fire before it throws
  fragMinTiles: 3, // enemy throw distance window (tiles)
  fragMaxTiles: 7,
  fragIsolationTiles: 2.5, // no other enemy this close to the target
  fragCooldown: 12, // s between enemy frags on a floor
  // --- fire extinguishers + powder cloud (P14b) ---
  extPerOffice: 5, // wall extinguishers per office floor
  extPerLobby: 2,
  extMinGap: 6, // tiles (Manhattan) between two extinguishers
  extNoiseTiles: 8, // pop noise radius
  extFragTiles: 2, // a frag blast this close bursts one
  cloudR0: 1, // cloud radius at the start (tiles)
  cloudR1: 3, // full radius
  cloudGrow: 1.2, // s from R0 to R1
  cloudHold: 8, // s at full radius
  cloudThin: 4, // s shrinking from R1 to 0
  // --- kitchen gas cylinders (P14c) ---
  gasFuse: 1.0, // s from the first bullet (leak) to the blast
  gasLeakNoiseTiles: 10, // hiss
  gasFragTiles: 2.5, // a frag blast this close detonates a cylinder at once
  gasFireTiles: 1, // a burning tile this close does too
  gasFireIgnoreAge: 0.2, // s: a fresh patch does not ignite neighbours (the chain reaction owns that window)
  gasRadiusTiles: 4, // blast radius
  gasDamage: 150, // damage at the centre; falls off as (1 - d / radius) ^ gasExponent
  gasExponent: 0.8,
  gasNoiseTiles: 26,
  gasDoorTiles: 2, // closed doors this close are blown open
  gasChainTiles: 3, // other cylinders this close go off too ...
  gasChainDelay: 0.15, // ... after this many seconds
  gasExtTiles: 2.5, // extinguishers this close burst (powder cloud)
  gasFleeTiles: 4, // actors this close to a leaking cylinder run away (reuses the frag evade)
  gasMateBlockTiles: 4, // mates do not fire past a cylinder this close to a SWAT member
  gasShrapnelMin: 4, // wall marks around the blast
  gasShrapnelMax: 6,
  fireMin: 3, // burning tiles per blast
  fireMax: 5,
  fireReach: 2, // tiles: the patch stays this close to the cylinder
  fireLife: 6, // s
  fireDps: 8, // hp per second to anyone standing in a burning tile
  fireTick: 0.5, // s between damage ticks
  fireTileCost: 8, // A* step cost multiplier on a burning tile
};

export const px = (tiles) => tiles * TILE_SIZE;
