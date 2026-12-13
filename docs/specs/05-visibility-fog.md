# Visibility & fog

## Visibility & fog (`visibility.js`)
- `computeVisible(grid, viewers, out:Uint8Array)`: viewers = `[{x,y,angle,radius,coneRadius,coneHalfAngle}]`.
  Player: 360° radius 7 tiles + flashlight cone 60° (half 30°) radius 14 tiles. Mates: 360° radius 5 tiles + cone 50° radius 10.
  Use recursive symmetric shadowcasting (8 octants) per viewer, then filter by radius/cone. Wall tiles adjacent to a visible floor tile are visible (so walls render).
- `out` value = brightness 0..255 (falloff by distance: 255 at center → ~90 at edge). Explored array marks any tile ever visible.
- Enemies are only rendered (and on minimap) if their tile is visible.

## Fog (`fog.js`) — "sương mù"
1. Low-res canvas sized MAP_W×MAP_H; per tile alpha: visible → `1 - brightness/255*0.95`, explored-not-visible → 0.78, unexplored → 1.0. Draw scaled to world with `imageSmoothingEnabled = true` → soft edges.
2. Mist layer: 2–3 large semi-transparent noise blobs (pre-rendered radial gradients) drifting slowly over the world, alpha 0.08–0.15, drawn above the fog only inside the lit area (so the fog visibly moves).
3. Vignette around screen edges.

> Art style note: fog must use the pixel pipeline in [09 — Art style](09-art-style.md) (low-res, dithered edges) instead of a smooth upscaled blur.

## Implementation notes
- Shadowcasting is the classic recursive 8-octant version (not strictly symmetric); viewers use world px x/y, radius/coneRadius in tiles. Cone is 60 deg (player) / 50 deg (mates, `MATE_VIEW`), brightness also falls off toward the cone edge. Walls adjacent (8-neighbour) to a visible non-blocking tile get 90% of its brightness.
- `visible`/`explored` are refreshed every update step (`refreshVisibility`) and on createGame/setFloor; `isTileVisible`, `isActorVisible` (SWAT always visible) live in game-state.js.
- Fog (`ui/fog.js`): per-tile 16x16 cells cached by 4 corner darkness levels (9 levels, bilinear + Bayer 4x4), drawn to a layer canvas then composited; solid tiles replace (clear + draw) their cap/face area. Fully unexplored cells are solid #07080a.
- Mist is drawn under the fog (so it is masked by darkness for free) as 3 pre-rendered dithered blobs tiled and drifting; vignette is a pre-rendered dithered stepped overlay rebuilt on resize.
- Tracers/particles of enemies are only drawn when their tile is visible; player and SWAT are drawn even in the dark. Fog also dims the player sprite slightly.
- P12: `refreshVisibility` does nothing once the player is dead, so the last visibility snapshot stays on screen on the game-over screen (previously nothing was visible because no viewers remained).

---
← Back to [PLAN.md](../PLAN.md)
