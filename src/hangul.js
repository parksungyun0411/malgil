// 한글 음절의 조합·분해와, 게임 규칙이 기대는 자모 연산.
// String.prototype.normalize 를 쓰지 않고 유니코드 산식을 직접 구현한다.

export const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
export const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
export const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];

const BASE = 0xac00;
const COUNT = CHO.length * JUNG.length * JONG.length; // 11172

export function isSyllable(ch) {
  if (typeof ch !== 'string' || ch.length !== 1) return false;
  const n = ch.charCodeAt(0) - BASE;
  return n >= 0 && n < COUNT;
}

export function isConsonant(ch) {
  return typeof ch === 'string' && ch.length === 1 && (CHO.includes(ch) || JONG.includes(ch));
}

/** '각' → { c: 'ㄱ', v: 'ㅏ', f: 'ㄱ' } (받침이 없으면 f 는 '') */
export function decompose(ch) {
  if (!isSyllable(ch)) throw new RangeError(`한글 음절이 아님: ${ch}`);
  const n = ch.charCodeAt(0) - BASE;
  return {
    c: CHO[Math.floor(n / (21 * 28))],
    v: JUNG[Math.floor(n / 28) % 21],
    f: JONG[n % 28],
  };
}

export function compose(c, v, f = '') {
  const i = CHO.indexOf(c);
  const j = JUNG.indexOf(v);
  const k = JONG.indexOf(f);
  if (i < 0 || j < 0 || k < 0) throw new RangeError(`조합할 수 없는 자모: ${c}${v}${f}`);
  return String.fromCharCode(BASE + (i * 21 + j) * 28 + k);
}

// ── 모음 ────────────────────────────────────────────────
// 모음을 짧은 획의 묶음으로 본다. [위, 오른쪽, 아래, 왼쪽, 곁에 선 ㅣ]
// ㅡ 와 ㅣ 는 짧은 획이 없는 바탕이라 방향이 없다.
const STROKES = {
  ㅏ: [0, 1, 0, 0, 0], ㅑ: [0, 2, 0, 0, 0], ㅐ: [0, 1, 0, 0, 1], ㅒ: [0, 2, 0, 0, 1],
  ㅓ: [0, 0, 0, 1, 0], ㅕ: [0, 0, 0, 2, 0], ㅔ: [0, 0, 0, 1, 1], ㅖ: [0, 0, 0, 2, 1],
  ㅗ: [1, 0, 0, 0, 0], ㅛ: [2, 0, 0, 0, 0], ㅚ: [1, 0, 0, 0, 1],
  ㅜ: [0, 0, 1, 0, 0], ㅠ: [0, 0, 2, 0, 0], ㅟ: [0, 0, 1, 0, 1],
  ㅘ: [1, 1, 0, 0, 0], ㅙ: [1, 1, 0, 0, 1],
  ㅝ: [0, 0, 1, 1, 0], ㅞ: [0, 0, 1, 1, 1],
  ㅣ: [0, 0, 0, 0, 1],
};
const BY_STROKES = new Map(Object.entries(STROKES).map(([v, s]) => [s.join(), v]));

/** 모음의 짧은 획을 모두 더한 이동량. ㅏ → {dx:1,dy:0}, ㅘ → {dx:1,dy:-1}, ㅡ → {dx:0,dy:0} */
export function vowelVector(v) {
  const s = STROKES[v];
  if (!s) return { dx: 0, dy: 0 };
  return { dx: s[1] - s[3] || 0, dy: s[2] - s[0] || 0 };
}

/** 두 모음의 획을 더해 나오는 모음. 그런 모음이 한글에 없으면 null. 순서는 상관없다. */
export function addVowels(a, b) {
  if (a === 'ㅢ' || b === 'ㅢ') return null;
  if (a === 'ㅡ' || b === 'ㅡ') {
    const other = a === 'ㅡ' ? b : a;
    return other === 'ㅣ' ? 'ㅢ' : other;
  }
  const sum = STROKES[a].map((n, i) => n + STROKES[b][i]);
  return BY_STROKES.get(sum.join()) ?? null;
}

/** 규칙 책에 싣는 모음 더하기 표 [[모음, 모음, 합], ...]. ㅡ 는 거의 모든 모음과 합쳐지므로 표에서 빼고 글로 적는다. */
export function vowelSums() {
  const order = [...'ㅗㅜㅏㅓㅑㅕㅐㅔㅚㅟㅘㅝㅣ'];
  return order.flatMap((a, i) => order.slice(i).map((b) => [a, b, addVowels(a, b)])).filter(([, , v]) => v);
}

// ── 받침 ────────────────────────────────────────────────
const CLUSTERS = {
  ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ',
  ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
};
const PAIRS = new Map([
  ...Object.entries(CLUSTERS).map(([k, p]) => [p, k]),
  ['ㄱㄱ', 'ㄲ'], ['ㅅㅅ', 'ㅆ'],
]);

/** 받침 f 에 자음 j 를 하나 더 싣는다. 실을 수 없으면 null. */
export function loadFinal(f, j) {
  if (f === '') return JONG.includes(j) ? j : null;
  return PAIRS.get(f + j) ?? null;
}

/** 맨 나중에 실은 받침부터 내린다. 'ㄺ' → { rest: 'ㄹ', out: 'ㄱ' }, 'ㄲ' → { rest: '', out: 'ㄲ' } */
export function unloadFinal(f) {
  if (f === '') return null;
  const pair = CLUSTERS[f];
  return pair ? { rest: pair[0], out: pair[1] } : { rest: '', out: f };
}

// ── 자음끼리 만났을 때 ────────────────────────────────────
const BREATHY = { ㄱ: 'ㅋ', ㄷ: 'ㅌ', ㅂ: 'ㅍ', ㅈ: 'ㅊ' };
const TENSE = { ㄱ: 'ㄲ', ㄷ: 'ㄸ', ㅂ: 'ㅃ', ㅅ: 'ㅆ', ㅈ: 'ㅉ' };

/** 받침 a 가 첫소리 b 와 합쳐진 첫소리. ㄱ+ㅎ → ㅋ(거센소리), ㄱ+ㄱ → ㄲ(된소리), 그 밖에는 null */
export function fuseConsonants(a, b) {
  if (a === b) return TENSE[a] ?? null;
  if (b === 'ㅎ') return BREATHY[a] ?? null;
  if (a === 'ㅎ') return BREATHY[b] ?? null;
  return null;
}
