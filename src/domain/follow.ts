/**
 * How another player's character follows the positions they report: it walks toward the newest one at the sender's
 * own speed, so it starts and stops when they do, hurries when it has fallen behind and jumps over a gap too large
 * to be walking. Speeds are on screen, like step() in world.ts, so every direction looks equally fast.
 */
import { RUN_SPEED } from "./stamina";
import { TACKLE_SPEED } from "./tackle";
import { SCREEN_PX_PER_TILE, WALK_SPEED, clampToGarden, toScreen, type Point } from "./world";

export interface RemoteTarget extends Point {
  /** Tiles per second on screen. */
  speed: number;
  /** When the position arrived, in milliseconds. */
  at: number;
  /** Which way the walk goes: garden tiles per screen tile walked. */
  heading?: Point;
  /** The sender was walking and has not said otherwise, so the walk goes a little past this position. */
  walking?: boolean;
  /** The sender has stopped here. */
  stop?: boolean;
}

/** A character this far behind (screen tiles) jumps: a seat, a respawn or a long stall. */
export const SNAP_TILES = 4;
/**
 * How long a walking character goes on past the newest position: one send interval and a little for jitter. It is also
 * the most a watcher can see a character pass a spot where it stopped or turned.
 */
export const LEAD_SECONDS = 0.07;
/** A position farther than this many seconds of walking from the one before says nothing about the direction. */
const HEADING_SECONDS = 0.25;
/** A character this close (screen tiles) to the line past its target is on it. */
const LINE_TILES = 0.05;
/** A character waiting at its target this long has stopped; shorter waits keep the walking animation going. */
export const FOLLOW_IDLE_MS = 150;
/** 追いつきの開始(秒分の距離)と上限倍率 */
const SLACK_SECONDS = 0.1;
const MAX_CATCH_UP = 3;
/** 速度を送らない旧版の送信間隔の実測値(秒)。旧版は 60 ms 間隔なので、今の間隔を変えても変えない。 */
const SEND_SECONDS = 0.064;

/** Distance in screen tiles, the unit of the walking speeds. */
export function screenTiles(a: Point, b: Point): number {
  const from = toScreen(a);
  const to = toScreen(b);
  return Math.hypot(to.x - from.x, to.y - from.y) / SCREEN_PX_PER_TILE;
}

/**
 * The target for a reported position. Senders from before the speed was sent get it estimated from how far apart
 * their last two positions are, and are not walked past them. `from` is where the character is drawn, for the first
 * position of a walk.
 */
export function remoteTarget(previous: RemoteTarget | undefined, point: Point, now: number, speed?: number, stop?: boolean, from?: Point): RemoteTarget {
  const estimate = previous ? Math.max(WALK_SPEED, Math.min(TACKLE_SPEED, screenTiles(previous, point) / SEND_SECONDS)) : WALK_SPEED;
  // 同じ位置の再送では、歩いていた速度を保つ。
  const repeated = previous && previous.x === point.x && previous.y === point.y;
  const target: RemoteTarget = { x: point.x, y: point.y, speed: speed ?? (repeated ? previous.speed : estimate > RUN_SPEED * 1.2 ? TACKLE_SPEED : estimate), at: now };
  if (speed === undefined) return target;
  if (stop) target.stop = true;
  const origin = previous ?? from;
  const travelled = origin ? screenTiles(origin, point) : 0;
  if (stop || repeated || !origin || travelled < 1e-6 || travelled > speed * HEADING_SECONDS) return target;
  target.heading = { x: (point.x - origin.x) / travelled, y: (point.y - origin.y) / travelled };
  // タックルは決まった距離で止まるので、先へは進めない。
  target.walking = speed <= RUN_SPEED;
  return target;
}

/** The same target for a character that has to stay where it was reported: knocked down, or busy with an action. */
export function held(target: RemoteTarget): RemoteTarget {
  return { ...target, walking: false };
}

function toward(position: Point, goal: Point, reach: number): Point {
  const gap = screenTiles(position, goal);
  if (gap <= reach || gap < 1e-6) return { x: goal.x, y: goal.y };
  const share = reach / gap;
  return { x: position.x + (goal.x - position.x) * share, y: position.y + (goal.y - position.y) * share };
}

/** Where the character is `seconds` later. */
export function followStep(position: Point, target: RemoteTarget, seconds: number): { x: number; y: number; snapped: boolean } {
  const gap = screenTiles(position, target);
  if (gap > SNAP_TILES) return { x: target.x, y: target.y, snapped: true };
  const hurry = Math.max(1, Math.min(MAX_CATCH_UP, gap / (target.speed * SLACK_SECONDS)));
  const reach = target.speed * hurry * Math.max(0, seconds);
  const straight = { ...toward(position, target, reach), snapped: false };
  if (!target.walking || !target.heading) return straight;
  const lead = target.speed * LEAD_SECONDS;
  const limit = clampToGarden({ x: target.x + target.heading.x * lead, y: target.y + target.heading.y * lead });
  const length = screenTiles(target, limit);
  if (length < 1e-6) return straight;
  const origin = toScreen(target);
  const end = toScreen(limit);
  const here = toScreen(position);
  const along = ((here.x - origin.x) * (end.x - origin.x) + (here.y - origin.y) * (end.y - origin.y)) / (length * SCREEN_PX_PER_TILE) ** 2;
  const onLine = { x: target.x + (limit.x - target.x) * along, y: target.y + (limit.y - target.y) * along };
  // 目標を過ぎて先の線上にいるときは、後戻りせずに進むだけ。
  if (along >= -1e-6 && screenTiles(position, onLine) <= LINE_TILES) {
    if (along >= 1) return { x: position.x, y: position.y, snapped: false };
    return { ...toward(position, limit, target.speed * Math.max(0, seconds)), snapped: false };
  }
  return reach > gap ? { ...toward(target, limit, reach - gap), snapped: false } : straight;
}
