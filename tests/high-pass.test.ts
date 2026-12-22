import assert from "node:assert/strict";
import test from "node:test";
import { HIGH_PASS_HZ_RANGE, RECORDING_HIGH_PASS_HZ, formatHighPass, highPass, normalizeHighPassSetting } from "../src/audio/highPass";
import { RECORDINGS } from "../src/domain/recordings";

const RATE = 44100;
const HZ = 35;
const sine = (frequency: number) => Float32Array.from({ length: RATE }, (_, i) => Math.sin((2 * Math.PI * frequency * i) / RATE));
/** Level in dB of a filtered sine, after the start has settled. */
const levelAfter = (frequency: number) => {
  const data = sine(frequency);
  highPass([data], HZ, RATE);
  return 20 * Math.log10(data.subarray(RATE / 2).reduce((max, value) => Math.max(max, Math.abs(value)), 0));
};

test("only the heartbeat is filtered", () => {
  assert.deepEqual(Object.keys(RECORDING_HIGH_PASS_HZ), RECORDINGS.heartbeat.map((recording) => recording.id));
});

test("a 4th order Butterworth: -3 dB at the cutoff, 24 dB per octave below, flat above", () => {
  assert.ok(Math.abs(levelAfter(HZ) + 3) < 0.2);
  assert.ok(levelAfter(HZ / 2) < -23);
  assert.ok(Math.abs(levelAfter(HZ * 4)) < 0.1);
});

test("nothing rings ahead of a thump, and what follows dies away quickly", () => {
  const data = new Float32Array(RATE);
  data[1000] = 1;
  highPass([data], HZ, RATE);
  assert.ok(data.subarray(0, 1000).every((value) => value === 0));
  assert.ok(data.subarray(1000 + RATE / 5).every((value) => Math.abs(value) < 1e-4));
});

test("channels are filtered alike", () => {
  const left = sine(50);
  const right = sine(50);
  highPass([left, right], HZ, RATE);
  assert.deepEqual(left, right);
});

test("the screen's setting stays in range and is copied as the table", () => {
  const fallback = { enabled: true, hz: HZ };
  assert.deepEqual(normalizeHighPassSetting(null, fallback), fallback);
  assert.deepEqual(normalizeHighPassSetting({ enabled: false, hz: 500 }, fallback), { enabled: false, hz: HIGH_PASS_HZ_RANGE[1] });
  assert.equal(formatHighPass({ "fs-266531": 30 }), 'export const RECORDING_HIGH_PASS_HZ: RecordingHighPass = {\n  "fs-266531": 30,\n};');
  assert.equal(formatHighPass({}), "export const RECORDING_HIGH_PASS_HZ: RecordingHighPass = {};");
});
