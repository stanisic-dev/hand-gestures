import type { Hand } from "./geometry.js";
import type { GestureEvents, GestureRecognizer, HandInput } from "./recognizer.js";

/**
 * A compact, JSON-friendly recording of landmark frames:
 * `{ v: 1, frames: [[t, [[x, y, z, x, y, z, … 63 numbers], …]], …] }`, coordinates rounded to 4 decimals.
 * Record with the demo's "Record" button or `encodeRecording`, replay with `replay`.
 */
export interface Recording {
  v: 1;
  frames: [number, number[][]][];
}

export interface RecordedFrame {
  t: number;
  hands: Hand[];
}

const r4 = (x: number) => Math.round(x * 1e4) / 1e4;

export function encodeRecording(frames: ReadonlyArray<{ t: number; hands: ReadonlyArray<Hand> }>): Recording {
  return {
    v: 1,
    frames: frames.map((f) => [Math.round(f.t), f.hands.map((h) => h.flatMap((p) => [r4(p.x), r4(p.y), r4(p.z ?? 0)]))]),
  };
}

export function decodeRecording(rec: Recording | string): RecordedFrame[] {
  const r: Recording = typeof rec === "string" ? JSON.parse(rec) : rec;
  if (!r || r.v !== 1 || !Array.isArray(r.frames)) throw new Error("not a v1 hand recording");
  return r.frames.map(([t, hands]) => ({
    t,
    hands: hands.map((flat) => {
      if (flat.length !== 63) throw new Error("a hand needs 21 landmarks");
      const out = [];
      for (let i = 0; i < 63; i += 3) out.push({ x: flat[i]!, y: flat[i + 1]!, z: flat[i + 2]! });
      return out;
    }),
  }));
}

export type LoggedEvent = { [K in keyof GestureEvents]: { type: K } & GestureEvents[K] }[keyof GestureEvents];

/**
 * Run a recording through a recognizer and collect every event except `frame`.
 * `offset` shifts the clock (a recognizer arms itself on the first frame it sees).
 */
export function replay(recognizer: GestureRecognizer, frames: ReadonlyArray<{ t: number; hands: ReadonlyArray<HandInput> }>, offset = 0): LoggedEvent[] {
  const log: LoggedEvent[] = [];
  const types = ["pinchstart", "pinchmove", "zoom", "pinchend", "snap", "clap", "trigger"] as const;
  const offs = types.map((type) => recognizer.on(type, (e) => log.push({ type, ...e } as LoggedEvent)));
  try {
    for (const f of frames) recognizer.update(f.hands, f.t + offset);
  } finally {
    offs.forEach((off) => off());
  }
  return log;
}
