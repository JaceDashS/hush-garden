import assert from "node:assert/strict";
import test from "node:test";
import { BOOST_CEILING, limitBoost } from "../src/audio/boostLimiter";
import { LIMIT_KNEE } from "../src/audio/limiter";

const RATE = 44100;
const sine = (frequency: number, amplitude: number, seconds = 1) => Float32Array.from({ length: Math.round(RATE * seconds) }, (_, i) => amplitude * Math.sin((2 * Math.PI * frequency * i) / RATE));
const peak = (data: Float32Array) => data.reduce((max, value) => Math.max(max, Math.abs(value)), 0);

test("a boosted recording never passes the ceiling, which is under the master knee", () => {
  assert.ok(BOOST_CEILING < LIMIT_KNEE);
  const boost = 8;
  const left = sine(50, 0.05);
  const right = sine(50, 0.05);
  // a sudden thump in one channel
  for (let i = 20000; i < 24000; i++) left[i] *= 14;
  limitBoost([left, right], boost, RATE);
  assert.ok(peak(left) * boost <= BOOST_CEILING + 1e-6);
  assert.ok(peak(right) * boost <= BOOST_CEILING + 1e-6);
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
