// Haptic feedback through navigator.vibrate: feature-detected, respects the settings flag, never throws.
export const TAP_MS = 10;
export const DAMAGE_MS = 30;

/** opts: { enabled: () => boolean, nav = globalThis.navigator }. */
export function createHaptics({ enabled = () => true, nav = globalThis.navigator } = {}) {
  const buzz = (ms) => {
    if (!enabled() || typeof nav?.vibrate !== 'function') return false;
    try {
      return nav.vibrate(ms) !== false;
    } catch {
      return false;
    }
  };
  return { tap: () => buzz(TAP_MS), damage: () => buzz(DAMAGE_MS) };
}

/** Did the player take a hit in this batch of core events (hit events carry `target`)? */
export const hitsPlayer = (events, playerId = 'player') => events.some((e) => e.type === 'hit' && e.target === playerId && !e.hostage);
