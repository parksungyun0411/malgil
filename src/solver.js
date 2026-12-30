// 너비 우선 탐색 풀이기. 가장 짧은 수순을 찾고, 막다른 상태의 비율로 난이도를 잰다.
import { act, isWon } from './engine.js';
import { isSyllable } from './hangul.js';

function neighbours(board, cells) {
  const out = [];
  for (let i = 0; i < cells.length; i++) {
    if (!isSyllable(cells[i])) continue;
    const r = act({ w: board.w, h: board.h, cells }, i);
    if (r.ok) out.push(r);
  }
  return out;
}

/** 최단 풀이. { moves: [칸 번호...], rules: [규칙...], seen } 또는 풀 수 없으면 null. limit 을 넘으면 { limit: true }. */
export function solve({ w, h, cells, goals }, limit = 200000) {
  if (isWon(cells, goals)) return { moves: [], rules: [], seen: 1 };
  const start = cells.join('');
  const from = new Map([[start, null]]);
  let layer = [cells];
  while (layer.length) {
    const next = [];
    for (const cur of layer) {
      const key = cur.join('');
      for (const r of neighbours({ w, h }, cur)) {
        const k = r.cells.join('');
        if (from.has(k)) continue;
        from.set(k, [key, r.from, r.rule]);
        if (isWon(r.cells, goals)) {
          const moves = [];
          const rules = [];
          for (let at = k; from.get(at); at = from.get(at)[0]) {
            moves.push(from.get(at)[1]);
            rules.push(from.get(at)[2]);
          }
          return { moves: moves.reverse(), rules: rules.reverse(), seen: from.size };
        }
        if (from.size > limit) return { limit: true, seen: from.size };
        next.push(r.cells);
      }
    }
    layer = next;
  }
  return null;
}

/**
 * 갈 수 있는 모든 상태를 훑어 난이도 지표를 낸다. 목표에 닿은 상태에서는 더 나아가지 않는다.
 * states: 상태 수, dead: 더는 풀 수 없는 상태의 비율, ways: 최단 수순의 수, min: 최단 수, rules: 만날 수 있는 규칙
 */
export function survey({ w, h, cells, goals }, limit = 60000) {
  const id = new Map([[cells.join(''), 0]]);
  const nodes = [cells];
  const depth = [0];
  const ways = [1];
  const back = [[]];
  const wins = [];
  const rules = new Set();
  for (let n = 0; n < nodes.length; n++) {
    if (isWon(nodes[n], goals)) { wins.push(n); continue; }
    for (const r of neighbours({ w, h }, nodes[n])) {
      rules.add(r.rule);
      const k = r.cells.join('');
      let m = id.get(k);
      if (m === undefined) {
        m = nodes.length;
        if (m >= limit) return null;
        id.set(k, m);
        nodes.push(r.cells);
        depth.push(depth[n] + 1);
        ways.push(0);
        back.push([]);
      }
      if (depth[m] === depth[n] + 1) ways[m] += ways[n];
      back[m].push(n);
    }
  }
  const alive = new Uint8Array(nodes.length);
  const stack = [...wins];
  for (const n of wins) alive[n] = 1;
  while (stack.length) {
    for (const p of back[stack.pop()]) if (!alive[p]) { alive[p] = 1; stack.push(p); }
  }
  const min = wins.length ? Math.min(...wins.map((n) => depth[n])) : Infinity;
  return {
    states: nodes.length,
    dead: alive.reduce((s, a) => s + (a ? 0 : 1), 0) / nodes.length,
    ways: wins.filter((n) => depth[n] === min).reduce((s, n) => s + ways[n], 0),
    min,
    rules,
  };
}
