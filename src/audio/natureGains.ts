/**
 * The level trim of each nature source, in dB, applied by the audio engine to that source's recording only (not
 * to oscillators). It changes neither the reach nor the mix normalisation. Tuned by ear in the development-only
 * sound tuning screen: paste its copied table here, no sound file is rebuilt or downloaded again.
 */
import { NATURE_SOURCES, type NatureSource } from "../domain/sound";

export type NatureGains = Readonly<Record<NatureSource, number>>;

export const NATURE_GAIN_DB: NatureGains = {
  rain: 0,
  stream: 0,
  waterfall: 0,
  reeds: 0,
  airplane: 0,
  campfire: 0,
  waves: 0,
  cafe: 0,
  train: 0,
  heartbeat: 0,
};

/** 調整画面の範囲 */
export const GAIN_DB_RANGE = [-24, 30] as const;
export const GAIN_DB_STEP = 0.5;

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

/** 保存値の検証 */
export function normalizeGains(value: unknown): NatureGains {
  const stored = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(
    NATURE_SOURCES.map((source) => {
      const db = stored[source];
      const valid = typeof db === "number" && Number.isFinite(db);
      return [source, valid ? Math.max(GAIN_DB_RANGE[0], Math.min(GAIN_DB_RANGE[1], db)) : NATURE_GAIN_DB[source]];
    }),
  ) as Record<NatureSource, number>;
}

/** The table as TypeScript, ready to paste over NATURE_GAIN_DB. */
export function formatGainTable(gains: NatureGains): string {
  return ["export const NATURE_GAIN_DB: NatureGains = {", ...NATURE_SOURCES.map((source) => `  ${source}: ${Number(gains[source].toFixed(1))},`), "};"].join("\n");
}
