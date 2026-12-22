import assert from "node:assert/strict";
import test from "node:test";
import { GAIN_DB_RANGE, NATURE_GAIN_DB, dbToGain, formatGainTable, normalizeGains } from "../src/audio/natureGains";
import { NATURE_SOURCES } from "../src/domain/sound";

test("every nature source has a gain", () => {
  assert.deepEqual(Object.keys(NATURE_GAIN_DB), [...NATURE_SOURCES]);
});

test("dB converts to a linear gain", () => {
  assert.equal(dbToGain(0), 1);
  assert.ok(Math.abs(dbToGain(6) - 1.995) < 0.001);
  assert.ok(Math.abs(dbToGain(-20) - 0.1) < 1e-9);
});

test("stored gains are clamped and missing ones fall back to the code table", () => {
  const gains = normalizeGains({ rain: 99, stream: -99, cafe: "loud", heartbeat: 12.5 });
  assert.equal(gains.rain, GAIN_DB_RANGE[1]);
  assert.equal(gains.stream, GAIN_DB_RANGE[0]);
  assert.equal(gains.cafe, NATURE_GAIN_DB.cafe);
  assert.equal(gains.heartbeat, 12.5);
  assert.deepEqual(normalizeGains(null), NATURE_GAIN_DB);
});

test("the copied table lists every source in order", () => {
  const text = formatGainTable(normalizeGains({ heartbeat: 14 }));
  assert.ok(text.startsWith("export const NATURE_GAIN_DB: NatureGains = {\n  rain: "));
  assert.ok(text.includes("  heartbeat: 14,\n};"));
});
