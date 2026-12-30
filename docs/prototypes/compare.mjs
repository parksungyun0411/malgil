// 규칙 후보 네 가지를 화면 없이 돌려 본 비교 실험. 실행: node docs/prototypes/compare.mjs
// 재는 것: "눈앞에서 목표에 가까워지는 수만 고르는" 욕심쟁이가 얼마나 풀어 버리는가.
// 욕심쟁이가 다 푸는 규칙은 생각할 거리가 없는 규칙이다.
import { CHO, JUNG, decompose, compose, isSyllable } from '../../src/hangul.js';
import { act, isWon } from '../../src/engine.js';
import { solve, survey } from '../../src/solver.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = (r, xs) => xs[Math.floor(r() * xs.length)];

/** 욕심쟁이: 거리 함수가 줄어드는 수가 있으면 그중 처음 것을 고르고, 없으면 진다. */
function greedy(start, moves, dist) {
  let s = start;
  while (dist(s) > 0) {
    const d = dist(s);
    const n = moves(s).find((x) => dist(x) < d);
    if (n === undefined) return false;
    s = n;
  }
  return true;
}

// 후보 1. 획 옮기기: 글자에서 획 하나를 떼어 다른 글자에 붙인다. (ㅋ→ㄱ, ㄴ→ㄷ, ㅑ→ㅏ ...)
{
  const chains = ['ㄱㅋ', 'ㄴㄷㅌ', 'ㅁㅂㅍ', 'ㅅㅈㅊ', 'ㅇㅎ', 'ㅣㅏㅑ', 'ㅡㅗㅛ'].map((s) => [...s]);
  const r = rng(1);
  let won = 0;
  const N = 500;
  for (let t = 0; t < N; t++) {
    const row = Array.from({ length: 6 }, () => pick(r, chains));
    const a = row.map((c) => Math.floor(r() * c.length));
    const b = a.slice();
    for (let k = 0; k < 12; k++) { // 섞기: 획 수를 보존하는 무작위 이동
      const i = Math.floor(r() * 6);
      const j = Math.floor(r() * 6);
      if (i !== j && b[i] > 0 && b[j] < row[j].length - 1) { b[i]--; b[j]++; }
    }
    const moves = (s) => {
      const out = [];
      for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
        if (i !== j && s[i] > 0 && s[j] < row[j].length - 1) { const n = s.slice(); n[i]--; n[j]++; out.push(n); }
      }
      return out;
    };
    won += greedy(a, moves, (s) => s.reduce((d, n, i) => d + Math.abs(n - b[i]), 0));
  }
  console.log(`1. 획 옮기기: 욕심쟁이 성공 ${won}/${N}`);
}

// 후보 2. 도깨비불 줄: 한 줄로 풀어 쓴 자모에서 이웃한 둘을 바꾸면 음절 경계가 다시 잡힌다.
{
  const r = rng(2);
  let won = 0;
  const N = 500;
  for (let t = 0; t < N; t++) {
    const goal = Array.from({ length: 7 }, (_, k) => k);
    const start = goal.slice().sort(() => r() - 0.5);
    const moves = (s) => s.slice(1).map((_, i) => { const n = s.slice(); [n[i], n[i + 1]] = [n[i + 1], n[i]]; return n; });
    const inversions = (s) => s.reduce((d, x, i) => d + s.slice(i + 1).filter((y) => y < x).length, 0);
    won += greedy(start, moves, inversions);
  }
  console.log(`2. 도깨비불 줄: 욕심쟁이 성공 ${won}/${N}`);
}

// 후보 3. 뒤집기: 음절을 180도 돌리면 첫소리와 받침이 자리를 바꾸고 ㄱ↔ㄴ, ㅗ↔ㅜ 가 된다. (곰↔문)
{
  const con = { ㄱ: 'ㄴ', ㄴ: 'ㄱ', ㄹ: 'ㄹ', ㅁ: 'ㅁ', ㅇ: 'ㅇ', ㅍ: 'ㅍ' };
  const vow = { ㅗ: 'ㅜ', ㅜ: 'ㅗ', ㅛ: 'ㅠ', ㅠ: 'ㅛ', ㅡ: 'ㅡ' };
  let n = 0;
  for (const c of CHO) for (const v of JUNG) for (const f of CHO) if (con[c] && con[f] && vow[v]) n++;
  console.log(`3. 뒤집기: 뒤집어도 글자인 음절 ${n}/11172 (받침 없는 음절과 ㅏㅓㅣ 계열은 하나도 안 됨)`);
}

// 후보 4. 말길: 모음의 획대로 움직이고, 빈자리 ㅇ 에 받침이나 앞 글자가 옮겨 앉는다.
{
  const r = rng(4);
  const N = 500;
  let solvable = 0;
  let won = 0;
  let dead = 0;
  for (let t = 0; t < 40000 && solvable < N; t++) {
    const w = 5;
    const h = 4;
    const cells = Array(w * h).fill('.');
    const spots = cells.map((_, i) => i).sort(() => r() - 0.5);
    for (let k = 0; k < 4; k++) cells[spots[k]] = compose(pick(r, [...'ㄱㅁㅇㅇㅅ']), pick(r, [...'ㅏㅓㅗㅜㅡㅣ']), pick(r, ['', '', 'ㄱ', 'ㅁ']));
    // 무작위로 여섯 수 둔 뒤의 말 두 개를 목표로 삼는다
    let s = { w, h, cells };
    for (let k = 0; k < 6; k++) {
      const next = s.cells.map((_, i) => act(s, i)).filter((x) => x.ok);
      if (!next.length) break;
      s = { w, h, cells: pick(r, next).cells };
    }
    const changed = s.cells.map((c, i) => [i, c]).filter(([i, c]) => isSyllable(c) && c !== cells[i]).slice(0, 2);
    if (changed.length < 2) continue;
    const level = { w, h, cells, goals: changed };
    const best = solve(level, 20000);
    if (!best?.moves || best.moves.length < 4) continue;
    solvable++;
    dead += survey(level)?.dead ?? 0;
    const dist = (c) => changed.reduce((d, [g, want]) => {
      const q = decompose(want);
      let near = 99;
      c.forEach((x, i) => {
        if (!isSyllable(x)) return;
        const p = decompose(x);
        const shape = (p.c !== q.c) + (p.v !== q.v) + (p.f !== q.f);
        near = Math.min(near, shape * 3 + Math.abs((i % w) - (g % w)) + Math.abs(Math.floor(i / w) - Math.floor(g / w)));
      });
      return d + near;
    }, 0);
    const moves = (c) => c.map((_, i) => act({ w, h, cells: c }, i)).filter((x) => x.ok).map((x) => x.cells);
    let cur = cells;
    for (let k = 0; k < 40 && !isWon(cur, changed); k++) {
      const d = dist(cur);
      const n = moves(cur).find((x) => dist(x) < d);
      if (!n) break;
      cur = n;
    }
    won += isWon(cur, changed);
  }
  console.log(`4. 말길: 욕심쟁이 성공 ${won}/${solvable}, 갈 수 있는 상태 중 막다른 상태 평균 ${(100 * dead / solvable).toFixed(0)}%`);
}
