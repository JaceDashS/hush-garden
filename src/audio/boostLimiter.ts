/**
 * Holds a boosted recording's peaks below full scale on its own, before its speaker joins the mix.
 * react-native-audio-api has no compressor, and a wave shaper driven this hard would distort, so the decoded
 * samples are turned down around each peak instead: a look-ahead gain envelope that keeps the wave shape. The
 * level trim itself stays on the engine's gain node, so the samples only carry the reduction.
 */

/**
 * The highest sample (-5 dBFS) a boosted recording reaches at full speaker level. It stays under the master
 * limiter's knee with room for the peaks between samples.
 */
export const BOOST_CEILING = 0.56;
/** 先読み、保持、復帰(秒) */
const LOOKAHEAD = 0.005;
// 낮은 심장 소리(30 Hz)의 반 주기보다 길게 붙잡아, 파형 한 번마다 음량이 출렁이며 생기는 왜곡을 막는다.
const HOLD = 0.03;
const RELEASE = 0.12;

/**
 * Turns the samples down where `boost` (a linear gain above 1) would push them past the ceiling. Channels share
 * one envelope so the stereo image holds. Nothing changes where the boosted signal already fits.
 */
export function limitBoost(channels: readonly Float32Array[], boost: number, sampleRate: number): void {
  const length = channels[0]?.length ?? 0;
  if (!(boost > 1) || !length) return;
  const limit = BOOST_CEILING / boost;
  const need = new Float32Array(length).fill(1);
  let over = false;
  for (const data of channels) {
    for (let i = 0; i < length; i++) {
      const size = Math.abs(data[i]);
      if (size > limit && limit / size < need[i]) {
        need[i] = limit / size;
        over = true;
      }
    }
  }
  if (!over) return;
  const ahead = Math.max(1, Math.round(LOOKAHEAD * sampleRate));
  const hold = Math.round(HOLD * sampleRate);
  const recover = 1 - Math.exp(-1 / (RELEASE * sampleRate));
  // 各位置の [i - hold, i + ahead] の最小値(単調キュー)
  const queue = new Int32Array(length);
  let head = 0;
  let tail = 0;
  let next = 0;
  const held = new Float32Array(length);
  let previous = 1;
  for (let i = 0; i < length; i++) {
    for (const end = Math.min(length - 1, i + ahead); next <= end; next++) {
      while (tail > head && need[queue[tail - 1]] >= need[next]) tail--;
      queue[tail++] = next;
    }
    while (queue[head] < i - hold) head++;
    previous = Math.min(need[queue[head]], previous + (1 - previous) * recover);
    held[i] = previous;
  }
  // Averaging over the look-ahead makes the gain slide down to each peak instead of stepping.
  let sum = 0;
  for (let i = 0; i < length; i++) {
    sum += held[i];
    if (i > ahead) sum -= held[i - ahead - 1];
    const gain = Math.min(1, sum / Math.min(i + 1, ahead + 1));
    if (gain >= 1) continue;
    for (const data of channels) data[i] *= gain;
  }
}
