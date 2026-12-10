/**
 * The safety net on the final output. react-native-audio-api has no compressor, so a wave shaper rounds off peaks
 * instead: quiet sound passes unchanged, and a sum that would pass 1 is bent smoothly below it instead of being cut.
 */

/** Below this level (-4.4 dBFS) the output equals the input. */
export const LIMIT_KNEE = 0.6;
/**
 * The level (-1.4 dBFS) the curve bends toward and never passes. The shaper's 4x oversampling filter can still
 * overshoot a heavily rounded wave; `OUTPUT_PEAK` after it catches that.
 */
export const LIMIT_CEILING = 0.85;
/** The shaper sees the input divided by this, so peaks up to this level are rounded rather than cut. */
export const LIMIT_RANGE = 8;

/** Leaves values up to the knee alone and bends the rest smoothly toward the ceiling, never reaching it. */
export function softClip(value: number): number {
  const size = Math.abs(value);
  if (size <= LIMIT_KNEE) return value;
  const room = LIMIT_CEILING - LIMIT_KNEE;
  return Math.sign(value) * (LIMIT_KNEE + room * Math.tanh((size - LIMIT_KNEE) / room));
}

/** The shaper curve for an input already divided by LIMIT_RANGE. */
export function limiterCurve(points = 8193): Float32Array {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) curve[i] = softClip(((i / (points - 1)) * 2 - 1) * LIMIT_RANGE);
  return curve;
}

/**
 * The last stage after the limiter: a hard clamp at -1 dBFS with no oversampling. The limiter's oversampling
 * filter can still ring past its ceiling on extreme sound (full white noise with a full square wave), and a
 * shaper without oversampling never outputs more than its curve, so this bounds every sample. Ordinary sound
 * stays below it and passes unchanged.
 */
export const OUTPUT_PEAK = 0.891;

/** The clamp curve over inputs -1 to 1: unchanged inside ±OUTPUT_PEAK, flat outside. */
export function outputClampCurve(points = 4097): Float32Array {
  const curve = new Float32Array(points);
  for (let i = 0; i < points; i++) curve[i] = Math.max(-OUTPUT_PEAK, Math.min(OUTPUT_PEAK, (i / (points - 1)) * 2 - 1));
  return curve;
}
