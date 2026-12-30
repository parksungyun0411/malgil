// 한 판을 두는 동안의 기록. 판은 바꾸지 않고 둔 수를 쌓기만 한다.
import { act, isWon } from './engine.js';
import { solve } from './solver.js';
import { decompose } from './hangul.js';

export function createSession({ w, h, cells, goals }) {
  const states = [cells];
  const moves = [];
  const now = () => states[states.length - 1];
  return {
    w, h, goals,
    get cells() { return now(); },
    get count() { return moves.length; },
    get won() { return isWon(now(), goals); },
    /** 지금까지 소리 낸 모음을 차례로 적은 문자열 */
    get chant() { return moves.map((i, k) => decompose(states[k][i]).v).join(''); },
    look: (i) => act({ w, h, cells: now() }, i),
    play(i) {
      const r = act({ w, h, cells: now() }, i);
      if (r.ok) { states.push(r.cells); moves.push(i); }
      return r;
    },
    /** 한 수 되돌리고, 되돌린 말이 서 있던 칸 번호를 준다. 되돌릴 수가 없으면 null */
    undo() {
      if (!moves.length) return null;
      states.pop();
      return moves.pop();
    },
    reset() {
      states.length = 1;
      moves.length = 0;
    },
    /** 다음에 누를 칸 번호. 여기서는 완성할 수 없으면 null */
    hint() {
      return solve({ w, h, cells: now(), goals })?.moves?.[0] ?? null;
    },
  };
}
