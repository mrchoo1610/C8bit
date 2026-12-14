// Canvas HUD (Tactical HUD, spec docs/specs/10-ui-upgrade.md): one overlay canvas drawn in HUD pixels
// (1 HUD px = `u` CSS px, integer) so text and plates stay crisp. Redrawn when a shown value changes or at 15 Hz
// (animations: blinking, pulses, HP "lost" segment). Layout comes from hud-layout.js; drawing from hud-draw.js.
import { enemiesRemaining, isFloorCleared } from '../core/game-state.js';
import { isReloading, statsOf } from '../core/weapons.js';
import { MAX_FLASHBANGS } from '../core/floor-flow.js';
import { TUNING } from '../core/tuning.js';
import {
  floorKindLabel, floorStates, hpColor, hpSegments, magGrid, mateSlot, messageAlpha, messageTone, objectiveParts,
} from './hud-format.js';
import {
  drawFloors, drawMessages, drawMinimapPlate, drawObjective, drawPlayer, drawTeam,
} from './hud-draw.js';
import { drawKillFeed } from './feedback-draw.js';
import { variantOf } from './pixel/palette.js';
import { getHeadIcon } from './pixel/sprites.js';

const REDRAW_MS = 66; // 15 Hz
const LOST_RATE = 14; // 1/s: the "lost" HP segment drains in about 200 ms

/** canvas: overlay canvas; minimap: { draw(state, t), canvas }. */
export function createHud(canvas, minimap) {
  const g = canvas.getContext('2d');
  const portrait = getHeadIcon('swat', 0); // fallback card icon: 14x12 head crop of the SWAT portrait (cached)
  let layout = null;
  let lastDraw = -1e9;
  let lastSig = '';
  const trail = { value: 100 }; // displayed "lost" HP trailing the real HP

  function resize(next) {
    layout = next;
    canvas.width = Math.ceil(window.innerWidth / next.u);
    canvas.height = Math.ceil(window.innerHeight / next.u);
    canvas.style.width = `${canvas.width * next.u}px`;
    canvas.style.height = `${canvas.height * next.u}px`;
    g.imageSmoothingEnabled = false;
    lastSig = '';
    lastDraw = -1e9;
  }

  /** The lost segment holds the previous HP and drains toward the real HP (about 200 ms). */
  function trailHp(hp, dt) {
    if (hp >= trail.value) trail.value = hp;
    else trail.value = hp + (trail.value - hp) * Math.exp(-dt * LOST_RATE);
    if (trail.value - hp < 0.5) trail.value = hp;
  }

  function playerData(state, now) {
    const p = state.player;
    const w = p.weapon;
    const stats = statsOf(w);
    const reloading = isReloading(w);
    return {
      hp: p.hp,
      hpSegs: hpSegments(p.hp, p.maxHp),
      lostSegs: hpSegments(trail.value, p.maxHp),
      hpColor: hpColor(p.hp, p.maxHp),
      weapon: stats.name.toUpperCase(),
      mag: w.mag,
      magSize: stats.mag,
      grid: magGrid(stats.mag),
      reserve: w.reserve,
      reloading,
      blink: Math.floor(now * 4) % 2 === 0,
      flashbangs: state.flashbangs ?? 0,
      flashMax: MAX_FLASHBANGS,
      frags: state.frags ?? 0,
      fragMax: TUNING.fragMax,
    };
  }

  function mateData(state) {
    return (state.roster ?? []).map((r) => {
      const info = mateSlot(r, state.actors.find((a) => a.id === r.id), state.teamMode);
      return { name: info.name, dead: info.dead, frac: info.frac, color: info.color, mode: state.teamMode, icon: getHeadIcon('swat', variantOf(r.id)) };
    });
  }

  function objectiveData(state) {
    const rescued = (state.hostages ?? []).filter((h) => h.rescued).length;
    return {
      floor: `F${state.floorIndex + 1}`,
      kind: state.floor.file ? (state.collected ? 'ĐÃ LẤY' : 'TÌM HỒ SƠ') : floorKindLabel(state.floor.kind),
      kills: state.stats.kills,
      mates: state.roster.filter(mate => !mate.dead).length,
      parts: objectiveParts(enemiesRemaining(state), isFloorCleared(state), rescued, state.floor.hostageSpawns?.length ?? 0),
    };
  }

  function messageData(state) {
    return state.messages.slice(-3).reverse().map((m) => ({ text: m.text, alpha: Math.round(messageAlpha(m.ttl) * 10) / 10, tone: messageTone(m.text) }));
  }

  /** Cheap signature of the displayed values; a change forces a redraw before the 15 Hz tick. */
  function signature(state, feed) {
    const p = state.player;
    const m = state.stats.kills + ':' + (state.roster ?? []).map((r) => {
      const a = state.actors.find((x) => x.id === r.id);
      return `${r.dead ? 1 : 0}${a ? Math.ceil(a.hp) : ''}`;
    }).join(',');
    const msg = state.messages.slice(-3).map((x) => `${x.text}${messageAlpha(x.ttl) < 1 ? '~' : ''}`).join('|');
    return `${Math.ceil(p.hp)}|${p.weapon.type}${p.weapon.mag}/${p.weapon.reserve}${isReloading(p.weapon)}|${state.flashbangs}|${state.frags}|${state.floorIndex}|${m}|${state.teamMode}|${msg}|${feed.map((l) => `${l.text}${Math.round(l.alpha * 4)}`).join(',')}`;
  }

  function draw(state, now, feed) {
    const L = layout;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const cleared = isFloorCleared(state);
    minimap.draw(state, now);
    drawObjective(g, L.objective, objectiveData(state));
    drawMessages(g, L.messages, messageData(state));
    drawPlayer(g, L.player, playerData(state, now));
    drawMinimapPlate(g, L.minimap, L.map, minimap.canvas);
    drawFloors(g, L.floors, floorStates(state.floorIndex, state.floorsTotal), L.floorsHorizontal, cleared && Math.floor(now * 3) % 2 === 0);
    drawTeam(g, L.team, mateData(state), portrait);
    drawKillFeed(g, L.killFeed, feed);
  }

  /** dt = real seconds since the last call, now = seconds (performance.now / 1000). */
  function update(state, dt, now, feed = []) { // feed = killFeedLines() (optional)
    if (!state?.floor || !layout) return;
    trailHp(state.player.hp, dt);
    const sig = signature(state, feed);
    const ms = now * 1000;
    if (sig === lastSig && ms - lastDraw < REDRAW_MS && trail.value === state.player.hp) return;
    lastSig = sig;
    lastDraw = ms;
    draw(state, now, feed);
  }

  return { update, resize };
}
