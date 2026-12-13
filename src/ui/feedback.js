// Combat feedback state (spec docs/specs/10-ui-upgrade.md section 3): hit/kill marker, damage-direction arcs, screen
// shake, kill feed, low-HP vignette. Pure: no DOM, no canvas (drawing lives in feedback-draw.js). Fed with the core
// events of each step (`onEvents`) and advanced once per rendered frame (`tick`).
import { TILE_SIZE } from '../core/constants.js';

export const HIT_TTL = 0.15; // s the hit marker stays
export const KILL_TTL = 0.3; // s the kill marker stays
export const ARC_TTL = 1; // s a damage arc takes to fade out
export const ARC_MAX = 6;
export const FEED_TTL = 4; // s a kill-feed line lives
export const FEED_FADE = 1; // s of fade at the end of its life
export const FEED_MAX = 4;
export const LOW_HP = 30; // vignette starts below this
export const VIGNETTE_HZ = 1;
export const SHAKE = Object.freeze({ shot: 1, hit: 2, flash: 4, fragMid: 3, fragBig: 7, gasMid: 5, gasBig: 10 }); // amplitude in art px
export const SHAKE_DECAY = 12; // 1/s (amplitude *= exp(-dt * decay))
export const FLASH_NEAR = 8 * TILE_SIZE; // a flashbang this close to the player shakes the screen
export const FRAG_BIG = 8 * TILE_SIZE; // a frag blast this close shakes hard,
export const FRAG_MID = 14 * TILE_SIZE; // ... this close, moderately
export const GAS_BIG = 10 * TILE_SIZE; // a gas cylinder blast this close shakes very hard,
export const GAS_MID = 16 * TILE_SIZE; // ... this close, hard
export const SHAKE_KEY = 'c8bit.shake';

const PLAYER_ID = 'player';
const ENEMY_NAME = 'KHỦNG BỐ';
const PLAYER_NAME = 'ALPHA-1';
const HOSTAGE_LINE = 'CON TIN BỊ HẠ';

/** localStorage-backed shake flag; default on. `storage` is injectable for tests. */
export function readShakeSetting(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(SHAKE_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeShakeSetting(on, storage = globalThis.localStorage) {
  try {
    storage?.setItem(SHAKE_KEY, on ? '1' : '0');
  } catch { /* storage unavailable: the flag only lives in memory */ }
}

/** opts: { shake: boolean (default: stored setting), seed }. */
export function createFeedback(opts = {}) {
  return {
    marker: null, // { kind: 'hit' | 'kill', ttl }
    arcs: [], // { id, x, y, ttl } (shooter id + last known world position)
    amp: 0, // current shake amplitude (art px)
    shakeOn: opts.shake ?? readShakeSetting(),
    seed: (opts.seed ?? 12345) >>> 0,
    feed: [], // { parts: [{ text, tone }], ttl }
    t: 0, // seconds, drives the vignette pulse
  };
}

/** Clear marker, arcs, shake and feed (new game). The shake setting is kept. */
export function resetFeedback(fb) {
  fb.marker = null;
  fb.arcs = [];
  fb.feed = [];
  fb.amp = 0;
}

/** Public toggle for the settings screen (P13c): persists the flag and kills any running shake when turned off. */
export function setShakeEnabled(fb, on, storage) {
  fb.shakeOn = !!on;
  if (!on) fb.amp = 0;
  writeShakeSetting(!!on, storage);
}

export const isShakeEnabled = (fb) => fb.shakeOn;

// ----- names + kill feed -----

/** Display name for an actor id: the player is ALPHA-1, mates come from the roster, everything else is a terrorist. */
export function nameOf(id, game) {
  if (id === PLAYER_ID) return PLAYER_NAME;
  const r = game?.roster?.find((x) => x.id === id);
  return r ? r.name : ENEMY_NAME;
}

const isSwat = (id, game) => id === PLAYER_ID || !!game?.roster?.some((x) => x.id === id);

/** Kill-feed line for a kill event: ALPHA-1 ✕ KHỦNG BỐ, KHỦNG BỐ ✕ ALPHA-3 or CON TIN BỊ HẠ. */
export function feedLineFor(ev, game) {
  if (ev.hostage) return { parts: [{ text: HOSTAGE_LINE, tone: 'amber' }], ttl: FEED_TTL };
  const tone = (id) => (isSwat(id, game) ? 'team' : 'danger');
  return {
    parts: [
      { text: nameOf(ev.by, game), tone: tone(ev.by) },
      { text: '✕', tone: 'text' },
      { text: nameOf(ev.target, game), tone: tone(ev.target) },
    ],
    ttl: FEED_TTL,
  };
}

export const feedText = (line) => line.parts.map((p) => p.text).join(' ');

/** Visible kill-feed lines, oldest first: [{ parts, text, alpha }]. */
export function killFeedLines(fb) {
  return fb.feed.map((l) => ({ parts: l.parts, text: feedText(l), alpha: Math.min(1, l.ttl / FEED_FADE) }));
}

// ----- events -----

function pushMarker(fb, kind) {
  const ttl = kind === 'kill' ? KILL_TTL : HIT_TTL;
  if (fb.marker && fb.marker.kind === 'kill' && fb.marker.ttl > 0 && kind === 'hit') return; // a kill marker is not downgraded
  fb.marker = { kind, ttl };
}

function pushArc(fb, ev) {
  if (ev.sx === undefined || ev.sy === undefined) return;
  const id = ev.shooter ?? 'unknown';
  const arc = fb.arcs.find((a) => a.id === id);
  if (arc) {
    arc.x = ev.sx;
    arc.y = ev.sy;
    arc.ttl = ARC_TTL;
    return;
  }
  fb.arcs.push({ id, x: ev.sx, y: ev.sy, ttl: ARC_TTL });
  if (fb.arcs.length > ARC_MAX) fb.arcs.shift();
}

function kick(fb, amp) {
  if (fb.shakeOn) fb.amp = Math.max(fb.amp, amp);
}

function pushFeed(fb, line) {
  fb.feed.push(line);
  while (fb.feed.length > FEED_MAX) fb.feed.shift();
}

/** Route one core event. Markers use only the player's own shots; arcs/shake use hits on the player. */
function onEvent(fb, ev, game) {
  switch (ev.type) {
    case 'shot':
      if (ev.shooter === PLAYER_ID) kick(fb, SHAKE.shot);
      break;
    case 'hit':
      if (ev.shooter === PLAYER_ID && !ev.hostage) pushMarker(fb, 'hit');
      else if (ev.target === PLAYER_ID) { pushArc(fb, ev); kick(fb, SHAKE.hit); }
      break;
    case 'kill':
      if (ev.by === PLAYER_ID && !ev.hostage) pushMarker(fb, 'kill');
      pushFeed(fb, feedLineFor(ev, game));
      break;
    case 'flashBang': {
      const p = game?.player;
      if (p && Math.hypot(ev.x - p.x, ev.y - p.y) <= FLASH_NEAR) kick(fb, SHAKE.flash);
      break;
    }
    case 'fragBlast': {
      const p = game?.player;
      if (!p) break;
      const d = Math.hypot(ev.x - p.x, ev.y - p.y);
      if (d <= FRAG_BIG) kick(fb, SHAKE.fragBig);
      else if (d <= FRAG_MID) kick(fb, SHAKE.fragMid);
      break;
    }
    case 'gasBoom': {
      const p = game?.player;
      if (!p) break;
      const d = Math.hypot(ev.x - p.x, ev.y - p.y);
      if (d <= GAS_BIG) kick(fb, SHAKE.gasBig);
      else if (d <= GAS_MID) kick(fb, SHAKE.gasMid);
      break;
    }
    default:
  }
}

export function onEvents(fb, events, game) {
  for (const ev of events) onEvent(fb, ev, game);
}

// ----- per-frame update -----

/** Advance timers by dt seconds. `game` (optional) refreshes arc shooter positions from living actors. */
export function tick(fb, dt, game = null) {
  fb.t += dt;
  if (fb.marker) {
    fb.marker.ttl -= dt;
    if (fb.marker.ttl <= 0) fb.marker = null;
  }
  for (const a of fb.arcs) {
    a.ttl -= dt;
    const who = game?.actors?.find((x) => x.id === a.id && x.alive);
    if (who) { a.x = who.x; a.y = who.y; }
  }
  fb.arcs = fb.arcs.filter((a) => a.ttl > 0);
  for (const l of fb.feed) l.ttl -= dt;
  fb.feed = fb.feed.filter((l) => l.ttl > 0);
  fb.amp = fb.shakeOn ? fb.amp * Math.exp(-dt * SHAKE_DECAY) : 0;
  if (fb.amp < 0.4) fb.amp = 0;
}

// ----- read-side helpers (drawing and tests) -----

/** Marker to draw now: { kind, frac } (frac = remaining life 0..1) or null. */
export function markerOf(fb) {
  if (!fb.marker) return null;
  const total = fb.marker.kind === 'kill' ? KILL_TTL : HIT_TTL;
  return { kind: fb.marker.kind, frac: Math.max(0, Math.min(1, fb.marker.ttl / total)) };
}

/** Screen angle (rad, 0 = right, clockwise because y points down) from the player to a shooter. */
export function arcAngle(player, arc) {
  return Math.atan2(arc.y - player.y, arc.x - player.x);
}

/** Damage arcs to draw: [{ id, angle, alpha }]. */
export function damageArcs(fb, player) {
  if (!player) return [];
  return fb.arcs.map((a) => ({ id: a.id, angle: arcAngle(player, a), alpha: Math.max(0, Math.min(1, a.ttl / ARC_TTL)) }));
}

/** Small deterministic PRNG step (mulberry32); returns [0,1). */
function rand(fb) {
  fb.seed = (fb.seed + 0x6d2b79f5) >>> 0;
  let t = fb.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Integer world-layer offset in art px (the caller multiplies by the pixel scale). Zero when off or settled. */
export function shakeOffset(fb) {
  if (!fb.shakeOn || fb.amp <= 0) return { x: 0, y: 0 };
  return { x: Math.round((rand(fb) * 2 - 1) * fb.amp), y: Math.round((rand(fb) * 2 - 1) * fb.amp) };
}

/** Vignette strength 0..1: 0 at >= LOW_HP (and when dead), growing to 1 as HP approaches 0. */
export function vignetteIntensity(hp) {
  if (!(hp > 0) || hp >= LOW_HP) return 0;
  return Math.min(1, (LOW_HP - hp) / LOW_HP);
}

/** Pulsing vignette alpha (about 1 Hz): intensity scaled by a 0.55..1 wave. */
export function vignetteAlpha(hp, t) {
  const k = vignetteIntensity(hp);
  if (k === 0) return 0;
  return k * (0.775 + 0.225 * Math.sin(t * Math.PI * 2 * VIGNETTE_HZ));
}

/** CSS-px rects the arcs must not cover: touch pause + buttons and the kill feed (from a hud layout). */
export function arcExclusions(layout) {
  const { u, touch, killFeed } = layout;
  const css = (r) => ({ x: r.x * u, y: r.y * u, w: r.w * u, h: r.h * u });
  const list = [css(killFeed)];
  if (touch) list.push(css(touch.pause), css(touch.buttons));
  return list;
}
