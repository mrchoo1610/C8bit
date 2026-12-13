# Art style — pixel art, 3/4 view

Reference: the user's sample sprite. It shows a tactical soldier in pixel art, front view, standing.
- Helmet and suit in olive/khaki.
- Dark goggles with a blue-gray glint.
- Plate carrier with pouches, gloves, holstered pistol, dark boots.
- Soft oval ground shadow, muted flat colors, 1–2 shade steps per material, no outlines in pure black.

Decisions (user, 2026-12-11):
- Camera: **3/4 oblique top-down**. Floors are seen from above; walls show a front face with height. Characters are
  seen from the front or side, like the reference.
- Assets: **procedural pixel art in code**. There are no image files. Sprites are built at load time from palette + shape functions.

**Core logic does not change.** Collision, positions and angles stay on the 2D ground plane (world units, 32 per tile).
The 3/4 look is a pure rendering concern in `src/ui/`.

## 1. Pixel pipeline
- Art resolution: **16 art px per tile** (world 32 units → 2 world units per art px).
- Render the world to a low-res offscreen canvas (`viewW / scale` × `viewH / scale`). Then draw it to the screen canvas
  with `imageSmoothingEnabled = false` at an integer **pixel scale**.
- `scale = clamp(round(viewW / (22 * 16)), 2, 4)`, so about 22 tiles are visible across. On mobile (375 px wide) the scale is 2.
- Camera position is snapped to whole art pixels to avoid shimmering.
- HUD/DOM text: a crisp monospace font in uppercase (no web font download). A canvas bitmap font is optional, later.

## 2. 3/4 projection
- Ground plane: tile (tx, ty) → art px (tx*16, ty*16). No vertical squash, as in classic 3/4 pixel games.
- `WALL_H = 12` art px. A blocking-tall tile (WALL, DOOR_CLOSED, ELEVATOR) draws:
  - a **cap** (top face) at its tile rect shifted up by WALL_H;
  - a **front face** (south face, height WALL_H) below the cap, only if the tile to its south is not tall.
- Low objects (COVER: desks, counters, crates) have a height of 6 art px: a top face shifted up by 6, plus a front face.
- **Draw order (painter's)**:
  1. All floor tiles in view (carpet, lobby stone, stairs, open doors as floor plus a door leaf).
  2. Then row by row, north → south. For each row:
     - draw the tall/low tile faces of that row;
     - then draw the actors and props whose **feet** are in that row, sorted by feet y.
- **Occlusion**: a wall south of an actor can hide them. If any wall/cover face drawn after an actor overlaps that actor's
  sprite rect, redraw the actor as a 1-color silhouette at 45% alpha (SWAT blue, enemy only if visible later). Do this for
  the player and teammates, so the team is never lost behind walls.

## 3. Characters
- Sprite box **14 × 22 art px**, anchored at the feet center (= actor x,y). Ground shadow: an ellipse 10×3, alpha 0.35.
- **8 facing directions** from `actor.angle` (`angleToDir8`: 0 = E, then SE, S, SW, W, NW, N, NE). Five unique drawings:
  S (front, like the reference), SE, E (side), NE, N (back). W/SW/NW mirror E/SE/NE.
- Animation:
  - idle: 2 frames, 1 px chest bob, 0.5 s each;
  - walk: 4 frames, alternating legs and arm swing, frame rate proportional to speed.
- The weapon is part of the sprite per direction: a carbine held at low ready, with its muzzle pointing in the facing direction.
  `muzzleOffset(dir)` returns the art px offset from the feet, used later for tracers.
- Builder: `buildCharacterSheet(paletteName)` → cache of offscreen canvases `[dir][anim][frame]`. Parts are drawn by small
  functions (`drawHelmet`, `drawGoggles`, `drawVest`, `drawArms`, `drawLegs`, `drawBoots`, `drawRifle`) with per-direction rules.
  Built once at load.

### Palettes (`src/ui/pixel/palette.js`)
| Name | Look |
|------|------|
| `swat` | Matches the reference. Olive suit `#6b6a3a` / shade `#4e4d2a` / light `#86844a`; vest `#5a5a30` with pouch lines `#43431f`; goggles `#1d2230` with glint `#6f8fb3`; skin `#c89a74`; gloves/boots `#2e2a22`; rifle `#2b2d30`. |
| `swat-leader` (player) | Same as `swat`, plus a blue IR patch on the shoulder `#4aa3ff`. A small blue chevron above the head shows only when hidden by walls. |
| `terror` | Black balaclava `#1b1b1d`; jacket `#4a4238`; jeans `#34405a`; red armband `#b33a3a`; AK rifle with wood `#7a4a26`. |
| `hostage` | Office shirt `#d9dde3`, tie `#3b5c8a`, trousers `#2f3540`. Kneeling pose with hands up (2 directions are enough: S, N). |
| `dead` | Use the same palette lying flat, 16×8, with a dark red pool `#5a1a1a`. |

## 4. Environment tiles (`src/ui/pixel/tiles.js`)
All tiles are pre-rendered once to a tile atlas canvas. Use small, seeded dither patterns so a tile does not look flat.
- **Office carpet** (floors 2–5): blue-gray `#3a4150` / `#343a48` dither, with a subtle 4-px tile seam.
- **Lobby stone** (floor 1): warm gray polished tiles `#5c5a55`/`#545249`, 8-px checker, highlight specks.
- **Wall**: cap `#8b8f96`, front face plaster `#b9b2a3` with shade `#a39c8e`, baseboard `#4b463d` 2 px at the bottom.
- **Door**: closed = wood front face `#7a5230` with a handle pixel. Open = door leaf drawn flat against the frame, floor visible.
- **Elevator**: brushed-metal front face `#9aa3ad` / `#7f8892`, center seam, small call-button pixel.
- **Desk (COVER, office)**: wood top `#8a6a46`, front `#6b5036`, monitor `#22262e` with screen `#5d8fb5`.
- **Counter/turnstile/planter (COVER, lobby)**: stone counter `#77736b`, turnstile metal, planter pot with green `#4c6b3a`.
- **Stairs**: 4 step stripes, `STAIRS_UP` lit edge `#8fd18f`, `STAIRS_DOWN` darker. The barricade uses crate tiles.
- **Column**: same as wall but a single tile, giving a 1-tile pillar with a front face.

## 5. Effects and UI (later phases use this style)
- Crosshair: 7×7 pixel cross with a 1-px gap, white with a dark outline.
- Tracers and muzzle flashes are drawn in the low-res buffer, so they are pixelated too.
- Fog (P5): computed in low-res too, with dithered (ordered 4×4 Bayer) edges instead of smooth blur, to keep the pixel look.
- Minimap (P6): 1 px per tile, with the same palette family.

## 6. Files
| File | Responsibility |
|------|----------------|
| `src/ui/pixel/palette.js` | color tables (above) |
| `src/ui/pixel/direction.js` | `angleToDir8(angle)`, `dirMirror(dir)` (pure, tested) |
| `src/ui/pixel/sprites.js` | `buildCharacterSheet(palette)`, `getFrame(sheet, dir, anim, t)`, `muzzleOffset(dir)` |
| `src/ui/pixel/tiles.js` | `buildTileAtlas(kind:'lobby'|'office')`, tile draw helpers |
| `src/ui/renderer.js` | low-res buffer, camera snap, 3/4 painter's order, occlusion silhouettes, upscale |

## 7. Tests
- `tests/ui/direction.test.js`: angleToDir8 for 0, ±π/2, π, and the boundaries between sectors; mirror mapping.
- Visual check in the browser at desktop and 375×812. In the S direction the player must read as the reference: olive suit,
  dark goggles, plate carrier, shadow.

## Character redesign — chibi camo (P13e)
User-chosen direction (2026-12-11), from a reference image the user liked (stock image: learn the style only, do not
trace or copy it). All sprites stay procedural (drawn in code, no image files).

**Style rules:**
- **Proportions:** chibi, about 2.5 heads tall; helmet + head about 40% of the height; the helmet is wider than the
  shoulders. Small face framed by the helmet rim and a dark collar/balaclava. Short, stubby legs.
- **Outline:** 1 px dark brown-black (`#1e1a14`-ish), not pure black, around the silhouette plus interior lines that
  separate helmet / vest / arms. No anti-aliasing.
- **Camo:** 3–4 tones (dark olive, olive, ochre, brown) in irregular blotches, generated per actor from a seed
  (value noise / random blobs, quantised to the tones). Not checkerboard dither.
- **Shading:** light from top-left: highlight band on the helmet top and the backpack, darker right side and
  underside; 2-step shading, plus 1–3 white specular pixels on the pack.
- **Gear:** backpack visible on the side (3/4 view), dark plate carrier with horizontal pouch stripes, dark gloves and
  boots. Skin 2 tones; eyes are the only saturated accent (1 px in-game, 2 px with highlight in portraits).
- **Palettes:** SWAT = olive camo (above); SWAT leader = same plus a blue armband pixel/team marker; terrorist =
  different silhouette: no helmet, dark balaclava/cloth head, desaturated grey-brown/black clothes, chest rig instead
  of a plate carrier, AK; hostage = civilian clothes (white shirt, dark trousers), no gear, hands up when idle.

**Two sizes:**
1. **In-game sprite:** about 20×26 art px (feet anchored at the tile centre, as now). 8 directions; idle (2 frames,
   breathing) and walk (4 frames). It may overhang the tile; collision radius is unchanged. Check readability against
   walls/doors at 3/4 and through fog; keep the occlusion silhouette working.
2. **Portrait:** about 40×56 art px, front 3/4 view, more detail (eye highlight, pouches, pack specular). Used by the
   title screen key art, P13a team cards and the results screen.

**Done when:** sprites and portraits rebuilt for all 4 palettes; per-actor camo varies but stays in palette; walls and
doors still readable; render cost stays within budget (atlas built once, cached); desktop + 375×812 screenshots checked.

## Environment and props redesign — same style (P13f)
User request (2026-12-11): props and items follow the same style as the P13e characters and fit the setting: an office
tower at night, seized by terrorists, with a SWAT team clearing it. Procedural only (no image files).

**Shared style rules (same as P13e):**
- 1 px dark brown-black outline (`#1e1a14`-ish) around each prop plus interior lines; no anti-aliasing.
- Light from top-left; 2-step shading; sparse 1–2 px specular highlights on glass, metal and screens.
- Chunky, slightly exaggerated shapes (thick tops, short legs) so props read at 16 px/tile.
- **Readability hierarchy:** props are lower contrast and less saturated than characters, so actors always pop;
  floors are the darkest, calmest layer. Cover (bullet-stopping) props share one cue: a darker top rim + a
  1 px lighter edge, so the player learns "this stops bullets".
- Night interior palette: cool blue-grey shadows, warm light only from lamps, screens, exit signs and the flashlight.

**Lobby (floor 1):** reception desk with a counter top and a monitor glow; sofas and armchairs (cover); potted plants;
security gates / turnstiles; elevator doors (brushed metal, floor indicator pixels); glass entrance with reflections;
marble-look floor tiles; wall logo plate (generic, no real brand).

**Office (floors 2–5):** desks with monitors (some screens on: blue glow), keyboard and papers; office chairs (some
knocked over); filing cabinets; whiteboards; printers; water cooler; plants; meeting table with chairs; cubicle
partitions; carpet tiles in the open-plan areas and vinyl in corridors; restroom tiles.

**Siege / context details (decals, no collision, capped count, seeded per floor):** scattered papers, overturned chairs,
spent casings near enemy spawns, bullet holes on walls after shots (UI-side, capped), broken glass near doors, emergency
exit signs (green glow) at the stairwells, the barricade made of stacked crates + desks + chairs with tape, blood decals
stay as now.

**Items and FX:** flashbang (dark can with a pin and a red stripe), weapon sprites for carbine / pistol / AK in the same
outline style (held + portrait size), shell casings (2 px brass), muzzle flash in 3 frames, doors (wood or glass) with a
frame and a handle, matching the P13d door swing.

**Constraints:** collision and tile types do not change (props map onto the existing COVER / WALL / FLOOR / decor data;
add read-only decor variants chosen by seed in the UI if the core has no prop type). Atlas built once per floor and
cached; render cost stays inside budget; walls, doors and stairs stay instantly readable in fog.

**Done when:** lobby and office floors use the new props and decals; screenshots at desktop and 375×812 are checked
for clarity (actors stand out from props; cover is recognisable).

## Implementation notes
- **Bullet trails (2026-12-11, user request "hiệu ứng đạn khác, có vệt khói"):** `src/ui/bullet-trails.js` replaces the
  1 px tracer line. A bright streak (core / mid / tail colours per weapon) flies muzzle → impact at 1400 art px/s
  (visual only, shots stay hitscan); behind it, smoke puffs are laid every 2–3 px, rise 7 px/s, spread sideways, grow
  1→3 px and fade (carbine 0.7 s, pistol 0.45 s, AK 0.9 s and denser). Two small muzzle smoke puffs per shot. Pool of 48
  trails, oldest evicted. Enemy streaks and all smoke only draw on tiles the player can see. Tests: `tests/ui/bullet-trails.test.js`.
- **Wall impact burst (2026-12-11, user request "hiệu ứng nổ khi đạn trúng tường"):** `src/ui/impact-fx.js`. When the
  visible bullet head reaches a wall (`collectArrivals` in bullet-trails, so the burst is in sync with the streak), the
  renderer plays a 3-frame pixel flash (white-hot cross → orange star → grey embers, 0.12 s), fans 4–6 sparks back toward
  the shooter (±70°), adds the dust/chips and two rising smoke puffs. The bullet hole still appears on the core
  `impact` event. Only drawn on tiles the player can see. Tests: `tests/ui/impact-fx.test.js`.
- **Blood on hits (2026-12-11, user request "hiệu ứng máu khi đạn trúng người"):** `src/ui/blood-fx.js`. A `hit` event is
  tied to the shooter's newest bullet trail, so the blood plays when the visible bullet arrives (`onArrive`). Effect:
  6 droplets sprayed forward along the bullet (exit, ±35°; 10 on a kill), 3 slower back toward the shooter (entry), a
  red mist puff at torso height, and floor splats where droplets land plus one under the body (bigger on a kill).
  Splats are fresh red, dry to dark red after ~0.6 s and stay for the floor (pool of 96, oldest evicted; cleared on
  floor change). Colours stay red in colorblind mode (as blood did before). Visible tiles only. Tests:
  `tests/ui/blood-fx.test.js`.
- **Flashbang detonation (2026-12-11, user request "hiệu ứng nổ khi flashbang nổ"):** `src/ui/flash-blast.js` replaces the
  old white disc + ring. Timeline over 0.6 s: white-hot core pops 6→14 px in 60 ms then shrinks (white → pale yellow →
  ice blue), 8 star rays for the first ~0.2 s, two ice-white shockwave rings expanding to ~64 px. Particles: 18 white
  sparks, 5 dark canister fragments with gravity, 12 large grey-white smoke puffs that rise and linger ~2–3 s. A dark
  scorch mark stays on the floor (8 per floor max). The fog-lighting glow and the player whiteout are unchanged.
  Tests: `tests/ui/flash-blast.test.js`.
- **Extinguisher + powder haze + wood hit (P14b):** `src/ui/extinguisher.js` (burst recipe: 18 powder puffs 4-7 px, 5 red fragments, 2-frame pop, 1.2 s whipping jet), `ui/cloud-haze.js` (6 density levels x 4 churn phases of a 16x16 Bayer + blob dither, colours `#f4f4f0 / #dedfdb / #c9cbc7`), `ui/wood-hit.js` (9-12 splinters, 2-3 plank chunks, 4 sawdust puffs, pale 2-frame flash), sprites in `ui/pixel/props/extinguisher-sprite.js` (7x12 intact / broken + residue). Tests: `tests/ui/extinguisher.test.js`, `tests/ui/wood-hit.test.js`.
- **Frag explosion (P14):** `src/ui/frag-blast.js`: 0-0.08 s yellow-white core, orange fireball (red-brown rim, hot centre) to 18 px, 3-5 flame blobs, 0.45 s; brown-grey dust ring flattened for the 3/4 floor to 56 px (0.6 s); 24 sparks, 8 dark metal fragments (gravity), 10 floor-hugging dust puffs, 14 dark smoke puffs 4-7 px rising for 3-4 s (peak alpha 1.0); larger scorch (max 12) with debris specks; warning marker = red triangle + shrinking ring over a live frag (frag can sprite: dark green with a segment grid, blinks red). Tests: `tests/ui/frag-blast.test.js`.
P3b implemented (all UI-only; `src/core` untouched).
- Extra file `src/ui/pixel/canvas.js` (offscreen canvas helper). `PALETTES` has a `kind` ('soldier' | 'hostage') and `SILHOUETTE_COLOR`.
- `dirMirror(dir)` returns `{ base, flip }`. Sector borders belong to the next sector (22.5 deg goes to SE).
- Sprite frame is 20x25 art px with the feet at (10, 23), so the rifle and the shadow fit. Body box is still 14x22.
- `getFrame(sheet, dir, anim, t)`: idle `t` in seconds (0.5 s/frame); walk `t` in seconds at 8 fps. The renderer advances walk `t` by distance/160, so the step rate follows speed.
  Walk anim holds 0.12 s after the last movement to avoid flicker between fixed steps.
- SE/NE are the S/N drawings with the head shifted 1 px and a diagonal rifle (not fully separate drawings). Hostage uses only front/back kneeling art (S, SE, E front; N, NE back).
- Cover tiles draw the floor under them (the tops are inset). Carpet seam is 1 px dotted on the tile edge, not a 4 px grid.
- Camera: `camera.zoom` = screen px per world unit (= pixel scale / 2). `updateCamera` also writes `camera.ox/oy` (world position of the art-pixel-snapped view corner);
  `input.js` uses them for mouse -> world, so aiming matches what is drawn.
  `pixelScale(viewW)` and `cameraOrigin` are exported from the renderer.
- Occlusion: the silhouette is clipped to the overlapping wall/cover rects (not drawn over the whole sprite). Only the player (`leader`, with chevron) and `swat` actors use it.
- Spawn debug markers are drawn as static terror/hostage sprites (S direction).
- Canvas cursor is hidden (`cursor: none`); the pixel crosshair is drawn in the low-res buffer. With a fractional devicePixelRatio the upscale may show uneven pixel widths.
- Render cost measured at about 0.7 ms per frame (CPU side) at 938x970.

P13e implemented (chibi camo characters; UI only, `src/core` untouched). This replaces the section 3 drawings; the P3b notes above on sprite size (20x25) and head offsets are superseded.
- **Files:** `pixel/sprites.js` (sheet building, caches, `getFrame`, `muzzleOffset`, `getPortrait`, `getHeadIcon`), `pixel/palette.js` (colours, `getPalette(name, variant)`, `variantOf(id)`, `colorSet`), and `pixel/chars/`: `sprite-grid.js` (grid + pen: shapes with auto 2-step shading, interior lines, outline), `camo.js` (seeded value-noise camo), `soldier.js` (SWAT + terrorist, 5 drawn views), `hostage.js`, `dead.js`, `portrait.js`, `frame-common.js` (frame size, poses).
- **Pure grids first:** every frame/portrait is built as a pixel grid (array of hex or null) with no DOM, then painted to a canvas once. Tests run on the grids. Outline = every transparent pixel 4-adjacent to the sprite becomes `#1e1a14`; interior lines (`#33291d`) come from a per-part ring painted over already-painted pixels.
- **Frame:** 22x28 px canvas, feet at (11, 27); the sprite is 26 px tall (head outline at y-26) and up to 16 px wide, so it overhangs its 16 px tile. `SPRITE_HEIGHT = 26`, `SPRITE_HALF_W = 8` are used by the renderer for occlusion, intel brackets and overlays. Idle = upper body lowered 1 px on frame 1 (breathing, torso compresses); walk = 4 frames with foot lift / leg stride, 1 px bob and arm swing. Mirroring is a grid flip (frame width is even so x maps to -1-x). Hostage: front/back drawings, hands up, 2 frames for idle and walk.
- **Shading:** per part, top row/left edge = light, bottom row/right edge = shade, rest = base (derived with `lightOf`/`shadeOf`, so no extra palette entries). Test `colorSet` allows base + up to 2 light/shade steps of every palette entry, plus outline, line and white specular.
- **Camo:** 4 tones (dark olive, olive, ochre, brown); olive is the ground, then dark/ochre/brown value-noise blotches are laid over it. Sampled relative to the part (not the frame) so the pattern stays attached while the body bobs. Seeds `CAMO_SEEDS` (one per variant). Portraits sample at 0.62x so blotches stay bigger.
- **Variants:** `CAMO_VARIANTS = 4` atlases per palette at most (`getCharacterSheet(name, variant)` caches, built lazily). `variantOf(actor.id)` (FNV hash) picks the variant. SWAT varies by camo seed; terrorists by jacket/trouser colour; hostages by shirt, hair and trousers. Leader palette = SWAT + blue armband pixels and a blue helmet marker.
- **Palette differences:** SWAT has a wide camo helmet (14 px) + dark plate carrier + coyote backpack with white specular; terrorist has a 10 px dark cloth head with an eye slit, grey-brown jacket, dark chest rig, AK with wood, red armband. The silhouettes differ at a glance (test checks head width).
- **Portraits:** 40x56, SWAT/leader/terror/hostage, `getPortrait(name, variant)` (cached canvas). Eyes are 2x2 with one white highlight pixel. Title screen draws the leader portrait at 4x via CSS (`.preview` is now 160x224; 80x112 on landscape phones). The title no longer animates.
- **Team cards (deviation from crop/scale):** the head crop of the portrait (28x24 px from (6, 0)) is reduced 2:1 with a majority filter (`downsample2`) to a 14x12 icon, cached by `getHeadIcon(name, variant)`, so the 2x2 eyes stay 1x1 and the helmet outline stays crisp. It is drawn at (px-1, py) so it fills the 14 px-wide card frame (1 px of track above and below). Each mate card uses the mate's own camo variant. Eye x positions are even on purpose so they survive the 2:1 reduction.
- **Renderer:** actors use `getCharacterSheet(palette, variantOf(id))`; the old per-renderer sheet table is gone. HP bar, spotted '!', stun stars, leader chevron and mate digits moved up by about 4 px (anchored on `HEAD_Y = -SPRITE_HEIGHT`). Ground shadow is now 14x3. Occlusion silhouettes and intel red silhouettes still reuse the current frame's canvas (so they follow the new art automatically).
- **Dead pose:** 22x12, anchored at (11, 7), from the same palette (camo helmet/pants, carrier, rifle in a red pool).
- **Muzzle offsets:** E (9,-11), SE (9,-7), S (1,-12), NE (9,-17), N (4,-17) from the feet (mirrored for W/SW/NW).
- **Checked in the browser** (desktop pane and 375x812): title portrait, SWAT mates and leader, terrorists, hostages, stun stars, HP bar, occlusion silhouettes + digits/chevron behind a wall, intel red silhouettes through fog, team card icons. Terrorists (black narrow head) and SWAT (wide camo helmet) read apart at scale 2.
- **Tests:** `tests/ui/sprites.test.js` (15 tests): sizes, frame counts, outline on every edge pixel, palette-only colours, camo blotchiness, variant determinism, mirroring, feet anchor, silhouette difference, portrait size and eyes, head icon, cache identity (uses a tiny canvas stub).
- **Known issues:** at scale 2 the camo and pouches are only a few pixels, so detail reads mostly as colour. Two actors with the same variant look identical (only 4 variants). The 14x12 head icon loses the helmet side outline (the crop is exactly the helmet width).

P13f implemented (environment + props redesign; UI only, `src/core` untouched, tests 253 -> 273).
- **Files:** `ui/decor.js` (pure decor model), `ui/bullet-holes.js` (ring buffer + `locateHole`), `pixel/tiles.js` (rewritten: lazy sprite cache, static floor layer, raised-tile drawing), `pixel/fx-sprites.js` (flashbang, flash frames, casings, holes, weapons as cached canvases), `pixel/props/`: `prop-grid.js` (cover sprite pen + common cover cue + outline), `cover-props.js` (desk, cabinet, printer, cooler, plant, reception, gate, sofa, armchair, table, barricade), `walls.js` (caps, faces, doors, elevator, stairs, door leaf), `floors.js` (5 materials), `decals.js`, `items.js`, `wall-h.js`, `tile-height.js`. `palette.js` gained `ENV` (muted night palette) and `mixHex`.
- **Decor model:** `buildDecor(floor, building.skeleton, seed, floorIndex)` is deterministic (seeded rng, fixed iteration order). It returns `mat` (per-tile floor material), `props` (COVER tile -> kind/variant/join), `walls` (wall features: window, glass, logo, whiteboard, art, elev), `doors` (wood/glass/exit), `decals`, `exitGlows`. Zones come from the skeleton (restrooms, stairwells, elevator lobby) and `floor.rooms` (smallest room containing the tile, `roomAt`). Materials: marble (lobby + elevator lobby), carpet (lease rooms), vinyl (corridors, ring, service rooms), tile (restrooms), concrete (stairwells).
- **Cover props:** one sprite per COVER tile (16x23: outline row, 16 cap rows, 6 face rows, drawn 7 px above the tile). Desks, reception and sofas join seamlessly with same-kind neighbours (join mask, 16 variants, no outline on joined sides). Cover cue = darker rim around the cap + lighter first face row + outline. Lobby: reception (stone top, wood front, amber monitor), turnstile gates with LEDs, sofas (planter-row runs), armchairs/tables in the cafe, plants. Offices: desks (monitor on = blue glow, keyboard, papers, mug, some with cubicle partition), desk pairs sometimes swapped for cabinets / printer + cooler / plants, single desks and cabinets in corridor strips (all-cellular floors get at least one desk). Barricade tiles = taped crate, overturned desk with chair legs and tape, crate.
- **Walls / doors:** caps and faces are drawn per neighbour mask (cap outline only on sides that face open floor, so wall runs stay seamless), faces get windows (night city + lit windows) on the facade, glass panes on the lobby entrance, a generic logo plate by the elevators, whiteboards in meeting rooms, small framed pictures in offices. Doors are wood or glass (glass for executive/meeting/conference rooms), stairwell doors carry a green EXIT sign (on the cap, because doors in vertical wall runs show no face) and a faint green spill on the floor. Elevator tiles show brushed-metal doors with an amber indicator on the cap, plus a full face when one is visible.
- **Decals:** `MAX_DECALS = 120`, per-kind caps (paper 40, chair 14, chairDown 8, glass 8, casing 30), shuffled so they spread over the floor. Chairs sit south of desks (some knocked over), papers near cover and loose in rooms, glass next to doors, casings within the tile of each enemy spawn. All are flat decals on FLOOR tiles, drawn into the cached floor layer. Dynamic: bullet holes (ring buffer of 64, from `impact` events, drawn on the wall face or on the cap when the face is hidden) and brass casings (ring buffer of 48, ejected on `shot` events, 2 px, arc then rest). Both reset when the floor changes.
- **Performance:** per floor one `buildFloorLayer` canvas (768x576) holds materials, stairs, exit spill and decals; each frame blits the visible part, then draws open-door leaves, casings and raised tiles through a lazy sprite cache (`getSprite`). Render CPU on floor 5 (938x970, 400 frames sweeping the map): p50 about 1.25 ms before, 0.6 ms after. First render of a floor costs about 20-90 ms once (layer + sprites).
- **FX:** muzzle flash is 3 frames (7/5/3 px star over 0.06 s), flashbang can is a sprite (dark body, red stripe, pin ring; blinks bright red before the bang), `weaponSprite('carbine'|'pistol'|'ak')` stand-alone side views exist for later use (held weapons stay inside the character grids).
- **Deviations:** (1) meeting tables are not drawn: meeting rooms contain no COVER tiles and a table on walkable floor would look solid. (2) Chairs and papers are flat decals, not cover. (3) Doors in vertical wall runs show only a cap, so the EXIT sign and the elevator indicator live on the cap. (4) The old `drawFlatTile` / atlas packer are gone; `buildTileAtlas()` now returns a shared lazy cache.
- **Tests:** `tests/ui/decor.test.js`, `props.test.js`, `bullet-holes.test.js` (20 new): determinism per seed, props only on COVER / walls only on wall tiles / decals only on FLOOR, reception + elevator on every lobby and desks on every office floor (40 seeds), decal caps, hole ring buffer, outline on every open edge for all cover kinds and join masks, wall caps/faces, items, floor materials darker than walls and wood.
- **Checked in the browser** (desktop, 375x812; fog lifted with a throw-away debug canvas, no source hooks): lobby (reception, gates, glass entrance, elevators, stair doors with EXIT signs), office floors (desks, chairs, windows, barricade), shots (muzzle flash, holes). Actors stay the most saturated and contrasty things on screen; terrorists and SWAT read against every material.
- **Known issues:** at scale 2 papers and casings are 1-2 px specks and can look like noise; holes on dark window panes are hard to see; props have no animation (screens do not flicker); weapon sprites are not used in-game yet.

- P14c: pantry props in the P13f style (`counter` with sink / microwave / kettle / plain items and left-right joins; `gas` = squat red-orange LPG cylinder with white band, brass valve, dented foot), TILE floor in the pantry.
  Effects (`ui/gas-blast.js`): leak = white jet then blue-orange flame after 0.3 s with 1 px shake and the red warning marker; blast = white flash, ~26 px rolling fireball with 5-7 blobs, mushroom smoke (20 puffs, 4-5 s),
  dust ring to 72 px, 30 sparks, 6 metal + 4 counter chunks, burning debris, radius-5 warm fog light (0.5 s), heavy shake, ~10 px scorch with soot streaks; fire patch = 3 flame frames x 3 intensity levels, embers, flicker light.

---
← Back to [PLAN.md](../PLAN.md)
