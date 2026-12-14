// Pure formatting helpers for the HUD (no DOM, unit-tested).
import { THEME } from './theme.js';

export const HP_SEGMENTS = 10;

/** HP bar color: safe (green) > 60%, amber > 30%, danger otherwise. */
export function hpColor(hp, maxHp = 100) {
  const f = maxHp > 0 ? hp / maxHp : 0;
  if (f > 0.6) return THEME.safe;
  if (f > 0.3) return THEME.amber;
  return THEME.danger;
}

/** Number of filled HP segments (0..segments); any HP > 0 shows at least one. */
export function hpSegments(hp, maxHp = 100, segments = HP_SEGMENTS) {
  if (hp <= 0 || maxHp <= 0) return 0;
  return Math.min(segments, Math.max(1, Math.ceil((hp / maxHp) * segments)));
}

/** "30/120" or "RELOADING". */
export function formatAmmo(mag, reserve, reloading = false) {
  return reloading ? 'RELOADING' : `${mag}/${reserve}`;
}

/** Message opacity: 1 until the last 0.6 s, then fades to 0. */
export function messageAlpha(ttl, fade = 0.6) {
  if (ttl <= 0) return 0;
  return Math.min(1, ttl / fade);
}

/** "TẦNG 2/5" */
export function floorLabel(index, total) {
  return `TẦNG ${index + 1}/${total}`;
}

export const floorKindLabel = (kind) => (kind === 'lobby' ? 'SẢNH' : 'VĂN PHÒNG');

/** "1/3" hostages rescued / total on the floor. */
export function formatHostages(rescued, total) {
  return `${rescued}/${total}`;
}

/** Team slot info for the HUD: name, HP fraction/colour, mode label (BÁM / GIỮ) or KIA. */
export function mateSlot(roster, actor, mode) {
  const dead = !!roster.dead || !actor || !actor.alive;
  const frac = dead || !actor ? 0 : Math.max(0, Math.min(1, actor.hp / actor.maxHp));
  return {
    name: roster.name,
    dead,
    frac,
    color: hpColor(frac * 100, 100),
    label: dead ? 'KIA' : mode === 'hold' ? 'GIỮ' : 'BÁM',
  };
}

/** Reload progress 0..1 while reloading (reloadTime = full reload seconds), else null. */
export function reloadProgress(weapon, reloadTime) {
  if (!weapon || !(weapon.reloadTimer > 0) || !(reloadTime > 0)) return null;
  return Math.max(0, Math.min(1, 1 - weapon.reloadTimer / reloadTime));
}

/** Magazine graphic grid: one pip per round, wrapping to 2 rows above 20 rounds. */
export function magGrid(magSize) {
  const rows = magSize > 20 ? 2 : 1;
  return { rows, perRow: Math.ceil(magSize / rows) };
}

/** Per-floor status for the floor stack: 'cleared' | 'current' | 'todo' (index 0 = floor 1). */
export function floorStates(floorIndex, total) {
  return Array.from({ length: total }, (_, i) => (i < floorIndex ? 'cleared' : i === floorIndex ? 'current' : 'todo'));
}

/** Objective line pieces: [{ text, tone }] with tone 'danger' | 'safe' | 'text' | 'muted'. */
export function objectiveParts(enemies, cleared, rescued, hostageTotal) {
  const parts = [cleared ? { text: 'AN TOÀN', tone: 'safe' } : { text: `ĐỊCH ${enemies}`, tone: 'danger' }];
  if (hostageTotal > 0) parts.push({ text: ' · ', tone: 'muted' }, { icon: 'hostage', text: `CON TIN ${formatHostages(rescued, hostageTotal)}`, tone: 'text' });
  return parts;
}

/** Objective line of the floor intro card: "ĐỊCH 8 · CON TIN 2" (the hostage part is dropped on floors without any). */
export function introObjective(enemies, hostages) {
  return hostages > 0 ? `ĐỊCH ${enemies} · CON TIN ${hostages}` : `ĐỊCH ${enemies}`;
}

/** Colour token for a message line, picked from its text. */
export function messageTone(text) {
  if (/HY SINH|KILLED|THẤT BẠI/i.test(text)) return 'danger';
  if (/HOÀN THÀNH|CỨU|SẠCH|AN TOÀN|RESCUED/i.test(text)) return 'safe';
  if (/ĐỊCH/i.test(text)) return 'amber';
  return 'text';
}
