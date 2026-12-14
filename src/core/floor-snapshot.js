// Floor-entry snapshot: lets the pause menu restart the current floor with the team exactly as it arrived. Pure.
// Capture right after a floor is loaded (new game, nextFloor); restore reloads the same floor and puts the team back.
import { loadFloor } from './spawn.js';
import { livingMates } from './ai-team.js';

/** Capture the team, consumables and stats at entry, after any floor rewards. */
export function captureFloorEntry(state) {
  return {
    floorIndex: state.floorIndex,
    flashbangs: state.flashbangs,
    frags: state.frags,
    teamMode: state.teamMode,
    stats: { ...state.stats },
    roster: state.roster.map((r) => ({ ...r })),
    player: structuredClone(state.player),
    mates: livingMates(state).map((m) => ({ id: m.id, hp: m.hp, weapon: structuredClone(m.weapon) })),
  };
}

/**
 * Reload snap.floorIndex with the team as captured. The clock keeps running (a restart costs the time already spent);
 * kills / shots / rescues of the abandoned attempt are rolled back.
 */
export function restoreFloorEntry(state, snap) {
  const timeSec = state.stats.timeSec;
  state.transition = null;
  state.phase = 'playing';
  state.flashbangs = snap.flashbangs;
  state.frags = snap.frags;
  state.teamMode = snap.teamMode;
  state.stats = { ...snap.stats, timeSec };
  state.roster = snap.roster.map((r) => ({ ...r }));
  Object.assign(state.player, structuredClone(snap.player));
  state.messages.length = 0;
  loadFloor(state, snap.floorIndex);
  for (const m of livingMates(state)) {
    const c = snap.mates.find((x) => x.id === m.id);
    if (!c) continue;
    m.hp = c.hp;
    m.weapon = structuredClone(c.weapon);
  }
}
