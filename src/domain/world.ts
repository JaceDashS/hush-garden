/** Garden geometry: a square tile grid drawn in quarter view. Positions are in tile units. */

export interface Point {
  x: number;
  y: number;
}

/** Tiles per side of the garden. */
export const GARDEN_SIZE = 24;
/** On-screen size of one tile diamond in logical pixels. */
export const TILE_WIDTH = 72;
export const TILE_HEIGHT = 36;
/** Walking speed in tiles per second. */
export const WALK_SPEED = 3.2;
/** Closest distance a character keeps from the garden edge. */
const EDGE_MARGIN = 0.35;

/** Projects a garden position to quarter-view screen coordinates (origin at the top corner of the garden). */
export function toScreen(point: Point): Point {
  return { x: (point.x - point.y) * (TILE_WIDTH / 2), y: (point.x + point.y) * (TILE_HEIGHT / 2) };
}

/** Inverse of toScreen. */
export function toGarden(screen: Point): Point {
  const a = screen.x / (TILE_WIDTH / 2);
  const b = screen.y / (TILE_HEIGHT / 2);
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

/** Keeps a position inside the garden. */
export function clampToGarden(point: Point): Point {
  const max = GARDEN_SIZE - EDGE_MARGIN;
  return { x: Math.min(max, Math.max(EDGE_MARGIN, point.x)), y: Math.min(max, Math.max(EDGE_MARGIN, point.y)) };
}

/** Screen pixels a character covers per tile of speed, in every screen direction (one tile of left-right travel). */
export const SCREEN_PX_PER_TILE = TILE_WIDTH / Math.SQRT2;

/**
 * Moves a character for `seconds` at `speed` tiles/sec. `input` is a screen direction (x right, y down) from the
 * keyboard or joystick, with length up to 1; the character walks/runs the matching way on screen.
 * The speed is the same on screen in every direction: a tile diamond is half as tall as it is wide, so moving up or
 * down the screen crosses twice as many tiles as moving left or right in the same time.
 */
export function step(position: Point, input: Point, seconds: number, speed = WALK_SPEED): Point {
  const length = Math.hypot(input.x, input.y);
  if (length < 0.05 || seconds <= 0) return position;
  // A half-pushed joystick walks slower.
  const pixels = (speed * Math.min(seconds, 0.1) * SCREEN_PX_PER_TILE * Math.min(1, length)) / length;
  const garden = toGarden({ x: input.x * pixels, y: input.y * pixels });
  return clampToGarden({ x: position.x + garden.x, y: position.y + garden.y });
}

const MOVEMENT_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "Shift"]);

/** Tracks a movement press by its physical key, preserving the direction chosen on keydown. */
export function updateMovementKey(
  pressed: Map<string, string>,
  event: Pick<KeyboardEvent, "code" | "key" | "repeat">,
  down: boolean,
): boolean {
  const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const physicalKey = event.code && event.code !== "Unidentified" ? event.code : key;
  if (!down) return pressed.delete(physicalKey);
  if (event.repeat || !MOVEMENT_KEYS.has(key) || pressed.has(physicalKey)) return false;
  pressed.set(physicalKey, key);
  return true;
}

/** Combines pressed arrow or WASD keys into a screen direction. */
export function keysToInput(keys: ReadonlySet<string>): Point {
  const has = (...names: string[]) => names.some((name) => keys.has(name));
  const x = (has("ArrowRight", "d", "D") ? 1 : 0) - (has("ArrowLeft", "a", "A") ? 1 : 0);
  const y = (has("ArrowDown", "s", "S") ? 1 : 0) - (has("ArrowUp", "w", "W") ? 1 : 0);
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

/** Below this share of the joystick radius the character stands still. */
export const JOYSTICK_DEAD_ZONE = 0.15;
/** From this share of the joystick radius outward the character runs; between the two it walks. */
export const JOYSTICK_RUN_ZONE = 0.65;

/** What the knob asks for: standing, walking (a little pull) or running (a long pull). */
export type StickStage = "idle" | "walk" | "run";

export function stickStage(dx: number, dy: number, radius: number): StickStage {
  const share = Math.hypot(dx, dy) / radius;
  return share < JOYSTICK_DEAD_ZONE ? "idle" : share < JOYSTICK_RUN_ZONE ? "walk" : "run";
}

/**
 * Joystick knob offset in pixels to a screen direction; inside the dead zone the character stands still. In the
 * walk zone the speed grows with the pull and reaches full walking speed at the run zone; beyond it stays full.
 */
export function joystickToInput(dx: number, dy: number, radius: number): Point {
  const length = Math.hypot(dx, dy);
  if (length < radius * JOYSTICK_DEAD_ZONE) return { x: 0, y: 0 };
  const scale = Math.min(1, length / (radius * JOYSTICK_RUN_ZONE)) / length;
  return { x: dx * scale, y: dy * scale };
}

/** How far back from release to look for a joystick flick. */
export const FLICK_MS = 250;
const FLICK_OUTWARD_PULL = 0.2;
const FLICK_MIN_RADIUS_SHARE = 0.95;
const FLICK_MIN_RADII_PER_SECOND = 4;
const FLICK_INWARD_TOLERANCE = 0.08;

/** Allowed tackle start distances as shares of the joystick radius. */
export const TACKLE_START_MIN = 0;
export const TACKLE_START_MAX = 2;
export const TACKLE_START_STEP = 0.05;
export const TACKLE_START_DEFAULT = 1.2;

/** Recent raw joystick offsets, including the last known position before the window. */
export type StickTrack = readonly (Point & { arrivedAt: number; at: number })[];

/** Records the start, move or release offset and keeps one baseline for a stick held still. */
export function trackStick(track: StickTrack, dx: number, dy: number, now: number): StickTrack {
  const last = track.at(-1);
  // A stationary release is an observation, not another push. Preserve when motion ended.
  if (last && last.x === dx && last.y === dy) {
    return [...track.slice(0, -1), { ...last, at: now }];
  }
  const firstRecent = track.findIndex((point) => now - point.at <= FLICK_MS);
  const baseline = firstRecent < 0 ? Math.max(0, track.length - 1) : Math.max(0, firstRecent - 1);
  return [...track.slice(baseline), { x: dx, y: dy, arrivedAt: now, at: now }];
}

/** Returns the release direction after a fast outward push starting at or beyond the given share of the radius. */
export function flickDirection(track: StickTrack, radius: number, now: number, startShare = TACKLE_START_DEFAULT): Point | null {
  const release = track.at(-1);
  if (!release || now - release.arrivedAt > FLICK_MS) return null;
  const length = Math.hypot(release.x, release.y);
  if (length < radius * FLICK_MIN_RADIUS_SHARE) return null;
  let flick = false;
  for (const point of track.slice(0, -1)) {
    const pull = Math.hypot(point.x, point.y);
    if (pull - length > radius * FLICK_INWARD_TOLERANCE) return null;
    const elapsed = Math.max(1, release.arrivedAt - point.at);
    const gain = length - pull;
    flick ||= pull >= radius * startShare
      && elapsed <= FLICK_MS && gain >= radius * FLICK_OUTWARD_PULL
      && gain * 1000 >= radius * FLICK_MIN_RADII_PER_SECOND * elapsed;
  }
  return flick ? { x: release.x / length, y: release.y / length } : null;
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export const MIN_ZOOM = 0.45;
export const MAX_ZOOM = 2.2;

/** Updates camera zoom from a wheel delta, clamped between MIN_ZOOM and MAX_ZOOM. */
export function nextZoom(current: number, deltaY: number): number {
  if (deltaY === 0) return current;
  const factor = deltaY < 0 ? 1.1 : 1 / 1.1;
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(current * factor * 1000) / 1000));
}

/** 키보드 확대·축소 키 코드를 휠 deltaY 부호로 바꾼다. 해당하지 않으면 0을 돌려준다. */
export function zoomDeltaFromKey(code: string): number {
  if (code === "Minus") return 1;
  if (code === "Equal") return -1;
  return 0;
}
