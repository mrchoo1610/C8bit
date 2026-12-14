// End-of-mission results (pure): star rating, par time and per-floor time tracking.
import { accuracy, formatTime } from './ui-math.js';

export const PAR_PER_FLOOR = 150; // s: finishing the whole building under floors * this earns the speed star
export const STAR_ACCURACY = 40; // % accuracy for the marksman star

export const parTime = (floorsTotal) => PAR_PER_FLOOR * floorsTotal;
export const matesLost = (game) => (game.roster ?? []).filter((r) => r.dead).length;

/** The three star conditions: [{ ok, text }] (victory = 1, accuracy or hostages = 2, no mate lost within par = 3). */
export function starCriteria(game, victory) {
  if (game.debugUsed) return [];
  const s = game.stats;
  const allSaved = s.hostagesLost === 0 && s.hostagesRescued > 0;
  const par = parTime(game.floorsTotal);
  return [
    { ok: victory, text: 'HOÀN THÀNH NHIỆM VỤ' },
    { ok: victory && (accuracy(s) >= STAR_ACCURACY || allSaved), text: `CHÍNH XÁC ${STAR_ACCURACY}%+ HOẶC CỨU HẾT CON TIN` },
    { ok: victory && matesLost(game) === 0 && s.timeSec <= par, text: `KHÔNG MẤT ĐỒNG ĐỘI, DƯỚI ${formatTime(par)}` },
  ];
}

/** 0..3 stars. Defeat = 0; otherwise the number of starCriteria met. */
export const starRating = (game, victory) => (victory ? starCriteria(game, victory).filter((c) => c.ok).length : 0);

// ----- per-floor times (recorded from the core events; the core keeps only the total) -----

export function createFloorTimes(floor = 0, startSec = 0) {
  return { floor, startSec, times: [] };
}

/** Feed the step's events (before they are cleared). nextFloor closes the previous floor, victory closes the last. */
export function recordFloorTimes(ft, events, timeSec) {
  for (const e of events) {
    if (e.type === 'nextFloor') {
      ft.times[ft.floor] = timeSec - ft.startSec;
      ft.floor = e.floorIndex;
      ft.startSec = timeSec;
    } else if (e.type === 'victory') {
      ft.times[ft.floor] = timeSec - ft.startSec;
    }
  }
}

/** Rows for the results table: { floor (1-based), sec | null, state: 'done' | 'current' | 'todo' }. */
export function floorTimeRows(ft, game) {
  const rows = [];
  for (let i = 0; i < game.floorsTotal; i++) {
    if (ft.times[i] !== undefined) rows.push({ floor: i + 1, sec: ft.times[i], state: 'done' });
    else if (i === ft.floor) rows.push({ floor: i + 1, sec: Math.max(0, game.stats.timeSec - ft.startSec), state: 'current' });
    else rows.push({ floor: i + 1, sec: null, state: 'todo' });
  }
  return rows;
}

export const formatFloorTime = (row) => (row.sec === null ? '--:--' : formatTime(row.sec));

/** Summary lines of the results screen: [label, value, tone?]. */
export function resultRows(game, victory) {
  const s = game.stats;
  const roster = game.roster ?? [];
  const rows = [
    ['TỔNG THỜI GIAN', formatTime(s.timeSec)],
    ['HẠ GỤC', String(s.kills)],
    ['ĐỘ CHÍNH XÁC', `${accuracy(s)}%`],
    ['CON TIN', `${s.hostagesRescued} CỨU / ${s.hostagesLost} MẤT`, s.hostagesLost > 0 ? 'bad' : null],
    ['ĐỒNG ĐỘI', `${roster.length - matesLost(game)}/${roster.length} SỐNG`, matesLost(game) > 0 ? 'bad' : null],
  ];
  if (!victory) rows.splice(1, 0, ['TẦNG ĐẠT TỚI', `${game.floorIndex + 1}/${game.floorsTotal}`]);
  return rows;
}
