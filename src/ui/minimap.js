// Minimap: explored tiles only, `scale` px per tile (integer; the HUD blits the canvas 1:1 into its pixel grid).
// Tile layer is cached and redrawn only when explored/visible/doors change; dots are drawn every frame.
import { MAP_H, MAP_W, TILE, TILE_SIZE } from '../core/constants.js';
import { isActorVisible, isEnemyRevealed, isFloorCleared } from '../core/game-state.js';
import { THEME } from './theme.js';

export const MM_SCALE = 2; // default px per tile

const PAL = {
  lobby: { floor: '#2b2f36', floorLit: '#3a3f48' },
  office: { floor: '#262b31', floorLit: '#353b43' },
  wall: '#6b737d', wallLit: '#8d96a1',
  doorClosed: '#8a6a3a', doorOpen: '#5a4527',
  cover: '#1b221b', coverLit: '#2a352a',
  elevator: '#7d8793', elevatorLit: '#a3adb9',
  stairsUp: '#2f9e5a', stairsDown: '#1f5a36',
  swatTip: '#e6f4ff',
  cloud: '#9aa0a6', cloudLit: '#c9ced3', // powder cloud (P14b): light grey
  fire: '#d9601a', fireLit: '#ff8a2a', // burning tiles (P14c): orange
  get swat() { return THEME.team; }, get terror() { return THEME.danger; }, get terrorDim() { return THEME.dangerDim; },
  get hostage() { return THEME.hostage; }, get stairsBlink() { return THEME.safe; },
};

function tileColor(tile, lit, kind) {
  switch (tile) {
    case TILE.WALL: return lit ? PAL.wallLit : PAL.wall;
    case TILE.DOOR_CLOSED: return PAL.doorClosed;
    case TILE.DOOR_OPEN: return PAL.doorOpen;
    case TILE.COVER: return lit ? PAL.coverLit : PAL.cover;
    case TILE.ELEVATOR: return lit ? PAL.elevatorLit : PAL.elevator;
    case TILE.STAIRS_UP: return PAL.stairsUp;
    case TILE.STAIRS_DOWN: return PAL.stairsDown;
    default: return lit ? PAL[kind].floorLit : PAL[kind].floor;
  }
}

/** Cheap signature of everything the tile layer depends on. */
function tileSignature(state) {
  const { explored, visible, grid } = state;
  const cm = grid.cloudMask;
  const fm = grid.fireMask;
  let h = state.floorIndex | 0;
  for (let i = 0; i < explored.length; i++) {
    if (!explored[i]) continue;
    h = (Math.imul(h, 31) + (visible[i] > 0 ? 2 : 1) + grid.cells[i] * 4 + i + (cm && cm[i] ? 100003 : 0) + (fm && fm[i] ? 200003 : 0)) | 0;
  }
  return h;
}

/** canvas: any canvas element (offscreen is fine); scale: integer px per tile. Returns { draw, setScale, canvas }. */
export function createMinimap(canvas, scale = MM_SCALE) {
  let S = scale;
  let W = MAP_W * S;
  let H = MAP_H * S;
  const g = canvas.getContext('2d');
  const layer = document.createElement('canvas');
  const lg = layer.getContext('2d');
  let lastSig = null;

  function setScale(n) {
    S = Math.max(1, Math.floor(n));
    W = MAP_W * S;
    H = MAP_H * S;
    for (const c of [canvas, layer]) { c.width = W; c.height = H; }
    g.imageSmoothingEnabled = false;
    lastSig = null;
  }
  setScale(scale);

  function redrawLayer(state) {
    lg.clearRect(0, 0, W, H);
    const kind = state.floor.kind === 'lobby' ? 'lobby' : 'office';
    const { explored, visible, grid } = state;
    for (let y = 0; y < MAP_H; y++) {
      for (let x = 0; x < MAP_W; x++) {
        const i = y * MAP_W + x;
        if (!explored[i]) continue;
        lg.fillStyle = grid.fireMask?.[i] ? (visible[i] > 0 ? PAL.fireLit : PAL.fire) : grid.cloudMask?.[i] ? (visible[i] > 0 ? PAL.cloudLit : PAL.cloud) : tileColor(grid.get(x, y), visible[i] > 0, kind);
        lg.fillRect(x * S, y * S, S, S);
      }
    }
  }

  function findTiles(state, type) {
    const out = [];
    for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) if (state.grid.get(x, y) === type) out.push({ x, y });
    return out;
  }

  function drawStairs(state, t) {
    const cleared = isFloorCleared(state);
    const blinkOn = Math.floor(t * 3) % 2 === 0;
    for (const s of findTiles(state, TILE.STAIRS_UP)) {
      if (!state.explored[s.y * MAP_W + s.x] && !cleared) continue;
      g.fillStyle = cleared && blinkOn ? PAL.stairsBlink : PAL.stairsUp;
      g.fillRect(s.x * S, s.y * S, S, S);
      if (cleared) drawPulse(s, t);
    }
  }

  /** Square ring around the stairs that grows and shrinks (objective marker once the floor is cleared). */
  function drawPulse(s, t) {
    const d = 1 + (Math.floor(t * 3) % 2);
    const x = s.x * S - d;
    const y = s.y * S - d;
    const n = S + d * 2;
    g.fillStyle = PAL.stairsBlink;
    g.fillRect(x, y, n, 1);
    g.fillRect(x, y + n - 1, n, 1);
    g.fillRect(x, y, 1, n);
    g.fillRect(x + n - 1, y, 1, n);
  }

  const px = (v) => Math.floor(v / TILE_SIZE * S);
  const dot = (wx, wy) => g.fillRect(px(wx) - (S >> 1), px(wy) - (S >> 1), S, S);

  function drawPlayer(p) {
    const x = px(p.x);
    const y = px(p.y);
    g.fillStyle = PAL.swat;
    g.fillRect(x - 1, y - 1, 3, 3);
    g.fillStyle = PAL.swatTip;
    g.fillRect(x + Math.round(Math.cos(p.angle) * 2), y + Math.round(Math.sin(p.angle) * 2), 1, 1);
  }

  function drawDots(state, t) {
    for (const m of state.intel?.lastKnown ?? []) {
      g.fillStyle = PAL.terrorDim;
      dot(m.x, m.y);
    }
    for (const h of state.hostages ?? []) {
      if (!h.alive || h.rescued || !isActorVisible(state, h)) continue;
      g.fillStyle = PAL.hostage;
      dot(h.x, h.y);
    }
    for (const a of state.actors) {
      if (!a.alive || a.role === 'player') continue;
      if (a.team === 'swat') g.fillStyle = PAL.swat;
      else if (isActorVisible(state, a)) g.fillStyle = PAL.terror;
      else if (isEnemyRevealed(state, a) && Math.floor(t * 4) % 2 === 0) g.fillStyle = PAL.terror; // intel: blinks 2 Hz
      else continue;
      dot(a.x, a.y);
    }
    if (state.player.alive) drawPlayer(state.player);
  }

  function draw(state, t = 0) {
    if (!state?.floor) return;
    const sig = tileSignature(state);
    if (sig !== lastSig) {
      redrawLayer(state);
      lastSig = sig;
    }
    g.clearRect(0, 0, W, H);
    g.drawImage(layer, 0, 0);
    drawStairs(state, t);
    drawDots(state, t);
    if (state.floor.file && !state.collected) {
      const { x, y } = state.floor.file;
      g.fillStyle = Math.floor(t * 3) % 2 ? '#50f5ef' : '#fff';
      g.fillRect(x * S - 1, y * S - 1, S + 2, S + 2);
    }
  }

  return { draw, setScale, canvas };
}
