// 진행 저장. 저장소를 쓸 수 없는 환경에서는 이번 방문 동안만 기억한다.
const KEY = 'malgil';
const EMPTY = { best: {}, last: '1-1', lang: null, sound: true, endless: null, longest: 0, daily: null };

export function createStore(storage) {
  let data = { ...EMPTY };
  try {
    const saved = JSON.parse(storage.getItem(KEY));
    if (saved && typeof saved === 'object') data = { ...EMPTY, ...saved };
  } catch { /* 저장된 값이 없거나 깨졌으면 처음 상태로 시작한다 */ }
  return {
    get: (k) => data[k],
    set(k, v) {
      data[k] = v;
      try { storage.setItem(KEY, JSON.stringify(data)); } catch { /* 저장이 막혀 있으면 메모리에만 둔다 */ }
    },
    /** 판을 끝냈을 때 부른다. 더 적은 수로 풀었을 때만 바꾼다. */
    record(id, count) {
      const old = data.best[id];
      if (old === undefined || count < old) this.set('best', { ...data.best, [id]: count });
    },
  };
}
