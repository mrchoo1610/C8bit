// Canvas drawing for the Tactical HUD clusters. Everything is drawn in HUD pixels (1 px = 1 canvas px).
// Rects come from hud-layout.js; data comes from hud.js (already formatted). No game-state access here.
import { THEME } from './theme.js';
import { drawText, measureText } from './pixel/font.js';
import { drawIcon } from './pixel/icons.js';
import { FLOOR_BOX, FLOOR_GAP } from './hud-layout.js';
import { HP_SEGMENTS } from './hud-format.js';

const TONE = {
  get text() { return THEME.hudText; }, get amber() { return THEME.amber; }, get danger() { return THEME.danger; },
  get safe() { return THEME.safe; }, get muted() { return THEME.muted; }, get team() { return THEME.team; },
};
const LOST_COLOR = '#f0c8b8'; // lighter "just lost" HP segment
const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

/** Translucent plate: 1 px border + 4 px L corner brackets in amber-dim. */
export function drawPlate(g, r) {
  fill(g, THEME.hudBg, r.x, r.y, r.w, r.h);
  g.fillStyle = THEME.hudLine;
  g.fillRect(r.x, r.y, r.w, 1);
  g.fillRect(r.x, r.y + r.h - 1, r.w, 1);
  g.fillRect(r.x, r.y, 1, r.h);
  g.fillRect(r.x + r.w - 1, r.y, 1, r.h);
  g.fillStyle = THEME.amberDim;
  for (const [cx, sx] of [[r.x, 1], [r.x + r.w - 1, -1]]) {
    for (const [cy, sy] of [[r.y, 1], [r.y + r.h - 1, -1]]) {
      g.fillRect(sx > 0 ? cx : cx - 3, cy, 4, 1);
      g.fillRect(cx, sy > 0 ? cy : cy - 3, 1, 4);
    }
  }
}

/** Draw coloured text pieces one after another; returns the end x. */
function drawParts(g, parts, x, y, outline = false) {
  let cx = x;
  for (const p of parts) {
    if (p.icon) {
      drawIcon(g, p.icon, cx, y, TONE[p.tone]);
      cx += 10;
    }
    cx += drawText(g, p.text, cx, y, { color: TONE[p.tone] ?? THEME.hudText, outline }) + 1;
  }
  return cx;
}

/** Top-left: floor / zone label and the objective line. d = { floor, kind, parts }. */
export function drawObjective(g, r, d) {
  drawPlate(g, r);
  drawText(g, `${d.floor} · ${d.kind}`, r.x + 4, r.y + 8, { color: THEME.amber });
  drawParts(g, [
    { icon: 'skull', text: String(d.kills) + ' ', tone: 'text' },
    { icon: 'helmet', text: String(d.mates), tone: 'team' },
  ], r.x + r.w - 48, r.y + 8);
  drawParts(g, d.parts, r.x + 4, r.y + 20);
}

function drawHpBar(g, r, d) {
  const x0 = r.x + 14;
  const y = r.y + 8;
  const color = d.hpColor;
  for (let i = 0; i < HP_SEGMENTS; i++) {
    const c = i < d.hpSegs ? color : i < d.lostSegs ? LOST_COLOR : THEME.track;
    fill(g, c, x0 + i * 6, y, 5, 7);
  }
  drawIcon(g, 'heart', r.x + 4, y, d.hpSegs > 0 ? color : THEME.muted);
  drawText(g, String(Math.max(0, Math.ceil(d.hp))), r.x + r.w - 4, y, { align: 'right', color: d.hp <= 30 ? THEME.danger : THEME.hudText });
}

function drawMag(g, x, y, d) {
  const { rows, perRow } = d.grid;
  const low = d.mag <= Math.ceil(d.magSize * 0.25);
  const on = d.reloading ? THEME.muted : low ? THEME.danger : THEME.amber;
  for (let i = 0; i < d.magSize; i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    // fill order: first round at the top-left; the last rounds (end of the last row) are spent first
    fill(g, i < d.mag ? on : THEME.track, x + col * 3, y + row * 6, 2, 5);
  }
  return rows;
}

/** Bottom-left player plate. d = { hp, hpSegs, lostSegs, hpColor, weapon, mag, magSize, grid, reserve, reloading, flashbangs, flashMax, frags, fragMax, blink }. */
export function drawPlayer(g, r, d) {
  drawPlate(g, r);
  drawHpBar(g, r, d);
  drawText(g, d.weapon, r.x + 4, r.y + 22, { color: THEME.hudText });
  if (d.reloading) {
    if (d.blink) drawText(g, 'NẠP ĐẠN', r.x + r.w - 4, r.y + 22, { align: 'right', color: THEME.amber });
  } else {
    const t = `${d.reserve}`;
    const w = measureText(t);
    drawText(g, t, r.x + r.w - 4, r.y + 22, { align: 'right', color: d.reserve === 0 ? THEME.danger : THEME.hudText });
    drawIcon(g, 'bullet', r.x + r.w - 4 - w - 5, r.y + 22, THEME.amberDim);
  }
  drawMag(g, r.x + 4, r.y + 33, d);
  for (let i = 0; i < d.flashMax; i++) drawIcon(g, 'flash', r.x + r.w - 4 - (d.flashMax - i) * 7 + 2, r.y + 33, i < d.flashbangs ? THEME.hudText : THEME.track);
  const fx = r.x + r.w - 4 - d.flashMax * 7 - 3; // frag pips (H) sit left of the flashbang pips
  for (let i = 0; i < (d.fragMax ?? 0); i++) drawIcon(g, 'frag', fx - (d.fragMax - i) * 7 + 2, r.y + 33, i < (d.frags ?? 0) ? THEME.danger : THEME.track);
}

/** Bottom-centre minimap plate with the compass N on the top border. mmCanvas is blitted 1:1 at the map rect. */
export function drawMinimapPlate(g, r, map, mmCanvas) {
  drawPlate(g, r);
  fill(g, THEME.hudBgSolid, map.x, map.y, map.w, map.h);
  g.drawImage(mmCanvas, map.x, map.y);
  const cx = r.x + Math.floor(r.w / 2);
  fill(g, THEME.hudBgSolid, cx - 4, r.y - 4, 9, 9);
  g.fillStyle = THEME.hudLine;
  g.fillRect(cx - 4, r.y - 4, 9, 1);
  g.fillRect(cx - 4, r.y + 4, 9, 1);
  g.fillRect(cx - 4, r.y - 4, 1, 9);
  g.fillRect(cx + 4, r.y - 4, 1, 9);
  drawText(g, 'N', cx - 2, r.y - 3, { color: THEME.amber });
}

function drawFloorBox(g, x, y, state, n) {
  if (state === 'current') fill(g, THEME.amber, x, y, FLOOR_BOX, FLOOR_BOX);
  else {
    fill(g, state === 'cleared' ? THEME.safeDim : THEME.track, x, y, FLOOR_BOX, FLOOR_BOX);
    g.fillStyle = state === 'cleared' ? THEME.safe : THEME.hudLine;
    g.fillRect(x, y, FLOOR_BOX, 1); g.fillRect(x, y + FLOOR_BOX - 1, FLOOR_BOX, 1);
    g.fillRect(x, y, 1, FLOOR_BOX); g.fillRect(x + FLOOR_BOX - 1, y, 1, FLOOR_BOX);
  }
  const color = state === 'current' ? THEME.hudBgSolid : state === 'cleared' ? THEME.safe : THEME.muted;
  drawText(g, String(n), x + 3, y + 2, { color });
}

/** Floor stack 1..N (floor 1 at the bottom when vertical, left when horizontal). states = floorStates(). */
export function drawFloors(g, r, states, horizontal, pulse = false) {
  if (!horizontal) drawPlate(g, r);
  const n = states.length;
  const total = n * FLOOR_BOX + (n - 1) * FLOOR_GAP;
  for (let i = 0; i < n; i++) {
    const off = i * (FLOOR_BOX + FLOOR_GAP);
    const x = horizontal ? r.x + off : r.x + Math.floor((r.w - FLOOR_BOX) / 2);
    const y = horizontal ? r.y : r.y + Math.floor((r.h - total) / 2) + total - FLOOR_BOX - off;
    drawFloorBox(g, x, y, states[i], i + 1);
    if (pulse && states[i] === 'current') {
      g.fillStyle = THEME.safe;
      g.fillRect(x - 1, y - 1, FLOOR_BOX + 2, 1); g.fillRect(x - 1, y + FLOOR_BOX, FLOOR_BOX + 2, 1);
      g.fillRect(x - 1, y - 1, 1, FLOOR_BOX + 2); g.fillRect(x + FLOOR_BOX, y - 1, 1, FLOOR_BOX + 2);
    }
  }
}

function drawCard(g, x, y, m, portrait) {
  const px = x + 4;
  const py = y + 4;
  fill(g, THEME.track, px - 1, py - 1, 14, 14);
  g.save();
  g.globalAlpha = m.dead ? 0.3 : 1;
  g.drawImage(m.icon ?? portrait, px - 1, py); // 14x12 head icon fills the 14-wide frame; 1 px of track above and below
  g.restore();
  const tx = px + 17;
  drawText(g, m.name, tx, y + 5, { color: m.dead ? THEME.muted : THEME.team });
  fill(g, THEME.track, tx, y + 14, 41, 3);
  if (!m.dead) fill(g, m.color, tx, y + 14, Math.max(1, Math.round(41 * m.frac)), 3);
  const ix = x + 72 - 8;
  if (m.dead) drawIcon(g, 'cross', ix, y + 5, THEME.danger);
  else drawIcon(g, m.mode === 'hold' ? 'hold' : 'follow', ix + (m.mode === 'hold' ? 1 : 0), y + 5, m.mode === 'hold' ? THEME.hudText : THEME.amber);
}

/** Bottom-right team cards. mates = [{ name, dead, frac, color, mode, icon? }]. */
export function drawTeam(g, r, mates, portrait) {
  drawPlate(g, r);
  mates.slice(0, 2).forEach((m, i) => {
    const y = r.y + 2 + i * 24;
    if (i > 0) fill(g, THEME.hudLine, r.x + 4, y - 1, r.w - 8, 1);
    drawCard(g, r.x, y, m, portrait);
  });
}

/** Keep the newest complete messages in the available rows, wrapping at word boundaries. */
export function messageRows(messages, width, limit = 3) {
  const rows = [];
  for (const message of messages) {
    const lines = [''];
    for (const word of message.text.split(' ')) {
      const line = lines.at(-1);
      const next = line ? line + ' ' + word : word;
      if (line && measureText(next) > width) lines.push(word);
      else lines[lines.length - 1] = next;
    }
    if (rows.length + lines.length > limit) break;
    for (const text of lines) rows.push({ ...message, text });
  }
  return rows;
}

/** Top-right messages (newest first); each = { text, alpha, tone }. Right-aligned, outlined, no plate. */
export function drawMessages(g, r, lines) {
  messageRows(lines, r.w - 2).forEach((m, i) => {
    g.save();
    g.globalAlpha = m.alpha;
    drawText(g, m.text, r.x + r.w - 1, r.y + 4 + i * 12, { align: 'right', color: TONE[m.tone] ?? THEME.hudText, outline: true });
    g.restore();
  });
}
