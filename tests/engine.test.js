import test from 'node:test';
import assert from 'node:assert/strict';
import { act, speak, parseBoard, loadLevel, wordGoals, isWon } from '../src/engine.js';

const row = (text) => parseBoard([text]);
const press = (text, i) => { const r = act(row(text), i); return r.ok ? `${r.rule} ${r.cells.join(' ')}` : r.reason; };

test('획 하나는 한 칸, 둘은 두 칸', () => {
  assert.equal(press('가 . .', 0), 'step . 가 .');
  assert.equal(press('갸 . .', 0), 'step . . 갸');
  assert.equal(press('. . 거', 2), 'step . 거 .');
});

test('ㅘ 와 ㅝ 는 비껴 뛴다', () => {
  const up = act(parseBoard(['. .', '과 .']), 2);
  assert.deepEqual([up.to, up.cells.join('')], [1, '.과..']);
  assert.equal(act(parseBoard(['. 궈', '. .']), 1).to, 2);
});

test('두 칸 뛰는 말은 사이에 있는 담과 말을 넘는다', () => {
  assert.equal(press('갸 # .', 0), 'step . # 갸');
  assert.equal(press('갸 나 .', 0), 'step . 나 갸');
});

test('담과 판 밖으로는 가지 못한다', () => {
  assert.equal(press('가 #', 0), 'wall');
  assert.equal(press('. 가', 1), 'edge');
  assert.equal(press('. 갸 .', 1), 'edge');
});

test('ㅡ 와 ㅣ 는 스스로 움직이지 못하고, 말이 아닌 칸은 누를 수 없다', () => {
  assert.equal(press('그 .', 0), 'still');
  assert.equal(press('기 .', 0), 'still');
  assert.equal(press('ㄱ .', 0), 'notpiece');
  assert.equal(press('. .', 0), 'notpiece');
});

test('바닥의 자음을 밟으면 받침으로 싣는다', () => {
  assert.equal(press('가 ㅁ', 0), 'load . 감');
  assert.equal(press('달 ㄱ', 0), 'load . 닭');
  assert.equal(press('각 ㅁ', 0), 'load');
  assert.equal(act(row('각 ㅁ'), 0).ok, false);
  assert.equal(act(row('가 ㅃ'), 0).ok, false);
});

test('연음: 받침이 빈자리 ㅇ 으로 옮겨 앉고 말은 제자리에 있다', () => {
  assert.equal(press('각 아', 0), 'link 가 가');
  assert.equal(press('닭 이', 0), 'link 달 기');
  assert.equal(press('밖 에', 0), 'link 바 께');
});

test('빈자리 쪽에서 다가가도 받침을 받아 온다', () => {
  const r = act(row('각 어'), 1);
  assert.deepEqual([r.rule, r.by, r.cells.join('')], ['link', 'other', '가거']);
});

test('받침 ㅇ 은 옮겨 가지 않는다', () => {
  assert.equal(press('강 아', 0), 'ng');
});

test('축약: 받침 없는 말이 빈자리에 들어가 하나가 된다', () => {
  assert.equal(press('사 이', 0), 'merge . 새');
  assert.equal(press('마 음', 0), 'merge . 맘');
  assert.equal(press('아 르', 0), 'merge . 라');
  assert.equal(press('안 그', 0), 'merge . 간');
});

test('없는 모음이 되는 만남은 막힌다', () => {
  const r = act(row('가 우'), 0);
  assert.deepEqual([r.ok, r.reason, r.a, r.b], [false, 'vowel', 'ㅏ', 'ㅜ']);
});

test('빈자리가 없으면 막히고 이유를 가려 말한다', () => {
  assert.equal(press('가 나', 0), 'solid');
  assert.equal(press('각 나', 0), 'full');
});

test('거센소리와 된소리', () => {
  assert.equal(press('각 하', 0), 'breath 가 카');
  assert.equal(press('좋 다', 0).slice(0, 4), 'edge');
  assert.deepEqual(speak('좋', '다'), { rule: 'breath', jamo: 'ㅎ', fused: 'ㅌ', first: '조', second: '타' });
  assert.equal(press('각 가', 0), 'tense 가 까');
  assert.equal(press('앉 히', 0), 'breath 안 치');
});

test('ㅎ 탈락: 받침 ㅎ 은 빈자리 앞에서 사라진다', () => {
  assert.deepEqual(speak('좋', '아'), { rule: 'drop', jamo: 'ㅎ', first: '조', second: '아' });
});

test('움직인 말이 먼저 말을 건다', () => {
  // 악 은 줄 받침이 있고 어 도 빈자리라, 움직인 악 의 받침이 넘어간다
  const r = act(row('악 억'), 0);
  assert.deepEqual([r.by, r.cells.join('')], ['mover', '아걱']);
});

test('act 는 받은 판을 바꾸지 않는다', () => {
  const board = row('각 아 .');
  const before = board.cells.join('');
  act(board, 0);
  assert.equal(board.cells.join(''), before);
});

test('판 읽기: 칸 수가 다르거나 모르는 글자가 있으면 오류', () => {
  assert.throws(() => parseBoard(['. .', '.']), /칸 수/);
  assert.throws(() => parseBoard(['. x']), /알 수 없는/);
});

test('목표는 가로와 세로로 놓이고, 모두 맞아야 완성이다', () => {
  assert.deepEqual(wordGoals('나무', 1, 1, 'h', 3), [[4, '나'], [5, '무']]);
  assert.deepEqual(wordGoals('나무', 1, 0, 'v', 3), [[1, '나'], [4, '무']]);
  const L = loadLevel({ word: '나무', at: [0, 0, 'h'], map: ['나 .'] });
  assert.equal(isWon(L.cells, L.goals), false);
  assert.equal(isWon(['나', '무'], L.goals), true);
});
