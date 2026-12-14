// Title key art: a small procedural pixel night skyline with the tower (lit windows) in front. Drawn once into a
// static layer; only the window layer is redrawn (4 Hz, a few windows toggle) so the idle animation stays cheap.
import { makeCanvas } from './pixel/canvas.js';

export const SKY_W = 192;
export const SKY_H = 108;
export const TOWER_X = 98;
export const TOWER_CX = TOWER_X + 22; // art-px centre of the tower (screens.js places it on screen)
const WIN_W = 3;
const WIN_H = 3;
const SKY = ['#0b1018', '#0e1520', '#121b29', '#172335', '#1d2c42']; // top -> horizon bands
const MIST = '#26384f';

/** Small seeded PRNG (mulberry32): deterministic art per seed. */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Window grid of a building rect: [{ x, y, lit, flicker }]; pure and deterministic (tested). */
export function makeWindows(rect, rnd, litChance = 0.55, flickerChance = 0.18) {
  const out = [];
  for (let y = rect.y + 4; y + WIN_H <= rect.y + rect.h - 3; y += 6) {
    for (let x = rect.x + 3; x + WIN_W <= rect.x + rect.w - 2; x += 6) {
      out.push({ x, y, lit: rnd() < litChance, flicker: rnd() < flickerChance });
    }
  }
  return out;
}

/** Skyline plan: far buildings + the tower, all as rects. Pure. */
export function planSkyline(seed = 7) {
  const rnd = seededRandom(seed);
  const ground = SKY_H - 8;
  const far = [];
  for (let x = -4; x < SKY_W; ) {
    const w = 12 + Math.floor(rnd() * 16);
    const h = 18 + Math.floor(rnd() * 40);
    far.push({ x, y: ground - h, w, h });
    x += w + 1 + Math.floor(rnd() * 3);
  }
  const tower = { x: TOWER_X, y: 14, w: 44, h: ground - 14 };
  const stars = Array.from({ length: 40 }, () => ({ x: Math.floor(rnd() * SKY_W), y: Math.floor(rnd() * 46) }));
  const farWindows = far.flatMap((r) => makeWindows(r, rnd, 0.3, 0.1));
  const towerWindows = makeWindows(tower, rnd, 0.62, 0.22);
  return { ground, far, tower, stars, farWindows, towerWindows };
}

function drawStatic(g, plan) {
  const band = Math.ceil(plan.ground / SKY.length);
  SKY.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * band, SKY_W, band + 1); });
  g.fillStyle = '#5a6c86';
  for (const s of plan.stars) g.fillRect(s.x, s.y, 1, 1);
  g.fillStyle = '#c9d6ea';
  for (let i = 0; i < plan.stars.length; i += 7) g.fillRect(plan.stars[i].x, plan.stars[i].y, 1, 1);
  for (const r of plan.far) {
    g.fillStyle = '#0f1722';
    g.fillRect(r.x, r.y, r.w, r.h);
    g.fillStyle = '#16212f';
    g.fillRect(r.x, r.y, r.w, 1);
  }
  const t = plan.tower;
  g.fillStyle = '#080b10';
  g.fillRect(t.x - 1, t.y - 1, t.w + 2, t.h + 1);
  g.fillStyle = '#141c28';
  g.fillRect(t.x, t.y, t.w, t.h);
  g.fillStyle = '#1e2a3a';
  g.fillRect(t.x, t.y, t.w, 1);
  g.fillRect(t.x, t.y, 1, t.h);
  g.fillStyle = '#080b10'; // roof crown + antenna
  g.fillRect(t.x + 14, t.y - 5, 16, 5);
  g.fillRect(t.x + 21, t.y - 14, 2, 9);
  g.fillStyle = '#e04a3a';
  g.fillRect(t.x + 21, t.y - 15, 2, 1);
  g.fillStyle = '#10161f'; // floor bands (5 floors)
  const fh = Math.floor(t.h / 5);
  for (let i = 1; i < 5; i++) g.fillRect(t.x, t.y + i * fh, t.w, 1);
  g.fillStyle = MIST;
  g.fillRect(0, plan.ground, SKY_W, SKY_H - plan.ground);
  g.fillStyle = '#0a0e14';
  g.fillRect(0, plan.ground + 2, SKY_W, SKY_H);
  g.fillStyle = '#f2b33d'; // entrance light
  g.fillRect(t.x + 20, plan.ground - 4, 4, 4);
}

function drawWindows(g, list, dim, tick) {
  for (const w of list) {
    const on = w.flicker && (tick + w.x * 3 + w.y) % 7 === 0 ? !w.lit : w.lit;
    if (!on) continue;
    g.fillStyle = dim ? '#8a6a2a' : '#f2b33d';
    g.fillRect(w.x, w.y, WIN_W, WIN_H);
    if (!dim) {
      g.fillStyle = '#ffe9a8';
      g.fillRect(w.x, w.y, WIN_W, 1);
    }
  }
}

/** Rain updates at 20 Hz, window lights at 4 Hz. */
export function createSkyline(seed = 7) {
  const plan = planSkyline(seed);
  const stat = makeCanvas(SKY_W, SKY_H);
  drawStatic(stat.g, plan);
  const out = makeCanvas(SKY_W, SKY_H);
  let lastStep = -1;
  const rain = !globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function paint(frame) {
    const step = Math.floor(frame / 5);
    const g = out.g;
    g.drawImage(stat.canvas, 0, 0);
    drawWindows(g, plan.farWindows, true, step);
    drawWindows(g, plan.towerWindows, false, step);
    if (rain) {
      g.fillStyle = 'rgba(143,206,235,.24)';
      for (let i = 0; i < 86; i++) {
        const x = (i * 73 + frame) % SKY_W;
        const y = (i * i * 17 + frame * (3 + i % 3)) % SKY_H;
        g.fillRect(x, y, 1, 2);
        g.fillRect(x + 1, y + 2, 1, 1);
      }
    }
  }
  paint(0);
  return {
    canvas: out.canvas,
    plan,
    tick(nowMs) {
      const step = Math.floor(nowMs / 50);
      if (step === lastStep) return;
      lastStep = step;
      paint(step);
    },
  };
}
