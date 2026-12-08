import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodeRecording, GestureRecognizer, replay, type LoggedEvent } from "../src/index.js";

function run(name: string, config = {}) {
  const path = name.startsWith("docs/") ? `../../${name}` : `../../test/fixtures/${name}.json`;
  const frames = decodeRecording(readFileSync(new URL(path, import.meta.url), "utf8"));
  const log = replay(new GestureRecognizer(config), frames);
  const count = (t: LoggedEvent["type"]) => log.filter((e) => e.type === t).length;
  const zoom = log.reduce((z, e) => (e.type === "zoom" ? z * e.factor : z), 1);
  return { log, count, zoom, frames };
}

test("pinch-drag up zooms in, down zooms out, by exp(dy × gain)", () => {
  const up = run("pinch-drag-up");
  assert.equal(up.count("pinchstart"), 1);
  assert.equal(up.count("pinchend"), 1);
  // the palm moved 0.2 frame heights up: exp(0.2 × 4.2) ≈ 2.32, give or take the jitter
  assert.ok(Math.abs(up.zoom - Math.exp(0.2 * 4.2)) < 0.15, `zoom ${up.zoom}`);
  const end = up.log.find((e) => e.type === "pinchend");
  assert.ok(end && end.type === "pinchend" && end.reason === "open" && Math.abs(end.zoom - up.zoom) < 1e-9);
  const down = run("pinch-drag-down");
  assert.ok(Math.abs(down.zoom - Math.exp(-0.2 * 4.2)) < 0.05, `zoom ${down.zoom}`);
  assert.equal(up.count("snap") + down.count("snap"), 0, "a pinch is never a snap");
});

test("the zoom is the same for a small hand far from the camera", () => {
  const far = run("small-and-far");
  assert.equal(far.count("pinchstart"), 1);
  assert.ok(Math.abs(far.zoom - Math.exp(0.1 * 4.2)) < 0.1, `zoom ${far.zoom}`);
});

test("hysteresis: wobbling between the two thresholds keeps one pinch", () => {
  const r = run("pinch-hysteresis");
  assert.equal(r.count("pinchstart"), 1);
  assert.equal(r.count("pinchend"), 1);
  assert.ok(Math.abs(Math.log(r.zoom)) < 0.05, "jitter does not turn into real zoom");
  // without hysteresis (both thresholds equal) the same wobble would chatter
  const noHyst = run("pinch-hysteresis", { pinchOn: 0.5, pinchOff: 0.5000001 });
  assert.ok(noHyst.count("pinchstart") >= 3, `chatter ${noHyst.count("pinchstart")}`);
});

test("a hand that never closes below pinchOn never pinches", () => {
  const r = run("pinch-near-miss");
  assert.equal(r.log.length, 0);
});

test("snap fires once, and only when it is a snap", () => {
  assert.equal(run("snap").count("snap"), 1);
  assert.equal(run("snap").count("trigger"), 1);
  assert.equal(run("snap-slow").count("snap"), 0, "slow close");
  assert.equal(run("snap-index-curled").count("snap"), 0, "index in the way");
  assert.equal(run("snap-before-armed").count("snap"), 0, "first moments after start");
  assert.equal(run("snap-before-armed", { armMs: 0 }).count("snap"), 1, "same motion once armed");
  assert.equal(run("wave").log.length, 0, "a fast wave is nothing");
});

test("cooldown: a second snap too soon is dropped, a later one counts", () => {
  const r = run("snap-cooldown");
  const snaps = r.log.filter((e) => e.type === "snap").map((e) => e.time);
  assert.equal(snaps.length, 2);
  assert.ok(snaps[1]! - snaps[0]! >= 1400);
  assert.equal(run("snap-cooldown", { cooldownMs: 300 }).count("snap"), 3);
});

test("clap needs two hands coming together fast", () => {
  const r = run("clap");
  assert.equal(r.count("clap"), 1);
  const t = r.log.find((e) => e.type === "trigger");
  assert.ok(t && t.type === "trigger" && t.source === "clap" && t.hand === null);
  const c = r.log.find((e) => e.type === "clap");
  assert.ok(c && c.type === "clap" && Math.abs(c.point.x - 0.5) < 0.05);
  assert.equal(run("clap-slow").count("clap"), 0);
});

test("a short tracking dropout keeps the pinch, a long one ends it as lost", () => {
  const r = run("pinch-dropout");
  assert.equal(r.count("pinchstart"), 1);
  const ends = r.log.filter((e) => e.type === "pinchend");
  assert.equal(ends.length, 1);
  assert.ok(ends[0]!.type === "pinchend" && ends[0]!.reason === "lost");
  // the end comes lostMs after the hand disappeared at ~900 ms
  assert.ok(ends[0]!.time >= 900 + 150 && ends[0]!.time < 900 + 150 + 70);
});

test("demo recording contains every gesture in order", () => {
  const r = run("docs/recording.json");
  const order = r.log.filter((e) => e.type !== "zoom" && e.type !== "pinchmove").map((e) => e.type);
  assert.deepEqual(order, ["pinchstart", "pinchend", "pinchstart", "pinchend", "snap", "trigger", "clap", "trigger"]);
  assert.ok(r.frames.length > 250);
});
