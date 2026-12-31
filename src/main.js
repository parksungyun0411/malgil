// 화면. 규칙은 engine, 한 판의 기록은 session 이 맡고 여기서는 그리고 듣기만 한다.
import { CHAPTERS, LEVELS } from './levels.js';
import { WORD_INFO } from './words.js';
import { loadLevel, FLOOR, WALL } from './engine.js';
import { decompose, isSyllable, vowelSums, vowelVector } from './hangul.js';
import { createSession } from './session.js';
import { KEY, createStore, resumeAt, nextDaily, roadAfter } from './store.js';
import { createAudio } from './audio.js';
import { forgeEndless, seedFrom } from './forge.js';
import { glyphSvg, glyphParts, partCenter } from './glyph.js';
import { shareText } from './share.js';
import { TEXT } from './i18n.js';

const app = document.getElementById('app');
const book = document.getElementById('book');
let storage = null;
try { storage = globalThis.localStorage; } catch { /* 저장소 접근이 막힌 환경 */ }
const store = createStore(storage, showUnsaved);
const audio = createAudio(() => store.get('sound'));
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const LAST = LEVELS.length - 1;
const DAILY_STAGES = [1, 5, 9];

let t = TEXT[store.get('lang') ?? (navigator.language?.startsWith('ko') ? 'ko' : 'en')];
let play = null; // 지금 두고 있는 판

const lang = () => t.htmlLang;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dailyDone = () => (store.get('daily')?.date === today() ? store.get('daily').done : []);

// ── 길 찾기 ──────────────────────────────────────────────
function openRoute() {
  const hash = location.hash.slice(1);
  const level = LEVELS.findIndex((lv) => lv.id === hash);
  if (level >= 0) return openLevel(level);
  // 날짜 없는 주소는 오늘 날짜를 붙여 둔다. 주소를 나중에 열거나 남에게 보내도 같은 판이 나온다.
  if (/^daily\/[1-3]$/.test(hash)) {
    history.replaceState(null, '', `#daily/${today()}/${hash.at(-1)}`);
    return openRoute();
  }
  const day = /^daily\/(\d{4}-\d{2}-\d{2})\/([1-3])$/.exec(hash);
  if (day) return openDaily(day[1], Number(day[2]));
  const road = /^road\/(\d{1,10})\/(\d{1,4})$/.exec(hash);
  if (road && Number(road[2]) > 0) return openEndless(Number(road[1]), Number(road[2]));
  return showHome();
}

function go(hash) {
  if (location.hash.slice(1) === hash) redraw(openRoute);
  else location.hash = hash;
}

function openLevel(index) {
  const lv = LEVELS[index];
  store.set('last', lv.id);
  startPlay({
    ...loadLevel(lv), word: lv.word, par: lv.par,
    title: lv.id,
    name: () => t.chapters[CHAPTERS[lv.chapter].id][0],
    note: () => t.notes[lv.id] ?? t.chapters[CHAPTERS[lv.chapter].id][1],
    next: index < LAST ? () => go(LEVELS[index + 1].id) : null,
    onWin: (n) => store.record(lv.id, n),
    after: () => (index < LAST ? '' : t.allDone),
  });
}

function openDaily(date, n) {
  const made = forgeEndless(seedFrom(`malgil ${date}`), DAILY_STAGES[n - 1]);
  const to = nextDaily(date === today() ? dailyDone() : [1, 2, 3].slice(0, n), n);
  startPlay({
    ...made,
    title: date,
    name: () => t.dailyTitle(n, date === today()),
    note: () => '',
    next: to ? () => go(`daily/${date}/${to}`) : null,
    onWin() { if (date === today()) store.set('daily', { date, done: [...new Set([...dailyDone(), n])] }); },
    after: () => (date === today() && dailyDone().length === 3 ? t.dailyDone : ''),
  });
}

function openEndless(seed, stage) {
  const road = roadAfter(store.get('endless'), seed, stage);
  const mine = seed === road.seed && stage <= road.stage;
  store.set('endless', road);
  startPlay({
    ...forgeEndless(seed, stage - 1),
    title: `${stage}`,
    name: () => t.endless,
    note: () => (mine ? '' : t.otherRoad),
    next: () => go(`road/${seed}/${stage + 1}`),
    onWin() {
      if (!mine) return;
      store.set('longest', Math.max(store.get('longest'), stage));
      store.set('endless', roadAfter(store.get('endless'), seed, stage + 1)); // 다음 판을 누르지 않고 나가도 푼 판은 지나간 것이다
    },
    after: () => '',
  });
}

/** 화면을 새로 그려도 자판 초점은 같은 것에 둔다. 새 화면에 없으면 제목부터 이어 간다. */
function redraw(draw) {
  const held = document.activeElement;
  const name = ['data-do', 'href', 'data-at'].find((a) => held.hasAttribute(a));
  const same = `[${name}="${held.getAttribute(name)}"]:not(:disabled)`;
  draw();
  if (!held.isConnected) (app.querySelector(same) ?? app.querySelector('h1')).focus({ preventScroll: true });
}

/** 저장하지 못한 것이 있는 동안 화면 맨 위에 알린다. */
function showUnsaved() {
  const text = store.failed ? t.unsaved : '';
  const note = document.getElementById('unsaved');
  if (note.textContent !== text) note.textContent = text;
}

const freshSeed = () => Math.floor(Math.random() * 1e9);

// ── 공통 조각 ────────────────────────────────────────────
const wordArt = (word, cls = '') => `<span class="word-art ${cls}" aria-hidden="true">${[...word].map((s) => glyphSvg(s)).join('')}</span>`;

function toolbar(left) {
  return `<header class="bar">${left}<span class="spacer"></span>
    <button data-do="rules">${t.rules}</button>
    <button data-do="sound" aria-pressed="${store.get('sound')}">${store.get('sound') ? t.soundOn : t.soundOff}</button>
    <button data-do="lang" lang="${lang() === 'ko' ? 'en' : 'ko'}">${t.language}</button></header>`;
}

// ── 목록 화면 ────────────────────────────────────────────
function showHome() {
  play = null;
  const best = store.get('best');
  const cleared = LEVELS.filter((lv) => best[lv.id] !== undefined).length;
  const endless = store.get('endless');
  const here = resumeAt(LEVELS.map((lv) => lv.id), store.get('last'), best);
  const sheets = CHAPTERS.map((ch, c) => {
    const [name, blurb] = t.chapters[ch.id];
    const cells = LEVELS.filter((lv) => lv.chapter === c).map((lv) => {
      const n = best[lv.id];
      const label = n === undefined ? lv.id : `${lv.id} ${t.won(lv.word)}, ${t.count(n)}`;
      const inside = n === undefined
        ? `<span class="num">${lv.id.split('-')[1]}</span>`
        : `${wordArt(lv.word)}<span class="tick">${n <= lv.par ? '◎' : '○'}</span>`;
      return `<li><a class="slot${n === undefined ? '' : ' done'}${lv.id === here ? ' here' : ''}" href="#${lv.id}" aria-label="${label}">${inside}</a></li>`;
    }).join('');
    return `<section class="sheet"><h2><span class="no">${c + 1}</span>${name}</h2><p>${blurb}</p><ol class="slots">${cells}</ol></section>`;
  }).join('');
  app.innerHTML = `${toolbar('')}
    <main class="home">
      <section class="hero">
        <h1 tabindex="-1"><span class="sr">${t.title}</span>${wordArt('말길', 'logo')}</h1>
        <div><p class="tagline">${t.tagline}</p><p class="intro">${t.intro}</p>
        <p class="cta"><a class="primary" href="#${here}">${cleared || here !== '1-1' ? t.resume(here) : t.start}</a></p></div>
      </section>
      <nav class="modes">
        <a href="#daily/${nextDaily(dailyDone()) ?? 3}"><b>${t.daily}</b><span>${t.dailyNote(dailyDone().length)}</span></a>
        <a href="#road/${endless?.seed ?? freshSeed()}/${endless?.stage ?? 1}"><b>${t.endless}</b><span>${t.endlessNote(endless?.stage, store.get('longest'))}</span></a>
        ${endless ? `<a class="renew" data-do="renew" href="#road/${freshSeed()}/1">${t.newRoad}</a>` : ''}
      </nav>
      <p class="progress">${t.progress(cleared, LEVELS.length)}</p>
      ${sheets}
      <footer>${t.footer}</footer>
    </main>`;
  document.title = t.title;
}

// ── 말판 ─────────────────────────────────────────────────
function wayOf(s) {
  const { dx, dy } = vowelVector(decompose(s).v);
  const key = !dx && !dy ? 'still' : dx && dy ? (dx > 0 ? 'upright' : 'downleft') : dx ? (dx > 0 ? 'right' : 'left') : dy < 0 ? 'up' : 'down';
  return { dx, dy, key, text: key === 'still' ? t.ways.still : `${t.ways[key]} ${t.cells(Math.max(Math.abs(dx), Math.abs(dy)))}` };
}

function startPlay(spec) {
  play = { ...spec, at: location.hash.slice(1), session: createSession(spec), pieces: new Map(), pending: null, finished: false };
  const going = store.get('going');
  if (going?.at === play.at) play.session.resume(going.moves);
  drawPlay();
  if (play.session.count) say(t.resumed);
}

/** 두던 판 하나를 저장해 새로 고치거나 목록에 다녀와도 이어지게 한다. 다른 탭에서 두던 판은 지우지 않는다. */
function keep() {
  const { at, session } = play;
  if (session.count && !session.won) store.set('going', { at, moves: session.moves });
  else if (store.get('going')?.at === at) store.set('going', null);
}

function drawPlay() {
  const { w, h, word, session } = play;
  const info = WORD_INFO.get(word);
  const floor = session.cells.map((s, i) => `<i class="${s === WALL ? 'wall' : 'cell'}" style="--x:${i % w};--y:${Math.floor(i / w)}"></i>`).join('');
  const goals = play.goals.map(([i, s]) => `<div class="goal" data-goal="${i}" style="--x:${i % w};--y:${Math.floor(i / w)}">${glyphSvg(s, 'ghost')}<span class="tag">${glyphSvg(s)}</span></div>`).join('');
  app.innerHTML = `${toolbar(`<a class="back" href="#">${t.home}</a>`)}
    <main class="play">
      <div class="where"><span>${esc(play.title)}</span><span>${play.name()}</span></div>
      <h1 class="target" tabindex="-1"><span class="sr">${t.goalLabel}: ${word}</span>${wordArt(word)}
        <span class="gloss">${lang() === 'en' ? `<b>${info.rr}</b> ${info.en}` : `<b>${word}</b>`}</span></h1>
      <div class="stage"><div class="board" role="group" aria-label="${t.boardLabel(w, h)}" style="--w:${w};--h:${h}">${floor}${goals}<div class="layer"></div></div></div>
      <div class="desk">
        <p class="say" aria-live="polite"></p>
        <div class="controls">
          <button data-do="undo">${t.undo}</button><button data-do="reset">${t.reset}</button><button data-do="hint">${t.hint}</button>
          <span class="count"></span>
        </div>
        <div class="result" hidden></div>
        <p class="keys">${t.keys}</p>
      </div>
    </main>`;
  play.board = app.querySelector('.board');
  play.layer = app.querySelector('.layer');
  play.sayEl = app.querySelector('.say');
  placePieces();
  say(esc(play.note()));
  refresh();
  document.title = `${play.word} · ${t.title}`;
}

function say(html, kind = '') {
  play.sayEl.className = `say ${kind}`;
  play.sayEl.innerHTML = html;
}

const setSpot = (el, i) => {
  el.dataset.at = i;
  el.style.setProperty('--x', i % play.w);
  el.style.setProperty('--y', Math.floor(i / play.w));
};

function dress(el, s) {
  const x = (el.dataset.at % play.w) + 1;
  const y = Math.floor(el.dataset.at / play.w) + 1;
  if (isSyllable(s)) {
    const way = wayOf(s);
    el.className = `piece${way.key === 'still' ? ' still' : ''}`;
    el.setAttribute('aria-label', t.pieceLabel(s, x, y, way.text));
  } else {
    el.className = 'loose';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', t.looseLabel(s, x, y));
  }
  el.dataset.s = s;
  el.innerHTML = glyphSvg(s);
}

function placePieces() {
  play.layer.innerHTML = '';
  play.pieces.clear();
  play.session.cells.forEach((s, i) => {
    if (s === FLOOR || s === WALL) return;
    const el = document.createElement(isSyllable(s) ? 'button' : 'div');
    setSpot(el, i);
    dress(el, s);
    play.layer.append(el);
    play.pieces.set(i, el);
  });
}

function refresh() {
  const { session } = play;
  for (const [i, s] of play.goals) {
    const here = session.cells[i];
    const goal = play.board.querySelector(`[data-goal="${i}"]`);
    goal.classList.toggle('met', here === s);
    goal.classList.toggle('covered', here !== FLOOR && here !== s);
    play.pieces.get(i)?.classList.toggle('right', here === s);
  }
  app.querySelector('.count').innerHTML = `<b>${t.count(session.count)}</b> ${t.par(play.par)}`;
  app.querySelector('[data-do=undo]').disabled = !session.count;
  app.querySelector('[data-do=reset]').disabled = !session.count;
}

/** 진행 중인 움직임을 곧바로 끝낸다. 빠르게 이어 눌러도 화면이 규칙을 뒤쫓게 한다. */
function settle() {
  const p = play?.pending;
  if (!p) return;
  play.pending = null;
  clearTimeout(p.timer);
  p.finish();
}

function later(ms, finish) {
  if (calm.matches) return finish();
  play.pending = { finish, timer: setTimeout(settle, ms) };
}

function clearMarks() {
  play.board.querySelectorAll('.landing').forEach((el) => el.remove());
  play.layer.querySelectorAll('.hinted').forEach((el) => el.classList.remove('hinted'));
}

function mark(i) {
  play.board.querySelectorAll('.landing').forEach((el) => el.remove());
  const r = play.session.look(i);
  if (r.to === undefined) return;
  const el = document.createElement('i');
  el.className = `landing ${r.ok ? 'yes' : 'no'}`;
  el.style.setProperty('--x', r.to % play.w);
  el.style.setProperty('--y', Math.floor(r.to / play.w));
  play.board.append(el);
}

function press(i) {
  settle();
  if (play.finished) return;
  const { session, pieces, w } = play;
  const before = session.cells;
  const me = before[i];
  const el = pieces.get(i);
  const r = session.play(i);
  clearMarks();
  if (!r.ok) {
    audio.bump();
    const way = wayOf(me);
    el.animate?.(
      calm.matches ? [{ opacity: 0.4 }, { opacity: 1 }]
        : way.key === 'still' ? [{ rotate: '0deg' }, { rotate: '-3deg' }, { rotate: '3deg' }, { rotate: '0deg' }]
          : [{ transform: 'none' }, { transform: `translate(${Math.sign(way.dx) * 12}%, ${Math.sign(way.dy) * 12}%)` }, { transform: 'none' }],
      { duration: 200, easing: 'ease-out' },
    );
    return say(`<span>${t.reasons[r.reason]({ ...r, v: decompose(me).v })}</span>`, 'no');
  }
  keep();
  audio.say(r.rule === 'merge' ? r.cells[r.to] : me, play.h - 1 - Math.floor(i / w) + (i % w > w / 2 ? 1 : 0));
  announce(before, r, i);

  const there = pieces.get(r.to);
  const pop = (node) => { if (!calm.matches) node.animate?.([{ scale: 0.86 }, { scale: 1.06 }, { scale: 1 }], { duration: 220, easing: 'ease-out' }); };
  if (r.rule === 'step' || r.rule === 'load' || r.rule === 'merge') {
    pieces.delete(i);
    pieces.set(r.to, el);
    setSpot(el, r.to);
    el.classList.add('moving');
    later(170, () => {
      if (there === document.activeElement) el.focus({ preventScroll: true }); // 합쳐져 사라지는 말에 가 있던 초점은 합친 말로 옮긴다
      there?.remove();
      dress(el, r.cells[r.to]);
      if (there) pop(el);
      done();
    });
  } else {
    // 말은 그대로 서 있고 받침만 건너간다
    const [src, dst] = r.by === 'other' ? [r.to, i] : [i, r.to];
    fly(r, src, dst, before);
    later(260, () => {
      play.board.querySelectorAll('.flying').forEach((f) => f.remove());
      for (const k of [i, r.to]) dress(pieces.get(k), r.cells[k]);
      if (r.rule !== 'drop') pop(pieces.get(dst));
      done();
    });
  }
  function done() {
    refresh();
    if (session.won) win();
  }
}

/** 받침 하나가 src 칸의 아래쪽에서 dst 칸의 첫소리 자리로 날아간다. ㅎ 탈락이면 제자리에서 흩어진다. */
function fly(r, src, dst, before) {
  if (calm.matches) return;
  dress(play.pieces.get(src), r.cells[src]);
  const spot = (i, part, s) => {
    const [px, py] = partCenter(s, part);
    return [i % play.w, Math.floor(i / play.w), px / 100 - 0.5, py / 100 - 0.5];
  };
  const el = document.createElement('i');
  el.className = 'flying';
  el.innerHTML = `<svg class="glyph" viewBox="0 0 100 100">${glyphParts(r.jamo)}</svg>`;
  const from = spot(src, 'f', before[src]);
  const to = spot(dst, 'c', before[dst]);
  const css = ([x, y, ox, oy]) => `calc((${x} + ${ox}) * var(--cell)) calc(${y} * (var(--cell) + var(--gut)) + ${oy} * var(--cell))`;
  play.board.append(el);
  el.animate(
    r.rule === 'drop'
      ? [{ translate: css(from), opacity: 1 }, { translate: css([from[0], from[1], from[2], from[3] - 0.5]), opacity: 0 }]
      : [{ translate: css(from), scale: 1 }, { translate: css(to), scale: 0.9 }],
    { duration: 250, easing: 'cubic-bezier(.3,.7,.3,1)', fill: 'forwards' },
  );
}

function announce(before, r, i) {
  if (r.rule === 'step') return say(esc(play.session.count < 3 ? play.note() : ''));
  const pair = (a, b) => (b === FLOOR ? a : `${a} + ${b}`);
  const [first, second] = r.by === 'other' ? [r.to, i] : [i, r.to];
  const [x, y] = [r.cells[first], r.cells[second]];
  const after = r.rule === 'load' || r.rule === 'merge' ? r.cells[r.to] : pair(x, y);
  say(`<b class="rule">${t.ruleNames[r.rule]}</b> <span class="formula">${before[first]} + ${before[second]} → ${after}</span>`, 'yes');
}

/** 완성한 낱말을 가리지 않는 구석. 구석마다 낱말이 있으면 판 아래에 찍는다. */
function sealCorner() {
  const { w, h, goals } = play;
  const corners = { 'bottom right': w * h - 1, 'top right': w - 1, 'bottom left': w * (h - 1), 'top left': 0 };
  return Object.keys(corners).find((k) => !goals.some(([i]) => i === corners[k])) ?? 'below';
}

function win(quiet = false) {
  const { session, par, word } = play;
  const n = session.count;
  play.finished = true;
  play.onWin(n);
  if (!quiet) {
    audio.stamp();
    audio.sing(word);
  }
  play.board.classList.add('won');
  const seal = document.createElement('div');
  seal.className = `seal ${sealCorner()}`;
  seal.innerHTML = wordArt('말길');
  play.board.append(seal);
  const info = WORD_INFO.get(word);
  say(`<b class="rule">${t.won(word)}</b> <span>${info.rr} · ${info.en}</span>`, 'yes');
  const box = app.querySelector('.result');
  box.innerHTML = `<p>${t.count(n)}, ${n <= par ? t.perfect : t.longer(n - par)}</p>${play.after() ? `<p>${play.after()}</p>` : ''}
    <div class="buttons">${play.next ? `<button class="primary" data-do="next">${t.next}</button>` : `<a class="primary" href="#">${t.home}</a>`}
    <button data-do="reset">${t.again}</button><button data-do="share">${t.share}</button></div><textarea class="copy" readonly hidden rows="4"></textarea>`;
  box.hidden = false;
  app.querySelector('.controls').hidden = true;
  if (!quiet) box.querySelector('.primary').focus({ preventScroll: true });
}

function rewind(how) {
  settle();
  const { session } = play;
  if (!session.count) return;
  const active = document.activeElement?.closest?.('.piece')?.dataset.at;
  let back = active;
  if (how === 'undo') back = session.undo(); else session.reset();
  keep();
  const held = document.activeElement;
  const lost = play.finished; // 결과의 단추는 되돌리면 사라진다
  play.finished = false;
  play.board.classList.remove('won');
  play.board.querySelectorAll('.seal, .flying').forEach((el) => el.remove());
  app.querySelector('.result').hidden = true;
  app.querySelector('.controls').hidden = false;
  clearMarks();
  placePieces();
  say(esc(play.note()));
  refresh();
  if (active !== undefined) nearest(Number(back)).focus();
  else if (lost || held.disabled) play.layer.querySelector('.piece').focus({ preventScroll: true });
}

function hint() {
  settle();
  if (play.finished) return;
  clearMarks();
  const i = play.session.hint();
  if (i === null) return say(t.dead, 'no');
  play.pieces.get(i).classList.add('hinted');
  mark(i);
  say(t.hinted(play.session.cells[i]));
}

async function share() {
  const text = shareText({
    title: `${t.title} ${play.title}`, word: play.word, count: play.session.count, par: play.par,
    chant: play.session.chant, url: location.href, lang: lang(),
  });
  const btn = app.querySelector('[data-do=share]');
  const box = app.querySelector('.copy');
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = t.copied;
  } catch {
    say(t.copyFail);
  }
  box.value = text;
  box.hidden = false;
}

// ── 규칙 책 ──────────────────────────────────────────────
function openBook() {
  const b = t.book;
  const arrow = { still: '·', right: '→', left: '←', up: '↑', down: '↓', upright: '↗', downleft: '↙' };
  const vowels = [...'ㅏㅓㅗㅜㅑㅕㅛㅠㅘㅝㅡㅣ'].map((v) => {
    const s = String.fromCharCode(0xac00 + (11 * 21 + [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'].indexOf(v)) * 28);
    const way = wayOf(s);
    const far = Math.max(Math.abs(way.dx), Math.abs(way.dy));
    return `<li>${glyphSvg(s)}<span>${arrow[way.key]} ${way.key === 'still' ? t.stay : far}</span></li>`;
  }).join('');
  const shown = { load: '가+ㅁ=감', link: '각+아=가+가', merge: '사+이=새', breath: '각+하=가+카', tense: '각+가=가+까', drop: '좋+아=조+아' };
  const draw = (f) => [...f].map((c) => (c === '+' || c === '=' ? `<i>${c === '=' ? '→' : '+'}</i>` : glyphSvg(c))).join('');
  const rules = Object.entries(shown).map(([k, f]) => `<li><span class="demo" role="img" aria-label="${f.replace('=', ' → ')}">${draw(f)}</span><span><b>${t.ruleNames[k]}</b> ${b.items[k]}</span></li>`).join('');
  const sums = vowelSums().map(([x, y, sum]) => `<li>${x} + ${y} = ${sum}</li>`).join('');
  book.setAttribute('aria-label', t.rules);
  book.innerHTML = `<div class="page"><button data-do="close" autofocus>${t.close}</button>
    <h2>${b.move}</h2><p>${b.moveText}</p><ul class="vowels">${vowels}</ul>
    <h2>${b.meet}</h2><p>${b.meetText}</p><ul class="rules">${rules}</ul>
    <h2>${b.sum}</h2><p>${b.sumText}</p><ul class="sums">${sums}</ul>
    <h2>${b.real}</h2><p>${b.realText}</p></div>`;
  if (!book.open) book.showModal();
}

// ── 입력 ─────────────────────────────────────────────────
/** 칸 번호 i 에서 가장 가까운 말. step 을 주면 그 방향에 있는 말만 본다. */
function nearest(i, step) {
  const { w } = play;
  const [x, y] = [i % w, Math.floor(i / w)];
  let best = null;
  for (const el of play.layer.querySelectorAll('.piece')) {
    const dx = (el.dataset.at % w) - x;
    const dy = Math.floor(el.dataset.at / w) - y;
    let cost = Math.abs(dx) + Math.abs(dy);
    if (step) {
      const ahead = dx * step[0] + dy * step[1];
      if (ahead <= 0) continue;
      cost = ahead + 2.1 * Math.abs(step[0] ? dy : dx);
    }
    if (!best || cost < best[0]) best = [cost, el];
  }
  return best?.[1] ?? null;
}

function showSound() {
  const btn = app.querySelector('[data-do=sound]');
  btn.setAttribute('aria-pressed', store.get('sound'));
  btn.textContent = store.get('sound') ? t.soundOn : t.soundOff;
}

function speak(to) {
  settle();
  t = TEXT[to];
  document.documentElement.lang = to;
  showUnsaved();
  if (!play) return showHome();
  const finished = play.finished;
  drawPlay();
  if (finished) win(true);
}

const ACTIONS = {
  rules(a) {
    a.focus({ preventScroll: true }); // Safari 는 마우스로 누른 단추에 초점을 주지 않아, 창을 닫으면 돌아갈 곳이 없다
    openBook();
  },
  close: () => book.close(),
  sound() {
    store.set('sound', !store.get('sound'));
    showSound();
  },
  lang() {
    const to = lang() === 'ko' ? 'en' : 'ko';
    store.set('lang', to);
    redraw(() => speak(to));
  },
  renew: (a) => store.set('endless', { seed: Number(a.hash.split('/')[1]), stage: 1 }), // 여는 일은 링크가 한다
  undo: () => rewind('undo'),
  reset: () => rewind('reset'),
  hint,
  next: () => play.next(),
  share,
};

let pressed; // 누르기 시작한 말의 칸
document.addEventListener('click', (e) => {
  if (e.target === book) return book.close();
  const btn = e.target.closest('[data-do]');
  if (btn) return ACTIONS[btn.dataset.do](btn);
  // 움직이던 말이 누른 말을 덮으면 click 은 둘을 담은 칸막이로 온다. 누르기 시작한 칸이 그대로면 그 말을 누른 것으로 본다.
  const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('.piece');
  const piece = e.target.closest('.piece') ?? (over?.dataset.at === pressed ? over : null);
  if (piece && play) press(Number(piece.dataset.at));
});

// 누르고 있는 동안에는 말을 새로 그리지 않는다. 누른 말이 그사이 지워지면 브라우저가 click 을 보내지 않는다.
addEventListener('pointerdown', (e) => {
  pressed = e.target.closest('.piece')?.dataset.at;
  clearTimeout(play?.pending?.timer);
});
for (const up of ['pointerup', 'pointercancel', 'contextmenu']) {
  addEventListener(up, () => {
    const p = play?.pending;
    if (!p) return;
    clearTimeout(p.timer);
    p.timer = setTimeout(settle);
  });
}

app.addEventListener('pointerover', (e) => {
  if (!play || play.finished || e.pointerType === 'touch') return;
  const piece = e.target.closest('.piece');
  if (piece && !play.pending) mark(Number(piece.dataset.at));
});
app.addEventListener('pointerout', (e) => {
  if (play && e.pointerType !== 'touch' && e.target.closest('.piece')) play.board.querySelectorAll('.landing').forEach((el) => el.remove());
});
app.addEventListener('focusin', (e) => {
  const piece = e.target.closest('.piece');
  if (play && !play.finished && piece?.matches(':focus-visible')) mark(Number(piece.dataset.at));
});

const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
document.addEventListener('keydown', (e) => {
  if (e.repeat && e.key === 'Enter') return e.preventDefault(); // 누르고 있으면 결과를 보기도 전에 다음 판으로 넘어간다
  if (!play || book.open || e.ctrlKey || e.metaKey || e.altKey || e.target.matches('textarea')) return;
  const step = ARROWS[e.key];
  if (step) {
    e.preventDefault();
    const at = document.activeElement?.closest?.('.piece')?.dataset.at;
    const el = at === undefined ? play.layer.querySelector('.piece') : nearest(Number(at), step);
    el?.focus();
    return;
  }
  // 한글 입력 상태에서는 로마자가 오지 않으므로 자판의 자리로 본다
  const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.code.replace('Key', '').toLowerCase();
  const act = { z: 'undo', r: 'reset', h: 'hint' }[letter];
  if (act) { e.preventDefault(); ACTIONS[act](); }
});

// 다른 탭에서 푼 기록과 바꾼 설정을 이 탭에도 들인다
addEventListener('storage', (e) => {
  if (e.key !== KEY) return;
  store.refresh();
  const to = store.get('lang') ?? lang();
  if (to !== lang()) redraw(() => speak(to));
  else if (!play) redraw(showHome);
  showSound();
});

addEventListener('hashchange', () => { settle(); book.close(); redraw(openRoute); scrollTo(0, 0); });
document.documentElement.lang = lang();
openRoute();
