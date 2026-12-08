import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeRecording,
  dist,
  drawHand,
  Emitter,
  encodeRecording,
  GestureRecognizer,
  handScale,
  indexExtended,
  isHand,
  lerp,
  mirror,
  palm,
  pinchDistance,
  pose,
  replay,
  snapDistance,
  HAND_CONNECTIONS,
} from "../src/index.js";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test("geometry: synthetic poses measure what they were built with", () => {
  const h = pose({ x: 0.5, y: 0.5, size: 0.2, pinch: 0.3, snap: 1.1, indexOut: false });
  assert.equal(h.length, 21);
  assert.ok(isHand(h));
  near(handScale(h), 0.2);
  near(pinchDistance(h), 0.3);
  near(snapDistance(h), 1.1);
  assert.equal(indexExtended(h), false);
  assert.equal(indexExtended(pose({ x: 0.5, y: 0.5 })), true);
  const p = palm(h);
  near(p.x, 0.5);
  near(p.y, 0.5);
  near(dist({ x: 0, y: 0 }, { x: 3, y: 4 }), 5);
  const m = mirror(h);
  near(m[4]!.x, 1 - h[4]!.x);
  const left = pose({ x: 0.5, y: 0.5, left: true });
  assert.ok(left[4]!.x > 0.5 && pose({ x: 0.5, y: 0.5 })[4]!.x < 0.5);
  assert.equal(isHand(h.slice(0, 20)), false);
  assert.equal(isHand([...h.slice(0, 20), { x: Number.NaN, y: 0 }]), false);
  assert.equal(isHand(null), false);
  assert.equal(HAND_CONNECTIONS.length, 21);
  assert.equal(lerp(0, 10, 2), 10);
  assert.equal(lerp(0, 10, -1), 0);
});

test("handScale never divides by zero", () => {
  const flat = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  assert.equal(handScale(flat), 1e-3);
});

test("emitter: on, once, off, error isolation", () => {
  const errors: unknown[] = [];
  const e = new Emitter<{ a: number; b: string }>((err) => errors.push(err));
  const got: number[] = [];
  const off = e.on("a", (n) => got.push(n));
  e.once("a", (n) => got.push(n * 10));
  e.on("a", () => {
    throw new Error("boom");
  });
  e.on("a", (n) => got.push(n * 100));
  e.emit("a", 1);
  e.emit("a", 2);
  assert.deepEqual(got, [1, 10, 100, 2, 200]);
  assert.equal(errors.length, 2);
  off();
  assert.equal(e.listenerCount("a"), 2);
  e.emit("b", "nobody listens");
  e.clear();
  assert.equal(e.listenerCount("a"), 0);
  // default error handler logs instead of throwing
  const quiet = new Emitter<{ x: number }>();
  const orig = console.error;
  let logged = 0;
  console.error = () => logged++;
  quiet.on("x", () => {
    throw new Error("x");
  });
  quiet.emit("x", 1);
  console.error = orig;
  assert.equal(logged, 1);
});

test("config is validated", () => {
  assert.throws(() => new GestureRecognizer({ pinchOn: 0.6, pinchOff: 0.5 }), RangeError);
  assert.throws(() => new GestureRecognizer({ snapOpen: 0.3 }), RangeError);
  assert.throws(() => new GestureRecognizer({ clapApart: 0.5 }), RangeError);
});

function frames(n: number, at: (i: number) => Parameters<typeof pose>[0], dt = 33) {
  return Array.from({ length: n }, (_, i) => ({ t: i * dt, hands: [pose(at(i))] }));
}

test("zoneOf is decided when the pinch closes and stays locked", () => {
  const g = new GestureRecognizer({ zoneOf: (p) => (p.y < 0.5 ? "top" : "bottom") });
  const zones: (string | null)[] = [];
  g.on("zoom", (e) => zones.push(e.zone));
  // pinch closes at y = 0.45 (top), then drags down to 0.7 (bottom half)
  const seq = frames(30, (i) => ({ x: 0.5, y: i < 3 ? 0.45 : 0.45 + (i - 3) * 0.01, pinch: i < 2 ? 1.2 : 0.2 }));
  replay(g, seq);
  assert.ok(zones.length > 10);
  assert.ok(zones.every((z) => z === "top"));
  assert.equal(new GestureRecognizer().update([], 0), "idle");
});

test("hands are tracked by handedness label when given; frame events report state", () => {
  const g = new GestureRecognizer({ armMs: 0 });
  const starts: string[] = [];
  const states: string[] = [];
  g.on("pinchstart", (e) => starts.push(e.hand));
  g.on("frame", (e) => states.push(`${e.hands}:${e.gesture}:${e.pinching.join("+")}`));
  const open = pose({ x: 0.3, y: 0.5 });
  const pinched = pose({ x: 0.7, y: 0.5, pinch: 0.2, left: true });
  g.update([{ landmarks: open, handedness: "Right" }, { landmarks: pinched, handedness: "Left" }], 0);
  // order swaps: the label keeps the identity, so no new pinch starts
  g.update([{ landmarks: pinched, handedness: "Left" }, { landmarks: open, handedness: "Right" }], 33);
  assert.deepEqual(starts, ["Left"]);
  assert.deepEqual(g.pinching, ["Left"]);
  assert.deepEqual(states, ["2:pinch:Left", "2:pinch:Left"]);
  // duplicate labels and broken hands do not crash
  g.update([{ landmarks: open, handedness: "Right" }, { landmarks: open, handedness: "Right" }, { landmarks: open.slice(0, 5) }], 66);
  g.reset();
  assert.deepEqual(g.pinching, []);
});

test("both hands can pinch at the same time", () => {
  const g = new GestureRecognizer();
  const starts: string[] = [];
  g.on("pinchstart", (e) => starts.push(e.hand));
  g.update([pose({ x: 0.3, y: 0.5, pinch: 0.2 }), pose({ x: 0.7, y: 0.5, pinch: 0.2, left: true })], 0);
  assert.deepEqual(starts, ["0", "1"]);
  assert.equal(g.update([pose({ x: 0.3, y: 0.5, pinch: 0.2 })], 33), "pinch");
});

test("recordings round-trip and reject garbage", () => {
  const f = frames(3, (i) => ({ x: 0.5, y: 0.5 + i * 0.01 }));
  const rec = encodeRecording(f);
  assert.equal(rec.frames[0]![1]![0]!.length, 63);
  const back = decodeRecording(JSON.stringify(rec));
  assert.equal(back.length, 3);
  near(back[2]!.hands[0]![0]!.y, f[2]!.hands[0]![0]!.y, 1e-4);
  assert.throws(() => decodeRecording({ v: 2 } as never), /v1/);
  assert.throws(() => decodeRecording({ v: 1, frames: [[0, [[1, 2, 3]]]] }), /21 landmarks/);
  // replay unsubscribes its listeners afterwards
  const g = new GestureRecognizer();
  replay(g, back);
  assert.equal(g.listenerCount("zoom"), 0);
});

test("drawHand draws bones, joints and the pinch ring", () => {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (..._a: unknown[]) => void calls.push(k)),
    set: (t, k: string, v) => ((t[k] = v), true),
  }) as unknown as CanvasRenderingContext2D;
  drawHand(ctx, pose({ x: 0.5, y: 0.5, pinch: 0.2 }), { width: 640, height: 480, pinching: true });
  assert.equal(calls.filter((c) => c === "lineTo").length, HAND_CONNECTIONS.length);
  assert.equal(calls.filter((c) => c === "arc").length, 22);
  calls.length = 0;
  drawHand(ctx, pose({ x: 0.5, y: 0.5 }), { width: 100, height: 100, mirror: false, bone: "red", joint: "blue", tip: "green", lineWidth: 1 });
  assert.equal(calls.filter((c) => c === "arc").length, 21);
});
