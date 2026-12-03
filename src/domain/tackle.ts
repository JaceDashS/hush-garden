import { distance, type Point } from "./world";

export const TACKLE_MS = 280;
export const TACKLE_SPEED = 8;
export const BONK_MS = 420;
export const STUN_MS = 1200;
const TACKLE_RADIUS = 0.7;

/** How long the slide-tackle effect stays on screen: the slide itself, then the dust settling. */
export const TACKLE_EFFECT_MS = 700;

export type ImpactRole = "swing" | "hit" | "tackle" | "knockdown";

/** The body during a slide tackle, for a character facing right. */
export interface SlidePose {
  /** Degrees the body leans back around the feet (negative = head behind). */
  tilt: number;
  /** Pixels the body sinks toward the ground. */
  drop: number;
  /** Pixels the feet lead forward. */
  reach: number;
}

const SLIDE_TILT = -64;
const SLIDE_DROP = 6;
const SLIDE_REACH = 10;

/** The slide-tackle body: leans back over the first 18%, holds while sliding and gets up over the last 15%. */
export function slidePose(elapsedMs: number): SlidePose {
  const t = Math.max(0, Math.min(1, elapsedMs / TACKLE_MS));
  const amount = t < 0.18 ? easeOut(t / 0.18) : t > 0.85 ? 1 - easeOut((t - 0.85) / 0.15) : 1;
  if (amount <= 0) return { tilt: 0, drop: 0, reach: 0 };
  return { tilt: SLIDE_TILT * amount, drop: SLIDE_DROP * amount, reach: SLIDE_REACH * amount };
}

/** One dust puff, in pixels from the character's feet for a character facing right. */
export interface DustPuff {
  x: number;
  y: number;
  radius: number;
  opacity: number;
}

const DUST_EVERY_MS = 40;
const DUST_LIFE_MS = 420;
/** Rough on-screen slide speed in px/ms, so puffs seem to stay on the ground and fall behind the runner. */
const DUST_DRIFT = (TACKLE_SPEED * 36 * 0.7) / 1000;
const STOP_PUFFS = [
  { dx: 8, dy: -2, size: 1.2 },
  { dx: 16, dy: 1, size: 0.9 },
  { dx: 2, dy: 2, size: 1 },
];

/**
 * The dust `elapsedMs` after a tackle starts. While sliding, puffs appear at the feet at a steady rate, fall behind,
 * swell and fade; when the slide stops, a last cloud rises in front of the feet. The same time always gives the same puffs.
 */
export function tackleDust(elapsedMs: number): DustPuff[] {
  const puffs: DustPuff[] = [];
  const moved = (at: number) => Math.min(Math.max(at, 0), TACKLE_MS) * DUST_DRIFT;
  for (let born = 0, index = 0; born < TACKLE_MS; born += DUST_EVERY_MS, index++) {
    const age = elapsedMs - born;
    if (age < 0 || age >= DUST_LIFE_MS) continue;
    const life = age / DUST_LIFE_MS;
    // Fixed per-puff scatter so the trail is uneven but the same on every screen.
    const wobble = ((index * 37) % 11) / 10 - 0.5;
    const size = index % 3 === 1 ? 0.6 : 1 + ((index * 53) % 7) / 14;
    puffs.push({
      x: -4 - (moved(elapsedMs) - moved(born)) - life * (10 + wobble * 12),
      y: 4 + wobble * 7 - life * (10 + wobble * 10),
      radius: (5 + life * 8) * size,
      opacity: fade(life),
    });
  }
  const sinceStop = elapsedMs - TACKLE_MS;
  if (sinceStop >= 0 && sinceStop < DUST_LIFE_MS) {
    const life = sinceStop / DUST_LIFE_MS;
    for (const puff of STOP_PUFFS) {
      puffs.push({
        x: puff.dx + life * puff.dx * 0.8,
        y: 4 + puff.dy - life * 10,
        radius: (7 + life * 9) * puff.size,
        opacity: fade(life),
      });
    }
  }
  return puffs;
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t);
/** Solid for most of a puff's life, then fading out. */
const fade = (life: number) => (life < 0.55 ? 0.95 : 0.95 * (1 - (life - 0.55) / 0.45));

/** Returns the first player in front of the runner and within reach of this step. */
export function tackleTarget<T extends Point>(start: Point, end: Point, players: Iterable<T>): T | undefined {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const length = Math.hypot(dx, dy);
  if (!length) return undefined;
  let nearest: T | undefined;
  let nearestGap = Infinity;
  for (const player of players) {
    const projection = ((player.x - start.x) * dx + (player.y - start.y) * dy) / length;
    if (projection < 0) continue;
    const along = Math.min(projection / length, 1);
    if (distance(player, { x: start.x + dx * along, y: start.y + dy * along }) > TACKLE_RADIUS) continue;
    const gap = distance(start, player);
    if (gap < nearestGap) {
      nearest = player;
      nearestGap = gap;
    }
  }
  return nearest;
}
