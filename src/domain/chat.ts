/** Nearby chat: who receives a message and how strongly the listener's sound reacts to it. */
import { TILE_WIDTH, distance, toScreen, type Point } from "./world";

/** Messages reach characters within this many tiles. */
export const CHAT_RANGE = 10;
export const CHAT_MAX_LENGTH = 200;
/** A speech bubble stays this long. */
export const BUBBLE_MS = 6000;
/** Maximum number of chat messages kept in the on-screen log. */
export const CHAT_LOG_LIMIT = 100;
export const DEFAULT_CHAT_ROWS = 5;
export const MIN_CHAT_ROWS = 2;
export const MAX_CHAT_ROWS = 12;
export const CHAT_ROW_HEIGHT = 22;

export interface ChatEntry {
  id: string;
  senderId: string;
  name: string;
  text: string;
  at: number;
  mine: boolean;
}

/** Snaps a vertical drag delta (`dy < 0` expands upward) to discrete row counts. */
export function snapChatRows(startRows: number, dy: number, rowHeight = CHAT_ROW_HEIGHT, min = MIN_CHAT_ROWS, max = MAX_CHAT_ROWS): number {
  const snapped = startRows + Math.round(-dy / rowHeight);
  return Math.max(min, Math.min(max, snapped));
}

/** Formats an epoch timestamp as local HH:MM. */
export function formatChatTime(at: number): string {
  const date = new Date(at);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Appends a chat entry while keeping at most `limit` most recent messages. */
export function appendChatEntry(log: readonly ChatEntry[], entry: ChatEntry, limit = CHAT_LOG_LIMIT): ChatEntry[] {
  if (limit <= 0) return [];
  const next = [...log, entry];
  return next.length > limit ? next.slice(next.length - limit) : next;
}

export type CueMode = "tone" | "dip" | "off";

/** Trims a message and drops control characters; returns null when nothing is left. */
export function cleanMessage(text: unknown): string | null {
  if (typeof text !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, CHAT_MAX_LENGTH);
  return cleaned || null;
}

export function inChatRange(a: Point, b: Point): boolean {
  return distance(a, b) <= CHAT_RANGE;
}

/** Notification policy for a message already accepted by nearby chat. */
export function shouldNotifyNearbyChat({ mine, enabled, background, testGarden }: {
  mine: boolean;
  enabled: boolean;
  background: boolean;
  testGarden: boolean;
}): boolean {
  return !mine && enabled && (background || testGarden);
}

export interface Cue {
  /** 0 to 1: how far the tone closes (or the volume dips). Closer speakers give a deeper cue. */
  depth: number;
  /** -1 to 1: the side the speaker is on. */
  pan: number;
}

/**
 * The audible hint that someone nearby spoke. The noise keeps its volume and bass; only its brightness
 * shifts for a moment, so the masking does not open up. Returns null when the speaker is out of range.
 */
export function cueFor(listener: Point, talker: Point): Cue | null {
  const tiles = distance(listener, talker);
  if (tiles > CHAT_RANGE) return null;
  const closeness = 1 - tiles / CHAT_RANGE;
  const dx = toScreen(talker).x - toScreen(listener).x;
  const pan = Math.max(-1, Math.min(1, dx / (CHAT_RANGE * (TILE_WIDTH / 2))));
  return { depth: 0.25 + 0.6 * closeness, pan };
}

/** Timing of a cue in seconds: fade in, hold, fade out. */
export const CUE_TIMING = { fade: 0.05, hold: 0.22 } as const;
