// 모든 판을 풀이기로 풀어 최단 수와 막다른 상태의 비율을 적는다. 실행: node tools/check-levels.mjs
import { LEVELS } from '../src/levels.js';
import { loadLevel } from '../src/engine.js';
import { solve, survey } from '../src/solver.js';

for (const lv of LEVELS) {
  const L = loadLevel(lv);
  const best = solve(L);
  const s = survey(L);
  console.log(`${lv.id}\t${lv.word}\t${best?.moves?.length ?? '풀 수 없음'}수\t막다름 ${s ? Math.round(100 * s.dead) : '?'}%\t수순 ${s?.ways}\t${best?.rules?.filter((r) => r !== 'step').join(' ')}`);
}
