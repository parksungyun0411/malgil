import test from 'node:test';
import assert from 'node:assert/strict';
import { CHAPTERS, LEVELS } from '../src/levels.js';
import { WORDS, WORD_INFO } from '../src/words.js';
import { act, loadLevel, isWon, parseBoard } from '../src/engine.js';
import { solve, survey } from '../src/solver.js';
import { isSyllable } from '../src/hangul.js';
import { TEXT } from '../src/i18n.js';
import { crop, forgeEndless, seedFrom } from '../src/forge.js';

const replay = (level, moves) => moves.reduce((cells, i) => {
  const r = act({ ...level, cells }, i);
  assert.ok(r.ok, `둘 수 없는 수 ${i}`);
  return r.cells;
}, level.cells);

for (const [c, chapter] of CHAPTERS.entries()) {
  test(`${c + 1}장의 모든 판은 풀 수 있고 적어 둔 최단 수가 맞다`, () => {
    for (const lv of LEVELS.filter((x) => x.chapter === c)) {
      const level = loadLevel(lv);
      const best = solve(level);
      assert.ok(best?.moves, `${lv.id} 를 풀 수 없음`);
      assert.equal(best.moves.length, lv.par, `${lv.id} 의 최단 수`);
      assert.ok(isWon(replay(level, best.moves), level.goals));
    }
    assert.equal(chapter.levels.length, LEVELS.filter((x) => x.chapter === c).length);
  });
}

test('판마다 번호가 하나씩이고, 처음부터 완성된 판이나 똑같은 판은 없다', () => {
  assert.equal(new Set(LEVELS.map((l) => l.id)).size, LEVELS.length);
  assert.equal(new Set(LEVELS.map((l) => l.map.join('/'))).size, LEVELS.length);
  assert.ok(LEVELS.every((l) => l.par > 0));
});

test('각 장의 첫 판은 그 장의 규칙을 반드시 쓴다', () => {
  const rule = { seat: 'merge', load: 'load', breath: 'breath', pair: 'load' };
  for (const ch of CHAPTERS) if (rule[ch.id]) assert.ok(solve(loadLevel(ch.levels[0])).rules.includes(rule[ch.id]), ch.id);
});

test('규칙은 처음 쓰이는 판에 안내문이 있고, 그 전에는 어떤 수로도 일어나지 않는다', () => {
  const met = new Set();
  for (const lv of LEVELS) {
    const level = loadLevel(lv);
    const used = new Set(solve(level).rules);
    for (const rule of survey(level).rules) if (!met.has(rule)) assert.ok(used.has(rule) && TEXT.ko.notes[lv.id], `${lv.id} 에서 ${rule}`);
    for (const rule of used) met.add(rule);
  }
  assert.deepEqual([...met].sort(), Object.keys(TEXT.ko.ruleNames).sort());
});

test('5수가 넘는 판에는 모두 막다른 길이 있다', () => {
  for (const lv of LEVELS.filter((l) => l.par > 5)) assert.ok(survey(loadLevel(lv)).dead > 0.3, lv.id);
});

test('낱말 목록에 겹치는 말이 없고, 판에 쓴 낱말은 모두 목록에 있다', () => {
  assert.equal(WORD_INFO.size, WORDS.length);
  for (const [word, rr, en] of WORDS) {
    assert.ok([...word].every(isSyllable), word);
    assert.match(rr, /^[a-z]+$/, word);
    assert.ok(en.length > 0);
  }
  for (const lv of LEVELS) assert.ok(WORD_INFO.has(lv.word), lv.word);
});

test('풀이기는 풀 수 없는 판에 null 을, 이미 완성된 판에 빈 수순을 준다', () => {
  assert.equal(solve(loadLevel({ word: '가', at: [0, 0, 'h'], map: ['. 가'] })), null);
  assert.deepEqual(solve(loadLevel({ word: '가', at: [0, 0, 'h'], map: ['가 .'] })).moves, []);
});

test('풀이기는 가장 짧은 길을 찾는다', () => {
  // 더 짧은 수순이 없는지 모든 수순을 직접 늘어놓아 확인한다
  for (const id of ['1-5', '2-6', '3-4', '5-4']) {
    const lv = LEVELS.find((l) => l.id === id);
    const level = loadLevel(lv);
    let layer = [level.cells];
    for (let depth = 0; depth < lv.par; depth++) {
      assert.ok(layer.every((cells) => !isWon(cells, level.goals)), `${id} 는 ${depth}수에 풀림`);
      layer = layer.flatMap((cells) => cells.map((_, i) => act({ ...level, cells }, i)).filter((r) => r.ok).map((r) => r.cells));
    }
    assert.ok(layer.some((cells) => isWon(cells, level.goals)), id);
  }
});

test('막다른 상태의 비율은 손으로 센 값과 같다', () => {
  // 나 . . 에서 가운데가 목표면 상태 둘(시작, 완성) 모두 살아 있다
  const s = survey(loadLevel({ word: '나', at: [1, 0, 'h'], map: ['나 . .'] }));
  assert.deepEqual([s.states, s.dead, s.min, s.ways], [2, 0, 1, 1]);
  const t = survey({ ...parseBoard(['나 다 .']), goals: [[1, '다'], [0, '나']] });
  assert.deepEqual([t.states, t.min], [1, 0]);
});

test('바깥의 빈 줄을 잘라 내도 목표 위치가 맞는다', () => {
  const c = crop({ ...parseBoard(['. . . .', '. 가 . .', '. . . .']), goals: [[6, '가']] });
  assert.deepEqual([c.w, c.h, c.cells.join(''), c.goals], [2, 1, '가.', [[1, '가']]]);
});

test('같은 씨앗은 같은 판을, 다른 씨앗은 다른 판을 만든다', () => {
  const show = (m) => m.word + m.cells.join('');
  assert.equal(show(forgeEndless(42, 5)), show(forgeEndless(42, 5)));
  assert.notEqual(show(forgeEndless(42, 5)), show(forgeEndless(43, 5)));
  assert.equal(seedFrom('malgil 2026-12-30'), seedFrom('malgil 2026-12-30'));
  assert.notEqual(seedFrom('malgil 2026-12-30'), seedFrom('malgil 2026-12-31'));
});

test('끝없는 길 240판은 모두 풀 수 있고, 뒤로 갈수록 길어진다', () => {
  const mean = [];
  for (let stage = 0; stage < 15; stage++) {
    let sum = 0;
    for (let seed = 1; seed <= 16; seed++) {
      const m = forgeEndless(seed, stage);
      assert.ok(isWon(replay(m, m.moves), m.goals), `씨앗 ${seed} ${stage}번째`);
      assert.ok(m.w <= 5 && m.h <= 5 && WORD_INFO.has(m.word));
      sum += m.par;
    }
    mean.push(sum / 16);
  }
  assert.ok(mean[14] > mean[0] + 2, mean.join(' '));
});

test('한 해를 일주일 간격으로 뽑은 날짜마다 오늘의 말판이 만들어진다', () => {
  for (let day = 0; day < 365; day += 7) {
    const date = new Date(Date.UTC(2027, 0, 1 + day)).toISOString().slice(0, 10);
    for (const stage of [1, 5, 9]) assert.ok(forgeEndless(seedFrom(`malgil ${date}`), stage).par >= 2);
  }
});
