# Game flow & loop

## Floor progression (`game-state.js`)
- Floor cleared when all enemies dead → `floorCleared` event, message "TẦNG X ĐÃ AN TOÀN — tới cầu thang", STAIRS_UP glows on map + minimap.
- Player presses interact (or stands 0.5s) on STAIRS_UP when cleared → next floor: generate new floor, place player + living mates at STAIRS_DOWN, refill reserve ammo +60, flashbangs +1 (max 3), heal +25 (max 100).
- Not cleared + on stairs → message "Còn N mục tiêu".
- Last floor cleared + stairs → `victory`. Player hp ≤ 0 → `gameOver`.
- Unrescued hostages when leaving: count as lost.

## Game loop (`main.js`)
Fixed-step update 1/60s with accumulator (max 5 steps/frame), render each rAF. Pause when tab hidden. Read events from `state.events` after update → particles, audio, HUD messages; then clear events.

## Implementation notes
- Split: `core/floor-flow.js` (cleared announce, stairs, transition, rewards, victory), `core/hostages.js` (rescue/follow/leave), `core/spawn.js` (loadFloor + spawning), `core/state-queries.js` (visibility, enemiesRemaining, isFloorCleared; re-exported from game-state).
- Phases in use: `playing | transition | gameOver | victory` (no `title`/`floorCleared` phase; cleared is a flag `state.floorAnnounced` + `isFloorCleared`, derived from enemy count).
- Transition: 0.6 s total (`FADE_TIME`), floor swap at the 0.3 s black midpoint, `state.transition = {t, swapped}`, `fadeAlpha(state)` drives the UI overlay (canvas black rect in `main.js`). `update` ignores input during it; `stats.timeSec` ticks only while `playing`. The `nextFloor` event fires at the swap (not on the E press).
- Stairs use: E within 1 tile (Chebyshev) of `floor.exit`, or standing on the tile 0.5 s. E near the stairs does not toggle a door. "CÒN N MỤC TIÊU" repeats at most every 1.5 s.
- Rewards apply to every weapon of the player (carbine + pistol) and to each living mate's weapon; hp/weapon objects of living mates are carried over; new mates spawn on free floor tiles around the arrival stair.
- `state.flashbangs` starts at 2 (was 3); the HUD now reads `state.flashbangs` (player-level field removed). Flashbang throwing itself is still P10.
- Hostages: rescue needs a SWAT actor within 20 px and no living enemy visible to the team within 6 tiles of the hostage. `stats.hostagesRescued` increments at rescue time (not at leaving). A rescued hostage later shot by stray fire counts in both `hostagesRescued` and `hostagesLost`. Rescued hostages follow the player with A* at 90 px/s; they are not collision-separated from actors.
- Victory is immediate on stairs use on the top floor (no fade); victory/gameOver screens come in P11.
- `setFloor` (F1-F5) is a full reset of the team on that floor and cancels any pending transition.
- P12: hostages are now soft-separated from every living actor and from each other (they get pushed, never the team). `stats.hostagesRescued` counts a rescued hostage only when the team leaves the floor with it alive (`bankRescued`, also on victory); a rescued hostage that is killed later counts only as lost. The top-floor stairs now run the normal fade transition (`transition.victory`), the phase becomes `victory` at the black midpoint and `fadeAlpha` stays 1 behind the end screen. `scripts/serve.py` (no-store) replaces `python -m http.server` because browsers kept stale ES modules (seen as `inputCtl.reset is not a function` after an update).

---
← Back to [PLAN.md](../PLAN.md)
