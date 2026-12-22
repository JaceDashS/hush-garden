/**
 * Development-only screen to tune RECORDING_GAIN_DB by ear. It plays nature recordings through the game's own
 * GardenAudio, so the master volume, makeup gain, limiter, distance curve and mix are the ones players hear.
 * App.tsx loads it only when __DEV__ is true, so production bundles do not contain it. Its text is not
 * translated.
 */
import * as Clipboard from "expo-clipboard";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import { BOOST_CEILING_DB_RANGE, BOOST_CEILING_DB_STEP, BOOST_RELEASE_MS_RANGE, BOOST_RELEASE_MS_STEP, DEFAULT_BOOST_LIMIT, formatBoostLimit, normalizeBoostLimit, type BoostLimit } from "../audio/boostLimiter";
import type { GardenAudio } from "../audio/engine";
import { DEFAULT_RECORDING_BAND, HIGH_PASS_HZ_RANGE, LOW_PASS_HZ_RANGE, RECORDING_HIGH_PASS_HZ, RECORDING_LOW_PASS_HZ, formatCutoffs, normalizeCutoffSetting, type CutoffSetting, type RecordingBand, type RecordingCutoffs } from "../audio/bandLimit";
import { GAIN_DB_RANGE, GAIN_DB_STEP, RECORDING_GAIN_DB, editsOf, formatGainTable, gainDbOf, migrateFullTable, migrateSourceGains, normalizeGains, type RecordingGains } from "../audio/natureGains";
import { startPatch, usePatchState } from "../audio/patchSession";
import { SOUNDS_URL } from "../config";
import { flatEqualizer } from "../domain/equalizer";
import { DEFAULT_TEMPO, RECORDINGS, TEMPO, hasTempo } from "../domain/recordings";
import { NATURE_SOURCES, natureSound, type Speaker } from "../domain/sound";
import { showMessage } from "../toasts";
import { Btn, Card, DragLockContext, Slider, T, colors } from "../ui";

/** コード上の表と違う値だけを保存する */
const STORAGE_KEY = "hush-garden.sound-tuning.edits";
/** リミッターの変更値 */
const LIMIT_STORAGE_KEY = "hush-garden.sound-tuning.limiter";
/** 帯域フィルターの変更値 */
const HIGH_PASS_STORAGE_KEY = "hush-garden.sound-tuning.highpass";
const LOW_PASS_STORAGE_KEY = "hush-garden.sound-tuning.lowpass";
/** 旧版のキー: 全録音の表と音源ごとの表 */
const FULL_STORAGE_KEY = "hush-garden.sound-tuning.recordings";
const SOURCE_STORAGE_KEY = "hush-garden.sound-tuning";
/** A boosted recording is decoded and limited again for a new gain, so the engine waits for the slider to rest. */
const APPLY_DELAY_MS = 300;
const LISTENER = { x: 10, y: 10 };
const TITLE_LENGTH = 44;

/** Every recording with its source, in the order of the screen. */
const ENTRIES = NATURE_SOURCES.flatMap((source) => RECORDINGS[source].map((item) => ({ ...item, source })));

const shorten = (title: string) => (title.length > TITLE_LENGTH ? title.slice(0, TITLE_LENGTH - 1) + "…" : title);
const nameOf = (id: string) => {
  const entry = ENTRIES.find((item) => item.id === id);
  return entry ? `${entry.source} ${id}` : id;
};

const loadGains = (): RecordingGains => {
  if (Platform.OS !== "web") return RECORDING_GAIN_DB;
  try {
    const read = (key: string): unknown => JSON.parse(localStorage.getItem(key) ?? "null");
    const edits = read(STORAGE_KEY);
    if (edits) return normalizeGains(edits);
    const full = read(FULL_STORAGE_KEY);
    return full ? migrateFullTable(full) : migrateSourceGains(read(SOURCE_STORAGE_KEY));
  } catch {
    return RECORDING_GAIN_DB;
  }
};

const loadLimit = (): BoostLimit => {
  if (Platform.OS !== "web") return DEFAULT_BOOST_LIMIT;
  try {
    return normalizeBoostLimit(JSON.parse(localStorage.getItem(LIMIT_STORAGE_KEY) ?? "null"));
  } catch {
    return DEFAULT_BOOST_LIMIT;
  }
};

const HEARTBEAT = RECORDINGS.heartbeat[0].id;
const defaultCutoff = (table: RecordingCutoffs, hz: number): CutoffSetting => ({ enabled: HEARTBEAT in table, hz: table[HEARTBEAT] ?? hz });
const DEFAULT_HIGH_PASS = defaultCutoff(RECORDING_HIGH_PASS_HZ, 35);
const DEFAULT_LOW_PASS = defaultCutoff(RECORDING_LOW_PASS_HZ, 150);
const cutoffTable = ({ enabled, hz }: CutoffSetting): RecordingCutoffs => (enabled ? { [HEARTBEAT]: hz } : {});

const loadCutoff = (key: string, range: readonly [number, number], fallback: CutoffSetting): CutoffSetting => {
  if (Platform.OS !== "web") return fallback;
  try {
    return normalizeCutoffSetting(JSON.parse(localStorage.getItem(key) ?? "null"), range, fallback);
  } catch {
    return fallback;
  }
};

/** 既定値は保存しない */
const storeCutoff = (key: string, value: CutoffSetting, fallback: CutoffSetting) => {
  if (Platform.OS !== "web") return;
  if (value.enabled === fallback.enabled && value.hz === fallback.hz) localStorage.removeItem(key);
  else localStorage.setItem(key, JSON.stringify(value));
};

function CutoffControl({ name, value, range, onChange, testID }: { name: string; value: CutoffSetting; range: readonly [number, number]; onChange: (value: CutoffSetting) => void; testID: string }) {
  return (
    <>
      <Btn small variant={value.enabled ? "primary" : "plain"} title={`${name} ${value.enabled ? "on" : "off"}`} onPress={() => onChange({ ...value, enabled: !value.enabled })} testID={testID + "-toggle"} />
      <Slider label={name + " cutoff"} value={value.hz} min={range[0]} max={range[1]} accessibilityStep={1} onChange={(v) => onChange({ ...value, hz: Math.round(v) })} format={(v) => v + " Hz"} testID={testID} />
    </>
  );
}

export function SoundTuning({ audio, volume, mono, onExit }: { audio: GardenAudio; volume: number; mono: boolean; onExit: () => void }) {
  const patch = usePatchState();
  const [gains, setGains] = useState<RecordingGains>(loadGains);
  const [limit, setLimit] = useState<BoostLimit>(loadLimit);
  const [highPass, setHighPass] = useState(() => loadCutoff(HIGH_PASS_STORAGE_KEY, HIGH_PASS_HZ_RANGE, DEFAULT_HIGH_PASS));
  const [lowPass, setLowPass] = useState(() => loadCutoff(LOW_PASS_STORAGE_KEY, LOW_PASS_HZ_RANGE, DEFAULT_LOW_PASS));
  const band = useMemo<RecordingBand>(() => ({ highPass: cutoffTable(highPass), lowPass: cutoffTable(lowPass) }), [highPass, lowPass]);
  const [playing, setPlaying] = useState<ReadonlySet<string>>(new Set());
  const [compare, setCompare] = useState({ a: RECORDINGS.heartbeat[0].id, b: RECORDINGS.rain[0].id });
  const [level, setLevel] = useState(0.7);
  const [tiles, setTiles] = useState(2);
  const [tempo, setTempo] = useState(DEFAULT_TEMPO);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    startPatch(audio, async () => true);
    return () => {
      audio.setSpeakers([]);
      // 画面を出たらコード上の表に戻す。
      audio.setRecordingGains(RECORDING_GAIN_DB);
      audio.setBoostLimit(DEFAULT_BOOST_LIMIT);
      audio.setRecordingBand(DEFAULT_RECORDING_BAND);
      void audio.pause().catch(() => undefined);
    };
  }, [audio]);

  useEffect(() => {
    const timer = setTimeout(() => audio.setRecordingGains(gains), APPLY_DELAY_MS);
    if (Platform.OS === "web") {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(editsOf(gains)));
      localStorage.removeItem(FULL_STORAGE_KEY);
      localStorage.removeItem(SOURCE_STORAGE_KEY);
    }
    return () => clearTimeout(timer);
  }, [audio, gains]);

  useEffect(() => {
    // ブーストした録音は再デコードになるので、スライダーが止まってから反映する。
    const timer = setTimeout(() => audio.setBoostLimit(limit), APPLY_DELAY_MS);
    if (Platform.OS === "web") {
      // 既定値は保存しないので、コードの値が変われば画面にも反映される。
      if (formatBoostLimit(limit) === formatBoostLimit(DEFAULT_BOOST_LIMIT)) localStorage.removeItem(LIMIT_STORAGE_KEY);
      else localStorage.setItem(LIMIT_STORAGE_KEY, JSON.stringify(limit));
    }
    return () => clearTimeout(timer);
  }, [audio, limit]);

  useEffect(() => {
    const timer = setTimeout(() => audio.setRecordingBand(band), APPLY_DELAY_MS);
    storeCutoff(HIGH_PASS_STORAGE_KEY, highPass, DEFAULT_HIGH_PASS);
    storeCutoff(LOW_PASS_STORAGE_KEY, lowPass, DEFAULT_LOW_PASS);
    return () => clearTimeout(timer);
  }, [audio, band, highPass, lowPass]);

  const speakers = useMemo<Speaker[]>(
    () =>
      ENTRIES.filter((entry) => playing.has(entry.id)).map(({ id, source }) => {
        // 画面上の左右が中央になる位置に置く。
        const offset = tiles / Math.SQRT2;
        const sound = natureSound(source, { level, oscillators: [], eq: flatEqualizer() });
        sound.recording = id;
        if (hasTempo(source)) sound.tempo = tempo;
        return { id: "tuning-" + id, name: id, x: LISTENER.x + offset, y: LISTENER.y + offset, sound };
      }),
    [playing, level, tiles, tempo],
  );

  useEffect(() => {
    audio.setListener(LISTENER);
    audio.setSpeakers(speakers);
  }, [audio, speakers]);

  /** Must run inside a press: browsers allow sound only after a user gesture. */
  const play = (next: ReadonlySet<string>) => {
    audio.setVolume(volume);
    audio.setMono(mono);
    void audio.start().catch(() => undefined);
    setPlaying(next);
  };
  const toggle = (id: string) => {
    const next = new Set(playing);
    if (!next.delete(id)) next.add(id);
    play(next);
  };
  const onlyA = playing.size === 1 && playing.has(compare.a);
  const onlyB = playing.size === 1 && playing.has(compare.b);
  const switchAB = () => play(new Set([onlyA ? compare.b : compare.a]));
  const values = formatGainTable(gains) + "\n\n" + formatBoostLimit(limit) + "\n\n" + formatCutoffs("RECORDING_HIGH_PASS_HZ", band.highPass) + "\n\n" + formatCutoffs("RECORDING_LOW_PASS_HZ", band.lowPass);
  const copy = () => {
    void Clipboard.setStringAsync(values).then(() => showMessage("Values copied"));
  };
  const ready = patch?.phase === "ready";

  return (
    <DragLockContext.Provider value={setDragging}>
      <ScrollView scrollEnabled={!dragging} style={{ flex: 1, backgroundColor: colors.sky }} contentContainerStyle={{ padding: 16, gap: 12, width: "100%", maxWidth: 720, alignSelf: "center" }}>
        <Card title="Sound tuning (development only)">
          <T size={13} tone="muted">{ready ? "Sound files ready." : `Sound files: ${patch?.phase ?? "starting"} (${patch?.doneFiles ?? 0}/${patch?.totalFiles ?? 0}) from ${SOUNDS_URL}`}</T>
          {(patch?.phase === "failed" || patch?.phase === "declined") && <Btn small title="Retry" onPress={() => startPatch(audio, async () => true, true)} testID="tuning-retry" />}
          <Slider label="Speaker volume (Sound tab)" value={level} min={0.05} max={1} onChange={setLevel} format={(v) => Math.round(v * 100) + "%"} />
          <Slider label="Distance in tiles" value={tiles} min={0} max={8} onChange={setTiles} format={(v) => v.toFixed(1)} />
          <T size={12} tone="muted">{`Master volume ${Math.round(volume * 100)}% from your settings.`}</T>
          <T size={12}>{`A: ${nameOf(compare.a)}\nB: ${nameOf(compare.b)}`}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Btn variant="primary" title={`Switch A / B (now ${onlyA ? "A" : onlyB ? "B" : "—"})`} onPress={switchAB} disabled={!ready} testID="tuning-switch" />
            <Btn title="Stop all" onPress={() => play(new Set())} testID="tuning-stop" />
          </View>
        </Card>
        <Card title="Boost limiter" style={{ padding: 12, gap: 8 }}>
          <T size={12} tone="muted">Acts only on recordings above 0 dB. A higher ceiling is louder; a shorter release is louder and rougher.</T>
          <Slider label="Ceiling" value={limit.ceilingDb} min={BOOST_CEILING_DB_RANGE[0]} max={BOOST_CEILING_DB_RANGE[1]} accessibilityStep={BOOST_CEILING_DB_STEP} onChange={(v) => setLimit((current) => ({ ...current, ceilingDb: Math.round(v / BOOST_CEILING_DB_STEP) * BOOST_CEILING_DB_STEP }))} format={(v) => v.toFixed(1) + " dBFS"} testID="tuning-ceiling" />
          <Slider label="Release" value={limit.releaseMs} min={BOOST_RELEASE_MS_RANGE[0]} max={BOOST_RELEASE_MS_RANGE[1]} accessibilityStep={BOOST_RELEASE_MS_STEP} onChange={(v) => setLimit((current) => ({ ...current, releaseMs: Math.round(v / BOOST_RELEASE_MS_STEP) * BOOST_RELEASE_MS_STEP }))} format={(v) => v + " ms"} testID="tuning-release" />
        </Card>
        <Card title="Heartbeat band" style={{ padding: 12, gap: 8 }}>
          <T size={12} tone="muted">High-pass removes sub-bass, low-pass removes the noise above the thump; both act before the boost limiter.</T>
          <CutoffControl name="High-pass" value={highPass} range={HIGH_PASS_HZ_RANGE} onChange={setHighPass} testID="tuning-highpass" />
          <CutoffControl name="Low-pass" value={lowPass} range={LOW_PASS_HZ_RANGE} onChange={setLowPass} testID="tuning-lowpass" />
        </Card>
        {NATURE_SOURCES.map((source) => (
          <Card key={source} title={source} style={{ padding: 12, gap: 8 }}>
            {hasTempo(source) && <Slider label="Tempo" value={tempo} min={TEMPO[0]} max={TEMPO[1]} onChange={(v) => setTempo(Math.round(v))} />}
            {RECORDINGS[source].map(({ id, title }) => (
              <View key={id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.panelEdge, paddingTop: 8 }}>
                <T size={13} weight="700">{`${shorten(title)} (${id})`}</T>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Btn small variant={playing.has(id) ? "primary" : "mint"} title={playing.has(id) ? "Stop" : "Play"} onPress={() => toggle(id)} disabled={!ready} testID={"tuning-play-" + id} />
                  <Btn small title="Solo" onPress={() => play(new Set([id]))} disabled={!ready} testID={"tuning-solo-" + id} />
                  <Btn small variant={compare.a === id ? "mint" : "plain"} title="A" onPress={() => setCompare({ ...compare, a: id })} testID={"tuning-a-" + id} />
                  <Btn small variant={compare.b === id ? "mint" : "plain"} title="B" onPress={() => setCompare({ ...compare, b: id })} testID={"tuning-b-" + id} />
                </View>
                <Slider label="Gain" value={gainDbOf(gains, id)} min={GAIN_DB_RANGE[0]} max={GAIN_DB_RANGE[1]} accessibilityStep={GAIN_DB_STEP} onChange={(v) => setGains((current) => ({ ...current, [id]: Math.round(v / GAIN_DB_STEP) * GAIN_DB_STEP }))} format={(v) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB"} testID={"tuning-gain-" + id} />
              </View>
            ))}
          </Card>
        ))}
        <Card title="Values">
          <T size={12} style={{ fontFamily: Platform.OS === "web" ? "monospace" : undefined }}>{values}</T>
          <Btn variant="primary" title="Copy values" onPress={copy} testID="tuning-copy" />
          <Btn title="Reset to the code table" onPress={() => { setGains(RECORDING_GAIN_DB); setLimit(DEFAULT_BOOST_LIMIT); setHighPass(DEFAULT_HIGH_PASS); setLowPass(DEFAULT_LOW_PASS); }} testID="tuning-reset" />
          <Btn title="Back" onPress={onExit} testID="tuning-back" />
        </Card>
      </ScrollView>
    </DragLockContext.Provider>
  );
}
