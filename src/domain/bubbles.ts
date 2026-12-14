/** 말풍선 메뉴의 시간 계산이다. 화면 코드와 떨어져 있어 Node 테스트에서 바로 확인할 수 있다. */

/** 첫 말풍선이 떠오르는 시간이다. */
export const BUBBLE_POP_MS = 170;
/** 말풍선 사이의 시차이다. */
export const BUBBLE_STAGGER_MS = 40;
/** 묶음이 접히며 사라지는 시간이다. */
export const BUBBLE_CLOSE_MS = 130;

/** `count`개의 말풍선이 모두 떠오르는 데 걸리는 시간이다. */
export function bubbleOpenMs(count: number): number {
  return BUBBLE_POP_MS + BUBBLE_STAGGER_MS * Math.max(0, count - 1);
}

/** i번째 말풍선이 0에서 1까지의 진행 값 가운데 어느 구간에서 떠오르는지 돌려준다. */
export function bubbleWindow(index: number, count: number): [number, number] {
  const total = bubbleOpenMs(count);
  const start = (index * BUBBLE_STAGGER_MS) / total;
  return [start, Math.min(1, start + BUBBLE_POP_MS / total)];
}
