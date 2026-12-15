/** The time-of-day tint over the garden, with clear warm pools around light sources. */
import React, { memo, useId } from "react";
import { View } from "react-native";
import Svg, { Circle, ClipPath, Defs, Ellipse, Mask, Path, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";
import { lightPool, type Daylight, type SkyBody } from "../domain/daylight";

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

/** A round spot where the tint is cleared, in world pixels: the sun or moon shining through the dark. */
export interface Clearing {
  left: number;
  top: number;
  radius: number;
  /** 0 to 1: how much of the tint is cleared at the centre. */
  amount: number;
  /**
   * The sky above the field as a polygon in world pixels; the clearing is cut to it, so the part of the body hidden
   * behind the field does not brighten the ground.
   */
  sky?: readonly { left: number; top: number }[];
}

/**
 * Covers `width` x `height` world pixels from `left`/`top` with the daylight tint. Each light clears the tint around
 * it with a soft edge and adds a warm glow, both scaled by `daylight.lanternGlow`, so lanterns light their
 * surroundings at night and leave no trace by day. Renders nothing in plain daylight.
 */
function DaylightLayerBase({ daylight, lights, clearings = NO_CLEARINGS, left, top, width, height }: { daylight: Daylight; lights: readonly LightSpot[]; clearings?: readonly Clearing[]; left: number; top: number; width: number; height: number }) {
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
        {clearings.map((spot, index) => (
          <React.Fragment key={`sky-${index}`}>
            <RadialGradient id={`${id}-sky-${index}`} cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#000000" stopOpacity={spot.amount} />
              <Stop offset="0.6" stopColor="#000000" stopOpacity={spot.amount} />
              <Stop offset="1" stopColor="#000000" stopOpacity={0} />
            </RadialGradient>
            {spot.sky && (
              <ClipPath id={`${id}-skyclip-${index}`}>
                <Polygon points={spot.sky.map((p) => `${p.left - left},${p.top - top}`).join(" ")} />
              </ClipPath>
            )}
          </React.Fragment>
        ))}
        <Mask id={`${id}-mask`} x={0} y={0} width={width} height={height} maskUnits="userSpaceOnUse">
          <Rect x={0} y={0} width={width} height={height} fill="#ffffff" />
          {clearings.map((spot, index) => (
            <Circle key={`sky-${index}`} cx={spot.left - left} cy={spot.top - top} r={spot.radius} fill={`url(#${id}-sky-${index})`} clipPath={spot.sky ? `url(#${id}-skyclip-${index})` : undefined} />
          ))}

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

const NO_CLEARINGS: readonly Clearing[] = [];
const sameClearings = (a: readonly Clearing[] = NO_CLEARINGS, b: readonly Clearing[] = NO_CLEARINGS) =>
  a.length === b.length && a.every((spot, i) => spot.left === b[i].left && spot.top === b[i].top && spot.radius === b[i].radius && spot.amount === b[i].amount &&
  (spot.sky ?? []).map((p) => p.left + "," + p.top).join(" ") === (b[i].sky ?? []).map((p) => p.left + "," + p.top).join(" "));

const sameLights = (a: readonly LightSpot[], b: readonly LightSpot[]) =>
  a.length === b.length && a.every((light, i) =>
    light.left === b[i].left && light.top === b[i].top && light.strength === b[i].strength && light.color === b[i].color);

/** Re-renders only when the light, the lights or the covered area change, not on every scene frame. */
export const DaylightLayer = memo(DaylightLayerBase, (a, b) =>
  a.daylight.shade === b.daylight.shade && a.daylight.tint === b.daylight.tint && a.daylight.lanternGlow === b.daylight.lanternGlow &&
  a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height && sameLights(a.lights, b.lights) &&
  sameClearings(a.clearings, b.clearings));

/** Radius of the sun and the moon in world pixels (they zoom with the garden). */
export const SKY_BODY_RADIUS = 34;
/** The tint is cleared this far around the body, so it and its glow stay bright at night. */
export const SKY_CLEAR_RADIUS = SKY_BODY_RADIUS * 1.6;
const INK = "#4a4038";

/**
 * The sun or the moon, centred on `x`/`y` in world pixels. The sun turns orange near the horizon; the moon is a
 * pale disc with a cool glow and two craters. It is drawn behind the field (z-index −1, because on the web a positioned
 * view would otherwise paint over the field's unpositioned SVG), which hides it as it rises and sets.
 */
export function SkyBodyView({ body, x, y }: { body: SkyBody; x: number; y: number }) {
  const size = SKY_BODY_RADIUS * 4;
  const c = size / 2;
  const low = body.kind === "sun" && body.height < 0.3;
  const fill = body.kind === "moon" ? "#fff4cf" : low ? "#ffb066" : "#ffd25e";
  const glow = body.kind === "moon" ? "#e8eeff" : low ? "#ffb066" : "#ffe08a";
  return (
    <View testID={`sky-${body.kind}`} pointerEvents="none" style={{ position: "absolute", left: x - c, top: y - c, width: size, height: size, zIndex: -1 }}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={SKY_BODY_RADIUS * 1.9} fill={glow} opacity={0.28} />
        <Circle cx={c} cy={c} r={SKY_BODY_RADIUS * 1.4} fill={glow} opacity={0.32} />
        <Circle cx={c} cy={c} r={SKY_BODY_RADIUS} fill={fill} stroke={INK} strokeWidth={2.2} />
        {body.kind === "moon" ? (
          <>
            <Circle cx={c - SKY_BODY_RADIUS * 0.33} cy={c - SKY_BODY_RADIUS * 0.25} r={SKY_BODY_RADIUS * 0.22} fill="#efe2b6" />
            <Circle cx={c + SKY_BODY_RADIUS * 0.3} cy={c + SKY_BODY_RADIUS * 0.33} r={SKY_BODY_RADIUS * 0.15} fill="#efe2b6" />
          </>
        ) : (
          <Path d={`M${c - 13} ${c - 5} q3.5 -5 7 0 M${c + 6} ${c - 5} q3.5 -5 7 0 M${c - 8} ${c + 8} q8 7 16 0`} fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" />
        )}
      </Svg>
    </View>
  );
}
