/**
 * Time of day in the garden: how dark the scene is, its tint, and how strongly lit garden lanterns shine.
 * Pure functions of the clock and room settings, so players in a room share the garden's sky.
 */

/** The device's IANA time zone (e.g. `Asia/Seoul`), or undefined when the runtime cannot tell. */
export function deviceTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

const MINUTES_PER_DAY = 24 * 60;
const wrapMinutes = (minutes: number) => ((minutes % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;

export type RoomTimeSetting = { mode: "host" } | { mode: "fixed" | "running"; minutes: number };
export type RoomTime =
  | { mode: "host" }
  | { mode: "fixed"; minutes: number }
  | { mode: "running"; minutes: number; since: number };

/** Reads the room clock from a server response, using host mode for old or invalid payloads. */
export function readRoomTime(value: unknown): RoomTime {
  if (value && typeof value === "object") {
    const { mode, minutes, since } = value as Record<string, unknown>;
    if (typeof minutes === "number" && Number.isInteger(minutes) && minutes >= 0 && minutes < MINUTES_PER_DAY) {
      if (mode === "fixed") return { mode, minutes };
      if (mode === "running" && typeof since === "number" && Number.isFinite(since)) return { mode, minutes, since };
    }
  }
  return { mode: "host" };
}

/**
 * Minutes since midnight at `now` in `timeZone`. Without a zone, or with one the runtime does not know, the device's
 * own clock is used.
 */
export function minutesOfDay(now: number, timeZone?: string | null): number {
  if (timeZone) {
    try {
      const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date(now));
      const hour = Number(parts.find((part) => part.type === "hour")?.value);
      const minute = Number(parts.find((part) => part.type === "minute")?.value);
      // 일부 런타임은 자정을 24시로 돌려주므로 하루 안으로 접는다.
      if (Number.isFinite(hour) && Number.isFinite(minute)) return wrapMinutes(hour * 60 + minute);
    } catch {
      // Unknown zone: fall through to the device clock.
    }
  }
  const date = new Date(now);
  return date.getHours() * 60 + date.getMinutes();
}

/** Resolves the room's fixed or running time, then falls back to the host or device clock. */
export function roomMinutesOfDay(now: number, time?: RoomTime, hostTimeZone?: string | null): number {
  if (time?.mode === "fixed") return time.minutes;
  if (time?.mode === "running") return wrapMinutes(time.minutes + (now - time.since) / 60_000);
  return minutesOfDay(now, hostTimeZone);
}

/** The light over the garden at one moment. */
export interface Daylight {
  /** Opacity of the tint laid over the garden, 0 (plain day) to about 0.7 (deep night). */
  shade: number;
  /** Tint colour as `#rrggbb`: deep blue at night, warm at dawn and dusk. */
  tint: string;
  /** How strongly lit lanterns light their surroundings, 0 (day, no visible pool) to 1 (night). */
  lanternGlow: number;
}

/** Scales a light pool's size, tint clearing and warm opacity by its strength and the darkness. */
export function lightPool(strength: number, lanternGlow: number) {
  const radiusScale = Math.sqrt(strength);
  return {
    radiusScale,
    clear: Math.min(1, 0.92 * radiusScale) * lanternGlow,
    warm: Math.min(0.6, 0.32 * Math.min(strength, 2) * lanternGlow),
  };
}

/** Key moments of the day as [minute, tint, shade]; values between keys blend linearly and wrap at midnight. */
const KEYS: readonly (readonly [number, string, number])[] = [
  [0, "#0e1533", 0.68],
  [5 * 60, "#0e1533", 0.68],
  [6 * 60, "#3b3a6e", 0.38],
  [7 * 60, "#ff9a6b", 0.16],
  [8 * 60 + 30, "#fff1d0", 0],
  [16 * 60 + 30, "#fff1d0", 0],
  [18 * 60, "#ff8a5c", 0.18],
  [19 * 60, "#5b3f7a", 0.34],
  [20 * 60 + 30, "#0e1533", 0.68],
];
/** The darkest shade in KEYS, where lanterns shine at full strength. */
const NIGHT_SHADE = 0.68;
/** Below this shade lanterns cast no visible pool. */
const GLOW_FROM_SHADE = 0.08;

const hex = (value: string) => [1, 3, 5].map((at) => parseInt(value.slice(at, at + 2), 16));
const mixHex = (a: string, b: string, t: number) =>
  "#" + hex(a).map((channel, i) => Math.round(channel + (hex(b)[i] - channel) * t).toString(16).padStart(2, "0")).join("");

/** The light at `minutes` after midnight (any number; it wraps to one day). */
export function daylightAt(minutes: number): Daylight {
  const m = wrapMinutes(minutes);
  let index = KEYS.length - 1;
  for (let i = 0; i < KEYS.length; i++) if (KEYS[i][0] <= m) index = i;
  const [fromAt, fromTint, fromShade] = KEYS[index];
  const [nextAt, toTint, toShade] = index + 1 < KEYS.length ? KEYS[index + 1] : [MINUTES_PER_DAY, KEYS[0][1], KEYS[0][2]] as const;
  const t = nextAt > fromAt ? (m - fromAt) / (nextAt - fromAt) : 0;
  const shade = fromShade + (toShade - fromShade) * t;
  const lanternGlow = Math.max(0, Math.min(1, (shade - GLOW_FROM_SHADE) / (NIGHT_SHADE - GLOW_FROM_SHADE)));
  return { shade: Math.round(shade * 1000) / 1000, tint: mixHex(fromTint, toTint, t), lanternGlow: Math.round(lanternGlow * 1000) / 1000 };
}

/** The light at `now` using the room clock, the followed zone or the device clock. */
export function daylightNow(now: number, timeZone?: string | null, time?: RoomTime): Daylight {
  return daylightAt(roomMinutesOfDay(now, time, timeZone));
}

/** Fixed times the test garden can preview, in minutes after midnight. */
export const DAY_PREVIEWS = {
  dawn: 6 * 60 + 30,
  noon: 12 * 60,
  dusk: 18 * 60 + 30,
  night: 22 * 60,
} as const;

/** "auto" follows the clock; the others show one of DAY_PREVIEWS. */
export type DayPreview = "auto" | keyof typeof DAY_PREVIEWS;

/** Snaps the covered area to a coarse grid around the camera so walking does not redraw the layer every frame. */
export function coverArea(camera: { left: number; top: number }, view: { width: number; height: number }, zoom: number, grid = 256) {
  const scale = Math.max(zoom, 0.05);
  const width = Math.ceil(view.width / scale / grid) * grid + grid * 2;
  const height = Math.ceil(view.height / scale / grid) * grid + grid * 2;
  const left = Math.floor((camera.left - width / 2) / grid) * grid;
  const top = Math.floor((camera.top - height / 2) / grid) * grid;
  return { left, top, width: width + grid, height: height + grid };
}

/** A campfire at full volume lights like a lantern at this brightness. */
export const CAMPFIRE_MAX_LIGHT = 2;

/**
 * How brightly a campfire speaker lights the night, from its loudness (its loudest part, 0 to 1): silent gives no
 * light and full volume gives CAMPFIRE_MAX_LIGHT, in proportion between.
 */
export function campfireLightStrength(loudness: number): number {
  if (!Number.isFinite(loudness) || loudness <= 0) return 0;
  return Math.round(Math.min(1, loudness) * CAMPFIRE_MAX_LIGHT * 100) / 100;
}
