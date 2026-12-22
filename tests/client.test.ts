import assert from "node:assert/strict";
import { test } from "node:test";
import { LIMIT_CEILING, LIMIT_KNEE, LIMIT_RANGE, OUTPUT_PEAK, limiterCurve, outputClampCurve, softClip } from "../src/audio/limiter.ts";
import { fillNoise, loopOffset } from "../src/audio/noise.ts";
import { fetchNotices, parseNotices, showNotices } from "../src/api/notices.ts";
import { MESSAGE_SECONDS, NOTICE_SECONDS, currentToast, dismissToast, showMessage, showToast, toastQueue } from "../src/toasts.ts";
import { runPatch, type PatchState, type SoundStore } from "../src/audio/patch.ts";
import type { SoundManifest } from "../src/audio/library.ts";
import { BEAT_JITTER, CHUNK_SECONDS, EXTRA_PEAK, FADE_SECONDS, LAYER_SECONDS, layerGain, nextBeat, nextLayers, type Layer } from "../src/audio/bed.ts";
import { lookOf } from "../src/domain/sound.ts";
import { RIPPLE_INTERVAL, RIPPLE_POOL, RIPPLE_SECONDS, firstRippleDelay, nextRippleInterval, startRipples } from "../src/game/ripple.ts";
import { parseServerMessage, socketUrl } from "../src/api/socket.ts";
import { LOCATION_MAX_AGE_MS, LOCATION_STALE_MS, freshCoordinates, roundCoordinate, type LocationSource } from "../src/coordinates.ts";
import { CHARACTER_KINDS, isCharacterKind, randomCharacter } from "../src/domain/characters.ts";
import { DEFAULT_SETTINGS, deviceLanguage, normalizeSettings, resolveLoadedSettings } from "../src/settings.ts";

test("socket address uses wss for an https API origin and escapes the ticket", () => {
  assert.equal(socketUrl("https://api.jace-s.com", "a b"), "wss://api.jace-s.com/hush-garden/socket?ticket=a%20b");
  assert.equal(socketUrl("http://localhost:3100", "t"), "ws://localhost:3100/hush-garden/socket?ticket=t");
});

test("server messages are validated and unknown ones are dropped", () => {
  assert.equal(parseServerMessage("not json"), null);
  assert.equal(parseServerMessage(JSON.stringify({ t: "launch" })), null);
  assert.equal(parseServerMessage(JSON.stringify({ t: "chat", id: "a", text: 5, x: 1, y: 1 })), null);
  const hello = parseServerMessage(JSON.stringify({ t: "hello", id: "me", x: 1, y: 2, canChat: true, players: [{ id: "p", x: 3, y: 4, place: "Seoul, South Korea", character: "fox" }, { id: 9 }], speakers: [{ id: "s", x: 1, y: 1 }, "junk"] }));
  assert.ok(hello && hello.t === "hello");
  assert.equal(hello.players.length, 1);
  assert.equal(hello.players[0].place, "Seoul, South Korea");
  assert.equal(hello.players[0].character, "fox");
  const joined = parseServerMessage(JSON.stringify({ t: "join", player: { id: "q", x: 1, y: 1, character: "dragon" } }));
  assert.ok(joined && joined.t === "join" && joined.player.character === "bunny");
  assert.equal(hello.speakers.length, 1);
  assert.equal(lookOf(hello.speakers[0].sound), "brown");
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: "rename", id: "p", name: "Momo" })), { t: "rename", id: "p", name: "Momo" });
  assert.equal(parseServerMessage(JSON.stringify({ t: "rename", id: "p" })), null);
  const moves = parseServerMessage(JSON.stringify({ t: "moves", moves: [{ id: "p", x: 1, y: 1 }, { id: "q", x: "a", y: 1 }] }));
  assert.ok(moves && moves.t === "moves" && moves.moves.length === 1);
  const carryingHello = parseServerMessage(JSON.stringify({ t: "hello", id: "me", x: 1, y: 2, canChat: true, players: [{ id: "p", x: 3, y: 4, carrying: "spk-1" }], speakers: [] }));
  assert.ok(carryingHello && carryingHello.t === "hello" && carryingHello.players[0].carrying === "spk-1");
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: "hold", playerId: "p", id: "spk-1", facing: -1 })), { t: "hold", playerId: "p", id: "spk-1", facing: -1 });
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: "holdDenied", id: "spk-1" })), { t: "holdDenied", id: "spk-1" });
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: "release", playerId: "p", id: "spk-1", x: 4, y: 5, facing: 1 })), { t: "release", playerId: "p", id: "spk-1", x: 4, y: 5, facing: 1 });
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: "action", playerId: "p", name: "create", look: "pink", facing: 1 })), { t: "action", playerId: "p", name: "create", look: "pink", facing: 1 });
  assert.equal(parseServerMessage(JSON.stringify({ t: "action", playerId: "p", name: "jump", look: "pink" })), null);
});

test("settings fall back to defaults and keep valid values", () => {
  const device = deviceLanguage();
  assert.deepEqual(normalizeSettings(null), { ...DEFAULT_SETTINGS, language: device });
  assert.deepEqual(normalizeSettings({ volume: 7, mono: "yes", cue: "loud", consent: "yes", character: "dragon", chatColor: "red", language: "xx", natureSounds: "maybe" }), { volume: 1, mono: false, cue: "tone", chatNotifications: true, tackleStart: 1.2, consent: false, character: "bunny", customCharacter: "", chatColor: "", name: "", language: device, natureSounds: "ask", speakerPresets: [] });
  assert.deepEqual(normalizeSettings({ volume: 0.25, mono: true, cue: "dip", chatNotifications: false, tackleStart: 0, consent: true, character: "panda", customCharacter: "0123456789abcdef0123456789abcdef", chatColor: "#8FD6B4", name: " Momo ", language: "ja", natureSounds: "no" }), { volume: 0.25, mono: true, cue: "dip", chatNotifications: false, tackleStart: 0, consent: true, character: "panda", customCharacter: "0123456789abcdef0123456789abcdef", chatColor: "#8fd6b4", name: "Momo", language: "ja", natureSounds: "no", speakerPresets: [] });
  assert.equal(normalizeSettings({ customCharacter: "../x" }).customCharacter, "");
  assert.equal(normalizeSettings({ name: "admin" }).name, "");
});

test("tackle start settings default, clamp, and snap to five percent steps", () => {
  assert.equal(normalizeSettings({}).tackleStart, 1.2);
  assert.equal(normalizeSettings({ tackleStart: 2.5 }).tackleStart, 2);
  assert.equal(normalizeSettings({ tackleStart: -1 }).tackleStart, 0);
  assert.equal(normalizeSettings({ tackleStart: 0.33 }).tackleStart, 0.35);
  assert.equal(normalizeSettings({ tackleStart: 1.33 }).tackleStart, 1.35);
  for (const invalid of ["x", Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(normalizeSettings({ tackleStart: invalid }).tackleStart, 1.2);
  }
  for (const tackleStart of [0, 0.65, 1.35, 2]) {
    const stored = JSON.parse(JSON.stringify({ character: "bunny", tackleStart }));
    assert.equal(resolveLoadedSettings(stored).settings.tackleStart, tackleStart);
  }
});

test("randomCharacter and resolveLoadedSettings assign and preserve initial characters", () => {
  assert.equal(isCharacterKind("fox"), true);
  assert.equal(isCharacterKind("dragon"), false);
  assert.equal(isCharacterKind(null), false);

  assert.equal(randomCharacter(() => 0), CHARACTER_KINDS[0]);
  assert.equal(randomCharacter(() => 0.5), CHARACTER_KINDS[5]);
  assert.equal(randomCharacter(() => 0.9999), CHARACTER_KINDS[CHARACTER_KINDS.length - 1]);
  assert.equal(randomCharacter(() => 1), CHARACTER_KINDS[CHARACTER_KINDS.length - 1]);
  assert.equal(randomCharacter(() => -0.5), CHARACTER_KINDS[0]);
  assert.equal(randomCharacter(() => Number.NaN), CHARACTER_KINDS[0]);

  const firstVisit = resolveLoadedSettings(null, () => 0.5);
  assert.equal(firstVisit.shouldSave, true);
  assert.equal(firstVisit.settings.character, "fox");

  const missingCharacter = resolveLoadedSettings({ volume: 0.4, mono: true }, () => 0.2);
  assert.equal(missingCharacter.shouldSave, true);
  assert.equal(missingCharacter.settings.character, "bear");
  assert.equal(missingCharacter.settings.volume, 0.4);
  assert.equal(missingCharacter.settings.mono, true);

  const invalidCharacter = resolveLoadedSettings({ character: "invalid", language: "en" }, () => 0.9999);
  assert.equal(invalidCharacter.shouldSave, true);
  assert.equal(invalidCharacter.settings.character, "mouse");
  assert.equal(invalidCharacter.settings.language, "en");

  const returningVisitor = resolveLoadedSettings({ character: "fox", volume: 0.6 }, () => 0);
  assert.equal(returningVisitor.shouldSave, false);
  assert.equal(returningVisitor.settings.character, "fox");
  assert.equal(returningVisitor.settings.volume, 0.6);
});

test("coordinates are rounded to about one kilometre before leaving the device", () => {
  assert.equal(roundCoordinate(37.566535), 37.57);
  assert.equal(roundCoordinate(-126.97796), -126.98);
});

test("entering asks for a fresh position and refuses an old or missing one", async () => {
  const asked: unknown[] = [];
  const source = (overrides: Partial<LocationSource<number>> = {}, age = 0): LocationSource<number> => ({
    requestForegroundPermissionsAsync: async () => ({ granted: true }),
    getCurrentPositionAsync: async (options) => {
      asked.push(options);
      return { timestamp: Date.now() - age, coords: { latitude: 37.566535, longitude: 126.97796 } };
    },
    ...overrides,
  });
  assert.deepEqual(await freshCoordinates(source(), 2), { latitude: 37.57, longitude: 126.98 });
  // 브라우저가 오래된 캐시를 돌려주지 않도록 나이 제한을 몇 분 안으로 넘긴다.
  assert.deepEqual(asked, [{ accuracy: 2, maximumAge: LOCATION_MAX_AGE_MS }]);
  assert.ok(LOCATION_MAX_AGE_MS <= 3 * 60_000);
  assert.equal(await freshCoordinates(source({}, LOCATION_STALE_MS + 1000), 2), null);
  assert.equal(await freshCoordinates(source({ getCurrentPositionAsync: async () => { throw new Error("unavailable"); } }), 2), null);
  assert.equal(await freshCoordinates(source({ requestForegroundPermissionsAsync: async () => ({ granted: false }) }), 2), null);
  assert.equal(await freshCoordinates(source({ getCurrentPositionAsync: () => new Promise(() => undefined) }), 2, 20), null);
});

test("noise loops stay within range and brown noise loops without a jump", () => {
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const color of ["white", "pink", "brown"] as const) {
    const data = new Float32Array(48000);
    fillNoise(color, data, random);
    assert.ok(data.every((value) => Math.abs(value) <= 1), color + " stays within range");
    assert.ok(data.some((value) => Math.abs(value) > 0.05), color + " is not silent");
  }
  const brown = new Float32Array(48000);
  fillNoise("brown", brown, random);
  assert.ok(Math.abs(brown[brown.length - 1] - brown[0]) < 0.02);
});

test("voices of one noise colour start at different points of the loop", () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const offsets = Array.from({ length: 50 }, () => loopOffset(6, random));
  assert.ok(offsets.every((offset) => offset >= 0 && offset < 6), "inside the loop");
  assert.ok(new Set(offsets).size === offsets.length, "no two alike");
  assert.ok(offsets.some((offset) => offset > 3) && offsets.some((offset) => offset < 3), "spread over the loop");
  assert.equal(loopOffset(6, () => 0.999999999), 6 * 0.999999999);
  assert.equal(loopOffset(6, () => 1), 0);
});

test("speakers send their sound waves at an uneven pace", () => {
  let seed = 3;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const waits = Array.from({ length: 40 }, () => nextRippleInterval(random));
  assert.ok(waits.every((wait) => wait >= RIPPLE_INTERVAL[0] && wait <= RIPPLE_INTERVAL[1]), "within the range");
  assert.ok(new Set(waits).size === waits.length, "not one fixed period");
  assert.ok(Math.max(...waits) - Math.min(...waits) > 0.5, "spread over the range");
  assert.equal(nextRippleInterval(() => 2), RIPPLE_INTERVAL[1]);
  assert.ok(firstRippleDelay(() => 0.5) > 0 && firstRippleDelay(() => 1) === RIPPLE_INTERVAL[1]);
  // A ring is reused only after it has reached the edge, even when every wait is the shortest.
  assert.ok(RIPPLE_POOL * RIPPLE_INTERVAL[0] >= RIPPLE_SECONDS);
});

test("the limiter leaves quiet sound alone and keeps peaks below one", () => {
  for (const value of [0, 0.3, -0.5, LIMIT_KNEE]) assert.equal(softClip(value), value);
  assert.ok(softClip(1) < LIMIT_CEILING && softClip(1) > 0.7, "a full-scale peak is rounded just under the ceiling");
  assert.ok(softClip(1.41) < LIMIT_CEILING && softClip(1.41) > softClip(1), "two equal noises summed stay below the ceiling and louder than one");
  assert.ok(softClip(LIMIT_RANGE) <= LIMIT_CEILING, "never above the ceiling");
  assert.ok(LIMIT_CEILING < OUTPUT_PEAK, "the limiter bends below the output clamp");
  const clamp = outputClampCurve(2001);
  assert.ok(clamp.every((value) => Math.abs(value) <= OUTPUT_PEAK + 1e-6), "no sample passes -1 dBFS");
  assert.equal(clamp[1000], 0);
  assert.ok(Math.abs(clamp[1500] - 0.5) < 1e-6, "quiet sound passes the clamp unchanged");
  assert.equal(softClip(-1.41), -softClip(1.41));
  const curve = limiterCurve(1001);
  assert.equal(curve[500], 0);
  assert.ok(Math.abs(curve[1000] - softClip(LIMIT_RANGE)) < 1e-6);
  assert.ok(curve.every((value, index) => index === 0 || value >= curve[index - 1]), "never folds back");
});
import { HushClient } from "../src/api/client.ts";
import { ApiError } from "../src/api/types.ts";
import { createNativeTransport } from "../src/api/transport.ts";
import { signInWithNativeGoogle, type NativeGoogleProvider } from "../src/components/nativeGoogleFlow.ts";

test("native Google exchange saves the account session and reuses CSRF for logout", async () => {
  const calls: { url: string; init: RequestInit }[] = [];
  let saved: string | null = null;
  const store = { read: async () => saved, write: async (value: string | null) => { saved = value; } };
  const replies = [
    new Response(JSON.stringify({ nonce: "a".repeat(64) }), { status: 200 }),
    new Response(JSON.stringify({ user: { id: "google-user", username: "garden" } }), {
      status: 200, headers: [["set-cookie", "session=native-session; Path=/"], ["set-cookie", "csrf=native-csrf; Path=/"]],
    }),
    new Response(null, { status: 204 }),
  ];
  const send = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const reply = replies.shift();
    assert.ok(reply);
    return reply;
  }) as typeof fetch;
  const client = new HushClient(createNativeTransport("https://api.jace-s.com", store, send));
  const nonce = await client.nativeGoogleChallenge();
  assert.equal((await client.nativeGoogleLogin("synthetic-token", nonce, false)).id, "google-user");
  assert.equal(client.currentUser?.id, "google-user");
  assert.equal(calls[0].url, "https://api.jace-s.com/auth/google/native/challenge");
  assert.equal(calls[1].url, "https://api.jace-s.com/auth/google/native");
  const payload = JSON.parse(String(calls[1].init.body));
  assert.equal(payload.nonce, nonce);
  assert.equal(payload.remember, false);
  assert.equal(payload.timeZone, Intl.DateTimeFormat().resolvedOptions().timeZone);
  assert.equal(JSON.parse(saved!).session, "native-session");
  assert.equal((calls[1].init.headers as Record<string, string>).Origin, undefined);
  await client.logout();
  assert.equal((calls[2].init.headers as Record<string, string>)["x-csrf-token"], "native-csrf");
  assert.equal(saved, null);
});

test("native Google refuses login when the credential response did not save a session", async () => {
  const client = new HushClient({
    hasCredentials: async () => false, forget: async () => undefined,
    send: async <T>() => ({ user: { id: "unsaved", username: "garden" } }) as T,
  });
  await assert.rejects(client.nativeGoogleLogin("synthetic-token", "b".repeat(64), true), /SESSION_NOT_SAVED/);
  assert.equal(client.currentUser, null);
});

test("native picker cancellation and stale results do not exchange; retry uses a fresh nonce", async () => {
  let sequence = 0;
  let credential: string | null = null;
  let live = true;
  const exchanges: { credential: string; nonce: string; remember: boolean }[] = [];
  const configs: { webClientId: string; nonce: string; autoSelectOnSignIn: boolean }[] = [];
  const client = {
    googleConfig: async () => ({ enabled: true, clientId: "public-web-client" }),
    nativeGoogleChallenge: async () => String(++sequence).padStart(64, "0"),
    nativeGoogleLogin: async (token: string, nonce: string, remember: boolean) => {
      exchanges.push({ credential: token, nonce, remember });
      return { id: "signed-in" };
    },
  };
  const provider: NativeGoogleProvider = {
    checkPlayServices: async () => true,
    configure: (config) => { configs.push(config); },
    pickAccount: async () => credential,
  };
  assert.equal(await signInWithNativeGoogle(client, provider, true), null);
  assert.equal(exchanges.length, 0);
  credential = "synthetic-token";
  assert.deepEqual(await signInWithNativeGoogle(client, provider, false), { id: "signed-in" });
  assert.equal(exchanges[0].remember, false);
  assert.notEqual(configs[0].nonce, configs[1].nonce);
  assert.equal(configs[1].autoSelectOnSignIn, false);
  provider.pickAccount = async () => { live = false; return "stale-token"; };
  assert.equal(await signInWithNativeGoogle(client, provider, true, () => live), null);
  assert.equal(exchanges.length, 1);
});

test("disabled native Google sign in never opens the account picker", async () => {
  const forbidden = async (): Promise<never> => { throw Error("must not run"); };
  await assert.rejects(signInWithNativeGoogle({
    googleConfig: async () => ({ enabled: false, clientId: null }),
    nativeGoogleChallenge: forbidden, nativeGoogleLogin: forbidden,
  }, { checkPlayServices: forbidden, configure: () => { throw Error("must not configure"); }, pickAccount: forbidden }, true), /GOOGLE_NOT_CONFIGURED/);
});

test("a nature recording plays as a chain of random sections that never leaves a gap", () => {
  let seed = 11;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const chain: Layer[] = [];
  const extras: Layer[] = [];
  let previous: Layer | null = null;
  while (!previous || previous.start < 3600) {
    const [next, extra] = nextLayers(previous, 10, random);
    chain.push(next);
    if (extra) extras.push(extra);
    previous = next;
  }
  for (const layer of [...chain, ...extras]) {
    assert.ok(layer.chunk >= 0 && layer.chunk < 10 && Number.isInteger(layer.chunk));
    assert.ok(layer.offset >= 0 && layer.offset + layer.length <= CHUNK_SECONDS + 1e-9, "inside its chunk");
    assert.ok(layer.fadeIn > 0 && layer.fadeOut > 0 && layer.fadeIn + layer.fadeOut <= layer.length + 1e-9);
  }
  for (const layer of chain) assert.ok(layer.length >= LAYER_SECONDS[0] && layer.length <= LAYER_SECONDS[1]);
  // The chained layers keep a constant power: every moment after the first fade-in sums to 1.
  for (let t = FADE_SECONDS[1]; t < 3500; t += 0.37) {
    const power = chain.reduce((sum, layer) => sum + layerGain(layer, t) ** 2, 0);
    assert.ok(Math.abs(power - 1) < 1e-6, "power " + power + " at " + t);
  }
  // Sections differ and extra layers come now and then, quieter.
  assert.ok(new Set(chain.map((l) => l.chunk)).size >= 8);
  assert.ok(extras.length > chain.length * 0.15 && extras.length < chain.length * 0.45);
  assert.ok(extras.every((l) => l.peak === EXTRA_PEAK));
});

test("heartbeat beats follow the tempo with a little wander", () => {
  let seed = 5;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let t = 0;
  for (let i = 0; i < 200; i++) {
    const next = nextBeat(t, 60, random);
    assert.ok(Math.abs(next - t - 1) <= BEAT_JITTER + 1e-9);
    t = next;
  }
  assert.ok(Math.abs(t - 200) < 2, "the average stays on tempo");
  assert.ok(Math.abs(nextBeat(0, 120, () => 0.5) - 0.5) < 1e-9);
});

/** A store in memory, with a switchable network, for the patch tests. */
function memoryStore(initial: Record<string, number> = {}, manifest: unknown = null) {
  const files = new Map(Object.entries(initial));
  const downloaded: string[] = [];
  let kept: Set<string> | null = null;
  let saved: unknown = manifest;
  const store: SoundStore = {
    has: async (path, bytes) => files.get(path) === bytes,
    download: async (url, path) => {
      if (url.includes("broken")) throw new Error("HTTP 500");
      downloaded.push(path);
      files.set(path, Number(url.split("#")[1] ?? 0));
    },
    source: async (path) => "file://" + path,
    prune: async (keep) => {
      kept = keep;
      for (const path of [...files.keys()]) if (!keep.has(path)) files.delete(path);
    },
    clear: async () => { files.clear(); saved = null; },
    readManifest: async () => saved,
    writeManifest: async (m) => { saved = m; },
  };
  return { store, files, downloaded, kept: () => kept, saved: () => saved };
}

const sample: SoundManifest = { version: "v2", totalBytes: 600, recordings: [
  { id: "fs-1", source: "rain", kind: "chunks", chunkSeconds: 60, files: [{ path: "fs-1/00.mp3", bytes: 100 }, { path: "fs-1/01.mp3", bytes: 200 }] },
  { id: "fs-9", source: "heartbeat", kind: "beats", files: [{ path: "fs-9/beat-0.wav", bytes: 300 }] },
] };

test("the sound patch downloads what is missing, reports progress and removes old files", async () => {
  const mem = memoryStore({ "fs-1/00.mp3": 100, "old/00.mp3": 50 });
  // The fake download stores the size the manifest expects, as a real download would.
  mem.store.download = async (url, path) => { mem.downloaded.push(path); mem.files.set(path, sample.recordings.flatMap((r) => r.files).find((f) => f.path === path)!.bytes); };
  const states: PatchState[] = [];
  const files = await runPatch("https://api.example/hush-garden/sounds/", mem.store, (s) => states.push(s), async () => true, async () => sample);
  assert.ok(files);
  assert.deepEqual(mem.downloaded.sort(), ["fs-1/01.mp3", "fs-9/beat-0.wav"]);
  assert.equal(states[0].phase, "checking");
  assert.deepEqual(states.at(-1), { phase: "ready", doneBytes: 600, totalBytes: 600, doneFiles: 3, totalFiles: 3 });
  // Progress only grows, and starts with the file already there.
  const downloading = states.filter((s) => s.phase === "downloading");
  assert.equal(downloading[0].doneBytes, 100);
  assert.ok(downloading.every((s, i) => i === 0 || s.doneBytes >= downloading[i - 1].doneBytes));
  assert.equal(mem.files.has("old/00.mp3"), false);
  assert.equal((mem.saved() as SoundManifest).version, "v2");
  assert.equal(await files!.source("fs-1/00.mp3"), "file://fs-1/00.mp3");
});

test("the sound patch works offline from a complete earlier download and fails without one", async () => {
  const offline = async () => { throw new Error("offline"); };
  const complete = memoryStore({ "fs-1/00.mp3": 100, "fs-1/01.mp3": 200, "fs-9/beat-0.wav": 300 }, sample);
  const states: PatchState[] = [];
  assert.ok(await runPatch("https://x/", complete.store, (s) => states.push(s), undefined, offline));
  assert.equal(states.at(-1)!.phase, "ready");
  assert.equal(complete.downloaded.length, 0);
  const nothing = memoryStore();
  const failed: PatchState[] = [];
  assert.equal(await runPatch("https://x/", nothing.store, (s) => failed.push(s), undefined, offline), null);
  assert.equal(failed.at(-1)!.phase, "failed");
});

test("a failed download leaves nature sources unavailable", async () => {
  const mem = memoryStore();
  const states: PatchState[] = [];
  assert.equal(await runPatch("https://broken/", mem.store, (s) => states.push(s), undefined, async () => sample), null);
  assert.equal(states.at(-1)!.phase, "failed");
  assert.equal(mem.saved(), null, "no manifest is saved for an incomplete download");
});

test("the sound patch asks before downloading and does nothing when declined", async () => {
  const mem = memoryStore({ "fs-1/00.mp3": 100 });
  const asked: number[] = [];
  const states: PatchState[] = [];
  assert.equal(await runPatch("https://x/", mem.store, (s) => states.push(s), async (bytes) => { asked.push(bytes); return false; }, async () => sample), null);
  assert.deepEqual(asked, [500], "asked once with the size still missing");
  assert.equal(mem.downloaded.length, 0);
  assert.deepEqual(states.map((s) => s.phase), ["checking", "asking", "declined"]);
  // Nothing is asked when everything is already there.
  const complete = memoryStore({ "fs-1/00.mp3": 100, "fs-1/01.mp3": 200, "fs-9/beat-0.wav": 300 });
  let questions = 0;
  assert.ok(await runPatch("https://x/", complete.store, () => undefined, async () => { questions++; return true; }, async () => sample));
  assert.equal(questions, 0);
});

test("platform notices are read defensively", async () => {
  assert.deepEqual(parseNotices({ schemaVersion: 1, announcements: [{ id: 7, title: " Maintenance tonight " }, { id: "x" }, null, { title: "no id" }] }), [{ id: "7", title: "Maintenance tonight" }]);
  assert.deepEqual(parseNotices({ schemaVersion: 2, announcements: [{ id: 1, title: "future" }] }), []);
  assert.deepEqual(parseNotices("oops"), []);
  const ok = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  assert.deepEqual(await fetchNotices(ok({ schemaVersion: 1, announcements: [{ id: "a", title: "Hello" }] })), [{ id: "a", title: "Hello" }]);
  assert.deepEqual(await fetchNotices(ok({}, 503)), []);
  assert.deepEqual(await fetchNotices((async () => { throw new Error("offline"); }) as unknown as typeof fetch), []);
});

test("each notice is queued once per app run unless asked again", () => {
  const ids = () => toastQueue().map((toast) => toast.id);
  showNotices([{ id: "n1", title: "One" }, { id: "n2", title: "Two" }]);
  showNotices([{ id: "n1", title: "One" }]);
  assert.deepEqual(ids(), ["notice-n1", "notice-n2"], "no duplicate while queued");
  assert.deepEqual(currentToast(), { id: "notice-n1", text: "One", kind: "notice", seconds: NOTICE_SECONDS });
  dismissToast("notice-n1");
  assert.equal(currentToast()?.id, "notice-n2", "the next one follows");
  dismissToast("notice-n2");
  // Already shown in this run: not queued again, unless the developer option asks for it.
  showNotices([{ id: "n1", title: "One" }]);
  assert.deepEqual(ids(), []);
  showNotices([{ id: "n1", title: "One" }], true);
  assert.deepEqual(ids(), ["notice-n1"]);
  dismissToast("notice-n1");
});

test("messages and notices share one toast; a lasting one waits for passing ones", () => {
  // The connection is lost: a lasting toast with no time.
  showToast({ id: "connection", text: "Connection lost", kind: "message", seconds: null });
  assert.equal(currentToast()?.id, "connection");
  // A short message takes the screen, then the lasting one comes back.
  showMessage("A garden holds up to 24 speakers.");
  const message = currentToast()!;
  assert.deepEqual({ kind: message.kind, seconds: message.seconds, text: message.text }, { kind: "message", seconds: MESSAGE_SECONDS, text: "A garden holds up to 24 speakers." });
  dismissToast(message.id);
  assert.equal(currentToast()?.id, "connection");
  // The same id replaces its text instead of queueing twice.
  showToast({ id: "connection", text: "Reconnecting", kind: "message", seconds: null });
  assert.equal(toastQueue().length, 1);
  assert.equal(currentToast()?.text, "Reconnecting");
  dismissToast("connection");
  assert.equal(currentToast(), null);
});

test("feedback supports guests and members, preserves canonical app identity and propagates rate limits", async () => {
  const calls: { path: string; body: unknown }[] = [];
  let limited = false;
  const client = new HushClient({
    hasCredentials: async () => true, forget: async () => undefined,
    send: async <T>(path: string, body?: unknown) => {
      calls.push({ path, body });
      if (path === "/auth/session") return { user: { id: "u1", username: "garden" } } as T;
      if (limited) throw new ApiError(429, "RATE_LIMITED");
      return { id: 42 } as T;
    },
  });
  await assert.rejects(client.submitFeedback("hello", ""), /required/);
  assert.equal(calls.length, 0);
  assert.deepEqual(await client.submitFeedback(" hello ", "guest-password"), { id: 42 });
  assert.deepEqual(calls[0], { path: "/comments", body: { content: "hello", sourceAppId: 12, userPassword: "guest-password" } });
  await client.restore();
  await client.submitFeedback("member", "ignored-password");
  assert.deepEqual(calls.at(-1)?.body, { content: "member", sourceAppId: 12 });
  limited = true;
  await assert.rejects(client.submitFeedback("retry", ""), /RATE_LIMITED/);
});

test("image characters on the socket", () => {
  const id = "3f2c".padEnd(32, "0");
  const joined = parseServerMessage(JSON.stringify({ t: "join", player: { id: "p", x: 1, y: 1, character: "fox", custom: id } }));
  assert.ok(joined && joined.t === "join" && joined.player.custom === id && joined.player.character === "fox");
  assert.deepEqual(parseServerMessage(JSON.stringify({ t: "look", id: "p", character: "fox", custom: null })), { t: "look", id: "p", character: "fox" });
  const bad = parseServerMessage(JSON.stringify({ t: "join", player: { id: "q", x: 1, y: 1, character: "cat", custom: "../x" } }));
  assert.ok(bad && bad.t === "join" && !("custom" in bad.player));
  assert.equal(parseServerMessage(JSON.stringify({ t: "look" })), null);
});

test("character API calls", async () => {
  const calls: { path: string; body?: unknown }[] = [];
  const id = "a".repeat(32);
  const listed = { characters: [{ id, name: "Mochi", status: "approved", createdAt: "t", reviewedBy: { id: "r", username: "jace" }, reviewedAt: "t", rejectReason: null }, { id: "bad", name: "x", status: "approved" }], canUpload: true, limit: 5 };
  const client = new HushClient({
    async send<T>(path: string, body?: unknown): Promise<T> {
      calls.push({ path, body });
      if (path === "/hush-garden/enter") return { ticket: "t", place: "", name: "", user: null, canChat: false, canEdit: false } as T;
      if (path === "/hush-garden/characters/upload") return { characters: listed.characters } as T;
      return listed as T;
    },
    async forget() {},
    async hasCredentials() { return true; },
  });
  const mine = await client.myCharacters();
  assert.equal(mine.characters.length, 1);
  assert.equal(mine.characters[0].reviewedBy?.username, "jace");
  assert.equal(mine.canUpload, true);
  await client.uploadCharacter(" Mochi ", "iVBOR");
  await client.deleteCharacter(id);
  await client.enter(null, "fox", "Momo", undefined, id);
  await client.enter(null, "fox", "Momo");
  assert.deepEqual(calls.map((call) => call.path), ["/hush-garden/characters/mine", "/hush-garden/characters/upload", "/hush-garden/characters/mine", "/hush-garden/characters/delete", "/hush-garden/characters/mine", "/hush-garden/enter", "/hush-garden/enter"]);
  assert.deepEqual(calls[1].body, { name: "Mochi", png: "iVBOR" });
  assert.deepEqual(calls[3].body, { id });
  assert.equal((calls[5].body as { customCharacter?: string }).customCharacter, id);
  assert.equal("customCharacter" in (calls[6].body as object), false);
});

import { parseMeshMessage } from "../src/api/meshPeer.ts";
import { canEditRoomSpeakers, roomTitle } from "../src/api/types.ts";
import { ADMIN_KICKED_CODE as ROOM_ADMIN_KICKED_CODE, KICKED_CODE, REPLACED_CODE as ROOM_REPLACED_CODE, parseRoomServerMessage, roomSocketUrl } from "../src/api/roomSocket.ts";
import { ADMIN_KICKED_CODE as SOCKET_ADMIN_KICKED_CODE, REPLACED_CODE as SOCKET_REPLACED_CODE } from "../src/api/socket.ts";
import { LANGUAGES, ROOM_NAME_PLACEHOLDERS, randomRoomNamePlaceholder, translate } from "../src/domain/text.ts";
import { EXHAUSTED_RECOVERY, MAX_STAMINA, STAMINA_DRAIN_PER_SEC, STAMINA_REGEN_DELAY_MS, initialStaminaState, spendTackleStamina, stepStamina } from "../src/domain/stamina.ts";
import { MAX_SPEAKER_PRESETS, normalizeSpeakerPresets, presetNameTaken, removeSpeakerPreset, upsertSpeakerPreset } from "../src/domain/speakerPresets.ts";
import { defaultSound, normalizeSound } from "../src/domain/sound.ts";

test("a tackle spends 30 stamina at once and can exhaust the runner", () => {
  const now = 1_000;
  const sprinting = { ...initialStaminaState(), stamina: 80, sprinting: true };
  const afterTackle = spendTackleStamina(sprinting, now);
  assert.deepEqual(afterTackle, { stamina: 50, exhausted: false, sprinting: false, lastDrainAt: now });
  assert.equal(stepStamina(afterTackle, false, false, 0.1, now + STAMINA_REGEN_DELAY_MS - 1).stamina, 50);
  const exhausted = spendTackleStamina({ ...sprinting, stamina: 20 }, now);
  assert.deepEqual(exhausted, { stamina: 0, exhausted: true, sprinting: false, lastDrainAt: now });
  assert.equal(stepStamina(exhausted, true, true, 0.1, now + STAMINA_REGEN_DELAY_MS).sprinting, false);
});

test("stamina drains while sprinting, exhausts at zero, and recovers after delay", () => {
  let s = initialStaminaState();
  assert.equal(s.stamina, MAX_STAMINA);
  // Step in 0.1s increments (stepStamina caps dt to 0.1s per tick).
  let now = 1000;
  for (let i = 0; i < 34; i++) {
    now += 100;
    s = stepStamina(s, true, true, 0.1, now);
  }
  assert.equal(s.stamina, 0);
  assert.equal(s.exhausted, true);
  assert.equal(s.sprinting, false);

  // Immediately releasing Shift does not regenerate until STAMINA_REGEN_DELAY_MS elapses.
  s = stepStamina(s, false, false, 0.1, now + 200);
  assert.equal(s.stamina, 0);
  assert.equal(s.exhausted, true);

  // Advance past regen delay; exhausted stays true until EXHAUSTED_RECOVERY (25).
  let regenNow = now + STAMINA_REGEN_DELAY_MS;
  for (let i = 0; i < 10; i++) {
    regenNow += 100;
    s = stepStamina(s, true, true, 0.1, regenNow);
    assert.equal(s.sprinting, false);
  }
  assert.ok(s.stamina > 20 && s.stamina < EXHAUSTED_RECOVERY);
  assert.equal(s.exhausted, true);

  for (let i = 0; i < 5; i++) {
    regenNow += 100;
    s = stepStamina(s, false, false, 0.1, regenNow);
  }
  assert.ok(s.stamina >= EXHAUSTED_RECOVERY);
  assert.equal(s.exhausted, false);

  // Can sprint again once recovered.
  const sprinted = stepStamina(s, true, true, 0.1, regenNow + 100);
  assert.equal(sprinted.sprinting, true);
  assert.ok(sprinted.stamina < s.stamina && Math.abs((s.stamina - sprinted.stamina) - STAMINA_DRAIN_PER_SEC * 0.1) < 1e-6);
});

test("personal speaker presets enforce max 5, overwrite by name/id, and delete", () => {
  let list = normalizeSpeakerPresets([{ id: "1", name: "Rain", sound: { source: "rain", level: 0.5 } }, { id: "" }]);
  assert.equal(list.length, 1);
  for (let i = 2; i <= MAX_SPEAKER_PRESETS; i++) {
    list = upsertSpeakerPreset(list, { id: String(i), name: "P" + i, sound: defaultSound() });
  }
  assert.equal(list.length, MAX_SPEAKER_PRESETS);

  // 6th with new name is ignored.
  const ignored = upsertSpeakerPreset(list, { id: "6", name: "P6", sound: defaultSound() });
  assert.equal(ignored.length, MAX_SPEAKER_PRESETS);

  // Overwrite by existing name updates sound without adding a 6th entry.
  const overwritten = upsertSpeakerPreset(list, { id: "new-id", name: "P2", sound: { source: "campfire", recording: "fs-501417", level: 0.8, oscillators: [], eq: { bands: [] } } });
  assert.equal(overwritten.length, MAX_SPEAKER_PRESETS);
  assert.equal(overwritten.find((p) => p.name === "P2")?.sound.source, "campfire");

  const deleted = removeSpeakerPreset(overwritten, "1");
  assert.equal(deleted.length, MAX_SPEAKER_PRESETS - 1);
});

test("a preset is renamed and overwritten by its id, and a rename cannot copy another preset's name", () => {
  const list = [
    { id: "a", name: "Rain", sound: defaultSound() },
    { id: "b", name: "Fire", sound: defaultSound() },
  ];
  // Renaming "b" to "Night" changes only "b", even though the id is checked before the name.
  const renamed = upsertSpeakerPreset(list, { id: "b", name: "Night", sound: list[1].sound });
  assert.deepEqual(renamed.map((p) => [p.id, p.name]), [["a", "Rain"], ["b", "Night"]]);
  // Save on "a" overwrites its sound and keeps its name and place.
  const overwritten = upsertSpeakerPreset(renamed, { id: "a", name: "Rain", sound: normalizeSound({ source: "campfire", level: 0.4 }) });
  assert.equal(overwritten[0].sound.source, "campfire");
  assert.equal(overwritten[1].sound.source, "synth");
  assert.equal(presetNameTaken(overwritten, " Night ", "a"), true);
  assert.equal(presetNameTaken(overwritten, "Night", "b"), false);
});

test("default room parsing and speaker access", () => {
  const hello = parseRoomServerMessage(JSON.stringify({
    t: "roomHello",
    peerId: "p1",
    room: { id: "default", code: "QWERTY", name: "Hush Garden", visibility: "public", hostPeerId: null, hostCountry: { code: "LOCAL", name: "Local" }, playerCount: 0, maxPlayers: 16, allowInteraction: true, allowGuestEdit: false, createdAt: 1, permanent: true },
    members: [],
    speakers: [],
  }));
  assert.ok(hello && hello.t === "roomHello");
  const room = hello.room;
  assert.equal(room.permanent, true);
  assert.equal(roomTitle(room, (key) => translate("ko", key)), "기본 정원");
  const restricted = { ...room, hostPeerId: "host", speakerEditAccess: "host-and-approved" as const, speakerEditorPeerIds: ["approved"] };
  assert.equal(canEditRoomSpeakers(restricted, "host", true), true);
  assert.equal(canEditRoomSpeakers(restricted, "approved", false), true);
  assert.equal(canEditRoomSpeakers(restricted, "account", true), false);
  assert.equal(canEditRoomSpeakers({ ...restricted, speakerEditAccess: "signed-in" }, "account", true), true);
  assert.equal(canEditRoomSpeakers({ ...restricted, speakerEditAccess: "signed-in" }, "approved", false), false);
  assert.equal(canEditRoomSpeakers({ ...restricted, speakerEditAccess: "everyone" }, "guest", false), true);
  assert.equal(canEditRoomSpeakers(room, "p1", true), true);
  assert.equal(canEditRoomSpeakers(room, "p1", false), false);
  // A created room keeps the host rule.
  const created = { ...room, permanent: false, hostPeerId: "p1" };
  assert.equal(roomTitle(created, (key) => translate("ko", key)), "Hush Garden");
  assert.equal(canEditRoomSpeakers(created, "p2", true), false);
  assert.equal(canEditRoomSpeakers(created, "p1", false), true);
});

test("room socket preserves speaker ownership and personalized block state", () => {
  const blocks = { blockedPeerIds: ["p2"], blockedByMePeerIds: [], blockedOwnerKeys: ["owner-p2"] };
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "blocksUpdated", blocks })), { t: "blocksUpdated", blocks });
  const speakers = parseRoomServerMessage(JSON.stringify({
    t: "speakers",
    speakers: [{ id: "s1", name: "Speaker", x: 10, y: 10, ownerKey: "owner-p2", sound: {} }],
  }));
  assert.ok(speakers?.t === "speakers");
  assert.equal(speakers.speakers[0].ownerKey, "owner-p2");
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({
    t: "chairs",
    chairs: [{ id: "chair-1", x: 10, y: 10, ownerKey: "owner-p2", flipped: true, sound: {} }, { id: "invalid", x: null, y: 10 }],
  })), { t: "chairs", chairs: [{ id: "chair-1", x: 10, y: 10, ownerKey: "owner-p2", flipped: true }] });
  assert.equal(parseRoomServerMessage(JSON.stringify({ t: "hostChanged", hostPeerId: null, hostCountry: {} }))?.t, "hostChanged");
});

test("room signaling and mesh messages parse defensively", () => {
  assert.equal(roomSocketUrl("https://api.jace-s.com", "tk 1"), "wss://api.jace-s.com/hush-garden/room-socket?ticket=tk%201&speakerDeltas=1");
  const hello = parseRoomServerMessage(JSON.stringify({
    t: "roomHello",
    peerId: "p1",
    room: { id: "r1", code: "ABCDEF", name: "Focus", visibility: "public", hostPeerId: "p1", hostCountry: { code: "KR", name: "South Korea" }, playerCount: 1, maxPlayers: 8, allowInteraction: true, allowGuestEdit: false, createdAt: 10 },
    members: [{ peerId: "p2", name: "Guest #1234", place: "Local", country: { code: "LOCAL", name: "Local" }, character: "cat", muted: true, joinedAt: 20, isGuest: true }],
    speakers: [],
  }));
  assert.ok(hello && hello.t === "roomHello" && hello.members[0].muted === true && hello.room.hostCountry.code === "KR");
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "peerMuted", peerId: "p2", muted: true })), { t: "peerMuted", peerId: "p2", muted: true });
  assert.equal(parseRoomServerMessage("bad"), null);

  assert.deepEqual(parseMeshMessage(JSON.stringify({ t: "move", x: 100, y: -5 })), { t: "move", x: 23.65, y: 0.35 });
  assert.deepEqual(parseMeshMessage(JSON.stringify({ t: "bonk", targetId: "p2", x: 5, y: 6 })), { t: "bonk", targetId: "p2", x: 5, y: 6 });
  assert.deepEqual(parseMeshMessage(JSON.stringify({ t: "tackle", x: 5, y: 6 })), { t: "tackle", x: 5, y: 6 });
  assert.deepEqual(parseMeshMessage(JSON.stringify({ t: "tackle", targetId: "p2", x: 5, y: 6 })), { t: "tackle", targetId: "p2", x: 5, y: 6 });
  assert.equal(parseMeshMessage(JSON.stringify({ t: "tackle", targetId: "", x: 5, y: 6 })), null);
  assert.equal(parseMeshMessage(JSON.stringify({ t: "chat", text: "   ", x: 5, y: 5 })), null);
  assert.deepEqual(parseMeshMessage(JSON.stringify({ t: "emote", emote: "sweat", sender: "spoofed" })), { t: "emote", emote: "sweat" });
  for (const emote of ["unknown", "constructor", ["joy"]]) {
    assert.equal(parseMeshMessage(JSON.stringify({ t: "emote", emote })), null);
  }
});

import { AudioRunningTracker } from "../src/audio/state.ts";

test("AudioRunningTracker notifies subscribers on state transitions", () => {
  const tracker = new AudioRunningTracker();
  const events: boolean[] = [];
  const unsubscribe = tracker.subscribe((running) => events.push(running));
  assert.equal(tracker.running, false);
  tracker.emit(true);
  assert.equal(tracker.running, true);
  tracker.emit(false);
  assert.equal(tracker.running, false);
  unsubscribe();
  tracker.emit(true);
  assert.deepEqual(events, [true, false]);
});

test("admin close code 4003 and localized texts for admin close and room placeholder", () => {
  assert.equal(ROOM_REPLACED_CODE, 4001);
  assert.equal(SOCKET_REPLACED_CODE, 4001);
  assert.equal(KICKED_CODE, 4002);
  assert.equal(ROOM_ADMIN_KICKED_CODE, 4003);
  assert.equal(SOCKET_ADMIN_KICKED_CODE, 4003);

  assert.equal(translate("ko", "notice.adminClosed"), "관리자에 의해 연결이 종료되었습니다.");
  assert.equal(translate("en", "notice.adminClosed"), "Your connection was closed by an administrator.");
  assert.equal(translate("ja", "notice.adminClosed"), "管理者により接続が終了されました。");
  assert.equal(translate("zh", "notice.adminClosed"), "管理员已关闭此连接。");

  assert.equal(translate("ko", "lobby.roomNamePlaceholder"), "조용한 정원");
  assert.equal(translate("en", "lobby.roomNamePlaceholder"), "Quiet Garden");
  assert.equal(translate("ja", "lobby.roomNamePlaceholder"), "静かな庭");
  assert.equal(translate("zh", "lobby.roomNamePlaceholder"), "安静的花园");

  for (const lang of LANGUAGES) {
    assert.ok(translate(lang, "notice.adminClosed").length > 0);
    assert.ok(translate(lang, "lobby.roomNamePlaceholder").length > 0);
  }
});

test("ROOM_NAME_PLACEHOLDERS and randomRoomNamePlaceholder provide multiple titles per language", () => {
  for (const lang of LANGUAGES) {
    const list = ROOM_NAME_PLACEHOLDERS[lang];
    assert.ok(list.length >= 5);
    for (const title of list) {
      assert.ok(title.trim().length > 0 && title.length <= 32);
    }
    assert.equal(randomRoomNamePlaceholder(lang, () => 0), list[0]);
    assert.equal(randomRoomNamePlaceholder(lang, () => 0.9999), list[list.length - 1]);
    assert.equal(randomRoomNamePlaceholder(lang, () => -1), list[0]);
    assert.equal(randomRoomNamePlaceholder(lang, () => 1), list[list.length - 1]);
    assert.equal(randomRoomNamePlaceholder(lang, () => Number.NaN), list[0]);
    assert.ok(list.includes(randomRoomNamePlaceholder(lang, () => 0.5)));
  }
});

import { MeshPeerManager, type MeshDataMessage } from "../src/api/meshPeer.ts";

test("room peers without a direct link exchange game messages through the server relay", () => {
  // Node has no RTCPeerConnection, so every peer here behaves like one whose direct link never opened.
  const relayed: { to: string[]; message: MeshDataMessage }[] = [];
  const received: { from: string; message: MeshDataMessage }[] = [];
  const mesh = new MeshPeerManager(
    "me",
    () => undefined,
    (from, message) => received.push({ from, message }),
    () => ({ x: 5, y: 6 }),
    undefined,
    (to, message) => {
      const { seq: _seq, ...rest } = message as MeshDataMessage & { seq?: number };
      relayed.push({ to, message: rest as MeshDataMessage });
    },
  );

  mesh.connectPeer("a");
  mesh.connectPeer("b");
  mesh.connectPeer("a");
  mesh.connectPeer("me");
  assert.deepEqual(relayed, [
    { to: ["a"], message: { t: "helloPos", x: 5, y: 6 } },
    { to: ["b"], message: { t: "helloPos", x: 5, y: 6 } },
  ]);
  assert.equal(mesh.isDirect("a"), false);

  relayed.length = 0;
  mesh.broadcast({ t: "chat", text: "hi", x: 5, y: 6 });
  mesh.sendTo("b", { t: "move", x: 1, y: 2 });
  mesh.sendTo("stranger", { t: "move", x: 1, y: 2 });
  assert.deepEqual(relayed, [
    { to: ["a", "b"], message: { t: "chat", text: "hi", x: 5, y: 6 } },
    { to: ["b"], message: { t: "move", x: 1, y: 2 } },
  ]);

  mesh.receiveRelay("a", { t: "move", x: 3, y: 4 });
  mesh.receiveRelay("stranger", { t: "move", x: 3, y: 4 });
  mesh.receiveRelay("b", { t: "kick" });
  assert.deepEqual(received, [{ from: "a", message: { t: "move", x: 3, y: 4 } }]);

  relayed.length = 0;
  mesh.removePeer("a");
  mesh.broadcast({ t: "move", x: 1, y: 1 });
  assert.deepEqual(relayed, [{ to: ["b"], message: { t: "move", x: 1, y: 1 } }]);
  mesh.closeAll();
  mesh.broadcast({ t: "move", x: 1, y: 1 });
  assert.equal(relayed.length, 1);

  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "relay", from: "a", data: { t: "move", x: 1, y: 1 } })), {
    t: "relay",
    from: "a",
    data: { t: "move", x: 1, y: 1 },
  });
  assert.equal(parseRoomServerMessage(JSON.stringify({ t: "relay", from: "a", data: "move" })), null);
});

test("room socket parses decorations, seats, and preserves capability absence for older servers", () => {
  const baseRoom = {
    id: "default",
    code: "ABCDEF",
    name: "Hush Garden",
    visibility: "public",
    hostPeerId: "p1",
    hostName: "Host",
    hostCountry: { code: "KR", name: "South Korea" },
    playerCount: 1,
    maxPlayers: 16,
    allowInteraction: true,
    allowGuestEdit: false,
    createdAt: 1,
    permanent: true,
  };
  const oldHello = parseRoomServerMessage(JSON.stringify({
    t: "roomHello",
    peerId: "p1",
    room: baseRoom,
    members: [],
    speakers: [],
    chairs: [{ id: "c1", x: 5, y: 6 }],
    blocks: { blockedPeerIds: [], blockedByMePeerIds: [], blockedOwnerKeys: [] },
  }));
  assert.ok(oldHello && oldHello.t === "roomHello");
  assert.equal(oldHello.chairs?.length, 1);
  assert.equal(oldHello.decorations, undefined, "older server omits decorations capability");
  assert.equal(oldHello.seats, undefined, "older server omits seats capability");

  const newHello = parseRoomServerMessage(JSON.stringify({
    t: "roomHello",
    peerId: "p1",
    room: baseRoom,
    members: [],
    speakers: [],
    chairs: [{ id: "c1", x: 5, y: 6 }],
    decorations: [{ id: "d1", kind: "planter", x: 8, y: 9 }, { id: "d2", kind: "unknown", x: 1, y: 1 }],
    seats: [{ chairId: "c1", peerId: "p2" }],
    blocks: { blockedPeerIds: [], blockedByMePeerIds: [], blockedOwnerKeys: [] },
  }));
  assert.ok(newHello && newHello.t === "roomHello");
  assert.deepEqual(newHello.decorations, [{ id: "d1", kind: "planter", x: 8, y: 9 }]);
  assert.deepEqual(newHello.seats, [{ chairId: "c1", peerId: "p2" }]);

  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "decorations", decorations: [{ id: "l1", kind: "lantern", x: 4, y: 4 }] })), {
    t: "decorations",
    decorations: [{ id: "l1", kind: "lantern", x: 4, y: 4 }],
  });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "seat", playerId: "p2", id: "c1" })), { t: "seat", playerId: "p2", id: "c1" });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "stand", playerId: "p2", id: "c1" })), { t: "stand", playerId: "p2", id: "c1" });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "sitDenied", id: "c1", reason: "occupied" })), { t: "sitDenied", id: "c1", reason: "occupied" });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "sitDenied", id: "c1", reason: "other" })), { t: "sitDenied", id: "c1", reason: "unavailable" });
});

test("room socket parses time modes and defaults missing or malformed time to the host clock", () => {
  const room = { id: "r", code: "ABCDEF", name: "R", hostTimeZone: "Asia/Seoul" };
  const running = { mode: "running", minutes: 1430, since: 1797321600000 };
  const hello = parseRoomServerMessage(JSON.stringify({ t: "roomHello", peerId: "me", room: { ...room, time: running }, members: [] }));
  assert.ok(hello?.t === "roomHello");
  assert.deepEqual(hello.room.time, running);

  const host = { mode: "host" };
  const fixed = { mode: "fixed", minutes: 0 };
  for (const [time, expected] of [
    [host, host], [fixed, fixed], [undefined, host],
    [{ mode: "fixed", minutes: 1440 }, host], [{ mode: "fixed", minutes: 1.2 }, host],
    [{ mode: "running", minutes: 1430 }, host], [{ mode: "unknown" }, host],
  ]) {
    const updated = parseRoomServerMessage(JSON.stringify({ t: "roomUpdated", room: { ...room, time } }));
    assert.ok(updated?.t === "roomUpdated");
    assert.deepEqual(updated.room.time, expected);
  }
});

test("room socket parses structure actions and keeps older servers without them", () => {
  const room = { id: "r", code: "ABCDEF", name: "R", visibility: "public", hostPeerId: null, hostName: "", hostCountry: { code: "KR", name: "South Korea" }, playerCount: 1, maxPlayers: 8, allowInteraction: true, allowGuestEdit: false, createdAt: 1 };
  const hello = parseRoomServerMessage(JSON.stringify({
    t: "roomHello",
    peerId: "me",
    room,
    members: [{ peerId: "p2", name: "B", character: "cat", carryingStructure: { kind: "decoration", id: "l1" } }, { peerId: "p3", name: "C", character: "cat", carryingStructure: { kind: "statue", id: "x" } }],
    speakers: [],
    decorations: [{ id: "l1", kind: "lantern", x: 4, y: 4, lit: false, brightness: 1.56 }, { id: "p1", kind: "planter", x: 5, y: 5, lit: false, brightness: 2 }],
    structureActions: true,
    structureDiscard: true,
    structureBuild: true,
    structureEdit: true,
    chairFlip: true,
    blocks: {},
  }));
  assert.ok(hello && hello.t === "roomHello");
  assert.equal(hello.structureActions, true);
  assert.equal(hello.structureDiscard, true);
  assert.equal(hello.structureBuild, true);
  assert.equal(hello.structureEdit, true);
  assert.equal(hello.chairFlip, true);
  assert.deepEqual(hello.members[0].carryingStructure, { kind: "decoration", id: "l1" });
  assert.equal(hello.members[1].carryingStructure, undefined, "unknown structure kinds are dropped");
  assert.deepEqual(hello.decorations, [{ id: "l1", kind: "lantern", x: 4, y: 4, lit: false, brightness: 1.6 }, { id: "p1", kind: "planter", x: 5, y: 5 }], "only lanterns keep light settings");
  const old = parseRoomServerMessage(JSON.stringify({ t: "roomHello", peerId: "me", room, members: [], speakers: [], blocks: {} }));
  assert.ok(old && old.t === "roomHello");
  assert.equal(old.structureActions, undefined, "older servers do not advertise structure actions");
  assert.equal(old.structureDiscard, undefined);
  assert.equal(old.structureBuild, undefined);
  assert.equal(old.structureEdit, undefined);
  assert.equal(old.chairFlip, undefined);

  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "structureHeld", playerId: "p2", kind: "chair", id: "c1" })), { t: "structureHeld", playerId: "p2", kind: "chair", id: "c1" });
  const build = { t: "structureHeld", playerId: "p2", kind: "decoration", id: "l2", built: { id: "l2", kind: "lantern", x: 4, y: 5, ownerKey: "owner", name: "Path light" } };
  assert.deepEqual(parseRoomServerMessage(JSON.stringify(build)), build);
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ ...build, kind: "chair", id: "c2" })), { t: "structureHeld", playerId: "p2", kind: "chair", id: "c2" });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "structureReleased", playerId: "p2", kind: "chair", id: "c1", x: 3, y: 4 })), { t: "structureReleased", playerId: "p2", kind: "chair", id: "c1", x: 3, y: 4 });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "structureReleased", playerId: "p2", kind: "chair", id: "c1", x: "3" })), { t: "structureReleased", playerId: "p2", kind: "chair", id: "c1" });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "structureDenied", kind: "decoration", id: "d1", reason: "occupied" })), { t: "structureDenied", kind: "decoration", id: "d1", reason: "occupied" });
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "structureDenied", kind: "decoration", id: "d1", reason: "weird" })), { t: "structureDenied", kind: "decoration", id: "d1", reason: "unavailable" });
  assert.equal(parseRoomServerMessage(JSON.stringify({ t: "structureHeld", playerId: "p2", kind: "tree", id: "c1" })), null);
  assert.deepEqual(parseRoomServerMessage(JSON.stringify({ t: "watered", playerId: "p2", id: "p1" })), { t: "watered", playerId: "p2", id: "p1" });
  assert.equal(parseRoomServerMessage(JSON.stringify({ t: "watered", id: "p1" })), null);
});

test("saved room summary and room.saved flag parse cleanly", async () => {
  const { parseSavedRoomSummary } = await import("../src/api/roomSocket.ts");
  const { HushClient } = await import("../src/api/client.ts");

  assert.equal(parseSavedRoomSummary(null), null);
  assert.equal(parseSavedRoomSummary({ id: "r1" }), null);
  assert.deepEqual(
    parseSavedRoomSummary({
      id: "r1",
      code: "AB23CD",
      name: "My Sanctuary",
      visibility: "private",
      maxPlayers: 6,
      allowInteraction: false,
      speakerEditAccess: "signed-in",
      time: { mode: "fixed", minutes: 720 },
      updatedAt: "2026-12-15T00:00:00.000Z",
      running: true,
      playerCount: 2,
    }),
    {
      id: "r1",
      code: "AB23CD",
      name: "My Sanctuary",
      visibility: "private",
      maxPlayers: 6,
      allowInteraction: false,
      speakerEditAccess: "signed-in",
      time: { mode: "fixed", minutes: 720 },
      updatedAt: "2026-12-15T00:00:00.000Z",
      running: true,
      playerCount: 2,
    },
  );

  const room = { id: "r", code: "ABCDEF", name: "R", visibility: "public", hostPeerId: null, hostName: "", hostCountry: { code: "KR", name: "South Korea" }, playerCount: 1, maxPlayers: 8, allowInteraction: true, allowGuestEdit: false, createdAt: 1, saved: true };
  const hello = parseRoomServerMessage(JSON.stringify({ t: "roomHello", peerId: "me", room, members: [], speakers: [], blocks: {} }));
  assert.ok(hello && hello.t === "roomHello");
  assert.equal(hello.room.saved, true);
  const updated = parseRoomServerMessage(JSON.stringify({ t: "roomUpdated", room: { ...room, saved: false } }));
  assert.ok(updated && updated.t === "roomUpdated");
  assert.equal(updated.room.saved, false);

  const calls: { path: string; body?: unknown }[] = [];
  const client = new HushClient({
    async send<T>(path: string, body?: unknown): Promise<T> {
      calls.push({ path, body });
      if (path === "/hush-garden/rooms/mine") {
        return { room: { id: "r1", code: "AB23CD", name: "My Sanctuary", visibility: "public", maxPlayers: 8, allowInteraction: true, time: { mode: "host" }, updatedAt: "", running: false, playerCount: 0 } } as T;
      }
      if (path === "/hush-garden/rooms/mine/rename") {
        const nextName = (body as { name?: string })?.name ?? "";
        return { room: { id: "r1", code: "AB23CD", name: nextName, visibility: "public", maxPlayers: 8, allowInteraction: true, time: { mode: "host" }, updatedAt: "2026-12-15T01:00:00.000Z", running: true, playerCount: 1 } } as T;
      }
      if (path === "/hush-garden/rooms/create" || path === "/hush-garden/rooms/mine/open") {
        return {
          room: { ...room, saved: true, time: { mode: "host" } },
          code: "AB23CD",
          ticket: "t1",
          entry: { ticket: "t1", place: "Seoul", name: "Me", user: { id: "u1", name: "Me" }, canChat: true, canEdit: true },
        } as T;
      }
      return { ok: true } as T;
    },
    async forget() {},
    async hasCredentials() { return true; },
  });

  const mine = await client.getMyRoom();
  assert.equal(mine?.code, "AB23CD");
  await client.createRoom({
    coordinates: null,
    name: "My Sanctuary",
    visibility: "public",
    maxPlayers: 8,
    allowInteraction: true,
    saved: true,
    character: "bunny",
  });
  assert.equal((calls[1].body as { saved?: boolean }).saved, true);
  const opened = await client.openMyRoom({ coordinates: null, character: "bunny" });
  assert.equal(opened.room.saved, true);
  const renamed = await client.renameMyRoom("Evening Meadow");
  assert.equal(calls[3].path, "/hush-garden/rooms/mine/rename");
  assert.deepEqual(calls[3].body, { name: "Evening Meadow" });
  assert.equal(renamed.name, "Evening Meadow");
  assert.equal(renamed.running, true);
  await client.deleteMyRoom();
  assert.equal(calls[4].path, "/hush-garden/rooms/mine/delete");
});

test("a room announces kind changes of carried structures", () => {
  assert.deepEqual(
    parseRoomServerMessage(JSON.stringify({ t: "structureKindChanged", playerId: "p1", from: { kind: "chair", id: "c1" }, to: { kind: "decoration", id: "c1" } })),
    { t: "structureKindChanged", playerId: "p1", from: { kind: "chair", id: "c1" }, to: { kind: "decoration", id: "c1" } },
  );
  assert.equal(parseRoomServerMessage(JSON.stringify({ t: "structureKindChanged", playerId: "p1", from: { kind: "chair", id: "c1" } })), null);
  const hello = parseRoomServerMessage(JSON.stringify({
    t: "roomHello", peerId: "me", members: [], speakers: [], structureKindChange: true,
    room: { id: "r", code: "ABC123", name: "Room", hostPeerId: null, hostName: "", hostCountry: { code: "KR", name: "Korea" }, playerCount: 1, maxPlayers: 8 },
  }));
  assert.equal(hello && hello.t === "roomHello" ? hello.structureKindChange : undefined, true);
});

test("stopping a speaker's sound waves rests every ring, and they start again cleanly", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const log: string[] = [];
  const rings = [0, 1, 2].map((index) => ({ send: () => log.push("send" + index), rest: () => log.push("rest" + index) }));
  const stop = startRipples(rings, () => 0.5);
  t.mock.timers.tick(700);
  t.mock.timers.tick(1000);
  stop();
  // 소리가 0이 되면 이미 보낸 물결까지 모두 되돌리고 더 보내지 않는다.
  assert.deepEqual(log, ["send0", "send1", "rest0", "rest1", "rest2"]);
  t.mock.timers.tick(10_000);
  assert.equal(log.length, 5);
  log.length = 0;
  startRipples(rings, () => 0)();
  assert.deepEqual(log, ["rest0", "rest1", "rest2"]);
});
