import assert from "node:assert/strict";
import test from "node:test";
import { LEAD_SECONDS, SNAP_TILES, followStep, held, remoteTarget, screenTiles, type RemoteTarget } from "../src/domain/follow";
import { RUN_SPEED } from "../src/domain/stamina";
import { TACKLE_SPEED } from "../src/domain/tackle";
import { WALK_SPEED, clampToGarden, step, toScreen, type Point } from "../src/domain/world";

const RIGHT = { x: 1, y: 0 };

/** A sender walks `direction` for `walkMs`, reporting every 64 ms; returns both positions frame by frame. */
function simulate(fps: number, speed: number, direction: Point, walkMs = 1500, totalMs = 2200) {
  const dt = 1000 / fps;
  let sender: Point = { x: 8, y: 12 };
  let drawn: Point = sender;
  let target: RemoteTarget | undefined;
  let sentAt = 0;
  let stopped = false;
  const frames: { t: number; sender: Point; drawn: Point }[] = [];
  for (let t = dt; t <= totalMs; t += dt) {
    if (t <= walkMs) sender = step(sender, direction, dt / 1000, speed);
    if (t - sentAt >= 64 && (t <= walkMs + 64)) {
      sentAt = t;
      target = remoteTarget(target, sender, t, speed, false, drawn);
    }
    if (t > walkMs && !stopped) {
      stopped = true;
      target = remoteTarget(target, sender, t, speed, true);
    }
    if (target) drawn = followStep(drawn, target, dt / 1000);
    frames.push({ t, sender, drawn });
  }
  return frames;
}

test("follows at the sender's speed, a little behind, in every screen direction", () => {
  for (const direction of [RIGHT, { x: 0, y: 1 }]) {
    for (const speed of [WALK_SPEED, RUN_SPEED, TACKLE_SPEED]) {
      const frames = simulate(60, speed, direction, speed === TACKLE_SPEED ? 280 : 1000, speed === TACKLE_SPEED ? 280 : 1000).slice(12);
      for (const frame of frames) assert.ok(screenTiles(frame.sender, frame.drawn) <= speed * 0.12, `${speed} ${screenTiles(frame.sender, frame.drawn)}`);
    }
  }
});

test("stops where the sender stops, soon after them and without overshoot", () => {
  const frames = simulate(60, WALK_SPEED, RIGHT);
  const end = frames.at(-1)!.sender;
  const arrived = frames.find((frame) => screenTiles(frame.drawn, end) < 1e-6)!;
  assert.ok(arrived.t <= 1500 + 100, String(arrived.t));
  assert.ok(frames.every((frame) => frame.drawn.x <= end.x + 1e-9));
});

test("does not depend on the frame rate", () => {
  const at = (fps: number) => simulate(fps, RUN_SPEED, RIGHT, 1000, 1000).at(-1)!.drawn;
  for (const fps of [30, 144]) assert.ok(screenTiles(at(fps), at(60)) < 0.25, String(screenTiles(at(fps), at(60))));
});

test("hurries when behind and jumps over a very large gap", () => {
  const from = { x: 8, y: 12 };
  const near = remoteTarget(undefined, { x: 9.5, y: 10.5 }, 0, WALK_SPEED);
  const moved = followStep(from, near, 0.1);
  assert.ok(screenTiles(from, moved) > WALK_SPEED * 0.1 * 2);
  assert.equal(moved.snapped, false);
  const far = remoteTarget(undefined, { x: 8 + SNAP_TILES, y: 12 - SNAP_TILES }, 0, WALK_SPEED);
  assert.deepEqual(followStep(from, far, 0.016), { x: far.x, y: far.y, snapped: true });
});

test("estimates the speed of a sender that does not report it", () => {
  const first = remoteTarget(undefined, { x: 8, y: 12 }, 0);
  assert.equal(first.speed, WALK_SPEED);
  const running = remoteTarget(first, step(first, RIGHT, 0.064, RUN_SPEED), 64);
  assert.ok(Math.abs(running.speed - RUN_SPEED) < 0.01);
  assert.equal(remoteTarget(running, running, 128).speed, running.speed);
});

const START = { x: 8, y: 12 };
const FRAME = 1 / 60;

/** Follows `target` for `frames` frames and returns every drawn position, the start included. */
function follow(from: Point, target: RemoteTarget, frames: number): Point[] {
  const drawn = [from];
  for (let i = 0; i < frames; i++) drawn.push(followStep(drawn.at(-1)!, target, FRAME));
  return drawn;
}

/** The first report of a walk to the right: one frame of travel from where the character stands. */
function firstReport(speed = WALK_SPEED, stop = false): RemoteTarget {
  return remoteTarget(undefined, step(START, RIGHT, FRAME, speed), 0, speed, stop, START);
}

test("walks on past the newest position, so a walk does not pause after its first report", () => {
  const drawn = follow(START, firstReport(), 4);
  for (let i = 1; i < drawn.length; i++) assert.ok(screenTiles(drawn[i - 1]!, drawn[i]!) > WALK_SPEED * FRAME * 0.99, String(i));
});

test("goes no farther than the lead when nothing new comes, at any frame length", () => {
  const target = firstReport(RUN_SPEED);
  const end = follow(START, target, 60).at(-1)!;
  assert.ok(Math.abs(screenTiles(target, end) - RUN_SPEED * LEAD_SECONDS) < 1e-6);
  const oneLongFrame = followStep(START, target, 0.1);
  assert.ok(screenTiles(target, oneLongFrame) <= RUN_SPEED * LEAD_SECONDS + 1e-6);
});

test("does not step back to a new position it has already walked past on the same line", () => {
  const ahead = follow(START, firstReport(), 60).at(-1)!;
  const first = firstReport();
  const second = remoteTarget(first, step(first, RIGHT, 0.05, WALK_SPEED), 50, WALK_SPEED);
  const next = followStep(ahead, second, FRAME);
  assert.ok(next.x >= ahead.x - 1e-9 && next.y <= ahead.y + 1e-9);
});

test("turns toward a new direction and walks on that way", () => {
  const first = firstReport();
  const past = follow(START, first, 60).at(-1)!;
  const turned = remoteTarget(first, step(first, { x: 0, y: 1 }, 0.05, WALK_SPEED), 50, WALK_SPEED);
  const drawn = follow(past, turned, 60);
  assert.ok(drawn.some((point) => screenTiles(point, turned) < 0.02));
  assert.ok(Math.abs(screenTiles(turned, drawn.at(-1)!) - WALK_SPEED * LEAD_SECONDS) < 1e-6);
  assert.ok(toScreen(drawn.at(-1)!).y > toScreen(turned).y);
});

test("returns to the spot where the sender says it stopped", () => {
  const first = firstReport();
  const past = follow(START, first, 60).at(-1)!;
  const stopped = remoteTarget(first, { x: first.x, y: first.y }, 80, WALK_SPEED, true);
  const drawn = follow(past, stopped, 30);
  assert.ok(screenTiles(drawn.at(-1)!, first) < 1e-6);
});

test("does not walk past a stop, a tackle, a held character, an old sender or a jump", () => {
  const cases = [
    firstReport(WALK_SPEED, true),
    firstReport(TACKLE_SPEED),
    held(firstReport()),
    remoteTarget(undefined, step(START, RIGHT, FRAME), 0, undefined, false, START),
    remoteTarget(undefined, { x: 10, y: 10 }, 0, WALK_SPEED, false, START),
  ];
  for (const target of cases) {
    const end = follow(START, target, 240).at(-1)!;
    assert.ok(screenTiles(target, end) < 1e-6, JSON.stringify(target));
  }
});

test("stays inside the garden", () => {
  const corner = clampToGarden({ x: 999, y: -999 });
  const from = { x: corner.x - 0.02, y: corner.y + 0.02 };
  const target = remoteTarget(undefined, corner, 0, RUN_SPEED, false, from);
  for (const point of follow(from, target, 30)) assert.deepEqual(clampToGarden(point), { x: point.x, y: point.y });
});
