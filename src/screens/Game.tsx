/**
 * The playable garden.
 * - `mine`: private offline garden kept on the device.
 * - `test`: development garden shared with other tabs on the same origin.
 * - `room`: P2P full-mesh online room coordinated by the room signaling socket.
 * - `public`: legacy server-relayed public garden (kept for compatibility).
 */
import * as Haptics from "expo-haptics";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, View, useWindowDimensions, type TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { HushClient } from "../api/client";
import { MeshPeerManager, type MeshDataMessage } from "../api/meshPeer";
import {
  ADMIN_KICKED_CODE as ROOM_ADMIN_KICKED_CODE,
  KICKED_CODE as ROOM_KICKED_CODE,
  REPLACED_CODE as ROOM_REPLACED_CODE,
  RoomSocket,
  roomSocketUrl,
} from "../api/roomSocket";
import { ADMIN_KICKED_CODE, GardenSocket, REPLACED_CODE, socketUrl } from "../api/socket";
import { connectTestGarden } from "../api/testGarden";
import { getDeviceId } from "../deviceId";
import { ApiError, EMPTY_ROOM_BLOCKS, canEditRoomSpeakers, roomTitle, type RoomBlocks, type Entry, type RemotePlayer, type RoomDetail, type RoomEntryResponse, type RoomMember, type RoomServerMessage, type ServerMessage, type User, type RoomSettingsPatch } from "../api/types";
import type { GardenAudio } from "../audio/engine";
import { onFloatingBubbleEvents, syncFloatingBubblePlaying } from "../audio/floatingBubble";
import { hidePlayback, onPlaybackButtons, showPlayback } from "../audio/session";
import { MyCharacters } from "../components/MyCharacters";
import { AdBanner } from "../components/AdBanner";
import { ChatLog } from "../components/ChatLog";
import { ConsentCard, LoginCard, MENU_CARD_WIDTH, MenuCard, NatureDownloadCard, PresetCard } from "../components/Panels";
import { countryFlag } from "../components/RoomLobby";
import { ROOM_PANEL_WIDTH, RoomPanel } from "../components/RoomPanel";
import { PlayerInfo } from "../components/PlayerInfo";
import { dismissToast, showMessage, showToast } from "../toasts";
import { loadNotices, showNotices } from "../api/notices";
import { GardenStatus } from "../components/GardenStatus";
import { BuildMenu } from "../components/BuildMenu";
import { TrashIcon } from "../components/TrashIcon";
import { EditorPanel } from "../components/EditorPanel";
import { BubbleMenu, type BubbleItem } from "../components/BubbleMenu";
import { SOUND_KEY_CODE, SoundButton } from "../components/SoundButton";
import { SpeakerEditor } from "../components/SpeakerEditor";
import { StructureEditor, type StructureEditorHandle } from "../components/StructureEditor";
import { clearPatch, startPatch, usePatchState } from "../audio/patchSession";
import { API_ORIGIN, TEST_GARDEN } from "../config";
import { actionDuration, actionKindOf, liftTravel, type ActionName, type GroundSpot } from "../domain/actions";
import { carriedState, heldSoundOf, speakerIdsBeingPutDown, type HeldSound } from "../domain/carried";
import { PICK_UP_TILES, resolveChatColor } from "../domain/characters";
import { BUBBLE_MS, CHAT_MAX_LENGTH, CHAT_RANGE, appendChatEntry, cleanMessage, cueFor, inChatRange, shouldNotifyNearbyChat, type ChatEntry } from "../domain/chat";
import {
  EMPTY_LOCAL_SEAT,
  MAX_CHAIRS,
  MAX_DECORATIONS,
  WATERED_MS,
  chairFacing,
  changeStructureKind,
  isLanternLit,
  setLanternBrightness,
  moveStructure,
  randomStructureKind,
  renameStructure,
  sameStructure,
  setChairFlipped,
  setLanternLit,
  applyLocalSeatAck,
  applyLocalSeatDenied,
  applyLocalStandAck,
  cancelOrStandRoomSeat,
  requestRoomSit,
  seatApproachAt,
  startSeatApproach,
  type CarriedStructure,
  type BuildableStructure,
  type Chair,
  type Decoration,
  type LocalSeatState,
  type SeatApproach,
  type StructureEdits,
} from "../domain/chairs";
import { addSpeaker, applyPreset, deletePreset, moveSpeaker, removeSpeaker, resetGarden, savePreset, updateSpeaker, upsertSpeaker, type MyGarden } from "../domain/garden";
import { MAX_SPEAKERS, audibleCount, defaultSound, lookOf, type Speaker, type SpeakerSound } from "../domain/sound";
import { MAX_STAMINA, RUN_SPEED, initialStaminaState, spendTackleStamina, stepStamina, type StaminaState } from "../domain/stamina";
import { TEST_GARDEN_START_MINUTES, TEST_TIME_STEP, daylightAt, daylightNow, formatClock, type Daylight, type RoomTime } from "../domain/daylight";
import { LATE_JOIN_MS, PARACHUTE_LAND_MS, PARACHUTE_MS } from "../domain/spawn";
import { BONK_MS, STUN_MS, TACKLE_EFFECT_MS, TACKLE_MS, TACKLE_SPEED, tackleTarget, type ImpactRole } from "../domain/tackle";
import { EMOTE_CHOICES, EMOTE_COOLDOWN_MS, EMOTE_DURATION_MS, EMOTE_ICONS, type ActiveEmote, type Emote } from "../domain/emotes";
import type { TextKey } from "../domain/text";
import { ROOM_SAVE_INTERVAL_MS, SpeakerSaves } from "../domain/speakerSave";
import { FOLLOW_IDLE_MS, followStep, held, remoteTarget, screenTiles, type RemoteTarget } from "../domain/follow";
import { GARDEN_SIZE, TILE_WIDTH, WALK_SPEED, clampToGarden, distance, keysToInput, step, toGarden, toScreen, updateMovementKey, type Point } from "../domain/world";
import { Scene, groundSpotFor, type Actor, type CarriedStructureLook, type ChatRipple, type Marker, type StructurePlacement } from "../game/Scene";
import { useReducedEmoteMotion } from "../game/EmoteOverlay";
import { useT } from "../i18n";
import { requestCoordinates } from "../location";
import { isNotificationWindowBackground, sendNearbyChatNotification } from "../notifications";
import type { Settings } from "../settings";
import { Btn, IconBtn, Input, MenuIcon, Modal, Slider, T, TEST_ONLY_MARK, colors } from "../ui";

type Panel = null | "menu" | "presets" | "login" | "room";
type ActionLook = NonNullable<Actor["action"]>["look"];
type GardenPlayer = RemotePlayer & { seatApproach?: SeatApproach };

function structureLiftTarget(held: CarriedStructure, chairs: readonly Chair[], decorations: readonly Decoration[]) {
  if (held.kind === "chair") {
    const point = chairs.find((chair) => chair.id === held.id);
    return point && { point, look: { kind: "chair", lit: true, flipped: point.flipped } satisfies CarriedStructureLook, belowFeet: 1 };
  }
  const point = decorations.find((item) => item.id === held.id);
  return point && { point, look: { kind: point.kind, lit: isLanternLit(point), brightness: point.brightness }, belowFeet: 2 };
}
const NO_CHAIRS: readonly Chair[] = [];
const NO_DECORATIONS: readonly Decoration[] = [];
const INITIAL_BUILD_BUTTON_WIDTH = 76;
type Link = "consent" | "entering" | "online" | "lost" | "replaced" | "adminClosed";

/** The key that lifts the nearest speaker or structure, or puts down the held one, matched by physical position. */
const LIFT_KEY_CODE = "KeyE";
/** The key for the nearest object's interaction (sit, stand, water, switch the light, or open/close the editor while holding). */
const ACTION_KEY_CODE = "KeyF";
/** The key that opens or closes the emote picker, matched by physical position. */
const EMOTE_KEY_CODE = "KeyQ";
/** Shortest gap between two room time messages while the host drags the time slider. */
const ROOM_TIME_SEND_MS = 120;
/** After the host's last time change, room updates keep the local time this long so late echoes do not pull it back. */
const ROOM_TIME_ECHO_HOLD_MS = 600;
/** Shortest gap between two lantern brightness messages to a room while the slider is dragged. */
const BRIGHTNESS_SEND_MS = 120;
/** How often the garden checks the clock for the time of day. */
const DAYLIGHT_REFRESH_MS = 30_000;
const SAVE_DELAY_MS = 350;
const RETRY_MS = 3000;
// const BONK_RANGE = 2.5;
// const BONK_COOLDOWN_MS = 1500;
const CHAT_COOLDOWN_MS = 900;
/** 같은 화분에 다시 물을 줄 수 있을 때까지의 간격이다. 서버의 간격과 같다. */
const WATER_GAP_MS = 600;
/** 아주 좁은 화면에서도 이모트 말풍선 두 개는 한 줄에 놓이는 너비이다. */
const BUBBLE_ROW_MIN = 100;

const newId = () => "s" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

const ENTER_ERRORS: Record<string, TextKey> = {
  RATE_LIMITED: "notice.rateLimited",
  GARDEN_FULL: "notice.gardenFull",
  ROOM_NOT_FOUND: "lobby.roomNotFound",
  ROOM_FULL: "lobby.roomFull",
  BANNED: "lobby.banned",
};
const NAME_ERRORS: Record<string, TextKey> = {
  NAME_NOT_ALLOWED: "name.notAllowed",
  NAME_SAVE_FAILED: "name.saveFailed",
  NAME_RATE_LIMITED: "name.rateLimited",
};

export function Game({
  mode,
  client,
  audio,
  settings,
  onSettings,
  garden,
  onGarden,
  initialRoom = null,
  onSyncAccount,
  onSaveSpeakerPreset,
  onDeleteSpeakerPreset,
  onExit,
}: {
  mode: "mine" | "public" | "room" | "test";
  client: HushClient;
  audio: GardenAudio;
  settings: Settings;
  onSettings: (settings: Settings) => void;
  garden: MyGarden;
  onGarden: (garden: MyGarden) => void;
  initialRoom?: RoomEntryResponse | null;
  onSyncAccount?: () => Promise<void>;
  onSaveSpeakerPreset?: (name: string, sound: SpeakerSound, presetId?: string) => Promise<void>;
  onDeleteSpeakerPreset?: (id: string) => Promise<void>;
  onExit: () => void;
}) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const [gardenHeight, setGardenHeight] = useState(0);
  const isRoom = mode === "room";
  const online = mode === "public" || isRoom;
  const isLocalTest = TEST_GARDEN && mode === "test" && Platform.OS === "web" && typeof BroadcastChannel === "function";
  const [testId] = useState(() => isLocalTest ? globalThis.crypto?.randomUUID?.() ?? newId() : "me");
  const testName = `${settings.name || t("name.me")} · ${testId.slice(-4)}`;
  const testPlace = t("status.test");
  const testIdentity = useRef({ name: testName, place: testPlace });
  testIdentity.current = { name: testName, place: testPlace };

  const [me, setMe] = useState<Point>(() => ({
    x: GARDEN_SIZE / 2 + (Math.random() - 0.5) * 2,
    y: GARDEN_SIZE / 2 + 1 + (Math.random() - 0.5) * 2,
  }));
  const [facing, setFacing] = useState<1 | -1>(1);
  const [walking, setWalking] = useState(false);
  const walkingRef = useRef(false);
  const [playing, setPlaying] = useState(audio.running);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    setPlaying(audio.running);
    return audio.subscribe(setPlaying);
  }, [audio]);

  const [panel, setPanel] = useState<Panel>(null);
  const panelRef = useRef<Panel>(null);
  panelRef.current = panel;
  const [carryId, setCarryId] = useState<string | null>(null);
  const [action, setAction] = useState<(Actor["action"] & { spot?: Point }) | undefined>(undefined);
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    if (!action?.spot) return;
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 33);
    return () => clearInterval(timer);
  }, [action]);
  const [editing, setEditing] = useState(false);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const structureEditorRef = useRef<StructureEditorHandle>(null);
  const [nameError, setNameError] = useState<TextKey | "">("");

  const [link, setLink] = useState<Link>(
    online ? (isRoom ? "entering" : settings.consent ? "entering" : "consent") : "online",
  );
  const linkRef = useRef<Link>(link);
  linkRef.current = link;
  const [enterError, setEnterError] = useState<TextKey | "">("");
  const [entry, setEntry] = useState<Entry | null>(initialRoom?.entry ?? null);
  const [roomDetail, setRoomDetail] = useState<RoomDetail | null>(initialRoom?.room ?? null);
  /** Test garden only: its time of day, set with the bottom slider; the test garden never follows a clock. */
  const [testMinutes, setTestMinutes] = useState(TEST_GARDEN_START_MINUTES);
  const clockZone = isRoom ? roomDetail?.hostTimeZone ?? null : null;
  const roomTime = isRoom ? roomDetail?.time : undefined;
  const readDaylight = useCallback(
    (): Daylight => mode === "test" ? daylightAt(testMinutes) : daylightNow(Date.now(), clockZone, roomTime),
    [clockZone, mode, roomTime, testMinutes],
  );
  const [daylight, setDaylight] = useState<Daylight>(readDaylight);
  useEffect(() => {
    const refresh = () => setDaylight((current) => {
      const next = readDaylight();
      return next.shade === current.shade && next.tint === current.tint && next.lanternGlow === current.lanternGlow && next.minutes === current.minutes ? current : next;
    });
    refresh();
    const timer = setInterval(refresh, DAYLIGHT_REFRESH_MS);
    return () => clearInterval(timer);
  }, [readDaylight]);
  const roomDetailRef = useRef<RoomDetail | null>(roomDetail);
  roomDetailRef.current = roomDetail;
  const [roomMembers, setRoomMembers] = useState<Record<string, RoomMember>>({});
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(null);
  const [roomBlocks, setRoomBlocks] = useState<RoomBlocks>(EMPTY_ROOM_BLOCKS);
  const roomBlocksRef = useRef(EMPTY_ROOM_BLOCKS);
  const [ownerKey, setOwnerKey] = useState<string | undefined>();
  const selectedMember = selectedPeerId ? roomMembers[selectedPeerId] : undefined;
  const inspectMember = useCallback((peerId: string) => {
    setPanel(null);
    setSelectedPeerId(peerId);
  }, []);
  const myJoinedAt = useRef(Date.now());
  const pendingInitialRoom = useRef<RoomEntryResponse | null>(initialRoom);

  const [publicSpeakers, setPublicSpeakers] = useState<Speaker[]>([]);
  const [roomChairs, setRoomChairs] = useState<Chair[] | undefined>();
  const roomChairsRef = useRef<Chair[] | undefined>(roomChairs);
  roomChairsRef.current = roomChairs;
  const [roomDecorations, setRoomDecorations] = useState<Decoration[] | undefined>();
  const roomDecorationsRef = useRef(roomDecorations);
  roomDecorationsRef.current = roomDecorations;
  const [roomSeatsSupported, setRoomSeatsSupported] = useState(false);
  const [roomSeats, setRoomSeats] = useState<Record<string, string>>({});
  const roomSeatsRef = useRef<Record<string, string>>(roomSeats);
  roomSeatsRef.current = roomSeats;
  const [localSeat, setLocalSeat] = useState<LocalSeatState>(EMPTY_LOCAL_SEAT);
  const localSeatRef = useRef<LocalSeatState>(localSeat);
  localSeatRef.current = localSeat;
  const [privateSeatChairId, setPrivateSeatChairId] = useState<string | null>(null);
  const privateSeatRef = useRef<string | null>(privateSeatChairId);
  privateSeatRef.current = privateSeatChairId;
  // 들고 있는 의자나 장식이다. 스피커와 합쳐 한 번에 하나만 든다.
  const [carriedStructure, setCarriedStructureState] = useState<CarriedStructure | null>(null);
  const carriedStructureRef = useRef<CarriedStructure | null>(null);
  const setCarriedStructure = useCallback((next: CarriedStructure | null) => {
    if (carriedStructureRef.current && carriedStructureRef.current.id !== next?.id) setEditing(false);
    carriedStructureRef.current = next;
    setCarriedStructureState(next);
  }, []);
  const pendingStructure = useRef<CarriedStructure | null>(null);
  // 방 서버가 구조물 옮기기, 물 주기, 랜턴 켜기를 지원하는지이다. 예전 서버에서는 이 동작들을 숨긴다.
  const [roomStructureActions, setRoomStructureActions] = useState(false);
  const [roomStructureDiscard, setRoomStructureDiscard] = useState(false);
  const [roomStructureBuild, setRoomStructureBuild] = useState(false);
  const [roomStructureEdit, setRoomStructureEdit] = useState(false);
  const [roomChairFlip, setRoomChairFlip] = useState(false);
  /** Whether the room's server can change a carried structure's kind. */
  const [roomKindChange, setRoomKindChange] = useState(false);
  const [wateredAt, setWateredAt] = useState<Record<string, number>>({});
  const lastWaterAt = useRef(0);
  const markWatered = useCallback((id: string) => {
    const at = Date.now();
    setWateredAt((current) => ({ ...current, [id]: at }));
    setTimeout(() => {
      if (!alive.current) return;
      setWateredAt((current) => {
        if (current[id] !== at) return current;
        const next = { ...current };
        delete next[id];
        return next;
      });
    }, WATERED_MS);
  }, []);
  const reducedMotion = useReducedEmoteMotion();
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const [seatApproach, setSeatApproach] = useState<SeatApproach>();
  const seatApproachRef = useRef<SeatApproach | undefined>(undefined);
  const [others, setOthers] = useState<Record<string, GardenPlayer>>({});
  const [motion, setMotion] = useState<Record<string, { facing: 1 | -1; walking: boolean }>>({});
  const [remoteActions, setRemoteActions] = useState<Record<string, Actor["action"]>>({});
  const [bonks, setBonks] = useState<Record<string, { role: ImpactRole; startedAt: number }>>({});
  // Parachute spawns by actor id ("me" for this player), cleared once the effect ends.
  const [spawns, setSpawns] = useState<Record<string, number>>({});
  const mySpawnAt = useRef(0);
  // When the garden last became reachable; players listed right after that are already standing.
  const reachedAt = useRef(0);
  const seenPlayers = useRef<Set<string>>(new Set());
  const bonkTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const remoteTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const pendingHold = useRef<Speaker | null>(null);
  const othersRef = useRef(others);
  othersRef.current = others;
  const motionRef = useRef(motion);
  motionRef.current = motion;
  const facingRef = useRef(facing);
  facingRef.current = facing;
  const carryIdRef = useRef(carryId);
  carryIdRef.current = carryId;
  const [bubbles, setBubbles] = useState<Record<string, { text: string; until: number }>>({});
  const [chatRipples, setChatRipples] = useState<ChatRipple[]>([]);
  const [chatLog, setChatLog] = useState<ChatEntry[]>([]);
  const nextChatId = useRef(0);
  const lastChatSentAt = useRef(0);
  const unreadChatTitle = useRef<string | null>(null);
  // const lastBonkAt = useRef(0);
  const stunUntilRef = useRef(0);
  const tackle = useRef<{ direction: Point; startedAt: number; until: number; hit: boolean } | null>(null);
  const changeSpeakersRef = useRef<(next: Speaker[], changedId?: string) => void>(() => undefined);
  const [buildOpen, setBuildOpen] = useState(false);
  const [buildButtonWidth, setBuildButtonWidth] = useState(INITIAL_BUILD_BUTTON_WIDTH);
  const buildOpenRef = useRef(false);
  const buildAvailable = useRef(false);
  const buildMenu = useRef<React.ComponentRef<typeof View>>(null);
  const buildTrigger = useRef<React.ComponentRef<typeof View>>(null);
  /** F 키가 실행할 가장 가까운 대상의 주 동작이다. 앉기, 물 주기, 랜턴 켜기, 내려놓기 중 하나이다. */
  const primaryActionRef = useRef<(() => void) | null>(null);
  /** Lifts the nearest liftable speaker or structure, or puts down the held one; the F key runs it. */
  const liftActionRef = useRef<(() => void) | null>(null);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const emoteOpenRef = useRef(false);
  const emotesAvailable = useRef(false);
  const emotePicker = useRef<React.ComponentRef<typeof View>>(null);
  const emoteTrigger = useRef<React.ComponentRef<typeof View>>(null);
  const [emoteCooling, setEmoteCooling] = useState(false);
  const [emotes, setEmotes] = useState<Record<string, ActiveEmote>>({});
  const lastEmoteSentAt = useRef(0);
  const closeBuildMenu = useCallback((restoreFocus = false) => {
    if (!buildOpenRef.current) return;
    buildOpenRef.current = false;
    setBuildOpen(false);
    if (restoreFocus && Platform.OS === "web") buildTrigger.current?.focus();
  }, []);
  const closeEmotePicker = useCallback((restoreFocus = false) => {
    if (!emoteOpenRef.current) return;
    emoteOpenRef.current = false;
    setEmoteOpen(false);
    if (restoreFocus && Platform.OS === "web") emoteTrigger.current?.focus();
  }, []);
  const toggleBuildMenu = useCallback(() => {
    if (buildOpenRef.current) {
      closeBuildMenu(true);
    } else if (buildAvailable.current) {
      closeEmotePicker();
      buildOpenRef.current = true;
      setBuildOpen(true);
    }
  }, [closeBuildMenu, closeEmotePicker]);
  const toggleEmotePicker = useCallback(() => {
    if (emoteOpenRef.current) {
      closeEmotePicker(true);
    } else if (emotesAvailable.current) {
      closeBuildMenu();
      emoteOpenRef.current = true;
      setEmoteOpen(true);
    }
  }, [closeBuildMenu, closeEmotePicker]);
  useEffect(() => {
    if (!emoteCooling) return;
    const timer = setTimeout(() => setEmoteCooling(false), Math.max(0, lastEmoteSentAt.current + EMOTE_COOLDOWN_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [emoteCooling]);
  const showEmote = useCallback((id: string, icon: Emote) => {
    const now = Date.now();
    setEmotes((current) => {
      if (current[id] && now - current[id].shownAt < EMOTE_COOLDOWN_MS) return current;
      return { ...current, [id]: { icon, shownAt: now } };
    });
  }, []);
  useEffect(() => {
    const entries = Object.values(emotes);
    if (!entries.length) return;
    const expiresAt = Math.min(...entries.map((entry) => entry.shownAt)) + EMOTE_DURATION_MS;
    const timer = setTimeout(() => {
      const now = Date.now();
      setEmotes((current) => Object.fromEntries(
        Object.entries(current).filter(([, entry]) => now - entry.shownAt < EMOTE_DURATION_MS),
      ));
    }, Math.max(0, expiresAt - Date.now()));
    return () => clearTimeout(timer);
  }, [emotes]);
  const [draft, setDraft] = useState("");
  const chatInput = useRef<React.ComponentRef<typeof TextInput>>(null);

  const staminaRef = useRef<StaminaState>(initialStaminaState());
  const [staminaUi, setStaminaUi] = useState<{ value: number; exhausted: boolean }>({
    value: MAX_STAMINA,
    exhausted: false,
  });
  const staminaUiRef = useRef(staminaUi);
  staminaUiRef.current = staminaUi;

  const placed = online ? publicSpeakers : garden.speakers;
  const chairs = (isRoom ? roomChairs : garden.chairs) ?? NO_CHAIRS;
  const decorations = (isRoom ? roomDecorations : garden.decorations) ?? NO_DECORATIONS;
  const heldStructureItem = (carriedStructure?.kind === "chair" ? chairs : decorations).find((item) => item.id === carriedStructure?.id);
  const mySeatedChairId = isRoom ? localSeat.seatedChairId : privateSeatChairId;
  const myPendingChairId = isRoom ? localSeat.pendingSitChairId : null;
  const chairById = useMemo(() => new Map(chairs.map((chair) => [chair.id, chair])), [chairs]);
  const seatByPeer = useMemo(() => {
    const map: Record<string, string> = {};
    for (const [chairId, peerId] of Object.entries(roomSeats)) {
      if (chairById.has(chairId)) map[peerId] = chairId;
    }
    return map;
  }, [roomSeats, chairById]);
  const seatByPeerRef = useRef<Record<string, string>>(seatByPeer);
  seatByPeerRef.current = seatByPeer;
  const carriedAt = useMemo((): Point => {
    if (!action?.spot || (action.name !== "lift" && action.name !== "putDown")) return me;
    const travel = liftTravel(actionKindOf(settings.character, settings.customCharacter), action.name, clock - action.startedAt);
    return { x: action.spot.x + (me.x - action.spot.x) * travel, y: action.spot.y + (me.y - action.spot.y) * travel };
  }, [action, clock, me, settings.character, settings.customCharacter]);
  const heldByOther = useMemo(() => {
    const map = new Map<string, RemotePlayer>();
    for (const player of Object.values(others)) {
      if (player.carrying) map.set(player.carrying, player);
    }
    return map;
  }, [others]);
  const heldIds = useMemo(() => {
    const set = new Set<string>(heldByOther.keys());
    if (carryId) set.add(carryId);
    // 남이 내려놓는 중인 스피커는 동작이 끝날 때까지 손에 든 모습만 그린다.
    for (const id of speakerIdsBeingPutDown(remoteActions, others)) set.add(id);
    return set;
  }, [heldByOther, carryId, remoteActions, others]);
  const speakers = useMemo(() => {
    if (!carryId && heldByOther.size === 0) return placed;
    return placed.map((speaker) => {
      if (speaker.id === carryId) return { ...speaker, x: carriedAt.x, y: carriedAt.y };
      const holder = heldByOther.get(speaker.id);
      return holder ? { ...speaker, x: holder.x, y: holder.y } : speaker;
    });
  }, [placed, carryId, carriedAt, heldByOther]);
  const placedRef = useRef(placed);
  placedRef.current = placed;
  const gardenRef = useRef(garden);
  gardenRef.current = garden;
  const acting = useRef(false);
  const myId = useRef(testId);
  const signedIn = !!entry?.user;
  const canEditOthers = isRoom
    ? !!roomDetail && canEditRoomSpeakers(roomDetail, myId.current, signedIn)
    : !online || !!entry?.canEdit;
  const canCreate = canEditOthers || (isRoom && signedIn && !!ownerKey);
  const canEditSpeaker = useCallback(
    (speaker: Speaker) => canEditOthers || (isRoom && signedIn && !!ownerKey && speaker.ownerKey === ownerKey),
    [canEditOthers, isRoom, signedIn, ownerKey],
  );
  const mutedSpeakerIds = useMemo(() => new Set(speakers
    .filter((speaker) => !!speaker.ownerKey && roomBlocks.blockedOwnerKeys.includes(speaker.ownerKey))
    .map((speaker) => speaker.id)), [speakers, roomBlocks]);
  const audibleSpeakers = useMemo(
    () => mutedSpeakerIds.size ? speakers.filter((speaker) => !mutedSpeakerIds.has(speaker.id)) : speakers,
    [speakers, mutedSpeakerIds],
  );
  const meRef = useRef(me);
  meRef.current = me;
  const joystick = useRef<Point>({ x: 0, y: 0 });
  /** True while the joystick knob is pulled into its outer run zone. */
  const joystickRun = useRef(false);
  const keys = useRef(new Set<string>());
  const socket = useRef<GardenSocket | null>(null);
  const roomSocket = useRef<RoomSocket | null>(null);
  const mesh = useRef<MeshPeerManager | null>(null);
  const localTest = useRef<ReturnType<typeof connectTestGarden> | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const onSettingsRef = useRef(onSettings);
  onSettingsRef.current = onSettings;
  const targets = useRef<Record<string, RemoteTarget>>({});
  /** The pace of the walk others were last told about; null once they were told it stopped. */
  const movedPaceRef = useRef<number | null>(null);
  const alive = useRef(true);

  const flash = useCallback((key: TextKey, values?: Record<string, string | number>) => showMessage(t(key, values)), [t]);

  // --- sound -------------------------------------------------------------------------------------------------
  useEffect(() => audio.setSpeakers(audibleSpeakers), [audio, audibleSpeakers]);
  const [askNature, setAskNature] = useState<{ bytes: number; answer: (yes: boolean) => void } | null>(null);
  const askDownload = useCallback((bytes: number) => {
    const choice = settingsRef.current.natureSounds;
    if (choice !== "ask") return Promise.resolve(choice === "yes");
    return new Promise<boolean>((answer) => setAskNature({ bytes, answer }));
  }, []);
  useEffect(() => startPatch(audio, askDownload), [audio, askDownload]);
  useEffect(() => void loadNotices(), []);
  const patch = usePatchState();
  const natureLock = patch?.phase === "ready" ? null : patch?.phase === "failed" ? "failed" : patch?.phase === "declined" ? "declined" : "loading";
  const answerNature = (yes: boolean, dontAsk = false) => {
    const next = yes ? "yes" : dontAsk ? "no" : settingsRef.current.natureSounds;
    if (next !== settingsRef.current.natureSounds) {
      settingsRef.current = { ...settingsRef.current, natureSounds: next };
      onSettings(settingsRef.current);
    }
    askNature?.answer(yes);
    setAskNature(null);
  };
  const downloadNature = () => {
    settingsRef.current = { ...settingsRef.current, natureSounds: "yes" };
    onSettings(settingsRef.current);
    startPatch(audio, async () => true, true);
  };
  const developer = {
    redownload: () => {
      settingsRef.current = { ...settingsRef.current, natureSounds: "ask" };
      onSettings(settingsRef.current);
      void clearPatch(audio).then(() => startPatch(audio, askDownload, true));
    },
    notice: () => {
      setPanel(null);
      showNotices([{ id: "dev-" + Date.now(), title: t("dev.sampleNotice") }], true);
    },
    notices: () => {
      setPanel(null);
      void loadNotices(true);
    },
    flash: () => {
      setPanel(null);
      flash("dev.sampleFlash");
    },
  };
  useEffect(() => audio.setListener(me), [audio, me]);
  useEffect(() => audio.setVolume(settings.volume), [audio, settings.volume]);
  useEffect(() => audio.setMono(settings.mono), [audio, settings.mono]);

  // Sync muted (earmuffs) status to room peers whenever playback state changes.
  useEffect(() => {
    if (isRoom && link === "online") {
      roomSocket.current?.mute(!playing);
    }
  }, [isRoom, link, playing]);

  // Sync appearance changes in room mode immediately.
  useEffect(() => {
    if (isRoom && link === "online") {
      roomSocket.current?.look(settings.character, settings.customCharacter || null);
    }
  }, [isRoom, link, settings.character, settings.customCharacter]);

  const place = online ? entry?.place ?? "" : t("status.mine");
  const togglePlay = useCallback(async () => {
    try {
      if (audio.running) {
        await audio.pause();
        setPlaying(false);
        void showPlayback(false, place);
      } else {
        await audio.start();
        setPlaying(true);
        void showPlayback(true, place);
      }
    } catch {
      flash("notice.soundFailed");
    }
  }, [audio, flash, place]);
  const togglePlayRef = useRef(togglePlay);
  togglePlayRef.current = togglePlay;

  // 테스트 정원은 들어오자마자 M 키를 한 번 누른 것처럼 소리를 끈 상태로 시작한다. 소리가 켜지는 순간을 기다렸다가 한 번만 끈다.
  useEffect(() => {
    if (mode !== "test") return;
    let done = false;
    const muteOnce = () => {
      if (done || !audio.running) return;
      done = true;
      void togglePlayRef.current();
    };
    muteOnce();
    const unsubscribe = audio.subscribe((running) => { if (running) muteOnce(); });
    return () => { done = true; unsubscribe(); };
  }, [audio, mode]);

  useEffect(() => {
    syncFloatingBubblePlaying(playing);
  }, [playing]);

  useEffect(() => {
    return onFloatingBubbleEvents(() => void togglePlayRef.current(), () => undefined);
  }, []);

  useEffect(() => {
    if (playing) void showPlayback(true, place);
    return onPlaybackButtons(
      () => void audio.start().then(() => alive.current && setPlaying(true)),
      () => void audio.pause().then(() => alive.current && setPlaying(false)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio, place]);

  useEffect(() => {
    // Effects can restart while the game and its animation timers are still mounted.
    alive.current = true;
    return () => {
      alive.current = false;
      for (const timer of Object.values(bonkTimers.current)) clearTimeout(timer);
      bonkTimers.current = {};
      for (const timer of Object.values(remoteTimers.current)) clearTimeout(timer);
      remoteTimers.current = {};
      void hidePlayback();
    };
  }, []);

  const triggerBonkEffect = useCallback((actorKey: string, role: ImpactRole) => {
    clearTimeout(bonkTimers.current[actorKey]);
    setBonks((current) => ({ ...current, [actorKey]: { role, startedAt: Date.now() } }));
    const duration = role === "swing" ? BONK_MS : role === "tackle" ? TACKLE_EFFECT_MS : STUN_MS;
    bonkTimers.current[actorKey] = setTimeout(() => {
      delete bonkTimers.current[actorKey];
      if (!alive.current) return;
      setBonks((current) => {
        if (!current[actorKey]) return current;
        const next = { ...current };
        delete next[actorKey];
        return next;
      });
    }, duration);
  }, []);

  const clearSeatApproach = useCallback(() => {
    seatApproachRef.current = undefined;
    setSeatApproach(undefined);
  }, []);

  const approachChair = useCallback((chair: Chair) => {
    const spot = { x: chair.x, y: chair.y };
    const approach = reducedMotionRef.current ? undefined : startSeatApproach(meRef.current, spot, Date.now());
    seatApproachRef.current = approach;
    setSeatApproach(approach);
    if (!approach) {
      meRef.current = spot;
      setMe(spot);
    }
    setFacing(chairFacing(chair));
  }, []);

  const standUp = useCallback(() => {
    clearSeatApproach();
    if (isRoom) {
      const { next, standChairId } = cancelOrStandRoomSeat(localSeatRef.current);
      if (next !== localSeatRef.current) {
        localSeatRef.current = next;
        setLocalSeat(next);
      }
      if (standChairId) {
        setRoomSeats((current) => {
          if (current[standChairId] !== myId.current) return current;
          const copy = { ...current };
          delete copy[standChairId];
          return copy;
        });
        roomSocket.current?.stand(standChairId);
      }
      return;
    }
    if (privateSeatRef.current) {
      privateSeatRef.current = null;
      setPrivateSeatChairId(null);
    }
  }, [clearSeatApproach, isRoom]);

  const sitOnChair = useCallback((chair: Chair) => {
    const now = Date.now();
    if (acting.current || carryIdRef.current || pendingHold.current || carriedStructureRef.current || pendingStructure.current || now < stunUntilRef.current || now < mySpawnAt.current + PARACHUTE_LAND_MS) return;
    closeBuildMenu();
    closeEmotePicker();
    if (isRoom) {
      if (!roomSeatsSupported) return;
      const occupant = roomSeatsRef.current[chair.id];
      if (occupant && occupant !== myId.current) {
        flash("seat.occupied");
        return;
      }
      const { next, send } = requestRoomSit(localSeatRef.current, chair.id);
      localSeatRef.current = next;
      setLocalSeat(next);
      if (send) roomSocket.current?.sit(chair.id);
      return;
    }
    privateSeatRef.current = chair.id;
    setPrivateSeatChairId(chair.id);
    approachChair(chair);
  }, [approachChair, closeBuildMenu, closeEmotePicker, flash, isRoom, roomSeatsSupported]);

  const canTackle = useCallback((now: number, flick: boolean) => {
    const { exhausted, stamina, sprinting } = staminaRef.current;
    const ready = flick ? !exhausted && stamina > 0 : sprinting;
    const seatedOrPending = isRoom
      ? !!(localSeatRef.current.seatedChairId || localSeatRef.current.pendingSitChairId)
      : !!privateSeatRef.current;
    return ready && !seatedOrPending && !acting.current && !panelRef.current && !carryIdRef.current && !carriedStructureRef.current &&
      linkRef.current === "online" && now >= stunUntilRef.current && now >= mySpawnAt.current + PARACHUTE_LAND_MS &&
      !tackle.current && (!isRoom || !!roomDetailRef.current?.allowInteraction);
  }, [isRoom]);

  /** Starts a slide in `direction`. A joystick flick can precede the first sprint frame. */
  const startTackle = useCallback((direction: Point, flick = false) => {
    const now = Date.now();
    const length = Math.hypot(direction.x, direction.y);
    if (length <= 0.05 || !canTackle(now, flick)) return;
    staminaRef.current = spendTackleStamina(staminaRef.current, now);
    tackle.current = { direction: { x: direction.x / length, y: direction.y / length }, startedAt: now, until: now + TACKLE_MS, hit: false };
    triggerBonkEffect("me", "tackle");
    audio.playTackle("slide");
    mesh.current?.broadcast({ t: "tackle", ...meRef.current });
    localTest.current?.broadcast({ t: "tackle", ...meRef.current });
  }, [audio, canTackle, triggerBonkEffect]);

  // --- movement + sprint stamina ---------------------------------------------------------------------------
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const pressed = new Map<string, string>();
    const isTypingTarget = (target: EventTarget | null) => target instanceof HTMLElement
      && (target.isContentEditable || !!target.closest('input, textarea, select, [role="textbox"]'));
    const update = (event: KeyboardEvent, down: boolean) => {
      if (updateMovementKey(pressed, event, down)) keys.current = new Set(pressed.values());
    };
    const clear = () => {
      pressed.clear();
      keys.current.clear();
    };
    const focusIn = (event: FocusEvent) => {
      if (isTypingTarget(event.target)) clear();
      if (!(event.target instanceof HTMLElement)) return;
      if (emoteOpenRef.current) {
        const picker = emotePicker.current as unknown as HTMLElement | null;
        if (picker?.contains(event.target)) {
          clear();
        } else if (event.target !== (emoteTrigger.current as unknown as HTMLElement | null)) {
          closeEmotePicker();
        }
      }
      if (buildOpenRef.current) {
        const menu = buildMenu.current as unknown as HTMLElement | null;
        if (menu?.contains(event.target)) {
          clear();
        } else if (event.target !== (buildTrigger.current as unknown as HTMLElement | null)) {
          closeBuildMenu();
        }
      }
    };
    const down = (event: KeyboardEvent) => {
      if (linkRef.current === "replaced" || linkRef.current === "adminClosed") return;
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      const typing = isTypingTarget(event.target);
      if (event.key === "Escape" && !event.repeat) {
        event.preventDefault();
        clear();
        if (buildOpenRef.current) closeBuildMenu(true);
        else if (emoteOpenRef.current) closeEmotePicker(true);
        else if (!panelRef.current && editingRef.current) {
          structureEditorRef.current?.commitName();
          setEditing(false);
        }
        else setPanel((open) => (open ? null : typing ? open : "menu"));
        return;
      }
      if (typing) return;
      const plainKey = !event.ctrlKey && !event.metaKey && !event.altKey;
      if (event.code === "KeyB" && !event.repeat && plainKey && buildAvailable.current) {
        event.preventDefault();
        clear();
        toggleBuildMenu();
        return;
      }
      if (event.code === EMOTE_KEY_CODE && !event.repeat && plainKey && emotesAvailable.current) {
        event.preventDefault();
        clear();
        toggleEmotePicker();
        return;
      }
      if (buildOpenRef.current) {
        const menu = buildMenu.current as unknown as HTMLElement | null;
        if (plainKey && (event.key === "ArrowDown" || event.key === "ArrowUp") && menu) {
          event.preventDefault();
          const choices = [...menu.querySelectorAll<HTMLElement>('[role="button"]:not([aria-disabled="true"])')];
          if (choices.length) {
            const current = event.target instanceof HTMLElement ? choices.indexOf(event.target) : -1;
            const offset = event.key === "ArrowDown" ? 1 : -1;
            const nextIndex = current === -1 ? (offset === 1 ? 0 : choices.length - 1) : (current + offset + choices.length) % choices.length;
            choices[nextIndex]?.focus();
          }
        }
        return;
      }
      const picker = emotePicker.current as unknown as HTMLElement | null;
      if (emoteOpenRef.current && event.target instanceof HTMLElement && picker?.contains(event.target)) {
        if (plainKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
          event.preventDefault();
          const choices = [...picker.querySelectorAll<HTMLElement>('[role="button"]')];
          const current = choices.indexOf(event.target);
          const offset = event.key === "ArrowRight" ? 1 : -1;
          choices[(current + offset + choices.length) % choices.length]?.focus();
        }
        return;
      }
      if (event.code === ACTION_KEY_CODE && !event.repeat && plainKey && !panelRef.current && !emoteOpenRef.current) {
        const seated = isRoom ? localSeatRef.current.seatedChairId : privateSeatRef.current;
        if (seated) {
          event.preventDefault();
          standUp();
          return;
        }
        if (primaryActionRef.current) {
          event.preventDefault();
          clear();
          primaryActionRef.current();
          return;
        }
      }
      if (event.code === LIFT_KEY_CODE && !event.repeat && plainKey && !panelRef.current && !emoteOpenRef.current && liftActionRef.current) {
        event.preventDefault();
        clear();
        liftActionRef.current();
        return;
      }
      if (event.key === "Enter" && !event.repeat && plainKey) {
        if (
          event.target !== (emoteTrigger.current as unknown as HTMLElement | null) &&
          event.target !== (buildTrigger.current as unknown as HTMLElement | null) &&
          !panelRef.current &&
          chatInput.current
        ) {
          event.preventDefault();
          clear();
          chatInput.current.focus();
        }
        return;
      }
      // 태클은 Shift를 누른 채(달리는 중) Z를 누른다.
      if (event.code === "KeyZ" && !event.repeat && plainKey) {
        if (keys.current.has("Shift")) {
          const stick = joystick.current;
          startTackle(stick.x || stick.y ? stick : keysToInput(keys.current));
        }
        return;
      }
      if (event.code === SOUND_KEY_CODE && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        void togglePlayRef.current();
        return;
      }
      if (event.key.startsWith("Arrow")) event.preventDefault();
      update(event, true);
    };
    // Capture releases before a text input or another control can stop them from bubbling.
    const up = (event: KeyboardEvent) => update(event, false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up, true);
    window.addEventListener("focusin", focusIn);
    window.addEventListener("blur", clear);
    document.addEventListener("visibilitychange", clear);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("focusin", focusIn);
      window.removeEventListener("blur", clear);
      document.removeEventListener("visibilitychange", clear);
      clear();
    };
  }, [closeBuildMenu, closeEmotePicker, isRoom, standUp, startTackle, toggleBuildMenu, toggleEmotePicker]);

  useEffect(() => {
    let frame = 0;
    let last = Date.now();
    const tick = () => {
      frame = requestAnimationFrame(tick);
      const now = Date.now();
      const previous = last;
      const seconds = (now - previous) / 1000;
      last = now;
      const stick = joystick.current;
      // Landing under the parachute holds the character still, like a stun.
      const stunned = now < stunUntilRef.current || now < mySpawnAt.current + PARACHUTE_LAND_MS;
      const input = acting.current || stunned ? { x: 0, y: 0 } : stick.x || stick.y ? stick : keysToInput(keys.current);
      const dive = tackle.current;
      if (dive && (stunned || now >= dive.until)) tackle.current = null;
      const diving = dive && !stunned && previous < dive.until ? dive : null;
      const active = !diving && Math.hypot(input.x, input.y) > 0.05;
      if (active) {
        const seatedOrPending = isRoom
          ? !!(localSeatRef.current.seatedChairId || localSeatRef.current.pendingSitChairId)
          : !!privateSeatRef.current;
        if (seatedOrPending) standUp();
      }
      const approach = seatApproachRef.current;
      if (approach) {
        const seatId = isRoom ? localSeatRef.current.seatedChairId : privateSeatRef.current;
        const chairs = isRoom ? roomChairsRef.current : gardenRef.current.chairs;
        if (!seatId || !chairs?.some((chair) => chair.id === seatId)) {
          standUp();
        } else {
          const sample = seatApproachAt(approach, now);
          const finished = sample.done || reducedMotionRef.current;
          const position = finished ? approach.to : { x: sample.x, y: sample.y };
          if (position.x !== meRef.current.x || position.y !== meRef.current.y) {
            meRef.current = position;
            setMe(position);
          }
          if (finished) clearSeatApproach();
        }
      }
      if (active !== walkingRef.current) {
        walkingRef.current = active;
        setWalking(active);
      }

      const wantsSprint = keys.current.has("Shift") || joystickRun.current;
      const nextStamina = stepStamina(staminaRef.current, wantsSprint, active, seconds, now);
      staminaRef.current = nextStamina;
      const isFull = nextStamina.stamina >= MAX_STAMINA;
      const wasFull = staminaUiRef.current.value >= MAX_STAMINA;
      if (
        Math.round(nextStamina.stamina) !== Math.round(staminaUiRef.current.value) ||
        isFull !== wasFull ||
        nextStamina.exhausted !== staminaUiRef.current.exhausted
      ) {
        const ui = { value: isFull ? MAX_STAMINA : nextStamina.stamina, exhausted: nextStamina.exhausted };
        staminaUiRef.current = ui;
        setStaminaUi(ui);
      }

      if (!active && !diving && movedPaceRef.current !== null) {
        if (isRoom) mesh.current?.stop();
        else localTest.current?.broadcast({ t: "move", ...meRef.current, speed: movedPaceRef.current, stop: true });
        movedPaceRef.current = null;
      }

      if (active || diving) {
        const direction = diving?.direction ?? input;
        const speed = diving ? TACKLE_SPEED : nextStamina.sprinting ? RUN_SPEED : WALK_SPEED;
        const duration = diving ? (Math.min(now, diving.until) - Math.max(previous, diving.startedAt)) / 1000 : seconds;
        const current = meRef.current;
        const next = step(current, direction, duration, speed);
        if (next.x !== current.x || next.y !== current.y) {
          meRef.current = next;
          setMe(next);
          // A half-pushed joystick walks slower; others draw the character at the same speed.
          const pace = speed * Math.min(1, Math.hypot(direction.x, direction.y));
          if (isRoom || isLocalTest) movedPaceRef.current = pace;
          if (isRoom) mesh.current?.move(next, pace);
          else if (isLocalTest) localTest.current?.broadcast({ t: "move", ...next, speed: pace });
          else socket.current?.move(next);
        }
        if (diving && !diving.hit && (isLocalTest || (isRoom && roomDetailRef.current?.allowInteraction))) {
          const candidates = Object.values(othersRef.current).filter((player) => !roomBlocksRef.current.blockedPeerIds.includes(player.id));
          const target = tackleTarget(current, next, candidates);
          if (target) {
            diving.hit = true;
            triggerBonkEffect(target.id, "knockdown");
            audio.playTackle("impact", target);
            mesh.current?.broadcast({ t: "tackle", targetId: target.id, ...next });
            localTest.current?.broadcast({ t: "tackle", targetId: target.id, ...next });
          }
        }
        if (direction.x > 0.1) setFacing(1);
        else if (direction.x < -0.1) setFacing(-1);
      }

      const moves = targets.current;
      if (Object.keys(moves).length) {
        setOthers((current) => {
          let changed = false;
          const next = { ...current };
          const arrived: string[] = [];
          const walkers: Record<string, 1 | -1 | 0> = {};
          for (const id of Object.keys(moves)) {
            const player = next[id];
            const target = moves[id];
            if (!player) {
              delete moves[id];
              continue;
            }
            const at = followStep(player, target, seconds);
            if (at.x === player.x && at.y === player.y) {
              // Waiting at the newest position: the walk goes on until no newer one has come for a while.
              if (now - target.at > FOLLOW_IDLE_MS) {
                delete moves[id];
                arrived.push(id);
              }
              continue;
            }
            if (at.snapped) arrived.push(id);
            else {
              const side = at.x - player.x - (at.y - player.y);
              // A small correction back to where the sender stopped does not turn the character round.
              const correcting = target.stop && screenTiles(player, target) < 0.3;
              walkers[id] = correcting ? 0 : side > 0.001 ? 1 : side < -0.001 ? -1 : 0;
            }
            next[id] = { ...player, x: at.x, y: at.y };
            changed = true;
          }
          if (arrived.length || Object.keys(walkers).length) {
            setMotion((before) => {
              let moved = false;
              const after = { ...before };
              for (const id of arrived) {
                if (after[id]?.walking) {
                  after[id] = { ...after[id], walking: false };
                  moved = true;
                }
              }
              for (const id of Object.keys(walkers)) {
                const side = walkers[id] || after[id]?.facing || 1;
                if (!after[id]?.walking || after[id].facing !== side) {
                  after[id] = { facing: side, walking: true };
                  moved = true;
                }
              }
              return moved ? after : before;
            });
          }
          return changed ? next : current;
        });
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [audio, clearSeatApproach, isLocalTest, isRoom, standUp, triggerBonkEffect]);

  const play = useCallback((name: ActionName, look: ActionLook, after: () => void, ground?: GroundSpot, spot?: Point, placement?: StructurePlacement, sound?: HeldSound) => {
    acting.current = true;
    setAction({ name, startedAt: Date.now(), look, ground, spot, placement, sound });
    setTimeout(() => {
      if (!alive.current) return;
      acting.current = false;
      setAction(undefined);
      after();
    }, actionDuration(actionKindOf(settingsRef.current.character, settingsRef.current.customCharacter), name));
  }, []);

  const playRemote = useCallback((playerId: string, kind: ReturnType<typeof actionKindOf>, name: ActionName, look: ActionLook, ground?: GroundSpot, placement?: StructurePlacement, sound?: HeldSound) => {
    clearTimeout(remoteTimers.current[playerId]);
    setRemoteActions((current) => ({ ...current, [playerId]: { name, startedAt: Date.now(), look, ground, placement, sound } }));
    remoteTimers.current[playerId] = setTimeout(() => {
      delete remoteTimers.current[playerId];
      if (!alive.current) return;
      setRemoteActions((current) => {
        if (!current[playerId]) return current;
        const next = { ...current };
        delete next[playerId];
        return next;
      });
    }, actionDuration(kind, name));
  }, []);

  /** The sound of the speaker another player holds, for an action message that only names how it looks. */
  const remoteHeldSound = useCallback((id: string | undefined) =>
    heldSoundOf(placedRef.current.find((speaker) => speaker.id === id), roomBlocksRef.current.blockedOwnerKeys), []);

  const dropStructureRef = useRef<(spot?: Point) => void>(() => undefined);
  const stunPlayer = useCallback(() => {
    stunUntilRef.current = Math.max(stunUntilRef.current, Date.now() + STUN_MS);
    tackle.current = null;
    pendingHold.current = null;
    standUp();
    dropStructureRef.current(clampToGarden(meRef.current));
    const droppedId = carryIdRef.current;
    if (!droppedId) return;
    const dropSpot = clampToGarden(meRef.current);
    carryIdRef.current = null;
    setCarryId(null);
    setEditing(false);
    roomSocket.current?.release(droppedId, dropSpot, facingRef.current);
    if (placedRef.current.some((speaker) => speaker.id === droppedId)) {
      changeSpeakersRef.current(moveSpeaker(placedRef.current, droppedId, dropSpot), droppedId);
    }
  }, [standUp]);

  const receiveTackle = useCallback((fromPeerId: string, message: Extract<MeshDataMessage, { t: "tackle" }>) => {
    if (!othersRef.current[fromPeerId]) return;
    if (!message.targetId) {
      triggerBonkEffect(fromPeerId, "tackle");
      audio.playTackle("slide", message);
      return;
    }
    if (message.targetId === fromPeerId) return;
    const mine = message.targetId === myId.current;
    const target = mine ? meRef.current : othersRef.current[message.targetId];
    if (!target || distance(target, message) > 1.5) return;
    triggerBonkEffect(mine ? "me" : message.targetId, "knockdown");
    const walk = targets.current[message.targetId];
    if (walk) targets.current[message.targetId] = held(walk);
    if (!roomBlocksRef.current.blockedPeerIds.includes(message.targetId)) {
      audio.playTackle("impact", mine ? undefined : target);
    }
    if (mine) stunPlayer();
  }, [audio, stunPlayer, triggerBonkEffect]);

  const receiveChat = useCallback(
    (payload: { senderId: string; name: string; text: string; color?: string; x: number; y: number }) => {
      const mine = payload.senderId === myId.current;
      const at = Date.now();
      nextChatId.current += 1;
      const rippleId = `${at}-${nextChatId.current}`;
      const rippleColor = mine
        ? resolveChatColor(settingsRef.current.character, settingsRef.current.chatColor)
        : payload.color || resolveChatColor(othersRef.current[payload.senderId]?.character ?? "bunny");
      const rippleAt = mine ? meRef.current : othersRef.current[payload.senderId] ?? { x: payload.x, y: payload.y };
      if (mine || playingRef.current) {
        setChatRipples((current) => [...current, { id: rippleId, x: rippleAt.x, y: rippleAt.y, color: rippleColor }]);
        setTimeout(() => {
          if (!alive.current) return;
          setChatRipples((current) => current.filter((item) => item.id !== rippleId));
        }, 1850);
        setBubbles((current) => ({
          ...current,
          [mine ? "me" : payload.senderId]: { text: (mine ? "" : payload.name + ": ") + payload.text, until: at + BUBBLE_MS },
        }));
      }
      // Always record nearby chat in the log even while wearing earmuffs (AFK mode).
      setChatLog((current) =>
        appendChatEntry(current, { id: rippleId, senderId: payload.senderId, name: payload.name, text: payload.text, at, mine }),
      );
      if (!mine && playingRef.current) {
        const cue = cueFor(meRef.current, { x: payload.x, y: payload.y });
        if (cue) {
          audio.cue(cue, settingsRef.current.cue);
          if (Platform.OS !== "web" && settingsRef.current.cue !== "off") {
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          }
        }
      }
      if (Platform.OS === "web" && shouldNotifyNearbyChat({
        mine,
        enabled: settingsRef.current.chatNotifications,
        background: isNotificationWindowBackground(),
        testGarden: isLocalTest,
      })) {
        void sendNearbyChatNotification(payload.name, payload.text).then((accepted) => {
          if (accepted || !alive.current || !settingsRef.current.chatNotifications) return;
          showMessage(`${payload.name}: ${payload.text}`);
          if (unreadChatTitle.current === null && (isLocalTest || isNotificationWindowBackground())) {
            unreadChatTitle.current = document.title;
            document.title = `● ${document.title}`;
          }
        });
      }
    },
    [audio, isLocalTest],
  );

  useEffect(() => {
    if (Platform.OS !== "web") return;
    const clearUnread = () => {
      const title = unreadChatTitle.current;
      if (title === null) return;
      if (document.title === `● ${title}`) document.title = title;
      unreadChatTitle.current = null;
    };
    window.addEventListener("focus", clearUnread);
    window.addEventListener("pointerdown", clearUnread);
    window.addEventListener("keydown", clearUnread);
    return () => {
      window.removeEventListener("focus", clearUnread);
      window.removeEventListener("pointerdown", clearUnread);
      window.removeEventListener("keydown", clearUnread);
      clearUnread();
    };
  }, []);

  const receivePeerChat = useCallback((senderId: string, message: Extract<MeshDataMessage, { t: "chat" }>) => {
    const sender = othersRef.current[senderId];
    const at = targets.current[senderId] ?? sender ?? message;
    const text = cleanMessage(message.text);
    if (!text || !inChatRange(meRef.current, at)) return;
    receiveChat({ senderId, name: sender?.name || "?", text, color: message.color, x: at.x, y: at.y });
  }, [receiveChat]);

  useEffect(() => {
    if (!isLocalTest) return;
    const session = connectTestGarden({
      id: testId,
      readPlayer: () => ({
        id: testId,
        ...meRef.current,
        ...testIdentity.current,
        character: settingsRef.current.character,
        custom: settingsRef.current.customCharacter || undefined,
        muted: !playingRef.current,
      }),
      onPlayer: (player) => {
        setOthers((current) => {
          const existing = current[player.id];
          const updated = existing ? { ...player, x: existing.x, y: existing.y } : player;
          return { ...current, [player.id]: updated };
        });
      },
      onAction: (id, message) => {
        if (message.t === "move") targets.current[id] = remoteTarget(targets.current[id], message, Date.now(), message.speed, message.stop, othersRef.current[id]);
        else if (message.t === "chat") receivePeerChat(id, message);
        else if (message.t === "emote") showEmote(id, message.emote);
        else receiveTackle(id, message);
      },
      onLeave: (id) => {
        delete targets.current[id];
        setOthers((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
        setMotion((current) => {
          const next = { ...current };
          delete next[id];
          return next;
        });
      },
    });
    localTest.current = session;
    return () => {
      localTest.current = null;
      session.close();
    };
  }, [isLocalTest, testId, receivePeerChat, receiveTackle, showEmote]);

  useEffect(() => {
    localTest.current?.refresh();
  }, [testName, testPlace, settings.character, settings.customCharacter, playing]);

  // --- P2P Room Mode -----------------------------------------------------------------------------------------
  const handleMeshMessage = useCallback(
    (fromPeerId: string, message: MeshDataMessage) => {
      if ((message.t === "chat" || message.t === "tackle" || message.t === "bonk" || message.t === "emote") && roomBlocksRef.current.blockedPeerIds.includes(fromPeerId)) return;
      switch (message.t) {
        case "helloPos": {
          if (seatByPeerRef.current[fromPeerId]) break;
          delete targets.current[fromPeerId];
          setOthers((current) =>
            current[fromPeerId] ? { ...current, [fromPeerId]: { ...current[fromPeerId], x: message.x, y: message.y } } : current,
          );
          break;
        }
        case "move": {
          if (seatByPeerRef.current[fromPeerId]) break;
          targets.current[fromPeerId] = remoteTarget(targets.current[fromPeerId], message, Date.now(), message.speed, message.stop, othersRef.current[fromPeerId]);
          break;
        }
        case "action": {
          const other = othersRef.current[fromPeerId];
          const walk = targets.current[fromPeerId];
          if (walk) targets.current[fromPeerId] = held(walk);
          if (!other) break;
          const kind = actionKindOf(other.character, other.custom);
          if ("structure" in message) {
            // 들고 있다고 알려진 구조물만, 내 배치에 있는 모양대로 버리는 동작을 그린다.
            const target = sameStructure(other.carryingStructure, message.structure)
              ? structureLiftTarget(message.structure, roomChairsRef.current ?? [], roomDecorationsRef.current ?? [])
              : undefined;
            if (target) playRemote(fromPeerId, kind, "discard", target.look);
          } else playRemote(fromPeerId, kind, message.name, message.look, undefined, undefined, remoteHeldSound(other.carrying));
          break;
        }
        case "chat": {
          receivePeerChat(fromPeerId, message);
          break;
        }
        case "emote": {
          if (othersRef.current[fromPeerId]) showEmote(fromPeerId, message.emote);
          break;
        }
        case "tackle": {
          if (roomDetailRef.current?.allowInteraction) receiveTackle(fromPeerId, message);
          break;
        }
        case "bonk": {
          if (!roomDetailRef.current?.allowInteraction) return;
          triggerBonkEffect(fromPeerId, "swing");
          triggerBonkEffect(message.targetId === myId.current ? "me" : message.targetId, "hit");
          if (message.targetId === myId.current) stunPlayer();
          const sender = othersRef.current[fromPeerId];
          const at = sender ? { x: sender.x, y: sender.y } : { x: message.x, y: message.y };
          const dist = distance(meRef.current, at);
          if (dist <= CHAT_RANGE && playingRef.current) {
            const closeness = 1 - dist / CHAT_RANGE;
            const dx = toScreen(at).x - toScreen(meRef.current).x;
            const pan = Math.max(-1, Math.min(1, dx / (CHAT_RANGE * (TILE_WIDTH / 2))));
            audio.playBonk(pan, 0.35 + 0.65 * closeness);
          }
          break;
        }
      }
    },
    [audio, playRemote, receivePeerChat, receiveTackle, showEmote, stunPlayer, triggerBonkEffect],
  );

  const receiveRoom = useCallback(
    (message: RoomServerMessage) => {
      switch (message.t) {
        case "roomHello": {
          myId.current = message.peerId;
          roomBlocksRef.current = message.blocks;
          setRoomBlocks(message.blocks);
          setOwnerKey(message.ownerKey);
          setSelectedPeerId(null);
          myJoinedAt.current = Date.now();
          setRoomDetail(message.room);
          setPublicSpeakers(message.speakers);
          roomChairsRef.current = message.chairs;
          setRoomChairs(message.chairs);
          roomDecorationsRef.current = message.decorations;
          setRoomDecorations(message.decorations);
          setRoomStructureDiscard(message.structureDiscard === true);
          setRoomStructureBuild(message.structureBuild === true);
          setRoomStructureEdit(message.structureEdit === true);
          setRoomChairFlip(message.chairFlip === true);
          setRoomKindChange(message.structureKindChange === true);
          setRoomSeatsSupported(message.seats !== undefined);
          setRoomStructureActions(message.structureActions === true);
          pendingStructure.current = null;
          setCarriedStructure(null);
          setWateredAt({});
          const initialSeats: Record<string, string> = {};
          const initialChairMap = new Map((message.chairs ?? []).map((chair) => [chair.id, chair]));
          const seatPosByPeer = new Map<string, Point>();
          for (const seat of message.seats ?? []) {
            const chair = initialChairMap.get(seat.chairId);
            if (!chair) continue;
            initialSeats[seat.chairId] = seat.peerId;
            seatPosByPeer.set(seat.peerId, { x: chair.x, y: chair.y });
          }
          roomSeatsRef.current = initialSeats;
          setRoomSeats(initialSeats);
          clearSeatApproach();
          localSeatRef.current = EMPTY_LOCAL_SEAT;
          setLocalSeat(EMPTY_LOCAL_SEAT);
          const center = GARDEN_SIZE / 2;
          const nextMembers: Record<string, RoomMember> = {};
          const nextOthers: Record<string, RemotePlayer> = {};
          for (const member of message.members) {
            const seatPos = seatPosByPeer.get(member.peerId);
            nextMembers[member.peerId] = member;
            nextOthers[member.peerId] = {
              id: member.peerId,
              name: member.name,
              place: member.place,
              character: member.character,
              custom: member.custom,
              muted: member.muted,
              carrying: member.carrying,
              carryingStructure: member.carryingStructure,
              x: seatPos ? seatPos.x : center,
              y: seatPos ? seatPos.y : center,
            };
          }
          setRoomMembers(nextMembers);
          setOthers(nextOthers);
          for (const timer of Object.values(remoteTimers.current)) clearTimeout(timer);
          remoteTimers.current = {};
          setRemoteActions({});
          for (const timer of Object.values(bonkTimers.current)) clearTimeout(timer);
          bonkTimers.current = {};
          setBonks({});
          stunUntilRef.current = 0;
          tackle.current = null;
          pendingHold.current = null;
          targets.current = {};

          mesh.current?.closeAll();
          const nextMesh = new MeshPeerManager(
            message.peerId,
            (to, payload) => roomSocket.current?.signal(to, payload),
            handleMeshMessage,
            () => meRef.current,
            undefined,
            (to, data) => roomSocket.current?.relay(to, data),
          );
          mesh.current = nextMesh;
          for (const member of message.members) {
            nextMesh.connectPeer(member.peerId);
          }
          roomSocket.current?.mute(!playingRef.current);
          setLink("online");
          break;
        }
        case "peerJoined": {
          const m = message.member;
          const center = GARDEN_SIZE / 2;
          setRoomMembers((cur) => ({ ...cur, [m.peerId]: m }));
          setOthers((cur) => ({
            ...cur,
            [m.peerId]: {
              id: m.peerId,
              name: m.name,
              place: m.place,
              character: m.character,
              custom: m.custom,
              muted: m.muted,
              carrying: m.carrying,
              carryingStructure: m.carryingStructure,
              x: center,
              y: center,
            },
          }));
          mesh.current?.connectPeer(m.peerId);
          break;
        }
        case "peerLeft": {
          mesh.current?.removePeer(message.peerId);
          delete targets.current[message.peerId];
          clearTimeout(remoteTimers.current[message.peerId]);
          delete remoteTimers.current[message.peerId];
          setRemoteActions((cur) => {
            if (!cur[message.peerId]) return cur;
            const next = { ...cur };
            delete next[message.peerId];
            return next;
          });
          clearTimeout(bonkTimers.current[message.peerId]);
          delete bonkTimers.current[message.peerId];
          setBonks((cur) => {
            if (!cur[message.peerId]) return cur;
            const next = { ...cur };
            delete next[message.peerId];
            return next;
          });
          setRoomMembers((cur) => {
            const next = { ...cur };
            delete next[message.peerId];
            return next;
          });
          setOthers((cur) => {
            const next = { ...cur };
            delete next[message.peerId];
            return next;
          });
          setRoomSeats((cur) => {
            let changed = false;
            const next: Record<string, string> = {};
            for (const [chairId, peerId] of Object.entries(cur)) {
              if (peerId === message.peerId) changed = true;
              else next[chairId] = peerId;
            }
            if (changed) roomSeatsRef.current = next;
            return changed ? next : cur;
          });
          break;
        }
        case "signal": {
          void mesh.current?.handleSignal(message.from, { description: message.description, candidate: message.candidate });
          break;
        }
        case "relay": {
          mesh.current?.receiveRelay(message.from, message.data);
          break;
        }
        case "chairs": {
          roomChairsRef.current = message.chairs;
          setRoomChairs(message.chairs);
          const validIds = new Set(message.chairs.map((chair) => chair.id));
          setRoomSeats((cur) => {
            let changed = false;
            const next: Record<string, string> = {};
            for (const [chairId, peerId] of Object.entries(cur)) {
              if (validIds.has(chairId)) next[chairId] = peerId;
              else changed = true;
            }
            if (changed) roomSeatsRef.current = next;
            return changed ? next : cur;
          });
          break;
        }
        case "decorations": {
          roomDecorationsRef.current = message.decorations;
          setRoomDecorations(message.decorations);
          break;
        }
        case "seat": {
          setRoomSeats((cur) => {
            const next: Record<string, string> = {};
            for (const [chairId, peerId] of Object.entries(cur)) {
              if (peerId !== message.playerId) next[chairId] = peerId;
            }
            next[message.id] = message.playerId;
            roomSeatsRef.current = next;
            return next;
          });
          const chair = roomChairsRef.current?.find((item) => item.id === message.id);
          if (message.playerId === myId.current) {
            const { next, accepted } = applyLocalSeatAck(localSeatRef.current, message.id);
            localSeatRef.current = next;
            setLocalSeat(next);
            if (accepted && chair) approachChair(chair);
          } else {
            delete targets.current[message.playerId];
            if (chair) {
              const now = Date.now();
              const animate = !reducedMotionRef.current;
              setOthers((cur) => {
                const player = cur[message.playerId];
                if (!player) return cur;
                const seatApproach = animate ? startSeatApproach(player, chair, now) : undefined;
                return { ...cur, [player.id]: { ...player, x: chair.x, y: chair.y, seatApproach } };
              });
            }
            setMotion((cur) => ({ ...cur, [message.playerId]: { facing: chair ? chairFacing(chair) : 1, walking: false } }));
          }
          break;
        }
        case "stand": {
          setRoomSeats((cur) => {
            if (cur[message.id] !== message.playerId) return cur;
            const next = { ...cur };
            delete next[message.id];
            roomSeatsRef.current = next;
            return next;
          });
          if (message.playerId === myId.current) {
            const { next, rebroadcastPos } = applyLocalStandAck(localSeatRef.current, message.id);
            localSeatRef.current = next;
            setLocalSeat(next);
            if (rebroadcastPos) {
              mesh.current?.broadcast({ t: "move", ...meRef.current }, true);
            }
          } else {
            const now = Date.now();
            setOthers((cur) => {
              const player = cur[message.playerId];
              if (!player?.seatApproach) return cur;
              const { x, y } = reducedMotionRef.current ? player : seatApproachAt(player.seatApproach, now);
              return { ...cur, [player.id]: { ...player, x, y, seatApproach: undefined } };
            });
          }
          break;
        }
        case "sitDenied": {
          const { next, notify } = applyLocalSeatDenied(localSeatRef.current, message.id);
          localSeatRef.current = next;
          setLocalSeat(next);
          if (notify) {
            flash(message.reason === "occupied" ? "seat.occupied" : "seat.unavailable");
          }
          break;
        }
        case "structureHeld": {
          const held = { kind: message.kind, id: message.id };
          setAction((current) => sameStructure(current?.placement?.structure, held) ? undefined : current);
          setRemoteActions((current) => {
            const placing = Object.keys(current).find((id) => sameStructure(current[id]?.placement?.structure, held));
            return placing ? { ...current, [placing]: undefined } : current;
          });
          const built = message.built;
          if (built && "kind" in built) {
            const current = roomDecorationsRef.current ?? [];
            const next = [...current.filter((item) => item.id !== built.id), built];
            roomDecorationsRef.current = next;
            setRoomDecorations(next);
          } else if (built) {
            const current = roomChairsRef.current ?? [];
            const next = [...current.filter((item) => item.id !== built.id), built];
            roomChairsRef.current = next;
            setRoomChairs(next);
          }
          const animation = built ? "create" : "lift";
          const target = structureLiftTarget(held, roomChairsRef.current ?? [], roomDecorationsRef.current ?? []);
          if (message.playerId === myId.current) {
            const wanted = sameStructure(pendingStructure.current, held);
            if (wanted) pendingStructure.current = null;
            if (sameStructure(carriedStructureRef.current, held)) break;
            const busy = acting.current || !!carryIdRef.current || !!carriedStructureRef.current || Date.now() < stunUntilRef.current;
            if (wanted && !busy && target) {
              setCarriedStructure(held);
              const ground = built ? undefined : groundSpotFor(meRef.current, target.point, facingRef.current, target.belowFeet);
              play(animation, target.look, () => undefined, ground, built ? undefined : target.point);
            } else roomSocket.current?.placeStructure(held.kind, held.id);
          } else {
            const other = othersRef.current[message.playerId];
            if (target && other && !sameStructure(other.carryingStructure, held)) {
              const otherFacing = motionRef.current[other.id]?.facing ?? 1;
              const ground = built ? undefined : groundSpotFor(other, target.point, otherFacing, target.belowFeet);
              playRemote(other.id, actionKindOf(other.character, other.custom), animation, target.look, ground);
            }
            setOthers((cur) => (cur[message.playerId] ? { ...cur, [message.playerId]: { ...cur[message.playerId], carryingStructure: held } } : cur));
          }
          break;
        }
        case "structureKindChanged": {
          // 의자와 장식 사이를 바꾸면 들고 있는 것의 종류도 바뀐다. 목록은 함께 온 chairs, decorations 메시지가 바꾼다.
          if (message.playerId === myId.current) {
            if (sameStructure(carriedStructureRef.current, message.from)) setCarriedStructure(message.to);
          } else {
            setOthers((cur) => (cur[message.playerId] ? { ...cur, [message.playerId]: { ...cur[message.playerId], carryingStructure: message.to } } : cur));
          }
          break;
        }
        case "structureReleased": {
          const held = { kind: message.kind, id: message.id };
          if (message.playerId === myId.current) {
            if (sameStructure(pendingStructure.current, held)) pendingStructure.current = null;
            if (sameStructure(carriedStructureRef.current, held)) {
              setCarriedStructure(null);
              setAction((current) => typeof current?.look === "object" ? undefined : current);
            }
          } else {
            const other = othersRef.current[message.playerId];
            const target = structureLiftTarget(held, roomChairsRef.current ?? [], roomDecorationsRef.current ?? []);
            if (!reducedMotionRef.current && other && sameStructure(other.carryingStructure, held) && target
              && message.x !== undefined && message.y !== undefined) {
              playRemote(other.id, actionKindOf(other.character, other.custom), "putDown", target.look, undefined, {
                structure: held,
                at: { x: message.x, y: message.y },
                belowFeet: target.belowFeet,
              });
            } else {
              // 버리는 동작은 구조물이 사라진 뒤에도 끝까지 그린다.
              setRemoteActions((current) => typeof current[message.playerId]?.look === "object" && !current[message.playerId]?.placement && current[message.playerId]?.name !== "discard"
                ? { ...current, [message.playerId]: undefined }
                : current);
            }
            setOthers((cur) => (cur[message.playerId] && sameStructure(cur[message.playerId].carryingStructure, held)
              ? { ...cur, [message.playerId]: { ...cur[message.playerId], carryingStructure: undefined } }
              : cur));
          }
          break;
        }
        case "structureDenied": {
          const held = { kind: message.kind, id: message.id };
          setAction((current) => sameStructure(current?.placement?.structure, held) ? undefined : current);
          if (sameStructure(pendingStructure.current, held)) {
            pendingStructure.current = null;
            flash(message.reason === "forbidden" ? "notice.noPermission" : `structure.${message.reason}`);
          } else if (sameStructure(carriedStructureRef.current, held)) {
            setCarriedStructure(null);
          }
          break;
        }
        case "watered": {
          if (!roomBlocksRef.current.blockedPeerIds.includes(message.playerId)) markWatered(message.id);
          break;
        }
        case "blocksUpdated": {
          roomBlocksRef.current = message.blocks;
          setRoomBlocks(message.blocks);
          break;
        }
        case "roomUpdated": {
          // 방장이 시간 슬라이더를 끄는 동안에는 늦게 돌아온 예전 시간으로 되돌리지 않는다.
          const draggingTime = Date.now() - roomTimeSend.current.localAt < ROOM_TIME_ECHO_HOLD_MS;
          setRoomDetail((current) => (draggingTime && current ? { ...message.room, time: current.time } : message.room));
          break;
        }
        case "hostChanged": {
          setRoomDetail((cur) =>
            cur ? { ...cur, hostPeerId: message.hostPeerId, hostCountry: message.hostCountry, hostTimeZone: message.hostTimeZone } : cur,
          );
          if (message.hostPeerId === myId.current) {
            showMessage(t("room.hostNow"));
          }
          break;
        }
        case "peerRenamed": {
          if (message.peerId === myId.current) {
            setEntry((cur) => (cur ? { ...cur, name: message.name } : cur));
            setNameError("");
          } else {
            setOthers((cur) => (cur[message.peerId] ? { ...cur, [message.peerId]: { ...cur[message.peerId], name: message.name } } : cur));
            setRoomMembers((cur) => (cur[message.peerId] ? { ...cur, [message.peerId]: { ...cur[message.peerId], name: message.name } } : cur));
          }
          break;
        }
        case "peerLook": {
          if (message.peerId === myId.current) {
            if (settingsRef.current.customCharacter && !message.custom) {
              const nextSettings = { ...settingsRef.current, customCharacter: "" };
              settingsRef.current = nextSettings;
              onSettingsRef.current(nextSettings);
            }
          } else {
            const custom = message.custom || undefined;
            setOthers((cur) => (cur[message.peerId] ? { ...cur, [message.peerId]: { ...cur[message.peerId], character: message.character, custom } } : cur));
            setRoomMembers((cur) => (cur[message.peerId] ? { ...cur, [message.peerId]: { ...cur[message.peerId], character: message.character, custom } } : cur));
          }
          break;
        }
        case "peerMuted": {
          if (message.peerId !== myId.current) {
            setOthers((cur) => (cur[message.peerId] ? { ...cur, [message.peerId]: { ...cur[message.peerId], muted: message.muted } } : cur));
            setRoomMembers((cur) => (cur[message.peerId] ? { ...cur, [message.peerId]: { ...cur[message.peerId], muted: message.muted } } : cur));
          }
          break;
        }
        case "speakers":
          setPublicSpeakers((current) => speakerSaves.keepLocal(message.speakers, current));
          break;
        case "speaker":
          setPublicSpeakers((current) => speakerSaves.keepLocal(upsertSpeaker(current, message.speaker), current));
          break;
        case "speakerRemoved":
          speakerSaves.forget(message.id);
          setPublicSpeakers((current) => removeSpeaker(current, message.id));
          break;
        case "hold": {
          if (message.playerId === myId.current) {
            const pending = pendingHold.current;
            pendingHold.current = null;
            const speaker = pending?.id === message.id ? pending : placedRef.current.find((item) => item.id === message.id);
            const stunned = Date.now() < stunUntilRef.current;
            if (speaker && pending?.id === message.id && !acting.current && !stunned) {
              carryIdRef.current = speaker.id;
              setCarryId(speaker.id);
              acting.current = true;
              const kind = actionKindOf(settingsRef.current.character, settingsRef.current.customCharacter);
              const ground = groundSpotFor(meRef.current, speaker, facingRef.current);
              setAction({ name: "lift", startedAt: Date.now(), look: lookOf(speaker.sound), ground, spot: { x: speaker.x, y: speaker.y }, sound: heldSoundOf(speaker, roomBlocksRef.current.blockedOwnerKeys) });
              setTimeout(() => {
                if (!alive.current) return;
                acting.current = false;
                setAction(undefined);
              }, actionDuration(kind, "lift"));
            } else if (carryIdRef.current !== message.id || stunned) {
              roomSocket.current?.release(message.id);
            }
          } else {
            speakerSaves.forget(message.id);
            setOthers((cur) => (cur[message.playerId] ? { ...cur, [message.playerId]: { ...cur[message.playerId], carrying: message.id } } : cur));
            const other = othersRef.current[message.playerId];
            const speaker = placedRef.current.find((item) => item.id === message.id);
            if (other && speaker) {
              const otherFacing = message.facing ?? motionRef.current[message.playerId]?.facing ?? 1;
              playRemote(message.playerId, actionKindOf(other.character, other.custom), "lift", lookOf(speaker.sound), groundSpotFor(other, speaker, otherFacing), undefined, heldSoundOf(speaker, roomBlocksRef.current.blockedOwnerKeys));
            }
          }
          break;
        }
        case "holdDenied":
          if (pendingHold.current?.id === message.id) {
            pendingHold.current = null;
            flash("notice.speakerHeld");
          } else if (carryIdRef.current === message.id) {
            setCarryId(null);
            setEditing(false);
            flash("notice.speakerHeld");
          }
          break;
        case "release":
          if (message.playerId !== myId.current) {
            setOthers((cur) => (cur[message.playerId] ? { ...cur, [message.playerId]: { ...cur[message.playerId], carrying: undefined } } : cur));
            if (message.x != null && message.y != null) {
              // 놓는 사람의 저장이 오기 전에도 음파와 소리가 놓는 자리에 있게 한다.
              const spot = { x: message.x, y: message.y };
              setPublicSpeakers((list) => moveSpeaker(list, message.id, spot));
              const other = othersRef.current[message.playerId];
              const speaker = placedRef.current.find((item) => item.id === message.id);
              if (other && speaker) {
                const otherFacing = message.facing ?? motionRef.current[message.playerId]?.facing ?? 1;
                playRemote(message.playerId, actionKindOf(other.character, other.custom), "putDown", lookOf(speaker.sound), groundSpotFor(other, { x: message.x, y: message.y }, otherFacing), undefined, heldSoundOf(speaker, roomBlocksRef.current.blockedOwnerKeys));
              }
            }
          } else if (message.x == null && message.y == null) {
            if (pendingHold.current?.id === message.id) pendingHold.current = null;
            if (carryIdRef.current === message.id) {
              setCarryId(null);
              setEditing(false);
            }
          }
          break;
        case "error":
          // The server's list follows a refused save; it must not be overridden by the refused values.
          if (message.speakerId) speakerSaves.forget(message.speakerId);
          if (NAME_ERRORS[message.error]) {
            setNameError(NAME_ERRORS[message.error]);
            break;
          }
          if (message.error === "FORBIDDEN") pendingHold.current = null;
          if (["FORBIDDEN", "CHAIR_LIMIT", "DECORATION_LIMIT", "INVALID_CHAIR", "INVALID_DECORATION"].includes(message.error)) {
            pendingStructure.current = null;
          }
          if (message.error === "CHAIR_LIMIT") {
            flash("build.chairLimit", { n: MAX_CHAIRS });
            break;
          }
          if (message.error === "CHAIR_OCCUPIED") {
            flash("build.chairOccupied");
            break;
          }
          if (message.error === "DECORATION_LIMIT") {
            flash("build.decorationLimit", { n: MAX_DECORATIONS });
            break;
          }
          if (message.error === "STRUCTURE_HELD") {
            flash("structure.held");
            break;
          }
          flash(message.error === "LOGIN_REQUIRED" ? "notice.chatLogin" : message.error === "GARDEN_FULL" ? "notice.gardenFull" : "notice.requestFailed");
          break;
      }
    },
    [approachChair, clearSeatApproach, flash, handleMeshMessage, markWatered, play, playRemote, setCarriedStructure, t],
  );

  // --- Legacy public garden connection -----------------------------------------------------------------------
  const receive = useCallback(
    (message: ServerMessage) => {
      switch (message.t) {
        case "hello": {
          myId.current = message.id;
          const start = { x: message.x, y: message.y };
          meRef.current = start;
          setMe(start);
          setPublicSpeakers(message.speakers);
          setOthers(Object.fromEntries(message.players.map((player) => [player.id, player])));
          for (const timer of Object.values(remoteTimers.current)) clearTimeout(timer);
          remoteTimers.current = {};
          setRemoteActions({});
          for (const timer of Object.values(bonkTimers.current)) clearTimeout(timer);
          bonkTimers.current = {};
          setBonks({});
          stunUntilRef.current = 0;
          tackle.current = null;
          pendingHold.current = null;
          targets.current = {};
          setLink("online");
          break;
        }
        case "join":
          setOthers((current) => ({ ...current, [message.player.id]: message.player }));
          break;
        case "leave":
          delete targets.current[message.id];
          clearTimeout(remoteTimers.current[message.id]);
          delete remoteTimers.current[message.id];
          setRemoteActions((current) => {
            if (!current[message.id]) return current;
            const next = { ...current };
            delete next[message.id];
            return next;
          });
          setOthers((current) => {
            const next = { ...current };
            delete next[message.id];
            return next;
          });
          break;
        case "rename":
          if (message.id === myId.current) {
            setEntry((current) => (current ? { ...current, name: message.name } : current));
            setNameError("");
          } else setOthers((current) => (current[message.id] ? { ...current, [message.id]: { ...current[message.id], name: message.name } } : current));
          break;
        case "moves":
          for (const move of message.moves) if (move.id !== myId.current) targets.current[move.id] = remoteTarget(targets.current[move.id], move, Date.now());
          break;
        case "speakers":
          setPublicSpeakers((current) => speakerSaves.keepLocal(message.speakers, current));
          break;
        case "hold": {
          if (message.playerId === myId.current) {
            const pending = pendingHold.current;
            pendingHold.current = null;
            const speaker = pending?.id === message.id ? pending : placedRef.current.find((item) => item.id === message.id);
            const stunned = Date.now() < stunUntilRef.current;
            if (speaker && pending?.id === message.id && !acting.current && !stunned) {
              carryIdRef.current = speaker.id;
              setCarryId(speaker.id);
              acting.current = true;
              const kind = actionKindOf(settingsRef.current.character, settingsRef.current.customCharacter);
              const ground = groundSpotFor(meRef.current, speaker, facingRef.current);
              setAction({ name: "lift", startedAt: Date.now(), look: lookOf(speaker.sound), ground, spot: { x: speaker.x, y: speaker.y }, sound: heldSoundOf(speaker, roomBlocksRef.current.blockedOwnerKeys) });
              setTimeout(() => {
                if (!alive.current) return;
                acting.current = false;
                setAction(undefined);
              }, actionDuration(kind, "lift"));
            } else if (carryIdRef.current !== message.id || stunned) {
              socket.current?.release(message.id);
            }
          } else {
            speakerSaves.forget(message.id);
            setOthers((current) => (current[message.playerId] ? { ...current, [message.playerId]: { ...current[message.playerId], carrying: message.id } } : current));
            const other = othersRef.current[message.playerId];
            const speaker = placedRef.current.find((item) => item.id === message.id);
            if (other && speaker) {
              const otherFacing = message.facing ?? motionRef.current[message.playerId]?.facing ?? 1;
              playRemote(message.playerId, actionKindOf(other.character, other.custom), "lift", lookOf(speaker.sound), groundSpotFor(other, speaker, otherFacing), undefined, heldSoundOf(speaker, roomBlocksRef.current.blockedOwnerKeys));
            }
          }
          break;
        }
        case "holdDenied":
          if (pendingHold.current?.id === message.id) {
            pendingHold.current = null;
            flash("notice.speakerHeld");
          } else if (carryIdRef.current === message.id) {
            setCarryId(null);
            setEditing(false);
            flash("notice.speakerHeld");
          }
          break;
        case "release":
          if (message.playerId !== myId.current) {
            setOthers((current) => (current[message.playerId] ? { ...current, [message.playerId]: { ...current[message.playerId], carrying: undefined } } : current));
            if (message.x != null && message.y != null) {
              // 놓는 사람의 저장이 오기 전에도 음파와 소리가 놓는 자리에 있게 한다.
              const spot = { x: message.x, y: message.y };
              setPublicSpeakers((list) => moveSpeaker(list, message.id, spot));
              const other = othersRef.current[message.playerId];
              const speaker = placedRef.current.find((item) => item.id === message.id);
              if (other && speaker) {
                const otherFacing = message.facing ?? motionRef.current[message.playerId]?.facing ?? 1;
                playRemote(message.playerId, actionKindOf(other.character, other.custom), "putDown", lookOf(speaker.sound), groundSpotFor(other, { x: message.x, y: message.y }, otherFacing), undefined, heldSoundOf(speaker, roomBlocksRef.current.blockedOwnerKeys));
              }
            }
          }
          break;
        case "action":
          if (message.playerId !== myId.current) {
            const other = othersRef.current[message.playerId];
            if (other) playRemote(message.playerId, actionKindOf(other.character, other.custom), message.name, message.look, undefined, undefined, remoteHeldSound(other.carrying));
          }
          break;
        case "look":
          if (message.id === myId.current) {
            if (settingsRef.current.customCharacter && !message.custom) {
              const nextSettings = { ...settingsRef.current, customCharacter: "" };
              settingsRef.current = nextSettings;
              onSettingsRef.current(nextSettings);
            }
          } else setOthers((current) => (current[message.id] ? { ...current, [message.id]: { ...current[message.id], character: message.character, custom: message.custom } } : current));
          break;
        case "chat": {
          receiveChat({
            senderId: message.id,
            name: message.name,
            text: message.text,
            color: message.color,
            x: message.x,
            y: message.y,
          });
          break;
        }
        case "error":
          if (NAME_ERRORS[message.error]) {
            setNameError(NAME_ERRORS[message.error]);
            break;
          }
          flash(message.error === "CHAT_RATE_LIMITED" ? "notice.chatSlow" : message.error === "LOGIN_REQUIRED" ? "notice.chatLogin" : "notice.requestFailed");
          break;
      }
    },
    [flash, playRemote, receiveChat],
  );

  const handleTerminalClose = useCallback(
    (nextLink: "replaced" | "adminClosed") => {
      for (const timer of Object.values(bonkTimers.current)) clearTimeout(timer);
      bonkTimers.current = {};
      setBonks({});
      stunUntilRef.current = 0;
      tackle.current = null;
      pendingHold.current = null;
      carryIdRef.current = null;
      roomSeatsRef.current = {};
      setRoomSeats({});
      localSeatRef.current = EMPTY_LOCAL_SEAT;
      setLocalSeat(EMPTY_LOCAL_SEAT);
      clearSeatApproach();
      privateSeatRef.current = null;
      setPrivateSeatChairId(null);
      pendingStructure.current = null;
      setCarriedStructure(null);
      closeBuildMenu();
      setLink(nextLink);
      setPanel(null);
      setCarryId(null);
      setEditing(false);
      setPublicSpeakers([]);
      speakerSaves.clear();
      setOthers({});
      void audio.pause().catch(() => undefined);
      setPlaying(false);
      void hidePlayback();
    },
    [audio, clearSeatApproach, closeBuildMenu, setCarriedStructure],
  );

  const connect = useCallback(async () => {
    socket.current?.close();
    socket.current = null;
    roomSocket.current?.close();
    roomSocket.current = null;
    mesh.current?.closeAll();
    mesh.current = null;
    roomSeatsRef.current = {};
    setRoomSeats({});
    localSeatRef.current = EMPTY_LOCAL_SEAT;
    setLocalSeat(EMPTY_LOCAL_SEAT);
    clearSeatApproach();
    setRoomSeatsSupported(false);
    setRoomDecorations(undefined);
    setRoomStructureDiscard(false);
    setRoomStructureBuild(false);
    setRoomStructureEdit(false);
    setRoomChairFlip(false);
    setRoomStructureActions(false);
    pendingStructure.current = null;
    setCarriedStructure(null);
    setLink("entering");
    setEnterError("");
    try {
      if (isRoom) {
        let ticket = "";
        let entryData: Entry;
        const pre = pendingInitialRoom.current;
        if (pre) {
          pendingInitialRoom.current = null;
          ticket = pre.ticket;
          entryData = pre.entry;
          setRoomDetail(pre.room);
        } else {
          const roomId = roomDetailRef.current?.id;
          if (!roomId) {
            onExit();
            return;
          }
          const coordinates = await requestCoordinates();
          const joined = await client.joinRoom({
            coordinates,
            roomId,
            character: settingsRef.current.character,
            customCharacter: settingsRef.current.customCharacter || undefined,
            deviceId: await getDeviceId(),
          });
          if (!alive.current) return;
          ticket = joined.ticket;
          entryData = joined.entry;
          setRoomDetail(joined.room);
        }
        setEntry(entryData);
        if (entryData.user) {
          const nextSettings = {
            ...settingsRef.current,
            ...(typeof entryData.characterName === "string" ? { name: entryData.characterName } : {}),
            ...(entryData.character ? { character: entryData.character } : {}),
            customCharacter: entryData.customCharacter ?? settingsRef.current.customCharacter,
          };
          settingsRef.current = nextSettings;
          onSettings(nextSettings);
        }
        const nextRoomSocket = new RoomSocket(roomSocketUrl(API_ORIGIN, ticket), receiveRoom, (code) => {
          if (!alive.current) return;
          roomSocket.current = null;
          mesh.current?.closeAll();
          mesh.current = null;
          if (code === ROOM_KICKED_CODE) {
            showMessage(t("room.kickedNotice"));
            void audio.pause().catch(() => undefined);
            onExit();
          } else if (code === ROOM_REPLACED_CODE) {
            handleTerminalClose("replaced");
          } else if (code === ROOM_ADMIN_KICKED_CODE) {
            handleTerminalClose("adminClosed");
          } else {
            roomSeatsRef.current = {};
            setRoomSeats({});
            localSeatRef.current = EMPTY_LOCAL_SEAT;
            setLocalSeat(EMPTY_LOCAL_SEAT);
            pendingStructure.current = null;
            setCarriedStructure(null);
            setLink("lost");
          }
        });
        roomSocket.current = nextRoomSocket;
        nextRoomSocket.open();
        return;
      }

      const coordinates = await requestCoordinates();
      const result = await client.enter(coordinates, settingsRef.current.character, settingsRef.current.name, await getDeviceId(), settingsRef.current.customCharacter || undefined);
      if (!alive.current) return;
      setEntry(result);
      if (result.user && typeof result.characterName === "string") {
        const nextSettings = {
          ...settingsRef.current,
          name: result.characterName,
          ...(result.character ? { character: result.character } : {}),
          ...(result.customCharacter !== undefined ? { customCharacter: result.customCharacter ?? "" } : {}),
        };
        settingsRef.current = nextSettings;
        onSettings(nextSettings);
      }
      const next = new GardenSocket(socketUrl(API_ORIGIN, result.ticket), receive, (code) => {
        if (!alive.current) return;
        socket.current = null;
        if (code === REPLACED_CODE) {
          handleTerminalClose("replaced");
        } else if (code === ADMIN_KICKED_CODE) {
          handleTerminalClose("adminClosed");
        } else {
          setLink("lost");
        }
      });
      socket.current = next;
      next.open();
    } catch (cause) {
      if (!alive.current) return;
      if (isRoom && cause instanceof ApiError && (cause.code === "ROOM_NOT_FOUND" || cause.code === "BANNED")) {
        showMessage(t(ENTER_ERRORS[cause.code]));
        onExit();
        return;
      }
      setEnterError((cause instanceof ApiError && ENTER_ERRORS[cause.code]) || "notice.connectFailed");
      setLink(settingsRef.current.consent ? "lost" : "consent");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearSeatApproach, client, isRoom, receive, receiveRoom]);

  useEffect(() => {
    if (online && (isRoom || settings.consent)) void connect();
    return () => {
      socket.current?.close();
      roomSocket.current?.close();
      mesh.current?.closeAll();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (link !== "lost" || !online) return;
    const timer = setTimeout(() => void connect(), RETRY_MS);
    return () => clearTimeout(timer);
  }, [link, online, connect]);

  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setBubbles((current) => {
        const kept = Object.entries(current).filter(([, bubble]) => bubble.until > now);
        return kept.length === Object.keys(current).length ? current : Object.fromEntries(kept);
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // --- speakers ----------------------------------------------------------------------------------------------
  const sendSpeakerRef = useRef<(speaker: Speaker) => void>(() => undefined);
  sendSpeakerRef.current = (speaker) => {
    if (isRoom) {
      roomSocket.current?.saveSpeaker(speaker);
    } else {
      client.saveSpeaker(speaker).catch((cause) =>
        flash(cause instanceof ApiError && cause.status === 403 ? "notice.noPermission" : "notice.saveFailed"),
      );
    }
  };
  // The public garden saves over HTTP, one request at a time, so it sends less often than a room.
  const saveIntervalRef = useRef(SAVE_DELAY_MS);
  saveIntervalRef.current = isRoom ? ROOM_SAVE_INTERVAL_MS : SAVE_DELAY_MS;
  const [speakerSaves] = useState(() => new SpeakerSaves((speaker) => sendSpeakerRef.current(speaker), () => saveIntervalRef.current));

  const changeSpeakers = useCallback(
    (next: Speaker[], changedId?: string) => {
      if (!online) return onGarden({ ...gardenRef.current, speakers: next });
      setPublicSpeakers(next);
      const changed = next.find((speaker) => speaker.id === changedId);
      if (changed) speakerSaves.push(changed);
    },
    [online, onGarden, speakerSaves],
  );
  changeSpeakersRef.current = changeSpeakers;

  const carried = carryId ? placed.find((speaker) => speaker.id === carryId) : undefined;

  useEffect(() => {
    if (carryId && !carried && !acting.current) {
      setCarryId(null);
      setEditing(false);
    }
  }, [carryId, carried]);

  const lift = (speaker: Speaker) => {
    if (!canEditSpeaker(speaker)) return;
    if (Date.now() < stunUntilRef.current) return;
    if (acting.current || carryId || pendingHold.current || carriedStructureRef.current || pendingStructure.current || mySeatedChairId || myPendingChairId) return;
    if (online) {
      pendingHold.current = speaker;
      if (isRoom) roomSocket.current?.hold(speaker.id, facing);
      else socket.current?.hold(speaker.id, facing);
      return;
    }
    setCarryId(speaker.id);
    play("lift", lookOf(speaker.sound), () => undefined, groundSpotFor(meRef.current, speaker, facing), { x: speaker.x, y: speaker.y }, undefined, heldSoundOf(speaker, roomBlocksRef.current.blockedOwnerKeys));
  };

  const putDown = () => {
    if (Date.now() < stunUntilRef.current) return;
    if (!carryId || !carried || acting.current) return;
    const id = carryId;
    setEditing(false);
    const ahead = toGarden({ x: facing * 40, y: 14 });
    const spot = clampToGarden({ x: meRef.current.x + ahead.x, y: meRef.current.y + ahead.y });
    if (isRoom) roomSocket.current?.release(id, spot, facing);
    else if (online) socket.current?.release(id, spot, facing);
    play("putDown", lookOf(carried.sound), () => {
      setCarryId(null);
      if (placedRef.current.some((speaker) => speaker.id === id)) changeSpeakers(moveSpeaker(placedRef.current, id, spot), id);
    }, groundSpotFor(meRef.current, spot, facing), spot, undefined, heldSoundOf(carried, roomBlocksRef.current.blockedOwnerKeys));
  };

  const showChair = !online || (roomStructureBuild && roomChairs !== undefined);
  const showDecorations = !online || (roomStructureBuild && roomDecorations !== undefined);
  const buildRandomStructure = () => {
    closeBuildMenu();
    if (!showChair && !showDecorations) return;
    const chairCount = isRoom ? roomChairsRef.current?.length ?? MAX_CHAIRS : gardenRef.current.chairs?.length ?? 0;
    const decorationCount = isRoom ? roomDecorationsRef.current?.length ?? MAX_DECORATIONS : gardenRef.current.decorations?.length ?? 0;
    const kind = randomStructureKind(showChair, showDecorations, chairCount, decorationCount);
    if (kind) buildStructure(kind);
    else if (showChair) flash("build.chairLimit", { n: MAX_CHAIRS });
    else flash("build.decorationLimit", { n: MAX_DECORATIONS });
  };

  const buildStructure = (kind: BuildableStructure) => {
    if (!canCreate || linkRef.current !== "online" || acting.current || carryIdRef.current || carriedStructureRef.current || Date.now() < stunUntilRef.current) return;
    if (pendingHold.current || pendingStructure.current || (online && !roomStructureBuild)) return;
    const isChair = kind === "chair";
    const current = gardenRef.current;
    const existing = isChair
      ? (isRoom ? roomChairsRef.current : current.chairs ?? NO_CHAIRS)
      : (isRoom ? roomDecorationsRef.current : current.decorations ?? NO_DECORATIONS);
    if (!existing) return;
    const limit = isChair ? MAX_CHAIRS : MAX_DECORATIONS;
    if (existing.length >= limit) return flash(isChair ? "build.chairLimit" : "build.decorationLimit", { n: limit });
    const connection = roomSocket.current;
    if (isRoom && !connection) return;
    if (mySeatedChairId || myPendingChairId) standUp();
    const item = { id: newId(), ...clampToGarden(meRef.current) };
    const decoration: Decoration | undefined = isChair ? undefined : { ...item, kind };
    const held: CarriedStructure = { kind: isChair ? "chair" : "decoration", id: item.id };
    if (isRoom && connection) {
      pendingStructure.current = held;
      if (decoration) connection.placeDecoration(decoration, true);
      else connection.placeChair(item, true);
      return;
    }
    play("create", { kind, lit: true }, () => {
      const latest = gardenRef.current;
      if (Date.now() >= stunUntilRef.current) setCarriedStructure(held);
      onGarden(decoration
        ? { ...latest, decorations: [...(latest.decorations ?? NO_DECORATIONS), decoration] }
        : { ...latest, chairs: [...(latest.chairs ?? NO_CHAIRS), item] });
    });
  };

  const structureActionsOn = !online || (isRoom && roomStructureActions);
  const canEditStructure = (item: { ownerKey?: string }) => canEditOthers || (isRoom && signedIn && !!ownerKey && item.ownerKey === ownerKey);
  const canEditHeldStructure = !!heldStructureItem && canEditStructure(heldStructureItem) && (!online || (isRoom && roomStructureEdit));
  const canEditHeldSpeaker = !!carried && canEditSpeaker(carried);
  useEffect(() => {
    if (editing && !canEditHeldStructure && !canEditHeldSpeaker) setEditing(false);
  }, [editing, canEditHeldStructure, canEditHeldSpeaker]);

  /**
   * Sends a room structure edit. Dragging the brightness slider fires many edits, so brightness-only changes go out
   * at most every BRIGHTNESS_SEND_MS, always ending with the last value; anything else is sent at once.
   */
  const brightnessSend = useRef<{ at: number; timer: ReturnType<typeof setTimeout> | null; pending: (() => void) | null }>({ at: 0, timer: null, pending: null });
  const sendStructureEdit = (kind: CarriedStructure["kind"], id: string, edits: StructureEdits) => {
    const send = () => roomSocket.current?.editStructure(kind, id, edits);
    const gate = brightnessSend.current;
    const brightnessOnly = edits.brightness !== undefined && edits.lit === undefined && edits.flipped === undefined;
    if (gate.timer) { clearTimeout(gate.timer); gate.timer = null; }
    gate.pending = null;
    const wait = gate.at + BRIGHTNESS_SEND_MS - Date.now();
    if (!brightnessOnly || wait <= 0) {
      gate.at = Date.now();
      send();
      return;
    }
    gate.pending = send;
    gate.timer = setTimeout(() => {
      gate.timer = null;
      gate.at = Date.now();
      gate.pending?.();
      gate.pending = null;
    }, wait);
  };

  /**
   * Sends a room settings change. A time change shows at once (the room's time is updated locally before the server
   * echoes it) and, while the slider is dragged, goes out at most every ROOM_TIME_SEND_MS, always ending with the last.
   */
  const roomTimeSend = useRef<{ at: number; timer: ReturnType<typeof setTimeout> | null; localAt: number }>({ at: 0, timer: null, localAt: 0 });
  const updateRoomSettings = (patch: RoomSettingsPatch) => {
    const { time, ...rest } = patch;
    if (Object.keys(rest).length) roomSocket.current?.updateSettings(rest);
    if (!time) return;
    const local: RoomTime = time.mode === "host" ? { mode: "host" } : time.mode === "running" ? { mode: "running", minutes: time.minutes, since: Date.now() } : { mode: "fixed", minutes: time.minutes };
    setRoomDetail((current) => (current ? { ...current, time: local } : current));
    const gate = roomTimeSend.current;
    gate.localAt = Date.now();
    if (gate.timer) clearTimeout(gate.timer);
    const send = () => { gate.at = Date.now(); gate.timer = null; roomSocket.current?.updateSettings({ time }); };
    const wait = gate.at + ROOM_TIME_SEND_MS - Date.now();
    if (wait <= 0) send();
    else gate.timer = setTimeout(send, wait);
  };

  const saveHeldStructure = (edits: StructureEdits) => {
    if (!canEditHeldStructure || !carriedStructure || !sameStructure(carriedStructureRef.current, carriedStructure) || acting.current) return;
    const { kind, id } = carriedStructure;
    if (isRoom) {
      sendStructureEdit(kind, id, edits);
    } else {
      const { name, lit, brightness, flipped } = edits;
      const current = gardenRef.current;
      let next: MyGarden;
      if (kind === "chair") {
        const renamed = renameStructure(current.chairs ?? NO_CHAIRS, id, name);
        next = { ...current, chairs: flipped === undefined ? renamed : setChairFlipped(renamed, id, flipped) };
      } else {
        const renamed = renameStructure(current.decorations ?? NO_DECORATIONS, id, name);
        const switched = lit === undefined ? renamed : setLanternLit(renamed, id, lit);
        next = { ...current, decorations: brightness === undefined ? switched : setLanternBrightness(switched, id, brightness) };
      }
      gardenRef.current = next;
      onGarden(next);
    }
  };

  const changeHeldStructureKind = (kind: BuildableStructure) => {
    if (!canEditHeldStructure || !carriedStructure || !sameStructure(carriedStructureRef.current, carriedStructure) || acting.current) return;
    if (isRoom) {
      // 방에서는 서버가 종류를 바꾸고 모두에게 알린다. 들고 있는 상태는 structureKindChanged를 받아 바꾼다.
      if (roomKindChange) roomSocket.current?.changeStructureKind(carriedStructure.kind, carriedStructure.id, kind);
      return;
    }
    if (online) return;
    const current = gardenRef.current;
    const changed = changeStructureKind(current.chairs ?? NO_CHAIRS, current.decorations ?? NO_DECORATIONS, carriedStructure, kind);
    if (!changed) return;
    const next = { ...current, chairs: changed.chairs, decorations: changed.decorations };
    gardenRef.current = next;
    onGarden(next);
    if (!sameStructure(carriedStructure, changed.held)) setCarriedStructure(changed.held);
  };

  /** 의자나 장식을 머리 위로 든다. 방에서는 서버가 허락한 뒤에 든다. */
  const liftStructure = (target: CarriedStructure) => {
    if (!structureActionsOn || Date.now() < stunUntilRef.current) return;
    if (acting.current || carryIdRef.current || pendingHold.current || carriedStructureRef.current || pendingStructure.current || mySeatedChairId || myPendingChairId) return;
    closeBuildMenu();
    closeEmotePicker();
    if (isRoom) {
      pendingStructure.current = target;
      roomSocket.current?.liftStructure(target.kind, target.id);
      return;
    }
    const item = structureLiftTarget(target, gardenRef.current.chairs ?? [], gardenRef.current.decorations ?? []);
    if (!item) return;
    setCarriedStructure(target);
    play("lift", item.look, () => undefined, groundSpotFor(meRef.current, item.point, facingRef.current, item.belowFeet), item.point);
  };

  const discardHeldStructure = () => {
    const held = carriedStructureRef.current;
    if (!held || acting.current || (isRoom && !roomStructureDiscard)) return;
    const socket = roomSocket.current;
    const target = structureLiftTarget(held, chairs, decorations);
    if (!target) return;
    setEditing(false);
    if (isRoom) mesh.current?.broadcast({ t: "action", name: "discard", structure: held, facing });
    play("discard", target.look, () => {
      if (!sameStructure(carriedStructureRef.current, held)) return;
      if (isRoom) {
        if (roomSocket.current === socket) socket?.discardStructure(held.kind, held.id);
        return;
      }
      setCarriedStructure(null);
      const current = gardenRef.current;
      onGarden(held.kind === "chair"
        ? { ...current, chairs: current.chairs?.filter((chair) => chair.id !== held.id) }
        : { ...current, decorations: current.decorations?.filter((item) => item.id !== held.id) });
    });
  };

  /** 한 걸음 앞에 내려놓거나, 넘어질 때는 지정된 위치에 바로 떨어뜨린다. */
  const putDownStructure = (spot?: Point) => {
    const held = carriedStructureRef.current;
    if (!held || (!spot && (acting.current || Date.now() < stunUntilRef.current))) return;
    if (!spot) structureEditorRef.current?.commitName();
    const ahead = toGarden({ x: facingRef.current * 40, y: 14 });
    const at = clampToGarden(spot ?? { x: meRef.current.x + ahead.x, y: meRef.current.y + ahead.y });
    if (!spot && !reducedMotionRef.current) {
      const availableChairs = isRoom ? roomChairsRef.current : gardenRef.current.chairs;
      const availableDecorations = isRoom ? roomDecorationsRef.current : gardenRef.current.decorations;
      const target = structureLiftTarget(held, availableChairs ?? NO_CHAIRS, availableDecorations ?? NO_DECORATIONS);
      if (target) play("putDown", target.look, () => undefined, undefined, undefined, { structure: held, at, belowFeet: target.belowFeet });
    }
    setCarriedStructure(null);
    if (isRoom) {
      if (held.kind === "chair") {
        const next = moveStructure(roomChairsRef.current ?? [], held.id, at);
        roomChairsRef.current = next;
        setRoomChairs(next);
      } else {
        const next = moveStructure(roomDecorationsRef.current ?? [], held.id, at);
        roomDecorationsRef.current = next;
        setRoomDecorations(next);
      }
      roomSocket.current?.placeStructure(held.kind, held.id, at);
      return;
    }
    const current = gardenRef.current;
    onGarden(held.kind === "chair"
      ? { ...current, chairs: moveStructure(current.chairs ?? [], held.id, at) }
      : { ...current, decorations: moveStructure(current.decorations ?? [], held.id, at) });
  };
  dropStructureRef.current = putDownStructure;

  const waterPlanter = (planter: Decoration) => {
    const now = Date.now();
    if (!structureActionsOn || now - lastWaterAt.current < WATER_GAP_MS) return;
    lastWaterAt.current = now;
    markWatered(planter.id);
    if (isRoom) roomSocket.current?.water(planter.id);
  };

  const toggleLantern = (lantern: Decoration) => {
    if (!structureActionsOn || !canEditStructure(lantern)) return;
    const lit = !isLanternLit(lantern);
    if (isRoom) {
      setRoomDecorations((current) => current && setLanternLit(current, lantern.id, lit));
      roomSocket.current?.setLantern(lantern.id, lit);
      return;
    }
    onGarden({ ...gardenRef.current, decorations: setLanternLit(gardenRef.current.decorations ?? [], lantern.id, lit) });
  };

  const create = () => {
    closeBuildMenu(true);
    if (!canCreate) return;
    if (Date.now() < stunUntilRef.current) return;
    if (acting.current || carryId || pendingHold.current || carriedStructureRef.current || pendingStructure.current) return;
    if (mySeatedChairId || myPendingChairId) standUp();
    if (placed.length >= MAX_SPEAKERS) return flash("notice.maxSpeakers", { n: MAX_SPEAKERS });
    if (isRoom) mesh.current?.broadcast({ t: "action", name: "create", look: lookOf(defaultSound()), facing });
    else if (online) socket.current?.action("create", lookOf(defaultSound()), facing);
    play("create", lookOf(defaultSound()), () => {
      if (placedRef.current.length >= MAX_SPEAKERS) return;
      const id = newId();
      const next = addSpeaker(placedRef.current, meRef.current, id);
      if (isRoom) {
        const created = next.find((speaker) => speaker.id === id);
        if (!created) return;
        setPublicSpeakers(next);
        roomSocket.current?.saveSpeaker(created);
      } else {
        changeSpeakers(next, id);
      }
      if (Date.now() < stunUntilRef.current) return;
      carryIdRef.current = id;
      setCarryId(id);
      if (isRoom) roomSocket.current?.hold(id, facing);
      else if (online) socket.current?.hold(id, facing);
    });
  };

  const discard = () => {
    if (Date.now() < stunUntilRef.current) return;
    if (acting.current || !carried) return;
    const id = carried.id;
    setEditing(false);
    if (isRoom) mesh.current?.broadcast({ t: "action", name: "discard", look: lookOf(carried.sound), facing });
    else if (online) socket.current?.action("discard", lookOf(carried.sound), facing);
    play("discard", lookOf(carried.sound), () => {
      setCarryId(null);
      if (!online) return onGarden({ ...gardenRef.current, speakers: removeSpeaker(placedRef.current, id) });
      setPublicSpeakers(removeSpeaker(placedRef.current, id));
      speakerSaves.forget(id);
      if (isRoom) {
        roomSocket.current?.deleteSpeaker(id);
      } else {
        client.deleteSpeaker(id).catch(() => flash("notice.deleteFailed"));
      }
    }, undefined, undefined, undefined, heldSoundOf(carried, roomBlocksRef.current.blockedOwnerKeys));
  };

  /* Temporarily disabled with the toy hammer button.
  const bonkPlayer = (target: RemotePlayer) => {
    if (Date.now() < stunUntilRef.current) return;
    if (!isRoom || !roomDetailRef.current?.allowInteraction) return;
    const now = Date.now();
    if (now - lastBonkAt.current < BONK_COOLDOWN_MS) return;
    lastBonkAt.current = now;

    const dxScreen = toScreen(target).x - toScreen(meRef.current).x;
    if (dxScreen > 2) setFacing(1);
    else if (dxScreen < -2) setFacing(-1);

    triggerBonkEffect("me", "swing");
    triggerBonkEffect(target.id, "hit");
    if (playingRef.current) {
      const pan = Math.max(-1, Math.min(1, dxScreen / (CHAT_RANGE * (TILE_WIDTH / 2))));
      audio.playBonk(pan, 1);
    }
    mesh.current?.broadcast({
      t: "bonk",
      targetId: target.id,
      x: meRef.current.x,
      y: meRef.current.y,
    });
  };
  */

  // --- chat and account --------------------------------------------------------------------------------------
  const sendEmote = (emote: Emote) => {
    const now = Date.now();
    if (now - lastEmoteSentAt.current < EMOTE_COOLDOWN_MS) return;
    lastEmoteSentAt.current = now;
    setEmoteCooling(true);
    closeEmotePicker(true);
    showEmote("me", emote);
    const message = { t: "emote", emote } as const;
    if (isRoom) mesh.current?.broadcast(message);
    else if (isLocalTest) localTest.current?.broadcast(message);
  };

  const sendChat = () => {
    const text = cleanMessage(draft);
    if (text) {
      if (isRoom || isLocalTest) {
        if (isRoom && !entry?.canChat) {
          flash("notice.chatLogin");
          return;
        }
        const now = Date.now();
        if (now - lastChatSentAt.current < CHAT_COOLDOWN_MS) {
          flash("notice.chatSlow");
          return;
        }
        lastChatSentAt.current = now;
        const color = settingsRef.current.chatColor || undefined;
        const message = { t: "chat" as const, text, color, ...meRef.current };
        if (isLocalTest) localTest.current?.broadcast(message);
        else mesh.current?.broadcast(message);
        receiveChat({
          senderId: myId.current,
          name: isLocalTest ? testName : entry?.name || settingsRef.current.name || t("name.me"),
          ...message,
        });
      } else {
        socket.current?.chat(text, settingsRef.current.chatColor || undefined);
      }
      setDraft("");
    }
    chatInput.current?.blur();
  };

  const changeName = (name: string) => {
    if (online && !entry?.user) return;
    setNameError("");
    onSettings({ ...settings, name });
    settingsRef.current = { ...settings, name };
    if (isRoom) roomSocket.current?.rename(name);
    else if (online) socket.current?.rename(name);
  };

  const afterLogin = async (_user: User) => {
    setPanel(null);
    await onSyncAccount?.();
    await connect();
  };

  const logout = async () => {
    try {
      await client.logout();
      setPanel(null);
      await connect();
    } catch {
      flash("notice.logoutFailed");
    }
  };

  const spawn = useCallback((id: string, at: number) => {
    setSpawns((current) => ({ ...current, [id]: at }));
    setTimeout(() => {
      if (!alive.current) return;
      setSpawns((current) => {
        if (current[id] !== at) return current;
        const next = { ...current };
        delete next[id];
        return next;
      });
    }, PARACHUTE_MS);
  }, []);

  // This player parachutes in the first time the garden is reachable.
  useEffect(() => {
    if (link !== "online") return;
    const now = Date.now();
    reachedAt.current = now;
    if (mySpawnAt.current) return;
    mySpawnAt.current = now;
    spawn("me", now);
  }, [link, spawn]);

  // Players who join after this player has landed parachute in; those already here are standing.
  useEffect(() => {
    const now = Date.now();
    const late = reachedAt.current > 0 && now - reachedAt.current >= LATE_JOIN_MS;
    const ids = new Set(Object.keys(others));
    for (const id of ids) {
      if (seenPlayers.current.has(id)) continue;
      seenPlayers.current.add(id);
      if (late) spawn(id, now);
    }
    for (const id of seenPlayers.current) if (!ids.has(id)) seenPlayers.current.delete(id);
  }, [others, spawn]);

  const myName = online ? entry?.name ?? "…" : settings.name || t("name.me");
  const decorationById = useMemo(() => new Map(decorations.map((item) => [item.id, item])), [decorations]);
  const structureLook = useCallback((held: CarriedStructure | null | undefined): CarriedStructureLook | undefined => {
    if (!held) return undefined;
    if (held.kind === "chair") {
      const chair = chairById.get(held.id);
      return chair ? { kind: "chair", lit: true, flipped: chair.flipped } : undefined;
    }
    const item = decorationById.get(held.id);
    return item ? { kind: item.kind, lit: isLanternLit(item), brightness: item.brightness } : undefined;
  }, [chairById, decorationById]);
  const heldStructureKeys = useMemo(() => {
    const keys = new Set<string>();
    const hide = (structure?: CarriedStructure | null) => {
      if (structure) keys.add(`${structure.kind}:${structure.id}`);
    };
    for (const player of Object.values(others)) hide(player.carryingStructure);
    for (const remote of Object.values(remoteActions)) hide(remote?.placement?.structure);
    hide(carriedStructure);
    hide(action?.placement?.structure);
    return keys;
  }, [others, remoteActions, carriedStructure, action]);
  // 들고 있던 구조물이 배치에서 사라지면(정원 초기화, 다른 편집자) 손을 비운다.
  useEffect(() => {
    if (carriedStructure && !structureLook(carriedStructure)) setCarriedStructure(null);
  }, [carriedStructure, structureLook, setCarriedStructure]);
  const actors: Actor[] = useMemo(() => {
    const list: Actor[] = Object.values(others).map((player) => {
      const remoteAction = remoteActions[player.id];
      const held = player.carrying ? placed.find((speaker) => speaker.id === player.carrying) : undefined;
      const blocked = roomBlocks.blockedPeerIds.includes(player.id);
      const seatChairId = seatByPeer[player.id];
      const seatedChair = seatChairId ? chairById.get(seatChairId) : undefined;
      const sound = carriedState(remoteAction, heldSoundOf(held, roomBlocks.blockedOwnerKeys));
      return {
        id: player.id,
        x: seatedChair ? seatedChair.x : player.x,
        y: seatedChair ? seatedChair.y : player.y,
        name: player.name,
        label: player.place,
        bubble: blocked ? undefined : bubbles[player.id]?.text,
        emote: blocked ? undefined : emotes[player.id],
        kind: player.character,
        custom: player.custom,
        facing: seatedChair ? chairFacing(seatedChair) : motion[player.id]?.facing,
        walking: seatedChair ? false : motion[player.id]?.walking,
        seated: !!seatedChair,
        seatApproach: seatedChair ? player.seatApproach : undefined,
        muted: player.muted,
        grayscale: blocked,
        bonk: blocked ? undefined : bonks[player.id],
        spawnedAt: spawns[player.id],
        carrying: remoteAction ? undefined : held ? lookOf(held.sound) : undefined,
        ...sound,
        grayscaleProp: blocked || sound.grayscaleProp,
        carryingStructure: remoteAction ? undefined : structureLook(player.carryingStructure),
        action: remoteAction,
      };
    });
    const myChair = mySeatedChairId ? chairById.get(mySeatedChairId) : undefined;
    list.push({
      id: "me",
      x: myChair && !seatApproach ? myChair.x : me.x,
      y: myChair && !seatApproach ? myChair.y : me.y,
      name: isLocalTest ? testName : myName,
      label: isLocalTest ? testPlace : place || "…",
      bubble: bubbles.me?.text,
      emote: emotes.me,
      kind: settings.character,
      custom: settings.customCharacter || undefined,
      facing: myChair ? chairFacing(myChair) : facing,
      walking: myChair ? false : walking,
      seated: !!myChair,
      seatApproach: myChair ? seatApproach : undefined,
      muted: !playing,
      stamina: staminaUi,
      bonk: bonks.me,
      spawnedAt: spawns.me,
      carrying: action ? undefined : carried ? lookOf(carried.sound) : undefined,
      ...carriedState(action, heldSoundOf(carried, roomBlocks.blockedOwnerKeys)),
      carryingStructure: action ? undefined : structureLook(carriedStructure),
      action,
    });
    return list;
  }, [others, remoteActions, placed, motion, bubbles, bonks, spawns, me, myName, place, facing, walking, playing, staminaUi, settings.character, settings.customCharacter, carried, action, isLocalTest, testName, testPlace, roomBlocks, mutedSpeakerIds, emotes, seatByPeer, chairById, mySeatedChairId, seatApproach, structureLook, carriedStructure]);

  const liftable = useMemo(() => {
    if (carryId || carriedStructure || action || mySeatedChairId || myPendingChairId) return null;
    return placed
      .filter((speaker) => !heldIds.has(speaker.id) && canEditSpeaker(speaker))
      .map((speaker) => ({ speaker, gap: distance(speaker, me) }))
      .filter((item) => item.gap <= PICK_UP_TILES)
      .sort((a, b) => a.gap - b.gap)[0]?.speaker ?? null;
  }, [canEditSpeaker, carryId, carriedStructure, action, mySeatedChairId, myPendingChairId, placed, heldIds, me]);

  /*
  const bonkable = useMemo(() => {
    if (!isRoom || !roomDetail?.allowInteraction || carryId || action || liftable) return null;
    return Object.values(others)
      .map((player) => ({ player, gap: distance(player, me) }))
      .filter((item) => item.gap <= BONK_RANGE)
      .sort((a, b) => a.gap - b.gap)[0]?.player ?? null;
  }, [isRoom, roomDetail?.allowInteraction, carryId, action, liftable, others, me]);
  */

  const markers: Marker[] = [];
  /** Closes the held object's editor the way Escape does, keeping a typed structure name. */
  const closeHeldEditor = () => {
    structureEditorRef.current?.commitName();
    setEditing(false);
  };
  /** Key hints on the web: E lifts and puts down, F interacts. */
  const liftKey = Platform.OS === "web" ? " (E)" : "";
  const actionKey = Platform.OS === "web" ? " (F)" : "";
  let primaryAction: (() => void) | null = null;
  let liftAction: (() => void) | null = null;
  /*
  if (bonkable) {
    markers.push({
      id: "bonk",
      x: bonkable.x,
      y: bonkable.y,
      offsetX: -54,
      offsetY: -34,
      content: <Btn small variant="primary" title={t("near.bonk")} onPress={() => bonkPlayer(bonkable)} testID="player-bonk" />,
    });
  }
  */
  if (carried && !action) {
    liftAction = putDown;
    if (canEditHeldSpeaker) primaryAction = editing ? closeHeldEditor : () => setEditing(true);
    markers.push({
      id: "hold",
      x: me.x,
      y: me.y,
      offsetX: wide ? 104 : 0,
      offsetY: wide ? -30 : 30,
      content: (
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Btn small variant="mint" title={t("hold.putDown") + liftKey} onPress={putDown} testID="speaker-put-down" />
          {!editing && canEditHeldSpeaker && <Btn small title={t("hold.edit") + actionKey} onPress={() => setEditing(true)} testID="speaker-edit" />}
        </View>
      ),
    });
  }
  if (carriedStructure && !action) {
    liftAction = () => putDownStructure();
    if (canEditHeldStructure) primaryAction = editing ? closeHeldEditor : () => setEditing(true);
    markers.push({
      id: "structure-hold",
      x: me.x,
      y: me.y,
      offsetX: wide ? 96 : 0,
      offsetY: wide ? -30 : 34,
      content: (
        <BubbleMenu
          key={`hold-${carriedStructure.id}`}
          open
          direction="right"
          role="none"
          wrap={!wide}
          reducedMotion={reducedMotion}
          items={[
            { key: "put", label: t("hold.putDown") + liftKey, testID: "structure-put-down", variant: "mint", onPress: () => putDownStructure() },
            ...(!editing && canEditHeldStructure ? [{ key: "edit", label: t("hold.edit") + actionKey, testID: "structure-edit", onPress: () => setEditing(true) }] : []),
          ]}
        />
      ),
    });
  }

  const canSitNow = !action && !carryId && !carriedStructure && !mySeatedChairId && !myPendingChairId && (!isRoom || roomSeatsSupported);
  const handsFree = !action && !carryId && !carriedStructure && !mySeatedChairId && !myPendingChairId;
  const activeSeatChair = mySeatedChairId
    ? chairById.get(mySeatedChairId)
    : myPendingChairId
      ? chairById.get(myPendingChairId)
      : undefined;
  if (mySeatedChairId && activeSeatChair) {
    primaryAction = standUp;
    markers.push({
      id: "chair-stand",
      x: activeSeatChair.x,
      y: activeSeatChair.y,
      offsetX: 66,
      offsetY: -30,
      content: <Btn small variant="mint" title={t("seat.stand") + actionKey} onPress={standUp} testID="chair-stand" />,
    });
  } else if (myPendingChairId && activeSeatChair) {
    markers.push({
      id: "chair-sit-pending",
      x: activeSeatChair.x,
      y: activeSeatChair.y,
      offsetX: 66,
      offsetY: -30,
      content: <Btn small variant="plain" title={t("seat.pending")} disabled onPress={() => undefined} testID="chair-sit-pending" />,
    });
  }

  // 가까운 스피커, 의자, 장식 가운데 가장 가까운 하나에만 동작 말풍선을 띄워 버튼이 겹치지 않게 한다.
  type NearTarget = { id: string; x: number; y: number; gap: number; items: BubbleItem[]; primary: (() => void) | null; lift?: () => void };
  const nearTargets: NearTarget[] = [];
  if (handsFree) {
    if (liftable) {
      nearTargets.push({
        id: `speaker-${liftable.id}`, x: liftable.x, y: liftable.y, gap: distance(liftable, me),
        items: [{ key: "lift", label: t("near.lift") + liftKey, testID: "speaker-lift", variant: "mint", onPress: () => lift(liftable) }],
        primary: null,
        lift: () => lift(liftable),
      });
    }
    for (const chair of chairs) {
      const gap = distance(chair, me);
      if (gap > PICK_UP_TILES || heldStructureKeys.has(`chair:${chair.id}`)) continue;
      const occupied = isRoom ? !!roomSeats[chair.id] : privateSeatChairId === chair.id;
      if (occupied) continue;
      const items: BubbleItem[] = [];
      const sit = canSitNow ? () => sitOnChair(chair) : null;
      const liftChair = structureActionsOn && canEditStructure(chair) ? () => liftStructure({ kind: "chair", id: chair.id }) : undefined;
      if (liftChair) items.push({ key: "lift", label: t("near.lift") + liftKey, testID: "chair-lift", variant: "mint", onPress: liftChair });
      if (sit) items.push({ key: "sit", label: t("seat.sit") + actionKey, testID: "chair-sit", variant: "plain", onPress: sit });
      if (items.length) nearTargets.push({ id: `chair-${chair.id}`, x: chair.x, y: chair.y, gap, items, primary: sit, lift: liftChair });
    }
    for (const item of decorations) {
      const gap = distance(item, me);
      if (gap > PICK_UP_TILES || heldStructureKeys.has(`decoration:${item.id}`)) continue;
      const editable = canEditStructure(item);
      const items: BubbleItem[] = [];
      let primary: (() => void) | null = null;
      const liftItem = structureActionsOn && editable ? () => liftStructure({ kind: "decoration", id: item.id }) : undefined;
      if (liftItem) items.push({ key: "lift", label: t("near.lift") + liftKey, testID: "decoration-lift", variant: "mint", onPress: liftItem });
      if (structureActionsOn && item.kind === "planter") {
        primary = () => waterPlanter(item);
        items.push({ key: "water", label: t("structure.water") + actionKey, testID: "planter-water", variant: "plain", onPress: primary });
      }
      if (structureActionsOn && item.kind === "lantern" && editable) {
        primary = () => toggleLantern(item);
        items.push({ key: "light", label: t(isLanternLit(item) ? "structure.lightOff" : "structure.lightOn") + actionKey, testID: "lantern-toggle", variant: "plain", onPress: primary });
      }
      if (items.length) nearTargets.push({ id: `decoration-${item.id}`, x: item.x, y: item.y, gap, items, primary, lift: liftItem });
    }
  }
  const nearest = nearTargets.sort((a, b) => a.gap - b.gap)[0];
  if (nearest) {
    if (nearest.primary) primaryAction = nearest.primary;
    if (nearest.lift) liftAction = nearest.lift;
    markers.push({
      id: "near-actions",
      x: nearest.x,
      y: nearest.y,
      offsetX: 0,
      offsetY: 30,
      content: (
        <BubbleMenu
          key={nearest.id}
          open
          direction="right"
          role="toolbar"
          label={nearest.items.map((item) => item.label).join(", ")}
          testID="near-actions"
          reducedMotion={reducedMotion}
          items={nearest.items}
        />
      ),
    });
  }
  primaryActionRef.current = primaryAction;
  liftActionRef.current = liftAction;

  const heard = audibleCount(me, audibleSpeakers);
  const visibleChat = useMemo(
    () => roomBlocks.blockedPeerIds.length
      ? chatLog.filter((entry) => !roomBlocks.blockedPeerIds.includes(entry.senderId))
      : chatLog,
    [chatLog, roomBlocks],
  );
  const showEditor = editing && (canEditHeldSpeaker || canEditHeldStructure) && !action;
  const showChat = !showEditor && (isLocalTest || (online && link === "online"));
  const showComposer = showChat || (!online && !showEditor);
  const canOpenBuild = canCreate && !carried && !carriedStructure && !action && link === "online" && !panel && !askNature && !selectedMember;
  buildAvailable.current = canOpenBuild;
  useEffect(() => {
    if (!canOpenBuild) closeBuildMenu();
    else if (buildOpen && Platform.OS === "web") {
      const frame = requestAnimationFrame(() => {
        const menu = buildMenu.current as unknown as HTMLElement | null;
        menu?.querySelector<HTMLElement>('[role="button"]:not([aria-disabled="true"])')?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [canOpenBuild, closeBuildMenu, buildOpen]);
  const buildLabel = t("top.create") + (Platform.OS === "web" ? " (B)" : "");
  const discardLabel = t(carried ? "top.discard" : "top.discardStructure");
  const discardDisabled = !!action || (!carried && isRoom && !roomStructureDiscard);
  const setBuildTrigger = useCallback((node: React.ComponentRef<typeof View> | null) => {
    buildTrigger.current = node;
    if (node && Platform.OS === "web") {
      const element = node as unknown as HTMLElement;
      element.title = buildLabel;
      element.setAttribute("aria-keyshortcuts", "B");
    }
  }, [buildLabel]);
  const setDiscardTrigger = useCallback((node: React.ComponentRef<typeof View> | null) => {
    buildTrigger.current = node;
    if (node && Platform.OS === "web") (node as unknown as HTMLElement).title = discardLabel;
  }, [discardLabel]);

  const canOpenEmotes = showComposer && !panel && !askNature && !selectedMember;
  emotesAvailable.current = canOpenEmotes;
  useEffect(() => {
    if (!canOpenEmotes) closeEmotePicker();
    else if (emoteOpen && Platform.OS === "web") {
      const picker = emotePicker.current as unknown as HTMLElement | null;
      picker?.querySelector<HTMLElement>('[role="button"]')?.focus();
    }
  }, [canOpenEmotes, closeEmotePicker, emoteOpen]);
  const emoteLabel = t("emote.open") + (Platform.OS === "web" ? " (Q)" : "");
  const setEmoteTrigger = useCallback((node: React.ComponentRef<typeof View> | null) => {
    emoteTrigger.current = node;
    if (node && Platform.OS === "web") {
      const element = node as unknown as HTMLElement;
      element.title = emoteLabel;
      element.setAttribute("aria-keyshortcuts", "E");
    }
  }, [emoteLabel]);

  const menuHandlers = useRef({ onSettings, changeName, togglePlay, logout, onExit, downloadNature, developer });
  menuHandlers.current = { onSettings, changeName, togglePlay, logout, onExit, downloadNature, developer };
  const menuOpen = panel === "menu";
  const loggedIn = !!(entry?.user ?? client.currentUser);
  const menuCard = useMemo(
    () => (
      <MenuCard
        client={client}
        open={menuOpen}
        playing={playing}
        settings={settings}
        user={entry?.user ?? null}
        online={online}
        shownName={myName}
        nameError={nameError ? t(nameError) : ""}
        nature={patch?.phase ?? null}
        onDownloadNature={() => menuHandlers.current.downloadNature()}
        developer={
          mode === "test" ? (
            <View testID="developer-options" style={{ gap: 6, padding: 10, borderRadius: 14, borderWidth: 2, borderColor: colors.butter, borderStyle: "dashed" }}>
              <T size={12.5} tone="muted" weight="700">{t("dev.title") + TEST_ONLY_MARK}</T>
              <Btn small title={t("dev.redownload")} onPress={() => menuHandlers.current.developer.redownload()} testID="dev-redownload" />
              <Btn small title={t("dev.notice")} onPress={() => menuHandlers.current.developer.notice()} testID="dev-notice" />
              <Btn small title={t("dev.notices")} onPress={() => menuHandlers.current.developer.notices()} testID="dev-notices" />
              <Btn small title={t("dev.flash")} onPress={() => menuHandlers.current.developer.flash()} testID="dev-flash" />
            </View>
          ) : undefined
        }
        custom={<MyCharacters client={client} loggedIn={loggedIn} open={menuOpen} settings={settings} onChange={(next) => menuHandlers.current.onSettings(next)} />}
        onChange={(next) => menuHandlers.current.onSettings(next)}
        onName={(name) => menuHandlers.current.changeName(name)}
        onPresets={() => setPanel("presets")}
        onLogin={() => setPanel("login")}
        onLogout={() => void menuHandlers.current.logout()}
        onExit={() => menuHandlers.current.onExit()}
        onClose={() => setPanel(null)}
      />
    ),
    [menuOpen, playing, settings, entry?.user, online, myName, nameError, t, patch?.phase, client, loggedIn, mode],
  );
  const lostText = online && link === "lost" ? t(enterError || "notice.lost") : "";
  useEffect(() => {
    if (lostText) showToast({ id: "connection", text: lostText, kind: "message", seconds: null });
    else dismissToast("connection");
  }, [lostText]);
  useEffect(() => () => dismissToast("connection"), []);

  const roomRoster = useMemo((): RoomMember[] => {
    if (!isRoom || !roomDetail) return [];
    const list: RoomMember[] = Object.values(roomMembers);
    list.push({
      peerId: myId.current,
      name: myName,
      place: place || "…",
      country: entry?.country ?? roomDetail.hostCountry,
      character: settings.character,
      custom: settings.customCharacter || undefined,
      muted: !playing,
      joinedAt: myJoinedAt.current,
      isGuest: !entry?.user,
    });
    return list;
  }, [isRoom, roomDetail, roomMembers, myName, place, entry?.country, entry?.user, settings.character, settings.customCharacter, playing]);

  if (online && (link === "replaced" || link === "adminClosed")) {
    const isAdminClosed = link === "adminClosed";
    return (
      <View testID={isAdminClosed ? "garden-admin-closed" : "garden-replaced"} style={{ flex: 1, backgroundColor: colors.sky, alignItems: "center", justifyContent: "center", padding: 20 }}>
        <View style={{ width: "100%", maxWidth: 380, backgroundColor: colors.panel, borderRadius: 24, borderWidth: 2, borderColor: colors.panelEdge, padding: 20, gap: 14 }}>
          <T size={15} weight="700">{t(isAdminClosed ? "notice.adminClosed" : "notice.replaced")}</T>
          <Btn variant="primary" title={t("common.back")} onPress={onExit} testID={isAdminClosed ? "admin-closed-exit" : "replaced-exit"} />
        </View>
      </View>
    );
  }

  const statusTitle = isRoom && roomDetail
    ? `${countryFlag(roomDetail.hostCountry.code)} ${roomTitle(roomDetail, t)} · ${t("lobby.players", { count: Object.keys(others).length + 1, max: roomDetail.maxPlayers })}`
    : t(online ? "status.public" : mode === "test" ? "status.test" : "status.mine") +
      ((online && link === "online") || isLocalTest ? " · " + t("status.people", { n: Object.keys(others).length + 1 }) : "");

  return (
    <View style={{ flex: 1, backgroundColor: colors.sky, flexDirection: "column" }}>
    <View onLayout={(event) => setGardenHeight(event.nativeEvent.layout.height)} style={{ flex: 1, flexDirection: wide ? "row" : "column" }}>
      <View style={{ flex: 1 }}>
        <Scene daylight={daylight} me={me} actors={actors} speakers={speakers} chairs={chairs} decorations={decorations} heldStructureKeys={heldStructureKeys} wateredAt={wateredAt} mutedSpeakerIds={mutedSpeakerIds} onInspectActor={isRoom ? inspectMember : undefined} carriedId={carryId} heldIds={heldIds} chatRipples={chatRipples} markers={markers} onInput={(input, run) => {
            joystick.current = input;
            joystickRun.current = run;
          }}
          onJoystickStart={() => { closeEmotePicker(); closeBuildMenu(); }}
          tackleStart={settings.tackleStart}
          canFlick={(now) => canTackle(now, true)}
          onFlick={(direction) => startTackle(direction, true)}
        />

        <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top: insets.top + 8, paddingHorizontal: 10, gap: 6, zIndex: 30 }}>
          <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "flex-start", gap: 6 }}>
            <View pointerEvents="box-none" style={{ flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 6 }}>
              {(canCreate || carried || carriedStructure) && link === "online" && (
                carried || carriedStructure
                  ? (
                    <Btn
                      small
                      variant="danger"
                      buttonRef={setDiscardTrigger}
                      title={discardLabel}
                      disabled={discardDisabled}
                      style={{ width: buildButtonWidth }}
                      onPress={carried ? discard : discardHeldStructure}
                      testID={carried ? "speaker-discard" : "structure-discard"}
                      renderIcon={(open, color) => <TrashIcon open={open} color={color} instant={reducedMotion || discardDisabled} />}
                    />
                  )
                  : (
                    <View pointerEvents="box-none" style={{ position: "relative", zIndex: 40 }}>
                      <Btn
                        small
                        buttonRef={setBuildTrigger}
                        variant={buildOpen && canOpenBuild ? "mint" : "primary"}
                        title={t("top.create")}
                        expanded={buildOpen && canOpenBuild}
                        disabled={!!action || !!carryId || !!carriedStructure}
                        onPress={() => { chatInput.current?.blur(); toggleBuildMenu(); }}
                        onLayout={({ nativeEvent }) => {
                          // React Native Web rounds layout.width to an integer.
                          const webTarget = Platform.OS === "web"
                            ? (nativeEvent as typeof nativeEvent & { target?: HTMLElement }).target
                            : undefined;
                          const measured = webTarget?.getBoundingClientRect().width ?? nativeEvent.layout.width;
                          if (measured > 0) setBuildButtonWidth(measured);
                        }}
                        testID="structure-create"
                      />
                      <BuildMenu
                        open={buildOpen && canOpenBuild}
                        reducedMotion={reducedMotion}
                        maxWidth={Math.min(260, Math.max(180, width - 20))}
                        menuRef={buildMenu}
                        showChair={showChair}
                        showDecorations={showDecorations}
                        onBuildSpeaker={create}
                        onBuildStructure={buildRandomStructure}
                      />
                    </View>
                  )
              )}
              {isRoom && link === "online" && roomDetail && (
                <Btn small title={t("room.button")} onPress={() => setPanel("room")} testID="open-room-panel" />
              )}
            </View>
            {wide && (
              <View style={{ flex: 1, minWidth: 0, alignItems: "center" }}>
                <GardenStatus
                  title={statusTitle}
                  detail={patch?.phase === "failed" ? t("patch.failed") : t("status.heard", { n: heard })}
                  progress={patch?.phase === "downloading" ? (patch.totalBytes ? patch.doneBytes / patch.totalBytes : 0) : null}
                  gaugeLabel={t("status.downloading")}
                />
              </View>
            )}
            <View pointerEvents="box-none" style={{ flex: 1, flexDirection: "row", justifyContent: "flex-end", gap: 6 }}>
              <SoundButton
                compact={!wide}
                playing={playing}
                volume={settings.volume}
                mono={settings.mono}
                onToggle={() => void togglePlay()}
                onVolume={(volume) => onSettings({ ...settings, volume })}
                onMono={(mono) => onSettings({ ...settings, mono })}
              />
              <IconBtn label={t("top.menu")} onPress={() => setPanel("menu")} testID="open-menu">
                <MenuIcon />
              </IconBtn>
            </View>
          </View>
        </View>

        {showComposer && (
          <View pointerEvents="box-none" style={{ position: "absolute", left: 10, right: wide ? 100 : 10, bottom: insets.bottom + 10, maxWidth: 520, gap: 6 }}>
            {mode === "test" && (
              <View testID="test-time" style={{ backgroundColor: "rgba(255,250,242,0.92)", borderRadius: 14, borderWidth: 1.5, borderColor: colors.panelEdge, paddingHorizontal: 10, paddingVertical: 4 }}>
                <Slider
                  label={t("test.time") + TEST_ONLY_MARK}
                  min={0}
                  max={24 * 60 - TEST_TIME_STEP}
                  value={testMinutes}
                  accessibilityStep={TEST_TIME_STEP}
                  format={formatClock}
                  onChange={(minutes) => setTestMinutes(Math.round(minutes / TEST_TIME_STEP) * TEST_TIME_STEP)}
                  testID="test-time-slider"
                />
              </View>
            )}
            {showChat && <ChatLog entries={visibleChat} />}
            <View pointerEvents="box-none" style={{ flexDirection: "row", alignItems: "flex-end", gap: 6 }}>
              {/* 이모트 말풍선은 입력 줄 위에 떠서 채팅 기록과 입력 줄의 크기와 위치를 바꾸지 않는다. */}
              <BubbleMenu
                open={emoteOpen && canOpenEmotes}
                direction="up"
                round
                wrap
                role="toolbar"
                label={t("emote.open")}
                testID="emote-picker"
                menuRef={emotePicker}
                reducedMotion={reducedMotion}
                style={{ position: "absolute", left: 0, bottom: "100%", marginBottom: 8, maxWidth: Math.max(BUBBLE_ROW_MIN, width - 20), zIndex: 35 }}
                items={EMOTE_CHOICES.map((emote) => ({
                  key: emote,
                  label: t(`emote.${emote}`),
                  testID: `send-emote-${emote}`,
                  disabled: emoteCooling,
                  icon: <T size={22}>{EMOTE_ICONS[emote]}</T>,
                  onPress: () => sendEmote(emote),
                }))}
              />
              <IconBtn
                buttonRef={setEmoteTrigger}
                label={emoteLabel}
                expanded={emoteOpen && canOpenEmotes}
                onPress={() => { chatInput.current?.blur(); toggleEmotePicker(); }}
                variant={emoteOpen ? "mint" : "plain"}
                testID="emote-toggle"
              >
                <T size={22}>{EMOTE_ICONS.joy}</T>
              </IconBtn>
              {showChat && (isLocalTest || entry?.canChat ? (
                <>
                  <View style={{ flex: 1 }}>
                    <Input inputRef={chatInput} label={t("chat.label")} placeholder={t("chat.placeholder")} value={draft} maxLength={CHAT_MAX_LENGTH} onChangeText={setDraft} onFocus={() => { closeEmotePicker(); closeBuildMenu(); }} onSubmit={sendChat} testID="chat-input" />
                  </View>
                  <Btn variant="primary" title={t("chat.send")} disabled={!draft.trim()} onPress={sendChat} testID="chat-send" />
                </>
              ) : (
                <Btn small variant="mint" title={t("chat.login")} onPress={() => setPanel("login")} testID="chat-login" />
              ))}
            </View>
          </View>
        )}
      </View>

      <EditorPanel open={showEditor} wide={wide} availableHeight={gardenHeight} insetTop={insets.top} insetBottom={insets.bottom} reducedMotion={reducedMotion}>
          {carried && canEditHeldSpeaker ? <SpeakerEditor
            speaker={carried}
            onChange={(speaker) => changeSpeakers(updateSpeaker(placedRef.current, speaker.id, { name: speaker.name, sound: speaker.sound }), speaker.id)}
            onClose={() => setEditing(false)}
            readSpectrum={() => audio.spectrum(carried.id)}
            natureLock={mode === "test" ? null : natureLock}
            natureSilent={mode === "test" && natureLock !== null}
            presets={settings.speakerPresets}
            onSavePreset={onSaveSpeakerPreset}
            onDeletePreset={onDeleteSpeakerPreset}
          /> : heldStructureItem && canEditHeldStructure && <StructureEditor
            key={heldStructureItem.id}
            ref={structureEditorRef}
            item={heldStructureItem}
            canName={!online || roomStructureEdit}
            canFlipChair={!online || roomChairFlip}
            canChangeKind={!online || (isRoom && roomKindChange) ? (kind) => kind === "chair" ? chairs.length < MAX_CHAIRS : decorations.length < MAX_DECORATIONS : undefined}
            onKindChange={changeHeldStructureKind}
            onChange={saveHeldStructure}
            onClose={() => setEditing(false)}
          />}
      </EditorPanel>
    </View>
    <AdBanner visible={!panel && !askNature && !(online && (link === "consent" || link === "entering" || link === "replaced" || link === "adminClosed"))} />

      {online && (link === "consent" || link === "entering") && (
        <Modal>
          {link === "consent" ? (
            <ConsentCard
              busy={false}
              error={enterError ? t(enterError) : ""}
              onCancel={onExit}
              onAgree={() => {
                onSettings({ ...settings, consent: true });
                settingsRef.current = { ...settings, consent: true };
                void connect();
              }}
            />
          ) : (
            <View style={{ backgroundColor: colors.panel, borderRadius: 24, borderWidth: 2, borderColor: colors.panelEdge, padding: 18, gap: 12 }}>
              <T size={16} weight="800">{t("entering.title")}</T>
              <Btn title={t("common.back")} onPress={onExit} />
            </View>
          )}
        </Modal>
      )}
      {askNature && !(online && (link === "consent" || link === "entering")) && (
        <Modal>
          <NatureDownloadCard megabytes={Math.max(1, Math.round(askNature.bytes / 1e6))} onDownload={() => answerNature(true)} onLater={(dontAsk) => answerNature(false, dontAsk)} />
        </Modal>
      )}
      <Modal hidden={panel !== "menu"} onClose={() => setPanel(null)} maxWidth={MENU_CARD_WIDTH}>
        {menuCard}
      </Modal>
      {panel === "login" && (
        <Modal onClose={() => setPanel(null)}>
          <LoginCard client={client} onLoggedIn={afterLogin} onClose={() => setPanel(null)} />
        </Modal>
      )}
      {panel === "room" && isRoom && roomDetail && (
        <Modal onClose={() => setPanel(null)} maxWidth={ROOM_PANEL_WIDTH}>
          <RoomPanel
            room={roomDetail}
            myPeerId={myId.current}
            members={roomRoster}
            onUpdateSettings={updateRoomSettings}
            onTransferHost={(peerId) => roomSocket.current?.transferHost(peerId)}
            onSetSpeakerEditor={(peerId, allowed) => roomSocket.current?.setSpeakerEditor(peerId, allowed)}
            onInspectMember={inspectMember}
            onKick={(peerId) => roomSocket.current?.kick(peerId)}
            onLeave={() => {
              setPanel(null);
              onExit();
            }}
            onClose={() => setPanel(null)}
          />
        </Modal>
      )}
      {selectedMember && (
        <Modal onClose={() => setSelectedPeerId(null)}>
          <PlayerInfo
            member={selectedMember}
            isHost={roomDetail?.hostPeerId === selectedMember.peerId}
            signedIn={signedIn && !!ownerKey}
            blocked={roomBlocks.blockedPeerIds.includes(selectedMember.peerId)}
            blockedByMe={roomBlocks.blockedByMePeerIds.includes(selectedMember.peerId)}
            onBlock={(blocked) => roomSocket.current?.setBlock(selectedMember.peerId, blocked)}
            onClose={() => setSelectedPeerId(null)}
          />
        </Modal>
      )}
      {panel === "presets" && (
        <Modal onClose={() => setPanel(null)}>
          <PresetCard
            garden={garden}
            onApply={(id) => {
              setCarriedStructure(null);
              setCarryId(null);
              setEditing(false);
              onGarden(applyPreset(garden, id));
            }}
            onSave={(name) => onGarden(savePreset(garden, name, newId()))}
            onDelete={(id) => onGarden(deletePreset(garden, id))}
            onReset={() => {
              standUp();
              setCarriedStructure(null);
              setCarryId(null);
              setEditing(false);
              onGarden(resetGarden());
            }}
            onClose={() => setPanel(null)}
          />
        </Modal>
      )}
    </View>
  );
}
