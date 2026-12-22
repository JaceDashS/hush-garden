/**
 * The level trim of each nature recording, in dB, applied by the audio engine to that recording only (not to
 * oscillators). It changes neither the reach nor the mix normalisation. Tuned by ear in the development-only
 * sound tuning screen: paste its copied table here, no sound file is rebuilt or downloaded again.
 */
import { RECORDINGS } from "../domain/recordings";
import { NATURE_SOURCES } from "../domain/sound";

/** Keyed by recording id; an id that is not listed plays at 0 dB. */
export type RecordingGains = Readonly<Record<string, number>>;

export const RECORDING_GAIN_DB: RecordingGains = {
  // rain
  "fs-757276": 0,
  "fs-369547": 0,
  "fs-737691": 0,
  // stream
  "fs-517145": 0,
  "fs-185987": 0,
  "fs-730828": 0,
  // waterfall
  "fs-693486": 0,
  "fs-135927": 0,
  "fs-660266": 0,
  // reeds
  "fs-665640": 0,
  "fs-808211": 0,
  "fs-737579": 0,
  // airplane
  "fs-457065": 0,
  // campfire
  "fs-501417": 0,
  "fs-410917": 0,
  "fs-528079": 0,
  // waves
  "fs-362300": 0,
  "fs-635404": 0,
  "fs-868990": 0,
  // cafe
  "fs-190941": 0,
  "fs-732984": 0,
  // train
  "fs-569165": 0,
  "fs-838070": 0,
  "fs-525057": 0,
  // heartbeat
  "fs-266531": 0,
};

/** 調整画面の範囲 */
export const GAIN_DB_RANGE = [-24, 30] as const;
export const GAIN_DB_STEP = 0.5;

export const dbToGain = (db: number): number => Math.pow(10, db / 20);

/** 未登録の録音は 0 dB */
export const gainDbOf = (gains: RecordingGains, recording: string): number => gains[recording] ?? 0;

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" ? (value as Record<string, unknown>) : {});

/** 保存値の検証 */
export function normalizeGains(value: unknown): RecordingGains {
  const stored = record(value);
  return Object.fromEntries(
    NATURE_SOURCES.flatMap((source) => RECORDINGS[source]).map(({ id }) => {
      const db = stored[id];
      const valid = typeof db === "number" && Number.isFinite(db);
      return [id, valid ? Math.max(GAIN_DB_RANGE[0], Math.min(GAIN_DB_RANGE[1], db)) : gainDbOf(RECORDING_GAIN_DB, id)];
    }),
  );
}

/** A table stored by the earlier per-source version: each source's value goes to all of its recordings. */
export function migrateSourceGains(value: unknown): RecordingGains {
  const stored = record(value);
  return normalizeGains(Object.fromEntries(NATURE_SOURCES.flatMap((source) => RECORDINGS[source].map(({ id }) => [id, stored[source]]))));
}

/** The table as TypeScript, ready to paste over RECORDING_GAIN_DB. */
export function formatGainTable(gains: RecordingGains): string {
  const lines = NATURE_SOURCES.flatMap((source) => ["  // " + source, ...RECORDINGS[source].map(({ id }) => `  "${id}": ${Number(gainDbOf(gains, id).toFixed(1))},`)]);
  return ["export const RECORDING_GAIN_DB: RecordingGains = {", ...lines, "};"].join("\n");
}
