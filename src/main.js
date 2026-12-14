// Bootstrap: canvas sizing, fixed-step loop, FPS counter, wiring core <-> ui.
// The playfield is the whole window; the Tactical HUD (canvas, see ui/hud.js) is drawn over it.
import { FIXED_DT, FLOORS, MAX_STEPS_PER_FRAME } from './core/constants.js';
import { statsOf } from './core/weapons.js';
import { createGame, fadeAlpha, setFloor, update } from './core/game-state.js';
import { worldToTile } from './core/grid.js';
import { createInput, debugAction } from './ui/input.js';
import { createHud } from './ui/hud.js';
import { createMinimap } from './ui/minimap.js';
import { createAudio } from './services/audio.js';
import { createScreens } from './ui/screens.js';
import { createTouchControls } from './ui/touch-controls.js';
import { floorKindLabel, introObjective } from './ui/hud-format.js';
import { createRenderer, pixelScale, setPixelScaleOverride } from './ui/renderer.js';
import { applyColorblind, installCssVars } from './ui/theme.js';
import { createSettings } from './services/settings.js';
import { progressStore } from './services/progress.js';
import { createHistory } from './services/history.js';
import { createHaptics, hitsPlayer } from './ui/haptics.js';
import { captureFloorEntry, restoreFloorEntry } from './core/floor-snapshot.js';
import { createFloorTimes, recordFloorTimes } from './ui/results.js';
import { enemiesRemaining } from './core/state-queries.js';
import { computeHudLayout, rendererBounds } from './ui/hud-layout.js';
import {
  arcExclusions, createFeedback, damageArcs, killFeedLines, markerOf, onEvents as feedbackEvents, resetFeedback, setShakeEnabled, shakeOffset, tick as feedbackTick, vignetteAlpha,
} from './ui/feedback.js';
import { drawDamageArcs, drawHitMarker, drawVignette } from './ui/feedback-draw.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const fpsEl = document.getElementById('fps');
const debugEl = document.getElementById('debug');
const safeProbe = document.getElementById('safe-probe');
installCssVars(document.documentElement);
// Test frames must never replace the player's local settings or run.
const fixture = window.parent !== window && new URLSearchParams(location.search).has('fixture');
let storage = null;
try { storage = fixture ? sessionStorage : localStorage; } catch { /* Storage blocked */ }
const settings = createSettings(storage);
const historyLog = createHistory(storage);
const renderer = createRenderer(ctx);
const audio = createAudio({ volume: settings.value('volume'), muted: settings.value('muted'), persist: false }); // settings own persistence
const haptics = createHaptics({ enabled: () => settings.value('haptics') });
const minimap = createMinimap(document.createElement('canvas')); // offscreen; the HUD blits it into its minimap plate
const hud = createHud(document.getElementById('hud-canvas'), minimap);
const feedback = createFeedback(); // combat feedback state (P13b); P13c wires setShakeEnabled(feedback, on) to the settings screen
let hudLayout = null;
const debugEnabled = new URLSearchParams(location.search).get('debug') === '1';
let debugOn = debugEnabled;
debugEl.hidden = !debugOn;

const view = { w: 0, h: 0 };
let hudBounds = { safe: null, reserve: null }; // CSS px: area between the HUD plates + touch-button box (intel arrows)
let layoutTouch = false;
const camera = { x: 0, y: 0, zoom: 1 };
const inputCtl = createInput(canvas, camera, () => settings.value('bindings'));

let game = null;
let ui = 'title'; // title | playing | paused | over
let overTimer = 0; // real seconds since the game ended (screen shows after a short delay)
let introFloor = -1;
const OVER_DELAY = { gameOver: 1.2, victory: 0.6 };

let floorEntry = null; // team snapshot taken when the current floor was entered (pause menu: restart floor)
let floorTimes = createFloorTimes();
const progress = progressStore(debugEnabled ? 'c8bit.debug.progress' : 'c8bit.progress', storage);
let savedRun = progress.load();
let lastSave = 0;

function saveRun() {
  if (game.debugUsed || game.phase !== 'playing') return;
  lastSave = game.stats.timeSec;
  if (!progress.save(game, floorEntry, floorTimes)) {
    game.messages.push({ text: 'KHÔNG LƯU ĐƯỢC VÁN', ttl: 3 });
  }
}

const screens = createScreens({
  intro: document.getElementById('game-intro'),
  credit: document.querySelector('.title-credit'),
  settings,
  history: historyLog.data,
  savedFloor: () => savedRun ? savedRun.game.floorIndex + 1 : 0,
  onContinue() {
    audio.unlock();
    game = savedRun.game;
    floorEntry = savedRun.entry;
    floorTimes = savedRun.times;
    lastSave = game.stats.timeSec;
    savedRun = null;
    introFloor = game.floorIndex;
    overTimer = 0;
    resetFeedback(feedback);
    renderer.resetFloorFx();
    camera.x = game.player.x;
    camera.y = game.player.y;
    touch.reset();
    ui = 'paused';
    resumeGame();
    if (window.matchMedia('(pointer: coarse)').matches) void enterMobileView(game);
  },
  onStart() {
    startGame();
    savedRun = null;
    if (window.matchMedia('(pointer: coarse)').matches) void enterMobileView(game);
  },
  onResume: resumeGame,
  onRestart: startGame,
  onRestartFloor: restartFloor,
  onMenu: toMenu,
  floorTimes: () => floorTimes,
});
const touch = createTouchControls({ root: document.body, input: inputCtl.input, onPause: togglePause, haptics });
const NO_STORAGE = { getItem: () => null, setItem: () => {} }; // feedback.js persists its own key; settings.js owns it now

/** Apply one setting live (key = null: apply everything, used at startup and on reset). */
function applySetting(cur, key) {
  const all = key === null || key === undefined;
  const on = (k) => all || key === k;
  if (on('volume')) audio.setVolume(cur.volume);
  if (on('muted')) audio.setMuted(cur.muted);
  if (on('shake')) setShakeEnabled(feedback, cur.shake, NO_STORAGE);
  if (on('colorblind')) applyColorblind(cur.colorblind, document.documentElement);
  if (on('fps')) updateFpsVisible();
  if (on('touch')) touch.setMode(cur.touch);
  if (on('sensitivity')) touch.setSensitivity(cur.sensitivity / 100);
  if (key === 'buttonSize' || key === 'buttonOffset') relayout();
  if (on('scale')) {
    setPixelScaleOverride(cur.scale === 'auto' ? 0 : cur.scale);
    if (view.w) resize();
  }
}
settings.subscribe(applySetting);

function restartFloor() {
  if (!floorEntry) return startGame();
  restoreFloorEntry(game, floorEntry);
  saveRun();
  resetFeedback(feedback);
  renderer.resetFloorFx();
  renderer.updateCamera(camera, view, game, inputCtl.input, 0, true);
  introFloor = -1; // show the floor card again
  resumeGame();
}

// Keep requestFullscreen in the Start click. Never delay gameplay on browser permissions.
async function enterMobileView(session) {
  try {
    if (!document.fullscreenElement && document.fullscreenEnabled) {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    }
  } catch {
    // Some installed apps may still allow orientation lock.
  }
  if (game !== session || ui === 'title') return;
  try {
    if (screen.orientation?.lock) {
      await screen.orientation.lock('landscape');
      return;
    }
  } catch {
    // The browser or device can require manual rotation.
  }
  if (game === session && ui === 'playing' && window.innerHeight > window.innerWidth) {
    session.messages.push({ text: 'XOAY NGANG ĐIỆN THOẠI', ttl: 4 });
  }
}

function releaseOrientation() {
  try { screen.orientation?.unlock?.(); } catch { /* unsupported in some browsers */ }
}

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) releaseOrientation();
});

function startGame() {
  audio.unlock();
  newGame();
  saveRun();
  inputCtl.reset();
  touch.reset();
  ui = 'playing';
  overTimer = 0;
  introFloor = -1;
  screens.hide();
  touch.setVisible(true);
}

function toMenu() {
  releaseOrientation();
  savedRun = progress.load();
  ui = 'title';
  inputCtl.reset();
  touch.setVisible(false);
  screens.hideIntro();
  screens.show('title');
}

function pauseGame() {
  if (ui !== 'playing') return;
  saveRun();
  ui = 'paused';
  inputCtl.reset();
  touch.setVisible(false);
  screens.show('pause', game);
}

function resumeGame() {
  if (ui !== 'paused') return;
  ui = 'playing';
  inputCtl.reset();
  screens.hide();
  touch.setVisible(true);
  last = 0; // avoid a big dt after the pause
}

function togglePause() {
  if (ui === 'playing') pauseGame();
  else if (ui === 'paused') resumeGame();
}

/** Show the end screen a moment after the phase changes; show the floor intro on a floor change. */
function updateUiState(dt) {
  if (ui !== 'playing') return;
  if (game.phase === 'gameOver' || game.phase === 'victory') {
    overTimer += dt;
    if (overTimer >= OVER_DELAY[game.phase]) {
      ui = 'over';
      touch.setVisible(false);
      screens.show(game.phase, game);
    }
    return;
  }
  if (game.floorIndex !== introFloor) {
    introFloor = game.floorIndex;
    const archive = game.campaign === 'archive';
    screens.floorIntro(`TẦNG ${game.floorIndex + 1} — ${archive ? 'KHO DỮ LIỆU' : floorKindLabel(game.floor.kind)}`,
      archive ? 'LẤY HỒ SƠ XANH VÀ DỌN TẦNG' : introObjective(enemiesRemaining(game), game.floor.hostageSpawns?.length ?? 0));
  }
}

function randomSeed() {
  return Math.floor(Math.random() * 0x7fffffff);
}

function newGame() {
  game = createGame(randomSeed(), settings.value('difficulty'), settings.value('campaign'));
  floorEntry = captureFloorEntry(game);
  floorTimes = createFloorTimes();
  resetFeedback(feedback);
  camera.x = game.player.x;
  camera.y = game.player.y;
}

function jumpToFloor(i) {
  setFloor(game, i);
  floorTimes = createFloorTimes(i, game.stats.timeSec);
  floorEntry = captureFloorEntry(game);
  resetFeedback(feedback);
  renderer.resetFloorFx();
  introFloor = -1;
  renderer.updateCamera(camera, view, game, inputCtl.input, 0, true);
}

function updateFpsVisible() {
  fpsEl.hidden = !(debugOn || settings.value('fps'));
}

function toggleDebug() {
  debugOn = !debugOn;
  debugEl.hidden = !debugOn;
  updateFpsVisible();
}

function updateDebug() {
  if (!debugOn) return;
  const f = game.floor;
  const kind = f.kind === 'lobby' ? 'lobby' : `office/${f.layout}`;
  const tx = worldToTile(game.player.x);
  const ty = worldToTile(game.player.y);
  const w = game.player.weapon;
  const ammo = w.reloadTimer > 0 ? 'RELOADING' : `${w.mag}/${w.reserve}`;
  debugEl.textContent =
    `seed ${game.seed}  floor ${game.floorIndex + 1}  ${kind}  tile ${tx},${ty}\n` +
    `${statsOf(w).name.toUpperCase()}  ${ammo}  HP ${game.player.hp}  phase ${game.phase}  flash ${game.flashbangs}  frag ${game.frags}\n` +
    `kills ${game.stats.kills}  shots ${game.stats.shots}  hits ${game.stats.hits}  rescued ${game.stats.hostagesRescued}  lost ${game.stats.hostagesLost}  time ${game.stats.timeSec.toFixed(1)}s\n` +
    'WASD: move  Shift: walk  LMB: fire  R: reload  G: flash  H: frag  Q/1/2: weapon  E: door/stairs  F: team  M: mute  N: new  F1-F5: floor  `: debug';
}

/** Safe-area insets in CSS px (env(safe-area-inset-*) through the padding of #safe-probe). */
function readSafeInsets() {
  const cs = getComputedStyle(safeProbe);
  const px = (v) => parseFloat(v) || 0;
  return { t: px(cs.paddingTop), r: px(cs.paddingRight), b: px(cs.paddingBottom), l: px(cs.paddingLeft) };
}

function relayout() {
  layoutTouch = touch.isEnabled();
  view.touch = layoutTouch;
  const { buttonSize, buttonOffset } = settings.get();
  const layout = computeHudLayout({ w: window.innerWidth, h: window.innerHeight, touch: layoutTouch, safe: readSafeInsets(), floors: FLOORS, buttonSize, buttonOffset });
  minimap.setScale(layout.tile);
  hud.resize(layout);
  hudBounds = rendererBounds(layout);
  hudLayout = layout;
  view.padBottom = layout.bandCss;
  const root = document.documentElement.style;
  const columns = layout.touch?.columns;
  root.setProperty('--band-h', `${columns ? window.innerHeight - layout.inner.y1 : layout.bandCss}px`);
  root.setProperty('--action-columns', String(columns ?? 2));
  root.setProperty('--action-top', columns ? '6px' : '66px');
  const offset = layout.touch?.offset ?? 0;
  root.setProperty('--button-offset', offset + 'px');
  root.setProperty('--button-scale', String(layout.touch?.factor ?? 1));
  root.setProperty('--pause-right', (offset + (columns ? layout.touch.buttons.w + 12 : 6)) + 'px');
  root.setProperty('--hud-top', `${(layout.objective.y + layout.objective.h + 4) * layout.u}px`);
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.w = window.innerWidth;
  view.h = Math.max(100, window.innerHeight); // full-screen playfield; the HUD plates float over it
  canvas.width = Math.round(view.w * dpr);
  canvas.height = Math.round(view.h * dpr);
  canvas.style.width = `${view.w}px`;
  canvas.style.height = `${view.h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  relayout();
  camera.zoom = pixelScale(view.w, view.h, view.touch) / 2;
}
window.addEventListener('resize', resize);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === '`' && debugEnabled) toggleDebug();
  else if (k === 'escape' || k === 'p') togglePause();
  else if (k === 'm') {
    const off = audio.toggleMute();
    settings.set('muted', off);
    game.messages.push({ text: `ÂM THANH: ${off ? 'TẮT' : 'BẬT'}`, ttl: 2 });
  }
  else {
    const action = debugAction(k, debugOn, ui, game);
    if (action === null) return;
    e.preventDefault();
    if (action === 'new') startGame();
    else jumpToFloor(action);
  }
});

function step(dt) {
  const previousPhase = game.phase;
  update(game, dt, inputCtl.input);
  inputCtl.consumeEdges();
  recordFloorTimes(floorTimes, game.events, game.stats.timeSec);
  if (game.events.some((e) => e.type === 'nextFloor')) floorEntry = captureFloorEntry(game);
  if (hitsPlayer(game.events)) haptics.damage();
  renderer.onEvents(game.events, game);
  audio.play(game.events, game);
  feedbackEvents(feedback, game.events, game);
  if (game.events.some((e) => e.type === 'nextFloor')) renderer.updateCamera(camera, view, game, inputCtl.input, 0, true);
  game.events.length = 0;
  if (!game.debugUsed && (game.phase === 'victory' || game.phase === 'gameOver')) {
    if (previousPhase !== game.phase) {
      progress.clear();
      if (!debugEnabled) historyLog.finish(game);
    }
  } else if ((previousPhase === 'transition' && game.phase === 'playing') || game.stats.timeSec - lastSave >= 10) saveRun();
}

function drawFade(alpha) {
  if (alpha <= 0) return;
  ctx.fillStyle = `rgba(0,0,0,${alpha.toFixed(3)})`;
  ctx.fillRect(0, 0, view.w, view.h);
}

/** Screen-space feedback over the world (unshaken): damage arcs, hit/kill marker, low-HP vignette. */
function drawFeedback(reticle, scale) {
  const L = hudLayout;
  drawVignette(ctx, view.w, view.h, game.phase === 'gameOver' ? 0 : vignetteAlpha(game.player.hp, feedback.t), L.u);
  drawDamageArcs(ctx, damageArcs(feedback, game.player), hudBounds.safe, L.u, arcExclusions(L));
  if (reticle?.inside) drawHitMarker(ctx, Math.floor(reticle.sx / scale) * scale, Math.floor(reticle.sy / scale) * scale, markerOf(feedback), scale);
}

function render(dt) {
  audio.archiveAmbience(ui === 'playing' && game.campaign === 'archive');
  if (touch.isEnabled() !== layoutTouch) relayout();
  renderer.updateCamera(camera, view, game, inputCtl.input, dt);
  feedbackTick(feedback, dt, game);
  const reticle = touch.reticle(game, camera);
  const mouse = reticle || inputCtl.mouse;
  renderer.render(view, game, camera, { mouse, dt, touch: touch.isEnabled(), hud: hudBounds, shake: shakeOffset(feedback) });
  drawFeedback(mouse, pixelScale(view.w, view.h, view.touch));
  drawFade(fadeAlpha(game));
  hud.update(game, dt, performance.now() / 1000, killFeedLines(feedback));
  screens.tick(performance.now());
  updateDebug();
  updateUiState(dt);
}

// Fixed-step loop with accumulator
let last = 0;
let acc = 0;
let fpsFrames = 0;
let fpsTime = 0;
let running = true;

function frame(now) {
  if (!running) return;
  const elapsed = last ? Math.min((now - last) / 1000, 0.25) : 0;
  last = now;
  acc += elapsed;

  let steps = 0;
  if (ui === 'title' || ui === 'paused') acc = 0; // frozen: only render
  while ((ui === 'playing' || ui === 'over') && acc >= FIXED_DT && steps < MAX_STEPS_PER_FRAME) {
    inputCtl.sample(); // refresh aim from the latest camera/mouse before each step
    touch.apply(game, camera);
    step(FIXED_DT);
    acc -= FIXED_DT;
    steps++;
  }
  if (steps === MAX_STEPS_PER_FRAME) acc = 0; // drop backlog

  render(elapsed);

  fpsFrames++;
  fpsTime += elapsed;
  if (fpsTime >= 0.5) {
    fpsEl.textContent = `${Math.round(fpsFrames / fpsTime)} FPS`;
    fpsFrames = 0;
    fpsTime = 0;
  }
  requestAnimationFrame(frame);
}

window.addEventListener('pagehide', () => { if (ui === 'playing') saveRun(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) audio.archiveAmbience(false);
  if (document.hidden) pauseGame();
  running = !document.hidden;
  if (running) {
    last = 0;
    acc = 0;
    requestAnimationFrame(frame);
  }
});

resize();
applySetting(settings.get(), null);
newGame(); // backdrop for the title screen; a fresh game starts on BẮT ĐẦU
screens.show('title');
touch.setVisible(false);
requestAnimationFrame(frame);

if (!fixture && 'serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
    .then(() => navigator.serviceWorker.ready)
    .then(() => {
      const label = document.createElement('small');
      label.textContent = 'Có thể chơi ngoại tuyến';
      document.querySelector('.title-credit')?.append(label);
    })
    .catch(() => { /* online-only play is still available */ });
}

