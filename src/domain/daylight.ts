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
  /** The whole minute after midnight this light belongs to; the sun and moon are placed by it. */
  minutes: number;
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
  return { shade: Math.round(shade * 1000) / 1000, tint: mixHex(fromTint, toTint, t), lanternGlow: Math.round(lanternGlow * 1000) / 1000, minutes: Math.floor(m) };
}

/** The light at `now` using the room clock, the followed zone or the device clock. */
export function daylightNow(now: number, timeZone?: string | null, time?: RoomTime): Daylight {
  return daylightAt(roomMinutesOfDay(now, time, timeZone));
}

/** The test garden's time of day when it opens; it has no clock and changes only with its time slider. */
export const TEST_GARDEN_START_MINUTES = 0;
/** Step of the test garden's time slider, in minutes. */
export const TEST_TIME_STEP = 5;

/** Minutes after midnight as a 24-hour `HH:MM` label. */
export function formatClock(minutes: number): string {
  const m = Math.round(wrapMinutes(minutes));
  return `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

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

/** The sun is up from SUNRISE to SUNSET; the moon is up the rest of the day. Minutes after midnight. */
export const SUNRISE = 6 * 60;
export const SUNSET = 18 * 60 + 30;
/** The sun or the moon at one moment: where it is along its arc. */
export interface SkyBody {
  kind: "sun" | "moon";
  /** 0 at rising on the left, 0.5 at its highest, 1 at setting on the right. */
  progress: number;
  /** Height above its rising line, 0 at rising and setting, 1 at its highest. */
  height: number;
}

/**
 * Which body is up at `minutes` after midnight and where it is: the sun crosses the sky from SUNRISE to SUNSET and the
 * moon from SUNSET to the next SUNRISE, each along a half-sine arc from left to right. There is no fade: a body rises
 * and sets behind the field, which hides it.
 */
export function skyBodyAt(minutes: number): SkyBody {
  const m = wrapMinutes(minutes);
  const sunUp = m >= SUNRISE && m < SUNSET;
  const start = sunUp ? SUNRISE : SUNSET;
  const length = sunUp ? SUNSET - SUNRISE : MINUTES_PER_DAY - (SUNSET - SUNRISE);
  const progress = wrapMinutes(m - start) / length;
  return {
    kind: sunUp ? "sun" : "moon",
    progress: Math.round(progress * 1000) / 1000,
    height: Math.round(Math.sin(Math.PI * progress) * 1000) / 1000,
  };
}

/**
 * The shape of the sun and moon's path, all as shares of half the field's width:
 * - `inset`: how far inside the field's side corners the body rises and sets (0 = at the corners).
 * - `drop`: how far below the corners' line the rising and setting points lie, so the field hides the body there.
 * - `height`: how high the path peaks above the corners' line.
 */
export interface SkyArc {
  inset: number;
  drop: number;
  height: number;
}
export const DEFAULT_SKY_ARC: SkyArc = { inset: 0.25, drop: 0.05, height: 0.6 };
/** Slider ranges for tuning the path in the test garden. */
export const SKY_ARC_LIMITS = { inset: [0, 0.6], drop: [0, 0.3], height: [0.2, 1] } as const;

/**
 * Where a sky body is on its arc, in the scene's world pixels. The field's side corners `rise` and `set` give the
 * centre line and half width `a`. The body moves on the upper half of an ellipse centred `drop·a` below that line,
 * with half width `(1 − inset)·a` and a top `height·a` above the line: it comes up from behind the field a little
 * inside one end, peaks above the middle and goes down behind the field near the other end.
 */
export function skyArcPoint(body: Pick<SkyBody, "progress">, rise: { left: number; top: number }, set: { left: number; top: number }, arc: SkyArc = DEFAULT_SKY_ARC): { left: number; top: number } {
  const cx = (rise.left + set.left) / 2;
  const line = (rise.top + set.top) / 2;
  const a = Math.hypot(set.left - rise.left, set.top - rise.top) / 2;
  const halfWidth = a * (1 - arc.inset);
  const centreY = line + a * arc.drop;
  const halfHeight = a * (arc.height + arc.drop);
  const angle = Math.PI * body.progress;
  return { left: Math.round(cx - halfWidth * Math.cos(angle)), top: Math.round(centreY - halfHeight * Math.sin(angle)) };
}
