# Data model

## Tiles (`constants.js`)
```
TILE = { FLOOR:0, WALL:1, DOOR_CLOSED:2, DOOR_OPEN:3, STAIRS_UP:4, STAIRS_DOWN:5, COVER:6, ELEVATOR:7 }
TILE_SIZE = 32            // px per tile in world units
MAP_W = 48, MAP_H = 36    // tiles per floor
FLOORS = 5
```
- WALL: blocks move, sight, bullets.
- DOOR_CLOSED: blocks move, sight, bullets. DOOR_OPEN: blocks nothing.
- COVER (desks/crates): blocks movement and bullets, does NOT block sight.
- ELEVATOR: elevator shaft/doors in the core; blocks move, sight, bullets.
- STAIRS_UP: exit; usable only when floor cleared. STAIRS_DOWN: start position marker (walkable).

## Grid (`grid.js`)
```js
class Grid { constructor(w,h,fill); get(x,y); set(x,y,v); inBounds(x,y);
  isWalkable(x,y); blocksSight(x,y); blocksBullet(x,y); clone(); }
worldToTile(px) => Math.floor(px / TILE_SIZE); tileCenter(t) => t*TILE_SIZE + TILE_SIZE/2
```
Out of bounds = wall.

## Actor (`entities.js`)
```js
{ id, team:'swat'|'terror', role:'player'|'mate'|'enemy',
  x, y,            // world px
  angle,           // facing radians
  radius: 10, hp: 100, maxHp: 100, alive: true,
  speed,           // px/s
  weapon: { type, mag, reserve, cooldown, reloadTimer },
  ai: {...}        // state for AI actors
  stunned: 0 }     // seconds remaining (flashbang)
```
Hostage: `{ id, x, y, rescued:false, alive:true, radius:9 }` — rescued when the player or a mate touches it (distance < 20px) while no visible enemy is within 6 tiles. Shooting a hostage = -score and a message.

## GameState (`game-state.js`)
```js
{ seed, floorIndex /*0-based*/, floorsTotal, grid, explored:Uint8Array, visible:Uint8Array,
  actors:[], hostages:[], tracers:[], events:[], flashbangs: 3,
  phase:'title'|'playing'|'floorCleared'|'gameOver'|'victory',
  floorClearedTimer, stats:{ kills, shots, hits, hostagesRescued, hostagesLost, timeSec },
  messages:[{text, ttl}] }
```
API:
```js
createGame(seed) -> state (phase 'playing', floor 0 generated)
update(state, dt, input) -> void   // mutates; pushes events: {type:'shot'|'hit'|'kill'|'reload'|'door'|'flash'|'floorCleared'|'nextFloor'|'playerDead'|'victory', x,y,...}
enemiesRemaining(state) -> number
isFloorCleared(state) -> bool
```
`input` shape (produced by both keyboard/mouse and touch):
```js
{ moveX:-1..1, moveY:-1..1, aimX, aimY /*world px*/, fire:bool, reload:bool(edge),
  interact:bool(edge), flash:bool(edge), swap:bool(edge), walk:bool, teamCmd:bool(edge) }
```

## RNG (`rng.js`)
mulberry32: `createRng(seed) -> { next():[0,1), int(min,max inclusive), pick(arr), chance(p) }`.

---
← Back to [PLAN.md](../PLAN.md)
