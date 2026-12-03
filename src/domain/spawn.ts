/** Spawning into the garden: a character drifts down under a parachute and lands. */

/** Whole parachute effect, from the top of the sky to the folded canopy. */
export const PARACHUTE_MS = 1800;
/** Part of the effect spent falling; the rest folds the canopy on the ground. */
export const PARACHUTE_FALL_SHARE = 0.78;
/** Time until the character lands and can move. */
export const PARACHUTE_LAND_MS = PARACHUTE_MS * PARACHUTE_FALL_SHARE;
/** Pixels above the ground where the fall starts. */
export const PARACHUTE_HEIGHT = 260;
/**
 * Players already in the garden when I arrive are standing, not falling: only players that appear later than this
 * after my own spawn drop in.
 */
export const LATE_JOIN_MS = 1500;

const SWAY_DEG = 9;
const SWAY_PERIOD_MS = 620;

export interface ParachuteFrame {
  /** Pixels the character is above the ground. */
  height: number;
  /** Degrees the character swings under the canopy. */
  sway: number;
  /** Canopy height as a share of the open canopy: 1 while falling, shrinking to 0 as it folds. */
  canopy: number;
  /** Canopy opacity. */
  opacity: number;
  landed: boolean;
}

/** The parachute `elapsedMs` after a spawn, or null once the effect is over. The same time always gives the same frame. */
export function parachuteAt(elapsedMs: number): ParachuteFrame | null {
  const elapsed = Math.max(0, elapsedMs);
  if (elapsed >= PARACHUTE_MS) return null;
  if (elapsed < PARACHUTE_LAND_MS) {
    const t = elapsed / PARACHUTE_LAND_MS;
    // Slows down near the ground, like a canopy catching the air.
    const height = PARACHUTE_HEIGHT * Math.pow(1 - t, 1.6);
    const sway = SWAY_DEG * (1 - t) * Math.sin((elapsed / SWAY_PERIOD_MS) * Math.PI * 2);
    return { height, sway, canopy: 1, opacity: 1, landed: false };
  }
  const fold = (elapsed - PARACHUTE_LAND_MS) / (PARACHUTE_MS - PARACHUTE_LAND_MS);
  return { height: 0, sway: 0, canopy: Math.max(0, 1 - fold), opacity: Math.max(0, 1 - fold * fold), landed: true };
}
