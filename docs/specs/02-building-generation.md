# Building generation — office-tower skeleton

Replaces the old BSP-only generator. One **skeleton** (structure) per building, shared by all 5 floors;
each floor gets its own **fit-out** (lobby on floor 1, offices on floors 2–5).

## Real-building reference
Rough benchmarks from secondary sources (not codes/standards — see Sources):
- **Center core** holding exit stairs, elevator bank and restrooms is the common, most efficient office layout; elevator
  lobby ideally at the core midpoint.
- **Two exit stairs** is the most common configuration for small/medium floor plates; elevators are not legal exits.
  Stairs stay in the same position on every floor.
- **Lease span** (core → exterior wall) typically 40–45 ft (≈12–14 m).
- **Column bay** ~30 ft (≈9 m) is the market norm.

Game scale assumption: **1 tile ≈ 1 m** → floor interior 46×34 m (≈1,560 m²). Smaller than a real tower floor
(25–28k ft² ≈ 2,300–2,600 m²), chosen to keep fights compact.

Sources:
- [ULI — Pillars of Design](https://urbanland.uli.org/office/pillars-of-design)
- [Firehouse — Understanding the Core](https://www.firehouse.com/operations-training/article/10513539/understanding-the-core)
- [Core (architecture) — Wikipedia](https://en.wikipedia.org/wiki/Core_(architecture))
- [Designing Buildings — Structural systems for offices](https://www.designingbuildings.co.uk/wiki/Structural%20systems%20for%20offices)

## New tile
`ELEVATOR: 7` — elevator shaft/doors. Blocks move, sight, bullets. Renderer: brushed-metal doors with a center seam.

## Files & API
| File | Responsibility |
|------|----------------|
| `core/building.js` | `createSkeleton(rng)`, `stampSkeleton(grid, skeleton)` |
| `core/floor-utils.js` | shared helpers: `bfsDistance`, `floodFill`, `isPassable`, `countReachable`, `roomCenter`, `tryPlaceBlocking`, `takeTile`, `placeEnemies`, `isConnected` |
| `core/lobby-gen.js` | `generateLobby(rng, skeleton)` — floor index 0 |
| `core/office-gen.js` | `generateOffice(rng, floorIndex, skeleton, arriveStair)` — floor index 1..4 |
| `core/map-gen.js` | dispatcher + `generateBuilding`; re-exports `bfsDistance`, `floodFill`, `isPassable` |

```js
createSkeleton(rng) -> skeleton
generateFloor(rng, floorIndex, { skeleton, arriveStair } = {}) -> floor
  // skeleton omitted -> createSkeleton(rng); arriveStair omitted -> 'A'
generateBuilding(seed, floors = 5) -> { skeleton, floors: [floor, ...] }
  // skeleton = createSkeleton(createRng(seed)); floor i uses createRng(seed + 1 + i * 7919)
  // floor i>0 arriveStair = floors[i-1].exitStair

floor = {
  kind: 'lobby' | 'office',
  layout: 'lobby' | 'open' | 'cellular' | 'mixed',
  grid, start:{x,y}, exit:{x,y},
  arriveStair: 'entrance' | 'A' | 'B', exitStair: 'A' | 'B',
  enemySpawns: [{x,y,roomId,patrol?:{roomId,x,y}}], hostageSpawns: [{x,y,roomId}],
  rooms: [{id,x,y,w,h,name}]
}
```

## Skeleton (`building.js`)
All rects are tile coords, inclusive of their walls.
- **Exterior wall** = map border (1 tile).
- **Core**, centered: `coreW = rng.int(14,18)` (even), `coreH = rng.int(8,10)`, 1-tile walls.
- Inside the core, west → east:
  1. **Stair A** — interior 3 × (coreH−2), door on the core's **west** face.
  2. **Restroom W** — door on the core's **north** face.
  3. **Elevator lobby** — 4-wide open passage running north–south through the core (opens on north and south faces),
     lined on each side by 2 elevator cars (ELEVATOR tiles, 2 deep).
  4. **Restroom E** — door on the core's **south** face.
  5. **Stair B** — interior 3 × (coreH−2), door on the core's **east** face.
  - Fixed stair tiles: `stairA`, `stairB` = center of each stairwell.
- **Columns** — 1×1 WALL at the intersections of column lines:
  - X lines: core west edge, core east edge, plus the midpoint between each core edge and the facade.
  - Y lines: same rule with the core's north/south edges.
  - Skip points inside the core or on the border. Columns sit at the same positions on **every** floor.
- `skeleton = { core:{x,y,w,h}, stairA, stairB, stairADoor, stairBDoor, elevatorLobby:{x,y,w,h}, elevators:[rect], restrooms:[rect], columns:[{x,y}] }`
- `stampSkeleton(grid, skeleton)` writes core + columns into a fresh grid; every fit-out calls it first and never
  overwrites core or column tiles.

## Stairs rule
- Each floor has exactly one STAIRS_DOWN (arrival) and one STAIRS_UP (exit), both in core stairwells (lobby: arrival is the entrance).
- Arrival stair on floor N+1 = exit stair of floor N, **same (x,y)**.
- Exit stair = the other stairwell. The arrival stairwell's upward flight is barricaded: 2–3 COVER tiles inside it,
  so the team must cross the floor.
- Lobby: arrival = entrance vestibule (STAIRS_DOWN marker), exit = `rng.pick(['A','B'])`, the other stairwell barricaded.

## Lobby fit-out (`lobby-gen.js`, floor index 0)
Open hall around the core, no ring-corridor walls.
- **Entrance vestibule** ~8×4 at the south facade center, 2 door openings into the hall; STAIRS_DOWN inside = start.
- **Reception desk**: COVER U-shape, 7 wide, between vestibule and the core's south face, leaving the elevator-lobby mouth clear.
- **Security turnstiles**: COVER tiles with 1-tile gaps across the elevator-lobby mouth on the south side.
- **West zone**: café room with door, scattered single COVER tables.
- **East zone**: security office + mail room (rooms with doors).
- **North zone**: back-of-house storage rooms in a row along the north facade, doors facing the hall.
- Planters (COVER) near the facade; columns act as pillars. No hostages. Enemies: 4.

## Office fit-out (`office-gen.js`, floor index 1..4)
- **Ring corridor** 2 tiles wide around the core, kept clear.
- **Lease zones** between ring and facade: North (full width incl. corners), South (full width), West, East.
  Each zone picks a type with rng:
  - `cellular`: private offices along the facade, depth `rng.int(4,5)`, widths 3–5 split by 1-tile walls, one door each
    (DOOR_CLOSED 50% / open doorway) onto an inner corridor strip that opens to the ring. Corner rooms larger (executive).
  - `open`: open-plan workstations — rows of 2×1 COVER desks with 2-wide aisles; 1–2 enclosed meeting rooms (≥5×4) with doors
    at the zone ends; the open area touches the ring directly.
- `layout` = `'open'` if all zones open, `'cellular'` if all cellular, else `'mixed'`.
- Enemies: `min(4 + floorIndex*2, 14)`, max 3 per room/zone, never in the arrival stairwell; 30% patrol.
- Hostages: `rng.int(0,2)` in rooms far from arrival (BFS).
- Validate connectivity (closed doors passable) start → exit + all spawns; retry up to 20 times (skeleton fixed).

## Tests (`tests/core/map-gen.test.js`, `tests/core/building.test.js`)
For 20 seeds × `generateBuilding(seed)`:
- Exactly one STAIRS_UP and one STAIRS_DOWN per floor, at `exit` / `start`.
- Floor i>0 `start` equals floor i−1 `exit` (same x,y); arriveStair ≠ exitStair.
- Core walls, ELEVATOR tiles and column tiles are identical on all 5 floors.
- Flood fill from start reaches exit and every spawn.
- Enemy count = `min(4 + floor*2, 14)`, max 3 per room, none in the start room.
- Hostages: none on floor 0, ≤ 2 otherwise. All spawns on plain FLOOR.
- Map border all wall; same seed → identical building.
- Closed doors framed by walls on both sides.
- Floor 0 `kind === 'lobby'`; floors 1–4 `kind === 'office'`; across 20 seeds at least 2 different office `layout` values appear.
- Core is centered (±1 tile) and lease depth on each side ≥ 10 tiles.
- P14c: every office floor gets exactly one `Pantry` (`core/pantry.js`, called at the end of `generateOffice`, own rng from the finished grid): a cellular `Office` room is renamed and fitted with a COVER counter run
  (`floor.pantry`) + 1-2 COVER gas cylinders (`floor.gasCylinders`); with no usable room a 4x3 walled room with a door onto the ring is carved from an open-plan N / S zone. Connectivity and spawn tiles are re-checked
  (placement is reverted otherwise). Extinguisher placement runs afterwards and skips walls behind the counter automatically.

---
← Back to [PLAN.md](../PLAN.md)

## Implementation notes
- **Core width** is `16 + 2*restW` with `restW = rng.int(2,3)` -> 20 or 22 (not 14-18): stairs 3+3, passage 4, elevator columns and walls cannot fit in 14-18. Lease depth stays >= 10.
- **Elevators** are 1 tile deep (a column on each side of the passage, split into 2 cars by a WALL seam tile), not 2 deep, for the same width reason. Elevator columns also form the restroom/passage walls.
- Extra modules: `core/stairs.js` (stair helpers/barricade) and `core/lease-zones.js` (cellular/open zone fit-out). `building.js` also exports `createFloorGrid`, `columnSet`; `floor-utils.js` gained `fillRect`, `middleFirst`, `addDoor`, `splitWidths`.
- Stairwells are included in `rooms` (ids 0 and 1) on every floor; lobby entrance vestibule is id 2. Enemies never spawn in them.
- Open-plan rooms use the whole zone rect (meeting rooms overlap it); patrol targets use room centers, which may be a cover tile.
- Lobby north storage reuses the cellular generator; floor generation throws after 20 failed attempts.
