# Testing

## P18 difficulty comparison

Run `npm run balance -- 30 1000 easy` and repeat with `normal` and `hard`. The same 30 seeds produced the following counts of successful floor completions in v0.3.1. No runs timed out. Treat these as comparisons for this bot only.

| Mode | F1 | F2 | F3 | F4 | F5 |
|---|---:|---:|---:|---:|---:|
| Easy | 30 | 25 | 19 | 9 | 2 |
| Normal | 30 | 21 | 7 | 0 | 0 |
| Hard | 30 | 16 | 3 | 0 | 0 |

## P15 regression checks

Run from the project root with Node.js 24 or newer. No npm packages are required.

| Command or page | What it checks |
|---|---|
| `npm test` | Node test discovery, including floor snapshots, end-to-end scoring on seed 1, debug eligibility and HUD widths from 320 to 390 px. |
| `npm run simulate -- 500 1` | 500 consecutive seeds starting at 1. Verifies reachable exits and spawns, actual floor transitions, rescue totals and the rescue star. The first failure exits with an error. Reproduce seed 42 with `npm run simulate -- 1 42`. |
| `npm run balance -- 120 1000` | 120 input-driven runs with seeds 1000 + 37i. Reports outcomes, timeouts and per-floor completion rates. Defaults to five runs. Reproduce seed 1037 with `npm run balance -- 1 1037`. |
| [Browser checks](http://localhost:8137/tests/browser/) | Start `npm run serve` first. Two frames exercise the normal and debug entry points, pause, restart, resume and return to title. A passing page shows “Đạt tất cả kiểm tra”. |

The simulation supplies cleared floors and rescues everyone except on the final floor. On seed 1 the expected result is four saved and two lost. The integration tests also verify all six saved. Across seeds 1–500, P15 checked 2,500 floors with 1,492 saved and 479 left behind.

The balance bot runs normal game updates at 60 Hz and has access to the full map. It stops after 120 seconds on a floor and reports that seed separately. Completion percentages use entries to that floor as the denominator. An unvisited floor reports `null`. Compare runs with the same controller and seeds. The P12–P14c scratch bot is unavailable, so its historical numbers use a different baseline.

The GitHub Actions workflow in `.github/workflows/test.yml` runs the Node suite, scenario simulation, two bot runs and the browser checks on pushes and pull requests. Bot results are diagnostics. The workflow does not require a specific win rate.

## Core suite (`npm test` → `node --test`)
- rng: same seed → same sequence; int range bounds.
- building + map-gen: see [02 — Building generation, section Tests](02-building-generation.md).
- grid: out of bounds = wall, tile properties (incl. ELEVATOR), clone independence, coordinate helpers.
- pathfinding: finds path in open grid; returns null when target walled off; no diagonal corner cutting.
- los: blocked by wall, by closed door; not blocked by open door; cover blocks bullets but not sight.
- visibility: viewer tile visible; tile behind wall not visible; cone extends further than radius in facing direction only.
- weapons: fire decrements mag; cannot fire during reload/cooldown; reload math with low reserve.
- combat: hitscan damages first actor on ray; wall stops bullet; same-team no damage; kill sets alive=false and pushes kill event.
- game-state: createGame → phase playing, floor 0; killing all enemies → isFloorCleared true; stairs interaction when cleared → floorIndex 1; when not cleared → stays; after last floor → victory; player hp 0 → gameOver.

---
← Back to [PLAN.md](../PLAN.md)
