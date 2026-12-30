// 말판을 만드는 대장간. 완성된 낱말에서 시작해 규칙을 거꾸로 밟으며 글자를 흩어 놓고,
// 풀이기로 끝까지 풀리는지 확인한 판만 내보낸다. 같은 씨앗은 늘 같은 판을 만든다.
import { JUNG, compose, decompose, vowelVector, addVowels, loadFinal, unloadFinal, fuseConsonants, isSyllable } from './hangul.js';
import { FLOOR, WALL, wordGoals } from './engine.js';
import { solve, survey } from './solver.js';
import { WORDS } from './words.js';

/** mulberry32. 씨앗이 같으면 같은 수열을 낸다. */
export function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 문자열을 32비트 씨앗으로 바꾼다(FNV-1a). */
export function seedFrom(text) {
  let h = 0x811c9dc5;
  for (const ch of text) h = Math.imul(h ^ ch.codePointAt(0), 0x01000193);
  return h >>> 0;
}

const pick = (rnd, xs) => xs[Math.floor(rnd() * xs.length)];

const MERGES = new Map(JUNG.map((v) => [v, []]));
for (const a of JUNG) for (const b of JUNG) {
  const v = addVowels(a, b);
  if (v) MERGES.get(v).push([a, b]);
}
const MOVERS = [...'ㅏㅏㅏㅓㅓㅓㅗㅗㅗㅜㅜㅜㅑㅕㅛㅠㅘㅝ'];
const GIVER_HEADS = [...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅎ'];
const FUSIONS = { ㅋ: ['ㄱ', 'ㅎ'], ㅌ: ['ㄷ', 'ㅎ'], ㅍ: ['ㅂ', 'ㅎ'], ㅊ: ['ㅈ', 'ㅎ'], ㄲ: ['ㄱ', 'ㄱ'], ㄸ: ['ㄷ', 'ㄷ'], ㅃ: ['ㅂ', 'ㅂ'], ㅆ: ['ㅅ', 'ㅅ'], ㅉ: ['ㅈ', 'ㅈ'] };

class Clash extends Error {}

/** 글자 하나가 (x, y) 에서 완성되도록 재료를 판에 놓는다. 자리가 겹치면 Clash 를 던진다. */
function lay(ctx, syl, x, y, depth) {
  const { rnd, w, h, cells, allow } = ctx;
  const put = (px, py, s) => {
    if (px < 0 || py < 0 || px >= w || py >= h || cells[py * w + px] !== FLOOR) throw new Clash();
    cells[py * w + px] = s;
  };
  const { c, v, f } = decompose(syl);
  const vec = vowelVector(v);
  const moves = vec.dx !== 0 || vec.dy !== 0;

  // 움직이는 글자는 몇 걸음 뒤에서 완성되어 걸어온 것으로 둔다
  if (moves && depth > 0) {
    const back = Math.floor(rnd() * 4);
    x -= vec.dx * back;
    y -= vec.dy * back;
    if (x < 0 || y < 0 || x >= w || y >= h) throw new Clash();
  }
  if (depth <= 0) return put(x, y, syl);

  const ways = [['whole', 0.35]];
  const cut = unloadFinal(f);
  if (cut && allow.has('load') && moves && loadFinal(cut.rest, cut.out) === f) ways.push(['load', 1.2]);
  if (allow.has('link') && c !== 'ㅇ' && loadFinal('', c)) ways.push(['link', 1.4]);
  if (allow.has('merge')) ways.push(['merge', 1.1]);
  if (FUSIONS[c] && allow.has(c === 'ㄲ' || !FUSIONS[c].includes('ㅎ') ? 'tense' : 'breath')) ways.push(['fuse', 2.5]);
  let roll = rnd() * ways.reduce((s, [, p]) => s + p, 0);
  const way = ways.find(([, p]) => (roll -= p) < 0)?.[0] ?? 'whole';

  const giveTo = (cargo, tx, ty) => {
    const gv = pick(rnd, MOVERS);
    const d = vowelVector(gv);
    lay(ctx, compose(pick(rnd, GIVER_HEADS), gv, cargo), tx - d.dx, ty - d.dy, depth - 1);
  };
  if (way === 'whole') return put(x, y, syl);
  if (way === 'load') {
    put(x, y, cut.out);
    return lay(ctx, compose(c, v, cut.rest), x - vec.dx, y - vec.dy, depth - 1);
  }
  if (way === 'link') {
    put(x, y, compose('ㅇ', v, f));
    return giveTo(c, x, y);
  }
  if (way === 'fuse') {
    const [a, b] = FUSIONS[c];
    put(x, y, compose(b, v, f));
    return giveTo(a, x, y);
  }
  // ㅡ 는 무엇을 만나도 자리만 내주는 싱거운 짝이라 가끔만 쓴다
  const plain = rnd() < 0.2;
  const options = MERGES.get(v).filter(([a, b]) => {
    if (!plain && (a === 'ㅡ' || b === 'ㅡ')) return false;
    const da = vowelVector(a);
    const db = vowelVector(b);
    return da.dx || da.dy || db.dx || db.dy;
  });
  if (!options.length) throw new Clash();
  const [a, b] = pick(rnd, options);
  const head = [compose(c, a), vowelVector(a)];
  const tail = [compose('ㅇ', b, f), vowelVector(b)];
  const canHead = head[1].dx || head[1].dy;
  const canTail = tail[1].dx || tail[1].dy;
  const [mover, sitter] = canHead && (!canTail || rnd() < 0.5) ? [head, tail] : [tail, head];
  put(x, y, sitter[0]);
  return lay(ctx, mover[0], x - mover[1].dx, y - mover[1].dy, depth - 1);
}

/** 말도 담도 목표도 없는 바깥 줄을 잘라 낸다. */
export function crop({ w, h, cells, goals }) {
  const used = (x, y) => cells[y * w + x] !== FLOOR || goals.some(([g]) => g === y * w + x);
  const xs = [];
  const ys = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (used(x, y)) { xs.push(x); ys.push(y); }
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const nw = Math.max(...xs) - x0 + 1;
  const nh = Math.max(...ys) - y0 + 1;
  const out = [];
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) out.push(cells[(y + y0) * w + x + x0]);
  return { w: nw, h: nh, cells: out, goals: goals.map(([g, s]) => [(Math.floor(g / w) - y0) * nw + (g % w) - x0, s]), x0, y0 };
}

/**
 * 판 하나를 한 번 시도한다. 조건에 맞지 않으면 null.
 * spec: { words, w, h, depth, walls, decoys, allow, min, max, dead, states }
 */
export function tryForge(rnd, spec) {
  const { w, h } = spec;
  const word = pick(rnd, spec.words);
  const n = [...word].length;
  const dir = n <= w && (n > h || rnd() < 0.7) ? 'h' : 'v';
  if (n > (dir === 'h' ? w : h)) return null;
  const x = Math.floor(rnd() * (w - (dir === 'h' ? n : 1) + 1));
  const y = Math.floor(rnd() * (h - (dir === 'v' ? n : 1) + 1));
  const cells = Array(w * h).fill(FLOOR);
  const goals = wordGoals(word, x, y, dir, w);
  const ctx = { rnd, w, h, cells, allow: new Set(spec.allow) };
  try {
    for (const [i, s] of goals) lay(ctx, s, i % w, Math.floor(i / w), spec.depth);
  } catch (e) {
    if (e instanceof Clash) return null;
    throw e;
  }
  const scatter = (count, what) => {
    for (let k = 0; k < count; k++) {
      const i = Math.floor(rnd() * cells.length);
      if (cells[i] === FLOOR && !goals.some(([g]) => g === i)) cells[i] = what();
    }
  };
  scatter(spec.decoys ?? 0, () => compose(pick(rnd, GIVER_HEADS), pick(rnd, MOVERS)));
  scatter(spec.walls ?? 0, () => WALL);

  const board = crop({ w, h, cells, goals });
  const best = solve(board, spec.states ?? 8000);
  if (!best?.moves || best.moves.length < spec.min || best.moves.length > spec.max) return null;
  if (spec.need && !spec.need.every((r) => best.rules.includes(r))) return null;
  const stats = survey(board, spec.states ?? 8000);
  if (!stats || stats.dead < (spec.dead ?? 0)) return null;
  if (spec.only && [...stats.rules].some((r) => !spec.only.includes(r))) return null;
  return {
    word, at: [x - board.x0, y - board.y0, dir],
    w: board.w, h: board.h, cells: board.cells, goals: board.goals,
    par: best.moves.length, moves: best.moves, rules: best.rules, stats,
  };
}

const TWO_OR_THREE = WORDS.map(([word]) => word).filter((s) => [...s].length >= 2);

/** 끝없는 길의 stage 번째 판. 뒤로 갈수록 수가 길어지고 막다른 길이 늘어난다. */
export function forgeEndless(seed, stage) {
  const level = Math.min(stage, 12);
  const spec = {
    words: TWO_OR_THREE,
    w: level < 3 ? 4 : 5,
    h: level < 5 ? 4 : 5,
    depth: level < 4 ? 1 : 2,
    walls: 2 + Math.floor(level / 4),
    decoys: level < 6 ? 0 : 1,
    allow: ['merge', 'load', 'link', 'breath', 'tense'],
    min: 3 + Math.floor(level / 2),
    max: 8 + level,
    dead: Math.min(0.15 + level * 0.03, 0.45),
  };
  const rnd = makeRandom((seed ^ Math.imul(stage + 1, 0x9e3779b1)) >>> 0);
  for (let k = 0; ; k++) {
    // 조건을 못 맞춘 채 오래 돌지 않도록 400번마다 문턱을 한 단계 낮춘다
    if (k > 0 && k % 400 === 0) { spec.min = Math.max(2, spec.min - 1); spec.dead = Math.max(0, spec.dead - 0.1); }
    const made = tryForge(rnd, spec);
    if (made) return made;
  }
}

/** 판에 놓인 말의 수 */
export function pieceCount(cells) {
  return cells.filter(isSyllable).length;
}
