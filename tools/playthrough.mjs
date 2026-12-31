// 실제 브라우저에서 처음부터 끝까지 두는 확인용 스크립트.
// 실행: PLAYWRIGHT=<playwright 가 설치된 폴더> node tools/playthrough.mjs [--shots]
// BROWSER=webkit 또는 firefox 를 주면 그 브라우저에서 길 이야기 완주, 자판으로 누른 뒤의 초점, 저장만 확인한다.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from './serve.mjs';
import { pressEach, tabDuring, blocked, full } from './checks.mjs';
import { LEVELS } from '../src/levels.js';
import { loadLevel, act, speak, FLOOR, WALL } from '../src/engine.js';
import { JUNG, addVowels, isSyllable } from '../src/hangul.js';
import { solve } from '../src/solver.js';
import { forgeEndless, seedFrom } from '../src/forge.js';

const playwright = createRequire(join(process.env.PLAYWRIGHT ?? process.cwd(), 'x.js'))('playwright');
const kind = process.env.BROWSER ?? 'chromium';
const main = kind === 'chromium';
const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));
const { server, url } = await serve();
const browser = await playwright[kind].launch();
const problems = [];
const check = (ok, what) => { if (!ok) problems.push(what); };

async function open(name, options, init) {
  const context = await browser.newContext({ locale: 'ko-KR', ...options });
  const page = await context.newPage();
  if (init) await page.addInitScript(init);
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') problems.push(`${name} 콘솔: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`${name} 예외: ${e.message}`));
  page.on('request', (r) => { if (!r.url().startsWith(url) && !r.url().startsWith('data:')) problems.push(`${name} 외부 요청: ${r.url()}`); });
  return page;
}

/** 화면의 말이 규칙 모듈의 판과 같은지 본다 */
async function sameBoard(page, cells, what) {
  const shown = await page.$$eval('.layer > *', (els) => els.map((e) => [Number(e.dataset.at), e.dataset.s]));
  const want = cells.map((s, i) => [i, s]).filter(([, s]) => s !== FLOOR && s !== WALL);
  const key = (xs) => xs.map((x) => x.join(':')).sort().join(' ');
  check(key(shown) === key(want), `${what}: 화면 ${key(shown)} / 규칙 ${key(want)}`);
}

/**
 * 목표 꼬리표가 어떤 글자의 획도 가리지 않는지 본다.
 * 획의 getBoundingClientRect 는 굵기를 넣는 방식이 브라우저마다 달라서, 100×100 좌표와 굵기로 자리를 직접 셈한다.
 */
async function tagsClear(page, what) {
  const hit = await page.evaluate(() => {
    const tags = [...document.querySelectorAll('.goal.covered .tag')].map((e) => e.getBoundingClientRect());
    for (const el of document.querySelectorAll('.layer > *')) {
      const svg = el.querySelector('svg');
      const box = svg.getBoundingClientRect();
      const pad = getComputedStyle(svg);
      const [top, right, bottom, left] = ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(pad[`padding${k}`]));
      const [w, h] = [box.width - left - right, box.height - top - bottom];
      const k = Math.min(w, h) / 100;
      const x0 = box.left + left + (w - 100 * k) / 2;
      const y0 = box.top + top + (h - 100 * k) / 2;
      for (const line of svg.querySelectorAll('path, circle, ellipse')) {
        const b = line.getBBox();
        const half = Number(line.getAttribute('stroke-width') ?? 0) / 2;
        const [x1, y1] = [x0 + k * (b.x - half), y0 + k * (b.y - half)];
        const [x2, y2] = [x0 + k * (b.x + b.width + half), y0 + k * (b.y + b.height + half)];
        if (tags.some((t) => x1 < t.right && x2 > t.left && y1 < t.bottom && y2 > t.top)) return el.dataset.s;
      }
    }
    return null;
  });
  check(hit === null, `${what}: 꼬리표가 ${hit} 의 획을 가림`);
}

/** 말판과 조작 단추가 스크롤 없이 보이는지 */
const fits = (page) => page.evaluate(() => ['.board', '.controls'].every((s) => document.querySelector(s).getBoundingClientRect().bottom <= innerHeight));

async function playOut(page, level, what, { tap = false, wait = 0 } = {}) {
  let cells = level.cells;
  for (const i of solve(level).moves) {
    await page[tap ? 'tap' : 'click'](`.piece[data-at="${i}"]`);
    if (wait) await page.waitForTimeout(wait);
    cells = act({ ...level, cells }, i).cells;
    if (wait || page.calm) {
      await sameBoard(page, cells, what);
      await tagsClear(page, what);
    }
  }
  await page.waitForSelector('.result:not([hidden])', { timeout: 3000 }).catch(() => problems.push(`${what}: 완성되지 않음`));
}

// 1. 휴대전화 폭 320px 에서 모든 판을 끝까지. Chromium 은 터치와 움직임 줄이기, 다른 브라우저는 움직임을 켠 채 마우스로
{
  const page = await open('320px', { viewport: { width: 320, height: 568 }, ...(main && { hasTouch: true, isMobile: true, reducedMotion: 'reduce' }) });
  page.calm = main;
  const hit = main ? 'tap' : 'click';
  await page.goto(url);
  await page[hit]('.cta a');
  for (const lv of LEVELS) {
    await page.waitForFunction((id) => document.querySelector('.where span')?.textContent === id, lv.id);
    check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lv.id}: 가로로 넘침`);
    const cell = await page.$eval('.board > i', (e) => e.getBoundingClientRect().width);
    check(cell >= 44, `${lv.id}: 칸이 ${cell}px 로 너무 작음`);
    if (main) check(await fits(page), `${lv.id}: 320x568 에서 말판이나 단추가 화면 밖`);
    await tagsClear(page, lv.id);
    await playOut(page, loadLevel(lv), lv.id, { tap: main });
    check((await page.textContent('.result')).includes('가장 짧은 길'), `${lv.id}: 최단 수로 기록되지 않음`);
    if (lv !== LEVELS.at(-1)) await page[hit]('[data-do=next]');
  }
  await page[hit]('.result .primary');
  await page.waitForSelector('.home');
  await page.reload();
  check(await page.locator('.slot.done').count() === LEVELS.length, '새로 고친 뒤 기록이 남지 않음');
  console.log(`${kind} ${browser.version()} 320px: ${LEVELS.length}판 완주`);
}

// 2. 눕힌 휴대전화에서도 모든 판이 스크롤 없이 보이는지
if (main) {
  for (const [width, height] of [[740, 360], [667, 375], [568, 320]]) {
    const page = await open(`${width}x${height}`, { viewport: { width, height } });
    await page.goto(url);
    for (const lv of LEVELS) {
      await page.evaluate((id) => { location.hash = id; }, lv.id);
      await page.waitForFunction((id) => document.querySelector('.where span')?.textContent === id, lv.id);
      check(await fits(page), `${lv.id}: ${width}x${height} 에서 말판이나 단추가 화면 밖`);
      await tagsClear(page, `${lv.id} ${width}x${height}`);
    }
  }
  console.log('눕힌 화면 세 크기 확인');
}

// 3. 움직임 켠 채로: 오늘의 말판 셋, 끝없는 길 여섯 판. 기다리지 않고 빠르게 눌러도 어긋나지 않는지
if (main) {
  const page = await open('데스크톱', { viewport: { width: 1280, height: 800 } });
  await page.goto(url);
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await page.click('.modes a:first-child');
  for (const [k, stage] of [1, 5, 9].entries()) {
    await page.waitForFunction((n) => location.hash === n, `#daily/${date}/${k + 1}`);
    await playOut(page, forgeEndless(seedFrom(`malgil ${date}`), stage), `오늘 ${k + 1}`, { wait: 300 });
    if (k < 2) await page.click('[data-do=next]');
  }
  check((await page.textContent('.result')).includes('셋을 모두'), '오늘의 말판 마무리 문구 없음');
  await page.goto(`${url}#road/77/1`);
  for (let n = 1; n <= 6; n++) {
    await page.waitForFunction((x) => location.hash === `#road/77/${x}` && document.querySelector('.count b')?.textContent.startsWith('0'), n);
    await playOut(page, forgeEndless(77, n - 1), `끝없는 길 ${n}`);
    await page.click('[data-do=next]');
  }
  await page.click('.back');
  await page.click('.renew');
  await page.waitForFunction(() => /^#road\/\d+\/1$/.test(location.hash) && !location.hash.startsWith('#road/77/') && document.querySelector('.where span')?.textContent === '1');
  await page.goto(`${url}#daily/2026-12-25/2`);
  await page.waitForFunction(() => document.querySelector('.where')?.textContent.includes('그날의 말판 2/3'));
  await playOut(page, forgeEndless(seedFrom('malgil 2026-12-25'), 5), '지난 날짜의 말판');
  check((await page.evaluate(() => JSON.parse(localStorage.getItem('malgil')).daily.date)) === date, '지난 날짜의 판이 오늘 기록을 바꿈');
  console.log('오늘의 말판 3판, 끝없는 길 6판 완주, 새 길, 지난 날짜 확인');

  // 남이 보낸 끝없는 길 주소를 열고 풀어도 내 길과 가장 멀리 간 기록이 그대로인지
  const mine = () => page.evaluate(() => { const { endless, longest } = JSON.parse(localStorage.getItem('malgil')); return JSON.stringify([endless, longest]); });
  const before = await mine();
  await page.goto(`${url}#road/5/9`);
  await page.waitForFunction(() => document.querySelector('.say')?.textContent.includes('주소로 연 판'));
  await playOut(page, forgeEndless(5, 8), '남이 보낸 길');
  await page.click('[data-do=next]');
  await page.waitForFunction(() => location.hash === '#road/5/10');
  check(await mine() === before && before.endsWith(',6]'), `남이 보낸 길이 내 기록을 바꿈: ${before} -> ${await mine()}`);

  // 받은 주소로 2번부터 풀어도 못 푼 판으로만 이어지는지
  const friend = await open('2번부터', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await friend.goto(`${url}#daily/${date}/2`);
  for (const [k, n] of [2, 3, 1].entries()) {
    await friend.waitForFunction((h) => location.hash === h, `#daily/${date}/${n}`);
    await playOut(friend, forgeEndless(seedFrom(`malgil ${date}`), [1, 5, 9][n - 1]), `2번부터 ${n}`);
    if (k === 0) {
      await friend.click('.back');
      check(await friend.getAttribute('.modes a', 'href') === '#daily/1', '오늘의 말판 링크가 푼 판을 가리킴');
      await friend.goto(`${url}#daily/${date}/3`);
    } else if (k === 1) await friend.click('[data-do=next]');
  }
  check(await friend.locator('[data-do=next]').count() === 0, '셋을 다 풀었는데 다음 판이 나옴');
  console.log('남이 보낸 길, 2번부터 푼 오늘의 말판 확인');
}

// 4. 키보드만으로: 고르기, 누르기, 되돌리기, 도움, 언어, 규칙, 공유
if (main) {
  const page = await open('키보드', { viewport: { width: 1280, height: 800 }, permissions: ['clipboard-read', 'clipboard-write'] });
  await page.goto(`${url}#2-5`);
  const at = () => page.evaluate(() => document.activeElement.dataset.at);
  await page.keyboard.press('ArrowDown');
  for (let k = 0; k < 4 && await at() !== '12'; k++) await page.keyboard.press('ArrowDown');
  check(await at() === '12', '방향키로 고를 고 자리에 닿지 못함');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  check(await at() === '9', '움직인 말을 초점이 따라가지 않음');
  await page.keyboard.press('z');
  check(await at() === '12', '되돌린 뒤 초점을 잃음');
  check((await page.textContent('.count b')) === '0수', '되돌리기가 수를 줄이지 않음');
  await page.keyboard.press('h');
  check(await page.locator('.hinted').count() === 1, '도움이 말을 짚지 않음');
  for (let k = 0; k < 4; k++) { await page.keyboard.press('Enter'); await page.waitForTimeout(300); }
  check(await page.locator('.result:not([hidden])').count() === 1, '키보드로 완성하지 못함');
  await page.click('[data-do=share]');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  check(text.includes('사과') && text.includes('4수 (최소 4수)') && text.includes('#2-5'), `공유 글이 이상함: ${text}`);
  await page.click('[data-do=lang]');
  check((await page.textContent('.result')).includes('shortest road'), '영어로 바뀌지 않음');
  await page.click('[data-do=rules]');
  check(await page.locator('#book[open] .vowels li').count() === 12, '규칙이 열리지 않음');
  for (const text of await page.$$eval('.rules .demo', (els) => els.map((e) => e.getAttribute('aria-label')))) {
    const [from, to] = text.split(' → ');
    const [a, b] = from.split('+');
    const { first, second } = isSyllable(b) ? speak(a, b) : { second: act({ w: 2, h: 1, cells: [a, b] }, 0).cells[1] };
    const real = [first, second].filter(Boolean).join('+');
    check(real === to, `규칙의 예가 실제와 다름: ${text}, 실제 ${real}`);
  }
  const sums = await page.$$eval('.sums li', (els) => els.map((e) => e.textContent.split(/ [+=] /)));
  check(sums.every(([a, b, v]) => addVowels(a, b) === v), '모음 더하기 표가 실제와 다름');
  const missing = JUNG.flatMap((a) => JUNG.filter((b) => a <= b && ![a, b].includes('ㅡ') && addVowels(a, b) && !sums.some(([x, y]) => [x, y].sort().join() === [a, b].sort().join())).map((b) => a + b));
  check(missing.length === 0, `모음 더하기 표에 빠진 짝: ${missing.join(', ')}`);
  await page.keyboard.press('Escape');
  // 막다른 상태를 도움이 알려 주는지: 2-5 에서 아를 먼저 움직이면 사과를 만들 수 없다
  await page.goto(`${url}#2-5`);
  await page.reload();
  await page.click('.piece[data-at="6"]');
  await page.waitForTimeout(250);
  await page.click('[data-do=hint]');
  check((await page.textContent('.say')).includes('cannot be finished'), '막다른 상태를 알리지 않음');
  // 움직일 수 없는 말을 누르면 이유를 말하는지
  await page.goto(`${url}#2-1`);
  await page.click('.piece[data-at="2"]');
  check((await page.textContent('.say')).includes('no short stroke'), '못 움직이는 이유를 말하지 않음');
  // 마지막으로 연 판을 이미 풀었으면 다음 판부터 이어지는지
  await page.goto(`${url}#2-5`);
  await page.click('.back');
  check(await page.getAttribute('.cta a', 'href') === '#2-6', '이어서 하기가 푼 판을 가리킴');
  console.log('키보드, 도움, 공유, 언어, 규칙, 이어서 하기 확인');
}

// 5. 판 도중에 새로 고치거나 목록에 다녀와도 이어지는지. 길 이야기, 오늘의 말판, 끝없는 길 모두
if (main) {
  const page = await open('이어 두기', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const shown = async (cells, n, what) => {
    await sameBoard(page, cells, what);
    check((await page.textContent('.count b')) === `${n}수`, `${what}: 수가 ${n}이 아님`);
  };
  const boards = [
    ['#3-6', loadLevel(LEVELS.find((l) => l.id === '3-6'))],
    ['#daily/2026-12-25/3', forgeEndless(seedFrom('malgil 2026-12-25'), 9)],
    ['#road/77/4', forgeEndless(77, 3)],
  ];
  for (const [hash, level] of boards) {
    await page.goto(url + hash);
    await page.reload();
    const { moves } = solve(level);
    const states = [level.cells];
    for (const i of moves) states.push(act({ ...level, cells: states.at(-1) }, i).cells);
    for (const i of moves.slice(0, 2)) await page.click(`.piece[data-at="${i}"]`);
    await page.reload();
    await shown(states[2], 2, `${hash} 새로 고침`);
    check((await page.textContent('.say')).includes('두던 데서'), `${hash}: 이어진다는 안내 없음`);
    await page.click('[data-do=undo]');
    await shown(states[1], 1, `${hash} 이어서 되돌리기`);
    await page.click('.back');
    await page.waitForSelector('.home');
    await page.goto(url + hash);
    await shown(states[1], 1, `${hash} 목록에 다녀옴`);
    for (const i of moves.slice(1)) await page.click(`.piece[data-at="${i}"]`);
    await page.waitForSelector('.result:not([hidden])');
    await page.reload();
    await shown(states[0], 0, `${hash} 완성 뒤 새로 고침`);
  }
  console.log('판 도중 새로 고침 확인');
}

// 6. 깨진 주소와 깨진 저장값으로도 목록이 열리는지
if (main) {
  const spoiled = ['{"best":null}', '{"lang":"fr"}', '{"longest":"<img src=x>","endless":7,"daily":"x","last":3}', '[]'];
  for (const [hash, saved] of [['#%E0%A4%A', 'null'], ...spoiled.map((s) => ['', s])]) {
    const page = await open(`${hash}${saved}`);
    await page.addInitScript((s) => localStorage.setItem('malgil', s), saved);
    await page.goto(url + hash);
    check(await page.locator('.home .slot').count() === LEVELS.length, `${hash}${saved}: 목록이 열리지 않음`);
    check(await page.locator('#app img').count() === 0, `${saved}: 저장값이 마크업으로 들어감`);
  }
  console.log('깨진 주소와 저장값 확인');
}

// 7. 다시 그린 뒤의 초점과 종이 위 초점 테두리, 탭 두 개를 번갈아 쓰기
if (main) {
  const page = await open('초점', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  const onLang = () => page.evaluate(() => document.activeElement.dataset.do === 'lang');
  const level = loadLevel(LEVELS[0]);
  await page.goto(url);
  for (const where of ['목록', '판', '다 푼 판']) {
    if (where === '판') await page.goto(`${url}#1-1`);
    if (where === '다 푼 판') await playOut(page, level, where);
    await page.focus('[data-do=lang]');
    await page.keyboard.press('Enter');
    check(await onLang(), `${where}: 언어를 바꾼 뒤 초점을 잃음`);
    await page.keyboard.press('Enter');
  }
  const light = (rgb) => rgb.match(/[\d.]+/g).slice(0, 3).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  for (const [hash, target, part, paper] of [['#', '.slot', null, '.sheet'], ['#1-1', '.piece', '::before', '.stage'], ['#1-1', '.page > button', null, '#book']]) {
    await page.goto(url + hash);
    if (paper === '#book') await page.click('[data-do=rules]');
    await page.waitForSelector(target);
    await page.keyboard.press('Shift');
    await page.focus(target);
    const [ring, back] = await page.evaluate(([a, p, b]) => [getComputedStyle(document.querySelector(a), p).outlineColor, getComputedStyle(document.querySelector(b)).backgroundColor], [target, part, paper]);
    const [hi, lo] = [light(ring), light(back)].sort((x, y) => y - x);
    check((hi + 0.05) / (lo + 0.05) >= 3, `${target}: 초점 테두리 대비 ${((hi + 0.05) / (lo + 0.05)).toFixed(2)}:1`);
  }
  console.log('언어를 바꾼 뒤 초점, 초점 테두리 대비 확인');
}
if (main) {
  const page = await open('탭 둘', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await page.goto(url);
  const other = await page.context().newPage();
  await other.goto(url);
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('malgil')));
  const soon = (target, selector, what) => target.waitForSelector(selector, { timeout: 3000 }).catch(() => problems.push(`탭 둘: ${what}`));
  await page.goto(`${url}#1-1`);
  await playOut(page, loadLevel(LEVELS[0]), '탭 둘');
  await soon(other, '.slot.done[href="#1-1"]', '다른 탭의 목록에 푼 판이 나타나지 않음');
  await other.click('[data-do=sound]');
  await soon(page, '[data-do=sound][aria-pressed=false]', '소리 설정이 다른 탭에 닿지 않음');
  check((await stored()).best['1-1'] > 0, '탭 둘: 다른 탭이 푼 기록을 지움');
  // 한 탭에서 판을 끝내도 다른 탭이 두던 판은 남는다
  const [mine, theirs] = ['1-2', '3-6'].map((id) => solve(loadLevel(LEVELS.find((lv) => lv.id === id))).moves);
  await page.goto(`${url}#1-2`);
  for (const i of mine.slice(0, -1)) await page.click(`.piece[data-at="${i}"]`);
  await other.goto(`${url}#3-6`);
  await other.click(`.piece[data-at="${theirs[0]}"]`);
  await page.click(`.piece[data-at="${mine.at(-1)}"]`);
  await page.waitForSelector('.result:not([hidden])');
  check((await stored()).going?.at === '3-6', '탭 둘: 한 탭에서 판을 끝내자 다른 탭이 두던 판이 지워짐');
  await other.click('[data-do=lang]');
  await soon(page, 'html[lang=en]', '언어 설정이 다른 탭에 닿지 않음');
  check((await page.textContent('.result')).includes('shortest road'), '탭 둘: 다 푼 판의 글이 영어로 바뀌지 않음');
  console.log('탭 두 개 확인');
}

// 글자를 합친 직후 그 글자를 누르고 있는 사이에 움직임이 끝나도 누름이 남는지
{
  const page = await open('이어 누르기');
  await page.goto(`${url}#2-1`);
  const [first, second, third] = solve(loadLevel(LEVELS.find((lv) => lv.id === '2-1'))).moves;
  await page.click(`.piece[data-at="${first}"]`);
  await page.waitForTimeout(400);
  const box = await page.locator(`.piece[data-at="${third}"]`).boundingBox();
  await page.click(`.piece[data-at="${second}"]`);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  await page.mouse.up();
  check(await page.waitForSelector('.result:not([hidden])', { timeout: 3000 }).then(() => true, () => false), '합친 직후 누르고 있던 누름이 사라짐');
  await page.context().close();
  console.log('합친 직후 이어 누르기 확인');
}

// 결과에 적는 말이 처음 풀었을 때와 전보다 짧게, 같게, 길게 풀었을 때 모두 맞는지. 누르고 있는 Enter 가 결과를 지나치지 않는지
{
  const page = await open('결과', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await page.goto(url);
  /** 엉뚱한 글자부터 움직인 뒤 가장 짧게 푼 길. 돌아갈 길이 없는 판이면 undefined */
  const detour = (level, par) => level.cells.flatMap((_, i) => {
    const r = act(level, i);
    const rest = r.ok && solve({ ...level, cells: r.cells })?.moves;
    return rest && rest.length + 1 > par ? [[i, ...rest]] : [];
  })[0];
  const at = LEVELS.findIndex((x) => detour(loadLevel(x), x.par));
  const lv = LEVELS[at];
  const level = loadLevel(lv);
  const [short, long] = [solve(level).moves, detour(level, lv.par)];
  const ready = async (hash, saved) => {
    await page.evaluate((text) => localStorage.setItem('malgil', text), JSON.stringify({ sound: false, lang: 'ko', ...saved }));
    await page.goto('about:blank');
    await page.goto(url + hash);
    await page.waitForSelector('.play');
  };
  const said = () => page.textContent('.result p');
  for (const [name, old, moves, kept] of [
    ['처음, 가장 짧게', undefined, short, short.length], ['처음, 돌아서', undefined, long, long.length],
    ['전보다 짧게', long.length, short, short.length], ['전과 같게', short.length, short, short.length], ['전보다 길게', short.length, long, short.length],
  ]) {
    await ready(`#${lv.id}`, { best: old ? { [lv.id]: old } : {} });
    for (const i of moves) await page.click(`.piece[data-at="${i}"]`);
    await page.waitForSelector('.result:not([hidden])');
    const extra = moves.length - lv.par;
    const want = `${moves.length}수, ${extra ? `${extra}수 더 짧은 길이 있습니다` : '가장 짧은 길입니다'}`;
    check(await said() === want, `${name}: "${await said()}", "${want}" 이어야 함`);
    check(await page.evaluate((id) => JSON.parse(localStorage.getItem('malgil')).best[id], lv.id) === kept, `${name}: 남은 기록이 ${kept}수가 아님`);
    await page.click('.back');
    check(await page.textContent(`.slot[href="#${lv.id}"] .tick`) === (kept === lv.par ? '◎' : '○'), `${name}: 목록의 표시가 다름`);
  }
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  for (const [done, n, all] of [[[], 1, false], [[1, 2], 1, false], [[1, 2], 3, true], [[1, 2, 3], 2, true]]) {
    await ready(`#daily/${date}/${n}`, { daily: { date, done } });
    await playOut(page, forgeEndless(seedFrom(`malgil ${date}`), [1, 5, 9][n - 1]), `오늘 ${done}, ${n}`);
    check((await page.textContent('.result')).includes('셋을 모두') === all, `오늘의 말판 ${done.length}개를 풀고 ${n}번을 푼 뒤의 문구가 다름`);
  }

  const hold = async (key, times = 8) => {
    for (let n = 0; n < times; n++) { await page.keyboard.down(key); await page.waitForTimeout(40); }
    await page.keyboard.up(key);
  };
  await ready(`#${lv.id}`, {});
  await page.focus(`.piece[data-at="${short[0]}"]`);
  await hold('Enter');
  check(await page.textContent('.count b') === '1수', `Enter 를 누르고 있으면 ${await page.textContent('.count b')}까지 감`);
  await ready(`#${lv.id}`, { going: { at: lv.id, moves: short.slice(0, -1) } });
  await page.focus(`.piece[data-at="${short.at(-1)}"]`);
  await hold('Enter');
  check(await page.locator('.result:not([hidden])').count() === 1 && page.url().endsWith(`#${lv.id}`), '누르고 있던 Enter 가 결과를 지나침');
  await page.focus('.result .primary');
  await hold('Enter');
  check(page.url().endsWith(`#${LEVELS[at + 1].id}`) && await page.textContent('.count b') === '0수', '결과에서 누르고 있던 Enter 가 다음 판까지 건드림');
  await page.context().close();
  console.log('결과에 적는 말과 누르고 있는 Enter 확인');
}

// 8. 누를 수 있는 것을 모두 자판으로 눌러 보고, 그때마다 초점이 남는지
{
  const page = await open('자판', { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' });
  await page.goto(url);
  const best = Object.fromEntries(LEVELS.map((lv) => [lv.id, lv.par]));
  const settle = () => page.waitForTimeout(30);
  const screen = (hash, { level, count = 0, ...saved } = {}, then = async () => {}) => async () => {
    const going = count ? { at: hash.slice(1), moves: solve(level).moves.slice(0, count) } : null;
    await page.evaluate((text) => localStorage.setItem('malgil', text), JSON.stringify({ best, sound: false, going, ...saved }));
    await page.goto('about:blank');
    await page.goto(url + hash);
    await page.waitForSelector('.home, .play');
    await then();
  };
  const level = loadLevel(LEVELS.find((lv) => lv.id === '2-5'));
  const { moves } = solve(level);
  const finish = (lv) => async () => {
    await page.click(`.piece[data-at="${solve(lv).moves.at(-1)}"]`);
    await page.waitForSelector('.result:not([hidden])');
  };
  const share = async () => {
    await finish(level)();
    await page.click('[data-do=share]');
    await page.waitForSelector('.copy:not([hidden])');
  };
  const road = forgeEndless(77, 3);
  const daily = forgeEndless(seedFrom('malgil 2026-12-25'), 1);
  const last = { level, count: moves.length - 1 };
  const screens = {
    '첫 목록': screen('', { best: {} }),
    '다 푼 목록': screen('', { endless: { seed: 77, stage: 4 } }),
    '규칙을 연 목록': screen('', {}, () => page.click('[data-do=rules]')),
    '판의 처음': screen('#2-5'),
    '한 수 둔 판': screen('#2-5', { level, count: 1 }),
    '두 수 둔 판': screen('#2-5', { level, count: 2 }),
    '끝낸 판': screen('#2-5', last, finish(level)),
    '결과를 복사한 판': screen('#2-5', last, share),
    '끝낸 끝없는 길': screen('#road/77/4', { level: road, count: solve(road).moves.length - 1, endless: { seed: 77, stage: 4 } }, finish(road)),
    '끝낸 지난 날짜의 판': screen('#daily/2026-12-25/1', { level: daily, count: solve(daily).moves.length - 1 }, finish(daily)),
  };
  let tried = 0;
  for (const [name, ready] of Object.entries(screens)) {
    const keys = /둔 판|^끝낸 판/.test(name) ? ['Enter', 'z', 'r', 'h', 'ArrowRight'] : ['Enter'];
    for (const key of keys) {
      const { tried: n, lost } = await pressEach(page, ready, settle, key);
      check(n > 0, `${name}: 누를 것이 없음`);
      tried += n;
      check(lost.length === 0, `${name}: 누른 뒤 초점을 잃음 ${lost.join(', ')}`);
    }
  }
  console.log(`화면 ${Object.keys(screens).length}가지에서 자판으로 ${tried}번 눌러 봄`);
  await page.context().close();

  // 말이 옮겨 가는 동안 Tab 으로 다른 것에 가도 초점이 남는지. 합쳐져 사라질 말에 가 있을 때도 본다
  const slow = await open('움직이는 동안', { viewport: { width: 1280, height: 800 } }, () => {
    const { setTimeout: wait } = window;
    window.setTimeout = (f, ms, ...rest) => wait(f, ms * 6, ...rest);
  });
  await slow.goto(url);
  let moved = 0;
  for (const [id, count] of [['2-3', 0], ['2-3', 3], ['3-1', 0]]) {
    const lv = loadLevel(LEVELS.find((x) => x.id === id));
    const all = solve(lv).moves;
    const ready = async () => {
      await slow.evaluate((text) => localStorage.setItem('malgil', text), JSON.stringify({ best, sound: false, going: { at: id, moves: all.slice(0, count) } }));
      await slow.goto('about:blank');
      await slow.goto(`${url}#${id}`);
      await slow.focus(`.piece[data-at="${all[count]}"]`);
    };
    const still = async () => {
      check(await slow.locator('.piece.moving, .flying').count() > 0, `${id}: 아직 움직이는 중이어야 함`);
      await slow.waitForFunction(() => !document.querySelector('.piece.moving, .flying'));
    };
    const { tried: n, lost } = await tabDuring(slow, ready, () => slow.keyboard.press('Enter'), still);
    check(n > 0, `${id}: 움직이는 동안 옮겨 갈 곳이 없음`);
    check(lost.length === 0, `${id} ${count + 1}번째 수: 움직이는 동안 옮긴 초점을 잃음 ${lost.join(', ')}`);
    moved += n;
  }
  console.log(`움직이는 동안 Tab 으로 ${moved}번 옮겨 봄`);
}

// 9. 저장소가 막히거나 꽉 차거나 망가져도 이번 방문의 기록과 설정은 남는지
{
  const size = { viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' };
  const seed = (page, text) => page.evaluate((v) => { window.full = false; localStorage.setItem('malgil', v); }, text);
  const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('malgil')));
  const reopen = async (page, hash = '') => { await page.goto('about:blank'); await page.goto(url + hash); };
  const to = async (page, hash, title) => {
    await page.evaluate((h) => { location.hash = h; }, hash);
    await page.waitForFunction((want) => (want ? document.querySelector('.where span')?.textContent === want : document.querySelector('.home')), title);
  };
  const solveLevel = async (page, lv) => {
    await to(page, lv.id, lv.id);
    await playOut(page, loadLevel(lv), `저장 ${lv.id}`);
  };
  const done = (page) => page.locator('.slot.done').count();
  const sound = (page) => page.getAttribute('[data-do=sound]', 'aria-pressed');
  const notice = async (page) => (await page.locator('#unsaved').allTextContents()).join('');
  const old = { best: { '1-1': 9 }, last: '1-1', lang: 'ko', sound: true, endless: { seed: 77, stage: 1 }, longest: 0, daily: null, going: null };

  /** 소리를 끄고, 세 판과 끝없는 길 한 판을 풀고, 두던 판을 남기고, 언어를 바꾼 뒤에 모두 그대로인지. */
  async function visit(page, name) {
    await page.click('[data-do=sound]');
    for (const lv of LEVELS.slice(0, 3)) await solveLevel(page, lv);
    check(await sound(page) === 'false', `${name}: 끈 소리가 다시 켜짐`);
    await to(page, '');
    check(await done(page) === 3, `${name}: 푼 기록이 ${await done(page)}개만 남음`);
    await page.click('.modes a[href^="#road/"]:not(.renew)');
    await page.waitForSelector('.play');
    const from = Number((await page.evaluate(() => location.hash)).split('/')[1]);
    await playOut(page, forgeEndless(from, 0), `${name} 끝없는 길`);
    await to(page, ''); // 다음 판을 누르지 않고 목록으로 나가도 푼 판은 지나간 것이다
    check((await page.textContent('.modes a:nth-child(2)')).includes('지금 2판째 · 가장 멀리 간 기록 1판'), `${name}: 푼 끝없는 길이 다음 판으로 넘어가지 않음`);
    await page.click('.modes a:nth-child(2)');
    await page.waitForFunction((h) => location.hash === h && document.querySelector('.count b')?.textContent.startsWith('0'), `#road/${from}/2`, { timeout: 3000 });
    check(!(await page.textContent('.say')).includes('주소로 연 판'), `${name}: 내 끝없는 길이 주소로 연 판으로 바뀜`);
    await page.click(`.piece[data-at="${solve(forgeEndless(from, 1)).moves[0]}"]`);
    await to(page, '');
    check(await page.getAttribute('.modes a:nth-child(2)', 'href') === `#road/${from}/2`, `${name}: 끝없는 길이 되돌아감`);
    await page.click('.modes a:nth-child(2)');
    await page.waitForSelector('.play');
    check((await page.textContent('.say')).includes('두던 데서'), `${name}: 두던 판이 이어지지 않음`);
    await to(page, '');
    await page.click('[data-do=lang]');
    await page.click('[data-do=sound]');
    check(await page.getAttribute('html', 'lang') === 'en' && await sound(page) === 'true', `${name}: 고른 언어나 소리가 되돌아감`);
  }
  const rows = {
    async '저장소가 막힘'(name) {
      const page = await open(name, size, blocked);
      await page.goto(url);
      await visit(page, name);
      check(await notice(page) !== '', `${name}: 저장하지 못한다는 안내가 없음`);
    },
    async '처음 왔는데 꽉 참'(name) {
      const page = await open(name, size, full);
      await page.goto(url);
      await visit(page, name);
      check(await notice(page) !== '', `${name}: 저장하지 못한다는 안내가 없음`);
    },
    async '예전 기록이 있고 꽉 참, 뒤에 공간이 남'(name) {
      const page = await open(name, size, full);
      await page.goto(url);
      await seed(page, JSON.stringify(old));
      await reopen(page);
      await visit(page, name);
      check(await notice(page) !== '', `${name}: 저장하지 못한다는 안내가 없음`);
      check(JSON.stringify(await stored(page)) === JSON.stringify(old), `${name}: 꽉 찬 저장소가 바뀜`);
      await page.evaluate(() => { window.full = false; });
      await page.click('[data-do=lang]');
      const now = await stored(page);
      check(await notice(page) === '' && Object.keys(now.best).length === 3 && now.endless.stage === 2 && now.longest === 1, `${name}: 공간이 난 뒤에도 저장되지 않음`);
    },
    async '망가진 값'(name) {
      const page = await open(name, size);
      await page.goto(url);
      const odd = '{"best":[1],"last":3,"lang":"fr","sound":"x","endless":"x","longest":"x","daily":3,"going":{"at":1}}';
      for (const text of [odd, '', '{', '[]', 'null', '"글"']) {
        await seed(page, text);
        await reopen(page);
        check(await done(page) === 0, `${name} ${text}: 처음 상태가 아님`);
        await solveLevel(page, LEVELS[0]);
        check(Object.keys((await stored(page)).best).join() === '1-1', `${name} ${text}: 저장되지 않음`);
        // 쓰는 도중에 읽을 수 없게 되어도 이번 방문의 기록은 남는다
        await seed(page, text);
        await solveLevel(page, LEVELS[1]);
        check(Object.keys((await stored(page)).best).length === 2, `${name}, 쓰는 도중 ${text}: 이번 방문의 기록이 사라짐`);
      }
      check(await notice(page) === '', `${name}: 저장되는데 안내가 뜸`);
    },
    async '첫 배포 때의 형식'(name) {
      const page = await open(name, size);
      await page.goto(url);
      await seed(page, JSON.stringify({ best: { '1-1': 9 }, last: '1-2', lang: 'ko', sound: false, endless: { seed: 77, stage: 2 }, longest: 1, daily: null }));
      await reopen(page);
      check(await done(page) === 1 && await sound(page) === 'false', `${name}: 옛 기록을 읽지 못함`);
      await solveLevel(page, LEVELS[1]);
      const now = await stored(page);
      check(Object.keys(now.best).length === 2 && now.endless.stage === 2 && now.sound === false, `${name}: 옛 기록이 지워짐`);
    },
    async '탭 두 개, 한쪽만 꽉 참'(name) {
      const page = await open(name, size, full);
      await page.goto(url);
      const other = await page.context().newPage();
      await other.goto(url);
      await solveLevel(page, LEVELS[0]);
      await other.click('[data-do=sound]');
      await page.waitForSelector('[data-do=sound][aria-pressed=false]', { timeout: 3000 });
      await solveLevel(other, LEVELS[1]);
      await to(page, '');
      check(await done(page) === 2, `${name}: 두 탭의 기록이 ${await done(page)}개만 보임`);
      await page.evaluate(() => { window.full = false; });
      await solveLevel(page, LEVELS[2]);
      const now = await stored(page);
      check(Object.keys(now.best).length === 3 && now.sound === false, `${name}: 공간이 난 뒤 기록이 합쳐지지 않음`);
    },
  };
  for (const [name, run] of Object.entries(rows)) {
    const had = problems.length;
    await run(name).catch((e) => problems.push(`저장, ${name}: ${e.message.split('\n')[0]}`));
    if (problems.length === had) console.log(`저장: ${name}`);
  }
}

if (process.argv.includes('--shots')) {
  const shot = async (name, size, hash, taps = [], locale = 'ko-KR', deviceScaleFactor = 2) => {
    const page = await open(name, { viewport: size, locale, deviceScaleFactor });
    await page.goto(url + hash);
    for (const i of taps) { await page.click(`.piece[data-at="${i}"]`); await page.waitForTimeout(320); }
    await page.mouse.move(0, 0);
    await page.waitForTimeout(500);
    await page.screenshot({ path: join(DOCS, `${name}.png`) });
  };
  await shot('play-desktop', { width: 1100, height: 720 }, '#3-6');
  await shot('card', { width: 1200, height: 630 }, '#3-6', [], 'ko-KR', 1);
  await shot('home-mobile', { width: 390, height: 844 }, '');
  await shot('link-mobile', { width: 390, height: 844 }, '#3-2', [0, 1]);
  await shot('win-mobile', { width: 390, height: 844 }, '#2-5', solve(loadLevel(LEVELS.find((l) => l.id === '2-5'))).moves, 'en-US');
}

await browser.close();
server.close();
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('콘솔 오류 0, 외부 요청 0');
