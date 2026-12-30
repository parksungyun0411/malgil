// 장마다 어울리는 판을 많이 만들어 점수순으로 보여 주는 도구. 마음에 드는 것을 골라 src/levels.js 에 옮긴다.
// 실행: node tools/search-levels.mjs <장 번호> [씨앗] [시도 횟수] [낱말...]
import { makeRandom, tryForge } from '../src/forge.js';
import { act } from '../src/engine.js';
import { decompose, vowelVector } from '../src/hangul.js';

const CHAPTERS = {
  1: { words: '나무 바다 노래 구두 두부 모자 포도 고래 나라 누나 토마토 고구마 버스 머리 소나무 자두 사자 거북 가방 만두 도서관', allow: [], only: ['step'], depth: 1, walls: 3, decoys: 1, min: 4, max: 9, dead: 0.2 },
  2: { words: '새 해 개미 참새 바위 사과 가위 의자 우유 야구 여우 고래 무지개 거북 봄 달 별 교과서 화분 감자 노래 화가 대나무 사자 아우', allow: ['merge'], only: ['step', 'merge'], need: ['merge'], depth: 2, walls: 2, decoys: 0, min: 4, max: 11, dead: 0.3 },
  3: { words: '감자 고기 구름 하늘 가을 마음 사람 바람 사랑 이름 그림 우산 운동 수박 국수 만두 가방 종이 편지 안개 저녁 점심 거북 얼음 소금 음악 노을 마을 모음 자음 고무 부모 나비 비누', allow: ['load', 'link'], only: ['step', 'load', 'link', 'merge'], need: ['link'], depth: 2, walls: 2, decoys: 0, min: 5, max: 12, dead: 0.3 },
  4: { words: '우유 요리 사과 과자 휴지 교실 화가 기와 겨울 여름 야구 여우 교과서 화분 편지 안경 연필 이야기 저녁 별', allow: ['merge', 'load', 'link'], only: ['step', 'merge', 'load', 'link'], need: ['merge'], depth: 2, walls: 6, decoys: 0, min: 5, max: 12, dead: 0.3, leap: true },
  5: { words: '포도 토끼 까치 커피 파도 치마 기차 토마토 코끼리 오빠 딸기 뿌리 꽃 아침 편지 연필 김치 코 참새 까닭', allow: ['load', 'link', 'breath', 'tense', 'merge'], depth: 2, walls: 2, decoys: 0, min: 5, max: 12, dead: 0.3, fusion: true },
  6: { words: '닭 흙 값 삶 몫 넋 칡 여덟 수탉 암탉 진흙 까닭 기슭 찰흙', allow: ['load', 'link', 'breath', 'tense', 'merge'], depth: 3, walls: 1, decoys: 0, min: 5, max: 14, dead: 0.3, need: ['load'] },
  7: { words: '한글 글자 모음 자음 받침 낱말 말길 이야기 무지개 어머니 아버지 자전거 고구마 소나무 달팽이 거울 겨울 가을', allow: ['load', 'link', 'breath', 'tense', 'merge'], depth: 3, walls: 2, decoys: 0, min: 7, max: 16, dead: 0.4 },
};

const [chapter, seed = '1', tries = '20000', ...only] = process.argv.slice(2);
const base = CHAPTERS[chapter];
if (!base) throw new Error('장 번호는 1부터 7까지');
const words = only.length ? only : base.words.split(' ');
const rnd = makeRandom(Number(seed));
const best = new Map();
// 눈에 익은 음절. 여기에 없는 글자가 섞인 판은 점수를 깎는다.
const FAMILIAR = new Set(`각간갈감갑값갓강갖같개거걱건걸검것게겨격견결겸경계고곡곧골곰곱곳공곶과관광교구국군굴굽굿궁권귀귤규그극근글금급긋기긴길김깃깊
나낙난날남납낫낮낯낱내너넉넋널넓넣네녀노녹논놀놈농높놓누눅눈눌느늑는늘늠능니님다닥단달담답닷당닻닿대더덕던덜덤덥덧덩덮데도독돈돌돕돗동돛되두둑둘둠둥뒤드득든들듬등디
라락란람랑래러럭런럼럽렁로록론롱루룩룰룸류르른름릇리마막만말맑맛망맞매머먹먼멀멈멋멍메며면명모목몫몬몰몸못몽무묵문물뭇뭉뭐므미민밀밉밑
바박밖반받발밝밤밥방밭배버벅번벌범법벗벙베벼벽변별병볕보복볶본볼봄봉부북분불붉붐붓붕붙브블비빗빚빛사삭산살삶삼삽삿상새샘생샤서석선설섬섭섯성세셔소속손솔솜솟송솥쇼수숙순술숨숫숭숯숲쉬슈스슬슴습승시식신실심십싱
아악안앉않알앓암압앗앙앞애야약얌양얘어억언얹얻얼엄업없엇엉엎에여역연열엷염엽영옆예오옥온올옮옳옴옷옹와완왕왜외요욕용우욱운울움웃웅워원위유육윤율으윽은을읊음읍응의이익인일읽임입잇있잉잎
자작잔잘잠잡잣장잦재저적전절젊점접젓정젖제져조족존졸좁종좋주죽준줄줌줍중쥐즈즉증지직진질짐집짓짖징차착찬찰참창찾채처척천철첨첩청체쳐초촉촌촛총최추축춘출춤충취층치칙친칠침카칼커컵코콩쿠크큰클키
타탁탄탈탑탕태터턱털텅토톡톤통투퉁트특튼틀틈티팀파판팔팥패퍼펴편평포폭표푸풀품풍프피필하학한할함합항해핵햇행향허헐험헛헤혀현형호혹혼홀홍화확환활황회효후훈훌흐흑흔흙흥희흰히힌힘까깎깔깜깨꼬꼭꽃꾸꿀꿈끄끈끌끝끼낚닦따딱딸땀땅때떠떡떼또똑뚜뚝뛰뜨뜰뜻띠빠빨빵뻐뼈뽑뿌뿔쁘삐싸싹쌀쌈썩쏘쑥쓰쓸씨씻짜짝짧째쪽쭉찌찍`);

/** 최단 풀이에 두 칸 건너뛰거나 비껴 뛰는 수가 두 번 넘게 나오는지 */
function leaps(m) {
  let cells = m.cells;
  let n = 0;
  for (const i of m.moves) {
    const { dx, dy } = vowelVector(decompose(cells[i]).v);
    if (Math.abs(dx) + Math.abs(dy) === 2) n++;
    cells = act({ w: m.w, h: m.h, cells }, i).cells;
  }
  return n >= 2;
}

function score(m) {
  const turns = m.rules.filter((r) => r !== 'step').length;
  const kinds = new Set(m.rules.filter((r) => r !== 'step')).size;
  const empty = m.cells.filter((c) => c === '.').length / m.cells.length;
  return Math.min(m.par, 11) + 8 * Math.min(m.stats.dead, 0.85) - 1.2 * Math.log2(m.stats.ways)
    + 1.5 * turns + 2 * kinds - 5 * empty - 1.5 * m.cells.filter((c) => c >= '가' && !FAMILIAR.has(c)).length;
}

for (let k = 0; k < Number(tries); k++) {
  const wide = rnd() < 0.5;
  const spec = { ...base, words, w: wide ? 5 : 4, h: wide ? 4 : 5, walls: Math.floor(rnd() * (base.walls + 1)), decoys: Math.floor(rnd() * (base.decoys + 1)), states: 6000 };
  const m = tryForge(rnd, spec);
  if (!m) continue;
  if (base.fusion && !m.rules.some((r) => r === 'breath' || r === 'tense')) continue;
  if (base.leap && !leaps(m)) continue;
  const list = best.get(m.word) ?? best.set(m.word, []).get(m.word);
  list.push([score(m), m]);
  list.sort((a, b) => b[0] - a[0]);
  list.length = Math.min(list.length, only.length ? 6 : 2);
}

for (const [word, list] of best) for (const [s, m] of list) {
  const at = m.at.map((v) => (typeof v === 'string' ? `'${v}'` : v)).join(', ');
  const map = Array.from({ length: m.h }, (_, y) => `'${m.cells.slice(y * m.w, (y + 1) * m.w).join(' ')}'`);
  console.log(`{ word: '${word}', at: [${at}], map: [${map.join(', ')}] }, // ${s.toFixed(1)}점 ${m.par}수 막다름 ${(100 * m.stats.dead).toFixed(0)}% 수순 ${m.stats.ways} [${m.rules.join(' ')}]`);
}
