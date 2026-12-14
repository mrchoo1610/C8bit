# UI upgrade (P13)

**Start condition:** P12 is done. That means the core game is stable: all tests pass, 5 floors are playable to victory,
there are no known gameplay bugs, and balance is tuned. P13 changes only presentation (`src/ui/`, `src/services/`,
`index.html`, CSS). It does not change rules in `src/core/` except for small read-only helpers the UI needs.

**Status:** scope confirmed with the user (2026-12-11): **Tactical HUD** style, all four groups (sections 1–5); mobile
polish (section 6) is folded into P13a and P13c. Built in four sub-phases, each reviewed before the next:

| Sub-phase | Sections | Content |
|---|---|---|
| P13a ✅ | 0, 1, 2, 6 (HUD part) | design tokens, bitmap font, tactical HUD layout, minimap frame, team cards, ammo/reload |
| P13b ✅ | 3 | hit/kill markers, damage direction, screen shake, kill feed, low-HP vignette |
| P13c ✅ | 5, 6 (touch part) | title/pause/settings/help, floor intro, results with stars, touch restyle, haptics, safe areas |
| P13d ✅ | 4 | door swing, reload/flinch frames, muzzle light, casings/dust |

## 0. Design system — "Tactical HUD"
Military heads-up display look: thin 1 px lines, corner brackets, translucent dark plates, amber text. Consistency over
decoration.
- **Palette (tokens in `src/ui/theme.js` + CSS custom properties):**
  - `--hud-bg` rgba(10,14,12,0.72) plate; `--hud-line` #3d4a3f; `--hud-text` #e8e2c8;
  - `--amber` #f2b33d (primary info / selected); `--amber-dim` #8a6a2a;
  - `--danger` #e04a3a (enemies, damage, low HP); `--safe` #6fcf6a (cleared, healthy);
  - `--team` #5fb4e8 (mates, friendly markers); `--muted` #7d8578.
  - Colorblind mode (P13c) swaps danger/safe to orange #ff8a1f / blue #3d8bff.
- **Typography:** one bitmap font (section 1) at 1× / 2× integer scale only; labels uppercase; numbers tabular.
- **Spacing:** multiples of 4 px; plates have 1 px `--hud-line` border plus 4 px L-shaped corner brackets in `--amber-dim`.
- **Layout (desktop):** the full-width bottom bar is replaced by corner clusters so the playfield is larger.
  The minimap stays **at the bottom (centre)**, as the user asked at the start.
  - Top-left: floor/zone label `⌜ F3 · VĂN PHÒNG ⌝`, objective line (`ĐỊCH 3 · CON TIN 1/2`).
  - Top-right: kill feed (P13b) and messages/callouts.
  - Bottom-left: player plate: HP bar segments, weapon name, magazine graphic, reserve ammo, flashbang pips.
  - Bottom-centre: framed minimap with floor stack 1–5 beside it.
  - Bottom-right: team cards (portrait, HP, mode icon).
  - Mobile portrait 375×812: plates shrink to 1× font, minimap 128 px; the bottom area keeps a fixed reserved height so
    touch sticks never cover plates. Landscape: plates move to the corners, minimap 96 px.
- **Motion:** state changes ease over 120–200 ms (HP bar drains with a lighter "lost" segment; numbers tick).


## 1. Pixel typography
- Built-in bitmap font: 5×7 glyphs including Vietnamese diacritics (`ă â đ ê ô ơ ư` plus 5 tone marks), drawn in canvas.
  It replaces the monospace fallback in HUD, messages and screens.
- Text has a 1 px dark outline/shadow so it stays readable over fog.

## 2. HUD redesign
- Pixel icons instead of text labels: heart (HP), bullet (ammo), flashbang, skull (kills), hostage, team helmets.
- Integer-scaled minimap with a frame, a compass N marker, a pulsing objective (stairs) marker and a floor stack (1–5)
  showing which floors are cleared.
- Team cards show a mini sprite portrait for each mate (taken from the sprite sheet), an HP bar and the mode icon.
- Ammo display shows a magazine graphic that empties shot by shot. A reload progress ring is drawn at the crosshair.

## 3. Combat feedback
- Hit marker on the crosshair when a shot hits, and a different marker for a kill.
- Directional damage indicator: a red arc on the screen edge pointing to the shooter.
- Screen shake on own shots (small), on hits taken (medium) and on flashbangs. A setting turns it off.
- Kill feed in the top-right: "ALPHA-2 ✕ TERRORIST" and similar. It fades out.
- A low-HP vignette that pulses red under 30 HP.

## 4. Animation and lighting polish
- Doors swing open over 3 frames instead of popping open.
- Reload animation frames (mag drop) and a hit flinch frame on actors.
- Muzzle flash lights up nearby tiles for 1 frame (brightens fog locally). A subtle flicker on the flashlight cone.
- Shell casings and dust particles that settle on the floor (capped count).

## 5. Menus and flow
- Title screen with pixel-art key art of the building at night, plus menu items PLAY / HƯỚNG DẪN / CÀI ĐẶT.
- Pause menu (Esc/P): resume, restart floor, settings, quit to title.
- Settings, persisted in localStorage:
  - volume;
  - screen shake on/off;
  - pixel scale override;
  - show FPS;
  - key rebinding (optional);
  - colorblind-friendly palette for the red/green markers.
- Floor intro card: "TẦNG 3 — VĂN PHÒNG" with an objective line, for 1.5 s.
- Victory and defeat screens: stat breakdown with per-floor time, accuracy and a star rating. A replay button.

## 6. Mobile UI
- Touch controls restyled in pixel art: joystick rings, icon buttons, haptic feedback (`navigator.vibrate`) where supported.
- A layout pass for landscape phones. Respect safe-area insets (`env(safe-area-inset-*)`).

## 7. Done when
- Every item is either confirmed and built, or explicitly dropped by the user.
- 60 fps holds on a laptop and touch remains responsive on mobile. There are no console errors and all tests are green.
- Screenshots are checked at desktop and 375×812.

## Implementation notes
### P13a (design system + Tactical HUD) — done
- **Files:** `src/ui/theme.js` (tokens, `installCssVars`, `hudUnit`, `snap`), `src/ui/pixel/font-data.js` + `font.js` (5x7 bitmap font), `src/ui/pixel/icons.js`, `src/ui/hud-layout.js` (pure layout), `src/ui/hud-draw.js` (plates/clusters), `src/ui/hud.js` (state -> canvas). Tests: `tests/ui/font.test.js`, `theme.test.js`, `hud-layout.test.js` (+ new cases in `hud-format`/`ui-math` tests).
- **HUD = one canvas** (`#hud-canvas`) drawn in HUD pixels; CSS scales it by an integer unit `u` (2 on desktop, 1 on phones/small windows, `hudUnit`). Redrawn when a shown value changes or at 15 Hz (blink/pulse/"lost" HP segment). `main.js` computes the layout on resize (and when touch is first detected) and passes `--band-h` / `--hud-top` to CSS.
- **Font:** glyphs are data in code; Vietnamese letters are composed (vowel mark + tone + dot-below pixels above/below a base glyph; Đ, Ơ, Ư are own/wider glyphs). `drawText` y = top of the capitals; marks use 4 rows above, dot-below 2 rows under. Lower case is uppercased. Strings are cached per (text, scale, colour, outline) on offscreen canvases. Unknown chars draw a hollow box. **DOM screens (title/pause/end, floor intro) keep DOM text** and are not converted yet (simplest; P13c restyles them with the tokens). The in-canvas text now using the font: HUD, messages, room-name debug overlay. The 3x5 digits above teammate silhouettes stay as they are (they are art-pixel sized).
- **Tokens vs colours:** HUD, `hpColor`, minimap marker colours (team/danger/safe/hostage) and the reload ring use tokens. World/sprite palettes (`pixel/palette.js`, tile colours, intel silhouette red `#ff4a4a`) are unchanged on purpose.
- **Playfield:** full window (`view.h = innerHeight`). `view.padBottom` (= HUD band height) lets the camera scroll that far past the bottom map edge so the player never sits under the plates.
- **Layout (HUD px):** objective plate 136x36 top-left; player plate 100x52 bottom-left; minimap plate (map + 4 px border) with the compass N on its top border, floor stack 20 px wide to its right; team plate 80x52 bottom-right; messages top-right (right-aligned, outlined, no plate, 3 lines, fade). Touch: pause + buttons stay top-right (CSS), messages sit between the objective plate and the pause button, `.touch` ends above the band.
- **Minimap scale** — Use 2 px/tile on desktop and landscape phones. Portrait phones use 3 px/tile at a usable width of at least 368 px, otherwise 2 px/tile. Floor indicators stay below the portrait map. The offscreen canvas is blitted 1:1 into the HUD. A pulsing square marks the stairs on a cleared floor. Messages wrap to fit the space between the objective and pause button.
- **Magazine:** one pip per round (2 rows for 30), spent from the end; red when <= 25%, grey while reloading, "NẠP ĐẠN" blinks in the weapon row. Reload ring: amber arc around the crosshair (renderer, radius 8 art px).
- **Team cards:** head crop 12x12 from the SWAT sheet (`PORTRAIT` in `hud.js`), name, HP bar, mode icon (>> follow, square hold), dead = dimmed portrait + red x. The team mode applies to the whole team, so both cards show the same icon.
- **Intel arrows:** `edgeIndicator(px, py, w, h, inset, reserve, safe)` takes a safe rect (area between the plates); the renderer gets `opts.hud = { safe, reserve }` in CSS px from `rendererBounds(layout)` (the old fixed 140x270 touch box is gone).
- **Safe areas:** read through `#safe-probe` (padding = `env(safe-area-inset-*)`), fed to the layout; touch buttons/pause use `env()` in CSS.
- **Deviations / not done:** no skull/kills counter and no hostage/helmet icons in the objective line (the spec text lines are used instead); the HUD canvas is not rendered at device resolution (CSS-scaled with `image-rendering: pixelated`, so non-integer DPR gives slightly uneven pixels, same as the game buffer). Colorblind swap and settings are P13c.

### P13b (combat feedback) — done
- **Files:** `src/ui/feedback.js` (pure state: marker, arcs, shake, kill feed, vignette math, shake setting), `src/ui/feedback-draw.js` (canvas drawing + pure geometry helpers `markerPixels`, `arcRing`, `arcPixels`), `tests/ui/feedback.test.js` (12 tests). Wiring: `main.js` (`createFeedback`, `feedbackEvents` after each step, `feedbackTick` + `drawFeedback` per frame), `renderer.js` (`opts.shake` only), `hud.js` (kill feed drawn in the HUD canvas), `hud-layout.js` (new `killFeed` rect).
- **Core event payload (read-only additions):** `hit` and `kill` events now carry `shooter`/`sx`/`sy` (kill already had `by`); no rule changes.
- **Hit/kill marker:** player's shots only, enemies only (not hostages, not mates). Hit = 4 diagonal ticks, `--hud-text`, 150 ms; kill = longer 2x2-block ticks, `--danger`, 300 ms; a kill is not downgraded by a later hit. Drawn on the game canvas at the crosshair; marker pixel = the crosshair's art-pixel scale (not the HUD unit, so it matches the crosshair).
- **Damage arcs:** one per shooter (refreshed by repeated hits, follows the shooter while alive), fade over 1 s, max 6. Drawn as stepped pixels on a ring centred in the HUD safe rect (outer edge inside it), tapered at the ends; pixels that fall on the touch pause/buttons or the kill-feed rect are dropped.
- **Shake:** amplitude in art px (shot 1, hit 2, flashbang within 8 tiles 4), decays `exp(-12 dt)`, integer offsets applied only when blitting the world buffer (renderer compensates the crosshair so it stays under the cursor; HUD/overlays are not shaken). Setting: localStorage `c8bit.shake` (default on; `'0'` = off). P13c wires `setShakeEnabled(feedback, on)` (persists and stops a running shake); `feedback` is the instance created in `main.js`.
- **Kill feed:** HUD-canvas lines under the messages (right aligned, outlined), max 4 (oldest dropped), 4 s life with a 1 s fade, `ALPHA-1 ✕ KHỦNG BỐ` (team colour for SWAT names, danger for enemies, amber `CON TIN BỊ HẠ`). Rect `layout.killFeed` (164x40 HUD px max); on touch it sits left of the touch buttons. Font: `✕` added (same 5x5 cross as `×`).
- **Vignette:** 0 at >= 30 HP and when dead; `(30-hp)/30` otherwise, pulsing at 1 Hz (0.55..1 of that); six stepped red bands at the screen edges, drawn under the HUD.
- **Audio:** no new sounds; the existing `hit` recipe already plays for every hit event.
- **Deviations / known issues:** the hit-marker pixel follows the crosshair scale rather than the HUD unit; the arc ring is centred in the safe rect (not exactly on the player); the kill feed may sit over the intel edge arrows in the top-right corner.

### P13c (menus, settings, results, touch restyle) — done
- **Files:** `src/services/settings.js` (one key `c8bit.settings`, `validate`, migration from `c8bit.volume/shake/muted`, `createSettings` store with `subscribe`), `src/ui/menu-model.js` (pure nav state machine: `createMenu`, `menuStep`, wrap/skip-disabled, `navKey`), `src/ui/screens.js` (controller: selection, hover = select, click/tap, keys, floor intro), `src/ui/screen-views.js` (title, help, settings, pause, victory/defeat), `src/ui/pixel-dom.js` (bitmap text/icons in canvases, stick art), `src/ui/skyline.js` (title key art), `src/ui/results.js` (stars, par, per-floor times), `src/ui/haptics.js`, `src/core/floor-snapshot.js` (floor-entry snapshot helper). Changed: `theme.js` (mutable `THEME`, `applyColorblind`, `dangerOr/safeOr`, `withAlpha`), `touch-controls.js`, `icons.js` (+play, reload, door, swap, team, pause, star), `renderer.js` (`setPixelScaleOverride`, `resetFloorFx`, colorblind-aware intel/hp-bar colours), `audio.js` (`createAudio({volume, muted, persist:false})`, `setMuted`), `hud-draw/feedback-draw/minimap` (tokens read at draw time), `main.js` wiring, `main.css`.
- **Text approach:** DOM screens keep DOM structure (buttons, layout, focus, wrapping) but every label is drawn with the bitmap font into small canvases, one canvas per word (`ptext`) at integer scale 2 (body), 3 (headings), 5/3 (title). A selected row has a second, amber set of canvases that CSS shows under `.sel`; no CSS text, so it is crisp at any DPR and matches the HUD. Plates = CSS `.plate` (translucent bg, `--u` px line, 8 gradient layers for the amber-dim L brackets). `--u` is 2 px, 1 px under 700 px wide or in short landscape.
- **Menus:** W/S/arrows move (wrap), A/D/left/right adjust sliders/choices/toggles, Enter/Space activate, Esc back (pause: resume; help/settings: previous screen), hover selects, tap = select + activate; selected row = amber text + amber border + `▶` marker. The screens' keydown listener runs in the capture phase and stops propagation, so Esc/P do not double-toggle the pause.
- **Title:** leader portrait in a plate + a procedural 192x108 night skyline (tower with 5 floor bands, lit windows, antenna light; far buildings, stars) scaled by an integer `ceil(width/192)`; windows flicker at 4 Hz (only the window layer is repainted). Wide screens put the menu left and the tower right.
- **Restart floor** — `captureFloorEntry(state)` stores the player, living mates, roster, both consumable counts, team mode and stats on start, `nextFloor` and debug jumps. `restoreFloorEntry` restores them while preserving elapsed time. `resetFloorFx` clears old decals.
- **Settings:** volume (pixel slider, click/drag or keys), mute, shake (calls `setShakeEnabled`), pixel scale Auto/2/3/4 (`setPixelScaleOverride` then a resize), FPS, colorblind, touch Auto/On/Off (`touch.setMode`), haptics. Colorblind = `--danger` #ff8a1f / `--safe` #3d8bff (+ dim variants) written into `THEME` and the CSS variables; the HUD, minimap, feedback, intel arrows/silhouettes, actor HP bars and the "!" markers read the tokens at draw time. Other literal reds in sprites (blood, muzzle) are not touched.
- **Results:** `resultRows`, `floorTimeRows`; per-floor time is recorded in the UI from the `nextFloor`/`victory` events (`recordFloorTimes`; includes the 0.6 s fade). Stars (victory only, defeat shows the floor reached): 1 = victory; 2 = accuracy >= 40% or no hostage lost (and >= 1 rescued); 3 = no mate lost and total time <= 150 s x floors (`PAR_PER_FLOOR`). The three criteria are listed under the stars.
- **Touch:** pixel ring + bracket knob (canvas art, 112 px / 40 px), plate buttons (icon at 3x + 1x label, 60x48), pressed state, `navigator.vibrate(10)` on press and 30 ms on a hit on the player (feature-detected, honours the haptics setting), env(safe-area-inset-*) on buttons and screens, landscape 812x375 checked (settings in two columns fit without scroll).
- **Tests:** `tests/services/settings.test.js`, `tests/ui/menu-model.test.js`, `results.test.js`, `haptics.test.js` (+touchEnabled), `skyline.test.js`, `theme.test.js` (colorblind swap), `hud-format.test.js` (introObjective), `tests/core/floor-snapshot.test.js`.
- **Deviations / known issues:** key rebinding not built (optional in the spec). The 8 settings rows scroll inside the dialog on very short portrait screens. The in-game FPS counter moved to the left (below the objective plate). The intro card is `--hud` plate with the bitmap font but fades with CSS steps (not tied to the game clock, so it keeps running while paused). Icons for reload/swap/team were small hand-drawn 7x7 glyphs; redrawn in P13d.

### P13d (animation + lighting) — done
- **Files (new):** `src/ui/door-swing.js` (swing state), `src/ui/actor-fx.js` (flinch / recoil / reload frame selection), `src/ui/lights.js` (muzzle-light tiles, glow list + culling, radial dither), `src/ui/particles.js` (pool, cap 200), `src/ui/casings.js` (casing flight). **Changed:** `renderer.js` (wiring), `fog.js` (flicker, warm edge), `pixel/tiles.js` + `props/walls.js` (swing leaf), `pixel/chars/{frame-common,soldier}.js` + `pixel/sprites.js` (reload / flinch frames), `pixel/fx-sprites.js` (light sprites), `pixel/icons.js`. Tests: `door-swing`, `actor-fx`, `particles`, `lights` (new) + 3 cases in `sprites.test.js` (321 -> 345).
- **Door swing:** the `door` event starts a 150 ms swing (3 frames of 50 ms, `SWING_FRAMES`/`SWING_SEC`). Opening: grid is already DOOR_OPEN, the resting leaf is hidden and 3 intermediate leaves (`buildSwingLeafGrid`, hinge = end of the open leaf, 90 degree sweep) are drawn on the floor. Closing: the grid is already DOOR_CLOSED, the raised door mass is skipped for 150 ms and the same frames play in reverse. 12 cached 16x16 canvases (vertical/horizontal run x wood/glass x 3). The cached floor layer is never rebuilt (doors were never baked into it). A second event on the same door restarts it; floor change clears all swings.
- **Actor frames:** `anim: 'reload'` (3 frames: old mag slides out, mag drops, new lighter mag seated; also moves the support arm and dips the body on frame 1) and `anim: 'flinch'` (2 frames: head thrown back 2 px, then 1 px; body lowered 1 px). Built by the same soldier painters (`makePose` gained `reload`/`lean`); the hostage has none (falls back to idle). **Lazy + cached:** `getActionFrame(sheet, dir, anim, f)` builds a canvas on first use (mirrored dirs are flipped copies), at most 8 dirs x 5 per sheet and only for frames actually shown; the eager atlas is unchanged. Selection per frame: flinch wins, else reload while `weapon.reloadTimer > 0` (frame = `floor(progress * 3)`, `reloadFrame()`), else walk/idle. **Reload overrides walk** (legs stay neutral while the actor moves and reloads). Flinch: 120 ms after a `hit` event (any actor incl. the player; not hostages), plus 1 px knock-back along the shooter -> target axis on the hard frame. Recoil: 60 ms, 1 px opposite to the facing (sprite + its muzzle flash only; shadow and overlays stay).
- **Muzzle light:** each `shot` (player, mates and enemies) adds a light (6 slots, round robin) for 50 ms at the shooter's tile: `lightTiles()` selects tiles within 3 tiles that were **already seen** (`visible > 0` or `explored`) and in line of sight (a wall blocks); it only reads the arrays and never writes them. Drawn after the fog as an additive warm radial sprite (`lighter`), copied tile by tile, half strength on already-visible tiles. It cannot reveal enemies (actors are still gated by `isActorVisible`).
- **Flashlight:** `flickerScale(t)` = 1 +- 3 % (sum of three sines, deterministic) multiplies the brightness of visible tiles in the fog level maths, so only the soft cone edge shimmers. Soft warm edge: fog cells whose mean corner level is mid-falloff (1..5) blend their fog colour towards a dark amber (`cellRgb`, up to 55 %); cell cache keys unchanged.
- **Glows:** `buildGlows(decor, grid)` (once per floor, cached with the decor): lit desk monitors (blue), powered reception terminals (amber), EXIT doors (green). `cullGlows` keeps those that reach the buffer, max `GLOW_CAP` = 24 per frame, no allocation. Additive small dithered sprite (9-10 px radius), alpha pulse 0.88..1.0, only where the glow's tile is explored or visible.
- **Particles / casings:** one pool of 200 (`PARTICLE_CAP`), round robin so the oldest is evicted; blood, sparks, dust and chips all use it (no more per-frame array filters). Wall impact now adds 3 dust puffs (3-5 px squares, fade over 300 ms, 60 % alpha) and 3 plaster chips (1 px, gravity) besides the sparks and the bullet hole. Casings land, hop once (about 1 px, 30 % of the speed) and settle within 1 s (test-enforced); settled ones go to the existing 48-slot resting buffer.
- **Icons:** reload (clockwise arrow with head), swap (two opposing arrows with heads), team (two helmeted figures) redrawn on 7x7 in the filled style of the P13a icons.
- **Colorblind:** nothing new is red; the muzzle light is amber, glows blue/amber/green, dust grey. Muzzle flash and blood are unchanged.
- **Performance (floor 5, 1280x720, `createRenderer` driven off-screen, CPU ms per `render`, 300 frames):** idle 0.78 -> 0.73..0.82 mean (p50 0.6 -> 0.6); heavy shooting (6 shots + 6 impacts + 3 hits per frame = 360 shots/s, far above real fire) 2.2 -> 2.5 mean, p50 1.0 -> 1.3..1.6. Rare 12-25 ms outliers (both before and after) come from fog-cell canvas upload / the final blit (stage timers show the world pass at ~1 ms), not from the new code. The in-app pane throttles `requestAnimationFrame` (about 1 fps), so real fps could not be measured there.
- **Deviations / known issues:** the muzzle light sprite is centred on the shooter's tile, not the exact muzzle pixel (up to 8 px off). Reload frames override walk, so moving while reloading slides the feet. The leaf frames are drawn flat on the floor, so the first/last frame does not show the raised door mass morphing into the leaf. Dust "3-5 px" was read as particle size. A light through a doorway also lights explored tiles behind a door that is open (line of sight uses solid tiles only).

### P13 "Done when" check (section 7, 2026-12-11)
- **Every item built or explicitly dropped by the user: NOT fully met.** Key rebinding (section 5, "optional") was never built and no explicit drop is recorded; the P13a objective line has no skull / hostage / helmet icons (text used). Everything else listed in sections 0-6 is built.
- **60 fps and responsive touch:** CPU per render is 0.7-2.5 ms (budget 8 ms), but 60 fps itself could not be measured in the browser pane (rAF throttled); touch layout checked at 375x812. Treat as "likely, not measured".
- **No console errors:** fresh load, start, shoot, reload, door at desktop and 375x812: no new errors (the pane's console buffer still lists 4 old errors tagged "from an earlier page load", from a HUD edit in progress earlier in the session; the current `hud.js` is fine).
- **All tests green:** 345 / 345.
- **Screenshots at desktop and 375x812:** checked (door swing frames, muzzle light, glows, reload / flinch strips, touch icons).

---
### Follow-up (v0.2.4)

The two missing features recorded in the P13 review are now implemented. The objective panel counts team kills across floors, living teammates and current-floor rescues. Settings supports 13 remappable gameplay actions, stored in `c8bit.settings`. Arrow keys, menu navigation, pause, audio and debug shortcuts stay fixed. The help screen reads the saved bindings. Real-device frame rate and touch checks remain open in the plan.

← Back to [PLAN.md](../PLAN.md)
