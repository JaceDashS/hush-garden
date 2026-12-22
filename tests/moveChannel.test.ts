import assert from "node:assert/strict";
import { test } from "node:test";
import { MeshPeerManager, readMeshMessage, type MeshDataMessage } from "../src/api/meshPeer.ts";

type Init = RTCDataChannelInit | undefined;

class FakeChannel {
  readyState: RTCDataChannelState = "connecting";
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  sent: Record<string, unknown>[] = [];
  constructor(readonly label: string, readonly init: Init) {}
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = "closed";
  }
  open() {
    this.readyState = "open";
    this.onopen?.();
  }
  receive(message: unknown) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

const connections: FakeConnection[] = [];

class FakeConnection {
  channels: FakeChannel[] = [];
  ondatachannel: ((event: { channel: FakeChannel }) => void) | null = null;
  constructor() {
    connections.push(this);
  }
  createDataChannel(label: string, init?: RTCDataChannelInit) {
    const channel = new FakeChannel(label, init);
    this.channels.push(channel);
    return channel;
  }
  close() {}
}

(globalThis as { RTCPeerConnection?: unknown }).RTCPeerConnection = FakeConnection;

function setup() {
  connections.length = 0;
  const received: MeshDataMessage[] = [];
  const relayed: MeshDataMessage[] = [];
  const mesh = new MeshPeerManager(
    "m",
    () => undefined,
    (_from, message) => received.push(message),
    () => ({ x: 5, y: 6 }),
    undefined,
    (_to, message) => relayed.push(message),
  );
  return { mesh, received, relayed };
}

/** Connects to a peer we offer to ("z" sorts after "m") and opens both channels. */
function offered() {
  const context = setup();
  context.mesh.connectPeer("z");
  const [reliable, moves] = connections[0]!.channels;
  reliable!.open();
  moves!.open();
  return { ...context, reliable: reliable!, moves: moves! };
}

const kinds = (channel: FakeChannel) => channel.sent.map((message) => message.t);

test("the offering side opens an unordered move channel without retransmissions", () => {
  const { mesh, reliable, moves } = offered();
  assert.equal(reliable.label, "hush");
  assert.deepEqual(moves.init, { negotiated: true, id: 100, ordered: false, maxRetransmits: 0 });
  assert.deepEqual(kinds(reliable), ["caps", "helloPos"]);
  mesh.closeAll();
  assert.equal(moves.readyState, "closed");
});

test("the answering side opens the move channel once the reliable one arrives", () => {
  const { mesh } = setup();
  mesh.connectPeer("a");
  const connection = connections[0]!;
  assert.equal(connection.channels.length, 0);
  connection.ondatachannel!({ channel: new FakeChannel("hush", undefined) });
  assert.deepEqual(connection.channels.map((channel) => channel.label), ["hush-move"]);
  mesh.closeAll();
});

test("moves use the move channel only for a peer that announced it", () => {
  const { mesh, reliable, moves } = offered();
  reliable.sent.length = 0;
  mesh.broadcast({ t: "move", x: 1, y: 2 });
  assert.deepEqual(kinds(reliable), ["move"]);
  assert.equal(moves.sent.length, 0);

  reliable.receive({ t: "caps", moves: true });
  reliable.sent.length = 0;
  mesh.broadcast({ t: "move", x: 2, y: 2 });
  mesh.broadcast({ t: "chat", text: "hi", x: 2, y: 2 });
  mesh.broadcast({ t: "emote", emote: "sweat" });
  mesh.broadcast({ t: "tackle", x: 2, y: 2 });
  mesh.broadcast({ t: "move", x: 3, y: 2 }, true);
  assert.deepEqual(kinds(moves), ["move"]);
  assert.deepEqual(kinds(reliable), ["chat", "emote", "tackle", "move"]);
  mesh.closeAll();
});

test("moves stay on the reliable channel while the move channel is opening or closed, then on the relay", () => {
  const { mesh, relayed } = setup();
  mesh.connectPeer("z");
  const [reliable, moves] = connections[0]!.channels;
  reliable!.open();
  reliable!.receive({ t: "caps", moves: true });
  relayed.length = 0;
  reliable!.sent.length = 0;
  mesh.broadcast({ t: "move", x: 1, y: 2 });
  moves!.open();
  moves!.close();
  mesh.broadcast({ t: "move", x: 2, y: 2 });
  assert.deepEqual(kinds(reliable!), ["move", "move"]);
  assert.equal(moves!.sent.length, 0);

  reliable!.close();
  mesh.broadcast({ t: "move", x: 3, y: 2 });
  assert.equal(relayed.length, 1);
  mesh.closeAll();
});

test("a position older than the newest one is dropped whichever way it came", () => {
  const { mesh, received, reliable, moves } = offered();
  moves.receive({ t: "move", x: 3, y: 3, seq: 12 });
  moves.receive({ t: "move", x: 2, y: 3, seq: 11 });
  reliable.receive({ t: "helloPos", x: 1, y: 3, seq: 10 });
  mesh.receiveRelay("z", { t: "move", x: 2, y: 3, seq: 12 });
  mesh.receiveRelay("z", { t: "move", x: 4, y: 3, seq: 13 });
  reliable.receive({ t: "emote", emote: "sweat" });
  assert.deepEqual(received.map((message) => ("x" in message ? message.x : message.t)), [3, 4, "emote"]);

  // An earlier version numbers nothing, so everything it sends is taken in the order it arrives.
  reliable.receive({ t: "move", x: 7, y: 3 });
  reliable.receive({ t: "move", x: 6, y: 3 });
  assert.equal(received.length, 5);

  // A member who leaves and joins again starts a new count.
  mesh.removePeer("z");
  mesh.connectPeer("z");
  mesh.receiveRelay("z", { t: "move", x: 8, y: 3, seq: 1 });
  assert.equal(received.length, 6);
  mesh.closeAll();
});

test("the last position is repeated reliably after the movement stops", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const { mesh, reliable, moves } = offered();
  reliable.receive({ t: "caps", moves: true });
  reliable.sent.length = 0;
  mesh.move({ x: 1, y: 2 }, 3.2);
  context.mock.timers.tick(50);
  mesh.move({ x: 2, y: 2 }, 3.2);
  context.mock.timers.tick(50);
  assert.deepEqual(kinds(moves), ["move", "move"]);
  assert.equal(reliable.sent.length, 0);

  context.mock.timers.tick(150);
  assert.equal(reliable.sent.length, 1);
  assert.equal(reliable.sent[0]!.x, 2);
  assert.ok((reliable.sent[0]!.seq as number) > (moves.sent[1]!.seq as number));
  mesh.closeAll();
});

test("leaving cancels the pending repeat", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout"] });
  const { mesh, reliable } = offered();
  mesh.move({ x: 1, y: 2 });
  context.mock.timers.tick(50);
  reliable.sent.length = 0;
  mesh.closeAll();
  context.mock.timers.tick(500);
  assert.equal(reliable.sent.length, 0);
});

test("a walk is sent 20 times a second", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const { mesh, reliable } = offered();
  reliable.sent.length = 0;
  // 1 ms씩 진행하며 매번 위치를 알려, 간격이 전송 제한만으로 정해지게 한다.
  for (let ms = 0; ms < 1000; ms++) {
    mesh.move({ x: 1 + ms / 1000, y: 2 });
    context.mock.timers.tick(1);
  }
  const moves = reliable.sent.filter((message) => message.t === "move");
  assert.equal(moves.length, 20);
  mesh.closeAll();
});

test("the end of a walk goes out at once as a stop, once", (context) => {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  const { mesh, reliable, moves } = offered();
  reliable.receive({ t: "caps", moves: true });
  reliable.sent.length = 0;
  mesh.stop();
  assert.equal(reliable.sent.length, 0, "there was no walk");
  mesh.move({ x: 1, y: 2 }, 1.9);
  context.mock.timers.tick(1);
  mesh.move({ x: 1.1, y: 2 }, 1.9);
  mesh.stop();
  mesh.stop();
  context.mock.timers.tick(500);
  assert.deepEqual(reliable.sent.map(({ t, x, stop }) => ({ t, x, stop })), [{ t: "move", x: 1.1, stop: true }]);
  assert.equal(moves.sent.filter((message) => message.t === "move").length, 1, "the pending position is not sent again");
  mesh.closeAll();
});

test("a structure discard is read without a look, so earlier versions drop it", () => {
  const discard = { t: "action", name: "discard", structure: { kind: "chair", id: "chair-1" }, facing: -1 };
  assert.deepEqual(readMeshMessage(discard), discard);
  assert.equal("look" in discard, false);
  for (const broken of [{ ...discard, name: "create" }, { ...discard, structure: { kind: "tree", id: "1" } }, { ...discard, structure: { kind: "chair", id: "" } }, { ...discard, structure: null }]) {
    assert.equal(readMeshMessage(broken), null, JSON.stringify(broken));
  }
});
