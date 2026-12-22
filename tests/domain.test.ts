import assert from "node:assert/strict";
import { test } from "node:test";
import { CARRY, actionAt, actionDuration, actionFrames, actionKindOf, liftTravel } from "../src/domain/actions.ts";
import { SHEET, SHEET_ROWS, fallbackKind, normalizeCharacterList, readPngSize, sheetFrame, sheetUrl } from "../src/domain/imageCharacters.ts";
import { characterPrompt } from "../src/domain/characterPrompt.ts";
import { CHARACTER_KINDS, STANDING, WALK_FRAMES, nextWalkFrame, normalizeCharacter, poseFor, scrollToShow, stepCharacter } from "../src/domain/characters.ts";
import { KEYBOARD_SHORTCUT_GROUPS } from "../src/domain/shortcuts.ts";
import { LANGUAGES, TEXTS, languageForLocale, normalizeLanguage, translate, type TextKey } from "../src/domain/text.ts";
import { checkName, isReservedName } from "../src/domain/names.ts";
import { CHAT_RANGE, CHAT_ROW_HEIGHT, DEFAULT_CHAT_ROWS, MAX_CHAT_ROWS, MIN_CHAT_ROWS, appendChatEntry, cleanMessage, cueFor, formatChatTime, shouldNotifyNearbyChat, snapChatRows } from "../src/domain/chat.ts";
import { BAND_COUNT, BAND_TYPES, EQ_LIMITS, MAX_BANDS, MIN_BANDS, NEUTRAL_Q, addBand, dbToY, equalizerResponse, flatEqualizer, graphFrequencies, handleOf, hzToX, moveBand, normalizeEqualizer, removeBand, setBandType, updateBand, xToHz, yToDb, type Equalizer } from "../src/domain/equalizer.ts";
import { NOISE_CHUNK_SECONDS, NOISE_CROSSFADE_SECONDS, createNoiseState, fillNoiseChunk } from "../src/audio/noise.ts";
import { BUILT_IN_PRESETS, addSpeaker, applyPreset, defaultSpeakerName, deletePreset, initialGarden, moveSpeaker, normalizeMyGarden, removeSpeaker, resetGarden, savePreset, updateSpeaker } from "../src/domain/garden.ts";
import { DEFAULT_TEMPO, RECORDINGS, TEMPO, defaultRecording } from "../src/domain/recordings.ts";
import { MAX_OSCILLATORS, MAX_PAN, MAX_SPEAKERS, NATURE_SOURCES, beatPeriodMs, natureIntensity, seaWave, REACH, WAVES, audibleCount, baseLevel, defaultSound, gainAt, isMono, isSynth, lookOf, loudnessAt, loudnessOf, mixFor, normalizeSound, reachOf, waveShape, withMono, withSource, type Speaker, type SpeakerSound, type SynthSound } from "../src/domain/sound.ts";
import { FLICK_MS, GARDEN_SIZE, MAX_ZOOM, MIN_ZOOM, SCREEN_PX_PER_TILE, TACKLE_START_MAX, flickDirection, joystickToInput, keysToInput, nextZoom, step, stickStage, toGarden, toScreen, trackStick, updateMovementKey, zoomDeltaFromKey, type StickTrack } from "../src/domain/world.ts";
import { TACKLE_EFFECT_MS, TACKLE_MS, slidePose, tackleDust, tackleTarget } from "../src/domain/tackle.ts";
import { carriedState, heldSoundOf, speakerIdsBeingPutDown } from "../src/domain/carried.ts";
import { PARACHUTE_HEIGHT, PARACHUTE_LAND_MS, PARACHUTE_MS, parachuteAt } from "../src/domain/spawn.ts";
import { CAMPFIRE_MAX_LIGHT, SUNRISE, SUNSET, campfireLightStrength, coverArea, daylightAt, DEFAULT_SKY_ARC, skyArcPoint, skyBodyAt, daylightNow, lightPool, minutesOfDay, roomMinutesOfDay } from "../src/domain/daylight.ts";
import {
  EMPTY_LOCAL_SEAT,
  MAX_CHAIRS,
  MAX_DECORATIONS,
  applyLocalSeatAck,
  applyLocalSeatDenied,
  applyLocalStandAck,
  cancelOrStandRoomSeat,
  changeStructureKind,
  chairFacing,
  isLanternLit,
  moveStructure,
  normalizeChairs,
  normalizeDecorations,
  normalizeLanternBrightness,
  normalizeSeats,
  randomStructureKind,
  readCarriedStructure,
  setLanternBrightness,
  renameStructure,
  requestRoomSit,
  seatApproachAt,
  sameStructure,
  setChairFlipped,
  setLanternLit,
  startSeatApproach,
} from "../src/domain/chairs.ts";
import { bubbleWindow } from "../src/domain/bubbles.ts";

test("random building chooses uniformly from allowed structure kinds with capacity", () => {
  const choose = (roll: number) => randomStructureKind(true, true, 0, 0, () => roll);
  assert.equal(choose(0), "chair");
  assert.equal(choose(1 / 3), "planter");
  assert.equal(choose(2 / 3), "lantern");
  assert.equal(randomStructureKind(false, true, 0, 0, () => 0), "planter");
  assert.equal(randomStructureKind(true, false, 0, 0, () => 0.99), "chair");
  assert.equal(randomStructureKind(true, true, MAX_CHAIRS, 0, () => 0.99), "lantern");
  assert.equal(randomStructureKind(true, true, 0, MAX_DECORATIONS, () => 0.99), "chair");
  assert.equal(randomStructureKind(true, true, MAX_CHAIRS, MAX_DECORATIONS), undefined);
  assert.equal(randomStructureKind(false, false, 0, 0), undefined);
});

test("changing a private held structure moves it between collections and resets kind specific properties", () => {
  const base = { id: "held", name: "Porch", x: 4, y: 5 };
  const chair = { ...base, flipped: true as const };
  const chairRef = { kind: "chair", id: base.id } as const;
  const decorationRef = { kind: "decoration", id: base.id } as const;
  const lantern = { ...base, kind: "lantern" } as const;

  assert.deepEqual(changeStructureKind([chair], [], chairRef, "lantern"), {
    chairs: [], decorations: [lantern], held: decorationRef,
  });
  assert.deepEqual(changeStructureKind([], [{ ...lantern, lit: false }], decorationRef, "chair"), {
    chairs: [base], decorations: [], held: chairRef,
  });
  assert.deepEqual(changeStructureKind([], [lantern], decorationRef, "planter"), {
    chairs: [], decorations: [{ ...base, kind: "planter" }], held: decorationRef,
  });
  const fullChairs = Array.from({ length: MAX_CHAIRS }, (_, i) => ({ ...base, id: `chair-${i}` }));
  const fullDecorations = Array.from({ length: MAX_DECORATIONS }, (_, i) => ({ ...lantern, id: `decoration-${i}` }));
  assert.equal(changeStructureKind(fullChairs, [lantern], decorationRef, "chair"), null);
  assert.equal(changeStructureKind([chair], fullDecorations, chairRef, "planter"), null);
  assert.equal(changeStructureKind([], [lantern, ...fullDecorations.slice(1)], decorationRef, "planter"), null);
  assert.equal(changeStructureKind([], [], chairRef, "lantern"), null);
});

/** A brown noise at the given volume with no oscillators, so its loudest part is the noise. */
const noiseAt = (level: number): SynthSound => ({ ...defaultSound(), noise: { color: "brown", level }, oscillators: [] });
const speaker = (id: string, x: number, y: number, sound: SpeakerSound = defaultSound()): Speaker => ({ id, name: id, x, y, sound });

/** Normalises a value that must come out as a synthesiser sound. */
const synthOf = (value: unknown): SynthSound => {
  const sound = normalizeSound(value);
  assert.ok(isSynth(sound), "expected a synthesiser sound");
  return sound;
};

test("screen projection round-trips", () => {
  const point = toGarden(toScreen({ x: 3.5, y: 9.25 }));
  assert.ok(Math.abs(point.x - 3.5) < 1e-9 && Math.abs(point.y - 9.25) < 1e-9);
});

test("a tackle hits the closest player in front of its path", () => {
  const start = { x: 3, y: 3 };
  const end = { x: 4, y: 3 };
  const behind = { x: 2.9, y: 3 };
  const outside = { x: 3.1, y: 3.8 };
  const close = { x: 3.3, y: 3.2 };
  const far = { x: 4.3, y: 3 };
  assert.equal(tackleTarget(start, end, [far, behind, outside, close]), close);
  assert.equal(tackleTarget(start, end, [behind, outside]), undefined);
  assert.equal(tackleTarget(start, start, [close]), undefined);
});

test("a slide tackle leans back feet first and stands up when the slide ends", () => {
  const still = slidePose(0);
  assert.ok(still.tilt === 0 && still.drop === 0 && still.reach === 0);
  const mid = slidePose(TACKLE_MS / 2);
  assert.ok(mid.tilt < -45, "the body leans back, head behind the feet");
  assert.ok(mid.reach > 0 && mid.drop > 0);
  assert.equal(slidePose(TACKLE_MS).tilt, 0);
  assert.equal(slidePose(TACKLE_EFFECT_MS).tilt, 0);
});

test("a slide tackle trails dust behind the feet that settles before the effect ends", () => {
  assert.ok(tackleDust(0).length > 0);
  const sliding = tackleDust(TACKLE_MS * 0.9);
  assert.ok(sliding.some((puff) => puff.x < -20), "older puffs fall behind the runner");
  assert.ok(tackleDust(TACKLE_MS + 20).some((puff) => puff.x > 0), "a cloud rises in front of the feet when the slide stops");
  for (const puff of [...sliding, ...tackleDust(TACKLE_MS + 100)]) assert.ok(puff.opacity > 0 && puff.opacity <= 1 && puff.radius > 0);
  assert.deepEqual(tackleDust(TACKLE_EFFECT_MS), []);
  assert.deepEqual(tackleDust(TACKLE_MS * 0.5), tackleDust(TACKLE_MS * 0.5));
});

test("a spawning character drifts down under a parachute, lands and folds it", () => {
  const start = parachuteAt(0)!;
  assert.equal(start.height, PARACHUTE_HEIGHT);
  assert.equal(start.landed, false);
  const half = parachuteAt(PARACHUTE_LAND_MS / 2)!;
  const late = parachuteAt(PARACHUTE_LAND_MS * 0.9)!;
  assert.ok(half.height < PARACHUTE_HEIGHT && late.height < half.height && late.height > 0);
  assert.ok(PARACHUTE_HEIGHT - half.height > half.height - late.height, "it slows down near the ground");
  const landed = parachuteAt(PARACHUTE_LAND_MS)!;
  assert.ok(landed.landed && landed.height === 0 && landed.canopy === 1);
  const folding = parachuteAt((PARACHUTE_LAND_MS + PARACHUTE_MS) / 2)!;
  assert.ok(folding.canopy < 1 && folding.opacity < 1 && folding.opacity > 0);
  assert.equal(parachuteAt(PARACHUTE_MS), null);
  assert.deepEqual(parachuteAt(400), parachuteAt(400));
});

test("movement releases the same physical key after Shift changes the reported letter", () => {
  const pressed = new Map<string, string>();
  updateMovementKey(pressed, { code: "ShiftLeft", key: "Shift", repeat: false }, true);
  updateMovementKey(pressed, { code: "ShiftRight", key: "Shift", repeat: false }, true);
  updateMovementKey(pressed, { code: "KeyD", key: "D", repeat: false }, true);
  assert.deepEqual(keysToInput(new Set(pressed.values())), { x: 1, y: 0 });
  updateMovementKey(pressed, { code: "ShiftLeft", key: "Shift", repeat: false }, false);
  assert.ok(new Set(pressed.values()).has("Shift"));
  updateMovementKey(pressed, { code: "ShiftRight", key: "Shift", repeat: false }, false);
  updateMovementKey(pressed, { code: "KeyD", key: "d", repeat: false }, false);
  assert.equal(pressed.size, 0);
});

test("a held-key repeat cannot restart movement after focus resets the keys", () => {
  const pressed = new Map<string, string>();
  const left = { code: "ArrowLeft", key: "ArrowLeft", repeat: false };
  updateMovementKey(pressed, left, true);
  pressed.clear();
  updateMovementKey(pressed, { ...left, repeat: true }, true);
  assert.equal(pressed.size, 0);
  updateMovementKey(pressed, left, false);
  updateMovementKey(pressed, left, true);
  assert.deepEqual(keysToInput(new Set(pressed.values())), { x: -1, y: 0 });
});

test("moves up the screen when up is pressed", () => {
  const start = { x: 10, y: 10 };
  const next = step(start, keysToInput(new Set(["ArrowUp"])), 0.1);
  assert.ok(toScreen(next).y < toScreen(start).y);
  assert.ok(Math.abs(toScreen(next).x - toScreen(start).x) < 1e-9);
});

test("moves as many screen pixels up as sideways in the same time", () => {
  const start = { x: 10, y: 10 };
  const screen = toScreen(start);
  const up = toScreen(step(start, keysToInput(new Set(["ArrowUp"])), 0.1, 5));
  const right = toScreen(step(start, keysToInput(new Set(["ArrowRight"])), 0.1, 5));
  const diagonal = toScreen(step(start, keysToInput(new Set(["ArrowDown", "ArrowLeft"])), 0.1, 5));
  const moved = (point: { x: number; y: number }) => Math.hypot(point.x - screen.x, point.y - screen.y);
  assert.ok(Math.abs(moved(up) - moved(right)) < 1e-9);
  assert.ok(Math.abs(moved(diagonal) - moved(right)) < 1e-9);
  assert.ok(Math.abs(moved(right) - 5 * 0.1 * SCREEN_PX_PER_TILE) < 1e-9, "sideways speed is unchanged");
});

test("moves right on screen when D is pressed and stays inside the garden", () => {
  let position = { x: 10, y: 10 };
  for (let i = 0; i < 400; i++) position = step(position, keysToInput(new Set(["d"])), 0.1);
  assert.ok(position.x <= GARDEN_SIZE && position.y >= 0);
  assert.ok(toScreen(position).x > toScreen({ x: 10, y: 10 }).x);
});

test("stands still without input and inside the joystick dead zone", () => {
  const start = { x: 5, y: 5 };
  assert.deepEqual(step(start, keysToInput(new Set()), 0.1), start);
  assert.deepEqual(joystickToInput(2, 2, 50), { x: 0, y: 0 });
});

test("joystick input never exceeds full speed", () => {
  const input = joystickToInput(300, 0, 50);
  assert.ok(Math.abs(Math.hypot(input.x, input.y) - 1) < 1e-9);
});

test("a short pull walks and a long pull runs", () => {
  assert.equal(stickStage(5, 0, 100), "idle");
  assert.equal(stickStage(30, 0, 100), "walk");
  assert.equal(stickStage(0, -70, 100), "run");
  // Walking speed grows with the pull and is full at the edge of the walk zone.
  assert.ok(Math.abs(Math.hypot(...Object.values(joystickToInput(32.5, 0, 100))) - 0.5) < 1e-9);
  assert.ok(Math.abs(Math.hypot(...Object.values(joystickToInput(65, 0, 100))) - 1) < 1e-9);
});

const dragStick = (points: [number, number, number][]): StickTrack =>
  points.reduce<StickTrack>((track, [at, x, y]) => trackStick(track, x, y, at), []);

const runRingTackleStart = 0.65;

test("a recent outward push tackles only from the run ring or beyond", () => {
  const walk = dragStick([[0, 0, 0], [500, 40, 0], [520, 90, 0], [600, 95, 0]]);
  assert.equal(flickDirection(walk, 100, 600, runRingTackleStart), null);

  const heldNearRing = dragStick([[0, 0, 0], [100, 70, 0], [1000, 70, 0], [1050, 95, 0]]);
  assert.deepEqual(flickDirection(heldNearRing, 100, 1050, runRingTackleStart), { x: 1, y: 0 });

  const run = dragStick([[0, 0, 0], [100, 100, 0], [1000, 105, 0], [1040, 125, 0], [1140, 125, 0]]);
  assert.deepEqual(flickDirection(run, 100, 1140, runRingTackleStart), { x: 1, y: 0 });

  const pushOnRelease = dragStick([[0, 0, 0], [100, 85, 0], [1060, 85, 0], [1100, 105, 0]]);
  assert.deepEqual(flickDirection(pushOnRelease, 100, 1100, runRingTackleStart), { x: 1, y: 0 });
});

test("a quick push from the center to the edge does not tackle", () => {
  const push = dragStick([[0, 0, 0], [30, 100, 0]]);
  const release = trackStick(push, 100, 0, 40);
  assert.equal(flickDirection(push, 100, 30), null);
  assert.equal(flickDirection(release, 100, 40), null);
});

test("tackle requires the outward push to start at or beyond the run ring", () => {
  const pushFrom = (start: number) =>
    flickDirection(dragStick([[0, start, 0], [30, 95, 0]]), 100, 30, runRingTackleStart);
  assert.equal(pushFrom(60), null);
  assert.equal(pushFrom(64), null);
  assert.deepEqual(pushFrom(65), { x: 1, y: 0 });
});

test("the default tackle starts at one hundred twenty percent of the radius", () => {
  const below = dragStick([[0, 115, 0], [50, 140, 0]]);
  const boundary = dragStick([[0, 120, 0], [50, 140, 0]]);
  assert.equal(flickDirection(below, 100, 50), null);
  assert.deepEqual(flickDirection(boundary, 100, 50), { x: 1, y: 0 });
});

test("the configured tackle start distance controls which outward pushes qualify", () => {
  const push = (start: number, end: number, ms: number, startShare?: number) =>
    flickDirection(dragStick([[0, start, 0], [ms, end, 0]]), 100, ms, startShare);

  assert.equal(push(0, 100, 30), null);
  assert.deepEqual(push(0, 100, 30, 0), { x: 1, y: 0 });
  assert.deepEqual(push(70, 95, 50, runRingTackleStart), { x: 1, y: 0 });
  assert.equal(push(70, 95, 30, 0.75), null);
  assert.equal(push(74, 95, 30, 0.75), null);
  assert.deepEqual(push(75, 95, 50, 0.75), { x: 1, y: 0 });
  assert.equal(push(195, 230, 50, TACKLE_START_MAX), null);
  assert.equal(push(200, 210, 20, TACKLE_START_MAX), null);
  assert.deepEqual(push(200, 220, 50, TACKLE_START_MAX), { x: 1, y: 0 });
  assert.deepEqual(push(200, 230, 50, TACKLE_START_MAX), { x: 1, y: 0 });
});

test("steering a held run without increasing the pull never tackles", () => {
  const run = dragStick([[0, 0, 0], [100, 100, 0], [1000, 80, -60], [1120, 0, -100]]);
  assert.equal(flickDirection(run, 100, 1120, runRingTackleStart), null);

  const smallTurn = dragStick([[0, 0, 0], [100, 100, 0], [1000, 96, -28]]);
  assert.equal(flickDirection(smallTurn, 100, 1000, runRingTackleStart), null);
});

test("tackle requires outer reach, radial gain and radial speed on the same push", () => {
  const push = (start: number, end: number, ms: number) =>
    flickDirection(dragStick([[0, start, 0], [ms, end, 0]]), 100, ms, runRingTackleStart);
  assert.deepEqual(push(75, 95, 50), { x: 1, y: 0 });
  assert.equal(push(74, 94, 30), null);
  assert.equal(push(76, 95, 30), null);
  assert.equal(push(75, 95, 51), null);
  assert.equal(push(75, 100, 1000), null);
  const slow = dragStick([[0, 65, 0], [100, 75, 0], [200, 85, 0], [300, 95, 0]]);
  assert.equal(flickDirection(slow, 100, 300, runRingTackleStart), null);
});

test("only a push within the rolling flick window counts", () => {
  const push = dragStick([[0, 0, 0], [950, 80, 0], [1000, 105, 0]]);
  const boundary = trackStick(push, 105, 0, 1000 + FLICK_MS);
  const later = trackStick(push, 105, 0, 1001 + FLICK_MS);
  assert.deepEqual(flickDirection(boundary, 100, 1000 + FLICK_MS, runRingTackleStart), { x: 1, y: 0 });
  assert.equal(flickDirection(later, 100, 1001 + FLICK_MS, runRingTackleStart), null);
});

test("holding, returning toward the center, and releasing while walking do not tackle", () => {
  const held = dragStick([[0, 0, 0], [100, 95, 0], [1100, 98, 0]]);
  const inward = dragStick([[100, 100, 0], [950, 90, 0], [1050, 85, 0], [1150, 75, 0]]);
  const inwardTurn = dragStick([[100, 100, 0], [1000, 60, -60], [1100, 50, -50]]);
  const backedOffAfterPush = dragStick([[100, 75, 0], [1000, 115, 0], [1100, 100, 0]]);
  const walking = dragStick([[0, 0, 0], [100, 25, 0], [180, 60, 0]]);
  const backToCenter = dragStick([[100, 90, 0], [950, 60, 0], [1050, 40, 0], [1150, 4, 0]]);
  for (const track of [held, inward, inwardTurn, backedOffAfterPush, walking, backToCenter]) {
    assert.equal(flickDirection(track, 100, track.at(-1)!.at, runRingTackleStart), null);
  }
});

test("a speaker is loudest next to it and silent at its radius", () => {
  assert.equal(gainAt(0, 8), 1);
  assert.ok(gainAt(2, 8) > gainAt(6, 8));
  assert.equal(gainAt(8, 8), 0);
  assert.equal(gainAt(20, 8), 0);
});

test("two speakers in range are both heard", () => {
  const levels = mixFor({ x: 10, y: 10 }, [speaker("a", 8, 10), speaker("b", 12, 10), speaker("far", 0, 0)]);
  assert.ok(levels[0].gain > 0 && levels[1].gain > 0);
  assert.equal(levels[2].gain, 0);
});

test("overlapping speakers never exceed one full speaker", () => {
  const speakers = [speaker("a", 10, 10, noiseAt(1)), speaker("b", 10, 10, noiseAt(1)), speaker("c", 10, 10, noiseAt(1))];
  const levels = mixFor({ x: 10, y: 10 }, speakers);
  // The gain is the distance gain; each speaker's parts carry their own volume on top of it.
  const heard = levels.map((level, index) => level.gain * loudnessOf(speakers[index].sound));
  assert.ok(Math.sqrt(heard.reduce((sum, value) => sum + value ** 2, 0)) <= 1 + 1e-9);
  // A single quiet speaker is not turned up: its gain is just the distance gain.
  assert.equal(mixFor({ x: 10, y: 10 }, [speaker("q", 10, 10, noiseAt(0.3))])[0].gain, 1);
});

test("a speaker to the right on screen pans right", () => {
  const [level] = mixFor({ x: 10, y: 10 }, [speaker("a", 13, 7)]);
  assert.ok(level.pan > 0);
});

test("a speaker far to the side still reaches the far ear", () => {
  // At the edge of its reach the balance stops at MAX_PAN; equal-power panning then leaves the far ear about 8 dB down.
  const [level] = mixFor({ x: 10, y: 10 }, [speaker("a", 17, 3)]);
  assert.equal(level.pan, MAX_PAN);
  const x = ((MAX_PAN + 1) / 2) * (Math.PI / 2);
  const farDb = 20 * Math.log10(Math.cos(x) / Math.sin(x));
  assert.ok(farDb > -9 && farDb < -7, String(farDb));
});

test("a mono speaker keeps distance gain, disables panning, and preserves its mode across sources", () => {
  const mono = withMono(defaultSound(), true);
  assert.equal(isMono(mono), true);
  assert.deepEqual(normalizeSound(mono), mono);
  assert.equal("mono" in normalizeSound({ ...defaultSound(), mono: false }), false);
  assert.equal("mono" in withMono(mono, false), false);
  const rain = withSource(mono, "rain");
  assert.equal(isMono(rain), true);
  assert.equal(isMono(withSource(rain, "synth")), true);
  const [stereoLevel] = mixFor({ x: 10, y: 10 }, [speaker("s", 13, 7)]);
  const [monoLevel] = mixFor({ x: 10, y: 10 }, [speaker("m", 13, 7, mono)]);
  assert.ok(stereoLevel.pan > 0);
  assert.equal(monoLevel.pan, 0);
  assert.equal(monoLevel.gain, stereoLevel.gain);
});

test("a nature source has oscillators and an equalizer but no noise and no default oscillator", () => {
  const flat = flatEqualizer();
  assert.deepEqual(normalizeSound({ source: "waterfall", level: 0.4, noise: { color: "pink", level: 1 }, oscillators: [] }), { source: "waterfall", recording: defaultRecording("waterfall"), level: 0.4, oscillators: [], eq: flat });
  assert.deepEqual(normalizeSound({ source: "rain", level: 7 }), { source: "rain", recording: defaultRecording("rain"), level: 1, oscillators: [], eq: flat });
  assert.deepEqual(normalizeSound({ source: "train" }), { source: "train", recording: defaultRecording("train"), level: defaultSound().noise.level, oscillators: [], eq: flat });
  const tuned = normalizeSound({ source: "cafe", level: 0.5, oscillators: [{ wave: "triangle", frequency: 99999, level: 0.4 }, {}, {}], eq: { bands: [{ type: "lowshelf", frequency: 120, gain: 6, q: 0.7 }] }, bass: { level: 1 } });
  assert.equal(tuned.source, "cafe");
  assert.equal(tuned.oscillators.length, MAX_OSCILLATORS);
  assert.deepEqual(tuned.oscillators[0], { wave: "triangle", frequency: 8000, level: 0.4 });
  assert.equal(tuned.eq.bands[0].gain, 6);
  assert.equal("noise" in tuned, false);
  assert.deepEqual(normalizeSound(tuned), tuned);
  // A sound saved before nature sources existed has no source; an unknown source is the synthesiser.
  assert.equal(normalizeSound({ noise: { color: "pink", level: 0.5 } }).source, "synth");
  assert.equal(normalizeSound({ source: "dragon", level: 0.5 }).source, "synth");
  assert.equal(NATURE_SOURCES.length, 10);
  for (const source of NATURE_SOURCES) assert.equal(normalizeSound({ source, level: 0.3 }).source, source);
  assert.equal(lookOf(defaultSound()), "brown");
  assert.equal(lookOf({ source: "campfire", recording: defaultRecording("campfire"), level: 1, oscillators: [], eq: flat }), "campfire");
});

test("a nature source plays one of its recordings, and the heartbeat has a tempo", () => {
  // Every source but the heartbeat has recordings to choose from; ids are unique.
  const ids = Object.values(RECORDINGS).flat().map((item) => item.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(ids.length, 25);
  assert.equal(RECORDINGS.heartbeat.length, 1);
  const second = RECORDINGS.stream[1].id;
  const stream = normalizeSound({ source: "stream", recording: second, level: 0.5 });
  assert.ok(!isSynth(stream) && stream.recording === second && !("tempo" in stream));
  // A recording of another source, or an unknown one, falls back to the first recording.
  assert.equal((normalizeSound({ source: "stream", recording: RECORDINGS.rain[0].id }) as { recording: string }).recording, defaultRecording("stream"));
  // The heartbeat keeps a whole tempo inside its range; the default is 60.
  assert.equal((normalizeSound({ source: "heartbeat" }) as { tempo: number }).tempo, DEFAULT_TEMPO);
  assert.equal((normalizeSound({ source: "heartbeat", tempo: 300 }) as { tempo: number }).tempo, TEMPO[1]);
  assert.equal((normalizeSound({ source: "heartbeat", tempo: 71.6 }) as { tempo: number }).tempo, 72);
  // Thunder became a rain recording; wind chime is gone and falls back to the synthesiser.
  assert.deepEqual(normalizeSound({ source: "thunder", level: 0.6 }), { source: "rain", recording: "fs-737691", level: 0.6, oscillators: [], eq: flatEqualizer() });
  assert.equal(normalizeSound({ source: "windchime", level: 0.6 }).source, "synth");
  // Choosing a source starts at its first recording; the heartbeat gets the default tempo.
  assert.equal((withSource(stream, "heartbeat") as { tempo: number }).tempo, DEFAULT_TEMPO);
  assert.equal((withSource(stream, "rain") as { recording: string }).recording, defaultRecording("rain"));
});

test("choosing a source keeps the Sound tab volume and the equalizer; a nature source starts without oscillators", () => {
  const eq = { bands: [{ type: "lowshelf", frequency: 200, gain: 3, q: NEUTRAL_Q }, ...flatEqualizer().bands.slice(1)] } as SynthSound["eq"];
  const tuned: SynthSound = { ...defaultSound(), noise: { color: "white", level: 0.35 }, eq };
  // The default synthesiser carries a 55 Hz sine; the waterfall starts without it but keeps the volume and the equalizer.
  const fall = withSource(tuned, "waterfall");
  assert.deepEqual(fall, { source: "waterfall", recording: defaultRecording("waterfall"), level: 0.35, oscillators: [], eq });
  const withTone = { ...fall, oscillators: [{ wave: "sine" as const, frequency: 80, level: 0.5 }] };
  // Between nature sources the added oscillator and the equalizer stay.
  const rain = withSource(withTone, "rain");
  assert.deepEqual(rain, { ...withTone, source: "rain", recording: defaultRecording("rain") });
  // Back to the synthesiser: volume, oscillators and equalizer stay, the noise colour is the default one.
  assert.deepEqual(withSource(rain, "synth"), { source: "synth", noise: { color: "brown", level: 0.35 }, oscillators: withTone.oscillators, eq });
  assert.equal(withSource(tuned, "synth"), tuned);
});

test("sound values are clamped and broken input falls back to defaults", () => {
  const sound = synthOf({ radius: -1, noise: { color: "purple", level: 2 }, oscillators: [1, 2, 3, 4, 5], eq: { bands: [{ type: "lowcut", frequency: 99999, q: 99 }, { type: "nope" }] } });
  assert.equal(sound.noise.level, 1);
  assert.equal("volume" in sound, false);
  assert.equal("radius" in sound, false);
  assert.equal(sound.noise.color, "brown");
  assert.equal(sound.oscillators.length, MAX_OSCILLATORS);
  assert.deepEqual(sound.eq.bands[0], { type: "lowcut", frequency: 20000, gain: 0, q: EQ_LIMITS.q[1] });
  assert.equal(sound.eq.bands[1].type, "bell");
  assert.equal(sound.eq.bands.length, BAND_COUNT);
  assert.deepEqual(synthOf(null), defaultSound());
});

test("speakers can be added, moved, edited and removed", () => {
  let speakers = addSpeaker([], { x: 3, y: 4 }, "s1");
  assert.equal(speakers[0].name, "");
  assert.equal(loudnessOf(speakers[0].sound), 0);
  speakers = moveSpeaker(speakers, "s1", { x: 99, y: -5 });
  assert.ok(speakers[0].x <= GARDEN_SIZE && speakers[0].y >= 0);
  speakers = updateSpeaker(speakers, "s1", { name: "  Rain  ", sound: noiseAt(0.2) });
  assert.equal(speakers[0].name, "Rain");
  speakers = updateSpeaker(speakers, "s1", { name: "" });
  assert.equal(speakers[0].name, "");
  assert.equal(defaultSpeakerName(speakers[0].sound, (key) => key), "speaker.default");
  assert.equal(defaultSpeakerName(withSource(speakers[0].sound, "rain"), (key) => key), "source.rain");
  assert.equal(baseLevel(speakers[0].sound), 0.2);
  assert.deepEqual(removeSpeaker(speakers, "s1"), []);
});

test("a full garden refuses another speaker", () => {
  let speakers: Speaker[] = [];
  for (let i = 0; i < MAX_SPEAKERS + 3; i++) speakers = addSpeaker(speakers, { x: 5, y: 5 }, "s" + i);
  assert.equal(speakers.length, MAX_SPEAKERS);
});

test("user presets are saved, applied, deleted and reset", () => {
  let garden = initialGarden();
  garden = { ...garden, speakers: addSpeaker(garden.speakers, { x: 2, y: 2 }, "mine") };
  garden = savePreset(garden, "Night", "p1");
  garden = savePreset(garden, "Night", "p2");
  assert.equal(garden.presets.length, 1);
  garden = applyPreset(garden, BUILT_IN_PRESETS[1].id);
  assert.equal(garden.speakers.length, BUILT_IN_PRESETS[1].speakers.length);
  garden = applyPreset(garden, "p2");
  assert.ok(garden.speakers.some((item) => item.id === "mine"));
  assert.equal(deletePreset(garden, "p2").presets.length, 0);
  assert.deepEqual(resetGarden(), initialGarden());
});

test("broken stored gardens fall back to the initial garden", () => {
  assert.deepEqual(normalizeMyGarden("nonsense"), initialGarden());
  const chairs = [{ id: "chair-1", x: 5, y: 6 }];
  const restored = normalizeMyGarden({ ...initialGarden(), chairs });
  assert.deepEqual(restored.chairs, chairs);
  assert.deepEqual(applyPreset(restored, BUILT_IN_PRESETS[1].id).chairs, chairs);
  assert.deepEqual(normalizeMyGarden({ speakers: [{ id: "", x: 1, y: 1 }, { id: "ok", x: 1, y: 1 }], presets: [{ name: "no id" }] }).speakers.map((s) => s.id), ["ok"]);
});

test("chat cue is deeper when closer and absent out of range", () => {
  const near = cueFor({ x: 10, y: 10 }, { x: 11, y: 10 })!;
  const far = cueFor({ x: 10, y: 10 }, { x: 10 + CHAT_RANGE - 1, y: 10 })!;
  assert.ok(near.depth > far.depth && near.depth <= 1);
  assert.equal(cueFor({ x: 0, y: 0 }, { x: CHAT_RANGE + 1, y: 0 }), null);
});

test("chat cue points to the side the talker is on", () => {
  assert.ok(cueFor({ x: 10, y: 10 }, { x: 13, y: 7 })!.pan > 0);
  assert.ok(cueFor({ x: 10, y: 10 }, { x: 7, y: 13 })!.pan < 0);
});

test("chat messages are trimmed, limited and never empty", () => {
  assert.equal(cleanMessage("  hi\n there  "), "hi there");
  assert.equal(cleanMessage("   "), null);
  assert.equal(cleanMessage(5), null);
  assert.equal(cleanMessage("x".repeat(500))!.length, 200);
});

test("there are ten characters, each with a name, and unknown ones fall back to the first", () => {
  assert.equal(CHARACTER_KINDS.length, 10);
  assert.equal(new Set(CHARACTER_KINDS).size, 10);
  assert.ok(LANGUAGES.every((language) => CHARACTER_KINDS.every((kind) => translate(language, ("character." + kind) as TextKey))));
  assert.equal(normalizeCharacter("panda"), "panda");
  assert.equal(normalizeCharacter("dragon"), "bunny");
  assert.equal(normalizeCharacter(undefined), "bunny");
});

test("a walking character cycles through different pictures and a standing one keeps still", () => {
  const poses = Array.from({ length: WALK_FRAMES }, (_, frame) => poseFor(true, frame));
  assert.equal(new Set(poses.map((pose) => JSON.stringify(pose))).size, WALK_FRAMES);
  // The feet take turns: the left foot lifts on the first step and the right foot on the second.
  assert.ok(poses[0].leftFoot.y < 0 && poses[0].rightFoot.y === 0);
  assert.ok(poses[2].rightFoot.y < 0 && poses[2].leftFoot.y === 0);
  assert.ok(poses[0].bob < 0 && poses[1].bob === 0);
  assert.deepEqual(poseFor(true, WALK_FRAMES), poses[0]);
  assert.deepEqual(poseFor(false, 2), STANDING);
  let frame = 0;
  for (let i = 0; i < WALK_FRAMES; i++) frame = nextWalkFrame(frame);
  assert.equal(frame, 0);
});

const near = (actual: number, expected: number, tolerance: number) => assert.ok(Math.abs(actual - expected) <= tolerance, actual + " is not within " + tolerance + " of " + expected);

test("a flat equalizer changes nothing", () => {
  for (const gain of equalizerResponse(flatEqualizer(), [20, 200, 1000, 8000, 20000])) near(gain, 0, 0.01);
});

test("each band shapes its own part of the curve", () => {
  const eq: Equalizer = { bands: [{ type: "lowshelf", frequency: 200, gain: 9, q: NEUTRAL_Q }, { type: "bell", frequency: 1000, gain: -12, q: 2 }, { type: "highshelf", frequency: 4000, gain: 6, q: NEUTRAL_Q }] };
  const [bass, shelfCorner, middle, treble] = equalizerResponse(eq, [40, 200, 1000, 12000]);
  near(bass, 9, 1);
  near(shelfCorner, 4.5, 1);
  near(middle, -12, 1);
  near(treble, 6, 1);
  const cut = equalizerResponse({ bands: [{ type: "lowcut", frequency: 500, gain: 0, q: NEUTRAL_Q }, { type: "bell", frequency: 1000, gain: 0, q: 1 }, { type: "highcut", frequency: 2000, gain: 0, q: NEUTRAL_Q }] }, [500, 1000, 2000, 8000]);
  near(cut[0], -3, 0.5);
  near(cut[2], -3, 0.5);
  assert.ok(cut[1] > -1 && cut[3] < -20);
});

test("every point can be any filter kind and Q shapes every kind", () => {
  for (const type of BAND_TYPES) {
    const narrow = updateBand(setBandType(flatEqualizer(), 0, type), 0, { frequency: 1000, gain: 6, q: 4 });
    const wide = updateBand(narrow, 0, { q: 0.5 });
    assert.equal(narrow.bands[0].type, type);
    const [a, b] = [equalizerResponse(narrow, [700])[0], equalizerResponse(wide, [700])[0]];
    assert.ok(Math.abs(a - b) > 0.5, type + ": Q changed nothing");
  }
});

test("graph positions convert both ways and stay on the graph", () => {
  near(xToHz(hzToX(440)), 440, 0.01);
  near(yToDb(dbToY(-6)), -6, 0.001);
  assert.equal(hzToX(1), 0);
  assert.equal(hzToX(99999), 1);
  const points = graphFrequencies(64);
  assert.equal(points.length, 64);
  near(points[0], 20, 0.001);
  near(points[63], 20000, 0.01);
});

test("dragging a band keeps every value in range", () => {
  let eq = flatEqualizer();
  eq = moveBand(eq, 1, 99999, 99);
  assert.deepEqual([eq.bands[1].frequency, eq.bands[1].gain], [20000, 12]);
  eq = moveBand(eq, 0, 1, -99);
  assert.deepEqual([eq.bands[0].frequency, eq.bands[0].gain], [20, -24]);
  eq = setBandType(eq, 2, "highcut");
  eq = moveBand(eq, 2, 3000, 9);
  assert.deepEqual(handleOf(eq, 2), { hz: 3000, db: 0 });
  assert.equal(eq.bands[2].q, NEUTRAL_Q);
});

test("older sound formats are still read", () => {
  const eq = normalizeEqualizer({ low: 3, mid: { frequency: 2500, gain: -4, q: 1 }, high: -3 }, { highpass: 80, lowpass: 7000 });
  assert.deepEqual(eq.bands.map((band) => [band.type, band.frequency, band.gain]), [["lowshelf", 200, 3], ["bell", 2500, -4], ["highshelf", 4000, -3]]);
  const five = normalizeEqualizer({ highpass: 80, lowShelf: { frequency: 200, gain: 0 }, bell: { frequency: 900, gain: 2, q: 3 }, highShelf: { frequency: 4000, gain: 0 }, lowpass: 7000 });
  assert.deepEqual(five.bands.map((band) => [band.type, band.frequency]), [["lowcut", 80], ["bell", 900], ["highcut", 7000]]);
  assert.equal(synthOf({ filter: { highpass: 100, lowpass: 5000 } }).eq.bands[2].frequency, 5000);
  assert.deepEqual(normalizeEqualizer(null), flatEqualizer());
});

test("a carrying character keeps its arms up while its feet keep stepping", () => {
  const standing = poseFor(false, 0, true);
  assert.equal(standing.armsUp, true);
  assert.deepEqual(standing.leftFoot, STANDING.leftFoot);
  const step = poseFor(true, 0, true);
  assert.equal(step.armsUp, true);
  assert.ok(step.leftFoot.y < 0);
  assert.equal(poseFor(true, 0).armsUp, undefined);
});

test("a lifted speaker rises from the ground in front to overhead", () => {
  const start = actionAt("bunny", "lift", 0);
  const end = actionAt("bunny", "lift", actionDuration("bunny", "lift"));
  assert.ok(start.prop.y === 0 && start.prop.x > 0 && start.arms === "down");
  assert.deepEqual(end.prop, CARRY);
  assert.ok(end.arms === "up" && end.done);
  assert.deepEqual(actionFrames("bunny", "lift"), actionFrames("mouse", "lift"));
});

const settled = (moment: ReturnType<typeof actionAt>) => {
  const { hop, shiftX, tilt, squash, arm, open, sway } = moment.stance;
  return [hop, shiftX, tilt % 360, squash - 1, arm, open, sway].every((value) => Math.abs(value) < 1e-9) && moment.turn === 1;
};

test("making a speaker ends with it held overhead, for every character", () => {
  for (const kind of CHARACTER_KINDS) {
    const duration = actionDuration(kind, "create");
    assert.ok(duration >= 1000 && duration <= 2000, kind);
    const start = actionAt(kind, "create", 0);
    assert.ok(start.arms === "down" && !start.done, kind);
    const end = actionAt(kind, "create", duration);
    assert.deepEqual(end.prop, CARRY, kind);
    assert.ok(end.form === "speaker" && end.arms === "up" && end.done && settled(end), kind);
    assert.deepEqual(actionAt(kind, "create", duration + 500).prop, CARRY, kind);
  }
});

test("discarding starts from the held speaker and ends with nothing, for every character", () => {
  for (const kind of CHARACTER_KINDS) {
    const duration = actionDuration(kind, "discard");
    assert.ok(duration >= 1000 && duration <= 2000, kind);
    const start = actionAt(kind, "discard", 0);
    assert.deepEqual(start.prop, CARRY, kind);
    assert.ok(start.form === "speaker" && start.arms === "up", kind);
    const end = actionAt(kind, "discard", duration);
    assert.ok(end.prop.opacity === 0 && end.arms === "down" && end.done && settled(end), kind);
  }
});

test("every character makes and discards a speaker in its own way", () => {
  for (const name of ["create", "discard"] as const) {
    const scripts = CHARACTER_KINDS.map((kind) => JSON.stringify(actionFrames(kind, name)));
    assert.equal(new Set(scripts).size, CHARACTER_KINDS.length, name);
    for (const kind of CHARACTER_KINDS) {
      const times = actionFrames(kind, name).map((frame) => frame.t);
      assert.ok(times.every((time, index) => index === 0 || time > times[index - 1]), kind + " " + name);
    }
  }
});

test("an action glides between keyframes and shows its effects only briefly", () => {
  // The frog is out of sight at the top of its leap and lands holding the speaker.
  assert.ok(actionAt("frog", "create", 600).stance.hop > 300);
  const falling = actionAt("frog", "create", 900);
  assert.ok(falling.stance.hop > 0 && falling.stance.hop < 320 && Math.abs(falling.prop.y - (CARRY.y + falling.stance.hop)) < 1e-9);
  assert.ok(actionAt("pig", "create", 260).effects.some((effect) => effect.kind === "dirt" && effect.progress > 0 && effect.progress < 1));
  assert.equal(actionAt("pig", "create", 1500).effects.length, 0);
  // The chick turns around to watch its egg, which hatches into the speaker.
  assert.equal(actionAt("chick", "create", 900).turn, -1);
  assert.equal(actionAt("chick", "create", 900).form, "egg");
  assert.equal(actionAt("chick", "create", 1200).form, "speaker");
});

test("a louder speaker is heard farther away and a silent one is not heard", () => {
  assert.equal(reachOf(noiseAt(0)), REACH[0]);
  assert.equal(reachOf(noiseAt(1)), REACH[1]);
  assert.ok(reachOf(noiseAt(0.9)) > reachOf(noiseAt(0.3)));
  assert.equal(loudnessAt(0, noiseAt(0.5)), 0.5);
  assert.equal(loudnessAt(reachOf(noiseAt(0.5)), noiseAt(0.5)), 0);
  assert.ok(loudnessAt(9, noiseAt(1)) > 0);
  assert.equal(loudnessAt(9, noiseAt(0.4)), 0);
  assert.equal(audibleCount({ x: 10, y: 10 }, [speaker("near", 11, 10), speaker("far", 0, 0), speaker("mute", 10, 10, noiseAt(0))]), 1);
});

test("the loudest part decides the reach, and older sounds keep how they sounded", () => {
  // Noise at 20 % with an oscillator at 90 %: the oscillator decides.
  const tone: SynthSound = { ...noiseAt(0.2), oscillators: [{ wave: "sine", frequency: 55, level: 0.9 }] };
  assert.equal(loudnessOf(tone), 0.9);
  near(reachOf(tone), 2 + 9 * 0.9, 1e-9);
  // A new speaker still reaches 8.3 tiles.
  near(reachOf(defaultSound()), 8.3, 1e-9);
  // A sound saved with an overall volume has it folded into every part.
  const old = synthOf({ volume: 0.5, noise: { color: "pink", level: 0.8 }, oscillators: [{ wave: "sine", frequency: 55, level: 0.6 }] });
  near(old.noise.level, 0.4, 1e-9);
  near(old.oscillators[0].level, 0.3, 1e-9);
  assert.deepEqual(normalizeSound(old), old);
  // An old nature source had only a volume: it becomes the recording volume; its oscillators are folded too.
  assert.deepEqual(normalizeSound({ source: "rain", volume: 0.4 }), { source: "rain", recording: defaultRecording("rain"), level: 0.4, oscillators: [], eq: flatEqualizer() });
  const oldCafe = normalizeSound({ source: "cafe", volume: 0.5, oscillators: [{ wave: "sine", frequency: 80, level: 0.6 }] });
  assert.ok(!isSynth(oldCafe) && oldCafe.level === 0.5 && Math.abs(oldCafe.oscillators[0].level - 0.3) < 1e-9);
  // A very old sound with only a volume gets the old default noise and hum, scaled by it.
  const bare = synthOf({ volume: 0.7 });
  near(bare.noise.level, 0.56, 1e-9);
  near(bare.oscillators[0].level, 0.385, 1e-9);
});

test("the default sound gets its low end from oscillator A and holds at most two oscillators", () => {
  const sound = defaultSound();
  assert.equal(sound.oscillators.length, 1);
  assert.ok(sound.oscillators[0].wave === "sine" && sound.oscillators[0].frequency <= 80 && sound.oscillators[0].level > 0);
  assert.equal("bass" in sound, false);
  assert.equal(MAX_OSCILLATORS, 2);
  // An explicit empty list stays empty: the player removed the oscillators.
  assert.equal(synthOf({ oscillators: [] }).oscillators.length, 0);
});

test("a stored bass drone becomes a sine oscillator of the same loudness", () => {
  const sound = synthOf({ bass: { frequency: 60, level: 0.3 }, oscillators: [{ wave: "square", frequency: 300, level: 0.4 }, { wave: "triangle", frequency: 500, level: 0.1 }] });
  assert.equal(sound.oscillators.length, 2);
  assert.deepEqual(sound.oscillators[0].wave, "sine");
  assert.equal(sound.oscillators[0].frequency, 60);
  // The drone played at 0.5 of its level and an oscillator plays at 0.3 of its level.
  near(sound.oscillators[0].level * 0.3, 0.3 * 0.5, 1e-9);
  assert.equal(sound.oscillators[1].wave, "square");
  assert.equal(synthOf({ bass: { frequency: 60, level: 0 } }).oscillators.length, 0);
  assert.equal(synthOf({ bass: { frequency: 60, level: 1 } }).oscillators[0].level, 1);
  // Normalising again changes nothing.
  assert.deepEqual(synthOf(sound), sound);
});

test("wave pictures stay in range and differ by wave", () => {
  const shapes = WAVES.map((wave) => waveShape(wave, 33));
  assert.ok(shapes.every((shape) => shape.length === 33 && shape.every((value) => value >= -1 && value <= 1)));
  assert.equal(new Set(shapes.map((shape) => shape.map((value) => value.toFixed(3)).join())).size, WAVES.length);
  near(waveShape("sine", 5)[1], 1, 1e-9);
  assert.equal(waveShape("square", 5)[3], -1);
  assert.equal(waveShape("sine", 9, 0, 2).length, 9);
  near(waveShape("sine", 9, 0, 2)[1], 1, 1e-9);
});

test("every text exists in every language and fills in its values", () => {
  const keys = Object.keys(TEXTS.ko) as TextKey[];
  for (const language of LANGUAGES) {
    assert.deepEqual(Object.keys(TEXTS[language]).sort(), [...keys].sort(), language);
    for (const key of keys) {
      assert.ok(TEXTS[language][key].trim(), language + " " + key);
      const marks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();
      assert.equal(marks(TEXTS[language][key]), marks(TEXTS.ko[key]), language + " " + key);
    }
  }
  assert.equal(translate("en", "status.heard", { n: 2 }), "2 speakers heard");
  assert.equal(translate("ko", "status.heard", { n: 2 }), "들리는 스피커 2개");
  assert.equal(translate("ja", "osc.add", { name: "OSC B" }), "OSC B を追加");
});

test("the language follows the device and unknown values fall back", () => {
  assert.equal(languageForLocale("ja-JP"), "ja");
  assert.equal(languageForLocale("ko_KR"), "ko");
  assert.equal(languageForLocale("fr-FR"), "en");
  assert.equal(languageForLocale(undefined), "en");
  assert.equal(normalizeLanguage("ja"), "ja");
  assert.equal(normalizeLanguage("xx"), "ko");
  assert.equal(normalizeLanguage(null, "en"), "en");
});

test("character names are cleaned and limited", () => {
  assert.deepEqual(checkName("  Mina   Kim "), { ok: true, name: "Mina Kim" });
  assert.deepEqual(checkName("   "), { ok: false, problem: "empty" });
  assert.deepEqual(checkName(7), { ok: false, problem: "empty" });
  assert.deepEqual(checkName("x".repeat(17)), { ok: false, problem: "too_long" });
  assert.deepEqual(checkName("정원사".repeat(5) + "가"), { ok: true, name: "정원사".repeat(5) + "가" });
});

test("names that look like staff or the service are refused, ordinary words are not", () => {
  for (const name of ["Admin", "ADM1N", "a d m i n", "the_moderator", "관리자", "운 영 자", "GM", "jace-s", "Hush Garden", "@dmin", "0wner"]) assert.equal(isReservedName(name), true, name);
  for (const name of ["Gmail fan", "Modest", "Devon", "정원사", "ねこ", "Robot", "Guest"]) assert.equal(isReservedName(name), false, name);
  assert.deepEqual(checkName("Official Mina"), { ok: false, problem: "reserved" });
});

test("putting a speaker down plays the lift backwards", () => {
  const length = actionDuration("cat", "putDown");
  assert.equal(length, actionDuration("cat", "lift"));
  for (const ms of [0, 50, 150, 300]) assert.deepEqual({ ...actionAt("cat", "putDown", ms), done: false }, { ...actionAt("cat", "lift", length - ms), done: false });
  assert.deepEqual(actionAt("cat", "putDown", 0).prop, CARRY);
  assert.equal(actionAt("cat", "putDown", length).done, true);
});

test("the arrows step through the characters and the row scrolls to the chosen one", () => {
  const last = CHARACTER_KINDS[CHARACTER_KINDS.length - 1];
  assert.equal(stepCharacter(CHARACTER_KINDS[0], 1), CHARACTER_KINDS[1]);
  assert.equal(stepCharacter(CHARACTER_KINDS[0], -1), last);
  assert.equal(stepCharacter(last, 1), CHARACTER_KINDS[0]);
  assert.equal(scrollToShow({ x: 100, width: 60 }, { offset: 0, width: 300 }), null);
  assert.equal(scrollToShow({ x: 400, width: 60 }, { offset: 0, width: 300 }), 172);
  assert.equal(scrollToShow({ x: 20, width: 60 }, { offset: 200, width: 300 }), 8);
});

test("every language has every text", () => {
  assert.ok(LANGUAGES.includes("zh"));
  for (const language of LANGUAGES) for (const key of Object.keys(TEXTS.ko) as TextKey[]) assert.ok(TEXTS[language][key], language + " " + key);
  assert.equal(languageForLocale("zh-CN"), "zh");
});

test("a lift starts on the speaker where it stands and keeps it full size", () => {
  const ground = { x: -30, y: -12 };
  const start = actionAt("fox", "lift", 0, ground);
  assert.deepEqual([start.prop.x, start.prop.y, start.prop.scale], [-30, -12, 1]);
  assert.ok(settled(start), "the character starts from its normal pose");
  for (let ms = 0; ms <= actionDuration("fox", "lift"); ms += 20) assert.equal(actionAt("fox", "lift", ms, ground).prop.scale, 1);
  const landed = actionAt("fox", "putDown", actionDuration("fox", "putDown"), ground);
  assert.deepEqual([landed.prop.x, landed.prop.y], [-30, -12]);
  assert.ok(settled(landed), "the character ends in its normal pose");
});

test("a lifted speaker's sound travels along the ground with it, not up", () => {
  const length = actionDuration("cat", "lift");
  assert.equal(liftTravel("cat", "lift", 0), 0);
  assert.equal(liftTravel("cat", "lift", length), 1);
  assert.equal(liftTravel("cat", "putDown", 0), 1);
  assert.equal(liftTravel("cat", "putDown", length), 0);
  let last = 0;
  for (let ms = 0; ms <= length; ms += 10) {
    const travel = liftTravel("cat", "lift", ms);
    assert.ok(travel >= last - 1e-9);
    last = travel;
    near(travel, liftTravel("cat", "putDown", length - ms), 1e-9);
  }
});

test("image map frames", () => {
  const still = { walking: false, carrying: false, frame: 0 };
  assert.deepEqual(sheetFrame(still), { row: 0, column: 0 });
  assert.deepEqual(sheetFrame({ walking: true, carrying: false, frame: 2 }), { row: 1, column: 2 });
  assert.deepEqual(sheetFrame({ walking: true, carrying: true, frame: 1 }), { row: 3, column: 1 });
  assert.deepEqual(sheetFrame({ walking: false, carrying: true, frame: 3 }), { row: 3, column: 0 });
  assert.deepEqual(sheetFrame({ ...still, action: { name: "create", progress: 0.5 } }), { row: 4, column: 4 });
  assert.deepEqual(sheetFrame({ ...still, action: { name: "discard", progress: 0.99 } }), { row: 5, column: 7 });
  assert.deepEqual(sheetFrame({ ...still, action: { name: "discard", progress: 1 } }), { row: 5, column: 7 });
  assert.deepEqual(sheetFrame({ ...still, action: { name: "lift", progress: 0 } }), { row: 2, column: 0 });
  assert.deepEqual(sheetFrame({ ...still, action: { name: "lift", progress: 1 } }), { row: 2, column: 5 });
  assert.deepEqual(sheetFrame({ ...still, action: { name: "putDown", progress: 0 } }), { row: 2, column: 5 });
  for (const row of Object.values(SHEET_ROWS)) assert.ok(row.frames <= SHEET.columns && row.row < SHEET.height / SHEET.frame);
  assert.equal(sheetUrl("https://api.jace-s.com", "a".repeat(32)), "https://api.jace-s.com/hush-garden/characters/" + "a".repeat(32) + ".png");
});

test("image character stand-in", () => {
  assert.equal(fallbackKind("3f2c".padEnd(32, "1")), fallbackKind("3f2c".padEnd(32, "1")));
  const seen = new Set<string>();
  for (let index = 0; index < 200; index++) {
    const kind = fallbackKind(index.toString(16).padStart(32, "0"));
    assert.ok(CHARACTER_KINDS.includes(kind));
    seen.add(kind);
  }
  assert.ok(seen.size >= 8);
});

test("image characters keep the speaker in their hands and do not move their body", () => {
  assert.equal(actionKindOf("fox", null), "fox");
  assert.equal(actionKindOf("fox", "a".repeat(32)), "image");
  assert.equal(actionDuration("image", "create"), 1200);
  assert.equal(actionDuration("image", "discard"), 1200);
  assert.deepEqual(actionAt("image", "create", 1200).prop, CARRY);
  assert.equal(actionAt("image", "create", 500).prop.opacity, 0);
  assert.equal(actionAt("image", "discard", 0).prop.opacity, 1);
  assert.equal(actionAt("image", "discard", 600).prop.opacity, 0);
  assert.equal(actionAt("image", "create", 600).stance.hop, 0);
  assert.equal(actionFrames("image", "lift"), actionFrames("fox", "lift"));
});

test("image map size is read from the PNG header", () => {
  const bytes = new Uint8Array(33);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 4, 0, 0, 0, 3, 0, 8, 6]);
  const base64 = btoa(String.fromCharCode(...bytes));
  assert.deepEqual(readPngSize(base64), { width: 1024, height: 768 });
  assert.equal(readPngSize(btoa("GIF89a" + "x".repeat(30))), null);
  assert.equal(readPngSize("@@@"), null);
  const list = normalizeCharacterList({ characters: [{ id: "b".repeat(32), name: "A", status: "pending" }, { id: "b".repeat(32), name: "B", status: "lost" }] });
  assert.deepEqual(list.characters.map((item) => item.name), ["A"]);
});

test("character prompt", () => {
  for (const language of LANGUAGES) {
    const prompt = characterPrompt(language);
    for (const part of ["1024", "768", "128", "(64, 120)", "#4a4038", "PNG"]) assert.ok(prompt.includes(part), language + " " + part);
    for (const count of [SHEET_ROWS.walk.frames, SHEET_ROWS.lift.frames, SHEET_ROWS.create.frames, SHEET_ROWS.discard.frames]) assert.ok(prompt.includes(String(count)), language + " " + count);
    assert.ok(prompt.includes(translate(language, "custom.title")), language + " names the settings group");
  }
});

test("nearby chat notification preference applies to received messages in background windows", () => {
  const incoming = { mine: false, enabled: true, background: true, testGarden: false };
  assert.equal(shouldNotifyNearbyChat(incoming), true);
  assert.equal(shouldNotifyNearbyChat({ ...incoming, mine: true }), false);
  assert.equal(shouldNotifyNearbyChat({ ...incoming, enabled: false }), false);
  assert.equal(shouldNotifyNearbyChat({ ...incoming, background: false }), false);
  assert.equal(shouldNotifyNearbyChat({ ...incoming, background: false, testGarden: true }), true);
  assert.equal(shouldNotifyNearbyChat({ ...incoming, enabled: false, background: false, testGarden: true }), false);
});

test("chat log formats minute timestamps and caps length", () => {
  const at = new Date(2026, 10, 17, 9, 4, 30).getTime();
  assert.equal(formatChatTime(at), "09:04");

  let log = appendChatEntry([], { id: "1", senderId: "a", name: "Alice", text: "hi", at, mine: false }, 2);
  log = appendChatEntry(log, { id: "2", senderId: "b", name: "Bob", text: "hey", at: at + 60_000, mine: true }, 2);
  log = appendChatEntry(log, { id: "3", senderId: "a", name: "Alice", text: "yo", at: at + 120_000, mine: false }, 2);
  assert.deepEqual(log.map((item) => item.id), ["2", "3"]);
  assert.equal(formatChatTime(log[0].at), "09:05");

  assert.equal(DEFAULT_CHAT_ROWS, 5);
  assert.equal(snapChatRows(5, -CHAT_ROW_HEIGHT), 6);
  assert.equal(snapChatRows(5, -CHAT_ROW_HEIGHT * 0.4), 5);
  assert.equal(snapChatRows(5, CHAT_ROW_HEIGHT * 2), 3);
  assert.equal(snapChatRows(5, CHAT_ROW_HEIGHT * 20), MIN_CHAT_ROWS);
  assert.equal(snapChatRows(5, -CHAT_ROW_HEIGHT * 20), MAX_CHAT_ROWS);
});

test("equalizer supports global/band bypass and up to 5 bands", () => {
  let eq = updateBand(flatEqualizer(), 1, { gain: 6 });
  const freqs = graphFrequencies(16);
  assert.ok(equalizerResponse(eq, freqs).some((db) => db > 1));

  // Per-band bypass zeroes that band's contribution while preserving settings.
  eq = updateBand(eq, 1, { enabled: false });
  assert.ok(equalizerResponse(eq, freqs).every((db) => Math.abs(db) < 1e-4));
  eq = updateBand(eq, 1, { enabled: undefined });
  assert.ok(equalizerResponse(eq, freqs).some((db) => db > 1));

  // Global bypass zeroes the entire curve.
  eq = { ...eq, enabled: false };
  assert.ok(equalizerResponse(eq, freqs).every((db) => db === 0));
  eq = { ...eq, enabled: undefined };

  // Add up to MAX_BANDS (5) and remove down to MIN_BANDS (1).
  eq = addBand(addBand(addBand(eq)));
  assert.equal(eq.bands.length, MAX_BANDS);
  while (eq.bands.length > MIN_BANDS) eq = removeBand(eq, 0);
  assert.equal(eq.bands.length, MIN_BANDS);
  assert.equal(removeBand(eq, 0).bands.length, MIN_BANDS);
});

test("noise chunks carry filter state and apply equal-power crossfade", () => {
  const sampleRate = 1000;
  const frames = Math.floor(sampleRate * (NOISE_CHUNK_SECONDS + NOISE_CROSSFADE_SECONDS));
  const state = createNoiseState();
  const c1 = new Float32Array(frames);
  const c2 = new Float32Array(frames);
  fillNoiseChunk("brown", c1, state, sampleRate, false);
  const stateAfterFirst = state.last;
  fillNoiseChunk("brown", c2, state, sampleRate, true);
  assert.notEqual(state.last, stateAfterFirst);
  // First chunk starts at full scale (no fade-in), second chunk fades in from 0.
  assert.equal(Math.abs(c2[0]), 0);
  assert.equal(c1[c1.length - 1] < 0.05, true);
});

test("background wheel zoom steps and clamps cleanly", () => {
  assert.ok(nextZoom(1, -100) > 1);
  assert.ok(nextZoom(1, 100) < 1);
  assert.equal(nextZoom(1, 0), 1);
  assert.equal(nextZoom(MAX_ZOOM, -100), MAX_ZOOM);
  assert.equal(nextZoom(MIN_ZOOM, 100), MIN_ZOOM);
});

test("decorations normalize cleanly, keep old garden payload compatibility, and reset with the garden", () => {
  const normalized = normalizeDecorations([
    { id: "d1", kind: "planter", x: -5, y: 99, ownerKey: "k1" },
    { id: "d1", kind: "lantern", x: 5, y: 5 },
    { id: "d2", kind: "lantern", x: 10, y: 12 },
    { id: "bad-kind", kind: "fountain", x: 5, y: 5 },
    { id: "bad-id!", kind: "planter", x: 5, y: 5 },
  ]);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].kind, "planter");
  assert.ok(normalized[0].x > 0 && normalized[0].y < GARDEN_SIZE);
  assert.equal(normalized[0].ownerKey, "k1");
  assert.equal(normalized[1].kind, "lantern");

  const capped = normalizeDecorations(Array.from({ length: 30 }, (_, i) => ({ id: `d${i}`, kind: "planter", x: 5, y: 5 })));
  assert.equal(capped.length, MAX_DECORATIONS);

  // Old saved garden payload without chairs or decorations still loads cleanly.
  const legacy = normalizeMyGarden({ speakers: BUILT_IN_PRESETS[0].speakers, presets: [] });
  assert.deepEqual(legacy.chairs, []);
  assert.deepEqual(legacy.decorations, []);

  // Speaker-only presets preserve chairs and decorations; garden reset clears them.
  const withStructures = normalizeMyGarden({
    speakers: BUILT_IN_PRESETS[0].speakers,
    chairs: [{ id: "c1", x: 8, y: 9 }],
    decorations: [{ id: "p1", kind: "planter", x: 10, y: 11 }],
    presets: [],
  });
  const afterPreset = applyPreset(withStructures, BUILT_IN_PRESETS[1].id);
  assert.equal(afterPreset.chairs?.length, 1);
  assert.equal(afterPreset.decorations?.length, 1);
  assert.equal(afterPreset.speakers[0].id, BUILT_IN_PRESETS[1].speakers[0].id);

  const afterReset = resetGarden();
  assert.equal(afterReset.chairs, undefined);
  assert.equal(afterReset.decorations, undefined);
});

test("a seat approach walks from the current position and settles only at the chair", () => {
  const from = { x: 5, y: 3 };
  const chair = { x: 4, y: 3 };
  const start = 1_000;
  const approach = startSeatApproach(from, chair, start);
  assert.equal(approach.facing, -1);
  assert.deepEqual(seatApproachAt(approach, start), { ...from, lift: 0, walking: true, done: false });
  const midpoint = seatApproachAt(approach, start + approach.walkMs / 2);
  assert.equal(midpoint.x, 4.5);
  assert.equal(midpoint.lift, 0);
  assert.deepEqual(seatApproachAt(approach, start + approach.walkMs), { ...chair, lift: 0, walking: false, done: false });
  const settled = seatApproachAt(approach, start + approach.walkMs + 75);
  assert.equal(settled.lift, 0.5);
  assert.deepEqual(seatApproachAt(approach, start + 1_000), { ...chair, lift: 1, walking: false, done: true });
  const alreadyAtChair = startSeatApproach(chair, chair, start);
  assert.deepEqual(seatApproachAt(alreadyAtChair, start), { ...chair, lift: 0, walking: false, done: false });
});

test("room seat state machine handles pending sit, cancel-before-ack, denied, and authoritative release", () => {
  // Normal sit -> ack -> stand -> authoritative stand rebroadcasts position.
  const req1 = requestRoomSit(EMPTY_LOCAL_SEAT, "c1");
  assert.equal(req1.send, true);
  assert.equal(req1.next.pendingSitChairId, "c1");
  assert.equal(req1.next.seatedChairId, null);

  const ack1 = applyLocalSeatAck(req1.next, "c1");
  assert.equal(ack1.accepted, true);
  assert.equal(ack1.next.seatedChairId, "c1");
  assert.equal(ack1.next.pendingSitChairId, null);

  const stand1 = cancelOrStandRoomSeat(ack1.next);
  assert.equal(stand1.standChairId, "c1");
  assert.equal(stand1.next.seatedChairId, null);

  const rel1 = applyLocalStandAck(stand1.next, "c1");
  assert.equal(rel1.rebroadcastPos, true);

  // Cancel while pending: late seat ack is ignored until authoritative stand arrives, then position rebroadcasts.
  const req2 = requestRoomSit(EMPTY_LOCAL_SEAT, "c2");
  const cancel2 = cancelOrStandRoomSeat(req2.next);
  assert.equal(cancel2.standChairId, "c2");
  assert.equal(cancel2.next.cancellingSitChairId, "c2");

  const lateAck = applyLocalSeatAck(cancel2.next, "c2");
  assert.equal(lateAck.accepted, false);
  assert.equal(lateAck.next.seatedChairId, null);

  const lateStand = applyLocalStandAck(lateAck.next, "c2");
  assert.equal(lateStand.rebroadcastPos, true);
  assert.equal(lateStand.next.cancellingSitChairId, null);

  // Denied while pending notifies; denied while cancelling stays silent.
  const req3 = requestRoomSit(EMPTY_LOCAL_SEAT, "c3");
  const denied3 = applyLocalSeatDenied(req3.next, "c3");
  assert.equal(denied3.notify, true);
  assert.equal(denied3.next.pendingSitChairId, null);

  const req4 = requestRoomSit(EMPTY_LOCAL_SEAT, "c4");
  const cancel4 = cancelOrStandRoomSeat(req4.next);
  const denied4 = applyLocalSeatDenied(cancel4.next, "c4");
  assert.equal(denied4.notify, false);
  assert.equal(denied4.next.cancellingSitChairId, null);

  // Seat snapshot deduplicates chair and peer ids.
  assert.deepEqual(normalizeSeats([
    { chairId: "c1", peerId: "p1" },
    { chairId: "c1", peerId: "p2" },
    { chairId: "c2", peerId: "p1" },
    { chairId: "c3", peerId: "p3" },
  ]), [
    { chairId: "c1", peerId: "p1" },
    { chairId: "c3", peerId: "p3" },
  ]);
});

test("lantern brightness normalizes and persists only when different from the default", () => {
  for (const input of [undefined, null, "2", NaN, Infinity, -Infinity]) {
    assert.equal(normalizeLanternBrightness(input), 1);
  }
  const lantern = { id: "lamp", kind: "lantern", x: 4, y: 4, lit: false } as const;
  const planter = { id: "plant", kind: "planter", x: 5, y: 5 } as const;
  assert.deepEqual(normalizeDecorations([{ ...lantern, brightness: -2 }]), [{ ...lantern, brightness: 0.1 }]);
  assert.deepEqual(normalizeDecorations([{ ...lantern, brightness: 100 }]), [{ ...lantern, brightness: 3 }]);
  assert.deepEqual(normalizeDecorations([{ ...lantern, brightness: 0.99 }, { ...planter, brightness: 2 }]), [lantern, planter]);
  const adjusted = setLanternBrightness([lantern, planter], lantern.id, 1.56);
  assert.deepEqual(adjusted, [{ ...lantern, brightness: 1.6 }, planter]);
  assert.deepEqual(setLanternBrightness(adjusted, lantern.id, 1), [lantern, planter]);
});

test("light pools scale with strength and darkness with capped opacity", () => {
  assert.deepEqual(lightPool(1, 1), { radiusScale: 1, clear: 0.92, warm: 0.32 });
  assert.deepEqual(lightPool(0.25, 1), { radiusScale: 0.5, clear: 0.46, warm: 0.08 });
  assert.deepEqual(lightPool(3, 1), { radiusScale: Math.sqrt(3), clear: 1, warm: 0.6 });
  assert.deepEqual(lightPool(3, 0), { radiusScale: Math.sqrt(3), clear: 0, warm: 0 });
  assert.deepEqual(lightPool(1.2, 0.5), { radiusScale: Math.sqrt(1.2), clear: 0.5, warm: 0.192 });
});

test("structure helpers move, switch and identify carried chairs and decorations", () => {
  const decorations = normalizeDecorations([{ id: "l1", kind: "lantern", x: 4, y: 4 }, { id: "p1", kind: "planter", x: 5, y: 5 }]);
  assert.equal(isLanternLit(decorations[0]), true, "old lanterns without lit are on");
  const off = setLanternLit(decorations, "l1", false);
  assert.deepEqual(off[0], { id: "l1", kind: "lantern", x: 4, y: 4, lit: false });
  assert.equal(isLanternLit(off[0]), false);
  assert.deepEqual(setLanternLit(off, "l1", true)[0], { id: "l1", kind: "lantern", x: 4, y: 4 }, "switching on drops the stored flag");
  assert.deepEqual(setLanternLit(decorations, "p1", false)[1], decorations[1], "planters have no light");
  assert.deepEqual(normalizeDecorations([{ id: "l2", kind: "lantern", x: 4, y: 4, lit: false }])[0].lit, false, "lantern state survives a reload");
  const renamed = renameStructure(off, "l1", "Reading lamp");
  assert.equal(normalizeDecorations(renamed)[0].name, "Reading lamp", "the edited name survives a reload");
  assert.equal(setLanternLit(renamed, "l1", true)[0].name, "Reading lamp", "changing the light preserves the name");
  assert.equal(renameStructure(renamed, "l1", "")[0].name, undefined, "clearing the name restores the default label");
  const moved = moveStructure([{ id: "c1", x: 4, y: 4 }], "c1", { x: -10, y: 7 });
  assert.equal(moved[0].y, 7);
  assert.ok(moved[0].x > 0, "a structure is put down inside the garden");
  const flipped = setChairFlipped(moved, "c1", true);
  assert.equal(chairFacing(normalizeChairs(flipped)[0]), -1, "a reloaded flipped chair seats players facing left");
  assert.deepEqual(setChairFlipped(flipped, "c1", false), moved, "turning off the flip restores the original layout");
  assert.deepEqual(readCarriedStructure({ kind: "chair", id: "c1" }), { kind: "chair", id: "c1" });
  assert.equal(readCarriedStructure({ kind: "speaker", id: "c1" }), null);
  assert.equal(sameStructure({ kind: "chair", id: "a" }, { kind: "decoration", id: "a" }), false);
  assert.equal(sameStructure({ kind: "chair", id: "a" }, { kind: "chair", id: "a" }), true);
  assert.equal(sameStructure(null, { kind: "chair", id: "a" }), false);
});

test("bubble menu items pop in one after another inside the whole animation", () => {
  const windows = [0, 1, 2, 3].map((index) => bubbleWindow(index, 4));
  assert.equal(windows[0][0], 0);
  for (let i = 1; i < windows.length; i++) assert.ok(windows[i][0] > windows[i - 1][0], "each bubble starts after the previous one");
  assert.equal(windows[3][1], 1, "the last bubble ends with the animation");
  assert.deepEqual(bubbleWindow(0, 1), [0, 1]);
});

test("the garden is dark at night, clear by day and blends through dawn and dusk", () => {
  const midnight = daylightAt(0);
  assert.equal(midnight.shade, 0.68);
  assert.equal(midnight.tint, "#0e1533");
  assert.equal(midnight.lanternGlow, 1);
  const noon = daylightAt(12 * 60);
  assert.equal(noon.shade, 0);
  assert.equal(noon.lanternGlow, 0);
  // Morning brightens and evening darkens step by step.
  assert.ok(daylightAt(6 * 60).shade > daylightAt(7 * 60).shade && daylightAt(7 * 60).shade > daylightAt(8 * 60).shade);
  assert.ok(daylightAt(18 * 60).shade < daylightAt(19 * 60).shade && daylightAt(19 * 60).shade < daylightAt(20 * 60).shade);
  // Dawn and dusk are warm; lanterns already glow softly at dusk.
  assert.equal(daylightAt(7 * 60).tint, "#ff9a6b");
  assert.ok(daylightAt(19 * 60).lanternGlow > 0 && daylightAt(19 * 60).lanternGlow < 1);
  // Minutes wrap around midnight.
  assert.deepEqual(daylightAt(-60), daylightAt(23 * 60));
  assert.deepEqual(daylightAt(24 * 60 + 30), daylightAt(30));
});

test("a room's time of day follows the host's time zone", () => {
  const instant = Date.UTC(2026, 11, 15, 12, 0);
  assert.equal(minutesOfDay(instant, "Asia/Seoul"), 21 * 60);
  assert.equal(minutesOfDay(instant, "Europe/Berlin"), 13 * 60);
  assert.equal(daylightNow(instant, "Asia/Seoul").shade, daylightAt(21 * 60).shade);
  const device = new Date(instant);
  const local = device.getHours() * 60 + device.getMinutes();
  assert.equal(minutesOfDay(instant, null), local);
  assert.equal(minutesOfDay(instant, "Mars/Olympus"), local);
});

test("room time follows the host, stays fixed or runs across midnight", () => {
  const since = Date.UTC(2026, 11, 15, 12);
  assert.equal(roomMinutesOfDay(since, { mode: "host" }, "Asia/Seoul"), 21 * 60);
  assert.equal(roomMinutesOfDay(since), minutesOfDay(since));
  const fixed = { mode: "fixed", minutes: 720 } as const;
  assert.equal(roomMinutesOfDay(since, fixed, "Asia/Seoul"), 720);
  assert.equal(roomMinutesOfDay(since + 60_000, fixed), 720);
  assert.deepEqual(daylightNow(since, "Asia/Seoul", fixed), daylightAt(720));
  const running = { mode: "running", minutes: 1430, since } as const;
  assert.equal(roomMinutesOfDay(since, running), 1430);
  assert.equal(roomMinutesOfDay(since + 30_000, running), 1430.5);
  assert.equal(roomMinutesOfDay(since + 15 * 60_000, running), 5);
  assert.equal(roomMinutesOfDay(since - 1431 * 60_000, running), 1439);
});

test("the daylight layer covers the whole view at any zoom and moves in coarse steps", () => {
  const view = { width: 900, height: 600 };
  for (const zoom of [0.45, 1, 2.2]) {
    for (const camera of [{ left: 0, top: 0 }, { left: 517, top: -233 }, { left: -1301, top: 811 }]) {
      const area = coverArea(camera, view, zoom);
      assert.ok(area.left <= camera.left - view.width / zoom / 2 && area.left + area.width >= camera.left + view.width / zoom / 2);
      assert.ok(area.top <= camera.top - view.height / zoom / 2 && area.top + area.height >= camera.top + view.height / zoom / 2);
    }
  }
  assert.deepEqual(coverArea({ left: 10, top: 10 }, view, 1), coverArea({ left: 40, top: 40 }, view, 1));
});

test("a campfire lights the night in proportion to its loudness", () => {
  assert.equal(campfireLightStrength(0), 0);
  assert.equal(campfireLightStrength(-0.2), 0);
  assert.equal(campfireLightStrength(Number.NaN), 0);
  assert.equal(campfireLightStrength(0.5), CAMPFIRE_MAX_LIGHT / 2);
  assert.equal(campfireLightStrength(1), CAMPFIRE_MAX_LIGHT);
  assert.equal(campfireLightStrength(1.4), CAMPFIRE_MAX_LIGHT);
  assert.ok(campfireLightStrength(0.3) < campfireLightStrength(0.7));
});

test("the sun crosses the sky by day and the moon by night", () => {
  assert.deepEqual(skyBodyAt(SUNRISE), { kind: "sun", progress: 0, height: 0 });
  const noon = skyBodyAt(12 * 60);
  assert.equal(noon.kind, "sun");
  assert.ok(noon.height > 0.99);
  assert.deepEqual(skyBodyAt(SUNSET), { kind: "moon", progress: 0, height: 0 });
  // The moon is highest halfway through the night, a little after midnight.
  const night = skyBodyAt(SUNSET + (24 * 60 - (SUNSET - SUNRISE)) / 2);
  assert.equal(night.kind, "moon");
  assert.equal(night.height, 1);
  // Just before sunrise the moon is about to set; mornings sit on the left, evenings on the right.
  assert.ok(skyBodyAt(SUNRISE - 1).kind === "moon" && skyBodyAt(SUNRISE - 1).progress > 0.99);
  assert.ok(skyBodyAt(8 * 60).progress < 0.5 && skyBodyAt(17 * 60).progress > 0.5);
});

test("the sun and moon rise and set inside the field's ends, below its corners, and peak above the middle", () => {
  const rise = { left: 0, top: 432 };
  const set = { left: 1728, top: 432 };
  const arc = { inset: 0.25, drop: 0.1, height: 0.6 };
  // Rising and setting points: a quarter of the half width inside each corner and 0.1 of it below the corners' line.
  assert.deepEqual(skyArcPoint({ progress: 0 }, rise, set, arc), { left: 216, top: 432 + 86 });
  assert.deepEqual(skyArcPoint({ progress: 1 }, rise, set, arc), { left: 1512, top: 432 + 86 });
  // The top is 0.6 of the half width above the corners' line, over the middle.
  assert.deepEqual(skyArcPoint({ progress: 0.5 }, rise, set, arc), { left: 864, top: Math.round(432 - 864 * 0.6) });
  // With no inset or drop it runs from corner to corner, as before.
  assert.deepEqual(skyArcPoint({ progress: 0 }, rise, set, { inset: 0, drop: 0, height: 0.6 }), rise);
  // The default path starts inside the field and below the corners, so the field hides it there.
  const start = skyArcPoint({ progress: 0 }, rise, set);
  assert.ok(start.left > rise.left && start.top > rise.top && DEFAULT_SKY_ARC.inset > 0 && DEFAULT_SKY_ARC.drop > 0);
});

test("a nature object's motion follows its sound volume in tenths", () => {
  assert.equal(natureIntensity(0), 0);
  assert.equal(natureIntensity(0.04), 0);
  assert.equal(natureIntensity(0.06), 0.1);
  assert.equal(natureIntensity(0.55), 0.6);
  assert.equal(natureIntensity(1.4), 1);
  assert.equal(natureIntensity(-1), 0);
  assert.equal(natureIntensity(Number.NaN), 1);
});

test("the heart object beats once per beat of its tempo", () => {
  assert.equal(beatPeriodMs(60), 1000);
  assert.equal(beatPeriodMs(120), 500);
  assert.equal(beatPeriodMs(80), 750);
  // Missing or out-of-range tempos follow the same limits as the sound.
  assert.equal(beatPeriodMs(undefined), 1000);
  assert.equal(beatPeriodMs(10), 1500);
  assert.equal(beatPeriodMs(300), 500);
});

test("keyboard zoom keys map Minus to zoom out and Equal to zoom in using nextZoom steps", () => {
  assert.equal(zoomDeltaFromKey("Minus"), 1);
  assert.equal(zoomDeltaFromKey("Equal"), -1);
  assert.equal(zoomDeltaFromKey("KeyA"), 0);
  assert.equal(nextZoom(1, zoomDeltaFromKey("Minus")), nextZoom(1, 100));
  assert.equal(nextZoom(1, zoomDeltaFromKey("Equal")), nextZoom(1, -100));
});

test("keyboard shortcut catalog groups all shortcuts with localized labels in every language", () => {
  assert.deepEqual(KEYBOARD_SHORTCUT_GROUPS.map((g) => g.id), ["move", "objects", "menus"]);
  const items = KEYBOARD_SHORTCUT_GROUPS.flatMap((g) => g.items);
  assert.equal(items.length, 11);
  assert.equal(new Set(items.map((item) => item.id)).size, items.length);
  for (const lang of LANGUAGES) {
    for (const group of KEYBOARD_SHORTCUT_GROUPS) {
      assert.ok(translate(lang, group.title).length > 0);
      for (const item of group.items) {
        assert.ok(item.keys.length > 0);
        assert.ok(translate(lang, item.label).length > 0);
      }
    }
  }
});

const campfire = (level: number, ownerKey?: string): Speaker => ({ id: "fire", name: "", x: 1, y: 1, ownerKey, sound: normalizeSound({ source: "campfire", level, oscillators: [] }) });

test("a speaker being put down keeps its own sound, so a silent campfire stays out", () => {
  // 내려놓는 동안에는 손에 든 스피커가 없어도 동작이 지닌 상태로 그린다.
  const out = carriedState({ sound: heldSoundOf(campfire(0), []) }, undefined);
  assert.deepEqual(out, { carryingLevel: 0, carryingLoudness: 0, carryingTempo: undefined, grayscaleProp: false });
  const heart = heldSoundOf({ id: "heart", name: "", x: 1, y: 1, sound: normalizeSound({ source: "heartbeat", level: 0.3, tempo: 90, oscillators: [] }) }, []);
  assert.equal(carriedState({ sound: heart }, undefined).carryingTempo, 90);
  assert.equal(carriedState({ sound: heart }, undefined).carryingLevel, 0.3);
});

test("a thrown away speaker keeps its sound after it left the list, and a held one uses its current sound", () => {
  const atStart = heldSoundOf(campfire(0.5), []);
  assert.equal(carriedState({ sound: atStart }, heldSoundOf(undefined, [])).carryingLevel, 0.5);
  assert.equal(carriedState(undefined, heldSoundOf(campfire(0.8), [])).carryingLevel, 0.8);
  assert.equal(carriedState(undefined, undefined).carryingLevel, undefined);
  assert.equal(carriedState(undefined, undefined).grayscaleProp, false);
});

test("a blocked owner's speaker is grayscale and gives no light while held or in an action", () => {
  const blocked = heldSoundOf(campfire(1, "owner-a"), ["owner-a"]);
  for (const state of [carriedState({ sound: blocked }, undefined), carriedState(undefined, blocked)]) {
    assert.equal(state.grayscaleProp, true);
    assert.equal(state.carryingLoudness, 0);
    assert.equal(state.carryingLevel, 1);
  }
});

test("only speakers another present player is putting down are left off the ground", () => {
  const sound = heldSoundOf(campfire(0), []);
  const actions = { a: { name: "putDown", sound }, b: { name: "lift", sound }, c: { name: "putDown" }, gone: { name: "putDown", sound }, d: undefined };
  assert.deepEqual(speakerIdsBeingPutDown(actions, { a: {}, b: {}, c: {}, d: {} }), ["fire"]);
});

test("the sea is calm at volume 0 and its waves grow, speed up and break harder with the volume", () => {
  assert.deepEqual(seaWave(0), { period: 0, height: 0, breaking: 0 });
  let last = seaWave(0.1);
  assert.ok(last.height > 0 && last.breaking === 0);
  for (let tenth = 2; tenth <= 10; tenth++) {
    const wave = seaWave(tenth / 10);
    assert.ok(wave.period < last.period && wave.height > last.height && wave.breaking >= last.breaking);
    last = wave;
  }
  assert.equal(last.height, 1);
  assert.equal(last.breaking, 1);
});
