/**
 * Timing of the sound waves a speaker sends across the ground. Each speaker sends its rings at its own uneven
 * pace, so the garden does not pulse in step.
 */

/** Seconds one ring takes to grow from the speaker to the edge of its reach. */
export const RIPPLE_SECONDS = 2.7;
/** Shortest and longest wait in seconds between two rings of one speaker. */
export const RIPPLE_INTERVAL = [0.6, 1.4] as const;
/** Rings one speaker needs at once: enough that a ring has finished before it is sent again. */
export const RIPPLE_POOL = Math.ceil(RIPPLE_SECONDS / RIPPLE_INTERVAL[0]);

/** The wait in seconds before a speaker sends its next ring. */
export function nextRippleInterval(random: () => number = Math.random): number {
  const [low, high] = RIPPLE_INTERVAL;
  return low + (high - low) * Math.min(1, Math.max(0, random()));
}

/** The wait in seconds before a speaker that has just appeared sends its first ring. */
export function firstRippleDelay(random: () => number = Math.random): number {
  return RIPPLE_INTERVAL[1] * Math.min(1, Math.max(0, random()));
}

/** One ring of a speaker: `send` starts it from the speaker, `rest` stops it and puts it back there, unseen. */
export interface RippleRing {
  send(): void;
  rest(): void;
}

/** Sends the rings in turn at an uneven pace until the returned function is called, which rests every ring. */
export function startRipples(rings: readonly RippleRing[], random: () => number = Math.random): () => void {
  let next = 0;
  let timer: ReturnType<typeof setTimeout>;
  const send = () => {
    rings[next].send();
    next = (next + 1) % rings.length;
    timer = setTimeout(send, nextRippleInterval(random) * 1000);
  };
  timer = setTimeout(send, firstRippleDelay(random) * 1000);
  return () => {
    clearTimeout(timer);
    // 멈춘 자리에 남은 물결이 다시 보이지 않도록 처음 상태로 되돌린다.
    for (const ring of rings) ring.rest();
  };
}
