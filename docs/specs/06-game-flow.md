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
- Hostages start following when a team member is within 20 px and no visible enemy is within six tiles of the hostage. They follow the player with A* at 90 px/s and use soft separation.
- Every exit calls `leaveHostages` once. Living followers count as saved, living non-followers count as lost and emit `hostageLost`, and deaths already counted are skipped. On the last floor this occurs before the victory event at the black midpoint of the fade. The screen stays black behind the results.
- Restart restores the entry snapshot, including both consumable counts after rewards. Elapsed time and the run-wide debug flag survive restart.
- Open `/?debug=1` to enable the debug overlay. While it is visible during normal play, F1–F5 call `setFloor` and N starts a new game. A jump marks the run unranked and restarts per-floor timing at the destination.

---
← Back to [PLAN.md](../PLAN.md)
