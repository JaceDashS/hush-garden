import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ECHO_WINDOW_MS, SpeakerSaves } from "../src/domain/speakerSave.ts";
import { baseLevel, defaultSound, type Speaker } from "../src/domain/sound.ts";

const speaker = (level: number, extra: Partial<Speaker> = {}): Speaker => ({
  id: "s1",
  name: "one",
  x: 1,
  y: 2,
  sound: { source: "synth", noise: { color: "brown", level }, oscillators: [], eq: defaultSound().eq },
  ...extra,
});

function setup(context: TestContext) {
  context.mock.timers.enable({ apis: ["setTimeout", "Date"] });
  const sent: { level: number; at: number }[] = [];
  const saves = new SpeakerSaves((value) => sent.push({ level: baseLevel(value.sound), at: Date.now() }), () => 100);
  // 시계를 1 ms씩 진행해야 타이머 안에서 잡은 다음 타이머의 시각이 정확하다.
  const advance = (ms: number) => {
    for (let i = 0; i < ms; i++) context.mock.timers.tick(1);
  };
  return { saves, sent, advance };
}

test("a continuous drag is sent at once, then every interval, ending with the last value", (context) => {
  const { saves, sent, advance } = setup(context);
  for (let step = 1; step <= 25; step++) {
    saves.push(speaker(step));
    advance(16);
  }
  advance(500);
  assert.deepEqual(sent.map((item) => item.at), [0, 100, 200, 300, 400]);
  assert.deepEqual(sent.map((item) => item.level), [1, 7, 13, 19, 25]);
});

test("a single change is sent once and a later one is sent at once again", (context) => {
  const { saves, sent, advance } = setup(context);
  saves.push(speaker(1));
  advance(300);
  saves.push(speaker(2));
  assert.deepEqual(sent, [{ level: 1, at: 0 }, { level: 2, at: 300 }]);
});

test("removing a speaker cancels the value still waiting", (context) => {
  const { saves, sent } = setup(context);
  saves.push(speaker(1));
  saves.push(speaker(2));
  saves.forget("s1");
  context.mock.timers.tick(500);
  assert.equal(sent.length, 1);
});

test("a stale echo keeps the newer local name and sound but takes the rest", (context) => {
  const { saves } = setup(context);
  const mine = [speaker(9, { name: "new" })];
  const stale = [speaker(3, { x: 5, ownerKey: "me" }), speaker(4, { id: "s2" })];
  saves.push(mine[0]!);
  assert.deepEqual(saves.keepLocal(stale, mine), [speaker(9, { name: "new", x: 5, ownerKey: "me" }), stale[1]]);

  context.mock.timers.tick(ECHO_WINDOW_MS);
  assert.deepEqual(saves.keepLocal(stale, mine), stale);
});

test("broadcasts apply as they are once another player takes the speaker", (context) => {
  const { saves } = setup(context);
  saves.push(speaker(9));
  saves.forget("s1");
  assert.deepEqual(saves.keepLocal([speaker(3)], [speaker(9)]), [speaker(3)]);
});
