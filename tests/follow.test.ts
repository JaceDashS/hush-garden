import assert from "node:assert/strict";
import test from "node:test";
import { SNAP_TILES, followStep, remoteTarget, screenTiles, type RemoteTarget } from "../src/domain/follow";
import { RUN_SPEED } from "../src/domain/stamina";
import { TACKLE_SPEED } from "../src/domain/tackle";
import { WALK_SPEED, step, type Point } from "../src/domain/world";

const RIGHT = { x: 1, y: 0 };

/** A sender walks `direction` for `walkMs`, reporting every 64 ms; returns both positions frame by frame. */
function simulate(fps: number, speed: number, direction: Point, walkMs = 1500, totalMs = 2200) {
  const dt = 1000 / fps;
  let sender: Point = { x: 8, y: 12 };
  let drawn: Point = sender;
  let target: RemoteTarget | undefined;
  let sentAt = 0;
  const frames: { t: number; sender: Point; drawn: Point }[] = [];
  for (let t = dt; t <= totalMs; t += dt) {
    if (t <= walkMs) sender = step(sender, direction, dt / 1000, speed);
    if (t - sentAt >= 64 && (t <= walkMs + 64)) {
      sentAt = t;
      target = remoteTarget(target, sender, t, speed);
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
