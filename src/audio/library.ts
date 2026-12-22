/**
 * The built nature sound files once they are on the device: what exists (the manifest the platform server hands
 * out with them, see scripts/build-sounds.ts) and decoded audio on demand. Decoded chunks are large (a minute of
 * 44.1 kHz stereo is about 21 MB), so only the most recently used few are kept.
 */
import type { AudioBuffer, AudioContext } from "react-native-audio-api";
import { DEFAULT_BOOST_LIMIT, limitBoost, type BoostLimit } from "./boostLimiter";
import { DEFAULT_RECORDING_BAND, highPass, lowPass, type RecordingBand } from "./bandLimit";

export interface ManifestFile {
  path: string;
  bytes: number;
}

export interface ManifestRecording {
  id: string;
  source: string;
  /** Long recordings come as one-minute chunks; the heartbeat as single beats. */
  kind: "chunks" | "beats";
  chunkSeconds?: number;
  files: ManifestFile[];
}

export interface SoundManifest {
  version: string;
  totalBytes: number;
  recordings: ManifestRecording[];
}

/**
 * Where the files are read from. `source` returns what decodeAudioData takes: the bytes, or on the phone a local
 * file path, which decodes without passing the file through JavaScript.
 */
export interface SoundFiles {
  manifest: SoundManifest;
  source(path: string): Promise<ArrayBuffer | string>;
}

/** Decoded chunks kept at once, across all recordings. */
export const MAX_DECODED_CHUNKS = 4;

export function isManifest(value: unknown): value is SoundManifest {
  const v = value as SoundManifest;
  return !!v && typeof v.version === "string" && typeof v.totalBytes === "number" && Array.isArray(v.recordings) && v.recordings.every((r) => typeof r.id === "string" && Array.isArray(r.files));
}

/** Filters and limits a freshly decoded buffer in place: the band first, so the limiter sees what is left. */
function prepared(buffer: AudioBuffer, id: string, band: RecordingBand, boost: number, limit: BoostLimit): AudioBuffer {
  const high = band.highPass[id];
  const low = band.lowPass[id];
  if (!high && !low && !(boost > 1)) return buffer;
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
  if (high) highPass(channels, high, buffer.sampleRate);
  if (low) lowPass(channels, low, buffer.sampleRate);
  if (boost > 1) limitBoost(channels, boost, buffer.sampleRate, limit);
  return buffer;
}

export class SoundLibrary {
  private chunks = new Map<string, Promise<AudioBuffer>>();
  private beats = new Map<string, Promise<AudioBuffer[]>>();

  constructor(private files: SoundFiles, private maxChunks = MAX_DECODED_CHUNKS, private limit: BoostLimit = DEFAULT_BOOST_LIMIT, private band: RecordingBand = DEFAULT_RECORDING_BAND) {}

  /** Changes how boosted recordings are limited; everything decoded so far is decoded again when next asked for. */
  setBoostLimit(limit: BoostLimit): void {
    this.limit = limit;
    this.forget();
  }

  /** Changes which recordings are band limited, and to what; decoded audio is dropped as above. */
  setBand(band: RecordingBand): void {
    this.band = band;
    this.forget();
  }

  private forget(): void {
    this.chunks.clear();
    this.beats.clear();
  }

  private entry(id: string): ManifestRecording | undefined {
    return this.files.manifest.recordings.find((recording) => recording.id === id);
  }

  /** Whether a recording can be played: it is in the manifest. */
  has(id: string): boolean {
    return !!this.entry(id);
  }

  chunkCount(id: string): number {
    const entry = this.entry(id);
    return entry?.kind === "chunks" ? entry.files.length : 0;
  }

  /**
   * One decoded chunk of a long recording. Least recently used chunks are forgotten beyond the limit. `boost` is
   * the linear level trim the chunk will play with; above 1 its peaks are limited for it.
   */
  chunk(context: AudioContext, id: string, index: number, boost = 1): Promise<AudioBuffer> {
    const entry = this.entry(id);
    const file = entry?.files[index];
    if (!entry || !file) return Promise.reject(new Error("no chunk " + index + " of " + id));
    const key = file.path + "@" + boost;
    const cached = this.chunks.get(key);
    if (cached) {
      // Move to the end: most recently used.
      this.chunks.delete(key);
      this.chunks.set(key, cached);
      return cached;
    }
    const decoded = this.files.source(file.path).then((input) => context.decodeAudioData(input as ArrayBuffer)).then((buffer) => prepared(buffer, id, this.band, boost, this.limit));
    decoded.catch(() => this.chunks.delete(key));
    this.chunks.set(key, decoded);
    while (this.chunks.size > this.maxChunks) this.chunks.delete(this.chunks.keys().next().value as string);
    return decoded;
  }

  /** All single beats of a beat recording, decoded once per boost and kept (they are small). */
  beatBuffers(context: AudioContext, id: string, boost = 1): Promise<AudioBuffer[]> {
    const entry = this.entry(id);
    if (!entry || entry.kind !== "beats") return Promise.reject(new Error("no beats for " + id));
    const key = id + "@" + boost;
    let decoded = this.beats.get(key);
    if (!decoded) {
      decoded = Promise.all(entry.files.map((file) => this.files.source(file.path).then((input) => context.decodeAudioData(input as ArrayBuffer)).then((buffer) => prepared(buffer, id, this.band, boost, this.limit))));
      decoded.catch(() => this.beats.delete(key));
      this.beats.set(key, decoded);
    }
    return decoded;
  }
}
