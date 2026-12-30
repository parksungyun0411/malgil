// 모든 판을 풀이기로 풀어 최단 수, 막다른 상태의 비율, 아무렇게나 눌러 완성될 확률을 적는다. 실행: node tools/check-levels.mjs
import { LEVELS } from '../src/levels.js';
import { loadLevel, act, isWon } from '../src/engine.js';
import { solve, survey } from '../src/solver.js';

/** 둘 수 있는 수를 고르게 골라 끝까지 갈 때 완성될 확률. 온 길로 돌아가는 수가 없어 상태가 되풀이되지 않는다. */
function luck({ w, h, cells, goals }, memo = new Map()) {
  if (isWon(cells, goals)) return 1;
  const key = cells.join('');
  if (!memo.has(key)) {
    const next = cells.map((_, i) => act({ w, h, cells }, i)).filter((r) => r.ok);
    memo.set(key, next.reduce((sum, r) => sum + luck({ w, h, cells: r.cells, goals }, memo), 0) / (next.length || 1));
  }
  return memo.get(key);
}

for (const lv of LEVELS) {
  const L = loadLevel(lv);
  const best = solve(L);
  const s = survey(L);
  console.log(`${lv.id}\t${lv.word}\t${best?.moves?.length ?? '풀 수 없음'}수\t막다름 ${s ? Math.round(100 * s.dead) : '?'}%\t아무렇게나 ${(100 * luck(L)).toFixed(2)}%\t수순 ${s?.ways}\t${best?.rules?.filter((r) => r !== 'step').join(' ')}`);
}
