import assert from "node:assert/strict";
import test from "node:test";
import { HIGH_PASS_HZ_RANGE, LOW_PASS_HZ_RANGE, RECORDING_HIGH_PASS_HZ, RECORDING_LOW_PASS_HZ, formatCutoffs, highPass, lowPass, normalizeCutoffSetting } from "../src/audio/bandLimit";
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
  const heartbeats = RECORDINGS.heartbeat.map((recording) => recording.id);
  assert.deepEqual(Object.keys(RECORDING_HIGH_PASS_HZ), heartbeats);
  assert.deepEqual(Object.keys(RECORDING_LOW_PASS_HZ), heartbeats);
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

test("the low-pass keeps the thump and takes 24 dB per octave off above it", () => {
  const level = (frequency: number) => {
    const data = sine(frequency);
    lowPass([data], 150, RATE);
    return 20 * Math.log10(data.subarray(RATE / 2).reduce((max, value) => Math.max(max, Math.abs(value)), 0));
  };
  assert.ok(Math.abs(level(150) + 3) < 0.2);
  assert.ok(Math.abs(level(60)) < 0.1);
  assert.ok(level(300) < -23);
});

test("the band keeps a beat's onset tight: nothing before it, gone soon after", () => {
  const data = new Float32Array(RATE);
  data[1000] = 1;
  highPass([data], HZ, RATE);
  lowPass([data], 150, RATE);
  assert.ok(data.subarray(0, 1000).every((value) => value === 0));
  // the largest sample comes within 8 ms
  const at = data.reduce((best, value, i) => (Math.abs(value) > Math.abs(data[best]) ? i : best), 0);
  assert.ok(at - 1000 < RATE * 0.008);
  assert.ok(data.subarray(1000 + RATE / 5).every((value) => Math.abs(value) < 1e-4));
});

test("channels are filtered alike", () => {
  const left = sine(50);
  const right = sine(50);
  highPass([left, right], HZ, RATE);
  lowPass([left, right], 150, RATE);
  assert.deepEqual(left, right);
});

test("the screen's settings stay in range and are copied as tables", () => {
  const fallback = { enabled: true, hz: 150 };
  assert.deepEqual(normalizeCutoffSetting(null, LOW_PASS_HZ_RANGE, fallback), fallback);
  assert.deepEqual(normalizeCutoffSetting({ enabled: false, hz: 5000 }, LOW_PASS_HZ_RANGE, fallback), { enabled: false, hz: LOW_PASS_HZ_RANGE[1] });
  assert.deepEqual(normalizeCutoffSetting({ hz: 1 }, HIGH_PASS_HZ_RANGE, fallback), { enabled: true, hz: HIGH_PASS_HZ_RANGE[0] });
  assert.equal(formatCutoffs("RECORDING_LOW_PASS_HZ", { "fs-266531": 120 }), 'export const RECORDING_LOW_PASS_HZ: RecordingCutoffs = {\n  "fs-266531": 120,\n};');
  assert.equal(formatCutoffs("RECORDING_HIGH_PASS_HZ", {}), "export const RECORDING_HIGH_PASS_HZ: RecordingCutoffs = {};");
});
