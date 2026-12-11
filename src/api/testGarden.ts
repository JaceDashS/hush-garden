import { readMeshMessage, type MeshDataMessage } from "./meshPeer";
import type { RemotePlayer } from "./types";

const CHANNEL = "hush-garden.test-garden.v1";
const HEARTBEAT_MS = 5_000;
const PEER_TIMEOUT_MS = 120_000;

type TestGardenAction = Extract<MeshDataMessage, { t: "move" | "tackle" | "chat" | "emote" }>;
type TestGardenMessage =
  | { t: "join" | "presence"; player: RemotePlayer }
  | { t: "action"; id: string; action: TestGardenAction }
  | { t: "leave"; id: string };

/** Shares development Test Garden presence and actions among tabs on the same origin. */
export function connectTestGarden({
  id, readPlayer, onPlayer, onAction, onLeave,
}: {
  id: string;
  readPlayer: () => RemotePlayer;
  onPlayer: (player: RemotePlayer) => void;
  onAction: (id: string, action: TestGardenAction) => void;
  onLeave: (id: string) => void;
}) {
  const channel = new BroadcastChannel(CHANNEL);
  const seen = new Map<string, number>();
  const send = (message: TestGardenMessage) => channel.postMessage(message);
  const join = () => send({ t: "join", player: readPlayer() });
  const refresh = () => send({ t: "presence", player: readPlayer() });
  const leave = () => send({ t: "leave", id });
  const forget = (peer: string) => {
    if (seen.delete(peer)) onLeave(peer);
  };
  channel.onmessage = ({ data }: MessageEvent<TestGardenMessage>) => {
    if (data?.t === "join" || data?.t === "presence") {
      if (!data.player?.id || data.player.id === id) return;
      seen.set(data.player.id, Date.now());
      onPlayer(data.player);
      if (data.t === "join") refresh();
    } else if (data?.t === "action" && seen.has(data.id)) {
      seen.set(data.id, Date.now());
      const action = readMeshMessage(data.action);
      if (action && (action.t === "move" || action.t === "tackle" || action.t === "chat" || action.t === "emote")) {
        onAction(data.id, action);
      }
    } else if (data?.t === "leave") {
      forget(data.id);
    }
  };

  const heartbeat = window.setInterval(() => {
    refresh();
    const now = Date.now();
    for (const [peer, lastSeen] of seen) {
      if (now - lastSeen > PEER_TIMEOUT_MS) forget(peer);
    }
  }, HEARTBEAT_MS);
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", join);
  join();

  return {
    refresh,
    broadcast: (action: TestGardenAction) => send({ t: "action", id, action }),
    close: () => {
      leave();
      window.clearInterval(heartbeat);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", join);
      channel.close();
    },
  };
}
