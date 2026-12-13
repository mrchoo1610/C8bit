# Testing

## Tests (`npm test` → `node --test "tests/**/*.test.js"`)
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
