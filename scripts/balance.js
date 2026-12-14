// Deterministic input-only playthroughs. This bot knows the map. Its results
// are a comparative baseline for this script, not estimates of human win rates.
import assert from 'node:assert/strict';
import { FIXED_DT, FLOORS, TILE } from '../src/core/constants.js';
import { createGame, DOOR_REACH, isActorVisible, update } from '../src/core/game-state.js';
import { tileCenter } from '../src/core/grid.js';
import { tileOf } from '../src/core/ai-movement.js';
import { findPath } from '../src/core/pathfinding.js';
import { nearStairs } from '../src/core/floor-flow.js';

import { difficulties } from '../src/core/difficulty.js';
const mode = process.argv[4] ?? 'normal';
assert.ok(difficulties.includes(mode), 'Choose easy, normal or hard');
const count = Number(process.argv[2] ?? 5);
const first = Number(process.argv[3] ?? 1000);
const stride = 37;
const limit = 120; // seconds per floor
assert.ok(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(first) &&
  first >= 0 && first + (count - 1) * stride < 2 ** 32, 'Usage: npm run balance -- [count] [firstSeed] [easy|normal|hard]');

function controller(g) {
  const p = g.player;
  const distance = (a) => Math.hypot(a.x - p.x, a.y - p.y);
  let path = [];
  let focus = null;
  let delay = 0;
  return (tick) => {
    const remaining = g.actors.filter((a) => a.alive && a.role === 'enemy');
    remaining.sort((a, b) => distance(a) - distance(b));
    if (!remaining.length && nearStairs(g)) return { interact: true };
    const visible = remaining.find((a) => isActorVisible(g, a));
    if (visible !== focus) {
      focus = visible;
      delay = 0.25;
    }
    delay -= FIXED_DT;
    if (visible && delay <= 0 && delay > -2) {
      return { aimX: visible.x, aimY: visible.y, fire: true };
    }
    if (delay <= -2.5) delay = 0.25;
    const from = tileOf(p);
    if (!path.length || tick % 30 === 0) {
      const to = remaining.length ? tileOf(remaining[0]) : g.floor.exit;
      path = findPath(g.grid, from.x, from.y, to.x, to.y) ?? [];
    }
    const next = path[0] ?? from;
    const aimX = tileCenter(next.x);
    const aimY = tileCenter(next.y);
    const d = distance({ x: aimX, y: aimY });
    if (d < 4) path.shift();
    const interact = g.grid.get(next.x, next.y) === TILE.DOOR_CLOSED && d <= DOOR_REACH;
    return { moveX: aimX - p.x, moveY: aimY - p.y, aimX, aimY, interact };
  };
}

const floors = Array.from({ length: FLOORS }, (_, i) => ({ floor: i + 1, entered: 0, cleared: 0, seconds: 0 }));
const outcomes = { victory: 0, gameOver: 0, timeout: 0 };
const timeouts = [];
for (let i = 0; i < count; i++) {
  const seed = first + i * stride;
  const g = createGame(seed, mode);
  for (const row of floors) {
    const input = controller(g);
    const start = g.stats.timeSec;
    row.entered++;
    for (let tick = 0; tick < limit / FIXED_DT && g.phase === 'playing'; tick++) {
      update(g, FIXED_DT, input(tick));
      g.events.length = 0;
    }
    row.seconds += g.stats.timeSec - start;
    if (g.phase !== 'transition') break;
    for (let t = 0; g.phase === 'transition'; t++) {
      assert.ok(t < 1 / FIXED_DT, `transition stuck: seed ${seed}`);
      update(g, FIXED_DT);
      g.events.length = 0;
    }
    row.cleared++;
    if (g.phase === 'victory') break;
  }
  if (g.phase === 'playing') {
    outcomes.timeout++;
    timeouts.push({ seed, floor: g.floorIndex + 1 });
  } else outcomes[g.phase]++;
}
const summary = floors.map(({ floor, entered, cleared, seconds }) => ({
  floor, entered, cleared,
  clearedPct: entered ? +(100 * cleared / entered).toFixed(1) : null,
  meanSeconds: entered ? +(seconds / entered).toFixed(1) : null,
}));
console.log(JSON.stringify({ mode, count, first, stride, outcomes, timeouts, floors: summary }, null, 2));
