/** The quarter-view garden: ground, sound shadows, trees, speakers and characters, with the camera following the player. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import { CARRY, NEUTRAL, actionAt, actionDuration, actionKindOf, type ActionMoment, type ActionName, type GroundSpot, type PropState } from "../domain/actions";
import type { CharacterKind } from "../domain/characters";
import { CHAT_RANGE } from "../domain/chat";
import { defaultSpeakerName } from "../domain/garden";
import { baseLevel, lookOf, loudnessOf, soundTempo, type SourceLook, type Speaker } from "../domain/sound";
import { PARACHUTE_HEIGHT, parachuteAt } from "../domain/spawn";
import { BONK_MS, STUN_MS, TACKLE_EFFECT_MS, slidePose, tackleDust, type ImpactRole } from "../domain/tackle";
import { GARDEN_SIZE, JOYSTICK_RUN_ZONE, TILE_HEIGHT, TILE_WIDTH, flickDirection, joystickToInput, nextZoom, stickStage, toScreen, trackStick, zoomDeltaFromKey, type Point, type StickTrack } from "../domain/world";
import { useT } from "../i18n";
import { NO_TOUCH_SCROLL, T, colors } from "../ui";
import { CHARACTER_FEET, CHARACTER_SIZE, Character } from "./characters";
import { ImageCharacter, SheetLoading, useSheet } from "./imageCharacter";
import { FxView, PropView } from "./props";
import { isLanternLit, seatApproachAt, type CarriedStructure, type Chair, type Decoration, type DecorationKind, type SeatApproach } from "../domain/chairs";
import { CHAIR_SIZE, ChairArt } from "./ChairArt";
import { DECORATION_SIZES, DecorationArt } from "./DecorationArt";
import type { ActiveEmote } from "../domain/emotes";
import { EmoteOverlay, useReducedEmoteMotion } from "./EmoteOverlay";
import { GrayscaleContext } from "./GardenSvg";
import type { HeldSound } from "../domain/carried";
import { DaylightLayer, SKY_CLEAR_RADIUS, SkyBodyView, type Clearing, type LightSpot } from "./Daylight";
import { campfireLightStrength, coverArea, skyArcPoint, skyBodyAt, type Daylight } from "../domain/daylight";
import { GROUND_OFFSET_X, Ground, SPEAKER_SIZE, SoundShadow, SourceArt, TREES, TREE_SIZE, Tree, shadowSize } from "./sprites";

export interface Actor {
  id: string;
  x: number;
  y: number;
  /** Character name shown above the head. */
  name: string;
  /** Shown under the name: the place the player connected from. */
  label: string;
  /** Noise colour of the speaker the character holds overhead, if it carries one. */
  carrying?: SourceLook;
  /** Loudness (0 to 1) of the speaker carried overhead, which sets how brightly a carried campfire lights the ground. */
  carryingLoudness?: number;
  /** Sound volume (0 to 1) of the carried speaker's own noise or recording; a carried nature object moves by it. */
  carryingLevel?: number;
  /** Heartbeat tempo (BPM) of the carried speaker, so a carried heart beats in time. */
  carryingTempo?: number;
  /** 머리 위로 들고 있는 의자나 장식의 모습이다. */
  carryingStructure?: CarriedStructureLook;
  action?: { name: ActionName; startedAt: number; look: SourceLook | CarriedStructureLook; ground?: GroundSpot; placement?: StructurePlacement; sound?: HeldSound };
  bubble?: string;
  emote?: ActiveEmote;
  /** Which of the ten characters to draw. */
  kind: CharacterKind;
  /** An approved character image drawn instead of `kind`, by its id. */
  custom?: string;
  facing?: 1 | -1;
  walking?: boolean;
  seated?: boolean;
  seatApproach?: SeatApproach;
  muted?: boolean;
  grayscale?: boolean;
  grayscaleProp?: boolean;
  stamina?: { value: number; exhausted: boolean };
  bonk?: { role: ImpactRole; startedAt: number };
  /** When the character spawned; it drifts down under a parachute for a short while after. */
  spawnedAt?: number;
}

export interface StructurePlacement {
  structure: CarriedStructure;
  at: Point;
  belowFeet: number;
}

/** 들고 있는 구조물의 종류, 정원등 불빛, 의자 방향이다. */
export interface CarriedStructureLook {
  kind: "chair" | DecorationKind;
  lit: boolean;
  brightness?: number;
  flipped?: true;
}

/** Something pressable placed in the garden, such as the lift button beside a speaker. */
export interface Marker {
  id: string;
  x: number;
  y: number;
  /** Screen offset of the marker's centre from that garden position; y is down. */
  offsetX: number;
  offsetY: number;
  content: React.ReactNode;
}

export interface ChatRipple {
  id: string;
  x: number;
  y: number;
  color: string;
}

const CHAT_RIPPLE_W = CHAT_RANGE * TILE_WIDTH * Math.SQRT2;
const CHAT_RIPPLE_H = CHAT_RANGE * TILE_HEIGHT * Math.SQRT2;

function ChatRippleView({ ripple }: { ripple: ChatRipple }) {
  const rings = useRef([new Animated.Value(0), new Animated.Value(0), new Animated.Value(0)]).current;
  useEffect(() => {
    const anims = rings.map((ring, index) =>
      Animated.sequence([
        Animated.delay(index * 180),
        Animated.timing(ring, { toValue: 1, duration: 1350, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
      ]),
    );
    const group = Animated.parallel(anims);
    group.start();
    return () => group.stop();
  }, [rings]);
  const at = place(ripple);
  const border = Math.max(3, CHAT_RIPPLE_W * 0.018);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: at.left - CHAT_RIPPLE_W / 2, top: at.top - CHAT_RIPPLE_H / 2, width: CHAT_RIPPLE_W, height: CHAT_RIPPLE_H }}>
      {rings.map((ring, index) => {
        const scale = ring.interpolate({ inputRange: [0, 1], outputRange: [0.06, 1] });
        const opacity = ring.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.85, 0] });
        return (
          <Animated.View
            key={index}
            pointerEvents="none"
            style={{
              position: "absolute",
              left: 0,
              top: (CHAT_RIPPLE_H - CHAT_RIPPLE_W) / 2,
              width: CHAT_RIPPLE_W,
              height: CHAT_RIPPLE_W,
              borderRadius: CHAT_RIPPLE_W / 2,
              borderWidth: border,
              borderColor: ripple.color,
              backgroundColor: ripple.color + "1f",
              opacity,
              transform: [{ scaleY: CHAT_RIPPLE_H / CHAT_RIPPLE_W }, { scale }],
            }}
          />
        );
      })}
    </View>
  );
}

const JOYSTICK_RADIUS = 52;
/** Radius of the ring between the walk zone and the run zone. */
const RUN_RING = Math.round(JOYSTICK_RADIUS * JOYSTICK_RUN_ZONE);
/** Room above a character for the speaker it holds. */
const CARRY_HEIGHT = 72;
/**
 * Screen gap between a character's feet and the foot point of a speaker standing at the same garden spot: the
 * standing speaker art sits 5 px lower than the character's feet.
 */
const SPEAKER_BELOW_FEET = 5;

/**
 * Where a speaker standing at `spot` is for a character at `at` facing `facing`, in the prop coordinates of an
 * action. A lift starting there, or a put down ending there, lines up with the speaker drawn on the ground.
 */
export function groundSpotFor(at: Point, spot: Point, facing: 1 | -1, belowFeet = SPEAKER_BELOW_FEET): GroundSpot {
  const from = toScreen(at);
  const to = toScreen(spot);
  return { x: (to.x - from.x) * facing, y: -(to.y - from.y) - belowFeet };
}
const LABEL_HEIGHT = 34;
/** Time between two pictures of an action. */
const ACTION_FRAME_MS = 33;
const MARKER_WIDTH = 220;
/** 물방울이 떨어지는 시간이다. 젖은 모습은 이보다 오래 남는다. */
const WATER_DROP_MS = 900;

/** 머리 위로 든 의자나 장식이다. 스피커를 들 때와 같은 높이에 그린다. */
function CarriedStructureView({ look, prop = CARRY, facing = 1, progress = 1 }: { look: CarriedStructureLook; prop?: PropState; facing?: 1 | -1; progress?: number }) {
  if (prop.opacity <= 0.01 || prop.scale <= 0.01) return null;
  const size = look.kind === "chair" ? CHAIR_SIZE : DECORATION_SIZES[look.kind];
  const scale = 1 - 0.18 * progress;
  const width = Math.round(size.width * scale);
  const height = Math.round(size.height * scale);
  return (
    <View testID={`carried-structure-${look.kind}`} pointerEvents="none" style={{
      position: "absolute", left: CHARACTER_FEET.x + prop.x * facing - width / 2, top: CHARACTER_FEET.y - prop.y - height + 4, width, height,
      opacity: Math.min(1, prop.opacity), transformOrigin: `${width / 2}px ${height - 4}px`,
      transform: [{ scaleX: prop.scale }, { scaleY: prop.scale * prop.squash }],
    }}>
      <View style={{ transform: [{ rotate: `${prop.spin * facing}deg` }] }}>
        {look.kind === "chair" ? <ChairArt shadow={false} width={width} height={height} flipped={look.flipped} /> : <DecorationArt kind={look.kind} lit={look.lit} shadow={false} width={width} height={height} />}
      </View>
    </View>
  );
}

/** 화분 위로 물방울 세 개가 차례로 떨어진다. 움직임 줄이기가 켜져 있으면 물방울을 멈춘 채 보여 준다. */
function WaterDrops({ reducedMotion }: { reducedMotion: boolean }) {
  const fall = useRef(new Animated.Value(reducedMotion ? 0.5 : 0)).current;
  useEffect(() => {
    if (reducedMotion) return;
    const animation = Animated.timing(fall, { toValue: 1, duration: WATER_DROP_MS, easing: Easing.in(Easing.quad), useNativeDriver: Platform.OS !== "web" });
    animation.start();
    return () => animation.stop();
  }, [fall, reducedMotion]);
  const drops = [{ x: -12, delay: 0 }, { x: 2, delay: 0.18 }, { x: 13, delay: 0.34 }];
  return (
    <View testID="planter-watering" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width: 56, height: 40 }}>
      {drops.map((drop) => {
        const start = drop.delay;
        const end = Math.min(1, start + 0.6);
        const translateY = reducedMotion ? 4 + drop.delay * 18 : fall.interpolate({ inputRange: [0, start, end, 1], outputRange: [-18, -18, 22, 22] });
        const opacity = reducedMotion ? 1 : fall.interpolate({ inputRange: [0, start, start + 0.05, end - 0.08, end, 1], outputRange: [0, 0, 1, 1, 0, 0] });
        return (
          <Animated.View key={drop.x} style={{ position: "absolute", left: 28 + drop.x - 4, top: 0, opacity, transform: [{ translateY }] }}>
            <Svg width={8} height={11} viewBox="0 0 8 11">
              <Path d="M4 0C4 0 0 4.6 0 7a4 4 0 0 0 8 0C8 4.6 4 0 4 0Z" fill="#9fd8f0" stroke="#4a7d99" strokeWidth={1} />
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
}

const place = (point: Point) => {
  const screen = toScreen(point);
  return { left: screen.x + GROUND_OFFSET_X, top: screen.y };
};
const depth = (point: Point) => Math.round((point.x + point.y) * 10);
/** The field's left and right corners in world pixels: where the sun and moon rise and set. */
const FIELD_RISE = place({ x: 0, y: GARDEN_SIZE });
const FIELD_SET = place({ x: GARDEN_SIZE, y: 0 });
/** The sky above the field's two upper edges, far enough out to hold any sun or moon clearing. */
const FIELD_TOP = place({ x: 0, y: 0 });
const FIELD_SKY = [
  { left: FIELD_RISE.left - 4000, top: FIELD_RISE.top },
  FIELD_RISE,
  FIELD_TOP,
  FIELD_SET,
  { left: FIELD_SET.left + 4000, top: FIELD_SET.top },
  { left: FIELD_SET.left + 4000, top: FIELD_TOP.top - 4000 },
  { left: FIELD_RISE.left - 4000, top: FIELD_TOP.top - 4000 },
];
/** Height of a placed lantern's light pool centre above its ground point: a little above the ground, below the lamp. */
const LIGHT_ABOVE_GROUND = 14;
/** The same for a lantern held overhead, which lights the ground around the carrier. */
const CARRIED_LIGHT_ABOVE_GROUND = CARRY.y + LIGHT_ABOVE_GROUND;
/**
 * Where the light of an object being lifted, put down, made or discarded is at `now`: on the object exactly as
 * `ActorBody` draws it (`actionAt()` from the actor's feet), raised like a placed light, so the light travels with the
 * object instead of jumping between the ground and overhead. Null while the object is hidden.
 */
function actionLightSpot(actor: Actor, now: number): { left: number; top: number } | null {
  const action = actor.action;
  if (!action) return null;
  const facing = actor.facing ?? 1;
  const kind = actionKindOf(actor.kind, actor.custom);
  const belowFeet = action.placement?.belowFeet ?? SPEAKER_BELOW_FEET;
  const ground = action.placement ? groundSpotFor(actor, action.placement.at, facing, belowFeet) : action.ground;
  const elapsed = now - action.startedAt;
  const moment = actionAt(kind, action.name, elapsed, ground);
  if (moment.prop.opacity <= 0.05 || moment.prop.scale <= 0.05) return null;
  const length = actionDuration(kind, action.name === "putDown" ? "lift" : action.name);
  const progress = length > 0 ? Math.max(0, Math.min(1, elapsed / length)) : 1;
  // The ground spot sits `belowFeet` under the object's own ground point; blend that offset out as it leaves the ground.
  const onGround = action.name === "lift" ? 1 - progress : action.name === "putDown" ? progress : 0;
  const at = place(actor);
  return {
    left: Math.round(at.left + moment.prop.x * facing),
    top: Math.round(at.top - moment.prop.y - LIGHT_ABOVE_GROUND - belowFeet * onGround),
  };
}
const LANTERN_LIGHT_COLOR = "#ffd27a";
const CAMPFIRE_LIGHT_COLOR = "#ff9f4a";

function StructureName({ name }: { name: string }) {
  return (
    <View style={{ position: "absolute", left: 0, right: 0, bottom: "100%", alignItems: "center" }}>
      <View style={{ maxWidth: 112, borderRadius: 9, paddingHorizontal: 7, backgroundColor: "rgba(255,250,242,0.88)" }}>
        <T size={10.5} weight="700" tone="muted" lines={1}>{name}</T>
      </View>
    </View>
  );
}

const STAMINA_FADE_MS = 450;

function ToyHammerArt({ progress, facing }: { progress: number; facing: 1 | -1 }) {
  // Swings back (-35 deg) then strikes forward (+65 deg) then returns cleanly.
  const angle = progress < 0.35
    ? -35 * (progress / 0.35)
    : progress < 0.65
      ? -35 + 105 * ((progress - 0.35) / 0.3)
      : 70 * (1 - (progress - 0.65) / 0.35);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: facing === 1 ? 26 : -14, top: 4, width: 44, height: 44, transformOrigin: facing === 1 ? "8px 34px" : "36px 34px", transform: [{ scaleX: facing }, { rotate: `${angle}deg` }] }}>
      <Svg width={44} height={44} viewBox="0 0 44 44">
        <Rect x={19} y={14} width={5} height={24} rx={2.5} fill="#ffe08a" stroke="#4a4038" strokeWidth={2} />
        <Rect x={9} y={5} width={24} height={14} rx={6} fill="#ff9eb5" stroke="#4a4038" strokeWidth={2.2} />
        <Rect x={11} y={7} width={6} height={10} rx={3} fill="#e9728f" />
        <Rect x={25} y={7} width={6} height={10} rx={3} fill="#e9728f" />
      </Svg>
    </View>
  );
}

const DUST_BOX = { width: 200, height: 70 };
/** The three overlapping circles of one dust cloud, in units of its radius. */
const DUST_LOBES = [
  { x: -0.55, y: 0.15, r: 0.7 },
  { x: 0.5, y: 0.2, r: 0.65 },
  { x: 0, y: -0.25, r: 0.8 },
];

/** Dust kicked up by a slide tackle, drawn around the feet and mirrored when the character faces left. */
function TackleDust({ elapsed, facing }: { elapsed: number; facing: 1 | -1 }) {
  const puffs = tackleDust(elapsed);
  if (!puffs.length) return null;
  const originX = DUST_BOX.width / 2;
  const originY = DUST_BOX.height - 16;
  return (
    <View pointerEvents="none" testID="tackle-dust" style={{ position: "absolute", left: CHARACTER_FEET.x - originX, top: CHARACTER_FEET.y - originY, width: DUST_BOX.width, height: DUST_BOX.height }}>
      <Svg width={DUST_BOX.width} height={DUST_BOX.height} viewBox={`0 0 ${DUST_BOX.width} ${DUST_BOX.height}`}>
        {puffs.map((puff, index) => {
          const x = originX + puff.x * facing;
          const y = originY + puff.y;
          const lobes = DUST_LOBES.map((lobe) => ({ cx: x + lobe.x * puff.radius * facing, cy: y + lobe.y * puff.radius, r: lobe.r * puff.radius }));
          // Outlines first, fills on top, so the lobes merge into one cloud.
          return (
            <G key={index} opacity={puff.opacity}>
              {lobes.map((lobe, at) => <Circle key={"o" + at} {...lobe} r={lobe.r + 1.4} fill="#a88f66" />)}
              {lobes.map((lobe, at) => <Circle key={"f" + at} {...lobe} fill={at === 2 ? "#f6eedd" : "#eadbbd"} />)}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

const CANOPY_BOX = { width: 100, height: 80, left: (CHARACTER_SIZE.width - 100) / 2, top: -70 };

/** The parachute over a spawning character: a striped canopy with lines down to its shoulders. */
function ParachuteArt({ canopy, opacity }: { canopy: number; opacity: number }) {
  return (
    <View pointerEvents="none" testID="parachute" style={{ position: "absolute", left: CANOPY_BOX.left, top: CANOPY_BOX.top, width: CANOPY_BOX.width, height: CANOPY_BOX.height, opacity, transformOrigin: `${CANOPY_BOX.width / 2}px ${CANOPY_BOX.height - 4}px`, transform: [{ scaleY: Math.max(0.05, canopy) }] }}>
      <Svg width={CANOPY_BOX.width} height={CANOPY_BOX.height} viewBox={`0 0 ${CANOPY_BOX.width} ${CANOPY_BOX.height}`}>
        <Path d="M8 33 L36 76 M50 35 L50 74 M92 33 L64 76" stroke="#4a4038" strokeWidth={1.4} />
        <Path d="M4 33 Q50 -14 96 33 Q85 27 73 33 Q62 27 50 35 Q38 27 27 33 Q15 27 4 33 Z" fill="#ff9eb5" stroke="#4a4038" strokeWidth={2.2} strokeLinejoin="round" />
        <Path d="M27 33 Q30 12 50 4 Q40 14 38 30 Q33 29 27 33 Z" fill="#fff5f7" />
        <Path d="M73 33 Q70 12 50 4 Q60 14 62 30 Q67 29 73 33 Z" fill="#fff5f7" />
      </Svg>
    </View>
  );
}

function BonkHitStars({ progress }: { progress: number }) {
  const fade = progress < 0.75 ? 1 : Math.max(0, 1 - (progress - 0.75) / 0.25);
  const orbit = progress * Math.PI * 3;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: -4, top: -18, width: 64, height: 34, opacity: fade }}>
      <Svg width={64} height={34} viewBox="0 0 64 34">
        {[0, 1, 2].map((idx) => {
          const angle = orbit + (idx * Math.PI * 2) / 3;
          const x = 32 + Math.cos(angle) * 18;
          const y = 18 + Math.sin(angle) * 7;
          const scale = 0.75 + 0.25 * Math.sin(angle);
          return (
            <G key={idx} transform={`translate(${x} ${y}) scale(${scale})`}>
              <Path d="M0 -6 L1.8 -1.8 L6 0 L1.8 1.8 L0 6 L-1.8 1.8 L-6 0 L-1.8 -1.8 Z" fill="#ffe08a" stroke="#e0a800" strokeWidth={0.9} />
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

function StaminaBar({ value, exhausted }: { value: number; exhausted: boolean }) {
  const full = value >= 99.9;
  const opacity = useRef(new Animated.Value(full ? 0 : 1)).current;
  const [visible, setVisible] = useState(!full);

  useEffect(() => {
    if (!full) {
      opacity.stopAnimation();
      opacity.setValue(1);
      setVisible(true);
      return;
    }
    const anim = Animated.timing(opacity, {
      toValue: 0,
      duration: STAMINA_FADE_MS,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) setVisible(false);
    });
    return () => anim.stop();
  }, [full, opacity]);

  if (!visible && full) return null;

  return (
    <Animated.View
      pointerEvents="none"
      testID="stamina-bar"
      style={{
        marginTop: 2,
        width: 44,
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.track,
        borderWidth: 1.2,
        borderColor: colors.ink,
        overflow: "hidden",
        opacity,
      }}
    >
      <View
        style={{
          height: "100%",
          width: `${Math.max(0, Math.min(100, value))}%`,
          backgroundColor: exhausted ? colors.danger : colors.mintDeep,
        }}
      />
    </Animated.View>
  );
}

/** The character with whatever it holds; `moment` is the frame of the action being played, if any. */
function ActorBody({ actor, moment, progress, sheet, bonkProgress, bonkStunProgress }: { actor: Actor; moment: ActionMoment | null; progress: number; sheet: ReturnType<typeof useSheet>; bonkProgress: number | null; bonkStunProgress: number | null }) {
  const action = actor.action;
  const facing = actor.facing ?? 1;
  const hitSquash = actor.bonk?.role === "hit" && bonkProgress !== null
    ? 1 - 0.28 * Math.sin(Math.min(1, bonkProgress) * Math.PI)
    : 1;
  const hitTransform = hitSquash < 0.999
    ? { transformOrigin: `${CHARACTER_FEET.x}px ${CHARACTER_FEET.y}px`, transform: [{ scaleX: 1 / Math.sqrt(hitSquash) }, { scaleY: hitSquash }] }
    : undefined;

  const role = actor.bonk?.role;
  if (role === "tackle" || role === "knockdown") {
    const time = bonkProgress ?? 0;
    // The tackler slides feet first leaning back; the one knocked down falls backwards.
    const elapsed = time * TACKLE_EFFECT_MS;
    const slide = role === "tackle" ? slidePose(elapsed) : null;
    const rotation = slide ? facing * slide.tilt : facing * -86 * Math.min(1, time * 8);
    const shift = slide ? [{ translateX: facing * slide.reach }, { translateY: slide.drop }] : [];
    return (
      <View testID={`${role}-${actor.id}`} style={{ width: CHARACTER_SIZE.width, height: CHARACTER_SIZE.height }}>
        <View style={{ transformOrigin: `${CHARACTER_FEET.x}px ${CHARACTER_FEET.y}px`, transform: [...shift, { rotate: `${rotation}deg` }] }}>
          {actor.custom ? <ImageCharacter id={actor.custom} sheet={sheet} facing={facing} muted={actor.muted} /> : <Character kind={actor.kind} facing={facing} muted={actor.muted} />}
        </View>
        {role === "tackle" && <TackleDust elapsed={elapsed} facing={facing} />}
        {role === "knockdown" && <BonkHitStars progress={time} />}
      </View>
    );
  }

  if (!moment) {
    return (
      <View testID={actor.seated ? `seated-actor-${actor.id}` : undefined} style={[{ width: CHARACTER_SIZE.width, height: CHARACTER_SIZE.height }, hitTransform]}>
        {actor.custom ? <ImageCharacter id={actor.custom} sheet={sheet} facing={facing} walking={actor.walking} carrying={!!actor.carrying || !!actor.carryingStructure} muted={actor.muted} seated={actor.seated} /> : <Character kind={actor.kind} facing={facing} walking={actor.walking} carrying={!!actor.carrying || !!actor.carryingStructure} muted={actor.muted} seated={actor.seated} />}
        {!!actor.carryingStructure && !actor.carrying && <CarriedStructureView look={actor.carryingStructure} />}
        {!!actor.carrying && (
          <GrayscaleContext.Provider value={!!actor.grayscaleProp}>
            <PropView prop={CARRY} form="speaker" look={actor.carrying} facing={facing} origin={CHARACTER_FEET} intensity={actor.carryingLevel} tempo={actor.carryingTempo} />
          </GrayscaleContext.Provider>
        )}
        {actor.bonk?.role === "swing" && bonkProgress !== null && <ToyHammerArt progress={bonkProgress} facing={facing} />}
        {actor.bonk?.role === "hit" && bonkStunProgress !== null && <BonkHitStars progress={bonkStunProgress} />}
      </View>
    );
  }
  const look = action!.look;
  const creatingStructure = action!.name === "create" && typeof look !== "string";
  const placingStructure = action!.name === "putDown" && typeof look !== "string";
  const carryProgress = placingStructure ? 1 - progress : action!.name === "lift" ? progress : 1;
  return (
    <View testID={creatingStructure ? `creating-structure-${actor.id}` : placingStructure ? `placing-structure-${actor.id}` : undefined} style={[{ width: CHARACTER_SIZE.width, height: CHARACTER_SIZE.height }, hitTransform]}>
      {actor.custom ? (
        <ImageCharacter id={actor.custom} sheet={sheet} facing={facing} muted={actor.muted} action={{ name: action!.name, progress }} />
      ) : (
        <Character kind={actor.kind} facing={facing} turn={moment.turn} walking={moment.walk} carrying={moment.arms === "up"} muted={actor.muted} stance={moment.stance ?? NEUTRAL} />
      )}
      <GrayscaleContext.Provider value={!!actor.grayscaleProp}>
        {typeof look === "string" || moment.form !== "speaker"
          ? <PropView prop={moment.prop} form={moment.form} look={typeof look === "string" ? look : "brown"} facing={facing} origin={CHARACTER_FEET} intensity={actor.carryingLevel} tempo={actor.carryingTempo} />
          : <CarriedStructureView look={look} prop={moment.prop} facing={facing} progress={carryProgress} />}
      </GrayscaleContext.Provider>
      {moment.effects.map((effect, index) => (
        <FxView key={effect.kind + index + effect.x} kind={effect.kind} x={effect.x} y={effect.y} progress={effect.progress} facing={facing} origin={CHARACTER_FEET} />
      ))}
      {actor.bonk?.role === "swing" && bonkProgress !== null && <ToyHammerArt progress={bonkProgress} facing={facing} />}
      {actor.bonk?.role === "hit" && bonkStunProgress !== null && <BonkHitStars progress={bonkStunProgress} />}
    </View>
  );
}

/** Where a falling character will land: a shadow on the ground that grows as it comes down. */
function LandingShadow({ height }: { height: number }) {
  const near = 1 - Math.min(1, height / PARACHUTE_HEIGHT);
  const width = 18 + 22 * near;
  return (
    <View pointerEvents="none" style={{ position: "absolute", bottom: CHARACTER_SIZE.height - CHARACTER_FEET.y - 4, left: 90 - width / 2, width, height: width / 3.2, borderRadius: width, backgroundColor: "rgba(74,64,56,1)", opacity: 0.1 + 0.15 * near }} />
  );
}

/** While an action plays, a timer redraws the character frame by frame. */
function ActorView({ actor, onInspect, reducedEmoteMotion }: { actor: Actor; onInspect?: (peerId: string) => void; reducedEmoteMotion: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const t = useT();
  const action = actor.action;
  const bonk = actor.bonk;
  const spawnedAt = actor.spawnedAt;
  const seatApproach = reducedEmoteMotion ? undefined : actor.seatApproach;
  useEffect(() => {
    if (!action && !bonk && !spawnedAt) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), ACTION_FRAME_MS);
    return () => clearInterval(timer);
  }, [action, bonk, spawnedAt]);
  useEffect(() => {
    if (!seatApproach) return;
    let frame = 0;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      if (!seatApproachAt(seatApproach, time).done) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [seatApproach]);
  const drop = spawnedAt ? parachuteAt(now - spawnedAt) : null;
  const falling = !!drop && !drop.landed;
  const sheet = useSheet(actor.custom);
  const kind = actionKindOf(actor.kind, actor.custom);
  const placement = action?.placement;
  const ground = placement ? groundSpotFor(actor, placement.at, actor.facing ?? 1, placement.belowFeet) : action?.ground;
  const moment = action ? actionAt(kind, action.name, now - action.startedAt, ground) : null;
  const length = action ? actionDuration(kind, action.name === "putDown" ? "lift" : action.name) : 0;
  const progress = action && length > 0 ? Math.max(0, Math.min(1, (now - action.startedAt) / length)) : 0;
  const impactDuration = bonk?.role === "tackle" ? TACKLE_EFFECT_MS : bonk?.role === "knockdown" ? STUN_MS : BONK_MS;
  const bonkProgress = bonk ? Math.max(0, Math.min(1, (now - bonk.startedAt) / impactDuration)) : null;
  const bonkStunProgress = bonk?.role === "hit" ? Math.max(0, Math.min(1, (now - bonk.startedAt) / STUN_MS)) : null;
  const seat = seatApproach ? seatApproachAt(seatApproach, now) : undefined;
  const position = actor.id === "me" ? actor : seat ?? actor;
  const at = place(position);
  const pose = seat && !seat.done && seatApproach ? {
    ...actor,
    walking: seat.walking,
    seated: seat.lift >= 0.5,
    facing: seat.walking ? seatApproach.facing : actor.facing,
  } : actor;
  // While lifting or putting down, the name rises and sinks with the speaker instead of jumping.
  const lifting = action && (action.name === "lift" || action.name === "putDown") && moment;
  const headroom = lifting ? CARRY_HEIGHT * Math.max(0, Math.min(1, moment.prop.y / CARRY.y)) : actor.carrying || actor.carryingStructure || action ? CARRY_HEIGHT : 0;
  const seatLift = 11 * (seat?.lift ?? (actor.seated ? 1 : 0));
  return (
    <View testID={seat && !seat.done ? `seating-actor-${actor.id}` : undefined} pointerEvents={onInspect ? "box-none" : "none"} style={{ position: "absolute", left: at.left - 90, top: at.top - CHARACTER_SIZE.height - 44 - LABEL_HEIGHT - headroom - seatLift, width: 180, alignItems: "center", zIndex: depth(position) + (seatLift > 0 ? 1 : 0) }}>
      <View pointerEvents="none" style={{ width: 180, height: 40, alignItems: "center" }}>
        <View style={{ position: "absolute", bottom: 0, width: 218, flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 4 }}>
          {!!actor.custom && !sheet.ready && !actor.bubble && <SheetLoading />}
          {!!actor.bubble && (
            <View style={{ maxWidth: 180, backgroundColor: colors.white, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, paddingHorizontal: 8, paddingVertical: 2 }}>
              <T size={12} lines={2}>{actor.bubble}</T>
            </View>
          )}
          {actor.emote && !falling && (
            <EmoteOverlay key={actor.emote.shownAt} actorId={actor.id} emote={actor.emote} reducedMotion={reducedEmoteMotion} />
          )}
        </View>
      </View>
      <View pointerEvents="none" style={{ opacity: drop ? 1 - drop.opacity : 1, height: LABEL_HEIGHT, marginBottom: 2 + headroom, backgroundColor: actor.grayscale ? "#ebebeb" : "rgba(255,250,242,0.88)", borderRadius: 10, paddingHorizontal: 8, justifyContent: "center", alignItems: "center" }}>
        <T size={11.5} weight="800" lines={1}>{actor.name}</T>
        <T size={9.5} weight="600" tone="muted" lines={1}>{actor.label}</T>
      </View>
      {falling && <LandingShadow height={drop.height} />}
      <View style={drop ? { transformOrigin: `${CHARACTER_SIZE.width / 2}px ${CANOPY_BOX.top + 30}px`, transform: [{ translateY: -drop.height }, { rotate: `${drop.sway}deg` }] } : undefined}>
        {!!drop && <ParachuteArt canopy={drop.canopy} opacity={drop.opacity} />}
        <GrayscaleContext.Provider value={!!actor.grayscale}>
          <ActorBody actor={pose} moment={moment} progress={progress} sheet={sheet} bonkProgress={bonkProgress} bonkStunProgress={bonkStunProgress} />
        </GrayscaleContext.Provider>
        {onInspect && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actor.name}
            testID={`inspect-actor-${actor.id}`}
            style={StyleSheet.absoluteFill}
            onPress={() => onInspect(actor.id)}
          />
        )}
      </View>
      {!!actor.stamina && !falling && <StaminaBar value={actor.stamina.value} exhausted={actor.stamina.exhausted} />}
    </View>
  );
}

const ActorMemo = React.memo(ActorView, (a, b) =>
  a.actor.x === b.actor.x &&
  a.actor.y === b.actor.y &&
  a.actor.bubble === b.actor.bubble &&
  a.actor.emote === b.actor.emote &&
  a.reducedEmoteMotion === b.reducedEmoteMotion &&
  a.actor.label === b.actor.label &&
  a.actor.facing === b.actor.facing &&
  a.actor.walking === b.actor.walking &&
  a.actor.seated === b.actor.seated &&
  a.actor.seatApproach === b.actor.seatApproach &&
  a.actor.muted === b.actor.muted &&
  a.actor.grayscale === b.actor.grayscale &&
  a.actor.grayscaleProp === b.actor.grayscaleProp &&
  a.onInspect === b.onInspect &&
  a.actor.stamina?.value === b.actor.stamina?.value &&
  a.actor.stamina?.exhausted === b.actor.stamina?.exhausted &&
  a.actor.bonk === b.actor.bonk &&
  a.actor.spawnedAt === b.actor.spawnedAt &&
  a.actor.kind === b.actor.kind &&
  a.actor.custom === b.actor.custom &&
  a.actor.name === b.actor.name &&
  a.actor.carrying === b.actor.carrying &&
  a.actor.carryingLevel === b.actor.carryingLevel &&
  a.actor.carryingTempo === b.actor.carryingTempo &&
  a.actor.carryingStructure?.kind === b.actor.carryingStructure?.kind &&
  a.actor.carryingStructure?.lit === b.actor.carryingStructure?.lit &&
  a.actor.carryingStructure?.flipped === b.actor.carryingStructure?.flipped &&
  a.actor.action === b.actor.action);

/**
 * `onInput` receives the joystick direction while a finger or the mouse is held on the garden, and zero on release;
 * `run` is true while the knob is pulled into the outer run zone. `onFlick` receives the direction of a release
 * after a quick outward push to the edge when `canFlick` allows tackling.
 * `carriedId` is the speaker a character holds: it is drawn in that character's hands, not on the ground, while
 * its sound shadow follows the position it has in `speakers`. `markers` are pressable things placed in the garden.
 */
export function Scene({ me, actors, speakers, chairs, decorations, heldStructureKeys, wateredAt, mutedSpeakerIds, onInspectActor, carriedId, heldIds, chatRipples, markers, onInput, onJoystickStart, tackleStart, canFlick, onFlick, daylight }: { me: Point; actors: readonly Actor[]; speakers: readonly Speaker[]; chairs: readonly Chair[]; decorations?: readonly Decoration[]; heldStructureKeys?: ReadonlySet<string>; wateredAt?: Readonly<Record<string, number>>; mutedSpeakerIds?: ReadonlySet<string>; onInspectActor?: (peerId: string) => void; carriedId?: string | null; heldIds?: ReadonlySet<string>; chatRipples?: readonly ChatRipple[]; markers?: readonly Marker[]; onInput: (input: Point, run: boolean) => void; onJoystickStart?: () => void; tackleStart: number; canFlick: (now: number) => boolean; onFlick: (direction: Point) => void; daylight?: Daylight }) {
  const t = useT();
  const reducedEmoteMotion = useReducedEmoteMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const targetZoom = useRef(1);
  const zoomAnim = useRef(new Animated.Value(1)).current;
  /** The zoom in steps of 0.05, so the daylight layer can cover the whole view without redrawing every zoom frame. */
  const [coarseZoom, setCoarseZoom] = useState(1);
  useEffect(() => {
    const id = zoomAnim.addListener(({ value }) => {
      const stepped = Math.floor(value * 20) / 20;
      setCoarseZoom((current) => (current === stepped ? current : stepped));
    });
    return () => zoomAnim.removeListener(id);
  }, [zoomAnim]);
  // 빛을 내는 물건을 들거나 내려놓는 동안에는 매 프레임 다시 그려, 빛이 물건과 함께 부드럽게 움직이게 한다.
  const lightInMotion = !!daylight && daylight.lanternGlow > 0 && actors.some((actor) => {
    const look = actor.action?.look;
    return look === "campfire" || (typeof look === "object" && look.kind === "lantern" && look.lit);
  });
  const [, setLightFrame] = useState(0);
  useEffect(() => {
    if (!lightInMotion) return;
    let frame = requestAnimationFrame(function tick() {
      setLightFrame((count) => count + 1);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [lightInMotion]);
  const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number; run: boolean; tackleReady: boolean } | null>(null);
  const root = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = root.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    const stepZoom = (deltaY: number) => {
      targetZoom.current = nextZoom(targetZoom.current, deltaY);
      Animated.timing(zoomAnim, {
        toValue: targetZoom.current,
        duration: 180,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
    };
    const onWheel = (event: WheelEvent) => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      stepZoom(event.deltaY);
    };
    const isTypingTarget = (target: EventTarget | null) => target instanceof HTMLElement
      && (target.isContentEditable || !!target.closest('input, textarea, select, [role="textbox"]'));
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      const delta = zoomDeltaFromKey(event.code);
      if (delta === 0) return;
      event.preventDefault();
      stepZoom(delta);
    };
    node.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      node.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [zoomAnim]);
  const origin = useRef({ x: 0, y: 0 });
  const latest = useRef({ onInput, onJoystickStart, tackleStart, canFlick, onFlick });
  latest.current = { onInput, onJoystickStart, tackleStart, canFlick, onFlick };
  const touch = useRef({ x: 0, y: 0 });
  const track = useRef<StickTrack>([]);
  const joystickTouch = useRef<number | null>(null);

  const joystick = useMemo(() => {
    const readyFlick = (now: number) => {
      const direction = flickDirection(track.current, JOYSTICK_RADIUS, now, latest.current.tackleStart);
      return direction && latest.current.canFlick(now) ? direction : null;
    };
    const start = (pageX: number, pageY: number) => {
      latest.current.onJoystickStart?.();
      touch.current = { x: pageX, y: pageY };
      track.current = trackStick([], 0, 0, Date.now());
      setStick({ x: pageX - origin.current.x, y: pageY - origin.current.y, dx: 0, dy: 0, run: false, tackleReady: false });
    };
    const move = (pageX: number, pageY: number) => {
      const dx = pageX - touch.current.x;
      const dy = pageY - touch.current.y;
      const length = Math.hypot(dx, dy) || 1;
      const clamp = Math.min(1, JOYSTICK_RADIUS / length);
      const run = stickStage(dx, dy, JOYSTICK_RADIUS) === "run";
      const now = Date.now();
      track.current = trackStick(track.current, dx, dy, now);
      const tackleReady = !!readyFlick(now);
      setStick((current) => (current ? { ...current, dx: dx * clamp, dy: dy * clamp, run, tackleReady } : current));
      latest.current.onInput(joystickToInput(dx, dy, JOYSTICK_RADIUS), run);
    };
    /** `released` is false for a cancelled touch, which never tackles. */
    const finish = (released = true) => {
      const flick = released ? readyFlick(Date.now()) : null;
      track.current = [];
      setStick(null);
      latest.current.onInput({ x: 0, y: 0 }, false);
      if (flick) latest.current.onFlick(flick);
    };
    return { start, move, finish, readyFlick };
  }, []);

  const stickRunning = stick?.run;
  const stickTackleReady = stick?.tackleReady;
  useEffect(() => {
    if (!stickRunning) return;
    let frame: number;
    const refresh = () => {
      const tackleReady = !!joystick.readyFlick(Date.now());
      if (tackleReady !== stickTackleReady) {
        setStick((current) => current?.run && current.tackleReady !== tackleReady ? { ...current, tackleReady } : current);
      }
      frame = requestAnimationFrame(refresh);
    };
    frame = requestAnimationFrame(refresh);
    return () => cancelAnimationFrame(frame);
  }, [joystick, stickRunning, stickTackleReady]);

  // Mouse on the web: the drag starts on the garden, but moves and the release are followed on the whole window,
  // so letting go outside the garden (or outside the page) still ends the drag as a release and can flick. Touch
  // keeps its own handlers below.
  const joystickArea = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const node = joystickArea.current as unknown as HTMLElement | null;
    if (!node?.addEventListener) return;
    let pointer: number | null = null;
    const move = (event: PointerEvent) => {
      if (event.pointerId === pointer) joystick.move(event.pageX, event.pageY);
    };
    const end = (released: boolean) => (event?: Event) => {
      if (pointer === null || (event instanceof PointerEvent && event.pointerId !== pointer)) return;
      if (released && event instanceof PointerEvent) joystick.move(event.pageX, event.pageY);
      pointer = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      joystick.finish(released);
    };
    const release = end(true);
    const cancel = end(false);
    const down = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" || event.button !== 0 || pointer !== null || joystickTouch.current !== null) return;
      event.preventDefault();
      pointer = event.pointerId;
      joystick.start(event.pageX, event.pageY);
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("blur", cancel);
    };
    node.addEventListener("pointerdown", down);
    return () => {
      node.removeEventListener("pointerdown", down);
      cancel();
    };
  }, [joystick]);

  const finishTouch = ({ nativeEvent }: GestureResponderEvent, released: boolean) => {
    const item = joystickTouch.current === null ? undefined : Array.from(nativeEvent.changedTouches).find((point) => point.identifier === joystickTouch.current);
    if (!item) return;
    joystickTouch.current = null;
    // A fast thumb can cross into the run zone between the last move and lifting, so the lift position counts.
    if (released) joystick.move(item.pageX, item.pageY);
    joystick.finish(released);
  };
  const camera = place(me);
  const lights: LightSpot[] = [];
  const frameNow = Date.now();
  if (daylight && daylight.lanternGlow > 0) {
    const addLight = (point: Point, aboveGround: number, strength: number, color: string) => {
      const at = place(point);
      lights.push({ left: Math.round(at.left), top: Math.round(at.top - aboveGround), strength, color });
    };
    for (const decoration of decorations ?? []) {
      if (decoration.kind !== "lantern" || !isLanternLit(decoration) || heldStructureKeys?.has(`decoration:${decoration.id}`)) continue;
      addLight(decoration, LIGHT_ABOVE_GROUND, decoration.brightness ?? 1, LANTERN_LIGHT_COLOR);
    }
    for (const speaker of speakers) {
      if (speaker.id === carriedId || heldIds?.has(speaker.id) || mutedSpeakerIds?.has(speaker.id) ||
          lookOf(speaker.sound) !== "campfire") continue;
      const strength = campfireLightStrength(loudnessOf(speaker.sound));
      if (strength > 0) addLight(speaker, LIGHT_ABOVE_GROUND, strength, CAMPFIRE_LIGHT_COLOR);
    }
    for (const actor of actors) {
      // 들거나 내려놓는 동작 중에는 빛이 그려지는 물건을 그대로 따라 움직여, 바닥과 머리 위 사이를 끊김 없이 오간다.
      const moving = actor.action?.look;
      if (moving !== undefined) {
        const lit = moving === "campfire"
          ? { strength: campfireLightStrength(actor.carryingLoudness ?? 0), color: CAMPFIRE_LIGHT_COLOR }
          : typeof moving === "object" && moving.kind === "lantern" && moving.lit
            ? { strength: moving.brightness ?? 1, color: LANTERN_LIGHT_COLOR }
            : null;
        const spot = lit && lit.strength > 0 ? actionLightSpot(actor, frameNow) : null;
        if (lit && spot) lights.push({ ...spot, strength: lit.strength, color: lit.color });
        continue;
      }
      if (actor.carrying === "campfire") {
        const strength = campfireLightStrength(actor.carryingLoudness ?? 0);
        if (strength > 0) addLight(actor, CARRIED_LIGHT_ABOVE_GROUND, strength, CAMPFIRE_LIGHT_COLOR);
      } else if (!actor.carrying && actor.carryingStructure?.kind === "lantern" && actor.carryingStructure.lit) {
        addLight(actor, CARRIED_LIGHT_ABOVE_GROUND, actor.carryingStructure.brightness ?? 1, LANTERN_LIGHT_COLOR);
      }
    }
  }
  const cover = coverArea(camera, size, Math.max(coarseZoom - 0.05, 0.05));
  // 해와 달은 필드 뒤에서, 필드 양 끝을 지름으로 하는 타원 안의 호를 따라 한쪽 끝에서 떠 반대쪽 끝으로 진다.
  // 어둠 레이어는 그 자리를 둥글게 걷어내 밤에도 해와 달이 밝게 보이게 한다.
  const skyBody = daylight ? skyBodyAt(daylight.minutes) : null;
  const skyAt = skyBody ? skyArcPoint(skyBody, FIELD_RISE, FIELD_SET) : null;
  const clearings: Clearing[] = skyBody && skyAt
    ? [{ left: skyAt.left, top: skyAt.top, radius: Math.round(SKY_CLEAR_RADIUS), amount: 1, sky: FIELD_SKY }]
    : [];
  return (
    <View
      ref={root}
      testID="garden-scene"
      onLayout={(event) => {
        setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height });
        root.current?.measureInWindow((x, y) => {
          origin.current = { x, y };
        });
      }}
      style={{ flex: 1, overflow: "hidden", backgroundColor: colors.sky }}
    >
      <View
        ref={joystickArea}
        testID="garden-joystick"
        style={[StyleSheet.absoluteFill, NO_TOUCH_SCROLL]}
        onTouchStart={({ nativeEvent }) => {
          const item = nativeEvent.changedTouches[0];
          if (!item || joystickTouch.current !== null) return;
          joystickTouch.current = item.identifier;
          joystick.start(item.pageX, item.pageY);
        }}
        onTouchMove={({ nativeEvent }) => {
          const item = Array.from(nativeEvent.changedTouches).find((point) => point.identifier === joystickTouch.current);
          if (item) joystick.move(item.pageX, item.pageY);
        }}
        onTouchEnd={(event) => finishTouch(event, true)}
        onTouchCancel={(event) => finishTouch(event, false)}
      />
      <Animated.View pointerEvents="box-none" style={{ position: "absolute", left: size.width / 2, top: size.height / 2, width: 0, height: 0, transform: [{ scale: zoomAnim }] }}>
      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top: 0, transform: [{ translateX: -camera.left }, { translateY: -camera.top }] }}>
        {skyBody && skyAt && <SkyBodyView body={skyBody} x={skyAt.left} y={skyAt.top} />}
        <Ground />
        {speakers.map((speaker) => {
          if (mutedSpeakerIds?.has(speaker.id)) return null;
          const at = place(speaker);
          const shade = shadowSize(speaker.sound);
          return (
            <View key={"shade" + speaker.id} testID={"shadow-" + speaker.id} pointerEvents="none" style={{ position: "absolute", left: at.left - shade.width / 2, top: at.top - shade.height / 2 }}>
              <SoundShadow id={speaker.id} sound={speaker.sound} />
            </View>
          );
        })}
        {(chatRipples ?? []).map((ripple) => (
          <ChatRippleView key={ripple.id} ripple={ripple} />
        ))}
        {TREES.map((tree) => {
          const at = place(tree);
          return (
            <View key={"t" + tree.x + "-" + tree.y} pointerEvents="none" style={{ position: "absolute", left: at.left - TREE_SIZE.width / 2, top: at.top - TREE_SIZE.height + 8, zIndex: depth(tree) }}>
              <Tree kind={tree.kind} />
            </View>
          );
        })}
        {speakers.map((speaker) => {
          if (speaker.id === carriedId || heldIds?.has(speaker.id)) return null;
          const at = place(speaker);
          return (
            <View key={speaker.id} pointerEvents="none" style={{ position: "absolute", left: at.left - 70, top: at.top - SPEAKER_SIZE.height - 14, width: 140, alignItems: "center", zIndex: depth(speaker) }}>
              <View style={{ height: 18, backgroundColor: mutedSpeakerIds?.has(speaker.id) ? "#ebebeb" : "rgba(255,250,242,0.88)", borderRadius: 9, paddingHorizontal: 7, justifyContent: "center" }}>
                <T size={10.5} weight="700" tone="muted" lines={1}>{speaker.name || defaultSpeakerName(speaker.sound, t)}</T>
              </View>
              <GrayscaleContext.Provider value={mutedSpeakerIds?.has(speaker.id) ?? false}>
                <SourceArt look={lookOf(speaker.sound)} intensity={baseLevel(speaker.sound)} tempo={soundTempo(speaker.sound)} />
              </GrayscaleContext.Provider>
            </View>
          );
        })}
        {chairs.map((chair) => {
          if (heldStructureKeys?.has(`chair:${chair.id}`)) return null;
          const at = place(chair);
          return (
            <View key={chair.id} testID={`chair-${chair.id}`} pointerEvents="none" style={{ position: "absolute", left: at.left - CHAIR_SIZE.width / 2, top: at.top - CHAIR_SIZE.height + 5, zIndex: depth(chair) }}>
              {!!chair.name && <StructureName name={chair.name} />}
              <ChairArt flipped={chair.flipped} />
            </View>
          );
        })}
        {(decorations ?? []).map((decoration) => {
          if (heldStructureKeys?.has(`decoration:${decoration.id}`)) return null;
          const at = place(decoration);
          const itemSize = DECORATION_SIZES[decoration.kind];
          const watered = decoration.kind === "planter" ? wateredAt?.[decoration.id] : undefined;
          const lit = isLanternLit(decoration);
          return (
            <View key={decoration.id} testID={`decoration-${decoration.id}`} pointerEvents="none" style={{ position: "absolute", left: at.left - itemSize.width / 2, top: at.top - itemSize.height + 6, zIndex: depth(decoration) }}>
              {!!decoration.name && <StructureName name={decoration.name} />}
              <DecorationArt kind={decoration.kind} lit={lit} wet={watered !== undefined} />
              {watered !== undefined && <WaterDrops key={watered} reducedMotion={reducedEmoteMotion} />}
            </View>
          );
        })}
        {actors.map((actor) => <ActorMemo key={actor.id} actor={actor} onInspect={actor.id === "me" ? undefined : onInspectActor} reducedEmoteMotion={reducedEmoteMotion} />)}
        {daylight && <DaylightLayer daylight={daylight} lights={lights} clearings={clearings} {...cover} />}
        {(markers ?? []).map((marker) => {
          const at = place(marker);
          return (
            <View key={marker.id} pointerEvents="box-none" style={{ position: "absolute", left: at.left + marker.offsetX - MARKER_WIDTH / 2, top: at.top + marker.offsetY - 22, width: MARKER_WIDTH, height: 44, alignItems: "center", justifyContent: "center", zIndex: 100000 }}>
              {marker.content}
            </View>
          );
        })}
      </View>
      </Animated.View>
      {stick && (
        <View pointerEvents="none" style={{ position: "absolute", left: stick.x - JOYSTICK_RADIUS, top: stick.y - JOYSTICK_RADIUS, width: JOYSTICK_RADIUS * 2, height: JOYSTICK_RADIUS * 2, borderRadius: JOYSTICK_RADIUS, backgroundColor: "rgba(255,250,242,0.55)", borderWidth: 3, borderColor: "rgba(74,64,56,0.35)", alignItems: "center", justifyContent: "center" }}>
          <View style={{ position: "absolute", left: JOYSTICK_RADIUS - 3 - RUN_RING, top: JOYSTICK_RADIUS - 3 - RUN_RING, width: RUN_RING * 2, height: RUN_RING * 2, borderRadius: RUN_RING, borderWidth: 2, borderStyle: "dashed", borderColor: stick.run ? colors.mintDeep : "rgba(74,64,56,0.3)" }} />
          <View testID={stick.run ? "joystick-run" : "joystick-walk"} style={{ position: "absolute", left: JOYSTICK_RADIUS - 3 - 22 + stick.dx, top: JOYSTICK_RADIUS - 3 - 22 + stick.dy, width: 44, height: 44, borderRadius: 22, backgroundColor: stick.run ? colors.mint : colors.accent, borderWidth: 3, borderColor: stick.run ? colors.mintDeep : colors.accentDeep }} />
          {stick.tackleReady && (
            <Svg testID="joystick-tackle-ready" width={52} height={52} viewBox="0 0 24 24">
              <Circle cx={7} cy={7} r={2} fill={colors.ink} />
              <Path d="M8.5 11l4.5 4 3.5-3 3.5 1M13 15l6 3h3M2 14h4m-4 4h7" fill="none" stroke={colors.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          )}
        </View>
      )}
    </View>
  );
}
