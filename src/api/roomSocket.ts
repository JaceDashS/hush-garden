import { normalizeChairs, normalizeDecorations, normalizeSeats, readCarriedStructure, type Chair, type Decoration, type StructureEdits, type StructureKind } from "../domain/chairs";
import { normalizeCharacter, type CharacterKind } from "../domain/characters";
import { readRoomTime } from "../domain/daylight";
import { normalizeSpeakers } from "../domain/garden";
import { isCharacterId } from "../domain/imageCharacters";
import type { Speaker } from "../domain/sound";
import type { Point } from "../domain/world";
import { SPEAKER_EDIT_ACCESS, readStructureDeniedReason, type CountryInfo, type RoomBlocks, type RoomDetail, type RoomMember, type RoomServerMessage, type RoomSettingsPatch, type SavedRoomSummary } from "./types";

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function toBlocks(value: unknown): RoomBlocks {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return {
    blockedPeerIds: stringList(v.blockedPeerIds),
    blockedByMePeerIds: stringList(v.blockedByMePeerIds),
    blockedOwnerKeys: stringList(v.blockedOwnerKeys),
  };
}

function toRoomSpeakers(value: unknown): Speaker[] {
  const owners = new Map<string, string>();
  for (const item of Array.isArray(value) ? value : []) {
    if (typeof item?.id === "string" && typeof item?.ownerKey === "string") owners.set(item.id, item.ownerKey);
  }
  return normalizeSpeakers(value).map((speaker) => {
    const ownerKey = owners.get(speaker.id);
    return ownerKey ? { ...speaker, ownerKey } : speaker;
  });
}

export const REPLACED_CODE = 4001;
export const KICKED_CODE = 4002;
export const ADMIN_KICKED_CODE = 4003;

export function roomSocketUrl(apiOrigin: string, ticket: string): string {
  // speakerDeltas asks for changed speakers one at a time. A server without it ignores the parameter.
  return apiOrigin.replace(/^http/, "ws") + "/hush-garden/room-socket?ticket=" + encodeURIComponent(ticket) + "&speakerDeltas=1";
}

function toCountry(raw: unknown): CountryInfo {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    code: typeof v.code === "string" && v.code ? v.code : "XX",
    name: typeof v.name === "string" && v.name ? v.name : "Unknown",
  };
}

function toRoomDetail(raw: unknown): RoomDetail | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.id !== "string" || typeof v.name !== "string" || typeof v.code !== "string") return null;
  return {
    id: v.id,
    code: v.code,
    name: v.name,
    visibility: v.visibility === "private" ? "private" : "public",
    hostPeerId: typeof v.hostPeerId === "string" ? v.hostPeerId : null,
    hostName: typeof v.hostName === "string" ? v.hostName : "",
    hostCountry: toCountry(v.hostCountry),
    hostTimeZone: typeof v.hostTimeZone === "string" ? v.hostTimeZone : null,
    time: readRoomTime(v.time),
    playerCount: typeof v.playerCount === "number" ? v.playerCount : 0,
    maxPlayers: typeof v.maxPlayers === "number" ? v.maxPlayers : 8,
    allowInteraction: v.allowInteraction !== false,
    allowGuestEdit: v.allowGuestEdit === true,
    speakerEditAccess: SPEAKER_EDIT_ACCESS.find((mode) => mode === v.speakerEditAccess),
    speakerEditorPeerIds: stringList(v.speakerEditorPeerIds),
    createdAt: typeof v.createdAt === "number" ? v.createdAt : 0,
    permanent: v.permanent === true,
    saved: v.saved === true,
  };
}

export function parseSavedRoomSummary(raw: unknown): SavedRoomSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.id !== "string" || typeof v.code !== "string" || typeof v.name !== "string") return null;
  return {
    id: v.id,
    code: v.code,
    name: v.name,
    visibility: v.visibility === "private" ? "private" : "public",
    maxPlayers: typeof v.maxPlayers === "number" ? v.maxPlayers : 8,
    allowInteraction: v.allowInteraction !== false,
    speakerEditAccess: SPEAKER_EDIT_ACCESS.find((mode) => mode === v.speakerEditAccess),
    time: readRoomTime(v.time),
    updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : "",
    running: v.running === true,
    playerCount: typeof v.playerCount === "number" ? v.playerCount : 0,
  };
}

function toRoomMember(raw: unknown): RoomMember | null {
  if (!raw || typeof raw !== "object") return null;
  const v = raw as Record<string, unknown>;
  if (typeof v.peerId !== "string") return null;
  return {
    peerId: v.peerId,
    name: typeof v.name === "string" ? v.name : "",
    place: typeof v.place === "string" ? v.place : "",
    country: toCountry(v.country),
    character: normalizeCharacter(v.character),
    ...(isCharacterId(v.custom) ? { custom: v.custom } : {}),
    muted: v.muted === true,
    joinedAt: typeof v.joinedAt === "number" ? v.joinedAt : 0,
    isGuest: v.isGuest === true,
    ...(typeof v.carrying === "string" && v.carrying ? { carrying: v.carrying } : {}),
    ...(readCarriedStructure(v.carryingStructure) ? { carryingStructure: readCarriedStructure(v.carryingStructure)! } : {}),
  };
}

export function parseRoomServerMessage(text: string): RoomServerMessage | null {
  let value: unknown;
  try { value = JSON.parse(text); } catch { return null; }
  if (!value || typeof value !== "object") return null;
  const m = value as Record<string, unknown>;
  switch (m.t) {
    case "roomHello": {
      const room = toRoomDetail(m.room);
      if (typeof m.peerId !== "string" || !room || !Array.isArray(m.members)) return null;
      return {
        t: "roomHello",
        peerId: m.peerId,
        room,
        members: m.members.map(toRoomMember).filter((item): item is RoomMember => item !== null),
        speakers: toRoomSpeakers(m.speakers),
        ...(Array.isArray(m.chairs) ? { chairs: normalizeChairs(m.chairs) } : {}),
        ...(Array.isArray(m.decorations) ? { decorations: normalizeDecorations(m.decorations) } : {}),
        ...(Array.isArray(m.seats) ? { seats: normalizeSeats(m.seats) } : {}),
        ...(m.structureActions === true ? { structureActions: true } : {}),
        ...(m.structureDiscard === true ? { structureDiscard: true } : {}),
        ...(m.structureBuild === true ? { structureBuild: true } : {}),
        ...(m.structureEdit === true ? { structureEdit: true } : {}),
        ...(m.chairFlip === true ? { chairFlip: true } : {}),
        ...(m.structureKindChange === true ? { structureKindChange: true } : {}),
        ownerKey: typeof m.ownerKey === "string" ? m.ownerKey : undefined,
        blocks: toBlocks(m.blocks),
      };
    }
    case "chairs":
      return Array.isArray(m.chairs) ? { t: "chairs", chairs: normalizeChairs(m.chairs) } : null;
    case "decorations":
      return Array.isArray(m.decorations) ? { t: "decorations", decorations: normalizeDecorations(m.decorations) } : null;
    case "seat":
      return typeof m.playerId === "string" && typeof m.id === "string" ? { t: "seat", playerId: m.playerId, id: m.id } : null;
    case "stand":
      return typeof m.playerId === "string" && typeof m.id === "string" ? { t: "stand", playerId: m.playerId, id: m.id } : null;
    case "sitDenied":
      return typeof m.id === "string"
        ? { t: "sitDenied", id: m.id, reason: m.reason === "occupied" ? "occupied" : "unavailable" }
        : null;
    case "structureKindChanged": {
      const from = readCarriedStructure(m.from);
      const to = readCarriedStructure(m.to);
      return typeof m.playerId === "string" && from && to ? { t: "structureKindChanged", playerId: m.playerId, from, to } : null;
    }
    case "structureHeld":
    case "structureReleased": {
      const carried = readCarriedStructure(m);
      if (typeof m.playerId !== "string" || !carried) return null;
      if (m.t === "structureHeld") {
        const [built] = carried.kind === "chair" ? normalizeChairs([m.built]) : normalizeDecorations([m.built]);
        return { t: "structureHeld", playerId: m.playerId, ...carried, ...(built?.id === carried.id ? { built } : {}) };
      }
      return {
        t: "structureReleased",
        playerId: m.playerId,
        ...carried,
        ...(typeof m.x === "number" && Number.isFinite(m.x) && typeof m.y === "number" && Number.isFinite(m.y) ? { x: m.x, y: m.y } : {}),
      };
    }
    case "structureDenied": {
      const carried = readCarriedStructure(m);
      return carried ? { t: "structureDenied", ...carried, reason: readStructureDeniedReason(m.reason) } : null;
    }
    case "watered":
      return typeof m.playerId === "string" && typeof m.id === "string" ? { t: "watered", playerId: m.playerId, id: m.id } : null;
    case "blocksUpdated":
      return { t: "blocksUpdated", blocks: toBlocks(m.blocks) };
    case "peerJoined": {
      const member = toRoomMember(m.member);
      return member ? { t: "peerJoined", member } : null;
    }
    case "peerLeft":
      if (typeof m.peerId !== "string") return null;
      return {
        t: "peerLeft",
        peerId: m.peerId,
        reason: m.reason === "kicked" || m.reason === "replaced" ? m.reason : "left",
      };
    case "signal":
      if (typeof m.from !== "string") return null;
      return {
        t: "signal",
        from: m.from,
        ...(m.description !== undefined ? { description: m.description } : {}),
        ...(m.candidate !== undefined ? { candidate: m.candidate } : {}),
      };
    case "relay":
      if (typeof m.from !== "string" || !m.data || typeof m.data !== "object") return null;
      return { t: "relay", from: m.from, data: m.data };
    case "roomUpdated": {
      const room = toRoomDetail(m.room);
      return room ? { t: "roomUpdated", room } : null;
    }
    case "hostChanged":
      if (typeof m.hostPeerId !== "string" && m.hostPeerId !== null) return null;
      return { t: "hostChanged", hostPeerId: m.hostPeerId, hostCountry: toCountry(m.hostCountry), hostTimeZone: typeof m.hostTimeZone === "string" ? m.hostTimeZone : null };
    case "peerRenamed":
      return typeof m.peerId === "string" && typeof m.name === "string" ? { t: "peerRenamed", peerId: m.peerId, name: m.name } : null;
    case "peerLook":
      return typeof m.peerId === "string"
        ? { t: "peerLook", peerId: m.peerId, character: normalizeCharacter(m.character), custom: isCharacterId(m.custom) ? m.custom : null }
        : null;
    case "peerMuted":
      return typeof m.peerId === "string" ? { t: "peerMuted", peerId: m.peerId, muted: m.muted === true } : null;
    case "hold":
      if (typeof m.playerId !== "string" || typeof m.id !== "string") return null;
      return { t: "hold", playerId: m.playerId, id: m.id, ...(m.facing === 1 || m.facing === -1 ? { facing: m.facing } : {}) };
    case "holdDenied":
      return typeof m.id === "string" ? { t: "holdDenied", id: m.id } : null;
    case "release":
      if (typeof m.playerId !== "string" || typeof m.id !== "string") return null;
      return {
        t: "release",
        playerId: m.playerId,
        id: m.id,
        ...(typeof m.x === "number" && typeof m.y === "number" ? { x: m.x, y: m.y } : {}),
        ...(m.facing === 1 || m.facing === -1 ? { facing: m.facing } : {}),
      };
    case "speakers":
      return { t: "speakers", speakers: toRoomSpeakers(m.speakers) };
    case "speaker": {
      const [speaker] = toRoomSpeakers([m.speaker]);
      return speaker ? { t: "speaker", speaker } : null;
    }
    case "speakerRemoved":
      return typeof m.id === "string" ? { t: "speakerRemoved", id: m.id } : null;
    case "error":
      return typeof m.error === "string" ? { t: "error", error: m.error, ...(typeof m.speakerId === "string" ? { speakerId: m.speakerId } : {}) } : null;
    default:
      return null;
  }
}

/** WebSocket connection to the P2P room signaling and metadata coordinator. */
export class RoomSocket {
  private socket: WebSocket | null = null;

  constructor(
    private readonly url: string,
    private readonly onMessage: (message: RoomServerMessage) => void,
    private readonly onClose: (code: number) => void,
  ) {}

  open(): void {
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.onmessage = (event) => {
      const msg = typeof event.data === "string" ? parseRoomServerMessage(event.data) : null;
      if (msg) this.onMessage(msg);
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.onClose(event.code);
    };
    socket.onerror = () => undefined;
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    socket?.close();
  }

  signal(to: string, payload: { description?: unknown; candidate?: unknown }): void {
    this.sendJson({ t: "signal", to, ...payload });
  }

  /** Sends a game message through the server to peers whose direct link is not open. */
  relay(to: string[], data: object): void {
    this.sendJson({ t: "relay", to, data });
  }

  updateSettings(patch: RoomSettingsPatch): void {
    this.sendJson({ t: "updateSettings", ...patch });
  }

  setSpeakerEditor(peerId: string, allowed: boolean): void {
    this.sendJson({ t: "setSpeakerEditor", peerId, allowed });
  }

  setBlock(peerId: string, blocked: boolean): void {
    this.sendJson({ t: "setBlock", peerId, blocked });
  }

  kick(peerId: string): void {
    this.sendJson({ t: "kick", peerId });
  }

  transferHost(peerId: string): void {
    this.sendJson({ t: "transferHost", peerId });
  }

  rename(name: string): void {
    this.sendJson({ t: "rename", name });
  }

  look(character: CharacterKind, custom: string | null): void {
    this.sendJson({ t: "look", character, custom });
  }

  mute(muted: boolean): void {
    this.sendJson({ t: "mute", muted });
  }

  hold(id: string, facing?: 1 | -1): void {
    this.sendJson({ t: "hold", id, ...(facing ? { facing } : {}) });
  }

  release(id: string, spot?: Point, facing?: 1 | -1): void {
    this.sendJson({ t: "release", id, ...(spot ? { x: spot.x, y: spot.y } : {}), ...(facing ? { facing } : {}) });
  }

  saveSpeaker(speaker: Speaker): void {
    this.sendJson({ t: "saveSpeaker", speaker });
  }

  placeChair(chair: Chair, carry: boolean): void {
    this.sendJson({ t: "placeChair", chair, carry });
  }

  placeDecoration(decoration: Decoration, carry: boolean): void {
    this.sendJson({ t: "placeDecoration", decoration, carry });
  }

  sit(id: string): void {
    this.sendJson({ t: "sit", id });
  }

  stand(id?: string): void {
    this.sendJson({ t: "stand", ...(id ? { id } : {}) });
  }

  liftStructure(kind: StructureKind, id: string): void {
    this.sendJson({ t: "liftStructure", kind, id });
  }

  /** Puts the carried structure down at `spot`, or where it stood when `spot` is missing. */
  placeStructure(kind: StructureKind, id: string, spot?: Point): void {
    this.sendJson({ t: "placeStructure", kind, id, ...(spot ? { x: spot.x, y: spot.y } : {}) });
  }

  discardStructure(kind: StructureKind, id: string): void {
    this.sendJson({ t: "discardStructure", kind, id });
  }

  editStructure(kind: StructureKind, id: string, edits: StructureEdits): void {
    this.sendJson({ t: "editStructure", kind, id, ...edits });
  }

  /** Changes the carried chair or decoration into a chair, planter or lantern (servers with `structureKindChange`). */
  changeStructureKind(kind: StructureKind, id: string, to: "chair" | "planter" | "lantern"): void {
    this.sendJson({ t: "changeStructureKind", kind, id, to });
  }

  water(id: string): void {
    this.sendJson({ t: "water", id });
  }

  setLantern(id: string, lit: boolean): void {
    this.sendJson({ t: "setLantern", id, lit });
  }

  deleteSpeaker(id: string): void {
    this.sendJson({ t: "deleteSpeaker", id });
  }

  private sendJson(payload: object): void {
    if (this.socket?.readyState === 1) this.socket.send(JSON.stringify(payload));
  }
}
