import assert from "node:assert/strict";
import test from "node:test";
import { GAIN_DB_RANGE, RECORDING_GAIN_DB, dbToGain, editsOf, formatGainTable, gainDbOf, migrateFullTable, migrateSourceGains, normalizeGains } from "../src/audio/natureGains";
import { RECORDINGS } from "../src/domain/recordings";
import { NATURE_SOURCES } from "../src/domain/sound";

const IDS = NATURE_SOURCES.flatMap((source) => RECORDINGS[source].map((item) => item.id));
const [rainA, rainB] = RECORDINGS.rain.map((item) => item.id);
const heartbeat = RECORDINGS.heartbeat[0].id;

test("every recording has a gain and unknown ids play at 0 dB", () => {
  assert.deepEqual(Object.keys(RECORDING_GAIN_DB), IDS);
  assert.equal(gainDbOf(RECORDING_GAIN_DB, "fs-unknown"), 0);
});

test("dB converts to a linear gain", () => {
  assert.equal(dbToGain(0), 1);
  assert.ok(Math.abs(dbToGain(6) - 1.995) < 0.001);
  assert.ok(Math.abs(dbToGain(-20) - 0.1) < 1e-9);
});

test("each recording keeps its own clamped gain", () => {
  const gains = normalizeGains({ [rainA]: 99, [rainB]: -99, [heartbeat]: "loud", "fs-unknown": 5 });
  assert.equal(gains[rainA], GAIN_DB_RANGE[1]);
  assert.equal(gains[rainB], GAIN_DB_RANGE[0]);
  assert.equal(gains[heartbeat], RECORDING_GAIN_DB[heartbeat]);
  assert.equal("fs-unknown" in gains, false);
  assert.deepEqual(normalizeGains(null), RECORDING_GAIN_DB);
});

test("per-source values go to every recording of the source", () => {
  const gains = migrateSourceGains({ rain: 6, heartbeat: 14, stream: 0 });
  assert.equal(gains[rainA], 6);
  assert.equal(gains[rainB], 6);
  assert.equal(gains[heartbeat], 14);
  assert.equal(gains[RECORDINGS.stream[0].id], RECORDING_GAIN_DB[RECORDINGS.stream[0].id]);
});

test("the shipped table has the owner's values", () => {
  assert.equal(RECORDING_GAIN_DB[heartbeat], 30);
  assert.equal(RECORDING_GAIN_DB[RECORDINGS.airplane[0].id], 4);
  assert.equal(RECORDING_GAIN_DB[rainA], 0);
});

test("the slider reaches the shipped heartbeat trim and a browser that stored it keeps it", () => {
  assert.ok(RECORDING_GAIN_DB[heartbeat] <= GAIN_DB_RANGE[1]);
  assert.equal(normalizeGains({ [heartbeat]: 30 })[heartbeat], 30);
  // a value set by hand before the table changed stays
  assert.equal(normalizeGains({ [heartbeat]: 24 })[heartbeat], 24);
});

test("stored browser values default to the shipped table and keep later edits", () => {
  const untouched = Object.fromEntries(IDS.map((id) => [id, 0]));
  assert.deepEqual(migrateFullTable(untouched), RECORDING_GAIN_DB);
  assert.equal(migrateFullTable({ ...untouched, [rainB]: 2 })[rainB], 2);
  assert.deepEqual(editsOf(RECORDING_GAIN_DB), {});
  const edited = { ...RECORDING_GAIN_DB, [heartbeat]: 0 };
  assert.deepEqual(editsOf(edited), { [heartbeat]: 0 });
  assert.deepEqual(normalizeGains(editsOf(edited)), edited);
});

test("the copied table lists every recording id", () => {
  const text = formatGainTable(normalizeGains({ [rainB]: 3.5 }));
  assert.ok(text.startsWith("export const RECORDING_GAIN_DB: RecordingGains = {\n  // rain\n"));
  assert.ok(text.includes(`  "${rainB}": 3.5,`));
  assert.ok(IDS.every((id) => text.includes(`"${id}": `)));
});
