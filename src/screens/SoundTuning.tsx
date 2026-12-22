/**
 * Development-only screen to tune NATURE_GAIN_DB by ear. It plays nature sources through the game's own
 * GardenAudio, so the master volume, makeup gain, limiter, distance curve and mix are the ones players hear.
 * App.tsx loads it only when __DEV__ is true, so production bundles do not contain it. Its text is not
 * translated.
 */
import * as Clipboard from "expo-clipboard";
import React, { useEffect, useMemo, useState } from "react";
import { Platform, ScrollView, View } from "react-native";
import type { GardenAudio } from "../audio/engine";
import { GAIN_DB_RANGE, GAIN_DB_STEP, NATURE_GAIN_DB, formatGainTable, normalizeGains, type NatureGains } from "../audio/natureGains";
import { startPatch, usePatchState } from "../audio/patchSession";
import { SOUNDS_URL } from "../config";
import { flatEqualizer } from "../domain/equalizer";
import { DEFAULT_TEMPO, RECORDINGS, TEMPO, defaultRecording, hasTempo } from "../domain/recordings";
import { NATURE_SOURCES, natureSound, type NatureSource, type Speaker } from "../domain/sound";
import { showMessage } from "../toasts";
import { Btn, Card, Chips, DragLockContext, Slider, T, colors } from "../ui";

const STORAGE_KEY = "hush-garden.sound-tuning";
const LISTENER = { x: 10, y: 10 };

const loadGains = (): NatureGains => {
  if (Platform.OS !== "web") return NATURE_GAIN_DB;
  try {
    return normalizeGains(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
  } catch {
    return NATURE_GAIN_DB;
  }
};

export function SoundTuning({ audio, volume, mono, onExit }: { audio: GardenAudio; volume: number; mono: boolean; onExit: () => void }) {
  const patch = usePatchState();
  const [gains, setGains] = useState<NatureGains>(loadGains);
  const [playing, setPlaying] = useState<ReadonlySet<NatureSource>>(new Set());
  const [compare, setCompare] = useState<{ a: NatureSource; b: NatureSource }>({ a: "heartbeat", b: "rain" });
  const [level, setLevel] = useState(0.7);
  const [tiles, setTiles] = useState(2);
  const [recordings, setRecordings] = useState<Partial<Record<NatureSource, string>>>({});
  const [tempo, setTempo] = useState(DEFAULT_TEMPO);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    startPatch(audio, async () => true);
    return () => {
      audio.setSpeakers([]);
      // 画面を出たらコード上の表に戻す。
      audio.setNatureGains(NATURE_GAIN_DB);
      void audio.pause().catch(() => undefined);
    };
  }, [audio]);

  useEffect(() => {
    audio.setNatureGains(gains);
    if (Platform.OS === "web") localStorage.setItem(STORAGE_KEY, JSON.stringify(gains));
  }, [audio, gains]);

  const speakers = useMemo<Speaker[]>(
    () =>
      NATURE_SOURCES.filter((source) => playing.has(source)).map((source) => {
        // 画面上の左右が中央になる位置に置く。
        const offset = tiles / Math.SQRT2;
        const sound = natureSound(source, { level, oscillators: [], eq: flatEqualizer() });
        sound.recording = recordings[source] ?? defaultRecording(source);
        if (hasTempo(source)) sound.tempo = tempo;
        return { id: "tuning-" + source, name: source, x: LISTENER.x + offset, y: LISTENER.y + offset, sound };
      }),
    [playing, level, tiles, recordings, tempo],
  );

  useEffect(() => {
    audio.setListener(LISTENER);
    audio.setSpeakers(speakers);
  }, [audio, speakers]);

  /** Must run inside a press: browsers allow sound only after a user gesture. */
  const play = (next: ReadonlySet<NatureSource>) => {
    audio.setVolume(volume);
    audio.setMono(mono);
    void audio.start().catch(() => undefined);
    setPlaying(next);
  };
  const toggle = (source: NatureSource) => {
    const next = new Set(playing);
    if (!next.delete(source)) next.add(source);
    play(next);
  };
  const onlyA = playing.size === 1 && playing.has(compare.a);
  const switchAB = () => play(new Set([onlyA ? compare.b : compare.a]));
  const copy = () => {
    void Clipboard.setStringAsync(formatGainTable(gains)).then(() => showMessage("Gain table copied"));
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
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Btn variant="primary" title={`Switch A / B (now ${onlyA ? "A: " + compare.a : playing.has(compare.b) && playing.size === 1 ? "B: " + compare.b : "—"})`} onPress={switchAB} disabled={!ready} testID="tuning-switch" />
            <Btn title="Stop all" onPress={() => play(new Set())} testID="tuning-stop" />
          </View>
        </Card>
        {NATURE_SOURCES.map((source) => (
          <Card key={source} style={{ padding: 12, gap: 8 }}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <T size={16} weight="800" style={{ minWidth: 96 }}>{source}</T>
              <Btn small variant={playing.has(source) ? "primary" : "mint"} title={playing.has(source) ? "Stop" : "Play"} onPress={() => toggle(source)} disabled={!ready} testID={"tuning-play-" + source} />
              <Btn small title="Solo" onPress={() => play(new Set([source]))} disabled={!ready} testID={"tuning-solo-" + source} />
              <Btn small variant={compare.a === source ? "mint" : "plain"} title="A" onPress={() => setCompare({ ...compare, a: source })} testID={"tuning-a-" + source} />
              <Btn small variant={compare.b === source ? "mint" : "plain"} title="B" onPress={() => setCompare({ ...compare, b: source })} testID={"tuning-b-" + source} />
            </View>
            <Slider label="Gain" value={gains[source]} min={GAIN_DB_RANGE[0]} max={GAIN_DB_RANGE[1]} accessibilityStep={GAIN_DB_STEP} onChange={(v) => setGains((current) => ({ ...current, [source]: Math.round(v / GAIN_DB_STEP) * GAIN_DB_STEP }))} format={(v) => (v > 0 ? "+" : "") + v.toFixed(1) + " dB"} testID={"tuning-gain-" + source} />
            {RECORDINGS[source].length > 1 && <Chips label="Recording" value={recordings[source] ?? defaultRecording(source)} options={RECORDINGS[source].map((item, i) => ({ value: item.id, label: "Recording " + (i + 1) }))} onChange={(id) => setRecordings((current) => ({ ...current, [source]: id }))} />}
            {hasTempo(source) && <Slider label="Tempo" value={tempo} min={TEMPO[0]} max={TEMPO[1]} onChange={(v) => setTempo(Math.round(v))} />}
          </Card>
        ))}
        <Card title="Values">
          <T size={12} style={{ fontFamily: Platform.OS === "web" ? "monospace" : undefined }}>{formatGainTable(gains)}</T>
          <Btn variant="primary" title="Copy values" onPress={copy} testID="tuning-copy" />
          <Btn title="Reset to the code table" onPress={() => setGains(NATURE_GAIN_DB)} testID="tuning-reset" />
          <Btn title="Back" onPress={onExit} testID="tuning-back" />
        </Card>
      </ScrollView>
    </DragLockContext.Provider>
  );
}
