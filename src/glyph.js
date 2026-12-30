// 글꼴 파일 없이 한글을 그린다. 자음은 선 몇 개, 모음은 기둥과 점 달린 짧은 획으로 짜서
// 첫소리·모음·받침을 따로 칠하고 따로 움직일 수 있게 한다. 좌표는 100×100 칸 기준.
import { decompose, isSyllable, vowelVector, unloadFinal } from './hangul.js';

// 0~1 칸 안의 꺾은선. ['o', cx, cy, rx, ry] 는 타원이다.
const LINES = {
  ㄱ: [[0, 0, 1, 0, 1, 1]],
  ㄴ: [[0, 0, 0, 1, 1, 1]],
  ㄷ: [[1, 0, 0, 0, 0, 1, 1, 1]],
  ㄹ: [[0, 0, 1, 0, 1, 0.5, 0, 0.5, 0, 1, 1, 1]],
  ㅁ: [[0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0]],
  ㅂ: [[0, 0, 0, 1, 1, 1, 1, 0], [0, 0.48, 1, 0.48]],
  ㅅ: [[0, 1, 0.5, 0, 1, 1]],
  ㅇ: [['o', 0.5, 0.5, 0.5, 0.5]],
  ㅈ: [[0, 0, 1, 0], [0, 1, 0.5, 0, 1, 1]],
  ㅊ: [[0.32, 0, 0.68, 0], [0, 0.3, 1, 0.3], [0, 1, 0.5, 0.3, 1, 1]],
  ㅋ: [[0, 0, 1, 0, 1, 1], [0, 0.5, 1, 0.5]],
  ㅌ: [[1, 0, 0, 0, 0, 1, 1, 1], [0, 0.5, 1, 0.5]],
  ㅍ: [[0, 0, 1, 0], [0, 1, 1, 1], [0.27, 0, 0.27, 1], [0.73, 0, 0.73, 1]],
  ㅎ: [[0.32, 0, 0.68, 0], [0, 0.27, 1, 0.27], ['o', 0.5, 0.78, 0.38, 0.24]],
};
const DOUBLES = { ㄲ: 'ㄱㄱ', ㄸ: 'ㄷㄷ', ㅃ: 'ㅂㅂ', ㅆ: 'ㅅㅅ', ㅉ: 'ㅈㅈ' };
const n = (v) => Math.round(v * 10) / 10;

function consonant(j, [x, y, w, h], width) {
  const cut = unloadFinal(j);
  const pair = DOUBLES[j] ?? (cut?.rest ? cut.rest + cut.out : null);
  if (pair) {
    const half = w * 0.43;
    return consonant(pair[0], [x, y, half, h], width * 0.86) + consonant(pair[1], [x + w - half, y, half, h], width * 0.86);
  }
  return LINES[j].map((line) => {
    if (line[0] === 'o') {
      const [, cx, cy, rx, ry] = line;
      return `<ellipse cx="${n(x + cx * w)}" cy="${n(y + cy * h)}" rx="${n(rx * w)}" ry="${n(ry * h)}" stroke-width="${n(width)}"/>`;
    }
    let d = '';
    for (let i = 0; i < line.length; i += 2) d += `${i ? 'L' : 'M'}${n(x + line[i] * w)} ${n(y + line[i + 1] * h)}`;
    return `<path d="${d}" stroke-width="${n(width)}"/>`;
  }).join('');
}

const TALL = new Set('ㅏㅐㅑㅒㅓㅔㅕㅖㅣ');
const FLAT = new Set('ㅗㅛㅜㅠㅡ');

/** 글자틀. 모음이 서 있는지 누워 있는지, 받침이 있는지에 따라 자리를 나눈다. */
function frame(v, hasFinal) {
  const { dx } = vowelVector(v);
  const twin = 'ㅐㅒㅔㅖㅙㅞ'.includes(v);
  if (TALL.has(v)) {
    const right = twin ? 88 : dx > 0 ? 74 : 86;
    const room = dx < 0 ? (twin ? 36 : 44) : twin ? 42 : 46;
    return {
      onset: hasFinal ? [14, 16, room - 14, 28] : [14, 26, room - 14, 46],
      post: { x: right, top: hasFinal ? 10 : 12, bottom: hasFinal ? 52 : 88 },
    };
  }
  if (FLAT.has(v)) {
    return hasFinal
      ? { onset: [30, 12, 40, 20], beam: { y: v === 'ㅡ' ? 48 : dx || 'ㅗㅛ'.includes(v) ? 55 : 43, left: 10, right: 90, stem: 12 } }
      : { onset: [28, 14, 44, 32], beam: { y: v === 'ㅡ' ? 72 : 'ㅗㅛ'.includes(v) ? 80 : 62, left: 10, right: 90, stem: 20 } };
  }
  const up = 'ㅘㅙㅚ'.includes(v);
  const right = twin ? 89 : 'ㅘ'.includes(v) ? 78 : 88;
  const beamRight = twin ? 58 : 62;
  return {
    onset: hasFinal ? [16, 11, 32, 18] : [16, 14, 32, 28],
    beam: { y: hasFinal ? (up ? 50 : 40) : v === 'ㅢ' ? 70 : up ? 74 : 58, left: 8, right: beamRight, stem: hasFinal ? 11 : 17 },
    post: { x: right, top: hasFinal ? 8 : 10, bottom: hasFinal ? 58 : 90 },
  };
}

const FINAL_BOX = [28, 67, 48, 21];

function vowel(v, { post, beam }, width) {
  let out = '';
  const line = (x1, y1, x2, y2) => { out += `<path d="M${n(x1)} ${n(y1)}L${n(x2)} ${n(y2)}" stroke-width="${n(width)}"/>`; };
  const arm = (x1, y1, x2, y2) => { line(x1, y1, x2, y2); out += `<circle cx="${n(x2)}" cy="${n(y2)}" r="${n(width * 0.95)}"/>`; };
  if (beam) {
    line(beam.left, beam.y, beam.right, beam.y);
    const mid = (beam.left + beam.right) / 2;
    const spread = (beam.right - beam.left) * 0.17;
    const dir = 'ㅗㅛㅘㅙㅚ'.includes(v) ? -1 : 'ㅜㅠㅝㅞㅟ'.includes(v) ? 1 : 0;
    const xs = 'ㅛㅠ'.includes(v) ? [mid - spread, mid + spread] : [mid];
    if (dir) for (const x of xs) arm(x, beam.y, x, beam.y + dir * beam.stem);
  }
  if (post) {
    const h = post.bottom - post.top;
    const twin = 'ㅐㅒㅔㅖㅙㅞ'.includes(v);
    const main = twin ? post.x - 16 : post.x;
    line(main, post.top, main, post.bottom);
    if (twin) line(post.x, post.top, post.x, post.bottom);
    const side = 'ㅏㅐㅑㅒㅘㅙ'.includes(v) ? 1 : 'ㅓㅔㅕㅖㅝㅞ'.includes(v) ? -1 : 0;
    const ys = 'ㅑㅒㅕㅖ'.includes(v) ? [post.top + h * 0.33, post.top + h * 0.67] : [post.top + h * ('ㅝㅞ'.includes(v) ? 0.36 : 0.5)];
    const reach = side > 0 ? (twin ? 8 : 14) : beam ? 11 : 15;
    if (side) {
      for (const y of ys) {
        if (twin && side > 0) line(main, y, post.x, y);
        arm(main, y, main + side * reach, y);
      }
    }
  }
  return out;
}

/** 음절이나 자음 하나를 SVG 안쪽 마크업으로 그린다. */
export function glyphParts(ch) {
  if (!isSyllable(ch)) return `<g class="f">${consonant(ch, [30, 32, 40, 36], 8)}</g>`;
  const { c, v, f } = decompose(ch);
  const box = frame(v, f !== '');
  const width = f ? 7 : 8;
  return `<g class="c">${consonant(c, box.onset, width)}</g><g class="v">${vowel(v, box, width)}</g>`
    + (f ? `<g class="f">${consonant(f, FINAL_BOX, width)}</g>` : '');
}

export function glyphSvg(ch, cls = '') {
  return `<svg class="glyph ${cls}" viewBox="0 0 100 100" aria-hidden="true">${glyphParts(ch)}</svg>`;
}

/** 받침이 날아갈 때 쓰는 좌표: 받침 칸과 첫소리 칸의 한가운데 */
export function partCenter(ch, part) {
  if (part === 'f') return [FINAL_BOX[0] + FINAL_BOX[2] / 2, FINAL_BOX[1] + FINAL_BOX[3] / 2];
  const { v, f } = decompose(ch);
  const [x, y, w, h] = frame(v, f !== '').onset;
  return [x + w / 2, y + h / 2];
}
