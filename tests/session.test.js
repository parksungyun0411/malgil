import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSession } from '../src/session.js';
import { createStore, resumeAt, nextDaily, roadAfter } from '../src/store.js';
import { createAudio } from '../src/audio.js';
import { shareText } from '../src/share.js';
import { loadLevel } from '../src/engine.js';
import { LEVELS } from '../src/levels.js';
import { glyphParts, partCenter } from '../src/glyph.js';
import { TEXT } from '../src/i18n.js';
import { CHO, JUNG, JONG, compose } from '../src/hangul.js';

const level = () => loadLevel(LEVELS.find((l) => l.id === '2-5'));

test('두고, 되돌리고, 처음으로', () => {
  const s = createSession(level());
  const first = s.cells.join('');
  assert.ok(s.play(12).ok);
  assert.equal(s.count, 1);
  assert.equal(s.play(0).ok, false);
  assert.equal(s.count, 1, '막힌 수는 세지 않는다');
  assert.equal(s.undo(), 12);
  assert.equal(s.cells.join(''), first);
  assert.equal(s.undo(), null);
  s.play(12);
  s.play(9);
  s.reset();
  assert.deepEqual([s.count, s.cells.join('')], [0, first]);
});

test('도움만 따라가면 최단 수로 완성되고, 막다른 상태에서는 null 을 준다', () => {
  const s = createSession(level());
  while (!s.won) s.play(s.hint());
  assert.equal(s.count, 4);
  assert.equal(s.chant, 'ㅗㅗㅘㅘ');
  s.reset();
  s.play(6);
  assert.equal(s.hint(), null);
});

test('저장해 둔 수로 판을 이어 두고, 맞지 않는 기록이면 처음 상태로 둔다', () => {
  const a = createSession(level());
  a.play(12);
  a.play(9);
  const b = createSession(level());
  b.resume(a.moves);
  assert.deepEqual([b.count, b.cells.join(''), b.chant], [2, a.cells.join(''), a.chant]);
  assert.equal(b.undo(), 9);
  assert.equal(b.count, 1);
  while (!a.won) a.play(a.hint());
  for (const bad of [[12, 0], [999], a.moves]) {
    const c = createSession(level());
    c.resume(bad);
    assert.deepEqual([c.count, c.cells.join('')], [0, level().cells.join('')], bad.join());
  }
});

test('기록은 더 적은 수로 풀었을 때만 바뀌고 다시 열어도 남는다', () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const store = createStore(storage);
  store.record('1-1', 5);
  store.record('1-1', 7);
  assert.equal(store.get('best')['1-1'], 5);
  store.record('1-1', 3);
  assert.equal(createStore(storage).get('best')['1-1'], 3);
});

test('탭 두 개가 같은 저장소를 번갈아 써도 서로의 기록을 지우지 않는다', () => {
  const box = new Map();
  const storage = { getItem: (k) => box.get(k) ?? null, setItem: (k, v) => box.set(k, v) };
  const [a, b] = [createStore(storage), createStore(storage)];
  a.record('1-1', 5);
  a.set('sound', false);
  a.set('longest', 4);
  a.set('daily', { date: '2026-12-30', done: [1] });
  b.record('1-2', 3);
  b.record('1-1', 7);
  b.set('longest', 2);
  b.set('daily', { date: '2026-12-30', done: [2] });
  const saved = createStore(storage);
  assert.deepEqual(saved.get('best'), { '1-1': 5, '1-2': 3 });
  assert.equal(saved.get('sound'), false);
  assert.equal(saved.get('longest'), 4);
  assert.deepEqual(saved.get('daily'), { date: '2026-12-30', done: [1, 2] });
  b.set('daily', { date: '2026-12-31', done: [3] });
  b.set('going', null);
  a.set('lang', 'en');
  assert.deepEqual(createStore(storage).get('daily'), { date: '2026-12-31', done: [3] }, '지난 날의 기록이 돌아오지 않는다');
  assert.equal(b.get('lang'), null);
  b.refresh();
  assert.equal(b.get('lang'), 'en');
});

test('공간이 꽉 차 쓰기만 실패해도 이번 방문의 기록과 설정이 남고, 다시 써지면 한꺼번에 저장한다', () => {
  const storage = {
    text: JSON.stringify({ best: { '1-1': 4 }, sound: true, endless: { seed: 7, stage: 3 }, last: '1-1' }),
    full: true,
    getItem() { return this.text; },
    setItem(_, v) { if (this.full) throw new Error('꽉 참'); this.text = v; },
  };
  const store = createStore(storage);
  assert.equal(store.failed, false);
  store.set('sound', false);
  store.set('endless', { seed: 7, stage: 4 });
  store.record('1-2', 2);
  store.record('1-1', 3);
  store.set('last', '1-3');
  assert.deepEqual(['sound', 'endless', 'last', 'best'].map(store.get), [false, { seed: 7, stage: 4 }, '1-3', { '1-1': 3, '1-2': 2 }]);
  assert.equal(store.failed, true);
  storage.text = JSON.stringify({ best: { '1-1': 4, '2-1': 6 }, sound: true, lang: 'en' }); // 그사이 다른 탭이 저장했다
  store.refresh();
  assert.deepEqual(['sound', 'lang', 'best'].map(store.get), [false, 'en', { '1-1': 3, '1-2': 2, '2-1': 6 }]);
  storage.full = false;
  store.set('longest', 4);
  assert.equal(store.failed, false);
  const saved = createStore(storage);
  assert.deepEqual(['sound', 'endless', 'last', 'best', 'longest'].map(saved.get), [false, { seed: 7, stage: 4 }, '1-3', { '1-1': 3, '1-2': 2, '2-1': 6 }, 4]);
});

test('저장소가 없거나 값이 깨져도 처음 상태로 시작한다', () => {
  const broken = createStore({ getItem: () => '{깨짐', setItem() { throw new Error('막힘'); } });
  broken.set('sound', false);
  assert.equal(broken.get('sound'), false);
  assert.equal(createStore(null).get('last'), '1-1');
});

test('모양이 어긋난 저장값은 그 항목만 처음 값으로 돌린다', () => {
  const load = (saved) => createStore({ getItem: () => JSON.stringify(saved) });
  assert.deepEqual(load({ best: null }).get('best'), {});
  assert.deepEqual(load({ best: { '1-1': 3, '1-2': '<b>', '1-3': -1 } }).get('best'), { '1-1': 3 });
  const s = load({ lang: 'fr', last: 5, sound: 'x', endless: { seed: '1', stage: 1 }, longest: '<img>', daily: { date: '2026-12-30' }, going: { at: '2-1', moves: [-1] }, best: { '2-1': 3 } });
  assert.deepEqual(['lang', 'last', 'sound', 'endless', 'longest', 'daily', 'going'].map(s.get), [null, '1-1', true, null, 0, null, null]);
  assert.equal(s.get('best')['2-1'], 3);
  // 주소로 열 수 없는 길은 버린다. 남겨 두면 끝없는 길을 눌러도 목록으로 돌아온다
  for (const endless of [{ seed: 12345678901, stage: 1 }, { seed: 5, stage: 10000 }]) assert.equal(load({ endless }).get('endless'), null);
  for (const odd of [[], 3, 'x', null]) assert.equal(load(odd).get('sound'), true);
  const good = { best: { '1-1': 3 }, last: '1-2', lang: 'en', sound: false, endless: { seed: 0, stage: 4 }, longest: 3, daily: { date: '2026-12-30', done: [1, 2] }, going: { at: '2-1', moves: [0, 3] } };
  const kept = load(good);
  for (const k of Object.keys(good)) assert.deepEqual(kept.get(k), good[k]);
});

test('이어서 할 판은 아직 못 푼 판이다', () => {
  const ids = ['1-1', '1-2', '1-3'];
  assert.equal(resumeAt(ids, '1-1', {}), '1-1');
  assert.equal(resumeAt(ids, '1-2', { '1-2': 3 }), '1-3');
  assert.equal(resumeAt(ids, '1-3', { '1-2': 3, '1-3': 3 }), '1-1');
  assert.equal(resumeAt(ids, '없는 판', { '1-1': 3 }), '1-2');
  assert.equal(resumeAt(ids, '1-1', { '1-1': 1, '1-2': 1, '1-3': 1 }), '1-3');
});

test('오늘의 말판은 푼 개수가 아니라 아직 못 푼 번호로 이어진다', () => {
  assert.deepEqual([[], [1], [2], [2, 3], [1, 3], [1, 2, 3]].map((done) => nextDaily(done)), [1, 2, 1, 1, 2, undefined]);
  // n번을 풀고 나서 갈 곳. 뒤쪽부터 찾고, 없으면 앞에 남은 판으로 간다
  assert.deepEqual([nextDaily([], 1), nextDaily([2], 1), nextDaily([2], 3), nextDaily([1, 2], 3)], [2, 3, 1, undefined]);
});

test('남이 보낸 끝없는 길을 열어도 내 길의 기록은 그대로다', () => {
  const mine = { seed: 77, stage: 7 };
  assert.deepEqual(roadAfter(null, 5, 3), { seed: 5, stage: 3 }, '내 길이 없으면 연 길이 내 길이 된다');
  assert.deepEqual(roadAfter(mine, 77, 8), { seed: 77, stage: 8 }, '내 길의 다음 판');
  assert.equal(roadAfter(mine, 5, 1), mine, '다른 길');
  assert.equal(roadAfter(mine, 77, 3), mine, '내 길의 지난 판');
  assert.equal(roadAfter(mine, 77, 20), mine, '내 길을 받아 더 멀리 간 사람의 판');
});

test('소리를 여는 일이 거부돼도 처리하지 않은 오류가 남지 않는다', async () => {
  const value = { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} };
  const node = { frequency: value, gain: value, Q: {}, connect: (next) => next, start() {}, stop() {} };
  let asked = 0;
  globalThis.AudioContext = class {
    state = 'suspended';
    currentTime = 0;
    resume() { asked += 1; return Promise.reject(new Error('페이지를 떠남')); }
    createOscillator() { return node; }
    createGain() { return node; }
    createBiquadFilter() { return node; }
  };
  const lost = [];
  const note = (error) => lost.push(error.message);
  process.on('unhandledRejection', note);
  createAudio(() => true).say('아');
  await new Promise((done) => { setTimeout(done, 5); });
  process.off('unhandledRejection', note);
  delete globalThis.AudioContext;
  assert.ok(asked > 0);
  assert.deepEqual(lost, []);
});

test('공유 글에는 낱말, 수, 모음, 주소가 들어간다', () => {
  const base = { title: '말길 2-3', word: '사과', chant: 'ㅗㅗㅘㅘ', url: 'https://example.test/#2-3' };
  assert.equal(shareText({ ...base, count: 4, par: 4, lang: 'ko' }), '말길 2-3 「사과」\n4수 (최소 4수) ◎\nㅗㅗㅘㅘ\nhttps://example.test/#2-3');
  assert.ok(!shareText({ ...base, count: 6, par: 4, lang: 'en' }).includes('◎'));
});

test('모든 첫소리·모음·받침을 칸 안에 그린다', () => {
  const inside = (svg, what) => {
    for (const [, x, y] of svg.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)) assert.ok(x >= 4 && x <= 96 && y >= 4 && y <= 96, `${what} ${x},${y}`);
    assert.ok(!svg.includes('NaN') && !svg.includes('undefined'), what);
  };
  for (const c of CHO) for (const v of JUNG) inside(glyphParts(compose(c, v)), c + v);
  for (const v of JUNG) for (const f of JONG) inside(glyphParts(compose('ㅎ', v, f)), v + f);
  for (const f of JONG.slice(1)) inside(glyphParts(f), f);
  assert.equal(partCenter('각', 'c').length, 2);
});

test('짧은 획의 점은 그 모음이 움직이는 쪽에 찍힌다', () => {
  const dots = (s) => [...glyphParts(s).matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const post = (s) => Number(/class="v"><path d="M([\d.]+)/.exec(glyphParts(s))[1]);
  assert.ok(dots('가')[0][0] > post('가') && dots('거')[0][0] < post('거'));
  assert.equal(dots('갸').length, 2);
  assert.equal(dots('교').length, 2);
  assert.equal(dots('그').length + dots('기').length, 0);
});

test('한국어와 영어 문구의 열쇠가 서로 같다', () => {
  const keys = (o, at = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, `${at}${k}.`) : [`${at}${k}`]));
  assert.deepEqual(keys(TEXT.ko).sort(), keys(TEXT.en).sort());
  for (const id of Object.keys(TEXT.ko.notes)) assert.ok(LEVELS.some((l) => l.id === id), id);
});

test('공유 카드 그림이 저장소에 있고, 적어 둔 크기와 같다', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const meta = (name) => new RegExp(`property="og:${name}" content="([^"]+)"`).exec(html)[1];
  assert.ok(meta('image').startsWith(meta('url')));
  const png = readFileSync(new URL(`../${meta('image').slice(meta('url').length)}`, import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [Number(meta('image:width')), Number(meta('image:height'))]);
});
