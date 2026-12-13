import { clampToGarden, type Point } from "./world";

export const MAX_CHAIRS = 24;
export const MAX_DECORATIONS = 24;
export const DECORATION_KINDS = ["planter", "lantern"] as const;
export type DecorationKind = (typeof DECORATION_KINDS)[number];

export interface Chair extends Point {
  id: string;
  ownerKey?: string;
}

export interface Decoration extends Point {
  id: string;
  kind: DecorationKind;
  ownerKey?: string;
}

export interface SeatAssignment {
  chairId: string;
  peerId: string;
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

/** Reads chair layouts from local storage and from the room socket. */
export function normalizeChairs(value: unknown): Chair[] {
  const chairs = new Map<string, Chair>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const { id, x, y, ownerKey } = item as Record<string, unknown>;
    if (typeof id !== "string" || !VALID_ID.test(id) || chairs.has(id)) continue;
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) continue;
    chairs.set(id, { id, ...clampToGarden({ x, y }), ...(typeof ownerKey === "string" ? { ownerKey } : {}) });
    if (chairs.size === MAX_CHAIRS) break;
  }
  return [...chairs.values()];
}

/** Reads decoration layouts (planters and lanterns) from local storage and from the room socket. */
export function normalizeDecorations(value: unknown): Decoration[] {
  const decorations = new Map<string, Decoration>();
  for (const item of Array.isArray(value) ? value : []) {
    if (!item || typeof item !== "object") continue;
    const { id, kind, x, y, ownerKey } = item as Record<string, unknown>;
    if (typeof id !== "string" || !VALID_ID.test(id) || decorations.has(id)) continue;
    if (!DECORATION_KINDS.includes(kind as DecorationKind)) continue;
    if (typeof x !== "number" || !Number.isFinite(x) || typeof y !== "number" || !Number.isFinite(y)) continue;
    decorations.set(id, {
      id,
      kind: kind as DecorationKind,
      ...clampToGarden({ x, y }),
      ...(typeof ownerKey === "string" ? { ownerKey } : {}),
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
