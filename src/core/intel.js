// Enemy intel: enemies that shoot at SWAT or are spotted by a mate stay "revealed" for a short time,
// then leave a last-known marker. Pure: no DOM/window access. Spec: docs/specs/07-ui.md (Enemy reveal).
import { TILE_SIZE } from './constants.js';
import { angleDiff } from './ai-perception.js';
import { MATE_NAMES, canMateSee } from './ai-team.js';
import { TUNING } from './tuning.js';
import { isActorVisible } from './state-queries.js';

const CALLOUT_GAP = 2; // s between callout messages

export const createIntel = () => ({ lastKnown: [], calloutCd: 0 });

/** True while an enemy is revealed by intel (shown on the UI even without true sight). */
export const isEnemyRevealed = (state, e) => e.role === 'enemy' && e.alive && (e.revealed ?? 0) > 0;

/** What the UI may draw in full or as a marker: truly visible or revealed. */
export const isEnemyKnown = (state, e) => isActorVisible(state, e) || isEnemyRevealed(state, e);

/** Clock direction (1..12) of world point (x,y) seen from the player; 12 = straight ahead, 3 = right. */
export function clockHour(player, x, y) {
  const rel = angleDiff(Math.atan2(y - player.y, x - player.x), player.angle);
  const h = Math.round(rel / (Math.PI / 6));
  return ((h % 12) + 12) % 12 || 12;
}

function tickTimers(state, intel, dt) {
  intel.calloutCd = Math.max(0, intel.calloutCd - dt);
  for (const m of intel.lastKnown) m.ttl -= dt;
  for (const e of state.actors) {
    if (e.role !== 'enemy') continue;
    if (!e.alive) {
      e.revealed = 0;
      continue;
    }
    if (!(e.revealed > 0)) continue;
    e.revealed -= dt;
    if (e.revealed > 0) continue;
    e.revealed = 0;
    if (!isActorVisible(state, e)) intel.lastKnown.push({ id: e.id, x: e.x, y: e.y, ttl: TUNING.lastKnownTtl });
  }
  const alive = new Set(state.actors.filter((a) => a.role === 'enemy' && a.alive && !(a.revealed > 0)).map((a) => a.id));
  intel.lastKnown = intel.lastKnown.filter((m) => m.ttl > 0 && alive.has(m.id));
}

/** Enemy shots (this step's events, each handled once) aimed at a SWAT actor reveal the shooter. */
function revealShooters(state) {
  for (const ev of state.events) {
    if (ev.type !== 'shot' || ev.intel) continue;
    ev.intel = true;
    const shooter = state.actors.find((a) => a.id === ev.shooter);
    if (!shooter || shooter.role !== 'enemy' || !shooter.alive) continue;
    const ai = shooter.ai;
    if (!ai || ai.state !== 'engage') continue;
    const target = state.actors.find((a) => a.id === ai.targetId);
    if (target && target.alive && target.team === 'swat') shooter.revealed = TUNING.revealOnFire;
  }
}

function callout(state, intel, mate, e) {
  state.events.push({ type: 'callout', mateId: mate.id, enemyId: e.id, x: e.x, y: e.y });
  if (intel.calloutCd > 0) return;
  intel.calloutCd = CALLOUT_GAP;
  const name = mate.name ?? MATE_NAMES[mate.id.endsWith('1') ? 1 : 0];
  state.messages.push({ text: `${name}: ĐỊCH HƯỚNG ${clockHour(state.player, e.x, e.y)} GIỜ`, ttl: 2.5 });
}

/** Every living (not blinded) mate reveals each enemy it can see within its awareness. */
function revealSpotted(state, intel) {
  const range = TUNING.mateAwareTiles * TILE_SIZE;
  for (const mate of state.actors) {
    if (mate.role !== 'mate' || !mate.alive || mate.stunned > 0) continue;
    for (const e of state.actors) {
      if (e.role !== 'enemy' || !e.alive) continue;
      if (!canMateSee(state, mate, e, range)) continue;
      const first = !(e.revealed > 0);
      e.revealed = Math.max(e.revealed ?? 0, TUNING.revealOnSpot);
      if (first) callout(state, intel, mate, e);
    }
  }
}

/** Advance intel by dt. Call after enemies and mates have acted this step. */
export function updateIntel(state, dt) {
  const intel = (state.intel ??= createIntel());
  tickTimers(state, intel, dt);
  revealShooters(state);
  revealSpotted(state, intel);
}
