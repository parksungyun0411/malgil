import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHO, JUNG, JONG, isSyllable, isConsonant, decompose, compose,
  vowelVector, addVowels, vowelSums, loadFinal, unloadFinal, fuseConsonants,
} from '../src/hangul.js';

test('현대 한글 음절 11,172자를 모두 분해했다가 다시 조합하면 제자리다', () => {
  for (let n = 0xac00; n <= 0xd7a3; n++) {
    const s = String.fromCharCode(n);
    const { c, v, f } = decompose(s);
    assert.equal(compose(c, v, f), s);
  }
});

test('분해 결과가 유니코드 표준 정규화(NFD)와 같다', () => {
  for (let n = 0xac00; n <= 0xd7a3; n++) {
    const s = String.fromCharCode(n);
    const { c, v, f } = decompose(s);
    const nfd = [...s.normalize('NFD')].map((x) => x.codePointAt(0));
    assert.equal(nfd[0] - 0x1100, CHO.indexOf(c));
    assert.equal(nfd[1] - 0x1161, JUNG.indexOf(v));
    assert.equal(nfd[2] === undefined ? 0 : nfd[2] - 0x11a7, JONG.indexOf(f));
  }
});

test('자모 표의 크기는 첫소리 19, 모음 21, 받침 28(없음 포함)', () => {
  assert.deepEqual([CHO.length, JUNG.length, JONG.length], [19, 21, 28]);
  assert.equal(new Set([...CHO, ...JUNG]).size, 40);
});

test('한글 음절이 아닌 것을 가려낸다', () => {
  for (const s of ['ㄱ', 'ㅏ', 'a', '', '가나', '\ud7a4', '\uabff', null, 3]) assert.equal(isSyllable(s), false);
  assert.ok(isSyllable('가') && isSyllable('힣'));
  assert.ok(isConsonant('ㄳ') && isConsonant('ㅃ') && !isConsonant('ㅏ') && !isConsonant('') && !isConsonant('가'));
});

test('조합할 수 없는 자모는 오류를 던진다', () => {
  assert.throws(() => compose('ㅏ', 'ㅏ'), RangeError);
  assert.throws(() => compose('ㄱ', 'ㅏ', 'ㄸ'), RangeError);
  assert.throws(() => decompose('A'), RangeError);
});

test('짧은 획의 방향이 곧 이동 방향이다', () => {
  const want = { ㅏ: [1, 0], ㅓ: [-1, 0], ㅗ: [0, -1], ㅜ: [0, 1], ㅑ: [2, 0], ㅕ: [-2, 0], ㅛ: [0, -2], ㅠ: [0, 2], ㅘ: [1, -1], ㅝ: [-1, 1], ㅡ: [0, 0], ㅣ: [0, 0], ㅢ: [0, 0] };
  for (const [v, [dx, dy]] of Object.entries(want)) assert.deepEqual(vowelVector(v), { dx, dy }, v);
});

test('곁에 선 ㅣ 는 방향을 바꾸지 않는다', () => {
  for (const [a, b] of ['ㅏㅐ', 'ㅑㅒ', 'ㅓㅔ', 'ㅕㅖ', 'ㅗㅚ', 'ㅜㅟ', 'ㅘㅙ', 'ㅝㅞ']) assert.deepEqual(vowelVector(a), vowelVector(b));
});

test('양성 모음은 오른쪽과 위, 음성 모음은 왼쪽과 아래로만 간다', () => {
  for (const v of 'ㅏㅐㅑㅒㅗㅘㅙㅚㅛ') { const { dx, dy } = vowelVector(v); assert.ok(dx >= 0 && dy <= 0 && dx - dy > 0, v); }
  for (const v of 'ㅓㅔㅕㅖㅜㅝㅞㅟㅠ') { const { dx, dy } = vowelVector(v); assert.ok(dx <= 0 && dy >= 0 && dy - dx > 0, v); }
});

test('모음을 더하면 이동량도 더해지고, 순서는 상관없다', () => {
  let made = 0;
  for (const a of JUNG) for (const b of JUNG) {
    const sum = addVowels(a, b);
    assert.equal(sum, addVowels(b, a));
    if (!sum) continue;
    made++;
    const [p, q, r] = [a, b, sum].map(vowelVector);
    assert.deepEqual(r, { dx: p.dx + q.dx, dy: p.dy + q.dy }, `${a}+${b}`);
  }
  assert.ok(made > 40);
});

test('모음 더하기의 대표 짝', () => {
  const table = { ㅏㅣ: 'ㅐ', ㅓㅣ: 'ㅔ', ㅗㅏ: 'ㅘ', ㅜㅓ: 'ㅝ', ㅏㅏ: 'ㅑ', ㅗㅗ: 'ㅛ', ㅘㅣ: 'ㅙ', ㅗㅐ: 'ㅙ', ㅡㅣ: 'ㅢ', ㅡㅓ: 'ㅓ', ㅡㅡ: 'ㅡ' };
  for (const [k, v] of Object.entries(table)) assert.equal(addVowels(k[0], k[1]), v, k);
  for (const k of ['ㅏㅓ', 'ㅗㅜ', 'ㅏㅜ', 'ㅗㅓ', 'ㅣㅣ', 'ㅑㅏ', 'ㅢㅏ']) assert.equal(addVowels(k[0], k[1]), null, k);
});

test('규칙 책의 모음 더하기 표에는 합쳐지는 짝이 모두 있고, 표에서 뺀 ㅡ 와 ㅢ 는 글로 적은 대로다', () => {
  const pair = (a, b, v) => `${[a, b].sort().join('+')}=${v}`;
  const rest = JUNG.filter((v) => v !== 'ㅡ');
  const real = rest.flatMap((a, i) => rest.slice(i).filter((b) => addVowels(a, b)).map((b) => pair(a, b, addVowels(a, b))));
  assert.deepEqual(vowelSums().map(([a, b, v]) => pair(a, b, v)).sort(), real.sort());
  for (const v of JUNG) assert.equal(addVowels('ㅢ', v), null, `ㅢ+${v}`);
  for (const v of rest.filter((x) => x !== 'ㅢ')) assert.equal(addVowels('ㅡ', v), v === 'ㅣ' ? 'ㅢ' : v, `ㅡ+${v}`);
});

test('받침은 한글에 있는 짝만 둘까지 싣는다', () => {
  assert.equal(loadFinal('', 'ㅁ'), 'ㅁ');
  assert.equal(loadFinal('', 'ㄸ'), null);
  assert.equal(loadFinal('ㄹ', 'ㄱ'), 'ㄺ');
  assert.equal(loadFinal('ㄱ', 'ㄹ'), null);
  assert.equal(loadFinal('ㅅ', 'ㅅ'), 'ㅆ');
  assert.equal(loadFinal('ㄺ', 'ㅅ'), null);
});

test('겹받침은 뒤의 자음부터 내리고, 내린 것을 다시 실으면 원래대로다', () => {
  assert.deepEqual(unloadFinal('ㄺ'), { rest: 'ㄹ', out: 'ㄱ' });
  assert.deepEqual(unloadFinal('ㄲ'), { rest: '', out: 'ㄲ' });
  assert.equal(unloadFinal(''), null);
  for (const f of JONG.slice(1)) {
    const { rest, out } = unloadFinal(f);
    assert.equal(loadFinal(rest, out), f, f);
  }
});

test('ㅎ 은 거센소리를, 같은 자음은 된소리를 만든다', () => {
  assert.deepEqual([...'ㄱㄷㅂㅈ'].map((x) => fuseConsonants(x, 'ㅎ')).join(''), 'ㅋㅌㅍㅊ');
  assert.deepEqual([...'ㄱㄷㅂㅈ'].map((x) => fuseConsonants('ㅎ', x)).join(''), 'ㅋㅌㅍㅊ');
  assert.deepEqual([...'ㄱㄷㅂㅅㅈ'].map((x) => fuseConsonants(x, x)).join(''), 'ㄲㄸㅃㅆㅉ');
  for (const [a, b] of ['ㄱㄴ', 'ㅎㅎ', 'ㅁㅁ', 'ㅅㅎ', 'ㄱㄷ']) assert.equal(fuseConsonants(a, b), null);
});
