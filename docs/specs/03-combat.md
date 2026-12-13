# Combat, weapons & movement

## Line of sight (`los.js`)
`hasLineOfSight(grid, x0,y0,x1,y1, blocks = 'sight'|'bullet') -> bool` using DDA tile traversal in world px.
`raycast(grid, x0,y0, angle, maxDist, blocks) -> { x, y, dist, tileX, tileY }` — first blocking tile hit.

## Weapons (`weapons.js`)
```
WEAPONS = {
  carbine: { damage:34, rpm:600, mag:30, reserve:120, reload:2.2, spread:0.035, moveSpread:0.08, range:900, auto:true },
  pistol:  { damage:25, rpm:300, mag:15, reserve:45,  reload:1.5, spread:0.05,  moveSpread:0.09, range:700, auto:false },
  ak:      { damage:30, rpm:550, mag:30, reserve:90,  reload:2.5, spread:0.06,  moveSpread:0.12, range:850, auto:true } // terrorists
}
```
`createWeapon(type)`, `canFire(w)`, `tickWeapon(w, dt)`, `startReload(w)`, `consumeShot(w)` (returns bool). Reload moves `min(mag-current, reserve)` rounds. Empty mag + fire → auto reload. Player carries carbine + pistol (swap key). Spread = base + moveSpread * (speed/maxSpeed); walk mode halves spread.

## Combat (`combat.js`)
- `fireHitscan(state, shooter, angle)`: ray from shooter to range; find nearest actor/hostage (circle-ray intersection, ignore shooter, friendly fire ON for hostages, OFF for same team) before the first bullet-blocking tile. Apply damage, push tracer `{x0,y0,x1,y1,ttl:0.06}` and events. Gunshot makes noise radius 18 tiles (alerts enemies via `alertAt(x,y)`).
- `throwFlashbang(state, actor, targetX,targetY)`: lands at target clamped to 6 tiles along LOS (stop at wall). After 1.0s fuse, every enemy within 7 tiles with LOS to the blast gets `stunned = 3.5s`; player/mates in LOS facing within 60° get stunned 1.0s (screen white flash event).

## Movement & collision
Circle vs grid: move x then y separately, resolve against blocking tiles (walls, closed doors, cover). Actors push apart if overlapping (soft separation). Player speed 160 px/s, walk 85 px/s; enemies 120; mates 150.

## Frag grenades (P14)
User request (2026-12-11): add an explosive (damaging) grenade for **both sides**, with an explosion effect.

**Rules (core, `src/core/frag.js`; reuse the flashbang projectile code where possible):**
- Player: key **H** throws a frag (touch: a new button NỔ). Start with 1; +1 per cleared floor; max 2
  (`state.frags`). Mates do not throw.
- Throw like the flashbang: max 6 tiles, stops at the first bullet-blocking tile, **fuse 1.5 s**. The can is visible
  (dark green, blinking red near the end). A warning event `fragLanded` is emitted when it lands.
- **Damage:** every actor and hostage within **3.5 tiles** with a clear bullet line to the blast (walls, closed doors and
  COVER block it) takes `120 × (1 − d / 3.5)^0.8`, so ≥ 100 within ~0.5 tile and 0 at the edge. Friendly fire on.
  Kill and hit events use the same payloads as gunshots (`shooter` = thrower), so the kill feed and stats work.
- Noise: 22 tiles (alerts like a gunshot). Doors within 1.5 tiles are blown open (DOOR_CLOSED → DOOR_OPEN).
- **Enemy AI:** an enemy in `engage` may throw a frag when all of: it has a frag (each terrorist carries 1 with a
  chance of 35%, floors 3–5 only, seeded); the player has been in cover / out of its line of fire for ≥ 2.5 s while
  the enemy knows the position; distance 3–7 tiles; no other enemy within 2.5 tiles of the target; a global cooldown of
  12 s between enemy frags on the floor. It throws at the last known position.
- **Evade:** SWAT mates and the player are warned: when a frag lands within 4 tiles of a mate, that mate runs away
  from it (a short flee to a reachable tile ≥ 4.5 tiles away, or behind cover). Hostages do not flee.
- Player warning UI: a red ⚠ marker with a shrinking ring over the live grenade and an edge arrow if off-screen, plus a
  short beep-beep sound in the last 0.5 s.
- All numbers in `src/core/tuning.js`. Deterministic via `state.rng`.

**Explosion effect (UI, `src/ui/frag-blast.js`, same pixel style as the flashbang blast):**
- 0–0.08 s: yellow-white flash core; then an orange fireball growing to ~18 px with a red-brown rim, breaking into
  3–5 flame blobs, 0.45 s total.
- A dust shockwave ring (brown-grey, not white) expanding to ~56 px, low on the floor.
- Particles: 24 orange/yellow sparks, 8 dark metal fragments (fast, gravity), 10 floor-hugging dust puffs, and a
  thick black-grey smoke column (14 puffs, sizes 4–7 px) rising and lingering ~3–4 s.
- Fog lighting: a warm orange glow (radius ~40 px) for 0.4 s that brightens only seen tiles (like the muzzle light).
- Larger scorch mark than the flashbang (radius ~8 px) with scattered debris specks; it stays for the floor.
- Screen shake: large if within 8 tiles, medium within 14 (feedback setting respected). Audio: low boom + debris.
- Bullet holes / wall marks: 3–5 shrapnel holes on walls within 3 tiles that face the blast.

**Balance:** re-run the headless bot sim (P12 scratch approach) with enemy frags on: overall floor survival must stay
within ~5 points of the P12 result (84%), and full-run victory ≥ 25%. Tune the throw chance / cooldown if needed.

**Tests:** throw count/limits and floor refill; damage falloff and the wall/COVER block; friendly fire; door blow-open;
kill credit; enemy throw conditions (each gate) and cooldown; mate flee; determinism; UI blast timeline and scorch.

## Fire extinguishers + powder cloud (P14b)
User requests (2026-12-11): offices have wall-mounted fire extinguishers; shooting one makes it burst, and the
powder cloud **blocks line of sight** (a tactical smoke screen). Starts after P14 (it touches the same core files).

**Placement (core, `src/core/extinguishers.js`, moved from the UI draft `src/ui/extinguisher.js`):** generated with the
floor (deterministic from the floor seed): 5 per office floor, 2 in the lobby, on wall tiles whose south neighbour is
walkable, not beside a door, not on a wall feature tile (the UI decor keeps its windows/whiteboards off these tiles),
≥ 6 tiles apart. Stored as `floor.extinguishers = [{ tx, ty, broken: false }]`.

**Burst (core):** a bullet that ends on an intact extinguisher tile, fired from the room side (shooter south of the
wall face), bursts it: `broken = true`, event `extinguisher { tx, ty }`, noise 8 tiles, and a powder cloud
`state.clouds.push({ x, y, age: 0 })` centred on the floor tile in front of it. Grenade blasts (P14 frag) within
2 tiles also burst it. No damage.

**Cloud rule:**
- Timeline: grows from radius 1 to **3 tiles** over 1.2 s, holds for 8 s, thins over 4 s (radius shrinks 3 → 0).
- Cloud tiles = walkable tiles within the current radius that are connected to the centre without crossing walls
  or closed doors (flood fill, so it does not leak through walls). Recomputed when the radius changes (integer steps).
- **Sight:** a cloud tile blocks sight for everyone (player visibility/fog, mates' and enemies' perception, intel
  spotting) when the sight line passes **through** it. The tile the viewer stands on does not block, so a viewer
  inside the cloud still sees adjacent tiles only (radius 1). Bullets are **not** blocked.
- Intel still works: an enemy firing from inside the cloud is revealed by the fire reveal (P12b).
- Expose `isCloudTile(state, tx, ty)`; los.js `'sight'` mode and visibility.js consult it (cheap bitmask per floor,
  rebuilt only on radius change). Clouds clear on floor change.

**UI:** the extinguisher sprites, pop, jet and powder particles from the draft modules; plus a soft white haze drawn
over cloud tiles (dithered, slowly churning, denser in the middle, fading with the cloud), visible also over fogged
explored tiles; the minimap shades cloud tiles light grey. Audio: pop + hiss for the jet time.

**Balance:** bot sim with extinguishers on; floor survival must stay within ~3 points of the P14 result.

**Tests:** placement rules; burst from the room side only; once only; frag bursts it; cloud radius timeline; flood fill
does not cross walls/closed doors; sight blocked through cloud for player visibility, `hasLineOfSight` and AI
perception; viewer inside sees adjacent tiles only; bullets pass; clouds reset on floor change; determinism.

## Kitchen gas cylinders (P14c)
User request (2026-12-11): a gas cylinder in the kitchen explodes when shot. Starts after P14 (reuses the frag
explosion damage) and P14b (reuses the "shootable wall/cover object" hit path).

**Pantry room (generator, core):** office floors (2–5) currently have no kitchen. Each office floor gets exactly one
**Pantry** (staff kitchen): one cellular lease room (not executive, not meeting) is renamed `Pantry`; if a floor has
no cellular room, a 3×3+ corner of an open-plan zone next to the core is walled off with a door. Fit-out: a kitchen
counter run (COVER) along one wall, and **1–2 gas cylinders** as COVER tiles at the end of the counter
(`floor.gasCylinders = [{ tx, ty, state: 'intact' }]`). Connectivity / reachability tests must still pass.

**Rules (core, `src/core/gas.js`):**
- A bullet ending on an intact cylinder tile starts a **leak**: `state = 'leaking'`, a 1.0 s fuse, event `gasLeak`,
  noise 10 tiles (hiss). A frag blast within 2.5 tiles or a fire within 1 tile skips the leak and detonates at once.
- **Detonation:** event `gasBoom { x, y }`; damage like a frag but bigger: radius **4 tiles**,
  `150 × (1 − d/4)^0.8`, blocked by walls/closed doors/COVER (the cylinder's own tile excluded); friendly fire on;
  kill credit goes to whoever shot the cylinder (or the frag thrower). Noise 26 tiles. Doors within 2 tiles blown open.
  The cylinder tile becomes FLOOR (destroyed); adjacent counter tiles stay. **Chain reaction:** other cylinders within
  3 tiles detonate after 0.15 s; extinguishers within 2.5 tiles burst (P14b powder cloud).
- **Fire patch:** 3–5 walkable tiles around the blast burn for 6 s: 8 HP/s to anyone standing in them (friendly
  fire), they block nothing. AI pathing treats burning tiles as high cost; mates and enemies step out of them.
- **AI:** enemies do not shoot cylinders deliberately; mates avoid shooting them (friendly-fire cone check treats a
  cylinder within 4 tiles of a SWAT member as blocked). Enemies within 4 tiles of a leaking cylinder flee like from
  a frag (reuse the P14 evade).
- All numbers in `src/core/tuning.js`. Deterministic.

**UI (`src/ui/gas-blast.js` + sprites, same pixel style):**
- Sprite: a squat red/orange-and-white LPG cylinder with a valve and a dented base (16×16 cover sprite, P13f style);
  kitchen counter with sink, microwave, kettle (P13f prop rules; counter reads as cover).
- Leak: a hissing white jet from the valve that turns into a **blue-orange jet flame** after 0.3 s, the cylinder shakes
  1 px, a red ⚠ warning marker like the frag.
- Explosion (bigger and more orange than the frag): white flash, a large fireball (~26 px) rolling upward in 5–7
  flame blobs, a mushroom-ish black smoke column (20 puffs, lingers 4–5 s), a brown-grey dust ring to ~72 px,
  30 sparks, 6 metal cylinder fragments + 4 counter chunks, burning debris, strong warm fog light (0.5 s),
  heavy screen shake, big scorch (~10 px) with soot streaks, 4–6 shrapnel holes on nearby walls.
- Fire patch: animated pixel flames (3 frames) on the burning tiles with ember particles and warm flicker light,
  dying down over the last 1.5 s.
- Audio: hiss, then a deep boom + metal clatter; crackling while the fire burns.

**Balance:** bot sim with pantries on; floor survival within ~3 points of the P14b result.

**Tests:** one pantry per office floor and floors stay connected; cylinder placement; leak → boom timing; frag skips
the leak; damage falloff + cover block + kill credit; chain reaction timing; tile becomes FLOOR; fire patch damage and
expiry; AI avoids fire / flees a leak; mates do not shoot near cylinders; determinism; UI blast timeline.

### P14 implementation notes (frag grenades)
- Files: `core/grenade.js` (generic projectile: `launchGrenade`, `grenadeLanding`, `updateGrenades`, a per-kind hook registry
  `registerGrenadeKind(kind, { detonate, land?, tick? })`), `core/flashbang.js` (now a thin kind registered as `'flash'`; still
  re-exports `updateGrenades`/`flashLanding`), `core/frag.js` (`throwFrag`, `fragDamage`, `addFrag`, `tickFrags`, blast), `core/ai-frag.js`
  (enemy decision), `ai-team.js` (`startFlee`, `findFleeTile`), `ui/frag-blast.js`, renderer wiring, HUD pips, touch NỔ, audio, feedback shake.
- State: `state.frags` (start `TUNING.fragStart` = 1, +1 per cleared floor via `applyRewards`, cap `TUNING.fragMax` = 2), `state.fragCooldown`
  (reset per floor). Input flag `frag` (key H, touch NỔ). All numbers are `TUNING.frag*`.
- Events: `fragThrown` {x,y,tx,ty,by,team}, `fragLanded` {x,y,by,team} (when the flight ends; mates react), `fragBeep` {n} (0.5 s and 0.25 s
  before the bang), `fragBlast` {x,y,by,team}. Damage reuses `combat.applyDamage` (now exported) with a proxy shooter
  `{id: thrower, team, role: 'frag', x,y: blast}`: `hit`/`kill` events carry `frag: true`, `shooter` = thrower id, `sx/sy` = blast (damage arcs
  point at the blast); `stats.hits` is not incremented (accuracy is bullets only). `stats.kills` no longer counts kills of same-team
  actors (friendly-fire kills by a SWAT frag). Hostages take damage too (`hostagesLost` + message as with bullets).
- Damage is blocked when a bullet-blocking tile (wall, closed door, cover, elevator) lies on the line blast -> target centre. Damage is
  rounded (min 1). Closed doors within 1.5 tiles become DOOR_OPEN (`door` event with `blown: true`); 3-5 shrapnel `impact` events
  (`frag: true`, from `state.rng`) on walls within 3 tiles become bullet holes in the renderer (audio ignores them). Noise: 22 tiles,
  team of the thrower.
- **Deviation:** the grenade stops at *sight*-blocking tiles (walls, closed doors) and flies **over COVER** (it never lands inside a cover
  tile - it backs out to a walkable tile). With "stops at bullet-blocking tiles" an enemy lobbing at a player camping behind a desk would land
  on its own side and never hurt anyone. Cover still shields from the blast itself.
- Enemy AI (`ai-frag.js`): `carriesFrag` (hash of `state.seed` + enemy id < `fragCarryChance`, floors with index >= `fragMinFloor` (floors 3-5); does
  not consume any rng stream, so spawns are unchanged). `ai.coverTime` grows while the target is seen but a wall / cover blocks the bullet line
  (`updateCoverTime`), unchanged while sight is lost (the 0.6 s grace), reset when the line is open. `fragGate(state, e, ai)` returns the first failing
  gate: `noFrag`, `cooldown` (12 s, `state.fragCooldown`), `noTarget`, `coverTime` (2.5 s), `distance` (3-7 tiles to `lastKnown`), `allies` (no other living enemy
  within 2.5 tiles of the target), `selfSafe` (the landing point is >= the blast radius from the thrower; so effectively the minimum throw is 3.5
  tiles, not 3). `tryThrowFrag` is called in `tickEngage` (seen-but-blocked and lost-sight grace). A frag carrier does not advance on a camper
  (`holdForFrag`) until `coverTime` >= fragCoverTime + 1 s, otherwise non-holders would walk around the cover before 2.5 s ever elapsed.
- Mates (`ai-team.js`): `fragLanded` within `fragFleeTiles` (4) of a living, un-stunned mate -> `startFlee`: BFS (4-dir, 12 steps) to the cheapest walkable tile
  >= 4.5 tiles from the blast, with a 3-step bonus for tiles hidden from the blast; the mate runs there at 1.15x speed, ignoring combat and formation,
  until the blast is over (fuse left + 0.5 s). Hostages do not flee.
- UI: `ui/frag-blast.js` (pure): `fragShape(t, seed)`, `fragParticles(seed)`, `forEachFragScorch`, `warnShape`, `forEachWarnPixel`. Renderer: green frag can
  (blinks red, faster in the last 0.5 s), red ring + blinking triangle over every live frag within 14 tiles (or visible), edge arrow (`edgeIndicator` with the
  HUD safe rect / touch reserve) when off-screen; fireball / flame blobs / core / dust ring (flattened to the 3/4 floor) drawn after the particles; warm
  orange glow over seen tiles for 0.4 s (`fragLightSprite`, same tile selection as the muzzle light); frag scorch (max 12 per floor, radius ~8 + debris
  specks). Particles got an optional per-particle peak alpha (smoke 1.0 instead of 0.6). `feedback.js`: `fragBlast` shake 7 art px within 8 tiles, 3 within 14.
  Audio: `fragThrown`, `fragBeep` (square beep, audible through walls), `fragBlast` (roar + low boom + debris). HUD: red frag pips left of the flash pips.
  Help screen: H / NỔ rows + a tip.
- Tests: `tests/core/frag.test.js`, `tests/core/ai-frag.test.js`, `tests/ui/frag-blast.test.js`.
- Balance (headless bot, see 04-ai.md "P14 balance"): 120 seeds, floor survival 85.2% (P12 behaviour) -> 83.0%, victory 36.7% -> 29.2%.


### P14b implementation notes (extinguishers + powder cloud)
- Files: `core/extinguishers.js` (placement, burst, cloud timeline / flood fill / mask, `isCloudTile`, `processImpacts`, `blastBurst`),
  `los.js` (`cloudInTheWay`; `hasLineOfSight(..., blocks, clouds = blocks === 'sight')` - audio and flashbang pass `false`),
  `visibility.js` (shadowcasting treats a cloud tile as sight-blocking: the tile itself is lit, nothing behind it), `grid.js`
  (`grid.cloudMask`), `combat.js` (`impact` events now carry `tx, ty, by, sx, sy`), `frag.js` (`blastBurst` on detonation), `spawn.js`
  (`resetExtinguishers` on every floor load / restart), `map-gen.js` (`floor.extinguishers` after generation; seed drawn from the floor rng),
  `ui/extinguisher.js` (visual recipe + jet only), `ui/cloud-haze.js`, `ui/wood-hit.js`, `ui/pixel/props/extinguisher-sprite.js`.
- State: `floor.extinguishers = [{ tx, ty, broken }]`, `state.clouds = [{ x, y, age, r, tiles }]` (x,y = tile centre in front of the wall;
  `r` = integer radius step; `tiles` = flood-filled tile indices), `state.grid.cloudMask` (Uint8Array or null, rebuilt only when a radius
  step changes or a cloud expires). Tuning: `TUNING.ext*` / `TUNING.cloud*` (counts 5 / 2, gap 6, noise 8, frag reach 2, radius 1 -> 3 over 1.2 s, hold 8 s, thin 4 s).
- Burst: handled at the end of the step from this step's `impact` events (each once, flag `ev.ext`): the impact point must be on the south face
  (`y >= (ty + 1) * 32 - 2`) and the shooter south of the wall (any shooter, enemies too). Event `extinguisher { tx, ty, x, y, by }`, noise 8 tiles
  with the shooter's team. Frag blasts burst every intact extinguisher within 2 tiles (`blastBurst`).
- Cloud tiles: walkable tiles (floor, open doors, stairs; not cover) within `round(radius) + 0.45` of the centre, flood-filled (4-neighbour) without
  crossing walls / closed doors. Sight rule: a cloud tile strictly between viewer and target blocks (the viewer's tile and the target's tile never do),
  so a target in the first cloud tile is seen and one behind it is not; consistent with the fog (first cloud tile lit, nothing behind). Bullets,
  grenade flight, audio muffling and flash checks ignore the cloud. Intel / mate perception / enemy perception all go through `hasLineOfSight('sight')`.
- UI: canister drawn as a dynamic overlay on the south face (`drawRowTiles`, 4 px in, floor cache untouched), residue pixels under it once broken,
  pop flash (2 frames), 18 powder puffs + 5 red fragments, 1.2 s whipping jet; haze = cached 16x16 dither tiles (6 densities x 4 churn phases), drawn
  after the fog (alpha 0.9 lit / 0.55 explored-fogged), never fully opaque; minimap shades cloud tiles light grey; audio `extinguisher` (pop + 1.2 s hiss).
  Decor skips wall features on extinguisher tiles but still draws the rng so other features do not shift.
- Wood hits: the renderer tags the shooter's newest wall-bound trail with the `impact` tile; on arrival a wooden prop (barricade / desk / table /
  reception) plays `woodBurst` + pale 2-frame flash instead of `wallHit`; walls and other props keep the stone sparks.
- Tests: `tests/core/extinguishers.test.js` (placement, burst rules, frag, timeline, flood fill, sight, perception, bullets, reset, determinism),
  `tests/ui/extinguisher.test.js` (jet, recipe, sprites, haze, decor), `tests/ui/wood-hit.test.js`.


### P14c implementation notes (pantry + gas cylinders)
- Files: `core/pantry.js` (generator), `core/gas.js` (leak / blast / chain / fire patch), `core/gas-query.js` (read-only helpers, no cycles; `gasBlocksShot` used by `combat.isLineOfFireClear`),
  `core/explosion.js` (shared `blastDamage`, `blowDoors`, `shrapnel`, `falloff`; `frag.js` now uses them), `core/ai-gas.js` (`escapeFire`), `ai-team.js` (`startFlee` / `runFlee` now work for enemies too),
  `pathfinding.js` (burning tile cost), `ui/gas-blast.js`, props `counter` / `gas` in `ui/pixel/props/cover-props.js`, `decor.js` (pantry props, TILE floor), renderer, minimap, audio, feedback.
- State: `floor.gasCylinders = [{ tx, ty, state }]` (`intact | leaking | primed | boom`, runtime `fuse / timer / by / team`, reset by `resetGas` on floor load), `floor.pantry = { roomId, wall, counter }`,
  `state.fires = [{ x, y, tiles, age, life, by, team }]`, `grid.fireMask`. Events: `gasLeak`, `gasBoom`, `gasFire` (hit / kill events from the blast carry `gas: true`, from fire `fire: true`).
  `tickGas` runs after `processImpacts`. All numbers are `TUNING.gas*` / `TUNING.fire*`.
- Rules as in the spec. Details: a frag blast calls `blastGas`; a patch ignites a standing cylinder within 1 tile only after 0.2 s (so the 0.15 s chain stays deterministic); fire ticks every 0.5 s for 4 hp (8 hp/s);
  fire / shrapnel use a rng derived from seed + cylinder tile (`state.rng` is untouched). Enemies and mates within 4 tiles with a clear blast line flee a leak (reuse `startFlee`, so mates evade too).
- Generator: after a floor is complete `addPantry` (own rng seeded from the finished grid, so no generator draw shifts) renames a non-executive cellular `Office` to `Pantry` (counter along the wall opposite the door,
  cylinders at one end, skipped when a spawn / start / exit is on the line or connectivity would break); otherwise carves a 4x3 walled room with a door onto the ring out of an open-plan N / S zone (nearest the core first).
  Verified on 1200 office floors (300 seeds): exactly one Pantry each, 1-2 cylinders, 130 carved.
- Deviation: the fire-near-cylinder trigger needs a patch aged >= 0.2 s; mates also flee leaks; the UI particle pool is 360 (was 200) to hold the 80+ blast particles.
- Tests: `tests/core/gas.test.js`, `tests/ui/gas-blast.test.js`. Balance: see 04-ai.md "P14c balance".

## Implementation notes
- P3: `moveActor` sub-steps by `radius/2` px, X then Y; collision = circle vs non-walkable tile rectangles. Soft actor separation not implemented yet (later phases).
- P3: `interact` picks the nearest door within 1.5 tiles whose direction is within ~72 deg of facing, else the nearest door; closing is refused if any alive actor overlaps the tile.
- P3: `state` also holds `building`, `floor` (generator floor object: rooms, spawns, start) and `player`; `grid` is a clone of `floor.grid`.
- P4: `fireHitscan(state, shooter, angle, rng)` applies spread itself (`computeSpread`: uses `shooter.moveSpeed` / `shooter.speed`, `shooter.walking` halves it) and does not spend ammo; `shootWeapon` (ammo + stats.shots + `state.rng`) and `reloadWeapon` wrap it. Empty mag + trigger starts a reload.
- P4: same-team actors are skipped (bullets pass through them). Hostages have `hp: 60`; a killed hostage gives `stats.hostagesLost++` and a message, but is not a kill. `stats.hits` counts only non-hostage hits by the player.
- P4: extra events: `impact` (bullet hit a wall) besides `shot`/`hit`/`kill`/`reload`. Tracers also carry `angle` and `shooter`. A weapon reload completing emits no event.
- P4: `alertAt(state, x, y, radius = 18 tiles in px)` only records `state.noises` ({x,y,radius,ttl:0.5}) for P7. Flashbang is not implemented (P10).
- P4: `state.rng = createRng(seed ^ 0x9e3779b9)` drives spread. Enemy facing at spawn uses a separate per-floor rng. Enemies are real actors (`terror`/`enemy`/`ak`, no AI), spawned by `createGame`/`setFloor`; corpses stay in `state.actors`. `enemiesRemaining` and `isFloorCleared` exist already.
- P4: player weapons: `player.weapons = [carbine, pistol]`, `weaponIndex`, `player.weapon` = current. Input adds `weaponSelect` (edge: 0/1, -1 none). Swap/select cancels a reload and gives a 0.25 s draw delay. Pistol (semi-auto) needs a new press per shot (`triggerWants`).
- P7: `alertAt(state,x,y,radius,team,source)` now feeds enemy AI (see 04-ai.md notes); `computeSpread` adds `shooter.extraSpread`; `isLineOfFireClear` added.
- P4: barricade tiles are listed in `floor.barricades` ([{x,y}], from `barricadeStair`) and drawn as wooden crates by the renderer.
- P4: debug floor jump moved to F1-F5; keys 1/2 select weapons, Q swaps.
- P10: flashbang lives in `core/flashbang.js` (not combat.js; it imports `alertAt` from combat, so a re-export would be circular). `throwFlashbang(state, actor, tx, ty)` consumes `state.flashbangs` for the player (message `HẾT LỰU ĐẠN CHOÁNG` at 0); grenades live in `state.grenades` and `updateGrenades(state, dt)` is called from `update()` right after the player step. Flight 500 px/s, clamp 6 tiles, lands 4 px before the first sight-blocking tile, 1.0 s total fuse.
- P10: on bang: events `flashThrown`, `flashBang`, `flashed` ({player} flag). Enemies within 7 tiles with sight to the blast get `stunned = 3.5`; every enemy within 18 tiles is sent to `alert` toward the blast via the new `startAlert` (works while stunned, acts when the stun ends) and a loud noise is recorded. Mates/player need sight + facing within 60 deg: mates `stunned = 1.0` (frozen, `updateMate` skipped), player `player.flashed = 1.0` (turn rate limited to 1.5 rad/s). Hostages in range with sight get `stunned = 1.0` regardless of facing (no facing); it has no gameplay effect yet. Mates never throw.
- P10: extra events for audio: `step` (running footstep, player) and `swap` (weapon change).
- P10: stun is renewed with max(), not additive.
- P12: a trigger press that fails only because of the 0.25 s swap delay (cooldown, not empty/reloading) is buffered for 0.35 s (`player.fireBuffer`) and fires once when the weapon is ready. Tracers carry `wall: true` when they stop at a wall; the renderer ends such tracers at the impact-spark height (`tracerEndLift`, -5 art px) instead of the muzzle height. AK damage is `TUNING.akDamage` (20).

---
← Back to [PLAN.md](../PLAN.md)
