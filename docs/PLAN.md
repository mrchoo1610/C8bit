# PLAN — C8bit

Pixel-art tactical shooter, 3/4 top-down view. A SWAT team (player + 2 AI teammates) clears a five-storey office building.
The first floor contains the lobby and floors 2–5 contain offices. Terrorists hold every floor. Close quarters, dense fog, limited vision.
Minimap at the bottom. Original game: original name, original art (simple vector shapes), no assets from other games.

This file is the root plan. Details live in [`docs/specs/`](specs/):

| Doc | Covers |
|-----|--------|
| [01 — Data model](specs/01-data-model.md) | tiles, grid, actor, game state, input shape, RNG |
| [02 — Building generation](specs/02-building-generation.md) | real-building reference, skeleton (core, stairs, columns), lobby + office fit-outs |
| [03 — Combat](specs/03-combat.md) | line of sight, weapons, hitscan, flashbang, movement & collision |
| [04 — AI](specs/04-ai.md) | A* pathfinding, terrorist state machine, teammates |
| [05 — Visibility & fog](specs/05-visibility-fog.md) | shadowcasting, flashlight cone, explored memory, fog/mist rendering |
| [06 — Game flow](specs/06-game-flow.md) | floor progression, victory/defeat, game loop |
| [07 — UI](specs/07-ui.md) | layout, renderer, minimap, HUD, screens, input, touch, audio |
| [08 — Testing](specs/08-testing.md) | unit tests per core module |
| [09 — Art style](specs/09-art-style.md) | pixel art, 3/4 view, procedural sprites, tile art, palettes |
| [10 — UI upgrade](specs/10-ui-upgrade.md) | P13 backlog: pixel font, HUD icons, combat feedback, menus, settings, mobile polish |

## 1. Tech stack
- Vanilla JavaScript (ES modules), HTML5 Canvas 2D, CSS. **No build step, no runtime deps.**
- Node 24 runs core, UI and SQLite service tests via `npm test` (`node --test`). See [testing](specs/08-testing.md) for browser checks and seeded simulations.
- Dev server: `npm run serve` → `python -m http.server 8137` (ES modules do not load from `file://`).
- Audio: WebAudio synthesized sounds (no audio files).

## 2. Folder layout
```
C8bit/
├── index.html              # entry, loads src/main.js as module
├── README.md               # what, controls, how to run/test
├── package.json            # "type":"module", scripts: test, serve
├── .gitignore
├── .claude/launch.json     # preview server config (python http.server :8137)
├── docs/
│   ├── PLAN.md             # root plan (this file)
│   └── specs/              # detailed specs (linked above)
├── src/
│   ├── main.js             # bootstrap: canvas, loop, wiring core <-> ui
│   ├── core/               # PURE logic, no DOM/window access
│   │   ├── constants.js    # tile ids, sizes, weapon stats, tuning
│   │   ├── rng.js          # seeded RNG
│   │   ├── grid.js         # Grid class, tile queries, coordinate helpers
│   │   ├── building.js     # building skeleton: core, stairs, elevators, columns
│   │   ├── floor-utils.js  # shared generator helpers (BFS, spawns, connectivity)
│   │   ├── lobby-gen.js    # floor 1 fit-out (lobby)
│   │   ├── office-gen.js   # floors 2–5 fit-out (offices)
│   │   ├── map-gen.js      # generateFloor / generateBuilding dispatcher
│   │   ├── pathfinding.js  # A* on grid
│   │   ├── los.js          # line-of-sight / grid raycast (DDA)
│   │   ├── visibility.js   # visible tile set, explored memory
│   │   ├── weapons.js      # fire, reload, spread, ammo logic
│   │   ├── combat.js       # hitscan resolution, damage, flashbang
│   │   ├── ai-enemy.js     # terrorist state machine
│   │   ├── ai-team.js      # SWAT teammate behaviour
│   │   ├── entities.js     # factories: createActor, createHostage...
│   │   └── game-state.js   # world state, update(dt, input), floor progression, events
│   ├── ui/
│   │   ├── pixel/          # palette, direction, procedural sprites, tile atlas
│   │   ├── renderer.js     # world drawing (tiles, actors, tracers)
│   │   ├── fog.js          # fog/darkness overlay + drifting mist
│   │   ├── minimap.js      # bottom minimap canvas
│   │   ├── hud.js          # DOM HUD (hp, ammo, floor, team, messages)
│   │   ├── screens.js      # title / floor cleared / game over / victory overlays
│   │   ├── input.js        # keyboard + mouse -> input object
│   │   └── touch-controls.js # mobile twin-stick + buttons -> same input object
│   ├── services/
│   │   └── audio.js        # WebAudio synth sfx
│   └── styles/
│       └── main.css
└── tests/
    └── core/               # one *.test.js per core module
```
Rule: `src/core/**` must never reference `window`, `document`, `performance`, canvas, or audio. UI reads state and sends an `input` object.

## 3. Implementation phases
Each phase ends with: `npm test` green + game opens without console errors + the listed manual check.
Implement ONE phase at a time; do not start the next phase before the current one passes.

| # | Phase | Spec | Files | Done when (check) |
|---|-------|------|-------|-------------------|
| P1 ✅ | **Skeleton** | [01](specs/01-data-model.md) | index.html, package.json, .gitignore, .claude/launch.json, README.md, src/main.js, src/styles/main.css, core/constants.js, core/rng.js, core/grid.js | Page opens, dark fullscreen canvas, fixed-step loop runs (FPS counter). Tests: rng, grid |
| P2 ✅ | **Building generation + render** (redo: real-building skeleton) | [02](specs/02-building-generation.md) | core/building.js, core/floor-utils.js, core/lobby-gen.js, core/office-gen.js, core/map-gen.js, ui/renderer.js | Lobby on floor 1, offices on 2–5, same core/stairs/columns on every floor. Keys N, 1–5. Tests: building, map-gen |
| P3 ✅ | **Player + movement** | [01](specs/01-data-model.md), [03](specs/03-combat.md) | core/entities.js, core/game-state.js, ui/input.js | WASD move with wall/door/cover collision, mouse aim, camera follows. E opens/closes door |
| P3b ✅ | **Art pass: pixel art 3/4 view** | [09](specs/09-art-style.md) | ui/pixel/palette.js, ui/pixel/direction.js, ui/pixel/sprites.js, ui/pixel/tiles.js, ui/renderer.js | Low-res pixel buffer upscaled crisp; walls with front faces + y-sorted actors; 8-dir SWAT sprite like the reference with idle/walk anim; occlusion silhouette. Test: direction |
| P4 ✅ | **Weapons + shooting** | [03](specs/03-combat.md) | core/los.js, core/weapons.js, core/combat.js, renderer tracers/particles | Shoot, tracer stops at walls, reload, swap carbine/pistol, spread when moving. Tests: los, weapons, combat |
| P5 ✅ | **Fog of war + mist** | [05](specs/05-visibility-fog.md) | core/visibility.js, ui/fog.js | 7-tile radius + flashlight cone, walls block view, explored areas dim, drifting mist. Test: visibility |
| P6 ✅ | **Minimap + HUD** | [07](specs/07-ui.md) | ui/minimap.js, ui/hud.js | Bottom bar: HP/ammo left, minimap center (explored only, player arrow), floor info right |
| P7 ✅ | **Terrorist AI** | [04](specs/04-ai.md) | core/pathfinding.js, core/ai-enemy.js | Idle/patrol, notice in cone, react with delay, shoot, hear gunshots, search, open doors. Hidden in fog. Test: pathfinding |
| P8 ✅ | **SWAT teammates** | [04](specs/04-ai.md) | core/ai-team.js | 2 mates follow (A*), hold/follow with F, shoot visible enemies, no friendly fire, share vision |
| P9 ✅ | **Floor progression + hostages** | [06](specs/06-game-flow.md) | core/game-state.js | Clear floor → stairs unlock → next floor (5 floors), hostages rescue/lost. Test: game-state |
| P10 ✅ | **Flashbang + audio** | [03](specs/03-combat.md), [07](specs/07-ui.md) | core/combat.js, services/audio.js | G throws flash, stuns enemies 3.5s, white flash; synth sounds, M mute |
| P11 ✅ | **Screens + touch controls** | [07](specs/07-ui.md) | ui/screens.js, ui/touch-controls.js | Title / floor cleared / game over / victory with stats; mobile 375×812 twin-stick + buttons, no overlap with minimap |
| P12 ✅ | **Polish + balance** | all | all | Tune AI, perf 60fps, README final, Definition of done met |
| P12b ✅ | **Enemy intel markers** (reveal on fire / mate spot) | [07](specs/07-ui.md#enemy-reveal-intel-markers) | core/intel.js, tuning.js, ai-team.js, combat.js, ui/renderer.js, ui/minimap.js, services/audio.js | Shooter/spotted enemies shown as red silhouettes through fog + off-screen arrows + minimap dots; callouts. Test: intel |
| P13a ✅ | **UI: design system + Tactical HUD** | [10 §0–2](specs/10-ui-upgrade.md) | src/ui/theme.js, src/ui/pixel/font.js, hud.js, minimap.js, index.html, CSS | Corner-cluster HUD, bitmap font with Vietnamese, minimap framed at bottom centre; desktop + 375×812 |
| P13e ✅ | **UI: chibi camo character redesign** (after P13a) | [09](specs/09-art-style.md#character-redesign--chibi-camo-p13e) | src/ui/pixel/sprites.js, palette.js, portraits | Chibi 20×26 in-game sprites + 40×56 portraits, seeded camo, 4 palettes; readable in fog |
| P13f ✅ | **UI: environment + props redesign** (after P13e) | [09](specs/09-art-style.md#environment-and-props-redesign--same-style-p13f) | src/ui/pixel/tiles.js, props/decals, palette.js | Lobby/office props, siege decals, items/weapons in the chibi style; actors still pop; readable in fog |
| P13b ✅ | **UI: combat feedback** | [10 §3](specs/10-ui-upgrade.md) | src/ui/feedback.js, renderer.js | Hit/kill markers, damage arcs, shake, kill feed, low-HP vignette |
| P13c ✅ | **UI: menus, settings, results, touch restyle** | [10 §5–6](specs/10-ui-upgrade.md) | screens.js, settings service, touch-controls.js | Settings persisted, star results, safe-area, haptics |
| P13d ✅ | **UI: animation + lighting** | [10 §4](specs/10-ui-upgrade.md) | pixel/sprites.js, renderer.js, fog.js | Door swing, reload/flinch frames, muzzle light, casings; 60 fps |
| P14 ✅ | **Frag grenades (both sides) + explosion effect** | [03](specs/03-combat.md#frag-grenades-p14) | core/frag.js, tuning.js, ai-enemy.js, ai-team.js, ui/frag-blast.js, renderer, hud, touch, audio | H to throw, falloff damage blocked by walls/cover, enemy throws vs camping, mates flee, fireball + smoke column; balance within 5 pts. Test: frag |
| P14b ✅ | **Fire extinguishers + sight-blocking powder cloud; wood-hit burst** (after P14) | [03](specs/03-combat.md#fire-extinguishers--powder-cloud-p14b) | core/extinguishers.js, los.js, visibility.js, ui/extinguisher.js, ui/wood-hit.js, renderer, minimap, audio | Shoot extinguisher → powder cloud r=3 blocks sight ~13 s (not bullets); wood props splinter on hit. Test: extinguishers |
| P14c ✅ | **Pantry + exploding gas cylinders** (after P14b) | [03](specs/03-combat.md#kitchen-gas-cylinders-p14c) | core/gas.js, office-gen/lease-zones (pantry), tuning.js, ai, ui/gas-blast.js, props, renderer, audio | Shoot cylinder → 1 s leak + jet flame → explosion r=4 + chain + 6 s fire patch; big fireball + smoke column. Test: gas |
| P15 ✅ | **Stability and regression checks · v0.2.0** | [06](specs/06-game-flow.md), [08](specs/08-testing.md) | floor flow, snapshots, HUD, debug, tests, scripts, CI | Final hostages counted, restarts restore stock, jumps opt-in and unranked, 320–375 px HUD checked. |

| Phase | Feature | Spec | Modules | Check |
|---|---|---|---|---|
| P16 ✅ | Touch settings | [07](specs/07-ui.md) | settings, touch controls, HUD layout | Button scale, right inset and stick sensitivity with safe-area limits. |
| P17 ✅ | Local autosave and continue | [06](specs/06-game-flow.md) | progress, main, title | Mid-floor restore, restart point, confirm overwrite, clear completed runs. |
| P18 ✅ | Difficulty presets | [08](specs/08-testing.md) | difficulty, settings, progress, balance | Easy, normal and hard with fixed per-run settings and legacy save support. |
| P19 ✅ | Archive campaign | archive.js | map, HUD, minimap, progress | Reach a file on each of five floors before leaving. |
| P20 ✅ | Profile | history.js | profile, results | Five badges, totals and last 30 completed runs on this browser. |
| P21 ✅ | Weather and sound | skyline.js | renderer, audio | Menu rain, animated racks, fan ambience and pickup chime. |
| P22 ✅ | Offline play | sw.js | scripts/offline.mjs | Cache game assets per release, exclude API calls. |
| P23 ✅ | Accounts and rankings | server/api.mjs | profile, Compose, SQLite | Optional publishing, top 20 per mode and campaign. Client-reported results. |

Playable milestones include **P4** (sandbox), **P7** (first encounter), **P9** (full game loop), **P12** (release), **P13** (UI upgrade), **P14c** (interactive environments), **P15** (stability) and **P17** (resume).

### Follow-up after P15 (v0.2.4)

The original 24 phase rows through P15 are marked complete. The [P13 review](specs/10-ui-upgrade.md) identified two remaining features.

- [x] P13a — objective icons and counts for team kills, surviving teammates and rescued hostages.
- [x] P13c — persistent keyboard remapping with conflict checks, cancel and reset.
- [ ] Verify sustained 60 fps on a laptop during play. CPU timing alone does not establish displayed frame rate.
- [ ] Verify simultaneous touch controls on real phones, including landscape with browser toolbars and fullscreen transitions on iPhone and Android.

## 4. Definition of done
- `npm test` passes (all tests in [08 — Testing](specs/08-testing.md)).
- `npm run serve`, open http://localhost:8137 → title screen → playable: move, aim, shoot, reload, doors, flashbang,
  teammates follow and fight, enemies react, fog limits vision with soft drifting mist, minimap at bottom updates,
  lobby + 4 office floors, victory/game over screens.
- No console errors. Runs 60fps on a normal laptop (map 48×36).
- Mobile (375×812): touch twin-stick works, HUD + minimap visible, nothing overlaps badly.
- README explains controls, run, test.

### P12 check (Definition of done)
- `npm test`: pass (204 tests).
- Playable via `npm run serve` (scripts/serve.py): title -> game starts, movement/HUD/minimap/fog verified in the browser pane; shooting, doors, flashbang, mates, enemy reactions, floors, victory/defeat covered by tests and the headless bot sim (full runs to victory happen).
- Console: no errors on a fresh load + start (old errors seen were stale cached modules, now avoided by serve.py no-store). Performance (CPU time, floor 5, 12 enemies, 300 frames, desktop): update 0.08-0.15 ms avg (max 1.2-3.7 ms), render 0.10 ms avg warm (first frame ~20 ms builds the atlas), HUD+minimap 0.07 ms; GPU raster time not measurable from JS. No optimisation needed.
- Mobile 375x812: title, twin-stick buttons, HUD and minimap visible, no bad overlap (screenshot check).
- README: controls, run, test, win, structure (Vietnamese).
