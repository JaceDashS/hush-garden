/** The time-of-day tint over the garden, with clear warm pools around lit lanterns. */
import React, { memo } from "react";
import Svg, { Defs, Ellipse, Mask, RadialGradient, Rect, Stop } from "react-native-svg";
import type { Daylight } from "../domain/daylight";

/** A lantern's light pool centre in world pixels (the same space as the scene's ground). */
export interface LightSpot {
  left: number;
  top: number;
}

/** Half width and half height of one lantern's light pool, in world pixels; flattened to lie on the ground. */
export const LIGHT_RX = 124;
export const LIGHT_RY = 86;
/** How much of the night tint a lantern clears at its centre, and how bright its warm glow gets. */
const CLEAR_AT_CENTRE = 0.92;
const WARM_AT_CENTRE = 0.32;

/**
 * Covers `width` x `height` world pixels from `left`/`top` with the daylight tint. Each light clears the tint around
 * it with a soft edge and adds a warm glow, both scaled by `daylight.lanternGlow`, so lanterns light their
 * surroundings at night and leave no trace by day. Renders nothing in plain daylight.
 */
function DaylightLayerBase({ daylight, lights, left, top, width, height }: { daylight: Daylight; lights: readonly LightSpot[]; left: number; top: number; width: number; height: number }) {
  if (daylight.shade <= 0 || width <= 0 || height <= 0) return null;
  const glow = daylight.lanternGlow;
  const lit = glow > 0 ? lights : [];
  return (
    <Svg testID="daylight-layer" pointerEvents="none" width={width} height={height} style={{ position: "absolute", left, top, zIndex: 99000 }}>
      <Defs>
        <RadialGradient id="daylight-clear" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#000000" stopOpacity={CLEAR_AT_CENTRE * glow} />
          <Stop offset="0.55" stopColor="#000000" stopOpacity={CLEAR_AT_CENTRE * glow * 0.7} />
          <Stop offset="1" stopColor="#000000" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="daylight-warm" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#ffd27a" stopOpacity={WARM_AT_CENTRE * glow} />
          <Stop offset="1" stopColor="#ffd27a" stopOpacity={0} />
        </RadialGradient>
        <Mask id="daylight-mask" x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
          <Rect x={0} y={0} width={width} height={height} fill="#ffffff" />
          {lit.map((light, index) => (
            <Ellipse key={index} cx={light.left - left} cy={light.top - top} rx={LIGHT_RX} ry={LIGHT_RY} fill="url(#daylight-clear)" />
          ))}
        </Mask>
      </Defs>
      <Rect testID="daylight-tint" x={0} y={0} width={width} height={height} fill={daylight.tint} opacity={daylight.shade} mask="url(#daylight-mask)" />
      {lit.map((light, index) => (
        <Ellipse key={index} testID="lantern-light" cx={light.left - left} cy={light.top - top} rx={LIGHT_RX} ry={LIGHT_RY} fill="url(#daylight-warm)" />
      ))}
    </Svg>
  );
}

const sameLights = (a: readonly LightSpot[], b: readonly LightSpot[]) =>
  a.length === b.length && a.every((light, i) => light.left === b[i].left && light.top === b[i].top);

/** Re-renders only when the light, the lights or the covered area change, not on every scene frame. */
export const DaylightLayer = memo(DaylightLayerBase, (a, b) =>
  a.daylight.shade === b.daylight.shade && a.daylight.tint === b.daylight.tint && a.daylight.lanternGlow === b.daylight.lanternGlow &&
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height && sameLights(a.lights, b.lights));
