/**
 * How another player's character follows the positions they report: it walks toward the newest one at the sender's
 * own speed, so it starts and stops when they do, hurries when it has fallen behind and jumps over a gap too large
 * to be walking. Speeds are on screen, like step() in world.ts, so every direction looks equally fast.
 */
import { RUN_SPEED } from "./stamina";
import { TACKLE_SPEED } from "./tackle";
import { SCREEN_PX_PER_TILE, WALK_SPEED, toScreen, type Point } from "./world";

export interface RemoteTarget extends Point {
  /** Tiles per second on screen. */
  speed: number;
  /** When the position arrived, in milliseconds. */
  at: number;
}

/** A character this far behind (screen tiles) jumps: a seat, a respawn or a long stall. */
export const SNAP_TILES = 4;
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
 * their last two positions are.
 */
export function remoteTarget(previous: RemoteTarget | undefined, point: Point, now: number, speed?: number): RemoteTarget {
  const estimate = previous ? Math.max(WALK_SPEED, Math.min(TACKLE_SPEED, screenTiles(previous, point) / SEND_SECONDS)) : WALK_SPEED;
  // 同じ位置の再送では、歩いていた速度を保つ。
  const repeated = previous && previous.x === point.x && previous.y === point.y;
  return { x: point.x, y: point.y, speed: speed ?? (repeated ? previous.speed : estimate > RUN_SPEED * 1.2 ? TACKLE_SPEED : estimate), at: now };
}

/** Where the character is `seconds` later. */
export function followStep(position: Point, target: RemoteTarget, seconds: number): { x: number; y: number; snapped: boolean } {
  const gap = screenTiles(position, target);
  if (gap > SNAP_TILES) return { x: target.x, y: target.y, snapped: true };
  const hurry = Math.max(1, Math.min(MAX_CATCH_UP, gap / (target.speed * SLACK_SECONDS)));
  const reach = target.speed * hurry * Math.max(0, seconds);
  if (gap <= reach || gap < 1e-6) return { x: target.x, y: target.y, snapped: false };
  const share = reach / gap;
  return { x: position.x + (target.x - position.x) * share, y: position.y + (target.y - position.y) * share, snapped: false };
}
