import { starRating } from '../ui/results.js';

export const badges = {
  rescue: 'Cứu con tin', clear: 'Hoàn thành 5 tầng', trio: 'Ba sao',
  archive: 'Thu đủ 5 hồ sơ', hard: 'Thắng mức Khó',
};

export function createHistory(storage) {
  const key = 'c8bit.history.v1';
  let data = { runs: [], earned: [], wins: 0, total: 0, rescued: 0 };
  try {
    const old = JSON.parse(storage.getItem(key));
    if (Array.isArray(old?.runs) && Array.isArray(old.earned)) data = old;
  } catch { /* unavailable storage */ }
  return {
    data,
    finish(game) {
      if (game.debugUsed || !['victory', 'gameOver'].includes(game.phase)) return;
      const win = game.phase === 'victory';
      const run = {
        date: Date.now(), campaign: game.campaign,
        difficulty: game.difficulty, win, floor: game.floorIndex + 1,
        seconds: Math.ceil(game.stats.timeSec), rescued: game.stats.hostagesRescued,
        stars: starRating(game, win),
      };
      data.total++;
      data.wins += Number(win);
      data.rescued += run.rescued;
      const unlock = { rescue: run.rescued > 0, clear: win, trio: run.stars === 3,
        archive: win && run.campaign === 'archive', hard: win && run.difficulty === 'hard' };
      run.newBadges = Object.keys(unlock).filter(id => unlock[id] && !data.earned.includes(id));
      data.earned.push(...run.newBadges);
      data.runs.unshift(run);
      data.runs.length = Math.min(data.runs.length, 30);
      try { storage.setItem(key, JSON.stringify(data)); } catch { /* retain in memory */ }
      return run;
    },
  };
}
