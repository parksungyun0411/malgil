// 진행 저장. 저장소를 쓸 수 없는 환경에서는 이번 방문 동안만 기억한다.
export const KEY = 'malgil';
const EMPTY = { best: {}, last: '1-1', lang: null, sound: true, endless: null, longest: 0, daily: null, going: null };

const isRecord = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isCount = (v) => Number.isSafeInteger(v) && v > 0;
// 저장소는 같은 출처의 다른 페이지도 쓸 수 있으므로 읽을 때 모양을 확인한다. 어긋난 항목만 처음 값으로 둔다.
const VALID = {
  best: isRecord,
  last: (v) => typeof v === 'string',
  lang: (v) => v === 'ko' || v === 'en',
  sound: (v) => typeof v === 'boolean',
  endless: (v) => isRecord(v) && Number.isSafeInteger(v.seed) && v.seed >= 0 && v.seed < 1e10 && isCount(v.stage) && v.stage < 1e4,
  longest: isCount,
  daily: (v) => isRecord(v) && typeof v.date === 'string' && Array.isArray(v.done) && v.done.every(isCount),
  going: (v) => isRecord(v) && typeof v.at === 'string' && Array.isArray(v.moves) && v.moves.every((i) => i === 0 || isCount(i)),
};

function clean(saved) {
  const data = { ...EMPTY };
  if (!isRecord(saved)) return data;
  for (const k of Object.keys(EMPTY)) if (VALID[k](saved[k])) data[k] = saved[k];
  data.best = Object.fromEntries(Object.entries(data.best).filter(([, n]) => isCount(n)));
  return data;
}

// 탭을 여러 개 열어 두면 저장된 값이 더 새로울 수 있다. 기록은 양쪽을 합치고, 나머지는 새로 정한 쪽을 따른다.
const JOIN = {
  best: (now, old) => ({ ...old, ...Object.fromEntries(Object.entries(now).map(([id, n]) => [id, Math.min(n, old[id] ?? n)])) }),
  longest: (now, old) => Math.max(now, old),
  daily: (now, old) => (now && now.date === old?.date ? { ...now, done: [...new Set([...old.done, ...now.done])] } : now ?? old),
};
const join = (k, now, old) => (JOIN[k] ? JOIN[k](now, old) : now);

/** onSet 은 값을 정할 때마다 부른다. 그때 failed 를 보면 저장됐는지 알 수 있다. */
export function createStore(storage, onSet = () => {}) {
  const data = clean(null);
  const unsaved = new Map(); // 쓰지 못한 변경. 다시 써질 때까지 들고 있는다
  const store = {
    get: (k) => data[k],
    get failed() { return unsaved.size > 0; },
    /** 다른 탭이 저장한 값을 들이고, 이 탭이 아직 저장하지 못한 변경을 그 위에 더한다. 저장된 값이 없거나 깨졌으면 지금 값을 그대로 쓴다. */
    refresh() {
      let saved = null;
      try { saved = JSON.parse(storage.getItem(KEY)); } catch { /* 아래에서 거른다 */ }
      if (!isRecord(saved)) return;
      for (const [k, v] of Object.entries(clean(saved))) data[k] = join(k, v, data[k]);
      for (const [k, v] of unsaved) data[k] = join(k, v, data[k]);
    },
    set(k, v) {
      store.refresh();
      data[k] = join(k, v, data[k]);
      unsaved.set(k, data[k]);
      try {
        storage.setItem(KEY, JSON.stringify(data));
        unsaved.clear();
      } catch { /* 저장이 막혔거나 공간이 모자라면 메모리에만 둔다 */ }
      onSet();
    },
    /** 판을 끝냈을 때 부른다. 더 적은 수로 풀었을 때만 바꾼다. */
    record(id, count) {
      const old = data.best[id];
      if (old === undefined || count < old) store.set('best', { ...data.best, [id]: count });
    },
  };
  store.refresh();
  return store;
}

/** 이어서 할 판. 마지막으로 연 판부터 뒤로, 없으면 처음부터 아직 못 푼 판을 찾는다. 다 풀었으면 마지막 판. */
export function resumeAt(ids, last, best) {
  const from = Math.max(0, ids.indexOf(last));
  return [...ids.slice(from), ...ids.slice(0, from)].find((id) => best[id] === undefined) ?? ids.at(-1);
}

/** 오늘의 말판에서 다음에 풀 번호. n번 뒤에서 먼저 찾고, 없으면 앞에 남은 판을 준다. 다 풀었으면 undefined. */
export function nextDaily(done, n = 0) {
  const left = [1, 2, 3].filter((k) => k !== n && !done.includes(k));
  return left.find((k) => k > n) ?? left[0];
}

/** 끝없는 길의 한 판에 이르렀을 때 남길 내 길. 처음 연 길이거나 내 길의 다음 판일 때만 바뀌고, 남이 보낸 주소로는 바뀌지 않는다. */
export function roadAfter(mine, seed, stage) {
  return !mine || (seed === mine.seed && stage === mine.stage + 1) ? { seed, stage } : mine;
}
