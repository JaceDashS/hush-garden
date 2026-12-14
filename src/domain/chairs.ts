import { clampToGarden, toScreen, type Point } from "./world";

export const MAX_CHAIRS = 24;
export const MAX_DECORATIONS = 24;
export const STRUCTURE_NAME_MAX_LENGTH = 24;
export const DECORATION_KINDS = ["planter", "lantern"] as const;
export type DecorationKind = (typeof DECORATION_KINDS)[number];
export type BuildableStructure = "chair" | DecorationKind;
export const BUILDABLE_STRUCTURES = ["chair", ...DECORATION_KINDS] as const;

/** Picks uniformly among the permitted kinds with room in their collection. */
export function randomStructureKind(
  showChair: boolean,
  showDecorations: boolean,
  chairCount: number,
  decorationCount: number,
  random = Math.random,
): BuildableStructure | undefined {
  const kinds = BUILDABLE_STRUCTURES.filter((kind) => kind === "chair"
    ? showChair && chairCount < MAX_CHAIRS
    : showDecorations && decorationCount < MAX_DECORATIONS);
  return kinds.length ? kinds[Math.floor(random() * kinds.length)] : undefined;
}

export interface Chair extends Point {
  id: string;
  name?: string;
  ownerKey?: string;
  flipped?: true;
}

export interface StructureEdits {
  name: string;
  lit?: boolean;
  brightness?: number;
  flipped?: boolean;
}

export function chairFacing(chair: Chair): 1 | -1 {
  return chair.flipped ? -1 : 1;
}

export function setChairFlipped(chairs: readonly Chair[], id: string, flipped: boolean): Chair[] {
  return chairs.map((chair) => {
    if (chair.id !== id || !!chair.flipped === flipped) return chair;
    const next = { ...chair };
    if (flipped) next.flipped = true;
    else delete next.flipped;
    return next;
  });
}

export interface Decoration extends Point {
  id: string;
  name?: string;
  kind: DecorationKind;
  ownerKey?: string;
  /** 꺼진 랜턴만 false를 가진다. 생략하면 켜진 것이어서 예전에 저장한 정원도 그대로 밝다. */
  lit?: false;
  /** Lantern brightness from 0.1 to 3. The default of 1 is omitted. */
  brightness?: number;
}

/** 의자와 장식 중 손에 들고 옮길 수 있는 구조물이다. 와이어에서는 장식 종류를 `decoration`으로 묶는다. */
export type StructureKind = "chair" | "decoration";

export interface CarriedStructure {
  kind: StructureKind;
  id: string;
}

/** Replaces a held private garden structure, preserving its identity and placement. */
export function changeStructureKind(
  chairs: readonly Chair[],
  decorations: readonly Decoration[],
  held: CarriedStructure,
  kind: BuildableStructure,
): { chairs: Chair[]; decorations: Decoration[]; held: CarriedStructure } | null {
  const item = (held.kind === "chair" ? chairs : decorations).find(({ id }) => id === held.id);
  if (!item || kind === ("kind" in item ? item.kind : "chair")) return null;
  const { id, x, y, name, ownerKey } = item;
  const base = { id, x, y, ...(name !== undefined ? { name } : {}), ...(ownerKey !== undefined ? { ownerKey } : {}) };
  if (kind === "chair") {
    if (chairs.length >= MAX_CHAIRS || chairs.some((chair) => chair.id === id)) return null;
    return { chairs: [...chairs, base], decorations: decorations.filter((decoration) => decoration.id !== id), held: { kind: "chair", id } };
  }
  if (decorations.length >= MAX_DECORATIONS) return null;
  const decoration = { ...base, kind };
  if (held.kind === "decoration") {
    return { chairs: [...chairs], decorations: decorations.map((other) => other.id === id ? decoration : other), held };
  }
  if (decorations.some((other) => other.id === id)) return null;
  return { chairs: chairs.filter((chair) => chair.id !== id), decorations: [...decorations, decoration], held: { kind: "decoration", id } };
}

/** 물을 준 화분이 젖은 모습으로 보이는 시간이다. */
export const WATERED_MS = 2_400;

/** Reads a carried structure reference from the room socket. */
export function readCarriedStructure(value: unknown): CarriedStructure | null {
  if (!value || typeof value !== "object") return null;
  const { kind, id } = value as Record<string, unknown>;
  if ((kind !== "chair" && kind !== "decoration") || typeof id !== "string" || !VALID_ID.test(id)) return null;
  return { kind, id };
}

export function sameStructure(a: CarriedStructure | null | undefined, b: CarriedStructure | null | undefined): boolean {
  return !!a && !!b && a.kind === b.kind && a.id === b.id;
}

/** A lantern is lit unless it was switched off. */
export function isLanternLit(decoration: Decoration): boolean {
  return decoration.kind !== "lantern" || decoration.lit !== false;
}

/** Clamps a lantern's brightness to 10%–300% in 10% steps. */
export function normalizeLanternBrightness(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(Math.min(3, Math.max(0.1, value)) * 10) / 10
    : 1;
}

/** Adjusts one lantern, omitting brightness when it returns to 100%. */
export function setLanternBrightness(decorations: readonly Decoration[], id: string, value: number): Decoration[] {
  const brightness = normalizeLanternBrightness(value);
  return decorations.map((item) => {
    if (item.id !== id || item.kind !== "lantern") return item;
    const { brightness: _was, ...rest } = item;
    return brightness === 1 ? rest : { ...rest, brightness };
  });
}

/** Switches one lantern, keeping `lit` only for one that is off. */
export function setLanternLit(decorations: readonly Decoration[], id: string, lit: boolean): Decoration[] {
  return decorations.map((item) => {
    if (item.id !== id || item.kind !== "lantern") return item;
    const { lit: _was, ...rest } = item;
    return lit ? rest : { ...rest, lit: false };
  });
}

/** Moves one chair or decoration to a new spot inside the garden. */
export function moveStructure<T extends Point & { id: string }>(items: readonly T[], id: string, to: Point): T[] {
  const at = clampToGarden(to);
  return items.map((item) => (item.id === id ? { ...item, x: at.x, y: at.y } : item));
}

export interface SeatAssignment {
  chairId: string;
  peerId: string;
}

const SEAT_SETTLE_MS = 150;

export interface SeatApproach {
  from: Point;
  to: Point;
  startedAt: number;
  walkMs: number;
  facing: 1 | -1;
}

export function startSeatApproach(from: Point, to: Point, startedAt: number): SeatApproach {
  const start = toScreen(from);
  const end = toScreen(to);
  const travel = Math.hypot(end.x - start.x, end.y - start.y);
  return {
    from, to, startedAt,
    walkMs: travel < 2 ? 0 : Math.max(180, Math.min(450, Math.round(travel * 5))),
    facing: end.x < start.x - 2 ? -1 : 1,
  };
}

export function seatApproachAt(approach: SeatApproach, now: number) {
  const elapsed = Math.max(0, now - approach.startedAt);
  const travel = approach.walkMs ? Math.min(1, elapsed / approach.walkMs) : 1;
  const settle = Math.max(0, Math.min(1, (elapsed - approach.walkMs) / SEAT_SETTLE_MS));
  const eased = travel * travel * (3 - 2 * travel);
  return {
    x: approach.from.x + (approach.to.x - approach.from.x) * eased,
    y: approach.from.y + (approach.to.y - approach.from.y) * eased,
    lift: settle * settle * (3 - 2 * settle),
    walking: travel < 1,
    done: settle === 1,
  };
}

export interface LocalSeatState {
  seatedChairId: string | null;
  pendingSitChairId: string | null;
  cancellingSitChairId: string | null;
}

export const EMPTY_LOCAL_SEAT: LocalSeatState = {
  seatedChairId: null,
  pendingSitChairId: null,
  cancellingSitChairId: null,
};

const VALID_ID = /^[a-zA-Z0-9_-]{1,64}$/;

export function cleanStructureName(value: unknown): string {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, STRUCTURE_NAME_MAX_LENGTH)
    : "";
}

export function renameStructure<T extends { id: string; name?: string }>(items: readonly T[], id: string, name: string): T[] {
  return items.map((item) => {
    if (item.id !== id) return item;
    const renamed = { ...item };
    if (name) renamed.name = name;
    else delete renamed.name;
    return renamed;
  });
}

/** Reads chair layouts from local storage and from the room socket. */
export function normalizeChairs(value: unknown): Chair[] {
  const chairs = new Map<string, Chair>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const { id, x, y, ownerKey, name: rawName, flipped } = item as Record<string, unknown>;
    if (typeof id !== "string" || !VALID_ID.test(id) || chairs.has(id)) continue;
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) continue;
    const name = cleanStructureName(rawName);
    chairs.set(id, {
      id, ...clampToGarden({ x, y }),
      ...(typeof ownerKey === "string" ? { ownerKey } : {}),
      ...(name ? { name } : {}),
      ...(flipped === true ? { flipped: true } : {}),
    });
    if (chairs.size === MAX_CHAIRS) break;
  }
  return [...chairs.values()];
}

/** Reads decoration layouts (planters and lanterns) from local storage and from the room socket. */
export function normalizeDecorations(value: unknown): Decoration[] {
  const decorations = new Map<string, Decoration>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const { id, kind, x, y, ownerKey, lit, brightness: rawBrightness, name: rawName } = item as Record<string, unknown>;
    if (typeof id !== "string" || !VALID_ID.test(id) || decorations.has(id)) continue;
    if (!DECORATION_KINDS.includes(kind as DecorationKind)) continue;
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) continue;
    const name = cleanStructureName(rawName);
    const brightness = normalizeLanternBrightness(rawBrightness);
    decorations.set(id, {
      id,
      kind: kind as DecorationKind,
      ...clampToGarden({ x, y }),
      ...(typeof ownerKey === "string" ? { ownerKey } : {}),
      ...(name ? { name } : {}),
      ...(kind === "lantern" && lit === false ? { lit: false as const } : {}),
      ...(kind === "lantern" && brightness !== 1 ? { brightness } : {}),
    });
    if (decorations.size === MAX_DECORATIONS) break;
  }
  return [...decorations.values()];
}

/** Reads authoritative room seat assignments from `roomHello`. */
export function normalizeSeats(value: unknown): SeatAssignment[] {
  const byChair = new Map<string, string>();
  const seenPeers = new Set<string>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const { chairId, peerId } = item as Record<string, unknown>;
    if (typeof chairId !== "string" || !VALID_ID.test(chairId) || typeof peerId !== "string" || !peerId) continue;
    if (byChair.has(chairId) || seenPeers.has(peerId)) continue;
    byChair.set(chairId, peerId);
    seenPeers.add(peerId);
  }
  return [...byChair.entries()].map(([chairId, peerId]) => ({ chairId, peerId }));
}

/** Begins a pending sit request in room mode unless already waiting on or cancelling that chair. */
export function requestRoomSit(state: LocalSeatState, chairId: string): { next: LocalSeatState; send: boolean } {
  if (state.seatedChairId === chairId || state.pendingSitChairId === chairId || state.cancellingSitChairId === chairId) {
    return { next: state, send: false };
  }
  return {
    next: { ...state, pendingSitChairId: chairId },
    send: true,
  };
}

/** Immediately stands locally or cancels an in-flight sit request, returning the chair id to release over WS. */
export function cancelOrStandRoomSeat(state: LocalSeatState): { next: LocalSeatState; standChairId: string | null } {
  if (state.seatedChairId) {
    return {
      next: { ...state, seatedChairId: null },
      standChairId: state.seatedChairId,
    };
  }
  if (state.pendingSitChairId) {
    return {
      next: { ...state, pendingSitChairId: null, cancellingSitChairId: state.pendingSitChairId },
      standChairId: state.pendingSitChairId,
    };
  }
  return { next: state, standChairId: null };
}

/** Applies an authoritative `seat` event for the local player; ignores late acceptance of a cancelled sit. */
export function applyLocalSeatAck(state: LocalSeatState, chairId: string): { next: LocalSeatState; accepted: boolean } {
  if (state.cancellingSitChairId === chairId) {
    return { next: state, accepted: false };
  }
  if (state.pendingSitChairId === chairId || state.seatedChairId === chairId) {
    return {
      next: { seatedChairId: chairId, pendingSitChairId: null, cancellingSitChairId: state.cancellingSitChairId },
      accepted: true,
    };
  }
  return { next: state, accepted: false };
}

/** Applies an authoritative `sitDenied` response for the local player. */
export function applyLocalSeatDenied(state: LocalSeatState, chairId: string): { next: LocalSeatState; notify: boolean } {
  if (state.cancellingSitChairId === chairId) {
    return { next: { ...state, cancellingSitChairId: null }, notify: false };
  }
  if (state.pendingSitChairId === chairId) {
    return { next: { ...state, pendingSitChairId: null }, notify: true };
  }
  return { next: state, notify: false };
}

/** Applies an authoritative `stand` event for the local player and signals whether to rebroadcast coordinates. */
export function applyLocalStandAck(state: LocalSeatState, chairId: string): { next: LocalSeatState; rebroadcastPos: boolean } {
  const next: LocalSeatState = {
    seatedChairId: state.seatedChairId === chairId ? null : state.seatedChairId,
    pendingSitChairId: state.pendingSitChairId,
    cancellingSitChairId: state.cancellingSitChairId === chairId ? null : state.cancellingSitChairId,
  };
  return { next, rebroadcastPos: next.seatedChairId === null };
}
