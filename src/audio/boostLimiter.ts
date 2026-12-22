/**
 * Holds a boosted recording's peaks below full scale on its own, before its speaker joins the mix.
 * react-native-audio-api has no compressor, and a wave shaper driven this hard would distort, so the decoded
 * samples are turned down around each peak instead: a look-ahead gain envelope that keeps the wave shape. The
 * level trim itself stays on the engine's gain node, so the samples only carry the reduction.
 */

import { dbToGain } from "./natureGains";

/** 開発用画面で変えられる値 */
export interface BoostLimit {
  /** The level the boosted samples never pass, in dBFS. */
  ceilingDb: number;
  /** How fast the gain comes back after a peak (time constant). */
  releaseMs: number;
}

/**
 * Measured on the built files (2026-12-22). -2 dBFS is the peak the built long recordings already reach (the
 * build's true-peak ceiling), so a boosted recording drives the master limiter no harder at its peaks than
 * unboosted rain, and it is above the heartbeat's own -3 dBFS. With 30 ms of release the body of a beat comes
 * up behind its thump.
 */
export const BOOST_CEILING_DB = -2;
export const BOOST_RELEASE_MS = 30;
export const DEFAULT_BOOST_LIMIT: BoostLimit = { ceilingDb: BOOST_CEILING_DB, releaseMs: BOOST_RELEASE_MS };
export const BOOST_CEILING_DB_RANGE = [-6, -1] as const;
export const BOOST_CEILING_DB_STEP = 0.5;
export const BOOST_RELEASE_MS_RANGE = [10, 200] as const;
export const BOOST_RELEASE_MS_STEP = 5;

const within = (value: unknown, [min, max]: readonly [number, number], fallback: number) => (typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback);

/** 保存値を範囲内の設定にする */
export function normalizeBoostLimit(value: unknown): BoostLimit {
  const stored = (value ?? {}) as Partial<BoostLimit>;
  return { ceilingDb: within(stored.ceilingDb, BOOST_CEILING_DB_RANGE, BOOST_CEILING_DB), releaseMs: within(stored.releaseMs, BOOST_RELEASE_MS_RANGE, BOOST_RELEASE_MS) };
}

/** 開発用画面がコピーする定数 */
export function formatBoostLimit(limit: BoostLimit): string {
  return `export const BOOST_CEILING_DB = ${limit.ceilingDb};\nexport const BOOST_RELEASE_MS = ${limit.releaseMs};`;
}

/** 先読みと保持(秒) */
const LOOKAHEAD = 0.005;
// 先読みと合わせて 30 Hz の半周期(17 ms)を覆い、低音の波形の中で音量が揺れないようにする。
// 移動平均がピークを超えないために、保持は先読み以上でなければならない。
const HOLD = 0.012;

/**
 * Turns the samples down where `boost` (a linear gain above 1) would push them past the ceiling. Channels share
 * one envelope so the stereo image holds. Nothing changes where the boosted signal already fits.
 */
export function limitBoost(channels: readonly Float32Array[], boost: number, sampleRate: number, limiter: BoostLimit = DEFAULT_BOOST_LIMIT): void {
  const length = channels[0]?.length ?? 0;
  if (!(boost > 1) || !length) return;
  const limit = dbToGain(limiter.ceilingDb) / boost;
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
  const recover = 1 - Math.exp(-1 / ((limiter.releaseMs / 1000) * sampleRate));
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
