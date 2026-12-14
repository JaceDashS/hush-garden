/** The time-of-day tint over the garden, with clear warm pools around light sources. */
import React, { memo, useId } from "react";
import Svg, { Defs, Ellipse, Mask, RadialGradient, Rect, Stop } from "react-native-svg";
import { lightPool, type Daylight } from "../domain/daylight";

/** A light pool's centre in world pixels, its brightness and its glow colour. */
export interface LightSpot {
  left: number;
  top: number;
  strength: number;
  color: string;
}

/** Half width and half height of one lantern's light pool, in world pixels; flattened to lie on the ground. */
export const LIGHT_RX = 124;
export const LIGHT_RY = 86;

/**
 * Covers `width` x `height` world pixels from `left`/`top` with the daylight tint. Each light clears the tint around
 * it with a soft edge and adds a warm glow, both scaled by `daylight.lanternGlow`, so lanterns light their
 * surroundings at night and leave no trace by day. Renders nothing in plain daylight.
 */
function DaylightLayerBase({ daylight, lights, left, top, width, height }: { daylight: Daylight; lights: readonly LightSpot[]; left: number; top: number; width: number; height: number }) {
  const id = `daylight-${useId().replace(/:/g, "")}`;
  if (daylight.shade <= 0 || width <= 0 || height <= 0) return null;
  const glow = daylight.lanternGlow;
  const pools = new Map<string, ReturnType<typeof lightPool> & { id: string; color: string }>();
  const lit = (glow > 0 ? lights : []).map((light) => {
    const key = `${light.strength}/${light.color}`;
    let pool = pools.get(key);
    if (!pool) {
      pool = { ...lightPool(light.strength, glow), id: `${id}-${pools.size}`, color: light.color };
      pools.set(key, pool);
    }
    return {
      cx: light.left - left, cy: light.top - top,
      rx: LIGHT_RX * pool.radiusScale, ry: LIGHT_RY * pool.radiusScale, poolId: pool.id,
    };
  });
  return (
    <Svg testID="daylight-layer" pointerEvents="none" width={width} height={height} style={{ position: "absolute", left, top, zIndex: 99000 }}>
      <Defs>
        {[...pools.values()].map((pool) => (
          <React.Fragment key={pool.id}>
            <RadialGradient id={`${pool.id}-clear`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#000000" stopOpacity={pool.clear} />
              <Stop offset="0.55" stopColor="#000000" stopOpacity={pool.clear * 0.7} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0} />
            </RadialGradient>
            <RadialGradient id={`${pool.id}-warm`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor={pool.color} stopOpacity={pool.warm} />
              <Stop offset="1" stopColor={pool.color} stopOpacity={0} />
            </RadialGradient>
          </React.Fragment>
        ))}
        <Mask id={`${id}-mask`} x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
          <Rect x={0} y={0} width={width} height={height} fill="#ffffff" />
          {lit.map(({ poolId, ...ellipse }, index) => (
            <Ellipse key={index} {...ellipse} fill={`url(#${poolId}-clear)`} />
          ))}
        </Mask>
      </Defs>
      <Rect testID="daylight-tint" x={0} y={0} width={width} height={height} fill={daylight.tint} opacity={daylight.shade} mask={`url(#${id}-mask)`} />
      {lit.map(({ poolId, ...ellipse }, index) => (
        <Ellipse key={index} testID="lantern-light" {...ellipse} fill={`url(#${poolId}-warm)`} />
      ))}
    </Svg>
  );
}

const sameLights = (a: readonly LightSpot[], b: readonly LightSpot[]) =>
  a.length === b.length && a.every((light, i) =>
    light.left === b[i].left && light.top === b[i].top && light.strength === b[i].strength && light.color === b[i].color);

/** Re-renders only when the light, the lights or the covered area change, not on every scene frame. */
export const DaylightLayer = memo(DaylightLayerBase, (a, b) =>
  a.daylight.shade === b.daylight.shade && a.daylight.tint === b.daylight.tint && a.daylight.lanternGlow === b.daylight.lanternGlow &&
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height && sameLights(a.lights, b.lights));
