// 말판 규칙. 화면을 모르는 순수 함수만 둔다.
//
// 판은 { w, h, cells } 이고 cells 는 한 칸에 한 글자씩 담은 배열이다.
//   '.' 빈칸   '#' 담   '가' 말(음절)   'ㅁ' 바닥에 놓인 받침
import {
  isSyllable, isConsonant, decompose, compose,
  vowelVector, addVowels, loadFinal, unloadFinal, fuseConsonants,
} from './hangul.js';

export const FLOOR = '.';
export const WALL = '#';

/**
 * 앞 글자가 뒤 글자에게 말을 건다. 뒤 글자의 첫소리가 받아 줄 수 있으면 결과를, 아니면 { no: 이유 } 를 준다.
 * 결과의 first 가 null 이면 앞 글자가 뒤 글자 안으로 들어가 하나가 된 것이다.
 */
export function speak(first, second) {
  const a = decompose(first);
  const b = decompose(second);
  if (a.f === '') {
    if (b.c !== 'ㅇ') return { no: 'solid' };
    const v = addVowels(a.v, b.v);
    if (!v) return { no: 'vowel', a: a.v, b: b.v };
    return { rule: 'merge', first: null, second: compose(a.c, v, b.f) };
  }
  const { rest, out } = unloadFinal(a.f);
  if (out === 'ㅇ') return { no: 'ng' };
  const kept = compose(a.c, a.v, rest);
  if (b.c === 'ㅇ') {
    if (out === 'ㅎ') return { rule: 'drop', jamo: out, first: kept, second };
    return { rule: 'link', jamo: out, first: kept, second: compose(out, b.v, b.f) };
  }
  const fused = fuseConsonants(out, b.c);
  if (!fused) return { no: 'full', jamo: out };
  const rule = out === b.c ? 'tense' : 'breath';
  return { rule, jamo: out, fused, first: kept, second: compose(fused, b.v, b.f) };
}

/**
 * i 번 칸의 말을 소리 낸다.
 * 성공: { ok: true, rule, from, to, cells, ... }   실패: { ok: false, reason, to? }
 * rule: step(이동) load(받침 싣기) link(연음) merge(모음 축약) breath(거센소리) tense(된소리) drop(ㅎ 탈락)
 */
export function act(board, i) {
  const { w, h, cells } = board;
  const me = cells[i];
  if (!isSyllable(me)) return { ok: false, reason: 'notpiece' };
  const { c, v, f } = decompose(me);
  const { dx, dy } = vowelVector(v);
  if (dx === 0 && dy === 0) return { ok: false, reason: 'still' };

  const x = (i % w) + dx;
  const y = Math.floor(i / w) + dy;
  if (x < 0 || y < 0 || x >= w || y >= h) return { ok: false, reason: 'edge' };
  const to = y * w + x;
  const there = cells[to];
  if (there === WALL) return { ok: false, reason: 'wall', to };

  const done = (rule, here, target, extra = {}) => {
    const next = cells.slice();
    next[i] = here;
    next[to] = target;
    return { ok: true, rule, from: i, to, cells: next, ...extra };
  };

  if (there === FLOOR) return done('step', FLOOR, me);
  if (isConsonant(there)) {
    const loaded = loadFinal(f, there);
    if (loaded === null) return { ok: false, reason: 'load', to, jamo: there, held: f };
    return done('load', FLOOR, compose(c, v, loaded), { jamo: there });
  }

  // 말끼리 만남: 움직인 쪽이 먼저 말을 걸고, 안 되면 부딪힌 쪽이 말을 건다.
  const said = speak(me, there);
  if (said.rule) {
    return done(said.rule, said.first ?? FLOOR, said.second, { jamo: said.jamo, fused: said.fused, by: 'mover' });
  }
  const heard = speak(there, me);
  if (heard.rule === 'merge') {
    return done('merge', FLOOR, heard.second, { by: 'other' });
  }
  if (heard.rule) {
    return done(heard.rule, heard.second, heard.first, { jamo: heard.jamo, fused: heard.fused, by: 'other' });
  }
  const no = said.no === 'solid' ? heard : said;
  return { ok: false, reason: no.no, to, jamo: no.jamo, a: no.a, b: no.b };
}

export function isWon(cells, goals) {
  return goals.every(([i, s]) => cells[i] === s);
}

/** 칸을 공백으로 띄운 줄 배열을 판으로 바꾼다. */
export function parseBoard(rows) {
  const grid = rows.map((r) => [...r.trim().split(/\s+/)]);
  const w = grid[0].length;
  if (grid.some((r) => r.length !== w)) throw new Error('줄마다 칸 수가 다름');
  const cells = grid.flat();
  for (const s of cells) {
    if (s !== FLOOR && s !== WALL && !isSyllable(s) && !isConsonant(s)) throw new Error(`알 수 없는 칸: ${s}`);
  }
  return { w, h: grid.length, cells };
}

/** 낱말 word 를 (x, y) 부터 dir('h' 가로, 'v' 세로)로 놓은 목표 목록 [[칸, 글자], ...] */
export function wordGoals(word, x, y, dir, w) {
  return [...word].map((s, k) => {
    const gx = dir === 'h' ? x + k : x;
    const gy = dir === 'h' ? y : y + k;
    return [gy * w + gx, s];
  });
}

/** 레벨 자료를 놀 수 있는 형태로 편다. */
export function loadLevel(level) {
  const board = parseBoard(level.map);
  const [x, y, dir = 'h'] = level.at;
  const goals = wordGoals(level.word, x, y, dir, board.w);
  return { ...board, goals };
}
