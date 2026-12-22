/**
 * WebRTC full-mesh peer connection manager for player movement, chat, and actions.
 * Messages go over a direct DataChannel when it is open; for any other room member they go through the room
 * server's relay, so peers that cannot connect directly (no TURN server) still see each other. Moves go over a
 * second, unordered channel between peers that both have it, so one lost packet does not hold back the newer ones.
 */
import { cleanMessage } from "../domain/chat";
import { readEmote, type Emote } from "../domain/emotes";
import type { SourceLook } from "../domain/sound";
import { TACKLE_SPEED } from "../domain/tackle";
import { clampToGarden, type Point } from "../domain/world";
import type { CarriedStructure } from "../domain/chairs";

/**
 * Positions go out 20 times a second: every three display frames at 60 Hz. Casual walking games use 10 to 20 a
 * second, and the mesh's traffic grows with the number of players, so this is the top of that range. The room
 * server relays up to 40 messages a second from one member.
 */
const MOVE_INTERVAL_MS = 50;
/** The last position is sent again, reliably, this long after the movement stops. */
const SETTLE_MS = 150;
/**
 * The move channel is negotiated in advance with a fixed id on both ends. It therefore raises no `datachannel`
 * event: an earlier version, which takes any new channel as its only one, never sees it.
 */
const MOVE_CHANNEL = { label: "hush-move", options: { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 } };
const ICE_SERVERS: RTCIceServer[] = [
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

export type MeshDataMessage =
  | { t: "helloPos"; x: number; y: number; seq?: number }
  | { t: "move"; x: number; y: number; speed?: number; stop?: boolean; seq?: number }
  | { t: "chat"; text: string; color?: string; x: number; y: number }
  | { t: "emote"; emote: Emote }
  | { t: "bonk"; targetId: string; x: number; y: number }
  | { t: "tackle"; x: number; y: number; targetId?: string }
  | { t: "action"; name: "create" | "discard"; look: SourceLook; facing?: 1 | -1 }
  // look가 없으므로 이전 버전은 이 메시지를 버린다. 모양은 받는 쪽이 자기 배치에서 찾는다.
  | { t: "action"; name: "discard"; structure: CarriedStructure; facing?: 1 | -1 };

export function isWebRtcSupported(): boolean {
  return typeof RTCPeerConnection !== "undefined";
}

function readCoords(v: Record<string, unknown>): Point | null {
  if (typeof v.x !== "number" || typeof v.y !== "number" || !Number.isFinite(v.x) || !Number.isFinite(v.y)) return null;
  return clampToGarden({ x: v.x, y: v.y });
}

/** Order of a sender's positions; messages from earlier versions have none. */
function readSeq(m: Record<string, unknown>): { seq: number } | null {
  return typeof m.seq === "number" && Number.isSafeInteger(m.seq) && m.seq > 0 ? { seq: m.seq } : null;
}

export function parseMeshMessage(raw: string): MeshDataMessage | null {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  return readMeshMessage(value);
}

/** Validates an already decoded peer message, such as one forwarded by the room server's relay. */
export function readMeshMessage(value: unknown): MeshDataMessage | null {
  if (!value || typeof value !== "object") return null;
  const m = value as Record<string, unknown>;
  switch (m.t) {
    case "helloPos": {
      const point = readCoords(m);
      return point ? { t: "helloPos", x: point.x, y: point.y, ...readSeq(m) } : null;
    }
    case "move": {
      const point = readCoords(m);
      if (!point) return null;
      const speed = typeof m.speed === "number" && m.speed > 0 && m.speed <= TACKLE_SPEED ? { speed: m.speed } : null;
      return { t: "move", x: point.x, y: point.y, ...speed, ...(m.stop === true ? { stop: true } : null), ...readSeq(m) };
    }
    case "emote": {
      const emote = readEmote(m.emote);
      return emote ? { t: "emote", emote } : null;
    }
    case "chat": {
      const text = cleanMessage(m.text);
      const point = readCoords(m);
      if (!text || !point) return null;
      const color = typeof m.color === "string" && /^#[0-9a-fA-F]{6}$/.test(m.color) ? m.color.toLowerCase() : undefined;
      return { t: "chat", text, ...(color ? { color } : {}), x: point.x, y: point.y };
    }
    case "tackle":
    case "bonk": {
      const point = readCoords(m);
      if (!point) return null;
      const targetId = m.targetId;
      if (typeof targetId === "string" && targetId) return { t: m.t, ...point, targetId };
      return m.t === "tackle" && targetId === undefined ? { t: "tackle", ...point } : null;
    }
    case "action": {
      if (m.name !== "create" && m.name !== "discard") return null;
      const facing = m.facing === 1 || m.facing === -1 ? { facing: m.facing as 1 | -1 } : {};
      if (m.structure !== undefined) {
        const structure = m.structure as { kind?: unknown; id?: unknown } | null;
        if (m.name !== "discard" || !structure || (structure.kind !== "chair" && structure.kind !== "decoration")
          || typeof structure.id !== "string" || !structure.id) return null;
        return { t: "action", name: "discard", structure: { kind: structure.kind, id: structure.id }, ...facing };
      }
      if (typeof m.look !== "string" || !m.look) return null;
      return { t: "action", name: m.name, look: m.look as SourceLook, ...facing };
    }
    default:
      return null;
  }
}

interface PeerSlot {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  moves: RTCDataChannel | null;
  /** The peer said it listens on the move channel. */
  peerHasMoves: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  polite: boolean;
  pendingCandidates: RTCIceCandidateInit[];
}

export class MeshPeerManager {
  private peers = new Map<string, PeerSlot>();
  /** Every room member, with or without a direct link. */
  private members = new Set<string>();
  private lastMoveAt = 0;
  private pendingMove: (Point & { speed?: number }) | null = null;
  /** The newest position of a walk that has not been reported as stopped. */
  private walk: (Point & { speed?: number }) | null = null;
  private moveTimer: ReturnType<typeof setTimeout> | null = null;
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  // 시각에서 시작하므로 다시 접속해도 이전보다 큰 번호가 된다.
  private seq = Date.now();
  /** The newest position number seen from each member. */
  private seen = new Map<string, number>();
  private closed = false;

  constructor(
    private readonly myPeerId: string,
    private readonly sendSignal: (to: string, payload: { description?: unknown; candidate?: unknown }) => void,
    private readonly onMessage: (fromPeerId: string, message: MeshDataMessage) => void,
    private readonly getMyPosition: () => Point,
    private readonly onConnectionFailed?: (peerId: string) => void,
    private readonly sendRelay?: (to: string[], message: MeshDataMessage) => void,
  ) {}

  connectPeer(remotePeerId: string): void {
    if (this.closed || remotePeerId === this.myPeerId || this.members.has(remotePeerId)) return;
    this.members.add(remotePeerId);
    // Until (or unless) the direct link opens, the peer learns where I stand through the relay.
    const pos = this.getMyPosition();
    this.sendRelay?.([remotePeerId], this.stamp({ t: "helloPos", x: pos.x, y: pos.y }));
    if (!isWebRtcSupported() || this.peers.has(remotePeerId)) return;
    this.ensurePeer(remotePeerId, this.myPeerId < remotePeerId);
  }

  /** Delivers a message the room server relayed from a member. */
  receiveRelay(fromPeerId: string, data: unknown): void {
    if (this.closed || !this.members.has(fromPeerId)) return;
    const msg = readMeshMessage(data);
    if (msg) this.deliver(fromPeerId, msg);
  }

  /** Drops a position older than one already seen: the channels and the relay can overtake each other. */
  private deliver(fromPeerId: string, message: MeshDataMessage): void {
    if ((message.t === "move" || message.t === "helloPos") && message.seq !== undefined) {
      if (message.seq <= (this.seen.get(fromPeerId) ?? 0)) return;
      this.seen.set(fromPeerId, message.seq);
    }
    this.onMessage(fromPeerId, message);
  }

  /** Numbers a position message. */
  private stamp(message: MeshDataMessage): MeshDataMessage {
    return message.t === "move" || message.t === "helloPos" ? { ...message, seq: ++this.seq } : message;
  }

  /** Whether the direct link to a peer is open (otherwise its messages use the relay). */
  isDirect(peerId: string): boolean {
    return this.peers.get(peerId)?.dc?.readyState === "open";
  }

  private ensurePeer(remotePeerId: string, shouldOffer: boolean): PeerSlot {
    const existing = this.peers.get(remotePeerId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const polite = this.myPeerId > remotePeerId;
    const slot: PeerSlot = {
      pc,
      dc: null,
      moves: null,
      peerHasMoves: false,
      makingOffer: false,
      ignoreOffer: false,
      polite,
      pendingCandidates: [],
    };
    this.peers.set(remotePeerId, slot);

    pc.onicecandidate = (event) => {
      if (event.candidate && !this.closed) {
        this.sendSignal(remotePeerId, { candidate: event.candidate.toJSON ? event.candidate.toJSON() : event.candidate });
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "failed") {
        this.onConnectionFailed?.(remotePeerId);
      }
    };

    pc.ondatachannel = (event) => {
      if (event.channel.label !== "hush") return;
      // Opened only now, on the answering side, so that it does not start a negotiation of its own.
      this.openMoveChannel(remotePeerId, slot);
      this.attachChannel(remotePeerId, slot, event.channel);
    };

    pc.onnegotiationneeded = async () => {
      try {
        slot.makingOffer = true;
        await pc.setLocalDescription();
        if (pc.localDescription && !this.closed) {
          this.sendSignal(remotePeerId, { description: pc.localDescription });
        }
      } catch {
        // Ignore transient negotiation errors during teardown.
      } finally {
        slot.makingOffer = false;
      }
    };

    if (shouldOffer) {
      const dc = pc.createDataChannel("hush", { ordered: true });
      this.attachChannel(remotePeerId, slot, dc);
      this.openMoveChannel(remotePeerId, slot);
    }

    return slot;
  }

  private openMoveChannel(remotePeerId: string, slot: PeerSlot): void {
    if (slot.moves) return;
    try {
      const channel = slot.pc.createDataChannel(MOVE_CHANNEL.label, MOVE_CHANNEL.options);
      channel.onmessage = (event) => this.receive(remotePeerId, slot, event.data);
      slot.moves = channel;
    } catch {
      // Without it, moves stay on the reliable channel.
    }
  }

  private attachChannel(remotePeerId: string, slot: PeerSlot, dc: RTCDataChannel): void {
    slot.dc = dc;
    dc.onopen = () => {
      // Earlier versions ignore this unknown message, so they are never sent anything on the move channel.
      if (slot.moves) {
        try { dc.send(JSON.stringify({ t: "caps", moves: true })); } catch { /* ignore */ }
      }
      const pos = this.getMyPosition();
      this.sendOnChannel(dc, this.stamp({ t: "helloPos", x: pos.x, y: pos.y }));
    };
    dc.onmessage = (event) => this.receive(remotePeerId, slot, event.data);
  }

  private receive(remotePeerId: string, slot: PeerSlot, raw: unknown): void {
    if (typeof raw !== "string") return;
    let value: unknown;
    try { value = JSON.parse(raw); } catch { return; }
    const record = value as { t?: unknown; moves?: unknown } | null;
    if (record?.t === "caps") {
      slot.peerHasMoves = record.moves === true;
      return;
    }
    const message = readMeshMessage(value);
    if (message) this.deliver(remotePeerId, message);
  }

  async handleSignal(fromPeerId: string, payload: { description?: unknown; candidate?: unknown }): Promise<void> {
    if (this.closed || !isWebRtcSupported()) return;
    const slot = this.ensurePeer(fromPeerId, false);
    const { pc } = slot;

    try {
      if (payload.description && typeof payload.description === "object") {
        const desc = payload.description as RTCSessionDescriptionInit;
        const offerCollision = desc.type === "offer" && (slot.makingOffer || pc.signalingState !== "stable");
        slot.ignoreOffer = !slot.polite && offerCollision;
        if (slot.ignoreOffer) return;

        await pc.setRemoteDescription(desc);
        while (slot.pendingCandidates.length > 0) {
          const candidate = slot.pendingCandidates.shift()!;
          await pc.addIceCandidate(candidate).catch(() => undefined);
        }
        if (desc.type === "offer") {
          await pc.setLocalDescription();
          if (pc.localDescription && !this.closed) {
            this.sendSignal(fromPeerId, { description: pc.localDescription });
          }
        }
      } else if (payload.candidate && typeof payload.candidate === "object") {
        const candidate = payload.candidate as RTCIceCandidateInit;
        if (pc.remoteDescription) {
          await pc.addIceCandidate(candidate).catch(() => undefined);
        } else {
          slot.pendingCandidates.push(candidate);
        }
      }
    } catch {
      // Ignore malformed or out-of-order signaling frames.
    }
  }

  removePeer(remotePeerId: string): void {
    this.members.delete(remotePeerId);
    this.seen.delete(remotePeerId);
    const slot = this.peers.get(remotePeerId);
    if (!slot) return;
    this.peers.delete(remotePeerId);
    try { slot.moves?.close(); } catch { /* ignore */ }
    try { slot.dc?.close(); } catch { /* ignore */ }
    try { slot.pc.close(); } catch { /* ignore */ }
  }

  /**
   * Throttled broadcast of the player's position. The unordered channel may lose the last one, so once the movement
   * stops the final position goes out again on the reliable path.
   */
  move(point: Point, speed?: number): void {
    this.pendingMove = { x: point.x, y: point.y, ...(speed === undefined ? null : { speed }) };
    this.walk = this.pendingMove;
    if (this.moveTimer) return;
    const wait = Math.max(0, MOVE_INTERVAL_MS - (Date.now() - this.lastMoveAt));
    this.moveTimer = setTimeout(() => {
      this.moveTimer = null;
      this.lastMoveAt = Date.now();
      const last = this.pendingMove;
      if (last) {
        this.broadcast({ t: "move", ...last });
        if (this.settleTimer) clearTimeout(this.settleTimer);
        this.settleTimer = setTimeout(() => {
          this.settleTimer = null;
          this.broadcast({ t: "move", ...last, stop: true }, true);
        }, SETTLE_MS);
      }
      this.pendingMove = null;
    }, wait);
  }

  /**
   * The walk ended: the final position goes out at once, marked as a stop, so that watchers do not walk the character
   * on past it. Does nothing when there was no walk.
   */
  stop(): void {
    const last = this.walk;
    if (!last) return;
    this.walk = null;
    if (this.moveTimer) clearTimeout(this.moveTimer);
    this.moveTimer = null;
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = null;
    this.pendingMove = null;
    this.broadcast({ t: "move", ...last, stop: true }, true);
  }

  broadcast(message: MeshDataMessage, reliable = false): void {
    const stamped = this.stamp(message);
    const encoded = JSON.stringify(stamped);
    const relayed: string[] = [];
    for (const peerId of this.members) {
      const slot = this.peers.get(peerId);
      if (!reliable && stamped.t === "move" && slot?.peerHasMoves && slot.moves?.readyState === "open" && slot.dc?.readyState === "open") {
        try { slot.moves.send(encoded); continue; } catch { /* fall back to the reliable channel */ }
      }
      const dc = slot?.dc;
      if (dc?.readyState === "open") {
        try { dc.send(encoded); continue; } catch { /* fall back to the relay */ }
      }
      relayed.push(peerId);
    }
    if (relayed.length > 0) this.sendRelay?.(relayed, stamped);
  }

  sendTo(peerId: string, message: MeshDataMessage): void {
    const dc = this.peers.get(peerId)?.dc;
    if (dc?.readyState === "open") this.sendOnChannel(dc, this.stamp(message));
    else if (this.members.has(peerId)) this.sendRelay?.([peerId], this.stamp(message));
  }

  private sendOnChannel(dc: RTCDataChannel, message: MeshDataMessage): void {
    if (dc.readyState !== "open") return;
    try { dc.send(JSON.stringify(message)); } catch { /* ignore */ }
  }

  closeAll(): void {
    this.closed = true;
    if (this.moveTimer) clearTimeout(this.moveTimer);
    this.moveTimer = null;
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settleTimer = null;
    this.pendingMove = null;
    this.walk = null;
    for (const peerId of [...this.peers.keys()]) {
      this.removePeer(peerId);
    }
    this.members.clear();
  }
}
