/**
 * The garden objects of the nature sources. Each is drawn in the same 60 × 76 box as a speaker, standing on the
 * same point, so the scene, carrying and the make and discard animations treat them alike. Each object moves on
 * its own: moving parts are animated views laid over a still picture, and every loop starts at a random moment
 * so two equal objects do not move in step. `still` keeps an object in its resting pose (the sound picker).
 */
import React, { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { GardenSvg } from "./GardenSvg";
import { Circle, Ellipse, G, Line, Path, Rect } from "react-native-svg";
import { beatPeriodMs, natureIntensity, seaWave, type NatureSource } from "../domain/sound";

const W = 60;
const H = 76;
const INK = "#4a4038";

/** Colour of the sound waves each nature source sends out over the ground. */
export const NATURE_TINT: Record<NatureSource, string> = {
  rain: "#5b9fd6",
  stream: "#3fb0c9",
  waterfall: "#3a86cf",
  reeds: "#9aab45",
  airplane: "#8c9bb0",
  campfire: "#f07f2f",
  waves: "#2496bf",
  cafe: "#9a6a43",
  train: "#d5545a",
  heartbeat: "#e9728f",
};

/**
 * One shared frame clock drives every nature object's motion. Each moving part keeps a phase (0 to 1) that advances by
 * the time since the last frame divided by its current period, read fresh every frame. A volume change therefore
 * changes speed and range at once while the phase carries on: nothing restarts, jumps or pauses.
 */
type Driver = { value: Animated.Value; phase: number; period: { current: number }; still: { current: boolean }; swing: boolean };
const drivers = new Set<Driver>();
let lastFrame = 0;
let frameId: number | null = null;

function tick(now: number) {
  const dt = lastFrame ? Math.min(100, now - lastFrame) : 0;
  lastFrame = now;
  for (const driver of drivers) {
    if (driver.still.current || driver.period.current <= 0) continue;
    driver.phase = (driver.phase + dt / driver.period.current) % 1;
    driver.value.setValue(driver.swing ? 0.5 + 0.5 * Math.sin(2 * Math.PI * driver.phase) : driver.phase);
  }
  frameId = drivers.size ? requestAnimationFrame(tick) : null;
  if (frameId === null) lastFrame = 0;
}

function useDriver(ms: number, still: boolean, swing: boolean): Animated.Value {
  const value = useRef(new Animated.Value(swing ? 0.5 : 0)).current;
  const period = useRef(ms);
  const stillRef = useRef(still);
  // 주기와 정지 여부는 렌더마다 바로 갱신되고, 다음 프레임부터 그대로 반영된다.
  period.current = ms;
  stillRef.current = still;
  useEffect(() => {
    // 처음 위치만 무작위로 정해 같은 물건끼리 함께 움직이지 않게 한다.
    const driver: Driver = { value, phase: Math.random(), period, still: stillRef, swing };
    drivers.add(driver);
    if (frameId === null) frameId = requestAnimationFrame(tick);
    return () => {
      drivers.delete(driver);
    };
  }, [swing, value]);
  return value;
}

/** A value that runs from 0 to 1 again and again, once every `ms`; `still` holds it where it is. */
function useLoop(ms: number, still: boolean): Animated.Value {
  return useDriver(ms, still, false);
}

/** A value that swings smoothly between 0 and 1 around 0.5 (the resting pose), once every `ms`; `still` holds it. */
function useSwing(ms: number, still: boolean): Animated.Value {
  return useDriver(ms, still, true);
}

const range = (value: Animated.Value, inputRange: number[], outputRange: number[]) => value.interpolate({ inputRange, outputRange });
const swing = (value: Animated.Value, from: number, to: number) => range(value, [0, 1], [from, to]);
const deg = (value: Animated.Value, amount: number) => value.interpolate({ inputRange: [0, 1], outputRange: [-amount + "deg", amount + "deg"] });

/** A part of a picture drawn in its own view at (x, y), so it can move; `origin` is the point it turns around. */
function Part({ x, y, w, h, style, origin, children }: { x: number; y: number; w: number; h: number; style?: object; origin?: string; children: React.ReactNode }) {
  return (
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: x, top: y, width: w, height: h }, origin ? { transformOrigin: origin } : null, style]}>
      <GardenSvg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        {children}
      </GardenSvg>
    </Animated.View>
  );
}

function Shadow({ rx = 20 }: { rx?: number }) {
  return <Ellipse cx={30} cy={70} rx={rx} ry={5} fill="rgba(74,64,56,0.18)" />;
}

/** Two dot eyes and a smile, for the objects that have a face. */
function Face({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <G>
      <Circle cx={x - 4.5 * size} cy={y} r={1.7 * size} fill={INK} />
      <Circle cx={x + 4.5 * size} cy={y} r={1.7 * size} fill={INK} />
      <Path d={`M${x - 2.5 * size} ${y + 3 * size} q${2.5 * size} ${2.6 * size} ${5 * size} 0`} stroke={INK} strokeWidth={1.5} fill="none" strokeLinecap="round" />
      <Ellipse cx={x - 7.5 * size} cy={y + 3 * size} rx={2} ry={1.3} fill="#ff9eb5" />
      <Ellipse cx={x + 7.5 * size} cy={y + 3 * size} rx={2} ry={1.3} fill="#ff9eb5" />
    </G>
  );
}

/**
 * `intensity` is how loud the source's own sound is (0 to 1, in tenths). Every object shows it: 0 stops it (no rain,
 * no falling water, still reeds and pond, parked airplane, a put-out fire with one line of smoke, calm sea, cold
 * coffee, a still train and heart), 1 is its fullest motion.
 */
type ArtProps = { still: boolean; shadow: boolean; intensity: number; tempo?: number };
/** Linear blend from `quiet` at intensity 0 to `loud` at 1. */
const by = (intensity: number, quiet: number, loud: number) => quiet + (loud - quiet) * intensity;

/** Drop slots under the cloud, in the order they start falling as the rain gets louder. */
const RAIN_DROPS = [29, 17, 41, 23, 35, 11];

function Rain({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 빗방울이 늘고 빨리 떨어진다. 0이면 비가 오지 않는다.
  const count = still ? 3 : Math.round(RAIN_DROPS.length * intensity);
  const fall = Math.round(by(intensity, 1500, 850));
  const drops = [useLoop(fall, still), useLoop(fall + 200, still), useLoop(fall + 100, still), useLoop(fall + 150, still), useLoop(fall + 50, still), useLoop(fall + 250, still)];
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={18} />}
        <Ellipse cx={30} cy={66} rx={16} ry={4} fill="#bfe1f5" stroke={INK} strokeWidth={1.5} />
        <Path d="M10 32 a9 9 0 0 1 4 -16 a12 12 0 0 1 22 -6 a10 10 0 0 1 14 12 a7 7 0 0 1 -2 10 z" fill="#eaf4fb" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        <Face x={30} y={21} size={0.9} />
      </GardenSvg>
      {RAIN_DROPS.slice(0, count).map((x, index) => (
        <Part key={x} x={x - 3} y={34} w={6} h={9} style={{ opacity: range(drops[index], [0, 0.1, 0.8, 1], still ? [1, 1, 1, 1] : [0, 1, 1, 0]), transform: [{ translateY: swing(drops[index], (index % 3) * 6 - 2, 24) }] }}>
          <Path d="M3 0 q3 5 3 6 a3 3 0 0 1 -6 0 q0 -1 3 -6 z" fill={NATURE_TINT.rain} />
        </Part>
      ))}
    </>
  );
}

function Stream({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 물결이 빠르고 많아진다. 0이면 물결 없는 잔잔한 웅덩이가 된다.
  const calm = !still && intensity <= 0;
  const flow = useLoop(Math.round(by(intensity, 2600, 700)), still || calm);
  const ripples = still ? 1 : by(intensity, 0.35, 1);
  const second = !still && intensity >= 0.5;
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={24} />}
        <Path d="M4 60 q8 -20 26 -18 q20 2 26 18 q-26 12 -52 0 z" fill="#a5dd9b" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
        <Path d="M8 58 q10 -10 22 -9 q14 1 22 9 q-22 7 -44 0 z" fill="#8fd0e8" stroke={INK} strokeWidth={1.5} />
        <Ellipse cx={10} cy={52} rx={6} ry={4} fill="#c9c2b8" stroke={INK} strokeWidth={1.8} />
        <Ellipse cx={50} cy={53} rx={5} ry={3.5} fill="#c9c2b8" stroke={INK} strokeWidth={1.8} />
        <Ellipse cx={44} cy={44} rx={4} ry={3} fill="#d8d2c8" stroke={INK} strokeWidth={1.5} />
        <Path d="M22 40 v-10 M22 32 l-4 -4 M22 34 l4 -3" stroke="#5fb893" strokeWidth={2} strokeLinecap="round" />
      </GardenSvg>
      {!calm && (
        <View pointerEvents="none" style={{ position: "absolute", left: 12, top: 50, width: 36, height: 10, overflow: "hidden", borderRadius: 5, opacity: ripples }}>
          <Part x={0} y={0} w={72} h={10} style={{ transform: [{ translateX: swing(flow, -24, 0) }] }}>
            {[0, 24, 48].map((x) => (
              <Path key={x} d={`M${x + 2} 6 q4 -4 8 0 q4 4 8 0`} stroke="#ffffff" strokeWidth={1.8} fill="none" strokeLinecap="round" />
            ))}
            {second && [12, 36, 60].map((x) => (
              <Path key={`b${x}`} d={`M${x + 2} 3 q3 -2.5 6 0 q3 2.5 6 0`} stroke="#ffffff" strokeWidth={1.3} fill="none" strokeLinecap="round" />
            ))}
          </Part>
        </View>
      )}
    </>
  );
}

function Waterfall({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 물줄기가 넓어진다. 0에 가까워질수록 좁아지다가 0이면 물이 떨어지지 않는다.
  const width = still ? 1 : intensity;
  const flowing = width > 0;
  const fall = useLoop(700, still || !flowing);
  const foam = useSwing(1600, still || !flowing);
  const column = 16 * width;
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={22} />}
        <Path d="M8 58 q-2 -40 10 -50 q12 -6 24 0 q12 10 10 50 z" fill="#b9b2a8" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        <Path d="M14 22 q4 -4 8 0 M38 30 q4 -4 8 0" stroke="#8fd6b4" strokeWidth={3} strokeLinecap="round" />
        {flowing && <Rect x={30 - column / 2} y={10} width={column} height={52} rx={Math.min(3, column / 2)} fill="#9fd8f0" stroke={INK} strokeWidth={1.8} />}
        <Ellipse cx={30} cy={64} rx={20} ry={6} fill="#8fd0e8" stroke={INK} strokeWidth={1.8} />
      </GardenSvg>
      {flowing && <View pointerEvents="none" style={{ position: "absolute", left: 30 - 7 * width, top: 11, width: 14 * width, height: 50, overflow: "hidden" }}>
        <Part x={0} y={0} w={14} h={100} style={{ transform: [{ translateY: swing(fall, -50, 0) }] }}>
          {[0, 12.5, 25, 37.5, 50, 62.5, 75, 87.5].map((y, index) => (
            <Line key={y} x1={(index % 2 ? 4 : 9) * width} y1={y} x2={(index % 2 ? 4 : 9) * width} y2={y + 7} stroke="#ffffff" strokeWidth={2} strokeLinecap="round" />
          ))}
        </Part>
      </View>}
      {flowing && <Part x={16} y={56} w={28} h={12} origin="14px 8px" style={{ transform: [{ scaleX: 0.4 + 0.6 * width }, { scale: swing(foam, 0.85, 1.12) }] }}>
        <Circle cx={7} cy={7} r={3.5} fill="#ffffff" />
        <Circle cx={14} cy={5} r={4.5} fill="#ffffff" />
        <Circle cx={21} cy={7} r={3.5} fill="#ffffff" />
      </Part>}
    </>
  );
}

function Reeds({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 크게, 조금 더 빠르게 휘날린다. 0이면 가만히 서 있다.
  const calm = still || intensity <= 0;
  const pace = by(intensity, 1.4, 0.8);
  const sways = [useSwing(2600 * pace, calm), useSwing(3100 * pace, calm), useSwing(2800 * pace, calm), useSwing(3400 * pace, calm), useSwing(2900 * pace, calm)];
  const reeds = [
    { x: 14, top: 18, tilt: -8 },
    { x: 22, top: 6, tilt: -3 },
    { x: 30, top: 12, tilt: 2 },
    { x: 38, top: 4, tilt: 5 },
    { x: 46, top: 20, tilt: 9 },
  ];
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={20} />}
        <Ellipse cx={30} cy={66} rx={18} ry={5} fill="#8fbf6a" stroke={INK} strokeWidth={1.8} />
      </GardenSvg>
      {reeds.map((reed, index) => (
        <Part key={reed.x} x={reed.x - 6} y={reed.top} w={12} h={66 - reed.top} origin={`6px ${66 - reed.top}px`} style={{ transform: [{ rotate: deg(sways[index], calm ? 0 : (7 + index) * by(intensity, 0.15, 1.4)) }, { rotate: reed.tilt + "deg" }] }}>
          <Line x1={6} y1={66 - reed.top} x2={6} y2={4} stroke="#7f9a3a" strokeWidth={2.2} strokeLinecap="round" />
          {index % 2 === 0 ? <Rect x={3.5} y={4} width={5} height={13} rx={2.5} fill="#a8774b" stroke={INK} strokeWidth={1.3} /> : <Path d="M6 4 q-5 10 0 22" stroke="#b8c76a" strokeWidth={3} fill="none" strokeLinecap="round" />}
        </Part>
      ))}
    </>
  );
}

function Airplane({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 프로펠러가 빨리 돌고 위아래로 크게 흔들린다. 0이면 프로펠러가 멈추고 가만히 있다.
  const parked = still || intensity <= 0;
  const bob = useSwing(Math.round(by(intensity, 3200, 1800)), parked);
  const prop = useLoop(Math.round(by(intensity, 420, 110)), parked);
  const lift = parked ? 0 : by(intensity, 1, 5);
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Ellipse cx={30} cy={70} rx={14} ry={3.5} fill="rgba(74,64,56,0.14)" />}
      </GardenSvg>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: [{ translateY: swing(bob, lift, -lift) }, { rotate: deg(bob, lift) }] }}>
        <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Path d="M12 30 l-6 -12 h6 l8 10 z" fill="#ffb3c6" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Path d="M24 40 l-10 14 h8 l12 -14 z" fill="#ffb3c6" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Rect x={6} y={28} width={44} height={16} rx={8} fill="#f4f1ea" stroke={INK} strokeWidth={2.5} />
          <Path d="M8 38 h40" stroke="#5b9fd6" strokeWidth={3} />
          <Circle cx={20} cy={33} r={2} fill="#9fd8f0" stroke={INK} strokeWidth={1} />
          <Circle cx={27} cy={33} r={2} fill="#9fd8f0" stroke={INK} strokeWidth={1} />
          <Circle cx={34} cy={33} r={2} fill="#9fd8f0" stroke={INK} strokeWidth={1} />
          <Path d="M24 30 l-8 -12 h8 l10 12 z" fill="#ffb3c6" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Circle cx={51} cy={36} r={2.5} fill={INK} />
        </GardenSvg>
        <Part x={50} y={26} w={6} h={20} origin="3px 10px" style={{ transform: [{ scaleY: range(prop, [0, 0.5, 1], parked ? [1, 1, 1] : [1, 0.15, 1]) }] }}>
          <Rect x={1.5} y={0} width={3} height={20} rx={1.5} fill="#8a8077" />
        </Part>
      </Animated.View>
    </>
  );
}

/** Spark start points over the fire, in the order they appear as the fire gets louder. */
const SPARKS = [{ x: 22, dx: -4 }, { x: 36, dx: 4 }, { x: 28, dx: -2 }, { x: 31, dx: 3 }];

function Campfire({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 불꽃이 커지고 불똥이 늘어난다. 0이면 불이 꺼진 장작에서 연기 한 줄만 오른다.
  const out = !still && intensity <= 0;
  const size = still ? 1 : by(intensity, 0.45, 1.15);
  const outer = useSwing(900, still || out);
  const inner = useSwing(650, still || out);
  const sparks = [useLoop(1700, still || out), useLoop(2300, still || out), useLoop(1900, still || out), useLoop(2600, still || out)];
  const sparkCount = still ? 0 : Math.round(SPARKS.length * intensity);
  const smoke = useLoop(2600, !out);
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={22} />}
        <Ellipse cx={30} cy={64} rx={20} ry={6} fill="rgba(240,127,47,0.18)" />
        <Rect x={10} y={56} width={40} height={8} rx={4} fill="#a8774b" stroke={INK} strokeWidth={2} transform="rotate(-14 30 60)" />
        <Rect x={10} y={56} width={40} height={8} rx={4} fill="#b78f68" stroke={INK} strokeWidth={2} transform="rotate(14 30 60)" />
        {[8, 18, 42, 52].map((x) => (
          <Ellipse key={x} cx={x} cy={x === 18 || x === 42 ? 68 : 64} rx={5} ry={3.5} fill="#c9c2b8" stroke={INK} strokeWidth={1.5} />
        ))}
      </GardenSvg>
      {out ? (
        <Part x={24} y={20} w={12} h={40} style={{ opacity: range(smoke, [0, 0.3, 1], [0, 0.75, 0]), transform: [{ translateY: swing(smoke, 10, -8) }] }}>
          <Path d="M6 38 q-5 -6 0 -12 q5 -6 0 -12 q-5 -6 0 -12" stroke="#c9c2b8" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        </Part>
      ) : (
        // 불꽃 전체 크기는 바닥 가운데를 기준으로 줄이고 키운다. Part는 SVG를 만들므로 겉은 일반 View로 감싼다.
        <Animated.View pointerEvents="none" style={{ position: "absolute", left: 14, top: 16, width: 32, height: 44, transformOrigin: "16px 44px", transform: [{ scale: size }] }}>
          <Part x={0} y={0} w={32} h={44} origin="16px 44px" style={{ transform: [{ scaleY: swing(outer, 0.9, 1.08) }, { scaleX: swing(outer, 1.04, 0.95) }] }}>
            <Path d="M16 2 q6 12 12 18 q8 12 -2 22 h-20 q-10 -10 -2 -22 q6 -6 12 -18 z" fill="#ff9e4a" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          </Part>
          <Part x={6} y={14} w={20} h={30} origin="10px 30px" style={{ transform: [{ scaleY: swing(inner, 0.85, 1.1) }] }}>
            <Path d="M10 2 q4 8 7 12 q5 8 -1 14 h-12 q-6 -6 -1 -14 q3 -4 7 -12 z" fill="#ffd36b" />
            <Circle cx={7} cy={20} r={1.4} fill={INK} />
            <Circle cx={13} cy={20} r={1.4} fill={INK} />
          </Part>
        </Animated.View>
      )}
      {SPARKS.slice(0, sparkCount).map((at, index) => (
        <Part key={index} x={at.x} y={8} w={4} h={4} style={{ opacity: range(sparks[index], [0, 0.2, 0.7, 1], [0, 1, 0.6, 0]), transform: [{ translateY: swing(sparks[index], 10, -6) }, { translateX: swing(sparks[index], 0, at.dx) }] }}>
          <Circle cx={2} cy={2} r={1.8} fill="#ffd36b" />
        </Part>
      ))}
    </>
  );
}

/** A wave seen from the side, curling over toward the shore on the right; its foot is at the bottom of 34 × 42. */
const BREAKER = "M1 42 Q5 17 19 7 Q32 -1 33 12 Q33 19 26 19 Q30 13 24 12 Q18 13 20 24 Q22 35 33 42 Z";

function Waves({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 파도가 높고 빨라지며 해안에서 더 세게 부서진다. 0이면 파도 없는 잔잔한 바다가 된다.
  const sea = seaWave(still ? 0.7 : intensity);
  const calm = sea.height <= 0;
  const roll = useLoop(sea.period, still || calm);
  const { height, breaking } = sea;
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={24} />}
      </GardenSvg>
      {!calm && (
        <Part x={6} y={16} w={34} h={42} origin="17px 42px" style={still ? { transform: [{ translateX: 4 }, { scale: 0.95 }] } : {
          opacity: range(roll, [0, 0.12, 0.72, 0.9, 1], [0, 1, 1, 0, 0]),
          transform: [
            { translateX: range(roll, [0, 1], [-4, 18]) },
            { rotate: roll.interpolate({ inputRange: [0, 0.55, 0.9, 1], outputRange: ["0deg", "0deg", 26 * breaking + "deg", 26 * breaking + "deg"] }) },
            { scaleX: range(roll, [0, 0.5, 1], [0.8, 1, 1.1]) },
            { scaleY: range(roll, [0, 0.55, 0.72, 1], [0.35 * height, height, height * (1 - 0.25 * breaking), 0.2 * height]) },
          ],
        }}>
          <Path d={BREAKER} fill={NATURE_TINT.waves} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
          <Path d="M7 36 Q10 21 19 14" stroke="#9fd8f0" strokeWidth={2.2} fill="none" strokeLinecap="round" />
          {breaking > 0 && (
            <G fill="#ffffff">
              <Path d="M17 9 Q29 -1 33 11 Q33 17 28 18 Q30 9 17 9 Z" />
              <Circle cx={31} cy={17} r={1 + 2 * breaking} />
              <Circle cx={26} cy={19} r={0.5 + 1.8 * breaking} />
            </G>
          )}
        </Part>
      )}
      {/* 앞쪽 물과 모래는 움직이지 않으며, 파도의 밑동을 가린다. */}
      <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0 }}>
        <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Path d="M3 57 Q16 54 30 57 T57 57 Q57 71 30 71 Q3 71 3 57 Z" fill="#7cc6e0" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Path d="M38 69 Q42 59 57 58 Q56 68 38 69 Z" fill="#f3dfb0" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
          <Path d="M7 59 h7 M34 61 h7" stroke="#ffffff" strokeWidth={1.6} strokeLinecap="round" />
          <Face x={23} y={62} size={0.75} />
        </GardenSvg>
      </View>
      {breaking > 0 && (
        <Part x={28} y={32} w={32} h={28} origin="16px 28px" style={still ? { opacity: 1, transform: [{ scale: 0.55 }] } : {
          opacity: range(roll, [0, 0.62, 0.74, 0.9, 1], [0, 0, 1, 0.85, 0]),
          transform: [{ scale: range(roll, [0, 0.62, 0.86, 1], [0.3, 0.3, 0.4 + 0.6 * breaking, 0.45 + 0.65 * breaking]) }],
        }}>
          <Path d="M4 28 Q1 20 8 20 Q7 11 15 14 Q18 6 23 14 Q30 13 27 20 Q32 22 28 28 Z" fill="#ffffff" stroke={INK} strokeWidth={1.6} strokeLinejoin="round" />
          {breaking >= 0.5 && (
            <G fill="#ffffff" stroke={INK} strokeWidth={1}>
              <Circle cx={5} cy={11} r={2} />
              <Circle cx={17} cy={3} r={2.2} />
              <Circle cx={28} cy={8} r={1.7} />
            </G>
          )}
        </Part>
      )}
    </>
  );
}

/** Steam wisp positions over the cup, in the order they appear as the cafe gets louder. */
const STEAM = [18, 30, 24];

function Cafe({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 김이 많이, 빨리 오른다. 0이면 김이 나지 않는다.
  const cold = still ? false : intensity <= 0;
  const rate = Math.round(by(intensity, 3400, 1500));
  const steam = [useLoop(rate, still || cold), useLoop(rate + 400, still || cold), useLoop(rate + 200, still || cold)];
  const wisps = still ? 2 : Math.round(STEAM.length * intensity);
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={20} />}
        <Ellipse cx={30} cy={64} rx={22} ry={5} fill="#fffaf2" stroke={INK} strokeWidth={2} />
        <Path d="M44 42 a7 7 0 0 1 0 14" stroke={INK} strokeWidth={4.5} fill="none" />
        <Path d="M44 42 a7 7 0 0 1 0 14" stroke="#fffaf2" strokeWidth={2} fill="none" />
        <Path d="M12 34 h34 v14 q0 14 -17 14 q-17 0 -17 -14 z" fill="#fffaf2" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        <Ellipse cx={29} cy={34} rx={17} ry={4} fill={NATURE_TINT.cafe} stroke={INK} strokeWidth={2} />
        <Face x={29} y={47} size={0.9} />
      </GardenSvg>
      {STEAM.slice(0, wisps).map((x, index) => (
        <Part key={index} x={x} y={8} w={12} h={24} style={{ opacity: range(steam[index], [0, 0.3, 1], still ? [0.7, 0.7, 0.7] : [0, 0.8, 0]), transform: [{ translateY: swing(steam[index], 6, -6) }] }}>
          <Path d="M6 22 q-5 -5 0 -10 q5 -5 0 -10" stroke="#c9c2b8" strokeWidth={2.5} fill="none" strokeLinecap="round" />
        </Part>
      ))}
    </>
  );
}

function Train({ still, shadow, intensity }: ArtProps) {
  // 소리가 클수록 연기가 많이 나오고 더 빨리 덜컹거린다. 0이면 연기도 덜컹거림도 없다.
  const stopped = still || intensity <= 0;
  const rock = useLoop(Math.round(by(intensity, 1000, 420)), stopped);
  const wheel = useLoop(Math.round(by(intensity, 1500, 600)), stopped);
  const puffMs = Math.round(by(intensity, 2600, 1300));
  const puffs = [useLoop(puffMs, stopped), useLoop(puffMs + 300, stopped), useLoop(puffMs + 150, stopped)];
  const puffCount = still ? 1 : Math.round(puffs.length * intensity);
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={24} />}
        <Path d="M2 66 h56" stroke="#8a8077" strokeWidth={3} strokeLinecap="round" />
        {[8, 20, 32, 44, 56].map((x) => (
          <Rect key={x} x={x - 3} y={64} width={6} height={4} rx={1} fill="#b78f68" />
        ))}
      </GardenSvg>
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: W, height: H, transform: [{ translateY: range(rock, [0, 0.15, 0.3, 0.45, 1], still ? [0, 0, 0, 0, 0] : [0, -1.5, 0, -1, 0]) }] }}>
        <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
          <Rect x={8} y={26} width={18} height={30} rx={4} fill="#e9728f" stroke={INK} strokeWidth={2.5} />
          <Rect x={12} y={30} width={10} height={9} rx={2} fill="#9fd8f0" stroke={INK} strokeWidth={1.5} />
          <Rect x={6} y={22} width={22} height={6} rx={3} fill={INK} />
          <Rect x={24} y={38} width={28} height={18} rx={8} fill={NATURE_TINT.train} stroke={INK} strokeWidth={2.5} />
          <Rect x={40} y={26} width={7} height={13} rx={2} fill={INK} />
          <Circle cx={52} cy={47} r={3} fill="#ffd36b" stroke={INK} strokeWidth={1.5} />
          <Face x={36} y={45} size={0.75} />
        </GardenSvg>
      </Animated.View>
      {[14, 30, 44].map((x) => (
        <Part key={x} x={x - 6} y={53} w={12} h={12} origin="6px 6px" style={{ transform: [{ rotate: wheel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
          <Circle cx={6} cy={6} r={5} fill="#4a4038" />
          <Line x1={6} y1={2} x2={6} y2={10} stroke="#c9c2b8" strokeWidth={1.4} />
          <Line x1={2} y1={6} x2={10} y2={6} stroke="#c9c2b8" strokeWidth={1.4} />
        </Part>
      ))}
      {puffs.slice(0, puffCount).map((puff, index) => (
        <Part key={index} x={37} y={8} w={16} h={16} origin="8px 8px" style={{ opacity: range(puff, [0, 0.2, 1], still ? [index ? 0 : 0.8, index ? 0 : 0.8, index ? 0 : 0.8] : [0, 0.9, 0]), transform: [{ translateY: swing(puff, 12, -6) }, { translateX: swing(puff, 0, -6) }, { scale: swing(puff, 0.5, 1.2) }] }}>
          <Circle cx={8} cy={8} r={6} fill="#f4f1ea" stroke="#c9c2b8" strokeWidth={1.5} />
        </Part>
      ))}
    </>
  );
}

function Heartbeat({ still, shadow, intensity, tempo }: ArtProps) {
  // 소리가 클수록 크게 뛴다. 0이면 뛰지 않는다.
  const resting = still || intensity <= 0;
  // 한 번 뛰는 주기는 소리의 템포(BPM)를 따른다.
  const beat = useLoop(beatPeriodMs(tempo), resting);
  const lub = 1 + 0.2 * intensity;
  const dub = 1 + 0.12 * intensity;
  return (
    <>
      <GardenSvg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {shadow && <Shadow rx={18} />}
        <Path d="M18 68 q12 -8 24 0 z" fill="#ffd1dc" stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
      </GardenSvg>
      <Part x={6} y={14} w={48} h={52} origin="24px 52px" style={{ transform: [{ scale: range(beat, [0, 0.1, 0.2, 0.3, 0.42, 1], resting ? [1, 1, 1, 1, 1, 1] : [1, lub, 1, dub, 1, 1]) }] }}>
        <Path d="M24 50 q-22 -14 -22 -30 a11 11 0 0 1 22 -6 a11 11 0 0 1 22 6 q0 16 -22 30 z" fill={NATURE_TINT.heartbeat} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        <Ellipse cx={13} cy={14} rx={3} ry={5} fill="#ffffff" opacity={0.5} />
        <Face x={24} y={24} size={0.9} />
      </Part>
    </>
  );
}

const ARTS: Record<NatureSource, (props: ArtProps) => React.ReactElement> = {
  rain: Rain,
  stream: Stream,
  waterfall: Waterfall,
  reeds: Reeds,
  airplane: Airplane,
  campfire: Campfire,
  waves: Waves,
  cafe: Cafe,
  train: Train,
  heartbeat: Heartbeat,
};

/** The object of one nature source in the speaker's 60 × 76 box. `shadow` false leaves out its ground shadow. */
export const NatureArt = React.memo(function NatureArt({ source, shadow = true, still = false, intensity = 1, tempo }: { source: NatureSource; shadow?: boolean; still?: boolean; intensity?: number; tempo?: number }) {
  const Art = ARTS[source];
  return (
    <View pointerEvents="none" style={{ width: W, height: H }}>
      <Art still={still} shadow={shadow} intensity={natureIntensity(intensity)} tempo={tempo} />
    </View>
  );
});
