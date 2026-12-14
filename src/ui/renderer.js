// World renderer: pixel-art 3/4 view. The world is drawn into a low-res buffer (1 px = 1 art px,
// 16 art px per tile) and upscaled with an integer scale. Spec: docs/specs/09-art-style.md.
import { COLORS, MAP_H, MAP_W, TILE, TILE_SIZE } from '../core/constants.js';
import { isActorVisible, isEnemyRevealed, isFloorCleared, isTileVisible } from '../core/game-state.js';
import { createFog } from './fog.js';
import { angleToDir8, DIR } from './pixel/direction.js';
import { SILHOUETTE_COLOR, variantOf } from './pixel/palette.js';
import { getActionFrame, getCharacterSheet, getFrame, muzzleOffset, SPRITE_HALF_W, SPRITE_HEIGHT } from './pixel/sprites.js';
import { ART_TILE, buildFloorLayer, buildTileAtlas, drawFloorLayer, drawOpenDoors, drawSolidTile, drawSwingLeaf, tileHeight, WALL_H } from './pixel/tiles.js';
import { FLASH_FRAMES, GAS_LIGHT_RADIUS, extinguisherSprite, fireLightSprite, fireSprite, gasLightSprite, hazeSprite, casingSprite, flashSprite, flashbangSprite, fragLightSprite, fragSprite, glowSprite, holeSprite, muzzleLightSprite } from './pixel/fx-sprites.js';
import { buildDecor } from './decor.js';
import { createHoleBuffer, locateHole } from './bullet-holes.js';
import { edgeIndicator, tracerEndLift, WALL_IMPACT_LIFT } from './ui-math.js';
import { TUNING } from '../core/tuning.js';
import { makeCanvas } from './pixel/canvas.js';
import { drawText } from './pixel/font.js';
import { isReloading, statsOf } from '../core/weapons.js';
import { reloadProgress } from './hud-format.js';
import { dangerOr, safeOr, THEME, withAlpha } from './theme.js';
import { clearSwings, createDoorSwings, findSwing, startSwing, swingFrame, tickSwings } from './door-swing.js';
import { createActorFx, flinchFrame, flinchKnock, fxHit, fxShot, fxTick, recoilOffset, reloadFrame } from './actor-fx.js';
import { buildGlows, createLightTiles, cullGlows, glowPulse, GLOW_CAP, GLOW_KINDS, lightTiles, MAX_MUZZLE_LIGHTS, MUZZLE_LIGHT_SEC, MUZZLE_RADIUS } from './lights.js';
import { woodBurst, WOOD_FLASH, WOOD_FLASH_TTL, materialOf } from './wood-hit.js';
import { burstRecipe, createJets, POP_FLASH, POP_TTL, POWDER, startJet, tickJets } from './extinguisher.js';
import { hazeLevel, hazePhase } from './cloud-haze.js';
import { RESIDUE } from './pixel/props/extinguisher-sprite.js';
import { addTrail, clearTrails, collectArrivals, createTrails, forEachSmoke, forEachStreak, styleOf, tickTrails } from './bullet-trails.js';
import { addSplat, clearSplats, createSplats, forEachSplatPixel, landingPoint, sprayVelocity, tickSplats } from './blood-fx.js';
import { BLAST_FLASH_TTL, blastShape, forEachRay, forEachScorchPixel, radialVelocity, SCORCH_CAP } from './flash-blast.js';
import { FRAG_RING_TTL, FRAG_SCORCH_CAP, forEachFragScorch, forEachWarnPixel, fragParticles, fragShape, warnShape } from './frag-blast.js';
import { GAS_RING_TTL, GAS_SCORCH_CAP, FIRE_H, fireFrame, fireLevel, forEachGasScorch, forEachJetPixel, gasParticles, gasShape, leakShake } from './gas-blast.js';
import { addImpact, clearImpacts, createImpacts, IMPACT_COLORS, IMPACT_SHAPES, impactFrame, sparkVelocity, tickImpacts } from './impact-fx.js';
import { PARTICLE_CAP, clearParticles, createParticles, particleAlpha, spawnParticle, tickParticles } from './particles.js';
import { createFlyingCasings, ejectCasing as ejectCasingTo, stepCasings } from './casings.js';

const WU = TILE_SIZE / ART_TILE; // world units per art px (2)
const MAX_AIM_OFFSET = 120; // world units
const CAMERA_LERP = 10; // 1/s
const SPRITE_H = SPRITE_HEIGHT; // art px from the feet to the top of the head outline
const HEAD_Y = -SPRITE_HEIGHT; // overlays (HP bar, marks) stack above this
const WALK_HOLD = 0.12; // s the walk anim lingers after the last movement (avoids flicker between fixed steps)
const FLASH_TTL = 0.06; // s the muzzle flash stays (3 frames: big, medium, small)
const CASING_CAP = 48; // resting brass casings kept on the floor (ring buffer)
const FLASH_R = [3, 2, 1]; // half sizes of the flash frames
const PARTICLE_TTL = 0.28;
const DUST_TTL = 0.3; // s a wall-impact dust puff takes to fade
const DUST_COLORS = ['#b9b2a4', '#a39d92'];
const MUZZLE_SMOKE = ['#c9c6bc', '#a9a69c'];
const CHIP_COLORS = ['#d4d0c6', '#9a968c'];
const MUZZLE_LIGHT_ALPHA = 0.5;
const GLOW_ALPHA = 1;
const BLOOD_COLORS = ['#8a1c1c', '#b33a3a', '#5a1a1a'];
const SPARK_COLORS = ['#ffe27a', '#fff3b0', '#c9c3b5'];
const SPOT_TTL = 0.6; // s the "!" stays above an enemy that just spotted the player
const HP_BAR_W = 10;
const BLAST_TTL = BLAST_FLASH_TTL; // s the detonation flash + rings last
const BLAST_LIGHT_R = 44; // art px
const WHITEOUT_TIME = 1.5; // s for the player's white screen to fade out
const WHITEOUT_HOLD = 0.4; // s of that spent fully white
const INTEL_NORMAL = '#ff4a4a';
const intelColor = () => dangerOr(INTEL_NORMAL); // colorblind mode swaps red for the orange danger token
const INTEL_ALPHA = 0.55;
const ARROW_INSET = 8; // art px from the view edge
const WARN_TILES = 14; // a live frag this close to the player is always warned about (even out of sight)
const NEAR_TILES = 8; // intel arrow distance pip: near below this
const RELOAD_RING_R = 8; // art px radius of the reload progress ring around the crosshair
const FULL_SPEED = 160; // world units/s at which walk anim runs at WALK_FPS

/** Integer pixel scale (screen px per art px): about 22 tiles across, clamped to 2..4. */
let scaleOverride = 0; // 0 = auto; 2..4 forces the art pixel scale (settings screen)
export function setPixelScaleOverride(n) {
  scaleOverride = n >= 2 && n <= 4 ? Math.round(n) : 0;
}

export function pixelScale(viewW, viewH = Infinity, touch = false) {
  if (scaleOverride) return scaleOverride;
  // Aim for nine visible rows on landscape phones, retaining the 2x minimum.
  const heightLimit = touch && viewW > viewH ? Math.floor(viewH / (9 * ART_TILE)) : 4;
  return Math.max(2, Math.min(4, heightLimit, Math.round(viewW / (22 * ART_TILE))));
}

/** Top-left art pixel of the view, snapped to whole art px. */
export function cameraOrigin(camera, view) {
  const scale = pixelScale(view.w, view.h, view.touch);
  return {
    ax: Math.round(camera.x / WU - view.w / (2 * scale)),
    ay: Math.round(camera.y / WU - view.h / (2 * scale)),
  };
}

const DIGITS = {
  0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1],
  5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 1, 1], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
};
/** Cached sheet for an actor: palette by team/role, camo variant from the actor id (max 4 atlases per palette). */
function sheetFor(a) {
  const name = a.team === 'swat' ? (a.role === 'player' ? 'swat-leader' : 'swat') : 'terror';
  return getCharacterSheet(name, variantOf(a.id));
}

/** Overlap test between the sprite rect of an actor (art px) and a tile-sized solid rect. */
function overlaps(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
}

export function createRenderer(ctx) {
  const atlas = buildTileAtlas();
  const floorCache = new WeakMap(); // state.floor -> { decor, layer } (static floor layer, built once per floor)
  const holes = createHoleBuffer(); // dynamic bullet holes
  const casings = createHoleBuffer(CASING_CAP); // resting brass casings
  const flying = createFlyingCasings(); // brass in flight: bounces once, then rests in `casings`
  const swings = createDoorSwings(); // doors mid-swing (visual only)
  const actorFx = createActorFx(); // flinch / recoil per actor id
  const ps = createParticles(PARTICLE_CAP + 160); // (room for the gas blast's 80+ particles)  blood, sparks, dust, chips (global cap, oldest evicted)
  const trails = createTrails(); // bullet streaks + smoke trails (cap, oldest evicted)
  const impacts = createImpacts(); // wall-hit flashes (cap, oldest evicted)
  const splats = createSplats(); // blood on the floor (cap, oldest evicted)
  const lightSlots = Array.from({ length: MAX_MUZZLE_LIGHTS }, () => ({ ttl: 0, x: 0, y: 0, tx: 0, ty: 0 }));
  let lightNext = 0;
  const lit = createLightTiles(MUZZLE_RADIUS);
  const litBig = createLightTiles(GAS_LIGHT_RADIUS);
  const glowOut = []; // glows on screen this frame (reused)
  const recoilTmp = { x: 0, y: 0 };
  let solidGrid = null;
  const isSolidTile = (tx, ty) => solidGrid !== null && tileHeight(solidGrid.get(tx, ty)) === WALL_H;
  const isSwinging = (tx, ty) => findSwing(swings, tx, ty) !== null;
  let fxFloor = null;
  const silCaches = {}; // colour -> WeakMap(frame -> silhouette canvas)
  let intelDraws = []; // revealed enemies not truly visible (drawn after the fog)
  const fog = createFog();
  const animState = new Map(); // actor id -> { x, y, t, hold }
  let clock = 0;
  let buf = null; // { canvas, g, w, h }
  const flashes = new Map(); // shooter id -> seconds of muzzle flash left
  const spots = new Map(); // enemy id -> seconds of "!" left
  let blasts = []; // flashbang detonations: { x, y, t } in art px
  const scorches = []; // flashbang burn marks on the floor: { x, y, seed } (per floor, capped)
  let fragBlasts = []; // frag explosions: { x, y, t, seed } in art px
  const fragScorches = []; // frag burn marks (stay for the floor, capped): { x, y, seed }
  let gasBlasts = []; // gas cylinder explosions: { x, y, t, seed } in art px
  const gasScorches = []; // gas burn marks (stay for the floor, capped): { x, y, seed }
  let emberAcc = 0; // fire ember spawn accumulator
  let gasNow = new Map(); // tile index -> gas cylinder of the current floor
  let gasFloor = null;
  let stateNow = null; // state of the frame being drawn
  let whiteout = 0; // seconds of the player's white-out left
  const jets = createJets(); // bursting extinguishers still spraying
  let flashes2 = []; // extinguisher pops + wood-hit flashes: { x, y, t, ttl, shape } (art px)
  let artNow = null; // floorArt of the frame being drawn / last drawn (decor lookups for wood hits)
  let extFloor = null;
  let extNow = new Map(); // wall tile index -> extinguisher of the current floor

  /** Decor + cached static floor layer of the current floor. */
  function floorArt(state) {
    let a = floorCache.get(state.floor);
    if (!a) {
      const decor = buildDecor(state.floor, state.building.skeleton, state.seed, state.floorIndex ?? 0);
      a = { decor, layer: buildFloorLayer(state.floor.grid, decor, atlas), glows: buildGlows(decor, state.floor.grid) };
      floorCache.set(state.floor, a);
    }
    return a;
  }

  /** Dynamic decals belong to one floor: drop them when the floor changes. */
  function syncFloor(state) {
    if (!state || fxFloor === state.floor) return;
    fxFloor = state.floor;
    holes.clear();
    casings.clear();
    flying.list.length = 0;
    clearSwings(swings);
    clearParticles(ps);
    clearTrails(trails);
    clearImpacts(impacts);
    clearSplats(splats);
    scorches.length = 0;
    fragScorches.length = 0;
    gasScorches.length = 0;
    blasts = [];
    fragBlasts = [];
    gasBlasts = [];
    jets.length = 0;
    flashes2 = [];
    actorFx.clear();
    for (const l of lightSlots) l.ttl = 0;
  }

  function ensureBuffer(view, scale) {
    const w = Math.ceil(view.w / scale);
    const h = Math.ceil(view.h / scale);
    if (!buf || buf.w !== w || buf.h !== h) {
      const { canvas, g } = makeCanvas(w, h);
      buf = { canvas, g, w, h };
    }
    return buf;
  }

  function silhouetteOf(frame, color = SILHOUETTE_COLOR) {
    const silCache = (silCaches[color] ??= new WeakMap());
    let s = silCache.get(frame);
    if (!s) {
      const { canvas, g } = makeCanvas(frame.width, frame.height);
      g.drawImage(frame, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color;
      g.fillRect(0, 0, frame.width, frame.height);
      s = canvas;
      silCache.set(frame, s);
    }
    return s;
  }

  // ----- animation state -----

  /** Walk / idle selection written into the drawable `e` (anim, t), no allocation. */
  function animFor(e, a, dt) {
    let s = animState.get(a.id);
    if (!s) {
      s = { x: a.x, y: a.y, t: 0, hold: 0 };
      animState.set(a.id, s);
    }
    const dist = Math.hypot(a.x - s.x, a.y - s.y);
    s.x = a.x;
    s.y = a.y;
    if (dist > 0.01) {
      s.hold = WALK_HOLD;
      s.t += dist / FULL_SPEED;
    } else {
      s.hold = Math.max(0, s.hold - dt);
    }
    e.anim = s.hold > 0 ? 'walk' : 'idle';
    e.t = s.hold > 0 ? s.t : clock;
  }

  /** Action frames win over walk / idle: hit flinch first, then the reload (mag drop) while the weapon reloads. */
  function actionAnim(e, a) {
    const fx = actorFx.get(a.id);
    const fl = fx ? flinchFrame(fx.flinch) : -1;
    if (fl >= 0) {
      e.anim = 'flinch';
      e.t = fl;
      e.ox += fx.kx * flinchKnock(fx.flinch);
      e.oy += fx.ky * flinchKnock(fx.flinch);
    } else if (a.weapon) {
      const rf = reloadFrame(a.weapon.reloadTimer, statsOf(a.weapon).reload);
      if (rf >= 0) { e.anim = 'reload'; e.t = rf; }
    }
    if (fx && fx.recoil > 0) {
      recoilOffset(e.dir, fx.recoil, recoilTmp);
      e.ox += recoilTmp.x;
      e.oy += recoilTmp.y;
    }
  }

  // ----- drawables -----

  function addActor(list, a, sheet, dt, silhouette) {
    const e = { fx: a.x / WU, fy: a.y / WU, sheet, dead: !a.alive, silhouette, label: a.name ? a.name.slice(-1) : null, dir: DIR.S, anim: 'idle', t: clock, flash: -1, hpFrac: 1, spot: false, stun: false, ox: 0, oy: 0 };
    if (a.alive) {
      e.hpFrac = a.role === 'player' ? 1 : Math.max(0, a.hp / a.maxHp);
      e.spot = (spots.get(a.id) ?? 0) > 0;
      e.stun = a.role !== 'player' && a.stunned > 0;
      if (e.stun) e.fx += Math.round(Math.sin(clock * 22)) * 0.8; // staggering
      e.dir = angleToDir8(a.angle ?? 0);
      const left = flashes.get(a.id) ?? 0;
      e.flash = left > 0 ? Math.min(FLASH_FRAMES - 1, Math.floor((1 - left / FLASH_TTL) * FLASH_FRAMES)) : -1;
      animFor(e, a, dt);
      actionAnim(e, a);
    }
    list.push(e);
  }

  function collectDrawables(state, dt) {
    const list = [];
    intelDraws = [];
    for (const a of state.actors) {
      if (!isActorVisible(state, a)) {
        if (isEnemyRevealed(state, a)) addActor(intelDraws, a, sheetFor(a), dt, null);
        continue;
      }
      const sil = a.team === 'swat' ? (a.role === 'player' ? 'leader' : 'mate') : null;
      addActor(list, a, sheetFor(a), dt, sil);
    }
    for (const h of state.hostages ?? []) {
      if (!isActorVisible(state, h)) continue;
      list.push({ fx: h.x / WU, fy: h.y / WU, sheet: getCharacterSheet('hostage', variantOf(h.id)), dead: !h.alive, dir: DIR.S, anim: 'idle', t: clock, silhouette: null, ox: 0, oy: 0 });
    }
    list.sort((p, q) => p.fy - q.fy || (q.dead ? 1 : 0) - (p.dead ? 1 : 0)); // corpses first on ties
    return list;
  }

  // ----- effects (ui-only) -----

  function burst(x, y, n, colors, speed) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      spawnParticle(ps, x, y, Math.cos(a) * sp, Math.sin(a) * sp - speed * 0.3, PARTICLE_TTL * (0.6 + Math.random() * 0.6), colors[i % colors.length]);
    }
  }

  /** Dust puffs (3-5 px, fading over DUST_TTL) and a few plaster chips where a bullet hits a wall. */
  function wallDust(x, y) {
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      spawnParticle(ps, x + Math.cos(a) * 2, y + Math.sin(a) * 2, Math.cos(a) * 10, Math.sin(a) * 6 - 8, DUST_TTL, DUST_COLORS[i & 1], 3 + ((i + (Math.random() * 3 | 0)) % 3), 0, true);
    }
    burst(x, y, 3, CHIP_COLORS, 30);
  }

  /** A spent brass casing flies out to the shooter's right side, bounces once and comes to rest on the floor. */
  function ejectCasing(ev) {
    ejectCasingTo(flying, ev.x / WU, ev.y / WU, ev.angle, Math.random(), Math.random(), Math.random());
  }

  /** Bullet streak + smoke trail for a fresh shot (uses the tracer core just pushed), plus a small muzzle smoke puff. */
  function startTrail(state, ev) {
    const list = state?.tracers;
    if (!list) return;
    let t = null;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].shooter === ev.shooter) { t = list[i]; break; }
    if (!t) return;
    const m = muzzleOffset(angleToDir8(t.angle ?? 0));
    const x0 = t.x0 / WU + m.x;
    const y0 = t.y0 / WU + m.y;
    const tr = addTrail(trails, x0, y0, t.x1 / WU, t.y1 / WU + tracerEndLift(t, m.y), ev.weapon, (Math.random() * 0x7fffffff) | 0, !!t.wall);
    const shooter = state.actors?.find((a) => a.id === ev.shooter);
    tr.swat = !shooter || shooter.team === 'swat';
    tr.shooterId = ev.shooter;
    tr.blood = null;
    for (let i = 0; i < 2; i++) {
      spawnParticle(ps, x0 + Math.cos(t.angle) * (2 + i * 2), y0 + Math.sin(t.angle) * (2 + i * 2),
        Math.cos(t.angle) * 8 + (Math.random() - 0.5) * 6, -6 - Math.random() * 6, 0.45 + Math.random() * 0.25,
        MUZZLE_SMOKE[i], 2, -4, true);
    }
  }

  /** Tie a hit / kill to the shooter's newest trail so the blood plays when the visible bullet arrives. */
  function markBlood(ev, kill) {
    let t = null;
    for (const tr of trails.items) if (tr.live && tr.shooterId === ev.shooter && !tr.arrived && (!t || tr.age < t.age)) t = tr;
    const x = ev.x / WU;
    const y = ev.y / WU;
    if (kill) {
      if (t?.blood) t.blood.kill = true;
      else bloodHit(x, y, Math.atan2(ev.y - (ev.sy ?? ev.y), ev.x - (ev.sx ?? ev.x)), true);
      return;
    }
    if (t) t.blood = { x, y, kill: false };
    else bloodHit(x, y, Math.atan2(ev.y - (ev.sy ?? ev.y), ev.x - (ev.sx ?? ev.x)), false);
  }

  /** Remember which wall / cover tile the shooter's newest wall-bound bullet strikes (wood props splinter instead of spark). */
  function tagHitTile(ev) {
    let t = null;
    for (const tr of trails.items) if (tr.live && tr.wall && tr.shooterId === ev.by && !tr.arrived && (!t || tr.age < t.age)) t = tr;
    if (t) t.hitTile = { tx: ev.tx, ty: ev.ty };
  }

  /** An extinguisher burst: white pop, powder billowing into the room, red fragments, then the jet. */
  function extBurst(ev) {
    const x = ev.tx * ART_TILE + ART_TILE / 2;
    const y = ev.ty * ART_TILE + 9;
    flashes2.push({ x, y, t: 0, ttl: POP_TTL, shapes: POP_FLASH, color: '#ffffff' });
    const b = burstRecipe(Math.random);
    for (const p of b.cloud) spawnParticle(ps, x, y + 4, p.vx, p.vy, p.ttl, p.color, p.size, p.gravity, p.fade, 0.7);
    for (const p of b.frags) spawnParticle(ps, x, y, p.vx, p.vy, p.ttl, p.color, p.size, p.gravity, p.fade);
    startJet(jets, ev.tx, ev.ty, (Math.random() * 97) | 0);
  }

  /** Wood prop hit: 2-frame pale flash, splinters, plank chunks and sawdust (instead of stone sparks). */
  function woodHit(t, heavy) {
    const back = Math.atan2(t.y0 - t.y1, t.x0 - t.x1);
    flashes2.push({ x: t.x1, y: t.y1, t: 0, ttl: WOOD_FLASH_TTL, shapes: WOOD_FLASH, color: '#f3e3c0' });
    const b = woodBurst(back, Math.random, heavy);
    for (const p of [...b.splinters, ...b.chunks]) spawnParticle(ps, t.x1, t.y1, p.vx, p.vy, p.ttl, p.color, p.size, p.gravity, p.fade);
    for (const p of b.dust) spawnParticle(ps, t.x1, t.y1, p.vx, p.vy, p.ttl, p.color, p.size, p.gravity, p.fade, 0.55);
  }

  function onArrive(t) {
    if (t.wall) {
      const prop = t.hitTile && artNow ? artNow.decor.props.get(t.hitTile.tx + t.hitTile.ty * artNow.decor.w) : null;
      if (materialOf(prop) === 'wood') woodHit(t, t.style === styleOf('ak'));
      else wallHit(t);
    }
    if (t.blood) bloodHit(t.blood.x, t.blood.y, Math.atan2(t.y1 - t.y0, t.x1 - t.x0), t.blood.kill);
  }

  /** Bullet struck a body at (x,y) art px (feet level): exit spray, small entry spray, red mist, splats on the floor. */
  function bloodHit(x, y, angle, kill) {
    const cy = y - 8; // torso height above the feet
    const n = kill ? 10 : 6;
    for (let i = 0; i < n; i++) {
      const r = Math.random();
      const v = sprayVelocity(angle, i, n, kill ? 75 : 60, r);
      const ttl = PARTICLE_TTL * (0.8 + r * 0.9);
      spawnParticle(ps, x, cy, v.vx, v.vy - 18, ttl, BLOOD_COLORS[i % BLOOD_COLORS.length], r > 0.7 ? 2 : 1);
      if (i % 2 === 0) {
        const p = landingPoint(x, y, v.vx, v.vy, ttl * 0.8);
        addSplat(splats, p.x, p.y, r > 0.6 ? 1 : 0, ttl * 0.8, (Math.random() * 1e9) | 0);
      }
    }
    for (let i = 0; i < 3; i++) {
      const v = sprayVelocity(angle, i, 3, 50, Math.random(), true);
      spawnParticle(ps, x, cy, v.vx, v.vy - 10, PARTICLE_TTL * 0.8, BLOOD_COLORS[(i + 1) % BLOOD_COLORS.length]);
    }
    for (let i = 0; i < (kill ? 3 : 2); i++) {
      spawnParticle(ps, x + Math.cos(angle) * (2 + i * 2), cy + (Math.random() - 0.5) * 3, Math.cos(angle) * 10, -3,
        0.35 + Math.random() * 0.2, BLOOD_COLORS[0], 3, 0, true);
    }
    addSplat(splats, x + Math.cos(angle) * 3, y + Math.sin(angle) * 2, kill ? 2 : 1, kill ? 0.35 : 0.2, (Math.random() * 1e9) | 0);
  }

  /** Blood splats on the floor (visible tiles only), drawn with the floor decals under the actors. */
  function drawSplats(g, state, ox, oy) {
    for (const s of splats.items) {
      if (!s.live || !isTileVisible(state, Math.floor(s.x / ART_TILE), Math.floor(s.y / ART_TILE))) continue;
      forEachSplatPixel(s, (x, y, c) => {
        g.fillStyle = c;
        g.fillRect(Math.round(x) - ox, Math.round(y) - oy, 1, 1);
      });
    }
  }

  /** Bullet reached a wall: pixel flash, sparks fanned back toward the shooter, dust, chips and a rising smoke puff. */
  function wallHit(t) {
    const ang = Math.atan2(t.y1 - t.y0, t.x1 - t.x0);
    const imp = addImpact(impacts, t.x1, t.y1, ang);
    const n = t.style === styleOf('pistol') ? 4 : 6;
    for (let i = 0; i < n; i++) {
      const v = sparkVelocity(imp.back, i, n, 70, Math.random());
      spawnParticle(ps, t.x1, t.y1, v.vx, v.vy - 15, PARTICLE_TTL * (0.7 + Math.random() * 0.8), SPARK_COLORS[i % SPARK_COLORS.length]);
    }
    wallDust(t.x1, t.y1);
    for (let i = 0; i < 2; i++) {
      spawnParticle(ps, t.x1 + (Math.random() - 0.5) * 3, t.y1, Math.cos(imp.back) * 6 + (Math.random() - 0.5) * 6, -8 - Math.random() * 6,
        0.5 + Math.random() * 0.3, MUZZLE_SMOKE[i], 3, -3, true);
    }
  }

  /** 3-frame pixel flash at each fresh wall impact (only on tiles the player can see). */
  function drawImpacts(g, state, ox, oy) {
    for (const p of impacts.items) {
      const f = impactFrame(p);
      if (f < 0 || !isTileVisible(state, Math.floor(p.x / ART_TILE), Math.floor(p.y / ART_TILE))) continue;
      const cx = Math.round(p.x) - ox;
      const cy = Math.round(p.y) - oy;
      for (const [dx, dy, c] of IMPACT_SHAPES[f]) {
        g.fillStyle = IMPACT_COLORS[c];
        g.fillRect(cx + dx, cy + dy, 1, 1);
      }
    }
  }

  /** Extinguisher pops and wood-hit flashes (2 frames each), on visible tiles only. */
  function drawFlashes2(g, state, ox, oy) {
    for (const f of flashes2) {
      if (!isTileVisible(state, Math.floor(f.x / ART_TILE), Math.floor(f.y / ART_TILE))) continue;
      const frame = Math.min(f.shapes.length - 1, Math.floor((f.t / f.ttl) * f.shapes.length));
      g.fillStyle = f.color;
      for (const [dx, dy] of f.shapes[frame]) g.fillRect(Math.round(f.x) - ox + dx, Math.round(f.y) - oy + dy, 1, 1);
    }
  }

  /** White powder left on the floor under each burst canister (floor decal, under the actors). */
  function drawResidue(g, state, ox, oy) {
    g.fillStyle = '#e6e7e2';
    for (const e of state.floor.extinguishers ?? []) {
      if (!e.broken) continue;
      const cx = e.tx * ART_TILE + 8 - ox;
      const cy = (e.ty + 1) * ART_TILE + 1 - oy;
      for (const [dx, dy] of RESIDUE) g.fillRect(cx + dx, cy + dy, 1, 1);
    }
  }

  /** Powder haze over the cloud tiles: dithered, churning, denser in the middle; also over explored (fogged) tiles. */
  function drawHaze(g, state, ox, oy, x0, x1, y0, y1) {
    const mask = state.grid.cloudMask;
    const clouds = state.clouds;
    if (!mask || !clouds?.length) return;
    const w = state.grid.w;
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const i = tx + ty * w;
        if (!mask[i] || !(state.explored[i] || state.visible[i] > 0)) continue;
        let level = 0;
        for (const c of clouds) if (c.tiles.includes(i)) level = Math.max(level, hazeLevel(c, tx, ty));
        if (level <= 0) continue;
        const lit = state.visible[i] > 0;
        g.globalAlpha = lit ? 0.9 : 0.55; // fogged explored tiles keep a dimmer veil
        g.drawImage(hazeSprite(level, hazePhase(tx, ty, clock)), tx * ART_TILE - ox, ty * ART_TILE - oy);
      }
    }
    g.globalAlpha = 1;
  }

  /** Muzzle light: lights the already-seen tiles around the muzzle for MUZZLE_LIGHT_SEC (works for every shooter). */
  function addMuzzleLight(ev) {
    const l = lightSlots[lightNext];
    lightNext = (lightNext + 1) % MAX_MUZZLE_LIGHTS;
    l.ttl = MUZZLE_LIGHT_SEC;
    l.tx = Math.floor(ev.x / TILE_SIZE);
    l.ty = Math.floor(ev.y / TILE_SIZE);
  }

  /** Feed core events (call before they are cleared): flashes, blood, wall sparks / dust, door swings, flinch, lights. */
  function onEvents(events, state = null) {
    syncFloor(state);
    for (const ev of events) {
      if (ev.type === 'flashBang') detonate(ev.x / WU, ev.y / WU);
      else if (ev.type === 'fragBlast') detonateFrag(ev.x / WU, ev.y / WU);
      else if (ev.type === 'gasBoom') detonateGas(ev.x / WU, ev.y / WU);
      else if (ev.type === 'flashed' && ev.player) whiteout = WHITEOUT_TIME * Math.max(1, state?.player?.flashed ?? 1);
      if (ev.type === 'shot') { flashes.set(ev.shooter, FLASH_TTL); ejectCasing(ev); fxShot(actorFx, ev.shooter); addMuzzleLight(ev); startTrail(state, ev); }
      else if (ev.type === 'kill') markBlood(ev, true);
      else if (ev.type === 'spotted') spots.set(ev.enemy, SPOT_TTL);
      else if (ev.type === 'door') startSwing(swings, Math.floor(ev.x / TILE_SIZE), Math.floor(ev.y / TILE_SIZE), ev.open);
      else if (ev.type === 'hit') {
        markBlood(ev, false);
        if (!ev.hostage) fxHit(actorFx, ev.target, ev.x - (ev.sx ?? ev.x), ev.y - (ev.sy ?? ev.y));
      } else if (ev.type === 'extinguisher') extBurst(ev);
      else if (ev.type === 'impact') {
        // the burst itself plays in wallHit() when the visible bullet reaches the wall
        if (ev.tx !== undefined) tagHitTile(ev);
        const h = state?.grid ? locateHole(state.grid, ev.x, ev.y, holes.size) : null;
        if (h) holes.add(h);
      }
    }
  }

  function tickEffects(dt) {
    for (const [id, t] of flashes) {
      if (t - dt <= 0) flashes.delete(id);
      else flashes.set(id, t - dt);
    }
    for (let i = blasts.length - 1; i >= 0; i--) {
      blasts[i].t += dt;
      if (blasts[i].t >= BLAST_TTL) blasts.splice(i, 1);
    }
    for (let i = fragBlasts.length - 1; i >= 0; i--) {
      fragBlasts[i].t += dt;
      if (fragBlasts[i].t >= FRAG_RING_TTL) fragBlasts.splice(i, 1);
    }
    for (let i = gasBlasts.length - 1; i >= 0; i--) {
      gasBlasts[i].t += dt;
      if (gasBlasts[i].t >= GAS_RING_TTL) gasBlasts.splice(i, 1);
    }
    whiteout = Math.max(0, whiteout - dt);
    for (const [id, t] of spots) {
      if (t - dt <= 0) spots.delete(id);
      else spots.set(id, t - dt);
    }
    stepCasings(flying, dt, casings);
    tickParticles(ps, dt);
    tickTrails(trails, dt);
    collectArrivals(trails, onArrive);
    tickImpacts(impacts, dt);
    tickJets(jets, dt, (j, ang, k) => {
      const x = j.tx * ART_TILE + ART_TILE / 2;
      const y = j.ty * ART_TILE + 11;
      const sp = 40 + Math.random() * 40;
      const a = ang + (Math.random() - 0.5) * 0.35;
      spawnParticle(ps, x, y, Math.cos(a) * sp, Math.sin(a) * sp * 0.8, 0.5 + Math.random() * 0.5, POWDER[(Math.random() * 3) | 0], 2 + ((Math.random() * 3) | 0), -2, true, 0.35 + 0.35 * k);
    });
    for (let i = flashes2.length - 1; i >= 0; i--) {
      flashes2[i].t += dt;
      if (flashes2[i].t >= flashes2[i].ttl) flashes2.splice(i, 1);
    }
    tickSplats(splats, dt);
    tickSwings(swings, dt);
    fxTick(actorFx, dt);
    for (const l of lightSlots) if (l.ttl > 0) l.ttl -= dt;
  }

  function drawMuzzleFlash(g, x, y, dir, frame) {
    const m = muzzleOffset(dir);
    const r = FLASH_R[frame];
    g.drawImage(flashSprite(frame), x + m.x - r, y + m.y - r);
  }

  /** Brass casings lying on the floor (visible tiles only) and the ones still in the air. */
  function drawCasings(g, state, ox, oy) {
    for (const c of casings.list()) {
      if (!isTileVisible(state, Math.floor(c.x / ART_TILE), Math.floor(c.y / ART_TILE))) continue;
      g.drawImage(casingSprite(c.v), c.x - ox, c.y - oy);
    }
    for (const c of flying.list) {
      if (!isTileVisible(state, Math.floor(c.x / ART_TILE), Math.floor(c.y / ART_TILE))) continue;
      g.drawImage(casingSprite(c.v), Math.round(c.x) - ox, Math.round(c.y - c.h) - oy);
    }
  }


  /** Bullet streaks and their smoke trails (pixel-snapped). Enemy trails only show on tiles the player can see. */
  function drawTrails(g, state, ox, oy) {
    const seen = (x, y) => isTileVisible(state, Math.floor(x / ART_TILE), Math.floor(y / ART_TILE));
    for (const t of trails.items) {
      if (!t.live) continue;
      forEachSmoke(t, (x, y, size, a) => {
        if (!seen(x, y)) return;
        g.globalAlpha = a;
        g.fillStyle = t.style.smokeColor;
        g.fillRect(Math.round(x) - ox, Math.round(y) - oy, size, size);
      });
      g.globalAlpha = 1;
      forEachStreak(t, (x, y, color) => {
        if (!t.swat && !seen(x, y)) return;
        g.fillStyle = color;
        g.fillRect(Math.round(x) - ox, Math.round(y) - oy, 1, 1);
      });
    }
  }

  function drawParticles(g, state, ox, oy) {
    const items = ps.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      if (p.ttl <= 0 || !isTileVisible(state, Math.floor(p.x / ART_TILE), Math.floor(p.y / ART_TILE))) continue;
      g.fillStyle = p.color;
      if (p.fade) g.globalAlpha = particleAlpha(p) * (p.alpha ?? 0.6);
      g.fillRect(Math.round(p.x) - ox, Math.round(p.y) - oy, p.size, p.size);
      if (p.fade) g.globalAlpha = 1;
    }
  }

  // ----- lighting (additive, over the fog; only tiles the player has seen) -----

  /** Warm muzzle light around each fresh shot: brightens explored / visible tiles near the muzzle, never unseen ones. */
  function drawMuzzleLights(g, state, ox, oy) {
    solidGrid = state.grid;
    const sprite = muzzleLightSprite();
    g.globalCompositeOperation = 'lighter';
    for (const l of lightSlots) {
      if (l.ttl <= 0) continue;
      const n = lightTiles(state.visible, state.explored, isSolidTile, MAP_W, MAP_H, l.tx, l.ty, MUZZLE_RADIUS, lit);
      const fade = (l.ttl / MUZZLE_LIGHT_SEC) * MUZZLE_LIGHT_ALPHA;
      for (let i = 0; i < n; i++) {
        g.globalAlpha = fade * lit.k[i];
        const di = lit.tx[i] - l.tx + MUZZLE_RADIUS;
        const dj = lit.ty[i] - l.ty + MUZZLE_RADIUS;
        g.drawImage(sprite, di * ART_TILE, dj * ART_TILE, ART_TILE, ART_TILE, lit.tx[i] * ART_TILE - ox, lit.ty[i] * ART_TILE - oy, ART_TILE, ART_TILE);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** Monitor / reception / EXIT glows on screen (capped), pulsing slightly; only over seen tiles. */
  function drawGlows(g, state, glows, ox, oy) {
    const n = cullGlows(glows, ox, oy, buf.w, buf.h, GLOW_CAP, glowOut);
    if (!n) return;
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const gl = glowOut[i];
      const ti = gl.ty * MAP_W + gl.tx;
      if (!(state.visible[ti] > 0) && !state.explored[ti]) continue;
      const k = GLOW_KINDS[gl.kind];
      g.globalAlpha = GLOW_ALPHA * k.alpha * glowPulse(gl.phase, clock);
      g.drawImage(glowSprite(gl.kind), Math.round(gl.x) - k.r - ox, Math.round(gl.y) - k.r - oy);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  // ----- flashbang visuals -----

  function disc(g, cx, cy, r) {
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.floor(Math.sqrt(r * r - dy * dy));
      g.fillRect(cx - w, cy + dy, w * 2 + 1, 1);
    }
  }

  function ring(g, cx, cy, r) {
    let x = r;
    let y = 0;
    let err = 1 - r;
    while (x >= y) {
      for (const [px, py] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) g.fillRect(cx + px, cy + py, 1, 1);
      y++;
      if (err < 0) err += 2 * y + 1;
      else { x--; err += 2 * (y - x) + 1; }
    }
  }

  /** Small dark pixel can flying in a tiny arc (visual y offset only); blinks red just before the bang. */
  function drawGrenades(g, state, ox, oy) {
    for (const gr of state.grenades ?? []) {
      const tx = Math.floor(gr.x / TILE_SIZE);
      const ty = Math.floor(gr.y / TILE_SIZE);
      if (!isTileVisible(state, tx, ty)) continue;
      const f = gr.flight > 0 ? Math.min(1, gr.age / gr.flight) : 1;
      const lift = Math.round(4 * f * (1 - f) * 14) + (f >= 1 ? 0 : 3);
      const x = Math.round(gr.x / WU) - ox;
      const y = Math.round(gr.y / WU) - oy;
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x - 1, y, 3, 1);
      if (gr.kind === 'frag') {
        const left = gr.fuse - gr.age;
        const blink = f >= 1 && Math.floor(gr.age * (left < 0.5 ? 26 : 10)) % 2 === 0;
        g.drawImage(fragSprite(blink), x - 4, y - lift - 9);
        continue;
      }
      const blink = f >= 1 && Math.floor(gr.age * 14) % 2 === 0;
      g.drawImage(flashbangSprite(blink), x - 4, y - lift - 9);
    }
  }

  /** Flashbang went off at (x,y) art px: flash timeline, sparks, canister debris, lingering smoke, scorch mark. */
  function detonate(x, y) {
    blasts.push({ x, y, t: 0 });
    if (scorches.length >= SCORCH_CAP) scorches.shift();
    scorches.push({ x, y, seed: (Math.random() * 1e9) | 0 });
    const cy = y - 4;
    for (let i = 0; i < 18; i++) {
      const v = radialVelocity(i, 18, 140, Math.random());
      spawnParticle(ps, x, cy, v.vx, v.vy - 20, 0.18 + Math.random() * 0.2, i % 3 ? '#fff6c0' : '#ffffff', 1, 120);
    }
    for (let i = 0; i < 5; i++) {
      const v = radialVelocity(i, 5, 60, Math.random());
      spawnParticle(ps, x, cy, v.vx, v.vy - 45, 0.5 + Math.random() * 0.3, i % 2 ? '#3a3f3a' : '#5c625a', 2, 220);
    }
    for (let i = 0; i < 12; i++) {
      const v = radialVelocity(i, 12, 16, Math.random());
      spawnParticle(ps, x + v.vx * 0.15, cy + v.vy * 0.15, v.vx, v.vy - 5 - Math.random() * 5, 1.6 + Math.random() * 1.2,
        i % 2 ? '#d9dcd6' : '#b8bcb6', 4 + (i % 3), -2, true);
    }
  }

  /** Burn marks on the floor (visible tiles only), drawn with the floor decals. */
  function drawScorches(g, state, ox, oy) {
    const shades = ['rgba(18,16,14,0.75)', 'rgba(30,28,25,0.45)', 'rgba(40,38,34,0.35)'];
    for (const sc of scorches) {
      if (!isTileVisible(state, Math.floor(sc.x / ART_TILE), Math.floor(sc.y / ART_TILE))) continue;
      const cx = Math.round(sc.x) - ox;
      const cy = Math.round(sc.y) - oy;
      forEachScorchPixel(sc.seed, (dx, dy, k) => {
        g.fillStyle = shades[k];
        g.fillRect(cx + dx, cy + dy, 1, 1);
      });
    }
  }

  /** Frag burn marks: larger than the flashbang's, with debris specks; stay on the floor. */
  function drawFragScorches(g, state, ox, oy) {
    const shades = ['rgba(14,12,10,0.8)', 'rgba(28,25,22,0.5)', 'rgba(40,36,32,0.35)', 'rgba(60,56,50,0.9)'];
    for (const sc of fragScorches) {
      if (!isTileVisible(state, Math.floor(sc.x / ART_TILE), Math.floor(sc.y / ART_TILE))) continue;
      const cx = Math.round(sc.x) - ox;
      const cy = Math.round(sc.y) - oy;
      forEachFragScorch(sc.seed, (dx, dy, k) => {
        g.fillStyle = shades[k];
        g.fillRect(cx + dx, cy + dy, 1, 1);
      });
    }
  }

  /** Flattened pixel ring (the 3/4 floor makes circles into ellipses). */
  function ellipseRing(g, cx, cy, rx, ry) {
    const n = Math.max(12, Math.round(rx * 5));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.fillRect(cx + Math.round(Math.cos(a) * rx), cy + Math.round(Math.sin(a) * ry), 1, 1);
    }
  }

  /** Frag went off at (x,y) art px: fireball timeline, dust ring, sparks, metal, dust puffs, smoke column, scorch. */
  function detonateFrag(x, y) {
    const seed = (Math.random() * 1e9) | 0;
    fragBlasts.push({ x, y, t: 0, seed });
    if (fragScorches.length >= FRAG_SCORCH_CAP) fragScorches.shift();
    fragScorches.push({ x, y, seed });
    for (const p of fragParticles(seed)) spawnParticle(ps, x + p.dx, y + p.dy, p.vx, p.vy, p.ttl, p.color, p.size, p.g, p.fade, p.alpha);
  }

  /** Gas cylinder went off at (x,y) art px: flash, rolling fireball, mushroom smoke, dust ring, sparks, metal / counter chunks, scorch. */
  function detonateGas(x, y) {
    const seed = (Math.random() * 1e9) | 0;
    gasBlasts.push({ x, y, t: 0, seed });
    if (gasScorches.length >= GAS_SCORCH_CAP) gasScorches.shift();
    gasScorches.push({ x, y, seed });
    for (const p of gasParticles(seed)) spawnParticle(ps, x + p.dx, y + p.dy, p.vx, p.vy, p.ttl, p.color, p.size, p.g, p.fade, p.alpha);
  }

  /** Big burn marks with soot streaks (stay on the floor). */
  function drawGasScorches(g, state, ox, oy) {
    const shades = ['rgba(12,10,8,0.85)', 'rgba(26,23,20,0.55)', 'rgba(40,36,32,0.35)', 'rgba(60,56,50,0.9)', 'rgba(18,16,14,0.4)'];
    for (const sc of gasScorches) {
      if (!isTileVisible(state, Math.floor(sc.x / ART_TILE), Math.floor(sc.y / ART_TILE))) continue;
      const cx = Math.round(sc.x) - ox;
      const cy = Math.round(sc.y) - oy;
      forEachGasScorch(sc.seed, (dx, dy, k) => {
        g.fillStyle = shades[k];
        g.fillRect(cx + dx, cy + dy, 1, 1);
      });
    }
  }

  /** Dust ring on the floor, flame blobs rolling up, the big fireball (rim, body, hot centre) and the white flash. */
  function drawGasBlast(g, state, ox, oy) {
    for (const b of gasBlasts) {
      if (!isTileVisible(state, Math.floor(b.x / ART_TILE), Math.floor(b.y / ART_TILE))) continue;
      const sh = gasShape(b.t, b.seed);
      const cx = Math.round(b.x) - ox;
      const cy = Math.round(b.y) - oy;
      if (sh.ring) {
        g.fillStyle = `rgba(150,135,115,${sh.ring.a.toFixed(3)})`;
        ellipseRing(g, cx, cy, sh.ring.r, Math.round(sh.ring.r * 0.55));
        g.fillStyle = `rgba(110,98,84,${(sh.ring.a * 0.7).toFixed(3)})`;
        ellipseRing(g, cx, cy, sh.ring.r - 1, Math.round((sh.ring.r - 1) * 0.55));
        g.fillStyle = `rgba(120,108,92,${(sh.ring.a * 0.45).toFixed(3)})`;
        ellipseRing(g, cx, cy, Math.max(1, sh.ring.r - 4), Math.round(Math.max(1, sh.ring.r - 4) * 0.55));
      }
      const fy = cy - 6 - Math.round(sh.lift * 0.6);
      for (const bl of sh.blobs) {
        g.fillStyle = sh.rim;
        disc(g, cx + bl.dx, fy + bl.dy, bl.r + 1);
        g.fillStyle = bl.color;
        disc(g, cx + bl.dx, fy + bl.dy, bl.r);
      }
      if (sh.fireR > 0) {
        g.fillStyle = sh.rim;
        disc(g, cx, fy, sh.fireR + 1);
        g.fillStyle = sh.fireColor;
        disc(g, cx, fy, sh.fireR);
        g.fillStyle = '#ffb43a';
        disc(g, cx, fy - 1, Math.round(sh.fireR * 0.62));
        g.fillStyle = '#ffe27a';
        disc(g, cx, fy - 2, Math.round(sh.fireR * 0.3));
      }
      if (sh.flashR > 0) {
        g.fillStyle = '#ffd36a';
        disc(g, cx, cy - 6, sh.flashR + 2);
        g.fillStyle = '#ffffff';
        disc(g, cx, cy - 6, sh.flashR);
      }
    }
  }

  /** Strong warm light over the seen tiles around each fresh gas blast (radius 5 tiles, 0.5 s). */
  function drawGasLights(g, state, ox, oy) {
    if (!gasBlasts.length) return;
    solidGrid = state.grid;
    const sprite = gasLightSprite();
    g.globalCompositeOperation = 'lighter';
    for (const b of gasBlasts) {
      const k = gasShape(b.t, b.seed).light;
      if (k <= 0) continue;
      const tx = Math.floor(b.x / ART_TILE);
      const ty = Math.floor(b.y / ART_TILE);
      const n = lightTiles(state.visible, state.explored, isSolidTile, MAP_W, MAP_H, tx, ty, GAS_LIGHT_RADIUS, litBig);
      for (let i = 0; i < n; i++) {
        g.globalAlpha = Math.min(1, k * 1.1 * litBig.k[i]);
        const di = litBig.tx[i] - tx + GAS_LIGHT_RADIUS;
        const dj = litBig.ty[i] - ty + GAS_LIGHT_RADIUS;
        g.drawImage(sprite, di * ART_TILE, dj * ART_TILE, ART_TILE, ART_TILE, litBig.tx[i] * ART_TILE - ox, litBig.ty[i] * ART_TILE - oy, ART_TILE, ART_TILE);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** Animated flames (3 frames) on every burning tile that is in view; they die down over the last 1.5 s of the patch. */
  function drawFires(g, state, ox, oy) {
    for (const f of state.fires ?? []) {
      const level = fireLevel(f.age, f.life);
      for (const i of f.tiles) {
        const tx = i % state.grid.w;
        const ty = (i / state.grid.w) | 0;
        if (!isTileVisible(state, tx, ty)) continue;
        g.drawImage(fireSprite(level, fireFrame(clock, tx, ty)), tx * ART_TILE - ox, ty * ART_TILE - oy + 15 - FIRE_H + 1);
      }
    }
  }

  /** Embers drifting up from burning tiles (UI particles, only on tiles in view). */
  function emitEmbers(state, dt) {
    if (!state.fires?.length) { emberAcc = 0; return; }
    emberAcc += dt * 14;
    while (emberAcc >= 1) {
      emberAcc -= 1;
      const f = state.fires[(Math.random() * state.fires.length) | 0];
      const i = f.tiles[(Math.random() * f.tiles.length) | 0];
      const tx = i % state.grid.w;
      const ty = (i / state.grid.w) | 0;
      if (fireLevel(f.age, f.life) === 2 && Math.random() < 0.5) continue;
      if (!isTileVisible(state, tx, ty)) continue;
      spawnParticle(ps, tx * ART_TILE + 3 + Math.random() * 10, ty * ART_TILE + 6, (Math.random() - 0.5) * 8, -(14 + Math.random() * 16), 0.5 + Math.random() * 0.6,
        Math.random() < 0.5 ? '#ffb43a' : '#ff6a1f', 1, -4, false);
    }
  }

  /** Warm flickering light over the seen tiles around each fire patch and each burning jet. */
  function drawFireLights(g, state, ox, oy) {
    const spots = [];
    for (const f of state.fires ?? []) {
      const lvl = fireLevel(f.age, f.life);
      for (const i of f.tiles) spots.push({ tx: i % state.grid.w, ty: (i / state.grid.w) | 0, k: lvl === 0 ? 0.32 : lvl === 1 ? 0.2 : 0.1 });
    }
    for (const c of state.floor?.gasCylinders ?? []) if (c.state === 'leaking' && TUNING.gasFuse - c.fuse >= 0.3) spots.push({ tx: c.tx, ty: c.ty, k: 0.4 });
    if (!spots.length) return;
    solidGrid = state.grid;
    const sprite = fireLightSprite();
    g.globalCompositeOperation = 'lighter';
    for (const s of spots) {
      if (!isTileVisible(state, s.tx, s.ty)) continue;
      const flick = 0.75 + 0.25 * Math.sin(clock * 17 + s.tx * 3.1 + s.ty * 1.7) * Math.sin(clock * 7.3 + s.tx);
      const n = lightTiles(state.visible, state.explored, isSolidTile, MAP_W, MAP_H, s.tx, s.ty, MUZZLE_RADIUS, lit);
      for (let i = 0; i < n; i++) {
        g.globalAlpha = s.k * flick * lit.k[i];
        const di = lit.tx[i] - s.tx + MUZZLE_RADIUS;
        const dj = lit.ty[i] - s.ty + MUZZLE_RADIUS;
        g.drawImage(sprite, di * ART_TILE, dj * ART_TILE, ART_TILE, ART_TILE, lit.tx[i] * ART_TILE - ox, lit.ty[i] * ART_TILE - oy, ART_TILE, ART_TILE);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** Dust shockwave on the floor, then the fireball (rim, body, hot centre), flame blobs and the yellow-white core. */
  function drawFragBlast(g, state, ox, oy) {
    for (const b of fragBlasts) {
      if (!isTileVisible(state, Math.floor(b.x / ART_TILE), Math.floor(b.y / ART_TILE))) continue;
      const sh = fragShape(b.t, b.seed);
      const cx = Math.round(b.x) - ox;
      const cy = Math.round(b.y) - oy;
      if (sh.ring) {
        g.fillStyle = `rgba(150,135,115,${sh.ring.a.toFixed(3)})`;
        ellipseRing(g, cx, cy, sh.ring.r, Math.round(sh.ring.r * 0.55));
        g.fillStyle = `rgba(110,98,84,${(sh.ring.a * 0.7).toFixed(3)})`;
        ellipseRing(g, cx, cy, sh.ring.r - 1, Math.round((sh.ring.r - 1) * 0.55));
      }
      const fy = cy - 4;
      for (const bl of sh.blobs) { // flame blobs first: the fireball body covers their inner halves
        g.fillStyle = sh.rim;
        disc(g, cx + bl.dx, fy + bl.dy, bl.r + 1);
        g.fillStyle = '#ff8a24';
        disc(g, cx + bl.dx, fy + bl.dy, bl.r);
      }
      if (sh.fireR > 0) {
        g.fillStyle = sh.rim;
        disc(g, cx, fy, sh.fireR + 1);
        g.fillStyle = sh.fireColor;
        disc(g, cx, fy, sh.fireR);
        g.fillStyle = '#ffd36a';
        disc(g, cx, fy, Math.round(sh.fireR * 0.5));
      }
      if (sh.coreR > 0) {
        g.fillStyle = '#ffe27a';
        disc(g, cx, fy, sh.coreR + 1);
        g.fillStyle = '#fffbe0';
        disc(g, cx, fy, sh.coreR);
      }
    }
  }

  /** Warm orange light on the seen tiles around each fresh blast (like the muzzle light, only stronger and longer). */
  function drawFragLights(g, state, ox, oy) {
    if (!fragBlasts.length) return;
    solidGrid = state.grid;
    const sprite = fragLightSprite();
    g.globalCompositeOperation = 'lighter';
    for (const b of fragBlasts) {
      const k = fragShape(b.t, b.seed).light;
      if (k <= 0) continue;
      const tx = Math.floor(b.x / ART_TILE);
      const ty = Math.floor(b.y / ART_TILE);
      const n = lightTiles(state.visible, state.explored, isSolidTile, MAP_W, MAP_H, tx, ty, MUZZLE_RADIUS, lit);
      for (let i = 0; i < n; i++) {
        g.globalAlpha = k * 0.9 * lit.k[i];
        const di = lit.tx[i] - tx + MUZZLE_RADIUS;
        const dj = lit.ty[i] - ty + MUZZLE_RADIUS;
        g.drawImage(sprite, di * ART_TILE, dj * ART_TILE, ART_TILE, ART_TILE, lit.tx[i] * ART_TILE - ox, lit.ty[i] * ART_TILE - oy, ART_TILE, ART_TILE);
      }
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  /** White-hot core, 8 star rays and two expanding shockwave rings at each detonation. */
  function drawBlastCore(g, ox, oy) {
    for (const b of blasts) {
      const sh = blastShape(b.t);
      const cx = Math.round(b.x) - ox;
      const cy = Math.round(b.y) - oy - 4;
      for (const r of sh.rings) {
        g.fillStyle = `rgba(235,244,255,${r.a.toFixed(3)})`;
        ring(g, cx, cy, r.r);
        g.fillStyle = `rgba(180,210,255,${(r.a * 0.5).toFixed(3)})`;
        ring(g, cx, cy, r.r - 1);
      }
      forEachRay(sh.rays, (dx, dy, hot) => {
        g.fillStyle = hot ? '#ffffff' : '#fff3b8';
        g.fillRect(cx + dx, cy + dy, 1, 1);
      });
      if (sh.coreR > 0) {
        g.fillStyle = '#cfe6ff';
        disc(g, cx, cy, sh.coreR + 1);
        g.fillStyle = sh.coreColor;
        disc(g, cx, cy, sh.coreR);
      }
    }
  }

  function drawBlastLight(g, ox, oy) {
    for (const b of blasts) {
      const k = b.t / BLAST_TTL;
      g.fillStyle = `rgba(255,255,240,${(0.3 * (1 - k)).toFixed(3)})`;
      disc(g, Math.round(b.x) - ox, Math.round(b.y) - oy, Math.round(BLAST_LIGHT_R * (0.5 + k * 0.5)));
      g.fillStyle = `rgba(255,255,255,${(0.35 * (1 - k)).toFixed(3)})`;
      disc(g, Math.round(b.x) - ox, Math.round(b.y) - oy, Math.round(BLAST_LIGHT_R * 0.45));
    }
  }

  /** Reload progress (0..1) of the player's weapon, or null when not reloading / dead. */
  function reloadOf(state) {
    const p = state.player;
    if (!p.alive || !isReloading(p.weapon)) return null;
    return reloadProgress(p.weapon, statsOf(p.weapon).reload);
  }

  // ----- drawing into the low-res buffer -----

  function drawShadow(g, x, y) {
    g.fillStyle = 'rgba(0,0,0,0.35)';
    g.fillRect(x - 4, y - 1, 8, 1);
    g.fillRect(x - 7, y, 14, 1);
    g.fillRect(x - 4, y + 1, 8, 1);
  }

  /** Frame canvas of a drawable: reload / flinch action frames (cached lazily) or the walk / idle frame. */
  function frameOf(e) {
    if (e.anim === 'reload' || e.anim === 'flinch') return getActionFrame(e.sheet, e.dir, e.anim, e.t);
    return getFrame(e.sheet, e.dir, e.anim, e.t);
  }

  function drawDrawable(g, e, ox, oy) {
    const x = Math.round(e.fx) - ox;
    const y = Math.round(e.fy) - oy;
    if (!e.dead) drawShadow(g, x, y);
    if (e.dead) {
      g.drawImage(e.sheet.dead, x - e.sheet.deadAx, y - e.sheet.deadAy);
      return null;
    }
    const frame = frameOf(e);
    g.drawImage(frame, x - e.sheet.ax + e.ox, y - e.sheet.ay + e.oy);
    if (e.flash >= 0) drawMuzzleFlash(g, x + e.ox, y + e.oy, e.dir, e.flash);
    if (e.hpFrac < 1) drawHpBar(g, x, y + HEAD_Y - 4, e.hpFrac);
    if (e.spot) drawExclaim(g, x, y + HEAD_Y - 10);
    if (e.stun) drawStars(g, x, y + HEAD_Y - 4);
    return frame;
  }

  /** Three small yellow stars orbiting above a stunned head (centre x, y). */
  function drawStars(g, x, y) {
    for (let i = 0; i < 3; i++) {
      const a = clock * 6 + i * 2.094;
      const sx = Math.round(x + Math.cos(a) * 5);
      const sy = Math.round(y + Math.sin(a) * 1.6);
      g.fillStyle = '#14171b';
      g.fillRect(sx - 1, sy - 1, 3, 3);
      g.fillStyle = '#ffe27a';
      g.fillRect(sx, sy - 1, 1, 3);
      g.fillRect(sx - 1, sy, 3, 1);
    }
  }

  /** Small pixel HP bar (10x3 incl. border) centred on x, top at y. */
  function drawHpBar(g, x, y, frac) {
    const left = x - HP_BAR_W / 2;
    g.fillStyle = '#14171b';
    g.fillRect(left - 1, y - 1, HP_BAR_W + 2, 3);
    g.fillStyle = '#5a1a1a';
    g.fillRect(left, y, HP_BAR_W, 1);
    g.fillStyle = frac > 0.5 ? safeOr('#4aff8a') : frac > 0.25 ? '#ffd84a' : dangerOr('#ff4a4a');
    g.fillRect(left, y, Math.max(1, Math.round(HP_BAR_W * frac)), 1);
  }

  /** Pixel "!" (2x6 with a dark outline), bottom at y. */
  function drawExclaim(g, x, y) {
    g.fillStyle = '#14171b';
    g.fillRect(x - 2, y - 7, 4, 5);
    g.fillRect(x - 2, y - 1, 4, 3);
    g.fillStyle = dangerOr('#ff4a4a');
    g.fillRect(x - 1, y - 6, 2, 4);
    g.fillRect(x - 1, y, 2, 1);
  }

  /** Solid tiles in the row south of the actor whose drawn mass overlaps the sprite rect (art px, absolute). */
  function occludersOf(grid, e) {
    const fx = Math.round(e.fx);
    const fy = Math.round(e.fy);
    const row = Math.floor(fy / ART_TILE) + 1;
    const out = [];
    const tx0 = Math.floor((fx - SPRITE_HALF_W) / ART_TILE);
    const tx1 = Math.floor((fx + SPRITE_HALF_W - 1) / ART_TILE);
    for (let tx = tx0; tx <= tx1; tx++) {
      const h = tileHeight(grid.get(tx, row));
      if (h === 0) continue;
      const r = { x: tx * ART_TILE, y: row * ART_TILE - h, w: ART_TILE, h: h + ART_TILE };
      if (overlaps(fx - SPRITE_HALF_W, fy - SPRITE_H, SPRITE_HALF_W * 2, SPRITE_H, r.x, r.y, r.w, r.h)) out.push(r);
    }
    return out;
  }

  function drawSilhouette(g, p, ox, oy) {
    const { e, frame, rects } = p;
    const x = Math.round(e.fx) - ox;
    const y = Math.round(e.fy) - oy;
    g.save();
    g.beginPath();
    for (const r of rects) g.rect(r.x - ox, r.y - oy, r.w, r.h);
    g.clip();
    g.globalAlpha = 0.45;
    g.drawImage(silhouetteOf(frame), x - e.sheet.ax, y - e.sheet.ay);
    g.restore();
    if (e.silhouette === 'leader') drawChevron(g, x, y + HEAD_Y - 3);
    else if (e.silhouette === 'mate' && e.label) drawDigit(g, x, y + HEAD_Y - 7, e.label);
  }

  /** 3x5 pixel digit (dark outline + silhouette colour) centred on x, top at y. */
  function drawDigit(g, x, y, ch) {
    const rows = DIGITS[ch];
    if (!rows) return;
    g.fillStyle = '#14171b';
    g.fillRect(x - 3, y - 1, 5, 7);
    g.fillStyle = SILHOUETTE_COLOR;
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 3; c++) if (rows[r] & (4 >> c)) g.fillRect(x - 2 + c, y + r, 1, 1);
    }
  }

  function drawChevron(g, x, y) {
    g.fillStyle = SILHOUETTE_COLOR;
    g.fillRect(x - 3, y - 2, 2, 1);
    g.fillRect(x + 1, y - 2, 2, 1);
    g.fillRect(x - 2, y - 1, 2, 1);
    g.fillRect(x, y - 1, 2, 1);
    g.fillRect(x - 1, y, 2, 1);
  }

  function drawRowTiles(g, grid, decor, ty, x0, x1, ox, oy) {
    const dy = ty * ART_TILE - oy;
    for (let tx = x0; tx <= x1; tx++) {
      const t = grid.get(tx, ty);
      if (tileHeight(t) === 0) continue;
      if (t === TILE.DOOR_CLOSED && swings.list.length && findSwing(swings, tx, ty)) continue; // closing: the leaf is drawn on the floor
      const gc = t === TILE.COVER && gasNow.size ? gasNow.get(tx + ty * grid.w) : null;
      const leaking = gc && (gc.state === 'leaking' || gc.state === 'primed') ? gc : null;
      const shx = leaking ? leakShake(clock).dx : 0; // the cylinder shakes 1 px while it hisses
      drawSolidTile(g, atlas, grid, decor, tx, ty, tx * ART_TILE - ox + shx, dy);
        if (stateNow.floor.file && t === TILE.COVER && !gc && (tx + ty) % 2 === 0) {
          const x = tx * ART_TILE - ox;
          g.fillStyle = '#162838';
          g.fillRect(x + 1, dy - 3, 14, 16);
          for (let k = 0; k < 4; k++) {
            g.fillStyle = '#395365';
            g.fillRect(x + 2, dy - 2 + k * 4, 12, 3);
            g.fillStyle = (Math.floor(clock * 3) + k + tx) % 4 ? '#48ded3' : '#d9a643';
            g.fillRect(x + 3, dy - 1 + k * 4, 2, 1);
          }
        }
      if (leaking && stateNow && isTileVisible(stateNow, tx, ty)) drawJet(g, leaking, tx * ART_TILE - ox + shx, dy);
      const ext = t === TILE.WALL && extNow.size ? extNow.get(tx + ty * grid.w) : null;
      if (ext) g.drawImage(extinguisherSprite(ext.broken), tx * ART_TILE - ox + 4, dy + 4); // on the south face (dynamic overlay)
    }
  }

  /** Jet from the valve of a leaking cylinder: white hiss, then a blue-orange flame after 0.3 s. (dx, dy) = buffer position of the tile. */
  function drawJet(g, c, dx, dy) {
    const t = c.state === 'leaking' ? TUNING.gasFuse - c.fuse : 0.5;
    const vx = dx + 9;
    const vy = dy + 1; // valve: top of the cylinder
    forEachJetPixel(t, c.tx * 31 + c.ty * 17, (x, y, color) => {
      g.fillStyle = color;
      g.fillRect(vx + x, vy + y, 1, 1);
    });
  }

  /** Bullet holes of one tile row (after that row's walls so they sit on the face / cap). */
  function drawRowHoles(g, rows, ty, ox, oy) {
    for (const h of rows.get(ty) ?? []) g.drawImage(holeSprite(h.v), h.x - 1 - ox, h.y - 1 - oy);
  }

  /** Points of a pixel circle ring (midpoint algorithm) with their clockwise angle from 12 o'clock, cached per radius. */
  const ringCache = new Map();
  function ringPoints(r) {
    let pts = ringCache.get(r);
    if (pts) return pts;
    const seen = new Set();
    pts = [];
    let x = r;
    let y = 0;
    let err = 1 - r;
    while (x >= y) {
      for (const [px, py] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) {
        const k = px * 1000 + py;
        if (seen.has(k)) continue;
        seen.add(k);
        pts.push({ x: px, y: py, a: (Math.atan2(px, -py) + Math.PI * 2) % (Math.PI * 2) });
      }
      y++;
      if (err < 0) err += 2 * y + 1;
      else { x--; err += 2 * (y - x) + 1; }
    }
    ringCache.set(r, pts);
    return pts;
  }

  /** Reload progress: dark track + amber arc growing clockwise from 12 o'clock. */
  function drawReloadRing(g, cx, cy, frac) {
    const pts = ringPoints(RELOAD_RING_R);
    g.fillStyle = 'rgba(10,14,12,0.55)';
    for (const p of pts) g.fillRect(cx + p.x, cy + p.y, 1, 1);
    g.fillStyle = THEME.amber;
    const limit = frac * Math.PI * 2;
    for (const p of pts) if (p.a <= limit) g.fillRect(cx + p.x, cy + p.y, 1, 1);
  }

  function drawCrosshair(g, mouse, scale, reload = null) {
    if (!mouse || !mouse.inside) return;
    const cx = Math.floor(mouse.sx / scale);
    const cy = Math.floor(mouse.sy / scale);
    if (reload !== null) drawReloadRing(g, cx, cy, reload);
    const white = [[0, 0]];
    for (const d of [2, 3]) white.push([d, 0], [-d, 0], [0, d], [0, -d]);
    g.fillStyle = '#14171b';
    for (const [dx, dy] of white) {
      g.fillRect(cx + dx - 1, cy + dy, 3, 1);
      g.fillRect(cx + dx, cy + dy - 1, 1, 3);
    }
    g.fillStyle = '#ffffff';
    for (const [dx, dy] of white) g.fillRect(cx + dx, cy + dy, 1, 1);
  }

  /** Pulsing green glow on the STAIRS_UP tile once the floor is cleared. */
  function drawStairsGlow(g, state, ox, oy) {
    if (!isFloorCleared(state)) return;
    const { x, y } = state.floor.exit;
    const pulse = 0.25 + 0.2 * Math.sin(clock * 5);
    g.fillStyle = `rgba(74,255,138,${pulse.toFixed(3)})`;
    g.fillRect(x * ART_TILE - ox, y * ART_TILE - oy, ART_TILE, ART_TILE);
    g.fillStyle = `rgba(74,255,138,${(pulse * 0.4).toFixed(3)})`;
    g.fillRect(x * ART_TILE - ox - 2, y * ART_TILE - oy - 2, ART_TILE + 4, ART_TILE + 4);
  }

  // ----- enemy intel (drawn after the fog) -----

  /** Red silhouette of the enemy's current frame at 55% alpha + blinking corner brackets (feet-anchored). */
  function drawIntelSilhouette(g, e, ox, oy) {
    const x = Math.round(e.fx) - ox;
    const y = Math.round(e.fy) - oy;
    const frame = frameOf(e);
    g.save();
    g.globalAlpha = INTEL_ALPHA;
    g.drawImage(silhouetteOf(frame, intelColor()), x - e.sheet.ax, y - e.sheet.ay);
    g.restore();
    if (Math.floor(clock * 4) % 2 !== 0) return;
    g.fillStyle = intelColor();
    const l = x - SPRITE_HALF_W - 1;
    const r = x + SPRITE_HALF_W;
    const t = y - SPRITE_H - 1;
    const b = y + 1;
    g.fillRect(l, t, 3, 1); g.fillRect(l, t, 1, 3); // top-left
    g.fillRect(r - 2, b, 3, 1); g.fillRect(r, b - 2, 1, 3); // bottom-right
  }

  /** Dim red x on the floor where a reveal ended, fading out. */
  function drawLastKnown(g, state, ox, oy) {
    for (const m of state.intel?.lastKnown ?? []) {
      const a = Math.max(0, Math.min(1, m.ttl / TUNING.lastKnownTtl)) * 0.6;
      const x = Math.round(m.x / WU) - ox;
      const y = Math.round(m.y / WU) - oy;
      g.fillStyle = withAlpha(intelColor(), a);
      for (let i = -2; i <= 2; i++) {
        g.fillRect(x + i, y + i, 1, 1);
        g.fillRect(x + i, y - i, 1, 1);
      }
    }
  }

  /** Pixel arrow (dark outline + red fill) pointing along `angle`; a pip marks near (bright) or far (dark). */
  function drawArrow(g, x, y, angle, near, alpha) {
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const cx = Math.round(x);
    const cy = Math.round(y);
    const inArrow = (px, py, pad) => {
      const u = px * c + py * s;
      const v = -px * s + py * c;
      return u >= -3 - pad && u <= 4 + pad && Math.abs(v) <= (4 - u) * 0.55 + 0.2 + pad;
    };
    g.save();
    g.globalAlpha = alpha;
    for (let py = -7; py <= 7; py++) {
      for (let px = -7; px <= 7; px++) {
        if (inArrow(px, py, 1) && !inArrow(px, py, 0)) { g.fillStyle = '#14171b'; g.fillRect(cx + px, cy + py, 1, 1); }
      }
    }
    g.fillStyle = intelColor();
    for (let py = -7; py <= 7; py++) {
      for (let px = -7; px <= 7; px++) if (inArrow(px, py, 0)) g.fillRect(cx + px, cy + py, 1, 1);
    }
    g.fillStyle = near ? '#ffffff' : '#5a1a1a';
    g.fillRect(cx - Math.round(c), cy - Math.round(s), 1, 1);
    g.restore();
  }

  /** Arrows for revealed enemies outside the viewport, kept between the HUD plates (opts.hud: safe rect + touch reserve, CSS px). */
  function drawIntelArrows(g, state, ox, oy, scale, opts) {
    const hb = opts.hud;
    const reserve = hb?.reserve ? { x0: hb.reserve.x0 / scale, y1: hb.reserve.y1 / scale } : null;
    const safe = hb?.safe ? { x0: hb.safe.x0 / scale, y0: hb.safe.y0 / scale, x1: hb.safe.x1 / scale, y1: hb.safe.y1 / scale } : null;
    const pulse = 0.75 + 0.25 * Math.sin(clock * 8);
    for (const e of state.actors) {
      if (!isEnemyRevealed(state, e)) continue;
      const px = Math.round(e.x / WU) - ox;
      const py = Math.round(e.y / WU) - oy - 10;
      const ind = edgeIndicator(px, py, buf.w, buf.h, ARROW_INSET + 4, reserve, safe);
      if (!ind) continue;
      const near = Math.hypot(e.x - state.player.x, e.y - state.player.y) < NEAR_TILES * TILE_SIZE;
      drawArrow(g, ind.x, ind.y, ind.angle, near, pulse);
    }
  }

  /** Live things that warn the player: frags (fuse left) and leaking gas cylinders (fuse left). [{ x, y, left, fuse }] in world units. */
  function warnSources(state) {
    const out = [];
    for (const gr of state.grenades ?? []) if (gr.kind === 'frag') out.push({ x: gr.x, y: gr.y, left: Math.max(0, gr.fuse - gr.age), fuse: gr.fuse });
    for (const c of state.floor?.gasCylinders ?? []) {
      if (c.state === 'leaking') out.push({ x: (c.tx + 0.5) * TILE_SIZE, y: (c.ty + 0.5) * TILE_SIZE, left: Math.max(0, c.fuse), fuse: TUNING.gasFuse });
    }
    return out;
  }

  /** Red warning over every live frag / leaking cylinder: shrinking ring + blinking triangle, or an edge arrow when it is off-screen. */
  function drawFragWarnings(g, state, ox, oy, scale, opts) {
    const hb = opts.hud;
    const reserve = hb?.reserve ? { x0: hb.reserve.x0 / scale, y1: hb.reserve.y1 / scale } : null;
    const safe = hb?.safe ? { x0: hb.safe.x0 / scale, y0: hb.safe.y0 / scale, x1: hb.safe.x1 / scale, y1: hb.safe.y1 / scale } : null;
    const col = intelColor();
    for (const gr of warnSources(state)) {
      const near = Math.hypot(gr.x - state.player.x, gr.y - state.player.y) <= WARN_TILES * TILE_SIZE;
      if (!near && !isTileVisible(state, Math.floor(gr.x / TILE_SIZE), Math.floor(gr.y / TILE_SIZE))) continue;
      const left = gr.left;
      const w = warnShape(left, gr.fuse);
      const px = Math.round(gr.x / WU) - ox;
      const py = Math.round(gr.y / WU) - oy - 4;
      const ind = edgeIndicator(px, py - 8, buf.w, buf.h, ARROW_INSET + 4, reserve, safe);
      if (ind) {
        drawArrow(g, ind.x, ind.y, ind.angle, true, w.blink ? 1 : 0.5);
        continue;
      }
      g.fillStyle = withAlpha(col, 0.35 + 0.4 * (1 - left / gr.fuse));
      ellipseRing(g, px, py, w.ringR, Math.round(w.ringR * 0.6));
      ellipseRing(g, px, py, Math.max(1, w.ringR - 1), Math.round(Math.max(1, w.ringR - 1) * 0.6));
      if (!w.blink) continue;
      forEachWarnPixel((dx, dy, kind) => {
        g.fillStyle = kind === 'edge' ? '#2a0d0d' : kind === 'mark' ? '#ffffff' : col;
        g.fillRect(px + dx, py - 26 + dy, 1, 1);
      });
    }
  }

  function drawIntel(g, state, ox, oy) {
    drawLastKnown(g, state, ox, oy);
    for (const e of intelDraws) drawIntelSilhouette(g, e, ox, oy);
  }

  function drawWorld(g, view, state, camera, dt, opts) {
    const { ax: ox, ay: oy } = cameraOrigin(camera, view);
    const grid = state.grid;
    syncFloor(state);
    const art = floorArt(state);
    artNow = art;
    stateNow = state;
    if (gasFloor !== state.floor) {
      gasFloor = state.floor;
      gasNow = new Map((state.floor.gasCylinders ?? []).map((c) => [c.tx + c.ty * grid.w, c]));
    }
    if (extFloor !== state.floor) {
      extFloor = state.floor;
      extNow = new Map((state.floor.extinguishers ?? []).map((e) => [e.tx + e.ty * grid.w, e]));
    }
    const holeRows = new Map();
    for (const h of holes.list()) (holeRows.get(h.ty) ?? holeRows.set(h.ty, []).get(h.ty)).push(h);
    const bw = buf.w;
    const bh = buf.h;
    const x0 = Math.max(0, Math.floor(ox / ART_TILE) - 1);
    const x1 = Math.min(grid.w - 1, Math.floor((ox + bw - 1) / ART_TILE) + 1);
    const y0 = Math.max(0, Math.floor(oy / ART_TILE));
    const yFloor1 = Math.min(grid.h - 1, Math.floor((oy + bh - 1) / ART_TILE));
    const yEnd = Math.min(grid.h - 1, yFloor1 + 2);

    g.fillStyle = COLORS.bg;
    g.fillRect(0, 0, bw, bh);
    // 1. floors: the cached static layer, open-door leaves, loose casings
    drawFloorLayer(g, art.layer, ox, oy, bw, bh);
    drawOpenDoors(g, atlas, grid, art.decor, x0, x1, y0, yFloor1, ox, oy, swings.list.length ? isSwinging : null);
    for (const sw of swings.list) drawSwingLeaf(g, atlas, grid, art.decor, sw.tx, sw.ty, swingFrame(sw), ox, oy);
    drawScorches(g, state, ox, oy);
    drawFragScorches(g, state, ox, oy);
    drawGasScorches(g, state, ox, oy);
    drawResidue(g, state, ox, oy);
    drawSplats(g, state, ox, oy);
    drawCasings(g, state, ox, oy);
    drawStairsGlow(g, state, ox, oy);
    if (state.floor.file) {
      const file = state.floor.file;
      const x = file.x * ART_TILE - ox, y = file.y * ART_TILE - oy;
      g.fillStyle = '#103945';
      g.fillRect(x, y, 16, 16);
      g.fillStyle = state.collected ? '#466773' : '#60fff4';
      g.fillRect(x + 1, y + 13, 14, 1);
      if (!state.collected) {
        const top = y + 3 + Math.round(Math.sin(clock * 4));
        g.fillRect(x + 3, top, 5, 2);
        g.fillRect(x + 3, top + 2, 10, 6);
        g.fillStyle = '#168899';
        g.fillRect(x + 4, top + 3, 8, 1);
      }
    }
    // 2. rows north -> south: solids, then pending occlusion overlays, then actors by feet y
    const drawables = collectDrawables(state, dt);
    let di = 0;
    let pending = [];
    for (let ty = y0; ty <= yEnd; ty++) {
      drawRowTiles(g, grid, art.decor, ty, x0, x1, ox, oy);
      drawRowHoles(g, holeRows, ty, ox, oy);
      for (const p of pending) drawSilhouette(g, p, ox, oy);
      pending = [];
      while (di < drawables.length && Math.floor(drawables[di].fy / ART_TILE) < ty) di++;
      while (di < drawables.length && Math.floor(drawables[di].fy / ART_TILE) === ty) {
        const e = drawables[di++];
        const frame = drawDrawable(g, e, ox, oy);
        if (!frame || !e.silhouette) continue;
        const rects = occludersOf(grid, e);
        if (rects.length) pending.push({ e, frame, rects });
      }
    }
    for (const p of pending) drawSilhouette(g, p, ox, oy);
    drawGrenades(g, state, ox, oy);
    drawFires(g, state, ox, oy);
    fog.drawFog(g, state, ox, oy, bw, bh, clock);
    drawHaze(g, state, ox, oy, x0, x1, y0, yEnd);
    drawGlows(g, state, art.glows, ox, oy);
    drawMuzzleLights(g, state, ox, oy);
    drawIntel(g, state, ox, oy);
    drawFragLights(g, state, ox, oy);
    drawGasLights(g, state, ox, oy);
    drawFireLights(g, state, ox, oy);
    drawBlastLight(g, ox, oy);
    drawBlastCore(g, ox, oy);
    drawTrails(g, state, ox, oy);
    drawImpacts(g, state, ox, oy);
    drawFlashes2(g, state, ox, oy);
    drawParticles(g, state, ox, oy);
    drawFragBlast(g, state, ox, oy); // after the particles: the fireball hides the smoke that starts inside it
    drawGasBlast(g, state, ox, oy);
    fog.drawVignette(g, bw, bh);
    const artScale = pixelScale(view.w, view.h, view.touch);
    drawIntelArrows(g, state, ox, oy, artScale, opts);
    drawFragWarnings(g, state, ox, oy, artScale, opts);
    drawCrosshair(g, opts.mouse, artScale, reloadOf(state), opts.shake);
    return { ox, oy };
  }

  function drawRoomNames(rooms, ox, oy, scale) {
    for (const r of rooms) {
      const sx = (r.x * ART_TILE - ox) * scale + 3;
      const sy = (r.y * ART_TILE - oy) * scale + 3;
      drawText(ctx, r.name ?? String(r.id), sx, sy, { color: THEME.hudText, outline: true });
    }
  }

  /** Camera follows the player (lerp), offset toward the aim point (max 120 world px). */
  function updateCamera(camera, view, state, input, dt, snap = false) {
    camera.zoom = pixelScale(view.w, view.h, view.touch) / WU;
    const p = state.player;
    let ox = (input.aimX - p.x) * 0.25;
    let oy = (input.aimY - p.y) * 0.25;
    const len = Math.hypot(ox, oy);
    if (len > MAX_AIM_OFFSET) {
      ox = (ox / len) * MAX_AIM_OFFSET;
      oy = (oy / len) * MAX_AIM_OFFSET;
    }
    const k = snap ? 1 : 1 - Math.exp(-CAMERA_LERP * dt);
    camera.x += (p.x + ox - camera.x) * k;
    camera.y += (p.y + oy - camera.y) * k;
    clampCamera(camera, view);
    // world position of the view's top-left corner, snapped to art px (used for mouse -> world)
    const o = cameraOrigin(camera, view);
    camera.ox = o.ax * WU;
    camera.oy = o.ay * WU;
  }

  /**
   * Keep the view inside the map; center the axis when the map is smaller than the view. view.padBottom (CSS px, the
   * HUD band) lets the camera scroll that far past the bottom edge so the player never ends up under the plates.
   */
  function clampCamera(camera, view) {
    const halfW = view.w / 2 / camera.zoom;
    const halfH = view.h / 2 / camera.zoom;
    const pad = (view.padBottom ?? 0) / camera.zoom;
    const worldW = MAP_W * TILE_SIZE;
    const worldH = MAP_H * TILE_SIZE + pad;
    camera.x = worldW <= halfW * 2 ? worldW / 2 : Math.min(Math.max(camera.x, halfW), worldW - halfW);
    camera.y = worldH <= halfH * 2 ? worldH / 2 : Math.min(Math.max(camera.y, halfH), worldH - halfH);
  }

  /** Full-screen white overlay: fully white for a moment, then fading to clear. */
  function drawWhiteout(view) {
    if (whiteout <= 0) return;
    const alpha = Math.min(1, whiteout / (WHITEOUT_TIME - WHITEOUT_HOLD));
    ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(3)})`;
    ctx.fillRect(0, 0, view.w, view.h);
  }

  /** opts: { mouse, showRoomNames, dt, shake: { x, y } in art px } */
  function render(view, state, camera, opts = {}) {
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, view.w, view.h);
    if (!state?.floor) return;
    const dt = opts.dt ?? 0;
    clock += dt;
    tickEffects(dt);
    emitEmbers(state, dt);
    const scale = pixelScale(view.w, view.h, view.touch);
    const b = ensureBuffer(view, scale);
    const { ox, oy } = drawWorld(b.g, view, state, camera, dt, opts);
    ctx.imageSmoothingEnabled = false;
    const ringing = whiteout > 0 && 'filter' in ctx;
    if (ringing) ctx.filter = `grayscale(${Math.min(1, whiteout / WHITEOUT_TIME).toFixed(2)}) blur(${(Math.min(1, whiteout / WHITEOUT_TIME) * 1.5).toFixed(1)}px)`;
    const sh = opts.shake ?? { x: 0, y: 0 }; // screen shake: integer art px, world layer only
    ctx.drawImage(b.canvas, 0, 0, b.w, b.h, sh.x * scale, sh.y * scale, b.w * scale, b.h * scale);
    if (ringing) ctx.filter = 'none';
    drawWhiteout(view);
    if (opts.showRoomNames) drawRoomNames(state.floor.rooms, ox, oy, scale);
  }

  /** Forget the per-floor decals (blood, holes, casings), e.g. after a same-floor restart. */
  const resetFloorFx = () => { fxFloor = null; };
  return { render, updateCamera, onEvents, resetFloorFx };
}
