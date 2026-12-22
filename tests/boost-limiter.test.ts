import assert from "node:assert/strict";
import test from "node:test";
import { BOOST_CEILING_DB, DEFAULT_BOOST_LIMIT, formatBoostLimit, limitBoost, normalizeBoostLimit } from "../src/audio/boostLimiter";
import { OUTPUT_PEAK } from "../src/audio/limiter";
import { dbToGain } from "../src/audio/natureGains";

const RATE = 44100;
const sine = (frequency: number, amplitude: number, seconds = 1) => Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / RATE));
const peak = (data: Float32Array) => data.reduce((max, value) => Math.max(max, Math.abs(value)), 0);

const CEILING = dbToGain(BOOST_CEILING_DB);

test("a boosted recording never passes the ceiling, which is under the output clamp", () => {
  // above the heartbeat's own -3 dBFS peak, so boosting never turns its thumps down
  assert.ok(BOOST_CEILING_DB > -3 && CEILING < OUTPUT_PEAK);
  const boost = 8;
  const left = sine(50, 0.05);
  const right = sine(50, 0.05);
  // a sudden thump in one channel
  for (let i = 20000; i < 24000; i++) left[i] *= 14;
  limitBoost([left, right], boost, RATE);
  assert.ok(peak(left) * boost <= CEILING + 1e-6);
  assert.ok(peak(right) * boost <= CEILING + 1e-6);
});

test("nothing changes at or below 0 dB, or where the boosted signal already fits", () => {
  const quiet = sine(200, 0.1);
  const loud = sine(200, 0.9);
  const before = [quiet.slice(), loud.slice()];
  limitBoost([loud], 1, RATE);
  limitBoost([quiet], 4, RATE);
  assert.deepEqual([quiet, loud], before);
});

test("a low tone over the ceiling is turned down without changing its shape", () => {
  const data = sine(40, 0.5);
  limitBoost([data], 8, RATE);
  const settled = data.subarray(RATE / 2);
  const expected = sine(40, 0.5).subarray(RATE / 2);
  const gain = peak(settled) / peak(expected);
  assert.ok(settled.every((value, i) => Math.abs(value - expected[i] * gain) < 0.002 * gain));
});

// thumps: a 40 Hz burst that dies away, once a second, peaking at -3 dBFS like the heartbeat
const thumps = () => Float32Array.from({ length: RATE * 4 }, (_, i) => {
  const t = (i % RATE) / RATE;
  return 0.708 * Math.min(t / 0.004, 1) * Math.exp(-t / 0.07) * Math.sin(2 * Math.PI * 40 * t);
});
const rms = (data: Float32Array) => Math.sqrt(data.reduce((sum, value) => sum + value * value, 0) / data.length);

test("a +18 dB boost makes a beat much louder, not only the gaps", () => {
  const data = thumps();
  limitBoost([data], dbToGain(18), RATE);
  const gained = 20 * Math.log10((rms(data) * dbToGain(18)) / rms(thumps()));
  assert.ok(gained > 6, `gained ${gained.toFixed(1)} dB`);
  assert.ok(peak(data) * dbToGain(18) <= CEILING + 1e-6);
});

test("a steady 30 Hz tone keeps its shape: the gain does not move within a cycle", () => {
  const data = sine(30, 0.708);
  limitBoost([data], 8, RATE);
  const settled = data.subarray(RATE / 2);
  const expected = sine(30, 0.708).subarray(RATE / 2);
  const gain = peak(settled) / peak(expected);
  assert.ok(settled.every((value, i) => Math.abs(value - expected[i] * gain) < 0.002 * gain));
});

test("the ceiling and release can be changed, and stored values stay in range", () => {
  const data = sine(200, 0.9);
  limitBoost([data], 2, RATE, { ceilingDb: -6, releaseMs: 50 });
  assert.ok(peak(data) * 2 <= dbToGain(-6) + 1e-6);
  assert.deepEqual(normalizeBoostLimit(null), DEFAULT_BOOST_LIMIT);
  assert.deepEqual(normalizeBoostLimit({ ceilingDb: 3, releaseMs: "x" }), { ceilingDb: -1, releaseMs: DEFAULT_BOOST_LIMIT.releaseMs });
  assert.equal(formatBoostLimit({ ceilingDb: -2.5, releaseMs: 45 }), "export const BOOST_CEILING_DB = -2.5;\nexport const BOOST_RELEASE_MS = 45;");
});
