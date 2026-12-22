/**
 * Keeps only a band of a recording, before the boost limiter sees it. The high-pass removes sub-bass too low to
 * be heard, which still takes up headroom; the low-pass removes what rides above the sound that is wanted (on the
 * heartbeat a flowing noise above about 150 Hz, which the trim would lift with the thump). The filters run over the
 * decoded samples (a BiquadFilter node would sit after them, behind the limiter). Each is a 4th order
 * Butterworth, 24 dB per octave, run forwards only, so nothing rings ahead of a beat.
 */
import { bandCoefficients } from "../domain/equalizer";

/** Cutoff in Hz by recording id; a recording that is not listed is not filtered. */
export type RecordingCutoffs = Readonly<Record<string, number>>;

export interface RecordingBand {
  highPass: RecordingCutoffs;
  lowPass: RecordingCutoffs;
}

export const RECORDING_HIGH_PASS_HZ: RecordingCutoffs = {
  // heartbeat
  "fs-266531": 35,
};
export const RECORDING_LOW_PASS_HZ: RecordingCutoffs = {
  // heartbeat
  "fs-266531": 150,
};
export const DEFAULT_RECORDING_BAND: RecordingBand = { highPass: RECORDING_HIGH_PASS_HZ, lowPass: RECORDING_LOW_PASS_HZ };
export const HIGH_PASS_HZ_RANGE = [20, 60] as const;
export const LOW_PASS_HZ_RANGE = [80, 400] as const;

/** 4次バターワースを構成する2段のQ */
const STAGE_Q = [0.5412, 1.3066];

function butterworth(channels: readonly Float32Array[], type: "lowcut" | "highcut", hz: number, sampleRate: number): void {
  for (const q of STAGE_Q) {
    const { b, a } = bandCoefficients({ type, frequency: hz, gain: 0, q }, sampleRate);
    for (const data of channels) {
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < data.length; i++) {
        const x = data[i];
        const y = b[0] * x + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        data[i] = y;
      }
    }
  }
}

/** Removes what lies below `hz`, in place. */
export const highPass = (channels: readonly Float32Array[], hz: number, sampleRate: number): void => butterworth(channels, "lowcut", hz, sampleRate);
/** Removes what lies above `hz`, in place. */
export const lowPass = (channels: readonly Float32Array[], hz: number, sampleRate: number): void => butterworth(channels, "highcut", hz, sampleRate);

/** 開発用画面の心臓音の設定 */
export interface CutoffSetting {
  enabled: boolean;
  hz: number;
}

/** 保存値を範囲内の設定にする */
export function normalizeCutoffSetting(value: unknown, [min, max]: readonly [number, number], fallback: CutoffSetting): CutoffSetting {
  const stored = (value ?? {}) as Partial<CutoffSetting>;
  return {
    enabled: typeof stored.enabled === "boolean" ? stored.enabled : fallback.enabled,
    hz: typeof stored.hz === "number" && Number.isFinite(stored.hz) ? Math.max(min, Math.min(max, stored.hz)) : fallback.hz,
  };
}

/** 開発用画面がコピーする定数 */
export function formatCutoffs(name: string, table: RecordingCutoffs): string {
  const rows = Object.entries(table).map(([id, hz]) => `  "${id}": ${hz},\n`);
  return `export const ${name}: RecordingCutoffs = {${rows.length ? "\n" + rows.join("") : ""}};`;
}
